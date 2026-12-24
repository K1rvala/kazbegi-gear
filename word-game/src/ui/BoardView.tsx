import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { BOARD_SIZE, CENTRE, premiumAt, type Board } from '../game/board.ts'
import type { Pending } from './Table.tsx'
import { text } from './text.ts'
import { TileFace } from './TileFace.tsx'

interface Props {
  board: Board
  pending: readonly Pending[]
  lastSquares: readonly { row: number; col: number }[]
  /** Squares to mark as wrong. */
  invalid: readonly { row: number; col: number }[]
  draggedIndex: number | null
  canPlace: boolean
  onSquare: (row: number, col: number) => void
  onTilePointerDown: (event: PointerEvent, index: number) => void
}

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

function premiumKind(row: number, col: number) {
  const { letter, word } = premiumAt(row, col)
  if (word > 1) return word === 3 ? 'T' : 'D'
  if (letter > 1) return letter === 3 ? 't' : 'd'
  return null
}

export function BoardView(props: Props) {
  // Only one square is in the tab order; arrow keys move between them.
  const [active, setActive] = useState({ row: CENTRE, col: CENTRE })

  const moveFocus = (event: KeyboardEvent<HTMLElement>) => {
    const step = ARROWS[event.key]
    if (!step) return
    event.preventDefault()
    const clamp = (n: number) => Math.min(BOARD_SIZE - 1, Math.max(0, n))
    const row = clamp(active.row + step[0])
    const col = clamp(active.col + step[1])
    event.currentTarget
      .querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)
      ?.focus()
  }

  return (
    <div
      className={`board ${props.canPlace ? 'placing' : ''}`}
      role="grid"
      aria-label={text.board}
      onKeyDown={moveFocus}
    >
      {props.board.map((squares, row) => (
        <div role="row" className="row" key={row}>
          {squares.map((fixed, col) => {
            const own = props.pending.find(
              (p) => p.row === row && p.col === col && p.index !== props.draggedIndex,
            )
            const tile = fixed ?? own
            const kind = premiumKind(row, col)
            const isInvalid = props.invalid.some((s) => s.row === row && s.col === col)
            const isLast = props.lastSquares.some((s) => s.row === row && s.col === col)
            const classes = [
              'square',
              kind && `premium-${kind === kind.toUpperCase() ? 'word' : 'letter'}-${'Tt'.includes(kind) ? 3 : 2}`,
              tile && 'filled',
              own && 'own',
              tile && isInvalid && 'invalid',
              isLast && 'last',
            ]
            return (
              <button
                key={col}
                role="gridcell"
                className={classes.filter(Boolean).join(' ')}
                data-row={row}
                data-col={col}
                tabIndex={active.row === row && active.col === col ? 0 : -1}
                aria-label={text.square(
                  row,
                  col,
                  tile
                    ? text.tile(tile.letter, tile.blank)
                    : kind
                      ? `${text.premium[kind]}, ${text.premiumName[kind]}`
                      : '',
                )}
                onFocus={() => setActive({ row, col })}
                onClick={() => props.onSquare(row, col)}
                onPointerDown={own && ((event) => props.onTilePointerDown(event, own.index))}
              >
                {tile ? (
                  <TileFace letter={tile.letter} blank={tile.blank} />
                ) : row === CENTRE && col === CENTRE ? (
                  <span className="star" aria-hidden />
                ) : (
                  kind && <span className="label" aria-hidden>{text.premium[kind]}</span>
                )}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
