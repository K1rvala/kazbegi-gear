import { defineConfig } from 'vite'

/** Bundles the Edge Function into one file that needs nothing else to deploy. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true, target: 'webworker' },
  build: {
    ssr: 'src/server/index.ts',
    outDir: 'supabase/functions/game',
    target: 'es2023',
    rolldownOptions: { output: { entryFileNames: 'index.js' } },
  },
})
