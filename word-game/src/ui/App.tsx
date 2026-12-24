import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createBot } from '../game/bot.ts'
import { wordFinder } from '../game/deal.ts'
import { onlineEnabled } from '../online/client.ts'
import { Friends } from './Friends.tsx'
import { Gate } from './Gate.tsx'
import { LocalGame } from './LocalGame.tsx'
import { Menu } from './Menu.tsx'
import { Notice } from './Notice.tsx'
import { ProfilePage } from './Profile.tsx'
import { Ranked } from './Ranked.tsx'
import { OnlineGame } from './OnlineGame.tsx'
import { text } from './text.ts'

type Words = ReadonlySet<string> | 'loading' | 'failed'

function useHash() {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange)
      return () => window.removeEventListener('hashchange', onChange)
    },
    () => location.hash,
  )
}

/** An address can be typed by hand, so it may be broken. */
function decode(part: string) {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

export function App() {
  const hash = useHash()
  const [words, setWords] = useState<Words>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    fetch(`${import.meta.env.BASE_URL}words.txt`, { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status))
        setWords(new Set((await response.text()).trim().split(/\r?\n/)))
      })
      .catch(() => {
        if (!abort.signal.aborted) setWords('failed')
      })
    return () => abort.abort()
  }, [attempt])

  const isPlayable = useCallback(
    (word: string) => typeof words !== 'string' && words.has(word),
    [words],
  )

  const [canFormWord, bot] = useMemo(() => {
    const known = typeof words === 'string' ? new Set<string>() : words
    return [wordFinder(known), createBot(known)]
  }, [words])

  if (typeof words === 'string') {
    return (
      <Notice>
        <p role="status">{words === 'loading' ? text.loading : text.loadFailed}</p>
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
      </Notice>
    )
  }

  const local = <LocalGame isPlayable={isPlayable} canFormWord={canFormWord} bot={bot} />
  if (!onlineEnabled) return local
  const player = /^#player=(.+)$/.exec(hash)?.[1]
  const id = /^#game=([0-9a-f-]+)$/i.exec(hash)?.[1]
  return (
    <Gate>
      {hash === '#local' ? (
        local
      ) : hash === '#ranked' ? (
        <Ranked />
      ) : hash === '#friends' ? (
        <Friends />
      ) : player ? (
        <ProfilePage key={player} name={decode(player)} />
      ) : id ? (
        <OnlineGame key={id} id={id} isPlayable={isPlayable} />
      ) : (
        <Menu />
      )}
    </Gate>
  )
}
