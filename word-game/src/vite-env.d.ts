/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Without these two the app offers only the game on one device. */
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Optional: turns on notifications. */
  readonly VITE_PUSH_PUBLIC_KEY?: string
  /** Optional: turns on the check against bots. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
}
