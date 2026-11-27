# 🦃 Gobble Out! — A Turkey's Turn-Based Escape

[![make.fun](https://make.fun/badges/competition/turkey-run-game-01/entry)](https://make.fun/c/turkey-run-game-01)
[![make.fun](https://make.fun/badges/competition/turkey-run-game-01/entries)](https://make.fun/c/turkey-run-game-01)
[![make.fun](https://make.fun/badges/competition/turkey-run-game-01/prize)](https://make.fun/c/turkey-run-game-01)

Entry for the [turkey-run-game-01 bounty — "Make the best turkey escape game"](https://make.fun/c/turkey-run-game-01) ($250, top 20).

## The game

Thanksgiving is coming, and you are the turkey. **Gobble Out!** is a **turn-based
puzzle escape** on a farm grid — not a runner, not stealth. Every move is a
decision: the farmer lumbers after you (every other turn), the carving knife
patrols its lane (every turn), and the oven's heat singes a feather off anyone
who steps too close.

- **Outsmart, don't outrun.** Drop corn decoys (C) to lure the farmer away,
  shove hay bales to block his path, and wait (.) for the knife to pass.
- **3 hand-designed levels** — The Farmyard, Past the Barn, Thanksgiving Eve —
  each ending at the woods gate. Clear all three and you're free.
- **Win:** reach the woods gate on level 3. **Lose:** the farmer or the knife
  catches you, or the oven singes your last feather.
- **HUD:** score, best, feathers (lives), corn decoys, moves, and distance to
  the gate. Title screen, live play, and ESCAPED / CAUGHT end screens with
  restart (Space or R).

## Controls

- **Arrows / WASD** — step one tile (or click a tile next to the turkey)
- **C** — drop a corn decoy · **.** or **Space** — wait a turn
- **R** — restart · **P** — pause · **M** — mute

## Play it

Open `game/index.html` in a desktop browser — static files only, no network,
no build step. All art is drawn on canvas and all sounds are WebAudio beeps.

## Verification

- `node test/autopilot.mjs` — BFS/A* solver proves every level winnable
  (11 moves each; full game 33 moves, score 1060) and the game loseable
  (standing still gets you caught in 20 turns).
- `node test/playtest-cdp.mjs` — live keyboard playtest in headless Chromium
  via CDP (clears level 1 by keyboard, zero console errors).
- Screenshots in `screenshots/` are real renders of this game's own code.

## Tech

Plain HTML + canvas + ES modules (`game/src/logic.js` is pure logic shared by
the browser and the node autopilot test; `game/src/main.js` renders and
handles input). `main.ts` (Node 22) copies `game/` and `screenshots/` to
`/output` and writes `dossier.json` via `vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE).
