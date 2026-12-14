// The playback model: pure, no DOM. An event script is folded into a SceneState (the shape src/scene.js reads), each
// event gets a duration, and the balance stays held back until the round has played.
import { coins } from './format.js';
import { PAY_UNIT } from '../server/legion-rules.ts';
import { S } from './strings.js';

export const BEAT_MS = { reels: 1400, summon: 700, monster: 500, hit: 380, counter: 380, kill: 550, heal: 700, gold: 800,
  featureChest: 900, enterFeature: 2000, fall: 700, takeover: 500, exitFeature: 1400, end: 900,
  legion: 1400, boss: 1800, horn: 1100, bossHit: 420, bossCounter: 420, revive: 1300, bossFall: 2400 };
/** The Feature Spin entry is longer at higher tiers: 2000 / 2600 / 3200 ms at 1× (an unknown tier counts as 1). */
/** A V7.2 Feature Spin that failed (exitFeature with cleared false) holds its reason banner: 2400 ms (a cleared or V6.1 one keeps 1400). */
const FAILED_EXIT_MS = 2400;
const ENTER_FEATURE_MS = [2000, 2600, 3200];
export const SPEEDS = [1, 2, 4];
export const DEFAULT_BEAT_MS = 400; // an event with no timing here (unknown, or a name like 'toString') still gets a beat

/**
 * A beat's length at 1×. Own keys only, so an inherited name such as 'toString' can't give NaN. A round that wins
 * nothing ends at once (its end beat lasts 0 ms, with no banner): the next spin follows straight on.
 */
export function beatMs(ev) {
  const e = ev?.e;
  if (e === 'end' && noWinEnd(ev)) return 0;
  if (e === 'exitFeature' && ev.cleared === false) return FAILED_EXIT_MS;
  if (e === 'enterFeature') return ENTER_FEATURE_MS[Math.min(Math.max(Math.trunc(Number(ev.tier)) || 1, 1), 3) - 1];
  return typeof e === 'string' && Object.hasOwn(BEAT_MS, e) ? BEAT_MS[e] : DEFAULT_BEAT_MS;
}
/** The end of a round that won nothing (and wasn't capped): no end banner, no hold. */
export const noWinEnd = (ev) => ev?.e === 'end' && ev.total === 0 && !ev.capped;
/** Pay units: a round that wins ≥ 100× the bet is a big win (its own line, and it stops Auto: design decision 13). */
export const BIG_WIN = 100 * PAY_UNIT;
/** A summon boost of ×10 or more (in hundredths): the purple-gold reveal and the big boost sound. */
export const BIG_BOOST = 1000;

/**
 * Forest, empty lane, total 0. `paused` holds the normal world while Feature Spin plays (scene.js reads it only to
 * bring the normal soldier back on exitFeature). `reels` stays the opening's; `featureReels` is the last Feature Spin
 * soldier's reels, shown in the reel box while Feature Spin plays (null before the first and after leaving).
 * `legion` is { count, strength } while a Feature Spin with coffins plays and `coffins` the ones still closed; `boss`
 * is { hp, maxHp, counter } while the Undead Lord is on the lane.
 */
export function initialState() {
  return { world: 'normal', reels: null, featureReels: null, soldier: null, queue: [], monster: null, kills: 0, stage: 1,
    streak: 0, total: 0, featureTier: 0, banner: null, paused: [], boss: null, legion: null, coffins: 0 };
}

/** The next state; the input is never mutated. */
export function apply(state, ev) {
  switch (ev.e) {
    case 'reels':
      if (state.world === 'normal' && state.paused.length === 0) return { ...state, reels: ev.cells.slice() };
      return state.world === 'feature' ? { ...state, featureReels: ev.cells.slice() } : state;
    case 'legion':
      return { ...state, legion: { count: ev.count, strength: ev.strength }, coffins: ev.count };
    case 'summon': {
      // A Feature Spin summon opens a coffin while any are closed (a War Horn Reinforcement comes after they are all open).
      const coffins = state.world === 'feature' && state.coffins > 0 ? state.coffins - 1 : state.coffins;
      return ev.queued ? { ...state, coffins, queue: [...state.queue, ev.soldier] } : { ...state, coffins, soldier: ev.soldier, streak: 0 };
    }
    case 'boss':
      return { ...state, monster: null, boss: { hp: ev.hp, maxHp: ev.hp, counter: ev.counter } };
    case 'bossHit':
      return state.boss ? { ...state, boss: { ...state.boss, hp: ev.bossHp } } : state;
    case 'bossCounter':
      return state.soldier ? { ...state, soldier: { ...state.soldier, hp: ev.soldierHp } } : state;
    case 'bossFall':
      return { ...state, total: ev.total };
    case 'revive':
      // The fallen soldier (its streak is still in state.streak) goes to the back of the queue with its new view and keeps the streak.
      return { ...state, queue: [...state.queue, { ...ev.soldier, keptStreak: state.streak }] };
    case 'monster':
      return { ...state, stage: ev.stage, monster: { tier: ev.tier, hp: ev.hp, maxHp: ev.hp, pay: ev.pay, protected: ev.protected } };
    case 'hit':
      return state.monster ? { ...state, monster: { ...state.monster, hp: ev.monsterHp } } : state;
    case 'counter':
    case 'heal':
      return state.soldier ? { ...state, soldier: { ...state.soldier, hp: ev.soldierHp } } : state;
    case 'kill':
      return { ...state, kills: state.kills + 1, streak: ev.streak ?? state.streak + 1, total: ev.total, monster: null };
    case 'gold':
    case 'end':
      return { ...state, total: ev.total };
    case 'enterFeature': {
      // A chest pauses the normal world (its soldier has just made a kill); a Feature Spin opening has none to pause.
      const paused = state.soldier
        ? [...state.paused, { soldier: state.soldier, queue: state.queue, kills: state.kills, stage: state.stage, streak: state.streak }]
        : state.paused;
      return { ...state, paused,
        world: 'feature', featureTier: ev.tier, featureReels: null, soldier: null, queue: [], kills: 0, stage: 1, streak: 0, monster: null,
        boss: null, legion: null, coffins: 0 };
    }
    case 'fall':
      return { ...state, soldier: null };
    case 'takeover': {
      const at = state.queue.findIndex((s) => s.id === ev.soldier);
      if (at < 0) return state;
      const { keptStreak, ...soldier } = state.queue[at];
      return { ...state, soldier, streak: keptStreak ?? 0, queue: state.queue.filter((_, k) => k !== at) };
    }
    case 'exitFeature': {
      if (state.paused.length === 0) return { ...state, soldier: null, monster: null, boss: null, legion: null, coffins: 0 };
      const p = state.paused[state.paused.length - 1];
      return { ...state, paused: state.paused.slice(0, -1), world: 'normal', featureTier: 0, featureReels: null, monster: null, boss: null, legion: null, coffins: 0,
        soldier: p.soldier, queue: p.queue, kills: p.kills, stage: p.stage, streak: p.streak ?? 0 };
    }
    default: // featureChest, and anything unknown
      return state;
  }
}

/** The state after events[0..i]; i < 0 (or no events) is the initial state. */
export function stateAt(events, i) {
  let s = initialState();
  const last = Math.min(i, events.length - 1);
  for (let k = 0; k <= last; k++) s = apply(s, events[k]);
  return s;
}

/** [{ i, at, ms }]: when each event starts and how long it lasts at this speed. */
export function timeline(events, speed = 1) {
  const out = [];
  let at = 0;
  for (let i = 0; i < events.length; i++) {
    const ms = beatMs(events[i]) / speed;
    out.push({ i, at, ms });
    at += ms;
  }
  return out;
}

/** The balance on screen: the payout is held back until the round has finished playing. */
export function shownBalance(balanceAfter, spin, finished) {
  return finished ? balanceAfter : balanceAfter - spin.payout;
}

/**
 * The line shown when the round ends, judged against what the round cost (a spin's bet, a buy's price): a refund; a
 * big win (payout ≥ cost and total ≥ 100× the bet); a win (payout ≥ cost); "Won back" (something, but less than the
 * cost: no jingle, however big the total); null for no win (no line: the next spin just follows). A buy that pays
 * less than its price is never celebrated.
 */
export function resultLine(spin) {
  if (spin.refunded) return { text: S.refunded, kind: 'refund' };
  const covered = spin.payout > 0 && spin.payout >= (spin.cost ?? spin.bet);
  if (covered && spin.total >= BIG_WIN) return { text: S.bigWin(coins(spin.payout)), kind: 'big' };
  if (covered) return { text: S.won(coins(spin.payout)), kind: 'win' };
  if (spin.payout > 0) return { text: S.wonBack(coins(spin.payout)), kind: 'info' };
  return null;
}
