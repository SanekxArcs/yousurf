/**
 * Around the road: the land under it (a low-poly landscape with a valley along the road, a sea of clouds,
 * a wet city floor or still water), the gates you fly through, light beams, and solid scenery near and far.
 */
import * as THREE from 'three';
import type { Note } from '../game/state';
import { HALF_W, clamp, damp, lerp } from '../game/config';
import { AIR, air, hazy } from './air';
import { asteroidGeometry, gateGeometry, iceGeometry, rockGeometry, towerGeometry } from './gates';
import { NOISE, TONE, fresh, type Part, type Space, glsl } from './space';
import type { Theme } from './themes';

const FRAMES = 5;
const FRAME_GAP = 15;
const SLOTS = 14; // scenery slots per side
const CELL = 7; // terrain facet size
const GRID = 128; // terrain cells per side
const DEPTH = 16; // how far below the road the scenery is rooted
/** The far field: one thing per cell of a wide grid that stands still in the world. */
const FCELL = 27;
const FRAD = 9;
const FSIDE = FRAD * 2 + 1;
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const ease = (k: number) => k * k * (3 - 2 * k);

type Props = { near: THREE.InstancedMesh; far: THREE.InstancedMesh | null };

export class Scenery implements Part {
  // Light show state, driven by beats.
  private kick = 0;
  private kickS = 0;
  private laserFlash = [0, 0, 0, 0, 0, 0, 0, 0];
  readonly lightColor = new THREE.Color('#ffffff');

  private terrain: THREE.Mesh;
  private terrainMat: THREE.ShaderMaterial;
  private floor: THREE.Mesh;
  private floorMat: THREE.ShaderMaterial;
  private baseY: number | null = null;
  private heading = 0;

  private frames: { group: THREE.Group; body: THREE.Mesh; glow: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private frameMat = hazy(new THREE.MeshStandardMaterial({ metalness: 0.1, roughness: 0.75, flatShading: true }));
  private frameGeos: Partial<Record<Theme['frame'], ReturnType<typeof gateGeometry>>> = {};
  private framePaint = new THREE.Color('#ffffff');

  private lasers: THREE.Mesh[] = [];
  private laserMats: THREE.MeshBasicMaterial[] = [];

  private props: Record<Theme['props'], Props>;
  private towerMat: THREE.ShaderMaterial;

  private s = fresh();
  private s2 = fresh();
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private rock = new THREE.Color();

  constructor(
    private sp: Space,
    private scene: THREE.Scene,
    private camera: THREE.Camera
  ) {
    // ---- terrain: faceted mountains or mesas, or clouds, with a valley that follows the road ----
    this.terrainMat = new THREE.ShaderMaterial({
      uniforms: {
        ...air,
        uSnap: { value: new THREE.Vector2() },
        uShip: { value: new THREE.Vector2() },
        uDir: { value: new THREE.Vector2(0, -1) },
        uAmp: { value: 30 },
        uScale: { value: 80 },
        uTerrace: { value: 0 },
        uSoft: { value: 0 },
        uSnow: { value: 0 },
        uTime: { value: 0 },
        uLow: { value: new THREE.Color() },
        uHigh: { value: new THREE.Color() },
        uSun: { value: sp.sunDir },
        uSunCol: { value: new THREE.Color() },
        uSkyCol: { value: new THREE.Color() },
        uGroundCol: { value: new THREE.Color() },
        uPulse: { value: 0 },
      },
      vertexShader: glsl`
        uniform vec2 uSnap, uShip, uDir;
        uniform float uAmp, uScale, uTerrace, uSoft, uTime;
        varying vec3 vRel;
        varying vec3 vNor;
        varying float vH;
        varying float vY;
        ${NOISE}
        float height(vec2 w) {
          if (uSoft > 0.5) {
            // Clouds: round puffs on long swells, rolling slowly.
            w += vec2(uTime * 0.6, uTime * 0.25);
            float big = vnoise(w / (uScale * 1.6));
            float a = 1.0 - abs(2.0 * vnoise(w / 34.0 + 3.0) - 1.0);
            float b = 1.0 - abs(2.0 * vnoise(w / 17.0 - 5.0) - 1.0);
            return big * big * 0.75 + (1.0 - (1.0 - a) * (1.0 - a)) * 0.24 + b * 0.1;
          }
          float n = fbm(w / uScale);
          float ridge = 1.0 - abs(2.0 * vnoise(w / (uScale * 2.3) + 7.0) - 1.0);
          float h = smoothstep(0.22, 0.9, n * 0.7 + ridge * ridge * 0.42);
          // Mesas: flat tops and steps, with short slopes between them.
          if (uTerrace > 0.5) { float s = h * uTerrace; h = (floor(s) + smoothstep(0.3, 0.7, fract(s))) / uTerrace; }
          return h;
        }
        float shaped(vec2 p) {
          // The road gets a valley: the land rises with the sideways distance from its line.
          vec2 r = p - uShip;
          float side = abs(r.x * uDir.y - r.y * uDir.x);
          vec2 a = p + uSnap;
          if (uSoft > 0.5) return height(a) * mix(0.38, 1.0, smoothstep(12.0, 90.0, side));
          return height(a) * smoothstep(20.0, 66.0, side) + vnoise(a / 11.0) * 0.035;
        }
        void main() {
          float h = shaped(position.xz);
          vH = h;
          vY = h * uAmp;
          vec4 wp = modelMatrix * vec4(position.x, h * uAmp, position.z, 1.0);
          vNor = vec3(0.0, 1.0, 0.0);
          if (uSoft > 0.5) {
            float hx = shaped(position.xz + vec2(5.0, 0.0));
            float hz = shaped(position.xz + vec2(0.0, 5.0));
            vNor = normalize(vec3((h - hx) * uAmp, 5.0, (h - hz) * uAmp));
          }
          vRel = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: glsl`
        uniform vec3 uLow, uHigh, uSun, uSunCol, uSkyCol, uGroundCol;
        uniform float uPulse, uSoft, uSnow, uTerrace;
        varying vec3 vRel;
        varying vec3 vNor;
        varying float vH;
        varying float vY;
        ${AIR}
        void main() {
          // One normal per facet: that is the whole low-poly look.
          vec3 n = normalize(cross(dFdx(vRel), dFdy(vRel)));
          if (n.y < 0.0) n = -n;
          vec3 c;
          if (uSoft > 0.5) {
            // Clouds let light through: wrapped light, bright rims, cool hollows. A trace of the facets stays.
            vec3 m = normalize(mix(normalize(vNor), n, 0.3));
            float lam = clamp(dot(m, uSun) * 0.6 + 0.4, 0.0, 1.0);
            vec3 alb = mix(uLow, uHigh, smoothstep(0.06, 0.5, vH));
            c = alb * (mix(uGroundCol, uSkyCol, m.y) * 0.62 + uSunCol * lam * lam * 0.52);
            c += aGlow * pow(max(dot(normalize(vRel), aBody), 0.0), 6.0) * 0.18;
          } else {
            vec3 alb = mix(uLow, uHigh, smoothstep(0.06, 0.78, vH));
            // Strata on the cliffs of mesas; bare rock where snow can't hold.
            if (uTerrace > 0.5) alb *= 0.86 + 0.14 * step(0.45, fract(vY * 0.42)) + 0.1 * step(0.8, fract(vY * 0.17));
            float flatness = smoothstep(0.45, 0.88, n.y);
            alb = mix(alb, mix(alb * mix(0.62, 1.0, flatness), mix(uLow * 0.8, alb, smoothstep(0.62, 0.8, n.y)), uSnow), 1.0);
            c = alb * (mix(uGroundCol, uSkyCol, n.y * 0.5 + 0.5) + uSunCol * max(dot(n, uSun), 0.0));
          }
          c *= 1.0 + uPulse * 0.1;
          gl_FragColor = vec4(hazed(c, vRel), 1.0);
          ${TONE}
        }`,
    });
    this.terrain = new THREE.Mesh(new THREE.PlaneGeometry(CELL * GRID, CELL * GRID, GRID, GRID).rotateX(-Math.PI / 2), this.terrainMat);
    this.terrain.renderOrder = -5;
    this.terrain.frustumCulled = false;
    scene.add(this.terrain);

    // ---- flat ground: wet streets, or water; both mirror the sky ----
    this.floorMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        ...air,
        uOff: { value: new THREE.Vector2() },
        uCol: { value: new THREE.Color() },
        uLit: { value: new THREE.Color() },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uAurora: { value: 0 },
        uPulse: { value: 0 },
        uKind: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: glsl`
        varying vec2 vXZ;
        varying vec3 vRel;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vXZ = wp.xz;
          vRel = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: glsl`
        uniform vec2 uOff;
        uniform vec3 uCol, uLit, uA, uB;
        uniform float uPulse, uKind, uTime, uAurora;
        varying vec2 vXZ;
        varying vec3 vRel;
        ${NOISE}
        ${AIR}
        void main() {
          vec2 w = vXZ + uOff;
          float dist = length(vRel);
          vec3 v = vRel / dist;
          // Ripples: strong near the camera, calm far away where they would only flicker.
          float calm = exp(-dist * 0.012);
          vec2 q = w * vec2(1.1, 0.55);
          float t = uTime * 0.35;
          vec2 g = vec2(vnoise(q + t) - vnoise(q * 1.7 - t), vnoise(q * 1.3 + 9.0 - t) - vnoise(q * 2.1 + t)) * (uKind < 0.5 ? 0.05 : 0.11) * (0.25 + calm);
          vec3 n = normalize(vec3(g.x, 1.0, g.y));
          vec3 r = reflect(v, n);
          r.y = abs(r.y);
          float fres = 0.05 + 0.85 * pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 3.5);
          vec3 sky = skyAt(r);
          float ang = atan(r.x, -r.z);
          if (uAurora > 0.0) {
            // The curtains, smeared down the water.
            float fold = vnoise(vec2(ang * 3.3 + uTime * 0.03, 2.0));
            float band = smoothstep(0.35, 0.75, vnoise(vec2(ang * 2.2, 5.0))) * smoothstep(0.02, 0.2, r.y) * exp(-r.y * 2.2);
            sky += mix(uA, uB, smoothstep(0.15, 0.6, r.y)) * band * (0.35 + fold) * 0.75 * uAurora;
          }
          vec3 c;
          if (uKind < 0.5) {
            // Streets: dark wet blocks, warm lines of lamps, and traffic running along them.
            vec2 gd = w / 27.0;
            vec2 fw = fwidth(gd);
            vec2 dg = abs(fract(gd) - 0.5);
            vec2 st = 1.0 - smoothstep(vec2(0.075), vec2(0.075) + fw * 1.5, dg);
            float street = max(st.x, st.y);
            float puddle = smoothstep(0.35, 0.65, fbm(w * 0.09));
            c = mix(uCol * (0.7 + 0.5 * hash21(floor(gd + 0.5))), sky, fres * (0.35 + puddle * 0.65));
            c += uLit * street * 0.045;
            float far = 1.0 - smoothstep(0.05, 0.25, max(fw.x, fw.y));
            vec2 cell = floor(gd);
            // Cars: white coming, red going.
            float lx = (fract(gd.x) - 0.5) * 27.0;
            float ly = (fract(gd.y) - 0.5) * 27.0;
            float az = fract(w.y / 13.0 + sign(lx) * uTime * 0.55 + hash21(vec2(cell.x, 1.0)));
            float ax = fract(w.x / 13.0 + sign(ly) * uTime * 0.45 + hash21(vec2(cell.y, 2.0)));
            float cz = smoothstep(0.35, 0.0, abs(abs(lx) - 0.9)) * smoothstep(0.86, 0.97, az);
            float cx = smoothstep(0.35, 0.0, abs(abs(ly) - 0.9)) * smoothstep(0.86, 0.97, ax);
            c += (mix(vec3(1.0, 0.12, 0.06), vec3(1.0, 0.86, 0.62), step(0.0, lx)) * cz + mix(vec3(1.0, 0.12, 0.06), vec3(1.0, 0.86, 0.62), step(0.0, ly)) * cx) * (1.1 + uPulse) * far;
            // Lamps at the crossings, with a pool of light around each.
            vec2 lp = (fract(gd * 3.0) - 0.5) * 9.0;
            float edge = max(step(abs(abs(lx) - 2.2), 1.2), step(abs(abs(ly) - 2.2), 1.2));
            c += uLit * exp(-dot(lp, lp) * 0.32) * edge * 0.3 * (0.8 + uPulse * 0.5);
          } else {
            c = mix(uCol, sky, fres);
            c += uCol * (0.5 + uPulse * 0.3) * smoothstep(0.55, 0.9, fbm(w * 0.3 + t)) * calm * 0.35;
          }
          // The light in the sky glitters on the surface.
          float s = max(dot(r, aBody), 0.0);
          c += aGlow * pow(s, 320.0) * 1.1;
          gl_FragColor = vec4(hazed(c, vRel), 1.0);
          ${TONE}
        }`,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), this.floorMat);
    this.floor.renderOrder = -4;
    this.floor.frustumCulled = false;
    scene.add(this.floor);

    // ---- gates ----
    const g0 = this.gate('stone');
    for (let i = 0; i < FRAMES; i++) {
      const mat = hazy(new THREE.MeshBasicMaterial());
      const body = new THREE.Mesh(g0.body, this.frameMat);
      const glow = new THREE.Mesh(g0.glow, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      const group = new THREE.Group();
      group.add(body, glow);
      this.frames.push({ group, body, glow, mat });
      scene.add(group);
    }

    // ---- light beams ----
    const beamGeo = new THREE.CylinderGeometry(0.5, 0.06, 260, 10, 1, true).translate(0, 130, 0);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      m.onBeforeCompile = (sh) => {
        // Beams fade towards their far end instead of stopping.
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y / 260.0;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vUp;')
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= pow(1.0 - vUp, 2.5);');
      };
      const beam = new THREE.Mesh(beamGeo, m);
      beam.renderOrder = -3;
      beam.frustumCulled = false;
      this.lasers.push(beam);
      this.laserMats.push(m);
      scene.add(beam);
    }

    // ---- scenery along the road, and the same things far out ----
    const rockMat = hazy(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, flatShading: true, vertexColors: true, envMapIntensity: 0.5 }));
    const iceMat = hazy(new THREE.MeshPhysicalMaterial({ roughness: 0.16, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.1, flatShading: true, vertexColors: true, envMapIntensity: 1.3, emissive: 0x0a2c44 }));
    const spire = rockGeometry();
    const stack = rockGeometry([0.95, 1.35, 0.72]);
    const lump = asteroidGeometry();
    this.towerMat = this.makeTowerMat();
    this.props = {
      spires: this.pair(spire, rockMat, false),
      stacks: this.pair(stack, rockMat, true),
      shards: this.pair(iceGeometry(), iceMat, false),
      asteroids: this.pair(lump, rockMat, true),
      towers: this.pair(towerGeometry(), this.towerMat, true),
    };
  }

  /** Builds the gates of a world that is still ahead. */
  prepare(t: Theme) {
    this.gate(t.frame);
  }

  private gate(kind: Theme['frame']) {
    return (this.frameGeos[kind] ??= gateGeometry(kind));
  }

  private pair(geo: THREE.BufferGeometry, mat: THREE.Material, far: boolean): Props {
    const inst = (n: number, shadow: boolean) => {
      const g = geo.clone();
      if (mat === this.towerMat) {
        g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
        g.setAttribute('aLevel', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      }
      const m = new THREE.InstancedMesh(g, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.visible = false;
      m.castShadow = shadow;
      for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(1, 1, 1));
      this.scene.add(m);
      return m;
    };
    return { near: inst(SLOTS * 2, mat !== this.towerMat), far: far ? inst(FSIDE * FSIDE, false) : null };
  }

  private makeTowerMat() {
    return new THREE.ShaderMaterial({
      uniforms: {
        ...air,
        uBody: { value: new THREE.Color() },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uSun: { value: this.sp.sunDir },
        uSunCol: { value: new THREE.Color() },
        uTime: { value: 0 },
      },
      vertexShader: glsl`
        attribute float aSeed;
        attribute float aLevel;
        varying vec3 vLocal;
        varying vec3 vSize;
        varying vec3 vN;
        varying vec3 vNW;
        varying vec3 vRel;
        varying float vSeed;
        varying float vLevel;
        void main() {
          vLocal = position;
          vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vN = normal;
          vNW = normalize(mat3(instanceMatrix) * (normal / (vSize * vSize)));
          vSeed = aSeed;
          vLevel = aLevel;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vRel = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: glsl`
        uniform vec3 uBody, uA, uB, uSun, uSunCol;
        uniform float uTime;
        varying vec3 vLocal;
        varying vec3 vSize;
        varying vec3 vN;
        varying vec3 vNW;
        varying vec3 vRel;
        varying float vSeed;
        varying float vLevel;
        ${NOISE}
        ${AIR}
        void main() {
          // The seed is a whole number: rounding removes the tiny interpolation noise that would speckle the hash.
          float seed = floor(vSeed + 0.5);
          float style = hash21(vec2(seed, 5.0));
          float side = abs(vN.x) > 0.5 ? vLocal.z * vSize.z : vLocal.x * vSize.x;
          float hgt = vLocal.y * vSize.y;
          // Offices have wide windows in bands, homes have narrow ones.
          vec2 cell = vec2(side * (style > 0.5 ? 1.3 : 2.6), hgt * 1.7);
          vec2 f = fract(cell);
          vec2 fw = fwidth(cell);
          vec2 lo = smoothstep(vec2(0.14, 0.3) - fw, vec2(0.14, 0.3) + fw, f);
          vec2 hi = 1.0 - smoothstep(vec2(0.86, 0.78) - fw, vec2(0.86, 0.78) + fw, f);
          float win = lo.x * hi.x * lo.y * hi.y;
          vec2 id = floor(cell);
          float rnd = hash21(id + seed);
          float floorOn = step(0.32, hash21(vec2(id.y, seed + 2.0)));
          // The music lights the tower from the ground up; a few windows stay on whatever it does.
          float reach = smoothstep(vLevel + 0.1, vLevel - 0.12, vLocal.y);
          float lit = step(0.42, rnd) * floorOn * reach + step(0.93, rnd);
          float glow = min(lit, 1.0) * (0.35 + 0.65 * hash21(id * 1.7 + seed));
          // Far away single windows blend into an even glow instead of flickering.
          float blur = smoothstep(0.3, 0.9, max(fw.x, fw.y));
          win = mix(win * glow, 0.16 * reach + 0.02, blur);
          vec3 wc = mix(uA, uB, step(0.78, hash21(id.yx + seed * 1.3)) * 0.85);

          vec3 r = reflect(normalize(vRel), vNW);
          float walls = 1.0 - step(0.5, abs(vN.y));
          float fres = pow(1.0 - clamp(dot(-normalize(vRel), vNW), 0.0, 1.0), 3.0);
          vec3 c = uBody * (0.55 + 0.45 * max(vNW.y, 0.0)) + uBody * uSunCol * max(dot(vNW, uSun), 0.0);
          c += skyAt(vec3(r.x, abs(r.y), r.z)) * (0.07 + 0.3 * fres) * walls * (0.4 + 0.6 * lo.y * hi.y);
          c += wc * win * walls * 1.25;
          // A red lamp on the mast.
          c = mix(c, vec3(1.0, 0.1, 0.05) * (0.4 + 1.6 * step(0.5, fract(uTime * 0.45 + style))), step(1.07, vLocal.y));
          gl_FragColor = vec4(hazed(c, vRel), 1.0);
          ${TONE}
        }`,
    });
  }

  setTheme(t: Theme) {
    const g = t.ground;
    const tu = this.terrainMat.uniforms;
    this.terrain.visible = g.kind === 'terrain' || g.kind === 'clouds';
    tu.uAmp.value = g.amp;
    tu.uScale.value = g.scale;
    tu.uTerrace.value = g.terrace;
    tu.uSoft.value = g.kind === 'clouds' ? 1 : 0;
    tu.uSnow.value = t.props === 'shards' ? 1 : 0;
    tu.uLow.value.set(g.low);
    tu.uHigh.value.set(g.high);
    tu.uSunCol.value.set(t.light.sun).multiplyScalar(t.light.intensity * 0.36);
    tu.uSkyCol.value.set(t.light.sky).multiplyScalar(0.55 * t.light.fill);
    tu.uGroundCol.value.set(t.light.ground).multiplyScalar(0.45 * t.light.fill);

    const fu = this.floorMat.uniforms;
    this.floor.visible = g.kind === 'plaza' || !!g.water;
    fu.uKind.value = g.kind === 'plaza' ? 0 : 1;
    fu.uCol.value.set(g.water ? g.water.color : g.low);
    fu.uLit.value.set(g.high);
    fu.uA.value.set(t.sky.a);
    fu.uB.value.set(t.sky.b);
    fu.uAurora.value = t.sky.aurora;

    const gate = this.gate(t.frame);
    for (const f of this.frames) {
      f.body.geometry = gate.body;
      f.glow.geometry = gate.glow;
    }
    this.frameMat.color.set(t.rock);
    const metal = t.frame === 'ring' || t.frame === 'gantry';
    this.frameMat.metalness = metal ? 0.55 : 0.05;
    this.frameMat.roughness = metal ? 0.42 : t.frame === 'ice' ? 0.18 : 0.85;
    if (t.frame === 'halo') this.frameMat.color.set('#f4f0f4');
    if (t.frame === 'ring') this.frameMat.color.set('#4a4c68');
    this.lightColor.set(t.lanes[0]);
    this.rock.set(t.rock);
    for (const [k, p] of Object.entries(this.props)) {
      p.near.visible = k === t.props;
      if (p.far) p.far.visible = k === t.props;
    }
    const wu = this.towerMat.uniforms;
    wu.uBody.value.set(t.rock);
    wu.uA.value.set(t.sky.a);
    wu.uB.value.set(t.sky.b);
    wu.uSunCol.value.set(t.light.sun).multiplyScalar(t.light.intensity * 0.36);
    this.baseY = null;
  }

  /** A note reached the ship: flash the lights that belong to its band. */
  onBeat(n: Note) {
    const k = this.sp.lights;
    if (!k) return;
    if (n.band === 0) {
      this.kick = Math.max(this.kick, k);
      this.lightColor.set(this.sp.theme.lanes[n.c]);
    }
    // Bass fires the outer beams, highs the inner ones.
    const group = n.band === 0 ? [0, 4] : n.band === 1 ? [1, 5, 2, 6] : [3, 7];
    for (const i of group) this.laserFlash[i] = Math.max(this.laserFlash[i], (0.4 + Math.min(1, n.strength / 6) * 0.6) * k);
  }

  update(dt: number, idle: boolean) {
    const { sp } = this;
    const st = sp.state;
    const t = sp.theme;
    const cam = this.camera.position;
    const lk = sp.lights;
    const g = t.ground;

    // The land sits well below the road and follows its height slowly, so hills still feel like hills.
    const ahead = sp.ground(sp.atT(st.now + 2.5, this.s));
    const targetY = Math.min(sp.O.y - sp.atT(st.now, this.s2).lf, ahead.h) - 12;
    this.baseY = this.baseY === null ? targetY : lerp(this.baseY, targetY, damp(0.7, dt));
    const baseRel = this.baseY - sp.O.y;
    // The valley turns with the road, slowly: mountains must not jump when the road bends.
    this.heading = lerp(this.heading, ahead.hd, damp(0.6, dt));

    if (this.terrain.visible) {
      // The mesh follows the ship in whole cells, so the facets never swim.
      const sx = Math.round(sp.O.x / CELL) * CELL;
      const sz = Math.round(sp.O.z / CELL) * CELL;
      this.terrain.position.set(sx - sp.O.x, baseRel, sz - sp.O.z);
      const tu = this.terrainMat.uniforms;
      const WRAP = CELL * 4096;
      tu.uSnap.value.set(sx % WRAP, sz % WRAP);
      tu.uShip.value.set(sp.O.x - sx, sp.O.z - sz);
      const inv = 1 / Math.sqrt(1 + this.heading * this.heading);
      tu.uDir.value.set(this.heading * inv, -inv);
      tu.uPulse.value = st.lvl.low * lk;
      tu.uTime.value = sp.time;
    }
    if (this.floor.visible) {
      const y = g.kind === 'plaza' ? baseRel - 2 : baseRel + (g.water ? g.water.level * g.amp : 0);
      this.floor.position.set(cam.x, y, cam.z);
      const fu = this.floorMat.uniforms;
      const period = g.kind === 'plaza' ? FCELL * 64 : 4096;
      fu.uOff.value.set(sp.O.x % period, sp.O.z % period);
      fu.uPulse.value = st.lvl.low * 0.6 * lk;
      fu.uTime.value = sp.time;
    }
    this.towerMat.uniforms.uTime.value = sp.time;

    // Gates stand still in the world every FRAME_GAP; you fly through them. The beat runs through their lights.
    this.kick = Math.max(0, this.kick - dt * 3);
    this.kickS = lerp(this.kickS, this.kick, damp(16, dt));
    this.framePaint.lerp(this.lightColor, damp(3, dt));
    const show = st.opts.rings;
    const first = Math.floor(sp.dNow / FRAME_GAP);
    for (let i = 0; i < FRAMES; i++) {
      const f = this.frames[i];
      const d = (first + i) * FRAME_GAP;
      // New gates rise out of the ground at the far end instead of popping up.
      const appear = clamp((sp.dNow + sp.far * 1.05 - d) / 7, 0, 1);
      sp.atD(d, this.s);
      // No gates over a glide, and the tunnel has its own rings.
      f.group.visible = show && appear > 0 && this.s.gp < 0.5 && this.s.tn < 0.3;
      if (!f.group.visible) continue;
      const hoop = t.frame === 'ring' || t.frame === 'halo';
      sp.place(this.s, 0, hoop ? 0 : (ease(appear) - 1) * 22, f.group.position);
      sp.orient(this.s, f.group.quaternion);
      if (hoop) f.group.rotateZ(sp.time * 0.06 * ((first + i) % 2 ? 1 : -1) + (first + i));
      f.group.scale.setScalar(hoop ? 0.2 + 0.8 * ease(appear) : 1);
      f.mat.color.copy(this.framePaint).multiplyScalar(0.55 + (this.kickS * 1.9 + st.lvl.low * 0.3 + sp.flow * 0.35) * lk);
    }

    // Beams: long soft lights on both sides that sweep slowly and flash with the bands. More of them the longer the combo.
    for (let i = 0; i < 8; i++) {
      const beam = this.lasers[i];
      const side = i < 4 ? -1 : 1;
      const k = i % 4;
      this.laserFlash[i] = Math.max(0, this.laserFlash[i] - dt * 2.2);
      const m = this.laserMats[i];
      m.opacity = clamp(((idle ? 0.05 : 0.0) + this.laserFlash[i] * (0.12 + sp.flow * 0.3) + st.drop * 0.06) * lk, 0, 1);
      beam.visible = m.opacity > 0.004;
      if (!beam.visible) continue;
      beam.position.set(cam.x + side * (20 + k * 9), cam.y - 10, cam.z - 90 - k * 35);
      const sweep = Math.sin(sp.time * (0.4 + k * 0.13) + k + (side > 0 ? 1.5 : 0)) * 0.35;
      beam.rotation.set(-0.25, 0, side * (0.35 + k * 0.12) + sweep);
      if (i % 2) m.color.copy(this.lightColor);
      else m.color.set(t.lanes[(k + 1) % 3]);
    }

    this.updateProps(sp.far);
    this.updateFar(baseRel);
  }

  private updateProps(range: number) {
    const { sp } = this;
    const st = sp.state;
    const kind = sp.theme.props;
    const d = this.dummy;
    const gap = kind === 'towers' ? 6 : kind === 'asteroids' ? 4 : 5.5;
    const first = Math.floor((sp.dNow - 6) / gap) + 1;
    const mesh = this.props[kind].near;
    const seedAttr = mesh.geometry.attributes.aSeed as THREE.InstancedBufferAttribute | undefined;
    const levelAttr = mesh.geometry.attributes.aLevel as THREE.InstancedBufferAttribute | undefined;
    for (let i = 0; i < SLOTS; i++) {
      const k = first + i;
      const dist = k * gap;
      // Everything rises (or grows) into place as the road reaches it.
      const rise = ease(clamp((sp.dNow + range * 1.15 - dist) / 9, 0, 1));
      sp.ground(sp.atD(dist, this.s));
      const yaw = -Math.atan(this.s.hd);
      for (let side = 0; side < 2; side++) {
        const idx = i * 2 + side;
        const h1 = hash(k * 2 + side);
        const h2 = hash(k * 2 + side + 0.5);
        const h3 = hash(k * 2 + side + 0.25);
        const sign = side ? 1 : -1;
        const bar = st.bars[Math.floor(h2 * 31.99)];
        if (kind === 'spires' || kind === 'stacks') {
          const w = 1.3 + h1 * 2.6;
          // Most are low stumps under the road; a few stand tall, further out.
          const top = -7 + h3 * h3 * h3 * 19;
          sp.place(this.s, sign * (HALF_W + 7.5 + w + h2 * 14 + Math.max(0, top) * 1.1), -DEPTH, d.position);
          d.rotation.set(0, h1 * 6, 0);
          d.scale.set(w, Math.max(0.001, (DEPTH + top) * rise), w);
          this.tmpColor.copy(this.rock).multiplyScalar(0.85 + h2 * 0.35);
        } else if (kind === 'shards') {
          const w = 0.7 + h1 * 1.1;
          const top = -4 + h3 * h3 * 13;
          sp.place(this.s, sign * (HALF_W + 6 + h2 * 15 + Math.max(0, top) * 0.5), -DEPTH, d.position);
          // Always leaning away from the road.
          d.rotation.set((h1 - 0.5) * 0.2, h2 * 6, -sign * (0.02 + h3 * 0.14));
          d.scale.set(w, Math.max(0.001, (DEPTH + top) * rise * (1 + bar * 0.04)), w);
          this.tmpColor.copy(this.rock).multiplyScalar(0.8 + h2 * 0.4);
        } else if (kind === 'asteroids') {
          const size = 0.25 + h1 * h1 * 1.7;
          sp.place(this.s, sign * (HALF_W + 4.2 + size + h2 * 15), -6 + h3 * 14 + Math.sin(sp.time * 0.4 + k) * 0.3, d.position);
          d.rotation.set(sp.time * (0.05 + h1 * 0.2) + k, sp.time * (0.08 + h2 * 0.16) + h1 * 6, h3 * 6);
          const s = Math.max(0.001, size * rise);
          d.scale.set(s * (0.8 + h2 * 0.6), s * (0.7 + h3 * 0.4), s);
          this.tmpColor.copy(this.rock).multiplyScalar(0.7 + h3 * 0.6);
        } else {
          const w = 3 + h1 * 3;
          const height = 3 + h1 * h3 * 22;
          sp.place(this.s, sign * (11 + h2 * 9 + w / 2), -14, d.position);
          d.rotation.set(0, yaw, 0);
          d.scale.set(w, Math.max(0.001, (height + 14) * rise), w * (0.8 + h3 * 0.5));
          seedAttr!.setX(idx, Math.floor(h1 * 900) * 2 + side);
          levelAttr!.setX(idx, 0.3 + bar * 0.8);
        }
        d.updateMatrix();
        mesh.setMatrixAt(idx, d.matrix);
        if (kind !== 'towers') mesh.setColorAt(idx, this.tmpColor);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (seedAttr) seedAttr.needsUpdate = levelAttr!.needsUpdate = true;
    else if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** The far field stands still in the world: towers, rocks or asteroids out to where the air takes them. */
  private updateFar(baseRel: number) {
    const { sp } = this;
    const kind = sp.theme.props;
    const mesh = this.props[kind].far;
    if (!mesh) return;
    const st = sp.state;
    const d = this.dummy;
    const seedAttr = mesh.geometry.attributes.aSeed as THREE.InstancedBufferAttribute | undefined;
    const levelAttr = mesh.geometry.attributes.aLevel as THREE.InstancedBufferAttribute | undefined;
    const cx = Math.round(sp.O.x / FCELL);
    const cz = Math.round(sp.O.z / FCELL);
    const inv = 1 / Math.sqrt(1 + this.heading * this.heading);
    const dx = this.heading * inv;
    const dz = -inv;
    let idx = 0;
    for (let i = -FRAD; i <= FRAD; i++) {
      for (let j = -FRAD; j <= FRAD; j++, idx++) {
        const gx = cx + i;
        const gz = cz + j;
        const seed = gx * 57.3 + gz * 131.9;
        const h1 = hash(seed);
        const h2 = hash(seed + 0.31);
        const h3 = hash(seed + 0.67);
        // Towers keep to their blocks, rocks are scattered.
        const loose = kind === 'towers' ? 0.12 : 0.8;
        const x = (gx + (h2 - 0.5) * loose) * FCELL - sp.O.x;
        const z = (gz + (h3 - 0.5) * loose) * FCELL - sp.O.z;
        const side = Math.abs(x * dz - z * dx);
        const r = Math.hypot(x, z) / (FRAD * FCELL);
        // Nothing stands in the road's way, and the edge of the field grows in out of the haze.
        const k = ease(clamp((side - 22) / 20, 0, 1)) * ease(clamp((1 - r) * 6, 0, 1));
        if (k <= 0.001) d.scale.setScalar(0);
        else if (kind === 'towers') {
          const w = 9 + h1 * 7;
          const tall = 14 + h2 * 22 + h3 * h3 * h3 * h3 * 60;
          d.position.set(x, baseRel - 2, z);
          d.rotation.set(0, 0, 0);
          d.scale.set(w, tall * k, 9 + h3 * 7);
          seedAttr!.setX(idx, Math.floor(h1 * 1900));
          levelAttr!.setX(idx, 0.35 + st.bars[Math.floor(h2 * 31.99)] * 0.75);
        } else if (kind === 'asteroids') {
          const s = (1 + h1 * h1 * h1 * 9) * k;
          d.position.set(x, baseRel - 26 + h2 * 90, z);
          d.rotation.set(sp.time * 0.03 + h1 * 6, h2 * 6, h3 * 6);
          d.scale.set(s, s * 0.8, s * 1.15);
          this.tmpColor.copy(this.rock).multiplyScalar(0.7 + h3 * 0.5);
          mesh.setColorAt(idx, this.tmpColor);
        } else {
          // Rock stacks out of the clouds: only in some cells, and a few of them huge.
          const on = h1 > 0.55 ? 1 : 0;
          const w = 5 + h2 * 9;
          d.position.set(x, baseRel - 6, z);
          d.rotation.set(0, h3 * 6, 0);
          d.scale.set(w * on, (14 + h3 * h3 * 46) * k * on, w * on);
          this.tmpColor.copy(this.rock).multiplyScalar(0.9 + h3 * 0.25);
          mesh.setColorAt(idx, this.tmpColor);
        }
        d.updateMatrix();
        mesh.setMatrixAt(idx, d.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (seedAttr) seedAttr.needsUpdate = levelAttr!.needsUpdate = true;
    else if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
