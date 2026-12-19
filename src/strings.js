// Every word the player sees, in one place (English only).
import { mult } from './format.js';

/** A soldier count range, { min, max }: "1–4", or "1" when they are the same. */
const range = ({ min, max }) => (min === max ? `${min}` : `${min}–${max}`);
/** How many soldiers a Feature Spin brings, from the paytable's soldierRanges ([tier 1, tier 2, tier 3], each { min, max }). */
const ptBrings = (ranges) => (ranges.every((r) => r.min === 1 && r.max === 1)
  ? `Each ${S.feature} brings one soldier`
  : `Tier 1/2/3 brings ${ranges.map(range).join('/')} soldiers`);
/** The soldiers' multipliers, { min, max } (×): "×2 to ×8", or "×4" when they are all the same. */
const ptMultRange = ({ min, max }) => (min === max ? `×${min}` : `×${min} to ×${max}`);
export const S = {
  title: 'UNDEAD LEGION',
  balance: 'Balance',
  bet: 'Bet',
  win: 'Win',
  spin: 'Spin',
  auto: 'Auto',
  stop: 'STOP', // the Spin button while a round plays: its press skips to the round's end
  stopMark: '■',
  speeds: ['1×', '2×', '4×'],
  soldiers: ['Infantry', 'Heavy Armour', 'Knight'],
  feature: 'Feature Spin',
  stage: (n) => `Stage ${n}`,
  sceneLabel: 'The reels and the battle lane',
};
Object.assign(S, {
  refunded: "This round couldn't be played. Your bet was returned.",
  won: (amount) => `You won ${amount}!`,
  // The big win's tiers (decision 18) and its result line, e.g. "MEGA WIN 63.20×!".
  bigWinTiers: ['BIG WIN', 'MEGA WIN', 'EPIC WIN', 'LEGENDARY'],
  bigWinLine: (title, multiplier) => `${title} ${multiplier}!`,
  // MAX WIN (a capped round, src/overlay.js): its title, ribbon, plaque line and count, e.g. "5,000×".
  maxWinTitle: 'MAX WIN',
  maxWinRibbon: 'THE LEGION CONQUERS',
  maxWinReached: 'MAXIMUM WIN REACHED',
  maxWinCount: (x) => `${x.toLocaleString('en-US', { maximumFractionDigits: 2 })}×`,
  maxWinLine: (multiplier) => `MAX WIN ${multiplier}!`, // its result line, e.g. "MAX WIN 5,000.00×!"
});
Object.assign(S, {
  // Drawn on the canvas during playback.
  damage: (n) => `−${n}`,
  healed: (n) => `+${n}`,
  reward: (multiplier) => `+${multiplier}`,
  hpMult: (x) => `HP ×${x}`,
  atkMult: (x) => `ATK ×${x}`,
  featureChest: 'Feature Spin!',
  reinforcement: 'Reinforcement!',
  tierBanner: (n) => `${S.feature} · Tier ${n}`,
  noFeature: 'NO FEATURE · 2 CRYSTALS', // a near miss, as column 3 stops
  featureTier: (n) => `☠ ${S.feature.toUpperCase()} · TIER ${n}`, // crystals: straight into Feature Spin
  summoned: (type, level) => `${(S.soldiers[type] ?? '').toUpperCase()} LV${level} SUMMONED!`, // the winning cells framed
  levelThreeBanner: (type) => `LV3 ${(S.soldiers[type] ?? '').toUpperCase()} · ALL NINE!`, // a level 3 soldier lands
  totalBanner: (multiplier) => `Total ${multiplier}`,
});
/** A whole number grouped by thousands: 26090 → "26,090". */
const grouped = (n) => Math.trunc(n).toLocaleString('en');
/** Legion Strength in hundredths, by mult(): 87 → "×0.87". */
const strengthX = (h) => `×${mult(h * 100).slice(0, -1)}`;
/** The Giant's Treasure in hundredths, without trailing zeros: 200 → "×2", 150 → "×1.5". */
const treasureX = (h) => `×${h / 100}`;
Object.assign(S, {
  // V7.2: the coffins, the Boss fight, Revival and the War Horn (drawn on the canvas).
  loneSoldier: (strength) => `Lone Soldier ${strengthX(strength)}`,
  legionStrength: (strength) => `Legion Strength ${strengthX(strength)}`,
  // The Feature result (the full-screen overlay at a V7.2 Feature Spin's end): cleared, or failed.
  resultCleared: 'BOSS DEFEATED',
  resultFailed: 'THE LEGION FALLS',
  resultSlain: (n) => `MONSTERS SLAIN · ${grouped(n)}`,
  resultReward: 'BOSS REWARD',
  resultTreasure: "GIANT'S TREASURE",
  resultBossTotal: 'BOSS TOTAL',
  resultTotal: 'TOTAL WIN',
  resultCollect: 'COLLECT',
  /** A failed Feature Spin's Giant left standing: "BOSS · 3,210 / 26,090 HP LEFT". */
  resultBossLeft: (hp, max) => `BOSS · ${grouped(hp)} / ${grouped(max)} HP LEFT`,
  /** A failed Feature Spin's kills short of the quota: "KILLS 12 / 35". */
  resultKills: (kills, quota) => `KILLS ${grouped(kills)} / ${grouped(quota)}`,
  /** A whole multiple without ".00", `units` in pay units: "1,101×" (else as mult: "325.50×"). */
  resultWhole: (units) => mult(units).replace(/\.00×$/, '×'),
  /** The Giant's Treasure in hundredths: 200 → "×2", 150 → "×1.5". */
  resultTreasureX: (h) => treasureX(h),
  revival: '👻 Revival',
  warHorn: '📯 War Horn',
  lordHp: (hp, max) => `${grouped(hp)} / ${grouped(max)}`,
  // Auto / Manual Battle before the Armored Giant (decisions 5-7): the dialog over the lane, then Strike on the Spin button.
  battleTitle: 'Boss Warning',
  autoBattle: 'Auto Battle',
  manualBattle: 'Manual Battle',
  battleNote: 'Same result either way — Manual only sets the pace',
  battleCountdown: (s) => `Auto Start ${s}`,
  /** The Boss Warning's reward, the tier's Clear Prize in bets: "Reward 1101×". */
  battleReward: (x) => `Reward ${x}×`,
  /** One of the Boss Warning's Giant's Treasure chips: "2×". */
  battleTreasure: (x) => `${x}×`,
  strike: 'Strike ⚔',
  strikeLeft: (s) => `${s} s`,
  boostHidden: '?',
});
Object.assign(S, {
  // FX Part 1: the hit feel's words over the fighters (B3, B4, K4–K6).
  /** A hit on the Armored Giant: "−24,829" (a crit's too, under its "CRIT!"). */
  lordDamage: (n) => `−${grouped(n)}`,
});
Object.assign(S, {
  // Part 3 Task 5: the Armored Giant's bar across the battle window's top, and a crit's word over its number.
  /** The bar's title: "ARMORED GIANT · TIER 3". */
  giantBar: (tier) => `ARMORED GIANT · TIER ${tier}`,
  critShout: 'CRIT!',
});
Object.assign(S, {
  // The stats bar's TOTAL and kill streak, and the rate that flies from the streak (or a gold chest) to a kill's "+x×".
  total: 'TOTAL',
  /** "STREAK 4 ×1.25": the soldier's kills in a row and the streak multiplier `m` (a number: 1.25, 2). */
  streakChip: (n, m) => `STREAK ${n} ×${m}`,
  /** "×1.25", "×10": a multiplier `m` (a number). */
  rate: (m) => `×${m}`,
});
Object.assign(S, {
  // Part 3 Task 8: the enhancement wheel (the full-screen overlay) and the soldier's power-up (in the battle window).
  wheelTitle: 'SOLDIER ENHANCEMENT',
  /** The rings' tags: the outer ring spins ATK, the inner HP. */
  wheelTag: { atk: 'ATK', hp: 'HP' },
  /** The hub's tier, in Arabic numerals as everywhere in the game (the demo has "TIER III"): "TIER 3". */
  wheelTier: (n) => `TIER ${n}`,
  /** A wedge's value: "×8". */
  wheelValue: (v) => `×${v}`,
  /** The space between the result plate's two halves. */
  wheelGap: '   ',
  /** The result plate: "ATK ×8   HP ×6" (drawn as its two coloured halves). */
  wheelPlate: (atk, hp) => `${S.atkMult(atk)}${S.wheelGap}${S.hpMult(hp)}`,
  /** The Legion Strength token (a number: 1.2): "LEGION ×1.20". */
  legionToken: (x) => `LEGION ${strengthX(Math.round(x * 100))}`,
  soldierPower: 'SOLDIER POWER-UP',
  powerFactor: x => `Both stats ${strengthX(Math.round(x * 100))}`,
  powerStep: (i, kind) => `STEP ${i} · ${String(kind).toUpperCase()}`,
  readyForBattle: 'READY FOR BATTLE',
});
/** A multiplier without trailing zeros, grouped: 1.69 → "×1.69", 1.3 → "×1.3", 1234.5 → "×1,234.5". */
const timesX = (m) => `×${m.toLocaleString('en', { maximumFractionDigits: 2 })}`;
Object.assign(S, {
  // Part 3 Task 6: the banners that sweep across the battle window (the demo's `banners`): a stage's with its kill, the
  // boss's as the Armored Giant rises. The big word, then two lines on its right.
  /** "STAGE 7". */
  stageWord: (n) => `STAGE ${n}`,
  newStage: 'NEW STAGE',
  /** Stages 2–5: "MORE TIER-2 MONSTERS", the highest tier the stage adds. */
  moreTier: (tier) => `MORE TIER-${tier} MONSTERS`,
  growStronger: 'MONSTERS GROW STRONGER',
  /** From stage 6: "REWARD ×1.69 · HP ×1.69", the stage's multiplier `m` (a number) on the monsters' pay and HP. */
  stageMults: (m) => `REWARD ${timesX(m)} · HP ${timesX(m)}`,
  bossWord: 'BOSS',
  giantAwakens: 'THE ARMORED GIANT AWAKENS',
  /**
   * "REWARD 1,101× · TREASURE UP TO ×5": the tier's Clear Prize and the highest Treasure (multipliers), the reward as
   * the Feature result writes it (S.resultWhole: "1,101×", "325.50×").
   */
  bossOdds: (reward, treasure) => `REWARD ${S.resultWhole(Math.round(reward * 100) * 100)} · TREASURE UP TO ${timesX(treasure)}`,
});
Object.assign(S, {
  // FX Part 1: the type line over a fighter's HP number and health bar (the labels stand over its head).
  /** Keep the level visible even when the attack stat is hidden. */
  soldierLine: (type, level, atk) => {
    const name = S.soldierOpening(S.soldiers[type] ?? '', level);
    return atk == null ? name : `${name} · ATK ${atk}`;
  },
  /** "Zombie Lv6": the family and its art level (Lv4 to Lv8 by config % 5), or the family alone when config is not an integer. */
  monsterName: (tier, config) =>
    `${S.monsters[tier - 1] ?? ''}${Number.isInteger(config) ? ` Lv${4 + (((config % 5) + 5) % 5)}` : ''}`,
  /** "Zombie Lv6 · 1.01×": the monster's name, then the pay by mult(). */
  monsterLine: (tier, config, pay) => `${S.monsterName(tier, config)} · ${mult(pay)}`,
});
Object.assign(S, {
  // The page around the scene (Task 5).
  placeholder: '—',
  demoCoins: 'Demo coins',
  coins: 'Coins',
  allGames: 'All games',
  paytable: 'Paytable',
  history: 'History',
  mute: 'Mute',
  close: 'Close',
  closeMark: '✕',
  betDown: 'Lower the bet',
  betUp: 'Raise the bet',
  betDownMark: '−',
  betUpMark: '+',
  speed: 'Playback speed',
  autoMenu: 'Auto-spin: how many spins',
  autoCount: (n) => `${n}`,
  /** Under the Spin button's ■ STOP while Auto runs: the spins left. */
  autoLeft: (n) => `Auto · ${n}`,
  stopAuto: 'Stop Auto',
  /** The Auto button through a Manual fight: ends the round at once. */
  skip: 'SKIP',
  featureTests: 'Test: force a Feature Spin',
  featureTest: (k) => (k === 'chest' ? 'From a chest' : `Tier ${k}`),
  featureTestOff: 'The test rules give that Feature Spin a 0% chance',
  featureTestLong: (k) => (k === 'chest' ? 'Next spin: a soldier whose first kill drops a Feature Spin chest' : `Next spin: Feature Spin tier ${k}`),
  topUp: '+1,000 demo coins',
  replaying: 'Replaying your last round',
  watching: 'Watching an old round · no coins',
  replayEnd: (multiplier) => `Replay over · ${multiplier}`,
  stopped: {
    feature: 'Stopped: Feature Spin',
    bigWin: 'Stopped: big win',
    balance: 'Stopped: not enough coins',
    error: 'Stopped: something went wrong',
    done: 'Auto-spin finished',
    user: 'Auto-spin stopped',
  },
  notEnough: 'Not enough coins for this bet.',
  // Buy Feature
  buy: 'Buy',
  buyTitle: 'Buy Feature',
  buyNote: 'Feature Spin wins vary widely: most buys win back less than their price.',
  buyTier: (t, r) => `Tier ${t} · ${range(r)} ${r.max === 1 ? 'soldier' : 'soldiers'}`,
  buyPrice: (p) => `${p}×`,
  buyCost: (c) => `${c} coins`,
  // Part 3 Task 7: the Buy Feature cards (the demo's `buy`): a card per tier, its Giant, three rows, the price button.
  buyModalTitle: 'BUY FEATURE',
  buyCardTier: (t) => `TIER ${t}`,
  /** The card's button for a screen reader: what it buys and what it costs: "Buy TIER 2, 248×, 248 coins". */
  buyLabel: (t, p, c) => `${S.buy} ${S.buyCardTier(t)}, ${S.buyPrice(p)}, ${S.buyCost(c)}`,
  buySoldiers: (r) => `SOLDIERS ${range(r)}`,
  buyKills: (quota) => `KILLS TO BOSS ${grouped(quota)}`,
  /** The tier's Clear Prize (hundredths of a bet): "BOSS REWARD 532×", as the Feature result writes it. */
  buyReward: (prize) => `BOSS REWARD ${S.resultWhole(prize * 100)}`,
  /** Under Spin: what a spin costs; under Buy Feature: what the cheapest tier costs. */
  spinCost: (c) => `${c} ${c === '1' ? 'coin' : 'coins'}`,
  buyFrom: (c) => `from ${c} ${c === '1' ? 'coin' : 'coins'}`,
  buyOff: "Buy Feature isn't available right now.",
  priceChanged: 'The Buy Feature price changed. Check the new price and buy again.',
  buyPending: (t) => `Press Spin to resend your Buy (Feature Spin T${t}).`,
  wonBack: (c) => `Won back ${c}`,
  buyOpening: (t) => `Buy · Feature Spin T${t}`,
  spinFailed: 'The spin failed. Try again.',
  loadFailed: 'Something went wrong. Press Spin to retry.',
  seenFailed: "Couldn't save this round as shown.",
  topUpFailed: "Couldn't add demo coins. Try again.",
  historyFailed: "Couldn't load History. Try again.",
  replayFailed: "Couldn't load that round. Try again.",
  // Server mode (Task 7)
  waitingWallet: 'Waiting for the wallet…',
  betsChanged: 'The bets changed. Pick a bet and spin again.',
  openFromHub: 'Open Undead Legion from the games site',
  toHub: 'Go to the games site',
  cantLoad: 'Something went wrong. Open Undead Legion again from the games site.',
  // History
  historyEmpty: 'No spins yet.',
  loadMore: 'Show older spins',
  historyCols: ['Time', 'Bet', 'Opening', 'Total', 'Win'],
  historyNote: 'Tap a recent round to watch it again. Watching moves no coins.',
  inPlay: 'Not shown yet',
  replayNotKept: 'Replay not kept',
  refundedShort: 'Refunded',
  blankOpening: 'Blank',
  soldierOpening: (name, level) => `${name} ${['Ⅰ', 'Ⅱ', 'Ⅲ'][level - 1] ?? 'Ⅰ'}`,
  featureOpening: (tier) => `${S.feature} T${tier}`,
  // Paytable
  ptOpening: 'The reels',
  ptOpeningCols: ['Opening', 'L1', 'L2', 'L3'],
  ptFeatureRow: (tier) => `${S.feature} tier ${tier}`,
  ptBlank: 'Nothing (no win)',
  ptSoldiers: 'Soldiers',
  ptSoldierCols: ['Soldier', 'HP', 'ATK L1', 'ATK L2', 'ATK L3'],
  ptMonsters: 'Monsters: HP and pay, normal then Feature Spin',
  ptMonsterCols: ['Monster', 'HP', 'Pay', 'FS HP', 'FS pay'],
  ptFeatureSection: 'Feature Spin: Legion and Armored Giant',
  ptLegionCols: ['Opening soldiers', '1', '2', '3', '4'],
  ptBossCols: ['Tier', 'Kills', 'Giant HP', 'Counter', 'Prize'],
  ptLegionNote: 'Under each count: its chance, then the Legion Strength each of those soldiers takes (— when it cannot happen).',
  ptTreasure: (t) => `Giant's Treasure multiplies the Clear Prize: ${t}.`,
  ptBossExtras: (f) => `A crit on the Giant does ${f.critMult} damage. War Horn: ${f.horn} each turn. Revival: ${f.revival}.`,
  monsters: ['Slime', 'Skeleton', 'Zombie', 'Demon', 'Death Knight'],
  undeadLord: 'Armored Giant',
  hp: (n) => `${n} HP`,
  ptChests: 'Chests after each kill',
  ptHeal: (chance) => `Green: heal · ${chance}`,
  ptGold: (chance) => `Gold: multiply the kill's pay · ${chance}`,
  ptHealValue: (n) => `+${n} HP`,
  ptTimes: (x) => `×${x}`,
  ptTier: (n) => `Tier ${n}`,
  ptCount: range,
  ptValueChance: (value, chance) => `${value} (${chance})`,
  ptStreak: 'Kill streak: each kill pays more',
  ptStreakItem: (n, m) => `${n === 1 ? '1 kill' : `${n} kills`} ${m}`,
  ptBoosts: 'Feature Spin soldiers: HP and attack boost',
  ptBoostCols: ['Tier'],
  ptPurple: (normal, feature) => `Purple: ${S.feature} · ${normal} in the forest, ${feature} in ${S.feature}`,
  ptBuyCols: ['Tier', 'Soldiers', 'Price'],
  ptBuyOff: 'Off',
  ptPrice: (x) => `${x}× the bet`,
  ptRules: 'How a round plays',
  ptRuleLines: (p) => [
    'Each spin summons one soldier from the reels, opens Feature Spin, or shows nothing, which pays nothing.',
    "The soldier fights monsters one after another until it falls. Each kill pays that monster's multiplier times your bet.",
    p.protectedKills.normal === 1
      ? 'The first monster always falls: it is one your soldier kills with a single hit.'
      : `The first ${p.protectedKills.normal} monsters always fall: each is one your soldier kills with a single hit.`,
    `The soldier strikes first. An attack that would not kill has a ${p.crit} chance to crit and kill at once. A monster that survives a hit strikes back for the HP it has left.`,
    `Every ${p.stageLength.normal} kills (${p.stageLength.feature} in ${S.feature}) the stage rises and stronger monsters come more often. From stage 6, their HP and pay grow ${p.growth} every stage.`,
    'After each kill a chest may drop: green heals the soldier, gold multiplies that kill\'s pay, and purple opens Feature Spin.',
    `${S.feature} starts with Conquest. ${ptBrings(p.soldierRanges)}; with fewer soldiers each is stronger (Legion Strength; one alone is the Lone Soldier). One wheel boosts the HP and attack of every soldier in it (${ptMultRange(p.featureMultRange)}). The soldiers fight the Feature Spin monsters in turn: a soldier who falls leaves its wounded monster to the next. Its first ${p.protectedKills.feature} monsters always fall, and a purple chest there adds a Reinforcement.`,
    'When the soldiers have killed enough monsters for their tier (the kills to reach the Giant, above), Conquest ends and the Boss fight starts: the soldiers trade blows with the Armored Giant until it falls or no soldier is left. The Giant loses HP across soldiers and strikes back after each hit that leaves it standing.',
    "When the Armored Giant falls, the round wins the Clear Prize times the Giant's Treasure, and Feature Spin ends. If every soldier falls first, Feature Spin ends and the round keeps only what it won. Then the normal fight resumes if the Feature Spin came from a chest; a round that opened on Feature Spin ends.",
    "Revival: a soldier who falls, if it has not come back before, may return once at the back of the queue with part of its HP and attack, and keeps its streak. War Horn: each Boss fight turn the horn may bring a Reinforcement.",
    'In the Boss fight you may pick Auto Battle or Manual Battle (Strike for each hit). The result is the same either way: Manual only sets the pace.',
    `A round pays at most ${p.maxWin} the bet; the payment that reaches it ends the round at once, even in the Boss fight.`,
    'The round is decided when you press Spin. Its win is shown once it has played.',
  ],
});
