import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'

/**
 * The Site's API bundle: `src/server/worker.ts` (health, and 410 for the
 * retired survival routes) as one ES module for a fetch-style Worker
 * (`dist-server/worker.js`), which `scripts/package-worker.mjs` wraps with
 * the static client. No Node built-ins, nothing external, nothing from the page.
 */
export default defineConfig({
  publicDir: false,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  ssr: { target: 'webworker', noExternal: true },
  build: {
    ssr: 'src/server/worker.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'es2022',
    rolldownOptions: { output: { entryFileNames: 'worker.js', format: 'es' } },
  },
})
