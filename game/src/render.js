// Rendering for Golden Canyon Run: a small software 3-D pipeline on a
// 1280x720 canvas. Sky, sun and clouds first, then a camera-relative
// terrain mesh, the runway, set dressing, rings, the Kestrel herself
// (chase view) or her cockpit, lit gauges and the HUD. All art is
// procedural canvas drawing — no assets, no library, no network.

import {
  VIEW, RINGS, RING_RADIUS, RUNWAY, PALETTE,
  clamp, lerp, hash2, headingDegrees, knots, feet, formatClock,
} from './config.js';
import { terrainHeight, terrainColour, TREES, HOUSES, CLOUDS, BUILDINGS, WINDSOCK } from './world.js';

export const TITLE_BUTTON = { x: 490, y: 596, w: 300, h: 58 };
export const END_BUTTON = { x: 530, y: 472, w: 220, h: 52 };

const W = VIEW.width;
const H = VIEW.height;
const CX = W / 2;
const CY = H / 2;
const SUN_DIR = (() => {
  const v = [-0.52, 0.16, 0.84];
  const len = Math.hypot(...v);
  return v.map((c) => c / len);
})();

// Camera basis from yaw/pitch/roll, plus the chase/cockpit eye position.
function makeCamera(game) {
  const { yaw, pitch, roll } = game;
  const cp = Math.cos(pitch);
  const f = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
  const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const u0 = [
    f[1] * r0[2] - f[2] * r0[1],
    f[2] * r0[0] - f[0] * r0[2],
    f[0] * r0[1] - f[1] * r0[0],
  ];
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const r = r0.map((c, i) => c * cr - u0[i] * sr);
  const u = u0.map((c, i) => c * cr + r0[i] * sr);
  const back = game.camera === 'cockpit' ? -3 : 30;
  const lift = game.camera === 'cockpit' ? 2.4 : 8.5;
  const pos = [
    game.x - f[0] * back + u0[0] * lift,
    game.y - f[1] * back + u0[1] * lift,
    game.z - f[2] * back + u0[2] * lift,
  ];
  return { f, r, u, pos, yaw };
}

function project(cam, x, y, z) {
  const dx = x - cam.pos[0];
  const dy = y - cam.pos[1];
  const dz = z - cam.pos[2];
  const xc = dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2];
  const yc = dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2];
  const zc = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
  if (zc < 4) return null;
  return { x: CX + (xc / zc) * VIEW.focal, y: CY - (yc / zc) * VIEW.focal, zc, scale: VIEW.focal / zc };
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, radius = 12) {
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, { font = '16px Verdana', colour = '#fff', align = 'center', glow = 0 } = {}) {
  // System fonts only, with generic fallbacks where Verdana/Georgia are absent.
  ctx.font = font.replace('Verdana', 'Verdana, sans-serif').replace('Georgia', 'Georgia, serif');
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (glow) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = glow;
  }
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}

// ---------------------------------------------------------------- sky

function drawSky(ctx, cam, game, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.42, PALETTE.skyMid);
  grad.addColorStop(0.72, PALETTE.skyLow);
  grad.addColorStop(1, PALETTE.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Early stars in the deep blue at the top of the sky.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 70; i++) {
    const sx = hash2(i, 17) * W;
    const sy = hash2(i, 43) * 190;
    const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i));
    ctx.globalAlpha = twinkle * (1 - sy / 220);
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // The setting sun, projected along its direction.
  const sun = project(cam,
    cam.pos[0] + SUN_DIR[0] * 5000,
    cam.pos[1] + SUN_DIR[1] * 5000,
    cam.pos[2] + SUN_DIR[2] * 5000);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 10, sun.x, sun.y, 240);
    halo.addColorStop(0, 'rgba(255,214,140,0.85)');
    halo.addColorStop(0.35, 'rgba(255,170,90,0.35)');
    halo.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 240, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.sun;
    ctx.shadowColor = '#ffbe78';
    ctx.shadowBlur = 46;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  drawClouds(ctx, cam);
  drawBirds(ctx, t);
  void game;
}

function drawClouds(ctx, cam) {
  const sorted = CLOUDS
    .map((c) => ({ c, p: project(cam, c.x, c.y, c.z) }))
    .filter(({ p }) => p && p.zc < 6000)
    .sort((a, b) => b.p.zc - a.p.zc);
  for (const { c, p } of sorted) {
    const w = c.s * p.scale * 1.15;
    if (w < 6 || p.x < -w || p.x > W + w) continue;
    const alpha = clamp(900 / p.zc, 0.18, 0.62);
    ctx.fillStyle = `rgba(255,${205 + Math.round(c.tone * 30)},${190 + Math.round(c.tone * 40)},${alpha})`;
    const puffs = [[0, 0, 0.5], [-0.34, 0.08, 0.36], [0.34, 0.06, 0.38], [-0.16, -0.14, 0.34], [0.18, -0.12, 0.32]];
    for (const [ox, oy, s] of puffs) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.32, w * s, w * s * 0.30, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(255,240,220,${alpha * 0.8})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - w * 0.07, w * 0.42, w * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBirds(ctx, t) {
  ctx.strokeStyle = 'rgba(40,36,52,0.8)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const bx = 150 + i * 46 + Math.sin(t * 0.24 + i * 1.7) * 14;
    const by = 92 + (i % 3) * 26 + Math.cos(t * 0.4 + i) * 6;
    const flap = Math.sin(t * 7 + i * 1.3) * 5;
    ctx.beginPath();
    ctx.arc(bx - 8, by + flap, 8, Math.PI * 1.15, Math.PI * 1.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx + 8, by + flap, 8, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- terrain

function drawTerrain(ctx, cam) {
  const rows = 44;
  const cols = 37;
  const hf = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
  const hr = [Math.cos(cam.yaw), -Math.sin(cam.yaw)];
  const grid = [];
  for (let i = 0; i < rows; i++) {
    const d = 14 * Math.pow(1.155, i);
    const row = [];
    for (let j = 0; j < cols; j++) {
      const lateral = ((j / (cols - 1)) * 2 - 1) * (1.45 * d + 90);
      const wx = cam.pos[0] + hf[0] * d + hr[0] * lateral;
      const wz = cam.pos[2] + hf[1] * d + hr[1] * lateral;
      const h = terrainHeight(wx, wz);
      row.push({ wx, wz, h, d, p: project(cam, wx, Math.max(h, 0), wz) });
    }
    grid.push(row);
  }
  // Far rows first so nearer ground paints over the haze.
  for (let i = rows - 2; i >= 0; i--) {
    for (let j = 0; j < cols - 1; j++) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const e = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !e.p) continue;
      const hMid = (a.h + b.h + c.h + e.h) / 4;
      const slope = Math.max(Math.abs(a.h - c.h), Math.abs(b.h - e.h)) /
        Math.max(8, (grid[i + 1][j].d - a.d));
      const sunFace = clamp(0.5 + (a.h - b.h) * 0.012, 0, 1);
      let rgb = terrainColour(a.wx, a.wz, hMid, slope, sunFace);
      if (hMid < 1.2 && hash2(Math.floor(a.wx / 60), Math.floor(a.wz / 60)) > 0.86) {
        rgb = [126, 199, 214]; // sun glitter on the sea
      }
      const fog = clamp((a.d - 700) / 3400, 0, 0.82);
      const r = Math.round(lerp(rgb[0], PALETTE.haze[0], fog));
      const g = Math.round(lerp(rgb[1], PALETTE.haze[1], fog));
      const bl = Math.round(lerp(rgb[2], PALETTE.haze[2], fog));
      poly(ctx, [a.p, b.p, c.p, e.p], `rgb(${r},${g},${bl})`);
    }
  }
}

// ---------------------------------------------------------------- runway

function groundQuad(ctx, cam, x0, z0, x1, z1, y, fill) {
  // Runway quads run north; when the camera sits over the strip (the landed
  // shot), clip the near edge ahead of the eye instead of dropping the quad.
  if (z1 > cam.pos[2] + 12) z0 = Math.max(z0, cam.pos[2] + 12);
  if (z0 >= z1) return null;
  const pts = [
    project(cam, x0, y, z0), project(cam, x1, y, z0),
    project(cam, x1, y, z1), project(cam, x0, y, z1),
  ];
  if (pts.some((p) => !p)) return null;
  poly(ctx, pts, fill);
  return pts;
}

function drawRunway(ctx, cam, t) {
  const { x, z0, z1, halfWidth, elev } = RUNWAY;
  const mid = project(cam, x, elev, (z0 + z1) / 2);
  if (!mid || mid.zc > 4200) return;
  groundQuad(ctx, cam, x - halfWidth - 30, z0 - 40, x + halfWidth + 30, z1 + 40, elev + 0.15, '#8a7a5c');
  groundQuad(ctx, cam, x - halfWidth, z0, x + halfWidth, z1, elev + 0.3, '#33373d');
  // Edge lines.
  groundQuad(ctx, cam, x - halfWidth, z0, x - halfWidth + 1.6, z1, elev + 0.4, '#e8e4da');
  groundQuad(ctx, cam, x + halfWidth - 1.6, z0, x + halfWidth, z1, elev + 0.4, '#e8e4da');
  // Threshold piano keys.
  for (let i = 0; i < 8; i++) {
    const kx = x - halfWidth + 4 + i * ((halfWidth * 2 - 8) / 8);
    groundQuad(ctx, cam, kx, z0 + 8, kx + 4.5, z0 + 52, elev + 0.45, '#f2efe6');
  }
  // Yellow centreline dashes.
  for (let z = z0 + 120; z < z1 - 60; z += 84) {
    groundQuad(ctx, cam, x - 0.9, z, x + 0.9, z + 36, elev + 0.45, '#f2c94c');
  }
  // The big 36.
  const num = project(cam, x, elev + 0.5, z0 + 96);
  if (num) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(1, 0.42);
    text(ctx, RUNWAY.number, 0, 0, {
      font: `bold ${Math.max(10, 26 * num.scale)}px Verdana`, colour: 'rgba(242,239,230,0.92)',
    });
    ctx.restore();
  }
  // Edge lights with a warm halo.
  for (let z = z0; z <= z1; z += 58) {
    for (const side of [-1, 1]) {
      const p = project(cam, x + side * (halfWidth + 4), elev + 1.2, z);
      if (!p) continue;
      const r = clamp(1.5 * p.scale, 1.2, 5);
      ctx.fillStyle = 'rgba(255,205,110,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // PAPI: two white, two red, left of the touchdown zone.
  for (let i = 0; i < 4; i++) {
    const p = project(cam, x - halfWidth - 16 - i * 7, elev + 1.4, z0 + 150);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4040';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(1.6 * p.scale, 1.5, 6), 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  drawWindsock(ctx, cam, t);
}

function drawWindsock(ctx, cam, t) {
  const base = project(cam, WINDSOCK.x, WINDSOCK.y, WINDSOCK.z);
  const top = project(cam, WINDSOCK.x, WINDSOCK.y + 13, WINDSOCK.z);
  if (!base || !top || base.zc > 2600) return;
  ctx.strokeStyle = '#e8e4da';
  ctx.lineWidth = Math.max(1, 0.35 * base.scale);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const sway = Math.sin(t * 2.1) * 0.18;
  const len = 11 * top.scale;
  for (let i = 0; i < 4; i++) {
    const x0 = top.x + Math.cos(sway) * len * (i / 4);
    const y0 = top.y + Math.sin(sway) * len * (i / 4) + i * len * 0.02;
    const x1 = top.x + Math.cos(sway) * len * ((i + 1) / 4);
    const y1 = top.y + Math.sin(sway) * len * ((i + 1) / 4) + (i + 1) * len * 0.02;
    const w0 = (2.4 - i * 0.45) * top.scale;
    const w1 = (2.4 - (i + 1) * 0.45) * top.scale;
    poly(ctx, [
      { x: x0, y: y0 - w0 }, { x: x1, y: y1 - w1 },
      { x: x1, y: y1 + w1 }, { x: x0, y: y0 + w0 },
    ], i % 2 ? '#f2efe6' : '#f27d26');
  }
}

// ---------------------------------------------------------------- dressing

function drawPine(ctx, cam, tree) {
  const base = project(cam, tree.x, tree.y, tree.z);
  if (!base || base.zc > 2400) return;
  const s = tree.size * base.scale;
  if (s < 2) return;
  const lean = tree.lean * s;
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(base.x + lean, base.y - s * 0.34);
  ctx.stroke();
  const tiers = [[0.52, 0.20], [0.40, 0.48], [0.27, 0.74]];
  tiers.forEach(([halfW, lift], i) => {
    const green = ['#2e5d3a', '#35704a', '#3f8557'][i];
    poly(ctx, [
      { x: base.x + lean * lift - s * halfW, y: base.y - s * lift },
      { x: base.x + lean * lift + s * halfW, y: base.y - s * lift },
      { x: base.x + lean, y: base.y - s * (lift + 0.38) },
    ], green);
  });
}

function drawBox(ctx, cam, box, colours) {
  const { x, y, z, w, d, ht } = box;
  const corner = (sx, sy, sz) => project(cam, x + sx * w / 2, y + sy * ht, z + sz * d / 2);
  const c = {
    nwb: corner(-1, 0, -1), neb: corner(1, 0, -1), seb: corner(1, 0, 1), swb: corner(-1, 0, 1),
    nwt: corner(-1, 1, -1), net: corner(1, 1, -1), set: corner(1, 1, 1), swt: corner(-1, 1, 1),
  };
  if (Object.values(c).some((p) => !p)) return;
  const camX = cam.pos[0];
  const camZ = cam.pos[2];
  // Side faces first, then the roof, choosing the faces turned to camera.
  if (camZ < z) poly(ctx, [c.nwb, c.neb, c.net, c.nwt], colours.front);
  else poly(ctx, [c.seb, c.swb, c.swt, c.set], colours.front);
  if (camX < x) poly(ctx, [c.swb, c.nwb, c.nwt, c.swt], colours.side);
  else poly(ctx, [c.neb, c.seb, c.set, c.net], colours.side);
  poly(ctx, [c.nwt, c.net, c.set, c.swt], colours.roof);
  return c;
}

function drawDressing(ctx, cam) {
  const items = [];
  for (const tree of TREES) items.push({ kind: 'tree', obj: tree, z: tree.z });
  for (const house of HOUSES) items.push({ kind: 'house', obj: house, z: house.z });
  for (const b of BUILDINGS) items.push({ kind: 'building', obj: b, z: b.z });
  items.sort((a, b) => {
    const da = Math.hypot(a.obj.x - cam.pos[0], a.z - cam.pos[2]);
    const db = Math.hypot(b.obj.x - cam.pos[0], b.z - cam.pos[2]);
    return db - da;
  });
  for (const { kind, obj } of items) {
    const dist = Math.hypot(obj.x - cam.pos[0], obj.z - cam.pos[2]);
    if (kind === 'tree') {
      drawPine(ctx, cam, obj);
    } else if (kind === 'house') {
      if (dist > 3000) continue;
      const cream = obj.tone > 0.5 ? '#f4ead6' : '#efe0c8';
      drawBox(ctx, cam, obj, { front: cream, side: '#e2d2b4', roof: '#b5563c' });
    } else {
      if (dist > 3400) continue;
      if (obj.kind === 'tower') {
        drawBox(ctx, cam, { ...obj, ht: obj.ht - 9 },
          { front: '#e8e0d0', side: '#d8cdb6', roof: '#c9bda2' });
        drawBox(ctx, cam, { ...obj, y: obj.y + obj.ht - 9, ht: 9, w: obj.w + 6, d: obj.d + 6 },
          { front: '#7fd4e8', side: '#5fb8d4', roof: '#4a5a68' });
      } else if (obj.kind === 'hangar') {
        drawBox(ctx, cam, obj, { front: '#cbb894', side: '#b8a582', roof: '#8a7a62' });
      } else {
        drawBox(ctx, cam, obj, { front: '#d8c8a8', side: '#c4b28e', roof: '#9a6a4c' });
      }
    }
  }
}

// ---------------------------------------------------------------- rings

function drawRings(ctx, cam, game, t) {
  const order = RINGS.map((ring, i) => ({ ring, i, p: project(cam, ring.x, ring.y, ring.z) }))
    .filter(({ p }) => p)
    .sort((a, b) => b.p.zc - a.p.zc);
  for (const { ring, i, p } of order) {
    const isNext = i === game.nextRing;
    const done = game.ringsDone[i];
    if (!isNext && p.zc > (done ? 2400 : 2400)) continue;
    if (isNext && p.zc > 4200) continue;
    let colour = PALETTE.cyan;
    let alpha = 0.62 * clamp(1100 / p.zc, 0.3, 1);
    if (done) { colour = PALETTE.green; alpha = 0.4; }
    if (isNext) { colour = PALETTE.gold; alpha = 1; }

    // Gold light pillar under the next ring so it reads from far off.
    if (isNext && (game.phase === 'flying' || game.phase === 'title' || game.phase === 'paused')) {
      const groundY = Math.max(terrainHeight(ring.x, ring.z), 0);
      const foot = project(cam, ring.x, groundY, ring.z);
      const bottom = project(cam, ring.x, ring.y - RING_RADIUS, ring.z);
      if (foot && bottom) {
        const grad = ctx.createLinearGradient(0, bottom.y, 0, foot.y);
        grad.addColorStop(0, 'rgba(255,210,60,0.5)');
        grad.addColorStop(1, 'rgba(255,210,60,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(6 * p.scale, 2, 26);
        ctx.beginPath(); ctx.moveTo(bottom.x, bottom.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
      }
    }

    const pulse = isNext ? 1 + 0.16 * Math.sin(4.4 * t) : 1;
    const width = clamp(p.scale * 3.4, 1.6, 15) * pulse;
    const points = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      points.push(project(cam,
        ring.x + Math.cos(a) * RING_RADIUS,
        ring.y + Math.sin(a) * RING_RADIUS,
        ring.z));
    }
    if (points.some((q) => !q)) continue;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 26 : 12;
    ctx.beginPath();
    points.forEach((q, k) => (k === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1, width * 0.32);
    ctx.beginPath();
    points.forEach((q, k) => (k === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Foot lamps at the bottom of the ring.
    for (const side of [-1, 1]) {
      const lamp = project(cam, ring.x + side * RING_RADIUS * 0.72,
        ring.y - RING_RADIUS * 0.7, ring.z);
      if (!lamp) continue;
      ctx.fillStyle = colour;
      ctx.shadowColor = colour;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, clamp(1.8 * p.scale, 1.5, 6), 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    if (done) {
      const s = clamp(14 * p.scale, 6, 34);
      ctx.strokeStyle = PALETTE.green;
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.6, p.y);
      ctx.lineTo(p.x - s * 0.15, p.y + s * 0.5);
      ctx.lineTo(p.x + s * 0.65, p.y - s * 0.55);
      ctx.stroke();
    }

    if (isNext && game.phase === 'flying') {
      const dist = Math.round(Math.hypot(game.x - ring.x, game.y - ring.y, game.z - ring.z));
      const label = `RING ${i + 1} · ${dist} m`;
      ctx.font = 'bold 15px Verdana';
      const wLabel = ctx.measureText(label).width + 26;
      const lx = clamp(p.x - wLabel / 2, 8, W - wLabel - 8);
      const ly = clamp(p.y - RING_RADIUS * p.scale - 44, 76, H - 160);
      panel(ctx, lx, ly, wLabel, 30, 15);
      text(ctx, label, lx + wLabel / 2, ly + 15, {
        font: 'bold 15px Verdana', colour: PALETTE.gold,
      });
    }
  }
}

// ---------------------------------------------------------------- aircraft

function drawAircraft(ctx, game, t) {
  const cx = CX;
  const cy = 464 - game.pitch * 90;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(game.roll * 0.82);
  ctx.scale(0.92, 0.92);

  // Exhaust puffs trailing from the cowling.
  for (let i = 0; i < 5; i++) {
    const drift = ((t * 2.2 + i * 0.2) % 1);
    ctx.fillStyle = `rgba(240,235,225,${0.28 * (1 - drift)})`;
    ctx.beginPath();
    ctx.ellipse(-14 - drift * 30, 44 + drift * 52, 7 + drift * 16, 5 + drift * 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tailplane and scarlet fin (behind the fuselage from this angle).
  const tailGrad = ctx.createLinearGradient(-110, 0, 110, 0);
  tailGrad.addColorStop(0, PALETTE.scarlet);
  tailGrad.addColorStop(0.18, PALETTE.cream);
  tailGrad.addColorStop(0.82, PALETTE.cream);
  tailGrad.addColorStop(1, PALETTE.scarlet);
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(-112, 62); ctx.lineTo(-30, 48); ctx.lineTo(30, 48); ctx.lineTo(112, 62);
  ctx.lineTo(104, 78); ctx.lineTo(-104, 78);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.scarlet;
  ctx.beginPath();
  ctx.moveTo(-7, 58); ctx.lineTo(0, 6); ctx.lineTo(13, 14); ctx.lineTo(9, 58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(3, 30, 5, 0, Math.PI * 2); ctx.fill();

  // Main wing: cream with scarlet tips, aileron lines, SK-7 on both sides.
  const wingGrad = ctx.createLinearGradient(-218, 0, 218, 0);
  wingGrad.addColorStop(0, PALETTE.scarlet);
  wingGrad.addColorStop(0.14, '#f3e3c2');
  wingGrad.addColorStop(0.5, '#fff6e0');
  wingGrad.addColorStop(0.86, '#f3e3c2');
  wingGrad.addColorStop(1, PALETTE.scarlet);
  ctx.fillStyle = wingGrad;
  ctx.shadowColor = 'rgba(60,30,20,0.35)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(-218, -6);
  ctx.quadraticCurveTo(-120, -26, -34, -20);
  ctx.lineTo(34, -20);
  ctx.quadraticCurveTo(120, -26, 218, -6);
  ctx.lineTo(206, 22);
  ctx.quadraticCurveTo(110, 8, 30, 12);
  ctx.lineTo(-30, 12);
  ctx.quadraticCurveTo(-110, 8, -206, 22);
  ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(120,80,50,0.55)';
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 128, -14);
    ctx.quadraticCurveTo(side * 168, -10, side * 202, 2);
    ctx.stroke();
    text(ctx, 'SK-7', side * 150, 2, {
      font: 'bold 17px Verdana', colour: PALETTE.scarlet,
    });
  }

  // Fuselage with a scarlet spine stripe.
  const fuseGrad = ctx.createLinearGradient(-34, 0, 34, 0);
  fuseGrad.addColorStop(0, '#e6d3ae');
  fuseGrad.addColorStop(0.5, '#fff8e6');
  fuseGrad.addColorStop(1, '#e6d3ae');
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(-30, 66);
  ctx.quadraticCurveTo(-36, 6, -24, -44);
  ctx.quadraticCurveTo(-12, -72, 0, -74);
  ctx.quadraticCurveTo(12, -72, 24, -44);
  ctx.quadraticCurveTo(36, 6, 30, 66);
  ctx.quadraticCurveTo(0, 78, -30, 66);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.scarlet;
  ctx.beginPath();
  ctx.moveTo(-6, 68); ctx.lineTo(-4, -6); ctx.lineTo(4, -6); ctx.lineTo(6, 68);
  ctx.quadraticCurveTo(0, 72, -6, 68);
  ctx.closePath(); ctx.fill();

  // Glass canopy with a glint and the pilot's white-and-red helmet.
  const canopyGrad = ctx.createLinearGradient(-22, -58, 22, -8);
  canopyGrad.addColorStop(0, '#bfeaf2');
  canopyGrad.addColorStop(0.45, '#3d8fa8');
  canopyGrad.addColorStop(1, '#1d4e63');
  ctx.fillStyle = canopyGrad;
  ctx.beginPath();
  ctx.ellipse(0, -34, 21, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f0e6';
  ctx.beginPath(); ctx.arc(0, -30, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.scarlet;
  ctx.beginPath(); ctx.arc(0, -33, 10.5, Math.PI, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-4, -40, 13, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();

  // Cowling, prop blur and spinning blades with a yellow spinner.
  ctx.fillStyle = PALETTE.scarlet;
  ctx.beginPath();
  ctx.ellipse(0, -70, 25, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(50,44,40,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, -78, 86, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,44,0.75)';
  ctx.lineWidth = 5;
  const bladeAngle = t * 46;
  for (let i = 0; i < 2; i++) {
    const a = bladeAngle + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -80, -78 + Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * 80, -78 - Math.sin(a) * 11);
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(0, -78, 8, 0, Math.PI * 2); ctx.fill();

  // Navigation lights: red port, green starboard, white tail strobe.
  const nav = (x, y, colour) => {
    ctx.fillStyle = colour;
    ctx.shadowColor = colour;
    ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  };
  nav(-214, 2, '#ff4040');
  nav(214, 2, '#3dff7a');
  if (Math.sin(5.2 * t) > 0.55) nav(0, 74, '#ffffff');

  ctx.restore();
}

// ---------------------------------------------------------------- gauges

function drawGauge(ctx, cx, cy, r, label, value, min, max, display, dangerFrom = null) {
  ctx.fillStyle = '#141a24';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,179,71,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r - 9, 0, Math.PI * 2); ctx.stroke();

  for (let i = 0; i <= 10; i++) {
    const frac = i / 10;
    const a = ((135 + 270 * frac) * Math.PI) / 180;
    const v = min + (max - min) * frac;
    const danger = dangerFrom !== null && v >= dangerFrom;
    ctx.strokeStyle = danger ? '#ff5040' : '#f2e8d5';
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
    ctx.lineTo(cx + Math.cos(a) * (r - 19), cy + Math.sin(a) * (r - 19));
    ctx.stroke();
  }

  const frac = clamp((value - min) / (max - min), 0, 1);
  const a = ((135 + 270 * frac) * Math.PI) / 180;
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 3;
  ctx.shadowColor = PALETTE.amber;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.16, cy - Math.sin(a) * r * 0.16);
  ctx.lineTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f2e8d5';
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();

  text(ctx, label, cx, cy - r * 0.5, { font: `bold ${Math.max(7, r * 0.17)}px Verdana`, colour: '#cfe3ee' });
  text(ctx, display, cx, cy + r * 0.48, { font: `bold ${Math.max(10, r * 0.3)}px Verdana`, colour: '#ffe9b0' });
}

function gaugeSet(ctx, game, cy, r, gap) {
  const kt = knots(game.speed);
  const ft = feet(game.y);
  const hdg = headingDegrees(game.yaw);
  const vsFpm = game.verticalSpeed * 196.85;
  const centres = [CX - gap * 1.5, CX - gap * 0.5, CX + gap * 0.5, CX + gap * 1.5];
  drawGauge(ctx, centres[0], cy, r, 'AIRSPEED KT', kt, 0, 200, String(Math.round(kt)), 175);
  drawGauge(ctx, centres[1], cy, r, 'ALTITUDE FT', ft % 10000, 0, 10000, String(Math.round(ft)));
  drawGauge(ctx, centres[2], cy, r, 'HEADING', hdg, 0, 360, `${String(Math.round(hdg)).padStart(3, '0')}°`);
  drawGauge(ctx, centres[3], cy, r, 'VERT FT/MIN', vsFpm, -2000, 2000,
    `${vsFpm >= 0 ? '+' : ''}${Math.round(vsFpm)}`);
}

function drawInstrumentStrip(ctx, game) {
  panel(ctx, 238, 622, 804, 98, 16);
  gaugeSet(ctx, game, 671, 40, 132);
  // Throttle bar and G meter on the left.
  text(ctx, 'THROTTLE', 300, 646, { font: 'bold 11px Verdana', colour: '#cfe3ee' });
  roundRect(ctx, 258, 656, 84, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  roundRect(ctx, 258, 656, 84 * game.throttle, 12, 6);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  text(ctx, `G ${game.gForce.toFixed(1)}`, 300, 692, { font: 'bold 14px Verdana', colour: '#ffe9b0' });
  text(ctx, 'C COCKPIT', 972, 652, { font: 'bold 12px Verdana', colour: '#cfe3ee' });
  text(ctx, 'M SOUND', 972, 680, { font: 'bold 12px Verdana', colour: '#cfe3ee' });
}

function drawCockpit(ctx, game, t) {
  // Windshield pillars.
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(side < 0 ? 0 : W, 0, side < 0 ? 190 : W - 190, 0);
    grad.addColorStop(0, '#10151f');
    grad.addColorStop(1, 'rgba(16,21,31,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (side < 0) {
      ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(230, H); ctx.lineTo(0, H);
    } else {
      ctx.moveTo(W, 0); ctx.lineTo(W - 150, 0); ctx.lineTo(W - 230, H); ctx.lineTo(W, H);
    }
    ctx.closePath(); ctx.fill();
  }
  // Scarlet cowling hump with its yellow stripe and the prop blur.
  ctx.fillStyle = PALETTE.scarlet;
  ctx.beginPath();
  ctx.moveTo(430, 560);
  ctx.quadraticCurveTo(500, 498, CX, 498);
  ctx.quadraticCurveTo(780, 498, 850, 560);
  ctx.lineTo(850, 600); ctx.lineTo(430, 600);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.moveTo(612, 492); ctx.lineTo(668, 492); ctx.lineTo(660, 560); ctx.lineTo(620, 560);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(50,44,40,0.30)';
  ctx.beginPath();
  ctx.ellipse(CX, 508, 138, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,44,0.7)';
  ctx.lineWidth = 6;
  const a = t * 46;
  ctx.beginPath();
  ctx.moveTo(CX - Math.cos(a) * 132, 508 + Math.sin(a) * 15);
  ctx.lineTo(CX + Math.cos(a) * 132, 508 - Math.sin(a) * 15);
  ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(CX, 508, 10, 0, Math.PI * 2); ctx.fill();

  // The panel itself, curving up from the bottom of the frame.
  const panelGrad = ctx.createLinearGradient(0, 512, 0, H);
  panelGrad.addColorStop(0, '#232c3c');
  panelGrad.addColorStop(1, '#11161f');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(120, H);
  ctx.lineTo(190, 548);
  ctx.quadraticCurveTo(CX, 512, W - 190, 548);
  ctx.lineTo(W - 120, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(190, 548);
  ctx.quadraticCurveTo(CX, 512, W - 190, 548);
  ctx.stroke();

  text(ctx, 'KESTREL SK-7', CX, 578, { font: 'bold 17px Georgia', colour: PALETTE.gold, glow: 6 });
  gaugeSet(ctx, game, 640, 46, 148);

  // Yoke, turning with the bank.
  ctx.save();
  ctx.translate(CX, 700);
  ctx.rotate(game.roll * 0.75);
  ctx.strokeStyle = '#0c0f14';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(0, 26, 52, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  ctx.strokeStyle = '#39445a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 26, 52, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- HUD

function drawHeadingTape(ctx, game) {
  panel(ctx, 440, 14, 400, 54, 12);
  const hdg = headingDegrees(game.yaw);
  ctx.save();
  roundRect(ctx, 448, 18, 384, 46, 9);
  ctx.clip();
  const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let deg = Math.floor((hdg - 70) / 10) * 10; deg <= hdg + 70; deg += 10) {
    const wrapped = ((deg % 360) + 360) % 360;
    const x = CX + (deg - hdg) * 3.1;
    const major = wrapped % 30 === 0;
    ctx.strokeStyle = major ? '#ffe9b0' : 'rgba(220,232,240,0.6)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 22);
    ctx.lineTo(x, major ? 38 : 32);
    ctx.stroke();
    if (major) {
      text(ctx, names[wrapped] ?? String(wrapped / 10), x, 52, {
        font: 'bold 14px Verdana', colour: names[wrapped] ? PALETTE.gold : '#dbe7ef',
      });
    }
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(CX - 8, 14); ctx.lineTo(CX + 8, 14); ctx.lineTo(CX, 26);
  ctx.closePath(); ctx.fill();
  text(ctx, `HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, CX, 84, {
    font: 'bold 15px Verdana', colour: '#ffe9b0', glow: 5,
  });
}

function drawHud(ctx, cam, game, t) {
  drawHeadingTape(ctx, game);
  const ft = feet(game.y);
  const aglFt = feet(game.y - Math.max(terrainHeight(game.x, game.z), 0));
  const kt = knots(game.speed);

  panel(ctx, 18, 14, 196, 86);
  text(ctx, 'ALTITUDE', 116, 36, { font: 'bold 12px Verdana', colour: '#cfe3ee' });
  text(ctx, `${Math.round(ft)} ft`, 116, 62, { font: 'bold 30px Verdana', colour: '#ffffff' });
  text(ctx, `AGL ${Math.max(0, Math.round(aglFt))} ft`, 116, 86, {
    font: 'bold 14px Verdana', colour: aglFt < 160 ? '#ff6a5e' : '#9fd8a8',
  });

  panel(ctx, W - 214, 14, 196, 86);
  text(ctx, 'AIRSPEED', W - 116, 36, { font: 'bold 12px Verdana', colour: '#cfe3ee' });
  text(ctx, `${Math.round(kt)} kt`, W - 116, 62, {
    font: 'bold 30px Verdana', colour: game.stalled ? '#ff6a5e' : '#ffffff',
  });
  roundRect(ctx, W - 190, 80, 148, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  roundRect(ctx, W - 190, 80, 148 * game.throttle, 10, 5);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();

  panel(ctx, 18, 112, 196, 104);
  text(ctx, 'SCORE', 66, 134, { font: 'bold 12px Verdana', colour: '#cfe3ee', align: 'left' });
  text(ctx, `⏱ ${formatClock(game.timeLeft)}`, 196, 134, {
    font: 'bold 16px Verdana', colour: game.timeLeft < 30 ? '#ff6a5e' : '#ffe9b0', align: 'right',
  });
  text(ctx, String(game.score), 36, 166, {
    font: 'bold 32px Verdana', colour: PALETTE.gold, align: 'left', glow: 6,
  });
  text(ctx, `RINGS ${game.ringsFlown}/12`, 36, 196, {
    font: 'bold 14px Verdana', colour: '#dbe7ef', align: 'left',
  });
  for (let i = 0; i < 12; i++) {
    const dx = 128 + (i % 6) * 15;
    const dy = 188 + Math.floor(i / 6) * 15;
    ctx.fillStyle = game.ringsDone[i] ? PALETTE.green
      : i === game.nextRing ? PALETTE.gold : 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.arc(dx, dy, 5, 0, Math.PI * 2); ctx.fill();
  }

  if (game.courseComplete && game.phase === 'flying') {
    panel(ctx, W - 276, 112, 258, 62);
    text(ctx, 'LAND ON RWY 36', W - 147, 134, { font: 'bold 17px Verdana', colour: PALETTE.gold });
    text(ctx, 'slow · level · gentle', W - 147, 158, { font: '13px Verdana', colour: '#dbe7ef' });
  }

  // Arrow marker toward the next ring, clamped to the screen edges.
  const ring = RINGS[game.nextRing];
  if (ring && game.phase === 'flying') {
    const p = project(cam, ring.x, ring.y, ring.z);
    const behind = !p;
    let mx = p ? p.x : CX;
    let my = p ? p.y : 140;
    const offscreen = behind || mx < 40 || mx > W - 40 || my < 110 || my > H - 150;
    if (offscreen) {
      const angle = Math.atan2(my - CY, mx - CX);
      mx = clamp(mx, 52, W - 52);
      my = clamp(my, 122, H - 162);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(behind ? Math.PI / 2 : angle);
      ctx.fillStyle = PALETTE.gold;
      ctx.shadowColor = PALETTE.gold;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(18, 0); ctx.lineTo(-10, -11); ctx.lineTo(-4, 0); ctx.lineTo(-10, 11);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  if (game.message && game.elapsed < game.messageUntil && game.phase === 'flying') {
    ctx.font = 'bold 19px Verdana';
    const wMsg = ctx.measureText(game.message).width + 44;
    panel(ctx, CX - wMsg / 2, 104, wMsg, 42, 21);
    text(ctx, game.message, CX, 125, { font: 'bold 19px Verdana', colour: '#fff3d6' });
  }

  if (game.stalled && game.phase === 'flying' && Math.sin(t * 9) > -0.2) {
    text(ctx, '⚠ STALL ⚠', CX, 196, {
      font: 'bold 34px Verdana', colour: '#ff5040', glow: 16,
    });
  }

  if (game.camera === 'chase' && game.phase === 'flying') {
    text(ctx, '←→ bank · ↑↓ pitch · Shift/Ctrl throttle · Space boost', 18, H - 18, {
      font: '12px Verdana', colour: 'rgba(255,243,214,0.85)', align: 'left',
    });
    text(ctx, 'C cockpit · P pause · R restart · M mute', W - 18, H - 18, {
      font: '12px Verdana', colour: 'rgba(255,243,214,0.85)', align: 'right',
    });
  }
}

// ---------------------------------------------------------------- overlays

function drawButton(ctx, button, label) {
  const grad = ctx.createLinearGradient(0, button.y, 0, button.y + button.h);
  grad.addColorStop(0, '#ffb347');
  grad.addColorStop(1, '#e86a2a');
  roundRect(ctx, button.x, button.y, button.w, button.h, 14);
  ctx.fillStyle = grad;
  ctx.shadowColor = 'rgba(232,106,42,0.65)';
  ctx.shadowBlur = 22;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,240,210,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, button.x + button.w / 2, button.y + button.h / 2 + 1, {
    font: 'bold 24px Verdana', colour: '#fff8ec',
  });
}

function drawTitle(ctx) {
  text(ctx, '✦ TWELVE RINGS · ONE SUNSET · ONE RUNWAY ✦', CX, 74, {
    font: 'bold 17px Verdana', colour: '#ffe9b0', glow: 8,
  });
  text(ctx, 'GOLDEN CANYON', CX, 158, {
    font: 'bold 92px Georgia', colour: '#fff3d6', glow: 26,
  });
  text(ctx, 'R U N', CX, 212, { font: 'bold 44px Georgia', colour: PALETTE.amber, glow: 14 });

  panel(ctx, 330, 238, 620, 118, 16);
  text(ctx, 'Fly the Kestrel SK-7 down the canyon at golden hour.', CX, 272, {
    font: '18px Verdana', colour: '#f4ead6',
  });
  text(ctx, 'Thread all twelve glowing rings in order, then land', CX, 300, {
    font: '18px Verdana', colour: '#f4ead6',
  });
  text(ctx, 'on runway 36 before the four-minute light runs out.', CX, 328, {
    font: '18px Verdana', colour: '#f4ead6',
  });

  panel(ctx, 250, 486, 780, 88, 16);
  text(ctx, '← → / A D bank      ↑ ↓ / W S pitch      Shift / Ctrl throttle      Space boost', CX, 516, {
    font: 'bold 16px Verdana', colour: '#dbe7ef',
  });
  text(ctx, 'C cockpit view      P pause      R restart      M mute      or steer with the mouse', CX, 546, {
    font: '16px Verdana', colour: '#dbe7ef',
  });

  drawButton(ctx, TITLE_BUTTON, '✈  TAKE OFF');
}

function drawEnd(ctx, game) {
  const won = game.phase === 'landed';
  ctx.fillStyle = won ? 'rgba(16,52,34,0.42)' : 'rgba(64,18,16,0.46)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 400, 104, 480, 452, 20);
  text(ctx, won ? `★ ${game.endTitle} ★` : game.endTitle, CX, 168, {
    font: 'bold 33px Georgia', colour: won ? PALETTE.gold : '#ff7a6a', glow: 14,
  });
  text(ctx, game.endReason, CX, 212, { font: '16px Verdana', colour: '#f4ead6' });

  const rows = [
    ['Rings flown', `${game.ringsFlown} / 12`],
    ['Time remaining', formatClock(game.timeLeft)],
    ['Landing', game.landingGrade || '—'],
    ['Final score', String(game.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = 262 + i * 40;
    text(ctx, label, 612, y, { font: '16px Verdana', colour: '#cfe3ee', align: 'right' });
    text(ctx, value, 636, y, {
      font: 'bold 19px Verdana', colour: i === 3 ? PALETTE.gold : '#ffffff', align: 'left',
    });
  });
  text(ctx, won
    ? 'The village lights come on below. Tea, then bed.'
    : 'The canyon keeps the sunset. You keep the lesson.', CX, 448, {
    font: 'italic 16px Georgia', colour: '#ffe9b0',
  });
  drawButton(ctx, END_BUTTON, 'FLY AGAIN');
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(10,14,24,0.5)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', CX, CY - 20, { font: 'bold 54px Georgia', colour: '#fff3d6', glow: 18 });
  text(ctx, 'Press P or Esc to keep flying', CX, CY + 34, {
    font: '17px Verdana', colour: '#dbe7ef',
  });
}

// ---------------------------------------------------------------- scene

export function drawScene(ctx, game, t) {
  const cam = makeCamera(game);
  drawSky(ctx, cam, game, t);
  drawTerrain(ctx, cam);
  drawRunway(ctx, cam, t);
  drawDressing(ctx, cam);
  drawRings(ctx, cam, game, t);

  if (game.camera === 'cockpit' && game.phase !== 'title') {
    drawCockpit(ctx, game, t);
  } else {
    drawAircraft(ctx, game, t);
    if (game.phase === 'flying' || game.phase === 'paused') drawInstrumentStrip(ctx, game);
  }

  if (game.phase === 'title') {
    drawTitle(ctx);
  } else if (game.phase === 'landed' || game.phase === 'crashed' || game.phase === 'timeout') {
    drawHud(ctx, cam, game, t);
    drawEnd(ctx, game);
  } else {
    drawHud(ctx, cam, game, t);
    if (game.phase === 'paused') drawPause(ctx);
  }
}
