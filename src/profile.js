// Your collection and decks, saved in this browser. You start with the three starter decks; every match you finish
// against the bot or a friend wins you cards (3 for a win, 1 for a loss) from the faction you played.
import { CARDS, DECKS, FACTIONS, RARITY_MAX, DECK_SIZE, DEFAULT_FORTS } from './cards.js';
import { deckProblem, fortProblem } from './engine.js';

const KEY = 'siegeworks:profile';
export const REWARDS = { win: 3, loss: 1 };

function starterOwned() {
  const owned = {};
  for (const f of Object.keys(DECKS)) {
    const n = {};
    for (const id of DECKS[f]) n[id] = (n[id] || 0) + 1;
    for (const [id, k] of Object.entries(n)) owned[id] = Math.max(owned[id] || 0, k);
  }
  return owned;
}

export function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY)); } catch { p = null; }
  if (!p || p.v !== 1) p = { v: 1, owned: {}, decks: {}, forts: {}, wins: 0, losses: 0, rewarded: [] };
  if (!p.forts) p.forts = {};
  // starter cards are always yours (also when a new version changes the starter decks)
  for (const [id, n] of Object.entries(starterOwned())) p.owned[id] = Math.max(p.owned[id] || 0, n);
  for (const id of Object.keys(p.owned)) if (!CARDS[id] || !CARDS[id].collectible) delete p.owned[id];
  for (const f of Object.keys(DECKS)) if (!p.decks[f] || problemFor(p, f, p.decks[f])) p.decks[f] = DECKS[f].slice();
  for (const f of Object.keys(DECKS)) if (!p.forts[f] || fortProblem(f, p.forts[f])) p.forts[f] = structuredClone(DEFAULT_FORTS[f]);
  return p;
}
export function saveProfile(p) { localStorage.setItem(KEY, JSON.stringify(p)); }

// What's wrong with a deck for this player (rules, or cards they don't own enough of)
export function problemFor(p, faction, list) {
  const bad = deckProblem(faction, list);
  if (bad) return bad;
  const n = {};
  for (const id of list) {
    n[id] = (n[id] || 0) + 1;
    if (n[id] > (p.owned[id] || 0)) return `You own ${p.owned[id] || 0} ${CARDS[id].name}`;
  }
  return null;
}

export const deckFor = (p, faction) => p.decks[faction].slice();
export const fortFor = (p, faction) => structuredClone(p.forts[faction]);

// Every card a faction's deck could use, in a sensible order: type, then cost, then name
const TYPE_ORDER = { attack: 0, defense: 1, special: 2, workshop: 3 };
export function poolFor(faction) {
  return Object.values(CARDS).filter((d) => d.collectible && (d.faction === faction || d.faction === 'w'))
    .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.cost - b.cost || a.name.localeCompare(b.name)).map((d) => d.id);
}

export function collectionCount(p) {
  const all = Object.values(CARDS).filter((d) => d.collectible);
  let have = 0, max = 0;
  for (const d of all) { max += RARITY_MAX[d.rarity]; have += Math.min(p.owned[d.id] || 0, RARITY_MAX[d.rarity]); }
  return { have, max };
}

// Cards won after a match. Rare and legendary cards come up less often; cards you've never had come up more.
// Only once per match (matchKey), so reopening a finished match doesn't pay out again.
export function grantRewards(p, faction, won, matchKey) {
  if (matchKey && p.rewarded.includes(matchKey)) return null;
  const weight = { common: 6, rare: 3, legendary: 1.5 };
  const got = [];
  for (let k = 0; k < (won ? REWARDS.win : REWARDS.loss); k++) {
    const pool = poolFor(faction).filter((id) => (p.owned[id] || 0) < RARITY_MAX[CARDS[id].rarity]);
    if (!pool.length) break;
    const w = pool.map((id) => weight[CARDS[id].rarity] * ((p.owned[id] || 0) === 0 ? 2 : 1));
    let x = Math.random() * w.reduce((a, b) => a + b, 0), pick = pool[0];
    for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) { pick = pool[i]; break; } }
    p.owned[pick] = (p.owned[pick] || 0) + 1;
    got.push(pick);
  }
  if (won) p.wins++; else p.losses++;
  if (matchKey) { p.rewarded.push(matchKey); if (p.rewarded.length > 300) p.rewarded.splice(0, 100); }
  saveProfile(p);
  return got;
}

export const DECK_RULES = `${DECK_SIZE} cards from your faction and the shared Workshop cards. Up to 3 copies of a Common, 2 of a Rare, 1 of a Legendary.`;
export { FACTIONS };
