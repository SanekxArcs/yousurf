/*
 * Where things are. A track sample is at (x, h, -d) in absolute world space; to keep
 * float32 precision during long sessions everything is placed relative to a floating
 * origin (the road under the ship), recomputed every frame in float64.
 */
import * as THREE from 'three';
import type { GameState } from '../game/state';
import { type Sample, newSample } from '../game/track';
import type { Theme } from './themes';

export const glsl = String.raw;

/** Small value-noise kit shared by the shaders. */
export const NOISE = glsl`
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
`;

/** Ends a custom fragment shader the way built-in materials end: tone mapping and color space when drawing to the screen. */
export const TONE = glsl`
          #include <tonemapping_fragment>
          #include <colorspace_fragment>`;

export const col = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);

export class Space {
  /** Absolute position of the road under the ship: the floating origin. */
  readonly O = new THREE.Vector3();
  /** Forward distance of the ship. */
  dNow = 0;
  time = 0;
  pixelRatio = 1;
  /** 0..1: how high the multiplier is. The world comes alive with it. */
  flow = 0;
  theme!: Theme;
  /** Light show level from the settings: 0 off, 0.55 calm, 1 full. */
  lights = 1;
  /** Distance ahead where the road ends and new things appear. */
  far = 40;
  /** Direction towards the key light (the sun, moon or planet of the world). */
  readonly sunDir = new THREE.Vector3(0, 1, 0);

  private s = newSample();
  private R = new THREE.Vector3();
  private U = new THREE.Vector3();
  private F = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private qr = new THREE.Quaternion();
  private Z = new THREE.Vector3(0, 0, 1);

  constructor(readonly state: GameState) {}

  get speed() {
    return this.state.cfg.speed;
  }

  atT(t: number, out: Sample = this.s): Sample {
    return this.state.track.at(t, this.speed, out);
  }

  atD(d: number, out: Sample = this.s): Sample {
    return this.state.track.atD(d, this.speed, out);
  }

  /**
   * Relative position of a point `lat` lanes to the right of the road center and `up` above it.
   * In a corkscrew both turn with the road around its center line.
   */
  place(s: Sample, lat: number, up: number, out: THREE.Vector3): THREE.Vector3 {
    const inv = 1 / Math.sqrt(1 + s.hd * s.hd);
    if (s.rl) {
      const c = Math.cos(s.rl);
      const sn = Math.sin(s.rl);
      const l = lat * c - up * sn;
      up = lat * sn + up * c;
      lat = l;
    }
    return out.set(s.x + lat * inv - this.O.x, s.h + up - this.O.y, -s.d + lat * s.hd * inv - this.O.z);
  }

  /** The same sample on the ground: without the glide and the corkscrew, for scenery that stays put. */
  ground(s: Sample): Sample {
    s.h -= s.lf;
    s.lf = 0;
    s.rl = 0;
    return s;
  }

  /**
   * Orients an object to the road at a sample: its -z looks along the road and its +y is
   * the road's normal, so flat things lie on slopes instead of cutting through them.
   */
  orient(s: Sample, q: THREE.Quaternion): THREE.Quaternion {
    const inv = 1 / Math.sqrt(1 + s.hd * s.hd);
    this.R.set(inv, 0, s.hd * inv);
    this.F.set(s.hd, s.sl, -1).normalize();
    this.U.crossVectors(this.R, this.F).normalize();
    this.F.negate();
    this.m.makeBasis(this.R, this.U, this.F);
    q.setFromRotationMatrix(this.m);
    if (s.rl) q.multiply(this.qr.setFromAxisAngle(this.Z, s.rl));
    return q;
  }
}

/** Anything in the scene that follows the theme and updates every frame. */
export interface Part {
  setTheme(theme: Theme): void;
  update(dt: number, idle: boolean): void;
}

export const fresh = newSample;
