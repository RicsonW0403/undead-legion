// The stand-in admin page (admin.html): edit every table of the rules in the sheet's units (percentages, ×, coins),
// see the checks live, run the Monte Carlo simulation in a Web Worker, and save the rules as test rules for this
// browser's local game (undead-legion-test-rules-v2). An open game tab picks them up through the storage event
// between rounds. Nothing is saved that checkRules finds wrong. In platform mode the page shows the body to send
// through PUT /api/admin/rules instead (it holds no admin key).
import { checkRules, PPM, RULES } from '../server/legion-rules.ts';
import settings from '../spec/undead-legion-settings.json';
import { badFields, fromForm, parseValue, showValue, sums, toForm } from './admin-model.js';
import { mult } from './format.js';
import { localRules, RULES_KEY } from './local-backend.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => n.toLocaleString('en');
const pct = (x, d = 2) => `${(x * 100).toFixed(d)}%`;
const TARGETS = settings.notes.targets; // percentages: rtpTotal, rtpNormal, rtpFeature; buyMean in × the bet and buyRtp in percent, one per tier
const LIST_TABLES = new Set(['general', 'betSteps']);

let fields = toForm(localRules());
let platform = false;
let typed = new Map(); // field index → the text in an input, kept while it does not parse (the field keeps its last good value)
const rulesOf = () => fromForm(fields);
// Both sides go through the form, so the JSON keys come out in the same order (RULES lists them in another).
const dirty = () => JSON.stringify(rulesOf()) !== JSON.stringify(fromForm(toForm(localRules())));

const status = (text) => { $('#status').textContent = text; };

// ---- drawing the tables ----

function input(f, i, label) {
  if (f.unit === 'bool') return `<input type="checkbox" data-i="${i}"${f.value ? ' checked' : ''} aria-label="${esc(label)}" />`;
  return `<input type="text" data-i="${i}" value="${esc(showValue(f.unit, f.value))}" inputmode="decimal" aria-label="${esc(label)}" />`;
}
const unitText = (u) => (u === 'ppm' ? '%' : u === 'hundredths' ? '×' : u === 'cents' ? 'coins' : '');

function tableHtml(list) {
  // list: [[field, index]] of one table, in order
  const [first] = list[0];
  if (LIST_TABLES.has(first.table)) {
    return `<div class="list">${list.filter(([f]) => !f.fixed).map(([f, i]) => `<label class="field"><span>${esc(f.label)} <span class="unit">${unitText(f.unit)}</span></span>
      ${input(f, i, f.label)}</label>`).join('')}</div>`;
  }
  const rows = [], cols = [];
  for (const [f] of list) {
    if (f.fixed) continue;
    if (!rows.includes(f.row)) rows.push(f.row);
    if (!cols.includes(f.col)) cols.push(f.col);
  }
  const at = (r, c) => list.find(([f]) => !f.fixed && f.row === r && f.col === c);
  // A sum group lying inside one row gets a Total cell on that row; one running down rows is totalled under the table.
  const groups = [...new Set(list.map(([f]) => f.sum).filter(Boolean))];
  const rowWise = (g) => new Set(list.filter(([f]) => f.sum === g).map(([f]) => f.row)).size === 1
    && list.filter(([f]) => f.sum === g).length > 1;
  const rowGroup = (r) => groups.find((g) => rowWise(g) && list.some(([f]) => f.sum === g && f.row === r));
  const anyRowWise = groups.some(rowWise);
  const head = `<thead><tr><th></th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}${anyRowWise ? '<th>Total</th>' : ''}</tr></thead>`;
  const body = rows.map((r) => {
    const g = rowGroup(r);
    return `<tr><th scope="row">${esc(r)}</th>${cols.map((c) => {
      const hit = at(r, c);
      return `<td>${hit ? `${input(hit[0], hit[1], hit[0].label)}` : ''}</td>`;
    }).join('')}${anyRowWise ? `<td class="total" ${g ? `data-sum="${g}"` : ''}></td>` : ''}</tr>`;
  }).join('');
  const foot = groups.filter((g) => !rowWise(g)).map((g) => `<p class="sumline">Total of the chances: <b data-sum="${g}"></b></p>`).join('');
  const units = [...new Set(list.filter(([f]) => !f.fixed).map(([f]) => unitText(f.unit)).filter(Boolean))];
  const hint = units.length ? `<p class="sumline">Entered as: ${units.join(', ')}</p>` : '';
  return `<div class="slots-wrap"><table class="slots">${head}<tbody>${body}</tbody></table></div>${foot}${hint}`;
}

function drawSections() {
  const sections = [];
  fields.forEach((f, i) => {
    let s = sections.find((x) => x.name === f.section);
    if (!s) sections.push(s = { name: f.section, tables: [] });
    let t = s.tables.find((x) => x.id === f.table);
    if (!t) s.tables.push(t = { id: f.table, list: [] });
    t.list.push([f, i]);
  });
  $('#sections').innerHTML = sections.map((s) => {
    const wide = (s.tables.some((t) => t.list.length > 12) && !s.name.startsWith('Monsters')) || s.name === 'Kill streak' || s.name === 'Boss & Legion' ? ' wide' : '';
    const extra = s.name === 'Bet steps'
      ? '<div class="steps-actions"><button class="btn" id="step-add">Add a bet step</button><button class="btn" id="step-remove">Remove the last</button></div>' : '';
    const note = s.name === 'Boss & Legion'
      ? '<p class="hint">The first table is how likely a Feature Spin of each tier is to bring 1 to 4 soldiers; the second is the Legion Strength each takes. Then the Armored Giant, its Clear Prize and Giant\'s Treasure, and Revival. A Legion Strength is used only while that soldier count has a chance above 0.</p>' : '';
    return `<section class="card${wide}"><h2>${esc(s.name)}</h2>${note}${extra}${s.tables.map((t) => tableHtml(t.list)).join('')}</section>`;
  }).join('');
  drawSums();
}

function drawSums() {
  const total = sums(fields);
  document.querySelectorAll('[data-sum]').forEach((el) => {
    const v = total[el.dataset.sum] ?? 0;
    el.textContent = `${showValue('ppm', v)}%`;
    el.classList.toggle('bad', v !== PPM);
    el.title = v === PPM ? '' : 'Must be 100.00%';
  });
}

// ---- the checks ----

function check() {
  const errs = checkRules(rulesOf());
  const bad = badFields(fields, typed);
  $('#errors').innerHTML = errs.map((e) => `<li>${esc(e)}</li>`).join('');
  $('#save').disabled = errs.length > 0 || bad.length > 0;
  $('#export').disabled = bad.length > 0;
  drawSums();
  const running = !!worker;
  cancelSim();
  clearSim();
  if (!running) $('#sim-note').textContent = '';
  $('#simulate').disabled = bad.length > 0;
  let saved = false; // the game plays the saved rules only if they pass the checks (else it plays the sheet)
  try { saved = checkRules(JSON.parse(localStorage.getItem(RULES_KEY))).length === 0; } catch { /* none or unreadable */ }
  status(bad.length ? `Not a valid number in: ${bad.join(', ')}. Nothing can be saved, exported or simulated until it is fixed.`
    : errs.length ? `${errs.length} problem${errs.length > 1 ? 's' : ''}: nothing can be saved until they are fixed.`
    : platform ? 'The rules pass the checks.'
      : dirty() ? 'Edited, not saved.' : saved ? 'The game plays these test rules.' : "The game plays the sheet's rules (V7.2).");
  if (platform) drawPlatform(errs);
  return bad.length ? [...errs, 'invalid text'] : errs;
}

function drawAll() {
  typed = new Map();
  drawSections();
  check();
}

$('#sections').addEventListener('input', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.dataset.i == null) return;
  const f = fields[Number(el.dataset.i)];
  if (el.type === 'checkbox') { f.value = el.checked ? 1 : 0; check(); return; }
  const v = parseValue(f.unit, el.value);
  el.classList.toggle('bad', Number.isNaN(v));
  if (Number.isNaN(v)) typed.set(Number(el.dataset.i), el.value);
  else { typed.delete(Number(el.dataset.i)); f.value = v; }
  check();
});
$('#sections').addEventListener('click', (e) => {
  const id = e.target.id;
  if (id !== 'step-add' && id !== 'step-remove') return;
  const rules = rulesOf();
  if (id === 'step-add') rules.betSteps.push((rules.betSteps.at(-1) ?? 0) + 100);
  else if (rules.betSteps.length > 1) rules.betSteps.pop();
  fields = toForm(rules);
  drawAll();
});

// ---- saving, resetting, files ----

function drawPlatform(errs) {
  $('#platform-json').hidden = false;
  if (typed.size) errs = [...errs, 'invalid text'];
  const version = Number($('#p-version').value);
  $('#p-body').value = errs.length ? '' : JSON.stringify({ rules: rulesOf(), version: Number.isInteger(version) ? version : 1, note: $('#p-note').value.trim() || 'Changed the rules' }, null, 1);
}
$('#p-version').addEventListener('input', () => drawPlatform(checkRules(rulesOf())));
$('#p-note').addEventListener('input', () => drawPlatform(checkRules(rulesOf())));
$('#p-copy').addEventListener('click', async () => {
  const t = $('#p-body');
  t.select();
  try { await navigator.clipboard.writeText(t.value); status('Copied.'); } catch { document.execCommand('copy'); }
});

$('#save').addEventListener('click', () => {
  if (check().length) return;
  if (platform) {
    drawPlatform([]);
    status('Copy the body below and send it with PUT /api/admin/rules.');
    return;
  }
  localStorage.setItem(RULES_KEY, JSON.stringify(rulesOf()));
  check();
});
$('#discard').addEventListener('click', () => { fields = toForm(localRules()); drawAll(); });
$('#sheet').addEventListener('click', () => { fields = toForm(structuredClone(RULES)); drawAll(); });
$('#clear').addEventListener('click', () => { localStorage.removeItem(RULES_KEY); fields = toForm(structuredClone(RULES)); drawAll(); });
$('#export').addEventListener('click', () => {
  if (typed.size) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(rulesOf(), null, 1)], { type: 'application/json' }));
  a.download = 'undead-legion-rules.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#import').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    const parsed = JSON.parse(await f.text());
    const r = parsed && typeof parsed === 'object' && 'rules' in parsed ? parsed.rules : parsed; // a bare Rules, or { rules }
    const errs = checkRules(r);
    if (errs.length) throw new Error(errs.join('; '));
    fields = toForm(r);
    drawAll();
    status('Imported, not saved.');
  } catch (err) {
    status(`Not imported: ${err.message}`);
  }
  e.target.value = '';
});

// ---- the simulation ----

let worker = null;
function cancelSim() {
  if (!worker) return;
  worker.terminate();
  worker = null;
  $('#simulate').disabled = false;
  $('#sim-cancel').hidden = true;
  $('#sim-progress').hidden = true;
  $('#sim-note').textContent = 'Cancelled: the settings changed.';
  clearSim();
}
function clearSim() {
  for (const id of ['s-total', 's-total-se', 's-normal', 's-normal-se', 's-feature', 's-feature-se', 's-hit', 's-cap', 's-max', 's-buy-mean', 's-buy-mean-se', 's-buy-rtp', 's-buy-rtp-se', 's-buy-below']) $(`#${id}`).textContent = '—';
}
const target = (t) => `${t.toFixed(2)}%`;
$('#t-total').textContent = target(TARGETS.rtpTotal);
$('#t-normal').textContent = target(TARGETS.rtpNormal);
$('#t-feature').textContent = target(TARGETS.rtpFeature);
const modeOf = () => Number($('#sim-mode').value); // 0 = normal spins, 1 to 3 = a bought Feature Spin of that tier
const showTargets = () => {
  const tier = modeOf();
  $('#buy-figures').hidden = tier === 0;
  $('#sim-table').hidden = tier !== 0;
  if (tier) {
    $('#t-buy-mean').textContent = `${TARGETS.buyMean[tier - 1].toFixed(1)}×`;
    $('#t-buy-rtp').textContent = target(TARGETS.buyRtp[tier - 1]);
  }
};
$('#sim-mode').addEventListener('change', () => { clearSim(); showTargets(); });
showTargets();

function startSim() {
  const rounds = parseValue('int', $('#sim-rounds').value.replaceAll(',', ''));
  const bad = !(rounds >= 1 && rounds <= 100_000_000);
  $('#sim-rounds').classList.toggle('bad', bad);
  if (bad || typed.size || checkRules(rulesOf()).length) return;
  worker?.terminate();
  worker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
  clearSim();
  $('#sim-note').textContent = 'Simulating…';
  $('#simulate').disabled = true;
  $('#sim-cancel').hidden = false;
  const bar = $('#sim-progress');
  bar.hidden = false;
  bar.value = 0;
  const w = worker;
  w.onmessage = ({ data }) => {
    if (data.progress != null) {
      bar.value = data.progress / rounds;
      $('#sim-note').textContent = `Simulating… ${num(data.progress)} of ${num(rounds)} rounds`;
      return;
    }
    w.terminate();
    worker = null;
    $('#simulate').disabled = false;
    $('#sim-cancel').hidden = true;
    bar.hidden = true;
    if (data.error) { $('#sim-note').textContent = `Failed: ${data.error}`; return; }
    const { cap: c, hitRate, maxTotal, rounds: n, buyStats: b } = data.result;
    if (b) {
      $('#s-buy-mean').textContent = `${b.mean.toFixed(2)}×`;
      $('#s-buy-mean-se').textContent = `± ${b.se.toFixed(3)}`;
      $('#s-buy-rtp').textContent = pct(b.rtp);
      $('#s-buy-rtp-se').textContent = `± ${pct(b.se / b.price, 3)}`;
      $('#s-buy-below').textContent = pct(b.belowPrice);
    }
    $('#s-total').textContent = pct(c.rtp);
    $('#s-total-se').textContent = `± ${pct(c.se, 3)}`;
    $('#s-normal').textContent = pct(c.rtpNormal);
    $('#s-normal-se').textContent = `± ${pct(c.seNormal, 3)}`;
    $('#s-feature').textContent = pct(c.rtpFeature);
    $('#s-feature-se').textContent = `± ${pct(c.seFeature, 3)}`;
    $('#s-hit').textContent = `${num(Math.round(hitRate * n))} in ${num(n)} rounds (${pct(hitRate)})`;
    $('#s-cap').textContent = `${num(c.capHits)} in ${num(n)} rounds`;
    $('#s-max').textContent = mult(maxTotal);
    $('#sim-note').textContent = `Done: ${num(n)} ${b ? `bought tier ${modeOf()} rounds` : 'rounds'} under a max win of ${mult(c.cap * 100)}.`;
  };
  w.onerror = (e) => {
    w.terminate();
    worker = null;
    $('#simulate').disabled = false;
    $('#sim-cancel').hidden = true;
    bar.hidden = true;
    $('#sim-note').textContent = `Failed: ${e.message}`;
  };
  w.postMessage({ rules: rulesOf(), rounds, seed: Math.floor(Math.random() * 2 ** 31), buy: modeOf() || undefined });
}
$('#simulate').addEventListener('click', startSim);
$('#sim-cancel').addEventListener('click', () => { cancelSim(); $('#sim-note').textContent = 'Cancelled.'; });
$('#sim-mode').addEventListener('change', cancelSim);
$('#sim-rounds').addEventListener('input', () => $('#sim-rounds').classList.remove('bad'));

// Platform mode (the same /api/status check as main.js): any failure (no server, not JSON) means local.
fetch('/api/status').then((r) => (r.ok ? r.json() : null)).then((s) => {
  platform = !!s?.platform;
  if (platform) {
    $('#save').textContent = 'Show the rules to send';
    $('#clear').hidden = true;
    check();
  }
}).catch(() => {});
drawAll();
