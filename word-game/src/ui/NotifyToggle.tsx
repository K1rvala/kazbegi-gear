import { useEffect, useState } from 'react'
import { canNotify, needsHomeScreen, notificationsOn, turnOffNotifications, turnOnNotifications } from '../online/notifications.ts'
import { Icon } from './Icon.tsx'
import { text } from './text.ts'

/** Turns notifications about the player's games on or off, in browsers that have them. */
export function NotifyToggle() {
  const [state, setState] = useState<'unknown' | 'off' | 'on' | 'refused'>('unknown')

  useEffect(() => {
    if (!canNotify()) return
    let active = true
    notificationsOn().then(
      (on) => active && setState(on ? 'on' : 'off'),
      () => active && setState('off'),
    )
    return () => {
      active = false
    }
  }, [])

  if (state === 'unknown') return needsHomeScreen() ? <p className="small">{text.notifyOnIphone}</p> : null
  if (state === 'refused') return <p role="alert">{text.notifyRefused}</p>
  return (
    <button
      className="button chip wide-chip"
      aria-pressed={state === 'on'}
      onClick={() => {
        if (state === 'on') turnOffNotifications().then(() => setState('off'), () => {})
        else turnOnNotifications().then((on) => setState(on ? 'on' : 'refused'), () => setState('refused'))
      }}
    >
      <Icon>{state === 'on' ? '🔔' : '🔕'}</Icon> {state === 'on' ? text.notifyOn : text.notifyOff}
    </button>
  )
}
