// Contract 2: talking to the games site while the game runs in its iframe. Messages go to the hub's origin only
// (never '*'), and only when this page is framed and the server named the hub (/api/status `hub`). Local mode passes
// no hubUrl, so it never posts anything.

/** createHubLink({ win, hubUrl }) → { framed, loading(), ready(), balanceChanged(), close() }. */
export function createHubLink({ win = window, hubUrl } = {}) {
  let origin = null;
  try { if (hubUrl) origin = new URL(hubUrl).origin; } catch { /* not a URL: no hub */ }
  if (origin === 'null') origin = null;
  const framed = win.parent !== win && origin != null;
  let told = false; // hub:ready goes out once
  const post = (type) => {
    if (!framed) return false;
    win.parent.postMessage({ type }, origin);
    return true;
  };
  return {
    framed,
    /** The game is still starting: the hub keeps its loading scene up (30 s at most). */
    loading: () => { post('hub:loading'); },
    /**
     * The game, or a screen shown instead of it, is in place: once that is drawn, the hub takes its loading scene
     * away. Only the first call counts.
     */
    ready: () => {
      if (!framed || told) return;
      told = true;
      void whenDrawn(win).then(() => post('hub:ready'));
    },
    /**
     * The balance changed: the hub refetches its own balance (the message carries no number). The page sends it once
     * per round, when the round has played (or was skipped), never at the spin reply: the server pays the win at spin.
     */
    balanceChanged: () => { post('hub:balance'); },
    /** ⌂ in the iframe: asks the hub to close the game. False when not framed (the caller follows the link). */
    close: () => post('hub:close'),
  };
}

/**
 * Resolves once what is on the page at the call is in front of the player: its fonts are in and it has been drawn.
 */
async function whenDrawn(win) {
  // a frame's callback runs before that frame is drawn: after two, what was in place is on screen
  const drawn = async () => { for (let i = 0; i < 2; i++) await new Promise((r) => win.requestAnimationFrame(r)); };
  await drawn();
  await win.document.fonts?.ready;
  await drawn();
}
