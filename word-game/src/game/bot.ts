import { BOARD_SIZE, CENTRE, isBoardEmpty, type Board, type Placement } from './board.ts'
import type { Move } from './game.ts'
import { evaluatePlay, RACK_SIZE } from './play.ts'
import { usedWords, type SessionView } from './session.ts'
import { BLANK, type Random, type Tile } from './tiles.ts'

export const LEVELS = ['easy', 'medium', 'hard'] as const
export type Level = (typeof LEVELS)[number]

/** Which of its plays the computer picks, from the worst (0) to the best (1) by points. */
const RANGE: Record<Level, readonly [number, number]> = {
  easy: [0.1, 0.4],
  medium: [0.6, 0.85],
  hard: [1, 1],
}
/** On the easy level the computer keeps to words of this length when it can. */
const EASY_LENGTH = 5

export interface Play {
  word: string
  placements: Placement[]
  score: number
}

/** Chooses a move from what the player in the view may see, and nothing else. */
export type Bot = (view: SessionView, level: Level, random?: Random) => Move

/** Prepares a computer opponent that knows these words. */
export function createBot(words: ReadonlySet<string>): Bot {
  const findPlays = playFinder(words)
  return ({ board, rack, bagCount, log }, level, random = Math.random) => {
    let plays = findPlays(board, rack, usedWords(log)).sort((a, b) => a.score - b.score)
    if (level === 'easy') {
      const short = plays.filter((play) => play.word.length <= EASY_LENGTH)
      if (short.length > 0) plays = short
    }
    const [from, to] = RANGE[level]
    const chosen = plays[Math.round((from + random() * (to - from)) * (plays.length - 1))]
    if (chosen) return { type: 'play', placements: chosen.placements }
    return bagCount >= RACK_SIZE ? { type: 'exchange', tiles: rack } : { type: 'pass' }
  }
}

/**
 * Returns a function that lists every legal play. Where a word could use either a
 * letter or a blank on several squares, only one way of doing so is listed.
 */
export function playFinder(words: ReadonlySet<string>) {
  const list = [...words].map((word) => ({ word, letters: maskOf(word) }))
  const isPlayable = (word: string) => words.has(word)

  return (board: Board, rack: readonly Tile[], used?: ReadonlySet<string>): Play[] => {
    const plays: Play[] = []
    const empty = isBoardEmpty(board)
    for (const across of [true, false]) {
      const at = (line: number, i: number) =>
        (across ? board[line]?.[i] : board[i]?.[line])?.letter ?? null
      for (let line = 0; line < BOARD_SIZE; line++) {
        const cells = Array.from({ length: BOARD_SIZE }, (_, i) => at(line, i))
        // Squares through which a play here would touch the tiles on the board.
        const anchors = cells.map((cell, i) =>
          empty
            ? line === CENTRE && i === CENTRE
            : !cell && Boolean(at(line - 1, i) || at(line + 1, i) || cells[i - 1] || cells[i + 1]),
        )
        if (!anchors.includes(true)) continue
        const fits = cells.map((_, i) => crossCheck((step) => at(line + step, i), words))
        const within = maskOf([...rack.filter((tile) => tile !== BLANK), ...cells.filter(Boolean)].join(''))
        const blanks = rack.filter((tile) => tile === BLANK).length

        for (const { word, letters } of list) {
          if (countBits(letters & ~within) > blanks) continue
          for (let start = 0; start + word.length <= BOARD_SIZE; start++) {
            if (cells[start - 1] || cells[start + word.length]) continue
            const placed = fit(word, start, rack, cells, anchors, fits)
            if (!placed) continue
            const placements = placed.map(({ i, letter, blank }) => ({
              row: across ? line : i,
              col: across ? i : line,
              letter,
              blank,
            }))
            const play = evaluatePlay(board, placements, isPlayable, used)
            if (play.ok) plays.push({ word, placements, score: play.score })
          }
        }
      }
    }
    return plays
  }
}

/** The tiles that put a word on a line from `start`, or null if they cannot. */
function fit(
  word: string,
  start: number,
  rack: readonly Tile[],
  cells: readonly (string | null)[],
  anchors: readonly boolean[],
  fits: readonly ((letter: string) => boolean)[],
) {
  // Look at the board first; it rules out nearly every word.
  let touches = false
  for (let k = 0; k < word.length; k++) {
    const cell = cells[start + k]
    if (cell && cell !== word[k]) return null
    touches ||= anchors[start + k]!
  }
  if (!touches) return null

  const left = [...rack]
  const placed: { i: number; letter: string; blank: boolean }[] = []
  for (let k = 0; k < word.length; k++) {
    const i = start + k
    if (cells[i]) continue
    const letter = word[k]!
    if (!fits[i]!(letter)) return null
    const own = left.indexOf(letter)
    const index = own >= 0 ? own : left.indexOf(BLANK)
    if (index < 0) return null
    left.splice(index, 1)
    placed.push({ i, letter, blank: own < 0 })
  }
  return placed
}

/** Tells which letters on a square also make a word in the other direction. */
function crossCheck(at: (step: number) => string | null, words: ReadonlySet<string>) {
  let before = ''
  let after = ''
  for (let step = -1, letter = at(step); letter; letter = at(--step)) before = letter + before
  for (let step = 1, letter = at(step); letter; letter = at(++step)) after += letter
  return before || after ? (letter: string) => words.has(before + letter + after) : () => true
}

/** One bit per letter. Two letters share the last bit, so it can only rule words out. */
function maskOf(word: string) {
  let mask = 0
  for (const letter of word) mask |= 1 << Math.min(31, letter.charCodeAt(0) - 0x10d0)
  return mask
}

function countBits(mask: number) {
  let count = 0
  for (let rest = mask; rest !== 0; rest &= rest - 1) count++
  return count
}
