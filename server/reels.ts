// The Undead Legion reels (design R13): a 3x3 grid laid out after the round's result is drawn. The result's
// symbol shows 3-5 (L1), 6-8 (L2) or 9 (L3) times, Feature Spin tier T shows T + 2 crystals, and every other
// symbol shows at most twice. Every draw is labelled 'reel'.
import type { Draw } from './legion-rules.ts'

export const SYMBOLS = ['infantry', 'heavyArmour', 'knight', 'crystal', 'skull', 'tombstone'] as const
export type ReelResult =
  | { kind: 'soldier'; type: 0 | 1 | 2; level: 1 | 2 | 3 }
  | { kind: 'feature'; tier: 1 | 2 | 3 }
  | { kind: 'blank' }

const CRYSTAL = 3

/** 9 symbol indexes, row-major, showing `result`. */
export function layoutReels(result: ReelResult, draw: Draw): number[] {
  let main = -1
  let count = 0
  if (result.kind === 'soldier') {
    main = result.type
    count = result.level === 3 ? 9 : result.level === 2 ? 6 + draw(3, 'reel') : 3 + draw(3, 'reel')
  } else if (result.kind === 'feature') {
    main = CRYSTAL
    count = result.tier + 2
  }
  const cells: number[] = []
  const shown = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < count; i++) { cells.push(main); shown[main]++ }
  while (cells.length < 9) {
    const open: number[] = []
    for (let s = 0; s < SYMBOLS.length; s++) if (s !== main && shown[s] < 2) open.push(s)
    const s = open[draw(open.length, 'reel')]
    cells.push(s)
    shown[s]++
  }
  for (let i = 8; i > 0; i--) {
    const j = draw(i + 1, 'reel')
    const t = cells[i]
    cells[i] = cells[j]
    cells[j] = t
  }
  return cells
}

/** The result the cells show; throws `Error('invalid reels')` when they show none. */
export function readReels(cells: number[]): ReelResult {
  const bad = () => new Error('invalid reels')
  if (!Array.isArray(cells) || cells.length !== 9) throw bad()
  const shown = [0, 0, 0, 0, 0, 0]
  for (const c of cells) {
    if (!Number.isInteger(c) || c < 0 || c > 5) throw bad()
    shown[c]++
  }
  const wins = shown.map((n, s) => (n >= 3 ? s : -1)).filter((s) => s >= 0)
  if (wins.length > 1) throw bad()
  if (wins.length === 0) return { kind: 'blank' }
  const s = wins[0]
  const n = shown[s]
  if (s === CRYSTAL) {
    if (n > 5) throw bad()
    return { kind: 'feature', tier: (n - 2) as 1 | 2 | 3 }
  }
  if (s > CRYSTAL) throw bad()
  return { kind: 'soldier', type: s as 0 | 1 | 2, level: n <= 5 ? 1 : n <= 8 ? 2 : 3 }
}
