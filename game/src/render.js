// Software 3-D renderer on a 1280x720 canvas: sunset sky, terraced
// canyon mesh, airfield, glowing rings, the Kestrel SK-7, lit gauges
// and HUD. All procedural — no image assets, no libraries.
import {
  PALETTE, RINGS, RUNWAY, VIEW, clamp, feet, formatClock, hash2,
  headingDeg, knots, lerp, rgbCss,
} from './config.js';
import {
  BUILDINGS, CLOUDS, HOUSES, TREES, WINDSOCK, fogged, terrainColour, terrainHeight,
} from './world.js';

export const TITLE_BUTTON = { x: 490, y: 596, w: 300, h: 58 };
export const END_BUTTON = { x: 530, y: 472, w: 220, h: 52 };
const W = VIEW.width, H = VIEW.height, FOCAL = VIEW.focal;
const SUN_DIR = (() => {
  const v = [-0.52, 0.16, 0.84], m = Math.hypot(...v);
  return v.map((c) => c / m);
})();

function cameraBasis(game) {
  const { yaw, pitch, roll } = game;
  const cp = Math.cos(pitch);
  const f = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
  const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const u0 = [
    f[1] * r0[2] - f[2] * r0[1],
    f[2] * r0[0] - f[0] * r0[2],
    f[0] * r0[1] - f[1] * r0[0],
  ];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r = r0.map((c, i) => c * cr - u0[i] * sr);
  const u = u0.map((c, i) => c * cr + r0[i] * sr);
  const back = game.camera === 'cockpit' ? -3 : 30;
  const lift = game.camera === 'cockpit' ? 2.4 : 8.5;
  const pos = [
    game.x - f[0] * back + u0[0] * lift,
    game.y - f[1] * back + u0[1] * lift,
    game.z - f[2] * back + u0[2] * lift,
  ];
  return { f, r, u, pos };
}

function projector(cam) {
  return (x, y, z) => {
    const d = [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]];
    const xc = d[0] * cam.r[0] + d[1] * cam.r[1] + d[2] * cam.r[2];
    const yc = d[0] * cam.u[0] + d[1] * cam.u[1] + d[2] * cam.u[2];
    const zc = d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2];
    if (zc < 4) return null;
    return { x: W / 2 + (xc / zc) * FOCAL, y: H / 2 - (yc / zc) * FOCAL, z: zc, scale: FOCAL / zc };
  };
}
const distTo = (cam, x, y, z) => Math.hypot(x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]);

function poly(ctx, pts, fill) {
  if (pts.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}
function panel(ctx, x, y, w, h, fill = PALETTE.panel, edge = PALETTE.panelEdge) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(ctx, str, x, y, font, colour, align = 'center') {
  ctx.font = font; ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawSky(ctx, game, cam, project, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.42, PALETTE.skyMid);
  grad.addColorStop(0.72, PALETTE.skyLow);
  grad.addColorStop(1, PALETTE.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const x = hash2(i, 7) * W, y = hash2(i, 13) * 190;
    ctx.fillStyle = `rgba(255,246,220,${0.55 * (1 - y / 190)})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const sun = project(
    cam.pos[0] + SUN_DIR[0] * 5000, cam.pos[1] + SUN_DIR[1] * 5000,
    cam.pos[2] + SUN_DIR[2] * 5000);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 10, sun.x, sun.y, 260);
    halo.addColorStop(0, 'rgba(255,214,140,0.85)');
    halo.addColorStop(0.35, 'rgba(255,170,90,0.35)');
    halo.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 260, 0, Math.PI * 2); ctx.fill();
    const disc = ctx.createRadialGradient(sun.x - 8, sun.y - 8, 4, sun.x, sun.y, 34);
    disc.addColorStop(0, '#fff6d8'); disc.addColorStop(1, '#ffb347');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, Math.PI * 2); ctx.fill();
  }
  const clouds = CLOUDS
    .map((c) => ({ c, d: distTo(cam, c.x, c.y, c.z), p: project(c.x, c.y, c.z) }))
    .filter(({ p, d }) => p && d < 6000 && p.y > -160 && p.y < H)
    .sort((a, b) => b.d - a.d);
  for (const { c, p } of clouds) {
    const w = c.s * p.scale * 1.15, h = w * 0.40;
    if (w < 24 || w > 1500) continue;
    ctx.fillStyle = `rgba(255,${182 + Math.round(c.tone * 26)},168,0.40)`;
    for (const [ox, oy, s] of [[-0.34, 0.10, 0.52], [-0.16, -0.16, 0.66], [0.02, -0.24, 0.78], [0.20, -0.12, 0.64], [0.36, 0.06, 0.5], [0, 0.14, 0.92]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * h, w * s * 0.5, h * s * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,232,205,0.65)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - h * 0.22, w * 0.34, h * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Seven swallows, upper left, wings flapping.
  ctx.strokeStyle = 'rgba(30,34,58,0.8)';
  ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const bx = 110 + i * 48 + Math.sin(t * 0.7 + i) * 8;
    const by = 84 + (i % 3) * 26 + Math.sin(t * 1.3 + i * 1.7) * 5;
    const flap = Math.sin(t * 7 + i * 1.3) * 7;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap);
    ctx.quadraticCurveTo(bx - 4, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 4, bx + 13, by + flap);
    ctx.stroke();
  }
}

function drawTerrain(ctx, game, cam, project) {
  const fh = [Math.sin(game.yaw), Math.cos(game.yaw)];
  const rh = [Math.cos(game.yaw), -Math.sin(game.yaw)];
  const rows = [];
  for (let i = 0; i < 44; i++) {
    const d = 14 * Math.pow(1.155, i);
    const row = [];
    for (let j = -18; j <= 18; j++) {
      const lat = (j / 18) * (1.45 * d + 90);
      const x = cam.pos[0] + fh[0] * d + rh[0] * lat;
      const z = cam.pos[2] + fh[1] * d + rh[1] * lat;
      const h = terrainHeight(x, z);
      row.push({ x, z, h, d, p: project(x, Math.max(h, 0), z) });
    }
    rows.push(row);
  }
  for (let i = rows.length - 2; i >= 0; i--) {
    for (let j = 0; j < 36; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], e = rows[i + 1][j];
      if (!a.p || !b.p || !c.p || !e.p) continue;
      if (Math.max(a.p.y, b.p.y, c.p.y, e.p.y) < -80) continue;
      const hAvg = (a.h + b.h + c.h + e.h) / 4;
      const slope = Math.abs(e.h - a.h) / Math.max(1, e.d - a.d)
        + Math.abs(b.h - a.h) / Math.max(1, (1.45 * a.d + 90) / 18);
      const sunFace = clamp(0.5 + (a.h - e.h) * 0.012, 0, 1);
      const colour = fogged(terrainColour(hAvg, slope, sunFace, a.x, a.z), a.d);
      poly(ctx, [a.p, b.p, c.p, e.p], rgbCss(colour));
    }
  }
}

function quad(ctx, project, pts, fill) {
  return poly(ctx, pts.map(([x, y, z]) => project(x, y, z)), fill);
}

function drawRunway(ctx, game, cam, project, t) {
  if (distTo(cam, 0, 4, 5400) > 5200) return;
  const { z0, z1, halfWidth: hw, elev } = RUNWAY;
  const y = elev + 0.35;
  quad(ctx, project, [[-hw - 46, y - 0.1, z0 - 60], [hw + 46, y - 0.1, z0 - 60],
    [hw + 46, y - 0.1, z1 + 40], [-hw - 46, y - 0.1, z1 + 40]], '#8a7a5c');
  quad(ctx, project, [[-hw, y, z0], [hw, y, z0], [hw, y, z1], [-hw, y, z1]], '#33373d');
  for (const side of [-1, 1]) {
    quad(ctx, project, [[side * (hw - 2.2), y + 0.05, z0], [side * (hw - 0.8), y + 0.05, z0],
      [side * (hw - 0.8), y + 0.05, z1], [side * (hw - 2.2), y + 0.05, z1]], '#f2ead8');
  }
  for (let i = 0; i < 8; i++) { // threshold piano keys
    const x = -28 + i * 8;
    quad(ctx, project, [[x, y + 0.06, z0 + 14], [x + 4.6, y + 0.06, z0 + 14],
      [x + 4.6, y + 0.06, z0 + 58], [x, y + 0.06, z0 + 58]], '#f6f0dd');
  }
  for (let z = z0 + 110; z < z1 - 60; z += 84) {
    quad(ctx, project, [[-1.1, y + 0.06, z], [1.1, y + 0.06, z],
      [1.1, y + 0.06, z + 42], [-1.1, y + 0.06, z + 42]], '#ffd23c');
  }
  const num = project(0, y + 0.2, z0 + 96);
  if (num && num.z < 2400) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(1, 0.62);
    text(ctx, '36', 0, 0, `bold ${clamp(num.scale * 34, 10, 120)}px Verdana, "DejaVu Sans", sans-serif`, '#f6f0dd');
    ctx.restore();
  }
  for (let z = z0; z <= z1; z += 58) { // edge lights
    for (const side of [-1, 1]) {
      const p = project(side * (hw + 5), y + 1.2, z);
      if (!p || p.z > 3000) continue;
      const r = clamp(p.scale * 1.1, 1.2, 6);
      ctx.fillStyle = 'rgba(255,214,120,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 0; i < 4; i++) { // PAPI, two white two red
    const p = project(-hw - 16, y + 1.6, z0 + 150 + i * 14);
    if (!p) continue;
    const r = clamp(p.scale * 1.5, 2, 9);
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4030';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Windsock, breathing in the evening breeze.
  const base = project(WINDSOCK.x, WINDSOCK.y, WINDSOCK.z);
  const top = project(WINDSOCK.x, WINDSOCK.y + 13, WINDSOCK.z);
  if (base && top && base.z < 2600) {
    ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = Math.max(1.5, base.scale * 0.5);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const sway = Math.sin(t * 2.2) * 4 * top.scale;
    const len = 17 * top.scale;
    for (let i = 0; i < 3; i++) {
      const x0 = top.x + (len / 3) * i, x1 = top.x + (len / 3) * (i + 1);
      const h0 = (2.6 - i * 0.6) * top.scale, h1 = (2.0 - i * 0.6) * top.scale;
      const sag = sway * (i + 1) / 3;
      poly(ctx, [
        { x: x0, y: top.y - h0 + sag * 0.4 }, { x: x1, y: top.y - h1 + sag },
        { x: x1, y: top.y + h1 + sag }, { x: x0, y: top.y + h0 + sag * 0.4 },
      ], i % 2 ? '#f6f0dd' : '#ff7a2f');
    }
  }
}

function drawBox(ctx, cam, project, b, wall, roof, opts = {}) {
  const { x, y, z, w, d, ht } = b;
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + ht;
  const shade = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    return rgbCss([((n >> 16) & 255) * f, ((n >> 8) & 255) * f, (n & 255) * f].map(Math.round));
  };
  const faces = [
    { pts: [[x0, y, z0], [x1, y, z0], [x1, y1, z0], [x0, y1, z0]], show: cam.pos[2] < z, fill: shade(wall, 0.82) },
    { pts: [[x1, y, z1], [x0, y, z1], [x0, y1, z1], [x1, y1, z1]], show: cam.pos[2] > z, fill: shade(wall, 0.68) },
    { pts: [[x0, y, z1], [x0, y, z0], [x0, y1, z0], [x0, y1, z1]], show: cam.pos[0] < x, fill: shade(wall, 1.0) },
    { pts: [[x1, y, z0], [x1, y, z1], [x1, y1, z1], [x1, y1, z0]], show: cam.pos[0] > x, fill: shade(wall, 0.74) },
  ];
  for (const face of faces) if (face.show) quad(ctx, project, face.pts, face.fill);
  if (opts.gable) {
    const ry = y1 + ht * 0.5;
    quad(ctx, project, [[x0 - 1, y1, z0 - 1], [x, ry, z0 - 1], [x, ry, z1 + 1], [x0 - 1, y1, z1 + 1]], shade(roof, 1.05));
    quad(ctx, project, [[x, ry, z0 - 1], [x1 + 1, y1, z0 - 1], [x1 + 1, y1, z1 + 1], [x, ry, z1 + 1]], shade(roof, 0.78));
  } else {
    quad(ctx, project, [[x0 - 1, y1, z0 - 1], [x1 + 1, y1, z0 - 1],
      [x1 + 1, y1, z1 + 1], [x0 - 1, y1, z1 + 1]], shade(roof, 0.95));
  }
  if (opts.door && cam.pos[2] < z) {
    quad(ctx, project, [[x - w * 0.32, y + 0.4, z0 - 0.3], [x + w * 0.32, y + 0.4, z0 - 0.3],
      [x + w * 0.32, y + ht * 0.72, z0 - 0.3], [x - w * 0.32, y + ht * 0.72, z0 - 0.3]], '#3d4654');
  }
}

function drawDressing(ctx, game, cam, project) {
  const items = [];
  for (const tree of TREES) {
    const d = distTo(cam, tree.x, tree.y, tree.z);
    if (d < 2400) items.push({ d, draw: () => drawPine(ctx, project, tree) });
  }
  for (const house of HOUSES) {
    const d = distTo(cam, house.x, house.y, house.z);
    if (d < 3000) items.push({
      d,
      draw: () => drawBox(ctx, cam, project, house,
        house.tone > 0.5 ? '#f3e7cf' : '#e9d9bd', '#b5542f', { gable: true }),
    });
  }
  for (const b of BUILDINGS) {
    const d = distTo(cam, b.x, b.y, b.z);
    if (d >= 3400) continue;
    items.push({
      d,
      draw: () => {
        if (b.kind === 'tower') {
          drawBox(ctx, cam, project, { ...b, ht: b.ht - 9 }, '#e6dcc4', '#8a7a5c');
          drawBox(ctx, cam, project,
            { x: b.x, y: b.y + b.ht - 9, z: b.z, w: b.w + 6, d: b.d + 6, ht: 9 },
            '#7fd4e8', '#5c4a34');
        } else if (b.kind === 'hangar') {
          drawBox(ctx, cam, project, b, '#cbb489',
            '#7a5c40', { door: true });
        } else drawBox(ctx, cam, project, b, '#b8a888', '#6e5640');
      },
    });
  }
  items.sort((a, b) => b.d - a.d);
  for (const item of items) item.draw();
}

function drawPine(ctx, project, tree) {
  const base = project(tree.x, tree.y, tree.z);
  const top = project(tree.x + tree.lean * tree.size, tree.y + tree.size, tree.z);
  if (!base || !top || base.x < -80 || base.x > W + 80) return;
  const h = base.y - top.y;
  if (h < 3) return;
  ctx.strokeStyle = '#5c4230';
  ctx.lineWidth = Math.max(1, h * 0.045);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y + h * 0.25); ctx.stroke();
  const greens = ['#2e5d3a', '#37704a', '#428557'];
  for (let tier = 0; tier < 3; tier++) {
    const ty = base.y - h * (0.18 + tier * 0.27);
    const tw = h * (0.42 - tier * 0.11);
    const cx = lerp(base.x, top.x, 0.2 + tier * 0.3);
    poly(ctx, [
      { x: cx - tw / 2, y: ty }, { x: cx + tw / 2, y: ty },
      { x: cx, y: ty - h * 0.38 },
    ], greens[tier]);
  }
}

function drawRings(ctx, game, cam, project, t) {
  const order = RINGS.map((ring, i) => ({ ring, i, d: distTo(cam, ring.x, ring.y, ring.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { ring, i, d } of order) {
    const isNext = i === game.nextRing && game.phase !== 'landed';
    const done = game.ringsDone[i];
    if (d > (isNext || game.phase === 'title' && i === 0 ? 4200 : 2400)) continue;
    const centre = project(ring.x, ring.y, ring.z);
    if (!centre) continue;
    if (isNext || (game.phase === 'title' && i === 0)) {
      const groundY = Math.max(terrainHeight(ring.x, ring.z), 0);
      const topL = project(ring.x - 7, ring.y, ring.z);
      const topR = project(ring.x + 7, ring.y, ring.z);
      const botR = project(ring.x + 7, groundY, ring.z);
      const botL = project(ring.x - 7, groundY, ring.z);
      if (topL && topR && botR && botL) {
        const grad = ctx.createLinearGradient(0, topL.y, 0, botL.y);
        grad.addColorStop(0, 'rgba(255,210,60,0.34)');
        grad.addColorStop(1, 'rgba(255,210,60,0.02)');
        poly(ctx, [topL, topR, botR, botL], grad);
      }
    }
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      pts.push(project(ring.x + Math.cos(a) * ring.radius,
        ring.y + Math.sin(a) * ring.radius, ring.z));
    }
    const pulse = isNext ? 1 + 0.16 * Math.sin(t * 4.4) : 1;
    const width = clamp(centre.scale * 3.4, 1.6, 15) * pulse;
    const colour = done ? PALETTE.green : isNext || game.phase === 'title' && i === 0
      ? PALETTE.gold : PALETTE.cyan;
    ctx.save();
    ctx.globalAlpha = done ? 0.4 : isNext ? 1 : 0.62 * clamp(1100 / d, 0.3, 1);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 22 : 10;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (const p of pts) {
      if (!p) { pen = false; continue; }
      if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, width * 0.32);
    ctx.beginPath();
    pen = false;
    for (const p of pts) {
      if (!p) { pen = false; continue; }
      if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
    for (const side of [-1, 1]) { // foot lamps
      const p = project(ring.x + side * ring.radius * 0.72,
        ring.y - ring.radius * 0.72, ring.z);
      if (!p) continue;
      ctx.fillStyle = colour;
      ctx.shadowColor = colour; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.6, 1.6, 7), 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
    if (done && centre.scale > 0.12) {
      const s = clamp(centre.scale * 22, 6, 44);
      ctx.strokeStyle = PALETTE.green;
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centre.x - s * 0.7, centre.y);
      ctx.lineTo(centre.x - s * 0.2, centre.y + s * 0.55);
      ctx.lineTo(centre.x + s * 0.8, centre.y - s * 0.6);
      ctx.stroke();
    }
    if (isNext && game.phase === 'flying') {
      const label = project(ring.x, ring.y + ring.radius + 20, ring.z);
      if (label) {
        const str = `RING ${i + 1} · ${Math.round(d)} m`;
        ctx.font = 'bold 17px Verdana, "DejaVu Sans", sans-serif';
        const w = ctx.measureText(str).width + 30;
        panel(ctx, label.x - w / 2, label.y - 16, w, 32, 'rgba(90,58,8,0.78)', PALETTE.gold);
        text(ctx, str, label.x, label.y + 1, 'bold 17px Verdana, "DejaVu Sans", sans-serif', '#ffe9a8');
      }
    }
  }
}

function drawAircraft(ctx, game, t) {
  ctx.save();
  ctx.translate(W / 2, 464 - game.pitch * 90);
  ctx.rotate(game.roll * 0.82);
  ctx.scale(0.92, 0.92);
  // Exhaust puffs trailing toward the viewer.
  for (let i = 0; i < 5; i++) {
    const py = 128 + i * 17 + Math.sin(t * 9 + i) * 3;
    ctx.fillStyle = `rgba(240,230,215,${0.20 - i * 0.032})`;
    ctx.beginPath();
    ctx.ellipse(Math.sin(t * 5 + i * 2) * 5, py, 13 + i * 6, 8 + i * 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tailplane and scarlet fin.
  const tailGrad = ctx.createLinearGradient(-90, 0, 90, 0);
  tailGrad.addColorStop(0, '#e8d9ba'); tailGrad.addColorStop(0.5, '#f9efdb');
  tailGrad.addColorStop(1, '#e0cda6');
  poly(ctx, [{ x: -88, y: 116 }, { x: -74, y: 94 }, { x: 74, y: 94 }, { x: 88, y: 116 },
    { x: 60, y: 126 }, { x: -60, y: 126 }], tailGrad);
  poly(ctx, [{ x: -7, y: 124 }, { x: -5, y: 58 }, { x: 3, y: 40 }, { x: 9, y: 70 },
    { x: 8, y: 124 }], PALETTE.scarlet);
  ctx.fillStyle = '#fff6e0';
  ctx.beginPath(); ctx.arc(1, 74, 6.5, 0, Math.PI * 2); ctx.fill();
  // Main wing, span 436, scarlet tips.
  const wingGrad = ctx.createLinearGradient(0, -40, 0, 26);
  wingGrad.addColorStop(0, '#fbf2de'); wingGrad.addColorStop(1, '#e6d3ab');
  poly(ctx, [{ x: -218, y: -16 }, { x: -120, y: -34 }, { x: 120, y: -34 }, { x: 218, y: -16 },
    { x: 206, y: 14 }, { x: 90, y: 24 }, { x: -90, y: 24 }, { x: -206, y: 14 }], wingGrad);
  poly(ctx, [{ x: -218, y: -16 }, { x: -164, y: -25 }, { x: -158, y: 18 }, { x: -206, y: 14 }], PALETTE.scarlet);
  poly(ctx, [{ x: 218, y: -16 }, { x: 164, y: -25 }, { x: 158, y: 18 }, { x: 206, y: 14 }], PALETTE.scarlet);
  ctx.strokeStyle = 'rgba(120,90,60,0.55)';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 92, 12); ctx.lineTo(side * 196, 2);
    ctx.moveTo(side * 96, -22); ctx.lineTo(side * 150, -27);
    ctx.stroke();
    ctx.save();
    ctx.translate(side * 122, -4);
    ctx.rotate(side * 0.045);
    text(ctx, 'SK-7', 0, 0, 'bold 21px Verdana, "DejaVu Sans", sans-serif', '#8a3b2e');
    ctx.restore();
  }
  // Fuselage with scarlet spine.
  const fuseGrad = ctx.createLinearGradient(-42, 0, 42, 0);
  fuseGrad.addColorStop(0, '#dcc49c'); fuseGrad.addColorStop(0.5, '#fdf6e3');
  fuseGrad.addColorStop(1, '#d3ba90');
  ctx.beginPath();
  ctx.moveTo(-17, 122);
  ctx.bezierCurveTo(-40, 60, -44, -10, -36, -62);
  ctx.bezierCurveTo(-30, -96, 30, -96, 36, -62);
  ctx.bezierCurveTo(44, -10, 40, 60, 17, 122);
  ctx.closePath();
  ctx.fillStyle = fuseGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(130,95,60,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  poly(ctx, [{ x: -6, y: 120 }, { x: -5, y: 18 }, { x: 5, y: 18 }, { x: 6, y: 120 }],
    PALETTE.scarlet);
  // Glass canopy, helmet, glint.
  const glass = ctx.createLinearGradient(-34, -80, 34, 10);
  glass.addColorStop(0, '#9fe3ea'); glass.addColorStop(0.45, '#2e7d96');
  glass.addColorStop(1, '#17455e');
  ctx.beginPath();
  ctx.ellipse(0, -34, 31, 50, 0, 0, Math.PI * 2);
  ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = '#7a4a34'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -22, 16, Math.PI, 0);
  ctx.fillStyle = '#f6ead2'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -22, 16, Math.PI * 1.05, Math.PI * 1.55);
  ctx.lineTo(0, -22); ctx.fillStyle = PALETTE.scarlet; ctx.fill();
  ctx.fillStyle = 'rgba(20,30,50,0.85)';
  ctx.beginPath(); ctx.ellipse(0, -16, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-18, -70); ctx.quadraticCurveTo(-24, -40, -16, -14); ctx.stroke();
  // Cowling, prop blur and spinner.
  ctx.beginPath(); ctx.ellipse(0, -88, 38, 26, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e9d8b4'; ctx.fill();
  ctx.strokeStyle = 'rgba(130,95,60,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -100, 118, 17, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(70,58,48,0.20)'; ctx.fill();
  ctx.strokeStyle = 'rgba(60,48,40,0.65)';
  ctx.lineWidth = 7;
  const blade = t * 46;
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(blade + off) * 14, -100 + Math.sin(blade + off) * 2.4);
    ctx.lineTo(Math.cos(blade + off) * 112, -100 + Math.sin(blade + off) * 15);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(0, -100, 13, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd23c'; ctx.fill();
  // Nav lights and tail strobe.
  for (const [x, colour] of [[-214, '#ff3040'], [214, '#2eff7a']]) {
    ctx.fillStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(x, -2, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (Math.sin(t * 5.2) > 0.55) {
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(0, 124, 5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawGauge(ctx, cx, cy, r, label, value, min, max, shown, dangerFrom = Infinity) {
  const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.15, cx, cy, r);
  face.addColorStop(0, '#2c3550'); face.addColorStop(1, '#11172a');
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = face; ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,179,71,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const frac = i / 10;
    const a = ((135 + frac * 270) * Math.PI) / 180;
    const v = min + frac * (max - min);
    ctx.strokeStyle = v >= dangerFrom ? '#ff5040' : '#e8dcc0';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68);
    ctx.lineTo(cx + Math.cos(a) * r * 0.80, cy + Math.sin(a) * r * 0.80);
    ctx.stroke();
  }
  const frac = clamp((value - min) / (max - min), 0, 1);
  const a = ((135 + frac * 270) * Math.PI) / 180;
  ctx.strokeStyle = PALETTE.amber;
  ctx.shadowColor = PALETTE.amber; ctx.shadowBlur = 8;
  ctx.lineWidth = Math.max(2.5, r * 0.07); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.16, cy - Math.sin(a) * r * 0.16);
  ctx.lineTo(cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#e8dcc0'; ctx.fill();
  text(ctx, label, cx, cy - r * 0.52, `bold ${Math.max(8, r * 0.19)}px Verdana, "DejaVu Sans", sans-serif`, '#cdbb92');
  text(ctx, shown, cx, cy + r * 0.52, `bold ${Math.max(11, r * 0.34)}px Verdana, "DejaVu Sans", sans-serif`, '#ffe9a8');
}

function gaugeSet(ctx, game, cy, r, gap) {
  const kt = knots(game.speed);
  const ft = feet(game.y);
  const hdg = headingDeg(game.yaw);
  const vs = game.verticalSpeed * 196.85;
  const xs = [W / 2 - gap * 1.5, W / 2 - gap * 0.5, W / 2 + gap * 0.5, W / 2 + gap * 1.5];
  drawGauge(ctx, xs[0], cy, r, 'AIRSPEED KT', kt, 0, 200, String(Math.round(kt)), 175);
  drawGauge(ctx, xs[1], cy, r, 'ALTITUDE FT', ft % 10000, 0, 10000, String(Math.round(ft)));
  drawGauge(ctx, xs[2], cy, r, 'HEADING', hdg, 0, 360, `${String(Math.round(hdg)).padStart(3, '0')}°`);
  drawGauge(ctx, xs[3], cy, r, 'VERT FT/MIN', vs, -2000, 2000,
    `${vs >= 0 ? '+' : ''}${Math.round(vs / 10) * 10}`);
}

function drawCockpit(ctx, game, t) {
  // Windshield pillars.
  for (const side of [-1, 1]) {
    const xEdge = side < 0 ? 0 : W;
    const xIn = W / 2 + side * 472;
    poly(ctx, [
      { x: xEdge, y: 0 }, { x: xIn, y: 0 }, { x: W / 2 + side * 548, y: 540 },
      { x: xEdge, y: 620 },
    ], 'rgba(24,26,38,0.92)');
    ctx.strokeStyle = 'rgba(255,190,110,0.35)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(xIn, 0); ctx.lineTo(W / 2 + side * 548, 540); ctx.stroke();
  }
  // Scarlet cowling hump and prop blur.
  ctx.beginPath();
  ctx.ellipse(W / 2, 568, 222, 82, 0, Math.PI, 0);
  ctx.closePath();
  const cowl = ctx.createLinearGradient(0, 478, 0, 565);
  cowl.addColorStop(0, '#e04755'); cowl.addColorStop(1, '#8e1f2c');
  ctx.fillStyle = cowl; ctx.fill();
  ctx.beginPath(); ctx.ellipse(W / 2, 512, 196, 30, 0, Math.PI * 1.08, Math.PI * 1.92);
  ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 7; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(W / 2, 508, 138, 19, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(70,58,48,0.22)'; ctx.fill();
  ctx.strokeStyle = 'rgba(50,40,34,0.6)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  const blade = t * 46;
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(blade + off) * 16, 508 + Math.sin(blade + off) * 3);
    ctx.lineTo(W / 2 + Math.cos(blade + off) * 132, 508 + Math.sin(blade + off) * 17);
    ctx.stroke();
  }
  // Instrument panel.
  ctx.beginPath();
  ctx.moveTo(120, H);
  ctx.quadraticCurveTo(W / 2, 428, W - 120, H);
  ctx.closePath();
  const panelGrad = ctx.createLinearGradient(0, 500, 0, H);
  panelGrad.addColorStop(0, '#2a3049'); panelGrad.addColorStop(1, '#12172a');
  ctx.fillStyle = panelGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.5)'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, 'K E S T R E L   S K - 7', W / 2, 578, 'bold 19px Georgia, "DejaVu Serif", serif', '#e8d9ae');
  gaugeSet(ctx, game, 640, 46, 148);
  // Yoke, turning with the bank.
  ctx.save();
  ctx.translate(W / 2, 700);
  ctx.rotate(game.roll * 0.75);
  ctx.strokeStyle = '#0d101c'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-74, -16); ctx.quadraticCurveTo(-40, 8, 0, 4);
  ctx.quadraticCurveTo(40, 8, 74, -16);
  ctx.stroke();
  ctx.strokeStyle = '#454e6e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, 26); ctx.stroke();
  ctx.restore();
}

function drawChaseStrip(ctx, game) {
  panel(ctx, 238, 622, 804, 98, 'rgba(14,20,40,0.78)');
  gaugeSet(ctx, game, 671, 40, 132);
  text(ctx, 'THROTTLE', 322, 646, 'bold 12px Verdana, "DejaVu Sans", sans-serif', '#cdbb92');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(262, 660, 120, 14, 7); ctx.fill();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(262, 660, 120 * game.throttle, 14, 7); ctx.fill();
  text(ctx, `G ${game.gForce.toFixed(1)}`, 322, 696, 'bold 16px Verdana, "DejaVu Sans", sans-serif', '#ffe9a8');
  text(ctx, 'C  COCKPIT', 962, 656, 'bold 14px Verdana, "DejaVu Sans", sans-serif', '#cdbb92');
  text(ctx, 'M  SOUND', 962, 686, 'bold 14px Verdana, "DejaVu Sans", sans-serif', '#cdbb92');
}

function drawHud(ctx, game, cam, project, t) {
  const hdg = headingDeg(game.yaw);
  // Heading tape.
  panel(ctx, 440, 14, 400, 54);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(446, 18, 388, 34, 8); ctx.clip();
  for (let deg = Math.floor((hdg - 70) / 10) * 10; deg <= hdg + 70; deg += 10) {
    const x = W / 2 + (deg - hdg) * 3.1;
    const norm = ((deg % 360) + 360) % 360;
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = norm % 30 === 0 ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x, norm % 30 === 0 ? 36 : 31); ctx.stroke();
    if (norm % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] ?? String(norm / 10);
      text(ctx, label, x, 46, 'bold 14px Verdana, "DejaVu Sans", sans-serif', norm === 0 ? PALETTE.gold : '#e8dcc0');
    }
  }
  ctx.restore();
  poly(ctx, [{ x: W / 2 - 9, y: 14 }, { x: W / 2 + 9, y: 14 }, { x: W / 2, y: 27 }], PALETTE.amber);
  text(ctx, `HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, 82,
    'bold 17px Verdana, "DejaVu Sans", sans-serif', '#ffe9a8');
  // Altitude and airspeed.
  panel(ctx, 18, 14, 196, 86);
  text(ctx, 'ALTITUDE', 116, 34, 'bold 12px Verdana, "DejaVu Sans", sans-serif', '#cdbb92');
  text(ctx, `${Math.round(feet(game.y))} ft`, 116, 62, 'bold 31px Verdana, "DejaVu Sans", sans-serif', '#ffffff');
  const aglFt = feet(game.agl);
  text(ctx, `AGL ${Math.round(aglFt)} ft`, 116, 88, 'bold 14px Verdana, "DejaVu Sans", sans-serif',
    aglFt < 160 ? '#ff6050' : '#a8e6b0');
  panel(ctx, W - 214, 14, 196, 86);
  text(ctx, 'AIRSPEED', W - 116, 34, 'bold 12px Verdana, "DejaVu Sans", sans-serif', '#cdbb92');
  text(ctx, `${Math.round(knots(game.speed))} kt`, W - 116, 62, 'bold 31px Verdana, "DejaVu Sans", sans-serif',
    game.stalled ? '#ff6050' : '#ffffff');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(W - 184, 84, 136, 9, 4); ctx.fill();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(W - 184, 84, 136 * game.throttle, 9, 4); ctx.fill();
  // Score, rings, clock.
  panel(ctx, 18, 112, 196, 104);
  text(ctx, 'SCORE', 42, 132, 'bold 12px Verdana, "DejaVu Sans", sans-serif', '#cdbb92', 'left');
  text(ctx, String(game.score), 42, 160, 'bold 32px Verdana, "DejaVu Sans", sans-serif', PALETTE.gold, 'left');
  text(ctx, `RINGS ${game.ringsFlown}/12`, 42, 190, 'bold 15px Verdana, "DejaVu Sans", sans-serif', '#ffffff', 'left');
  text(ctx, `⏱ ${formatClock(game.timeLeft)}`, 192, 132, 'bold 17px Verdana, "DejaVu Sans", sans-serif',
    game.timeLeft < 30 ? '#ff6050' : '#ffe9a8', 'right');
  for (let i = 0; i < 12; i++) {
    const x = 42 + i * 14.5, y = 206;
    ctx.beginPath(); ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    if (game.ringsDone[i]) { ctx.fillStyle = PALETTE.green; ctx.fill(); }
    else {
      ctx.strokeStyle = i === game.nextRing ? PALETTE.gold : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // Next-ring edge arrow when it is off screen.
  if (game.nextRing < RINGS.length && game.phase === 'flying') {
    const ring = RINGS[game.nextRing];
    const p = project(ring.x, ring.y, ring.z);
    const off = !p || p.x < 60 || p.x > W - 60 || p.y < 130 || p.y > H - 140;
    if (off) {
      const bearing = Math.atan2(ring.x - game.x, ring.z - game.z);
      let rel = bearing - game.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      const ax = clamp(W / 2 + Math.sin(rel) * 520, 70, W - 70);
      const ay = clamp(H / 2 - (ring.y - game.y) * 0.8, 150, H - 170);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(clamp(rel, -1.4, 1.4));
      ctx.fillStyle = PALETTE.gold;
      ctx.shadowColor = PALETTE.gold; ctx.shadowBlur = 12;
      poly(ctx, [{ x: 0, y: -20 }, { x: 13, y: 12 }, { x: 0, y: 4 }, { x: -13, y: 12 }], PALETTE.gold);
      ctx.restore();
    }
  } else if (game.phase === 'flying') {
    panel(ctx, W - 268, 112, 250, 66, 'rgba(20,60,36,0.78)', PALETTE.green);
    text(ctx, 'LAND ON RWY 36', W - 143, 134, 'bold 19px Verdana, "DejaVu Sans", sans-serif', '#c9ffd8');
    text(ctx, 'slow · level · gentle', W - 143, 158, '14px Verdana, "DejaVu Sans", sans-serif', '#eaffef');
  }
  if (game.message && game.elapsed < game.messageUntil) {
    ctx.font = 'bold 19px Verdana, "DejaVu Sans", sans-serif';
    const w = ctx.measureText(game.message).width + 44;
    panel(ctx, W / 2 - w / 2, 94, w, 36, 'rgba(16,22,42,0.66)');
    text(ctx, game.message, W / 2, 113, 'bold 19px Verdana, "DejaVu Sans", sans-serif', '#fff3d0');
  }
  if (game.stalled && game.phase === 'flying' && Math.sin(t * 8) > -0.2) {
    panel(ctx, W / 2 - 150, 176, 300, 40, 'rgba(120,18,18,0.82)', '#ff6050');
    text(ctx, '⚠ STALL — NOSE DOWN', W / 2, 197, 'bold 20px Verdana, "DejaVu Sans", sans-serif', '#ffe2dc');
  }
  if (game.camera === 'chase') {
    text(ctx, '←→ roll · ↑↓ pitch', 18, 600, '13px Verdana, "DejaVu Sans", sans-serif', 'rgba(255,243,208,0.85)', 'left');
    text(ctx, 'Shift/Ctrl throttle · Space boost', W - 18, 600,
      '13px Verdana, "DejaVu Sans", sans-serif', 'rgba(255,243,208,0.85)', 'right');
  }
}

function drawButton(ctx, b, label) {
  const grad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  grad.addColorStop(0, '#ffb347'); grad.addColorStop(1, '#e86a2f');
  ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, 'bold 25px Verdana, "DejaVu Sans", sans-serif', '#40200a');
}

function drawTitle(ctx, game) {
  text(ctx, '✦ TWELVE RINGS · ONE SUNSET · ONE RUNWAY ✦', W / 2, 74,
    'bold 19px Verdana, "DejaVu Sans", sans-serif', '#ffe9a8');
  ctx.save();
  ctx.shadowColor = 'rgba(255,150,60,0.9)'; ctx.shadowBlur = 26;
  text(ctx, 'GOLDEN CANYON', W / 2, 158, 'bold 92px Georgia, "DejaVu Serif", serif', '#fff3d0');
  ctx.restore();
  text(ctx, 'R U N', W / 2, 212, 'bold 44px Georgia, "DejaVu Serif", serif', PALETTE.amber);
  panel(ctx, 330, 238, 620, 118, 'rgba(16,22,42,0.62)');
  text(ctx, 'Fly the Kestrel SK-7 down the red-rock canyon at golden hour.', W / 2, 272,
    '19px Verdana, "DejaVu Sans", sans-serif', '#fff6e0');
  text(ctx, 'Thread all twelve glowing rings in order — gold is next.', W / 2, 302,
    '19px Verdana, "DejaVu Sans", sans-serif', '#fff6e0');
  text(ctx, 'Then land on runway 36 before the four-minute light runs out.', W / 2, 332,
    '19px Verdana, "DejaVu Sans", sans-serif', '#fff6e0');
  panel(ctx, 250, 486, 780, 88, 'rgba(16,22,42,0.62)');
  text(ctx, '←→ / A D roll      ↑↓ / W S pitch      Shift / Ctrl throttle      Space boost',
    W / 2, 516, 'bold 17px Verdana, "DejaVu Sans", sans-serif', '#ffe9a8');
  text(ctx, 'C cockpit · P pause · R restart · M sound · mouse steers, hold to boost',
    W / 2, 548, '16px Verdana, "DejaVu Sans", sans-serif', '#e8dcc0');
  drawButton(ctx, TITLE_BUTTON, '✈  TAKE OFF');
}

function drawEnd(ctx, game) {
  const won = game.phase === 'landed';
  ctx.fillStyle = won ? 'rgba(10,40,24,0.42)' : 'rgba(50,10,14,0.48)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 400, 104, 480, 452, 'rgba(14,20,40,0.88)', won ? PALETTE.gold : '#ff8060');
  ctx.save();
  if (won) { ctx.shadowColor = 'rgba(255,190,60,0.85)'; ctx.shadowBlur = 18; }
  text(ctx, won ? `★ ${game.endTitle} ★` : game.endTitle, W / 2, 158,
    'bold 33px Georgia, "DejaVu Serif", serif', won ? PALETTE.gold : '#ff9a80');
  ctx.restore();
  text(ctx, game.endReason, W / 2, 200, '16px Verdana, "DejaVu Sans", sans-serif', '#f2e8d2');
  const rows = [
    ['Rings flown', `${game.ringsFlown} / 12`],
    ['Time remaining', formatClock(game.timeLeft)],
    ['Landing', game.landingGrade || '—'],
    ['Final score', String(game.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = 262 + i * 40;
    text(ctx, label, 612, y, '17px Verdana, "DejaVu Sans", sans-serif', '#cdbb92', 'right');
    text(ctx, value, 636, y, 'bold 21px Verdana, "DejaVu Sans", sans-serif', '#ffffff', 'left');
  });
  text(ctx, won ? 'The tower kettle is already on.' : 'The canyon keeps its sunset. Try again.',
    W / 2, 448, 'italic 16px Georgia, "DejaVu Serif", serif', '#e8dcc0');
  drawButton(ctx, END_BUTTON, '↻  FLY AGAIN');
}

export function render(ctx, game, t) {
  const cam = cameraBasis(game);
  const project = projector(cam);
  drawSky(ctx, game, cam, project, t);
  drawTerrain(ctx, game, cam, project);
  drawRunway(ctx, game, cam, project, t);
  drawDressing(ctx, game, cam, project);
  drawRings(ctx, game, cam, project, t);
  if (game.camera === 'cockpit' && game.phase !== 'title') drawCockpit(ctx, game, t);
  else drawAircraft(ctx, game, t);
  if (game.phase === 'flying' || game.phase === 'paused') {
    if (game.camera === 'chase') drawChaseStrip(ctx, game);
    drawHud(ctx, game, cam, project, t);
  }
  if (game.phase === 'title') drawTitle(ctx, game);
  if (game.phase === 'landed' || game.phase === 'crashed' || game.phase === 'timeout') {
    drawEnd(ctx, game);
  }
  if (game.phase === 'paused') {
    ctx.fillStyle = 'rgba(10,14,30,0.45)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'PAUSED', W / 2, H / 2 - 16, 'bold 54px Georgia, "DejaVu Serif", serif', '#fff3d0');
    text(ctx, 'P or Esc to resume · R to restart', W / 2, H / 2 + 34,
      '17px Verdana, "DejaVu Sans", sans-serif', '#e8dcc0');
  }
}
