// Seeded effects maths: pure functions of (seed, ms), no DOM and no Math.random, so a frame draws the same every time.
// Units are spec px (y down) and ms.

/** A deterministic 0..1 value for an integer, so effects look the same on every frame. */
export function hash(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** The k-th random of a seed. */
export const rand = (seed, k) => hash(seed * 7919 + k);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Screen-shake levels: peak px, peak degrees, length in ms. */
export const SHAKE = {
  S1: { px: 2, deg: 0, ms: 80 },
  S2: { px: 5, deg: 0.3, ms: 250 },
  S3: { px: 10, deg: 1.5, ms: 250 },
  S4: { px: 16, deg: 2, ms: 400 },
  land: { px: 4, deg: 0, ms: 120 },
};

/** The shake's size `ms` after it began: the level's peak, decaying quadratically to zero at its length. */
export function shakeAmp(level, ms) {
  if (!(ms >= 0 && ms < level.ms)) return { px: 0, deg: 0 };
  const k = (1 - ms / level.ms) ** 2;
  return { px: level.px * k, deg: level.deg * k };
}

/** Real beat ms to animation ms: inside a segment time runs at `rate` (0 = frozen). Segments must not overlap. */
export function warp(ms, segs) {
  let a = ms;
  for (const { at, len, rate } of segs) a -= clamp(ms - at, 0, len) * (1 - rate);
  return a;
}

const FADE_MS = 100; // a fading particle dims over the last 100 ms of its life

/**
 * `n` particles at `ms`: { x, y, size, alpha, rot } each (alpha 0 before it starts and after its life).
 * Particle k draws its randoms from rand(seed, 8k + j): 0 angle, 1 speed, 2 life, 3 size, 4 start, 5 first rotation, 6 spin sign.
 */
export function burst(seed, n, ms, o) {
  const { angle, speed, gravity = 0, floor = Infinity, life, size, spin = 0, stagger = 0, fade = true } = o;
  const out = [];
  for (let k = 0; k < n; k++) {
    const r = (j) => rand(seed, 8 * k + j);
    const a = (lerp(angle[0], angle[1], r(0)) * Math.PI) / 180;
    const v = lerp(speed[0], speed[1], r(1));
    const vx = Math.cos(a) * v;
    const vy = Math.sin(a) * v;
    const lf = lerp(life[0], life[1], r(2));
    const sz = lerp(size[0], size[1], r(3));
    const start = stagger * r(4);
    const rot0 = r(5) * 360;
    const dir = r(6) < 0.5 ? -1 : 1;
    // when the particle reaches the floor (Infinity if it never does)
    let tf = Infinity;
    if (floor !== Infinity) {
      if (gravity > 0) tf = (-vy + Math.sqrt(vy * vy + 2 * gravity * floor)) / gravity;
      else if (vy > 0) tf = floor / vy;
    }
    const age = ms - start;
    const ts = Math.min(Math.max(age, 0) / 1000, tf); // seconds of flight, frozen at the floor (tf is in seconds)
    const landed = age / 1000 >= tf;
    let alpha = age >= 0 && age < lf ? 1 : 0;
    if (alpha && fade) alpha = clamp((lf - age) / FADE_MS, 0, 1);
    out.push({
      x: vx * ts,
      y: landed ? floor : vy * ts + 0.5 * gravity * ts * ts,
      size: sz,
      alpha,
      rot: rot0 + dir * spin * ts,
    });
  }
  return out;
}

/** One spark per `every` ms of `path`'s past, alive for `life`; k = 1 − age/life (scale and alpha). */
export function sparks(path, ms, { every = 20, life = 300, seed = 0, jitter = 0 } = {}) {
  const out = [];
  for (let i = Math.max(0, Math.ceil((ms - life) / every)); i * every <= ms; i++) {
    const age = ms - i * every;
    if (age >= life) continue;
    const p = path(i * every);
    out.push({
      x: p.x + (jitter ? (rand(seed, 2 * i) * 2 - 1) * jitter : 0),
      y: p.y + (jitter ? (rand(seed, 2 * i + 1) * 2 - 1) * jitter : 0),
      k: 1 - age / life,
    });
  }
  return out;
}

/** Easings of u in 0..1: in-out (smoothstep), and in (slow first, as CSS's ease-in). */
export const easeInOut = (u) => u * u * (3 - 2 * u);
export const easeIn = (u) => u * u;

/** A bar's trail: `from` until `hold`, then eased (in-out, unless `ease` says otherwise) to `to` by hold + drain. */
export function trailValue(from, to, ms, { hold, drain }, ease = easeInOut) {
  if (ms <= hold) return from;
  if (ms >= hold + drain) return to;
  return lerp(from, to, ease((ms - hold) / drain));
}

/** A hit's knock-back: push 0 to 1 by 30 % of len, back past rest with a small overshoot, rest from len. */
export function knock(ms, len = 180) {
  if (!(ms > 0 && ms < len)) return { push: 0, sx: 1, sy: 1 };
  const peak = (len * 3) / 10;
  let push;
  if (ms <= peak) {
    const p = ms / peak;
    push = 1 - (1 - p) * (1 - p);
  } else {
    const q = (ms - peak) / (len - peak) - 1; // −1..0
    const c1 = 1.2; // overshoot of about 5 % of the push
    push = 1 - (1 + (c1 + 1) * q * q * q + c1 * q * q);
  }
  return { push, sx: 1 - 0.12 * push, sy: 1 + 0.08 * push };
}

/** A landing squash: (1 + amount, 1 − amount) at 0, eased back to (1, 1) by len. */
export function land(ms, len = 120, amount = 0.12) {
  if (!(ms < len)) return { sx: 1, sy: 1 };
  const u = clamp(ms / len, 0, 1);
  const k = (1 - u) * (1 - u);
  return { sx: 1 + amount * k, sy: 1 - amount * k };
}
