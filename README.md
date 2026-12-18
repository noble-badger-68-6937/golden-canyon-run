# Golden Canyon Run

[![competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/noble-badger-68-6937/golden-canyon-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/noble-badger-68-6937/golden-canyon-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

An original sunset flight game. You fly the **Kestrel SK-7**, a cream and
scarlet light aeroplane, down a terraced red-rock canyon at golden hour:
twelve glowing rings to thread, a sea and a whitewashed village off the
port wing, pine woods on the valley floor, and runway 36 waiting at the
far end with its edge lights lit. Get home before the light goes.

## How to play

- Fly through all **12 rings** in order — the next gate is gold, with a
  light pillar and a HUD arrow to find it by. Each ring pays 500 points,
  plus up to 500 more for a dead-centre hit.
- Then **land on runway 36**: slow, level and gentle. A smooth touchdown
  and time in hand both pay bonus points.
- You have **4 minutes**. Stall her and the nose drops; meet the canyon
  wall, the sea, or the runway too fast and the flight ends early.
- Chase view and a full cockpit view (six lit gauges, yoke, cowling)
  swap with one key. Altitude, airspeed and heading are always on the HUD.

## Controls

Keys: `←`/`→` or `A`/`D` bank and turn, `↑`/`↓` or `W`/`S` climb and
dive, `Shift`/`Ctrl` throttle, `Space` boost, `C` cockpit, `P` pause,
`R` restart, `M` mute, `Enter` take off. Mouse: move to steer like a
stick, hold the button to boost, click TAKE OFF / FLY AGAIN.

## Run it

Plain static files, no dependencies and no network requests. Serve the
repo root and open the page:

```sh
node serve.ts          # then open http://localhost:8080
```

Build the entry dossier exactly as the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshot states (frozen demo compositions): `?shot=flight`,
`?shot=cockpit`, `?shot=title`, `?shot=landed`.

## Layout

- `game/index.html` — 1280×720 canvas shell.
- `game/src/config.js` — course, limits, scoring, palette.
- `game/src/world.js` — deterministic canyon heightfield, sea, village,
  woods and airfield set dressing.
- `game/src/flight.js` — flight model, ring scoring, landing judgement,
  demo states.
- `game/src/render.js` — software 3-D projection: terrain mesh, rings,
  runway, the Kestrel, cockpit, gauges and HUD.
- `game/src/audio.js` — synthesized engine, chimes and fanfare (WebAudio).
- `game/src/main.js` — input, render loop, `window.__flight` test hook.
