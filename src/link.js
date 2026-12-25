// Matches travel in links. The whole match is a seed, the first player's faction and name, and the list of every
// action in every turn; the board is rebuilt by replaying it. Packed small, deflated and put in the URL's #fragment
// (the fragment never goes to a server).
import { newGame, apply } from './engine.js';

const pack = (a) => {
  switch (a.t) {
    case 'play': return a.r2 != null ? ['p', a.i, a.r, a.c, a.r2, a.c2] : a.r != null ? ['p', a.i, a.r, a.c] : ['p', a.i];
    case 'move': return ['m', a.u, a.r, a.c];
    case 'attack': return ['a', a.u, a.r, a.c];
    case 'dock': return ['d', a.u];
    case 'leader': return a.r != null ? ['l', a.r, a.c] : ['l'];
    case 'end': return a.msg ? ['e', a.keep ?? -1, a.msg] : ['e', a.keep ?? -1];
    case 'concede': return ['c'];
    case 'join': return ['j', a.faction, a.name || '', a.deck || 0, a.fort || 0];
  }
  throw new Error('Unknown action ' + a.t);
};
const unpack = (x) => {
  switch (x[0]) {
    case 'p': return x.length >= 6 ? { t: 'play', i: x[1], r: x[2], c: x[3], r2: x[4], c2: x[5] } : x.length >= 4 ? { t: 'play', i: x[1], r: x[2], c: x[3] } : { t: 'play', i: x[1] };
    case 'm': return { t: 'move', u: x[1], r: x[2], c: x[3] };
    case 'a': return { t: 'attack', u: x[1], r: x[2], c: x[3] };
    case 'd': return { t: 'dock', u: x[1] };
    case 'l': return x.length >= 3 ? { t: 'leader', r: x[1], c: x[2] } : { t: 'leader' };
    case 'e': return x[2] ? { t: 'end', keep: x[1], msg: String(x[2]).slice(0, 120) } : { t: 'end', keep: x[1] };
    case 'c': return { t: 'concede' };
    case 'j': { const a = { t: 'join', faction: x[1], name: x[2] }; if (x[3]) a.deck = x[3]; if (x[4]) a.fort = x[4]; return a; }
  }
  throw new Error('Bad action in link');
};

// v3 = Kings, fortresses and 10-round matches. Older links (v1 Keeps, v2 Kings without fortresses) can't be replayed.
export function newRecord({ seed, faction, name, deck, fort }) {
  return { v: 3, id: Math.random().toString(36).slice(2, 10), seed, f0: faction, n0: name || 'Player 1', d0: deck || null, F0: fort || null, turns: [] };
}

export const setupOf = (rec) => ({ seed: rec.seed, factions: [rec.f0, null], names: [rec.n0], decks: [rec.d0 || null, null], forts: [rec.F0 || null, null] });

// Rebuild the board from a record. upTo = how many turns to replay (default all)
export function rebuild(rec, upTo = rec.turns.length) {
  const s = newGame(setupOf(rec));
  for (const turn of rec.turns.slice(0, upTo)) for (const a of turn) apply(s, a);
  return s;
}

const b64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (ch) => ch.charCodeAt(0)); };
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

export async function encode(rec) {
  const json = JSON.stringify({ ...rec, turns: rec.turns.map((t) => t.map(pack)) });
  return b64(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw')));
}

export async function decode(str) {
  const json = new TextDecoder().decode(await pipe(unb64(str), new DecompressionStream('deflate-raw')));
  const raw = JSON.parse(json);
  if (raw.v === 1 || raw.v === 2) throw new Error('This match was made with an older version of the game');
  if (raw.v !== 3 || !Array.isArray(raw.turns)) throw new Error('Not a Siegeworks match');
  return { ...raw, turns: raw.turns.map((t) => t.map(unpack)) };
}

export async function linkFor(rec, base = location.href.split('#')[0]) {
  return `${base}#m=${await encode(rec)}`;
}

// ---------- matches saved in this browser ----------
const KEY = 'siegeworks:matches';
export function savedMatches() { // matches from the first demo (v1, Keep rules) can't be replayed any more
  let all;
  try { all = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
  for (const [id, m] of Object.entries(all)) if (!m.rec || m.rec.v !== 3) delete all[id];
  return all;
}
export function saveMatch(rec, seat, extra = {}) {
  const all = savedMatches();
  all[rec.id] = { ...(all[rec.id] || {}), ...extra, id: rec.id, seat, rec, updated: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(all));
}
export function forgetMatch(id) {
  const all = savedMatches();
  delete all[id];
  localStorage.setItem(KEY, JSON.stringify(all));
}
