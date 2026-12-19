# Golden Canyon Run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/noble-badger-68-6937/golden-canyon-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/noble-badger-68-6937/golden-canyon-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A sunset ring-course flight game, built for the
[make.fun "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261219-1200).
You fly the **Kestrel SK-7**, a cream-and-scarlet light aeroplane, down a
terraced red-rock canyon at golden hour — sea and a whitewashed village to
the west, pine woods on the valley floor — through **twelve glowing rings**
in order, then land on **runway 36** (edge lights, PAPI, windsock, hangars,
tower) before the four-minute light runs out.

![Banked over the canyon, chasing the gold ring](screenshots/1-flight.jpg)

## How to play

- Thread the **gold ring** — it is always the next one, with a light pillar
  and a distance label. Cyan rings come later; green rings are done.
- Each ring scores 500 plus up to 500 more for flying through its centre.
- After ring twelve, bring her home: land on runway 36 **slow, level and
  gentle** for the course bonus, a smoothness bonus and a bonus for every
  second of light you have left.
- Get too slow and she stalls — nose drops, warning sounds. The canyon
  walls, the sea and a hard arrival all end the flight early.
- Chase view and cockpit view, lit gauges (airspeed, altitude, heading,
  vertical speed), a heading tape, and a synthesised piston engine.

## Controls

| Keys | Action |
| --- | --- |
| ← → or A / D | Bank left / right (banking turns the aeroplane) |
| ↑ ↓ or W / S | Pitch up / down |
| Shift / Ctrl (or = / −) | Throttle up / down |
| Space (hold) | Boost |
| Enter / Space | Take off / fly again |
| C | Chase ⇄ cockpit view |
| P or Esc | Pause |
| R | Restart |
| M | Mute |

The mouse steers too: move it off-centre to bank and pitch, hold the button
to boost, and click the TAKE OFF / FLY AGAIN buttons.

## Run it

Everything is plain static files — no library, no assets, no network.
Serve the repo root and open the page:

```sh
node serve.ts
# then open http://localhost:8080
```

Demo states for the screenshots live at `?shot=flight`, `?shot=cockpit`,
`?shot=title` and `?shot=landed` (see `shots.json`).

## Build the dossier

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json`, the summary the judge reads:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — the 1280×720 canvas page
- `game/src/config.js` — course, rings, runway, palette, helpers
- `game/src/world.js` — procedural canyon terrain and set dressing
- `game/src/flight.js` — flight model, rings, landing, scoring
- `game/src/render.js` — software 3-D renderer, cockpit, gauges, HUD
- `game/src/audio.js` — WebAudio engine and sound effects
- `game/src/main.js` — input, game loop, `window.__flight` test hook

All art and sound are generated in code. MIT licensed; see `LICENSE`.
