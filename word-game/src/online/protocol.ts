import type { Move } from '../game/game.ts'
import type { SessionView } from '../game/session.ts'

/** Choices of time for one turn, in seconds; null for no limit. */
export const TURN_LIMITS = [180, 600, 86_400, null] as const
export type TurnLimit = (typeof TURN_LIMITS)[number]

/** Each player's first turn is not timed, as they may not know yet that the game has begun. */
export const UNTIMED_TURNS = 2

/** How long after the time is up a move still counts, to make up for a slow connection. */
export const GRACE_MS = 2000

export const MAX_NAME_LENGTH = 20

/** Whether a reported word is missing from the list, or should not be on it. */
export type ReportKind = 'missing' | 'wrong'

/** Where to send a browser's notifications, as in PushSubscription.toJSON(). */
export interface PushTarget {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

/** What a notification tells the player. Their browser turns it into text. */
export interface PushMessage {
  game: string
  event: 'turn' | 'joined' | 'over' | 'rematch'
}

/** A request about one game. The answer is the game. */
export type GameRequest =
  | { action: 'create'; turnSeconds: TurnLimit; name?: string }
  | { action: 'join'; id: string; name?: string }
  | { action: 'get'; id: string }
  /** `version` is the one the player saw, so a move cannot land on a changed game. */
  | { action: 'move'; id: string; version: number; move: Move }
  /** Starts another game between the players of a finished one, or opens it if it exists. */
  | { action: 'rematch'; id: string }

/** A request about anything else. The answer is `{ done: true }`. */
export type OtherRequest =
  | { action: 'report'; word: string; kind: ReportKind }
  | { action: 'notify'; target: PushTarget }

export interface OnlineGame {
  id: string
  /** Goes up by one with every change. */
  version: number
  /** Whether both players are in. */
  full: boolean
  /** What the players call themselves, if they said. */
  names: readonly [string | null, string | null]
  /** The next game between the same players, once one of them has asked for it. */
  next: string | null
  /** Null without a time limit. */
  clock: {
    turnSeconds: number
    /** Time left when the server answered, or null while the clock is not running. */
    remainingMs: number | null
  } | null
  view: SessionView
}

export type ErrorCode =
  | 'bad-request'
  | 'signed-out'
  | 'not-found'
  /** The game has two other players. */
  | 'game-full'
  | 'stale'
  | 'illegal-move'
  | 'too-many-games'
  | 'too-many-reports'
  | 'failed'
