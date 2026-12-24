import { describe, expect, it } from 'vitest'
import { loadWordList } from '../../src/dictionary/load-node.ts'
import { emptyBoard, placeTiles, type Board } from '../../src/game/board.ts'
import { createBot, LEVELS, playFinder, type Level } from '../../src/game/bot.ts'
import { wordFinder } from '../../src/game/deal.ts'
import { evaluatePlay } from '../../src/game/play.ts'
import { newSession, playTurn, viewFor, type SessionView } from '../../src/game/session.ts'
import { lay, seeded } from './helpers.ts'

const words = new Set(loadWordList())
const bot = createBot(words)

const view = (change: Partial<SessionView>): SessionView => ({
  ...viewFor(newSession(() => true, seeded(1)), 0),
  ...change,
})

/** Every legal play of up to `max` tiles, found by trying everything. Slow but plainly right. */
function bruteForce(board: Board, rack: string[], isPlayable: (word: string) => boolean, max: number) {
  const found = new Set<string>()
  const spread = (row: number, col: number, dr: number, dc: number, left: string[], placed: ReturnType<typeof lay>) => {
    if (placed.length > 0 && evaluatePlay(board, placed, isPlayable).ok) found.add(keyOf(placed))
    if (placed.length === max || row > 14 || col > 14) return
    if (board[row]![col]) return spread(row + dr, col + dc, dr, dc, left, placed)
    left.forEach((letter, i) =>
      spread(row + dr, col + dc, dr, dc, left.toSpliced(i, 1), [...placed, { row, col, letter, blank: false }]),
    )
  }
  for (let row = 0; row < 15; row++)
    for (let col = 0; col < 15; col++)
      for (const [dr, dc] of [[0, 1], [1, 0]] as const) spread(row, col, dr, dc, rack, [])
  return found
}
const keyOf = (placed: { row: number; col: number; letter: string }[]) =>
  placed.map((p) => `${p.row},${p.col},${p.letter}`).sort().join(' ')

describe('finding plays', () => {
  it.each([
    ['an empty board', emptyBoard(), 'კაცი'],
    ['one word', placeTiles(emptyBoard(), lay('კაცი', 7, 7)), 'დაოკ'],
    [
      'words that cross',
      placeTiles(placeTiles(emptyBoard(), lay('კაცი', 7, 7)), lay('დ', 6, 8)),
      'ძმაი',
    ],
    ['a word at the edge', placeTiles(emptyBoard(), lay('კაცი', 14, 11)), 'დაოე'],
  ])('finds exactly the legal plays on %s', (_name, board, rack) => {
    const small = new Set(['კაცი', 'და', 'დო', 'ძმა', 'კი', 'აკი', 'იდა', 'კაცო', 'დედა', 'ოდა', 'იკა', 'კოდი', 'აი'])
    const plays = playFinder(small)(board, [...rack])
    expect(new Set(plays.map((p) => keyOf(p.placements)))).toEqual(
      bruteForce(board, [...rack], (word) => small.has(word), 4),
    )
    expect(plays.length).toBeGreaterThan(0)
  })

  it('uses a blank only for a letter it lacks', () => {
    const plays = playFinder(new Set(['კაცი']))(emptyBoard(), [...'კაც_'])
    expect(plays.length).toBeGreaterThan(0)
    for (const { placements } of plays) {
      expect(placements.filter((p) => p.blank).map((p) => p.letter)).toEqual(['ი'])
    }
  })
})

describe('choosing a move', () => {
  it('takes the most points on the hard level', () => {
    const { board, rack } = view({ rack: [...'კაცისდო'] })
    const best = Math.max(...playFinder(words)(board, rack).map((p) => p.score))
    const move = bot(view({ rack: [...'კაცისდო'] }), 'hard')
    if (move.type !== 'play') throw new Error(move.type)
    expect(evaluatePlay(board, move.placements, (w) => words.has(w))).toMatchObject({ ok: true, score: best })
  })

  it('exchanges everything when no word fits', () => {
    const rack = [...'ჟჟჟჟჟჟჟ']
    expect(bot(view({ rack }), 'hard')).toEqual({ type: 'exchange', tiles: rack })
  })

  it('passes when it cannot exchange either', () => {
    expect(bot(view({ rack: [...'ჟჟჟ'], bagCount: 6 }), 'easy')).toEqual({ type: 'pass' })
  })
})

describe('whole games', () => {
  /** Two computers against each other; returns the points of each. */
  function match(levels: [Level, Level], seed: number) {
    const random = seeded(seed)
    let session = newSession(wordFinder(words), random)
    while (session.game.status === 'playing') {
      const { turn } = session.game
      const result = playTurn(
        session, turn, bot(viewFor(session, turn), levels[turn], random), (w) => words.has(w), random,
      )
      if (!result.ok) throw new Error(JSON.stringify(result.error))
      session = result.session
    }
    return session
  }

  it.each(LEVELS)('plays only legal moves to the end on the %s level', (level) => {
    const { game, log } = match([level, level], 3)
    expect(game.status).toBe('finished')
    const formed = log.flatMap((entry) => entry.words)
    expect(formed).toEqual([...new Set(formed)])
    expect(log.filter((entry) => entry.type === 'play').length).toBeGreaterThan(10)
  }, 30_000)

  it('scores more on a higher level', () => {
    const points = (levels: [Level, Level]) =>
      [1, 2, 3].map((seed) => match(levels, seed).game.players.map((p) => p.score))
        .reduce(([a, b], [c, d]) => [a! + c!, b! + d!])
    const [easy, medium] = points(['easy', 'medium'])
    expect(medium).toBeGreaterThan(easy!)
    const [middle, hard] = points(['medium', 'hard'])
    expect(hard).toBeGreaterThan(middle!)
  }, 60_000)
})
