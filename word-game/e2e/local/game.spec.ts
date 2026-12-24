import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { Level } from '../../src/game/bot.ts'
import { newGame, type GameState } from '../../src/game/game.ts'
import { emptyBoard, placeTiles } from '../../src/game/board.ts'
import { lay as layWord, seeded } from '../../test/game/helpers.ts'

const KEY = 'word-game/session/1'

/** Opens the app on a saved game with known racks. */
async function open(page: Page, first = 'კაციბბ_', second = 'უდააააა', change: Partial<GameState> = {}, computer?: Level) {
  const game: GameState = {
    ...newGame(seeded(1)),
    players: [
      { rack: [...first], score: 0 },
      { rack: [...second], score: 0 },
    ],
    ...change,
  }
  await page.addInitScript(
    ([key, session]) => {
      if (!localStorage.getItem(key!)) localStorage.setItem(key!, session!)
    },
    [KEY, JSON.stringify({ game, log: [], computer })],
  )
  await page.goto('/')
}

const TOGETHER = 'ორი მოთამაშე ერთ მოწყობილობაზე'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const reveal = (page: Page) => button(page, 'აჩვენე ჩემი ასოები').click()
const square = (page: Page, row: number, col: number) =>
  page.locator(`[data-row="${row}"][data-col="${col}"]`)
const rack = (page: Page) => page.locator('.rack')
const rackTile = (page: Page, letter: string) =>
  rack(page).getByRole('button', { name: new RegExp(`^${letter}(,|$)`) }).first()
const status = (page: Page) => page.getByRole('status')

async function lay(page: Page, word: string, row: number, col: number) {
  for (const [i, letter] of [...word].entries()) {
    await rackTile(page, letter).click()
    await square(page, row, col + i).click()
  }
}

test('two players take turns and never see each other’s rack', async ({ page }) => {
  await open(page)
  await expect(page.getByText('მოთამაშე 1-ის სვლაა')).toBeVisible()
  await expect(rack(page)).toHaveCount(0)

  await reveal(page)
  await expect(button(page, 'სვლა')).toBeDisabled()
  await lay(page, 'კაცი', 7, 7)
  await expect(status(page)).toContainText('კაცი')
  await expect(status(page)).toContainText('18 ქულა')
  await button(page, 'სვლა').click()

  await expect(page.getByTestId('score-0')).toHaveText('18')
  await expect(page.getByText('მოთამაშე 2-ის სვლაა')).toBeVisible()
  await expect(rack(page)).toHaveCount(0)
  await expect(page.getByText('ტომარაში დარჩა 82 ასო')).toBeVisible()

  await reveal(page)
  await lay(page, 'დ', 6, 8)
  await button(page, 'სვლა').click()
  await expect(page.getByTestId('score-1')).toHaveText('5')
  await expect(page.getByText('მოთამაშე 1-ის სვლაა')).toBeVisible()
})

test('refuses a word that is not on the list and says why', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'ბბ', 7, 7)
  await expect(status(page)).toHaveText('სიაში არ არის: ბბ')
  await expect(button(page, 'სვლა')).toBeDisabled()
  await button(page, 'დაბრუნება').click()
  await expect(rack(page).getByRole('button')).toHaveCount(7)
})

test('marks only the word that is wrong, also on tiles already there', async ({ page }) => {
  const board = placeTiles(emptyBoard(), layWord('მყარი', 3, 8, 'down'))
  await open(page, 'კარაქიი', undefined, { board })
  await reveal(page)
  // კარაქი goes down beside მყარი, and its კ makes რკ with the რ there.
  for (const [i, letter] of [...'კარაქი'].entries()) {
    await rackTile(page, letter).click()
    await square(page, 6 + i, 9).click()
  }
  await expect(status(page)).toHaveText('კარაქი, ია სწორია, მაგრამ სიაში არ არის: რკ')
  const marked = await page.locator('.square.invalid').evaluateAll((all) =>
    all.map((s) => [(s as HTMLElement).dataset.row, (s as HTMLElement).dataset.col].join()),
  )
  expect(marked).toEqual(['6,8', '6,9'])
})

test('a word can be used only once in a game', async ({ page }) => {
  await open(page, 'დოაააააა', 'დოაააააა')
  await reveal(page)
  await lay(page, 'დო', 7, 7)
  await button(page, 'სვლა').click()
  await reveal(page)
  // დო again, down from the same დ, with an own ო below it.
  await rackTile(page, 'ო').click()
  await square(page, 8, 7).click()
  await expect(status(page)).toHaveText('ამ თამაშში უკვე გამოყენებულია: დო')
  await expect(button(page, 'სვლა')).toBeDisabled()
  await expect(page.locator('.square.invalid')).toHaveCount(2)
})

test('explains a misplaced word', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კაცი', 0, 0)
  await expect(status(page)).toHaveText('პირველი სიტყვა ცენტრალურ უჯრას უნდა ფარავდეს.')
})

test('drags tiles to the board, along it and back', async ({ page }) => {
  await open(page)
  await reveal(page)
  await rackTile(page, 'კ').dragTo(square(page, 7, 7))
  await expect(square(page, 7, 7)).toHaveAccessibleName(/: კ,/)
  await square(page, 7, 7).dragTo(square(page, 9, 9))
  await expect(square(page, 9, 9)).toHaveAccessibleName(/: კ,/)
  await expect(square(page, 7, 7)).not.toHaveAccessibleName(/: კ,/)
  await square(page, 9, 9).dragTo(rack(page))
  await expect(rack(page).getByRole('button')).toHaveCount(7)
})

test('squares keep their size when tiles are placed', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კაცი', 7, 7)
  const height = async (row: number) => (await square(page, row, 7).boundingBox())!.height
  expect(await height(7)).toBeCloseTo(await height(0), 0)
})

test('tapping a placed tile takes it back', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კ', 7, 7)
  await expect(rack(page).getByRole('button')).toHaveCount(6)
  await square(page, 7, 7).click()
  await expect(rack(page).getByRole('button')).toHaveCount(7)
})

test('asks which letter a blank stands for', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კ', 7, 7)
  await rackTile(page, 'ცარიელი').click()
  await square(page, 7, 8).click()
  await page.getByRole('dialog').getByRole('button', { name: 'უ', exact: true }).click()
  await expect(status(page)).toContainText('კუ')
  await expect(status(page)).toContainText('6 ქულა')
})

test('cancelling the blank dialog keeps the tile', async ({ page }) => {
  await open(page)
  await reveal(page)
  await rackTile(page, 'ცარიელი').click()
  await square(page, 7, 7).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(rack(page).getByRole('button')).toHaveCount(7)
})

test('exchanges chosen tiles', async ({ page }) => {
  await open(page)
  await reveal(page)
  await button(page, 'გაცვლა').click()
  await rack(page).getByRole('button').nth(0).click()
  await rack(page).getByRole('button').nth(1).click()
  await button(page, 'გაცვალე 2').click()
  await expect(page.getByText('2 ასოს გაცვლა')).toBeVisible()
  await expect(page.getByText('მოთამაშე 2-ის სვლაა')).toBeVisible()
})

test('cannot exchange when the bag is nearly empty', async ({ page }) => {
  await open(page, undefined, undefined, { bag: [...'აბგდევ'] })
  await reveal(page)
  await expect(button(page, 'გაცვლა')).toBeDisabled()
})

test('asks before passing', async ({ page }) => {
  await open(page)
  await reveal(page)
  await button(page, 'გამოტოვება').click()
  await page.getByRole('dialog').getByRole('button', { name: 'გაუქმება' }).click()
  await expect(rack(page)).toBeVisible()
  await button(page, 'გამოტოვება').click()
  await page.getByRole('dialog').getByRole('button', { name: 'გამოტოვება' }).click()
  await expect(page.getByText('მოთამაშე 2-ის სვლაა')).toBeVisible()
})

test('a reload keeps the game and hides the rack again', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კაცი', 7, 7)
  await button(page, 'სვლა').click()
  await reveal(page)
  await page.reload()
  await expect(page.getByTestId('score-0')).toHaveText('18')
  await expect(square(page, 7, 9)).toHaveAccessibleName(/: ც,/)
  await expect(rack(page)).toHaveCount(0)
})

test('shows the winner and starts again', async ({ page }) => {
  await open(page, 'კაცი', 'ჟბ', { bag: [] })
  await reveal(page)
  await lay(page, 'კაცი', 7, 7)
  await button(page, 'სვლა').click()
  await expect(page.getByRole('heading', { name: 'მოთამაშე 1-მა გაიმარჯვა' })).toBeVisible()
  await expect(page.getByTestId('score-0')).toHaveText('30')
  await expect(page.getByTestId('score-1')).toHaveText('-12')
  await button(page, 'კიდევ ერთი თამაში').click()
  await expect(page.getByText('ტომარაში დარჩა 86 ასო')).toBeVisible()
  await expect(page.getByTestId('score-0')).toHaveText('0')
})

test('resigning asks first and names who resigns', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კაცი', 7, 7)
  await button(page, 'სვლა').click()
  await button(page, 'დანებება').click()
  const dialog = page.getByRole('dialog', { name: 'მოთამაშე 2 ნებდება?' })
  await dialog.getByRole('button', { name: 'გაუქმება' }).click()
  await expect(page.getByText('მოთამაშე 2-ის სვლაა')).toBeVisible()
  await button(page, 'დანებება').click()
  await dialog.getByRole('button', { name: 'დანებება' }).click()
  await expect(page.getByRole('heading', { name: 'მოთამაშე 1-მა გაიმარჯვა' })).toBeVisible()
  await expect(page.locator('.cover')).toContainText('მოთამაშე 2 დანებდა')
  await expect(button(page, 'დანებება')).toHaveCount(0)
})

test('starting over in mid-game needs confirming', async ({ page }) => {
  await open(page, undefined, undefined, { bag: [...'აბგ'] })
  await button(page, 'ახალი თამაში').click()
  await expect(page.getByRole('dialog')).toContainText('მიმდინარე თამაში წაიშლება.')
  await page.getByRole('dialog').getByRole('button', { name: 'გაუქმება' }).click()
  await expect(page.getByText('ტომარაში დარჩა 3 ასო')).toBeVisible()
  await button(page, 'ახალი თამაში').click()
  await button(page, TOGETHER).click()
  await expect(page.getByText('ტომარაში დარჩა 86 ასო')).toBeVisible()
})

test('can be played with the keyboard alone', async ({ page }) => {
  await open(page, 'დაბბბბბ')
  await expect(button(page, 'აჩვენე ჩემი ასოები')).toBeFocused()
  await page.keyboard.press('Enter')
  await rackTile(page, 'დ').press('Enter')
  await square(page, 7, 7).press('Enter')
  await rackTile(page, 'ა').press('Enter')
  await square(page, 7, 7).focus()
  await page.keyboard.press('ArrowRight')
  await expect(square(page, 7, 8)).toBeFocused()
  await page.keyboard.press('Enter')
  await button(page, 'სვლა').press('Enter')
  await expect(page.getByTestId('score-0')).toHaveText('6')
})

test('offers a retry when the word list does not load', async ({ page }) => {
  await page.route('**/words.txt', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByText('ლექსიკონი ვერ ჩაიტვირთა.')).toBeVisible()
  await page.unroute('**/words.txt')
  await button(page, 'ხელახლა ცდა').click()
  await button(page, TOGETHER).click()
  await expect(page.getByText('მოთამაშე 1-ის სვლაა')).toBeVisible()
})

test('credits the authors of the word list', async ({ page }) => {
  await open(page)
  await button(page, 'ლექსიკონის წყაროები').click()
  const dialog = page.getByRole('dialog', { name: 'ლექსიკონის წყაროები' })
  for (const author of ['Gabriel Margiani', 'Dato Bumbeishvili', 'Kevin Scannell']) {
    await expect(dialog).toContainText(author)
  }
  await expect(dialog.getByRole('link', { name: 'CC BY 4.0' })).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => v.id)).toEqual([])
  const licences = await dialog.getByRole('link', { name: 'ლიცენზიების სრული ტექსტი' }).getAttribute('href')
  expect(await (await page.request.get(new URL(licences!, page.url()).href)).text()).toContain('Kevin Scannell')
  await button(page, 'დახურვა').click()
  await expect(dialog).toHaveCount(0)
})

test('both players start with letters that make a word', async ({ page }) => {
  // With only one word allowed, a deal that does not check for it would hardly ever fit.
  await page.route('**/words.txt', (route) => route.fulfill({ body: 'დო\n' }))
  await page.goto('/')
  await button(page, TOGETHER).click()
  const saved = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as { game: GameState }, KEY)
  const canSpell = ({ game }: { game: GameState }) =>
    game.players.map(({ rack }) => {
      const missing = ['დ', 'ო'].filter((letter) => !rack.includes(letter)).length
      return missing <= rack.filter((tile) => tile === '_').length
    })
  await expect(page.getByText('მოთამაშე 1-ის სვლაა')).toBeVisible()
  const first = await saved()
  expect(canSpell(first)).toEqual([true, true])
  await button(page, 'ახალი თამაში').click()
  await button(page, TOGETHER).click()
  await expect.poll(saved).not.toEqual(first)
  expect(canSpell(await saved())).toEqual([true, true])
})

test('survives a damaged save', async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, '{"game":{'), KEY)
  await page.goto('/')
  await button(page, TOGETHER).click()
  await expect(page.getByText('ტომარაში დარჩა 86 ასო')).toBeVisible()
})

test('the computer answers without showing its letters', async ({ page }) => {
  await open(page, 'კაციბბ_', 'დაოეკლმ', {}, 'hard')
  // Its opponent need not hand the device over.
  await lay(page, 'კაცი', 7, 7)
  await button(page, 'სვლა').click()
  await expect(status(page)).toHaveText('კომპიუტერი ფიქრობს…')
  await expect(button(page, 'გამოტოვება')).toBeDisabled()
  await expect(page.getByTestId('score-1')).not.toHaveText('0')
  await expect(button(page, 'გამოტოვება')).toBeEnabled()
  await expect(page.getByTestId('score-0')).toHaveText('18')
  await expect(rack(page).getByRole('button', { name: 'ბ, 2 ქულა' })).toHaveCount(2)
  await expect(rack(page).getByRole('button')).toHaveCount(7)
})

test('the computer still answers after a reload', async ({ page }) => {
  await open(page, undefined, 'დაოეკლმ', { turn: 1 }, 'easy')
  await page.reload()
  await expect(page.getByTestId('score-1')).not.toHaveText('0')
})

test('a new game against the computer remembers the level', async ({ page }) => {
  await page.goto('/')
  await page.getByText('რთული', { exact: true }).click()
  await button(page, 'ითამაშეთ კომპიუტერთან').click()
  await expect(page.locator('.score').getByText('კომპიუტერი')).toBeVisible()
  await expect(rack(page).getByRole('button')).toHaveCount(7)
  await button(page, 'დანებება').click()
  await page.getByRole('dialog').getByRole('button', { name: 'დანებება' }).click()
  await expect(page.getByRole('heading', { name: 'კომპიუტერმა გაიმარჯვა' })).toBeVisible()
  await button(page, 'კიდევ ერთი თამაში').click()
  await expect(page.locator('.score').getByText('კომპიუტერი')).toBeVisible()
  await button(page, 'ახალი თამაში').click()
  await expect(page.getByRole('radio', { name: 'რთული' })).toBeChecked()
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
})

test('winning is celebrated, but only when it happens', async ({ page }) => {
  await open(page, 'კაცი', 'ჟბ', { bag: [] }, 'easy')
  await lay(page, 'კაცი', 7, 7)
  await button(page, 'სვლა').click()
  await expect(page.getByTestId('party')).toBeAttached()
  // Something else on the screen must not stop it.
  await button(page, 'როგორ ვითამაშოთ').click()
  await button(page, 'დახურვა').click()
  await expect(page.getByTestId('party')).toBeAttached()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'თქვენ გაიმარჯვეთ' })).toBeVisible()
  await expect(page.getByTestId('party')).toHaveCount(0)
})

test('losing is not celebrated', async ({ page }) => {
  await open(page, undefined, undefined, {}, 'easy')
  await button(page, 'დანებება').click()
  await page.getByRole('dialog').getByRole('button', { name: 'დანებება' }).click()
  await expect(page.getByRole('heading', { name: 'კომპიუტერმა გაიმარჯვა' })).toBeVisible()
  await expect(page.getByTestId('party')).toHaveCount(0)
})

test('sounds can be turned off, and stay off', async ({ page }) => {
  await page.addInitScript(() => {
    const counts = window as unknown as { tones: number }
    counts.tones = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...when) {
      counts.tones++
      return start.apply(this, when)
    }
  })
  const tones = () => page.evaluate(() => (window as unknown as { tones: number }).tones)
  await open(page)
  await reveal(page)
  await lay(page, 'კა', 7, 7)
  console.log('audio:', await page.evaluate(async () => {
    const context = new AudioContext()
    await Promise.race([context.resume(), new Promise((done) => setTimeout(done, 1500))])
    return `${context.state}, active ${navigator.userActivation?.hasBeenActive}`
  }))
  await expect.poll(tones).toBeGreaterThan(0)
  await button(page, 'ხმა ჩართულია').click()
  const before = await tones()
  await lay(page, 'ც', 7, 9)
  expect(await tones()).toBe(before)
  await page.reload()
  await reveal(page)
  await expect(button(page, 'ხმა გამორთულია')).toBeVisible()
})

test('the start screen fits and has no accessibility violations', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, 'ითამაშეთ კომპიუტერთან')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('explains the rules and the coloured squares', async ({ page }) => {
  await open(page)
  await button(page, 'როგორ ვითამაშოთ').click()
  const dialog = page.getByRole('dialog', { name: 'როგორ ვითამაშოთ' })
  await expect(dialog.getByRole('heading', { name: 'როგორ ვითამაშოთ' })).toBeFocused()
  await expect(dialog.getByRole('heading', { name: 'როგორ ვითამაშოთ' })).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByText('მთელი სიტყვის ქულა სამმაგდება')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
  await button(page, 'დახურვა').click()
  await expect(dialog).toHaveCount(0)
})

test('has a privacy page', async ({ page }) => {
  await page.goto('/privacy.html')
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
})

test('can be installed as an app', async ({ page }) => {
  await page.goto('/')
  const read = async (path: string) => page.request.get(new URL(path, page.url()).href)
  const link = await page.locator('link[rel=manifest]').getAttribute('href')
  const manifest = (await (await read(link!)).json()) as { icons: { src: string }[] }
  for (const { src } of manifest.icons) {
    const icon = await read(src)
    expect(icon.headers()['content-type']).toBe('image/png')
  }
})

for (const [name, width, height] of [['iPhone 15', 393, 659], ['iPhone SE', 375, 667]] as const) {
  test(`every button is in view on an ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page)
    await reveal(page)
    await expect(button(page, 'გამოტოვება')).toBeInViewport({ ratio: 1 })
    await lay(page, 'კაცი', 7, 7)
    for (const label of ['სვლა', 'დაბრუნება', 'გაცვლა', 'გამოტოვება']) {
      await expect(button(page, label)).toBeInViewport({ ratio: 1 })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    // Labels must not run out of their buttons.
    expect(await page.locator('.actions .button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length)).toBe(0)
  })
}

test('fits the screen and has no accessibility violations', async ({ page }) => {
  await open(page)
  await reveal(page)
  await lay(page, 'კაცი', 7, 7)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  await expect(button(page, 'გამოტოვება')).toBeInViewport({ ratio: 1 })
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.html}`))).toEqual([])
})
