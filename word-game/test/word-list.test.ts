import { describe, expect, it } from 'vitest'
import { loadSources, loadWordList } from '../src/dictionary/load-node.ts'
import { buildWordList } from '../src/dictionary/word-list.ts'
import { properNames } from './word-samples.ts'

const words = loadWordList()
const sources = loadSources()
const list = (text: string) => text.trim().split(/\s+/)

describe('playable word list', () => {
  it.each(list('კაცი ქალი სახლი დედა კატა მთვარე წყალი ღვინო ბუ ძმა მეგობარი კომპიუტერი'))(
    'contains the noun %s',
    (word) => expect(words.has(word)).toBe(true),
  )

  it.each(list('წერა კითხვა სიარული გაკეთება დაწერა დახატვა წასვლა სირბილი თამაში'))(
    'contains the verbal noun %s',
    (word) => expect(words.has(word)).toBe(true),
  )

  it.each(list('ვწერ წერს დავწერე გააკეთა წავიდა მოვიდა დარჩება აკეთებს მიყვარს გახდა გალოკა გახვრიტა გადახტება'))(
    'rejects the finite verb %s',
    (word) => expect(words.has(word)).toBe(false),
  )

  it.each(list('კაცის კაცმა კაცს კაცები სახლში დედის დედამ დედები კურდღლის კაცო კაცია ადამიანია'))(
    'rejects the inflected noun %s',
    (word) => expect(words.has(word)).toBe(false),
  )

  it.each([...properNames, ...list('ბერიძე ქუთაისი ევროპა მაიკლი რუსეთი')])(
    'rejects the proper name %s',
    (word) => expect(words.has(word)).toBe(false),
  )

  it.each(list('ბბ ღღ აა ბა ვა ფხლამი'))('rejects the letter junk %s', (word) => {
    expect(words.has(word)).toBe(false)
  })

  it('takes words of up to three letters only from the approved list', () => {
    expect([...words].filter((word) => word.length <= 3).sort()).toEqual(
      [...sources.shortWords].sort(),
    )
  })

  it('holds only Georgian words that fit on the board', () => {
    expect([...words].filter((word) => !/^[ა-ჰ]{2,15}$/.test(word))).toEqual([])
  })

  it('is up to date with its inputs (run `npm run build-words`)', () => {
    expect(buildWordList(sources)).toEqual([...words])
  })
})

describe('hand-written inputs', () => {
  it.each(['shortWords', 'allow', 'block', 'names'] as const)('%s has only Georgian words', (key) => {
    expect(sources[key].filter((word) => !/^[ა-ჰ]+$/.test(word))).toEqual([])
  })

  it('never both allows and blocks a word', () => {
    const blocked = new Set(sources.block)
    const both = [...sources.allow, ...sources.shortWords].filter((word) => blocked.has(word))
    expect(both).toEqual([])
  })

  it('keeps short words out of the allow file, where they would bypass review', () => {
    expect(sources.allow.filter((word) => word.length <= 3)).toEqual([])
  })
})
