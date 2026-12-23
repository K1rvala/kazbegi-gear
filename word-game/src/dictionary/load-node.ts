import ka from 'dictionary-ka'
import { createDictionary, type Dictionary } from './dictionary.ts'

/** Loads ka_GE from the npm package. Node only: the package reads its files from disk. */
export function loadDictionary(): Promise<Dictionary> {
  const decoder = new TextDecoder()
  return createDictionary(decoder.decode(ka.aff), decoder.decode(ka.dic))
}
