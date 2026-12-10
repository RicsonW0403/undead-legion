// A stand-in for game-hub's platform wallet API (Contract 1 in game-hub's spec,
// /home/pc/orca/projects/game-hub/docs/superpowers/specs/2026-12-09-game-hub-design.md),
// in memory, on a random local port. It follows that contract:
//
//   POST /api/wallet/launch/redeem   { token } → { player: { id, name }, balance }    404 bad_launch (one-time tokens)
//   GET  /api/wallet/players/:id     → { player: { id, name }, balance }              404 no_player
//   POST /api/wallet/debit|credit    { player_id, tx_id, amount, ref } → { balance_after, duplicate }
//
// Idempotent on tx_id: the same details again answer { duplicate: true } with the stored balance_after
// and move nothing; different details are 409 tx_conflict. 400 insufficient_balance is not stored.
// 400 bad_request for a malformed body, 401 bad_game_key without x-game-id undead-legion and the key,
// 415 for a write that isn't JSON.
//
// Outages for tests: failNext (one-shot: 503 before applying, or apply and then drop the reply),
// down (503 until switched off) and refuseNext (one-shot error reply, nothing applied).
//
// Plain Node (no vitest imports): tools/e2e-test.mjs runs it outside the test runner too.

import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export type FakeRoute = 'debit' | 'credit' | 'redeem' | 'player'
export interface FakeMove {
  kind: 'debit' | 'credit'
  txId: string
  amount: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TX_ID = /^[A-Za-z0-9:_-]{1,100}$/
const MAX_AMOUNT = 10 ** 12

class Refusal extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message = code) {
    super(message)
    this.status = status
    this.code = code
  }
}

export async function startFakePlatform(opts: { key?: string } = {}) {
  const key = opts.key ?? `test-legion-key-${randomBytes(16).toString('hex')}`
  const players = new Map<string, { name: string; balance: number }>()
  const launches = new Map<string, string>()
  const txs = new Map<string, { kind: 'debit' | 'credit'; playerId: string; amount: number; balanceAfter: number }>()
  const moves: FakeMove[] = []
  const requests: { method: string; path: string; headers: IncomingMessage['headers']; body?: Record<string, unknown> }[] = []
  const once = new Map<FakeRoute, 'down' | 'lost'>()
  const outage = new Set<FakeRoute>()
  const refusals = new Map<FakeRoute, { status: number; code: string }>()

  const reply = (res: ServerResponse, status: number, value: unknown) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(value))
  }

  async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new Refusal(415, 'unsupported', 'Expected application/json')
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    let v: unknown
    try {
      v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    } catch {
      throw new Refusal(400, 'bad_request', 'Invalid JSON')
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Refusal(400, 'bad_request', 'Expected a JSON object')
    return v as Record<string, unknown>
  }

  function checkGame(req: IncomingMessage) {
    if (req.headers['x-game-id'] !== 'undead-legion' || req.headers['x-game-key'] !== key) throw new Refusal(401, 'bad_game_key', 'Unknown game or wrong key')
  }

  function routeOf(method: string, path: string): FakeRoute | null {
    if (method === 'POST' && path === '/api/wallet/launch/redeem') return 'redeem'
    if (method === 'POST' && path === '/api/wallet/debit') return 'debit'
    if (method === 'POST' && path === '/api/wallet/credit') return 'credit'
    if (method === 'GET' && /^\/api\/wallet\/players\/[^/]+$/.test(path)) return 'player'
    return null
  }

  function move(kind: 'debit' | 'credit', b: Record<string, unknown>) {
    if (typeof b.player_id !== 'string' || !UUID.test(b.player_id)) throw new Refusal(400, 'bad_request', 'player_id must be a player id')
    if (typeof b.tx_id !== 'string' || !TX_ID.test(b.tx_id)) throw new Refusal(400, 'bad_request', 'tx_id must be 1-100 letters, digits, ":", "_" or "-"')
    if (typeof b.amount !== 'number' || !Number.isInteger(b.amount) || b.amount < 1 || b.amount > MAX_AMOUNT) {
      throw new Refusal(400, 'bad_request', `amount must be a whole number of cents from 1 to ${MAX_AMOUNT}`)
    }
    const ref = b.ref ?? ''
    if (typeof ref !== 'string' || ref.length > 100) throw new Refusal(400, 'bad_request', 'ref must be text of at most 100 characters')
    const playerId = b.player_id.toLowerCase()
    const seen = txs.get(b.tx_id)
    if (seen) {
      if (seen.kind !== kind || seen.playerId !== playerId || seen.amount !== b.amount) throw new Refusal(409, 'tx_conflict', `Transaction ${b.tx_id} was already made with different details`)
      return { balance_after: seen.balanceAfter, duplicate: true }
    }
    const p = players.get(playerId)
    if (!p) throw new Refusal(404, 'no_player', 'No such player')
    const next = p.balance + (kind === 'debit' ? -b.amount : b.amount)
    if (next < 0) throw new Refusal(400, 'insufficient_balance', 'Insufficient balance')
    p.balance = next
    txs.set(b.tx_id, { kind, playerId, amount: b.amount, balanceAfter: next })
    moves.push({ kind, txId: b.tx_id, amount: b.amount })
    return { balance_after: next, duplicate: false }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const method = req.method ?? 'GET'
    const path = new URL(req.url ?? '/', 'http://x').pathname
    const entry: (typeof requests)[number] = { method, path, headers: req.headers }
    requests.push(entry)
    const route = routeOf(method, path)
    if (!route) return reply(res, 404, { error: 'Not found' })
    if (outage.has(route) || once.get(route) === 'down') {
      once.delete(route)
      return reply(res, 503, { error: 'Service unavailable' })
    }
    const refusal = refusals.get(route)
    if (refusal) {
      refusals.delete(route)
      return reply(res, refusal.status, { error: refusal.code, code: refusal.code })
    }
    checkGame(req)
    let out: unknown
    if (route === 'redeem') {
      const b = (entry.body = await body(req))
      const playerId = typeof b.token === 'string' ? launches.get(b.token) : undefined
      if (!playerId) throw new Refusal(404, 'bad_launch', 'This launch link is not valid (used, expired or for another game)')
      launches.delete(b.token as string)
      const p = players.get(playerId)!
      out = { player: { id: playerId, name: p.name }, balance: p.balance }
    } else if (route === 'player') {
      const id = decodeURIComponent(path.split('/').pop()!).toLowerCase()
      const p = UUID.test(id) ? players.get(id) : undefined
      if (!p) throw new Refusal(404, 'no_player', 'No such player')
      out = { player: { id, name: p.name }, balance: p.balance }
    } else {
      out = move(route, (entry.body = await body(req)))
    }
    if (once.get(route) === 'lost') {
      // applied, but the reply never arrives
      once.delete(route)
      req.socket.destroy()
      return
    }
    reply(res, 200, out)
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (err instanceof Refusal) reply(res, err.status, { error: err.message, code: err.code })
      else reply(res, 500, { error: String(err) })
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    url,
    key,
    moves,
    /** Every request received, for checking what the game sent. */
    requests,
    addPlayer(balance: number, name = 'Player'): string {
      const id = randomUUID()
      players.set(id, { name, balance })
      return id
    },
    /** A one-time launch token for the player. */
    launch(playerId: string): string {
      const token = randomBytes(24).toString('base64url')
      launches.set(token, playerId)
      return token
    },
    balance(id: string): number {
      const p = players.get(id)
      if (!p) throw new Error(`no player ${id}`)
      return p.balance
    },
    /** One-shot. down: 503 before applying; lost: apply, then drop the reply (destroy the socket). */
    failNext(route: FakeRoute, how: 'down' | 'lost') {
      once.set(route, how)
    },
    /** 503 on every call to the route until switched off. */
    down(route: FakeRoute, on: boolean) {
      if (on) outage.add(route)
      else outage.delete(route)
    },
    /** One-shot error reply with this status and code; nothing is applied. */
    refuseNext(route: 'debit' | 'credit', status: number, code: string) {
      refusals.set(route, { status, code })
    },
    async close() {
      server.closeAllConnections()
      await new Promise((r) => server.close(r))
    },
  }
}

export type FakePlatform = Awaited<ReturnType<typeof startFakePlatform>>
