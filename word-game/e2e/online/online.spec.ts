import { execFileSync } from 'node:child_process'
import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { loadWordList } from '../../src/dictionary/load-node.ts'
import { wordFinder } from '../../src/game/deal.ts'
import { newGame, type GameState } from '../../src/game/game.ts'
import type { OnlineGame } from '../../src/online/protocol.ts'
import { seeded } from '../../test/game/helpers.ts'

const canFormWord = wordFinder(loadWordList())
const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env
const connect = (key: string) => createClient(SUPABASE_URL!, key, { auth: { persistSession: false } })
const admin = connect(SUPABASE_SECRET_KEY!)

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const square = (page: Page, row: number, col: number) =>
  page.locator(`[data-row="${row}"][data-col="${col}"]`)
const rack = (page: Page) => page.locator('.rack')
const idOf = (page: Page) => page.url().split('#game=')[1]!

async function lay(page: Page, word: string, row: number, col: number) {
  for (const [i, letter] of [...word].entries()) {
    await rack(page).getByRole('button', { name: new RegExp(`^${letter},`) }).first().click()
    await square(page, row, col + i).click()
  }
}

/** Gives a waiting game known racks, before the second player joins. */
async function setGame(id: string, change: Partial<GameState> = {}, secondsLeft?: number, name = '') {
  const game: GameState = {
    ...newGame(seeded(1)),
    players: [
      { rack: [...'კაციბბბ'], score: 0 },
      { rack: [...'დჟჟჟჟჟჟ'], score: 0 },
    ],
    ...change,
  }
  const { error } = await admin
    .from('game_sessions')
    .update({
      session: {
        game,
        log: [],
        names: [name || null, null],
        ...(secondsLeft && { clock: { turnSeconds: 180, deadline: Date.now() + secondsLeft * 1000 } }),
      },
    })
    .eq('game_id', id)
  expect(error).toBeNull()
}

/** Opens an invitation as someone who has not played online before. */
async function accept(page: Page, url: string, name = '') {
  await page.goto(url)
  await page.getByLabel('თქვენი სახელი').fill(name)
  await button(page, 'თამაშის დაწყება').click()
}

/** Two players, each in a browser of their own, in one game. */
async function twoPlayers(
  browser: Browser, change?: Partial<GameState>, secondsLeft?: number, names: [string, string] = ['', ''],
) {
  const [ana, beka] = await Promise.all(
    [0, 1].map(async () => (await browser.newContext()).newPage()),
  ) as [Page, Page]
  await ana.goto('/')
  await ana.getByLabel('თქვენი სახელი').fill(names[0])
  await button(ana, 'მოიწვიეთ მეგობარი').click()
  await expect(ana.getByRole('heading', { name: 'მოიწვიეთ მეტოქე' })).toBeVisible()
  await setGame(idOf(ana), change, secondsLeft, names[0])
  await accept(beka, await ana.getByLabel('მოსაწვევი ბმული').inputValue(), names[1])
  // Ana's page moves on by itself.
  await expect(rack(ana)).toBeVisible()
  await expect(rack(beka)).toBeVisible()
  return { ana, beka }
}

test('two players invite, join and take turns live', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser)
  await expect(rack(ana).getByRole('button', { name: /^კ,/ })).toBeVisible()
  await expect(beka.getByRole('status')).toContainText('მეტოქის სვლაა')
  await expect(button(beka, 'გამოტოვება')).toBeDisabled()

  await lay(ana, 'კაცი', 7, 7)
  await button(ana, 'სვლა').click()
  await expect(square(beka, 7, 7)).toHaveAccessibleName(/: კ,/, { timeout: 5000 })
  await expect(beka.getByTestId('score-0')).toHaveText('18')
  await expect(button(ana, 'გამოტოვება')).toBeDisabled()

  await lay(beka, 'დ', 6, 8)
  await button(beka, 'სვლა').click()
  await expect(ana.getByTestId('score-1')).toHaveText('5', { timeout: 5000 })
  await expect(button(ana, 'გამოტოვება')).toBeEnabled()
})

test('tells each player who won', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser, {
    bag: [],
    players: [
      { rack: [...'კაცი'], score: 0 },
      { rack: ['ჟ'], score: 0 },
    ],
  })
  await lay(ana, 'კაცი', 7, 7)
  await button(ana, 'სვლა').click()
  await expect(ana.getByRole('heading', { name: 'თქვენ გაიმარჯვეთ' })).toBeVisible()
  await expect(beka.getByRole('heading', { name: 'მეტოქემ გაიმარჯვა' })).toBeVisible()
})

test('the clock counts down and running out of time loses', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser, {}, 10)
  for (const page of [ana, beka]) await expect(page.getByRole('timer')).toHaveText(/^0:0[1-9]$/)
  await expect(ana.getByRole('heading', { name: 'მეტოქემ გაიმარჯვა' })).toBeVisible({ timeout: 15_000 })
  await expect(ana.locator('.cover')).toContainText('დრო ამოგეწურათ')
  await expect(beka.getByRole('heading', { name: 'თქვენ გაიმარჯვეთ' })).toBeVisible()
  await expect(beka.locator('.cover')).toContainText('მეტოქეს დრო ამოეწურა')
})

test('the chosen time starts after both first turns', async ({ browser }) => {
  const [ana, beka] = (await Promise.all(
    [0, 1].map(async () => (await browser.newContext()).newPage()),
  )) as [Page, Page]
  await ana.goto('/')
  await ana.getByText('3 წუთი').click()
  await button(ana, 'მოიწვიეთ მეგობარი').click()
  await expect(ana.getByText('დრო ერთ სვლაზე: 3 წუთი.')).toBeVisible()
  await accept(beka, ana.url())
  const pass = async (page: Page) => {
    await button(page, 'გამოტოვება').click()
    await page.getByRole('dialog').getByRole('button', { name: 'გამოტოვება' }).click()
  }
  await expect(ana.getByRole('timer')).toHaveText('3:00')
  await pass(ana)
  await expect(button(beka, 'გამოტოვება')).toBeEnabled()
  await expect(beka.getByRole('timer')).toHaveText('3:00')
  await pass(beka)
  await expect(ana.getByRole('timer')).toHaveText(/^2:5\d$/)
})

test('a player can resign while the opponent plays', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser)
  await button(beka, 'დანებება').click()
  const dialog = beka.getByRole('dialog', { name: 'ნამდვილად ნებდებით?' })
  await expect(dialog).toBeVisible()
  await lay(ana, 'კაცი', 7, 7)
  await button(ana, 'სვლა').click()
  await expect(beka.getByTestId('score-0')).toHaveText('18')
  // The opponent's move must not close the question.
  await dialog.getByRole('button', { name: 'დანებება' }).click()
  await expect(ana.getByRole('heading', { name: 'თქვენ გაიმარჯვეთ' })).toBeVisible()
  await expect(ana.locator('.cover')).toContainText('მეტოქე დანებდა')
  await expect(beka.locator('.cover')).toContainText('თქვენ დანებდით')
})

test('players see each other’s names, also in the list of games', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser, {}, undefined, ['ანა', 'ბექა'])
  await expect(ana.locator('.score').nth(1)).toContainText('ბექა')
  await expect(beka.locator('.score').first()).toContainText('ანა')
  await expect(ana).toHaveTitle('● თქვენი სვლაა')
  await expect(beka).toHaveTitle('სიტყვა სიტყვაზე')

  for (const [page, opponent, state] of [[ana, 'ბექა', 'თქვენი სვლაა'], [beka, 'ანა', 'მეტოქის სვლაა']] as const) {
    await page.getByRole('link', { name: 'მთავარი' }).click()
    const game = page.getByRole('navigation', { name: 'თქვენი თამაშები' }).getByRole('link')
    await expect(game).toContainText(opponent)
    await expect(game).toContainText(state)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
    await expect(page.getByLabel('თქვენი სახელი')).toHaveValue(opponent === 'ანა' ? 'ბექა' : 'ანა')
  }
})

test('a long name leaves room for the points on a phone', async ({ browser }) => {
  const { ana } = await twoPlayers(browser, {}, undefined, ['', 'მ'.repeat(20)])
  await ana.setViewportSize({ width: 360, height: 640 })
  for (const player of [0, 1]) await expect(ana.getByTestId(`score-${player}`)).toBeInViewport({ ratio: 1 })
  expect(await ana.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('both players can move on to one more game', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser, {}, undefined, ['ანა', 'ბექა'])
  const first = ana.url()
  await button(ana, 'დანებება').click()
  await ana.getByRole('dialog').getByRole('button', { name: 'დანებება' }).click()
  await expect(beka.getByRole('heading', { name: 'თქვენ გაიმარჯვეთ' })).toBeVisible()
  await button(ana, 'კიდევ ერთი თამაში').click()
  await expect(rack(ana)).toBeVisible()
  expect(ana.url()).not.toBe(first)

  await expect(beka.getByText('მეტოქეს კიდევ ერთი თამაში სურს.')).toBeVisible()
  await button(beka, 'კიდევ ერთი თამაში').click()
  await expect(rack(beka)).toBeVisible()
  expect(beka.url()).toBe(ana.url())
  // The one who went second now begins.
  await expect(button(beka, 'გამოტოვება')).toBeEnabled()
  await expect(button(ana, 'გამოტოვება')).toBeDisabled()
  await expect(ana.locator('.score').first()).toContainText('ბექა')
})

test('asking for another game at the same moment makes only one', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser)
  await button(ana, 'დანებება').click()
  await ana.getByRole('dialog').getByRole('button', { name: 'დანებება' }).click()
  await expect(button(beka, 'კიდევ ერთი თამაში')).toBeVisible()
  const first = idOf(ana)
  await Promise.all([ana, beka].map((page) => button(page, 'კიდევ ერთი თამაში').click()))
  await expect(rack(ana)).toBeVisible()
  await expect(rack(beka)).toBeVisible()
  expect(idOf(ana)).not.toBe(first)
  expect(idOf(beka)).toBe(idOf(ana))
})

test('a player can report a word', async ({ browser }) => {
  const { ana } = await twoPlayers(browser)
  const word = 'ბაბბა'
  await lay(ana, 'ბაბ', 7, 7)
  await button(ana, 'სიტყვის შესახებ მოგვწერეთ').click()
  const dialog = ana.getByRole('dialog')
  // Starts with the word that has just been refused.
  await expect(dialog.getByLabel('სიტყვა')).toHaveValue('ბაბ')
  expect((await new AxeBuilder({ page: ana }).analyze()).violations).toEqual([])
  await dialog.getByLabel('სიტყვა').fill('კაცი')
  await button(ana, 'გაგზავნა').click()
  await expect(dialog.getByRole('alert')).toHaveText('ეს სიტყვა სიაში უკვე არის.')
  await dialog.getByLabel('სიტყვა').fill(word)
  await button(ana, 'გაგზავნა').click()
  await expect(dialog.getByRole('status')).toHaveText('გმადლობთ! სიტყვას შევამოწმებთ.')
  await button(ana, 'დახურვა').click()
  await expect(square(ana, 7, 7)).toHaveAccessibleName(/: ბ,/)
  const { data } = await admin.from('word_reports').select('word, kind').eq('word', word)
  expect(data).toContainEqual({ word, kind: 'missing' })
})

test('a player can turn notifications on and off', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  // A test browser has no push service, so this stands in for one.
  await page.addInitScript(() => {
    let subscription: object | null = null
    const target = {
      endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`,
      keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
    }
    PushManager.prototype.getSubscription = async () => subscription as PushSubscription | null
    PushManager.prototype.subscribe = async () =>
      (subscription = {
        toJSON: () => target,
        unsubscribe: async () => !(subscription = null),
      }) as unknown as PushSubscription
  })
  await page.goto('/')
  await button(page, 'მოიწვიეთ მეგობარი').click()
  await button(page, 'შემატყობინეთ, როცა ჩემი სვლა იქნება').click()
  await expect(button(page, 'შეტყობინებები ჩართულია')).toBeVisible()
  const { data: game } = await admin.from('games').select('player_one').eq('id', idOf(page)).single()
  const { data } = await admin.from('push_targets').select().eq('player', game!.player_one)
  expect(data).toHaveLength(1)
  await button(page, 'შეტყობინებები ჩართულია').click()
  await expect(button(page, 'შემატყობინეთ, როცა ჩემი სვლა იქნება')).toBeVisible()
})

test('a push message becomes a notification, unless the game is in view', async ({ baseURL }) => {
  // The lighter browser of the other tests refuses all notifications.
  const browser = await chromium.launch({ channel: 'chromium' })
  const context = await browser.newContext({ baseURL: baseURL! })
  const page = await context.newPage()
  await context.grantPermissions(['notifications'], { origin: baseURL! })
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
  })
  const cdp = await context.newCDPSession(page)
  const registration = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations: [r] }) => r && resolve(r.registrationId)),
  )
  await cdp.send('ServiceWorker.enable')
  const registrationId = await registration
  const send = (game: string, event: string) =>
    cdp.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(page.url()).origin, registrationId, data: JSON.stringify({ game, event }),
    })
  const shown = () =>
    page.evaluate(async () => {
      const { getNotifications } = ServiceWorkerRegistration.prototype
      const all = await getNotifications.call(await navigator.serviceWorker.ready)
      return all.map(({ title, body, tag }) => ({ title, body, tag }))
    })

  await page.evaluate(() => (location.hash = '#game=in-view'))
  await send('in-view', 'turn')
  await send('elsewhere', 'turn')
  await expect.poll(shown).toEqual([{ title: 'სიტყვა სიტყვაზე', body: 'თქვენი სვლაა', tag: 'elsewhere' }])
  await send('elsewhere', 'over')
  await expect.poll(async () => (await shown()).map((n) => n.body)).toEqual(['თამაში დასრულდა'])

  // Nobody can click a notification in a test, so this tells the worker that someone did.
  await context.serviceWorkers()[0]!.evaluate(`(async () => {
    const [notification] = await registration.getNotifications()
    dispatchEvent(new NotificationEvent('notificationclick', { notification }))
  })()`)
  await expect(page).toHaveURL(/#game=elsewhere$/)
  await browser.close()
})

test('a check against bots comes before signing in, if it is on', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile = {
        render: (place, options) => { setTimeout(() => options.callback('token for ' + options.sitekey)); return '1' },
        remove() {},
      }`,
    }),
  )
  const signUp = page.waitForRequest('**/auth/v1/signup')
  await page.goto(process.env.CHECKED_URL!)
  await button(page, 'მოიწვიეთ მეგობარი').click()
  expect((await signUp).postDataJSON()).toMatchObject({
    gotrue_meta_security: { captcha_token: 'token for test-site-key' },
  })
  await expect(page.getByLabel('მოსაწვევი ბმული')).toBeVisible()
  await expect(page.locator('.bot-check')).toHaveCount(0)
})

test('without the bot check’s script, signing in can be retried', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort())
  await page.goto(process.env.CHECKED_URL!)
  await button(page, 'მოიწვიეთ მეგობარი').click()
  await expect(page.getByRole('alert')).toHaveText('კავშირი ვერ დამყარდა. სცადეთ თავიდან.')
  await expect(button(page, 'მოიწვიეთ მეგობარი')).toBeEnabled()
})

test('the nightly clean-up deletes only what is old', async () => {
  const player = async () => {
    const client = connect(SUPABASE_PUBLISHABLE_KEY!)
    return (await client.auth.signInAnonymously()).data.user!.id
  }
  const [ana, beka] = [await player(), await player()]
  const days = (count: number) => new Date(Date.now() - count * 86_400_000).toISOString()
  const add = async (second: string | null, status: string, age: number) => {
    const id = crypto.randomUUID()
    const session = { game: { turn: 0, status }, log: [] }
    expect((await admin.rpc('create_game', { new_id: id, player: ana, second_player: second, session })).error).toBeNull()
    expect((await admin.from('games').update({ updated_at: days(age), finished: status === 'finished' }).eq('id', id)).error).toBeNull()
    return id
  }
  const old = [await add(null, 'playing', 8), await add(beka, 'finished', 31), await add(beka, 'playing', 91)]
  const kept = [await add(null, 'playing', 6), await add(beka, 'finished', 29), await add(beka, 'playing', 89)]
  // The function is not open to the API, so this does what the nightly job does.
  const sql = (query: string) =>
    execFileSync('docker', ['exec', 'supabase_db_word-game', 'psql', '-U', 'postgres', '-Atc', query], { encoding: 'utf8' }).trim()
  const gone = await player()
  sql(`update auth.users set created_at = now() - interval '31 days', last_sign_in_at = now() - interval '31 days' where id in ('${gone}', '${ana}')`)
  expect(sql(`select command from cron.job where jobname = 'clean-up'`)).toBe('select public.clean_up()')
  sql('select public.clean_up()')

  const { data } = await admin.from('games').select('id').in('id', [...old, ...kept])
  expect(data!.map((row) => row.id).sort()).toEqual(kept.sort())
  const users = sql(`select id from auth.users where id in ('${gone}', '${ana}', '${beka}')`).split('\n')
  expect(users.sort()).toEqual([ana, beka].sort())
})

test('a third player is told the game is full', async ({ browser, page }) => {
  const { ana } = await twoPlayers(browser)
  await accept(page, ana.url())
  await expect(page.getByText('ამ თამაშში უკვე ორი მოთამაშეა.')).toBeVisible()
})

test('a player can reload, or come back from the menu', async ({ browser }) => {
  const { ana } = await twoPlayers(browser)
  await ana.reload()
  await expect(rack(ana).getByRole('button', { name: /^კ,/ })).toBeVisible()
  await ana.getByRole('link', { name: 'მთავარი' }).click()
  await ana.getByRole('navigation', { name: 'თქვენი თამაშები' }).getByRole('link').click()
  await expect(rack(ana).getByRole('button', { name: /^კ,/ })).toBeVisible()
})

test('a lost connection keeps the tiles in place and can be retried', async ({ browser }) => {
  const { ana, beka } = await twoPlayers(browser)
  await lay(ana, 'კაცი', 7, 7)
  await ana.route('**/functions/v1/game', (route) => route.abort())
  await button(ana, 'სვლა').click()
  await expect(ana.getByRole('status')).toHaveText('კავშირი ვერ დამყარდა. სცადეთ თავიდან.')
  await expect(square(ana, 7, 7)).toHaveAccessibleName(/: კ,/)
  await ana.unroute('**/functions/v1/game')
  await button(ana, 'სვლა').click()
  await expect(beka.getByTestId('score-0')).toHaveText('18')
})

test('works without live updates, by looking now and then', async ({ browser }) => {
  test.setTimeout(60_000)
  const { ana, beka } = await twoPlayers(browser)
  await beka.routeWebSocket(/realtime/, () => {})
  await beka.reload()
  await expect(rack(beka)).toBeVisible()
  await lay(ana, 'კაცი', 7, 7)
  await button(ana, 'სვლა').click()
  await expect(beka.getByTestId('score-0')).toHaveText('18', { timeout: 25_000 })
})

test('an unknown game says so', async ({ page }) => {
  await accept(page, '/#game=00000000-0000-4000-8000-000000000000')
  await expect(page.getByText('ასეთი თამაში ვერ მოიძებნა.')).toBeVisible()
  await page.getByRole('link', { name: 'მთავარი' }).click()
  await expect(button(page, 'მოიწვიეთ მეგობარი')).toBeVisible()
})

test('the game on one device is still there', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'ითამაშეთ ამ მოწყობილობაზე' }).click()
  await button(page, 'ორი მოთამაშე ერთ მოწყობილობაზე').click()
  await expect(page.getByText('მოთამაშე 1-ის სვლაა')).toBeVisible()
})

test('menu and invitation have no accessibility violations', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, 'მოიწვიეთ მეგობარი')).toBeVisible()
  await expect(button(page, 'ლექსიკონის წყაროები')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await button(page, 'მოიწვიეთ მეგობარი').click()
  await expect(page.getByLabel('მოსაწვევი ბმული')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})

test('the database keeps every secret from players', async () => {
  const [ana, stranger] = [connect(SUPABASE_PUBLISHABLE_KEY!), connect(SUPABASE_PUBLISHABLE_KEY!)]
  await ana.auth.signInAnonymously()
  await stranger.auth.signInAnonymously()
  const { data: game } = await ana.functions.invoke('game', { body: { action: 'create' } })
  const DENIED = '42501'

  for (const client of [ana, stranger]) {
    expect((await client.from('game_sessions').select()).error?.code).toBe(DENIED)
    expect((await client.from('games').update({ version: 9 }).eq('id', game.id)).error?.code).toBe(DENIED)
    expect((await client.from('games').delete().eq('id', game.id)).error?.code).toBe(DENIED)
    const save = { game: game.id, expected_version: 0, second_player: null, new_session: {} }
    expect((await client.rpc('save_game', save)).error?.code).toBe(DENIED)
    expect((await client.rpc('create_game', { new_id: game.id, player: game.id, second_player: null, session: {} })).error?.code).toBe(DENIED)
    for (const table of ['word_reports', 'push_targets', 'profiles', 'match_queue']) {
      expect((await client.from(table).select()).error?.code).toBe(DENIED)
      expect((await client.from(table).insert({})).error?.code).toBe(DENIED)
    }
    expect((await client.rpc('report_word', { player: game.id, word: 'კაცი', kind: 'wrong' })).error?.code).toBe(DENIED)
    expect((await client.rpc('add_push_target', { player: game.id, endpoint: '', p256dh: '', auth: '' })).error?.code).toBe(DENIED)
    expect((await client.rpc('clean_up')).error?.code).toBe(DENIED)
    expect((await client.rpc('leaderboard', { viewer: game.id })).error?.code).toBe(DENIED)
    expect((await client.rpc('rate_players', { one: game.id, two: game.id, score: 1 })).error?.code).toBe(DENIED)
    const search = { seeker: game.id, seconds: 180, new_id: game.id, session: {} }
    expect((await client.rpc('find_match', search)).error?.code).toBe(DENIED)
  }
  expect((await ana.from('games').select()).data).toHaveLength(1)
  expect((await stranger.from('games').select()).data).toEqual([])
})

test('a player can start 20 games an hour, each with a word to play', async () => {
  const player = connect(SUPABASE_PUBLISHABLE_KEY!)
  await player.auth.signInAnonymously()
  const create = () => player.functions.invoke('game', { body: { action: 'create' } })
  const first = await Promise.all(Array.from({ length: 10 }, create))
  const second = await Promise.all(Array.from({ length: 10 }, create))
  expect([...first, ...second].filter((r) => r.error)).toEqual([])
  const racks = [...first, ...second].map((r) => (r.data as OnlineGame).view.rack)
  expect(racks.filter((rack) => !canFormWord(rack))).toEqual([])
  expect((await create()).error?.context.status).toBe(429)
})
