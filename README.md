# Golden Canyon Run

[![make.fun](https://img.shields.io/badge/make.fun-best--flight--game-ffb347)](https://make.fun)
[![repo](https://img.shields.io/badge/github-golden--canyon--run-2e4a7a)](https://github.com/noble-badger-68-6937/golden-canyon-run)
[![licence](https://img.shields.io/badge/licence-MIT-52e88a)](LICENSE)
[![no assets](https://img.shields.io/badge/assets-none%20(procedural)-c62f3b)](#how-it-is-built)

**Twelve rings · one sunset · one runway.**

You fly the **Kestrel SK-7**, a cream-and-scarlet light aeroplane, down a
terraced red-rock canyon at golden hour — sea and a whitewashed village to
the west, pine woods on the valley floor — through twelve glowing rings in
order, then land on **runway 36** (edge lights, PAPI, windsock, hangars,
tower) before the four-minute light runs out.

![Chase view over the canyon](screenshots/1-flight.jpg)

## How to play

- The **gold ring** is next; cyan rings are still to come, green ones are done.
- Fly through a ring's centre for up to **1,000 points** (500 + accuracy bonus).
- Miss and you may circle back — the ring stays lit until you thread it.
- After ring twelve, bring her home: **slow, level, gentle** on runway 36.
  A greased landing with time to spare is worth the most.
- Mind the stall: below about 60 kt the nose drops and the warning flashes.
- Chase view and cockpit view, both with lit gauges and a full HUD
  (altitude, airspeed, heading tape, score, rings, clock).

## Controls

| Keys | Action |
| --- | --- |
| `←` `→` / `A` `D` | roll |
| `↑` `↓` / `W` `S` | pitch (climb / descend) |
| `Shift` / `Ctrl` (or `=` / `-`) | throttle up / down |
| `Space` (hold) | boost |
| `Enter` | take off / fly again |
| `C` | chase ⇄ cockpit camera |
| `P` / `Esc` | pause |
| `R` | restart |
| `M` | mute |
| Mouse | offset from centre steers; hold button to boost; click buttons |

## Run it

```sh
node serve.ts            # then open http://localhost:8080
```

No build step, no dependencies, no network: `game/` is plain static files
(HTML + ES modules) that run offline in a desktop browser. Demo states for
screenshots live at `?shot=flight|cockpit|title|landed`.

To build the make.fun dossier (copies `game/` + `screenshots/` and writes
`dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How it is built

- `game/src/config.js` — course coordinates, limits, scoring, palette.
- `game/src/world.js` — analytic canyon terrain, colours, seeded scatter.
- `game/src/flight.js` — flight model, ring/landing/crash rules, demo poses.
- `game/src/render.js` — software 3-D renderer: sky, terrain mesh, runway,
  rings, aircraft, cockpit, gauges, HUD, title and end screens.
- `game/src/audio.js` — WebAudio engine, wind and chimes, all synthesised.
- `game/src/main.js` — input, game loop, `window.__flight` test hook.

Every pixel and every sound is procedural: no image or audio assets, no
libraries. MIT licensed — see [LICENSE](LICENSE).
