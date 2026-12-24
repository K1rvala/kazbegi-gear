import { describe, expect, it } from 'vitest'
import { loadWordList } from '../../src/dictionary/load-node.ts'
import { BOARD_SIZE, type Board } from '../../src/game/board.ts'
import {
  applyMove,
  newGame,
  type GameState,
  type Move,
  type MoveResult,
  type PlayerIndex,
} from '../../src/game/game.ts'
import { evaluatePlay } from '../../src/game/play.ts'
import { BLANK, fullBag } from '../../src/game/tiles.ts'
import { anyWord, lay, seeded } from './helpers.ts'

const PASS: Move = { type: 'pass' }
const start = newGame(seeded(1))

const withRacks = (first: string, second: string, change: Partial<GameState> = {}): GameState => ({
  ...start,
  players: [
    { rack: [...first], score: 0 },
    { rack: [...second], score: 0 },
  ],
  ...change,
})
const success = (result: MoveResult) => {
  if (!result.ok) throw new Error(result.error.code)
  return result
}
const move = (state: GameState, player: PlayerIndex, m: Move) =>
  success(applyMove(state, player, m, anyWord, seeded(2)))
const errorOf = (state: GameState, player: PlayerIndex, m: Move) => {
  const result = applyMove(state, player, m, anyWord, seeded(2))
  return result.ok ? null : result.error.code
}
const allTiles = (state: GameState) =>
  [
    ...state.bag,
    ...state.players.flatMap((p) => p.rack),
    ...state.board.flat().flatMap((tile) => (tile ? [tile.blank ? BLANK : tile.letter] : [])),
  ].sort()

describe('new game', () => {
  it('deals 7 tiles each and leaves 86', () => {
    expect(start.players.map((p) => p.rack.length)).toEqual([7, 7])
    expect(start.bag).toHaveLength(86)
    expect(allTiles(start)).toEqual(fullBag().sort())
  })

  it('is repeatable for a seed and differs between seeds', () => {
    expect(newGame(seeded(1))).toEqual(start)
    expect(newGame(seeded(2))).not.toEqual(start)
  })

  it('survives a round trip through JSON', () => {
    expect(JSON.parse(JSON.stringify(start))).toEqual(start)
  })
})

describe('playing tiles', () => {
  const state = withRacks('კაციბბ_', 'ააააააა')

  it('scores, refills the rack from the bag and passes the turn', () => {
    const result = move(state, 0, { type: 'play', placements: lay('კაცი', 7, 7) })
    expect(result.score).toBe(18)
    expect(result.state.players[0]).toEqual({
      score: 18,
      rack: ['ბ', 'ბ', BLANK, ...state.bag.slice(0, 4)],
    })
    expect(result.state.bag).toEqual(state.bag.slice(4))
    expect(result.state.turn).toBe(1)
  })

  it('uses a blank for any letter', () => {
    const result = move(state, 0, { type: 'play', placements: lay('კ*უ', 7, 7) })
    expect(result.score).toBe(6)
    expect(result.state.players[0].rack).not.toContain(BLANK)
  })

  it.each([
    ['a letter that is not on the rack', lay('კუ', 7, 7)],
    ['the same tile twice', lay('კაკი', 7, 7)],
    ['two blanks when there is one', lay('*კ*უ', 7, 7)],
  ])('rejects %s', (_name, placements) => {
    expect(errorOf(state, 0, { type: 'play', placements })).toBe('not-on-rack')
  })

  it('rejects unknown words and keeps the turn', () => {
    const result = applyMove(state, 0, { type: 'play', placements: lay('კაცი', 7, 7) }, () => false)
    expect(result).toMatchObject({ ok: false, error: { code: 'unknown-words', words: ['კაცი'] } })
  })

  it('never changes the state passed in', () => {
    const before = structuredClone(state)
    move(state, 0, { type: 'play', placements: lay('კაცი', 7, 7) })
    move(state, 0, { type: 'exchange', tiles: ['კ'] })
    expect(state).toEqual(before)
  })
})

describe('turn order', () => {
  it('only lets the player whose turn it is move', () => {
    expect(errorOf(start, 1, PASS)).toBe('not-your-turn')
    expect(errorOf(move(start, 0, PASS).state, 0, PASS)).toBe('not-your-turn')
    expect(errorOf(move(start, 0, PASS).state, 1, PASS)).toBeNull()
  })
})

describe('resigning', () => {
  it.each([0, 1] as const)('makes player %i lose, in either turn, and keeps the scores', (player) => {
    const ahead = withRacks('კაცი', 'დაა')
    const state = move({ ...ahead, bag: [...'აბგდევზ'] }, 0, { type: 'play', placements: lay('კაც', 7, 7) }).state
    for (const before of [ahead, state]) {
      const end = move(before, player, { type: 'resign' }).state
      expect(end).toEqual({ ...before, status: 'finished', winner: player === 0 ? 1 : 0 })
      expect(errorOf(end, player, { type: 'resign' })).toBe('game-over')
    }
  })
})

describe('exchanging tiles', () => {
  it('swaps the tiles, scores nothing and passes the turn', () => {
    const tiles = start.players[0].rack.slice(0, 3)
    const { state, score } = move(start, 0, { type: 'exchange', tiles })
    expect(score).toBe(0)
    expect(state.players[0].rack).toEqual([...start.players[0].rack.slice(3), ...start.bag.slice(0, 3)])
    expect(state.bag).toHaveLength(86)
    expect(allTiles(state)).toEqual(allTiles(start))
    expect(state.turn).toBe(1)
  })

  it('shuffles the returned tiles into the bag', () => {
    const tiles = start.players[0].rack
    const { state } = move(start, 0, { type: 'exchange', tiles })
    expect(state.bag).not.toEqual([...start.bag.slice(7), ...tiles])
    expect([...state.bag].sort()).toEqual([...start.bag.slice(7), ...tiles].sort())
  })

  it('needs at least 7 tiles in the bag', () => {
    const exchange: Move = { type: 'exchange', tiles: ['ა'] }
    expect(errorOf(withRacks('აბ', 'გ', { bag: [...'დდდდდდ'] }), 0, exchange)).toBe('bag-too-small')
    expect(errorOf(withRacks('აბ', 'გ', { bag: [...'დდდდდდდ'] }), 0, exchange)).toBeNull()
  })

  it('rejects nothing, or tiles not on the rack', () => {
    const state = withRacks('აბ', 'გ')
    expect(errorOf(state, 0, { type: 'exchange', tiles: [] })).toBe('no-tiles')
    expect(errorOf(state, 0, { type: 'exchange', tiles: ['ა', 'ა'] })).toBe('not-on-rack')
  })
})

describe('end of the game', () => {
  it('ends when a player uses their last tile and the bag is empty', () => {
    const state = withRacks('კაცი', 'ჟბ', { bag: [] })
    const result = move(state, 0, { type: 'play', placements: lay('კაცი', 7, 7) })
    expect(result.score).toBe(18)
    expect(result.state.status).toBe('finished')
    expect(result.state.players.map((p) => p.score)).toEqual([18 + 12, -12])
    expect(result.state.winner).toBe(0)
    expect(errorOf(result.state, 1, PASS)).toBe('game-over')
  })

  it('gives the second player the same reward for finishing first', () => {
    const state = withRacks('ჟბ', 'კაცი', { bag: [], turn: 1 })
    const result = move(state, 1, { type: 'play', placements: lay('კაცი', 7, 7) })
    expect(result.state.players.map((p) => p.score)).toEqual([-12, 18 + 12])
    expect(result.state.winner).toBe(1)
  })

  it('goes on while the bag still has tiles', () => {
    const state = withRacks('კაცი', 'ჟბ', { bag: ['ა'] })
    const result = move(state, 0, { type: 'play', placements: lay('კაცი', 7, 7) })
    expect(result.state.status).toBe('playing')
  })

  const passTimes = (from: GameState, times: number) => {
    let state = from
    for (let i = 0; i < times; i++) state = move(state, state.turn, PASS).state
    return state
  }

  it('ends after six scoreless turns, less the tiles left', () => {
    const state = withRacks('ჟ', 'ა')
    expect(passTimes(state, 5).status).toBe('playing')
    const end = passTimes(state, 6)
    expect(end.status).toBe('finished')
    expect(end.players.map((p) => p.score)).toEqual([-10, -1])
    expect(end.winner).toBe(1)
  })

  it('counts exchanges as scoreless and starts again after a score', () => {
    const state = passTimes(withRacks('კაცი', 'ა'), 4)
    expect(move(state, 0, { type: 'exchange', tiles: ['კ'] }).state.scorelessTurns).toBe(5)
    const scored = move(state, 0, { type: 'play', placements: lay('კაცი', 7, 7) })
    expect(scored.state.scorelessTurns).toBe(0)
  })

  it('counts a play made only of blanks as scoreless', () => {
    const state = withRacks('__ა', 'ა', { scorelessTurns: 2 })
    const result = move(state, 0, { type: 'play', placements: lay('*კ*უ', 7, 7) })
    expect(result.score).toBe(0)
    expect(result.state.scorelessTurns).toBe(3)
  })

  it('has no winner when scores are equal', () => {
    const end = passTimes(withRacks('ა', 'ი'), 6)
    expect(end).toMatchObject({ status: 'finished', winner: null })
  })
})

describe('whole games with the real word list', () => {
  const words = loadWordList()
  const isPlayable = (word: string) => words.has(word)
  const candidates = [...words].filter((word) => word.length <= 7)

  /** The first legal play found, trying words in an order that depends on the seed. */
  function findPlay(state: GameState, random: () => number): Move | null {
    const { rack } = state.players[state.turn]
    const offset = Math.floor(random() * candidates.length)
    const isEmpty = state.board.flat().every((tile) => !tile)
    for (let i = 0; i < candidates.length; i++) {
      const word = candidates[(offset + i) % candidates.length]!
      const spare = [...rack]
      const missing = [...word].filter((letter) => {
        const at = spare.indexOf(letter)
        if (at >= 0) spare.splice(at, 1)
        return at < 0
      })
      // Leave at most one letter to the board, beyond any blanks.
      if (missing.length > rack.filter((t) => t === BLANK).length + (isEmpty ? 0 : 1)) continue
      for (const direction of ['across', 'down'] as const) {
        for (let line = 0; line < BOARD_SIZE; line++) {
          for (let from = 0; from + word.length <= BOARD_SIZE; from++) {
            const [row, col] = direction === 'across' ? [line, from] : [from, line]
            const left = [...rack]
            const placements = []
            let fits = true
            for (const square of lay(word, row, col, direction)) {
              const there = state.board[square.row]![square.col]
              if (there) fits &&= there.letter === square.letter
              else {
                const exact = left.indexOf(square.letter)
                const at = exact >= 0 ? exact : left.indexOf(BLANK)
                fits &&= at >= 0
                left.splice(at, 1)
                placements.push({ ...square, blank: exact < 0 })
              }
              if (!fits) break
            }
            if (fits && evaluatePlay(state.board, placements, isPlayable).ok) {
              return { type: 'play', placements }
            }
          }
        }
      }
    }
    return null
  }

  /** Reads words off the board without using the engine. */
  function wordsOn(board: Board) {
    const rows = board.map((row) => row.map((tile) => tile?.letter ?? ' ').join(''))
    const cols = rows.map((_, col) => rows.map((row) => row[col]).join(''))
    return [...rows, ...cols].flatMap((line) => line.split(/ +/)).filter((w) => w.length > 1)
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('game %i keeps every rule to the end', (seed) => {
    const random = seeded(seed)
    const tiles = fullBag().sort()
    const scores = [0, 0]
    let state = newGame(random)
    let plays = 0
    for (let turn = 0; state.status === 'playing'; turn++) {
      expect(turn).toBeLessThan(200)
      const player = state.turn
      const next = findPlay(state, random) ?? PASS
      const result = success(applyMove(state, player, next, isPlayable, random))
      state = result.state
      scores[player]! += result.score
      if (next.type === 'play') plays++
      expect(allTiles(state)).toEqual(tiles)
      expect(wordsOn(state.board).filter((word) => !words.has(word))).toEqual([])
      if (state.status === 'playing') {
        expect(state.players.map((p) => p.score)).toEqual(scores)
        if (state.bag.length > 0) expect(state.players.map((p) => p.rack.length)).toEqual([7, 7])
      }
    }
    expect(plays).toBeGreaterThan(10)
  }, 60_000)
})
