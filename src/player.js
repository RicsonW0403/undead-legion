// Plays a round's event script on the scene, one beat per event, with the speed button at 1×, 2× or 4×, and Skip. A
// beat of beatMs(ev) beat ms lasts realMs(beatMs(ev), s) real ms (src/playback.js: × PACE / s), s = beatSpeed(ev, speed):
// the button's speed for a battle beat, 1 for every other (the spins, the summons, the full-screen screens).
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
//
// Speed: a beat plays at beatSpeed(ev, speed), the speed fixed as it starts (a change of the button applies from the
// next beat): it lasts realMs(beatMs(ev, s), s) real ms, and the scene is told that speed: render(state, beat, t, s).
// Overlays (src/overlay.js) read it; their beats always play at 1×.
// jump() (a tap on an overlay) moves the beat's clock to its next tap mark (playback.js tapMarks), or ends the beat
// after the last one; the state fold is unchanged.
import { playbackBeats, apply, beatMs, beatSpeed, initialState, realMs, SPEEDS, stateAt, tapMarks } from './playback.js';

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
  let playedAt = 1; // the speed beat i plays at (beatSpeed, as it started): its length and its overlay's timeline are at it
  let playing = false;
  let held = false; // beat i has not started: the round waits (holdBefore) until release()
  let round = 0; // bumped by play() and skip(), so frames requested for an older round do nothing

  const okSpeed = s => (SPEEDS.includes(s) ? s : 1);

  /**
   * Starts beat i at `at`, unless holdBefore holds it; `t` is the frame's time (late: this frame passes the whole beat,
   * and it isn't the last).
   */
  function startBeat(at, t = at) {
    if (holdBefore(i, events[i])) {
      held = true;
      playedAt = beatSpeed(events[i], speed); // drawn at t = 0 while held; it starts at the speed of the moment it is released
      return;
    }
    run(at, t);
  }
  /** Beat i runs from `at`. */
  function run(at, t = at) {
    held = false;
    beatStart = at;
    playedAt = beatSpeed(events[i], speed);
    beatLen = realMs(beatMs(events[i], playedAt), playedAt); // fixed when the beat starts: a speed change applies from the next beat
    onEvent(i, events[i], t - at >= beatLen && i < events.length - 1, Math.max(0, t - at));
  }

  function finish(end) {
    playing = false;
    held = false;
    round++;
    const last = events.length ? events[events.length - 1] : null;
    playedAt = beatSpeed(last, speed); // after a skip, too: the last beat's own speed
    scene.render(end, last, events.length ? 1 : 0, playedAt);
    onDone(end);
  }

  /**
   * Applies the beats the clock at `t` has passed, each announced in order, the overshoot carried on (up to a held
   * beat, where it is dropped). False when the round finished or another round (or a skip) took over.
   */
  function advance(id, t) {
    while (!held && t - beatStart >= beatLen) {
      state = apply(state, events[i]);
      i++;
      if (i >= events.length) {
        finish(state);
        return false;
      }
      startBeat(beatStart + beatLen, t);
      if (id !== round) return false; // onEvent started another round or skipped
    }
    return true;
  }
  const draw = t => scene.render(state, events[i], held ? 0 : beatLen > 0 ? (t - beatStart) / beatLen : 1, playedAt);

  function frame(id) {
    if (id !== round || !playing) return;
    let t = now();
    if (held) {
      const go = whileHeld();
      if (id !== round || !playing) return; // it skipped or started another round
      if (go && held) run(t);
      t = now();
    }
    if (!advance(id, t)) return;
    draw(t);
    raf(() => frame(id));
  }

  return {
    /**
     * Starts `list` at its first beat. An empty list (a refunded spin) is done at once, with the initial state.
     * `board`: the reels on screen before the round (nine symbols), which its state starts with when it opens on its
     * reels beat, so that beat shows them until the columns start; the round's own reels replace them.
     */
    play(list, s = speed, board = null, rules = null) {
      round++;
      // the beats with their look-ahead (src/playback.js); `rules` the round's, for the banners that quote them
      events = Array.isArray(list) ? playbackBeats(list, rules) : [];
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
      scene.render(state, events[0], 0, playedAt);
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
    /**
     * A tap on an overlay: beat i's clock moves to its next tap mark after now (its frame drawn at once), or, past the
     * last mark, the beat ends and the next one starts (or the round finishes, onDone). Returns the real ms into the
     * beat it moved to (0 when it ended the beat), or null when it did nothing: no round playing, a held beat, or a beat
     * with no marks.
     */
    jump() {
      if (!playing || held) return null;
      const ev = events[i];
      const marks = tapMarks(ev, playedAt);
      if (!marks.length) return null;
      const t = now();
      const full = beatMs(ev, playedAt); // beat ms
      const at = beatLen > 0 ? ((t - beatStart) / beatLen) * full : full;
      const next = marks.find(m => m > at + 1e-6);
      if (next == null || next >= full) {
        beatStart = t - beatLen;
        const id = round;
        if (advance(id, t) && id === round) draw(t);
        return 0;
      }
      beatStart = t - (next / full) * beatLen;
      scene.render(state, ev, next / full, playedAt);
      return (next / full) * beatLen; // real ms (realMs of the mark)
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
