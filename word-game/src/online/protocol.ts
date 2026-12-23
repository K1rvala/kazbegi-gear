import type { Move } from '../game/game.ts'
import type { SessionView } from '../game/session.ts'

/** Body of a request to the `game` Edge Function. */
export type GameRequest =
  | { action: 'create' }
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
