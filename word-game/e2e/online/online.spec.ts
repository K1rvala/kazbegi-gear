import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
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
async function setGame(id: string, change: Partial<GameState> = {}, secondsLeft?: number) {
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
        ...(secondsLeft && { clock: { turnSeconds: 180, deadline: Date.now() + secondsLeft * 1000 } }),
      },
    })
    .eq('game_id', id)
  expect(error).toBeNull()
}

/** Two players, each in a browser of their own, in one game. */
async function twoPlayers(browser: Browser, change?: Partial<GameState>, secondsLeft?: number) {
  const [ana, beka] = await Promise.all(
    [0, 1].map(async () => (await browser.newContext()).newPage()),
  ) as [Page, Page]
  await ana.goto('/')
  await button(ana, 'ითამაშეთ ონლაინ').click()
  await expect(ana.getByRole('heading', { name: 'მოიწვიეთ მეტოქე' })).toBeVisible()
  await setGame(idOf(ana), change, secondsLeft)
  await beka.goto(await ana.getByLabel('მოსაწვევი ბმული').inputValue())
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
  await button(ana, 'ითამაშეთ ონლაინ').click()
  await expect(ana.getByText('დრო ერთ სვლაზე: 3 წუთი.')).toBeVisible()
  await beka.goto(ana.url())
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

test('a third player is told the game is full', async ({ browser, page }) => {
  const { ana } = await twoPlayers(browser)
  await page.goto(ana.url())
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
  await page.goto('/#game=00000000-0000-4000-8000-000000000000')
  await expect(page.getByText('ასეთი თამაში ვერ მოიძებნა.')).toBeVisible()
  await page.getByRole('link', { name: 'მთავარი' }).click()
  await expect(button(page, 'ითამაშეთ ონლაინ')).toBeVisible()
})

test('the game on one device is still there', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'ორი მოთამაშე ერთ მოწყობილობაზე' }).click()
  await expect(page.getByText('მოთამაშე 1-ის სვლაა')).toBeVisible()
})

test('menu and invitation have no accessibility violations', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, 'ითამაშეთ ონლაინ')).toBeVisible()
  await expect(button(page, 'ლექსიკონის წყაროები')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await button(page, 'ითამაშეთ ონლაინ').click()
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
    expect((await client.rpc('create_game', { player: game.id, session: {} })).error?.code).toBe(DENIED)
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
