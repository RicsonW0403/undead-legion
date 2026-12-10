// Entry point. For now the page is a showcase of the static scene: ?scene=forest (the default) or ?scene=hell shows a
// fixed sample SceneState, for screenshots. The top and bottom bars are placeholders until the game is wired in.
import { coins } from './format.js';
import { createScene } from './scene.js';
import { S } from './strings.js';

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
    monster: { tier: 3, hp: 78, maxHp: 518, pay: 297, protected: true },
    kills: 2,
    stage: 1,
    total: 1250,
    featureTier: 3,
    banner: null,
  },
};
const state = SAMPLES[q.get('scene')] ?? SAMPLES.forest;

const $ = (id) => document.getElementById(id);
document.title = 'Undead Legion';
$('logo').textContent = S.title;
const bet = 100; // cents
for (const [id, label, value] of [
  ['balance', S.balance, coins(100_000_000)],
  ['bet', S.bet, coins(bet)],
  ['win', S.win, coins(Math.floor((bet * state.total) / 100))],
]) {
  $(id).querySelector('.stat-label').textContent = label;
  $(id).querySelector('b').textContent = value;
}
$('spin-btn').textContent = S.spin;
$('auto-btn').textContent = S.auto;

const canvas = $('scene');
canvas.setAttribute('role', 'img');
canvas.setAttribute('aria-label', S.sceneLabel);
const scene = createScene(canvas);
const draw = () => { scene.resize(); scene.render(state); };
new ResizeObserver(draw).observe(canvas);
draw();
