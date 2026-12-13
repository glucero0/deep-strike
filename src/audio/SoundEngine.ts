/**
 * Procedural Web Audio API cockpit & combat synthesizer.
 * Recreates crisp late-80s/early-90s flight sim engine rumble, afterburner roar,
 * AIM-9 IR seeker growl/lock tone, RWR radar warnings, 20mm Vulcan cannon, and explosions.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous flight nodes
  private engineNoiseGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineGain: GainNode | null = null;
  private abGain: GainNode | null = null;

  // Continuous cannon nodes
  private gunOsc: OscillatorNode | null = null;
  private gunNoiseGain: GainNode | null = null;
  private gunGain: GainNode | null = null;
  private isFiringGun = false;

  // Continuous seeker tone
  private seekerOsc1: OscillatorNode | null = null;
  private seekerOsc2: OscillatorNode | null = null;
  private seekerGain: GainNode | null = null;

  private muted = false;
  private runningFlightAudio = false;
  private rwrClock = 0;
  private stallClock = 0;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.42;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2 seconds of white noise
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startFlightLoop(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.runningFlightAudio) return;

    const now = this.ctx.currentTime;

    // Twin turbofan jet noise
    const engineNoise = this.ctx.createBufferSource();
    engineNoise.buffer = this.noiseBuffer;
    engineNoise.loop = true;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 220;
    this.engineFilter.Q.value = 1.4;

    this.engineNoiseGain = this.ctx.createGain();
    this.engineNoiseGain.gain.value = 0.08;

    engineNoise.connect(this.engineFilter);
    this.engineFilter.connect(this.engineNoiseGain);
    this.engineNoiseGain.connect(this.masterGain);
    engineNoise.start(now);

    // Afterburner low-end roar
    const abNoise = this.ctx.createBufferSource();
    abNoise.buffer = this.noiseBuffer;
    abNoise.loop = true;
    const abFilter = this.ctx.createBiquadFilter();
    abFilter.type = 'bandpass';
    abFilter.frequency.value = 115;
    abFilter.Q.value = 0.9;
    this.abGain = this.ctx.createGain();
    this.abGain.gain.value = 0;
    abNoise.connect(abFilter);
    abFilter.connect(this.abGain);
    this.abGain.connect(this.masterGain);
    abNoise.start(now);

    // Turbine whine harmonic
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'triangle';
    this.turbineOsc.frequency.value = 140;
    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.value = 0.025;
    this.turbineOsc.connect(this.turbineGain);
    this.turbineGain.connect(this.masterGain);
    this.turbineOsc.start(now);

    // 20mm Vulcan rotary buzz
    this.gunOsc = this.ctx.createOscillator();
    this.gunOsc.type = 'sawtooth';
    this.gunOsc.frequency.value = 72;
    this.gunGain = this.ctx.createGain();
    this.gunGain.gain.value = 0;
    this.gunOsc.connect(this.gunGain);
    this.gunGain.connect(this.masterGain);
    this.gunOsc.start(now);

    const gunNoise = this.ctx.createBufferSource();
    gunNoise.buffer = this.noiseBuffer;
    gunNoise.loop = true;
    const gunFilter = this.ctx.createBiquadFilter();
    gunFilter.type = 'bandpass';
    gunFilter.frequency.value = 950;
    this.gunNoiseGain = this.ctx.createGain();
    this.gunNoiseGain.gain.value = 0;
    gunNoise.connect(gunFilter);
    gunFilter.connect(this.gunNoiseGain);
    this.gunNoiseGain.connect(this.masterGain);
    gunNoise.start(now);

    // AIM-9 / Seeker growl & lock tone
    this.seekerOsc1 = this.ctx.createOscillator();
    this.seekerOsc1.type = 'sawtooth';
    this.seekerOsc1.frequency.value = 340;
    this.seekerOsc2 = this.ctx.createOscillator();
    this.seekerOsc2.type = 'square';
    this.seekerOsc2.frequency.value = 368;
    this.seekerGain = this.ctx.createGain();
    this.seekerGain.gain.value = 0;
    this.seekerOsc1.connect(this.seekerGain);
    this.seekerOsc2.connect(this.seekerGain);
    this.seekerGain.connect(this.masterGain);
    this.seekerOsc1.start(now);
    this.seekerOsc2.start(now);

    this.runningFlightAudio = true;
  }

  public stopFlightLoop(): void {
    if (!this.ctx || !this.runningFlightAudio) return;
    const now = this.ctx.currentTime;
    this.engineNoiseGain?.gain.setTargetAtTime(0, now, 0.05);
    this.turbineGain?.gain.setTargetAtTime(0, now, 0.05);
    this.abGain?.gain.setTargetAtTime(0, now, 0.05);
    this.gunGain?.gain.setTargetAtTime(0, now, 0.02);
    this.gunNoiseGain?.gain.setTargetAtTime(0, now, 0.02);
    this.seekerGain?.gain.setTargetAtTime(0, now, 0.02);
    this.isFiringGun = false;
  }

  public updateFlightAudio(
    dt: number,
    params: {
      throttle: number; // 0..1
      afterburner: boolean;
      speedKnots: number;
      gunFiring: boolean;
      irGrowlMode: 'OFF' | 'SEARCH' | 'LOCKED';
      radarLockMode: 'OFF' | 'LOCKING' | 'LOCKED';
      rwrState: 'NONE' | 'SEARCH' | 'LOCK' | 'LAUNCH';
      stalling: boolean;
      pullUpWarning: boolean;
    }
  ): void {
    if (!this.ctx || !this.runningFlightAudio) return;
    const now = this.ctx.currentTime;

    // Engine & Afterburner
    const t = Math.max(0, Math.min(1, params.throttle));
    const airflow = Math.min(1, params.speedKnots / 650);
    this.engineFilter?.frequency.setTargetAtTime(160 + t * 520 + airflow * 240, now, 0.08);
    this.engineNoiseGain?.gain.setTargetAtTime(0.06 + t * 0.14, now, 0.08);
    this.turbineOsc?.frequency.setTargetAtTime(125 + t * 245, now, 0.08);
    this.turbineGain?.gain.setTargetAtTime(0.015 + t * 0.025, now, 0.08);
    this.abGain?.gain.setTargetAtTime(params.afterburner ? 0.28 : 0.0, now, 0.06);

    // Vulcan Cannon
    if (params.gunFiring !== this.isFiringGun) {
      this.isFiringGun = params.gunFiring;
      this.gunGain?.gain.setTargetAtTime(params.gunFiring ? 0.16 : 0, now, 0.01);
      this.gunNoiseGain?.gain.setTargetAtTime(params.gunFiring ? 0.14 : 0, now, 0.01);
    }

    // Seeker audio (IR growl / lock tone)
    if (params.irGrowlMode === 'LOCKED') {
      this.seekerOsc1?.frequency.setTargetAtTime(1180, now, 0.02);
      this.seekerOsc2?.frequency.setTargetAtTime(1186, now, 0.02);
      this.seekerGain?.gain.setTargetAtTime(0.055, now, 0.02);
    } else if (params.irGrowlMode === 'SEARCH') {
      this.seekerOsc1?.frequency.setTargetAtTime(220, now, 0.03);
      this.seekerOsc2?.frequency.setTargetAtTime(253, now, 0.03);
      this.seekerGain?.gain.setTargetAtTime(0.024, now, 0.03);
    } else if (params.radarLockMode === 'LOCKED') {
      this.seekerOsc1?.frequency.setTargetAtTime(880, now, 0.02);
      this.seekerOsc2?.frequency.setTargetAtTime(880, now, 0.02);
      this.seekerGain?.gain.setTargetAtTime(0.028, now, 0.02);
    } else {
      this.seekerGain?.gain.setTargetAtTime(0, now, 0.02);
    }

    // RWR periodic warning tones
    this.rwrClock -= dt;
    if (this.rwrClock <= 0) {
      if (params.rwrState === 'LAUNCH') {
        this.playTone(1380, 0.09, 'square', 0.11);
        setTimeout(() => this.playTone(980, 0.09, 'square', 0.11), 95);
        this.rwrClock = 0.24;
      } else if (params.rwrState === 'LOCK') {
        this.playTone(740, 0.16, 'square', 0.07);
        this.rwrClock = 0.42;
      } else if (params.rwrState === 'SEARCH') {
        this.playTone(520, 0.05, 'sine', 0.035);
        this.rwrClock = 1.65;
      } else {
        this.rwrClock = 0.25;
      }
    }

    // Stall / Pull-Up warnings
    this.stallClock -= dt;
    if (this.stallClock <= 0) {
      if (params.pullUpWarning) {
        this.playSweep(460, 860, 0.18, 'sawtooth', 0.09);
        this.stallClock = 0.34;
      } else if (params.stalling) {
        this.playTone(340, 0.11, 'sawtooth', 0.08);
        this.stallClock = 0.22;
      } else {
        this.stallClock = 0.15;
      }
    }
  }

  public playMissileLaunch(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.65);
    filter.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.005, now + 0.7);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.72);
  }

  public playBombRelease(): void {
    this.playTone(135, 0.12, 'triangle', 0.18);
    setTimeout(() => this.playTone(92, 0.1, 'sine', 0.14), 45);
  }

  public playCountermeasure(type: 'CHAFF' | 'FLARE'): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    this.playTone(type === 'FLARE' ? 320 : 240, 0.07, 'triangle', 0.12);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = type === 'FLARE' ? 900 : 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.005, now + 0.18);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playExplosion(intensity: number = 1.0): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, Math.min(0.45, 0.32 * intensity));
    const dur = 0.55 + 0.45 * Math.min(1.5, intensity);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(75, now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.004, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.04);

    // Sub thump
    this.playSweep(110, 36, 0.35, 'sine', vol * 0.85);
  }

  public playGearToggle(down: boolean): void {
    this.playSweep(down ? 290 : 190, down ? 170 : 300, 0.32, 'sawtooth', 0.08);
  }

  public playTouchdown(): void {
    this.playSweep(780, 420, 0.18, 'sawtooth', 0.12);
  }

  public playLockAcquired(): void {
    this.playTone(960, 0.06, 'square', 0.08);
    setTimeout(() => this.playTone(1240, 0.08, 'square', 0.08), 70);
  }

  public playUiClick(high: boolean = false): void {
    this.playTone(high ? 880 : 620, 0.04, 'square', 0.06);
  }

  private playTone(freq: number, dur: number, type: OscillatorType, gainVal: number): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.002, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playSweep(
    fStart: number,
    fEnd: number,
    dur: number,
    type: OscillatorType,
    gainVal: number
  ): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.002, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}
