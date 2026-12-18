// The valley of Golden Canyon Run: a deterministic heightfield with a
// winding canyon floor, terraced rock walls, a sea to the west, a village,
// pine woods and the home runway. Pure functions of (x, z) — no assets.
import { RUNWAY, clamp, lerp, smoothstep, hash2, mulberry32 } from './config.js';

// Centreline of the canyon floor as it winds down the valley.
export const valleyCentre = (z) => 190 * Math.sin(z * 0.00032) + 60 * Math.sin(z * 0.0011);

// Rolling detail from layered sine noise (cheap, smooth, deterministic).
function detail(x, z) {
  return 14 * Math.sin(x * 0.004 + z * 0.0016)
       + 9 * Math.sin(x * 0.011 - z * 0.007)
       + 5 * Math.sin((x + z) * 0.021)
       + 22 * hash2(Math.floor(x / 90), Math.floor(z / 90));
}

// Terrain height in metres. Sea level is 0; the runway sits at RUNWAY.elev.
export function terrainHeight(x, z) {
  const d = Math.abs(x - valleyCentre(z));
  // Canyon walls rise away from the floor, terraced by a quantised term.
  const wall = smoothstep(260, 980, d);
  let h = 26 + detail(x, z) * (0.35 + wall)
        + wall * wall * 430 * (0.72 + 0.28 * Math.sin(z * 0.0009 + x * 0.0004));
  h += Math.floor(Math.max(0, h - 90) / 55) * 9;          // rock terraces
  // The west side falls away to the sea: a recognisable coastline.
  const coast = smoothstep(-360, -760, x + 160 * Math.sin(z * 0.0008));
  h = lerp(h, -14, coast);
  // Gentle home plain around the start and the runway so landings are fair.
  const home = smoothstep(900, 300, Math.abs(z - 5400)) * smoothstep(700, 180, Math.abs(x));
  h = lerp(h, RUNWAY.elev + 6, home * 0.92);
  const startPlain = smoothstep(200, -700, z) * smoothstep(900, 250, Math.abs(x));
  h = lerp(h, 30, startPlain * 0.85);
  // Carve the runway strip itself dead flat.
  if (Math.abs(x - RUNWAY.x) < RUNWAY.halfWidth + 26 && z > RUNWAY.z0 - 160 && z < RUNWAY.z1 + 160) {
    const t = smoothstep(RUNWAY.halfWidth + 26, RUNWAY.halfWidth, Math.abs(x - RUNWAY.x));
    h = lerp(h, RUNWAY.elev, t);
  }
  return h;
}

export const isWater = (x, z) => terrainHeight(x, z) < 1.2;

// Colour of a terrain quad from its height, slope and a sun-facing term.
export function terrainColour(x, z, h, slope, sunFace) {
  let rgb;
  if (h < 1.2) rgb = [29, 111, 142];                        // sea
  else if (h < 9) rgb = [230, 201, 143];                   // sand
  else if (h < 70) rgb = [93, 143, 74];                    // valley grass
  else if (h < 150) rgb = [154, 163, 84];                  // dry scrub
  else if (h < 300) rgb = [138, 90, 68];                   // red rock
  else if (h < 420) rgb = [181, 122, 82];                  // high rock
  else rgb = [244, 232, 220];                              // pale summit
  if (slope > 0.85 && h >= 9) rgb = [122, 76, 58];         // steep cliff face
  const jitter = 0.955 + 0.09 * hash2(Math.floor(x / 70), Math.floor(z / 70));
  const light = clamp(0.62 + 0.55 * sunFace, 0.45, 1.25) * jitter;
  return rgb.map((c) => Math.round(clamp(c * light, 0, 255)));
}

// Scattered set dressing, generated once from a fixed seed: pine trees on
// the valley floor, white village houses near the coast, clouds, and the
// airfield buildings beside the runway.
function scatter(count, seed, place) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const item = place(rng, i);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(340, 7101, (rng) => {
  const z = -700 + rng() * 6600;
  const x = valleyCentre(z) + (rng() - 0.5) * 1150;
  const h = terrainHeight(x, z);
  if (h < 8 || h > 190) return null;
  if (Math.abs(x) < 90 && z > RUNWAY.z0 - 300) return null;   // keep runway clear
  return { x, z, h, s: 9 + rng() * 13, tone: rng() };
});

export const HOUSES = scatter(46, 9202, (rng) => {
  const z = 300 + rng() * 4200;
  const x = -430 - rng() * 260 + 120 * Math.sin(z * 0.0008);
  const h = terrainHeight(x, z);
  if (h < 4 || h > 90) return null;
  return { x, z, h: h - 2.5, w: 16 + rng() * 14, d: 14 + rng() * 10, ht: 9 + rng() * 7, roof: rng() };
});

export const CLOUDS = scatter(42, 3311, (rng) => ({
  x: (rng() - 0.5) * 5200, z: -900 + rng() * 7600,
  y: 640 + rng() * 300, s: 95 + rng() * 165, tone: rng(),
}));

// Hangars, tower and fuel drums beside the runway (drawn as lit boxes).
export const BUILDINGS = [
  { x: -120, z: 5250, w: 70, d: 46, ht: 20, kind: 'hangar' },
  { x: -125, z: 5380, w: 58, d: 40, ht: 17, kind: 'hangar' },
  { x: 118, z: 5320, w: 26, d: 26, ht: 44, kind: 'tower' },
  { x: 112, z: 5450, w: 44, d: 30, ht: 13, kind: 'shed' },
  { x: -105, z: 5520, w: 36, d: 26, ht: 11, kind: 'shed' },
].map((b) => ({ ...b, h: terrainHeight(b.x, b.z) }));

// A windsock and parked gliders near the threshold for the landing shot.
export const WINDSOCK = { x: 62, z: 5120, h: terrainHeight(62, 5120) };
