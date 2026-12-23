// The computer player. One step at a time, it tries every unit move/attack and every card, looks at the board as it
// would be once the enemy's Sentries have fired, and keeps the best. Card plays are picked as a set that fits the
// Command left, so it doesn't blow everything on one big card.
//
// Levels:  easy   - sloppy: noisy judgement, sometimes ends its turn early, ignores most threats to its King
//          medium - the default: plays sensibly and guards its King against nearby attackers
//          hard   - works out exactly which enemies could reach its King (or Synapses) next turn, and hunts yours
import { CARDS, DECKS } from './cards.js';
import {
  apply, clone, endEffects, legalActions, targetsFrom, moveTargets, canAct, canDock, costOf, reachFrom,
  hpOf, atkOf, armorOf, unitAt, RELICS, moveOf, cheb, isLife, lifePieces, fogFor,
} from './engine.js';

const WIN = 1e6;
// How much each level cares about danger to its own King and threats to yours (the simulator tunes these)
export const WEIGHTS = { hardThreat: 1.5, hardDanger: 0.8, hardPush: 0, mediumDanger: 0.9, push: 0.6, kingHp: 4 };

// The Hard bot plays like a veteran: its decks have cards you have to win first
const deck = (spec) => Object.entries(spec).flatMap(([id, n]) => Array(n).fill(id));
export const HARD_DECKS = {
  bb: deck({ bb_raider: 3, bb_myrmidon: 2, bb_centaur: 2, bb_pegasus: 1, bb_minotaur: 1, bb_hoplite: 2, bb_archer: 2, bb_zeus: 1, bb_medusa: 1,
    bb_ares: 1, bb_aegis: 1, bb_sandals: 1, bb_trojan: 1, w_ram: 1 }),
  fs: deck({ fs_skitter: 3, fs_stalker: 2, fs_ripper: 1, fs_ravager: 1, fs_leech: 2, fs_lancer: 1, fs_brood: 1, fs_spore: 2, fs_barrier: 1,
    fs_synapse: 1, fs_node: 1, fs_hijack: 1, fs_stasis: 1, fs_mutagen: 1, fs_swarm: 1 }),
  mc: deck({ mc_rivet: 2, mc_battledrone: 1, mc_rocket: 1, mc_gatling: 2, mc_tesla: 1, mc_battery: 1, mc_shieldgen: 1, mc_repair: 1,
    mc_wall: 1, mc_overclock: 1, mc_emp: 1, mc_foreman: 1, mc_hardplate: 1, mc_nanorepair: 1, mc_legs: 1, mc_hull: 1, mc_drill: 1, mc_cannon: 1 }),
};
export const deckForLevel = (level, faction) => (level === 'hard' ? HARD_DECKS[faction] : DECKS[faction]).slice();

function unitValue(s, u) {
  const hp = hpOf(u), atk = atkOf(s, u);
  let v = 1 + hp * 0.7 + atk * 1.2 + u.armor * 0.9;
  if (u.kw.sentry) v += 1.5 + atk * 0.6;
  if (u.kind === 'contraption') v += u.parts.filter(Boolean).length * 0.6;
  if (CARDS[u.card].form === 'component') { // it belongs on the Colossus: next to the Core it can dock next turn
    const core = s.units.find((v) => v.owner === u.owner && v.kw.core);
    v += core && cheb(u.r, u.c, core.r, core.c) === 1 ? 6 : -1;
  }
  if (u.kw.income) v += 2.5;
  if (u.kw.zeus) v += 4;
  if (u.kw.foreman) v += 1.5;
  if (u.kw.brood || u.kw.mothership) v += 3;
  if (u.kw.repair || u.kw.shieldgen || u.kw.oracle) v += 2;
  if (u.kw.petrify) v += 3;
  if (u.kw.oil) v += 2.5;
  if (u.kw.gate) v += 1;
  if (u.shield) v += 1.2;
  if (u.poison) v -= u.poison * 0.8;
  return v;
}

// How much a player's King (or Synapses) is worth: losing HP there matters far more than anywhere else
function lifeValue(s, p) {
  let v = 0;
  for (const u of lifePieces(s, p)) {
    if (u.kw.king) v += 40 + hpOf(u) * WEIGHTS.kingHp + atkOf(s, u) * 1.5 + (u.docked ? COLOSSUS_VALUE[Math.min(4, u.docked.length)] + (u.kw.colossus ? 25 : 0) : 0);
    else v += 22 + hpOf(u) * WEIGHTS.kingHp * 0.75;
  }
  return v;
}

const COLOSSUS_VALUE = [0, 10, 22, 36, 52]; // each part bolted on is worth more than the last: the whole is the point
const reachOf = (u) => { const m = moveOf(u); return m.k === 'none' ? 0 : m.k === 'leap' ? 2 : m.n || 1; };
const rangeOf = (u) => { const ks = [u.attack, u.attack2].filter(Boolean).map((a) => (a.k === 'beam' ? 9 : a.k === 'melee' || a.k === 'sweep' ? 1 : a.n || 1)); return ks.length ? Math.max(...ks) : 0; };

// Attackers closing in on the other side's King or Synapses
function pressure(s, p) {
  const targets = lifePieces(s, 1 - p);
  if (!targets.length) return 0;
  let v = 0;
  for (const u of s.units) {
    if (u.owner !== p || (isLife(u) && !u.kw.colossus)) continue;
    const a = atkOf(s, u);
    if (a <= 0 || u.move.k === 'none') continue;
    const d = Math.min(...targets.map((t) => cheb(u.r, u.c, t.r, t.c)));
    v += Math.max(0, 6 - d) * WEIGHTS.push * Math.min(a, 5);
  }
  return v;
}

// Medium: enemy attackers close enough to reach a life piece next turn (by distance only)
function roughDanger(s, p) {
  let worst = 0;
  for (const L of lifePieces(s, p)) {
    let dmg = 0;
    for (const e of s.units) {
      if (e.owner === p || e.kw.sentry) continue;
      const a = atkOf(s, e);
      if (a > 0 && cheb(e.r, e.c, L.r, L.c) <= reachOf(e) + rangeOf(e)) dmg += Math.max(1, a - armorOf(s, L));
    }
    worst = Math.max(worst, dmg >= hpOf(L) ? dmg + 25 : dmg);
  }
  return worst;
}

// Hard: the enemies that really could hit a life piece next turn, moving by their own pattern first
function exactDanger(s, p) {
  let worst = 0;
  for (const L of lifePieces(s, p)) {
    let dmg = 0;
    for (const e of s.units) {
      if (e.owner === p || e.kw.sentry) continue;
      const a = atkOf(s, e);
      if (a <= 0 || cheb(e.r, e.c, L.r, L.c) > reachOf(e) + rangeOf(e)) continue;
      const spots = [[e.r, e.c], ...reachFrom(s, e)];
      if (spots.some(([r, c]) => targetsFrom(s, e, r, c).some((t) => t.r === L.r && t.c === L.c))) dmg += Math.max(1, a - armorOf(s, L));
    }
    worst = Math.max(worst, dmg >= hpOf(L) ? dmg + 30 : dmg);
  }
  return worst;
}

export function evaluate(s, p, level = 'medium') {
  if (s.over) return s.winner === p ? WIN : -WIN;
  const q = 1 - p;
  let v = lifeValue(s, p) - lifeValue(s, q);
  for (const u of s.units) if (!isLife(u)) v += (u.owner === p ? 1 : -1) * unitValue(s, u);
  v += pressure(s, p) - pressure(s, q);
  for (const [r, c] of RELICS) { const u = unitAt(s, r, c); if (u) v += u.owner === p ? 1.5 : -1.5; }
  if (level === 'hard') v += exactDanger(s, q) * WEIGHTS.hardThreat - exactDanger(s, p) * WEIGHTS.hardDanger + pressure(s, p) * WEIGHTS.hardPush;
  else if (level === 'medium') v -= roughDanger(s, p) * WEIGHTS.mediumDanger;
  return v;
}

// The position after these actions, once the turn is over and the enemy's defenses have fired
function scoreOf(s, acts, p, level) {
  const c = clone(s);
  try { for (const a of acts) apply(c, a); } catch { return null; }
  if (c.over) return c.winner === p ? WIN : -WIN;
  endEffects(c);
  return evaluate(c, p, level);
}

function unitCombos(s, u) {
  const out = [];
  if (!canAct(s, u)) return out;
  if (canDock(s, u)) out.push([{ t: 'dock', u: u.uid }]);
  const atk = (x) => ({ t: 'attack', u: u.uid, r: x.r, c: x.c });
  if (!u.attacked && !u.kw.sentry) for (const x of targetsFrom(s, u, u.r, u.c)) out.push([atk(x)]);
  for (const [r, c] of moveTargets(s, u)) {
    const mv = { t: 'move', u: u.uid, r, c };
    out.push([mv]);
    if (!u.kw.sentry) for (const x of targetsFrom(s, u, r, c)) out.push([mv, atk(x)]);
  }
  return out;
}

function bestCombo(s, u, p, level) {
  let best = -Infinity;
  for (const acts of unitCombos(s, u)) { const v = scoreOf(s, acts, p, level); if (v != null && v > best) best = v; }
  return best;
}

// A tiny seeded random generator, so bot games can be replayed exactly
export function seededRandom(seed) {
  let t = seed | 0;
  return () => { t = (t + 0x6d2b79f5) | 0; let x = Math.imul(t ^ (t >>> 15), t | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (rng) => { const u = 1 - rng(), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

export function botTurn(real, { level = 'medium', rng = Math.random, onEvents } = {}) {
  const p = real.active, done = [];
  const noise = level === 'easy' ? 3 : level === 'medium' ? 0.3 : 0;
  const run = (acts) => { for (const a of acts) { const ev = apply(real, a); done.push(a); if (onEvents) onEvents(ev, a); } };
  for (let step = 0; step < 80 && !real.over && real.active === p; step++) {
    if (level === 'easy' && step > 1 && rng() < 0.12) break; // loses focus and ends the turn
    // plan on what this player can see (the other side's traps are hidden), then play it on the real board
    const s = fogFor(real, p);
    const base = scoreOf(s, [], p, level);
    const P = s.players[p];
    const cands = [];
    for (const u of s.units) if (u.owner === p) for (const acts of unitCombos(s, u)) cands.push({ acts, kind: 'unit' });
    for (const a of legalActions(s)) {
      if (a.t === 'play') cands.push({ acts: [a], kind: 'card', i: a.i, id: P.hand[a.i] });
      else if (a.t === 'leader') cands.push({ acts: [a], kind: 'leader' });
    }
    for (const c of cands) {
      const v = scoreOf(s, c.acts, p, level);
      c.gain = v == null ? -Infinity : v - base;
      if (c.kind === 'card') {
        const d = CARDS[c.id];
        // cards whose payoff comes after they're played: look one step further for the unit they affect
        if (level !== 'easy' && (d.effect === 'hijack' || d.effect === 'overclock' || d.effect === 'sandals' || d.effect === 'blink')) {
          const t = clone(s);
          try { apply(t, c.acts[0]); } catch { continue; }
          const r = d.effect === 'blink' ? c.acts[0].r2 : c.acts[0].r, col = d.effect === 'blink' ? c.acts[0].c2 : c.acts[0].c;
          const u = unitAt(t, r, col);
          if (u) { const f = bestCombo(t, u, p, level); if (f > -Infinity) c.gain = Math.max(c.gain, f - base); }
        }
        if (d.effect === 'ares') c.gain = aresGain(s, p);
        if (d.effect === 'offering') c.gain = -Infinity;
      }
      if (c.kind === 'leader' && P.faction === 'mc') c.gain = rapidGain(s, p);
      if (noise && c.gain > -Infinity && Math.abs(c.gain) < WIN / 2) c.gain += gauss(rng) * noise;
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
      const v = c.kind === 'card' && level !== 'easy' && !keep.has(c.i) ? c.gain * 0.25 : c.gain;
      if (v > pickV) { pickV = v; pick = c; }
    }
    if (!pick) break;
    try { run(pick.acts); } catch { break; } // a hidden trap changed things; the plan for that unit is off
  }
  if (!real.over && real.active === p) {
    const hand = real.players[p].hand;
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
    const reach = (u.moved ? 0 : reachOf(u)) + 1;
    if (s.units.some((v) => v.owner !== p && cheb(u.r, u.c, v.r, v.c) <= reach)) n++;
  }
  return n >= 2 ? n * 2 - 1 : -1;
}

function rapidGain(s, p) { // Rapid Assembly pays off with two or more Workshop cards (Colossus parts count) in hand
  const shop = s.players[p].hand.filter((id) => CARDS[id].type === 'workshop');
  if (shop.length < 2) return -1;
  return shop.reduce((n, id) => n + costOf(s, p, id), 0) - 1;
}
