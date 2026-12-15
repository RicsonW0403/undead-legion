/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { createApi } from './server/api.ts'
import { databaseUrl } from './server/db.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

/** Serves /api from the dev server, so `npm run dev` is all you need (platform mode when .env configures it). */
function gameApi(env: Record<string, string>): Plugin {
  return {
    name: 'game-api',
    configureServer(server) {
      const api = createApi({
        databaseUrl: databaseUrl(env),
        platformUrl: env.PLATFORM_URL || undefined,
        platformKey: env.PLATFORM_GAME_KEY || undefined,
        adminServiceKey: env.ADMIN_SERVICE_KEY || undefined,
      })
      // A dev-server restart creates a new API; stop this one's retry sweep and database first.
      server.httpServer?.once('close', () => void api.close())
      server.middlewares.use((req, res, next) => {
        api(req, res).then((handled) => handled || next(), next)
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Loaded without a prefix filter so secrets reach the server only;
  // Vite exposes nothing but VITE_* variables to the browser bundle.
  const env = loadEnv(mode, root, '')
  return {
    plugins: [...(process.env.VITEST ? [] : [gameApi(env)])],
    server: { port: 5178, strictPort: true, watch: { ignored: ['**/.claude/**'] } },
    worker: { format: 'es' },
    build: { assetsInlineLimit: 0, rollupOptions: { input: { main: root + 'index.html', admin: root + 'admin.html' } } },
    test: {
      environment: 'node',
      exclude: ['**/node_modules/**', '.claude/**'],
      globalSetup: ['tests/global-setup.ts'],
      testTimeout: 30_000,
      hookTimeout: 60_000,
    },
  }
})
