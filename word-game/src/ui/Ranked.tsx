import { useCallback, useEffect, useState } from 'react'
import { loadStanding, seek, stopSeeking } from '../online/account.ts'
import { OnlineError } from '../online/client.ts'
import { RANKED_LIMITS, type RankedLimit, type Standing } from '../online/protocol.ts'
import { Avatar } from './Avatar.tsx'
import { Home } from './Home.tsx'
import { Notice } from './Notice.tsx'
import { NotifyToggle } from './NotifyToggle.tsx'
import { profileLink } from './Profile.tsx'
import { Radios } from './Radios.tsx'
import { describeOnlineError, text } from './text.ts'

/** How often someone who waits asks again. The server forgets them after 15 seconds. */
const ASK_MS = 4000

/** Ranked play: one's rating, finding an opponent, the best players, and one's account. */
export function Ranked() {
  const [standing, setStanding] = useState<Standing | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const fail = useCallback((error: unknown) => {
    setProblem(describeOnlineError(error instanceof OnlineError ? error.code : 'offline'))
  }, [])

  useEffect(() => {
    let active = true
    loadStanding().then(
      (found) => active && setStanding(found),
      (error: unknown) => active && fail(error),
    )
    return () => {
      active = false
    }
  }, [attempt, fail])

  if (!standing?.profile) {
    return (
      <Notice>
        {problem ? (
          <>
            <p role="alert">{problem}</p>
            <button
              className="button primary"
              onClick={() => {
                setProblem(null)
                setAttempt(attempt + 1)
              }}
            >
              {text.retry}
            </button>
          </>
        ) : (
          <p role="status">{text.connecting}</p>
        )}
        <Home />
      </Notice>
    )
  }

  return (
    <Notice>
      <Search standing={standing} onStanding={setStanding} onProblem={setProblem} onFail={fail} />
      {problem && <p role="alert">{problem}</p>}
      <Leaders leaders={standing.leaders} />
      <div className="extras">
        <NotifyToggle />
      </div>
      <Home />
    </Notice>
  )
}

interface SearchProps {
  standing: Standing
  onStanding: (standing: Standing) => void
  onProblem: (problem: string | null) => void
  onFail: (error: unknown) => void
}

function Search({ standing, onStanding, onProblem, onFail }: SearchProps) {
  const { profile, seeking } = standing
  const [turnSeconds, setTurnSeconds] = useState<RankedLimit>(180)
  const waitFor = useCallback(
    (limit: RankedLimit | null) => onStanding({ ...standing, seeking: limit }),
    [standing, onStanding],
  )

  useEffect(() => {
    if (seeking === null) return
    let active = true
    const ask = () => {
      seek(seeking).then(
        ({ game }) => {
          if (!active) return
          onProblem(null)
          if (game) location.hash = `game=${game}`
        },
        (error: unknown) => {
          if (!active) return
          onFail(error)
          // A lost connection may come back; anything else will not change by itself.
          if (error instanceof OnlineError && error.code !== 'offline' && error.code !== 'failed') waitFor(null)
        },
      )
    }
    const askIfVisible = () => {
      if (document.visibilityState === 'visible') ask()
    }
    ask()
    const timer = setInterval(ask, ASK_MS)
    // Browsers slow the timer down in the background, so catch up on return.
    document.addEventListener('visibilitychange', askIfVisible)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', askIfVisible)
    }
  }, [seeking, waitFor, onProblem, onFail])

  const stop = () => {
    waitFor(null)
    stopSeeking().catch(onFail)
  }

  // Someone who leaves a quick search must not be given a game they do not see.
  useEffect(() => {
    if (seeking !== 180) return
    return () => {
      if (location.hash !== '#ranked' && !location.hash.startsWith('#game=')) stopSeeking().catch(() => {})
    }
  }, [seeking])

  return (
    <>
      <section className="profile" aria-label={text.yourRating}>
        <a className="person" href={profileLink(profile!.name)}>
          <Avatar name={profile!.name} picture={profile!.picture} />
          <strong>{profile!.name}</strong>
        </a>
        <span className="rating">{profile!.rating}</span>
        <span>{text.record(profile!.wins, profile!.losses, profile!.draws)}</span>
      </section>
      <div className="choices">
        {seeking === null ? (
          <>
            <button className="button primary" onClick={() => waitFor(turnSeconds)}>
              {text.findOpponent}
            </button>
            <Radios
              legend={text.turnLimit}
              options={RANKED_LIMITS}
              value={turnSeconds}
              label={text.turnLimitOf}
              onChange={setTurnSeconds}
            />
          </>
        ) : (
          <>
            <p role="status">{seeking === 180 ? text.seekingNow : text.seekingLater}</p>
            <button className="button" onClick={stop}>
              {text.stopSeeking}
            </button>
          </>
        )}
      </div>
    </>
  )
}

const Leaders = ({ leaders }: Pick<Standing, 'leaders'>) =>
  leaders.length > 0 && (
    <section className="leaders">
      <h2>{text.leaders}</h2>
      <table>
        <thead className="hidden">
          <tr>
            <th>{text.place}</th>
            <th>{text.name}</th>
            <th>{text.rating}</th>
          </tr>
        </thead>
        <tbody>
          {leaders.map(({ place, name, picture, rating, me }) => (
            <tr key={name} aria-current={me || undefined}>
              <td>{place}</td>
              <td>
                <a className="with-avatar" href={profileLink(name)}>
                  <Avatar name={name} picture={picture} /> {name}
                </a>
              </td>
              <td>{rating}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
