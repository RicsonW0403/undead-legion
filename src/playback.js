// The playback model: pure, no DOM. An event script is folded into a SceneState (the shape src/scene.js reads), each
// event gets a duration, and the balance stays held back until the round has played.
import { coins, mult } from './format.js';
import { easeIn, hash, rand, trailValue, warp } from './fx.js';
import { PAY_UNIT, RULES, seededDraw, stageMult } from '../server/legion-rules.ts';
import { LINES, linesOf, layoutReels } from '../server/reels.ts';
import { S } from './strings.js';

/**
 * The beats' timelines at 1×, in ms. `hit` and `counter` are real ms with contact at the hit-stop's start; the rest are
 * animation ms. `reward` is a kill's reward (rewardPlan puts it together): it pops over the monster (`pop`), the
 * streak's rate flies into it from the stats bar (`streak`, from ×1.1) and multiplies it, the chests play (the first one
 * bursts out `chest.burst` ms after the rate is up or multiplied), a gold chest's rate flies into it (`gold`, ms into
 * the opening), and it flies to TOTAL over `toTotal`, from `leave` (by what it waited for: alone, after the streak's
 * rate, or ms into its last chest's opening); then TOTAL bumps over `bump`, on into the next beat (payIn). `heal` is ms
 * into a chest's opening. `kill.stage` is a stage banner's run in its kill beat (it comes
 * in as the stats bar shows the new stage, and leaves as the beat ends); `banner` (Part 3 Task 6, the demo's `banners`):
 * a banner sweeps in from the left over `sweep` ms, holds and sweeps out right over `sweep` ms, the boss banner over
 * `boss` of its beat with an S2 shake at `shake`. `walk` (Part 3 Task 9): how much longer a new fighter's beat is for
 * its walk in from its side to the middle (walkOf: when each walks).
 */
export const TL = {
  hit: { windup: 30, contact: 120, stop: 40, critStop: 60, bossCritStop: 60, back: [140, 260], toKill: 100 },
  counter: { windup: 40, contact: 120, stop: 40, back: [140, 260] },
  marks: { dmg: 900, crit: 1100 }, // a damage number's float from contact, on into the next beats (state.marks)
  kill: { fade: [60, 330], souls: [100, 650], soldierBack: [30, 210],
    stage: [300, 1900] },
  reward: { pop: [180, 530], streak: { fly: [530, 880], swell: [880, 1060] }, chest: { burst: 0, land: 300, end: 400 },
    gold: { pop: [300, 500], fly: [560, 860], swell: [860, 1040] },
    leave: { plain: 930, streak: 1360, heal: 560, gold: 1240, featureChest: 760 }, toTotal: 450, bump: 250 },
  rise: { up: 320, ripple: 420, labels: [320, 450] },
  banner: { sweep: 300, boss: [0, 1900], shake: 600 },
  // The Giant's entrance: the window darkens, the ground shakes, it rises, its bar fills; and its fall: in slow motion, a
  // white flash, it breaks up and sinks, then its pay rolls into TOTAL.
  boss: { dim: 500, quake: [500, 2500], rise: [1300, 2500], bar: [2500, 3100] },
  bossFall: { slow: 500, flash: 800, gone: 2000, pay: [2000, 2600] },
  drop: { burst: 60, land: 360, end: 500 },
  heal: 315,
  walk: { soldier: 500, monster: 500 },
  fall: { slow: 300, rate: 0.5, tip: 400, fade: [400, 850], gray: [700, 1100] },
  spin: { lever: [0, 150], back: [150, 350], spin: 150, stops: [950, 1150, 1350], settle: 120, overshoot: 6, verdict: 120,
    dim: [1470, 1720], empty: 1750, nudge: [1500, 1650], nearMiss: { slow: 1200, stop3: 2550, end: 3470 }, frame: 120, bump: 350,
    featureHold: 900 },
  summon: { frame: 120, bump: 350, toCentre: 300, l3Hold: 320, flight: 450, l3Flight: 700, l3Slow: 600, l3Rate: 0.5, drop: 220,
    tail: 300, l3Tail: 1100, l3Clear: 900 },
  // Part 3 Task 8 (the demo's wheel and soldier): the enhancement wheel on the overlay, then the soldier's power-up in
  // the battle window (powerPlan), in the design's ms. The full one plays all of it, wheel and power-up, `full.rate` times
  // as fast (the owner, 2026-12-18: about 13 s real, not 26): its steps, easings, sounds and tap marks all take that one
  // factor. A takeover's short one runs its wheel at `short.rate` and its power-up at the design's speed. `wheel`: the rings
  // pop over `pop`; from `start` the outer (ATK) ring turns `turns[0]` times clockwise to `outer` and the inner (HP) ring
  // `turns[1]` times the other way to `inner`, each stop a `flash`; the studs chase a step every `stud` while a ring
  // turns, then blink every `blink`; the result plate pops at `plate` over `platePop`; the wheel ends at `end`. The
  // power-up from the wheel's end: the first token at `lead`; a token drops in over `enter` and flies into the soldier
  // over `fly` (the demo's 500 ms wait runs from its drop, so it flies as the drop ends); on arrival its number rolls
  // over `roll[kind]` and `wait` follows; the soldier grows to `scale[n]` (n tokens in) over `grow`;
  // "READY FOR BATTLE" pops over `ready.pop` and holds `ready.hold` from its start; the
  // march over `march`, the soldier back to its size over `shrink`. The short power-up: every token at once, rolls
  // `short.roll`, marches `short.march`, no READY.
  power: {
    wheel: { pop: 450, start: 0, outer: 3600, inner: 4800, flash: 300, plate: 5100, platePop: 400, end: 6300, stud: 120, blink: 90 },
    turns: [6, 7], lead: 0, enter: 275, fly: 275, roll: { atk: 800, hp: 900, legion: 700 }, wait: { atk: 450, hp: 450, legion: 0 },
    scale: [1, 1.08, 1.14, 1.2], grow: 350, shrink: 300, ready: { pop: 450, hold: 1600 }, march: 1200,
    full: { rate: 1 }, short: { rate: 2, enter: 550, fly: 550, roll: 600, march: 600 },
  },
};

const EMPTY_READ = { win: null, level: 0, tier: 0, order: [], nudge: null, nearMiss: false, soldierMiss: false, missLines: [] };
const ROW_DIAG = [0, 1, 2, 6, 7];
/** The rows and diagonals, their cells in column order (column 3's last: it would finish them). */
const PAIR_LINES = ROW_DIAG.map((l) => [...LINES[l]].sort((a, b) => (a % 3) - (b % 3)));
const hasRowDiag = (cells, sym) => linesOf(cells, sym).some((l) => ROW_DIAG.includes(l));
/**
 * What a board shows, for any value (a stored board with no line is read as it stands). `order` is the winning cells:
 * the first line's cells, then the other copies row-major. `nudge` (a soldier win with a row or diagonal line) is column 3
 * as shown before it slides one cell into place: 'down' [c5, c8, x] or 'up' [x, c2, c5], whichever leaves no row or
 * diagonal line of the win, x being a Skull (a Tombstone if the board already shows two). `nearMiss`: no win, and
 * the first two columns show a crystal each on a row or a diagonal, so column 3 could have made the Feature Spin's line. `soldierMiss` (a soldier near miss, staged as the crystal one): no win and no crystal
 * near miss, and the first two columns show the same soldier (Infantry, Heavy Armour or Knight) on a row or a diagonal,
 * so column 3 could have made the line; `missLines` are those lines' cells in column order.
 */
export function readBoard(cells) {
  if (!Array.isArray(cells) || cells.length !== 9 || !cells.every((c) => Number.isInteger(c) && c >= 0 && c <= 5)) return { ...EMPTY_READ, order: [] };
  const shown = [0, 0, 0, 0, 0, 0];
  for (const c of cells) shown[c]++;
  const wins = [0, 1, 2, 3].filter((sym) => shown[sym] >= 3);
  if (wins.length !== 1 || shown[4] >= 3 || shown[5] >= 3) {
    const loss = wins.length === 0 && shown[4] < 3 && shown[5] < 3;
    const miss = loss && PAIR_LINES.some(([a, b]) => cells[a] === 3 && cells[b] === 3);
    const missLines = loss && !miss ? PAIR_LINES.filter(([a, b]) => cells[a] <= 2 && cells[a] === cells[b]) : [];
    return { ...EMPTY_READ, order: [], nearMiss: miss, soldierMiss: missLines.length > 0, missLines };
  }
  const win = wins[0];
  const n = shown[win];
  const lines = linesOf(cells, win);
  const first = lines.length ? LINES[lines[0]] : [];
  const order = [...first];
  cells.forEach((c, i) => { if (c === win && !first.includes(i)) order.push(i); });
  if (win === 3) return { win, level: 0, tier: Math.min(n - 2, 3), order, nudge: null, nearMiss: false, soldierMiss: false, missLines: [] };
  let nudge = null;
  if (lines.some((l) => ROW_DIAG.includes(l))) {
    const x = shown[4] >= 2 ? 5 : 4;
    const without = (col) => !hasRowDiag(cells.map((c, i) => (i % 3 === 2 ? col[(i - 2) / 3] : c)), win);
    const down = [cells[5], cells[8], x];
    const up = [x, cells[2], cells[5]];
    if (without(down)) nudge = { dir: 'down', col: down };
    else if (without(up)) nudge = { dir: 'up', col: up };
  }
  return { win, level: n <= 5 ? 1 : n <= 8 ? 2 : 3, tier: 0, order, nudge, nearMiss: false, soldierMiss: false, missLines: [] };
}
/**
 * Where a reels beat's columns stop (ms, `read` from readBoard): column 3 1200 ms late in a near miss, crystal or
 * soldier. The beat, the scene and the sound use it.
 */
export function spinStops(read) {
  const T = TL.spin;
  return [T.stops[0], T.stops[1], read.nearMiss || read.soldierMiss ? T.nearMiss.stop3 : T.stops[2]];
}
/**
 * A reels beat's length: the verdict (1270, 1570 with a nudge), a crystal win's frames, banner and hold, a near miss
 * (crystal or soldier), or an empty spin.
 */
function reelsMs(ev) {
  const r = readBoard(ev.cells);
  const T = TL.spin;
  if (ev.recruit && r.win == null) return T.empty;
  if (r.win === 3) return featureBannerMs(r) + T.featureHold;
  if (r.win != null) return r.nudge ? T.nudge[1] + T.verdict : T.stops[2] + T.verdict;
  return r.nearMiss || r.soldierMiss ? T.nearMiss.end : T.empty;
}
/**
 * A crystal win's banner (R7), ms into its reels beat (`read` from readBoard): from the verdict its crystals are framed
 * TL.spin.frame apart, and the banner pops as the last one has bumped twice. The beat, the scene and the sound use it.
 */
export const featureBannerMs = (read) =>
  TL.spin.stops[2] + TL.spin.verdict + (read.order.length - 1) * TL.spin.frame + 2 * TL.spin.bump;
/** The normal world's opening summon (R6): annotate gave it its winning cells, `from`. */
export const hasFrom = (ev) => Array.isArray(ev?.from) && ev.from.length > 0;
/**
 * An opening summon's moments, real ms into its beat (null for any other beat), from TL.summon: `head` (its cells,
 * framed and bumped, turn to orbs), `merge` (they meet at the reels' centre), `flight` (the merged orb leaves; level 3
 * holds l3Hold first), `drop` (it reaches the stand and the soldier drops), `land` (the drop's end: the landing's
 * shake, flash, ring and sound), `walk` (the soldier sets off for the middle), `end` (it is there: the beat's length).
 * `level` is 1..3. The beat's length, its slow motion, the scene and the sounds all read these.
 */
export function summonMoments(ev) {
  if (ev?.e !== 'summon' || !hasFrom(ev)) return null;
  const T = TL.summon;
  const level = ev.soldier?.level === 3 ? 3 : ev.soldier?.level === 2 ? 2 : 1;
  const head = (ev.from.length - 1) * T.frame + 2 * T.bump;
  const merge = head + T.toCentre;
  const flight = merge + (level === 3 ? T.l3Hold : 0);
  // Level 3 flies l3Flight animation ms, the first l3Slow real ms of it at l3Rate: l3Slow + the rest at 1×.
  const drop = flight + (level === 3 ? T.l3Slow + (T.l3Flight - T.l3Slow * T.l3Rate) : T.flight);
  const land = drop + T.drop;
  const walk = land + (level === 3 ? T.l3Tail : T.tail);
  return { level, head, merge, flight, drop, land, walk, end: walk + TL.walk.soldier };
}

// ---------- the enhancement wheel and the power-up (Part 3 Task 8) ----------

const isPower = (p) => p != null && typeof p === 'object' && typeof p.full === 'boolean' && Number.isFinite(p.atk) && Number.isFinite(p.hp);
/** The tokens of a power-up, in order: ATK, HP, and LEGION when the soldier has a Legion Strength other than ×1. */
const powerKinds = (power) => (power.legion != null ? ['atk', 'hp', 'legion'] : ['atk', 'hp']);
/**
 * A token below ×1 (a Legion Strength of ×0.87: the soldier gets weaker) is `plain` (the owner, 2026-12-18): grey, it flies
 * in and its numbers roll down, with nothing that celebrates: no flash, sparks, aura, growth, wider HP bar or chime.
 */
const plainToken = (power, kind) => (kind === 'legion' && power.legion < 1 ? { plain: true } : {});
/**
 * The wheel and the power-up of a beat with `power` (the `empower` beat once the opening legion stands, full, or a later
 * fighter's takeover, short), in beat ms from the beat's start; null for any other beat. A later fighter has the
 * power-up the first one's wheel won (`shared`; the owner, 2026-12-19): no wheel (its moments are all 0), only the short
 * one's tokens, 2300 ms. { full, shared, rate (the
 * wheel's speed, × the design's: 2 for both), pace (the power-up's: 2, or 1 for the short one; a duration of TL.power or
 * of the scene's effects takes 1 / pace of its ms), wheel (TL.power.wheel's moments at `rate`), tokens [{ kind, at (it
 * appears), arrive, roll [from, to], plain (only on one below ×1: plainToken) }], ready (READY FOR BATTLE's start; null
 * in the short one), march [from, to], end (the beat's length) }. The full one: the wheel 0–3400, then the tokens one by one from 3800, READY (7325) and the march,
 * to 8725; the short one: the same wheel, then every token at once, their rolls together and the march, to 5700. The
 * beat's length, its tap marks, the overlay, the scene and the sounds all read it.
 */
export function powerPlan(ev) {
  if ((ev?.e !== 'empower' && ev?.e !== 'takeover') || !isPower(ev.power)) return null;
  const P = TL.power;
  const full = ev.power.full === true;
  const rate = full ? P.full.rate : P.short.rate;
  const pace = full ? P.full.rate : 1;
  const shared = ev.power.shared === true;
  const wheel = Object.fromEntries(Object.entries(P.wheel).map(([k, v]) => [k, shared ? 0 : v / rate]));
  const [enter, fly] = (full ? [P.enter, P.fly] : [P.short.enter, P.short.fly]).map((ms) => ms / pace); // a token's drop, and its flight
  const token = enter + fly;
  if (!full) {
    const at = wheel.end;
    const roll = [at + token, at + token + P.short.roll];
    const march = [roll[1], roll[1] + P.short.march];
    return { full, shared, rate, pace, enter, fly, wheel, tokens: powerKinds(ev.power).map((kind) => ({ kind, at, arrive: roll[0], roll: [...roll], ...plainToken(ev.power, kind) })), ready: null, march, end: march[1] };
  }
  let t = wheel.end + P.lead / pace;
  const tokens = powerKinds(ev.power).map((kind) => {
    const at = t;
    const arrive = at + token;
    const roll = [arrive, arrive + P.roll[kind] / pace];
    t = roll[1] + P.wait[kind] / pace;
    return { kind, at, arrive, roll, ...plainToken(ev.power, kind) };
  });
  const march = [t + P.ready.hold / pace, t + (P.ready.hold + P.march) / pace];
  return { full, shared, rate, pace, enter, fly, wheel, tokens, ready: t, march, end: march[1] };
}
/**
 * Whether a tap on the battle window jumps beat `ev` (src/main.js) at beat ms `ms`: a power-up's, from its wheel's end
 * (the overlay takes the taps over the wheel, then lets go) to the beat's end; it jumps to the beat's next tap mark
 * (READY, the end), as a tap on the overlay does.
 */
export function tapsBattle(ev, ms) {
  const plan = powerPlan(ev);
  return plan != null && ms >= plan.wheel.end && ms < plan.end;
}
/**
 * The numbers a power-up rolls through, from the soldier's own (its view `sol`: the final ATK and HP, Legion Strength
 * in): { atk: [base, boosted, final], hp: [base, boosted, final] }, worked back from the final values, so the rolls
 * always end on the soldier's real stats whatever the rules now say. The base first (final / (legion × multiplier),
 * rounded), then boosted = base × multiplier, as the engine builds them; where that does not give the final value back
 * (an attack raised to the rules' floor), the boosted value is worked back by the legion alone.
 */
export function powerStats(power, sol) {
  const legion = power.legion ?? 1;
  const steps = (v, m) => {
    const final = Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    if (m > 0) {
      const base = Math.round(final / (legion * m));
      if (Math.round(base * m * legion) === final) return [base, base * m, final];
    }
    const boosted = Math.round(final / legion);
    return [m > 0 ? Math.round(boosted / m) : boosted, boosted, final];
  };
  return { atk: steps(sol?.atk, power.atk), hp: steps(sol?.hp, power.hp) };
}
/**
 * What the power-up `plan` (powerPlan) shows `ms` beat ms into its beat, the numbers from `stats` (powerStats): { atk,
 * hp (the label's numbers, rolling 1 − (1 − k)³), scale (the soldier's), aura
 * (the last token in: 'atk' | 'hp' | 'legion', 'ready' from READY, null before the first and from the march), arrived
 * (how many tokens are in) }. A plain token (below ×1) moves only the numbers: the scale and the aura stay as
 * the tokens before it left them. Rolls that share their time (the short one's) run as one.
 */
export function powerShown(plan, stats, ms) {
  const P = TL.power;
  const k01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (k) => 1 - (1 - k01(k)) ** 3;
  // Each stat's steps: [roll, value after it], merged where two rolls share their start.
  const stages = (targets) => {
    const out = [];
    for (const tk of plan.tokens) {
      if (!(tk.kind in targets)) continue;
      if (out.length && out.at(-1).roll[0] === tk.roll[0]) out.at(-1).to = targets[tk.kind];
      else out.push({ roll: tk.roll, to: targets[tk.kind] });
    }
    return out;
  };
  const run = (from, list) => {
    let v = from;
    for (const st of list) {
      if (!(ms >= st.roll[0])) break;
      v = from + (st.to - from) * ease((ms - st.roll[0]) / (st.roll[1] - st.roll[0]));
      from = st.to;
    }
    return v;
  };
  const atk = Math.round(run(stats.atk[0], stages({ atk: stats.atk[1], legion: stats.atk[2] })));
  const hp = Math.round(run(stats.hp[0], stages({ hp: stats.hp[1], legion: stats.hp[2] })));
  const marching = ms >= plan.march[0];
  const inSoFar = plan.tokens.filter((tk) => ms >= tk.arrive);
  const arrived = inSoFar.length;
  const raised = inSoFar.filter((tk) => !tk.plain);
  let scale = 1;
  raised.forEach((tk, n) => { scale += (P.scale[Math.min(n + 1, P.scale.length - 1)] - scale) * k01(((ms - tk.arrive) * plan.pace) / P.grow); });
  if (marching) scale += (1 - scale) * k01(((ms - plan.march[0]) * plan.pace) / P.shrink);
  const aura = marching || !raised.length ? null : plan.ready != null && ms >= plan.ready ? 'ready' : raised.at(-1).kind;
  return { atk, hp, scale, aura, arrived };
}

/**
 * Health-bar trails: the old value held for `hold` ms after contact, then drained over `drain` ms. The Armored Giant's
 * is its bar's pale ghost (decision 18): it catches up 0.4 s after the red, over 0.5 s with ease-in (giantTrail).
 */
export const TRAIL = { fighter: { hold: 60, drain: 80 }, boss: { hold: 400, drain: 500 }, gain: { hold: 120, drain: 240 } };
/** The Giant's ghost `ms` after contact: `from` for TRAIL.boss.hold, then down to `to` with ease-in. */
export const giantTrail = (from, to, ms) => trailValue(from, to, ms, TRAIL.boss, easeIn);

export const BEAT_MS = { reels: 1400, summon: 700, monster: 550, hit: 300, counter: 300, kill: 1380, heal: 700, gold: 800,
  featureChest: 900, enterFeature: 2000, fall: 1100, takeover: 500, exitFeature: 1400, end: 900,
  legion: 1400, boss: 3100, horn: 1100, bossHit: 300, bossCounter: 300, revive: 1300, bossFall: 2600 };
/**
 * A kill beat plays its reward out (rewardPlan): 1380 alone, 1810 when the streak multiplies it; 930 or 1280 when it
 * drops a chest (the reward waits over it for its chests' beats); at least 1900 when the stage banner rises in it; and
 * TOTAL's bump over too when the Giant comes straight after it (his beat may be held for a choice). BEAT_MS's heal, gold
 * and featureChest are the chest's opening; its last chest's beat goes on until the reward has landed.
 */
const CHESTS = { heal: 'heal', gold: 'gold', featureChest: 'feature' };
/** The Feature Spin entry is longer at higher tiers: 2000 / 2600 / 3200 ms at 1× (an unknown tier counts as 1). */
const ENTER_FEATURE_MS = [2000, 2150, 2300];
export const SPEEDS = [1, 2, 4];
/**
 * The pace: a beat plays PACE times its beat ms in real time, at every speed, its animation and sounds with it. 1 since
 * 2026-12-19, when the owner's timing document (docs/superpowers/specs/2026-12-19-timing-document.md) set every time as
 * it is really seen at 1× (it was 1.5 from 2026-12-17: "slow the game process down"). Only realMs uses it.
 */
export const PACE = 1;
/** Beat ms as real ms at `speed`: beat ms × PACE / speed. The player (a beat's length), timeline and the sound cues. */
export const realMs = (ms, speed = 1) => (ms * PACE) / speed;
/**
 * The battle's beats (the owner, 2026-12-17: "only the battle progress is affected by the play speed"): the hits,
 * counters and kills, the monsters and chests, the Armored Giant's fight, and the Feature Spin soldiers' changes. Only
 * they (and a Reinforcement's spin and summon: `reinforcement`) follow the 1× / 2× / 4× button; the spins, the
 * opening summons, the legion, the Feature entry and result, and the end (the big win, MAX WIN) always play at 1×.
 * A banner riding on a battle beat (a stage's on its kill, the boss banner) plays at that beat's speed.
 */
export const BATTLE_BEATS = new Set(['monster', 'hit', 'counter', 'kill', 'heal', 'gold', 'featureChest', 'fall', 'takeover', 'horn',
  'revive', 'boss', 'bossHit', 'bossCounter', 'bossFall']);
/**
 * The speed beat `ev` plays at when the button says `speed`: `speed` for a battle beat, else 1. Every beat ms → real ms
 * and every speed handed to the scene, the overlay or the cues goes through it (a beat plays in
 * realMs(beatMs(ev, s), s) real ms, s = beatSpeed(ev, speed)).
 */
export const beatSpeed = (ev, speed = 1) =>
  (typeof ev?.e === 'string' && BATTLE_BEATS.has(ev.e)) || ((ev?.e === 'summon' || ev?.e === 'reels') && ev.reinforcement === true) ? speed : 1;
export const DEFAULT_BEAT_MS = 400; // an event with no timing here (unknown, or a name like 'toString') still gets a beat

/**
 * A beat's length in beat ms. `speed` is the beat's (beatSpeed); no beat's length depends on it now (the big win counts
 * in full at every speed: it always plays at 1×). The beat plays in realMs(beatMs(ev, s), s) real ms, s = beatSpeed(ev,
 * speed). Own keys only, so an inherited name such as 'toString' can't give NaN. A round that wins nothing ends at
 * once (its end beat lasts 0 ms, with no banner): the next spin follows straight on.
 */
export function beatMs(ev, speed = 1) {
  const e = ev?.e;
  if (e === 'end' && isBig(ev.big)) return bigWinPlan(ev.big.from, ev.big.to).len;
  if (e === 'end' && isMax(ev.max)) return MAXWIN.len;
  if (e === 'end' && noWinEnd(ev)) return 0;
  if (e === 'exitFeature' && isResult(ev.result)) return resultBigLen(ev.result) + RESULT[resultKind(ev.result)].end;
  if (e === 'enterFeature') return ENTER_FEATURE_MS[Math.min(Math.max(Math.trunc(Number(ev.tier)) || 1, 1), 3) - 1];
  // A killing hit hands over to the kill beat after its hit-stop (the soldier walks back during the kill).
  if (e === 'hit' && ev.monsterHp === 0) return TL.hit.contact + (ev.crit ? TL.hit.critStop : TL.hit.stop) + TL.hit.toKill;
  if (e === 'bossHit' && ev.crit) return BEAT_MS.bossHit + TL.hit.bossCritStop - TL.hit.stop;
  if (e === 'reels' && Array.isArray(ev.cells)) return reelsMs(ev);
  if ((e === 'empower' || e === 'takeover') && isPower(ev.power)) return powerPlan(ev).end;
  if (e === 'summon' && hasFrom(ev)) return summonMoments(ev).end;
  if (e === 'kill') {
    const { toTotal, chest } = rewardPlan(ev);
    const end = toTotal ? toTotal[1] + (ev.ahead?.boss === true ? TL.reward.bump : 0) : chest.end;
    return ev.ahead?.stage != null ? Math.max(end, TL.kill.stage[1]) : end;
  }
  if (Object.hasOwn(CHESTS, e)) {
    const { toTotal } = rewardPlan(ev);
    if (toTotal) return toTotal[1] + (ev.bossNext === true ? TL.reward.bump : 0);
    return chestOpens(ev) + (e === 'gold' ? TL.reward.leave.gold : BEAT_MS[e]);
  }
  return (typeof e === 'string' && Object.hasOwn(BEAT_MS, e) ? BEAT_MS[e] : DEFAULT_BEAT_MS) + walkMs(ev);
}
/** When a chest beat's chest opens: at once if its kill already dropped it; any other (a further chest, or one not annotated) drops itself first. */
export const chestOpens = (ev) => (ev.dropped === true ? 0 : TL.drop.end);
/**
 * Beat `ev`'s part of a kill's reward, beat ms into it, or null for a beat that is not a kill's or a chest's:
 * { pop (a kill's: the rate pops over the monster), token (the rate that multiplies it: the streak's from the stats
 * bar, or the gold chest's, which first pops over its chest: { pop, fly, swell }; it counts at fly's end), chest (a
 * kill's first chest: { burst, land, end }), toTotal (its flight to TOTAL, which counts it at the end) }, each null when
 * it has none. A kill that drops chests keeps its reward for them; annotate marks the last one `pays`.
 */
export function rewardPlan(ev) {
  const R = TL.reward;
  const from = (at) => [at, at + R.toTotal];
  const later = (T, ms) => Object.fromEntries(Object.entries(T).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => x + ms) : v + ms]));
  if (ev?.e === 'kill') {
    const streak = ev.mult > 100;
    const token = streak ? { pop: null, ...R.streak } : null;
    return ev.ahead?.chests?.length ? { pop: R.pop, token, toTotal: null, chest: later(R.chest, streak ? R.streak.fly[1] : R.pop[1]) }
      : { pop: R.pop, token, toTotal: from(streak ? R.leave.streak : R.leave.plain), chest: null };
  }
  if (typeof ev?.e !== 'string' || !Object.hasOwn(CHESTS, ev.e)) return null;
  const at = chestOpens(ev);
  return { pop: null, token: ev.e === 'gold' ? later(R.gold, at) : null, toTotal: ev.pays === true ? from(at + R.leave[ev.e]) : null, chest: null };
}
/** How much longer a beat with no other timeline of its own is for its fighter's walk in: a monster, a soldier at the front. */
const walkMs = (ev) =>
  ev?.e === 'monster' ? TL.walk.monster : ev?.e === 'takeover' || (ev?.e === 'summon' && ev.queued === false && ev.waits !== true) ? TL.walk.soldier : 0;
const STEP_MS = 125; // a walk's step, about (beat ms)
/**
 * The walk in of beat `ev`'s new fighter, from its side to the middle (Part 3 Task 9), beat ms into the beat: { from, to,
 * steps (its footfalls: whole steps of about STEP_MS, each foot down half way through its step) }; null when nobody
 * walks in. A monster walks once it has risen, an opening soldier once it has landed (or risen), a takeover's soldier
 * over 0.8 of its beat (its labels come after); a power-up's march (powerPlan) is its walk. The scene and the sounds
 * read it.
 */
export function walkOf(ev) {
  const plan = powerPlan(ev);
  const m = summonMoments(ev);
  const long = walkMs(ev);
  if (!plan && !m && !long) return null;
  const end = beatMs(ev);
  const [from, to] = plan ? plan.march : m ? [m.walk, m.end] : ev.e === 'takeover' ? [0, 0.8 * end] : [end - long, end];
  const n = Math.round((to - from) / STEP_MS);
  return { from, to, steps: Array.from({ length: n }, (_, i) => from + ((i + 0.5) * (to - from)) / n) };
}
/** A beat's time warps: the hit-stop at contact (rate 0) and the fall's slow start. */
export function beatWarps(ev) {
  switch (ev?.e) {
    case 'hit':
      return [{ at: TL.hit.contact, len: ev.crit ? TL.hit.critStop : TL.hit.stop, rate: 0 }];
    case 'bossHit':
      return [{ at: TL.hit.contact, len: ev.crit ? TL.hit.bossCritStop : TL.hit.stop, rate: 0 }];
    case 'counter':
    case 'bossCounter':
      return [{ at: TL.counter.contact, len: TL.counter.stop, rate: 0 }];
    case 'summon': {
      const m = summonMoments(ev);
      return m?.level === 3 ? [{ at: m.flight, len: TL.summon.l3Slow, rate: TL.summon.l3Rate }] : [];
    }
    case 'fall':
      return [{ at: 0, len: TL.fall.slow, rate: TL.fall.rate }];
    default:
      return [];
  }
}

/**
 * Beat progress t (0..1) as ms into the beat (beat ms: beatMs(ev, speed), `speed` the beat's) and animation ms.
 * With reduced motion there is no hit-stop and no slow motion: the animation runs straight through (contact still
 * falls at the same ms).
 */
export function beatClock(ev, t, reduced, speed = 1) {
  const ms = t * beatMs(ev, speed);
  return { ms, anim: reduced ? ms : warp(ms, beatWarps(ev)) };
}

// ---------- the big win (decision 18) ----------

/** The big win's tiers, by the multiplier the count passes (the look is src/overlay.js's). */
export const BIG_TIERS = [
  { min: 10, title: S.bigWinTiers[0] },
  { min: 50, title: S.bigWinTiers[1] },
  { min: 200, title: S.bigWinTiers[2] },
  { min: 1000, title: S.bigWinTiers[3] },
];
/** The tier a multiplier has reached: −1 below 10×, else 0..3 (BIG, MEGA, EPIC, LEGENDARY). */
export function bigWinTier(x) {
  let tier = -1;
  BIG_TIERS.forEach((t, i) => { if (x >= t.min) tier = i; });
  return tier;
}
/**
 * In beat ms: the count's (minOn: at least, counting on from an earlier big win; max, base, perDecade) and the hold on
 * the final number after it.
 */
export const BIG_WIN_MS = { count: [3000, 5000, 7000, 9000], hold: [1500, 1800, 2000, 2500], minOn: 1500 };
const tierMs = (list, x) => list[Math.max(0, bigWinTier(x))];
/**
 * The big win's timeline in beat ms, from `from`× to `to`× (`from` 0, or what an earlier big win of the round showed):
 * { count, hold, len }. The count lasts min(9 s, 2.5 s + 2 s · log10 to); counting on from `from`, the difference of
 * the two, at least 1.5 s. The same at every speed: the big win is not the battle's, so it always plays at 1× and
 * counts in full (Task 4b; there is no 4× short cut).
 */
export function bigWinPlan(from, to) {
  const count = from > 0 ? Math.max(BIG_WIN_MS.minOn, tierMs(BIG_WIN_MS.count, to) - tierMs(BIG_WIN_MS.count, from)) : tierMs(BIG_WIN_MS.count, to);
  const hold = tierMs(BIG_WIN_MS.hold, to);
  return { count, hold, len: count + hold };
}
const BIG_EASE = 2.2;
/** The count's multiplier `ms` beat ms into the plan: from `from` to `to`, eased out (1 − (1 − k)^2.2). */
export function bigWinValue(from, to, ms, plan) {
  const k = plan.count > 0 ? Math.min(1, Math.max(0, ms / plan.count)) : 1;
  if (k >= 1) return to;
  return from + (to - from) * (1 - (1 - k) ** BIG_EASE);
}
/**
 * The tier-ups of a big win { from, to }: [{ tier, ms }], each tier above `from`'s that `to` reaches, at the beat ms
 * the count passes it (the ease inverted). A plan with no count (none today) gives only the final tier, at 0. The pop
 * and the fanfare use it.
 */
export function bigWinUps(big, plan) {
  const top = bigWinTier(big.to);
  if (plan.count <= 0) return top > bigWinTier(big.from) ? [{ tier: top, ms: 0 }] : [];
  const out = [];
  for (let tier = bigWinTier(big.from) + 1; tier <= top; tier++) {
    const u = (BIG_TIERS[tier].min - big.from) / (big.to - big.from);
    out.push({ tier, ms: (1 - (1 - u) ** (1 / BIG_EASE)) * plan.count });
  }
  return out;
}
const isBig = (big) => big != null && typeof big === 'object' && Number.isFinite(big.to);
/**
 * The end beat's big win: { from, to } multipliers when it plays one (a higher tier than `from`'s), else null. A round
 * that pays less than it cost (a buy below its price: `spent`, pay units) is never celebrated, as resultLine says.
 */
function endBig(ev, from) {
  if (ev.capped === true || !Number.isFinite(ev.total)) return null;
  if (Number.isFinite(ev.spent) && ev.total < ev.spent) return null;
  const to = Math.round(ev.total) / PAY_UNIT;
  return bigWinTier(to) > bigWinTier(from) ? { from, to } : null;
}
// ---------- MAX WIN (a capped round) ----------

/**
 * MAX WIN's timeline in beat ms (the owner's demo, maxWin), the same at every speed (it always plays at 1×): the
 * red veil fades in over `veil`; "MAX WIN" slams at `slam` (for `slamLen`) with a white flash and a shake; at `hit` a
 * shake, a gold flash and a burst; at `ribbon` the ribbon and the crown; the plaque and its count over `count`, which
 * ends with a bump, a shake, a white flash, a burst, the rain and the coin piles; it ends at `len`. The lightning is
 * drawn per `step` from the veil's start: a step has bolts with chance `bolts` (maxWinBolts).
 */
export const MAXWIN = {
  len: 13_500, veil: [0, 400], slam: 750, slamLen: 550, hit: 1080, ribbon: 1300, plaque: 1600, count: [1900, 3500],
  step: 60, bolts: 0.18, flash: { slam: 500, hit: 300, done: 400 }, burst: { hit: 160, done: 220 }, rain: 120,
  pile: { every: 60, by: 2, max: 90 }, rays: 32, rayTurn: 18_000, rayAlpha: 0.28,
};
const isMax = (max) => max != null && typeof max === 'object' && Number.isFinite(max.to);
/** The count's multiplier `ms` beat ms into MAX WIN: round(to · (1 − (1 − k)³)) over MAXWIN.count, then `to` itself. */
export function maxWinValue(to, ms) {
  const [a, b] = MAXWIN.count;
  const k = Math.min(1, Math.max(0, (ms - a) / (b - a)));
  return k >= 1 ? to : Math.round(to * (1 - (1 - k) ** 3));
}
/** MAX WIN's seed: from its beat (the cap and the round's split of it), so a replay draws and sounds the same. */
export const maxWinSeed = (ev) => Math.floor(hash(Math.round(ev.max.to * 100) ^ Math.imul(Math.round(Number(ev.normal) || 0), 31)) * 1e6);
/**
 * Whether MAX WIN's lightning step `step` (MAXWIN.step ms each, from 0) has bolts: none before the veil, then each
 * with chance MAXWIN.bolts, seeded by the beat (maxWinSeed) and the step. The overlay draws them; each has its thunder.
 */
export function maxWinBolts(ev, step) {
  if (ev?.e !== 'end' || !isMax(ev.max) || step * MAXWIN.step < MAXWIN.veil[0]) return false;
  return rand(maxWinSeed(ev), step) < MAXWIN.bolts;
}
/** The end beat's MAX WIN: { to } (the cap's multiplier) for a capped round that won something, else null. */
function endMax(ev) {
  return ev.capped === true && Number.isFinite(ev.total) && ev.total > 0 ? { to: ev.total / PAY_UNIT } : null;
}

// ---------- the Feature result (a V7.2 Feature Spin's exitFeature) ----------

/**
 * The Feature result's timeline in beat ms from its start (after the big win before it, if any), the same at every
 * speed (it always plays at 1×). Cleared: the title slams over `title`; the rows pop at `rows` (MONSTERS SLAIN,
 * BOSS REWARD, GIANT'S TREASURE), the treasure flipping over `flip`; BOSS TOTAL at `boss`; TOTAL WIN counts over
 * `total`; COLLECT at `collect`; the screen ends at `end`. Failed: the same with MONSTERS SLAIN and the BOSS or KILLS
 * row. The flip: `steps` steps, step i lasting first + grow·i ms, through `cycle` (hundredths) and settling on the real
 * treasure; the count eases out (1 − (1 − k)^ease).
 */
export const RESULT = {
  cleared: { title: 500, rows: [500, 850, 1200], flip: [1200, 2600], boss: 3000, total: [3350, 5150], collect: 5350, end: 8350 },
  failed: { title: 500, rows: [500, 850], total: [1200, 3000], collect: 3200, end: 6200 },
  flip: { steps: 14, first: 48, grow: 8, cycle: [100, 150, 200, 300, 500] },
  ease: 2.5,
};
const isResult = (r) => r != null && typeof r === 'object' && typeof r.cleared === 'boolean';
/** 'cleared' or 'failed': which of RESULT's timelines a result plays. */
export const resultKind = (r) => (r?.cleared === true ? 'cleared' : 'failed');
/** The big win before a result: its length in beat ms, 0 without one. */
export const resultBigLen = (r) => (isBig(r?.big) ? bigWinPlan(r.big.from, r.big.to).len : 0);
/** The treasure flip's steps: the beat ms (from the result's start) each one starts at. */
export function treasureSteps() {
  const F = RESULT.flip;
  const out = [];
  for (let i = 0, at = RESULT.cleared.flip[0]; i < F.steps; at += F.first + F.grow * i, i++) out.push(at);
  return out;
}
const FLIP_STEPS = treasureSteps();
/**
 * The treasure the flip shows `ms` into the result (hundredths): null before it, `cycle` (the round's Treasure values:
 * result.flips; RESULT.flip.cycle without one) while it flips, then `treasure`.
 */
export function treasureShown(treasure, ms, cycle = RESULT.flip.cycle) {
  if (!(ms >= RESULT.cleared.flip[0])) return null;
  if (ms >= RESULT.cleared.flip[1]) return treasure;
  const list = Array.isArray(cycle) && cycle.length ? cycle : RESULT.flip.cycle;
  const i = FLIP_STEPS.findLastIndex((at) => at <= ms);
  return list[i % list.length];
}
/** The values the treasure flip cycles (hundredths): the rules' Treasure values, distinct and ascending; RESULT's without any. */
function treasureCycle(rules) {
  const values = (Array.isArray(rules?.boss?.treasure) ? rules.boss.treasure : []).map((x) => x?.value).filter((v) => Number.isFinite(v) && v > 0);
  return values.length ? [...new Set(values)].sort((a, b) => a - b) : [...RESULT.flip.cycle];
}
/** TOTAL WIN's count `ms` into the result: 0 before it, eased out to `r.win` over RESULT[kind].total, then `r.win`. */
export function resultCount(r, ms) {
  const [a, b] = RESULT[resultKind(r)].total;
  const k = Math.min(1, Math.max(0, (ms - a) / (b - a)));
  return k >= 1 ? r.win : r.win * (1 - (1 - k) ** RESULT.ease);
}

/**
 * The beat ms a tap on its overlay jumps to, ascending (none for a beat with no overlay), the same at every speed (an
 * overlay's beat always plays at 1×; `speed` is the beat's): the big win's count end, then its end (a mark at 0 is
 * dropped); MAX WIN's count end, then its end; a Feature result's big win's marks, then its TOTAL WIN's end and its end.
 * The wheel and power-up (powerPlan): the full one's result plate, the wheel's end, READY and the end; the short one's
 * wheel end and its end (a takeover's plays at the battle's speed, but its marks are beat ms all the same).
 */
export function tapMarks(ev, speed = 1) {
  const power = powerPlan(ev);
  if (power) return power.full ? [power.wheel.plate, power.wheel.end, power.ready, power.end] : power.shared ? [power.end] : [power.wheel.end, power.end];
  if (ev?.e === 'end' && isMax(ev.max)) return [MAXWIN.count[1], MAXWIN.len];
  const bigMarks = (big) => {
    const p = bigWinPlan(big.from, big.to);
    return [p.count, p.len].filter((m, k, a) => m > 0 && a.indexOf(m) === k);
  };
  if (ev?.e === 'exitFeature' && isResult(ev.result)) {
    const r = ev.result;
    const at = resultBigLen(r);
    const T = RESULT[resultKind(r)];
    return [...(isBig(r.big) ? bigMarks(r.big) : []), at + T.total[1], at + T.end];
  }
  if (ev?.e !== 'end' || !isBig(ev.big)) return [];
  return bigMarks(ev.big);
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
 * is { hp, maxHp, counter } while the Undead Lord is on the lane. `boost` { hpMult, atkMult } is the power-up a V7.2
 * Feature Spin's first soldier won, which the others share; `waiting` while its opening legion is still rising: the
 * first soldier stands at the queue's head until the `empower` beat sends it to the middle.
 *
 * What outlives a beat: `bossTrail` { from, age } is the Lord's health-bar trail (age: 1× ms since its contact, as of the
 * end of the last applied beat); `held` is a kill's reward waiting for its chests (from the kill to the last chest's
 * beat): { from (the total before it), pay (the kill's), gold (its gold chest's multiplier, or null), streak, mult,
 * monster }; `payIn` { from, age } is a reward that has reached TOTAL (`from`: the total before it, age since it
 * landed), null once TOTAL's bump is over (TL.reward.bump). `streakMult` is the last kill's streak multiplier
 * (hundredths), kept and started over with `streak`. A soldier (and a queued one) keeps its starting `initialHp` and `maxHp`: its HP when
 * it entered, raised by a heal past it. The monster keeps its `config`, and between a killing hit and its kill
 * `struck` { dmg, crit, from } (from: its HP before that hit).
 */
export const NO_MARKS = { foe: null, sol: null };
export function initialState() {
  return { world: 'normal', reels: null, featureReels: null, soldier: null, queue: [], monster: null, kills: 0, stage: 1,
    streak: 0, streakMult: 100, total: 0, featureTier: 0, banner: null, paused: [], boss: null, legion: null, coffins: 0, bossTrail: null,
    boost: null, waiting: false, held: null, payIn: null, marks: NO_MARKS };
}

const TRAIL_END = TRAIL.boss.hold + TRAIL.boss.drain;
const PAY_END = TL.reward.bump;
/** What is left of beat `ev` once its reward has landed on TOTAL, beat ms. */
const sinceLanding = (ev) => beatMs(ev) - rewardPlan(ev).toTotal[1];
const aged = (v, ms, end) => (v && v.age + ms < end ? { ...v, age: v.age + ms } : null);

/**
 * The damage numbers still in the air after `ev` (state.marks): the last one on the foe (a monster's or the Giant's) and
 * on the soldier, each { dmg, crit, age (since its contact) }, so a number floats its whole time (TL.marks) though its
 * beat is shorter. A new one replaces it; it goes with the fighter it is over.
 */
function marksAfter(state, ev) {
  const ms = beatMs(ev);
  const on = (m) => aged(m, ms, m?.crit ? TL.marks.crit : TL.marks.dmg);
  const { foe, sol } = state.marks ?? NO_MARKS;
  const struck = (from) => ({ dmg: ev.dmg, crit: ev.crit === true, age: ms - from });
  switch (ev?.e) {
    case 'hit': case 'bossHit': return { foe: ev.monsterHp === 0 || ev.bossHp === 0 ? null : struck(TL.hit.contact), sol: on(sol) };
    case 'counter': case 'bossCounter': return { foe: on(foe), sol: struck(TL.counter.contact) };
    case 'kill': case 'monster': case 'boss': case 'bossFall': return { foe: null, sol: on(sol) };
    case 'fall': return { foe: on(foe), sol: null };
    case 'enterFeature': case 'exitFeature': case 'end': return NO_MARKS;
    default: return foe || sol ? { foe: on(foe), sol: on(sol) } : NO_MARKS;
  }
}

/** The next state; the input is never mutated. The event's own change, then what outlives a beat ages by its length. */
export function apply(state, ev) {
  const next = { ...fold(state, ev), marks: marksAfter(state, ev) };
  const { bossTrail, payIn } = next;
  if (bossTrail == null && payIn == null) return next;
  const ms = beatMs(ev);
  // A trail or pay this event set has its age already; one it carried over ages by the beat.
  const trail = bossTrail === state.bossTrail ? aged(bossTrail, ms, TRAIL_END) : bossTrail;
  const pay = payIn === state.payIn ? aged(payIn, ms, PAY_END) : payIn;
  return { ...next, bossTrail: trail, payIn: pay && pay.age < PAY_END ? pay : null };
}

/**
 * A bossHit's trail: from the higher of the Lord's HP before it and the old trail's top at this contact (a second hit
 * merges into the first's), aged from contact to the beat's end.
 */
function bossHitTrail(state, ev) {
  const old = state.bossTrail;
  const hp = state.boss.hp;
  const top = old ? giantTrail(old.from, hp, old.age + TL.hit.contact) : hp;
  return { from: Math.max(hp, top), age: beatMs(ev) - TL.hit.contact };
}

/** The held reward let go by its last chest `ev`: it has landed on TOTAL. */
const landed = (state, ev) => ({ held: null, payIn: { from: state.held.from, age: sinceLanding(ev) } });

const withMax = (sol) => ({ ...sol, initialHp: sol.hp, maxHp: sol.hp });

function fold(state, ev) {
  switch (ev.e) {
    case 'reels':
      if (state.world === 'normal' && state.paused.length === 0) return { ...state, reels: ev.cells.slice() };
      return state.world === 'feature' ? { ...state, featureReels: ev.cells.slice() } : state;
    case 'legion':
      return { ...state, legion: { count: ev.count, strength: ev.strength }, coffins: ev.count };
    case 'summon': {
      // A Feature Spin summon opens a coffin while any are closed (a War Horn Reinforcement comes after they are all open).
      const coffins = state.world === 'feature' && state.coffins > 0 ? state.coffins - 1 : state.coffins;
      const soldier = withMax(ev.soldier);
      // The Feature Spin's power-up: its first soldier's.
      const boost = state.boost ?? (state.world === 'feature' && state.legion && Number.isFinite(soldier.hpMult) && Number.isFinite(soldier.atkMult)
        ? { hpMult: soldier.hpMult, atkMult: soldier.atkMult } : null);
      return ev.queued ? { ...state, coffins, boost, queue: [...state.queue, soldier] } : { ...state, coffins, boost, soldier, streak: 0, streakMult: 100, waiting: ev.waits === true };
    }
    case 'empower':
      return { ...state, waiting: false };
    case 'boss':
      return { ...state, monster: null, boss: { hp: ev.hp, maxHp: ev.hp, counter: ev.counter }, bossTrail: null };
    case 'bossHit':
      return state.boss ? { ...state, boss: { ...state.boss, hp: ev.bossHp }, bossTrail: bossHitTrail(state, ev) } : state;
    case 'bossCounter':
      return state.soldier ? { ...state, soldier: { ...state.soldier, hp: ev.soldierHp } } : state;
    case 'bossFall':
      return { ...state, total: ev.total, bossTrail: null };
    case 'revive':
      // The fallen soldier (its streak is still in state.streak) goes to the back of the queue with its new view and keeps the streak.
      return { ...state, queue: [...state.queue, { ...withMax(ev.soldier), keptStreak: state.streak, keptMult: state.streakMult }] };
    case 'monster':
      return { ...state, stage: ev.stage, waiting: false,
        monster: { tier: ev.tier, config: ev.config, hp: ev.hp, maxHp: ev.hp, pay: ev.pay, protected: ev.protected } };
    case 'hit': {
      if (!state.monster) return state;
      const { struck, ...monster } = state.monster;
      if (ev.monsterHp === 0) monster.struck = { dmg: ev.dmg, crit: ev.crit, from: state.monster.hp };
      return { ...state, monster: { ...monster, hp: ev.monsterHp } };
    }
    case 'counter':
      return state.soldier ? { ...state, soldier: { ...state.soldier, hp: ev.soldierHp } } : state;
    case 'heal': {
      const s = state.soldier;
      const paid = ev.pays === true && state.held ? landed(state, ev) : {};
      return s ? { ...state, ...paid, soldier: { ...s, initialHp: s.initialHp ?? s.maxHp ?? s.hp, hp: ev.soldierHp, maxHp: Math.max(s.maxHp ?? s.hp, ev.soldierHp) } } : { ...state, ...paid };
    }
    case 'kill':
      return { ...state, kills: state.kills + 1, streak: ev.streak ?? state.streak + 1, streakMult: ev.mult ?? 100, total: ev.total, monster: null,
        ...(rewardPlan(ev).toTotal ? { payIn: { from: state.total, age: sinceLanding(ev) } }
          : { payIn: null, held: { from: state.total, pay: ev.pay, gold: ev.ahead.gold ?? null, streak: ev.streak, mult: ev.mult, monster: state.monster } }) };
    case 'gold':
    case 'featureChest': {
      const next = ev.e === 'gold' ? { ...state, total: ev.total } : state;
      return ev.pays === true && state.held ? { ...next, ...landed(state, ev) } : next;
    }
    case 'end':
      return { ...state, total: ev.total };
    case 'enterFeature': {
      // A chest pauses the normal world (its soldier has just made a kill); a Feature Spin opening has none to pause.
      const paused = state.soldier
        ? [...state.paused, { soldier: state.soldier, queue: state.queue, kills: state.kills, stage: state.stage, streak: state.streak, streakMult: state.streakMult }]
        : state.paused;
      return { ...state, paused,
        world: 'feature', featureTier: ev.tier, featureReels: null, soldier: null, queue: [], kills: 0, stage: 1, streak: 0, streakMult: 100, monster: null,
        boss: null, legion: null, coffins: 0, bossTrail: null, boost: null };
    }
    case 'fall':
      return { ...state, soldier: null };
    case 'takeover': {
      const at = state.queue.findIndex((s) => s.id === ev.soldier);
      if (at < 0) return state;
      const { keptStreak, keptMult, ...soldier } = state.queue[at];
      return { ...state, waiting: false, soldier, streak: keptStreak ?? 0, streakMult: keptMult ?? 100, queue: state.queue.filter((_, k) => k !== at) };
    }
    case 'exitFeature': {
      if (state.paused.length === 0) return { ...state, soldier: null, monster: null, boss: null, legion: null, coffins: 0, bossTrail: null, boost: null };
      const p = state.paused[state.paused.length - 1];
      return { ...state, paused: state.paused.slice(0, -1), world: 'normal', featureTier: 0, featureReels: null, monster: null, boss: null, legion: null, coffins: 0, bossTrail: null, boost: null,
        soldier: p.soldier, queue: p.queue, kills: p.kills, stage: p.stage, streak: p.streak ?? 0, streakMult: p.streakMult ?? 100 };
    }
    default: // anything unknown
      return state;
  }
}

/**
 * The script with its look-ahead, for wherever beats are drawn or timed (a new array; the input is never mutated, and
 * annotating twice changes nothing). Each kill gets `ahead` { chests, stage }: the kinds of the chests straight after
 * it, in order ('heal' | 'gold' | 'feature'), and the next monster's stage when it is higher than the world's stage at
 * the kill and no enterFeature / exitFeature / boss / end comes first (else null); a kill that drops a gold chest also
 * gets `gold`: that chest's multiplier (hundredths: 1000 is ×10), for its reward's size; a kill straight before the Undead
 * Lord also gets `boss: true`; a kill with a stage rise ahead also gets `stageInfo`, what its banner says: { stage, tier }
 * for stages 2–5 (`tier` the highest monster tier the stage adds: the stage), from stage 6 { stage, mult } (`mult` the
 * rules' stageMult / 100: ×1.69 at stage 7 with growth 130), none when the rules give no growth. A V7.2 Feature Spin's
 * Reinforcement summon (after the legion's opening summons) gets `reinforcement: true`: it plays at the battle's speed (beatSpeed). Each chest gets `dropped`: true for the first
 * chest after a kill (the kill beat already dropped it); the last gets `pays`: true (the kill's reward goes to TOTAL
 * in its beat), and `bossNext`: true straight before the Giant; and the chests between a kill with a stage rise and its monster get `stageAhead`: that stage. The normal world's opening summon gets `from`: the winning cells of the reels before it, in order. The `end`
 * of a round that won 10× or more (and was not capped) gets `big` { from, to }: the big win's multipliers, counted from
 * `from` (what an earlier big win of the round showed; 0 for now) to the round's total; the `end` of a capped round
 * gets `max` { to }: MAX WIN, counting to the cap's multiplier (total / PAY_UNIT). A V7.2 Feature Spin's exitFeature
 * (its `cleared` a boolean) gets `result` (featureResult): its result screen, with the big win before it; the end's
 * `from` is the highest such big win's `to`. The boss beat has `tier` (its Giant's, for the bar's title): one without it
 * gets the Feature Spin's; and `banner` (bossBanner): the reward and the highest Treasure its banner quotes. A V7.2
 * Feature Spin's first opening soldier (its summon, queued false, as the legion's coffins open) and each later fighter
 * that takes over (not a revived one) get `power` (powerOf): the enhancement wheel and the power-up, full and short (without a wheel when it is the first one's: `shared`)
 * (Part 3 Task 8). Every other event is the same object. `rules`: the round's rules (null for the defaults), for the
 * banners that quote them.
 */
export function annotate(events, rules = RULES) {
  rules ??= RULES; // null: the defaults (the stage and boss banners quote them)
  const out = [];
  let s = initialState();
  let stageUp = null; // the stage a kill's banner announced, while its chests play
  let reels = null; // the round's last reels event: what the normal world's opening summon was drawn from
  let feature = null; // the Feature Spin playing: { total (the round's at its start), fall (its bossFall) }
  let shown = 0; // the highest big win a Feature result has shown: the end's big win counts on from it
  // A round that paid less than it cost (a buy below its price) is never celebrated: no big win anywhere in it.
  const last = events.findLast((x) => x?.e === 'end');
  const celebrate = !(Number.isFinite(last?.spent) && Number.isFinite(last?.total) && last.total < last.spent);
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const was = s;
    const before = s.total;
    s = fold(s, ev); // the stage, the total and the legion's coffins are all this needs
    if (ev?.e === 'enterFeature') feature = { total: before, fall: null };
    if (ev?.e === 'bossFall' && feature) feature.fall = ev;
    if (ev?.e === 'reels') reels = ev;
    if (ev?.e === 'summon' && ev.world === 'normal' && ev.queued !== true && reels) {
      stageUp = null;
      const { from: _, ...rest } = ev;
      const order = readBoard(reels.cells).order;
      out.push(order.length ? { ...rest, from: order } : ev);
    } else if (ev?.e === 'summon') {
      // A Reinforcement (a purple chest's or the War Horn's): a V7.2 Feature Spin summon once the legion's coffins are
      // all open, as the scene tells them apart. It is the battle's: it plays at the button's speed (beatSpeed).
      // The first opening soldier of a V7.2 Feature Spin (its first coffin) gets the full wheel and power-up (`power`).
      stageUp = null;
      const { reinforcement: _, power: __, waits: ___, ...rest } = ev;
      const late = ev.world === 'feature' && ev.queued === true && was.world === 'feature' && was.legion != null && was.coffins === 0;
      const first = ev.world === 'feature' && ev.queued === false && was.world === 'feature' && was.legion != null && was.coffins > 0
        && was.coffins === was.legion.count;
      const power = first ? powerOf(true, was, ev.soldier, rules) : null;
      out.push(late ? { ...rest, reinforcement: true } : power ? { ...rest, power, waits: true } : 'reinforcement' in ev || 'power' in ev ? rest : ev);
    } else if (ev?.e === 'takeover') {
      // A V7.2 Feature Spin's later fighter taking over (not a revived one) gets the short wheel and power-up.
      stageUp = null;
      const { power: _, ...rest } = ev;
      const taker = was.world === 'feature' && was.legion != null ? was.queue.find((q) => q.id === ev.soldier) : null;
      // One with the power-up the Feature Spin's first wheel won (every one since 2026-12-19) has no wheel of its own
      // (`shared`); in an older round each soldier drew its own.
      const power = taker && taker.revived !== true ? powerOf(false, was, taker, rules) : null;
      if (power && sameBoost(was.boost, taker)) power.shared = true;
      out.push(power ? { ...rest, power } : 'power' in ev ? rest : ev);
    } else if (ev?.e === 'kill') {
      const { boss, ...ahead } = { chests: chestsAfter(events, i), stage: stageAhead(events, i, s.stage), boss: events[i + 1]?.e === 'boss' };
      stageUp = ahead.stage;
      const gold = goldAfter(events, i);
      const info = ahead.stage != null ? stageInfo(rules, ahead.stage) : null;
      const look = { ...ahead, ...(info ? { stageInfo: info } : {}), ...(gold != null ? { gold } : {}) };
      out.push({ ...ev, ahead: boss ? { ...look, boss } : look });
    } else if (ev?.e === 'end') {
      // The big win, unless MAX WIN plays (capped: `max`). `from`: what a Feature result's big win already showed.
      stageUp = null;
      const { big: _, max: __, ...rest } = ev;
      const big = endBig(ev, shown);
      const max = endMax(ev);
      out.push(big ? { ...rest, big } : max ? { ...rest, max } : 'big' in ev || 'max' in ev ? rest : ev);
    } else if (ev?.e === 'exitFeature') {
      stageUp = null;
      const { result: _, ...rest } = ev;
      if (typeof ev.cleared !== 'boolean') out.push('result' in ev ? rest : ev);
      else {
        const result = featureResult(ev, feature, s.total, celebrate, treasureCycle(rules));
        if (result.big) shown = Math.max(shown, result.big.to);
        out.push({ ...rest, result });
      }
      feature = null;
    } else if (ev?.e === 'boss') {
      // The Giant's bar names its tier: an event without one (none today) gets the Feature Spin's. Its banner quotes the
      // tier's Clear Prize and the highest Treasure from the round's rules.
      stageUp = null;
      const { banner: _, ...rest } = ev;
      const tier = [1, 2, 3].includes(ev.tier) ? ev.tier : [1, 2, 3].includes(s.featureTier) ? s.featureTier : null;
      const look = tier != null && tier !== ev.tier ? { ...rest, tier } : rest;
      const banner = tier != null ? bossBanner(rules, tier) : null;
      out.push(banner ? { ...look, banner } : look === rest && !('banner' in ev) ? ev : look);
    } else if (Object.hasOwn(CHESTS, ev?.e)) {
      const { stageAhead: _, pays: __, bossNext: ___, ...chest } = ev;
      const next = events[i + 1]?.e;
      const pays = !Object.hasOwn(CHESTS, next);
      out.push({ ...chest, dropped: events[i - 1]?.e === 'kill', ...(pays ? { pays } : {}), ...(next === 'boss' ? { bossNext: true } : {}),
        ...(stageUp != null ? { stageAhead: stageUp } : {}) });
    } else {
      stageUp = null;
      out.push(ev);
    }
  }
  return out;
}

/**
 * A V7.2 Feature Spin's result (its exitFeature `ev`; `feature` { total, fall } from its enterFeature; `total` the
 * round's now; `celebrate` false when the round paid less than it cost), multipliers in bets:
 * { cleared, slain { n, x }, reward, treasure, boss, win, big, left }. `win` is the Feature Spin's whole win (the round's
 * total now minus at its start); `boss` the Giant's pay (bossFall.pay), `reward` its Clear Prize, `treasure` its
 * Treasure (null when failed); `slain` its kills (exitFeature.kills) and the rest of `win` (their pay with the gold
 * chests' extras), so the rows add up to TOTAL WIN; `big` { from: 0, to: win } at 10× or more, else null; `left`
 * (failed only) the Giant's HP left { hp, max }, or the kills short of the quota { kills, quota }; `flips` the values
 * the treasure flip cycles (treasureCycle of the round's rules), so it never shows one the round couldn't pay.
 */
function featureResult(ev, feature, total, celebrate, flips) {
  const units = total - (feature?.total ?? 0);
  const fall = ev.cleared ? feature?.fall : null;
  const pay = Number.isFinite(fall?.pay) ? fall.pay : 0;
  const n = Number.isFinite(ev.kills) ? ev.kills : 0;
  const win = units / PAY_UNIT;
  const result = {
    cleared: ev.cleared,
    slain: { n, x: (units - pay) / PAY_UNIT },
    reward: fall && Number.isFinite(fall.prize) ? fall.prize / PAY_UNIT : null,
    treasure: fall && Number.isFinite(fall.treasure) ? fall.treasure / 100 : null,
    boss: fall ? pay / PAY_UNIT : null,
    win,
    big: celebrate && bigWinTier(win) >= 0 ? { from: 0, to: win } : null,
    flips, // the treasure flip's cycle: the round's own Treasure values (hundredths), as the rules have them
  };
  if (!ev.cleared) result.left = ev.bossHp != null ? { hp: ev.bossHp, max: ev.bossMaxHp } : { kills: n, quota: ev.quota };
  return result;
}

/** Whether soldier `sol` has the power-up `boost` (state.boost). */
export const sameBoost = (boost, sol) => boost != null && sol?.hpMult === boost.hpMult && sol?.atkMult === boost.atkMult;
/**
 * A Feature Spin soldier's wheel and power-up (annotate): { full, tier, atk, hp (its multipliers: atkMult and hpMult
 * / 100), legion (its Legion Strength / 100, null at ×1), table (wheelTable) }; null without a tier or multipliers.
 * `state` is the world as the soldier enters, `sol` its view.
 */
function powerOf(full, state, sol, rules) {
  const tier = [1, 2, 3].includes(state.featureTier) ? state.featureTier : null;
  if (tier == null || !Number.isFinite(sol?.atkMult) || !Number.isFinite(sol?.hpMult)) return null;
  const atk = sol.atkMult / 100;
  const hp = sol.hpMult / 100;
  const legion = Number.isFinite(sol.strength) && sol.strength !== 100 ? sol.strength / 100 : null;
  return { full, tier, atk, hp, legion, table: wheelTable(rules, tier, [atk, hp]) };
}
/**
 * The wheel's table for a Feature Spin of `tier`: [[value, weight]] by value, the rules' multValues (as multipliers)
 * with their multWeights[tier − 1] (ppm), a value with no weight left out. A drawn value (`drawn`) the rules lack (a
 * replay under other rules) joins it with the table's smallest weight, so the wheel can always land on what was drawn.
 */
function wheelTable(rules, tier, drawn) {
  const fs = rules?.featureSoldiers;
  const values = Array.isArray(fs?.multValues) ? fs.multValues : [];
  const weights = Array.isArray(fs?.multWeights?.[tier - 1]) ? fs.multWeights[tier - 1] : [];
  const table = values.map((v, i) => [v / 100, weights[i]]).filter(([v, w]) => Number.isFinite(v) && v > 0 && Number.isFinite(w) && w > 0);
  const least = table.length ? Math.min(...table.map(([, w]) => w)) : 1;
  for (const v of drawn) if (!table.some(([x]) => x === v)) table.push([v, least]);
  return table.sort((a, b) => a[0] - b[0]);
}

/**
 * The beats as the player plays them: annotate's, with the recruitment spins put in. In a V7.2 Feature Spin the reels
 * spin up each opening soldier, then come up empty; and a purple chest's or the War Horn's soldier (the owner,
 * 2026-12-19) is spun up too, right after the chest or the horn, at the battle's speed (`reinforcement`). These cosmetic draws never consume game RNG: the
 * soldier is the round's own. Once the whole opening legion has risen, an `empower` beat { soldier, power } plays the
 * first soldier's wheel and power-up (the owner, 2026-12-19: "wait for all to spawn"), which annotate left on its
 * summon (`power`, `waits`). annotate stays one-to-one for tools that address the original event indexes.
 */
export function playbackBeats(events, rules) {
  const beats = [];
  let remaining = 0;
  let empower = null; // the opening legion's, until it has risen
  let called = false; // the beat before was a Feature chest or the War Horn: a soldier comes
  for (const ev of annotate(events, rules)) {
    const reinforced = called;
    called = ev?.e === 'featureChest' || ev?.e === 'horn';
    const spins = (seed, more = {}) => {
      const draw = seededDraw(seed);
      return result => ({ e: 'reels', world: 'feature', recruit: true, ...more, cells: layoutReels(result, draw) });
    };
    if (ev?.e === 'legion') [remaining, empower] = [ev.count, null];
    else if (reinforced && ev?.e === 'summon' && ev.reinforcement === true) {
      const { id, type, level } = ev.soldier;
      beats.push(spins(id * 7919 + level * 101 + type, { reinforcement: true })({ kind: 'soldier', type, level }));
    } else if (remaining > 0 && ev?.e === 'summon' && ev.world === 'feature') {
      const { id, type, level } = ev.soldier;
      const spin = spins(id * 7919 + level * 101 + type + remaining);
      const { power, ...summon } = ev;
      if (power) empower = { e: 'empower', world: 'feature', soldier: ev.soldier, power };
      beats.push(spin({ kind: 'soldier', type, level }), power ? summon : ev);
      if (--remaining === 0) beats.push(spin({ kind: 'blank' }), ...(empower ? [empower] : []));
      continue;
    } else remaining = 0;
    beats.push(ev);
  }
  return beats;
}

function chestsAfter(events, i) {
  const out = [];
  for (let k = i + 1; k < events.length && Object.hasOwn(CHESTS, events[k]?.e); k++) out.push(CHESTS[events[k].e]);
  return out;
}

/** The multiplier (hundredths) of the gold chest a kill drops (among the chests straight after it), or null. */
function goldAfter(events, i) {
  for (let k = i + 1; k < events.length && Object.hasOwn(CHESTS, events[k]?.e); k++) {
    if (events[k].e === 'gold') return Number.isFinite(events[k].mult) && events[k].mult > 0 ? events[k].mult : null;
  }
  return null;
}

/**
 * What a stage rise's banner says: { stage, tier } for stages 2–5 (the highest monster tier the stage adds is the
 * stage); from stage 6, { stage, mult }, the rules' stageMult as a multiplier (×1.69 at stage 7, growth 130); null
 * when the rules have no usable growth, or none at all (growth 100: no "MONSTERS GROW STRONGER" at ×1).
 */
function stageInfo(rules, stage) {
  if (!Number.isInteger(stage) || stage < 2) return null;
  if (stage <= 5) return { stage, tier: stage };
  if (!Number.isInteger(rules?.growth) || rules.growth <= 100) return null;
  return { stage, mult: stageMult(rules, stage) / 100 };
}

/**
 * The boss banner's numbers: { reward, treasureMax }, the tier's Clear Prize (`rules.boss.prize`, hundredths) and the
 * highest Treasure a Giant can pay (a value with no weight never is), as multipliers; null when the rules have none.
 */
function bossBanner(rules, tier) {
  const prize = Array.isArray(rules?.boss?.prize) ? rules.boss.prize[tier - 1] : undefined;
  const values = (Array.isArray(rules?.boss?.treasure) ? rules.boss.treasure : [])
    .filter((x) => !(x?.weight <= 0)).map((x) => x?.value).filter((v) => Number.isFinite(v) && v > 0);
  if (!Number.isFinite(prize) || prize < 0 || !values.length) return null;
  return { reward: prize / 100, treasureMax: Math.max(...values) / 100 };
}

const STAGE_STOPS = new Set(['enterFeature', 'exitFeature', 'boss', 'end']);
function stageAhead(events, i, stage) {
  for (let k = i + 1; k < events.length; k++) {
    const e = events[k]?.e;
    if (e === 'monster') return events[k].stage > stage ? events[k].stage : null;
    if (STAGE_STOPS.has(e)) return null;
  }
  return null;
}

/** The state after events[0..i]; i < 0 (or no events) is the initial state. */
export function stateAt(events, i) {
  let s = initialState();
  const last = Math.min(i, events.length - 1);
  for (let k = 0; k <= last; k++) s = apply(s, events[k]);
  return s;
}

/**
 * [{ i, at, ms }]: when each event starts and how long it lasts with the button at `speed`, in real ms (realMs at the
 * beat's own speed: beatSpeed).
 */
export function timeline(events, speed = 1) {
  const out = [];
  let at = 0;
  for (let i = 0; i < events.length; i++) {
    const s = beatSpeed(events[i], speed);
    const ms = realMs(beatMs(events[i], s), s);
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
 * capped round, MAX WIN (never a big win tier: "MAX WIN 5,000.00×!", kind 'big'); a big win (payout ≥ cost and total
 * ≥ 10× the bet: its tier and multiplier, "MEGA WIN 63.20×!"); a win (payout ≥
 * cost); "Won back" (something, but less than the cost: no jingle, however big the total); null for no win (no line:
 * the next spin just follows). A buy that pays less than its price is never celebrated. (Auto still stops at
 * BIG_WIN, 100×.)
 */
export function resultLine(spin) {
  if (spin.refunded) return { text: S.refunded, kind: 'refund' };
  const covered = spin.payout > 0 && spin.payout >= (spin.cost ?? spin.bet);
  const tier = bigWinTier(spin.total / PAY_UNIT);
  if (covered && spin.capped === true) return { text: S.maxWinLine(mult(spin.total)), kind: 'big' };
  if (covered && tier >= 0) return { text: S.bigWinLine(BIG_TIERS[tier].title, mult(spin.total)), kind: 'big' };
  if (covered) return { text: S.won(coins(spin.payout)), kind: 'win' };
  if (spin.payout > 0) return { text: S.wonBack(coins(spin.payout)), kind: 'info' };
  return null;
}
