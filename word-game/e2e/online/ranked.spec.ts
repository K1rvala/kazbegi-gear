import { createHash, randomBytes, randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Players here find each other by themselves, so two tests at once would mix them up.
test.describe.configure({ mode: 'default' })

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env
const connect = (key: string) => createClient(SUPABASE_URL!, key, { auth: { persistSession: false } })
const admin = connect(SUPABASE_SECRET_KEY!)
/** Where the browser keeps its Supabase session. */
const tokenKey = `sb-${new URL(SUPABASE_URL!).hostname.split('.')[0]}-auth-token`
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const rack = (page: Page) => page.locator('.rack')

let count = 0
const unique = (name: string) => `${name} ${Date.now().toString(36).slice(-5)}${count++}`

/** Someone who has signed in. Google and Apple cannot be tested, so with a password. */
async function member(rating?: number) {
  const email = `${crypto.randomUUID()}@example.com`
  const password = crypto.randomUUID()
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  const client = connect(SUPABASE_PUBLISHABLE_KEY!)
  const { data: login } = await client.auth.signInWithPassword({ email, password })
  const id = data.user!.id
  const name = unique('წევრი')
  if (rating) {
    expect((await admin.from('profiles').insert({ player: id, name, rating })).error).toBeNull()
  }
  return { id, name, client, session: login.session! }
}

async function open(browser: Browser, { session }: { session: object }) {
  const context = await browser.newContext()
  await context.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem('given')) localStorage.setItem(key!, value!)
      sessionStorage.setItem('given', 'yes')
    },
    [tokenKey, JSON.stringify(session)],
  )
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('link', { name: 'რანგული თამაში' }).click()
  return page
}

const ask = async (client: SupabaseClient, body: object) => {
  const { data, error } = await client.functions.invoke('game', { body })
  return error ? { error: (await error.context.json()).error as string } : data
}
const seek = (client: SupabaseClient, turnSeconds = 180) => ask(client, { action: 'seek', turnSeconds })
const profile = async (id: string) =>
  (await admin.from('profiles').select('rating, wins, losses, draws').eq('player', id).maybeSingle()).data

test.beforeEach(async () => {
  await admin.from('match_queue').delete().gte('turn_seconds', 0)
})

test('guests are asked to sign in, with Google or Apple', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'რანგული თამაში' }).click()
  await expect(button(page, 'Apple-ით შესვლა')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await pretendGoogle(page)
  const start = page.waitForRequest(/\/auth\/v1\/authorize/)
  await button(page, 'Google-ით შესვლა').click()
  const sent = new URL((await start).url()).searchParams
  expect(sent.get('provider')).toBe('google')
  expect(sent.get('redirect_to')).toBe(new URL('/', test.info().project.use.baseURL).href)
  expect(sent.get('code_challenge')).toBeTruthy()
  await expect(page.getByText('Google', { exact: true })).toBeVisible()
})

/** Stands in for Google, and for the step before it, in which Supabase itself asks Google. */
async function pretendGoogle(page: Page, canLink = true) {
  const google = 'https://accounts.google.com/signin'
  await page.route(google, (route) => route.fulfill({ body: 'Google' }))
  await page.route('**/auth/v1/authorize?*', (route) => route.fulfill({ body: 'Google' }))
  await page.route('**/auth/v1/user/identities/authorize?*', (route) =>
    canLink
      ? route.fulfill({ json: { url: google } })
      : route.fulfill({ status: 404, json: { error_code: 'manual_linking_disabled', msg: 'x' } }),
  )
}

async function becomeGuest(page: Page) {
  await page.goto('/')
  await button(page, 'მოიწვიეთ მეგობარი').click()
  await expect(page.getByLabel('მოსაწვევი ბმული')).toBeVisible()
  await page.goto('/#ranked')
}

test('a guest who has played becomes the account, or signs in to one that exists', async ({ page }) => {
  await pretendGoogle(page)
  await becomeGuest(page)
  await button(page, 'Google-ით შესვლა').click()
  await expect(page).toHaveURL('https://accounts.google.com/signin')
  // What Supabase answers if that Google account has played before.
  await page.goto('/?error=server_error&error_code=identity_already_exists&error_description=x#error=server_error')
  await expect(page).toHaveURL(/\/auth\/v1\/authorize\?provider=google/)
})

test('a guest can sign in even if Supabase does not link accounts', async ({ page }) => {
  await pretendGoogle(page, false)
  await becomeGuest(page)
  await button(page, 'Google-ით შესვლა').click()
  await expect(page).toHaveURL(/\/auth\/v1\/authorize\?provider=google/)
})

test('coming back with a code signs in', async ({ page, baseURL }) => {
  // A link by email ends in the same way as Google does, and works without Google.
  const verifier = randomBytes(48).toString('hex')
  const email = `${randomUUID()}@example.com`
  const sent = await page.request.post(`${SUPABASE_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(`${baseURL}/`)}`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY! },
    data: {
      email, create_user: true, code_challenge_method: 's256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    },
  })
  expect(sent.ok()).toBe(true)
  const mail = 'http://127.0.0.1:54324/api/v1'
  const find = async () =>
    (await (await page.request.get(`${mail}/search?query=to:${email}`)).json()).messages[0]?.ID as string | undefined
  await expect.poll(find).toBeTruthy()
  const { Text } = await (await page.request.get(`${mail}/message/${await find()}`)).json()
  const link = /http\S+\/auth\/v1\/verify\S+/.exec(Text)![0].replace(/\)$/, '')

  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key!, value!),
    [`${tokenKey}-code-verifier`, JSON.stringify(verifier)],
  )
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'აირჩიეთ სახელი' })).toBeVisible()
  await expect(page).toHaveURL(`${baseURL}/#ranked`)
})

test('coming back without having signed in is explained', async ({ page }) => {
  await page.goto('/?error=server_error&error_code=unexpected_failure#error=server_error')
  await expect(page.getByRole('alert')).toHaveText('შესვლა ვერ მოხერხდა. სცადეთ თავიდან.')
  await expect(page).toHaveURL(/\/#ranked$/)
  // Changing one's mind needs no message.
  await page.goto('/?error=access_denied#error=access_denied')
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('two members find each other, play, and their ratings change', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  const taken = unique('სახელი')
  const pages = [await open(browser, ana), await open(browser, beka)] as const

  await pages[0].getByLabel('თქვენი სახელი').fill(taken)
  await button(pages[0], 'გაგრძელება').click()
  await expect(pages[0].getByText('1200', { exact: true })).toBeVisible()
  await pages[1].getByLabel('თქვენი სახელი').fill(taken)
  await button(pages[1], 'გაგრძელება').click()
  await expect(pages[1].getByRole('alert')).toHaveText('ეს სახელი დაკავებულია. აირჩიეთ სხვა.')
  const other = unique('სახელი')
  await pages[1].getByLabel('თქვენი სახელი').fill(other)
  await button(pages[1], 'გაგრძელება').click()

  await button(pages[0], 'მოძებნეთ მეტოქე').click()
  await expect(pages[0].getByText('ვეძებთ მეტოქეს…')).toBeVisible()
  await button(pages[1], 'მოძებნეთ მეტოქე').click()
  for (const page of pages) await expect(rack(page)).toBeVisible({ timeout: 10_000 })
  expect(pages[0].url()).toBe(pages[1].url())
  await expect(pages[0].locator('.panel')).toContainText(other)
  await expect(pages[0].locator('.score').first()).toContainText('1200')
  // The clock runs from the first turn.
  await expect(pages[0].getByRole('timer')).toHaveText(/^2:[45]\d$/)

  await button(pages[0], 'დანებება').click()
  await pages[0].getByRole('dialog').getByRole('button', { name: 'დანებება' }).click()
  await expect(pages[0].getByText('რეიტინგი: 1180 (−20)')).toBeVisible()
  await expect(pages[1].getByText('რეიტინგი: 1220 (+20)')).toBeVisible()
  expect(await profile(ana.id)).toEqual({ rating: 1180, wins: 0, losses: 1, draws: 0 })
  expect(await profile(beka.id)).toEqual({ rating: 1220, wins: 1, losses: 0, draws: 0 })

  await button(pages[1], 'ახალი მეტოქე').click()
  await expect(pages[1].locator('.leaders [aria-current]')).toContainText(other)
  await expect(pages[1].getByText('მოგება 1, წაგება 0, ფრე 0')).toBeVisible()
  expect((await new AxeBuilder({ page: pages[1] }).analyze()).violations).toEqual([])
})

test('a search can be stopped, and leaving the page stops a quick one', async ({ browser }) => {
  const ana = await member(1200)
  const page = await open(browser, ana)
  const waiting = async () => (await admin.from('match_queue').select('turn_seconds').eq('player', ana.id)).data
  await button(page, 'მოძებნეთ მეტოქე').click()
  await expect.poll(waiting).toEqual([{ turn_seconds: 180 }])
  await button(page, 'ძებნის შეწყვეტა').click()
  await expect.poll(waiting).toEqual([])

  await button(page, 'მოძებნეთ მეტოქე').click()
  await expect.poll(waiting).toHaveLength(1)
  await page.getByRole('link', { name: 'მთავარი' }).click()
  await expect.poll(waiting).toEqual([])

  // With a day per turn the player may leave, and finds the search again.
  await page.getByRole('link', { name: 'რანგული თამაში' }).click()
  await page.getByText('1 დღე').click()
  await button(page, 'მოძებნეთ მეტოქე').click()
  await expect.poll(waiting).toEqual([{ turn_seconds: 86_400 }])
  await page.getByRole('link', { name: 'მთავარი' }).click()
  await page.getByRole('link', { name: 'რანგული თამაში' }).click()
  await expect(button(page, 'ძებნის შეწყვეტა')).toBeVisible()
})

test('a member on a new device goes straight into the game', async ({ browser }) => {
  const [ana, beka] = [await member(1200), await member(1200)]
  const page = await open(browser, ana)
  await button(page, 'მოძებნეთ მეტოქე').click()
  await expect.poll(async () => (await seek(beka.client)).game).toBeTruthy()
  await expect(rack(page)).toBeVisible({ timeout: 10_000 })
})

test('opponents are of similar strength, unless one has waited long', async () => {
  const [weak, strong, near] = [await member(1200), await member(1900), await member(1290)]
  expect(await seek(weak.client)).toEqual({ game: null })
  expect(await seek(strong.client)).toEqual({ game: null })
  const { game } = await seek(near.client)
  expect(game).toBeTruthy()
  // The one who waited is told of the same game, and the strong one is not.
  expect(await seek(weak.client)).toEqual({ game })
  expect(await seek(strong.client)).toEqual({ game: null })

  const patient = await member(1200)
  expect(await seek(patient.client)).toEqual({ game: null })
  const since = new Date(Date.now() - 60_000).toISOString()
  await admin.from('match_queue').update({ since }).eq('player', strong.id)
  expect((await seek(patient.client)).game).toBeTruthy()
})

test('only those who are still there and want the same time are matched', async () => {
  const [gone, quick, slow] = [await member(1200), await member(1200), await member(1200)]
  await seek(gone.client)
  const seen_at = new Date(Date.now() - 20_000).toISOString()
  await admin.from('match_queue').update({ seen_at }).eq('player', gone.id)
  expect(await seek(quick.client)).toEqual({ game: null })
  expect(await seek(slow.client, 86_400)).toEqual({ game: null })
  // A patient player is still found much later.
  await admin.from('match_queue').update({ seen_at }).eq('player', slow.id)
  expect((await seek((await member(1200)).client, 86_400)).game).toBeTruthy()
})

test('many who search at the same moment each get one opponent', async () => {
  const members = await Promise.all(Array.from({ length: 8 }, () => member(1200)))
  await Promise.all(members.map(({ client }) => seek(client)))
  const answers = await Promise.all(members.map(({ client }) => seek(client)))
  const games = answers.map((answer) => answer.game as string)
  expect(new Set(games).size).toBe(4)
  for (const game of games) expect(games.filter((g) => g === game)).toHaveLength(2)
})

test('beating a stronger player is worth more, and running out of time counts', async () => {
  const [low, high] = [await member(1200), await member(1300)]
  await seek(low.client)
  const { game: id } = await seek(high.client)
  const { data } = await admin.from('game_sessions').select('session').eq('game_id', id).single()
  const session = data!.session
  const { data: seats } = await admin.from('games').select('player_one').eq('id', id).single()
  const highSeat = seats!.player_one === high.id ? 0 : 1
  session.game.turn = highSeat
  session.clock.deadline = Date.now() - 60_000
  await admin.from('game_sessions').update({ session }).eq('game_id', id)
  // Expected score of 0.36 for the weaker: 40 * (1 - 0.36) = 26.
  const ended = await ask(low.client, { action: 'get', id })
  expect(ended.ranked.changes[highSeat]).toBe(-26)
  expect(await profile(low.id)).toEqual({ rating: 1226, wins: 1, losses: 0, draws: 0 })
  expect(await profile(high.id)).toEqual({ rating: 1274, wins: 0, losses: 1, draws: 0 })
  // Looking again changes nothing more.
  await ask(high.client, { action: 'get', id })
  expect((await profile(low.id))!.rating).toBe(1226)
})

test('guests cannot get around signing in', async () => {
  const guest = connect(SUPABASE_PUBLISHABLE_KEY!)
  await guest.auth.signInAnonymously()
  for (const body of [{ action: 'standing' }, { action: 'set-name', name: 'x' }, { action: 'seek', turnSeconds: 180 }]) {
    expect(await ask(guest, body)).toEqual({ error: 'account-needed' })
  }
})

test('a friendly game leaves the ratings alone', async () => {
  const [ana, beka] = [await member(1200), await member(1200)]
  const game = await ask(ana.client, { action: 'create' })
  await ask(beka.client, { action: 'join', id: game.id })
  const over = await ask(ana.client, { action: 'move', id: game.id, version: 1, move: { type: 'resign' } })
  expect(over).toMatchObject({ ranked: null, view: { status: 'finished' } })
  expect((await profile(ana.id))!.rating).toBe(1200)
})

test('deleting the account gives the opponent the win and removes everything', async ({ browser }) => {
  const [ana, beka] = [await member(1200), await member(1200)]
  await seek(ana.client, 86_400)
  expect((await seek(beka.client, 86_400)).game).toBeTruthy()
  const page = await open(browser, ana)
  await button(page, 'ანგარიშის წაშლა').click()
  await page.getByRole('dialog').getByRole('button', { name: 'ანგარიშის წაშლა' }).click()
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
  expect(await profile(beka.id)).toMatchObject({ rating: 1220, wins: 1 })
  expect(await profile(ana.id)).toBeNull()
  expect((await admin.auth.admin.getUserById(ana.id)).data.user).toBeNull()
  expect((await admin.from('games').select('id').or(`player_one.eq.${ana.id},player_two.eq.${ana.id}`)).data).toEqual([])
})

test('signing out leaves a guest who can still play', async ({ browser }) => {
  const page = await open(browser, await member(1200))
  await button(page, 'გასვლა').click()
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
  await page.getByRole('link', { name: 'მთავარი' }).click()
  await button(page, 'მოიწვიეთ მეგობარი').click()
  await expect(page.getByLabel('მოსაწვევი ბმული')).toBeVisible()
})
