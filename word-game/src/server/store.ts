import type { SupabaseClient } from '@supabase/supabase-js'
import type { Session } from '../game/session.ts'
import type { Store, StoredGame } from './handler.ts'

/** Keeps games in Postgres. Needs a client with the service role. */
export const supabaseStore = (db: SupabaseClient): Store => ({
  async create(player, session) {
    const { data, error } = await db.rpc('create_game', { player, session })
    if (error) throw error
    return data === null
      ? null
      : { id: data as string, version: 0, playerOne: player, playerTwo: null, session }
  },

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
      game_sessions: { session: Session }
    }
    return {
      id: row.id,
      version: row.version,
      playerOne: row.player_one,
      playerTwo: row.player_two,
      session: row.game_sessions.session,
    }
  },

  async save({ id, version, playerTwo, session }) {
    const { data, error } = await db.rpc('save_game', {
      game: id,
      expected_version: version,
      second_player: playerTwo,
      new_session: session,
    })
    if (error) throw error
    return data as boolean
  },
})
