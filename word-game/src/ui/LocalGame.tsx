import { useEffect, useState } from 'react'
import type { Bot, Level } from '../game/bot.ts'
import type { CanFormWord } from '../game/deal.ts'
import type { Move } from '../game/game.ts'
import { newSession, playTurn, viewFor } from '../game/session.ts'
import { onlineEnabled } from '../online/client.ts'
import { Celebration } from './Celebration.tsx'
import { Confirm } from './Confirm.tsx'
import { Credits } from './Credits.tsx'
import { Dialog } from './Dialog.tsx'
import { Home } from './Home.tsx'
import { HowTo } from './HowTo.tsx'
import { Notice } from './Notice.tsx'
import { Opponents } from './Opponents.tsx'
import { loadSession, saveSession, type LocalSession } from './storage.ts'
import { Table } from './Table.tsx'
import { text } from './text.ts'

/** The computer answers at once, so it waits a little for the player to follow. */
const THINKING_MS = 900

interface Props {
  isPlayable: (word: string) => boolean
  canFormWord: CanFormWord
  bot: Bot
}

/** Two players sharing this device, or one against the computer. */
export function LocalGame({ isPlayable, canFormWord, bot }: Props) {
  const [session, setSession] = useState(loadSession)
  const [gameNumber, setGameNumber] = useState(0)
  const [asking, setAsking] = useState<'resign' | 'new-game' | null>(null)
  useEffect(() => {
    if (session) saveSession(session)
  }, [session])

  const computersTurn =
    session?.computer !== undefined && session.game.turn === 1 && session.game.status === 'playing'
  useEffect(() => {
    if (!computersTurn) return
    const timer = setTimeout(() => {
      const move = bot(viewFor(session, 1), session.computer!)
      const result = playTurn(session, 1, move, isPlayable)
      // Every move the computer finds is legal, but never leave the player waiting.
      const next = result.ok ? result : playTurn(session, 1, { type: 'pass' }, isPlayable)
      if (next.ok) setSession({ ...session, ...next.session })
    }, THINKING_MS)
    return () => clearTimeout(timer)
  }, [computersTurn, session, bot, isPlayable])

  const start = (computer?: Level) => {
    const next: LocalSession = newSession(canFormWord)
    setSession(computer ? { ...next, computer } : next)
    setGameNumber(gameNumber + 1)
    setAsking(null)
  }

  if (!session) {
    return (
      <Notice>
        <Opponents onStart={start} />
        {onlineEnabled && <Home />}
        <div className="extras">
          <HowTo />
          <Credits />
        </div>
      </Notice>
    )
  }

  const { computer, game, log } = session
  const player = computer ? 0 : game.turn
  const names = computer ? text.computerNames : text.localNames
  const move = (next: Move) => {
    const result = playTurn(session, player, next, isPlayable)
    if (result.ok) setSession({ ...session, ...result.session })
  }

  return (
    <>
      <Celebration key={gameNumber} view={viewFor(session, player)} me={computer ? 0 : null} />
      <Table
        // A new key each turn drops the last player's selection and hides the rack.
        key={`${gameNumber}-${log.length}`}
        view={viewFor(session, player)}
        names={names}
        shared={!computer}
        isPlayable={isPlayable}
        onMove={move}
        onResign={() => setAsking('resign')}
        onNewGame={() => setAsking('new-game')}
        onRematch={() => start(computer)}
      />
      {asking === 'resign' && game.status === 'playing' && (
        <Confirm
          // Names the player, who may not be the one that has just moved.
          title={names.confirmResign(player)}
          note={text.resignNote}
          action={text.resign}
          onConfirm={() => move({ type: 'resign' })}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === 'new-game' && (
        <Dialog title={text.newGame} onClose={() => setAsking(null)}>
          {game.status === 'playing' && <p>{text.newGameNote}</p>}
          <Opponents onStart={start} />
          <button className="button wide" onClick={() => setAsking(null)}>
            {text.cancel}
          </button>
        </Dialog>
      )}
    </>
  )
}
