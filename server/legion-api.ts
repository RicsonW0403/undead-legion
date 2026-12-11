// The player API. Every route needs a game session (x-session-token, see sessions.ts; 401 no_session
// without one, checked in api.ts) and first retries the player's spins left waiting on the wallet
// (spins.settlePending).
//
//   GET  /api/legion/me              { player, balance, stale?, rules: Rules, open: SpinView[], last: SpinView | null,
//                                    unseen: SpinView | null }
//                                    open: spins not settled yet (debiting | paying), oldest first
//                                    last: the newest spin, whatever its status (null if none)
//                                    unseen: the newest played spin (paying | settled) the page hasn't marked seen,
//                                    with its events, so a reload can replay it (null if none)
//   POST /api/legion/spins           { key, bet, buy?, price? } → { spin: SpinView, balance, stale? }   the spin is played at once
//                                    and comes back with its events. bet: one of the live betSteps, else 400 bad_spin
//                                    "That bet isn't offered any more". buy: absent or null for a spin, or 1, 2, 3 to buy
//                                    a Feature Spin of that tier for bet × buyFeature.price[buy - 1] (the spin's cost,
//                                    fixed when it is made); any other buy is 400 bad_spin, and 400 buy_off when the
//                                    live rules have buyFeature.enabled false. A buy must also send price: the integer
//                                    × the bet the player was shown, equal to the live buyFeature.price[buy - 1], else
//                                    400 price_changed (a missing price too; nothing is made or debited). 400 bad_spin (with the reason), 429
//                                    too_many_open; a repeated key → the original spin, whatever buy, price and the prices say now.
//                                    status debiting: the wallet is down, poll GET /api/legion/spins/:id;
//                                    void: refused for balance; paying: the credit is retried, poll the spin.
//   GET  /api/legion/spins/:id       { spin: SpinView, balance, stale? }   404 no_spin
//   POST /api/legion/spins/:id/seen  {} → { spin: SpinView }   sets seenAt once; a repeat leaves it. 404 no_spin
//   GET  /api/legion/spins?before=   { spins: SpinView[], next: id | null }   newest first, 20 a page, no events
//
// balance: the platform's, in cents; when it can't be read, the last one known with stale: true
// (null if none is known since the server started).
// SpinView: { id, bet, buy, cost, opening, total, normal, feature, capped, kills, payout, status, refunded, seenAt,
// createdAt, events? }
// (bet, cost and payout in cents; buy 1 | 2 | 3 | null; total/normal/feature in pay units, PAY_UNIT per bet; epoch ms);
// see spins.ts.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { HttpError, match, readJson, send } from './http.ts'
import type { RulesStore } from './rules-store.ts'
import type { SessionPlayer } from './sessions.ts'
import type { Spins } from './spins.ts'

type Ctx = { req: IncomingMessage; url: URL; params: Record<string, string>; player: SessionPlayer }
type Route = { method: string; pattern: string; run: (c: Ctx) => Promise<unknown> }

const ID = /^\d{1,15}$/

/** The spin id in the path; anything else is no spin. */
function spinId(raw: string): number {
  if (!ID.test(raw)) throw new HttpError(404, 'No such spin', 'no_spin')
  return Number(raw)
}

export function createLegionApi(o: { spins: Spins; rules: RulesStore }) {
  const { spins } = o
  const ROUTES: Route[] = [
    {
      method: 'GET', pattern: '/api/legion/me',
      run: async ({ player }) => {
        const [balance, live, rest] = await Promise.all([spins.balance(player.id), o.rules.live(), spins.openLastUnseen(player.id)])
        return { player, ...balance, rules: live.rules, ...rest }
      },
    },
    {
      method: 'POST', pattern: '/api/legion/spins',
      run: async ({ req, player }) => {
        let body: unknown
        try {
          body = await readJson(req, 2_000)
        } catch (err) {
          if (err instanceof HttpError && err.status === 400) throw new HttpError(400, err.message, 'bad_spin')
          throw err
        }
        return spins.spin(player.id, body)
      },
    },
    {
      method: 'POST', pattern: '/api/legion/spins/:id/seen',
      run: async ({ req, params, player }) => {
        const id = spinId(params.id)
        await readJson(req, 2_000)
        return spins.seen(player.id, id)
      },
    },
    {
      method: 'GET', pattern: '/api/legion/spins/:id',
      run: async ({ params, player }) => spins.get(player.id, spinId(params.id)),
    },
    {
      method: 'GET', pattern: '/api/legion/spins',
      run: async ({ url, player }) => {
        const before = url.searchParams.get('before')
        if (before !== null && !ID.test(before)) throw new HttpError(400, 'before must be a spin id', 'bad_request')
        return spins.list(player.id, before === null ? undefined : Number(before))
      },
    },
  ]

  /** Returns true when the request was handled. */
  async function handle(req: IncomingMessage, res: ServerResponse, url: URL, player: SessionPlayer): Promise<boolean> {
    for (const route of ROUTES) {
      if (route.method !== req.method) continue
      const params = match(route.pattern, url.pathname)
      if (!params) continue
      await spins.settlePending(player.id)
      const body = await route.run({ req, url, params, player })
      return send(res, 200, body), true
    }
    return false
  }

  return { handle }
}
