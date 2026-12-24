import { accountChanged, getClient, KEY, leaveAccount, request, URL } from './client.ts'
import type { RankedLimit } from './protocol.ts'
import { loadNamed, saveNamed } from '../ui/storage.ts'

export const PROVIDERS = ['google', 'apple'] as const
export type Provider = (typeof PROVIDERS)[number]

/** Kept while the player is away at Google or Apple: which of them, and where to go after. */
const AWAY = 'word-game/away'
interface Away {
  provider: Provider
  hash: string
}
const loadAway = () => JSON.parse(sessionStorage.getItem(AWAY) ?? 'null') as Away | null

/** Why signing in failed just now, if it did. */
let problem: string | null = null

/**
 * Reads what Google or Apple sent the player back with, and returns to the screen, such as
 * an invitation, that they came from. Must run before anything else looks at the address.
 */
export function takeSignInAnswer() {
  const answer = new URLSearchParams(location.search)
  const code = answer.get('code')
  if (!code && !answer.has('error')) return
  problem = code ? null : (answer.get('error_code') ?? answer.get('error'))
  // The Supabase client looks for the code itself.
  const search = code ? `?code=${encodeURIComponent(code)}` : ''
  history.replaceState(null, '', `${location.pathname}${search}${loadAway()?.hash ?? ''}`)
}

/** Ways to sign in that are set up in Supabase. */
export async function loadProviders(): Promise<Provider[]> {
  const response = await fetch(`${URL}/auth/v1/settings`, { headers: { apikey: KEY! } })
  const { external } = (await response.json()) as { external?: Record<string, boolean> }
  return PROVIDERS.filter((provider) => external?.[provider])
}

/** Asks the server only once per player and browser, so that later the game opens at once. */
export async function whoIsHere(): Promise<'signed-out' | 'unnamed' | 'ready'> {
  const { auth } = await getClient()
  const { data } = await auth.getSession()
  const user = data.session?.user
  if (!user || user.is_anonymous) return 'signed-out'
  if (loadNamed() === user.id) return 'ready'
  const { profile } = await loadStanding()
  if (!profile) return 'unnamed'
  saveNamed(user.id)
  return 'ready'
}

/** Leaves for Google or Apple. A guest from before keeps their games by becoming the account. */
export async function signInWith(provider: Provider) {
  const { auth } = await getClient()
  const hash = loadAway()?.hash || location.hash
  sessionStorage.setItem(AWAY, JSON.stringify({ provider, hash } satisfies Away))
  const options = { redirectTo: location.origin + location.pathname }
  const { data } = await auth.getSession()
  if (data.session?.user.is_anonymous) {
    const { error } = await auth.linkIdentity({ provider, options })
    if (!error) return
  }
  const { error } = await auth.signInWithOAuth({ provider, options })
  if (error) throw error
}

/**
 * Whether the last try to sign in failed. If only because the player has an account
 * already, which a guest cannot become, this signs in to that one instead.
 */
export async function finishSignIn(): Promise<'ok' | 'failed'> {
  const reason = problem
  problem = null
  if (reason === 'identity_already_exists') {
    const { auth } = await getClient()
    // The guest's session would make this another try to become the account.
    await auth.signOut({ scope: 'local' })
    const away = loadAway()
    if (away) await signInWith(away.provider)
    return 'ok'
  }
  sessionStorage.removeItem(AWAY)
  // Changing one's mind is no failure.
  return reason && reason !== 'access_denied' ? 'failed' : 'ok'
}

export const loadStanding = () => request({ action: 'standing' })
export const seek = (turnSeconds: RankedLimit) => request({ action: 'seek', turnSeconds })
export const stopSeeking = () => request({ action: 'stop-seeking' })

export async function chooseName(name: string) {
  await request({ action: 'set-name', name })
  const { data } = await (await getClient()).auth.getSession()
  if (data.session) saveNamed(data.session.user.id)
}

export const signOut = () => leaveAccount()

export async function deleteAccount() {
  await request({ action: 'delete-account' })
  await leaveAccount()
}

/** Calls `onChange` when the player is no longer signed in, or needs a name. */
export function onAccountChange(onChange: () => void) {
  accountChanged.addEventListener('change', onChange)
  return () => accountChanged.removeEventListener('change', onChange)
}
