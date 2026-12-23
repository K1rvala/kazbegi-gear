import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

export default defineConfig({
  testDir: 'e2e/local',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    // Installed only where the tests run automatically; elsewhere set ALL_BROWSERS=1.
    ...(process.env.CI || process.env.ALL_BROWSERS
      ? [
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
          { name: 'safari', use: { ...devices['Desktop Safari'] } },
          { name: 'iphone', use: { ...devices['iPhone 15'] } },
        ]
      : []),
  ],
  webServer: {
    // Empty values override .env.local: these tests cover the build without online play.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
    command: `npm run build && npx vite preview --port ${PORT} --strictPort --bypass-lock`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
  },
})
