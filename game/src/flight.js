// Flight model and game state for Golden Canyon Run: a forgiving arcade
// aeroplane (bank to turn, pitch to climb, throttle for speed, a real stall
// if you get slow), twelve rings to thread in order, then a graded landing
// on runway 36 before the light runs out. Sound is driven off the events
// queue, which main drains every frame.

import { START, RUNWAY, RINGS, RING_RADIUS, LIMITS, SCORE, clamp } from './config.js';
import { terrainHeight } from './world.js';

export class FlightGame {
  constructor() {
    this.reset();
  }

  reset() {
    this.phase = 'title'; // title | flying | paused | landed | crashed | timeout
    this.camera = 'chase'; // chase | cockpit
    this.x = START.x; this.y = START.y; this.z = START.z;
    this.yaw = START.yaw; this.pitch = START.pitch; this.roll = 0;
    this.speed = START.speed;
    this.throttle = START.throttle;
    this.verticalSpeed = 0;
    this.gForce = 1;
    this.stalled = false;
    this.score = 0;
    this.nextRing = 0;
    this.ringsDone = RINGS.map(() => false);
    this.timeLeft = LIMITS.timeSeconds;
    this.elapsed = 0;
    this.message = '';
    this.messageUntil = 0;
    this.endTitle = '';
    this.endReason = '';
    this.landingGrade = '';
    this.events = [];
    this.prevRingZ = this.z - (RINGS[0]?.z ?? 0);
    this.stallWarned = false;
  }

  start() {
    const camera = this.camera;
    this.reset();
    this.camera = camera;
    this.phase = 'flying';
    this.say('Thread the gold rings — twelve of them, then home to runway 36');
    this.events.push('takeoff');
  }

  // Place the aeroplane directly; used by the demo shots and the playtest.
  pose(x, y, z, yaw, pitch, roll) {
    this.x = x; this.y = y; this.z = z;
    this.yaw = yaw; this.pitch = pitch; this.roll = roll;
    const ring = RINGS[this.nextRing];
    this.prevRingZ = ring ? z - ring.z : 0;
  }

  say(text, seconds = 3.2) {
    this.message = text;
    this.messageUntil = this.elapsed + seconds;
  }

  get ringsFlown() {
    return this.ringsDone.filter(Boolean).length;
  }

  get courseComplete() {
    return this.nextRing >= RINGS.length;
  }

  // input: { pitch -1..1 climb, roll -1..1, throttleDelta, boost }
  update(dt, input = {}) {
    if (this.phase !== 'flying') return;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finish('timeout', 'OUT OF LIGHT', 'The sun dropped behind the canyon wall.');
      return;
    }

    const pitchIn = clamp(input.pitch || 0, -1, 1);
    const rollIn = clamp(input.roll || 0, -1, 1);
    if (input.throttleDelta) {
      this.throttle = clamp(this.throttle + input.throttleDelta * 0.55 * dt, 0, 1);
    }

    // Roll eases toward the stick; pitch has a gentle self-centring.
    const targetRoll = rollIn * LIMITS.maxRoll;
    const rollStep = 2.4 * dt;
    this.roll += clamp(targetRoll - this.roll, -rollStep, rollStep);
    this.pitch += pitchIn * 0.85 * dt - this.pitch * 0.22 * dt;
    this.pitch = clamp(this.pitch, -LIMITS.maxPitch, LIMITS.maxPitch);

    // Banked flight turns the nose; slow flight barely turns at all.
    const authority = clamp((this.speed - 18) / 26, 0.15, 1);
    this.yaw += Math.sin(this.roll) * 0.62 * authority * dt;
    this.gForce = 1 / Math.max(0.35, Math.cos(this.roll));

    const thrust = this.throttle * 26 + (input.boost ? 13 : 0);
    const drag = 0.0042 * this.speed * this.speed + Math.abs(this.roll) * 2.2;
    this.speed += (thrust - drag - Math.sin(this.pitch) * 17) * dt;
    this.speed = clamp(this.speed, LIMITS.minSpeed, LIMITS.maxSpeed);

    // Stall: below stall speed the nose drops and she sinks.
    this.stalled = this.speed < LIMITS.stallSpeed;
    if (this.stalled) {
      this.pitch = clamp(this.pitch - 0.55 * dt, -LIMITS.maxPitch, LIMITS.maxPitch);
      if (!this.stallWarned) {
        this.stallWarned = true;
        this.events.push('stall');
        this.say('Stalling — nose down, power on!');
      }
    } else if (this.speed > LIMITS.stallSpeed + 6) {
      this.stallWarned = false;
    }

    const cosPitch = Math.cos(this.pitch);
    this.x += Math.sin(this.yaw) * cosPitch * this.speed * dt;
    this.z += Math.cos(this.yaw) * cosPitch * this.speed * dt;
    this.verticalSpeed =
      Math.sin(this.pitch) * this.speed - (this.stalled ? 7 : 0) - (1 - cosPitch) * 2;
    this.y += this.verticalSpeed * dt;
    if (this.y > LIMITS.ceiling) this.y = LIMITS.ceiling;

    this.checkRing();
    this.checkGround();
  }

  checkRing() {
    const ring = RINGS[this.nextRing];
    if (!ring) return;
    const relZ = this.z - ring.z;
    const crossed = (this.prevRingZ < 0 && relZ >= 0) || (this.prevRingZ > 0 && relZ <= 0);
    if (crossed && Math.abs(relZ) <= 60) {
      const offset = Math.hypot(this.x - ring.x, this.y - ring.y);
      if (offset <= RING_RADIUS) {
        const bonus = Math.round(SCORE.ringBonus * (1 - offset / RING_RADIUS));
        const gained = SCORE.ringBase + bonus;
        this.score += gained;
        this.ringsDone[this.nextRing] = true;
        this.nextRing += 1;
        this.events.push(bonus > 380 ? 'ringPerfect' : 'ring');
        if (this.courseComplete) {
          this.events.push('courseDone');
          this.say('Course complete — bring her home to runway 36', 5);
        } else {
          this.say(`Ring ${this.nextRing} of ${RINGS.length}  +${gained}`);
        }
        const next = RINGS[this.nextRing];
        this.prevRingZ = next ? this.z - next.z : 0;
        return;
      }
      if (offset <= RING_RADIUS * 2.6) {
        this.events.push('miss');
        this.say(`Missed ring ${this.nextRing + 1} — circle back and thread it`);
        // Re-arm so the retry crossing counts.
        this.prevRingZ = relZ === 0 ? -1 : -Math.sign(relZ);
        return;
      }
    }
    this.prevRingZ = relZ;
  }

  checkGround() {
    const ground = Math.max(terrainHeight(this.x, this.z), 0);
    if (this.y > ground + 2.2) return;
    const onRunway =
      Math.abs(this.x - RUNWAY.x) <= RUNWAY.halfWidth &&
      this.z >= RUNWAY.z0 && this.z <= RUNWAY.z1;
    const gentle =
      this.verticalSpeed > -6.5 &&
      Math.abs(this.roll) < 0.38 &&
      this.speed < 78 &&
      this.pitch > -0.22;
    if (onRunway && gentle) {
      this.land();
      return;
    }
    const h = terrainHeight(this.x, this.z);
    if (h < 1.2) {
      this.finish('crashed', 'DITCHED IN THE SEA', 'The Kestrel settled into the evening swell.');
    } else if (onRunway) {
      this.finish('crashed', 'HARD ARRIVAL', 'Too fast, too steep, or too banked for runway 36.');
    } else {
      this.finish('crashed', 'INTO THE CANYON WALL', 'The red rock always wins an argument.');
    }
    this.events.push('crash');
  }

  land() {
    const smoothness = clamp(1 - Math.abs(this.verticalSpeed) / 6.5, 0, 1);
    this.landingGrade =
      smoothness > 0.78 ? 'GREASED IT' : smoothness > 0.45 ? 'SMOOTH' : 'FIRM BUT FAIR';
    this.y = RUNWAY.elev + 2.2;
    this.pitch = 0;
    this.roll = 0;
    if (this.courseComplete) {
      this.score += SCORE.courseComplete +
        Math.round(SCORE.landingSmooth * smoothness) +
        SCORE.perSecondLeft * Math.floor(this.timeLeft);
      this.finish('landed', 'HOME BEFORE DARK', `${this.landingGrade} — twelve rings and a sunset landing.`);
    } else {
      this.score += SCORE.landedEarly;
      this.finish('landed', 'LANDED EARLY', `${this.landingGrade} — but the rings are still out there.`);
    }
    this.events.push('landed');
  }

  finish(phase, title, reason) {
    this.phase = phase;
    this.endTitle = title;
    this.endReason = reason;
  }

  // Frozen demo states for the entry screenshots (?shot=…), t = 3.25.
  demo(name) {
    this.reset();
    this.elapsed = 3.25;
    if (name === 'flight') {
      this.phase = 'flying';
      this.ringsDone[0] = true;
      this.nextRing = 1;
      this.score = 940;
      this.timeLeft = 213;
      this.speed = 58;
      this.throttle = 0.68;
      this.pose(-58, 240, 30, -0.14, 0.04, -0.26);
      this.say('Ring 1 of 12  +940', 99);
    } else if (name === 'cockpit') {
      this.phase = 'flying';
      this.camera = 'cockpit';
      for (let i = 0; i < 11; i++) this.ringsDone[i] = true;
      this.nextRing = 11;
      this.score = 10480;
      this.timeLeft = 96;
      this.speed = 52;
      this.throttle = 0.55;
      this.pose(28, 196, 4620, -0.05, -0.04, 0.14);
      this.say('Final ring ahead — then runway 36', 99);
    } else if (name === 'landed') {
      this.ringsDone.fill(true);
      this.nextRing = RINGS.length;
      this.score = 14960;
      this.timeLeft = 74;
      this.speed = 17;
      this.throttle = 0.12;
      this.landingGrade = 'GREASED IT';
      this.pose(2, 6.2, 5130, 0, 0, 0);
      this.finish('landed', 'HOME BEFORE DARK', 'GREASED IT — twelve rings and a sunset landing.');
    } else {
      // title
      this.pose(150, 305, -330, -0.10, -0.01, -0.14);
      this.speed = 56;
      this.throttle = 0.62;
    }
    this.events.length = 0;
  }
}
