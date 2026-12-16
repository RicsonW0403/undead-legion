// Browser checks of the stand-in admin page (admin.html), against the game page in the same browser:
// - a crit of 6.00% saved there shows in the game tab's Paytable; a round that is playing keeps the old rules (the
//   Paytable still reads 6.00% mid-round) and the game takes the new ones when the round has ended;
// - the largest bet step removed and saved: a game bet on it snaps to the nearest step;
// - an opening table that sums to 99.99% is refused with a message and cannot be saved; Reset to the sheet brings it back;
// - Buy Feature switched off and saved: BUY (#buy-btn) is hidden in the game tab (shown before);
// - a simulation of bought tier 1 shows the buy mean and the Buy Feature RTP with ± se, against the targets;
// - the simulation reports total, normal and Feature Spin RTP with ± se, the targets, the hit rate and the cap hits;
// - a screenshot of the page at 1280×800: shots/admin-1280x800.png.
// Dev server up first (npm run dev), then  source tools/env.sh && node tools/admin-test.mjs [base]
// Prints PASS/FAIL per check and exits 1 if any check failed.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { RULES } from '../server/legion-rules.ts';

const base = process.argv[2] ?? 'http://localhost:5178';
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${detail}`}`); if (!ok) failed++; };

const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const errors = [];
const game = await ctx.newPage();
game.on('pageerror', (e) => errors.push(e.message));
// The one spin opens on a soldier at 1×, so the round is still playing while a rule change is saved (a round that
// wins nothing ends as its reels stop).
await game.goto(`${base}/?force=opening:0&speed=1`, { waitUntil: 'networkidle' });
const idle = (page) => page.waitForFunction(() => window.__legion && window.__legion.balanceShown != null && !window.__legion.busy && !window.__legion.playing);
await idle(game);
const admin = await ctx.newPage();
admin.on('pageerror', (e) => errors.push(e.message));
await admin.goto(`${base}/admin.html`, { waitUntil: 'networkidle' });
await admin.waitForSelector('#sections input');

const text = (page, sel) => page.textContent(sel).then((t) => t.trim());
/** Opens the game's Paytable (from its drawer, where the drawer holds it). */
const openPaytable = async () => {
  if (!(await game.isVisible('#pay-btn'))) await game.click('#drawer-btn');
  await game.click('#pay-btn');
};
const paytable = async () => {
  await openPaytable();
  await game.waitForSelector('#modal:not([hidden]) .rules-list');
  const t = await text(game, '#modal .rules-list');
  await game.keyboard.press('Escape');
  return t;
};
const setField = (label, v) => admin.fill(`input[aria-label="${label}"]`, v);
const save = async () => {
  await admin.click('#save');
  await admin.waitForFunction(() => document.querySelector('#status').textContent.includes('The game plays these test rules'));
};

// a fresh page has nothing edited
check('a fresh admin page says the game plays the sheet\'s rules, not "Edited"', (await text(admin, '#status')).includes("sheet's rules"), await text(admin, '#status'));

// the game starts on the sheet's crit
const sheetCrit = (RULES.critPpm / 10_000).toFixed(2); // percent of the sheet's crit, from the rules
check(`the sheet crit shows ${sheetCrit}% in the game Paytable`, (await paytable()).includes(`${sheetCrit}%`));
check(`the admin shows the sheet crit as ${sheetCrit}`, (await admin.inputValue('input[aria-label="Crit chance"]')) === sheetCrit);

// unparsable text: Save, Export and Simulate are off and the status names the field; a valid value turns them back on
await setField('Crit chance', 'abc');
const off = async () => (await admin.isDisabled('#save')) && (await admin.isDisabled('#export')) && (await admin.isDisabled('#simulate'));
check('"abc" in Crit chance: Save, Export and Simulate are disabled', await off());
check('the status names the bad field', (await text(admin, '#status')).includes('Crit chance'), await text(admin, '#status'));
await setField('Crit chance', '');
check('an empty Crit chance also disables Save', await admin.isDisabled('#save'));
await setField('Crit chance', '5');
check('a valid value enables Save, Export and Simulate again', !(await admin.isDisabled('#save')) && !(await admin.isDisabled('#export')) && !(await admin.isDisabled('#simulate')));

// crit 6.00% saved: the idle game tab picks it up
await setField('Crit chance', '6');
await save();
check('crit saved in ppm', (await admin.evaluate(() => JSON.parse(localStorage.getItem('undead-legion-test-rules-v2')).critPpm)) === 60_000);
await game.waitForTimeout(500);
check('crit 6.00% saved: the game tab Paytable shows 6.00%', (await paytable()).includes('6.00%'));

// a bet on the largest step snaps when that step is removed
while (await game.isEnabled('#bet-up')) await game.click('#bet-up');
const bet = () => text(game, '#bet b');
check('the game bet is at the largest step, 25', (await bet()) === '25', await bet());
await admin.click('#step-remove');
await save();
await game.waitForFunction(() => document.querySelector('#bet b').textContent.trim() === '20', null, { timeout: 5000 }).catch(() => {});
check('the largest step removed: the bet snaps to 20', (await bet()) === '20', await bet());

// a change saved during a round waits for its end
await game.click('#spin-btn');
await game.waitForFunction(() => window.__legion.playing);
await setField('Crit chance', '7');
await save();
await game.waitForTimeout(500);
check('mid-round the game still holds the old rules (6.00%)', (await paytable()).includes('6.00%'));
await idle(game);
await game.waitForTimeout(300);
check('after the round the game has the new rules (7.00%)', (await paytable()).includes('7.00%'));

// a Boss & Legion value saved takes effect on the next round: Tier 1 Armored Giant HP 4,320 → 4,000 shows in the game's Paytable
const bossFields = await admin.$$eval('#sections h2', (hs) => hs.map((h) => h.textContent));
check('the admin has a "Boss & Legion" section', bossFields.includes('Boss & Legion'), JSON.stringify(bossFields));
const lordHp = `${RULES.boss.hp[0] - 320}`;
await setField('Tier 1 Armored Giant HP', lordHp);
await save();
check('the Lord HP saved in the test rules', (await admin.evaluate(() => JSON.parse(localStorage.getItem('undead-legion-test-rules-v2')).boss.hp[0])) === Number(lordHp));
await game.waitForTimeout(500);
await openPaytable();
await game.waitForSelector('#modal:not([hidden]) .rules-list');
const modal = await text(game, '#modal');
await game.keyboard.press('Escape');
const grouped = Number(lordHp).toLocaleString('en');
check(`the game Paytable shows the new Lord HP (${grouped}) once the round is over`, modal.includes(grouped) && !modal.includes(RULES.boss.hp[0].toLocaleString('en')), modal.slice(0, 300));

// Buy Feature off and saved: BUY goes from the game tab (it was shown while the sheet's rules played)
const buyShown = () => game.evaluate(() => !document.querySelector('#buy-btn').hidden);
await admin.click('#sheet');
check('the Buy Feature checkbox is checked on the sheet rules', await admin.isChecked('input[aria-label="Buy Feature on"]'));
await save();
await game.waitForTimeout(500);
check('with Buy Feature on, BUY shows in the game tab', await buyShown());
await admin.uncheck('input[aria-label="Buy Feature on"]');
await save();
check('buyFeature.enabled saved as false', (await admin.evaluate(() => JSON.parse(localStorage.getItem('undead-legion-test-rules-v2')).buyFeature.enabled)) === false);
await game.waitForFunction(() => document.querySelector('#buy-btn').hidden, null, { timeout: 5000 }).catch(() => {});
check('Buy Feature switched off and saved: BUY is hidden in the game tab', !(await buyShown()));

// an opening table summing to 99.99% is refused
await admin.click('#sheet');
await admin.fill('input[aria-label="Blank"]', (RULES.opening.blank / 10_000 - 0.01).toFixed(2));
const errs = await admin.$$eval('#errors li', (els) => els.map((e) => e.textContent));
check('an opening table of 99.99% is refused with a message', errs.some((e) => e.includes('opening must sum to')) && (await admin.isDisabled('#save')), JSON.stringify(errs));
check('the opening total shows 99.99%', (await admin.$$eval('[data-sum="opening"]', (els) => els.map((e) => e.textContent))).some((t) => t.includes('99.99%')));
await admin.click('#sheet');
check('Reset to the sheet brings back valid rules', (await admin.$$('#errors li')).length === 0 && !(await admin.isDisabled('#save')));

// the simulation
await admin.fill('#sim-rounds', '20000');
await admin.click('#simulate');
await admin.waitForFunction(() => document.querySelector('#sim-note').textContent.startsWith('Done'), null, { timeout: 60_000 }).catch(() => {});
const ids = ['s-total', 's-total-se', 's-normal', 's-feature', 's-hit', 's-cap', 's-max', 't-total', 't-normal', 't-feature'];
const sim = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await text(admin, `#${id}`)])));
check('the simulation shows total, normal and Feature Spin RTP with ± se', /^\d+\.\d\d%$/.test(sim['s-total']) && sim['s-total-se'].startsWith('±') && /%$/.test(sim['s-normal']) && /%$/.test(sim['s-feature']), JSON.stringify(sim));
const targets = JSON.parse(readFileSync(new URL('../spec/undead-legion-settings.json', import.meta.url), 'utf8')).notes.targets;
check(`the targets ${targets.rtpTotal.toFixed(2)}, ${targets.rtpNormal.toFixed(2)} and ${targets.rtpFeature.toFixed(2)} are shown`, sim['t-total'] === `${targets.rtpTotal.toFixed(2)}%` && sim['t-normal'] === `${targets.rtpNormal.toFixed(2)}%` && sim['t-feature'] === `${targets.rtpFeature.toFixed(2)}%`, JSON.stringify(sim));
check('hit rate and cap hits read "N in M rounds"', /in 20,000 rounds/.test(sim['s-hit']) && /^[\d,]+ in 20,000 rounds$/.test(sim['s-cap']), JSON.stringify(sim));
check('the max win shows as ×', /×$/.test(sim['s-max']), sim['s-max']);

// a bought tier 1: the buy mean and the Buy Feature RTP with ± se, against the targets
await admin.selectOption('#sim-mode', '1');
check('buy mode shows the buy figures and hides the spin table', !(await admin.isVisible('#sim-table')) && (await admin.isVisible('#buy-figures')));
check(`the buy targets ${targets.buyMean[0].toFixed(1)}× and ${targets.buyRtp[0].toFixed(2)}% for tier 1 are shown`, (await text(admin, '#t-buy-mean')) === `${targets.buyMean[0].toFixed(1)}×` && (await text(admin, '#t-buy-rtp')) === `${targets.buyRtp[0].toFixed(2)}%`, `${await text(admin, '#t-buy-mean')} ${await text(admin, '#t-buy-rtp')}`);
await admin.fill('#sim-rounds', '20000');
await admin.click('#simulate');
await admin.waitForFunction(() => document.querySelector('#sim-note').textContent.startsWith('Done'), null, { timeout: 60_000 }).catch(() => {});
const buy = Object.fromEntries(await Promise.all(['s-buy-mean', 's-buy-mean-se', 's-buy-rtp', 's-buy-rtp-se', 's-buy-below'].map(async (id) => [id, await text(admin, `#${id}`)])));
check('a buy tier 1 simulation shows a mean (×) and an RTP, each with ± se', /^\d+\.\d\d×$/.test(buy['s-buy-mean']) && /^± \d/.test(buy['s-buy-mean-se']) && /^\d+\.\d\d%$/.test(buy['s-buy-rtp']) && /^± \d/.test(buy['s-buy-rtp-se']), JSON.stringify(buy));
const mean = Number.parseFloat(buy['s-buy-mean']), rtp = Number.parseFloat(buy['s-buy-rtp']);
check('the buy mean is the price times the RTP, within a loose band of the target', Math.abs(rtp - (mean / RULES.buyFeature.price[0]) * 100) < 0.05 && mean > targets.buyMean[0] * 0.7 && mean < targets.buyMean[0] * 1.3, JSON.stringify(buy));
await admin.selectOption('#sim-mode', '0');
check('back on Normal spins the spin table is shown again', await admin.isVisible('#sim-table'));

// a change cancels a running simulation
await admin.fill('#sim-rounds', '50000000');
await admin.click('#simulate');
await admin.waitForFunction(() => !document.querySelector('#sim-cancel').hidden);
await setField('Crit chance', '5');
check('a settings change cancels a running simulation', !(await admin.isDisabled('#simulate')) && (await text(admin, '#sim-note')).includes('Cancelled'), await text(admin, '#sim-note'));

// the page at 1280×800 (the sheet's rules again, a finished simulation on top)
await admin.click('#clear');
await admin.fill('#sim-rounds', '200000');
await admin.click('#simulate');
await admin.waitForFunction(() => document.querySelector('#sim-note').textContent.startsWith('Done'), null, { timeout: 60_000 }).catch(() => {});
await admin.evaluate(() => window.scrollTo(0, 0));
await admin.screenshot({ path: 'shots/admin-1280x800.png' });
console.log('shots/admin-1280x800.png');

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
