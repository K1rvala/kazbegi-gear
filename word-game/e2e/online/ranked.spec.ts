import { createHash, randomBytes, randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { admin, browserOf, button, connect, member, rack, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, tokenKey, unique, type Member } from './helpers.ts'

// Players here find each other by themselves, so two tests at once would mix them up.
test.describe.configure({ mode: 'default' })

async function open(browser: Browser, player: Member) {
  const page = await browserOf(browser, player)
  await page.goto('/#ranked')
  return page
}

const ask = async (client: SupabaseClient, body: object) => {
  const { data, error } = await client.functions.invoke('game', { body })
  return error ? { error: (await error.context.json()).error as string } : data
}
const seek = (client: SupabaseClient, turnSeconds = 180) => ask(client, { action: 'seek', turnSeconds })
const profile = async (id: string) =>
  (await admin.from('profiles').select('rating, wins, losses, draws').eq('player', id).maybeSingle()).data

// A page left open would go on looking for an opponent, and find the next test's.
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

test.beforeEach(async () => {
  await admin.from('match_queue').delete().gte('turn_seconds', 0)
})

test('nothing can be played without signing in', async ({ page }) => {
  for (const hash of ['', '#local', '#ranked', '#game=00000000-0000-4000-8000-000000000000']) {
    await page.goto(`/${hash}`)
    await page.reload()
    await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
    await expect(button(page, 'Apple-ით შესვლა')).toBeVisible()
    await expect(page.getByRole('button')).toHaveCount(2)
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})

test('signing in goes through Google', async ({ page }) => {
  await pretendGoogle(page)
  await page.goto('/')
  const start = page.waitForRequest(/\/auth\/v1\/authorize/)
  await button(page, 'Google-ით შესვლა').click()
  const sent = new URL((await start).url()).searchParams
  expect(sent.get('provider')).toBe('google')
  expect(sent.get('redirect_to')).toBe(new URL('/', test.info().project.use.baseURL).href)
  expect(sent.get('code_challenge')).toBeTruthy()
  await expect(page.getByText('Google', { exact: true })).toBeVisible()
})

test('someone inside another app is told to use a real browser', async ({ browser }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605 [FBAN/MessengerForiOS;FBAV/500.0]' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Chrome')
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

/** Players from before signing in was required are still guests. */
async function guest(browser: Browser) {
  const { data } = await connect().auth.signInAnonymously()
  const page = await browserOf(browser, { session: data.session! })
  return page
}

test('a guest who has played becomes the account, or signs in to one that exists', async ({ browser }) => {
  const page = await guest(browser)
  await pretendGoogle(page)
  await page.goto('/')
  await button(page, 'Google-ით შესვლა').click()
  await expect(page).toHaveURL('https://accounts.google.com/signin')
  // What Supabase answers if that Google account has played before.
  await page.goto('/?error=server_error&error_code=identity_already_exists&error_description=x#error=server_error')
  await expect(page).toHaveURL(/\/auth\/v1\/authorize\?provider=google/)
})

test('a guest can sign in even if Supabase does not link accounts', async ({ browser }) => {
  const page = await guest(browser)
  await pretendGoogle(page, false)
  await page.goto('/')
  await button(page, 'Google-ით შესვლა').click()
  await expect(page).toHaveURL(/\/auth\/v1\/authorize\?provider=google/)
})

test('an invited friend signs in, chooses a name and is in the game', async ({ page, baseURL }) => {
  const host = await member()
  const { id } = await ask(host.client, { action: 'create' })
  await pretendGoogle(page)
  await page.goto(`/#game=${id}`)
  await expect(page.getByText('თქვენ თამაშში მოგიწვიეს.')).toBeVisible()
  await button(page, 'Google-ით შესვლა').click()
  await expect(page.getByText('Google', { exact: true })).toBeVisible()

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
  await page.getByLabel('თქვენი სახელი').fill(unique('სტუმარი'))
  await button(page, 'გაგრძელება').click()
  await expect(rack(page)).toBeVisible()
  await expect(page).toHaveURL(`${baseURL}/#game=${id}`)
  await expect(page.locator('.score').first()).toContainText(host.name)
})

test('coming back without having signed in is explained', async ({ page }) => {
  await page.goto('/?error=server_error&error_code=unexpected_failure#error=server_error')
  await expect(page.getByRole('alert')).toHaveText('შესვლა ვერ მოხერხდა. სცადეთ თავიდან.')
  await expect(page).toHaveURL(/:4174\/$/)
  // Changing one's mind needs no message.
  await page.goto('/?error=access_denied#error=access_denied')
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('two members find each other, play, and their ratings change', async ({ browser }) => {
  const [ana, beka] = [await member({ name: null }), await member({ name: null })]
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
  const ana = await member()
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

test('opponents are of similar strength, unless one has waited long', async () => {
  const [weak, strong, near] = [await member(), await member({ rating: 1900 }), await member({ rating: 1290 })]
  expect(await seek(weak.client)).toEqual({ game: null })
  expect(await seek(strong.client)).toEqual({ game: null })
  const { game } = await seek(near.client)
  expect(game).toBeTruthy()
  // The one who waited is told of the same game, and the strong one is not.
  expect(await seek(weak.client)).toEqual({ game })
  expect(await seek(strong.client)).toEqual({ game: null })

  const patient = await member()
  expect(await seek(patient.client)).toEqual({ game: null })
  const since = new Date(Date.now() - 60_000).toISOString()
  await admin.from('match_queue').update({ since }).eq('player', strong.id)
  expect((await seek(patient.client)).game).toBeTruthy()
})

test('only those who are still there and want the same time are matched', async () => {
  const [gone, quick, slow] = [await member(), await member(), await member()]
  await seek(gone.client)
  const seen_at = new Date(Date.now() - 20_000).toISOString()
  await admin.from('match_queue').update({ seen_at }).eq('player', gone.id)
  expect(await seek(quick.client)).toEqual({ game: null })
  expect(await seek(slow.client, 86_400)).toEqual({ game: null })
  // A patient player is still found much later.
  await admin.from('match_queue').update({ seen_at }).eq('player', slow.id)
  expect((await seek((await member()).client, 86_400)).game).toBeTruthy()
})

test('many who search at the same moment each get one opponent', async () => {
  const members = await Promise.all(Array.from({ length: 8 }, () => member()))
  await Promise.all(members.map(({ client }) => seek(client)))
  const answers = await Promise.all(members.map(({ client }) => seek(client)))
  const games = answers.map((answer) => answer.game as string)
  expect(new Set(games).size).toBe(4)
  for (const game of games) expect(games.filter((g) => g === game)).toHaveLength(2)
})

test('beating a stronger player is worth more, and running out of time counts', async () => {
  const [low, high] = [await member(), await member({ rating: 1300 })]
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
  const guest = connect()
  await guest.auth.signInAnonymously()
  const id = '00000000-0000-4000-8000-000000000000'
  for (const body of [
    { action: 'standing' }, { action: 'set-name', name: 'x' }, { action: 'seek', turnSeconds: 180 },
    { action: 'create' }, { action: 'join', id }, { action: 'get', id }, { action: 'report', word: 'კაცი', kind: 'wrong' },
  ]) {
    expect(await ask(guest, body)).toEqual({ error: 'account-needed' })
  }
})

test('a friendly game leaves the ratings alone', async () => {
  const [ana, beka] = [await member(), await member()]
  const game = await ask(ana.client, { action: 'create' })
  await ask(beka.client, { action: 'join', id: game.id })
  const over = await ask(ana.client, { action: 'move', id: game.id, version: 1, move: { type: 'resign' } })
  expect(over).toMatchObject({ ranked: null, view: { status: 'finished' } })
  expect((await profile(ana.id))!.rating).toBe(1200)
})

test('deleting the account gives the opponent the win and removes everything', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  await seek(ana.client, 86_400)
  expect((await seek(beka.client, 86_400)).game).toBeTruthy()
  const page = await open(browser, ana)
  await page.locator('.profile .person').click()
  await button(page, 'ანგარიშის წაშლა').click()
  await page.getByRole('dialog').getByRole('button', { name: 'ანგარიშის წაშლა' }).click()
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
  expect(await profile(beka.id)).toMatchObject({ rating: 1220, wins: 1 })
  expect(await profile(ana.id)).toBeNull()
  expect((await admin.auth.admin.getUserById(ana.id)).data.user).toBeNull()
  expect((await admin.from('games').select('id').or(`player_one.eq.${ana.id},player_two.eq.${ana.id}`)).data).toEqual([])
})

test('signing out closes the game', async ({ browser }) => {
  const page = await open(browser, await member())
  await page.locator('.profile .person').click()
  await button(page, 'გასვლა').click()
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
  await page.goto('/#local')
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
})

test('an account deleted elsewhere must sign in again', async ({ browser }) => {
  const ana = await member()
  const page = await open(browser, ana)
  await expect(page.getByText(ana.name).first()).toBeVisible()
  await admin.auth.admin.deleteUser(ana.id)
  await button(page, 'მოძებნეთ მეტოქე').click()
  await expect(button(page, 'Google-ით შესვლა')).toBeVisible()
})
