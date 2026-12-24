import type { SupabaseClient } from '@supabase/supabase-js'
import type { Friend, OnlineGame, Profile, PushTarget, RankedLimit, Standing } from '../online/protocol.ts'
import type { OnlineSession, Store, StoredGame } from './handler.ts'

/** How long after their last sign of life someone still counts as looking for a quick game. */
const AWAY_MS = 15_000
const DAY = 86_400
const UNIQUE_VIOLATION = '23505'

/** Keeps games in Postgres. Needs a client with the service role. */
export const supabaseStore = (db: SupabaseClient): Store => {
  /** Calls a function of the database. */
  const call = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(name, args)
    if (error) throw error
    return data as T
  }

  const idOf = async (name: string) => {
    const { data, error } = await db.from('profiles').select('player').eq('name', name).maybeSingle()
    if (error) throw error
    return (data?.player as string | undefined) ?? null
  }
  /** The row of two friends, whoever asked. Both ids come from the database. */
  const between = (a: string, b: string) =>
    `and(asker.eq.${a},other.eq.${b}),and(asker.eq.${b},other.eq.${a})`

  return {
    create: ({ id, playerOne, playerTwo, session }) =>
      call('create_game', { new_id: id, player: playerOne, second_player: playerTwo, session }),

    async load(id): Promise<StoredGame | null> {
      const { data, error } = await db
        .from('games')
        .select('id, version, player_one, player_two, rating_changes, said, game_sessions(session)')
        .eq('id', id)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      const row = data as unknown as {
        id: string
        version: number
        player_one: string
        player_two: string | null
        rating_changes: [number, number] | null
        said: OnlineGame['said']
        game_sessions: { session: OnlineSession }
      }
      return {
        id: row.id,
        version: row.version,
        playerOne: row.player_one,
        playerTwo: row.player_two,
        session: row.game_sessions.session,
        ratingChanges: row.rating_changes,
        said: row.said,
      }
    },

    save: ({ id, version, playerTwo, session }) =>
      call('save_game', {
        game: id,
        expected_version: version,
        second_player: playerTwo,
        new_session: session,
      }),

    report: (player, word, kind) => call('report_word', { player, word, kind }),

    addTarget: (player, { endpoint, keys }) =>
      call('add_push_target', { player, endpoint, p256dh: keys.p256dh, auth: keys.auth }),

    async nameOf(player) {
      const { data, error } = await db.from('profiles').select('name').eq('player', player).maybeSingle()
      if (error) throw error
      return (data?.name as string | undefined) ?? null
    },

    async standing(player): Promise<Standing> {
      const [profile, queue, leaders, played, asking] = await Promise.all([
        db.from('profiles').select('name, rating, wins, losses, draws').eq('player', player).maybeSingle(),
        db.from('match_queue').select('turn_seconds, seen_at').eq('player', player).maybeSingle(),
        call<Standing['leaders']>('leaderboard', { viewer: player }),
        db.from('statistics').select().eq('player', player).maybeSingle(),
        db.from('friends').select('*', { count: 'exact', head: true }).eq('other', player).eq('accepted', false),
      ])
      if (profile.error) throw profile.error
      if (queue.error) throw queue.error
      if (played.error) throw played.error
      if (asking.error) throw asking.error
      const s = played.data
      const waiting = queue.data as { turn_seconds: RankedLimit; seen_at: string } | null
      const here = waiting && Date.parse(waiting.seen_at) > Date.now() - AWAY_MS
      return {
        profile: profile.data as Profile | null,
        leaders,
        seeking: waiting && (here || waiting.turn_seconds >= DAY) ? waiting.turn_seconds : null,
        statistics: s && {
          games: s.games,
          wins: s.wins,
          streak: s.streak,
          bestStreak: s.best_streak,
          bestScore: s.best_score,
          bestMove: s.best_move,
          bestMovePoints: s.best_move_points,
        },
        requests: asking.count ?? 0,
      }
    },

    async setName(player, name) {
      const { error } = await db.from('profiles').upsert({ player, name })
      if (error?.code === UNIQUE_VIOLATION) return false
      if (error) throw error
      return true
    },

    seek: (player, seconds, newId, session) =>
      call('find_match', { seeker: player, seconds, new_id: newId, session }),

    async stopSeeking(player) {
      const { error } = await db.from('match_queue').delete().eq('player', player)
      if (error) throw error
    },

    async say(id, seat, message) {
      await call('say', { game: id, seat, message })
    },

    friends: (player) => call<Friend[]>('friend_list', { me: player }),
    addFriend: (player, name) => call('add_friend', { me: player, friend_name: name }),

    async removeFriend(player, name) {
      const friend = await idOf(name)
      if (!friend) return
      const { error } = await db.from('friends').delete().or(between(player, friend))
      if (error) throw error
    },

    async friendId(player, name) {
      const friend = await idOf(name)
      if (!friend) return null
      const { data, error } = await db
        .from('friends').select('accepted').eq('accepted', true).or(between(player, friend)).maybeSingle()
      if (error) throw error
      return data && friend
    },

    async openRanked(player) {
      const { data, error } = await db
        .from('games')
        .select('id')
        .eq('ranked', true)
        .eq('finished', false)
        // `player` comes from a checked token, not from the request.
        .or(`player_one.eq.${player},player_two.eq.${player}`)
      if (error) throw error
      return (data as { id: string }[]).map(({ id }) => id)
    },

    async deleteAccount(player) {
      const { error } = await db.auth.admin.deleteUser(player)
      if (error) throw error
    },
  }
}

export async function pushTargets(db: SupabaseClient, player: string): Promise<PushTarget[]> {
  const { data, error } = await db.from('push_targets').select('endpoint, p256dh, auth').eq('player', player)
  if (error) throw error
  return (data as { endpoint: string; p256dh: string; auth: string }[]).map(
    ({ endpoint, p256dh, auth }) => ({ endpoint, keys: { p256dh, auth } }),
  )
}

export async function removeTarget(db: SupabaseClient, endpoint: string) {
  const { error } = await db.from('push_targets').delete().eq('endpoint', endpoint)
  if (error) throw error
}
