// Procedural WebAudio: a puttering Kestrel engine, wind, and chimes.
// Everything is synthesised on first user gesture; no audio assets.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  startEngine() {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2;
    const gain = ctx.createGain(); gain.gain.value = 0;
    filter.connect(gain); gain.connect(this.master);
    const oscs = [];
    for (const [type, detune, level] of [['sawtooth', -7, 0.5], ['sawtooth', 6, 0.5], ['square', 0, 0.22]]) {
      const osc = ctx.createOscillator();
      osc.type = type; osc.frequency.value = 62; osc.detune.value = detune;
      const og = ctx.createGain(); og.gain.value = level;
      osc.connect(og); og.connect(filter); osc.start();
      oscs.push(osc);
    }
    // 11 Hz putter: an LFO chopping the engine gain like a flat-four at idle.
    const lfo = ctx.createOscillator(); lfo.frequency.value = 11;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain); lfoGain.connect(gain.gain); lfo.start();
    // Wind: looped noise through a bandpass that opens with airspeed.
    const noise = this.noiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.master);
    noise.start();
    this.engine = { oscs, filter, gain, windFilter, windGain };
  }

  noiseSource() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    return src;
  }

  // Called every frame while flying; silent on title/end screens.
  updateEngine(game) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const flying = game.phase === 'flying' || game.phase === 'paused';
    const rpm = 52 + game.throttle * 74 + game.speed * 0.35;
    for (const osc of this.engine.oscs) osc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(320 + game.throttle * 700, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.028 + game.throttle * 0.05 : 0, t, 0.15);
    this.engine.windFilter.frequency.setTargetAtTime(420 + game.speed * 16, t, 0.2);
    this.engine.windGain.gain.setTargetAtTime(
      flying ? Math.min(0.05, game.speed * 0.0007) : 0, t, 0.2);
  }

  tone(freq, { at = 0, dur = 0.25, type = 'sine', level = 0.16, slide = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(level, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noiseBurst({ at = 0, dur = 0.4, level = 0.2, freq = 900 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + at;
    const src = this.noiseSource();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    switch (event) {
      case 'takeoff':
        this.tone(392, { dur: 0.22, type: 'triangle' });
        this.tone(587, { at: 0.14, dur: 0.34, type: 'triangle' });
        break;
      case 'ring':
        this.tone(880, { dur: 0.3, level: 0.14 });
        this.tone(1318, { at: 0.07, dur: 0.36, level: 0.12 });
        break;
      case 'ringPerfect':
        [784, 988, 1175, 1568].forEach((f, i) =>
          this.tone(f, { at: i * 0.07, dur: 0.34, level: 0.13 }));
        break;
      case 'miss':
        this.tone(520, { dur: 0.34, type: 'triangle', slide: -240, level: 0.11 });
        break;
      case 'stall':
        this.tone(196, { dur: 0.16, type: 'square', level: 0.07 });
        this.tone(196, { at: 0.2, dur: 0.16, type: 'square', level: 0.07 });
        break;
      case 'courseDone':
        [659, 784, 988].forEach((f, i) =>
          this.tone(f, { at: i * 0.1, dur: 0.4, type: 'triangle', level: 0.14 }));
        break;
      case 'landed':
        [523, 659, 784, 1047].forEach((f, i) =>
          this.tone(f, { at: i * 0.11, dur: 0.5, type: 'triangle', level: 0.15 }));
        this.noiseBurst({ dur: 0.5, level: 0.05, freq: 1400 });
        break;
      case 'crash':
        this.noiseBurst({ dur: 0.8, level: 0.3, freq: 500 });
        this.tone(160, { dur: 0.8, type: 'sawtooth', slide: -110, level: 0.12 });
        break;
      case 'click':
        this.tone(740, { dur: 0.07, type: 'triangle', level: 0.08 });
        break;
    }
  }
}
