// Test draws: forced values per label (falling back to a seeded draw), a log of every label drawn, and QUIET,
// the rules with no chests so random heals and gold never change a test's script.
import { RULES, seededDraw, type Draw, type Label, type Rules } from '../server/legion-rules.ts'

export function forced(plan: Partial<Record<Label, number[]>>, fallback: Draw = seededDraw(1)): Draw & { left(): Partial<Record<Label, number[]>>; log: Label[] } {
  const queues: Partial<Record<Label, number[]>> = {}
  for (const k of Object.keys(plan) as Label[]) queues[k] = plan[k]!.slice()
  const log: Label[] = []
  const draw = (n: number, label: Label) => {
    log.push(label)
    const q = queues[label]
    if (q && q.length > 0) {
      const v = q.shift()!
      if (!Number.isInteger(v) || v < 0 || v >= n) throw new Error(`forced ${label}: ${v} is not below ${n}`)
      return v
    }
    return fallback(n, label)
  }
  const left = () => {
    const out: Partial<Record<Label, number[]>> = {}
    for (const k of Object.keys(queues) as Label[]) if (queues[k]!.length > 0) out[k] = queues[k]!.slice()
    return out
  }
  return Object.assign(draw, { left, log })
}

export const QUIET: Rules = structuredClone(RULES)
QUIET.chests.healBp = 0
QUIET.chests.goldBp = 0
QUIET.chests.featureBp = 0
