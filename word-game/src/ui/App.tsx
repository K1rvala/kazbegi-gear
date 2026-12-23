import { useCallback, useEffect, useState } from 'react'
import { applyMove, type Move } from '../game/game.ts'
import { loadSession, newSession, saveSession, type Session } from './session.ts'
import { Table } from './Table.tsx'
import { text } from './text.ts'

type Words = ReadonlySet<string> | 'loading' | 'failed'

export function App() {
  const [words, setWords] = useState<Words>('loading')
  const [attempt, setAttempt] = useState(0)
  const [session, setSession] = useState<Session>(loadSession)
  const [gameNumber, setGameNumber] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    fetch(`${import.meta.env.BASE_URL}words.txt`, { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status))
        setWords(new Set((await response.text()).trim().split('\n')))
      })
      .catch(() => {
        if (!abort.signal.aborted) setWords('failed')
      })
    return () => abort.abort()
  }, [attempt])

  useEffect(() => saveSession(session), [session])

  const isPlayable = useCallback(
    (word: string) => typeof words !== 'string' && words.has(word),
    [words],
  )

  if (typeof words === 'string') {
    return (
      <main className="notice" role="status">
        <h1>{text.title}</h1>
        <p>{words === 'loading' ? text.loading : text.loadFailed}</p>
        {words === 'failed' && (
          <button
            className="button primary"
            onClick={() => {
              setWords('loading')
              setAttempt(attempt + 1)
            }}
          >
            {text.retry}
          </button>
        )}
      </main>
    )
  }

  const makeMove = (move: Move) => {
    const { game, log } = session
    const result = applyMove(game, game.turn, move, isPlayable)
    if (!result.ok) return
    const placements = move.type === 'play' ? move.placements : []
    setSession({
      game: result.state,
      log: [
        ...log,
        {
          player: game.turn,
          type: move.type,
          words: result.words.map((w) => w.word),
          score: result.score,
          count: move.type === 'exchange' ? move.tiles.length : placements.length,
          squares: placements.map(({ row, col }) => ({ row, col })),
        },
      ],
    })
  }

  return (
    <Table
      // A new key each turn drops the last player's selection and hides the rack.
      key={`${gameNumber}-${session.log.length}`}
      session={session}
      isPlayable={isPlayable}
      onMove={makeMove}
      onNewGame={() => {
        setSession(newSession())
        setGameNumber(gameNumber + 1)
      }}
    />
  )
}
