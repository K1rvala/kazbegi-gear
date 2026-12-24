import { emptyBoard, type Board, type Placement } from './board.ts'
import type { CanFormWord } from './deal.ts'
import { evaluatePlay, RACK_SIZE, type PlayError, type ScoredWord } from './play.ts'
import { BLANK, fullBag, shuffle, tileValue, type Random, type Tile } from './tiles.ts'

/** The game ends after this many turns in a row without points. */
export const MAX_SCORELESS_TURNS = 6

export type PlayerIndex = 0 | 1

export interface Player {
  rack: readonly Tile[]
  score: number
}

/**
 * The whole game as plain JSON. It includes both racks and the bag, so an
 * online game must not send it to the players as it is.
 */
export interface GameState {
  board: Board
  bag: readonly Tile[]
  players: readonly [Player, Player]
  turn: PlayerIndex
  scorelessTurns: number
  status: 'playing' | 'finished'
  /** Set once finished; null while playing and for a draw. */
  winner: PlayerIndex | null
}

export type Move =
  | { type: 'play'; placements: readonly Placement[] }
  | { type: 'exchange'; tiles: readonly Tile[] }
  | { type: 'pass' }
  /** The only move a player may also make in the opponent's turn. */
  | { type: 'resign' }

export type MoveError =
  | PlayError
  | { code: 'game-over' }
  | { code: 'not-your-turn' }
  | { code: 'not-on-rack' }
  | { code: 'bag-too-small' }

export type MoveResult =
  /** `words` and `score` describe this move, before any end-of-game adjustment. */
  | { ok: true; state: GameState; words: ScoredWord[]; score: number }
  | { ok: false; error: MoveError }

/** Stops a word list that fits no rack from dealing for ever. Real games need a deal or two. */
const MAX_DEALS = 10_000

/** Deals until both players can form a word with their first rack. */
export function newGame(
  random: Random = Math.random,
  canFormWord: CanFormWord = () => true,
): GameState {
  let tiles = shuffle(fullBag(), random)
  const isFair = () =>
    canFormWord(tiles.slice(0, RACK_SIZE)) && canFormWord(tiles.slice(RACK_SIZE, 2 * RACK_SIZE))
  // Dealing everything again, not just one rack, keeps all fair deals equally likely.
  for (let deals = 1; deals < MAX_DEALS && !isFair(); deals++) tiles = shuffle(fullBag(), random)
  return {
    board: emptyBoard(),
    players: [
      { rack: tiles.slice(0, RACK_SIZE), score: 0 },
      { rack: tiles.slice(RACK_SIZE, 2 * RACK_SIZE), score: 0 },
    ],
    bag: tiles.slice(2 * RACK_SIZE),
    turn: 0,
    scorelessTurns: 0,
    status: 'playing',
    winner: null,
  }
}

/** Applies a move and returns the new state. Never changes the state passed in. */
export function applyMove(
  state: GameState,
  player: PlayerIndex,
  move: Move,
  isPlayable: (word: string) => boolean,
  random: Random = Math.random,
  usedWords?: ReadonlySet<string>,
): MoveResult {
  if (state.status === 'finished') return { ok: false, error: { code: 'game-over' } }
  if (move.type === 'resign') return { ok: true, state: forfeit(state, player), words: [], score: 0 }
  if (player !== state.turn) return { ok: false, error: { code: 'not-your-turn' } }
  const { rack } = state.players[player]

  if (move.type === 'pass') return finishTurn(state, { rack, bag: state.bag })

  if (move.type === 'exchange') {
    if (move.tiles.length === 0) return { ok: false, error: { code: 'no-tiles' } }
    if (state.bag.length < RACK_SIZE) return { ok: false, error: { code: 'bag-too-small' } }
    const kept = removeTiles(rack, move.tiles)
    if (!kept) return { ok: false, error: { code: 'not-on-rack' } }
    // Draw before returning the old tiles, so none of them can come straight back.
    const drawn = refill(kept, state.bag)
    return finishTurn(state, {
      rack: drawn.rack,
      bag: shuffle([...drawn.bag, ...move.tiles], random),
    })
  }

  const used = move.placements.map((p) => (p.blank ? BLANK : p.letter))
  const kept = removeTiles(rack, used)
  if (!kept) return { ok: false, error: { code: 'not-on-rack' } }
  const play = evaluatePlay(state.board, move.placements, isPlayable, usedWords)
  if (!play.ok) return play
  return finishTurn(state, { ...refill(kept, state.bag), board: play.board, play })
}

/** Ends the game as a loss for `player`, whatever the scores, which stay as they are. */
export const forfeit = (state: GameState, player: PlayerIndex): GameState => ({
  ...state,
  status: 'finished',
  winner: player === 0 ? 1 : 0,
})

interface Turn {
  rack: readonly Tile[]
  bag: readonly Tile[]
  board?: Board
  play?: { words: ScoredWord[]; score: number }
}

function finishTurn(state: GameState, turn: Turn): MoveResult {
  const { words, score } = turn.play ?? { words: [], score: 0 }
  const player = state.turn
  const other: PlayerIndex = player === 0 ? 1 : 0
  const mover: Player = { rack: turn.rack, score: state.players[player].score + score }
  const next: GameState = {
    ...state,
    board: turn.board ?? state.board,
    bag: turn.bag,
    players: player === 0 ? [mover, state.players[1]] : [state.players[0], mover],
    turn: other,
    scorelessTurns: score > 0 ? 0 : state.scorelessTurns + 1,
  }
  const over = mover.rack.length === 0 || next.scorelessTurns >= MAX_SCORELESS_TURNS
  return { ok: true, state: over ? finishGame(next) : next, words, score }
}

/** Players lose the value of their unused tiles; one who used them all gains the opponent's. */
function finishGame(state: GameState): GameState {
  const [a, b] = state.players
  const leftA = rackValue(a.rack)
  const leftB = rackValue(b.rack)
  const scoreA = a.score - leftA + (a.rack.length === 0 ? leftB : 0)
  const scoreB = b.score - leftB + (b.rack.length === 0 ? leftA : 0)
  return {
    ...state,
    players: [
      { ...a, score: scoreA },
      { ...b, score: scoreB },
    ],
    status: 'finished',
    winner: scoreA === scoreB ? null : scoreA > scoreB ? 0 : 1,
  }
}

const rackValue = (rack: readonly Tile[]) => rack.reduce((sum, tile) => sum + tileValue(tile), 0)

function refill(rack: readonly Tile[], bag: readonly Tile[]) {
  const count = RACK_SIZE - rack.length
  return { rack: [...rack, ...bag.slice(0, count)], bag: bag.slice(count) }
}

/** The rack without the given tiles, or null if it does not hold them all. */
function removeTiles(rack: readonly Tile[], tiles: readonly Tile[]): Tile[] | null {
  const rest = [...rack]
  for (const tile of tiles) {
    const index = rest.indexOf(tile)
    if (index < 0) return null
    rest.splice(index, 1)
  }
  return rest
}
