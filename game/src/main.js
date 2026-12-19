// Golden Canyon Run — entry point. Wires keyboard and mouse input to the
// flight model, runs the render loop, drains sound events, supports the
// frozen ?shot= demo states for screenshots, and exposes window.__flight
// so the playtest can autopilot the course headlessly.

import { VIEW, clamp } from './config.js';
import { FlightGame } from './flight.js';
import { drawScene, TITLE_BUTTON, END_BUTTON } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const game = new FlightGame();
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const frozen = ['flight', 'cockpit', 'title', 'landed'].includes(shot);
if (frozen) game.demo(shot);

const keys = new Set();
const mouse = { x: VIEW.width / 2, y: VIEW.height / 2, down: false, seen: false };

function setStatus() {
  if (!status) return;
  status.textContent =
    `Golden Canyon Run — ${game.phase}, rings ${game.ringsFlown}/12, score ${game.score}`;
}

function beginFlight() {
  sound.ensure();
  sound.play('click');
  game.start();
}

function togglePause() {
  if (game.phase === 'flying') game.phase = 'paused';
  else if (game.phase === 'paused') game.phase = 'flying';
}

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
    event.preventDefault();
  }
  keys.add(code);
  if (event.repeat) return;
  sound.ensure();
  if (code === 'Enter' || (code === 'Space' && game.phase !== 'flying')) {
    if (game.phase === 'title' || game.phase === 'landed' ||
        game.phase === 'crashed' || game.phase === 'timeout') beginFlight();
  } else if (code === 'KeyP' || code === 'Escape') {
    togglePause();
  } else if (code === 'KeyR') {
    if (game.phase !== 'title') beginFlight();
  } else if (code === 'KeyC') {
    game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
  } else if (code === 'KeyM') {
    sound.setMuted(!sound.muted);
    game.say(sound.muted ? 'Sound off' : 'Sound on', 1.6);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
  };
}

canvas.addEventListener('mousemove', (event) => {
  const p = canvasPoint(event);
  mouse.x = p.x;
  mouse.y = p.y;
  mouse.seen = true;
});
canvas.addEventListener('mousedown', (event) => {
  sound.ensure();
  const p = canvasPoint(event);
  mouse.down = true;
  const inButton = (b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  if (game.phase === 'title' && inButton(TITLE_BUTTON)) beginFlight();
  else if (['landed', 'crashed', 'timeout'].includes(game.phase) && inButton(END_BUTTON)) beginFlight();
});
window.addEventListener('mouseup', () => { mouse.down = false; });

function readInput() {
  let roll = 0;
  let pitch = 0;
  let throttleDelta = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleDelta -= 1;
  const boost = keys.has('Space') || mouse.down;
  // The mouse steers only while no steering key is held.
  if (roll === 0 && pitch === 0 && mouse.seen && game.phase === 'flying') {
    roll = clamp((mouse.x - VIEW.width / 2) / 330, -1, 1);
    pitch = clamp((VIEW.height / 2 - mouse.y) / 260, -1, 1);
    if (Math.abs(roll) < 0.06) roll = 0;
    if (Math.abs(pitch) < 0.06) pitch = 0;
  }
  return { roll, pitch, throttleDelta, boost };
}

function drainEvents() {
  while (game.events.length) sound.play(game.events.shift());
}

let last = performance.now();
let titleTime = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!frozen) {
    if (game.phase === 'title') {
      // Gentle demo drift behind the title card.
      titleTime += dt;
      game.yaw = -0.10 + Math.sin(titleTime * 0.16) * 0.05;
      game.roll = -0.14 + Math.sin(titleTime * 0.23) * 0.06;
      game.elapsed = titleTime;
    } else if (game.phase === 'flying') {
      game.update(dt, readInput());
    }
    drainEvents();
    sound.updateEngine(game.throttle, game.speed, game.phase === 'flying');
    setStatus();
  }
  drawScene(ctx, game, frozen ? 3.25 : now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hook: state snapshot, fixed-step simulation and a simple autopilot
// that banks and pitches toward a target while holding a cruise speed.
window.__flight = {
  game,
  state() {
    return {
      phase: game.phase,
      camera: game.camera,
      rings: game.ringsFlown,
      nextRing: game.nextRing,
      score: game.score,
      timeLeft: Math.round(game.timeLeft),
      x: Math.round(game.x), y: Math.round(game.y), z: Math.round(game.z),
      speed: Math.round(game.speed),
    };
  },
  start() {
    game.start();
    return this.state();
  },
  step(seconds, input = {}) {
    let remaining = seconds;
    while (remaining > 0 && game.phase === 'flying') {
      const dt = Math.min(remaining, 0.05);
      game.update(dt, input);
      remaining -= dt;
    }
    game.events.length = 0;
    return this.state();
  },
  autopilotTo(target, seconds) {
    let remaining = seconds;
    while (remaining > 0 && game.phase === 'flying') {
      const dt = Math.min(remaining, 0.05);
      const dx = target.x - game.x;
      const dy = target.y - game.y;
      const dz = target.z - game.z;
      const desiredYaw = Math.atan2(dx, dz);
      let yawError = desiredYaw - game.yaw;
      while (yawError > Math.PI) yawError -= Math.PI * 2;
      while (yawError < -Math.PI) yawError += Math.PI * 2;
      const horizontal = Math.max(30, Math.hypot(dx, dz));
      const desiredPitch = clamp(Math.atan2(dy, horizontal), -0.4, 0.4);
      const roll = clamp(yawError * 1.6, -1, 1);
      const pitch = clamp((desiredPitch - game.pitch) * 3, -1, 1);
      // Hold a cruise band of roughly 54-66 m/s.
      game.throttle = clamp(game.throttle + (60 - game.speed) * 0.004, 0.25, 1);
      game.update(dt, { roll, pitch });
      remaining -= dt;
    }
    game.events.length = 0;
    return this.state();
  },
};
