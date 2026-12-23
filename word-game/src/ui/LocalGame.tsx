import { useEffect, useState } from 'react'
import type { CanFormWord } from '../game/deal.ts'
import type { Move } from '../game/game.ts'
import { newSession, playTurn, viewFor } from '../game/session.ts'
import { Confirm } from './Confirm.tsx'
import { loadSession, saveSession } from './storage.ts'
import { Table } from './Table.tsx'
import { text } from './text.ts'

interface Props {
  isPlayable: (word: string) => boolean
  canFormWord: CanFormWord
}

/** Two players sharing this device. */
export function LocalGame({ isPlayable, canFormWord }: Props) {
  const [session, setSession] = useState(() => loadSession(canFormWord))
  const [gameNumber, setGameNumber] = useState(0)
  const [resigning, setResigning] = useState(false)
  useEffect(() => saveSession(session), [session])

  const { turn } = session.game
  const move = (next: Move) => {
    const result = playTurn(session, turn, next, isPlayable)
    if (result.ok) setSession(result.session)
  }

  return (
    <>
      <Table
        // A new key each turn drops the last player's selection and hides the rack.
        key={`${gameNumber}-${session.log.length}`}
        view={viewFor(session, turn)}
        names={text.localNames}
        shared
        isPlayable={isPlayable}
        onMove={move}
        onResign={() => setResigning(true)}
        onNewGame={() => {
          setSession(newSession(canFormWord))
          setGameNumber(gameNumber + 1)
        }}
      />
      {resigning && (
        <Confirm
          // Names the player, who may not be the one that has just moved.
          title={text.localNames.confirmResign(turn)}
          note={text.resignNote}
          action={text.resign}
          onConfirm={() => move({ type: 'resign' })}
          onClose={() => setResigning(false)}
        />
      )}
    </>
  )
}
