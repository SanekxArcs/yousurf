/*
 * The road as a 3D curve built live from the music.
 *
 * Each audio frame adds a sample: forward distance d, height h, lateral offset x
 * and heading hd (dx/dd). World position of a sample is (x, h, -d).
 * - Hills: louder-than-usual parts (drops) dive, calm parts climb, plus rolling waves.
 * - Bends: a slow swing whose size and pace follow the energy.
 * - Silence keeps the road flat and straight, so song gaps don't make cliffs.
 *
 * Road events, decided at the front of the road (the audio lookahead, 3 s before it is heard):
 * - Glide: the music goes quiet, the road ramps up and ends, the ship flies an arc by itself
 *   and lands when the music comes back.
 * - Rush: a loud drop speeds the road up for a few seconds.
 * - Tunnel: a steady groove runs through a tunnel of rings.
 * - Corkscrew: now and then, on a build-up, the road twists a full turn, left or right.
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
  /** Glide: height of the flight above the road (already in h). */
  lf: number;
  /** Roll of the road around its own line, radians (corkscrew). */
  rl: number;
  /** 1 where the road is missing (the ship is gliding). */
  gp: number;
  /** Tunnel 0..1. */
  tn: number;
  /** Speed rush 0..1. */
  rs: number;
}

export const newSample = (): Sample => ({ t: 0, d: 0, h: 0, x: 0, hd: 0, sl: 0, lf: 0, rl: 0, gp: 0, tn: 0, rs: 0 });

/** Extra speed at the top of a rush: 1 + RUSH times the normal speed. */
export const RUSH = 0.35;
/** Seconds a rush takes to build up and to fade: the speed must swell, never jerk. */
const RUSH_IN = 2.2;
const RUSH_OUT = 3;

type EventKind = 'glide' | 'rush' | 'tunnel' | 'cork';

// Glide shape (seconds and lanes).
const RAMP = 0.45; // the road still runs up the ramp this long
const RISE = 1.5; // takeoff to cruising height
const GLIDE_H = 2.6;
const GLIDE_MIN = 2.2; // shortest flight, from the start of the ramp
const GLIDE_MAX = 8;
const FALL = 1.3; // longest descent
const CORK_T = 3.4;
const TWO_PI = Math.PI * 2;

const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const smoother = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export class Track {
  samples: Sample[] = [];
  private d = 0;
  /** Height of the road itself, without the glide. */
  private h = 0;
  private x = 0;
  private lastT = 0;
  private rmsPeak = 1e-3;
  private intFast = 0;
  private intSlow = 0.5;
  /** Loudness smoothed just a little, for quiet parts. */
  private intQ = 0.5;
  private wavePhase = 0;
  private slopeS = 0;
  private turnPhase = Math.random() * 6.28;
  private headS = 0;
  /** Smoothed loudness, 0..1 (also drives visuals). */
  energy = 0;

  // Road events.
  private ev: EventKind | null = null;
  private evT = 0;
  private evLen = 0;
  private evEnd = 0;
  private corkDir = 1;
  /** Glide: when the music came back (landing time), null while still quiet. */
  private landAt: number | null = null;
  private quietFor = 0;
  private steadyFor = 0;
  private silentFor = 0;
  private startT = 0;
  private last: Record<EventKind, number> = { glide: -1e9, rush: -1e9, tunnel: -1e9, cork: -1e9 };
  private corkWait = 60;
  /** How far the rush has built up, 0..1, before easing. */
  private rushK = 0;
  private tunnelS = 0;
  private justLanded = -1e9;

  /** Forward distance of the newest sample: the road is known up to here. */
  get knownD() {
    const s = this.samples;
    return s.length ? s[s.length - 1].d : 0;
  }

  /** The event at the front of the road (where new notes are placed). */
  get front(): EventKind | null {
    return this.ev;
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
    this.intQ = 0.5;
    this.wavePhase = 0;
    this.slopeS = 0;
    this.turnPhase = Math.random() * 6.28;
    this.headS = 0;
    this.energy = 0;
    this.ev = null;
    this.landAt = null;
    this.quietFor = this.steadyFor = this.silentFor = 0;
    this.startT = this.evEnd = t0;
    this.last = { glide: -1e9, rush: -1e9, tunnel: -1e9, cork: -1e9 };
    // The first corkscrew comes late in a run, and the next ones are far apart: it should feel rare.
    this.corkWait = 40 + Math.random() * 40;
    this.last.cork = t0;
    this.rushK = this.tunnelS = 0;
    this.justLanded = -1e9;
    this.samples.push({ ...newSample(), t: t0 });
  }

  push(f: Frame, cfg: Cfg) {
    const dt = clamp(f.t - this.lastT, 0, 0.05);
    this.lastT = f.t;
    const silent = f.rms < 0.004;
    this.rmsPeak = Math.max(f.rms, this.rmsPeak * 0.9997);
    const inten = clamp(f.rms / this.rmsPeak, 0, 1);
    if (this.samples.length <= 1) this.intFast = this.intSlow = this.intQ = inten; // start flat
    if (!silent) {
      this.intFast = lerp(this.intFast, inten, 1 - Math.exp(-dt / 0.7));
      this.intSlow = lerp(this.intSlow, inten, 1 - Math.exp(-dt / 5));
    }
    this.intQ = lerp(this.intQ, silent ? 0 : inten, 1 - Math.exp(-dt / 0.15));
    this.energy = this.intFast;

    this.events(f.t, dt, silent, cfg);
    const glide = this.ev === 'glide';

    // Hills. A glide flies over flat ground.
    this.wavePhase += dt * (0.5 + 1.4 * this.intFast);
    // In real 3D steep slopes read as cliffs: keep them gentler than the 2D version had.
    const swell = (this.intSlow - this.intFast) * cfg.steep * 0.6;
    const roll = cfg.wave * (0.35 + this.intFast) * Math.sin(this.wavePhase);
    const slope = silent || glide ? 0 : clamp(swell + roll, -0.26, 0.26);
    this.slopeS = lerp(this.slopeS, slope, 1 - Math.exp(-dt / 0.45));

    // Bends.
    if (!silent) {
      this.turnPhase += dt * (0.22 + 0.5 * this.intFast);
      const p = this.turnPhase;
      const target = cfg.turn * (0.45 + 0.8 * this.intFast) * (0.75 * Math.sin(p) + 0.25 * Math.sin(p * 2.7 + 1.3));
      this.headS = lerp(this.headS, glide ? target * 0.4 : target, 1 - Math.exp(-dt / 0.8));
    }

    // Rush and tunnel ease in and out.
    this.rushK = clamp(this.rushK + (this.ev === 'rush' ? dt / RUSH_IN : -dt / RUSH_OUT), 0, 1);
    this.tunnelS = lerp(this.tunnelS, this.ev === 'tunnel' ? 1 : 0, 1 - Math.exp(-dt / 0.35));
    const rs = smoother(this.rushK);
    const tn = this.tunnelS < 0.01 ? 0 : this.tunnelS;

    const step = dt * cfg.speed * (1 + RUSH * rs);
    this.d += step;
    this.h += this.slopeS * step;
    this.x += this.headS * step;

    let lf = 0;
    let gp = 0;
    let rl = 0;
    if (glide) {
      const tau = f.t - this.evT;
      lf = GLIDE_H * smooth(tau / RISE) + 0.22 * Math.sin(Math.max(0, tau - RISE) * 1.7) * smooth(tau - RISE);
      gp = tau >= RAMP ? 1 : 0;
    } else if (this.ev === 'cork') {
      rl = this.corkDir * TWO_PI * smoother((f.t - this.evT) / CORK_T);
    }
    const prev = this.samples[this.samples.length - 1];
    const h = this.h + lf;
    const sl = step > 1e-6 && prev ? (h - prev.h) / step : this.slopeS;
    this.samples.push({ t: f.t, d: this.d, h, x: this.x, hd: this.headS, sl, lf, rl, gp, tn, rs });
  }

  /** Starts, ends and lands road events. */
  private events(t: number, dt: number, silent: boolean, cfg: Cfg) {
    this.silentFor = silent ? this.silentFor + dt : 0;
    // Quiet with hysteresis: a quiet part must really go quiet, and really come back.
    if (this.intQ < 0.2 && !silent) this.quietFor += dt;
    else if (this.intQ > 0.32 || silent) this.quietFor = 0;
    const diff = this.intFast - this.intSlow;
    if (Math.abs(diff) < 0.07 && this.intFast > 0.3 && !silent) this.steadyFor += dt;
    else this.steadyFor = 0;
    // A new song (or a long pause) starts calm.
    if (this.silentFor > 0.8) this.evEnd = Math.max(this.evEnd, t);

    const ev = this.ev;
    const tau = t - this.evT;
    if (ev === 'glide') {
      if (this.landAt === null && (this.intQ > 0.4 || this.silentFor > 0.3 || tau > GLIDE_MAX)) {
        this.landAt = Math.max(t, this.evT + GLIDE_MIN);
      }
      if (this.landAt !== null && t >= this.landAt) this.land(t);
      return;
    }
    if (ev === 'cork') {
      if (tau >= CORK_T) this.end(t);
      return;
    }
    if (ev === 'rush') {
      if (silent || tau > 10 || (tau > 5 && (this.intFast < 0.45 || diff < -0.1))) this.end(t);
      return;
    }
    if (ev === 'tunnel') {
      if (silent || tau > this.evLen || (tau > 4 && Math.abs(diff) > 0.18)) this.end(t);
      // A drop at the end of a tunnel can still turn into a rush below.
      if (this.ev) return;
    }

    if (!cfg.events || silent || t - this.startT < 8) return;
    const since = t - this.evEnd;
    const loudDrop = this.intFast > 0.72 && diff > 0.17;
    // Landing on the drop: the rush may follow right away.
    if (loudDrop && t - this.last.rush > 70 && (since > 14 || t - this.justLanded < 2)) return this.begin('rush', t);
    if (since < 8) return;
    if (this.quietFor > 0.9 && this.intSlow > 0.32 && t - this.last.glide > 45) return this.begin('glide', t);
    if (since < 16) return;
    if (t - this.last.cork > this.corkWait && this.intFast > 0.5 && diff > 0.03) {
      this.corkDir = Math.random() < 0.5 ? -1 : 1;
      this.corkWait = 100 + Math.random() * 80;
      return this.begin('cork', t);
    }
    if (this.steadyFor > 5 && t - this.last.tunnel > 70) {
      this.evLen = 7 + Math.random() * 6;
      return this.begin('tunnel', t);
    }
  }

  /** Starts an event at the front of the road now (for testing). */
  force(kind: EventKind) {
    if (this.ev) return;
    if (kind === 'cork') this.corkDir = Math.random() < 0.5 ? -1 : 1;
    if (kind === 'tunnel') this.evLen = 8;
    this.begin(kind, this.lastT);
  }

  private begin(kind: EventKind, t: number) {
    this.ev = kind;
    this.evT = t;
    this.last[kind] = t;
    this.landAt = null;
  }

  private end(t: number) {
    this.ev = null;
    this.evEnd = t;
  }

  /**
   * The music is back: the flight comes down onto the road right here. The samples of the
   * last moments of the flight (still ahead of the ship) are bent into a falling arc.
   */
  private land(t: number) {
    const s = this.samples;
    const fall = Math.min(FALL, (t - this.evT - RAMP) * 0.6);
    const t0 = t - fall;
    let i = s.length - 1;
    while (i > 0 && s[i].t > t0) i--;
    for (let j = i + 1; j < s.length; j++) {
      const p = s[j];
      const w = (p.t - t0) / fall;
      const lf = p.lf * (1 - w * w);
      p.h += lf - p.lf;
      p.lf = lf;
      const q = s[j - 1];
      if (p.d - q.d > 1e-6) p.sl = (p.h - q.h) / (p.d - q.d);
    }
    this.justLanded = t;
    this.end(t);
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
      out.h = out.x = out.hd = out.sl = out.lf = out.rl = out.gp = out.tn = out.rs = 0;
      return out;
    }
    const first = s[0];
    const last = s[n - 1];
    const edge = v <= first[key] ? first : v >= last[key] ? last : null;
    if (edge) {
      // Extrapolate along the edge heading and slope, so the far end has no kink.
      const sp = speed * (1 + RUSH * edge.rs);
      const dd = key === 'd' ? v - edge.d : (v - edge.t) * sp;
      out.t = edge.t + dd / sp;
      out.d = edge.d + dd;
      out.h = edge.h + edge.sl * dd;
      out.x = edge.x + edge.hd * dd;
      out.hd = edge.hd;
      out.sl = edge.sl;
      out.lf = edge.lf;
      out.rl = edge.rl;
      out.gp = edge.gp;
      out.tn = edge.tn;
      out.rs = edge.rs;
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
    out.lf = a.lf + (b.lf - a.lf) * k;
    // A full turn ends where it started: never interpolate the long way round.
    let rb = b.rl;
    if (Math.abs(rb - a.rl) > Math.PI) rb -= Math.round((rb - a.rl) / TWO_PI) * TWO_PI;
    out.rl = a.rl + (rb - a.rl) * k;
    out.gp = a.gp + (b.gp - a.gp) * k;
    out.tn = a.tn + (b.tn - a.tn) * k;
    out.rs = a.rs + (b.rs - a.rs) * k;
    return out;
  }
}
