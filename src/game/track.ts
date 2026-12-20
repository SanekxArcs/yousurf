/*
 * The road as a 3D curve built live from the music.
 *
 * Each audio frame adds a sample: forward distance d, height h, lateral offset x
 * and heading hd (dx/dd). World position of a sample is (x, h, -d).
 * - Hills: louder-than-usual parts (drops) dive, calm parts climb, plus rolling waves.
 * - Bends: a slow swing whose size and pace follow the energy.
 * - Silence keeps the road flat and straight, so song gaps don't make cliffs.
 */
import type { Frame } from '../audio/engine';
import { type Cfg, clamp, lerp } from './config';

export interface Sample {
  t: number;
  d: number;
  h: number;
  x: number;
  /** Heading: dx/dd. */
  hd: number;
  /** Slope: dh/dd. */
  sl: number;
}

export const newSample = (): Sample => ({ t: 0, d: 0, h: 0, x: 0, hd: 0, sl: 0 });

export class Track {
  samples: Sample[] = [];
  private d = 0;
  private h = 0;
  private x = 0;
  private lastT = 0;
  private rmsPeak = 1e-3;
  private intFast = 0;
  private intSlow = 0.5;
  private wavePhase = 0;
  private slopeS = 0;
  private turnPhase = Math.random() * 6.28;
  private headS = 0;
  /** Smoothed loudness, 0..1 (also drives visuals). */
  energy = 0;

  /** Forward distance of the newest sample: the road is known up to here. */
  get knownD() {
    const s = this.samples;
    return s.length ? s[s.length - 1].d : 0;
  }

  reset(t0: number) {
    this.samples = [];
    this.d = 0;
    this.h = 0;
    this.x = 0;
    this.lastT = t0;
    this.rmsPeak = 1e-3;
    this.intFast = 0;
    this.intSlow = 0.5;
    this.wavePhase = 0;
    this.slopeS = 0;
    this.turnPhase = Math.random() * 6.28;
    this.headS = 0;
    this.energy = 0;
    this.samples.push({ t: t0, d: 0, h: 0, x: 0, hd: 0, sl: 0 });
  }

  push(f: Frame, cfg: Cfg) {
    const dt = clamp(f.t - this.lastT, 0, 0.05);
    this.lastT = f.t;
    const silent = f.rms < 0.004;
    this.rmsPeak = Math.max(f.rms, this.rmsPeak * 0.9997);
    const inten = clamp(f.rms / this.rmsPeak, 0, 1);
    if (this.samples.length <= 1) this.intFast = this.intSlow = inten; // start flat
    if (!silent) {
      this.intFast = lerp(this.intFast, inten, 1 - Math.exp(-dt / 0.7));
      this.intSlow = lerp(this.intSlow, inten, 1 - Math.exp(-dt / 5));
    }
    this.energy = this.intFast;

    // Hills.
    this.wavePhase += dt * (0.5 + 1.4 * this.intFast);
    // In real 3D steep slopes read as cliffs: keep them gentler than the 2D version had.
    const swell = (this.intSlow - this.intFast) * cfg.steep * 0.6;
    const roll = cfg.wave * (0.35 + this.intFast) * Math.sin(this.wavePhase);
    const slope = silent ? 0 : clamp(swell + roll, -0.26, 0.26);
    this.slopeS = lerp(this.slopeS, slope, 1 - Math.exp(-dt / 0.45));

    // Bends.
    if (!silent) {
      this.turnPhase += dt * (0.22 + 0.5 * this.intFast);
      const p = this.turnPhase;
      const target = cfg.turn * (0.45 + 0.8 * this.intFast) * (0.75 * Math.sin(p) + 0.25 * Math.sin(p * 2.7 + 1.3));
      this.headS = lerp(this.headS, target, 1 - Math.exp(-dt / 0.8));
    }

    const step = dt * cfg.speed;
    this.d += step;
    this.h += this.slopeS * step;
    this.x += this.headS * step;
    this.samples.push({ t: f.t, d: this.d, h: this.h, x: this.x, hd: this.headS, sl: this.slopeS });
  }

  /** Drops samples older than t (keeps one before it for interpolation). */
  trim(t: number) {
    const s = this.samples;
    let i = 0;
    while (i < s.length - 2 && s[i + 1].t < t) i++;
    if (i > 0) s.splice(0, i);
  }

  /** Interpolated sample at heard time t; outside the known range it keeps going straight. */
  at(t: number, speed: number, out: Sample): Sample {
    return this.lookup('t', t, speed, out);
  }

  /** Same, by forward distance. */
  atD(d: number, speed: number, out: Sample): Sample {
    return this.lookup('d', d, speed, out);
  }

  private lookup(key: 't' | 'd', v: number, speed: number, out: Sample): Sample {
    const s = this.samples;
    const n = s.length;
    if (!n) {
      out.t = key === 't' ? v : v / speed;
      out.d = key === 'd' ? v : v * speed;
      out.h = out.x = out.hd = out.sl = 0;
      return out;
    }
    const first = s[0];
    const last = s[n - 1];
    const edge = v <= first[key] ? first : v >= last[key] ? last : null;
    if (edge) {
      // Extrapolate along the edge heading and slope, so the far end has no kink.
      const dd = key === 'd' ? v - edge.d : (v - edge.t) * speed;
      out.t = edge.t + dd / speed;
      out.d = edge.d + dd;
      out.h = edge.h + edge.sl * dd;
      out.x = edge.x + edge.hd * dd;
      out.hd = edge.hd;
      out.sl = edge.sl;
      return out;
    }
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid][key] <= v) lo = mid;
      else hi = mid;
    }
    const a = s[lo];
    const b = s[hi];
    const k = (v - a[key]) / (b[key] - a[key] || 1);
    out.t = a.t + (b.t - a.t) * k;
    out.d = a.d + (b.d - a.d) * k;
    out.h = a.h + (b.h - a.h) * k;
    out.x = a.x + (b.x - a.x) * k;
    out.hd = a.hd + (b.hd - a.hd) * k;
    out.sl = a.sl + (b.sl - a.sl) * k;
    return out;
  }
}
