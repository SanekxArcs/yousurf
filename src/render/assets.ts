/** Shared assets for the 3D world: environment map, soft dot texture, easing. */
import * as THREE from 'three';
import { AIR, airAhead, setAir } from './air';
import type { Theme } from './themes';

/**
 * The world's sky as an environment map, so chrome and glass reflect the place they are in.
 * A gradient sphere with a bright body ahead, plus light panels for crisp highlights.
 * One generator serves all worlds: a new one would compile its shaders again, which froze the game for half a second.
 */
export class Environments {
  private scene = new THREE.Scene();
  private low = { value: new THREE.Color() };
  private pmrem: THREE.PMREMGenerator;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(10, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { ...airAhead, uLow: this.low },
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
    this.scene.add(sky);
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
      this.scene.add(m);
    }
  }

  make(theme: Theme) {
    setAir(theme, airAhead);
    this.low.value.set(theme.light.ground);
    return this.pmrem.fromScene(this.scene, 0.02);
  }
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

export const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
