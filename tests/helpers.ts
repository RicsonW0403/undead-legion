import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import postgres from 'postgres'
import { inject } from 'vitest'
import { createApi, type ApiOptions } from '../server/api.ts'
import { createApp, hubOriginOf } from '../server/app.ts'

export const root = resolve(import.meta.dirname, '..')

/** A new, empty database on the test Postgres. */
export async function freshDatabase(): Promise<string> {
  const base = inject('pgUrl')
  const name = `t_${randomBytes(6).toString('hex')}`
  const admin = postgres(`${base}/postgres`, { onnotice: () => {} })
  await admin.unsafe(`create database ${name}`)
  await admin.end()
  return `${base}/${name}`
}

/** The real app (API + static files) on a random local port. Logs go nowhere unless `log` is given. */
export async function startServer(opts: Partial<ApiOptions> & { rateLimitPerMinute?: number; dist?: string } = {}) {
  const { rateLimitPerMinute, dist, ...apiOpts } = opts
  // Every test request comes from 127.0.0.1; a header stands in for other addresses.
  const ipOf = opts.ipOf ?? ((req: IncomingMessage) => String(req.headers['x-test-ip'] ?? '127.0.0.1'))
  const api = createApi({ log: () => {}, ...apiOpts, ipOf })
  await api.ready
  const server: Server = createServer(createApp(api, dist ?? join(root, 'dist'), { rateLimitPerMinute: rateLimitPerMinute ?? 0, adminServiceKey: opts.adminServiceKey, ipOf, hubOrigin: hubOriginOf(opts.databaseUrl, opts.platformUrl, opts.platformKey) }))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    base,
    api,
    async close() {
      server.closeAllConnections()
      await new Promise((r) => server.close(r))
      await api.close()
    },
  }
}

/** A tiny JSON client; with a token it sends x-session-token like the page does. */
export function client(base: string, token?: string) {
  const state = { token }
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(state.token ? { 'x-session-token': state.token } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = (await res.json().catch(() => null)) as Record<string, any> | null
    return { status: res.status, json: json ?? {} }
  }
  return {
    get: (path: string, headers?: Record<string, string>) => call('GET', path, undefined, headers),
    post: (path: string, body: unknown = {}, headers?: Record<string, string>) => call('POST', path, body, headers),
    put: (path: string, body: unknown, headers?: Record<string, string>) => call('PUT', path, body, headers),
    call,
    get token() {
      return state.token
    },
    set token(v: string | undefined) {
      state.token = v
    },
  }
}

/** Waits until check() is truthy (polling), or fails after `ms`. */
export async function until<T>(check: () => Promise<T> | T, ms = 10_000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = await check()
    if (v) return v
    if (Date.now() > end) throw new Error('timed out waiting')
    await new Promise((r) => setTimeout(r, 50))
  }
}
