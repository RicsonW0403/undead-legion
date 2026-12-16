// The page's rounds (src/rounds.js) on a fake player and backend: Auto runs, a slow seen(), spins that wait on the
// wallet, the balance of a spin whose win is still being paid, and the server's errors.

import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
// @ts-expect-error plain JS module without types
import { coins } from '../src/format.js'
// @ts-expect-error plain JS module without types
import { annotate, initialState, stateAt } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { createBattle } from '../src/battle.js'
import { PAY_UNIT, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound } from '../server/engine.ts'
import { forced } from './draws.ts'
import { deferred, fakeBackend, fakeGame, flush, played } from './fake-game.ts'

describe('Auto runs', () => {
  it('a round that won nothing shows no result line, and Auto spins again straight after its seen()', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const nothing = played(7, { total: 0, normal: 0, kills: 0, payout: 0, opening: null, events: [{ e: 'reels' }, { e: 'end', total: 0 }] })
    b.next.push({ spin: nothing, balance: 99_900 })
    const g = fakeGame(b)
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    g.player.finish()
    await flush()
    await flush()
    expect(g.lines.filter(Boolean)).toEqual([])
    expect(b.calls.seen).toEqual([7])
    expect(b.calls.spin).toHaveLength(2)
    expect(g.st.auto).toMatchObject({ left: 9 })
  })

  it('Stop during a round\'s slow seen(): nothing restarts until it settles, and the stopped run never goes on', async () => {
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
    g.game.startAuto(25) // refused: the round's seen() is still pending
    await flush()
    expect(g.st.auto).toBeNull()
    expect(b.calls.spin).toHaveLength(1)
    first.resolve({ spin: { id: 101, seenAt: 1 } }) // the old seen comes back
    await flush()
    await flush()
    expect(g.st.auto).toBeNull()
    expect(b.calls.spin).toHaveLength(1)
    g.game.startAuto(25) // run 2, now that the round has settled
    await flush()
    const run2 = { ...g.st.auto }
    expect(run2.left).toBe(25)
    expect(b.calls.spin).toHaveLength(2)
    g.player.finish()
    await flush()
    await flush()
    expect(g.st.auto).toMatchObject({ left: 24, run: run2.run })
    expect(b.calls.spin).toHaveLength(3)
  })

  it('an Auto round waits for its seen() before the next spin', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    g.player.finish()
    await flush()
    await flush()
    expect(b.calls.spin).toHaveLength(1)
    expect(g.st.busy).toBe(true)
    b.seenWith = null
    slow.resolve({ spin: { id: 101, seenAt: 1 } })
    await flush()
    await flush()
    expect(b.calls.spin).toHaveLength(2)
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
  it('a spin attempted while the previous seen() is pending is refused', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    expect(g.game.spinAllowed()).toBe(false)
    expect(g.st.busy).toBe(true)
    expect(await g.game.spin()).toBe(false)
    expect(b.calls.spin).toHaveLength(1)
    slow.resolve({ spin: { id: 101, seenAt: 1 } })
    await flush()
    expect(g.st.busy).toBe(false)
    expect(g.game.spinAllowed()).toBe(true)
    expect(await g.game.spin()).toBe(true)
    expect(b.calls.spin).toHaveLength(2)
  })

  it('a late seen failure shows its line, then the round settles', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    slow.reject(Object.assign(new Error('down'), { code: 'network' }))
    await flush()
    await flush()
    expect(g.lines.at(-1)).toBe(S.seenFailed)
    expect(g.st.round).toBeNull()
    expect(g.st.busy).toBe(false)
    expect(g.hub.balance).toBe(1)
  })

  it('a seen() slower than the threshold shows "Waiting for the wallet…", then the result line comes back', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b, { waitMs: { seen: 5 } })
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    expect(g.lines.at(-1)).toBe(S.wonBack(coins(43)))
    await new Promise((r) => setTimeout(r, 30))
    expect(g.lines.at(-1)).toBe(S.waitingWallet)
    slow.resolve({ spin: { id: 101, seenAt: 1 } })
    await flush()
    expect(g.lines.at(-1)).toBe(S.wonBack(coins(43)))
  })

  it('a fast seen() never shows the waiting line', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const g = fakeGame(b, { waitMs: { seen: 5 } })
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    await new Promise((r) => setTimeout(r, 30))
    expect(g.lines).not.toContain(S.waitingWallet)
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
    expect(g.st.shown).toBe(9943)
    await flush()
    expect(g.hub.balance).toBe(1)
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
    expect(g.player.playing).toBe(true)
    expect(g.st.round.kind).toBe('replay')
    g.player.finish()
    await flush()
    expect(g.hub.balance).toBe(1)
  })

  it('on load, a last spin that went void shows no result line', async () => {
    const b = fakeBackend({ balance: 10_000, last: played(7, { status: 'void', events: undefined, total: 0, payout: 0, opening: null }) })
    const g = fakeGame(b)
    await g.game.load()
    expect(g.lines.filter(Boolean)).toEqual([])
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

describe('the hub hears of a round once, after its seen() settles', () => {
  it('with a slow seen(): no hub:balance before it settles, exactly one after', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    await flush()
    expect(g.st.shown).toBe(100_000 - 100 + 43)
    expect(g.hub.balance).toBe(0)
    slow.resolve({ spin: { id: 101, seenAt: 1 } })
    await flush()
    expect(g.hub.balance).toBe(1)
    await flush()
    expect(g.hub.balance).toBe(1)
  })

  it('a seen() rejecting with no_session still sends exactly one, then the game ends', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    g.player.finish()
    await flush()
    expect(g.hub.balance).toBe(0)
    slow.reject(Object.assign(new Error('gone'), { code: 'no_session', status: 401 }))
    await flush()
    await flush()
    expect(g.hub.balance).toBe(1)
    expect(g.ended).toEqual(['no_session'])
  })

  it('a refunded round: one hub:balance, after its seen()', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(9, { refunded: true, events: [], total: 0, payout: 100, opening: null }), balance: 10_000 })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    await flush()
    expect(g.lines.at(-1)).toBe(S.refunded)
    expect(g.hub.balance).toBe(0)
    expect(g.game.spinAllowed()).toBe(false)
    slow.resolve({ spin: { id: 9, seenAt: 1 } })
    await flush()
    await flush()
    expect(g.hub.balance).toBe(1)
    expect(b.calls.seen).toEqual([9])
  })

  it('an unseen round replayed on load: one hub:balance, after its seen()', async () => {
    const b = fakeBackend({ balance: 9943, unseen: played(5) })
    const slow = deferred()
    b.seenWith = () => slow.promise
    const g = fakeGame(b)
    await g.game.load()
    expect(g.st.round.kind).toBe('replay')
    g.player.finish()
    await flush()
    expect(g.hub.balance).toBe(0)
    slow.resolve({ spin: { id: 5, seenAt: 1 } })
    await flush()
    await flush()
    expect(g.hub.balance).toBe(1)
  })

  it('a watched History round never sends it', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    expect(g.game.watch(played(3, { seenAt: 1 }))).toBe(true)
    g.player.finish()
    await flush()
    await flush()
    expect(g.hub.balance).toBe(0)
    expect(b.calls.seen).toEqual([])
  })
})

describe('a resent spin that was already shown elsewhere', () => {
  it('is not played: the balance, the result line and one hub:balance; no replay, no seen()', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    b.next.push(Object.assign(new Error('Could not reach the game server'), { code: 'network', status: 0 }))
    expect(await g.game.spin()).toBe(false)
    b.next.push({ spin: played(7, { seenAt: 5 }), balance: 9943 })
    expect(await g.game.spin()).toBe(false)
    expect(b.calls.spin[1].key).toBe(b.calls.spin[0].key)
    expect(g.player.plays).toBe(0)
    expect(b.calls.seen).toEqual([])
    expect(g.st.balance).toBe(9943)
    expect(g.st.shown).toBe(9943)
    expect(g.st.win).toBe(coins(43))
    expect(g.lines.at(-1)).toBe(S.wonBack(coins(43)))
    expect(g.hub.balance).toBe(1)
    expect(g.st.busy).toBe(false)
    expect(g.st.round).toBeNull()
    expect(g.game.spinAllowed()).toBe(true)
  })

  it('in an Auto run, Auto goes on with its next spin', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    b.next.push({ spin: played(7, { seenAt: 5 }), balance: 9943 })
    g.game.startAuto(10)
    await flush()
    await flush()
    expect(b.calls.spin).toHaveLength(2)
    expect(g.st.auto).toMatchObject({ left: 9 })
    expect(g.player.playing).toBe(true)
    expect(g.hub.balance).toBe(1)
  })
})

describe('a spin request that never got an answer', () => {
  it('locks the bet until it is resolved: the next press resends the same key and bet', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    expect(g.game.canChangeBet()).toBe(true)
    b.next.push(Object.assign(new Error('Could not reach the game server'), { code: 'network', status: 0 }))
    expect(await g.game.spin()).toBe(false)
    expect(g.game.canChangeBet()).toBe(false)
    g.game.stepTo(1)
    expect(g.st.bet).toBe(100)
    expect(await g.game.spin()).toBe(true)
    expect(b.calls.spin[1]).toEqual(b.calls.spin[0])
    g.player.finish()
    await flush()
    expect(g.game.canChangeBet()).toBe(true)
    g.game.stepTo(1)
    expect(g.st.bet).toBe(200)
  })

  it('a bet changed under it anyway (the rules snapped it) still resends the key with the bet it was sent with', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    b.next.push(Object.assign(new Error('Could not reach the game server'), { code: 'network', status: 0 }))
    await g.game.spin()
    g.st.bet = 300
    await g.game.spin()
    expect(b.calls.spin[1]).toEqual(b.calls.spin[0])
    expect(g.st.bet).toBe(100)
  })
})

describe('waiting lines', () => {
  it('a spin request unanswered past the threshold shows "Waiting for the wallet…", cleared when the reply arrives', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const reply = deferred<{ spin: Record<string, unknown>; balance: number }>()
    const spin = b.spin
    b.spin = async (input) => { b.calls.spin.push(input); return reply.promise }
    const g = fakeGame(b, { waitMs: { spin: 5 } })
    await g.game.load()
    const spun = g.game.spin()
    await new Promise((r) => setTimeout(r, 30))
    expect(g.lines.at(-1)).toBe(S.waitingWallet)
    reply.resolve({ spin: played(7), balance: 9943 })
    expect(await spun).toBe(true)
    expect(g.lines.at(-1)).not.toBe(S.waitingWallet)
    b.spin = spin
  })

  it('a quick spin reply never shows it', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b, { waitMs: { spin: 5 } })
    await g.game.load()
    await g.game.spin()
    await new Promise((r) => setTimeout(r, 30))
    expect(g.lines).not.toContain(S.waitingWallet)
  })
})

describe('a played round', () => {
  it('hands the player the reels on screen, which stay until the columns start', async () => {
    const b = fakeBackend({ balance: 100_000 })
    const g = fakeGame(b)
    await g.game.load()
    await g.game.spin()
    expect(g.player.plays).toBe(1)
    expect(g.player.board).toEqual(g.view.reels)
  })
})

describe('a refunded round', () => {
  it('shows a clean frame with the current reels, not the last round\'s end banner', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(9, { refunded: true, events: [], total: 0, payout: 100, opening: null }), balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    const n = g.shows.length
    await g.game.spin()
    await flush()
    expect(g.shows.length).toBe(n + 1)
    expect(g.shows.at(-1)![0]).toEqual({ ...initialState(), reels: g.view.reels })
    expect(g.lines.at(-1)).toBe(S.refunded)
  })

  it('stops Auto with "something went wrong"', async () => {
    const b = fakeBackend({ balance: 10_000 })
    b.next.push({ spin: played(9, { refunded: true, events: [], total: 0, payout: 100, opening: null }), balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    await flush()
    expect(g.st.auto).toBeNull()
    expect(g.st.note).toBe(S.stopped.error)
    expect(b.calls.spin).toHaveLength(1)
  })
})

describe('a spin refused for balance by the backend itself', () => {
  it('insufficient_balance stops Auto for balance, as a server void does', async () => {
    const b = fakeBackend({ balance: 10_000 })
    const g = fakeGame(b)
    await g.game.load()
    b.next.push(Object.assign(new Error('Not enough coins'), { code: 'insufficient_balance' }))
    g.game.startAuto(10)
    await flush()
    expect(g.st.auto).toBeNull()
    expect(g.lines.at(-1)).toBe(S.notEnough)
    expect(g.st.note).toBe(S.stopped.balance)
  })
})

describe('Buy Feature', () => {
  const price = RULES.buyFeature.price
  const rules = (enabled = true) => ({ betSteps: [100, 200, 300], buyFeature: { enabled, price } })

  it('buy(2) sends { key, bet, buy: 2, price }, shows balance − cost while it plays, and settles to balance − cost + payout', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const cost = 100 * price[1]
    b.next.push({ spin: played(7, { bet: 100, buy: 2, cost, payout: 4_000 }), balance: 100_000 - cost + 4_000 })
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.buy(2)).toBe(true)
    expect(b.calls.spin).toEqual([{ key: 'key00000001', bet: 100, buy: 2, price: price[1] }])
    expect(g.st.shown).toBe(100_000 - cost)
    g.player.finish()
    await flush()
    await flush()
    expect(g.st.shown).toBe(100_000 - cost + 4_000)
    expect(g.lines).toContain(S.wonBack(coins(4_000)))
    expect(g.st.busy).toBe(false)
  })

  it('a buy that never got an answer is resent with the same key, bet and buy, also from a Spin press', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    b.next.push(Object.assign(new Error('down'), { code: 'network', status: 0 }))
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.buy(3)).toBe(false)
    expect(await g.game.spin()).toBe(true)
    expect(b.calls.spin[1]).toEqual(b.calls.spin[0])
    expect(b.calls.spin[1].buy).toBe(3)
  })

  it('an unanswered buy keeps Auto from starting; a plain Spin press resends the buy', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    b.next.push(Object.assign(new Error('down'), { code: 'network', status: 0 }))
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.buy(1)).toBe(false)
    expect(g.st.retry.buy).toBe(1)
    g.game.startAuto(10)
    await flush()
    expect(b.calls.spin).toHaveLength(1)
    expect(g.st.auto).toBeNull()
    expect(await g.game.spin()).toBe(true)
    expect(b.calls.spin[1]).toEqual({ ...b.calls.spin[0] })
    expect(b.calls.spin[1].buy).toBe(1)
  })

  it('a pending buy is resent without a local balance check; a refusal clears it and frees the bet buttons', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    b.next.push(Object.assign(new Error('down'), { code: 'network', status: 0 }))
    b.next.push(Object.assign(new Error('Not enough coins'), { code: 'insufficient_balance' }))
    const g = fakeGame(b)
    await g.game.load()
    await g.game.buy(1)
    g.st.shown = 100 * price[0] - 1
    expect(await g.game.spin()).toBe(false)
    expect(b.calls.spin).toHaveLength(2)
    expect(b.calls.spin[1]).toEqual(b.calls.spin[0])
    expect(g.lines.at(-1)).toBe(S.notEnough)
    expect(g.st.retry).toBeNull()
    expect(g.game.canChangeBet()).toBe(true)
  })

  it('buy is refused while Auto runs, when the shown balance is below the cost, and when Buy Feature is off', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const g = fakeGame(b)
    await g.game.load()
    g.game.startAuto(10)
    await flush()
    expect(b.calls.spin).toHaveLength(1)
    expect(await g.game.buy(1)).toBe(false)
    expect(b.calls.spin).toHaveLength(1)

    const poor = fakeBackend({ balance: 100 * price[0] - 1, rules: rules() })
    const p = fakeGame(poor)
    await p.game.load()
    expect(await p.game.buy(1)).toBe(false)
    expect(poor.calls.spin).toHaveLength(0)

    const off = fakeBackend({ balance: 100_000, rules: rules(false) })
    const o = fakeGame(off)
    await o.game.load()
    expect(await o.game.buy(1)).toBe(false)
    expect(off.calls.spin).toHaveLength(0)
  })

  it('a buy_off reply shows S.buyOff, refetches me(), and plays nothing', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const g = fakeGame(b)
    await g.game.load()
    b.rules = rules(false)
    b.next.push(Object.assign(new Error("Buy Feature isn't available"), { code: 'buy_off', status: 400 }))
    expect(await g.game.buy(1)).toBe(false)
    await flush()
    expect(b.calls.me).toBe(2)
    expect(g.st.rules.buyFeature.enabled).toBe(false)
    expect(g.lines.at(-1)).toBe(S.buyOff)
    expect(g.player.plays).toBe(0)
    expect(g.st.busy).toBe(false)
  })

  it('a buy that wins 100x the bet but less than its cost is "Won back": no jingle, no big win', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const cost = 100 * price[2]
    b.next.push({ spin: played(9, { bet: 100, buy: 3, cost, payout: 20_000, total: 200 * PAY_UNIT }), balance: 100_000 - cost + 20_000 })
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.buy(3)).toBe(true)
    g.player.finish()
    await flush()
    await flush()
    expect(g.lines.at(-1)).toBe(S.wonBack(coins(20_000)))
    expect(g.jingles.n).toBe(0)
  })

  it('Buy Feature switched off while the dialog was open: the buy says so, with no request', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const g = fakeGame(b)
    await g.game.load()
    b.rules = rules(false) // another tab saved the rules while the dialog showed
    g.game.rulesChanged()
    await flush()
    expect(await g.game.buy(1, price[0])).toBe(false)
    expect(g.lines.at(-1)).toBe(S.buyOff)
    expect(b.calls.spin).toHaveLength(0)
  })

  it('the price changed while the dialog was open: nothing is bought, the line says the price changed; the new price buys', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const g = fakeGame(b)
    await g.game.load()
    b.rules = { betSteps: [100, 200, 300], buyFeature: { enabled: true, price: [price[0] + 5, price[1], price[2]] } }
    g.game.rulesChanged()
    await flush()
    expect(await g.game.buy(1, price[0])).toBe(false)
    expect(g.lines.at(-1)).toBe(S.priceChanged)
    expect(b.calls.spin).toHaveLength(0)
    expect(await g.game.buy(1, price[0] + 5)).toBe(true)
    expect(b.calls.spin[0]).toMatchObject({ buy: 1, price: price[0] + 5 })
  })

  it('a buy the balance cannot cover says "Not enough coins", with no request', async () => {
    const poor = fakeBackend({ balance: 100 * price[0] - 1, rules: rules() })
    const p = fakeGame(poor)
    await p.game.load()
    expect(await p.game.buy(1, price[0])).toBe(false)
    expect(p.lines.at(-1)).toBe(S.notEnough)
    expect(poor.calls.spin).toHaveLength(0)
  })

  it('a price_changed reply shows S.priceChanged, refetches me() and plays nothing', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    const g = fakeGame(b)
    await g.game.load()
    b.rules = { betSteps: [100, 200, 300], buyFeature: { enabled: true, price: [1, 2, 3] } }
    b.next.push(Object.assign(new Error('The Buy Feature price changed'), { code: 'price_changed', status: 400 }))
    expect(await g.game.buy(1)).toBe(false) // the page's rules still had the old price: the server decided
    await flush()
    expect(b.calls.spin[0]).toMatchObject({ buy: 1, price: price[0] })
    expect(b.calls.me).toBe(2)
    expect(g.st.rules.buyFeature.price).toEqual([1, 2, 3])
    expect(g.lines.at(-1)).toBe(S.priceChanged)
    expect(g.st.retry).toBeNull()
    expect(g.player.plays).toBe(0)
    expect(g.st.busy).toBe(false)
  })

  it('an unanswered buy is resent with its price and the failure line notes the pending buy', async () => {
    const b = fakeBackend({ balance: 100_000, rules: rules() })
    b.next.push(Object.assign(new Error('down'), { code: 'network', status: 0 }))
    const g = fakeGame(b)
    await g.game.load()
    expect(await g.game.buy(2, price[1])).toBe(false)
    expect(g.lines.at(-1)).toBe(S.spinFailed)
    expect(g.notes.at(-1)).toBe(S.buyPending(2))
    expect(g.st.retry).toMatchObject({ buy: 2, price: price[1] })
    // the rules moved meanwhile: the resend still carries the price the player saw
    b.rules = { betSteps: [100, 200, 300], buyFeature: { enabled: true, price: [1, 2, 3] } }
    g.game.rulesChanged()
    await flush()
    await g.game.spin()
    expect(b.calls.spin[1]).toEqual(b.calls.spin[0])
    // a plain spin that never got an answer has no buy note
    const plain = fakeBackend({ balance: 100_000, rules: rules() })
    plain.next.push(Object.assign(new Error('down'), { code: 'network', status: 0 }))
    const q = fakeGame(plain)
    await q.game.load()
    await q.game.spin()
    expect(q.lines.at(-1)).toBe(S.spinFailed)
    expect(q.notes.at(-1)).toBeNull()
  })
})

describe('Auto Battle and Manual Battle', () => {
  const BOSS = { e: 'boss', tier: 1, hp: 26_090, counter: 300 }
  const bossRound = (id: number) => played(id, { events: [{ e: 'reels' }, { e: 'legion', count: 1, strength: 163 }, BOSS, { e: 'bossHit', dmg: 10, bossHp: 26_080 }, { e: 'end', total: 0 }] })
  /** A real battle on a fake clock; `reach(ev)` is the player arriving at a beat (it holds when the battle says so). */
  function rig(b = fakeBackend({ balance: 100_000 })) {
    let clock = 0
    const battle = createBattle({ now: () => clock, hidden: () => false })
    const g = fakeGame(b, { battle })
    const reach = (ev: unknown) => { g.player.held = battle.holdBefore(ev) }
    return { b, g, battle, reach, wait: (ms: number) => { clock += ms } }
  }

  it('Skip during a held Boss fight ends the round, ends the battle, and the next spin plays', async () => {
    for (const manual of [false, true]) {
      const { b, g, battle, reach } = rig()
      b.next.push({ spin: bossRound(7), balance: 99_900 })
      await g.game.load()
      await g.game.spin()
      reach(BOSS)
      expect(g.player.held).toBe(true)
      expect(battle.view.phase).toBe('choosing')
      expect(g.game.spinAllowed()).toBe(false)
      if (manual) {
        g.game.chooseBattle('manual') // the Lord appears at once; the first bossHit waits for a Strike
        expect(g.player.held).toBe(false)
        reach({ e: 'bossHit' })
        expect(g.player.held).toBe(true)
        expect(battle.view.phase).toBe('strike')
      }
      g.game.skip()
      expect(g.player.playing).toBe(false)
      expect(battle.view).toEqual({ phase: 'none', mode: null, leftMs: 0 })
      expect(battle.tick()).toBe(false)
      await flush()
      await flush()
      expect(b.calls.seen).toEqual([7])
      expect(g.game.strike()).toBe(false) // nothing pending: Space is a spin again
      expect(await g.game.spin()).toBe(true)
      expect(b.calls.spin).toHaveLength(2)
      expect(g.player.playing).toBe(true)
      expect(battle.view.phase).toBe('none')
      g.player.finish()
      await flush()
    }
  })

  it('chooseBattle and strike release the held player: either choice at once, then each bossHit at its Strike in Manual', async () => {
    const { b, g, battle, reach } = rig()
    b.next.push({ spin: bossRound(7), balance: 99_900 }, { spin: bossRound(8), balance: 99_800 })
    await g.game.load()
    await g.game.spin()
    reach(BOSS)
    g.game.chooseBattle('auto')
    expect(g.player.releases).toBe(1)
    expect(g.player.held).toBe(false)
    reach({ e: 'bossHit' })
    expect(g.player.held).toBe(false)
    g.player.finish()
    await flush()
    await flush()
    await g.game.spin()
    reach(BOSS)
    g.game.chooseBattle('manual')
    expect(g.player.releases).toBe(2)
    expect(g.player.held).toBe(false)
    expect(g.game.strike()).toBe(false) // no Strike before the first bossHit
    expect(g.player.releases).toBe(2)
    reach({ e: 'bossHit' })
    expect(g.player.held).toBe(true)
    expect(g.game.strike()).toBe(true)
    expect(g.player.releases).toBe(3)
    expect(g.game.strike()).toBe(false)
    reach({ e: 'bossHit' })
    expect(g.game.strike()).toBe(true)
    expect(g.player.releases).toBe(4)
    g.player.finish()
    await flush()
    expect(battle.view.phase).toBe('none')
  })

  it('an Auto run passes autoRunning true; watch passes kind watch; the reload replay passes replay', async () => {
    const begins: [string, boolean][] = []
    const log: string[] = []
    let ends = 0
    const spy = {
      begin: (kind: string, auto: boolean) => void (begins.push([kind, auto]), log.push('begin')), end: () => void (ends++, log.push('end')),
      choose: () => false, strike: () => false, get view() { return { phase: 'none', mode: null, leftMs: 0 } },
    }
    const b = fakeBackend({ balance: 100_000, unseen: played(5) })
    const g = fakeGame(b, { battle: spy })
    await g.game.load()
    expect(begins).toEqual([['replay', false]])
    g.player.finish()
    await flush()
    await flush()
    expect(ends).toBe(1)
    await g.game.spin()
    expect(begins.at(-1)).toEqual(['spin', false])
    g.player.finish()
    await flush()
    await flush()
    g.game.startAuto(10)
    await flush()
    expect(begins.at(-1)).toEqual(['spin', true])
    g.game.stopAuto('user')
    g.game.skip()
    await flush()
    await flush()
    expect(g.game.watch(played(3, { seenAt: 1 }))).toBe(true)
    expect(begins.at(-1)).toEqual(['watch', false])
    expect(begins).toHaveLength(4)
    // every round's end (and Skip) ends the battle before the next round begins it
    expect(log.join(' ').split('begin').slice(1, -1).every((between) => between.includes('end'))).toBe(true)
  })
})

describe('?beat', () => {
  it('?beat holds a kill with its look-ahead', async () => {
    // A real script whose first kill drops a heal: the kill's beat (and so the state after it) depends on the look-ahead.
    const events = playRound(RULES, forced({ opening: [0], heal: [0] }, seededDraw(6)), { record: true, reelDraw: seededDraw(7) }).events!
    const a = annotate(events)
    const n = a.findIndex((x: any) => x.e === 'kill')
    expect(a[n].ahead.chests).toEqual(['heal'])
    for (const at of [n, n + 1]) {
      const b = fakeBackend({ balance: 10_000 })
      b.next.push({ spin: played(9, { events }), balance: 10_000 })
      const g = fakeGame(b, { pauseAt: at })
      await g.game.load()
      await g.game.spin()
      await flush()
      expect(g.shows.at(-1)![1]).toEqual(a[at])
      expect(g.shows.at(-1)![0]).toEqual(stateAt(a, at - 1))
      expect(g.player.plays).toBe(0)
    }
    // The held chest beat sits on the annotated fold: the kill's pay has finished rolling in, as it has when played.
    expect(stateAt(a, n)).not.toEqual(stateAt(events, n))
  })
})
