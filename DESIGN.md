# Siegeworks (working title)

A two-player game you play with friends a turn at a time. It's part chess (pieces on a small grid, each with its own
way of moving), part Gwent (a faction deck, cards that go into set rows, a leader power), part Besiege (you bolt
contraptions together from part cards), and part tower defense (your towers shoot on their own while your friend
is taking their turn).

A turn takes 5 to 30 minutes. You open the game, watch a replay of your friend's last turn, plan your answer, play
it, and send the turn back. Then you forget about it until they've moved, a few hours or a few days later.

Other names to consider: Keepbreakers, Ramshackle, Rook & Ruin.

## Pillars

1. **Every turn is a puzzle you can sit with.** The board is fully visible and everything is fixed numbers, no dice.
   Card draws are the only luck. You can try moves and undo them until you hit End Turn.
2. **Prepare, then strike.** Building a contraption takes a few turns, and your friend can see it coming. Towers
   you place keep defending while you're away.
3. **Three factions that play differently.** Bloodbath hits hard and grows. Farsiders cheat space and swarm.
   Mech builds the best machines and outlasts you.
4. **Short matches.** About 8 to 11 turns each (the bots average 9.5). A match fits in two weeks of casual play, or under an hour if you
   both play at once.

## The board

```
        lane 1   2     3     4     5
row 0   [ enemy KEEP row ]   enemy Special units        their Keep (15 HP) is past this edge
row 1   [ enemy WALL row ]   enemy Defense + workshop
row 2   [ enemy FRONT row ]  enemy Attack units
row 3   [   THE FIELD   ]    no-man's-land, 2 Relics (lanes 2 and 4)
row 4   [ your FRONT row ]   your Attack units
row 5   [ your WALL row  ]   your Defense units, towers and contraptions
row 6   [ your KEEP row  ]   your Special units           your Keep (15 HP) is past this edge
```

5 lanes by 7 rows, 35 tiles: big enough for flanking, small enough for a phone.

**Win:** bring the enemy Keep from 15 to 0 (the second player's Keep starts at 17).

**Breach:** a unit in the enemy's Keep row can Breach instead of attacking: it charges off the board into their
Keep for double its ATK (Breakers triple), then goes back to your discard pile, so you'll draw it again. So defense
means stopping attackers before they get there: a unit two rows from your Keep is a threat, like check in chess.
A Battering Ram contraption (ATK 3, Breaker) that gets through deals 9, more than half a Keep.

**Keep guns:** at the end of your turn, the enemy Keep deals 1 damage to each of your units in its Keep row.

**Relics:** holding a Relic (having a unit on it when your turn starts) gives +1 Command. Fighting over the middle
keeps players from just turtling.

**Siege clock:** from your 10th turn, your Keep crumbles at the start of each turn (1, then 2, then 3...), so a stalled
match still ends.

## A turn

1. **Start:** Command refills (3 on your first turn, +1 each turn up to 7; +1 per Relic you hold). Draw up to 5 cards.
   The leader power charges by 1 (it's ready at 3).
2. **Play and command, in any order:**
   - Play cards by paying their Command cost. Units go in their row: Attack in the Front row, Defense in the Wall
     row, Special in the Keep row. Frames go in the Wall row. Parts bolt onto your contraptions. Tactics do what they say.
   - New units can't act until your next turn (unless they're Swift).
   - Each unit can **move**, then **attack**, once a turn.
   - Use your leader power if it's charged.
   - Undo anything until you end the turn.
3. **End:** keep 1 card for next turn if you like (the reserve); the rest go to your discard pile. Then the enemy's
   defenses react: their **Sentries fire** at your units in range, and their Keep guns fire.
4. The turn goes to your friend, who watches it as a replay.

The second player gets +1 Command on their first two turns, and their Keep starts at 17 HP instead of 15.

## Card types

| Type | Colour | Goes in | What it's for |
|---|---|---|---|
| **Attack** | red | your Front row | moves forward, fights, breaches |
| **Defense** | blue | your Wall row | walls, guards and Sentry towers that fire on their own |
| **Special** | purple | your Keep row (units) or anywhere (tactics) | gods, tricks, spells, one-shot effects |
| **Workshop** | bronze | Wall row (frames) or onto a frame (parts) | contraptions |

You asked for attack, defence and special. I added Workshop as a fourth so the contraption pieces have their own colour.

### How pieces move (the chess part)

| Pattern | Like | Rule |
|---|---|---|
| Step | king | 1 tile in any direction (Step 2 = two king steps) |
| March N | short rook | up to N tiles in a straight line, no diagonals, can't pass through units |
| Leap | knight | the L-jump, over anything |
| Fly N | short queen | up to N tiles in any straight line, over anything |
| Fixed | | doesn't move |

### How pieces attack

| Pattern | Hits |
|---|---|
| Melee | an enemy next to it (8 directions) |
| Shoot N | the first unit in a straight line, up to N tiles |
| Lob N | any enemy 2 to N tiles away, over anything. **Siege**: can hit the Keep from N rows out |
| Sweep | every adjacent enemy at once |
| Pierce N | every enemy in a straight line, up to N tiles |
| Zap N | any enemy within N tiles, over anything |

Damage is just ATK minus the target's Armor (always at least 1). There's no counterattack.

## Contraptions (the Besiege part)

1. Play a **Frame** in your Wall row. It's a 4-HP box with sockets: Weapon, Drive, Armor.
2. Bolt **Parts** onto it over the next turns:
   - **Weapon:** Battering Ram (Melee 3, Breaker), Catapult (Lob 3, Siege), Ballista (Shoot 3), Greek Fire (Pierce 2), Rocket Pod...
   - **Drive:** Wheels (March 1), Tank Treads (March 1, +2 HP), Skitter Legs (Step 2)
   - **Armor:** Iron Plating (+3 HP), Reactor Core (+1 ATK, +1 move)
3. What it becomes depends on what you bolted on:
   - **No drive + a weapon = a tower.** It's a Sentry and fires on its own at the end of your friend's turn.
   - **Drive + weapon = a siege engine.** You drive it and fire it on your turn like any unit.
   - **No weapon = a wall.** Bolt wheels onto your tower later and it rolls forward.

When it's destroyed, the frame and every part go back to your discard pile, so you'll draw them again.

Faction frames: the **Trojan Horse** (Bloodbath, wheels built in, Attack units can deploy next to it wherever it
rolls), the **Brood Pod** (Farsiders, heals itself), and the **Mk II Chassis** (Mech, 5 HP and two Armor sockets).

## The factions

### Bloodbath (gods and heroes of Greek myth)
Crimson and bronze. Hits hard, gets stronger by killing, and calls on the gods. Weak defense: it wants to end it early.
Leader **Kyros the Red**, power **Thunderbolt**: 3 damage to any enemy.

| Card | Type | Cost | ATK/HP | Moves / attacks | Ability |
|---|---|---|---|---|---|
| Spartan Raider ×3 | Attack | 2 | 2/3 | March 2 / Melee | Bloodlust: +1 ATK each time it destroys an enemy |
| Harpy | Attack | 2 | 2/2 | Fly 2 / Melee | |
| Outrider ×2 | Attack | 3 | 3/3 | Leap / Melee | a horseman: moves like a chess knight |
| Minotaur | Attack | 5 | 4/6 | March 1 / Sweep | Breaker |
| Hoplite ×2 | Defense | 2 | 1/5 | Step / Melee | Phalanx: Armor 1 while next to another Defense unit |
| Bronze Archer ×2 | Defense | 2 | 2/3 | Fixed / Shoot 3 | Sentry |
| Zeus, Stormfather | Special | 6 | 0/6 | Fixed | End of your turn: lightning hits the enemy with the most ATK for 2 |
| Ares' Fury | Special | 2 | | tactic | Your Attack units get +2 ATK this turn |
| Athena's Aegis | Special | 1 | | tactic | A unit gets a Shield (blocks the next hit) |
| Blood Offering | Special | 0 | | tactic | Destroy one of your units; gain its cost in Command |
| Trojan Horse | Workshop | 3 | 7 HP | March 1 built in | Weapon + Armor sockets. Deploy Point |
| Greek Fire Siphon | Workshop | 2 | weapon | Pierce 2, ATK 2 | |
| + Siege Frame, Wheels, Battering Ram | Workshop | | | | |

### Farsiders (aliens from the far side)
Teal and violet. Weak one-on-one, but there are always more of them, and they ignore the rules of space:
teleporting, phasing through walls, and taking over your units. Leader **The Far Voice**, power **Hive Call**: two
Skitterlings appear in your Front row, ready to act.

| Card | Type | Cost | ATK/HP | Moves / attacks | Ability |
|---|---|---|---|---|---|
| Skitterling ×3 | Attack | 2 | 1/1 | March 3 / Melee | Swarm: brings a second Skitterling with it |
| Void Stalker ×2 | Attack | 3 | 3/3 | March 2 / Melee | Phase: moves through units |
| Ripper Drone | Attack | 2 | 2/2 | Fly 2 / Melee | |
| Gravity Lancer | Attack | 3 | 2/3 | March 1 / Shoot 3 | Pull: drags its target a tile closer |
| Brood Mother | Attack | 4 | 1/5 | Step / Melee | Start of your turn: hatches a Skitterling next to her |
| Spore Turret ×2 | Defense | 2 | 1/3 | Fixed / Shoot 2 | Sentry. Poison: the target takes 1 at the start of its next 2 turns |
| Psi Barrier | Defense | 2 | 0/6 | Fixed | Regen 2 |
| Hive Node | Defense | 3 | 0/4 | Fixed | +1 Command each turn |
| Mind Hijack | Special | 3 | | tactic | Control an enemy Attack unit (cost 3 or less) until the end of your turn |
| Abduction Beam | Special | 3 | | tactic | Remove an enemy unit with 3 HP or less |
| Blink | Special | 1 | | tactic | Teleport one of your units up to 3 tiles |
| Mutagen | Special | 1 | | tactic | A unit gets +1 ATK and +2 HP for good |
| Brood Pod | Workshop | 2 | 4 HP | frame | Regen 1 |
| Plasma Lance | Workshop | 2 | weapon | Pierce 3, ATK 2 | |
| Skitter Legs | Workshop | 1 | drive | Step 2 | |
| + Iron Plating | Workshop | | | | |

### Mech (war machines)
Steel and hazard orange. Slow, armored and ranged, with the cheapest and strongest contraptions. Wins the long game.
Leader **Unit Zero**, power **Rapid Assembly**: Workshop cards cost 0 this turn.

| Card | Type | Cost | ATK/HP | Moves / attacks | Ability |
|---|---|---|---|---|---|
| Rivet Trooper ×2 | Attack | 2 | 2/3 | March 2 / Shoot 3 | Armor 1 |
| Scout Drone | Attack | 1 | 1/2 | Fly 3 / Melee | Swift |
| Rocket Trooper | Attack | 3 | 2/3 | March 1 / Lob 4 | Siege: shells the Keep from the middle of the field |
| Juggernaut | Attack | 5 | 4/8 | March 1 / Melee | Armor 2, Breaker |
| Gatling Turret ×2 | Defense | 3 | 2/4 | Fixed / Shoot 3 | Sentry |
| Tesla Pylon | Defense | 3 | 2/4 | Fixed / Zap 2 | Sentry. Chain: 1 damage to enemies next to its target |
| Blast Wall | Defense | 1 | 0/6 | Fixed | Armor 1 |
| Repair Drone | Defense | 2 | 0/3 | Step | Start of your turn: heals 2 to each unit next to it |
| Overclock | Special | 1 | | tactic | A unit can act again this turn, taking 1 damage |
| EMP Blast | Special | 2 | | tactic | Enemy units in one lane can't move, attack or fire until your next turn |
| Foreman | Special | 2 | 0/3 | Fixed | Your Workshop cards cost 1 less |
| Mk II Chassis ×2 | Workshop | 1 | 5 HP | frame | Weapon, Drive and two Armor sockets |
| Tank Treads | Workshop | 2 | drive | March 1, +2 HP | |
| Rocket Pod | Workshop | 2 | weapon | Lob 3, ATK 3, Siege | |
| Reactor Core | Workshop | 2 | armor | +1 ATK, +1 move | |
| + Wheels, Ballista | Workshop | | | | |

**Shared Workshop cards:** Siege Frame (1, 4 HP), Wheels (1, March 1), Catapult (2, Lob 3 ATK 2 Siege),
Battering Ram (1, Melee ATK 3 Breaker), Ballista (2, Shoot 3 ATK 3), Iron Plating (1, +3 HP).

Each demo deck is a fixed 20 cards. When the deck runs out, the discard pile is shuffled back in.

## Playing with friends (async)

**In the demo: turn links, no server.** When you end your turn, the game gives you a link with the whole match
packed into it. Text or Discord it to your friend. They open it, watch your turn play back, take theirs, and send a
new link back. Your matches are saved in the browser, so the home screen lists them with whose turn it is.

- The first link you send is the invite: your friend picks their faction when they open it.
- The match is rebuilt from the list of moves, so both sides always see the same board.
- No accounts and nothing to host except the page itself (ghostdevdust.com).
- Limits: a friend could technically read your draw order out of the link. That's fine among friends. The server
  version fixes it.

**Later: a small match server** (a Cloudflare Worker with a Durable Object per match, like the other game servers
you've made). Then a match has one link, nothing is passed back and forth, and you'd get a "your turn" ping
(Discord webhook or email). The server would hold the shuffle seed so nobody can peek. It needs a deploy, so it's
your call.

Also in the demo: **vs Bot** (solo practice against a simple AI) and **hot-seat** (pass the device).

## What's in the demo

- The full ruleset above, with all 3 factions and their 20-card decks, contraptions and leader powers.
- A browser game that works on phones and desktops, with painted card art from local Stable Diffusion.
- Modes: vs Bot, hot-seat, and friends by link.
- A replay of the other player's turn, undo within your turn, and a preview of which of your units the enemy
  Sentries will hit when you end the turn.
- A rules engine that can be tested in Node (the same code later runs on the match server), plus a bot-vs-bot
  simulator for balancing.

## Tuning so far (bot against bot)

The bot plays every faction pairing thousands of times (`node tools/sim.mjs 40`). What that changed:

- **Breaching.** At first a unit had to survive a whole enemy turn in the Keep row before it could breach. Almost
  nothing got through, and every game ran to the siege clock (14 rounds). Now a unit can breach the moment it
  arrives, for double its ATK, and the Keep has 15 HP: games average 9.5 rounds.
- **Going first** won 65% of games. The second player now gets +1 Command on their first two turns and 2 extra
  Keep HP: 47% / 53%.
- **Factions.** Skitterlings at 1 Command (two bodies for 1) made Farsiders too strong, and Mech's slow troopers
  never arrived. After Skitterling 1 → 2, Rivet Trooper March 1 → 2 and Shoot 3, Rocket Trooper Lob 4, Juggernaut
  6 → 5 and Void Stalker 3/2 → 3/3, each faction wins 48–51% of its games.
- The bot is a stand-in for people. It undervalues tricks (it never uses Blood Offering), so real games will play
  differently. The numbers are a starting point for playtesting.

## Roadmap after the demo

1. **Playtest** with a friend or two and tune the numbers (the simulator helps).
2. **Deck building:** a bigger pool per faction (around 30 cards), build a 20-card deck, pick one of 2 leaders
   per faction. These are the different builds within a faction, like Gwent's.
3. **Match server** for one-link matches and turn notifications.
4. **More Besiege:** a bigger workshop grid where part placement matters (front ram, side armor, top weapon),
   contraptions that carry units, and parts that break off when hit.
5. **Board variety:** maps with rivers, hills (+1 range) and walls already in place.
6. **Juice:** better animations, sound, unit voice lines, a short tutorial match.

## Open questions for you

- Is a Keep with HP the right win condition, or do you want something more like chess (kill the enemy leader)
  or Gwent (win 2 of 3 rounds)?
- Should contraptions be the core of every faction, or mainly Mech's thing?
- Fixed decks for now, or is deck building what makes it fun for you?
- Match length: does about 10 turns each sound right for how often your group plays?
