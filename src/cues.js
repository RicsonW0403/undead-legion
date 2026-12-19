// The sound cues of a beat: pure (no AudioContext), so they can be tested. Each cue names an export of sfx.js and its
// arguments; the new L-xx sounds take { at, pitch, ... }: `at` real seconds from the beat's start at its speed, `pitch`
// 0.9–1.1 by beat and layer (seeded, so a replay sounds the same). The times are the beat ms of the beat's visuals,
// turned into real time as the player does (realMs: × PACE / s, s = beatSpeed(ev, speed): the button's speed for a
// battle beat, else 1), so a sound lands on its frame.
import { horseRoars } from './assets.js';
import { rand } from './fx.js';
import { beatMs, beatSpeed, BIG_BOOST, bigWinPlan, bigWinUps, featureBannerMs, MAXWIN, maxWinBolts, powerPlan, readBoard, realMs, RESULT, resultBigLen, resultKind, rewardPlan, spinStops, summonMoments, tapMarks, TL, treasureSteps, walkOf } from './playback.js';

const K = TL.kill;
const HEAVY = 1; // soldier type: Heavy Armour (Infantry 0, Heavy Armour 1, Knight 2)
const BIG_TICK_MS = 90; // the big win's and MAX WIN's counts tick this often (beat ms)

/** The cues of beat `i` (event `ev`, played from state `before`) with the button at `speed`: [{ sfx, args }]. */
export function beatCues(ev, before, { i, speed }) {
  const cues = [];
  const played = beatSpeed(ev, speed); // the speed this beat plays at
  const s = (ms) => realMs(ms, played) / 1000; // beat ms → real seconds
  const sec = s(beatMs(ev, played));
  // A new sound: its layer is its place in the beat, which sets its pitch.
  const add = (sfx, ms, extra) => cues.push({ sfx, args: [{ at: s(ms), pitch: 0.9 + 0.2 * rand(i, cues.length), ...extra }] });
  // A musical note keeps its exact pitch, so a scale (the stops, the count) always rises.
  const note = (sfx, ms, extra) => cues.push({ sfx, args: [{ at: s(ms), pitch: 1, ...extra }] });
  const old = (sfx, ...args) => cues.push({ sfx, args });
  const legion = !!before?.legion && before.world === 'feature';
  const big = (sol) => (sol?.hpMult ?? 0) >= BIG_BOOST || (sol?.atkMult ?? 0) >= BIG_BOOST;
  // The big win (decision 18) from `from` beat ms: a tick every 90 ms while it counts, a fanfare as it passes each tier.
  const bigWin = (b, from = 0) => {
    const plan = bigWinPlan(b.from, b.to);
    for (let ms = 0; ms < plan.count; ms += BIG_TICK_MS) note('bigWinTick', from + ms);
    for (const u of bigWinUps(b, plan)) note('bigWinTier', from + u.ms, { tier: u.tier });
  };
  // The enhancement wheel and the power-up (Part 3 Task 8, powerPlan): a tick on each stud step while a ring turns, a
  // thunk as each ring stops, a whoosh as each token drops in (over its drop), a chime as each arrives (a step higher
  // for each; none for a plain one, below ×1), and the fanfare with READY FOR BATTLE. No wheel's for a shared power-up.
  const power = (plan) => {
    const W = plan.wheel;
    if (!plan.shared) {
      for (let ms = W.start; ms < W.inner; ms += W.stud) add('wheelTick', ms);
      note('wheelStop', W.outer, { ring: 0 });
      note('wheelStop', W.inner, { ring: 1 });
    }
    plan.tokens.forEach((tk) => add('tokenIn', tk.at, { sec: s(TL.power.enter / plan.pace) }));
    plan.tokens.forEach((tk, k) => { if (!tk.plain) note('powerUp', tk.arrive, { k }); });
    if (plan.ready != null) note('readyFanfare', plan.ready);
  };
  const chest = (kind) => {
    const { token, toTotal } = rewardPlan(ev);
    if (token) add('streakUp', token.fly[1], { n: 6 }); // the gold's rate multiplies the reward
    if (toTotal) add('coinIn', toTotal[1]); // the kill's reward, held over its chests, lands on TOTAL
    if (ev.dropped === true) return cues.push({ sfx: 'chest', args: [kind, { at: 0 }] });
    add('chestDrop', 0, { kind, sec: s(TL.drop.land) }); // it falls until it lands
    add('chestLand', TL.drop.land, { kind });
    cues.push({ sfx: 'chest', args: [kind, { at: s(TL.drop.end) }] });
  };
  switch (ev?.e) {
    case 'reels': {
      // The spin (L-01 to L-07, L-12). A feature-world reels beat (a stored V6.1 round) has no near miss of either kind
      // and no R7.
      const T = TL.spin;
      let read = readBoard(ev.cells);
      const none = { nearMiss: false, soldierMiss: false, missLines: [] };
      if (ev.world === 'feature') read = read.win === 3 ? { ...read, win: null, order: [], ...none } : { ...read, ...none };
      const stops = spinStops(read);
      const verdict = read.win != null && read.win !== 3 && read.nudge ? T.nudge[1] + T.verdict : stops[2] + T.verdict;
      add('leverPull', 0);
      add('reelDrone', T.spin, { sec: s(verdict - T.spin) });
      stops.forEach((ms, col) => note('reelStop', ms, { col }));
      if (read.win != null && read.win !== 3 && read.nudge) note('reelStop', T.nudge[1], { col: 2 }); // the nudge lands
      // L-05 rises over column 3's slow stop; L-06 is its verdict
      if (read.nearMiss || read.soldierMiss) { add('nearMissRiser', stops[1], { sec: s(stops[2] - stops[1]) }); note('nearMissFail', stops[2]); }
      else if (read.win == null) add('emptySpin', verdict);
      else if (read.win === 3) {
        read.order.forEach((_, k) => note('countTick', verdict + k * T.frame, { k }));
        note('crystalFeature', featureBannerMs(read));
      }
      break;
    }
    case 'summon': {
      const m = summonMoments(ev);
      const plan = powerPlan(ev);
      if (plan) {
        // The first opening soldier: its chime as the wheel pops (its boosts are the tokens', not the big-boost
        // bells').
        old('summon');
        power(plan);
      } else if (m) {
        // The normal world's opening summon (R6): a tick per framed cell, the orbs leave, the flight, the landing.
        ev.from.forEach((_, k) => note('countTick', k * TL.summon.frame, { k }));
        add('orbWhoosh', m.head);
        add('orbFly', m.flight, { sec: s(m.drop - m.flight) }); // the flight, to the stand
        note('summonLand', m.land, { level: m.level });
        if (m.level === 3) note('levelThree', m.land);
      } else old((!legion || !ev.queued) && big(ev.soldier) ? 'boostBig' : 'summon');
      break;
    }
    case 'takeover': {
      const plan = powerPlan(ev);
      if (plan) { power(plan); break; }
      const taker = legion ? before.queue?.find((q) => q.id === ev.soldier) : null;
      if (taker && !taker.revived && big(taker)) old('boostBig'); // a revived soldier's bells rang at its summon
      break;
    }
    case 'monster': add('rise', 0); break;
    case 'hit': case 'bossHit':
      add('swing', TL.hit.contact);
      add('impact', TL.hit.contact + 30, { heavy: before?.soldier?.type === HEAVY });
      add('thump', TL.hit.contact + 30);
      if (ev.crit) add('critRing', TL.hit.contact);
      break;
    case 'counter': case 'bossCounter':
      if (ev.e === 'counter' && horseRoars(before?.monster)) add('horseRoar', TL.counter.windup);
      else add('monsterAttack', 0);
      if (ev.e === 'bossCounter') add('hammerCrash', TL.counter.contact);
      add('hurt', TL.counter.contact);
      break;
    case 'kill': {
      add('killChime', 0);
      const plan = rewardPlan(ev);
      if (plan.token) add('streakUp', plan.token.fly[1], { n: Math.max(0, (ev.streak ?? 1) - 1) }); // as its rate multiplies the reward
      if (ev.ahead?.stage != null) add('stageUp', K.stage[0]);
      const first = ev.ahead?.chests?.[0];
      if (first) { add('chestDrop', plan.chest.burst, { kind: first, sec: s(plan.chest.land - plan.chest.burst) }); add('chestLand', plan.chest.land, { kind: first }); }
      if (plan.toTotal) add('coinIn', plan.toTotal[1]); // the reward lands on TOTAL
      break;
    }
    case 'heal': chest('heal'); break;
    case 'gold': chest('gold'); break;
    case 'featureChest': chest('feature'); break;
    case 'enterFeature': old('rumble', sec); break;
    case 'fall': add('soldierFall', 0); break;
    case 'legion': old('monster'); break;
    case 'boss': old('bossAppear'); break;
    case 'horn': old('horn'); break;
    case 'revive': old('revive'); break;
    case 'bossFall': old('bossFall', sec); break;
    case 'exitFeature': {
      // The Feature result (RESULT): its big win first, if any; then a pop on each row, a tick on each treasure flip
      // step and a chime as it settles, the big win's tick while TOTAL WIN counts, and a soft bell with COLLECT.
      const r = ev.result;
      if (!r || typeof r.cleared !== 'boolean') break;
      if (r.big) bigWin(r.big);
      const pre = resultBigLen(r);
      const T = RESULT[resultKind(r)];
      const rows = r.cleared ? [...T.rows, T.boss, T.total[0]] : [...T.rows, T.total[0]]; // TOTAL WIN's row pops too
      for (const ms of rows) add('resultRow', pre + ms);
      if (r.cleared) {
        treasureSteps().forEach((ms) => add('treasureFlip', pre + ms));
        note('treasureSettle', pre + T.flip[1]);
      }
      for (let ms = T.total[0]; ms < T.total[1]; ms += BIG_TICK_MS) note('bigWinTick', pre + ms);
      note('collect', pre + T.collect);
      break;
    }
    case 'end': {
      if (ev.max) {
        // MAX WIN: the slam, a tick every 90 ms of the count (rising), the fanfare as it reaches the cap, and thunder
        // with each lightning step that has bolts (maxWinBolts, as the overlay draws them).
        const [from, to] = MAXWIN.count;
        note('maxWinSlam', MAXWIN.slam);
        for (let ms = from; ms < to; ms += BIG_TICK_MS) note('maxWinCount', ms, { k: (ms - from) / (to - from) });
        note('maxWinDone', to);
        for (let k = 0; k * MAXWIN.step < MAXWIN.len; k++) if (maxWinBolts(ev, k)) add('thunder', k * MAXWIN.step);
        break;
      }
      if (ev.big) bigWin(ev.big);
      break;
    }
  }
  for (const ms of walkOf(ev)?.steps ?? []) add('footstep', ms); // a new fighter walks in (Part 3 Task 9)
  return cues;
}

/**
 * `cues` for a beat whose frame came `ms` late: each timed sound (an `at` in seconds from the beat's start, in an
 * argument object) moves `ms` earlier, not before 0, so the sound matches the picture. Returns new cues.
 */
export function lagCues(cues, ms) {
  if (!(ms > 0)) return cues;
  const shift = (a) => (a && typeof a === 'object' && typeof a.at === 'number' ? { ...a, at: Math.max(0, a.at - ms / 1000) } : a);
  return cues.map((c) => ({ ...c, args: c.args.map(shift) }));
}

const OPENING_LATE = 100; // real ms: a beat always starts a few ms into a frame; from here on it is really late
/** Whether a cue opens its beat: untimed (the wheel's chime), or at 0. */
const opensBeat = (c) => !(c.args.find((a) => typeof a?.at === 'number')?.at > 0);
/**
 * The cues of beat `ev` (the button at `speed`) whose frame came `ms` real ms late (a hidden tab, a slow frame): an
 * overlay beat's (one with tap marks: the big win's long count) drop the ones it missed (cuesFrom), else a burst of
 * every passed tick and fanfare would play at once, but the sounds it opens with still play at once on a frame less than
 * OPENING_LATE late; any other beat's move earlier, not before 0 (lagCues), so its sound matches its picture, less the
 * footsteps it missed (they would all sound at once).
 */
export function lateCues(ev, cues, ms, speed = 1) {
  return tapMarks(ev, beatSpeed(ev, speed)).length ? cues.flatMap((c) => (ms < OPENING_LATE && opensBeat(c) ? [c] : cuesFrom([c], ms)))
    : lagCues(cues.filter((c) => c.sfx !== 'footstep' || c.args[0].at * 1000 >= ms), ms);
}

/**
 * `cues` from `ms` real ms into their beat on (a tap jumped there, src/player.js jump): the timed cues before it are
 * dropped (they were heard, or were skipped over), the rest move `ms` earlier; an untimed cue is dropped unless `ms`
 * is 0. Returns new cues.
 */
export function cuesFrom(cues, ms) {
  if (!(ms > 0)) return cues;
  const timed = (c) => c.args.find((a) => a && typeof a === 'object' && typeof a.at === 'number');
  return cues.flatMap((c) => {
    const a = timed(c);
    if (!a || a.at * 1000 < ms - 1e-6) return [];
    return [{ ...c, args: c.args.map((x) => (x === a ? { ...x, at: x.at - ms / 1000 } : x)) }];
  });
}
