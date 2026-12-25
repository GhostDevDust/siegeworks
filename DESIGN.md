# Siegeworks (working title)

A two-player game you play with friends a turn at a time. It's part chess (pieces on a small grid, each with its own
way of moving, and a King to protect), part Gwent (factions that play very differently, cards that go into set rows,
a leader power, deck building), part Besiege (you bolt contraptions and a giant robot together from part cards), and
part tower defense (your towers shoot on their own while your friend is taking their turn).

A turn takes 5 to 30 minutes. You open the game, watch a replay of your friend's last turn, plan your answer, play
it, and send the turn back. Then you forget about it until they've moved, a few hours or a few days later.

Other names to consider: Keepbreakers, Ramshackle, Rook & Ruin.

## Pillars

1. **Every turn is a puzzle you can sit with.** The board is fully visible and everything is fixed numbers, no dice.
   Card draws are the only luck. You can try moves and undo them until you hit End Turn.
2. **Prepare, then strike.** Building a contraption or the Colossus takes a few turns, and your friend can see it
   coming. Towers you place keep defending while you're away.
3. **Three factions that play differently, with different ways to lose.** Bloodbath's King leads from the front.
   Farsiders have no King, only a Hivemind. Mech's King grows into a giant robot.
4. **Your deck grows as you play.** Every match wins you cards: 3 for a win, 1 for a loss.
5. **Your own fortress.** You build your stronghold (walls, towers, traps, a moat) before you play, and it's standing
   on your side of the map at the start of every match, like a Besiege build.
6. **Play your whole hand.** 12 Command a turn: most turns all five cards go down, so a turn is as deep as you want
   to make it, 2 to 30 minutes.
7. **A known length.** A match is 10 rounds at most: under an hour if you both play at once, a couple of weeks of
   casual turns otherwise.

## Winning: kill the King

Each side wins differently (Dustin, Dec 23: "on average killing the king, but maybe different things have different
win conditions, like aliens share hivemind and don't have a king"):

| Faction | What you protect | The twist |
|---|---|---|
| **Bloodbath** | **Kyros the Red**, King (10 HP, ATK 2, Armor 1) | A fighting King. Units next to him get +1 ATK (Rally), and he grows with every kill. He wants to be on the front line, which is exactly where he can die. |
| **Farsiders** | **The Hivemind**: three Synapses (8 HP each) | No King to snipe. You have to destroy every Synapse, and each one that falls gives the whole swarm +1 ATK. They can grow new Synapses from cards. |
| **Mech** | **The Colossus Core**, King (8 HP to start) | Their King grows into the Colossus as its four parts dock. Weak early, terrifying late. |

**Ten rounds:** a match lasts at most 10 rounds. If no King has fallen by then, the side whose King (or Hivemind)
has more of its health left, as a share of what it started with, wins. It shows as a % on each King's bar. This
replaced a "siege clock" that slowly damaged Kings: the clock always hit the first player first, and with
fortresses it decided most games.

## The Colossus (Mech's Exodia)

One powerful mech instead of many little attacks (Dustin: "power rangers zord / voltron style... the exodia type
character"). An original design: no lions, no rangers.

1. The Core starts on the board as Mech's King: a cockpit with 8 HP and a weak punch.
2. Four part cards, one copy each: **Strider Legs**, **Reactor Hull**, **Drill Arm**, **Cannon Arm**. Each arrives as
   a vehicle in your Wall row and fights on its own (a walker, a bunker, a drill tank, artillery).
3. A part next to the Core can **dock** on a later turn: it flies in and bolts on.
   - Legs: +4 HP, the Colossus strides (March 2)
   - Hull: +5 HP, Armor 1
   - Drill Arm: +2 ATK, Sweep (hits everything next to it), Breaker
   - Cannon Arm: +2 ATK, and it can also Shoot 3
4. **All four docked: the Colossus.** It gets its own art, +1 ATK and +2 HP, and a **Titan Beam** that hits any enemy
   within 4, over anything. Fully built it's about 6 ATK, 19 HP (20 going second), Armor 1.

The counterplay is the point: you see the parts arrive and have a turn to shoot them down before they dock, or you
rush the Core before it grows. Unlockable upgrades: Jump Thrusters (the Colossus flies) and Hardened Plating (+5 HP).

## Your fortress (built before you play)

Dustin, Dec 23: "similar to Besiege... a person can build their keep, set traps, strongholds, defenses by default
before they challenge / are challenged. This will reflect on the board."

- **Your fortress** on the main menu: your three rows, painted in your faction's ground. You get **10 points**:

| Piece | Points | What it does |
|---|---|---|
| Palisade | 1 | a wooden wall, 5 HP |
| Stone Wall | 2 | 8 HP, Armor 1 |
| Watchtower | 3 | a Sentry: shoots the closest enemy in a line within 3 at the end of each enemy turn |
| Gatehouse | 3 | 10 HP, Armor 1; your own units walk straight through it |
| Boiling Oil | 2 | at the end of each enemy turn, 2 damage to every enemy next to it |
| War Banner | 3 | +1 Command a turn while it stands |
| Catapult Nest | 4 | a Sentry that lobs over walls |
| Spike Trap | 1 | **hidden**: the first enemy to stop on it takes 3 |
| Snare | 2 | **hidden**: the first enemy to stop on it takes 1 and is stuck for its next turn |
| Moat | 2 | water: nothing walks through or stands in it; fliers cross, leapers jump it |

- You also choose where your King stands (Keep row), or where your three Synapses go (Keep or Wall row).
- Room to play: at least 3 open tiles in your Front row, 2 in your Wall row, 1 in your Keep row.
- Traps are hidden from your opponent, and from the bot, which plans on a view of the board without your traps.
  Fliers pass over traps. (A friend could dig a trap out of a match link with developer tools; fine among friends.)
- The bot uses a default fortress for its faction. In friend matches each side's fortress travels in the link.

## The board

```
        lane 1   2     3     4     5
row 0   [ enemy KEEP row ]   their King or Synapses, Special units
row 1   [ enemy WALL row ]   their Defense, workshop, Colossus parts
row 2   [ enemy FRONT row ]  their Attack units
row 3   [   THE FIELD   ]    no-man's-land, 2 Relics (lanes 2 and 4)
row 4   [ your FRONT row ]   your Attack units
row 5   [ your WALL row  ]   your Defense units, towers and contraptions
row 6   [ your KEEP row  ]   your King or Synapses, Special units
```

5 lanes by 7 rows, 35 tiles: big enough for flanking, small enough for a phone. **Relics:** holding one (a unit on it
when your turn starts) gives +1 Command.

**How it looks (rebuilt Dec 23 after Dustin's "picture it as a kind of tower defense where when the cards are played
they turn into little assets on the board"):** a small 3D tabletop seen from above at an angle (three.js).
- Each side's **base** stands at its end of the map: a Greek temple with columns and braziers (Bloodbath), purple hive
  mounds with glowing spires (Farsiders), a steel factory with smokestacks (Mech). You see the enemy's base across
  the field and the front of your own.
- Every card on the board is a little low-poly **piece** on a coloured base (blue yours, red theirs, bright blue when
  it can still act). Spartans with crested helmets and spears, a Minotaur with an axe, bug-like Skitterlings, pink
  Synapse brains, robots, gatling turrets, Tesla coils, and contraptions that show their parts: a catapult on a cart,
  a ram, a Trojan Horse on wheels. The Colossus Core visibly grows legs, a hull, a drill arm and a cannon arm, and
  becomes a bigger, gold-ringed Colossus.
- Your fortress stands on your rows as stone walls, watchtowers with archers, a gatehouse, a cauldron of oil, banners
  and moats of water. Your hidden traps show as spike pits and snares only on your screen.
- Units walk, lunge, shoot arcs and bolts, flash when hit and fall over when destroyed. A small tag under each piece
  shows ATK | HP (and armor), plus status icons.
- Polish pass (Dec 23, "go back through and polish up the game"): played cards drop onto the table with a puff of
  dust; living pieces breathe; hits throw sparks, shots leave trails, big hits (4+ damage, explosions, Zeus, the
  Colossus assembling) shake the camera; destroyed pieces topple, break into chips and sink. The main menu has a live
  match turning slowly behind it.

**Helping a new player:** one-time tips in the first match (play your cards, new pieces wait a turn, tap a piece for
blue dots and red tiles, the dashed Sentry lines, the last rounds), each shown once per device; "No more tips" or the
menu turns them off. Rounds 9 and 10 turn the round pill red, and the final round gets its own banner. On a computer,
hovering a piece shows its card and its reach; keys: 1-9 cards, Esc cancel, Z undo, L leader, Space end turn. The
menu has Animations: normal / fast. The fortress editor marks every tile where the picked piece can legally go.
On landscape screens (laptops, tablets on their side) the King bars float over the board's edges and the controls
stand beside the hand, so the board gets the height: about 290 px tall before, 450 now, in a 1366x657 window. Your
hand stays on screen (just inactive) while your own moves animate.

## A turn

1. **Start:** you get **12 Command** (+1 per Relic or War Banner you hold). Draw up to 5 cards. A hand of 5 costs
   about 11 on average, so most turns you can play all of it. The leader power charges by 1 (it's ready at 3).
2. **Play and command, in any order:**
   - Play cards by paying their Command cost. Units go in their row: Attack in the Front row, Defense in the Wall
     row, Special in the Keep row. Frames and Colossus parts go in the Wall row. Parts bolt onto contraptions.
   - New units can't act until your next turn (unless they're Swift).
   - Each unit can **move**, then **attack**, once a turn. Colossus parts can dock instead.
   - Use your leader power if it's charged. Undo anything until you end the turn.
3. **End:** keep 1 card for next turn if you like; the rest go to your discard pile. Then the enemy's
   **Sentries fire** at your units in range.
4. The turn goes to your friend, who watches it as a replay.

Going second: you draw 6 cards instead of 5 and get +2 Command on your first four turns, and your King (or each
Synapse) has +1 HP. (With 12 Command, extra Command alone barely matters; the extra card is what evens it out.)

## Card types

| Type | Colour | Goes in | What it's for |
|---|---|---|---|
| **Attack** | red | your Front row | moves forward, fights |
| **Defense** | blue | your Wall row | walls, guards and Sentry towers that fire on their own |
| **Special** | purple | your Keep row (units) or anywhere (tactics) | gods, tricks, spells, one-shot effects |
| **Workshop** | bronze | Wall row (frames, Colossus parts) or onto a frame | contraptions and the Colossus |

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
| Lob N | any enemy 2 to N tiles away, over anything |
| Sweep | every adjacent enemy at once |
| Pierce N | every enemy in a straight line, up to N tiles |
| Zap N | any enemy within N tiles, over anything |
| Titan Beam | the finished Colossus: any enemy within 4 |

Damage is ATK minus the target's Armor (always at least 1). There's no counterattack.

## Contraptions (the Besiege part, every faction)

Play a **Frame** in your Wall row, then bolt **Parts** onto it over the next turns. A weapon with no drive is a
Sentry tower; add a drive and it's a siege engine you control; no weapon means a wall. When it's destroyed the frame
and every part go back to your discard pile. Faction frames: the Trojan Horse (Bloodbath: wheels built in, deploy
your Attack units next to it), the Brood Pod (Farsiders: heals itself), the Mk II Chassis (Mech: two Armor sockets).
Shared unlockables include the Hot Air Balloon (Fly 2), the Trebuchet (Lob 4) and the Bomb Cart, which explodes
when destroyed.

## Deck building and rewards

- Each faction has a 20-card starter deck. You own those cards from the start.
- **Every match against the bot or a friend wins you cards from the faction you played: 3 for a win, 1 for a loss**
  (Dustin's numbers). New cards come up more often than copies; rares and legendaries less often.
- **Your decks:** build a 20-card deck per faction from your collection: your faction's cards plus the shared
  Workshop cards. Up to 3 copies of a Common, 2 of a Rare, 1 of a Legendary.
- Your deck travels in the match link, so your friend's game plays it exactly.
- 78 different cards to collect: 49 are in the starter decks, and 29 are won by playing (8 Bloodbath, 7 Farsiders,
  9 Mech, 5 Workshop).

### What each faction is good and bad at

| | Strengths | Weaknesses |
|---|---|---|
| **Bloodbath** | hardest hitters, fast jumpers and fliers, Kyros rallies them, gods (Zeus, Medusa) | weak walls; the King has to be near the fight to help |
| **Farsiders** | no single target, swarms, teleporting, mind control, poison | units die to anything; Synapses can't move |
| **Mech** | the Colossus, the best turrets and walls, armor | slow, few attackers, the Core is fragile early |

## Cards

The full list with stats is in `src/cards.js`; the game shows every card in **Your decks**. Highlights:

- **Bloodbath:** Spartan Raider, Harpy, Outrider (moves like a chess knight), Minotaur, Hoplite, Bronze Archer, Zeus,
  Ares' Fury, Athena's Aegis, Blood Offering, Trojan Horse, Greek Fire. To unlock: Myrmidon Veteran, Pegasus Knight,
  Cyclops, Medusa (turns the closest enemy to stone each turn), Winged Sandals, Shield Wall, Amazon Huntress, Oracle.
- **Farsiders:** Skitterling (comes in pairs), Void Stalker, Ripper Drone, Gravity Lancer, Brood Mother, Spore Turret,
  Psi Barrier, Hive Node, Synapse, Mind Hijack, Abduction Beam, Blink, Mutagen, Brood Pod. To unlock: Broodling Swarm,
  Psionic Ravager, Stasis Field, Acid Spitter, Neural Leech, Mothership, Hive Tyrant.
- **Mech:** the four Colossus parts, Rivet Trooper, Scout Drone, Rocket Trooper, Gatling Turret, Tesla Pylon, Blast
  Wall, Repair Drone, Overclock, EMP Blast, Foreman, Mk II Chassis. To unlock: Juggernaut, Missile Battery, Shield
  Generator, Jump Thrusters, Hardened Plating, Nano Repair, Battle Drone, Siege Walker, Tank Treads.

## Playing

- **Play the bot:** Easy, **Medium (the default)** or Hard.
  - Easy makes mistakes and sometimes ends its turn early.
  - Medium plays sensibly and keeps attackers away from its King.
  - Hard works out exactly what can reach its King next turn, hunts yours, and plays a veteran deck with unlockable
    cards.
- **Pass and play:** two people, one screen.
- **Play a friend:** turn links, no server. When you end your turn, the game gives you a link with the whole match
  packed in. Text it to your friend; they open it, watch your turn, play theirs and send one back. Matches are listed
  on the main menu with whose turn it is.
- **Later: a match server** (a Cloudflare Worker with a Durable Object per match) for one link per match and "your
  turn" pings. It also hides the shuffle seed so nobody can peek at draws. It needs a deploy, so it's Dustin's call.

## Tuning so far (bot against bot)

- **Round 3 (Dec 23, fortresses and 12 Command):** "I could only play one card on my turn." Command went from
  3-rising-to-7 to a flat 12, and fortresses went in. Both made defense much stronger, and half the games ran to the
  siege clock. More aggressive bots didn't fix it, and neither did weaker walls. So the siege clock became the
  10-round limit decided on health share. Synapses lost their Regen (it let the Hivemind win long games), Kyros
  went to 10 HP with Armor 1, the Core to 8, Synapses to 8, and the second player's bonus to +2.
  - **Where it landed (180 bot games):** first and second player 51% / 49%. Mech wins 56%, Bloodbath 50%,
    Farsiders 44%. Most matches go the full 10 rounds and are decided on health share; a King is killed in about 1
    game in 7. Bot games vary a lot from run to run, so treat the balance as rough until people have played it.

The bots play every faction pairing hundreds of times (`node tools/sim.mjs 16`).

- **First version (Keep with HP, breaching):** every game ran to the turn limit until breaching was allowed the moment
  a unit arrived. Replaced on Dec 23 by the King rules above.
- **Kings:** Kyros started at 12 HP and Bloodbath won 15 of 16 against Farsiders. Then Mech, once its bot learned to
  stage parts next to the Core, completed the Colossus in 39 of 40 games and won everything. Fixes:
  - Colossus parts must arrive as vehicles and dock on a later turn, so there's a window to stop them.
  - The Titan Beam reaches 4 tiles instead of the whole board.
  - The Core starts at 10 HP, Skitterlings cost 1, and Synapses have 10 HP.
- **Where it landed (288 games):** Bloodbath wins 52%, Farsiders 53%, Mech 45%. First and second player win 47% and
  53%. The Colossus gets finished in about 60% of Mech games. Games average about 11 rounds.
- **Bot levels:** Medium beats Easy 86% of the time, Hard beats Medium about 58%.
- **Still to watch:** the bots rarely kill a King. They grind fortresses down and win on health share. People
  should go for the King more. If matches still feel like a grind, the fortress budget (10) and wall HP are the
  first numbers to cut.

## The last rounds (Dec 24)

Most matches ended at the round cap on health share (83% of 144 bot games; only 17% by killing a King). To make the
cap a climax rather than a tally: from round 8, **siege fever** (every unit +1 ATK); from round 9, **the walls
crumble** (each structure that isn't a King loses 2 HP at the start of its owner's turn). Numbers in `RULES`
(`fever`, `feverAtk`, `crumble`, `crumbleDmg`). In 144 games: Kings killed 17% -> 22%, seats 45/55 -> 51/49, faction
pairings unchanged. Stronger settings (fever from 6-7, +2, crumble 3) didn't kill Kings much more and tilted games to
the second player. The bots still prefer grinding walls; people going for the King is what makes the difference.
Faction pairings worth a look: Farsiders beat Bloodbath about 3:1 and Mech beats Farsiders about 3:1 (medium bots).

## Roadmap

1. **Playtest** against the bot and with a friend or two; tune numbers with the simulator.
2. **Match server** for one-link matches and turn notifications. *Built and live (Dec 24):* `worker/`
   (a Cloudflare Worker with a Durable Object per match). Short `?m=` links, every turn checked with the engine, a
   secret token per seat (others can watch, not play), no double turns, pings by Web Push. Still to do: hide the
   seed, decks and traps (the clients replay the whole record, so they can be read).
3. **More Besiege:** a bigger workshop grid where part placement matters, parts that break off when hit, a Colossus
   that sheds parts as it takes damage.
4. **Leaders to choose:** two leaders per faction with different powers (Gwent-style), unlocked like cards.
5. **Board variety:** maps with rivers, hills (+1 range) and walls already in place.
6. **Juice:** better animations, sound, voice lines. *Done (Dec 24):* a training match (guided, against an easy bot
   with no fortress), music from music-lab, a settings screen.

## Open questions

- Is 3 cards for a win and 1 for a loss the right pace? There are 29 cards to win, and extra copies count too, so
  seeing everything takes roughly 15–20 matches per faction.
- Should a fully built Colossus be an instant win (true Exodia) or just very strong, as now?
- Do you want leaders to pick between, or is one per faction enough?
