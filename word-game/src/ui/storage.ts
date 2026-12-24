import type { Level } from '../game/bot.ts'
import type { Session } from '../game/session.ts'

const KEY = 'word-game/session/1'
const NAMED = 'word-game/named'
const MUTED = 'word-game/muted'
const LEVEL = 'word-game/level'

/** A game on this device. With `computer` set, that is player 2, at this level. */
export interface LocalSession extends Session {
  computer?: Level
}

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage may be blocked or full. The game still works, but a reload loses this.
  }
}

/** The saved game, or null if there is none or it cannot be read. */
export function loadSession(): LocalSession | null {
  try {
    const saved = JSON.parse(read(KEY) ?? 'null') as LocalSession | null
    if (saved?.game?.board?.length === 15 && saved.game.players?.length === 2 && Array.isArray(saved.log)) {
      return saved
    }
  } catch {
    // Unreadable: as good as none.
  }
  return null
}

export const saveSession = (session: LocalSession) => write(KEY, JSON.stringify(session))

/** Id of the account that is known to have a name. */
export const loadNamed = () => read(NAMED)
export const saveNamed = (id: string | null) => write(NAMED, id ?? '')

export const loadMuted = () => read(MUTED) === 'yes'
export const saveMuted = (muted: boolean) => write(MUTED, muted ? 'yes' : 'no')

export const loadLevel = () => read(LEVEL) as Level | null
export const saveLevel = (level: Level) => write(LEVEL, level)
