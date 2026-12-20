// Subtle tactile sound effects synthesized via Web Audio API (no external files)

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0,
    freqEnd?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  diceRoll() {
    for (let i = 0; i < 4; i++) {
      const pitch = 220 + Math.random() * 160;
      this.tone(pitch, 0.05, 'triangle', 0.06, i * 0.055, pitch * 0.65);
    }
    this.tone(520, 0.08, 'sine', 0.05, 0.25, 340);
  }

  pawnStep() {
    this.tone(300, 0.065, 'triangle', 0.09, 0, 145);
  }

  flightTakeoff() {
    this.tone(440, 0.14, 'sine', 0.06, 0, 660);
    this.tone(554.37, 0.18, 'sine', 0.06, 0.08, 880);
    this.tone(659.25, 0.26, 'sine', 0.05, 0.18, 987.77);
  }

  cardFlip() {
    this.tone(680, 0.05, 'triangle', 0.04, 0, 380);
  }

  cityDiscovered() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, 0.24, 'triangle', 0.075, idx * 0.085);
    });
  }

  actionCard() {
    this.tone(493.88, 0.12, 'triangle', 0.07, 0);
    this.tone(739.99, 0.18, 'triangle', 0.07, 0.09);
  }

  victory() {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((n, idx) => {
      this.tone(n, 0.55, 'triangle', 0.08, idx * 0.11);
    });
  }
}

export const soundEngine = new SoundEngine();
