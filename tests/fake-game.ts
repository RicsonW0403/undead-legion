// The page's rounds (src/rounds.js) in Node: a fake player, view, hub and backend, for the UI-level tests.

// @ts-expect-error plain JS module without types
import { createRounds } from '../src/rounds.js'

export const flush = () => new Promise((r) => setTimeout(r, 0))

export type SpinView = Record<string, any>
export const played = (id: number, over: Partial<SpinView> = {}): SpinView => ({
  id, bet: 100, opening: { kind: 'soldier', type: 0, level: 1 }, total: 43, normal: 43, feature: 0, capped: false, kills: 1,
  payout: 43, status: 'settled', refunded: false, seenAt: null, createdAt: 1, events: [{ e: 'reels' }, { e: 'kill', pay: 4_300, total: 4_300 }, { e: 'end', total: 4_300 }],
  ...over,
})

/** A promise resolved or rejected from outside. */
export function deferred<T = unknown>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/**
 * A backend holding `balance`: spin() plays the next spin from `next` (or a settled 43 win), seen() answers at once
 * unless `seenWith` hands out a deferred. Each method can be replaced by a test.
 */
export function fakeBackend(o: { balance?: number; rules?: Record<string, unknown>; unseen?: SpinView | null; last?: SpinView | null } = {}) {
  const calls = { me: 0, spin: [] as { key: string; bet: number; buy?: number }[], seen: [] as number[], getSpin: [] as number[] }
  let id = 0
  const b = {
    calls,
    balance: o.balance ?? 10_000,
    rules: o.rules ?? { betSteps: [100, 200, 300] },
    unseen: o.unseen ?? null,
    last: o.last ?? null,
    /** The next spin() replies, in order; when empty, a settled 43 win. */
    next: [] as ({ spin: SpinView; balance: number | null } | Error)[],
    seenWith: null as null | (() => Promise<unknown>),
    getSpinWith: null as null | ((id: number) => Promise<unknown>),
    async me() {
      calls.me++
      return { balance: b.balance, rules: b.rules, open: [], last: b.last, unseen: b.unseen, local: false }
    },
    async spin(input: { key: string; bet: number; buy?: number; price?: number }) {
      calls.spin.push(input)
      const r = b.next.shift()
      if (r instanceof Error) throw r
      if (r) return r
      const sp = played(++id + 100, { bet: input.bet })
      b.balance += sp.payout - input.bet
      return { spin: sp, balance: b.balance }
    },
    async getSpin(sid: number) {
      calls.getSpin.push(sid)
      if (b.getSpinWith) return b.getSpinWith(sid)
      throw Object.assign(new Error('No such spin'), { code: 'no_spin' })
    },
    async seen(sid: number) {
      calls.seen.push(sid)
      if (b.seenWith) return b.seenWith()
      return { spin: { id: sid, seenAt: 1 } }
    },
    async spins() { return { spins: [], next: null } },
  }
  return b
}
export type FakeBackend = ReturnType<typeof fakeBackend>

/**
 * The rounds on a fake player: play() starts a round, finish() plays it to its end (onDone), skip() skips it.
 * `waitMs`: how long a seen() or a spin request may take before its waiting line shows (the page's defaults if absent).
 * `pauseAt`: each round pauses on that beat (the page's ?beat=N).
 * `shows`: every frame the rounds drew themselves (view.show); `reels`: the reels the fake view says are on screen.
 */
export function fakeGame(backend: FakeBackend, opts: { hidden?: () => boolean; sleep?: (ms: number) => Promise<void>; waitMs?: { seen?: number; spin?: number }; battle?: unknown; pauseAt?: number } = {}) {
  const hub = { balance: 0, close: 0 }
  const lines: (string | null)[] = []
  const notes: (string | null)[] = [] // the note under each line, in step with `lines`
  const jingles = { n: 0 }
  const shows: unknown[][] = []
  const view = { reels: [1, 4, 1, 1, 0, 1, 5, 1, 1] as number[] | null }
  const ended: string[] = []
  const saved = new Map<string, string>()
  const player = {
    playing: false,
    events: null as unknown[] | null,
    plays: 0,
    held: false,
    releases: 0,
    board: undefined as unknown,
    play(events: unknown[], _speed?: number, board?: unknown) { player.playing = true; player.held = false; player.events = events; player.plays++; player.board = board },
    release() { if (!player.held) return; player.held = false; player.releases++ },
    setSpeed() {},
    skip() { if (!player.playing) return; player.playing = false; player.held = false; void game.onDone({ end: true }) },
    /** The round plays to its end. */
    finish() { if (!player.playing) throw new Error('nothing playing'); player.playing = false; void game.onDone({ end: true }) },
  }
  let keys = 0
  const game = createRounds({
    backend,
    player,
    hub: { balanceChanged: () => void hub.balance++, close: () => (hub.close++, true) },
    view: {
      draw() {}, line: (main: { text: string } | null, note: string | null = null) => void (lines.push(main?.text ?? null), notes.push(note)), show: (...args: unknown[]) => void shows.push(args),
      reels: () => view.reels, blurSpin() {}, jingle: () => void jingles.n++, hush() {}, resize() {},
    },
    store: { get: (k: string) => saved.get(k) ?? null, set: (k: string, v: string) => void saved.set(k, v) },
    newKey: () => `key${String(++keys).padStart(8, '0')}`,
    hidden: opts.hidden ?? (() => false),
    sleep: opts.sleep ?? (async () => {}),
    onNoSession: () => void ended.push('no_session'),
    ...(opts.waitMs ? { waitMs: opts.waitMs } : {}),
    ...(opts.battle ? { battle: opts.battle } : {}),
    ...(opts.pauseAt != null ? { pauseAt: opts.pauseAt } : {}),
  })
  return { game, st: game.st, player, hub, lines, notes, jingles, ended, shows, view }
}
