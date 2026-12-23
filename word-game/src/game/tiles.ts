/** A blank tile on a rack or in the bag. On the board it stands for a chosen letter. */
export const BLANK = '_'

/** One of the 33 Georgian letters, or BLANK. */
export type Tile = string

/** Returns a number in [0, 1), like Math.random. Pass a seeded one for repeatable games. */
export type Random = () => number

/**
 * Letter -> [tiles in the bag, points]. There is no official Georgian set, so
 * both follow how often the letter occurs in playable words of up to 7 letters.
 */
const TILES: Readonly<Record<string, readonly [count: number, value: number]>> = {
  ა: [13, 1], ი: [13, 1], ე: [6, 1], რ: [6, 1], ო: [5, 1], ლ: [5, 1],
  უ: [4, 1], ნ: [4, 1], მ: [4, 1], ს: [4, 1],
  ვ: [3, 2], ბ: [3, 2], დ: [3, 2],
  ტ: [2, 3], კ: [2, 3], ხ: [2, 3], გ: [2, 3], თ: [2, 3],
  ფ: [1, 4], ქ: [1, 4], შ: [1, 4], ც: [1, 4],
  ზ: [1, 5], პ: [1, 5], წ: [1, 5],
  ყ: [1, 6], ჩ: [1, 6], ღ: [1, 6],
  ჭ: [1, 8], ჯ: [1, 8], ძ: [1, 8],
  ჟ: [1, 10], ჰ: [1, 10],
  [BLANK]: [2, 0],
}

export const isLetter = (text: string) => text !== BLANK && Object.hasOwn(TILES, text)

export const tileValue = (tile: Tile) => TILES[tile]?.[1] ?? 0

/** Every tile of a new game, unshuffled. */
export const fullBag = (): Tile[] =>
  Object.entries(TILES).flatMap(([tile, [count]]) => Array<Tile>(count).fill(tile))

/** Returns a shuffled copy. */
export function shuffle(tiles: readonly Tile[], random: Random): Tile[] {
  const result = [...tiles]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}
