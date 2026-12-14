// The Paytable panel, from the live rules (paytableRows): the reels' odds, the soldiers, the monsters of both worlds
// with their HP and pay in one table, the Feature Spin section (Legion, Undead Lord, Treasure, Revival), the chests, and the rules of a round in plain words.
import { paytableRows } from './game.js';
import { S } from './strings.js';
import { esc, openModal } from './ui.js';

const head = (cols) => `<thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`;
const tr = (cells) => `<tr>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`;

export function openPaytable(rules) {
  const p = paytableRows(rules);
  const list = (values, fmt) => values.map((v) => esc(S.ptValueChance(fmt(v.value), v.chance))).join(', ');
  openModal(S.paytable, `
    <h4>${esc(S.ptOpening)}</h4>
    <table class="pt">${head(S.ptOpeningCols)}<tbody>
      ${p.soldiers.map((s) => tr([S.soldiers[s.type], ...s.odds])).join('')}
      ${p.featureOpening.map((odds, k) => `<tr><td>${esc(S.ptFeatureRow(k + 1))}</td><td colspan="3">${esc(odds)}</td></tr>`).join('')}
      <tr><td>${esc(S.ptBlank)}</td><td colspan="3">${esc(p.blank)}</td></tr>
    </tbody></table>
    <h4>${esc(S.ptSoldiers)}</h4>
    <table class="pt">${head(S.ptSoldierCols)}<tbody>
      ${p.soldiers.map((s) => tr([S.soldiers[s.type], s.hp, ...s.atk])).join('')}
    </tbody></table>
    <h4>${esc(S.ptMonsters)}</h4>
    <table class="pt">${head(S.ptMonsterCols)}<tbody>
      ${p.monsterRows.map((m) => tr([m.name, m.normalHp, m.normalPay, m.featureHp, m.featurePay])).join('')}
    </tbody></table>
    <h4>${esc(S.ptFeatureSection)}</h4>
    <table class="pt monsters">${head(S.ptLegionCols)}<tbody>
      ${p.feature.legion.map((row, k) => `<tr><th scope="row">${esc(S.ptTier(k + 1))}</th>${row.map((c) => `<td><b>${esc(c.chance)}</b><small>${esc(c.strength)}</small></td>`).join('')}</tr>`).join('')}
    </tbody></table>
    <p class="rules-text">${esc(S.ptLegionNote)}</p>
    <table class="pt">${head(S.ptBossCols)}<tbody>
      ${[0, 1, 2].map((k) => tr([S.ptTier(k + 1), p.feature.quotas[k], p.feature.bossHps[k], p.feature.counters[k], p.feature.prizes[k]])).join('')}
    </tbody></table>
    <p class="rules-text">${esc(S.ptTreasure(p.feature.treasure))}</p>
    <p class="rules-text">${esc(S.ptBossExtras(p.feature))}</p>
    <h4>${esc(S.ptChests)}</h4>
    <ul class="chests">
      <li class="heal"><b>${esc(S.ptHeal(p.chests.heal.chance))}</b><span>${list(p.chests.heal.values, S.ptHealValue)}</span></li>
      <li class="gold"><b>${esc(S.ptGold(p.chests.gold.chance))}</b><span>${list(p.chests.gold.values, S.ptTimes)}</span></li>
      <li class="feature"><b>${esc(S.ptPurple(p.chests.feature.normal, p.chests.feature.feature))}</b><span>${p.chests.feature.tiers
        .map((c, k) => esc(S.ptValueChance(S.ptTier(k + 1), c))).join(', ')}</span></li>
    </ul>
    <h4>${esc(S.ptStreak)}</h4>
    <p class="rules-text">${p.streak.map((m, k) => esc(S.ptStreakItem(k + 1, m))).join(', ')}</p>
    <h4>${esc(S.ptBoosts)}</h4>
    <table class="pt">${head([...S.ptBoostCols, ...p.featureBoosts.values])}<tbody>
      ${p.featureBoosts.tiers.map((row, k) => tr([S.ptTier(k + 1), ...row])).join('')}
    </tbody></table>
    ${p.buy ? `<h4>${esc(S.buyTitle)}</h4>${p.buy.enabled
      ? `<table class="pt">${head(S.ptBuyCols)}<tbody>${p.buy.prices.map((x, k) => tr([S.ptTier(k + 1), S.ptCount(p.soldierRanges[k]), S.ptPrice(x)])).join('')}</tbody></table>
    <p class="rules-text">${esc(S.buyNote)}</p>`
      : `<p class="rules-text">${esc(S.ptBuyOff)}</p>`}` : ''}
    <h4>${esc(S.ptRules)}</h4>
    <ul class="rules-list">${S.ptRuleLines(p).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`);
}
