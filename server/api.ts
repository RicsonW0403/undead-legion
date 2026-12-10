// The /api handler: the status check, and (with a database) the player API. Opens the database,
// creates the tables and runs the sweep that retries spins left waiting on the wallet.
// Without DATABASE_URL, PLATFORM_URL and PLATFORM_GAME_KEY the page runs in local mode (the browser
// alone) and the player routes answer 503.
//
//   GET  /api/status    { platform: boolean, hub?: string }   platform: a database and a platform wallet
//                                                          are configured; hub: PLATFORM_URL
//   POST /api/session   { launch } → { token, player: { id, name }, balance }   404 bad_launch, 502 unreachable
//   /api/legion/*       player routes (x-session-token, 401 no_session without a live session); see legion-api.ts
//   /api/admin/*        admin routes (x-admin-key + x-admin-email + x-admin-role, Contract 3); see admin-api.ts
//
// Errors are { error, code? } with the HTTP status.

import { randomInt } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createAdminApi } from './admin-api.ts'
import type { ApiHandler } from './app.ts'
import { connect, migrate, type Sql } from './db.ts'
import { HttpError, errorBody, readJson, requireJson, send } from './http.ts'
import { createLegionApi } from './legion-api.ts'
import { createPlatform, type Platform } from './platform-client.ts'
import { createRulesStore } from './rules-store.ts'
import { createSessions, type Sessions } from './sessions.ts'
import { createSpins, type Spins } from './spins.ts'
import type { Draw } from './legion-rules.ts'

export interface ApiOptions {
  databaseUrl?: string
  /** game-hub's platform (PLATFORM_URL) holding the wallet, and this game's key there (PLATFORM_GAME_KEY). */
  platformUrl?: string
  platformKey?: string
  /** ADMIN_SERVICE_KEY: game-hub's Medusa admin calls /api/admin/* with it (Contract 3). */
  adminServiceKey?: string
  /** Tests only: the random source. Default crypto.randomInt. */
  randInt?: (n: number) => number
  /** Tests only: the round's draw (labelled). Default: randInt, ignoring the label. */
  draw?: Draw
  /** Tests only: the draw that lays out the reels (recorded rounds only). Default: randInt. */
  reelDraw?: Draw
  /** How often spins left waiting on the wallet are retried, in ms (default 60_000, and once at start; 0 = never). */
  sweepMs?: number
  ipOf?: (req: IncomingMessage) => string
  log?: (...a: unknown[]) => void
}

export type Api = ApiHandler & {
  ready: Promise<void>
  close(): Promise<void>
  /** Settle every spin waiting on the wallet now (what the sweep does). */
  settlePending(): Promise<void>
}

export function createApi(opts: ApiOptions): Api {
  const log = opts.log ?? ((...a: unknown[]) => console.log(...a))
  const platformUrl = opts.platformUrl?.replace(/\/+$/, '') || undefined
  let sql: Sql | null = null
  let error: string | null = opts.databaseUrl ? null : 'DATABASE_URL is not set'
  const platform: Platform | null = platformUrl && opts.platformKey ? createPlatform({ url: platformUrl, key: opts.platformKey }) : null
  let sessions: Sessions | null = null
  let spins: Spins | null = null
  let legionApi: ReturnType<typeof createLegionApi> | null = null
  let adminApi: ReturnType<typeof createAdminApi> | null = null
  let closed = false
  let timer: ReturnType<typeof setInterval> | null = null
  let sweeping: Promise<void> | null = null
  const sweepMs = opts.sweepMs ?? 60_000
  const randInt = opts.randInt ?? ((n: number) => randomInt(n))

  /** One sweep at a time; a tick while one runs is skipped. Never throws. */
  function sweep(): Promise<void> {
    if (!spins || closed) return Promise.resolve()
    if (sweeping) return sweeping
    sweeping = spins
      .settlePending()
      .catch((err) => log('[sweep] failed:', err))
      .finally(() => (sweeping = null))
    return sweeping
  }

  // A database that can't be reached at start (a Neon outage) is tried again every 10 s; meanwhile
  // /api/status answers 503, so the host's health check sees it.
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  async function start(): Promise<void> {
    retryTimer = null
    if (!opts.databaseUrl || closed) return
    const db = connect(opts.databaseUrl)
    try {
      await migrate(db)
      sql = db
      const rules = createRulesStore(db)
      adminApi = createAdminApi({ rules, serviceKey: opts.adminServiceKey })
      if (platform) {
        sessions = createSessions(db, platform, log)
        spins = createSpins({ sql: db, platform, rules, draw: opts.draw ?? ((n) => randInt(n)), reelDraw: opts.reelDraw ?? ((n) => randInt(n)), log })
        legionApi = createLegionApi({ spins, rules })
        if (sweepMs > 0 && !closed) {
          void sweep() // spins a previous server left waiting
          timer = setInterval(sweep, sweepMs)
          timer.unref()
        }
      } else log(`[api] ${[platformUrl ? '' : 'PLATFORM_URL', opts.platformKey ? '' : 'PLATFORM_GAME_KEY'].filter(Boolean).join(' and ')} not set: not in platform mode (the page runs in local mode)`)
      error = null
    } catch (err) {
      error = String(err instanceof Error ? err.message : err).replaceAll(opts.databaseUrl, '<DATABASE_URL>')
      log(`[api] could not start (trying again in 10 s): ${error}`)
      sql = null
      spins = null
      legionApi = null
      adminApi = null
      await db.end({ timeout: 1 }).catch(() => {})
      if (!closed) {
        retryTimer = setTimeout(() => void start(), 10_000)
        retryTimer.unref()
      }
    }
  }
  if (!opts.databaseUrl) log('[api] DATABASE_URL is not set: the game runs in the browser only (local mode)')
  const ready = start()

  // Configured, as the plan defines it: a database that failed to start doesn't flip a real site into
  // the demo-coins game; its player routes answer 503 no_database instead.
  const platformOn = () => Boolean(opts.databaseUrl && platform)

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    let url: URL
    try {
      url = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      return false // the static handler answers 400
    }
    if (!url.pathname.startsWith('/api/')) return false
    try {
      await ready
      if (req.method === 'GET' && url.pathname === '/api/status') {
        if (opts.databaseUrl && !sql) return send(res, 503, { platform: platformOn(), ...(platformOn() ? { hub: platformUrl } : {}), database: false }), true
        return send(res, 200, platformOn() ? { platform: true, hub: platformUrl } : { platform: false }), true
      }
      requireJson(req)
      if (!sql) throw new HttpError(503, error ?? 'Starting up', 'no_database')
      const path = url.pathname
      if (path.startsWith('/api/admin/')) {
        if (!opts.adminServiceKey || !adminApi) throw new HttpError(404, 'Not found')
        if (await adminApi.handle(req, res, url)) return true
      }
      if (path === '/api/session' || path.startsWith('/api/legion/')) {
        if (!sessions || !spins || !legionApi) throw new HttpError(503, 'No platform wallet is configured: play in local mode', 'no_platform')
        if (path === '/api/session') {
          if (req.method !== 'POST') throw new HttpError(405, 'Use POST')
          const body = await readJson(req, 2_000)
          const started = await sessions.start(body.launch)
          spins.remember(started.player.id, started.balance)
          return send(res, 200, started), true
        }
        const raw = req.headers['x-session-token']
        const player = await sessions.playerOf(typeof raw === 'string' ? raw : undefined)
        if (!player) throw new HttpError(401, 'Open Undead Legion from the games site', 'no_session')
        if (await legionApi.handle(req, res, url, player)) return true
      }
      return send(res, 404, { error: 'Not found' }), true
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, errorBody(err)), true
      log('[api]', err)
      if (!res.headersSent) send(res, 500, { error: 'Server error' })
      else res.end()
      return true
    }
  }

  return Object.assign(handle, {
    ready,
    settlePending: async () => {
      await ready
      await spins?.settlePending()
    },
    async close() {
      closed = true
      await ready.catch(() => {})
      if (retryTimer) clearTimeout(retryTimer)
      if (timer) clearInterval(timer)
      await sweeping
      await spins?.idle()
      await sql?.end({ timeout: 5 })
      sql = null
    },
  })
}
