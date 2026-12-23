import { RACK_SIZE } from './play.ts'
import { BLANK, type Tile } from './tiles.ts'

/** Tells whether a word can be formed from the tiles of a rack alone. */
export type CanFormWord = (rack: readonly Tile[]) => boolean

/** Prepares a check of racks against a word list. */
export function wordFinder(words: Iterable<string>): CanFormWord {
  // Short words are the likeliest to fit, so trying them first is much faster.
  const candidates = [...words]
    .filter((word) => word.length <= RACK_SIZE)
    .sort((a, b) => a.length - b.length)
  return (rack) => candidates.some((word) => canSpell(rack, word))
}

function canSpell(rack: readonly Tile[], word: string): boolean {
  const left = [...rack]
  return [...word].every((letter) => {
    const own = left.indexOf(letter)
    const index = own >= 0 ? own : left.indexOf(BLANK)
    if (index < 0) return false
    left.splice(index, 1)
    return true
  })
}
