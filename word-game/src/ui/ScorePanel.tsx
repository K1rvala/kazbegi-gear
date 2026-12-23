import type { Session } from './session.ts'
import { describeMove, text } from './text.ts'

export function ScorePanel({ session, onNewGame }: { session: Session; onNewGame: () => void }) {
  const { game, log } = session
  return (
    <section className="panel" aria-label={text.score}>
      <header>
        <h1>{text.title}</h1>
        <button className="link" onClick={onNewGame}>
          {text.newGame}
        </button>
      </header>

      <div className="scores">
        {([0, 1] as const).map((player) => (
          <div
            key={player}
            className={game.status === 'playing' && game.turn === player ? 'score current' : 'score'}
          >
            <span>{text.player(player)}</span>
            <strong data-testid={`score-${player}`}>{game.players[player].score}</strong>
          </div>
        ))}
      </div>
      <p className="bag">{text.bag(game.bag.length)}</p>

      <div className="history" tabIndex={0} role="region" aria-label={text.history}>
        {log.length === 0 ? (
          <p>{text.noMoves}</p>
        ) : (
          <ol reversed>
            {log.toReversed().map((entry, i) => (
              <li key={log.length - i}>
                <span className="who">{entry.player + 1}</span>
                <span>{describeMove(entry)}</span>
                <span className="gain">{entry.type === 'play' ? `+${entry.score}` : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
