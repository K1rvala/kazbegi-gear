// Entry point of the `game` Edge Function. `npm run build-function` bundles it,
// with the rules engine and the word list, into supabase/functions/game/index.js.
import { createClient } from '@supabase/supabase-js'
import wordList from '../../public/words.txt?raw'
import { wordFinder } from '../game/deal.ts'
import { handle, type Reply } from './handler.ts'
import { supabaseStore } from './store.ts'

declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (request: Request) => Promise<Response>): void
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const words = new Set(wordList.trim().split('\n'))
const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)
const context = {
  store: supabaseStore(admin),
  isPlayable: (word: string) => words.has(word),
  canFormWord: wordFinder(words),
  // Tiles must not be guessable, so Math.random is not good enough here.
  random: () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32,
  now: Date.now,
}

async function respond(request: Request): Promise<Reply> {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? ''
  const { data } = await admin.auth.getUser(token)
  if (!data.user) return { status: 401, body: { error: 'signed-out' } }
  const input: unknown = await request.json().catch(() => null)
  return handle(input, data.user.id, context)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const { status, body } = await respond(request).catch((error: unknown): Reply => {
    console.error(error)
    return { status: 500, body: { error: 'failed' } }
  })
  return Response.json(body, { status, headers: CORS })
})
