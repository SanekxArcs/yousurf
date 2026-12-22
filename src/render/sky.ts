/** Everything infinitely far away: the sky dome (clouds, nebula, aurora, ridgelines), stars, and the sun, planet or moon. */
import * as THREE from 'three';
import { clamp } from '../game/config';
import { AIR, air } from './air';
import { NOISE, TONE, type Part, type Space, glsl } from './space';
import type { Theme } from './themes';

const FAR = 800;

export class Sky implements Part {
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private body: THREE.Mesh;
  private bodyMat: THREE.ShaderMaterial;
  private starsUp: THREE.Points;
  private starsDown: THREE.Points;
  private starMat: THREE.ShaderMaterial;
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
      uniforms: {
        ...air,
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uSil: { value: new THREE.Color() },
        uFlashCol: { value: new THREE.Color() },
        uFlash: { value: 0 },
        uNebula: { value: 0 },
        uAurora: { value: 0 },
        uClouds: { value: 0 },
        uSkyline: { value: 0 },
        uBelow: { value: 0 },
        uLow: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: glsl`
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: glsl`
        uniform vec3 uA, uB, uSil, uFlashCol;
        uniform float uFlash, uNebula, uAurora, uClouds, uSkyline, uBelow, uLow, uTime;
        varying vec3 vDir;
        ${NOISE}
        ${AIR}
        /** Height of ridge i at an angle: every nearer ridge is rougher and lower. */
        float ridge(float ang, float i) {
          return 0.055 - i * 0.012 + 0.1 * pow(fbm(vec2(ang * (2.6 + i * 1.7) + i * 17.0, 0.3)), 1.5) + 0.012 * fbm(vec2(ang * 24.0 + i * 5.0, 4.0)) - 0.03;
        }
        float blocks(float ang, float i) {
          float c1 = floor(ang * (46.0 + i * 13.0) + i * 0.4);
          float c2 = floor(ang * (17.0 + i * 5.0));
          return 0.018 + 0.06 * pow(hash21(vec2(c1, 1.0 + i)), 2.0) + 0.1 * pow(hash21(vec2(c2, 7.0 + i)), 5.0) - i * 0.006;
        }
        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;
          float ang = atan(d.x, -d.z);
          vec3 sky = uBelow > 0.5 ? skyAt(vec3(d.x, abs(y), d.z)) : skyAt(d);
          vec3 c = sky;
          float s = max(dot(d, aBody), 0.0);

          if (uClouds > 0.0 && y > 0.0) {
            // Thin high clouds on a flat ceiling: they stretch towards the horizon and catch the light on the sun's side.
            vec2 q = d.xz / (y + 0.16);
            q = vec2(q.x * 0.55, q.y * 1.5) + uTime * vec2(0.004, 0.01);
            float n = fbm(q + fbm(q * 1.7) * 0.9);
            float n2 = fbm(q * 3.1 + 4.0);
            float dens = smoothstep(0.42, 0.85, n * 0.75 + n2 * 0.32) * smoothstep(0.0, 0.1, y) * uClouds;
            vec3 lit = mix(aHor, vec3(1.0), 0.25) + aGlow * pow(s, 4.0) * 0.6;
            c = mix(c, mix(lit, aMid, smoothstep(0.5, 0.9, n) * 0.35), dens * 0.85);
          }

          if (uNebula > 0.0) {
            // Dust in two colors along a tilted band, with dark lanes cut into it.
            vec3 q = d * 2.1;
            float band = exp(-pow(dot(d, normalize(vec3(0.35, 0.85, 0.25))) * 1.9, 2.0));
            float n = fbm(q.xy * 1.3 + q.z * 0.9 + 3.1);
            float m = fbm(q.zy * 2.4 - q.x * 1.3 - 7.7);
            float dark = smoothstep(0.35, 0.75, fbm(q.xy * 3.6 + q.z * 2.0 + n * 2.0));
            c += (uA * pow(n, 2.2) * 1.5 + uB * pow(m, 2.6) * 1.7) * band * (1.0 - dark * 0.8) * uNebula;
            c += (uA + uB) * pow(n * m, 2.0) * 1.6 * band * uNebula;
          }

          if (uAurora > 0.0 && y > 0.0) {
            // Curtains: a few folded sheets, sharp at the lower edge and fading upwards into rays.
            vec3 au = vec3(0.0);
            for (int i = 0; i < 3; i++) {
              float fi = float(i);
              float x = ang * (1.5 + fi * 0.4) + fi * 2.7;
              float fold = fbm(vec2(x * 1.1 + uTime * 0.025, fi * 3.0 + uTime * 0.015));
              float edge = 0.1 + fi * 0.1 + fold * 0.3;
              float up = y - edge;
              float sheet = smoothstep(0.0, 0.025, up) * exp(-max(up, 0.0) * (7.0 - fi * 1.2));
              float rays = 0.45 + 0.55 * vnoise(vec2(x * 34.0 + fold * 26.0, uTime * 0.35 + fi));
              float where = smoothstep(0.3, 0.62, fbm(vec2(x * 0.8 - uTime * 0.012, 9.0 + fi)));
              au += mix(uA, uB, smoothstep(0.02, 0.32, up)) * sheet * rays * where * (0.95 - fi * 0.2);
            }
            c += au * uAurora * (0.75 + uLow * 0.5);
          }

          c += uFlashCol * uFlash * 0.05 * smoothstep(-0.05, 0.3, y);

          // Ridgelines or a skyline painted onto the dome, each one deeper in the air than the one before it.
          if (uSkyline > 0.5 && y > -0.02) {
            vec3 hor = skyAt(normalize(vec3(d.x, 0.02, d.z)));
            for (int i = 0; i < 3; i++) {
              float fi = float(i);
              float h = uSkyline < 1.5 ? ridge(ang, fi) : blocks(ang, fi);
              float k = 0.22 + fi * 0.2;
              float aa = uSkyline < 1.5 ? 0.0012 : 0.0006;
              vec3 r = mix(hor, uSil, k * smoothstep(-0.012, 0.06, y));
              if (uSkyline > 1.5 && i > 0) {
                vec2 w = vec2(ang * 260.0, y * 300.0);
                r += mix(uA, uB, step(0.7, hash21(floor(w) + 3.0))) * step(0.8, hash21(floor(w))) * step(0.3, fract(w.x)) * step(0.35, fract(w.y)) * 0.32 * k;
              }
              c = mix(c, r, 1.0 - smoothstep(h - aa, h + aa, y));
            }
          }
          // Below the horizon there is only air: the land melts into it.
          if (uBelow < 0.5 && y < 0.0) c = skyAt(normalize(vec3(d.x, 0.0, d.z)));
          // A grain finer than a color step, so wide gradients don't band.
          c += (hash21(gl_FragCoord.xy * 0.37) - 0.5) / 220.0;
          gl_FragColor = vec4(max(c, 0.0), 1.0);
          ${TONE}
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 32), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.bodyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uKind: { value: 0 },
        uTime: { value: 0 },
        uBass: { value: 0 },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
      },
      vertexShader: glsl`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: glsl`
        uniform float uKind, uTime, uBass;
        uniform vec3 uA, uB;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float aa = fwidth(r);
          vec3 c;
          float a;
          if (uKind < 0.5) {
            // A plain bright disc: the light around it is in the air already.
            float m = 1.0 - smoothstep(0.4 - aa, 0.4 + aa, r);
            float glow = exp(-max(r - 0.4, 0.0) * 7.0) * (0.42 + uBass * 0.16);
            c = mix(uB * 1.15, mix(uB, uA, 1.0 - r * r * 3.0) * 1.7, m);
            a = max(m, glow);
          } else if (uKind < 1.5) {
            // Ringed planet, lit from the left like everything else, with the shadow of the globe on the rings.
            float R = 0.52;
            float m = 1.0 - smoothstep(R - aa, R + aa, r);
            vec3 n = vec3(p * 2.0 / R, 0.0);
            n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
            vec3 sun = normalize(vec3(-0.75, 0.42, 0.4));
            float lam = smoothstep(-0.12, 0.9, dot(n, sun));
            float cs = cos(0.38), sn = sin(0.38);
            vec2 e = vec2(n.x * cs + n.y * sn, -n.x * sn + n.y * cs);
            float turb = fbm(vec2(e.x * 2.2 + uTime * 0.01, e.y * 9.0));
            float bands = 0.5 + 0.5 * sin(e.y * 13.0 + turb * 3.4);
            vec3 pc = mix(uB, uA, bands * 0.75 + turb * 0.35) * (0.015 + 1.05 * lam);
            pc += uA * pow(clamp(1.0 - n.z, 0.0, 1.0), 4.0) * 0.55 * lam;
            vec2 q = vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs) * 2.0;
            q.y *= 4.2;
            float rr = length(q);
            float ring = smoothstep(0.64, 0.66, rr) * (1.0 - smoothstep(0.96, 0.98, rr));
            ring *= 0.35 + 0.65 * vnoise(vec2(rr * 46.0, 1.0));
            ring *= 1.0 - 0.85 * smoothstep(0.012, 0.0, abs(rr - 0.84));
            float front = step(q.y, 0.0);
            float shade = 1.0 - 0.85 * (1.0 - front) * smoothstep(0.0, 0.25, q.x) * (1.0 - smoothstep(0.55, 0.75, q.x));
            float ra = ring * (front + (1.0 - front) * (1.0 - m)) * 0.85;
            float glow = exp(-max(r - R, 0.0) * 14.0) * 0.16 * (1.0 - m) * smoothstep(0.4, -0.5, p.x);
            c = mix(uA, pc, m);
            a = max(m, glow);
            c = mix(c, mix(uA, vec3(1.0), 0.3) * shade * 0.9, ra);
            a = max(a, ra);
          } else {
            // Moon with soft maria and a halo.
            float R = 0.4;
            float m = 1.0 - smoothstep(R - aa, R + aa, r);
            float cr = fbm(p * 11.0 + 2.0);
            vec3 mc = mix(uB, uA, smoothstep(0.3, 0.62, cr)) * 1.25;
            float glow = exp(-max(r - R, 0.0) * 6.5) * (0.22 + uBass * 0.1);
            c = mix(uB, mc, m);
            a = max(m, glow);
          }
          // The halo fades out before the edge of the quad.
          gl_FragColor = vec4(c, a * (1.0 - smoothstep(0.74, 1.0, r)));
          ${TONE}
        }`,
    });
    this.body = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.bodyMat);
    this.body.renderOrder = -9;
    this.body.frustumCulled = false;
    scene.add(this.body);

    // Stars of different sizes; the bright ones are few, and they twinkle a little.
    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 1 }, uTime: { value: 0 }, uPx: { value: 1 } },
      vertexShader: glsl`
        attribute float aMag;
        uniform float uTime, uPx;
        varying float vA;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (1.2 + aMag * aMag * aMag * 3.4) * uPx;
          vA = (0.35 + 0.65 * aMag) * (0.8 + 0.2 * sin(uTime * (1.0 + aMag * 2.0) + aMag * 90.0)) * smoothstep(0.0, 90.0, abs(position.y));
        }`,
      fragmentShader: glsl`
        uniform float uAlpha;
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), (1.0 - smoothstep(0.3, 1.0, r)) * vA * uAlpha);
          ${TONE}
        }`,
    });
    const stars = (lower: boolean) => {
      const n = 900;
      const pos = new Float32Array(n * 3);
      const mag = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const y = (0.02 + Math.random() * 0.98) * (lower ? -1 : 1);
        const rr = Math.sqrt(1 - y * y);
        pos.set([Math.cos(a) * rr * 850, y * 850, Math.sin(a) * rr * 850], i * 3);
        mag[i] = Math.random();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
      const pts = new THREE.Points(g, this.starMat);
      // Behind the planet: it is drawn over them.
      pts.renderOrder = -9.5;
      pts.frustumCulled = false;
      scene.add(pts);
      return pts;
    };
    this.starsUp = stars(false);
    this.starsDown = stars(true);
  }

  setTheme(t: Theme) {
    const u = this.domeMat.uniforms;
    u.uA.value.set(t.sky.a);
    u.uB.value.set(t.sky.b);
    u.uSil.value.set(t.sky.silhouette);
    u.uNebula.value = t.sky.nebula;
    u.uAurora.value = t.sky.aurora;
    u.uClouds.value = t.sky.clouds;
    u.uSkyline.value = t.sky.skyline === 'mountains' ? 1 : t.sky.skyline === 'city' ? 2 : 0;
    u.uBelow.value = t.sky.below ? 1 : 0;
    const b = this.bodyMat.uniforms;
    b.uKind.value = t.body.kind === 'sun' ? 0 : t.body.kind === 'planet' ? 1 : 2;
    b.uA.value.set(t.body.a);
    b.uB.value.set(t.body.b);
    this.starsUp.visible = t.sky.stars > 0;
    this.starsDown.visible = t.sky.below;
  }

  update(dt: number) {
    const { sp } = this;
    const st = sp.state;
    const t = sp.theme;
    const cam = this.camera.position;
    this.dome.position.copy(cam);
    this.starsUp.position.copy(cam);
    this.starsDown.position.copy(cam);
    const su = this.starMat.uniforms;
    su.uAlpha.value = clamp((0.55 + st.lvl.high * 0.45) * t.sky.stars, 0, 1);
    su.uTime.value = sp.time;
    su.uPx.value = sp.pixelRatio;

    this.flash = Math.max(0, this.flash - dt * 2.5);
    const u = this.domeMat.uniforms;
    u.uFlash.value = this.flash * sp.lights;
    u.uFlashCol.value.copy(this.flashColor);
    u.uLow.value = st.lvl.low * sp.lights;
    u.uTime.value = sp.time;

    // Far bodies sit straight ahead in world space (-z), so bends swing them sideways.
    const R = t.body.size * (1 + st.lvl.low * 0.03);
    this.body.position.set(cam.x + t.body.side, cam.y + t.body.height, cam.z - FAR);
    // The disc takes up part of the quad; the rest is its halo.
    this.body.scale.setScalar((R * 2) / (t.body.kind === 'planet' ? 1 : 0.4));
    this.body.lookAt(cam);
    this.bodyMat.uniforms.uTime.value = sp.time;
    this.bodyMat.uniforms.uBass.value = st.lvl.low * sp.lights;
  }
}
