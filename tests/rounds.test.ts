// The page's rounds (src/rounds.js) on a fake player and backend: Auto runs, a slow seen(), spins that wait on the
// wallet, the balance of a spin whose win is still being paid, and the server's errors.

import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
import { deferred, fakeBackend, fakeGame, flush, played } from './fake-game.ts'

describe('Auto runs', () => {
  it('a late seen() from an old Auto run never drives a newer Auto run', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const first = deferred()
    b.seenWith = () => first.promise
    const g = fakeGame(b)
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    expect(b.calls.spin).toHaveLength(1)
    g.player.finish() // run 1's round ends; its seen() hangs
    await flush()
    g.game.stopAuto('user')
    b.seenWith = null
    g.game.startAuto(25) // run 2
    await flush()
    expect(b.calls.spin).toHaveLength(2)
    expect(g.player.playing).toBe(true)
    const run2 = { ...g.st.auto }
    expect(run2.left).toBe(25)
    first.resolve({ spin: { id: 101, seenAt: 1 } }) // the old seen comes back
    await flush()
    await flush()
    expect(g.st.auto).toEqual(run2)
    expect(b.calls.spin).toHaveLength(2)
    // run 2's own round still drives it
    g.player.finish()
    await flush()
    await flush()
    expect(g.st.auto).toMatchObject({ left: 24, run: run2.run })
    expect(b.calls.spin).toHaveLength(3)
  })

  it('every run has its own token, kept as the run counts down', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const g = fakeGame(b)
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    const run = g.st.auto.run
    g.player.finish()
    await flush()
    await flush()
    expect(g.st.auto).toEqual({ left: 9, run })
    g.game.stopAuto('user')
    g.player.finish()
    await flush()
    g.game.startAuto(10)
    expect(g.st.auto.run).not.toBe(run)
  })

  it('a run waiting for the tab to be shown is not woken for a newer run', async () => {
    let hidden = false
    const b = fakeBackend({ balance: 100_000 })
    const g = fakeGame(b, { hidden: () => hidden })
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    hidden = true
    g.player.finish()
    await flush()
    await flush()
    expect(g.st.autoWait).not.toBeNull()
    g.game.stopAuto('user')
    hidden = false
    g.game.startAuto(25)
    await flush()
    const run2 = { ...g.st.auto }
    g.game.visible()
    await flush()
    expect(g.st.auto).toEqual(run2)
    expect(b.calls.spin).toHaveLength(2)
  })
})

describe('a slow seen()', () => {
  it('a late seen failure shows its line only while that round is still the one on screen', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    b.seenWith = null
    await g.game.spin() // the next round starts while the first seen() hangs
    expect(g.player.playing).toBe(true)
    slow.reject(Object.assign(new Error('down'), { code: 'network' }))
    await flush()
    await flush()
    expect(g.lines).not.toContain(S.seenFailed)
    expect(g.st.round?.spin.id).toBe(102)
  })

  it('a seen failure while its round is on screen shows the line', async () => {
    const b = fakeBackend({ balance: 100_000 })
    b.seenWith = async () => { throw Object.assign(new Error('down'), { code: 'network' }) }
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    await flush()
    expect(g.lines.at(-1)).toBe(S.seenFailed)
  })
})

describe('spins that wait on the wallet', () => {
  it('debiting with no events: "Waiting for the wallet…", polled every 1.5 s, played once events arrive', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(7, { status: 'debiting', events: null, total: 0, payout: 0, opening: null }), balance: 10_000 })
    const replies = [
      { spin: played(7, { status: 'debiting', events: null, total: 0, payout: 0, opening: null }), balance: 10_000 },
      { spin: played(7), balance: 9943 },
    ]
    b.getSpinWith = async () => replies.shift()
    const slept: number[] = []
    const gate = deferred<void>()
    let first = true
    const g = fakeGame(b, { sleep: async (ms) => { slept.push(ms); if (first) { first = false; await gate.promise } } })
    await g.game.load()
    const spun = g.game.spin()
    await flush()
    expect(g.lines.at(-1)).toBe(S.waitingWallet)
    expect(g.st.busy).toBe(true)
    expect(g.player.playing).toBe(false)
    gate.resolve()
    expect(await spun).toBe(true)
    expect(slept).toEqual([1500, 1500])
    expect(b.calls.getSpin).toEqual([7, 7])
    expect(g.player.playing).toBe(true)
    expect(g.st.shown).toBe(9900)
    expect(g.hub.balance).toBe(0)
    g.player.finish()
    expect(g.hub.balance).toBe(1)
    expect(g.st.shown).toBe(9943)
  })

  it('a debiting spin that ends void: "Not enough coins for this bet.", nothing played, no hub call', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(7, { status: 'debiting', events: null, total: 0, payout: 0, opening: null }), balance: 10_000 })
    b.getSpinWith = async () => ({ spin: played(7, { status: 'void', events: null, total: 0, payout: 0, opening: null }), balance: 60 })
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.spin()).toBe(false)
    expect(g.lines.at(-1)).toBe(S.notEnough)
    expect(g.player.plays).toBe(0)
    expect(g.hub.balance).toBe(0)
    expect(g.st.busy).toBe(false)
  })

  it('a paying spin (its win not credited yet): the reply balance is after the bet only, so the end shows it plus the win', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(7, { status: 'paying' }), balance: 9900 })
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    expect(g.st.shown).toBe(9900)
    g.player.finish()
    expect(g.st.shown).toBe(9943)
  })

  it('a reply with no balance known (null) never shows a negative balance', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(7), balance: null })
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    expect(g.st.shown).toBe(9900)
    g.player.finish()
    expect(g.st.shown).toBe(9943)
  })

  it('on load, a last spin still debiting is waited for, then replayed', async () => {
    const b = fakeBackend({ balance: 10_000, last: played(7, { status: 'debiting', events: undefined, total: 0, payout: 0, opening: null }) })
    b.getSpinWith = async () => ({ spin: played(7), balance: 9943 })
    const g = fakeGame(b)
    await g.game.load()
    expect(g.lines).toContain(S.waitingWallet)
    expect(g.lines).not.toContain(S.lost)
    expect(g.player.playing).toBe(true)
    expect(g.st.round.kind).toBe('replay')
    g.player.finish()
    expect(g.hub.balance).toBe(1)
  })

  it('on load, a last spin that went void shows no result line', async () => {
    const b = fakeBackend({ balance: 10_000, last: played(7, { status: 'void', events: undefined, total: 0, payout: 0, opening: null }) })
    const g = fakeGame(b)
    await g.game.load()
    expect(g.lines).not.toContain(S.lost)
    expect(g.st.win).toBe(S.placeholder)
  })
})

describe('server errors', () => {
  it('bad_spin: refetches me and says the bets changed', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    g.game.stepTo(1)
    expect(g.st.bet).toBe(200)
    b.rules = { betSteps: [100, 300] }
    b.next.push(Object.assign(new Error("That bet isn't offered any more"), { code: 'bad_spin', status: 400 }))
    expect(await g.game.spin()).toBe(false)
    await flush()
    expect(b.calls.me).toBe(2)
    expect(g.st.rules).toEqual({ betSteps: [100, 300] })
    expect([100, 300]).toContain(g.st.bet)
    expect(g.lines.at(-1)).toBe(S.betsChanged)
    expect(g.st.busy).toBe(false)
  })

  it('no_session from any call ends the game: the page asks to open it from the games site', async () => {
    const b = fakeBackend()
    const g = fakeGame(b)
    await g.game.load()
    b.next.push(Object.assign(new Error('gone'), { code: 'no_session', status: 401 }))
    await g.game.spin()
    expect(g.ended).toEqual(['no_session'])
    expect(g.st.ended).toBe(true)
    expect(await g.game.spin()).toBe(false)
    expect(b.calls.spin).toHaveLength(1)
  })

  it('a spin that never got an answer is sent again with the same key on the next press', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    b.next.push(Object.assign(new Error('Could not reach the game server'), { code: 'network', status: 0 }))
    expect(await g.game.spin()).toBe(false)
    expect(g.lines.at(-1)).toBe(S.spinFailed)
    expect(await g.game.spin()).toBe(true)
    expect(b.calls.spin[1].key).toBe(b.calls.spin[0].key)
    g.player.finish()
    await flush()
    await g.game.spin()
    expect(b.calls.spin[2].key).not.toBe(b.calls.spin[1].key)
  })
})
