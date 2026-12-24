import { useEffect, useRef, useState } from 'react'
import type { PlayerIndex } from '../game/game.ts'
import type { SessionView } from '../game/session.ts'
import { play } from './sounds.ts'
import { TileFace } from './TileFace.tsx'

const LETTERS = [...'გამარჯვებაგილოცავთ']
const LENGTH_MS = 5000

/**
 * Sounds for what happens in a game while it is on the screen, and tiles raining down on
 * the winner. `me` is null if both players sit here, so that somebody here always wins.
 */
export function Celebration({ view, me }: { view: SessionView; me: PlayerIndex | null }) {
  const [party, setParty] = useState(false)
  const moves = view.log.length
  const seen = useRef(moves)

  useEffect(() => {
    // Only news counts, not a game that was opened again.
    const news = moves > seen.current
    seen.current = moves
    if (!news) return
    if (view.status === 'playing') {
      if (view.log.at(-1)!.player !== me) play('move')
      return
    }
    const won = view.winner !== null && (me === null || view.winner === me)
    play(won ? 'win' : 'lose')
    setParty(won)
    // The view is a new object each time, but only a move changes what is read here.
  }, [moves, me])

  useEffect(() => {
    if (!party) return
    const timer = setTimeout(() => setParty(false), LENGTH_MS)
    return () => clearTimeout(timer)
  }, [party])

  if (!party) return null
  return (
    <div className="party" aria-hidden data-testid="party">
      {LETTERS.map((letter, i) => (
        <span
          key={i}
          className="tile"
          style={{
            // Scattered, but the same each time.
            left: `${(i * 37 + 5) % 96}%`,
            animationDelay: `${((i * 13) % 10) / 8}s`,
            rotate: `${((i * 47) % 60) - 30}deg`,
          }}
        >
          <TileFace letter={letter} blank={false} />
        </span>
      ))}
    </div>
  )
}
