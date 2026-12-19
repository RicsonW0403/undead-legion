// Entry point: decides the mode first, then runs the game on that mode's backend.
//
// Mode: ?mode=local forces local mode; otherwise server mode when the game's server says so (GET /api/status →
// platform: true), else local mode (demo coins, every round drawn in this browser; design reading (i)). A page in the
// hub's iframe, or opened with ?launch=, is meant for server mode: there /api/status is tried 3 times, and a failure
// (or a server not in platform mode) blocks the page with "Something went wrong…", never local mode (no demo coins
// inside the hub). As scratch-card does (its commit 17bd800).
//
// Server mode: ?launch= (the games site's one-time token) becomes a game session kept in undead-legion-session-v1 and
// is taken out of the address bar; if it can't be redeemed, the stored session is removed too. With no session (or
// when it ends) the page says "Open Undead Legion from the games site", with a link to the games site only when not
// framed (in the iframe the hub's own bar is the way back). ⌂ asks the hub to close the game when framed (hub:close),
// else it is a plain link to the games site. hub:balance is sent once per round, after it has played and its seen()
// has settled (src/rounds.js).
// No test hooks and no top-up in server mode.
//
// In local mode only, these test hooks work:
//   ?scene=forest|hell  a fixed sample scene, for screenshots of the static art; no backend is touched;
//   ?force=<label:value,...>  forces the local backend's draws (src/local-backend.js forcedDraw), for the round and,
//                       with the 'reel' label, its reel layout; the queues carry over from one spin to the next;
//   ?speed=1|2|4        the playback speed (else the saved one);
//   ?beat=N             each round that starts pauses on beat N (of the player's beats, playbackBeats) at t = 0.5 instead of playing (for screenshots);
//   window.__legion     the game's state and controls for tools/legion-test.mjs and tools/perf-check.mjs (with
//                       advanceBattle(ms): the Boss fight's clock jumps ahead, for the 10 s choice; draw(state, beat, t):
//                       any scene state drawn as a frame, for the art shots).
// Local mode also offers testers a trigger in the Auto menu: the next spin opens on Feature Spin tier 1, 2 or 3, or
// its soldier's first kill drops a Feature Spin chest (game.js featureForce). It costs the bet like any spin.
// Nothing spends coins on load: a round starts only from Spin or Auto (or replays the unseen one).
//
// One spin: Spin (or Space/Enter, or a tap on the cabinet's lever) → backend.spin({ key, bet }) → the balance shows shownBalance(balance, spin, false)
// (the bet taken off, the win held back), WIN the placeholder and Spin "■ STOP" while the events play → on the end (or
// Skip: STOP, or the keys S and Esc) the real balance, WIN rolling up to the win and the result line, the jingle on a
// win, then seen(id). A spin the backend has not marked seen (a reload mid-round) is replayed on load with the banner
// "Replaying your last round" and marked seen after.
// History replays a recent round watch-only: no balance change, no seen, no money.
//
// Auto / Manual Battle (src/battle.js): the player holds before each `boss` beat while the dialog over the lane is
// open (10 s, then Auto Battle; either choice lets the Lord appear), and in Manual Battle before each bossHit until a
// Strike (Spin reads "Strike ⚔" with its seconds; Auto and Buy are off; Space, Enter and a tap on the canvas strike
// too; 8 s, then it goes on). The holds are real time whatever the speed, and count only while the page is visible.
// They pace the round; they never change it.
// The cabinet's lever (src/scene.js) follows Spin's rules (game.js spinControls): it starts a spin exactly when Spin
// would, through the same handler (the spin lock included), and never strikes: a tap on it while a Strike is pending
// does nothing. Its knob is green while it can be pulled; each round's reels beat swings it.
import { createBattle } from './battle.js';
import { coins } from './format.js';
import { openHistory } from './history.js';
import { createHubLink } from './hub.js';
import { featureForce, soldierRange, spinControls } from './game.js';
import { createLocalBackend, forcedDraw, localRules, RULES_KEY } from './local-backend.js';
import { openPaytable } from './paytable.js';
import { beatMs, beatSpeed, initialState, playbackBeats, SPEEDS, stateAt, tapMarks, tapsBattle } from './playback.js';
import { createPlayer } from './player.js';
import { createRounds, errorLine } from './rounds.js';
import { cryptoInt } from './random.js';
import { createScene, leverHit } from './scene.js';
import { createServerBackend, sessionToken } from './server-backend.js';
import * as sfx from './sfx.js';
import { loadArt, withTimeout } from './sprites.js';
import { beatCues, cuesFrom, lateCues } from './cues.js';
import { createOverlay } from './overlay.js';
import { S } from './strings.js';
import { autoMenuOpen, blockPage, closeAutoMenu, closeModal, createUI, lineText, modalOpen, openBuy, placeBattle, placeLine, render, ROLE_GUARD_MS, showLine, sweepLine, toggleAutoMenu } from './ui.js';

/** After a round in which Manual Battle was used, Spin ignores clicks and Space/Enter this long (ms). */
const SPIN_LOCK_MS = 600;
const LINE_ROOM = 40; // CSS px kept free between the reels and the lane in portrait, for the line (two rows)
const q = new URLSearchParams(location.search);
const newKey = () => crypto.randomUUID().replaceAll('-', '');
/** Places what floats over the scene, from its layout: the line and the Auto / Manual Battle dialog. */
const placeOver = (layout) => { placeLine(layout); placeBattle(layout); };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage full or blocked: not saved */ } },
};

// A level-2 Heavy Armour against a tier-3 monster, with the reels showing six Heavy Armour symbols (?scene=).
const REELS = [1, 4, 1, 1, 0, 1, 5, 1, 1];
const SAMPLES = {
  forest: {
    world: 'normal', reels: REELS, queue: [], kills: 4, stage: 2, total: 30_700, featureTier: 0, banner: null,
    soldier: { id: 1, type: 1, level: 2, hp: 200, atk: 220, hpMult: 100, atkMult: 100 },
    monster: { tier: 3, hp: 80, maxHp: 300, pay: 17_200, protected: false },
  },
  // Feature Spin tier 3: three soldiers with their multipliers, one fighting and two queued, against a tier-3 monster.
  hell: {
    world: 'feature', reels: REELS, kills: 2, stage: 1, total: 125_000, featureTier: 3, banner: null,
    soldier: { id: 2, type: 1, level: 2, hp: 800, atk: 440, hpMult: 400, atkMult: 200 },
    queue: [
      { id: 3, type: 0, level: 1, hp: 200, atk: 300, hpMult: 200, atkMult: 600 },
      { id: 4, type: 2, level: 1, hp: 600, atk: 320, hpMult: 200, atkMult: 200 },
    ],
    monster: { tier: 3, hp: 78, maxHp: 518, pay: 29_700, protected: false },
  },
};

/** Resolves at once while the tab is shown, else once it is shown again. */
const whenVisible = () => new Promise((resolve) => {
  if (!document.hidden) return resolve();
  const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); resolve(); } };
  document.addEventListener('visibilitychange', on);
});

/** GET /api/status: its JSON (a 503 with the database down still says platform: true), or null if none came. */
async function loadStatus(tries) {
  for (let i = 0; ; i++) {
    try {
      return await (await fetch('/api/status')).json();
    } catch {
      if (i + 1 >= tries) return null;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}

/** Local mode, with its test hooks (?scene, ?force, ?beat, ?speed, window.__legion): never in server mode. */
function startLocal() {
  if (q.has('scene')) return showcase(SAMPLES[q.get('scene')] ?? SAMPLES.forest);
  const force = q.get('force');
  const draw = forcedDraw(force, (n) => cryptoInt(n));
  const backend = createLocalBackend({ draw, reelDraw: forcedDraw(force, (n) => cryptoInt(n)) });
  // A test trigger forces only the next spin: whatever it queued and that spin left unused is dropped after it.
  const FORCED = ['opening', 'featureChest'];
  let armed = false;
  const spin = backend.spin;
  backend.spin = async (input) => {
    try { return await spin(input); } finally { if (armed) { armed = false; draw.clear(FORCED); } }
  };
  const forceNext = (spec) => { draw.clear(FORCED); draw.queue(spec); armed = true; };
  const beat = /^\d+$/.test(q.get('beat') ?? '') ? Number(q.get('beat')) : null;
  const speed = Number(q.get('speed'));
  window.__legion = startGame(backend, { local: true, forceNext, test: { pauseAt: beat, speed: SPEEDS.includes(speed) ? speed : null } });
}

const kingdom = new Image();
kingdom.src = new URL('./art/kingdom.webp', import.meta.url).href;
const hellfire = new Image();
hellfire.src = new URL('./art/hellfire.webp', import.meta.url).href;

/** The pixel face (style.css's @font-face Jersey), asked for by name: nothing in the page's first words may use it yet. */
const FACE = '16px Jersey';
const loadFace = () => document.fonts.load(FACE).catch(() => null);

/**
 * Draws the scene again when a background, or the pixel face, arrives after boot stopped waiting for it (the scene then
 * paints it in; an idle canvas is not drawn again by itself, so its words would stay in the fallback face).
 */
const whenLate = (draw) => {
  for (const art of [kingdom, hellfire]) if (!art.naturalWidth) art.addEventListener('load', draw, { once: true });
  if (!document.fonts.check(FACE)) void loadFace().then(draw);
};

/** The games site, once /api/status has named it (server mode): the block screens tell it they are up, too. */
let link = null;

async function boot() {
  // The pictures, both backgrounds and the pixel face, each waited for at most 8 s (loadArt's own timeout,
  // withTimeout's): a stalled one never keeps the game from starting. The motion sheets load after (loadArt).
  await Promise.all([loadArt(), withTimeout(kingdom.decode().catch(() => null)), withTimeout(hellfire.decode().catch(() => null)), withTimeout(loadFace())]);
  const launch = q.get('launch');
  const forceLocal = q.get('mode') === 'local';
  // meant for server mode: in an iframe (the hub's) or opened with a launch token
  const forServer = window.parent !== window || !!launch;
  const status = forceLocal ? null : await loadStatus(forServer ? 3 : 1);
  if (!status?.platform) {
    // never demo coins inside the hub or for a launch
    if (forServer && !forceLocal) return blockPage(S.cantLoad, S.toHub, null);
    return startLocal();
  }

  // Server mode: a ?launch= token from the games site becomes this page's game session.
  const hubUrl = status.hub;
  link = createHubLink({ hubUrl });
  link.loading();
  const { framed } = link;
  // in the hub's iframe there is no link to the hub (the hub's own bar has the way back)
  const noSession = () => { blockPage(S.openFromHub, S.toHub, framed ? null : hubUrl); link.ready(); };
  if (launch) {
    q.delete('launch');
    history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
  }
  // a launch that can't be redeemed (used, expired, or the server unreachable after retries) removes the stored
  // session too: on a shared browser it may be another hub account's
  const token = await sessionToken(launch);
  if (!token) return noSession();
  startGame(createServerBackend({ token }), { hubUrl, onNoSession: noSession });
}

boot().catch((e) => {
  console.error(e);
  blockPage(S.cantLoad, S.toHub, null);
  link?.ready();
});

/** The static sample scene (local mode, ?scene=). */
function showcase(state) {
  createUI(new Proxy({}, { get: () => () => {} }));
  const scene = createScene(document.getElementById('scene'), { kingdom, hellfire });
  render({ balance: 100_000_000, local: true, bet: 100, win: coins(Math.trunc(state.total / 100)), speedText: S.speeds[0] });
  scene.resize();
  scene.setLever(true);
  scene.render(state);
  whenLate(() => scene.render(state));
  new ResizeObserver(() => { scene.resize(); scene.render(state); }).observe(document.getElementById('scene'));
}

/**
 * The game on a backend. `local`: demo coins and the top-up. `test` (local mode only): { pauseAt, speed }; with it
 * the test hook is built and returned (else null). `forceNext(spec)` (local mode only) queues forced draws for the
 * next spin: with it the Auto menu offers the Feature Spin test triggers. Server mode: `hubUrl` (the games site,
 * from /api/status) and `onNoSession()` (the session ended).
 */
function startGame(backend, { local = false, forceNext = null, test = null, hubUrl = null, onNoSession = () => {} } = {}) {
  // Local mode passes no hub URL, so it never posts to a parent.
  const hub = createHubLink({ hubUrl: local ? undefined : hubUrl });
  const canvas = document.getElementById('scene');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', S.sceneLabel);
  const scene = createScene(canvas, { lineRoom: LINE_ROOM, kingdom, hellfire });
  // The full-screen overlay (src/overlay.js: the big win), over everything but the dialogs (#modal), drawn with every
  // scene frame. It shows, and takes taps, only while one of its screens does: a tap on it jumps the beat to its next
  // tap mark (player.jump) and never reaches what is under it.
  const overlayEl = document.getElementById('overlay');
  const overlay = createOverlay(overlayEl);
  let frame = [initialState(), null, 0, 1]; // the last frame drawn (and its beat's speed), so a resize (or a late background) draws it again
  whenLate(() => scene.render(...frame));
  let frames = 0; // frames the player drew (for the test hook)
  /** The overlay for the frame on screen: only while a round plays, or is held on ?beat (else none). */
  function drawOverlay(live) {
    const [state, beat, t, speed] = frame;
    overlay.render(state, live ? beat : null, t, speed);
    if (overlayEl.hidden !== overlay.active) return;
    overlayEl.hidden = !overlay.active;
    if (overlay.active) { overlay.resize(); overlay.render(state, beat, t, speed); } // sized now that it shows
  }
  // `speed`: the beat's (beatSpeed): the player passes it; any other caller (the ?beat pause, the test hooks) gets the
  // beat's own speed at the button's setting.
  const show = (state, beat = null, t = 0, speed = beatSpeed(beat, st.speed), live = player.playing || st.paused) => {
    frame = [state, beat, t, speed];
    scene.render(state, beat, t, speed);
    sweepLine(scene.sweeping && scene.layout().landscape); // a stage or boss banner plays where the line lies
    drawOverlay(live);
  };
  const sounds = test ? [] : null; // the sounds played, for the test hook only

  // The Boss fight's pacing. Its clock is real time (never the playback speed); `skew` moves it ahead (test hook only).
  let skew = 0;
  const battle = createBattle({ now: () => performance.now() + skew, hidden: () => document.hidden, paused: modalOpen });
  let bossTier = 1;
  let battleDrawn = ''; // the battle's phase and seconds last drawn, so a held frame redraws the controls only on a change
  function drawBattle() {
    const { phase, mode, leftMs } = battle.view;
    const key = `${phase} ${mode} ${Math.ceil(leftMs / 1000)}`;
    if (key !== battleDrawn) draw();
  }

  let spinLockedUntil = 0; // a Spin click or Space/Enter before this (performance.now()) is ignored
  // A tap that made the overlay let go, or ended the round, guards what is now under the finger: for ROLE_GUARD_MS from it
  // (and from its release) no press starts a spin (SPIN, the lever, Space/Enter) and STOP does nothing, so the next of
  // several quick taps costs no bet and skips no Feature Spin. The keys S and Esc, which skip on purpose, are not guarded.
  let tapGuardUntil = 0;
  const guardTap = () => { tapGuardUntil = performance.now() + ROLE_GUARD_MS; };
  const tapGuarded = () => performance.now() < tapGuardUntil;
  const spinLocked = () => performance.now() < spinLockedUntil || tapGuarded();

  const player = createPlayer({
    scene: { render(...args) { frames++; show(...args); } },
    onEvent: beatSound,
    onDone: (end) => {
      // A player who struck at the fight's rhythm may tap or press Space once more as the round ends: no paid Spin then.
      if (battle.usedManual) spinLockedUntil = performance.now() + SPIN_LOCK_MS;
      void game.onDone(end);
    },
    holdBefore(i, ev) {
      if (ev.e === 'boss') bossTier = ev.tier;
      const hold = battle.holdBefore(ev);
      if (hold) drawBattle();
      return hold;
    },
    whileHeld() {
      const go = battle.tick();
      drawBattle();
      return go;
    },
  });

  const game = createRounds({
    backend, player, store, newKey, hub, onNoSession, battle,
    pauseAt: test?.pauseAt ?? null,
    speed: test?.speed ?? null,
    hidden: () => document.hidden,
    whenVisible,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    view: {
      draw,
      line(main, note) { showLine(main, note); placeLine(scene.layout()); },
      show,
      reels: () => frame[0]?.reels ?? null,
      // A clicked Spin keeps focus as it goes disabled; let the keys (S, Esc, 1/2/4) reach the page.
      blurSpin() { if (document.activeElement?.id === 'spin-btn') document.activeElement.blur(); },
      jingle() { sfx.jingle(); sounds?.push('jingle'); },
      hush: () => sfx.hush(),
      resize: () => scene.resize(),
    },
  });
  const { st, spinAllowed } = game;

  /**
   * Spin, Auto and the lever: which can be pressed now. While a Strike is pending the Spin button (Strike) is enabled;
   * Auto, Buy and the lever stay off.
   */
  const controls = () => spinControls({ auto: st.auto, loadFailed: st.loadFailed, busy: st.busy, allowed: spinAllowed(), strike: battle.view.phase === 'strike' });

  function draw() {
    // /api/me has answered (or failed): the machine stands, or a round left unseen starts to replay
    if (st.rules || st.loadFailed) hub.ready();
    const all = game.steps();
    const bv = battle.view;
    battleDrawn = `${bv.phase} ${bv.mode} ${Math.ceil(bv.leftMs / 1000)}`;
    const can = controls();
    const spinOk = can.ready;
    // off while a round plays or settles, and while an unanswered spin waits to be sent again with its bet
    const betOk = game.canChangeBet();
    render({
      balance: st.shown, local, bet: st.bet, win: st.win,
      canSpin: can.spin,
      canAuto: can.auto,
      betDown: betOk && st.bet > all[0],
      betUp: betOk && st.bet < all[all.length - 1],
      auto: st.auto,
      playing: player.playing,
      speedText: S.speeds[SPEEDS.indexOf(st.speed)] ?? S.speeds[0],
      showTopUp: local && !!backend.topUp && !!st.rules && st.shown != null && st.shown < Math.min(...all) && game.idle(),
      topUpBusy: st.topUpBusy,
      // Buy Feature (beside Spin, with the cheapest tier's cost): while the rules offer it; pressable when a spin could start and no round plays or is watched
      buy: { shown: st.rules?.buyFeature?.enabled === true, enabled: spinOk && !st.retry && game.idle() && st.round?.kind !== 'watch',
        from: st.rules?.buyFeature?.price?.length ? st.bet * Math.min(...st.rules.buyFeature.price) : null },
      muted: sfx.isMuted(),
      // ⌂: server mode only; in the hub's iframe it asks the hub to close the game, else it links to the games site
      home: !local && !!hubUrl,
      homeHref: hub.framed ? null : hubUrl,
      battle: bv, bossTier, bossRules: st.rules?.boss,
    });
    placeBattle(scene.layout());
    // The lever looks ready exactly when a pull would spin; nothing else redraws an idle scene.
    if (scene.setLever(can.lever) && !player.playing) scene.render(...frame);
  }

  if (local) {
    addEventListener('storage', (ev) => {
      if (ev.key !== RULES_KEY && ev.key !== null) return; // null: storage cleared
      game.rulesChanged();
    });
  }

  /**
   * The sounds of beat i as it comes on screen: src/cues.js says which play at which ms, from player.state, the state
   * before it. None for the beats a late frame passed over (only the last one started sounds).
   */
  function beatSound(i, ev, late, over = 0) {
    if (late || !ev) return;
    // A frame that came `over` ms after the beat's start is that much into it: its cues shift earlier by as much (an
    // overlay beat's passed ones are dropped: lateCues).
    const speed = beatSpeed(ev, player.speed); // the speed the beat plays at (the player fixed it as it started)
    const cues = lateCues(ev, beatCues(ev, player.state, { i, speed }), over, speed);
    if (!cues.length) return;
    sounds?.push(ev.e);
    for (const c of cues) sfx[c.sfx](...c.args);
  }

  /**
   * A tap on the overlay (or, during a power-up after its wheel, on the battle window: tapBattle): the beat jumps to its
   * next tap mark (player.jump). Its sounds are cut and, if it stays on the
   * beat, only those from the mark on play again; one that ends the beat starts the next one's (or the round's end).
   * One that makes the overlay let go, or ends the round, guards the next tap (guardTap). Returns whether it did.
   */
  function tapOverlay() {
    const [, ev, , speed] = frame;
    if (!player.playing || !tapMarks(ev, speed).length) return false;
    const i = player.beat;
    const shown = overlay.active;
    sfx.hush();
    const ms = player.jump();
    const letGo = (shown && !overlay.active) || !player.playing;
    if (letGo) guardTap();
    if (ms == null || !(ms > 0) || !player.playing || player.beat !== i) return letGo;
    for (const c of cuesFrom(beatCues(ev, player.state, { i, speed }), ms)) sfx[c.sfx](...c.args);
    return letGo;
  }
  // The overlay swallows its taps, tied to the gesture, not to a time: its pointerdown is taken here, and the click
  // that pointer's release makes (wherever it lands, even if the overlay hid in between, as when the tap ended the
  // round, however long the press) is dropped, so SPIN, Buy and Auto never get it. A cancelled pointer makes no click,
  // and any new press or key ends the wait: no later click, a pointer's or a key's on a button, is ever eaten.
  let tapPointer = null; // the pointer that went down on the overlay, until it is released or cancelled
  let tapLetGo = false; // its tap made the overlay let go (tapOverlay): its release, after a long press, guards again
  let swallowClick = false; // that pointer was released: the click it makes is the overlay's
  // A new gesture: the last one's click has come, or never will. A first finger, or the mouse, going down: the last pointer
  // is gone too, even if its release never arrived (the window lost the focus mid-press).
  document.addEventListener('pointerdown', (e) => { swallowClick = false; if (e.isPrimary) tapPointer = null; }, true);
  // (A key, not the click's `detail`, tells a key's click: a finger's has detail 0 too.)
  document.addEventListener('keydown', () => { swallowClick = false; }, true);
  overlayEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    tapPointer = e.pointerId;
    sfx.unlock();
    tapLetGo = tapOverlay();
  });
  document.addEventListener('pointerup', (e) => {
    if (e.pointerId !== tapPointer) return;
    tapPointer = null;
    swallowClick = true;
    if (tapLetGo) guardTap();
  }, true);
  document.addEventListener('pointercancel', (e) => { if (e.pointerId === tapPointer) tapPointer = null; }, true);
  document.addEventListener('click', (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('resize', () => { overlay.resize(); drawOverlay(player.playing || st.paused); });

  document.addEventListener('visibilitychange', () => {
    // The battle's clock ticks at each change, so a hidden stretch (no frames) is never counted.
    if (battle.tick()) player.release();
    drawBattle();
    game.visible();
  });
  const striking = () => battle.view.phase === 'strike';

  function history() {
    const current = st.round && st.round.kind !== 'watch' ? st.round.spin.id : null;
    openHistory(backend, {
      hideId: current,
      onReplay(sp) {
        if (!game.idle()) return;
        closeModal();
        game.watch(sp);
      },
      onError: (what) => game.line(errorLine(what === 'replay' ? S.replayFailed : S.historyFailed)),
    }).catch((e) => {
      closeModal();
      if (e?.code === 'no_session') return game.endSession();
      game.line(errorLine(S.historyFailed));
    });
  }

  /** Spin pressed (the button, or the lever): a Strike while one is pending, else a spin unless a lock holds (spinLocked). */
  function pressSpin() {
    if (striking()) return void game.strike();
    if (spinLocked()) return;
    sfx.click();
    void game.spin();
  }
  /** The cabinet's lever: Spin's rules and handler, only when Spin could start a spin (never a Strike). */
  const pullLever = () => { if (controls().lever) pressSpin(); };
  /**
   * A tap on the battle window during a soldier's power-up (Part 3 Task 8, tapsBattle): the overlay let go after the
   * wheel so STOP, Auto, Buy and speed work, and a tap on the battle itself jumps on as the overlay's would. Returns
   * whether it took the tap.
   */
  function tapBattle(e) {
    const [, ev, t, speed] = frame;
    const win = scene.layout()?.window;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (!player.playing || !win || x < win.x || x > win.x + win.w || y < win.y || y > win.y + win.h) return false;
    if (!tapsBattle(ev, t * beatMs(ev, speed))) return false;
    tapOverlay();
    return true;
  }
  /** A point (a pointer event) over the lever, from the scene's layout. */
  const onLever = (e) => {
    const r = canvas.getBoundingClientRect();
    return leverHit(scene.layout(), e.clientX - r.left, e.clientY - r.top);
  };
  canvas.addEventListener('pointermove', (e) => { canvas.style.cursor = onLever(e) && controls().lever ? 'pointer' : ''; });

  createUI({
    tap: () => sfx.unlock(),
    betDown: () => game.stepTo(-1),
    betUp: () => game.stepTo(1),
    spin: pressSpin,
    battle(mode) {
      sfx.click();
      game.chooseBattle(mode);
    },
    // A tap on the lever pulls it (and does nothing else, even while a Strike is pending); on the battle window during a
    // power-up it jumps on (tapBattle); anywhere else it strikes.
    sceneTap(e) {
      if (onLever(e)) return pullLever();
      if (tapBattle(e)) return;
      if (striking()) game.strike();
    },
    auto() {
      if (st.auto) return game.stopAuto('user');
      if (player.playing && battle.view.mode === 'manual') return game.skip(); // SKIP: Spin is Strike in a Manual fight
      if (!st.loadFailed && spinAllowed()) toggleAutoMenu();
    },
    autoPick(n) {
      if (st.auto || !spinAllowed()) return;
      sfx.click();
      game.startAuto(n);
    },
    // Local mode only: the next spin, at the current bet, opens on the chosen Feature Spin.
    featureTest: forceNext ? (kind) => {
      if (st.auto || st.loadFailed || !spinAllowed()) return;
      const spec = featureForce(localRules(), kind);
      if (!spec) return game.line(errorLine(S.featureTestOff));
      forceNext(spec);
      sfx.click();
      void game.spin();
    } : undefined,
    speed: () => game.setSpeed(SPEEDS[(SPEEDS.indexOf(st.speed) + 1) % SPEEDS.length]),
    skip: () => { if (!tapGuarded()) game.skip(); }, // the Spin button pressed while it reads STOP (a round playing)
    topUp: () => void game.topUp(),
    paytable: () => { if (st.rules) openPaytable(st.rules); },
    history,
    buy() {
      const r = st.rules;
      if (!r?.buyFeature?.enabled || !spinAllowed() || st.auto || st.retry) return;
      // the row passes the price it showed: if the rules change while the dialog is open, the buy says so instead
      openBuy({ prices: r.buyFeature.price, bet: st.bet, balance: st.shown, ranges: [1, 2, 3].map((t) => soldierRange(r, t)), quotas: r.boss.quota, prizes: r.boss.prize }, (t, price) => { sfx.click(); void game.buy(t, price); });
    },
    mute: () => { if (sfx.toggleMute()) sfx.hush(); draw(); },
    // ⌂ in the hub's iframe asks the hub to close the game; opened directly it is a plain link to the games site
    home: (e) => { if (hub.close()) e.preventDefault(); },
  });

  addEventListener('keydown', (ev) => {
    if (document.getElementById('game-drawer').open) return;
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
      if (striking()) game.strike();
      else if (game.idle() && !spinLocked()) void game.spin();
    } else if (k === 's' || k === 'S' || k === 'Escape') game.skip();
    else if (k === '1' || k === '2' || k === '4') game.setSpeed(Number(k));
  });

  new ResizeObserver(() => {
    scene.resize();
    scene.render(...frame);
    placeOver(scene.layout());
  }).observe(canvas);
  // The window's size can change without the scene's (the bars reflow): the line is placed again then too.
  addEventListener('resize', () => placeOver(scene.layout()));

  draw();
  void game.load();
  if (!test) return null;

  const { trace } = game;
  return {
    get backend() { return backend; },
    get spin() { return trace.spin; },
    get events() { return trace.events; },
    get done() { return trace.done; },
    get endState() { return trace.endState; },
    /** Whether the full-screen overlay shows (the big win). */
    get overlay() { return overlay.active; },
    get paused() { return trace.paused; },
    get seen() { return trace.seen; },
    get seenCount() { return trace.seenCount; },
    sounds,
    get frames() { return frames; },
    get frame() { return frame; },
    get playing() { return player.playing; },
    get held() { return player.held; },
    /** Spin is ignored for this long yet (ms), after a round in which Manual Battle was used. */
    get spinLockMs() { return Math.max(0, spinLockedUntil - performance.now()); },
    /** The Boss fight's pacing: { phase: 'none' | 'choosing' | 'strike', mode, leftMs }. */
    get battle() { return battle.view; },
    /** Moves the Boss fight's clock `ms` ahead (the next held frame counts it, if the page is shown). */
    advanceBattle(ms) { skew += ms; },
    get index() { return player.beat; },
    get state() { return player.state; },
    get speed() { return st.speed; },
    get auto() { return st.auto; },
    get balanceShown() { return st.shown; },
    get busy() { return st.busy; },
    get line() { return lineText(); },
    get layout() { return scene.layout(); },
    /** Whether the cabinet's lever can be pulled now (its knob green). */
    get lever() { return controls().lever; },
    skip: () => game.skip(),
    setSpeed: (s) => game.setSpeed(s),
    reload: () => game.load(),
    /** Draws beat n of the round on screen at progress t, as ?beat=n does (for screenshots). */
    show(n, t = 0.5) { const beats = playbackBeats(trace.events, st.rules); show(stateAt(beats, n - 1), beats[n], t, beatSpeed(beats[n], st.speed), true); },
    /** Draws any scene state (with its beat at progress t) on screen, as show does (for the art shots). */
    draw(state, beat = null, t = 0) { show(state, beat, t); },
  };
}
