import { createHunspellFromStrings } from 'hunspell-wasm'

/** The 33 letters of the modern Georgian (Mkhedruli) alphabet. */
const GEORGIAN_WORD = /^[ა-ჰ]+$/

export interface Dictionary {
  /** True if Hunspell accepts the word, either as listed or through an affix rule. */
  isValid(word: string): boolean
  /** Dictionary entries the word derives from. A listed word returns itself. */
  stems(word: string): string[]
}

/** Takes file contents rather than paths, so it works in both Node and the browser. */
export async function createDictionary(aff: string, dic: string): Promise<Dictionary> {
  const hunspell = await createHunspellFromStrings(aff, dic)
  // Hunspell accepts bare numbers and hyphenated compounds, so check letters first.
  const isValid = (word: string) => GEORGIAN_WORD.test(word) && hunspell.testSpelling(word)
  return {
    isValid,
    stems: (word) => (isValid(word) ? [...new Set(hunspell.stemWord(word))] : []),
  }
}
