import { saveTarget } from './client.ts'
import type { PushTarget } from './protocol.ts'

const PUBLIC_KEY = import.meta.env.VITE_PUSH_PUBLIC_KEY

/** On an iPhone this is only so once the game is on the home screen. */
export const canNotify = () =>
  Boolean(PUBLIC_KEY) && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** An iPhone or iPad where the game is open in the browser, not from the home screen. */
export const needsHomeScreen = () =>
  Boolean(PUBLIC_KEY) &&
  !('PushManager' in window) &&
  (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))

const register = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
const send = (subscription: PushSubscription) => saveTarget(subscription.toJSON() as PushTarget)

/** Whether this browser gets notifications. Also tells the server, as the account may be new. */
export async function notificationsOn(): Promise<boolean> {
  if (Notification.permission !== 'granted') return false
  const subscription = await (await register()).pushManager.getSubscription()
  if (!subscription) return false
  await send(subscription)
  return true
}

/** Asks the player and subscribes. Returns false if they, or their browser, say no. */
export async function turnOnNotifications(): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false
  await register()
  const { pushManager } = await navigator.serviceWorker.ready
  await send(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY! }))
  return true
}

/** The push service then refuses the next message, and the server forgets this browser. */
export async function turnOffNotifications() {
  const subscription = await (await register()).pushManager.getSubscription()
  await subscription?.unsubscribe()
}

/** Answers the questions of public/sw.js, which cannot see what this page shows. */
export function answerServiceWorker() {
  if (!canNotify()) return
  navigator.serviceWorker.addEventListener('message', ({ data, ports }) => {
    const { shows, open } = data as { shows?: string; open?: string }
    if (shows) ports[0]?.postMessage(location.hash === `#game=${shows}`)
    if (open) location.hash = `game=${open}`
  })
  navigator.serviceWorker.startMessages()
}
