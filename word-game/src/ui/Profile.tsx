import { useCallback, useEffect, useState } from 'react'
import { deleteAccount, signOut } from '../online/account.ts'
import { addFriend, loadProfile, OnlineError, removeFriend, setPicture } from '../online/client.ts'
import { PICTURES, type Picture } from '../online/pictures.ts'
import type { PlayerProfile, Statistics } from '../online/protocol.ts'
import { Avatar } from './Avatar.tsx'
import { Confirm } from './Confirm.tsx'
import { Dialog } from './Dialog.tsx'
import { Home } from './Home.tsx'
import { Icon } from './Icon.tsx'
import { Notice } from './Notice.tsx'
import { NotifyToggle } from './NotifyToggle.tsx'
import { describeOnlineError, text } from './text.ts'

// Some browsers lack Georgian; German writes dates the same way in digits.
const formatDate = new Intl.DateTimeFormat(['ka', 'de'], { dateStyle: 'short' })
const ALL = Object.keys(PICTURES) as Picture[]

export const profileLink = (name: string) => `#player=${encodeURIComponent(name)}`

/** A player's page: one's own, or that of anyone else who plays. */
export const ProfilePage = ({ name }: { name: string }) => (
  <Notice>
    <Profile name={name} />
    <Home />
  </Notice>
)

/** The same over a game, which stays as it is. */
export const ProfileDialog = ({ name, onClose }: { name: string; onClose: () => void }) => (
  <Dialog title={text.profile} onClose={onClose}>
    <Profile name={name} />
    <button className="button wide" onClick={onClose}>
      {text.close}
    </button>
  </Dialog>
)

function Profile({ name }: { name: string }) {
  const [profile, setProfile] = useState<PlayerProfile | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<'picture' | 'delete' | null>(null)

  const fail = useCallback(
    (error: unknown) => setProblem(describeOnlineError(error instanceof OnlineError ? error.code : 'offline')),
    [],
  )
  useEffect(() => {
    let active = true
    loadProfile(name).then((found) => active && setProfile(found), (error: unknown) => active && fail(error))
    return () => {
      active = false
    }
  }, [name, fail])

  /** Does something, then looks at the profile again. */
  const run = async (work: Promise<unknown>) => {
    setBusy(true)
    setProblem(null)
    try {
      await work
      setProfile(await loadProfile(name))
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }

  if (!profile) return <p role={problem ? 'alert' : 'status'}>{problem ?? text.connecting}</p>
  const { friendship, versus, statistics } = profile
  const mine = friendship === 'me'
  return (
    <div className="profile-page">
      <section className="profile" aria-label={text.profile}>
        <Avatar name={profile.name} picture={profile.picture} />
        <h2>{profile.name}</h2>
        <span className="rating">{profile.rating}</span>
        <span>{profile.place ? text.placeOf(profile.place) : text.noPlace}</span>
        <span className="small">{text.record(profile.wins, profile.losses, profile.draws)}</span>
        <span className="small">{text.playsSince(formatDate.format(new Date(profile.since)))}</span>
      </section>
      {problem && <p role="alert">{problem}</p>}
      {mine && (
        <button className="button wide" onClick={() => setOpen('picture')}>
          <Icon>🖼️</Icon> {text.changePicture}
        </button>
      )}
      {(friendship === 'none' || friendship === 'asks') && (
        <button className="button primary wide" disabled={busy} onClick={() => void run(addFriend(profile.name))}>
          <Icon>👥</Icon> {friendship === 'none' ? text.befriend : text.acceptFriend}
        </button>
      )}
      {(friendship === 'friend' || friendship === 'asked') && (
        <p role="status">{friendship === 'friend' ? text.nowFriends : text.friendAsked}</p>
      )}
      {friendship === 'friend' && (
        <a className="button primary wide" href="#friends">
          {text.challengeFriend}
        </a>
      )}
      {friendship === 'asked' && (
        <button className="button chip" disabled={busy} onClick={() => void run(removeFriend(profile.name))}>
          {text.cancel}
        </button>
      )}
      {versus && (
        <section className="versus" aria-label={text.versus}>
          <h2>{text.versus}</h2>
          <p>
            <strong>{versus.wins}</strong> : <strong>{versus.losses}</strong>
          </p>
          <p className="small">{text.versusNote(versus.draws)}</p>
        </section>
      )}
      {statistics && <Numbers statistics={statistics} />}
      {mine && (
        <div className="extras">
          <NotifyToggle />
          <button className="button chip" onClick={() => void signOut().catch(fail)}>
            <Icon>👋</Icon> {text.signOut}
          </button>
          <button className="button chip" onClick={() => setOpen('delete')}>
            <Icon>🗑️</Icon> {text.deleteAccount}
          </button>
          <a className="button chip" href={`${import.meta.env.BASE_URL}privacy.html`}>
            <Icon>🔒</Icon> {text.privacy}
          </a>
        </div>
      )}

      {open === 'delete' && (
        <Confirm
          title={text.confirmDelete}
          note={text.deleteNote}
          action={text.deleteAccount}
          onConfirm={() => void deleteAccount().catch(fail)}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'picture' && (
        <Dialog title={text.changePicture} onClose={() => setOpen(null)}>
          <div className="pictures">
            {[null, ...ALL].map((picture) => (
              <button
                key={picture}
                aria-label={picture ? text.pictures[picture] : text.noPicture}
                aria-pressed={profile.picture === picture}
                onClick={() => {
                  setOpen(null)
                  void run(setPicture(picture))
                }}
              >
                <Avatar name={profile.name} picture={picture} />
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  )
}

function Numbers({ statistics: s }: { statistics: Statistics }) {
  const rows = [
    [text.gamesPlayed, s.games],
    [text.gamesWon, `${s.wins} (${Math.round((100 * s.wins) / s.games)}%)`],
    [text.streak, s.streak],
    [text.bestStreak, s.bestStreak],
    [text.bestScore, s.bestScore],
    [text.bestMove, s.bestMove ? `${s.bestMove} · ${s.bestMovePoints}` : '–'],
  ] as const
  return (
    <section className="numbers">
      <h2>{text.statistics}</h2>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="small">{text.statisticsNote}</p>
    </section>
  )
}
