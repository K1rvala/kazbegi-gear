import { useEffect, useState } from 'react'
import { createGame, OnlineError, recentGames, type GameSummary } from '../online/client.ts'
import { TURN_LIMITS, type TurnLimit } from '../online/protocol.ts'
import { Credits } from './Credits.tsx'
import { HowTo } from './HowTo.tsx'
import { NameField } from './NameField.tsx'
import { Notice } from './Notice.tsx'
import { Radios } from './Radios.tsx'
import { loadName, saveName } from './storage.ts'
import { describeOnlineError, text } from './text.ts'

// Some browsers lack Georgian; German writes dates the same way in digits.
const formatDate = new Intl.DateTimeFormat(['ka', 'de'], { dateStyle: 'short', timeStyle: 'short' })

/** Choice between a game online and one on this device. */
export function Menu() {
  const [recent, setRecent] = useState<GameSummary[]>([])
  const [turnSeconds, setTurnSeconds] = useState<TurnLimit>(86_400)
  const [name, setName] = useState(() => loadName() ?? '')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<OnlineError['code'] | null>(null)

  useEffect(() => {
    let active = true
    // The list is a convenience; without a connection it just stays empty.
    recentGames().then((games) => active && setRecent(games), () => {})
    return () => {
      active = false
    }
  }, [])

  const create = async () => {
    setCreating(true)
    setError(null)
    saveName(name)
    try {
      location.hash = `game=${(await createGame(turnSeconds, name)).id}`
    } catch (e) {
      setError(e instanceof OnlineError ? e.code : 'offline')
      setCreating(false)
    }
  }

  return (
    <Notice>
      <div className="choices">
        <a className="button primary" href="#ranked">
          {text.ranked}
        </a>
        <p>{text.rankedNote}</p>
      </div>
      <div className="choices">
        <NameField value={name} onChange={setName} />
        <button className="button" disabled={creating} onClick={() => void create()}>
          {creating ? text.connecting : text.playFriend}
        </button>
        <Radios
          legend={text.turnLimit}
          options={TURN_LIMITS}
          value={turnSeconds}
          label={text.turnLimitOf}
          onChange={setTurnSeconds}
        />
        <a className="button" href="#local">
          {text.playLocal}
        </a>
      </div>
      {error && <p role="alert">{describeOnlineError(error)}</p>}
      {recent.length > 0 && (
        <nav aria-label={text.recentGames}>
          <h2>{text.recentGames}</h2>
          <ul>
            {recent.map(({ id, updatedAt, opponent, state }) => (
              <li key={id}>
                <a href={`#game=${id}`} className={state}>
                  <strong>{state === 'waiting' ? text.gameState.waiting : text.gameWith(opponent)}</strong>
                  {state !== 'waiting' && <span>{text.gameState[state]}</span>}
                  <time dateTime={updatedAt.toISOString()}>{formatDate.format(updatedAt)}</time>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className="extras">
        <HowTo />
        <Credits />
      </div>
    </Notice>
  )
}
