# Undead Legion

A 3×3 reel summons one undead soldier, which then fights an endless line of monsters by itself until it dies,
earning a reward for each kill. After pressing Spin the player makes no decisions. **Demo coins only** in local mode;
in platform mode the coins are the games site's shared wallet (the same balance as the other games), and the game runs
inside game-hub's iframe. The game is not for real money: real-money play needs an independent maths and compliance
review (see "RTP").

The rules come from `Undead_Legion_V5.9_R2.docx` (V5.9-R2, 2026-12-05); that file is not in the repo. The design, the
decisions and every table are in `docs/superpowers/specs/2026-12-10-undead-legion-design.md` and
`spec/undead-legion-settings.json`; the measured return is in `docs/rtp/2026-12-11-one-soldier.md`; deploying is
`docs/deploy.md`.

```
npm install
npm run dev        # http://localhost:5178 (the page and the game's API; game-hub's platform runs on 5173)
npm test           # unit and server tests (the server tests start their own throwaway Postgres)
npm run build      # type-check and bundle to dist/ (the game and the stand-in admin page)
npm start          # the production server on dist/ (port 8787)
npm run db         # a local Postgres for development (port 54333); prints the DATABASE_URL to put in .env
```

## Modes

- **Local mode** (no `.env`, or `?mode=local`): the whole game runs in the browser (`src/local-backend.js`) with
  1,000,000 demo coins saved in `localStorage` (`undead-legion-local-v1`). "+1,000 demo coins" appears only in local
  mode, and only while the balance is below the smallest bet. The rules are the sheet's, or the stand-in admin page's
  test rules (`undead-legion-test-rules-v1`). Other saved settings: `undead-legion-mute-v1`,
  `undead-legion-speed-v1`, `undead-legion-bet-v1`.
  For testers, the Auto menu also has "Test: force a Feature Spin": Tier 1, Tier 2 or Tier 3 makes the next spin open
  on that Feature Spin, and "From a chest" makes it a soldier whose first kill drops a Feature Spin chest. Each costs
  the bet like any spin. Platform mode has no such triggers.
- **Platform mode** (`DATABASE_URL`, `PLATFORM_URL` and `PLATFORM_GAME_KEY` set): game-hub opens Undead Legion in an
  iframe with a one-time `?launch=` token (the session is kept in `undead-legion-session-v1`). The server plays every
  round, stores it with its event script in Postgres and moves coins only through the platform's wallet API. There
  are no free coins. Inside the iframe the page posts `hub:balance` (once per round, after it has finished playing
  and been marked seen) and `hub:close` (the ⌂ button) to the hub's origin, and the server sends `frame-ancestors 'self' <hub origin>`. See
  `.env.example`. In production `DATABASE_URL` is the `undead_legion` database in game-hub's Neon project, under its
  own SQL-created role (`docs/deploy.md`); locally `npm run db`.
- Which mode: the page asks `GET /api/status`. No answer means local mode, except inside an iframe or with a
  `?launch=` token: there the page tries 3 times, then (or if the server isn't in platform mode) shows "Something went
  wrong. Open Undead Legion again from the games site." It never falls back to demo coins inside the hub; only
  `?mode=local` forces local mode.

| URL parameter | Does |
|---|---|
| `?mode=local` | local mode even when a server is configured |
| `?launch=…` | platform mode: the games site's one-time launch token (removed from the address bar once used). A launch that can't be redeemed also removes the session stored in this browser, and the page says "Open Undead Legion from the games site" |
| `?force=…` | local mode only: replays a recorded set of draws in order (made by `tools/force-round.mjs`), for tests |
| `?beat=N` | local mode only: pauses playback at beat N of the round (screenshots) |
| `?speed=1\|2\|4` | local mode only: starts at that playback speed |
| `?scene=forest\|hell` | local mode only: a static sample scene (the forest, or a tier-3 Feature Spin in hell) instead of the game |

There is no `?auto` parameter. In server mode every test parameter is ignored.

## The game

- **One soldier per spin.** The reels decide the opening: a soldier (Footman, Armoured or Death Knight, level 1 to 3),
  a Feature Spin (tier 1 to 3), or a blank. A blank round pays nothing. The reels are laid out after the result is known.
- **The soldier fights alone.** It attacks first; a monster whose HP is at most the attack dies at once. Otherwise
  every attack has a 5.00% chance to crit and kill; if it does not, the monster loses HP and hits back with the HP it
  has left. The soldier dies at 0 HP, which ends the round.
- **The first monster always falls.** While a world's kill count is below its protected count (1 in the normal
  world, 5 in Feature Spin), a new monster is chosen only from those the current soldier can kill in one hit,
  when there is one.
- **Kills and stages.** Each kill pays the monster's reward at once. Stage = ⌊kills ÷ 3⌋ + 1 in the normal world (÷ 5 in
  Feature Spin). From stage 6 monster HP and rewards grow 1.30× per stage, without limit.
- **Chests**, rolled on every kill in this order: green (heal, 20.00%: +50 to +350 HP, no cap), gold (20.00%: the
  kill's reward ×2, ×3, ×5, ×10 or ×20) and purple (Feature Spin, 0.29%).
- **Feature Spin** is a hell world with demons. It summons one soldier, whatever the tier (3, 4 or 5 orbs; the count
  is `featureSoldiers.perTier`, `[1, 1, 1]`), with boosted HP and attack and its own reels. A purple chest inside
  Feature Spin adds one more soldier to a queue; when one dies the next takes over the same monster. When the last one falls, the normal world resumes with a fresh monster if the Feature Spin
  came from a purple chest; a round that opened on Feature Spin ends there.
- **The cap.** A round pays at most 10,000.00× the bet. The payment that reaches the cap is cut to fit and ends the
  round at once.
- **Money.** Bets are whole coins: 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25. The win is `floor(bet × total / 100)` cents,
  where `total` is in hundredths of the bet (`0.43×` is 43). The server debits the bet, plays the round, stores it
  and credits the win, so money moves once per round (`bet:` and `win:` transactions).
- **A round that cannot be played is refunded.** If the engine cannot finish a round (it only happens with rules that
  never end), the spin stores no events and the bet is credited back, marked `refunded`. A spin refused for balance is
  `void` and costs nothing. If the wallet is down, a spin waits (`debiting` or `paying`) and is retried by the next
  request and every minute, with the same transaction ids, so nothing is charged or paid twice.
- **Playback.** The page shows the stored events one beat at a time at 1×, 2× or 4×; **Skip** jumps to the end and
  shows the total. **Auto** plays 10, 25, 50 or 100 spins and stops early when a round entered Feature Spin (the stop
  comes after that round has played, Feature Spin included), when the balance is below the bet, when a round wins
  100× the bet or more, on an error (a spin that failed, or a round that couldn't be saved as shown), on a refunded
  round, and when Stop is pressed. The balance and the win are held back until the round has been shown, and the
  next spin waits until it has been saved as shown. After a reload an unseen round replays from the start, with no new spin. Reduced-motion turns off
  shaking and flashes.
- **Scenes.** The normal world is a forest with beasts; Feature Spin is hell with demons. All art is original pixel
  art drawn in code (`src/sprites.js`) behind an asset manifest (`src/assets.js`).

### Tables

Probabilities are in ppm (out of 1,000,000); round totals and event money are in pay units (10,000 to the bet). The full tables are in `spec/undead-legion-settings.json`, and the
Paytable panel in the game shows them for the live rules.

| Opening | L1 | L2 | L3 |
|---|---|---|---|
| Footman | 12.20% | 6.45% | 0.48% |
| Armoured | 6.45% | 3.42% | 0.25% |
| Death Knight | 0.48% | 0.25% | 0.02% |
| Feature Spin tier 1 / 2 / 3 | 0.15% | 0.10% | 0.04% |

Blank: 69.71%. A soldier opening is 30.00% of spins and a Feature Spin opening 0.29%.

| Soldier | HP | Attack L1 / L2 / L3 |
|---|---|---|
| Footman | 100 | 50 / 140 / 250 |
| Armoured | 200 | 120 / 220 / 300 |
| Death Knight | 300 | 160 / 250 / 390 |

| Monster tier | Normal HP / reward (×) | Feature Spin HP / reward (×) |
|---|---|---|
| 1 | 50 to 150 / 0.43 to 1.28 | 75 to 225 / 0.64 to 1.92 |
| 2 | 180 to 230 / 0.95 to 1.21 | 270 to 345 / 1.42 to 1.81 |
| 3 | 300 to 385 / 1.72 to 2.21 | 450 to 578 / 2.58 to 3.31 |
| 4 | 400 to 500 / 3.28 to 4.10 | 600 to 750 / 4.91 to 6.14 |
| 5 | 520 to 615 / 5.73 to 6.78 | 780 to 923 / 8.60 to 10.17 |

Feature Spin soldiers draw their type (60 / 30 / 10%), level (60 / 30 / 10%) and HP and attack multipliers (×2 60%,
×4 25%, ×6 10%, ×8 5%) independently. A chest's tier is 50% / 35% / 15%.

### RTP

The source sheet's targets are **66.50%** normal, **28.50%** Feature Spin and **95.00%** total. Measured with
`node tools/simulate.mjs 100000000 1` (100M rounds, seed 1; the report is `docs/rtp/2026-12-11-one-soldier.md`):

| | measured (± 1 se) | target |
|---|---|---|
| total | 95.61% ± 0.08 | 95.00% |
| normal | 68.06% ± 0.02 | 66.50% |
| Feature Spin | 27.55% ± 0.08 | 28.50% |

- **The parameters were not tuned.** Every table is exactly the sheet's; the figures are reported as measured. The
  total is 0.61 points over target; normal mode runs high and Feature Spin low. No round reached 5,000×, 10,000× or
  20,000× in 100M rounds (the biggest was 1,451.91×), so the cap does not change the return.
- **One soldier per Feature Spin** (decided 2026-12-11). Before, tier N summoned N soldiers (`perTier [1, 2, 3]`),
  which measured 107.39% (`docs/rtp/2026-12-10-v5.9-r2.md`). The count is data in the rules
  (`featureSoldiers.perTier`, through the admin API or the stand-in admin page), not code.
- **Not for real money.** §06 of the source sheet says real-money use needs an independent maths and compliance
  review. This game is for demo coins and the games site's play coins only, and its figures have had no such review.

## Server

Errors are `{ error, code? }` with the HTTP status. Player routes need `x-session-token` (401 `no_session`).

| Endpoint | Does |
|---|---|
| `GET /api/status` | `{ platform, hub? }`; 503 while the database can't be reached (the health check) |
| `POST /api/session { launch }` | redeems game-hub's launch token → a game session token, the player and the balance |
| `GET /api/legion/me` | player, balance, live rules, spins still waiting, the last spin, the newest unseen round with its events |
| `POST /api/legion/spins { key, bet }` | debit the bet, play the round and return it with its events. `bet` must be one of the live bet steps (else 400 `bad_spin`); a repeated `key` returns the original spin; 429 `too_many_open` after 5 spins waiting on the wallet |
| `GET /api/legion/spins/:id` | one spin and the balance (poll it while `debiting` or `paying`) |
| `POST /api/legion/spins/:id/seen` | marks the round as shown once, so a reload doesn't replay it |
| `GET /api/legion/spins?before=` | the player's history, newest first, 20 a page, without events |
| `/api/admin/*` | game-hub's admin (below) |

Wallet moves use `tx_id` `bet:<tx_ref>` and `win:<tx_ref>` with a random `tx_ref` per spin and the wallet `ref`
`undead legion spin <id>`; the platform ignores a repeat. Balances and payouts are cents; `total`, `normal` and
`feature` are hundredths of the bet. Spin statuses: `debiting` → `paying` → `settled`, `debiting` → `settled` (payout
0), or `debiting` → `void`.

Admin routes are called server to server by game-hub with `x-admin-key` (`ADMIN_SERVICE_KEY`), `x-admin-email` and
`x-admin-role`. There is no admin table and no team routes here; with no `ADMIN_SERVICE_KEY` every `/api/admin/*`
path is a 404. A missing or wrong key is 401 `bad_admin_key`; a missing or empty `x-admin-email`, one over 200
characters, or a missing or unknown `x-admin-role` is 401 `bad_admin`; a role below the route's minimum is 403
`forbidden`.

| Admin route | Minimum role |
|---|---|
| `GET /api/admin/me` | viewer |
| `GET /api/admin/rules` (rules, defaults, version, updatedAt) | viewer |
| `GET /api/admin/rules/history` | viewer |
| `PUT /api/admin/rules` (`{ rules, version, note? }`; 409 `stale_version`) | admin |
| `POST /api/admin/rules/history/:id/restore` (`{ version }`) | admin |

Roles rank viewer < admin < owner. Every save is a new revision; a spin keeps the rules it was played under.
The rules have no closed-form return, so the admin API reports none: use the simulator.

**The stand-in admin page** (`/admin.html`) edits every table in the sheet's units with live checks and runs the
simulator in a worker. In local mode it saves test rules for this browser's game. In platform mode its fields are
prefilled from the *local* rules, not the live server rules: fetch the live ones with `GET /api/admin/rules` before
building a `PUT`.

## Code

| File | What |
|---|---|
| `server/legion-rules.ts` | the V5.9-R2 rules as one object, stage multipliers, weighted picks, checks, seeded random source |
| `server/engine.ts` | plays one round from a labelled draw function and records its event script |
| `server/reels.ts` | lays out the 3×3 reels after the result is drawn |
| `server/simulate.ts` | the seeded Monte Carlo simulator (return with standard errors, cap hits) |
| `server/spins.ts` | spins through the platform wallet: debit, play, store, credit, retries and refunds |
| `server/legion-api.ts` | the player routes (`/api/legion/*`) |
| `server/admin-api.ts`, `server/rules-store.ts` | the admin routes and the versioned rules |
| `server/api.ts`, `server/sessions.ts`, `server/platform-client.ts` | status and session routes, player sessions, the platform wallet client |
| `server/app.ts`, `server/http.ts`, `server/ratelimit.ts` | the HTTP handler and headers, shared helpers, the rate limiter |
| `server/db.ts`, `server/index.ts` | Postgres and the tables; the production entry point |
| `src/main.js` | picks the mode, builds the page and wires the game |
| `src/rounds.js`, `src/game.js` | the state behind the page (Spin, Auto, bet, speed, top-up, load) and its rules without the DOM |
| `src/playback.js`, `src/player.js` | the event script as scene states and beats; plays them with speeds and Skip |
| `src/scene.js`, `src/sprites.js`, `src/assets.js` | the canvas renderer, the pixel art, the art manifest |
| `src/ui.js`, `src/paytable.js`, `src/history.js`, `src/strings.js`, `src/format.js`, `src/style.css` | controls, Paytable, History, every string, coin and multiplier formats, styles |
| `src/local-backend.js`, `src/server-backend.js` | the two backends with one interface |
| `src/hub.js`, `src/sfx.js`, `src/random.js` | the hub messages, synthesized sound, browser draws |
| `admin.html`, `src/admin.js`, `src/admin-model.js`, `src/admin.css`, `src/sim-worker.js` | the stand-in admin page, its form model, styles and simulation worker |
| `scripts/dev-db.ts` | `npm run db`: a local Postgres |
| `Dockerfile`, `compose.yaml`, `render.yaml`, `.env.example` | packaging: `docker compose up --build` runs the built server with its own Postgres on port 8787 |
| `render.static.yaml` | a Render static site in local mode, for user testing (`docs/deploy.md`) |

## Tools

Playwright tools print PASS/FAIL. On this machine source `tools/env.sh` first (Chromium's libraries). The browser
tools other than `e2e-test.mjs` need the dev server up (`npm run dev`).

| Tool | Does |
|---|---|
| `tools/env.sh` | sets the Chromium path and libraries for Playwright |
| `node tools/simulate.mjs [rounds] [seed] [--caps=…] [--rules=file.json] [--payouts=file.u32]` | measured vs target return per cap, with standard errors |
| `node tools/force-round.mjs [long\|takeover\|chest\|feature] [maxSeed]` | finds a seeded round of that shape and prints a `?force=` string and the beats worth a screenshot |
| `node tools/legion-test.mjs` | the local game in a browser: forced wins, reloads during and after playback, Auto stops, layout |
| `node tools/perf-check.mjs` | a long round plays smoothly at 4×, and Skip in Feature Spin lands on the end banner |
| `node tools/admin-test.mjs` | the stand-in admin page changes the open game's rules; bad tables are refused |
| `node tools/e2e-test.mjs` | platform mode inside a stand-in hub (after `npm run build`): the wallet moves by −bet and +win |
| `node tools/shot.mjs <url> <out.png> [WxH]` | a screenshot (no arguments: the scene set in `shots/`) |
