// The canvas renderer: draws a SceneState, and the beat being played over it (render(state, beat, t)).
//
// SceneState = { world: 'normal'|'feature', reels: number[9] | null, featureReels: number[9] | null,
//   soldier: SoldierView | null, queue: SoldierView[], monster: { tier, hp, maxHp, pay, protected } | null,
//   kills: number, stage: number, streak: number, total, featureTier: 0|1|2|3, banner: string | null, paused: [] }
// kills and stage are the current world's; total is in pay units (10,000 to the bet). Any missing field takes its default
// (src/playback.js initialState), and anything that cannot be drawn (a symbol, soldier type or tier out of range)
// is left out rather than thrown on.
//
// Beats (src/player.js): `state` is the state before the beat's event is applied, `beat` the event, `t` 0..1. Each
// beat draws the change its event makes: reels spin and stop left to right, a soldier rises in its type's glow, a
// monster walks in, hits and counters lunge with a flash and a damage number, a kill fades with its reward, chests
// drop and open, the forest burns into hell, a fallen soldier collapses and the next steps forward, and the round
// ends on a total banner. prefers-reduced-motion turns off the screen shake and flashes only (beatFx).
//
// Everything is drawn at an integer pixel scale chosen from the canvas size, with smoothing off, on a backing store of
// CSS size × devicePixelRatio, so pixels stay crisp. Landscape: the reels on the left, the battle lane on the right.
// Portrait: the reels above the lane. The lane has 5 stone platforms: the soldier stands on the leftmost with the
// queue behind it, the monster on the rightmost, and the middle ones are walking room.
import { ASSETS } from './assets.js';
import { mult } from './format.js';
import { BIG_BOOST } from './playback.js';
import { SPRITES, drawSprite, hasSprite } from './sprites.js';
import { S } from './strings.js';

const REEL = 64; // art px: a 3×3 grid of 20 px cells inside a 2 px frame
const CELL = 20;
const FIGHTER = 24;
const PLATFORM_W = 32;
const PLATFORM_H = 8;
const QUEUE_MARGIN = 8; // art px left of the first platform, where the queue stands (at least)
const QUEUE_MARGIN_MAX = 28;
const QUEUE_SHOWN = 2;
const LANE_MIN = QUEUE_MARGIN + 4 * 30 + PLATFORM_W; // 160 art px: platforms 30 apart at the tightest
const GAP_MIN = 30;
const GAP_MAX = 46;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A deterministic 0..1 value for an integer, so the backgrounds look the same on every frame. */
function hash(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// The first row of each sprite with a visible pixel, so labels sit just above the art rather than the 24 px box.
const tops = new Map();
function spriteTop(name) {
  // in scene units: a res-2 sprite's art rows count half
  if (!tops.has(name)) tops.set(name, Math.floor(Math.max(0, SPRITES[name].rows.findIndex(r => /[^.]/.test(r))) / (SPRITES[name].res ?? 1)));
  return tops.get(name);
}

/**
 * Where everything goes, in device pixels, for a canvas of W×H device pixels. `lineRoom` (CSS px): in portrait, a
 * band kept free between the reels and the lane for the page's line of text.
 */
function computeLayout(W, H, dpr, lineRoom = 0) {
  const css = px => Math.round(px * dpr);
  const pad = css(8);
  const landscape = W > H * 1.2;
  const room = landscape ? 0 : css(lineRoom);
  const font = s => css(clamp(Math.round((4 * s) / dpr + 3), 11, 16));
  const hudH = s => Math.round(font(s) * 1.9);
  const labelsH = s => Math.round(font(s) * 3.2) + 4 * s;
  const laneH = s => hudH(s) + labelsH(s) + (FIGHTER + PLATFORM_H + 4) * s;

  let s = 1;
  for (let k = 12; k > 1; k--) {
    const fits = landscape
      ? (REEL + LANE_MIN) * k + 3 * pad <= W && REEL * k <= H - 2 * pad && laneH(k) <= H - pad
      : LANE_MIN * k <= W && REEL * k + laneH(k) + 3 * pad + room <= H;
    if (fits) { s = k; break; }
  }
  // The reels may be drawn larger than the lane when there is room (an integer scale of their own).
  let rs = s;
  for (let k = s + 3; k > s; k--) {
    const fits = landscape
      ? REEL * k + LANE_MIN * s + 3 * pad <= W && REEL * k <= H - 2 * pad
      : REEL * k <= W - 2 * pad && REEL * k + laneH(s) + 3 * pad + room <= H;
    if (fits) { rs = k; break; }
  }

  const L = { W, H, dpr, s, rs, landscape, pad, font: font(s), hudH: hudH(s) };
  if (landscape) {
    L.rx = pad;
    L.ry = Math.round((H - REEL * rs) / 2);
    L.laneX = L.rx + REEL * rs + pad;
    L.laneW = W - pad - L.laneX;
    L.laneTop = pad;
    const spare = H - pad - laneH(s);
    L.py = H - Math.round(clamp(spare * 0.45, pad, 40 * s)) - (PLATFORM_H + 2) * s; // platform tops
  } else {
    L.laneX = 0;
    L.laneW = W;
    const spare = H - REEL * rs - laneH(s) - 3 * pad - room;
    const below = Math.round(clamp(spare * 0.3, pad, 24 * s));
    L.py = H - below - (PLATFORM_H + 2) * s;
    L.laneTop = L.py + (PLATFORM_H + 2) * s - laneH(s);
    L.rx = Math.round((W - REEL * rs) / 2);
    L.ry = Math.max(pad, Math.round((L.laneTop - room - REEL * rs) / 2));
  }
  // The queue's room grows first (up to QUEUE_MARGIN_MAX), then the gaps between platforms.
  const laneArt = Math.floor(L.laneW / s);
  const margin = clamp(laneArt - 4 * GAP_MIN - PLATFORM_W - 2, QUEUE_MARGIN, QUEUE_MARGIN_MAX);
  L.gap = clamp(Math.floor((laneArt - margin - PLATFORM_W - 2) / 4), GAP_MIN, GAP_MAX);
  L.queueStep = Math.floor((margin + 4) / QUEUE_SHOWN);
  const groupW = (margin + 4 * L.gap + PLATFORM_W) * s;
  L.gx = L.laneX + Math.max(0, Math.round((L.laneW - groupW) / 2));
  L.platforms = [0, 1, 2, 3, 4].map(i => L.gx + (margin + i * L.gap) * s);
  L.groundY = L.py + 4 * s; // the ground line in the backdrop, a little below the platform tops
  return L;
}

// ---------- backdrops, painted once per size and world into an offscreen canvas ----------

const SKY = {
  normal: ['#090d1a', '#0e1626', '#131f30', '#182838', '#1e3240', '#253c46'],
  feature: ['#090204', '#120407', '#1e060a', '#2c080b', '#3e0d0b', '#561808'],
};

function paintBackdrop(world, L) {
  const c = document.createElement('canvas');
  c.width = L.W;
  c.height = L.H;
  const g = c.getContext('2d');
  const s = L.s;
  const gw = Math.ceil(L.W / s) + 1;
  const gh = Math.ceil(L.H / s) + 1;
  const ground = Math.floor(L.groundY / s);
  const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x * s, y * s, w * s, h * s); };

  // Sky in bands, dithered where one band meets the next.
  const sky = SKY[world];
  for (let y = 0; y < ground; y++) {
    const f = (y / ground) * sky.length;
    const band = Math.min(sky.length - 1, Math.floor(f));
    px(0, y, gw, 1, sky[band]);
    if (band < sky.length - 1 && f - band > 0.75) {
      for (let x = (y & 1); x < gw; x += 2) px(x, y, 1, 1, sky[band + 1]);
    }
  }

  if (world === 'normal') {
    // Stars and a moon.
    for (let i = 0; i < gw / 3; i++) {
      const x = Math.floor(hash(i * 7 + 1) * gw);
      const y = Math.floor(hash(i * 7 + 2) * ground * 0.55);
      px(x, y, 1, 1, hash(i * 7 + 3) > 0.7 ? '#c8d4f0' : '#5a6888');
    }
    const mx = Math.floor(gw * 0.82);
    const my = Math.floor(ground * 0.2) + 6;
    for (let dy = -6; dy <= 6; dy++) {
      const half = Math.floor(Math.sqrt(42 - dy * dy));
      px(mx - half, my + dy, half * 2 + 1, 1, '#d6dcc6');
    }
    px(mx - 2, my - 2, 2, 2, '#b8bea8');
    px(mx + 2, my + 1, 3, 2, '#b8bea8');
    px(mx - 3, my + 3, 1, 1, '#b8bea8');

    // Far pines, then mist, then nearer pines.
    pines(px, gw, ground - 3, 11, 14, 30, '#132028', 3);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `rgba(150, 180, 186, ${0.035 + 0.012 * i})`;
      g.fillRect(0, (ground - 14 + i) * s, gw * s, s);
    }
    pines(px, gw, ground + 1, 23, 26, 48, '#0a1216', 17);
    // The forest floor.
    px(0, ground, gw, gh - ground, '#121c0e');
    px(0, ground, gw, 1, '#2c4622');
    for (let x = 0; x < gw; x++) {
      const r = hash(x * 13 + 5);
      if (r > 0.55) px(x, ground - 1, 1, 1, '#2c4622');
      if (r > 0.85) px(x, ground - 2, 1, 1, '#24391c');
      for (let y = ground + 2; y < gh; y += 3) if (hash(x * 31 + y * 17) > 0.9) px(x, y, 1, 1, '#1c2814');
    }
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `rgba(170, 196, 200, ${0.07 - 0.012 * i})`;
      g.fillRect(0, (ground - 4 + i) * s, gw * s, s);
    }
  } else {
    // Jagged rock far away, lava glow along the horizon, nearer rock, a cracked floor with lava in the cracks.
    rocks(px, gw, ground - 2, 30, '#1a080a', '#2e0e0c', 41);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = `rgba(255, 96, 24, ${0.012 * i})`;
      g.fillRect(0, (ground - 12 + i) * s, gw * s, s);
    }
    rocks(px, gw, ground + 1, 16, '#0e0406', '#24090a', 97);
    px(0, ground, gw, gh - ground, '#170a0a');
    px(0, ground, gw, 1, '#3a1410');
    for (let x = 0; x < gw; x += 1) {
      for (let y = ground + 2; y < gh; y += 2) {
        const r = hash(x * 53 + y * 29);
        if (r > 0.985) { px(x, y, 3, 1, '#ff6a1a'); px(x + 1, y, 1, 1, '#ffc040'); }
        else if (r > 0.95) px(x, y, 1, 1, '#2a1010');
      }
    }
    g.fillStyle = 'rgba(255, 90, 20, .10)';
    g.fillRect(0, ground * s, gw * s, 2 * s);
  }
  return c;
}

/** A row of pine silhouettes standing on art row `base`. */
function pines(px, gw, base, step, minH, maxH, color, seed) {
  for (let i = -1, x = 0; x < gw + 10; i++) {
    const h = minH + Math.floor(hash(seed + i * 3) * (maxH - minH));
    const cx = x + Math.floor(hash(seed + i * 3 + 1) * 4);
    for (let r = 0; r < h; r++) {
      const half = Math.floor(r * 0.2 + (r % 7) * 0.45);
      px(cx - half, base - h + r, half * 2 + 1, 1, color);
    }
    px(cx - 1, base - 1, 3, 2, color);
    x += step + Math.floor(hash(seed + i * 3 + 2) * step * 0.6);
  }
}

/** Jagged rock along art row `base`, up to `maxH` tall, with a lit edge. */
function rocks(px, gw, base, maxH, color, edge, seed) {
  let h = maxH / 2;
  for (let x = 0; x < gw; x++) {
    const r = hash(seed + x);
    h = clamp(h + (r < 0.45 ? -2 : r < 0.9 ? 1 : 5), 3, maxH);
    if (hash(seed * 3 + x) > 0.97) h = maxH; // a spire
    px(x, base - Math.floor(h), 1, Math.floor(h), color);
    px(x, base - Math.floor(h), 1, 1, edge);
  }
}

// ---------- beats ----------

const clamp01 = v => clamp(v, 0, 1);
/** 0 until a, 1 from b, linear between: where t is inside the part [a, b] of a beat. */
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIn = k => k * k;
const easeOut = k => 1 - (1 - k) * (1 - k);
const easeInOut = k => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
const lerp = (a, b, k) => a + (b - a) * k;
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
/** list[i] for an integer i in range, else null: a bad index from a state or an event draws nothing. */
const pick = (list, i) => (Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : null);
const isObj = v => v != null && typeof v === 'object';

// Fractions of a beat.
const CONTACT = 0.3; // a hit or counter lands
const RETURN = [0.5, 0.85]; // the attacker walks back
const REEL_STOP = [0.5, 0.67, 0.84]; // the reel columns stop, left to right
const CHEST_OPEN = [0.28, 0.38];
const BURN = [0.05, 0.8]; // the forest burns into hell, bottom to top (the fire line is mid-screen at 0.5)
const GLOW = ['#f0dca0', '#86b8ff', '#5cf2ff']; // summon glow by soldier type
const CHEST_GLOW = { heal: '#6cf07a', gold: '#ffd04a', feature: '#c47aff' };
const CHEST = 16;
const LID_ROWS = 9; // chest rows 0..8 are the lid

/**
 * Screen shake (art px of amplitude) and white flashes (0..1) for a beat at progress t. `reduced` (the player's
 * prefers-reduced-motion) turns them all off; the beat keeps its timing and its other motion.
 */
export function beatFx(beat, t, reduced) {
  const fx = { shake: 0, flashSoldier: 0, flashMonster: 0 };
  if (reduced || !isObj(beat)) return fx;
  const k = num(t);
  const struck = k >= CONTACT ? 1 - span(k, CONTACT, CONTACT + 0.18) : 0;
  switch (beat.e) {
    case 'hit':
      fx.flashMonster = struck;
      if (beat.crit && k >= CONTACT && k < CONTACT + 0.3) fx.shake = 2;
      break;
    case 'counter':
      fx.flashSoldier = struck;
      break;
    case 'fall':
      fx.flashSoldier = k < 0.25 ? 0.8 * (1 - k / 0.25) : 0;
      break;
    case 'enterFeature':
      if (k >= 0.1 && k < BURN[1] - 0.1) fx.shake = 1;
      break;
  }
  return fx;
}

/** Any value as a SceneState with every field present and of the right kind. */
function normalize(raw) {
  const s = isObj(raw) ? raw : {};
  const arr = v => (Array.isArray(v) ? v : []);
  return {
    world: s.world === 'feature' ? 'feature' : 'normal',
    reels: Array.isArray(s.reels) ? s.reels : null,
    featureReels: Array.isArray(s.featureReels) ? s.featureReels : null,
    soldier: isObj(s.soldier) ? s.soldier : null,
    queue: arr(s.queue).filter(isObj),
    monster: isObj(s.monster) ? s.monster : null,
    kills: num(s.kills),
    stage: num(s.stage, 1),
    streak: num(s.streak),
    total: num(s.total),
    featureTier: num(s.featureTier),
    banner: typeof s.banner === 'string' ? s.banner : null,
    paused: arr(s.paused).filter(isObj),
  };
}

// ---------- the scene ----------

/**
 * `reducedMotion`: true or false, or left out to follow prefers-reduced-motion. `now`: a clock for the ambient
 * embers only; every beat is drawn from (state, beat, t) alone, so the same arguments draw the same frame.
 */
export function createScene(canvas, { reducedMotion, now = () => globalThis.performance?.now() ?? 0, lineRoom = 0 } = {}) {
  const ctx = canvas.getContext('2d');
  let L = null;
  const backdrops = new Map();
  const motionQuery = reducedMotion === undefined ? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => (reducedMotion === undefined ? !!motionQuery?.matches : !!reducedMotion);

  function resize() {
    const dpr = globalThis.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    const W = Math.max(1, Math.round(r.width * dpr));
    const H = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    ctx.imageSmoothingEnabled = false; // resizing the backing store resets it
    L = computeLayout(W, H, dpr, lineRoom);
    backdrops.clear();
  }

  function backdrop(world) {
    if (!backdrops.has(world)) backdrops.set(world, paintBackdrop(world, L));
    return backdrops.get(world);
  }

  /** Runs draw() at `alpha` (multiplied into the current alpha). */
  function faded(alpha, draw) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, alpha);
    draw();
    ctx.restore();
  }
  const snap = v => Math.round(v / L.s) * L.s; // whole art pixels

  // ----- text: integer device pixels, a dark outline under light letters -----
  function text(str, x, y, { size = L.font, color = '#efe6d2', align = 'left', weight = 800, stroke = 'rgba(6, 4, 10, .9)' } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, Math.round(size / 4));
    ctx.strokeStyle = stroke;
    ctx.strokeText(str, Math.round(x), Math.round(y));
    ctx.fillStyle = color;
    ctx.fillText(str, Math.round(x), Math.round(y));
  }
  const textWidth = (str, size = L.font, weight = 800) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return Math.ceil(ctx.measureText(str).width);
  };
  function pill(x, y, w, h, color = 'rgba(8, 6, 12, .72)') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h), Math.round(h / 2.5));
    ctx.fill();
  }
  /** A number or word floating up from (x, y) over part [a, 1] of the beat, fading at the end. */
  function popup(str, x, y, t, a, { size = Math.round(L.font * 1.3), color = '#ffffff', rise = 14, weight = 900, stroke } = {}) {
    if (t < a) return;
    const k = span(t, a, 1);
    const half = textWidth(str, size, weight) / 2 + L.pad;
    const cx = clamp(x, half, Math.max(half, L.W - half)); // kept inside the canvas
    const floor = L.laneTop + L.hudH + Math.round(size * 0.6); // never over the HUD row
    faded(span(t, a, a + 0.06) * (1 - span(t, 0.8, 1)), () => {
      text(str, cx, Math.max(floor, y - snap(easeOut(k) * rise * L.s)), { size, color, align: 'center', weight, stroke });
    });
  }

  /** One label line centred on cx with its top at y: an icon and a number. Returns the line height. */
  function labelLine(cx, y, icon, str, color) {
    const size = L.font;
    const lineH = Math.round(size * 1.35);
    const is = Math.max(1, Math.floor(size / 7));
    const iconW = 7 * is;
    const gap = Math.round(size * 0.3);
    const w = iconW + gap + textWidth(str, size);
    const x0 = Math.round(cx - w / 2);
    const padX = Math.round(size * 0.35);
    pill(x0 - padX, y, w + 2 * padX, lineH);
    drawSprite(ctx, icon, x0, y + Math.round((lineH - iconW) / 2), is);
    text(str, x0 + iconW + gap, y + lineH / 2 + 1, { size, color });
    return lineH;
  }

  // The first row of a sprite with a visible pixel, so labels sit just above the art rather than the 24 px box.
  const top = name => (hasSprite(name) ? spriteTop(name) : 0);
  const shownHp = hp => String(Math.max(0, Math.round(num(hp))));

  // ----- reels -----
  /** The 3×3 reels showing `cells`; with `spin` (0..1) the columns spin and stop left to right on `cells`. */
  function drawReels(cells, hell, spin = null) {
    const { rx, ry, rs } = L;
    const P = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(rx + x * rs, ry + y * rs, w * rs, h * rs); };
    P(0, 0, REEL, REEL, '#05040a');
    P(1, 1, REEL - 2, REEL - 2, hell ? '#5a2a2a' : '#4a4658');
    P(2, 2, REEL - 4, REEL - 4, hell ? '#2c1214' : '#26222e');
    for (const [x, y] of [[1, 1], [REEL - 3, 1], [1, REEL - 3], [REEL - 3, REEL - 3]]) P(x, y, 2, 2, hell ? '#c8642a' : '#8a8498');
    const shown = Array.isArray(cells) && cells.length === 9 ? cells.map(c => pick(ASSETS.symbols, c) && c) : null;
    const counts = [0, 0, 0, 0, 0, 0];
    if (shown) for (const c of shown) if (c !== null) counts[c]++;
    const settled = spin === null || spin >= REEL_STOP[2] + 0.04;
    for (let i = 0; i < 9; i++) {
      const cx = 2 + (i % 3) * CELL;
      const cy = 2 + Math.floor(i / 3) * CELL;
      const sym = shown ? shown[i] : null;
      const win = settled && sym !== null && counts[sym] >= 3;
      P(cx + 1, cy + 1, CELL - 2, CELL - 2, win ? '#ffd04a' : '#08070c');
      P(cx + 2, cy + 2, CELL - 4, CELL - 4, win ? '#3a2a12' : '#14111c');
      P(cx + 2, cy + 2, CELL - 4, 1, win ? '#5a4218' : '#1e1a28');
    }
    for (let col = 0; col < 3; col++) {
      const x = 2 + col * CELL;
      if (spin !== null && spin < REEL_STOP[col]) {
        // A strip of symbols running down the column, inside the column's window.
        const pos = spin * 18 + col * 0.37;
        const base = Math.floor(pos);
        const off = Math.round((pos - base) * CELL);
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx + x * rs, ry + 2 * rs, CELL * rs, (REEL - 4) * rs);
        ctx.clip();
        for (let r = -1; r < 3; r++) {
          const sym = Math.floor(hash((base - r) * 7 + col * 101) * ASSETS.symbols.length);
          drawSprite(ctx, ASSETS.symbols[sym], rx + (x + 2) * rs, ry + (2 + r * CELL + off + 2) * rs, rs, { alpha: 0.75 });
        }
        ctx.fillStyle = 'rgba(8, 6, 14, .28)';
        ctx.fillRect(rx + x * rs, ry + 2 * rs, CELL * rs, (REEL - 4) * rs);
        ctx.restore();
        continue;
      }
      // Stopped: the symbols land a little low and settle.
      const settle = spin === null ? 0 : Math.round((1 - span(spin, REEL_STOP[col], REEL_STOP[col] + 0.06)) * 3);
      for (let row = 0; row < 3; row++) {
        const sym = shown ? shown[row * 3 + col] : null;
        if (sym !== null) drawSprite(ctx, ASSETS.symbols[sym], rx + (x + 2) * rs, ry + (2 + row * CELL + 2 + settle) * rs, rs);
      }
    }
  }

  // ----- the lane -----
  /** Top-left device pixel of a fighter's 24×24 box standing on platform i. */
  const standAt = i => ({ x: L.platforms[i] + 4 * L.s, y: L.py + 2 * L.s - FIGHTER * L.s });
  /** Where queued soldier k stands (k may be fractional while the queue shuffles forward). */
  const queueAt = k => ({ x: Math.round(standAt(0).x - (k + 1) * L.queueStep * L.s), y: standAt(0).y });
  const soldierName = sol => (sol ? pick(ASSETS.soldiers, sol.type) : null);
  const monsterName = (m, world) => (m ? pick(world === 'feature' ? ASSETS.demons : ASSETS.beasts, m.tier - 1) : null);
  const walkBob = (t, moving) => (moving ? (Math.floor(t * 14) % 2) * L.s : 0);

  function drawSoldierLabels(soldier, name, at, hp = soldier.hp) {
    const s = L.s;
    const cx = at.x + (FIGHTER * s) / 2;
    const lineH = Math.round(L.font * 1.35);
    const gap = Math.max(2, Math.round(L.font * 0.15));
    let y = at.y + top(name) * s - 2 * s - 2 * lineH - gap;
    // Level pips: gold for each level, dark for the rest.
    const pip = Math.max(4, Math.round(L.font * 0.5));
    const pipsY = y - pip - gap;
    for (let k = 0; k < 3; k++) {
      const x = Math.round(cx + (k - 1) * (pip + gap) - pip / 2);
      ctx.fillStyle = '#06040a';
      ctx.fillRect(x - 1, pipsY - 1, pip + 2, pip + 2);
      ctx.fillStyle = k < num(soldier.level) ? '#ffd04a' : '#3a3444';
      ctx.fillRect(x, pipsY, pip, pip);
    }
    y += labelLine(cx, y, 'iconHeart', shownHp(hp), '#ffe2e2') + gap;
    labelLine(cx, y, 'iconSword', shownHp(soldier.atk), '#e2ecf6');
  }

  function drawMonsterLabels(monster, name, at, hp = monster.hp, barHp = hp) {
    const s = L.s;
    const cx = at.x + (FIGHTER * s) / 2;
    const lineH = Math.round(L.font * 1.35);
    const gap = Math.max(2, Math.round(L.font * 0.15));
    const barH = Math.max(3, Math.round(L.font * 0.3));
    let y = at.y + top(name) * s - 2 * s - 2 * lineH - barH - 3 * gap;
    y += labelLine(cx, y, 'iconHeart', shownHp(hp), '#ffe2e2') + gap;
    const barW = 20 * s;
    const bx = Math.round(cx - barW / 2);
    const max = Math.max(1, num(monster.maxHp, 1));
    ctx.fillStyle = '#06040a';
    ctx.fillRect(bx - 1, y - 1, barW + 2, barH + 2);
    ctx.fillStyle = '#3a1418';
    ctx.fillRect(bx, y, barW, barH);
    ctx.fillStyle = '#e8402a';
    ctx.fillRect(bx, y, Math.round((barW * clamp(num(barHp), 0, max)) / max), barH);
    y += barH + 2 * gap;
    labelLine(cx, y, 'iconCoin', mult(num(monster.pay)), '#ffe7a0');
  }

  /**
   * A soldier at `at` (+dx, dy). `rise` (0..1) brings it up out of the ground, `lying` draws it fallen on its back,
   * `labels` fades its labels (0 hides them).
   */
  function drawSoldier(sol, at, { dx = 0, dy = 0, alpha = 1, flash = 0, labels = 1, hp, rise = 1, lying = false } = {}) {
    const name = soldierName(sol);
    if (!name) return;
    const s = L.s;
    const pos = { x: at.x + dx, y: at.y + dy };
    faded(alpha, () => {
      if (lying) {
        // Turned a quarter back, so it lies on the platform with its head towards the queue.
        ctx.save();
        ctx.translate(pos.x, at.y + FIGHTER * s + 4 * s);
        ctx.rotate(-Math.PI / 2);
        drawSprite(ctx, name, 0, 0, s, { flash });
        ctx.restore();
        return;
      }
      if (rise < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, L.W, at.y + FIGHTER * s);
        ctx.clip();
        drawSprite(ctx, name, pos.x, pos.y + Math.round((1 - rise) * FIGHTER) * s, s, { flash });
        ctx.restore();
      } else {
        drawSprite(ctx, name, pos.x, pos.y, s, { flash });
      }
      // Labels stay over the platform while the fighter lunges.
      if (labels > 0) faded(labels, () => drawSoldierLabels(sol, name, at, hp ?? sol.hp));
    });
  }

  function drawMonster(m, world, at, { dx = 0, dy = 0, alpha = 1, flash = 0, labels = 1, hp, barHp } = {}) {
    const name = monsterName(m, world);
    if (!name) return;
    const pos = { x: at.x + dx, y: at.y + dy };
    faded(alpha, () => {
      drawSprite(ctx, name, pos.x, pos.y, L.s, { flip: true, flash });
      if (labels > 0) faded(labels, () => drawMonsterLabels(m, name, at, hp ?? m.hp, barHp ?? hp ?? m.hp));
    });
  }

  /** A column of light in `color` rising from a fighter's feet, with sparks; `k` (0..1) is its strength. */
  function glow(at, color, k, t) {
    if (k <= 0) return;
    const s = L.s;
    const feet = at.y + FIGHTER * s;
    const cx = at.x + (FIGHTER * s) / 2;
    ctx.save();
    ctx.fillStyle = color;
    for (const [w, h, a] of [[22, 30, 0.16], [14, 34, 0.18], [6, 38, 0.22]]) {
      ctx.globalAlpha = a * k;
      ctx.fillRect(Math.round(cx - (w * s) / 2), feet - h * s, w * s, h * s);
    }
    ctx.globalAlpha = 0.55 * k;
    ctx.fillRect(Math.round(cx - 13 * s), feet - s, 26 * s, 2 * s);
    ctx.globalAlpha = 0.9 * k;
    for (let i = 0; i < 7; i++) {
      const x = Math.round(cx + (hash(i * 3 + 1) - 0.5) * 22 * s);
      const y = feet - Math.round(((hash(i * 3 + 2) * 30 + t * 40) % 34) * s) - 2 * s;
      ctx.fillRect(x, y, s, s);
    }
    ctx.restore();
  }

  /** A chest dropping onto the monster's platform and opening, with a beam of its colour. */
  function drawChest(kind, t) {
    const name = ASSETS.chests[kind];
    const s = L.s;
    const x = L.platforms[4] + ((PLATFORM_W - CHEST) / 2) * s;
    const floor = L.py + 2 * s - CHEST * s;
    const drop = span(t, 0, 0.22);
    const y = floor - Math.round((1 - easeOut(drop)) * 26) * s - (drop >= 1 && t < 0.27 ? s : 0);
    const open = span(t, CHEST_OPEN[0], CHEST_OPEN[1]);
    const color = CHEST_GLOW[kind];
    faded(span(t, 0, 0.08) * (1 - span(t, 0.86, 1)), () => {
      if (open > 0) {
        // The beam, behind the lid.
        const k = open * (1 - span(t, 0.7, 1));
        ctx.save();
        ctx.fillStyle = color;
        for (const [w, a] of [[14, 0.18], [8, 0.24], [3, 0.35]]) {
          ctx.globalAlpha = a * k;
          ctx.fillRect(x + ((CHEST - w) / 2) * s, y - 40 * s, w * s, 44 * s + 6 * s);
        }
        ctx.globalAlpha = k;
        for (let i = 0; i < 6; i++) {
          const sx = x + Math.round(hash(i * 5 + 3) * CHEST) * s;
          const sy = y + 6 * s - Math.round(((hash(i * 5 + 4) * 20 + t * 60) % 36) * s);
          ctx.fillRect(sx, sy, s, s);
        }
        ctx.restore();
      }
      // Body, then the lid lifted by up to 4 px.
      const lift = Math.round(open * 4) * s;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y + LID_ROWS * s, CHEST * s, (CHEST - LID_ROWS) * s);
      ctx.clip();
      drawSprite(ctx, name, x, y, s);
      ctx.restore();
      if (lift > 0) {
        ctx.fillStyle = '#05040a';
        ctx.fillRect(x + s, y + (LID_ROWS - 1) * s - lift + s, (CHEST - 2) * s, lift);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.8;
        ctx.fillRect(x + 2 * s, y + LID_ROWS * s - lift, (CHEST - 4) * s, Math.min(lift, s));
        ctx.globalAlpha = 1;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y - lift, CHEST * s, LID_ROWS * s);
      ctx.clip();
      drawSprite(ctx, name, x, y - lift, s);
      ctx.restore();
    });
    return { cx: x + (CHEST * s) / 2, y };
  }

  function drawQueue(queue, { slots, alphas } = {}) {
    for (let k = queue.length - 1; k >= 0; k--) {
      const slot = slots ? slots[k] : k;
      if (slot === null || slot > QUEUE_SHOWN - 1 + 0.999) continue;
      const a = 0.7 * clamp01(QUEUE_SHOWN - slot) * (alphas ? alphas[k] : 1);
      drawSoldier(queue[k], queueAt(slot), { alpha: a, labels: 0 });
    }
  }
  function drawQueueCount(n) {
    if (n > QUEUE_SHOWN) {
      text(`+${n - QUEUE_SHOWN}`, queueAt(0).x, L.py + (PLATFORM_H + 4) * L.s, { size: L.font, align: 'center' });
    }
  }

  /** The lane: platforms, the queue, the soldier, the monster, and whatever the beat adds. Returns the HUD total. */
  function drawLane(st, b, t, fx) {
    const s = L.s;
    const e = b ? b.e : null;
    for (const x of L.platforms) drawSprite(ctx, ASSETS.platform, x, L.py, s);
    const first = standAt(0);
    const last = standAt(4);
    const reach = last.x - first.x - 14 * s; // a lunge stops just short of the other fighter
    const lunge = k => (k < CONTACT ? easeIn(k / CONTACT) : 1 - easeInOut(span(k, RETURN[0], RETURN[1])));
    let total = st.total;
    // On the way into Feature Spin the normal world fades; on the way out the Feature Spin world does.
    const worldFade = e === 'enterFeature' ? 1 - span(t, 0.15, 0.45) : e === 'exitFeature' ? 1 - span(t, 0.15, 0.45) : 1;

    // ----- the queue -----
    if (e === 'takeover') {
      const k = st.queue.findIndex(q => q.id === b.soldier);
      const m = easeInOut(span(t, 0, 0.8));
      if (k >= 0) {
        const slots = st.queue.map((_, j) => (j === k ? null : j > k ? j - m : j));
        drawQueue(st.queue, { slots });
        drawQueueCount(st.queue.length - 1);
        const from = queueAt(Math.min(k, QUEUE_SHOWN));
        const x = snap(lerp(from.x, first.x, m));
        drawSoldier(st.queue[k], first, { dx: x - first.x, dy: -walkBob(t, m > 0 && m < 1), alpha: lerp(0.7, 1, m), labels: span(t, 0.8, 1) });
      } else {
        drawQueue(st.queue);
        drawQueueCount(st.queue.length);
      }
    } else {
      faded(worldFade, () => {
        drawQueue(st.queue);
        drawQueueCount(st.queue.length + (e === 'summon' && b.queued ? 1 : 0));
      });
    }

    // ----- the soldier -----
    const sol = st.soldier;
    if (e === 'summon' && isObj(b.soldier)) {
      const rise = easeOut(span(t, 0.05, 0.6));
      const color = pick(GLOW, b.soldier.type) ?? GLOW[0];
      const glowK = Math.sin(Math.PI * span(t, 0, 0.95));
      const hellSummon = (b.world ?? st.world) === 'feature'; // Feature Spin soldiers rise from hellfire
      if (b.queued) {
        const slot = st.queue.length;
        if (slot < QUEUE_SHOWN) {
          const at = queueAt(slot);
          if (hellSummon) hellfire(at, t);
          glow(at, color, glowK * 0.8, t);
          drawSoldier(b.soldier, at, { alpha: 0.7, labels: 0, rise });
          multPopups(b.soldier, at.x + (FIGHTER * s) / 2, at.y + top(soldierName(b.soldier)) * s - Math.round(L.font * 0.9), t, color);
        }
        if (sol) drawSoldier(sol, first);
      } else {
        if (hellSummon) hellfire(first, t);
        glow(first, color, glowK, t);
        drawSoldier(b.soldier, first, { rise, labels: span(t, 0.6, 0.75) });
        multPopups(b.soldier, first.x + FIGHTER * s + 4 * s, first.y + 10 * s, t, color, 'left');
      }
    } else if (sol) {
      const o = { flash: fx.flashSoldier };
      if (e === 'hit') o.dx = snap(reach * lunge(t));
      if (e === 'counter') {
        o.hp = t < CONTACT ? sol.hp : b.soldierHp;
        if (t >= CONTACT && t < CONTACT + 0.15) o.dx = -s; // knocked back a pixel
      }
      if (e === 'heal') {
        glow(first, CHEST_GLOW.heal, Math.sin(Math.PI * span(t, 0.35, 1)) * 0.9, t);
        o.hp = t < 0.45 ? sol.hp : b.soldierHp;
      }
      if (e === 'fall') {
        o.dx = -Math.round(span(t, 0, 0.2) * 3) * s;
        o.labels = 1 - span(t, 0, 0.3);
        o.lying = t >= 0.3;
        o.alpha = 1 - span(t, 0.55, 1);
      }
      if (e === 'enterFeature' || e === 'exitFeature') { o.alpha = worldFade; o.labels = worldFade; }
      drawSoldier(sol, first, o);
    }

    // On the way out of Feature Spin the paused normal soldier comes back.
    if (e === 'exitFeature' && st.paused.length) {
      const back = st.paused[st.paused.length - 1];
      if (isObj(back.soldier)) {
        const k = span(t, 0.4, 0.7);
        glow(first, pick(GLOW, back.soldier.type) ?? GLOW[0], Math.sin(Math.PI * span(t, 0.35, 1)) * 0.7, t);
        drawSoldier(back.soldier, first, { rise: easeOut(k), alpha: k > 0 ? 1 : 0, labels: span(t, 0.7, 0.85) });
      }
    }

    // ----- the monster -----
    const mon = st.monster;
    if (e === 'monster') {
      const m = { tier: b.tier, hp: b.hp, maxHp: b.hp, pay: b.pay };
      const k = easeOut(span(t, 0, 0.85));
      const from = L.laneX + L.laneW;
      drawMonster(m, b.world ?? st.world, last, { dx: snap(lerp(from - last.x, 0, k)), dy: -walkBob(t, k < 1), labels: span(t, 0.65, 0.85) });
    } else if (mon) {
      const o = { flash: fx.flashMonster };
      if (e === 'hit') {
        o.hp = t < CONTACT ? mon.hp : b.monsterHp;
        o.barHp = lerp(num(mon.hp), num(b.monsterHp), span(t, CONTACT, CONTACT + 0.2));
        if (t >= CONTACT && t < CONTACT + 0.15) o.dx = s;
      }
      if (e === 'counter') o.dx = -snap(reach * lunge(t));
      if (e === 'kill') { o.alpha = 1 - span(t, 0.1, 0.8); o.labels = 1 - span(t, 0, 0.25); }
      if (e === 'exitFeature') {
        // Feature Spin is over: the monster turns away and walks off to the right.
        o.dx = snap(easeIn(span(t, 0, 0.5)) * (L.W - last.x));
        o.alpha = 1 - span(t, 0.2, 0.5);
        o.labels = 1 - span(t, 0, 0.15);
      }
      drawMonster(mon, st.world, last, o);
    }

    // ----- what the beat adds on top -----
    const overMonster = { x: last.x + (FIGHTER * s) / 2, y: last.y + 6 * s };
    // Damage and heal numbers float up beside the fighter's body, clear of its labels: the monster's on its left,
    // the soldier's on its right (the walking room between them).
    const body = (name, at) => at.y + Math.round((top(name) + FIGHTER) / 2) * s;
    const besideSoldier = { x: first.x + FIGHTER * s + 4 * s, y: sol ? body(soldierName(sol), first) : first.y + 12 * s };
    // Hit and counter numbers rise from just above the target's labels.
    const lineH = Math.round(L.font * 1.35);
    const aboveMonster = { x: last.x + (FIGHTER * s) / 2, y: last.y + top(monsterName(mon, st.world)) * s - 2 * s - 3 * lineH - Math.round(L.font * 0.9) };
    const aboveSoldier = { x: first.x + (FIGHTER * s) / 2, y: first.y + top(soldierName(sol)) * s - 2 * s - 3 * lineH - Math.round(L.font * 0.6) };
    switch (e) {
      case 'hit': {
        const dmg = shownHp(b.dmg);
        const { x, y } = aboveMonster;
        if (b.crit) {
          // CRIT sits on top of the number, both kept below the HUD.
          const size = Math.round(L.font * 2.1);
          const yy = Math.max(y, L.laneTop + L.hudH + Math.round(L.font * 1.2) + Math.round(size * 0.6) + snap(14 * s));
          popup(S.crit, x, yy - Math.round(L.font * 1.7), t, CONTACT, { size: Math.round(L.font * 1.2), color: '#ff8a2a' });
          popup(S.damage(dmg), x, yy, t, CONTACT, { size, color: '#ffd04a' });
        } else {
          popup(S.damage(dmg), x, y, t, CONTACT);
        }
        break;
      }
      case 'counter':
        popup(S.damage(shownHp(b.dmg)), aboveSoldier.x, aboveSoldier.y, t, CONTACT, { color: '#ff7a7a' });
        break;
      case 'kill':
        popup(S.reward(mult(num(b.pay))), overMonster.x, overMonster.y, t, 0.1, { size: Math.round(L.font * 1.5), color: '#ffd04a', rise: 18 });
        if (num(b.mult, 100) > 100) {
          popup(S.streakMult((num(b.mult) / 100).toFixed(2)), overMonster.x, overMonster.y - Math.round(L.font * 1.7), t, 0.15,
            { size: Math.round(L.font * 1.25), color: '#ff9a3a', rise: 18 });
        }
        total = Math.round(lerp(st.total, num(b.total, st.total), span(t, 0.2, 0.7)));
        break;
      case 'heal': {
        drawChest('heal', t);
        popup(S.healed(shownHp(b.amount)), besideSoldier.x, besideSoldier.y, t, 0.4, { size: Math.round(L.font * 1.5), color: '#7cff8a' });
        break;
      }
      case 'gold': {
        const c = drawChest('gold', t);
        popup(mult(num(b.mult) * 100), c.cx, c.y - 4 * s, t, CHEST_OPEN[1], { size: Math.round(L.font * 1.9), color: '#ffd04a', rise: 20 });
        popup(S.reward(mult(num(b.extra))), c.cx, c.y + Math.round(L.font * 0.6), t, 0.5, { color: '#ffe7a0', rise: 12 });
        total = Math.round(lerp(st.total, num(b.total, st.total), span(t, 0.45, 0.8)));
        break;
      }
      case 'featureChest': {
        const c = drawChest('feature', t);
        popup(st.world === 'feature' ? S.reinforcement : S.featureChest, c.cx, c.y - 4 * s, t, CHEST_OPEN[1],
          { size: Math.round(L.font * 1.4), color: '#e0a8ff', rise: 18 });
        break;
      }
    }
    return total;
  }

  /** A Feature Spin soldier's multipliers ("HP ×4", "ATK ×2"), when it has any, popping up during its summon. */
  function multPopups(sol, x, y, t, color, align = 'center') {
    const parts = [];
    // A boost of ×10 or more is purple-gold and 1.3× larger.
    const add = (str, m) => parts.push({ str, big: m >= BIG_BOOST });
    if (num(sol.hpMult, 100) > 100) add(S.hpMult(num(sol.hpMult) / 100), num(sol.hpMult));
    if (num(sol.atkMult, 100) > 100) add(S.atkMult(num(sol.atkMult) / 100), num(sol.atkMult));
    if (!parts.length || t < 0.5) return;
    const size = Math.round(L.font * 1.05);
    const sizeOf = p => (p.big ? Math.round(size * 1.3) : size);
    const w = Math.max(...parts.map(p => textWidth(p.str, sizeOf(p), 900)));
    // Kept inside the canvas.
    const cx = align === 'center' ? clamp(x, w / 2 + L.pad, Math.max(w / 2 + L.pad, L.W - w / 2 - L.pad)) : Math.min(x, L.W - w - L.pad);
    const line = Math.round(size * (parts.some(p => p.big) ? 1.6 : 1.25));
    faded(span(t, 0.5, 0.6), () => {
      parts.forEach((p, k) => text(p.str, cx, y + k * line - (align === 'center' ? (parts.length - 1) * line : 0),
        p.big ? { size: sizeOf(p), color: '#ffd04a', stroke: '#7a2cd0', align, weight: 900 } : { size, color, align, weight: 900 }));
    });
  }

  /** A burst of hellfire at a soldier's spot while it rises: a few flame columns that climb, flare and die down. */
  function hellfire(at, t) {
    const k = Math.sin(Math.PI * span(t, 0, 0.9));
    if (k <= 0) return;
    const s = L.s;
    const feet = at.y + FIGHTER * s;
    const cx = at.x + (FIGHTER * s) / 2;
    const reach = (14 + 20 * easeOut(span(t, 0, 0.6))) * s;
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const w = (3 + Math.floor(hash(i * 7 + 3) * 3)) * s;
      const h = Math.round(reach * (0.45 + 0.55 * hash(i * 7 + 4 + Math.floor(t * 8)))); // the tongues flicker
      ctx.globalAlpha = 0.85 * k;
      ctx.fillStyle = i % 3 === 0 ? '#ffc040' : i % 3 === 1 ? '#ff7a1a' : '#e0301a';
      ctx.fillRect(Math.round(cx + (i - 4) * 4 * s - w / 2), feet - h, w, h);
    }
    ctx.globalAlpha = 0.6 * k;
    ctx.fillStyle = '#ff5a1a';
    ctx.fillRect(Math.round(cx - 18 * s), feet - 2 * s, 36 * s, 3 * s);
    ctx.restore();
  }

  /** The end banner's celebration, only for a round that won back its cost: gold glints rising from the banner. */
  function celebrate(k) {
    const cy = Math.round(L.laneTop + (L.py - L.laneTop) * 0.45);
    ctx.save();
    ctx.fillStyle = '#ffe7a0';
    for (let i = 0; i < 14; i++) {
      const x = Math.round(L.laneX + hash(i * 3 + 31) * L.laneW);
      const rise = ((hash(i * 3 + 32) * 0.5 + k * 0.9) % 1) * L.font * 3;
      ctx.globalAlpha = 0.9 * (1 - rise / (L.font * 3));
      ctx.fillRect(x, Math.round(cy - L.font * 0.5 - rise), L.s, L.s * 2);
    }
    ctx.restore();
  }

  function drawHud(st, total) {
    const size = L.font;
    const h = Math.round(size * 1.5);
    const y = L.laneTop + Math.round((L.hudH - h) / 2);
    const left = Math.max(L.laneX + L.pad, L.gx);
    const right = Math.min(L.laneX + L.laneW - L.pad, L.platforms[4] + PLATFORM_W * L.s);
    const padX = Math.round(size * 0.5);
    // Stage, on the left.
    const stage = S.stage(st.stage);
    pill(left, y, textWidth(stage, size) + 2 * padX, h);
    text(stage, left + padX, y + h / 2 + 1, { size });
    // The current soldier's kill streak, under the stage label.
    if (st.streak >= 2) {
      const str = S.streak(st.streak);
      const y2 = y + h + Math.round(size * 0.25);
      pill(left, y2, textWidth(str, size) + 2 * padX, h);
      text(str, left + padX, y2 + h / 2 + 1, { size, color: '#ff9a3a' });
    }
    // The round's total so far, on the right.
    const big = Math.round(size * 1.25);
    const shown = mult(total);
    const tw = textWidth(shown, big, 900);
    pill(right - tw - 2 * padX, y - Math.round((big - size) / 2), tw + 2 * padX, h + (big - size));
    text(shown, right - padX, y + h / 2 + 1, { size: big, color: '#ffd04a', align: 'right', weight: 900 });
    // Feature Spin and its tier, in the middle.
    if (st.world === 'feature') {
      const label = S.feature;
      const pip = Math.max(3, Math.round(size * 0.42));
      const w = textWidth(label, size) + padX + 3 * (pip + 3);
      const cx = Math.round((left + right) / 2);
      const x0 = cx - Math.round(w / 2);
      pill(x0 - padX, y, w + 2 * padX, h, 'rgba(40, 10, 60, .8)');
      text(label, x0, y + h / 2 + 1, { size, color: '#f0c0ff' });
      for (let k = 0; k < 3; k++) {
        const px = x0 + textWidth(label, size) + padX + k * (pip + 3);
        ctx.fillStyle = k < st.featureTier ? '#e070ff' : '#3a2448';
        ctx.fillRect(px, Math.round(y + (h - pip) / 2), pip, pip);
      }
    }
  }

  function drawBanner(str, { color = '#ffe7a0', edge = 'rgba(255, 208, 74, .5)', scale = 1.6 } = {}) {
    const size = Math.round(L.font * scale);
    const h = Math.round(size * 2);
    const cy = Math.round(L.laneTop + (L.py - L.laneTop) * 0.45);
    const line = Math.max(1, Math.round(L.dpr));
    ctx.fillStyle = 'rgba(6, 4, 10, .78)';
    ctx.fillRect(L.laneX, cy - h / 2, L.laneW, h);
    ctx.fillStyle = edge;
    ctx.fillRect(L.laneX, cy - h / 2, L.laneW, line);
    ctx.fillRect(L.laneX, cy + h / 2 - line, L.laneW, line);
    text(str, L.laneX + L.laneW / 2, cy + 1, { size, align: 'center', weight: 900, color });
  }

  /** The forest burning into hell from the bottom up: hell below the fire line, flames along it. */
  function drawBurn(t, steady) {
    const s = L.s;
    const flame = 12 * s;
    const k = span(t, BURN[0], BURN[1]);
    const line = Math.round(lerp(L.H + flame, -flame, k) / s) * s;
    ctx.drawImage(backdrop('normal'), 0, 0);
    if (line < L.H) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, line, L.W, L.H - line);
      ctx.clip();
      ctx.drawImage(backdrop('feature'), 0, 0);
      ctx.restore();
    }
    if (k > 0 && k < 1) {
      // Tongues of fire, re-drawn a few times a beat (held still under reduced motion), and a glow above them.
      const seed = steady ? 0 : Math.floor(t * 30);
      ctx.fillStyle = 'rgba(255, 110, 30, .18)';
      ctx.fillRect(0, line - 3 * flame, L.W, 3 * flame);
      for (let x = 0; x < L.W; x += 2 * s) {
        const h = Math.round((3 + hash(x / s + seed * 977) * 9) * s);
        ctx.fillStyle = '#d8401a';
        ctx.fillRect(x, line - h, 2 * s, h + s);
        ctx.fillStyle = '#ff9a2a';
        ctx.fillRect(x, line - Math.round(h * 0.6), 2 * s, Math.round(h * 0.6) + s);
        ctx.fillStyle = '#ffe070';
        ctx.fillRect(x, line - Math.round(h * 0.25), s, Math.round(h * 0.25) + s);
      }
    }
  }

  function drawEmbers() {
    const s = L.s;
    const n = Math.floor((L.W * L.H) / (s * s * 260));
    const ground = L.groundY / s;
    const clock = now() / 1000;
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i * 5 + 11) * L.W / s);
      const rate = 3 + hash(i * 5 + 15) * 6; // art px a second, rising
      const y = Math.floor((((hash(i * 5 + 12) * ground - clock * rate) % ground) + ground) % ground);
      ctx.fillStyle = hash(i * 5 + 13) > 0.6 ? '#ffc040' : '#ff5a1a';
      ctx.globalAlpha = 0.35 + 0.65 * hash(i * 5 + 14);
      ctx.fillRect(x * s, y * s, s, s);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Draws `state` with `beat` (a RoundEvent) animated at progress `t` (0..1). `state` is the state before the beat's
   * event is applied; the beat draws the change it makes. With no beat the state is drawn still. Never throws on a
   * state or beat that is missing fields or holds an index out of range: what cannot be drawn is left out.
   */
  function render(state, beat = null, t = 0) {
    if (!L) resize();
    const st = normalize(state);
    const b = isObj(beat) && typeof beat.e === 'string' ? beat : null;
    const k = Number.isFinite(t) ? clamp01(t) : 0;
    const e = b ? b.e : null;
    const fx = beatFx(b, k, reduced());
    const back = e === 'exitFeature' && st.paused.length > 0; // returning to the paused forest

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (fx.shake > 0) {
      // Whole device pixels, a new direction every few frames; the backdrop is overdrawn so no edge shows.
      const amp = fx.shake * L.s;
      const step = Math.floor(k * 40);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, L.W, L.H);
      ctx.translate(Math.round((hash(step * 2 + 1) * 2 - 1) * amp), Math.round((hash(step * 2 + 2) * 2 - 1) * amp));
    }
    // The backdrop, and the reels.
    let hell = st.world === 'feature';
    if (e === 'enterFeature') {
      drawBurn(k, reduced());
      hell = k >= 0.45;
      if (k >= BURN[1]) drawEmbers();
    } else if (back) {
      ctx.drawImage(backdrop('feature'), 0, 0);
      faded(span(k, 0.05, 0.45), () => ctx.drawImage(backdrop('normal'), 0, 0));
      hell = k < 0.4;
    } else {
      ctx.drawImage(backdrop(st.world), 0, 0);
      if (hell) drawEmbers();
    }
    const cells = e === 'reels' ? b.cells : hell && !back ? st.featureReels ?? st.reels : st.reels;
    drawReels(cells, hell, e === 'reels' ? k : null);

    const total = drawLane(st, b, k, fx);
    const hud = back && k >= 0.4
      ? { ...st, world: 'normal', featureTier: 0, stage: num(st.paused[st.paused.length - 1].stage, 1) }
      : st;
    // A kill beat already counts its own kill; the soldier must still be there to carry the streak.
    const streak = e === 'kill' ? num(b.streak, st.streak) : back && k >= 0.4 ? num(st.paused[st.paused.length - 1].streak) : st.soldier || e === 'summon' ? st.streak : 0;
    drawHud({ ...hud, streak: e === 'summon' && !b.queued ? 0 : streak }, total);

    if (e === 'enterFeature' && k >= 0.62) {
      const tier = pick([1, 2, 3], num(b.tier) - 1);
      faded(span(k, 0.62, 0.72), () => drawBanner(tier ? S.tierBanner(tier) : S.feature,
        { color: '#f0c8ff', edge: 'rgba(200, 110, 255, .6)' }));
    }
    if (e === 'end' && (b.capped || num(b.total, st.total) > 0)) { // a round that won nothing shows no end banner
      const sum = num(b.total, st.total);
      const str = b.capped ? S.maxWin(mult(sum)) : S.totalBanner(mult(sum));
      // Below its cost the round gets the total, but no celebration (and a quieter colour).
      const won = sum > 0 && sum >= num(b.spent, 0);
      faded(span(k, 0, 0.2), () => drawBanner(str, won ? { scale: 1.8 } : { scale: 1.8, color: '#b8b0a0', edge: 'rgba(160, 150, 140, .4)' }));
      if (won && !reduced()) celebrate(k);
    }
    if (st.banner) drawBanner(st.banner);
    ctx.restore();
  }

  /** Where the reels and the lane are, in CSS px, so the page can put a line of text over free sky or ground; null before resize(). */
  function layout() {
    if (!L) return null;
    const c = v => v / L.dpr;
    const reel = c(REEL * L.rs);
    return {
      landscape: L.landscape, width: c(L.W), height: c(L.H),
      reels: { x: c(L.rx), y: c(L.ry), w: reel, h: reel },
      lane: { x: c(L.laneX), w: c(L.laneW), top: c(L.laneTop), ground: c(L.py + (PLATFORM_H + 2) * L.s) },
    };
  }

  return { render, resize, layout };
}
