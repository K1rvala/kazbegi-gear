import { classify, parseEntries } from './noun-evidence.ts'

/** The board is 15 squares wide, so longer words can never be played. */
export const MAX_WORD_LENGTH = 15

export interface Sources {
  /** Text of the ka_GE .dic file. */
  dic: string
  /** Every playable word of up to three letters. */
  shortWords: readonly string[]
  allow: readonly string[]
  block: readonly string[]
  names: readonly string[]
}

/**
 * Family and place names by ending. Only endings that ordinary words rarely
 * share are here (-სკი is not, because of დისკი and რისკი); exceptions such as
 * ბიძაშვილი are in data/allow.txt, and other names in data/names-*.txt.
 */
const NAME_ENDING =
  /^.{2,}(შვილი|(?<!სიგრ)ძე|(?<!ქს)ოვი|სონი|ბურგი|ბერგი|შტაინი|სტანი)$/

export function parseWords(text: string): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'))
    .flatMap((line) => line.split(/\s+/))
    .filter(Boolean)
}

/** Builds the sorted list of playable words. */
export function buildWordList(sources: Sources): string[] {
  const entries = parseEntries(sources.dic)
  const banned = new Set([...sources.block, ...sources.names])
  const words = new Set<string>()
  for (const word of entries.keys()) {
    if (classify(word, entries) !== 'noun' || banned.has(word)) continue
    if (NAME_ENDING.test(word)) continue
    words.add(word)
  }
  for (const word of [...sources.allow, ...sources.shortWords]) words.add(word)
  return [...words].filter((word) => word.length <= MAX_WORD_LENGTH).sort()
}
