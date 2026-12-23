// Bot against bot, every faction pairing, to find crashes and see the balance.
//   node tools/sim.mjs [games per pairing = 10] [seed = 1]
//   LEVELS=hard,medium node tools/sim.mjs 20     (bot level for the first and second seat; default medium,medium)
//   R_clock=10 node tools/sim.mjs                 (override any number in RULES)
import { newGame, replay, RULES } from '../src/engine.js';
import { botTurn, seededRandom, WEIGHTS, deckForLevel } from '../src/bot.js';
import { CARDS } from '../src/cards.js';
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('R_')) RULES[k.slice(2)] = isNaN(+v) ? v === 'true' : +v;
// CARDS="fs_skitter.cost=1;bb_king.hp=10;fs_synapse.kw.regen=2" tries card changes without editing cards.js
for (const part of (process.env.CARDS || '').split(';').filter(Boolean)) {
  const [path, val] = part.split('='), keys = path.split('.');
  let o = CARDS[keys[0]];
  for (const k of keys.slice(1, -1)) o = o[k];
  o[keys[keys.length - 1]] = isNaN(+val) ? val : +val;
}
if (process.env.CARDS) console.log('cards', process.env.CARDS);
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('W_')) WEIGHTS[k.slice(2)] = +v;
if (Object.keys(process.env).some((k) => k.startsWith('W_'))) console.log('weights', JSON.stringify(WEIGHTS));
const N = +(process.argv[2] || 10), SEED = +(process.argv[3] || 1);
const LEVELS = (process.env.LEVELS || 'medium,medium').split(',');
const F = ['bb', 'fs', 'mc'];
const wins = {}, seats = [0, 0], lengths = [], how = {}, colossus = { built: 0, games: 0 }, byLevel = {};
let games = 0, unfinished = 0;
const t0 = Date.now();
console.log('rules', JSON.stringify(RULES), 'levels', LEVELS.join(' v '));
for (const a of F) for (const b of F) {
  for (let g = 0; g < N; g++) {
    const seed = SEED * 100000 + games;
    const lv = process.env.SWAP && games % 2 ? [LEVELS[1], LEVELS[0]] : LEVELS;
    const decks = [deckForLevel(lv[0], a), deckForLevel(lv[1], b)];
    const s = newGame({ seed, factions: [a, b], decks });
    const rng = seededRandom(seed);
    const turns = [];
    let lastHow = null, built = false, timeUp = false;
    while (!s.over && s.turn < 80) turns.push(botTurn(s, { level: lv[s.active], rng, onEvents: (ev) => { for (const e of ev) { if (e.e === 'damage') lastHow = e.how; if (e.e === 'colossus') built = true; if (e.e === 'win' && e.how === 'time') timeUp = true; } } }));
    const r = replay({ seed, factions: [a, b], decks }, turns);
    if (JSON.stringify(r) !== JSON.stringify(s)) { console.error('REPLAY MISMATCH', a, b, seed); process.exit(1); }
    games++;
    lengths.push(Math.ceil(s.turn / 2));
    if (a === 'mc' || b === 'mc') { colossus.games++; if (built) colossus.built++; }
    if (!s.over) { unfinished++; continue; }
    const w = s.winner, wf = [a, b][w];
    seats[w]++;
    byLevel[lv[w]] = (byLevel[lv[w]] || 0) + 1;
    const key = timeUp ? 'on damage after the last round' : [a, b][1 - w] !== 'fs' ? 'King killed' : 'Synapses destroyed';
    how[key] = (how[key] || 0) + 1;
    const mk = a === b ? `${a} mirror` : [a, b].sort().join(' v ');
    wins[mk] = wins[mk] || {}; wins[mk][wf] = (wins[mk][wf] || 0) + 1;
  }
}
const avg = (x) => (x.reduce((p, q) => p + q, 0) / x.length).toFixed(1);
console.log(`${games} games in ${((Date.now() - t0) / 1000).toFixed(1)} s${unfinished ? `, ${unfinished} unfinished after 40 rounds` : ''}`);
console.log('rounds per game: avg', avg(lengths), 'min', Math.min(...lengths), 'max', Math.max(...lengths));
console.log('wins by seat (first, second):', seats.join(' / '), ' how:', JSON.stringify(how));
if (process.env.SWAP) console.log('wins by level:', JSON.stringify(byLevel));
console.log(`Colossus completed in ${colossus.built} of ${colossus.games} games with Mech`);
for (const [k, v] of Object.entries(wins)) console.log(' ', k.padEnd(12), JSON.stringify(v));
