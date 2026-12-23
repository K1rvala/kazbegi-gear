import type { SupabaseClient } from '@supabase/supabase-js'
import type { ErrorCode, GameRequest, OnlineGame, TurnLimit } from './protocol.ts'

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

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
const getClient = () =>
  (client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL!, KEY!)))

let signingIn: Promise<void> | undefined
/** Gives this browser an anonymous account, once; it is what makes a seat in a game theirs. */
function signIn() {
  signingIn ??= (async () => {
    const { auth } = await getClient()
    const { data } = await auth.getSession()
    if (data.session) return
    const { error } = await auth.signInAnonymously()
    if (error) throw new OnlineError('offline')
  })().catch((error: unknown) => {
    signingIn = undefined
    throw error
  })
  return signingIn
}

async function send(request: GameRequest): Promise<OnlineGame> {
  await signIn()
  const { functions } = await getClient()
  const { data, error } = await functions.invoke<OnlineGame>('game', { body: request })
  if (data) return data
  const response = (error as { context?: unknown } | null)?.context
  const body: unknown = response instanceof Response ? await response.json().catch(() => null) : null
  throw new OnlineError((body as { error?: ErrorCode } | null)?.error ?? 'offline')
}

async function request(body: GameRequest): Promise<OnlineGame> {
  try {
    return await send(body)
  } catch (error) {
    if (!(error instanceof OnlineError) || error.code !== 'signed-out') throw error
    // The saved account no longer exists; start again with a new one.
    const { auth } = await getClient()
    await auth.signOut({ scope: 'local' })
    signingIn = undefined
    return send(body)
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

/** This player's latest games, without signing in anyone new. */
export async function recentGames(): Promise<{ id: string; updatedAt: Date }[]> {
  const db = await getClient()
  const { data: auth } = await db.auth.getSession()
  if (!auth.session) return []
  const { data } = await db
    .from('games')
    .select('id, updated_at')
    .order('updated_at', { ascending: false })
    .limit(5)
  return (data ?? []).map((row) => ({
    id: row.id as string,
    updatedAt: new Date(row.updated_at as string),
  }))
}
