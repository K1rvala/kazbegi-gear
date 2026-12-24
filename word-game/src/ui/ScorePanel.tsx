import type { ReactNode } from 'react'
import type { SessionView } from '../game/session.ts'
import { onlineEnabled } from '../online/client.ts'
import type { Message, OnlineGame } from '../online/protocol.ts'
import { Avatar } from './Avatar.tsx'
import { Clock } from './Clock.tsx'
import { describeMove, text, type Names } from './text.ts'

export interface ClockState {
  turnSeconds: number
  /** When the turn ends, as in Date.now, or null while the clock is not running. */
  endsAt: number | null
}

/** For each player: the message, and whether to show it in full or only as a mark. */
export type Speech = readonly ({ message: Message; fresh: boolean } | null)[]

interface Props {
  view: SessionView
  names: Names
  clock?: ClockState | null | undefined
  ratings?: readonly [number, number] | null | undefined
  speech?: Speech | undefined
  pictures?: OnlineGame['pictures'] | undefined
  /** Shows more about the opponent. */
  onProfile?: (() => void) | undefined
  /** A button for talking to the opponent. */
  chat?: ReactNode
  onResign: () => void
  onNewGame?: (() => void) | undefined
}

export function ScorePanel({ view, names, clock, ratings, pictures, speech, chat, onProfile, onResign, onNewGame }: Props) {
  const { log } = view
  const playing = view.status === 'playing'
  return (
    <section className="panel" aria-label={text.score}>
      <header>
        <h1>{text.title}</h1>
        <nav>
          {chat}
          {playing && (
            <button className="button chip" onClick={onResign}>
              {text.resign}
            </button>
          )}
          {onNewGame && (
            <button className="button chip" onClick={onNewGame}>
              {text.newGame}
            </button>
          )}
          {onlineEnabled && (
            <a className="button chip" href="#">
              {text.home}
            </a>
          )}
        </nav>
      </header>

      <div className="scores">
        {([0, 1] as const).map((player) => (
          <div
            key={player}
            className={playing && view.turn === player ? 'score current' : 'score'}
          >
            {onProfile && player !== view.player ? (
              <button className="face-button" aria-label={text.profileOf(names.player(player))} onClick={onProfile}>
                <Avatar name={names.player(player)} picture={pictures?.[player]} colour={player} />
              </button>
            ) : (
              <Avatar name={names.player(player)} picture={pictures?.[player]} colour={player} />
            )}
            {speech?.[player] && (
              <span className={speech[player].fresh ? 'said fresh' : 'said'} role="status">
                <span aria-hidden>{text.messages[speech[player].message][0]}</span>
                <span className="words">{text.messages[speech[player].message][1]}</span>
              </span>
            )}
            <span className="name">
              {names.player(player)}
              {ratings && <small> {ratings[player]}</small>}
            </span>
            <strong data-testid={`score-${player}`}>{view.scores[player]}</strong>
            {clock && playing && view.turn === player && <Clock {...clock} />}
          </div>
        ))}
      </div>
      <p className="bag">{text.bag(view.bagCount)}</p>

      <div className="history" tabIndex={0} role="region" aria-label={text.history}>
        {log.length === 0 ? (
          <p>{clock && !ratings ? text.clockStarts : text.noMoves}</p>
        ) : (
          <ol reversed>
            {log.toReversed().map((entry, i) => (
              <li key={log.length - i}>
                <span>
                  <span className="who">{names.player(entry.player)}:</span> {describeMove(entry)}
                </span>
                <span className="gain">{entry.type === 'play' ? `+${entry.score}` : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
