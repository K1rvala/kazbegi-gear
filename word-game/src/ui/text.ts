import type { MoveError, PlayerIndex } from '../game/game.ts'
import { BLANK, tileValue } from '../game/tiles.ts'
import type { LogEntry } from '../game/session.ts'
import type { Picture } from '../online/pictures.ts'
import type { ErrorCode, Message } from '../online/protocol.ts'

/** What the players are called: by number, by name, or you and your opponent. */
export interface Names {
  player: (player: PlayerIndex) => string
  turn: (player: PlayerIndex) => string
  winner: (player: PlayerIndex) => string
  resigned: (player: PlayerIndex) => string
  timedOut: (player: PlayerIndex) => string
  confirmResign: (player: PlayerIndex) => string
  /** Shown while waiting for the opponent, when tiles can already be tried out. */
  thinking: string
}

const localNames: Names = {
  player: (player) => `მოთამაშე ${player + 1}`,
  turn: (player) => `მოთამაშე ${player + 1}-ის სვლაა`,
  winner: (player) => `მოთამაშე ${player + 1}-მა გაიმარჯვა`,
  resigned: (player) => `მოთამაშე ${player + 1} დანებდა`,
  timedOut: (player) => `მოთამაშე ${player + 1}-ს დრო ამოეწურა`,
  confirmResign: (player) => `მოთამაშე ${player + 1} ნებდება?`,
  thinking: '',
}

/** A name comes last in its sentence, as it would need an ending anywhere else. */
const onlineNames = (you: PlayerIndex, opponent: string | null): Names => ({
  player: (player) => (player === you ? 'თქვენ' : (opponent ?? 'მეტოქე')),
  turn: (player) => (player === you ? 'თქვენი სვლაა' : 'მეტოქის სვლაა'),
  winner: (player) =>
    player === you ? 'თქვენ გაიმარჯვეთ' : opponent ? `გაიმარჯვა: ${opponent}` : 'მეტოქემ გაიმარჯვა',
  resigned: (player) => (player === you ? 'თქვენ დანებდით' : 'მეტოქე დანებდა'),
  timedOut: (player) => (player === you ? 'დრო ამოგეწურათ' : 'მეტოქეს დრო ამოეწურა'),
  confirmResign: () => 'ნამდვილად ნებდებით?',
  thinking: 'მეტოქის სვლაა. ამასობაში შეგიძლიათ თქვენი სვლა მოსინჯოთ.',
})

const computerNames: Names = {
  ...onlineNames(0, null),
  player: (player) => (player === 0 ? 'თქვენ' : 'კომპიუტერი'),
  winner: (player) => (player === 0 ? 'თქვენ გაიმარჯვეთ' : 'კომპიუტერმა გაიმარჯვა'),
  thinking: 'კომპიუტერი ფიქრობს…',
}

/** All interface text. Drafted by Claude, not yet checked by a native speaker. */
export const text = {
  title: 'სიტყვა სიტყვაზე',
  localNames,
  onlineNames,
  computerNames,
  loading: 'ლექსიკონი იტვირთება…',
  loadFailed: 'ლექსიკონი ვერ ჩაიტვირთა.',
  retry: 'ხელახლა ცდა',
  score: 'ქულა',
  bag: (count: number) => `ტომარაში დარჩა ${count} ასო`,
  board: 'დაფა',
  rack: 'თქვენი ასოები',
  handOver: 'ასოები დამალულია, სანამ მოთამაშე არ დაიწყებს.',
  reveal: 'აჩვენე ჩემი ასოები',
  play: 'სვლა',
  recall: 'დაბრუნება',
  shuffle: 'არევა',
  exchange: 'გაცვლა',
  pass: 'გამოტოვება',
  resign: 'დანებება',
  resignNote: 'თამაში დასრულდება და მეტოქე გაიმარჯვებს.',
  newGame: 'ახალი თამაში',
  cancel: 'გაუქმება',
  confirmPass: 'ნამდვილად გამოტოვებთ სვლას?',
  newGameNote: 'მიმდინარე თამაში წაიშლება.',
  rematch: 'კიდევ ერთი თამაში',
  rematchOffered: 'მეტოქეს კიდევ ერთი თამაში სურს.',
  playComputer: 'ითამაშეთ კომპიუტერთან',
  playTogether: 'ორი მოთამაშე ერთ მოწყობილობაზე',
  level: 'სირთულე',
  levels: { easy: 'მარტივი', medium: 'საშუალო', hard: 'რთული' },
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
  draw: 'ფრე',
  finalNote: 'დარჩენილი ასოების ქულები გამოკლებულია.',
  credits: 'ლექსიკონის წყაროები',
  creditsNote: 'თამაშის სიტყვები შერჩეულია ამ წყაროებიდან და შეცვლილია:',
  licences: 'ლიცენზიების სრული ტექსტი',
  close: 'დახურვა',
  home: 'მთავარი',
  playFriend: 'მოიწვიეთ მეგობარი',
  ranked: 'რანგული თამაში',
  rankedNote: 'შემთხვევითი მეტოქე თქვენი რეიტინგით',
  friendlyNote: 'მეგობართან და კომპიუტერთან თამაში რეიტინგს არ ცვლის.',
  signInWhy: 'სათამაშოდ შედით თქვენი ანგარიშით.',
  signInToJoin: 'თქვენ თამაშში მოგიწვიეს. სათამაშოდ შედით თქვენი ანგარიშით.',
  openInBrowser: 'Google-ით შესვლა აქ არ მუშაობს. გახსენით ეს გვერდი Chrome-ში ან Safari-ში.',
  signInWith: { google: 'Google-ით შესვლა', apple: 'Apple-ით შესვლა' },
  signInFailed: 'შესვლა ვერ მოხერხდა. სცადეთ თავიდან.',
  signOut: 'გასვლა',
  deleteAccount: 'ანგარიშის წაშლა',
  confirmDelete: 'წავშალოთ ანგარიში?',
  deleteNote: 'წაიშლება თქვენი რეიტინგი და ყველა თამაში. დაწყებულ რანგულ თამაშებში წააგებთ. აღდგენა შეუძლებელია.',
  privacy: 'კონფიდენციალურობა',
  chooseName: 'აირჩიეთ სახელი',
  chooseNameNote: 'ამ სახელს სხვა მოთამაშეები დაინახავენ.',
  next: 'გაგრძელება',
  yourRating: 'თქვენი რეიტინგი',
  record: (wins: number, losses: number, draws: number) => `მოგება ${wins}, წაგება ${losses}, ფრე ${draws}`,
  findOpponent: 'მოძებნეთ მეტოქე',
  seekingNow: 'ვეძებთ მეტოქეს… არ დახუროთ ეს გვერდი.',
  seekingLater: 'ვეძებთ მეტოქეს. შეგიძლიათ გვერდი დახუროთ: თამაში თქვენს სიაში გამოჩნდება.',
  stopSeeking: 'ძებნის შეწყვეტა',
  newOpponent: 'ახალი მეტოქე',
  ratingChange: (before: number, change: number) =>
    `რეიტინგი: ${before + change} (${change < 0 ? '−' : '+'}${Math.abs(change)})`,
  leaders: 'საუკეთესო მოთამაშეები',
  place: 'ადგილი',
  name: 'სახელი',
  rating: 'რეიტინგი',
  howTo: 'როგორ ვითამაშოთ',
  rules: [
    'შეადგინეთ სიტყვები თქვენი 7 ასოთი. პირველი სიტყვა დაფის ცენტრს უნდა ფარავდეს.',
    'ყოველი შემდეგი სიტყვა დაფაზე მყოფ ასოს უნდა ეხებოდეს და იკითხებოდეს მარცხნიდან მარჯვნივ ან ზემოდან ქვემოთ.',
    'თუ თქვენი ასოები მეზობელ ასოებს ეხება, იქ გამოსული ყველა სიტყვაც სიაში უნდა იყოს.',
    'ერთ თამაშში ყოველი სიტყვა მხოლოდ ერთხელ შეიძლება გამოვიდეს, ვინც არ უნდა შეადგინოს.',
    'ითვლება მხოლოდ არსებითი სახელები და სხვა სახელები საწყის ფორმაში, საკუთარი სახელების გარდა.',
    'ყოველ ასოს აქვს ქულა. ცარიელი ასო ნებისმიერ ასოს ცვლის, მაგრამ 0 ქულა აქვს.',
    'ერთ სვლაში შვიდივე ასოს გამოყენება 50 ქულას გმატებთ.',
    'თამაში მთავრდება, როცა ერთ-ერთს ასოები გაუთავდება, ან ზედიზედ 6 სვლა უქულოდ ჩაივლის.',
  ],
  squares: 'ფერადი უჯრები',
  squareRules: {
    d: 'ასოს ქულა ორმაგდება',
    t: 'ასოს ქულა სამმაგდება',
    D: 'მთელი სიტყვის ქულა ორმაგდება; ასეთია ვარსკვლავიანი უჯრაც',
    T: 'მთელი სიტყვის ქულა სამმაგდება',
  },
  squaresNote: 'უჯრა მოქმედებს მხოლოდ იმ სვლაში, როცა მას ასოთი დაფარავთ.',
  withFriend: 'მეგობართან',
  friends: 'მეგობრები',
  friendRequests: 'გთხოვენ მეგობრობას',
  requestCount: (count: number) => `${count} მოთხოვნა`,
  noFriends: 'ჯერ არავინ გყავთ. დაამატეთ სახელით, ან თამაშის დროს.',
  friendAsked: 'მოთხოვნა გაგზავნილია',
  nowFriends: 'თქვენ მეგობრები ხართ',
  befriend: 'მეგობრებში დამატება',
  addFriendByName: 'დაამატეთ მოთამაშის სახელით',
  add: 'დამატება',
  accept: 'თანხმობა',
  decline: 'უარი',
  challenge: 'თამაში',
  remove: 'წაშლა',
  removeFriendNamed: (name: string) => `წავშალოთ მეგობრებიდან: ${name}?`,
  say: 'ჩატი',
  sayTitle: 'რას ეტყვით?',
  messages: {
    hello: ['👋', 'გამარჯობა!'],
    luck: ['🍀', 'წარმატებები!'],
    nice: ['👏', 'კარგი სვლაა!'],
    wow: ['😮', 'ვაა!'],
    thanks: ['🙏', 'მადლობა!'],
    oops: ['😅', 'უი!'],
    thinking: ['🤔', 'ვფიქრობ…'],
    gg: ['🤝', 'კარგი თამაში იყო!'],
  } satisfies Record<Message, readonly [string, string]>,
  soundOn: 'ხმა ჩართულია',
  soundOff: 'ხმა გამორთულია',
  profile: 'პროფილი',
  profileOf: (name: string) => `პროფილი: ${name}`,
  playsSince: (date: string) => `თამაშობს ${date}-დან`,
  changePicture: 'სურათის შეცვლა',
  noPicture: 'სახელის პირველი ასო',
  pictures: {
    fox: 'მელა', bear: 'დათვი', wolf: 'მგელი', lion: 'ლომი', tiger: 'ვეფხვი', eagle: 'არწივი',
    owl: 'ბუ', cat: 'კატა', dog: 'ძაღლი', panda: 'პანდა', frog: 'ბაყაყი', turtle: 'კუ',
    butterfly: 'პეპელა', unicorn: 'მარტორქა', dragon: 'დრაკონი', octopus: 'რვაფეხა',
    grapes: 'ყურძენი', wine: 'ღვინო', khinkali: 'ხინკალი', mountain: 'მთა',
    sun: 'მზე', moon: 'მთვარე', star: 'ვარსკვლავი', crown: 'გვირგვინი',
  } satisfies Record<Picture, string>,
  acceptFriend: 'მეგობრობაზე თანხმობა',
  challengeFriend: 'გამოწვევა თამაშში',
  versus: 'თქვენ ერთმანეთთან',
  versusNote: (draws: number) => `თქვენი მოგება : წაგება${draws ? `, ფრე ${draws}` : ''}`,
  statistics: 'სტატისტიკა',
  statisticsNote: 'ითვლება მეგობართან და რანგული თამაშები, კომპიუტერთან – არა.',
  gamesPlayed: 'თამაშები',
  gamesWon: 'მოგებული',
  streak: 'მოგება ზედიზედ',
  bestStreak: 'რეკორდი ზედიზედ',
  bestScore: 'მეტი ქულა თამაშში',
  bestMove: 'საუკეთესო სვლა',
  withComputer: 'კომპიუტერთან',
  placeOf: (place: number) => `მე-${place} ადგილი`,
  noPlace: 'ადგილი ჯერ არ გაქვთ',
  yourName: 'თქვენი სახელი',
  turnLimit: 'დრო ერთ სვლაზე',
  turnLimitOf: (seconds: number | null) =>
    seconds === null ? 'უვადოდ' : seconds >= 86_400 ? '1 დღე' : `${seconds / 60} წუთი`,
  timeLeft: 'დარჩენილი დრო',
  clockStarts: 'დრო მე-3 სვლიდან აითვლება.',
  recentGames: 'თქვენი თამაშები',
  connecting: 'მიმდინარეობს დაკავშირება…',
  inviteTitle: 'მოიწვიეთ მეტოქე',
  inviteHelp: 'გაუგზავნეთ ეს ბმული მეგობარს. ვინც პირველი გახსნის, ის იქნება თქვენი მეტოქე.',
  inviteLink: 'მოსაწვევი ბმული',
  copy: 'ბმულის კოპირება',
  copied: 'დაკოპირდა',
  share: 'გაზიარება',
  waitingToJoin: 'ველოდებით მეტოქეს…',
  yourTurnTitle: 'თქვენი სვლაა',
  gameWith: (opponent: string | null) => opponent ?? 'მეტოქე',
  gameState: {
    waiting: 'მეტოქეს ელოდება',
    'your-turn': 'თქვენი სვლაა',
    'their-turn': 'მეტოქის სვლაა',
    finished: 'დასრულდა',
  },
  notifyOff: 'შეტყობინებების ჩართვა',
  notifyOn: 'შეტყობინებები ჩართულია',
  notifyOnIphone:
    'შეტყობინებებისთვის დაამატეთ თამაში მთავარ ეკრანზე: Safari-ში გაზიარება → Add to Home Screen, შემდეგ გახსენით იქიდან.',
  notifyRefused: 'შეტყობინებები ვერ ჩაირთო. ნება დართეთ ბრაუზერის პარამეტრებში.',
  report: 'სიტყვის შესახებ მოგვწერეთ',
  word: 'სიტყვა',
  reportKind: 'რა არის არასწორი?',
  reportKinds: { missing: 'სიაში აკლია', wrong: 'სიაში ზედმეტია' },
  reportGeorgian: 'ჩაწერეთ ერთი ქართული სიტყვა, 2-დან 15 ასომდე.',
  reportListed: 'ეს სიტყვა სიაში უკვე არის.',
  reportNotListed: 'ეს სიტყვა სიაში არ არის.',
  reportThanks: 'გმადლობთ! სიტყვას შევამოწმებთ.',
  send: 'გაგზავნა',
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
      return error.known.length > 0
        ? `${error.known.join(', ')} სწორია, მაგრამ სიაში არ არის: ${error.words.join(', ')}`
        : `სიაში არ არის: ${error.words.join(', ')}`
    case 'used-words':
      return `ამ თამაშში უკვე გამოყენებულია: ${error.words.join(', ')}`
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
  switch (entry.type) {
    case 'play':
      return entry.words.join(', ')
    case 'exchange':
      return `${entry.count} ასოს გაცვლა`
    case 'pass':
      return 'პასი'
    case 'resign':
      return 'დანებება'
    case 'timeout':
      return 'დროის ამოწურვა'
  }
}

export function describeOnlineError(code: ErrorCode | 'offline'): string {
  switch (code) {
    case 'not-found':
      return 'ასეთი თამაში ვერ მოიძებნა.'
    case 'game-full':
      return 'ამ თამაშში უკვე ორი მოთამაშეა.'
    case 'too-many-games':
      return 'ძალიან ბევრი თამაში გაქვთ დაწყებული. სცადეთ მოგვიანებით.'
    case 'account-needed':
      return 'ამისთვის საჭიროა შესვლა.'
    case 'name-needed':
      return 'ჯერ აირჩიეთ სახელი.'
    case 'name-taken':
      return 'ეს სახელი დაკავებულია. აირჩიეთ სხვა.'
    case 'no-such-player':
      return 'ასეთი მოთამაშე ვერ მოიძებნა.'
    case 'too-many-reports':
      return 'დღეს უკვე ბევრი სიტყვა გამოგვიგზავნეთ. სცადეთ ხვალ.'
    case 'illegal-move':
      return 'სერვერმა ეს სვლა არ მიიღო.'
    default:
      return 'კავშირი ვერ დამყარდა. სცადეთ თავიდან.'
  }
}
