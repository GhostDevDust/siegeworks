// Plays one bot game and prints the board after every turn.  node tools/watch.mjs [bb] [mc] [seed]
import { newGame, apply, hpOf, atkOf, H, W } from '../src/engine.js';
import { botTurn } from '../src/bot.js';
import { CARDS } from '../src/cards.js';
const [a = 'bb', b = 'mc', seed = 7] = process.argv.slice(2);
const s = newGame({ seed: +seed, factions: [a, b] });
const tag = (u) => (u.owner === 0 ? CARDS[u.card].name.slice(0, 3).toUpperCase() : CARDS[u.card].name.slice(0, 3).toLowerCase()) + `${atkOf(s, u)}/${hpOf(u)}`;
function board() {
  for (let r = 0; r < H; r++) {
    let line = `${r} `;
    for (let c = 0; c < W; c++) { const u = s.units.find((x) => x.r === r && x.c === c); line += (u ? tag(u) : '.').padEnd(9); }
    console.log(line);
  }
}
while (!s.over && s.turn < 40) {
  const p = s.active, P = s.players[p], cmd = P.cmd, hand = P.hand.map((id) => CARDS[id].name).join(', ');
  const acts = botTurn(s);
  console.log(`\n=== turn ${s.turn - (s.over ? 0 : 1)} P${p} (${P.faction}) cmd ${cmd} hand: ${hand}`);
  console.log('   ', acts.map((x) => x.t === 'play' ? `play ${x.i}@${x.r},${x.c}` : x.t === 'move' ? `mv#${x.u}->${x.r},${x.c}` : x.t === 'attack' ? `atk#${x.u}->${x.keep ? 'KEEP' : x.r + ',' + x.c}` : x.t === 'breach' ? `BREACH#${x.u}` : x.t).join('  '));
  board();
  console.log(`   keeps: P0 ${s.players[0].keep}  P1 ${s.players[1].keep}`);
}
console.log('winner', s.winner);
