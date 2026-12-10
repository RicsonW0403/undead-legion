// Plays a round's event script on the scene, one beat per event, at 1×, 2× or 4×, with Skip.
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
import { apply, beatMs, initialState, SPEEDS, stateAt } from './playback.js';

export function createPlayer({ scene, now = () => performance.now(), raf = cb => requestAnimationFrame(cb), onEvent = () => {}, onDone = () => {} }) {
  let events = [];
  let speed = 1;
  let state = initialState(); // events[0..i-1] applied
  let i = 0; // the beat being played
  let beatStart = 0;
  let beatLen = 0;
  let playing = false;
  let round = 0; // bumped by play() and skip(), so frames requested for an older round do nothing

  const okSpeed = s => (SPEEDS.includes(s) ? s : 1);
  const lengthOf = ev => beatMs(ev) / speed;

  /** Starts beat i at `at`; `t` is the frame's time (late: this frame passes the whole beat, and it isn't the last). */
  function startBeat(at, t = at) {
    beatStart = at;
    beatLen = lengthOf(events[i]); // fixed when the beat starts: a speed change applies from the next beat
    onEvent(i, events[i], t - at >= beatLen && i < events.length - 1);
  }

  function finish(end) {
    playing = false;
    round++;
    scene.render(end, events.length ? events[events.length - 1] : null, events.length ? 1 : 0);
    onDone(end);
  }

  function frame(id) {
    if (id !== round || !playing) return;
    const t = now();
    // A late frame passes over whole beats: each is applied and announced in order, the overshoot carried on.
    while (t - beatStart >= beatLen) {
      state = apply(state, events[i]);
      i++;
      if (i >= events.length) return finish(state);
      startBeat(beatStart + beatLen, t);
      if (id !== round) return; // onEvent started another round or skipped
    }
    scene.render(state, events[i], beatLen > 0 ? (t - beatStart) / beatLen : 1);
    raf(() => frame(id));
  }

  return {
    /** Starts `list` at its first beat. An empty list (a refunded spin) is done at once, with the initial state. */
    play(list, s = speed) {
      round++;
      events = Array.isArray(list) ? list : [];
      speed = okSpeed(s);
      state = initialState();
      i = 0;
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
    get playing() { return playing; },
    /** The beat being played and the state before it (for test hooks and redraws). */
    get beat() { return i; },
    get state() { return state; },
  };
}
