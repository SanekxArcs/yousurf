/**
 * The cars. They are hulls like the ships (see ships.ts), only with a body drawn over cross-sections and
 * four wheels that turn, steer and fold flat when the car takes off. The shapes are our own, without badges.
 */
import * as THREE from 'three';
import { clamp } from '../game/config';
import { type Hull, type P3, type Piece, type Slot, SIDES, ease } from './ships';

/** Half a cross-section, from the sill up to the middle line: [x, y, shift along z]. */
type Half = [number, number, number?][];
/** One section; `paint` is for the strips between it and the next one, from the sill up. */
type Row = { z: number; at: Half; paint?: Slot[] };

/** A skin over half cross-sections, mirrored. Every row has the same number of points. */
function loft(p: Piece, rows: Row[], paint: Slot[], ends: Slot | null = 'trim') {
  for (const s of SIDES) {
    const pt = (r: Row, i: number): P3 => [r.at[i][0] * s, r.at[i][1], r.z + (r.at[i][2] ?? 0)];
    for (let k = 0; k < rows.length - 1; k++) {
      const slots = rows[k].paint ?? paint;
      for (let i = 0; i < slots.length; i++) p.quad(slots[i], pt(rows[k], i), pt(rows[k], i + 1), pt(rows[k + 1], i + 1), pt(rows[k + 1], i));
    }
    if (!ends) continue;
    for (const r of [rows[0], rows[rows.length - 1]])
      for (let i = 0; i < r.at.length - 1; i++) p.tri(ends, [0, r.at[0][1], r.z], pt(r, i), pt(r, i + 1));
  }
}

/** The height of the wheels' axles: the tires just clear the road. */
const AXLE = -0.07;

/** A wheel with five spokes. The front pair steers into a lane change. */
function wheel(p: Piece, s: number, x: number, z: number, r: number, w: number, front: boolean, rim: Slot = 'chrome') {
  const y = r - 0.115 + AXLE;
  const hub = p.child([s * x, y, z], (g, m) => {
    g.rotation.y = front ? clamp(-m.bank * 0.07, -0.4, 0.4) : 0;
    g.rotation.z = s * ease(g, m.air, m, 9) * 1.35;
  });
  const spin = hub.child([s * x, y, z], (g, m) => {
    g.rotation.x -= m.dt * (13 + m.rush * 8);
  });
  spin.geo('trim', new THREE.CylinderGeometry(r, r, w, 16).rotateZ(Math.PI / 2), s * x, y, z);
  const face = s * (x + w / 2 + 0.002);
  spin.geo(rim, new THREE.RingGeometry(r * 0.62, r * 0.74, 16).rotateY(Math.PI / 2), face, y, z);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const dir = (k: number, side: number): P3 => [face, y + Math.cos(a) * k - Math.sin(a) * side, z + Math.sin(a) * k + Math.cos(a) * side];
    spin.quad(rim, dir(0, -r * 0.13), dir(r * 0.68, -r * 0.08), dir(r * 0.68, r * 0.08), dir(0, r * 0.13));
  }
  // The inner side lights up: it is what the road sees when the wheels are folded.
  hub.geo('glow', new THREE.RingGeometry(r * 0.35, r * 0.6, 14).rotateY(Math.PI / 2), s * (x - w / 2 - 0.004), y, z);
}

/** A dark wheel arch on the flank. */
function arch(p: Piece, s: number, x: number, z: number, r: number) {
  p.geo('trim', new THREE.CircleGeometry(r, 18).rotateY(Math.PI / 2), s * x, AXLE + 0.005, z);
}

/** A round lamp facing back (or forward). */
function lamp(p: Piece, slot: Slot, x: number, y: number, z: number, r: number) {
  p.geo(slot, new THREE.CircleGeometry(r, 12), x, y, z);
}

export const CARS: Record<string, Hull> = {
  rotor: {
    name: 'Rotor',
    blurb: 'A high-revving coupe in team colors. Made for the Midnight paint',
    build(p) {
      const plain: Slot[] = ['trim', 'body', 'body', 'body'];
      const silver: Slot[] = ['trim', 'chrome', 'chrome', 'body'];
      loft(p, [
        { z: -0.76, at: [[0.17, -0.11], [0.2, -0.06], [0.18, -0.015], [0.12, 0], [0, 0.004]] },
        { z: -0.66, at: [[0.27, -0.14], [0.3, -0.06], [0.28, 0.025], [0.19, 0.024], [0, 0.034]] },
        { z: -0.47, at: [[0.3, -0.14], [0.336, -0.05], [0.315, 0.085], [0.21, 0.062], [0, 0.08]] },
        { z: -0.27, at: [[0.3, -0.145], [0.325, -0.05], [0.3, 0.075], [0.2, 0.076], [0, 0.092]] },
        { z: 0.02, at: [[0.3, -0.145], [0.315, -0.05, -0.05], [0.29, 0.072, 0.05], [0.2, 0.088], [0, 0.094]], paint: ['trim', 'yellow', 'yellow', 'body'] },
        { z: 0.07, at: [[0.3, -0.145], [0.316, -0.05, -0.05], [0.292, 0.074, 0.05], [0.2, 0.09], [0, 0.096]], paint: ['trim', 'red', 'red', 'body'] },
        { z: 0.14, at: [[0.3, -0.145], [0.318, -0.05, -0.05], [0.295, 0.077, 0.05], [0.2, 0.092], [0, 0.098]], paint: silver },
        { z: 0.27, at: [[0.3, -0.145], [0.326, -0.05], [0.305, 0.084], [0.2, 0.096], [0, 0.1]], paint: silver },
        { z: 0.46, at: [[0.3, -0.14], [0.34, -0.04], [0.32, 0.1], [0.2, 0.112], [0, 0.116]], paint: silver },
        { z: 0.64, at: [[0.28, -0.12], [0.312, -0.03], [0.288, 0.092], [0.2, 0.114], [0, 0.12]], paint: silver },
        { z: 0.71, at: [[0.25, -0.11], [0.288, -0.03], [0.266, 0.066], [0.2, 0.086], [0, 0.09]] },
      ], plain);
      const glass: Slot[] = ['glass', 'glass'];
      loft(p, [
        { z: -0.25, at: [[0.24, 0.074], [0.19, 0.084], [0, 0.094]], paint: glass },
        { z: -0.01, at: [[0.268, 0.078], [0.188, 0.222], [0, 0.236]] },
        { z: 0.19, at: [[0.268, 0.084], [0.188, 0.234], [0, 0.246]] },
        { z: 0.35, at: [[0.255, 0.094], [0.168, 0.202], [0, 0.216]], paint: glass },
        { z: 0.56, at: [[0.21, 0.11], [0.15, 0.121], [0, 0.126]] },
      ], ['glass', 'body'], null);
      // The nose: a wide mouth, eyes swept back, a bulge on the bonnet.
      p.quad('trim', [-0.15, -0.045, -0.768], [0.15, -0.045, -0.768], [0.11, -0.1, -0.768], [-0.11, -0.1, -0.768]);
      p.quad('red', [-0.05, 0.096, -0.262], [0.05, 0.096, -0.262], [0.03, 0.046, -0.64], [-0.03, 0.046, -0.64]);
      for (const s of SIDES) {
        p.quad('glow', [s * 0.17, 0.004, -0.735], [s * 0.255, 0.018, -0.69], [s * 0.3, 0.05, -0.58], [s * 0.23, 0.05, -0.6]);
        p.rod('body', [s * 0.262, 0.082, 0.09], [s * 0.19, 0.23, 0.08], 0.012);
        p.box('body', 0.05, 0.032, 0.05, s * 0.32, 0.1, -0.14);
        // Two round lamps on each side of the tail.
        lamp(p, 'trim', s * 0.2, 0.03, 0.714, 0.056);
        lamp(p, 'glow', s * 0.226, 0.03, 0.718, 0.03);
        lamp(p, 'glow', s * 0.165, 0.032, 0.718, 0.022);
        p.nozzle(s * 0.15, -0.105, 0.7, 0.032, 0.06);
        for (const [z, front] of [[-0.47, true], [0.45, false]] as const) {
          arch(p, s, 0.341, z, 0.135);
          wheel(p, s, 0.306, z, 0.115, 0.09, front);
        }
        // A low wing on two posts carries the combo meter.
        p.rod('trim', [s * 0.17, 0.11, 0.62], [s * 0.17, 0.176, 0.66], 0.01);
        p.meter(s, [0.02, 0.196, 0.722], [0.27, 0.19, 0.722]);
        p.mark(s > 0 ? 1 : 0, [s * 0.226, 0.03, 0.73]);
      }
      p.blade(1, [-0.29, 0.182, 0.62], [0.29, 0.182, 0.62], [0.29, 0.186, 0.72], [-0.29, 0.186, 0.72], 0.012, 0.012);
      p.mark(2, [0, -0.1, 0.74]);
    },
  },

  formula: {
    name: 'Formula',
    blurb: 'Open wheels, and a rear wing that opens in a rush',
    build(p) {
      p.tube([
        { z: -0.86, w: 0.03, h: 0.016, y: -0.05, slot: 'accent' },
        { z: -0.7, w: 0.05, h: 0.03, y: -0.03 },
        { z: -0.34, w: 0.085, h: 0.07, y: 0 },
        { z: -0.06, w: 0.12, h: 0.085, y: 0.005 },
        { z: 0.3, w: 0.1, h: 0.085, y: 0.005 },
        { z: 0.66, w: 0.05, h: 0.05, y: 0 },
      ]);
      // The air box behind the driver, with a fin down the spine.
      p.tube([
        { z: 0.02, w: 0.04, h: 0.045, y: 0.15, slot: 'accent' },
        { z: 0.09, w: 0.05, h: 0.055, y: 0.14 },
        { z: 0.3, w: 0.035, h: 0.045, y: 0.1 },
        { z: 0.56, w: 0.01, h: 0.02, y: 0.05 },
      ], 0, null);
      p.quad('accent', [0, 0.17, 0.12], [0, 0.17, 0.44], [0, 0.07, 0.52], [0, 0.1, 0.24]);
      p.geo('glass', new THREE.IcosahedronGeometry(0.052, 1), 0, 0.115, -0.05);
      p.geo('yellow', new THREE.RingGeometry(0.05, 0.062, 12, 1, 0, Math.PI).rotateX(-0.2), 0, 0.115, -0.04);
      // The halo around the cockpit.
      p.rod('trim', [0, 0.06, -0.24], [0, 0.155, -0.16], 0.01);
      p.box('trim', 0.6, 0.012, 0.8, 0, -0.095, 0.08);
      p.quad('accent', [-0.4, -0.125, -0.74], [0.4, -0.125, -0.74], [0.38, -0.105, -0.88], [-0.38, -0.105, -0.88]);
      p.quad('body', [-0.38, -0.105, -0.72], [0.38, -0.105, -0.72], [0.38, -0.085, -0.79], [-0.38, -0.085, -0.79]);
      for (const s of SIDES) {
        p.rod('trim', [0, 0.155, -0.16], [s * 0.075, 0.155, -0.06], 0.01);
        p.rod('trim', [s * 0.075, 0.155, -0.06], [s * 0.05, 0.13, 0.05], 0.01);
        p.box('trim', 0.012, 0.075, 0.18, s * 0.39, -0.095, -0.79);
        // Side pods with a dark mouth.
        p.tube([
          { z: -0.12, w: 0.07, h: 0.055, y: -0.02, slot: 'body' },
          { z: 0.12, w: 0.085, h: 0.06, y: -0.02 },
          { z: 0.46, w: 0.03, h: 0.03, y: -0.045 },
        ], s * 0.17, 'trim');
        lamp(p, 'trim', s * 0.17, -0.02, -0.124, 0.046);
        p.quad('red', [s * 0.13, 0.044, -0.1], [s * 0.2, 0.044, -0.1], [s * 0.21, 0.046, 0.12], [s * 0.13, 0.046, 0.12]);
        for (const [z, r, w, x] of [[-0.54, 0.115, 0.115, 0.37], [0.5, 0.125, 0.15, 0.36]] as const) {
          for (const y of [0.01, -0.06]) for (const dz of [-0.09, 0.09]) p.rod('trim', [s * 0.05, y, z + dz], [s * (x - w / 2), AXLE + y * 0.5, z], 0.007);
          wheel(p, s, x, z, r, w, z < 0, 'yellow');
        }
        p.box('body', 0.012, 0.2, 0.2, s * 0.29, 0.12, 0.72);
        p.meter(s, [0.02, 0.225, 0.79], [0.27, 0.225, 0.79]);
        p.mark(s > 0 ? 1 : 0, [s * 0.29, 0.2, 0.82]);
      }
      p.box('trim', 0.02, 0.2, 0.05, 0, 0.09, 0.7);
      p.quad('accent', [-0.285, 0.175, 0.64], [0.285, 0.175, 0.64], [0.285, 0.195, 0.72], [-0.285, 0.195, 0.72]);
      const flap = p.child([0, 0.22, 0.79], (g, m) => {
        g.rotation.x = ease(g, clamp(m.rush, 0, 1), m, 5) * -0.7;
      });
      flap.quad('accent', [-0.285, 0.2, 0.72], [0.285, 0.2, 0.72], [0.285, 0.25, 0.785], [-0.285, 0.25, 0.785]);
      p.box('glow', 0.05, 0.05, 0.012, 0, -0.02, 0.72);
      p.mark(2, [0, 0.02, 0.74]);
    },
  },

  muscle: {
    name: 'Muscle',
    blurb: 'A big block that gulps air on every kick',
    build(p) {
      // Sill, flank, bonnet, stripe, the gap between the stripes.
      const paint: Slot[] = ['trim', 'body', 'body', 'accent', 'body'];
      const half = (w: number, low: number, mid: number, top: number): Half => [[w - 0.03, low], [w, mid], [w - 0.015, top - 0.008], [0.12, top + 0.004], [0.035, top + 0.008], [0, top + 0.009]];
      loft(p, [
        { z: -0.78, at: half(0.29, -0.11, -0.05, 0.05) },
        { z: -0.72, at: half(0.325, -0.14, -0.04, 0.074) },
        { z: -0.46, at: half(0.335, -0.14, -0.035, 0.092) },
        { z: -0.18, at: half(0.325, -0.145, -0.045, 0.098) },
        { z: 0.2, at: half(0.325, -0.145, -0.045, 0.1) },
        { z: 0.44, at: half(0.342, -0.14, -0.03, 0.118) },
        { z: 0.68, at: half(0.33, -0.13, -0.03, 0.128) },
        { z: 0.76, at: half(0.31, -0.11, -0.04, 0.142) },
      ], paint);
      const top = (w: number, y0: number, roof: number, y1: number): Half => [[w, y0], [roof, y1], [0.1, y1 + 0.008], [0.032, y1 + 0.01], [0, y1 + 0.01]];
      const glass: Slot[] = ['glass', 'glass', 'glass', 'glass'];
      loft(p, [
        { z: -0.16, at: top(0.27, 0.096, 0.22, 0.104), paint: glass },
        { z: 0.01, at: top(0.285, 0.098, 0.205, 0.236), paint: ['glass', 'body', 'accent', 'body'] },
        { z: 0.24, at: top(0.285, 0.102, 0.205, 0.236), paint: ['body', 'glass', 'glass', 'glass'] },
        { z: 0.58, at: top(0.27, 0.124, 0.2, 0.134) },
      ], glass, null);
      // The grille with four lamps, the bumpers.
      p.quad('trim', [-0.27, 0.035, -0.785], [0.27, 0.035, -0.785], [0.27, -0.045, -0.785], [-0.27, -0.045, -0.785]);
      p.box('chrome', 0.62, 0.028, 0.03, 0, -0.075, -0.785);
      p.box('chrome', 0.64, 0.03, 0.03, 0, -0.075, 0.77);
      p.quad('trim', [-0.28, 0.095, 0.766], [0.28, 0.095, 0.766], [0.28, 0.015, 0.766], [-0.28, 0.015, 0.766]);
      // The blower through the bonnet: its three flaps snap open on the kick.
      p.box('trim', 0.13, 0.05, 0.2, 0, 0.12, -0.4);
      p.box('chrome', 0.1, 0.05, 0.16, 0, 0.165, -0.4);
      p.box('red', 0.14, 0.045, 0.1, 0, 0.21, -0.42);
      for (let i = -1; i < 2; i++) {
        const f = p.child([i * 0.043, 0.21, -0.472], (g, m) => {
          g.rotation.x = -ease(g, 0.12 + m.bass * 1.1, m, 16);
        });
        f.quad('chrome', [i * 0.043 - 0.018, 0.228, -0.474], [i * 0.043 + 0.018, 0.228, -0.474], [i * 0.043 + 0.018, 0.192, -0.474], [i * 0.043 - 0.018, 0.192, -0.474]);
      }
      for (const s of SIDES) {
        lamp(p, 'glow', s * 0.225, -0.005, -0.79, 0.032);
        lamp(p, 'glow', s * 0.15, -0.005, -0.79, 0.026);
        for (let i = 0; i < 3; i++) p.box('glow', 0.04, 0.05, 0.01, s * (0.24 - i * 0.052), 0.055, 0.77);
        // Pipes along the sills.
        p.rod('chrome', [s * 0.335, -0.125, -0.26], [s * 0.335, -0.125, 0.24], 0.02);
        p.nozzle(s * 0.2, -0.11, 0.77, 0.03, 0.06);
        for (const [z, r, w, front] of [[-0.47, 0.115, 0.09, true], [0.45, 0.125, 0.12, false]] as const) {
          arch(p, s, 0.345, z, 0.138);
          wheel(p, s, 0.356 - w / 2, z, r, w, front);
        }
        p.meter(s, [0.02, 0.155, 0.768], [0.3, 0.148, 0.768]);
        p.mark(s > 0 ? 1 : 0, [s * 0.24, 0.055, 0.79]);
      }
      p.mark(2, [0, -0.1, 0.8]);
    },
  },

  wedge: {
    name: 'Wedge',
    blurb: 'Straight from 1985: the headlights pop up as your multiplier grows',
    build(p) {
      const paint: Slot[] = ['trim', 'body', 'accent', 'body'];
      loft(p, [
        { z: -0.8, at: [[0.24, -0.12], [0.27, -0.09], [0.265, -0.075], [0.24, -0.068], [0, -0.062]] },
        { z: -0.46, at: [[0.29, -0.14], [0.325, -0.05], [0.32, -0.02], [0.27, 0.01], [0, 0.018]] },
        { z: -0.22, at: [[0.29, -0.145], [0.322, -0.03], [0.318, 0.005], [0.27, 0.052], [0, 0.06]] },
        { z: 0.24, at: [[0.29, -0.145], [0.326, -0.015], [0.322, 0.02], [0.275, 0.092], [0, 0.1]] },
        { z: 0.46, at: [[0.3, -0.14], [0.344, -0.01], [0.34, 0.025], [0.28, 0.114], [0, 0.12]] },
        { z: 0.7, at: [[0.28, -0.11], [0.325, -0.01], [0.32, 0.025], [0.27, 0.124], [0, 0.13]] },
      ], paint);
      loft(p, [
        { z: -0.28, at: [[0.255, 0.042], [0.2, 0.048], [0, 0.054]], paint: ['glass', 'glass'] },
        { z: 0.06, at: [[0.272, 0.07], [0.168, 0.212], [0, 0.22]] },
        { z: 0.22, at: [[0.274, 0.088], [0.168, 0.212], [0, 0.22]], paint: ['body', 'trim'] },
        { z: 0.62, at: [[0.25, 0.12], [0.2, 0.13], [0, 0.134]] },
      ], ['glass', 'body'], null);
      // Louvres over the rear window.
      for (let i = 0; i < 5; i++) p.box('body', 0.3, 0.008, 0.045, 0, 0.21 - i * 0.017, 0.28 + i * 0.066);
      p.quad('trim', [-0.29, 0.085, 0.704], [0.29, 0.085, 0.704], [0.29, 0.005, 0.704], [-0.29, 0.005, 0.704]);
      p.quad('trim', [-0.2, -0.06, -0.62], [0.2, -0.06, -0.62], [0.2, -0.075, -0.79], [-0.2, -0.075, -0.79]);
      for (const s of SIDES) {
        const eye = p.child([s * 0.19, 0, -0.46], (g, m) => {
          g.rotation.x = -ease(g, 0.15 + clamp(m.flow, 0, 1) * 0.75, m, 3);
        });
        eye.quad('body', [s * 0.13, 0.022, -0.46], [s * 0.25, 0.018, -0.46], [s * 0.25, -0.012, -0.58], [s * 0.13, -0.008, -0.58]);
        eye.quad('glow', [s * 0.14, -0.01, -0.582], [s * 0.24, -0.014, -0.582], [s * 0.24, -0.05, -0.576], [s * 0.14, -0.046, -0.576]);
        // One bar of light across the tail, and light under the sills.
        for (let i = 0; i < 3; i++) p.box('glow', 0.26, 0.012, 0.01, s * 0.145, 0.07 - i * 0.022, 0.708);
        p.rod('glow', [s * 0.3, -0.15, -0.28], [s * 0.3, -0.15, 0.28], 0.009);
        p.box('trim', 0.02, 0.06, 0.14, s * 0.322, 0.06, 0.28);
        p.box('body', 0.022, 0.12, 0.1, s * 0.285, 0.17, 0.66);
        for (const [z, front] of [[-0.47, true], [0.45, false]] as const) {
          arch(p, s, 0.345, z, 0.135);
          wheel(p, s, 0.311, z, 0.115, 0.09, front, 'yellow');
        }
        p.meter(s, [0.02, 0.254, 0.735], [0.29, 0.25, 0.735]);
        p.mark(s > 0 ? 1 : 0, [s * 0.28, 0.05, 0.72]);
      }
      p.blade(1, [-0.32, 0.24, 0.6], [0.32, 0.24, 0.6], [0.32, 0.246, 0.73], [-0.32, 0.246, 0.73], 0.012, 0.012);
      p.nozzle(0, -0.08, 0.71, 0.04, 0.06);
      p.mark(2, [0, -0.08, 0.75]);
    },
  },
};
