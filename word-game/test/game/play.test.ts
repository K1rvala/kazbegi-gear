import { describe, expect, it } from 'vitest'
import { emptyBoard, placeTiles, premiumAt, type Placement } from '../../src/game/board.ts'
import { evaluatePlay } from '../../src/game/play.ts'
import { BLANK, fullBag, isLetter, tileValue } from '../../src/game/tiles.ts'
import { anyWord, lay } from './helpers.ts'

const empty = emptyBoard()
// კაცი across from the centre: კ (7,7), ა (7,8), ც (7,9), ი (7,10)
const board = placeTiles(empty, lay('კაცი', 7, 7))

const errorOf = (on: typeof board, placements: Placement[], isPlayable = anyWord) => {
  const result = evaluatePlay(on, placements, isPlayable as (word: string) => boolean)
  return result.ok ? null : result.error.code
}
const play = (on: typeof board, placements: Placement[]) => {
  const result = evaluatePlay(on, placements, anyWord)
  if (!result.ok) throw new Error(result.error.code)
  return result
}

describe('tiles', () => {
  it('has 100 tiles: all 33 letters and 2 blanks', () => {
    const bag = fullBag()
    expect(bag).toHaveLength(100)
    expect(bag.filter((tile) => tile === BLANK)).toHaveLength(2)
    expect(new Set(bag)).toEqual(new Set([...'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ', BLANK]))
  })

  it('gives every letter points and blanks none', () => {
    expect(fullBag().filter((tile) => isLetter(tile) && tileValue(tile) < 1)).toEqual([])
    expect(tileValue(BLANK)).toBe(0)
  })
})

describe('premium squares', () => {
  it('are symmetric, with a double word in the centre', () => {
    for (let row = 0; row < 15; row++) {
      for (let col = 0; col < 15; col++) {
        expect(premiumAt(row, col)).toEqual(premiumAt(col, row))
        expect(premiumAt(row, col)).toEqual(premiumAt(14 - row, col))
      }
    }
    expect(premiumAt(7, 7)).toEqual({ letter: 1, word: 2 })
  })
})

describe('where tiles may go', () => {
  it.each([
    ['no tiles', empty, [], 'no-tiles'],
    ['a letter that is not Georgian', empty, lay('კa', 7, 7), 'invalid-letter'],
    ['a blank without a letter', empty, lay('კ_', 7, 7), 'invalid-letter'],
    ['past the right edge', board, lay('აა', 7, 14), 'off-board'],
    ['a negative row', board, lay('აა', -1, 7, 'down'), 'off-board'],
    ['a fractional square', board, lay('აა', 7.5, 7), 'off-board'],
    ['an occupied square', board, lay('აა', 7, 10), 'square-taken'],
    ['two tiles on one square', empty, [...lay('აა', 7, 7), ...lay('ბ', 7, 7)], 'square-taken'],
    ['a diagonal', empty, [...lay('ა', 7, 7), ...lay('ა', 8, 8)], 'not-in-line'],
    ['a gap', empty, lay('ა.ა', 7, 7), 'has-gaps'],
    ['a first word off the centre', empty, lay('აა', 0, 0), 'misses-centre'],
    ['a single first tile', empty, lay('ა', 7, 7), 'too-short'],
    ['a word away from the others', board, lay('აა', 0, 0), 'not-connected'],
    ['a word that only touches diagonally', board, lay('აა', 8, 11), 'not-connected'],
  ])('rejects %s', (_name, on, placements, code) => {
    expect(errorOf(on, placements)).toBe(code)
  })

  it('accepts a first word in either direction, in any tile order', () => {
    expect(errorOf(empty, lay('კაცი', 7, 5))).toBeNull()
    expect(errorOf(empty, lay('კაცი', 4, 7, 'down').reverse())).toBeNull()
  })

  it('accepts tiles on both sides of a tile already there', () => {
    expect(play(board, lay('ა.ა', 6, 9, 'down')).words.map((w) => w.word)).toEqual(['აცა'])
  })
})

describe('words formed', () => {
  it('lists the main word and every cross word', () => {
    const { words } = play(board, lay('აბ', 8, 8))
    expect(words.map((w) => w.word)).toEqual(['აბ', 'აა', 'ცბ'])
  })

  it('finds both words of a single tile', () => {
    const on = placeTiles(board, lay('ბ', 8, 7))
    expect(play(on, lay('უ', 8, 8)).words.map((w) => w.word).sort()).toEqual(['აუ', 'ბუ'])
  })

  it('refuses a word used before, also when it is only made on the side', () => {
    const used = new Set(['კი'])
    const start = placeTiles(emptyBoard(), lay('ი', 7, 8))
    expect(evaluatePlay(start, lay('კ', 7, 7), anyWord, used)).toEqual({
      ok: false,
      error: { code: 'used-words', words: ['კი'], squares: [{ row: 7, col: 7 }, { row: 7, col: 8 }] },
    })
    // კარ goes down; its კ makes კი with the ი.
    expect(evaluatePlay(start, lay('კარ', 7, 7, 'down'), anyWord, used)).toMatchObject({
      error: { code: 'used-words', words: ['კი'] },
    })
  })

  it('refuses the same word twice in one play', () => {
    const start = placeTiles(emptyBoard(), lay('ი', 8, 7))
    // კი across and კი down share the new კ.
    expect(evaluatePlay(start, lay('კი', 7, 7), anyWord)).toMatchObject({
      error: { code: 'used-words', words: ['კი'], squares: { length: 4 } },
    })
  })

  it('allows a longer word that contains a used one', () => {
    const start = placeTiles(emptyBoard(), lay('კი', 7, 7))
    expect(evaluatePlay(start, lay('ო', 7, 9), anyWord, new Set(['კი'])).ok).toBe(true)
  })

  it('tells where the unknown word is, and which words are fine', () => {
    const board = placeTiles(emptyBoard(), lay('არ', 6, 8, 'down'))
    const result = evaluatePlay(board, lay('კარ', 7, 9, 'down'), (word) => word === 'კარ')
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'unknown-words', words: ['რკ'], known: ['კარ'],
        squares: [{ row: 7, col: 8 }, { row: 7, col: 9 }],
      },
    })
  })

  it('names every unknown word once', () => {
    const result = evaluatePlay(board, lay('აბ', 8, 8), (word) => word === 'აბ')
    expect(result).toMatchObject({ ok: false, error: { code: 'unknown-words', words: ['აა', 'ცბ'] } })
  })

  it('checks the whole word when one is extended', () => {
    expect(play(board, lay('ს', 7, 11)).words.map((w) => w.word)).toEqual(['კაცის'])
  })
})

// კ=3 ა=1 ც=4 ი=1 უ=1 დ=2 ბ=2
describe('scoring', () => {
  it('doubles the first word on the centre square', () => {
    expect(play(empty, lay('კაცი', 7, 7)).score).toBe(18)
  })

  it('does not count a premium square again', () => {
    expect(play(board, lay('უ', 8, 7)).score).toBe(4)
  })

  it('applies a double letter to that letter only', () => {
    expect(play(board, lay('დ', 6, 8)).score).toBe(2 * 2 + 1)
  })

  it('counts a tile and its premium in both words', () => {
    // აბ = 1x2+2, აა = 1+1x2, ცბ = 4+2
    expect(play(board, lay('აბ', 8, 8)).score).toBe(4 + 3 + 6)
  })

  it('scores a blank as zero but keeps the word multiplier', () => {
    expect(play(empty, lay('*კაცი', 7, 7)).score).toBe(12)
  })

  it('adds 50 for all seven tiles, after multipliers', () => {
    expect(play(empty, lay('ააააააა', 7, 1)).score).toBe((6 + 2) * 2 + 50)
    expect(play(empty, lay('აააააა', 7, 2)).score).toBe((5 + 2) * 2)
  })

  it('multiplies two word premiums together', () => {
    const on = placeTiles(empty, lay('ა', 0, 1))
    expect(play(on, lay('ა.აააააა', 0, 0)).score).toBe((7 + 2) * 3 * 3 + 50)
  })
})

it('leaves the original board unchanged', () => {
  const before = structuredClone(board)
  play(board, lay('უ', 8, 7))
  expect(board).toEqual(before)
})
