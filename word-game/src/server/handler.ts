import type { Move, PlayerIndex } from '../game/game.ts'
import type { Placement } from '../game/board.ts'
import { RACK_SIZE } from '../game/play.ts'
import { newSession, playTurn, viewFor, type Session } from '../game/session.ts'
import type { Random } from '../game/tiles.ts'
import type { ErrorCode, GameRequest, OnlineGame } from '../online/protocol.ts'

export interface StoredGame {
  id: string
  version: number
  playerOne: string
  playerTwo: string | null
  session: Session
}

export interface Store {
  /** Returns null if the player has started too many games lately. */
  create(player: string, session: Session): Promise<StoredGame | null>
  load(id: string): Promise<StoredGame | null>
  /** Saves over `game.version`. Returns false, saving nothing, if that is no longer the latest. */
  save(game: StoredGame): Promise<boolean>
}

export interface Context {
  store: Store
  isPlayable: (word: string) => boolean
  random: Random
}

export type Reply = { status: 200; body: OnlineGame } | { status: number; body: { error: ErrorCode } }

const refuse = (status: number, error: ErrorCode): Reply => ({ status, body: { error } })

/** Handles one request from a signed-in player. */
export async function handle(input: unknown, player: string, context: Context): Promise<Reply> {
  const { store, isPlayable, random } = context
  const request = parseRequest(input)
  if (!request) return refuse(400, 'bad-request')

  if (request.action === 'create') {
    const game = await store.create(player, newSession(random))
    return game ? show(game, 0) : refuse(429, 'too-many-games')
  }

  const game = await store.load(request.id)
  if (!game) return refuse(404, 'not-found')
  const seat: PlayerIndex | null =
    player === game.playerOne ? 0 : player === game.playerTwo ? 1 : null

  if (seat === null) {
    if (game.playerTwo !== null) return refuse(403, 'game-full')
    if (request.action !== 'join') return refuse(404, 'not-found')
    const joined = { ...game, playerTwo: player }
    if (await store.save(joined)) return show(saved(joined), 1)
    // The first player moved, or someone else joined, at the same moment.
    return refuse(409, 'stale')
  }

  if (request.action !== 'move') return show(game, seat)
  if (request.version !== game.version) return refuse(409, 'stale')
  const result = playTurn(game.session, seat, request.move, isPlayable, random)
  if (!result.ok) return refuse(422, 'illegal-move')
  const next = { ...game, session: result.session }
  return (await store.save(next)) ? show(saved(next), seat) : refuse(409, 'stale')
}

const saved = (game: StoredGame): StoredGame => ({ ...game, version: game.version + 1 })

const show = (game: StoredGame, seat: PlayerIndex): Reply => ({
  status: 200,
  body: {
    id: game.id,
    version: game.version,
    full: game.playerTwo !== null,
    view: viewFor(game.session, seat),
  },
})

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Checks and copies untrusted input; the engine trusts the types it is given. */
function parseRequest(input: unknown): GameRequest | null {
  if (!isRecord(input)) return null
  const { action, id, version } = input
  if (action === 'create') return { action }
  if (typeof id !== 'string' || !UUID.test(id)) return null
  if (action === 'join' || action === 'get') return { action, id }
  if (action !== 'move' || typeof version !== 'number') return null
  const move = parseMove(input.move)
  return move && { action, id, version, move }
}

function parseMove(input: unknown): Move | null {
  if (!isRecord(input)) return null
  if (input.type === 'pass') return { type: 'pass' }
  if (input.type === 'exchange') {
    const { tiles } = input
    if (!Array.isArray(tiles) || tiles.length > RACK_SIZE) return null
    return tiles.every((tile) => typeof tile === 'string') ? { type: 'exchange', tiles } : null
  }
  if (input.type !== 'play') return null
  if (!Array.isArray(input.placements) || input.placements.length > RACK_SIZE) return null
  const placements: Placement[] = []
  for (const item of input.placements as unknown[]) {
    if (!isRecord(item)) return null
    const { row, col, letter, blank } = item
    if (typeof row !== 'number' || typeof col !== 'number') return null
    if (typeof letter !== 'string' || typeof blank !== 'boolean') return null
    placements.push({ row, col, letter, blank })
  }
  return { type: 'play', placements }
}
