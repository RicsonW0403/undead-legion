// The admin API the hub's Medusa admin calls: the service key plus x-admin-email and x-admin-role;
// versioned rules with history and restore. No team routes.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connect, type Sql } from '../server/db.ts'
import { PPM, RULES, seededDraw, type Rules } from '../server/legion-rules.ts'
import { forced } from './draws.ts'
import { startFakePlatform, type FakePlatform } from './fake-platform.ts'
import { client, freshDatabase, startServer } from './helpers.ts'

const KEY = 'test-admin-service-key-0123456789abcdef'

let fake: FakePlatform
let server: Awaited<ReturnType<typeof startServer>>
let sql: Sql

const as = (email: string | null, role: string | null, key: string | null = KEY) => {
  const headers: Record<string, string> = {}
  if (key !== null) headers['x-admin-key'] = key
  if (email !== null) headers['x-admin-email'] = email
  if (role !== null) headers['x-admin-role'] = role
  return {
    get: (path: string) => client(server.base).get(path, headers),
    put: (path: string, body: unknown) => client(server.base).put(path, body, headers),
    post: (path: string, body: unknown = {}) => client(server.base).post(path, body, headers),
  }
}
const admin = as('admin@example.com', 'admin')
const viewer = as('viewer@example.com', 'viewer')

const withCrit = (critPpm: number): Rules => ({ ...structuredClone(RULES), critPpm })

beforeAll(async () => {
  fake = await startFakePlatform()
  const databaseUrl = await freshDatabase()
  sql = connect(databaseUrl)
  server = await startServer({
    databaseUrl, platformUrl: fake.url, platformKey: fake.key, adminServiceKey: KEY, sweepMs: 0, rateLimitPerMinute: 30,
    draw: forced({ opening: [PPM - 1] }), reelDraw: seededDraw(7),
  })
})

afterAll(async () => {
  await server?.close()
  await sql?.end()
  await fake?.close()
})

describe('who may call', () => {
  it('needs the service key: none or a wrong one is 401 bad_admin_key', async () => {
    for (const key of [null, 'wrong', '']) {
      const r = await as('a@example.com', 'admin', key).get('/api/admin/me')
      expect([r.status, r.json.code]).toEqual([401, 'bad_admin_key'])
    }
  })

  it('needs x-admin-email (at most 200 characters): 401 bad_admin without one, empty or too long', async () => {
    for (const email of [null, '', '   ', `${'a'.repeat(189)}@example.com`]) {
      const r = await as(email, 'admin').get('/api/admin/me')
      expect([r.status, r.json.code], String(email?.length)).toEqual([401, 'bad_admin'])
    }
    const longest = `${'a'.repeat(188)}@example.com`
    expect(longest).toHaveLength(200)
    expect((await as(longest, 'admin').get('/api/admin/me')).json).toEqual({ email: longest, role: 'admin' })
  })

  it('needs a known x-admin-role: 401 bad_admin', async () => {
    for (const role of [null, 'god', 'ADMIN', '', 'toString']) {
      const r = await as('a@example.com', role).get('/api/admin/me')
      expect([r.status, r.json.code]).toEqual([401, 'bad_admin'])
    }
  })

  it('/me gives the email and role as sent', async () => {
    const r = await admin.get('/api/admin/me')
    expect([r.status, r.json]).toEqual([200, { email: 'admin@example.com', role: 'admin' }])
    expect((await as('o@example.com', 'owner').get('/api/admin/me')).json.role).toBe('owner')
  })

  it('a viewer reads but cannot write: 403 forbidden', async () => {
    expect((await viewer.get('/api/admin/rules')).status).toBe(200)
    expect((await viewer.get('/api/admin/rules/history')).status).toBe(200)
    for (const r of [await viewer.put('/api/admin/rules', { rules: RULES, version: 0 }), await viewer.post('/api/admin/rules/history/1/restore', { version: 0 })]) {
      expect([r.status, r.json.code]).toEqual([403, 'forbidden'])
    }
  })

  it('there is no team: /api/admin/team is 404', async () => {
    expect((await admin.get('/api/admin/team')).status).toBe(404)
    expect((await as('o@example.com', 'owner').post('/api/admin/team', { email: 'x@example.com' })).status).toBe(404)
  })

  it('admin requests with the key are not rate limited', async () => {
    for (let i = 0; i < 40; i++) expect((await admin.get('/api/admin/me')).status).toBe(200)
  })
})

describe('rules', () => {
  it('the defaults are version 0, with no expected return', async () => {
    const r = await admin.get('/api/admin/rules')
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ rules: RULES, defaults: RULES, version: 0, updatedAt: null })
    expect(r.json).not.toHaveProperty('expected_return')
  })

  it('an opening table summing to 9,999 is 400 with problems', async () => {
    const bad = structuredClone(RULES)
    bad.opening.blank -= 1
    const r = await admin.put('/api/admin/rules', { rules: bad, version: 0 })
    expect(r.status).toBe(400)
    expect(r.json.problems.length).toBeGreaterThan(0)
    expect(r.json.problems.join(' ')).toContain(`opening must sum to ${PPM}`)
  })

  it('a write without an integer version is 400 bad_request', async () => {
    const r = await admin.put('/api/admin/rules', { rules: RULES })
    expect([r.status, r.json.code]).toEqual([400, 'bad_request'])
  })

  it('save, the next spin uses it, history, stale version, restore', async () => {
    const saved = await admin.put('/api/admin/rules', { rules: withCrit(60_000), version: 0, note: 'More crits' })
    expect(saved.status).toBe(200)
    expect(saved.json.version).toBe(1)
    expect(saved.json.rules.critPpm).toBe(60_000)
    expect(saved.json).not.toHaveProperty('expected_return')

    const playerId = fake.addPlayer(10_000, 'Ann')
    const session = await client(server.base).post('/api/session', { launch: fake.launch(playerId) })
    const spin = await client(server.base, session.json.token).post('/api/legion/spins', { key: 'admin-test-spin', bet: 100 })
    expect(spin.status).toBe(200)
    const [{ rules }] = await sql<{ rules: Rules }[]>`select rules from legion_spins_v2 where id = ${spin.json.spin.id}`
    expect(rules.critPpm).toBe(60_000)

    const stale = await admin.put('/api/admin/rules', { rules: withCrit(700), version: 0 })
    expect([stale.status, stale.json.code]).toEqual([409, 'stale_version'])

    const history = await viewer.get('/api/admin/rules/history')
    expect(history.json.history[0]).toMatchObject({ version: 1, note: 'More crits', saved_by: 'admin@example.com' })
    expect(history.json.history[0].rules.critPpm).toBe(60_000)

    const restored = await admin.post(`/api/admin/rules/history/${history.json.history[0].id}/restore`, { version: 1 })
    expect(restored.status).toBe(200)
    expect(restored.json.version).toBe(2)
    expect(restored.json.rules.critPpm).toBe(60_000)
    expect((await admin.post('/api/admin/rules/history/999999/restore', { version: 2 })).status).toBe(404)
  })
})

describe('without ADMIN_SERVICE_KEY', () => {
  it('every admin route is 404, even with a key header', async () => {
    const bare = await startServer({ databaseUrl: await freshDatabase(), platformUrl: fake.url, platformKey: fake.key, sweepMs: 0 })
    try {
      const c = client(bare.base)
      for (const path of ['/api/admin/me', '/api/admin/rules', '/api/admin/rules/history', '/api/admin/nothing']) {
        const r = await c.get(path, { 'x-admin-key': KEY, 'x-admin-email': 'a@example.com', 'x-admin-role': 'owner' })
        expect([r.status, r.json]).toEqual([404, { error: 'Not found' }])
      }
    } finally {
      await bare.close()
    }
  })
})
