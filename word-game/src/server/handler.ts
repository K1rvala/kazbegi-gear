import type { Move, PlayerIndex } from '../game/game.ts'
import type { CanFormWord } from '../game/deal.ts'
import { BOARD_SIZE, type Placement } from '../game/board.ts'
import { RACK_SIZE } from '../game/play.ts'
import { newSession, playTurn, timeOut, viewFor, type Session } from '../game/session.ts'
import { isLetter, type Random } from '../game/tiles.ts'
import {
  GRACE_MS,
  MAX_NAME_LENGTH,
  MESSAGES,
  RANKED_LIMITS,
  TURN_LIMITS,
  UNTIMED_TURNS,
  type ErrorCode,
  type Friend,
  type GameRequest,
  type Message,
  type OnlineGame,
  type OtherRequest,
  type PlayerProfile,
  type PushMessage,
  type PushTarget,
  type RankedLimit,
  type ReportKind,
  type Standing,
} from '../online/protocol.ts'
import { isPicture, type Picture } from '../online/pictures.ts'

export interface OnlineSession extends Session {
  /** Missing without a time limit. `deadline` is null while the clock is not running. */
  clock?: { turnSeconds: number; deadline: number | null }
  names?: OnlineGame['names']
  /** Set in ranked games, when they start. */
  ratings?: readonly [number, number]
  /** Id of the rematch. Saved before that game exists, so that there can only be one. */
  next?: string
}

export interface StoredGame {
  id: string
  version: number
  playerOne: string
  playerTwo: string | null
  session: OnlineSession
  /** Points won or lost in a finished ranked game. */
  ratingChanges?: readonly [number, number] | null
  said?: OnlineGame['said']
  pictures?: OnlineGame['pictures']
}

export interface Store {
  /**
   * Returns the new game's id, or null if `playerOne` has started too many games lately.
   * If a game with that id exists already, it stays as it is.
   */
  create(game: Pick<StoredGame, 'id' | 'playerOne' | 'playerTwo' | 'session'>): Promise<string | null>
  load(id: string): Promise<StoredGame | null>
  /** Saves over `game.version`. Returns false, saving nothing, if that is no longer the latest. */
  save(game: StoredGame): Promise<boolean>
  /** Returns false if the player has reported too many words lately. */
  report(player: string, word: string, kind: ReportKind): Promise<boolean>
  addTarget(player: string, target: PushTarget): Promise<void>
  /** Null until the player has chosen a name. */
  nameOf(player: string): Promise<string | null>
  standing(player: string): Promise<Standing>
  /** Returns false if another player has the name. */
  setName(player: string, name: string): Promise<boolean>
  /**
   * Starts a ranked game with someone who waits, or lets the player wait. `opponent` is set
   * only for whoever started the game. Null if the player has too many going.
   */
  seek(
    player: string, turnSeconds: RankedLimit, newId: string, session: OnlineSession,
  ): Promise<{ game?: string; opponent?: string } | null>
  stopSeeking(player: string): Promise<void>
  /** Does nothing if the player has only just said something. */
  say(id: string, seat: PlayerIndex, message: Message): Promise<void>
  friends(player: string): Promise<Friend[]>
  /** Returns the friend's id, and whether this is news to them. Null if there is no such player. */
  addFriend(player: string, name: string): Promise<{ player: string; news: boolean } | null>
  removeFriend(player: string, name: string): Promise<void>
  /** Null if there is no such player. */
  profile(viewer: string, name: string): Promise<PlayerProfile | null>
  setPicture(player: string, picture: Picture | null): Promise<void>
  /** The id of a friend who has accepted, or null. */
  friendId(player: string, name: string): Promise<string | null>
  /** Ids of the player's unfinished ranked games. */
  openRanked(player: string): Promise<string[]>
  deleteAccount(player: string): Promise<void>
}

export interface Context {
  store: Store
  isPlayable: (word: string) => boolean
  canFormWord: CanFormWord
  random: Random
  /** Milliseconds since 1970. */
  now: () => number
  /** False for guests, who have no way to sign in again. */
  hasAccount: boolean
  newId: () => string
  /** Tells a player who may be elsewhere. Must not throw or keep the answer waiting. */
  notify: (player: string, message: PushMessage) => void
}

export type Reply =
  | { status: 200; body: OnlineGame | Standing | { game: string | null } | { friends: Friend[] } | PlayerProfile | { done: true } }
  | { status: number; body: { error: ErrorCode } }

const DONE: Reply = { status: 200, body: { done: true } }
const refuse = (status: number, error: ErrorCode): Reply => ({ status, body: { error } })

/** Handles one request from a signed-in player. */
export async function handle(input: unknown, player: string, context: Context): Promise<Reply> {
  const { store, isPlayable, random, now, notify } = context
  const request = parseRequest(input)
  if (!request) return refuse(400, 'bad-request')

  if (!context.hasAccount) return refuse(403, 'account-needed')
  if (request.action === 'notify') {
    await store.addTarget(player, request.target)
    return DONE
  }
  if (request.action === 'report') {
    return (await store.report(player, request.word, request.kind)) ? DONE : refuse(429, 'too-many-reports')
  }
  if (request.action === 'delete-account') return deleteAccount(player, context)
  if (
    request.action === 'standing' || request.action === 'set-name' ||
    request.action === 'seek' || request.action === 'stop-seeking'
  ) {
    return ranked(request, player, context)
  }
  if (request.action === 'set-picture') {
    await store.setPicture(player, request.picture)
    return DONE
  }
  if (request.action === 'profile') {
    const profile = await store.profile(player, request.name)
    return profile ? { status: 200, body: profile } : refuse(404, 'no-such-player')
  }
  if (request.action === 'friends' || request.action === 'add-friend' || request.action === 'remove-friend') {
    if (request.action === 'remove-friend') await store.removeFriend(player, request.name)
    if (request.action === 'add-friend') {
      if (!(await store.nameOf(player))) return refuse(403, 'name-needed')
      const added = await store.addFriend(player, request.name)
      if (!added) return refuse(404, 'no-such-player')
      if (added.news) notify(added.player, { event: 'friend' })
    }
    return { status: 200, body: { friends: await store.friends(player) } }
  }
  if (request.action === 'challenge') {
    const [name, friend] = await Promise.all([store.nameOf(player), store.friendId(player, request.name)])
    if (!name) return refuse(403, 'name-needed')
    if (!friend) return refuse(404, 'no-such-player')
    const game = {
      id: context.newId(),
      playerOne: player,
      playerTwo: friend,
      session: start(request.turnSeconds, [name, await store.nameOf(friend)], context),
    }
    if (!(await store.create(game))) return refuse(429, 'too-many-games')
    notify(friend, { game: game.id, event: 'challenge' })
    return show((await store.load(game.id)) ?? { ...game, version: 0 }, 0, now())
  }
  if (request.action === 'create') {
    const name = await store.nameOf(player)
    if (!name) return refuse(403, 'name-needed')
    const game = {
      id: context.newId(),
      playerOne: player,
      playerTwo: null,
      session: start(request.turnSeconds, [name, null], context),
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
    const name = await store.nameOf(player)
    if (!name) return refuse(403, 'name-needed')
    const names = [game.session.names?.[0] ?? null, name] as const
    const joined = { ...game, playerTwo: player, session: { ...game.session, names } }
    if (await store.save(joined)) {
      notify(game.playerOne, { game: game.id, event: 'joined' })
      return show((await store.load(game.id)) ?? saved(joined), 1, now())
    }
    // The first player moved, or someone else joined, at the same moment.
    return refuse(409, 'stale')
  }

  if (request.action === 'rematch') return rematch(game, player, context)
  if (request.action === 'say') {
    await store.say(game.id, seat, request.message)
    return show((await store.load(game.id)) ?? game, seat, now())
  }
  if (request.action !== 'move') return show(game, seat, now())
  const playing = game.session.game.status === 'playing'
  // A player who resigns does so whatever the opponent has just played.
  const anyVersion = request.move.type === 'resign' && playing
  if (request.version !== game.version && !anyVersion) return refuse(409, 'stale')
  const result = playTurn(game.session, seat, request.move, isPlayable, random)
  if (!result.ok) return refuse(422, 'illegal-move')
  const next = { ...game, session: startClock(result.session, game.session, now()) }
  if (!(await store.save(next))) return refuse(409, 'stale')
  const over = next.session.game.status === 'finished'
  const opponent = seat === 0 ? game.playerTwo : game.playerOne
  if (opponent) {
    notify(opponent, { game: game.id, event: over ? 'over' : 'turn' })
  }
  // Saving the end of a ranked game has also worked out the new ratings.
  const rated = over && next.session.ratings ? await store.load(game.id) : null
  // The player has seen what the opponent said, unless it is the end.
  const said = [game.said?.[0] ?? null, game.said?.[1] ?? null] satisfies OnlineGame['said']
  if (!over) said[seat === 0 ? 1 : 0] = null
  return show(rated ?? { ...saved(next), said }, seat, now())
}

function start(turnSeconds: number | null, names: OnlineGame['names'], context: Context): OnlineSession {
  return {
    ...newSession(context.canFormWord, context.random),
    names,
    ...(turnSeconds && { clock: { turnSeconds, deadline: null } }),
  }
}

type RankedRequest = Extract<OtherRequest, { action: 'standing' | 'set-name' | 'seek' | 'stop-seeking' }>

async function ranked(request: RankedRequest, player: string, context: Context): Promise<Reply> {
  const { store, now, notify } = context
  switch (request.action) {
    case 'stop-seeking':
      await store.stopSeeking(player)
      return DONE
    case 'set-name':
      if (!(await store.setName(player, request.name))) return refuse(409, 'name-taken')
      break
    case 'seek': {
      if (!(await store.nameOf(player))) return refuse(403, 'name-needed')
      const { turnSeconds } = request
      const id = context.newId()
      const match = await store.seek(player, turnSeconds, id, {
        ...start(turnSeconds, [null, null], context),
        // Both players have just asked for this game, so the first turn is timed too.
        clock: { turnSeconds, deadline: now() + turnSeconds * 1000 },
      })
      if (!match) return refuse(429, 'too-many-games')
      if (match.opponent) notify(match.opponent, { game: id, event: 'matched' })
      return { status: 200, body: { game: match.game ?? null } }
    }
  }
  return { status: 200, body: await store.standing(player) }
}

/** Gives up the player's ranked games first, so that no opponent is cheated of a win. */
async function deleteAccount(player: string, context: Context): Promise<Reply> {
  const { store, isPlayable, random } = context
  await store.stopSeeking(player)
  for (const id of await store.openRanked(player)) {
    const game = await loadCurrent(id, context)
    if (game?.session.game.status !== 'playing') continue
    const seat = player === game.playerOne ? 0 : 1
    const result = playTurn(game.session, seat, { type: 'resign' }, isPlayable, random)
    if (!result.ok) continue
    const over = { ...game, session: startClock(result.session, game.session, context.now()) }
    // The opponent moved at this moment; the player can simply try again.
    if (!(await store.save(over))) return refuse(409, 'stale')
  }
  await store.deleteAccount(player)
  return DONE
}

/**
 * Opens the next game between two players, creating it for whoever asks first. The id is
 * saved with the finished game before that, so asking at the same moment, or again after
 * a failure halfway, leads both players to one game.
 */
async function rematch(finished: StoredGame, player: string, context: Context): Promise<Reply> {
  const { store, now, notify } = context
  const { playerOne, playerTwo, session } = finished
  // The server picks the opponents in ranked games.
  if (session.game.status !== 'finished' || !playerTwo || session.ratings) return refuse(409, 'stale')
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
  if (!(await store.save(ended)) || ended.session.ratings) return store.load(id)
  return saved(ended)
}

/** Gives the next player their time, if this is a turn that has a limit. */
function startClock(session: Session, previous: OnlineSession, now: number): OnlineSession {
  const { clock, ratings } = previous
  const next = { ...previous, ...session }
  if (!clock) return next
  const { turnSeconds } = clock
  const running = session.game.status === 'playing' && (Boolean(ratings) || session.log.length >= UNTIMED_TURNS)
  return { ...next, clock: { turnSeconds, deadline: running ? now + turnSeconds * 1000 : null } }
}

const saved = (game: StoredGame): StoredGame => ({ ...game, version: game.version + 1 })

const show = (game: StoredGame, seat: PlayerIndex, now: number): Reply => ({
  status: 200,
  body: {
    id: game.id,
    version: game.version,
    full: game.playerTwo !== null,
    names: game.session.names ?? [null, null],
    pictures: game.pictures ?? [null, null],
    ranked: game.session.ratings
      ? { ratings: game.session.ratings, changes: game.ratingChanges ?? null }
      : null,
    said: game.said ?? [null, null],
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
  if (
    action === 'standing' || action === 'stop-seeking' || action === 'delete-account' || action === 'friends'
  ) {
    return { action }
  }
  if (action === 'set-picture') {
    const { picture } = input
    return picture === null || isPicture(picture) ? { action, picture } : null
  }
  if (action === 'seek') {
    const turnSeconds = RANKED_LIMITS.find((limit) => limit === input.turnSeconds)
    return turnSeconds ? { action, turnSeconds } : null
  }
  if (action === 'set-name' || action === 'add-friend' || action === 'remove-friend' || action === 'profile') {
    const name = parseName(input.name)
    return name ? { action, name } : null
  }
  if (action === 'create' || action === 'challenge') {
    const turnSeconds = TURN_LIMITS.find((limit) => limit === (input.turnSeconds ?? null))
    if (turnSeconds === undefined) return null
    if (action === 'create') return { action, turnSeconds }
    const name = parseName(input.name)
    return name ? { action, name, turnSeconds } : null
  }
  if (typeof id !== 'string' || !UUID.test(id)) return null
  if (action === 'join' || action === 'get' || action === 'rematch') return { action, id }
  if (action === 'say') {
    const message = MESSAGES.find((known) => known === input.message)
    return message ? { action, id, message } : null
  }
  if (action !== 'move' || typeof version !== 'number') return null
  const move = parseMove(input.move)
  return move && { action, id, version, move }
}

/** A name fit to show to someone else, or null. */
function parseName(input: unknown): string | null {
  if (typeof input !== 'string') return null
  // Control and formatting characters could garble the text around the name.
  const name = input.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()
  return [...name].slice(0, MAX_NAME_LENGTH).join('').trim() || null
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
