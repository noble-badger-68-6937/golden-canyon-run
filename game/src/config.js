// Golden Canyon Run — shared constants: canvas, course, aircraft limits,
// scoring and the golden-hour palette. Everything is original; the valley,
// the Kestrel SK-7 and the ring course were invented for this game.

export const W = 1280;
export const H = 720;
export const FOCAL = 920;              // projection focal length in pixels
export const TIME_LIMIT = 240;         // seconds to fly the course
export const RING_RADIUS = 46;         // metres, generous for a first run
export const START = { x: 0, y: 210, z: -650, yaw: 0, pitch: 0.02, speed: 56 };
export const RUNWAY = { x: 0, z0: 5050, z1: 5750, halfWidth: 34, elev: 4 };
export const LIMITS = {
  minSpeed: 24, maxSpeed: 92, stallSpeed: 31,
  maxPitch: 0.62, maxRoll: 1.15, ceiling: 950,
};
export const SCORE = {
  ring: 500, centreBonus: 500, landing: 2000,
  smoothBonus: 800, perSecondLeft: 12, earlyLanding: 400,
};

// The twelve gates of the canyon course. x/y wander so the pilot must bank
// and climb; z marches down the valley toward the runway at z 5050+.
export const RINGS = [
  { x: 0,    y: 215, z: -80 },
  { x: -150, y: 250, z: 380 },
  { x: 170,  y: 205, z: 840 },
  { x: 60,   y: 320, z: 1300 },
  { x: -230, y: 275, z: 1760 },
  { x: -60,  y: 180, z: 2220 },
  { x: 240,  y: 240, z: 2680 },
  { x: 120,  y: 365, z: 3140 },
  { x: -180, y: 300, z: 3600 },
  { x: -40,  y: 195, z: 4060 },
  { x: 190,  y: 255, z: 4480 },
  { x: 0,    y: 150, z: 4880 },
];

export const PALETTE = {
  skyTop: '#2e4a7a', skyMid: '#7d7fb8', skyLow: '#f2a65e', horizon: '#ffd9a0',
  sun: '#fff3c4', haze: '#e8b07e',
  water: '#1d6f8e', waterHi: '#3fa8c4', sand: '#e6c98f',
  grass: '#5d8f4a', grassDry: '#9aa354', scrub: '#7a7a44',
  rock: '#8a5a44', rockHi: '#b57a52', snow: '#f4e8dc',
  ringNext: '#ffd23c', ringIdle: '#39d5e8', ringDone: '#52e88a',
  hud: '#bffcff', hudDim: '#7fb8c4', amber: '#ffb347', danger: '#ff5a4e',
  panel: '#101820', panelEdge: '#2c3e4a', cream: '#fff6e3',
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Deterministic hash noise in [0,1) so the valley is the same every flight.
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const headingDeg = (yaw) => ((Math.round(yaw * 180 / Math.PI) % 360) + 360) % 360;
export const knots = (speed) => Math.round(speed * 1.944);
export const feet = (metres) => Math.round(metres * 3.281);
