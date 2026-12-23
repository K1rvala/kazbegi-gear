import { readFileSync } from 'node:fs'
import ka from 'dictionary-ka'
import { createDictionary, type Dictionary } from './dictionary.ts'
import { parseWords, type Sources } from './word-list.ts'

export const WORD_LIST_PATH = new URL('../../public/words.txt', import.meta.url)

const decoder = new TextDecoder()

/** Loads ka_GE from the npm package. Node only: the package reads its files from disk. */
export function loadDictionary(): Promise<Dictionary> {
  return createDictionary(decoder.decode(ka.aff), decoder.decode(ka.dic))
}

/** Reads everything the word list is built from. */
export function loadSources(): Sources {
  const read = (name: string) =>
    parseWords(readFileSync(new URL(`../../data/${name}.txt`, import.meta.url), 'utf8'))
  return {
    dic: decoder.decode(ka.dic),
    shortWords: read('short-words'),
    allow: read('allow'),
    block: read('block'),
    names: [...read('names-public'), ...read('names-reviewed')],
  }
}

/** The generated list of playable words. */
export function loadWordList(): Set<string> {
  return new Set(readFileSync(WORD_LIST_PATH, 'utf8').trim().split(/\r?\n/))
}
