/** Set together with captcha protection in Supabase; without it there is no check. */
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string
      appearance: 'interaction-only'
      callback: (token: string) => void
      'error-callback': () => void
    },
  ): string
  remove(id: string): void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

let script: Promise<void> | undefined
const load = () =>
  (script ??= new Promise<void>((resolve, reject) => {
    const element = document.createElement('script')
    element.src = SCRIPT
    element.onload = () => resolve()
    element.onerror = () => {
      element.remove()
      script = undefined
      reject(new Error('Turnstile did not load'))
    }
    document.head.append(element)
  }))

/**
 * Asks Cloudflare Turnstile whether a person is here. Most people see nothing; some must
 * click a box, shown over the page. Returns a token for signing in, if the check is on.
 */
export async function passBotCheck(): Promise<string | undefined> {
  if (!SITE_KEY) return undefined
  await load()
  const place = document.createElement('div')
  place.className = 'bot-check'
  document.body.append(place)
  let id: string | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      id = window.turnstile!.render(place, {
        sitekey: SITE_KEY,
        appearance: 'interaction-only',
        callback: resolve,
        'error-callback': () => reject(new Error('Turnstile failed')),
      })
    })
  } finally {
    if (id !== undefined) window.turnstile!.remove(id)
    place.remove()
  }
}
