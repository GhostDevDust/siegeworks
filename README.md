# Siegeworks (working title)

A turn-by-turn siege card battler to play with friends: part chess, part Gwent, part Besiege, part tower defense.
Gods (Bloodbath), aliens (Farsiders) and war machines (Mech). Kill the enemy King (Farsiders have a Hivemind instead;
Mech's King grows into the Colossus). Every match wins you cards for your decks. The plan and rules are in
[DESIGN.md](DESIGN.md).

## Play it

Double-click `Play.cmd` (or run `node tools/serve.mjs`) and open http://localhost:5178.

- **Play a friend:** take your turn, copy the link, send it. They open it, pick a faction, take their turn and
  send a link back. The whole match is in the link (the part after `#`), so there's no server. Friends can only open it
  once the game is hosted somewhere public (for example ghostdevdust.com). With the match server switched on (below),
  the link is short (`?m=<id>`), stays the same all match, and each turn goes to the server instead.
  - When a friend's turn arrives it plays back, then a **recap** says what they played, what died on both sides, how
    both Kings stand, and the line they sent with it (typed, or a quick one: "Your move!", "Well played."…).
  - A turn you're halfway through is kept if the tab closes. **Concede** is in the menu (☰) on your turn.
- **Training match:** a guided first match against an easy bot with no fortress; each step waits until you've done it.
- **Play the bot:** Easy, Medium (default) or Hard. A bot or pass-and-play match can be **continued** after the tab
  closes (Continue on the main menu).
- **Your fortress:** build the walls, towers, traps and moat you start every match with (10 points).
- **Your decks:** build 20-card decks from the cards you've won (3 per win, 1 per loss). Saved in this browser.
- **Pass and play:** two people on one screen.

On a computer: hover a piece to read it; 1-9 pick a card, Esc cancels, Z undoes, L uses the leader power, Space ends
the turn. **Settings** (main menu, or ☰ in a match): music and sound volume, mute, fast animations, calm mode (no
screen shake or idle motion), Sentry warnings, tips. The music is two loops from music-lab (`audio/music/`):
*Raise the Walls* on the menus, *The Siege Clock* in a match.

## The match server (worker/)

A Cloudflare Worker with one Durable Object per match. It keeps friend matches so the link is short, checks every
turn with the real engine (`src/engine.js`) before taking it, gives each seat a secret token (anyone with the link can
watch; only the seats can play; two devices can't play the same turn), and pings the other player when it's their
turn (Web Push with no payload; the service worker is `sw.js`, the install info `manifest.webmanifest`).

- **Run it here:** `cd worker && npx wrangler dev` (port 8787; push keys for local use are in `worker/.dev.vars`,
  which stays out of git). Open the game with `?api=http://localhost:8787` once; `?api=off` switches back.
- **Live** (Dec 24) at https://siegeworks-matches.ghostdevdust.workers.dev (`DEFAULT_API` in `src/net.js`). Update it
  with `cd worker && npx wrangler deploy`; the push keys are Worker secrets (`VAPID_PUBLIC`, `VAPID_PRIVATE_JWK`).
  `?api=off` in the game's address plays by long links instead.
- **If it can't be reached:** a match opens from this device's copy, and a turn that couldn't be sent waits
  ("not sent yet" on the main menu) and goes when the server answers again.
- **Not hidden yet:** the seed, both decks and the traps are in the record the clients replay.

## Code

Plain ES modules, no build step. The only library is three.js (r187, in `vendor/`, copied from the other games).

```
index.html, style.css
src/cards.js     every card, the three factions and their 20-card decks
src/engine.js    the rules: pure and deterministic (seed + actions = the same game every time). Runs in Node too.
src/bot.js       the computer player at three levels (tries every move, scores the board after the enemy's Sentries
                 fire, guards its King); also the Hard bot's decks
src/link.js      packs a match (with both decks) into a link and back; matches saved in this browser
src/net.js       talking to the match server (short links, sending turns, pings); off without a server address
src/recap.js     a friend's turn in words (what was played, what died, the Kings)
worker/          the match server (Cloudflare Worker + Durable Objects); wrangler.toml
sw.js            the service worker for turn pings
src/profile.js   your collection, decks, fortresses and card rewards (localStorage)
src/main.js      the screens, input, the three modes, and turning game events into animations
src/board3d.js   the 3D board: map, bases, a low-poly model for every card, highlights, picking, animations and
                 effects (also the slowly turning backdrop on the main menu)
src/ui.js        card faces and unit descriptions
src/sfx.js       synthesized sounds, the music (looped in Web Audio, crossfaded) and the volumes
art/cards/       card art (local Stable Diffusion, DreamShaper 8); art/raw/ has the full-size renders
art/board/       painted ground textures (from the 2D board; the 3D board draws its own ground now)
```

## Tools

```
npm test                      engine rules, determinism, and a match through a link
node tools/sim.mjs 16         bot against bot, every faction pairing: game length, seat and faction win rates
                              LEVELS=hard,medium SWAP=1 compares bot levels; CARDS="bb_king.hp=10" tries card changes
node tools/pace.mjs 3         which cards each faction plays, and how fast the Colossus comes together
node tools/watch.mjs bb mc 7  one bot game, the board printed every turn
node tools/shots.mjs out      screenshots on desktop and phone (needs the server running, and puppeteer-core:
                              set PUPPETEER_DIR to a folder that has it, e.g. the cutout project's node_modules;
                              it runs Chrome with software WebGL so the 3D board renders headless)
node tools/soak.mjs           plays through the real UI: a whole bot game, then a friend match by link between two browsers
node tools/flows.mjs          settings and music, Continue, a friend match with resume, recap, messages, a hostile name,
                              concede, and the training match (two browsers)
node tools/server-check.mjs   the match server's API (needs wrangler dev): a whole match, and everything it refuses
node tools/flows-server.mjs   friend matches through the server in browsers: short links, the menu noticing turns,
                              watching, a turn sent while the server is down
python tools/sd_cards.py      card art from ComfyUI (only cards without art; or name cards, --seed N, --sheet)
python tools/sd_board.py      the board's painted ground and the fortress pieces
```

The rules numbers worth tuning are in `RULES` at the top of `src/engine.js` (Command per turn, rounds per match, the
second player's head start, the finished Colossus). `tools/sim.mjs` takes overrides like `R_cmd=10`.
