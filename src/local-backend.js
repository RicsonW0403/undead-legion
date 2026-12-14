// Local mode: the whole game in this browser, with demo coins saved in localStorage.
// Implements the backend interface the page uses; the server backend (src/server-backend.js) has the same one:
//
//   me()                  → { balance, rules, open: [], last: SpinView | null, unseen: SpinView | null, local: true }
//   spin({ key, bet, buy?, price? }) → { spin: SpinView (with events), balance }   the round is played at once; balance includes the payout
//                        buy 1, 2 or 3: a Buy Feature of that tier, costing bet × its price (rules.buyFeature); `price` is
//                        the × the bet the page showed, and must equal the live price[buy − 1] (else price_changed)
//   getSpin(id)           → { spin, balance }
//   seen(id)              → { spin }   marks the spin as shown (seenAt), once
//   spins({ before })     → { spins (no events, newest first, 20 a page), next (pass as before) or null }
//   topUp()               → { balance }   +1,000 coins, only while the balance is below the smallest bet
//
// SpinView (as the server's): { id, bet, buy (1|2|3|null), cost (cents: the bet, or a buy's price), opening, total, normal, feature, capped, kills, payout, status, seenAt,
// createdAt, refunded, events? }. Money is in cents, totals in pay units (10,000 to the bet), times are epoch ms. Local
// spins never wait on a wallet: they go straight to 'settled'. A round the engine cannot finish ('round too long')
// is refunded as on the server: payout = cost, refunded true, events [], totals 0.
// `unseen` is the newest spin not yet marked seen that has events (an empty array counts), for the page to replay.
// The save keeps the last 200 spins, with events only on the newest 20. Every change is saved before the call
// resolves. Errors carry a `code`: 'insufficient_balance' | 'bad_spin' | 'buy_off' | 'price_changed' | 'no_spin' | 'topup_refused'.
//
// The odds are the stand-in admin's saved rules (undead-legion-test-rules-v2) when they pass checkRules, else the sheet's.
import { payoutCents, playRound } from '../server/engine.ts';
import { checkRules, RULES } from '../server/legion-rules.ts';
import { cryptoInt } from './random.js';

const KEY = 'undead-legion-local-v2';
export const RULES_KEY = 'undead-legion-test-rules-v2';
const START_BALANCE = 100_000_000; // 1,000,000 coins
const TOP_UP = 100_000; // 1,000 coins
const KEEP = 200; // spins kept in the save
const KEEP_EVENTS = 20; // of those, the newest keep their events
const PAGE = 20;
const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

const fail = (code, message) => Object.assign(new Error(message), { code });
const copy = v => (v == null ? v : structuredClone(v));
const fresh = () => ({ v: 1, balance: START_BALANCE, nextId: 1, spins: [] });
const isObject = x => x != null && typeof x === 'object' && !Array.isArray(x);
const validSave = s => isObject(s) && s.v === 1 && Number.isInteger(s.balance) && s.balance >= 0
  && Number.isInteger(s.nextId) && Array.isArray(s.spins);
// The page's view of a saved spin: without the spin key; events only when asked for (and kept).
const view = ({ key, events, ...spin }, withEvents) => copy(withEvents && events !== undefined ? { ...spin, events } : spin);

/** The stand-in admin's rules if they are saved and valid, else the sheet's; always a copy. */
export function localRules(storage = globalThis.localStorage) {
  try {
    const r = JSON.parse(storage.getItem(RULES_KEY));
    if (r && checkRules(r).length === 0) return r;
  } catch { /* none or unreadable */ }
  return structuredClone(RULES);
}

/**
 * A draw that serves queued values per label, from `spec` ('opening:3025,featureChest:0,featureChest:0': the same
 * label may repeat), and `fallback(n, label)` otherwise. Unknown labels and values that are not non-negative
 * integers are ignored; a value at or above n falls back too. Never throws, so a page URL can't break the game.
 * `draw.queue(spec)` adds more values the same way; `draw.clear(labels)` empties those labels' queues.
 */
export function forcedDraw(spec, fallback) {
  const queues = new Map();
  const draw = (n, label) => {
    const v = queues.get(label)?.shift();
    return v !== undefined && v < n ? v : fallback(n, label);
  };
  draw.queue = (more) => {
    for (const part of String(more ?? '').split(',')) {
      const [label, value, ...rest] = part.split(':').map(s => s.trim());
      if (!label || rest.length || !/^\d+$/.test(value ?? '') || !LABELS.has(label)) continue;
      if (!queues.has(label)) queues.set(label, []);
      queues.get(label).push(Number(value));
    }
  };
  draw.clear = (labels) => { for (const l of labels) queues.delete(l); };
  draw.queue(spec);
  return draw;
}
const LABELS = new Set(['opening', 'featureTier', 'soldierType', 'soldierLevel', 'hpMult', 'atkMult', 'protected', 'tier',
  'config', 'crit', 'heal', 'healAmount', 'gold', 'goldMult', 'featureChest', 'reel',
  'soldierCount', 'bossCrit', 'treasure', 'revive', 'horn']);

export function createLocalBackend({ storage = globalThis.localStorage, draw = n => cryptoInt(n), reelDraw = n => cryptoInt(n), rules, now = Date.now } = {}) {
  const liveRules = () => rules ?? localRules(storage);

  function load() {
    try {
      const parsed = JSON.parse(storage.getItem(KEY));
      if (validSave(parsed)) return parsed;
    } catch { /* corrupted: start fresh */ }
    return fresh();
  }
  function save(s) {
    if (s.spins.length > KEEP) s.spins.splice(0, s.spins.length - KEEP);
    for (const sp of s.spins.slice(0, Math.max(0, s.spins.length - KEEP_EVENTS))) delete sp.events;
    storage.setItem(KEY, JSON.stringify(s));
  }
  const find = (s, id) => s.spins.find(sp => sp.id === Number(id));
  const hasEvents = sp => Array.isArray(sp.events);

  return {
    async me() {
      const s = load();
      const last = s.spins.at(-1);
      const unseen = s.spins.findLast(sp => sp.seenAt == null && hasEvents(sp));
      return {
        balance: s.balance,
        rules: copy(liveRules()),
        open: [],
        last: last ? view(last, false) : null,
        unseen: unseen ? view(unseen, true) : null,
        local: true,
      };
    },

    async spin(input) {
      const s = load();
      const { key, bet } = input ?? {};
      const buy = input?.buy ?? null;
      if (typeof key !== 'string' || !KEY_RE.test(key)) throw fail('bad_spin', 'Bad spin key');
      const same = s.spins.find(sp => sp.key === key);
      if (same) return { spin: view(same, true), balance: s.balance };
      const live = liveRules();
      if (!Number.isInteger(bet) || !live.betSteps.includes(bet)) throw fail('bad_spin', "That bet isn't offered");
      if (buy !== null && buy !== 1 && buy !== 2 && buy !== 3) throw fail('bad_spin', 'buy must be 1, 2 or 3');
      if (buy !== null && !live.buyFeature.enabled) throw fail('buy_off', "Buy Feature isn't available");
      if (buy !== null && input.price !== live.buyFeature.price[buy - 1]) throw fail('price_changed', 'The Buy Feature price changed');
      const cost = buy === null ? bet : bet * live.buyFeature.price[buy - 1];
      if (s.balance < cost) throw fail('insufficient_balance', 'Not enough coins');
      let spin;
      try {
        const r = playRound(live, draw, { record: true, reelDraw, buy: buy ?? undefined });
        spin = {
          opening: r.opening, total: r.total, normal: r.normal, feature: r.feature, capped: r.capped, kills: r.kills,
          payout: payoutCents(bet, r.total), refunded: false, events: r.events,
        };
      } catch (err) {
        if (!(err instanceof Error && err.message === 'round too long')) throw err;
        spin = { opening: null, total: 0, normal: 0, feature: 0, capped: false, kills: 0, payout: cost, refunded: true, events: [] };
      }
      const made = { id: s.nextId++, key, bet, buy, cost, ...spin, status: 'settled', seenAt: null, createdAt: now() };
      s.balance += spin.payout - cost;
      s.spins.push(made);
      save(s);
      return { spin: view(made, true), balance: s.balance };
    },

    async getSpin(id) {
      const s = load();
      const sp = find(s, id);
      if (!sp) throw fail('no_spin', 'No such spin');
      return { spin: view(sp, true), balance: s.balance };
    },

    async seen(id) {
      const s = load();
      const sp = find(s, id);
      if (!sp) throw fail('no_spin', 'No such spin');
      if (sp.seenAt == null) {
        sp.seenAt = now();
        save(s);
      }
      return { spin: view(sp, true) };
    },

    async spins({ before } = {}) {
      const s = load();
      const older = s.spins.filter(sp => before == null || sp.id < Number(before)).reverse();
      const page = older.slice(0, PAGE);
      return { spins: page.map(sp => view(sp, false)), next: older.length > PAGE ? page.at(-1).id : null };
    },

    async topUp() {
      const s = load();
      if (s.balance >= Math.min(...liveRules().betSteps)) throw fail('topup_refused', 'You can still afford a spin');
      s.balance += TOP_UP;
      save(s);
      return { balance: s.balance };
    },
  };
}
