import { newGame, type GameState, type PlayerIndex } from '../game/game.ts'

export interface LogEntry {
  player: PlayerIndex
  type: 'play' | 'exchange' | 'pass'
  words: string[]
  score: number
  /** Tiles played or exchanged. */
  count: number
  squares: { row: number; col: number }[]
}

/** A game on this device, with what the engine does not keep. */
export interface Session {
  game: GameState
  log: LogEntry[]
}

const KEY = 'word-game/session/1'

export const newSession = (): Session => ({ game: newGame(), log: [] })

/** The saved game, or a new one if there is none or it cannot be read. */
export function loadSession(): Session {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null
    if (saved?.game?.board?.length === 15 && saved.game.players?.length === 2 && Array.isArray(saved.log)) {
      return saved
    }
  } catch {
    // Unreadable or blocked storage: start afresh.
  }
  return newSession()
}

export function saveSession(session: Session) {
  try {
    localStorage.setItem(KEY, JSON.stringify(session))
  } catch {
    // Storage may be blocked or full. The game still works, but a reload loses it.
  }
}
