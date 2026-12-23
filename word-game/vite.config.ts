import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the build works from any folder on a server.
  base: './',
  plugins: [react()],
  test: { include: ['test/**/*.test.ts'] },
})
