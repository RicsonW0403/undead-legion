// Plays many rounds with the game's own engine and reports the measured return, with standard errors, for each cap.
//   node tools/simulate.mjs [rounds=10000000] [seed=1] [--caps=500000,1000000,250000] [--rules=file.json] [--payouts=file.u32] [--buy=1|2|3]
//   --buy       play every round as a bought Feature Spin of that tier (no opening draw) and report its statistics
//   --rules     a bare Rules object, or an object with a `rules` key (like spec/undead-legion-settings.json)
//   --payouts   each round's total under the first cap as a little-endian Uint32; round i alone is
//               playRound(rules, seededDraw(roundSeed(seed, i)))
import { readFileSync, writeFileSync } from 'node:fs';
import { checkRules, PAY_UNIT, RULES } from '../server/legion-rules.ts';
import { DEFAULT_CAPS, simulate } from '../server/simulate.ts';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => {
  const [k, ...v] = a.slice(2).split('=');
  return [k, v.join('=')];
}));
const [n = 10_000_000, seed = 1] = process.argv.slice(2).filter((a) => !a.startsWith('--')).map(Number);
const buy = flags.buy ? Number(flags.buy) : null;
const caps = flags.caps ? flags.caps.split(',').map(Number) : DEFAULT_CAPS;
if (!Number.isInteger(n) || n < 1 || !Number.isInteger(seed) || (buy !== null && ![1, 2, 3].includes(buy)) || caps.some((c) => !Number.isInteger(c) || c < 1)) {
  console.error('usage: node tools/simulate.mjs [rounds] [seed] [--caps=a,b,c] [--rules=file.json] [--payouts=file.u32] [--buy=1|2|3]');
  process.exit(2);
}

let rules = RULES;
if (flags.rules) {
  const parsed = JSON.parse(readFileSync(flags.rules, 'utf8'));
  rules = parsed && typeof parsed === 'object' && 'rules' in parsed ? parsed.rules : parsed;
  const problems = checkRules(rules);
  if (problems.length) {
    console.error(`${flags.rules}: invalid rules\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
}

let payouts = null;
if (flags.payouts) {
  payouts = new Uint32Array(n);
  if (new Uint8Array(new Uint32Array([1]).buffer)[0] !== 1) throw new Error('--payouts needs a little-endian machine');
}

const t0 = performance.now();
const stats = simulate(rules, n, seed, caps, payouts ? (i, totals) => { payouts[i] = totals[0]; } : undefined, buy ? { buy } : {});
const secs = (performance.now() - t0) / 1000;

const pct = (x, d = 2) => `${(x * 100).toFixed(d)}%`;
const cell = (x, se) => `${pct(x)} ± ${pct(se)}`;
const target = { total: 0.9481, normal: 0.664, feature: 0.284 };
const perMillion = (k) => Math.round((k / n) * 1e6).toLocaleString('en');
const capLine = (hits) => hits === 0
  ? `0 hits in ${n.toLocaleString('en')} rounds (rate < 3/${n.toLocaleString('en')} at 95%)`
  : `${hits.toLocaleString('en')} hits, about 1 in ${Math.round(n / hits).toLocaleString('en')} rounds`;

console.log(`${n.toLocaleString('en')} rounds · seed ${seed} · caps ${caps.join(', ')}${flags.rules ? ` · rules ${flags.rules}` : ''}`);
console.log(`${'cap'.padEnd(11)}${'total'.padEnd(18)}${'normal'.padEnd(18)}Feature Spin`);
for (const c of stats.byCap) {
  console.log(`${String(c.cap).padEnd(11)}${cell(c.rtp, c.se).padEnd(18)}${cell(c.rtpNormal, c.seNormal).padEnd(18)}${cell(c.rtpFeature, c.seFeature)}`);
}
console.log(`${'V7.2'.padEnd(11)}${pct(target.total).padEnd(18)}${pct(target.normal).padEnd(18)}${pct(target.feature)}`);
console.log('(± is 1 standard error of each figure)');
console.log(`openings        soldier ${pct(stats.openings.soldier / n, 3)} · Feature Spin ${pct(stats.openings.feature / n, 3)} · blank ${pct(stats.openings.blank / n, 3)}`);
console.log(`Feature Spin entries per million rounds: ${perMillion(stats.featureEntries.opening + stats.featureEntries.chest)} (opening ${perMillion(stats.featureEntries.opening)}, chest ${perMillion(stats.featureEntries.chest)})`);
console.log(`reinforcements per million rounds: ${perMillion(stats.reinforcements)}`);
console.log(`kills per round: mean ${stats.kills.mean.toFixed(3)}, max ${stats.kills.max}`);
console.log(`hit rate ${pct(stats.hitRate, 3)} · biggest round ${(stats.maxTotal / PAY_UNIT).toLocaleString('en')}x the bet`);
console.log(`spins of 10x or more ${pct(stats.bigShares.ge10, 3)} · 100x or more ${pct(stats.bigShares.ge100, 4)} · 1000x or more ${pct(stats.bigShares.ge1000, 4)}${stats.bigShares.ge1000 > 0 ? ` (1 in ${Math.round(1 / stats.bigShares.ge1000).toLocaleString('en')})` : ''}`);
for (const f of stats.features) {
  if (f.entries === 0) continue;
  const by = f.byCount.map((b) => `${b.count} soldier${b.count > 1 ? 's' : ''} ${pct(b.cleared / b.entries, 2)} of ${b.entries.toLocaleString('en')}`).join(' · ');
  console.log(`Feature Spin tier ${f.tier}: ${f.entries.toLocaleString('en')} entries · cleared ${pct(f.cleared / f.entries, 2)} (${f.cleared.toLocaleString('en')}) · by soldier count: ${by}`);
}
for (const c of stats.byCap) console.log(`cap ${c.cap / 100}x: ${capLine(c.capHits)}`);
if (!buy) console.log(`cash RTP at the smallest bet (${Math.min(...rules.betSteps) / 100} coin): ${pct(stats.cashRtp, 3)}`);
if (stats.buyStats) {
  const b = stats.buyStats;
  const sh = (x) => pct(x, 3);
  console.log(`buy tier ${buy}: price ${b.price}x · mean ${b.mean.toFixed(3)}x ± ${b.se.toFixed(3)} · RTP ${pct(b.rtp, 3)} ± ${pct(b.se / b.price, 3)}`);
  console.log(`buy payouts: median ${b.median}x · top 1% from ${b.top1}x · below price ${sh(b.belowPrice)}`);
  console.log(`buy payouts: below price ${sh(b.belowPrice)} · under 10x ${sh(b.buckets.lt10)} · under 50x ${sh(b.buckets.lt50)} · under 200x ${sh(b.buckets.lt200)} · 200x+ ${sh(b.buckets.ge200)} · 1000x+ ${sh(b.buckets.ge1000)}`);
}
if (payouts) {
  writeFileSync(flags.payouts, new Uint8Array(payouts.buffer));
  console.log(`payouts: ${n} rows written to ${flags.payouts}`);
}
console.log(`${secs.toFixed(1)} s · ${Math.round((n * caps.length) / secs).toLocaleString('en')} round-plays per second (${caps.length} caps, single thread)`);
