// Draws in the browser: crypto.getRandomValues with rejection sampling, so there is no modulo bias.
// Up to 2^48, as the server's crypto.randomInt: an edited table's weights can total well above 2^32.
const MAX = 2 ** 48;
const buf = new Uint32Array(2);

/** A uniform whole number in [0, n), for 1 ≤ n ≤ 2^48. */
export function cryptoInt(n) {
  if (!Number.isInteger(n) || n < 1 || n > MAX) throw new RangeError(`cryptoInt: n must be a whole number 1–2^48, not ${n}`);
  const range = n <= 2 ** 32 ? 2 ** 32 : MAX;
  const limit = Math.floor(range / n) * n;
  let v;
  do {
    crypto.getRandomValues(buf);
    v = range === MAX ? (buf[0] & 0xffff) * 2 ** 32 + buf[1] : buf[0];
  } while (v >= limit);
  return v % n;
}
