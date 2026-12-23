/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Without these two the app offers only the game on one device. */
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}
