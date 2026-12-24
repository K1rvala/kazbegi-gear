import {
  BOARD_SIZE,
  CENTRE,
  isBoardEmpty,
  placeTiles,
  premiumAt,
  type Board,
  type Placement,
} from './board.ts'
import { isLetter, tileValue } from './tiles.ts'

export const RACK_SIZE = 7
/** Extra points for playing a full rack in one turn. */
export const FULL_RACK_BONUS = 50

export type PlayError =
  | { code: 'no-tiles' }
  | { code: 'invalid-letter' }
  | { code: 'off-board' }
  | { code: 'square-taken' }
  | { code: 'not-in-line' }
  | { code: 'has-gaps' }
  | { code: 'misses-centre' }
  | { code: 'not-connected' }
  | { code: 'too-short' }
  /** `squares` are those of the unknown words; `known` are the words that would be fine. */
  | { code: 'unknown-words'; words: string[]; known: string[]; squares: { row: number; col: number }[] }
  /** Words formed earlier in the game, or twice in this play, and their squares now. */
  | { code: 'used-words'; words: string[]; squares: { row: number; col: number }[] }

export interface ScoredWord {
  word: string
  score: number
}

export type PlayResult =
  | { ok: true; board: Board; words: ScoredWord[]; score: number }
  | { ok: false; error: PlayError }

type Step = readonly [row: number, col: number]
const ACROSS: Step = [0, 1]
const DOWN: Step = [1, 0]

const fail = (error: PlayError): PlayResult => ({ ok: false, error })

/**
 * Checks a play against the board and dictionary, and scores it. Ignores racks and turns.
 * `used` are the words formed earlier in the game. No word may be formed twice, not even
 * in one play.
 */
export function evaluatePlay(
  board: Board,
  placements: readonly Placement[],
  isPlayable: (word: string) => boolean,
  used: ReadonlySet<string> = new Set(),
): PlayResult {
  const first = placements[0]
  if (!first) return fail({ code: 'no-tiles' })
  if (!placements.every((p) => isLetter(p.letter))) return fail({ code: 'invalid-letter' })
  const onBoard = (n: number) => Number.isInteger(n) && n >= 0 && n < BOARD_SIZE
  if (!placements.every((p) => onBoard(p.row) && onBoard(p.col))) return fail({ code: 'off-board' })

  const key = (row: number, col: number) => row * BOARD_SIZE + col
  const placed = new Set(placements.map((p) => key(p.row, p.col)))
  if (placed.size < placements.length || placements.some((p) => board[p.row]![p.col])) {
    return fail({ code: 'square-taken' })
  }

  const sameRow = placements.every((p) => p.row === first.row)
  const sameCol = placements.every((p) => p.col === first.col)
  if (!sameRow && !sameCol) return fail({ code: 'not-in-line' })

  const next = placeTiles(board, placements)
  const main = sameRow ? ACROSS : DOWN
  const cross = sameRow ? DOWN : ACROSS

  // The line of tiles through the first one must take in all the others.
  const mainRun = squaresThrough(next, first, main)
  const reached = new Set(mainRun.map(([row, col]) => key(row, col)))
  if (![...placed].every((square) => reached.has(square))) return fail({ code: 'has-gaps' })

  if (isBoardEmpty(board)) {
    if (!placed.has(key(CENTRE, CENTRE))) return fail({ code: 'misses-centre' })
    if (placements.length < 2) return fail({ code: 'too-short' })
  } else if (!placements.some((p) => hasNeighbour(board, p))) {
    return fail({ code: 'not-connected' })
  }

  const runs = [mainRun, ...placements.map((p) => squaresThrough(next, p, cross))].filter(
    (run) => run.length > 1,
  )
  const words = runs.map((run): ScoredWord => {
    let word = ''
    let sum = 0
    let multiplier = 1
    for (const [row, col] of run) {
      const tile = next[row]![col]!
      // A premium square only counts on the turn it is covered.
      const premium = placed.has(key(row, col)) ? premiumAt(row, col) : { letter: 1, word: 1 }
      word += tile.letter
      sum += tile.blank ? 0 : tileValue(tile.letter) * premium.letter
      multiplier *= premium.word
    }
    return { word, score: sum * multiplier }
  })

  const all = [...new Set(words.map((w) => w.word))]
  const squaresOf = (wrong: string[]) =>
    runs
      .filter((_, i) => wrong.includes(words[i]!.word))
      .flatMap((run) => run.map(([row, col]) => ({ row, col })))
  const unknown = all.filter((word) => !isPlayable(word))
  if (unknown.length > 0) {
    return fail({
      code: 'unknown-words',
      words: unknown,
      known: all.filter((word) => !unknown.includes(word)),
      squares: squaresOf(unknown),
    })
  }
  const repeated = all.filter((word) => used.has(word) || words.filter((w) => w.word === word).length > 1)
  if (repeated.length > 0) {
    return fail({ code: 'used-words', words: repeated, squares: squaresOf(repeated) })
  }

  const bonus = placements.length === RACK_SIZE ? FULL_RACK_BONUS : 0
  const score = words.reduce((total, w) => total + w.score, bonus)
  return { ok: true, board: next, words, score }
}

/** The unbroken line of occupied squares through a square, in reading order. */
function squaresThrough(board: Board, from: Placement, [dr, dc]: Step): Step[] {
  let { row, col } = from
  while (board[row - dr]?.[col - dc]) {
    row -= dr
    col -= dc
  }
  const squares: Step[] = []
  while (board[row]?.[col]) {
    squares.push([row, col])
    row += dr
    col += dc
  }
  return squares
}

const hasNeighbour = (board: Board, { row, col }: Placement) =>
  Boolean(board[row - 1]?.[col] || board[row + 1]?.[col] || board[row]![col - 1] || board[row]![col + 1])
