import { execFileSync } from 'node:child_process'
import { defineConfig, devices } from '@playwright/test'

// These tests need the local Supabase: run `npm run supabase:start` first.
const PORT = 4174
const stack = Object.fromEntries(
  [
    ...execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' }).matchAll(
      /^(\w+)="(.*)"$/gm,
    ),
  ].map((match) => [match[1], match[2]]),
)
process.env.SUPABASE_URL = stack.API_URL
process.env.SUPABASE_PUBLISHABLE_KEY = stack.PUBLISHABLE_KEY
process.env.SUPABASE_SECRET_KEY = stack.SECRET_KEY

export default defineConfig({
  testDir: 'e2e/online',
  fullyParallel: true,
  // Every test signs in real players; the local limit is raised, but be gentle.
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    env: { VITE_SUPABASE_URL: stack.API_URL!, VITE_SUPABASE_PUBLISHABLE_KEY: stack.PUBLISHABLE_KEY! },
    command: `npx vite build --outDir node_modules/.online-build && npx vite preview --outDir node_modules/.online-build --port ${PORT} --strictPort --bypass-lock`,
    port: PORT,
    reuseExistingServer: false,
  },
})
