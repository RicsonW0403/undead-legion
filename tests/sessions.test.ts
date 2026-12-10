// Player sessions: the platform's one-time launch is redeemed for a 24-hour game session; each launch
// replaces the player's session; the wallet client speaks the platform's contract.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connect, type Sql } from '../server/db.ts'
import { createPlatform, PlatformError } from '../server/platform-client.ts'
import { startFakePlatform, type FakePlatform } from './fake-platform.ts'
import { client, freshDatabase, startServer } from './helpers.ts'

let fake: FakePlatform
let server: Awaited<ReturnType<typeof startServer>>
let sql: Sql

beforeAll(async () => {
  fake = await startFakePlatform()
  const databaseUrl = await freshDatabase()
  server = await startServer({ databaseUrl, platformUrl: fake.url, platformKey: fake.key })
  sql = connect(databaseUrl)
})

afterAll(async () => {
  await sql.end()
  await server.close()
  await fake.close()
})

describe('POST /api/session', () => {
  it('redeems a launch for a session token, the player and their balance', async () => {
    const id = fake.addPlayer(12_345, 'Ann')
    const r = await client(server.base).post('/api/session', { launch: fake.launch(id) })
    expect(r.status).toBe(200)
    expect(r.json.player).toEqual({ id, name: 'Ann' })
    expect(r.json.balance).toBe(12_345)
    expect(r.json.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    // stored hashed, never as sent
    const [row] = await sql<{ token_hash: string; expires_at: Date }[]>`select token_hash, expires_at from legion_logins where player_id = ${id}`
    expect(row.token_hash).not.toBe(r.json.token)
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(Math.abs(row.expires_at.getTime() - Date.now() - 24 * 3600_000)).toBeLessThan(60_000)
  })

  it('sends x-game-id undead-legion and the game key to the platform', async () => {
    const id = fake.addPlayer(1)
    await client(server.base).post('/api/session', { launch: fake.launch(id) })
    const redeem = fake.requests.filter((q) => q.path === '/api/wallet/launch/redeem').at(-1)!
    expect(redeem.headers['x-game-id']).toBe('undead-legion')
    expect(redeem.headers['x-game-key']).toBe(fake.key)
  })

  it('refuses the same launch twice with 404 bad_launch', async () => {
    const launch = fake.launch(fake.addPlayer(100))
    expect((await client(server.base).post('/api/session', { launch })).status).toBe(200)
    expect(await client(server.base).post('/api/session', { launch })).toEqual({ status: 404, json: { error: expect.any(String), code: 'bad_launch' } })
  })

  it('refuses a missing or made-up launch with 404 bad_launch', async () => {
    expect((await client(server.base).post('/api/session', {})).json.code).toBe('bad_launch')
    expect((await client(server.base).post('/api/session', { launch: 'nope' })).json.code).toBe('bad_launch')
  })

  it('answers 502 unreachable when the platform is down', async () => {
    const launch = fake.launch(fake.addPlayer(100))
    fake.failNext('redeem', 'down')
    expect(await client(server.base).post('/api/session', { launch })).toEqual({ status: 502, json: { error: expect.any(String), code: 'unreachable' } })
    // the launch wasn't used up: it still works once the platform is back
    expect((await client(server.base).post('/api/session', { launch })).status).toBe(200)
  })
})

describe('x-session-token', () => {
  const me = (token?: string) => client(server.base, token).get('/api/legion/me')

  it('is required on player routes: none or unknown is 401 no_session', async () => {
    expect(await me()).toEqual({ status: 401, json: { error: expect.any(String), code: 'no_session' } })
    expect((await me('x'.repeat(43))).json.code).toBe('no_session')
  })

  it('a newer launch replaces the session: the older token is 401 no_session', async () => {
    const id = fake.addPlayer(500)
    const first = (await client(server.base).post('/api/session', { launch: fake.launch(id) })).json.token
    expect((await me(first)).status).toBe(200)
    const second = (await client(server.base).post('/api/session', { launch: fake.launch(id) })).json.token
    expect((await me(first)).json.code).toBe('no_session')
    expect((await me(second)).status).toBe(200)
  })

  it('expires: a login past its expires_at is 401 no_session', async () => {
    const id = fake.addPlayer(500)
    const token = (await client(server.base).post('/api/session', { launch: fake.launch(id) })).json.token
    expect((await me(token)).status).toBe(200)
    await sql`update legion_logins set expires_at = now() - interval '1 second' where player_id = ${id}`
    expect((await me(token)).json.code).toBe('no_session')
  })
})

describe('the wallet client', () => {
  it('reads players and moves coins, idempotent on tx_id', async () => {
    const p = createPlatform({ url: fake.url, key: fake.key })
    const id = fake.addPlayer(1_000, 'Cy')
    expect(await p.player(id)).toEqual({ player: { id, name: 'Cy' }, balance: 1_000 })
    expect(await p.debit({ playerId: id, txId: 'bet:t1', amount: 300, ref: 'undead legion spin t1' })).toEqual({ balance_after: 700, duplicate: false })
    expect(await p.debit({ playerId: id, txId: 'bet:t1', amount: 300, ref: 'undead legion spin t1' })).toEqual({ balance_after: 700, duplicate: true })
    expect(await p.credit({ playerId: id, txId: 'win:t1', amount: 50, ref: 'undead legion spin t1' })).toEqual({ balance_after: 750, duplicate: false })
  })

  it("keeps the platform's error code, and calls anything else unreachable", async () => {
    const p = createPlatform({ url: fake.url, key: fake.key })
    const id = fake.addPlayer(100)
    const failure = (promise: Promise<unknown>) => promise.then(() => null, (e) => e as PlatformError)

    const poor = await failure(p.debit({ playerId: id, txId: 'bet:t2', amount: 500, ref: '' }))
    expect(poor).toBeInstanceOf(PlatformError)
    expect([poor!.status, poor!.code]).toEqual([400, 'insufficient_balance'])
    expect((await failure(createPlatform({ url: fake.url, key: 'wrong' }).player(id)))!.code).toBe('bad_game_key')
    fake.refuseNext('debit', 409, 'tx_conflict')
    expect((await failure(p.debit({ playerId: id, txId: 'bet:t3', amount: 5, ref: '' })))!.code).toBe('tx_conflict')
    fake.failNext('debit', 'down')
    expect((await failure(p.debit({ playerId: id, txId: 'bet:t3', amount: 5, ref: '' })))!.code).toBe('unreachable')
    fake.failNext('credit', 'lost')
    expect((await failure(p.credit({ playerId: id, txId: 'win:t3', amount: 5, ref: '' })))!.code).toBe('unreachable')
    // nothing listening
    expect((await failure(createPlatform({ url: 'http://127.0.0.1:1', key: fake.key }).player(id)))!.code).toBe('unreachable')
    // a reply that isn't the contract's
    const odd = createPlatform({ url: fake.url, key: fake.key, fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }) })
    expect((await failure(odd.debit({ playerId: id, txId: 'bet:t4', amount: 5, ref: '' })))!.code).toBe('unreachable')
    const codeless = createPlatform({ url: fake.url, key: fake.key, fetch: async () => new Response(JSON.stringify({ error: 'No games are hosted here' }), { status: 404 }) })
    expect((await failure(codeless.redeem('x')))!.code).toBe('unreachable')
  })
})
