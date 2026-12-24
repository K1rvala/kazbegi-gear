import { beforeEach, describe, expect, it } from 'vitest'
import { wordFinder, type CanFormWord } from '../src/game/deal.ts'
import { newGame, type GameState } from '../src/game/game.ts'
import type { Friend, OnlineGame, PlayerProfile, PushMessage, Standing } from '../src/online/protocol.ts'
import { handle, type Context, type Store, type StoredGame } from '../src/server/handler.ts'
import { lay, seeded } from './game/helpers.ts'

type Said = OnlineGame['said'][0]
const ID = '00000000-0000-4000-8000-000000000001'
const games = new Map<string, StoredGame>()
let beforeSave = () => {}
let time = 0
let canFormWord: CanFormWord
let limited = false
let ids: string[] = []
let told: [player: string, message: PushMessage][] = []
let saved: unknown[] = []
let hasAccount = true
let names: Record<string, string> = {}
let standing: Standing
let friends: Friend[] = []
let match: Awaited<ReturnType<Store['seek']>>
let dealt: Parameters<Store['seek']>[3]

const store: Store = {
  async create(game) {
    if (limited) return null
    if (!games.has(game.id)) games.set(game.id, { ...game, version: 0 })
    return game.id
  },
  load: async (id) => structuredClone(games.get(id) ?? null),
  async save(game) {
    beforeSave()
    if (games.get(game.id)?.version !== game.version) return false
    games.set(game.id, { ...game, version: game.version + 1 })
    return true
  },
  async report(...report) {
    if (limited) return false
    saved.push(report)
    return true
  },
  async addTarget(...target) {
    saved.push(target)
  },
  nameOf: async (player) => names[player] ?? null,
  standing: async () => standing,
  async setName(player, name) {
    if (limited) return false
    saved.push([player, name])
    return true
  },
  async seek(_player, _seconds, _id, session) {
    dealt = session
    return match
  },
  async stopSeeking(player) {
    saved.push(['stop', player])
  },
  async say(id, seat, message) {
    const old = games.get(id)!
    const said = [old.said?.[0] ?? null, old.said?.[1] ?? null] as [Said, Said]
    said[seat] = { message, at: time }
    games.set(id, { ...old, said })
  },
  friends: async () => friends,
  addFriend: async (player, name) => {
    const friend = Object.keys(names).find((id) => names[id] === name)
    if (!friend) return null
    saved.push(['add', player, friend])
    return { player: friend, news: !limited }
  },
  profile: async (viewer, name) => (name === 'ბექა' ? ({ name, friendship: viewer === 'beka' ? 'me' : 'none' } as PlayerProfile) : null),
  setPicture: async (player, picture) => void saved.push(['picture', player, picture]),
  removeFriend: async (player, name) => void saved.push(['remove', player, name]),
  friendId: async (_player, name) => (friends.some((f) => f.name === name && f.state === 'friend') ? 'beka' : null),
  openRanked: async () => [ID],
  async deleteAccount(player) {
    saved.push(['delete', player])
  },
}
const context: Context = { store, isPlayable: (word) => word === 'კაცი',
  canFormWord: (rack) => canFormWord(rack),
  random: seeded(1), now: () => time,
  newId: () => ids.shift() ?? ID,
  notify: (...message) => told.push(message),
  get hasAccount() { return hasAccount } }
const ask = (player: string, input: unknown) => handle(input, player, context)
const game = async (player: string, input: unknown) => {
  const { status, body } = await ask(player, input)
  if (status !== 200) throw new Error(JSON.stringify(body))
  return body as OnlineGame
}
const refusal = async (player: string, input: unknown) => {
  const { status, body } = await ask(player, input)
  return [status, (body as { error: string }).error]
}
const move = (version: number, m: unknown) => ({ action: 'move', id: ID, version, move: m })
const PASS = { type: 'pass' }

beforeEach(async () => {
  time = 1_000_000
  canFormWord = () => true
  beforeSave = () => {}
  limited = false
  hasAccount = true
  names = { ana: 'ანა', beka: 'ბექა', gio: 'გიო' }
  standing = { profile: null, leaders: [], seeking: null, requests: 0 }
  friends = []
  match = {}
  ids = []
  saved = []
  games.clear()
  await game('ana', { action: 'create' })
  await game('beka', { action: 'join', id: ID })
  const stored = games.get(ID)!
  const state: GameState = {
    ...newGame(seeded(1)),
    players: [
      { rack: [...'კაციბბ_'], score: 0 },
      { rack: [...'ჟჰჯძჭღყ'], score: 0 },
    ],
  }
  games.set(ID, { ...stored, session: { game: state, log: [] } })
  told = []
})

describe('seats', () => {
  it('gives the creator the first seat and the next player the second', async () => {
    expect((await game('ana', { action: 'get', id: ID })).view.player).toBe(0)
    expect(await game('beka', { action: 'get', id: ID })).toMatchObject({ full: true, view: { player: 1 } })
  })

  it('lets a player join again without changing anything', async () => {
    expect(await game('ana', { action: 'join', id: ID })).toMatchObject({ version: 1, view: { player: 0 } })
    expect(await game('beka', { action: 'join', id: ID })).toMatchObject({ version: 1, view: { player: 1 } })
  })

  it.each(['join', 'get'])('refuses a third player who tries to %s', async (action) => {
    expect(await refusal('gio', { action, id: ID })).toEqual([403, 'game-full'])
  })

  it('refuses a third player’s move', async () => {
    expect(await refusal('gio', move(1, PASS))).toEqual([403, 'game-full'])
  })

  it.each([{ action: 'get', id: ID }, move(0, PASS)])('hides a waiting game from strangers: $action', async (input) => {
    games.clear()
    await game('ana', { action: 'create' })
    expect(await refusal('gio', input)).toEqual([404, 'not-found'])
    expect(games.get(ID)!.playerTwo).toBeNull()
  })

  it('gives the seat to only one of two players joining together', async () => {
    games.clear()
    await game('ana', { action: 'create' })
    beforeSave = () => {
      beforeSave = () => {}
      games.set(ID, { ...games.get(ID)!, playerTwo: 'gio', version: 1 })
    }
    expect(await refusal('beka', { action: 'join', id: ID })).toEqual([409, 'stale'])
    expect(games.get(ID)!.playerTwo).toBe('gio')
  })
})

describe('starting racks', () => {
  it('let both players form a word', async () => {
    canFormWord = wordFinder(['დო'])
    games.clear()
    await game('ana', { action: 'create' })
    for (const { rack } of games.get(ID)!.session.game.players) expect(canFormWord(rack)).toBe(true)
  })
})

describe('secrets', () => {
  it('never sends the opponent’s letters or the bag', async () => {
    const { view } = await game('ana', { action: 'get', id: ID })
    expect(view.rack).toEqual([...'კაციბბ_'])
    expect(JSON.stringify(view)).not.toMatch(/[ჟჰჯძჭღყ]/)
    expect(Object.keys(view).sort()).toEqual(
      ['bagCount', 'board', 'log', 'player', 'rack', 'scores', 'status', 'turn', 'winner'],
    )
  })
})

describe('moves', () => {
  const play = { type: 'play', placements: lay('კაცი', 7, 7) }

  it('applies a legal move', async () => {
    const after = await game('ana', move(1, play))
    expect(after).toMatchObject({ version: 2, view: { scores: [18, 0], turn: 1 } })
    expect(games.get(ID)!.version).toBe(2)
  })

  it.each([
    ['out of turn', 'beka', PASS],
    ['with a word not on the list', 'ana', { type: 'play', placements: lay('აც', 7, 7) }],
    ['with letters the player does not have', 'ana', { type: 'play', placements: lay('კუ', 7, 7) }],
  ])('refuses a move %s', async (_name, player, m) => {
    expect(await refusal(player, move(1, m))).toEqual([422, 'illegal-move'])
    expect(games.get(ID)!.version).toBe(1)
  })

  it('refuses a word that either player has formed before', async () => {
    const stored = games.get(ID)!
    const log = [{ player: 1 as const, type: 'play' as const, words: ['კაცი'], score: 18, count: 4, squares: [] }]
    games.set(ID, { ...stored, session: { ...stored.session, log } })
    expect(await refusal('ana', move(1, play))).toEqual([422, 'illegal-move'])
  })

  it('refuses a move made on an older version', async () => {
    await game('ana', move(1, PASS))
    expect(await refusal('beka', move(1, PASS))).toEqual([409, 'stale'])
  })

  it('refuses a move when another is saved at the same moment', async () => {
    beforeSave = () => games.set(ID, { ...games.get(ID)!, version: 9 })
    expect(await refusal('ana', move(1, PASS))).toEqual([409, 'stale'])
  })
})

describe('resigning', () => {
  const RESIGN = { type: 'resign' }

  it('loses the game, even in the opponent’s turn', async () => {
    const { view } = await game('beka', move(1, RESIGN))
    expect(view).toMatchObject({ status: 'finished', winner: 0, scores: [0, 0] })
    expect(view.log.at(-1)).toMatchObject({ player: 1, type: 'resign' })
  })

  it('counts although the opponent has just moved', async () => {
    await game('ana', move(1, PASS))
    expect((await game('ana', move(1, RESIGN))).view).toMatchObject({ status: 'finished', winner: 1 })
  })

  it('does nothing once the game is over', async () => {
    await game('beka', move(1, RESIGN))
    expect(await refusal('ana', move(1, RESIGN))).toEqual([409, 'stale'])
    expect(await refusal('ana', move(2, RESIGN))).toEqual([422, 'illegal-move'])
    expect(games.get(ID)!.session.game.winner).toBe(0)
  })
})

describe('time limit', () => {
  const LIMIT = 180_000
  /** A game past the untimed turns, with ana to move and her clock just started. */
  const timed = async () => {
    games.clear()
    await game('ana', { action: 'create', turnSeconds: 180 })
    await game('beka', { action: 'join', id: ID })
    await game('ana', move(1, PASS))
    return game('beka', move(2, PASS))
  }
  const look = (player: string) => game(player, { action: 'get', id: ID })

  it('starts after each player’s first turn', async () => {
    games.clear()
    await game('ana', { action: 'create', turnSeconds: 180 })
    const idle = { clock: { turnSeconds: 180, remainingMs: null } }
    expect(await game('beka', { action: 'join', id: ID })).toMatchObject(idle)
    time += 10 * LIMIT
    expect(await game('ana', move(1, PASS))).toMatchObject(idle)
    time += 10 * LIMIT
    expect(await game('beka', move(2, PASS))).toMatchObject({ clock: { remainingMs: LIMIT } })
  })

  it('tells both players the time left, and starts again each turn', async () => {
    await timed()
    time += 60_000
    expect((await look('ana')).clock?.remainingMs).toBe(LIMIT - 60_000)
    expect((await look('beka')).clock?.remainingMs).toBe(LIMIT - 60_000)
    expect((await game('ana', move(3, PASS))).clock?.remainingMs).toBe(LIMIT)
  })

  it.each(['ana', 'beka'])('ends the game when %s looks after the time is up', async (player) => {
    await timed()
    time += LIMIT + 2001
    const { version, clock, view } = await look(player)
    expect(view).toMatchObject({ status: 'finished', winner: 1 })
    expect(view.log.at(-1)).toMatchObject({ player: 0, type: 'timeout' })
    expect(clock?.remainingMs).toBeNull()
    expect(version).toBe(4)
    expect((await look(player)).version).toBe(4)
  })

  it('allows a move that arrives a moment late', async () => {
    await timed()
    time += LIMIT + 2000
    expect((await look('beka')).clock?.remainingMs).toBe(0)
    expect((await game('ana', move(3, PASS))).view.status).toBe('playing')
  })

  it.each([PASS, { type: 'resign' }])('refuses to $type after that', async (m) => {
    await timed()
    time += LIMIT + 2001
    expect(await refusal('ana', move(3, m))).toEqual([409, 'stale'])
    expect(games.get(ID)!.session.log.at(-1)!.type).toBe('timeout')
  })

  it('keeps a move saved just before the timeout', async () => {
    await timed()
    time += LIMIT + 2001
    beforeSave = () => {
      beforeSave = () => {}
      const stored = games.get(ID)!
      games.set(ID, { ...stored, version: 4, session: { ...stored.session, clock: { turnSeconds: 180, deadline: time + LIMIT } } })
    }
    expect(await look('beka')).toMatchObject({ version: 4, view: { status: 'playing' } })
  })

  it('stops the clock when the game ends', async () => {
    await timed()
    expect((await game('ana', move(3, { type: 'resign' }))).clock?.remainingMs).toBeNull()
    time += 10 * LIMIT
    expect((await look('ana')).view.log.at(-1)!.type).toBe('resign')
  })

  it('never runs in a game without a limit', async () => {
    await game('ana', move(1, PASS))
    expect((await game('beka', move(2, PASS))).clock).toBeNull()
    time += 1000 * 86_400_000
    expect((await look('ana')).view.status).toBe('playing')
  })

  it.each([0, 5, -180, '180', {}])('refuses a limit of %j', async (turnSeconds) => {
    expect(await refusal('ana', { action: 'create', turnSeconds })).toEqual([400, 'bad-request'])
  })
})

describe('names', () => {
  it('come from the accounts and stay during the game', async () => {
    games.clear()
    expect((await game('ana', { action: 'create' })).names).toEqual(['ანა', null])
    expect((await game('beka', { action: 'join', id: ID })).names).toEqual(['ანა', 'ბექა'])
    expect((await game('ana', move(1, PASS))).names).toEqual(['ანა', 'ბექა'])
  })

  it('are needed to create or join a game', async () => {
    names = {}
    expect(await refusal('ana', { action: 'create' })).toEqual([403, 'name-needed'])
    games.set(ID, { ...games.get(ID)!, playerTwo: null })
    expect(await refusal('beka', { action: 'join', id: ID })).toEqual([403, 'name-needed'])
  })

  it('are cleaned and cut short', async () => {
    await ask('ana', { action: 'set-name', name: ' ან\u202Eა\n  ბ ' })
    await ask('ana', { action: 'set-name', name: 'ა'.repeat(50) })
    expect(saved).toEqual([['ana', 'ანა ბ'], ['ana', 'ა'.repeat(20)]])
  })
})

describe('rematch', () => {
  const NEXT = ID.replace(/1$/, '2')
  const OTHER = ID.replace(/1$/, '3')
  const REMATCH = { action: 'rematch', id: ID }
  const finish = async () => {
    games.clear()
    await game('ana', { action: 'create', turnSeconds: 180 })
    await game('beka', { action: 'join', id: ID })
    await game('ana', move(1, { type: 'resign' }))
    told = []
    ids = [NEXT, OTHER]
  }

  it('starts a new game with the seats changed and the same time limit', async () => {
    await finish()
    expect(await game('ana', REMATCH)).toMatchObject({
      id: NEXT, version: 0, full: true, names: ['ბექა', 'ანა'],
      clock: { turnSeconds: 180, remainingMs: null },
      view: { player: 1, status: 'playing', scores: [0, 0], log: [] },
    })
    expect(games.get(NEXT)).toMatchObject({ playerOne: 'beka', playerTwo: 'ana' })
    expect(told).toEqual([['beka', { game: NEXT, event: 'rematch' }]])
  })

  it('leads the other player to the same game', async () => {
    await finish()
    await game('ana', REMATCH)
    expect((await game('beka', { action: 'get', id: ID })).next).toBe(NEXT)
    expect(await game('beka', REMATCH)).toMatchObject({ id: NEXT, view: { player: 0 } })
    expect(games.size).toBe(2)
  })

  it('makes only one game when both ask at the same moment', async () => {
    await finish()
    beforeSave = () => {
      beforeSave = () => {}
      const old = games.get(ID)!
      games.set(ID, { ...old, version: old.version + 1, session: { ...old.session, next: OTHER } })
    }
    expect(await refusal('ana', REMATCH)).toEqual([409, 'stale'])
    expect((await game('ana', REMATCH)).id).toBe(OTHER)
  })

  it('can be asked for again after failing halfway', async () => {
    await finish()
    limited = true
    expect(await refusal('ana', REMATCH)).toEqual([429, 'too-many-games'])
    limited = false
    expect((await game('ana', REMATCH)).id).toBe(NEXT)
  })

  it('is only for the players of a finished game', async () => {
    expect(await refusal('ana', REMATCH)).toEqual([409, 'stale'])
    await finish()
    expect(await refusal('gio', REMATCH)).toEqual([403, 'game-full'])
  })
})

describe('ranked games', () => {
  const SEEK = { action: 'seek', turnSeconds: 180 }
  /** Turns the game at hand into a ranked one, with a minute left. */
  const rank = () => {
    const game = games.get(ID)!
    const session = { ...game.session, ratings: [1200, 1300] as const, clock: { turnSeconds: 180, deadline: time + 60_000 } }
    games.set(ID, { ...game, session })
  }

  it.each([
    { action: 'standing' }, { action: 'set-name', name: 'ანა' }, SEEK, { action: 'stop-seeking' },
    { action: 'create' }, { action: 'join', id: ID }, { action: 'get', id: ID }, move(1, PASS),
    { action: 'rematch', id: ID }, { action: 'say', id: ID, message: 'nice' }, { action: 'friends' }, { action: 'profile', name: 'ბექა' }, { action: 'set-picture', picture: 'fox' },
    { action: 'add-friend', name: 'ბექა' }, { action: 'challenge', name: 'ბექა' }, { action: 'report', word: 'კაცი', kind: 'wrong' }, { action: 'delete-account' },
  ])('and all others are not for guests: $action', async (input) => {
    hasAccount = false
    expect(await refusal('ana', input)).toEqual([403, 'account-needed'])
  })

  it('need a name first', async () => {
    names = {}
    expect(await refusal('ana', SEEK)).toEqual([403, 'name-needed'])
    limited = true
    expect(await refusal('ana', { action: 'set-name', name: 'ბექა' })).toEqual([409, 'name-taken'])
    expect(await refusal('ana', { action: 'set-name', name: ' ' })).toEqual([400, 'bad-request'])
  })

  it('wait for an opponent, then tell the one who waited longer', async () => {
    ids = [ID, ID, ID]
    expect((await ask('ana', SEEK)).body).toEqual({ game: null })
    match = { game: ID, opponent: 'beka' }
    expect((await ask('ana', SEEK)).body).toEqual({ game: ID })
    expect(told).toEqual([['beka', { game: ID, event: 'matched' }]])
    match = { game: ID }
    await ask('beka', SEEK)
    expect(told).toHaveLength(1)
    expect(dealt.clock).toEqual({ turnSeconds: 180, deadline: time + 180_000 })
  })

  it('are limited in number, and in the choice of time', async () => {
    match = null
    expect(await refusal('ana', SEEK)).toEqual([429, 'too-many-games'])
    expect(await refusal('ana', { action: 'seek', turnSeconds: null })).toEqual([400, 'bad-request'])
  })

  it('time every turn from the first and show both ratings', async () => {
    rank()
    expect(await game('ana', move(1, PASS))).toMatchObject({
      ranked: { ratings: [1200, 1300], changes: null }, clock: { remainingMs: 180_000 },
    })
  })

  it('show how the ratings changed at the end', async () => {
    rank()
    const save = store.save
    store.save = async (g) => {
      const done = await save(g)
      games.set(ID, { ...games.get(ID)!, ratingChanges: [-15, 15] })
      return done
    }
    expect((await game('ana', move(1, { type: 'resign' }))).ranked?.changes).toEqual([-15, 15])
    store.save = save
  })

  it('have no rematch: the server picks the opponents', async () => {
    rank()
    await game('ana', move(1, { type: 'resign' }))
    expect(await refusal('beka', { action: 'rematch', id: ID })).toEqual([409, 'stale'])
  })

  it('are given up when a player deletes the account', async () => {
    rank()
    expect((await ask('ana', { action: 'delete-account' })).body).toEqual({ done: true })
    expect(games.get(ID)!.session.game).toMatchObject({ status: 'finished', winner: 1 })
    expect(saved).toEqual([['stop', 'ana'], ['delete', 'ana']])
  })

  it('keep the account if the last move cannot be saved', async () => {
    rank()
    beforeSave = () => games.set(ID, { ...games.get(ID)!, version: 9 })
    expect(await refusal('ana', { action: 'delete-account' })).toEqual([409, 'stale'])
    expect(saved).toEqual([['stop', 'ana']])
  })
})

describe('notifications', () => {
  it('tell the creator that someone joined', async () => {
    games.clear()
    await game('ana', { action: 'create' })
    await game('beka', { action: 'join', id: ID })
    expect(told).toEqual([['ana', { game: ID, event: 'joined' }]])
  })

  it('tell the opponent about a turn and the end', async () => {
    await game('ana', move(1, PASS))
    await game('beka', move(2, { type: 'resign' }))
    expect(told).toEqual([
      ['beka', { game: ID, event: 'turn' }],
      ['ana', { game: ID, event: 'over' }],
    ])
  })

  it('are not sent for refused moves', async () => {
    await refusal('beka', move(1, PASS))
    beforeSave = () => games.set(ID, { ...games.get(ID)!, version: 9 })
    await refusal('ana', move(1, PASS))
    expect(told).toEqual([])
  })

  const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])('can go to %s', async (endpoint) => {
    expect(await ask('ana', { action: 'notify', target: { endpoint, keys } })).toEqual({ status: 200, body: { done: true } })
    expect(saved).toEqual([['ana', { endpoint, keys }]])
  })

  it.each([
    ['another host', { endpoint: 'https://example.com/', keys }],
    ['a host that only looks right', { endpoint: 'https://fcm.googleapis.com.example.com/', keys }],
    ['a user name that looks like a host', { endpoint: 'https://fcm.googleapis.com@example.com/', keys }],
    ['another port', { endpoint: 'https://fcm.googleapis.com:8080/', keys }],
    ['an unsafe connection', { endpoint: 'http://fcm.googleapis.com/', keys }],
    ['no address', { keys }],
    ['no keys', { endpoint: 'https://fcm.googleapis.com/' }],
    ['a short key', { endpoint: 'https://fcm.googleapis.com/', keys: { ...keys, auth: 'a' } }],
  ])('refuse %s', async (_name, target) => {
    expect(await refusal('ana', { action: 'notify', target })).toEqual([400, 'bad-request'])
  })
})

describe('messages', () => {
  const nice = { action: 'say', id: ID, message: 'nice' }
  it('are shown to both players, also when it is not one’s turn', async () => {
    const said = [null, { message: 'nice', at: time }]
    expect((await game('beka', nice)).said).toEqual(said)
    expect(await game('ana', { action: 'get', id: ID })).toMatchObject({ said, version: 1 })
  })

  it('go away once the other player has moved', async () => {
    await game('beka', nice)
    expect((await game('ana', move(1, PASS))).said).toEqual([null, null])
  })

  it('stay after the last move', async () => {
    await game('beka', nice)
    expect((await game('ana', move(1, { type: 'resign' }))).said[1]).toMatchObject({ message: 'nice' })
  })

  it('are only the ones on offer, and only for the players', async () => {
    expect(await refusal('ana', { ...nice, message: 'something rude' })).toEqual([400, 'bad-request'])
    expect(await refusal('gio', nice)).toEqual([403, 'game-full'])
  })
})

describe('friends', () => {
  it('are asked, and told only when that is news', async () => {
    const add = { action: 'add-friend', name: 'ბექა' }
    expect((await ask('ana', add)).body).toEqual({ friends: [] })
    limited = true
    await ask('ana', add)
    expect(told).toEqual([['beka', { event: 'friend' }]])
    expect(await refusal('ana', { ...add, name: 'არავინ' })).toEqual([404, 'no-such-player'])
  })

  it('can be challenged, and find themselves in the game', async () => {
    friends = [{ name: 'ბექა', picture: null, rating: 1200, state: 'friend' }]
    ids = [ID.replace(/1$/, '5')]
    const id = ids[0]!
    expect(await game('ana', { action: 'challenge', name: 'ბექა', turnSeconds: 600 })).toMatchObject({
      id, full: true, names: ['ანა', 'ბექა'], ranked: null, clock: { turnSeconds: 600, remainingMs: null },
    })
    expect((await game('beka', { action: 'get', id })).view.player).toBe(1)
    expect(told).toEqual([['beka', { game: id, event: 'challenge' }]])
  })

  it('must have accepted before that', async () => {
    friends = [{ name: 'ბექა', picture: null, rating: 1200, state: 'asked' }]
    expect(await refusal('ana', { action: 'challenge', name: 'ბექა' })).toEqual([404, 'no-such-player'])
  })
})

describe('profiles', () => {
  it('can be looked at by anyone who plays', async () => {
    expect((await ask('ana', { action: 'profile', name: 'ბექა' })).body).toMatchObject({ friendship: 'none' })
    expect(await refusal('ana', { action: 'profile', name: 'არავინ' })).toEqual([404, 'no-such-player'])
  })

  it('take only the pictures on offer', async () => {
    for (const picture of ['fox', null]) await ask('ana', { action: 'set-picture', picture })
    expect(saved).toEqual([['picture', 'ana', 'fox'], ['picture', 'ana', null]])
    for (const picture of ['https://example.com/x.png', 'constructor', undefined, 7]) {
      expect(await refusal('ana', { action: 'set-picture', picture })).toEqual([400, 'bad-request'])
    }
  })
})

describe('reports', () => {
  it('are saved with the player', async () => {
    await ask('ana', { action: 'report', word: 'კაცი', kind: 'wrong' })
    expect(saved).toEqual([['ana', 'კაცი', 'wrong']])
  })

  it('are limited', async () => {
    limited = true
    expect(await refusal('ana', { action: 'report', word: 'კაცი', kind: 'wrong' })).toEqual([429, 'too-many-reports'])
  })

  it.each([
    ['one letter', { word: 'კ', kind: 'missing' }],
    ['more than fits the board', { word: 'კ'.repeat(16), kind: 'missing' }],
    ['other letters', { word: 'word', kind: 'missing' }],
    ['another kind', { word: 'კაცი', kind: 'rude' }],
  ])('refuse %s', async (_name, report) => {
    expect(await refusal('ana', { action: 'report', ...report })).toEqual([400, 'bad-request'])
  })
})

describe('malformed requests', () => {
  const tile = { row: 7, col: 7, letter: 'კ', blank: false }
  it.each([
    ['nothing', null],
    ['text', 'create'],
    ['an unknown action', { action: 'delete', id: ID }],
    ['a bad id', { action: 'get', id: "1' or '1'='1" }],
    ['no version', { action: 'move', id: ID, move: PASS }],
    ['an unknown move', move(1, { type: 'win' })],
    ['a claim that time is up', move(1, { type: 'timeout' })],
    ['too many tiles', move(1, { type: 'play', placements: Array(8).fill(tile) })],
    ['a text row', move(1, { type: 'play', placements: [{ ...tile, row: '7' }] })],
    ['a missing blank flag', move(1, { type: 'play', placements: [{ ...tile, blank: undefined }] })],
    ['a letter that is not text', move(1, { type: 'play', placements: [{ ...tile, letter: ['კ'] }] })],
    ['tiles that are not text', move(1, { type: 'exchange', tiles: [1] })],
    ['tiles that are not a list', move(1, { type: 'exchange', tiles: 'კა' })],
  ])('refuses %s', async (_name, input) => {
    expect(await refusal('ana', input)).toEqual([400, 'bad-request'])
  })

  it('says when a game does not exist', async () => {
    const id = ID.replace(/1$/, '2')
    expect(await refusal('ana', { action: 'get', id })).toEqual([404, 'not-found'])
  })
})
