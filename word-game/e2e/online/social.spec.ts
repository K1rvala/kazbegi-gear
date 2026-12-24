import { execFileSync } from 'node:child_process'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { admin, browserOf, button, member, rack } from './helpers.ts'

const ask = async (client: SupabaseClient, body: object) => {
  const { data, error } = await client.functions.invoke('game', { body })
  if (error) throw new Error((await error.context.json()).error)
  return data
}
const befriend = async (a: Awaited<ReturnType<typeof member>>, b: Awaited<ReturnType<typeof member>>) => {
  await ask(a.client, { action: 'add-friend', name: b.name })
  await ask(b.client, { action: 'add-friend', name: a.name })
}
const statistics = async (id: string) => (await admin.from('statistics').select().eq('player', id).maybeSingle()).data
const people = (page: Page, name: string) => page.getByRole('region', { name })

test('players become friends and one challenges the other', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  const [one, two] = [await browserOf(browser, ana), await browserOf(browser, beka)]
  await one.goto('/#friends')
  await one.getByLabel('დაამატეთ მოთამაშის სახელით').fill('არავინ ასეთი')
  await button(one, 'დამატება').click()
  await expect(one.getByRole('alert')).toHaveText('ასეთი მოთამაშე ვერ მოიძებნა.')
  // Capital letters do not matter.
  await one.getByLabel('დაამატეთ მოთამაშის სახელით').fill(beka.name.toUpperCase())
  await button(one, 'დამატება').click()
  await expect(people(one, 'მეგობრები').getByText('მოთხოვნა გაგზავნილია')).toBeVisible()
  await expect(button(one, 'თამაში')).toHaveCount(0)

  await two.goto('/')
  await two.getByRole('link', { name: /მეგობართან 1 მოთხოვნა/ }).click()
  await expect(people(two, 'გთხოვენ მეგობრობას').getByText(ana.name)).toBeVisible()
  expect((await new AxeBuilder({ page: two }).analyze()).violations).toEqual([])
  await button(two, 'თანხმობა').click()
  await two.getByText('10 წუთი').click()
  await button(two, 'თამაში').click()
  await expect(rack(two)).toBeVisible()
  await expect(two.getByRole('timer')).toHaveText('10:00')

  // The friend finds the game in the list, with nothing to accept.
  await one.goto('/')
  await one.getByRole('navigation', { name: 'თქვენი თამაშები' }).getByRole('link').click()
  await expect(rack(one)).toBeVisible()
  await expect(one.locator('.panel')).toContainText(beka.name)
})

test('a request can be turned down, and a friend removed', async ({ browser }) => {
  const [ana, beka, gio] = [await member(), await member(), await member()]
  await ask(beka.client, { action: 'add-friend', name: ana.name })
  await befriend(ana, gio)
  const page = await browserOf(browser, ana)
  await page.goto('/#friends')
  await button(page, 'უარი').click()
  await expect(page.getByText(beka.name)).toHaveCount(0)
  await button(page, `წავშალოთ მეგობრებიდან: ${gio.name}?`).click()
  await page.getByRole('dialog').getByRole('button', { name: 'წაშლა' }).click()
  await expect(page.getByText('ჯერ არავინ გყავთ.')).toBeVisible()
  expect((await ask(beka.client, { action: 'friends' })).friends).toEqual([])
  await expect(ask(gio.client, { action: 'challenge', name: ana.name })).rejects.toThrow('no-such-player')
})

test('asking each other at the same moment makes one friendship', async () => {
  const [ana, beka] = [await member(), await member()]
  await Promise.all([
    ask(ana.client, { action: 'add-friend', name: beka.name }),
    ask(beka.client, { action: 'add-friend', name: ana.name }),
  ])
  const { data } = await admin.from('friends').select().or(`asker.eq.${ana.id},other.eq.${ana.id}`)
  expect(data).toHaveLength(1)
})

test('players talk to each other during a game', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  await befriend(ana, beka)
  const { id } = await ask(ana.client, { action: 'challenge', name: beka.name })
  const [one, two] = [await browserOf(browser, ana), await browserOf(browser, beka)]
  for (const page of [one, two]) {
    await page.goto(`/#game=${id}`)
    await expect(rack(page)).toBeVisible()
  }
  await button(two, 'ჩატი').click()
  expect((await new AxeBuilder({ page: two }).analyze()).violations).toEqual([])
  await button(two, 'წარმატებები!').click()
  await expect(one.locator('.said.fresh')).toHaveText(/წარმატებები!/)
  // Talking is not a move: it does not get in the way of one that is on its way.
  await button(one, 'გამოტოვება').click()
  await one.getByRole('dialog').getByRole('button', { name: 'გამოტოვება' }).click()
  await expect(button(two, 'გამოტოვება')).toBeEnabled()
  await expect(one.locator('.said')).toHaveCount(0)
})

test('a message shrinks to a mark after a while', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  await befriend(ana, beka)
  const { id } = await ask(ana.client, { action: 'challenge', name: beka.name })
  await ask(beka.client, { action: 'say', id, message: 'nice' })
  // One at a time: the second is too soon.
  await ask(beka.client, { action: 'say', id, message: 'gg' })
  const page = await browserOf(browser, ana)
  await page.goto(`/#game=${id}`)
  await expect(page.locator('.said.fresh')).toHaveText(/კარგი სვლაა!/)
  await expect(page.locator('.said.fresh')).toHaveCount(0, { timeout: 10_000 })
  await expect(page.locator('.said')).toHaveCount(1)
})

test('the opponent can be asked to be friends during a game', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  const { id } = await ask(ana.client, { action: 'create' })
  await ask(beka.client, { action: 'join', id })
  const [one, two] = [await browserOf(browser, ana), await browserOf(browser, beka)]
  await one.goto(`/#game=${id}`)
  await button(one, 'მეგობრებში დამატება').click()
  await expect(one.getByText('მოთხოვნა გაგზავნილია')).toBeVisible()
  await two.goto(`/#game=${id}`)
  await button(two, 'მეგობრებში დამატება').click()
  await expect(two.getByText('თქვენ მეგობრები ხართ')).toBeVisible()
})

test('statistics count every game against a person', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  const finish = async (words: [string[], number][], winner: 0 | 1 | null) => {
    const { id } = await ask(ana.client, { action: 'create' })
    const joined = await ask(beka.client, { action: 'join', id })
    const { data } = await admin.from('game_sessions').select('session').eq('game_id', id).single()
    const { session } = data!
    session.log = words.map(([formed, score]) => ({ player: 0, type: 'play', words: formed, score, count: 1, squares: [] }))
    session.game.players[0].score = words.reduce((sum, [, score]) => sum + score, 0)
    session.game.status = 'finished'
    session.game.winner = winner
    const saved = await admin.rpc('save_game', {
      game: id, expected_version: joined.version, second_player: beka.id, new_session: session,
    })
    expect(saved.data).toBe(true)
  }
  await finish([[['კაცი'], 18], [['ძმა', 'და'], 31]], 0)
  await finish([[['სახლი'], 14]], 0)
  await finish([[['ქალაქი'], 24]], 1)
  await finish([], null)
  expect(await statistics(ana.id)).toMatchObject({
    games: 4, wins: 2, streak: 0, best_streak: 2, best_score: 49, best_move: 'ძმა, და', best_move_points: 31,
  })
  expect(await statistics(beka.id)).toMatchObject({ games: 4, wins: 1, best_streak: 1, best_move: null })
  const page = await browserOf(browser, ana)
  await page.goto('/')
  await page.getByRole('link', { name: new RegExp(ana.name) }).first().click()
  await expect(page.locator('.numbers')).toContainText('2 (50%)')
  await expect(page.locator('.numbers')).toContainText('ძმა, და · 31')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})

test('a game whose time is up ends by itself', async () => {
  const [ana, beka] = [await member(), await member()]
  const start = async () => {
    const { id } = await ask(ana.client, { action: 'create', turnSeconds: 180 })
    await ask(beka.client, { action: 'join', id })
    for (const [version, player] of [ana, beka].entries()) {
      await ask(player.client, { action: 'move', id, version: version + 1, move: { type: 'pass' } })
    }
    return id as string
  }
  const [late, going] = [await start(), await start()]
  const { data } = await admin.from('game_sessions').select('session').eq('game_id', late).single()
  const past = Date.now() - 60_000
  data!.session.clock.deadline = past
  await admin.from('game_sessions').update({ session: data!.session }).eq('game_id', late)
  const { data: set } = await admin.from('games').select('deadline, finished').eq('id', going).single()
  expect(Date.parse(set!.deadline)).toBeGreaterThan(Date.now() + 100_000)
  await admin.from('games').update({ deadline: new Date(past).toISOString() }).eq('id', late)

  // The job runs once a minute; this does what it does, without waiting for it.
  const sql = (query: string) =>
    execFileSync('docker', ['exec', 'supabase_db_word-game', 'psql', '-U', 'postgres', '-Atc', query], { encoding: 'utf8' }).trim()
  expect(sql("select schedule || ' ' || command from cron.job where jobname = 'end-overdue-games'")).toBe(
    '* * * * * select public.end_overdue_games()',
  )
  sql('select public.end_overdue_games()')
  const { data: games } = await admin.from('games').select('id, finished, deadline').in('id', [late, going])
  expect(games!.find((g) => g.id === late)).toMatchObject({ finished: true, deadline: null })
  expect(games!.find((g) => g.id === going)).toMatchObject({ finished: false })
  const seen = await ask(beka.client, { action: 'get', id: late })
  expect(seen.view).toMatchObject({ status: 'finished', winner: 1 })
  expect(seen.view.log.at(-1)).toMatchObject({ type: 'timeout', player: 0 })
  expect(seen.clock.remainingMs).toBeNull()
  expect(await statistics(beka.id)).toMatchObject({ games: 1, wins: 1 })
})

test('a player chooses a picture, which the opponent sees at once', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  await befriend(ana, beka)
  const { id } = await ask(ana.client, { action: 'challenge', name: beka.name })
  const [one, two] = [await browserOf(browser, ana), await browserOf(browser, beka)]
  await two.goto(`/#game=${id}`)
  await expect(two.locator('.score .avatar').first()).toHaveText('წ')

  await one.goto(`/#player=${encodeURIComponent(ana.name)}`)
  await button(one, 'სურათის შეცვლა').click()
  expect((await new AxeBuilder({ page: one }).analyze()).violations).toEqual([])
  await button(one, 'ხინკალი').click()
  await expect(one.locator('.profile .avatar')).toHaveText('🥟')
  await expect(two.locator('.score .avatar').first()).toHaveText('🥟')

  // Also in the lists of others, and gone again when taken back.
  await two.goto('/')
  await expect(two.getByRole('navigation').locator('.avatar')).toHaveText('🥟')
  await two.goto('/#friends')
  await expect(two.locator('.people .avatar')).toHaveText('🥟')
  await button(one, 'სურათის შეცვლა').click()
  await button(one, 'სახელის პირველი ასო').click()
  await expect(one.locator('.profile .avatar')).toHaveText('წ')
})

test('players look at each other during a game, which stays as it is', async ({ browser }) => {
  const [ana, beka] = [await member({ rating: 1337 }), await member()]
  await befriend(ana, beka)
  const first = await ask(ana.client, { action: 'challenge', name: beka.name })
  await ask(ana.client, { action: 'move', id: first.id, version: 0, move: { type: 'resign' } })
  const { id } = await ask(beka.client, { action: 'challenge', name: ana.name })
  const page = await browserOf(browser, beka)
  await page.goto(`/#game=${id}`)
  await rack(page).getByRole('button').first().click()
  await page.locator('[data-row="7"][data-col="7"]').click()
  await button(page, `პროფილი: ${ana.name}`).click()
  const dialog = page.getByRole('dialog', { name: 'პროფილი' })
  await expect(dialog).toContainText('1337')
  await expect(dialog.getByRole('region', { name: 'თქვენ ერთმანეთთან' })).toContainText('1 : 0')
  await expect(dialog.getByText('თქვენ მეგობრები ხართ')).toBeVisible()
  // Nothing of one's own to change here.
  await expect(button(page, 'სურათის შეცვლა')).toHaveCount(0)
  await expect(button(page, 'ანგარიშის წაშლა')).toHaveCount(0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await button(page, 'დახურვა').click()
  await expect(rack(page).getByRole('button')).toHaveCount(6)
})

test('a stranger’s profile leads to friendship', async ({ browser }) => {
  const [ana, beka] = [await member(), await member()]
  const page = await browserOf(browser, ana)
  await page.goto(`/#player=${encodeURIComponent(beka.name)}`)
  await button(page, 'მეგობრებში დამატება').click()
  await expect(page.getByText('მოთხოვნა გაგზავნილია')).toBeVisible()
  expect((await ask(beka.client, { action: 'profile', name: ana.name })).friendship).toBe('asks')
  // No more than the page shows: above all no email address and no id.
  const seen = await ask(beka.client, { action: 'profile', name: ana.name })
  expect(Object.keys(seen).sort()).toEqual([
    'draws', 'friendship', 'losses', 'name', 'picture', 'place', 'rating', 'since', 'statistics', 'versus', 'wins',
  ])
  await page.goto('/#player=%E0%A4%A')
  await expect(page.getByRole('alert')).toHaveText('ასეთი მოთამაშე ვერ მოიძებნა.')
})
