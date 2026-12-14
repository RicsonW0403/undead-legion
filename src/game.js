// The page's game logic without the DOM: when Spin (and the cabinet's lever) is allowed, the bet steps, whether Auto goes on after a round
// (and why it stops), and the rows of the paytable. Shared by local and server mode.
import { mult } from './format.js';
import { PPM } from '../server/legion-rules.ts';
import { BIG_WIN } from './playback.js';

export const AUTO_COUNTS = [10, 25, 50, 100];

/** Spin is allowed when nothing is playing or pending and the known balance covers the bet. */
export function canSpin({ playing, balance, bet, busy }) {
  return !playing && !busy && balance != null && balance >= bet;
}

/**
 * Which spin controls can be pressed now: `ready` (a press would start a spin, or retry the load), `spin` (the Spin
 * button, which is Strike ⚔ while a Strike is pending), `auto`, and `lever` (the cabinet's lever: Spin's rules, but it
 * never strikes). `allowed`: a spin may start (rounds.js spinAllowed); `loadFailed`: Spin tries the load again then;
 * `strike`: a Strike is pending.
 */
export function spinControls({ auto, loadFailed, busy, allowed, strike }) {
  const ready = !auto && (loadFailed ? !busy : allowed);
  return { ready, spin: ready || strike, auto: ready && !loadFailed, lever: ready && !strike };
}

/**
 * The next (dir > 0) or previous (dir < 0) step from `bet`, clamped at both ends. A bet that is not a step (the rules
 * changed) moves to the nearest step in that direction. `steps` is ascending.
 */
export function stepBet(steps, bet, dir) {
  if (dir > 0) return steps.find((s) => s > bet) ?? steps[steps.length - 1];
  if (dir < 0) return steps.findLast((s) => s < bet) ?? steps[0];
  return validBet(steps, bet);
}

/** `bet` if it is one of the steps, else the nearest step (the lower one when two are as near); `steps` is ascending. */
export function nearestBet(steps, bet) {
  return steps.reduce((best, s) => (Math.abs(s - bet) < Math.abs(best - bet) ? s : best), steps[0]);
}

/** `bet` if it is one of the steps (a saved bet), else the smallest step. */
export function validBet(steps, bet) {
  return steps.includes(bet) ? bet : steps[0];
}

/**
 * After an Auto round has played (and been marked seen): go on with one spin fewer, or stop and say why. `auto.left`
 * counts the spins still to play, the one just played included. Checked in this order:
 * error (seen failed, or the spin was refunded: its round couldn't be played), 'feature' (the round entered Feature
 * Spin), 'bigWin' (total ≥ 100× the bet, in pay units), 'done' (that was the last),
 * 'balance' (the balance shown is below the bet), then 'hidden': the tab is hidden, so wait. 'hidden' returns the
 * same `auto` (left kept), and the caller calls again once the tab is shown. Other fields of `auto` (the run's token)
 * are kept.
 * → { auto: { left, ... } | null, stop: null | 'feature' | 'bigWin' | 'balance' | 'error' | 'done' | 'hidden' }
 */
export function autoNext(auto, { spin, balanceShown, bet, error, hidden }) {
  if (!auto) return { auto: null, stop: null };
  const stop = (reason) => ({ auto: null, stop: reason });
  if (error || spin?.refunded) return stop('error');
  if (spin?.events?.some((ev) => ev.e === 'enterFeature')) return stop('feature');
  if ((spin?.total ?? 0) >= BIG_WIN) return stop('bigWin');
  if (auto.left <= 1) return stop('done');
  if (balanceShown == null || balanceShown < bet) return stop('balance');
  if (hidden) return { auto, stop: 'hidden' };
  return { auto: { ...auto, left: auto.left - 1 }, stop: null };
}

/** The local-mode test triggers in the Auto menu: a direct Feature Spin of tier 1, 2 or 3, or one from a chest. */
export const FEATURE_TESTS = [1, 2, 3, 'chest'];

/**
 * The forced draws (forcedDraw's spec) that make the next round open on Feature Spin `kind` under `rules`: a tier
 * 1, 2 or 3 opening, or ('chest') the strongest soldier opening (its first monster is protected, so it kills) with a
 * Feature Spin chest on that first kill. Null when the rules make it impossible (a band or the chest at 0%).
 */
export function featureForce(rules, kind) {
  const soldier = rules.opening.soldier.flat();
  const before = (bands, i) => bands.slice(0, i).reduce((a, b) => a + b, 0);
  if (kind === 1 || kind === 2 || kind === 3) {
    if (!(rules.opening.feature[kind - 1] > 0)) return null;
    return `opening:${before(soldier, 9) + before(rules.opening.feature, kind - 1)}`;
  }
  if (kind !== 'chest' || !(rules.chests.featurePpm.normal > 0)) return null;
  let best = -1;
  soldier.forEach((w, i) => {
    const atk = (k) => rules.soldiers[Math.floor(k / 3)].atk[k % 3];
    if (w > 0 && (best < 0 || atk(i) > atk(best))) best = i;
  });
  return best < 0 ? null : `opening:${before(soldier, best)},featureChest:0`;
}

/** Ppm as a percentage with 2 to 4 decimals (trailing zeros past 2 dropped), in integer math: 87400 → "8.74%", 585 → "0.0585%". */
export function percent(ppm) {
  const frac = String(ppm % (PPM / 100)).padStart(4, '0').replace(/0{1,2}$/, '');
  return `${Math.floor(ppm / (PPM / 100))}.${frac}%`;
}

/** A share of a weighted table as a percentage of its total weight (weights are ppm out of 1,000,000). */
const share = (weight, all) => percent(all === PPM ? weight : Math.round((weight * PPM) / all));
/** Hundredths as a multiplier, in integer math: 110 → "×1.10". */
const times = (h) => `×${Math.floor(h / 100)}.${String(h % 100).padStart(2, '0')}`;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

/**
 * The smallest and largest number of opening soldiers a Feature Spin of `tier` (1-3) can bring: the lowest and highest N
 * whose `count` weight is above zero.
 */
export function soldierRange(rules, tier) {
  const row = rules.featureSoldiers.count[tier - 1];
  const ns = row.map((w, i) => (w > 0 ? i + 1 : 0)).filter((n) => n > 0);
  return { min: Math.min(...ns), max: Math.max(...ns) };
}

const MONSTER_NAMES = ['Skeleton Soldier', 'Rotting Corpse', 'Ghoul', 'Death Knight', 'Lich King'];
const group = (n) => n.toLocaleString('en');
/** A hundredths value as a multiplier without needless decimals: 21700 → "217×", 150 → "×1.5" (prefix form below). */
const whole = (h) => `${group(h / 100)}×`;
const timesTrim = (h) => `×${h % 100 === 0 ? h / 100 : String(h / 100)}`;

function monsterRows(rules) {
  return rules.monsters.normal.map((n, i) => {
    const f = rules.monsters.feature[i];
    return { name: `${MONSTER_NAMES[n.tier - 1]}-${(i % 5) + 1}`, normalHp: n.hp, normalPay: mult(n.pay * 100), featureHp: f.hp, featurePay: mult(f.pay * 100) };
  });
}

function featureRows(rules) {
  const fs = rules.featureSoldiers;
  const b = rules.boss;
  const all = sum(b.treasure.map((w) => w.weight));
  const countRows = fs.count.map((row) => row.map((w, n) => `${n + 1}: ${percent(w)}`).join(', '));
  const strengthRows = fs.strength.map((row, t) => row.map((v, n) => (fs.count[t][n] === 0 ? '—' : times(v))).join(' / '));
  const slash = (list) => list.join(' / ');
  return {
    legion: fs.count.map((row, t) => row.map((w, n) => ({ chance: percent(w), strength: w === 0 ? '—' : times(fs.strength[t][n]) }))),
    countRows,
    strengthRows,
    countOdds: slash(countRows),
    strength: slash(strengthRows),
    quotas: b.quota.map(group),
    bossHps: b.hp.map(group),
    counters: b.counter.map(group),
    prizes: b.prize.map(whole),
    quota: slash(b.quota.map(group)),
    bossHp: slash(b.hp.map(group)),
    counter: slash(b.counter.map(group)),
    prize: slash(b.prize.map(whole)),
    treasure: b.treasure.map((w) => `${timesTrim(w.value)} (${share(w.weight, all)})`).join(', '),
    critMult: whole(b.critMult),
    horn: percent(b.hornPpm),
    revival: `${percent(rules.revival.ppm)} · ${rules.revival.hpPct}% HP · ${rules.revival.atkPct}% attack`,
  };
}

/**
 * The paytable's numbers, formatted:
 * - soldiers: [{ type, hp, atk: [L1, L2, L3], odds: [L1, L2, L3] }] (the opening's chance of each soldier and level);
 * - featureOpening: [tier 1, 2, 3], blank: the chance of an empty opening;
 * - monsters: [{ tier, normal: [{ hp, pay }], feature: [{ hp, pay }] }], pay as "0.43×";
 * - chests: heal { chance, values: [{ value, chance }] }, gold { chance, values: [{ value (×), chance }] },
 *   feature { normal, feature, tiers: [tier 1, 2, 3] } (the purple chest's chance in the normal world and in Feature Spin, then
 *   the tier it opens);
 * - streak: the kill streak's multipliers by kill count ("×1.10"); featureBoosts: { values: ["×2" …], tiers: [per tier, per
 *   value: its chance, or "—" for none] }; buy: { enabled, prices: [×bet for tier 1, 2, 3] } or null without Buy Feature;
 * - crit, maxWin, growth (per stage from stage 6), protectedKills, stageLength;
 * - monsterRows: [{ name: "Skeleton Soldier-1" … "Lich King-5", normalHp, normalPay, featureHp, featurePay }], the 25 monsters in table order;
 * - feature: the Feature Spin section as display strings, tiers 1 / 2 / 3 joined by " / ": countOdds (chance of 1 to 4 opening soldiers),
 *   strength (Legion Strength by soldier count), quota, bossHp, counter, prize, treasure (Lord's Treasure with chances), plus
 *   legion [tier][n-1] { chance, strength } and countRows / strengthRows by tier and the numbers critMult, horn, revival (strings);
 * - soldierRanges: [{ min, max }] the soldiers a Feature Spin of tier 1, 2, 3 can bring; featureMultRange: { min, max } of the soldiers' HP and attack multipliers (×).
 */
export function paytableRows(rules) {
  const tiers = [1, 2, 3, 4, 5];
  const byTier = (list) => (t) => list.filter((m) => m.tier === t).map((m) => ({ hp: m.hp, pay: mult(m.pay * 100) }));
  const weighted = (list, scale = 1) => {
    const all = sum(list.map((w) => w.weight));
    return list.map((w) => ({ value: w.value / scale, chance: share(w.weight, all) }));
  };
  const tierAll = sum(rules.featureTierFromChest);
  return {
    soldiers: rules.soldiers.map((s, type) => ({ type, hp: s.hp, atk: s.atk.slice(), odds: rules.opening.soldier[type].map(percent) })),
    featureOpening: rules.opening.feature.map(percent),
    blank: percent(rules.opening.blank),
    monsters: tiers.map((tier) => ({ tier, normal: byTier(rules.monsters.normal)(tier), feature: byTier(rules.monsters.feature)(tier) })),
    chests: {
      heal: { chance: percent(rules.chests.healPpm), values: weighted(rules.chests.heal) },
      gold: { chance: percent(rules.chests.goldPpm), values: weighted(rules.chests.gold, 100) },
      feature: {
        normal: percent(rules.chests.featurePpm.normal),
        feature: percent(rules.chests.featurePpm.feature),
        tiers: rules.featureTierFromChest.map((w) => share(w, tierAll)),
      },
    },
    streak: rules.streak.map(times),
    featureBoosts: {
      values: rules.featureSoldiers.multValues.map((v) => `×${v / 100}`),
      tiers: rules.featureSoldiers.multWeights.map((row) => row.map((w) => (w === 0 ? '—' : percent(w)))),
    },
    buy: rules.buyFeature ? { enabled: rules.buyFeature.enabled === true, prices: rules.buyFeature.price.slice() } : null,
    monsterRows: monsterRows(rules),
    feature: featureRows(rules),
    soldierRanges: [1, 2, 3].map((t) => soldierRange(rules, t)),
    featureMultRange: {
      min: Math.min(...rules.featureSoldiers.multValues) / 100,
      max: Math.max(...rules.featureSoldiers.multValues) / 100,
    },
    crit: percent(rules.critPpm),
    maxWin: mult(rules.maxWin * 100),
    growth: mult(rules.growth * 100),
    protectedKills: { ...rules.protectedKills },
    stageLength: { ...rules.stageLength },
  };
}
