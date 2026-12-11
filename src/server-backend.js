// Server mode: the game's own server (/api/legion/*) with the game session token. Same interface as
// local-backend.js, without topUp:
//
//   me()               → { player, balance, stale?, rules, open, last, unseen, local: false }
//   spin({ key, bet, buy?, price? }) → { spin, balance, stale? }   buy: 1, 2 or 3, a Buy Feature of that tier (400 buy_off if switched off); price: the × the bet it showed, sent with a buy (400 price_changed if the live price differs)
//                         POST with the page's key: a request lost, refused by a gateway
//                        (502/503) or timed out is sent again with the same body, so the server returns the first
//                        spin instead of playing a second one
//   getSpin(id)        → { spin, balance, stale? }
//   seen(id)           → { spin }   POST {}: sets seenAt once, so a retry is harmless
//   spins({ before })  → { spins, next }
//
// The server debits, plays and credits at spin time: a settled spin's balance already includes the win (the page
// holds it back until the round has played). A spin can come back still `debiting` with events null (the wallet is
// down): waitForSpin polls it. Every call retries a thrown fetch, a timeout or a 502/503 up to `retries` times with
// backoff (300 ms, 600 ms, 1.2 s); never a 4xx. The timeout covers the reply's body too (a stalled body is retried).
// Errors carry the server's `code`; a 401 is 'no_session' (expired, or replaced by a newer launch); a request that
// never got an answer is 'network'.

export const SESSION_KEY = 'undead-legion-session-v1';
export const POLL_MS = 1500;
/**
 * How long one attempt may take, in ms. POST /spins can take 30–40 s while the wallet is down (the server retries the
 * debit before it answers `debiting`), so a spin waits a minute; GET /me reads the wallet too.
 */
const TIMEOUTS = { spin: 60_000, other: 30_000 };

const fail = (code, message, status) => Object.assign(new Error(message), { code, status });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const gateway = (status) => status === 502 || status === 503;

async function request(fetch, path, { method = 'GET', token, body, retries = 0, sleep = wait, retryOn = gateway, timeoutMs = TIMEOUTS.other } = {}) {
  const headers = {};
  if (token) headers['x-session-token'] = token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const text = body === undefined ? undefined : JSON.stringify(body); // the same bytes on every attempt
  for (let attempt = 0; ; attempt++) {
    let res;
    let json;
    const abort = new AbortController();
    // The timer runs until the body has been read: a reply whose body stalls times out like a request that hangs.
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      res = await fetch(path, { method, headers, body: text, signal: abort.signal });
      // a body that isn't JSON reads as {}; one cut off by the timeout counts as no answer (retried, then 'network')
      json = await res.json().catch((e) => { if (abort.signal.aborted) throw e; return {}; });
    } catch (e) {
      clearTimeout(timer);
      if (attempt < retries) { await sleep(300 * 2 ** attempt); continue; }
      throw fail('network', `Could not reach the game server (${e?.message ?? e})`, 0);
    }
    clearTimeout(timer);
    if (retryOn(res.status) && attempt < retries) { await sleep(300 * 2 ** attempt); continue; }
    if (res.ok) return json;
    if (res.status === 401) throw fail('no_session', json.error ?? 'Your game session has ended', 401);
    throw fail(json.code ?? `http_${res.status}`, json.error ?? `The game server answered ${res.status}`, res.status);
  }
}

/** `timeoutMs`: { spin, other } overrides (tests). */
export function createServerBackend({ token, fetch = globalThis.fetch.bind(globalThis), retries = 3, sleep = wait, timeoutMs = {} }) {
  const timeouts = { ...TIMEOUTS, ...timeoutMs };
  const opts = (extra) => ({ token, retries, sleep, timeoutMs: timeouts.other, ...extra });
  const one = (id) => `/api/legion/spins/${encodeURIComponent(id)}`;
  return {
    timeouts,
    async me() {
      return { ...(await request(fetch, '/api/legion/me', opts())), local: false };
    },
    // A buy carries the price (× the bet) the page showed; the server refuses it if the live price is another.
    spin({ key, bet, buy, price }) {
      const body = buy == null ? { key, bet } : { key, bet, buy, price };
      return request(fetch, '/api/legion/spins', opts({ method: 'POST', body, timeoutMs: timeouts.spin }));
    },
    getSpin(id) {
      return request(fetch, one(id), opts());
    },
    seen(id) {
      return request(fetch, `${one(id)}/seen`, opts({ method: 'POST', body: {} }));
    },
    spins({ before } = {}) {
      return request(fetch, `/api/legion/spins${before == null ? '' : `?before=${encodeURIComponent(before)}`}`, opts());
    },
  };
}

/**
 * A spin the wallet is still deciding (debiting: the bet not confirmed yet, so no round to play, events null). A
 * `paying` spin has been played: its events are there, only its win is still being credited, so it can play. A list
 * view (no `events` key) is judged by its status alone.
 */
export const onWallet = (spin) => spin?.status === 'debiting' || (spin?.status === 'paying' && spin.events === null);

/**
 * Polls a spin that waits on the wallet every POLL_MS until it has its events (played) or is void (refused for
 * balance), through failed polls. Each poll first waits for `visible()` (the page passes one that resolves while the
 * tab is shown, so a hidden tab doesn't poll). `alive()` is asked before and after each poll: false (the page ended
 * or moved on) stops it with null. Throws on an ended session or a spin that isn't there.
 */
export async function waitForSpin(backend, spin, { sleep = wait, visible = async () => {}, alive = () => true } = {}) {
  for (;;) {
    await sleep(POLL_MS);
    await visible();
    if (!alive()) return null;
    let reply = null;
    try {
      reply = await backend.getSpin(spin.id);
    } catch (e) {
      if (e?.code === 'no_session' || e?.code === 'no_spin') throw e;
    }
    if (!alive()) return null;
    if (reply && !onWallet(reply.spin)) return reply;
  }
}

/**
 * Redeems a platform launch token for a game session: { token, player, balance }. A network error or a 5xx is
 * retried twice with backoff; a 4xx (bad_launch: used or expired) is not.
 */
export function startSession(launch, fetch = globalThis.fetch.bind(globalThis), { sleep = wait } = {}) {
  return request(fetch, '/api/session', { method: 'POST', body: { launch }, retries: 2, sleep, retryOn: (s) => s >= 500 });
}

/**
 * The session token to play with. With a launch: the session it starts (kept in `storage`), or null when redeeming
 * it fails for any reason, and then the stored session is removed too: on a shared browser it may be another hub
 * account's, so a failed launch never plays on it. Without a launch: the stored session, if any.
 */
export async function sessionToken(launch, { storage = globalThis.localStorage, start = startSession } = {}) {
  if (!launch) return storage.getItem(SESSION_KEY);
  try {
    const { token } = await start(launch);
    storage.setItem(SESSION_KEY, token);
    return token;
  } catch {
    storage.removeItem(SESSION_KEY);
    return null;
  }
}
