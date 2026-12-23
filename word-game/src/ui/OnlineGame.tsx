import { useCallback, useEffect, useState } from 'react'
import type { Move } from '../game/game.ts'
import { fetchGame, joinGame, OnlineError, sendMove, watchGame } from '../online/client.ts'
import type { OnlineGame as Game } from '../online/protocol.ts'
import { Invite } from './Invite.tsx'
import { Notice } from './Notice.tsx'
import { Table } from './Table.tsx'
import { describeOnlineError, text } from './text.ts'

/** How often to look for the opponent's move, in case live updates do not get through. */
const POLL_MS = 20_000

const codeOf = (error: unknown) => (error instanceof OnlineError ? error.code : 'offline')

/** One seat in a game kept on the server. */
export function OnlineGame({ id, isPlayable }: { id: string; isPlayable: (word: string) => boolean }) {
  const [game, setGame] = useState<Game | null>(null)
  const [error, setError] = useState<OnlineError['code'] | null>(null)
  const [sending, setSending] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // Answers can arrive out of order; never go back to an older version.
  const show = useCallback((next: Game) => {
    setGame((now) => (now && now.version > next.version ? now : next))
    setError(null)
  }, [])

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

  if (!game.full) return <Invite />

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

  return (
    <Table
      key={game.view.log.length}
      view={game.view}
      names={text.onlineNames(game.view.player)}
      isPlayable={isPlayable}
      busy={sending}
      problem={error && describeOnlineError(error)}
      onMove={(next) => void move(next)}
    />
  )
}
