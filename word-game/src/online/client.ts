import type { SupabaseClient } from '@supabase/supabase-js'
import { saveNamed } from '../ui/storage.ts'
import type { Picture } from './pictures.ts'
import type {
  Answer,
  ErrorCode,
  GameRequest,
  Message,
  OnlineGame,
  OtherRequest,
  PushTarget,
  RankedLimit,
  ReportKind,
  TurnLimit,
} from './protocol.ts'

export const URL = import.meta.env.VITE_SUPABASE_URL
export const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** Whether this build knows a Supabase project to play through. */
export const onlineEnabled = Boolean(URL && KEY)

export class OnlineError extends Error {
  readonly code: ErrorCode | 'offline'
  constructor(code: ErrorCode | 'offline') {
    super(code)
    this.code = code
  }
}

let client: Promise<SupabaseClient> | undefined
/** Loaded on demand, so the game on one device does not download it. */
export const getClient = () =>
  (client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL!, KEY!, { auth: { flowType: 'pkce' } })))

/** Tells the screens that the player has signed out, or needs a name. */
export const accountChanged = new EventTarget()

export async function leaveAccount() {
  const { auth } = await getClient()
  await auth.signOut({ scope: 'local' })
  accountChanged.dispatchEvent(new Event('change'))
}

async function send<R extends GameRequest | OtherRequest>(request: R): Promise<Answer<R>> {
  const { functions } = await getClient()
  const { data, error } = await functions.invoke<Answer<R>>('game', { body: request })
  if (data) return data
  const response = (error as { context?: unknown } | null)?.context
  const body: unknown = response instanceof Response ? await response.json().catch(() => null) : null
  throw new OnlineError((body as { error?: ErrorCode } | null)?.error ?? 'offline')
}

export async function request<R extends GameRequest | OtherRequest>(body: R): Promise<Answer<R>> {
  try {
    return await send(body)
  } catch (error) {
    const code = error instanceof OnlineError ? error.code : null
    // The account no longer exists, for example because it was deleted on another device.
    if (code === 'signed-out' || code === 'account-needed') await leaveAccount()
    if (code === 'name-needed') {
      saveNamed(null)
      accountChanged.dispatchEvent(new Event('change'))
    }
    throw error
  }
}

export const createGame = (turnSeconds: TurnLimit) => request({ action: 'create', turnSeconds })
export const fetchGame = (id: string) => request({ action: 'get', id })
export const sendMove = (game: OnlineGame, move: Extract<GameRequest, { action: 'move' }>['move']) =>
  request({ action: 'move', id: game.id, version: game.version, move })

/** Takes the free seat, or returns the game if this player already has one. */
export const joinGame = (id: string) =>
  request({ action: 'join', id }).catch((error: unknown) => {
    // Someone changed the game at that moment. Look again: the seat may still be free.
    if (error instanceof OnlineError && error.code === 'stale') return request({ action: 'join', id })
    throw error
  })

/** Opens the next game with the same opponent. */
export const askRematch = (id: string) =>
  request({ action: 'rematch', id }).catch((error: unknown) => {
    // The opponent asked at the same moment; now there is a game to open.
    if (error instanceof OnlineError && error.code === 'stale') return request({ action: 'rematch', id })
    throw error
  })

export const say = (id: string, message: Message) => request({ action: 'say', id, message })
export const loadFriends = () => request({ action: 'friends' })
export const addFriend = (name: string) => request({ action: 'add-friend', name })
export const removeFriend = (name: string) => request({ action: 'remove-friend', name })
export const loadProfile = (name: string) => request({ action: 'profile', name })
export const setPicture = (picture: Picture | null) => request({ action: 'set-picture', picture })
export const challenge = (name: string, turnSeconds: TurnLimit) =>
  request({ action: 'challenge', name, turnSeconds })

export const reportWord = (word: string, kind: ReportKind) => request({ action: 'report', word, kind })
export const saveTarget = (target: PushTarget) => request({ action: 'notify', target })

/** Calls `onChange` when the game may have changed. Returns a function that stops it. */
export function watchGame(id: string, onChange: () => void): () => void {
  let stopped = false
  let stop = () => {}
  void getClient().then((db) => {
    if (stopped) return
    const channel = db
      .channel(`game-${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` },
        onChange,
      )
      // Changes only start to arrive some time after the channel is SUBSCRIBED: up to
      // seconds on an idle server. This message says that they do, on every connection,
      // so look for any that were missed before it.
      .on('system', {}, ({ extension, status }: { extension?: string; status?: string }) => {
        if (extension === 'postgres_changes' && status === 'ok') onChange()
      })
      .subscribe()
    stop = () => void db.removeChannel(channel)
  })
  return () => {
    stopped = true
    stop()
  }
}

export interface GameSummary {
  id: string
  updatedAt: Date
  opponent: string | null
  picture: Picture | null
  state: 'waiting' | 'your-turn' | 'their-turn' | 'finished'
}

/** This player's latest games. */
export async function recentGames(): Promise<GameSummary[]> {
  const db = await getClient()
  const { data: auth } = await db.auth.getSession()
  if (!auth.session) return []
  const { data } = await db
    .from('games')
    .select('id, updated_at, player_one, player_two, names, pictures, turn, finished')
    .order('updated_at', { ascending: false })
    .limit(10)
  return (data ?? []).map((row) => {
    const seat = row.player_one === auth.session!.user.id ? 0 : 1
    return {
      id: row.id as string,
      updatedAt: new Date(row.updated_at as string),
      opponent: (row.names as OnlineGame['names'])[seat === 0 ? 1 : 0],
      picture: (row.pictures as OnlineGame['pictures'])[seat === 0 ? 1 : 0],
      state: row.finished
        ? 'finished'
        : row.player_two === null
          ? 'waiting'
          : row.turn === seat
            ? 'your-turn'
            : 'their-turn',
    }
  })
}
