/**
 * Procedural Web Audio synthesizer for instant-loading, mobile-safe
 * realistic engine notes, 6-gear upshifts, nitro jet roar, tire screech,
 * Doppler near-miss whoosh, rising coin chimes, crash crunch, and UI taps.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.75;
    this.unlocked = false;

    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.nitroSource = null;
    this.nitroFilter = null;
    this.nitroGain = null;

    this.screechSource = null;
    this.screechGain = null;
    this.noiseBuffer = null;

    this.lastGear = 1;
    this.mutedByPause = false;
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
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(this.ctx.destination);

      // Shared white noise buffer for nitro, screech, near-miss, and crash
      const len = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.setupEngineNodes();
      this.setupNitroNodes();
      this.setupScreechNodes();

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
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2.type = 'triangle';
    this.engineOsc1.frequency.value = 58;
    this.engineOsc2.frequency.value = 116;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 3.2;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  setupNitroNodes() {
    const ctx = this.ctx;
    this.nitroSource = ctx.createBufferSource();
    this.nitroSource.buffer = this.noiseBuffer;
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
    filter.Q.value = 7.0;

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
      this.master.gain.setTargetAtTime(enabled && !this.mutedByPause ? volume : 0, this.ctx.currentTime, 0.04);
    }
  }

  setPaused(paused) {
    this.mutedByPause = paused;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled && !paused ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
  }

  updateDriving(speedKmh, maxSpeedKmh, gear, rpmRatio, isPlaying, isNitro, isBraking, steerMag, driftFactor = 0, isReversing = false) {
    if (!this.unlocked || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;

    if (!isPlaying || this.mutedByPause) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const absSpeed = Math.abs(speedKmh);
    const gearNum = typeof gear === 'number' ? gear : 1;

    if (isReversing) {
      // Authentic high-pitched reverse gear whine
      const revFreq = 95 + (absSpeed / 40) * 140;
      this.engineOsc1.frequency.setTargetAtTime(revFreq, now, 0.04);
      this.engineOsc2.frequency.setTargetAtTime(revFreq * 2.45, now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(720 + absSpeed * 12, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.085, now, 0.05);
    } else {
      const baseFreq = 50 + rpmRatio * 96 + (gearNum - 1) * 14 + (isNitro ? 28 : 0);
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.04);

      const cutoff = 260 + rpmRatio * 1020 + (isNitro ? 880 : 0);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.085 + (absSpeed / Math.max(100, maxSpeedKmh)) * 0.088, now, 0.05);

      if (gearNum > this.lastGear && absSpeed > 60) {
        this.playShiftPop();
      }
      this.lastGear = gearNum;
    }

    // Nitro turbine roar + subtle high-speed wind rush
    const windLevel = absSpeed > 130 ? Math.min(0.11, ((absSpeed - 130) / 220) * 0.11) : 0;
    this.nitroGain.gain.setTargetAtTime(isNitro ? 0.25 : windLevel, now, 0.07);
    this.nitroFilter.frequency.setTargetAtTime(isNitro ? 940 + rpmRatio * 700 : 420 + absSpeed * 2.4, now, 0.08);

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

  playShiftPop() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 340;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.08);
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

