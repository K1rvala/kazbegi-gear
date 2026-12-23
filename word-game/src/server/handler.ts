import type { Move, PlayerIndex } from '../game/game.ts'
import type { CanFormWord } from '../game/deal.ts'
import type { Placement } from '../game/board.ts'
import { RACK_SIZE } from '../game/play.ts'
import { newSession, playTurn, timeOut, viewFor, type Session } from '../game/session.ts'
import type { Random } from '../game/tiles.ts'
import {
  GRACE_MS,
  TURN_LIMITS,
  UNTIMED_TURNS,
  type ErrorCode,
  type GameRequest,
  type OnlineGame,
} from '../online/protocol.ts'

export interface TimedSession extends Session {
  /** Missing without a time limit. `deadline` is null while the clock is not running. */
  clock?: { turnSeconds: number; deadline: number | null }
}

export interface StoredGame {
  id: string
  version: number
  playerOne: string
  playerTwo: string | null
  session: TimedSession
}

export interface Store {
  /** Returns null if the player has started too many games lately. */
  create(player: string, session: TimedSession): Promise<StoredGame | null>
  load(id: string): Promise<StoredGame | null>
  /** Saves over `game.version`. Returns false, saving nothing, if that is no longer the latest. */
  save(game: StoredGame): Promise<boolean>
}

export interface Context {
  store: Store
  isPlayable: (word: string) => boolean
  canFormWord: CanFormWord
  random: Random
  /** Milliseconds since 1970. */
  now: () => number
}

export type Reply = { status: 200; body: OnlineGame } | { status: number; body: { error: ErrorCode } }

const refuse = (status: number, error: ErrorCode): Reply => ({ status, body: { error } })

/** Handles one request from a signed-in player. */
export async function handle(input: unknown, player: string, context: Context): Promise<Reply> {
  const { store, isPlayable, canFormWord, random, now } = context
  const request = parseRequest(input)
  if (!request) return refuse(400, 'bad-request')

  if (request.action === 'create') {
    const game = await store.create(player, {
      ...newSession(canFormWord, random),
      ...(request.turnSeconds && { clock: { turnSeconds: request.turnSeconds, deadline: null } }),
    })
    return game ? show(game, 0, now()) : refuse(429, 'too-many-games')
  }

  const game = await loadCurrent(request.id, context)
  if (!game) return refuse(404, 'not-found')
  const seat: PlayerIndex | null =
    player === game.playerOne ? 0 : player === game.playerTwo ? 1 : null

  if (seat === null) {
    if (game.playerTwo !== null) return refuse(403, 'game-full')
    if (request.action !== 'join') return refuse(404, 'not-found')
    const joined = { ...game, playerTwo: player }
    if (await store.save(joined)) return show(saved(joined), 1, now())
    // The first player moved, or someone else joined, at the same moment.
    return refuse(409, 'stale')
  }

  if (request.action !== 'move') return show(game, seat, now())
  const playing = game.session.game.status === 'playing'
  // A player who resigns does so whatever the opponent has just played.
  const anyVersion = request.move.type === 'resign' && playing
  if (request.version !== game.version && !anyVersion) return refuse(409, 'stale')
  const result = playTurn(game.session, seat, request.move, isPlayable, random)
  if (!result.ok) return refuse(422, 'illegal-move')
  const next = { ...game, session: startClock(result.session, game.session.clock, now()) }
  return (await store.save(next)) ? show(saved(next), seat, now()) : refuse(409, 'stale')
}

/**
 * Loads a game, first ending it if a player's time is up. Nothing watches the clock
 * in between: a game that nobody looks at can wait.
 */
async function loadCurrent(id: string, { store, now }: Context): Promise<StoredGame | null> {
  const game = await store.load(id)
  const deadline = game?.session.clock?.deadline
  if (!game || !deadline || now() <= deadline + GRACE_MS) return game
  const ended = {
    ...game,
    session: startClock(timeOut(game.session), game.session.clock, now()),
  }
  // If that fails, a request at the same moment has changed the game.
  return (await store.save(ended)) ? saved(ended) : store.load(id)
}

/** Gives the next player their time, if this is a turn that has a limit. */
function startClock(session: Session, clock: TimedSession['clock'], now: number): TimedSession {
  if (!clock) return session
  const { turnSeconds } = clock
  const running = session.game.status === 'playing' && session.log.length >= UNTIMED_TURNS
  return { ...session, clock: { turnSeconds, deadline: running ? now + turnSeconds * 1000 : null } }
}

const saved = (game: StoredGame): StoredGame => ({ ...game, version: game.version + 1 })

const show = (game: StoredGame, seat: PlayerIndex, now: number): Reply => ({
  status: 200,
  body: {
    id: game.id,
    version: game.version,
    full: game.playerTwo !== null,
    clock: clockFor(game.session.clock, now),
    view: viewFor(game.session, seat),
  },
})

const clockFor = (clock: TimedSession['clock'], now: number): OnlineGame['clock'] =>
  clock
    ? {
        turnSeconds: clock.turnSeconds,
        // Time left, not the deadline: a player's own clock may be wrong.
        remainingMs: clock.deadline === null ? null : Math.max(0, clock.deadline - now),
      }
    : null

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Checks and copies untrusted input; the engine trusts the types it is given. */
function parseRequest(input: unknown): GameRequest | null {
  if (!isRecord(input)) return null
  const { action, id, version } = input
  if (action === 'create') {
    const turnSeconds = TURN_LIMITS.find((limit) => limit === (input.turnSeconds ?? null))
    return turnSeconds === undefined ? null : { action, turnSeconds }
  }
  if (typeof id !== 'string' || !UUID.test(id)) return null
  if (action === 'join' || action === 'get') return { action, id }
  if (action !== 'move' || typeof version !== 'number') return null
  const move = parseMove(input.move)
  return move && { action, id, version, move }
}

function parseMove(input: unknown): Move | null {
  if (!isRecord(input)) return null
  if (input.type === 'pass' || input.type === 'resign') return { type: input.type }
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
