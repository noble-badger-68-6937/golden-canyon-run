// The canyon itself: analytic terrain (no heightmap asset), its sunset
// colours, and the seeded scatter of pines, village houses and clouds.
import { RUNWAY, clamp, hash2, lerp, mixRgb, mulberry32, smoothstep } from './config.js';

export const valleyCentre = (z) => 190 * Math.sin(0.00032 * z) + 60 * Math.sin(0.0011 * z);

export function terrainHeight(x, z) {
  const d = Math.abs(x - valleyCentre(z));
  const wall = smoothstep(260, 980, d);
  const detail = 14 * Math.sin(0.004 * x + 0.0016 * z)
    + 9 * Math.sin(0.011 * x - 0.007 * z)
    + 5 * Math.sin(0.021 * (x + z))
    + 22 * hash2(Math.floor(x / 90), Math.floor(z / 90));
  let h = 26 + detail * (0.35 + wall)
    + wall * wall * 430 * (0.72 + 0.28 * Math.sin(0.0009 * z + 0.0004 * x));
  h += Math.floor(Math.max(0, h - 90) / 55) * 9; // red-rock terraces
  const coast = smoothstep(-360, -760, x + 160 * Math.sin(0.0008 * z));
  h = lerp(h, -14, coast); // the sea, west, level 0
  const home = smoothstep(900, 260, Math.hypot(x - RUNWAY.x, z - 5400));
  h = lerp(h, RUNWAY.elev + 6, home * 0.92);
  const start = smoothstep(700, 200, Math.hypot(x, z + 650));
  h = lerp(h, 30, start * 0.85);
  if (z > RUNWAY.z0 - 160 && z < RUNWAY.z1 + 160) {
    const strip = 1 - smoothstep(RUNWAY.halfWidth + 26, RUNWAY.halfWidth + 150, Math.abs(x - RUNWAY.x));
    const along = smoothstep(RUNWAY.z0 - 160, RUNWAY.z0 - 20, z)
      * (1 - smoothstep(RUNWAY.z1 + 20, RUNWAY.z1 + 160, z));
    h = lerp(h, RUNWAY.elev, strip * along);
  }
  return h;
}

const BANDS = [
  [1.2, [29, 111, 142]], [9, [230, 201, 143]], [70, [93, 143, 74]],
  [150, [154, 163, 84]], [300, [138, 90, 68]], [420, [181, 122, 82]],
  [Infinity, [244, 232, 220]],
];
export function terrainColour(h, slope, sunFace, x, z) {
  let base = BANDS.find(([limit]) => h < limit)[1];
  if (slope > 0.85 && h >= 9) base = [122, 76, 58];
  if (h < 1.2 && hash2(Math.floor(x / 70), Math.floor(z / 70)) > 0.86) base = [126, 199, 214];
  const jitter = 0.955 + 0.09 * hash2(Math.floor(x / 70) + 40, Math.floor(z / 70) - 17);
  const light = clamp(0.62 + 0.55 * sunFace, 0.45, 1.25) * jitter;
  return base.map((c) => clamp(Math.round(c * light), 0, 255));
}
export const fogged = (colour, distance) =>
  mixRgb(colour, [232, 176, 126], clamp((distance - 700) / 3400, 0, 0.82));

function scatter(seed, count, place) {
  const rand = mulberry32(seed);
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const item = place(rand);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(7101, 340, (r) => {
  const z = -700 + r() * 6600;
  const x = valleyCentre(z) + (r() * 2 - 1) * 575;
  const h = terrainHeight(x, z);
  if (h <= 8 || h >= 190) return null;
  if (Math.abs(x) < 90 && z > RUNWAY.z0 - 200 && z < RUNWAY.z1 + 200) return null;
  return { x, y: h, z, size: 9 + r() * 13, lean: (r() - 0.5) * 0.08 };
});

export const HOUSES = scatter(9202, 46, (r) => {
  const z = 300 + r() * 4200;
  const x = -430 - 260 * r() + 120 * Math.sin(0.0008 * z);
  const h = terrainHeight(x, z);
  if (h <= 4 || h >= 90) return null;
  return { x, y: h - 2.5, z, w: 16 + r() * 14, d: 14 + r() * 10, ht: 9 + r() * 7, tone: r() };
});

export const CLOUDS = scatter(3311, 42, (r) => ({
  x: (r() * 2 - 1) * 2600, y: 640 + r() * 300, z: -900 + r() * 7600,
  s: 95 + r() * 165, tone: r(),
}));

export const BUILDINGS = [
  { x: -120, z: 5250, w: 70, d: 46, ht: 20, kind: 'hangar' },
  { x: -125, z: 5380, w: 58, d: 40, ht: 17, kind: 'hangar' },
  { x: 118, z: 5320, w: 26, d: 26, ht: 44, kind: 'tower' },
  { x: 112, z: 5450, w: 44, d: 30, ht: 13, kind: 'shed' },
  { x: -105, z: 5520, w: 36, d: 26, ht: 11, kind: 'shed' },
].map((b) => ({ ...b, y: terrainHeight(b.x, b.z) - 1 }));
export const WINDSOCK = { x: 62, z: 5120, y: terrainHeight(62, 5120) };
