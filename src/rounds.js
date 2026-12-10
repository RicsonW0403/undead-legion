// The game's rounds without the DOM: the state behind the page, Spin, the round on screen and its end, Auto, the bet,
// the speed, the top-up and the load. main.js draws the view and wires the controls; this module decides. It runs on
// either backend (local or server, the same interface), and its parts are injected so it can be tested in Node:
//
//   backend   the backend (src/local-backend.js or src/server-backend.js)
//   player    { play(events, speed), skip(), setSpeed(s), playing }   (src/player.js; its onDone calls onDone below)
//   view      { draw(), line(main, note), show(state, beat, t), blurSpin(), jingle(), hush(), resize() }
//   store     { get(k), set(k, v) }   the saved bet and speed
//   hub       { balanceChanged() }   server mode in the hub's iframe (src/hub.js); null in local mode
//
// One spin: Spin → backend.spin({ key, bet }) → the balance shows shownBalance(balance, spin, false) (the bet taken
// off, the win held back) and WIN the placeholder while the events play → on the end (or Skip) the real balance,
// WIN and the result line, the jingle on a win, then seen(id). A spin the backend has not marked seen (a reload
// mid-round) is replayed on load and marked seen after. History replays a recent round watch-only: no money.
//
// Server mode (design reading (j)): the server debits, plays and credits at spin time, so its reply's balance already
// includes the win. The page holds it back until the round has played, and tells the hub (hub:balance) once per
// round, when it has played or was skipped (and after an unseen round's replay), never at the spin reply. A spin the
// wallet hasn't decided yet (debiting, events null) shows "Waiting for the wallet…" and is polled until it has its
// events (then plays) or is void (refused for balance: "Not enough coins for this bet.", nothing to tell the hub).
// A `paying` spin (played, its win still being credited) has a reply balance after the bet only: the win is added.
// A spin request that never got an answer keeps its key, so the next press sends it again and the server returns the
// spin it may have made. bad_spin (the bets changed) refetches me. no_session ends the game (onNoSession).
//
// Auto: each run has a token (st.auto.run) and each round remembers the run that started it (autoRun), so only that
// run's own rounds drive it: a slow seen() from an older run, or from a manual round, never moves a newer run.
import { coins, mult } from './format.js';
import { autoNext, canSpin, nearestBet, stepBet, validBet } from './game.js';
import { initialState, resultLine, shownBalance, SPEEDS, stateAt } from './playback.js';
import { onWallet, waitForSpin } from './server-backend.js';
import { S } from './strings.js';

export const SPEED_KEY = 'undead-legion-speed-v1';
export const BET_KEY = 'undead-legion-bet-v1';
const isWin = (line) => line.kind === 'win' || line.kind === 'big';
const errorLine = (text) => ({ text, kind: 'bad' });

/**
 * The balance once the spin has settled, from a reply's `balance`. A settled spin's already includes the win; a
 * `paying` one's is after the bet only (the server is still crediting the win), so the win is added. With no balance
 * known (null), the one before the spin less the bet plus the win, or null.
 */
export function settledBalance(balance, spin, before) {
  if (balance == null) return before == null ? null : before - spin.bet + spin.payout;
  return spin.status === 'paying' ? balance + spin.payout : balance;
}

/**
 * `local`: demo coins and the top-up. `pauseAt` (local test hook ?beat=N): each round pauses on beat N.
 * `speed`: a forced playback speed (local test hook ?speed=), else the saved one. `hidden()`: the tab is hidden;
 * `whenVisible()` resolves once it is shown (the wallet is not polled from a hidden tab). `sleep(ms)`: the wait
 * between polls. `onNoSession()`: the game session ended (server mode).
 */
export function createRounds({
  backend, player, view, store, newKey, hub = null, local = false, pauseAt = null, speed = null, hidden = () => false,
  whenVisible = async () => {}, sleep, onNoSession = () => {},
}) {
  const savedSpeed = Number(store.get(SPEED_KEY));
  const st = {
    rules: null,
    loadFailed: false,
    balance: null, // the backend's balance
    shown: null, // the balance on screen (the payout held back while a round plays)
    win: S.placeholder,
    bet: Number(store.get(BET_KEY)) || 100,
    speed: speed ?? (SPEEDS.includes(savedSpeed) ? savedSpeed : 1),
    busy: false, // a spin or load request in flight
    topUpBusy: false,
    round: null, // { kind: 'spin' | 'replay' | 'watch', spin, balance, autoRun }: the round on screen until it ends
    paused: false, // ?beat=N holds the round on one beat
    auto: null, // { left, run } while Auto runs; run: the run's token
    autoWait: null, // the finished round's context while Auto waits for the tab to be shown
    line: null, // the line's main part, kept when a note is added
    note: null, // the note under it (why Auto stopped), kept until the next spin starts
    rulesChanged: false, // the stand-in admin saved new rules; taken up between rounds (syncRules)
    retry: null, // { key, bet }: a spin request that never got an answer; the next press with that bet sends it again
    ended: false, // the game session ended (server mode): nothing more is drawn or sent
  };
  let runs = 0; // Auto runs started (the next run's token)
  /** What the last round did, for the local test hook. */
  const trace = { spin: null, events: [], done: false, endState: null, paused: null, seen: null, seenCount: 0 };

  const playing = () => player.playing || st.paused;
  const steps = () => st.rules?.betSteps ?? [st.bet];
  const idle = () => !playing() && !st.busy && !st.auto;
  /** A spin may start now (from Spin, Auto or a key): nothing playing or pending, and the balance shown covers the bet. */
  const spinAllowed = () => !st.ended && canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy });
  const draw = () => { if (!st.ended) view.draw(); };
  /** Sets the line over the scene ({ text, kind } or null) and an optional note under it. */
  function line(main, note = null) {
    if (st.ended) return;
    st.line = main;
    st.note = note;
    view.line(main, note);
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

  /** The game session ended (server mode): Auto stops and the page asks to open the game from the games site. */
  function endSession() {
    if (st.ended) return;
    st.ended = true;
    st.auto = null;
    st.autoWait = null;
    st.busy = false;
    onNoSession();
  }

  /**
   * Starts a round on screen: a new spin, the unseen one replayed, or a history round watched (no money). `balance`:
   * the balance once the spin has settled (null if unknown). `run`: the Auto run that started it, else null.
   */
  function begin(kind, spin, balance, run = null) {
    // Only the run that started this round may be driven by its end (not a manual round, nor an older run, whose
    // seen() comes back late).
    st.round = { kind, spin, balance, autoRun: kind === 'spin' ? run : null };
    view.blurSpin();
    const events = Array.isArray(spin.events) ? spin.events : [];
    Object.assign(trace, { spin, events, done: false, endState: null, paused: null });
    if (kind !== 'watch') {
      st.shown = balance == null ? null : shownBalance(balance, spin, false);
      st.win = S.placeholder;
    }
    line(kind === 'replay' ? { text: S.replaying, kind: 'info' } : kind === 'watch' ? { text: S.watching, kind: 'info' } : null);
    if (events.length === 0) {
      // A refunded spin: nothing to animate; the board keeps its last frame.
      draw();
      void onDone(null);
      return;
    }
    if (pauseAt != null) {
      const n = Math.min(pauseAt, events.length - 1);
      st.paused = true;
      trace.paused = n;
      view.show(stateAt(events, n - 1), events[n], 0.5);
      draw();
      return;
    }
    player.play(events, st.speed);
    draw();
  }

  /** The round on screen has played (or was skipped): the real balance, WIN, the line and the jingle, then seen. */
  async function onDone(end) {
    const r = st.round;
    if (!r || st.ended) return;
    trace.done = true;
    trace.endState = end;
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
    if (isWin(result)) view.jingle();
    draw();
    // Once per round, now that it has played: the hub refetches its balance (the debit and the credit, or the refund).
    hub?.balanceChanged();
    let error = false;
    try {
      await backend.seen(spin.id);
    } catch (e) {
      if (e?.code === 'no_session') return endSession();
      error = true;
      // only while this round is still the one on screen: a later round's line is not overwritten
      if (st.round === r) line(errorLine(S.seenFailed), st.note);
    }
    trace.seen = spin.id;
    trace.seenCount++;
    if (st.round === r) st.round = null;
    if (r.autoRun != null && r.autoRun === st.auto?.run) continueAuto({ spin, error, run: r.autoRun });
    else void syncRules();
    draw();
  }

  /** A spin that couldn't start: its line, and Auto stops (with `reason`). */
  function failSpin(text, reason = 'error') {
    if (st.auto) stopAuto(reason, errorLine(text));
    else line(errorLine(text));
    draw();
  }

  /**
   * A spin reply: played at once, waited for while the wallet decides (debiting: polled until it has its events), or
   * refused for balance (void). Resolves true when a round started.
   */
  async function arrive(kind, reply, run) {
    const before = st.balance;
    let r = reply;
    if (onWallet(r.spin)) {
      st.busy = true;
      line({ text: S.waitingWallet, kind: 'info' });
      draw();
      try {
        r = await waitForSpin(backend, r.spin, { sleep, visible: whenVisible, alive: () => !st.ended });
      } catch (e) {
        st.busy = false;
        if (e?.code === 'no_session') return endSession(), false;
        failSpin(S.spinFailed);
        return false;
      }
      if (!r) return false; // the session ended meanwhile
    }
    st.busy = false;
    if (r.spin.status === 'void') {
      if (r.balance != null) {
        st.balance = r.balance;
        st.shown = r.balance;
      }
      failSpin(S.notEnough, 'balance');
      return false;
    }
    begin(kind, r.spin, settledBalance(r.balance, r.spin, before), run);
    return true;
  }

  /** bad_spin: the bets offered changed under the page. Fetch them again and ask for a new pick. */
  async function betsChanged() {
    st.busy = true;
    draw();
    try {
      const me = await backend.me();
      st.rules = me.rules;
      st.bet = nearestBet(steps(), st.bet);
      store.set(BET_KEY, String(st.bet));
      if (me.balance != null && !playing()) {
        st.balance = me.balance;
        st.shown = me.balance;
      }
    } catch (e) {
      if (e?.code === 'no_session') return endSession();
    }
    st.busy = false;
    failSpin(S.betsChanged);
  }

  async function spin() {
    if (st.ended) return false;
    if (st.loadFailed) return void load();
    if (!spinAllowed()) return false;
    const run = st.auto?.run ?? null;
    st.busy = true;
    line(null);
    draw();
    if (st.rulesChanged) { // saved mid-round (Auto goes straight on): the bet may need to snap before it is sent
      st.busy = false;
      await syncRules();
      if (!spinAllowed()) {
        if (st.auto) stopAuto('balance'); // the snapped bet is more than the balance
        draw();
        return false;
      }
      st.busy = true;
    }
    const bet = st.bet;
    const key = st.retry?.bet === bet ? st.retry.key : newKey();
    st.retry = null;
    let r;
    try {
      r = await backend.spin({ key, bet });
    } catch (e) {
      st.busy = false;
      if (e?.code === 'no_session') return endSession(), false;
      // never answered (or the server failed): the server may have made the spin, so the next press asks for it again
      if (e?.code === 'network' || e?.status >= 500) st.retry = { key, bet };
      if (e?.code === 'bad_spin') return betsChanged(), false;
      failSpin(e?.code === 'insufficient_balance' ? S.notEnough : S.spinFailed);
      return false;
    }
    if (st.ended) return false;
    return arrive('spin', r, run);
  }

  /** After an Auto round has played and been marked seen: the next spin, a wait while hidden, or a stop with its reason. */
  function continueAuto(ctx) {
    if (!st.auto || st.auto.run !== ctx.run) return; // that run was stopped (and maybe another started)
    const r = autoNext(st.auto, { spin: ctx.spin, balanceShown: st.shown, bet: st.bet, error: ctx.error, hidden: hidden() });
    if (r.stop === 'hidden') {
      st.autoWait = ctx;
      return;
    }
    if (r.stop) return stopAuto(r.stop);
    st.auto = r.auto;
    draw();
    void spin();
  }
  function startAuto(n) {
    if (st.auto || !spinAllowed()) return;
    st.auto = { left: n, run: ++runs };
    void spin();
  }
  function stopAuto(reason, main = st.line) {
    st.auto = null;
    st.autoWait = null;
    line(main, S.stopped[reason]);
    draw();
  }
  /** The tab was shown again: Auto goes on if it was waiting. */
  function visible() {
    if (hidden() || !st.autoWait) return;
    const ctx = st.autoWait;
    st.autoWait = null;
    continueAuto(ctx);
  }

  function skip() {
    if (!player.playing) return;
    view.hush(); // the beat's sounds are scheduled ahead (the reels, the rumble): cut them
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
  /** A history round, watched: no money, no seen. */
  function watch(sp) {
    if (!idle()) return false;
    begin('watch', sp, null);
    return true;
  }

  async function load() {
    if (st.ended) return;
    st.busy = true;
    st.loadFailed = false;
    draw();
    let me;
    try {
      me = await backend.me();
    } catch (e) {
      st.busy = false;
      if (e?.code === 'no_session') return endSession();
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
    view.resize();
    if (me.unseen) return begin('replay', me.unseen, settledBalance(me.balance, me.unseen, null));
    view.show(initialState());
    line(null);
    // The newest spin still waiting on the wallet (a reload while it was debiting): wait for it, then replay it.
    if (me.last && onWallet(me.last)) return void (await arrive('replay', { spin: me.last, balance: me.balance }, null));
    if (me.last && me.last.status !== 'void') {
      // The idle board with the last result line (and the last round's end, if its events are still held).
      const result = resultLine(me.last, me.last.bet);
      st.win = isWin(result) ? coins(me.last.payout) : coins(0);
      line(result);
      try {
        const { spin: last } = await backend.getSpin(me.last.id);
        if (Array.isArray(last.events) && last.events.length && !st.round && !playing()) view.show(stateAt(last.events, last.events.length - 1));
      } catch { /* the board stays empty */ }
    }
    draw();
  }

  return {
    st, trace, playing, idle, steps, line, spinAllowed, endSession,
    spin, startAuto, stopAuto, visible, skip, setSpeed, stepTo, topUp, watch, load, onDone,
    /** Rules saved in another tab: taken up between rounds. */
    rulesChanged() {
      st.rulesChanged = true;
      void syncRules();
    },
  };
}
