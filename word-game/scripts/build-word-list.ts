// Writes public/words.txt, the game's word list. Run after changing data/*.txt.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { buildWordList } from '../src/dictionary/word-list.ts'
import { loadSources, WORD_LIST_PATH } from '../src/dictionary/load-node.ts'

const words = buildWordList(loadSources())
mkdirSync(new URL('.', WORD_LIST_PATH), { recursive: true })
const before = (() => {
  try {
    return new Set(readFileSync(WORD_LIST_PATH, 'utf8').trim().split('\n'))
  } catch {
    return new Set<string>()
  }
})()
writeFileSync(WORD_LIST_PATH, words.join('\n') + '\n')
const after = new Set(words)
const added = words.filter((word) => !before.has(word)).length
const removed = [...before].filter((word) => !after.has(word)).length
console.log(`${words.length} words written (${added} added, ${removed} removed)`)
