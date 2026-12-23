import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  chooseName,
  deleteAccount,
  finishSignIn,
  loadAccount,
  loadStanding,
  seek,
  signInWith,
  signOut,
  stopSeeking,
  type Account,
  type Provider,
} from '../online/account.ts'
import { OnlineError } from '../online/client.ts'
import { RANKED_LIMITS, type RankedLimit, type Standing } from '../online/protocol.ts'
import { Confirm } from './Confirm.tsx'
import { NameField } from './NameField.tsx'
import { Notice } from './Notice.tsx'
import { NotifyToggle } from './NotifyToggle.tsx'
import { Radios } from './Radios.tsx'
import { loadName, saveName } from './storage.ts'
import { describeOnlineError, text } from './text.ts'

/** How often someone who waits asks again. The server forgets them after 15 seconds. */
const ASK_MS = 4000

/** Ranked play: signing in, one's rating, finding an opponent, and the best players. */
export function Ranked() {
  const [account, setAccount] = useState<Account | null>(null)
  const [standing, setStanding] = useState<Standing | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const fail = useCallback((error: unknown) => {
    const code = error instanceof OnlineError ? error.code : 'offline'
    // The account has gone, for example deleted on another device.
    if (code === 'account-needed') setAccount((now) => now && { ...now, signedIn: false })
    setProblem(describeOnlineError(code))
  }, [])

  useEffect(() => {
    let active = true
    const load = async () => {
      if ((await finishSignIn()) === 'failed' && active) setProblem(text.signInFailed)
      const found = await loadAccount()
      const place = found.signedIn ? await loadStanding() : null
      if (!active) return
      // On a new device; otherwise the game would ask for it, with the clock running.
      if (place?.profile && loadName() === null) saveName(place.profile.name)
      setAccount(found)
      setStanding(place)
    }
    load().catch((error: unknown) => active && fail(error))
    return () => {
      active = false
    }
  }, [attempt, fail])

  const home = <a href="#">{text.home}</a>
  const alert = problem && <p role="alert">{problem}</p>

  if (!account || (account.signedIn && !standing)) {
    return (
      <Notice>
        {alert ? (
          <>
            {alert}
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
        {home}
      </Notice>
    )
  }

  if (!account.signedIn || !standing) {
    const start = (provider: Provider) => {
      setProblem(null)
      signInWith(provider).catch(() => setProblem(text.signInFailed))
    }
    return (
      <Notice>
        <h2>{text.ranked}</h2>
        <p>{account.providers.length > 0 ? text.signInWhy : text.signInNotReady}</p>
        {alert}
        <div className="choices">
          {account.providers.map((provider) => (
            <button key={provider} className={`button ${provider}`} onClick={() => start(provider)}>
              {text.signInWith[provider]}
            </button>
          ))}
        </div>
        <Privacy />
        {home}
      </Notice>
    )
  }

  if (!standing.profile) {
    return (
      <Notice>
        <h2>{text.chooseName}</h2>
        <p>{text.chooseNameNote}</p>
        <NameForm onDone={setStanding} />
        {home}
      </Notice>
    )
  }

  return (
    <Notice>
      <Search standing={standing} onStanding={setStanding} onProblem={setProblem} onFail={fail} />
      {alert}
      <Leaders leaders={standing.leaders} />
      <NotifyToggle />
      <AccountLinks
        onGone={() => {
          setStanding(null)
          setAccount({ ...account, signedIn: false })
        }}
        onFail={fail}
      />
      <Privacy />
      {home}
    </Notice>
  )
}

const Privacy = () => (
  <a className="small" href={`${import.meta.env.BASE_URL}privacy.html`}>
    {text.privacy}
  </a>
)

function NameForm({ onDone }: { onDone: (standing: Standing) => void }) {
  const [name, setName] = useState(() => loadName() ?? '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const standing = await chooseName(name)
      saveName(name)
      onDone(standing)
    } catch (error) {
      setProblem(describeOnlineError(error instanceof OnlineError ? error.code : 'offline'))
      setBusy(false)
    }
  }
  return (
    <form className="choices" onSubmit={(event) => void submit(event)}>
      <NameField value={name} onChange={setName} />
      {problem && <p role="alert">{problem}</p>}
      <button className="button primary" disabled={busy || !name.trim()}>
        {text.next}
      </button>
    </form>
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
        <strong>{profile!.name}</strong>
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
          {leaders.map(({ place, name, rating, me }) => (
            <tr key={name} aria-current={me || undefined}>
              <td>{place}</td>
              <td>{name}</td>
              <td>{rating}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )

function AccountLinks({ onGone, onFail }: { onGone: () => void; onFail: (error: unknown) => void }) {
  const [deleting, setDeleting] = useState(false)
  return (
    <div className="extras">
      <button className="link" onClick={() => signOut().then(onGone, onFail)}>
        {text.signOut}
      </button>
      <button className="link" onClick={() => setDeleting(true)}>
        {text.deleteAccount}
      </button>
      {deleting && (
        <Confirm
          title={text.confirmDelete}
          note={text.deleteNote}
          action={text.deleteAccount}
          onConfirm={() => void deleteAccount().then(onGone, onFail)}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  )
}
