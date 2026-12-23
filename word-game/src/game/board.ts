export const BOARD_SIZE = 15
export const CENTRE = 7

export interface BoardTile {
  letter: string
  /** A blank standing for `letter`; worth no points. */
  blank: boolean
}

/** Rows from top to bottom, squares from left to right. */
export type Board = readonly (readonly (BoardTile | null)[])[]

export interface Placement extends BoardTile {
  row: number
  col: number
}

// T/D: triple/double word score, t/d: triple/double letter score.
const PREMIUMS = [
  'T..d...T...d..T',
  '.D...t...t...D.',
  '..D...d.d...D..',
  'd..D...d...D..d',
  '....D.....D....',
  '.t...t...t...t.',
  '..d...d.d...d..',
  'T..d...D...d..T',
  '..d...d.d...d..',
  '.t...t...t...t.',
  '....D.....D....',
  'd..D...d...D..d',
  '..D...d.d...D..',
  '.D...t...t...D.',
  'T..d...T...d..T',
]

/** What a square multiplies when a tile is first placed on it. */
export function premiumAt(row: number, col: number): { letter: number; word: number } {
  switch (PREMIUMS[row]?.[col]) {
    case 'T':
      return { letter: 1, word: 3 }
    case 'D':
      return { letter: 1, word: 2 }
    case 't':
      return { letter: 3, word: 1 }
    case 'd':
      return { letter: 2, word: 1 }
    default:
      return { letter: 1, word: 1 }
  }
}

export const emptyBoard = (): Board =>
  Array.from({ length: BOARD_SIZE }, () => Array<BoardTile | null>(BOARD_SIZE).fill(null))

export const isBoardEmpty = (board: Board) => board.every((row) => row.every((tile) => !tile))

/** Returns a copy of the board with the tiles added. */
export function placeTiles(board: Board, placements: readonly Placement[]): Board {
  const rows = board.map((row) => [...row])
  for (const { row, col, letter, blank } of placements) rows[row]![col] = { letter, blank }
  return rows
}
