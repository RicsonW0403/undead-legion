// The art import's pure steps (tools/import-art.mjs runs them on the owner's pictures). An image is
// { w, h, data: Uint8ClampedArray } RGBA; a mask is a Uint8Array(w·h) of 0/1, 1 for what is kept.
// No I/O here: decoding and encoding happen in a headless page, these steps run in Node and are unit-tested.

/** A source-px rectangle of the image, x1 / y1 exclusive. */
export function crop(img, [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) data.set(img.data.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x1) * 4), y * w * 4);
  return { w, h, data };
}

/** 1 where alpha ≥ threshold. */
export function alphaMask(img, threshold = 128) {
  const mask = new Uint8Array(img.w * img.h);
  for (let i = 0; i < mask.length; i++) mask[i] = img.data[i * 4 + 3] >= threshold ? 1 : 0;
  return mask;
}

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

// Colour distance for the backdrop cut: the Euclidean RGB distance. (The largest channel difference lets the
// near-black outline through: it sits within 24–29 of the backdrop on every channel, but 36–44 away overall.)
const dist = (r, g, b, s) => Math.hypot(r - s[0], g - s[1], b - s[2]);

/**
 * Flood-fills the backdrop from the border in: from every border pixel, 4-connected, through pixels within `tol` of
 * any border sample (taken every `step` px). With `shadow: { minLum }` it also floods low-chroma pixels whose luminance
 * lies between minLum and the samples' highest (or `shadow.maxLum`, for a dim glow round the figure): the soft floor
 * shadow, not the near-black outline. 1 = kept.
 */
export function cutBackdrop(img, { tol = 28, step = 8, shadow = null, minShare = 0.02, edges = 'tblr' } = {}) {
  const { w, h, data } = img;
  const samples = [], all = [], seen = new Set();
  const sample = (x, y) => {
    const i = (y * w + x) * 4, key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2], s = [data[i], data[i + 1], data[i + 2]];
    all.push(s);
    if (!seen.has(key)) { seen.add(key); samples.push(s); }
  };
  // `edges` names the sides sampled (top, bottom, left, right); the flood still starts from all four. A slice whose
  // floor shadow runs out through the bottom samples only the other three: that shadow's core is as dark as the outline.
  for (let x = 0; x < w; x += step) { if (edges.includes('t')) sample(x, 0); if (edges.includes('b')) sample(x, h - 1); }
  for (let y = 0; y < h; y += step) { if (edges.includes('l')) sample(0, y); if (edges.includes('r')) sample(w - 1, y); }
  // A colour seen on under `minShare` of the border is not backdrop: a sword tip or a neighbour's wing crossing the
  // edge must not make its own colours passable.
  const support = s => all.reduce((n, a) => n + (dist(a[0], a[1], a[2], s) <= tol ? 1 : 0), 0);
  // With the shadow rule the outline is what lies under minLum, so nothing that dark is backdrop: an outline running
  // out through the edge is not sampled.
  const kept = samples.filter(s => support(s) >= minShare * all.length && (!shadow || lum(s[0], s[1], s[2]) >= shadow.minLum));
  samples.length = 0; samples.push(...kept);
  const topLum = shadow?.maxLum ?? Math.max(...samples.map(s => lum(s[0], s[1], s[2])));

  const cache = new Map();
  const passable = (p) => {
    const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2], key = (r << 16) | (g << 8) | b;
    let v = cache.get(key);
    if (v === undefined) {
      v = samples.some(s => dist(r, g, b, s) <= tol);
      if (!v && shadow) {
        const L = lum(r, g, b), chroma = Math.max(r, g, b) - Math.min(r, g, b);
        v = L >= shadow.minLum && L <= topLum && chroma <= 24;
      }
      cache.set(key, v);
    }
    return v;
  };

  const out = new Uint8Array(w * h).fill(1), stack = [];
  const push = (p) => { if (out[p] && passable(p)) { out[p] = 0; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop(), x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  return out;
}

/** Clears every 8-connected component that touches the border, except the largest component. */
export function keepMain(mask, w, h) {
  const label = new Int32Array(w * h).fill(-1), sizes = [], edge = [], stack = [];
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!mask[p0] || label[p0] >= 0) continue;
    const id = sizes.length;
    let n = 0, touches = false;
    label[p0] = id; stack.push(p0);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
      n++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X;
        if (mask[q] && label[q] < 0) { label[q] = id; stack.push(q); }
      }
    }
    sizes.push(n); edge.push(touches);
  }
  let main = -1;
  for (let i = 0; i < sizes.length; i++) if (main < 0 || sizes[i] > sizes[main]) main = i;
  const out = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) if (mask[p] && (label[p] === main || !edge[label[p]])) out[p] = 1;
  return out;
}

const RUN_TOL = 12;
const near = (d, i, j) =>
  Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2])) <= RUN_TOL;

// The runs along one line of the mask: maximal stretches whose colours stay within 12 of the stretch's first pixel.
// A blur leaves short stretches (shorter than `min`) at each colour edge; a group of them between two runs is split
// between those runs (the first half to the run before), so a run's start and length are its block's.
function lineRuns(data, mask, idx, n, min, out) {
  let k = 0;
  while (k < n) {
    if (!mask[idx(k) >> 2]) { k++; continue; }
    const seg = [];
    let s = k;
    while (k < n && mask[idx(k) >> 2]) {
      if (!near(data, idx(s), idx(k))) { seg.push([s, k - s]); s = k; }
      k++;
    }
    seg.push([s, k - s]);
    // merge each group of short stretches into the long runs around it
    const runs = [];
    let gapStart = -1, gapLen = 0;
    for (const [start, len] of seg) {
      if (len < min) { if (gapStart < 0) gapStart = start; gapLen += len; continue; }
      if (gapStart >= 0) {
        if (runs.length) {
          const give = Math.floor(gapLen / 2);
          runs[runs.length - 1][1] += give;
          runs.push([gapStart + give, len + gapLen - give]);
        } else runs.push([gapStart, len + gapLen]);
        gapStart = -1; gapLen = 0;
      } else runs.push([start, len]);
    }
    if (gapStart >= 0 && runs.length) runs[runs.length - 1][1] += gapLen;
    for (const r of runs) out.push(r);
  }
}

/** Every row run and column run of the opaque mask, as [start, len]. */
export function maskRuns(img, mask, { min = 3 } = {}) {
  const { w, h, data } = img, rows = [], cols = [];
  for (let y = 0; y < h; y++) lineRuns(data, mask, k => (y * w + k) * 4, w, min, rows);
  for (let x = 0; x < w; x++) lineRuns(data, mask, k => (k * w + x) * 4, h, min, cols);
  return { rows, cols };
}

/** Every candidate block size's score, best first (ties to the larger size). */
export function blockScores(runs, { min = 3, max = 64 } = {}) {
  const all = [...runs.rows, ...runs.cols];
  const total = all.reduce((t, r) => t + r[1], 0) || 1;
  const scores = [];
  for (let size = min; size <= max; size++) {
    let sum = 0;
    for (const [, len] of all) {
      const q = len / size, m = Math.round(q);
      if (m >= 1) sum += len * (1 - 2 * Math.abs(q - m));
    }
    scores.push({ size, score: sum / total });
  }
  return scores.sort((a, b) => b.score - a.score || b.size - a.size);
}

function commonOffset(runs, size) {
  const count = new Map();
  for (const [start] of runs) { const o = start % size; count.set(o, (count.get(o) || 0) + 1); }
  let best = 0, bestN = -1;
  for (const [o, n] of count) if (n > bestN || (n === bestN && o < best)) { best = o; bestN = n; }
  return best;
}

/**
 * The picture's pixel grid: the block size whose multiples best fit the runs of equal colour along rows and columns,
 * and the grid's offset (the most common run start modulo the size).
 */
export function blockSize(img, mask, { min = 3, max = 64 } = {}) {
  const runs = maskRuns(img, mask, { min });
  const [{ size, score }] = blockScores(runs, { min, max });
  return { size, x0: commonOffset(runs.rows, size), y0: commonOffset(runs.cols, size), score };
}

// The block index of every source coordinate along one axis.
function blockIndex(n, size, o) {
  const first = Math.floor((0 - o) / size), idx = new Int32Array(n);
  for (let k = 0; k < n; k++) idx[k] = Math.floor((k - o) / size) - first;
  return { idx, count: idx[n - 1] + 1 };
}

/**
 * One output pixel per block (`size` may be fractional). A block under half opaque is transparent; otherwise it takes
 * its most common opaque colour, voted in 5-bit-per-channel buckets and given as that bucket's most frequent exact
 * colour (never an average), alpha 255.
 */
export function downscale(img, mask, { size, x0, y0 }) {
  const { w, h, data } = img;
  const bx = blockIndex(w, size, x0), by = blockIndex(h, size, y0);
  const W = bx.count, H = by.count, n = W * H;
  const total = new Uint32Array(n), opaque = new Uint32Array(n);
  const votes = Array.from({ length: n }, () => new Map());
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = by.idx[y] * W + bx.idx[x], p = y * w + x;
    total[b]++;
    if (!mask[p]) continue;
    opaque[b]++;
    const i = p * 4, r = data[i], g = data[i + 1], bl = data[i + 2];
    const bucket = ((r >> 3) << 10) | ((g >> 3) << 5) | (bl >> 3), exact = (r << 16) | (g << 8) | bl;
    let e = votes[b].get(bucket);
    if (!e) votes[b].set(bucket, e = { n: 0, exact: new Map() });
    e.n++;
    e.exact.set(exact, (e.exact.get(exact) || 0) + 1);
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let b = 0; b < n; b++) {
    if (opaque[b] * 2 < total[b] || !opaque[b]) continue;
    let win = null, winKey = 0;
    for (const [k, e] of votes[b]) if (!win || e.n > win.n || (e.n === win.n && k < winKey)) { win = e; winKey = k; }
    let col = 0, colN = -1;
    for (const [k, c] of win.exact) if (c > colN || (c === colN && k < col)) { col = k; colN = c; }
    out[b * 4] = col >> 16; out[b * 4 + 1] = (col >> 8) & 255; out[b * 4 + 2] = col & 255; out[b * 4 + 3] = 255;
  }
  return { w: W, h: H, data: out };
}

/** Trims to the opaque bounds: the columns span the width, the top is row 0 and the feet are on the bottom row. */
export function trim(img) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (!img.data[(y * img.w + x) * 4 + 3]) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return { img: { w: 0, h: 0, data: new Uint8ClampedArray(0) }, cols: [0, -1], top: 0, feet: -1 };
  const out = crop(img, [x0, y0, x1 + 1, y1 + 1]);
  return { img: out, cols: [0, out.w - 1], top: 0, feet: out.h - 1 };
}
