import test from 'node:test';
import assert from 'node:assert/strict';
import { newRecord, encode, decode, rebuild } from '../src/link.js';
import { apply, clone } from '../src/engine.js';
import { botTurn } from '../src/bot.js';

test('a whole match survives the trip through a link', async () => {
  const rec = newRecord({ seed: 1234, faction: 'mc', name: 'Dustin' });
  let s = rebuild(rec);
  rec.turns.push(botTurn(s));                        // Dustin's first turn
  s = rebuild(rec);
  assert.equal(s.awaitingJoin, true);
  const t2 = [{ t: 'join', faction: 'bb', name: 'Jeff' }];
  apply(s, t2[0]);
  t2.push(...botTurn(s));
  rec.turns.push(t2);
  while (!s.over && rec.turns.length < 40) rec.turns.push(botTurn(s));
  const code = await encode(rec);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const back = await decode(code);
  assert.deepEqual(back, rec);
  assert.equal(JSON.stringify(rebuild(back)), JSON.stringify(s));
  console.log(`   ${rec.turns.length} turns, ${rec.turns.flat().length} actions -> ${code.length} characters`);
  assert.ok(code.length < 4000);
});
