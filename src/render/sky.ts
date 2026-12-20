/** Everything infinitely far away: sky dome (with nebula, aurora and skyline), stars, the sun / planet / moon, horizon equalizer. */
import * as THREE from 'three';
import { clamp } from '../game/config';
import { NOISE, type Part, type Space, col, glsl } from './space';
import type { Theme } from './themes';

const FAR = 800;

export class Sky implements Part {
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private body: THREE.Mesh;
  private bodyMat: THREE.ShaderMaterial;
  private starsUp: THREE.Points;
  private starsDown: THREE.Points;
  private starMat: THREE.PointsMaterial;
  private eq: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  /** A short flash of the sky on bass hits. */
  flash = 0;
  readonly flashColor = new THREE.Color('#ffffff');

  constructor(
    private sp: Space,
    scene: THREE.Scene,
    private camera: THREE.Camera
  ) {
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uHor: { value: new THREE.Color() },
        uBg: { value: new THREE.Color() },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uSil: { value: new THREE.Color() },
        uFlashCol: { value: new THREE.Color() },
        uDrop: { value: 0 },
        uFlash: { value: 0 },
        uNebula: { value: 0 },
        uAurora: { value: 0 },
        uSkyline: { value: 0 },
        uBelow: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: glsl`
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: glsl`
        uniform vec3 uTop, uMid, uHor, uBg, uA, uB, uSil, uFlashCol;
        uniform float uDrop, uFlash, uNebula, uAurora, uSkyline, uBelow, uTime;
        varying vec3 vDir;
        ${NOISE}
        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;
          float ang = atan(d.x, -d.z);
          vec3 c = mix(uMid, uTop, smoothstep(0.0, 0.5, abs(y)));
          c += uHor * exp(-abs(y) * 26.0) * 0.3;
          c += uHor * exp(-abs(y) * 8.0) * uDrop * 0.12;

          if (uNebula > 0.0) {
            vec2 q = vec2(ang * 1.6, y * 2.6);
            float n = fbm(q * 1.7 + 3.1);
            float m = fbm(q * 3.1 - 7.7);
            c += uA * pow(n, 3.0) * 1.1 * uNebula;
            c += uB * pow(m, 4.0) * 1.3 * uNebula;
          }

          if (uAurora > 0.0 && y > 0.0) {
            float x = ang * 2.2;
            float w = fbm(vec2(x * 1.3 + uTime * 0.03, uTime * 0.02));
            float band = smoothstep(0.38, 0.7, fbm(vec2(x * 0.9 - uTime * 0.015, 1.7)));
            float e = (y - 0.15 - w * 0.2) / 0.14;
            float curtain = exp(-e * e);
            float streak = 0.55 + 0.45 * sin(x * 46.0 + w * 18.0);
            vec3 ac = mix(uA, uB, smoothstep(0.12, 0.5, y));
            c += ac * curtain * band * streak * 0.95 * uAurora;
          }

          c += uFlashCol * uFlash * 0.07 * smoothstep(-0.05, 0.4, y);

          // Skyline painted straight onto the dome: mountains or a city with lit windows.
          if (uSkyline > 0.5 && y > -0.02) {
            float h;
            float lit = 0.0;
            if (uSkyline < 1.5) {
              h = 0.012 + 0.09 * fbm(vec2(ang * 3.0, 0.3)) + 0.025 * fbm(vec2(ang * 11.0, 4.0));
            } else {
              float c1 = floor(ang * 70.0);
              float c2 = floor(ang * 31.0 + 0.5);
              h = max(0.012 + 0.07 * pow(hash21(vec2(c1, 1.0)), 2.2), 0.01 + 0.12 * pow(hash21(vec2(c2, 7.0)), 5.0));
              vec2 wc = floor(vec2(ang * 350.0, y * 420.0));
              lit = step(0.82, hash21(wc)) * step(0.004, y) * step(y, h - 0.004);
            }
            if (y < h) {
              c = mix(uSil, uSil + uHor * 0.07, smoothstep(h - 0.012, h, y));
              if (lit > 0.0) c += mix(uA, uB, hash21(floor(vec2(ang * 350.0, y * 420.0)) + 3.0)) * 0.5;
            }
          }

          // Below the horizon: the ground haze, unless this is open space.
          float below = 1.0 - smoothstep(-0.06, 0.0, y);
          c = mix(c, uBg, below * (1.0 - uBelow));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 32), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.bodyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uKind: { value: 0 },
        uTime: { value: 0 },
        uCut: { value: 0 },
        uBass: { value: 0 },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
      },
      vertexShader: glsl`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: glsl`
        uniform float uKind, uTime, uCut, uBass;
        uniform vec3 uA, uB;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          vec3 c;
          float a;
          if (uKind < 0.5) {
            // Striped sun, cut by the horizon.
            if (vUv.y < uCut) discard;
            vec3 disc = mix(uB, uA, smoothstep(-0.3, 0.45, p.y)) * 1.5;
            float bars = 1.0;
            if (p.y < 0.05) {
              float k = fract((p.y + uTime * 0.02) * 9.0);
              bars = step(mix(0.04, 0.45, 1.0 - smoothstep(-0.5, 0.05, p.y)), k);
            }
            float m = (1.0 - smoothstep(0.62, 0.64, r)) * bars;
            float glow = exp(-max(r - 0.62, 0.0) * 9.0) * (0.25 + uBass * 0.3);
            c = mix(uB, disc, m);
            a = max(m, glow * (1.0 - m));
          } else if (uKind < 1.5) {
            // Ringed planet, lit from the upper left.
            float R = 0.56;
            float m = 1.0 - smoothstep(R - 0.012, R, r);
            vec3 n = vec3(p * 2.0 / R, 0.0);
            n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
            float lam = clamp(dot(n, normalize(vec3(-0.55, 0.45, 0.7))), 0.0, 1.0);
            float bands = 0.5 + 0.5 * sin(n.y * 9.0 + vnoise(vec2(n.x * 2.0, n.y * 6.0)) * 2.5);
            vec3 pc = mix(uB, uA, bands) * (0.05 + 1.15 * lam);
            pc += uA * pow(1.0 - n.z, 3.0) * 0.5 * lam;
            float cs = cos(0.42), sn = sin(0.42);
            vec2 q = vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs) * 2.0;
            q.y *= 3.6;
            float rr = length(q);
            float ring = smoothstep(0.66, 0.7, rr) * (1.0 - smoothstep(0.95, 1.0, rr));
            ring *= 0.55 + 0.45 * sin(rr * 70.0);
            float front = step(q.y, 0.0);
            float ra = ring * (front + (1.0 - front) * (1.0 - m)) * 0.8;
            float glow = exp(-max(r - R, 0.0) * 10.0) * 0.2 * (1.0 - m);
            c = mix(uA, pc, m);
            a = max(m, glow);
            c = mix(c, mix(uA, vec3(1.0), 0.45), ra);
            a = max(a, ra);
          } else {
            // Moon with soft maria and a halo.
            float R = 0.5;
            float m = 1.0 - smoothstep(R - 0.014, R, r);
            float cr = fbm(p * 9.0 + 2.0);
            vec3 mc = mix(uB, uA, 0.5 + 0.5 * cr) * (1.0 + 0.25 * smoothstep(0.35, 0.65, cr));
            float glow = exp(-max(r - R, 0.0) * 5.0) * (0.32 + uBass * 0.2);
            c = mix(uA, mc * 1.2, m);
            a = max(m, glow * (1.0 - m));
          }
          // The halo fades out before the edge of the quad.
          gl_FragColor = vec4(c, a * (1.0 - smoothstep(0.72, 1.0, r)));
        }`,
    });
    this.body = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.bodyMat);
    this.body.renderOrder = -9;
    this.body.frustumCulled = false;
    scene.add(this.body);

    const stars = (lower: boolean) => {
      const n = 700;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const y = (0.04 + Math.random() * 0.96) * (lower ? -1 : 1);
        const rr = Math.sqrt(1 - y * y);
        pos.set([Math.cos(a) * rr * 850, y * 850, Math.sin(a) * rr * 850], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(g, this.starMat);
      pts.renderOrder = -8;
      pts.frustumCulled = false;
      scene.add(pts);
      return pts;
    };
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false });
    this.starsUp = stars(false);
    this.starsDown = stars(true);

    this.eq = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ fog: false, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
      64
    );
    this.eq.renderOrder = -7;
    this.eq.frustumCulled = false;
    scene.add(this.eq);
  }

  setTheme(t: Theme) {
    const u = this.domeMat.uniforms;
    u.uTop.value.set(t.sky.top);
    u.uMid.value.set(t.sky.mid);
    u.uHor.value.set(t.sky.hor);
    u.uBg.value.set(t.bg);
    u.uA.value.set(t.sky.a);
    u.uB.value.set(t.sky.b);
    u.uSil.value.set(t.sky.silhouette);
    u.uNebula.value = t.sky.nebula;
    u.uAurora.value = t.sky.aurora;
    u.uSkyline.value = t.sky.skyline === 'mountains' ? 1 : t.sky.skyline === 'city' ? 2 : 0;
    u.uBelow.value = t.sky.below ? 1 : 0;
    const b = this.bodyMat.uniforms;
    b.uKind.value = t.body.kind === 'sun' ? 0 : t.body.kind === 'planet' ? 1 : 2;
    b.uA.value.set(t.body.a);
    b.uB.value.set(t.body.b);
    this.starsDown.visible = t.sky.below;
    for (let i = 0; i < 64; i++) {
      const k = i % 32;
      this.eq.setColorAt(i, col(t.lanes[k < 11 ? 0 : k < 22 ? 1 : 2], 0.9));
    }
    if (this.eq.instanceColor) this.eq.instanceColor.needsUpdate = true;
  }

  update(dt: number) {
    const { sp } = this;
    const st = sp.state;
    const t = sp.theme;
    const cam = this.camera.position;
    this.dome.position.copy(cam);
    this.starsUp.position.copy(cam);
    this.starsDown.position.copy(cam);
    this.starMat.opacity = clamp((0.4 + st.lvl.high * 0.6) * t.sky.stars, 0, 1);

    this.flash = Math.max(0, this.flash - dt * 2.5);
    const u = this.domeMat.uniforms;
    u.uDrop.value = st.drop;
    u.uFlash.value = this.flash * sp.lights;
    u.uFlashCol.value.copy(this.flashColor);
    u.uTime.value = sp.time;

    // Far bodies sit straight ahead in world space (-z), so bends swing them sideways.
    const R = t.body.size * (1 + st.lvl.low * 0.04);
    this.body.position.set(cam.x + t.body.side, cam.y + t.body.height, cam.z - FAR);
    this.body.scale.setScalar(R * 2);
    this.body.lookAt(cam);
    const b = this.bodyMat.uniforms;
    b.uTime.value = sp.time;
    b.uBass.value = st.lvl.low;
    b.uCut.value = clamp(0.5 - t.body.height / (R * 2), 0, 1);

    this.eq.visible = st.opts.eq;
    if (this.eq.visible) {
      const d = this.dummy;
      const gapFromCenter = t.body.kind === 'sun' ? t.body.size * 1.25 : 40;
      for (let i = 0; i < 64; i++) {
        const k = i % 32;
        const side = i < 32 ? 1 : -1;
        const v = st.bars[k];
        d.position.set(cam.x + side * (gapFromCenter + 8 + k * 9), cam.y - 0.5, cam.z - (FAR - 10));
        d.rotation.set(0, 0, 0);
        d.scale.set(6, Math.max(0.01, v * v * 84), 2);
        d.updateMatrix();
        this.eq.setMatrixAt(i, d.matrix);
      }
      this.eq.instanceMatrix.needsUpdate = true;
    }
  }
}
