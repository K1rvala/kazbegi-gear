import type { Move } from '../game/game.ts'
import type { SessionView } from '../game/session.ts'

/** Choices of time for one turn, in seconds; null for no limit. */
export const TURN_LIMITS = [180, 600, 86_400, null] as const
export type TurnLimit = (typeof TURN_LIMITS)[number]

/** Each player's first turn is not timed, as they may not know yet that the game has begun. */
export const UNTIMED_TURNS = 2

/** How long after the time is up a move still counts, to make up for a slow connection. */
export const GRACE_MS = 2000

/** Body of a request to the `game` Edge Function. */
export type GameRequest =
  | { action: 'create'; turnSeconds: TurnLimit }
  | { action: 'join'; id: string }
  | { action: 'get'; id: string }
  /** `version` is the one the player saw, so a move cannot land on a changed game. */
  | { action: 'move'; id: string; version: number; move: Move }

export interface OnlineGame {
  id: string
  /** Goes up by one with every change. */
  version: number
  /** Whether both players are in. */
  full: boolean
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
  | 'failed'
