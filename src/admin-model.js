// The stand-in admin's form model: every field of the rules as one editable row, in the units of the source sheet
// (percentages for ppm, × for hundredths, coins for cents). No DOM here, so tests can use it.
//
// toForm(rules)  → [{ path, label, value, unit, section, table, row?, col?, sum?, fixed? }]
//   path  'opening.soldier.0.1' (dots; a number is an array index); value is the rules' own integer;
//   unit  'ppm' | 'hundredths' | 'cents' | 'int' | 'bool' (0 or 1, a checkbox); table, row and col place the field on the page;
//   sum   a group of ppm fields that must total 1,000,000 (the page shows each group's total);
//   fixed a value the page does not edit (a monster's tier follows its place).
// fromForm(fields) → a new rules object. It never touches the rules toForm read.
import { PPM } from '../server/legion-rules.ts';

const TYPES = ['Infantry', 'Heavy Armour', 'Knight'];
const LEVELS = ['Level 1', 'Level 2', 'Level 3'];
const TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4', 'Tier 5'];

const SCALE = { ppm: PPM / 100, hundredths: 100, cents: 100, int: 1, bool: 1 };
const DECIMALS = { ppm: 4, hundredths: 2, cents: 2, int: 0, bool: 0 };

/** Ppm as a percentage's digits with 2 to 4 decimals, in integer math: 122000 → "12.20", 585 → "0.0585". */
const ppmText = (v) => `${Math.floor(v / (PPM / 100))}.${String(v % (PPM / 100)).padStart(4, '0').replace(/0{1,2}$/, '')}`;

/** A field value as the text the page shows: 122000 ppm → "12.20", 130 → "1.30", 2500 cents → "25", an int as is. */
export function showValue(unit, v) {
  if (unit === 'int' || unit === 'bool') return String(v);
  if (unit === 'ppm') return ppmText(v);
  if (unit === 'cents') return v % 100 === 0 ? String(v / 100) : `${Math.floor(v / 100)}.${String(v % 100).padStart(2, '0')}`;
  return `${Math.floor(v / 100)}.${String(v % 100).padStart(2, '0')}`;
}

/** The integer a typed text means in that unit, or NaN (empty, not a plain non-negative number, too many decimals). */
export function parseValue(unit, text) {
  const t = String(text).trim();
  if (unit === 'bool') return t === '0' || t === '1' ? Number(t) : NaN;
  const m = unit === 'int' ? /^(\d+)$/.exec(t) : new RegExp(`^(\\d+)(?:\\.(\\d{1,${DECIMALS[unit]}}))?$`).exec(t);
  if (!m) return NaN;
  const n = Number(m[1]) * SCALE[unit] + (m[2] ? Number(m[2].padEnd(DECIMALS[unit], '0')) : 0);
  return Number.isSafeInteger(n) ? n : NaN;
}

export function toForm(rules) {
  const out = [];
  const add = (path, label, value, unit, place) => out.push({ path, label, value, unit, ...place });

  const gen = 'General';
  add('maxWin', 'Max win (cap on a round)', rules.maxWin, 'hundredths', { section: gen, table: 'general' });
  add('critPpm', 'Crit chance', rules.critPpm, 'ppm', { section: gen, table: 'general' });
  add('growth', 'Monster growth per stage from stage 6', rules.growth, 'hundredths', { section: gen, table: 'general' });
  add('protectedKills.normal', 'Protected kills, normal', rules.protectedKills.normal, 'int', { section: gen, table: 'general' });
  add('protectedKills.feature', 'Protected kills, Feature Spin', rules.protectedKills.feature, 'int', { section: gen, table: 'general' });
  add('stageLength.normal', 'Kills per stage, normal', rules.stageLength.normal, 'int', { section: gen, table: 'general' });
  add('stageLength.feature', 'Kills per stage, Feature Spin', rules.stageLength.feature, 'int', { section: gen, table: 'general' });
  rules.betSteps.forEach((b, i) => add(`betSteps.${i}`, `Bet step ${i + 1} (coins)`, b, 'cents', { section: 'Bet steps', table: 'betSteps' }));

  rules.opening.soldier.forEach((row, t) => row.forEach((v, l) => add(`opening.soldier.${t}.${l}`, `${TYPES[t]} ${LEVELS[l]}`, v, 'ppm',
    { section: 'Opening reels', table: 'opening', row: TYPES[t], col: LEVELS[l], sum: 'opening' })));
  rules.opening.feature.forEach((v, k) => add(`opening.feature.${k}`, `Feature Spin tier ${k + 1}`, v, 'ppm',
    { section: 'Opening reels', table: 'openingFeature', row: 'Feature Spin', col: TIERS[k], sum: 'opening' }));
  add('opening.blank', 'Blank', rules.opening.blank, 'ppm', { section: 'Opening reels', table: 'openingBlank', row: 'Blank', col: 'Chance', sum: 'opening' });

  rules.soldiers.forEach((s, t) => {
    add(`soldiers.${t}.hp`, `${TYPES[t]} HP`, s.hp, 'int', { section: 'Soldiers', table: 'soldiers', row: TYPES[t], col: 'HP' });
    s.atk.forEach((a, l) => add(`soldiers.${t}.atk.${l}`, `${TYPES[t]} attack ${LEVELS[l]}`, a, 'int', { section: 'Soldiers', table: 'soldiers', row: TYPES[t], col: `Attack ${LEVELS[l]}` }));
  });

  const fs = rules.featureSoldiers;
  const fsec = 'Feature Spin soldiers';
  fs.type.forEach((v, t) => add(`featureSoldiers.type.${t}`, `Type: ${TYPES[t]}`, v, 'ppm', { section: fsec, table: 'fsType', row: 'Soldier type', col: TYPES[t], sum: 'fsType' }));
  fs.level.forEach((v, l) => add(`featureSoldiers.level.${l}`, `Level ${l + 1}`, v, 'ppm', { section: fsec, table: 'fsLevel', row: 'Soldier level', col: LEVELS[l], sum: 'fsLevel' }));
  fs.multValues.forEach((v, k) => add(`featureSoldiers.multValues.${k}`, `Boost ${k + 1} (×, whole)`, v, 'hundredths',
    { section: fsec, table: 'fsMultValues', row: 'Boost', col: `Boost ${k + 1}` }));
  // The grid's columns are the boosts themselves (×2 … ×12); a repeated value gets its place added so the columns stay apart.
  const boostCol = (k) => {
    const v = fs.multValues[k];
    const text = `×${v % 100 === 0 ? v / 100 : showValue('hundredths', v)}`;
    return fs.multValues.filter((w) => w === v).length > 1 ? `${text} (${k + 1})` : text;
  };
  fs.multWeights.forEach((row, t) => row.forEach((v, k) => add(`featureSoldiers.multWeights.${t}.${k}`, `Tier ${t + 1} boost ${k + 1} chance`, v, 'ppm',
    { section: fsec, table: 'fsMultWeights', row: `Tier ${t + 1}`, col: boostCol(k), sum: `fsMultWeights${t}` })));
  rules.featureTierFromChest.forEach((v, k) => add(`featureTierFromChest.${k}`, `Feature chest gives tier ${k + 1}`, v, 'ppm',
    { section: fsec, table: 'fsTier', row: 'Tier from a purple chest', col: TIERS[k], sum: 'fsTier' }));

  const boss = 'Boss & Legion';
  const NS = ['1 soldier', '2 soldiers', '3 soldiers', '4 soldiers'];
  fs.count.forEach((row, t) => row.forEach((v, n) => add(`featureSoldiers.count.${t}.${n}`, `Tier ${t + 1}: chance of ${NS[n]}`, v, 'ppm',
    { section: boss, table: 'fsCount', row: `Tier ${t + 1}`, col: NS[n], sum: `fsCount${t}` })));
  fs.strength.forEach((row, t) => row.forEach((v, n) => add(`featureSoldiers.strength.${t}.${n}`, `Tier ${t + 1}: Legion Strength with ${NS[n]} (×)`, v, 'hundredths',
    { section: boss, table: 'fsStrength', row: `Tier ${t + 1}`, col: NS[n] })));
  add('featureSoldiers.minAtk', 'Attack floor (before Legion Strength)', fs.minAtk, 'int', { section: boss, table: 'bossGeneral', row: 'Soldiers', col: 'Attack floor' });
  const b = rules.boss;
  const three = (key, label, col, unit) => b[key].forEach((v, t) => add(`boss.${key}.${t}`, `Tier ${t + 1} ${label}`, v, unit,
    { section: boss, table: 'bossTiers', row: col, col: TIERS[t] }));
  three('quota', 'kills before the Armored Giant', 'Kills before the Giant', 'int');
  three('hp', 'Armored Giant HP', 'Armored Giant HP', 'int');
  three('counter', 'Armored Giant counter-attack', 'Counter-attack', 'int');
  three('prize', 'Clear Prize (×)', 'Clear Prize (×)', 'hundredths');
  b.treasure.forEach((m, k) => {
    add(`boss.treasure.${k}.value`, `Giant's Treasure ${k + 1} (×)`, m.value, 'hundredths', { section: boss, table: 'treasure', row: `Treasure ${k + 1}`, col: 'Multiplies the prize (×)' });
    add(`boss.treasure.${k}.weight`, `Giant's Treasure ${k + 1} chance`, m.weight, 'ppm', { section: boss, table: 'treasure', row: `Treasure ${k + 1}`, col: 'Chance', sum: 'treasure' });
  });
  add('boss.critMult', 'Crit on the Giant (× damage)', b.critMult, 'hundredths', { section: boss, table: 'bossGeneral', row: 'Armored Giant', col: 'Crit damage (×)' });
  add('boss.hornPpm', 'War Horn chance per turn', b.hornPpm, 'ppm', { section: boss, table: 'bossGeneral', row: 'Armored Giant', col: 'War Horn chance' });
  add('revival.ppm', 'Revival chance', rules.revival.ppm, 'ppm', { section: boss, table: 'revival', row: 'Revival', col: 'Chance' });
  add('revival.hpPct', 'Revival HP (% of summoned)', rules.revival.hpPct, 'int', { section: boss, table: 'revival', row: 'Revival', col: 'HP (%)' });
  add('revival.atkPct', 'Revival attack (%)', rules.revival.atkPct, 'int', { section: boss, table: 'revival', row: 'Revival', col: 'Attack (%)' });

  rules.stageWeights.forEach((row, s) => row.forEach((v, t) => add(`stageWeights.${s}.${t}`, `Stage ${s + 1}, tier ${t + 1}`, v, 'ppm',
    { section: 'Monster tier by stage', table: 'stageWeights', row: `Stage ${s + 1}`, col: TIERS[t], sum: `stage${s}` })));

  for (const w of ['normal', 'feature']) {
    const title = w === 'normal' ? 'Monsters, normal (forest)' : 'Monsters, Feature Spin (hell)';
    rules.monsters[w].forEach((m, i) => {
      const row = `${TIERS[Math.floor(i / 5)]} #${(i % 5) + 1}`;
      add(`monsters.${w}.${i}.tier`, `${row} tier`, m.tier, 'int', { section: title, table: `monsters-${w}`, row, col: 'Tier', fixed: true });
      add(`monsters.${w}.${i}.hp`, `${row} HP`, m.hp, 'int', { section: title, table: `monsters-${w}`, row, col: 'HP' });
      add(`monsters.${w}.${i}.pay`, `${row} pay (×)`, m.pay, 'hundredths', { section: title, table: `monsters-${w}`, row, col: 'Pay (×)' });
    });
  }

  const c = rules.chests;
  const csec = 'Chests';
  add('chests.healPpm', 'Green (heal) chest chance', c.healPpm, 'ppm', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Heal' });
  add('chests.goldPpm', 'Gold chest chance', c.goldPpm, 'ppm', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Gold' });
  add('chests.featurePpm.normal', 'Purple (Feature Spin) chest chance, normal', c.featurePpm.normal, 'ppm', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Feature Spin, normal' });
  add('chests.featurePpm.feature', 'Purple (Feature Spin) chest chance, in Feature Spin', c.featurePpm.feature, 'ppm', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Feature Spin, in Feature Spin' });
  c.heal.forEach((m, k) => {
    add(`chests.heal.${k}.value`, `Heal ${k + 1} HP`, m.value, 'int', { section: csec, table: 'heal', row: `Heal ${k + 1}`, col: 'HP restored' });
    add(`chests.heal.${k}.weight`, `Heal ${k + 1} chance`, m.weight, 'ppm', { section: csec, table: 'heal', row: `Heal ${k + 1}`, col: 'Chance', sum: 'heal' });
  });
  c.gold.forEach((m, k) => {
    add(`chests.gold.${k}.value`, `Gold ${k + 1} (×)`, m.value, 'hundredths', { section: csec, table: 'gold', row: `Gold ${k + 1}`, col: 'Coins won (×)' });
    add(`chests.gold.${k}.weight`, `Gold ${k + 1} chance`, m.weight, 'ppm', { section: csec, table: 'gold', row: `Gold ${k + 1}`, col: 'Chance', sum: 'gold' });
  });
  rules.streak.forEach((v, k) => add(`streak.${k}`, `Streak kill ${k + 1} pay (×)`, v, 'hundredths', { section: 'Kill streak', table: 'streak', row: 'Pay multiplier', col: k === rules.streak.length - 1 ? `Kill ${k + 1}+` : `Kill ${k + 1}` }));
  const bsec = 'Buy Feature';
  add('buyFeature.enabled', 'Buy Feature on', rules.buyFeature.enabled ? 1 : 0, 'bool', { section: bsec, table: 'buyOn', row: 'Buy Feature', col: 'On' });
  rules.buyFeature.price.forEach((v, k) => add(`buyFeature.price.${k}`, `Buy Feature tier ${k + 1} price (bets)`, v, 'int', { section: bsec, table: 'buyPrice', row: 'Price (bets)', col: TIERS[k] }));
  return out;
}

/** Sets `value` at a dotted path in `root`, making the arrays and objects on the way (a number key makes an array). */
function setPath(root, path, value) {
  const keys = path.split('.');
  let node = root;
  keys.forEach((k, i) => {
    const key = /^\d+$/.test(k) ? Number(k) : k;
    if (i === keys.length - 1) { node[key] = value; return; }
    node[key] ??= /^\d+$/.test(keys[i + 1]) ? [] : {};
    node = node[key];
  });
}

export function fromForm(fields) {
  const rules = { schema: 3 }; // the page never edits it
  for (const f of fields) setPath(rules, f.path, f.unit === 'bool' ? f.value !== 0 : f.value);
  return rules;
}

/** The total of each `sum` group of ppm fields, by group name. */
export function sums(fields) {
  const out = {};
  for (const f of fields) if (f.sum) out[f.sum] = (out[f.sum] ?? 0) + f.value;
  return out;
}

/** The labels of the fields whose typed text does not parse; `typed` maps a field's index to the text in its input. */
export function badFields(fields, typed) {
  const out = [];
  for (const [i, text] of typed) if (fields[i] && Number.isNaN(parseValue(fields[i].unit, text))) out.push(fields[i].label);
  return out;
}
