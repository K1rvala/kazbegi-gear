import { execSync } from 'node:child_process'
import { defineConfig, devices } from '@playwright/test'

// These tests need the local Supabase: run `npm run supabase:start` first.
const PORT = 4174
/** The same game with the check against bots turned on. */
const CHECKED_PORT = 4175
// Any valid key will do: no test reaches a real push service.
const PUSH_PUBLIC_KEY =
  'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
const stack = Object.fromEntries(
  [
    ...execSync('npx supabase status -o env', { encoding: 'utf8' }).matchAll(
      /^(\w+)="(.*)"$/gm,
    ),
  ].map((match) => [match[1], match[2]]),
)
process.env.SUPABASE_URL = stack.API_URL
process.env.SUPABASE_PUBLISHABLE_KEY = stack.PUBLISHABLE_KEY
process.env.SUPABASE_SECRET_KEY = stack.SECRET_KEY
process.env.CHECKED_URL = `http://localhost:${CHECKED_PORT}`

const serve = (port: number, extra: Record<string, string>) => {
  const outDir = `node_modules/.online-build-${port}`
  return {
    env: {
      VITE_SUPABASE_URL: stack.API_URL!,
      VITE_SUPABASE_PUBLISHABLE_KEY: stack.PUBLISHABLE_KEY!,
      VITE_PUSH_PUBLIC_KEY: '',
      VITE_TURNSTILE_SITE_KEY: '',
      ...extra,
    },
    command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --port ${port} --strictPort --bypass-lock`,
    port,
    reuseExistingServer: false,
  }
}

export default defineConfig({
  testDir: 'e2e/online',
  fullyParallel: true,
  // Every test signs in real players; the local limit is raised, but be gentle.
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  webServer: [
    serve(PORT, { VITE_PUSH_PUBLIC_KEY: PUSH_PUBLIC_KEY }),
    serve(CHECKED_PORT, { VITE_TURNSTILE_SITE_KEY: 'test-site-key' }),
  ],
})
