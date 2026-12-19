# Deploying Undead Legion

game-hub's guide for every game is `/home/pc/orca/projects/game-hub/docs/game-integration.md` (§6 database, §7
deploy, §8 acceptance checks). This page is the Undead Legion version of it; where they disagree, the guide wins.

## As a Render static site (local mode only)

The built page runs on its own: with no server behind it, `/api/status` fails and the game runs in local mode
(demo coins and rounds played in the browser, saved in its storage). No database, wallet or platform. In Render,
"New → Blueprint" from this repo with the Blueprint path `render.static.yaml` creates it as `undead-legion-test`.
Or set it up by hand with "New → Static Site" from this repo:

| Setting | Value |
|---|---|
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` |
| Environment | `NODE_VERSION=24`, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` |
| Redirects/Rewrites | none needed: `/` and `/admin.html` are real files, and `/api/status` must fail (a 404, not a rewrite) |
| Headers (optional) | path `/*`, `Content-Security-Policy`: the `CSP` in `server/app.ts` plus `; frame-ancestors 'self'` |

`/admin.html` is public there, but in local mode it only changes the rules in the visitor's own browser. The static
site keeps its saves under `undead-legion-local-v2` and `undead-legion-test-rules-v2`; Buy Feature works there too
(local backend), and the checkbox on `/admin.html` switches it off for that browser.

## As a web service (platform mode)

Undead Legion's platform mode is ready to deploy but not deployed. These are the steps, in release order.

## Release order

1. **game-hub's platform** (its plan 1). Undead Legion can't take real purchases until the platform serves
   `/api/platform/launch` and `/api/wallet/*`.
2. **Undead Legion**, as its own Render web service with its own database (below). Until the platform lists it,
   its page works only when opened with a launch link; opened directly it says "Open Undead Legion from the games site".
3. **The platform's `PLATFORM_GAMES` entry, then the admin's `GAMES` entry** (section 3 below). Hub-side registration
   (a tile, in game-hub's repo) is separate from this repo; the tile turns playable once `undead-legion` is in
   `PLATFORM_GAMES`.

## 1. Undead Legion's database

The database `undead_legion` in **game-hub's Neon project** (`square-firefly-08067864`, aws-ap-southeast-1, branch
`develop`), next to the platform: see "Databases" in game-hub's spec
(`/home/pc/orca/projects/game-hub/docs/superpowers/specs/2026-12-09-game-hub-design.md`). Undead Legion connects as
its own role that owns only this database. Create the role **in SQL** (the SQL Editor, connected to `neondb` as
`neondb_owner`), not in the Console or CLI, so it is not a member of `neon_superuser` and can't read the hub's ledger:

```sql
create role undead_legion_app login password '<32+ random characters>';
grant undead_legion_app to neondb_owner;
create database undead_legion owner undead_legion_app;
revoke connect on database undead_legion from public;
revoke undead_legion_app from neondb_owner;
```

On PostgreSQL 16 and later `neondb_owner` is not a superuser, and `create database … owner undead_legion_app` fails with
`must be able to SET ROLE` unless `neondb_owner` is a member of the role. The `grant` and the last `revoke` give it
that membership for the middle statements only. **The order matters:** the `revoke connect` must come before the
membership is dropped. Only the owner, reached through that membership, can change the database's privileges. In
the other order the `revoke connect` silently does nothing and any role can connect. (This was checked on
PostgreSQL 17 as a non-superuser CREATEDB/CREATEROLE role like `neondb_owner`, not yet on Neon itself.)

Then check, in order:

1. `select has_database_privilege('public', 'undead_legion', 'CONNECT');` (as `neondb_owner`) returns `false`.
2. `undead_legion_app` can't reach the hub's ledger:

   ```sh
   psql "postgresql://undead_legion_app:<password>@<direct host>/neondb?sslmode=require" -c 'select 1'
   ```

   This must fail with `permission denied for database "neondb"`. If it connects, stop and tell game-hub: `neondb`
   still grants `connect` to `public`. Revoking that is a separate, guarded step in game-hub's `docs/deploy.md`,
   done once, and it is game-hub's to do.
3. `undead_legion_app` can connect to `undead_legion` (the same command with `/undead_legion`).

If a `undead_legion` database was ever made with the old order (`revoke undead_legion_app from neondb_owner` before
`revoke connect`), fix it as `neondb_owner`:

```sql
grant undead_legion_app to neondb_owner;
revoke connect on database undead_legion from public;
revoke undead_legion_app from neondb_owner;
```

**Never use `neondb`** (the hub's ledger), another game's database, or ballrace's old Neon project. The data starts
fresh. Tables are created on the first start (`create table if not exists`, all named `legion_*`): V6.1 uses
`legion_spins_v2` and `legion_rules_revisions_v2` (a buy's `buy` and `cost` columns are in the first). The V5.9 tables
(`legion_spins`, `legion_rules_revisions`), if a database has them, are left as they are and never read, so V6.1 starts
with no history and the sheet's rules.
Local development is unchanged: `npm run db` (port 54333).

Set `DATABASE_URL` to the **pooled** connection string (host with `-pooler`) for `undead_legion` as `undead_legion_app`,
with `?sslmode=require`. Every lock the server takes, migrations included, is transaction-level
(`pg_advisory_xact_lock`), so the pooler is safe. `DATABASE_URL_UNPOOLED` (the direct string) is optional; when set,
the server uses it instead. Never paste the password into a chat or a commit; it goes only into Render.

## 2. The Render web service

From this repo, "New → Blueprint" picks up `render.yaml`: a Docker web service named `undead-legion` in Singapore
with health check `/api/status`. Enter the secrets in the dashboard:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the pooled URL of `undead_legion` in game-hub's Neon project, as `undead_legion_app` (section 1) |
| `PLATFORM_URL` | game-hub's platform service, `https://game-hub-9beo.onrender.com`; its origin is the hub origin allowed to frame the game |
| `PLATFORM_GAME_KEY` | 32+ random characters (`openssl rand -hex 32`); the same value goes in `PLATFORM_GAMES` |
| `ADMIN_SERVICE_KEY` | 32+ random characters, a **different** value from `PLATFORM_GAME_KEY`; the same value goes in the admin's `GAMES` |

Check: `GET https://<undead-legion>.onrender.com/api/status` answers `{ "platform": true, "hub": "<PLATFORM_URL>" }`.
With `platform: false` one of the three platform-mode variables is missing, and the page would run in local mode.

## 3. game-hub

On game-hub's platform service add Undead Legion to `PLATFORM_GAMES` (a JSON array; keep the games already there):

```
PLATFORM_GAMES=[…,{"id":"undead-legion","url":"https://<undead-legion>.onrender.com","key":"<PLATFORM_GAME_KEY>"}]
```

Locally the entry is `{"id":"undead-legion","url":"http://localhost:5178","key":"dev-undead-legion-key-0123456789abcdef"}`
(and `PLATFORM_GAME_KEY` set to that key in Undead Legion's `.env`). Under `npm run dev` the game's API is served on
5178 itself, so it doesn't collide with a local platform on 8787 (`npm start` and compose default to 8787: set `PORT`).

Then, on game-hub's admin service (`game-hub-admin`), add Undead Legion to `GAMES`, keeping the others:

```
{"id":"undead-legion","url":"https://<undead-legion>.onrender.com","key":"<ADMIN_SERVICE_KEY>"}
```

Order: this service first, then `PLATFORM_GAMES`, then `GAMES`. Check: the tile shows PLAY; PLAY
opens Undead Legion as the same player with the same balance; a spin moves the balance by −bet at once, and the
win (if any) is credited at the same moment but only shown, and sent to the hub as `hub:balance`, when the round
has finished playing on screen.

## Rules and odds

The live rules are the V7.2 tables (cap 5,000×, the shared Feature Spin power-up, Buy Feature prices 95 / 248 / 524) (`RULES` in `server/legion-rules.ts`, equal to
`spec/undead-legion-settings.json`) until an admin saves a new set through `PUT /api/admin/rules` (minimum role
`admin`; game-hub's admin has no Undead Legion section yet, so for now with curl: "Changing the rules in production"). Every change is a new revision in the rules history; a spin keeps the rules it was
played under. The measured return of the shipped tables is **94.61%** against the 94.81% V7.2 target (and each Buy Feature about 93.6 to 94.6% of its price) (README, "RTP"); retuning it
is a data change in the rules, not a code change.
The stand-in page `/admin.html` only edits the rules for local mode; in platform mode it shows the JSON to send, but
its fields start from the local rules, so fetch the live ones with `GET /api/admin/rules` before building a `PUT`.

## Changing the rules in production

Until game-hub's admin has an Undead Legion section, the rules are changed with the admin API directly, with the
`ADMIN_SERVICE_KEY` from Render. Always start from the live rules: `PUT` replaces the whole rules object, and needs
the `version` it was read at (a stale one is `409 stale_version`). Don't build the body from the stand-in
`/admin.html`: in platform mode its fields start from the local rules, not the live ones.

```sh
BASE=https://<undead-legion>.onrender.com
H=(-H "x-admin-key: $ADMIN_SERVICE_KEY" -H "x-admin-email: you@example.com" -H "x-admin-role: admin")

# 1. The live rules and their version
curl -s "${H[@]}" "$BASE/api/admin/rules" > live.json

# 2. Change them (here: crit 4.00%, in ppm) and send them back with that version and a note
jq '{ rules: (.rules | .critPpm = 40000), version, note: "Crit 4.00%" }' \
  live.json > put.json
curl -s -X PUT "${H[@]}" -H 'content-type: application/json' --data @put.json "$BASE/api/admin/rules"

# Or switch Buy Feature off. First fetch live.json again (step 1): the PUT above moved the version, and a stale
# version is refused. A buy is then refused with 400 buy_off. BUY goes from a page on its next reload, or when it
# meets a refused buy (buy_off, or price_changed after a price edit: the page refetches the rules and says so); an
# already open page shows BUY until then. A buy whose price the page showed is refused 400 price_changed when the
# prices were edited since (nothing is debited), and the player buys again at the new price.
curl -s "${H[@]}" "$BASE/api/admin/rules" > live.json
jq '{ rules: (.rules | .buyFeature.enabled = false), version, note: "Buy Feature off" }' \
  live.json > put.json
curl -s -X PUT "${H[@]}" -H 'content-type: application/json' --data @put.json "$BASE/api/admin/rules"
```

The reply is the saved rules with the new `version`. Bad rules are `400 bad_rules` with a `problems` list, and
nothing is saved. Spins already played keep the rules they were played under; every change is a new revision in
`GET /api/admin/rules/history`, and `POST /api/admin/rules/history/:id/restore` with `{ "version": <live version> }`
brings an older one back.

## Local production check

`docker compose up --build` runs the built server with its own Postgres on http://localhost:8787. With game-hub's
platform on the host, set `PLATFORM_URL=http://host.docker.internal:5173` and the matching key in `.env`.
The hub origin is then `http://host.docker.internal:5173` (the origin of `PLATFORM_URL`), and the game sends
`frame-ancestors 'self' http://host.docker.internal:5173`. A hub opened at `http://localhost:5173` is a different
origin, so it can't frame the game: for the iframe check, open the hub at `http://host.docker.internal:5173`, the
same origin as `PLATFORM_URL`.
