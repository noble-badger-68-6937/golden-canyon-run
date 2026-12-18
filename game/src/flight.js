// Flight model and game rules for Golden Canyon Run: a forgiving arcade
// aeroplane (bank to turn, pitch to climb, throttle against drag and
// gravity), twelve scoring rings, a timed course and a judged landing.
import { RINGS, RUNWAY, START, LIMITS, SCORE, TIME_LIMIT, RING_RADIUS, clamp } from './config.js';
import { terrainHeight } from './world.js';

export class FlightGame {
  constructor() { this.reset(); }

  reset() {
    this.phase = 'title';            // title | flying | paused | landed | crashed | timeout
    this.pos = { x: START.x, y: START.y, z: START.z };
    this.yaw = START.yaw; this.pitch = START.pitch; this.roll = 0;
    this.speed = START.speed; this.throttle = 0.62;
    this.verticalSpeed = 0; this.gForce = 1;
    this.ringsDone = RINGS.map(() => false);
    this.nextRing = 0; this.score = 0; this.timeLeft = TIME_LIMIT;
    this.elapsed = 0; this.message = ''; this.messageT = 0;
    this.endTitle = ''; this.endReason = ''; this.landingGrade = '';
    this.camera = 'chase';           // chase | cockpit
    this.events = [];                // drained by main.js for sound
    this.prevZ = this.pos.z;
    this.stallWarned = false;
  }

  start() {
    const camera = this.camera;
    this.reset();
    this.camera = camera;
    this.phase = 'flying';
    this.say('Fly the twelve golden rings, then land on runway 36');
    this.events.push('takeoff');
  }

  say(text) { this.message = text; this.messageT = 4.2; }
  get ringsCleared() { return this.ringsDone.filter(Boolean).length; }
  get altitudeAgl() { return this.pos.y - Math.max(0, terrainHeight(this.pos.x, this.pos.z)); }
  get stalled() { return this.speed < LIMITS.stallSpeed && this.phase === 'flying'; }

  // input: {pitch:-1..1 (1 = climb), roll:-1..1, throttleDelta:-1..1, boost}
  update(dt, input = {}) {
    if (this.phase !== 'flying') return;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;
    this.timeLeft -= dt;
    if (this.messageT > 0) this.messageT -= dt;
    if (this.timeLeft <= 0) return this.finish('timeout', 'OUT OF TIME',
      'The light faded over the canyon before you got home.');

    // Controls ease toward the pilot's demand; the aeroplane answers with
    // a little inertia so banking feels like flying, not sliding.
    const wantRoll = clamp(input.roll || 0, -1, 1) * LIMITS.maxRoll;
    this.roll += clamp(wantRoll - this.roll, -2.4 * dt, 2.4 * dt);
    const pitchRate = clamp(input.pitch || 0, -1, 1) * 0.85;
    this.pitch = clamp(this.pitch + pitchRate * dt - this.pitch * 0.22 * dt,
      -LIMITS.maxPitch, LIMITS.maxPitch);
    this.throttle = clamp(this.throttle + (input.throttleDelta || 0) * 0.55 * dt, 0, 1);

    // Banked lift turns the nose; a stalled wing stops answering.
    const authority = clamp((this.speed - 18) / 26, 0.15, 1);
    this.yaw += Math.sin(this.roll) * 0.62 * authority * dt;
    this.gForce = 1 / Math.max(0.35, Math.cos(this.roll));

    // Thrust against drag, gravity along the flight path, boost on top.
    const thrust = this.throttle * 26 + (input.boost ? 13 : 0);
    const drag = 0.0042 * this.speed * this.speed + Math.abs(this.roll) * 2.2;
    this.speed = clamp(this.speed + (thrust - drag - Math.sin(this.pitch) * 17) * dt,
      LIMITS.minSpeed * 0.55, LIMITS.maxSpeed);
    if (this.stalled) {
      this.pitch = clamp(this.pitch - 0.55 * dt, -LIMITS.maxPitch, LIMITS.maxPitch);
      if (!this.stallWarned) { this.events.push('stall'); this.stallWarned = true; }
    } else this.stallWarned = false;

    this.prevZ = this.pos.z;
    const cp = Math.cos(this.pitch);
    this.pos.x += Math.sin(this.yaw) * cp * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * cp * this.speed * dt;
    this.verticalSpeed = Math.sin(this.pitch) * this.speed
      - (this.stalled ? 7 : 0) + (1 - cp) * -2;
    this.pos.y += this.verticalSpeed * dt;
    if (this.pos.y > LIMITS.ceiling) { this.pos.y = LIMITS.ceiling; this.pitch = Math.min(this.pitch, 0); }

    this.checkRing();
    this.checkGround();
  }

  checkRing() {
    const i = this.nextRing;
    if (i >= RINGS.length) return;
    const ring = RINGS[i];
    // Crossing the ring's plane this step? Then judge the offset.
    if ((this.prevZ - ring.z) * (this.pos.z - ring.z) > 0) return;
    if (Math.abs(this.pos.z - ring.z) > 60) return;
    const dx = this.pos.x - ring.x, dy = this.pos.y - ring.y;
    const off = Math.hypot(dx, dy);
    if (off <= RING_RADIUS) {
      const bonus = Math.round(SCORE.centreBonus * (1 - off / RING_RADIUS));
      this.score += SCORE.ring + bonus;
      this.ringsDone[i] = true;
      this.nextRing += 1;
      this.events.push(bonus > 380 ? 'ringPerfect' : 'ring');
      this.say(bonus > 380 ? `Dead centre! +${SCORE.ring + bonus}`
        : `Ring ${i + 1} of 12  +${SCORE.ring + bonus}`);
      if (this.nextRing >= RINGS.length) {
        this.say('Course complete — bring her home to runway 36');
        this.events.push('courseDone');
      }
    } else if (off <= RING_RADIUS * 2.6) {
      this.say('Missed the ring — circle back and thread it');
      this.events.push('miss');
      // Push the plane back before the ring plane so a retry is possible:
      // the next crossing is judged again, no score lost.
      this.prevZ = ring.z - Math.sign(this.pos.z - ring.z || 1) * 4;
    }
  }

  checkGround() {
    const ground = terrainHeight(this.pos.x, this.pos.z);
    const surface = Math.max(ground, 0);
    if (this.pos.y > surface + 2.2) return;
    const onRunway = Math.abs(this.pos.x - RUNWAY.x) <= RUNWAY.halfWidth
      && this.pos.z >= RUNWAY.z0 && this.pos.z <= RUNWAY.z1;
    const gentle = this.verticalSpeed > -6.5 && Math.abs(this.roll) < 0.38
      && this.speed < 78 && this.pitch > -0.22;
    if (onRunway && gentle) return this.land();
    if (ground < 1.2) return this.finish('crashed', 'DITCHED IN THE SEA',
      'The Kestrel floats, briefly, off the canyon coast.');
    if (onRunway) return this.finish('crashed', 'HARD ARRIVAL',
      'Too fast, too steep or too banked for runway 36.');
    return this.finish('crashed', 'INTO THE CANYON WALL',
      'The terraced rock of Golden Canyon claims another wing.');
  }

  land() {
    this.pos.y = RUNWAY.elev + 2.2;
    const complete = this.nextRing >= RINGS.length;
    const smoothness = clamp(1 - Math.abs(this.verticalSpeed) / 6.5, 0, 1);
    this.landingGrade = smoothness > 0.78 ? 'GREASED IT' : smoothness > 0.45 ? 'SMOOTH' : 'FIRM BUT FAIR';
    this.score += complete
      ? SCORE.landing + Math.round(SCORE.smoothBonus * smoothness)
        + Math.round(Math.max(0, this.timeLeft) * SCORE.perSecondLeft)
      : SCORE.earlyLanding;
    this.finish('landed', complete ? 'HOME BEFORE DARK' : 'LANDED EARLY',
      complete ? `${this.landingGrade} — twelve rings and a sunset landing.`
        : `Down safely with ${this.ringsCleared} of 12 rings flown.`);
    this.events.push('landed');
  }

  finish(phase, title, reason) {
    this.phase = phase;
    this.endTitle = title;
    this.endReason = reason;
    if (phase === 'crashed' || phase === 'timeout') this.events.push('crash');
  }

  // Frozen compositions for the entry screenshots (?shot=...). Each one is
  // a real state of this same simulation, posed for the camera.
  demo(shot) {
    this.reset();
    if (shot === 'title') { this.phase = 'title'; this.pose(150, 305, -330, -0.10, -0.01, -0.14); }
    if (shot === 'flight') {
      this.phase = 'flying'; this.pose(-58, 240, 30, -0.14, 0.04, -0.26);
      this.ringsDone[0] = true; this.nextRing = 1; this.score = 940;
      this.timeLeft = 213; this.speed = 58; this.throttle = 0.68;
      this.say('Ring 1 of 12  +940');
    }
    if (shot === 'cockpit') {
      this.phase = 'flying'; this.camera = 'cockpit';
      this.pose(28, 196, 4620, -0.05, -0.04, 0.14);
      this.ringsDone.fill(true, 0, 11); this.nextRing = 11; this.score = 10480;
      this.timeLeft = 96; this.speed = 52; this.throttle = 0.55;
      this.say('Final ring ahead — then runway 36');
    }
    if (shot === 'landed') {
      this.phase = 'landed'; this.pose(2, RUNWAY.elev + 2.2, 5130, 0, 0.01, 0);
      this.ringsDone.fill(true); this.nextRing = 12; this.score = 14960;
      this.timeLeft = 74; this.speed = 17; this.throttle = 0.12;
      this.endTitle = 'HOME BEFORE DARK';
      this.endReason = 'GREASED IT — twelve rings and a sunset landing.';
      this.landingGrade = 'GREASED IT';
    }
  }

  pose(x, y, z, yaw, pitch, roll) {
    this.pos = { x, y, z }; this.yaw = yaw; this.pitch = pitch; this.roll = roll;
    this.prevZ = z;
  }
}
