import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { Placement } from '../game/board.ts'
import type { Move } from '../game/game.ts'
import { evaluatePlay, RACK_SIZE } from '../game/play.ts'
import { usedWords, type SessionView } from '../game/session.ts'
import { BLANK, shuffle } from '../game/tiles.ts'
import { onlineEnabled } from '../online/client.ts'
import type { OnlineGame } from '../online/protocol.ts'
import { BoardView } from './BoardView.tsx'
import { Confirm } from './Confirm.tsx'
import { Credits } from './Credits.tsx'
import { Dialog } from './Dialog.tsx'
import { HowTo } from './HowTo.tsx'
import { ReportWord } from './ReportWord.tsx'
import { play } from './sounds.ts'
import { SoundToggle } from './SoundToggle.tsx'
import { ScorePanel, type ClockState, type Speech } from './ScorePanel.tsx'
import { describeError, text, type Names } from './text.ts'
import { TileFace } from './TileFace.tsx'

const ALPHABET = [...'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ']
/** Pointer travel, in pixels, that turns a tap into a drag. */
const DRAG_DISTANCE = 6

/** A tile put on the board this turn. `index` is its place in the player's rack. */
export interface Pending extends Placement {
  index: number
}

interface Props {
  view: SessionView
  names: Names
  /** Both players use this device, so the rack stays hidden until asked for. */
  shared?: boolean
  /** A move is on its way to the server. */
  busy?: boolean
  /** Something to tell the player, such as a lost connection. */
  problem?: string | null
  clock?: ClockState | null
  isPlayable: (word: string) => boolean
  onMove: (move: Move) => void
  /** Must ask first: this can be pressed by accident. */
  onResign: () => void
  /** Must ask first, as it ends the game. */
  onNewGame?: () => void
  /** Starts another game with the same opponent. Offered once this one is over. */
  onRematch: () => void
  /** The opponent has asked for that already. */
  rematchOffered?: boolean
  /** What to call that, if it is not another game with the same opponent. */
  rematchLabel?: string | undefined
  /** Both players' ratings in a ranked game. */
  ratings?: readonly [number, number] | null
  /** What the players have just said, or said a while ago. */
  speech?: Speech
  chat?: ReactNode
  pictures?: OnlineGame['pictures']
  onProfile?: () => void
  /** Something to add to the result. */
  resultNote?: string | null
  /** More to offer below the rack. */
  children?: ReactNode
}

/** One turn: the player's choices are held here until they become a move. */
export function Table(props: Props) {
  const { view, names, shared, busy, problem, clock, isPlayable, onMove, onResign, onNewGame } = props
  const { onRematch, rematchOffered, rematchLabel, ratings, resultNote, speech, chat, pictures, onProfile, children } = props
  const { rack, board, log } = view
  const last = log.at(-1)
  const finished = view.status === 'finished'
  /** Online, tiles can be tried out while waiting, but not played. */
  const canMove = view.turn === view.player && !busy

  const [revealed, setRevealed] = useState(!shared)
  const [order, setOrder] = useState(() => rack.map((_, index) => index))
  const [pending, setPending] = useState<Pending[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  /** Rack places marked for exchange, or null when not exchanging. */
  const [marked, setMarked] = useState<number[] | null>(null)
  const [blankAt, setBlankAt] = useState<Omit<Pending, 'letter' | 'blank'> | null>(null)
  const [passing, setPassing] = useState(false)
  const [drag, setDrag] = useState<{ index: number; x: number; y: number } | null>(null)
  const justDragged = useRef(false)

  const put = (tile: Pending) => {
    play('place')
    // Moving a tile, or covering another pending one, sends the old one back.
    setPending((all) => [
      ...all.filter((p) => p.index !== tile.index && !(p.row === tile.row && p.col === tile.col)),
      tile,
    ])
  }

  const place = (index: number, row: number, col: number) => {
    if (board[row]![col]) return
    setSelected(null)
    const current = pending.find((p) => p.index === index)
    if (current) put({ ...current, row, col })
    else if (rack[index] === BLANK) setBlankAt({ index, row, col })
    else put({ index, row, col, letter: rack[index]!, blank: false })
  }

  const recall = (index: number) => setPending((all) => all.filter((p) => p.index !== index))

  const clickSquare = (row: number, col: number) => {
    if (justDragged.current) return
    const here = pending.find((p) => p.row === row && p.col === col)
    if (selected !== null) place(selected, row, col)
    else if (here) recall(here.index)
  }

  const clickRackTile = (index: number) => {
    if (justDragged.current) return
    if (marked) setMarked(marked.includes(index) ? marked.filter((i) => i !== index) : [...marked, index])
    else setSelected(selected === index ? null : index)
  }

  const startDrag = (event: ReactPointerEvent, index: number) => {
    if (event.button !== 0 || marked) return
    const { clientX, clientY, pointerId } = event
    let dragging = false
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      dragging ||= Math.hypot(e.clientX - clientX, e.clientY - clientY) > DRAG_DISTANCE
      if (dragging) setDrag({ index, x: e.clientX, y: e.clientY })
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setDrag(null)
      if (!dragging || e.type === 'pointercancel') return
      // The browser may still send a click for this gesture.
      justDragged.current = true
      setTimeout(() => (justDragged.current = false))
      const under = document.elementFromPoint(e.clientX, e.clientY)
      const square = under?.closest<HTMLElement>('[data-row]')
      if (square) place(index, Number(square.dataset.row), Number(square.dataset.col))
      else if (under?.closest('.rack')) recall(index)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  const placements = pending.map(({ row, col, letter, blank }) => ({ row, col, letter, blank }))
  const preview = pending.length > 0 ? evaluatePlay(board, placements, isPlayable, usedWords(log)) : null
  const unknown = preview?.ok === false && preview.error.code === 'unknown-words' ? preview.error.words : null
  const onBoard = new Set(pending.map((p) => p.index))
  const dragged = drag && {
    ...drag,
    tile: pending.find((p) => p.index === drag.index) ?? {
      letter: rack[drag.index]!,
      blank: rack[drag.index] === BLANK,
    },
  }

  return (
    <main className="table">
      <BoardView
        board={board}
        pending={pending}
        lastSquares={last?.squares ?? []}
        // Only the words that are wrong, or the whole play if it is misplaced.
        invalid={preview?.ok !== false ? [] : 'squares' in preview.error ? preview.error.squares : pending}
        draggedIndex={drag?.index ?? null}
        canPlace={selected !== null || drag !== null}
        onSquare={clickSquare}
        onTilePointerDown={startDrag}
      />

      <ScorePanel
        view={view}
        names={names}
        clock={clock}
        ratings={ratings}
        speech={speech}
        chat={chat}
        pictures={pictures}
        onProfile={onProfile}
        onResign={onResign}
        onNewGame={onNewGame}
      />

      <section className="hand" aria-label={text.rack}>
        {finished ? (
          <div className="cover">
            <h2>{view.winner === null ? text.draw : names.winner(view.winner)}</h2>
            <p>
              {last?.type === 'resign'
                ? names.resigned(last.player)
                : last?.type === 'timeout'
                  ? names.timedOut(last.player)
                  : text.finalNote}
            </p>
            {resultNote && <p>{resultNote}</p>}
            {rematchOffered && <p role="status">{text.rematchOffered}</p>}
            {problem && <p role="alert">{problem}</p>}
            <button className="button primary" disabled={busy} onClick={onRematch}>
              {rematchLabel ?? text.rematch}
            </button>
          </div>
        ) : !revealed ? (
          <div className="cover">
            <h2>{names.turn(view.turn)}</h2>
            <p>{text.handOver}</p>
            <button className="button primary" autoFocus onClick={() => setRevealed(true)}>
              {text.reveal}
            </button>
          </div>
        ) : (
          <>
            <p
              className={`status ${problem ? 'bad' : preview ? (preview.ok ? 'good' : 'bad') : ''}`}
              role="status"
            >
              {problem ? (
                problem
              ) : marked ? (
                text.pickExchange
              ) : !preview ? (
                view.turn === view.player ? text.hint : names.thinking
              ) : preview.ok ? (
                <>
                  <span>{preview.words.map((w) => w.word).join(', ')}</span>
                  <strong>{text.points(preview.score)}</strong>
                </>
              ) : (
                describeError(preview.error)
              )}
            </p>

            <div className="rack">
              {order.map((index) => {
                const away = onBoard.has(index) || drag?.index === index || blankAt?.index === index
                const tile = rack[index]!
                return away ? (
                  <span key={index} className="slot" />
                ) : (
                  <button
                    key={index}
                    className="tile"
                    aria-label={text.tile(tile, tile === BLANK)}
                    aria-pressed={marked ? marked.includes(index) : selected === index}
                    onClick={() => clickRackTile(index)}
                    onPointerDown={(event) => startDrag(event, index)}
                  >
                    <TileFace letter={tile} blank={tile === BLANK} />
                  </button>
                )
              })}
            </div>

            {marked ? (
              <div className="actions">
                <button
                  className="button primary"
                  disabled={!canMove || marked.length === 0}
                  onClick={() => onMove({ type: 'exchange', tiles: marked.map((index) => rack[index]!) })}
                >
                  {text.exchangeCount(marked.length)}
                </button>
                <button className="button" onClick={() => setMarked(null)}>
                  {text.cancel}
                </button>
              </div>
            ) : (
              <div className="actions">
                <button
                  className="button primary"
                  disabled={!canMove || !preview?.ok}
                  onClick={() => onMove({ type: 'play', placements })}
                >
                  {text.play}
                </button>
                {pending.length > 0 ? (
                  <button className="button" onClick={() => setPending([])}>
                    {text.recall}
                  </button>
                ) : (
                  <button
                    className="button"
                    onClick={() => setOrder(shuffle(order.map(String), Math.random).map(Number))}
                  >
                    {text.shuffle}
                  </button>
                )}
                <button
                  className="button"
                  disabled={!canMove || view.bagCount < RACK_SIZE}
                  onClick={() => {
                    setPending([])
                    setSelected(null)
                    setMarked([])
                  }}
                >
                  {text.exchange}
                </button>
                <button className="button" disabled={!canMove} onClick={() => setPassing(true)}>
                  {text.pass}
                </button>
              </div>
            )}
          </>
        )}
        <footer className="extras">
          {children}
          {onlineEnabled && <ReportWord suggestion={unknown?.[0]} isPlayable={isPlayable} />}
          <HowTo />
          <SoundToggle />
          <Credits />
        </footer>
      </section>

      {dragged && (
        <span className="tile ghost" style={{ left: dragged.x, top: dragged.y }} aria-hidden>
          <TileFace letter={dragged.tile.letter} blank={dragged.tile.blank} />
        </span>
      )}

      {blankAt && (
        <Dialog title={text.chooseLetter} onClose={() => setBlankAt(null)}>
          <div className="letters">
            {ALPHABET.map((letter) => (
              <button
                key={letter}
                className="tile"
                onClick={() => {
                  put({ ...blankAt, letter, blank: true })
                  setBlankAt(null)
                }}
              >
                {letter}
              </button>
            ))}
          </div>
        </Dialog>
      )}

      {passing && (
        <Confirm
          title={text.confirmPass}
          action={text.pass}
          onConfirm={() => onMove({ type: 'pass' })}
          onClose={() => setPassing(false)}
        />
      )}
    </main>
  )
}
