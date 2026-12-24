import { useEffect, useState, type FormEvent } from 'react'
import { addFriend, challenge, createGame, loadFriends, OnlineError, removeFriend } from '../online/client.ts'
import type { Picture } from '../online/pictures.ts'
import { MAX_NAME_LENGTH, TURN_LIMITS, type Friend, type TurnLimit } from '../online/protocol.ts'
import { Avatar } from './Avatar.tsx'
import { Confirm } from './Confirm.tsx'
import { Home } from './Home.tsx'
import { Icon } from './Icon.tsx'
import { Notice } from './Notice.tsx'
import { Radios } from './Radios.tsx'
import { profileLink } from './Profile.tsx'
import { describeOnlineError, text } from './text.ts'

/** Friendly games: an invitation by link, or a game with one of the player's friends. */
export function Friends() {
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [turnSeconds, setTurnSeconds] = useState<TurnLimit>(86_400)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setProblem(null)
    try {
      await work()
    } catch (error) {
      setProblem(describeOnlineError(error instanceof OnlineError ? error.code : 'offline'))
    } finally {
      setBusy(false)
    }
  }
  const update = (change: Promise<{ friends: Friend[] }>) =>
    run(async () => setFriends((await change).friends))
  const open = (game: Promise<{ id: string }>) =>
    run(async () => {
      location.hash = `game=${(await game).id}`
    })

  useEffect(() => {
    let active = true
    loadFriends().then(
      (found) => active && setFriends(found.friends),
      () => active && setProblem(describeOnlineError('offline')),
    )
    return () => {
      active = false
    }
  }, [])

  const asking = friends?.filter((friend) => friend.state === 'asks') ?? []
  return (
    <Notice>
      <h2>{text.withFriend}</h2>
      <Radios
        legend={text.turnLimit}
        options={TURN_LIMITS}
        value={turnSeconds}
        label={text.turnLimitOf}
        onChange={setTurnSeconds}
      />
      <button className="button primary wide" disabled={busy} onClick={() => void open(createGame(turnSeconds))}>
        {text.playFriend}
      </button>
      {problem && <p role="alert">{problem}</p>}

      {asking.length > 0 && (
        <section className="people" aria-label={text.friendRequests}>
          <h2>{text.friendRequests}</h2>
          <ul>
            {asking.map(({ name, picture, rating }) => (
              <li key={name} className="card">
                <Person name={name} picture={picture} detail={String(rating)} />
                <button className="button primary" disabled={busy} onClick={() => void update(addFriend(name))}>
                  {text.accept}
                </button>
                <button className="button quiet" disabled={busy} onClick={() => void update(removeFriend(name))}>
                  {text.decline}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="people" aria-label={text.friends}>
        <h2>{text.friends}</h2>
        {friends?.length === asking.length && <p className="small">{text.noFriends}</p>}
        <ul>
          {friends
            ?.filter((friend) => friend.state !== 'asks')
            .map(({ name, picture, rating, state }) => (
              <li key={name} className="card">
                <Person name={name} picture={picture} detail={state === 'asked' ? text.friendAsked : String(rating)} />
                {state === 'friend' && (
                  <button className="button" disabled={busy} onClick={() => void open(challenge(name, turnSeconds))}>
                    {text.challenge}
                  </button>
                )}
                <button
                  className="button quiet"
                  aria-label={text.removeFriendNamed(name)}
                  disabled={busy}
                  onClick={() => setRemoving(name)}
                >
                  ✕
                </button>
              </li>
            ))}
        </ul>
        <AddFriend busy={busy} onAdd={(name) => void update(addFriend(name))} />
      </section>

      <Home />
      {removing && (
        <Confirm
          title={text.removeFriendNamed(removing)}
          action={text.remove}
          onConfirm={() => void update(removeFriend(removing))}
          onClose={() => setRemoving(null)}
        />
      )}
    </Notice>
  )
}

const Person = ({ name, picture, detail }: { name: string; picture: Picture | null; detail: string }) => (
  <a className="person" href={profileLink(name)}>
    <Avatar name={name} picture={picture} />
    <span className="card-text">
      <strong>{name}</strong>
      <span>{detail}</span>
    </span>
  </a>
)

function AddFriend({ busy, onAdd }: { busy: boolean; onAdd: (name: string) => void }) {
  const [name, setName] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onAdd(name.trim())
    setName('')
  }
  return (
    <form className="add-friend" onSubmit={submit}>
      <label className="field">
        {text.addFriendByName}
        <input
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <button className="button" disabled={busy || !name.trim()}>
        {text.add}
      </button>
    </form>
  )
}

/** In a game: asks the opponent to be friends. */
export function Befriend({ name }: { name: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'asked' | 'friend' | 'failed'>('idle')
  if (state === 'asked' || state === 'friend') {
    return <span className="chip-note" role="status">{state === 'friend' ? text.nowFriends : text.friendAsked}</span>
  }
  return (
    <button
      className="button chip"
      disabled={state === 'busy'}
      onClick={() => {
        setState('busy')
        addFriend(name).then(
          ({ friends }) => setState(friends.find((f) => f.name === name)?.state === 'friend' ? 'friend' : 'asked'),
          () => setState('failed'),
        )
      }}
    >
      <Icon>👥</Icon> {state === 'failed' ? text.retry : text.befriend}
    </button>
  )
}
