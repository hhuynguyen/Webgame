/**
 * Synthesized sound presets for game plugins (ABI v1 `play_sound(id, param)`).
 * Everything is generated with WebAudio, so games ship no audio files.
 */
export const Sound = {
  Move: 0,
  Rotate: 1,
  Lock: 2,
  HardDrop: 3,
  Hold: 4,
  Clear: 5, // param: lines
  BigClear: 6,
  Spin: 7, // param: lines
  Combo: 8, // param: combo count
  Streak: 9,
  Perfect: 10,
  Attack: 11, // param: rows sent
  Hit: 12, // param: rows received
  Tick: 13,
  Go: 14,
  Win: 15,
  Lose: 16,
  Ready: 17,
  Rumble: 18,
  Danger: 19,
  Cancel: 20,
  Coin: 21, // param: coin count
  Slash: 22,
  Shield: 23,
  Flip: 24,
  Boom: 25,
  Buzzer: 26,
  Truth: 27,
  Shuffle: 28,
  Challenge: 29,
  Shatter: 30,
  Turn: 31,
} as const;

const MUTE_KEY = 'hub.muted';
const MIN_REPEAT_MS = 28; // collapse identical sounds fired in the same frame
const MASTER_GAIN = 0.35;
const C_MAJOR = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];

type Wave = OscillatorType;

interface ToneOptions {
  freq: number;
  to?: number;
  duration: number;
  wave?: Wave;
  gain?: number;
  delay?: number;
}

interface NoiseOptions {
  duration: number;
  gain?: number;
  filter?: BiquadFilterType;
  freq?: number;
  toFreq?: number;
  delay?: number;
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export class SoundBoard {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<number, number>();
  private mutedState = readMuted();

  get muted(): boolean {
    return this.mutedState;
  }

  setMuted(muted: boolean): void {
    this.mutedState = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
  }

  /** Must run inside a user gesture (key/pointer) before sounds can play. */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(ctx.destination);
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.master = master;
      this.noise = noise;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }

  play(id: number, param: number): void {
    const ctx = this.ctx;
    if (this.mutedState || !ctx || ctx.state !== 'running') return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(id) ?? -Infinity) < MIN_REPEAT_MS) return;
    this.lastPlayed.set(id, now);

    const n = Math.max(0, Math.min(param | 0, 20));
    switch (id) {
      case Sound.Move:
        this.tone({ freq: 880, duration: 0.025, wave: 'square', gain: 0.035 });
        return;
      case Sound.Rotate:
        this.tone({ freq: 1250, to: 1500, duration: 0.04, wave: 'triangle', gain: 0.06 });
        return;
      case Sound.Lock:
        this.noiseHit({ duration: 0.05, gain: 0.12, filter: 'lowpass', freq: 900 });
        this.tone({ freq: 150, to: 110, duration: 0.06, gain: 0.12 });
        return;
      case Sound.HardDrop:
        this.noiseHit({ duration: 0.09, gain: 0.25, filter: 'lowpass', freq: 1400, toFreq: 300 });
        this.tone({ freq: 110, to: 45, duration: 0.14, gain: 0.35 });
        return;
      case Sound.Hold:
        this.tone({ freq: 520, to: 880, duration: 0.08, wave: 'triangle', gain: 0.08 });
        return;
      case Sound.Clear:
        for (let i = 0; i < Math.max(1, n); i++) {
          this.tone({ freq: C_MAJOR[i % C_MAJOR.length], duration: 0.09, wave: 'triangle', gain: 0.12, delay: i * 0.045 });
        }
        return;
      case Sound.BigClear:
        this.noiseHit({ duration: 0.4, gain: 0.12, filter: 'highpass', freq: 3000, toFreq: 8000 });
        [0, 4, 7, 12, 16].forEach((semi, i) => {
          this.tone({ freq: 392 * 2 ** (semi / 12), duration: 0.22, wave: 'sawtooth', gain: 0.07, delay: i * 0.04 });
        });
        this.tone({ freq: 98, to: 49, duration: 0.35, gain: 0.3 });
        return;
      case Sound.Spin:
        this.tone({ freq: 280, to: 1400, duration: 0.2, wave: 'sine', gain: 0.16 });
        this.noiseHit({ duration: 0.2, gain: 0.08, filter: 'bandpass', freq: 600, toFreq: 5000 });
        this.tone({ freq: 1567.98, duration: 0.35, wave: 'sine', gain: 0.1, delay: 0.16 });
        this.tone({ freq: 2093, duration: 0.3, wave: 'triangle', gain: 0.06, delay: 0.2 });
        for (let i = 0; i < n; i++) {
          this.tone({ freq: C_MAJOR[(i + 2) % C_MAJOR.length], duration: 0.1, wave: 'square', gain: 0.05, delay: 0.22 + i * 0.05 });
        }
        return;
      case Sound.Combo: {
        const base = 440 * 2 ** (Math.min(n, 18) / 12);
        this.tone({ freq: base, duration: 0.1, wave: 'square', gain: 0.07 });
        this.tone({ freq: base * 1.5, duration: 0.12, wave: 'triangle', gain: 0.07, delay: 0.05 });
        this.tone({ freq: base * 2, duration: 0.14, wave: 'sine', gain: 0.06, delay: 0.1 });
        return;
      }
      case Sound.Streak:
        this.tone({ freq: 880, duration: 0.08, wave: 'sawtooth', gain: 0.06 });
        this.tone({ freq: 1318.5, duration: 0.16, wave: 'sawtooth', gain: 0.06, delay: 0.07 });
        return;
      case Sound.Perfect:
        [0, 4, 7, 12, 16, 19, 24].forEach((semi, i) => {
          this.tone({ freq: 523.25 * 2 ** (semi / 12), duration: 0.18, wave: 'triangle', gain: 0.09, delay: i * 0.06 });
        });
        [0, 4, 7].forEach((semi) => {
          this.tone({ freq: 1046.5 * 2 ** (semi / 12), duration: 0.8, wave: 'sine', gain: 0.06, delay: 0.45 });
        });
        return;
      case Sound.Attack: {
        const g = Math.min(0.1 + n * 0.025, 0.3);
        this.noiseHit({ duration: 0.3, gain: g, filter: 'bandpass', freq: 400, toFreq: 4000 });
        this.tone({ freq: 180, to: 900, duration: 0.25, wave: 'sawtooth', gain: g * 0.5 });
        return;
      }
      case Sound.Hit: {
        const g = Math.min(0.2 + n * 0.03, 0.45);
        this.tone({ freq: 130, to: 38, duration: 0.3, gain: g });
        this.noiseHit({ duration: 0.18, gain: g * 0.6, filter: 'lowpass', freq: 1200, toFreq: 200 });
        return;
      }
      case Sound.Tick:
        this.tone({ freq: 660, duration: 0.12, wave: 'sine', gain: 0.15 });
        return;
      case Sound.Go:
        this.tone({ freq: 1318.5, duration: 0.3, wave: 'square', gain: 0.08 });
        this.tone({ freq: 659.25, duration: 0.3, wave: 'sine', gain: 0.15 });
        return;
      case Sound.Win:
        [0, 4, 7, 12, 16, 19, 24].forEach((semi, i) => {
          this.tone({ freq: 392 * 2 ** (semi / 12), duration: 0.25, wave: 'triangle', gain: 0.1, delay: i * 0.08 });
        });
        return;
      case Sound.Lose:
        this.tone({ freq: 440, to: 110, duration: 0.9, wave: 'sawtooth', gain: 0.1 });
        this.tone({ freq: 220, to: 55, duration: 1.1, wave: 'sine', gain: 0.15, delay: 0.1 });
        return;
      case Sound.Ready:
        this.tone({ freq: 2093, duration: 0.07, wave: 'sine', gain: 0.07 });
        this.tone({ freq: 3136, duration: 0.06, wave: 'sine', gain: 0.04, delay: 0.03 });
        return;
      case Sound.Rumble:
        this.noiseHit({ duration: 0.25, gain: 0.25, filter: 'lowpass', freq: 260 });
        this.tone({ freq: 70, to: 50, duration: 0.25, gain: 0.2 });
        return;
      case Sound.Danger:
        this.tone({ freq: 62, duration: 0.12, gain: 0.35 });
        this.tone({ freq: 58, duration: 0.14, gain: 0.3, delay: 0.18 });
        return;
      case Sound.Cancel:
        this.tone({ freq: 1800, duration: 0.05, wave: 'square', gain: 0.05 });
        this.tone({ freq: 2400, duration: 0.08, wave: 'square', gain: 0.04, delay: 0.03 });
        return;
      case Sound.Coin: {
        const count = Math.min(Math.max(param, 1), 8);
        for (let i = 0; i < count; i++) {
          const delay = i * 0.09;
          this.tone({ freq: 2637, duration: 0.09, wave: 'square', gain: 0.03, delay });
          this.tone({ freq: 3951, duration: 0.22, wave: 'sine', gain: 0.06, delay: delay + 0.02 });
        }
        return;
      }
      case Sound.Slash:
        this.noiseHit({ duration: 0.25, gain: 0.3, filter: 'highpass', freq: 6000, toFreq: 900 });
        this.tone({ freq: 900, to: 120, duration: 0.25, wave: 'sawtooth', gain: 0.08, delay: 0.05 });
        return;
      case Sound.Shield:
        [523.25, 783.99, 1046.5].forEach((freq) => {
          this.tone({ freq, duration: 0.6, wave: 'triangle', gain: 0.07 });
        });
        this.noiseHit({ duration: 0.12, gain: 0.15, filter: 'bandpass', freq: 2500 });
        return;
      case Sound.Flip:
        this.noiseHit({ duration: 0.08, gain: 0.2, filter: 'bandpass', freq: 3000, toFreq: 1500 });
        return;
      case Sound.Boom:
        this.tone({ freq: 110, to: 30, duration: 0.9, gain: 0.35 });
        this.noiseHit({ duration: 0.7, gain: 0.35, filter: 'lowpass', freq: 1500, toFreq: 80 });
        return;
      case Sound.Buzzer:
        this.tone({ freq: 140, duration: 0.45, wave: 'sawtooth', gain: 0.1 });
        this.tone({ freq: 148, duration: 0.45, wave: 'square', gain: 0.06 });
        return;
      case Sound.Truth:
        // Rising sting then a heavy minor chord.
        this.tone({ freq: 220, to: 880, duration: 0.35, wave: 'sawtooth', gain: 0.05 });
        [220, 261.63, 329.63, 440].forEach((freq) => {
          this.tone({ freq, duration: 1.2, wave: 'triangle', gain: 0.08, delay: 0.32 });
        });
        this.tone({ freq: 55, duration: 1.1, gain: 0.3, delay: 0.32 });
        return;
      case Sound.Shuffle:
        for (let i = 0; i < 7; i++) {
          this.noiseHit({ duration: 0.05, gain: 0.12, filter: 'bandpass', freq: 2200 + i * 150, delay: i * 0.05 });
        }
        return;
      case Sound.Challenge:
        this.tone({ freq: 740, duration: 0.14, wave: 'square', gain: 0.07 });
        this.tone({ freq: 554, duration: 0.2, wave: 'square', gain: 0.07, delay: 0.15 });
        this.noiseHit({ duration: 0.2, gain: 0.18, filter: 'lowpass', freq: 600, delay: 0.15 });
        return;
      case Sound.Shatter:
        this.noiseHit({ duration: 0.5, gain: 0.3, filter: 'highpass', freq: 3500, toFreq: 7000 });
        [3200, 4100, 2900, 5200].forEach((freq, i) => {
          this.tone({ freq, duration: 0.15, wave: 'sine', gain: 0.04, delay: i * 0.04 });
        });
        this.tone({ freq: 180, to: 60, duration: 0.4, gain: 0.2 });
        return;
      case Sound.Turn:
        this.tone({ freq: 880, duration: 0.25, wave: 'sine', gain: 0.08 });
        this.tone({ freq: 1318.5, duration: 0.35, wave: 'sine', gain: 0.05, delay: 0.08 });
        return;
    }
  }

  private tone({ freq, to, duration, wave = 'sine', gain = 0.1, delay = 0 }: ToneOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, start);
    if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noiseHit({ duration, gain = 0.1, filter = 'lowpass', freq = 1000, toFreq, delay = 0 }: NoiseOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noise) return;
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, start);
    if (toFreq !== undefined) biquad.frequency.exponentialRampToValueAtTime(toFreq, start + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(biquad).connect(amp).connect(master);
    src.start(start, Math.random() * 0.5);
    src.stop(start + duration + 0.02);
  }
}
