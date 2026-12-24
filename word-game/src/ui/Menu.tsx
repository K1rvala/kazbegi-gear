import { useEffect, useState } from 'react'
import { loadStanding } from '../online/account.ts'
import { createGame, OnlineError, recentGames, type GameSummary } from '../online/client.ts'
import { TURN_LIMITS, type Standing, type TurnLimit } from '../online/protocol.ts'
import { Avatar } from './Avatar.tsx'
import { Credits } from './Credits.tsx'
import { Dialog } from './Dialog.tsx'
import { HowTo } from './HowTo.tsx'
import { Notice } from './Notice.tsx'
import { NotifyToggle } from './NotifyToggle.tsx'
import { Radios } from './Radios.tsx'
import { describeOnlineError, text } from './text.ts'

// Some browsers lack Georgian; German writes dates the same way in digits.
const formatDate = new Intl.DateTimeFormat(['ka', 'de'], { dateStyle: 'short', timeStyle: 'short' })

/** Where a signed-in player starts: every way to play, and the games going on. */
export function Menu() {
  const [recent, setRecent] = useState<GameSummary[]>([])
  const [standing, setStanding] = useState<Standing | null>(null)
  const [inviting, setInviting] = useState(false)

  useEffect(() => {
    let active = true
    // Both are a convenience; without a connection they just stay away.
    recentGames().then((games) => active && setRecent(games), () => {})
    loadStanding().then((found) => active && setStanding(found), () => {})
    return () => {
      active = false
    }
  }, [])

  const profile = standing?.profile
  const place = standing?.leaders.find((leader) => leader.me)?.place
  return (
    <Notice>
      {profile && (
        <a className="card" href="#ranked">
          <Avatar name={profile.name} />
          <span className="card-text">
            <strong>{profile.name}</strong>
            <span>{place ? text.placeOf(place) : text.noPlace}</span>
          </span>
          <span className="rating">{profile.rating}</span>
        </a>
      )}
      <div className="choices">
        <a className="button primary big" href="#ranked">
          {text.ranked}
          <small>{text.rankedNote}</small>
        </a>
        <div className="pair">
          <button className="button" onClick={() => setInviting(true)}>
            {text.withFriend}
          </button>
          <a className="button" href="#local">
            {text.withComputer}
          </a>
        </div>
        <p className="small">{text.friendlyNote}</p>
      </div>
      {recent.length > 0 && (
        <nav aria-label={text.recentGames}>
          <h2>{text.recentGames}</h2>
          <ul>
            {recent.map(({ id, updatedAt, opponent, state }) => (
              <li key={id}>
                <a href={`#game=${id}`} className={`card ${state}`}>
                  <Avatar name={opponent ?? '?'} />
                  <span className="card-text">
                    <strong>{state === 'waiting' ? text.gameState.waiting : text.gameWith(opponent)}</strong>
                    <time dateTime={updatedAt.toISOString()}>{formatDate.format(updatedAt)}</time>
                  </span>
                  {state !== 'waiting' && <span className="state">{text.gameState[state]}</span>}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <NotifyToggle />
      <div className="extras">
        <HowTo />
        <Credits />
      </div>
      {inviting && <InviteFriend onClose={() => setInviting(false)} />}
    </Notice>
  )
}

function InviteFriend({ onClose }: { onClose: () => void }) {
  const [turnSeconds, setTurnSeconds] = useState<TurnLimit>(86_400)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<OnlineError['code'] | null>(null)
  const create = async () => {
    setCreating(true)
    setError(null)
    try {
      location.hash = `game=${(await createGame(turnSeconds)).id}`
    } catch (e) {
      setError(e instanceof OnlineError ? e.code : 'offline')
      setCreating(false)
    }
  }
  return (
    <Dialog title={text.withFriend} onClose={onClose}>
      <Radios
        legend={text.turnLimit}
        options={TURN_LIMITS}
        value={turnSeconds}
        label={text.turnLimitOf}
        onChange={setTurnSeconds}
      />
      {error && <p role="alert">{describeOnlineError(error)}</p>}
      <div className="actions">
        <button className="button primary" disabled={creating} onClick={() => void create()}>
          {creating ? text.connecting : text.playFriend}
        </button>
        <button className="button" onClick={onClose}>
          {text.cancel}
        </button>
      </div>
    </Dialog>
  )
}
