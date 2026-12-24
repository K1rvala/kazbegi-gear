import type { Move } from '../game/game.ts'
import type { SessionView } from '../game/session.ts'
import type { Picture } from './pictures.ts'

/** Choices of time for one turn, in seconds; null for no limit. */
export const TURN_LIMITS = [180, 600, 86_400, null] as const
export type TurnLimit = (typeof TURN_LIMITS)[number]

/** Choices for a ranked game: both players there now, or whenever they have time. */
export const RANKED_LIMITS = [180, 86_400] as const
export type RankedLimit = (typeof RANKED_LIMITS)[number]

/** Each player's first turn is not timed, as they may not know yet that the game has begun. Not so in ranked games. */
export const UNTIMED_TURNS = 2

/** How long after the time is up a move still counts, to make up for a slow connection. */
export const GRACE_MS = 2000

export const MAX_NAME_LENGTH = 20

/** Whether a reported word is missing from the list, or should not be on it. */
export type ReportKind = 'missing' | 'wrong'

/** Where to send a browser's notifications, as in PushSubscription.toJSON(). */
export interface PushTarget {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

/** All that players can say to each other, so that nobody needs to watch over it. */
export const MESSAGES = ['hello', 'luck', 'nice', 'wow', 'thanks', 'oops', 'thinking', 'gg'] as const
export type Message = (typeof MESSAGES)[number]

/** What a notification tells the player. Their browser turns it into text. */
export interface PushMessage {
  /** Missing if it is not about a game. */
  game?: string
  event: 'turn' | 'joined' | 'over' | 'rematch' | 'matched' | 'challenge' | 'friend'
}

/** A request about one game. The answer is the game. */
export type GameRequest =
  | { action: 'create'; turnSeconds: TurnLimit }
  | { action: 'join'; id: string }
  | { action: 'get'; id: string }
  /** `version` is the one the player saw, so a move cannot land on a changed game. */
  | { action: 'move'; id: string; version: number; move: Move }
  /** Starts another game between the players of a finished one, or opens it if it exists. */
  | { action: 'rematch'; id: string }
  | { action: 'say'; id: string; message: Message }
  /** Starts a game with a friend. */
  | { action: 'challenge'; name: string; turnSeconds: TurnLimit }

/** A request about anything else. The answer is in `Answer`. */
export type OtherRequest =
  | { action: 'report'; word: string; kind: ReportKind }
  | { action: 'notify'; target: PushTarget }
  | { action: 'standing' }
  | { action: 'set-name'; name: string }
  /** Repeat every few seconds while waiting. */
  | { action: 'seek'; turnSeconds: RankedLimit }
  | { action: 'stop-seeking' }
  | { action: 'friends' }
  /** Asks someone to be friends, or accepts if they have asked. */
  | { action: 'add-friend'; name: string }
  /** Also turns down a request, or takes one back. */
  | { action: 'remove-friend'; name: string }
  /** Anyone who plays may look at anyone else. */
  | { action: 'profile'; name: string }
  | { action: 'set-picture'; picture: Picture | null }
  | { action: 'delete-account' }

export interface Profile {
  name: string
  picture: Picture | null
  rating: number
  wins: number
  losses: number
  draws: number
}

/** All games against people, friendly ones too. */
export interface Statistics {
  games: number
  wins: number
  streak: number
  bestStreak: number
  bestScore: number
  /** The words of the best move; null if the player never made one. */
  bestMove: string | null
  bestMovePoints: number
}

/** What a player's page shows. */
export interface PlayerProfile extends Profile {
  /** Among those who have played a ranked game; null for the others. */
  place: number | null
  /** When the player joined, as an ISO date. */
  since: string
  statistics: Statistics | null
  /** What the player is to the one who looks. */
  friendship: 'me' | 'none' | Friend['state']
  /** Results of the one who looks against this player; null if they never met. */
  versus: { wins: number; losses: number; draws: number } | null
}

export interface Friend {
  name: string
  picture: Picture | null
  rating: number
  /** `asked`: by this player. `asks`: this player should answer. */
  state: 'friend' | 'asked' | 'asks'
}

/** A player's place among the others. */
export interface Standing {
  /** Null until the player has chosen a name. */
  profile: Profile | null
  leaders: { place: number; name: string; picture: Picture | null; rating: number; me: boolean }[]
  /** What the player is waiting for, if anything. */
  seeking: RankedLimit | null
  /** How many players ask to be friends. */
  requests: number
}

export type Answer<R extends GameRequest | OtherRequest> = R extends GameRequest
  ? OnlineGame
  : R extends { action: 'standing' | 'set-name' }
    ? Standing
    : R extends { action: 'seek' }
      ? { game: string | null }
      : R extends { action: 'friends' | 'add-friend' | 'remove-friend' }
        ? { friends: Friend[] }
        : R extends { action: 'profile' }
          ? PlayerProfile
          : { done: true }

export interface Said {
  message: Message
  at: number
}

export interface OnlineGame {
  id: string
  /** Goes up by one with every change. */
  version: number
  /** Whether both players are in. */
  full: boolean
  /** What the players call themselves; null for a seat still free. */
  names: readonly [string | null, string | null]
  pictures: readonly [Picture | null, Picture | null]
  /** Null in a friendly game. */
  ranked: {
    /** At the start of the game. */
    ratings: readonly [number, number]
    /** Points won or lost, once the game is over. */
    changes: readonly [number, number] | null
  } | null
  /** What each player said last, until the other one has moved. `at` is in milliseconds. */
  said: readonly [Said | null, Said | null]
  /** The next game between the same players, once one of them has asked for it. */
  next: string | null
  /** Null without a time limit. */
  clock: {
    turnSeconds: number
    /** Time left when the server answered, or null while the clock is not running. */
    remainingMs: number | null
  } | null
  view: SessionView
}

export type ErrorCode =
  | 'bad-request'
  | 'signed-out'
  | 'not-found'
  /** The game has two other players. */
  | 'game-full'
  | 'stale'
  | 'illegal-move'
  | 'too-many-games'
  | 'too-many-reports'
  /** Guests, who have not signed in, cannot play. */
  | 'account-needed'
  /** The player has not chosen a name yet. */
  | 'name-needed'
  | 'name-taken'
  | 'no-such-player'
  | 'failed'
