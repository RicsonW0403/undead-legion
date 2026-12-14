// Local mode: the demo wallet and spins kept in localStorage, whole rounds played in the browser.

import { expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { createLocalBackend, forcedDraw, localRules } from '../src/local-backend.js'
import { PPM, RULES } from '../server/legion-rules.ts'
import { QUIET, V59 } from './draws.ts'

const KEY = 'undead-legion-local-v2'
const RULES_KEY = 'undead-legion-test-rules-v2'
const START = 100_000_000

function memStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
  }
}
const noEvents = ({ events: _e, ...rest }: Record<string, unknown>) => rest
const spinIn = (bet = 100) => ({ key: 'k-' + Math.random().toString(36).slice(2, 10), bet })
const save = (o: object) => JSON.stringify({ v: 1, balance: START, nextId: 1, spins: [], ...o })
/** A Infantry L1 that kills the protected 43-pay monster in one hit, then dies to a tier-5 monster; no crits. */
const FOOTMAN = 'opening:0,protected:0,tier:800000,config:0,crit:999999,crit:999999'
const infantryBackend = (storage = memStorage()) =>
  createLocalBackend({ storage, rules: QUIET, draw: forcedDraw(FOOTMAN, () => 0), reelDraw: () => 0 })

it('starts with 1,000,000 demo coins and the sheet rules', async () => {
  const me = await createLocalBackend({ storage: memStorage() }).me()
  expect(me).toMatchObject({ balance: START, open: [], last: null, unseen: null, local: true })
  expect(me.rules).toEqual(RULES)
})

it('an Infantry L1 that dies after one kill pays 43 at bet 100, settled with events, and is unseen until seen', async () => {
  const b = infantryBackend()
  const r = await b.spin(spinIn(100))
  expect(r.balance).toBe(START - 100 + 43)
  expect(r.spin).toMatchObject({ bet: 100, total: 4_300, normal: 4_300, feature: 0, kills: 1, payout: 43, status: 'settled', refunded: false, seenAt: null })
  expect(r.spin.opening).toEqual({ kind: 'soldier', type: 0, level: 1 })
  expect(r.spin.events.at(-1)).toMatchObject({ e: 'end', total: 4_300 })
  const me = await b.me()
  expect(me.unseen).toEqual(r.spin)
  expect(me.last).toEqual(noEvents(r.spin))
  const seen = await b.seen(r.spin.id)
  expect(seen.spin.seenAt).toBeTypeOf('number')
  const after = await b.me()
  expect(after.unseen).toBeNull()
  expect(after.last.id).toBe(r.spin.id)
  expect((await b.getSpin(r.spin.id)).spin.events).toBeTruthy()
})

it('the same key twice is one spin and one debit', async () => {
  const b = infantryBackend()
  const input = spinIn()
  const a = await b.spin(input)
  const c = await b.spin(input)
  expect(c.spin.id).toBe(a.spin.id)
  expect(c.balance).toBe(START - 100 + 43)
})

it('refuses a bet that is not a step, a bad key, and a bet it cannot afford, leaving the balance', async () => {
  const b = createLocalBackend({ storage: memStorage({ [KEY]: save({ balance: 150 }) }) })
  await expect(b.spin(spinIn(150))).rejects.toMatchObject({ code: 'bad_spin' })
  await expect(b.spin({ key: 'x', bet: 100 })).rejects.toMatchObject({ code: 'bad_spin' })
  await expect(b.spin(undefined)).rejects.toMatchObject({ code: 'bad_spin' })
  await expect(b.spin(spinIn(200))).rejects.toMatchObject({ code: 'insufficient_balance' })
  expect((await b.me()).balance).toBe(150)
})

it('an unknown spin id is no_spin', async () => {
  const b = infantryBackend()
  await expect(b.getSpin(9)).rejects.toMatchObject({ code: 'no_spin' })
  await expect(b.seen(9)).rejects.toMatchObject({ code: 'no_spin' })
})

it('a reload keeps last and unseen unchanged', async () => {
  const storage = memStorage()
  const r = await infantryBackend(storage).spin(spinIn())
  const me = await createLocalBackend({ storage }).me()
  expect(me.last).toEqual(noEvents(r.spin))
  expect(me.unseen).toEqual(r.spin)
  expect(me.balance).toBe(START - 100 + 43)
})

it('a blank spin settles with events and is unseen; spins() omits events', async () => {
  const b = createLocalBackend({ storage: memStorage(), draw: (_n: number, l: string) => (l === 'opening' ? PPM - 1 : 0), reelDraw: () => 0 })
  const r = await b.spin(spinIn())
  expect(r.spin).toMatchObject({ total: 0, payout: 0, status: 'settled', kills: 0 })
  expect(r.spin.events.length).toBeGreaterThan(0)
  expect((await b.me()).unseen.id).toBe(r.spin.id)
  const { spins } = await b.spins()
  expect(spins).toHaveLength(1)
  expect('events' in spins[0]).toBe(false)
})

it('a round that is too long is refunded: payout = bet, refunded, no events, no net debit', async () => {
  const endless = structuredClone(QUIET)
  endless.critPpm = 0
  for (const m of endless.monsters.normal) m.hp = 1_000_000_000
  for (const s of endless.soldiers) s.hp = 1e17
  const b = createLocalBackend({ storage: memStorage(), rules: endless, draw: forcedDraw('opening:0', () => 0), reelDraw: () => 0 })
  const r = await b.spin(spinIn(100))
  expect(r.balance).toBe(START)
  expect(r.spin).toMatchObject({ payout: 100, refunded: true, events: [], total: 0, normal: 0, feature: 0, kills: 0, capped: false, status: 'settled' })
  expect((await b.me()).unseen.id).toBe(r.spin.id)
})

it('any other engine error propagates and charges nothing', async () => {
  const b = createLocalBackend({ storage: memStorage(), draw: () => { throw new Error('boom') } })
  await expect(b.spin(spinIn())).rejects.toThrow('boom')
  expect((await b.me()).balance).toBe(START)
})

it('top-up is refused at the smallest bet or more, and gives 1,000 coins below it', async () => {
  const rich = createLocalBackend({ storage: memStorage({ [KEY]: save({ balance: 100 }) }) })
  await expect(rich.topUp()).rejects.toMatchObject({ code: 'topup_refused' })
  const poor = createLocalBackend({ storage: memStorage({ [KEY]: save({ balance: 99 }) }) })
  expect(await poor.topUp()).toEqual({ balance: 99 + 100_000 })
})

it('starts fresh on a corrupted save, a wrong version or a negative balance', async () => {
  for (const bad of ['{bad', JSON.stringify({ v: 9, balance: 5, nextId: 1, spins: [] }), save({ balance: -1 })]) {
    const b = createLocalBackend({ storage: memStorage({ [KEY]: bad }) })
    expect(await b.me()).toMatchObject({ balance: START, last: null })
  }
})

it('pages the spins 20 at a time, newest first, and keeps 200 with events only on the newest 20', async () => {
  const storage = memStorage()
  const b = createLocalBackend({ storage, draw: (_n: number, l: string) => (l === 'opening' ? PPM - 1 : 0), reelDraw: () => 0 })
  for (let i = 0; i < 45; i++) await b.spin(spinIn())
  const p1 = await b.spins()
  expect(p1.spins).toHaveLength(20)
  expect(p1.spins[0].id).toBe(45)
  expect(p1.next).toBe(26)
  const p2 = await b.spins({ before: p1.next })
  expect(p2.spins[0].id).toBe(25)
  const p3 = await b.spins({ before: p2.next })
  expect(p3.spins).toHaveLength(5)
  expect(p3.next).toBeNull()
  const saved = JSON.parse(storage.getItem(KEY)!)
  const tmpl = saved.spins[0]
  saved.spins = Array.from({ length: 200 }, (_, i) => ({ ...tmpl, id: i + 1, key: 'old-key-' + i, events: [] }))
  saved.nextId = 201
  storage.setItem(KEY, JSON.stringify(saved))
  await createLocalBackend({ storage, draw: (_n: number, l: string) => (l === 'opening' ? PPM - 1 : 0), reelDraw: () => 0 }).spin(spinIn())
  const kept = JSON.parse(storage.getItem(KEY)!).spins
  expect(kept).toHaveLength(200)
  expect(kept[0].id).toBe(2)
  expect(kept.filter((s: { events?: unknown }) => Array.isArray(s.events))).toHaveLength(20)
  expect(Array.isArray(kept.at(-1).events)).toBe(true)
  expect(Array.isArray(kept[0].events)).toBe(false)
  expect((await b.getSpin(2)).spin.events ?? null).toBeNull()
})

it('forcedDraw consumes queued values per label, falls back otherwise, and ignores junk', () => {
  const fb = (n: number) => n - 1
  const d = forcedDraw('opening:302500,featureChest:0,featureChest:5,bogus:1,heal:-1,heal:x,gold:1.5,crit:2000000', fb)
  expect(d(PPM, 'opening')).toBe(302500)
  expect(d(PPM, 'opening')).toBe(PPM - 1)
  expect(d(PPM, 'featureChest')).toBe(0)
  expect(d(PPM, 'featureChest')).toBe(5)
  expect(d(PPM, 'featureChest')).toBe(PPM - 1)
  expect(d(PPM, 'heal')).toBe(PPM - 1)
  expect(d(PPM, 'gold')).toBe(PPM - 1)
  expect(d(PPM, 'crit')).toBe(PPM - 1) // 2,000,000 is not below n: falls back
  expect(forcedDraw('', fb)(7, 'tier')).toBe(6)
  expect(forcedDraw(null, fb)(7, 'tier')).toBe(6)
})

it('forcedDraw.queue adds values after the URL ones, and clear empties only the labels named', () => {
  const d = forcedDraw('opening:1', (n: number) => n - 1)
  d.queue('opening:2,featureChest:0,bogus:3')
  expect(d(PPM, 'opening')).toBe(1)
  d.clear(['opening'])
  expect(d(PPM, 'opening')).toBe(PPM - 1)
  expect(d(PPM, 'featureChest')).toBe(0)
  d.queue('heal:4')
  d.clear(['featureChest'])
  expect(d(PPM, 'heal')).toBe(4)
})

it('localRules returns a copy of valid saved rules, else a copy of the sheet', () => {
  const edited = structuredClone(RULES)
  edited.betSteps = [100, 200]
  expect(localRules(memStorage({ [RULES_KEY]: JSON.stringify(edited) })).betSteps).toEqual([100, 200])
  for (const bad of ['{bad', JSON.stringify({ ...RULES, critPpm: -5 })]) expect(localRules(memStorage({ [RULES_KEY]: bad }))).toEqual(RULES)
  const r = localRules(memStorage())
  r.betSteps.push(1)
  expect(RULES.betSteps).not.toContain(1)
})

const buyIn = (buy: number, bet = 100) => ({ ...spinIn(bet), buy, price: RULES.buyFeature.price[buy - 1] })
const buyBackend = (storage = memStorage()) => createLocalBackend({ storage, draw: () => 0, reelDraw: () => 0 })

it('a local buy of tier 1 at bet 100 costs 9,500 cents and plays a tier-1 Feature Spin', async () => {
  const cost = 100 * RULES.buyFeature.price[0]
  const r = await buyBackend().spin(buyIn(1))
  expect(r.spin).toMatchObject({ bet: 100, buy: 1, cost, opening: { kind: 'feature', tier: 1 }, status: 'settled' })
  expect(r.balance).toBe(START - cost + r.spin.payout)
  expect((await buyBackend().spin(spinIn(100))).spin).toMatchObject({ buy: null, cost: 100 })
})

it('a buy the balance cannot cover is refused with nothing charged; buy_off and a bad tier are refused too', async () => {
  const cost = 100 * RULES.buyFeature.price[0]
  const storage = memStorage({ [KEY]: save({ balance: cost - 1 }) })
  const b = buyBackend(storage)
  await expect(b.spin(buyIn(1))).rejects.toMatchObject({ code: 'insufficient_balance' })
  expect(await b.me()).toMatchObject({ balance: cost - 1, last: null })
  const off = createLocalBackend({ storage: memStorage(), rules: { ...RULES, buyFeature: { ...RULES.buyFeature, enabled: false } }, draw: () => 0, reelDraw: () => 0 })
  await expect(off.spin(buyIn(1))).rejects.toMatchObject({ code: 'buy_off' })
  await expect(buyBackend().spin(buyIn(4))).rejects.toMatchObject({ code: 'bad_spin' })
  expect((await off.me()).balance).toBe(START)
})

it('a buy whose price is missing or not the live one is refused price_changed with nothing charged; a resent key still returns the original', async () => {
  const b = buyBackend()
  const { price, ...noPrice } = buyIn(2)
  await expect(b.spin(noPrice)).rejects.toMatchObject({ code: 'price_changed' })
  await expect(b.spin({ ...buyIn(2), price: price + 1 })).rejects.toMatchObject({ code: 'price_changed' })
  await expect(b.spin({ ...buyIn(2), price: String(price) })).rejects.toMatchObject({ code: 'price_changed' })
  expect(await b.me()).toMatchObject({ balance: START, last: null })
  const body = buyIn(2)
  const first = await b.spin(body)
  expect(first.spin).toMatchObject({ buy: 2, cost: 100 * price })
  expect((await b.spin({ ...body, price: price + 1 })).spin.id).toBe(first.spin.id)
  expect((await b.me()).balance).toBe(first.balance)
  // a plain spin carries no price
  expect((await buyBackend().spin(spinIn(100))).spin).toMatchObject({ buy: null })
})

it('a V5.9 save (undead-legion-local-v1) and V5.9 test rules are ignored: a fresh 1,000,000-coin V6.1 game', async () => {
  const storage = memStorage({
    'undead-legion-local-v1': save({ balance: 5 }),
    'undead-legion-test-rules-v1': JSON.stringify(V59),
  })
  const me = await createLocalBackend({ storage }).me()
  expect(me).toMatchObject({ balance: START, last: null })
  expect(me.rules).toEqual(RULES)
  expect(localRules(storage)).toEqual(RULES)
})
