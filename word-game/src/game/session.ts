import { applyMove, forfeit, newGame, type GameState, type Move, type MoveError, type PlayerIndex } from './game.ts'
import type { CanFormWord } from './deal.ts'
import type { Board } from './board.ts'
import type { Random, Tile } from './tiles.ts'

export interface LogEntry {
  player: PlayerIndex
  type: Move['type'] | 'timeout'
  words: string[]
  score: number
  /** Tiles played or exchanged. */
  count: number
  squares: { row: number; col: number }[]
}

/** A game and its history. Holds both racks and the bag, so it is secret online. */
export interface Session {
  game: GameState
  log: LogEntry[]
}

/** What one player may know. Safe to send to that player. */
export interface SessionView {
  player: PlayerIndex
  rack: readonly Tile[]
  board: Board
  scores: readonly [number, number]
  bagCount: number
  turn: PlayerIndex
  status: GameState['status']
  winner: PlayerIndex | null
  log: readonly LogEntry[]
}

export const newSession = (canFormWord: CanFormWord, random?: Random): Session => ({
  game: newGame(random, canFormWord),
  log: [],
})

/** Every word formed so far, by either player. */
export const usedWords = (log: readonly LogEntry[]): ReadonlySet<string> => new Set(log.flatMap((entry) => entry.words))

export type TurnResult = { ok: true; session: Session } | { ok: false; error: MoveError }

/** Applies a move and records it. */
export function playTurn(
  { game, log }: Session,
  player: PlayerIndex,
  move: Move,
  isPlayable: (word: string) => boolean,
  random?: Random,
): TurnResult {
  const result = applyMove(game, player, move, isPlayable, random, usedWords(log))
  if (!result.ok) return result
  const placements = move.type === 'play' ? move.placements : []
  const entry: LogEntry = {
    player,
    type: move.type,
    words: result.words.map((w) => w.word),
    score: result.score,
    count: move.type === 'exchange' ? move.tiles.length : placements.length,
    squares: placements.map(({ row, col }) => ({ row, col })),
  }
  return { ok: true, session: { game: result.state, log: [...log, entry] } }
}

/** Ends the game because the player whose turn it is ran out of time. */
export const timeOut = ({ game, log }: Session): Session => ({
  game: forfeit(game, game.turn),
  log: [...log, { player: game.turn, type: 'timeout', words: [], score: 0, count: 0, squares: [] }],
})

// Lists each field on purpose: a new secret in GameState must not leak by default.
export const viewFor = ({ game, log }: Session, player: PlayerIndex): SessionView => ({
  player,
  rack: game.players[player].rack,
  board: game.board,
  scores: [game.players[0].score, game.players[1].score],
  bagCount: game.bag.length,
  turn: game.turn,
  status: game.status,
  winner: game.winner,
  log,
})
