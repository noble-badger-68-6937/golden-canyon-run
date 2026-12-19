// Flight model and course rules for Golden Canyon Run.
// Phases: title -> flying -> paused / landed / crashed / timeout.
// Sound is decoupled: update() pushes named events, main drains them.
import { LIMITS, RINGS, RUNWAY, SCORE, START, clamp } from './config.js';
import { terrainHeight } from './world.js';

export class FlightGame {
  constructor() { this.reset(); }

  reset() {
    this.phase = 'title';
    this.camera = 'chase';
    this.x = START.x; this.y = START.y; this.z = START.z;
    this.yaw = START.yaw; this.pitch = START.pitch; this.roll = 0;
    this.speed = START.speed; this.throttle = START.throttle;
    this.verticalSpeed = 0; this.gForce = 1; this.stalled = false;
    this.score = 0; this.nextRing = 0;
    this.ringsDone = RINGS.map(() => false);
    this.timeLeft = LIMITS.time; this.elapsed = 0;
    this.message = ''; this.messageUntil = 0;
    this.endTitle = ''; this.endReason = ''; this.landingGrade = '';
    this.events = []; this.prevRingZ = null; this.stallWarned = false;
    this.demoTime = 0;
    return this;
  }

  start() {
    const camera = this.camera;
    this.reset();
    this.camera = camera;
    this.phase = 'flying';
    this.say('Through the gold rings — twelve before dark', 4);
    this.events.push('takeoff');
    return this;
  }

  pose(x, y, z, yaw, pitch, roll) {
    this.x = x; this.y = y; this.z = z;
    this.yaw = yaw; this.pitch = pitch; this.roll = roll;
    this.prevRingZ = null;
    return this;
  }

  say(text, seconds = 3) {
    this.message = text;
    this.messageUntil = this.elapsed + seconds;
  }

  get ringsFlown() { return this.ringsDone.filter(Boolean).length; }
  get groundHeight() { return Math.max(terrainHeight(this.x, this.z), 0); }
  get agl() { return this.y - this.groundHeight; }

  // input: { pitch -1..1 climb, roll -1..1, throttleDelta, boost }
  update(dt, input = {}) {
    dt = Math.min(dt, 0.05);
    if (this.phase === 'title') {
      this.demoTime += dt;
      this.yaw = Math.sin(this.demoTime * 0.22) * 0.10 - 0.02;
      this.roll = Math.sin(this.demoTime * 0.31) * 0.16;
      this.pitch = 0.01 + Math.sin(this.demoTime * 0.4) * 0.02;
      return;
    }
    if (this.phase !== 'flying') return;
    this.elapsed += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      return this.finish('timeout', 'OUT OF LIGHT', 'The sun set over the canyon.');
    }
    const pitchIn = clamp(input.pitch || 0, -1, 1);
    const rollIn = clamp(input.roll || 0, -1, 1);
    const targetRoll = rollIn * LIMITS.maxRoll;
    const rollStep = 2.4 * dt;
    this.roll += clamp(targetRoll - this.roll, -rollStep, rollStep);
    this.pitch = clamp(
      this.pitch + pitchIn * 0.85 * dt - this.pitch * 0.22 * dt,
      -LIMITS.maxPitch, LIMITS.maxPitch);
    this.throttle = clamp(this.throttle + clamp(input.throttleDelta || 0, -1, 1) * 0.55 * dt, 0, 1);
    const authority = clamp((this.speed - 18) / 26, 0.15, 1);
    this.yaw += Math.sin(this.roll) * 0.62 * authority * dt;
    this.gForce = 1 / Math.max(0.35, Math.cos(this.roll));
    const thrust = this.throttle * 26 + (input.boost ? 13 : 0);
    const drag = 0.0042 * this.speed * this.speed + Math.abs(this.roll) * 2.2;
    this.speed = clamp(
      this.speed + (thrust - drag - Math.sin(this.pitch) * 17) * dt,
      LIMITS.minSpeed, LIMITS.maxSpeed);
    this.stalled = this.speed < LIMITS.stallSpeed;
    if (this.stalled) {
      this.pitch -= 0.55 * dt;
      if (!this.stallWarned) { this.events.push('stall'); this.stallWarned = true; }
    } else if (this.speed > LIMITS.stallSpeed + 4) this.stallWarned = false;
    const cosPitch = Math.cos(this.pitch);
    this.verticalSpeed = Math.sin(this.pitch) * this.speed
      - (this.stalled ? 7 : 0) - (1 - cosPitch) * 2;
    this.x += Math.sin(this.yaw) * cosPitch * this.speed * dt;
    this.z += Math.cos(this.yaw) * cosPitch * this.speed * dt;
    this.y = Math.min(this.y + this.verticalSpeed * dt, LIMITS.ceiling);
    this.checkRing();
    if (this.phase === 'flying') this.checkGround();
  }

  checkRing() {
    if (this.nextRing >= RINGS.length) return;
    const ring = RINGS[this.nextRing];
    const relZ = this.z - ring.z;
    if (this.prevRingZ === null) { this.prevRingZ = relZ; return; }
    const crossed = (this.prevRingZ < 0 && relZ >= 0) || (this.prevRingZ > 0 && relZ <= 0);
    if (crossed && Math.abs(relZ - this.prevRingZ) <= 60) {
      const offset = Math.hypot(this.x - ring.x, this.y - ring.y);
      if (offset <= ring.radius) {
        const bonus = Math.round(SCORE.ringBonus * (1 - offset / ring.radius));
        const gained = SCORE.ringBase + bonus;
        this.score += gained;
        this.ringsDone[this.nextRing] = true;
        const flown = this.nextRing + 1;
        this.nextRing++;
        this.prevRingZ = null;
        this.events.push(bonus > SCORE.perfectBonus ? 'ringPerfect' : 'ring');
        if (this.nextRing >= RINGS.length) {
          this.say('Course complete — bring her home to runway 36', 6);
          this.events.push('courseDone');
        } else this.say(`Ring ${flown} of 12 +${gained}`, 3);
        return;
      }
      if (offset <= ring.radius * 2.6) {
        this.say(`Missed ring ${this.nextRing + 1} — circle back`, 3);
        this.events.push('miss');
        this.prevRingZ = -relZ || -1; // re-arm so a retry crossing counts
        return;
      }
    }
    this.prevRingZ = relZ;
  }

  checkGround() {
    const h = terrainHeight(this.x, this.z);
    if (this.y > Math.max(h, 0) + 2.2) return;
    const onRunway = Math.abs(this.x - RUNWAY.x) <= RUNWAY.halfWidth
      && this.z >= RUNWAY.z0 && this.z <= RUNWAY.z1;
    const gentle = this.verticalSpeed > LIMITS.landSink
      && Math.abs(this.roll) < LIMITS.landRoll
      && this.speed < LIMITS.landSpeed && this.pitch > LIMITS.landPitch;
    if (onRunway && gentle) return this.land();
    if (h < 1.2) return this.finish('crashed', 'DITCHED IN THE SEA', 'The Kestrel floats, briefly, off the village shore.');
    if (onRunway) return this.finish('crashed', 'HARD ARRIVAL', 'Runway 36 deserved a gentler hello.');
    return this.finish('crashed', 'INTO THE CANYON WALL', 'Red rock wins every argument.');
  }

  land() {
    const smoothness = clamp(1 - Math.abs(this.verticalSpeed) / 6.5, 0, 1);
    this.landingGrade = smoothness > 0.78 ? 'GREASED IT'
      : smoothness > 0.45 ? 'SMOOTH' : 'FIRM BUT FAIR';
    this.y = RUNWAY.elev + 2.2;
    this.pitch = 0; this.roll = 0;
    if (this.nextRing >= RINGS.length) {
      this.score += SCORE.courseLanding + Math.round(SCORE.smoothBonus * smoothness)
        + SCORE.perSecondLeft * Math.floor(this.timeLeft);
      this.finish('landed', 'HOME BEFORE DARK', `${this.landingGrade} — twelve rings and tea at the tower.`);
    } else {
      this.score += SCORE.earlyLanding;
      this.finish('landed', 'LANDED EARLY', `${this.landingGrade} — but ${RINGS.length - this.ringsFlown} rings still glow out there.`);
    }
    this.events.push('landed');
  }

  finish(phase, title, reason) {
    this.phase = phase;
    this.endTitle = title;
    this.endReason = reason;
    if (phase === 'crashed' || phase === 'timeout') this.events.push('crash');
  }

  // Frozen poses for the entry screenshots (?shot=…), t = 3.25 s.
  demo(name) {
    this.reset();
    this.elapsed = 3.25; this.demoTime = 3.25;
    if (name === 'flight') {
      this.phase = 'flying';
      this.pose(-58, 240, 30, -0.14, 0.04, -0.26);
      this.ringsDone[0] = true; this.nextRing = 1;
      this.score = 940; this.timeLeft = 213; this.speed = 58; this.throttle = 0.68;
      this.verticalSpeed = 2.3; this.gForce = 1.04;
      this.say('Ring 1 of 12 +940', 99);
    } else if (name === 'cockpit') {
      this.phase = 'flying'; this.camera = 'cockpit';
      this.pose(28, 196, 4620, -0.05, -0.04, 0.14);
      this.ringsDone.fill(true, 0, 11); this.nextRing = 11;
      this.score = 10480; this.timeLeft = 96; this.speed = 52; this.throttle = 0.55;
      this.verticalSpeed = -2.1; this.gForce = 1.01;
      this.say('Final ring ahead — then runway 36', 99);
    } else if (name === 'title') {
      this.pose(150, 305, -330, -0.10, -0.01, -0.14);
      this.speed = 56; this.throttle = 0.62;
    } else if (name === 'landed') {
      this.phase = 'landed'; this.camera = 'chase';
      this.pose(2, 6.2, 5130, 0, 0, 0);
      this.ringsDone.fill(true); this.nextRing = 12;
      this.score = 14960; this.timeLeft = 74; this.speed = 17; this.throttle = 0.12;
      this.landingGrade = 'GREASED IT';
      this.endTitle = 'HOME BEFORE DARK';
      this.endReason = 'GREASED IT — twelve rings and tea at the tower.';
    }
    return this;
  }
}
