// Entry point: decides the mode first, then runs the game on that mode's backend.
//
// Mode: local only for now (demo coins, every round drawn in this browser; design reading (i)). Task 7 adds server
// mode, with a backend of the same interface. In local mode only, these test hooks work:
//   ?scene=forest|hell  a fixed sample scene, for screenshots of the static art; no backend is touched;
//   ?force=<label:value,...>  forces the local backend's draws (src/local-backend.js forcedDraw), for the round and,
//                       with the 'reel' label, its reel layout; the queues carry over from one spin to the next;
//   ?speed=1|2|4        the playback speed (else the saved one);
//   ?beat=N             each round that starts pauses on beat N at t = 0.5 instead of playing (for screenshots);
//   window.__legion     the game's state and controls for tools/legion-test.mjs and tools/perf-check.mjs.
// Nothing spends coins on load: a round starts only from Spin or Auto (or replays the unseen one).
//
// One spin: Spin (or Space/Enter) → backend.spin({ key, bet }) → the balance shows shownBalance(balance, spin, false)
// (the bet taken off, the win held back) and WIN the placeholder while the events play → on the end (or Skip) the
// real balance, WIN and the result line, the jingle on a win, then seen(id). A spin the backend has not marked seen
// (a reload mid-round) is replayed on load with the banner "Replaying your last round" and marked seen after.
// History replays a recent round watch-only: no balance change, no seen, no money.
import { coins, mult } from './format.js';
import { autoNext, canSpin, nearestBet, stepBet, validBet } from './game.js';
import { openHistory } from './history.js';
import { createLocalBackend, forcedDraw, RULES_KEY } from './local-backend.js';
import { openPaytable } from './paytable.js';
import { beatMs, initialState, resultLine, shownBalance, SPEEDS, stateAt } from './playback.js';
import { createPlayer } from './player.js';
import { cryptoInt } from './random.js';
import { createScene } from './scene.js';
import * as sfx from './sfx.js';
import { S } from './strings.js';
import { autoMenuOpen, closeAutoMenu, closeModal, createUI, lineText, modalOpen, placeLine, render, showLine, toggleAutoMenu } from './ui.js';

const SPEED_KEY = 'undead-legion-speed-v1';
const BET_KEY = 'undead-legion-bet-v1';
const LINE_ROOM = 40; // CSS px kept free between the reels and the lane in portrait, for the line (two rows)
const q = new URLSearchParams(location.search);
const newKey = () => crypto.randomUUID().replaceAll('-', '');
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage full or blocked: not saved */ } },
};
const isWin = (line) => line.kind === 'win' || line.kind === 'big';

// A level-2 Armoured against a tier-3 monster, with the reels showing six Armoured symbols (?scene=).
const REELS = [1, 4, 1, 1, 0, 1, 5, 1, 1];
const SAMPLES = {
  forest: {
    world: 'normal', reels: REELS, queue: [], kills: 4, stage: 2, total: 307, featureTier: 0, banner: null,
    soldier: { id: 1, type: 1, level: 2, hp: 200, atk: 220, hpMult: 100, atkMult: 100 },
    monster: { tier: 3, hp: 80, maxHp: 300, pay: 172, protected: false },
  },
  // Feature Spin tier 3: three soldiers with their multipliers, one fighting and two queued, against a tier-3 demon.
  hell: {
    world: 'feature', reels: REELS, kills: 2, stage: 1, total: 1250, featureTier: 3, banner: null,
    soldier: { id: 2, type: 1, level: 2, hp: 800, atk: 440, hpMult: 400, atkMult: 200 },
    queue: [
      { id: 3, type: 0, level: 1, hp: 200, atk: 300, hpMult: 200, atkMult: 600 },
      { id: 4, type: 2, level: 1, hp: 600, atk: 320, hpMult: 200, atkMult: 200 },
    ],
    monster: { tier: 3, hp: 78, maxHp: 518, pay: 297, protected: false },
  },
};

/** 'local' for now; Task 7 decides between server and local mode here, before anything else runs. */
function pickMode() {
  return 'local';
}

const mode = pickMode();
if (mode === 'local') {
  if (q.has('scene')) showcase(SAMPLES[q.get('scene')] ?? SAMPLES.forest);
  else {
    const force = q.get('force');
    const backend = force
      ? createLocalBackend({ draw: forcedDraw(force, (n) => cryptoInt(n)), reelDraw: forcedDraw(force, (n) => cryptoInt(n)) })
      : createLocalBackend();
    const beat = /^\d+$/.test(q.get('beat') ?? '') ? Number(q.get('beat')) : null;
    const speed = Number(q.get('speed'));
    // The test hook is installed in local mode only.
    window.__legion = startGame(backend, { local: true, test: { pauseAt: beat, speed: SPEEDS.includes(speed) ? speed : null } });
  }
}

/** The static sample scene (local mode, ?scene=). */
function showcase(state) {
  createUI(new Proxy({}, { get: () => () => {} }));
  const scene = createScene(document.getElementById('scene'));
  render({ balance: 100_000_000, local: true, bet: 100, win: coins(state.total), speedText: S.speeds[0] });
  scene.resize();
  scene.render(state);
  new ResizeObserver(() => { scene.resize(); scene.render(state); }).observe(document.getElementById('scene'));
}

/**
 * The game on a backend. `local`: demo coins and the top-up. `test` (local mode only): { pauseAt, speed }.
 * Returns the test hook; the caller installs it only in local mode.
 */
function startGame(backend, { local = false, test = null } = {}) {
  const canvas = document.getElementById('scene');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', S.sceneLabel);
  const scene = createScene(canvas, { lineRoom: LINE_ROOM });
  let frame = [initialState(), null, 0]; // the last frame drawn, so a resize draws it again
  let frames = 0; // frames the player drew (for the test hook)
  const show = (state, beat = null, t = 0) => { frame = [state, beat, t]; scene.render(state, beat, t); };

  const savedSpeed = Number(store.get(SPEED_KEY));
  const st = {
    rules: null,
    loadFailed: false,
    balance: null, // the backend's balance
    shown: null, // the balance on screen (the payout held back while a round plays)
    win: S.placeholder,
    bet: Number(store.get(BET_KEY)) || 100,
    speed: test?.speed ?? (SPEEDS.includes(savedSpeed) ? savedSpeed : 1),
    busy: false, // a spin or load request in flight
    topUpBusy: false,
    round: null, // { kind: 'spin' | 'replay' | 'watch', spin, balance }: the round on screen until it ends
    paused: false, // ?beat=N holds the round on one beat
    auto: null, // { left } while Auto runs
    autoWait: null, // the finished round's context while Auto waits for the tab to be shown
    line: null, // the line's main part, kept when a note is added
    note: null, // the note under it (why Auto stopped), kept until the next spin starts
    rulesChanged: false, // the stand-in admin saved new rules; taken up between rounds (syncRules)
  };

  const hook = {
    backend, spin: null, events: [], done: false, endState: null, paused: null, seen: null, seenCount: 0, sounds: [],
    get frames() { return frames; },
    get frame() { return frame; },
    get playing() { return player.playing; },
    get index() { return player.beat; },
    get state() { return player.state; },
    get speed() { return st.speed; },
    get auto() { return st.auto; },
    get balanceShown() { return st.shown; },
    get busy() { return st.busy; },
    get line() { return lineText(); },
    get layout() { return scene.layout(); },
    skip: () => skip(),
    setSpeed: (s) => setSpeed(s),
    reload: () => load(),
    /** Draws beat n of the round on screen at progress t, as ?beat=n does (for screenshots). */
    show(n, t = 0.5) { show(stateAt(hook.events, n - 1), hook.events[n], t); },
  };

  const player = createPlayer({
    scene: { render(...args) { frames++; show(...args); } },
    onEvent: beatSound,
    onDone: (end) => void finishRound(end),
  });

  const playing = () => player.playing || st.paused;
  const steps = () => st.rules?.betSteps ?? [st.bet];
  const idle = () => !playing() && !st.busy && !st.auto;

  function draw() {
    const all = steps();
    const spinOk = !st.auto && (st.loadFailed ? !st.busy : canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy }));
    const betOk = idle() && !!st.rules;
    render({
      balance: st.shown, local, bet: st.bet, win: st.win,
      canSpin: spinOk,
      canAuto: spinOk && !st.loadFailed,
      betDown: betOk && st.bet > all[0],
      betUp: betOk && st.bet < all[all.length - 1],
      auto: st.auto,
      playing: player.playing,
      speedText: S.speeds[SPEEDS.indexOf(st.speed)] ?? S.speeds[0],
      showTopUp: local && !!backend.topUp && !!st.rules && st.shown != null && st.shown < Math.min(...all) && idle(),
      topUpBusy: st.topUpBusy,
      muted: sfx.isMuted(),
      home: false, // ⌂ leads back to the hub: server mode only (Task 7)
    });
  }

  /**
   * Takes up rules the stand-in admin saved (a `storage` event in another tab): only between rounds, never while a round
   * plays or a request is in flight, so a round always runs on the rules it started with. The paytable and the bet steps
   * read st.rules, so they follow; a bet the new rules no longer offer snaps to the nearest step. A change that comes
   * mid-round waits (rulesChanged) for the round's end, or for the next spin.
   */
  async function syncRules() {
    if (!st.rulesChanged || playing() || st.busy || st.loadFailed) return;
    st.rulesChanged = false;
    st.busy = true;
    draw();
    try {
      const me = await backend.me();
      st.rules = me.rules;
      st.bet = nearestBet(steps(), st.bet);
      store.set(BET_KEY, String(st.bet));
    } catch { st.rulesChanged = true; } // tried again at the next chance
    st.busy = false;
    draw();
  }
  if (local) {
    addEventListener('storage', (ev) => {
      if (ev.key !== RULES_KEY && ev.key !== null) return; // null: storage cleared
      st.rulesChanged = true;
      void syncRules();
    });
  }

  /** Sets the line over the scene ({ text, kind } or null) and an optional note under it. */
  function line(main, note = null) {
    st.line = main;
    st.note = note;
    showLine(main, note);
    placeLine(scene.layout());
  }
  const errorLine = (text) => ({ text, kind: 'bad' });

  /** Sounds for the beat on screen; none for the beats a late frame passed over (only the last one started sounds). */
  function beatSound(i, ev, late) {
    if (late || !ev) return;
    const sec = beatMs(ev) / 1000 / player.speed;
    const play = {
      reels: () => sfx.reels(sec), summon: sfx.summon, monster: sfx.monster, hit: () => sfx.hit(!!ev.crit),
      counter: sfx.counter, kill: sfx.kill, heal: () => sfx.chest('heal'), gold: () => sfx.chest('gold'),
      featureChest: () => sfx.chest('feature'), enterFeature: () => sfx.rumble(sec), fall: sfx.fall,
    };
    if (!Object.hasOwn(play, ev.e)) return;
    hook.sounds.push(ev.e);
    play[ev.e]();
  }

  /** Starts a round on screen: a new spin, the unseen one replayed, or a history round watched (no money). */
  function begin(kind, spin, balance) {
    // `auto`: started by Auto, so only this round's end may drive Auto (not a manual round whose seen() is late).
    st.round = { kind, spin, balance, auto: kind === 'spin' && !!st.auto };
    // A clicked Spin keeps focus as it goes disabled; let the keys (S, Esc, 1/2/4) reach the page.
    if (document.activeElement?.id === 'spin-btn') document.activeElement.blur();
    const events = Array.isArray(spin.events) ? spin.events : [];
    Object.assign(hook, { spin, events, done: false, endState: null, paused: null });
    if (kind !== 'watch') {
      st.shown = shownBalance(balance, spin, false);
      st.win = S.placeholder;
    }
    line(kind === 'replay' ? { text: S.replaying, kind: 'info' } : kind === 'watch' ? { text: S.watching, kind: 'info' } : null);
    if (events.length === 0) {
      // A refunded spin: nothing to animate; the board keeps its last frame.
      draw();
      void finishRound(null);
      return;
    }
    if (test?.pauseAt != null) {
      const n = Math.min(test.pauseAt, events.length - 1);
      st.paused = true;
      hook.paused = n;
      show(stateAt(events, n - 1), events[n], 0.5);
      draw();
      return;
    }
    player.play(events, st.speed);
    draw();
  }

  /** The round on screen has played (or was skipped): the real balance, WIN, the line and the jingle, then seen. */
  async function finishRound(end) {
    const r = st.round;
    if (!r) return;
    hook.done = true;
    hook.endState = end;
    const { spin } = r;
    if (r.kind === 'watch') {
      st.round = null;
      line({ text: S.replayEnd(mult(spin.total)), kind: 'info' });
      draw();
      return;
    }
    st.balance = r.balance;
    st.shown = r.balance;
    const result = resultLine(spin, spin.bet);
    st.win = isWin(result) ? coins(spin.payout) : coins(0);
    line(result, st.note); // Stop pressed during this round: its note stays under the result
    if (isWin(result)) { sfx.jingle(); hook.sounds.push('jingle'); }
    draw();
    let error = false;
    try {
      await backend.seen(spin.id);
    } catch {
      error = true;
      line(errorLine(S.seenFailed), st.note);
    }
    hook.seen = spin.id;
    hook.seenCount++;
    if (st.round === r) st.round = null;
    if (r.auto) continueAuto({ spin, error });
    else void syncRules();
    draw();
  }

  async function spin() {
    if (st.loadFailed) return void load();
    if (!canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy })) return false;
    st.busy = true;
    line(null);
    draw();
    if (st.rulesChanged) { // saved mid-round (Auto goes straight on): the bet may need to snap before it is sent
      st.busy = false;
      await syncRules();
      if (!canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy })) {
        if (st.auto) stopAuto('balance'); // the snapped bet is more than the balance
        draw();
        return false;
      }
      st.busy = true;
    }
    let r;
    try {
      r = await backend.spin({ key: newKey(), bet: st.bet });
    } catch (e) {
      st.busy = false;
      const text = e?.code === 'insufficient_balance' ? S.notEnough : S.spinFailed;
      if (st.auto) stopAuto('error', errorLine(text));
      else line(errorLine(text));
      draw();
      return false;
    }
    st.busy = false;
    begin('spin', r.spin, r.balance);
    return true;
  }

  /** After an Auto round has played and been marked seen: the next spin, a wait while hidden, or a stop with its reason. */
  function continueAuto(ctx) {
    if (!st.auto) return;
    const r = autoNext(st.auto, { spin: ctx.spin, balanceShown: st.shown, bet: st.bet, error: ctx.error, hidden: document.hidden });
    if (r.stop === 'hidden') {
      st.autoWait = ctx;
      return;
    }
    if (r.stop) return stopAuto(r.stop);
    st.auto = r.auto;
    draw();
    void spin();
  }
  function stopAuto(reason, main = st.line) {
    st.auto = null;
    st.autoWait = null;
    line(main, S.stopped[reason]);
    draw();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !st.autoWait) return;
    const ctx = st.autoWait;
    st.autoWait = null;
    continueAuto(ctx);
  });

  function skip() {
    if (!player.playing) return;
    sfx.hush(); // the beat's sounds are scheduled ahead (the reels, the rumble): cut them
    player.skip();
  }
  function setSpeed(s) {
    if (!SPEEDS.includes(s)) return;
    st.speed = s;
    player.setSpeed(s);
    store.set(SPEED_KEY, String(s));
    draw();
  }
  function stepTo(dir) {
    if (!idle() || !st.rules) return;
    st.bet = stepBet(steps(), st.bet, dir);
    store.set(BET_KEY, String(st.bet));
    draw();
  }
  async function topUp() {
    if (st.topUpBusy || !idle()) return;
    st.topUpBusy = true;
    draw();
    try {
      const r = await backend.topUp();
      st.balance = r.balance;
      st.shown = r.balance;
      line(null);
    } catch {
      line(errorLine(S.topUpFailed));
    } finally {
      st.topUpBusy = false;
      draw();
    }
  }
  function history() {
    const current = st.round && st.round.kind !== 'watch' ? st.round.spin.id : null;
    openHistory(backend, {
      hideId: current,
      onReplay(sp) {
        if (!idle()) return;
        closeModal();
        begin('watch', sp, null);
      },
      onError: (what) => line(errorLine(what === 'replay' ? S.replayFailed : S.historyFailed)),
    }).catch(() => { closeModal(); line(errorLine(S.historyFailed)); });
  }

  createUI({
    tap: () => sfx.unlock(),
    betDown: () => stepTo(-1),
    betUp: () => stepTo(1),
    spin: () => { sfx.click(); void spin(); },
    auto() {
      if (st.auto) return stopAuto('user');
      if (!st.loadFailed && canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy })) toggleAutoMenu();
    },
    autoPick(n) {
      if (st.auto || !canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy })) return;
      st.auto = { left: n };
      sfx.click();
      void spin();
    },
    speed: () => setSpeed(SPEEDS[(SPEEDS.indexOf(st.speed) + 1) % SPEEDS.length]),
    skip,
    topUp: () => void topUp(),
    paytable: () => { if (st.rules) openPaytable(st.rules); },
    history,
    mute: () => { if (sfx.toggleMute()) sfx.hush(); draw(); },
  });

  addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
    if (modalOpen()) { // Esc closes the panel and does nothing else
      if (ev.key === 'Escape') { ev.preventDefault(); closeModal(); }
      return;
    }
    if (ev.key === 'Escape' && autoMenuOpen()) return closeAutoMenu();
    const k = ev.key;
    if (k === ' ' || k === 'Enter') {
      // A focused button or link takes Space and Enter as its own click.
      if (ev.target instanceof Element && ev.target.closest('button, a, input, select, textarea, [tabindex]')) return;
      ev.preventDefault();
      sfx.unlock();
      if (idle()) void spin();
    } else if (k === 's' || k === 'S' || k === 'Escape') skip();
    else if (k === '1' || k === '2' || k === '4') setSpeed(Number(k));
  });

  new ResizeObserver(() => {
    scene.resize();
    scene.render(...frame);
    placeLine(scene.layout());
  }).observe(canvas);

  async function load() {
    st.busy = true;
    st.loadFailed = false;
    draw();
    let me;
    try {
      me = await backend.me();
    } catch {
      st.busy = false;
      st.loadFailed = true; // Spin tries again
      line(errorLine(S.loadFailed));
      draw();
      return;
    }
    st.busy = false;
    st.rules = me.rules;
    st.balance = me.balance;
    st.shown = me.balance;
    st.bet = validBet(steps(), st.bet);
    scene.resize();
    if (me.unseen) return begin('replay', me.unseen, me.balance);
    show(initialState());
    line(null);
    if (me.last) {
      // The idle board with the last result line (and the last round's end, if its events are still held).
      const result = resultLine(me.last, me.last.bet);
      st.win = isWin(result) ? coins(me.last.payout) : coins(0);
      line(result);
      try {
        const { spin: last } = await backend.getSpin(me.last.id);
        if (Array.isArray(last.events) && last.events.length && !st.round && !playing()) show(stateAt(last.events, last.events.length - 1));
      } catch { /* the board stays empty */ }
    }
    draw();
  }

  draw();
  void load();
  return hook;
}
