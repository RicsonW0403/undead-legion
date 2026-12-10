// The Undead Legion round engine (design R1-R12): one spin played from a labelled draw function, with an
// optional event script for the page to animate. Integers only. Every draw goes through `draw`, except the
// reel layout, which uses `opts.reelDraw` and only when recording, so recording never changes the round.
// The worlds live on a stack: the normal world at the bottom, a Feature Spin world pushed on top of it.
import { BP, pickWeighted, scaledMonster, stageOf, tierWeights, type Draw, type Rules } from './legion-rules.ts'
import { layoutReels, type ReelResult } from './reels.ts'

export type World = 'normal' | 'feature'
export interface SoldierView { id: number; type: 0 | 1 | 2; level: 1 | 2 | 3; hp: number; atk: number; hpMult: number; atkMult: number } // mults 100 = none; id counts from 1 per round
export type RoundEvent =
  | { e: 'reels'; world: World; cells: number[] }                      // one 3×3 spin shown (opening, or a Feature Spin soldier's)
  | { e: 'summon'; world: World; soldier: SoldierView; queued: boolean } // queued: waits in the Feature Spin queue
  | { e: 'monster'; world: World; stage: number; tier: number; config: number; hp: number; pay: number; protected: boolean }
  | { e: 'hit'; dmg: number; crit: boolean; monsterHp: number }          // monsterHp after the hit (0 on a kill)
  | { e: 'counter'; dmg: number; soldierHp: number }
  | { e: 'kill'; pay: number; total: number }                           // pay actually added (cap-truncated)
  | { e: 'heal'; amount: number; soldierHp: number }
  | { e: 'gold'; mult: number; extra: number; total: number }
  | { e: 'featureChest'; world: World }                                 // followed by enterFeature (normal) or reels+summon (feature)
  | { e: 'enterFeature'; tier: 1 | 2 | 3 }
  | { e: 'fall'; soldier: number }
  | { e: 'takeover'; soldier: number }
  | { e: 'exitFeature' }
  | { e: 'end'; total: number; normal: number; feature: number; capped: boolean }

/** Totals are in hundredths of the bet. */
export interface RoundResult {
  total: number; normal: number; feature: number; capped: boolean
  opening: ReelResult; kills: number; featureEntries: number; reinforcements: number
  /** null unless recording. */
  events: RoundEvent[] | null
}

/** A soldier in play: its view as summoned, and its current HP. */
interface Soldier { view: SoldierView; hp: number }
/** A monster in play: `hp` is its current HP, `pay` its stage-scaled reward. */
interface Foe { hp: number; pay: number }
/** One world's state. `kills` drives its stage and protection (R4, R5). */
interface WorldState { kind: World; kills: number; soldier: Soldier | null; queue: Soldier[]; monster: Foe | null }

/** Payout in cents: floor(bet × total / 100) (R11). */
export function payoutCents(bet: number, total: number): number {
  return Math.floor(bet * total / 100)
}

/**
 * The protected draw's bp per legal config (reading e): the configs whose scaled HP is at most `atk`, in table
 * order, each weighted by its tier's stage weight (a tier of weight 0 has no legal config). Each gets floor(10000·w/Σw); the leftover bp go one each to
 * the legal configs by ascending scaled pay, then index, cycling until the total is 10,000. Empty when none is legal.
 */
export function protectedWeights(rules: Rules, world: World, stage: number, atk: number): { index: number; bp: number }[] {
  const tiers = tierWeights(rules, stage)
  const legal: { index: number; w: number; pay: number }[] = []
  for (let index = 0; index < rules.monsters[world].length; index++) {
    const m = scaledMonster(rules, world, index, stage)
    const w = tiers[m.tier - 1]
    if (m.hp <= atk && w > 0) legal.push({ index, w, pay: m.pay })
  }
  if (legal.length === 0) return []
  const sum = legal.reduce((s, c) => s + c.w, 0)
  const out = legal.map((c) => ({ index: c.index, bp: Math.floor(BP * c.w / sum) }))
  let left = BP - out.reduce((s, c) => s + c.bp, 0)
  const byPay = legal.map((c, i) => ({ i, pay: c.pay, index: c.index })).sort((a, b) => a.pay - b.pay || a.index - b.index)
  for (let k = 0; left > 0; k = (k + 1) % byPay.length, left--) out[byPay[k].i].bp++
  return out
}

/** Plays one round (one spin). `reelDraw` is required when recording; it lays out the reels and nothing else. */
export function playRound(rules: Rules, draw: Draw, opts: { record?: boolean; reelDraw?: Draw } = {}): RoundResult {
  const record = opts.record === true
  const reelDraw = opts.reelDraw
  if (record && !reelDraw) throw new Error('playRound: reelDraw is required to record')
  const events: RoundEvent[] | null = record ? [] : null
  const emit = (ev: RoundEvent) => { if (events) events.push(ev) }

  const sub = { normal: 0, feature: 0 }
  let total = 0
  let capped = false
  let done = false
  let kills = 0
  let nextId = 1
  const stack: WorldState[] = []

  /** Adds up to `amount` to the round and to `world`'s subtotal, stopping at the cap (R10). Returns what was paid. */
  const pay = (world: World, amount: number): number => {
    const paid = Math.min(amount, rules.maxWin - total)
    total += paid
    sub[world] += paid
    if (total >= rules.maxWin) capped = done = true
    return paid
  }

  // R1: the opening, walked over soldier[type][level], feature[tier], blank.
  const r = draw(BP, 'opening')
  const bands = [...rules.opening.soldier.flat(), ...rules.opening.feature, rules.opening.blank]
  const pick = pickWeighted(bands, r)
  const opening: ReelResult = pick < 9
    ? { kind: 'soldier', type: Math.floor(pick / 3) as 0 | 1 | 2, level: (pick % 3 + 1) as 1 | 2 | 3 }
    : pick < 12 ? { kind: 'feature', tier: (pick - 8) as 1 | 2 | 3 } : { kind: 'blank' }
  if (record) emit({ e: 'reels', world: 'normal', cells: layoutReels(opening, reelDraw!) })

  if (opening.kind === 'soldier') {
    const base = rules.soldiers[opening.type]
    const view: SoldierView = { id: nextId++, type: opening.type, level: opening.level, hp: base.hp, atk: base.atk[opening.level - 1], hpMult: 100, atkMult: 100 }
    stack.push({ kind: 'normal', kills: 0, soldier: { view, hp: view.hp }, queue: [], monster: null })
    emit({ e: 'summon', world: 'normal', soldier: view, queued: false })
  } else if (opening.kind === 'feature') {
    enterFeatureFromOpening(opening.tier)
  } else {
    done = true
  }

  while (!done) {
    const w = stack[stack.length - 1]
    const soldier = w.soldier!
    if (!w.monster) w.monster = spawn(w, soldier)
    const foe = w.monster
    const atk = soldier.view.atk

    // R6: the soldier attacks first; a crit is rolled only when the attack would not kill (reading h).
    let kill = atk >= foe.hp
    let crit = false
    if (!kill && draw(BP, 'crit') < rules.critBp) kill = crit = true
    if (!kill) {
      foe.hp -= atk
      emit({ e: 'hit', dmg: atk, crit: false, monsterHp: foe.hp })
      soldier.hp -= foe.hp
      emit({ e: 'counter', dmg: foe.hp, soldierHp: soldier.hp })
      if (soldier.hp <= 0) soldierFell(w, soldier)
      continue
    }

    // R7: the kill pays, then the chests roll in order heal, gold, Feature Spin; the cap stops everything.
    emit({ e: 'hit', dmg: crit ? foe.hp : atk, crit, monsterHp: 0 })
    w.monster = null
    w.kills++
    kills++
    if (kills > rules.maxWin + 1) throw new Error('round too long')
    const paid = pay(w.kind, foe.pay)
    emit({ e: 'kill', pay: paid, total })
    if (done) break

    if (draw(BP, 'heal') < rules.chests.healBp) {
      const amount = rules.chests.heal[pickWeighted(rules.chests.heal.map((x) => x.weight), draw(BP, 'healAmount'))].value
      soldier.hp += amount
      emit({ e: 'heal', amount, soldierHp: soldier.hp })
    }
    if (draw(BP, 'gold') < rules.chests.goldBp) {
      const mult = rules.chests.gold[pickWeighted(rules.chests.gold.map((x) => x.weight), draw(BP, 'goldMult'))].value
      const extra = pay(w.kind, Math.floor(foe.pay * (mult - 100) / 100))
      emit({ e: 'gold', mult, extra, total })
      if (done) break
    }
    if (draw(BP, 'featureChest') < rules.chests.featureBp) featureChestHit(w)
  }

  emit({ e: 'end', total, normal: sub.normal, feature: sub.feature, capped })
  return { total, normal: sub.normal, feature: sub.feature, capped, opening, kills, featureEntries: 0, reinforcements: 0, events }

  /** R5: a new monster for world `w`, protected while its kills are below the protected count and a config is legal. */
  function spawn(w: WorldState, soldier: Soldier): Foe {
    const stage = stageOf(w.kills, rules.stageLength[w.kind])
    let index = -1
    let isProtected = false
    if (w.kills < rules.protectedKills[w.kind]) {
      const legal = protectedWeights(rules, w.kind, stage, soldier.view.atk)
      if (legal.length > 0) {
        index = legal[pickWeighted(legal.map((x) => x.bp), draw(BP, 'protected'))].index
        isProtected = true
      }
    }
    if (index < 0) {
      const tier = pickWeighted(tierWeights(rules, stage), draw(BP, 'tier')) + 1
      index = (tier - 1) * 5 + draw(5, 'config')
    }
    const m = scaledMonster(rules, w.kind, index, stage)
    emit({ e: 'monster', world: w.kind, stage, tier: m.tier, config: index, hp: m.hp, pay: m.pay, protected: isProtected })
    return { hp: m.hp, pay: m.pay }
  }

  /** The current soldier of `w` died: in the normal world the round ends (R9); in Feature Spin, R8 (Task 4). */
  function soldierFell(w: WorldState, soldier: Soldier): void {
    emit({ e: 'fall', soldier: soldier.view.id })
    w.soldier = null
    if (w.kind === 'normal') done = true
    else featureSoldierFell(w)
  }

  /** The opening drew Feature Spin tier `tier` (R1, R4): no normal world, a fresh Feature Spin world. Task 4. */
  function enterFeatureFromOpening(_tier: 1 | 2 | 3): void {
    throw new Error('feature not implemented')
  }

  /** A Feature Spin chest dropped in `w` (R7.4): enter Feature Spin from the normal world, or add a reinforcement. Task 4. */
  function featureChestHit(_w: WorldState): void {
    throw new Error('feature not implemented')
  }

  /** A Feature Spin soldier died (R8): the next queued soldier takes over, or the world ends (R4). Task 4. */
  function featureSoldierFell(_w: WorldState): void {
    throw new Error('feature not implemented')
  }
}
