import type { SupabaseClient } from '@supabase/supabase-js'
import type { PushTarget } from '../online/protocol.ts'
import type { OnlineSession, Store, StoredGame } from './handler.ts'

/** Keeps games in Postgres. Needs a client with the service role. */
export const supabaseStore = (db: SupabaseClient): Store => {
  /** Calls a function of the database. */
  const call = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(name, args)
    if (error) throw error
    return data as T
  }

  return {
    create: ({ id, playerOne, playerTwo, session }) =>
      call('create_game', { new_id: id, player: playerOne, second_player: playerTwo, session }),

    async load(id): Promise<StoredGame | null> {
      const { data, error } = await db
        .from('games')
        .select('id, version, player_one, player_two, game_sessions(session)')
        .eq('id', id)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      const row = data as unknown as {
        id: string
        version: number
        player_one: string
        player_two: string | null
        game_sessions: { session: OnlineSession }
      }
      return {
        id: row.id,
        version: row.version,
        playerOne: row.player_one,
        playerTwo: row.player_two,
        session: row.game_sessions.session,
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
