import { describe, expect, it, vi } from 'vitest'
import { loadWordList } from '../../src/dictionary/load-node.ts'
import { wordFinder } from '../../src/game/deal.ts'
import { applyMove, newGame, type GameState } from '../../src/game/game.ts'
import { newSession } from '../../src/game/session.ts'
import { BLANK, fullBag } from '../../src/game/tiles.ts'
import { seeded } from './helpers.ts'

describe('finding a word on a rack', () => {
  it.each([
    ['uses letters in any order', 'იცაკბბბ', true],
    ['needs every letter', 'კაცბბბბ', false],
    ['lets a blank stand for a missing letter', 'კაც_ბბბ', true],
    ['uses each blank once', 'კა_ბბბბ', false],
    ['can use two blanks', 'კა__ბბბ', true],
  ])('%s', (_name, rack, expected) => {
    expect(wordFinder(['კაცი'])([...rack])).toBe(expected)
  })

  it('needs a letter as often as the word has it', () => {
    expect(wordFinder(['მამა'])([...'მაბბბბბ'])).toBe(false)
    expect(wordFinder(['მამა'])([...'მამაბბბ'])).toBe(true)
  })

  it('does not change the rack', () => {
    const rack = [...'კაცი___']
    wordFinder(['კაცი'])(rack)
    expect(rack).toEqual([...'კაცი___'])
  })
})

describe('the first deal', () => {
  const words = loadWordList()
  const canFormWord = wordFinder(words)

  /** Plays a word from the rack on the empty board, through the real rules. */
  const canOpen = (game: GameState, player: 0 | 1) => {
    const { rack } = game.players[player]
    const state = { ...game, turn: player }
    return [...words]
      .filter((word) => word.length <= 7)
      .some((word) => {
        const left = [...rack]
        const placements = []
        for (const [i, letter] of [...word].entries()) {
          const blank = !left.includes(letter)
          const index = left.indexOf(blank ? BLANK : letter)
          if (index < 0) return false
          left.splice(index, 1)
          placements.push({ row: 7, col: 7 + i, letter, blank })
        }
        return applyMove(state, player, { type: 'play', placements }, (w) => words.has(w)).ok
      })
  }

  it('gives both players a word they can play, in 300 games', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { game } = newSession(canFormWord, seeded(seed))
      expect([seed, canOpen(game, 0), canOpen(game, 1)]).toEqual([seed, true, true])
      expect([...game.bag, ...game.players.flatMap((p) => p.rack)].sort()).toEqual(fullBag().sort())
    }
  })

  it.each([0, 1])('deals again when only player %i has no word', (player) => {
    // Refuses one rack of the first deal and accepts everything after it.
    const first = newGame(seeded(1)).players[player]!.rack.join('')
    const game = newGame(seeded(1), (rack) => rack.join('') !== first)
    expect(game.players[player]!.rack.join('')).not.toBe(first)
    expect(game.bag).toHaveLength(86)
  })

  it('keeps a first deal that is fair', () => {
    expect(newGame(seeded(1), () => true)).toEqual(newGame(seeded(1)))
  })

  it('gives up in the end if no rack will do', () => {
    const never = vi.fn(() => false)
    expect(newGame(seeded(1), never).bag).toHaveLength(86)
    expect(never).toHaveBeenCalled()
  })
})
