/** Procedural assets for the 3D world: environment map, textures, geometries. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air } from './air';
import type { Theme } from './themes';

/**
 * The world's sky as an environment map, so chrome and glass reflect the place they are in.
 * A gradient sphere with a bright body ahead, plus light panels for crisp highlights.
 */
export function makeEnvironment(renderer: THREE.WebGLRenderer, theme: Theme): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { ...air, uLow: { value: new THREE.Color(theme.light.ground) } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLow;
        varying vec3 vDir;
        ${AIR}
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyAt(d) * 1.25;
          c = mix(c, uLow * 0.55, smoothstep(0.02, -0.25, d.y));
          c += aGlow * pow(max(dot(d, aBody), 0.0), 60.0) * 5.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  scene.add(sky);
  // Soft light panels above and behind: long bright reflections on the ship and the orbs.
  const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.4, 2.6), side: THREE.DoubleSide });
  for (const [x, y, z, w, h] of [
    [-4, 6, 2, 6, 1.2],
    [4, 5, 3, 3, 1.5],
    [0, 7, -2, 8, 0.6],
  ]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), panel);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  return rt;
}

/** Round soft dot, for sparks, glows and contact shadows. */
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)'));
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type P3 = [number, number, number];

/** Flat-shaded geometry from loose triangles. */
function facets(tris: P3[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** A built-in geometry in the same form as `facets`, so they can be merged. */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.toNonIndexed();
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  return out;
}

const quad = (a: P3, b: P3, c: P3, d: P3): P3[] => [a, b, c, a, c, d];

/** A hull: the same builder makes every ship from these numbers (1 unit = 1 lane, nose towards -z). */
interface HullSpec {
  name: string;
  blurb: string;
  nose: number;
  tail: number;
  /** Half width and top height of the body. */
  width: number;
  peak: number;
  wing: { rootF: number; rootB: number; span: number; tipF: number; tipB: number; winglet: number };
  fins: 'one' | 'two' | 'none';
  /** Sideways position of the two engines; 0 = one big engine in the tail. */
  engines: number;
}

export const HULLS: Record<string, HullSpec> = {
  dart: {
    name: 'Dart',
    blurb: 'Swept wings and a tail fin',
    nose: -0.72, tail: 0.34, width: 0.17, peak: 0.16,
    wing: { rootF: -0.2, rootB: 0.27, span: 0.6, tipF: 0.17, tipB: 0.35, winglet: 0.15 },
    fins: 'one', engines: 0.3,
  },
  manta: {
    name: 'Manta',
    blurb: 'A wide flying wing',
    nose: -0.5, tail: 0.3, width: 0.25, peak: 0.12,
    wing: { rootF: -0.34, rootB: 0.27, span: 0.84, tipF: 0.02, tipB: 0.3, winglet: 0.08 },
    fins: 'two', engines: 0.17,
  },
  needle: {
    name: 'Needle',
    blurb: 'Long nose, wings swept forward',
    nose: -0.94, tail: 0.38, width: 0.12, peak: 0.14,
    wing: { rootF: 0.02, rootB: 0.31, span: 0.5, tipF: -0.16, tipB: 0.0, winglet: 0 },
    fins: 'two', engines: 0,
  },
};

export interface ShipParts {
  /** The painted metal. */
  body: THREE.BufferGeometry;
  /** Dark metal: belly, intakes, nozzles, leading edges. */
  trim: THREE.BufferGeometry;
  /** Exhausts and wing-tip lights. */
  glow: THREE.BufferGeometry;
  /** Cockpit glass. */
  canopy: THREE.BufferGeometry;
  /** Ten light bars on the wings, in the order they fill: the combo meter. */
  meter: THREE.BufferGeometry[];
  /** Where the engine flame sits. */
  exhaust: P3;
}

/** Skin over a row of six-sided sections from nose to tail; the lower faces go to `under`. */
function loft(rows: { z: number; w: number; top: number; low: number; y?: number }[], over: P3[], under: P3[]) {
  const ring = (r: (typeof rows)[number]): P3[] => {
    const y = r.y ?? 0.02;
    return [
      [-r.w * 0.42, y + r.top, r.z], [r.w * 0.42, y + r.top, r.z], [r.w, y, r.z],
      [r.w * 0.5, y - r.low, r.z], [-r.w * 0.5, y - r.low, r.z], [-r.w, y, r.z],
    ];
  };
  for (let i = 0; i < rows.length - 1; i++) {
    const a = ring(rows[i]);
    const b = ring(rows[i + 1]);
    for (let k = 0; k < 6; k++) {
      const n = (k + 1) % 6;
      (k >= 2 && k <= 4 ? under : over).push(...quad(a[k], a[n], b[n], b[k]));
    }
  }
  const e = ring(rows[rows.length - 1]);
  under.push(...quad(e[0], e[1], e[2], e[5]), ...quad(e[2], e[3], e[4], e[5]));
}

/** Low-poly ship: a lofted hull with a dark belly, wings, fins, intakes and engines, built from a hull spec. */
export function shipGeometry(kind = 'dart'): ShipParts {
  const h = HULLS[kind] || HULLS.dart;
  const w = h.width;
  const over: P3[] = [];
  const under: P3[] = [];
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  const at = (k: number) => mix(h.nose, h.tail, k);
  loft(
    [
      { z: at(0), w: 0.012, top: 0.006, low: 0.006, y: 0.005 },
      { z: at(0.2), w: w * 0.34, top: h.peak * 0.32, low: 0.022, y: 0.01 },
      { z: at(0.46), w: w * 0.72, top: h.peak * 0.7, low: 0.045 },
      { z: at(0.7), w, top: h.peak * 0.92, low: 0.06 },
      { z: at(0.9), w: w * 0.86, top: h.peak * 0.74, low: 0.055 },
      { z: at(1), w: w * 0.62, top: h.peak * 0.5, low: 0.035 },
    ],
    over,
    under
  );
  const trim: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const meter: THREE.BufferGeometry[] = [];
  const g = h.wing;
  for (const s of [-1, 1]) {
    // Wing: a blade, thick at the root and thin at the tip, with a dark leading edge.
    const rf: P3 = [s * (w * 0.8), 0.035, g.rootF];
    const rb: P3 = [s * (w * 0.75), 0.035, g.rootB];
    const tf: P3 = [s * g.span, -0.015, g.tipF];
    const tb: P3 = [s * (g.span + 0.02), -0.015, g.tipB];
    const low = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];
    const fwd = (p: P3, d: number): P3 => [p[0], p[1] - 0.008, p[2] - d];
    over.push(...quad(rf, tf, tb, rb));
    under.push(...quad(low(rf, 0.05), low(tf, 0.014), low(tb, 0.014), low(rb, 0.05)));
    under.push(...quad(rf, tf, fwd(tf, 0.02), fwd(rf, 0.05)), ...quad(fwd(rf, 0.05), fwd(tf, 0.02), low(tf, 0.014), low(rf, 0.05)));
    under.push(...quad(rb, tb, low(tb, 0.014), low(rb, 0.05)));
    if (g.winglet > 0) {
      const x = s * g.span;
      over.push(...quad([x, -0.015, g.tipF], [x + s * 0.02, -0.015, g.tipB], [x + s * 0.075, g.winglet, g.tipB + 0.07], [x + s * 0.06, g.winglet, g.tipB - 0.02]));
    }
    glow.push(plain(new THREE.BoxGeometry(0.014, 0.014, g.tipB - g.tipF + 0.02)).translate(s * (g.span + 0.012), -0.015, (g.tipF + g.tipB) / 2));
    // Intakes on the shoulders.
    trim.push(plain(new THREE.BoxGeometry(w * 0.42, 0.055, 0.2)).translate(s * w * 0.92, 0.045, mix(h.nose, h.tail, 0.72)));
    if (h.engines > 0) {
      // Engine under the wing root, wider at the exhaust.
      over.push(...tris(new THREE.CylinderGeometry(0.052, 0.034, 0.3, 8).rotateX(Math.PI / 2).translate(s * h.engines, -0.02, 0.17)));
      trim.push(plain(new THREE.CylinderGeometry(0.06, 0.054, 0.07, 8, 1, true).rotateX(Math.PI / 2)).translate(s * h.engines, -0.02, 0.35));
      glow.push(plain(new THREE.CircleGeometry(0.047, 8)).translate(s * h.engines, -0.02, 0.352));
    }
    if (h.fins === 'two') {
      const x = s * w * 0.62;
      const z = h.tail;
      over.push(...quad([x, 0.05, z - 0.3], [x, 0.04, z - 0.02], [x + s * 0.1, 0.23, z + 0.08], [x + s * 0.09, 0.22, z - 0.03]));
    }
  }
  // Combo meter: a strip of ten lights along the back edge of the wings, filling from the body outwards.
  const bar = new THREE.BoxGeometry(1, 0.01, 0.022);
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1;
    const k = (Math.floor(i / 2) + 0.5) / 5;
    const x0 = w + 0.015;
    const x1 = g.span - 0.02;
    const z0 = mix(g.rootF, g.rootB, 0.84);
    const z1 = mix(g.tipF, g.tipB, 0.8);
    const len = Math.hypot(x1 - x0, z1 - z0) / 5;
    meter.push(
      bar
        .clone()
        .scale(len * 0.86, 1, 1)
        .rotateY(-s * Math.atan2(z1 - z0, x1 - x0))
        .translate(s * mix(x0, x1, k), mix(0.036, -0.01, k), mix(z0, z1, k))
    );
  }
  let exhaust: P3 = [0, 0.03, h.tail + 0.01];
  if (h.engines > 0) glow.push(plain(new THREE.CircleGeometry(0.03, 6)).translate(0, 0.03, h.tail + 0.005));
  else {
    // One big engine in the tail.
    over.push(...tris(new THREE.CylinderGeometry(0.095, 0.07, 0.3, 8).rotateX(Math.PI / 2).translate(0, 0.01, h.tail - 0.1)));
    trim.push(plain(new THREE.CylinderGeometry(0.105, 0.097, 0.09, 8, 1, true).rotateX(Math.PI / 2)).translate(0, 0.01, h.tail + 0.08));
    glow.push(plain(new THREE.CircleGeometry(0.086, 8)).translate(0, 0.01, h.tail + 0.054));
    exhaust = [0, 0.01, h.tail + 0.08];
  }
  if (h.fins === 'one') {
    const z = h.tail;
    for (const s of [-1, 1]) over.push(...quad([s * 0.014, h.peak * 0.7, z - 0.3], [s * 0.012, h.peak * 0.45, z], [0, 0.29, z + 0.1], [0, 0.28, z - 0.02]));
  }
  // Canopy: a long glass drop on the spine.
  const glass: P3[] = [];
  const cz = (k: number) => mix(at(0.26), at(0.72), k);
  loft(
    [
      { z: cz(0), w: 0.008, top: 0.004, low: 0, y: h.peak * 0.45 },
      { z: cz(0.35), w: w * 0.36, top: 0.05, low: 0, y: h.peak * 0.62 },
      { z: cz(0.65), w: w * 0.42, top: 0.055, low: 0, y: h.peak * 0.82 },
      { z: cz(1), w: 0.02, top: 0.012, low: 0, y: h.peak * 0.95 },
    ],
    glass,
    glass
  );
  trim.push(facets(under));
  return { body: facets(over), trim: mergeGeometries(trim)!, glow: mergeGeometries(glow)!, canopy: facets(glass), meter, exhaust };
}

/** The triangles of a built-in geometry as loose points. */
function tris(g: THREE.BufferGeometry): P3[] {
  const p = g.toNonIndexed().attributes.position;
  return Array.from({ length: p.count }, (_, i): P3 => [p.getX(i), p.getY(i), p.getZ(i)]);
}

/** Paint for the hull: color and how metallic it is. */
export const PAINTS: Record<string, { name: string; color: string; metal: number; rough: number }> = {
  steel: { name: 'Steel', color: '#98a4bd', metal: 0.45, rough: 0.38 },
  pearl: { name: 'Pearl', color: '#e4e6ee', metal: 0.05, rough: 0.34 },
  graphite: { name: 'Graphite', color: '#2a2f3c', metal: 0.6, rough: 0.34 },
  ember: { name: 'Ember', color: '#e0402c', metal: 0.1, rough: 0.36 },
  cobalt: { name: 'Cobalt', color: '#2460e6', metal: 0.1, rough: 0.36 },
  gold: { name: 'Gold', color: '#d9a23a', metal: 0.75, rough: 0.34 },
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

export const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
