// Makes the key pair that lets this game, and no one else, send its players notifications.
import { toBase64 } from '../src/server/push.ts'

const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
const publicKey = toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)

console.log(`Add to .env.local (public):

VITE_PUSH_PUBLIC_KEY=${publicKey}

Then run this, with your own email address. The private key is a secret: keep it out of git.

npx supabase secrets set PUSH_PUBLIC_KEY=${publicKey} PUSH_PRIVATE_KEY=${d} PUSH_CONTACT=mailto:you@example.com`)
