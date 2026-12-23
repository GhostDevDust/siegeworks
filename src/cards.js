// Every card in the game. The engine reads these; the UI shows them.
//
// type:  attack | defense | special | workshop   (the card's colour, and the row it goes in)
// form:  unit (a character) | structure (a building) | tactic (one-shot) | frame (starts a contraption) | part (bolts onto one)
// move:  { k: 'step'|'march'|'fly'|'leap'|'none', n }      chess-like movement
// attack:{ k: 'melee'|'shoot'|'lob'|'sweep'|'pierce'|'zap'|'none', n }
// kw:    keywords the engine knows (see KEYWORDS below)

export const FACTIONS = {
  bb: {
    id: 'bb', name: 'Bloodbath', tag: 'Gods and heroes of Greek myth',
    blurb: 'Hits hard, grows stronger with every kill, and calls down the gods. Weak walls: win before they build up.',
    leader: { name: 'Kyros the Red', power: 'Thunderbolt', text: 'Deal 3 damage to any enemy.', target: 'enemy' },
    colors: ['#b3262e', '#d9a441'],
  },
  fs: {
    id: 'fs', name: 'Farsiders', tag: 'Invaders from the far side',
    blurb: 'Weak one-on-one, but there are always more. Teleport, phase through walls, and steal enemy units.',
    leader: { name: 'The Far Voice', power: 'Hive Call', text: 'Two Skitterlings appear in your Front row, ready to act.', target: 'none' },
    colors: ['#18b5a6', '#8b5cf6'],
  },
  mc: {
    id: 'mc', name: 'Mech', tag: 'War machines',
    blurb: 'Slow, armored and deadly at range. The best contraptions in the game. Wins the long siege.',
    leader: { name: 'Unit Zero', power: 'Rapid Assembly', text: 'Your Workshop cards cost 0 this turn.', target: 'none' },
    colors: ['#e07b1f', '#8fa3b8'],
  },
};

export const KEYWORDS = {
  sentry: 'Sentry: fires on its own at the end of each enemy turn, at the closest enemy in range.',
  breaker: 'Breaker: double damage to structures and contraptions, and double Breach damage.',
  siege: 'Siege: can hit the enemy Keep when it is within range.',
  swift: 'Swift: can act the turn it is played.',
  armor: 'Armor: takes that much less damage from each hit (always at least 1).',
  bloodlust: 'Bloodlust: +1 ATK each time it destroys an enemy.',
  phase: 'Phase: moves through other units.',
  swarm: 'Swarm: brings a second Skitterling with it.',
  regen: 'Regen: heals at the start of your turn.',
  poison: 'Poison: its target takes 1 damage at the start of each of its next 2 turns.',
  pull: 'Pull: drags its target 1 tile closer.',
  chain: 'Chain: also deals 1 damage to each enemy next to its target.',
  phalanx: 'Phalanx: Armor 1 while next to another friendly Defense unit.',
  deployPoint: 'Deploy Point: your Attack units can be played next to it.',
  shield: 'Shield: blocks the next hit completely.',
};

const C = {};
const add = (id, def) => { C[id] = { id, ...def }; };

// ---------- Workshop cards anyone can use ----------
add('w_frame', { name: 'Siege Frame', faction: 'w', type: 'workshop', form: 'frame', cost: 1, hp: 4, sockets: ['weapon', 'drive', 'armor'],
  text: 'A contraption to build on. A weapon makes it a tower; add a drive and it rolls.' });
add('w_wheels', { name: 'Wheels', faction: 'w', type: 'workshop', form: 'part', socket: 'drive', cost: 1, give: { move: { k: 'march', n: 1 } },
  text: 'Drive: March 1.' });
add('w_catapult', { name: 'Catapult', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 2, attack: { k: 'lob', n: 3 }, kw: { siege: 1 } },
  text: 'Weapon: ATK 2, Lob 3. Siege.' });
add('w_ram', { name: 'Battering Ram', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 1, give: { atk: 3, attack: { k: 'melee' }, kw: { breaker: 1 } },
  text: 'Weapon: ATK 3, Melee. Breaker.' });
add('w_ballista', { name: 'Ballista', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 3, attack: { k: 'shoot', n: 3 } },
  text: 'Weapon: ATK 3, Shoot 3.' });
add('w_plating', { name: 'Iron Plating', faction: 'w', type: 'workshop', form: 'part', socket: 'armor', cost: 1, give: { hp: 3 },
  text: 'Armor: +3 HP.' });

// ---------- Bloodbath ----------
add('bb_raider', { name: 'Spartan Raider', faction: 'bb', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 3, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { bloodlust: 1 },
  text: 'Bloodlust: +1 ATK each time it destroys an enemy.' });
add('bb_harpy', { name: 'Harpy', faction: 'bb', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 2, move: { k: 'fly', n: 2 }, attack: { k: 'melee' },
  text: 'Flies over anything.' });
add('bb_centaur', { name: 'Outrider', faction: 'bb', type: 'attack', form: 'unit', cost: 3, atk: 3, hp: 3, move: { k: 'leap' }, attack: { k: 'melee' },
  text: 'Leaps like a chess knight, over anything.' });
add('bb_minotaur', { name: 'Minotaur', faction: 'bb', type: 'attack', form: 'unit', cost: 5, atk: 4, hp: 6, move: { k: 'march', n: 1 }, attack: { k: 'sweep' }, kw: { breaker: 1 },
  text: 'Sweep: hits every enemy next to it. Breaker.' });
add('bb_hoplite', { name: 'Hoplite', faction: 'bb', type: 'defense', form: 'unit', cost: 2, atk: 1, hp: 5, move: { k: 'step', n: 1 }, attack: { k: 'melee' }, kw: { phalanx: 1 },
  text: 'Phalanx: Armor 1 while next to another friendly Defense unit.' });
add('bb_archer', { name: 'Bronze Archer', faction: 'bb', type: 'defense', form: 'unit', cost: 2, atk: 2, hp: 3, move: { k: 'none' }, attack: { k: 'shoot', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry.' });
add('bb_zeus', { name: 'Zeus, Stormfather', faction: 'bb', type: 'special', form: 'unit', cost: 6, atk: 0, hp: 6, move: { k: 'none' }, attack: { k: 'none' }, kw: { zeus: 1 },
  text: 'At the end of your turn, lightning hits the enemy with the most ATK for 2.' });
add('bb_ares', { name: "Ares' Fury", faction: 'bb', type: 'special', form: 'tactic', cost: 2, target: 'none', effect: 'ares',
  text: 'Your Attack units get +2 ATK this turn.' });
add('bb_aegis', { name: "Athena's Aegis", faction: 'bb', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'shield',
  text: 'Give one of your units a Shield: it blocks the next hit.' });
add('bb_offering', { name: 'Blood Offering', faction: 'bb', type: 'special', form: 'tactic', cost: 0, target: 'friend', effect: 'offering',
  text: 'Destroy one of your units. Gain Command equal to its cost.' });
add('bb_trojan', { name: 'Trojan Horse', faction: 'bb', type: 'workshop', form: 'frame', cost: 3, hp: 7, sockets: ['weapon', 'armor'],
  builtin: { move: { k: 'march', n: 1 }, kw: { deployPoint: 1 } },
  text: 'Wheels built in (March 1). Deploy Point: your Attack units can be played next to it.' });
add('bb_greekfire', { name: 'Greek Fire Siphon', faction: 'bb', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 2, attack: { k: 'pierce', n: 2 } },
  text: 'Weapon: ATK 2, Pierce 2 (burns every enemy in a line).' });

// ---------- Farsiders ----------
add('fs_skitter', { name: 'Skitterling', faction: 'fs', type: 'attack', form: 'unit', cost: 2, atk: 1, hp: 1, move: { k: 'march', n: 3 }, attack: { k: 'melee' }, kw: { swarm: 1 },
  text: 'Swarm: a second Skitterling comes with it.' });
add('fs_stalker', { name: 'Void Stalker', faction: 'fs', type: 'attack', form: 'unit', cost: 3, atk: 3, hp: 3, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { phase: 1 },
  text: 'Phase: moves through other units.' });
add('fs_ripper', { name: 'Ripper Drone', faction: 'fs', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 2, move: { k: 'fly', n: 2 }, attack: { k: 'melee' },
  text: 'Flies over anything.' });
add('fs_lancer', { name: 'Gravity Lancer', faction: 'fs', type: 'attack', form: 'unit', cost: 3, atk: 2, hp: 3, move: { k: 'march', n: 1 }, attack: { k: 'shoot', n: 3 }, kw: { pull: 1 },
  text: 'Pull: drags its target 1 tile closer.' });
add('fs_brood', { name: 'Brood Mother', faction: 'fs', type: 'attack', form: 'unit', cost: 4, atk: 1, hp: 5, move: { k: 'step', n: 1 }, attack: { k: 'melee' }, kw: { brood: 1 },
  text: 'At the start of your turn, hatches a Skitterling next to her.' });
add('fs_spore', { name: 'Spore Turret', faction: 'fs', type: 'defense', form: 'structure', cost: 2, atk: 1, hp: 3, move: { k: 'none' }, attack: { k: 'shoot', n: 2 }, kw: { sentry: 1, poison: 1 },
  text: 'Sentry. Poison: its target takes 1 at the start of its next 2 turns.' });
add('fs_barrier', { name: 'Psi Barrier', faction: 'fs', type: 'defense', form: 'structure', cost: 2, atk: 0, hp: 6, move: { k: 'none' }, attack: { k: 'none' }, kw: { regen: 2 },
  text: 'A wall. Regen 2.' });
add('fs_node', { name: 'Hive Node', faction: 'fs', type: 'defense', form: 'structure', cost: 3, atk: 0, hp: 4, move: { k: 'none' }, attack: { k: 'none' }, kw: { income: 1 },
  text: '+1 Command at the start of your turn.' });
add('fs_hijack', { name: 'Mind Hijack', faction: 'fs', type: 'special', form: 'tactic', cost: 3, target: 'enemy', effect: 'hijack',
  text: 'Take control of an enemy Attack unit (cost 3 or less) until the end of your turn. It can act right away.' });
add('fs_abduct', { name: 'Abduction Beam', faction: 'fs', type: 'special', form: 'tactic', cost: 3, target: 'enemy', effect: 'abduct',
  text: 'Remove an enemy unit or structure that has 3 HP or less.' });
add('fs_blink', { name: 'Blink', faction: 'fs', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'blink',
  text: 'Teleport one of your units to an empty tile up to 3 away. It can still act.' });
add('fs_mutagen', { name: 'Mutagen', faction: 'fs', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'mutagen',
  text: 'One of your units gets +1 ATK and +2 HP for good.' });
add('fs_pod', { name: 'Brood Pod', faction: 'fs', type: 'workshop', form: 'frame', cost: 2, hp: 4, sockets: ['weapon', 'drive', 'armor'], builtin: { kw: { regen: 1 } },
  text: 'A living contraption. Regen 1.' });
add('fs_lance', { name: 'Plasma Lance', faction: 'fs', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 2, attack: { k: 'pierce', n: 3 } },
  text: 'Weapon: ATK 2, Pierce 3 (hits every enemy in a line).' });
add('fs_legs', { name: 'Skitter Legs', faction: 'fs', type: 'workshop', form: 'part', socket: 'drive', cost: 1, give: { move: { k: 'step', n: 2 } },
  text: 'Drive: Step 2 (any direction, twice).' });

// ---------- Mech ----------
add('mc_rivet', { name: 'Rivet Trooper', faction: 'mc', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 3, move: { k: 'march', n: 2 }, attack: { k: 'shoot', n: 3 }, kw: { armor: 1 },
  text: 'Armor 1.' });
add('mc_drone', { name: 'Scout Drone', faction: 'mc', type: 'attack', form: 'unit', cost: 1, atk: 1, hp: 2, move: { k: 'fly', n: 3 }, attack: { k: 'melee' }, kw: { swift: 1 },
  text: 'Swift: can act the turn it is played.' });
add('mc_rocket', { name: 'Rocket Trooper', faction: 'mc', type: 'attack', form: 'unit', cost: 3, atk: 2, hp: 3, move: { k: 'march', n: 1 }, attack: { k: 'lob', n: 4 }, kw: { siege: 1 },
  text: 'Siege: can hit the enemy Keep from 4 rows away (from the middle of the field).' });
add('mc_jugg', { name: 'Juggernaut', faction: 'mc', type: 'attack', form: 'unit', cost: 5, atk: 4, hp: 8, move: { k: 'march', n: 1 }, attack: { k: 'melee' }, kw: { armor: 2, breaker: 1 },
  text: 'Armor 2. Breaker.' });
add('mc_gatling', { name: 'Gatling Turret', faction: 'mc', type: 'defense', form: 'structure', cost: 3, atk: 2, hp: 4, move: { k: 'none' }, attack: { k: 'shoot', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry.' });
add('mc_tesla', { name: 'Tesla Pylon', faction: 'mc', type: 'defense', form: 'structure', cost: 3, atk: 2, hp: 4, move: { k: 'none' }, attack: { k: 'zap', n: 2 }, kw: { sentry: 1, chain: 1 },
  text: 'Sentry. Chain: also hits each enemy next to its target for 1.' });
add('mc_wall', { name: 'Blast Wall', faction: 'mc', type: 'defense', form: 'structure', cost: 1, atk: 0, hp: 6, move: { k: 'none' }, attack: { k: 'none' }, kw: { armor: 1 },
  text: 'A wall. Armor 1.' });
add('mc_repair', { name: 'Repair Drone', faction: 'mc', type: 'defense', form: 'unit', cost: 2, atk: 0, hp: 3, move: { k: 'step', n: 1 }, attack: { k: 'none' }, kw: { repair: 2 },
  text: 'At the start of your turn, heals 2 to each of your units next to it.' });
add('mc_overclock', { name: 'Overclock', faction: 'mc', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'overclock',
  text: 'One of your units can move and attack again this turn (even if just played). It takes 1 damage.' });
add('mc_emp', { name: 'EMP Blast', faction: 'mc', type: 'special', form: 'tactic', cost: 2, target: 'lane', effect: 'emp',
  text: "Pick a lane. Enemy units in it can't move, attack or fire until your next turn." });
add('mc_foreman', { name: 'Foreman', faction: 'mc', type: 'special', form: 'unit', cost: 2, atk: 0, hp: 3, move: { k: 'none' }, attack: { k: 'none' }, kw: { foreman: 1 },
  text: 'Your Workshop cards cost 1 less.' });
add('mc_chassis', { name: 'Mk II Chassis', faction: 'mc', type: 'workshop', form: 'frame', cost: 1, hp: 5, sockets: ['weapon', 'drive', 'armor', 'armor'],
  text: 'A steel contraption with two Armor sockets.' });
add('mc_treads', { name: 'Tank Treads', faction: 'mc', type: 'workshop', form: 'part', socket: 'drive', cost: 2, give: { move: { k: 'march', n: 1 }, hp: 2 },
  text: 'Drive: March 1, +2 HP.' });
add('mc_rockets', { name: 'Rocket Pod', faction: 'mc', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 3, attack: { k: 'lob', n: 3 }, kw: { siege: 1 } },
  text: 'Weapon: ATK 3, Lob 3. Siege.' });
add('mc_reactor', { name: 'Reactor Core', faction: 'mc', type: 'workshop', form: 'part', socket: 'armor', cost: 2, give: { atkBonus: 1, moveBonus: 1 },
  text: 'Armor socket: +1 ATK and +1 move.' });

export const CARDS = C;

// The demo's fixed 20-card decks
const deck = (spec) => Object.entries(spec).flatMap(([id, n]) => Array(n).fill(id));
export const DECKS = {
  bb: deck({ bb_raider: 3, bb_harpy: 1, bb_centaur: 2, bb_minotaur: 1, bb_hoplite: 2, bb_archer: 2, bb_zeus: 1, bb_ares: 1, bb_aegis: 1, bb_offering: 1,
    bb_trojan: 1, w_frame: 1, w_wheels: 1, w_ram: 1, bb_greekfire: 1 }),
  fs: deck({ fs_skitter: 3, fs_stalker: 2, fs_ripper: 1, fs_lancer: 1, fs_brood: 1, fs_spore: 2, fs_barrier: 1, fs_node: 1, fs_hijack: 1, fs_abduct: 1,
    fs_blink: 1, fs_mutagen: 1, fs_pod: 1, fs_lance: 1, fs_legs: 1, w_plating: 1 }),
  mc: deck({ mc_rivet: 2, mc_drone: 1, mc_rocket: 1, mc_jugg: 1, mc_gatling: 2, mc_tesla: 1, mc_wall: 1, mc_repair: 1, mc_overclock: 1, mc_emp: 1, mc_foreman: 1,
    mc_chassis: 2, mc_treads: 1, w_wheels: 1, mc_rockets: 1, w_ballista: 1, mc_reactor: 1 }),
};

// Words for the UI
export const MOVE_NAMES = { step: 'Step', march: 'March', fly: 'Fly', leap: 'Leap', none: 'Fixed' };
export const ATTACK_NAMES = { melee: 'Melee', shoot: 'Shoot', lob: 'Lob', sweep: 'Sweep', pierce: 'Pierce', zap: 'Zap', none: '' };
export const TYPE_NAMES = { attack: 'Attack', defense: 'Defense', special: 'Special', workshop: 'Workshop' };
