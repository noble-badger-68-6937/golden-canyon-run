// Golden Canyon Run — shared constants and small math helpers.
// World units are metres: x east, y up, z along the course (heading 0 = +z).

export const VIEW = { width: 1280, height: 720, focal: 920 };
export const START = { x: 0, y: 210, z: -650, yaw: 0, pitch: 0.02, speed: 56, throttle: 0.62 };
export const RUNWAY = { x: 0, z0: 5050, z1: 5750, halfWidth: 34, elev: 4, heading: 36 };
export const RING_RADIUS = 46;
export const RINGS = [
  [0, 215, -80], [-150, 250, 380], [170, 205, 840], [60, 320, 1300],
  [-230, 275, 1760], [-60, 180, 2220], [240, 240, 2680], [120, 365, 3140],
  [-180, 300, 3600], [-40, 195, 4060], [190, 255, 4480], [0, 150, 4880],
].map(([x, y, z]) => ({ x, y, z, radius: RING_RADIUS }));
export const LIMITS = {
  time: 240, ceiling: 950, stallSpeed: 31, minSpeed: 13.2, maxSpeed: 92,
  maxPitch: 0.62, maxRoll: 1.15, landSink: -6.5, landRoll: 0.38,
  landSpeed: 78, landPitch: -0.22,
};
export const SCORE = {
  ringBase: 500, ringBonus: 500, perfectBonus: 380,
  courseLanding: 2000, smoothBonus: 800, perSecondLeft: 12, earlyLanding: 400,
};
export const PALETTE = {
  skyTop: '#2e4a7a', skyMid: '#7d7fb8', skyLow: '#f2a65e', skyHorizon: '#ffd9a0',
  haze: [232, 176, 126], gold: '#ffd23c', cyan: '#39d5e8', green: '#52e88a',
  scarlet: '#c62f3b', cream: '#f6ead2', amber: '#ffb347', ink: '#17203a',
  panel: 'rgba(16,22,42,0.72)', panelEdge: 'rgba(255,210,120,0.55)',
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
// Smoothstep that also handles reversed edges (a > b), e.g. the coastline.
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function hash2(x, z) {
  const s = Math.sin(127.1 * x + 311.7 * z) * 43758.5453;
  return s - Math.floor(s);
}
// Deterministic scatter so every visit sees the same canyon.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const headingDeg = (yaw) => (((yaw * 180) / Math.PI) % 360 + 360) % 360;
export const knots = (speed) => speed * 1.94384;
export const feet = (metres) => metres * 3.28084;
export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const mixRgb = (a, b, t) => [
  Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)),
  Math.round(lerp(a[2], b[2], t)),
];
export const rgbCss = ([r, g, b], alpha = 1) => `rgba(${r},${g},${b},${alpha})`;
export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
