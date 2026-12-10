// The canvas renderer: draws a SceneState (and, from Task 4, the progress of the beat being animated).
//
// SceneState = { world: 'normal'|'feature', reels: number[9] | null, soldier: SoldierView | null, queue: SoldierView[],
//   monster: { tier, hp, maxHp, pay, protected } | null, kills: number, stage: number, total, featureTier: 0|1|2|3,
//   banner: string | null }
// kills and stage are the current world's; total is in hundredths of the bet.
//
// Everything is drawn at an integer pixel scale chosen from the canvas size, with smoothing off, on a backing store of
// CSS size × devicePixelRatio, so pixels stay crisp. Landscape: the reels on the left, the battle lane on the right.
// Portrait: the reels above the lane. The lane has 5 stone platforms: the soldier stands on the leftmost with the
// queue behind it, the monster on the rightmost, and the middle ones are walking room.
import { ASSETS } from './assets.js';
import { mult } from './format.js';
import { SPRITES, drawSprite } from './sprites.js';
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
  if (!tops.has(name)) tops.set(name, Math.max(0, SPRITES[name].rows.findIndex(r => /[^.]/.test(r))));
  return tops.get(name);
}

/** Where everything goes, in device pixels, for a canvas of W×H device pixels. */
function computeLayout(W, H, dpr) {
  const css = px => Math.round(px * dpr);
  const pad = css(8);
  const landscape = W > H * 1.2;
  const font = s => css(clamp(Math.round((4 * s) / dpr + 3), 11, 16));
  const hudH = s => Math.round(font(s) * 1.9);
  const labelsH = s => Math.round(font(s) * 3.2) + 4 * s;
  const laneH = s => hudH(s) + labelsH(s) + (FIGHTER + PLATFORM_H + 4) * s;

  let s = 1;
  for (let k = 12; k > 1; k--) {
    const fits = landscape
      ? (REEL + LANE_MIN) * k + 3 * pad <= W && REEL * k <= H - 2 * pad && laneH(k) <= H - pad
      : LANE_MIN * k <= W && REEL * k + laneH(k) + 3 * pad <= H;
    if (fits) { s = k; break; }
  }
  // The reels may be drawn larger than the lane when there is room (an integer scale of their own).
  let rs = s;
  for (let k = s + 3; k > s; k--) {
    const fits = landscape
      ? REEL * k + LANE_MIN * s + 3 * pad <= W && REEL * k <= H - 2 * pad
      : REEL * k <= W - 2 * pad && REEL * k + laneH(s) + 3 * pad <= H;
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
    const spare = H - REEL * rs - laneH(s) - 3 * pad;
    const below = Math.round(clamp(spare * 0.3, pad, 24 * s));
    L.py = H - below - (PLATFORM_H + 2) * s;
    L.laneTop = L.py + (PLATFORM_H + 2) * s - laneH(s);
    L.rx = Math.round((W - REEL * rs) / 2);
    L.ry = Math.max(pad, Math.round((L.laneTop - REEL * rs) / 2));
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

// ---------- the scene ----------

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');
  let L = null;
  const backdrops = new Map();

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    const W = Math.max(1, Math.round(r.width * dpr));
    const H = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    ctx.imageSmoothingEnabled = false; // resizing the backing store resets it
    L = computeLayout(W, H, dpr);
    backdrops.clear();
  }

  function backdrop(world) {
    if (!backdrops.has(world)) backdrops.set(world, paintBackdrop(world, L));
    return backdrops.get(world);
  }

  // ----- text: integer device pixels, a dark outline under light letters -----
  function text(str, x, y, { size = L.font, color = '#efe6d2', align = 'left', weight = 800 } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, Math.round(size / 4));
    ctx.strokeStyle = 'rgba(6, 4, 10, .9)';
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

  // ----- reels -----
  function drawReels(state) {
    const { rx, ry, rs } = L;
    const P = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(rx + x * rs, ry + y * rs, w * rs, h * rs); };
    const hell = state.world === 'feature';
    P(0, 0, REEL, REEL, '#05040a');
    P(1, 1, REEL - 2, REEL - 2, hell ? '#5a2a2a' : '#4a4658');
    P(2, 2, REEL - 4, REEL - 4, hell ? '#2c1214' : '#26222e');
    for (const [x, y] of [[1, 1], [REEL - 3, 1], [1, REEL - 3], [REEL - 3, REEL - 3]]) P(x, y, 2, 2, hell ? '#c8642a' : '#8a8498');
    const cells = state.reels;
    const counts = [0, 0, 0, 0, 0, 0];
    if (cells) for (const c of cells) counts[c]++;
    for (let i = 0; i < 9; i++) {
      const cx = 2 + (i % 3) * CELL;
      const cy = 2 + Math.floor(i / 3) * CELL;
      const sym = cells ? cells[i] : -1;
      const win = sym >= 0 && counts[sym] >= 3;
      P(cx + 1, cy + 1, CELL - 2, CELL - 2, win ? '#ffd04a' : '#08070c');
      P(cx + 2, cy + 2, CELL - 4, CELL - 4, win ? '#3a2a12' : '#14111c');
      P(cx + 2, cy + 2, CELL - 4, 1, win ? '#5a4218' : '#1e1a28');
      if (sym >= 0) drawSprite(ctx, ASSETS.symbols[sym], rx + (cx + 2) * rs, ry + (cy + 2) * rs, rs);
    }
  }

  // ----- the lane -----
  /** Top-left device pixel of a fighter's 24×24 box standing on platform i. */
  const standAt = i => ({ x: L.platforms[i] + 4 * L.s, y: L.py + 2 * L.s - FIGHTER * L.s });

  function drawSoldierLabels(soldier, name, at) {
    const s = L.s;
    const cx = at.x + (FIGHTER * s) / 2;
    const lineH = Math.round(L.font * 1.35);
    const gap = Math.max(2, Math.round(L.font * 0.15));
    let y = at.y + spriteTop(name) * s - 2 * s - 2 * lineH - gap;
    // Level pips: gold for each level, dark for the rest.
    const pip = Math.max(4, Math.round(L.font * 0.5));
    const pipsY = y - pip - gap;
    for (let k = 0; k < 3; k++) {
      const x = Math.round(cx + (k - 1) * (pip + gap) - pip / 2);
      ctx.fillStyle = '#06040a';
      ctx.fillRect(x - 1, pipsY - 1, pip + 2, pip + 2);
      ctx.fillStyle = k < soldier.level ? '#ffd04a' : '#3a3444';
      ctx.fillRect(x, pipsY, pip, pip);
    }
    y += labelLine(cx, y, 'iconHeart', String(soldier.hp), '#ffe2e2') + gap;
    labelLine(cx, y, 'iconSword', String(soldier.atk), '#e2ecf6');
  }

  function drawMonsterLabels(monster, name, at) {
    const s = L.s;
    const cx = at.x + (FIGHTER * s) / 2;
    const lineH = Math.round(L.font * 1.35);
    const gap = Math.max(2, Math.round(L.font * 0.15));
    const barH = Math.max(3, Math.round(L.font * 0.3));
    let y = at.y + spriteTop(name) * s - 2 * s - 2 * lineH - barH - 3 * gap;
    y += labelLine(cx, y, 'iconHeart', String(monster.hp), '#ffe2e2') + gap;
    const barW = 20 * s;
    const bx = Math.round(cx - barW / 2);
    ctx.fillStyle = '#06040a';
    ctx.fillRect(bx - 1, y - 1, barW + 2, barH + 2);
    ctx.fillStyle = '#3a1418';
    ctx.fillRect(bx, y, barW, barH);
    ctx.fillStyle = '#e8402a';
    ctx.fillRect(bx, y, Math.round((barW * clamp(monster.hp, 0, monster.maxHp)) / Math.max(1, monster.maxHp)), barH);
    y += barH + 2 * gap;
    labelLine(cx, y, 'iconCoin', mult(monster.pay), '#ffe7a0');
  }

  function drawLane(state) {
    const s = L.s;
    for (const x of L.platforms) drawSprite(ctx, ASSETS.platform, x, L.py, s);

    // The queue stands behind the soldier on the first platform, faded; more than two shows as "+N".
    const first = standAt(0);
    const shown = state.queue.slice(0, QUEUE_SHOWN);
    for (let k = shown.length - 1; k >= 0; k--) {
      drawSprite(ctx, ASSETS.soldiers[shown[k].type], first.x - (k + 1) * L.queueStep * s, first.y, s, { alpha: 0.7 });
    }
    if (state.queue.length > QUEUE_SHOWN) {
      text(`+${state.queue.length - QUEUE_SHOWN}`, first.x - L.queueStep * s, L.py + (PLATFORM_H + 4) * s, { size: L.font, align: 'center' });
    }
    if (state.soldier) {
      const name = ASSETS.soldiers[state.soldier.type];
      drawSprite(ctx, name, first.x, first.y, s);
      drawSoldierLabels(state.soldier, name, first);
    }
    if (state.monster) {
      const name = (state.world === 'feature' ? ASSETS.demons : ASSETS.beasts)[state.monster.tier - 1];
      const at = standAt(4);
      drawSprite(ctx, name, at.x, at.y, s, { flip: true });
      drawMonsterLabels(state.monster, name, at);
    }
  }

  function drawHud(state) {
    const size = L.font;
    const h = Math.round(size * 1.5);
    const y = L.laneTop + Math.round((L.hudH - h) / 2);
    const left = Math.max(L.laneX + L.pad, L.gx);
    const right = Math.min(L.laneX + L.laneW - L.pad, L.platforms[4] + PLATFORM_W * L.s);
    const padX = Math.round(size * 0.5);
    // Stage, on the left.
    const stage = S.stage(state.stage);
    pill(left, y, textWidth(stage, size) + 2 * padX, h);
    text(stage, left + padX, y + h / 2 + 1, { size });
    // The round's total so far, on the right.
    const big = Math.round(size * 1.25);
    const total = mult(state.total);
    const tw = textWidth(total, big, 900);
    pill(right - tw - 2 * padX, y - Math.round((big - size) / 2), tw + 2 * padX, h + (big - size));
    text(total, right - padX, y + h / 2 + 1, { size: big, color: '#ffd04a', align: 'right', weight: 900 });
    // Feature Spin and its tier, in the middle.
    if (state.world === 'feature') {
      const label = S.feature;
      const pip = Math.max(3, Math.round(size * 0.42));
      const w = textWidth(label, size) + padX + 3 * (pip + 3);
      const cx = Math.round((left + right) / 2);
      const x0 = cx - Math.round(w / 2);
      pill(x0 - padX, y, w + 2 * padX, h, 'rgba(40, 10, 60, .8)');
      text(label, x0, y + h / 2 + 1, { size, color: '#f0c0ff' });
      for (let k = 0; k < 3; k++) {
        const px = x0 + textWidth(label, size) + padX + k * (pip + 3);
        ctx.fillStyle = k < state.featureTier ? '#e070ff' : '#3a2448';
        ctx.fillRect(px, Math.round(y + (h - pip) / 2), pip, pip);
      }
    }
  }

  function drawBanner(str) {
    const size = Math.round(L.font * 1.6);
    const h = Math.round(size * 2);
    const cy = Math.round(L.laneTop + (L.py - L.laneTop) * 0.45);
    ctx.fillStyle = 'rgba(6, 4, 10, .78)';
    ctx.fillRect(L.laneX, cy - h / 2, L.laneW, h);
    ctx.fillStyle = 'rgba(255, 208, 74, .5)';
    ctx.fillRect(L.laneX, cy - h / 2, L.laneW, Math.max(1, Math.round(L.dpr)));
    ctx.fillRect(L.laneX, cy + h / 2 - Math.max(1, Math.round(L.dpr)), L.laneW, Math.max(1, Math.round(L.dpr)));
    text(str, L.laneX + L.laneW / 2, cy + 1, { size, align: 'center', weight: 900, color: '#ffe7a0' });
  }

  /** Draws `state`. `beat` is the RoundEvent being animated and `t` its progress (0..1); the static scene ignores them. */
  function render(state, beat = null, t = 0) {
    if (!L) resize();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(backdrop(state.world), 0, 0);
    if (state.world === 'feature') drawEmbers();
    drawReels(state);
    drawLane(state);
    drawHud(state);
    if (state.banner) drawBanner(state.banner);
  }

  function drawEmbers() {
    const s = L.s;
    const n = Math.floor((L.W * L.H) / (s * s * 260));
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i * 5 + 11) * L.W / s);
      const y = Math.floor(hash(i * 5 + 12) * L.groundY / s);
      ctx.fillStyle = hash(i * 5 + 13) > 0.6 ? '#ffc040' : '#ff5a1a';
      ctx.globalAlpha = 0.35 + 0.65 * hash(i * 5 + 14);
      ctx.fillRect(x * s, y * s, s, s);
    }
    ctx.globalAlpha = 1;
  }

  return { render, resize };
}
