# Siegeworks (working title)

A turn-by-turn siege card battler to play with friends: part chess, part Gwent, part Besiege, part tower defense.
Gods (Bloodbath), aliens (Farsiders) and war machines (Mech). The plan and the rules are in [DESIGN.md](DESIGN.md).

## Play it

Double-click `Play.cmd` (or run `node tools/serve.mjs`) and open http://localhost:5178.

- **Play a friend:** take your turn, copy the link, send it. They open it, pick a faction, take their turn and
  send a link back. The whole match is in the link (the part after `#`), so there's no server. Friends can only open it
  once the game is hosted somewhere public (for example ghostdevdust.com).
- **Play the bot:** practice against the computer.
- **Pass and play:** two people on one screen.

## Code

Plain ES modules, no build step, no dependencies.

```
index.html, style.css
src/cards.js     every card, the three factions and their 20-card decks
src/engine.js    the rules: pure and deterministic (seed + actions = the same game every time). Runs in Node too.
src/bot.js       the computer player (tries every move, scores the board after the enemy's Sentries fire)
src/link.js      packs a match into a link and back; matches saved in this browser
src/main.js      the screens, the board, input, animations, the three modes
src/ui.js        card faces and unit descriptions
src/sfx.js       synthesized sounds
art/cards/       card art (local Stable Diffusion, DreamShaper 8); art/raw/ has the full-size renders
```

## Tools

```
npm test                      engine rules, determinism, and a match through a link
node tools/sim.mjs 40         bot against bot, every faction pairing: game length, seat and faction win rates
node tools/pace.mjs 3         where Keep damage comes from, and which cards each faction plays
node tools/watch.mjs bb mc 7  one bot game, the board printed every turn
node tools/shots.mjs out      screenshots on desktop and phone (needs the server running, and puppeteer-core:
                              set PUPPETEER_DIR to a folder that has it, e.g. the cutout project's node_modules)
node tools/soak.mjs           plays through the real UI: a whole bot game, then a friend match by link between two browsers
python tools/sd_cards.py      card art from ComfyUI (only cards without art; or name cards, --seed N, --sheet)
```

The rules numbers worth tuning are in `RULES` at the top of `src/engine.js` (Keep HP, breach damage, the siege
clock, the second player's head start). `tools/sim.mjs` takes overrides like `R_keepHp=18`.
