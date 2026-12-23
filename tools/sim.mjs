// Bot against bot, every faction pairing, to find crashes and see the balance.
//   node tools/sim.mjs [games per pairing = 10] [seed = 1]
import { newGame, apply, replay, RULES } from '../src/engine.js';
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('R_')) RULES[k.slice(2)] = isNaN(+v) ? v === 'true' : +v;
console.log('rules', JSON.stringify(RULES));
import { botTurn } from '../src/bot.js';

const N = +(process.argv[2] || 10), SEED = +(process.argv[3] || 1);
const F = ['bb', 'fs', 'mc'];
const wins = {}, seats = [0, 0], lengths = [], played = {}, clock = { n: 0 }, keeps = [];
let games = 0;
const t0 = Date.now();
for (const a of F) for (const b of F) {
  for (let g = 0; g < N; g++) {
    const seed = SEED * 100000 + games;
    const s = newGame({ seed, factions: [a, b] });
    const turns = [];
    while (!s.over && s.turn < 60) {
      const acts = botTurn(s);
      turns.push(acts);
      for (const x of acts) if (x.t === 'play') { /* counted below from the replay */ }
    }
    // the replay must land on the same board
    const r = replay({ seed, factions: [a, b] }, turns);
    if (JSON.stringify(r) !== JSON.stringify(s)) { console.error('REPLAY MISMATCH', a, b, seed); process.exit(1); }
    games++;
    lengths.push(Math.ceil(s.turn / 2));
    if (s.turn >= 60 && !s.over) { console.log('no winner after 60 turns', a, b, seed); continue; }
    const w = s.winner, wf = [a, b][w];
    seats[w]++;
    const key = a === b ? `${a} mirror` : [a, b].sort().join(' v ');
    wins[key] = wins[key] || {}; wins[key][wf] = (wins[key][wf] || 0) + 1;
    keeps.push(s.players[w].keep);
    if (s.players[1 - w].turns >= 10) clock.n++;
  }
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
console.log(`${games} games in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log('rounds per game: avg', avg(lengths), 'min', Math.min(...lengths), 'max', Math.max(...lengths));
console.log('wins by seat (first, second):', seats.join(' / '));
console.log('games that reached the siege clock:', clock.n);
console.log("winner's Keep HP left: avg", avg(keeps));
for (const [k, v] of Object.entries(wins)) console.log(' ', k.padEnd(12), JSON.stringify(v));
