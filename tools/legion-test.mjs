// Browser checks of the local game, with draws forced through ?force= (src/local-backend.js forcedDraw):
// - a forced win: the balance shows start − bet until the round ends, then start − bet + win (Review Focus 1);
// - reload during playback: the unseen round replays, no new spin, the balance right throughout (Review Focus 2);
// - reload after the end: no replay, the idle board with the last result line;
// - Auto 10 with a Feature Spin forced on spin 2: it stops after spin 2 with "Stopped: Feature Spin" (Review Focus 3);
// - while a round plays the Spin button is STOP (its press skips; never a spin) and the keys start nothing;
// - also: Auto waits while the tab is hidden; a failed spin shows an error line, re-enables Spin and stops Auto,
//   with no unhandled rejection; a refunded spin plays nothing and nets zero; History replays watch-only, and an
//   older row says "Replay not kept"; the keys; the Paytable; the top-up (and its failure); a failed load;
// - no overflow at 320×568, 390×844 and 844×390, in the widest state (Auto running Spin as ■ STOP over "Auto · 100"), and
//   with a long line and a stop note; screenshots saved as shots/game-*.png. (game-line-*.png show the refund line and
//   the error note on purpose: the check writes the longest line there is into #line. Every round that enters Feature
//   Spin is checked for the real thing first: not refunded, and no error line.)
// - V7.2 (rounds from tools/force-round.mjs): the Boss fight (the Lord falls) and its failure, each played to the end
//   (sounds, balance) and held on its coffin, Boss and end beats with ?beat= (the scene state and the canvas text,
//   shots/game-boss-*.png and game-bossfail-*.png); a V6.1 Feature Spin round watched from History plays out.
//   Every group but the Manual Battle ones runs with the harness's auto-picker (open(…, { autoBattle })): an init script
//   that clicks Auto Battle whenever the dialog shows and records where it asked (window.__battleAsked), so no round
//   that reaches the Lord unskipped waits on the dialog; the played V7.2 rounds check it asked on each boss beat.
// - Auto / Manual Battle (the boss round at 4×): the dialog before the Lord rises, Manual Battle's Strike (Space, Enter,
//   a tap), Skip (the S key) while held, Auto Battle, an Auto run (no dialog), a reload mid-fight (asked again), the tab hidden
//   during the choice, the 10 s default (the battle clock moved ahead: __legion.advanceBattle); the dialog placed over
//   the lane at three sizes. Shots: shots/game-battle-dialog-390x844.png, shots/game-strike-844x390.png.
// - the cabinet's lever at three sizes: a tap on it is a paid spin (start − bet, then + payout), nothing mid-round,
//   between Auto rounds or while a Strike is pending; the reels beat swings it (not under reduced motion). Shots:
//   shots/game-cabinet-{320x568,390x844,844x390}.png, shots/game-cabinet-boss-320x568.png mid-Boss fight, and
//   shots/game-{hp,total}-labels-390x844.png (the HP labels, and with the Total banner).
// - the layout checks also keep the line off the stats bar and the reels, and the lever's target 44×44 and out of the
//   battle window.
// - the SPIN button (FX Part 2): the demo's round pixel button (a pixelated canvas), idle gold with its pixel glow
//   breathing; while a round plays "■" over "STOP", grey and enabled, its press skipping the round; in a Manual fight
//   Strike, never STOP; the WIN box rolling up to the win over 700 ms (class rolling); reduced motion: no breathing, the
//   win at once; the 400 ms guard after each change of role (a second tap on SPIN, a double click, a late tap on STOP). Shots: shots/spin-btn-{idle,stop}-{390x844,844x390}.png.
// - the hit feel (FX Part 1), at 390×844 and 844×390: forced rounds (tools/force-round.mjs counter, crit, chest,
//   stage, feature, woundedHeal, boss) held on one beat with ?beat=, then drawn at a ms into it with
//   __legion.show(n, ms / beatMs(playbackBeats(events)[n])) and checked on that frame's canvas texts: a hit's −n, the crit's
//   "CRIT!", the counter's −n, the kill's reward, the stage banner and the boss banner (their three lines,
//   Part 3 Task 6), each chest's flight (heal, gold,
//   Feature) and landing, the white trail (the monster's new HP, as "hp / max") and a heal's pale-green gain on a wounded
//   soldier (the healed HP over its summon HP); at 320×568 the type lines over both heads. Shots: shots/fx-<name>-<size>.png.
// - the spin (FX Part 2) at 390×844, 320×568 and 844×390: reels beats drawn with __legion.draw and read back as pixels:
//   a nudge (down and up) one cell off just before 1300 ms and landed at its end, a near miss at 1500 ms (column 3's purple frame, the
//   dark edges) and 3000 ms (NO FEATURE, the crystals grey), a crystal win at its banner (purple frames, the tier
//   banner), the same frame drawn twice identical, an empty spin's end with no dim left. Shots: shots/spin-*-<size>.png.
// - the summon (FX Part 2, R6) at 390×844, 320×568 and 844×390, drawn with __legion.draw: a Heavy Armour level 2 summon's
//   winning cells framed in gold and its "HEAVY ARMOUR LV2 SUMMONED!" in a gold box inside the window, off the symbols,
//   the lever and the Spin button; mid-flight the light both inside and outside the window's rectangle in one frame (pixels
//   near white or its blue, changed from the frame before the merge); the same frame twice identical; a stored no-line
//   board (four Infantry) framed, then four orbs; a level 3 landing's letterbox (dark rows at the inside's top and
//   bottom) and its "LV3 KNIGHT · ALL NINE!" banner. Shots: shots/summon-*-<size>.png.
// - the owner's art (Art A), at a phone's pixel ratio (deviceScaleFactor 3) at 390×844, 844×390 and 320×568: each
//   state drawn with __legion.draw(state, beat, t) on the ?mode=local page (window.__texts cleared first), the reels
//   [0, 1, 2, 0, 1, 2, 3, 4, 5]: per monster tier T, its Lv4 (soldier type (T − 1) % 3 at level 1, config (T − 1)·5)
//   and Lv8 (level 3, config (T − 1)·5 + 4) with their pictures and the monster's line; the three Armored Giants
//   (feature world, featureTier T, a Knight L3, the giant at half its HP) with S.giantBar(T) and its "hp / max", their
//   heights printed in fighter heights (at most 2.6, under the stats bar, 2.0 unless pressed up under the boss meter,
//   never under 1.8, and 389–411 device px at 844×390; 320×568 is exempt from the 1.8 and pinned to 1.40–1.49); each
//   chest's beat after its kill (dropped) at t = 0.42 (mid-way through its opening). Shots:
//   shots/art-<name>-<size>.png (tier<T>-lv4, tier<T>-lv8, giant<T>, chest-heal, chest-gold, chest-feature).
// - Part 2's shots at deviceScaleFactor 3, 390×844 and 844×390: shots/part2-<name>-<size>.png (nudge-before/-after,
//   nearmiss-framed/-grey, r7-banner, l1/l2/l3-framed/-flight/-landing, spin-btn-idle/-stop).
// - Part 3's big win (tools/force-round.mjs bigWin) on the full-screen overlay: a tap over SPIN (mouse and finger) jumps
//   the count to its end and the next ends the round, never reaching SPIN (one spin saved); S skips; ?beat=<end> and
//   __legion.show(<end>) (the player's beats) draw it at three sizes (shots/bigwin-<size>.png); Auto goes on after it
//   with the overlay hidden. The tap guard: the quick tap after the one that ended the round, on the lever, starts no
//   paid spin, and the one after the wheel lets go, on STOP, does not end the Feature Spin; S still does.
// - Part 3's MAX WIN and Review Focus 3: STOP in the middle of the big win's count, and the S key in the middle of MAX
//   WIN's (a synthetic capped round: the forced big-win round with its end capped at 5,000×, as backend.spin answers
//   it), both at 2× with Auto on: the round lands on its end (the final total), WIN and the balance are right, seen()
//   is asked once and the overlay hides; Auto goes on after the big win, stops after MAX WIN (≥ 100×), and the next
//   round starts with no overlay. ?beat=<end> draws MAX WIN at three sizes (shots/maxwin-<size>.png).
// - Task 4b, the speed button speeds up only the battle: the big-win round at 4×, each beat's real length read from
//   the frames (its progress t against performance.now()): the spin and the big win take their 1× real time (± a
//   frame), each hit a quarter of its 1× time.
// - Part 3's shots at deviceScaleFactor 3 (390×844, 844×390 and 320×568), each a forced round held with ?beat= and
//   drawn with __legion.show(n, t) at a moment of src/playback.js's timelines, the clock stopped: every one checks its
//   words (each inside the screen, or the battle window) and a colour, a place or a size read off that frame. Shots:
//   shots/part3-<screen>-<phase>-<size>.png: bigwin-{big,mega,epic,legendary,final}, maxwin-{slam,end} (the synthetic
//   capped round), result-{cleared,failed}, kill-{popped,flight,total}, giant-{hit,crit}, banner-{new-tier,stronger,boss},
//   wheel-{spinning,result}, power-{atk,hp,legion,legion-up,ready}, walk-{monster,meet}, and the page's own buy-{cards,selected}.
// Run with the dev server up: npm run dev, then  source tools/env.sh && node tools/legion-test.mjs [base]
// Prints PASS/FAIL per check and exits 1 if any check failed.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { coins, mult } from '../src/format.js';
import { BATTLE_BEATS, beatMs, beatSpeed, bigWinPlan, bigWinUps, featureBannerMs, MAXWIN, playbackBeats, powerPlan, readBoard, realMs, rewardPlan, stateAt, summonMoments, tapMarks, TL, walkOf } from '../src/playback.js';
import { S } from '../src/strings.js';
import { ROLE_GUARD_MS } from '../src/ui.js';
import { findRound, normalCrit, popupKill, woundedHeal } from './force-round.mjs';
import { featureForce, percent, soldierRange } from '../src/game.js';
import { PAY_UNIT, PPM, RULES } from '../server/legion-rules.ts';
import { ASSETS } from '../src/assets.js';

const base = process.argv[2] ?? 'http://localhost:5178';
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${detail}`}`); if (!ok) failed++; };

const START = 100_000_000; // cents: 1,000,000 demo coins
const BET = 100;
const SAVE_KEY = 'undead-legion-local-v2';
const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };
// Openings (rules.opening walked in order): 0 is Infantry L1 (its first monster is always one it kills in one hit, so
// the round wins); Feature Spin tier 1 follows the soldier bands (featureForce); the last ppm is blank (pays nothing).
const WIN = 'opening:0';
const FEATURE = featureForce(RULES, 1);
const BLANK = `opening:${PPM - 1}`;

async function open(params = '', size = PORTRAIT, { autoBattle = true, scale = 1, touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: scale, hasTouch: touch });
  // The harness's auto-picker (not the product's): each frame, if the Auto / Manual Battle dialog shows, record where
  // the round is held and click Auto Battle.
  if (autoBattle) {
    await ctx.addInitScript(() => {
      window.__battleAsked = [];
      const pick = () => {
        const d = document.getElementById('battle-dialog');
        const L = window.__legion;
        if (d && L && !d.hidden) {
          window.__battleAsked.push({ index: L.index, beat: L.frame[1]?.e, t: L.frame[2], held: L.held, shown: d.getClientRects().length > 0 });
          document.getElementById('battle-auto').click();
        }
        requestAnimationFrame(pick);
      };
      requestAnimationFrame(pick);
    });
  }
  // Records unhandled rejections, and lets a check pretend the tab is hidden (document.hidden from window.__hide).
  await ctx.addInitScript(() => {
    window.__rejections = [];
    addEventListener('unhandledrejection', (e) => window.__rejections.push(String(e.reason?.message ?? e.reason)));
    window.__hide = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hide });
    // Every string drawn on a canvas, so a check can tell which banners and labels the scene drew.
    window.__texts = new Set();
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (str, ...rest) { window.__texts.add(String(str)); return fillText.call(this, str, ...rest); };
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // networkidle: the dev server's client can reload a fresh page once, just after it connects
  await page.goto(`${base}/?${params}`, { waitUntil: 'networkidle' });
  await ready(page);
  return { ctx, page, errors };
}
const ready = (page) => page.waitForFunction(() => window.__legion && window.__legion.balanceShown != null && !window.__legion.busy);
const text = (page, sel) => page.$eval(sel, (el) => el.textContent.trim());
const balanceText = (page) => text(page, '#balance b');
/** WIN, once it has rolled up to the round's win (ui.js showWin). */
const winText = async (page) => { await page.waitForSelector('#win:not(.rolling)', { state: 'attached' }); return text(page, '#win b'); };
const save = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)) ?? { spins: [] }, SAVE_KEY);
const hook = (page) => page.evaluate(() => {
  const L = window.__legion;
  return { playing: L.playing, done: L.done, index: L.index, spin: L.spin, seen: L.seen, seenCount: L.seenCount, auto: L.auto,
    line: L.line, busy: L.busy, sounds: L.sounds.slice(), balanceShown: L.balanceShown };
});
const disabled = (page, sel) => page.$eval(sel, (el) => el.disabled);
/** The Spin button: its words, state and look (the breathing animation, its palette's top colour). */
const spinLook = (page) => page.$eval('#spin-btn', (b) => {
  // The face canvas's pixels down its middle column at 35 % (the top band) and 80 % of its height (the bottom band).
  const face = b.querySelector('canvas.spin-face');
  const px = (y) => {
    const d = face.getContext('2d').getImageData(face.width >> 1, Math.floor(face.height * y), 1, 1).data;
    return `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };
  const glow = b.querySelector('canvas.spin-glow');
  return { name: b.querySelector('.act-name').textContent, price: b.querySelector('.act-price').textContent, disabled: b.disabled,
    stop: b.classList.contains('stop'), label: b.getAttribute('aria-label'), animation: getComputedStyle(glow).animationName,
    glow: getComputedStyle(glow).display !== 'none', top: px(0.35), bottom: px(0.8), pixelated: getComputedStyle(face).imageRendering === 'pixelated',
    radius: getComputedStyle(b).borderTopLeftRadius };
});
/**
 * Every frame of #win from now until `ms` after the round stopped playing: { t (ms, page clock), text, rolling }, and
 * `end`, the first frame on which the round no longer played.
 */
const winFrames = (page, ms = 1300) => page.evaluate((ms) => new Promise((resolve) => {
  const out = [];
  let end = null;
  const step = (now) => {
    const w = document.getElementById('win');
    out.push({ t: now, text: w.querySelector('b').textContent, rolling: w.classList.contains('rolling') });
    if (!window.__legion.playing && end == null) end = now;
    if (end != null && now - end > ms) return resolve({ end, out });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}), ms);
const amount = (text) => Number(text.replaceAll(',', ''));
/**
 * Presses the Spin button while it reads STOP (a round playing): the round skips to its end. Both helpers wait out
 * the button's 400 ms guard after a change of role (class settling), during which it ignores presses. A short round
 * (4×) can end within the guard: then there is nothing to stop, and pressStop resolves false without a press.
 */
const pressStop = (page) => page.evaluate(() => new Promise((resolve) => {
  const step = () => {
    const b = document.getElementById('spin-btn');
    if (!window.__legion.playing) return resolve(false);
    if (b.classList.contains('stop') && !b.classList.contains('settling')) {
      b.click();
      return resolve(true);
    }
    requestAnimationFrame(step);
  };
  step();
}));
/** Presses the Spin button (Spin, or Strike in a Manual fight) once its guard has passed. */
const pressSpin = (page) => page.click('#spin-btn:not(.settling)');
/** The "round couldn't be played" banner and the other error lines: none may show after a round that played. */
const ERROR_LINES = [S.refunded, S.spinFailed, S.seenFailed, S.loadFailed, S.stopped.error];
const errorBanner = (h) => (h.spin?.refunded ? 'refunded' : ERROR_LINES.find((x) => h.line.includes(x)) ?? null);
const drawnTexts = (page) => page.evaluate(() => [...window.__texts]);
const settled = (page, n = 1) => page.waitForFunction((n) => window.__legion.seenCount >= n && !window.__legion.playing, n);
/**
 * The cabinet's lever, in page px from the scene's layout: its knob's centre at rest and pulled down (the knob's
 * centre is at art (71, 17) at rest and (71, 61) pulled, from the cabinet's art origin).
 */
const leverAt = (page) => page.evaluate(() => {
  const m = document.getElementById('main').getBoundingClientRect();
  const { art } = window.__legion.layout;
  return { rest: { x: m.left + art.x + 71 * art.r, y: m.top + art.y + 17 * art.r }, down: { x: m.left + art.x + 71 * art.r, y: m.top + art.y + 61 * art.r } };
});
const clickLever = async (page) => { const { rest } = await leverAt(page); await page.mouse.click(rest.x, rest.y); };
/**
 * The canvas pixel at a page point: 'ruby' (the lever's knob, ready: src/sprites.js leverKnob, lit or not), 'stone'
 * (its knob, off: leverKnobOff's blue-grey), else its rgb. The cabinet's warm iron round the knob is neither.
 */
const pixelAt = (page, at) => page.evaluate(({ x, y }) => {
  const c = document.getElementById('scene');
  const r = c.getBoundingClientRect();
  const k = c.width / r.width;
  const [R, G, B] = c.getContext('2d').getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data;
  if (R > 150 && R > G + 50 && R > B + 50) return 'ruby';
  return R > 60 && B >= R && B >= G && Math.abs(R - G) < 20 && B - R < 40 ? 'stone' : `rgb(${R},${G},${B})`;
}, at);
/** Whether the Auto / Manual Battle dialog shows. */
const dialogShown = (page) => page.$eval('#battle-dialog', (el) => !el.hidden && el.getClientRects().length > 0);
/**
 * Waits (up to `timeout`) until n rounds have settled, the auto-picker answering the dialog. Returns each time it
 * asked on this page: { index, beat (the held beat's event name), t, held, shown (the dialog visible) }.
 */
async function playThrough(page, n = 1, timeout = 90_000) {
  await page.waitForFunction((n) => window.__legion.seenCount >= n && !window.__legion.playing, n, { timeout });
  return page.evaluate(() => (window.__battleAsked ?? []).slice());
}

/**
 * Runs a group of checks on a fresh page (fresh storage); a throw is a FAIL line, not the end of the run.
 * `autoBattle` false: no auto-picker (the groups that check the dialog themselves). `scale`: the device pixel ratio.
 */
async function group(name, params, fn, size, { autoBattle = true, scale = 1, touch = false } = {}) {
  const o = await open(params, size, { autoBattle, scale, touch });
  try { await fn(o); } catch (e) { check(name, false, e.message.split('\n')[0]); }
  const rejections = await o.page.evaluate(() => window.__rejections).catch(() => []);
  check(`${name}: no page errors or unhandled rejections`, !o.errors.length && !rejections.length, [...o.errors, ...rejections].join('; '));
  await o.ctx.close();
}

// ---------- 1. A forced win: the payout held back until the end (Review Focus 1); Spin is STOP during playback ----------
await group('forced win', `force=${WIN}&speed=2`, async ({ page }) => {
  check('starts at 1,000,000 demo coins, WIN placeholder', await balanceText(page) === coins(START) && await winText(page) === S.placeholder,
    `${await balanceText(page)} / ${await winText(page)}`);
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing);
  // Every frame while it plays: the balance, WIN and the Spin button; Space and Enter pressed mid-round too (the round's
  // start took the focus off the button, so they reach the page: they neither spin nor skip).
  const samplesP = page.evaluate(() => new Promise((resolve) => {
    const out = [];
    const step = () => {
      if (window.__legion.playing) {
        out.push({ bal: document.querySelector('#balance b').textContent, win: document.querySelector('#win b').textContent,
          stop: document.getElementById('spin-btn').classList.contains('stop') && !document.getElementById('spin-btn').disabled });
        requestAnimationFrame(step);
      } else resolve(out);
    };
    step();
  }));
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  const samples = await samplesP;
  await settled(page);
  const h = await hook(page);
  const payout = h.spin.payout;
  check('the round wins (Infantry L1 opening)', payout > 0 && h.spin.opening?.kind === 'soldier', JSON.stringify(h.spin.opening));
  check(`while playing (${samples.length} frames) the balance shows start − bet and WIN the placeholder`,
    samples.length > 20 && samples.every((x) => x.bal === coins(START - BET) && x.win === S.placeholder),
    JSON.stringify(samples.find((x) => x.bal !== coins(START - BET) || x.win !== S.placeholder)));
  check('Spin is STOP (enabled, to skip) on every frame of the playback', samples.every((x) => x.stop));
  check('after the end: balance start − bet + win, WIN the payout', await balanceText(page) === coins(START - BET + payout) && await winText(page) === coins(payout),
    `${await balanceText(page)} / ${await winText(page)}, payout ${payout}`);
  // A payout under the bet is "Won back" (no jingle): the result line is judged against the cost.
  const wins = payout >= BET;
  check('the result line and the jingle', h.line === (wins ? S.won(coins(payout)) : S.wonBack(coins(payout))) && h.sounds.includes('jingle') === wins && h.sounds.includes('hit'), `${h.line} ${h.sounds}`);
  const sv = await save(page);
  check('Space and Enter during playback started no spin; seen after the end', sv.spins.length === 1 && sv.spins[0].seenAt != null, `${sv.spins.length} spins`);
  check('Spin enabled again, no longer STOP', !(await disabled(page, '#spin-btn')) && !(await spinLook(page)).stop && (await spinLook(page)).name === S.spin);
  await page.screenshot({ path: 'shots/game-win-390x844.png' });
});

// ---------- 2 and 3. Reload during playback, then after the end (Review Focus 2) ----------
await group('reload', `force=${WIN}&speed=1`, async ({ page }) => {
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing && window.__legion.index >= 3);
  const first = await hook(page);
  const before = await save(page);
  check('mid-round: one spin saved, not seen yet', before.spins.length === 1 && before.spins[0].seenAt == null);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__legion?.spin);
  const h = await hook(page);
  check('the reload replays the same spin from the start', h.spin.id === first.spin.id && h.playing && h.line === S.replaying, `${h.spin?.id} ${h.line}`);
  check('the replay shows start − bet and WIN the placeholder', await balanceText(page) === coins(START - BET) && await winText(page) === S.placeholder,
    await balanceText(page));
  const mid = await save(page);
  check('no new spin and no new charge; not seen during the replay', mid.spins.length === 1 && mid.nextId === 2 && mid.balance === before.balance && mid.spins[0].seenAt == null,
    JSON.stringify({ n: mid.spins.length, bal: mid.balance }));
  await page.screenshot({ path: 'shots/game-replay-844x390.png' });
  await pressStop(page);
  await settled(page);
  const payout = first.spin.payout;
  check('after STOP: start − bet + win, and seen', await balanceText(page) === coins(START - BET + payout) && (await save(page)).spins[0].seenAt != null,
    await balanceText(page));

  // Reload after the end: no replay.
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  await page.waitForTimeout(300);
  const after = await hook(page);
  check('reload after the end: no replay, no banner', after.spin === null && !after.playing && after.line !== S.replaying, `${after.line}`);
  check('reload after the end: the balance and the last result line', await balanceText(page) === coins(START - BET + payout) && after.line === (payout >= BET ? S.won(coins(payout)) : S.wonBack(coins(payout)))
    && await winText(page) === coins(payout), `${await balanceText(page)} ${after.line}`);
  check('reload after the end: still one spin', (await save(page)).spins.length === 1);
}, LANDSCAPE);

// ---------- The local-mode Feature Spin test triggers in the Auto menu ----------
await group('Feature Spin test triggers', 'speed=4', async ({ page }) => {
  await page.click('#auto-btn');
  await page.waitForSelector('#auto-menu:not([hidden])');
  const labels = await page.$$eval('#auto-menu button[data-test]', (bs) => bs.map((b) => b.textContent.trim()));
  check('the Auto menu offers Tier 1, Tier 2, Tier 3 and From a chest', JSON.stringify(labels) === JSON.stringify([1, 2, 3, 'chest'].map(S.featureTest)), labels.join(', '));
  await page.screenshot({ path: 'shots/game-feature-test-menu-390x844.png' });
  await page.click('#auto-menu button[data-test="3"]');
  await page.waitForFunction(() => window.__legion.playing);
  await pressStop(page);
  await settled(page, 1);
  let h = await hook(page);
  check('Tier 3: the round opens on Feature Spin tier 3', h.spin.opening?.kind === 'feature' && h.spin.opening.tier === 3
    && h.spin.events.some((e) => e.e === 'enterFeature' && e.tier === 3), JSON.stringify(h.spin.opening));
  check('Tier 3: it costs the bet like any spin', await balanceText(page) === coins(START - BET + h.spin.payout), await balanceText(page));
  check('Tier 3: played, with no "couldn\'t be played" banner or error line', !errorBanner(h), errorBanner(h));
  await page.click('#auto-btn');
  await page.click('#auto-menu button[data-test="chest"]');
  await page.waitForFunction(() => window.__legion.playing);
  await pressStop(page);
  await settled(page, 2);
  h = await hook(page);
  const ev = h.spin.events.map((e) => e.e);
  check('From a chest: a soldier opening whose first kill drops the chest into Feature Spin', h.spin.opening?.kind === 'soldier'
    && ev.indexOf('featureChest') > ev.indexOf('kill') && ev.indexOf('kill') > 0 && ev.includes('enterFeature'), ev.slice(0, 10).join(' '));
  check('From a chest: played, with no "couldn\'t be played" banner or error line', !errorBanner(h), errorBanner(h));
  check('Auto stays off after a test trigger', h.auto === null && await text(page, '#auto-btn') === S.auto);
});

// ---------- 4. Auto 10, Feature Spin forced on spin 2 (Review Focus 3) ----------
await group('auto stops on Feature Spin', `force=${BLANK},${FEATURE}&speed=4`, async ({ page }) => {
  await page.click('#auto-btn');
  await page.click('#auto-menu button[data-n="10"]');
  await page.waitForFunction(() => window.__legion.playing);
  check('one stop button: Spin is ■ STOP over Auto · 10, the Auto button off', await text(page, '#spin-btn .act-price') === S.autoLeft(10) && (await spinLook(page)).stop && await disabled(page, '#auto-btn'),
    await text(page, '#auto-btn'));
  // Spin 2 is the Feature Spin; skip into its end once it is under way.
  await page.waitForFunction(() => window.__legion.seenCount >= 1 && window.__legion.playing);
  check('spin 2 started by itself, Auto · 9', await text(page, '#spin-btn .act-price') === S.autoLeft(9), await text(page, '#auto-btn'));
  await page.waitForFunction(() => window.__legion.index > 3);
  await page.keyboard.press('s'); // (the stop button would end Auto: S skips the round alone)
  await settled(page, 2);
  await page.waitForTimeout(800);
  const h = await hook(page);
  const sv = await save(page);
  check('stopped after spin 2: exactly 2 spins saved', sv.spins.length === 2 && h.auto === null, `${sv.spins.length} spins`);
  check('spin 2 entered Feature Spin', h.spin.events.some((e) => e.e === 'enterFeature'));
  check('spin 2 played: no "couldn\'t be played" banner or error line', !errorBanner(h), errorBanner(h));
  check('the line says "Stopped: Feature Spin"', h.line.includes(S.stopped.feature), h.line);
  check('Auto is back, Spin enabled', await text(page, '#auto-btn') === S.auto && !(await disabled(page, '#spin-btn')));
  await page.screenshot({ path: 'shots/game-auto-stopped-390x844.png' });
});

// ---------- Auto waits while the tab is hidden ----------
await group('auto waits while hidden', `force=${BLANK},${BLANK},${BLANK}&speed=4`, async ({ page }) => {
  await page.click('#auto-btn');
  await page.click('#auto-menu button[data-n="10"]');
  await page.waitForFunction(() => window.__legion.playing);
  await page.evaluate(() => { window.__hide = true; });
  await settled(page, 1);
  await page.waitForTimeout(1200);
  const h = await hook(page);
  check('hidden: no next spin, Auto still on with its count', (await save(page)).spins.length === 1 && h.auto?.left === 10, JSON.stringify(h.auto));
  await clickLever(page);
  await page.waitForTimeout(400);
  check('between two Auto rounds the lever is off (a stone knob) and a tap on it starts no spin',
    (await save(page)).spins.length === 1 && !(await page.evaluate(() => window.__legion.lever)) && await pixelAt(page, (await leverAt(page)).rest) === 'stone',
    `${(await save(page)).spins.length} spins`);
  await page.evaluate(() => { window.__hide = false; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => window.__legion.seenCount >= 2 || window.__legion.playing);
  check('shown again: the next spin starts', (await save(page)).spins.length === 2 && (await hook(page)).auto?.left === 9);
  await page.click('#spin-btn'); // ends Auto
  await settled(page, 2);
  check('Stop: Auto off, says so', (await hook(page)).auto === null && (await hook(page)).line.includes(S.stopped.user), (await hook(page)).line);
});


// ---------- The pixel face held back: the game waits for it (8 s at most), and one that comes later is drawn in ----------
/** Reloads the page with the pixel face's file answered after `hold` ms. */
async function reloadWithLateFace(page, hold) {
  await page.route('**/*.ttf', async (route) => { await new Promise((r) => setTimeout(r, hold)); await route.continue().catch(() => {}); });
  await page.reload({ waitUntil: 'commit' });
}
/** The stats bar's pixels as one string (its "TOTAL" and number are in the pixel face). */
const barPixels = (page) => page.evaluate(() => {
  const { bar } = window.__legion.layout, k = devicePixelRatio;
  const d = document.getElementById('scene').getContext('2d').getImageData(Math.round(bar.x * k), Math.round(bar.y * k), Math.round(bar.w * k), Math.round(bar.h * k)).data;
  return d.join();
});
const faceIn = () => document.fonts.check('16px Jersey');
await group('the pixel face comes 2.5 s late', '', async ({ page }) => {
  await reloadWithLateFace(page, 2500);
  const face = await page.waitForFunction(() => window.__legion && { in: document.fonts.check('16px Jersey') }).then((h) => h.jsonValue());
  check('the game waits for the pixel face before it starts', face.in, JSON.stringify(face));
});
await group('the pixel face comes after the game stopped waiting', '', async ({ page }) => {
  await reloadWithLateFace(page, 11_000);
  await ready(page);
  const early = await page.evaluate(faceIn);
  const before = await barPixels(page);
  await page.waitForFunction(faceIn);
  await page.waitForTimeout(300);
  const after = await barPixels(page);
  await page.evaluate(() => window.__legion.draw(...window.__legion.frame));
  check('the game starts without it after 8 s, and the idle board is drawn again in it as it arrives', !early && after !== before && after === await barPixels(page),
    JSON.stringify({ early, changed: after !== before, asDrawnNow: after === await barPixels(page) }));
});

// ---------- errors ----------
await group('a failed spin', `speed=4`, async ({ page }) => {
  await page.evaluate(() => {
    const b = window.__legion.backend;
    b.realSpin = b.spin;
    b.spin = () => Promise.reject(Object.assign(new Error('offline'), { code: 'network' }));
  });
  await pressSpin(page);
  await page.waitForFunction(() => !window.__legion.busy);
  await page.waitForTimeout(100);
  let h = await hook(page);
  check('shows the error line and re-enables Spin', h.line === S.spinFailed && !(await disabled(page, '#spin-btn')) && await balanceText(page) === coins(START), h.line);
  await page.click('#auto-btn');
  await page.click('#auto-menu button[data-n="25"]');
  await page.waitForTimeout(300);
  h = await hook(page);
  check('Auto stops with "error"', h.auto === null && h.line.includes(S.stopped.error) && await text(page, '#auto-btn') === S.auto, h.line);
  // seen failing after a round: an error line, and Spin still works
  await page.evaluate(() => {
    const b = window.__legion.backend;
    b.spin = b.realSpin;
    b.seen = () => Promise.reject(new Error('offline'));
  });
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing);
  await pressStop(page);
  await settled(page, 1);
  h = await hook(page);
  check('a failed seen shows its error line; Spin enabled', h.line === S.seenFailed && !(await disabled(page, '#spin-btn')), h.line);
  await page.screenshot({ path: 'shots/game-error-320x568.png' });
}, { width: 320, height: 568 });

// ---------- a refunded spin ----------
await group('a refunded spin', '', async ({ page }) => {
  await page.evaluate(() => {
    const b = window.__legion.backend;
    b.spin = async ({ bet }) => ({ spin: { id: 77, bet, opening: null, total: 0, normal: 0, feature: 0, capped: false, kills: 0, payout: bet,
      status: 'settled', seenAt: null, createdAt: Date.now(), refunded: true, events: [] }, balance: 100_000_000 });
    b.seen = async () => ({ spin: {} });
  });
  const frames = await page.evaluate(() => window.__legion.frames);
  await pressSpin(page);
  await settled(page, 1);
  const h = await hook(page);
  check('plays nothing, shows the refund line, nets zero', h.line === S.refunded && await balanceText(page) === coins(START)
    && await page.evaluate(() => window.__legion.frames) === frames && !h.sounds.includes('jingle') && await winText(page) === coins(0),
    `${h.line} ${await balanceText(page)} ${await winText(page)}`);
});

// ---------- History: watch-only replays; older rows ----------
await group('history', `force=${WIN}&speed=4`, async ({ page }) => {
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing);
  // Opened mid-round: the round on screen shows no result.
  await page.click('#drawer-btn');
  await page.click('#hist-btn');
  await page.waitForSelector('.history tbody tr');
  const midRow = await page.$eval('.history tbody tr', (tr) => tr.textContent);
  check('History mid-round hides the round\'s result', midRow.includes(S.inPlay) && !midRow.includes('×'), midRow);
  await page.keyboard.press('Escape');
  check('Esc closes the panel and does not skip', await page.$eval('#modal', (m) => m.hidden) && (await hook(page)).playing);
  await pressStop(page);
  await settled(page, 1);
  // An old spin whose events are no longer kept, added to the save.
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.spins.unshift({ id: 0, key: 'oldoldold', bet: 200, opening: { kind: 'blank' }, total: 0, normal: 0, feature: 0, capped: false, kills: 0,
      payout: 0, refunded: false, status: 'settled', seenAt: 1, createdAt: Date.now() - 86_400_000 });
    localStorage.setItem(k, JSON.stringify(s));
  }, SAVE_KEY);
  const before = await save(page);
  const bal = await balanceText(page);
  const win = await winText(page);
  await page.click('#drawer-btn');
  await page.click('#hist-btn');
  await page.waitForSelector('.history tbody tr.tap');
  const rows = await page.$$eval('.history tbody tr', (trs) => trs.map((tr) => tr.textContent));
  const sp = before.spins.at(-1);
  check('rows: time, bet, opening, multiplier, win', rows.length === 2 && rows[0].includes(S.soldierOpening(S.soldiers[0], 1)) && rows[0].includes(mult(sp.total))
    && rows[0].includes(coins(sp.payout)) && rows[1].includes(S.blankOpening), rows.join(' | '));
  await page.screenshot({ path: 'shots/game-history-390x844.png' });
  await page.click('.history tbody tr[data-id="0"]');
  await page.waitForSelector('.history tr.detail');
  check('an older row says "Replay not kept"', (await text(page, '.history tr.detail')) === S.replayNotKept);
  await page.click(`.history tbody tr[data-id="${sp.id}"]`);
  await page.waitForFunction(() => window.__legion.playing);
  let h = await hook(page);
  check('a recent row replays watch-only', h.spin.id === sp.id && h.line === S.watching && await page.$eval('#modal', (m) => m.hidden), h.line);
  check('watching: balance and WIN unchanged, Spin is STOP', await balanceText(page) === bal && await winText(page) === win && (await spinLook(page)).stop);
  await pressStop(page);
  await page.waitForFunction(() => !window.__legion.playing);
  await page.waitForTimeout(300);
  h = await hook(page);
  const after = await save(page);
  check('after watching: no money, no seen, no new spin', await balanceText(page) === bal && after.balance === before.balance && after.spins.length === before.spins.length
    && h.seenCount === 1 && h.line === S.replayEnd(mult(sp.total)), `${h.line} ${h.seenCount}`);
});

// ---------- keys, bet, speed, mute, paytable ----------
await group('controls', `force=${BLANK},${BLANK}&speed=1`, async ({ page }) => {
  await page.click('#bet-up');
  await page.click('#bet-up');
  check('bet + twice: 3', await text(page, '#bet b') === coins(300) && await page.evaluate(() => localStorage.getItem('undead-legion-bet-v1')) === '300');
  await page.click('#bet-down');
  check('bet −: 2', await text(page, '#bet b') === coins(200));
  for (let k = 0; k < 15 && !(await disabled(page, '#bet-down')); k++) await page.click('#bet-down');
  check('bet clamped at 1, − disabled', await text(page, '#bet b') === coins(100) && await disabled(page, '#bet-down'));
  await page.keyboard.press('2');
  check('key 2: speed 2× (saved)', await text(page, '#speed-btn') === S.speeds[1] && await page.evaluate(() => localStorage.getItem('undead-legion-speed-v1')) === '2');
  await page.click('#speed-btn');
  check('the speed button cycles to 4×', await text(page, '#speed-btn') === S.speeds[2] && (await hook(page)).playing === false);
  await page.keyboard.press('Control+Space');
  await page.waitForTimeout(200);
  check('Ctrl+Space does not spin', (await save(page)).spins.length === 0);
  await page.locator('body').focus();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__legion.playing);
  check('Space spins when idle', (await save(page)).spins.length === 1);
  await page.keyboard.press('s');
  await settled(page, 1);
  check('S skips', !(await hook(page)).playing && (await hook(page)).done);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__legion.playing);
  await page.keyboard.press('Escape');
  await settled(page, 2);
  check('Enter spins, Esc skips', (await save(page)).spins.length === 2);
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing);
  await page.keyboard.press('s');
  await settled(page, 3);
  check('S skips right after a mouse click on Spin', (await save(page)).spins.length === 3 && !(await hook(page)).playing);
  await page.click('#mute-btn');
  check('Mute toggles and is saved', await page.$eval('#mute-btn', (b) => b.getAttribute('aria-pressed')) === 'true'
    && await page.evaluate(() => localStorage.getItem('undead-legion-mute-v1')) === '1');
  await page.click('#drawer-btn');
  await page.click('#pay-btn');
  const body = await text(page, '#modal .modal-body');
  check('Paytable: odds, soldiers, monsters, chests and rules', body.includes(percent(RULES.opening.soldier[0][0])) && body.includes(percent(RULES.chests.featurePpm.normal)) && body.includes(S.soldiers[2])
    && body.includes(mult(RULES.monsters.feature[24].pay * 100)) && body.includes(mult(RULES.maxWin * 100)) && body.includes(S.ptRules), body.slice(0, 80));
  await page.screenshot({ path: 'shots/game-paytable-390x844.png' });
});

// ---------- layout: no overflow at three sizes, widest state ----------
/** Every visible control inside the viewport, none clipped, none overlapping; the document doesn't scroll; the line clear of the reels. */
const layoutProblems = (page) => page.evaluate(() => {
  const vw = innerWidth, vh = innerHeight;
  const bad = [];
  const doc = document.documentElement;
  if (doc.scrollWidth > vw || doc.scrollHeight > vh || document.body.scrollHeight > vh) bad.push(`document scrolls ${doc.scrollWidth}x${doc.scrollHeight}`);
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]');
  const name = (el) => el.id || el.className || el.tagName;
  const els = [...document.querySelectorAll('#topbar *, #controls *, #line, #line span')].filter(shown);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) bad.push(`${name(el)} outside the viewport`);
    if (el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 1) bad.push(`${name(el)} clipped (${el.scrollWidth} > ${el.clientWidth})`);
  }
  const controls = [...document.querySelectorAll('#topbar button, #topbar a, #controls .stat, #controls button, #controls .auto-wrap, #logo, #line')]
    .filter((el) => shown(el) && !el.closest('.auto-menu'));
  const boxes = controls.filter((el) => !el.closest('.stat.bet') || el.classList.contains('stat')).map((el) => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, ra] = boxes[i];
      const [b, rb] = boxes[j];
      if (a.contains(b) || b.contains(a)) continue;
      if (ra.left < rb.right - 0.5 && rb.left < ra.right - 0.5 && ra.top < rb.bottom - 0.5 && rb.top < ra.bottom - 0.5) bad.push(`${name(a)} overlaps ${name(b)}`);
    }
  }
  const main = document.getElementById('main').getBoundingClientRect();
  if (main.height < 150) bad.push(`scene only ${main.height}px tall`);
  // Boxes from the scene's layout, in page px.
  const L = window.__legion.layout;
  const page = (b) => ({ left: main.left + b.x, top: main.top + b.y, right: main.left + b.x + b.w, bottom: main.top + b.y + b.h });
  const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const line = document.getElementById('line');
  if (shown(line)) {
    const r = line.getBoundingClientRect();
    if (r.top < main.top - 0.5 || r.bottom > main.bottom + 0.5 || r.left < 0 || r.right > vw) bad.push('the line leaves the scene');
    if (hit(r, page(L.reels))) bad.push('the line covers the reels');
    if (hit(r, page(L.bar))) bad.push("the line covers the battle window's stats bar");
  }
  // The lever: a 44×44 target, clear of the battle window.
  if (L.lever.w < 44 - 0.5 || L.lever.h < 44 - 0.5) bad.push(`the lever's target only ${L.lever.w}x${L.lever.h}`);
  if (hit(page(L.lever), page(L.window))) bad.push("the lever's target reaches into the battle window");
  return bad;
});

for (const size of [{ width: 320, height: 568 }, PORTRAIT, LANDSCAPE]) {
  const tag = `${size.width}x${size.height}`;
  await group(`layout ${tag}`, `force=${WIN},${FEATURE}&speed=1`, async ({ page }) => {
    let bad = await layoutProblems(page);
    check(`${tag}: no overflow when idle`, bad.length === 0, bad.join('; '));
    await page.click('#auto-btn');
    await page.waitForSelector('#auto-menu:not([hidden])');
    bad = await layoutProblems(page);
    const menu = await page.$eval('#auto-menu', (m) => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0; });
    check(`${tag}: the Auto picker fits`, menu && bad.length === 0, bad.join('; '));
    await page.click('#auto-menu button[data-n="100"]');
    await page.waitForFunction(() => window.__legion.playing && window.__legion.index >= 2);
    bad = await layoutProblems(page);
    check(`${tag}: no overflow while Auto plays (■ STOP over Auto · 100)`, bad.length === 0 && await text(page, '#spin-btn .act-price') === S.autoLeft(100) && (await spinLook(page)).stop, bad.join('; '));
    await page.screenshot({ path: `shots/game-auto-${tag}.png` });
    // A long line with a note: spin 2 is the Feature Spin, so Auto stops with a note under the result line.
    await page.keyboard.press('s'); // (S skips the round and Auto goes on; the stop button would end Auto)
    await page.waitForFunction(() => window.__legion.seenCount >= 1 && window.__legion.playing);
    await page.waitForFunction(() => window.__legion.index >= 2);
    await page.keyboard.press('s');
    await settled(page, 2);
    await page.waitForFunction(() => window.__legion.auto === null);
    const fh = await hook(page);
    check(`${tag}: the Feature Spin round played, with no "couldn't be played" banner or error line (before the check writes one)`,
      fh.spin.events.some((e) => e.e === 'enterFeature') && !errorBanner(fh), errorBanner(fh) ?? 'no Feature Spin');
    // The longest line there is (a refund) with a stop note.
    await page.evaluate(([text, note]) => {
      const el = document.getElementById('line');
      el.querySelector('.line-text').textContent = text;
      el.querySelector('.line-note').textContent = note;
      el.querySelector('.line-note').hidden = false;
      el.hidden = false;
      dispatchEvent(new Event('resize'));
    }, [S.refunded, S.stopped.error]);
    await page.setViewportSize({ width: size.width, height: size.height - 1 });
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    bad = await layoutProblems(page);
    check(`${tag}: no overflow with the longest line and a stop note`, bad.length === 0, bad.join('; '));
    await page.screenshot({ path: `shots/game-line-${tag}.png` });
  }, size);
}

// ---------- The SPIN button turns into STOP while a round plays (Skip's job); the WIN box rolls (FX Part 2) ----------
await group('the SPIN button and the WIN box', `force=${WIN},${WIN},${WIN},${WIN},${WIN}&speed=1`, async ({ page }) => {
  let b = await spinLook(page);
  check('idle: SPIN with its cost, the demo\'s round pixel button in gold (pixelated canvas, two bands), its pixel glow breathing',
    b.name === S.spin && b.price === S.spinCost(coins(BET)) && !b.disabled && !b.stop && b.pixelated
    && b.top === '#ffd04a' && b.bottom === '#d8601a' && b.glow && b.animation === 'breathe', JSON.stringify(b));
  await page.screenshot({ path: 'shots/spin-btn-idle-390x844.png' });
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing && window.__legion.index >= 1);
  b = await spinLook(page);
  check('while a round plays the spin button is STOP and skips: "■" over "STOP", grey, enabled, not breathing',
    b.stop && b.name === S.stopMark && b.price === S.stop && b.label === S.stop && !b.disabled && b.top === '#a89fb8' && b.bottom === '#3a2e52' && !b.glow, JSON.stringify(b));
  await page.screenshot({ path: 'shots/spin-btn-stop-390x844.png' });
  const framesP = winFrames(page);
  const index = (await hook(page)).index;
  const pressed = await pressStop(page);
  const { end, out } = await framesP;
  let h = await hook(page);
  check('while a round plays the spin button is STOP and skips: its press ends the round at once, no new spin, the win paid',
    pressed && index < h.spin.events.length - 3 && !h.playing && h.done && (await save(page)).spins.length === 1 && await balanceText(page) === coins(START - BET + h.spin.payout),
    JSON.stringify({ pressed, index, beats: h.spin.events.length, playing: h.playing, done: h.done }));
  b = await spinLook(page);
  check('after the round: SPIN again', b.name === S.spin && !b.stop && b.label === null, JSON.stringify(b));
  // The roll: from the first frame showing an amount, rolling from about 0 up to the win, for 700 ms, then the win.
  const payout = h.spin.payout;
  const shown = out.filter((f) => f.t >= end && f.text !== S.placeholder);
  const rolled = shown.filter((f) => f.rolling);
  const last = rolled.at(-1);
  const after = shown.find((f) => last && f.t > last.t);
  const ms = after ? after.t - shown[0].t : NaN;
  const nums = rolled.map((f) => amount(f.text));
  check('the WIN box rolls from 0 to the win over 700 ms (rolling class, rising, then the win)', payout > 0 && rolled.length > 20 && shown[0].rolling
    && nums[0] <= payout / 100 / 4 && nums.every((n, i) => i === 0 || n >= nums[i - 1]) && nums.every((n) => n <= payout / 100)
    && ms >= 690 && ms <= 820 && !after.rolling && after.text === coins(payout) && shown.slice(shown.indexOf(after)).every((f) => !f.rolling && f.text === coins(payout)),
    JSON.stringify({ payout, ms, first: shown[0], last, after, n: rolled.length }));
  await page.screenshot({ path: 'shots/spin-btn-idle-after-390x844.png' });
  // Reduced motion: no breathing, and the win at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(100);
  b = await spinLook(page);
  check('reduced motion: the idle SPIN does not breathe', b.name === S.spin && b.glow && b.animation === 'none', JSON.stringify(b));
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing && window.__legion.index >= 1);
  const rmP = winFrames(page, 900);
  await pressStop(page);
  const rm = await rmP;
  h = await hook(page);
  const rmShown = rm.out.filter((f) => f.t >= rm.end && f.text !== S.placeholder);
  check('the WIN box shows the win at once under reduced motion (no roll)', h.spin.payout > 0 && rmShown.length > 10
    && rmShown.every((f) => !f.rolling && f.text === coins(h.spin.payout)), JSON.stringify({ payout: h.spin.payout, first: rmShown[0] }));
  await page.emulateMedia({ reducedMotion: null });
  // The 400 ms guard: a tap never changes meaning under the finger. A second tap on SPIN, right as it turns into
  // STOP, does not skip; a double click does not either.
  await page.waitForSelector('#spin-btn:not(.settling):not([disabled])');
  const second = await page.evaluate(async () => {
    const L = window.__legion;
    const btn = document.getElementById('spin-btn');
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    btn.click();
    while (!btn.classList.contains('stop')) await frame();
    btn.click(); // the second tap, on the frame STOP shows
    await new Promise((r) => setTimeout(r, 150));
    return { playing: L.playing, settling: btn.classList.contains('settling') };
  });
  check('a second tap within 400 ms of SPIN does not skip: the round still plays, the button settling', second.playing && second.settling, JSON.stringify(second));
  await pressStop(page);
  await settled(page, 3);
  await page.waitForSelector('#spin-btn:not(.settling):not([disabled])');
  await page.dblclick('#spin-btn');
  await page.waitForTimeout(150);
  check('a double click on SPIN starts one round and does not skip it', (await hook(page)).playing && (await save(page)).spins.length === 4, `${(await save(page)).spins.length} spins`);
  // A late tap on STOP, as the round ends and it turns back into SPIN, starts no paid spin.
  const late = await page.evaluate(async () => {
    const L = window.__legion;
    const btn = document.getElementById('spin-btn');
    const id = L.spin.id;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
    while (L.playing || btn.disabled) await new Promise((r) => requestAnimationFrame(r));
    btn.click();
    await new Promise((r) => setTimeout(r, 150));
    return { started: L.playing || L.busy || L.spin.id !== id, name: btn.querySelector('.act-name').textContent };
  });
  check('a late tap on STOP, within 400 ms of it turning back into SPIN, starts no paid spin', !late.started && (await save(page)).spins.length === 4, JSON.stringify(late));
  await page.waitForSelector('#spin-btn:not(.settling)');
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing);
  check('past the guard SPIN spins again', (await save(page)).spins.length === 5);
  await pressStop(page);
  await settled(page, 5);
});
for (const size of [LANDSCAPE]) {
  await group('the SPIN button 844x390', `force=${WIN}&speed=1`, async ({ page }) => {
    await page.screenshot({ path: 'shots/spin-btn-idle-844x390.png' });
    await pressSpin(page);
    await page.waitForFunction(() => window.__legion.playing && window.__legion.index >= 1);
    const b = await spinLook(page);
    const bad = await layoutProblems(page);
    check('844x390: STOP fits on the Spin button, nothing overflows', b.stop && bad.length === 0, `${JSON.stringify(b)} ${bad.join('; ')}`);
    await page.screenshot({ path: 'shots/spin-btn-stop-844x390.png' });
    await pressStop(page);
    await settled(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'shots/spin-btn-roll-844x390.png' });
  }, size);
}

// ---------- the cabinet's lever: a paid spin like Spin's; nothing while a round plays ----------
for (const size of [{ width: 320, height: 568 }, PORTRAIT, LANDSCAPE]) {
  const tag = `${size.width}x${size.height}`;
  await group(`the lever ${tag}`, `force=${WIN}&speed=2`, async ({ page }) => {
    const at = await leverAt(page);
    check(`${tag}: idle, the lever can be pulled: a ruby knob at the top`, await page.evaluate(() => window.__legion.lever) && await pixelAt(page, at.rest) === 'ruby',
      await pixelAt(page, at.rest));
    await page.mouse.click(at.rest.x, at.rest.y);
    await page.waitForFunction(() => window.__legion.playing);
    check(`${tag}: a tap on the lever starts a paid spin: the balance shows start − bet, the knob turns to stone`, await balanceText(page) === coins(START - BET)
      && !(await page.evaluate(() => window.__legion.lever)), await balanceText(page));
    await page.waitForFunction(() => window.__legion.index >= 2);
    await page.mouse.click(at.rest.x, at.rest.y); // mid-round: nothing
    await page.keyboard.press('Space');
    await settled(page);
    const h = await hook(page);
    const sv = await save(page);
    check(`${tag}: a tap on the lever mid-round started nothing; the round played from its reels beat`, sv.spins.length === 1 && h.spin.events[0].e === 'reels', `${sv.spins.length} spins`);
    check(`${tag}: after the end: start − bet + payout, WIN the payout, the lever ready again`, await balanceText(page) === coins(START - BET + h.spin.payout)
      && await winText(page) === coins(h.spin.payout) && await page.evaluate(() => window.__legion.lever) && await pixelAt(page, at.rest) === 'ruby',
      `${await balanceText(page)}, payout ${h.spin.payout}`);
    await page.screenshot({ path: `shots/game-cabinet-${tag}.png` });
    if (tag === '390x844') {
      // Mid-fight on the round's last hit, then its end: the fighters' HP labels and the Total banner, apart.
      const last = h.spin.events.length - 1;
      await page.evaluate((i) => window.__legion.show(i, 0.5), h.spin.events.map((e) => e.e).lastIndexOf('hit'));
      await page.screenshot({ path: `shots/game-hp-labels-${tag}.png` });
      await page.evaluate((i) => window.__legion.show(i, 0.5), last);
      await page.screenshot({ path: `shots/game-total-labels-${tag}.png` });
    }
    // The reels beat swings it: drawn at TL.spin.lever's end (150 ms) the knob is down by the ledge, gone from the top;
    // under reduced motion it stays up.
    const down = TL.spin.lever[1] / beatMs(h.spin.events[0]);
    await page.evaluate((t) => window.__legion.show(0, t), down);
    const swung = [await pixelAt(page, at.down), await pixelAt(page, at.rest)];
    check(`${tag}: the reels beat pulls the lever down (its knob by the ledge at 150 ms)`, swung[0] === 'ruby' && !['ruby', 'stone'].includes(swung[1]), JSON.stringify(swung));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate((t) => window.__legion.show(0, t), down);
    const still = [await pixelAt(page, at.down), await pixelAt(page, at.rest)];
    check(`${tag}: reduced motion: the lever doesn't swing (its knob stays at the top)`, !['ruby', 'stone'].includes(still[0]) && ['ruby', 'stone'].includes(still[1]), JSON.stringify(still));
    await page.emulateMedia({ reducedMotion: null });
    // A second pull, as Spin would: another paid spin.
    await page.evaluate(() => window.__legion.show(...window.__legion.frame));
    await page.mouse.click(at.rest.x, at.rest.y);
    await page.waitForFunction(() => window.__legion.playing);
    check(`${tag}: the lever pulled again starts the next spin`, (await save(page)).spins.length === 2);
    await pressStop(page);
    await settled(page, 2);
  }, size);
}

// ---------- Buy Feature: BUY beside Spin in the bottom panel, its dialog, buying, and the rules switching it off ----------
const RULES_KEY = 'undead-legion-test-rules-v2';
const BUY = RULES.buyFeature;
const RANGES = [1, 2, 3].map((t) => soldierRange(RULES, t));
const visible = (page, sel) => page.$eval(sel, (el) => el.getClientRects().length > 0 && !el.closest('[hidden]')).catch(() => false);
/** BUY's box in the bottom panel: inside the viewport, at least 44px tall, right after Spin on its row, overlapping neither Spin nor anything else. */
const buyBox = (page) => page.$eval('#buy-btn', (el) => {
  const r = el.getBoundingClientRect();
  const spin = document.getElementById('spin-btn').getBoundingClientRect();
  const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  return { height: r.height, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    inPanel: !!el.closest('#controls'), afterSpin: el.previousElementSibling?.id === 'spin-btn' && r.left >= spin.right - 0.5 && r.left - spin.right <= 12
      && Math.abs((r.top + r.bottom) / 2 - (spin.top + spin.bottom) / 2) <= 2,
    onSpin: hit(r, spin), price: el.querySelector('.act-price').textContent };
});
for (const size of [{ width: 320, height: 568 }, PORTRAIT, LANDSCAPE]) {
  const tag = `${size.width}x${size.height}`;
  await group(`Buy Feature ${tag}`, 'speed=4', async ({ page }) => {
    const b = await buyBox(page);
    const placed = (x) => x.inside && x.inPanel && x.afterSpin && x.height >= 44 && !x.onSpin;
    check(`${tag}: BUY shows in the bottom panel right after Spin, inside the viewport, 44px tall`, await visible(page, '#buy-btn') && placed(b), JSON.stringify(b));
    check(`${tag}: BUY shows the cheapest tier's cost at bet 1`, b.price === S.buyFrom(coins(BET * Math.min(...BUY.price))), b.price);
    const bad = await layoutProblems(page);
    check(`${tag}: with BUY shown nothing overflows or overlaps`, bad.length === 0, bad.join('; '));
    // The same place on the idle board after a round (a random one: if it reaches the Lord, Auto Battle is picked).
    await pressSpin(page);
    await playThrough(page, 1);
    await page.waitForTimeout(300);
    const after = await buyBox(page);
    check(`${tag}: after a round BUY is still right after Spin`, placed(after) && await visible(page, '#buy-btn'), JSON.stringify(after));
    await page.screenshot({ path: `shots/game-buy-btn-${tag}.png` });
  }, size);
}
await group('Buy Feature', 'speed=4', async ({ page }) => {
  check('BUY shows and is enabled when idle', await visible(page, '#buy-btn') && !(await disabled(page, '#buy-btn')));
  await page.click('#buy-btn');
  await page.waitForSelector('#modal:not([hidden]) .buy-row');
  const rows = await page.$$eval('.buy-row', (rs) => rs.map((r) => [r.classList.contains('buy-card'), r.querySelector('.buy-tier').textContent, r.querySelector('.buy-price').textContent, r.querySelector('.buy-cost').textContent,
    [...r.querySelectorAll('.buy-line')].map((l) => l.textContent), r.querySelector('img.buy-art')?.getAttribute('src')?.includes('boss-')]));
  check('the dialog lists three cards: tier, soldiers, kills to boss, reward, price and cost at bet 1', JSON.stringify(rows)
    === JSON.stringify(BUY.price.map((p, k) => [true, S.buyCardTier(k + 1), S.buyPrice(p), S.buyCost(coins(BET * p)),
      [S.buySoldiers(RANGES[k]), S.buyKills(RULES.boss.quota[k]), S.buyReward(RULES.boss.prize[k])], true])), JSON.stringify(rows));
  check('the dialog shows the title and the note, and no RTP', await text(page, '#modal-title') === S.buyModalTitle && (await text(page, '#modal .modal-body')).includes(S.buyNote)
    && !/RTP/i.test(await text(page, '#modal .modal-body')));
  await page.screenshot({ path: 'shots/game-buy-390x844.png' });
  await page.click('.buy-go[data-tier="2"]');
  check('Buy closes the dialog', !(await visible(page, '#modal')));
  await page.waitForFunction(() => window.__legion.playing);
  check('BUY stays in place but is disabled while the round plays', await visible(page, '#buy-btn') && await disabled(page, '#buy-btn'));
  await pressStop(page);
  await settled(page, 1);
  const h = await hook(page);
  const soldiers = h.spin.events.filter((e) => e.e === 'summon').length;
  check('tier 2: a tier-2 Feature Spin with at least its smallest soldier count (a chest can bring more)', h.spin.buy === 2 && h.spin.opening?.kind === 'feature' && h.spin.opening.tier === 2 && soldiers >= RANGES[1].min,
    JSON.stringify({ buy: h.spin.buy, opening: h.spin.opening, soldiers }));
  check('it took the cost: 248 coins at bet 1 less the payout', await balanceText(page) === coins(START - BET * BUY.price[1] + h.spin.payout), await balanceText(page));
  check('the bought round played: no "couldn\'t be played" banner or error line', !errorBanner(h), errorBanner(h));
  check('BUY is back once the round has settled', await visible(page, '#buy-btn') && !(await disabled(page, '#buy-btn')));
  // History: a watched round hides BUY.
  await page.click('#drawer-btn');
  await page.click('#hist-btn');
  await page.waitForSelector('.history tr.tap');
  await page.click('.history tr.tap');
  await page.waitForFunction(() => window.__legion.playing);
  check('BUY is disabled while a history round is watched', await visible(page, '#buy-btn') && await disabled(page, '#buy-btn'));
  await pressStop(page);
  await page.waitForFunction(() => !window.__legion.playing);
  await page.waitForTimeout(200);
  check('BUY is enabled again after watching', await visible(page, '#buy-btn') && !(await disabled(page, '#buy-btn')));
});
await group('Buy Feature: a balance of 200 coins', '', async ({ page }) => {
  const low = 200 * 100;
  await page.evaluate(([k, bal]) => localStorage.setItem(k, JSON.stringify({ v: 1, balance: bal, nextId: 1, spins: [] })), [SAVE_KEY, low]);
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  await page.click('#buy-btn');
  await page.waitForSelector('.buy-row');
  const off = await page.$$eval('.buy-go', (bs) => bs.map((b) => b.disabled));
  check('tier 1 can be bought; tier 2 and 3 are disabled', JSON.stringify(off) === JSON.stringify(BUY.price.map((p) => BET * p > low)) && !off[0] && off[1] && off[2], JSON.stringify(off));
});
await group('Buy Feature: rules without it', '', async ({ page }) => {
  check('with the default rules BUY shows', await visible(page, '#buy-btn'));
  await page.evaluate(([k, rules]) => localStorage.setItem(k, JSON.stringify({ ...rules, buyFeature: { ...rules.buyFeature, enabled: false } })), [RULES_KEY, RULES]);
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  check('rules with Buy Feature switched off hide BUY', !(await visible(page, '#buy-btn')));
});

await group('Buy Feature: the rules change while its dialog is open', '', async ({ page, ctx }) => {
  const other = await ctx.newPage(); // another tab of the same origin: its localStorage writes reach this page as storage events
  await other.goto(`${base}/?scene=forest`, { waitUntil: 'networkidle' });
  const saveRules = (rules) => other.evaluate(([k, r]) => localStorage.setItem(k, JSON.stringify(r)), [RULES_KEY, rules]);
  const noSpin = async () => (await save(page)).spins.length === 0 && await balanceText(page) === coins(START);
  // Buy Feature switched off while the dialog is open: the press says so and buys nothing
  await page.click('#buy-btn');
  await page.waitForSelector('.buy-row');
  await saveRules({ ...RULES, buyFeature: { ...RULES.buyFeature, enabled: false } });
  await page.waitForSelector('#buy-btn', { state: 'hidden', timeout: 5000 }).catch(() => {});
  await page.click('.buy-go[data-tier="1"]');
  await page.waitForTimeout(300);
  check('switched off while the dialog was open: the press shows the Buy Feature off line and buys nothing', (await hook(page)).line === S.buyOff && await noSpin(), (await hook(page)).line);
  // the price changed while the dialog showed the old one
  await saveRules({ ...RULES, buyFeature: { ...RULES.buyFeature, price: [BUY.price[0] + 5, BUY.price[1], BUY.price[2]] } });
  await page.waitForSelector('#buy-btn:not([hidden])');
  await page.click('#buy-btn');
  await page.waitForSelector('.buy-row');
  await saveRules({ ...RULES, buyFeature: { ...RULES.buyFeature, price: [BUY.price[0] + 10, BUY.price[1], BUY.price[2]] } });
  await page.waitForFunction(() => !window.__legion.busy);
  await page.waitForTimeout(300);
  await page.click('.buy-go[data-tier="1"]');
  await page.waitForTimeout(300);
  check('the price changed while the dialog was open: the press says so and buys nothing', (await hook(page)).line === S.priceChanged && await noSpin(), (await hook(page)).line);
  await other.close();
});
await group('Buy Feature: a buy that got no answer', 'speed=4', async ({ page }) => {
  await page.evaluate(() => {
    const b = window.__legion.backend;
    b.realSpin = b.spin;
    b.spin = () => Promise.reject(Object.assign(new Error('offline'), { code: 'network' }));
  });
  await page.click('#buy-btn');
  await page.waitForSelector('.buy-row');
  await page.click('.buy-go[data-tier="2"]');
  await page.waitForFunction(() => !window.__legion.busy);
  const note = await page.$eval('#line .line-note', (el) => (el.hidden ? '' : el.textContent.trim()));
  check('the failure line notes the pending buy', (await hook(page)).line.startsWith(S.spinFailed) && note === S.buyPending(2), `${(await hook(page)).line} / ${note}`);
  check('BUY is disabled while the buy waits to be resent', await visible(page, '#buy-btn') && await disabled(page, '#buy-btn'));
  await page.evaluate(() => { const b = window.__legion.backend; b.spin = b.realSpin; });
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.playing);
  await pressStop(page);
  await settled(page, 1);
  const sp = (await save(page)).spins;
  check('Spin resends the buy: one tier-2 buy at its price, BUY enabled again', sp.length === 1 && sp[0].buy === 2 && sp[0].cost === BET * BUY.price[1] && !(await disabled(page, '#buy-btn')), JSON.stringify(sp.map((x) => [x.buy, x.cost])));
});

// ---------- the top-up (local mode, balance below the smallest bet) and its layout ----------
await group('top-up', '', async ({ page }) => {
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, balance: 50, nextId: 1, spins: [] })), SAVE_KEY);
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  const shown = (sel) => page.$eval(sel, (el) => el.getClientRects().length > 0 && !el.closest('[hidden]'));
  check('balance 0.50: the top-up shows in place of Auto, Spin disabled', await shown('#topup-btn') && !(await shown('#auto-btn'))
    && await text(page, '#topup-btn') === S.topUp && await disabled(page, '#spin-btn'));
  for (const size of [{ width: 320, height: 568 }, PORTRAIT, LANDSCAPE]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(200);
    const bad = await layoutProblems(page);
    const spinW = await page.$eval('#spin-btn', (b) => b.getBoundingClientRect().width);
    check(`top-up ${size.width}x${size.height}: no overflow, Spin keeps its room`, bad.length === 0 && spinW >= 80, `${bad.join('; ')} spin ${spinW}px`);
    await page.screenshot({ path: `shots/game-topup-${size.width}x${size.height}.png` });
  }
  await page.evaluate(() => {
    const b = window.__legion.backend;
    b.realTopUp = b.topUp;
    b.topUp = () => Promise.reject(new Error('offline'));
  });
  await page.click('#topup-btn');
  await page.waitForTimeout(200);
  check('a failed top-up: its error line, the button enabled again', (await hook(page)).line === S.topUpFailed && !(await disabled(page, '#topup-btn'))
    && await balanceText(page) === coins(50), (await hook(page)).line);
  await page.evaluate(() => { const b = window.__legion.backend; b.topUp = b.realTopUp; });
  await page.click('#topup-btn');
  await page.waitForFunction(() => window.__legion.balanceShown > 50);
  check('the top-up adds 1,000 coins, then goes; Auto and Spin back', await balanceText(page) === coins(100_050) && !(await shown('#topup-btn'))
    && await shown('#auto-btn') && !(await disabled(page, '#spin-btn')), await balanceText(page));
});

// ---------- a failed load (me rejects): its error line; Spin tries again ----------
await group('a failed load', '', async ({ page }) => {
  await page.evaluate(() => {
    const b = window.__legion.backend;
    b.realMe = b.me;
    b.me = () => Promise.reject(new Error('offline'));
    return window.__legion.reload();
  });
  check('me() rejected: the error line, Spin enabled to retry', (await hook(page)).line === S.loadFailed && !(await disabled(page, '#spin-btn')), (await hook(page)).line);
  await page.evaluate(() => { const b = window.__legion.backend; b.me = b.realMe; });
  await pressSpin(page);
  await ready(page);
  check('Spin reloads: balance back, no spin played', await balanceText(page) === coins(START) && (await save(page)).spins.length === 0 && (await hook(page)).line === '',
    `${await balanceText(page)} ${(await hook(page)).line}`);
});

// ---------- V7.2: the Boss fight, its failure, and a V6.1 round watched from History ----------
const PLAY_MS = 90_000; // a whole round at 4×, unskipped
/** The first index of each beat named, `name+k` the k-th after it. */
const beatIndex = (events, name) => {
  const [e, plus] = name.split('+');
  const i = events.findIndex((x) => x.e === e);
  return i < 0 ? -1 : i + Number(plus ?? 0);
};

/**
 * A forced V7.2 round (`shape` of tools/force-round.mjs) at `size`: played to the end unskipped (`ended` checks its
 * sounds and end), then held on each beat of `beats` ({ name, texts(ev, events) → strings the canvas must draw,
 * state(frame state, ev, events) → true }) with ?beat= in a fresh page, each shot saved as shots/game-<tag>-<name>-<size>.png.
 */
async function v72Round(label, tag, shape, size, ended, beats) {
  const { events, force } = findRound(shape);
  const sz = `${size.width}x${size.height}`;
  await group(`${label} ${sz}`, `force=${force}&speed=4`, async ({ page }) => {
    await pressSpin(page);
    await page.waitForFunction(() => window.__legion.playing);
    const asked = await playThrough(page, 1, PLAY_MS);
    const bosses = playbackBeats(events).flatMap((e, i) => (e.e === 'boss' ? [i] : [])); // the player's beats (recruit spins included)
    check(`${label} ${sz}: the Auto / Manual Battle dialog came before each Boss fight, held on its boss beat (Auto Battle picked)`,
      bosses.length > 0 && JSON.stringify(asked.map((a) => a.index)) === JSON.stringify(bosses) && asked.every((a) => a.beat === 'boss' && a.t === 0 && a.held && a.shown),
      JSON.stringify({ bosses, asked }));
    const h = await hook(page);
    check(`${label} ${sz}: the page played the forced round`, JSON.stringify(h.spin.events) === JSON.stringify(events), `${h.spin.events.length} events`);
    check(`${label} ${sz}: the balance at the end is start − bet + payout`, await balanceText(page) === coins(START - BET + h.spin.payout),
      `${await balanceText(page)}, payout ${h.spin.payout}`);
    check(`${label} ${sz}: no "couldn't be played" banner or error line`, !errorBanner(h), errorBanner(h));
    const end = await page.evaluate(() => window.__legion.endState);
    check(`${label} ${sz}: it ends on the round's total`, end.total === events.at(-1).total, `${end.total} ≠ ${events.at(-1).total}`);
    await ended(h, sz, await drawnTexts(page));
  }, size);
  const played = playbackBeats(events); // ?beat= addresses the player's beats (recruit spins included)
  for (const b of beats) {
    const n = beatIndex(played, b.name);
    await group(`${label} ${sz} held on ${b.name}`, `force=${force}&speed=4&beat=${n}`, async ({ page }) => {
      await pressSpin(page);
      await page.waitForFunction((n) => window.__legion.paused === n, n);
      const [state, ev] = await page.evaluate(() => window.__legion.frame);
      const want = stateAt(played, n - 1);
      check(`${label} ${sz} ${b.name}: held on beat ${n}, the scene state as the script folds it (coffins ${want.coffins}, boss ${want.boss?.hp ?? 'none'})`,
        ev.e === played[n].e && JSON.stringify([state.coffins, state.legion, state.boss]) === JSON.stringify([want.coffins, want.legion, want.boss]) && b.state(state, ev, events),
        JSON.stringify({ e: ev.e, coffins: state.coffins, legion: state.legion, boss: state.boss }));
      const want2 = b.texts(ev, events);
      const drawn = await drawnTexts(page);
      const missing = want2.filter((x) => !drawn.includes(x));
      if (want2.length) check(`${label} ${sz} ${b.name}: the canvas shows ${want2.map((x) => `"${x}"`).join(', ')}`, missing.length === 0, `missing ${missing.join(', ')}`);
      await page.screenshot({ path: `shots/game-${tag}-${b.name.replace('+', '')}-${sz}.png` });
    }, size);
  }
}

const legionBanner = (ev) => (ev.count === 1 ? S.loneSoldier(ev.strength) : S.legionStrength(ev.strength));
const lordOf = (events) => events.find((e) => e.e === 'boss');
/** Whether the Armored Giant's bar title (Part 3 Task 5: "ARMORED GIANT · TIER n") is among the drawn texts. */
const giantBarIn = (drawn) => [1, 2, 3].some((t) => drawn.includes(S.giantBar(t)));
const COFFIN_BEATS = [
  { name: 'legion', texts: (ev) => [legionBanner(ev)], state: (st) => st.world === 'feature' && st.coffins === 0 },
  // the first opening soldier, after its recruit spin (legion+1)
  { name: 'legion+2', texts: () => [], state: (st, ev, events) => st.coffins === events.find((e) => e.e === 'legion').count && ev.e === 'summon' },
  { name: 'boss', texts: () => [S.bossWord, S.giantAwakens], // (held half way: its banner; its bar fills once it has risen)
    state: (st) => st.boss === null && st.monster === null },
];
for (const size of [PORTRAIT, LANDSCAPE]) {
  await v72Round('Boss fight', 'boss', 'boss', size, async (h, sz, drawn) => {
    for (const s of ['legion', 'boss', 'bossHit', 'bossFall']) check(`Boss fight ${sz}: the ${s} sound played`, h.sounds.includes(s), h.sounds.join(' '));
    const fall = h.spin.events.find((e) => e.e === 'bossFall');
    // The Feature result on the overlay (Part 3 Task 3), with the Giant's reward, Treasure and pay; no banner in the window.
    const want = [S.resultCleared, S.resultSlain(h.spin.events.find((e) => e.e === 'exitFeature').kills), S.resultReward,
      S.resultWhole(fall.prize), S.resultTreasure, S.resultTreasureX(fall.treasure), S.resultBossTotal, S.resultWhole(fall.pay), S.resultTotal, S.resultCollect];
    check(`Boss fight ${sz}: the Feature result was drawn (BOSS DEFEATED, the reward, the Treasure, TOTAL WIN, COLLECT), and no Clear Prize banner`,
      want.every((x) => drawn.includes(x)) && !drawn.some((x) => /falls!|Clear Prize/.test(x)), want.filter((x) => !drawn.includes(x)).join(', '));
  }, [
    ...COFFIN_BEATS,
    { name: 'bossHit', texts: (ev, events) => [S.giantBar(lordOf(events).tier), S.lordHp(ev.bossHp, lordOf(events).hp), S.lordDamage(ev.dmg), ...(ev.crit ? [S.critShout] : [])], state: (st, ev, events) => st.boss.hp === lordOf(events).hp },
    { name: 'bossFall', texts: () => [], state: (st) => st.boss.hp === 0 }, // the Giant sinks; its reward is the Feature result's
  ]);
  await v72Round('bossFail', 'bossfail', 'bossFail', size, async (h, sz, drawn) => {
    for (const s of ['boss', 'bossHit', 'bossCounter']) check(`bossFail ${sz}: the ${s} sound played`, h.sounds.includes(s), h.sounds.join(' '));
    const exit = h.spin.events.find((e) => e.e === 'exitFeature');
    check(`bossFail ${sz}: no bossFall, and the Feature result was drawn: THE LEGION FALLS with the Giant's HP left`, !h.sounds.includes('bossFall') && exit.cleared === false
      && [S.resultFailed, S.resultBossLeft(exit.bossHp, exit.bossMaxHp), S.resultTotal, S.resultCollect].every((x) => drawn.includes(x))
      && !drawn.includes(S.resultCleared) && h.sounds.includes('exitFeature'), JSON.stringify(exit));
  }, [
    ...COFFIN_BEATS.slice(2),
    { name: 'bossCounter', texts: (ev) => [S.damage(ev.dmg)], state: (st) => st.boss.hp > 0 },
    { name: 'exitFeature', texts: () => [], state: (st) => st.boss.hp > 0 }, // its big win (10× or more) opens the result
  ]);
}

// ---------- FX Part 1: the hit feel, the health bars and the chest drop, each held at a ms into one beat ----------
const FX_ROUNDS = Object.fromEntries(['counter', 'crit', 'chest', 'stage', 'feature', 'woundedHeal', 'boss'].map((s) => [s, findRound(s)]));
const firstAt = (beats, ok) => beats.findIndex(ok);
const struckAt = (beats) => firstAt(beats, (x) => x.e === 'hit' && x.monsterHp > 0); // the first hit that does not kill
/** A chest's flight: its kill's beat 150 ms after it bursts out when that kill dropped it (it is the kill's ahead.chests[0]), else its own beat at 200 ms. */
const flightOf = (beats, e) => { const i = firstAt(beats, (x) => x.e === e); return beats[i].dropped ? { n: i - 1, ms: rewardPlan(beats[i - 1]).chest.burst + 150 } : { n: i, ms: 200 }; };
/** A stage banner's three lines (Part 3 Task 6), from its kill's stageInfo: stages 2–5 the new tier, from 6 the multiplier. */
const stageTexts = (i) => [S.stageWord(i.stage), ...(i.mult != null ? [S.growStronger, S.stageMults(i.mult)] : [S.newStage, S.moreTier(i.tier)])];
/** A fighter's HP label's max (src/scene.js drawSoldierLabels / drawMonsterLabels): `first` (a soldier's initialHp), else maxHp, else hp, at least 1. */
const hpMax = (f, first) => Math.max(1, first ?? f.maxHp ?? f.hp ?? 1);
/** Each shot: the round (a tools/force-round.mjs shape), the beat and the ms into it (1×), and the texts the canvas must draw then. */
const FX_SHOTS = [
  { name: 'hit', shape: 'counter', at: (b) => ({ n: struckAt(b), ms: 200 }), texts: (ev) => [S.damage(ev.dmg)] },
  { name: 'crit', shape: 'crit', at: (b) => ({ n: normalCrit(b), ms: 200 }), texts: () => [S.critShout] },
  { name: 'counter', shape: 'counter', at: (b) => ({ n: firstAt(b, (x) => x.e === 'counter'), ms: 200 }), texts: (ev) => [S.damage(ev.dmg)] },
  { name: 'kill', shape: 'chest', at: (b) => ({ n: firstAt(b, (x) => x.e === 'kill'), ms: 250 }), texts: (ev) => [S.reward(mult(ev.pay))] },
  // the stage banner at its hold (in over 300–600 ms), and the boss banner at its (0–300 in)
  { name: 'stage', shape: 'stage', at: (b) => ({ n: firstAt(b, (x) => x.e === 'kill' && x.ahead.stage != null), ms: 1000 }), texts: (ev) => stageTexts(ev.ahead.stageInfo) },
  { name: 'boss-banner', shape: 'boss', at: (b) => ({ n: firstAt(b, (x) => x.e === 'boss'), ms: 800 }),
    texts: (ev) => [S.bossWord, S.giantAwakens, S.bossOdds(ev.banner.reward, ev.banner.treasureMax)] },
  { name: 'chest-heal', shape: 'chest', at: (b) => flightOf(b, 'heal'), texts: () => [] },
  { name: 'chest-gold', shape: 'chest', at: (b) => flightOf(b, 'gold'), texts: () => [] },
  { name: 'chest-feature', shape: 'feature', at: (b) => flightOf(b, 'featureChest'), texts: () => [] },
  { name: 'chest-land', shape: 'chest', at: (b) => ({ n: firstAt(b, (x) => x.e === 'kill' && x.ahead.chests.length > 0), ms: 850 }), texts: () => [] },
  // The HP labels read "hp / max" (S.lordHp): the monster's max is its maxHp, the soldier's its summon HP (initialHp), as the scene draws them.
  { name: 'bars-trail', shape: 'counter', at: (b) => ({ n: struckAt(b), ms: 220 }), texts: (ev, before) => [S.lordHp(ev.monsterHp, hpMax(before.monster))] },
  // A heal on a wounded soldier (woundedHeal), so its pale-green gain has width on the bar.
  { name: 'bars-heal', shape: 'woundedHeal', at: (b) => { const n = woundedHeal(b).i; return { n, ms: 340 + (b[n].dropped ? 0 : TL.drop.end) }; },
    texts: (ev, before) => [S.lordHp(ev.soldierHp, hpMax(before.soldier, before.soldier.initialHp))] },
];
/** At 320×568: the type lines over both fighters' heads (the soldier's with its ATK, outside a Boss fight). */
const FX_BARS_320 = { name: 'bars', shape: 'counter', at: (b) => ({ n: struckAt(b), ms: 220 }),
  texts: (ev, before) => [S.soldierLine(before.soldier.type, [1, 2, 3].includes(before.soldier.level) ? before.soldier.level : 1, String(before.soldier.atk)), S.monsterLine(before.monster.tier, before.monster.config, before.monster.pay)] };

/**
 * One shot of the hit feel: the forced round held on its beat with ?beat=, then drawn at `ms` with __legion.show(n, t),
 * t = ms / beatMs of the player's beat (the beat's own length, look-ahead included). The canvas texts are those of that
 * one frame (window.__texts cleared first); saved as shots/fx-<name>-<size>.png.
 */
async function fxShot({ name, shape, at, texts }, size) {
  const { events, force } = FX_ROUNDS[shape];
  const beats = playbackBeats(events); // the player's beats, as ?beat= and __legion.show address them
  const { n, ms } = at(beats);
  const sz = `${size.width}x${size.height}`;
  const label = `hit feel ${sz} ${name}`;
  await group(label, `force=${force}&speed=4&beat=${n}`, async ({ page }) => {
    const ev = beats[n];
    const t = ms / beatMs(ev);
    check(`${label}: ${ms} ms falls inside beat ${n} (${ev?.e}, ${beatMs(ev)} ms)`, n >= 0 && t > 0 && t <= 1, `t ${t}`);
    await pressSpin(page);
    await page.waitForFunction((n) => window.__legion.paused === n, n);
    const shown = await page.evaluate(([n, t]) => {
      window.__texts.clear();
      window.__legion.show(n, t);
      const [, beat, at] = window.__legion.frame;
      return { e: beat?.e, t: at, texts: [...window.__texts] };
    }, [n, t]);
    check(`${label}: drawn on beat ${n} (${ev.e}) at ${ms} ms`, shown.e === ev.e && shown.t === t, JSON.stringify({ e: shown.e, t: shown.t }));
    const want = texts(ev, stateAt(beats, n - 1));
    const missing = want.filter((x) => !shown.texts.includes(x));
    if (want.length) check(`${label}: the canvas shows ${want.map((x) => `"${x}"`).join(', ')}`, missing.length === 0,
      `missing ${missing.join(', ')}; drawn ${shown.texts.join(' | ')}`);
    await page.screenshot({ path: `shots/fx-${name}-${sz}.png` });
  }, size);
}
for (const size of [PORTRAIT, LANDSCAPE]) for (const shot of FX_SHOTS) await fxShot(shot, size);
await fxShot(FX_BARS_320, { width: 320, height: 568 });

// ---------- Auto / Manual Battle before the Undead Lord (decisions 5-7; Review Focus 1-3) ----------
const BOSS_ROUND = FX_ROUNDS.boss;
const BOSS_BEATS = playbackBeats(BOSS_ROUND.events); // the player's beats: its index counts the recruit spins
const BOSS_AT = BOSS_BEATS.findIndex((e) => e.e === 'boss');
/** The beat index of the k-th bossHit (from 0). */
const bossHitAt = (k) => BOSS_BEATS.flatMap((e, i) => (e.e === 'bossHit' ? [i] : []))[k];
const battleOf = (page) => page.evaluate(() => ({ ...window.__legion.battle, held: window.__legion.held, index: window.__legion.index,
  playing: window.__legion.playing, seenCount: window.__legion.seenCount }));
const spinBtn = (page) => page.$eval('#spin-btn', (b) => ({ name: b.querySelector('.act-name').textContent, price: b.querySelector('.act-price').textContent, disabled: b.disabled,
  stop: b.classList.contains('stop') }));
/** Problems with the dialog's place: inside the scene, nothing clipped, its buttons 44px tall. */
const dialogProblems = (page) => page.waitForTimeout(500).then(() => page.evaluate(() => { // (once it has popped in)
  const bad = [];
  const box = (sel) => document.querySelector(sel).getBoundingClientRect();
  const d = box('#battle-dialog');
  const main = box('#main');
  if (d.left < main.left - 0.5 || d.top < main.top - 0.5 || d.right > main.right + 0.5 || d.bottom > main.bottom + 0.5) bad.push('the dialog leaves the scene');
  for (const el of document.querySelectorAll('#battle-dialog button, #battle-dialog .battle-left, #battle-reward, #battle-mults span')) {
    // Its text against its box (a Range holds the text only: the reward's side lines, drawn outside it by ::before and
    // ::after, are no clipping).
    const r = document.createRange();
    r.selectNodeContents(el);
    const t = r.getBoundingClientRect(), e = el.getBoundingClientRect();
    if (t.width && (t.left < e.left - 1 || t.right > e.right + 1)) bad.push(`${el.id || el.className} clipped`);
  }
  for (const b of document.querySelectorAll('#battle-dialog button')) if (b.getBoundingClientRect().height < 44) bad.push(`${b.id} under 44px`);
  // over the lane: its centre between the lane's top and the ground; keep reels visible when the full warning fits below them
  const L = window.__legion.layout;
  const reels = { left: main.left + L.reels.x, top: main.top + L.reels.y, right: main.left + L.reels.x + L.reels.w, bottom: main.top + L.reels.y + L.reels.h };
  if ((L.landscape || main.top + L.lane.bottom - reels.bottom >= 254) && d.left < reels.right - 0.5 && reels.left < d.right - 0.5 && d.top < reels.bottom - 0.5 && reels.top < d.bottom - 0.5) bad.push('the dialog covers the cabinet');
  const cy = (d.top + d.bottom) / 2 - main.top;
  if (cy < L.lane.top - d.height / 2 || cy > L.lane.ground + d.height / 2) bad.push(`not over the lane (${Math.round(cy)} vs ${Math.round(L.lane.top)}..${Math.round(L.lane.ground)})`);
  return bad;
}));
/** Samples every frame until the round stops playing: how often it was held, asked, or waited for a Strike. */
const holdsUntilDone = (page) => page.evaluate(() => new Promise((resolve) => {
  const seen = { frames: 0, held: 0, choosing: 0, strike: 0, dialog: 0 };
  const step = () => {
    const L = window.__legion;
    seen.frames++;
    if (L.held) seen.held++;
    if (L.battle.phase === 'choosing') seen.choosing++;
    if (L.battle.phase === 'strike') seen.strike++;
    if (!document.getElementById('battle-dialog').hidden) seen.dialog++;
    if (L.playing) requestAnimationFrame(step); else resolve(seen);
  };
  step();
}));
// The Boss round's first soldier plays its enhancement wheel and power-up (Part 3 Task 8) at 1× whatever the speed:
// 14 s, once the whole legion has risen, before the fight.
const askedAtBoss = (page) => page.waitForFunction(() => window.__legion.battle.phase === 'choosing', null, { timeout: 60_000 });

await group('Manual Battle', `force=${BOSS_ROUND.force}&speed=4`, async ({ page }) => {
  // 1. The dialog, before the Lord rises: held on the boss beat at t = 0, at 4× too
  await pressSpin(page);
  await askedAtBoss(page);
  let b = await battleOf(page);
  const [, beat, t] = await page.evaluate(() => window.__legion.frame);
  const words = await page.$eval('#battle-dialog', (d) => [d.querySelector('#battle-auto').textContent, d.querySelector('#battle-manual').textContent,
    d.querySelector('.battle-note').textContent, d.querySelector('.battle-left').textContent]);
  check('1. the dialog shows with its note before the Undead Lord appears: held on the boss beat at t = 0, the Lord not drawn',
    b.held && b.index === BOSS_AT && beat.e === 'boss' && t === 0 && await dialogShown(page) && !giantBarIn(await drawnTexts(page)),
    JSON.stringify({ b, beat: beat.e, t }));
  check('1. the dialog reads "Auto Battle", "Manual Battle", the note and a 10 s countdown',
    JSON.stringify(words) === JSON.stringify([S.autoBattle, S.manualBattle, S.battleNote, S.battleCountdown(10)]), JSON.stringify(words));
  const placed = await dialogProblems(page);
  check('1. the dialog sits over the lane, inside the scene (390x844)', placed.length === 0, placed.join('; '));
  check('1. while the choice is open Auto and Buy are off and Spin is STOP (enabled, to skip)', (await spinBtn(page)).stop && !(await spinBtn(page)).disabled
    && await disabled(page, '#auto-btn') && await disabled(page, '#buy-btn'));
  await page.screenshot({ path: 'shots/game-battle-dialog-390x844.png' });
  await page.waitForTimeout(800);
  b = await battleOf(page);
  check('1. the choice holds the round whatever the speed (4×)', b.held && b.index === BOSS_AT && b.phase === 'choosing', JSON.stringify(b));

  // 2. Manual Battle: the Lord appears at once; the round then holds before the first bossHit, Spin is Strike ⚔ with
  // its seconds, Auto and Buy off
  await page.click('#battle-manual');
  await page.waitForFunction((i) => window.__legion.held && window.__legion.index === i, bossHitAt(0));
  await page.waitForTimeout(600);
  b = await battleOf(page);
  let h = await hook(page);
  let sb = await spinBtn(page);
  check('2. Manual Battle: Spin reads "Strike ⚔" with its seconds and is enabled, the Auto button reads SKIP, Buy is disabled, the dialog closed',
    sb.name === S.strike && sb.price === S.strikeLeft(8) && !sb.disabled && !sb.stop && !(await disabled(page, '#auto-btn')) && await text(page, '#auto-btn') === S.skip && await disabled(page, '#buy-btn') && !(await dialogShown(page)),
    JSON.stringify(sb));
  check('2. Manual Battle lets the Lord appear at once, then holds the round before the first bossHit (a Strike pending)',
    b.held && b.index === bossHitAt(0) && b.phase === 'strike' && b.mode === 'manual' && h.sounds.includes('boss') && !h.sounds.includes('bossHit')
    && giantBarIn(await drawnTexts(page)), JSON.stringify({ b, sounds: h.sounds.slice(-4) }));

  // A tap on the lever while a Strike is pending does nothing: no Strike, no spin
  await clickLever(page);
  await page.waitForTimeout(400);
  b = await battleOf(page);
  h = await hook(page);
  check('2. a tap on the lever while a Strike is pending does nothing (no Strike, no spin; its knob is stone)', b.held && b.index === bossHitAt(0) && b.phase === 'strike'
    && !h.sounds.includes('bossHit') && (await save(page)).spins.length === 1 && await pixelAt(page, (await leverAt(page)).rest) === 'stone', JSON.stringify(b));

  // 3. Space releases one Strike: it lands the first hit, and the round holds again before the next bossHit
  // (a sampler reads the button on every frame between the two Strikes)
  await page.evaluate(() => {
    const L = window.__legion;
    const seen = (window.__between = []);
    const sample = () => {
      const btn = document.querySelector('#spin-btn');
      if (!L.held) seen.push({ name: btn.querySelector('.act-name').textContent, disabled: btn.disabled, playing: L.playing, stop: btn.classList.contains('stop') });
      if (!L.held || seen.length === 0) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.keyboard.press('Space');
  await page.waitForFunction((i) => window.__legion.held && window.__legion.index === i, bossHitAt(1));
  const between = await page.evaluate(() => window.__between);
  check('3. between two Strikes the button reads "Strike ⚔" and is disabled (never Spin)',
    between.length > 0 && between.every((x) => x.name === S.strike && x.disabled), JSON.stringify(between.slice(0, 4)));
  check('in a Manual fight the button is Strike, not STOP (a Strike pending, and every frame between two Strikes)',
    !sb.stop && between.length > 0 && between.every((x) => x.playing && !x.stop && x.name !== S.stopMark), JSON.stringify(between.slice(0, 4)));
  b = await battleOf(page);
  h = await hook(page);
  check('3. Space releases one Strike: one bossHit lands, then the round holds before the next', b.held && b.phase === 'strike'
    && h.sounds.filter((x) => x === 'bossHit').length === 1, JSON.stringify({ b, sounds: h.sounds.slice(-4) }));

  // 4. Skip (the SKIP button in Auto's place: Spin is Strike, never STOP, in a Manual fight) while a Strike is pending: the round ends
  // at once, everything closes, Spin is Spin again
  await page.click('#auto-btn');
  await settled(page, 1);
  // a Spin click or Space within 600 ms of the end of a round that used Manual Battle does nothing
  const lock = await page.evaluate(async () => {
    const L = window.__legion;
    const id = L.spin.id;
    const btn = document.querySelector('#spin-btn');
    while (btn.disabled) await new Promise((r) => requestAnimationFrame(r));
    const left = L.spinLockMs;
    btn.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    return { left, started: L.playing || L.busy || L.spin.id !== id };
  });
  check('4. a Spin click or Space within 600 ms of the end of a Manual Battle round starts nothing',
    lock.left > 0 && lock.left <= 600 && !lock.started, JSON.stringify(lock));
  await page.waitForTimeout(1000); // no timer fires later
  b = await battleOf(page);
  sb = await spinBtn(page);
  h = await hook(page);
  check('4. SKIP while held ends the round: the dialog closed, nothing pending, Spin reads Spin and is enabled',
    !b.playing && !b.held && b.phase === 'none' && !(await dialogShown(page)) && sb.name === S.spin && sb.price === S.spinCost(coins(BET)) && !sb.disabled
    && !(await disabled(page, '#auto-btn')) && h.seenCount === 1, JSON.stringify({ b, sb }));
  check('4. the skipped round paid what it was decided to', await balanceText(page) === coins(START - BET + h.spin.payout)
    && JSON.stringify(h.spin.events) === JSON.stringify(BOSS_ROUND.events), await balanceText(page));

  // 5. A second run, Auto Battle picked: it plays through with no further hold
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  await pressSpin(page);
  await askedAtBoss(page);
  await page.click('#battle-auto');
  const rest = await holdsUntilDone(page);
  await settled(page, 1);
  h = await hook(page);
  const end = await page.evaluate(() => window.__legion.endState);
  check('5. Auto Battle plays the rest through: no further hold, no Strike, the dialog never back', rest.held === 0 && rest.strike === 0 && rest.dialog === 0 && rest.frames > 10
    && h.sounds.includes('bossFall') && end.total === BOSS_ROUND.events.at(-1).total, JSON.stringify(rest));

  // 6. Under Auto (×10) the dialog never shows
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  await page.click('#auto-btn');
  await page.click('#auto-menu button[data-n="10"]');
  await page.waitForFunction(() => window.__legion.playing);
  const auto = await holdsUntilDone(page);
  await page.waitForFunction(() => window.__legion.seenCount >= 1);
  h = await hook(page);
  check('6. a round Auto spin started is Auto Battle: no dialog, no hold, the Lord fought to the end',
    auto.held === 0 && auto.choosing === 0 && auto.dialog === 0 && JSON.stringify(h.spin.events) === JSON.stringify(BOSS_ROUND.events) && h.sounds.includes('bossFall'),
    JSON.stringify(auto));
  await page.waitForFunction(() => !window.__legion.playing && !window.__legion.busy);
  if ((await hook(page)).auto) await page.click('#spin-btn'); // (Auto stops on a Feature Spin round by itself)
}, PORTRAIT, { autoBattle: false });

await group('Manual Battle: a reload mid-fight, the tab hidden, the 10 s default', `force=${BOSS_ROUND.force}&speed=4`, async ({ page }) => {
  await pressSpin(page);
  await askedAtBoss(page);
  const id = (await hook(page)).spin.id;
  await page.click('#battle-manual');
  await page.waitForFunction((i) => window.__legion.held && window.__legion.index === i, bossHitAt(0));
  // 7. A reload while a Strike is pending: the unseen round replays from the start and asks again
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__legion?.spin);
  const replay = await hook(page);
  check('7. after a reload the unseen round replays', replay.spin.id === id && replay.line === S.replaying, `${replay.spin.id} ${replay.line}`);
  await askedAtBoss(page);
  let b = await battleOf(page);
  check('7. a reload mid-fight shows the dialog again, held on the boss beat', b.held && b.index === BOSS_AT && b.mode === null && await dialogShown(page), JSON.stringify(b));
  // The tab hidden during the choice: its time does not count, even with the battle clock moved 30 s ahead
  const before = (await battleOf(page)).leftMs;
  await page.evaluate(() => { window.__hide = true; document.dispatchEvent(new Event('visibilitychange')); window.__legion.advanceBattle(30_000); });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__hide = false; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(200);
  b = await battleOf(page);
  check('the tab hidden during the choice: no time counted while hidden, the choice still open', b.phase === 'choosing' && b.held && b.leftMs > before - 1000 && await dialogShown(page),
    JSON.stringify({ before, b }));
  // 8. No choice for 10 s (of shown time) is Auto Battle
  await page.evaluate(() => window.__legion.advanceBattle(5000));
  await page.waitForFunction(() => window.__legion.battle.leftMs <= 5000);
  const left = await text(page, '#battle-dialog .battle-left');
  await page.evaluate(() => window.__legion.advanceBattle(10_000));
  await page.waitForFunction(() => !window.__legion.held);
  b = await battleOf(page);
  const rest = await holdsUntilDone(page);
  await settled(page, 1);
  const h = await hook(page);
  check('8. the countdown runs down and 10 s with no choice picks Auto Battle', /^Auto Start (4|5)$/.test(left) && b.mode === 'auto' && b.phase === 'none'
    && rest.held === 0 && rest.dialog === 0 && h.sounds.includes('bossFall') && h.seen === id, JSON.stringify({ left, b, rest }));
}, PORTRAIT, { autoBattle: false });

for (const size of [{ width: 320, height: 568 }, LANDSCAPE]) {
  const sz = `${size.width}x${size.height}`;
  await group(`Manual Battle ${sz}`, `force=${BOSS_ROUND.force}&speed=4`, async ({ page }) => {
    await pressSpin(page);
    await askedAtBoss(page);
    const placed = await dialogProblems(page);
    check(`${sz}: the dialog sits over the lane, inside the scene`, placed.length === 0, placed.join('; '));
    if (sz === '320x568') await page.screenshot({ path: `shots/game-battle-dialog-${sz}.png` });
    await page.click('#battle-manual');
    await page.waitForFunction((i) => window.__legion.held && window.__legion.index === i, bossHitAt(0));
    const drawn = await drawnTexts(page);
    await clickLever(page);
    await page.waitForTimeout(300);
    check(`${sz}: a tap on the lever while a Strike is pending does nothing`, (await battleOf(page)).phase === 'strike'
      && !(await hook(page)).sounds.includes('bossHit') && (await save(page)).spins.length === 1);
    if (sz === '320x568') {
      check(`${sz}: mid-Boss fight, the framed window shows the Undead Lord, its HP and the stats bar`,
        giantBarIn(drawn) && drawn.includes(S.feature) && drawn.some((x) => /^Stage \d+$/.test(x)), drawn.filter((x) => /GIANT|Stage|Feature/.test(x)).join(', '));
      await page.screenshot({ path: `shots/game-cabinet-boss-${sz}.png` });
    }
    const sb = await spinBtn(page);
    const layout = await layoutProblems(page);
    check(`${sz}: Strike ⚔ fits on the Spin button (not STOP), nothing overflows`, sb.name === S.strike && !sb.disabled && !sb.stop && layout.length === 0, `${JSON.stringify(sb)} ${layout.join('; ')}`);
    if (sz === '844x390') await page.screenshot({ path: `shots/game-strike-${sz}.png` });
    // a tap on the canvas (320x568) or Enter (844x390) strikes too: one bossHit, then held before the next
    if (sz === '320x568') await page.click('#scene', { position: { x: 40, y: 40 } });
    else await page.keyboard.press('Enter');
    await page.waitForFunction((i) => window.__legion.held && window.__legion.index === i, bossHitAt(1));
    const hits = (await hook(page)).sounds.filter((x) => x === 'bossHit').length;
    check(`${sz}: ${sz === '320x568' ? 'a tap on the scene' : 'Enter'} releases one Strike (one bossHit lands)`, (await battleOf(page)).phase === 'strike' && hits === 1, `${hits} bossHit`);
    // a click on Strike ⚔ itself: one Strike, and the button (disabled while the beat plays) keeps no focus, so S still skips
    await pressSpin(page);
    await page.waitForFunction((i) => window.__legion.index > i, bossHitAt(1));
    const focus = await page.evaluate(() => document.activeElement?.id ?? '');
    check(`${sz}: a click on Strike ⚔ releases one Strike and leaves no focus on the button`,
      (await hook(page)).sounds.filter((x) => x === 'bossHit').length === 2 && focus !== 'spin-btn', focus);
    await page.keyboard.press('s');
    await settled(page, 1);
    check(`${sz}: S (Skip) right after a clicked Strike ends the round`, (await battleOf(page)).phase === 'none' && (await spinBtn(page)).name === S.spin);
  }, size, { autoBattle: false });
}

await group('V6.1 replay', 'speed=4', async ({ page }) => {
  // A V6.1 Feature Spin round (Feature Spin reels, no legion, no Boss), saved as a seen spin, watched from History.
  const fx = JSON.parse(readFileSync(new URL('../tests/fixtures/v61-feature-round.json', import.meta.url), 'utf8'));
  const last = fx.events.at(-1);
  const sp = { ...fx, key: 'v61fixture', status: 'settled', createdAt: Date.now() - 60_000, normal: last.normal, feature: last.feature,
    capped: last.capped, kills: fx.events.filter((e) => e.e === 'kill').length };
  check('the fixture is a V6.1 Feature Spin round', fx.events.some((e) => e.e === 'enterFeature') && !fx.events.some((e) => e.e === 'legion' || e.e === 'boss')
    && fx.events.some((e, i) => e.e === 'reels' && i > fx.events.findIndex((x) => x.e === 'enterFeature')));
  await page.evaluate(([k, s, balance]) => localStorage.setItem(k, JSON.stringify({ v: 1, balance, nextId: s.id + 1, spins: [s] })), [SAVE_KEY, sp, START]);
  await page.reload({ waitUntil: 'networkidle' });
  await ready(page);
  await page.click('#drawer-btn');
  await page.click('#hist-btn');
  await page.waitForSelector('.history tbody tr.tap');
  await page.click(`.history tbody tr[data-id="${fx.id}"]`);
  await page.waitForFunction(() => window.__legion.playing);
  check('the V6.1 round replays watch-only', (await hook(page)).line === S.watching, (await hook(page)).line);
  // Played out, not skipped: its Feature Spin tail (fall, takeover, exitFeature) runs through the V7.2 scene.
  await page.waitForFunction(() => !window.__legion.playing, null, { timeout: PLAY_MS });
  await page.waitForTimeout(300);
  const h = await hook(page);
  const end = await page.evaluate(() => window.__legion.endState);
  check('the V6.1 round plays all its beats and ends on its stored total', JSON.stringify(h.spin.events) === JSON.stringify(fx.events) && end.total === fx.total
    && h.line === S.replayEnd(mult(fx.total)), `${end?.total} ≠ ${fx.total}; ${h.line}`);
  const drawn = await drawnTexts(page);
  check('the V6.1 round shows no V7.2 banner (no coffins, no Boss, no failure)', !drawn.some((x) => x.startsWith('Legion Strength') || x.startsWith('Lone Soldier')
    || giantBarIn([x]) || x === S.resultCleared || x === S.resultFailed || x.startsWith('KILLS ') || x.startsWith('BOSS · ')), drawn.filter((x) => /GIANT|Legion|Lone|BOSS|KILLS/.test(x)).join(', '));
  check('the V6.1 round: no "couldn\'t be played" banner or error line, no money moved', !errorBanner(h) && await balanceText(page) === coins(START), errorBanner(h));
  await page.screenshot({ path: 'shots/game-v61-replay-390x844.png' });
});

// ---------- The spin (FX Part 2, R1–R4, R7): reels beats drawn with __legion.draw and read back as pixels ----------
const SPIN = {
  nudge: [0, 0, 0, 1, 2, 4, 5, 1, 2], // a row of Infantry: column 3 stops one cell off (a blank on top) and slides down
  nudgeUp: [0, 0, 0, 1, 2, 0, 1, 2, 3], // a row of Infantry: sliding down would leave a line, so column 3 slides up
  near: [3, 4, 0, 1, 3, 2, 5, 0, 1], // two crystals on a diagonal, no third
  crystals: [3, 4, 0, 1, 3, 2, 5, 0, 3], // three crystals on a diagonal: Feature Spin tier 1
  empty: [4, 5, 0, 1, 4, 2, 5, 0, 1],
};
const spinState = (reels = null) => ({ world: 'normal', reels, featureReels: null, soldier: null, queue: [], monster: null, kills: 0, stage: 1,
  streak: 0, total: 0, featureTier: 0, banner: null, paused: [], boss: null, legion: null, coffins: 0, bossTrail: null, payIn: null });
const reelsBeat = (cells) => ({ e: 'reels', world: 'normal', cells });
/**
 * Draws (state, beat) at `ms` into the beat with __legion.draw and reads it back: `cells` the nine symbol boxes' pixels
 * (art (COL_X + 2, 13 + 18·row), 16 px square, from layout().art), `px` the canvas pixels at art points `at`
 * ({ x, y } art px), `corner` a pixel near the canvas's top-left corner, `hash` the whole canvas's, `texts` the strings drawn.
 */
const drawSpin = (page, state, beat, ms, at = []) => page.evaluate(({ state, beat, t, at }) => {
  window.__texts.clear();
  window.__legion.draw(state, beat, t);
  const c = document.getElementById('scene');
  const g = c.getContext('2d');
  const k = c.width / c.getBoundingClientRect().width;
  const { art } = window.__legion.layout;
  const dev = (x, y) => [Math.round((art.x + x * art.r) * k), Math.round((art.y + y * art.r) * k)];
  const size = Math.round(16 * art.r * k);
  const cells = [];
  for (let i = 0; i < 9; i++) {
    const [x, y] = dev([3, 25, 47][i % 3] + 2, 13 + 18 * Math.floor(i / 3));
    cells.push([...g.getImageData(x, y, size, size).data]);
  }
  const px = at.map(({ x, y }) => [...g.getImageData(...dev(x, y), 1, 1).data].slice(0, 3));
  const all = g.getImageData(0, 0, c.width, c.height).data;
  let hash = 2166136261;
  for (let i = 0; i < all.length; i++) hash = Math.imul(hash ^ all[i], 16777619);
  const corner = [...g.getImageData(4, 4, 1, 1).data].slice(0, 3);
  return { cells, px, corner, hash, texts: [...window.__texts] };
}, { state, beat, t: beat ? ms / beatMs(beat) : 0, at });
/** The mean difference of two cells' pixels (0..255). */
const cellDiff = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const purplish = ([R, G, B]) => B > G + 60 && R > G;
const brightness = ([R, G, B]) => R + G + B;
for (const size of [PORTRAIT, { width: 320, height: 568 }, LANDSCAPE]) {
  const sz = `${size.width}x${size.height}`;
  await group(`spin ${sz}`, 'mode=local', async ({ page }) => {
    // A nudge (down, and up): column 3's top cell shows a blank until TL.spin.nudge[0] (1500 ms), then slides onto the final Infantry.
    for (const [dir, board] of [['down', SPIN.nudge], ['up', SPIN.nudgeUp]]) {
      const nudge = reelsBeat(board);
      const held = await drawSpin(page, spinState(), nudge, TL.spin.nudge[0] - 1);
      const landed = await drawSpin(page, spinState(), nudge, beatMs(nudge));
      check(`spin ${sz}: a nudge ${dir}: column 3 stops one cell off (its top cell not yet the final Infantry at 1499 ms)`,
        cellDiff(held.cells[2], held.cells[0]) > 8, `diff ${cellDiff(held.cells[2], held.cells[0]).toFixed(1)}`);
      check(`spin ${sz}: a nudge ${dir}: at the beat's end it has landed on the final cells (column 3's top is column 1's Infantry)`,
        cellDiff(landed.cells[2], landed.cells[0]) < 1 && cellDiff(landed.cells[8], landed.cells[7]) > 8,
        `diff ${cellDiff(landed.cells[2], landed.cells[0]).toFixed(1)}`);
      await page.screenshot({ path: `shots/spin-nudge-${dir}-${sz}.png` });
    }
    // A near miss: at 1700 ms column 3 spins in its purple frame and the scene's edges are darkened; at 3200 ms the
    // frame and vignette are gone, the two crystals grey, and NO FEATURE shows.
    const near = reelsBeat(SPIN.near);
    const frameAt = [{ x: 47, y: 31 }]; // column 3's window edge, half way down
    const before = await drawSpin(page, spinState(), near, 1140, frameAt);
    const mid = await drawSpin(page, spinState(), near, 1700, frameAt);
    await page.screenshot({ path: `shots/spin-nearmiss-1500-${sz}.png` });
    const late = await drawSpin(page, spinState(), near, 3200, frameAt);
    await page.screenshot({ path: `shots/spin-nearmiss-3000-${sz}.png` });
    check(`spin ${sz}: a near miss at 1700 ms: column 3 framed in purple, the edges darker, no banner yet`,
      purplish(mid.px[0]) && !purplish(before.px[0]) && brightness(mid.corner) < brightness(before.corner) && !mid.texts.includes(S.noFeature),
      JSON.stringify({ frame: mid.px[0], was: before.px[0], corner: [before.corner, mid.corner] }));
    check(`spin ${sz}: a near miss at 3200 ms: "${S.noFeature}", the frame and vignette gone, the crystals grey`,
      late.texts.includes(S.noFeature) && !purplish(late.px[0]) && brightness(late.corner) === brightness(before.corner)
      && cellDiff(late.cells[0], before.cells[0]) > 8,
      JSON.stringify({ texts: late.texts, frame: late.px[0], corner: late.corner, crystal: cellDiff(late.cells[0], before.cells[0]) }));
    // A crystal win at its banner (+200 ms, the S2 shake over): the purple tier banner, the crystals framed in purple.
    const crystals = reelsBeat(SPIN.crystals);
    const banner = featureBannerMs(readBoard(SPIN.crystals));
    const r7 = await drawSpin(page, spinState(), crystals, banner + 200, [{ x: 4, y: 21 }, { x: 4, y: 39 }]);
    await page.screenshot({ path: `shots/spin-crystals-${sz}.png` });
    check(`spin ${sz}: a crystal win at its banner: "${S.featureTier(1)}", its crystal cells framed in purple, the others not`,
      r7.texts.includes(S.featureTier(1)) && purplish(r7.px[0]) && !purplish(r7.px[1]), JSON.stringify({ texts: r7.texts, px: r7.px }));
    // Pure: the same frame (mid-spin, a shake on, the strip running) drawn twice is the same, pixel for pixel.
    const a = await drawSpin(page, spinState(SPIN.empty), near, 1160);
    const b = await drawSpin(page, spinState(SPIN.empty), near, 1160);
    check(`spin ${sz}: the same frame drawn twice is pixel-identical`, a.hash === b.hash, `${a.hash} ${b.hash}`);
    // An empty spin at its end: no dim left (its board as the still board draws it).
    const empty = await drawSpin(page, spinState(), reelsBeat(SPIN.empty), beatMs(reelsBeat(SPIN.empty)));
    const still = await drawSpin(page, spinState(SPIN.empty), null, 0);
    const worst = Math.max(...empty.cells.map((c, i) => cellDiff(c, still.cells[i])));
    check(`spin ${sz}: an empty spin at its end has no dim left`, worst < 0.5, `worst cell diff ${worst.toFixed(2)}`);
  }, size);
}

// ---------- The summon (FX Part 2, R6): the normal world's opening summon (annotate's `from`), drawn with __legion.draw ----------
const summonBeat = (type, level, from) => ({ e: 'summon', world: 'normal', queued: false, from,
  soldier: { type, level, hp: RULES.soldiers[type].hp, atk: RULES.soldiers[type].atk[level - 1], maxHp: RULES.soldiers[type].hp, initialHp: RULES.soldiers[type].hp } });
const SUMMON = {
  l2: { reels: [1, 1, 1, 1, 4, 1, 0, 1, 2], beat: summonBeat(1, 2, [0, 1, 2, 3, 5, 7]) }, // a row of Heavy Armour, six in all
  l3: { reels: [2, 2, 2, 2, 2, 2, 2, 2, 2], beat: summonBeat(2, 3, [0, 1, 2, 3, 4, 5, 6, 7, 8]) },
  noLine: { reels: [0, 0, 1, 1, 4, 0, 0, 2, 2], beat: summonBeat(0, 1, [0, 1, 5, 6]) }, // a stored board: four Infantry, no line
};
/**
 * Draws (state, beat) at each of `times` (ms) and reads back, per frame: `light` (pixels near white or near `rgb`, the
 * type's colour, that differ from the reference frame at `refMs`) inside and outside the window's rectangle, `hash`
 * (the whole canvas), the banner's gold box (`banner`, CSS px, around the text `str` where it was drawn, or null) and,
 * with `cells`, the nine symbol boxes' framed edges (art (COL_X + 1, 12 + 18·row + 9): the cell's left edge, half way
 * down) and their centres (art (COL_X + 10, 21 + 18·row)).
 */
const drawSummon = (page, state, beat, times, { refMs = null, rgb = [255, 255, 255], str = null } = {}) => page.evaluate(({ state, beat, ts, ref, rgb, str }) => {
  const c = document.getElementById('scene');
  const g = c.getContext('2d');
  const k = c.width / c.getBoundingClientRect().width;
  const { art, window: win } = window.__legion.layout;
  const W = c.width, H = c.height;
  const inWin = (x, y) => x >= win.x * k && x < (win.x + win.w) * k && y >= win.y * k && y < (win.y + win.h) * k;
  const dev = (x, y) => [Math.round((art.x + x * art.r) * k), Math.round((art.y + y * art.r) * k)];
  const pixel = (d, x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const near = (p, q, tol) => p.every((v, i) => Math.abs(v - q[i]) <= tol);
  let refData = null;
  if (ref != null) {
    window.__legion.draw(state, beat, ref);
    refData = g.getImageData(0, 0, W, H).data;
  }
  // Where the banner's text was drawn (fillText through the transform), recorded for `str`.
  const fill = CanvasRenderingContext2D.prototype.fillText;
  let textAt = null;
  CanvasRenderingContext2D.prototype.fillText = function (s, x, y, ...rest) {
    if (s === str) {
      const m = this.measureText(s);
      const t = this.getTransform();
      const left = this.textAlign === 'center' ? x - m.width / 2 : x;
      textAt = { x: t.a * left + t.e, y: t.d * y + t.f, w: t.a * m.width };
    }
    return fill.call(this, s, x, y, ...rest);
  };
  const out = [];
  try {
    for (const t of ts) {
      textAt = null;
      window.__texts.clear();
      window.__legion.draw(state, beat, t);
      const d = g.getImageData(0, 0, W, H).data;
      let inside = 0, outside = 0;
      if (refData) {
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const p = [d[i], d[i + 1], d[i + 2]];
          if (Math.abs(p[0] - refData[i]) + Math.abs(p[1] - refData[i + 1]) + Math.abs(p[2] - refData[i + 2]) < 40) continue;
          if (!(near(p, [255, 255, 255], 16) || near(p, rgb, 24))) continue;
          if (inWin(x, y)) inside++; else outside++;
        }
      }
      // The gold box round the banner's text: from the text's ends outwards along its middle row, up and down its middle.
      let banner = null;
      if (textAt) {
        const gold = (x, y) => x >= 0 && y >= 0 && x < W && y < H && near(pixel(d, Math.round(x), Math.round(y)), [255, 208, 74], 8);
        const cy = Math.round(textAt.y);
        let l = Math.round(textAt.x) - 1, r = Math.round(textAt.x + textAt.w) + 1, u = cy, b = cy;
        const cx = Math.round(textAt.x - 2);
        while (l > 0 && !gold(l, cy)) l--; // past the first letter's edge, onto the gold
        while (gold(l - 1, cy)) l--;
        while (r < W - 1 && !gold(r, cy)) r++;
        while (gold(r + 1, cy)) r++;
        while (gold(cx, u - 1)) u--;
        while (gold(cx, b + 1)) b++;
        banner = { x: l / k, y: u / k, w: (r - l + 1) / k, h: (b - u + 1) / k };
      }
      let hash = 2166136261;
      for (let i = 0; i < d.length; i++) hash = Math.imul(hash ^ d[i], 16777619);
      const edges = [];
      const centres = [];
      for (let i = 0; i < 9; i++) {
        const [x, y] = dev([3, 25, 47][i % 3] + 1, 12 + 18 * Math.floor(i / 3) + 9);
        edges.push(pixel(d, x, y));
        const [cx2, cy2] = dev([3, 25, 47][i % 3] + 10, 21 + 18 * Math.floor(i / 3));
        centres.push(pixel(d, cx2, cy2));
      }
      out.push({ inside, outside, hash, banner, edges, centres, texts: [...window.__texts] });
    }
  } finally {
    CanvasRenderingContext2D.prototype.fillText = fill;
  }
  return out;
}, { state, beat, ts: times.map((ms) => ms / beatMs(beat)), ref: refMs == null ? null : refMs / beatMs(beat), rgb, str });
const goldEdge = ([R, G, B]) => R > 235 && G > 190 && G < 225 && B < 110; // #ffd04a
/** Whether two CSS boxes overlap. */
const boxesHit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
for (const size of [PORTRAIT, { width: 320, height: 568 }, LANDSCAPE]) {
  const sz = `${size.width}x${size.height}`;
  await group(`summon ${sz}`, 'mode=local', async ({ page }) => {
    // The frames and the banner: just before the orbs leave, every winning cell is framed in gold and
    // the banner "HEAVY ARMOUR LV2 SUMMONED!" stands in the window, off the symbols, the lever and the Spin button (STOP).
    const l2 = SUMMON.l2;
    const m2 = summonMoments(l2.beat);
    const str = S.summoned(1, 2);
    const framedAt = m2.head - 10; // every cell framed, its bumps over; the banner popped and not yet fading
    const [framed] = await drawSummon(page, spinState(l2.reels), l2.beat, [framedAt], { str });
    await page.screenshot({ path: `shots/summon-framed-${sz}.png` });
    const wins = l2.beat.from;
    check(`summon ${sz}: the winning cells framed in gold, the others not`,
      wins.every((i) => goldEdge(framed.edges[i])) && [4, 6, 8].every((i) => !goldEdge(framed.edges[i])), JSON.stringify(framed.edges));
    const controls = await page.evaluate(() => {
      const main = document.getElementById('main').getBoundingClientRect();
      const rel = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left - main.left, y: r.top - main.top, w: r.width, h: r.height }; };
      return { spin: rel('#spin-btn') };
    });
    const L = await page.evaluate(() => window.__legion.layout);
    const ban = framed.banner;
    const within = ban && ban.x >= L.window.x - 0.5 && ban.y >= L.window.y - 0.5 && ban.x + ban.w <= L.window.x + L.window.w + 0.5 && ban.y + ban.h <= L.window.y + L.window.h + 0.5;
    const hits = ban ? [['symbols', L.symbols], ['lever', L.lever], ['Spin', controls.spin]].filter(([, b]) => boxesHit(ban, b)).map(([n]) => n) : [];
    check(`summon ${sz}: "${str}" in a gold box inside the window, off the symbols, the lever and the Spin button`,
      framed.texts.includes(str) && ban && ban.w > 20 && ban.h > 8 && within && hits.length === 0,
      JSON.stringify({ texts: framed.texts, banner: ban, window: L.window, hits }));
    // Mid-flight: the light (the orb and its trail) both inside and outside the window's rectangle, in one frame.
    const flight = Array.from({ length: 24 }, (_, i) => Math.round(m2.flight + ((m2.drop - m2.flight) * (i + 0.5)) / 24));
    const frames = await drawSummon(page, spinState(l2.reels), l2.beat, flight, { refMs: m2.merge - 1, rgb: [0x86, 0xb8, 0xff] });
    const across = frames.findIndex((f) => f.inside > 0 && f.outside > 0);
    if (across >= 0) {
      await drawSummon(page, spinState(l2.reels), l2.beat, [flight[across]]);
      await page.screenshot({ path: `shots/summon-flight-${sz}.png` });
    }
    check(`summon ${sz}: mid-flight the light crosses the window's edge (light inside and outside it in one frame)`,
      across >= 0, JSON.stringify(frames.map((f, i) => [flight[i], f.inside, f.outside])));
    // The same frame twice (mid-flight): pixel-identical.
    const at = flight[Math.max(0, across)];
    const [a, b] = await drawSummon(page, spinState(l2.reels), l2.beat, [at, at]);
    check(`summon ${sz}: the same frame drawn twice is pixel-identical`, a.hash === b.hash, `${a.hash} ${b.hash}`);
    // A stored no-line board: four frames, then four orbs (each cell empty, an orb on its way to the centre).
    const nl = SUMMON.noLine;
    const mn = summonMoments(nl.beat);
    const [nlFramed, nlOrbs] = await drawSummon(page, spinState(nl.reels), nl.beat, [mn.head - 1, mn.head + 20], { refMs: mn.head - 1, rgb: [0xf0, 0xdc, 0xa0] });
    await page.screenshot({ path: `shots/summon-noline-orbs-${sz}.png` });
    const lit = nlFramed.edges.flatMap((p, i) => (goldEdge(p) ? [i] : []));
    check(`summon ${sz}: a stored no-line board frames its four Infantry`, JSON.stringify(lit) === JSON.stringify(nl.beat.from), JSON.stringify(lit));
    // 20 ms after the head the orbs have barely left: an orb's white core at each winning cell's centre, none elsewhere.
    const white = (p) => p.every((v) => v >= 240);
    const cores = nlOrbs.centres.flatMap((p, i) => (white(p) ? [i] : []));
    check(`summon ${sz}: then four orbs leave the four cells`, JSON.stringify(cores) === JSON.stringify(nl.beat.from) && nlOrbs.outside > 0,
      JSON.stringify({ cores, centres: nlOrbs.centres, light: nlOrbs.outside }));
    // Level 3 at its landing (+40 ms): the letterbox's dark rows at the inside's top and bottom (at its left edge, clear
    // of the banner), not yet there before the merge; then the level 3 banner in gold.
    const l3 = SUMMON.l3;
    const m3 = summonMoments(l3.beat);
    const rows = await page.evaluate(() => {
      const L = window.__legion.layout;
      return { x: L.lane.x + 2, top: L.bar.y + L.bar.h + 2, bottom: L.lane.bottom - 3 };
    });
    const darkAt = (when) => page.evaluate(({ state, beat, t, rows }) => {
      window.__legion.draw(state, beat, t);
      const c = document.getElementById('scene');
      const k = c.width / c.getBoundingClientRect().width;
      const g = c.getContext('2d');
      const px = (y) => [...g.getImageData(Math.round(rows.x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
      return [px(rows.top), px(rows.bottom)];
    }, { state: spinState(l3.reels), beat: l3.beat, t: when / beatMs(l3.beat), rows });
    const dark = (p) => p[0] + p[1] + p[2] < 40;
    const landed = await darkAt(m3.land + 40);
    await drawSummon(page, spinState(l3.reels), l3.beat, [m3.land + 40]);
    await page.screenshot({ path: `shots/summon-l3-landing-${sz}.png` });
    const before = await darkAt(m3.merge - 10);
    check(`summon ${sz}: a level 3 landing: the letterbox's rows dark at the window's top and bottom (not before the merge)`,
      landed.every(dark) && !before.every(dark), JSON.stringify({ landed, before }));
    const [l3Late] = await drawSummon(page, spinState(l3.reels), l3.beat, [m3.land + 500], { str: S.levelThreeBanner(2) });
    check(`summon ${sz}: a level 3 landing shows "${S.levelThreeBanner(2)}" in gold`, l3Late.texts.includes(S.levelThreeBanner(2)) && !!l3Late.banner,
      JSON.stringify({ texts: l3Late.texts, banner: l3Late.banner }));
    await page.screenshot({ path: `shots/summon-l3-banner-${sz}.png` });
  }, size);
}

// ---------- Part 2's shots at a phone's pixel ratio (DPR 3): the spin and the summon, drawn with __legion.draw ----------
// shots/part2-<name>-<size>.png: nudge-before / nudge-after, nearmiss-framed / nearmiss-grey, r7-banner, l1/l2/l3-framed,
// -flight and -landing, and spin-btn-idle / spin-btn-stop.
const SHOT_L1 = { reels: [0, 0, 0, 1, 4, 2, 5, 1, 2], beat: summonBeat(0, 1, [0, 1, 2]) };
for (const size of [PORTRAIT, LANDSCAPE]) {
  const sz = `${size.width}x${size.height}`;
  const shot = async (page, name, state, beat, ms) => {
    const drawn = await drawSpin(page, state, beat, ms);
    await page.screenshot({ path: `shots/part2-${name}-${sz}.png` });
    return drawn;
  };
  await group(`part 2 shots ${sz}`, 'mode=local', async ({ page }) => {
    const nudge = reelsBeat(SPIN.nudge);
    const held = await shot(page, 'nudge-before', spinState(), nudge, TL.spin.nudge[0] - 1);
    const slid = await shot(page, 'nudge-after', spinState(), nudge, beatMs(nudge));
    const near = reelsBeat(SPIN.near);
    await shot(page, 'nearmiss-framed', spinState(), near, 1700);
    const grey = await shot(page, 'nearmiss-grey', spinState(), near, 3200);
    const r7 = await shot(page, 'r7-banner', spinState(), reelsBeat(SPIN.crystals), featureBannerMs(readBoard(SPIN.crystals)) + 200);
    const landings = {};
    for (const [name, o] of [['l1', SHOT_L1], ['l2', SUMMON.l2], ['l3', SUMMON.l3]]) {
      const m = summonMoments(o.beat);
      await shot(page, `${name}-framed`, spinState(o.reels), o.beat, m.head - 10);
      await shot(page, `${name}-flight`, spinState(o.reels), o.beat, Math.round((m.flight + m.drop) / 2));
      // level 3: 300 ms in, its banner has popped in (not still fading in over the new soldier's labels)
      landings[name] = await shot(page, `${name}-landing`, spinState(o.reels), o.beat, m.land + (name === 'l3' ? 300 : 40));
    }
    check(`part 2 shots ${sz}: the nudge's column moved between its shots; the near miss, R7 and level 3 shots show their banners`,
      cellDiff(held.cells[2], slid.cells[2]) > 8 && grey.texts.includes(S.noFeature) && r7.texts.includes(S.featureTier(1))
      && landings.l3.texts.includes(S.levelThreeBanner(2)) && !landings.l1.texts.includes(S.levelThreeBanner(0)),
      JSON.stringify({ nudge: cellDiff(held.cells[2], slid.cells[2]), grey: grey.texts, r7: r7.texts, l3: landings.l3.texts }));
  }, size, { scale: 3 });
  await group(`part 2 spin button ${sz}`, `force=${WIN},${WIN}&speed=1`, async ({ page }) => {
    const idle = await spinLook(page);
    check(`part 2 shots ${sz}: before the idle shot the Spin button is SPIN, enabled`, idle.name === S.spin && !idle.stop && !idle.disabled, JSON.stringify(idle));
    await page.screenshot({ path: `shots/part2-spin-btn-idle-${sz}.png` });
    await pressSpin(page);
    await page.waitForFunction(() => window.__legion.playing && window.__legion.index >= 1);
    const b = await spinLook(page);
    check(`part 2 shots ${sz}: before the STOP shot the Spin button is STOP ("${S.stopMark}" over "${S.stop}", labelled ${S.stop})`,
      b.stop && b.name === S.stopMark && b.price === S.stop && b.label === S.stop && !b.disabled, JSON.stringify(b));
    await page.screenshot({ path: `shots/part2-spin-btn-stop-${sz}.png` });
  }, size, { scale: 3 });
}

// ---------- Art A: the owner's pictures at a phone's pixel ratio (DPR 3), each state drawn with __legion.draw ----------
const ART_REELS = [0, 1, 2, 0, 1, 2, 3, 4, 5];
const ART_MANIFEST = JSON.parse(readFileSync(new URL('../src/art/manifest.json', import.meta.url), 'utf8'));
/** A fighter's height (1.0: a soldier L1) in device px at DPR 3, by size: plain numbers, checked on each Lv4 shot's soldier. */
const FIGHTER_PX = { '390x844': 168, '844x390': 216, '320x568': 144 };
/** A soldier of `type` at `level` with its rules' HP and attack, as a summon leaves it (src/playback.js withMax). */
const artSoldier = (type, level, hp = RULES.soldiers[type].hp) =>
  ({ type, level, hp, atk: RULES.soldiers[type].atk[level - 1], maxHp: RULES.soldiers[type].hp, initialHp: RULES.soldiers[type].hp });
/** A normal-world monster of `config` (its tier's family, at Lv4..Lv8 by config % 5), as its monster beat leaves it. */
const artMonster = (config) => {
  const m = RULES.monsters.normal[config];
  return { tier: m.tier, config, hp: m.hp, maxHp: m.hp, pay: m.pay * 100, protected: false };
};
const artState = (over) => ({ world: 'normal', reels: ART_REELS, featureReels: null, soldier: null, queue: [], monster: null, kills: 0, stage: 1,
  streak: 0, total: 0, featureTier: 0, banner: null, paused: [], boss: null, legion: null, coffins: 0, bossTrail: null, payIn: null, ...over });
/** Each art shot: its state (and beat, t), the pictures it must draw, the texts the canvas must show. */
const ART_SHOTS = [
  ...[1, 2, 3, 4, 5].flatMap((T) => [['lv4', 1, 0], ['lv8', 3, 4]].map(([lv, level, k]) => {
    const type = (T - 1) % 3, config = (T - 1) * 5 + k, monster = artMonster(config);
    return { name: `tier${T}-${lv}`, state: artState({ soldier: artSoldier(type, level), monster }),
      fighter: level === 1 ? ASSETS.soldiers[type][0] : null, pictures: [ASSETS.soldiers[type][level - 1], ASSETS.monsters[T - 1][k]], texts: [S.monsterLine(T, config, monster.pay)] };
  })),
  ...[1, 2, 3].map((T) => {
    const max = RULES.boss.hp[T - 1], hp = Math.round(max / 2);
    return { name: `giant${T}`, giant: ASSETS.boss[T - 1],
      state: artState({ world: 'feature', featureTier: T, soldier: artSoldier(2, 3), boss: { hp, maxHp: max, counter: RULES.boss.counter[T - 1] } }),
      pictures: [ASSETS.soldiers[2][2], ASSETS.boss[T - 1]], texts: [S.giantBar(T), S.lordHp(hp, max)] };
  }),
  // After a kill: the kind's chest beat, the chest its kill dropped (dropped: true), at t = 0.42: mid-way through the owner's
  // opening sheet (frame 6 of 12, src/scene.js drawChest), its popups rising.
  ...[['heal', { e: 'heal', amount: 100, soldierHp: 180 }], ['gold', { e: 'gold', mult: 300, extra: 5_700, total: 15_800 }],
    ['feature', { e: 'featureChest' }]].map(([kind, ev]) => ({ name: `chest-${kind}`, beat: { ...ev, dropped: true }, t: 0.42,
    state: artState({ soldier: artSoldier(0, 1, 80), kills: 1, streak: 1, total: 10_100 }), pictures: [ASSETS.chests[kind]], texts: [] })),
];
/**
 * A picture's drawn height in device px from its drawImage call: a still is drawn w × h; an animation sheet's frame
 * is drawn with its margin (src/sprites.js drawSprite: h + 2 · round((frame h − picture h) · h / (2 · picture h))).
 */
function pictureH({ name, sheet, dh, fh }) {
  const ih = ART_MANIFEST[name]?.h;
  if (!sheet || !ih) return dh;
  const near = Math.round((dh * ih) / fh);
  for (let d = 0; d <= 3; d++) for (const h of [near - d, near + d]) if (h + 2 * Math.round(((fh - ih) * h) / (2 * ih)) === dh) return h;
  return near;
}
const giantHeights = []; // { size, name, h, f } for the report
for (const size of [PORTRAIT, LANDSCAPE, { width: 320, height: 568 }]) {
  const sz = `${size.width}x${size.height}`;
  await group(`art ${sz}`, 'mode=local', async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    check(`art ${sz}: drawn at a device pixel ratio of 3`, await page.evaluate(() => devicePixelRatio) === 3);
    // The speed button: on a small phone in the top bar before mute, clear of the battle window; else in the window's
    // top-right corner, where the owner put it (layout().speed), inside the window under its stats bar.
    const sp = await page.evaluate(() => {
      const el = document.getElementById('speed-btn'), r = el.getBoundingClientRect(), c = document.getElementById('scene').getBoundingClientRect();
      const L = window.__legion.layout;
      const win = { x: c.x + L.window.x, y: c.y + L.window.y, w: L.window.w, h: L.window.h };
      return { parent: el.parentElement.id, next: el.nextElementSibling?.id, r: { x: r.x, y: r.y, w: r.width, h: r.height }, win,
        lane: { x: c.x + L.lane.x, y: c.y + L.lane.top + L.bar.h, right: c.x + L.lane.x + L.lane.w }, at: L.speed && { x: c.x + L.speed.x, y: c.y + L.speed.y, w: L.speed.w, h: L.speed.h },
        label: el.getAttribute('aria-label'), text: el.textContent };
    });
    const apart = (a, b) => a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5;
    const near = (a, b) => Math.abs(a - b) <= 1;
    if (sz === '320x568') {
      check(`art ${sz}: the speed button sits in the top bar before mute, clear of the battle window`,
        sp.parent === 'topbar' && sp.next === 'mute-btn' && !sp.at && apart(sp.r, sp.win), JSON.stringify(sp));
      const cycle = [];
      for (let i = 0; i < 3; i++) { await page.click('#speed-btn'); cycle.push(await page.textContent('#speed-btn')); }
      check(`art ${sz}: a tap on it in the top bar cycles the speed`, cycle.join(' ') === [S.speeds[1], S.speeds[2], S.speeds[0]].join(' '), cycle.join(' '));
    } else {
      check(`art ${sz}: the speed button stays in the battle window's top-right corner (layout().speed), under the stats bar`,
        sp.parent === 'main' && !!sp.at && near(sp.r.x, sp.at.x) && near(sp.r.y, sp.at.y) && near(sp.r.x + sp.r.w, sp.lane.right - 4)
        && near(sp.r.y, sp.lane.y + 3), JSON.stringify(sp));
    }
    check(`art ${sz}: the speed button keeps its label and text`, sp.label === S.speed && S.speeds.includes(sp.text), `${sp.label} ${sp.text}`);
    // Every picture of src/art drawn on the canvas, with its drawImage's height (and an animation sheet's frame height).
    await page.evaluate(() => {
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
        const m = /\/art\/(motion\/)?([\w-]+)\.png/.exec(src?.src ?? '');
        // top: the picture's own top in device px (drawSprite translates to it; a sheet's frame margin lies above it)
        if (m && window.__pictures) window.__pictures.push({ name: m[2], sheet: !!m[1], dh: a.length === 8 ? a[7] : a[3], fh: a.length === 8 ? a[3] : null, top: this.getTransform().f });
        return drawImage.call(this, src, ...a);
      };
    });
    for (const shot of ART_SHOTS) {
      const label = `art ${sz} ${shot.name}`;
      const drawn = await page.evaluate(({ state, beat, t }) => {
        window.__texts.clear();
        window.__pictures = [];
        window.__legion.draw(state, beat ?? null, t ?? 0);
        const out = { texts: [...window.__texts], pictures: window.__pictures };
        window.__pictures = null;
        return out;
      }, shot);
      const names = new Set(drawn.pictures.map((p) => p.name));
      const missing = shot.pictures.filter((n) => !names.has(n));
      check(`${label}: draws ${shot.pictures.join(', ')}`, missing.length === 0, `missing ${missing.join(', ')}; drawn ${[...names].join(', ')}`);
      const absent = shot.texts.filter((x) => !drawn.texts.includes(x));
      if (shot.texts.length) check(`${label}: the canvas shows ${shot.texts.map((x) => `"${x}"`).join(', ')}`, absent.length === 0,
        `missing ${absent.join(', ')}; drawn ${drawn.texts.join(' | ')}`);
      if (shot.fighter) {
        const one = drawn.pictures.find((p) => p.name === shot.fighter);
        check(`${label}: a soldier L1 is one fighter height, ${FIGHTER_PX[sz]} device px`, one && pictureH(one) === FIGHTER_PX[sz], `${one && pictureH(one)} px`);
      }
      if (shot.giant) {
        // The giant's height in fighter heights (FIGHTER_PX: never from the Knight beside it, which shrinks at 320×568).
        const giant = drawn.pictures.find((p) => p.name === shot.giant);
        const f = giant ? pictureH(giant) / FIGHTER_PX[sz] : NaN;
        giantHeights.push({ size: sz, name: shot.giant, h: giant && pictureH(giant), f });
        // src/scene.js giantBoxOf: min(the room under the stats bar and the Giant's bar, 2.6, max(2.0, its width's)). So
        // at most 2.6 and under the stats bar; at least 2.0 unless it is pressed up under the Giant's bar: then the room
        // left over its head is no more than that bar's band can take (layout().meter, or the speed button's height, and
        // the gap at the 16 px font cap), and never under 1.8. 320×568 is exempt from the 1.8 and pinned to its own band,
        // 1.40–1.49: 1.8 needs about 259 device px and there are only 208 between its bar and the ground.
        const [least, most] = sz === '320x568' ? [1.4, 1.49] : [1.8, 2.6];
        const { bar, meter } = await page.evaluate(() => {
          const { bar: b, meter: m } = window.__legion.layout, d = devicePixelRatio, speed = document.querySelector('#main > #speed-btn');
          const font = 16 * d;
          const band = Math.max((m.y + m.h - b.y - b.h) * d, speed ? (speed.offsetHeight + 6) * d : 0);
          return { bar: (b.y + b.h) * d, meter: band + Math.max(2, Math.round(font * 0.15)) + 1 };
        });
        const room = giant ? giant.top - bar : NaN;
        check(`${label}: the giant stands ${f.toFixed(3)} fighter heights tall: ${least}–${most}, under the stats bar, 2.0 or pressed up under the Giant's bar`,
          f <= most + 1e-9 && room >= -0.5 && f >= least && (f >= 2 - 1e-9 || room <= meter), `${f}; ${room} px over its head (the meter's band at most ${meter})`);
        // The same in plain numbers where the window is shortest for it (no layout(), which the scene itself computes): at
        // 844×390 and DPR 3 a fighter is 216 px tall; the giant is 400 px today, so 389 (1.8 fighters) to 411 (1.9).
        if (sz === '844x390') check(`${label}: the giant is 389–411 device px tall`, pictureH(giant) >= 389 && pictureH(giant) <= 411, `${giant && pictureH(giant)} px`);
      }
      await page.screenshot({ path: `shots/art-${shot.name}-${sz}.png` });
    }
  }, size, { scale: 3 });
}
console.log(`the giants' heights (fighter heights, DPR 3): ${giantHeights.map((g) => `${g.name} ${g.size} ${g.f.toFixed(3)} (${g.h} px)`).join('; ')}`);

// ---------- Part 3: the big win on the full-screen overlay (decision 18; Review Focus 1, 2 and 4) ----------
// A forced round that wins 10× or more (tools/force-round.mjs bigWin: under 100× and no Feature Spin, so Auto goes on).
const BIG_ROUND = findRound('bigWin');
const BIG_BEATS = playbackBeats(BIG_ROUND.events);
const BIG_END = BIG_BEATS.length - 1;
const BIG_TOTAL = mult(BIG_ROUND.events.at(-1).total);
const bigWinShows = (page) => page.waitForFunction(() => window.__legion.overlay && window.__legion.index === window.__legion.events.length - 1, null, { timeout: 90_000 });
const overlayShown = (page) => page.$eval('#overlay', (el) => !el.hidden && el.getClientRects().length > 0);
const spinCentre = (page) => page.$eval('#spin-btn', (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
/** The frame's t and whether the overlay shows. */
const bigFrame = (page) => page.evaluate(() => ({ t: window.__legion.frame[2], overlay: window.__legion.overlay, index: window.__legion.index }));
/** A finger on the page through the DevTools protocol (as touchscreen.tap does, but held, or cancelled): 'touchStart' | 'touchEnd' | 'touchCancel'. */
const cdpOf = new WeakMap(); // one DevTools session a page: a touch started in one must end in the same
const touchEvent = async (page, type, at = null) => {
  if (!cdpOf.has(page)) cdpOf.set(page, await page.context().newCDPSession(page));
  await cdpOf.get(page).send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
};
/** A press at `at` held `hold` ms: with the mouse (down, the hold, up) or a finger (touch start, the hold, touch end). */
async function tapAt(page, at, touch, hold = 80) {
  if (touch) {
    await touchEvent(page, 'touchStart', at);
    await page.waitForTimeout(hold);
    return touchEvent(page, 'touchEnd');
  }
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.waitForTimeout(hold);
  await page.mouse.up();
}
/** A press over SPIN held `hold` ms (tapAt). */
const tapSpin = async (page, touch, hold = 80) => tapAt(page, await spinCentre(page), touch, hold);
// The tap that ends the round is a short one, or a long press (900 ms: past SPIN's own 400 ms guard): its click is the
// overlay's however long it is held (Review Focus 1).
for (const [touch, hold] of [[false, 80], [true, 80], [false, 900], [true, 900]]) {
  const how = `${touch ? 'a finger' : 'the mouse'}${hold > 700 ? `, the last press held ${hold} ms` : ''}`;
  await group(`big win: a tap with ${how}`, `force=${BIG_ROUND.force}&speed=1`, async ({ page }) => {
    await pressSpin(page);
    await bigWinShows(page);
    const end = BIG_BEATS[BIG_END];
    const [count, len] = tapMarks(end, 1);
    check(`big win (${how}): the end beat carries it (${BIG_TOTAL}) and the overlay shows over the game`, !!end.big && await overlayShown(page)
      && (await bigFrame(page)).t < count / len, JSON.stringify(await bigFrame(page)));
    // Any click that reaches SPIN is counted (the button's own guards aside).
    await page.evaluate(() => { window.__spinClicks = 0; document.getElementById('spin-btn').addEventListener('click', () => { window.__spinClicks++; }); });
    await page.evaluate(() => window.__texts.clear());
    await tapSpin(page, touch);
    await page.waitForTimeout(100);
    const f = await bigFrame(page);
    const texts = await drawnTexts(page);
    check(`big win (${how}): a tap over SPIN jumps the count to its end (${BIG_TOTAL}, the hold) and starts no spin`,
      f.overlay && f.index === BIG_END && f.t >= count / len - 1e-6 && f.t < 1 && texts.includes(BIG_TOTAL) && texts.includes(S.bigWinTiers[0])
      && (await save(page)).spins.length === 1, JSON.stringify({ f, n: (await save(page)).spins.length, texts: texts.filter((x) => x.includes('×')) }));
    // The second tap ends the beat, and with it the round: the overlay hides between the press and the release.
    await tapSpin(page, touch, hold);
    await settled(page);
    await page.waitForTimeout(1000);
    const h = await hook(page);
    check(`big win (${how}): the second tap ends the round; the overlay hides and its click never reaches SPIN (no click on it, one spin saved)`,
      !h.playing && h.seenCount === 1 && !(await overlayShown(page)) && (await save(page)).spins.length === 1
      && await page.evaluate(() => window.__spinClicks) === 0, JSON.stringify({ playing: h.playing, n: (await save(page)).spins.length, clicks: await page.evaluate(() => window.__spinClicks) }));
    check(`big win (${how}): the result line names the tier and the win`, h.line === S.bigWinLine(S.bigWinTiers[0], BIG_TOTAL), h.line);
    check(`big win (${how}): the balance is start − bet + payout`, await balanceText(page) === coins(START - BET + h.spin.payout), await balanceText(page));
  }, PORTRAIT, { touch });
}
// A pointer cancelled after it went down on the overlay makes no click, so it leaves nothing to swallow: a real click
// straight after it (on the speed button, under 700 ms later) is not eaten.
await group('big win: a cancelled touch on the overlay eats no later click', `force=${BIG_ROUND.force}&speed=1`, async ({ page }) => {
  await pressSpin(page);
  await bigWinShows(page);
  await tapSpin(page, true); // to the count's end
  await page.waitForTimeout(100);
  await touchEvent(page, 'touchStart', await spinCentre(page)); // ends the round
  await touchEvent(page, 'touchCancel');
  const done = await page.evaluate(() => !window.__legion.playing);
  const sp = await page.$eval('#speed-btn', (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.click(sp.x, sp.y);
  await page.waitForTimeout(100);
  const speed = await page.evaluate(() => window.__legion.speed);
  check('big win: after a cancelled touch on the overlay (which ended the round), the next click works: the speed button goes 1× → 2×',
    done && speed === 2 && (await text(page, '#speed-btn')) === S.speeds[1], JSON.stringify({ done, speed }));
  await settled(page);
  check('big win: the cancelled touch started no spin', (await save(page)).spins.length === 1, `${(await save(page)).spins.length} spins`);
});
// The tap after the one that lets go of an overlay (a player tapping quickly to get on) does nothing: not the lever (a paid
// spin), not STOP (the rest of a bought Feature Spin). The guard is ROLE_GUARD_MS from that tap's release.
const GUARD_TAP = 150; // ms from a tap's release to the next tap, well inside the guard
for (const [touch, hold] of [[false, 60], [true, 60], [false, 900]]) {
  const how = `${touch ? 'a finger' : 'the mouse'}${hold > 700 ? `, the last press held ${hold} ms` : ''}`;
  await group(`tap guard: the lever after a big win, with ${how}`, `force=${BIG_ROUND.force}&speed=1`, async ({ page }) => {
    await pressSpin(page);
    await bigWinShows(page);
    const { rest } = await leverAt(page);
    await tapAt(page, rest, touch, 60); // the count's end
    await page.waitForTimeout(GUARD_TAP);
    await tapAt(page, rest, touch, hold); // ends the round
    await page.waitForFunction(() => window.__legion.lever); // the lever is back in play, under the finger
    await page.waitForTimeout(GUARD_TAP);
    await tapAt(page, rest, touch, 60);
    await page.waitForTimeout(300);
    const h = await hook(page);
    check(`tap guard (${how}): a third quick tap, on the lever, starts no paid spin`, !h.playing && (await save(page)).spins.length === 1
      && await balanceText(page) === coins(START - BET + h.spin.payout), `${(await save(page)).spins.length} spins, ${await balanceText(page)}`);
    await page.waitForTimeout(ROLE_GUARD_MS);
    await tapAt(page, rest, touch, 60);
    await page.waitForFunction(() => window.__legion.playing, null, { timeout: 2000 }).catch(() => {});
    check(`tap guard (${how}): once it has passed the same tap pulls the lever`, (await save(page)).spins.length === 2, `${(await save(page)).spins.length} spins`);
  }, PORTRAIT, { touch });
}
await group('tap guard: STOP after the wheel', `force=${BOSS_ROUND.force}&speed=1`, async ({ page }) => {
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.overlay, null, { timeout: 60_000 });
  const n = await page.evaluate(() => window.__legion.index);
  await tapSpin(page, false, 60); // the result plate
  await page.waitForTimeout(GUARD_TAP);
  await tapSpin(page, false, 60); // the wheel's end: the button under the finger is STOP again
  const gone = !(await overlayShown(page));
  await page.waitForTimeout(GUARD_TAP);
  await tapSpin(page, false, 60);
  await page.waitForTimeout(100);
  let h = await hook(page);
  check('tap guard: a third quick tap, on STOP as the wheel lets go, does not end the Feature Spin', gone && h.playing && h.index === n && h.seenCount === 0,
    JSON.stringify({ gone, playing: h.playing, index: h.index, seen: h.seenCount }));
  await page.waitForTimeout(ROLE_GUARD_MS);
  await tapSpin(page, false, 60);
  await settled(page);
  h = await hook(page);
  check('tap guard: once it has passed, STOP ends the round', !h.playing && h.seenCount === 1, JSON.stringify({ playing: h.playing, seen: h.seenCount }));
});
await group('tap guard: S is never guarded', `force=${BOSS_ROUND.force}&speed=1`, async ({ page }) => {
  await pressSpin(page);
  await page.waitForFunction(() => window.__legion.overlay, null, { timeout: 60_000 });
  await tapSpin(page, false, 60);
  await tapSpin(page, false, 60);
  const gone = !(await overlayShown(page));
  await page.keyboard.press('s');
  const h = await hook(page);
  check('tap guard: S straight after the tap that ended the wheel skips the round', gone && !h.playing, JSON.stringify({ gone, playing: h.playing }));
});
// A press on the overlay that makes no click (the right button's, or one whose release never came) eats nothing later.
await group('big win: a right-button press on the overlay eats no later key press', `force=${BIG_ROUND.force}&speed=1`, async ({ page }) => {
  await pressSpin(page);
  await bigWinShows(page);
  await tapSpin(page, false, 60); // the count's end
  const at = await spinCentre(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down({ button: 'right' }); // ends the round; its release is a contextmenu, never a click
  await page.mouse.up({ button: 'right' });
  await settled(page);
  await page.waitForTimeout(2 * ROLE_GUARD_MS);
  await page.focus('#spin-btn');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__legion.playing, null, { timeout: 2000 }).catch(() => {});
  check('big win: after a right-button press on the overlay, Enter on SPIN spins (it is not eaten)', (await save(page)).spins.length === 2, `${(await save(page)).spins.length} spins`);
});
await group('big win: a press on the overlay whose release never came eats no later click', `force=${BIG_ROUND.force}&speed=1`, async ({ page }) => {
  await pressSpin(page);
  await bigWinShows(page);
  // the mouse went down on the overlay and its release was lost (the window lost the focus)
  await page.evaluate(() => document.getElementById('overlay').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true })));
  await page.keyboard.press('s');
  await settled(page);
  await page.click('#speed-btn');
  check('big win: after a press on the overlay whose release never came, the next click works (the speed button goes 1× → 2×)',
    await page.evaluate(() => window.__legion.speed) === 2, await text(page, '#speed-btn'));
});
await group('big win: the S key skips the round', `force=${BIG_ROUND.force}&speed=2`, async ({ page }) => {
  await pressSpin(page);
  await bigWinShows(page);
  await page.keyboard.press('s');
  await settled(page);
  const h = await hook(page);
  check('big win: S during the big win ends the round on its total; the overlay hides; seen once',
    !h.playing && h.seenCount === 1 && !(await overlayShown(page)) && (await page.evaluate(() => window.__legion.endState.total)) === BIG_ROUND.events.at(-1).total,
    JSON.stringify({ playing: h.playing, seen: h.seenCount }));
});
for (const size of [PORTRAIT, LANDSCAPE, { width: 320, height: 568 }]) {
  const sz = `${size.width}x${size.height}`;
  await group(`big win: ?beat=${BIG_END} draws the overlay ${sz}`, `force=${BIG_ROUND.force}&speed=1&beat=${BIG_END}`, async ({ page }) => {
    await pressSpin(page);
    await page.waitForFunction((n) => window.__legion.paused === n, BIG_END);
    const [, ev, t] = await page.evaluate(() => window.__legion.frame);
    const texts = await drawnTexts(page);
    check(`big win ${sz}: held on the end beat (${BIG_END}) at t = 0.5, the overlay shows its count`,
      ev.e === 'end' && !!ev.big && t === 0.5 && await page.evaluate(() => window.__legion.overlay) && await overlayShown(page) && texts.some((x) => /^\d[\d,]*\.\d\d×$/.test(x)),
      JSON.stringify({ e: ev.e, t, texts: texts.filter((x) => x.includes('×')) }));
    // the hook's show(n) addresses the same beats (the player's): its end at the count's end shows the final amount
    const [count, len] = tapMarks(BIG_BEATS[BIG_END], 1);
    await page.evaluate(([n, t]) => { window.__texts.clear(); window.__legion.show(n, t); }, [BIG_END, (count + 100) / len]);
    const late = await drawnTexts(page);
    check(`big win ${sz}: __legion.show(${BIG_END}) is the same end beat: ${BIG_TOTAL} and ${S.bigWinTiers[0]}`, late.includes(BIG_TOTAL) && late.includes(S.bigWinTiers[0]), late.join(' | '));
    await page.screenshot({ path: `shots/bigwin-${sz}.png` });
  }, size);
}
await group('big win: Auto goes on after it, the overlay hidden', `force=${BIG_ROUND.force}&speed=2`, async ({ page }) => {
  await page.click('#auto-btn');
  await page.click('#auto-menu button[data-n="10"]');
  await bigWinShows(page);
  check('big win (Auto): the overlay shows on spin 1', await overlayShown(page));
  await page.waitForFunction(() => window.__legion.seenCount >= 1 && window.__legion.playing, null, { timeout: 60_000 });
  const h = await hook(page);
  check('big win (Auto): after onDone the next spin started by itself (Auto · 9), the overlay hidden',
    h.playing && (await save(page)).spins.length === 2 && await text(page, '#spin-btn .act-price') === S.autoLeft(9) && !(await overlayShown(page))
      && !(await page.evaluate(() => window.__legion.overlay)), JSON.stringify({ n: (await save(page)).spins.length, auto: await text(page, '#auto-btn') }));
  await page.click('#spin-btn'); // stop Auto
  await pressStop(page);
  await settled(page, 2);
});

// ---------- Task 4b: the speed button speeds up only the battle ----------
// The big-win round at 4×: a recorder samples each frame the player drew (performance.now(), the beat, its t), from a
// rAF callback chained through setTimeout so it runs after the player's in the same frame. A beat's real length is the
// slope between its first and last samples: (now − now₀) / (t − t₀).
await group('speed 4×: only the battle is sped up (Task 4b)', `force=${BIG_ROUND.force}&speed=4`, async ({ page }) => {
  const samplesP = page.evaluate(() => new Promise((resolve) => {
    const out = [];
    let seen = -1;
    let started = false;
    const step = () => {
      const L = window.__legion;
      if (L.playing) {
        started = true;
        if (L.frames !== seen) out.push({ now: performance.now(), i: L.index, t: L.frame[2], speed: L.frame[3] });
        seen = L.frames;
      } else if (started) return resolve(out);
      setTimeout(() => requestAnimationFrame(step), 0);
    };
    requestAnimationFrame(step);
  }));
  await pressSpin(page);
  const samples = await samplesP;
  await settled(page);
  const FRAME = 1000 / 60;
  /** Beat i's real length from its samples (t strictly inside the beat), or null with fewer than two. */
  const measured = (i) => {
    const s = samples.filter((x) => x.i === i && x.t > 0 && x.t < 1);
    if (s.length < 2 || s.at(-1).t - s[0].t < 0.3) return null;
    return (s.at(-1).now - s[0].now) / (s.at(-1).t - s[0].t);
  };
  const drawnAt = (i) => [...new Set(samples.filter((x) => x.i === i).map((x) => x.speed))];
  const show = (ms) => (ms == null ? 'none' : ms.toFixed(1));
  const reels = BIG_BEATS.findIndex((b) => b.e === 'reels');
  const want1 = realMs(beatMs(BIG_BEATS[reels]), 1);
  const got = measured(reels);
  check(`4×: the spin (beat ${reels}) takes its 1× real time, ${want1} ms (± a frame), drawn at 1×`,
    got != null && Math.abs(got - want1) <= FRAME && drawnAt(reels).every((x) => x === 1), `${show(got)} ms; drawn at ${drawnAt(reels)}`);
  const hits = BIG_BEATS.flatMap((b, i) => (b.e === 'hit' ? [i] : [])).filter((i) => measured(i) != null);
  check('4×: the round has hits to time', hits.length > 0, `${hits.length}`);
  const off = hits.filter((i) => {
    const want = realMs(beatMs(BIG_BEATS[i]), 4);
    return !(Math.abs(measured(i) - want) <= FRAME && Math.abs(want - realMs(beatMs(BIG_BEATS[i]), 1) / 4) < 1e-9 && drawnAt(i).every((x) => x === 4));
  });
  check(`4×: each hit takes a quarter of its 1× real time (± a frame), drawn at 4× (${hits.length} hits)`, hits.length > 0 && off.length === 0,
    off.map((i) => `beat ${i}: ${show(measured(i))} ms, want ${realMs(beatMs(BIG_BEATS[i]), 4)}; drawn at ${drawnAt(i)}`).join('; '));
  const battle = BIG_BEATS.flatMap((b, i) => (BATTLE_BEATS.has(b.e) ? [i] : []));
  check('4×: every battle beat is drawn at 4×, every other beat at 1× (beatSpeed)',
    BIG_BEATS.every((b, i) => drawnAt(i).every((x) => x === beatSpeed(b, 4))) && battle.length > 0,
    BIG_BEATS.map((b, i) => `${i} ${b.e} ${drawnAt(i)}`).filter((x, i) => drawnAt(i).some((v) => v !== beatSpeed(BIG_BEATS[i], 4))).join('; '));
  const end = BIG_BEATS[BIG_END];
  const wantEnd = realMs(beatMs(end), 1);
  const gotEnd = measured(BIG_END);
  check(`4×: the big win counts in full in its 1× real time, ${wantEnd} ms (± a frame), drawn at 1×`,
    !!end.big && gotEnd != null && Math.abs(gotEnd - wantEnd) <= FRAME && drawnAt(BIG_END).every((x) => x === 1), `${show(gotEnd)} ms; drawn at ${drawnAt(BIG_END)}`);
  const h = await hook(page);
  check('4×: the round ends on its total and the balance is start − bet + payout',
    !h.playing && await balanceText(page) === coins(START - BET + h.spin.payout), await balanceText(page));
});

// ---------- Part 3 Task 8: the enhancement wheel, then the power-up with the controls working ----------
// The Boss round's first soldier: the overlay shows the wheel (it takes the taps), then lets go at its end (6300 ms)
// so STOP, Auto and speed take real clicks, and a tap on the battle window jumps the power-up on to READY.
const POWER_AT = BOSS_BEATS.findIndex((e) => e.e === 'empower');
const POWER_MS = beatMs(BOSS_BEATS[POWER_AT]);
const POWER_PLAN = powerPlan(BOSS_BEATS[POWER_AT]);
/** Waits until the power beat plays at `ms` beat ms or later. */
const powerAt = (page, ms) => page.waitForFunction(([n, t]) => {
  const L = window.__legion;
  return L.playing && L.index === n && L.frame[1]?.e === 'empower' && L.frame[2] >= t;
}, [POWER_AT, ms / POWER_MS], { timeout: 60_000 });
/** The battle window's centre in page px (the scene's layout). */
const battleCentre = (page) => page.evaluate(() => {
  const r = document.getElementById('scene').getBoundingClientRect();
  const w = window.__legion.layout.window;
  return { x: r.left + w.x + w.w / 2, y: r.top + w.y + w.h / 2 };
});
const powerMs = (page) => page.evaluate((full) => { const L = window.__legion; return { index: L.index, ms: L.frame[2] * full, playing: L.playing }; }, POWER_MS);
await group('power-up: the overlay lets go after the wheel; speed works, a tap on the battle jumps to READY, STOP ends the round', `force=${BOSS_ROUND.force}&speed=2`, async ({ page }) => {
  check(`power-up: the Boss round's wheel comes once its whole legion has risen (beat ${POWER_AT}, ${POWER_MS} beat ms)`, POWER_AT > 0 && POWER_MS === POWER_PLAN.end && POWER_PLAN.wheel.end === 6300 && BOSS_BEATS.slice(0, POWER_AT).filter((e) => e.e === 'summon').length === BOSS_BEATS.find((e) => e.e === 'legion').count, `${POWER_AT} ${POWER_MS}`);
  await pressSpin(page);
  await powerAt(page, 1500);
  check('power-up: over the wheel the overlay shows (and takes the taps)', await overlayShown(page) && await page.evaluate(() => window.__legion.overlay));
  await powerAt(page, 6500);
  check('power-up: after the wheel (6300) the overlay is hidden and takes no taps', !(await overlayShown(page)) && !(await page.evaluate(() => window.__legion.overlay)));
  // The speed button takes a real click: 2× → 4×, and the beat plays on (the full one stays 1×).
  await page.click('#speed-btn');
  const sp = await powerMs(page);
  check('power-up: a click on the speed button changes the speed (2× → 4×); the power-up plays on', await text(page, '#speed-btn') === S.speeds[2]
    && sp.playing && sp.index === POWER_AT && sp.ms < POWER_PLAN.ready, JSON.stringify({ speed: await text(page, '#speed-btn'), ...sp }));
  // A tap on the battle window jumps to READY FOR BATTLE.
  const c = await battleCentre(page);
  await page.evaluate(() => window.__texts.clear());
  await page.mouse.click(c.x, c.y);
  const j = await powerMs(page);
  // READY pops from nothing at its own moment, so its words are first drawn a frame later.
  await page.waitForFunction((str) => window.__texts.has(str), S.readyForBattle, { timeout: 1000 }).catch(() => {});
  check('power-up: a tap on the battle window jumps to READY and READY FOR BATTLE is drawn', j.index === POWER_AT && j.ms >= POWER_PLAN.ready - 1e-6 && j.ms < POWER_PLAN.ready + 800
    && (await drawnTexts(page)).includes(S.readyForBattle) && !(await overlayShown(page)), JSON.stringify(j));
  // STOP takes a real click: the round folds to its end, seen once.
  await page.click('#spin-btn.stop:not(.settling)');
  await page.waitForFunction(() => !window.__legion.playing);
  const h = await hook(page);
  const end = await page.evaluate(() => window.__legion.endState);
  check('power-up: a click on STOP during the power-up ends the round on its total, seen once', !h.playing && h.seenCount === 1
    && end.total === BOSS_ROUND.events.at(-1).total && (await save(page)).spins.length === 1, JSON.stringify({ seen: h.seenCount, total: end.total }));
});

// ---------- Part 3: MAX WIN, and Skip or STOP in the middle of an overlay (Review Focus 3) ----------
const CAP = 5000 * PAY_UNIT;
const CAP_PAYOUT = Number(BigInt(BET) * BigInt(CAP) / BigInt(PAY_UNIT));
/** backend.spin answers its next spin as a capped round: the forced round's events with the end capped at 5,000×. */
const capNextSpin = (page) => page.evaluate(([cap, unit]) => {
  const b = window.__legion.backend;
  const real = b.spin.bind(b);
  let first = true;
  b.spin = async (input) => {
    const r = await real(input);
    if (!first || r.spin.refunded) return r;
    first = false;
    const payout = Number(BigInt(input.bet) * BigInt(cap) / BigInt(unit));
    const end = { ...r.spin.events.at(-1), total: cap, normal: cap, feature: 0, capped: true };
    return { spin: { ...r.spin, total: cap, normal: cap, feature: 0, capped: true, payout, events: [...r.spin.events.slice(0, -1), end] },
      balance: r.balance - r.spin.payout + payout };
  };
}, [CAP, PAY_UNIT]);
/** backend.seen is held (and counted) until window.__releaseSeen(), which lets it through and restores it. */
const holdSeen = (page) => page.evaluate(() => {
  const b = window.__legion.backend;
  const seen = b.seen.bind(b);
  window.__seenCalls = 0;
  b.seen = (id) => {
    window.__seenCalls++;
    return new Promise((res, rej) => { window.__releaseSeen = () => { b.seen = seen; seen(id).then(res, rej); }; });
  };
});
/**
 * On the first frame of the round's last beat with the overlay up and the beat's progress in [lo, hi): STOP pressed
 * (the Spin button's click, as a press on it) or the S key. Resolves { t (the progress it skipped at), playing (after) },
 * or null if the round ended first.
 */
const skipMidCount = (page, lo, hi, how) => page.evaluate(([lo, hi, how]) => new Promise((resolve) => {
  const step = () => {
    const L = window.__legion;
    const [, beat, t] = L.frame;
    if (L.playing && L.index === L.events.length - 1 && L.overlay && beat?.e === 'end' && t >= lo && t < hi) {
      if (how === 'stop') document.getElementById('spin-btn').click();
      else dispatchEvent(new KeyboardEvent('keydown', { key: 's' }));
      return resolve({ t, playing: L.playing });
    }
    if (!L.playing && L.done) return resolve(null);
    requestAnimationFrame(step);
  };
  step();
}), [lo, hi, how]);
const MAX_BEATS = playbackBeats([...BIG_ROUND.events.slice(0, -1), { ...BIG_ROUND.events.at(-1), total: CAP, normal: CAP, feature: 0, capped: true }]);
for (const [what, how] of [['big win', 'stop'], ['MAX WIN', 's']]) {
  const capped = what === 'MAX WIN';
  const end = capped ? MAX_BEATS.at(-1) : BIG_BEATS[BIG_END];
  const [count, len] = tapMarks(end, 2);
  const auto = how === 's'; // while Auto runs the one stop button ends Auto: STOP is a round's own when it is off
  const from = capped ? MAXWIN.count[0] : 0; // the count's start (beat ms)
  const total = capped ? CAP : BIG_ROUND.events.at(-1).total;
  await group(`${what}: ${how === 'stop' ? 'STOP' : 'the S key'} mid-count at 2×${auto ? ' with Auto on' : ''} (Review Focus 3)`, `force=${BIG_ROUND.force}&speed=2`, async ({ page }) => {
    if (capped) await capNextSpin(page);
    await holdSeen(page);
    if (auto) {
      await page.click('#auto-btn');
      await page.click('#auto-menu button[data-n="10"]');
    } else await pressSpin(page);
    const at = await skipMidCount(page, (from + (count - from) * 0.3) / len, (from + (count - from) * 0.7) / len, how);
    check(`${what}: skipped in the middle of its count (t ${at?.t?.toFixed(3)} of ${(count / len).toFixed(3)}) and the round stopped at once`,
      at != null && at.t * len > from && at.t * len < count && !at.playing, JSON.stringify(at));
    await page.waitForFunction(() => window.__legion.done && !window.__legion.playing);
    const endTotal = await page.evaluate(() => window.__legion.endState.total);
    const spin = (await hook(page)).spin;
    const payout = capped ? CAP_PAYOUT : spin.payout;
    check(`${what}: the round lands on its end state with the final number (${mult(total)})`, endTotal === total && spin.total === total && spin.capped === capped,
      JSON.stringify({ endTotal, total: spin.total }));
    check(`${what}: the overlay hides at once`, !(await overlayShown(page)) && !(await page.evaluate(() => window.__legion.overlay)));
    check(`${what}: WIN is the payout (${coins(payout)}) and the balance start − bet + payout`,
      await winText(page) === coins(payout) && await balanceText(page) === coins(START - BET + payout), `${await winText(page)} ${await balanceText(page)}`);
    check(`${what}: onDone once: seen() asked once`, await page.evaluate(() => window.__seenCalls) === 1, String(await page.evaluate(() => window.__seenCalls)));
    await page.evaluate(() => window.__releaseSeen());
    await page.waitForFunction(() => window.__legion.seenCount >= 1);
    if (capped) {
      // ≥ 100×: Auto stops (design decision 13); the next round is started by hand.
      const h = await hook(page);
      check('MAX WIN: Auto stops after it (big win), the overlay hidden', h.auto === null && h.line.includes(S.stopped.bigWin) && !h.playing && !(await overlayShown(page)), h.line);
    }
    await pressSpin(page); // the next round is started by hand
    await page.waitForFunction(() => window.__legion.playing && window.__legion.seenCount >= 1, null, { timeout: 60_000 });
    const h = await hook(page);
    check(`${what}: the next round starts with the overlay hidden; seen once for the first`,
      h.playing && h.seenCount === 1 && (await save(page)).spins.length === 2 && !(await overlayShown(page)) && !(await page.evaluate(() => window.__legion.overlay)), JSON.stringify({ n: (await save(page)).spins.length, seen: h.seenCount, auto: await text(page, '#auto-btn') }));
    await pressStop(page);
    await settled(page, 2);
  });
}
for (const size of [PORTRAIT, LANDSCAPE, { width: 320, height: 568 }]) {
  const sz = `${size.width}x${size.height}`;
  const END = MAX_BEATS.length - 1;
  await group(`MAX WIN: ?beat=${END} draws it ${sz}`, `force=${BIG_ROUND.force}&speed=1&beat=${END}`, async ({ page }) => {
    await capNextSpin(page);
    await pressSpin(page);
    await page.waitForFunction((n) => window.__legion.paused === n, END);
    const [, ev, t] = await page.evaluate(() => window.__legion.frame);
    const texts = await drawnTexts(page);
    check(`MAX WIN ${sz}: held on the end beat at t = 0.5 (5 s in), the overlay shows MAX WIN at the cap`,
      ev.e === 'end' && ev.max?.to === 5000 && !ev.big && t === 0.5 && await overlayShown(page)
        && [S.maxWinTitle, S.maxWinRibbon, S.maxWinReached, '5,000×'].every((x) => texts.includes(x)), JSON.stringify({ e: ev.e, max: ev.max, t, texts: texts.filter((x) => /×|MAX|LEGION/.test(x)) }));
    await page.screenshot({ path: `shots/maxwin-${sz}.png` });
    await page.evaluate(([n, t]) => { window.__texts.clear(); window.__legion.show(n, t); }, [END, 0.2]);
    const mid = await drawnTexts(page);
    check(`MAX WIN ${sz}: at 2 s it is still counting`, mid.some((x) => /^\d[\d,]*×$/.test(x) && x !== '5,000×'), mid.join(' | '));
    await page.screenshot({ path: `shots/maxwin-${sz}-count.png` });
  }, size);
}

// ---------- The stage banner sweeps over the ground, where a landscape page shows its line: the line steps out of its way ----------
const LINE_BEATS = playbackBeats(FX_ROUNDS.stage.events);
const LINE_AT = LINE_BEATS.findIndex((b) => b.ahead?.stageInfo);
for (const size of [LANDSCAPE, PORTRAIT]) {
  const sz = `${size.width}x${size.height}`;
  await group(`a replay's line and the stage banner ${sz}`, `force=${FX_ROUNDS.stage.force}&speed=1&beat=${LINE_AT}`, async ({ page }) => {
    await pressSpin(page);
    await page.waitForFunction((n) => window.__legion.paused === n, LINE_AT);
    await page.reload({ waitUntil: 'networkidle' }); // unseen: it replays, held on the same beat, with its line
    await page.waitForFunction((n) => window.__legion?.paused === n, LINE_AT);
    const line = () => page.$eval('#line', (el) => { const r = el.getBoundingClientRect(); return { text: el.textContent, seen: !el.hidden && getComputedStyle(el).opacity === '1', top: r.top, bottom: r.bottom }; });
    const during = await line();
    await page.evaluate((n) => window.__legion.show(n, 0.05), LINE_AT);
    const before = await line();
    check(`a replay's line ${sz}: ${size === LANDSCAPE ? 'hidden while the banner crosses the ground it lies on, shown before it' : 'between the cabinet and the window, so the banner leaves it alone'}`,
      during.text === S.replaying && before.seen && during.seen === (size !== LANDSCAPE), JSON.stringify({ during, before }));
  }, size);
}

// ---------- Part 3's shots at a phone's pixel ratio (DPR 3): every demo screen, held on a beat and drawn with __legion.show ----------
// shots/part3-<screen>-<phase>-<size>.png at 390×844, 844×390 and 320×568. Each moment comes from src/playback.js's own
// timelines, a little after its pop, flash and shake, so the words can be read. The forced rounds: BIG_ROUND, then mega,
// epic, legendary (a tier 3 Feature Spin that fells the Giant), bossFail3 and legionUp of tools/force-round.mjs.
const P3_ROUNDS = { big: BIG_ROUND, mega: findRound('mega'), epic: findRound('epic'), legendary: findRound('legendary'), failed: findRound('bossFail3'), legionUp: findRound('legionUp') };
const P3_BEATS = Object.fromEntries(Object.entries(P3_ROUNDS).map(([k, r]) => [k, playbackBeats(r.events)]));
P3_BEATS.max = MAX_BEATS; // BIG_ROUND's, capped (capNextSpin)
const P3_SIZES = [PORTRAIT, LANDSCAPE, { width: 320, height: 568 }];
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const isRgb = (p, hex, by = 6) => rgbOf(hex).every((v, i) => Math.abs(v - p[i]) <= by);
/**
 * Readies a held page for the shots: the pixel face loaded, the clock stopped (the idle frames and the embers follow
 * it, so a shot is the same every run), and each string and owner's picture drawn on the scene or the overlay
 * recorded in window.__drawn with its box in device px (a turned or scaled one's outer box).
 */
const recordDrawn = (page) => page.evaluate(async () => {
  await document.fonts.load('16px Jersey');
  performance.now = () => 10_000;
  window.__drawn = [];
  const add = (ctx, what, x0, y0, x1, y1) => {
    if (ctx.canvas.id !== 'scene' && ctx.canvas.id !== 'overlay') return;
    const m = ctx.getTransform();
    const at = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
    const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
    window.__drawn.push({ on: ctx.canvas.id, ...what, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
  };
  const { fillText, drawImage } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.fillText = function (str, x, y, ...rest) {
    const m = this.measureText(str);
    add(this, { text: String(str), px: parseFloat(/([\d.]+)px/.exec(this.font)[1]) }, x - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent, x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent);
    return fillText.call(this, str, x, y, ...rest);
  };
  CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
    const [, sheet, name] = /\/art\/(motion\/)?([\w-]+)\.png/.exec(src?.src ?? '') ?? [];
    const [x, y, w, h] = a.length === 8 ? a.slice(4) : a;
    if (name) add(this, { picture: name, sheet: !!sheet, dh: h ?? src.height, fh: a.length === 8 ? a[3] : null }, x, y, x + (w ?? src.width), y + (h ?? src.height));
    return drawImage.call(this, src, ...a);
  };
});
/** Draws beat n at `ms` beat ms with __legion.show: { drawn (recordDrawn's), hash (both canvases' pixels), overlay (shown), win, lane, meter and speed (the scene layout's, device px; speed null when the button is in the top bar), feet (the line the fighters stand on) }. */
const p3Draw = (page, n, ms, ev) => page.evaluate(([n, t]) => {
  window.__drawn.length = 0;
  window.__legion.show(n, t);
  let hash = 2166136261;
  for (const id of ['scene', 'overlay']) {
    const c = document.getElementById(id);
    if (id === 'overlay' && c.hidden) continue;
    const all = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer);
    for (let i = 0; i < all.length; i++) hash = Math.imul(hash ^ all[i], 16777619);
  }
  const { window: win, lane, meter, speed, lord } = window.__legion.layout;
  const dev = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * devicePixelRatio]));
  const over = document.getElementById('overlay');
  return { drawn: window.__drawn.slice(), hash, overlay: window.__legion.overlay, size: [over.width, over.height], win: dev(win), lane: dev(lane), meter: dev(meter), speed: speed && dev(speed), feet: (lord.y + lord.h) * devicePixelRatio };
}, [n, ms / beatMs(ev)]);
/** The pixels [r, g, b] of a w × h block of canvas `id` at (x, y) device px, in rows. */
const p3Pixels = (page, id, x, y, w, h) => page.evaluate(([id, x, y, w, h]) => {
  const d = document.getElementById(id).getContext('2d').getImageData(Math.round(x), Math.round(y), w, h).data;
  return Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => [...d.subarray((r * w + c) * 4, (r * w + c) * 4 + 3)]));
}, [id, x, y, Math.max(1, Math.round(w)), Math.max(1, Math.round(h))]);
/** The last box a string was drawn in (its own fill, after its outline's copies), or undefined. */
const boxOf = (f, str) => f.drawn.findLast((d) => d.text === str);
const centreOf = (b) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
const missingOf = (f, want) => want.filter((x) => !boxOf(f, x));
/** The longest side of `color` on a coin, a gem or a spark (6 of its pixels, at most 10 design px each: overlay.js piece), and a little. */
const PIECE = 64;
/**
 * `want` drawn on the overlay, and the ring of the plaque or panel `by` (one of them) stands in: on at least two of its
 * four sides a straight run of `color` longer than any coin or gem of the same colour can make (PIECE), within the
 * text's own height of it. Coins can cover a side, but never stand in for one.
 */
const ringed = async (page, f, want, by, color) => {
  const missing = missingOf(f, want);
  const at = boxOf(f, by);
  if (!at) return [false, `missing ${missing.join(', ')}`];
  const [w, h] = f.size;
  const px = h > w ? Math.min(w / 1080, h / 1920) : Math.min(w / 1920, h / 1080); // device px per design px (overlay.js)
  const runs = await page.evaluate(([at, rgb]) => {
    const c = document.getElementById('overlay'), reach = at.y1 - at.y0;
    const top = Math.max(0, Math.floor(at.y0 - reach)), rows = Math.min(c.height, Math.ceil(at.y1 + reach)) - top;
    const d = c.getContext('2d').getImageData(0, top, c.width, rows).data;
    const on = (x, y) => { const i = (y * c.width + x) * 4; return rgb.every((v, k) => Math.abs(v - d[i + k]) <= 6); };
    const longest = (lines, length, hit) => {
      let best = 0;
      for (let a = lines[0]; a < lines[1]; a++) for (let b = 0, run = 0; b < length; b++) { run = hit(a, b) ? run + 1 : 0; if (run > best) best = run; }
      return best;
    };
    const down = (x, y) => on(x, y), across = (y, x) => on(x, y);
    return { left: longest([0, Math.floor(at.x0)], rows, down), right: longest([Math.ceil(at.x1), c.width], rows, down),
      top: longest([0, Math.floor(at.y0) - top], c.width, across), bottom: longest([Math.ceil(at.y1) - top, rows], c.width, across) };
  }, [at, rgbOf(color)]);
  const sides = Object.values(runs).filter((n) => n > PIECE * px).length;
  return [f.overlay && missing.length === 0 && sides >= 2, `missing ${missing.join(', ')}; runs of ${color} round ${by}: ${JSON.stringify(runs)}, over ${(PIECE * px).toFixed(0)} px on ${sides} sides`];
};
/** The round's big win beat: { n, big } (its end's or its Feature result's, which plays first in its beat). */
const bigOf = (beats) => { const n = beats.findIndex((x) => x.big || x.result?.big); return { n, big: beats[n].big ?? beats[n].result.big }; };
const exitAt = (beats) => beats.findIndex((x) => x.e === 'exitFeature' && x.result);
/** The end of a result's screen, less 500 beat ms: every row in, the count over and its burst fallen. */
const resultAt = (beats) => { const n = exitAt(beats); return { n, ms: beatMs(beats[n]) - 500 }; };
const resultShot = (cleared, texts, color) => async ({ page, f, ev }) => {
  const r = ev.result;
  const total = mult(Math.round(r.win * PAY_UNIT));
  return [`the title, every row, TOTAL WIN ${total} and COLLECT, in the panel's gold ring`,
    ...(r.cleared === cleared ? await ringed(page, f, [...texts(r), S.resultTotal, total, S.resultCollect], total, color) : [false, 'the other result'])];
};
const units = (x) => Math.round(x * PAY_UNIT);
const BIG_COLORS = ['#ffd04a', '#b46aff', '#ff8a2a', '#ff3a2a']; // each tier's ring round its plaque
/** A tier's shot: 900 beat ms after the count reaches it (its flash over, its burst of coins clear of the number), still counting. */
const tierShot = (key, tier) => ({ screen: 'bigwin', phase: key, round: key,
  at: (b) => { const { n, big } = bigOf(b), plan = bigWinPlan(big.from, big.to); return { n, ms: Math.min(bigWinUps(big, plan).at(-1).ms + 900, plan.count - 100) }; },
  see: async ({ page, f, beats }) => {
    const { big } = bigOf(beats);
    const title = S.bigWinTiers[tier];
    const amount = f.drawn.findLast((d) => d.on === 'overlay' && /^[\d,]+\.\d\d×$/.test(d.text ?? ''))?.text;
    const [ok, why] = amount ? await ringed(page, f, [title], amount, BIG_COLORS[tier]) : [false, 'no count'];
    const others = S.bigWinTiers.filter((x) => x !== title && boxOf(f, x));
    return [`${title} over a running count, its plaque ringed in ${BIG_COLORS[tier]}`, ok && others.length === 0 && amount !== mult(units(big.to)), `${amount}; ${why}; also ${others}`];
  } });
const killAt = (b) => b.findIndex(popupKill);
/** A reward's "+x×" as drawn, with its centre, or null. */
const rewardOf = (f, pay) => { const v = boxOf(f, S.reward(mult(pay))); return v ? { v, ...centreOf(v) } : null; };
/** Where the streak's plaque shows: the stats bar's "STREAK n ×m". */
const streakOf = (f, ev) => boxOf(f, S.streakChip(ev.streak, ev.mult / 100));
const KILL = rewardPlan({ e: 'kill', mult: 200 }); // a streak's kill with nothing after it (popupKill)
const along = ([a, z], k) => a + k * (z - a);
/** A streak's kill whose only chest is gold: the beat of that chest. */
const goldAt = (b) => b.findIndex((x, i) => x.e === 'gold' && x.pays && b[i - 1].e === 'kill' && b[i - 1].streak >= 6);
const bossHitAt3 = (b, crit) => b.findIndex((x) => x.e === 'bossHit' && x.crit === crit && x.bossHp > 0);
/** The Giant's bar read off its track's middle row: the share that is red (its stripes too), and red or pale ghost. */
const giantBarRead = async (page, f) => {
  const rows = await p3Pixels(page, 'scene', f.meter.x, f.meter.y, f.meter.w, f.meter.h);
  const red = (p) => isRgb(p, '#ff3a2a', 2) || isRgb(p, '#c8201a', 2), ghost = (p) => isRgb(p, '#fff3b0', 2), track = (p) => isRgb(p, '#2a0608', 2);
  // the rows through its middle band: the fill, the ghost and the track and nothing else of the bar's
  const reads = rows.map((r) => ({ red: r.filter(red).length, ghost: r.filter(ghost).length, track: r.filter(track).length }));
  const best = reads.reduce((a, r) => (r.red + r.ghost + r.track > a.red + a.ghost + a.track ? r : a));
  const w = best.red + best.ghost + best.track;
  return { red: best.red / w, ghost: best.ghost / w, w };
};
/** A sweeping banner at its hold: its three lines, and its two borders in `color`, down a column at the window's left. */
const bannerShot = (phase, color, at, lines) => ({ screen: 'banner', phase, round: 'legendary', at, see: async ({ page, f, ev }) => {
  const want = lines(ev);
  const missing = missingOf(f, want);
  const column = (await p3Pixels(page, 'scene', f.lane.x + f.lane.w / 2, f.win.y, 1, f.win.h)).map((r) => isRgb(r[0], color, 3));
  const word = boxOf(f, want[0]);
  const above = word ? column.findIndex((on, y) => on && f.win.y + y < word.y0) : -1, below = word ? column.findLastIndex((on, y) => on && f.win.y + y > word.y1) : -1;
  // along the window's bottom, under the fighters' feet (in CSS px: its top below them, its foot over the frame)
  const css = (v) => (v / 3).toFixed(1);
  const clear = f.win.y + above - f.feet, foot = f.lane.bottom - (f.win.y + below + 1);
  return [`${want.map((x) => `"${x}"`).join(', ')} between two borders in ${color}, ${css(below + 1 - above)} px tall, ${css(clear)} px under the fighters' feet, on the window's bottom`,
    missing.length === 0 && above >= 0 && below > above && clear >= 0 && Math.abs(foot) <= 1, `missing ${missing.join(', ')}; borders ${above}, ${below}; feet ${f.feet - f.win.y}; foot ${foot}`];
} });
const powerN = (b) => b.findIndex((x) => x.power?.full === true);
const tokenWord = (kind, p) => (kind === 'atk' ? S.atkMult(p.atk) : kind === 'hp' ? S.hpMult(p.hp) : S.legionToken(p.legion));
/** A power-up token at rest, dropped in and about to fly: its word on its chip's colour, right of the soldier's middle. */
const tokenShot = (kind, color, { phase = kind, round = 'legendary', is = () => true } = {}) => ({ screen: 'power', phase, round,
  at: (b) => { const n = powerN(b), p = powerPlan(b[n]); return { n, ms: p.tokens.find((tk) => tk.kind === kind).at + p.enter }; },
  see: async ({ page, f, ev }) => {
    const str = tokenWord(kind, ev.power), b = boxOf(f, str);
    const fill = b ? (await p3Pixels(page, 'scene', b.x0 - 0.15 * b.px, centreOf(b).y, 1, 1))[0][0] : [0, 0, 0];
    const sol = f.drawn.findLast((d) => d.picture?.startsWith('soldier-'));
    return [`"${str}" on ${color}, over the soldier`, is(ev.power) && !!b && !f.overlay && isRgb(fill, color) && !!sol && centreOf(b).x > centreOf(sol).x, `${JSON.stringify(b)} ${fill}`];
  } });
const firstMonster = (b) => b.findIndex((x) => x.e === 'monster');
/** The soldier's or the monster's picture as drawn, `left` and `right` its own art's edges (a sheet's frame has wide margins round it). */
const creature = (f, kind) => {
  const d = f.drawn.findLast((x) => x.picture?.startsWith(`${kind}-`));
  const { h, cols } = ART_MANIFEST[d.picture];
  const half = (pictureH({ ...d, name: d.picture }) * (cols[1] - cols[0] + 1)) / h / 2;
  return { ...d, left: centreOf(d).x - half, right: centreOf(d).x + half };
};
const P3_SHOTS = [
  tierShot('big', 0), tierShot('mega', 1), tierShot('epic', 2), tierShot('legendary', 3),
  { screen: 'bigwin', phase: 'final', round: 'legendary', at: (b) => { const { n, big } = bigOf(b); return { n, ms: bigWinPlan(big.from, big.to).count + 500 }; },
    see: async ({ page, f, beats }) => {
      const amount = mult(units(bigOf(beats).big.to));
      return [`LEGENDARY at its final number, ${amount}`, ...await ringed(page, f, [S.bigWinTiers[3], amount], amount, BIG_COLORS[3])];
    } },
  { screen: 'maxwin', phase: 'slam', round: 'max', at: (b) => ({ n: b.length - 1, ms: MAXWIN.slam + 290 }), see: async ({ page, f, n, ev }) => {
    const before = await p3Draw(page, n, MAXWIN.slam - 10, ev);
    const early = !boxOf(before, S.maxWinTitle);
    await p3Draw(page, n, MAXWIN.slam + 290, ev);
    return ['MAX WIN lands 290 ms after its slam starts (not there before it), the ribbon not in yet', f.overlay && !!boxOf(f, S.maxWinTitle) && !boxOf(f, S.maxWinRibbon) && early && before.hash !== f.hash, `early ${early}`];
  } },
  { screen: 'maxwin', phase: 'end', round: 'max', at: (b) => ({ n: b.length - 1, ms: MAXWIN.count[1] + 500 }), see: async ({ page, f, n, ev }) => {
    const cap = S.maxWinCount(ev.max.to);
    const ring = await ringed(page, f, [S.maxWinTitle, S.maxWinRibbon, cap, S.maxWinReached], cap, '#a00a0a');
    const running = !boxOf(await p3Draw(page, n, MAXWIN.count[1] - 400, ev), cap);
    await p3Draw(page, n, MAXWIN.count[1] + 500, ev);
    return [`the count ends on ${cap} (still running 400 ms before), the plaque ringed in red`, ring[0] && running, ring[1]];
  } },
  { screen: 'result', phase: 'cleared', round: 'legendary', at: resultAt, see: resultShot(true, (r) => [S.resultCleared, S.resultSlain(r.slain.n), S.resultReward, S.resultWhole(units(r.reward)),
    S.resultTreasure, S.resultTreasureX(r.treasure * 100), S.resultBossTotal, S.resultWhole(units(r.boss))], '#ffd04a') },
  { screen: 'result', phase: 'failed', round: 'failed', at: resultAt, see: resultShot(false, (r) => [S.resultFailed, S.resultSlain(r.slain.n), S.resultBossLeft(r.left.hp, r.left.max)], '#ffd04a') },
  { screen: 'kill', phase: 'rate', round: 'legendary', at: (b) => ({ n: killAt(b), ms: along(KILL.token.fly, 0.6) }), see: ({ f, ev }) => {
    const own = rewardOf(f, (ev.pay * 100) / ev.mult), rate = boxOf(f, S.rate(ev.mult / 100)), from = streakOf(f, ev);
    return [`"${S.rate(ev.mult / 100)}" flies from "${S.streakChip(ev.streak, ev.mult / 100)}" at the window's top left to the monster's own ${S.reward(mult((ev.pay * 100) / ev.mult))}`,
      !!own && !!rate && !!from && from.x0 < f.lane.x + 0.1 * f.lane.w && centreOf(rate).x > from.x1 && centreOf(rate).y < own.y && !rewardOf(f, ev.pay), JSON.stringify({ own, rate, from })];
  } },
  { screen: 'kill', phase: 'popped', round: 'legendary', at: (b) => ({ n: killAt(b), ms: KILL.token.swell[1] + 100 }), see: ({ f, ev }) => {
    const p = rewardOf(f, ev.pay);
    return [`multiplied to "${S.reward(mult(ev.pay))}", the rate gone, TOTAL not yet paid`, !!p && !!streakOf(f, ev) && !boxOf(f, S.rate(ev.mult / 100)) && !boxOf(f, mult(ev.total)) && !!boxOf(f, mult(ev.total - ev.pay)), JSON.stringify(p)];
  } },
  { screen: 'kill', phase: 'flight', round: 'legendary', at: (b) => ({ n: killAt(b), ms: along(KILL.toTotal, 0.7) }), see: async ({ page, f, n, ev, ms }) => {
    const held = rewardOf(await p3Draw(page, n, KILL.token.swell[1] + 100, ev), ev.pay);
    await p3Draw(page, n, ms, ev);
    const p = rewardOf(f, ev.pay), to = boxOf(f, mult(ev.total - ev.pay));
    const way = p && held && to ? (held.y - p.y) / (held.y - centreOf(to).y) : NaN;
    const behind = p && f.speed ? p.v.x0 < f.speed.x + f.speed.w && p.v.x1 > f.speed.x && p.v.y0 < f.speed.y + f.speed.h && p.v.y1 > f.speed.y : false;
    return [`the reward is on its way to TOTAL (${(way * 100).toFixed(0)} % up), smaller, and clear of the speed button`, way > 0.1 && way < 0.95 && p.v.px < held.v.px && !behind, JSON.stringify({ way, behind, p, held, to, speed: f.speed })];
  } },
  { screen: 'kill', phase: 'gold', round: 'legendary', at: (b) => { const n = goldAt(b); return { n, ms: along(rewardPlan(b[n]).token.fly, 0.3) }; }, see: async ({ page, f, n, ev, beats, ms }) => {
    const { pay, total } = beats[n - 1], rate = S.rate(ev.mult / 100), plan = rewardPlan(ev);
    const p = rewardOf(f, pay), r = boxOf(f, rate), old = !!boxOf(f, mult(total - pay));
    const after = await p3Draw(page, n, plan.token.swell[1] + 100, ev);
    const grown = rewardOf(after, pay + ev.extra), waits = !!boxOf(after, mult(total - pay));
    await p3Draw(page, n, ms, ev);
    return [`"${S.reward(mult(pay))}" waits over the gold chest, its "${rate}" flies up into it and makes it ${S.reward(mult(pay + ev.extra))}, TOTAL not yet paid`,
      !!p && !!r && centreOf(r).y > p.y && old && !!grown && grown.v.px > p.v.px && waits, JSON.stringify({ p, r, old, grown, waits })];
  } },
  // a kill ends as its reward lands: TOTAL's bump plays into the beat after it, at its 1.12× peak here
  { screen: 'kill', phase: 'total', round: 'legendary', at: (b) => ({ n: killAt(b) + 1, ms: 0.35 * TL.reward.bump }), see: async ({ page, f, n, ev, beats, ms }) => {
    const total = mult(beats[n - 1].total);
    const rest = boxOf(await p3Draw(page, n, TL.reward.bump + 50, ev), total);
    await p3Draw(page, n, ms, ev);
    const b = boxOf(f, total), grown = b && rest ? b.px / rest.px : NaN;
    return [`TOTAL is the new ${total}, bumped to ${grown.toFixed(2)}×`, grown > 1.07 && grown < 1.16 && Math.abs(rest.x1 - b.x1 - 0.38 * (b.px - rest.px)) <= 1.5, // its frame grows inward from the right edge, its padding (0.38 of the letters) too
      JSON.stringify({ b, rest })];
  } },
  { screen: 'giant', phase: 'hit', round: 'legendary', at: (b) => ({ n: bossHitAt3(b, false), ms: TL.hit.contact + 160 }), see: async ({ page, f, ev, before }) => {
    const missing = missingOf(f, [S.giantBar(before.featureTier), S.lordHp(ev.bossHp, before.boss.maxHp), S.lordDamage(ev.dmg)]);
    const bar = await giantBarRead(page, f);
    const want = { red: ev.bossHp / before.boss.maxHp, ghost: (before.boss.hp - ev.bossHp) / before.boss.maxHp };
    return [`its bar is red to ${(want.red * 100).toFixed(1)} % with a pale ghost of the ${(want.ghost * 100).toFixed(1)} % just lost, "${S.lordDamage(ev.dmg)}", no CRIT!`,
      missing.length === 0 && !boxOf(f, S.critShout) && Math.abs(bar.red - want.red) < 0.01 && Math.abs(bar.ghost - want.ghost) < 0.01, JSON.stringify({ missing, bar, want })];
  } },
  { screen: 'giant', phase: 'crit', round: 'legendary', at: (b) => ({ n: bossHitAt3(b, true), ms: TL.hit.contact + TL.hit.bossCritStop + 120 }), see: async ({ page, f, ev, before }) => {
    const missing = missingOf(f, [S.lordHp(ev.bossHp, before.boss.maxHp), S.critShout, S.lordDamage(ev.dmg)]);
    const shout = boxOf(f, S.critShout), dmg = boxOf(f, S.lordDamage(ev.dmg));
    const inside = shout ? (await p3Pixels(page, 'scene', shout.x0, shout.y0, shout.x1 - shout.x0, shout.y1 - shout.y0)).flat().filter((p) => isRgb(p, '#ff2a1a', 2)).length : 0;
    return [`"${S.critShout}" in red over "${S.lordDamage(ev.dmg)}"`, missing.length === 0 && inside > 50 && centreOf(shout).y < centreOf(dmg).y, JSON.stringify({ missing, inside })];
  } },
  bannerShot('new-tier', '#ffd04a', (b) => ({ n: b.findIndex((x) => x.ahead?.stageInfo?.tier != null), ms: 1100 }), (ev) => stageTexts(ev.ahead.stageInfo)),
  bannerShot('stronger', '#ff3a2a', (b) => ({ n: b.findLastIndex((x) => x.ahead?.stageInfo?.mult != null), ms: 1100 }), (ev) => stageTexts(ev.ahead.stageInfo)),
  bannerShot('boss', '#b46aff', (b) => ({ n: b.findIndex((x) => x.e === 'boss'), ms: 1000 }), (ev) => [S.bossWord, S.giantAwakens, S.bossOdds(ev.banner.reward, ev.banner.treasureMax)]),
  { screen: 'wheel', phase: 'spinning', round: 'legendary', at: (b) => { const n = powerN(b); return { n, ms: powerPlan(b[n]).wheel.start + 400 }; }, see: async ({ page, f, n, ev, ms }) => {
    const later = await p3Draw(page, n, ms + 60, ev);
    const again = await p3Draw(page, n, ms, ev);
    const [title, plate] = [S.wheelTitle, S.atkMult(ev.power.atk)];
    return ['its title and tier, no result yet; the rings turn (the canvas changes in 60 ms, and back to the same frame)',
      f.overlay && missingOf(f, [title, S.wheelTier(ev.power.tier), S.wheelTag.atk, S.wheelTag.hp]).length === 0 && !boxOf(f, plate) && later.hash !== f.hash && again.hash === f.hash, `${f.hash} ${later.hash} ${again.hash}`];
  } },
  { screen: 'wheel', phase: 'result', round: 'legendary', at: (b) => { const n = powerN(b), w = powerPlan(b[n]).wheel; return { n, ms: w.plate + w.platePop + 50 }; }, see: async ({ page, f, ev }) => {
    const [atk, hp] = [S.atkMult(ev.power.atk), S.hpMult(ev.power.hp)];
    const ring = await ringed(page, f, [atk, hp], atk, '#ffd04a');
    return [`the plate "${atk}" and "${hp}" in its gold border, the title gone`, ring[0] && !boxOf(f, S.wheelTitle), ring[1]];
  } },
  tokenShot('atk', '#ff8a2a'), tokenShot('hp', '#5fd16a'),
  // the LEGION token: plain grey below ×1 (the soldier gets weaker), purple above it
  tokenShot('legion', '#a89fb8', { is: (p) => p.legion < 1 }), tokenShot('legion', '#b46aff', { phase: 'legion-up', round: 'legionUp', is: (p) => p.legion > 1 }),
  { screen: 'power', phase: 'ready', round: 'legendary', at: (b) => { const n = powerN(b); return { n, ms: powerPlan(b[n]).ready + 300 }; }, see: async ({ page, f, ev }) => {
    const b = boxOf(f, S.readyForBattle), hp = S.lordHp(ev.soldier.hp, ev.soldier.hp);
    const edge = b ? (await p3Pixels(page, 'scene', b.x0 - b.px, centreOf(b).y, b.px, 1))[0] : [];
    return [`"${S.readyForBattle}" in its gold border, the soldier at its own ATK and HP`, !!b && edge.some((p) => isRgb(p, '#ffd04a'))
      && missingOf(f, [`${S.wheelTag.atk} ${ev.soldier.atk}`, S.soldierPower]).length === 0 && [hp, hp.replace(/[ ,]/g, '')].some((x) => boxOf(f, x)), JSON.stringify(b)]; // beside the panel: its ATK alone, its HP closed up where it must
  } },
  // a later soldier has the power-up the first one's wheel won: no wheel, its tokens at once
  { screen: 'power', phase: 'shared', round: 'legendary', at: (b) => { const n = b.findIndex((x) => x.power?.shared === true); return { n, ms: TL.power.short.enter - 20 }; }, see: async ({ page, f, n, ev, beats, ms }) => {
    const first = beats[powerN(beats)].power;
    const start = await p3Draw(page, n, 50, ev);
    await p3Draw(page, n, ms, ev);
    return [`the next soldier takes over with the same ${S.atkMult(first.atk)} and ${S.hpMult(first.hp)}, with no wheel`,
      !start.overlay && !f.overlay && missingOf(f, [S.atkMult(first.atk), S.hpMult(first.hp)]).length === 0, JSON.stringify({ start: start.overlay, power: ev.power })];
  } },
  // a Reinforcement (a purple chest's or the War Horn's) is spun up on the reels, in the middle of the battle
  { screen: 'recruit', phase: 'reinforcement', round: 'legendary', at: (b) => { const n = b.findIndex((x) => x.recruit && x.reinforcement); return { n, ms: beatMs(b[n]) - 10 }; }, see: ({ ev, beats, n }) => {
    const read = readBoard(ev.cells), { soldier } = beats[n + 1];
    return [`the reels, spun by the ${beats[n - 1].e} before them, land on the soldier who then joins`, ['featureChest', 'horn'].includes(beats[n - 1].e) && read.win === soldier.type && read.level === soldier.level, JSON.stringify({ read, soldier })];
  } },
  { screen: 'walk', phase: 'monster', round: 'big', at: (b) => { const n = firstMonster(b), w = walkOf(b[n]); return { n, ms: (w.from + w.to) / 2 }; }, see: async ({ page, f, n, ev, ms }) => {
    const w = walkOf(ev);
    const [from, to] = [await p3Draw(page, n, w.from, ev), await p3Draw(page, n, w.to, ev)].map((x) => centreOf(creature(x, 'monster')).x);
    await p3Draw(page, n, ms, ev);
    const x = centreOf(creature(f, 'monster')).x;
    return [`the monster is half way from its side to the middle (${((from - x) / (from - to) * 100).toFixed(0)} %)`, from - to > 20 && Math.abs((from - x) / (from - to) - 0.5) < 0.15, JSON.stringify({ from, x, to })];
  } },
  { screen: 'walk', phase: 'meet', round: 'big', at: (b) => ({ n: firstMonster(b) + 1, ms: 0 }), see: ({ f, ev }) => {
    const sol = creature(f, 'soldier'), mon = creature(f, 'monster');
    const middle = (sol.right + mon.left) / 2, gap = mon.left - sol.right;
    return ['the soldier and the monster stand face to face in the middle of the window', ev.e === 'hit' && centreOf(sol).x < centreOf(mon).x && Math.abs(gap) < 0.1 * f.lane.w
      && Math.abs(middle - f.lane.x - f.lane.w / 2) < 0.1 * f.lane.w, JSON.stringify({ sol, mon, gap, middle, lane: f.lane })];
  } },
];
for (const size of P3_SIZES) {
  const sz = `${size.width}x${size.height}`;
  for (const round of [...new Set(P3_SHOTS.map((s) => s.round))]) {
    const beats = P3_BEATS[round];
    const shots = P3_SHOTS.filter((s) => s.round === round).map((s) => ({ ...s, ...s.at(beats) }));
    await group(`part 3 shots ${sz} ${round}`, `force=${(P3_ROUNDS[round] ?? BIG_ROUND).force}&speed=1&beat=${shots[0].n}`, async ({ page }) => {
      if (round === 'max') await capNextSpin(page);
      await pressSpin(page);
      await page.waitForFunction((n) => window.__legion.paused === n, shots[0].n);
      await recordDrawn(page);
      for (const { screen, phase, n, ms, see } of shots) {
        const label = `part 3 ${sz} ${screen}-${phase}`;
        const ev = beats[n];
        const inBeat = n >= 0 && ms >= 0 && ms < beatMs(ev);
        check(`${label}: ${Math.round(ms)} ms falls inside beat ${n} (${ev?.e})`, inBeat, `${beatMs(ev)}`);
        if (!inBeat) continue;
        const f = await p3Draw(page, n, ms, ev);
        const [what, ok, detail] = await see({ page, f, n, ms, ev, beats, before: stateAt(beats, n - 1) });
        check(`${label}: ${what}`, ok, detail);
        // A full-screen count never gives itself away: the battle's TOTAL is not drawn under its veil.
        if (['bigwin', 'maxwin', 'result'].includes(screen)) check(`${label}: the stats bar behind it shows no TOTAL`, f.overlay
          && f.drawn.some((d) => d.on === 'scene' && d.text?.startsWith('Stage ')) && !f.drawn.some((d) => d.on === 'scene' && d.text === S.total));
        // Review Focus 5: no word leaves the screen (the overlay's) or the battle window (the scene's).
        const out = f.drawn.filter((d) => d.text?.trim() && (d.on === 'overlay' ? d.x0 < 0 || d.y0 < 0 || d.x1 > f.size[0] || d.y1 > f.size[1]
          : d.x0 < f.win.x || d.y0 < f.win.y || d.x1 > f.win.x + f.win.w || d.y1 > f.win.y + f.win.h));
        check(`${label}: every word is inside ${f.overlay ? 'the screen' : 'the battle window'}`, f.drawn.some((d) => d.text) && out.length === 0, JSON.stringify(out.slice(0, 3)));
        await page.screenshot({ path: `shots/part3-${screen}-${phase}-${sz}.png` });
      }
    }, size, { scale: 3 });
  }
  // The Buy Feature cards are the page's own (no canvas): their entrance run to its end, then the middle one selected.
  await group(`part 3 shots ${sz} buy`, '', async ({ page }) => {
    await page.evaluate(() => document.fonts.load('16px Jersey'));
    await page.click('#buy-btn');
    await page.waitForSelector('#modal:not([hidden]) .buy-card');
    const look = () => page.evaluate(async () => {
      const ends = (a) => a.effect.getComputedTiming().endTime !== Infinity;
      for (const a of document.getAnimations()) if (ends(a)) a.finish(); else { a.pause(); a.currentTime = 0; }
      const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
      const card = document.querySelector('#modal .modal-card'), body = document.querySelector('#modal .modal-body');
      return { modal: rect(card), scrolls: [card, body].some((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1),
        cards: [...document.querySelectorAll('.buy-card')].map((c) => ({ ...rect(c), art: rect(c.querySelector('.buy-art')), parts: [...c.querySelectorAll('.buy-tier, .buy-line, .buy-go')].map(rect) })),
        faces: [...new Set([...document.querySelectorAll('.buy-card :is(.buy-tier, .buy-line, .buy-price, .buy-cost)')].map((el) => getComputedStyle(el).fontFamily.split(',')[0]))],
        view: { x: 0, y: 0, w: innerWidth, h: innerHeight } };
    });
    const within = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
    const rest = await look();
    check(`part 3 ${sz} buy-cards: three cards apart, each with its Giant and all its lines inside it, on the screen without scrolling`,
      rest.cards.length === 3 && !rest.scrolls && within(rest.modal, rest.view) && rest.cards.every((c, i) => within(c, rest.modal) && c.art.w > 20 && c.art.h > 20
        && [c.art, ...c.parts].every((p) => within(p, c)) && rest.cards.slice(i + 1).every((d) => !boxesHit(c, d))), JSON.stringify(rest));
    check(`part 3 ${sz} buy-cards: every word on the cards is in the pixel face`, rest.faces.length === 1 && rest.faces[0] === 'Jersey', rest.faces.join(', '));
    await page.screenshot({ path: `shots/part3-buy-cards-${sz}.png` });
    await page.focus('.buy-go[data-tier="2"]');
    const sel = await look();
    const grown = sel.cards.map((c, i) => c.w / rest.cards[i].w);
    check(`part 3 ${sz} buy-selected: the selected card grows to 1.05×, the others sit back, all on the screen`,
      Math.abs(grown[1] - 1.05) < 0.01 && grown[0] < 1 && grown[2] < 1 && sel.cards.every((c) => within(c, sel.view)), JSON.stringify({ grown, cards: sel.cards }));
    await page.screenshot({ path: `shots/part3-buy-selected-${sz}.png` });
  }, size, { scale: 3 });
}

await browser.close();
console.log(failed ? `${failed} check(s) FAILED` : 'all checks passed');
process.exit(failed ? 1 : 0);
