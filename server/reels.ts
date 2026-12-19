// The Undead Legion reels (design R13): a 3x3 grid laid out after the round's result is drawn. The result's
// symbol shows 3-5 (L1), 6-8 (L2) or 9 (L3) times, Feature Spin tier T shows T + 2 crystals, and every other
// symbol shows at most twice. Every draw is labelled 'reel'. A winning board, a soldier's (decision 11) or a Feature
// Spin's (the owner, 2026-12-19), always shows at least one full line (row, column or diagonal) of its symbol; the layout
// picks the line first, then fills the other six cells. The result is drawn before the layout, so the line changes no odds.
import type { Draw } from './legion-rules.ts'

export const SYMBOLS = ['infantry', 'heavyArmour', 'knight', 'crystal', 'skull', 'tombstone'] as const
export type ReelResult =
  | { kind: 'soldier'; type: 0 | 1 | 2; level: 1 | 2 | 3 }
  | { kind: 'feature'; tier: 1 | 2 | 3 }
  | { kind: 'blank' }

const CRYSTAL = 3

/** The 8 lines of the 3x3 board, as row-major cell indexes: three rows, three columns, two diagonals. */
export const LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6],
]

/** The indexes into LINES whose three cells all show `sym`, ascending. */
export function linesOf(cells: number[], sym: number): number[] {
  const out: number[] = []
  LINES.forEach((l, i) => { if (cells[l[0]] === sym && cells[l[1]] === sym && cells[l[2]] === sym) out.push(i) })
  return out
}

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
  const won = main >= 0
  const cells: number[] = []
  const shown = [0, 0, 0, 0, 0, 0]
  const line = won ? draw(8, 'reel') : -1
  for (let i = 0; i < (won ? count - 3 : count); i++) { cells.push(main); shown[main]++ }
  while (cells.length < (won ? 6 : 9)) {
    const open: number[] = []
    for (let s = 0; s < SYMBOLS.length; s++) if (s !== main && shown[s] < 2) open.push(s)
    const s = open[draw(open.length, 'reel')]
    cells.push(s)
    shown[s]++
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = draw(i + 1, 'reel')
    const t = cells[i]
    cells[i] = cells[j]
    cells[j] = t
  }
  if (!won) return cells
  const board: number[] = new Array(9).fill(-1)
  for (const c of LINES[line]) board[c] = main
  let k = 0
  for (let c = 0; c < 9; c++) if (board[c] < 0) board[c] = cells[k++]
  return board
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
  if (linesOf(cells, s).length === 0) throw bad()
  if (s === CRYSTAL) {
    if (n > 5) throw bad()
    return { kind: 'feature', tier: (n - 2) as 1 | 2 | 3 }
  }
  if (s > CRYSTAL) throw bad()
  return { kind: 'soldier', type: s as 0 | 1 | 2, level: n <= 5 ? 1 : n <= 8 ? 2 : 3 }
}
