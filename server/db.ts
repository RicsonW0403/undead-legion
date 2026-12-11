// Postgres connection and tables (adapted from ballrace's server/db.ts). Every table starts with
// legion_, so the game can share a database with anything else. Tables are created on start
// (create ... if not exists).

import postgres from 'postgres'

export type Sql = postgres.Sql
/** A connection or the handle of the transaction a query must run in. */
export type Tx = postgres.Sql | postgres.TransactionSql

/**
 * The connection string to use: the direct one when both are set. `neon env pull` writes
 * DATABASE_URL (pooled, "-pooler" host) and DATABASE_URL_UNPOOLED (direct). This is one
 * long-running server with a small pool that takes advisory locks, which a transaction
 * pooler (PgBouncer) would break.
 */
export function databaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || undefined
}

export function connect(url: string, opts: { max?: number } = {}): Sql {
  const local = /@(localhost|127\.0\.0\.1|db|postgres)(:\d+)?\//.test(url)
  return postgres(url, {
    max: opts.max ?? 10,
    connect_timeout: 15,
    // TLS for hosted databases (Neon requires it): the URL's sslmode if it has one, else required; off locally.
    // The key must be left out to use the URL's sslmode: postgres.js takes any `ssl` key, even undefined,
    // over the URL (and undefined means no TLS, which Neon refuses).
    ...(/sslmode=/.test(url) && !local ? {} : { ssl: local || /sslmode=disable/.test(url) ? false : ('require' as const) }),
    onnotice: () => {},
    // bigint columns, counts and sums come back as numbers (all well below 2^53) instead of strings
    types: {
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  })
}

export async function migrate(sql: Sql) {
  // Two server instances starting together must not create the same table at the same time.
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('legion_schema'))`
    // A player as the platform knows them: the id is the platform's player id.
    await tx`
      create table if not exists legion_players (
        id uuid primary key,
        name text not null,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now()
      )`
    // Game sessions: the token is only stored hashed. A new launch deletes the player's older ones.
    await tx`
      create table if not exists legion_logins (
        token_hash text primary key,
        player_id uuid not null references legion_players(id) on delete cascade,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      )`
    await tx`create index if not exists legion_logins_player on legion_logins (player_id)`
    // The V6.1 tables are new (…_v2): the V5.9 legion_spins and legion_rules_revisions are left as they are, never read
    // and never dropped, because V5.9 snapshots and revisions are not V6.1 rules. Every index name is new too (index
    // names are schema-global, so one shared with an old table would be skipped by `if not exists`).
    // A spin: debiting → paying → settled, debiting → settled (payout 0), or debiting → void. `rules` is the
    // snapshot of what the spin was played with: the Rules plus revisionId. The round is played after the debit.
    // The spin's wallet tx ids are bet:<tx_ref> and win:<tx_ref>: random, so a reset or restored database can't reuse one.
    // `buy` is the Buy Feature tier (null for a spin); `cost` is what the debit takes, in cents, fixed at insert
    // (bet for a spin, bet × the tier's price for a buy), and what a refund pays back.
    // A round the engine could not play (or an old snapshot) is refunded: events [], payout = cost, refunded true.
    await tx`
      create table if not exists legion_spins_v2 (
        id bigserial primary key,
        player_id uuid not null references legion_players(id),
        key text not null,
        tx_ref text not null default replace(gen_random_uuid()::text, '-', ''),
        bet integer not null,
        buy smallint check (buy is null or buy between 1 and 3),
        cost bigint not null,
        rules jsonb not null,
        opening jsonb,
        total integer not null default 0,
        normal integer not null default 0,
        feature integer not null default 0,
        capped boolean not null default false,
        kills integer not null default 0,
        payout bigint not null default 0,
        events jsonb,
        status text not null default 'debiting' check (status in ('debiting', 'paying', 'settled', 'void')),
        refunded boolean not null default false,
        seen_at timestamptz,
        created_at timestamptz not null default now(),
        unique (player_id, key)
      )`
    await tx`create index if not exists legion_spins_v2_player_id on legion_spins_v2 (player_id, id desc)`
    // the sweep looks only at spins still waiting on the wallet
    await tx`create index if not exists legion_spins_v2_open on legion_spins_v2 (status) where status in ('debiting', 'paying')`
    await tx`
      create table if not exists legion_rules_revisions_v2 (
        id bigserial primary key,
        version integer not null unique,
        rules jsonb not null,
        note text,
        saved_by text not null,
        created_at timestamptz not null default now()
      )`
  })
}
