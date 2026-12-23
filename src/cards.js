// Every card in the game. The engine reads these; the UI shows them.
//
// type:   attack | defense | special | workshop   (the card's colour, and the row it goes in)
// form:   unit | structure | tactic | frame (starts a contraption) | part (bolts onto a frame)
//         | king (starts on the board) | component (a Colossus part: a vehicle that can join the Colossus) | corepart
// rarity: common (3 copies in a deck) | rare (2) | legendary (1). Starter cards are owned from the start; the rest are
//         won after matches.
// move:   { k: 'step'|'march'|'fly'|'leap'|'none', n }      chess-like movement
// attack: { k: 'melee'|'shoot'|'lob'|'sweep'|'pierce'|'zap'|'beam'|'none', n }
// kw:     keywords the engine knows (see KEYWORDS below)

export const FACTIONS = {
  bb: {
    id: 'bb', name: 'Bloodbath', tag: 'Gods and heroes of Greek myth',
    blurb: 'All-out attack. Your King, Kyros, is your best fighter and fires up everyone next to him, but if he falls you lose. Weak walls: win before they build up.',
    win: 'Their King, Kyros the Red, fights on the front line. Bring him down.',
    leader: { name: 'Kyros the Red', power: 'Thunderbolt', text: 'Deal 3 damage to any enemy.', target: 'enemy' },
    colors: ['#b3262e', '#d9a441'],
  },
  fs: {
    id: 'fs', name: 'Farsiders', tag: 'Invaders from the far side',
    blurb: 'No King: a Hivemind of three Synapses. Lose them all and you lose, but each one that falls makes the rest of the swarm angrier. Swarms, teleports and mind control.',
    win: 'No King. Destroy all of their Synapses (they start with three and can grow more).',
    leader: { name: 'The Far Voice', power: 'Hive Call', text: 'Two Skitterlings appear in your Front row, ready to act.', target: 'none' },
    colors: ['#18b5a6', '#8b5cf6'],
  },
  mc: {
    id: 'mc', name: 'Mech', tag: 'War machines',
    blurb: 'One giant instead of an army. Your King is the Colossus Core: bolt on its Legs, Hull, Drill Arm and Cannon Arm and it becomes the Colossus. Turtle behind turrets while you build him.',
    win: 'Their King is the Colossus Core. Kill it before it is assembled.',
    leader: { name: 'Unit Zero', power: 'Rapid Assembly', text: 'Your Workshop cards (Colossus parts too) cost 0 this turn.', target: 'none' },
    colors: ['#e07b1f', '#8fa3b8'],
  },
};

export const KEYWORDS = {
  king: 'King: if it falls, you lose.',
  synapse: 'Synapse: part of the Hivemind. Lose every Synapse and you lose. When one dies, your other units get +1 ATK.',
  core: 'Colossus Core: bolt the Legs, Hull, Drill Arm and Cannon Arm onto it to build the Colossus.',
  colossus: 'Colossus: fully assembled. Its Titan Beam hits any enemy within 4, over anything.',
  rally: 'Rally: your units next to it get +1 ATK.',
  sentry: 'Sentry: fires on its own at the end of each enemy turn, at the closest enemy in range.',
  breaker: 'Breaker: double damage to structures and contraptions.',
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
  lifesteal: 'Lifesteal: heals itself by the damage it deals.',
  petrify: 'Petrify: at the end of your turn, the closest enemy within 3 turns to stone until your next turn.',
  shieldgen: 'Shield Field: your units next to it have +1 Armor.',
  explode: 'Explodes when destroyed, hitting everything next to it.',
  tyrant: 'Synapse-bound: +1 ATK for each of your Synapses.',
  oracle: 'Foresight: you draw 1 more card each turn.',
  mothership: 'Mothership: a Ripper Drone launches into your Front row at the start of your turn.',
  income: 'Income: +1 Command at the start of your turn.',
};

const C = {};
const add = (id, def) => { C[id] = { id, rarity: 'common', ...def }; };

// ---------- Workshop cards anyone can use ----------
add('w_frame', { name: 'Siege Frame', faction: 'w', type: 'workshop', form: 'frame', cost: 1, hp: 4, sockets: ['weapon', 'drive', 'armor'],
  text: 'A contraption to build on. A weapon makes it a tower; add a drive and it rolls.' });
add('w_wheels', { name: 'Wheels', faction: 'w', type: 'workshop', form: 'part', socket: 'drive', cost: 1, give: { move: { k: 'march', n: 1 } },
  text: 'Drive: March 1.' });
add('w_catapult', { name: 'Catapult', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 2, attack: { k: 'lob', n: 3 } },
  text: 'Weapon: ATK 2, Lob 3.' });
add('w_ram', { name: 'Battering Ram', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 1, give: { atk: 3, attack: { k: 'melee' }, kw: { breaker: 1 } },
  text: 'Weapon: ATK 3, Melee. Breaker.' });
add('w_ballista', { name: 'Ballista', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, give: { atk: 3, attack: { k: 'shoot', n: 3 } },
  text: 'Weapon: ATK 3, Shoot 3.' });
add('w_plating', { name: 'Iron Plating', faction: 'w', type: 'workshop', form: 'part', socket: 'armor', cost: 1, give: { hp: 3 },
  text: 'Armor: +3 HP.' });
add('w_balloon', { name: 'Hot Air Balloon', faction: 'w', type: 'workshop', form: 'part', socket: 'drive', cost: 2, rarity: 'rare', give: { move: { k: 'fly', n: 2 } },
  text: 'Drive: Fly 2. Your contraption floats over walls.' });
add('w_bombcart', { name: 'Bomb Cart', faction: 'w', type: 'workshop', form: 'frame', cost: 1, hp: 3, rarity: 'rare', sockets: ['drive'], builtin: { kw: { explode: 3 } },
  text: 'A cart full of gunpowder. Give it a drive and roll it in: when destroyed it explodes, dealing 3 to everything next to it.' });
add('w_trebuchet', { name: 'Trebuchet', faction: 'w', type: 'workshop', form: 'part', socket: 'weapon', cost: 3, rarity: 'rare', give: { atk: 4, attack: { k: 'lob', n: 4 } },
  text: 'Weapon: ATK 4, Lob 4.' });

// ---------- Bloodbath ----------
add('bb_king', { name: 'Kyros the Red', faction: 'bb', type: 'special', form: 'king', art: 'leader_bb', cost: 0, atk: 2, hp: 10, move: { k: 'step', n: 1 }, attack: { k: 'melee' }, kw: { king: 1, rally: 1, bloodlust: 1, armor: 1 },
  text: 'Your King. Armor 1. Rally: your units next to him get +1 ATK. Bloodlust. If he falls, you lose.' });
add('bb_raider', { name: 'Spartan Raider', faction: 'bb', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 3, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { bloodlust: 1 },
  text: 'Bloodlust: +1 ATK each time it destroys an enemy.' });
add('bb_harpy', { name: 'Harpy', faction: 'bb', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 2, move: { k: 'fly', n: 2 }, attack: { k: 'melee' },
  text: 'Flies over anything.' });
add('bb_centaur', { name: 'Outrider', faction: 'bb', type: 'attack', form: 'unit', cost: 3, rarity: 'rare', atk: 3, hp: 3, move: { k: 'leap' }, attack: { k: 'melee' },
  text: 'Leaps like a chess knight, over anything.' });
add('bb_minotaur', { name: 'Minotaur', faction: 'bb', type: 'attack', form: 'unit', cost: 5, rarity: 'rare', atk: 4, hp: 6, move: { k: 'march', n: 1 }, attack: { k: 'sweep' }, kw: { breaker: 1 },
  text: 'Sweep: hits every enemy next to it. Breaker.' });
add('bb_hoplite', { name: 'Hoplite', faction: 'bb', type: 'defense', form: 'unit', cost: 2, atk: 1, hp: 5, move: { k: 'step', n: 1 }, attack: { k: 'melee' }, kw: { phalanx: 1 },
  text: 'Phalanx: Armor 1 while next to another friendly Defense unit.' });
add('bb_archer', { name: 'Bronze Archer', faction: 'bb', type: 'defense', form: 'unit', cost: 2, atk: 2, hp: 3, move: { k: 'none' }, attack: { k: 'shoot', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry.' });
add('bb_zeus', { name: 'Zeus, Stormfather', faction: 'bb', type: 'special', form: 'unit', cost: 6, rarity: 'legendary', atk: 0, hp: 6, move: { k: 'none' }, attack: { k: 'none' }, kw: { zeus: 1 },
  text: 'At the end of your turn, lightning hits the enemy with the most ATK for 2.' });
add('bb_ares', { name: "Ares' Fury", faction: 'bb', type: 'special', form: 'tactic', cost: 2, rarity: 'rare', target: 'none', effect: 'ares',
  text: 'Your Attack units get +2 ATK this turn.' });
add('bb_aegis', { name: "Athena's Aegis", faction: 'bb', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'shield',
  text: 'Give one of your units a Shield: it blocks the next hit.' });
add('bb_offering', { name: 'Blood Offering', faction: 'bb', type: 'special', form: 'tactic', cost: 0, rarity: 'rare', target: 'friend', effect: 'offering',
  text: 'Destroy one of your units (not your King). Gain Command equal to its cost.' });
add('bb_trojan', { name: 'Trojan Horse', faction: 'bb', type: 'workshop', form: 'frame', cost: 3, rarity: 'legendary', hp: 7, sockets: ['weapon', 'armor'],
  builtin: { move: { k: 'march', n: 1 }, kw: { deployPoint: 1 } },
  text: 'Wheels built in (March 1). Deploy Point: your Attack units can be played next to it.' });
add('bb_greekfire', { name: 'Greek Fire Siphon', faction: 'bb', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, rarity: 'rare', give: { atk: 2, attack: { k: 'pierce', n: 2 } },
  text: 'Weapon: ATK 2, Pierce 2 (burns every enemy in a line).' });
// to unlock
add('bb_myrmidon', { name: 'Myrmidon Veteran', faction: 'bb', type: 'attack', form: 'unit', cost: 3, rarity: 'rare', atk: 3, hp: 4, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { bloodlust: 1 },
  text: 'Bloodlust.' });
add('bb_pegasus', { name: 'Pegasus Knight', faction: 'bb', type: 'attack', form: 'unit', cost: 4, rarity: 'rare', atk: 3, hp: 3, move: { k: 'fly', n: 3 }, attack: { k: 'melee' },
  text: 'Flies 3, over anything.' });
add('bb_cyclops', { name: 'Cyclops', faction: 'bb', type: 'attack', form: 'unit', cost: 5, rarity: 'rare', atk: 4, hp: 7, move: { k: 'march', n: 1 }, attack: { k: 'lob', n: 2 }, kw: { breaker: 1 },
  text: 'Hurls boulders 2 tiles, over anything. Breaker.' });
add('bb_medusa', { name: 'Medusa', faction: 'bb', type: 'special', form: 'unit', cost: 5, rarity: 'legendary', atk: 0, hp: 5, move: { k: 'none' }, attack: { k: 'none' }, kw: { petrify: 3 },
  text: 'At the end of your turn, the closest enemy within 3 turns to stone: it can’t move, attack or fire until your next turn.' });
add('bb_sandals', { name: 'Winged Sandals', faction: 'bb', type: 'special', form: 'tactic', cost: 2, target: 'friend', effect: 'sandals',
  text: 'One of your units can move and attack again this turn.' });
add('bb_shieldwall', { name: 'Shield Wall', faction: 'bb', type: 'defense', form: 'structure', cost: 2, atk: 0, hp: 7, move: { k: 'none' }, attack: { k: 'none' }, kw: { armor: 1 },
  text: 'A wall of bronze. Armor 1.' });
add('bb_amazon', { name: 'Amazon Huntress', faction: 'bb', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 2, move: { k: 'march', n: 2 }, attack: { k: 'shoot', n: 2 },
  text: 'A runner with a bow.' });
add('bb_oracle', { name: 'Oracle of Delphi', faction: 'bb', type: 'special', form: 'unit', cost: 3, rarity: 'rare', atk: 0, hp: 3, move: { k: 'none' }, attack: { k: 'none' }, kw: { oracle: 1 },
  text: 'Foresight: you draw 1 more card each turn.' });

// ---------- Farsiders ----------
add('fs_synapse', { name: 'Synapse', faction: 'fs', type: 'defense', form: 'structure', row: 'keep', cost: 3, rarity: 'rare', atk: 0, hp: 8, move: { k: 'none' }, attack: { k: 'none' }, kw: { synapse: 1 },
  text: 'Grow another node of the Hivemind in your Keep row. Lose every Synapse and you lose.' });
add('fs_skitter', { name: 'Skitterling', faction: 'fs', type: 'attack', form: 'unit', cost: 1, atk: 1, hp: 1, move: { k: 'march', n: 3 }, attack: { k: 'melee' }, kw: { swarm: 1 },
  text: 'Swarm: a second Skitterling comes with it.' });
add('fs_stalker', { name: 'Void Stalker', faction: 'fs', type: 'attack', form: 'unit', cost: 3, atk: 3, hp: 3, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { phase: 1 },
  text: 'Phase: moves through other units.' });
add('fs_ripper', { name: 'Ripper Drone', faction: 'fs', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 2, move: { k: 'fly', n: 2 }, attack: { k: 'melee' },
  text: 'Flies over anything.' });
add('fs_lancer', { name: 'Gravity Lancer', faction: 'fs', type: 'attack', form: 'unit', cost: 3, rarity: 'rare', atk: 2, hp: 3, move: { k: 'march', n: 1 }, attack: { k: 'shoot', n: 3 }, kw: { pull: 1 },
  text: 'Pull: drags its target 1 tile closer.' });
add('fs_brood', { name: 'Brood Mother', faction: 'fs', type: 'attack', form: 'unit', cost: 4, rarity: 'rare', atk: 1, hp: 5, move: { k: 'step', n: 1 }, attack: { k: 'melee' }, kw: { brood: 1 },
  text: 'At the start of your turn, hatches a Skitterling next to her.' });
add('fs_spore', { name: 'Spore Turret', faction: 'fs', type: 'defense', form: 'structure', cost: 2, atk: 1, hp: 3, move: { k: 'none' }, attack: { k: 'shoot', n: 2 }, kw: { sentry: 1, poison: 1 },
  text: 'Sentry. Poison: its target takes 1 at the start of its next 2 turns.' });
add('fs_barrier', { name: 'Psi Barrier', faction: 'fs', type: 'defense', form: 'structure', cost: 2, atk: 0, hp: 6, move: { k: 'none' }, attack: { k: 'none' }, kw: { regen: 2 },
  text: 'A wall. Regen 2.' });
add('fs_node', { name: 'Hive Node', faction: 'fs', type: 'defense', form: 'structure', cost: 3, rarity: 'rare', atk: 0, hp: 4, move: { k: 'none' }, attack: { k: 'none' }, kw: { income: 1 },
  text: '+1 Command at the start of your turn.' });
add('fs_hijack', { name: 'Mind Hijack', faction: 'fs', type: 'special', form: 'tactic', cost: 3, rarity: 'rare', target: 'enemy', effect: 'hijack',
  text: 'Take control of an enemy Attack unit (cost 3 or less) until the end of your turn. It can act right away.' });
add('fs_abduct', { name: 'Abduction Beam', faction: 'fs', type: 'special', form: 'tactic', cost: 3, rarity: 'rare', target: 'enemy', effect: 'abduct',
  text: 'Remove an enemy unit or structure that has 3 HP or less (not a King).' });
add('fs_blink', { name: 'Blink', faction: 'fs', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'blink',
  text: 'Teleport one of your units to an empty tile up to 3 away. It can still act.' });
add('fs_mutagen', { name: 'Mutagen', faction: 'fs', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'mutagen',
  text: 'One of your units gets +1 ATK and +2 HP for good.' });
add('fs_pod', { name: 'Brood Pod', faction: 'fs', type: 'workshop', form: 'frame', cost: 2, rarity: 'rare', hp: 4, sockets: ['weapon', 'drive', 'armor'], builtin: { kw: { regen: 1 } },
  text: 'A living contraption. Regen 1.' });
add('fs_lance', { name: 'Plasma Lance', faction: 'fs', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, rarity: 'rare', give: { atk: 2, attack: { k: 'pierce', n: 3 } },
  text: 'Weapon: ATK 2, Pierce 3 (hits every enemy in a line).' });
add('fs_legs', { name: 'Skitter Legs', faction: 'fs', type: 'workshop', form: 'part', socket: 'drive', cost: 1, give: { move: { k: 'step', n: 2 } },
  text: 'Drive: Step 2 (any direction, twice).' });
// to unlock
add('fs_swarm', { name: 'Broodling Swarm', faction: 'fs', type: 'special', form: 'tactic', cost: 3, rarity: 'rare', target: 'none', effect: 'swarm3',
  text: 'Three Skitterlings appear in your Front row.' });
add('fs_ravager', { name: 'Psionic Ravager', faction: 'fs', type: 'attack', form: 'unit', cost: 4, rarity: 'rare', atk: 4, hp: 3, move: { k: 'fly', n: 2 }, attack: { k: 'melee' },
  text: 'Flies over anything.' });
add('fs_stasis', { name: 'Stasis Field', faction: 'fs', type: 'special', form: 'tactic', cost: 2, rarity: 'rare', target: 'area', effect: 'stasis',
  text: "Freeze time on a tile and everything next to it: those enemies can't move, attack or fire until your next turn." });
add('fs_spitter', { name: 'Acid Spitter', faction: 'fs', type: 'attack', form: 'unit', cost: 2, atk: 1, hp: 3, move: { k: 'march', n: 1 }, attack: { k: 'lob', n: 3 }, kw: { poison: 1 },
  text: 'Lobs acid over anything. Poison.' });
add('fs_leech', { name: 'Neural Leech', faction: 'fs', type: 'attack', form: 'unit', cost: 3, atk: 2, hp: 4, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { lifesteal: 1 },
  text: 'Lifesteal: heals itself by the damage it deals.' });
add('fs_mothership', { name: 'Mothership', faction: 'fs', type: 'special', form: 'unit', cost: 7, rarity: 'legendary', atk: 0, hp: 10, move: { k: 'none' }, attack: { k: 'none' }, kw: { mothership: 1 },
  text: 'At the start of your turn, a Ripper Drone launches into your Front row.' });
add('fs_tyrant', { name: 'Hive Tyrant', faction: 'fs', type: 'attack', form: 'unit', cost: 6, rarity: 'legendary', atk: 3, hp: 8, move: { k: 'step', n: 1 }, attack: { k: 'sweep' }, kw: { tyrant: 1 },
  text: 'Sweep. Synapse-bound: +1 ATK for each of your Synapses.' });

// ---------- Mech ----------
add('mc_core', { name: 'Colossus Core', faction: 'mc', type: 'special', form: 'king', art: 'leader_mc', cost: 0, atk: 1, hp: 8, move: { k: 'step', n: 1 }, attack: { k: 'melee' }, kw: { king: 1, core: 1 },
  text: 'Your King: the cockpit of the Colossus. Deploy the Legs, Hull, Drill Arm and Cannon Arm in your Wall row, then dock them onto the Core. If it falls, you lose.' });
// the four Colossus parts: play one straight onto the Core, or as a vehicle in your Wall row that docks later
add('mc_legs', { name: 'Strider Legs', faction: 'mc', type: 'workshop', form: 'component', cost: 3, rarity: 'legendary', atk: 2, hp: 5, move: { k: 'march', n: 1 }, attack: { k: 'melee' },
  dock: { hp: 4, move: { k: 'march', n: 2 } },
  text: 'Colossus part: a walker. Docked onto the Core: +4 HP and the Colossus strides (March 2).' });
add('mc_hull', { name: 'Reactor Hull', faction: 'mc', type: 'workshop', form: 'component', cost: 3, rarity: 'legendary', atk: 0, hp: 8, move: { k: 'none' }, attack: { k: 'none' }, kw: { armor: 1 },
  dock: { hp: 5, armor: 1 },
  text: 'Colossus part: a bunker. Docked onto the Core: +5 HP and Armor 1.' });
add('mc_drill', { name: 'Drill Arm', faction: 'mc', type: 'workshop', form: 'component', cost: 3, rarity: 'legendary', atk: 3, hp: 4, move: { k: 'march', n: 2 }, attack: { k: 'melee' }, kw: { breaker: 1 },
  dock: { atk: 2, attack: { k: 'sweep' }, kw: { breaker: 1 } },
  text: 'Colossus part: a drill tank. Docked onto the Core: +2 ATK, Sweep and Breaker.' });
add('mc_cannon', { name: 'Cannon Arm', faction: 'mc', type: 'workshop', form: 'component', cost: 3, rarity: 'legendary', atk: 2, hp: 4, move: { k: 'march', n: 1 }, attack: { k: 'shoot', n: 3 },
  dock: { atk: 2, ranged: { k: 'shoot', n: 3 } },
  text: 'Colossus part: artillery. Docked onto the Core: +2 ATK and it can also Shoot 3.' });
add('mc_rivet', { name: 'Rivet Trooper', faction: 'mc', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 3, move: { k: 'march', n: 2 }, attack: { k: 'shoot', n: 3 }, kw: { armor: 1 },
  text: 'Armor 1.' });
add('mc_drone', { name: 'Scout Drone', faction: 'mc', type: 'attack', form: 'unit', cost: 1, atk: 1, hp: 2, move: { k: 'fly', n: 3 }, attack: { k: 'melee' }, kw: { swift: 1 },
  text: 'Swift: can act the turn it is played.' });
add('mc_rocket', { name: 'Rocket Trooper', faction: 'mc', type: 'attack', form: 'unit', cost: 3, rarity: 'rare', atk: 2, hp: 3, move: { k: 'march', n: 1 }, attack: { k: 'lob', n: 4 },
  text: 'Lob 4: shells anything up to 4 tiles away.' });
add('mc_gatling', { name: 'Gatling Turret', faction: 'mc', type: 'defense', form: 'structure', cost: 3, atk: 2, hp: 4, move: { k: 'none' }, attack: { k: 'shoot', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry.' });
add('mc_tesla', { name: 'Tesla Pylon', faction: 'mc', type: 'defense', form: 'structure', cost: 3, rarity: 'rare', atk: 2, hp: 4, move: { k: 'none' }, attack: { k: 'zap', n: 2 }, kw: { sentry: 1, chain: 1 },
  text: 'Sentry. Chain: also hits each enemy next to its target for 1.' });
add('mc_wall', { name: 'Blast Wall', faction: 'mc', type: 'defense', form: 'structure', cost: 1, atk: 0, hp: 6, move: { k: 'none' }, attack: { k: 'none' }, kw: { armor: 1 },
  text: 'A wall. Armor 1.' });
add('mc_repair', { name: 'Repair Drone', faction: 'mc', type: 'defense', form: 'unit', cost: 2, atk: 0, hp: 3, move: { k: 'step', n: 1 }, attack: { k: 'none' }, kw: { repair: 2 },
  text: 'At the start of your turn, heals 2 to each of your units next to it.' });
add('mc_overclock', { name: 'Overclock', faction: 'mc', type: 'special', form: 'tactic', cost: 1, target: 'friend', effect: 'overclock',
  text: 'One of your units can move and attack again this turn (even if just played). It takes 1 damage.' });
add('mc_emp', { name: 'EMP Blast', faction: 'mc', type: 'special', form: 'tactic', cost: 2, rarity: 'rare', target: 'lane', effect: 'emp',
  text: "Pick a lane. Enemy units in it can't move, attack or fire until your next turn." });
add('mc_foreman', { name: 'Foreman', faction: 'mc', type: 'special', form: 'unit', cost: 2, rarity: 'rare', atk: 0, hp: 3, move: { k: 'none' }, attack: { k: 'none' }, kw: { foreman: 1 },
  text: 'Your Workshop cards (Colossus parts too) cost 1 less.' });
add('mc_chassis', { name: 'Mk II Chassis', faction: 'mc', type: 'workshop', form: 'frame', cost: 1, hp: 5, sockets: ['weapon', 'drive', 'armor', 'armor'],
  text: 'A steel contraption with two Armor sockets.' });
add('mc_treads', { name: 'Tank Treads', faction: 'mc', type: 'workshop', form: 'part', socket: 'drive', cost: 2, give: { move: { k: 'march', n: 1 }, hp: 2 },
  text: 'Drive: March 1, +2 HP.' });
add('mc_rockets', { name: 'Rocket Pod', faction: 'mc', type: 'workshop', form: 'part', socket: 'weapon', cost: 2, rarity: 'rare', give: { atk: 3, attack: { k: 'lob', n: 3 } },
  text: 'Weapon: ATK 3, Lob 3.' });
add('mc_reactor', { name: 'Reactor Core', faction: 'mc', type: 'workshop', form: 'part', socket: 'armor', cost: 2, rarity: 'rare', give: { atkBonus: 1, moveBonus: 1 },
  text: 'Armor socket: +1 ATK and +1 move.' });
// to unlock
add('mc_jugg', { name: 'Juggernaut', faction: 'mc', type: 'attack', form: 'unit', cost: 5, rarity: 'rare', atk: 4, hp: 8, move: { k: 'march', n: 1 }, attack: { k: 'melee' }, kw: { armor: 2, breaker: 1 },
  text: 'Armor 2. Breaker.' });
add('mc_battery', { name: 'Missile Battery', faction: 'mc', type: 'defense', form: 'structure', cost: 4, rarity: 'rare', atk: 2, hp: 5, move: { k: 'none' }, attack: { k: 'lob', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry. Lobs missiles over walls.' });
add('mc_shieldgen', { name: 'Shield Generator', faction: 'mc', type: 'defense', form: 'structure', cost: 3, rarity: 'rare', atk: 0, hp: 4, move: { k: 'none' }, attack: { k: 'none' }, kw: { shieldgen: 1 },
  text: 'Shield Field: your units next to it have +1 Armor.' });
add('mc_thrusters', { name: 'Jump Thrusters', faction: 'mc', type: 'workshop', form: 'corepart', cost: 3, rarity: 'legendary', dock: { move: { k: 'fly', n: 2 } },
  text: 'Bolt onto the Colossus Core: it flies (Fly 2).' });
add('mc_hardplate', { name: 'Hardened Plating', faction: 'mc', type: 'workshop', form: 'corepart', cost: 2, rarity: 'rare', dock: { hp: 5 },
  text: 'Bolt onto the Colossus Core: +5 HP.' });
add('mc_nanorepair', { name: 'Nano Repair', faction: 'mc', type: 'special', form: 'tactic', cost: 2, target: 'hurt', effect: 'repair5',
  text: 'Heal one of your units by 5.' });
add('mc_battledrone', { name: 'Battle Drone', faction: 'mc', type: 'attack', form: 'unit', cost: 2, atk: 2, hp: 2, move: { k: 'fly', n: 2 }, attack: { k: 'shoot', n: 2 },
  text: 'Flies over anything and shoots.' });
add('mc_siegewalker', { name: 'Siege Walker', faction: 'mc', type: 'attack', form: 'unit', cost: 4, rarity: 'rare', atk: 3, hp: 6, move: { k: 'march', n: 1 }, attack: { k: 'lob', n: 3 },
  text: 'Walking artillery: Lob 3.' });

// ---------- Fortress pieces: built in the fortress editor, already standing when a match starts ----------
// fort = what it costs from the fortress budget. Traps are hidden from the enemy until something steps on them.
add('f_palisade', { name: 'Palisade', faction: 'f', type: 'defense', form: 'fort', fort: 1, cost: 0, atk: 0, hp: 5, move: { k: 'none' }, attack: { k: 'none' },
  text: 'A wall of sharpened logs.' });
add('f_wall', { name: 'Stone Wall', faction: 'f', type: 'defense', form: 'fort', fort: 2, cost: 0, atk: 0, hp: 8, move: { k: 'none' }, attack: { k: 'none' }, kw: { armor: 1 },
  text: 'A thick stone wall. Armor 1.' });
add('f_tower', { name: 'Watchtower', faction: 'f', type: 'defense', form: 'fort', fort: 3, cost: 0, atk: 2, hp: 5, move: { k: 'none' }, attack: { k: 'shoot', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry: shoots the closest enemy in a straight line within 3, at the end of each enemy turn.' });
add('f_gate', { name: 'Gatehouse', faction: 'f', type: 'defense', form: 'fort', fort: 3, cost: 0, atk: 0, hp: 10, move: { k: 'none' }, attack: { k: 'none' }, kw: { armor: 1, gate: 1 },
  text: 'A strong wall with a gate. Your own units walk straight through it; enemies have to break it.' });
add('f_oil', { name: 'Boiling Oil', faction: 'f', type: 'defense', form: 'fort', fort: 2, cost: 0, atk: 0, hp: 4, move: { k: 'none' }, attack: { k: 'none' }, kw: { oil: 2 },
  text: 'At the end of each enemy turn, pours 2 damage on every enemy next to it.' });
add('f_banner', { name: 'War Banner', faction: 'f', type: 'defense', form: 'fort', fort: 3, cost: 0, atk: 0, hp: 3, move: { k: 'none' }, attack: { k: 'none' }, kw: { income: 1 },
  text: '+1 Command at the start of your turn while it stands.' });
add('f_nest', { name: 'Catapult Nest', faction: 'f', type: 'defense', form: 'fort', art: 'w_catapult', fort: 4, cost: 0, atk: 2, hp: 4, move: { k: 'none' }, attack: { k: 'lob', n: 3 }, kw: { sentry: 1 },
  text: 'Sentry: lobs at the closest enemy 2 to 3 tiles away, over walls.' });
add('f_spikes', { name: 'Spike Trap', faction: 'f', type: 'defense', form: 'fort', fort: 1, cost: 0, trap: { dmg: 3 },
  text: 'Hidden. The first enemy to stop here takes 3 damage. Fliers pass over.' });
add('f_snare', { name: 'Snare', faction: 'f', type: 'defense', form: 'fort', fort: 2, cost: 0, trap: { dmg: 1, hold: 1 },
  text: 'Hidden. The first enemy to stop here takes 1 and is stuck for its next turn. Fliers pass over.' });
add('f_moat', { name: 'Moat', faction: 'f', type: 'defense', form: 'fort', fort: 2, cost: 0, terrain: 'moat', art: 'moat',
  text: 'Water. Nothing can walk through or stand in it. Fliers cross over; leapers jump it.' });

export const CARDS = C;
// Kings and fortress pieces aren't deck cards; everything else can be collected and put in decks
for (const d of Object.values(C)) d.collectible = d.form !== 'king' && d.form !== 'fort';

// The fortress you build before matches: your King (or Synapses) and pieces on your three rows.
// Rows count from your side: 0 = Keep row, 1 = Wall row, 2 = Front row. Budget in fortress points.
export const FORT_BUDGET = 10;
export const FORT_PIECES = ['f_palisade', 'f_wall', 'f_tower', 'f_gate', 'f_oil', 'f_banner', 'f_nest', 'f_spikes', 'f_snare', 'f_moat'];
export const DEFAULT_FORTS = {
  bb: { life: [[0, 2]], pieces: [['f_wall', 1, 1], ['f_tower', 1, 2], ['f_wall', 1, 3], ['f_spikes', 2, 0], ['f_spikes', 2, 4], ['f_palisade', 0, 0]] },
  fs: { life: [[0, 0], [0, 2], [0, 4]], pieces: [['f_tower', 1, 2], ['f_snare', 2, 1], ['f_snare', 2, 3], ['f_spikes', 1, 0], ['f_spikes', 1, 4]] },
  mc: { life: [[0, 2]], pieces: [['f_wall', 1, 0], ['f_wall', 1, 4], ['f_nest', 0, 0], ['f_spikes', 2, 1], ['f_spikes', 2, 3]] },
};

// The Colossus is complete when all four of these are bolted onto the Core
export const COLOSSUS = ['mc_legs', 'mc_hull', 'mc_drill', 'mc_cannon'];

// Starter decks (20 cards). These cards are owned from the start; everything else is won after matches.
const deck = (spec) => Object.entries(spec).flatMap(([id, n]) => Array(n).fill(id));
export const DECKS = {
  bb: deck({ bb_raider: 3, bb_harpy: 1, bb_centaur: 2, bb_minotaur: 1, bb_hoplite: 2, bb_archer: 2, bb_zeus: 1, bb_ares: 1, bb_aegis: 1, bb_offering: 1,
    bb_trojan: 1, w_frame: 1, w_wheels: 1, w_ram: 1, bb_greekfire: 1 }),
  fs: deck({ fs_skitter: 3, fs_stalker: 2, fs_ripper: 1, fs_lancer: 1, fs_brood: 1, fs_spore: 2, fs_barrier: 1, fs_node: 1, fs_synapse: 1, fs_hijack: 1,
    fs_abduct: 1, fs_blink: 1, fs_mutagen: 1, fs_pod: 1, fs_lance: 1, fs_legs: 1 }),
  mc: deck({ mc_rivet: 2, mc_drone: 1, mc_rocket: 1, mc_gatling: 2, mc_tesla: 1, mc_wall: 1, mc_repair: 1, mc_overclock: 1, mc_emp: 1, mc_foreman: 1,
    mc_chassis: 1, mc_rockets: 1, w_ballista: 1, mc_reactor: 1, mc_legs: 1, mc_hull: 1, mc_drill: 1, mc_cannon: 1 }),
};
export const DECK_SIZE = 20;
export const RARITY_MAX = { common: 3, rare: 2, legendary: 1 };
export const artOf = (id) => (C[id] && C[id].art) || id;

// Words for the UI
export const MOVE_NAMES = { step: 'Step', march: 'March', fly: 'Fly', leap: 'Leap', none: 'Fixed' };
export const ATTACK_NAMES = { melee: 'Melee', shoot: 'Shoot', lob: 'Lob', sweep: 'Sweep', pierce: 'Pierce', zap: 'Zap', beam: 'Titan Beam', none: '' };
export const TYPE_NAMES = { attack: 'Attack', defense: 'Defense', special: 'Special', workshop: 'Workshop' };
export const RARITY_NAMES = { common: 'Common', rare: 'Rare', legendary: 'Legendary' };
