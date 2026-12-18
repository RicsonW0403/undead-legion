// Synthesized sound (no audio files), as in scratch-card: a rising chime for a summon, hits (a crit rings), a thud for
// a counter, a coin for a kill, a chest opening, a low rumble as Feature Spin opens, a fall, and a jingle when a round
// wins. V7.2: a coffin creaking open, the Undead Lord appearing, Revival, the War Horn and the Lord falling. FX: the
// L-xx sounds below (the spin's lever, drone and stops, rise, swing, impact ...), each (o = { at, pitch }) starting
// `at` s from now with every frequency x `pitch`; src/cues.js says which plays when.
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

function tone(freq, dur, { type = 'sine', vol = 0.25, slide = 0, delay = 0, pitch = 1 } = {}) {
  if (!ready()) return;
  const target = (freq + slide) * pitch;
  freq *= pitch;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, target), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  track(o);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A burst of filtered noise: `freq` the band's centre, `dur` seconds. */
function noise(dur, { freq = 1200, q = 1, vol = 0.2, delay = 0, type = 'bandpass', slide = 0, pitch = 1 } = {}) {
  if (!ready()) return;
  const target = (freq + slide) * pitch;
  freq *= pitch;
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
  if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(30, target), t + dur);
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
/** A chest opens: 'heal', 'gold' or 'feature', starting `at` seconds from now (its drop and landing are chestDrop / chestLand). */
export function chest(kind, { at = 0 } = {}) {
  noise(0.1, { freq: 500, vol: 0.14, delay: at });
  const notes = kind === 'gold' ? [783.99, 987.77, 1174.66] : kind === 'heal' ? [523.25, 659.25, 783.99] : [311.13, 369.99, 466.16];
  notes.forEach((f, i) => tone(f, 0.22, { type: kind === 'feature' ? 'sawtooth' : 'triangle', vol: 0.08, delay: at + 0.12 + i * 0.07 }));
}
/** Feature Spin opens: a low rumble over `sec` seconds. */
export function rumble(sec) {
  noise(sec, { freq: 120, q: 0.6, vol: 0.3, type: 'lowpass', slide: 200 });
  tone(55, sec, { type: 'sawtooth', vol: 0.12, slide: 30 });
}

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
 * beat's 2400 beat ms; its delays and lengths scale to the beat's real length `sec` (longer at 1× with PACE, shorter
 * at 2× or 4×), so the fanfare lands with the Clear Prize.
 */
export function bossFall(sec = 2.4) {
  const k = sec / 2.4;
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

// FX sounds (spec V7.2 section 9). Each takes { at = 0, pitch = 1 }: it starts `at` seconds from now (scheduled, so
// hush() cuts it with the rest) and every frequency is multiplied by `pitch`.
const fx = (o) => ({ delay: o?.at ?? 0, pitch: o?.pitch ?? 1 });
const t = (freq, to, dur, o, opts) => tone(freq, dur, { ...fx(o), slide: to - freq, ...opts });
const nz = (dur, freq, to, o, opts) => noise(dur, { ...fx(o), freq, slide: to - freq, ...opts });

/** L-13 a monster rises: low-pass noise and a saw climbing 70 to 110 Hz. */
export function rise(o) { nz(0.4, 200, 600, o, { type: 'lowpass', vol: 0.12 }); t(70, 110, 0.4, o, { type: 'sawtooth', vol: 0.1 }); }
/** L-20 a swing: a noise sweep 2500 to 5000 Hz and a short 800 Hz square. */
export function swing(o) { nz(0.08, 2500, 5000, o, { vol: 0.12 }); t(800, 800, 0.05, o, { type: 'square', vol: 0.04 }); }
/** A footstep of a fighter walking in (Part 3 Task 9): a soft, short low thud with a little grit. */
export function footstep(o) { t(95, 60, 0.06, o, { vol: 0.07 }); nz(0.04, 420, 260, o, { type: 'lowpass', vol: 0.05 }); }
/** L-21 an impact: low-pass noise and a square 160 to 90 Hz; Heavy Armour (`o.heavy`) is duller. */
export function impact(o) {
  nz(0.1, o?.heavy ? 500 : 1200, o?.heavy ? 500 : 1200, o, { type: 'lowpass', vol: o?.heavy ? 0.12 : 0.2 });
  t(160, 90, 0.1, o, { type: 'square', vol: 0.09 });
}
/** The low layer of a hit: a sine 70 to 40 Hz. */
export function thump(o) { t(70, 40, 0.12, o, { vol: 0.25 }); }
/** L-22 a crit rings: a ding 1800 to 2600 Hz over a 90 to 40 Hz sub. */
export function critRing(o) { t(1800, 2600, 0.3, o, { vol: 0.1 }); t(90, 40, 0.2, o, { vol: 0.2 }); }
/** L-23 a monster attacks: a saw 220 to 110 Hz and band-pass noise. */
export function monsterAttack(o) { t(220, 110, 0.2, o, { type: 'sawtooth', vol: 0.1 }); nz(0.12, 600, 600, o, { vol: 0.12 }); }
// A raspy rising call with a lower, falling tail.
export function horseRoar(o) {
  t(110, 260, 0.17, o, { type: 'sawtooth', vol: 0.08 });
  nz(0.36, 1450, 320, o, { q: 1.6, vol: 0.19 });
  t(195, 62, 0.31, { ...o, at: (o?.at ?? 0) + 0.09 }, { type: 'triangle', vol: 0.16 });
}

export function hammerCrash(o) {
  t(105, 34, 0.24, o, { vol: 0.25 });
  nz(0.18, 2600, 180, o, { type: 'lowpass', vol: 0.2 });
  t(860, 670, 0.19, o, { type: 'triangle', vol: 0.08 });
}

/** L-24 the soldier is hurt: a square 300 to 150 Hz. */
export function hurt(o) { t(300, 150, 0.15, o, { type: 'square', vol: 0.09 }); }
/** L-25 a kill: band-pass noise and three high square dings. */
export function killChime(o) {
  nz(0.1, 2000, 2000, o, { vol: 0.08 });
  [1318.5, 1568, 2093].forEach((f, k) => t(f, f, 0.12, { ...o, at: (o?.at ?? 0) + k * 0.06 }, { type: 'square', vol: 0.05 }));
}
/** L-26 coins in: two high square dings. */
export function coinIn(o) { [1760, 2349.3].forEach((f, k) => t(f, f, 0.1, { ...o, at: (o?.at ?? 0) + k * 0.07 }, { type: 'square', vol: 0.05 })); }
/** L-27 a streak: a three-note arpeggio that starts two semitones higher for each kill (`o.n`, at most 6). */
export function streakUp(o) {
  const up = 2 ** ((2 * Math.min(6, Math.max(0, o?.n ?? 0))) / 12);
  [523.25, 659.25, 783.99].forEach((f, k) => t(f * up, f * up, 0.1, { ...o, at: (o?.at ?? 0) + k * 0.06 }, { type: 'square', vol: 0.05 }));
}
/** L-28 a new stage: C4 G4 C5 and a long G5. */
export function stageUp(o) {
  [261.63, 392, 523.25].forEach((f, k) => t(f, f, 0.12, { ...o, at: (o?.at ?? 0) + k * 0.1 }, { type: 'square', vol: 0.06 }));
  t(783.99, 783.99, 0.6, { ...o, at: (o?.at ?? 0) + 0.3 }, { type: 'square', vol: 0.05 });
}
/** L-29 the soldier falls: G4 E4 C4 G3 and low-pass noise. */
export function soldierFall(o) {
  [392, 329.63, 261.63, 196].forEach((f, k) => t(f, f, 0.2, { ...o, at: (o?.at ?? 0) + k * 0.12 }, { type: 'triangle', vol: 0.1 }));
  nz(0.5, 300, 300, o, { type: 'lowpass', vol: 0.1 });
}
/**
 * L-40 a chest drops (`o.kind`): heal a falling sine, gold a falling square and a hiss, feature a noise sweep. Each
 * falls over `o.sec`, the chest's flight to its landing in real seconds (src/cues.js); without it, its own length.
 */
export function chestDrop(o) {
  const len = (own) => Math.max(0.05, o?.sec ?? own);
  if (o?.kind === 'gold') { t(2200, 600, len(0.3), o, { type: 'square', vol: 0.05 }); nz(len(0.3), 6000, 6000, o, { type: 'highpass', vol: 0.05 }); }
  else if (o?.kind === 'feature') nz(len(0.5), 3000, 300, o, { vol: 0.14 });
  else t(2400, 900, len(0.4), o, { vol: 0.08 });
}
/** L-41 a chest lands (`o.kind`): heal a soft thud, gold a metallic clank and ding, feature a deep sub. */
export function chestLand(o) {
  if (o?.kind === 'gold') { t(90, 90, 0.15, o, { type: 'square', vol: 0.12 }); nz(0.15, 4000, 4000, o, { q: 4, vol: 0.12 }); t(2093, 2093, 0.2, o, { vol: 0.05 }); }
  else if (o?.kind === 'feature') { t(55, 55, 0.5, o, { vol: 0.3 }); nz(0.4, 150, 150, o, { type: 'lowpass', vol: 0.2 }); }
  else { t(300, 120, 0.15, o, { vol: 0.15 }); nz(0.08, 300, 300, o, { type: 'lowpass', vol: 0.1 }); }
}

// Spin and summon sounds (L-01 to L-12), same { at, pitch } options.
/** L-01 the lever: a short square click and a falling square. */
export function leverPull(o) { t(1200, 1200, 0.02, o, { type: 'square', vol: 0.06 }); t(320, 110, 0.15, o, { type: 'square', vol: 0.07 }); }
/** L-02 the reels' drone: a quiet low square hum through a 900 Hz low-pass, `o.sec` seconds; hush() cuts it. */
export function reelDrone(o) {
  if (!ready()) return;
  const sec = Math.max(0.05, o?.sec ?? 1);
  const p = o?.pitch ?? 1, at = ctx.currentTime + (o?.at ?? 0);
  const osc = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = 70 * p;
  f.type = 'lowpass';
  f.frequency.value = 900;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.05, at + 0.05);
  g.gain.setValueAtTime(0.05, at + Math.max(0.05, sec - 0.08));
  g.gain.exponentialRampToValueAtTime(0.0001, at + sec);
  osc.connect(f).connect(g).connect(master);
  track(osc);
  osc.start(at);
  osc.stop(at + sec + 0.05);
}
/** L-03 a column stops (`o.col` 0-2): C3 / E3 / G3 and a low-pass noise thud. */
export function reelStop(o) {
  const f = [130.81, 164.81, 196][Math.min(2, Math.max(0, o?.col ?? 0))];
  t(f, f, 0.2, o, { type: 'triangle', vol: 0.22 });
  nz(0.1, 400, 400, o, { type: 'lowpass', vol: 0.2 });
}
/** L-04 an empty spin: a low square puff. */
export function emptySpin(o) { t(110, 90, 0.15, o, { type: 'square', vol: 0.07 }); }
/**
 * L-05 the near miss's riser: a square 150 to 600 Hz over `o.sec` (column 3's slow stop in real seconds, src/cues.js;
 * 0.7 without it) and two 55 Hz heartbeat drums, the second 3/7 of the way in (0.3 s of 0.7).
 */
export function nearMissRiser(o) {
  const sec = Math.max(0.05, o?.sec ?? 0.7);
  t(150, 600, sec, o, { type: 'square', vol: 0.06 });
  [0, (0.3 / 0.7) * sec].forEach((d) => t(55, 55, 0.14, { ...o, at: (o?.at ?? 0) + d }, { vol: 0.3 }));
}
/** L-06 the near miss fails: a triangle D5 to G#4. */
export function nearMissFail(o) { t(587.33, 415.3, 0.5, o, { type: 'triangle', vol: 0.15 }); }
/** L-07 a framed cell counts (`o.k`): a short square, C5 up two semitones for each. */
export function countTick(o) { const f = 523.25 * 2 ** ((2 * (o?.k ?? 0)) / 12); t(f, f, 0.08, o, { type: 'square', vol: 0.06 }); }
/** L-08 the orbs leave: noise swept 400 to 2000 Hz over 0.3 s. */
export function orbWhoosh(o) { nz(0.3, 400, 2000, o, { q: 1.2, vol: 0.14 }); }
/** L-09 the merged orb flies: a sine 500 to 1400 Hz over `o.sec`, its flight in real seconds (src/cues.js; 0.45 without it). */
export function orbFly(o) { t(500, 1400, Math.max(0.05, o?.sec ?? 0.45), o, { vol: 0.1 }); }
/** L-10 the soldier lands (`o.level` 1-3): a square arpeggio of 2 / 3 / 4 notes and a low boom. */
export function summonLand(o) {
  const level = Math.min(3, Math.max(1, o?.level ?? 1));
  [523.25, 659.25, 783.99, 1046.5].slice(0, level + 1).forEach((f, k) => t(f, f, 0.14, { ...o, at: (o?.at ?? 0) + k * 0.07 }, { type: 'square', vol: 0.07 }));
  t(80, 40, 0.35, o, { vol: 0.3 });
  nz(0.25, 200, 200, o, { type: 'lowpass', vol: 0.15 });
}
/** L-11 level 3: a 7-note rising arpeggio over 1.2 s and a sawtooth chord. */
export function levelThree(o) {
  [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, k) => t(f, f, 0.2, { ...o, at: (o?.at ?? 0) + k * 0.1 }, { type: 'triangle', vol: 0.1 }));
  [130.81, 196, 261.63].forEach((f) => t(f, f, 1.2, o, { type: 'sawtooth', vol: 0.05 }));
}
/** L-12 a crystal win's banner: 55 Hz for 1 s and three slightly detuned sawtooth notes in a dark chord. */
export function crystalFeature(o) {
  t(55, 55, 1, o, { vol: 0.3 });
  [[110, 0.99], [130.81, 1.01], [164.81, 1]].forEach(([f, d]) => t(f * d, f * d, 1, o, { type: 'sawtooth', vol: 0.06 }));
}

// The big win (decision 18), same { at, pitch } options.
/** A big win's count tick: a short high square blip. */
export function bigWinTick(o) { t(1568, 1568, 0.035, o, { type: 'square', vol: 0.035 }); }
/** A big win's tier-up (`o.tier` 0-3): a rising square fanfare and a bright chord, a whole tone higher per tier. */
export function bigWinTier(o) {
  const up = 2 ** ((2 * Math.min(3, Math.max(0, o?.tier ?? 0))) / 12);
  const at = o?.at ?? 0;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => t(f * up, f * up, 0.12, { ...o, at: at + k * 0.08 }, { type: 'square', vol: 0.06 }));
  [523.25, 659.25, 783.99].forEach((f) => t(f * up, f * up, 0.7, { ...o, at: at + 0.32 }, { type: 'triangle', vol: 0.07 }));
  nz(0.4, 5000, 9000, { ...o, at: at + 0.32 }, { type: 'highpass', vol: 0.04 });
}

// The Feature result, same { at, pitch } options.
/** A row of the result pops in: a short square pop falling a fifth and a soft click. */
export function resultRow(o) { t(660, 440, 0.07, o, { type: 'square', vol: 0.06 }); nz(0.03, 2500, 2500, o, { vol: 0.04 }); }
/** A step of the Giant's Treasure flip: a dry high tick. */
export function treasureFlip(o) { t(1760, 1760, 0.025, o, { type: 'square', vol: 0.035 }); }
/** The treasure settles: a bright chime (a major triad up to the octave, ringing on). */
export function treasureSettle(o) {
  const at = o?.at ?? 0;
  [1046.5, 1318.5, 1568, 2093].forEach((f, k) => t(f, f, 0.5, { ...o, at: at + k * 0.04 }, { vol: 0.07 }));
  nz(0.3, 7000, 10000, o, { type: 'highpass', vol: 0.03 });
}
/** COLLECT appears: a soft bell (a sine and its fifth above the octave, fading slowly). */
export function collect(o) {
  t(880, 880, 1.2, o, { vol: 0.08 });
  t(1318.5, 1318.5, 0.9, o, { vol: 0.03 });
}

// MAX WIN (a capped round), same { at, pitch } options.
/** "MAX WIN" slams down: a low boom falling to a sub, and a crash of noise. */
export function maxWinSlam(o) {
  t(90, 30, 0.9, o, { vol: 0.35 });
  t(180, 45, 0.5, o, { type: 'sawtooth', vol: 0.08 });
  nz(0.7, 5000, 600, o, { vol: 0.2 });
  nz(0.5, 300, 120, o, { type: 'lowpass', vol: 0.22 });
}
/** MAX WIN's count tick: a short square blip that rises an octave over the count (`o.k` 0..1). */
export function maxWinCount(o) {
  const f = 1046.5 * 2 ** Math.min(1, Math.max(0, o?.k ?? 0));
  t(f, f, 0.04, o, { type: 'square', vol: 0.04 });
}
/** MAX WIN reached: a fanfare (C major up to C6, then a held chord over a low C) and a bright shimmer. */
export function maxWinDone(o) {
  const at = o?.at ?? 0;
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, k) => t(f, f, 0.14, { ...o, at: at + k * 0.09 }, { type: 'square', vol: 0.07 }));
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => t(f, f, 1.4, { ...o, at: at + 0.45 }, { type: 'triangle', vol: 0.07 }));
  t(65.41, 65.41, 1.4, { ...o, at: at + 0.45 }, { type: 'sawtooth', vol: 0.06 });
  nz(0.9, 6000, 10000, { ...o, at: at + 0.45 }, { type: 'highpass', vol: 0.05 });
}
/** Thunder with a lightning step's bolts: a crack of noise and a low rumble rolling off. */
export function thunder(o) {
  nz(0.12, 3000, 1500, o, { vol: 0.12 });
  nz(0.9, 400, 90, { ...o, at: (o?.at ?? 0) + 0.04 }, { type: 'lowpass', vol: 0.16 });
}

// The enhancement wheel and the soldier's power-up (Part 3 Task 8), same { at, pitch } options.
/** A stud step while the wheel turns: a short, dry click. */
export function wheelTick(o) { t(2200, 1800, 0.025, o, { type: 'square', vol: 0.03 }); nz(0.02, 3000, 3000, o, { vol: 0.03 }); }
/** A ring stops (`o.ring` 0 the outer, 1 the inner, a little lower): a heavy wooden thunk and a short ring. */
export function wheelStop(o) {
  const f = o?.ring ? 0.85 : 1;
  t(120 * f, 50 * f, 0.25, o, { vol: 0.3 });
  nz(0.12, 400 * f, 150 * f, o, { type: 'lowpass', vol: 0.2 });
  t(660 * f, 660 * f, 0.12, o, { type: 'square', vol: 0.04 });
}
/** A token drops in: a falling whoosh over `o.sec`, its drop in real seconds (src/cues.js; 0.55 without it). */
export function tokenIn(o) { nz(Math.max(0.05, o?.sec ?? 0.55), 4000, 900, o, { q: 1.5, vol: 0.08 }); }
/** A token reaches the soldier (`o.k` 0-2): a bright rising chime, a major third higher for each, over a soft boom. */
export function powerUp(o) {
  const up = 2 ** ((4 * Math.min(2, Math.max(0, o?.k ?? 0))) / 12);
  const at = o?.at ?? 0;
  [523.25, 783.99, 1046.5].forEach((f, k) => t(f * up, f * up * 1.02, 0.2, { ...o, at: at + k * 0.05 }, { type: 'triangle', vol: 0.08 }));
  t(90, 45, 0.3, o, { vol: 0.2 });
  nz(0.3, 2000, 6000, o, { type: 'highpass', vol: 0.03 });
}
/** READY FOR BATTLE: a brass call rising G C E G, then a held chord over a low G. */
export function readyFanfare(o) {
  const at = o?.at ?? 0;
  [392, 523.25, 659.25, 783.99].forEach((f, k) => t(f, f, 0.14, { ...o, at: at + k * 0.1 }, { type: 'sawtooth', vol: 0.06 }));
  [523.25, 659.25, 783.99].forEach((f) => t(f, f, 0.9, { ...o, at: at + 0.4 }, { type: 'square', vol: 0.04 }));
  t(98, 98, 0.9, { ...o, at: at + 0.4 }, { type: 'sawtooth', vol: 0.06 });
}
