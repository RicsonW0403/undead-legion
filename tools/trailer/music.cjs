const fs = require('fs'),
  R = 44100,
  N = 30 * R,
  L = new Float32Array(N),
  M = new Float32Array(N),
  P = Math.PI * 2,
  si = Math.sin,
  f = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 109;
const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) | 0) / 2147483648;
function add(t, d, a, fn, pan = 0) {
  const s = Math.round(t * R),
    h = Math.min(N - s, d * R),
    l = a * (1 - pan * 0.6),
    r = a * (1 + pan * 0.6);
  for (let i = 0; i < h; i++) {
    let q = fn(i / R, i / d / R) * Math.min(1, (h - i) / 280);
    if (s + i >= 0) {
      L[s + i] += q * l;
      M[s + i] += q * r;
    }
  }
}
function drum(t, b = 1) {
  add(
    t,
    0.7,
    0.53 * b,
    (x) =>
      si(P * (49 * x + 2.25 * (1 - Math.exp(-64 * x)))) * Math.exp(-6.5 * x) +
      noise() * 0.24 * Math.exp(-120 * x),
  );
  add(t, 0.28, 0.2 * b, (x) => si(P * (98 * x + 0.9 * (1 - Math.exp(-42 * x)))) * Math.exp(-13 * x));
}
function snare(t, b = 1) {
  let lp = 0;
  add(t, 0.34, 0.32 * b, (x) => {
    lp = 0.63 * lp + 0.37 * noise();
    return (lp + si(P * 187 * x) * Math.exp(-23 * x) * 0.65) * Math.exp(-13 * x);
  });
}
function hat(t, amp = 0.05) {
  let prev = 0;
  add(
    t,
    0.12,
    amp,
    (x) => {
      const a = noise(),
        v = a - prev;
      prev = a;
      return v * Math.exp(-39 * x);
    },
    0.35,
  );
}
function strings(t, n, d, amp, atk = 0.06, pan = 0) {
  let a = P * f(n);
  add(
    t,
    d,
    amp,
    (x, k) => {
      let p = a * x + 0.018 * si(x * 34);
      return (
        (si(p) +
          si(p * 1.004) +
          0.57 * si(p * 2) +
          0.3 * si(p * 3.01) +
          0.16 * si(p * 4) +
          0.1 * si(p * 6.02)) *
        0.45 *
        Math.min(1, x / atk, (1 - k) * 5) *
        Math.exp(-k * 0.65)
      );
    },
    pan,
  );
}
function bell(t, m, a = 0.14) {
  let w = P * f(m);
  add(
    t,
    0.98,
    a,
    (x) =>
      Math.min(1, x * 180) *
      (si(w * x) + 0.45 * si(w * 2.01 * x) * Math.exp(-6 * x) + 0.21 * si(w * 4.1 * x) * Math.exp(-9 * x)) *
      Math.exp(-5 * x),
    noise() * 0.5,
  );
}
function rush(t, d, a = 0.2, rev = false) {
  let lp = 0,
    sm = 0;
  add(t, d, a, (x, k) => {
    let v = rev ? 1 - k : k;
    lp += (noise() - lp) * (0.06 + v * 0.48);
    sm += (lp - sm) * 0.03;
    return (lp - sm) * v ** 2 + si(P * (rev ? 200 - 110 * k : 76 + 123 * k) * x) * 0.18 * v ** 3;
  });
}
function impact(t, b = 1) {
  drum(t, 1.2 * b);
  rush(t, 0.55, 0.48 * b, true);
  add(t, 1.2, 0.25 * b, (x) => si(P * (38 * x + 2 * (1 - Math.exp(-15 * x)))) * Math.exp(-3.4 * x));
}
const chords = [
  [38, 45, 53, 57, 62],
  [34, 41, 50, 53, 58],
  [36, 43, 52, 55, 60],
  [33, 40, 49, 52, 57],
];
for (let bar = 0; bar < 14; bar++) {
  let t = bar * 2,
    c = chords[[0, 0, 1, 2, 0, 1, 2, 3, 0, 1, 3, 0, 2, 3][bar]];
  if (bar === 13) continue;
  for (let j = 0; j < 5; j++)
    strings(t, c[j], 2.13, [0.14, 0.075, 0.07, 0.064, 0.083][j], 0.14, j % 2 ? -0.65 : 0.65);
  for (let j = 0; j < 8; j++) {
    let u = t + j * 0.25;
    if (u >= 25.5 || (u >= 19.5 && u < 21)) continue;
    let m = c[[0, 1, 0, 2, 0, 1, 3, 1][j]];
    strings(u, m, 0.23, j % 2 ? 0.12 : 0.165, 0.016, j % 2 ? -0.22 : 0.22);
    if (u >= 3) strings(u, m + 12, 0.18, 0.062, 0.009, -0.33);
    if ((u > 5 && u < 19.5) || u >= 21) hat(u, 0.036 + (j % 2) * 0.024);
    if ((u >= 14 && u < 19.5) || u >= 21) {
      hat(u + 0.125, 0.029);
      strings(u + 0.125, c[2 + (j % 3)] + 12, 0.13, 0.055, 0.008, 0.48);
    }
    if (j === 0 || j === 4 || (j === 3 && bar > 1) || (j === 7 && bar > 4)) drum(u, 0.72);
    if (j === 2 || j === 6) snare(u, bar < 2 ? 0.35 : 0.87);
  }
}
for (let [t, n, d] of [
  [0, 62, 1.35],
  [1.5, 57, 0.43],
  [2, 65, 0.9],
  [3, 69, 0.95],
  [4, 70, 1.25],
  [5.5, 65, 0.48],
  [6, 67, 1.25],
  [7.5, 64, 0.46],
  [8, 69, 1.55],
  [9.5, 72, 0.46],
  [10, 74, 0.95],
  [11, 70, 0.44],
  [11.5, 69, 0.45],
  [12, 67, 1.3],
  [13.5, 64, 0.46],
  [14, 61, 1.5],
  [16, 74, 0.95],
  [17, 72, 0.45],
  [17.5, 69, 0.45],
  [18, 70, 1.35],
  [21, 61, 0.85],
  [22, 62, 0.95],
  [23, 65, 0.95],
  [24, 67, 1.4],
  [25.5, 69, 0.88],
  [26.5, 73, 0.88],
  [27.5, 74, 2.25],
]) {
  strings(t, n, d, 0.115, 0.052, 0.05);
  strings(t, n - 12, d, 0.14, 0.048, -0.14);
  bell(t, n + 12, 0.042);
}
for (let t of [0, 2, 3.5, 6.5, 8, 11, 12.5, 14.5, 16, 18.72, 20, 21, 23, 25.26, 26.44, 27.5]) {
  if (t) rush(t - 0.53, 0.53);
  impact(t);
}
for (let t of [0.25, 0.4, 0.55, 4.88]) {
  rush(t - 0.23, 0.23);
  bell(t, 86, 0.16);
  bell(t + 0.07, 93, 0.12);
  drum(t);
}
for (let t of [4.3, 5.4, 8.92, 13.44]) {
  rush(t - 0.17, 0.17, 0.55);
  impact(t, 0.9);
  snare(t, 0.78);
  for (let i = 0; i < 4; i++) bell(t + 0.26 + i * 0.064, [81, 86, 89, 93][i], 0.1);
}
for (let i = 0; i < 8; i++) bell(10.28 + i * 0.052, [74, 77, 81, 86][i % 4] + 12, 0.09);
rush(14.5, 1.36, 0.37);
impact(15.18, 1.15);
for (let i = 0; i < 8; i++) {
  let t = 16.19 + i * 0.5;
  rush(t - 0.14, 0.14, 0.52);
  snare(t);
  impact(t, i === 5 ? 1.4 : 0.77);
}
for (const [t, notes] of [
  [21, [62, 65, 69, 74]],
  [23, [65, 69, 72, 77]],
  [25.26, [69, 73, 76, 81]],
]) {
  for (const [i, n] of notes.entries()) {
    bell(t + i * 0.105, n + 12, 0.128);
    strings(t + i * 0.105, n, 1.35, 0.105, 0.025, (i - 1.5) * 0.28);
  }
  for (let j = 0; j < 18; j++) bell(t + 0.12 + j * 0.084, notes[j % 4] + 24, 0.029);
}
for (let i = 0; i < 8; i++) {
  snare(26.48 + i * 0.125, 0.36 + i * 0.07);
  bell(26.48 + i * 0.125, 81 + i, 0.065);
}
for (let n of [26, 38, 45, 50, 53, 57, 62]) strings(27.5, n, 2.5, 0.146, 0.036, noise() * 0.64);
for (let j = 0; j < 6; j++) bell(27.5 + j * 0.1, [74, 77, 81, 86, 89, 93][j], 0.1);
const out = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++)
  for (let c = 0; c < 2; c++) {
    let a = c ? L : M;
    let v = a[i];
    for (let k of [7921, 11239, 17391]) if (i >= k) v += a[i - k] * 0.096;
    out.writeInt16LE(
      Math.round(30000 * Math.tanh(v * 1.34) * Math.min(1, (N - i) / (R * 0.55))),
      4 * i + 2 * c,
    );
  }
fs.writeFileSync('promo/frames/audio.pcm', out);
