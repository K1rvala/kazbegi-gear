import type { SessionView } from '../game/session.ts'
import { onlineEnabled } from '../online/client.ts'
import { Avatar } from './Avatar.tsx'
import { Clock } from './Clock.tsx'
import { describeMove, text, type Names } from './text.ts'

export interface ClockState {
  turnSeconds: number
  /** When the turn ends, as in Date.now, or null while the clock is not running. */
  endsAt: number | null
}

interface Props {
  view: SessionView
  names: Names
  clock?: ClockState | null | undefined
  ratings?: readonly [number, number] | null | undefined
  onResign: () => void
  onNewGame?: (() => void) | undefined
}

export function ScorePanel({ view, names, clock, ratings, onResign, onNewGame }: Props) {
  const { log } = view
  const playing = view.status === 'playing'
  return (
    <section className="panel" aria-label={text.score}>
      <header>
        <h1>{text.title}</h1>
        <nav>
          {playing && (
            <button className="link" onClick={onResign}>
              {text.resign}
            </button>
          )}
          {onNewGame && (
            <button className="link" onClick={onNewGame}>
              {text.newGame}
            </button>
          )}
          {onlineEnabled && (
            <a className="link" href="#">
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
            <Avatar name={names.player(player)} colour={player} />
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
