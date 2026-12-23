import { useCallback, useEffect, useState } from 'react'
import type { Move } from '../game/game.ts'
import { fetchGame, joinGame, OnlineError, sendMove, watchGame } from '../online/client.ts'
import { GRACE_MS, type OnlineGame as Answer } from '../online/protocol.ts'
import { Confirm } from './Confirm.tsx'
import { Invite } from './Invite.tsx'
import { Notice } from './Notice.tsx'
import { Table } from './Table.tsx'
import { describeOnlineError, text } from './text.ts'

/** How often to look for the opponent's move, in case live updates do not get through. */
const POLL_MS = 20_000

/** The server's answer, with the end of the turn by this device's clock. */
type Game = Answer & { endsAt: number | null }

const codeOf = (error: unknown) => (error instanceof OnlineError ? error.code : 'offline')

/** One seat in a game kept on the server. */
export function OnlineGame({ id, isPlayable }: { id: string; isPlayable: (word: string) => boolean }) {
  const [game, setGame] = useState<Game | null>(null)
  const [error, setError] = useState<OnlineError['code'] | null>(null)
  const [sending, setSending] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const [resigning, setResigning] = useState(false)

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
          error && <a href="#">{text.home}</a>
        )}
      </Notice>
    )
  }

  if (!game.full) return <Invite turnSeconds={game.clock?.turnSeconds ?? null} />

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

  const names = text.onlineNames(game.view.player)
  return (
    <>
      <Table
        key={game.view.log.length}
        view={game.view}
        names={names}
        clock={game.clock && { turnSeconds: game.clock.turnSeconds, endsAt }}
        isPlayable={isPlayable}
        busy={sending}
        problem={error && describeOnlineError(error)}
        onMove={(next) => void move(next)}
        onResign={() => setResigning(true)}
      />
      {/* Not inside the table, which starts afresh when the opponent moves. */}
      {resigning && game.view.status === 'playing' && (
        <Confirm
          title={names.confirmResign(game.view.player)}
          note={text.resignNote}
          action={text.resign}
          onConfirm={() => void move({ type: 'resign' })}
          onClose={() => setResigning(false)}
        />
      )}
    </>
  )
}
