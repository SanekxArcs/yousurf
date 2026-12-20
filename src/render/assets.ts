/** Procedural assets for the 3D world: environment map, textures, geometries. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
      uniforms: {
        uTop: { value: new THREE.Color(theme.sky.top) },
        uMid: { value: new THREE.Color(theme.sky.mid) },
        uHor: { value: new THREE.Color(theme.sky.hor) },
        uBody: { value: new THREE.Color(theme.body.a) },
        uLow: { value: new THREE.Color(theme.bg) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uMid, uHor, uBody, uLow;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 c = y > 0.0 ? mix(uMid * 2.0, uTop * 3.0, smoothstep(0.0, 0.7, y)) : mix(uMid, uLow, smoothstep(0.0, 0.3, -y));
          c += uHor * 1.6 * exp(-abs(y) * 18.0);
          float body = smoothstep(0.86, 0.9, dot(vDir, normalize(vec3(0.0, 0.12, -1.0))));
          c += uBody * 3.0 * body;
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  scene.add(sky);
  // Soft light panels above and behind: long bright reflections on the ship and the orbs.
  const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4.5), side: THREE.DoubleSide });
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

/** A square arch of four beams, centered on the road, w x h, bottom at y0. */
export function frameGeometry(w: number, h: number, bar: number, y0: number): THREE.BufferGeometry {
  const parts = [
    new THREE.BoxGeometry(w, bar, bar).translate(0, y0 + h, 0),
    new THREE.BoxGeometry(w, bar, bar).translate(0, y0, 0),
    new THREE.BoxGeometry(bar, h, bar).translate(-w / 2, y0 + h / 2, 0),
    new THREE.BoxGeometry(bar, h, bar).translate(w / 2, y0 + h / 2, 0),
  ];
  return mergeGeometries(parts)!;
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
  /** Exhausts and wing-tip lights. */
  glow: THREE.BufferGeometry;
  /** Cockpit glass. */
  canopy: THREE.BufferGeometry;
  /** Ten light bars on the wings, in the order they fill: the combo meter. */
  meter: THREE.BufferGeometry[];
  /** Where the engine flame sits. */
  exhaust: P3;
}

/** Low-poly ship: a spindle hull, wings, fins and engines, built from a hull spec. */
export function shipGeometry(kind = 'dart'): ShipParts {
  const h = HULLS[kind] || HULLS.dart;
  const w = h.width;
  const N: P3 = [0, 0.02, h.nose];
  const P: P3 = [0, h.peak, -0.05];
  const B: P3 = [0, -0.07, -0.05];
  const Sl: P3 = [-w, 0.02, 0];
  const Sr: P3 = [w, 0.02, 0];
  const Tt: P3 = [0, h.peak * 0.56, h.tail];
  const Tb: P3 = [0, -0.04, h.tail - 0.04];
  const Tl: P3 = [-w * 0.7, 0.02, h.tail - 0.02];
  const Tr: P3 = [w * 0.7, 0.02, h.tail - 0.02];
  const hull: P3[] = [
    N, Sl, P, N, P, Sr, N, B, Sl, N, Sr, B,
    P, Sl, Tl, P, Tl, Tt, P, Tt, Tr, P, Tr, Sr,
    B, Tl, Sl, B, Tb, Tl, B, Tr, Tb, B, Sr, Tr,
    Tt, Tl, Tb, Tt, Tb, Tr,
  ];
  const parts: THREE.BufferGeometry[] = [facets(hull)];
  const glow: THREE.BufferGeometry[] = [];
  const meter: THREE.BufferGeometry[] = [];
  const g = h.wing;
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  for (const s of [-1, 1]) {
    // Wing: a blade, thick at the root and thin at the tip.
    const rf: P3 = [s * (w - 0.03), 0.03, g.rootF];
    const rb: P3 = [s * (w - 0.05), 0.03, g.rootB];
    const tf: P3 = [s * g.span, -0.01, g.tipF];
    const tb: P3 = [s * (g.span + 0.03), -0.01, g.tipB];
    const low = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];
    const wing: P3[] = [
      ...quad(rf, tf, tb, rb),
      ...quad(low(rf, 0.05), low(tf, 0.015), low(tb, 0.015), low(rb, 0.05)),
      ...quad(rf, tf, low(tf, 0.015), low(rf, 0.05)),
      ...quad(rb, tb, low(tb, 0.015), low(rb, 0.05)),
    ];
    if (g.winglet > 0) wing.push(tf, tb, [s * (g.span + 0.06), g.winglet, g.tipB + 0.05]);
    parts.push(facets(wing));
    glow.push(plain(new THREE.BoxGeometry(0.018, 0.018, g.tipB - g.tipF)).translate(s * (g.span + 0.02), -0.005, (g.tipF + g.tipB) / 2));
    if (h.engines > 0) {
      // Engine under the wing root, wider at the exhaust.
      parts.push(plain(new THREE.CylinderGeometry(0.062, 0.04, 0.32, 6).rotateX(Math.PI / 2)).translate(s * h.engines, -0.03, 0.2));
      glow.push(plain(new THREE.CircleGeometry(0.05, 6)).translate(s * h.engines, -0.03, 0.362));
    }
    if (h.fins === 'two') {
      const x = s * w * 0.62;
      parts.push(facets([[x, 0.05, 0.06], [x, 0.04, h.tail - 0.02], [x + s * 0.13, 0.25, h.tail + 0.08]]));
    }
  }
  // Combo meter: five light bars along each wing, a little behind the middle of it, filling from the body outwards.
  const bar = new THREE.BoxGeometry(1, 0.012, 0.05);
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1;
    const k = (Math.floor(i / 2) + 0.5) / 5;
    const x0 = w + 0.03;
    const x1 = g.span - 0.05;
    const z0 = mix(g.rootF, g.rootB, 0.66);
    const z1 = mix(g.tipF, g.tipB, 0.6);
    const len = Math.hypot(x1 - x0, z1 - z0) / 5;
    meter.push(
      bar
        .clone()
        .scale(len * 0.72, 1, 1)
        .rotateY(-s * Math.atan2(z1 - z0, x1 - x0))
        .translate(s * mix(x0, x1, k), mix(0.038, 0.0, k), mix(z0, z1, k))
    );
  }
  let exhaust: P3 = [0, 0.03, h.tail + 0.01];
  if (h.engines > 0) {
    glow.push(plain(new THREE.CircleGeometry(0.04, 6)).translate(0, 0.025, h.tail + 0.005));
  } else {
    // One big engine in the tail.
    parts.push(plain(new THREE.CylinderGeometry(0.1, 0.07, 0.3, 6).rotateX(Math.PI / 2)).translate(0, 0, h.tail - 0.1));
    glow.push(plain(new THREE.CircleGeometry(0.085, 6)).translate(0, 0, h.tail + 0.052));
    exhaust = [0, 0, h.tail + 0.06];
  }
  if (h.fins === 'one') parts.push(facets([[0, h.peak * 0.75, 0.06], [0, h.peak * 0.56, h.tail], [0, 0.31, h.tail + 0.08]]));
  // Canopy: a small glass wedge on the spine.
  const cz = h.nose * 0.5;
  const canopy = facets([
    [0, h.peak * 0.72, cz], [-0.065, h.peak * 0.62, -0.1], [0, h.peak + 0.04, -0.08],
    [0, h.peak * 0.72, cz], [0, h.peak + 0.04, -0.08], [0.065, h.peak * 0.62, -0.1],
    [-0.065, h.peak * 0.62, -0.1], [0.065, h.peak * 0.62, -0.1], [0, h.peak + 0.04, -0.08],
  ]);
  return { body: mergeGeometries(parts)!, glow: mergeGeometries(glow)!, canopy, meter, exhaust };
}

/** Paint for the hull: color and how metallic it is. */
export const PAINTS: Record<string, { name: string; color: string; metal: number; rough: number }> = {
  steel: { name: 'Steel', color: '#8d96ab', metal: 0.4, rough: 0.5 },
  pearl: { name: 'Pearl', color: '#c2c7d2', metal: 0.15, rough: 0.5 },
  graphite: { name: 'Graphite', color: '#2b2f3a', metal: 0.55, rough: 0.4 },
  ember: { name: 'Ember', color: '#c9382f', metal: 0.3, rough: 0.45 },
  cobalt: { name: 'Cobalt', color: '#2b62d9', metal: 0.3, rough: 0.45 },
  gold: { name: 'Gold', color: '#a47422', metal: 0.6, rough: 0.48 },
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
