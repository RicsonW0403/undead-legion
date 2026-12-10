// The admin API, for the hub's Medusa admin (Contract 3 of the game-hub spec). Every route is listed in
// ROUTES with the least role it needs; anything not listed is a 404. The hub (server to server) sends
//
//   x-admin-key:   ADMIN_SERVICE_KEY
//   x-admin-email: the person it acts for
//   x-admin-role:  owner | admin | viewer (trusted: the hub has already checked it)
//
// There is no admin table here and no team routes. With no ADMIN_SERVICE_KEY configured every
// /api/admin/* path is a 404, so nothing says which routes exist.
// Errors, exactly as game-hub's apps/platform/server/admin-auth.ts (requireAdmin): 401 bad_admin_key (missing or
// wrong key); 401 bad_admin (x-admin-email missing, empty or over 200 characters, or x-admin-role missing or
// unknown); 403 forbidden (the route needs a higher role: viewer < admin < owner). The email is what saved_by
// records, so it is bounded too.
// Requests carrying the key are not rate limited (app.ts).
//
//   GET  /api/admin/me                         { email, role }                                    viewer
//   GET  /api/admin/rules                      { rules, defaults, version, updatedAt }   viewer (no expected return: RTP has no closed form)
//   PUT  /api/admin/rules                      { rules, version, note? } → as GET                  admin
//                                              400 { error, code: bad_rules, problems: string[] }; 409 stale_version
//   (a write without an integer version: 400 bad_request)
//   GET  /api/admin/rules/history              { history: [{ id, version, note, saved_by, created_at, rules }] }   viewer
//   POST /api/admin/rules/history/:id/restore  { version } → as GET (saved as a new version)      admin
//
// Rules are Rules from legion-rules.ts; the store checks them (checkRules).

import type { IncomingMessage, ServerResponse } from 'node:http'
import { HttpError, hasServiceKey, match, readJson, requireJson, send } from './http.ts'
import { RULES, type Rules } from './legion-rules.ts'
import type { LiveRules, RulesStore } from './rules-store.ts'

export type Role = 'owner' | 'admin' | 'viewer'
const RANK: Record<Role, number> = { viewer: 0, admin: 1, owner: 2 }
const isRole = (v: unknown): v is Role => typeof v === 'string' && Object.hasOwn(RANK, v)
/** The longest x-admin-email taken (as game-hub's admin-auth.ts). */
export const MAX_EMAIL = 200
export const atLeast = (role: Role, min: Role) => RANK[role] >= RANK[min]

export interface AdminApiOptions {
  rules: RulesStore
  /** ADMIN_SERVICE_KEY. Unset: every admin request is 404. */
  serviceKey?: string
}

type Caller = { email: string; role: Role }
type Ctx = { req: IncomingMessage; params: Record<string, string>; url: URL; admin: Caller }
type Route = { method: string; pattern: string; role: Role; run: (c: Ctx) => Promise<unknown> }

function numId(raw: string): number {
  if (!/^\d{1,9}$/.test(raw)) throw new HttpError(404, 'Not found')
  return Number(raw)
}

const rulesReply = (s: LiveRules) => ({ rules: s.rules, defaults: RULES, version: s.version, updatedAt: s.updatedAt })

const needVersion = (b: Record<string, unknown>) => {
  if (typeof b.version !== 'number' || !Number.isInteger(b.version)) throw new HttpError(400, 'version is required', 'bad_request')
  return b.version
}

export function createAdminApi(opts: AdminApiOptions) {
  const { rules } = opts

  const ROUTES: Route[] = [
    { method: 'GET', pattern: '/api/admin/me', role: 'viewer', run: async ({ admin }) => ({ email: admin.email, role: admin.role }) },
    { method: 'GET', pattern: '/api/admin/rules', role: 'viewer', run: async () => rulesReply(await rules.live()) },
    {
      method: 'PUT', pattern: '/api/admin/rules', role: 'admin',
      run: async ({ req, admin }) => {
        const b = await readJson(req, 64_000)
        const version = needVersion(b)
        const note = typeof b.note === 'string' && b.note.trim() ? b.note.trim() : 'Changed the rules'
        return rulesReply(await rules.save(b.rules as Rules, version, admin.email, note))
      },
    },
    {
      method: 'GET', pattern: '/api/admin/rules/history', role: 'viewer',
      run: async () => ({
        history: (await rules.history(100)).map((r) => ({ id: r.id, version: r.version, note: r.note, saved_by: r.savedBy, created_at: r.createdAt, rules: r.rules })),
      }),
    },
    {
      method: 'POST', pattern: '/api/admin/rules/history/:id/restore', role: 'admin',
      run: async ({ req, params, admin }) => {
        const id = numId(params.id)
        const b = await readJson(req, 2_000)
        return rulesReply(await rules.restore(id, needVersion(b), admin.email))
      },
    },
  ]

  /** Who a request acts as, and whether that role may use the route (game-hub's requireAdmin). */
  function requireAdmin(req: IncomingMessage, min: Role): Caller {
    if (!hasServiceKey(req, opts.serviceKey)) throw new HttpError(401, 'Missing or wrong admin key', 'bad_admin_key')
    const raw = req.headers['x-admin-email']
    const email = typeof raw === 'string' ? raw.trim() : ''
    const role = req.headers['x-admin-role']
    if (!email || email.length > MAX_EMAIL || !isRole(role)) throw new HttpError(401, 'x-admin-email and a valid x-admin-role are required', 'bad_admin')
    if (!atLeast(role, min)) throw new HttpError(403, `This needs the ${min} role`, 'forbidden')
    return { email, role }
  }

  /** Returns true when the request was handled. */
  async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname
    if (!path.startsWith('/api/admin/')) return false
    // No key configured: the admin API doesn't exist.
    if (!opts.serviceKey) throw new HttpError(404, 'Not found')
    const method = req.method ?? 'GET'
    requireJson(req)
    for (const route of ROUTES) {
      if (route.method !== method) continue
      const params = match(route.pattern, path)
      if (!params) continue
      const admin = requireAdmin(req, route.role)
      return send(res, 200, await route.run({ req, params, url, admin })), true
    }
    // Default deny: an unknown admin path is a 404 whether or not the caller has the key.
    throw new HttpError(404, 'Not found')
  }

  return { handle, routes: ROUTES.map(({ method, pattern, role }) => ({ method, pattern, role })) }
}
