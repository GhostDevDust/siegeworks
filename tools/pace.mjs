// Where Keep damage comes from, per faction, and what each faction plays.  node tools/pace.mjs [games per pairing]
import { newGame, RULES } from '../src/engine.js';
import { botTurn } from '../src/bot.js';
import { CARDS } from '../src/cards.js';
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('R_')) RULES[k.slice(2)] = isNaN(+v) ? v === 'true' : +v;
const N = +(process.argv[2] || 3);
const F = ['bb', 'fs', 'mc'];
const dealt = {}, plays = {}, games = {}, rounds = [];
let g = 0;
for (const a of F) for (const b of F) for (let k = 0; k < N; k++) {
  const s = newGame({ seed: 7000 + g++, factions: [a, b] });
  for (const f of [a, b]) games[f] = (games[f] || 0) + 1;
  while (!s.over && s.turn < 60) {
    const me = s.players[s.active].faction;
    botTurn(s, (ev) => {
      for (const e of ev) {
        if (e.e === 'keep') { const by = e.how === 'clock' ? 'clock' : s.players[1 - e.p].faction; dealt[by] = dealt[by] || {}; dealt[by][e.how] = (dealt[by][e.how] || 0) + e.n; }
        if (e.e === 'play') { plays[me] = plays[me] || {}; plays[me][e.card] = (plays[me][e.card] || 0) + 1; }
      }
    });
  }
  rounds.push(Math.ceil(s.turn / 2));
}
console.log('rules', JSON.stringify(RULES), 'avg rounds', (rounds.reduce((a, b) => a + b) / rounds.length).toFixed(1));
for (const f of F) {
  const d = dealt[f] || {};
  console.log(f, 'keep damage dealt per game:', Object.entries(d).map(([k, v]) => `${k} ${(v / games[f]).toFixed(1)}`).join(', '));
  const p = Object.entries(plays[f] || {}).sort((x, y) => y[1] - x[1]).map(([id, n]) => `${CARDS[id].name} ${(n / games[f]).toFixed(1)}`);
  console.log('   plays/game:', p.join(', '));
}
