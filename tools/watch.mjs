// Plays one bot game and prints the board after every turn.  node tools/watch.mjs [bb] [mc] [seed] [level]
import { newGame, hpOf, atkOf, H, W } from '../src/engine.js';
import { botTurn, seededRandom } from '../src/bot.js';
import { CARDS } from '../src/cards.js';
const [a = 'bb', b = 'mc', seed = 7, level = 'medium'] = process.argv.slice(2);
const s = newGame({ seed: +seed, factions: [a, b] });
const rng = seededRandom(+seed);
const tag = (u) => { const n = CARDS[u.card].name.slice(0, 3); return (u.owner === 0 ? n.toUpperCase() : n.toLowerCase()) + (u.kw.king ? '*' : '') + `${atkOf(s, u)}/${hpOf(u)}`; };
function board() {
  for (let r = 0; r < H; r++) {
    let line = `${r} `;
    for (let c = 0; c < W; c++) { const u = s.units.find((x) => x.r === r && x.c === c); line += (u ? tag(u) : '.').padEnd(10); }
    console.log(line);
  }
}
const life = (p) => s.units.filter((u) => u.home === p && (u.kw.king || u.kw.synapse)).map((u) => `${CARDS[u.card].name} ${hpOf(u)}/${u.maxHp}${u.docked ? ' parts ' + u.docked.length : ''}`).join(', ');
while (!s.over && s.turn < 60) {
  const p = s.active, P = s.players[p], cmd = P.cmd, hand = P.hand.map((id) => CARDS[id].name).join(', ');
  const acts = botTurn(s, { level, rng });
  console.log(`\n=== turn ${s.turn - (s.over ? 0 : 1)} P${p} (${P.faction}) cmd ${cmd} hand: ${hand}`);
  console.log('   ', acts.map((x) => x.t === 'play' ? `play ${x.i}@${x.r},${x.c}` : x.t === 'move' ? `mv#${x.u}->${x.r},${x.c}` : x.t === 'attack' ? `atk#${x.u}->${x.r},${x.c}` : x.t === 'dock' ? `DOCK#${x.u}` : x.t).join('  '));
  board();
  console.log(`   P0: ${life(0)}   |   P1: ${life(1)}`);
}
console.log('winner', s.winner);
