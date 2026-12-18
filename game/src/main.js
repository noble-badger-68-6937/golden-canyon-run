// Golden Canyon Run — entry point: input (keyboard and mouse), the render
// loop, screenshot demo states and the window.__flight test hook.
import { W, H, clamp } from './config.js';
import { FlightGame } from './flight.js';
import { render, TITLE_BUTTON, END_BUTTON } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const game = new FlightGame();
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const keys = new Set();
let mouse = null;                    // {x, y} in canvas coords while steering
let mouseDown = false;
let frozenT = null;

if (shot) {
  game.demo(shot);
  frozenT = 3.25;                    // same light, same blink, every render
}

function announce() {
  status.textContent = game.phase === 'flying'
    ? `Flying. ${game.ringsCleared} of 12 rings, score ${game.score}.`
    : game.phase === 'title' ? 'Golden Canyon Run title screen.'
    : `${game.endTitle}. Score ${game.score}.`;
}

function startFlight() {
  sound.ensure();
  game.start();
  sound.play('click');
  announce();
}

function readInput() {
  let roll = 0, pitch = 0, throttleDelta = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleDelta -= 1;
  // The mouse steers like a stick: offset from screen centre banks and
  // pitches the aeroplane; holding the button boosts.
  if (mouse && roll === 0) roll = clamp((mouse.x - W / 2) / 330, -1, 1);
  if (mouse && pitch === 0) pitch = clamp((H / 2 - mouse.y) / 260, -1, 1);
  return { roll, pitch, throttleDelta, boost: keys.has('Space') || mouseDown };
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = frozenT !== null ? frozenT : now / 1000;
  if (frozenT === null) {
    if (game.phase === 'title') {
      // Gentle demo drift behind the title so the valley feels alive.
      game.yaw = 0.06 + Math.sin(now / 5200) * 0.05;
      game.roll = Math.sin(now / 3900) * 0.14;
    } else if (game.phase === 'flying') {
      game.update(dt, readInput());
      for (const event of game.events.splice(0)) {
        sound.play(event);
        if (event === 'landed' || event === 'crash') announce();
      }
    }
    sound.setEngine(game.phase === 'flying', game.throttle, game.speed);
  }
  render(ctx, game, t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
announce();

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * W,
    y: (event.clientY - rect.top) / rect.height * H,
  };
}
const inButton = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

canvas.addEventListener('pointermove', (event) => { mouse = canvasPoint(event); });
canvas.addEventListener('pointerleave', () => { mouse = null; mouseDown = false; });
canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  const p = canvasPoint(event);
  mouse = p;
  if (game.phase === 'title' && inButton(p, TITLE_BUTTON)) startFlight();
  else if (['landed', 'crashed', 'timeout'].includes(game.phase) && inButton(p, END_BUTTON)) startFlight();
  else mouseDown = true;
});
window.addEventListener('pointerup', () => { mouseDown = false; });

window.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.repeat) return;
  sound.ensure();
  if (event.code === 'Enter' || event.code === 'Space') {
    if (game.phase !== 'flying' && game.phase !== 'paused') startFlight();
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (game.phase === 'flying') game.phase = 'paused';
    else if (game.phase === 'paused') game.phase = 'flying';
  } else if (event.code === 'KeyR') {
    if (game.phase !== 'title') startFlight();
  } else if (event.code === 'KeyC') {
    game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
    sound.play('click');
  } else if (event.code === 'KeyM') {
    sound.toggleMute();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

// Test hook: lets the headless playtest fly the real simulation, check
// ring scoring, the landing and the crash without a human at the keys.
window.__flight = {
  game,
  state: () => ({
    phase: game.phase, score: game.score, rings: game.ringsCleared,
    nextRing: game.nextRing, speed: game.speed, pos: { ...game.pos },
    camera: game.camera, timeLeft: game.timeLeft,
  }),
  start: startFlight,
  step: (seconds, input) => {
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) game.update(1 / 60, input || {});
    return window.__flight.state();
  },
  // Simple autopilot: bank and pitch toward a target point. Used by the
  // playtest to prove the course is flyable end to end.
  autopilotTo: (target, seconds) => {
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps && game.phase === 'flying'; i++) {
      const dx = target.x - game.pos.x, dz = target.z - game.pos.z;
      const dy = target.y - game.pos.y;
      let yawErr = Math.atan2(dx, dz) - game.yaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;
      const dist = Math.hypot(dx, dz);
      const wantPitch = clamp(Math.atan2(dy, Math.max(60, dist)), -0.3, 0.34);
      game.update(1 / 60, {
        roll: clamp(yawErr * 1.7, -1, 1),
        pitch: clamp((wantPitch - game.pitch) * 3.2, -1, 1),
        throttleDelta: game.speed < 54 ? 0.6 : game.speed > 66 ? -0.6 : 0,
      });
    }
    return window.__flight.state();
  },
};
