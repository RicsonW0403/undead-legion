// The live rules and their history. Every save is a new row in legion_rules_revisions_v2 with the next
// version number; the newest row is live. With none saved, the defaults (RULES) are live as version 0. When the
// newest row's rules fail checkRules (a revision from before the rules changed shape), the defaults are live too,
// at that row's version (so a save based on it is not stale) and with no revisionId.
// New spins use the live rules; a spin keeps the snapshot it was played with.

import type { Sql } from './db.ts'
import { HttpError } from './http.ts'
import { checkRules, RULES, type Rules } from './legion-rules.ts'

export interface LiveRules {
  rules: Rules
  version: number
  /** Epoch ms of the save, null for the defaults. */
  updatedAt: number | null
  revisionId: number | null
}

export interface RulesRevision {
  id: number
  version: number
  note: string | null
  savedBy: string
  createdAt: number
  rules: Rules
}

/** Exactly the Rules fields, for checked rules (anything else a caller sent is dropped). */
function clean(r: Rules): Rules {
  const { schema, maxWin, betSteps, opening, soldiers, featureSoldiers, featureTierFromChest, critPpm, protectedKills, stageLength, stageWeights, growth, streak, monsters, chests, buyFeature, boss, revival } = r
  return structuredClone({ schema, maxWin, betSteps, opening, soldiers, featureSoldiers, featureTierFromChest, critPpm, protectedKills, stageLength, stageWeights, growth, streak, monsters, chests, buyFeature, boss, revival })
}

export type RulesStore = ReturnType<typeof createRulesStore>

export function createRulesStore(sql: Sql) {
  type Row = { id: number; version: number; rules: Rules; note: string | null; saved_by: string; created_at: Date }
  const live = (row: Row | undefined): LiveRules => {
    if (!row) return { rules: structuredClone(RULES), version: 0, updatedAt: null, revisionId: null }
    if (checkRules(row.rules).length) return { rules: structuredClone(RULES), version: row.version, updatedAt: row.created_at.getTime(), revisionId: null }
    return { rules: row.rules, version: row.version, updatedAt: row.created_at.getTime(), revisionId: row.id }
  }

  const store = {
    async live(): Promise<LiveRules> {
      const [row] = await sql<Row[]>`select * from legion_rules_revisions_v2 order by version desc limit 1`
      return live(row)
    },

    /** Save rules as the next version. 400 { problems } when checkRules refuses them; 409 stale_version when `version` isn't the live one. */
    async save(rules: Rules, version: number, by: string, note?: string): Promise<LiveRules> {
      const problems = checkRules(rules)
      if (problems.length) throw new HttpError(400, `These rules can't be used: ${problems[0]}`, 'bad_rules', { problems })
      if (!Number.isInteger(version)) throw new HttpError(400, 'version must be the version the change was made from')
      const saved = clean(rules)
      return sql.begin(async (tx) => {
        // one save at a time; the unique version is a second guard
        await tx`select pg_advisory_xact_lock(hashtext('legion_rules'))`
        const [latest] = await tx<{ version: number }[]>`select version from legion_rules_revisions_v2 order by version desc limit 1`
        if ((latest?.version ?? 0) !== version) {
          throw new HttpError(409, 'The rules were changed by someone else. Reload and try again.', 'stale_version')
        }
        const [row] = await tx<Row[]>`
          insert into legion_rules_revisions_v2 (version, rules, note, saved_by)
          values (${version + 1}, ${tx.json(saved as never)}, ${note?.trim().slice(0, 200) || null}, ${by})
          returning *`
        return live(row)
      })
    },

    async history(limit = 100): Promise<RulesRevision[]> {
      const rows = await sql<Row[]>`select * from legion_rules_revisions_v2 order by version desc limit ${limit}`
      return rows.map((r) => ({ id: r.id, version: r.version, note: r.note, savedBy: r.saved_by, createdAt: r.created_at.getTime(), rules: r.rules }))
    },

    /** Make an earlier revision's rules live again, as a new version. 404 when there's no such revision. */
    async restore(id: number, version: number, by: string): Promise<LiveRules> {
      const [row] = await sql<Row[]>`select * from legion_rules_revisions_v2 where id = ${id}`
      if (!row) throw new HttpError(404, 'No such version', 'no_version')
      return store.save(row.rules, version, by, `Restored version ${row.version}`)
    },
  }
  return store
}
