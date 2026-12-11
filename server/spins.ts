// Spins and Buy Feature buys, through the platform wallet. POST /api/legion/spins { key, bet, buy?, price? }:
//
//   1. Insert the spin as `debiting`, with a snapshot of the rules it is played under (the full Rules plus
//      revisionId).
//      A spin's `cost` (what the debit takes) is its bet; a buy (buy 1, 2 or 3: a Feature Spin of that tier, no opening
//      draw) costs bet × the tier's buyFeature price, from that snapshot. The cost is stored on the row at insert, so
//      every retry and a refund use the same amount whatever the prices become. A buy while buyFeature.enabled is
//      false is refused 400 buy_off (nothing inserted); a buy other than 1, 2, 3 or null is bad_spin.
//      A buy also carries `price`, the integer × the bet the player was shown for that tier: it must equal the live
//      rules' price[buy − 1], else 400 price_changed (nothing inserted, nothing debited), so the debit is never a
//      price the player didn't see. A missing price is price_changed too.
//   2. Debit the cost, tx_id "bet:<tx_ref>". Refused for balance (insufficient_balance) → `void`.
//      Anything else (unreachable, a lost reply, any other refusal) → stays `debiting`, logged, retried.
//   3. Only after a confirmed debit, in one transaction with the spin row locked and still `debiting`: play the
//      whole round from the snapshot (recording its events), store the reels, totals, kills, payout and events,
//      and set `paying` (payout > 0) or `settled` (payout 0).
//      A round that cannot be played is refunded, not played: the spin stores events [] and payout = cost with
//      `refunded` true, and goes to `paying` so step 4 gives the cost back. That is a snapshot that fails checkRules
//      (a spin held on the wallet across an update of the rules' shape), or the engine throwing 'round too long'
//      (rules that passed checkRules but never end, or only after too many exchanges). Any other error is logged and retried.
//      The spins and rules live in the V6.1 tables legion_spins_v2 and legion_rules_revisions_v2 (the V5.9 ones are not read).
//   4. Credit the payout, tx_id "win:<tx_ref>" → `settled`. Any failure → stays `paying`, logged, retried.
//
// Status moves: debiting → paying → settled, debiting → settled (payout 0), debiting → void. One accepted
// exception: void → played (paying/settled) only when a later debit for the same tx id is confirmed (a deploy-overlap
// race where another process voided the spin for balance first); the wallet moved the money, so the spin is played.
//
// tx_ref is random per spin (made by the database on insert), not the spin id: ids start again at 1 in a reset or
// restored database, and a reused tx id would make the platform answer "duplicate" to a new spin's debit (a spin
// played without being charged) or "tx_conflict" forever.
//
// Retries run on the player's next request and in the server's sweep (api.ts), on the same tx ids: the wallet is
// idempotent on tx_id, so a retry can't charge or pay twice. A spin's wallet calls never overlap within this
// process (one in flight per spin). Every status change is conditional on the status it leaves (under a row lock),
// so two processes (a deploy overlap) can't move a spin twice either.
//
// `key` is the page's id for one Spin press: unique per player, so a retried request gets the original spin back
// instead of playing a second one, before any other check (bet, buy, price or the rules now). At most MAX_OPEN spins per player may wait on the wallet.

import { payoutCents, playRound, type RoundEvent } from './engine.ts'
import type { Sql } from './db.ts'
import { HttpError } from './http.ts'
import { checkRules, type Draw, type Rules } from './legion-rules.ts'
import { PlatformError, type Platform } from './platform-client.ts'
import type { ReelResult } from './reels.ts'
import type { RulesStore } from './rules-store.ts'

export const MAX_OPEN = 5
export const PAGE = 20
const KEY = /^[A-Za-z0-9_-]{8,64}$/

export type SpinStatus = 'debiting' | 'paying' | 'settled' | 'void'

export interface SpinView {
  id: number
  /** Cents. */
  bet: number
  /** The Buy Feature tier bought, or null for a spin. */
  buy: 1 | 2 | 3 | null
  /** Cents debited for it, fixed when the spin was made: the bet for a spin, bet × the tier's price for a buy. */
  cost: number
  /** The reels of the opening; null until played (debiting, void). */
  opening: ReelResult | null
  /** Pay units: PAY_UNIT to the bet (a total of 1 × the bet is PAY_UNIT). */
  total: number
  normal: number
  feature: number
  capped: boolean
  kills: number
  /** Cents; 0 for a blank spin and until played. */
  payout: number
  status: SpinStatus
  /** True when the round could not be played and the cost is returned: events is [], total 0, payout = cost. */
  refunded: boolean
  /** Epoch ms: when the player's page confirmed it had shown the spin; null until then. */
  seenAt: number | null
  createdAt: number
  /** Only in a single-spin reply; null until played. */
  events?: RoundEvent[] | null
}

/** A balance in a reply: the platform's, or the last one known (stale: true) when it can't be read. */
export type BalanceReply = { balance: number | null; stale?: true }

export type SpinReply = { spin: SpinView } & BalanceReply

/** What a spin was played under: the whole Rules, and the revision they came from. */
type Snapshot = Rules & { revisionId: number | null }

interface SpinRow {
  id: number
  player_id: string
  key: string
  tx_ref: string
  bet: number
  buy: 1 | 2 | 3 | null
  cost: number
  rules: Snapshot
  opening: ReelResult | null
  total: number
  normal: number
  feature: number
  capped: boolean
  kills: number
  payout: number
  events: RoundEvent[] | null
  status: SpinStatus
  refunded: boolean
  seen_at: Date | null
  created_at: Date
}

const view = (s: SpinRow, withEvents: boolean): SpinView => ({
  id: s.id, bet: s.bet, buy: s.buy, cost: s.cost, opening: s.opening, total: s.total, normal: s.normal, feature: s.feature, capped: s.capped,
  kills: s.kills, payout: s.payout, status: s.status, refunded: s.refunded, seenAt: s.seen_at ? s.seen_at.getTime() : null,
  createdAt: s.created_at.getTime(), ...(withEvents ? { events: s.events } : {}),
})

const badSpin = (message: string) => new HttpError(400, message, 'bad_spin')
const noSpin = () => new HttpError(404, 'No such spin', 'no_spin')
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export type Spins = ReturnType<typeof createSpins>

export function createSpins(o: {
  sql: Sql; platform: Platform; rules: RulesStore; draw: Draw; reelDraw: Draw; log: (...a: unknown[]) => void
}) {
  const { sql, platform, log } = o
  /** The last balance the platform told us per player (in memory; empty after a restart until a read). */
  const known = new Map<string, number>()
  /** One wallet step in flight per spin. */
  const inflight = new Map<number, Promise<number | null>>()

  const row = async (id: number) => (await sql<SpinRow[]>`select * from legion_spins_v2 where id = ${id}`)[0]

  function failed(what: string, s: SpinRow, err: unknown) {
    const why = err instanceof PlatformError ? `${err.code} (HTTP ${err.status || 'none'}): ${err.message}` : err
    log(`[spins] ${what} for spin ${s.id} (player ${s.player_id}) failed, will retry:`, why)
  }

  /** Step 3: play a debited spin, once. Returns the row as it now is. */
  async function play(id: number): Promise<SpinRow> {
    return sql.begin(async (tx) => {
      const [s] = await tx<SpinRow[]>`select * from legion_spins_v2 where id = ${id} for update`
      // `void` too: a debit confirmed after another process gave up on it for balance (a deploy overlap) still
      // gets its round, so a charged spin is never left unplayed
      if (s.events !== null || (s.status !== 'debiting' && s.status !== 'void')) return s
      const { revisionId: _revisionId, ...rules } = s.rules
      // The cost goes back whole when the round can't be played: a snapshot that is no longer valid rules (one from
      // before the rules changed shape), or a round that never ends
      const refund = async (why: string) => {
        log(`[spins] spin ${s.id} (player ${s.player_id}): ${why}, refunding ${s.cost}`)
        const [refunded] = await tx<SpinRow[]>`
          update legion_spins_v2 set total = 0, normal = 0, feature = 0, kills = 0, capped = false, payout = ${s.cost},
            events = ${tx.json([] as never)}, refunded = true, status = 'paying'
          where id = ${id} returning *`
        return refunded
      }
      const problems = checkRules(rules)
      if (problems.length) return refund(`its rules are no longer valid (${problems[0]})`)
      let r: ReturnType<typeof playRound>
      try {
        r = playRound(rules, o.draw, { record: true, reelDraw: o.reelDraw, buy: s.buy ?? undefined })
      } catch (err) {
        if (!(err instanceof Error && err.message === 'round too long')) throw err
        return refund('round too long')
      }
      const payout = payoutCents(s.bet, r.total)
      const [next] = await tx<SpinRow[]>`
        update legion_spins_v2 set opening = ${tx.json(r.opening as never)}, total = ${r.total}, normal = ${r.normal},
          feature = ${r.feature}, capped = ${r.capped}, kills = ${r.kills}, payout = ${payout},
          events = ${tx.json(r.events as never)}, status = ${payout > 0 ? 'paying' : 'settled'}
        where id = ${id} returning *`
      return next
    })
  }

  /** Moves one spin as far as the wallet lets it. Returns the balance after a fresh (not duplicate) move, if one was made. */
  async function step(id: number): Promise<number | null> {
    let fresh: number | null = null
    let s = await row(id)
    if (!s) return null
    const move = { playerId: s.player_id, ref: `undead legion spin ${s.id}` }
    if (s.status === 'debiting') {
      try {
        const r = await platform.debit({ ...move, txId: `bet:${s.tx_ref}`, amount: s.cost })
        if (!r.duplicate) known.set(s.player_id, (fresh = r.balance_after))
      } catch (err) {
        if (err instanceof PlatformError && err.code === 'insufficient_balance') {
          await sql`update legion_spins_v2 set status = 'void' where id = ${s.id} and status = 'debiting'`
        } else failed('debit', s, err)
        return fresh
      }
      s = await play(s.id)
    }
    if (s.status === 'paying') {
      try {
        const r = await platform.credit({ ...move, txId: `win:${s.tx_ref}`, amount: s.payout })
        if (!r.duplicate) known.set(s.player_id, (fresh = r.balance_after))
      } catch (err) {
        failed('credit', s, err)
        return fresh
      }
      await sql`update legion_spins_v2 set status = 'settled' where id = ${s.id} and status = 'paying'`
    }
    return fresh
  }

  function advance(id: number): Promise<number | null> {
    const running = inflight.get(id)
    if (running) return running
    const p = step(id)
      .catch((err) => {
        log(`[spins] spin ${id}: unexpected error, will retry:`, err)
        return null
      })
      .finally(() => inflight.delete(id))
    inflight.set(id, p)
    return p
  }

  /** The player's balance for a reply: `fresh` if a move just gave one, else read from the platform, else the last known (stale). */
  async function balance(playerId: string, fresh: number | null = null): Promise<BalanceReply> {
    if (fresh !== null) return { balance: fresh }
    try {
      const { balance } = await platform.player(playerId)
      known.set(playerId, balance)
      return { balance }
    } catch (err) {
      log('[spins] balance read failed:', err instanceof PlatformError ? `${err.code} ${err.message}` : err)
      return { balance: known.get(playerId) ?? null, stale: true }
    }
  }

  async function reply(playerId: string, s: SpinRow, fresh: number | null = null): Promise<SpinReply> {
    return { spin: view(s, true), ...(await balance(playerId, fresh)) }
  }

  const spins = {
    balance,
    /** Note a balance the platform gave elsewhere (a session start). */
    remember(playerId: string, value: number) {
      known.set(playerId, value)
    },

    async spin(playerId: string, input: unknown): Promise<SpinReply> {
      if (!isObject(input)) throw badSpin('A spin is a JSON object { key, bet }')
      const key = input.key
      if (typeof key !== 'string' || !KEY.test(key)) throw badSpin('key must be 8 to 64 letters, digits, "_" or "-"')
      // a repeated key is the original spin, whatever the rules say now
      const [seen] = await sql<SpinRow[]>`select * from legion_spins_v2 where player_id = ${playerId} and key = ${key}`
      if (seen) return reply(playerId, seen)

      const bet = input.bet
      if (typeof bet !== 'number' || !Number.isInteger(bet)) throw badSpin('bet must be one of the bets shown, in cents')
      const buy = input.buy ?? null
      if (buy !== null && buy !== 1 && buy !== 2 && buy !== 3) throw badSpin('buy must be 1, 2 or 3')
      const live = await o.rules.live()
      if (!live.rules.betSteps.includes(bet)) throw badSpin("That bet isn't offered any more")
      if (buy !== null && !live.rules.buyFeature.enabled) throw new HttpError(400, "Buy Feature isn't available", 'buy_off')
      // the price the player was shown must still be the live one (a missing or different price is refused)
      if (buy !== null && input.price !== live.rules.buyFeature.price[buy - 1]) {
        throw new HttpError(400, 'The Buy Feature price changed', 'price_changed')
      }
      // what the debit takes, fixed here from the rules the spin is made under (and kept for every retry and a refund)
      const cost = buy === null ? bet : bet * live.rules.buyFeature.price[buy - 1]
      const snapshot: Snapshot = { ...structuredClone(live.rules), revisionId: live.revisionId }
      const made = await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext(${`legion_player:${playerId}`}))`
        const [again] = await tx<SpinRow[]>`select * from legion_spins_v2 where player_id = ${playerId} and key = ${key}`
        if (again) return { row: again, isNew: false }
        const [{ n }] = await tx<{ n: number }[]>`
          select count(*) as n from legion_spins_v2 where player_id = ${playerId} and status in ('debiting', 'paying')`
        if (n >= MAX_OPEN) throw new HttpError(429, `${MAX_OPEN} spins are still waiting on the wallet. Try again shortly.`, 'too_many_open')
        const [inserted] = await tx<SpinRow[]>`
          insert into legion_spins_v2 (player_id, key, bet, buy, cost, rules)
          values (${playerId}, ${key}, ${bet}, ${buy}, ${cost}, ${tx.json(snapshot as never)})
          returning *`
        return { row: inserted, isNew: true }
      })
      if (!made.isNew) return reply(playerId, made.row)
      const fresh = await advance(made.row.id)
      return reply(playerId, await row(made.row.id), fresh)
    },

    async get(playerId: string, id: number): Promise<SpinReply> {
      const [s] = await sql<SpinRow[]>`select * from legion_spins_v2 where id = ${id} and player_id = ${playerId}`
      if (!s) throw noSpin()
      return reply(playerId, s)
    },

    /** Marks the spin as shown to the player, once: a repeat leaves seenAt as it was. */
    async seen(playerId: string, id: number): Promise<{ spin: SpinView }> {
      const [s] = await sql<SpinRow[]>`
        update legion_spins_v2 set seen_at = coalesce(seen_at, now()) where id = ${id} and player_id = ${playerId} returning *`
      if (!s) throw noSpin()
      return { spin: view(s, true) }
    },

    /** The player's spins, newest first, PAGE at a time, without events; `next` is the `before` for the next page. */
    async list(playerId: string, before?: number): Promise<{ spins: SpinView[]; next: number | null }> {
      const rows = await sql<SpinRow[]>`
        select id, player_id, key, tx_ref, bet, buy, cost, rules, opening, total, normal, feature, capped, kills, payout,
          null::jsonb as events, status, refunded, seen_at, created_at
        from legion_spins_v2 where player_id = ${playerId} ${before === undefined ? sql`` : sql`and id < ${before}`}
        order by id desc limit ${PAGE + 1}`
      const page = rows.slice(0, PAGE)
      return { spins: page.map((s) => view(s, false)), next: rows.length > PAGE ? page[page.length - 1].id : null }
    },

    /** Spins not settled yet (debiting, paying; oldest first), the newest spin of any status, and the newest played spin not yet seen, for /me. */
    async openLastUnseen(playerId: string): Promise<{ open: SpinView[]; last: SpinView | null; unseen: SpinView | null }> {
      const open = await sql<SpinRow[]>`
        select * from legion_spins_v2 where player_id = ${playerId} and status in ('debiting', 'paying') order by id`
      const [last] = await sql<SpinRow[]>`select * from legion_spins_v2 where player_id = ${playerId} order by id desc limit 1`
      const [unseen] = await sql<SpinRow[]>`
        select * from legion_spins_v2
        where player_id = ${playerId} and status in ('paying', 'settled') and seen_at is null and events is not null
        order by id desc limit 1`
      return { open: open.map((s) => view(s, false)), last: last ? view(last, false) : null, unseen: unseen ? view(unseen, true) : null }
    },

    /** Retries every spin waiting on the wallet: one player's (concurrently), or everyone's (10 at a time). */
    async settlePending(playerId?: string): Promise<void> {
      const waiting = await sql<{ id: number }[]>`
        select id from legion_spins_v2 where status in ('debiting', 'paying') ${playerId ? sql`and player_id = ${playerId}` : sql``}
        order by id limit 1000`
      const ids = waiting.map((r) => r.id)
      const batch = playerId ? ids.length || 1 : 10
      for (let i = 0; i < ids.length; i += batch) await Promise.all(ids.slice(i, i + batch).map(advance))
    },

    /** Waits for the wallet calls in flight (before closing the database). */
    async idle() {
      await Promise.allSettled([...inflight.values()])
    },
  }
  return spins
}
