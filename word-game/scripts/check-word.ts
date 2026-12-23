// Usage: npm run check-word -- კაცი კაცებისთვის ფხლამი
import { loadDictionary } from '../src/dictionary/load-node.ts'

const words = process.argv.slice(2)
if (words.length === 0) {
  console.error('Usage: npm run check-word -- <word> [word...]')
  process.exit(2)
}

const dictionary = await loadDictionary()
let allValid = true
for (const word of words) {
  const valid = dictionary.isValid(word)
  allValid &&= valid
  const stems = dictionary.stems(word).filter((stem) => stem !== word)
  console.log(`${valid ? 'VALID  ' : 'INVALID'} ${word}${stems.length ? `  (from ${stems.join(', ')})` : ''}`)
}
process.exitCode = allValid ? 0 : 1
