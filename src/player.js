// Plays a round's event script on the scene, one beat per event, at 1×, 2× or 4×, with Skip. A beat of beatMs(ev)
// beat ms lasts realMs(beatMs(ev), speed) real ms (src/playback.js: × PACE / speed).
//
// Convention: during beat i the scene is drawn as render(before, events[i], t), where `before` is the state with
// events[0..i-1] applied and t runs 0..1 over the beat; the scene animates the change the event makes (an HP bar
// sliding from its old value to the new one, a soldier rising, ...). When the beat ends the event is applied
// (state = apply(state, ev)), once, and the next beat starts. The fold is incremental, so a frame costs the same at
// the end of a long round as at its start; only skip() folds the whole script (stateAt).
//
// The round ends on its last beat held at t = 1 over the end state, render(end, events[last], 1), whether it played
// out or was skipped, so the end banner stays up. onDone(end) is called once, with `playing` already false, so it
// may start the next round. play() during a round abandons it: the old round fires nothing more.
//
// onEvent(i, event, late): `late` is true when the frame that started beat i also passed over it (a frame after the
// tab was in the background, say), so the beat is never drawn. Only the last beat started in a frame is not late:
// the page plays sounds for that one only, never a burst of every beat it missed.
//
// Holds (the Boss fight's Auto / Manual Battle, src/battle.js): holdBefore(i, event) is asked once as each beat would
// start; true holds the round before that beat. A held beat has not started: it is drawn as render(state, events[i],
// 0), fires no onEvent, and a late frame cannot pass it (the time it overshoots is dropped). While held, whileHeld()
// is called on each frame; true releases. release() starts the beat at now(). skip() while held ends the round as usual.
import { playbackBeats, apply, beatMs, initialState, realMs, SPEEDS, stateAt } from './playback.js';

export function createPlayer({
  scene, now = () => performance.now(), raf = cb => requestAnimationFrame(cb), onEvent = () => {}, onDone = () => {},
  holdBefore = () => false, whileHeld = () => false,
}) {
  let events = [];
  let speed = 1;
  let state = initialState(); // events[0..i-1] applied
  let i = 0; // the beat being played
  let beatStart = 0;
  let beatLen = 0;
  let playing = false;
  let held = false; // beat i has not started: the round waits (holdBefore) until release()
  let round = 0; // bumped by play() and skip(), so frames requested for an older round do nothing

  const okSpeed = s => (SPEEDS.includes(s) ? s : 1);
  const lengthOf = ev => realMs(beatMs(ev), speed);

  /**
   * Starts beat i at `at`, unless holdBefore holds it; `t` is the frame's time (late: this frame passes the whole beat,
   * and it isn't the last).
   */
  function startBeat(at, t = at) {
    if (holdBefore(i, events[i])) {
      held = true;
      return;
    }
    run(at, t);
  }
  /** Beat i runs from `at`. */
  function run(at, t = at) {
    held = false;
    beatStart = at;
    beatLen = lengthOf(events[i]); // fixed when the beat starts: a speed change applies from the next beat
    onEvent(i, events[i], t - at >= beatLen && i < events.length - 1, Math.max(0, t - at));
  }

  function finish(end) {
    playing = false;
    held = false;
    round++;
    scene.render(end, events.length ? events[events.length - 1] : null, events.length ? 1 : 0);
    onDone(end);
  }

  function frame(id) {
    if (id !== round || !playing) return;
    let t = now();
    if (held) {
      const go = whileHeld();
      if (id !== round || !playing) return; // it skipped or started another round
      if (go && held) run(t);
      t = now();
    }
    // A late frame passes over whole beats: each is applied and announced in order, the overshoot carried on (up to a
    // held beat, where it is dropped).
    while (!held && t - beatStart >= beatLen) {
      state = apply(state, events[i]);
      i++;
      if (i >= events.length) return finish(state);
      startBeat(beatStart + beatLen, t);
      if (id !== round) return; // onEvent started another round or skipped
    }
    scene.render(state, events[i], held ? 0 : beatLen > 0 ? (t - beatStart) / beatLen : 1);
    raf(() => frame(id));
  }

  return {
    /**
     * Starts `list` at its first beat. An empty list (a refunded spin) is done at once, with the initial state.
     * `board`: the reels on screen before the round (nine symbols), which its state starts with when it opens on its
     * reels beat, so that beat shows them until the columns start; the round's own reels replace them.
     */
    play(list, s = speed, board = null) {
      round++;
      events = Array.isArray(list) ? playbackBeats(list) : []; // the beats with their look-ahead (src/playback.js)
      speed = okSpeed(s);
      const seed = events[0]?.e === 'reels' && Array.isArray(board) && board.length === 9;
      state = seed ? { ...initialState(), reels: board.slice() } : initialState();
      i = 0;
      held = false;
      if (events.length === 0) {
        playing = false;
        finish(state);
        return;
      }
      playing = true;
      const id = round;
      startBeat(now());
      if (id !== round) return;
      scene.render(state, events[0], 0);
      raf(() => frame(id));
    },
    /** From the next beat on. */
    setSpeed(s) { speed = okSpeed(s); },
    get speed() { return speed; },
    /**
     * Jumps to the end: the player's state and beat index become the end's (as after a natural finish), it draws the
     * end state and calls onDone once. Does nothing unless a round is playing.
     */
    skip() {
      if (!playing) return;
      state = stateAt(events, events.length - 1);
      i = events.length;
      finish(state);
    },
    /** Starts the held beat at now(). Does nothing unless the round is held. */
    release() {
      if (!playing || !held) return;
      run(now());
    },
    get playing() { return playing; },
    /** The round waits before beat i (holdBefore), until release() or whileHeld() says go. */
    get held() { return held; },
    /** The beat being played and the state before it (for test hooks and redraws). */
    get beat() { return i; },
    get state() { return state; },
  };
}
