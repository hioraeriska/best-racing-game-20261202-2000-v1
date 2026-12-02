# Ember Ridge Grand Prix

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/hioraeriska/best-racing-game-20261202-2000-v1/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/hioraeriska/best-racing-game-20261202-2000-v1/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A tiny top-down racing game for the make.fun "best racing game" bounty.
Three laps around the Ember Ridge Circuit — a long main straight, a fast
right-hander, a top sweeper, an S-curve and a hairpin that bites if you
brake late — against three AI rivals (Vega, Nova, Orion) who stay close
for the whole race.

## How to play

Open `game/index.html` in a desktop browser. No build step, no network:
every file the game loads lives under `game/`.

- **W / ↑** accelerate, **S / ↓** brake and reverse
- **A D / ← →** steer
- **SPACE** handbrake drift (the tail steps out; watch the smoke)
- **R** restart the race, **M** mute the engine sound
- Mouse: click to start the race, click again on the results screen

The HUD shows the lap counter, race time, your best lap, a big speed
readout, your position and a live minimap of the whole circuit. Off the
asphalt the grass drags you down to a crawl; scrape the wall and you lose
speed and throw sparks. Cross the checkered line after 3 laps and the
standings screen shows the result.

## What is in the repo

- `game/index.html` — the page; loads the game as one ES module.
- `game/src/track.js` — the circuit: Catmull-Rom centerline, ribbon,
  progress and grid helpers.
- `game/src/car.js` — one race car: arcade physics, drift, off-track
  slowdown, wall scraping, lap counting.
- `game/src/ai.js` — the autopilot: racing-line steering, early braking
  for corners, rubber-banding so the field stays close.
- `game/src/audio.js` — the engine sound, synthesized with WebAudio.
- `game/src/render.js` — everything drawn: grass, trees, kerbs, cars,
  smoke and sparks, HUD, minimap, title and results screens.
- `game/src/main.js` — the race: states, input, fixed-step loop, lap
  timing, positions, camera, screenshot scenes.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json` via `buildDossier`.
- `screenshots/` — four real renders of the game's own code in a browser.

## License

MIT — see `LICENSE`.
