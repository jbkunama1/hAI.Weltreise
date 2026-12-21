// Atmospheric tactile sound effects synthesized via Web Audio API (no external files)
// Includes wooden dice rattles, parchment card draws, travel jingles, and persistent mute state.

import { useEffect, useState } from 'react';

const MUTE_STORAGE_KEY = 'globetrotter_sound_muted';

function readInitialMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private _muted: boolean = readInitialMuted();
  private listeners = new Set<(muted: boolean) => void>();

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        if (!this._muted) {
          this.ensureContext();
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true, once: true });
      window.addEventListener('keydown', unlock, { passive: true, once: true });
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(next: boolean) {
    this.setMuted(next);
  }

  setMuted(next: boolean): void {
    if (this._muted === next) return;
    this._muted = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors (private browsing, quota)
      }
    }
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(next ? 0 : 0.85, this.ctx.currentTime);
      } catch {
        // Ignore AudioParam scheduling errors
      }
    }
    this.listeners.forEach((cb) => cb(next));
  }

  toggleMute(): boolean {
    const next = !this._muted;
    this.setMuted(next);
    if (!next) {
      this.cardFlip();
    }
    return next;
  }

  subscribe(listener: (muted: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

        const master = this.ctx.createGain();
        master.gain.setValueAtTime(this._muted ? 0 : 0.85, this.ctx.currentTime);

        master.connect(compressor);
        compressor.connect(this.ctx.destination);
        this.masterGain = master;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getOutput(): { ctx: AudioContext; out: AudioNode } | null {
    if (this._muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;
    return { ctx, out: this.masterGain };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-tinted noise so whooshes and paper slides sound natural, not harsh
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.35) * 0.65));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freq: number,
    duration: number,
    options: {
      type?: OscillatorType;
      volume?: number;
      delay?: number;
      freqEnd?: number;
      attack?: number;
    } = {}
  ) {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;

    const {
      type = 'sine',
      volume = 0.09,
      delay = 0,
      freqEnd,
      attack = 0.012,
    } = options;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(attack, duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private filteredNoise(
    duration: number,
    options: {
      filterType?: BiquadFilterType;
      freqStart?: number;
      freqEnd?: number;
      q?: number;
      volume?: number;
      delay?: number;
      attack?: number;
    } = {}
  ) {
    const audio = this.getOutput();
    if (!audio) return;
    const { ctx, out } = audio;

    const {
      filterType = 'bandpass',
      freqStart = 1200,
      freqEnd = 2400,
      q = 1.4,
      volume = 0.08,
      delay = 0,
      attack = 0.015,
    } = options;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, now);
    filter.frequency.setValueAtTime(Math.max(60, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(attack, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now, Math.random() * 0.3);
    src.stop(now + duration + 0.03);
  }

  private chimeNote(freq: number, duration: number, delay: number, volume = 0.085) {
    // Warm marimba/bell blend: fundamental + soft octave harmonic
    this.tone(freq, duration, { type: 'triangle', volume, delay });
    this.tone(freq * 2, duration * 0.55, { type: 'sine', volume: volume * 0.3, delay });
  }

  // --- Würfelwurf: Holzbecher-Rascheln + realistisches Aufticken ---
  diceRoll() {
    // Initial wooden cup shake
    this.filteredNoise(0.11, {
      filterType: 'bandpass',
      freqStart: 950,
      freqEnd: 2100,
      q: 1.6,
      volume: 0.075,
      delay: 0,
    });

    // Tumbling wooden die bounces settling onto the board
    const bounceDelays = [0.04, 0.1, 0.17, 0.255, 0.355];
    bounceDelays.forEach((delay, idx) => {
      const pitch = 290 + Math.random() * 140 - idx * 24;
      const energy = 1 - idx * 0.14;
      this.tone(pitch, 0.048, {
        type: 'triangle',
        volume: 0.085 * energy,
        delay,
        freqEnd: pitch * 0.55,
      });
      this.filteredNoise(0.032, {
        filterType: 'bandpass',
        freqStart: 1600 + idx * 140,
        freqEnd: 900,
        q: 2.2,
        volume: 0.055 * energy,
        delay,
        attack: 0.003,
      });
    });

    // Crisp final settle tone
    this.tone(540, 0.09, { type: 'sine', volume: 0.06, delay: 0.37, freqEnd: 390 });
  }

  // --- Kartenziehen & Kartenfächer ---
  cardDraw() {
    // Crisp parchment/card slide out of the deck
    this.filteredNoise(0.12, {
      filterType: 'bandpass',
      freqStart: 1800,
      freqEnd: 4200,
      q: 1.3,
      volume: 0.09,
      delay: 0,
      attack: 0.012,
    });
    this.tone(520, 0.055, { type: 'triangle', volume: 0.055, delay: 0.055, freqEnd: 760 });
    this.chimeNote(783.99, 0.14, 0.07, 0.045);
  }

  cardFlip() {
    // Subtle card tap / fan flip
    this.filteredNoise(0.06, {
      filterType: 'highpass',
      freqStart: 2200,
      freqEnd: 3600,
      q: 0.9,
      volume: 0.055,
      delay: 0,
      attack: 0.006,
    });
    this.tone(640, 0.045, { type: 'triangle', volume: 0.045, delay: 0.01, freqEnd: 410 });
  }

  actionCard() {
    // Card swoosh + warm two-note travel intrigue accent
    this.filteredNoise(0.1, {
      filterType: 'bandpass',
      freqStart: 1600,
      freqEnd: 3400,
      q: 1.4,
      volume: 0.075,
      delay: 0,
    });
    this.chimeNote(587.33, 0.16, 0.03, 0.075); // D5
    this.chimeNote(880.0, 0.24, 0.11, 0.08); // A5
  }

  // --- Spielfigur & Reisen ---
  pawnStep() {
    // Warm wooden board-piece hop
    this.tone(310, 0.07, { type: 'triangle', volume: 0.095, delay: 0, freqEnd: 145 });
    this.tone(620, 0.04, { type: 'sine', volume: 0.035, delay: 0.01, freqEnd: 440 });
  }

  flightTakeoff() {
    // Atmospheric jet whoosh + classic boarding chime (E4 - G#4 - B4 - E5)
    this.filteredNoise(0.46, {
      filterType: 'bandpass',
      freqStart: 240,
      freqEnd: 1550,
      q: 1.1,
      volume: 0.09,
      delay: 0,
      attack: 0.08,
    });
    const chime = [329.63, 415.3, 493.88, 659.25];
    chime.forEach((freq, idx) => {
      this.chimeNote(freq, 0.24, 0.04 + idx * 0.075, 0.07);
    });
  }

  // --- Reise-Jingles (Zielentdeckung, Heimkehr, Siegerehrung) ---
  cityDiscovered() {
    // Lush travel-atlas postcard arrival jingle (C5 - E5 - G5 - B5 - C6)
    const arpeggio = [523.25, 659.25, 783.99, 987.77, 1046.5];
    arpeggio.forEach((freq, idx) => {
      const isLast = idx === arpeggio.length - 1;
      this.chimeNote(freq, isLast ? 0.55 : 0.26, idx * 0.08, isLast ? 0.09 : 0.075);
    });
    // Soft warm fifth pad under the final note
    this.tone(523.25, 0.55, { type: 'sine', volume: 0.045, delay: 0.24 });
    this.tone(783.99, 0.55, { type: 'sine', volume: 0.04, delay: 0.24 });
  }

  homeReturned() {
    // Warm homecoming cadence (G4 - C5 - E5 - G5 - C6)
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const isLast = idx === notes.length - 1;
      this.chimeNote(freq, isLast ? 0.65 : 0.26, idx * 0.085, isLast ? 0.095 : 0.075);
    });
  }

  victory() {
    // Celebratory world-voyage fanfare
    const fanfare = [
      { freq: 523.25, delay: 0.0, dur: 0.25 },
      { freq: 659.25, delay: 0.09, dur: 0.25 },
      { freq: 783.99, delay: 0.18, dur: 0.25 },
      { freq: 1046.5, delay: 0.28, dur: 0.72 },
      { freq: 987.77, delay: 0.42, dur: 0.22 },
      { freq: 1046.5, delay: 0.55, dur: 0.8 },
      { freq: 1318.51, delay: 0.55, dur: 0.8 },
    ];
    fanfare.forEach((n) => {
      this.chimeNote(n.freq, n.dur, n.delay, 0.085);
    });
    // Warm bass root anchor
    this.tone(261.63, 0.85, { type: 'triangle', volume: 0.07, delay: 0.28 });
  }

  // --- Quiz, Zugsignal & Hinweise ---
  turnNotify() {
    // Gentle two-note compass ping when player's turn begins
    this.chimeNote(783.99, 0.14, 0, 0.06);
    this.chimeNote(987.77, 0.2, 0.09, 0.065);
  }

  quizPrompt() {
    this.chimeNote(659.25, 0.15, 0, 0.06);
    this.chimeNote(880.0, 0.22, 0.09, 0.065);
  }

  quizCorrect() {
    this.chimeNote(659.25, 0.16, 0, 0.08);
    this.chimeNote(880.0, 0.18, 0.08, 0.08);
    this.chimeNote(1174.66, 0.34, 0.16, 0.09);
  }

  quizWrong() {
    // Gentle non-punitive wooden double-tone
    this.tone(246.94, 0.13, { type: 'triangle', volume: 0.065, delay: 0, freqEnd: 210 });
    this.tone(196.0, 0.18, { type: 'triangle', volume: 0.06, delay: 0.11, freqEnd: 165 });
  }

  errorToast() {
    this.tone(210, 0.09, { type: 'triangle', volume: 0.055, delay: 0, freqEnd: 145 });
  }
}

export const soundEngine = new SoundEngine();

export function useSoundMute(): [boolean, () => void] {
  const [muted, setMuted] = useState(() => soundEngine.muted);

  useEffect(() => {
    setMuted(soundEngine.muted);
    return soundEngine.subscribe(setMuted);
  }, []);

  const toggle = () => {
    soundEngine.toggleMute();
  };

  return [muted, toggle];
}
