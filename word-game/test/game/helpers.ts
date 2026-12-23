import type { Placement } from '../../src/game/board.ts'

/** Placements for a word from a square. `*` before a letter makes it a blank, `.` skips a square. */
export function lay(text: string, row: number, col: number, direction: 'across' | 'down' = 'across') {
  const placements: Placement[] = []
  let offset = 0
  let blank = false
  for (const char of text) {
    if (char === '*') {
      blank = true
      continue
    }
    if (char !== '.') {
      placements.push({
        row: direction === 'down' ? row + offset : row,
        col: direction === 'across' ? col + offset : col,
        letter: char,
        blank,
      })
    }
    blank = false
    offset++
  }
  return placements
}

export const anyWord = () => true

/** Small repeatable random number generator (mulberry32). */
export function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
