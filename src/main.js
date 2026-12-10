// Entry point. Until the full game is wired in (Task 5) the page has two uses:
// - ?scene=forest or ?scene=hell (also the default, forest, with no other parameter) shows a fixed sample SceneState,
//   for screenshots of the static scene;
// - ?auto=1 plays one local spin at bet 1 and stops on the end banner, for screenshots of the playback. With it:
//   ?force=<label:value,...> forces draws (src/local-backend.js forcedDraw; 'reel' values pin the reel layout),
//   ?speed=1|2|4 sets the speed (else the saved one), and ?beat=N pauses on beat N at t = 0.5 instead of playing.
//   Spin plays another round once one has ended. Keys: 1, 2, 4 set the speed; Escape or S skips.
//   window.__legion is a test hook: skip(), setSpeed(n), show(n, t), and the round's spin, events, beat index and frames.
import { coins } from './format.js';
import { createLocalBackend, forcedDraw } from './local-backend.js';
import { shownBalance, SPEEDS, stateAt } from './playback.js';
import { createPlayer } from './player.js';
import { cryptoInt } from './random.js';
import { createScene } from './scene.js';
import { S } from './strings.js';

const SPEED_KEY = 'undead-legion-speed-v1';
const BET = 100; // cents: bet 1
const q = new URLSearchParams(location.search);

// A level-2 Armoured against a tier-3 monster, with the reels showing six Armoured symbols.
const REELS = [1, 4, 1, 1, 0, 1, 5, 1, 1];
const SAMPLES = {
  forest: {
    world: 'normal',
    reels: REELS,
    soldier: { id: 1, type: 1, level: 2, hp: 200, atk: 220, hpMult: 100, atkMult: 100 },
    queue: [],
    monster: { tier: 3, hp: 80, maxHp: 300, pay: 172, protected: false },
    kills: 4,
    stage: 2,
    total: 307, // 43 + 64 + 95 + 105
    featureTier: 0,
    banner: null,
  },
  // Feature Spin tier 3: three soldiers with their multipliers, one fighting and two queued, against a tier-3 demon.
  hell: {
    world: 'feature',
    reels: REELS,
    soldier: { id: 2, type: 1, level: 2, hp: 800, atk: 440, hpMult: 400, atkMult: 200 },
    queue: [
      { id: 3, type: 0, level: 1, hp: 200, atk: 300, hpMult: 200, atkMult: 600 },
      { id: 4, type: 2, level: 1, hp: 600, atk: 320, hpMult: 200, atkMult: 200 },
    ],
    monster: { tier: 3, hp: 78, maxHp: 518, pay: 297, protected: false },
    kills: 2,
    stage: 1,
    total: 1250,
    featureTier: 3,
    banner: null,
  },
};

const $ = (id) => document.getElementById(id);
const setStat = (id, label, value) => {
  $(id).querySelector('.stat-label').textContent = label;
  $(id).querySelector('b').textContent = value;
};
$('logo').textContent = S.title;
$('spin-btn').textContent = S.spin;
$('auto-btn').textContent = S.auto;

const canvas = $('scene');
canvas.setAttribute('role', 'img');
canvas.setAttribute('aria-label', S.sceneLabel);
const scene = createScene(canvas);
// The last frame drawn, so a resize draws it again (a paused beat or the end banner included).
let frame = [{}, null, 0];
const view = { render(state, beat = null, t = 0) { frame = [state, beat, t]; scene.render(state, beat, t); } };
new ResizeObserver(() => { scene.resize(); scene.render(...frame); }).observe(canvas);

if (q.get('auto') === '1') playMode();
else showcase(SAMPLES[q.get('scene')] ?? SAMPLES.forest);

function showcase(state) {
  setStat('balance', S.balance, coins(100_000_000));
  setStat('bet', S.bet, coins(BET));
  setStat('win', S.win, coins(Math.floor((BET * state.total) / 100)));
  scene.resize();
  view.render(state);
}

function playMode() {
  const force = q.get('force');
  const backend = createLocalBackend({ draw: forcedDraw(force, (n) => cryptoInt(n)), reelDraw: forcedDraw(force, (n) => cryptoInt(n)) });
  const saved = Number(localStorage.getItem(SPEED_KEY));
  let speed = [Number(q.get('speed')), saved].find((s) => SPEEDS.includes(s)) ?? 1;
  const pauseAt = /^\d+$/.test(q.get('beat') ?? '') ? Number(q.get('beat')) : null;
  let current = null; // { spin, balance } of the round on screen

  const hook = {
    spin: null, events: [], done: false, endState: null, paused: null, frames: 0,
    skip: () => player.skip(),
    setSpeed: (s) => setSpeed(s),
    get speed() { return speed; },
    get playing() { return player.playing; },
    get index() { return player.beat; },
    get state() { return player.state; },
    get frame() { return frame; },
    /** Draws beat n of the round on screen at progress t, as ?beat=n does (for screenshots). */
    show(n, t = 0.5) { view.render(stateAt(hook.events, n - 1), hook.events[n], t); },
  };
  window.__legion = hook;
  const player = createPlayer({
    scene: { render(...args) { hook.frames++; view.render(...args); } },
    onEvent() {},
    onDone(end) {
      hook.done = true;
      hook.endState = end;
      setStat('balance', S.balance, coins(current.balance));
      setStat('win', S.win, coins(current.spin.payout));
      backend.seen(current.spin.id).catch(() => {});
      $('spin-btn').disabled = false;
    },
  });
  const setSpeed = (s) => {
    if (!SPEEDS.includes(s)) return;
    speed = s;
    player.setSpeed(s);
    localStorage.setItem(SPEED_KEY, String(s));
  };
  addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' || ev.key === 's' || ev.key === 'S') player.skip();
    else if (['1', '2', '4'].includes(ev.key)) setSpeed(Number(ev.key));
  });

  async function spinOnce() {
    $('spin-btn').disabled = true;
    const { spin, balance } = await backend.spin({ key: crypto.randomUUID().replace(/-/g, ''), bet: BET });
    current = { spin, balance };
    Object.assign(hook, { spin, events: spin.events, done: false, endState: null });
    setStat('balance', S.balance, coins(shownBalance(balance, spin, false)));
    setStat('win', S.win, '—');
    const events = spin.events;
    if (pauseAt !== null && events.length) {
      const n = Math.min(pauseAt, events.length - 1);
      hook.paused = n;
      view.render(stateAt(events, n - 1), events[n], 0.5);
      return;
    }
    player.play(events, speed);
  }

  $('spin-btn').addEventListener('click', () => { if (!player.playing) spinOnce(); });
  setStat('bet', S.bet, coins(BET));
  backend.me().then(({ balance }) => {
    setStat('balance', S.balance, coins(balance));
    setStat('win', S.win, '—');
    scene.resize();
    return spinOnce();
  });
}
