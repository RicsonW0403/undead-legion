// The Monte Carlo simulator: plays many rounds, each from its own seed, and reports return with standard errors.
// Floats are allowed here and nowhere else in server/ (the statistics only).
import { playRound } from './engine.ts'
import { PAY_UNIT, seededDraw, type Rules } from './legion-rules.ts'

export interface CapStats { cap: number; rtp: number; rtpNormal: number; rtpFeature: number; se: number; seNormal: number; seFeature: number; capHits: number } // rtp as fractions of the bet
export interface SimStats {
  rounds: number; byCap: CapStats[]                                   // one per cap, same seed = same battle paths
  openings: { soldier: number; feature: number; blank: number }
  featureEntries: { opening: number; chest: number }; reinforcements: number
  kills: { mean: number; max: number }; maxTotal: number; hitRate: number   // hitRate: rounds with total > 0
}

const fmix32 = (h: number): number => {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** The seed of round `i`: a 32-bit mix (murmur3 fmix32) of the run seed and the round index. */
export function roundSeed(seed: number, i: number): number {
  return fmix32(seed ^ fmix32(i + 1)) >>> 0
}

export const DEFAULT_CAPS = [1_000_000, 500_000, 2_000_000]

/**
 * Plays `rounds` rounds under each cap. Round `i` always draws from `seededDraw(roundSeed(seed, i))`, replayed for
 * every cap, so the caps see the same battle paths. The opening, entry and kill statistics come from the first cap.
 */
export function simulate(rules: Rules, rounds: number, seed: number, caps: number[] = DEFAULT_CAPS,
  onRound?: (i: number, totals: number[]) => void): SimStats {
  const variants = caps.map((cap) => ({ ...rules, maxWin: cap }))
  const sum = caps.map(() => 0), sumN = caps.map(() => 0), sumF = caps.map(() => 0), sumSq = caps.map(() => 0)
  const sumSqN = caps.map(() => 0), sumSqF = caps.map(() => 0)
  const hits = caps.map(() => 0)
  const openings = { soldier: 0, feature: 0, blank: 0 }
  const entries = { opening: 0, chest: 0 }
  let reinforcements = 0, killsSum = 0, killsMax = 0, maxTotal = 0, hitRounds = 0
  const totals = caps.map(() => 0)
  for (let i = 0; i < rounds; i++) {
    const s = roundSeed(seed, i)
    for (let c = 0; c < variants.length; c++) {
      const r = playRound(variants[c], seededDraw(s))
      totals[c] = r.total
      sum[c] += r.total; sumN[c] += r.normal; sumF[c] += r.feature
      const t = r.total / PAY_UNIT
      sumSq[c] += t * t
      const tn = r.normal / PAY_UNIT, tf = r.feature / PAY_UNIT
      sumSqN[c] += tn * tn
      sumSqF[c] += tf * tf
      if (r.capped) hits[c]++
      if (c === 0) {
        openings[r.opening.kind]++
        const fromOpening = r.opening.kind === 'feature' ? 1 : 0
        entries.opening += fromOpening
        entries.chest += r.featureEntries - fromOpening
        reinforcements += r.reinforcements
        killsSum += r.kills
        if (r.kills > killsMax) killsMax = r.kills
        if (r.total > maxTotal) maxTotal = r.total
        if (r.total > 0) hitRounds++
      }
    }
    onRound?.(i, totals)
  }
  const se = (sq: number, total: number) => {
    const mean = total / PAY_UNIT / rounds
    return Math.sqrt((rounds > 1 ? Math.max(0, (sq - rounds * mean * mean) / (rounds - 1)) : 0) / rounds)
  }
  const byCap = caps.map((cap, c): CapStats => ({
    cap, rtp: sum[c] / PAY_UNIT / rounds, rtpNormal: sumN[c] / PAY_UNIT / rounds, rtpFeature: sumF[c] / PAY_UNIT / rounds,
    se: se(sumSq[c], sum[c]), seNormal: se(sumSqN[c], sumN[c]), seFeature: se(sumSqF[c], sumF[c]), capHits: hits[c],
  }))
  return { rounds, byCap, openings, featureEntries: entries, reinforcements, kills: { mean: killsSum / rounds, max: killsMax }, maxTotal, hitRate: hitRounds / rounds }
}
