import { beforeAll, describe, expect, it } from 'vitest'
import type { Dictionary } from '../src/dictionary/dictionary.ts'
import { loadDictionary } from '../src/dictionary/load-node.ts'

let dictionary: Dictionary
beforeAll(async () => {
  dictionary = await loadDictionary()
})

describe('dictionary', () => {
  it('accepts a listed word', () => {
    expect(dictionary.isValid('კაცი')).toBe(true)
  })

  it.each([
    ['კაცებისთვის', 'კაცი'],
    ['სახლში', 'სახლი'],
  ])('accepts affixed noun %s and traces it to %s', (word, stem) => {
    expect(dictionary.isValid(word)).toBe(true)
    expect(dictionary.stems(word)).toContain(stem)
  })

  // The entry ირჩი may only appear with a matching prefix and ending. The nspell
  // package accepts ირჩიეს, the ending without the prefix; real Hunspell does not.
  it('requires verb prefix and ending together', () => {
    expect(dictionary.isValid('აირჩიეს')).toBe(true)
    expect(dictionary.isValid('ირჩიეს')).toBe(false)
    expect(dictionary.isValid('ირჩი')).toBe(false)
  })

  it.each(['ფხლამი', '', ' ', '12', 'word', 'ა-ს', 'კაცი '])('rejects %j', (word) => {
    expect(dictionary.isValid(word)).toBe(false)
    expect(dictionary.stems(word)).toEqual([])
  })
})
