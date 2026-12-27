/**
 * 100% procedural Web Audio synthesizer.
 * Never blocks boot; unlocks cleanly on the first user touch/pointer/key gesture.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private masterGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private drillOsc: OscillatorNode | null = null;
  private drillGain: GainNode | null = null;

  private lastAlarmAt = 0;

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(on ? 0.42 : 0, this.ctx.currentTime, 0.04);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.42 : 0;
      this.masterGain.connect(this.ctx.destination);

      // Build reusable 1-second white noise buffer
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sr, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < sr; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Lazy looping engine hum node
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 54;
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 180;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();

      // Lazy looping thermal drill buzz
      this.drillOsc = this.ctx.createOscillator();
      this.drillOsc.type = 'sawtooth';
      this.drillOsc.frequency.value = 128;
      const drillFilter = this.ctx.createBiquadFilter();
      drillFilter.type = 'bandpass';
      drillFilter.frequency.value = 460;
      drillFilter.Q.value = 1.6;
      this.drillGain = this.ctx.createGain();
      this.drillGain.gain.value = 0;
      this.drillOsc.connect(drillFilter);
      drillFilter.connect(this.drillGain);
      this.drillGain.connect(this.masterGain);
      this.drillOsc.start();

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  private getReady(): AudioContext | null {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  playShot(kind: 'pistol' | 'shotgun' | 'rifle' | 'enemy', volume = 1.0): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const v = Math.max(0.05, Math.min(1, volume));

    // Noise burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (kind === 'pistol') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, t);
      filter.Q.value = 1.2;
      gain.gain.setValueAtTime(0.26 * v, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      src.connect(filter).connect(gain).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.09);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(68, t + 0.06);
      og.gain.setValueAtTime(0.22 * v, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(og).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.07);
    } else if (kind === 'shotgun') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2100, t);
      filter.frequency.exponentialRampToValueAtTime(260, t + 0.28);
      gain.gain.setValueAtTime(0.58 * v, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      src.connect(filter).connect(gain).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.32);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.18);
      og.gain.setValueAtTime(0.45 * v, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(og).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    } else if (kind === 'rifle') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150, t);
      filter.Q.value = 0.7;
      gain.gain.setValueAtTime(0.38 * v, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(filter).connect(gain).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.13);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(185, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.07);
      og.gain.setValueAtTime(0.24 * v, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(og).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    } else {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920, t);
      filter.Q.value = 0.9;
      gain.gain.setValueAtTime(0.22 * v, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(filter).connect(gain).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.1);
    }
  }

  playHitMarker(): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1950, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.032);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  playReload(): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    [420, 680].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const s = t + idx * 0.14;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, s);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, s + 0.045);
      g.gain.setValueAtTime(0.14, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.055);
      osc.connect(g).connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 0.06);
    });
  }

  playSwitch(): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.11);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  playSkill(kind: 'pulse' | 'breach' | 'armor'): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    if (kind === 'pulse') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(1180, t + 0.35);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.44);
    } else if (kind === 'breach') {
      this.playExplosion();
    } else {
      [330, 440, 554.37, 659.25].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const s = t + i * 0.055;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, s);
        g.gain.setValueAtTime(0.16, s);
        g.gain.exponentialRampToValueAtTime(0.001, s + 0.25);
        osc.connect(g).connect(this.masterGain!);
        osc.start(s);
        osc.stop(s + 0.27);
      });
    }
  }

  playExplosion(): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(850, t);
    filter.frequency.exponentialRampToValueAtTime(80, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.68);

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.45);
    sg.gain.setValueAtTime(0.65, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    sub.connect(sg).connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.52);
  }

  playLootPickup(): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const s = t + idx * 0.05;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(0.18, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.18);
      osc.connect(g).connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 0.2);
    });
  }

  playHackComplete(): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const s = t + i * 0.08;
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(0.09, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.16);
      osc.connect(g).connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 0.18);
    });
  }

  playEndChord(victory: boolean): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const notes = victory ? [220, 277.18, 329.63, 440, 659.25] : [146.83, 138.59, 110, 73.42];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      const s = t + i * (victory ? 0.08 : 0.14);
      osc.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(victory ? 0.18 : 0.14, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 1.1);
      osc.connect(g).connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 1.15);
    });
  }

  updateLoops(inVan: boolean, speedAbs: number, drillRunning: boolean, drillJammed: boolean, alarmLevel: number): void {
    const ctx = this.getReady();
    if (!ctx || !this.masterGain) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      if (this.drillGain) this.drillGain.gain.value = 0;
      return;
    }
    const t = ctx.currentTime;
    if (this.engineOsc && this.engineGain) {
      if (inVan) {
        this.engineOsc.frequency.setTargetAtTime(48 + speedAbs * 3.8, t, 0.08);
        this.engineGain.gain.setTargetAtTime(0.09 + Math.min(0.11, speedAbs * 0.004), t, 0.1);
      } else {
        this.engineGain.gain.setTargetAtTime(0, t, 0.1);
      }
    }
    if (this.drillOsc && this.drillGain) {
      if (drillRunning && !drillJammed) {
        this.drillOsc.frequency.setTargetAtTime(126 + Math.sin(t * 28) * 18, t, 0.05);
        this.drillGain.gain.setTargetAtTime(0.075, t, 0.08);
      } else {
        this.drillGain.gain.setTargetAtTime(0, t, 0.08);
      }
    }
    if (alarmLevel > 0.5 && t - this.lastAlarmAt > 2.8) {
      this.lastAlarmAt = t;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(510, t);
      osc.frequency.linearRampToValueAtTime(340, t + 0.52);
      g.gain.setValueAtTime(0.032, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.58);
    }
  }

  dispose(): void {
    try {
      this.engineOsc?.stop();
      this.drillOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
