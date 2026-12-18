// Renderer for Golden Canyon Run: a small software 3-D pipeline on canvas.
// Terrain mesh, sea, rings, runway, village and airfield are projected
// from the aeroplane's own attitude; the Kestrel, cockpit and HUD are
// drawn over the top. No images, no library — every pixel is procedural.
import { W, H, FOCAL, RINGS, RUNWAY, RING_RADIUS, PALETTE as P, clamp, lerp, hash2, headingDeg, knots, feet } from './config.js';
import { terrainHeight, terrainColour, TREES, HOUSES, CLOUDS, BUILDINGS, WINDSOCK, valleyCentre } from './world.js';

export const TITLE_BUTTON = { x: 490, y: 596, w: 300, h: 58 };
export const END_BUTTON = { x: 530, y: 472, w: 220, h: 52 };

const SUN_DIR = (() => { const v = [-0.52, 0.16, 0.84]; const l = Math.hypot(...v); return v.map((c) => c / l); })();

// Camera basis from yaw/pitch/roll, plus the camera position per view.
function makeCamera(game) {
  const { yaw, pitch, roll } = game;
  const cp = Math.cos(pitch);
  const f = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
  const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const u0 = [f[1] * r0[2] - f[2] * r0[1], f[2] * r0[0] - f[0] * r0[2], f[0] * r0[1] - f[1] * r0[0]];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r = r0.map((c, i) => c * cr - u0[i] * sr);
  const u = u0.map((c, i) => c * cr + r0[i] * sr);
  const back = game.camera === 'cockpit' ? -3 : 30;
  const lift = game.camera === 'cockpit' ? 2.4 : 8.5;
  const pos = [game.pos.x - f[0] * back + u0[0] * lift,
               game.pos.y - f[1] * back + u0[1] * lift,
               game.pos.z - f[2] * back + u0[2] * lift];
  return { f, r, u, pos, yaw };
}

function project(cam, x, y, z) {
  const vx = x - cam.pos[0], vy = y - cam.pos[1], vz = z - cam.pos[2];
  const xc = vx * cam.r[0] + vy * cam.r[1] + vz * cam.r[2];
  const yc = vx * cam.u[0] + vy * cam.u[1] + vz * cam.u[2];
  const zc = vx * cam.f[0] + vy * cam.f[1] + vz * cam.f[2];
  if (zc < 4) return null;
  return { x: W / 2 + (xc / zc) * FOCAL, y: H / 2 - (yc / zc) * FOCAL, z: zc, s: FOCAL / zc };
}

const fog = (rgb, dist) => {
  const t = clamp((dist - 700) / 3400, 0, 0.82);
  const haze = [232, 176, 126];
  return `rgb(${rgb.map((c, i) => Math.round(lerp(c, haze[i], t))).join(',')})`;
};

function drawSky(ctx, cam, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, P.skyTop); g.addColorStop(0.42, P.skyMid);
  g.addColorStop(0.68, P.skyLow); g.addColorStop(0.8, P.horizon);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Sun low over the sea, with a warm halo.
  const sun = project(cam, cam.pos[0] + SUN_DIR[0] * 5000,
    cam.pos[1] + SUN_DIR[1] * 5000, cam.pos[2] + SUN_DIR[2] * 5000);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 260);
    halo.addColorStop(0, 'rgba(255,243,196,0.95)');
    halo.addColorStop(0.18, 'rgba(255,205,120,0.55)');
    halo.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = halo; ctx.fillRect(sun.x - 260, sun.y - 260, 520, 520);
    ctx.fillStyle = P.sun;
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, Math.PI * 2); ctx.fill();
  }
  // Early stars up high, fading into the dusk.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 70; i++) {
    const x = hash2(i, 7) * W, y = hash2(i, 13) * 190;
    ctx.globalAlpha = 0.25 + 0.6 * hash2(i, 21) * (1 - y / 220);
    ctx.fillRect(x, y, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;
  // Clouds: pink-lit billboards, far ones first.
  const clouds = CLOUDS.map((c) => ({ c, p: project(cam, c.x, c.y, c.z) }))
    .filter((o) => o.p && o.p.z < 6000).sort((a, b) => b.p.z - a.p.z);
  for (const { c, p } of clouds) {
    const w = c.s * p.s * 1.15, h = w * 0.24;
    if (w < 8) continue;
    ctx.fillStyle = c.tone > 0.5 ? 'rgba(255,214,190,0.66)' : 'rgba(240,196,205,0.60)';
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * w * 0.19, oy = Math.sin(k * 2.1 + c.tone * 9) * h * 0.32;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, w * (0.30 - Math.abs(k - 2) * 0.045), h * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,240,220,0.85)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y - h * 0.28, w * 0.34, h * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  // A skein of birds crossing the light.
  ctx.strokeStyle = 'rgba(40,36,54,0.8)'; ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const bx = 240 + i * 46 + Math.sin(t * 0.3 + i) * 8, by = 150 + Math.abs(i - 3) * 13;
    const flap = Math.sin(t * 6 + i * 1.3) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by - flap); ctx.quadraticCurveTo(bx, by + 3, bx, by);
    ctx.quadraticCurveTo(bx, by + 3, bx + 11, by - flap); ctx.stroke();
  }
}

// Terrain as a camera-relative mesh: exponential rows ahead of the nose,
// lateral span growing with distance, quads painted far to near.
function drawTerrain(ctx, cam, game, t) {
  const fH = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
  const rH = [Math.cos(cam.yaw), -Math.sin(cam.yaw)];
  const ROWS = 44, COLS = 36;
  const grid = [];
  for (let i = 0; i <= ROWS; i++) {
    const d = 14 * Math.pow(1.155, i);                    // 14 m … ~4.6 km
    const half = d * 1.45 + 90;
    const row = [];
    for (let j = 0; j <= COLS; j++) {
      const lat = (j / COLS * 2 - 1) * half;
      const x = cam.pos[0] + fH[0] * d + rH[0] * lat;
      const z = cam.pos[2] + fH[1] * d + rH[1] * lat;
      const h = terrainHeight(x, z);
      row.push({ x, z, h, p: project(cam, x, Math.max(h, 0), z), d });
    }
    grid.push(row);
  }
  for (let i = ROWS - 1; i >= 0; i--) {
    for (let j = 0; j < COLS; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], e = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !e.p) continue;
      const h = (a.h + b.h + c.h + e.h) / 4;
      const slope = Math.abs(b.h - a.h) / Math.max(8, Math.abs(b.x - a.x) + Math.abs(b.z - a.z))
        + Math.abs(e.h - a.h) / Math.max(8, e.d - a.d);
      const sunFace = clamp(0.5 + (a.h - b.h) * 0.012, 0, 1);
      let rgb = terrainColour(a.x, a.z, h, slope, sunFace);
      if (h < 1.2 && hash2(Math.floor(a.x / 60), Math.floor(a.z / 60) + Math.floor(t * 2)) > 0.86) {
        rgb = [126, 199, 214];                            // sun glitter on the sea
      }
      ctx.fillStyle = fog(rgb, a.d);
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(e.p.x, e.p.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

function quad(ctx, cam, pts, fill) {
  const ps = pts.map(([x, y, z]) => project(cam, x, y, z));
  if (ps.some((p) => !p)) return null;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
  return ps;
}

function drawRunway(ctx, cam, t) {
  const { x, z0, z1, halfWidth: hw, elev } = RUNWAY;
  const y = elev + 0.4;
  quad(ctx, cam, [[x - hw - 9, y, z0 - 30], [x + hw + 9, y, z0 - 30],
    [x + hw + 9, y, z1 + 30], [x - hw - 9, y, z1 + 30]], '#6d6a5e');       // apron
  quad(ctx, cam, [[x - hw, y + 0.2, z0], [x + hw, y + 0.2, z0],
    [x + hw, y + 0.2, z1], [x - hw, y + 0.2, z1]], '#33373d');             // asphalt
  for (const side of [-1, 1]) {                                             // edge lines
    quad(ctx, cam, [[x + side * (hw - 2.4), y + 0.4, z0], [x + side * (hw - 0.8), y + 0.4, z0],
      [x + side * (hw - 0.8), y + 0.4, z1], [x + side * (hw - 2.4), y + 0.4, z1]], '#f5efdc');
  }
  for (let i = 0; i < 8; i++) {                                             // threshold piano keys
    const sx = x - hw + 5 + i * ((hw * 2 - 10) / 8);
    quad(ctx, cam, [[sx, y + 0.4, z0 + 8], [sx + 4.4, y + 0.4, z0 + 8],
      [sx + 4.4, y + 0.4, z0 + 52], [sx, y + 0.4, z0 + 52]], '#f5efdc');
  }
  for (let z = z0 + 90; z < z1 - 60; z += 84) {                             // centreline
    quad(ctx, cam, [[x - 1.1, y + 0.4, z], [x + 1.1, y + 0.4, z],
      [x + 1.1, y + 0.4, z + 42], [x - 1.1, y + 0.4, z + 42]], '#ffd23c');
  }
  // Runway number, readable on approach.
  const num = project(cam, x, y + 1, z0 + 96);
  if (num && num.z < 2400) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(clamp(num.s * 1.15, 0.1, 2.6), clamp(num.s * 0.42, 0.05, 1));
    ctx.fillStyle = 'rgba(245,239,220,0.92)';
    ctx.font = 'bold 44px Verdana, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // Edge lights and PAPI, lit for the dusk arrival.
  for (let z = z0; z <= z1; z += 58) {
    for (const side of [-1, 1]) {
      const p = project(cam, x + side * (hw + 4), y + 1.6, z);
      if (!p || p.z > 3200) continue;
      ctx.fillStyle = 'rgba(255,214,120,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 2.6, 1.5, 9), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 1.1, 0.8, 3.6), 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = project(cam, x - hw - 14 - i * 5, y + 1.8, z0 + 170);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4b3e';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 1.5, 1, 5), 0, Math.PI * 2); ctx.fill();
  }
  // Windsock, streaming in the evening breeze.
  const base = project(cam, WINDSOCK.x, WINDSOCK.h, WINDSOCK.z);
  const top = project(cam, WINDSOCK.x, WINDSOCK.h + 13, WINDSOCK.z);
  if (base && top && base.z < 2200) {
    ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = Math.max(1.4, base.s);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const wave = Math.sin(t * 5) * 3 * top.s;
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + 17 * top.s, top.y + 2.4 * top.s + wave);
    ctx.lineTo(top.x + 17 * top.s, top.y + 5.4 * top.s + wave);
    ctx.lineTo(top.x, top.y + 4.4 * top.s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6e3';
    ctx.fillRect(top.x + 6 * top.s, top.y + 1.2 * top.s + wave * 0.5, 4.5 * top.s, 3.6 * top.s);
  }
}

// A lit box (hangar, house, tower) from its footprint and height.
function drawBox(ctx, cam, b, wall, roof) {
  const y0 = b.h, y1 = b.h + b.ht;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    .map(([sx, sz]) => [b.x + sx * b.w / 2, b.z + sz * b.d / 2]);
  const top = corners.map(([x, z]) => project(cam, x, y1, z));
  const bot = corners.map(([x, z]) => project(cam, x, y0, z));
  if (top.some((p) => !p) || bot.some((p) => !p)) return;
  const faces = [[0, 1], [1, 2], [2, 3], [3, 0]]
    .map(([i, j]) => ({ i, j, z: (top[i].z + top[j].z) / 2 }))
    .sort((a, b2) => b2.z - a.z);
  for (const { i, j } of faces.slice(0, 3)) {
    ctx.fillStyle = wall;
    ctx.beginPath();
    ctx.moveTo(bot[i].x, bot[i].y); ctx.lineTo(bot[j].x, bot[j].y);
    ctx.lineTo(top[j].x, top[j].y); ctx.lineTo(top[i].x, top[i].y);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = roof;
  ctx.beginPath();
  top.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
  return top;
}

function drawSetDressing(ctx, cam, t) {
  const items = [];
  for (const tree of TREES) {
    const p = project(cam, tree.x, tree.h, tree.z);
    if (p && p.z < 2400) items.push({ z: p.z, draw: () => drawTree(ctx, p, tree) });
  }
  for (const house of HOUSES) {
    const p = project(cam, house.x, house.h, house.z);
    if (p && p.z < 3000) items.push({
      z: p.z,
      draw: () => drawBox(ctx, cam, house, '#f2e7d3', house.roof > 0.5 ? '#b5502f' : '#8a4a3a'),
    });
  }
  for (const b of BUILDINGS) {
    const p = project(cam, b.x, b.h, b.z);
    if (!p || p.z > 3400) continue;
    items.push({
      z: p.z,
      draw: () => {
        if (b.kind === 'tower') {
          drawBox(ctx, cam, { ...b, ht: b.ht - 9 }, '#d8cfba', '#5a6a72');
          drawBox(ctx, cam, { ...b, w: b.w + 7, d: b.d + 7, h: b.h + b.ht - 9, ht: 9 },
            '#9fe8f2', '#33424c');
        } else if (b.kind === 'hangar') {
          drawBox(ctx, cam, b, '#c8b490', '#7a4a34');
          const door = project(cam, b.x + b.w / 2, b.h + b.ht * 0.42, b.z);
          if (door) {
            ctx.fillStyle = '#4a4238';
            ctx.fillRect(door.x - 3 * door.s, door.y - b.ht * 0.42 * door.s,
              6 * door.s, b.ht * 0.84 * door.s);
          }
        } else drawBox(ctx, cam, b, '#e3d5b8', '#96503a');
      },
    });
  }
  items.sort((a, b) => b.z - a.z).forEach((item) => item.draw());
}

function drawTree(ctx, p, tree) {
  const h = tree.s * p.s;
  if (h < 2) return;
  ctx.fillStyle = '#5a4030';
  ctx.fillRect(p.x - h * 0.035, p.y - h * 0.22, h * 0.07, h * 0.22);
  const greens = ['#2e5d33', '#3a6e3a', '#477a3e'];
  for (let tier = 0; tier < 3; tier++) {
    const w = h * (0.46 - tier * 0.11), yBase = p.y - h * (0.16 + tier * 0.26);
    ctx.fillStyle = greens[Math.min(2, tier + (tree.tone > 0.6 ? 1 : 0))];
    ctx.beginPath();
    ctx.moveTo(p.x - w / 2, yBase); ctx.lineTo(p.x + w / 2, yBase);
    ctx.lineTo(p.x, yBase - h * 0.42); ctx.closePath(); ctx.fill();
  }
}

function drawRings(ctx, cam, game, t) {
  const order = RINGS.map((ring, i) => ({ ring, i, p: project(cam, ring.x, ring.y, ring.z) }))
    .filter((o) => o.p && o.p.z < (o.i === game.nextRing ? 4200 : 2400)).sort((a, b) => b.p.z - a.p.z);
  for (const { ring, i, p } of order) {
    const done = game.ringsDone[i];
    const isNext = i === game.nextRing && (game.phase === 'flying' || game.phase === 'title');
    const colour = done ? P.ringDone : isNext ? P.ringNext : P.ringIdle;
    // Light pillar so the next gate reads from far down the valley.
    if (isNext) {
      const groundY = Math.max(0, terrainHeight(ring.x, ring.z));
      const foot = project(cam, ring.x, groundY, ring.z);
      if (foot) {
        const grad = ctx.createLinearGradient(0, p.y, 0, foot.y);
        grad.addColorStop(0, 'rgba(255,210,60,0.34)');
        grad.addColorStop(1, 'rgba(255,210,60,0)');
        ctx.fillStyle = grad;
        const w = clamp(p.s * 7, 2, 26);
        ctx.fillRect(p.x - w / 2, p.y, w, foot.y - p.y);
      }
    }
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      pts.push(project(cam, ring.x + Math.cos(a) * RING_RADIUS,
        ring.y + Math.sin(a) * RING_RADIUS, ring.z));
    }
    if (pts.some((q) => !q)) continue;
    const pulse = isNext ? 1 + Math.sin(t * 4.4) * 0.16 : 1;
    ctx.save();
    ctx.globalAlpha = (done ? 0.4 : isNext ? 1 : 0.62) * clamp(1100 / p.z, 0.3, 1);
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp(p.s * 3.4, 1.6, 15) * pulse;
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 22 : 9;
    ctx.beginPath();
    pts.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = clamp(p.s * 1.1, 0.7, 4.5);
    ctx.beginPath();
    pts.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.stroke();
    // Gate posts with lamps at the ring's feet.
    for (const side of [-1, 1]) {
      const foot = project(cam, ring.x + side * RING_RADIUS, ring.y - RING_RADIUS, ring.z);
      if (foot) {
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(foot.x, foot.y, clamp(p.s * 2.2, 1.4, 8), 0, Math.PI * 2); ctx.fill();
      }
    }
    if (done) {
      ctx.strokeStyle = P.ringDone; ctx.lineWidth = clamp(p.s * 3, 1.6, 9);
      ctx.beginPath();
      ctx.moveTo(p.x - 13 * p.s, p.y); ctx.lineTo(p.x - 4 * p.s, p.y + 10 * p.s);
      ctx.lineTo(p.x + 15 * p.s, p.y - 13 * p.s); ctx.stroke();
    }
    ctx.restore();
    if (isNext && game.phase === 'flying' && p.z < 2600) {
      ctx.font = 'bold 17px Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,16,4,0.55)';
      const label = `RING ${i + 1} · ${Math.round(p.z)} m`;
      const w = ctx.measureText(label).width + 22;
      ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - RING_RADIUS * p.s - 44, w, 27, 8); ctx.fill();
      ctx.fillStyle = P.ringNext;
      ctx.fillText(label, p.x, p.y - RING_RADIUS * p.s - 25);
    }
  }
}

// The Kestrel SK-7 from chase view: cream and scarlet, glass canopy,
// blurred propeller, blinking navigation lights, registration on the wing.
function drawAircraft(ctx, game, t) {
  const cx = W / 2, cy = 464 - game.pitch * 90;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(game.roll * 0.82);
  const s = 0.92;
  ctx.scale(s, s);
  // Exhaust shimmer trailing from the cowling.
  ctx.fillStyle = 'rgba(255,240,220,0.16)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(Math.sin(t * 9 + i * 2) * 4, 96 + i * 17, 9 + i * 6, 13 + i * 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Main wing with scarlet tips and aileron lines.
  const wing = ctx.createLinearGradient(-215, 0, 215, 0);
  wing.addColorStop(0, '#c93a2e'); wing.addColorStop(0.16, '#f4ead2');
  wing.addColorStop(0.5, '#fff6e3'); wing.addColorStop(0.84, '#f4ead2');
  wing.addColorStop(1, '#c93a2e');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-218, 26); ctx.quadraticCurveTo(-120, -2, -34, -8);
  ctx.lineTo(34, -8); ctx.quadraticCurveTo(120, -2, 218, 26);
  ctx.quadraticCurveTo(120, 34, 34, 30); ctx.lineTo(-34, 30);
  ctx.quadraticCurveTo(-120, 34, -218, 26);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,40,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.strokeStyle = 'rgba(120,80,50,0.55)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 118, 4); ctx.quadraticCurveTo(side * 168, 12, side * 206, 24);
    ctx.moveTo(side * 118, 4); ctx.lineTo(side * 116, 28);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a2a20';
  ctx.font = 'bold 17px Verdana, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SK-7', -152, 24);
  ctx.fillText('SK-7', 152, 24);
  // Tailplane and fin.
  ctx.fillStyle = '#e9dcbe';
  ctx.beginPath();
  ctx.moveTo(-86, 108); ctx.quadraticCurveTo(0, 92, 86, 108);
  ctx.quadraticCurveTo(0, 122, -86, 108); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c93a2e';
  ctx.beginPath();
  ctx.moveTo(-7, 118); ctx.quadraticCurveTo(-4, 58, 0, 46);
  ctx.quadraticCurveTo(5, 58, 8, 118); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff6e3';
  ctx.beginPath(); ctx.arc(0, 74, 5.5, 0, Math.PI * 2); ctx.fill();
  // Fuselage: scarlet spine over cream, tapering to the tail.
  const body = ctx.createLinearGradient(-36, 0, 36, 0);
  body.addColorStop(0, '#a89a7c'); body.addColorStop(0.32, '#fff6e3');
  body.addColorStop(0.55, '#f7ecd2'); body.addColorStop(1, '#9a8a6c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -128);
  ctx.quadraticCurveTo(30, -112, 34, -52);
  ctx.quadraticCurveTo(34, 26, 17, 96);
  ctx.quadraticCurveTo(10, 124, 0, 128);
  ctx.quadraticCurveTo(-10, 124, -17, 96);
  ctx.quadraticCurveTo(-34, 26, -34, -52);
  ctx.quadraticCurveTo(-30, -112, 0, -128);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c93a2e';
  ctx.beginPath();
  ctx.moveTo(0, -128); ctx.quadraticCurveTo(13, -118, 15, -84);
  ctx.lineTo(9, 96); ctx.quadraticCurveTo(4, 122, 0, 126);
  ctx.quadraticCurveTo(-4, 122, -9, 96); ctx.lineTo(-15, -84);
  ctx.quadraticCurveTo(-13, -118, 0, -128); ctx.closePath(); ctx.fill();
  // Glass canopy with a sunset glint and the pilot's helmet.
  const glass = ctx.createLinearGradient(-20, -70, 20, 10);
  glass.addColorStop(0, '#bfeef7'); glass.addColorStop(0.45, '#2e7d96');
  glass.addColorStop(1, '#14404f');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -34, 19, 44, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,40,0.7)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#f2f2f2';
  ctx.beginPath(); ctx.arc(0, -16, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c93a2e';
  ctx.beginPath(); ctx.arc(0, -19, 10.5, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-7, -56, 5, 17, 0.35, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,227,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-19, -34); ctx.lineTo(19, -34); ctx.stroke();
  // Cowling and blurred propeller arc ahead of the nose.
  ctx.fillStyle = '#7a241c';
  ctx.beginPath(); ctx.ellipse(0, -116, 21, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(30,26,24,0.30)'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.ellipse(0, -124, 74, 15, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(30,26,24,0.55)'; ctx.lineWidth = 5;
  const blade = t * 46;
  for (const a of [blade, blade + Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -66, -124 + Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * 66, -124 - Math.sin(a) * 11);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.arc(0, -124, 7, 0, Math.PI * 2); ctx.fill();
  // Navigation lights: red port, green starboard, white tail strobe.
  const blink = Math.sin(t * 5.2) > 0.55;
  const light = (x, y, colour, r) => {
    ctx.fillStyle = colour;
    ctx.shadowColor = colour; ctx.shadowBlur = 13;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  };
  light(-216, 26, '#ff4b3e', 5);
  light(216, 26, '#3eff7a', 5);
  if (blink) light(0, 126, '#ffffff', 4.4);
  ctx.restore();
}

// Cockpit view: glareshield, six lit gauges, yoke and the cowling ahead.
function drawCockpit(ctx, game, t) {
  // Windshield pillars.
  ctx.fillStyle = '#1c2229';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side < 0 ? 0 : W, 0);
    ctx.lineTo(side < 0 ? 118 : W - 118, 0);
    ctx.lineTo(side < 0 ? 196 : W - 196, 520);
    ctx.lineTo(side < 0 ? 0 : W, 560);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#39434e'; ctx.lineWidth = 3; ctx.stroke();
  }
  // Cowling and propeller blur over the nose.
  ctx.fillStyle = '#8a2a20';
  ctx.beginPath();
  ctx.moveTo(492, 566); ctx.quadraticCurveTo(640, 486, 788, 566);
  ctx.lineTo(788, 600); ctx.lineTo(492, 600); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,210,60,0.9)';
  ctx.fillRect(633, 512, 14, 52);
  ctx.strokeStyle = 'rgba(30,26,24,0.32)'; ctx.lineWidth = 17;
  ctx.beginPath(); ctx.ellipse(640, 508, 138, 24, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(30,26,24,0.6)'; ctx.lineWidth = 7;
  const blade = t * 46;
  ctx.beginPath();
  ctx.moveTo(640 - Math.cos(blade) * 126, 508 + Math.sin(blade) * 19);
  ctx.lineTo(640 + Math.cos(blade) * 126, 508 - Math.sin(blade) * 19);
  ctx.stroke();
  // Instrument panel.
  const panel = ctx.createLinearGradient(0, 520, 0, H);
  panel.addColorStop(0, '#232c35'); panel.addColorStop(1, '#0d1218');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, 576);
  ctx.quadraticCurveTo(640, 512, W, 576); ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3d4a57'; ctx.lineWidth = 3; ctx.stroke();
  drawGauges(ctx, game, 640, 640, 46, true);
  // Yoke, turning with the ailerons.
  ctx.save();
  ctx.translate(640, 700); ctx.rotate(game.roll * 0.75);
  ctx.strokeStyle = '#0a0d10'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-104, -34); ctx.quadraticCurveTo(-40, 6, 0, 2);
  ctx.quadraticCurveTo(40, 6, 104, -34); ctx.stroke();
  ctx.strokeStyle = '#39434e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-104, -34); ctx.lineTo(-104, -58);
  ctx.moveTo(104, -34); ctx.lineTo(104, -58); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 15px Verdana, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('KESTREL SK-7', 640, 578);
}

function drawGauge(ctx, x, y, r, label, value, min, max, text, dangerFrom) {
  ctx.save();
  ctx.fillStyle = '#0a0f14';
  ctx.strokeStyle = '#54636f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,179,71,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, r - 4, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const danger = dangerFrom !== undefined && min + (i / 10) * (max - min) >= dangerFrom;
    ctx.strokeStyle = danger ? P.danger : '#d8e6ea';
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9));
    ctx.lineTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4));
    ctx.stroke();
  }
  const frac = clamp((value - min) / (max - min), 0, 1);
  const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = P.amber; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.shadowColor = P.amber; ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * r * 0.22, y - Math.sin(a) * r * 0.22);
  ctx.lineTo(x + Math.cos(a) * (r - 11), y + Math.sin(a) * (r - 11));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e8f2f4';
  ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
  ctx.font = `bold ${Math.round(r * 0.27)}px Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.fillStyle = P.cream;
  ctx.fillText(text, x, y + r * 0.64);
  ctx.font = `bold ${Math.round(r * 0.185)}px Verdana, sans-serif`;
  ctx.fillStyle = P.hudDim;
  ctx.fillText(label, x, y - r * 0.34);
  ctx.restore();
}

function drawGauges(ctx, game, cx, cy, r, wide) {
  const gap = wide ? 148 : 132;
  const vs = Math.round(game.verticalSpeed * 196.85 / 10) * 10;
  drawGauge(ctx, cx - gap * 1.5, cy, r, 'AIRSPEED KT', knots(game.speed), 0, 200,
    String(knots(game.speed)), 175);
  drawGauge(ctx, cx - gap * 0.5, cy, r, 'ALTITUDE FT', feet(game.pos.y) % 10000, 0, 10000,
    feet(game.pos.y).toLocaleString('en-US'));
  drawGauge(ctx, cx + gap * 0.5, cy, r, 'HEADING', headingDeg(game.yaw), 0, 360,
    `${String(headingDeg(game.yaw)).padStart(3, '0')}°`);
  drawGauge(ctx, cx + gap * 1.5, cy, r, 'VERT FT/MIN', vs, -2000, 2000,
    (vs > 0 ? '+' : '') + vs.toLocaleString('en-US'));
}

// Chase-view instrument strip along the bottom edge.
function drawInstrumentStrip(ctx, game) {
  const g = ctx.createLinearGradient(0, 622, 0, H);
  g.addColorStop(0, 'rgba(16,24,32,0.88)'); g.addColorStop(1, 'rgba(8,12,17,0.96)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(238, 622, 804, 98, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(120,180,200,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
  drawGauges(ctx, game, 640, 671, 40, false);
  ctx.fillStyle = P.hudDim;
  ctx.font = 'bold 12px Verdana, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('THROTTLE', 262, 646);
  ctx.fillStyle = '#26313b'; ctx.fillRect(262, 654, 86, 11);
  ctx.fillStyle = P.amber; ctx.fillRect(262, 654, 86 * game.throttle, 11);
  ctx.fillStyle = P.hudDim;
  ctx.fillText(`G ${game.gForce.toFixed(1)}`, 262, 692);
  ctx.textAlign = 'right';
  ctx.fillText('C COCKPIT', 1018, 646);
  ctx.fillText('M SOUND', 1018, 692);
}

function panel(ctx, x, y, w, h, fill = 'rgba(10,18,26,0.72)') {
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,235,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
}

function drawHud(ctx, game, cam, t) {
  // Heading tape across the top centre.
  panel(ctx, 440, 14, 400, 54);
  const hdg = headingDeg(game.yaw);
  ctx.save();
  ctx.beginPath(); ctx.rect(448, 14, 384, 54); ctx.clip();
  ctx.font = 'bold 16px Verdana, sans-serif'; ctx.textAlign = 'center';
  for (let deg0 = Math.floor((hdg - 62) / 10) * 10; deg0 <= hdg + 62; deg0 += 10) {
    const deg = ((deg0 % 360) + 360) % 360;
    const x = 640 + (deg0 - hdg) * 3.1;
    ctx.strokeStyle = P.hudDim; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x, deg % 30 === 0 ? 58 : 53); ctx.stroke();
    if (deg % 30 === 0) {
      ctx.fillStyle = P.hud;
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W'
        : String(deg / 10).padStart(2, '0');
      ctx.fillText(label, x, 42);
    }
  }
  ctx.restore();
  ctx.fillStyle = P.amber;
  ctx.beginPath();
  ctx.moveTo(640, 60); ctx.lineTo(630, 46); ctx.lineTo(650, 46); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 21px Verdana, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = P.cream;
  ctx.fillText(`HDG ${String(hdg).padStart(3, '0')}°`, 640, 92);

  // Altitude and speed blocks, big enough to read at a glance.
  panel(ctx, 18, 14, 196, 86);
  ctx.textAlign = 'left';
  ctx.fillStyle = P.hudDim; ctx.font = 'bold 14px Verdana, sans-serif';
  ctx.fillText('ALTITUDE', 36, 40);
  ctx.fillStyle = P.cream; ctx.font = 'bold 34px Verdana, sans-serif';
  ctx.fillText(`${feet(game.pos.y).toLocaleString('en-US')} ft`, 34, 76);
  ctx.fillStyle = game.altitudeAgl < 160 ? P.danger : P.hudDim;
  ctx.font = 'bold 13px Verdana, sans-serif';
  ctx.fillText(`${feet(Math.max(0, game.altitudeAgl))} ft above ground`, 36, 94);

  panel(ctx, W - 214, 14, 196, 86);
  ctx.fillStyle = P.hudDim; ctx.font = 'bold 14px Verdana, sans-serif';
  ctx.fillText('AIRSPEED', W - 196, 40);
  ctx.fillStyle = game.stalled ? P.danger : P.cream;
  ctx.font = 'bold 34px Verdana, sans-serif';
  ctx.fillText(`${knots(game.speed)} kt`, W - 198, 76);
  ctx.fillStyle = '#26313b'; ctx.fillRect(W - 196, 84, 160, 8);
  ctx.fillStyle = P.amber; ctx.fillRect(W - 196, 84, 160 * game.throttle, 8);

  // Score, rings and the clock.
  panel(ctx, 18, 112, 196, 104);
  ctx.fillStyle = P.hudDim; ctx.font = 'bold 13px Verdana, sans-serif';
  ctx.fillText('SCORE', 36, 138);
  ctx.fillStyle = P.ringNext; ctx.font = 'bold 30px Verdana, sans-serif';
  ctx.fillText(game.score.toLocaleString('en-US'), 34, 170);
  ctx.font = 'bold 15px Verdana, sans-serif'; ctx.fillStyle = P.hud;
  ctx.fillText(`RINGS ${game.ringsCleared}/12`, 36, 194);
  const mins = Math.max(0, Math.floor(game.timeLeft / 60));
  const secs = Math.max(0, Math.floor(game.timeLeft % 60));
  ctx.fillStyle = game.timeLeft < 30 ? P.danger : P.hud;
  ctx.textAlign = 'right';
  ctx.fillText(`⏱ ${mins}:${String(secs).padStart(2, '0')}`, 202, 194);
  ctx.textAlign = 'left';
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = game.ringsDone[i] ? P.ringDone
      : i === game.nextRing ? P.ringNext : 'rgba(140,180,195,0.4)';
    ctx.beginPath(); ctx.arc(40 + i * 14.6, 208, 5, 0, Math.PI * 2); ctx.fill();
  }

  // Next-ring marker, clamped to the screen edge when off view.
  if (game.phase === 'flying' && game.nextRing < RINGS.length) {
    const ring = RINGS[game.nextRing];
    const p = project(cam, ring.x, ring.y, ring.z);
    if (p) {
      const x = clamp(p.x, 46, W - 46), y = clamp(p.y, 120, H - 150);
      const offView = x !== p.x || y !== p.y;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(offView ? Math.atan2(p.y - y, p.x - x) : -Math.PI / 2);
      ctx.fillStyle = P.ringNext;
      ctx.shadowColor = P.ringNext; ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(15, 0); ctx.lineTo(-9, -10); ctx.lineTo(-4, 0); ctx.lineTo(-9, 10);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  } else if (game.phase === 'flying') {
    panel(ctx, W - 214, 112, 196, 52);
    ctx.fillStyle = P.ringDone; ctx.font = 'bold 16px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LAND ON RWY 36', W - 116, 136);
    ctx.fillStyle = P.hudDim; ctx.font = 'bold 12px Verdana, sans-serif';
    ctx.fillText('slow · level · gentle', W - 116, 154);
  }

  if (game.messageT > 0 && game.message) {
    ctx.font = 'bold 21px Verdana, sans-serif';
    const w = ctx.measureText(game.message).width + 44;
    panel(ctx, 640 - w / 2, 104, w, 40, 'rgba(24,20,8,0.78)');
    ctx.fillStyle = P.ringNext; ctx.textAlign = 'center';
    ctx.fillText(game.message, 640, 132);
  }
  if (game.stalled && Math.sin(t * 9) > -0.2) {
    ctx.fillStyle = P.danger;
    ctx.font = 'bold 34px Verdana, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN, POWER ON', 640, 196);
  }
  if (game.camera !== 'cockpit') {
    ctx.fillStyle = 'rgba(230,245,248,0.88)';
    ctx.font = 'bold 13px Verdana, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('←→ bank · ↑↓ pitch', 18, H - 12);
    ctx.textAlign = 'right';
    ctx.fillText('Shift throttle · Space boost · P pause', W - 18, H - 12);
  }
}

function drawTitle(ctx, game, t) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,217,160,0.95)';
  ctx.font = 'bold 19px Verdana, sans-serif';
  ctx.fillText('✦  T W E L V E   R I N G S   ·   O N E   S U N S E T   ·   O N E   R U N W A Y  ✦', 640, 74);
  ctx.save();
  ctx.shadowColor = 'rgba(255,150,60,0.85)'; ctx.shadowBlur = 30;
  ctx.fillStyle = '#fff6e3';
  ctx.font = 'bold 92px Georgia, serif';
  ctx.fillText('GOLDEN CANYON', 640, 158);
  ctx.restore();
  ctx.fillStyle = P.amber;
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('R U N', 640, 212);
  panel(ctx, 330, 238, 620, 118, 'rgba(10,18,26,0.66)');
  ctx.fillStyle = P.cream; ctx.font = '19px Verdana, sans-serif';
  ctx.fillText('Thread all twelve golden rings down the canyon', 640, 272);
  ctx.fillText('in the Kestrel SK-7, then land on runway 36', 640, 300);
  ctx.fillText('before the light goes. Centre hits pay double.', 640, 328);
  panel(ctx, 250, 486, 780, 88, 'rgba(10,18,26,0.66)');
  ctx.font = 'bold 16.5px Verdana, sans-serif'; ctx.fillStyle = P.hud;
  ctx.fillText('← → or A / D  bank and turn      ↑ ↓  climb and dive      mouse steers too', 640, 518);
  ctx.fillText('Shift / Ctrl  throttle      Space  boost      C  cockpit      P  pause      R  restart', 640, 548);
  const b = TITLE_BUTTON;
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  g.addColorStop(0, '#ffb347'); g.addColorStop(1, '#e86a2a');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.fill();
  ctx.strokeStyle = '#fff0c8'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#2a1604';
  ctx.font = 'bold 27px Verdana, sans-serif';
  ctx.fillText('✈  TAKE OFF', 640, b.y + 39);
}

function drawEnd(ctx, game) {
  const won = game.phase === 'landed';
  ctx.fillStyle = won ? 'rgba(10,40,26,0.34)' : 'rgba(46,12,10,0.42)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 400, 104, 480, 452, 'rgba(10,18,26,0.82)');
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? P.ringNext : P.danger;
  ctx.font = 'bold 33px Georgia, serif';
  ctx.fillText(won ? '★ ' + game.endTitle + ' ★' : game.endTitle, 640, 172);
  ctx.fillStyle = P.cream; ctx.font = '18px Verdana, sans-serif';
  ctx.fillText(game.endReason, 640, 208);
  const rows = [
    ['Rings flown', `${game.ringsCleared} / 12`],
    ['Time remaining', `${Math.max(0, Math.floor(game.timeLeft / 60))}:${String(Math.max(0, Math.floor(game.timeLeft % 60))).padStart(2, '0')}`],
    ['Landing', game.landingGrade || '—'],
    ['Final score', game.score.toLocaleString('en-US')],
  ];
  ctx.font = 'bold 20px Verdana, sans-serif';
  rows.forEach(([label, value], i) => {
    const y = 262 + i * 40;
    ctx.textAlign = 'right'; ctx.fillStyle = P.hudDim;
    ctx.fillText(label, 612, y);
    ctx.textAlign = 'left'; ctx.fillStyle = i === 3 ? P.ringNext : P.cream;
    ctx.fillText(value, 636, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = P.hudDim; ctx.font = '15px Verdana, sans-serif';
  ctx.fillText(won ? 'The tower logs you in as the light fails over the sea.'
    : 'The canyon keeps the wreck; the rings keep the score.', 640, 448);
  const b = END_BUTTON;
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  g.addColorStop(0, '#ffb347'); g.addColorStop(1, '#e86a2a');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 13); ctx.fill();
  ctx.strokeStyle = '#fff0c8'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = '#2a1604'; ctx.font = 'bold 23px Verdana, sans-serif';
  ctx.fillText('✈  FLY AGAIN', 640, b.y + 35);
}

export function render(ctx, game, t) {
  const cam = makeCamera(game);
  drawSky(ctx, cam, t);
  drawTerrain(ctx, cam, game, t);
  drawRunway(ctx, cam, t);
  drawSetDressing(ctx, cam, t);
  drawRings(ctx, cam, game, t);
  if (game.camera === 'cockpit' && game.phase !== 'title') drawCockpit(ctx, game, t);
  else {
    drawAircraft(ctx, game, t);
    if (game.phase !== 'title') drawInstrumentStrip(ctx, game);
  }
  if (game.phase === 'title') drawTitle(ctx, game, t);
  else if (game.phase === 'landed' || game.phase === 'crashed' || game.phase === 'timeout') {
    drawHud(ctx, game, cam, t);
    drawEnd(ctx, game);
  } else {
    drawHud(ctx, game, cam, t);
    if (game.phase === 'paused') {
      ctx.fillStyle = 'rgba(6,10,16,0.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = P.cream; ctx.textAlign = 'center';
      ctx.font = 'bold 54px Georgia, serif';
      ctx.fillText('PAUSED', 640, 340);
      ctx.font = '19px Verdana, sans-serif'; ctx.fillStyle = P.hud;
      ctx.fillText('Press P to keep flying · R to restart', 640, 382);
    }
  }
}
