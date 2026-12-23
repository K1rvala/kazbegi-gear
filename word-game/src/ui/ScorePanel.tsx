import type { SessionView } from '../game/session.ts'
import { onlineEnabled } from '../online/client.ts'
import { describeMove, text, type Names } from './text.ts'

interface Props {
  view: SessionView
  names: Names
  onNewGame?: (() => void) | undefined
}

export function ScorePanel({ view, names, onNewGame }: Props) {
  const { log } = view
  return (
    <section className="panel" aria-label={text.score}>
      <header>
        <h1>{text.title}</h1>
        <nav>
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
            className={view.status === 'playing' && view.turn === player ? 'score current' : 'score'}
          >
            <span>{names.player(player)}</span>
            <strong data-testid={`score-${player}`}>{view.scores[player]}</strong>
          </div>
        ))}
      </div>
      <p className="bag">{text.bag(view.bagCount)}</p>

      <div className="history" tabIndex={0} role="region" aria-label={text.history}>
        {log.length === 0 ? (
          <p>{text.noMoves}</p>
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
