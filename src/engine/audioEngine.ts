/**
 * Zero-404 Procedural Web Audio Synthesizer for AetherForge 3D.
 * Synthesizes engine RPM, CNC spindle whine, mech footsteps, impacts, plasma fire, and spawn chimes.
 */

export class ForgeAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private spindleOsc: OscillatorNode | null = null;
  private spindleGain: GainNode | null = null;
  private unlocked = false;

  public unlock() {
    if (this.unlocked || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      // Persistent low-volume oscillators modulated continuously
      const engOsc = this.ctx.createOscillator();
      const engFilter = this.ctx.createBiquadFilter();
      const engGain = this.ctx.createGain();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 60;
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 260;
      engGain.gain.value = 0;
      engOsc.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(this.ctx.destination);
      engOsc.start();
      this.engineOsc = engOsc;
      this.engineGain = engGain;

      const spOsc = this.ctx.createOscillator();
      const spFilter = this.ctx.createBiquadFilter();
      const spGain = this.ctx.createGain();
      spOsc.type = 'triangle';
      spOsc.frequency.value = 420;
      spFilter.type = 'bandpass';
      spFilter.frequency.value = 840;
      spFilter.Q.value = 4;
      spGain.gain.value = 0;
      spOsc.connect(spFilter);
      spFilter.connect(spGain);
      spGain.connect(this.ctx.destination);
      spOsc.start();
      this.spindleOsc = spOsc;
      this.spindleGain = spGain;

      this.unlocked = true;
    } catch {
      // Ignore audio failures in restricted environments
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted && this.ctx) {
      this.engineGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.spindleGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted() {
    return this.muted;
  }

  public updateContinuous(vehicleSpeed: number, boost: boolean, cncActiveCount: number, paused: boolean) {
    if (!this.ctx || !this.unlocked || this.muted || paused) {
      if (this.ctx) {
        this.engineGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        this.spindleGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return;
    }
    const now = this.ctx.currentTime;
    if (this.engineOsc && this.engineGain) {
      if (vehicleSpeed > 0.2) {
        const rpmFreq = 58 + Math.min(vehicleSpeed, 40) * 4.2 + (boost ? 32 : 0);
        this.engineOsc.frequency.setTargetAtTime(rpmFreq, now, 0.06);
        this.engineGain.gain.setTargetAtTime(Math.min(0.11, 0.03 + vehicleSpeed * 0.0022), now, 0.08);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      }
    }
    if (this.spindleOsc && this.spindleGain) {
      if (cncActiveCount > 0) {
        const wobble = Math.sin(now * 7.5) * 38;
        this.spindleOsc.frequency.setTargetAtTime(420 + wobble, now, 0.08);
        this.spindleGain.gain.setTargetAtTime(0.018, now, 0.12);
      } else {
        this.spindleGain.gain.setTargetAtTime(0, now, 0.12);
      }
    }
  }

  public playSpawnChime() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [330, 495, 660];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.3);
    });
  }

  public playImpact(intensity: number) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.18, Math.max(0.02, intensity * 0.015));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const base = 95 + (Math.random() - 0.5) * 20;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playLaser(isEnemy = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isEnemy ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(isEnemy ? 260 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(isEnemy ? 68 : 180, now + 0.16);
    gain.gain.setValueAtTime(isEnemy ? 0.08 : 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playTone(freq: number, dur: number) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playExplosion() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.4;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.35);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  public dispose() {
    try {
      this.engineOsc?.stop();
      this.spindleOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
