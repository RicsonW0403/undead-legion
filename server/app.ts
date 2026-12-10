// The HTTP request handler: /api routes, then the built pages from dist/ (index.html, the game;
// admin.html, the stand-in admin). Kept apart from index.ts (which only listens) so tests can run
// it on a random port. Adapted from ballrace's server/app.ts.

import type { IncomingMessage, ServerResponse, Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { clientIp, hasServiceKey, send } from './http.ts'
import { createRateLimiter, type RateLimiter } from './ratelimit.ts'

/**
 * API requests per client address per minute. A spin waiting on the wallet is polled every 1.5 s at most
 * (40 a minute) and play adds a few requests a spin, so this leaves room for several players sharing one address.
 */
export const DEFAULT_RATE_LIMIT = 600

export interface AppOptions {
  /** 0 turns the limit off. */
  rateLimitPerMinute?: number
  /** Client address for rate limits (default: clientIp). */
  ipOf?: (req: IncomingMessage) => string
  /** ADMIN_SERVICE_KEY: a request carrying it (game-hub's Medusa admin, one shared address) isn't rate limited. */
  adminServiceKey?: string
  /** Platform mode: the games site's origin, allowed to frame the pages (see hubOriginOf). */
  hubOrigin?: string
}

/** The origin allowed to frame the pages: PLATFORM_URL's, but only in platform mode (a database, the URL and the game key). */
export function hubOriginOf(databaseUrl?: string, platformUrl?: string, platformKey?: string): string | undefined {
  if (!databaseUrl || !platformUrl || !platformKey) return undefined
  try {
    return new URL(platformUrl).origin
  } catch {
    return undefined
  }
}

export type ApiHandler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

/** Pages only run our own scripts and only talk to our own API. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
}

/** Request path, or null when it can't be decoded (bad percent-encoding, null byte). */
export function safePath(rawUrl: string | undefined): string | null {
  try {
    const decoded = decodeURIComponent(new URL(rawUrl ?? '/', 'http://x').pathname)
    if (decoded.includes('\0')) return null
    // normalize() resolves ".." against the leading "/", so the result never climbs above it.
    return normalize(decoded).replaceAll('\\', '/')
  } catch {
    return null
  }
}

/** The request path as the API sees it, so an absolute-form target (GET http://x/api/...) is limited too. */
function pathOf(url: string | undefined): string {
  try {
    return new URL(url ?? '/', 'http://localhost').pathname
  } catch {
    return ''
  }
}

export function createApp(api: ApiHandler, dist: string, opts: AppOptions = {}) {
  const distRoot = dist.endsWith(sep) ? dist : dist + sep
  const limit = opts.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT
  const limiter: RateLimiter = createRateLimiter({ limit: Number.isFinite(limit) ? limit : DEFAULT_RATE_LIMIT, windowMs: 60_000 })
  const frameAncestors = `frame-ancestors 'self'${opts.hubOrigin ? ' ' + opts.hubOrigin : ''}`
  const ipOf = opts.ipOf ?? ((req: IncomingMessage) => clientIp(req))

  return async function app(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v)
      // Static files are cheap and cached by browsers; only the API is limited.
      if (pathOf(req.url).startsWith('/api/') && !hasServiceKey(req, opts.adminServiceKey)) {
        const rate = limiter.take(ipOf(req))
        if (!rate.ok) {
          send(res, 429, { error: 'Too many requests. Slow down and try again shortly.', code: 'rate_limited' }, { 'Retry-After': String(rate.retryAfterSec) })
          return
        }
      }
      if (await api(req, res)) return

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405
        res.setHeader('Allow', 'GET, HEAD')
        res.end()
        return
      }
      const path = safePath(req.url)
      if (path === null) {
        res.statusCode = 400
        res.end('Bad request')
        return
      }
      // Pages: the stand-in admin at /admin, the game everywhere else.
      const page = path === '/admin' || path === '/admin/' ? 'admin.html' : 'index.html'
      const file = join(dist, path === '/' || page === 'admin.html' ? page : path)
      let body: Buffer
      let type: string
      try {
        if (!file.startsWith(distRoot)) throw new Error('outside dist')
        body = await readFile(file)
        type = TYPES[extname(file)] ?? 'application/octet-stream'
      } catch {
        try {
          body = await readFile(join(dist, page))
          type = TYPES['.html']
        } catch {
          res.statusCode = 404
          res.end('Not built yet: run npm run build')
          return
        }
      }
      if (type === TYPES['.html']) {
        res.setHeader('Content-Security-Policy', `${CSP}; ${frameAncestors}`)
        res.setHeader('Cache-Control', 'no-cache')
      } else if (path.startsWith('/assets/')) {
        // hashed build assets never change
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
      res.setHeader('Content-Type', type)
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (err) {
      // Never let one request take the process down. A client hanging up mid-request is normal.
      const code = (err as { code?: string }).code
      if (code !== 'ECONNRESET' && code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('[http]', err)
      if (!res.headersSent) res.statusCode = 500
      res.end()
    }
  }
}

/** Timeouts so slow or idle clients can't hold connections open (slowloris). */
export function hardenServer(server: Server, timeouts = { headersMs: 15_000, requestMs: 30_000 }) {
  server.headersTimeout = timeouts.headersMs
  server.requestTimeout = timeouts.requestMs
  server.keepAliveTimeout = 5_000
  server.maxHeadersCount = 100
  // A client that sends garbage gets a 400 instead of an unhandled 'clientError'.
  server.on('clientError', (_err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
    else socket.destroy()
  })
}
