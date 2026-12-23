// A simple bot: one step at a time, it tries every unit move/attack and every card, looks at the board as it would be
// once the enemy's Sentries have fired, and keeps the best. Card plays are picked as a set that fits the Command
// left, so it doesn't blow everything on one big card. Good enough to learn the game against; not a strong player.
import { CARDS } from './cards.js';
import {
  apply, clone, endEffects, legalActions, targetsFrom, moveTargets, canBreach, canAct, costOf,
  hpOf, atkOf, unitAt, RELICS, enemyKeepRow, moveOf, cheb,
} from './engine.js';

const WIN = 1e6;

function unitValue(s, u) {
  const hp = hpOf(u), atk = atkOf(s, u);
  let v = 1 + hp * 0.7 + atk * 1.2 + u.armor * 0.9;
  if (u.kw.sentry) v += 1.5 + atk * 0.6;
  if (u.move.k !== 'none' && atk > 0) {
    const prog = u.owner === 0 ? 6 - u.r : u.r; // rows advanced from its own Keep row
    v += prog * 0.3 * Math.min(4, atk);
    if (u.r === enemyKeepRow(u.owner)) v += atk * (u.kw.breaker ? 2.4 : 1.2);
  }
  if (u.kind === 'contraption') v += u.parts.filter(Boolean).length * 0.6;
  if (u.kw.income) v += 2.5;
  if (u.kw.zeus) v += 4;
  if (u.kw.foreman) v += 1;
  if (u.kw.brood) v += 2;
  if (u.kw.repair) v += 1.5;
  if (u.shield) v += 1.2;
  if (u.poison) v -= u.poison * 0.8;
  return v;
}

export function evaluate(s, p) {
  if (s.over) return s.winner === p ? WIN : -WIN;
  const q = 1 - p;
  let v = (s.players[p].keep - s.players[q].keep) * 8;
  for (const u of s.units) v += (u.owner === p ? 1 : -1) * unitValue(s, u);
  for (const [r, c] of RELICS) { const u = unitAt(s, r, c); if (u) v += u.owner === p ? 1.5 : -1.5; }
  return v;
}

// The position after these actions, once the turn is over and the enemy's defenses have fired
function scoreOf(s, acts, p) {
  const c = clone(s);
  try { for (const a of acts) apply(c, a); } catch { return null; }
  if (c.over) return c.winner === p ? WIN : -WIN;
  endEffects(c);
  return evaluate(c, p);
}

function unitCombos(s, u) {
  const out = [];
  if (!canAct(s, u)) return out;
  if (canBreach(s, u)) out.push([{ t: 'breach', u: u.uid }]);
  const atk = (x) => (x.keep ? { t: 'attack', u: u.uid, keep: 1 } : { t: 'attack', u: u.uid, r: x.r, c: x.c });
  if (!u.attacked && !u.kw.sentry) for (const x of targetsFrom(s, u, u.r, u.c)) out.push([atk(x)]);
  const keepRow = enemyKeepRow(u.owner);
  for (const [r, c] of moveTargets(s, u)) {
    const mv = { t: 'move', u: u.uid, r, c };
    out.push([mv]);
    if (r === keepRow && atkOf(s, u) > 0) out.push([mv, { t: 'breach', u: u.uid }]);
    if (!u.kw.sentry) for (const x of targetsFrom(s, u, r, c)) out.push([mv, atk(x)]);
  }
  return out;
}

function bestCombo(s, u, p) {
  let best = -Infinity;
  for (const acts of unitCombos(s, u)) { const v = scoreOf(s, acts, p); if (v != null && v > best) best = v; }
  return best;
}

export function botTurn(s, onEvents) {
  const p = s.active, done = [];
  const run = (acts) => { for (const a of acts) { const ev = apply(s, a); done.push(a); if (onEvents) onEvents(ev, a); } };
  for (let step = 0; step < 60 && !s.over && s.active === p; step++) {
    const base = scoreOf(s, [], p);
    const P = s.players[p];
    const cands = [];
    for (const u of s.units) if (u.owner === p) for (const acts of unitCombos(s, u)) cands.push({ acts, kind: 'unit' });
    for (const a of legalActions(s)) {
      if (a.t === 'play') cands.push({ acts: [a], kind: 'card', i: a.i, id: P.hand[a.i] });
      else if (a.t === 'leader') cands.push({ acts: [a], kind: 'leader' });
    }
    for (const c of cands) {
      const v = scoreOf(s, c.acts, p);
      c.gain = v == null ? -Infinity : v - base;
      if (c.kind === 'card') {
        const d = CARDS[c.id];
        // cards whose payoff comes after they're played: look one step further for the unit they affect
        if (d.effect === 'hijack' || d.effect === 'overclock' || d.effect === 'blink') {
          const t = clone(s);
          try { apply(t, c.acts[0]); } catch { continue; }
          const r = d.effect === 'blink' ? c.acts[0].r2 : c.acts[0].r, col = d.effect === 'blink' ? c.acts[0].c2 : c.acts[0].c;
          const u = unitAt(t, r, col);
          if (u) { const f = bestCombo(t, u, p); if (f > -Infinity) c.gain = Math.max(c.gain, f - base); }
        }
        if (d.effect === 'ares') c.gain = aresGain(s, p);
        if (d.effect === 'offering') c.gain = -Infinity;
      }
      if (c.kind === 'leader' && P.faction === 'mc') c.gain = rapidGain(s, p);
    }
    // Pick the set of cards that fits the Command left and adds the most; cards outside it count for much less
    const bestPerCard = new Map();
    for (const c of cands) if (c.kind === 'card' && c.gain > 0 && (!bestPerCard.has(c.i) || c.gain > bestPerCard.get(c.i))) bestPerCard.set(c.i, c.gain);
    const list = [...bestPerCard].map(([i, gain]) => ({ i, gain, cost: costOf(s, p, P.hand[i]) }));
    const keep = new Set();
    let bestSum = 0;
    for (let m = 1; m < 1 << list.length; m++) {
      let cost = 0, sum = 0;
      for (let k = 0; k < list.length; k++) if (m & (1 << k)) { cost += list[k].cost; sum += list[k].gain; }
      if (cost <= P.cmd && sum > bestSum) {
        bestSum = sum; keep.clear();
        for (let k = 0; k < list.length; k++) if (m & (1 << k)) keep.add(list[k].i);
      }
    }
    let pick = null, pickV = 0.25;
    for (const c of cands) {
      const v = c.kind === 'card' && !keep.has(c.i) ? c.gain * 0.25 : c.gain;
      if (v > pickV) { pickV = v; pick = c; }
    }
    if (!pick) break;
    run(pick.acts);
  }
  if (!s.over && s.active === p) {
    const hand = s.players[p].hand;
    let keep = -1;
    hand.forEach((id, j) => { if (keep < 0 || CARDS[id].cost > CARDS[hand[keep]].cost) keep = j; });
    run([{ t: 'end', keep }]);
  }
  return done;
}

function aresGain(s, p) { // +2 ATK is worth it when several attackers can hit something this turn
  let n = 0;
  for (const u of s.units) {
    if (u.owner !== p || u.type !== 'attack' || !canAct(s, u) || u.attacked) continue;
    const reach = (u.moved ? 0 : moveOf(u).n || 2) + 1;
    if (s.units.some((v) => v.owner !== p && cheb(u.r, u.c, v.r, v.c) <= reach)) n++;
  }
  return n >= 2 ? n * 2 - 1 : -1;
}

function rapidGain(s, p) {
  const hand = s.players[p].hand;
  const shop = hand.filter((id) => CARDS[id].type === 'workshop');
  const frames = s.units.some((u) => u.owner === p && u.kind === 'contraption') || shop.some((id) => CARDS[id].form === 'frame');
  if (shop.length < 2 || !frames) return -1;
  return shop.reduce((n, id) => n + costOf(s, p, id), 0) - 1;
}



