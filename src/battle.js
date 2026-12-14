// The Boss fight's pacing: Auto Battle or Manual Battle (decisions 5-7). It only decides when the player waits and when
// it goes on; it never sees or changes a result (the round was decided at Spin).
//
// Before each `boss` event the player holds while the choice is open (the Lord not yet shown), for up to CHOICE_MS;
// no choice is Auto Battle. Every Boss fight asks again, a second one in the same round too, and nothing is
// remembered. Either choice releases the boss beat at once (the Lord appears); Manual Battle then holds before each
// `bossHit` of that fight until a Strike, or STRIKE_MS, so every Strike lands a hit. A
// round watched from History, or one Auto spin started, is Auto Battle from the start and never holds.
//
// The deadlines are real time, whatever the playback speed, and count only while the page is visible: tick() counts
// the time since the last tick only when the page was visible at both ticks (the page ticks at every visibility
// change too, so a hidden stretch, with no frames, is never counted).

/** How long the choice stays open before it is Auto Battle, in ms of visible time. */
export const CHOICE_MS = 15000;
/** How long a Strike waits before it goes on by itself, in ms of visible time. */
export const STRIKE_MS = 8000;

/** Pure pacing for the Boss fight; never changes a result. `now()` ms; `hidden()` true while the page is hidden. */
export function createBattle({ now, hidden }) {
  let active = false; // a round has begun and not ended
  let autoFromStart = false; // a watched round, or one Auto spin started
  let phase = 'none'; // 'none' | 'choosing' | 'strike'
  let mode = null; // null | 'auto' | 'manual': this fight's choice
  let left = 0; // ms of visible time before the pending hold goes on by itself
  let last = 0; // the clock at the last tick (or when the hold opened)
  let wasHidden = false; // the page was hidden at the last tick

  /** Opens a hold of `ms`, its clock starting now. */
  function open(next, ms) {
    phase = next;
    left = ms;
    last = now();
    wasHidden = hidden();
  }
  function close() {
    phase = 'none';
    left = 0;
  }

  return {
    /** A round starts: 'watch', or one an Auto run started, is Auto Battle from the start. */
    begin(kind, autoRunning) {
      active = true;
      autoFromStart = kind === 'watch' || !!autoRunning;
      mode = autoFromStart ? 'auto' : null;
      close();
    },
    /** Should the player hold before `ev`? Called once as each beat would start. */
    holdBefore(ev) {
      if (!active || !ev) return false;
      if (ev.e === 'boss') {
        if (autoFromStart) {
          mode = 'auto';
          return false;
        }
        mode = null; // asked at every Boss fight, never remembered
        open('choosing', CHOICE_MS);
        return true;
      }
      if (ev.e === 'bossHit' && mode === 'manual') {
        open('strike', STRIKE_MS);
        return true;
      }
      return false;
    },
    /**
     * The player's choice, while it is open: true releases the boss beat now, either way (the Lord appears). In Manual
     * Battle each bossHit of this fight then waits for a Strike.
     */
    choose(m) {
      if (phase !== 'choosing' || (m !== 'auto' && m !== 'manual')) return false;
      mode = m;
      close();
      return true;
    },
    /** A Strike: true when a pending Strike is released. */
    strike() {
      if (phase !== 'strike') return false;
      close();
      return true;
    },
    /** Counts the visible time since the last tick; true when the pending hold's deadline passed (and it goes on). */
    tick() {
      const t = now();
      const shown = !hidden();
      const dt = shown && !wasHidden ? Math.max(0, t - last) : 0;
      last = t;
      wasHidden = !shown;
      if (phase === 'none') return false;
      left = Math.max(0, left - dt);
      if (left > 0) return false;
      if (phase === 'choosing') mode = 'auto';
      close();
      return true;
    },
    /** The round ended or was skipped: nothing pending, and nothing holds until the next round begins. */
    end() {
      active = false;
      autoFromStart = false;
      mode = null;
      close();
    },
    get view() {
      return { phase, mode, leftMs: left };
    },
  };
}
