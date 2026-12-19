// Golden Canyon Run — shared constants for the sunset ring course.
// The Kestrel SK-7 flies twelve glowing rings down a red-rock canyon,
// then lands on runway 36 before the four-minute light runs out.
// World units are metres: x east, y up, z along the course, heading 0 = +z.

export const VIEW = { width: 1280, height: 720, focal: 920 };

export const START = { x: 0, y: 210, z: -650, yaw: 0, pitch: 0.02, speed: 56, throttle: 0.62 };

export const RUNWAY = { x: 0, z0: 5050, z1: 5750, halfWidth: 34, elev: 4, number: '36' };

export const RING_RADIUS = 46;

export const RINGS = [
  { x: 0, y: 215, z: -80 },
  { x: -150, y: 250, z: 380 },
  { x: 170, y: 205, z: 840 },
  { x: 60, y: 320, z: 1300 },
  { x: -230, y: 275, z: 1760 },
  { x: -60, y: 180, z: 2220 },
  { x: 240, y: 240, z: 2680 },
  { x: 120, y: 365, z: 3140 },
  { x: -180, y: 300, z: 3600 },
  { x: -40, y: 195, z: 4060 },
  { x: 190, y: 255, z: 4480 },
  { x: 0, y: 150, z: 4880 },
];

export const LIMITS = {
  timeSeconds: 240,
  ceiling: 950,
  stallSpeed: 31,
  minSpeed: 13.2,
  maxSpeed: 92,
  maxPitch: 0.62,
  maxRoll: 1.15,
};

export const SCORE = {
  ringBase: 500,
  ringBonus: 500,
  courseComplete: 2000,
  landingSmooth: 800,
  perSecondLeft: 12,
  landedEarly: 400,
};

export const PALETTE = {
  skyTop: '#2e4a7a',
  skyMid: '#7d7fb8',
  skyLow: '#f2a65e',
  skyHorizon: '#ffd9a0',
  haze: [232, 176, 126],
  sun: '#fff3c4',
  gold: '#ffd23c',
  cyan: '#39d5e8',
  green: '#52e88a',
  cream: '#f7ecd4',
  scarlet: '#c62f3b',
  ink: '#1c2430',
  amber: '#ffb347',
  panel: 'rgba(18,24,36,0.78)',
  panelEdge: 'rgba(255,210,120,0.55)',
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// Smoothstep that also handles reversed edges (a > b), used for the coast.
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Deterministic 2-D hash in [0, 1) for terrain detail and jitter.
export function hash2(x, z) {
  const s = Math.sin(127.1 * x + 311.7 * z) * 43758.5453;
  return s - Math.floor(s);
}

// Small seeded PRNG so the set dressing is identical on every load.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const headingDegrees = (yaw) => ((yaw * 180) / Math.PI % 360 + 360) % 360;
export const knots = (speed) => speed * 1.94384;
export const feet = (metres) => metres * 3.28084;

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
