import { useEffect, useState } from 'react'
import { newSession, playTurn, viewFor } from '../game/session.ts'
import { loadSession, saveSession } from './storage.ts'
import { Table } from './Table.tsx'
import { text } from './text.ts'

/** Two players sharing this device. */
export function LocalGame({ isPlayable }: { isPlayable: (word: string) => boolean }) {
  const [session, setSession] = useState(loadSession)
  const [gameNumber, setGameNumber] = useState(0)
  useEffect(() => saveSession(session), [session])

  return (
    <Table
      // A new key each turn drops the last player's selection and hides the rack.
      key={`${gameNumber}-${session.log.length}`}
      view={viewFor(session, session.game.turn)}
      names={text.localNames}
      shared
      isPlayable={isPlayable}
      onMove={(move) => {
        const result = playTurn(session, session.game.turn, move, isPlayable)
        if (result.ok) setSession(result.session)
      }}
      onNewGame={() => {
        setSession(newSession())
        setGameNumber(gameNumber + 1)
      }}
    />
  )
}
