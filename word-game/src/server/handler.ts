import type { Move, PlayerIndex } from '../game/game.ts'
import type { CanFormWord } from '../game/deal.ts'
import { BOARD_SIZE, type Placement } from '../game/board.ts'
import { RACK_SIZE } from '../game/play.ts'
import { newSession, playTurn, timeOut, viewFor, type Session } from '../game/session.ts'
import { isLetter, type Random } from '../game/tiles.ts'
import {
  GRACE_MS,
  MAX_NAME_LENGTH,
  TURN_LIMITS,
  UNTIMED_TURNS,
  type ErrorCode,
  type GameRequest,
  type OnlineGame,
  type OtherRequest,
  type PushMessage,
  type PushTarget,
  type ReportKind,
} from '../online/protocol.ts'

export interface OnlineSession extends Session {
  /** Missing without a time limit. `deadline` is null while the clock is not running. */
  clock?: { turnSeconds: number; deadline: number | null }
  names?: OnlineGame['names']
  /** Id of the rematch. Saved before that game exists, so that there can only be one. */
  next?: string
}

export interface StoredGame {
  id: string
  version: number
  playerOne: string
  playerTwo: string | null
  session: OnlineSession
}

export interface Store {
  /**
   * Returns the new game's id, or null if `playerOne` has started too many games lately.
   * If a game with that id exists already, it stays as it is.
   */
  create(game: Omit<StoredGame, 'version'>): Promise<string | null>
  load(id: string): Promise<StoredGame | null>
  /** Saves over `game.version`. Returns false, saving nothing, if that is no longer the latest. */
  save(game: StoredGame): Promise<boolean>
  /** Returns false if the player has reported too many words lately. */
  report(player: string, word: string, kind: ReportKind): Promise<boolean>
  addTarget(player: string, target: PushTarget): Promise<void>
}

export interface Context {
  store: Store
  isPlayable: (word: string) => boolean
  canFormWord: CanFormWord
  random: Random
  /** Milliseconds since 1970. */
  now: () => number
  newId: () => string
  /** Tells a player who may be elsewhere. Must not throw or keep the answer waiting. */
  notify: (player: string, message: PushMessage) => void
}

export type Reply =
  | { status: 200; body: OnlineGame | { done: true } }
  | { status: number; body: { error: ErrorCode } }

const DONE: Reply = { status: 200, body: { done: true } }
const refuse = (status: number, error: ErrorCode): Reply => ({ status, body: { error } })

/** Handles one request from a signed-in player. */
export async function handle(input: unknown, player: string, context: Context): Promise<Reply> {
  const { store, isPlayable, random, now, notify } = context
  const request = parseRequest(input)
  if (!request) return refuse(400, 'bad-request')

  if (request.action === 'notify') {
    await store.addTarget(player, request.target)
    return DONE
  }
  if (request.action === 'report') {
    return (await store.report(player, request.word, request.kind)) ? DONE : refuse(429, 'too-many-reports')
  }
  if (request.action === 'create') {
    const game = {
      id: context.newId(),
      playerOne: player,
      playerTwo: null,
      session: start(request.turnSeconds, [request.name ?? null, null], context),
    }
    return (await store.create(game)) ? show({ ...game, version: 0 }, 0, now()) : refuse(429, 'too-many-games')
  }

  const game = await loadCurrent(request.id, context)
  if (!game) return refuse(404, 'not-found')
  const seat: PlayerIndex | null =
    player === game.playerOne ? 0 : player === game.playerTwo ? 1 : null

  if (seat === null) {
    if (game.playerTwo !== null) return refuse(403, 'game-full')
    if (request.action !== 'join') return refuse(404, 'not-found')
    const names = [game.session.names?.[0] ?? null, request.name ?? null] as const
    const joined = { ...game, playerTwo: player, session: { ...game.session, names } }
    if (await store.save(joined)) {
      notify(game.playerOne, { game: game.id, event: 'joined' })
      return show(saved(joined), 1, now())
    }
    // The first player moved, or someone else joined, at the same moment.
    return refuse(409, 'stale')
  }

  if (request.action === 'rematch') return rematch(game, player, context)
  if (request.action !== 'move') return show(game, seat, now())
  const playing = game.session.game.status === 'playing'
  // A player who resigns does so whatever the opponent has just played.
  const anyVersion = request.move.type === 'resign' && playing
  if (request.version !== game.version && !anyVersion) return refuse(409, 'stale')
  const result = playTurn(game.session, seat, request.move, isPlayable, random)
  if (!result.ok) return refuse(422, 'illegal-move')
  const next = { ...game, session: startClock(result.session, game.session, now()) }
  if (!(await store.save(next))) return refuse(409, 'stale')
  const opponent = seat === 0 ? game.playerTwo : game.playerOne
  if (opponent) {
    const over = next.session.game.status === 'finished'
    notify(opponent, { game: game.id, event: over ? 'over' : 'turn' })
  }
  return show(saved(next), seat, now())
}

function start(turnSeconds: number | null, names: OnlineGame['names'], context: Context): OnlineSession {
  return {
    ...newSession(context.canFormWord, context.random),
    names,
    ...(turnSeconds && { clock: { turnSeconds, deadline: null } }),
  }
}

/**
 * Opens the next game between two players, creating it for whoever asks first. The id is
 * saved with the finished game before that, so asking at the same moment, or again after
 * a failure halfway, leads both players to one game.
 */
async function rematch(finished: StoredGame, player: string, context: Context): Promise<Reply> {
  const { store, now, notify } = context
  const { playerOne, playerTwo, session } = finished
  if (session.game.status !== 'finished' || !playerTwo) return refuse(409, 'stale')
  let id = session.next
  const first = !id
  if (!id) {
    id = context.newId()
    if (!(await store.save({ ...finished, session: { ...session, next: id } }))) {
      return refuse(409, 'stale')
    }
  }

  let game = await store.load(id)
  if (!game) {
    const [one = null, two = null] = session.names ?? []
    // The players change seats, so that the other one begins.
    const created = await store.create({
      id,
      playerOne: playerTwo,
      playerTwo: playerOne,
      session: start(session.clock?.turnSeconds ?? null, [two, one], context),
    })
    if (!created) return refuse(429, 'too-many-games')
    game = await store.load(id)
  }
  if (!game) return refuse(404, 'not-found')
  if (first) notify(player === playerOne ? playerTwo : playerOne, { game: id, event: 'rematch' })
  return show(game, player === game.playerOne ? 0 : 1, now())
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
    session: startClock(timeOut(game.session), game.session, now()),
  }
  // If that fails, a request at the same moment has changed the game.
  return (await store.save(ended)) ? saved(ended) : store.load(id)
}

/** Gives the next player their time, if this is a turn that has a limit. */
function startClock(session: Session, { clock, names }: OnlineSession, now: number): OnlineSession {
  session = { ...session, ...(names && { names }) }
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
    names: game.session.names ?? [null, null],
    next: game.session.next ?? null,
    clock: clockFor(game.session.clock, now),
    view: viewFor(game.session, seat),
  },
})

const clockFor = (clock: OnlineSession['clock'], now: number): OnlineGame['clock'] =>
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
function parseRequest(input: unknown): GameRequest | OtherRequest | null {
  if (!isRecord(input)) return null
  const { action, id, version } = input
  if (action === 'report') {
    const { word, kind } = input
    if (typeof word !== 'string' || word.length < 2 || word.length > BOARD_SIZE) return null
    if (![...word].every(isLetter) || (kind !== 'missing' && kind !== 'wrong')) return null
    return { action, word, kind }
  }
  if (action === 'notify') {
    const target = parseTarget(input.target)
    return target && { action, target }
  }
  const name = parseName(input.name)
  if (action === 'create') {
    const turnSeconds = TURN_LIMITS.find((limit) => limit === (input.turnSeconds ?? null))
    return turnSeconds === undefined ? null : { action, turnSeconds, ...name }
  }
  if (typeof id !== 'string' || !UUID.test(id)) return null
  if (action === 'join') return { action, id, ...name }
  if (action === 'get' || action === 'rematch') return { action, id }
  if (action !== 'move' || typeof version !== 'number') return null
  const move = parseMove(input.move)
  return move && { action, id, version, move }
}

/** A name fit to show to someone else, or nothing: a strange one is no reason to refuse a game. */
function parseName(input: unknown): { name?: string } {
  if (typeof input !== 'string') return {}
  // Control and formatting characters could garble the text around the name.
  const name = input.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()
  return name ? { name: [...name].slice(0, MAX_NAME_LENGTH).join('').trim() } : {}
}

/**
 * The browsers' own push services. The server calls the address it is given, so any
 * other would let a player send its requests wherever they like.
 */
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/

function parseTarget(input: unknown): PushTarget | null {
  if (!isRecord(input) || !isRecord(input.keys)) return null
  const { endpoint, keys: { p256dh, auth } } = input
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return null
  const { protocol, host } = new URL(endpoint)
  if (protocol !== 'https:' || !PUSH_HOSTS.test(host)) return null
  // A public key of 65 bytes and a secret of 16, in base64url.
  if (typeof p256dh !== 'string' || !/^[\w-]{87}$/.test(p256dh)) return null
  if (typeof auth !== 'string' || !/^[\w-]{22}$/.test(auth)) return null
  return { endpoint, keys: { p256dh, auth } }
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
