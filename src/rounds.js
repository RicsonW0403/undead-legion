// The game's rounds without the DOM: the state behind the page, Spin, the round on screen and its end, Auto, the bet,
// the speed, the top-up and the load. main.js draws the view and wires the controls; this module decides. It runs on
// either backend (local or server, the same interface), and its parts are injected so it can be tested in Node:
//
//   backend   the backend (src/local-backend.js or src/server-backend.js)
//   player    { play(events, speed, board, rules), skip(), setSpeed(s), release(), playing }   (src/player.js; its onDone calls onDone below)
//   view      { draw(), line(main, note), show(state, beat, t), reels(), blurSpin(), jingle(), hush(), resize() }
//             reels(): the reels on screen (null if none), kept on the clean frame a refunded round shows and until a
//             new spin's columns start
//   store     { get(k), set(k, v) }   the saved bet and speed
//   hub       { balanceChanged() }   server mode in the hub's iframe (src/hub.js); null in local mode
//   battle    the Boss fight's pacing (src/battle.js createBattle), shared with the player's holdBefore/whileHeld
//
// Auto / Manual Battle: each round begins the battle (battle.begin(kind, Auto running)); its end and Skip end it, so
// nothing stays pending. chooseBattle(mode) and strike() release the held player when the battle says so. The
// battle only paces the round: the result was decided at Spin.
//
// One spin: Spin → backend.spin({ key, bet }) → the balance shows shownBalance(balance, spin, false) (the bet taken
// off, the win held back) and WIN the placeholder while the events play → on the end (or Skip) the real balance,
// WIN and the result line, the jingle on a win, then seen(id). The round stays busy until seen() has settled (or
// failed): no spin starts meanwhile, Auto's next spin included, and past WAIT_MS.seen the line says "Waiting for
// the wallet…" until it settles. A spin the backend has not marked seen (a reload mid-round) is replayed on load and
// marked seen after. History replays a recent round watch-only: no money, no seen. A refunded spin (no events) shows
// the clean board (the reels kept, no end banner) and its refund line, and is marked seen like any round.
//
// Server mode (design reading (j)): the server debits, plays and credits at spin time, so its reply's balance already
// includes the win. The page holds it back until the round has played, and tells the hub (hub:balance) exactly once
// per round, once its seen() has settled (success or failure, no_session included), never at the spin reply: so the
// hub never hears of a round while the next one plays. Refunded rounds and unseen replays too; watched ones never.
// A spin request not answered within WAIT_MS.spin shows "Waiting for the wallet…" until its reply. A spin the
// wallet hasn't decided yet (debiting, events null) shows that line too and is polled until it has its events (then
// plays) or is void (refused for balance: "Not enough coins for this bet.", nothing to tell the hub). A `paying` spin
// (played, its win still being credited) has a reply balance after the bet only: the win is added. A spin request
// that never got an answer keeps its key and its bet (st.retry): the bet buttons stay off until it is resolved, and
// the next press sends the same key and bet again, so the server returns the spin it may have made. A reply already
// marked seen (that resent spin was shown elsewhere, another tab) is not played again: the balance, its result line
// and one hub:balance, no seen(). bad_spin (the bets changed) refetches me. no_session ends the game (onNoSession).
//
// Buy Feature: buy(tier, shownPrice) is a spin that asks for a Feature Spin of that tier (backend.spin({ key, bet,
// buy, price })). Its cost is the bet times the tier's price (st.rules.buyFeature), taken off the shown balance like a
// bet, and its result line is judged against that cost (resultLine: below the cost is "Won back", never a big win).
// `price` is the × the bet the player was shown (the dialog's row passes it; else the live one): the backend refuses
// a buy whose price is not the live one (price_changed), so the debit is never a price the player didn't see. A buy
// is refused, with no request, unless the page is idle and Auto is off; then, in this order, with a line saying why:
// Buy Feature off in the rules (buyOff), the price the dialog showed is not the live one (priceChanged: nothing is
// bought, the player looks at the new price), the shown balance doesn't cover the cost (notEnough). Auto never buys.
// An unanswered buy keeps its tier and price in st.retry with its key and bet, so any press (Spin too) sends the same
// buy again, and the failure line says so (buyPending). A buy_off or price_changed reply (changed meanwhile) fetches
// the rules again, says so and plays nothing.
//
// Auto: each run has a token (st.auto.run) and each round remembers the run that started it (autoRun), so only that
// run's own rounds drive it: a slow seen() from an older run, or from a manual round, never moves a newer run.
import { coins, mult } from './format.js';
import { autoNext, canSpin, nearestBet, stepBet, validBet } from './game.js';
import { playbackBeats, initialState, resultLine, shownBalance, SPEEDS, stateAt } from './playback.js';
import { onWallet, waitForSpin } from './server-backend.js';
import { S } from './strings.js';

export const SPEED_KEY = 'undead-legion-speed-v1';
export const BET_KEY = 'undead-legion-bet-v1';
/** How long a seen() or a spin request may take, in ms, before the line says "Waiting for the wallet…". */
export const WAIT_MS = { seen: 2000, spin: 3000 };
const isWin = (line) => line?.kind === 'win' || line?.kind === 'big';
/** The result pays something (WIN shows the payout): a win, or less than the cost won back. Only a win has a jingle. */
const isPaid = (line) => isWin(line) || line?.kind === 'info';
/** A line saying something went wrong (red). */
export const errorLine = (text) => ({ text, kind: 'bad' });
const waitingLine = () => ({ text: S.waitingWallet, kind: 'info' });

/**
 * The balance once the spin has settled, from a reply's `balance`. A settled spin's already includes the win; a
 * `paying` one's is after the bet only (the server is still crediting the win), so the win is added. With no balance
 * known (null), the one before the spin less the bet plus the win, or null.
 */
export function settledBalance(balance, spin, before) {
  if (balance == null) return before == null ? null : before - (spin.cost ?? spin.bet) + spin.payout;
  return spin.status === 'paying' ? balance + spin.payout : balance;
}

/** A battle that never holds (rounds built without one). */
const NO_BATTLE = {
  begin() {}, end() {}, choose: () => false, strike: () => false, get view() { return { phase: 'none', mode: null, leftMs: 0 }; },
};

/**
 * `pauseAt` (local test hook ?beat=N): each round pauses on beat N.
 * `speed`: a forced playback speed (local test hook ?speed=), else the saved one. `hidden()`: the tab is hidden;
 * `whenVisible()` resolves once it is shown (the wallet is not polled from a hidden tab). `sleep(ms)`: the wait
 * between polls. `onNoSession()`: the game session ended (server mode). `waitMs`: WAIT_MS overrides (tests).
 */
export function createRounds({
  backend, player, view, store, newKey, hub = null, pauseAt = null, speed = null, hidden = () => false,
  whenVisible = async () => {}, sleep, onNoSession = () => {}, waitMs = {}, battle = NO_BATTLE,
}) {
  const waits = { ...WAIT_MS, ...waitMs };
  const savedSpeed = Number(store.get(SPEED_KEY));
  const st = {
    rules: null,
    loadFailed: false,
    balance: null, // the backend's balance
    shown: null, // the balance on screen (the payout held back while a round plays)
    win: S.placeholder,
    bet: Number(store.get(BET_KEY)) || 100,
    speed: speed ?? (SPEEDS.includes(savedSpeed) ? savedSpeed : 1),
    busy: false, // a spin or load request in flight, or the round's seen()
    topUpBusy: false,
    round: null, // { kind: 'spin' | 'replay' | 'watch', spin, balance, autoRun }: the round on screen until it ends
    paused: false, // ?beat=N holds the round on one beat
    auto: null, // { left, run } while Auto runs; run: the run's token
    autoWait: null, // the finished round's context while Auto waits for the tab to be shown
    line: null, // the line's main part, kept when a note is added
    note: null, // the note under it (why Auto stopped), kept until the next spin starts
    rulesChanged: false, // the stand-in admin saved new rules; taken up between rounds (syncRules)
    retry: null, // { key, bet, buy, price }: a spin request that never got an answer; the next press sends it again (the bet locked)
    ended: false, // the game session ended (server mode): nothing more is drawn or sent
  };
  let runs = 0; // Auto runs started (the next run's token)
  /** What the last round did, for the local test hook. */
  const trace = { spin: null, events: [], done: false, endState: null, paused: null, seen: null, seenCount: 0 };

  const playing = () => player.playing || st.paused;
  const steps = () => st.rules?.betSteps ?? [st.bet];
  const idle = () => !playing() && !st.busy && !st.auto;
  /** The bet buttons work: idle, the rules known, and no unanswered spin waiting to be sent again with its bet. */
  const canChangeBet = () => idle() && !!st.rules && !st.retry;
  /** A spin may start now (from Spin, Auto or a key): nothing playing or pending, and the balance shown covers the bet. */
  const spinAllowed = () => !st.ended && canSpin({ playing: playing(), balance: st.shown, bet: st.bet, busy: st.busy });
  /** What a buy of `tier` costs at the bet now, in cents (null when the rules have no price for it). */
  const buyCost = (tier) => {
    const price = st.rules?.buyFeature?.price?.[tier - 1];
    return Number.isInteger(price) ? st.bet * price : null;
  };
  /** A buy may start now: a spin could, Auto is off, Buy Feature is on, and the balance shown covers its cost. */
  const buyAllowed = (tier) => {
    const cost = buyCost(tier);
    return !st.ended && !st.auto && st.rules?.buyFeature?.enabled === true && cost != null
      && canSpin({ playing: playing(), balance: st.shown, bet: cost, busy: st.busy });
  };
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
    battle.begin(kind, st.auto != null); // a watched round, or one Auto started, is Auto Battle: no choice
    view.blurSpin();
    const events = Array.isArray(spin.events) ? spin.events : [];
    Object.assign(trace, { spin, events, done: false, endState: null, paused: null });
    if (kind !== 'watch') {
      st.shown = balance == null ? null : shownBalance(balance, spin, false);
      st.win = S.placeholder;
    }
    line(kind === 'replay' ? { text: S.replaying, kind: 'info' } : kind === 'watch' ? { text: S.watching, kind: 'info' } : null);
    if (events.length === 0) {
      // A refunded spin: nothing to animate. The clean board, keeping the reels on screen (not the last round's end).
      view.show({ ...initialState(), reels: view.reels() });
      draw();
      void onDone(null);
      return;
    }
    if (pauseAt != null) {
      // The player's beats (recruit spins included), as it plays them: the held frame is the played one, and N is the
      // index the player's `beat` reports.
      const beats = playbackBeats(events, st.rules);
      const n = Math.min(pauseAt, beats.length - 1);
      st.paused = true;
      trace.paused = n;
      view.show(stateAt(beats, n - 1), beats[n], 0.5);
      draw();
      return;
    }
    player.play(events, st.speed, view.reels(), st.rules); // the reels on screen stay until the new spin's columns start
    draw();
  }

  /**
   * The round on screen has played (or was skipped): the real balance, WIN, the line and the jingle, then seen. The
   * round stays busy until seen() settles; then, whatever its outcome, the hub hears of the round, once.
   */
  async function onDone(end) {
    battle.end(); // nothing stays pending once the round has played (or was skipped)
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
    const result = resultLine(spin);
    st.win = isPaid(result) ? coins(spin.payout) : coins(0);
    line(result, st.note); // Stop pressed during this round: its note stays under the result
    if (isWin(result)) view.jingle();
    st.busy = true; // no spin starts (nor Auto's next) until seen() has settled
    draw();
    let slow = false;
    const timer = setTimeout(() => { slow = true; line(waitingLine(), st.note); }, waits.seen);
    let error = false;
    let gone = false;
    try {
      await backend.seen(spin.id);
    } catch (e) {
      if (e?.code === 'no_session') gone = true;
      else error = true;
    } finally {
      clearTimeout(timer);
      // Once per round, now that it has played and seen() has settled: the hub refetches its balance (the debit and
      // the credit, or the refund).
      hub?.balanceChanged();
      st.busy = false;
    }
    if (gone) return endSession();
    if (error) line(errorLine(S.seenFailed), st.note);
    else if (slow) line(result, st.note);
    trace.seen = spin.id;
    trace.seenCount++;
    if (st.round === r) st.round = null;
    if (r.autoRun != null && r.autoRun === st.auto?.run) continueAuto({ spin, error, run: r.autoRun });
    else void syncRules();
    draw();
  }

  /**
   * A reply for a spin already marked seen (a resent key whose spin was shown elsewhere): not played again. The
   * balance, WIN and its result line, one hub:balance, no seen(); an Auto run goes on as after a round.
   */
  function alreadySeen(sp, balance, run) {
    st.balance = balance;
    st.shown = balance;
    const result = resultLine(sp);
    st.win = isPaid(result) ? coins(sp.payout) : coins(0);
    line(result);
    hub?.balanceChanged();
    if (run != null && run === st.auto?.run) continueAuto({ spin: sp, error: false, run });
    else void syncRules();
    draw();
  }

  /** A spin that couldn't start: its line, and Auto stops (with `reason`). */
  function failSpin(text, reason = 'error', note = null) {
    if (st.auto) stopAuto(reason, errorLine(text));
    else line(errorLine(text), note);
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
    if (r.spin.seenAt != null) return alreadySeen(r.spin, settledBalance(r.balance, r.spin, before), run), false;
    begin(kind, r.spin, settledBalance(r.balance, r.spin, before), run);
    return true;
  }

  /** bad_spin: the bets offered changed under the page. Fetch them again and ask for a new pick. */
  async function betsChanged(text = S.betsChanged) {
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
    failSpin(text);
  }

  /**
   * May this spin or buy start? A buy waiting to be resent has no local balance or switch check: the backend decides
   * (insufficient_balance or a void spin says "Not enough coins", buy_off says Buy Feature is off) and either way the
   * retry is cleared, so it can never strand the bet buttons.
   */
  const allowed = (buy) => {
    if (buy == null) return spinAllowed();
    if (st.retry?.buy !== buy) return buyAllowed(buy);
    return !st.ended && !st.auto && !playing() && !st.busy;
  };

  /** A spin (buy null) or a buy of that tier at `shownPrice` (× the bet; null: the live one): the same round, request and flow. */
  async function play(buy, shownPrice = null) {
    if (st.ended) return false;
    if (st.loadFailed) return void load();
    if (buy == null && st.retry?.buy != null) buy = st.retry.buy; // a pending buy is resent whatever is pressed
    if (!allowed(buy)) return false;
    const run = st.auto?.run ?? null;
    st.busy = true;
    line(null);
    draw();
    if (st.rulesChanged) { // saved mid-round (Auto goes straight on): the bet may need to snap before it is sent
      st.busy = false;
      await syncRules();
      if (!allowed(buy)) {
        if (st.auto) stopAuto('balance'); // the snapped bet is more than the balance
        draw();
        return false;
      }
      st.busy = true;
    }
    // An unanswered spin is sent again as it was, key and bet (the bet buttons are off meanwhile; this also covers a
    // bet the rules snapped since).
    if (st.retry) {
      st.bet = st.retry.bet;
      buy = st.retry.buy;
      shownPrice = st.retry.price;
    }
    const price = buy == null ? null : shownPrice ?? st.rules?.buyFeature?.price?.[buy - 1] ?? null;
    const bet = st.bet;
    const key = st.retry?.key ?? newKey();
    st.retry = null;
    let waited = false;
    const timer = setTimeout(() => { waited = true; line(waitingLine()); }, waits.spin);
    let r;
    try {
      r = await backend.spin(buy == null ? { key, bet } : { key, bet, buy, price });
    } catch (e) {
      clearTimeout(timer);
      st.busy = false;
      if (e?.code === 'no_session') return endSession(), false;
      // never answered (or the server failed): the server may have made the spin, so the next press asks for it again
      const unanswered = e?.code === 'network' || e?.status >= 500;
      if (unanswered) st.retry = { key, bet, buy, price };
      if (e?.code === 'bad_spin') return betsChanged(), false;
      if (e?.code === 'buy_off') return betsChanged(S.buyOff), false;
      if (e?.code === 'price_changed') return betsChanged(S.priceChanged), false;
      // refused for balance here (local mode) stops Auto as the server's void does
      if (e?.code === 'insufficient_balance') failSpin(S.notEnough, 'balance');
      else failSpin(S.spinFailed, 'error', unanswered && buy != null ? S.buyPending(buy) : null);
      return false;
    }
    clearTimeout(timer);
    if (waited) line(null);
    if (st.ended) return false;
    return arrive('spin', r, run);
  }

  const spin = () => play(null);
  /**
   * Buy Feature: a Feature Spin of `tier` (1, 2 or 3) for the bet times its price. `shownPrice`: the × the bet the
   * player saw (null: the live one). Refused (false, no request) unless the page is idle and Auto off, then with a
   * line: Buy Feature off (buyOff), the price changed since it was shown (priceChanged), or not enough balance
   * (notEnough). A buy waiting to be resent is the only one that can be pressed (it is resent as it was).
   */
  async function buy(tier, shownPrice = null) {
    if (st.retry) return st.retry.buy === tier ? play(tier) : false;
    if (st.ended || st.auto || playing() || st.busy) return false;
    const price = st.rules?.buyFeature?.price?.[tier - 1];
    const refuse = (text) => { line(errorLine(text)); draw(); return false; };
    if (st.rules?.buyFeature?.enabled !== true || !Number.isInteger(price)) return refuse(S.buyOff);
    if (shownPrice != null && shownPrice !== price) return refuse(S.priceChanged);
    if (!buyAllowed(tier)) return refuse(S.notEnough);
    return play(tier, shownPrice);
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
    if (st.auto || st.retry?.buy != null || !spinAllowed()) return; // Auto never buys: the buy is resent first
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

  /** Skip: the round jumps to its end, held or not (the choice or a Strike pending ends with it). */
  function skip() {
    if (!player.playing) return;
    view.hush(); // the beat's sounds are scheduled ahead (the reels, the rumble): cut them
    battle.end();
    player.skip();
    draw();
  }
  /** Auto Battle or Manual Battle, while the choice is open: either releases the boss beat at once (the Lord appears). */
  function chooseBattle(mode) {
    if (!player.playing) return false;
    const go = battle.choose(mode);
    if (go) player.release();
    draw();
    return go;
  }
  /** A Strike in Manual Battle: releases the pending one (true), else does nothing. */
  function strike() {
    if (!player.playing || !battle.strike()) return false;
    player.release();
    view.blurSpin(); // a clicked Strike keeps focus as it goes disabled: let S, Esc and the speed keys reach the page
    draw();
    return true;
  }
  function setSpeed(s) {
    if (!SPEEDS.includes(s)) return;
    st.speed = s;
    player.setSpeed(s);
    store.set(SPEED_KEY, String(s));
    draw();
  }
  function stepTo(dir) {
    if (!canChangeBet()) return;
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
      const result = resultLine(me.last);
      st.win = isPaid(result) ? coins(me.last.payout) : coins(0);
      line(result);
      try {
        const { spin: last } = await backend.getSpin(me.last.id);
        if (Array.isArray(last.events) && last.events.length && !st.round && !playing()) view.show(stateAt(playbackBeats(last.events, st.rules), Infinity));
      } catch { /* the board stays empty */ }
    }
    draw();
  }

  return {
    st, trace, playing, idle, canChangeBet, steps, line, spinAllowed, endSession,
    spin, buy, startAuto, stopAuto, visible, skip, chooseBattle, strike, setSpeed, stepTo, topUp, watch, load, onDone,
    /** Rules saved in another tab: taken up between rounds. */
    rulesChanged() {
      st.rulesChanged = true;
      void syncRules();
    },
  };
}
