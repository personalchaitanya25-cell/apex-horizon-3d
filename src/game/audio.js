/**
 * Procedural Web Audio synthesizer for instant-loading, mobile-safe
 * realistic engine notes, 6-gear upshifts, nitro jet roar, tire screech,
 * Doppler near-miss whoosh, rising coin chimes, crash crunch, and UI taps.
 */
const ENGINE_PROFILES = {
  veloce: {
    // Smooth Twin-Turbo V8 GT
    baseIdle: 82, maxRange: 195, gearStep: 16,
    orders: [1.0, 2.0, 3.0, 1.5], oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'triangle'],
    mix: [0.34, 0.24, 0.14, 0.14], hp: 74, lpBase: 520, lpRange: 1650,
    formant: 420, formantQ: 1.0, rasp: 980, raspGain: 4.0,
    sat: 1.9, turbo: 0.18, air: 0.14, ev: false
  },
  apex_rs: {
    // High-Rev Track Flat-Plane V8
    baseIdle: 90, maxRange: 228, gearStep: 18,
    orders: [1.0, 2.0, 3.0, 4.0], oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'triangle'],
    mix: [0.28, 0.26, 0.18, 0.12], hp: 80, lpBase: 580, lpRange: 1980,
    formant: 500, formantQ: 1.05, rasp: 1180, raspGain: 4.6,
    sat: 2.05, turbo: 0.14, air: 0.16, ev: false
  },
  fury_v10: {
    // Deep Throaty Cross-Plane V10 Muscle
    baseIdle: 74, maxRange: 175, gearStep: 15,
    orders: [1.0, 1.5, 2.5, 3.0], oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'triangle'],
    mix: [0.36, 0.26, 0.18, 0.12], hp: 68, lpBase: 460, lpRange: 1480,
    formant: 340, formantQ: 1.15, rasp: 860, raspGain: 4.2,
    sat: 2.35, turbo: 0.10, air: 0.16, ev: false
  },
  stratos_x: {
    // Exotic High-Revving V12 Hypercar + Turbo Spool
    baseIdle: 96, maxRange: 255, gearStep: 20,
    orders: [1.0, 2.0, 3.0, 4.0], oscTypes: ['triangle', 'sawtooth', 'triangle', 'sawtooth'],
    mix: [0.28, 0.25, 0.20, 0.14], hp: 82, lpBase: 660, lpRange: 2150,
    formant: 560, formantQ: 1.05, rasp: 1320, raspGain: 4.4,
    sat: 1.75, turbo: 0.30, air: 0.18, ev: false
  },
  zenith_e1: {
    // Futuristic Dual-Inverter Electric Hypercar
    baseIdle: 150, maxRange: 620, gearStep: 42,
    orders: [1.0, 2.0, 3.02, 4.0], oscTypes: ['sine', 'triangle', 'sine', 'sine'],
    mix: [0.30, 0.18, 0.12, 0.06], hp: 110, lpBase: 900, lpRange: 2800,
    formant: 880, formantQ: 1.3, rasp: 2100, raspGain: 3.5,
    sat: 1.1, turbo: 0.35, air: 0.20, ev: true
  }
};

function makeSaturationCurve(k) {
  const n = 256;
  const curve = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.enabled = true;
    this.volume = 0.75;
    this.unlocked = false;

    this.carId = 'veloce';
    this.profile = ENGINE_PROFILES.veloce;

    // Multi-layer engine synth nodes
    this.engineOscs = [];
    this.engineSumBus = null;
    this.engineShaper = null;
    this.engineLp = null;
    this.engineFormant = null;
    this.engineRasp = null;
    this.engineHp = null;
    this.engineGain = null;

    // Filtered intake air + turbo/inverter whine
    this.airSource = null;
    this.airFilter = null;
    this.airGain = null;
    this.turboOsc = null;
    this.turboGain = null;

    this.nitroSource = null;
    this.nitroFilter = null;
    this.nitroGain = null;

    this.screechSource = null;
    this.screechGain = null;
    this.noiseBuffer = null;
    this.pinkBuffer = null;

    this.lastGear = 1;
    this.lastRpm = 0;
    this.mutedByPause = false;
    this.ignitionBoost = 0;
  }

  _targetMasterGain(muted = false) {
    if (!this.enabled || muted) return 0;
    const g = Math.max(0, Math.min(1, this.volume));
    // Perceptual squared curve spreads audible change evenly across slider travel
    return g * g;
  }

  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();

      // Master bus -> soft DynamicsCompressor limiter (-1 dBTP mobile speaker protection) -> destination
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 16;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this._targetMasterGain(this.mutedByPause);
      this.master.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Shared white noise buffer (impacts, screech, crash)
      const len = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Warm pink-ish noise buffer (intake air, exhaust hiss, wind rush)
      this.pinkBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const pData = this.pinkBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.4));
      }

      this.setupEngineNodes();
      this.setupNitroNodes();
      this.setupScreechNodes();
      this.applyCarProfileNodes();

      this.unlocked = true;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Gracefully disable if audio blocked
    }
  }

  setupEngineNodes() {
    const ctx = this.ctx;
    const p = this.profile;

    this.engineSumBus = ctx.createGain();
    this.engineSumBus.gain.value = 1.0;

    this.engineShaper = ctx.createWaveShaper();
    this.engineShaper.curve = makeSaturationCurve(p.sat);
    this.engineShaper.oversample = '2x';

    this.engineLp = ctx.createBiquadFilter();
    this.engineLp.type = 'lowpass';
    this.engineLp.frequency.value = p.lpBase;
    this.engineLp.Q.value = 0.85; // Clean musical roll-off (no resonant Q=3.2 fart peak!)

    this.engineFormant = ctx.createBiquadFilter();
    this.engineFormant.type = 'peaking';
    this.engineFormant.frequency.value = p.formant;
    this.engineFormant.Q.value = p.formantQ;
    this.engineFormant.gain.value = 5.5;

    this.engineRasp = ctx.createBiquadFilter();
    this.engineRasp.type = 'peaking';
    this.engineRasp.frequency.value = p.rasp;
    this.engineRasp.Q.value = 1.1;
    this.engineRasp.gain.value = p.raspGain;

    // Phone-speaker safe high-pass kills muddy sub-65 Hz rattle/fart
    this.engineHp = ctx.createBiquadFilter();
    this.engineHp.type = 'highpass';
    this.engineHp.frequency.value = p.hp;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineSumBus.connect(this.engineShaper);
    this.engineShaper.connect(this.engineLp);
    this.engineLp.connect(this.engineFormant);
    this.engineFormant.connect(this.engineRasp);
    this.engineRasp.connect(this.engineHp);
    this.engineHp.connect(this.engineGain);
    this.engineGain.connect(this.master);

    // 4 phase-locked harmonic engine order oscillators (zero 1.995x beating buzz)
    this.engineOscs = p.orders.map((ord, idx) => {
      const osc = ctx.createOscillator();
      osc.type = p.oscTypes[idx];
      osc.frequency.value = p.baseIdle * ord;
      const g = ctx.createGain();
      g.gain.value = p.mix[idx];
      osc.connect(g);
      g.connect(this.engineSumBus);
      osc.start();
      return { osc, gain: g, ord };
    });

    // Filtered pink intake / exhaust air layer
    this.airSource = ctx.createBufferSource();
    this.airSource.buffer = this.pinkBuffer;
    this.airSource.loop = true;
    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'bandpass';
    this.airFilter.frequency.value = 620;
    this.airFilter.Q.value = 0.8;
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0;
    this.airSource.connect(this.airFilter);
    this.airFilter.connect(this.airGain);
    this.airGain.connect(this.master);
    this.airSource.start();

    // Subtle turbo spool / EV dual-inverter whine
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1800;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.master);
    this.turboOsc.start();
  }

  setCarProfile(carId = 'veloce') {
    const nextId = ENGINE_PROFILES[carId] ? carId : 'veloce';
    if (nextId === this.carId && this.profile === ENGINE_PROFILES[nextId]) return;
    this.carId = nextId;
    this.profile = ENGINE_PROFILES[nextId];
    this.applyCarProfileNodes();
  }

  applyCarProfileNodes() {
    if (!this.ctx || !this.engineShaper) return;
    const p = this.profile;
    const now = this.ctx.currentTime;
    this.engineShaper.curve = makeSaturationCurve(p.sat);
    this.engineLp.frequency.setTargetAtTime(p.lpBase, now, 0.06);
    this.engineFormant.frequency.setTargetAtTime(p.formant, now, 0.06);
    this.engineFormant.Q.value = p.formantQ;
    this.engineRasp.frequency.setTargetAtTime(p.rasp, now, 0.06);
    this.engineRasp.gain.value = p.raspGain;
    this.engineHp.frequency.setTargetAtTime(p.hp, now, 0.06);
    this.engineOscs.forEach((it, idx) => {
      it.ord = p.orders[idx];
      it.osc.type = p.oscTypes[idx];
      it.gain.gain.setTargetAtTime(p.mix[idx], now, 0.05);
    });
  }

  playIgnitionBark() {
    // Smooth launch rev-blip settling cleanly into idle purr
    this.ignitionBoost = 1.0;
    this.lastGear = 1;
    if (this.unlocked && this.ctx && this.enabled && !this.profile.ev) {
      this.playShiftPop(0.55);
    }
  }

  setupNitroNodes() {
    const ctx = this.ctx;
    this.nitroSource = ctx.createBufferSource();
    this.nitroSource.buffer = this.pinkBuffer;
    this.nitroSource.loop = true;

    this.nitroFilter = ctx.createBiquadFilter();
    this.nitroFilter.type = 'bandpass';
    this.nitroFilter.frequency.value = 650;
    this.nitroFilter.Q.value = 0.7;

    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;

    this.nitroSource.connect(this.nitroFilter);
    this.nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.master);
    this.nitroSource.start();
  }

  setupScreechNodes() {
    const ctx = this.ctx;
    this.screechSource = ctx.createBufferSource();
    this.screechSource.buffer = this.noiseBuffer;
    this.screechSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1950;
    filter.Q.value = 6.2;

    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;

    this.screechSource.connect(filter);
    filter.connect(this.screechGain);
    this.screechGain.connect(this.master);
    this.screechSource.start();
  }

  setConfig(enabled, volume) {
    this.enabled = enabled;
    this.volume = volume;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this._targetMasterGain(this.mutedByPause), this.ctx.currentTime, 0.04);
    }
  }

  setPaused(paused) {
    this.mutedByPause = paused;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this._targetMasterGain(paused), this.ctx.currentTime, 0.05);
    }
  }

  updateDriving(speedKmh, maxSpeedKmh, gear, rpmRatio, isPlaying, isNitro, isBraking, steerMag, driftFactor = 0, isReversing = false) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;

    if (!isPlaying || this.mutedByPause) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.airGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const p = this.profile;
    const absSpeed = Math.abs(speedKmh);
    const gearNum = typeof gear === 'number' ? gear : 1;
    const speedFrac = Math.min(1, absSpeed / Math.max(100, maxSpeedKmh));

    // Smooth decay of launch ignition rev-blip
    if (this.ignitionBoost > 0.005) {
      this.ignitionBoost *= 0.88;
    } else {
      this.ignitionBoost = 0;
    }

    const effRpm = Math.min(1.0, Math.max(0.06, rpmRatio + this.ignitionBoost * 0.34));

    if (isReversing) {
      // Authentic clean straight-cut reverse gear whine
      const revFreq = 115 + (absSpeed / 40) * 145;
      this.engineOscs.forEach((it, idx) => {
        const mult = idx === 1 ? 2.45 : it.ord;
        it.osc.frequency.setTargetAtTime(revFreq * mult, now, 0.04);
      });
      this.engineLp.frequency.setTargetAtTime(780 + absSpeed * 12, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.11, now, 0.05);
      this.airGain.gain.setTargetAtTime(0.02, now, 0.05);
      this.turboGain.gain.setTargetAtTime(0.015 + speedFrac * 0.025, now, 0.06);
    } else {
      const baseFreq = p.baseIdle + effRpm * p.maxRange + (gearNum - 1) * p.gearStep + (isNitro ? (p.ev ? 120 : 26) : 0);
      for (const it of this.engineOscs) {
        it.osc.frequency.setTargetAtTime(baseFreq * it.ord, now, 0.035);
      }

      const cutoff = p.lpBase + effRpm * p.lpRange + (isNitro ? 950 : 0);
      this.engineLp.frequency.setTargetAtTime(cutoff, now, 0.045);

      // Dynamic throttle-load gain: purrs cleanly at idle, roars firmly under load
      const engLvl = 0.14 + effRpm * 0.18 + speedFrac * 0.06 + (isNitro ? 0.06 : 0);
      this.engineGain.gain.setTargetAtTime(engLvl, now, 0.045);

      // Intake air & subtle turbo spool / EV whine
      this.airFilter.frequency.setTargetAtTime(520 + effRpm * 1850 + (isNitro ? 900 : 0), now, 0.06);
      this.airGain.gain.setTargetAtTime(0.014 + effRpm * (p.air * 0.55) + (isNitro ? 0.10 : 0), now, 0.05);

      this.turboOsc.frequency.setTargetAtTime(p.ev ? (920 + effRpm * 2100) : (2100 + effRpm * 2400), now, 0.06);
      const tLvl = isNitro ? (p.turbo * 0.10) : (p.ev ? effRpm * 0.065 : effRpm * p.turbo * 0.032);
      this.turboGain.gain.setTargetAtTime(tLvl, now, 0.06);

      // Dual-clutch upshift bark + subtle lift-off decel pop
      if (gearNum > this.lastGear && absSpeed > 52 && !p.ev) {
        this.playShiftPop(1.0);
      } else if (this.lastRpm > 0.78 && rpmRatio < 0.52 && absSpeed > 95 && !p.ev && Math.random() < 0.35) {
        this.playShiftPop(0.45);
      }
      this.lastGear = gearNum;
      this.lastRpm = rpmRatio;
    }

    // Nitro turbine roar + subtle high-speed wind rush
    const windLevel = absSpeed > 130 ? Math.min(0.10, ((absSpeed - 130) / 220) * 0.10) : 0;
    this.nitroGain.gain.setTargetAtTime(isNitro ? 0.20 : windLevel, now, 0.07);
    this.nitroFilter.frequency.setTargetAtTime(isNitro ? 940 + effRpm * 700 : 420 + absSpeed * 2.4, now, 0.08);

    // Dynamic tire screech for drifting, hard braking, or aggressive high-speed cornering
    const brakeScreech = (isBraking && absSpeed > 85) ? 0.095 : 0;
    const driftScreech = Math.min(0.12, driftFactor * 0.11);
    const turnScreech = (Math.abs(steerMag) > 0.72 && absSpeed > 140) ? 0.048 : 0;
    this.screechGain.gain.setTargetAtTime(Math.max(brakeScreech, driftScreech, turnScreech), now, 0.05);
  }

  playCollision(intensity = 0.7) {
    if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuffer) return;
    const nowMs = performance.now();
    if (this._lastBumpMs && nowMs - this._lastBumpMs < 135) return;
    this._lastBumpMs = nowMs;

    const amt = Math.max(0.25, Math.min(1.0, intensity));
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 + amt * 30, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    sg.gain.setValueAtTime(0.26 * amt, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
    sub.connect(sg);
    sg.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.22);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(950, now);
    f.Q.value = 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18 * amt, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(f);
    f.connect(ng);
    ng.connect(this.master);
    src.start(now);
    src.stop(now + 0.18);
  }

  playWallScrape() {
    if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuffer) return;
    const nowMs = performance.now();
    if (this._lastScrapeMs && nowMs - this._lastScrapeMs < 160) return;
    this._lastScrapeMs = nowMs;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1400, now);
    f.Q.value = 2.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.16);
  }

  playShiftPop(intensity = 1.0) {
    if (!this.ctx || !this.pinkBuffer || !this.enabled) return;
    const amt = Math.max(0.25, Math.min(1.0, intensity));
    const now = this.ctx.currentTime;

    // Exhaust bark / crackle sweep
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(640 + amt * 120, now);
    f.frequency.exponentialRampToValueAtTime(220, now + 0.09);
    f.Q.value = 1.35;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16 * amt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.11);

    // Punchy dual-clutch chest thump
    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(145, now);
    thump.frequency.exponentialRampToValueAtTime(72, now + 0.07);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.14 * amt, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    thump.connect(tg);
    tg.connect(this.master);
    thump.start(now);
    thump.stop(now + 0.09);
  }

  playCoin(combo = 1) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const base = 780 + Math.min(8, combo) * 65;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.09);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  playNearMiss() {
    if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1600, now);
    f.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    f.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.32);

    // Subtle rewarding chime
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    og.gain.setValueAtTime(0.10, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
    osc.connect(og);
    og.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playCrash() {
    if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Low thump impact
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.42);
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(sg);
    sg.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.46);

    // Metallic crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2200, now);
    f.frequency.exponentialRampToValueAtTime(280, now + 0.55);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.36, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.60);
    src.connect(f);
    f.connect(ng);
    ng.connect(this.master);
    src.start(now);
    src.stop(now + 0.62);
  }

  playUiTap() {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playCountdown(isGo = false) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    if (isGo) osc.frequency.exponentialRampToValueAtTime(1046, now + 0.16);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isGo ? 2600 : 1200;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isGo ? 0.22 : 0.18, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.48 : 0.24));
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + (isGo ? 0.50 : 0.26));
  }

  playLapComplete(isFinalLap = false) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const notes = isFinalLap ? [659, 880, 1175] : [587, 880];
    notes.forEach((freq, idx) => {
      const now = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.24);
    });
  }

  playRaceFinish(won = true) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const chord = won ? [523, 659, 784, 1046] : [440, 523, 659];
    chord.forEach((freq, idx) => {
      const now = this.ctx.currentTime + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.58);
    });
  }

  playOvertake() {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.10);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playSirenPulse(high = false) {
    if (!this.unlocked || !this.ctx || !this.enabled || this.mutedByPause) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(high ? 920 : 660, now);
    osc.frequency.linearRampToValueAtTime(high ? 720 : 880, now + 0.24);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.042, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playTakedown() {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    this.playCollision(1.0);
    const notes = [440, 660, 880];
    notes.forEach((f, i) => {
      const t = this.ctx.currentTime + i * 0.06;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.20);
    });
  }

  playDisasterRumble() {
    if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(190, now);
    f.frequency.exponentialRampToValueAtTime(75, now + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.50);
  }

  playStuntLaunch() {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.26);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playRingPass(combo = 1) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const base = 580 + Math.min(8, combo) * 65;
    [base, base * 1.25].forEach((f, i) => {
      const t = now + i * 0.05;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playStuntTrick() {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.20);
  }
}

