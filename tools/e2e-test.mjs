// Server mode end to end inside a stand-in games site, without the real one: a throwaway Postgres, a stand-in
// platform wallet (tests/fake-platform.ts) behind a stand-in hub origin, the real Undead Legion server on the built
// dist/ with PLATFORM_URL = that hub origin and a forced draw (ApiOptions.draw: Infantry L1 kills the protected
// 43-pay monster once, then dies), and Chromium opening the hub page, which iframes <game>/?launch=<token> and records
// the game's messages (Contract 2). Server mode has no test hook, so everything is read from the DOM, the stand-in
// platform and the database. Cases:
//   1. a forced winning spin: during playback the page shows start − bet and the hub has heard nothing; after the end
//      the page shows start − bet + win, the same as the platform, and exactly one hub:balance has arrived;
//   2. the iframe reloaded mid-playback (a new launch): the round replays, the platform saw one debit and one credit
//      for it, and seen is set only once the replay has ended;
//   3. ⌂ posts hub:close and the iframe stays where it is;
//   4. the game's HTML sends frame-ancestors 'self' <hub origin>;
//   5. a refunded spin (the round can't be played): the platform saw a debit and a credit of the bet, the refund line
//      shows, and one hub:balance arrives;
//   6. a slow seen (this test's server holds one POST …/seen for 4 s): Spin stays disabled and the hub hears nothing
//      until it settles, the line says "Waiting for the wallet…" past 2 s, then exactly one hub:balance; and none
//      arrives during the next round's playback;
//   7. a Buy Feature of tier 1 at bet 1: the platform records one debit of the tier's price;
//   plus: the local test hooks (?force, ?beat, ?speed, window.__legion) do nothing in server mode; opened without a
//   session the page asks to open the game from the games site (a link only when not framed).
//   npm run build && source tools/env.sh && node tools/e2e-test.mjs
import EmbeddedPostgres from 'embedded-postgres';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import postgres from 'postgres';
import { chromium } from 'playwright';
import { createApi } from '../server/api.ts';
import { createApp, hubOriginOf } from '../server/app.ts';
import { PAY_UNIT, PPM, RULES, seededDraw } from '../server/legion-rules.ts';
import { coins } from '../src/format.js';
import { PACE } from '../src/playback.js';
import { S } from '../src/strings.js';
import { forced } from '../tests/draws.ts';
import { startFakePlatform } from '../tests/fake-platform.ts';

const root = resolve(import.meta.dirname, '..');
await mkdir(join(root, 'shots'), { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${detail}`}`); if (!ok) failed++; };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The draw: Infantry L1 opens, kills the protected monsters (the first one of the table, each paid with the soldier's
// streak), then dies to a tier 5 one (no chests, no crit). The win comes from the rules.
const WIN = { opening: [0], protected: Array(RULES.protectedKills.normal).fill(0), heal: [PPM - 1], gold: [PPM - 1], featureChest: [PPM - 1], tier: [800_000], config: [0], crit: [PPM - 1] };
const BET = 100;
const PAID_UNITS = Array.from({ length: RULES.protectedKills.normal }, (_, k) => RULES.monsters.normal[0].pay * RULES.streak[Math.min(k, RULES.streak.length - 1)]).reduce((a, b) => a + b, 0);
const PAY = Math.floor(BET * PAID_UNITS / PAY_UNIT);
let draw = forced(WIN);
/** The next spin's round can't be played: the engine's 'round too long', which the server refunds. */
const tooLong = () => { throw new Error('round too long'); };

const dir = await mkdtemp(join(tmpdir(), 'legion-e2e-pg-'));
const probe = createServer();
const pgPort = await new Promise((r) => probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => r(p)); }));
const pg = new EmbeddedPostgres({ databaseDir: dir, port: pgPort, user: 'e2e', password: 'e2e', persistent: false, onLog: () => {} });
let platform, hubServer, server, api, browser, sql;
try {
  await pg.initialise();
  await pg.start();
  const admin = postgres(`postgres://e2e:e2e@127.0.0.1:${pgPort}/postgres`, { onnotice: () => {} });
  await admin`create database legion`;
  await admin.end();
  const databaseUrl = `postgres://e2e:e2e@127.0.0.1:${pgPort}/legion`;
  sql = postgres(databaseUrl, { onnotice: () => {} });

  platform = await startFakePlatform();
  // The stand-in games site: its page iframes the game; its /api/wallet/* is the stand-in platform (one origin, as
  // PLATFORM_URL is in production).
  let gameBase = '';
  hubServer = createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      try {
        const r = await fetch(platform.url + req.url, {
          method: req.method,
          headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['host', 'connection', 'content-length'].includes(k))),
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        });
        res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' });
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch {
        res.destroy();
      }
      return;
    }
    const gameOrigin = new URL(gameBase).origin;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>Stand-in hub</title></head><body style="margin:0">
<div id="bar">HUB</div><iframe id="game" style="width:390px;height:760px;border:0"></iframe>
<script>
  window.__msgs = [];
  window.__starts = []; // hub:loading and hub:ready, kept apart from the round's messages
  window.__other = [];
  const frame = document.getElementById('game');
  addEventListener('message', e => {
    if (e.origin === ${JSON.stringify(gameOrigin)} && e.source === frame.contentWindow) (/^hub:(loading|ready)$/.test(e.data?.type) ? window.__starts : window.__msgs).push(e.data);
    else window.__other.push({ origin: e.origin, data: e.data });
  });
  window.openGame = url => { frame.src = url; };
</script></body></html>`);
  });
  const hubBase = await listen(hubServer);

  api = createApi({ databaseUrl, platformUrl: hubBase, platformKey: platform.key, draw: (n, l) => draw(n, l), reelDraw: seededDraw(7), sweepMs: 0, log: () => {} });
  await api.ready;
  const hubOrigin = hubOriginOf(databaseUrl, hubBase, platform.key);
  const app = createApp(api, join(root, 'dist'), { rateLimitPerMinute: 0, hubOrigin });
  // Case 6's hook: the next POST …/seen waits seenDelayMs before the server sees it (once).
  let seenDelayMs = 0;
  server = createServer((req, res) => {
    if (seenDelayMs && req.method === 'POST' && /\/seen$/.test(req.url.split('?')[0])) {
      const ms = seenDelayMs;
      seenDelayMs = 0;
      setTimeout(() => app(req, res), ms);
      return;
    }
    app(req, res);
  });
  gameBase = await listen(server);
  check('the game and the stand-in hub are different origins', new URL(gameBase).origin !== new URL(hubBase).origin && hubOrigin === new URL(hubBase).origin, `${gameBase} / ${hubBase}`);

  // 4. The game's HTML may be framed by the hub only (read with Node: the test browser below bypasses CSP).
  {
    const r = await fetch(`${gameBase}/`);
    const csp = r.headers.get('content-security-policy') ?? '';
    const status = await (await fetch(`${gameBase}/api/status`)).json();
    check(`4. the game's HTML sends frame-ancestors 'self' ${hubOrigin}`, csp.includes(`frame-ancestors 'self' ${hubOrigin}`), csp);
    check('/api/status names the hub', status.platform === true && status.hub === hubBase, JSON.stringify(status));
  }

  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const start = 10_000_00; // 10,000 coins
  const player = platform.addPlayer(start, 'E2E');

  // With CSP enforced, the hub may frame the game: the game loads inside it.
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(hubBase);
    await page.evaluate((url) => window.openGame(url), `${gameBase}/?launch=${platform.launch(player)}`);
    const frame = await (await page.waitForSelector('#game')).contentFrame();
    let loaded = false;
    try { await frame.waitForSelector('#spin-btn:not([disabled])', { timeout: 15_000 }); loaded = true; } catch { /* blocked */ }
    check('with CSP enforced, the stand-in hub can frame the game', loaded);
    await ctx.close();
  }

  // the server's CSP has no 'unsafe-eval'; Playwright's waitForFunction needs it (test browser only)
  const ctx = await browser.newContext({ bypassCSP: true, viewport: { width: 420, height: 800 } });
  // The harness's auto-picker (not the product's): a round that reaches the Undead Lord holds on the Auto / Manual Battle
  // dialog; click ⚙ Auto Battle whenever it shows, in the game's iframe too.
  await ctx.addInitScript(() => {
    const pick = () => {
      const d = document.getElementById('battle-dialog');
      if (d && !d.hidden) document.getElementById('battle-auto')?.click();
      requestAnimationFrame(pick);
    };
    requestAnimationFrame(pick);
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000 * PACE); // rounds play PACE times their beat ms (src/playback.js)
  const errors = [];
  // `expect404`: the page redeems a made-up launch token, so the browser logs the 404 bad_launch reply as an error
  const watchErrors = (p, tag, expect404 = false) => {
    p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    p.on('console', (m) => {
      if (m.type() !== 'error' || (expect404 && m.text().includes('status of 404'))) return;
      errors.push(`${tag} console: ${m.text()}`);
    });
  };
  watchErrors(page, 'hub');
  await page.goto(hubBase);
  const msgs = () => page.evaluate(() => window.__msgs.map((m) => m.type));
  /** Opens the game in the hub's iframe with a new launch token (and `extra` query); returns its frame once loaded. */
  async function openGame(extra = '') {
    await page.evaluate((url) => window.openGame(url), `${gameBase}/?launch=${platform.launch(player)}${extra}`);
    const el = await page.waitForSelector('#game');
    let frame = await el.contentFrame();
    await frame.waitForURL((u) => !u.toString().includes('launch='), { timeout: 15_000 }).catch(() => {});
    frame = await el.contentFrame();
    // loaded: the balance is known
    await frame.waitForFunction((p) => document.querySelector('#balance b')?.textContent !== p, S.placeholder, { timeout: 15_000 });
    return frame;
  }
  const text = async (frame, sel) => (await frame.textContent(sel)).trim();
  const balanceText = (frame) => text(frame, '#balance b');
  const lineText = (frame) => frame.$eval('#line', (el) => (el.hidden ? '' : el.querySelector('.line-text').textContent));
  // A round plays while the Spin button reads STOP (enabled: its press skips); it has ended once it no longer does.
  const playingNow = (frame) => frame.$eval('#spin-btn', (el) => el.classList.contains('stop') && !el.disabled);
  const waitPlaying = (frame) => frame.waitForFunction(() => { const s = document.querySelector('#spin-btn'); return s.classList.contains('stop') && !s.disabled; });
  const waitEnded = (frame, timeout = 40_000 * PACE) => frame.waitForFunction(() => !document.querySelector('#spin-btn').classList.contains('stop'), null, { timeout });
  /** WIN, once it has rolled up to the round's win. */
  const winText = async (frame) => { await frame.waitForSelector('#win:not(.rolling)', { state: 'attached' }); return text(frame, '#win b'); };
  const spinsRows = () => sql`select id, status, payout, refunded, seen_at from legion_spins_v2 order by id`;
  const movesOf = () => platform.moves.map((m) => [m.kind, m.amount]);

  let frame = await openGame();
  check('in the iframe: the launch token left the address bar', !frame.url().includes('launch='), frame.url());
  check('the page shows the platform balance', (await balanceText(frame)) === coins(start), await balanceText(frame));
  check('⌂ is shown and is not a link to the hub', await frame.isVisible('#home-btn') && (await frame.getAttribute('#home-btn', 'href')) === null,
    String(await frame.getAttribute('#home-btn', 'href')));
  check('no test hook and no top-up in server mode', await frame.evaluate(() => window.__legion === undefined) && !(await frame.isVisible('#topup-btn')));
  check('no Feature Spin test triggers in server mode', (await frame.$$('#auto-menu button[data-test]')).length === 0);
  check('no hub message on load', (await msgs()).length === 0, JSON.stringify(await msgs()));

  // 1. A forced winning spin: the server pays at spin; the page and the hub hear of it only when the round has played.
  {
    draw = forced(WIN);
    await frame.click('#spin-btn:not(.settling)');
    await waitPlaying(frame);
    const during = [];
    for (let i = 0; i < 4 && (await playingNow(frame)); i++) {
      during.push({ balance: await balanceText(frame), msgs: (await msgs()).length, win: await text(frame, '#win b') });
      await sleep(400);
    }
    check('1. the server credited the win at spin (the wallet is start − bet + win already)', platform.balance(player) === start - BET + PAY, `${platform.balance(player)}`);
    check('1. during playback the page shows start − bet and WIN the placeholder', during.length >= 2
      && during.every((d) => d.balance === coins(start - BET) && d.win === S.placeholder), JSON.stringify(during));
    check('1. during playback no hub:balance has arrived', during.every((d) => d.msgs === 0), JSON.stringify(during));
    await waitEnded(frame);
    await page.waitForFunction(() => window.__msgs.length >= 1, null, { timeout: 5000 }).catch(() => {});
    await sleep(500);
    const after = start - BET + PAY;
    check('1. after the end the page shows start − bet + win, matching the platform',
      (await balanceText(frame)) === coins(after) && platform.balance(player) === after && (await winText(frame)) === coins(PAY),
      `${await balanceText(frame)} / ${platform.balance(player)} / ${await winText(frame)}`);
    check('1. the result line', (await lineText(frame)) === (PAY >= BET ? S.won : S.wonBack)(coins(PAY)), await lineText(frame));
    check('1. exactly one hub:balance', JSON.stringify(await msgs()) === JSON.stringify(['hub:balance']), JSON.stringify(await msgs()));
    const rows = await spinsRows();
    check('1. the spin is settled and marked seen', rows.length === 1 && rows[0].status === 'settled' && rows[0].seen_at !== null, JSON.stringify(rows));
    check('1. Spin is enabled again', await frame.isEnabled('#spin-btn'));
  }

  // 2. Reload the iframe mid-playback (a new launch): the round replays; seen only once the replay has ended.
  {
    draw = forced(WIN);
    const movesBefore = platform.moves.length;
    await frame.click('#spin-btn:not(.settling)');
    await waitPlaying(frame);
    await sleep(600);
    const id = (await spinsRows()).at(-1).id;
    frame = await openGame();
    await waitPlaying(frame);
    const replayLine = await lineText(frame);
    const replayBalance = await balanceText(frame);
    const [row] = await sql`select seen_at from legion_spins_v2 where id = ${id}`;
    const newSpins = (await spinsRows()).length;
    check('2. after reloading the iframe the round replays ("Replaying your last round")', replayLine === S.replaying, replayLine);
    check('2. during the replay: start − 2 bets + the first win (this win held back), not seen yet',
      replayBalance === coins(start - 2 * BET + PAY) && row.seen_at === null, `${replayBalance} seen ${row.seen_at}`);
    check('2. no new spin and one debit and one credit for it', newSpins === 2
      && JSON.stringify(platform.moves.slice(movesBefore).map((m) => [m.kind, m.amount])) === JSON.stringify([['debit', BET], ['credit', PAY]]),
      `${newSpins} spins, moves ${JSON.stringify(platform.moves.slice(movesBefore))}`);
    check('2. the reload told the hub nothing during the replay', (await msgs()).length === 1, JSON.stringify(await msgs()));
    await waitEnded(frame);
    await page.waitForFunction(() => window.__msgs.length >= 2, null, { timeout: 5000 }).catch(() => {});
    await sleep(500);
    const [seen] = await sql`select seen_at from legion_spins_v2 where id = ${id}`;
    const after = start - 2 * BET + 2 * PAY;
    check('2. after the replay: seen is set, and the balance matches the platform', seen.seen_at !== null
      && (await balanceText(frame)) === coins(after) && platform.balance(player) === after, `${seen.seen_at} ${await balanceText(frame)} ${platform.balance(player)}`);
    check('2. one hub:balance once the replay ended (two in all)', JSON.stringify(await msgs()) === JSON.stringify(['hub:balance', 'hub:balance']), JSON.stringify(await msgs()));
  }

  // 5. A refunded spin: the round can't be played, so the server debits and credits the bet; one hub:balance.
  {
    draw = tooLong;
    const movesBefore = platform.moves.length;
    const n = (await msgs()).length;
    const before = platform.balance(player);
    await frame.click('#spin-btn:not(.settling)');
    await frame.waitForFunction((t) => document.querySelector('#line .line-text')?.textContent === t, S.refunded);
    await page.waitForFunction((n) => window.__msgs.length > n, n, { timeout: 5000 }).catch(() => {});
    await sleep(500);
    const rows = await spinsRows();
    check('5. a refunded spin: the platform saw a debit and a credit of the bet',
      JSON.stringify(platform.moves.slice(movesBefore).map((m) => [m.kind, m.amount])) === JSON.stringify([['debit', BET], ['credit', BET]]) && platform.balance(player) === before,
      JSON.stringify(platform.moves.slice(movesBefore)));
    check('5. the refund line, the balance unchanged, WIN 0', (await balanceText(frame)) === coins(before) && (await text(frame, '#win b')) === coins(0),
      `${await balanceText(frame)} ${await text(frame, '#win b')}`);
    check('5. exactly one hub:balance for it', (await msgs()).length === n + 1 && (await msgs()).at(-1) === 'hub:balance', JSON.stringify(await msgs()));
    check('5. the spin is settled, refunded, and seen', rows.at(-1).refunded === true && rows.at(-1).status === 'settled' && rows.at(-1).seen_at !== null, JSON.stringify(rows.at(-1)));
    draw = forced(WIN);
  }

  // 6. A slow seen: the round stays busy until it settles, and the hub hears of it only then, never mid-next-round.
  {
    draw = forced(WIN);
    const n = (await msgs()).length;
    seenDelayMs = 4000;
    await frame.click('#spin-btn:not(.settling)');
    await waitPlaying(frame);
    await waitEnded(frame);
    const spinsBefore = (await spinsRows()).length;
    const pending = [];
    for (let i = 0; i < 6; i++) {
      pending.push({ spin: await frame.isEnabled('#spin-btn'), msgs: (await msgs()).length, line: await lineText(frame) });
      // try to start the next round meanwhile: Spin clicked (a disabled button ignores it) and Space pressed
      if (i === 1) await frame.evaluate(() => { document.getElementById('spin-btn').click(); dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })); });
      await sleep(400);
    }
    const [row] = await sql`select seen_at from legion_spins_v2 order by id desc limit 1`;
    check('6. while the slow seen is pending: Spin is disabled and no hub:balance has arrived', row.seen_at === null
      && pending.every((p) => !p.spin && p.msgs === n), `seen ${row.seen_at} ${JSON.stringify(pending)}`);
    check('6. Spin or Space pressed while it is pending starts no round', (await spinsRows()).length === spinsBefore && !(await playingNow(frame)),
      `${(await spinsRows()).length} spins (was ${spinsBefore})`);
    check('6. past 2 s the line says "Waiting for the wallet…"', pending.some((p) => p.line === S.waitingWallet), JSON.stringify(pending.map((p) => p.line)));
    await frame.waitForSelector('#spin-btn:not([disabled])', { timeout: 15_000 });
    await page.waitForFunction((n) => window.__msgs.length > n, n, { timeout: 5000 }).catch(() => {});
    await sleep(300);
    check('6. once seen settles: exactly one hub:balance, the result line back, Spin enabled',
      (await msgs()).length === n + 1 && (await msgs()).at(-1) === 'hub:balance' && (await lineText(frame)) === (PAY >= BET ? S.won : S.wonBack)(coins(PAY)) && await frame.isEnabled('#spin-btn'),
      `${JSON.stringify(await msgs())} ${await lineText(frame)}`);
    await frame.click('#spin-btn:not(.settling)');
    await waitPlaying(frame);
    const during = [];
    for (let i = 0; i < 4 && (await playingNow(frame)); i++) {
      during.push((await msgs()).length);
      await sleep(300);
    }
    check('6. no hub:balance arrives during the next round\'s playback', during.length >= 2 && during.every((m) => m === n + 1), JSON.stringify(during));
    await waitEnded(frame);
    await page.waitForFunction((n) => window.__msgs.length > n + 1, n, { timeout: 5000 }).catch(() => {});
    await sleep(300);
    check('6. that round: one more hub:balance once it has played', (await msgs()).length === n + 2, JSON.stringify(await msgs()));
  }

  // 7. Buy Feature: the BUY button's tier 1 at bet 1 is one debit of the tier's price, a Feature Spin settled and seen.
  {
    draw = forced(WIN);
    const cost = BET * RULES.buyFeature.price[0];
    const movesBefore = platform.moves.length;
    await frame.click('#buy-btn');
    await frame.click('.buy-go[data-tier="1"]');
    await waitPlaying(frame);
    const from = performance.now();
    await waitEnded(frame, 150_000); // real ms: the bought Feature Spin plays for about 78 s at 1× (its wheel, its battle, its result)
    console.log(`the bought Feature Spin played for ${((performance.now() - from) / 1000).toFixed(1)} s`);
    await sleep(500);
    const moved = platform.moves.slice(movesBefore);
    const [row] = (await spinsRows()).slice(-1);
    check('7. a server-mode buy of tier 1 at bet 1 makes the platform record one debit of the price', moved.filter((m) => m.kind === 'debit').length === 1
      && moved.find((m) => m.kind === 'debit').amount === cost, JSON.stringify(moved));
    check('7. the buy is a settled spin, marked seen', row.status === 'settled' && row.seen_at !== null, JSON.stringify(row));
  }

  // 3. ⌂ asks the hub to close the game; the iframe stays where it is.
  {
    const url = frame.url();
    const n = (await msgs()).length;
    await frame.click('#home-btn');
    await page.waitForFunction((n) => window.__msgs.length > n, n, { timeout: 5000 }).catch(() => {});
    await sleep(500);
    check('3. ⌂ posts hub:close to the hub', (await msgs()).at(-1) === 'hub:close' && (await msgs()).length === n + 1, JSON.stringify(await msgs()));
    check('3. the iframe did not navigate', frame.url() === url && !frame.isDetached() && (await frame.isVisible('#spin-btn')), `${url} → ${frame.url()}`);
  }

  // The local test hooks do nothing in server mode: ?force (a blank opening), ?beat (pause), ?speed are ignored.
  {
    draw = forced(WIN);
    const n = (await msgs()).length;
    frame = await openGame(`&force=opening:${PPM - 1}&beat=1&speed=4&mode=server`);
    const hookless = await frame.evaluate(() => window.__legion === undefined);
    const speed = await text(frame, '#speed-btn');
    await frame.click('#spin-btn:not(.settling)');
    await waitPlaying(frame);
    await waitEnded(frame);
    await page.waitForFunction((n) => window.__msgs.length > n, n, { timeout: 5000 }).catch(() => {});
    check('?force, ?beat, ?speed and window.__legion do nothing in server mode: the server\'s round plays to its end at 1×',
      hookless && speed === S.speeds[0] && (await lineText(frame)) === (PAY >= BET ? S.won : S.wonBack)(coins(PAY)) && (await msgs()).length === n + 1,
      `hook ${!hookless}, speed ${speed}, line ${await lineText(frame)}, msgs ${JSON.stringify(await msgs())}`);
  }

  check('no message from anywhere else', (await page.evaluate(() => window.__other.length)) === 0, JSON.stringify(await page.evaluate(() => window.__other)));

  // Opened directly with no session: the message, with a link to the games site (not framed).
  {
    const fresh = await (await browser.newContext({ bypassCSP: true })).newPage();
    watchErrors(fresh, 'direct');
    await fresh.goto(`${gameBase}/`);
    await fresh.waitForSelector('#blocked');
    check('opened directly without a session: "Open Undead Legion from the games site" with a link to the hub',
      (await fresh.textContent('#blocked p')) === S.openFromHub && (await fresh.getAttribute('#blocked a', 'href')) === hubBase,
      `${await fresh.textContent('#blocked p')} ${await fresh.getAttribute('#blocked a', 'href')}`);
    // framed with a used launch and no session of its own (a fresh context): the message without a link
    const hubPage = await (await browser.newContext({ bypassCSP: true })).newPage();
    watchErrors(hubPage, 'hub2', true);
    await hubPage.goto(hubBase);
    await hubPage.evaluate((url) => window.openGame(url), `${gameBase}/?launch=used-or-made-up-token`);
    const f = await (await hubPage.waitForSelector('#game')).contentFrame();
    await f.waitForSelector('#blocked', { timeout: 15_000 });
    check('framed without a session: the message and no link to the hub', (await f.textContent('#blocked p')) === S.openFromHub && (await f.$('#blocked a')) === null,
      await f.innerHTML('#blocked'));
    // opened directly with a session: ⌂ is a plain link to the hub
    await fresh.goto(`${gameBase}/?launch=${platform.launch(player)}`);
    await fresh.waitForSelector('#spin-btn:not([disabled])');
    check('opened directly: ⌂ links to the games site', (await fresh.getAttribute('#home-btn', 'href')) === hubBase, String(await fresh.getAttribute('#home-btn', 'href')));
    // the top bar with ⌂ (never shown in local mode) and the bottom panel still fit the smallest screens
    for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await fresh.setViewportSize(size);
      await sleep(300);
      const bad = await fresh.evaluate(() => {
        const out = [];
        const vw = innerWidth;
        const vh = innerHeight;
        const doc = document.documentElement;
        if (doc.scrollWidth > vw || doc.scrollHeight > vh) out.push(`document scrolls ${doc.scrollWidth}x${doc.scrollHeight}`);
        const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]');
        const els = [...document.querySelectorAll('#topbar > *, #topbar .tools > *, #controls .ctl-row > *')].filter(shown);
        for (const el of els) {
          const r = el.getBoundingClientRect();
          if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) out.push(`${el.id || el.className} outside the viewport`);
        }
        const tops = [...document.querySelectorAll('#home-btn, #logo, #speed-btn, #pay-btn, #hist-btn, #mute-btn, #balance, #win, #bet, .auto-wrap, #spin-btn, #buy-btn')].filter(shown).map((el) => [el.id, el.getBoundingClientRect()]);
        for (let i = 0; i < tops.length; i++) for (let j = i + 1; j < tops.length; j++) {
          const [a, ra] = tops[i];
          const [b, rb] = tops[j];
          if (ra.left < rb.right - 0.5 && rb.left < ra.right - 0.5 && ra.top < rb.bottom - 0.5 && rb.top < ra.bottom - 0.5) out.push(`${a} overlaps ${b}`);
        }
        return out;
      });
      check(`${size.width}x${size.height} with ⌂: no overflow, nothing overlaps in the top bar or the bottom panel`, bad.length === 0, bad.join('; '));
      await fresh.screenshot({ path: join(root, `shots/server-${size.width}x${size.height}.png`) });
    }
  }
  check('no page errors', errors.length === 0, errors.join('; '));
} finally {
  await browser?.close();
  if (server) { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
  if (hubServer) { hubServer.closeAllConnections(); await new Promise((r) => hubServer.close(r)); }
  await api?.close();
  await sql?.end({ timeout: 1 });
  await platform?.close();
  await pg.stop().catch(() => {});
  await rm(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
