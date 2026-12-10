// Contract 2: talking to the games site while the game runs in its iframe. Messages go to the hub's origin only
// (never '*'), and only when this page is framed and the server named the hub (/api/status `hub`). Local mode passes
// no hubUrl, so it never posts anything.

/** createHubLink({ win, hubUrl }) → { framed, balanceChanged(), close() }. */
export function createHubLink({ win = window, hubUrl } = {}) {
  let origin = null;
  try { if (hubUrl) origin = new URL(hubUrl).origin; } catch { /* not a URL: no hub */ }
  if (origin === 'null') origin = null;
  const framed = win.parent !== win && origin != null;
  const post = (type) => {
    if (!framed) return false;
    win.parent.postMessage({ type }, origin);
    return true;
  };
  return {
    framed,
    /**
     * The balance changed: the hub refetches its own balance (the message carries no number). The page sends it once
     * per round, when the round has played (or was skipped), never at the spin reply: the server pays the win at spin.
     */
    balanceChanged: () => { post('hub:balance'); },
    /** ⌂ in the iframe: asks the hub to close the game. False when not framed (the caller follows the link). */
    close: () => post('hub:close'),
  };
}
