// The stand-in admin's form model: every field of the rules as one editable row, in the units of the source sheet
// (percentages for basis points, × for hundredths, coins for cents). No DOM here, so tests can use it.
//
// toForm(rules)  → [{ path, label, value, unit, section, table, row?, col?, sum?, fixed? }]
//   path  'opening.soldier.0.1' (dots; a number is an array index); value is the rules' own integer;
//   unit  'bp' | 'hundredths' | 'cents' | 'int'; table, row and col place the field on the page;
//   sum   a group of bp fields that must total 10,000 (the page shows each group's total);
//   fixed a value the page does not edit (a monster's tier follows its place).
// fromForm(fields) → a new rules object. It never touches the rules toForm read.
const TYPES = ['Footman', 'Armoured', 'Death Knight'];
const LEVELS = ['Level 1', 'Level 2', 'Level 3'];
const TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4', 'Tier 5'];

/** Basis points as a percentage with two decimals, in integer math: 1220 → "12.20%". */
export const percent = (bp) => `${Math.floor(bp / 100)}.${String(bp % 100).padStart(2, '0')}%`;

const SCALE = { bp: 100, hundredths: 100, cents: 100, int: 1 };

/** A field value as the text the page shows: 1220 bp → "12.20", 130 → "1.30", 2500 cents → "25", an int as is. */
export function showValue(unit, v) {
  if (unit === 'int') return String(v);
  if (unit === 'cents') return v % 100 === 0 ? String(v / 100) : `${Math.floor(v / 100)}.${String(v % 100).padStart(2, '0')}`;
  return `${Math.floor(v / 100)}.${String(v % 100).padStart(2, '0')}`;
}

/** The integer a typed text means in that unit, or NaN (empty, not a plain non-negative number, too many decimals). */
export function parseValue(unit, text) {
  const t = String(text).trim();
  const m = unit === 'int' ? /^(\d+)$/.exec(t) : /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return NaN;
  const n = Number(m[1]) * SCALE[unit] + (m[2] ? Number(m[2].padEnd(2, '0')) : 0);
  return Number.isSafeInteger(n) ? n : NaN;
}

export function toForm(rules) {
  const out = [];
  const add = (path, label, value, unit, place) => out.push({ path, label, value, unit, ...place });

  const gen = 'General';
  add('maxWin', 'Max win (cap on a round)', rules.maxWin, 'hundredths', { section: gen, table: 'general' });
  add('critBp', 'Crit chance', rules.critBp, 'bp', { section: gen, table: 'general' });
  add('growth', 'Monster growth per stage from stage 6', rules.growth, 'hundredths', { section: gen, table: 'general' });
  add('protectedKills.normal', 'Protected kills, normal', rules.protectedKills.normal, 'int', { section: gen, table: 'general' });
  add('protectedKills.feature', 'Protected kills, Feature Spin', rules.protectedKills.feature, 'int', { section: gen, table: 'general' });
  add('stageLength.normal', 'Kills per stage, normal', rules.stageLength.normal, 'int', { section: gen, table: 'general' });
  add('stageLength.feature', 'Kills per stage, Feature Spin', rules.stageLength.feature, 'int', { section: gen, table: 'general' });
  rules.betSteps.forEach((b, i) => add(`betSteps.${i}`, `Bet step ${i + 1} (coins)`, b, 'cents', { section: 'Bet steps', table: 'betSteps' }));

  rules.opening.soldier.forEach((row, t) => row.forEach((v, l) => add(`opening.soldier.${t}.${l}`, `${TYPES[t]} ${LEVELS[l]}`, v, 'bp',
    { section: 'Opening reels', table: 'opening', row: TYPES[t], col: LEVELS[l], sum: 'opening' })));
  rules.opening.feature.forEach((v, k) => add(`opening.feature.${k}`, `Feature Spin tier ${k + 1}`, v, 'bp',
    { section: 'Opening reels', table: 'openingFeature', row: 'Feature Spin', col: TIERS[k], sum: 'opening' }));
  add('opening.blank', 'Blank', rules.opening.blank, 'bp', { section: 'Opening reels', table: 'openingBlank', row: 'Blank', col: 'Chance', sum: 'opening' });

  rules.soldiers.forEach((s, t) => {
    add(`soldiers.${t}.hp`, `${TYPES[t]} HP`, s.hp, 'int', { section: 'Soldiers', table: 'soldiers', row: TYPES[t], col: 'HP' });
    s.atk.forEach((a, l) => add(`soldiers.${t}.atk.${l}`, `${TYPES[t]} attack ${LEVELS[l]}`, a, 'int', { section: 'Soldiers', table: 'soldiers', row: TYPES[t], col: `Attack ${LEVELS[l]}` }));
  });

  const fs = rules.featureSoldiers;
  const fsec = 'Feature Spin soldiers';
  fs.type.forEach((v, t) => add(`featureSoldiers.type.${t}`, `Type: ${TYPES[t]}`, v, 'bp', { section: fsec, table: 'fsType', row: 'Soldier type', col: TYPES[t], sum: 'fsType' }));
  fs.level.forEach((v, l) => add(`featureSoldiers.level.${l}`, `Level ${l + 1}`, v, 'bp', { section: fsec, table: 'fsLevel', row: 'Soldier level', col: LEVELS[l], sum: 'fsLevel' }));
  fs.mults.forEach((m, k) => {
    add(`featureSoldiers.mults.${k}.value`, `Multiplier ${k + 1}`, m.value, 'hundredths', { section: fsec, table: 'fsMults', row: `Multiplier ${k + 1}`, col: 'Value (×, whole)' });
    add(`featureSoldiers.mults.${k}.weight`, `Multiplier ${k + 1} chance`, m.weight, 'bp', { section: fsec, table: 'fsMults', row: `Multiplier ${k + 1}`, col: 'Chance', sum: 'fsMults' });
  });
  const perTier = fs.perTier ?? [1, 2, 3];
  perTier.forEach((n, k) => add(`featureSoldiers.perTier.${k}`, `Soldiers per Feature Spin tier ${k + 1}`, n, 'int',
    { section: fsec, table: 'fsPerTier', row: 'Soldiers per Feature Spin tier', col: TIERS[k] }));
  rules.featureTierFromChest.forEach((v, k) => add(`featureTierFromChest.${k}`, `Feature chest gives tier ${k + 1}`, v, 'bp',
    { section: fsec, table: 'fsTier', row: 'Tier from a purple chest', col: TIERS[k], sum: 'fsTier' }));

  rules.stageWeights.forEach((row, s) => row.forEach((v, t) => add(`stageWeights.${s}.${t}`, `Stage ${s + 1}, tier ${t + 1}`, v, 'bp',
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
  add('chests.healBp', 'Green (heal) chest chance', c.healBp, 'bp', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Heal' });
  add('chests.goldBp', 'Gold chest chance', c.goldBp, 'bp', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Gold' });
  add('chests.featureBp', 'Purple (Feature Spin) chest chance', c.featureBp, 'bp', { section: csec, table: 'chestChance', row: 'Chance of a chest', col: 'Feature Spin' });
  c.heal.forEach((m, k) => {
    add(`chests.heal.${k}.value`, `Heal ${k + 1} HP`, m.value, 'int', { section: csec, table: 'heal', row: `Heal ${k + 1}`, col: 'HP restored' });
    add(`chests.heal.${k}.weight`, `Heal ${k + 1} chance`, m.weight, 'bp', { section: csec, table: 'heal', row: `Heal ${k + 1}`, col: 'Chance', sum: 'heal' });
  });
  c.gold.forEach((m, k) => {
    add(`chests.gold.${k}.value`, `Gold ${k + 1} (×)`, m.value, 'hundredths', { section: csec, table: 'gold', row: `Gold ${k + 1}`, col: 'Coins won (×)' });
    add(`chests.gold.${k}.weight`, `Gold ${k + 1} chance`, m.weight, 'bp', { section: csec, table: 'gold', row: `Gold ${k + 1}`, col: 'Chance', sum: 'gold' });
  });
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
  const rules = {};
  for (const f of fields) setPath(rules, f.path, f.value);
  return rules;
}

/** The total of each `sum` group of bp fields, by group name. */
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
