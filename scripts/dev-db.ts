// A local Postgres for development, nothing to install: `npm run db`, then in another terminal
// put the printed DATABASE_URL in .env and run `npm run dev`. Data is kept in .pg-data/.
// PG_PORT (default 54333) and PG_DATA (default .pg-data) change where it runs. Stop it with Ctrl+C.
// Never point Undead Legion at another game's or game-hub's database.

import EmbeddedPostgres from 'embedded-postgres'
import postgres from 'postgres'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const port = Number(process.env.PG_PORT ?? 54333)
const dir = resolve(root, process.env.PG_DATA ?? '.pg-data')
const pg = new EmbeddedPostgres({ databaseDir: dir, port, user: 'legion', password: 'legion', persistent: true, onLog: () => {} })

if (!existsSync(join(dir, 'PG_VERSION'))) await pg.initialise()
await pg.start()
const admin = postgres(`postgres://legion:legion@localhost:${port}/postgres`, { onnotice: () => {} })
const [exists] = await admin`select 1 from pg_database where datname = 'legion'`
if (!exists) await admin`create database legion`
await admin.end()

console.log(`Postgres is running. Put this in .env:\n\nDATABASE_URL=postgres://legion:legion@localhost:${port}/legion\n\nCtrl+C stops it.`)

const stop = async () => {
  await pg.stop()
  process.exit(0)
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
