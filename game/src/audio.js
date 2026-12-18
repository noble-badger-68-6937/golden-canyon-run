// Synthesized sound for Golden Canyon Run — WebAudio only, no files.
// A puttering piston engine follows the throttle; rings chime, the stall
// horn buzzes, and a good landing earns a small brass fanfare.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  // Continuous engine: two detuned saws through a lowpass, pitch and
  // loudness tracking throttle and airspeed, plus wind noise.
  setEngine(on, throttle, speed) {
    if (!this.ctx) return;
    if (on && !this.engine) {
      const c = this.ctx;
      const osc1 = c.createOscillator(); osc1.type = 'sawtooth';
      const osc2 = c.createOscillator(); osc2.type = 'square';
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2;
      const gain = c.createGain(); gain.gain.value = 0;
      const lfo = c.createOscillator(); lfo.frequency.value = 11;
      const lfoGain = c.createGain(); lfoGain.gain.value = 0.012;
      lfo.connect(lfoGain); lfoGain.connect(gain.gain);
      osc1.connect(filter); osc2.connect(filter);
      filter.connect(gain); gain.connect(this.master);
      const noise = this.noiseSource();
      const windFilter = c.createBiquadFilter();
      windFilter.type = 'bandpass'; windFilter.frequency.value = 900;
      const windGain = c.createGain(); windGain.gain.value = 0;
      noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.master);
      osc1.start(); osc2.start(); lfo.start(); noise.start();
      this.engine = { osc1, osc2, filter, gain, windGain, lfo };
    }
    if (this.engine) {
      const t = this.ctx.currentTime;
      const rpm = 52 + throttle * 68 + speed * 0.22;
      this.engine.osc1.frequency.setTargetAtTime(rpm, t, 0.08);
      this.engine.osc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
      this.engine.lfo.frequency.setTargetAtTime(7 + throttle * 9, t, 0.1);
      this.engine.filter.frequency.setTargetAtTime(320 + throttle * 620, t, 0.1);
      this.engine.gain.gain.setTargetAtTime(on ? 0.028 + throttle * 0.05 : 0, t, 0.12);
      this.engine.windGain.gain.setTargetAtTime(on ? Math.max(0, (speed - 34)) * 0.0009 : 0, t, 0.15);
    }
  }

  noiseSource() {
    const c = this.ctx;
    const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer; src.loop = true;
    return src;
  }

  tone(freq, dur, type = 'sine', vol = 0.16, delay = 0, slideTo) {
    if (!this.ctx) return;
    const c = this.ctx, t0 = c.currentTime + delay;
    const osc = c.createOscillator(), gain = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, vol, freq, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t0 = c.currentTime + delay;
    const src = this.noiseSource();
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = freq;
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    switch (event) {
      case 'takeoff':
        this.tone(392, 0.22, 'triangle', 0.14);
        this.tone(587, 0.3, 'triangle', 0.14, 0.14);
        break;
      case 'ring':
        this.tone(880, 0.28, 'sine', 0.18);
        this.tone(1318, 0.4, 'sine', 0.15, 0.09);
        break;
      case 'ringPerfect':
        [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, 0.42, 'sine', 0.17, i * 0.08));
        break;
      case 'miss':
        this.tone(330, 0.3, 'triangle', 0.13, 0, 247);
        break;
      case 'stall':
        this.tone(196, 0.5, 'square', 0.07);
        this.tone(196, 0.5, 'square', 0.07, 0.62);
        break;
      case 'courseDone':
        [659, 880, 1108].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.16, i * 0.12));
        break;
      case 'landed':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.17, i * 0.14));
        this.noiseBurst(0.35, 0.06, 700);
        break;
      case 'crash':
        this.noiseBurst(0.9, 0.34, 380);
        this.tone(110, 0.9, 'sawtooth', 0.16, 0, 42);
        break;
      case 'click':
        this.tone(740, 0.08, 'triangle', 0.1);
        break;
    }
  }
}
