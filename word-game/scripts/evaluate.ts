// Measures how the dictionary does against hand-labelled words, plus brute-force probes.
import ka from 'dictionary-ka'
import { loadDictionary } from '../src/dictionary/load-node.ts'
import { properNames, samples } from '../test/word-samples.ts'

const dictionary = await loadDictionary()
const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}%`

for (const real of [true, false]) {
  let wrongTotal = 0
  let total = 0
  console.log(real ? '\nREAL WORDS (should be accepted)' : '\nFAKE WORDS (should be rejected)')
  for (const { group, words } of samples.filter((s) => s.real === real)) {
    const wrong = words.filter((word) => dictionary.isValid(word) !== real)
    wrongTotal += wrong.length
    total += words.length
    console.log(`  ${group}: ${words.length - wrong.length}/${words.length} right`)
    if (wrong.length) console.log(`    wrongly ${real ? 'rejected' : 'accepted'}: ${wrong.join(' ')}`)
  }
  console.log(`  TOTAL: ${total - wrongTotal}/${total} right (${percent(total - wrongTotal, total)})`)
}

console.log(`\nPROPER NAMES accepted: ${properNames.filter(dictionary.isValid).join(' ') || 'none'}`)

const alphabet = Array.from({ length: 33 }, (_, i) => String.fromCodePoint(0x10d0 + i))
const pairs = alphabet.flatMap((a) => alphabet.map((b) => a + b))
const triples = pairs.flatMap((p) => alphabet.map((c) => p + c))
console.log('\nBRUTE FORCE: share of all possible letter strings accepted')
for (const [name, words] of [['1 letter', alphabet], ['2 letters', pairs], ['3 letters', triples]] as const) {
  const accepted = words.filter(dictionary.isValid).length
  console.log(`  ${name}: ${accepted}/${words.length} (${percent(accepted, words.length)})`)
}

console.log('\nBASIC FORM: can an accepted inflected noun be traced to a different, basic entry?')
for (const { group, words } of samples.filter((s) => s.real && s.group.startsWith('Noun cases'))) {
  const accepted = words.filter(dictionary.isValid)
  const untraced = accepted.filter((word) => dictionary.stems(word).every((stem) => stem === word))
  console.log(`  ${group}: ${accepted.length - untraced.length}/${accepted.length} traced`)
  if (untraced.length) console.log(`    looks like a basic form: ${untraced.join(' ')}`)
}

// Rough count. Skips -ებს, -ებით and -ებად, which verbs share, and nouns in -ება.
const entries = new TextDecoder().decode(ka.dic).split('\n').filter((line) => /^[ა-ჰ]/.test(line))
const listed = new Set(entries.map((line) => line.split('/')[0]!))
const plural = /^(.{2,})ებ(ის|მა|ში|ზე|თან|იდან|ისთვის)$/
const inflected = entries.filter((line) => {
  const stem = line.includes('/') ? undefined : plural.exec(line)?.[1]
  return stem !== undefined && !listed.has(`${stem}ება`) && ['ი', 'ა', 'ე', 'ო', 'უ'].some((vowel) => listed.has(stem + vowel))
})
console.log(`  Entries with no flags: ${entries.filter((l) => !l.includes('/')).length}/${entries.length}`)
console.log(`  Of those, plural forms of another listed word: roughly ${inflected.length}`)
console.log(`    e.g. ${inflected.filter((_, i) => i % Math.ceil(inflected.length / 30) === 0).join(' ')}`)
