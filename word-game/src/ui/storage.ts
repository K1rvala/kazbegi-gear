import type { CanFormWord } from '../game/deal.ts'
import { newSession, type Session } from '../game/session.ts'

const KEY = 'word-game/session/1'

/** The saved game, or a new one if there is none or it cannot be read. */
export function loadSession(canFormWord: CanFormWord): Session {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null
    if (saved?.game?.board?.length === 15 && saved.game.players?.length === 2 && Array.isArray(saved.log)) {
      return saved
    }
  } catch {
    // Unreadable or blocked storage: start afresh.
  }
  return newSession(canFormWord)
}

export function saveSession(session: Session) {
  try {
    localStorage.setItem(KEY, JSON.stringify(session))
  } catch {
    // Storage may be blocked or full. The game still works, but a reload loses it.
  }
}
