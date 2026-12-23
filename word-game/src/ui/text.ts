import type { MoveError, PlayerIndex } from '../game/game.ts'
import { BLANK, tileValue } from '../game/tiles.ts'
import type { LogEntry } from './session.ts'

/** All interface text. Drafted by Claude, not yet checked by a native speaker. */
export const text = {
  title: 'სიტყვა სიტყვაზე',
  loading: 'ლექსიკონი იტვირთება…',
  loadFailed: 'ლექსიკონი ვერ ჩაიტვირთა.',
  retry: 'ხელახლა ცდა',
  player: (player: PlayerIndex) => `მოთამაშე ${player + 1}`,
  score: 'ქულა',
  bag: (count: number) => `ტომარაში დარჩა ${count} ასო`,
  board: 'დაფა',
  rack: 'თქვენი ასოები',
  turnOf: (player: PlayerIndex) => `მოთამაშე ${player + 1}-ის სვლაა`,
  handOver: 'ასოები დამალულია, სანამ მოთამაშე არ დაიწყებს.',
  reveal: 'აჩვენე ჩემი ასოები',
  play: 'სვლა',
  recall: 'დაბრუნება',
  shuffle: 'არევა',
  exchange: 'გაცვლა',
  pass: 'გამოტოვება',
  newGame: 'ახალი თამაში',
  cancel: 'გაუქმება',
  confirmPass: 'ნამდვილად გამოტოვებთ სვლას?',
  confirmNewGame: 'დავიწყოთ თავიდან? ეს თამაში წაიშლება.',
  confirmRestart: 'თავიდან დაწყება',
  pickExchange: 'მონიშნეთ გასაცვლელი ასოები.',
  exchangeCount: (count: number) => `გაცვალე ${count}`,
  chooseLetter: 'რომელი ასო იყოს?',
  tile: (letter: string, blank: boolean) =>
    letter === BLANK ? 'ცარიელი' : `${letter}, ${blank ? 0 : tileValue(letter)} ქულა`,
  hint: 'აირჩიეთ ასო და შემდეგ უჯრა, ან გადაათრიეთ ასო დაფაზე.',
  points: (count: number) => `${count} ქულა`,
  history: 'სვლები',
  noMoves: 'სვლები ჯერ არ არის.',
  finished: 'თამაში დასრულდა',
  winner: (player: PlayerIndex) => `მოთამაშე ${player + 1}-მა გაიმარჯვა`,
  draw: 'ფრე',
  finalNote: 'დარჩენილი ასოების ქულები გამოკლებულია.',
  premium: { D: '2ს', T: '3ს', d: '2ა', t: '3ა' },
  premiumName: {
    D: 'სიტყვა ორმაგად',
    T: 'სიტყვა სამმაგად',
    d: 'ასო ორმაგად',
    t: 'ასო სამმაგად',
  },
  square: (row: number, col: number, content: string) =>
    `სტრიქონი ${row + 1}, სვეტი ${col + 1}: ${content || 'ცარიელი'}`,
}

export function describeError(error: MoveError): string {
  switch (error.code) {
    case 'unknown-words':
      return `სიაში არ არის: ${error.words.join(', ')}`
    case 'not-in-line':
      return 'ასოები ერთ ხაზზე უნდა იდგეს.'
    case 'has-gaps':
      return 'ასოებს შორის ცარიელი უჯრა არ უნდა დარჩეს.'
    case 'misses-centre':
      return 'პირველი სიტყვა ცენტრალურ უჯრას უნდა ფარავდეს.'
    case 'not-connected':
      return 'სიტყვა დაფაზე მყოფ ასოებს უნდა ეხებოდეს.'
    case 'too-short':
      return 'სიტყვა მინიმუმ ორი ასოსგან უნდა შედგებოდეს.'
    case 'bag-too-small':
      return 'გასაცვლელად ტომარაში მინიმუმ 7 ასო უნდა იყოს.'
    default:
      return 'ეს სვლა შეუძლებელია.'
  }
}

export function describeMove(entry: LogEntry): string {
  if (entry.type === 'pass') return 'გამოტოვა სვლა'
  if (entry.type === 'exchange') return `გაცვალა ${entry.count} ასო`
  return entry.words.join(', ')
}
