// The Undead Legion round engine (design R1-R12): one spin played from a labelled draw function, with an
// optional event script for the page to animate. Integers only. Every draw goes through `draw`, except the
// reel layout, which uses `opts.reelDraw` and only when recording, so recording never changes the round.
// The worlds live on a stack: the normal world at the bottom (absent when the round opened on Feature Spin),
// a Feature Spin world pushed on top of it. Only the top world plays; popping it resumes the one below.
import { MAX_EXCHANGES, PAY_UNIT, PPM, pickWeighted, roundHalfUp, scaledMonster, stageOf, tierWeights, type Draw, type Rules } from './legion-rules.ts'
import { layoutReels, type ReelResult } from './reels.ts'

export type World = 'normal' | 'feature'
export interface SoldierView { id: number; type: 0 | 1 | 2; level: 1 | 2 | 3; hp: number; atk: number; hpMult: number; atkMult: number; strength: number; revived: boolean } // mults and strength 100 = none; hp and atk are final; id counts from 1 per round
export type RoundEvent =
  | { e: 'reels'; world: World; cells: number[] }                      // the opening's 3×3 spin shown
  | { e: 'summon'; world: World; soldier: SoldierView; queued: boolean } // queued: waits in the Feature Spin queue
  | { e: 'monster'; world: World; stage: number; tier: number; config: number; hp: number; pay: number; protected: boolean }
  | { e: 'hit'; dmg: number; crit: boolean; monsterHp: number }          // monsterHp after the hit (0 on a kill)
  | { e: 'counter'; dmg: number; soldierHp: number }
  | { e: 'kill'; pay: number; total: number; streak: number; mult: number } // pay actually added (cap-truncated); streak: the soldier's kill count, mult: the streak multiplier in hundredths
  | { e: 'heal'; amount: number; soldierHp: number }
  | { e: 'gold'; mult: number; extra: number; total: number }
  | { e: 'featureChest'; world: World }                                 // followed by enterFeature (normal) or a queued summon (feature)
  | { e: 'enterFeature'; tier: 1 | 2 | 3 }
  | { e: 'legion'; tier: 1 | 2 | 3; count: number; strength: number }    // right after enterFeature: the coffins; strength in hundredths
  | { e: 'fall'; soldier: number }
  | { e: 'takeover'; soldier: number }
  | { e: 'exitFeature' }
  | { e: 'end'; total: number; normal: number; feature: number; capped: boolean; spent: number } // spent: the round's cost in pay units

/** Totals are in pay units (PAY_UNIT = one bet). */
export interface RoundResult {
  total: number; normal: number; feature: number; capped: boolean
  /** The bought Feature Spin tier, or null for a spin. */
  buy: 1 | 2 | 3 | null
  opening: ReelResult; kills: number; featureEntries: number; reinforcements: number
  /** null unless recording. */
  events: RoundEvent[] | null
}

/** A soldier in play: its view as summoned, its current HP and its own kill count (the streak). */
interface Soldier { view: SoldierView; hp: number; kills: number }
/** A monster in play: `hp` is its current HP, `pay` its stage-scaled reward. */
interface Foe { hp: number; pay: number }
/** One world's state. `kills` drives its stage and protection (R4, R5). */
interface WorldState { kind: World; tier: 1 | 2 | 3; kills: number; soldier: Soldier | null; queue: Soldier[]; monster: Foe | null }

export { MAX_EXCHANGES }

/** Payout in cents: floor(bet × total / PAY_UNIT) (R11), exact in BigInt. */
export function payoutCents(bet: number, total: number): number {
  return Number(BigInt(bet) * BigInt(total) / BigInt(PAY_UNIT))
}

/**
 * The protected draw's ppm per legal config (reading e): the configs whose scaled HP is at most `atk`, in table
 * order, each weighted by its tier's stage weight (a tier of weight 0 has no legal config). Each gets floor(1,000,000·w/Σw); the leftover ppm go one each to
 * the legal configs by ascending scaled pay, then index, cycling until the total is 1,000,000. Empty when none is legal.
 */
export function protectedWeights(rules: Rules, world: World, stage: number, atk: number): { index: number; ppm: number }[] {
  const tiers = tierWeights(rules, stage)
  const legal: { index: number; w: number; pay: number }[] = []
  for (let index = 0; index < rules.monsters[world].length; index++) {
    const m = scaledMonster(rules, world, index, stage)
    const w = tiers[m.tier - 1]
    if (m.hp <= atk && w > 0) legal.push({ index, w, pay: m.pay })
  }
  if (legal.length === 0) return []
  const sum = legal.reduce((s, c) => s + c.w, 0)
  const out = legal.map((c) => ({ index: c.index, ppm: Math.floor(PPM * c.w / sum) }))
  let left = PPM - out.reduce((s, c) => s + c.ppm, 0)
  const byPay = legal.map((c, i) => ({ i, pay: c.pay, index: c.index })).sort((a, b) => a.pay - b.pay || a.index - b.index)
  for (let k = 0; left > 0; k = (k + 1) % byPay.length, left--) out[byPay[k].i].ppm++
  return out
}

/** Plays one round (one spin). `reelDraw` is required when recording; it lays out the reels and nothing else. */
export function playRound(rules: Rules, draw: Draw, opts: { record?: boolean; reelDraw?: Draw; buy?: 1 | 2 | 3 } = {}): RoundResult {
  const record = opts.record === true
  const reelDraw = opts.reelDraw
  const buy = opts.buy ?? null
  if (record && !reelDraw) throw new Error('playRound: reelDraw is required to record')
  const events: RoundEvent[] | null = record ? [] : null
  const emit = (ev: RoundEvent) => { if (events) events.push(ev) }

  const spent = buy === null ? PAY_UNIT : rules.buyFeature.price[buy - 1] * PAY_UNIT
  const sub = { normal: 0, feature: 0 }
  let total = 0
  let capped = false
  let done = false
  let kills = 0
  let nextId = 1
  let featureEntries = 0
  let reinforcements = 0
  const stack: WorldState[] = []

  /** Adds up to `amount` to the round and to `world`'s subtotal, stopping at the cap (R10). Returns what was paid. */
  const pay = (world: World, amount: number): number => {
    const paid = Math.min(amount, rules.maxWin * 100 - total)
    total += paid
    sub[world] += paid
    if (total >= rules.maxWin * 100) capped = done = true
    return paid
  }

  // R1: the opening, walked over soldier[type][level], feature[tier], blank.
  // A buy of tier T skips the draw: the opening is Feature Spin tier T.
  let opening: ReelResult
  if (buy !== null) opening = { kind: 'feature', tier: buy }
  else {
    const pick = pickWeighted([...rules.opening.soldier.flat(), ...rules.opening.feature, rules.opening.blank], draw(PPM, 'opening'))
    opening = pick < 9
      ? { kind: 'soldier', type: Math.floor(pick / 3) as 0 | 1 | 2, level: (pick % 3 + 1) as 1 | 2 | 3 }
      : pick < 12 ? { kind: 'feature', tier: (pick - 8) as 1 | 2 | 3 } : { kind: 'blank' }
  }
  if (record) emit({ e: 'reels', world: 'normal', cells: layoutReels(opening, reelDraw!) })

  if (opening.kind === 'soldier') {
    const base = rules.soldiers[opening.type]
    const view: SoldierView = { id: nextId++, type: opening.type, level: opening.level, hp: base.hp, atk: base.atk[opening.level - 1], hpMult: 100, atkMult: 100, strength: 100, revived: false }
    stack.push({ kind: 'normal', tier: 1, kills: 0, soldier: { view, hp: view.hp, kills: 0 }, queue: [], monster: null })
    emit({ e: 'summon', world: 'normal', soldier: view, queued: false })
  } else if (opening.kind === 'feature') {
    enterFeatureFromOpening(opening.tier)
  } else {
    done = true
  }

  let exchanges = 0
  while (!done) {
    // Backstop for rules that slipped past checkRules: a fight no one can win must not run forever.
    if (++exchanges > MAX_EXCHANGES) throw new Error('round too long')
    const w = stack[stack.length - 1]
    const soldier = w.soldier!
    if (!w.monster) w.monster = spawn(w, soldier)
    const foe = w.monster
    const atk = soldier.view.atk

    // R6: the soldier attacks first; a crit is rolled only when the attack would not kill (reading h).
    let kill = atk >= foe.hp
    let crit = false
    if (!kill && draw(PPM, 'crit') < rules.critPpm) kill = crit = true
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
    soldier.kills++
    const streakMult = rules.streak[Math.min(soldier.kills, rules.streak.length) - 1]
    const amount = foe.pay * streakMult
    const paid = pay(w.kind, amount)
    emit({ e: 'kill', pay: paid, total, streak: soldier.kills, mult: streakMult })
    if (done) break

    if (draw(PPM, 'heal') < rules.chests.healPpm) {
      const amount = rules.chests.heal[pickWeighted(rules.chests.heal.map((x) => x.weight), draw(PPM, 'healAmount'))].value
      soldier.hp += amount
      emit({ e: 'heal', amount, soldierHp: soldier.hp })
    }
    if (draw(PPM, 'gold') < rules.chests.goldPpm) {
      const mult = rules.chests.gold[pickWeighted(rules.chests.gold.map((x) => x.weight), draw(PPM, 'goldMult'))].value
      const extra = pay(w.kind, amount * (mult - 100) / 100)
      emit({ e: 'gold', mult, extra, total })
      if (done) break
    }
    if (draw(PPM, 'featureChest') < rules.chests.featurePpm[w.kind]) featureChestHit(w)
  }

  emit({ e: 'end', total, normal: sub.normal, feature: sub.feature, capped, spent })
  return { total, normal: sub.normal, feature: sub.feature, capped, buy, opening, kills, featureEntries, reinforcements, events }

  /** R5: a new monster for world `w`, protected while its kills are below the protected count and a config is legal. */
  function spawn(w: WorldState, soldier: Soldier): Foe {
    const stage = stageOf(w.kills, rules.stageLength[w.kind])
    let index = -1
    let isProtected = false
    if (w.kills < rules.protectedKills[w.kind]) {
      const legal = protectedWeights(rules, w.kind, stage, soldier.view.atk)
      if (legal.length > 0) {
        index = legal[pickWeighted(legal.map((x) => x.ppm), draw(PPM, 'protected'))].index
        isProtected = true
      }
    }
    if (index < 0) {
      const tier = pickWeighted(tierWeights(rules, stage), draw(PPM, 'tier')) + 1
      index = (tier - 1) * 5 + draw(5, 'config')
    }
    const m = scaledMonster(rules, w.kind, index, stage)
    emit({ e: 'monster', world: w.kind, stage, tier: m.tier, config: index, hp: m.hp, pay: m.pay * 100, protected: isProtected })
    return { hp: m.hp, pay: m.pay }
  }

  /** The current soldier of `w` died: in the normal world the round ends (R9); in Feature Spin, R8. */
  function soldierFell(w: WorldState, soldier: Soldier): void {
    emit({ e: 'fall', soldier: soldier.view.id })
    w.soldier = null
    if (w.kind === 'normal') done = true
    else featureSoldierFell(w)
  }

  /** The opening drew Feature Spin tier `tier` (R1, R4): no normal world, so the round ends with this world. */
  function enterFeatureFromOpening(tier: 1 | 2 | 3): void {
    enterFeature(tier)
  }

  /**
   * A Feature Spin chest dropped in `w` (R7.4). In the normal world it draws a tier and enters Feature Spin over the
   * paused normal world, whose monster is already dead. In Feature Spin it queues one reinforcement, with no tier draw.
   */
  function featureChestHit(w: WorldState): void {
    emit({ e: 'featureChest', world: w.kind })
    if (w.kind === 'normal') {
      enterFeature((pickWeighted(rules.featureTierFromChest, draw(PPM, 'featureTier')) + 1) as 1 | 2 | 3)
    } else {
      w.queue.push(summonFeatureSoldier(true, w.tier, 100))
      reinforcements++
    }
  }

  /** R4: a fresh Feature Spin world (kills 0) of tier T on top of the stack: N soldiers drawn from the tier's count, each with its Legion Strength, the first fighting. */
  function enterFeature(tier: 1 | 2 | 3): void {
    featureEntries++
    emit({ e: 'enterFeature', tier })
    const count = pickWeighted(rules.featureSoldiers.count[tier - 1], draw(PPM, 'soldierCount')) + 1
    const strength = rules.featureSoldiers.strength[tier - 1][count - 1]
    emit({ e: 'legion', tier, count, strength })
    const soldiers: Soldier[] = []
    for (let i = 0; i < count; i++) soldiers.push(summonFeatureSoldier(i > 0, tier, strength))
    stack.push({ kind: 'feature', tier, kills: 0, soldier: soldiers.shift()!, queue: soldiers, monster: null })
  }

  /**
   * R3: a Feature Spin soldier drawn as type, level, HP multiplier, attack multiplier. Attack has a floor before Legion
   * Strength (reading r); an opening soldier takes `strength` (100 for a Reinforcement), rounded half up.
   */
  function summonFeatureSoldier(queued: boolean, tier: 1 | 2 | 3, strength: number): Soldier {
    const fs = rules.featureSoldiers
    const type = pickWeighted(fs.type, draw(PPM, 'soldierType')) as 0 | 1 | 2
    const level = (pickWeighted(fs.level, draw(PPM, 'soldierLevel')) + 1) as 1 | 2 | 3
    const hpMult = fs.multValues[pickWeighted(fs.multWeights[tier - 1], draw(PPM, 'hpMult'))]
    const atkMult = fs.multValues[pickWeighted(fs.multWeights[tier - 1], draw(PPM, 'atkMult'))]
    const base = rules.soldiers[type]
    // Exact: checkRules keeps the multipliers whole multiples of 100 (reading g).
    let hp = base.hp * hpMult / 100
    let atk = Math.max(fs.minAtk, base.atk[level - 1] * atkMult / 100)
    if (strength !== 100) {
      hp = roundHalfUp(BigInt(hp) * BigInt(strength), 100n)
      atk = roundHalfUp(BigInt(atk) * BigInt(strength), 100n)
    }
    const view: SoldierView = { id: nextId++, type, level, hp, atk, hpMult, atkMult, strength, revived: false }
    emit({ e: 'summon', world: 'feature', soldier: view, queued })
    return { view, hp: view.hp, kills: 0 }
  }

  /**
   * A Feature Spin soldier died (R8): the next queued soldier takes over the same monster at its remaining HP.
   * With none left the world ends (R4): the paused normal world resumes, or with no normal world the round ends.
   */
  function featureSoldierFell(w: WorldState): void {
    const next = w.queue.shift()
    if (next) {
      w.soldier = next
      emit({ e: 'takeover', soldier: next.view.id })
      return
    }
    emit({ e: 'exitFeature' })
    stack.pop()
    if (stack.length === 0) done = true
  }
}
