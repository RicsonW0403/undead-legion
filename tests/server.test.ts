// The game server's foundation: tables, the status check, JSON-only writes, static pages, and the
// stand-in platform the other server tests run against.

import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect as tcp, type AddressInfo } from 'node:net'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp, hubOriginOf } from '../server/app.ts'
import { connect, migrate } from '../server/db.ts'
import { startFakePlatform } from './fake-platform.ts'
import { client, freshDatabase, root, startServer } from './helpers.ts'

describe('database', () => {
  it('creates the tables, and running it again is fine', async () => {
    const sql = connect(await freshDatabase())
    try {
      await migrate(sql)
      await migrate(sql)
      const rows = await sql<{ table_name: string }[]>`
        select table_name from information_schema.tables where table_name like 'legion_%' order by table_name`
      // no admin table: admins come from the hub's role headers (Contract 3)
      expect(rows.map((r) => r.table_name)).toEqual(['legion_logins', 'legion_players', 'legion_rules_revisions_v2', 'legion_spins_v2'])
      const idx = await sql<{ indexname: string }[]>`select indexname from pg_indexes where indexname = 'legion_spins_v2_player_id'`
      expect(idx).toHaveLength(1)
      const [player] = await sql<{ id: string }[]>`insert into legion_players (id, name) values (gen_random_uuid(), 'T') returning id`
      const [spin] = await sql<{ tx_ref: string; status: string; payout: number }[]>`
        insert into legion_spins_v2 (player_id, key, bet, cost, rules) values (${player.id}, 'k', 400, 400, '{}') returning tx_ref, status, payout`
      expect(spin.tx_ref).toMatch(/^[0-9a-f]{32}$/)
      expect([spin.status, spin.payout]).toEqual(['debiting', 0])
      await expect(sql`insert into legion_spins_v2 (player_id, key, bet, cost, rules) values (${player.id}, 'k', 400, 400, '{}')`).rejects.toThrow()
      await expect(sql`insert into legion_spins_v2 (player_id, key, bet, cost, rules, status) values (${player.id}, 'k2', 400, 400, '{}', 'unrevealed')`).rejects.toThrow()
      await expect(sql`insert into legion_spins_v2 (player_id, key, bet, cost, rules, buy) values (${player.id}, 'k3', 400, 400, '{}', 4)`).rejects.toThrow()
      await expect(sql`insert into legion_spins_v2 (player_id, key, bet, rules) values (${player.id}, 'k4', 400, '{}')`).rejects.toThrow()
    } finally {
      await sql.end()
    }
  })
})

describe('hubOriginOf', () => {
  it('is the platform URL\'s origin in platform mode only', () => {
    expect(hubOriginOf(undefined, 'http://hub.test', 'k')).toBeUndefined()
    expect(hubOriginOf('postgres://x', undefined, 'k')).toBeUndefined()
    expect(hubOriginOf('postgres://x', 'http://hub.test', undefined)).toBeUndefined()
    expect(hubOriginOf('postgres://x', 'not a url', 'k')).toBeUndefined()
    expect(hubOriginOf('postgres://x', 'http://hub.test:5173/some/path/', 'k')).toBe('http://hub.test:5173')
  })
})

describe('status and routing', () => {
  const closers: (() => Promise<void>)[] = []
  afterAll(async () => {
    for (const c of closers.reverse()) await c()
  })

  it('says platform: false without a platform', async () => {
    const s = await startServer({ databaseUrl: await freshDatabase() })
    closers.push(s.close)
    expect(await client(s.base).get('/api/status')).toEqual({ status: 200, json: { platform: false } })
  })

  it('says platform: false without a database', async () => {
    const fake = await startFakePlatform()
    closers.push(fake.close)
    const s = await startServer({ platformUrl: fake.url, platformKey: fake.key })
    closers.push(s.close)
    expect((await client(s.base).get('/api/status')).json).toEqual({ platform: false })
  })

  it('says platform: true and where the hub is with a database and a platform', async () => {
    const fake = await startFakePlatform()
    closers.push(fake.close)
    const s = await startServer({ databaseUrl: await freshDatabase(), platformUrl: fake.url, platformKey: fake.key })
    closers.push(s.close)
    expect(await client(s.base).get('/api/status')).toEqual({ status: 200, json: { platform: true, hub: fake.url } })
  })

  it('stays in platform mode when the configured database is down, and the player routes say 503', async () => {
    const fake = await startFakePlatform()
    closers.push(fake.close)
    const s = await startServer({ databaseUrl: 'postgres://x:x@127.0.0.1:1/x', platformUrl: fake.url, platformKey: fake.key })
    closers.push(s.close)
    const status = await client(s.base).get('/api/status')
    expect([status.status, status.json]).toEqual([503, { platform: true, hub: fake.url, database: false }])
    const me = await client(s.base).get('/api/legion/me')
    expect([me.status, me.json.code]).toEqual([503, 'no_database'])
  })

  it('answers an unknown /api path with a JSON 404', async () => {
    const s = await startServer({ databaseUrl: await freshDatabase() })
    closers.push(s.close)
    const r = await client(s.base).get('/api/x')
    expect(r.status).toBe(404)
    expect(r.json.error).toBeTruthy()
  })

  it('refuses a write that is not JSON with 415', async () => {
    const s = await startServer({ databaseUrl: await freshDatabase() })
    closers.push(s.close)
    const res = await fetch(`${s.base}/api/session`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'launch=x' })
    expect(res.status).toBe(415)
  })

  it.skipIf(!existsSync(join(root, 'dist', 'index.html')))('serves the built page at / with a CSP', async () => {
    const s = await startServer({})
    closers.push(s.close)
    const res = await fetch(`${s.base}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('content-security-policy')).toContain("connect-src 'self'")
  })

  /** A tiny built site, so these tests don't need `npm run build`. */
  async function tinyDist() {
    const dist = await mkdtemp(join(tmpdir(), 'legion-dist-'))
    await writeFile(join(dist, 'index.html'), '<!doctype html><title>t</title>')
    closers.push(() => rm(dist, { recursive: true, force: true }))
    return dist
  }

  it('in platform mode pages may be framed by the hub only', async () => {
    const fake = await startFakePlatform()
    closers.push(fake.close)
    const s = await startServer({ databaseUrl: await freshDatabase(), platformUrl: 'http://hub.test:5173/', platformKey: fake.key, dist: await tinyDist() })
    closers.push(s.close)
    const csp = (await fetch(`${s.base}/`)).headers.get('content-security-policy')
    expect(csp).toMatch(/frame-ancestors 'self' http:\/\/hub\.test:5173$/)
  })

  it('in local mode pages may not be framed by anyone else', async () => {
    // a platform URL and key without a database is still local mode: no hub origin
    const s = await startServer({ platformUrl: 'http://hub.test:5173', platformKey: 'k'.repeat(32), dist: await tinyDist() })
    closers.push(s.close)
    const csp = (await fetch(`${s.base}/`)).headers.get('content-security-policy')
    expect(csp).toMatch(/frame-ancestors 'self'$/)
  })
})

describe('the player API', () => {
  it('a session reaches /api/legion/*, an unknown route there is a 404, and none is 401 no_session', async () => {
    const fake = await startFakePlatform()
    const s = await startServer({ databaseUrl: await freshDatabase(), platformUrl: fake.url, platformKey: fake.key, sweepMs: 0 })
    try {
      const session = await client(s.base).post('/api/session', { launch: fake.launch(fake.addPlayer(1_000, 'Ann')) })
      expect((await client(s.base, session.json.token).get('/api/legion/me')).status).toBe(200)
      expect((await client(s.base, session.json.token).get('/api/legion/nothing')).status).toBe(404)
      expect((await client(s.base).get('/api/legion/me')).json.code).toBe('no_session')
    } finally {
      await s.close()
      await fake.close()
    }
  })
})

const gameHeaders = (key: string) => ({ 'content-type': 'application/json', 'x-game-id': 'undead-legion', 'x-game-key': key })

describe('rate limit', () => {
  it('limits API requests sent with an absolute-form target as well as origin-form ones', async () => {
    let apiHits = 0
    const api = async (req: any, res: any) => {
      if (!new URL(req.url ?? '/', 'http://localhost').pathname.startsWith('/api/')) return false
      apiHits++
      res.end('ok')
      return true
    }
    const server = createServer(createApp(api, '/nonexistent', { rateLimitPerMinute: 2, ipOf: () => 'same' }))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const port = (server.address() as AddressInfo).port
    const statusOf = (target: string) => new Promise<string>((resolve) => {
      const s = tcp(port, '127.0.0.1', () => s.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`))
      let buf = ''
      s.on('data', (d) => (buf += d))
      s.on('end', () => resolve(buf.split('\r\n')[0]))
    })
    try {
      const out: string[] = []
      for (let i = 0; i < 4; i++) out.push(await statusOf('http://x/api/status'))
      expect(out.map((l) => l.split(' ')[1])).toEqual(['200', '200', '429', '429'])
      expect(apiHits).toBe(2)
      // the limit is per address, shared by both forms
      expect((await statusOf('/api/status')).split(' ')[1]).toBe('429')
    } finally {
      server.close()
      server.closeAllConnections()
    }
  })
})

describe('the stand-in platform', () => {
  it('moves coins once for a repeated tx_id and says duplicate the second time', async () => {
    const fake = await startFakePlatform()
    try {
      const id = fake.addPlayer(10_000, 'Ann')
      const debit = () =>
        fetch(`${fake.url}/api/wallet/debit`, {
          method: 'POST', headers: gameHeaders(fake.key), body: JSON.stringify({ player_id: id, tx_id: 'bet:1', amount: 300, ref: 'undead legion spin 1' }),
        }).then((r) => r.json())
      expect(await debit()).toEqual({ balance_after: 9_700, duplicate: false })
      expect(await debit()).toEqual({ balance_after: 9_700, duplicate: true })
      expect(fake.balance(id)).toBe(9_700)
      expect(fake.moves).toEqual([{ kind: 'debit', txId: 'bet:1', amount: 300 }])
    } finally {
      await fake.close()
    }
  })

  it('follows the wallet contract: conflicts, balance refusals, bad keys, one-time launches', async () => {
    const fake = await startFakePlatform()
    try {
      const id = fake.addPlayer(500, 'Bo')
      const call = (path: string, body?: unknown, key = fake.key) =>
        fetch(fake.url + path, {
          method: body === undefined ? 'GET' : 'POST', headers: gameHeaders(key), body: body === undefined ? undefined : JSON.stringify(body),
        }).then(async (r) => ({ status: r.status, json: await r.json() }))
      expect((await call('/api/wallet/debit', { player_id: id, tx_id: 'bet:1', amount: 900, ref: '' })).json.code).toBe('insufficient_balance')
      expect(await call('/api/wallet/debit', { player_id: id, tx_id: 'bet:1', amount: 100, ref: '' })).toEqual({ status: 200, json: { balance_after: 400, duplicate: false } })
      expect((await call('/api/wallet/debit', { player_id: id, tx_id: 'bet:1', amount: 200, ref: '' })).json.code).toBe('tx_conflict')
      expect((await call('/api/wallet/credit', { player_id: id, tx_id: 'win:1', amount: 0, ref: '' })).json.code).toBe('bad_request')
      expect((await call('/api/wallet/credit', { player_id: 'nope', tx_id: 'win:1', amount: 5, ref: '' })).json.code).toBe('bad_request')
      expect((await call(`/api/wallet/players/${id}`, undefined, 'wrong')).status).toBe(401)
      expect((await call(`/api/wallet/players/${crypto.randomUUID()}`)).json.code).toBe('no_player')
      const token = fake.launch(id)
      expect((await call('/api/wallet/launch/redeem', { token })).json).toEqual({ player: { id, name: 'Bo' }, balance: 400 })
      expect((await call('/api/wallet/launch/redeem', { token })).json.code).toBe('bad_launch')
    } finally {
      await fake.close()
    }
  })

  it('can be down, drop a reply after applying it, or refuse once', async () => {
    const fake = await startFakePlatform()
    try {
      const id = fake.addPlayer(1_000)
      const debit = (tx: string) =>
        fetch(`${fake.url}/api/wallet/debit`, { method: 'POST', headers: gameHeaders(fake.key), body: JSON.stringify({ player_id: id, tx_id: tx, amount: 100, ref: '' }) })
      fake.failNext('debit', 'down')
      expect((await debit('a')).status).toBe(503)
      expect(fake.balance(id)).toBe(1_000)
      fake.failNext('debit', 'lost')
      await expect(debit('b')).rejects.toThrow()
      expect(fake.balance(id)).toBe(900)
      fake.down('debit', true)
      expect((await debit('c')).status).toBe(503)
      expect((await debit('c')).status).toBe(503)
      fake.down('debit', false)
      fake.refuseNext('debit', 404, 'no_player')
      const refused = await debit('c')
      expect(refused.status).toBe(404)
      expect((await refused.json()).code).toBe('no_player')
      expect((await debit('c')).status).toBe(200)
      expect(fake.balance(id)).toBe(800)
    } finally {
      await fake.close()
    }
  })
})

describe('database outage at start', () => {
  it('reports unhealthy (503) while the database is unreachable, so the host restarts it', async () => {
    const { createServer } = await import('node:net')
    const port = await new Promise<number>((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => r(p)) }) })
    const s = await startServer({ databaseUrl: `postgres://x:x@127.0.0.1:${port}/none`, platformUrl: 'http://127.0.0.1:9', platformKey: 'k'.repeat(32), sweepMs: 0 })
    try {
      const r = await fetch(`${s.base}/api/status`)
      expect(r.status).toBe(503)
      expect(await r.json()).toMatchObject({ platform: true, database: false })
    } finally {
      await s.close()
    }
  })
})
