// Review Focus 4: a long round plays smoothly at 4×, and Skip in the middle of Feature Spin lands on the end banner.
// Usage (with `npm run dev` running; source tools/env.sh first): node tools/perf-check.mjs [base=http://localhost:5178]
// 1. Finds the longest seeded round that enters Feature Spin from a chest (tools/force-round.mjs) and loads it in
//    local mode with ?speed=4&force=..., presses Spin, and checks the page plays exactly that script.
// 2. Samples requestAnimationFrame deltas for 5 s from the start, then 3 s inside Feature Spin: each median must be
//    ≤ 33 ms.
// 3. Waits until Feature Spin is under way, presses Skip (window.__legion.skip()), and checks that onDone got the end
//    state with end.total and that the last frame drawn is the end beat held at t = 1 (the total banner).
// Saves shots/perf-skip-end-844x390.png. Prints PASS/FAIL per check; exits 1 on any FAIL.
import { chromium } from 'playwright';
import { findRound } from './force-round.mjs';
import { PACE } from '../src/playback.js';

const base = process.argv[2] ?? 'http://localhost:5178';
const SAMPLE_MS = 5000;
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failed++; };

const { seed, events, force } = findRound('long');
const enter = events.findIndex(e => e.e === 'enterFeature');
const exit = events.findIndex((e, i) => i > enter && e.e === 'exitFeature');
const end = events.at(-1);
console.log(`round: seed ${seed}, ${events.length} beats, Feature Spin ${enter}..${exit}, end.total ${end.total}`);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
// networkidle: the dev server's client can reload a fresh page once, just after it connects
await page.goto(`${base}/?speed=4&force=${encodeURIComponent(force)}`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__legion && window.__legion.balanceShown != null && !window.__legion.busy, null, { timeout: 15000 });
await page.click('#spin-btn');
await page.waitForFunction(() => window.__legion?.playing === true, null, { timeout: 15000 });

const shown = await page.evaluate(() => window.__legion.events);
check(JSON.stringify(shown) === JSON.stringify(events), `the page plays the forced script (${shown.length} beats)`);
check(shown.some(e => e.e === 'enterFeature'), 'the round enters Feature Spin');
check(await page.evaluate(() => window.__legion.speed) === 4, 'speed is 4×');

/** requestAnimationFrame deltas over `ms`, in the page. */
const sample = ms => page.evaluate(ms => new Promise(resolve => {
  const out = [];
  let last = null;
  const stop = performance.now() + ms;
  const step = ts => {
    if (last !== null) out.push(ts - last);
    last = ts;
    if (ts < stop) requestAnimationFrame(step); else resolve(out);
  };
  requestAnimationFrame(step);
}), ms);
async function measure(label, ms) {
  const deltas = await sample(ms);
  const sorted = deltas.slice().sort((a, b) => a - b);
  const q = f => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))];
  const median = q(0.5);
  const at = await page.evaluate(() => ({ playing: window.__legion.playing, index: window.__legion.index }));
  console.log(`rAF ${label}: ${deltas.length} frames in ${ms} ms; median ${median.toFixed(1)} ms, p95 ${q(0.95).toFixed(1)} ms, max ${sorted.at(-1).toFixed(1)} ms; now at beat ${at.index}`);
  check(at.playing, `${label}: still playing when sampling stopped`);
  check(median <= 33, `${label}: median frame delta ${median.toFixed(1)} ms ≤ 33 ms`);
  return at;
}
await measure('forest', SAMPLE_MS);
// And again once Feature Spin is under way (hell, embers and the Feature Spin soldiers).
await page.waitForFunction(a => window.__legion.index > a, enter, { timeout: 75000 * PACE }); // rounds play PACE times their beat ms
const inHell = await measure('Feature Spin', 3000);
check(inHell.index > enter && inHell.index < exit, 'the second sample ran inside Feature Spin');

// Skip in the middle of Feature Spin.
await page.waitForFunction(([a, b]) => window.__legion.index > a + 3 && window.__legion.index < b - 3, [enter, exit], { timeout: 75000 * PACE });
const before = await page.evaluate(() => {
  const L = window.__legion;
  const r = { index: L.index, world: L.state.world, playing: L.playing };
  L.skip();
  return r;
});
console.log(`skipped at beat ${before.index} (${events[before.index].e}), world ${before.world}`);
check(before.playing && before.world === 'feature' && before.index > enter && before.index < exit, 'Skip pressed mid-Feature Spin');
await page.waitForTimeout(300);
const after = await page.evaluate(() => {
  const L = window.__legion;
  const [state, beat, t] = L.frame;
  return { done: L.done, playing: L.playing, endTotal: L.endState?.total, frameTotal: state?.total, beat: beat?.e, beatTotal: beat?.total, t, win: document.querySelector('#win b').textContent };
});
check(after.done && !after.playing, 'onDone fired and playback stopped');
check(after.endTotal === end.total, `the end state's total is end.total (${after.endTotal} = ${end.total})`);
check(after.beat === 'end' && after.t === 1 && after.beatTotal === end.total && after.frameTotal === end.total, 'the last frame is the end banner with end.total');
const frames = await page.evaluate(() => window.__legion.frames);
await page.waitForTimeout(500);
check(await page.evaluate(() => window.__legion.frames) === frames, 'no frames drawn after Skip');
await page.screenshot({ path: 'shots/perf-skip-end-844x390.png' });
console.log('shots/perf-skip-end-844x390.png');
check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join('; ') : ''}`);

await browser.close();
process.exit(failed ? 1 : 0);
