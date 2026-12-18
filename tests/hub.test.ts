// Contract 2: messages to the games site go to its origin only, only when framed, never with '*'. And the page tells
// the hub of a spin's balance only once the round has played (Review Focus 1): never at the spin reply, exactly once
// at the end or at Skip.

import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { createHubLink } from '../src/hub.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
import { fakeBackend, fakeGame, flush, played } from './fake-game.ts'

type Sent = [unknown, string]
function framedWin() {
  const sent: Sent[] = []
  const parent = { postMessage: (m: unknown, o: string) => void sent.push([m, o]) }
  return { win: { parent } as Record<string, unknown>, sent }
}
function topWin() {
  const sent: Sent[] = []
  const win: Record<string, unknown> = { postMessage: (m: unknown, o: string) => void sent.push([m, o]) }
  win.parent = win
  return { win, sent }
}

describe('hub link', () => {
  it('framed with a hub URL: hub:balance and hub:close go to the hub origin exactly', () => {
    const { win, sent } = framedWin()
    const hub = createHubLink({ win, hubUrl: 'https://hub.example/x' })
    expect(hub.framed).toBe(true)
    hub.balanceChanged()
    expect(hub.close()).toBe(true)
    expect(sent).toEqual([
      [{ type: 'hub:balance' }, 'https://hub.example'],
      [{ type: 'hub:close' }, 'https://hub.example'],
    ])
  })

  it('not framed: posts nothing and close() returns false', () => {
    const { win, sent } = topWin()
    const hub = createHubLink({ win, hubUrl: 'https://hub.example/x' })
    expect(hub.framed).toBe(false)
    hub.balanceChanged()
    expect(hub.close()).toBe(false)
    expect(sent).toEqual([])
  })

  it('framed without a hub URL (local mode) or with a bad one: posts nothing', () => {
    for (const hubUrl of [undefined, '', 'not a url']) {
      const { win, sent } = framedWin()
      const hub = createHubLink({ win, hubUrl })
      expect(hub.framed).toBe(false)
      hub.balanceChanged()
      expect(hub.close()).toBe(false)
      expect(sent).toEqual([])
    }
  })

  it('never uses the target origin *', () => {
    const { win, sent } = framedWin()
    const hub = createHubLink({ win, hubUrl: 'http://127.0.0.1:5173/' })
    hub.balanceChanged()
    hub.close()
    expect(sent.length).toBe(2)
    for (const [, origin] of sent) {
      expect(origin).not.toBe('*')
      expect(origin).toBe('http://127.0.0.1:5173')
    }
  })
})

describe('the hub is told of the balance once the round has played and its seen() has settled', () => {
  it('not at the spin reply; exactly once after the end (onDone), once seen() has settled', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.spin()).toBe(true)
    expect(g.player.playing).toBe(true)
    expect(g.st.shown).toBe(9900) // the bet taken off, the win held back
    expect(g.hub.balance).toBe(0)
    g.player.finish()
    expect(g.st.shown).toBe(9943)
    expect(g.hub.balance).toBe(0) // seen() not settled yet
    await flush()
    expect(b.calls.seen).toHaveLength(1)
    expect(g.hub.balance).toBe(1)
    await flush()
    expect(g.hub.balance).toBe(1)
  })

  it('exactly once after skip(); a second skip does nothing', async () => {
    const b = fakeBackend()
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    expect(g.hub.balance).toBe(0)
    g.game.skip()
    await flush()
    expect(g.hub.balance).toBe(1)
    g.game.skip()
    await flush()
    expect(g.hub.balance).toBe(1)
  })

  it('a refunded spin: once, after its seen()', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(5, { refunded: true, events: [], total: 0, payout: 100, opening: null }), balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    await flush()
    expect(g.hub.balance).toBe(1)
    expect(g.lines.at(-1)).toBe(S.refunded)
    expect(g.st.shown).toBe(10_000)
  })

  it('a void spin (not enough coins): "Not enough coins for this bet." and no hub call', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(5, { status: 'void', events: null, total: 0, payout: 0, opening: null }), balance: 50 })
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.spin()).toBe(false)
    await flush()
    expect(g.hub.balance).toBe(0)
    expect(g.lines.at(-1)).toBe(S.notEnough)
    expect(g.player.plays).toBe(0)
    expect(b.calls.seen).toEqual([])
    expect(g.st.shown).toBe(50)
    expect(g.st.busy).toBe(false)
  })

  it('the unseen round replayed on load: once, after the replay ends and its seen() settles', async () => {
    const b = fakeBackend({ balance: 9943, unseen: played(9) })
    const g = fakeGame(b)
    await g.game.load()
    expect(g.player.playing).toBe(true)
    expect(g.st.shown).toBe(9900)
    expect(g.hub.balance).toBe(0)
    g.player.finish()
    expect(g.hub.balance).toBe(0)
    await flush()
    expect(b.calls.seen).toEqual([9])
    expect(g.hub.balance).toBe(1)
  })

  it('a history round watched: no hub call', async () => {
    const b = fakeBackend()
    const g = fakeGame(b)
    await g.game.load()
    expect(g.game.watch(played(3))).toBe(true)
    g.player.finish()
    await flush()
    expect(g.hub.balance).toBe(0)
  })
})

/** A framed window whose animation frames, fonts and load event are stepped by the test. */
function startingWin() {
  const sent: [unknown, string][] = []
  let frames: (() => void)[] = []
  let fontsIn = () => {}
  let loaded = () => {}
  const win = {
    parent: { postMessage: (m: unknown, o: string) => void sent.push([m, o]) },
    requestAnimationFrame: (f: () => void) => frames.push(f),
    addEventListener: (_: string, f: () => void) => { loaded = f },
    document: { readyState: 'complete', fonts: { ready: new Promise<void>(r => { fontsIn = r }) } },
  }
  const settle = () => new Promise(r => setTimeout(r))
  const draw = async (n: number) => { for (let i = 0; i < n; i++) { const now = frames; frames = []; now.forEach(f => f()); await settle() } }
  return { win, sent, draw, fontsIn: () => { fontsIn(); return settle() }, load: () => { loaded(); return settle() } }
}

describe('the hub loading scene', () => {
  it('hub:loading goes out at once; hub:ready once, when the fonts are in and the picture is drawn', async () => {
    const s = startingWin()
    const hub = createHubLink({ win: s.win, hubUrl: 'https://hub.example/x' })
    hub.loading()
    expect(s.sent).toEqual([[{ type: 'hub:loading' }, 'https://hub.example']])
    hub.ready()
    hub.ready()
    await s.draw(5)
    expect(s.sent).toHaveLength(1) // the fonts are still on their way
    await s.fontsIn()
    expect(s.sent).toHaveLength(1) // not drawn with them yet
    await s.draw(5)
    expect(s.sent.slice(1)).toEqual([[{ type: 'hub:ready' }, 'https://hub.example']])
  })

  it('not framed, or with no hub: neither is sent', async () => {
    const s = startingWin()
    const top: Record<string, unknown> = { ...s.win }
    top.parent = top
    for (const hub of [createHubLink({ win: top, hubUrl: 'https://hub.example' }), createHubLink({ win: s.win })]) {
      hub.loading()
      hub.ready()
    }
    await s.fontsIn()
    await s.draw(5)
    expect(s.sent).toEqual([])
  })
})
