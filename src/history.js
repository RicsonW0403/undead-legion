// The History panel: the player's spins, newest first, 20 at a time. Each row has its time, cost (the bet; a Buy Feature's price), opening (soldier,
// Feature Spin or blank), multiplier and win. A spin not shown yet (the round on screen, or one a reload will
// replay) shows neither its multiplier nor its win: they never reach the DOM. Tapping a row whose events are still
// held (getSpin returns them) replays it watch-only, through `onReplay(spin)`; an older row says "Replay not kept".
import { coins, mult } from './format.js';
import { S } from './strings.js';
import { esc, openModal } from './ui.js';

const time = (ms) => new Date(ms).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** The opening as words: "Infantry L1", "Feature Spin T2", "Blank", or the placeholder; "Buy · Feature Spin T2" for a buy of that tier. */
export function openingText(o, buy = null) {
  if (buy != null) return S.buyOpening(buy);
  if (!o) return S.placeholder;
  if (o.kind === 'soldier') return S.soldierOpening(S.soldiers[o.type] ?? S.placeholder, o.level);
  if (o.kind === 'feature') return S.featureOpening(o.tier);
  if (o.kind === 'blank') return S.blankOpening;
  return S.placeholder;
}

const shown = (sp) => sp.seenAt != null;

function row(sp, hideId) {
  const hidden = !shown(sp) || String(sp.id) === hideId;
  const tail = hidden
    ? `<td colspan="2" class="muted">${esc(S.inPlay)}</td>`
    : sp.refunded
      ? `<td>${esc(S.placeholder)}</td><td class="muted">${esc(S.refundedShort)}</td>`
      : `<td>${esc(mult(sp.total))}</td><td class="${sp.payout > 0 ? 'good' : ''}">${esc(coins(sp.payout))}</td>`;
  const tap = hidden ? '' : ' class="tap" tabindex="0"';
  return `<tr data-id="${esc(sp.id)}"${tap}><td>${esc(time(sp.createdAt))}</td><td>${esc(coins(sp.cost ?? sp.bet))}</td>`
    + `<td>${esc(openingText(sp.opening, sp.buy))}</td>${tail}</tr>`;
}

/**
 * Opens the panel; the first page's errors reject. `hideId`: the spin on screen, whose result is not shown yet.
 * `onReplay(spin)`: a tapped row's spin with its events; `onError(code)`: a later page or a replay failed to load.
 */
export async function openHistory(backend, { hideId = null, onReplay, onError } = {}) {
  const body = openModal(S.history, `
    <table class="history"><thead><tr>${S.historyCols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody></tbody></table>
    <p class="empty" hidden>${esc(S.historyEmpty)}</p>
    <button class="more" hidden>${esc(S.loadMore)}</button>
    <p class="rules-text">${esc(S.historyNote)}</p>`);
  const tbody = body.querySelector('tbody');
  const more = body.querySelector('.more');
  const hide = hideId == null ? null : String(hideId);
  let count = 0;
  let next = null;

  async function load(before) {
    const page = await backend.spins(before == null ? {} : { before });
    count += page.spins.length;
    tbody.insertAdjacentHTML('beforeend', page.spins.map((sp) => row(sp, hide)).join(''));
    next = page.next;
    more.hidden = next == null;
    body.querySelector('.empty').hidden = count > 0;
  }

  let busy = false;
  async function tap(tr) {
    if (busy || !tr.classList.contains('tap')) return;
    busy = true;
    try {
      const { spin } = await backend.getSpin(tr.dataset.id);
      if (Array.isArray(spin.events) && spin.events.length > 0 && spin.seenAt != null) onReplay?.(spin);
      else notKept(tr);
    } catch {
      onError?.('replay');
    } finally {
      busy = false;
    }
  }
  function notKept(tr) {
    tr.classList.remove('tap');
    tr.removeAttribute('tabindex');
    if (!tr.nextElementSibling?.classList.contains('detail')) {
      tr.insertAdjacentHTML('afterend', `<tr class="detail"><td colspan="5" class="muted">${esc(S.replayNotKept)}</td></tr>`);
    }
  }
  tbody.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) void tap(tr); });
  tbody.addEventListener('keydown', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); void tap(tr); }
  });
  // Show older: one page at a time (the button is disabled meanwhile); a failure leaves it to try again.
  more.addEventListener('click', async () => {
    if (busy || next == null) return;
    busy = true;
    more.disabled = true;
    try {
      await load(next);
    } catch {
      onError?.('history');
    } finally {
      busy = false;
      more.disabled = false;
    }
  });
  await load();
}
