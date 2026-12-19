// The canyon itself: terraced red-rock walls, a pine valley floor, the sea
// and a whitewashed village to the west, and the runway 36 airfield at the
// far end. Everything is procedural — height and colour are pure functions,
// and the set dressing is scattered from fixed seeds.

import { RUNWAY, clamp, lerp, smoothstep, hash2, mulberry32 } from './config.js';

export function valleyCentre(z) {
  return 190 * Math.sin(0.00032 * z) + 60 * Math.sin(0.0011 * z);
}

export function terrainHeight(x, z) {
  const centre = valleyCentre(z);
  const d = Math.abs(x - centre);
  const wall = smoothstep(260, 980, d);
  const detail =
    14 * Math.sin(0.004 * x + 0.0016 * z) +
    9 * Math.sin(0.011 * x - 0.007 * z) +
    5 * Math.sin(0.021 * (x + z)) +
    22 * hash2(Math.floor(x / 90), Math.floor(z / 90));
  let h = 26 + detail * (0.35 + wall) +
    wall * wall * 430 * (0.72 + 0.28 * Math.sin(0.0009 * z + 0.0004 * x));
  // Terraced strata on the canyon walls.
  h += Math.floor(Math.max(0, h - 90) / 55) * 9;
  // The sea lies to the west; the coast wanders with z.
  const coast = smoothstep(-360, -760, x + 160 * Math.sin(0.0008 * z));
  h = lerp(h, -14, coast);
  // Flatten the home plain around the airfield and the start plain.
  const homeDist = Math.hypot(x - RUNWAY.x, z - (RUNWAY.z0 + RUNWAY.z1) / 2);
  h = lerp(h, RUNWAY.elev + 6, smoothstep(1500, 500, homeDist) * 0.92);
  const startDist = Math.hypot(x, z + 650);
  h = lerp(h, 30, smoothstep(900, 300, startDist) * 0.85);
  // Carve the runway strip itself dead flat.
  if (z > RUNWAY.z0 - 160 && z < RUNWAY.z1 + 160) {
    const strip = smoothstep(RUNWAY.halfWidth + 26, RUNWAY.halfWidth, Math.abs(x - RUNWAY.x));
    const along = smoothstep(RUNWAY.z0 - 160, RUNWAY.z0, z) * smoothstep(RUNWAY.z1 + 160, RUNWAY.z1, z);
    h = lerp(h, RUNWAY.elev, strip * along);
  }
  return h;
}

const BANDS = [
  [1.2, [29, 111, 142]],    // sea
  [9, [230, 201, 143]],     // sand
  [70, [93, 143, 74]],      // grass
  [150, [154, 163, 84]],    // dry scrub
  [300, [138, 90, 68]],     // red rock
  [420, [181, 122, 82]],    // high rock
  [Infinity, [244, 232, 220]], // pale cap
];

// Colour for one terrain quad: height band, cliff override on steep faces,
// sun-facing light and a per-cell hash jitter so the mesh never looks flat.
export function terrainColour(x, z, h, slope, sunFace) {
  let rgb = BANDS[BANDS.length - 1][1];
  for (const [limit, colour] of BANDS) {
    if (h < limit) { rgb = colour; break; }
  }
  if (slope > 0.85 && h >= 9) rgb = [122, 76, 58];
  const jitter = 0.955 + 0.09 * hash2(Math.floor(x / 70), Math.floor(z / 70));
  const light = clamp(0.62 + 0.55 * sunFace, 0.45, 1.25) * jitter;
  return [rgb[0] * light, rgb[1] * light, rgb[2] * light];
}

function scatterPines() {
  const rand = mulberry32(7101);
  const trees = [];
  for (let i = 0; i < 900 && trees.length < 340; i++) {
    const z = -700 + rand() * 6600;
    const x = valleyCentre(z) + (rand() * 2 - 1) * 575;
    const h = terrainHeight(x, z);
    if (h <= 8 || h >= 190) continue;
    if (Math.abs(x - RUNWAY.x) < 90 && z > RUNWAY.z0 - 200 && z < RUNWAY.z1 + 200) continue;
    trees.push({ x, y: h, z, size: 9 + rand() * 13, lean: (rand() - 0.5) * 0.08 });
  }
  return trees;
}

function scatterHouses() {
  const rand = mulberry32(9202);
  const houses = [];
  for (let i = 0; i < 300 && houses.length < 46; i++) {
    const z = 300 + rand() * 4200;
    const x = -430 - 260 * rand() + 120 * Math.sin(0.0008 * z);
    const h = terrainHeight(x, z);
    if (h <= 4 || h >= 90) continue;
    houses.push({
      x, y: h - 2.5, z,
      w: 16 + rand() * 14, d: 14 + rand() * 10, ht: 9 + rand() * 7,
      tone: rand(),
    });
  }
  return houses;
}

function scatterClouds() {
  const rand = mulberry32(3311);
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (rand() * 2 - 1) * 2600,
      y: 640 + rand() * 300,
      z: -900 + rand() * 7600,
      s: 95 + rand() * 165,
      tone: rand(),
    });
  }
  return clouds;
}

export const TREES = scatterPines();
export const HOUSES = scatterHouses();
export const CLOUDS = scatterClouds();

// Airfield buildings beside runway 36: two hangars, the tower with its
// glass cab, and a pair of sheds.
export const BUILDINGS = [
  { x: -120, z: 5250, w: 70, d: 46, ht: 20, kind: 'hangar' },
  { x: -125, z: 5380, w: 58, d: 40, ht: 17, kind: 'hangar' },
  { x: 118, z: 5320, w: 26, d: 26, ht: 44, kind: 'tower' },
  { x: 112, z: 5450, w: 44, d: 30, ht: 13, kind: 'shed' },
  { x: -105, z: 5520, w: 36, d: 26, ht: 11, kind: 'shed' },
].map((b) => ({ ...b, y: terrainHeight(b.x, b.z) }));

export const WINDSOCK = { x: 62, z: 5120, y: terrainHeight(62, 5120) };
