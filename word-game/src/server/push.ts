// Web Push: a message encrypted for one browser (RFC 8291) and signed by this server
// (VAPID, RFC 8292). Uses only Web Crypto, so it runs in Deno, Node and browsers.
import type { PushMessage, PushTarget } from '../online/protocol.ts'

type Bytes = Uint8Array<ArrayBuffer>

/** Made by `npm run make-push-keys`. Both keys are base64url, as push services want them. */
export interface PushKeys {
  publicKey: string
  privateKey: string
  /** A mailto: or https: address where a push service can reach whoever runs the game. */
  contact: string
}

const DAY = 86_400
const EC = { name: 'ECDH', namedCurve: 'P-256' }

const text = (value: string): Bytes => new TextEncoder().encode(value)
const join = (...parts: Bytes[]): Bytes => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}
export const fromBase64 = (value: string): Bytes =>
  Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const toBase64 = (bytes: Bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Turns a key pair in the push services' format into one that Web Crypto takes. */
export function toJwk(publicKey: string, privateKey: string): JsonWebKey {
  const point = fromBase64(publicKey)
  return {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64(point.slice(1, 33)),
    y: toBase64(point.slice(33)),
    d: privateKey,
  }
}

async function hkdf(salt: Bytes, key: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const base = await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, base, length * 8)
  return new Uint8Array(bits)
}

/** Encrypts for one browser. `pair` and `salt` must be new each time, except in tests. */
export async function encrypt(
  message: string,
  { p256dh, auth }: PushTarget['keys'],
  pair?: CryptoKeyPair,
  salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
): Promise<Bytes> {
  pair ??= (await crypto.subtle.generateKey(EC, true, ['deriveBits'])) as CryptoKeyPair
  const theirs = fromBase64(p256dh)
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) },
    pair.privateKey,
    256,
  )
  const key = await hkdf(fromBase64(auth), new Uint8Array(shared), join(text('WebPush: info\0'), theirs, ours), 32)
  const contentKey = await hkdf(salt, key, text('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, key, text('Content-Encoding: nonce\0'), 12)
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt'])
  // The 2 marks the end of the last, and here only, record.
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(text(message), new Uint8Array([2])))
  const recordSize = new Uint8Array([0, 0, 16, 0])
  return join(salt, recordSize, new Uint8Array([ours.length]), ours, new Uint8Array(sealed))
}

/** Proves to the push service who is sending. */
export async function authorization(endpoint: string, keys: PushKeys, now: number) {
  const part = (value: object) => toBase64(text(JSON.stringify(value)))
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + DAY / 2, sub: keys.contact }
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
  const key = await crypto.subtle.importKey('jwk', toJwk(keys.publicKey, keys.privateKey), algorithm, false, ['sign'])
  const signature = await crypto.subtle.sign(algorithm, key, text(unsigned))
  return `vapid t=${unsigned}.${toBase64(new Uint8Array(signature))}, k=${keys.publicKey}`
}

/** Sends a message. Returns false if the browser no longer wants any, so forget it. */
export async function push(
  target: PushTarget,
  message: PushMessage,
  keys: PushKeys,
  send: typeof fetch = fetch,
  now = Date.now(),
): Promise<boolean> {
  const response = await send(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await authorization(target.endpoint, keys, now),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(DAY),
      // A newer message about the same game replaces one not delivered yet.
      Topic: message.game?.replaceAll('-', '') ?? message.event,
    },
    body: await encrypt(JSON.stringify(message), target.keys),
    // A push service has no reason to send us elsewhere.
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404 || response.status === 410) return false
  if (!response.ok) throw new Error(`Push service answered ${response.status}`)
  return true
}
