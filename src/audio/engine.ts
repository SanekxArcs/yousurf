/*
 * Audio capture and onset detection.
 *
 * The <video> element of YouTube Music is routed through Web Audio:
 *
 *   video -> input -> analyser                                   (the game "sees" audio now)
 *                  -> directGain -> speakers                     (normal listening)
 *                  -> delay(LOOKAHEAD) -> delayGain -> speakers  (while playing)
 *
 * While the game runs, the listener hears the delayed path, so the analyser is
 * LOOKAHEAD seconds ahead of what is heard. That's what lets notes travel
 * towards the player and arrive exactly on the beat.
 */

export const LOOKAHEAD = 3.0;
const BAND_DEFS: [number, number][] = [
  [35, 180], // low: kicks, bass
  [180, 2400], // mid: snares, vocals, chords
  [2400, 11000], // high: hats, cymbals
];
const HIST = 110; // ~1.1 s of flux history at 10 ms ticks
export const BAR_COUNT = 32;

export interface Onset {
  t: number;
  band: number;
  strength: number;
}

export interface Frame {
  t: number;
  rms: number;
  low: number;
  mid: number;
  high: number;
  bars: Float32Array;
}

interface Band {
  i0: number;
  i1: number;
  hist: Float32Array;
  n: number;
  pos: number;
  above: boolean;
  last: number;
  peak: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function findMedia(): HTMLMediaElement | null {
  return document.querySelector('ytmusic-player video') || document.querySelector('video');
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  video: HTMLMediaElement | null = null;
  delayed = false;
  blocked = false;
  config = { k: 2.0, minGap: 0.26, bandGap: 0.34 };

  private sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private timer = 0;
  private delayStartedAt = 0;
  private silentTicks = 0;
  private lastNote = -1;
  private lastSig = NaN;
  private lastFrameT = -1;
  private onNote: ((n: Onset) => void) | null = null;
  private onFrame: ((f: Frame) => void) | null = null;

  private input!: GainNode;
  private analyser!: AnalyserNode;
  private directGain!: GainNode;
  private delayGain!: GainNode;
  private freq!: Float32Array<ArrayBuffer>;
  private mag!: Float32Array;
  private prev!: Float32Array;
  private wave!: Float32Array<ArrayBuffer>;
  private bands: Band[] = [];
  private barRanges: [number, number][] = [];

  get lookahead() {
    return LOOKAHEAD;
  }

  /** Creates the AudioContext and tries to start it. Resolves to true when it runs. */
  async prepare(): Promise<boolean> {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') {
      const p = ctx.resume().catch(() => {});
      await Promise.race([p, sleep(500)]);
    }
    return ctx.state === 'running';
  }

  private build() {
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    this.input = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    this.directGain = ctx.createGain();
    const delay = ctx.createDelay(LOOKAHEAD + 1);
    delay.delayTime.value = LOOKAHEAD;
    this.delayGain = ctx.createGain();
    this.delayGain.gain.value = 0;

    this.input.connect(this.analyser);
    this.input.connect(this.directGain).connect(ctx.destination);
    this.input.connect(delay).connect(this.delayGain).connect(ctx.destination);

    const bins = this.analyser.frequencyBinCount;
    this.freq = new Float32Array(bins);
    this.mag = new Float32Array(bins);
    this.prev = new Float32Array(bins);
    this.wave = new Float32Array(this.analyser.fftSize);

    const hz = ctx.sampleRate / this.analyser.fftSize;
    const bin = (f: number) => clamp(Math.round(f / hz), 1, bins - 1);
    this.bands = BAND_DEFS.map(([lo, hi]) => ({
      i0: bin(lo),
      i1: Math.max(bin(hi), bin(lo) + 1),
      hist: new Float32Array(HIST),
      n: 0,
      pos: 0,
      above: false,
      last: -1,
      peak: 1e-6,
    }));
    this.barRanges = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      const f0 = 40 * Math.pow(14000 / 40, i / BAR_COUNT);
      const f1 = 40 * Math.pow(14000 / 40, (i + 1) / BAR_COUNT);
      const a = bin(f0);
      this.barRanges.push([a, Math.max(a + 1, bin(f1))]);
    }
  }

  /** Routes the page's <video> into our graph. Throws 'NO_MEDIA' or a DOMException. */
  attach() {
    const video = findMedia();
    if (!video) throw new Error('NO_MEDIA');
    if (!this.sources.has(video)) {
      // Throws InvalidStateError if another AudioContext (e.g. an equalizer extension) owns it.
      const src = this.ctx!.createMediaElementSource(video);
      src.connect(this.input);
      this.sources.set(video, src);
    }
    this.video = video;
  }

  /**
   * Crossfades between live and delayed listening.
   * keepTail: rewind even if the video is paused (the game paused it with the delay line still full).
   */
  setDelayed(on: boolean, keepTail = false) {
    if (!this.ctx || on === this.delayed) return;
    const t = this.ctx.currentTime;
    const d = this.directGain.gain;
    const g = this.delayGain.gain;
    d.cancelScheduledValues(t);
    g.cancelScheduledValues(t);
    d.setValueAtTime(d.value, t);
    g.setValueAtTime(g.value, t);
    if (on) {
      // Live audio fades out now; the same moment fades back in LOOKAHEAD later.
      // In between there is a short silence: the game shows a countdown then.
      const F = 0.25;
      d.linearRampToValueAtTime(0, t + F);
      g.setValueAtTime(0, t + LOOKAHEAD);
      g.linearRampToValueAtTime(1, t + LOOKAHEAD + F);
      this.delayStartedAt = t;
    } else {
      d.linearRampToValueAtTime(1, t + 0.08);
      g.linearRampToValueAtTime(0, t + 0.08);
      // Rewind so the seconds still sitting in the delay line aren't lost.
      const back = Math.min(LOOKAHEAD, t - this.delayStartedAt);
      const v = this.video;
      if (v && (keepTail || !v.paused) && Number.isFinite(v.currentTime) && v.currentTime > back + 0.5) {
        v.currentTime -= back;
      }
    }
    this.delayed = on;
  }

  startAnalysis(onNote: (n: Onset) => void, onFrame: (f: Frame) => void) {
    this.onNote = onNote;
    this.onFrame = onFrame;
    for (const b of this.bands) {
      b.n = 0;
      b.pos = 0;
      b.above = false;
      b.last = -1;
    }
    this.lastNote = -1;
    this.silentTicks = 0;
    this.blocked = false;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 10);
  }

  stopAnalysis() {
    clearInterval(this.timer);
    this.timer = 0;
    this.onNote = this.onFrame = null;
  }

  private checkBlocked(rms: number) {
    const v = this.video;
    if (v && !v.paused && !v.muted && v.volume > 0 && v.readyState > 2 && rms === 0) {
      if (++this.silentTicks > 400) this.blocked = true; // ~4 s of digital silence while playing
    } else if (rms > 0) {
      this.silentTicks = 0;
      this.blocked = false;
    }
  }

  private tick() {
    const a = this.analyser;
    const w = this.wave;
    a.getFloatTimeDomainData(w);
    let sum = 0;
    for (let i = 0; i < w.length; i++) sum += w[i] * w[i];
    const rms = Math.sqrt(sum / w.length);
    this.checkBlocked(rms);

    // Skip ticks where the analyser hasn't advanced.
    const t = this.ctx!.currentTime;
    const sig = sum + w[7] + w[w.length - 3];
    if (sig === this.lastSig) {
      // Silence repeats the same signature. Onsets have nothing to find in it, but the track still needs
      // frames, or a gap gets squeezed into one step of road and the ship stalls when it gets there.
      if (rms === 0 && t > this.lastFrameT) {
        this.lastFrameT = t;
        this.onFrame?.({ t, rms: 0, low: 0, mid: 0, high: 0, bars: new Float32Array(BAR_COUNT) });
      }
      return;
    }
    this.lastSig = sig;
    this.lastFrameT = t;
    const { freq, mag, prev, config: cfg } = this;
    a.getFloatFrequencyData(freq);
    for (let i = 0; i < freq.length; i++) {
      const db = freq[i];
      mag[i] = db > -160 ? Math.pow(10, db / 20) : 0;
    }

    let best: { band: number; strength: number } | null = null;
    const levels = [0, 0, 0];
    for (let b = 0; b < 3; b++) {
      const band = this.bands[b];
      let flux = 0;
      let en = 0;
      for (let i = band.i0; i < band.i1; i++) {
        const d = mag[i] - prev[i];
        if (d > 0) flux += d;
        en += mag[i];
      }
      const cnt = band.i1 - band.i0;
      flux /= cnt;
      en /= cnt;

      // Adaptive threshold: mean + k * std of the last ~1 s of spectral flux.
      const n = band.n;
      let mean = 0;
      let variance = 0;
      if (n) {
        for (let i = 0; i < n; i++) mean += band.hist[i];
        mean /= n;
        for (let i = 0; i < n; i++) {
          const d = band.hist[i] - mean;
          variance += d * d;
        }
        variance /= n;
      }
      const std = Math.sqrt(variance);
      band.hist[band.pos] = flux;
      band.pos = (band.pos + 1) % HIST;
      if (band.n < HIST) band.n++;

      band.peak = Math.max(en, band.peak * 0.9993);
      levels[b] = en / band.peak;

      const above = n > 40 && flux > mean + cfg.k * std && flux > mean * 1.3;
      if (above && !band.above && t - band.last > cfg.bandGap && rms > 0.004) {
        band.last = t;
        const z = (flux - mean) / (std + 1e-9);
        if (!best || z > best.strength) best = { band: b, strength: z };
      }
      band.above = above;
    }
    prev.set(mag);

    if (best && t - this.lastNote >= cfg.minGap) {
      this.lastNote = t;
      this.onNote?.({ t, band: best.band, strength: best.strength });
    }

    if (this.onFrame) {
      const bars = new Float32Array(BAR_COUNT);
      for (let i = 0; i < BAR_COUNT; i++) {
        const [b0, b1] = this.barRanges[i];
        let m = -200;
        for (let j = b0; j < b1; j++) if (freq[j] > m) m = freq[j];
        bars[i] = clamp((m + 90) / 60, 0, 1);
      }
      this.onFrame({ t, rms, low: levels[0], mid: levels[1], high: levels[2], bars });
    }
  }
}
