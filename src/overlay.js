// The full-screen overlay (decision 18): a canvas over the whole game for the screens that take the whole page, drawn
// as render(state, beat, t, speed), pure like the scene: everything comes from those arguments, seeded with rand
// (src/fx.js) from the beat, never Math.random or a clock. `speed` is the speed the beat plays at (src/player.js,
// beatSpeed): a screen's beat ms are t · beatMs(beat, speed). Every screen's beat (the end, the Feature result) always
// plays at 1×, whatever the speed button says (Task 4b): the big win counts in full.
//
// The screens: the big win on a round's end beat (annotate's `end.big`), MAX WIN on a capped round's (`end.max`), the
// Feature result on a V7.2 Feature Spin's exitFeature (`exitFeature.result`), after its own big win when it won 10× or
// more, and the enhancement wheel on a Feature Spin soldier's summon or takeover (`power`, Part 3 Task 8): the wheel
// only; as it ends the overlay lets go (no screen), and the scene plays the soldier's power-up in the battle window,
// where a tap jumps on (src/main.js, tapsBattle) while STOP, Auto and speed work. A takeover's short wheel plays at its
// beat's (the battle's) speed. Later parts add theirs to SCREENS.
//
// Layout: a design box, 1920×1080 in landscape and 1080×1920 in portrait, fitted (contain) to the canvas and centred;
// the dark veil covers the whole canvas. Everything is clipped to the canvas and every rect is cut to it.
// Reduced motion (prefers-reduced-motion, or `reducedMotion`) turns off the shake and the full-screen flashes; the
// pops, the slams, the count, the rays, the rain, the lightning's bolts and the result's rows and flips still play.
import { PAY_UNIT, RULES } from '../server/legion-rules.ts';
import { mult } from './format.js';
import { hash, rand } from './fx.js';
import { beatMs, beatSpeed, BIG_TIERS, bigWinPlan, bigWinTier, bigWinUps, bigWinValue, MAXWIN, maxWinBolts, maxWinSeed, maxWinValue, powerPlan, RESULT, resultBigLen,
  resultCount, resultKind, TL, treasureShown } from './playback.js';
import { S } from './strings.js';

const FONT = 'Jersey, Impact, sans-serif';
const INK = '#07040a';
const PALE = '#fff3b0';
const GOLD = '#ffd04a';
const PANEL = '#1a0f2a';
const MUTED = '#a89fb8';
const CREAM = '#efe6d2';
const PURPLE = '#b46aff';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeOut = (u) => 1 - (1 - clamp(u, 0, 1)) ** 2;

/** The big win's look per tier, from the owner's demo (bigWin): gradient, glow, rays, emblem, rain a second, gems. */
const LOOK = [
  { c1: '#ffd04a', c2: '#d8861a', glow: 'rgba(255, 208, 74, .6)', ray: ['#ffd04a', '#ff9a2a'], emblem: 'crown', rate: 30, gem: false },
  { c1: '#b46aff', c2: '#ffd04a', glow: 'rgba(180, 106, 255, .65)', ray: ['#b46aff', '#ffd04a'], emblem: 'crown', rate: 60, gem: true },
  { c1: '#ff8a2a', c2: '#b46aff', glow: 'rgba(255, 138, 42, .65)', ray: ['#ff8a2a', '#b46aff'], emblem: 'skull', rate: 100, gem: true },
  { c1: '#ff3a2a', c2: '#ffd04a', glow: 'rgba(255, 58, 42, .7)', ray: ['#ff3a2a', '#ffd04a'], emblem: 'skullcrown', rate: 150, gem: false },
];
/** The big win's moments, in beat ms. */
const BIG = {
  veil: 200, // the veil fades in
  titlePop: 450, emblemPop: 500, bump: 400,
  flash: 260, endFlash: 300, shake: 500, shakeFrom: 2, // tier index: EPIC and LEGENDARY shake
  burst: (tier) => 60 + 40 * tier, endBurst: 120,
  rayTurn: 30_000, rays: 24, rayAlpha: 0.2,
};

// The demo's pixel sprites: one letter a pixel, '.' clear.
const CROWN = ['K....KK....K', 'KK..KYYK..KK', 'KYK.KYYK.KYK', 'KYYKYYYYKYYK', 'KYYYYRRYYYYK', 'KYYYRWRRYYYK', 'KYYYYRRYYYYK', 'KOOOOOOOOOOK', 'KKKKKKKKKKKK'];
const CROWN_P = { K: '#2a1400', Y: '#ffd04a', O: '#d8861a', R: '#c81e2a', W: '#ffb0b0' };
const SKULL = ['....KKKKKKKK....', '..KKWWWWWWWWKK..', '.KWWWWWWWWWWWWK.', 'KWWWWWWWWWWWWWWK', 'KWWKKKKWWKKKKWWK', 'KWKKEEKWWKEEKKWK',
  'KWKKEEKWWKEEKKWK', 'KWWKKKKWWKKKKWWK', 'KWWWWWWKKWWWWWWK', '.KWWWWWKKWWWWWK.', '..KWKWKWKWKWKK..', '..KWWWWWWWWWWK..', '...KKKKKKKKKK...'];
const skullPal = (tier) => ({ K: INK, W: '#ece4cc', E: tier === 2 ? '#ff8a2a' : '#ff3a2a' });
const GEM = ['...KK...', '..KPPK..', '.KPWPPK.', 'KPWPPPPK', 'KPPPPPDK', '.KPPPDK.', '..KPDK..', '...KK...'];
const RED_GEM_P = { K: '#10061a', P: '#ff2a2a', W: '#ffffff', D: '#7a0a0a' };
/** MAX WIN's look (demo maxWin): its rays, its coins and red gems, its reds. */
const MAX_LOOK = { ray: ['#ffd04a', '#ff2a14'], gem: 'rgem', rate: MAXWIN.rain };
const RED = '#a00a0a';
const FIRE = ['#fff3b0', GOLD, '#ff6a1a', RED]; // the fire strip's bands, from its base up
const BOLT = ['#ffd04a', '#fff6c8']; // a bolt's pixels: gold every fifth, else pale
/**
 * The Feature result's look (demo result), in design px and beat ms: the veil's fade-in (none after a big win), the
 * title's slam, a row's pop, the bumps, the treasure's purple flash, the burst at TOTAL WIN's end, COLLECT's breathing.
 * The column (landscape, the demo's): the title's top at 50, the panel from 275 (1000 wide; its border, padding and
 * rows of 76), COLLECT from 930. Portrait: the same column, centred.
 */
const RES = {
  veil: 200, slam: 500, pop: 300, bump: 400, flash: 250, burst: 120, breathe: 1600,
  titleTop: 50, title: 150, panelTop: 275, pw: 1000, border: 8, padY: 26, padX: 50, row: 76, rowText: 52, gap: 30,
  totalGap: 18, totalH: 140, totalLabel: 64, collectTop: 930, collectText: 62, collectH: 86,
};
const RES_LOOK = { gem: false }; // the burst: coins only
const TITLE_LOOK = {
  cleared: { stops: [[0, '#fffbe0'], [0.55, GOLD], [1, '#d8861a']], shadow: GOLD },
  failed: { stops: [[0, '#d8d0d8'], [1, '#a0302a']], shadow: '#5a1612' },
};

/**
 * The enhancement wheel (demo wheel.html), in the demo's own units: its 1000 px ring canvas, centred, drawn `k` × as
 * large in design px (940). The rims, the rings (`ro` outer ATK, `ri` inner HP), the studs, the hub and its skull, the
 * pointer's foot (`pointer`, under the ring's centre); `top` is the ring canvas's top in the column (the title and the
 * plate above it); the rings start turned `start`; the pop peaks at `peak` (less where the box is too small for it);
 * the wheel fades out over its last `out` ms; `veil` is its fade-in.
 */
const WHEEL = {
  k: 0.94, half: 500, rim: 458, studR: 447, studs: 32, ro: [300, 418], ri: [152, 292], divider: 296, dividerStuds: 20, hub: 150, hubIn: 136,
  pointer: 478, top: 128, start: { outer: -0.3, inner: 0.5 }, peak: 1.15, out: 250, veil: 200,
  title: 64, titleTop: 18, plate: 84, plateTop: 12, platePad: [40, 10], plateBorder: 8,
};
/** A wedge's colours by value: [light, dark] (demo COL); a value it lacks takes these in turn. */
const WHEEL_COL = { 2: ['#6a5a80', '#3a2e52'], 4: ['#5fd16a', '#2a7a3a'], 6: ['#3aa0ff', '#1a4a9a'], 8: ['#b46aff', '#5a2a9a'], 10: ['#ff8a2a', '#a8400a'],
  12: ['#ffd04a', '#a87a10'] };
const WHEEL_ANY = Object.values(WHEEL_COL);
/** The default tables' wedges (demo): how many pieces each value is split into, and the rings' orders of pieces. */
const SPLIT = { 1: { 2: 4, 4: 2, 6: 1, 8: 1 }, 2: { 2: 2, 4: 3, 6: 2, 8: 1, 10: 1 }, 3: { 4: 1, 6: 3, 8: 3, 10: 2, 12: 1 } };
const ORDER_O = { 1: [2, 4, 2, 6, 2, 4, 2, 8], 2: [4, 2, 6, 4, 8, 4, 2, 6, 10], 3: [6, 8, 4, 10, 6, 8, 12, 6, 10, 8] };
const ORDER_I = { 1: [2, 6, 4, 2, 8, 2, 4, 2], 2: [2, 4, 10, 6, 4, 8, 2, 6, 4], 3: [8, 6, 10, 6, 12, 8, 4, 6, 10, 8] };
const ATK = '#ff8a2a';
const HP = '#5fd16a';
const TAU = Math.PI * 2;
const ORANGE_FLASH = [255, 138, 42];
const GREEN_FLASH = [95, 209, 106];

/** The default rules' table for `tier` (as annotate builds it): [[value, weight]] with no zero weights. */
function defaultTable(tier) {
  const fs = RULES.featureSoldiers;
  return fs.multValues.map((v, i) => [v / 100, fs.multWeights[tier - 1][i]]).filter(([, w]) => w > 0);
}
/**
 * A ring's wedges [{ v, a0, a1 }] (radians clockwise from +x, from 0 round to 2π), each value's wedges together as wide
 * as its chance in `table` ([[value, weight]]): the demo's pieces (SPLIT) in its order (ORDER_O for the outer ring,
 * ORDER_I for the inner) for a default table, else one wedge per value in value order.
 */
function wheelWedges(table, tier, ring) {
  const total = table.reduce((n, [, w]) => n + w, 0);
  const def = defaultTable(tier);
  const same = [1, 2, 3].includes(tier) && def.length === table.length && def.every(([v, w], i) => v === table[i][0] && w === table[i][1]);
  const order = same ? (ring === 'outer' ? ORDER_O : ORDER_I)[tier] : table.map(([v]) => v);
  const weight = new Map(table);
  let a = 0;
  return order.map((v) => {
    const span = (weight.get(v) / total / (same ? SPLIT[tier][v] : 1)) * TAU;
    const w = { v, a0: a, a1: a + span };
    a += span;
    return w;
  });
}
/**
 * The wheel's seed, from its beat's own fields (the soldier's id, the drawn values, the tier and the wheel's size), so
 * a replay lands where the round did.
 */
function wheelSeed(b) {
  const id = Number(b.e === 'summon' ? b.soldier?.id : b.soldier) || 0;
  const p = b.power;
  return Math.floor(hash(Math.imul(id, 7919) ^ Math.imul(Math.round(p.atk * 100), 31) ^ Math.imul(Math.round(p.hp * 100), 131) ^ (p.tier * 17) ^ (p.full ? 1 : 0)) * 1e6);
}
/**
 * Where a ring lands: one of the wedges of value `v` (seeded), at a point inside its middle 70 %, under the pointer
 * (+90°) after `turns` whole turns from `start` and the rest of one, clockwise (`dir` 1) or back (−1). { landed (the
 * wedge's index), target (the ring's turn, radians) }.
 */
function landing(wedges, v, seed, k, start, turns, dir) {
  const all = wedges.map((w, i) => [w, i]);
  const of = all.filter(([w]) => w.v === v);
  const list = of.length ? of : all; // (annotate's table always has the drawn value)
  const [w, i] = list[Math.floor(rand(seed, 2 * k) * list.length)];
  const point = (w.a0 + w.a1) / 2 + (rand(seed, 2 * k + 1) - 0.5) * (w.a1 - w.a0) * 0.7;
  const mod = (x) => ((x % TAU) + TAU) % TAU;
  const base = Math.PI / 2 - point;
  return { landed: i, target: dir > 0 ? start + turns * TAU + mod(base - start) : start - turns * TAU - mod(start - base) };
}
/**
 * The wheel `w` ms in, in the design's ms (TL.power.wheel: the beat ms × the plan's rate): { at, full, tier, atk, hp,
 * table, outer, inner, studs }. Each ring { wedges, landed, rot (its turn now: from its start, eased out 1 − (1 − k)^4
 * from the spin's start to its stop), stopped }; `studs` the chase's step (every `stud` ms while a ring turns, every
 * `blink` from the plate).
 */
function wheelAt(b, plan, w) {
  const T = TL.power.wheel;
  const p = b.power;
  const seed = wheelSeed(b);
  const ring = (name, k, v, stop, dir) => {
    const wedges = wheelWedges(p.table, p.tier, name);
    const start = WHEEL.start[name];
    const { landed, target } = landing(wedges, v, seed, k, start, TL.power.turns[k], dir);
    const u = clamp((w - T.start) / (stop - T.start), 0, 1);
    return { wedges, landed, rot: start + (target - start) * (1 - (1 - u) ** 4), stopped: w >= stop };
  };
  const turning = Math.floor((T.inner - T.start) / T.stud);
  const studs = w < T.start ? 0 : w < T.inner ? Math.floor((w - T.start) / T.stud) : w < T.plate ? turning : turning + 1 + Math.floor((w - T.plate) / T.blink);
  return { at: w, full: plan.full, tier: p.tier, atk: p.atk, hp: p.hp, table: p.table,
    outer: ring('outer', 0, p.atk, T.outer, 1), inner: ring('inner', 1, p.hp, T.inner, -1), studs };
}

// ---------- which screen a beat shows ----------

/** The big win { from, to } `ms` beat ms in: { value, tier, big, plan, ups }. */
function bigWinAt(big, ms) {
  const plan = bigWinPlan(big.from, big.to);
  const value = bigWinValue(big.from, big.to, ms, plan);
  return { value, tier: Math.max(bigWinTier(value), bigWinTier(big.from)), big, plan, ups: bigWinUps(big, plan) };
}

/**
 * The screens: `on(beat)` whether the beat has one, `at(beat, ms, speed, state)` its fields at beat ms `ms` (a beat with
 * two screens in turn, the Feature result's, also gives the `screen` and its own `ms`), or null where it shows none
 * (the wheel's beat after the wheel).
 */
const SCREENS = {
  bigWin: {
    on: (b) => b?.e === 'end' && b.big != null && Number.isFinite(b.big.to),
    at: (b, ms) => bigWinAt(b.big, ms),
  },
  result: {
    on: (b) => b?.e === 'exitFeature' && b.result != null && typeof b.result.cleared === 'boolean',
    at(b, ms) {
      const r = b.result;
      const pre = resultBigLen(r);
      if (ms < pre) return { screen: 'bigWin', ...bigWinAt(r.big, ms) };
      const at = ms - pre;
      return { screen: 'result', ms: at, result: r, kind: resultKind(r), after: pre > 0, count: resultCount(r, at),
        treasure: r.cleared ? treasureShown(Math.round(r.treasure * 100), at, r.flips) : null };
    },
  },
  wheel: {
    on: (b) => powerPlan(b) != null,
    at(b, ms) {
      const plan = powerPlan(b);
      return ms < plan.wheel.end ? wheelAt(b, plan, ms * plan.rate) : null; // the power-up is the scene's
    },
  },
  maxWin: {
    on: (b) => b?.e === 'end' && b.max != null && Number.isFinite(b.max.to),
    at(b, ms) {
      const step = Math.floor(ms / MAXWIN.step);
      return { value: maxWinValue(b.max.to, ms), to: b.max.to, seed: maxWinSeed(b), step, bolts: maxWinBolts(b, step) };
    },
  },
};

/**
 * The screen beat `beat` shows at progress t (0..1) and `speed`, or null: { screen, ms (beat ms into it), ... }.
 * Null once the beat is over (t = 1): a round that ended (or was skipped) leaves no screen up.
 * - bigWin: { value (the count's multiplier), tier (−1 below 10×, else 0..3), big { from, to }, plan, ups }
 * - maxWin: { value (the count), to (the cap's multiplier), seed, step (the lightning's), bolts (whether it has any) }
 * - result: { ms (from the result's start, after its big win), result (annotate's), kind ('cleared' | 'failed'),
 *   after (a big win came first), count (TOTAL WIN's), treasure (the flip's, hundredths; null before it or failed) }.
 *   An exitFeature's big win shows first as bigWin, its ms from the beat's start.
 * - wheel: { at (the wheel's ms, the design's), full, tier, atk, hp, table, outer, inner, studs } (wheelAt), until the
 *   wheel's end; then null while the scene plays the power-up.
 */
export function overlayAt(state, beat, t, speed = 1) {
  const name = Object.keys(SCREENS).find((k) => SCREENS[k].on(beat));
  if (!name) return null;
  const len = beatMs(beat, beatSpeed(beat, speed));
  const ms = clamp(Number(t) || 0, 0, 1) * len;
  if (!(ms < len)) return null;
  const fields = SCREENS[name].at(beat, ms, speed, state);
  return fields ? { screen: name, ms, ...fields } : null; // a result's big win says its own screen
}

// ---------- the canvas ----------

/**
 * The overlay on `canvas`: render(state, beat, t, speed) draws the screen beat `beat` shows (or clears the canvas);
 * `active` says whether one shows (the page shows the canvas, and takes taps on it, only then). resize() sizes the
 * backing store to the canvas's CSS size × devicePixelRatio (the window's while the canvas is hidden).
 */
export function createOverlay(canvas, { reducedMotion } = {}) {
  const ctx = canvas.getContext('2d');
  const motionQuery = reducedMotion === undefined ? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => (reducedMotion === undefined ? !!motionQuery?.matches : !!reducedMotion);
  let L = null;
  let active = false;
  let drawn = false;

  function resize() {
    const dpr = globalThis.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect?.() ?? { width: 0, height: 0 };
    const cw = r.width || globalThis.innerWidth || canvas.width;
    const ch = r.height || globalThis.innerHeight || canvas.height;
    const W = Math.max(1, Math.round(cw * dpr));
    const H = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const portrait = H > W;
    const DW = portrait ? 1080 : 1920;
    const DH = portrait ? 1920 : 1080;
    const s = Math.min(W / DW, H / DH);
    L = { W, H, DW, DH, s, ox: (W - DW * s) / 2, oy: (H - DH * s) / 2, portrait, dx: 0, dy: 0 };
    drawn = true; // a resize clears the canvas: draw (or clear) again
  }

  // ----- drawing helpers, in design px (x, y) mapped through the fit and the shake -----
  const X = (x) => L.ox + (x + L.dx) * L.s;
  const Y = (y) => L.oy + (y + L.dy) * L.s;
  /** A filled rect in device px, cut to the canvas (nothing drawn falls outside it). */
  function fill(x, y, w, h, style) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(L.W, Math.round(x + w));
    const y1 = Math.min(L.H, Math.round(y + h));
    if (x1 <= x0 || y1 <= y0) return;
    ctx.fillStyle = style;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  /** A full-canvas flash: `color` at `alpha`. */
  function flash(color, alpha) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.restore();
  }
  /** The veil over the whole canvas at `alpha`: a radial gradient from (fx, fy) (fractions of the canvas) of `stops`. */
  function veil(alpha, stops, fx = 0.5, fy = 0.5) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    const cx = L.W * fx, cy = L.H * fy;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(Math.max(cx, L.W - cx), Math.max(cy, L.H - cy)));
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.restore();
  }
  /** A pixel sprite centred on (cx, y-bottom) device px, `px` device px a sprite pixel. */
  function sprite(rows, pal, cx, bottom, px) {
    const w = rows[0].length * px;
    const x0 = cx - w / 2;
    const y0 = bottom - rows.length * px;
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const col = pal[row[c]];
        if (!col) continue;
        const a = Math.round(x0 + c * px), b = Math.round(y0 + r * px);
        fill(a, b, Math.round(x0 + (c + 1) * px) - a, Math.round(y0 + (r + 1) * px) - b, col);
      }
    });
  }
  /** The font size (device px) that fits `str` in `maxW` device px, at most `size`. */
  function fitSize(str, size, maxW) {
    ctx.font = `${Math.round(size)}px ${FONT}`;
    const w = ctx.measureText(str).width;
    return Math.max(1, Math.floor(w > maxW ? (size * maxW) / w : size));
  }
  /**
   * `str` at (x, y) device px in `fillStyle`, with copies at the `offsets` (device px) in their colours first; centred,
   * or `align` 'left' / 'right' of x.
   */
  function text(str, x, y, size, fillStyle, layers = [], align = 'center') {
    ctx.font = `${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    for (const { color, at } of layers) {
      ctx.fillStyle = color;
      for (const [ax, ay] of at) ctx.fillText(str, Math.round(x + ax), Math.round(y + ay));
    }
    ctx.fillStyle = fillStyle;
    ctx.fillText(str, Math.round(x), Math.round(y));
  }
  /** The eight outline offsets of `d` device px (at least 1). */
  const ring = (d, oy = 0) => {
    const k = Math.max(1, Math.round(d));
    const j = Math.max(1, Math.round(d * 0.7));
    return [[k, oy], [-k, oy], [0, oy + k], [0, oy - k], [j, oy + j], [-j, oy + j], [j, oy - j], [-j, oy - j]];
  };

  // ----- particles: coins and gems, in design px and seconds, seeded -----
  const G = 1400; // gravity, design px/s²
  /** A coin or gem `size` design px a sprite pixel at (x, y) design px, turned `turn` (its width squeezed by it). */
  function piece(kind, x, y, size, turn) {
    const p = size * L.s;
    const w = 8 * p * Math.max(0.15, Math.abs(Math.cos(turn)));
    const h = 8 * p;
    const cx = X(x), cy = Y(y);
    if (cx + w / 2 < 0 || cx - w / 2 > L.W || cy + h / 2 < 0 || cy - h / 2 > L.H) return;
    if (kind === 'gem' || kind === 'rgem') {
      const body = kind === 'rgem' ? RED_GEM_P.P : '#b46aff';
      fill(cx - w / 4, cy - h / 2, w / 2, h, '#10061a');
      fill(cx - w / 2, cy - h / 4, w, h / 2, '#10061a');
      fill(cx - w / 4 + p / 2, cy - h / 2 + p, w / 2 - p, h - 2 * p, body);
      fill(cx - w / 2 + p, cy - h / 4 + p / 2, w - 2 * p, h / 2 - p, body);
      fill(cx - w / 4 + p / 2, cy - h / 4, p, p, '#ffffff');
      return;
    }
    fill(cx - w / 2, cy - h / 2 + p, w, h - 2 * p, '#3a1c00');
    fill(cx - w / 2 + p, cy - h / 2, w - 2 * p, h, '#3a1c00');
    fill(cx - w / 2 + p, cy - h / 2 + p, w - 2 * p, h - 2 * p, GOLD);
    fill(cx + w / 2 - 2 * p, cy - h / 2 + 2 * p, p, h - 4 * p, '#d8861a');
    fill(cx - w / 2 + 2 * p, cy - h / 2 + 2 * p, p, h / 3, '#fff6c8');
  }
  /** A third of a look's pieces are gems (purple, or MAX WIN's red: look.gem 'rgem'), if it has any. */
  const kindOf = (look, r) => (look.gem && r < 1 / 3 ? (look.gem === 'rgem' ? 'rgem' : 'gem') : 'coin');
  /** A burst of `n` from (cx, cy) design px, `age` ms after it, seeded by `seed`. */
  function burst(seed, n, cx, cy, sp, look, age) {
    if (age < 0) return;
    const tau = age / 1000;
    for (let k = 0; k < n; k++) {
      const r = (j) => rand(seed, 8 * k + j);
      const a = r(0) * Math.PI * 2;
      const v = sp * (0.3 + 0.7 * r(1));
      const y = cy + (Math.sin(a) * v - 400) * tau + 0.5 * G * tau * tau;
      if (y > L.DH + 40) continue;
      const x = cx + Math.cos(a) * v * tau;
      piece(kindOf(look, r(2)), x, y, 4 + Math.floor(r(3) * 7), r(4) * 6 + (r(5) * 10 - 5) * tau + r(6) * 6);
    }
  }
  const RAIN_LIFE = 1800; // ms: the longest a rain coin falls (from above the top to below a portrait box's bottom)
  /** The rain from `from` to `to` beat ms at `rate` a second, drawn at `ms`, seeded by `seed`. */
  function rain(seed, from, to, rate, look, ms) {
    const every = 1000 / rate;
    const first = Math.max(0, Math.ceil((ms - RAIN_LIFE - from) / every));
    for (let n = first; from + n * every <= Math.min(ms, to); n++) {
      const tau = (ms - from - n * every) / 1000;
      const r = (j) => rand(seed, 8 * n + j);
      const y = -40 - r(1) * 200 + (200 + r(3) * 300) * tau + 0.5 * G * tau * tau;
      if (y > L.DH + 40) continue;
      piece(kindOf(look, r(4)), r(0) * L.DW + (r(2) * 120 - 60) * tau, y, 4 + Math.floor(r(5) * 6), (r(6) * 8 - 4) * tau + r(7) * 6);
    }
  }

  /**
   * The rays, pixel style (the demo draws them on a 240 px canvas blown up 12×): the canvas in blocks of 12 design px,
   * each block the colour of the ray its centre falls in (ray i spans [turn + 2πi/n, + π/n) round (cx, cy) device px),
   * each row's runs of one ray drawn as one rect, at the rays' alpha. `n` rays (the big win's 24), at `alpha` (0.2).
   */
  function pixelRays(cx, cy, turn, colors, n = BIG.rays, alpha = BIG.rayAlpha) {
    const B = Math.max(2, Math.round(12 * L.s));
    const slot = (Math.PI * 2) / n;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let y = 0; y < L.H; y += B) {
      let from = 0;
      let run = -1;
      for (let x = 0; x <= L.W; x += B) {
        let ray = -1;
        if (x < L.W) {
          const u = (Math.atan2(y + B / 2 - cy, x + B / 2 - cx) - turn) / slot;
          const k = ((Math.floor(u) % n) + n) % n;
          if (u - Math.floor(u) < 0.5) ray = k;
        }
        if (ray === run) continue;
        if (run >= 0) fill(from, y, x - from, B, colors[run % colors.length]);
        from = x;
        run = ray;
      }
    }
    ctx.restore();
  }
  /** Scale and alpha of a CSS `pop` (0.2 → `peak` (1.18) at 60 % → 1) `ms` into it, over `len` ms. */
  function pop(ms, len, peak = 1.18) {
    if (!(ms < len)) return { k: 1, a: 1 };
    const u = ms / len;
    if (u < 0.6) { const e = easeOut(u / 0.6); return { k: 0.2 + (peak - 0.2) * e, a: e }; }
    return { k: peak - (peak - 1) * easeOut((u - 0.6) / 0.4), a: 1 };
  }
  /** A CSS `bump` (1 → 1.14 at 35 % → 1). */
  const bump = (ms, len) => (!(ms >= 0 && ms < len) ? 1 : ms / len < 0.35 ? 1 + 0.14 * easeOut(ms / len / 0.35) : 1.14 - 0.14 * easeOut((ms / len - 0.35) / 0.65));
  /** The demo's shake, twice over 250 ms each: its offset (design px) `ms` into it. */
  const SHAKE_KEYS = [[0, 0], [-14, 8], [12, -10], [-8, -6], [8, 6], [0, 0]];
  function shakeAt(ms) {
    if (!(ms >= 0 && ms < BIG.shake)) return [0, 0];
    const u = ((ms % 250) / 250) * 5;
    const i = Math.min(4, Math.floor(u));
    const f = u - i;
    return [0, 1].map((d) => SHAKE_KEYS[i][d] + (SHAKE_KEYS[i + 1][d] - SHAKE_KEYS[i][d]) * f);
  }

  // ----- the big win (demo bigWin) -----
  function drawBigWin(o) {
    const { ms, value, tier, big, plan, ups } = o;
    const seed = hash(Math.round(big.to * 100)) * 1e6 | 0; // seeded by the round's win
    const look = LOOK[Math.max(0, tier)];
    const still = reduced();
    const last = ups.filter((u) => u.ms <= ms).at(-1); // the last tier-up so far
    const ended = ms >= plan.count;
    // The veil (unshaken).
    veil(clamp(ms / BIG.veil, 0, 1), [[0, 'rgba(0, 0, 0, .55)'], [0.7, 'rgba(0, 0, 0, .85)'], [1, 'rgba(0, 0, 0, .85)']]);
    // The shake: from EPIC, after each tier-up.
    const shaking = !still && last && last.tier >= BIG.shakeFrom ? shakeAt(ms - last.ms) : [0, 0];
    [L.dx, L.dy] = shaking;

    // The column: the emblem row, the title, the plaque. Landscape from 110 px down; portrait centred.
    const H_EMB = 240, H_TITLE = 205, GAP = 26, H_PLAQUE = 220, RING = 16;
    const top = L.portrait ? Math.round((L.DH - (H_EMB + H_TITLE + GAP + H_PLAQUE + RING)) / 2) - 40 : 110;
    const cx = L.DW / 2;
    const embBottom = top + H_EMB;
    const titleY = embBottom + H_TITLE / 2;
    const plaqueTop = embBottom + H_TITLE + GAP;
    const amountY = plaqueTop + 10 + 6 + 90;

    // Rays (24, a turn every 30 s) and the rain, from the first tier on.
    if (tier >= 0) {
      pixelRays(X(cx), Y(titleY + 30), ((ms / BIG.rayTurn) % 1) * Math.PI * 2, look.ray);
      // a glow behind the title
      const g = ctx.createRadialGradient(X(cx), Y(titleY), 0, X(cx), Y(titleY), 520 * L.s);
      g.addColorStop(0, look.glow);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      fill(X(cx - 540), Y(titleY - 520), 1080 * L.s, 1040 * L.s, g);
    }
    // The rain: each tier's rate from its tier-up to the next.
    ups.forEach((u, k) => {
      const until = ups[k + 1]?.ms ?? Infinity;
      rain(seed + 7 * (k + 1), u.ms, until, LOOK[u.tier].rate, LOOK[u.tier], ms);
    });

    // The emblem: crown, crown, skull, skull with crown; it pops at each tier-up.
    if (tier >= 0) {
      const p = pop(ms - (last?.ms ?? 0), BIG.emblemPop);
      const kind = look.emblem;
      ctx.save();
      ctx.globalAlpha = p.a;
      if (kind === 'crown') sprite(CROWN, CROWN_P, X(cx), Y(embBottom - 20 * (1 - p.k)), 17 * L.s * p.k);
      else {
        const skullPx = 14 * L.s * p.k;
        sprite(SKULL, skullPal(tier), X(cx), Y(embBottom), skullPx);
        if (kind === 'skullcrown') sprite(CROWN, CROWN_P, X(cx), Y(embBottom) - SKULL.length * skullPx + 8 * L.s * p.k, 9 * L.s * p.k);
      }
      ctx.restore();
    }
    // The title, popping at each tier-up, in its tier's gradient over a #07040a outline and its colour's shadow.
    if (tier >= 0) {
      const p = pop(ms - (last?.ms ?? 0), BIG.titlePop);
      const title = BIG_TIERS[tier].title;
      const base = fitSize(title, 250 * L.s, ((L.DW - 60) * L.s) / 1.18);
      const size = Math.max(1, Math.round(base * p.k));
      const x = X(cx), y = Y(titleY);
      const grad = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
      grad.addColorStop(0, '#fffbe0');
      grad.addColorStop(0.3, PALE);
      grad.addColorStop(0.55, tier ? look.c2 : GOLD);
      grad.addColorStop(1, tier ? look.c1 : '#d8861a');
      ctx.save();
      ctx.globalAlpha = p.a;
      const d = 10 * L.s * p.k;
      text(title, x, y, size, grad, [{ color: look.c1, at: ring(d, 14 * L.s * p.k) }, { color: INK, at: ring(d) }]);
      ctx.restore();
    }
    // The plaque: a #07040a ring, the tier's colour, the border and the panel; the amount at 180 px.
    const pw = 980, ph = H_PLAQUE;
    const px = cx - pw / 2;
    if (tier >= 0) fill(X(px - RING), Y(plaqueTop - RING), (pw + 2 * RING) * L.s, (ph + 2 * RING) * L.s, INK);
    if (tier >= 0) fill(X(px - RING / 2), Y(plaqueTop - RING / 2), (pw + RING) * L.s, (ph + RING) * L.s, look.c1);
    fill(X(px), Y(plaqueTop), pw * L.s, ph * L.s, INK);
    fill(X(px + 10), Y(plaqueTop + 10), (pw - 20) * L.s, (ph - 20) * L.s, PANEL);
    const amount = mult(Math.round(value * PAY_UNIT));
    const k = ended ? bump(ms - plan.count, BIG.bump) : 1;
    const asize = Math.max(1, Math.round(fitSize(amount, 180 * L.s, 820 * L.s) * k));
    text(amount, X(cx), Y(amountY), asize, ended ? PALE : GOLD, [
      { color: INK, at: [...ring(6 * L.s * k), ...ring(6 * L.s * k, 8 * L.s * k)] },
      { color: '#8a5a00', at: [[0, Math.max(1, Math.round(8 * L.s * k))]] },
    ]);

    // Bursts: at each tier-up (60 + 40·i from the title), and 120 from the amount at the end.
    ups.forEach((u, j) => burst(seed + 101 * (j + 1), BIG.burst(u.tier), cx, titleY, 1100, LOOK[u.tier], ms - u.ms));
    if (ended) burst(seed + 997, BIG.endBurst, cx, amountY, 1300, look, ms - plan.count);
    [L.dx, L.dy] = [0, 0];

    // Flashes (not under reduced motion): white at each tier-up, gold at the end.
    if (!still) {
      if (last && ms - last.ms < BIG.flash) flash('#ffffff', 0.95 * (1 - easeOut((ms - last.ms) / BIG.flash)));
      if (ended && ms - plan.count < BIG.endFlash) flash(GOLD, 0.95 * (1 - easeOut((ms - plan.count) / BIG.endFlash)));
    }
  }

  // ----- MAX WIN (demo maxWin) -----
  /** The slam (CSS `slam`, 3.2 → .92 at 55 % → 1.05 at 75 % → 1, eased out): its scale, alpha and brightness left. */
  function slam(ms, len) {
    const e = (u) => 1 - (1 - clamp(u, 0, 1)) ** 3;
    const u = ms / len;
    if (!(u < 1)) return { k: 1, a: 1, white: 0 };
    if (u < 0.55) return { k: 3.2 - 2.28 * e(u / 0.55), a: e(u / 0.55), white: 1 - u };
    if (u < 0.75) return { k: 0.92 + 0.13 * e((u - 0.55) / 0.2), a: 1, white: 1 - u };
    return { k: 1.05 - 0.05 * e((u - 0.75) / 0.25), a: 1, white: 1 - u };
  }
  /** A filled rect in design px through the fit and the shake, scaled by `k` round (ox, oy) design px. */
  function box(x, y, w, h, style, k = 1, ox = 0, oy = 0) {
    fill(X(ox + (x - ox) * k), Y(oy + (y - oy) * k), w * k * L.s, h * k * L.s, style);
  }
  /** A design rect and its rings, scaled by `k` round (ox, oy): [d, colour] layers from the outermost in (d < 0 inset). */
  function rings(x, y, w, h, layers, k, ox, oy) {
    for (const [d, color] of layers) box(x - d, y - d, w + 2 * d, h + 2 * d, color, k, ox, oy);
  }
  /** A round gold glow of `r` design px about (x, y), `peak` at its middle to clear at its rim, drawn whole, at `alpha`. */
  function goldGlow(x, y, r, peak, alpha) {
    const g = ctx.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * L.s);
    g.addColorStop(0, `rgba(255, 208, 74, ${peak})`);
    g.addColorStop(1, 'rgba(255, 208, 74, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    fill(X(x - r), Y(y - r), 2 * r * L.s, 2 * r * L.s, g);
    ctx.restore();
  }
  /** One coin of the piles: the demo's 8 × 8 coin as five rects, `u` device px a pixel, its top-left at (x, y) device px. */
  function pileCoin(x, y, u) {
    fill(x + u, y, 6 * u, 8 * u, '#3a1c00');
    fill(x, y + u, 8 * u, 6 * u, '#3a1c00');
    fill(x + u, y + u, 6 * u, 6 * u, GOLD);
    fill(x + 5 * u, y + 2 * u, u, 4 * u, '#d8861a');
    fill(x + 2 * u, y + 2 * u, u, 3 * u, '#fff6c8');
  }

  function drawMaxWin(o) {
    const { ms, value, to, seed, step, bolts } = o;
    const T = MAXWIN;
    const still = reduced();
    const done = ms >= T.count[1];
    const u = Math.max(1, 5 * L.s); // the demo's effects canvas: 5 design px a pixel, over the whole canvas
    const fxW = Math.ceil(L.W / u), fxH = L.H / u;
    // The red veil (unshaken), fading in over 150–550.
    const on = clamp((ms - T.veil[0]) / (T.veil[1] - T.veil[0]), 0, 1);
    veil(on, [[0, 'rgba(140, 10, 10, .9)'], [0.5, 'rgba(40, 0, 0, .92)'], [1, 'rgba(0, 0, 0, .96)']], 0.5, 0.55);

    // The column (demo, landscape): the crown 18–198, the ribbon from 232, "MAX WIN" from 300 (330 px, line .8), the
    // plaque from 640, the line "MAXIMUM WIN REACHED" from 975. Portrait: the same column, centred; the plaque narrower.
    const M = 24; // the margin it keeps from the box's sides (more than the shake's 14)
    const top = L.portrait ? Math.round((L.DH - 1023) / 2) - 18 : 0;
    const cx = L.DW / 2;
    const crownBottom = top + 198;
    const ribTop = top + 232;
    const titleY = top + 432;
    const plqTop = top + 640, plqH = 306;
    const amountY = plqTop + 12 + 10 + 125;
    const subTop = top + 975;
    // The shake: 500 ms after the slam, the hit and the count's end (the latest started).
    const shakeFrom = [T.slam, T.hit, T.count[1]].filter((t) => ms >= t).at(-1);
    [L.dx, L.dy] = !still && shakeFrom != null ? shakeAt(ms - shakeFrom) : [0, 0];

    // The rays: 32, a turn every 18 s, round the title, from the veil's start.
    if (ms >= T.veil[0]) pixelRays(X(cx), Y(titleY + 48), ((ms / T.rayTurn) % 1) * Math.PI * 2, MAX_LOOK.ray, T.rays, T.rayAlpha * on);
    // The bursts (160 from the title at the hit, 220 from the count at its end) and the rain from the end.
    burst(seed + 101, T.burst.hit, cx, titleY - 12, 1500, MAX_LOOK, ms - T.hit);
    if (done) {
      burst(seed + 997, T.burst.done, cx, amountY - 27, 1700, MAX_LOOK, ms - T.count[1]);
      rain(seed + 7, T.count[1], Infinity, T.rain, MAX_LOOK, ms);
    }

    // The effects layer (unshaken, over the whole canvas): the fire strip, the coin piles, the bolts, the sparkles.
    if (ms >= T.veil[0]) {
      const ft = (ms - T.veil[0]) / 1000;
      ctx.save();
      ctx.globalAlpha = 0.88 * on;
      for (let c = 0; c < fxW; c++) {
        const h = Math.floor(12 + Math.abs(Math.sin(c * 0.21 + ft * 5) * 14) + Math.abs(Math.sin(c * 0.07 + 1 + ft * 2.3) * 12) + rand(seed + 31 * step + 3, c) * 5);
        let y = 0;
        // both its edges rounded from the columns' places, so it meets the next one with no gap and no overlap
        const x0 = Math.round(c * u), x1 = Math.round((c + 1) * u);
        FIRE.forEach((color, b) => {
          const y1 = Math.ceil(h * (b + 1) / 4);
          if (y1 > y) fill(x0, L.H - y1 * u, x1 - x0, (y1 - y) * u, color);
          y = y1;
        });
      }
      ctx.restore();
      // The coin piles: 2 more every 60 ms from the count's end, up to 90, in the bottom corners.
      const pile = done ? Math.min(T.pile.max, T.pile.by * Math.floor((ms - T.count[1]) / T.pile.every)) : 0;
      for (let i = 0; i < pile; i++) {
        const sx = ((i * 7919) % 100) / 100;
        const x = i % 2 ? sx * 95 : fxW - 95 + sx * 95 - 8;
        const y = fxH - 8 - ((i * 31) % 40) * (((i * 13) % 100) / 100);
        pileCoin(Math.floor(x) * u, Math.floor(y) * u, u);
      }
      // Lightning: two bolts from the top in a step that has them (maxWinBolts), seeded by the step.
      if (bolts) {
        let k = 0;
        const r = () => rand(seed + 7 * step + 5, k++);
        const bolt = (x0, len, dir) => {
          let px = x0, py = 0;
          for (let i = 0; i < len; i++) {
            const color = BOLT[i % 5 ? 1 : 0];
            fill(px * u, py * u, 2 * u, 2 * u, color);
            py += 2;
            if (r() < 0.5) px += dir;
            if (r() < 0.25) px -= dir * 2;
            if (r() < 0.1) for (let j = 0; j < 8; j++) fill((px + j * dir) * u, (py + j) * u, u, u, color); // a branch
          }
        };
        bolt(20 + Math.floor(r() * 80), 40 + Math.floor(r() * 40), 1);
        bolt(fxW - 100 + Math.floor(r() * 80), 40 + Math.floor(r() * 40), -1);
      }
      // Sparkles: 60 pixels, new every step.
      for (let i = 0; i < 60; i++) {
        fill(Math.floor(rand(seed + 11 * step + 9, 3 * i) * fxW) * u, Math.floor(rand(seed + 11 * step + 9, 3 * i + 1) * fxH) * u, u, u,
          rand(seed + 11 * step + 9, 3 * i + 2) < 0.5 ? '#fff6c8' : GOLD);
      }
    }

    // The gold glows of the title and the plaque, behind everything in the column (over it they would wash out the
    // crown and the ribbon), each coming in with its own.
    const pw = Math.min(1104, (L.DW - 2 * M) / 1.18 - 2 * 58);
    if (ms >= T.slam) goldGlow(cx, titleY, 600, 0.5, slam(ms - T.slam, T.slamLen).a);
    if (ms >= T.count[0]) goldGlow(cx, plqTop + plqH / 2, pw / 2 + 90, 0.5, pop(ms - T.count[0], 400).a);

    // The crown (pops at the ribbon, 500 ms), on a glow.
    if (ms >= T.ribbon) {
      const p = pop(ms - T.ribbon, 500);
      goldGlow(cx, crownBottom - 90, 200, 0.55, p.a);
      ctx.save();
      ctx.globalAlpha = p.a;
      sprite(CROWN, CROWN_P, X(cx), Y(crownBottom - 90 + 90 * p.k), 20 * L.s * p.k);
      ctx.restore();
    }
    // The ribbon: "THE LEGION CONQUERS" (56 px) on red, a #07040a border, a gold ring and a #07040a ring; pops at 1080.
    if (ms >= T.ribbon) {
      const p = pop(ms - T.ribbon, 400);
      const tsize = fitSize(S.maxWinRibbon, 56 * L.s, ((L.DW - 2 * M) / 1.18 - 160) * L.s);
      ctx.font = `${tsize}px ${FONT}`;
      const tw = ctx.measureText(S.maxWinRibbon).width / L.s;
      const w = tw + 120 + 16, h = 82;
      const x = cx - w / 2, oy = ribTop + h / 2;
      ctx.save();
      ctx.globalAlpha = p.a;
      rings(x, ribTop, w, h, [[12, INK], [6, GOLD], [0, INK], [-8, RED]], p.k, cx, oy);
      text(S.maxWinRibbon, X(cx), Y(oy - 3 * p.k), Math.max(1, Math.round(tsize * p.k)), PALE);
      ctx.restore();
    }
    // "MAX WIN": slams down at 500 (3.2× → 1, the canvas clips its first frames), in its gradient over a #07040a
    // outline, a dark red and a #07040a drop.
    if (ms >= T.slam) {
      const sl = slam(ms - T.slam, T.slamLen);
      const base = fitSize(S.maxWinTitle, 330 * L.s, ((L.DW - 2 * M) * L.s) / 1.05);
      const size = Math.max(1, Math.round(base * sl.k));
      const x = X(cx), y = Y(titleY);
      ctx.save();
      ctx.globalAlpha = sl.a;
      const grad = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, '#fff6c8');
      grad.addColorStop(0.48, GOLD);
      grad.addColorStop(0.7, '#ff9a1a');
      grad.addColorStop(1, '#c8321a');
      const d = 12 * L.s * sl.k;
      text(S.maxWinTitle, x, y, size, grad, [{ color: INK, at: ring(d, 24 * L.s * sl.k) }, { color: '#7a0a0a', at: ring(d, 18 * L.s * sl.k) }, { color: INK, at: ring(d) }]);
      if (sl.white > 0) { // brightness 3 → 1 over the slam
        ctx.globalAlpha = sl.a * sl.white;
        text(S.maxWinTitle, x, y, size, '#ffffff');
      }
      ctx.restore();
    }
    // The plaque (pops at 1380): rings #07040a, red, #07040a, gold round a #07040a border, a dark red panel (four
    // bands), a red gem each side; the count in it, bumped at its end.
    if (ms >= T.count[0]) {
      const p = pop(ms - T.count[0], 400);
      const pad = L.portrait ? 50 : 90;
      const x = cx - pw / 2, oy = plqTop + plqH / 2;
      ctx.save();
      ctx.globalAlpha = p.a;
      rings(x, plqTop, pw, plqH, [[32, INK], [26, RED], [18, INK], [10, GOLD], [0, INK]], p.k, cx, oy);
      const inH = plqH - 24;
      ['#3a0606', '#320505', '#260303', '#1a0202'].forEach((c, b) => box(x + 12, plqTop + 12 + (b * inH) / 4, pw - 24, inH / 4, c, p.k, cx, oy));
      const gp = 12 * L.s * p.k;
      for (const gx of [x + 12 - 70 + 48, x + pw - 12 + 70 - 48]) sprite(GEM, RED_GEM_P, X(cx + (gx - cx) * p.k), Y(oy) + 4 * gp, gp);
      const amount = S.maxWinCount(value);
      const b = done ? bump(ms - T.count[1], 400) : 1;
      const asize = Math.max(1, Math.round(fitSize(amount, 250 * L.s, ((pw - 24 - 2 * pad) * L.s) / 1.14) * b * p.k));
      const ay = Y(oy + (amountY - oy) * p.k);
      const ag = ctx.createLinearGradient(0, ay - asize / 2, 0, ay + asize / 2);
      ag.addColorStop(0, '#fffbe0');
      ag.addColorStop(0.55, GOLD);
      ag.addColorStop(1, '#e8901a');
      const d = 6 * L.s * b * p.k;
      text(amount, X(cx), ay, asize, ag, [{ color: INK, at: ring(d, 10 * L.s * b * p.k) }, { color: '#7a3a00', at: [[0, Math.max(1, Math.round(10 * L.s * b * p.k))]] }, { color: INK, at: ring(d) }]);
      ctx.restore();
    }
    // "MAXIMUM WIN REACHED" (48 px gold on #07040a in a gold border) from 1380.
    if (ms >= T.count[0]) {
      const tsize = fitSize(S.maxWinReached, 48 * L.s, (L.DW - 2 * M - 80) * L.s);
      ctx.font = `${tsize}px ${FONT}`;
      const tw = ctx.measureText(S.maxWinReached).width / L.s;
      const w = tw + 60 + 12, h = 66;
      rings(cx - w / 2, subTop, w, h, [[0, GOLD], [-6, INK]], 1, cx, subTop);
      text(S.maxWinReached, X(cx), Y(subTop + h / 2 - 3), tsize, GOLD);
    }
    [L.dx, L.dy] = [0, 0];

    // Flashes (not under reduced motion): white at the slam (500 ms), gold at the hit (300), white at the end (400).
    if (!still) {
      for (const [at, len, color] of [[T.slam, T.flash.slam, '#ffffff'], [T.hit, T.flash.hit, GOLD], [T.count[1], T.flash.done, '#ffffff']]) {
        if (ms >= at && ms - at < len) flash(color, 0.95 * (1 - easeOut((ms - at) / len)));
      }
    }
  }

  // ----- the Feature result (demo result) -----
  /** A dashed line (the demo's 4 px dashed row border) from x0 to x1 design px at y, in dashes of 12 every 20. */
  function dashes(x0, x1, y, k, ox, oy) {
    for (let x = x0; x < x1; x += 20) box(x, y, Math.min(12, x1 - x), 4, '#3a2a50', k, ox, oy);
  }
  /** The width of `str` at `size` design px, in design px. */
  function widthOf(str, size) {
    ctx.font = `${Math.max(1, Math.round(size * L.s))}px ${FONT}`;
    return ctx.measureText(str).width / L.s;
  }

  function drawResult(o) {
    const { ms, result: r, kind, after, count } = o;
    const T = RESULT[kind];
    const won = r.cleared;
    const still = reduced();
    const seed = hash(Math.round(r.win * 100) + 7919) * 1e6 | 0;
    // The veil: at once after a big win (it was already dark), else fading in.
    veil(after ? 1 : clamp(ms / RES.veil, 0, 1), [[0, 'rgba(0, 0, 0, .84)'], [1, 'rgba(0, 0, 0, .94)']]);

    const span = RES.collectTop + RES.collectH + 12 - RES.titleTop;
    const top = L.portrait ? Math.round((L.DH - span) / 2) - RES.titleTop : 0;
    const cx = L.DW / 2;
    const titleY = top + RES.titleTop + RES.title * 0.45;
    const pw = RES.pw, px = cx - pw / 2, pTop = top + RES.panelTop;
    const inX0 = px + RES.border + RES.padX, inX1 = px + pw - RES.border - RES.padX, inW = inX1 - inX0;

    // The rows: label (muted) and number, each popping at its time. A failed Feature Spin's rows are muted, its BOSS
    // or KILLS row dimmed.
    const units = (x) => Math.round(x * PAY_UNIT);
    const rows = won
      ? [
        { at: T.rows[0], label: S.resultSlain(r.slain.n), value: mult(units(r.slain.x)), color: GOLD },
        { at: T.rows[1], label: S.resultReward, value: S.resultWhole(units(r.reward)), color: GOLD },
        { at: T.rows[2], label: S.resultTreasure, value: S.resultTreasureX(o.treasure ?? 100), color: PURPLE, bump: T.flip[1] },
        { at: T.boss, label: S.resultBossTotal, value: S.resultWhole(units(r.boss)), color: GOLD },
      ]
      : [
        { at: T.rows[0], label: S.resultSlain(r.slain.n), value: mult(units(r.slain.x)), color: MUTED },
        { at: T.rows[1], label: r.left?.hp != null ? S.resultBossLeft(r.left.hp, r.left.max) : S.resultKills(r.left?.kills ?? 0, r.left?.quota ?? 0),
          value: null, color: MUTED, dim: 0.7 },
      ];
    const shown = rows.filter((row) => ms >= row.at);
    const totalOn = ms >= T.total[0];
    const ph = 2 * (RES.border + RES.padY) + shown.length * RES.row + (totalOn ? RES.totalGap + RES.totalH : 0);

    // The panel: a glow, the rings (#07040a, gold, #07040a) round its #07040a border, the panel; it grows as rows come.
    const g = ctx.createRadialGradient(X(cx), Y(pTop + ph / 2), 0, X(cx), Y(pTop + ph / 2), (pw / 2 + 60) * L.s);
    g.addColorStop(0, 'rgba(255, 208, 74, .22)');
    g.addColorStop(1, 'rgba(255, 208, 74, 0)');
    fill(X(px - 60), Y(pTop - 60), (pw + 120) * L.s, (ph + 120) * L.s, g);
    rings(px, pTop, pw, ph, [[12, INK], [6, GOLD], [0, INK], [-RES.border, PANEL]], 1, cx, pTop);

    shown.forEach((row, i) => {
      const rowTop = pTop + RES.border + RES.padY + i * RES.row;
      const cy = rowTop + 10 + RES.rowText / 2;
      const p = pop(ms - row.at, RES.pop);
      // Label and number fitted together in the panel's inside, the number at most 1.14× (its bump) wider.
      const lw = widthOf(row.label, RES.rowText);
      const vw = row.value ? widthOf(row.value, RES.rowText) * 1.14 : 0;
      const room = inW - (row.value ? RES.gap : 0);
      const size = RES.rowText * Math.min(1, room / (lw + vw));
      const k = p.k;
      ctx.save();
      ctx.globalAlpha = p.a * (row.dim ?? 1);
      dashes(inX0, inX1, rowTop + RES.row - 4, k, cx, cy);
      const fs = Math.max(1, Math.round(size * L.s * k));
      text(row.label, X(cx + (inX0 - cx) * k), Y(cy - 3 * k), fs, MUTED, [], 'left');
      if (row.value) {
        const b = row.bump != null && ms >= row.bump ? bump(ms - row.bump, RES.bump) : 1;
        const vs = Math.max(1, Math.round(size * L.s * k * b));
        const d = 3 * L.s * k;
        text(row.value, X(cx + (inX1 - cx) * k), Y(cy - 3 * k), vs, row.color, [{ color: INK, at: [[0, Math.max(1, Math.round(d))], [Math.max(1, Math.round(d)), 0], [-Math.max(1, Math.round(d)), 0]] }], 'right');
      }
      ctx.restore();
    });

    // TOTAL WIN: the label (64 px, cream) and the count (140 px, gold on a dark gold drop and a #07040a outline),
    // bumped and bursting at its end.
    if (totalOn) {
      const tTop = pTop + RES.border + RES.padY + shown.length * RES.row + RES.totalGap;
      const cy = tTop + RES.totalH / 2;
      const p = pop(ms - T.total[0], RES.pop);
      const final = mult(units(r.win));
      const lw = widthOf(S.resultTotal, RES.totalLabel);
      const lsize = RES.totalLabel * Math.min(1, (inW * 0.45) / lw);
      const vroom = inW - Math.min(lw, inW * 0.45) - RES.gap;
      const vsize = Math.min(RES.totalH, (RES.totalH * vroom) / (widthOf(final, RES.totalH) * 1.14));
      const ended = ms >= T.total[1];
      const b = ended ? bump(ms - T.total[1], RES.bump) : 1;
      const k = p.k;
      ctx.save();
      ctx.globalAlpha = p.a;
      text(S.resultTotal, X(cx + (inX0 - cx) * k), Y(cy - 4 * k), Math.max(1, Math.round(lsize * L.s * k)), CREAM, [], 'left');
      const vs = Math.max(1, Math.round(vsize * L.s * k * b));
      const d = 5 * L.s * k * b;
      text(mult(units(count)), X(cx + (inX1 - cx) * k), Y(cy - 4 * k), vs, GOLD, [
        { color: INK, at: [...ring(d), ...ring(d, 8 * L.s * k * b)] },
        { color: '#8a5a00', at: [[0, Math.max(1, Math.round(8 * L.s * k * b))]] },
      ], 'right');
      ctx.restore();
      if (ended && won) burst(seed + 997, RES.burst, inX1 - vsize * 2, cy, 1100, RES_LOOK, ms - T.total[1]);
    }

    // COLLECT: gold on a #07040a border and a pale gold ring, popping in, then breathing (its glow pulsing).
    if (ms >= T.collect) {
      const p = pop(ms - T.collect, RES.pop);
      const tsize = RES.collectText;
      const w = widthOf(S.resultCollect, tsize) + 160 + 2 * RES.border, h = RES.collectH;
      const x = cx - w / 2, y = top + RES.collectTop, oy = y + h / 2;
      const glow = Math.sin(Math.PI * (((ms - T.collect) % RES.breathe) / RES.breathe));
      ctx.save();
      ctx.globalAlpha = p.a;
      for (const [d, a] of [[30, 0.12], [20, 0.2], [12, 0.3]]) {
        ctx.globalAlpha = p.a * (0.25 + 0.75 * glow) * a;
        box(x - d, y - d, w + 2 * d, h + 2 * d, GOLD, p.k, cx, oy);
      }
      ctx.globalAlpha = p.a;
      rings(x, y, w, h, [[6, PALE], [0, INK], [-RES.border, GOLD]], p.k, cx, oy);
      text(S.resultCollect, X(cx), Y(oy - 4 * p.k), Math.max(1, Math.round(tsize * L.s * p.k)), INK);
      ctx.restore();
    }

    // The title slams down (3.2× → 1, capped to the canvas): cleared in gold, failed grey to red, over a #07040a
    // outline and a drop in its colour.
    {
      const sl = slam(ms, RES.slam);
      const title = won ? S.resultCleared : S.resultFailed;
      const look = TITLE_LOOK[kind];
      const base = fitSize(title, RES.title * L.s, ((L.DW - 60) * L.s) / 1.05);
      const x = X(cx), y = Y(titleY);
      const room = Math.min(fitSize(title, base * sl.k, (L.DW - 60) * L.s), 2 * (y - 30 * L.s) - 24 * L.s);
      const size = Math.max(1, Math.round(Math.min(base * sl.k, room)));
      const k = size / base;
      ctx.save();
      ctx.globalAlpha = sl.a;
      const grad = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
      for (const [at, c] of look.stops) grad.addColorStop(at, c);
      const d = 8 * L.s * k;
      text(title, x, y, size, grad, [{ color: look.shadow, at: ring(d, 12 * L.s * k) }, { color: INK, at: ring(d) }]);
      if (sl.white > 0) { // brightness 3 → 1 over the slam
        ctx.globalAlpha = sl.a * sl.white;
        text(title, x, y, size, '#ffffff');
      }
      ctx.restore();
    }

    // The treasure's purple flash as it settles (not under reduced motion).
    if (!still && won && ms >= T.flip[1] && ms - T.flip[1] < RES.flash) flash(PURPLE, 0.5 * (1 - easeOut((ms - T.flip[1]) / RES.flash)));
  }

  // ----- the enhancement wheel (demo wheel.html; Part 3 Task 8) -----
  /** A circle of radius `r` device px round (x, y): filled in `fillStyle` and / or stroked `line` px in `stroke`. */
  function disc(x, y, r, fillStyle, stroke = null, line = 0) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
    if (stroke && line > 0) { ctx.lineWidth = line; ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  /** A wedge's path between radii r0 and r1 (device px) from a0 to a1 round (x, y). */
  function wedgePath(x, y, r0, r1, a0, a1) {
    ctx.beginPath();
    ctx.arc(x, y, r1, a0, a1);
    ctx.arc(x, y, r0, a1, a0, true);
    ctx.closePath();
  }
  /** A wedge's colours: its value's, or for a value the demo has none for, the next in turn by its place in `table`. */
  const wedgeCol = (v, table) => WHEEL_COL[v] ?? WHEEL_ANY[Math.max(0, table.findIndex(([x]) => x === v)) % WHEEL_ANY.length];

  /**
   * A ring (wheelAt's) between radii [r0, r1] (demo units, `k` device px each) round (x, y): its wedges in their
   * colours, turned `rot`; once it has stopped the others dim to .6 and the one it landed on gets a gold outline; then
   * each wedge's bevel and its value, turning with it, upright at the bottom under the pointer (the owner, 2026-12-18).
   */
  function drawRing(r, [r0, r1], x, y, k, table) {
    r.wedges.forEach((wd, i) => {
      const [light, dark] = wedgeCol(wd.v, table);
      wedgePath(x, y, r0 * k, r1 * k, wd.a0 + r.rot, wd.a1 + r.rot);
      const g = ctx.createRadialGradient(x, y, r0 * k, x, y, r1 * k);
      g.addColorStop(0, dark);
      g.addColorStop(0.55, light);
      g.addColorStop(1, dark);
      ctx.fillStyle = g;
      ctx.fill();
      if (r.stopped && i !== r.landed) { ctx.fillStyle = 'rgba(0, 0, 0, .6)'; ctx.fill(); }
      ctx.lineWidth = 8 * k;
      ctx.strokeStyle = INK;
      ctx.stroke();
    });
    r.wedges.forEach((wd) => {
      const a0 = wd.a0 + r.rot, a1 = wd.a1 + r.rot;
      // the pixel bevel along its outer edge
      ctx.beginPath();
      ctx.arc(x, y, (r1 - 8) * k, a0 + 0.02, a1 - 0.02);
      ctx.lineWidth = 4 * k;
      ctx.strokeStyle = 'rgba(255, 255, 255, .18)';
      ctx.stroke();
      // its value, along the ring, its foot outwards: upright at the bottom, where the pointer is
      const m = (a0 + a1) / 2, rm = ((r0 + r1) / 2) * k;
      const size = Math.max(1, Math.round((r1 - r0) * (wd.v >= 10 ? 0.5 : 0.44) * k));
      ctx.save();
      ctx.translate(Math.round(x + Math.cos(m) * rm), Math.round(y + Math.sin(m) * rm));
      ctx.rotate(m - Math.PI / 2);
      text(S.wheelValue(wd.v), 0, 0, size, wd.v === 12 ? '#fff6c8' : '#ffffff', [{ color: INK, at: ring(5 * k) }]);
      ctx.restore();
    });
    if (r.stopped) {
      const wd = r.wedges[r.landed];
      wedgePath(x, y, r0 * k, r1 * k, wd.a0 + r.rot, wd.a1 + r.rot);
      ctx.lineWidth = 22 * k;
      ctx.strokeStyle = 'rgba(255, 208, 74, .35)';
      ctx.stroke();
      ctx.lineWidth = 10 * k;
      ctx.strokeStyle = GOLD;
      ctx.stroke();
    }
  }
  /** A ring's tag (demo tag): `str` in #07040a on `color` in a #07040a frame, centred on (x, y) device px, `k` per unit. */
  function tag(str, x, y, k, color) {
    const size = Math.max(1, Math.round(38 * k));
    ctx.font = `${size}px ${FONT}`;
    const w = ctx.measureText(str).width + 30 * k;
    fill(x - w / 2 - 6 * k, y - 28 * k, w + 12 * k, 52 * k, INK);
    fill(x - w / 2, y - 22 * k, w, 40 * k, color);
    text(str, x, y - k, size, INK);
  }

  /**
   * The enhancement wheel (demo wheel.html; its side cards are left out, the overlay has no room for them in portrait):
   * the veil; "SOLDIER ENHANCEMENT" over the rings until the result plate; the stone rim, the outer ATK ring and the
   * inner HP ring, popping in, turning and stopping (wheelAt), each stop a flash in its colour over the wheel (not the
   * screen, so it plays under reduced motion too); the chasing studs, the hub's skull and "TIER n", the rings' tags and
   * the pointer; at the plate's time "ATK ×a   HP ×h" pops over the title's place. It fades out over its last ms.
   */
  function drawWheel(o) {
    const T = TL.power.wheel;
    const w = o.at;
    const fade = 1 - clamp((w - (T.end - WHEEL.out)) / WHEEL.out, 0, 1);
    veil(clamp(w / WHEEL.veil, 0, 1) * fade, [[0, 'rgba(30, 8, 40, .55)'], [0.6, 'rgba(0, 0, 0, .88)'], [1, 'rgba(0, 0, 0, .88)']]);
    // The column: the ring canvas from WHEEL.top (landscape, as the demo) or centred with it (portrait).
    const D = 2 * WHEEL.half * WHEEL.k;
    const top = L.portrait ? Math.round((L.DH - WHEEL.top - D) / 2) : 0;
    const cx = L.DW / 2, cy = top + WHEEL.top + D / 2;
    // The pop, its peak no larger than keeps the ring canvas (the pointer's foot) in the box.
    const room = Math.min(cx, L.DW - cx, cy, L.DH - cy) / (WHEEL.half * WHEEL.k);
    const p = pop(w, T.pop, clamp(room, 1, WHEEL.peak));
    const k = L.s * WHEEL.k * p.k; // device px per demo unit
    const x = Math.round(X(cx)), y = Math.round(Y(cy));
    const table = o.table;
    ctx.save();
    ctx.globalAlpha = p.a * fade;
    // the rims, and the dark ring between the two rings
    disc(x, y, WHEEL.rim * k, '#2a1f3d', INK, 10 * k);
    disc(x, y, 438 * k, null, '#6a4a2a', 14 * k);
    disc(x, y, 426 * k, null, INK, 8 * k);
    disc(x, y, WHEEL.divider * k, null, INK, 14 * k);
    drawRing(o.outer, WHEEL.ro, x, y, k, table);
    drawRing(o.inner, WHEEL.ri, x, y, k, table);
    // the studs on the rim (every other one lit, chasing) and between the rings
    for (let i = 0; i < WHEEL.studs; i++) {
      const a = (i / WHEEL.studs) * TAU, sx = x + Math.cos(a) * WHEEL.studR * k, sy = y + Math.sin(a) * WHEEL.studR * k;
      const lit = (i + o.studs) % 2 === 0;
      fill(sx - 11 * k, sy - 11 * k, 22 * k, 22 * k, INK);
      fill(sx - 7 * k, sy - 7 * k, 14 * k, 14 * k, lit ? PALE : '#a87a10');
      if (lit) fill(sx - 15 * k, sy - 15 * k, 30 * k, 30 * k, 'rgba(255, 208, 74, .35)');
    }
    for (let i = 0; i < WHEEL.dividerStuds; i++) {
      const a = (i / WHEEL.dividerStuds) * TAU, sx = x + Math.cos(a) * WHEEL.divider * k, sy = y + Math.sin(a) * WHEEL.divider * k;
      fill(sx - 7 * k, sy - 7 * k, 14 * k, 14 * k, INK);
      fill(sx - 4 * k, sy - 4 * k, 8 * k, 8 * k, GOLD);
    }
    // the hub: the skull and the tier
    disc(x, y, WHEEL.hub * k, INK);
    const g = ctx.createRadialGradient(x, y - 40 * k, 10 * k, x, y, WHEEL.hubIn * k);
    g.addColorStop(0, '#3a2a50');
    g.addColorStop(1, '#140c20');
    disc(x, y, WHEEL.hubIn * k, g, '#6a4a2a', 8 * k);
    sprite(SKULL, { K: INK, W: '#ece4cc', E: '#ff3a2a' }, x, y + 30 * k, 8 * k);
    text(S.wheelTier(o.tier), x, y + 66 * k, Math.max(1, Math.round(40 * k)), GOLD);
    // the tags and the pointer at the bottom (its tip on the outer ring)
    tag(S.wheelTag.atk, x, y - (WHEEL.ro[1] + 2) * k, k, ATK);
    tag(S.wheelTag.hp, x, y - (WHEEL.ri[1] - 8) * k, k, HP);
    const py = y + WHEEL.pointer * k;
    const tri = (pts, color) => {
      ctx.beginPath();
      ctx.moveTo(x + pts[0][0] * k, py + pts[0][1] * k);
      for (const [a, b] of pts.slice(1)) ctx.lineTo(x + a * k, py + b * k);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    tri([[0, -90], [-56, 18], [56, 18]], INK);
    tri([[0, -72], [-42, 6], [42, 6]], GOLD);
    tri([[0, -72], [-12, -46], [6, -46]], PALE);
    // each ring's stop: a flash in its colour over the wheel, .35 fading over T.flash
    for (const [at, [r, gr, b]] of [[T.outer, ORANGE_FLASH], [T.inner, GREEN_FLASH]]) {
      const since = w - at;
      if (since >= 0 && since < T.flash) disc(x, y, WHEEL.rim * k, `rgba(${r}, ${gr}, ${b}, ${(0.35 * (1 - since / T.flash)).toFixed(3)})`);
    }
    ctx.restore();

    // "SOLDIER ENHANCEMENT" (64 px, gold on a #07040a outline) until the plate, then the plate in its place.
    const M = 24;
    if (w < T.plate) {
      const size = fitSize(S.wheelTitle, WHEEL.title * L.s, (L.DW - 2 * M) * L.s);
      ctx.save();
      ctx.globalAlpha = p.a * fade;
      text(S.wheelTitle, X(cx), Y(top + WHEEL.titleTop + WHEEL.title / 2), size, GOLD, [{ color: INK, at: ring(5 * L.s) }]);
      ctx.restore();
      return;
    }
    // The plate: "ATK ×a" in orange and "HP ×h" in green on #07040a, in a gold border with a glow, popping in.
    const q = pop(w - T.plate, T.platePop, 1.15);
    const [pad, below] = WHEEL.platePad;
    const bd = WHEEL.plateBorder;
    const a = S.atkMult(o.atk), hstr = S.hpMult(o.hp), all = S.wheelPlate(o.atk, o.hp);
    const size = fitSize(all, WHEEL.plate * L.s, ((L.DW - 2 * M) / 1.15 - 2 * (pad + bd) - 40) * L.s) / L.s; // design px
    const wAll = widthOf(all, size), wa = widthOf(a, size), wh = widthOf(hstr, size);
    const bw = wAll + 2 * (pad + bd), bh = size + below + 2 * bd;
    const bx = cx - bw / 2, by = top + WHEEL.plateTop, oy = by + bh / 2;
    ctx.save();
    ctx.globalAlpha = q.a * fade;
    for (const [d, al] of [[20, 0.12], [12, 0.2], [6, 0.3]]) {
      ctx.globalAlpha = q.a * fade * al;
      box(bx - d, by - d, bw + 2 * d, bh + 2 * d, GOLD, q.k, cx, oy);
    }
    ctx.globalAlpha = q.a * fade;
    rings(bx, by, bw, bh, [[0, GOLD], [-bd, INK]], q.k, cx, oy);
    const fs = Math.max(1, Math.round(size * L.s * q.k));
    const ty = Y(oy - (below / 2) * q.k);
    const out = [{ color: INK, at: ring(5 * L.s * q.k) }];
    text(a, X(cx + (-wAll / 2 + wa / 2) * q.k), ty, fs, ATK, out);
    text(hstr, X(cx + (wAll / 2 - wh / 2) * q.k), ty, fs, HP, out);
    ctx.restore();
  }

  const DRAW = { bigWin: drawBigWin, maxWin: drawMaxWin, result: drawResult, wheel: drawWheel };

  return {
    /** Draws the screen beat `beat` shows at t and `speed` (or clears the canvas); returns overlayAt's answer. */
    render(state, beat, t, speed = 1) {
      const o = overlayAt(state, beat, t, speed);
      active = !!o;
      if (!o) {
        if (drawn && L) ctx.clearRect(0, 0, L.W, L.H);
        drawn = false;
        return null;
      }
      if (!L) resize();
      ctx.save();
      ctx.clearRect(0, 0, L.W, L.H);
      ctx.beginPath();
      ctx.rect(0, 0, L.W, L.H);
      ctx.clip();
      DRAW[o.screen](o);
      ctx.restore();
      drawn = true;
      return o;
    },
    resize,
    /** Whether a screen shows (as of the last render). */
    get active() { return active; },
  };
}
