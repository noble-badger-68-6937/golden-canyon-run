// Golden Canyon Run entry point: input, game loop, demo-shot states,
// and the window.__flight hook used by the headless playtest.
import { angleWrap, clamp, headingDeg } from './config.js';
import { FlightGame } from './flight.js';
import { END_BUTTON, TITLE_BUTTON, render } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const game = new FlightGame();
const sound = new SoundBank();
const keys = new Set();
const mouse = { x: 640, y: 360, down: false, seen: false };

const shot = new URLSearchParams(location.search).get('shot');
const frozen = ['flight', 'cockpit', 'title', 'landed'].includes(shot);
if (frozen) game.demo(shot);

function drainEvents() {
  for (const event of game.events.splice(0)) sound.play(event);
}

function currentInput() {
  const input = { pitch: 0, roll: 0, throttleDelta: 0, boost: false };
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.roll += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) input.pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) input.pitch -= 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) input.throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) input.throttleDelta -= 1;
  if (keys.has('Space') && game.phase === 'flying') input.boost = true;
  if (input.roll === 0 && input.pitch === 0 && mouse.seen && game.phase === 'flying') {
    input.roll = clamp((mouse.x - 640) / 330, -1, 1);
    input.pitch = clamp((360 - mouse.y) / 260, -1, 1);
    if (Math.abs(input.roll) < 0.04) input.roll = 0;
    if (Math.abs(input.pitch) < 0.04) input.pitch = 0;
  }
  if (mouse.down && game.phase === 'flying') input.boost = true;
  return input;
}

function startFlight() {
  sound.ensure();
  game.start();
  drainEvents();
}

window.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  if (event.repeat) { keys.add(event.code); return; }
  keys.add(event.code);
  sound.ensure();
  if (event.code === 'Enter' || (event.code === 'Space' && game.phase !== 'flying')) {
    if (game.phase === 'title' || ['landed', 'crashed', 'timeout'].includes(game.phase)) startFlight();
  } else if (event.code === 'KeyR') {
    if (game.phase !== 'title') startFlight();
  } else if (event.code === 'KeyC') {
    game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
    sound.play('click');
  } else if (event.code === 'KeyM') {
    sound.toggleMute();
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (game.phase === 'flying') game.phase = 'paused';
    else if (game.phase === 'paused') game.phase = 'flying';
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * 1280,
    y: ((event.clientY - rect.top) / rect.height) * 720,
  };
}
canvas.addEventListener('pointermove', (event) => {
  const p = canvasPoint(event);
  mouse.x = p.x; mouse.y = p.y; mouse.seen = true;
});
canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  const p = canvasPoint(event);
  mouse.down = true;
  const inside = (b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  if (game.phase === 'title' && inside(TITLE_BUTTON)) startFlight();
  else if (['landed', 'crashed', 'timeout'].includes(game.phase) && inside(END_BUTTON)) startFlight();
});
window.addEventListener('pointerup', () => { mouse.down = false; });

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!frozen) {
    game.update(dt, currentInput());
    drainEvents();
    sound.updateEngine(game);
  }
  render(ctx, game, frozen ? 3.25 : now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
canvas.focus();

// Headless-playtest / debugging hook.
function step(seconds, input = {}) {
  const chunks = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < chunks && game.phase === 'flying'; i++) {
    game.update(seconds / chunks, input);
  }
  drainEvents();
  return state();
}
function autopilotTo(target, seconds) {
  const chunks = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < chunks && game.phase === 'flying'; i++) {
    const dx = target.x - game.x, dy = target.y - game.y, dz = target.z - game.z;
    const dist = Math.max(1, Math.hypot(dx, dy, dz));
    const yawError = angleWrap(Math.atan2(dx, dz) - game.yaw);
    const wantPitch = clamp(Math.asin(clamp(dy / dist, -1, 1)), -0.45, 0.45);
    game.update(seconds / chunks, {
      roll: clamp(yawError * 2.4, -1, 1),
      pitch: clamp((wantPitch - game.pitch) * 2.6, -1, 1),
      throttleDelta: game.speed < 54 ? 1 : game.speed > 66 ? -1 : 0,
      boost: false,
    });
  }
  drainEvents();
  return state();
}
function state() {
  return {
    phase: game.phase,
    rings: game.ringsFlown,
    nextRing: game.nextRing,
    score: game.score,
    timeLeft: Math.round(game.timeLeft),
    x: Math.round(game.x), y: Math.round(game.y), z: Math.round(game.z),
    heading: Math.round(headingDeg(game.yaw)),
    speed: Math.round(game.speed),
    camera: game.camera,
  };
}
window.__flight = { game, state, start: startFlight, step, autopilotTo };
