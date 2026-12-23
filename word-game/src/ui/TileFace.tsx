import { BLANK, tileValue } from '../game/tiles.ts'

/**
 * The letter and points printed on a tile. A blank shows only the letter it stands for.
 * The button around it must name both, using `text.tile`.
 */
export function TileFace({ letter, blank }: { letter: string; blank: boolean }) {
  return (
    <span className={blank ? 'face blank' : 'face'}>
      {letter !== BLANK && <span className="letter">{letter}</span>}
      {!blank && <span className="value" data-value={tileValue(letter)} />}
    </span>
  )
}
