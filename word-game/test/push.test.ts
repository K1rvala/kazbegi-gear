import { describe, expect, it } from 'vitest'
import { authorization, encrypt, fromBase64, push, toBase64, toJwk, type PushKeys } from '../src/server/push.ts'

// The worked example in RFC 8291, appendix A.
const EXAMPLE = {
  message: 'When I grow up, I want to be a watermelon',
  keys: {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  },
  publicKey: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  encrypted:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}
const keys: PushKeys = { ...EXAMPLE, contact: 'mailto:test@example.com' }
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'
const message = { game: '00000000-0000-4000-8000-000000000001', event: 'turn' } as const

const importKey = (jwk: JsonWebKey, name: string, usages: KeyUsage[]) =>
  crypto.subtle.importKey('jwk', jwk, { name, namedCurve: 'P-256' }, true, usages)

describe('web push', () => {
  it('encrypts as in the standard’s example', async () => {
    const jwk = toJwk(EXAMPLE.publicKey, EXAMPLE.privateKey)
    const { d: _, ...open } = jwk
    const pair = {
      privateKey: await importKey(jwk, 'ECDH', ['deriveBits']),
      publicKey: await importKey(open, 'ECDH', []),
    }
    const body = await encrypt(EXAMPLE.message, EXAMPLE.keys, pair, fromBase64(EXAMPLE.salt))
    expect(toBase64(body)).toBe(EXAMPLE.encrypted)
  })

  it('never encrypts the same way twice', async () => {
    const [a, b] = await Promise.all([1, 2].map(() => encrypt('x', EXAMPLE.keys)))
    expect(toBase64(a!)).not.toBe(toBase64(b!))
  })

  it('signs for the push service with the public key it names', async () => {
    const now = Date.UTC(2026, 11, 24)
    const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(await authorization(ENDPOINT, keys, now))!
    expect(k).toBe(keys.publicKey)
    const [head, claims, signature] = jwt!.split('.') as [string, string, string]
    expect(JSON.parse(atob(claims))).toEqual({
      aud: 'https://fcm.googleapis.com', exp: now / 1000 + 43_200, sub: keys.contact,
    })
    const { d: _, ...open } = toJwk(keys.publicKey, keys.privateKey)
    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' }, await importKey(open, 'ECDSA', ['verify']),
      fromBase64(signature), new TextEncoder().encode(`${head}.${claims}`),
    )
    expect(verified).toBe(true)
  })

  const answer = (status: number) => async () => new Response(null, { status })
  const target = { endpoint: ENDPOINT, keys: EXAMPLE.keys }

  it('sends what push services need', async () => {
    let request!: Request
    await push(target, message, keys, async (url, init) => {
      request = new Request(url as string, init)
      return new Response(null, { status: 201 })
    })
    expect(request.url).toBe(ENDPOINT)
    expect(request.headers.get('Content-Encoding')).toBe('aes128gcm')
    expect(request.headers.get('TTL')).toBe('86400')
    expect(request.headers.get('Topic')).toMatch(/^[\w-]{1,32}$/)
  })

  it('can be about something other than a game', async () => {
    let topic: string | null = null
    await push(target, { event: 'friend' }, keys, async (_url, init) => {
      topic = new Headers(init?.headers).get('Topic')
      return new Response(null, { status: 201 })
    })
    expect(topic).toBe('friend')
  })

  it.each([[201, true], [404, false], [410, false]])('after %i keeps the browser: %s', async (status, kept) => {
    expect(await push(target, message, keys, answer(status))).toBe(kept)
  })

  it('reports other failures', async () => {
    await expect(push(target, message, keys, answer(500))).rejects.toThrow('500')
  })
})
