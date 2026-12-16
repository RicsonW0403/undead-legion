// Title bar, right-side tools, battle overlays, bottom betting controls and dialogs.
// This module renders the view and reports taps. main.js owns the state.
import { AUTO_COUNTS, FEATURE_TESTS } from './game.js';
import { coins } from './format.js';
import { S } from './strings.js';

const $ = (sel) => document.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICON_SOUND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>';
const ICON_MUTED = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>';

const label = (el, text) => { el.title = text; el.setAttribute('aria-label', text); };
const stat = (id, name) => { $(`#${id} .stat-label`).textContent = name; };

/**
 * Fills in the words and wires the controls. `on`: betDown(), betUp(), spin(), auto() (Auto or Stop pressed),
 * autoPick(n), speed(), skip() (the Spin button pressed while it reads STOP), topUp(), paytable(), history(), buy(), mute(), home(event), tap() (any press: unlocks sound),
 * battle(mode) (the Auto / Manual Battle dialog: 'auto' or 'manual'), sceneTap(event) (a tap on the canvas: the lever, or a Strike),
 * and in local mode only featureTest(kind): the Auto menu then also offers the test triggers (FEATURE_TESTS).
 */
export function createUI(on) {
  $('#logo').textContent = S.title;
  stat('balance', S.balance);
  stat('bet', S.bet);
  stat('win', S.win);
  $('#bet-down').textContent = S.betDownMark;
  $('#bet-up').textContent = S.betUpMark;
  label($('#bet-down'), S.betDown);
  label($('#bet-up'), S.betUp);
  $('#spin-btn .act-name').textContent = S.spin;
  $('#topup-btn').textContent = S.topUp;
  label($('#speed-btn'), S.speed);
  label($('#home-btn'), S.allGames);
  label($('#pay-btn'), S.paytable);
  label($('#hist-btn'), S.history);
  $('#buy-btn .act-name').textContent = S.buyTitle;
  label($('#buy-btn'), S.buyTitle);
  label($('#mute-btn'), S.mute); // a toggle: "Mute", pressed while muted
  $('#battle-title').textContent = S.battleTitle;
  $('#battle-auto').textContent = S.autoBattle;
  $('#battle-manual').textContent = S.manualBattle;
  $('#battle-dialog .battle-note').textContent = S.battleNote;
  const close = $('#modal .close');
  close.textContent = S.closeMark;
  label(close, S.close);
  const menu = $('#auto-menu');
  menu.setAttribute('aria-label', S.autoMenu);
  menu.innerHTML = AUTO_COUNTS.map((n) => `<button role="menuitem" data-n="${n}">${esc(S.autoCount(n))}</button>`).join('')
    + (on.featureTest ? `<div class="menu-tests" role="group" aria-label="${esc(S.featureTests)}"><span class="menu-head">${esc(S.featureTests)}</span>${
      FEATURE_TESTS.map((k) => `<button role="menuitem" data-test="${k}" title="${esc(S.featureTestLong(k))}" aria-label="${esc(S.featureTestLong(k))}">${esc(S.featureTest(k))}</button>`).join('')}</div>` : '');
  menu.classList.toggle('has-tests', !!on.featureTest);

  const wire = (sel, fn) => $(sel).addEventListener('click', (e) => { on.tap?.(); fn(e); });
  wire('#bet-down', () => on.betDown());
  wire('#bet-up', () => on.betUp());
  // Spin, STOP while a round plays (render's spinFace), or Strike. Spin and STOP sink as they are pressed (80 ms).
  const spin = $('#spin-btn');
  wire('#spin-btn', () => {
    if (!spin.classList.contains('strike')) {
      spin.classList.remove('pressed');
      void spin.offsetWidth; // a press during the last one's sink starts it again
      spin.classList.add('pressed');
    }
    if (spin.dataset.press === 'skip') on.skip();
    else on.spin();
  });
  spin.addEventListener('animationend', (e) => { if (e.animationName === 'sink') spin.classList.remove('pressed'); });
  wire('#auto-btn', () => on.auto());
  wire('#speed-btn', () => on.speed());
  wire('#topup-btn', () => on.topUp());
  const drawer = $('#game-drawer');
  wire('#drawer-btn', () => drawer.showModal());
  wire('#drawer-close', () => drawer.close());
  drawer.addEventListener('click', e => {
    if (e.target === drawer && e.clientX < drawer.getBoundingClientRect().left) drawer.close();
  });
  wire('#pay-btn', () => { drawer.close(); on.paytable(); });
  wire('#hist-btn', () => { drawer.close(); on.history(); });
  wire('#buy-btn', () => on.buy());
  wire('#mute-btn', () => on.mute());
  // The dialog's button is hidden as it is pressed: its focus is dropped, so Space and Enter reach the page (a Strike).
  wire('#battle-auto', (e) => { e.currentTarget.blur(); on.battle?.('auto'); });
  wire('#battle-manual', (e) => { e.currentTarget.blur(); on.battle?.('manual'); });
  $('#scene').addEventListener('click', (e) => { on.tap?.(); on.sceneTap?.(e); });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-n], button[data-test]');
    if (!b) return;
    on.tap?.();
    closeAutoMenu();
    if (b.dataset.n) on.autoPick(Number(b.dataset.n));
    else on.featureTest(b.dataset.test === 'chest' ? 'chest' : Number(b.dataset.test));
  });
  // A tap anywhere else closes the picker.
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.auto-wrap')) closeAutoMenu(); });
  const home = $('#home-btn');
  home.addEventListener('click', (e) => { on.tap?.(); on.home?.(e); });
  // In the hub's iframe ⌂ has no href (it asks the hub to close the game): Enter and Space press it like a button.
  home.addEventListener('keydown', (e) => {
    if (home.hasAttribute('href') || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    home.click();
  });
  close.addEventListener('click', closeModal);
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
}

/**
 * The Spin button from a view (render's): `state` 'strike' for the whole Manual fight (enabled with its seconds while a
 * Strike is pending, else disabled and bare), else 'stop' while a round plays (enabled: its press skips), else 'spin'
 * (enabled when a spin can start). `press`: what a click does, 'skip' or 'spin' (on.spin: a spin, or the Strike).
 */
export function spinFace(v) {
  if (v.battle?.mode === 'manual') {
    const pending = v.battle.phase === 'strike';
    return { state: 'strike', name: S.strike, price: pending ? S.strikeLeft(seconds(v.battle.leftMs)) : '', disabled: !v.canSpin, press: 'spin' };
  }
  if (v.playing) return { state: 'stop', name: S.stopMark, price: S.stop, disabled: false, press: 'skip' };
  return { state: 'spin', name: S.spin, price: S.spinCost(coins(v.bet)), disabled: !v.canSpin, press: 'spin' };
}

/** How long the WIN box rolls from 0 up to a round's win (ms). */
export const ROLL_MS = 700;
/** An amount as WIN shows it (coins(): "1,234.56", or "1,234" when whole) in cents, or null if it isn't one. */
const centsOf = (text) => {
  const s = String(text);
  if (!/^\d{1,3}(,\d{3})*(\.\d{2})?$/.test(s)) return null;
  const [whole, frac = '00'] = s.replaceAll(',', '').split('.');
  return Number(whole) * 100 + Number(frac);
};
/**
 * WIN `ms` into its roll to `text` (an amount): rising evenly from 0, floored, with the win's own decimals (two all the
 * way when it has cents, none when it is whole), and the win itself from ROLL_MS on. `reduced` (prefers-reduced-motion):
 * the win at once. Anything that isn't an amount is shown as it is.
 */
export function rollWin(text, ms, reduced = false) {
  const cents = centsOf(text);
  if (cents == null || reduced || ms >= ROLL_MS) return text;
  const whole = cents % 100 === 0;
  const now = Math.floor((cents * Math.max(0, ms)) / ROLL_MS);
  const digits = whole ? 0 : 2;
  return (whole ? Math.floor(now / 100) : now / 100).toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
/**
 * Whether WIN rolls as it changes `from` → `to`: a round's win above 0 shown where the placeholder stood, after a round
 * played (`played`: not the last round's win shown on load).
 */
export const rollsWin = ({ from, to, played }) => played && from === S.placeholder && to !== from && (centsOf(to) ?? 0) > 0;

/** WIN's roll: the text it rolls to, its start (a frame's time, set on its first frame) and that frame's request. */
const roll = { to: null, start: null, frame: 0 };
/** What WIN shows (the view's text, as render last had it), and whether a round has played since it last changed. */
const winShown = { text: null, played: false };
const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function stopRoll() {
  cancelAnimationFrame(roll.frame);
  roll.to = null;
  const box = $('#win');
  box.classList.remove('rolling');
  box.querySelector('b').style.minWidth = '';
}
/** WIN shows `text`: a played round's win above 0 rolls up to it (ROLL_MS, the box glowing gold), unless motion is reduced. */
function showWin(text, played) {
  const box = $('#win');
  const from = winShown.text;
  winShown.text = text;
  stopRoll();
  box.classList.toggle('won', played && (centsOf(text) ?? 0) > 0);
  const b = box.querySelector('b');
  if (!rollsWin({ from, to: text, played }) || reducedMotion()) {
    b.textContent = text;
    return;
  }
  roll.to = text;
  roll.start = null;
  box.classList.add('rolling');
  // As wide as the win from the start, so the bar doesn't shift as the number grows.
  b.textContent = text;
  b.style.minWidth = `${b.offsetWidth}px`;
  b.textContent = rollWin(text, 0);
  const step = (now) => {
    if (roll.to !== text) return;
    roll.start ??= now;
    const ms = now - roll.start;
    b.textContent = rollWin(text, ms);
    if (ms >= ROLL_MS) return stopRoll();
    roll.frame = requestAnimationFrame(step);
  };
  roll.frame = requestAnimationFrame(step);
}

/**
 * Draws the controls from a view: { balance (cents or null), local, bet, win (text), canSpin, betDown, betUp (each
 * enabled), auto (left, or null while Auto is off), canAuto, playing (Spin reads STOP), speedText, showTopUp, topUpBusy,
 * muted, home (show ⌂), homeHref, buy: { shown, enabled, from (the cheapest tier's cost, cents) } (Buy Feature, beside Spin),
 * battle: { phase, mode, leftMs } (src/battle.js view: the dialog while 'choosing'; Spin is Strike through a Manual fight, with its seconds while 'strike') }.
 * WIN rolls up to a round's win as it is shown (showWin).
 */
export function render(v) {
  const bal = $('#balance');
  bal.querySelector('b').textContent = v.balance == null ? S.placeholder : coins(v.balance);
  bal.title = v.local ? S.demoCoins : S.coins;
  $('#bet b').textContent = coins(v.bet);
  if (v.playing) winShown.played = true;
  if (v.win !== winShown.text) {
    showWin(v.win, winShown.played);
    winShown.played = !!v.playing;
  }
  $('#bet-down').disabled = !v.betDown;
  $('#bet-up').disabled = !v.betUp;
  const spin = $('#spin-btn');
  const face = spinFace(v);
  spin.disabled = face.disabled;
  spin.dataset.press = face.press;
  spin.classList.toggle('strike', face.state === 'strike');
  spin.classList.toggle('stop', face.state === 'stop');
  spin.querySelector('.act-name').textContent = face.name;
  spin.querySelector('.act-price').textContent = face.price;
  if (face.state === 'stop') label(spin, S.stop);
  else { spin.removeAttribute('title'); spin.removeAttribute('aria-label'); }
  const dialog = $('#battle-dialog');
  dialog.hidden = v.battle?.phase !== 'choosing';
  if (!dialog.hidden) {
    const tier = v.bossTier;
    dialog.dataset.tier = tier;
    const reward = v.bossRules.prize[tier - 1] / 100;
    const values = v.bossRules.treasure.map(entry => entry.value / 100);
    dialog.querySelector('#battle-reward').textContent = S.battleReward(reward);
    const mults = dialog.querySelector('#battle-mults');
    mults.replaceChildren(...values.map(value => {
      const chip = document.createElement('span');
      chip.textContent = S.battleTreasure(value);
      return chip;
    }));
    dialog.querySelector('.battle-left').textContent = S.battleCountdown(seconds(v.battle.leftMs));
  }
  $('#buy-btn').hidden = !v.buy?.shown;
  $('#buy-btn').disabled = !v.buy?.enabled;
  $('#buy-btn .act-price').textContent = v.buy?.from == null ? '' : S.buyFrom(coins(v.buy.from));
  const auto = $('#auto-btn');
  auto.textContent = v.auto ? S.autoStop(v.auto.left) : S.auto;
  auto.disabled = v.auto ? false : !v.canAuto;
  auto.classList.toggle('on', !!v.auto);
  if (v.auto || !v.canAuto) closeAutoMenu();
  $('#speed-btn').textContent = v.speedText;
  // In place of Auto: never while a round plays, so the buttons don't move under the player's finger.
  $('#topup-btn').hidden = !v.showTopUp;
  $('#topup-btn').disabled = !!v.topUpBusy;
  $('.auto-wrap').hidden = !!v.showTopUp;
  $('#mute-btn').innerHTML = v.muted ? ICON_MUTED : ICON_SOUND;
  $('#mute-btn').setAttribute('aria-pressed', String(!!v.muted)); // pressed = muted
  const home = $('#home-btn');
  home.hidden = !v.home;
  if (v.home && v.homeHref) {
    home.href = v.homeHref;
    home.removeAttribute('role');
    home.removeAttribute('tabindex');
  } else {
    home.removeAttribute('href');
    home.setAttribute('role', 'button');
    home.tabIndex = 0;
  }
}

/** Whole seconds left, rounded up (a countdown shows 15 … 1). */
const seconds = (ms) => Math.max(0, Math.ceil(ms / 1000));

/**
 * Fits the warning over the lane: above the window's bottom edge (in short landscape windows, the scene's), under the
 * reels in portrait when the full warning fits there.
 */
export function placeBattle(layout) {
  const el = $('#battle-dialog');
  if (!layout || el.hidden) return;
  const { width, height, lane, landscape, reels } = layout;
  const bottom = (landscape && height < 440 ? height : lane.bottom ?? height) - 6;
  const cx = landscape ? lane.x + lane.w / 2 : width / 2;
  const room = landscape ? lane.w : width;
  const top = !landscape && bottom - reels.y - reels.h >= 244 ? reels.y + reels.h + 4 : 6;
  let w = Math.min(500, room - 12);
  el.style.width = Math.floor(w) + 'px';
  // Button touch targets stay 44px tall as the rest of the panel scales.
  if (el.offsetHeight > bottom - top) {
    w *= (bottom - top - 54) / (el.offsetHeight - 54);
    el.style.width = Math.floor(w) + 'px';
  }
  const h = el.offsetHeight;
  const cy = Math.max(top + h / 2, Math.min((lane.top + lane.ground) / 2, bottom - h / 2));
  el.style.left = Math.round(cx) + 'px';
  el.style.top = Math.round(cy) + 'px';
}

/**
 * Covers the page with a message (the session ended, or the game can't load in server mode) and, when `href` is
 * given, a link to the games site. The game under it stays as it was but can't be reached.
 */
export function blockPage(text, linkText, href) {
  let el = $('#blocked');
  if (!el) {
    el = document.createElement('div');
    el.id = 'blocked';
    el.className = 'blocked';
    el.setAttribute('role', 'alert');
    document.body.append(el);
  }
  closeModal();
  el.innerHTML = `<p>${esc(text)}</p>${href ? `<a class="blocked-link" href="${esc(href)}">${esc(linkText)}</a>` : ''}`;
}

export function toggleAutoMenu() {
  const menu = $('#auto-menu');
  const open = menu.hidden;
  menu.hidden = !open;
  $('#auto-btn').setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('button')?.focus();
}
export function closeAutoMenu() {
  $('#auto-menu').hidden = true;
  $('#auto-btn').setAttribute('aria-expanded', 'false');
}
export const autoMenuOpen = () => !$('#auto-menu').hidden;

/** The line over the scene: { text, kind } (kind: 'win' | 'big' | 'refund' | 'info' | 'bad'), and a note under it; null clears. */
export function showLine(line, note = null) {
  const el = $('#line');
  el.hidden = !line && !note;
  el.className = `line${line ? ` ${line.kind}` : ''}`;
  el.querySelector('.line-text').textContent = line ? line.text : '';
  el.querySelector('.line-note').textContent = note ?? '';
  el.querySelector('.line-note').hidden = !note;
}
export const lineText = () => [...$('#line').querySelectorAll('span')].map((s) => s.textContent).filter(Boolean).join(' · ');

/**
 * Puts the line over free sky or ground, from the scene's layout (CSS px): landscape, on the ground under the lane inside
 * the battle window; portrait, between the cabinet and the battle window (above the cabinet when only
 * that gap fits it; else inside the window in the end banner's place, under its stats bar), so it never covers a
 * symbol or the stats.
 */
export function placeLine(layout) {
  const el = $('#line');
  if (!layout) return;
  const { landscape, width, height, reels, lane } = layout;
  const win = layout.window ?? { y: lane.top };
  const bar = layout.bar ?? { y: lane.top, h: 0 };
  // The width first: it decides how many rows the text wraps to, and so the height.
  el.style.maxWidth = `${Math.max(120, Math.round(landscape ? lane.w - 8 : width - 16))}px`;
  const h = el.offsetHeight || 30;
  let cx = width / 2;
  let cy;
  let inset = false;
  if (landscape) {
    const bottom = lane.bottom ?? height;
    cx = lane.x + lane.w / 2;
    cy = bottom - lane.ground >= h + 4 ? (lane.ground + bottom) / 2 : bottom - h / 2 - 2;
  } else {
    const below = win.y - (reels.y + reels.h);
    if (below >= h + 4) cy = reels.y + reels.h + below / 2;
    else if (reels.y >= h + 4) cy = reels.y / 2;
    else {
      // No free band (a small phone, a long line): in the end banner's place, under the stats bar, on a solid plate so
      // the banner (the same total) doesn't show through it.
      const banner = layout.banner ?? { y: bar.y + bar.h, h };
      cy = Math.max(bar.y + bar.h + 3 + h / 2, banner.y + banner.h / 2);
      inset = true;
    }
  }
  el.classList.toggle('inset', inset);
  el.style.left = `${Math.round(cx)}px`;
  el.style.top = `${Math.round(cy)}px`;
}

/**
 * The Buy Feature dialog: a row per tier (soldiers, price in bets, cost in coins) with a Buy button, disabled when the
 * balance can't cover it, then the note. `buy` = { prices, bet, balance, ranges } in cents, `ranges` the { min, max } soldiers of tier 1, 2, 3; onBuy(tier, price) runs after the
 * dialog has closed, with the price (× the bet) the row showed.
 */
export function openBuy({ prices, bet, balance, ranges }, onBuy) {
  const rows = prices.map((price, k) => {
    const cost = bet * price;
    return `<li class="buy-row"><span class="buy-tier">${esc(S.buyTier(k + 1, ranges[k]))}</span><span class="buy-price">${esc(S.buyPrice(price))}</span>`
      + `<span class="buy-cost">${esc(S.buyCost(coins(cost)))}</span><button class="buy-go" data-tier="${k + 1}"${balance == null || balance < cost ? ' disabled' : ''}>${esc(S.buy)}</button></li>`;
  }).join('');
  const body = openModal(S.buyTitle, `<ul class="buy-list">${rows}</ul><p class="rules-text">${esc(S.buyNote)}</p>`);
  body.querySelector('.buy-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tier]');
    if (!b || b.disabled) return;
    closeModal();
    const tier = Number(b.dataset.tier);
    onBuy(tier, prices[tier - 1]);
  });
}

export function openModal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal .modal-body').innerHTML = html;
  $('#modal').hidden = false;
  $('#modal .close').focus();
  return $('#modal .modal-body');
}
export function closeModal() { $('#modal').hidden = true; }
export const modalOpen = () => !$('#modal').hidden;
