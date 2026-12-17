// The full-screen overlay (decision 18): a canvas over the whole game for the screens that take the whole page, drawn
// as render(state, beat, t, speed), pure like the scene: everything comes from those arguments, seeded with rand
// (src/fx.js) from the beat, never Math.random or a clock. `speed` is the speed the beat started at (src/player.js):
// a screen's beat ms are t · beatMs(beat, speed).
//
// The screens: the big win on a round's end beat (annotate's `end.big`). Later parts add theirs to SCREENS.
//
// Layout: a design box, 1920×1080 in landscape and 1080×1920 in portrait, fitted (contain) to the canvas and centred;
// the dark veil covers the whole canvas. Everything is clipped to the canvas and every rect is cut to it.
// Reduced motion (prefers-reduced-motion, or `reducedMotion`) turns off the shake and the full-screen flashes; the
// pops, the count, the rays and the rain still play.
import { PAY_UNIT } from '../server/legion-rules.ts';
import { mult } from './format.js';
import { hash, rand } from './fx.js';
import { beatMs, BIG_TIERS, bigWinPlan, bigWinTier, bigWinUps, bigWinValue } from './playback.js';

const FONT = 'Jersey, Impact, sans-serif';
const INK = '#07040a';
const PALE = '#fff3b0';
const GOLD = '#ffd04a';
const PANEL = '#1a0f2a';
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

// ---------- which screen a beat shows ----------

/** The screens: `on(beat)` whether the beat has one, `at(beat, ms, speed, state)` its fields at beat ms `ms`. */
const SCREENS = {
  bigWin: {
    on: (b) => b?.e === 'end' && b.big != null && Number.isFinite(b.big.to),
    at(b, ms, speed) {
      const { from, to } = b.big;
      const plan = bigWinPlan(from, to, speed);
      const value = bigWinValue(from, to, ms, plan);
      return { value, tier: Math.max(bigWinTier(value), bigWinTier(from)), big: b.big, plan, ups: bigWinUps(b.big, plan) };
    },
  },
};

/**
 * The screen beat `beat` shows at progress t (0..1) and `speed`, or null: { screen, ms (beat ms into it), ... }.
 * Null once the beat is over (t = 1): a round that ended (or was skipped) leaves no screen up.
 * - bigWin: { value (the count's multiplier), tier (−1 below 10×, else 0..3), big { from, to }, plan, ups }
 */
export function overlayAt(state, beat, t, speed = 1) {
  const name = Object.keys(SCREENS).find((k) => SCREENS[k].on(beat));
  if (!name) return null;
  const len = beatMs(beat, speed);
  const ms = clamp(Number(t) || 0, 0, 1) * len;
  if (!(ms < len)) return null;
  return { screen: name, ms, ...SCREENS[name].at(beat, ms, speed, state) };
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
  /** `str` centred at (x, y) device px in `fillStyle`, with copies at the `offsets` (device px) in their colours first. */
  function text(str, x, y, size, fillStyle, layers = []) {
    ctx.font = `${size}px ${FONT}`;
    ctx.textAlign = 'center';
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
    if (kind === 'gem') {
      fill(cx - w / 4, cy - h / 2, w / 2, h, '#10061a');
      fill(cx - w / 2, cy - h / 4, w, h / 2, '#10061a');
      fill(cx - w / 4 + p / 2, cy - h / 2 + p, w / 2 - p, h - 2 * p, '#b46aff');
      fill(cx - w / 2 + p, cy - h / 4 + p / 2, w - 2 * p, h / 2 - p, '#b46aff');
      fill(cx - w / 4 + p / 2, cy - h / 4, p, p, '#ffffff');
      return;
    }
    fill(cx - w / 2, cy - h / 2 + p, w, h - 2 * p, '#3a1c00');
    fill(cx - w / 2 + p, cy - h / 2, w - 2 * p, h, '#3a1c00');
    fill(cx - w / 2 + p, cy - h / 2 + p, w - 2 * p, h - 2 * p, GOLD);
    fill(cx + w / 2 - 2 * p, cy - h / 2 + 2 * p, p, h - 4 * p, '#d8861a');
    fill(cx - w / 2 + 2 * p, cy - h / 2 + 2 * p, p, h / 3, '#fff6c8');
  }
  const kindOf = (look, r) => (look.gem && r < 1 / 3 ? 'gem' : 'coin');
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
   * each row's runs of one ray drawn as one rect, at the rays' alpha.
   */
  function pixelRays(cx, cy, turn, colors) {
    const B = Math.max(2, Math.round(12 * L.s));
    const n = BIG.rays;
    const slot = (Math.PI * 2) / n;
    ctx.save();
    ctx.globalAlpha = BIG.rayAlpha;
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
  /** Scale and alpha of a CSS `pop` (0 → 1.18 at 60 % → 1) `ms` into it, over `len` ms. */
  function pop(ms, len) {
    if (!(ms < len)) return { k: 1, a: 1 };
    const u = ms / len;
    if (u < 0.6) { const e = easeOut(u / 0.6); return { k: 0.2 + 0.98 * e, a: e }; }
    return { k: 1.18 - 0.18 * easeOut((u - 0.6) / 0.4), a: 1 };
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
    ctx.save();
    ctx.globalAlpha = clamp(ms / BIG.veil, 0, 1);
    const veil = ctx.createRadialGradient(L.W / 2, L.H / 2, 0, L.W / 2, L.H / 2, Math.hypot(L.W, L.H) / 2);
    veil.addColorStop(0, 'rgba(0, 0, 0, .55)');
    veil.addColorStop(0.7, 'rgba(0, 0, 0, .85)');
    veil.addColorStop(1, 'rgba(0, 0, 0, .85)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.restore();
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

  const DRAW = { bigWin: drawBigWin };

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
