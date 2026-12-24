import { text } from './text.ts'
import { TileFace } from './TileFace.tsx'

/** The game's name, its first word laid out in tiles. */
export function Logo() {
  const [first = '', ...rest] = text.title.split(' ')
  return (
    <h1 className="logo" aria-label={text.title}>
      <span className="logo-tiles" aria-hidden>
        {[...first].map((letter, i) => (
          <span key={i} className="tile">
            <TileFace letter={letter} blank={false} />
          </span>
        ))}
      </span>
      {rest.length > 0 && <span aria-hidden>{rest.join(' ')}</span>}
    </h1>
  )
}
