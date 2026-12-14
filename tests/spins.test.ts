// Spins on the server: debit the bet, play the whole round from the rules snapshot, store its events, pay the win
// through the platform wallet, retried until settled. The round's draws are forced through the injected draw.

import { afterEach, describe, expect, it } from 'vitest'
import { connect, type Sql } from '../server/db.ts'
import { checkRules, PAY_UNIT, PPM, RULES, seededDraw, type Rules } from '../server/legion-rules.ts'
import { createRulesStore } from '../server/rules-store.ts'
import { forced, QUIET, V59 } from './draws.ts'
import { startFakePlatform, type FakePlatform } from './fake-platform.ts'
import { client, freshDatabase, startServer, until } from './helpers.ts'

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const c of closers.splice(0).reverse()) await c()
})

let keys = 0
const newKey = () => `key-${Date.now().toString(36)}-${++keys}`

type Plan = Parameters<typeof forced>[0]
/** Infantry L1 opens, kills the protected 43-pay monster, then dies to the 520-HP one: total 43. */
const WIN43: Plan = { opening: [0], protected: [0], heal: [PPM - 1], gold: [PPM - 1], featureChest: [PPM - 1], tier: [800_000], config: [0], crit: [PPM - 1] }
/** Plays the same, but the first two kills (43 each) and a third reach a cap of 100. */
const CAP: Plan = { opening: [0], protected: [0], tier: [0, 0], config: [0, 0] }
const BLANK: Plan = { opening: [PPM - 1] }

/** A platform, a database, an Undead Legion server and one launched player with `balance` cents. */
/** `shipped: true` plays the unsaved defaults (RULES, V6.1); otherwise V59 is saved as the live rules first, so the scripts below (a 43-pay kill) mean what they say. */
async function setup(opts: { balance?: number; sweepMs?: number; shipped?: boolean } = {}) {
  const fake: FakePlatform = await startFakePlatform()
  closers.push(fake.close)
  const databaseUrl = await freshDatabase()
  let draw = forced({})
  const logs: unknown[][] = []
  const start = (sweepMs: number) =>
    startServer({ databaseUrl, platformUrl: fake.url, platformKey: fake.key, draw: (n, l) => draw(n, l), reelDraw: seededDraw(7), sweepMs, log: (...a) => logs.push(a) })
  let server = await start(opts.sweepMs ?? 0)
  const sql: Sql = connect(databaseUrl)
  closers.push(() => sql.end())
  closers.push(() => server.close())
  if (!opts.shipped) await createRulesStore(sql).save(V59, 0, 'test')
  const playerId = fake.addPlayer(opts.balance ?? 100_000, 'Ann')
  const session = await client(server.base).post('/api/session', { launch: fake.launch(playerId) })
  const c = client(server.base, session.json.token)
  return {
    fake, sql, playerId, logs, c,
    get server() {
      return server
    },
    /** The draws the next spins use (a fresh forced script). */
    script(plan: Plan) {
      draw = forced(plan)
    },
    spin(plan?: Plan, body: Record<string, unknown> = {}) {
      if (plan) draw = forced(plan)
      // a buy shows its price: the shipped one unless the test sends another (or null for none)
      const price = body.buy === 1 || body.buy === 2 || body.buy === 3 ? { price: RULES.buyFeature.price[body.buy - 1] } : {}
      return c.post('/api/legion/spins', { key: newKey(), bet: 100, ...price, ...body })
    },
    seen: (id: number) => c.post(`/api/legion/spins/${id}/seen`, {}),
    rules: createRulesStore(sql),
    status: async (id: number) => (await sql<{ status: string }[]>`select status from legion_spins_v2 where id = ${id}`)[0].status,
    calls: (kind: 'debit' | 'credit') => fake.requests.filter((q) => q.path === `/api/wallet/${kind}`).length,
    async restart(sweepMs: number) {
      await server.close()
      server = await start(sweepMs)
      Object.assign(c, client(server.base, session.json.token))
    },
  }
}

const refOf = async (sql: Sql, id: number) => (await sql<{ tx_ref: string }[]>`select tx_ref from legion_spins_v2 where id = ${id}`)[0].tx_ref
const saveRules = async (t: Awaited<ReturnType<typeof setup>>, edit: (r: Rules) => void, base: Rules = V59) => {
  const rules = structuredClone(base)
  edit(rules)
  // checkRules refuses a monster that pays more than maxWin, so tests with a tiny maxWin cap the pays too.
  for (const m of [...rules.monsters.normal, ...rules.monsters.feature]) m.pay = Math.min(m.pay, rules.maxWin)
  rules.boss.prize = rules.boss.prize.map((p) => Math.min(p, rules.maxWin))
  const live = await t.rules.live()
  await t.rules.save(rules, live.version, 'test')
}

const SPIN_KEYS = ['bet', 'buy', 'capped', 'cost', 'createdAt', 'events', 'feature', 'id', 'kills', 'normal', 'opening', 'payout', 'refunded', 'seenAt', 'status', 'total']

describe('a spin', () => {
  it('a blank spin: one debit, no credit, settled with payout 0 and events [reels, end]', async () => {
    const t = await setup({ balance: 10_000, shipped: true })
    const r = await t.spin(BLANK)
    expect(r.status).toBe(200)
    expect(Object.keys(r.json.spin).sort()).toEqual(SPIN_KEYS)
    expect(r.json.spin).toMatchObject({ bet: 100, status: 'settled', payout: 0, total: 0, kills: 0, capped: false, seenAt: null, refunded: false, buy: null, cost: 100 })
    expect(r.json.spin.opening).toEqual({ kind: 'blank' })
    expect(r.json.spin.events.map((e: { e: string }) => e.e)).toEqual(['reels', 'end'])
    const ref = await refOf(t.sql, r.json.spin.id)
    expect(ref).toMatch(/^[0-9a-f]{32}$/)
    expect(t.fake.moves).toEqual([{ kind: 'debit', txId: `bet:${ref}`, amount: 100 }])
    expect(t.calls('credit')).toBe(0)
    expect(r.json.balance).toBe(9_900)
    const debit = t.fake.requests.find((q) => q.path === '/api/wallet/debit')
    expect(debit?.body).toEqual({ player_id: t.playerId, tx_id: `bet:${ref}`, amount: 100, ref: `undead legion spin ${r.json.spin.id}` })
  })

  it('a winning spin: pays floor(bet x total / 100) once, returns the events, and GET gives the same', async () => {
    const t = await setup({ balance: 10_000 })
    const r = await t.spin(WIN43)
    expect(r.status).toBe(200)
    const spin = r.json.spin
    expect(spin).toMatchObject({ total: 4_300, normal: 4_300, feature: 0, kills: 1, payout: 43, status: 'settled', capped: false })
    expect(spin.events[spin.events.length - 1]).toEqual({ e: 'end', total: 4_300, normal: 4_300, feature: 0, capped: false, spent: PAY_UNIT })
    expect(spin.events.some((e: { e: string }) => e.e === 'kill')).toBe(true)
    const ref = await refOf(t.sql, spin.id)
    expect(t.fake.moves).toEqual([
      { kind: 'debit', txId: `bet:${ref}`, amount: 100 },
      { kind: 'credit', txId: `win:${ref}`, amount: 43 },
    ])
    expect(r.json.balance).toBe(10_000 - 100 + 43)
    expect(t.fake.balance(t.playerId)).toBe(9_943)
    const got = await t.c.get(`/api/legion/spins/${spin.id}`)
    expect(got.json.spin).toEqual(spin)
    expect(got.json.balance).toBe(9_943)
  })

  it('floors the payout in cents at a bet of 2500', async () => {
    const t = await setup({ balance: 100_000 })
    const r = await t.spin(WIN43, { bet: 2500 })
    expect(r.json.spin.payout).toBe(Math.floor((2500 * 43) / 100))
    expect(t.fake.balance(t.playerId)).toBe(100_000 - 2500 + 1075)
  })

  it('the cap: with maxWin 100 the spin is capped, total 100, and pays the bet back', async () => {
    const t = await setup({ balance: 10_000 })
    await saveRules(t, (r) => { r.maxWin = 100 }, QUIET)
    const r = await t.spin(CAP)
    expect(r.json.spin).toMatchObject({ capped: true, total: PAY_UNIT, payout: 100, status: 'settled' })
    expect(t.fake.balance(t.playerId)).toBe(10_000)
    expect(t.fake.moves.map((m) => [m.kind, m.amount])).toEqual([['debit', 100], ['credit', 100]])
  })
})

describe('retries and the same key', () => {
  it('the same key twice is the same spin: one debit, one credit', async () => {
    const t = await setup({ balance: 10_000 })
    t.script(WIN43)
    const body = { key: newKey(), bet: 100 }
    const a = await t.c.post('/api/legion/spins', body)
    const b = await t.c.post('/api/legion/spins', body)
    expect(b.status).toBe(200)
    expect(b.json.spin).toEqual(a.json.spin)
    expect(t.calls('debit')).toBe(1)
    expect(t.calls('credit')).toBe(1)
    expect(t.fake.balance(t.playerId)).toBe(9_943)
  })

  it('two identical requests at once make one spin, one debit and one credit', async () => {
    const t = await setup({ balance: 10_000 })
    t.script(WIN43)
    const body = { key: newKey(), bet: 100 }
    const [a, b] = await Promise.all([t.c.post('/api/legion/spins', body), t.c.post('/api/legion/spins', body)])
    expect([a.status, b.status]).toEqual([200, 200])
    expect(a.json.spin.id).toBe(b.json.spin.id)
    const [{ n }] = await t.sql<{ n: number }[]>`select count(*) as n from legion_spins_v2`
    expect(n).toBe(1)
    await t.server.api.settlePending()
    expect(t.fake.moves.filter((m) => m.kind === 'debit')).toHaveLength(1)
    expect(t.fake.moves.filter((m) => m.kind === 'credit')).toHaveLength(1)
    expect(t.fake.balance(t.playerId)).toBe(9_943)
  })

  it('a retried spin after the bet steps changed still answers with the original spin', async () => {
    const t = await setup({ balance: 10_000 })
    const body = { key: newKey(), bet: 100 }
    t.script(BLANK)
    const a = await t.c.post('/api/legion/spins', body)
    await saveRules(t, (r) => { r.betSteps = [200, 300] })
    const b = await t.c.post('/api/legion/spins', body)
    expect([b.status, b.json.spin.id]).toEqual([200, a.json.spin.id])
    expect(t.calls('debit')).toBe(1)
  })
})

describe('seen and unseen', () => {
  it('a settled spin is /me unseen; seen clears it and a repeat leaves seenAt unchanged', async () => {
    const t = await setup({ balance: 10_000 })
    const r = await t.spin(WIN43)
    const id = r.json.spin.id
    const me = await t.c.get('/api/legion/me')
    expect(me.json.unseen.id).toBe(id)
    expect(me.json.unseen.events).toEqual(r.json.spin.events)
    expect(me.json.last.id).toBe(id)
    expect(me.json.open).toEqual([])
    const first = await t.seen(id)
    expect(first.status).toBe(200)
    expect(typeof first.json.spin.seenAt).toBe('number')
    expect((await t.c.get('/api/legion/me')).json.unseen).toBeNull()
    await new Promise((r) => setTimeout(r, 20))
    const again = await t.seen(id)
    expect(again.json.spin.seenAt).toBe(first.json.spin.seenAt)
  })

  it('unseen is the newest unseen spin, falling back to the earlier one once it is seen; a void spin is never unseen', async () => {
    const t = await setup({ balance: 300 })
    const a = await t.spin(WIN43)
    const b = await t.spin(WIN43)
    expect([a.json.spin.status, b.json.spin.status]).toEqual(['settled', 'settled'])
    expect(b.json.spin.id).toBeGreaterThan(a.json.spin.id)
    expect((await t.c.get('/api/legion/me')).json.unseen.id).toBe(b.json.spin.id)
    await t.seen(b.json.spin.id)
    expect((await t.c.get('/api/legion/me')).json.unseen.id).toBe(a.json.spin.id)
    const v = await t.spin(BLANK, { bet: 2500 })
    expect(v.json.spin.status).toBe('void')
    expect((await t.c.get('/api/legion/me')).json.unseen.id).toBe(a.json.spin.id)
  })

  it("seen on another player's spin or an unknown id is 404 no_spin", async () => {
    const t = await setup({ balance: 10_000 })
    const r = await t.spin(BLANK)
    const other = t.fake.addPlayer(1_000, 'Bob')
    const session = await client(t.server.base).post('/api/session', { launch: t.fake.launch(other) })
    const bob = client(t.server.base, session.json.token)
    const mine = await bob.post(`/api/legion/spins/${r.json.spin.id}/seen`, {})
    expect([mine.status, mine.json.code]).toEqual([404, 'no_spin'])
    expect((await bob.get(`/api/legion/spins/${r.json.spin.id}`)).status).toBe(404)
    expect((await t.seen(999_999)).status).toBe(404)
    expect((await t.c.post('/api/legion/spins/abc/seen', {})).status).toBe(404)
    expect((await t.c.get(`/api/legion/spins/${r.json.spin.id}`)).json.spin.seenAt).toBeNull()
  })
})

describe('the wallet failing', () => {
  for (const how of ['down', 'lost'] as const) {
    it(`debit ${how}: the spin waits as debiting, and the next GET plays it with one debit`, async () => {
      const t = await setup({ balance: 10_000 })
      t.fake.failNext('debit', how)
      const r = await t.spin(WIN43)
      expect(r.status).toBe(200)
      expect(r.json.spin).toMatchObject({ status: 'debiting', opening: null, payout: 0, events: null })
      expect(t.fake.balance(t.playerId)).toBe(how === 'lost' ? 9_900 : 10_000)
      const later = await t.c.get(`/api/legion/spins/${r.json.spin.id}`)
      expect(later.json.spin).toMatchObject({ status: 'settled', payout: 43, total: 4_300 })
      expect(later.json.spin.events.length).toBeGreaterThan(2)
      expect(t.fake.moves).toEqual([
        { kind: 'debit', txId: `bet:${await refOf(t.sql, r.json.spin.id)}`, amount: 100 },
        { kind: 'credit', txId: `win:${await refOf(t.sql, r.json.spin.id)}`, amount: 43 },
      ])
      expect(t.fake.balance(t.playerId)).toBe(9_943)
    })
  }

  it('credit down: the spin waits as paying (events kept), settlePending pays it once', async () => {
    const t = await setup({ balance: 10_000 })
    t.fake.failNext('credit', 'down')
    const r = await t.spin(WIN43)
    expect(r.json.spin).toMatchObject({ status: 'paying', payout: 43 })
    expect(r.json.spin.events).not.toBeNull()
    expect(r.json.balance).toBe(9_900)
    await t.server.api.settlePending()
    expect(await t.status(r.json.spin.id)).toBe('settled')
    expect(t.fake.moves.filter((m) => m.kind === 'credit')).toHaveLength(1)
    expect(t.fake.balance(t.playerId)).toBe(9_943)
  })

  it('credit down: a restarted server pays it from its own sweep', async () => {
    const t = await setup({ balance: 10_000 })
    t.fake.down('credit', true)
    const r = await t.spin(WIN43)
    expect(r.json.spin.status).toBe('paying')
    t.fake.down('credit', false)
    await t.restart(100)
    await until(async () => (await t.status(r.json.spin.id)) === 'settled')
    expect(t.fake.moves.filter((m) => m.kind === 'credit')).toHaveLength(1)
    expect(t.fake.balance(t.playerId)).toBe(9_943)
  })

  it('refused for balance: void, no events, no credit', async () => {
    const t = await setup({ balance: 50 })
    const r = await t.spin(WIN43)
    expect(r.status).toBe(200)
    expect(r.json.spin).toMatchObject({ status: 'void', opening: null, events: null, payout: 0 })
    expect(t.calls('credit')).toBe(0)
    expect(t.fake.balance(t.playerId)).toBe(50)
    expect((await t.c.get('/api/legion/me')).json.open).toEqual([])
  })

  it('five spins stuck debiting make the sixth 429 too_many_open; once the wallet is back each is debited once', async () => {
    const t = await setup({ balance: 10_000 })
    t.fake.down('debit', true)
    const keys5 = Array.from({ length: 5 }, newKey)
    const ids: number[] = []
    for (const key of keys5) {
      const r = await t.c.post('/api/legion/spins', { key, bet: 100 })
      expect(r.json.spin.status).toBe('debiting')
      ids.push(r.json.spin.id)
    }
    const sixth = await t.spin(BLANK)
    expect([sixth.status, sixth.json.code]).toEqual([429, 'too_many_open'])
    const retry = await t.c.post('/api/legion/spins', { key: keys5[4], bet: 100 })
    expect([retry.status, retry.json.spin.id]).toEqual([200, ids[4]])
    expect((await t.c.get('/api/legion/me')).json.open.map((s: { id: number }) => s.id)).toEqual(ids)
    t.fake.down('debit', false)
    t.script({})
    const after = await t.c.get('/api/legion/me')
    expect(after.json.open).toEqual([])
    expect(t.fake.moves.filter((m) => m.kind === 'debit')).toHaveLength(5)
    expect(t.fake.moves.filter((m) => m.kind === 'debit').map((m) => m.txId).sort())
      .toEqual((await Promise.all(ids.map(async (id) => `bet:${await refOf(t.sql, id)}`))).sort())
  })

  it('answers with the last known balance, marked stale, when the wallet cannot be read', async () => {
    const t = await setup({ balance: 7_000 })
    t.fake.down('player', true)
    const me = await t.c.get('/api/legion/me')
    expect(me.status).toBe(200)
    expect(me.json).toMatchObject({ balance: 7_000, stale: true })
  })
})

describe('rules changed by an admin', () => {
  it('a bet no longer offered is 400 bad_spin; a spin made before keeps its snapshot, events and payout', async () => {
    const t = await setup({ balance: 10_000 })
    const before = await t.spin(WIN43)
    const [{ rules }] = await t.sql<{ rules: Rules & { revisionId: number | null } }[]>`select rules from legion_spins_v2 where id = ${before.json.spin.id}`
    expect(rules).toEqual({ ...V59, revisionId: (await t.rules.live()).revisionId })
    await saveRules(t, (r) => { r.betSteps = [200, 300]; r.maxWin = 500 })
    const stale = await t.spin(WIN43, { bet: 100 })
    expect([stale.status, stale.json.code, stale.json.error]).toEqual([400, 'bad_spin', "That bet isn't offered any more"])
    const got = await t.c.get(`/api/legion/spins/${before.json.spin.id}`)
    expect(got.json.spin).toEqual(before.json.spin)
    const live = await t.rules.live()
    const ok = await t.spin(WIN43, { bet: 200 })
    expect(ok.json.spin).toMatchObject({ bet: 200, payout: 86 })
    const [{ rules: snap }] = await t.sql<{ rules: Rules & { revisionId: number } }[]>`select rules from legion_spins_v2 where id = ${ok.json.spin.id}`
    expect(snap.revisionId).toBe(live.revisionId)
    expect(snap.maxWin).toBe(500)
    expect((await t.c.get('/api/legion/me')).json.rules).toEqual(live.rules)
    expect((await t.c.get('/api/legion/me')).json.rules).not.toHaveProperty('revisionId')
  })
})

describe('rules saved with V7.2 fields', () => {
  it('the store keeps featureSoldiers.count and strength, boss and revival through save and live', async () => {
    const t = await setup({ balance: 10_000 })
    const edit = (r: Rules) => {
      r.featureSoldiers.count = [[0, 1_000_000, 0, 0], [0, 0, 1_000_000, 0], [0, 0, 0, 1_000_000]]
      r.featureSoldiers.strength[0][1] = 90
      r.boss.quota = [2, 3, 4]
      r.revival.ppm = 250_000
    }
    await saveRules(t, edit)
    const live = (await t.rules.live()).rules
    expect(live.featureSoldiers.count[2]).toEqual([0, 0, 0, 1_000_000])
    expect(live.featureSoldiers.strength[0][1]).toBe(90)
    expect(live.boss.quota).toEqual([2, 3, 4])
    expect(live.revival.ppm).toBe(250_000)
    const [row] = await t.sql<{ rules: Rules }[]>`select rules from legion_rules_revisions_v2 order by version desc limit 1`
    expect(row.rules.boss.quota).toEqual([2, 3, 4])
    expect(row.rules.featureSoldiers.count[1]).toEqual([0, 0, 1_000_000, 0])
  })
})

describe('a spin held on the wallet keeps its snapshot (Review Focus 4)', () => {
  for (const via of ['GET /spins/:id', 'settlePending'] as const) {
    it(`debiting while the rules change: played and paid under the old rules once settled by ${via}`, async () => {
      const t = await setup({ balance: 10_000 })
      const v59Revision = (await t.rules.live()).revisionId
      t.fake.down('debit', true)
      const held = await t.spin(WIN43)
      expect(held.json.spin.status).toBe('debiting')
      const id = held.json.spin.id
      await saveRules(t, (r) => { r.maxWin = 20; r.betSteps = [200, 300] })
      t.fake.down('debit', false)
      if (via === 'settlePending') {
        await t.server.api.settlePending()
        expect(await t.status(id)).toBe('settled')
      } else {
        const got = await t.c.get(`/api/legion/spins/${id}`)
        expect(got.json.spin.status).toBe('settled')
      }
      const spin = (await t.c.get(`/api/legion/spins/${id}`)).json.spin
      expect(spin).toMatchObject({ bet: 100, total: 4_300, payout: 43, capped: false, status: 'settled' })
      const ref = await refOf(t.sql, id)
      expect(t.fake.moves).toEqual([
        { kind: 'debit', txId: `bet:${ref}`, amount: 100 },
        { kind: 'credit', txId: `win:${ref}`, amount: 43 },
      ])
      expect(t.fake.balance(t.playerId)).toBe(9_943)
      const [{ rules }] = await t.sql<{ rules: Rules & { revisionId: number | null } }[]>`select rules from legion_spins_v2 where id = ${id}`
      expect(rules.revisionId).toBe(v59Revision)
      expect(rules.maxWin).toBe(V59.maxWin)
      expect(rules.betSteps).toEqual(V59.betSteps)
    })
  }
})

describe('the player API', () => {
  it('/me gives the player, balance, the live rules, open spins, the last spin and unseen', async () => {
    const t = await setup({ balance: 7_000, shipped: true })
    const me = await t.c.get('/api/legion/me')
    expect(me.status).toBe(200)
    expect(me.json).toEqual({ player: { id: t.playerId, name: 'Ann' }, balance: 7_000, rules: RULES, open: [], last: null, unseen: null })
  })

  it('refuses a malformed spin with 400 bad_spin', async () => {
    const t = await setup({ balance: 10_000 })
    const bad = async (body: unknown) => {
      const r = await t.c.post('/api/legion/spins', body)
      return [r.status, r.json.code]
    }
    expect(await bad([])).toEqual([400, 'bad_spin'])
    expect(await bad('x')).toEqual([400, 'bad_spin'])
    expect(await bad({ bet: 100 })).toEqual([400, 'bad_spin'])
    expect(await bad({ key: 'short', bet: 100 })).toEqual([400, 'bad_spin'])
    expect(await bad({ key: 'has spaces in it!', bet: 100 })).toEqual([400, 'bad_spin'])
    expect(await bad({ key: newKey() })).toEqual([400, 'bad_spin'])
    expect(await bad({ key: newKey(), bet: '100' })).toEqual([400, 'bad_spin'])
    expect(await bad({ key: newKey(), bet: 100.5 })).toEqual([400, 'bad_spin'])
    expect(await bad({ key: newKey(), bet: 150 })).toEqual([400, 'bad_spin'])
    expect(t.calls('debit')).toBe(0)
    const raw = await fetch(`${t.server.base}/api/legion/spins`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-session-token': t.c.token! }, body: '{nope' })
    expect([raw.status, (await raw.json()).code]).toEqual([400, 'bad_spin'])
  })

  it('lists spins newest first, 20 a page, without events', async () => {
    const t = await setup({ balance: 100_000 })
    const ids: number[] = []
    t.script({})
    for (let i = 0; i < 25; i++) ids.push((await t.c.post('/api/legion/spins', { key: newKey(), bet: 100 })).json.spin.id)
    const p1 = await t.c.get('/api/legion/spins')
    expect(p1.json.spins.map((s: { id: number }) => s.id)).toEqual(ids.slice().reverse().slice(0, 20))
    expect(p1.json.next).toBe(ids[5])
    expect(p1.json.spins.every((s: object) => !('events' in s))).toBe(true)
    const p2 = await t.c.get(`/api/legion/spins?before=${p1.json.next}`)
    expect(p2.json.spins.map((s: { id: number }) => s.id)).toEqual(ids.slice(0, 5).reverse())
    expect(p2.json.next).toBeNull()
    expect((await t.c.get('/api/legion/spins?before=x')).status).toBe(400)
  })
})

describe('a round that cannot be played is refunded', () => {
  /** Valid rules whose round never ends: an Infantry of 100,000 HP with attack 1 heals 10,000 per kill of a 141-HP monster. */
  const endless = (r: Rules) => {
    r.opening.soldier = [[PPM, 0, 0], [0, 0, 0], [0, 0, 0]]
    r.opening.feature = [0, 0, 0]
    r.opening.blank = 0
    r.soldiers[0] = { hp: 100_000, atk: [1, 1, 1] }
    r.critPpm = 0
    r.growth = 100
    for (const m of [...r.monsters.normal, ...r.monsters.feature]) { m.hp = 141; m.pay = 100 }
    r.chests.healPpm = PPM
    for (const h of r.chests.heal) h.value = 10_000
    r.chests.goldPpm = 0
    r.chests.featurePpm = { normal: 0, feature: 0 }
    r.maxWin = 10_000_000
  }

  it('the degenerate rules pass checkRules', () => {
    const r = structuredClone(RULES)
    endless(r)
    expect(checkRules(r)).toEqual([])
  })

  it('debits 100, credits 100, settles refunded with events [], and the balance is unchanged', async () => {
    const t = await setup({ balance: 10_000 })
    await saveRules(t, endless)
    const r = await t.spin()
    expect(r.status).toBe(200)
    expect(r.json.spin).toMatchObject({ status: 'settled', refunded: true, events: [], total: 0, normal: 0, feature: 0, kills: 0, capped: false, payout: 100, bet: 100 })
    const ref = await refOf(t.sql, r.json.spin.id)
    expect(t.fake.moves).toEqual([
      { kind: 'debit', txId: `bet:${ref}`, amount: 100 },
      { kind: 'credit', txId: `win:${ref}`, amount: 100 },
    ])
    expect(r.json.balance).toBe(10_000)
    expect(t.fake.balance(t.playerId)).toBe(10_000)
    expect((await t.c.get(`/api/legion/spins/${r.json.spin.id}`)).json.spin).toEqual(r.json.spin)
  })

  it('shows the refunded spin once as the unseen one', async () => {
    const t = await setup({ balance: 10_000 })
    await saveRules(t, endless)
    const r = await t.spin()
    const me = await t.c.get('/api/legion/me')
    expect(me.json.unseen).toMatchObject({ id: r.json.spin.id, refunded: true, events: [] })
    await t.seen(r.json.spin.id)
    expect((await t.c.get('/api/legion/me')).json.unseen).toBeNull()
  })

  it('a credit that fails is retried by a sweep or a restart without refunding twice', async () => {
    const t = await setup({ balance: 10_000 })
    await saveRules(t, endless)
    t.fake.down('credit', true)
    const held = await t.spin()
    expect(held.json.spin).toMatchObject({ status: 'paying', refunded: true, payout: 100, events: [] })
    t.fake.down('credit', false)
    await t.restart(20)
    await until(async () => (await t.status(held.json.spin.id)) === 'settled')
    await t.server.api.settlePending()
    await t.server.api.settlePending()
    expect(t.fake.balance(t.playerId)).toBe(10_000)
    expect(t.fake.moves.filter((m) => m.kind === 'credit')).toHaveLength(1)
    expect(t.fake.moves.filter((m) => m.kind === 'debit')).toHaveLength(1)
  })

  it('any other engine error leaves the spin debiting, unrefunded, and logged for a retry', async () => {
    const t = await setup({ balance: 10_000 })
    // forced() throws on a value out of range: an engine error that is not 'round too long'
    const r = await t.spin({ opening: [PPM] })
    expect(r.json.spin).toMatchObject({ status: 'debiting', refunded: false, events: null })
    expect(t.calls('credit')).toBe(0)
    expect(t.logs.some((l) => String(l[0]).includes('unexpected error'))).toBe(true)
  })
})

describe('Buy Feature', () => {
  /** Saves rules with Buy Feature on or off, and the given prices. */
  const buyRules = (t: Awaited<ReturnType<typeof setup>>, enabled: boolean, price?: number[]) =>
    saveRules(t, (r) => { r.buyFeature = { enabled, price: price ?? r.buyFeature.price } }, RULES)
  const priceOf = (tier: number, bet = 100) => bet * RULES.buyFeature.price[tier - 1]

  it('a buy of tier 2 at bet 100 debits its cost once and plays a tier-2 Feature Spin with its drawn count of soldiers', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    const cost = priceOf(2)
    expect(cost).toBe(24_800)
    const r = await t.spin({}, { buy: 2 })
    expect(r.status).toBe(200)
    expect(r.json.spin).toMatchObject({ bet: 100, buy: 2, cost, opening: { kind: 'feature', tier: 2 }, refunded: false })
    const legion = r.json.spin.events.find((e: { e: string }) => e.e === 'legion')
    expect(legion).toMatchObject({ tier: 2, strength: RULES.featureSoldiers.strength[1][legion.count - 1] })
    expect(legion.count).toBeGreaterThanOrEqual(1)
    expect(legion.count).toBeLessThanOrEqual(4)
    expect(r.json.spin.events.filter((e: { e: string }) => e.e === 'summon').length).toBeGreaterThanOrEqual(legion.count)
    expect(r.json.spin.events.find((e: { e: string }) => e.e === 'end').spent).toBe(RULES.buyFeature.price[1] * PAY_UNIT)
    const ref = await refOf(t.sql, r.json.spin.id)
    expect(t.fake.moves[0]).toEqual({ kind: 'debit', txId: `bet:${ref}`, amount: cost })
    expect(t.fake.moves.filter((m) => m.kind === 'debit')).toHaveLength(1)
    expect(t.fake.balance(t.playerId)).toBe(100_000 - cost + r.json.spin.payout)
    const [row] = await t.sql<{ buy: number; cost: number }[]>`select buy, cost from legion_spins_v2 where id = ${r.json.spin.id}`
    expect(row).toEqual({ buy: 2, cost })
    expect((await t.c.get(`/api/legion/spins/${r.json.spin.id}`)).json.spin).toEqual(r.json.spin)
    expect((await t.c.get('/api/legion/spins')).json.spins[0]).toMatchObject({ buy: 2, cost })
  })

  it('a null buy is a spin; a buy that is not 1, 2 or 3 is bad_spin and nothing is debited', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    const ok = await t.spin(BLANK, { buy: null })
    expect(ok.json.spin).toMatchObject({ buy: null, cost: 100 })
    for (const buy of [0, 4, 1.5, '2', true, [2]]) {
      const r = await t.spin(undefined, { buy })
      expect([r.status, r.json.code, r.json.error]).toEqual([400, 'bad_spin', 'buy must be 1, 2 or 3'])
    }
    expect(t.calls('debit')).toBe(1)
  })

  it('a buy with Buy Feature off is refused 400 buy_off and nothing is debited', async () => {
    const t = await setup({ balance: 100_000 })
    await buyRules(t, false)
    const r = await t.spin(undefined, { buy: 1 })
    expect([r.status, r.json.code, r.json.error]).toEqual([400, 'buy_off', "Buy Feature isn't available"])
    expect(t.calls('debit')).toBe(0)
    const [{ n }] = await t.sql<{ n: number }[]>`select count(*) as n from legion_spins_v2`
    expect(n).toBe(0)
    // a plain spin still works with it off
    expect((await t.spin(BLANK)).json.spin).toMatchObject({ buy: null, status: 'settled' })
  })

  it('a buy the balance cannot cover is void (insufficient_balance) and charges nothing', async () => {
    const t = await setup({ balance: priceOf(1) - 1, shipped: true })
    const r = await t.spin(undefined, { buy: 1 })
    expect(r.status).toBe(200)
    expect(r.json.spin).toMatchObject({ status: 'void', buy: 1, cost: priceOf(1), payout: 0, events: null })
    expect(t.calls('debit')).toBe(1)
    expect(t.calls('credit')).toBe(0)
    expect(t.fake.balance(t.playerId)).toBe(priceOf(1) - 1)
    expect(r.json.balance).toBe(priceOf(1) - 1)
  })

  it('a resent buy key after the prices changed returns the original spin, charged its stored cost once', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    const body = { key: newKey(), bet: 100, buy: 1, price: RULES.buyFeature.price[0] }
    const a = await t.c.post('/api/legion/spins', body)
    const cost = priceOf(1)
    expect(a.json.spin.cost).toBe(cost)
    await saveRules(t, (r) => { r.buyFeature = { enabled: false, price: [1, 2, 3] } }, RULES)
    const b = await t.c.post('/api/legion/spins', body)
    expect([b.status, b.json.spin]).toEqual([200, a.json.spin])
    await saveRules(t, (r) => { r.buyFeature = { enabled: true, price: [1, 2, 3] } }, RULES)
    const c = await t.c.post('/api/legion/spins', { ...body, buy: 3 })
    expect(c.json.spin).toEqual(a.json.spin)
    expect(t.fake.moves.filter((m) => m.kind === 'debit')).toEqual([{ kind: 'debit', txId: `bet:${await refOf(t.sql, a.json.spin.id)}`, amount: cost }])
    // a new key now costs the new price
    const d = await t.spin(undefined, { buy: 2, price: 2 })
    expect(d.json.spin.cost).toBe(200)
  })

  it('a buy whose price is missing or not the live one is refused 400 price_changed before anything is made; a resent key still wins', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    const live = RULES.buyFeature.price[0]
    const count = async () => (await t.sql<{ n: number }[]>`select count(*) as n from legion_spins_v2`)[0].n
    for (const price of [undefined, live - 1, live + 1, null, `${live}`, live + 0.5]) {
      const r = await t.c.post('/api/legion/spins', { key: newKey(), bet: 100, buy: 1, price })
      expect([r.status, r.json.code, r.json.error]).toEqual([400, 'price_changed', 'The Buy Feature price changed'])
    }
    expect(t.calls('debit')).toBe(0)
    expect(await count()).toBe(0)
    // the page's price is the old one after the admin changed the prices
    await saveRules(t, (r) => { r.buyFeature.price = [1, 2, 3] }, RULES)
    expect((await t.spin(undefined, { buy: 1 })).json.code).toBe('price_changed')
    expect((await t.spin(undefined, { buy: 1, price: 1 })).json.spin).toMatchObject({ buy: 1, cost: 100 })
    // a repeated key returns the original spin before the price is looked at
    const body = { key: newKey(), bet: 100, buy: 1, price: 1 }
    const a = await t.c.post('/api/legion/spins', body)
    const again = await t.c.post('/api/legion/spins', { ...body, price: 999 })
    expect([again.status, again.json.spin]).toEqual([200, a.json.spin])
    // buy_off still comes first, and a plain spin needs no price
    await buyRules(t, false)
    expect((await t.c.post('/api/legion/spins', { key: newKey(), bet: 100, buy: 1, price: 999 })).json.code).toBe('buy_off')
    expect((await t.spin(BLANK)).json.spin).toMatchObject({ buy: null })
  })

  it('a held debit is retried with the stored cost after the prices change', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    t.fake.down('debit', true)
    const held = await t.spin(undefined, { buy: 3 })
    expect(held.json.spin).toMatchObject({ status: 'debiting', cost: priceOf(3) })
    await saveRules(t, (r) => { r.buyFeature.price = [1, 2, 3] }, RULES)
    t.fake.down('debit', false)
    await t.server.api.settlePending()
    expect(t.fake.moves[0]).toMatchObject({ kind: 'debit', amount: priceOf(3) })
  })

  /**
   * Valid rules whose round never ends (the same degenerate rules as the refund tests below). A bought Feature Spin is endless too:
   * its Conquest quota, the largest checkRules allows, is not reached before MAX_EXCHANGES.
   */
  const endless = (r: Rules) => {
    r.opening.soldier = [[PPM, 0, 0], [0, 0, 0], [0, 0, 0]]
    r.opening.feature = [0, 0, 0]
    r.opening.blank = 0
    r.soldiers[0] = { hp: 100_000, atk: [1, 1, 1] }
    r.featureSoldiers.type = [PPM, 0, 0]
    r.featureSoldiers.level = [PPM, 0, 0]
    r.critPpm = 0
    r.growth = 100
    for (const m of [...r.monsters.normal, ...r.monsters.feature]) { m.hp = 141; m.pay = 100 }
    r.chests.healPpm = PPM
    for (const h of r.chests.heal) h.value = 10_000
    r.chests.goldPpm = 0
    r.chests.featurePpm = { normal: 0, feature: 0 }
    r.boss.quota = [100_000, 100_000, 100_000]
    r.maxWin = 10_000_000
  }

  it('a refunded buy pays back its cost', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    await saveRules(t, endless, RULES)
    expect(checkRules((await t.rules.live()).rules)).toEqual([])
    const r = await t.spin(undefined, { buy: 1 })
    const cost = priceOf(1)
    expect(r.json.spin).toMatchObject({ status: 'settled', refunded: true, events: [], payout: cost, cost, buy: 1, total: 0 })
    const ref = await refOf(t.sql, r.json.spin.id)
    expect(t.fake.moves).toEqual([
      { kind: 'debit', txId: `bet:${ref}`, amount: cost },
      { kind: 'credit', txId: `win:${ref}`, amount: cost },
    ])
    expect(t.fake.balance(t.playerId)).toBe(100_000)
  })

  it('a debiting spin whose snapshot fails checkRules is refunded its cost', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    t.fake.down('debit', true)
    const held = await t.spin(undefined, { buy: 2 })
    const id = held.json.spin.id
    expect(held.json.spin.status).toBe('debiting')
    // an old (V5.9-style) snapshot, without schema 2
    const { schema: _schema, ...old } = (await t.sql<{ rules: Rules }[]>`select rules from legion_spins_v2 where id = ${id}`)[0].rules
    await t.sql`update legion_spins_v2 set rules = ${t.sql.json(old as never)} where id = ${id}`
    t.fake.down('debit', false)
    await t.server.api.settlePending()
    const spin = (await t.c.get(`/api/legion/spins/${id}`)).json.spin
    const cost = priceOf(2)
    expect(spin).toMatchObject({ status: 'settled', refunded: true, events: [], payout: cost, cost, buy: 2 })
    expect(t.fake.moves.map((m) => [m.kind, m.amount])).toEqual([['debit', cost], ['credit', cost]])
    expect(t.fake.balance(t.playerId)).toBe(100_000)
  })

  it('live rules fall back to the defaults when the newest revision fails checkRules', async () => {
    const t = await setup({ balance: 100_000, shipped: true })
    const { schema: _schema, ...old } = structuredClone(RULES)
    await t.sql`insert into legion_rules_revisions_v2 (version, rules, saved_by) values (1, ${t.sql.json(old as never)}, 'old')`
    const live = await t.rules.live()
    expect(live).toMatchObject({ rules: RULES, version: 1, revisionId: null })
    // a save based on it is not stale
    const saved = await t.rules.save(structuredClone(RULES), live.version, 'test')
    expect(saved.version).toBe(2)
    expect((await t.rules.live()).revisionId).toBe(saved.revisionId)
  })
})

describe('legion_spins_v2 totals', () => {
  it('total, normal and feature are bigint: a total past 2^31 pay units is stored and read back as a number', async () => {
    const t = await setup({ shipped: true })
    const cols = await t.sql<{ column_name: string; data_type: string }[]>`
      select column_name, data_type from information_schema.columns
      where table_name = 'legion_spins_v2' and column_name in ('total', 'normal', 'feature') order by column_name`
    expect(cols.map((c) => [c.column_name, c.data_type])).toEqual([['feature', 'bigint'], ['normal', 'bigint'], ['total', 'bigint']])
    const big = 3_000_000_000
    const [row] = await t.sql<{ total: number; normal: number; feature: number }[]>`
      insert into legion_spins_v2 (player_id, key, bet, cost, rules, total, normal, feature)
      values (${t.playerId}, 'bigtotal-key', 100, 100, '{}', ${big}, ${big}, ${big}) returning total, normal, feature`
    expect(row).toEqual({ total: big, normal: big, feature: big })
  })
})
