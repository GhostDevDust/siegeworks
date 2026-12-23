// Which cards each faction plays, and how fast the Colossus comes together.  node tools/pace.mjs [games per pairing]
import { newGame, RULES } from '../src/engine.js';
import { botTurn, seededRandom } from '../src/bot.js';
import { CARDS } from '../src/cards.js';
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('R_')) RULES[k.slice(2)] = isNaN(+v) ? v === 'true' : +v;
const N = +(process.argv[2] || 3);
const F = ['bb', 'fs', 'mc'];
const plays = {}, games = {}, docked = [], complete = [];
let g = 0;
for (const a of F) for (const b of F) for (let k = 0; k < N; k++) {
  const seed = 7000 + g++;
  const s = newGame({ seed, factions: [a, b] });
  const rng = seededRandom(seed);
  for (const f of [a, b]) games[f] = (games[f] || 0) + 1;
  while (!s.over && s.turn < 80) {
    const me = s.players[s.active].faction;
    botTurn(s, { rng, onEvents: (ev) => {
      for (const e of ev) {
        if (e.e === 'play') { plays[me] = plays[me] || {}; plays[me][e.card] = (plays[me][e.card] || 0) + 1; }
        if (e.e === 'attach' && s.units.find((u) => u.uid === e.uid)?.docked) docked.push(Math.ceil(s.turn / 2));
        if (e.e === 'colossus') complete.push(Math.ceil(s.turn / 2));
      }
    } });
  }
}
const avg = (x) => (x.length ? (x.reduce((p, q) => p + q, 0) / x.length).toFixed(1) : '-');
console.log('rules', JSON.stringify(RULES));
console.log(`Colossus parts bolted on: ${docked.length} (avg round ${avg(docked)}); completed ${complete.length} times (avg round ${avg(complete)})`);
for (const f of F) {
  const p = Object.entries(plays[f] || {}).sort((x, y) => y[1] - x[1]).map(([id, n]) => `${CARDS[id].name} ${(n / games[f]).toFixed(1)}`);
  console.log(f, 'plays/game:', p.join(', '));
}
