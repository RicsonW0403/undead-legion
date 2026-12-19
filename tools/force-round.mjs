// Finds a seeded round of a given shape and prints a ?force= string that replays it exactly in local mode, with the
// beat indexes worth a screenshot. Every draw of the round (and of its reel layout) is recorded as label:value, so
// src/local-backend.js forcedDraw serves them back in order; the string is checked by replaying it here first.
// Usage: node tools/force-round.mjs [long|takeover|chest|feature|boss|bossFail|revive|horn|crit|counter|stage|woundedHeal|bigWin|mega|epic|legendary|bossFail3|legionUp] [maxSeed=20000; legendary 200000]
//   long:     the longest round that enters Feature Spin from a chest and comes back (for tools/perf-check.mjs)
//   takeover: a short round with a Feature Spin takeover
//   chest:    a short round with a heal and a gold chest
//   feature:  a round that enters Feature Spin from a chest
//   boss:     the shortest round whose Feature Spin fells the Undead Lord (has a bossFall)
//   bossFail: the shortest round where the Lord appears and survives (a boss, no bossFall)
//   revive:   the shortest round with a Revival
//   horn:     the shortest round with a War Horn
//   crit:     the shortest round with a crit hit in the normal world (a one-hit kill, before any Feature Spin)
//   counter:  the shortest round with a monster's counter
//   stage:    the shortest round with a kill whose look-ahead (annotate in src/playback.js) has a stage rise
//   woundedHeal: the shortest round whose first heal lands on a wounded soldier, its gain a quarter of the bar or more
//   bigWin:   the shortest round whose end plays a big win (annotate's end.big: 10× or more), below 100× and with no
//             Feature Spin, so Auto goes on after it
//   mega, epic: the shortest round whose only big win ends on that tier (MEGA 50× or more, EPIC 200× or more)
//   legendary: the shortest round with everything Part 3's screens need at their largest: a tier 3 Feature Spin that fells
//             the Giant and wins 1,000× or more, uncapped, with a crit and a plain hit that leave it standing, a stage
//             banner of both kinds (a new tier, and from stage 6) and a kill popup with nothing after it (popupKill)
//   bossFail3: the shortest tier 3 Feature Spin that ends with the Giant standing
//   legionUp: the shortest round whose first Feature Spin soldier has a Legion Strength above ×1 (legendary's is below)
// No shape caps: no seed in 1-200000 reaches 5,000× (legion-test draws MAX WIN from a synthetic capped round).
import { pathToFileURL } from 'node:url';
import { playRound } from '../server/engine.ts';
import { PAY_UNIT, RULES, seededDraw } from '../server/legion-rules.ts';
import { forcedDraw } from '../src/local-backend.js';
import { annotate, bigWinTier, stateAt } from '../src/playback.js';

const has = (ev, e) => ev.some(x => x.e === e);
const fromChest = ev => ev.some((x, i) => x.e === 'enterFeature' && i > 0 && ev[i - 1].e === 'featureChest');
/** The index of the first crit hit in the normal world (before any enterFeature), or -1. */
export const normalCrit = ev => {
  const i = ev.findIndex(x => x.e === 'hit' && x.crit);
  const enter = ev.findIndex(x => x.e === 'enterFeature');
  return i >= 0 && (enter < 0 || i < enter) ? i : -1;
};
/**
 * The first heal that lands on a soldier below its max HP (the state before it, folded over annotate): { i, shown },
 * `shown` the share of the bar its pale-green gain covers (up to the max), or null.
 */
export const woundedHeal = ev => {
  const beats = annotate(ev);
  for (let i = 0; i < beats.length; i++) {
    if (beats[i].e !== 'heal') continue;
    const sol = stateAt(beats, i - 1).soldier;
    if (sol != null && sol.hp < sol.maxHp) return { i, shown: (Math.min(beats[i].soldierHp, sol.maxHp) - sol.hp) / sol.maxHp };
  }
  return null;
};
/** The tier (0..3, as bigWinTier) of the round's only big win (its end's or its Feature result's), or -1 with none or several. */
const onlyBig = ev => {
  const bigs = annotate(ev).map(x => x.big ?? x.result?.big).filter(Boolean);
  return bigs.length === 1 ? bigWinTier(bigs[0].to) : -1;
};
/** A beat that is a kill at a red streak (6 or more) with no chest, stage or Giant after it: a plain popup. */
export const popupKill = x => x.e === 'kill' && x.streak >= 6 && x.ahead.stage == null && x.ahead.chests.length === 0 && !x.ahead.boss;
/** The only Feature Spin of the round is of tier 3 (its exitFeature), or null. */
const tier3Exit = ev => {
  const enter = ev.filter(x => x.e === 'enterFeature');
  return enter.length === 1 && enter[0].tier === 3 ? ev.find(x => x.e === 'exitFeature') ?? null : null;
};
const isLegendary = ev => {
  const end = ev.at(-1);
  if (end.capped || end.total < 1000 * PAY_UNIT || tier3Exit(ev)?.cleared !== true) return false;
  const beats = annotate(ev);
  const some = ok => beats.some(ok);
  return some(x => x.e === 'bossHit' && x.crit && x.bossHp > 0) && some(x => x.e === 'bossHit' && !x.crit && x.bossHp > 0)
    && some(x => x.ahead?.stageInfo?.tier != null) && some(x => x.ahead?.stageInfo?.mult != null) && some(popupKill) && onlyBig(ev) === 3;
};
const SHAPES = {
  long: { ok: ev => fromChest(ev) && has(ev, 'exitFeature') && has(ev, 'takeover'), score: ev => ev.length },
  takeover: { ok: ev => has(ev, 'takeover'), score: ev => -ev.length },
  chest: { ok: ev => has(ev, 'heal') && has(ev, 'gold'), score: ev => -ev.length },
  feature: { ok: ev => fromChest(ev) && has(ev, 'exitFeature'), score: ev => -ev.length },
  boss: { ok: ev => has(ev, 'bossFall'), score: ev => -ev.length },
  bossFail: { ok: ev => has(ev, 'boss') && !has(ev, 'bossFall'), score: ev => -ev.length },
  revive: { ok: ev => has(ev, 'revive'), score: ev => -ev.length },
  horn: { ok: ev => has(ev, 'horn'), score: ev => -ev.length },
  crit: { ok: ev => normalCrit(ev) >= 0, score: ev => -ev.length },
  counter: { ok: ev => has(ev, 'counter'), score: ev => -ev.length },
  stage: { ok: ev => annotate(ev).some(x => x.e === 'kill' && x.ahead.stage != null), score: ev => -ev.length },
  woundedHeal: { ok: ev => woundedHeal(ev)?.shown >= 0.25, score: ev => -ev.length },
  bigWin: { ok: ev => !!annotate(ev).at(-1)?.big && ev.at(-1).total < 100 * PAY_UNIT && !has(ev, 'enterFeature'), score: ev => -ev.length },
  mega: { ok: ev => ev.at(-1).total >= 50 * PAY_UNIT && onlyBig(ev) === 1, score: ev => -ev.length },
  epic: { ok: ev => ev.at(-1).total >= 200 * PAY_UNIT && onlyBig(ev) === 2, score: ev => -ev.length },
  legendary: { ok: isLegendary, score: ev => -ev.length, seeds: 200_000 }, // rare: 8 of seeds 1-200000 fell a tier 3 Giant
  bossFail3: { ok: ev => tier3Exit(ev)?.cleared === false && has(ev, 'boss'), score: ev => -ev.length },
  legionUp: { ok: ev => annotate(ev).find(x => x.power?.full)?.power.legion > 1, score: ev => -ev.length },
};

/** A draw that records every (label, value) it serves. */
function recording(draw, log) {
  return (n, label) => {
    const v = draw(n, label);
    log.push(`${label}:${v}`);
    return v;
  };
}

/** Plays seed `seed` and returns its events and the force string that reproduces it. */
export function recordRound(seed) {
  const log = [];
  const r = playRound(RULES, recording(seededDraw(seed), log), { record: true, reelDraw: recording(seededDraw(seed + 1000), log) });
  return { events: r.events, force: log.join(',') };
}

/** Replays a force string the way the page does (one forcedDraw for the round, one for the reels); throws on a miss. */
export function replay(force) {
  const miss = (n, label) => { throw new Error(`force string ran out at ${label}`); };
  return playRound(RULES, forcedDraw(force, miss), { record: true, reelDraw: forcedDraw(force, miss) }).events;
}

/** The best round of a shape in seeds 1-maxSeed (20000, or the shape's own `seeds` where it is rarer than that). */
export function findRound(shape = 'long', maxSeed = SHAPES[shape]?.seeds ?? 20000) {
  const { ok, score } = SHAPES[shape];
  let best = null;
  for (let seed = 1; seed <= maxSeed; seed++) {
    const ev = playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) }).events;
    if (ok(ev) && (!best || score(ev) > best.score)) best = { seed, score: score(ev) };
  }
  if (!best) throw new Error(`no ${shape} round in seeds 1-${maxSeed}`);
  const { events, force } = recordRound(best.seed);
  if (JSON.stringify(replay(force)) !== JSON.stringify(events)) throw new Error('the force string does not replay the round');
  return { seed: best.seed, events, force };
}

/** The index of the first event of each type. */
export function landmarks(events) {
  const out = {};
  events.forEach((x, i) => { if (!(x.e in out)) out[x.e] = i; });
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const shape = process.argv[2] ?? 'long';
  const { seed, events, force } = findRound(shape, process.argv[3] ? Number(process.argv[3]) : undefined);
  console.error(`seed ${seed}: ${events.length} events, total ${events.at(-1).total}; first beat of each kind:`, JSON.stringify(landmarks(events)));
  console.error(events.map((x, i) => `${i}:${x.e}`).join(' '));
  console.log(force);
}
