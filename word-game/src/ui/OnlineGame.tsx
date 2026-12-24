import { useCallback, useEffect, useState } from 'react'
import type { Move, PlayerIndex } from '../game/game.ts'
import { askRematch, fetchGame, joinGame, say, OnlineError, sendMove, watchGame } from '../online/client.ts'
import { GRACE_MS, type Message, type OnlineGame as Answer } from '../online/protocol.ts'
import { Celebration } from './Celebration.tsx'
import { Confirm } from './Confirm.tsx'
import { Befriend } from './Friends.tsx'
import { Home } from './Home.tsx'
import { Invite } from './Invite.tsx'
import { Say, useFresh } from './Messages.tsx'
import { Notice } from './Notice.tsx'
import { NotifyToggle } from './NotifyToggle.tsx'
import { ProfileDialog } from './Profile.tsx'
import { Table } from './Table.tsx'
import { describeOnlineError, text } from './text.ts'

/** How often to look for the opponent's move, in case live updates do not get through. */
const POLL_MS = 20_000

/** The server's answer, with the end of the turn by this device's clock. */
type Game = Answer & { endsAt: number | null }

const codeOf = (error: unknown) => (error instanceof OnlineError ? error.code : 'offline')

interface Props {
  id: string
  isPlayable: (word: string) => boolean
}

function ratingNote({ ratings, changes }: NonNullable<Answer['ranked']>, player: PlayerIndex) {
  const change = changes?.[player]
  return change === undefined ? null : text.ratingChange(ratings[player], change)
}

/** One seat in the game. */
export function OnlineGame({ id, isPlayable }: Props) {
  const [game, setGame] = useState<Game | null>(null)
  const [error, setError] = useState<OnlineError['code'] | null>(null)
  const [sending, setSending] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const [resigning, setResigning] = useState(false)
  const [looking, setLooking] = useState(false)

  // Answers can arrive out of order; never go back to an older version.
  const show = useCallback((answer: Answer) => {
    const left = answer.clock?.remainingMs ?? null
    const next = { ...answer, endsAt: left === null ? null : Date.now() + left }
    setGame((now) => (now && now.version > next.version ? now : next))
    setError(null)
  }, [])

  // When the time is up the server ends the game, but only once someone asks.
  const endsAt = game?.endsAt ?? null
  useEffect(() => {
    if (endsAt === null) return
    const wait = Math.max(0, endsAt - Date.now()) + GRACE_MS + 500
    const timer = setTimeout(() => fetchGame(id).then(show, (e: unknown) => setError(codeOf(e))), wait)
    return () => clearTimeout(timer)
  }, [id, endsAt, show])

  useEffect(() => {
    let active = true
    let stop = () => {}
    joinGame(id).then(
      (joined) => {
        if (!active) return
        show(joined)
        const refresh = () => {
          fetchGame(id).then(
            (next) => active && show(next),
            (e: unknown) => active && setError(codeOf(e)),
          )
        }
        const refreshIfVisible = () => {
          if (document.visibilityState === 'visible') refresh()
        }
        const unwatch = watchGame(id, refresh)
        const timer = setInterval(refreshIfVisible, POLL_MS)
        document.addEventListener('visibilitychange', refreshIfVisible)
        stop = () => {
          unwatch()
          clearInterval(timer)
          document.removeEventListener('visibilitychange', refreshIfVisible)
        }
      },
      (e: unknown) => active && setError(codeOf(e)),
    )
    return () => {
      active = false
      stop()
    }
  }, [id, attempt, show])

  const fresh = useFresh(game?.said, game?.view.player ?? 0)

  // For a player who has the game open behind other tabs.
  const yourTurn = game?.full && game.view.status === 'playing' && game.view.turn === game.view.player
  useEffect(() => {
    if (!yourTurn) return
    document.title = `● ${text.yourTurnTitle}`
    return () => {
      document.title = text.title
    }
  }, [yourTurn])

  if (!game) {
    return (
      <Notice>
        <p role="status">{error ? describeOnlineError(error) : text.connecting}</p>
        {error === 'offline' || error === 'failed' ? (
          <button
            className="button primary"
            onClick={() => {
              setError(null)
              setAttempt(attempt + 1)
            }}
          >
            {text.retry}
          </button>
        ) : (
          error && <Home />
        )}
      </Notice>
    )
  }

  if (!game.full) {
    return (
      <Invite turnSeconds={game.clock?.turnSeconds ?? null}>
        <NotifyToggle />
      </Invite>
    )
  }

  const move = async (next: Move) => {
    setSending(true)
    try {
      show(await sendMove(game, next))
    } catch (e) {
      const code = codeOf(e)
      // The move may have been saved even if the answer got lost, so look.
      if (code === 'stale' || code === 'offline') await fetchGame(id).then(show, () => setError(code))
      else setError(code)
    } finally {
      setSending(false)
    }
  }

  const rematch = async () => {
    setSending(true)
    try {
      location.hash = `game=${(await askRematch(id)).id}`
    } catch (e) {
      setError(codeOf(e))
      setSending(false)
    }
  }

  const { player } = game.view
  const opponent = game.names[player === 0 ? 1 : 0]
  const names = text.onlineNames(player, opponent)
  const speak = (message: Message) => {
    say(id, message).then(show, (e: unknown) => setError(codeOf(e)))
  }
  return (
    <>
      <Celebration view={game.view} me={player} />
      <Table
        key={game.view.log.length}
        view={game.view}
        names={names}
        clock={game.clock && { turnSeconds: game.clock.turnSeconds, endsAt }}
        pictures={game.pictures}
        {...(opponent && { onProfile: () => setLooking(true) })}
        chat={<Say onSay={speak} />}
        speech={game.said.map((s, i) => s && { message: s.message, fresh: fresh[i as PlayerIndex] })}
        isPlayable={isPlayable}
        busy={sending}
        problem={error && describeOnlineError(error)}
        onMove={(next) => void move(next)}
        onResign={() => setResigning(true)}
        {...(game.ranked
          ? {
              ratings: game.ranked.ratings,
              resultNote: ratingNote(game.ranked, player),
              rematchLabel: text.newOpponent,
              onRematch: () => (location.hash = 'ranked'),
            }
          : { onRematch: () => void rematch(), rematchOffered: game.next !== null })}
      >
        {opponent && <Befriend name={opponent} />}
        <NotifyToggle />
      </Table>
      {looking && opponent && <ProfileDialog name={opponent} onClose={() => setLooking(false)} />}
      {/* Not inside the table, which starts afresh when the opponent moves. */}
      {resigning && game.view.status === 'playing' && (
        <Confirm
          title={names.confirmResign(player)}
          note={text.resignNote}
          action={text.resign}
          onConfirm={() => void move({ type: 'resign' })}
          onClose={() => setResigning(false)}
        />
      )}
    </>
  )
}
