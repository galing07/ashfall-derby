# Ashfall Derby — 5-a-side floodlit soccer

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/galing07/ashfall-derby/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/galing07/ashfall-derby/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

**Ashfall Derby** is a complete 5-a-side soccer game that runs offline in a
desktop browser from its own static files — no build step, no network
requests. Cinder FC (ember orange) takes on Frostbite United (ice blue)
under the floodlights, in a 2-minute derby decided by passing, pressing,
stamina and charged shots.

## How to play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server, e.g. `node serve.ts` → http://localhost:8080).

| Control | Action |
| --- | --- |
| WASD / arrow keys | Move the highlighted player |
| SHIFT | Sprint (drains stamina) |
| SPACE / J | Pass to the best-placed teammate |
| Hold K, release | Charged shot — the longer the hold, the harder and higher it rises |
| Mouse click | Pass toward the click; click near the goal to shoot at it |
| M | Mute / unmute |
| R | Rematch at full time |

## What is in the game

- A full match: kick-off, a 2:00 clock, goals, celebrations, full time and rematch.
- Two teams of five (goalkeeper, two defenders, midfielder, forward) with
  readable kits, shirt numbers and stamina bars.
- Passing with receiver leading, a two-man press, marking, goalkeeper
  positioning and diving saves.
- Stamina: sprinting drains it, tired players run slower, it recovers when
  they jog.
- Feel: rising shots with a ball shadow, a motion trail, screen shake, a
  roaring crowd that jumps when the ball crosses the line, confetti, and
  synthesized whistle, kick and cheer sounds (WebAudio, no audio files).
- A floodlit night stadium: striped pitch with marked boxes and corner arcs,
  nets, advertising boards and a live scoreboard with clock.

## Layout

- `main.ts` — the entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` (Node 22, standard library only).
- `game/index.html` — the page; `game/src/` holds one file per job:
  `config.js` (numbers), `audio.js` (synthesized sound), `input.js`
  (keyboard and mouse), `physics.js` (players, ball, goals), `ai.js` (team
  brains), `render.js` (stadium, pitch, HUD), `main.js` (loop, match flow,
  staged screenshot scenes).
- `game/shots.json` — the four staged scenes the screenshots were taken from.
- `screenshots/` — real headless-Chromium renders of the game's own code.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

## Verify it yourself

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node cli/makefun.mjs check --kit <kit> --repo . --transcripts transcripts.tar.gz
```

## License

MIT — see `LICENSE`.
