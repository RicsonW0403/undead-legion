// The sound cues of a beat: pure (no AudioContext), so they can be tested. Each cue names an export of sfx.js and its
// arguments; the new L-xx sounds take { at, pitch, ... }: `at` seconds from the beat's start at this speed, `pitch`
// 0.9–1.1 by beat and layer (seeded, so a replay sounds the same). The times are the 1× ms of the beat's visuals.
import { horseRoars } from './assets.js';
import { rand } from './fx.js';
import { beatMs, BIG_BOOST, readBoard, TL } from './playback.js';

const K = TL.kill;
const hasFrom = (ev) => Array.isArray(ev?.from) && ev.from.length > 0;
const HEAVY = 1; // soldier type: Heavy Armour (Infantry 0, Heavy Armour 1, Knight 2)

/** The cues of beat `i` (event `ev`, played from state `before`) at `speed`: [{ sfx, args }]. */
export function beatCues(ev, before, { i, speed }) {
  const cues = [];
  const sec = beatMs(ev) / 1000 / speed;
  const s = (ms) => ms / 1000 / speed;
  // A new sound: its layer is its place in the beat, which sets its pitch.
  const add = (sfx, ms, extra) => cues.push({ sfx, args: [{ at: s(ms), pitch: 0.9 + 0.2 * rand(i, cues.length), ...extra }] });
  // A musical note keeps its exact pitch, so a scale (the stops, the count) always rises.
  const note = (sfx, ms, extra) => cues.push({ sfx, args: [{ at: s(ms), pitch: 1, ...extra }] });
  const old = (sfx, ...args) => cues.push({ sfx, args });
  const legion = !!before?.legion && before.world === 'feature';
  const big = (sol) => (sol?.hpMult ?? 0) >= BIG_BOOST || (sol?.atkMult ?? 0) >= BIG_BOOST;
  const chest = (kind) => {
    if (ev.dropped === true) return cues.push({ sfx: 'chest', args: [kind, { at: 0 }] });
    add('chestDrop', 0, { kind });
    add('chestLand', TL.drop.land, { kind });
    cues.push({ sfx: 'chest', args: [kind, { at: TL.drop.end / 1000 / speed }] });
  };
  switch (ev?.e) {
    case 'reels': {
      // The spin (L-01 to L-07, L-12). A feature-world reels beat (a stored V6.1 round) plays no near miss and no R7.
      const T = TL.spin;
      let read = readBoard(ev.cells);
      if (ev.world === 'feature') read = read.win === 3 ? { ...read, win: null, order: [], nearMiss: false } : { ...read, nearMiss: false };
      const stops = [T.stops[0], T.stops[1], read.nearMiss ? T.nearMiss.stop3 : T.stops[2]];
      const verdict = read.win != null && read.win !== 3 && read.nudge ? T.nudge[1] + T.verdict : stops[2] + T.verdict;
      add('leverPull', 0);
      add('reelDrone', T.spin, { sec: s(verdict - T.spin) });
      stops.forEach((ms, col) => note('reelStop', ms, { col }));
      if (read.nearMiss) { add('nearMissRiser', stops[1]); note('nearMissFail', stops[2]); } // L-06 is its verdict sound
      else if (read.win == null) add('emptySpin', verdict);
      else if (read.win === 3) {
        read.order.forEach((_, k) => note('countTick', verdict + k * T.frame, { k }));
        note('crystalFeature', verdict + (read.order.length - 1) * T.frame + 700);
      }
      break;
    }
    case 'summon':
      if (hasFrom(ev)) {
        // The normal world's opening summon (R6): a tick per framed cell, the orbs leave, the flight, the landing.
        const T = TL.summon;
        const level = ev.soldier?.level === 3 ? 3 : ev.soldier?.level === 2 ? 2 : 1;
        const head = (ev.from.length - 1) * T.frame + 700;
        const fly = head + T.toCentre + (level === 3 ? T.l3Hold : 0);
        const land = fly + (level === 3 ? 1000 : T.flight);
        ev.from.forEach((_, k) => note('countTick', k * T.frame, { k }));
        add('orbWhoosh', head);
        add('orbFly', fly);
        note('summonLand', land, { level });
        if (level === 3) note('levelThree', land);
      } else if (!legion) old(big(ev.soldier) ? 'boostBig' : 'summon');
      else {
        if (before.coffins > 0) old('coffin');
        if (!ev.queued) old(big(ev.soldier) ? 'boostBig' : 'summon'); // into the fight
        else if (before.coffins === 0) old('summon'); // a Reinforcement
      }
      break;
    case 'takeover': {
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
      if (ev.mult > 100) add('streakUp', K.reward, { n: Math.max(0, (ev.streak ?? 1) - 1) });
      if (ev.ahead?.stage != null) add('stageUp', K.stage[0]);
      const first = ev.ahead?.chests?.[0];
      if (first) { add('chestDrop', K.chest.burst, { kind: first }); add('chestLand', K.chest.land, { kind: first }); }
      add('coinIn', K.coins[1]); // it lands in the next beat: scheduled ahead, and Skip's hush cuts it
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
  }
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
