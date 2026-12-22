/**
 * The ships. Every hull is built by hand from facets and has one part that moves with the music:
 * wings that flap, a ring that spins, a record that plays. One unit = one lane, the nose points to -z.
 */
import * as THREE from 'three';
import { clamp, damp, lerp } from '../game/config';
import { radialTexture } from './assets';
import { CARS } from './cars';
import { col } from './space';

export type P3 = [number, number, number];
/** What a facet is made of: paint, second paint, dark metal, light, glass, and the fixed colors of the cars. */
export type Slot = 'body' | 'accent' | 'trim' | 'glow' | 'glass' | 'chrome' | 'red' | 'yellow';
const SLOTS: Slot[] = ['body', 'accent', 'trim', 'glow', 'glass', 'chrome', 'red', 'yellow'];

/** What the moving parts listen to. */
export interface Motion {
  time: number;
  dt: number;
  /** Beat, bass and loudness, 0..1. */
  pulse: number;
  bass: number;
  loud: number;
  /** Speed rush 0..1, and how far the multiplier has grown 0..1. */
  rush: number;
  flow: number;
  /** Sideways speed: positive to the right. */
  bank: number;
  /** Height above the road: 0 on it, 1 on the upper level. */
  air: number;
}

type Pose = (g: THREE.Object3D, m: Motion) => void;
type Section = { z: number; w: number; h: number; y?: number; slot?: Slot };

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: P3, b: P3, k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const up = (p: P3, d: number): P3 => [p[0], p[1] + d, p[2]];
export const SIDES = [-1, 1];

/** A rigid piece of a ship. All points are given in ship space; a child piece turns around its own pivot. */
export class Piece {
  tris: Record<Slot, P3[]> = { body: [], accent: [], trim: [], glow: [], glass: [], chrome: [], red: [], yellow: [] };
  bars: { i: number; a: P3; b: P3 }[] = [];
  kids: Piece[] = [];
  /** Where the light trails start: 0 = left tip, 1 = right tip, 2 = the engine. */
  marks: { i: number; at: P3 }[] = [];
  /** Radius and height of a playing record around the pivot. */
  record: { r: number; y: number } | null = null;

  constructor(
    readonly pivot: P3 = [0, 0, 0],
    readonly pose: Pose | null = null
  ) {}

  child(pivot: P3, pose: Pose): Piece {
    const k = new Piece(pivot, pose);
    this.kids.push(k);
    return k;
  }

  tri(slot: Slot, ...p: P3[]) {
    this.tris[slot].push(...p);
  }

  quad(slot: Slot, a: P3, b: P3, c: P3, d: P3) {
    this.tris[slot].push(a, b, c, a, c, d);
  }

  geo(slot: Slot, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) {
    const p = (g.index ? g.toNonIndexed() : g).attributes.position;
    for (let i = 0; i < p.count; i++) this.tris[slot].push([p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z]);
  }

  box(slot: Slot, w: number, h: number, d: number, x: number, y: number, z: number) {
    this.geo(slot, new THREE.BoxGeometry(w, h, d), x, y, z);
  }

  /** A thin rod between two points. */
  rod(slot: Slot, a: P3, b: P3, r: number) {
    const A = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(A);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 4);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    this.geo(slot, g, A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2);
  }

  /** Eight-sided skin over sections from nose to tail. `belly` paints the lower faces. */
  tube(rows: Section[], x = 0, belly: Slot | null = 'trim', slot: Slot = 'body') {
    const ring = (r: Section): P3[] =>
      Array.from({ length: 8 }, (_, i) => {
        const a = (i + 0.5) * (Math.PI / 4);
        return [x + Math.cos(a) * r.w * 1.08, (r.y ?? 0) + Math.sin(a) * r.h * 1.08, r.z];
      });
    const rings = rows.map(ring);
    for (let i = 0; i < rows.length - 1; i++) {
      for (let k = 0; k < 8; k++) {
        const n = (k + 1) % 8;
        // Faces 3..6 look down or straight sideways from below.
        const under = k >= 4 && k <= 6;
        this.quad(under && belly ? belly : (rows[i].slot ?? slot), rings[i][k], rings[i][n], rings[i + 1][n], rings[i + 1][k]);
      }
    }
    const e = rings[rings.length - 1];
    for (let k = 1; k < 7; k++) this.tri(belly ?? slot, e[0], e[k], e[k + 1]);
  }

  /**
   * A wing blade with a raised spine, given for the right side and mirrored by `s`.
   * `bands` splits it along the span: [end 0..1, slot].
   */
  blade(s: number, rf: P3, tf: P3, tb: P3, rb: P3, root: number, tip: number, bands: [number, Slot][] = [[1, 'body']]) {
    const m = (p: P3): P3 => [p[0] * s, p[1], p[2]];
    [rf, tf, tb, rb] = [m(rf), m(tf), m(tb), m(rb)];
    let k0 = 0;
    for (const [k1, slot] of bands) {
      const at = (k: number) => {
        const f = mix3(rf, tf, k);
        const b = mix3(rb, tb, k);
        return { f, b, r: up(mix3(f, b, 0.36), mix(root, tip, k)), u: up(mix3(f, b, 0.4), -0.45 * mix(root, tip, k)) };
      };
      const a = at(k0);
      const b = at(k1);
      this.quad(slot, a.f, b.f, b.r, a.r);
      this.quad(slot, a.r, b.r, b.b, a.b);
      this.quad('trim', a.f, b.f, b.u, a.u);
      this.quad('trim', a.u, b.u, b.b, a.b);
      if (k1 === 1) {
        this.tri(slot, b.f, b.r, b.b);
        this.tri(slot, b.f, b.u, b.b);
      }
      k0 = k1;
    }
  }

  /** A nozzle: a dark collar with a glowing disc inside. */
  nozzle(x: number, y: number, z: number, r: number, len = 0.08) {
    this.geo('trim', new THREE.CylinderGeometry(r * 1.12, r * 1.22, len, 10, 1, true).rotateX(Math.PI / 2), x, y, z);
    this.geo('glow', new THREE.CircleGeometry(r, 10), x, y, z + len * 0.2);
  }

  /** Five lights of the combo meter on one side, filling from `a` to `b` (right side, mirrored by `s`). */
  meter(s: number, a: P3, b: P3) {
    for (let k = 0; k < 5; k++) {
      const p = mix3(a, b, (k + 0.07) / 5);
      const q = mix3(a, b, (k + 0.93) / 5);
      this.bars.push({ i: k * 2 + (s > 0 ? 1 : 0), a: [p[0] * s, p[1], p[2]], b: [q[0] * s, q[1], q[2]] });
    }
  }

  mark(i: number, at: P3) {
    this.marks.push({ i, at });
  }
}

export interface Hull {
  name: string;
  blurb: string;
  build(ship: Piece): void;
}

/** Eases a value kept on the object itself, so a pose can open and close smoothly. */
export const ease = (g: THREE.Object3D, to: number, m: Motion, speed = 4) => (g.userData.v = lerp(g.userData.v ?? to, to, damp(speed, m.dt)));

const SHIPS: Record<string, Hull> = {
  dart: {
    name: 'Dart',
    blurb: 'A jet that folds its wings in a rush',
    build(p) {
      p.tube([
        { z: -0.82, w: 0.006, h: 0.004, slot: 'accent' },
        { z: -0.64, w: 0.045, h: 0.03, y: 0.006 },
        { z: -0.36, w: 0.095, h: 0.062, y: 0.018 },
        { z: -0.08, w: 0.15, h: 0.085, y: 0.03 },
        { z: 0.14, w: 0.17, h: 0.082, y: 0.03 },
        { z: 0.34, w: 0.15, h: 0.06, y: 0.03 },
      ]);
      p.tube([
        { z: -0.44, w: 0.012, h: 0.01, y: 0.06 },
        { z: -0.3, w: 0.045, h: 0.045, y: 0.078 },
        { z: -0.14, w: 0.052, h: 0.05, y: 0.095 },
        { z: 0.06, w: 0.016, h: 0.014, y: 0.112 },
      ], 0, null, 'glass');
      for (const s of SIDES) {
        p.box('trim', 0.075, 0.085, 0.16, s * 0.165, 0.035, -0.06);
        p.nozzle(s * 0.082, 0.03, 0.37, 0.056);
        p.blade(s, [0.07, 0.02, -0.5], [0.25, 0.02, -0.34], [0.25, 0.02, -0.28], [0.08, 0.02, -0.34], 0.012, 0.004, [[1, 'accent']]);
        // Tail fins, leaning out.
        const x = s * 0.12;
        p.quad('body', [x, 0.08, 0.1], [x, 0.07, 0.36], [x + s * 0.085, 0.24, 0.44], [x + s * 0.075, 0.23, 0.31]);
        p.quad('accent', [x + s * 0.085, 0.24, 0.44], [x + s * 0.075, 0.23, 0.31], [x + s * 0.092, 0.27, 0.35], [x + s * 0.1, 0.28, 0.455]);
        const w = p.child([s * 0.13, 0.03, 0.06], (g, m) => {
          g.rotation.y = -s * ease(g, clamp(m.rush, 0, 1) * 0.55 - 0.06, m, 3);
          g.rotation.z = s * (0.02 + m.bass * 0.05);
        });
        w.blade(s, [0.1, 0.035, -0.2], [0.74, 0.02, 0.14], [0.76, 0.02, 0.28], [0.1, 0.035, 0.24], 0.035, 0.01, [[0.62, 'body'], [0.74, 'accent'], [1, 'body']]);
        w.box('glow', 0.016, 0.016, 0.2, s * 0.762, 0.02, 0.2);
        w.meter(s, [0.2, 0.045, 0.2], [0.72, 0.027, 0.235]);
        w.mark(s > 0 ? 1 : 0, [s * 0.77, 0.02, 0.3]);
      }
      p.mark(2, [0, 0.03, 0.4]);
    },
  },

  manta: {
    name: 'Manta',
    blurb: 'A living ray that flaps to the bass',
    build(p) {
      p.tube([
        { z: -0.44, w: 0.1, h: 0.02, y: 0.02 },
        { z: -0.34, w: 0.19, h: 0.05, y: 0.025 },
        { z: -0.08, w: 0.235, h: 0.085, y: 0.03 },
        { z: 0.14, w: 0.18, h: 0.07, y: 0.03 },
        { z: 0.34, w: 0.05, h: 0.03, y: 0.03 },
      ]);
      const beat = (m: Motion) => m.time * 2.3;
      for (const s of SIDES) {
        // Horns, an eye and the gills.
        p.blade(s, [0.09, 0.02, -0.66], [0.14, 0.03, -0.64], [0.19, 0.03, -0.36], [0.07, 0.02, -0.38], 0.02, 0.02, [[1, 'accent']]);
        p.geo('glass', new THREE.OctahedronGeometry(0.034), s * 0.185, 0.055, -0.3);
        for (let i = 0; i < 3; i++) p.box('glow', 0.062 - i * 0.012, 0.012, 0.016, s * (0.115 - i * 0.012), 0.108 - i * 0.008, 0.0 + i * 0.05);
        const amp = 0.13;
        const inner = p.child([s * 0.2, 0.03, 0], (g, m) => {
          g.rotation.z = s * (0.07 + Math.sin(beat(m)) * (amp + m.loud * 0.1) + m.bass * 0.12);
        });
        inner.blade(s, [0.17, 0.03, -0.36], [0.46, 0.03, -0.17], [0.46, 0.03, 0.22], [0.13, 0.03, 0.24], 0.055, 0.034);
        inner.meter(s, [0.17, 0.052, 0.17], [0.46, 0.042, 0.15]);
        const outer = inner.child([s * 0.46, 0.03, 0], (g, m) => {
          g.rotation.z = s * (0.1 + Math.sin(beat(m) - 0.95) * (amp * 1.7 + m.loud * 0.14));
        });
        outer.blade(s, [0.46, 0.03, -0.17], [0.7, 0.03, 0.02], [0.7, 0.03, 0.25], [0.46, 0.03, 0.22], 0.034, 0.018);
        outer.blade(s, [0.7, 0.03, 0.02], [0.92, 0.03, 0.31], [0.92, 0.03, 0.34], [0.7, 0.03, 0.25], 0.018, 0.004, [[1, 'accent']]);
        outer.mark(s > 0 ? 1 : 0, [s * 0.92, 0.03, 0.34]);
      }
      let t = p;
      for (let i = 0; i < 5; i++) {
        const z = 0.33 + i * 0.13;
        const w = 0.024 - i * 0.0035;
        t = t.child([0, 0.03, z], (g, m) => {
          g.rotation.y = Math.sin(beat(m) - i * 0.7) * 0.13 + clamp(m.bank * 0.05, -0.16, 0.16);
          g.rotation.x = Math.sin(beat(m) * 0.8 - i * 0.6) * 0.06;
        });
        t.tube([{ z, w, h: w, y: 0.03 }, { z: z + 0.13, w: w - 0.0035, h: w - 0.0035, y: 0.03 }], 0, null, i % 2 ? 'accent' : 'trim');
      }
      t.geo('glow', new THREE.OctahedronGeometry(0.036).scale(1, 0.6, 1.8), 0, 0.03, 1.02);
      t.mark(2, [0, 0.03, 1.02]);
    },
  },

  needle: {
    name: 'Needle',
    blurb: 'One huge engine that opens on every kick',
    build(p) {
      p.tube([
        { z: -1.08, w: 0.004, h: 0.004, y: 0.02, slot: 'trim' },
        { z: -0.86, w: 0.02, h: 0.02, y: 0.02, slot: 'accent' },
        { z: -0.66, w: 0.036, h: 0.036, y: 0.022 },
        { z: -0.36, w: 0.062, h: 0.058, y: 0.028, slot: 'body' },
        { z: -0.08, w: 0.1, h: 0.092, y: 0.04, slot: 'accent' },
        { z: -0.03, w: 0.105, h: 0.096, y: 0.042 },
        { z: 0.3, w: 0.112, h: 0.108, y: 0.045 },
      ]);
      p.tube([
        { z: -0.34, w: 0.008, h: 0.008, y: 0.08 },
        { z: -0.18, w: 0.038, h: 0.04, y: 0.108 },
        { z: -0.04, w: 0.04, h: 0.04, y: 0.13 },
        { z: 0.12, w: 0.01, h: 0.01, y: 0.15 },
      ], 0, null, 'glass');
      // A tall fin on the spine.
      p.quad('body', [0, 0.14, 0.02], [0, 0.15, 0.3], [0, 0.33, 0.4], [0, 0.32, 0.29]);
      p.quad('accent', [0, 0.33, 0.4], [0, 0.32, 0.29], [0, 0.36, 0.315], [0, 0.37, 0.415]);
      for (const s of SIDES) {
        p.blade(s, [0.08, 0.03, 0.0], [0.56, 0.09, -0.3], [0.57, 0.09, -0.2], [0.09, 0.03, 0.28], 0.032, 0.008, [[0.72, 'body'], [0.84, 'accent'], [1, 'body']]);
        p.blade(s, [0.03, 0.02, -0.72], [0.17, 0.03, -0.62], [0.17, 0.03, -0.58], [0.04, 0.02, -0.6], 0.008, 0.003);
        p.rod('glow', [s * 0.57, 0.09, -0.46], [s * 0.57, 0.09, -0.16], 0.009);
        p.meter(s, [0.14, 0.05, 0.19], [0.53, 0.092, -0.17]);
        p.mark(s > 0 ? 1 : 0, [s * 0.57, 0.09, -0.16]);
      }
      // The nozzle: eight petals around the flame.
      p.geo('glow', new THREE.CircleGeometry(0.094, 12), 0, 0.045, 0.325);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const out = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0);
        const pt = (r: number, w: number, z: number): P3 => [Math.cos(a) * r + out.x * w, 0.045 + Math.sin(a) * r + out.y * w, z];
        const petal = p.child(pt(0.108, 0, 0.3), (g, m) => {
          g.quaternion.setFromAxisAngle(out, ease(g, 0.02 + m.bass * 0.5 + m.rush * 0.35, m, 14));
        });
        petal.quad(i % 2 ? 'trim' : 'accent', pt(0.112, -0.042, 0.29), pt(0.112, 0.042, 0.29), pt(0.112, 0.034, 0.44), pt(0.112, -0.034, 0.44));
      }
      p.mark(2, [0, 0.045, 0.4]);
    },
  },

  talon: {
    name: 'Talon',
    blurb: 'Claws that spread as your multiplier grows',
    build(p) {
      p.tube([
        { z: -0.46, w: 0.012, h: 0.01, y: 0.05, slot: 'accent' },
        { z: -0.34, w: 0.06, h: 0.05, y: 0.055 },
        { z: -0.1, w: 0.12, h: 0.105, y: 0.07 },
        { z: 0.16, w: 0.13, h: 0.12, y: 0.075, slot: 'trim' },
        { z: 0.28, w: 0.105, h: 0.1, y: 0.075 },
      ]);
      p.tube([
        { z: -0.32, w: 0.01, h: 0.008, y: 0.1 },
        { z: -0.18, w: 0.05, h: 0.05, y: 0.13 },
        { z: -0.03, w: 0.052, h: 0.045, y: 0.155 },
        { z: 0.12, w: 0.014, h: 0.012, y: 0.18 },
      ], 0, null, 'glass');
      p.nozzle(0, 0.075, 0.31, 0.088, 0.1);
      for (const s of SIDES)
        for (const v of [1, -1]) {
          const y = 0.075 + v * 0.03;
          const claw = p.child([s * 0.09, y, 0], (g, m) => {
            const open = ease(g, clamp(m.flow * 0.75 + m.rush * 0.4, 0, 1), m, 3);
            // The lower pair opens less: the road is close.
            g.rotation.z = s * v * (v > 0 ? 0.12 + open * 0.5 : 0.1 + open * 0.28) + s * v * m.pulse * 0.04;
          });
          // A forearm, and a claw hooked forward.
          claw.blade(s, [0.08, y, -0.08], [0.46, y, -0.1], [0.48, y, 0.12], [0.08, y, 0.22], 0.03, 0.022);
          claw.blade(s, [0.46, y, -0.1], [0.6, y, -0.52], [0.61, y, -0.5], [0.48, y, 0.12], 0.022, 0.003, [[0.3, 'body'], [1, 'accent']]);
          claw.tube([
            { z: -0.16, w: 0.012, h: 0.012, y, slot: 'trim' },
            { z: -0.08, w: 0.034, h: 0.034, y },
            { z: 0.2, w: 0.038, h: 0.038, y },
          ], s * 0.36, null);
          claw.nozzle(s * 0.36, y, 0.215, 0.032, 0.05);
          if (v > 0) {
            claw.meter(s, [0.12, y + 0.022, 0.17], [0.46, y + 0.012, 0.09]);
            claw.mark(s > 0 ? 1 : 0, [s * 0.36, y, 0.24]);
          }
        }
      p.mark(2, [0, 0.075, 0.36]);
    },
  },

  biplane: {
    name: 'Biplane',
    blurb: 'The louder the song, the faster its propeller',
    build(p) {
      const y = 0.07;
      p.tube([
        { z: -0.46, w: 0.075, h: 0.075, y, slot: 'accent' },
        { z: -0.42, w: 0.108, h: 0.108, y, slot: 'accent' },
        { z: -0.27, w: 0.112, h: 0.112, y, slot: 'trim' },
        { z: -0.25, w: 0.096, h: 0.098, y },
        { z: 0.02, w: 0.086, h: 0.092, y },
        { z: 0.5, w: 0.022, h: 0.034, y: y + 0.03 },
      ], 0, null);
      // Cockpit: a rim, a windscreen and the pilot.
      p.geo('trim', new THREE.TorusGeometry(0.056, 0.012, 4, 10).rotateX(Math.PI / 2), 0, y + 0.092, 0.03);
      p.quad('glass', [-0.05, y + 0.09, -0.04], [0.05, y + 0.09, -0.04], [0.036, y + 0.145, -0.015], [-0.036, y + 0.145, -0.015]);
      p.geo('accent', new THREE.IcosahedronGeometry(0.044, 1), 0, y + 0.135, 0.035);
      p.box('glass', 0.07, 0.022, 0.02, 0, y + 0.142, -0.002);
      for (const s of SIDES) {
        const bands: [number, Slot][] = [[0.66, 'body'], [0.78, 'accent'], [1, 'body']];
        p.blade(s, [0, 0.29, -0.35], [0.76, 0.305, -0.31], [0.76, 0.305, -0.11], [0, 0.29, -0.07], 0.022, 0.014, bands);
        p.blade(s, [0.06, 0.005, -0.27], [0.64, 0.045, -0.24], [0.64, 0.045, -0.06], [0.06, 0.005, 0.0], 0.02, 0.012, bands);
        for (const z of [-0.23, -0.09]) {
          p.rod('trim', [s * 0.52, 0.04, z], [s * 0.56, 0.3, z - 0.02], 0.009);
          p.rod('trim', [s * 0.07, 0.14, z], [s * 0.15, 0.295, z - 0.02], 0.008);
        }
        p.meter(s, [0.05, 0.303, -0.092], [0.74, 0.314, -0.125]);
        p.blade(s, [0.02, 0.1, 0.34], [0.25, 0.1, 0.4], [0.25, 0.1, 0.5], [0.02, 0.1, 0.5], 0.01, 0.005, [[0.7, 'body'], [1, 'accent']]);
        // Wheels.
        p.rod('trim', [s * 0.05, 0, -0.24], [s * 0.13, -0.1, -0.27], 0.01);
        p.geo('trim', new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10).rotateZ(Math.PI / 2), s * 0.145, -0.1, -0.27);
        p.geo('accent', new THREE.CylinderGeometry(0.022, 0.022, 0.036, 8).rotateZ(Math.PI / 2), s * 0.147, -0.1, -0.27);
        // Exhaust pipes along the nose.
        p.rod('trim', [s * 0.1, 0.02, -0.33], [s * 0.115, 0.0, -0.12], 0.014);
        p.geo('glow', new THREE.CircleGeometry(0.014, 6), s * 0.115, 0, -0.115);
        p.mark(s > 0 ? 1 : 0, [s * 0.76, 0.305, -0.1]);
      }
      p.quad('body', [0, 0.11, 0.32], [0, 0.11, 0.5], [0, 0.29, 0.53], [0, 0.27, 0.43]);
      p.quad('accent', [0, 0.11, 0.5], [0, 0.29, 0.53], [0, 0.26, 0.6], [0, 0.11, 0.57]);
      const prop = p.child([0, y, -0.49], (g, m) => {
        g.rotation.z -= m.dt * (5 + m.loud * 16 + m.rush * 6);
      });
      prop.geo('accent', new THREE.ConeGeometry(0.042, 0.1, 8).rotateX(-Math.PI / 2), 0, y, -0.52);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const pt = (r: number, w: number, z: number): P3 => [Math.cos(a) * r - Math.sin(a) * w, y + Math.sin(a) * r + Math.cos(a) * w, -0.49 + z];
        prop.quad('trim', pt(0.02, -0.016, -0.01), pt(0.02, 0.016, 0.01), pt(0.2, 0.03, 0.012), pt(0.2, -0.02, -0.012));
        prop.quad('accent', pt(0.2, -0.02, -0.012), pt(0.2, 0.03, 0.012), pt(0.245, 0.02, 0.01), pt(0.245, -0.012, -0.01));
      }
      // The scarf: a ribbon of light in the wind.
      let t = p;
      for (let i = 0; i < 5; i++) {
        const z = 0.07 + i * 0.085;
        const sy = y + 0.11 + (i ? 0.012 : 0);
        t = t.child([0, sy, z], (g, m) => {
          g.rotation.x = Math.sin(m.time * 7 - i * 1.1) * (0.12 + i * 0.05) - (i ? 0 : 0.18);
          g.rotation.y = Math.sin(m.time * 5 - i * 0.9) * 0.13 + clamp(m.bank * 0.06, -0.2, 0.2);
        });
        const w0 = 0.02 + i * 0.003;
        t.quad('glow', [-w0, sy, z], [w0, sy, z], [w0 + 0.003, sy, z + 0.087], [-w0 - 0.003, sy, z + 0.087]);
      }
      t.mark(2, [0, y + 0.122, 0.49]);
    },
  },

  paper: {
    name: 'Paper',
    blurb: 'A paper plane folded from sheet music',
    build(p) {
      const nose: P3 = [0, 0.03, -0.72];
      const keel: P3 = [0, -0.12, 0.36];
      p.box('glow', 0.012, 0.012, 0.2, 0, -0.06, 0.32);
      for (const s of SIDES) {
        const H: P3 = [s * 0.055, 0.06, 0.4];
        const O: P3 = [s * 0.62, 0.1, 0.4];
        p.tri('body', nose, H, keel);
        const axis = new THREE.Vector3(H[0] - nose[0], H[1] - nose[1], H[2] - nose[2]).normalize();
        const w = p.child(nose, (g, m) => {
          const flutter = Math.sin(m.time * 9 + s) * 0.012 * (1 + m.rush * 2);
          g.quaternion.setFromAxisAngle(axis, s * (0.05 + flutter + m.bass * 0.14));
        });
        // u: from the fold to the wing tip, v: from the back edge to the nose.
        const at = (u: number, v: number, d = 0): P3 => [
          H[0] + (O[0] - H[0]) * u + (nose[0] - H[0]) * v,
          H[1] + (O[1] - H[1]) * u + (nose[1] - H[1]) * v + d,
          H[2] + (nose[2] - H[2]) * v,
        ];
        w.tri('body', at(0, 0), at(0.86, 0), at(0.4, 0.55));
        w.tri('body', at(0, 0), at(0.4, 0.55), at(0, 1));
        w.tri('body', at(0.86, 0), at(1, 0), at(0.4, 0.55));
        w.tri('body', at(1, 0), at(0, 1), at(0.4, 0.55));
        // The sheet folded over itself towards the nose.
        w.tri('accent', at(0, 0.44, 0.012), at(0.46, 0.5, 0.014), at(0, 0.985, 0.006));
        // Tips folded up.
        w.tri('accent', O, at(0.62, 0.38), [s * 0.655, 0.19, 0.4]);
        // Five lines of the stave with a few notes on them.
        for (let i = 0; i < 5; i++) {
          const u = 0.24 + i * 0.085;
          w.quad('trim', at(u, 0.1, 0.007), at(u + 0.011, 0.1, 0.007), at(u + 0.011, 0.4, 0.007), at(u, 0.4, 0.007));
        }
        for (const [i, v] of [[0.5, 0.16], [2, 0.24], [3.5, 0.32]]) {
          const u = 0.245 + i * 0.085;
          w.quad('trim', at(u - 0.045, v, 0.01), at(u, v + 0.022, 0.01), at(u + 0.045, v, 0.01), at(u, v - 0.022, 0.01));
          w.quad('trim', at(u + 0.03, v, 0.01), at(u + 0.03, v + 0.01, 0.01), at(u + 0.2, v + 0.01, 0.01), at(u + 0.2, v, 0.01));
        }
        w.meter(s, [0.1, 0.075, 0.375], [0.6, 0.11, 0.375]);
        w.mark(s > 0 ? 1 : 0, [s * 0.63, 0.11, 0.4]);
      }
      p.mark(2, [0, -0.04, 0.42]);
    },
  },

  halo: {
    name: 'Halo',
    blurb: 'A gyroscope that spins up with the volume',
    build(p) {
      const y = 0.2;
      p.tube([
        { z: -0.4, w: 0.02, h: 0.018, y, slot: 'glass' },
        { z: -0.33, w: 0.078, h: 0.07, y, slot: 'glass' },
        { z: -0.16, w: 0.112, h: 0.1, y, slot: 'accent' },
        { z: -0.1, w: 0.12, h: 0.106, y },
        { z: 0.12, w: 0.105, h: 0.094, y, slot: 'trim' },
        { z: 0.2, w: 0.082, h: 0.076, y },
      ]);
      p.nozzle(0, y, 0.22, 0.066, 0.07);
      p.mark(2, [0, y, 0.27]);
      // The outer ring holds level while the pod banks.
      const R = 0.37;
      const ring = p.child([0, y, 0], (g, m) => {
        g.rotation.z = ease(g, clamp(m.bank * 0.16, -0.5, 0.5), m, 6);
      });
      const pt = (r: number, a: number, z: number): P3 => [Math.sin(a) * r, y - Math.cos(a) * r, z];
      const step = Math.PI / 5;
      for (let i = 0; i < 10; i++) {
        const a = i * step + 0.03;
        const b = (i + 1) * step - 0.03;
        const slot: Slot = i % 5 === 2 ? 'accent' : 'body';
        const ri = R - 0.022;
        const ro = R + 0.022;
        const [f, k] = [-0.075, 0.075];
        ring.quad(slot, pt(ro, a, f), pt(ro, b, f), pt(ro, b, k), pt(ro, a, k));
        ring.quad('trim', pt(ri, a, f), pt(ri, b, f), pt(ri, b, k), pt(ri, a, k));
        ring.quad(slot, pt(ri, a, k), pt(ri, b, k), pt(ro, b, k), pt(ro, a, k));
        ring.quad(slot, pt(ri, a, f), pt(ri, b, f), pt(ro, b, f), pt(ro, a, f));
        for (const e of [a, b]) ring.quad('trim', pt(ri, e, f), pt(ro, e, f), pt(ro, e, k), pt(ri, e, k));
        // The meter climbs both sides from the bottom to the top.
        const side = i < 5 ? 1 : 0;
        ring.bars.push({ i: (i < 5 ? i : 9 - i) * 2 + side, a: pt(R, a + 0.05, 0.082), b: pt(R, b - 0.05, 0.082) });
      }
      for (const s of SIDES) {
        ring.blade(s, [0.36, y, -0.1], [0.68, y + 0.03, 0.12], [0.69, y + 0.03, 0.2], [0.36, y, 0.1], 0.03, 0.006, [[0.6, 'body'], [1, 'accent']]);
        ring.mark(s > 0 ? 1 : 0, [s * 0.69, y + 0.03, 0.2]);
        p.blade(s, [0.09, y, -0.06], [0.35, y, -0.03], [0.35, y, 0.03], [0.09, y, 0.08], 0.014, 0.012, [[1, 'trim']]);
      }
      // Two thin rings turning inside it, one in the other.
      let t = p;
      for (const [r, sx, sy] of [[0.31, 0.9, 1.3], [0.255, 1.7, -0.8]]) {
        t = p.child([0, y, 0], (g, m) => {
          const v = m.dt * (0.5 + m.loud * 2.6 + m.rush * 2.5);
          g.rotation.x += v * sx;
          g.rotation.y += v * sy;
        });
        t.geo(r > 0.3 ? 'accent' : 'glow', new THREE.TorusGeometry(r, r > 0.3 ? 0.014 : 0.008, 4, 28), 0, y, 0);
      }
    },
  },

  vinyl: {
    name: 'Vinyl',
    blurb: 'A turntable playing the cover of your song',
    build(p) {
      // The whole deck leans back, so the record faces the player.
      const c: P3 = [0, 0.12, 0];
      const deck = p.child(c, (g, m) => {
        g.rotation.x = 0.34 + Math.sin(m.time * 1.3) * 0.02 + m.bass * 0.03;
      });
      const N = 20;
      const lathe = (r0: number, y0: number, r1: number, y1: number, slot: (i: number) => Slot) => {
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          const b = ((i + 1) / N) * Math.PI * 2;
          const q = (r: number, h: number, t: number): P3 => [Math.sin(t) * r, 0.12 + h, Math.cos(t) * r];
          deck.quad(slot(i), q(r0, y0, a), q(r0, y0, b), q(r1, y1, b), q(r1, y1, a));
        }
      };
      lathe(0.5, 0.028, 0.535, 0.012, () => 'body');
      lathe(0.535, 0.012, 0.52, -0.02, (i) => (i % 5 === 0 ? 'body' : 'accent'));
      lathe(0.52, -0.02, 0.3, -0.075, () => 'body');
      lathe(0.3, -0.075, 0.001, -0.085, () => 'trim');
      lathe(0.5, 0.028, 0.49, 0.012, () => 'trim');
      lathe(0.49, 0.012, 0.001, 0.012, () => 'trim');
      const disc = deck.child([0, 0.12, 0], (g, m) => {
        // 33 turns a minute, faster in a rush, and a little push on every beat.
        g.rotation.y -= m.dt * (2.4 + m.loud * 1.6 + m.pulse * 2.4 + m.rush * 6);
      });
      disc.record = { r: 0.478, y: 0.026 };
      // Ten lights along the back rim: the combo meter, from the middle outwards.
      for (let i = 0; i < 10; i++) {
        const s = i % 2 ? 1 : -1;
        const a = Math.floor(i / 2) * 0.26 + 0.03;
        const q = (t: number): P3 => [Math.sin(t) * 0.52 * s, 0.146, Math.cos(t) * 0.52];
        deck.bars.push({ i, a: q(a), b: q(a + 0.22) });
      }
      // The tonearm rests on the record and rides its grooves.
      const base: P3 = [0.47, 0.17, 0.3];
      deck.geo('trim', new THREE.CylinderGeometry(0.05, 0.06, 0.07, 10), base[0], 0.155, base[2]);
      const arm = deck.child(base, (g, m) => {
        g.rotation.y = Math.sin(m.time * 0.35) * 0.07 + m.pulse * 0.012;
      });
      arm.geo('accent', new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), base[0], 0.2, base[2]);
      arm.rod('body', [0.53, 0.205, 0.44], [0.4, 0.2, -0.06], 0.012);
      arm.rod('body', [0.4, 0.2, -0.06], [0.3, 0.172, -0.17], 0.012);
      arm.box('accent', 0.05, 0.03, 0.07, 0.285, 0.165, -0.185);
      arm.geo('trim', new THREE.CylinderGeometry(0.032, 0.032, 0.06, 8).rotateX(Math.PI / 2), 0.535, 0.205, 0.45);
      for (const s of SIDES) {
        deck.blade(s, [0.47, 0.11, -0.2], [0.8, 0.1, 0.16], [0.81, 0.1, 0.26], [0.47, 0.11, 0.2], 0.022, 0.005, [[0.62, 'body'], [1, 'accent']]);
        deck.mark(s > 0 ? 1 : 0, [s * 0.81, 0.1, 0.26]);
        deck.tube([
          { z: 0.05, w: 0.02, h: 0.02, y: 0.045 },
          { z: 0.16, w: 0.058, h: 0.05, y: 0.045 },
          { z: 0.42, w: 0.055, h: 0.05, y: 0.05 },
        ], s * 0.22, null, 'trim');
        deck.nozzle(s * 0.22, 0.05, 0.45, 0.046, 0.06);
      }
      deck.mark(2, [0, 0.05, 0.5]);
    },
  },
};

export const HULLS: Record<string, Hull> = { ...SHIPS, ...CARS };

/** Paint for the hull: color, how metallic it is, and the second color for bands and tips. */
export const PAINTS: Record<string, { name: string; color: string; accent: string; metal: number; rough: number }> = {
  steel: { name: 'Steel', color: '#98a4bd', accent: '#ff7a33', metal: 0.45, rough: 0.38 },
  pearl: { name: 'Pearl', color: '#e4e6ee', accent: '#e23b3b', metal: 0.05, rough: 0.34 },
  graphite: { name: 'Graphite', color: '#2a2f3c', accent: '#e8b23c', metal: 0.6, rough: 0.34 },
  ember: { name: 'Ember', color: '#e0402c', accent: '#f4efe6', metal: 0.1, rough: 0.36 },
  cobalt: { name: 'Cobalt', color: '#2460e6', accent: '#ffd23f', metal: 0.1, rough: 0.36 },
  midnight: { name: 'Midnight', color: '#16286e', accent: '#e02435', metal: 0.35, rough: 0.3 },
  gold: { name: 'Gold', color: '#d9a23a', accent: '#1f2b52', metal: 0.75, rough: 0.34 },
};

/** Color of the ship's lights: `auto` follows the last gem you caught. */
export const GLOWS: Record<string, { name: string; color: string | null }> = {
  auto: { name: 'Last gem', color: null },
  white: { name: 'White', color: '#ffffff' },
  cyan: { name: 'Cyan', color: '#4fd8ff' },
  pink: { name: 'Pink', color: '#ff5fa2' },
  amber: { name: 'Amber', color: '#ffb84d' },
  lime: { name: 'Lime', color: '#b6f05a' },
};

const fixed = (color: string, metalness: number, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.7 });
const hullOf = (id: string) => HULLS[id] || HULLS.dart;
const LABEL = 0.46; // the record's label, as a part of its radius

export class Ship {
  readonly group = new THREE.Group();
  /** Left tip, right tip and engine, for the light trails: ship space turned into the scene by `tip`. */
  private marks: THREE.Object3D[] = [];
  private movers: { g: THREE.Object3D; pose: Pose }[] = [];
  private bars: THREE.MeshStandardMaterial[] = Array.from({ length: 10 }, () => new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.5 }));
  private mats = {
    body: new THREE.MeshStandardMaterial({ flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.7 }),
    accent: new THREE.MeshStandardMaterial({ flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.7, metalness: 0.1, roughness: 0.4 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x1b2030, metalness: 0.7, roughness: 0.4, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.8 }),
    glow: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    chrome: fixed('#c3cad8', 0.55, 0.3),
    red: fixed('#dd2230', 0.1, 0.4),
    yellow: fixed('#ffc21c', 0.1, 0.4),
    glass: new THREE.MeshStandardMaterial({
      color: 0x14202e, emissive: col('#5ee7ff', 0.12), metalness: 0.9, roughness: 0.08, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.6,
    }),
  };
  private flame: THREE.Sprite;
  private hull = '';
  private light: THREE.Color | null = null;
  private tint = new THREE.Color();
  private label = document.createElement('canvas');
  private labelTex: THREE.CanvasTexture;
  private recordMat: THREE.MeshStandardMaterial;
  private cover = '';
  private art: HTMLImageElement | null = null;

  constructor() {
    this.flame = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialTexture(), color: col('#ffffff', 1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })
    );
    this.label.width = this.label.height = 512;
    this.labelTex = new THREE.CanvasTexture(this.label);
    this.labelTex.colorSpace = THREE.SRGBColorSpace;
    this.labelTex.anisotropy = 8;
    this.recordMat = new THREE.MeshStandardMaterial({ map: this.labelTex, metalness: 0, roughness: 0.62, envMapIntensity: 0.35 });
    this.set('dart', 'steel', 'auto');
  }

  /** The color of the lights right now. */
  get glow(): THREE.Color {
    return this.mats.glow.color;
  }

  /** Builds the ship the player chose: hull, paint and the color of its lights. */
  set(hull: string, paint: string, glow: string) {
    if (hull !== this.hull) {
      this.hull = hull;
      this.clear();
      const root = new Piece();
      hullOf(hull).build(root);
      this.group.add(this.assemble(root, [0, 0, 0]));
    }
    const p = PAINTS[paint] || PAINTS.steel;
    this.mats.body.color.set(p.color);
    this.mats.body.metalness = p.metal;
    this.mats.body.roughness = p.rough;
    if (`#${this.mats.accent.color.getHexString()}` !== p.accent) {
      this.mats.accent.color.set(p.accent);
      this.drawRecord();
    }
    const g = (GLOWS[glow] || GLOWS.auto).color;
    this.light = g ? new THREE.Color(g) : null;
  }

  /** The song's cover becomes the label of the record. */
  setCover(url: string) {
    if (url === this.cover) return;
    this.cover = url;
    this.art = null;
    this.drawRecord();
    if (!url) return;
    const img = new Image();
    // Only images served with CORS headers may go into a WebGL texture.
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.cover !== url) return;
      this.art = img;
      this.drawRecord();
    };
    img.src = url;
  }

  /** Moves the parts and lights the meter; `lit` is how many bars shine (0..10). */
  update(m: Motion, gem: string, lit: number) {
    this.tint.set(gem);
    if (this.light) this.tint.copy(this.light);
    this.mats.glow.color.copy(this.tint).multiplyScalar(1.25 + m.pulse * 0.6);
    this.bars.forEach((b, i) => {
      const on = i < lit;
      b.emissive.copy(this.tint).multiplyScalar(on ? 0.85 + m.pulse * 0.5 : 0);
      b.color.set(on ? 0x30343f : 0x1a1d28);
    });
    (this.flame.material as THREE.SpriteMaterial).color.copy(this.mats.glow.color).multiplyScalar(0.35);
    this.flame.scale.setScalar(0.2 + m.loud * 0.3 + Math.random() * 0.02);
    for (const { g, pose } of this.movers) pose(g, m);
  }

  /** Where light trail `i` starts, in the scene. Call after `group.updateMatrixWorld()`. */
  tip(i: number, out: THREE.Vector3): THREE.Vector3 {
    return out.setFromMatrixPosition(this.marks[i].matrixWorld);
  }

  private clear() {
    this.flame.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.group.clear();
    this.movers = [];
    this.marks = [];
  }

  private assemble(p: Piece, parent: P3): THREE.Object3D {
    const g = new THREE.Group();
    const [x, y, z] = p.pivot;
    g.position.set(x - parent[0], y - parent[1], z - parent[2]);
    for (const slot of SLOTS) {
      if (!p.tris[slot].length) continue;
      const mesh = new THREE.Mesh(facets(p.tris[slot]).translate(-x, -y, -z), this.mats[slot]);
      mesh.castShadow = mesh.receiveShadow = slot !== 'glow' && slot !== 'glass';
      g.add(mesh);
    }
    for (const b of p.bars) {
      const a = new THREE.Vector3(...b.a);
      const d = new THREE.Vector3(...b.b).sub(a);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(d.length(), 0.012, 0.022), this.bars[b.i]);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize());
      mesh.position.copy(a).addScaledVector(d, 0.5).sub(new THREE.Vector3(x, y, z));
      g.add(mesh);
    }
    if (p.record) {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(p.record.r, 48).rotateX(-Math.PI / 2), this.recordMat);
      mesh.position.y = p.record.y;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    for (const m of p.marks) {
      const o = new THREE.Object3D();
      o.position.set(m.at[0] - x, m.at[1] - y, m.at[2] - z);
      if (m.i === 2) o.add(this.flame);
      g.add((this.marks[m.i] = o));
    }
    if (p.pose) this.movers.push({ g, pose: p.pose });
    for (const k of p.kids) g.add(this.assemble(k, p.pivot));
    return g;
  }

  private drawRecord() {
    const c = this.label.getContext('2d')!;
    const R = 256;
    c.fillStyle = '#0c0d12';
    c.fillRect(0, 0, 512, 512);
    // Grooves, with wider gaps between the tracks.
    for (let r = R * LABEL + 8; r < R - 4; r += 3) {
      const gap = Math.round(r) % 37 < 3;
      c.strokeStyle = gap ? '#3b3f4d' : `rgba(150,160,190,${0.1 + 0.1 * Math.abs(Math.sin(r * 1.7))})`;
      c.lineWidth = gap ? 2 : 1;
      c.beginPath();
      c.arc(R, R, r, 0, 7);
      c.stroke();
    }
    c.save();
    c.beginPath();
    c.arc(R, R, R * LABEL, 0, 7);
    c.clip();
    const s = R * LABEL * 2;
    if (this.art) {
      const { width: w, height: h } = this.art;
      const q = Math.min(w, h);
      c.drawImage(this.art, (w - q) / 2, (h - q) / 2, q, q, R - s / 2, R - s / 2, s, s);
    } else {
      c.fillStyle = `#${this.mats.accent.color.getHexString()}`;
      c.fillRect(0, 0, 512, 512);
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.fillRect(R - s / 2, R - 9, s, 18);
    }
    c.restore();
    c.fillStyle = '#0c0d12';
    c.beginPath();
    c.arc(R, R, 9, 0, 7);
    c.fill();
    this.labelTex.needsUpdate = true;
  }
}

/** Flat-shaded geometry from loose triangles. */
function facets(tris: P3[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

const STILL: Motion = { time: 0.7, dt: 0, pulse: 0, bass: 0, loud: 0.3, rush: 0, flow: 0.7, bank: 0, air: 0 };

/** A small picture of a hull for the menu: the real facets, seen from above and behind. */
export function drawShipIcon(canvas: HTMLCanvasElement, hull: string, paint: string) {
  const p = PAINTS[paint] || PAINTS.steel;
  // The menu is dark, so dark paint is shown lighter than it is.
  const lift = (hex: string) => {
    const c = new THREE.Color(hex);
    const l = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
    return `#${c.lerp(new THREE.Color('#dfe5f5'), clamp(0.55 - l, 0, 0.5) * 0.7).getHexString()}`;
  };
  const colors: Record<Slot, string> = { body: lift(p.color), accent: lift(p.accent), trim: '#4a5470', glow: '#ffffff', glass: '#3d8fb0', chrome: '#c3cad8', red: '#dd2230', yellow: '#ffc21c' };
  const view = new THREE.Matrix4().makeRotationX(1.02).multiply(new THREE.Matrix4().makeRotationY(-0.16));
  const light = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
  const faces: { p: THREE.Vector3[]; z: number; color: THREE.Color }[] = [];
  const o = new THREE.Object3D();
  const add = (piece: Piece, parent: P3, world: THREE.Matrix4) => {
    o.rotation.set(0, 0, 0);
    o.userData = {};
    const [x, y, z] = piece.pivot;
    piece.pose?.(o, STILL);
    o.position.set(x - parent[0], y - parent[1], z - parent[2]);
    o.updateMatrix();
    const m = world.clone().multiply(o.matrix);
    const face = (a: P3, b: P3, c: P3, color: string) => {
      const v = [a, b, c].map((q) => new THREE.Vector3(q[0] - x, q[1] - y, q[2] - z).applyMatrix4(m));
      const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      if (n.z < 0) n.negate();
      faces.push({ p: v, z: v[0].z + v[1].z + v[2].z, color: new THREE.Color(color).multiplyScalar(0.75 + 0.8 * Math.max(0, n.dot(light))) });
    };
    for (const slot of SLOTS) for (let i = 0; i < piece.tris[slot].length; i += 3) face(piece.tris[slot][i], piece.tris[slot][i + 1], piece.tris[slot][i + 2], colors[slot]);
    if (piece.record) {
      for (const [r, color, up] of [[piece.record.r, '#14161f', 0], [piece.record.r * LABEL, p.accent, 0.01]] as const)
        for (let i = 0; i < 16; i++) {
          const q = (k: number): P3 => [x + Math.sin((k / 16) * Math.PI * 2) * r, y + piece.record!.y + up, z + Math.cos((k / 16) * Math.PI * 2) * r];
          face([x, y + piece.record.y + up, z], q(i), q(i + 1), color);
        }
    }
    for (const k of piece.kids) add(k, piece.pivot, m);
  };
  const root = new Piece();
  hullOf(hull).build(root);
  add(root, [0, 0, 0], view);
  faces.sort((a, b) => a.z - b.z);
  const box = new THREE.Box3().setFromPoints(faces.flatMap((f) => f.p));
  const { width: W, height: H } = canvas;
  const k = Math.min((W - 6) / (box.max.x - box.min.x), (H - 6) / (box.max.y - box.min.y));
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  const c = canvas.getContext('2d')!;
  c.clearRect(0, 0, W, H);
  c.lineJoin = 'round';
  for (const f of faces) {
    c.beginPath();
    for (const v of f.p) c.lineTo(W / 2 + (v.x - cx) * k, H / 2 - (v.y - cy) * k);
    c.closePath();
    c.fillStyle = c.strokeStyle = `#${f.color.getHexString()}`;
    c.fill();
    c.stroke();
  }
}
