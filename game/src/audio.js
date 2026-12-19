// Sound for Golden Canyon Run, all synthesised with WebAudio: a puttering
// piston engine (detuned saws through a lowpass, an 11 Hz putter LFO and
// bandpass wind noise) whose pitch and gain follow throttle and speed,
// plus chimes, buzzes and fanfares for the game events. The context is
// created lazily on the first user gesture, as browsers require.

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
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  startEngine() {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain).connect(this.master);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 72;
    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 74.5;
    const oscC = ctx.createOscillator();
    oscC.type = 'square';
    oscC.frequency.value = 36;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    oscA.connect(filter);
    oscB.connect(filter);
    oscC.connect(subGain).connect(filter);

    // The putter: an 11 Hz LFO chopping the engine gain.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);

    // Wind: looping noise through a bandpass that opens with speed.
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(2);
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(this.master);

    oscA.start(); oscB.start(); oscC.start(); lfo.start(); noise.start();
    this.engine = { oscA, oscB, oscC, filter, gain, windFilter, windGain };
  }

  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Called every frame while flying; silent on the title screen.
  updateEngine(throttle, speed, flying) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const base = 58 + throttle * 74 + speed * 0.35;
    this.engine.oscA.frequency.setTargetAtTime(base, t, 0.08);
    this.engine.oscB.frequency.setTargetAtTime(base * 1.035, t, 0.08);
    this.engine.oscC.frequency.setTargetAtTime(base / 2, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.035 + throttle * 0.05 : 0, t, 0.15);
    this.engine.windGain.gain.setTargetAtTime(flying ? Math.min(0.05, speed * 0.0007) : 0, t, 0.2);
    this.engine.windFilter.frequency.setTargetAtTime(500 + speed * 14, t, 0.2);
  }

  tone(freq, { at = 0, dur = 0.18, type = 'sine', gain = 0.16, slideTo = null } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env).connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  noiseBurst({ at = 0, dur = 0.4, gain = 0.2, freq = 900 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + at;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(dur + 0.1);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq, start);
    filter.frequency.exponentialRampToValueAtTime(90, start + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    source.connect(filter).connect(env).connect(this.master);
    source.start(start);
    source.stop(start + dur + 0.05);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    switch (event) {
      case 'takeoff':
        this.tone(392, { dur: 0.16, type: 'triangle' });
        this.tone(587, { at: 0.14, dur: 0.24, type: 'triangle' });
        break;
      case 'ring':
        this.tone(880, { dur: 0.22 });
        this.tone(1318, { at: 0.09, dur: 0.3 });
        break;
      case 'ringPerfect':
        [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, { at: i * 0.08, dur: 0.32 }));
        break;
      case 'miss':
        this.tone(330, { dur: 0.35, type: 'triangle', slideTo: 196 });
        break;
      case 'stall':
        this.tone(185, { dur: 0.16, type: 'square', gain: 0.07 });
        this.tone(185, { at: 0.22, dur: 0.16, type: 'square', gain: 0.07 });
        break;
      case 'courseDone':
        [659, 880, 1046].forEach((f, i) => this.tone(f, { at: i * 0.11, dur: 0.34, type: 'triangle' }));
        break;
      case 'landed':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, { at: i * 0.13, dur: 0.5, type: 'triangle' }));
        this.noiseBurst({ dur: 0.5, gain: 0.06, freq: 1400 });
        break;
      case 'crash':
        this.noiseBurst({ dur: 0.8, gain: 0.3, freq: 1100 });
        this.tone(160, { dur: 0.7, type: 'sawtooth', gain: 0.12, slideTo: 40 });
        break;
      case 'click':
        this.tone(1046, { dur: 0.07, type: 'triangle', gain: 0.08 });
        break;
      default:
        break;
    }
  }
}
