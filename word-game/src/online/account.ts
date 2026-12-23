import { getClient, KEY, request, URL } from './client.ts'
import type { RankedLimit } from './protocol.ts'

export const PROVIDERS = ['google', 'apple'] as const
export type Provider = (typeof PROVIDERS)[number]

export interface Account {
  signedIn: boolean
  /** Ways to sign in that are set up in Supabase. */
  providers: Provider[]
}

/** Remembers, while the player is away at Google or Apple, which of them it was. */
const CHOSEN = 'word-game/provider'

/** Why signing in failed just now, if it did. */
let problem: string | null = null

/**
 * Reads what Google or Apple sent the player back with. Must run before anything else
 * looks at the address, which belongs to the screens again afterwards.
 */
export function takeSignInAnswer() {
  const answer = new URLSearchParams(location.search)
  const code = answer.get('code')
  if (!code && !answer.has('error')) return
  problem = code ? null : (answer.get('error_code') ?? answer.get('error'))
  // The Supabase client looks for the code itself.
  const search = code ? `?code=${encodeURIComponent(code)}` : ''
  history.replaceState(null, '', `${location.pathname}${search}#ranked`)
}

export async function loadAccount(): Promise<Account> {
  const [db, settings] = await Promise.all([
    getClient(),
    fetch(`${URL}/auth/v1/settings`, { headers: { apikey: KEY! } }).then(
      (response) => response.json() as Promise<{ external?: Record<string, boolean> }>,
    ),
  ])
  const { data } = await db.auth.getSession()
  return {
    signedIn: Boolean(data.session && !data.session.user.is_anonymous),
    providers: PROVIDERS.filter((provider) => settings.external?.[provider]),
  }
}

/** Leaves for Google or Apple. A guest keeps their games by becoming the new account. */
export async function signInWith(provider: Provider) {
  const { auth } = await getClient()
  sessionStorage.setItem(CHOSEN, provider)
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
    const provider = PROVIDERS.find((p) => p === sessionStorage.getItem(CHOSEN))
    const { auth } = await getClient()
    // The guest's session would make this another try to become the account.
    await auth.signOut({ scope: 'local' })
    if (provider) await signInWith(provider)
    return 'ok'
  }
  // Changing one's mind is no failure.
  return reason && reason !== 'access_denied' ? 'failed' : 'ok'
}

export const loadStanding = () => request({ action: 'standing' })
export const chooseName = (name: string) => request({ action: 'set-name', name })
export const seek = (turnSeconds: RankedLimit) => request({ action: 'seek', turnSeconds })
export const stopSeeking = () => request({ action: 'stop-seeking' })

export async function signOut() {
  const { auth } = await getClient()
  await auth.signOut({ scope: 'local' })
}

export async function deleteAccount() {
  await request({ action: 'delete-account' })
  await signOut()
}
