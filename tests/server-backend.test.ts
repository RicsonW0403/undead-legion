// The page's server backend: the game's own /api/legion/* with the session token. A spin or a seen lost on the
// network (or answered 502/503, or timed out) is sent again with the same body (the same spin key), never a new spin.

import { expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { createServerBackend, POLL_MS, SESSION_KEY, sessionToken, startSession, waitForSpin } from '../src/server-backend.js'

type Call = { url: string; method: string; headers: Record<string, string>; body?: string }
type Reply = Error | { status: number; json: unknown } | 'hang' | 'stall'
function fakeFetch(replies: Reply[]) {
  const calls: Call[] = []
  const fetch = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body })
    const r = replies.shift()
    if (!r) throw new Error('no more replies')
    if (r === 'hang') {
      // never answers: only the caller's timeout ends it
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted', 'AbortError'))))
    }
    if (r === 'stall') {
      // the headers come back, the body never does: only the caller's timeout ends it
      const body = () => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted', 'AbortError'))))
      return { ok: true, status: 200, json: body }
    }
    if (r instanceof Error) throw r
    return { ok: r.status < 400, status: r.status, json: async () => r.json }
  }
  return { fetch, calls }
}
const noSleep = async () => {}
const spinReply = (status = 'settled', extra = {}) => ({ status: 200, json: { spin: { id: 7, status, events: [{ e: 'end' }], ...extra }, balance: 9943 } })

it('keeps its session under undead-legion-session-v1 and polls every 1.5 s', () => {
  expect(SESSION_KEY).toBe('undead-legion-session-v1')
  expect(POLL_MS).toBe(1500)
})

it('every call sends x-session-token, to the /api/legion/* routes', async () => {
  const f = fakeFetch([
    { status: 200, json: { player: { id: 'p' }, balance: 1, rules: {}, open: [], last: null, unseen: null } },
    spinReply(), spinReply(), { status: 200, json: { spin: { id: 7 } } },
    { status: 200, json: { spins: [], next: null } }, { status: 200, json: { spins: [], next: null } },
  ])
  const b = createServerBackend({ token: 'tok123', fetch: f.fetch, sleep: noSleep })
  expect(await b.me()).toMatchObject({ balance: 1, local: false })
  await b.spin({ key: 'abcdefgh1234', bet: 100 })
  await b.getSpin(7)
  await b.seen(7)
  await b.spins()
  await b.spins({ before: 42 })
  expect(f.calls.map((c) => [c.method, c.url])).toEqual([
    ['GET', '/api/legion/me'],
    ['POST', '/api/legion/spins'],
    ['GET', '/api/legion/spins/7'],
    ['POST', '/api/legion/spins/7/seen'],
    ['GET', '/api/legion/spins'],
    ['GET', '/api/legion/spins?before=42'],
  ])
  for (const c of f.calls) expect(c.headers['x-session-token']).toBe('tok123')
  expect(b.topUp).toBeUndefined()
})

it('a buy POST carries buy and the price shown; a plain spin carries neither, and a price_changed refusal keeps its code', async () => {
  const f = fakeFetch([spinReply(), spinReply(), { status: 400, json: { error: 'The Buy Feature price changed', code: 'price_changed' } }])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  await b.spin({ key: 'abcdefgh1234', bet: 100, buy: 2, price: 248 })
  await b.spin({ key: 'abcdefgh5678', bet: 100, price: 248 })
  expect(JSON.parse(f.calls[0].body!)).toEqual({ key: 'abcdefgh1234', bet: 100, buy: 2, price: 248 })
  expect(JSON.parse(f.calls[1].body!)).toEqual({ key: 'abcdefgh5678', bet: 100 })
  await expect(b.spin({ key: 'abcdefgh9999', bet: 100, buy: 1, price: 95 })).rejects.toMatchObject({ code: 'price_changed', status: 400 })
})

it('a spin POST that throws once is sent twice with identical bodies (the same key) and resolves once', async () => {
  const f = fakeFetch([new TypeError('Failed to fetch'), spinReply()])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  const input = { key: 'abcdefgh1234', bet: 100 }
  const reply = await b.spin(input)
  expect(reply).toMatchObject(spinReply().json)
  expect(f.calls).toHaveLength(2)
  expect(f.calls.map((c) => [c.method, c.url])).toEqual([['POST', '/api/legion/spins'], ['POST', '/api/legion/spins']])
  expect(f.calls[1].body).toBe(f.calls[0].body)
  expect(JSON.parse(f.calls[0].body!)).toEqual(input)
  expect(f.calls[0].headers['content-type']).toBe('application/json')
})

it('a spin that times out is sent again with the same key (a timeout is a retry, not a failure)', async () => {
  const f = fakeFetch(['hang', spinReply()])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep, timeoutMs: { spin: 20 } })
  expect(await b.spin({ key: 'abcdefgh1234', bet: 100 })).toMatchObject({ spin: { id: 7 } })
  expect(f.calls).toHaveLength(2)
  expect(f.calls[1].body).toBe(f.calls[0].body)
})

it('a spin whose body stalls after the headers times out and is sent again with the same key, like a thrown fetch', async () => {
  const f = fakeFetch(['stall', spinReply()])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep, timeoutMs: { spin: 20 } })
  expect(await b.spin({ key: 'abcdefgh1234', bet: 100 })).toMatchObject({ spin: { id: 7 } })
  expect(f.calls).toHaveLength(2)
  expect(f.calls[1].body).toBe(f.calls[0].body)
})

it('a body that stalls on every attempt ends as a network failure, not an empty success', async () => {
  const f = fakeFetch(['stall', 'stall'])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep, retries: 1, timeoutMs: { other: 20 } })
  await expect(b.seen(7)).rejects.toMatchObject({ code: 'network' })
  expect(f.calls).toHaveLength(2)
})

it('a spin waits about a minute by default before it counts as timed out', async () => {
  const b = createServerBackend({ token: 't', fetch: fakeFetch([]).fetch })
  expect(b.timeouts.spin).toBeGreaterThanOrEqual(60_000)
})

it('a seen that gets a 503 is retried to the same URL with the same body, with backoff', async () => {
  const slept: number[] = []
  const f = fakeFetch([{ status: 503, json: {} }, { status: 502, json: {} }, { status: 200, json: { spin: { id: 7, seenAt: 1 } } }])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: async (ms: number) => void slept.push(ms) })
  expect(await b.seen(7)).toMatchObject({ spin: { seenAt: 1 } })
  expect(f.calls.map((c) => [c.method, c.url, c.body])).toEqual(Array(3).fill(['POST', '/api/legion/spins/7/seen', '{}']))
  expect(slept).toEqual([300, 600])
})

it('gives up after the retries with code network, every attempt the same body', async () => {
  const down = fakeFetch(Array(5).fill(new TypeError('Failed to fetch')))
  const b = createServerBackend({ token: 't', fetch: down.fetch, sleep: noSleep, retries: 3 })
  await expect(b.spin({ key: 'abcdefgh1234', bet: 100 })).rejects.toMatchObject({ code: 'network' })
  expect(down.calls).toHaveLength(4)
  expect(new Set(down.calls.map((c) => c.body)).size).toBe(1)
})

it('a 400 bad_spin is not retried and keeps the server code', async () => {
  const f = fakeFetch([{ status: 400, json: { error: "That bet isn't offered any more", code: 'bad_spin' } }])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  await expect(b.spin({ key: 'abcdefgh1234', bet: 300 })).rejects.toMatchObject({ code: 'bad_spin', status: 400 })
  expect(f.calls).toHaveLength(1)
})

it('no 4xx is retried: 429 too_many_open, 404 no_spin', async () => {
  const f = fakeFetch([{ status: 429, json: { error: 'wait', code: 'too_many_open' } }, { status: 404, json: { error: 'No such spin', code: 'no_spin' } }])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  await expect(b.spin({ key: 'abcdefgh1234', bet: 100 })).rejects.toMatchObject({ code: 'too_many_open' })
  await expect(b.seen(8)).rejects.toMatchObject({ code: 'no_spin' })
  expect(f.calls).toHaveLength(2)
})

it('a 401 is no_session', async () => {
  const f = fakeFetch([{ status: 401, json: { error: 'Open Undead Legion from the games site', code: 'whatever' } }])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  await expect(b.me()).rejects.toMatchObject({ code: 'no_session' })
})

it('waitForSpin polls every 1.5 s until the spin has events', async () => {
  const f = fakeFetch([spinReply('debiting', { events: null }), spinReply('paying')])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  const slept: number[] = []
  const sleep = async (ms: number) => void slept.push(ms)
  expect(await waitForSpin(b, { id: 7, status: 'debiting', events: null }, { sleep })).toMatchObject({ spin: { status: 'paying' }, balance: 9943 })
  expect(f.calls.map((c) => c.url)).toEqual(Array(2).fill('/api/legion/spins/7'))
  expect(slept).toEqual([1500, 1500])
})

it('waitForSpin returns a void spin (refused for balance) and keeps polling through failed polls', async () => {
  const f = fakeFetch([...Array(4).fill(new TypeError('Failed to fetch')), spinReply('void', { events: null })])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep, retries: 0 })
  expect(await waitForSpin(b, { id: 7, status: 'debiting', events: null }, { sleep: noSleep })).toMatchObject({ spin: { status: 'void' } })
})

it('waitForSpin stops on an ended session, and while the page is hidden polls nothing', async () => {
  const g = fakeFetch([{ status: 401, json: { error: 'no' } }])
  const c = createServerBackend({ token: 't', fetch: g.fetch, sleep: noSleep })
  await expect(waitForSpin(c, { id: 7, status: 'debiting', events: null }, { sleep: noSleep })).rejects.toMatchObject({ code: 'no_session' })
  const f = fakeFetch([spinReply()])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  let show = () => {}
  const visible = () => new Promise<void>((r) => (show = r))
  const done = waitForSpin(b, { id: 7, status: 'debiting', events: null }, { sleep: noSleep, visible })
  await new Promise((r) => setTimeout(r, 20))
  expect(f.calls).toHaveLength(0)
  show()
  expect(await done).toMatchObject({ spin: { status: 'settled' } })
})

it('waitForSpin stops when told to (the page moved on)', async () => {
  const f = fakeFetch([spinReply('debiting', { events: null }), spinReply()])
  const b = createServerBackend({ token: 't', fetch: f.fetch, sleep: noSleep })
  let n = 0
  // asked before and after each poll: alive for the first poll only
  const r = waitForSpin(b, { id: 7, status: 'debiting', events: null }, { sleep: noSleep, alive: () => n++ < 2 })
  expect(await r).toBeNull()
  expect(f.calls).toHaveLength(1)
})

it('startSession redeems the launch; a 4xx is not retried', async () => {
  const f = fakeFetch([{ status: 200, json: { token: 'new', player: { id: 'p', name: 'A' }, balance: 3 } }])
  expect(await startSession('launch-token', f.fetch)).toMatchObject({ token: 'new' })
  expect(f.calls[0]).toMatchObject({ url: '/api/session', method: 'POST', body: JSON.stringify({ launch: 'launch-token' }) })
  const bad = fakeFetch([{ status: 404, json: { error: 'This launch link is not valid', code: 'bad_launch' } }])
  await expect(startSession('x', bad.fetch, { sleep: noSleep })).rejects.toMatchObject({ code: 'bad_launch' })
  expect(bad.calls).toHaveLength(1)
})

function memStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}

it("sessionToken: a launch that fails for any reason removes the stored session (it may be another player's)", async () => {
  for (const err of [{ code: 'bad_launch', status: 404 }, { code: 'network', status: 0 }, { code: 'http_500', status: 500 }]) {
    const storage = memStorage({ [SESSION_KEY]: 'player-a-session' })
    const start = async () => { throw Object.assign(new Error('no'), err) }
    expect(await sessionToken('used-token', { storage, start })).toBeNull()
    expect(storage.getItem(SESSION_KEY)).toBeNull()
  }
})

it('sessionToken: a redeemed launch replaces the stored session; without a launch the stored one is used', async () => {
  const storage = memStorage({ [SESSION_KEY]: 'old' })
  expect(await sessionToken('fresh', { storage, start: async (l: string) => ({ token: `new-for-${l}` }) })).toBe('new-for-fresh')
  expect(storage.getItem(SESSION_KEY)).toBe('new-for-fresh')
  const start = async () => { throw new Error('not called') }
  expect(await sessionToken(null, { storage, start })).toBe('new-for-fresh')
  expect(await sessionToken(null, { storage: memStorage(), start })).toBeNull()
})
