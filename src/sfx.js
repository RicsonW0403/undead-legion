// Synthesized sound (no audio files), as in scratch-card: a reel tick while the reels spin and a clunk as each column
// stops, a rising chime for a summon, hits (a crit rings), a thud for a counter, a coin for a kill, a chest opening,
// a low rumble as Feature Spin opens, a fall, and a jingle when a round wins. V7.2: a coffin creaking open, the Undead
// Lord appearing and striking back, Revival, the War Horn and the Lord falling (a crit on the Lord is hit(true)).
// Mute is saved in localStorage.
const MUTE_KEY = 'undead-legion-mute-v1';
let ctx, master, noiseBuf;
const live = new Set(); // sources started or scheduled and not ended yet, so hush() can cut them
let muted = globalThis.localStorage?.getItem(MUTE_KEY) === '1';

function ac() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.4;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* storage full or blocked: the toggle still works */ }
  return muted;
}
/** Call from a tap or a key: browsers only start audio after a gesture. */
export const unlock = () => { if (!muted) ac(); };
const ready = () => !muted && ctx && ctx.state !== 'closed';

function tone(freq, dur, { type = 'sine', vol = 0.25, slide = 0, delay = 0 } = {}) {
  if (!ready()) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  track(o);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A burst of filtered noise: `freq` the band's centre, `dur` seconds. */
function noise(dur, { freq = 1200, q = 1, vol = 0.2, delay = 0, type = 'bandpass', slide = 0 } = {}) {
  if (!ready()) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  track(src);
  src.start(t);
  src.stop(t + dur + 0.05);
}

function track(node) {
  live.add(node);
  node.onended = () => live.delete(node);
}

/** Stops every sound playing or scheduled (on Skip, and on Mute). */
export function hush() {
  for (const node of live) {
    try { node.stop(); } catch { /* not started yet in some engines: disconnect instead */ node.disconnect?.(); }
  }
  live.clear();
}

export const click = () => tone(520, 0.06, { type: 'square', vol: 0.06, slide: 200 });

/** The reels spin for `sec` seconds: ticks, then a clunk as each column stops (at 0.5, 0.67 and 0.84 of the beat). */
export function reels(sec) {
  const stops = [0.5, 0.67, 0.84].map((f) => f * sec);
  for (let t = 0; t < stops[2]; t += 0.07) tone(900 + (t * 37) % 200, 0.025, { type: 'square', vol: 0.035, delay: t });
  stops.forEach((at, i) => {
    tone(180 - i * 15, 0.09, { type: 'triangle', vol: 0.2, delay: at });
    noise(0.06, { freq: 700, vol: 0.12, delay: at });
  });
}

export const summon = () => {
  [392, 523.25, 659.25].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.09, delay: i * 0.06 }));
  noise(0.35, { freq: 3000, q: 0.7, vol: 0.05, slide: 2000 });
};
/** A summon boosted ×10 or more: the summon chime, then a higher bell chord over it. */
export const boostBig = () => {
  summon();
  [783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(f, 0.45, { type: 'triangle', vol: 0.1, delay: 0.1 + i * 0.07 }));
  tone(2093, 0.6, { type: 'sine', vol: 0.05, delay: 0.4 });
};
export const monster = () => noise(0.25, { freq: 220, q: 0.8, vol: 0.08, type: 'lowpass' });
export function hit(crit) {
  noise(0.08, { freq: 1800, q: 1.2, vol: 0.22 });
  tone(240, 0.08, { type: 'square', vol: 0.08, slide: -120 });
  if (crit) [1318.5, 1760].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.12, delay: 0.03 + i * 0.05 }));
}
export const counter = () => { tone(110, 0.16, { type: 'sawtooth', vol: 0.12, slide: -50 }); noise(0.1, { freq: 400, vol: 0.15 }); };
export const kill = () => { tone(987.77, 0.08, { type: 'square', vol: 0.06 }); tone(1318.5, 0.18, { type: 'square', vol: 0.06, delay: 0.07 }); };
/** A chest drops and opens: 'heal', 'gold' or 'feature'. */
export function chest(kind) {
  noise(0.1, { freq: 500, vol: 0.14 });
  const notes = kind === 'gold' ? [783.99, 987.77, 1174.66] : kind === 'heal' ? [523.25, 659.25, 783.99] : [311.13, 369.99, 466.16];
  notes.forEach((f, i) => tone(f, 0.22, { type: kind === 'feature' ? 'sawtooth' : 'triangle', vol: 0.08, delay: 0.12 + i * 0.07 }));
}
/** Feature Spin opens: a low rumble over `sec` seconds. */
export function rumble(sec) {
  noise(sec, { freq: 120, q: 0.6, vol: 0.3, type: 'lowpass', slide: 200 });
  tone(55, sec, { type: 'sawtooth', vol: 0.12, slide: 30 });
}
export const fall = () => { tone(300, 0.4, { type: 'triangle', vol: 0.1, slide: -220 }); noise(0.2, { freq: 300, vol: 0.1, delay: 0.25 }); };

/** A coffin opens: a creak (a slow sliding saw through a narrow band) and the lid's thud. */
export function coffin() {
  tone(160, 0.32, { type: 'sawtooth', vol: 0.05, slide: 90 });
  noise(0.3, { freq: 900, q: 6, vol: 0.06, slide: 500 });
  noise(0.12, { freq: 180, q: 0.8, vol: 0.18, type: 'lowpass', delay: 0.3 });
  tone(70, 0.14, { type: 'triangle', vol: 0.14, delay: 0.3 });
}
/** The Undead Lord rises: a deep rumble under a dark minor chord. */
export function bossAppear() {
  noise(1.2, { freq: 90, q: 0.7, vol: 0.3, type: 'lowpass', slide: 120 });
  [55, 65.41, 82.41].forEach((f, i) => tone(f, 1.3, { type: 'sawtooth', vol: 0.08, delay: 0.1 + i * 0.12 }));
  tone(130.81, 0.9, { type: 'square', vol: 0.04, slide: -40, delay: 0.5 });
}
/** The Lord strikes back: a heavier, lower thud than a monster's counter. */
export const bossCounter = () => {
  tone(70, 0.24, { type: 'sawtooth', vol: 0.16, slide: -35 });
  noise(0.16, { freq: 240, vol: 0.2, type: 'lowpass' });
};
/** Revival: a ghostly rising shimmer. */
export function revive() {
  noise(0.7, { freq: 1500, q: 1.5, vol: 0.05, slide: 2500 });
  [440, 554.37, 659.25, 880].forEach((f, i) => tone(f, 0.5, { vol: 0.06, slide: 30, delay: 0.1 + i * 0.12 }));
}
/** The War Horn: two long brass notes, a fifth apart. */
export function horn() {
  tone(196, 0.45, { type: 'sawtooth', vol: 0.09 });
  tone(98, 0.45, { type: 'square', vol: 0.03 });
  tone(293.66, 0.55, { type: 'sawtooth', vol: 0.09, delay: 0.42 });
  tone(146.83, 0.55, { type: 'square', vol: 0.03, delay: 0.42 });
}
/**
 * The Lord falls: a falling roar into a low crash, then a bright fanfare for the Clear Prize. It is written for the
 * beat at 1× (2.4 s); in a shorter beat (`sec`, at 2× or 4×) its delays and lengths shrink to fit.
 */
export function bossFall(sec = 2.4) {
  const k = Math.min(1, sec / 2.4);
  tone(220, 0.8 * k, { type: 'sawtooth', vol: 0.12, slide: -170 });
  noise(0.9 * k, { freq: 160, q: 0.6, vol: 0.28, type: 'lowpass', delay: 0.2 * k });
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 0.3 * k, { type: 'triangle', vol: 0.12, delay: (1 + i * 0.09) * k }));
  [1046.5, 1568].forEach((f) => tone(f, 0.8 * k, { vol: 0.08, delay: 1.45 * k }));
}

/** A round won: a rising arpeggio and a held chord. */
export function jingle() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.16, delay: i * 0.09 }));
  [1046.5, 1318.5].forEach((f) => tone(f, 0.6, { vol: 0.1, delay: 0.38 }));
}
