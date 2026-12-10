// Production server: serves the built pages from dist/, and the /api routes.
// Run `npm run build` first, then `npm start`.

import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { createApi } from './api.ts'
import { createApp, hardenServer, hubOriginOf } from './app.ts'
import { databaseUrl } from './db.ts'

const root = resolve(import.meta.dirname, '..')

try {
  process.loadEnvFile(join(root, '.env'))
} catch {
  // .env is optional when the variables come from the environment
}

const port = Number(process.env.PORT ?? 8787)

const adminServiceKey = process.env.ADMIN_SERVICE_KEY || undefined
if (adminServiceKey && adminServiceKey.length < 32) {
  console.warn(`[admin] ADMIN_SERVICE_KEY is only ${adminServiceKey.length} characters; use at least 32 random ones (e.g. openssl rand -hex 32)`)
}

const api = createApi({
  databaseUrl: databaseUrl(),
  platformUrl: process.env.PLATFORM_URL || undefined,
  platformKey: process.env.PLATFORM_GAME_KEY || undefined,
  adminServiceKey,
})

// Log instead of crashing if something slips past the request handlers.
process.on('unhandledRejection', (err) => console.error('[unhandled]', err))

const rateLimit = process.env.RATE_LIMIT_PER_MIN ? Number(process.env.RATE_LIMIT_PER_MIN) : undefined
// Check request timeouts every second (Node's default is every 30 s).
const server = createServer({ connectionsCheckingInterval: 1000 }, createApp(api, join(root, 'dist'), { rateLimitPerMinute: rateLimit, adminServiceKey, hubOrigin: hubOriginOf(databaseUrl(), process.env.PLATFORM_URL, process.env.PLATFORM_GAME_KEY) }))
hardenServer(server)
server.listen(port, () => console.log(`Undead Legion on http://localhost:${port}`))

// Deploys stop the old instance with SIGTERM: stop taking requests, let wallet calls in flight finish
// (spins left waiting on the wallet are retried by the next server), then close the database.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, () => {
    console.log(`[server] ${sig}: stopping`)
    server.close()
    server.closeAllConnections()
    api.close().finally(() => process.exit(0))
    setTimeout(() => process.exit(0), 10_000).unref()
  })
}
