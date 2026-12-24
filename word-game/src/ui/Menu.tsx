import { useEffect, useState } from 'react'
import { loadStanding } from '../online/account.ts'
import { recentGames, type GameSummary } from '../online/client.ts'
import type { Standing } from '../online/protocol.ts'
import { Avatar } from './Avatar.tsx'
import { Credits } from './Credits.tsx'
import { HowTo } from './HowTo.tsx'
import { Notice } from './Notice.tsx'
import { profileLink } from './Profile.tsx'
import { SoundToggle } from './SoundToggle.tsx'
import { NotifyToggle } from './NotifyToggle.tsx'
import { text } from './text.ts'

// Some browsers lack Georgian; German writes dates the same way in digits.
const formatDate = new Intl.DateTimeFormat(['ka', 'de'], { dateStyle: 'short', timeStyle: 'short' })

/** Where a signed-in player starts: every way to play, and the games going on. */
export function Menu() {
  const [recent, setRecent] = useState<GameSummary[]>([])
  const [standing, setStanding] = useState<Standing | null>(null)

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
        <a className="card" href={profileLink(profile.name)}>
          <Avatar name={profile.name} picture={profile.picture} />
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
          <a className="button" href="#friends">
            {text.withFriend}
            {Boolean(standing?.requests) && <span className="badge">{text.requestCount(standing!.requests)}</span>}
          </a>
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
            {recent.map(({ id, updatedAt, opponent, picture, state }) => (
              <li key={id}>
                <a href={`#game=${id}`} className={`card ${state}`}>
                  <Avatar name={opponent ?? '?'} picture={picture} />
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
      <div className="extras">
        <NotifyToggle />
        <HowTo />
        <SoundToggle />
        <Credits />
      </div>
    </Notice>
  )
}
