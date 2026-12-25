// Building blocks for the screen: a tiny element builder, card faces, unit descriptions.
import { CARDS, FACTIONS, KEYWORDS, MOVE_NAMES, ATTACK_NAMES, TYPE_NAMES, RARITY_NAMES, COLOSSUS, artOf } from './cards.js';
import { atkOf, hpOf, armorOf, moveOf, isDisabled, isComplete } from './engine.js';

// For putting text from players (names, messages) inside an html string
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function h(tag, attrs = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

export const artUrl = (id) => `art/cards/${artOf(id)}.jpg`;
export const leaderUrl = (f) => `art/cards/leader_${f}.jpg`;
// A unit's picture: the finished Colossus gets its own
export const unitArt = (u) => (u.kw && u.kw.colossus ? 'art/cards/mc_colossus.jpg' : artUrl(u.card));

export const ICONS = {
  sentry: '<svg viewBox="0 0 24 24" width="70%" height="70%"><path fill="currentColor" d="M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 110-8 4 4 0 010 8zm0-2.2a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" width="70%" height="70%"><path fill="currentColor" d="M12 2 4 5v6c0 5 3.5 9.5 8 11 4.5-1.5 8-6 8-11V5z"/></svg>',
  poison: '<svg viewBox="0 0 24 24" width="70%" height="70%"><path fill="currentColor" d="M12 2s-7 8-7 13a7 7 0 0014 0c0-5-7-13-7-13z"/></svg>',
  emp: '<svg viewBox="0 0 24 24" width="70%" height="70%"><path fill="currentColor" d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="62%" height="62%"><path fill="currentColor" d="M6 2h12v20l-6-4-6 4z"/></svg>',
  crown: '<svg viewBox="0 0 24 24" width="78%" height="78%"><path fill="currentColor" d="M3 18h18v3H3zM3 7l5 4 4-7 4 7 5-4-2 10H5z"/></svg>',
  hive: '<svg viewBox="0 0 24 24" width="74%" height="74%"><path fill="currentColor" d="M12 2l8 4.6v9.2L12 20.4 4 15.8V6.6zM12 7a5 5 0 100 10 5 5 0 000-10z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="60%" height="60%"><path fill="currentColor" d="M7 10V7a5 5 0 0110 0v3h2v12H5V10zm2 0h6V7a3 3 0 00-6 0z"/></svg>',
};

export function moveText(m) {
  if (!m || m.k === 'none') return 'Fixed';
  if (m.k === 'leap') return 'Leap';
  if (m.k === 'step' && (m.n || 1) === 1) return 'Step';
  return `${MOVE_NAMES[m.k]} ${m.n}`;
}
export function attackText(a) {
  if (!a || a.k === 'none') return '';
  return a.k === 'melee' || a.k === 'sweep' ? ATTACK_NAMES[a.k] : `${ATTACK_NAMES[a.k]} ${a.n}`;
}

const FORM = { unit: '', structure: 'Structure', tactic: 'Tactic', frame: 'Frame', part: 'Part', king: 'King', component: 'Colossus part', corepart: 'Colossus upgrade' };
export function cardLine(d) {
  if (d.form === 'part') {
    const g = d.give, bits = [d.socket[0].toUpperCase() + d.socket.slice(1)];
    if (g.attack) bits.push(attackText(g.attack));
    if (g.move) bits.push(moveText(g.move));
    if (g.hp) bits.push(`+${g.hp} HP`);
    if (g.atkBonus) bits.push(`+${g.atkBonus} ATK`);
    if (g.moveBonus) bits.push(`+${g.moveBonus} move`);
    return bits.join(' · ');
  }
  if (d.form === 'frame') return `Frame · ${d.sockets.map((k) => k[0].toUpperCase() + k.slice(1)).join(', ')}`;
  if (d.form === 'tactic') return 'Tactic';
  if (d.form === 'corepart') return 'Colossus upgrade';
  return [FORM[d.form], moveText(d.move), attackText(d.attack)].filter(Boolean).join(' · ');
}

export function keywordsOf(kw = {}) {
  const out = [];
  for (const k of Object.keys(kw)) if (kw[k] && KEYWORDS[k]) out.push(KEYWORDS[k]);
  return out;
}

// A card face. opts: cost (shown cost, if it differs), big, cls, owned/locked counts for the deck builder
export function cardEl(id, opts = {}) {
  const d = CARDS[id];
  const cost = opts.cost ?? d.cost;
  const stats = [];
  if (['unit', 'structure', 'component', 'king'].includes(d.form)) {
    stats.push(d.attack && d.attack.k !== 'none' ? h('span.a', {}, d.atk) : h('span'), h('span.h', {}, d.hp));
  } else if (d.form === 'frame') stats.push(h('span'), h('span.h', {}, d.hp));
  else if (d.form === 'part' && d.give.attack) stats.push(h('span.a', {}, d.give.atk), h('span'));
  const el = h(`div.card.t-${d.type}.r-${d.rarity}${opts.big ? '.big' : ''}`, { class: opts.cls },
    h('div.art', { style: { backgroundImage: `url(${artUrl(id)})` } }),
    d.form === 'king' ? null : h('div.cost' + (cost < d.cost ? '.cheaper' : ''), {}, cost),
    h('div.type', {}, d.form === 'king' ? 'King' : TYPE_NAMES[d.type]),
    d.rarity !== 'common' ? h('div.gem', { title: RARITY_NAMES[d.rarity] }) : null,
    h('div.foot', {},
      h('div.name', {}, d.name),
      h('div.line', {}, cardLine(d)),
      h('div.text', {}, d.text)),
    stats.length ? h('div.stats', {}, stats) : null);
  return el;
}

// Keyword explanations for a card or unit, as a list under the big card
export function keywordList(kw) {
  const kws = keywordsOf(kw);
  if (!kws.length) return null;
  return h('ul.kwlist', {}, kws.map((t) => { const [b, ...rest] = t.split(':'); return h('li', {}, h('b', {}, b + ':'), rest.join(':')); }));
}

// What a unit on the board can do right now, in words
export function unitFacts(s, u) {
  const bits = [];
  const a = atkOf(s, u);
  bits.push(`${hpOf(u)}/${u.maxHp} HP`);
  if (u.attack.k !== 'none' || u.attack2) bits.push(`ATK ${a}`);
  const arm = armorOf(s, u);
  if (arm) bits.push(`Armor ${arm}`);
  bits.push(moveText(moveOf(u)));
  if (u.attack.k !== 'none') bits.push(attackText(u.attack));
  if (u.attack2) bits.push(attackText(u.attack2));
  return bits.join(' · ');
}

export function unitStatus(s, u, me) {
  if (isDisabled(s, u)) return 'Frozen (EMP, stasis or stone) until its owner’s next turn';
  if (u.kw.sentry) return 'Sentry: fires on its own at the end of each enemy turn';
  if (u.owner !== s.active) return u.owner === me ? 'Waiting for your turn' : '';
  if (u.fresh) return 'Just arrived: it can act next turn';
  if (u.attacked) return 'Done for this turn';
  if (u.moved) return 'Moved: it can still attack';
  return 'Ready to move and attack';
}

export function unitCardEl(s, u) {
  const d = CARDS[u.card];
  const el = cardEl(u.card, { big: true });
  if (u.kw.colossus) el.querySelector('.art').style.backgroundImage = `url(${unitArt(u)})`;
  const stats = el.querySelector('.stats');
  if (stats) stats.remove();
  const foot = el.querySelector('.foot');
  foot.querySelector('.line').textContent = unitFacts(s, u);
  if (u.kind === 'contraption') {
    const parts = u.parts.map((p, j) => (p ? CARDS[p].name : `(empty ${u.sockets[j]})`));
    foot.querySelector('.text').textContent = (d.text ? d.text + ' ' : '') + 'Parts: ' + parts.join(', ') + '.' + (u.kw.sentry ? ' No drive, so it is a Sentry tower.' : '');
  }
  if (u.docked) {
    foot.querySelector('.name').textContent = isComplete(u) ? 'The Colossus' : 'Colossus Core';
    const have = COLOSSUS.filter((id) => u.docked.includes(id)).map((id) => CARDS[id].name);
    const need = COLOSSUS.filter((id) => !u.docked.includes(id)).map((id) => CARDS[id].name);
    foot.querySelector('.text').textContent = isComplete(u)
      ? 'Fully assembled. Titan Beam: hits any enemy within 4. Sweep hits everything next to it. If it falls, you lose.'
      : `Your King. Docked: ${have.length ? have.join(', ') : 'nothing yet'}. Still needs: ${need.join(', ')}.`;
  }
  if (u.token && !u.kw.king && !u.kw.synapse) foot.querySelector('.name').textContent = d.name + ' (summoned)';
  return el;
}

export function leaderEl(f) {
  const L = FACTIONS[f].leader;
  return h('div.card.big.t-special', {},
    h('div.art', { style: { backgroundImage: `url(${leaderUrl(f)})` } }),
    h('div.type', {}, 'Leader power'),
    h('div.foot', {}, h('div.name', {}, L.power), h('div.line', {}, `${L.name} · charges in 3 turns`), h('div.text', {}, L.text)));
}
