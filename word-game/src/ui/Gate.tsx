import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  chooseName,
  finishSignIn,
  loadProviders,
  onAccountChange,
  signInWith,
  whoIsHere,
  type Provider,
} from '../online/account.ts'
import { OnlineError } from '../online/client.ts'
import { MAX_NAME_LENGTH } from '../online/protocol.ts'
import { Icon } from './Icon.tsx'
import { Notice } from './Notice.tsx'
import { describeOnlineError, text } from './text.ts'

/** Google refuses to sign anyone in inside the browsers that these apps bring along. */
const insideApp = /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly|Line\//i.test(navigator.userAgent)

/** Shows the game only to players who have signed in and chosen a name. */
export function Gate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'failed' | 'signed-out' | 'unnamed' | 'ready'>('loading')
  const [refused, setRefused] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => onAccountChange(() => setAttempt((n) => n + 1)), [])
  useEffect(() => {
    let active = true
    const look = async () => {
      if ((await finishSignIn()) === 'failed' && active) setRefused(true)
      const here = await whoIsHere()
      if (active) setState(here)
    }
    look().catch(() => active && setState('failed'))
    return () => {
      active = false
    }
  }, [attempt])

  switch (state) {
    case 'ready':
      return children
    case 'signed-out':
      return <SignIn refused={refused} />
    case 'unnamed':
      return (
        <Notice>
          <h2>{text.chooseName}</h2>
          <p>{text.chooseNameNote}</p>
          <NameForm onDone={() => setState('ready')} />
        </Notice>
      )
    default:
      return (
        <Notice>
          <p role="status">{state === 'failed' ? describeOnlineError('offline') : text.connecting}</p>
          {state === 'failed' && (
            <button
              className="button primary"
              onClick={() => {
                setState('loading')
                setAttempt(attempt + 1)
              }}
            >
              {text.retry}
            </button>
          )}
        </Notice>
      )
  }
}

function SignIn({ refused }: { refused: boolean }) {
  const [providers, setProviders] = useState<Provider[] | null>(null)
  const [problem, setProblem] = useState(refused ? text.signInFailed : null)
  useEffect(() => {
    let active = true
    loadProviders().then(
      (found) => active && setProviders(found),
      () => active && setProblem(describeOnlineError('offline')),
    )
    return () => {
      active = false
    }
  }, [])

  return (
    <Notice>
      <p>{location.hash.startsWith('#game=') ? text.signInToJoin : text.signInWhy}</p>
      {insideApp && <p role="alert">{text.openInBrowser}</p>}
      {problem && <p role="alert">{problem}</p>}
      <div className="choices">
        {providers?.map((provider) => (
          <button
            key={provider}
            className={`button ${provider}`}
            onClick={() => {
              setProblem(null)
              signInWith(provider).catch(() => setProblem(text.signInFailed))
            }}
          >
            {text.signInWith[provider]}
          </button>
        ))}
      </div>
      <a className="button chip" href={`${import.meta.env.BASE_URL}privacy.html`}>
        <Icon>🔒</Icon> {text.privacy}
      </a>
    </Notice>
  )
}

function NameForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await chooseName(name)
      onDone()
    } catch (error) {
      setProblem(describeOnlineError(error instanceof OnlineError ? error.code : 'offline'))
      setBusy(false)
    }
  }
  return (
    <form className="choices" onSubmit={(event) => void submit(event)}>
      <label className="field">
        {text.yourName}
        <input
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {problem && <p role="alert">{problem}</p>}
      <button className="button primary" disabled={busy || !name.trim()}>
        {text.next}
      </button>
    </form>
  )
}
