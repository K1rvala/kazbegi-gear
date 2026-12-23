import { useEffect, useState } from 'react'
import { text } from './text.ts'

/** Below this many seconds the clock stands out. */
const URGENT = 30

/** Time for the current turn. Without `endsAt` (see Date.now) it stands still. */
export function Clock({ turnSeconds, endsAt }: { turnSeconds: number; endsAt: number | null }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (endsAt === null) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [endsAt])

  // `now` can be older than the turn, so never show more than a whole turn.
  const left =
    endsAt === null
      ? turnSeconds
      : Math.min(turnSeconds, Math.max(0, Math.ceil((endsAt - now) / 1000)))
  return (
    <span role="timer" aria-label={text.timeLeft} className={left <= URGENT ? 'clock urgent' : 'clock'}>
      {formatTime(left)}
    </span>
  )
}

function formatTime(seconds: number) {
  const two = (n: number) => String(n).padStart(2, '0')
  const minutes = Math.floor(seconds / 60)
  const rest = two(seconds % 60)
  return minutes < 60 ? `${minutes}:${rest}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${rest}`
}
