// Siegeworks rules engine. Pure and deterministic: the same seed, decks and list of actions always give the same
// game, which is how a match travels in a link (and how a server would check it later). No DOM in here; it runs in
// Node for the tests, the bot and the simulator.
//
//   const s = newGame({ seed, factions: ['bb', 'mc'], names: ['Dustin', 'Jeff'], decks: [listOf20, null] })
//   const events = apply(s, { t: 'play', i: 0, r: 4, c: 2 })     // mutates s, returns what happened (for animation)
//
// Win: kill the enemy King (Kyros, or the Colossus Core). Farsiders have no King: destroy every Synapse.
// A match lasts at most RULES.rounds rounds; then the side whose King (or Hivemind) has more of its health left wins.
// Each side starts with the fortress it built (walls, towers, hidden traps, a moat) already standing.
// Actions: join {faction,name,deck,fort} | play {i,r,c,r2,c2} | move {u,r,c} | attack {u,r,c} | dock {u} | leader {r,c} | end {keep}
import { CARDS, DECKS, FACTIONS, COLOSSUS, DECK_SIZE, RARITY_MAX, FORT_BUDGET, DEFAULT_FORTS } from './cards.js';

export const W = 5, H = 7, HAND = 5, CHARGE = 3;
// The numbers most worth tuning (the simulator changes these to compare variants)
export const RULES = { cmd: 12, rounds: 10, fever: 8, feverAtk: 1, crumble: 9, crumbleDmg: 2, p2Bonus: 2, p2Draw: 1, p2Turns: 4, p2Life: 1, colossusAtk: 1, colossusHp: 2, beam: 4 };
export const RELICS = [[3, 1], [3, 3]];
export const ROWS = [{ front: 4, wall: 5, keep: 6 }, { front: 2, wall: 1, keep: 0 }];
export const fwd = (p) => (p === 0 ? -1 : 1);
export const enemyKeepRow = (p) => ROWS[1 - p].keep;
export const onBoard = (r, c) => r >= 0 && r < H && c >= 0 && c < W;
export const cheb = (r1, c1, r2, c2) => Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
const DIR4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIR8 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
const KNIGHT = [[-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2]];
const CENTER_OUT = [2, 1, 3, 0, 4];

let EV = null;
const emit = (e) => { if (EV) EV.push(e); };

// ---------- randomness: only shuffles. Each player has their own stream so a replay draws the same cards ----------
function rand(P) {
  let t = (P.rng = (P.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(P, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(P) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
}
function mix(seed, p) {
  let h = (seed ^ Math.imul(p, 0x9e3779b9)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) | 0;
}

// ---------- decks ----------
// What's wrong with a deck list, or null if it's fine to play
export function deckProblem(faction, list) {
  if (!Array.isArray(list)) return 'No deck';
  if (list.length !== DECK_SIZE) return `A deck needs exactly ${DECK_SIZE} cards (this one has ${list.length})`;
  const n = {};
  for (const id of list) {
    const d = CARDS[id];
    if (!d || !d.collectible) return `${id} can't go in a deck`;
    if (d.faction !== faction && d.faction !== 'w') return `${d.name} belongs to another faction`;
    n[id] = (n[id] || 0) + 1;
    if (n[id] > RARITY_MAX[d.rarity]) return `Too many copies of ${d.name} (${RARITY_MAX[d.rarity]} at most)`;
  }
  return null;
}

// ---------- fortresses ----------
// rel = rows counted from the owner's side: 0 Keep row, 1 Wall row, 2 Front row
export const absRow = (p, rel) => (p === 0 ? H - 1 - rel : rel);
export const fortCost = (fort) => (fort.pieces || []).reduce((n, [id]) => n + (CARDS[id] ? CARDS[id].fort || 0 : 0), 0);

// What's wrong with a fortress layout, or null if it can be used
export function fortProblem(faction, fort) {
  if (!fort || !Array.isArray(fort.life) || !Array.isArray(fort.pieces)) return 'No fortress';
  const lives = faction === 'fs' ? 3 : 1;
  if (fort.life.length !== lives) return faction === 'fs' ? 'Place exactly three Synapses' : 'Place your King';
  const taken = new Set();
  const take = (rel, c, what) => {
    if (!(rel >= 0 && rel <= 2 && c >= 0 && c < W)) return `${what} is off your side of the board`;
    const k = rel * W + c;
    if (taken.has(k)) return `Two things on the same tile`;
    taken.add(k);
    return null;
  };
  for (const [rel, c] of fort.life) {
    if (faction === 'fs' ? rel > 1 : rel !== 0) return faction === 'fs' ? 'Synapses go in your Keep or Wall row' : 'Your King starts in your Keep row';
    const bad = take(rel, c, 'Your King'); if (bad) return bad;
  }
  const solid = [0, 0, 0]; // tiles in each row that nothing can be played on
  for (const l of fort.life) solid[l[0]]++;
  for (const [id, rel, c] of fort.pieces) {
    const d = CARDS[id];
    if (!d || d.form !== 'fort') return `${id} isn't a fortress piece`;
    if (d.trap || d.terrain) { if (rel < 1) return `${d.name} goes in your Wall or Front row`; }
    else if (rel > 1) return `${d.name} goes in your Keep or Wall row`;
    const bad = take(rel, c, d.name); if (bad) return bad;
    if (!d.trap) solid[rel]++;
  }
  if (fortCost(fort) > FORT_BUDGET) return `Over budget: ${fortCost(fort)} of ${FORT_BUDGET} points`;
  if (W - solid[0] < 1) return 'Leave at least 1 open tile in your Keep row';
  if (W - solid[1] < 2) return 'Leave at least 2 open tiles in your Wall row';
  if (W - solid[2] < 3) return 'Leave at least 3 open tiles in your Front row';
  return null;
}

function build(s, p, faction, fort) {
  const lifeId = faction === 'bb' ? 'bb_king' : faction === 'mc' ? 'mc_core' : 'fs_synapse';
  for (const [rel, c] of fort.life) {
    const u = spawn(s, p, lifeId, absRow(p, rel), c, { token: true, fresh: false });
    if (p === 1 && RULES.p2Life) { u.hpBonus += RULES.p2Life; u.maxHp += RULES.p2Life; }
  }
  for (const [id, rel, c] of fort.pieces) {
    const d = CARDS[id], r = absRow(p, rel);
    if (d.trap) s.traps.push({ owner: p, id, r, c });
    else if (d.terrain === 'moat') s.moat.push(r * W + c);
    else spawn(s, p, id, r, c, { token: true, fresh: false });
  }
}

// ---------- setup ----------
// A player's name is plain text from whoever made the link: no markup characters, no control characters, 24 at most
export const cleanName = (n, max = 24) => String(n ?? '').replace(/[<>&"'`\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
function mkPlayer(p, seed, name) {
  return { name: cleanName(name) || `Player ${p + 1}`, faction: null, joined: false, cmd: 0, deck: [], hand: [], discard: [], lifeStart: 1,
    charge: 0, turns: 0, rng: mix(seed, p + 1), ares: 0, freeWorkshop: false };
}

function seat(s, p, faction, deck, fort) {
  if (!FACTIONS[faction]) throw new Error('Unknown faction ' + faction);
  const list = deck || DECKS[faction];
  const bad = deckProblem(faction, list);
  if (bad) throw new Error(bad);
  const layout = fort || DEFAULT_FORTS[faction];
  const badFort = fortProblem(faction, layout);
  if (badFort) throw new Error(badFort);
  const P = s.players[p];
  P.faction = faction; P.joined = true;
  P.deck = list.slice();
  shuffle(P, P.deck);
  build(s, p, faction, layout);
  P.lifeStart = lifePieces(s, p).reduce((n, u) => n + u.maxHp, 0);
}

export function newGame({ seed, factions = ['bb', 'mc'], names = [], decks = [], forts = [] } = {}) {
  if (seed == null) seed = (Math.random() * 2 ** 31) | 0;
  if (!factions[0]) throw new Error('The first player needs a faction');
  const s = { v: 3, seed, turn: 0, active: 0, over: false, winner: null, awaitingJoin: false, nextUid: 1, units: [], traps: [], moat: [],
    players: [mkPlayer(0, seed, names[0]), mkPlayer(1, seed, names[1])] };
  seat(s, 0, factions[0], decks[0], forts[0]);
  if (factions[1]) seat(s, 1, factions[1], decks[1], forts[1]);
  startTurn(s, 0);
  return s;
}

export const clone = (s) => structuredClone(s);

// ---------- looking things up ----------
export const unitAt = (s, r, c) => s.units.find((u) => u.r === r && u.c === c) || null;
export const isMoat = (s, r, c) => s.moat.includes(r * W + c);
const free = (s, r, c) => onBoard(r, c) && !isMoat(s, r, c) && !unitAt(s, r, c); // somewhere a unit could stand
export const unitById = (s, uid) => s.units.find((u) => u.uid === uid) || null;
export const hpOf = (u) => u.maxHp - u.dmg;
export const isDisabled = (s, u) => u.disabledUntil > s.turn;
export const canAct = (s, u) => !!u && u.owner === s.active && !u.fresh && !isDisabled(s, u) && !s.over;
export const isLife = (u) => !!(u.kw.king || u.kw.synapse); // the pieces you lose with
export const lifePieces = (s, p) => s.units.filter((u) => u.home === p && isLife(u));
export const coreOf = (s, p) => s.units.find((u) => u.owner === p && u.kw.core) || null;
const adjacentFriend = (s, u, key) => s.units.some((v) => v !== u && v.owner === u.owner && v.kw[key] && cheb(u.r, u.c, v.r, v.c) === 1);

// The last rounds of a match escalate (Dec 24): from round RULES.fever everything hits harder (siege fever), and from
// RULES.crumble walls and towers crumble a little at the start of their owner's turn. So the cap is a climax.
export const roundOf = (s) => Math.ceil(s.turn / 2);
export function atkOf(s, u) {
  if (u.attack.k === 'none' && !u.attack2) return 0;
  let a = u.baseAtk + u.partAtk + u.atkBonus;
  if (RULES.fever && roundOf(s) >= RULES.fever) a += RULES.feverAtk;
  if (u.type === 'attack') a += s.players[u.owner].ares;
  if (u.kw.tyrant) a += s.units.filter((v) => v.owner === u.owner && v.kw.synapse).length;
  if (adjacentFriend(s, u, 'rally')) a += 1;
  return Math.max(0, a);
}
export function armorOf(s, u) {
  let a = u.armor;
  if (u.kw.phalanx) for (const [dr, dc] of DIR4) {
    const v = unitAt(s, u.r + dr, u.c + dc);
    if (v && v.owner === u.owner && v.type === 'defense') { a += 1; break; }
  }
  if (adjacentFriend(s, u, 'shieldgen')) a += 1;
  return a;
}
export function moveOf(u) {
  const m = u.move;
  if (m.k === 'none' || m.k === 'leap') return m;
  return { ...m, n: (m.n || 1) + (u.moveBonus || 0) };
}
export function costOf(s, p, id) {
  const d = CARDS[id];
  let c = d.cost;
  if (d.type === 'workshop') {
    if (s.players[p].freeWorkshop) return 0;
    if (s.units.some((u) => u.owner === p && u.kw.foreman)) c = Math.max(0, c - 1);
  }
  return c;
}

// ---------- units ----------
function rebuild(u) { // a contraption's stats come from its frame plus every part bolted on
  const f = CARDS[u.card];
  let atk = 0, hp = f.hp, move = { k: 'none' }, attack = { k: 'none' }, armor = 0, partAtk = 0, moveBonus = 0;
  const kw = {};
  if (f.builtin) { if (f.builtin.move) move = { ...f.builtin.move }; Object.assign(kw, f.builtin.kw || {}); }
  u.parts.forEach((pid) => {
    if (!pid) return;
    const g = CARDS[pid].give;
    if (g.attack) { atk = g.atk; attack = { ...g.attack }; }
    if (g.move) move = { ...g.move };
    if (g.hp) hp += g.hp;
    if (g.armor) armor += g.armor;
    if (g.atkBonus) partAtk += g.atkBonus;
    if (g.moveBonus) moveBonus += g.moveBonus;
    if (g.kw) Object.assign(kw, g.kw);
  });
  if (attack.k !== 'none' && move.k === 'none') kw.sentry = 1; // a weapon with no wheels is a tower
  Object.assign(u, { baseAtk: atk, maxHp: hp + u.hpBonus, move, attack, kw, armor, partAtk, moveBonus });
}

export const isComplete = (u) => !!u.docked && COLOSSUS.every((id) => u.docked.includes(id));

function rebuildCore(u) { // the Colossus: the Core plus every part bolted on
  const b = CARDS[u.card];
  let atk = b.atk, hp = b.hp, armor = 0, move = { ...b.move }, attack = { ...b.attack }, attack2 = null, fly = null;
  const kw = { ...b.kw };
  for (const id of u.docked) {
    const d = CARDS[id].dock;
    atk += d.atk || 0; hp += d.hp || 0; armor += d.armor || 0;
    if (d.move) { if (d.move.k === 'fly') fly = { ...d.move }; else move = { ...d.move }; }
    if (d.attack) attack = { ...d.attack };
    if (d.ranged) attack2 = { ...d.ranged };
    if (d.kw) Object.assign(kw, d.kw);
  }
  if (fly) move = fly;
  if (isComplete(u)) { atk += RULES.colossusAtk; hp += RULES.colossusHp; attack2 = { k: 'beam', n: RULES.beam }; kw.colossus = 1; }
  Object.assign(u, { baseAtk: atk, maxHp: hp + u.hpBonus, armor, move, attack, attack2, kw });
}

const kindOf = (d) => (d.form === 'frame' ? 'contraption' : d.form === 'structure' ? 'structure' : 'unit');

function spawn(s, p, id, r, c, { token = false, fresh = true } = {}) {
  const d = CARDS[id];
  const u = {
    uid: s.nextUid++, owner: p, home: p, card: id, token, r, c, type: d.type, kind: kindOf(d),
    baseAtk: d.atk || 0, partAtk: 0, atkBonus: 0, maxHp: d.hp, hpBonus: 0, dmg: 0, armor: (d.kw && d.kw.armor) || 0,
    move: { ...(d.move || { k: 'none' }) }, attack: { ...(d.attack || { k: 'none' }) }, attack2: null, kw: { ...(d.kw || {}) }, moveBonus: 0,
    shield: false, poison: 0, disabledUntil: 0, fresh: fresh && !(d.kw && d.kw.swift), moved: false, attacked: false, hijackFrom: null,
    sockets: d.sockets ? d.sockets.slice() : null, parts: d.sockets ? d.sockets.map(() => null) : null,
    docked: d.kw && d.kw.core ? [] : null,
  };
  if (u.kind === 'contraption') rebuild(u);
  if (u.docked) rebuildCore(u);
  s.units.push(u);
  emit({ e: 'spawn', uid: u.uid, card: id, owner: p, r, c, token });
  return u;
}

function removeUnit(s, u) { // off the board; its cards go back to its owner's discard pile
  const i = s.units.indexOf(u);
  if (i < 0) return;
  s.units.splice(i, 1);
  const home = s.players[u.home];
  if (!u.token) home.discard.push(u.card);
  if (u.parts) for (const pid of u.parts) if (pid) home.discard.push(pid);
}

function lose(s, p, how) {
  if (s.over) return;
  s.over = true; s.winner = 1 - p;
  emit({ e: 'win', p: 1 - p, how });
}

function destroy(s, u, src) {
  removeUnit(s, u);
  emit({ e: 'die', uid: u.uid, card: u.card });
  if (u.kw.king) return lose(s, u.home, 'king');
  if (u.kw.synapse) {
    if (!lifePieces(s, u.home).length) return lose(s, u.home, 'hive');
    for (const v of s.units) if (v.owner === u.home && !v.kw.synapse && v.attack.k !== 'none') v.atkBonus += 1;
    emit({ e: 'rage', p: u.home });
  }
  if (src && s.units.includes(src) && src.kw.bloodlust && src.owner !== u.owner) {
    src.atkBonus += 1;
    emit({ e: 'buff', uid: src.uid, text: '+1 ATK' });
  }
  if (u.kw.explode) {
    emit({ e: 'explode', r: u.r, c: u.c });
    for (const v of DIR8.map(([dr, dc]) => unitAt(s, u.r + dr, u.c + dc)).filter(Boolean)) hit(s, v, u.kw.explode, null, 'explosion');
  }
}

function hurt(s, u, n, src, how) { // straight damage: no armor, no shield
  if (s.over || !s.units.includes(u)) return;
  u.dmg += n;
  emit({ e: 'damage', uid: u.uid, n, hp: hpOf(u), how });
  if (hpOf(u) <= 0) destroy(s, u, src);
}

function hit(s, u, n, src, how) {
  if (n <= 0 || s.over || !s.units.includes(u)) return 0;
  if (u.shield) { u.shield = false; emit({ e: 'blocked', uid: u.uid }); return 0; }
  if (src && src.kw.breaker && u.kind !== 'unit') n *= 2;
  const dealt = Math.max(1, n - armorOf(s, u));
  hurt(s, u, dealt, src, how);
  return dealt;
}

function heal(s, u, n) {
  const h = Math.min(n, u.dmg);
  if (h > 0) { u.dmg -= h; emit({ e: 'heal', uid: u.uid, n: h, hp: hpOf(u) }); }
}

// ---------- movement (the chess part) ----------
// Every tile the unit could move to from (r0, c0) by its pattern, ignoring whose turn it is
export function reachFrom(s, u, r0 = u.r, c0 = u.c) {
  const m = moveOf(u), out = [], phase = !!u.kw.phase;
  // what's on a tile, for moving: open, water, a unit in the way, or one of your own gates (walk through, can't stop)
  const what = (r, c) => {
    if (isMoat(s, r, c)) return 'moat';
    const occ = unitAt(s, r, c);
    if (!occ || occ === u) return null;
    return occ.kw.gate && occ.owner === u.owner ? 'gate' : 'unit';
  };
  if (m.k === 'step') { // king steps, breadth first
    const seen = new Set([r0 * W + c0]);
    let frontier = [[r0, c0]];
    for (let d = 0; d < m.n; d++) {
      const next = [];
      for (const [r, c] of frontier) for (const [dr, dc] of DIR8) {
        const nr = r + dr, nc = c + dc, k = nr * W + nc;
        if (!onBoard(nr, nc) || seen.has(k)) continue;
        const w = what(nr, nc);
        if (w === 'moat' || (w === 'unit' && !phase)) continue;
        seen.add(k); next.push([nr, nc]);
        if (!w) out.push([nr, nc]);
      }
      frontier = next;
    }
  } else if (m.k === 'march' || m.k === 'fly') {
    const fly = m.k === 'fly';
    for (const [dr, dc] of fly ? DIR8 : DIR4) for (let i = 1; i <= m.n; i++) {
      const nr = r0 + dr * i, nc = c0 + dc * i;
      if (!onBoard(nr, nc)) break;
      const w = what(nr, nc);
      if (w) {
        if (fly || w === 'gate' || (w === 'unit' && phase)) continue;
        break;
      }
      out.push([nr, nc]);
    }
  } else if (m.k === 'leap') {
    for (const [dr, dc] of KNIGHT) {
      const nr = r0 + dr, nc = c0 + dc;
      if (onBoard(nr, nc) && !what(nr, nc)) out.push([nr, nc]);
    }
  }
  return out;
}

// A unit that stops on an enemy trap sets it off (fliers pass over)
function stepOn(s, u) {
  if (!s.units.includes(u) || u.move.k === 'fly') return;
  const i = s.traps.findIndex((t) => t.r === u.r && t.c === u.c && t.owner !== u.owner);
  if (i < 0) return;
  const t = s.traps[i], d = CARDS[t.id].trap;
  s.traps.splice(i, 1);
  emit({ e: 'trap', id: t.id, r: t.r, c: t.c, uid: u.uid, owner: t.owner });
  hit(s, u, d.dmg, null, 'trap');
  if (d.hold && s.units.includes(u)) u.disabledUntil = Math.max(u.disabledUntil, s.turn + 3);
}

export function moveTargets(s, u) {
  if (!canAct(s, u) || u.moved || u.attacked) return [];
  return reachFrom(s, u);
}

// ---------- attacks ----------
function patternTargets(s, u, a, r0, c0) {
  const out = [], foe = (v) => v && v.owner !== u.owner;
  if (a.k === 'melee' || a.k === 'sweep') {
    for (const [dr, dc] of DIR8) { const v = unitAt(s, r0 + dr, c0 + dc); if (foe(v)) out.push({ r: v.r, c: v.c }); }
  } else if (a.k === 'shoot') {
    for (const [dr, dc] of DIR4) for (let i = 1; i <= a.n; i++) {
      const r = r0 + dr * i, c = c0 + dc * i;
      if (!onBoard(r, c)) break;
      const v = unitAt(s, r, c);
      if (v && v !== u) { if (foe(v)) out.push({ r, c }); break; }
    }
  } else if (a.k === 'pierce') {
    for (const [dr, dc] of DIR4) for (let i = 1; i <= a.n; i++) {
      const r = r0 + dr * i, c = c0 + dc * i;
      if (!onBoard(r, c)) break;
      const v = unitAt(s, r, c);
      if (foe(v)) out.push({ r, c });
    }
  } else if (a.k === 'lob' || a.k === 'zap' || a.k === 'beam') {
    const min = a.k === 'lob' ? 2 : 1, max = a.n;
    for (const v of s.units) {
      if (!foe(v)) continue;
      const d = cheb(r0, c0, v.r, v.c);
      if (d >= min && d <= max) out.push({ r: v.r, c: v.c });
    }
  }
  return out;
}

// Every enemy the unit could hit if it stood at (r0, c0)
export function targetsFrom(s, u, r0, c0) {
  if (atkOf(s, u) <= 0) return [];
  const out = u.attack.k !== 'none' ? patternTargets(s, u, u.attack, r0, c0) : [];
  if (u.attack2) for (const t of patternTargets(s, u, u.attack2, r0, c0)) if (!out.some((x) => x.r === t.r && x.c === t.c)) out.push(t);
  return out;
}

// Every tile the unit threatens from where it stands (for drawing ranges), whether or not an enemy is there
export function rangeTiles(s, u) {
  const out = [];
  const add = (r, c) => { if (!out.some(([a, b]) => a === r && b === c)) out.push([r, c]); };
  for (const a of [u.attack, u.attack2]) {
    if (!a) continue;
    if (a.k === 'melee' || a.k === 'sweep') {
      for (const [dr, dc] of DIR8) if (onBoard(u.r + dr, u.c + dc)) add(u.r + dr, u.c + dc);
    } else if (a.k === 'shoot' || a.k === 'pierce') {
      for (const [dr, dc] of DIR4) for (let i = 1; i <= a.n; i++) {
        const r = u.r + dr * i, c = u.c + dc * i;
        if (!onBoard(r, c)) break;
        add(r, c);
        if (a.k === 'shoot' && unitAt(s, r, c)) break;
      }
    } else if (a.k === 'lob' || a.k === 'zap' || a.k === 'beam') {
      const min = a.k === 'lob' ? 2 : 1, max = a.n;
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const d = cheb(u.r, u.c, r, c);
        if (d >= min && d <= max) add(r, c);
      }
    }
  }
  return out;
}

export function attackTargets(s, u) {
  if (!canAct(s, u) || u.attacked || u.kw.sentry) return []; // Sentries only fire on their own, on the enemy's turn
  return targetsFrom(s, u, u.r, u.c);
}

function strike(s, u, t, how) {
  const n = atkOf(s, u);
  const target = unitAt(s, t.r, t.c);
  // the Colossus has two ways to attack: the first pattern that reaches the target is used
  const a = u.attack2 && !patternTargets(s, u, u.attack, u.r, u.c).some((x) => x.r === t.r && x.c === t.c) ? u.attack2 : u.attack;
  emit({ e: 'attack', uid: u.uid, r: t.r, c: t.c, k: a.k, how });
  if (a.k === 'sweep') {
    for (const v of DIR8.map(([dr, dc]) => unitAt(s, u.r + dr, u.c + dc)).filter((v) => v && v.owner !== u.owner)) hit(s, v, n, u);
  } else if (a.k === 'pierce') {
    const dr = Math.sign(t.r - u.r), dc = Math.sign(t.c - u.c), foes = [];
    for (let i = 1; i <= a.n; i++) { const v = unitAt(s, u.r + dr * i, u.c + dc * i); if (v && v.owner !== u.owner) foes.push(v); }
    for (const v of foes) hit(s, v, n, u);
  } else {
    const dealt = hit(s, target, n, u);
    if (u.kw.lifesteal && dealt && s.units.includes(u)) heal(s, u, dealt);
    const alive = s.units.includes(target);
    if (u.kw.poison && alive) { target.poison = 2; emit({ e: 'status', uid: target.uid, text: 'Poisoned' }); }
    if (u.kw.pull && alive && target.move.k !== 'none') {
      const nr = target.r + Math.sign(u.r - target.r), nc = target.c + Math.sign(u.c - target.c);
      if (free(s, nr, nc)) {
        emit({ e: 'move', uid: target.uid, from: [target.r, target.c], to: [nr, nc], how: 'pull' });
        target.r = nr; target.c = nc;
        stepOn(s, target);
      }
    }
    if (u.kw.chain) {
      const around = DIR8.map(([dr, dc]) => unitAt(s, t.r + dr, t.c + dc)).filter((v) => v && v.owner !== u.owner && v !== target);
      for (const v of around) hit(s, v, 1, u, 'chain');
    }
  }
}

// Sentries shoot the closest enemy in range; ties go to the weakest, then the oldest
export function sentryTarget(s, t) {
  const opts = targetsFrom(s, t, t.r, t.c);
  if (!opts.length) return null;
  const key = (x) => { const v = unitAt(s, x.r, x.c); return [cheb(t.r, t.c, x.r, x.c), hpOf(v), v.uid]; };
  opts.sort((a, b) => { const A = key(a), B = key(b); return A[0] - B[0] || A[1] - B[1] || A[2] - B[2]; });
  return opts[0];
}

// ---------- the Colossus ----------
// A Colossus part standing next to its Core can dock: it flies in and bolts on
export function canDock(s, u) {
  if (!canAct(s, u) || u.attacked || CARDS[u.card].form !== 'component') return null;
  const core = coreOf(s, u.owner);
  if (!core || cheb(u.r, u.c, core.r, core.c) !== 1 || core.docked.includes(u.card)) return null;
  return core;
}

function attachCore(s, core, id) {
  const was = isComplete(core);
  core.docked.push(id);
  rebuildCore(core);
  emit({ e: 'attach', uid: core.uid, card: id });
  if (!was && isComplete(core)) emit({ e: 'colossus', uid: core.uid, p: core.owner });
}

// ---------- cards ----------
function emptiesInRow(s, row) {
  const out = [];
  for (let c = 0; c < W; c++) if (free(s, row, c)) out.push([row, c]);
  return out;
}

function tacticOk(s, p, effect, u) {
  const acted = (v) => !isDisabled(s, v) && (v.fresh || v.moved || v.attacked) && (v.move.k !== 'none' || (v.attack.k !== 'none' && !v.kw.sentry));
  switch (effect) {
    case 'shield': return u.owner === p && !u.shield;
    case 'offering': return u.owner === p && !isLife(u);
    case 'blink': return u.owner === p && u.move.k !== 'none' && blinkTargets(s, u).length > 0;
    case 'mutagen': return u.owner === p && u.kind !== 'contraption' && !u.docked;
    case 'overclock': case 'sandals': return u.owner === p && acted(u);
    case 'repair5': return u.owner === p && u.dmg > 0;
    case 'hijack': return u.owner !== p && u.kind === 'unit' && u.type === 'attack' && !isLife(u) && CARDS[u.card].cost <= 3;
    case 'abduct': return u.owner !== p && u.kind !== 'contraption' && !isLife(u) && hpOf(u) <= 3;
  }
  return false;
}

function blinkTargets(s, u) {
  const out = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (free(s, r, c) && cheb(u.r, u.c, r, c) <= 3) out.push([r, c]);
  return out;
}

const deployRow = (d) => d.row || (d.type === 'attack' ? 'front' : d.type === 'special' ? 'keep' : 'wall');

// Where the card in hand slot i can go. mode 'tile' (pick one of tiles), 'lane' (pick a column), 'none' (just play it)
export function playTargets(s, i) {
  const p = s.active, id = s.players[p].hand[i];
  if (!id) return null;
  const d = CARDS[id], rows = ROWS[p];
  if (d.form === 'corepart') { // upgrades bolt straight onto the Core
    const core = coreOf(s, p);
    return { mode: 'tile', tiles: core ? [[core.r, core.c]] : [] };
  }
  if (d.form === 'component') { // Colossus parts arrive as vehicles in your Wall row, then dock on a later turn
    const core = coreOf(s, p);
    return { mode: 'tile', tiles: core && core.docked.includes(id) ? [] : emptiesInRow(s, rows.wall) };
  }
  if (d.form === 'unit' || d.form === 'structure' || d.form === 'frame') {
    const row = rows[deployRow(d)];
    if (d.type === 'attack') {
      const set = new Map();
      for (const t of emptiesInRow(s, row)) set.set(t[0] * W + t[1], t);
      for (const u of s.units) if (u.owner === p && u.kw.deployPoint) for (const [dr, dc] of DIR8) {
        const r = u.r + dr, c = u.c + dc;
        if (free(s, r, c)) set.set(r * W + c, [r, c]);
      }
      return { mode: 'tile', tiles: [...set.values()] };
    }
    return { mode: 'tile', tiles: emptiesInRow(s, row) };
  }
  if (d.form === 'part') {
    return { mode: 'tile', tiles: s.units.filter((u) => u.owner === p && u.kind === 'contraption' && u.sockets.some((k, j) => k === d.socket && !u.parts[j])).map((u) => [u.r, u.c]) };
  }
  if (d.target === 'none') return { mode: 'none', tiles: [] };
  if (d.target === 'lane') {
    const lanes = [0, 1, 2, 3, 4].filter((c) => s.units.some((u) => u.owner !== p && u.c === c));
    return { mode: 'lane', lanes, tiles: lanes.flatMap((c) => [...Array(H).keys()].map((r) => [r, c])) };
  }
  if (d.target === 'area') { // any tile with an enemy on it or next to it
    const tiles = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (s.units.some((u) => u.owner !== p && cheb(u.r, u.c, r, c) <= 1)) tiles.push([r, c]);
    return { mode: 'tile', tiles };
  }
  return { mode: 'tile', tiles: s.units.filter((u) => tacticOk(s, p, d.effect, u)).map((u) => [u.r, u.c]), need2: d.effect === 'blink' };
}

export function play2Targets(s, i, r, c) {
  const u = unitAt(s, r, c);
  return u ? blinkTargets(s, u) : [];
}

export function canPlay(s, i) {
  const p = s.active, id = s.players[p].hand[i];
  if (!id || costOf(s, p, id) > s.players[p].cmd) return false;
  const t = playTargets(s, i);
  return t.mode === 'none' || t.tiles.length > 0;
}

function spawnRow(s, p, id, n, opts) { // up to n copies in the Front row, middle first
  const row = ROWS[p].front;
  let k = 0;
  for (const c of CENTER_OUT) if (k < n && free(s, row, c)) { spawn(s, p, id, row, c, { token: true, ...opts }); k++; }
  return k;
}

function tactic(s, p, effect, a) {
  const u = a.r != null ? unitAt(s, a.r, a.c) : null;
  switch (effect) {
    case 'ares': s.players[p].ares = 2; emit({ e: 'status', p, text: '+2 ATK for your Attack units' }); break;
    case 'shield': u.shield = true; emit({ e: 'status', uid: u.uid, text: 'Shield' }); break;
    case 'offering': {
      const gain = (u.token ? 0 : CARDS[u.card].cost) + (u.parts ? u.parts.filter(Boolean).reduce((n, id) => n + CARDS[id].cost, 0) : 0);
      emit({ e: 'sacrifice', uid: u.uid });
      destroy(s, u, null);
      s.players[p].cmd += gain;
      emit({ e: 'status', p, text: `+${gain} Command` });
      break;
    }
    case 'blink': emit({ e: 'move', uid: u.uid, from: [u.r, u.c], to: [a.r2, a.c2], how: 'blink' }); u.r = a.r2; u.c = a.c2; stepOn(s, u); break;
    case 'mutagen': u.atkBonus += 1; u.hpBonus += 2; u.maxHp += 2; emit({ e: 'buff', uid: u.uid, text: '+1 ATK +2 HP' }); break;
    case 'overclock': u.fresh = false; u.moved = false; u.attacked = false; emit({ e: 'status', uid: u.uid, text: 'Overclocked' }); hurt(s, u, 1, null, 'overclock'); break;
    case 'sandals': u.fresh = false; u.moved = false; u.attacked = false; emit({ e: 'status', uid: u.uid, text: 'Winged!' }); break;
    case 'repair5': heal(s, u, 5); break;
    case 'hijack':
      u.hijackFrom = u.owner; u.owner = p; u.fresh = false; u.moved = false; u.attacked = false;
      emit({ e: 'hijack', uid: u.uid, p });
      break;
    case 'abduct': emit({ e: 'abduct', uid: u.uid, r: u.r, c: u.c }); removeUnit(s, u); emit({ e: 'die', uid: u.uid, card: u.card, how: 'abduct' }); break;
    case 'emp':
      for (const v of s.units) if (v.owner !== p && v.c === a.c) v.disabledUntil = s.turn + 2;
      emit({ e: 'emp', p, c: a.c });
      break;
    case 'stasis':
      for (const v of s.units) if (v.owner !== p && cheb(v.r, v.c, a.r, a.c) <= 1) v.disabledUntil = s.turn + 2;
      emit({ e: 'stasis', p, r: a.r, c: a.c });
      break;
    case 'swarm3': spawnRow(s, p, 'fs_skitter', 3); break;
  }
}

// ---------- leader powers ----------
export function leaderTargets(s) {
  const p = s.active;
  if (s.players[p].faction === 'bb') return s.units.filter((u) => u.owner !== p).map((u) => [u.r, u.c]);
  return null;
}
export function leaderUsable(s) {
  const p = s.active, P = s.players[p];
  if (s.over || P.charge < CHARGE) return false;
  if (P.faction === 'bb') return s.units.some((u) => u.owner !== p);
  if (P.faction === 'fs') return emptiesInRow(s, ROWS[p].front).length > 0;
  return !P.freeWorkshop;
}

function useLeader(s, a) {
  const p = s.active, P = s.players[p];
  if (!leaderUsable(s)) throw new Error('Leader power is not ready');
  let target = null;
  if (P.faction === 'bb') {
    target = unitAt(s, a.r, a.c);
    if (!target || target.owner === p) throw new Error('Thunderbolt needs an enemy target');
  }
  P.charge = 0;
  emit({ e: 'leader', p, faction: P.faction, r: a.r, c: a.c });
  if (P.faction === 'bb') hit(s, target, 3, null, 'bolt');
  else if (P.faction === 'fs') spawnRow(s, p, 'fs_skitter', 2, { fresh: false });
  else P.freeWorkshop = true;
}

// ---------- turns ----------
function draw(s, p, n) {
  const P = s.players[p];
  for (let k = 0; k < n; k++) {
    if (!P.deck.length) {
      if (!P.discard.length) break;
      P.deck = P.discard; P.discard = [];
      shuffle(P, P.deck);
      emit({ e: 'reshuffle', p });
    }
    P.hand.push(P.deck.pop());
  }
}

export const commandFor = (P, p) => RULES.cmd + (p === 1 && P.turns <= RULES.p2Turns ? RULES.p2Bonus : 0);

function startTurn(s, p) {
  s.turn += 1; s.active = p;
  const P = s.players[p];
  P.turns += 1; P.ares = 0; P.freeWorkshop = false;
  emit({ e: 'turn', p, n: P.turns });
  const mine = s.units.filter((u) => u.owner === p);
  for (const u of mine) { u.fresh = false; u.moved = false; u.attacked = false; }
  for (const u of mine) if (u.poison > 0 && s.units.includes(u)) { u.poison -= 1; hurt(s, u, 1, null, 'poison'); if (s.over) return; }
  const round = roundOf(s);
  if (RULES.fever && round === RULES.fever && p === 0) emit({ e: 'status', p: -1, text: 'Siege fever: everything hits +1 from now on' });
  if (RULES.crumble && round >= RULES.crumble) {
    if (round === RULES.crumble && p === 0) emit({ e: 'status', p: -1, text: 'The walls are crumbling' });
    for (const u of mine) if (u.kind === 'structure' && !isLife(u) && s.units.includes(u)) { hurt(s, u, RULES.crumbleDmg, null, 'crumble'); if (s.over) return; }
  }
  let extraDraw = 0;
  for (const u of s.units.filter((v) => v.owner === p)) {
    if (!s.units.includes(u)) continue;
    if (u.kw.regen) heal(s, u, u.kw.regen);
    if (u.kw.repair) for (const [dr, dc] of DIR8) {
      const v = unitAt(s, u.r + dr, u.c + dc);
      if (v && v.owner === p) heal(s, v, u.kw.repair);
    }
    if (u.kw.brood) {
      const f = fwd(p);
      for (const [dr, dc] of [[f, 0], [f, -1], [f, 1], [0, -1], [0, 1], [-f, -1], [-f, 0], [-f, 1]]) {
        const r = u.r + dr, c = u.c + dc;
        if (free(s, r, c)) { spawn(s, p, 'fs_skitter', r, c, { token: true }); break; }
      }
    }
    if (u.kw.mothership) spawnRow(s, p, 'fs_ripper', 1);
    if (u.kw.oracle) extraDraw += 1;
  }
  const relics = RELICS.filter(([r, c]) => { const u = unitAt(s, r, c); return u && u.owner === p; }).length;
  const income = s.units.filter((u) => u.owner === p && u.kw.income).length;
  P.cmd = commandFor(P, p) + relics + income;
  emit({ e: 'command', p, n: P.cmd, relics, income });
  P.charge = Math.min(CHARGE, P.charge + 1);
  draw(s, p, HAND + extraDraw + (p === 1 && P.turns <= RULES.p2Turns ? RULES.p2Draw : 0) - P.hand.length);
}

// What happens when the active player ends their turn: stolen units go home, Zeus and Medusa strike, then the
// other side's Sentries fire. Also used to preview incoming fire.
export function endEffects(s) {
  const p = s.active, q = 1 - p, P = s.players[p];
  for (const u of s.units) if (u.hijackFrom != null) {
    u.owner = u.hijackFrom; u.hijackFrom = null; u.moved = true; u.attacked = true;
    emit({ e: 'release', uid: u.uid });
  }
  for (const z of s.units.filter((u) => u.owner === p && u.kw.zeus)) {
    if (s.over || !s.units.includes(z)) continue;
    const foes = s.units.filter((u) => u.owner === q && atkOf(s, u) > 0);
    if (!foes.length) continue;
    foes.sort((a, b) => atkOf(s, b) - atkOf(s, a) || hpOf(b) - hpOf(a) || a.uid - b.uid);
    emit({ e: 'zeus', uid: z.uid, r: foes[0].r, c: foes[0].c });
    hit(s, foes[0], 2, null, 'lightning');
  }
  for (const m of s.units.filter((u) => u.owner === p && u.kw.petrify)) {
    if (s.over || !s.units.includes(m)) continue;
    const foes = s.units.filter((u) => u.owner === q && cheb(u.r, u.c, m.r, m.c) <= m.kw.petrify && !isDisabled(s, u));
    if (!foes.length) continue;
    foes.sort((a, b) => cheb(a.r, a.c, m.r, m.c) - cheb(b.r, b.c, m.r, m.c) || atkOf(s, b) - atkOf(s, a) || a.uid - b.uid);
    foes[0].disabledUntil = s.turn + 2;
    emit({ e: 'petrify', uid: m.uid, target: foes[0].uid, r: foes[0].r, c: foes[0].c });
  }
  for (const t of s.units.filter((u) => u.owner === q && u.kw.sentry)) {
    if (s.over) break;
    if (!s.units.includes(t) || isDisabled(s, t)) continue;
    const pick = sentryTarget(s, t);
    if (pick) strike(s, t, pick, 'sentry');
  }
  for (const o of s.units.filter((u) => u.owner === q && u.kw.oil)) {
    if (s.over || !s.units.includes(o) || isDisabled(s, o)) continue;
    const foes = DIR8.map(([dr, dc]) => unitAt(s, o.r + dr, o.c + dc)).filter((v) => v && v.owner === p);
    if (!foes.length) continue;
    emit({ e: 'oil', uid: o.uid, r: o.r, c: o.c });
    for (const v of foes) hit(s, v, o.kw.oil, null, 'oil');
  }
  P.ares = 0; P.freeWorkshop = false;
}

// How much of a side's King (or Hivemind) health is left, against what it started with (parts and new Synapses can
// take it over 100%). When the last round ends with both Kings standing, the higher share wins; even, the second player.
export const lifeShare = (s, p) => lifePieces(s, p).reduce((n, u) => n + hpOf(u), 0) / s.players[p].lifeStart;
function timeUp(s) {
  const a = lifeShare(s, 0), b = lifeShare(s, 1);
  const w = a > b ? 0 : 1;
  s.over = true; s.winner = w;
  emit({ e: 'win', p: w, how: 'time', share: [a, b] });
}

function endTurn(s, keep) {
  const p = s.active, q = 1 - p, P = s.players[p];
  const k = Number.isInteger(keep) && keep >= 0 && keep < P.hand.length ? keep : -1;
  const kept = k >= 0 ? P.hand[k] : null;
  P.discard.push(...P.hand.filter((_, j) => j !== k));
  P.hand = kept ? [kept] : [];
  emit({ e: 'end', p, kept: !!kept });
  endEffects(s);
  if (s.over) return;
  if (p === 1 && P.turns >= RULES.rounds) return timeUp(s);
  if (!s.players[q].joined) { s.awaitingJoin = true; s.active = q; return; }
  startTurn(s, q);
}

// ---------- actions ----------
function doJoin(s, a) {
  const P = s.players[1];
  if (P.joined) throw new Error('That seat is taken');
  P.name = cleanName(a.name) || P.name;
  seat(s, 1, a.faction, a.deck, a.fort);
  emit({ e: 'join', p: 1, faction: a.faction });
  if (s.awaitingJoin) { s.awaitingJoin = false; startTurn(s, 1); }
}

function doPlay(s, a) {
  const p = s.active, P = s.players[p], id = P.hand[a.i];
  if (!id) throw new Error('No such card');
  const d = CARDS[id], cost = costOf(s, p, id);
  if (cost > P.cmd) throw new Error('Not enough Command');
  const t = playTargets(s, a.i);
  if (t.mode !== 'none' && !t.tiles.some(([r, c]) => r === a.r && c === a.c)) throw new Error('Not a valid target');
  if (t.need2 && !play2Targets(s, a.i, a.r, a.c).some(([r, c]) => r === a.r2 && c === a.c2)) throw new Error('Not a valid destination');
  P.cmd -= cost;
  P.hand.splice(a.i, 1);
  emit({ e: 'play', p, card: id, r: a.r, c: a.c, cost });
  const there = a.r != null ? unitAt(s, a.r, a.c) : null;
  if (d.form === 'corepart') {
    attachCore(s, there, id);
  } else if (d.form === 'unit' || d.form === 'structure' || d.form === 'frame' || d.form === 'component') {
    stepOn(s, spawn(s, p, id, a.r, a.c));
    if (d.kw && d.kw.swarm) for (const dc of [-1, 1]) {
      const c = a.c + dc;
      if (free(s, a.r, c)) { stepOn(s, spawn(s, p, id, a.r, c, { token: true })); break; }
    }
  } else if (d.form === 'part') {
    const u = there;
    const j = u.sockets.findIndex((k, j) => k === d.socket && !u.parts[j]);
    u.parts[j] = id;
    rebuild(u);
    emit({ e: 'attach', uid: u.uid, card: id });
  } else {
    P.discard.push(id);
    tactic(s, p, d.effect, a);
  }
}

function mine(s, uid) {
  const u = unitById(s, uid);
  if (!u || u.owner !== s.active) throw new Error('Not your unit');
  return u;
}

export function apply(s, a) {
  const outer = EV;
  EV = [];
  try {
    if (s.over) throw new Error('The game is over');
    if (s.awaitingJoin && a.t !== 'join') throw new Error('Waiting for the other player to join');
    switch (a.t) {
      case 'join': doJoin(s, a); break;
      case 'play': doPlay(s, a); break;
      case 'move': {
        const u = mine(s, a.u);
        if (!moveTargets(s, u).some(([r, c]) => r === a.r && c === a.c)) throw new Error("Can't move there");
        emit({ e: 'move', uid: u.uid, from: [u.r, u.c], to: [a.r, a.c] });
        u.r = a.r; u.c = a.c; u.moved = true;
        stepOn(s, u);
        break;
      }
      case 'attack': {
        const u = mine(s, a.u), t = attackTargets(s, u).find((x) => x.r === a.r && x.c === a.c);
        if (!t) throw new Error("Can't attack that");
        u.attacked = true; u.moved = true;
        strike(s, u, t, 'attack');
        break;
      }
      case 'dock': {
        const u = mine(s, a.u), core = canDock(s, u);
        if (!core) throw new Error("Can't dock");
        emit({ e: 'dock', uid: u.uid, core: core.uid, card: u.card, from: [u.r, u.c], to: [core.r, core.c] });
        s.units.splice(s.units.indexOf(u), 1); // it becomes part of the Colossus
        attachCore(s, core, u.card);
        break;
      }
      case 'leader': useLeader(s, a); break;
      case 'end': endTurn(s, a.keep); break; // (a.msg, a line to the other player, rides along: the rules ignore it)
      case 'concede': { // whoever's turn it is gives up
        const p = s.active;
        s.over = true; s.winner = 1 - p; s.conceded = p;
        emit({ e: 'win', p: 1 - p, how: 'concede' });
        break;
      }
      default: throw new Error('Unknown action ' + a.t);
    }
    return EV;
  } finally {
    EV = outer;
  }
}

// The board as player p sees it: the other side's traps are hidden
export function fogFor(s, p) {
  const c = clone(s);
  c.traps = c.traps.filter((t) => t.owner === p);
  return c;
}

// What the enemy's defenses will do if you end your turn now (nothing is changed)
export function previewEnd(s) {
  const c = clone(s), outer = EV;
  EV = [];
  try { endEffects(c); return { events: EV, after: c }; } finally { EV = outer; }
}

// Every action the active player could take right now except ending the turn (for the bot and the tests)
export function legalActions(s) {
  const out = [], p = s.active, P = s.players[p];
  if (s.over || s.awaitingJoin) return out;
  const seen = new Set();
  P.hand.forEach((id, i) => {
    if (seen.has(id)) return;
    seen.add(id);
    if (costOf(s, p, id) > P.cmd) return;
    const t = playTargets(s, i);
    if (t.mode === 'none') out.push({ t: 'play', i });
    else if (t.mode === 'lane') for (const c of t.lanes) out.push({ t: 'play', i, r: 0, c });
    else for (const [r, c] of t.tiles) {
      if (t.need2) for (const [r2, c2] of play2Targets(s, i, r, c)) out.push({ t: 'play', i, r, c, r2, c2 });
      else out.push({ t: 'play', i, r, c });
    }
  });
  for (const u of s.units) {
    if (u.owner !== p) continue;
    for (const [r, c] of moveTargets(s, u)) out.push({ t: 'move', u: u.uid, r, c });
    for (const x of attackTargets(s, u)) out.push({ t: 'attack', u: u.uid, r: x.r, c: x.c });
    if (canDock(s, u)) out.push({ t: 'dock', u: u.uid });
  }
  if (leaderUsable(s)) {
    const lt = leaderTargets(s);
    if (lt) for (const [r, c] of lt) out.push({ t: 'leader', r, c });
    else out.push({ t: 'leader' });
  }
  return out;
}

// Replays a list of turns (each a list of actions) from a fresh game
export function replay(setup, turns) {
  const s = newGame(setup);
  for (const turn of turns) for (const a of turn) apply(s, a);
  return s;
}

// For the tests: put a card on the board directly
export const _test = { spawn: (s, p, id, r, c, opts) => spawn(s, p, id, r, c, opts) };
