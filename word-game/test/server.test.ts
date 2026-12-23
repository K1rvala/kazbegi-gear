import { beforeEach, describe, expect, it } from 'vitest'
import { newGame, type GameState } from '../src/game/game.ts'
import type { OnlineGame } from '../src/online/protocol.ts'
import { handle, type Context, type Store, type StoredGame } from '../src/server/handler.ts'
import { lay, seeded } from './game/helpers.ts'

const ID = '00000000-0000-4000-8000-000000000001'
const games = new Map<string, StoredGame>()
let beforeSave = () => {}

const store: Store = {
  async create(player, session) {
    const game = { id: ID, version: 0, playerOne: player, playerTwo: null, session }
    games.set(ID, game)
    return game
  },
  load: async (id) => structuredClone(games.get(id) ?? null),
  async save(game) {
    beforeSave()
    if (games.get(game.id)?.version !== game.version) return false
    games.set(game.id, { ...game, version: game.version + 1 })
    return true
  },
}
const context: Context = { store, isPlayable: (word) => word === 'კაცი', random: seeded(1) }
const ask = (player: string, input: unknown) => handle(input, player, context)
const game = async (player: string, input: unknown) => {
  const { status, body } = await ask(player, input)
  if (status !== 200) throw new Error(JSON.stringify(body))
  return body as OnlineGame
}
const refusal = async (player: string, input: unknown) => {
  const { status, body } = await ask(player, input)
  return [status, (body as { error: string }).error]
}
const move = (version: number, m: unknown) => ({ action: 'move', id: ID, version, move: m })
const PASS = { type: 'pass' }

beforeEach(async () => {
  beforeSave = () => {}
  games.clear()
  await game('ana', { action: 'create' })
  await game('beka', { action: 'join', id: ID })
  const stored = games.get(ID)!
  const state: GameState = {
    ...newGame(seeded(1)),
    players: [
      { rack: [...'კაციბბ_'], score: 0 },
      { rack: [...'ჟჰჯძჭღყ'], score: 0 },
    ],
  }
  games.set(ID, { ...stored, session: { game: state, log: [] } })
})

describe('seats', () => {
  it('gives the creator the first seat and the next player the second', async () => {
    expect((await game('ana', { action: 'get', id: ID })).view.player).toBe(0)
    expect(await game('beka', { action: 'get', id: ID })).toMatchObject({ full: true, view: { player: 1 } })
  })

  it('lets a player join again without changing anything', async () => {
    expect(await game('ana', { action: 'join', id: ID })).toMatchObject({ version: 1, view: { player: 0 } })
    expect(await game('beka', { action: 'join', id: ID })).toMatchObject({ version: 1, view: { player: 1 } })
  })

  it.each(['join', 'get'])('refuses a third player who tries to %s', async (action) => {
    expect(await refusal('gio', { action, id: ID })).toEqual([403, 'game-full'])
  })

  it('refuses a third player’s move', async () => {
    expect(await refusal('gio', move(1, PASS))).toEqual([403, 'game-full'])
  })

  it.each([{ action: 'get', id: ID }, move(0, PASS)])('hides a waiting game from strangers: $action', async (input) => {
    await game('ana', { action: 'create' })
    expect(await refusal('gio', input)).toEqual([404, 'not-found'])
    expect(games.get(ID)!.playerTwo).toBeNull()
  })

  it('gives the seat to only one of two players joining together', async () => {
    await game('ana', { action: 'create' })
    beforeSave = () => {
      beforeSave = () => {}
      games.set(ID, { ...games.get(ID)!, playerTwo: 'gio', version: 1 })
    }
    expect(await refusal('beka', { action: 'join', id: ID })).toEqual([409, 'stale'])
    expect(games.get(ID)!.playerTwo).toBe('gio')
  })
})

describe('secrets', () => {
  it('never sends the opponent’s letters or the bag', async () => {
    const { view } = await game('ana', { action: 'get', id: ID })
    expect(view.rack).toEqual([...'კაციბბ_'])
    expect(JSON.stringify(view)).not.toMatch(/[ჟჰჯძჭღყ]/)
    expect(Object.keys(view).sort()).toEqual(
      ['bagCount', 'board', 'log', 'player', 'rack', 'scores', 'status', 'turn', 'winner'],
    )
  })
})

describe('moves', () => {
  const play = { type: 'play', placements: lay('კაცი', 7, 7) }

  it('applies a legal move', async () => {
    const after = await game('ana', move(1, play))
    expect(after).toMatchObject({ version: 2, view: { scores: [18, 0], turn: 1 } })
    expect(games.get(ID)!.version).toBe(2)
  })

  it.each([
    ['out of turn', 'beka', PASS],
    ['with a word not on the list', 'ana', { type: 'play', placements: lay('აც', 7, 7) }],
    ['with letters the player does not have', 'ana', { type: 'play', placements: lay('კუ', 7, 7) }],
  ])('refuses a move %s', async (_name, player, m) => {
    expect(await refusal(player, move(1, m))).toEqual([422, 'illegal-move'])
    expect(games.get(ID)!.version).toBe(1)
  })

  it('refuses a move made on an older version', async () => {
    await game('ana', move(1, PASS))
    expect(await refusal('beka', move(1, PASS))).toEqual([409, 'stale'])
  })

  it('refuses a move when another is saved at the same moment', async () => {
    beforeSave = () => games.set(ID, { ...games.get(ID)!, version: 9 })
    expect(await refusal('ana', move(1, PASS))).toEqual([409, 'stale'])
  })
})

describe('malformed requests', () => {
  const tile = { row: 7, col: 7, letter: 'კ', blank: false }
  it.each([
    ['nothing', null],
    ['text', 'create'],
    ['an unknown action', { action: 'delete', id: ID }],
    ['a bad id', { action: 'get', id: "1' or '1'='1" }],
    ['no version', { action: 'move', id: ID, move: PASS }],
    ['an unknown move', move(1, { type: 'win' })],
    ['too many tiles', move(1, { type: 'play', placements: Array(8).fill(tile) })],
    ['a text row', move(1, { type: 'play', placements: [{ ...tile, row: '7' }] })],
    ['a missing blank flag', move(1, { type: 'play', placements: [{ ...tile, blank: undefined }] })],
    ['a letter that is not text', move(1, { type: 'play', placements: [{ ...tile, letter: ['კ'] }] })],
    ['tiles that are not text', move(1, { type: 'exchange', tiles: [1] })],
    ['tiles that are not a list', move(1, { type: 'exchange', tiles: 'კა' })],
  ])('refuses %s', async (_name, input) => {
    expect(await refusal('ana', input)).toEqual([400, 'bad-request'])
  })

  it('says when a game does not exist', async () => {
    const id = ID.replace(/1$/, '2')
    expect(await refusal('ana', { action: 'get', id })).toEqual([404, 'not-found'])
  })
})
