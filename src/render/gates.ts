/** The gates the road goes through, one design per world, and the rocks and ice standing along it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Theme } from './themes';

export interface GateParts {
  /** The structure, in the world's own material. */
  body: THREE.BufferGeometry;
  /** The thin lights in it that answer the beat. */
  glow: THREE.BufferGeometry;
}

const box = (w: number, h: number, d: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const flat = (g: THREE.BufferGeometry) => {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  return out;
};
const merge = (...g: THREE.BufferGeometry[]) => mergeGeometries(g.map(flat))!;

/** A four-sided pillar from y0 to y1 that gets thinner towards the top. */
function pillar(x: number, y0: number, y1: number, w0: number, w1: number, d = 1) {
  return new THREE.CylinderGeometry(w1 * 0.707, w0 * 0.707, y1 - y0, 4, 1)
    .rotateY(Math.PI / 4)
    .scale(1, 1, d)
    .translate(x, (y0 + y1) / 2, 0);
}

export function gateGeometry(kind: Theme['frame']): GateParts {
  const both = (f: (s: number) => THREE.BufferGeometry[]) => [...f(-1), ...f(1)];
  switch (kind) {
    case 'stone':
      // Two tapered pylons rooted in the valley and a heavy lintel across them.
      return {
        body: merge(
          ...both((s) => [pillar(s * 6, -16, 6.4, 2.1, 0.95, 1.2), box(1.5, 0.45, 1.7, s * 6, 6.3), box(1.55, 0.3, 1.75, s * 6.1, 1.2)]),
          box(15.6, 0.7, 1.4, 0, 6.87),
          box(12.8, 0.34, 1.05, 0, 7.39)
        ),
        glow: merge(...both((s) => [box(0.06, 3.9, 0.12, s * 5.44, 3.6, 0.5)]), box(9.6, 0.06, 0.12, 0, 6.52, 0.72)),
      };
    case 'gantry': {
      // A light bridge over the road: slim posts, a truss and a row of lamps.
      const truss: THREE.BufferGeometry[] = [box(14, 0.12, 0.12, 0, 6.6, -0.35), box(14, 0.12, 0.12, 0, 6.6, 0.35), box(14, 0.12, 0.12, 0, 7.4)];
      for (let i = -6; i <= 6; i++) truss.push(box(0.07, 0.95, 0.07, i * 1.08, 7, 0).rotateZ(0));
      return {
        body: merge(...both((s) => [pillar(s * 6.6, -14, 7.4, 0.55, 0.3), box(1.6, 0.14, 0.3, s * 6.1, 5.6)]), ...truss),
        glow: merge(...[-3, -1.8, -0.6, 0.6, 1.8, 3].map((x) => box(0.8, 0.09, 0.3, x, 6.42)), ...both((s) => [box(0.05, 5, 0.05, s * 6.4, 3.2, 0.2)])),
      };
    }
    case 'ice': {
      // Two big crystals leaning together over the road, with smaller ones at their feet.
      const crystal = (x: number, y: number, r: number, h: number, lean: number, z = 0) =>
        merge(new THREE.CylinderGeometry(r, r * 0.55, h * 0.8, 5, 1).translate(0, h * 0.4, 0), new THREE.ConeGeometry(r, h * 0.2, 5, 1).translate(0, h * 0.9, 0))
          .rotateZ(lean)
          .translate(x, y, z);
      return {
        body: merge(
          ...both((s) => [crystal(s * 7.6, -13, 0.66, 24, s * 0.3, s * 0.4), crystal(s * 8.6, -13, 0.48, 16, s * 0.12, 0.8), crystal(s * 6.9, -13, 0.42, 14.5, s * 0.04, -0.7)])
        ),
        glow: merge(...both((s) => [box(0.028, 7, 0.028, 0, 0).rotateZ(s * 0.3).translate(s * 3.55, 4.4, 0.75)])),
      };
    }
    case 'ring': {
      // A station ring in three armored arcs, with a thin light running inside it.
      const arcs: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.35;
        arcs.push(new THREE.TorusGeometry(6.1, 0.3, 4, 14, 1.5).rotateZ(a).translate(0, 1.7, 0));
        arcs.push(box(0.9, 0.5, 1.1, 6.1, 0).rotateZ(a + 0.75).translate(0, 1.7, 0));
      }
      return { body: merge(...arcs), glow: merge(new THREE.TorusGeometry(5.72, 0.035, 4, 72).translate(0, 1.7, 0)) };
    }
    default: {
      // Halo: a wide thin hoop with vanes, light enough to hang in the air.
      const vanes: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 12; i++) vanes.push(box(0.9, 0.07, 0.5, 6.95, 0).rotateZ((i * Math.PI) / 6).translate(0, 1.8, 0));
      return {
        body: merge(new THREE.TorusGeometry(6.4, 0.13, 6, 72).translate(0, 1.8, 0), ...vanes),
        glow: merge(new THREE.TorusGeometry(6.16, 0.035, 4, 72).translate(0, 1.8, 0)),
      };
    }
  }
}

const rnd = (n: number) => {
  const x = Math.sin(n * 91.7 + 3.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Colors every face of a flat geometry from its center height and how much it looks up. */
function paint(g: THREE.BufferGeometry, f: (y: number, up: number, i: number) => number | [number, number, number]) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const v = f(y, n.getY(i), i / 3);
    const rgb = typeof v === 'number' ? [v, v, v] : v;
    for (let k = 0; k < 3; k++) c.set(rgb, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** A layered rock column, 1 high and about 1 in radius: ledges and overhangs, lighter on top. `cap` tints the top. */
export function rockGeometry(cap?: [number, number, number]) {
  const sides = 8;
  const rows = [
    [0, 1.05], [0.3, 0.86], [0.33, 0.95], [0.52, 0.72], [0.55, 0.82], [0.7, 0.66], [0.73, 0.76], [0.86, 0.62], [0.885, 0.72], [0.985, 0.6], [1, 0.42],
  ];
  const at = (r: number, s: number): number[] => {
    const a = ((s % sides) / sides) * Math.PI * 2;
    const k = rows[r][1] * (0.82 + 0.36 * rnd((s % sides) * 3.7 + Math.floor(r / 2) * 0.35));
    return [Math.cos(a) * k, rows[r][0], Math.sin(a) * k];
  };
  const v: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let s = 0; s < sides; s++) v.push(...at(r, s), ...at(r + 1, s), ...at(r, s + 1), ...at(r, s + 1), ...at(r + 1, s), ...at(r + 1, s + 1));
  }
  for (let s = 0; s < sides; s++) v.push(...at(rows.length - 1, s), 0, 1.01, 0, ...at(rows.length - 1, s + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return paint(g, (y, up, i) => {
    if (cap && (up > 0.5 || y > 0.985)) return cap;
    return (0.74 + 0.26 * Math.abs(Math.sin(y * 31))) * (0.92 + rnd(i) * 0.16) * (up > 0.5 ? 1.2 : 1);
  });
}

/** A cluster of ice crystals, about 1 high. */
export function iceGeometry() {
  const one = (r: number, h: number, x: number, z: number, lx: number, lz: number) =>
    merge(new THREE.CylinderGeometry(r, r * 0.7, h * 0.76, 5, 1).translate(0, h * 0.38, 0), new THREE.ConeGeometry(r, h * 0.24, 5, 1).translate(0, h * 0.88, 0))
      .rotateX(lx)
      .rotateZ(lz)
      .translate(x, 0, z);
  const g = merge(one(0.6, 1, 0, 0, 0, 0), one(0.4, 0.86, 0.75, 0.2, 0.05, -0.012), one(0.34, 0.74, -0.6, 0.5, 0.0, 0.016), one(0.26, 0.64, 0.2, -0.8, -0.01, 0));
  return paint(g, (y, _up, i) => 0.62 + 0.38 * Math.min(1, y * 1.1) + rnd(i) * 0.1);
}

/** A lumpy asteroid of radius 1. */
export function asteroidGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('uv');
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + 1) * Math.sin(v.y * 2.7 + 2) * Math.sin(v.z * 3.3) * 0.32 + Math.sin(v.x * 7 + v.y * 5) * Math.sin(v.z * 6 + 1) * 0.07;
    // Two flat cuts, as if pieces had broken off.
    const cut = Math.min(1, 0.82 / Math.max(0.01, v.dot(new THREE.Vector3(0.6, 0.7, 0.4).normalize())), 0.86 / Math.max(0.01, v.dot(new THREE.Vector3(-0.8, -0.1, 0.6).normalize())));
    v.multiplyScalar((1 + n) * cut);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return paint(g, (_y, _up, i) => 0.85 + rnd(i) * 0.25);
}

/** A tower with two setbacks and a mast, 1 x 1 x 1. */
export function towerGeometry() {
  const part = (w: number, y0: number, y1: number) => new THREE.BoxGeometry(w, y1 - y0, w).translate(0, (y0 + y1) / 2, 0);
  const g = mergeGeometries([part(1, 0, 0.72), part(0.78, 0.72, 0.9), part(0.5, 0.9, 1), part(0.04, 1, 1.1)])!;
  g.deleteAttribute('uv');
  return g;
}
