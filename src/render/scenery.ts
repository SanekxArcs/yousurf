/**
 * Around the road: the land under it (a low-poly landscape with a valley along the road, a city floor
 * or water), the arches you fly through, light beams, and solid scenery standing along the road.
 */
import * as THREE from 'three';
import type { Note } from '../game/state';
import { HALF_W, clamp, damp, lerp } from '../game/config';
import { frameGeometry } from './assets';
import { NOISE, TONE, fresh, type Part, type Space, col, glsl } from './space';
import type { Theme } from './themes';

const FRAMES = 8;
const FRAME_GAP = 8;
const SLOTS = 14; // scenery slots per side
const CELL = 7; // terrain facet size
const GRID = 128; // terrain cells per side
const TERRAIN_FAR = (CELL * GRID) / 2 - CELL;
const DEPTH = 16; // how far below the road the scenery is rooted
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const ease = (k: number) => k * k * (3 - 2 * k);

export class Scenery implements Part {
  // Light show state, driven by beats.
  private kick = 0;
  private kickS = 0;
  private twist = 0;
  private twistAmp = 0.04;
  private laserFlash = [0, 0, 0, 0, 0, 0, 0, 0];
  readonly lightColor = new THREE.Color('#ffffff');

  private terrain: THREE.Mesh;
  private terrainMat: THREE.ShaderMaterial;
  private floor: THREE.Mesh;
  private floorMat: THREE.ShaderMaterial;
  private baseY: number | null = null;
  private heading = 0;

  private frames: THREE.Mesh[] = [];
  private frameMat = new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.5, flatShading: true });
  private frameBase = new THREE.Color(0x2a2d3c);
  private framePaint = new THREE.Color(0x2a2d3c);
  private frameGeos: Record<string, THREE.BufferGeometry>;

  private lasers: THREE.Mesh[] = [];
  private laserMats: THREE.MeshBasicMaterial[] = [];

  private spires: THREE.InstancedMesh;
  private shards: THREE.InstancedMesh;
  private asteroids: THREE.InstancedMesh;
  private towers: THREE.InstancedMesh;
  private towerMat: THREE.ShaderMaterial;

  private s = fresh();
  private s2 = fresh();
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private rock = new THREE.Color();

  constructor(
    private sp: Space,
    scene: THREE.Scene,
    private camera: THREE.Camera
  ) {
    // ---- terrain: faceted mountains or mesas, with a valley that follows the road ----
    this.terrainMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uSnap: { value: new THREE.Vector2() },
        uShip: { value: new THREE.Vector2() },
        uDir: { value: new THREE.Vector2(0, -1) },
        uAmp: { value: 30 },
        uScale: { value: 80 },
        uTerrace: { value: 0 },
        uLow: { value: new THREE.Color() },
        uHigh: { value: new THREE.Color() },
        uSun: { value: sp.sunDir },
        uSunCol: { value: new THREE.Color() },
        uSkyCol: { value: new THREE.Color() },
        uGroundCol: { value: new THREE.Color() },
        uHaze: { value: new THREE.Color() },
        uFar: { value: TERRAIN_FAR },
        uPulse: { value: 0 },
      },
      vertexShader: glsl`
        uniform vec2 uSnap, uShip, uDir;
        uniform float uAmp, uScale, uTerrace;
        varying vec3 vRel;
        varying vec3 vView;
        varying float vH;
        ${NOISE}
        float height(vec2 w) {
          float n = fbm(w / uScale);
          float ridge = 1.0 - abs(2.0 * vnoise(w / (uScale * 2.3) + 7.0) - 1.0);
          float h = smoothstep(0.22, 0.9, n * 0.7 + ridge * ridge * 0.42);
          // Mesas: flat tops and steps, with short slopes between them.
          if (uTerrace > 0.5) { float s = h * uTerrace; h = (floor(s) + smoothstep(0.3, 0.7, fract(s))) / uTerrace; }
          return h;
        }
        void main() {
          vec2 a = position.xz + uSnap;
          // The road gets a valley: the land rises with the sideways distance from its line.
          vec2 r = position.xz - uShip;
          float side = abs(r.x * uDir.y - r.y * uDir.x);
          float h = height(a) * smoothstep(20.0, 66.0, side) + vnoise(a / 11.0) * 0.035;
          vH = h;
          vec4 wp = modelMatrix * vec4(position.x, h * uAmp, position.z, 1.0);
          vRel = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vView = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: glsl`
        uniform vec3 uLow, uHigh, uSun, uSunCol, uSkyCol, uGroundCol, uHaze;
        uniform float uFar, uPulse;
        varying vec3 vRel;
        varying vec3 vView;
        varying float vH;
        void main() {
          // One normal per facet: that is the whole low-poly look.
          vec3 n = normalize(cross(dFdx(vRel), dFdy(vRel)));
          if (n.y < 0.0) n = -n;
          vec3 alb = mix(uLow, uHigh, smoothstep(0.06, 0.78, vH));
          // Cliffs are darker than flats: strata on mesas, bare rock under the snow.
          alb *= mix(0.5, 1.0, smoothstep(0.3, 0.85, n.y));
          vec3 c = alb * (mix(uGroundCol, uSkyCol, n.y * 0.5 + 0.5) + uSunCol * max(dot(n, uSun), 0.0)) * (1.0 + uPulse * 0.2);
          float dist = length(vView);
          c = mix(c, uHaze, smoothstep(40.0, uFar, dist) * 0.92);
          gl_FragColor = vec4(c, 1.0 - smoothstep(uFar * 0.82, uFar, dist));
          ${TONE}
        }`,
    });
    this.terrain = new THREE.Mesh(new THREE.PlaneGeometry(CELL * GRID, CELL * GRID, GRID, GRID).rotateX(-Math.PI / 2), this.terrainMat);
    this.terrain.renderOrder = -5;
    this.terrain.frustumCulled = false;
    scene.add(this.terrain);

    // ---- flat ground: a city floor of blocks and streets, or water ----
    this.floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uOff: { value: new THREE.Vector2() },
        uCol: { value: new THREE.Color() },
        uSky: { value: new THREE.Color() },
        uBg: { value: new THREE.Color() },
        uFar: { value: 420 },
        uPulse: { value: 0 },
        uKind: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: glsl`
        varying vec2 vXZ;
        varying vec3 vView;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vXZ = wp.xz;
          vec4 mv = viewMatrix * wp;
          vView = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: glsl`
        uniform vec2 uOff;
        uniform vec3 uCol, uSky, uBg;
        uniform float uFar, uPulse, uKind, uTime;
        varying vec2 vXZ;
        varying vec3 vView;
        ${NOISE}
        void main() {
          vec2 w = vXZ + uOff;
          // The floor is one huge quad: the distance has to be measured per pixel, not per corner.
          float dist = length(vView);
          float fade = 1.0 - smoothstep(uFar * 0.2, uFar, dist);
          if (uKind < 0.5) {
            // City floor: dark blocks in slightly different tones, with lit streets between them.
            vec2 g = w / 8.0;
            vec2 fw = fwidth(g);
            vec2 dg = abs(fract(g - 0.5) - 0.5);
            vec2 street = 1.0 - smoothstep(vec2(0.045), vec2(0.045) + fw * 1.5, dg);
            float line = max(street.x, street.y);
            line = mix(line, 0.16, smoothstep(0.2, 0.7, max(fw.x, fw.y)));
            float block = hash21(floor(g));
            vec3 c = uBg * (1.2 + block * 1.6) + uSky * 0.03 * block;
            c = mix(c, uCol * (0.3 + uPulse * 0.5), line);
            gl_FragColor = vec4(mix(uBg, c, fade), 1.0);
          } else {
            // Water: dark, with slow ripples and long streaks of the sky's light.
            float n = fbm(w * 0.22 + vec2(uTime * 0.05, uTime * 0.11));
            float rip = sin((w.y + n * 9.0) * 0.9 + uTime * 0.7) * 0.5 + 0.5;
            float glint = pow(rip, 6.0) * smoothstep(0.35, 0.75, n);
            float fres = smoothstep(3.0, uFar * 0.3, dist);
            float streak = smoothstep(0.42, 0.8, fbm(vec2(w.x * 0.07, w.y * 0.012) + n * 0.6));
            vec3 c = mix(uCol * 0.5, uSky * 0.4, fres * (0.3 + streak * 0.7)) + uSky * glint * (0.5 + uPulse * 0.8);
            gl_FragColor = vec4(mix(uBg, c, fade), 0.96);
          }
          ${TONE}
        }`,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), this.floorMat);
    this.floor.renderOrder = -4;
    this.floor.frustumCulled = false;
    scene.add(this.floor);

    // ---- arches: solid beams of dark metal, lit from inside on the beat ----
    const ring = (radius: number, segs: number, rot: number, y: number) => new THREE.TorusGeometry(radius, 0.3, 4, segs).rotateZ(rot).translate(0, y, 0);
    this.frameGeos = {
      square: frameGeometry(9.4, 6.2, 0.44, -1.3),
      circle: ring(4.7, 64, 0, 1.7),
      hex: ring(4.9, 6, Math.PI / 6, 1.7),
      triangle: ring(5.8, 3, Math.PI / 2, 0.9),
    };
    for (let i = 0; i < FRAMES; i++) {
      const m = new THREE.Mesh(this.frameGeos.square, this.frameMat);
      this.frames.push(m);
      scene.add(m);
    }

    // ---- light beams ----
    const beamGeo = new THREE.CylinderGeometry(0.05, 0.05, 500, 6, 1, true).translate(0, 250, 0);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const beam = new THREE.Mesh(beamGeo, m);
      beam.renderOrder = -3;
      beam.frustumCulled = false;
      this.lasers.push(beam);
      this.laserMats.push(m);
      scene.add(beam);
    }

    // ---- scenery along the road ----
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.visible = false;
      for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(1, 1, 1));
      scene.add(m);
      return m;
    };
    // Rock spires: tapered columns standing in the valley.
    this.spires = inst(
      new THREE.CylinderGeometry(0.42, 1, 1, 6, 3).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, flatShading: true }),
      SLOTS * 2
    );
    // Ice shards: thin glossy needles leaning out of the water.
    this.shards = inst(
      new THREE.ConeGeometry(1, 1, 5, 2).translate(0, 0.5, 0),
      new THREE.MeshPhysicalMaterial({ roughness: 0.12, metalness: 0.05, clearcoat: 1, flatShading: true, envMapIntensity: 1.8, emissive: 0x062a30 }),
      SLOTS * 2
    );
    this.asteroids = inst(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.1, flatShading: true, envMapIntensity: 0.8 }),
      SLOTS * 2
    );
    this.towerMat = new THREE.ShaderMaterial({
      uniforms: {
        uBody: { value: new THREE.Color() },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uSky: { value: new THREE.Color() },
      },
      vertexShader: glsl`
        attribute float aSeed;
        attribute float aLevel;
        varying vec3 vLocal;
        varying vec3 vSize;
        varying vec3 vN;
        varying float vSeed;
        varying float vLevel;
        void main() {
          vLocal = position;
          vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vN = normal;
          vSeed = aSeed;
          vLevel = aLevel;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: glsl`
        uniform vec3 uBody, uA, uB, uSky;
        varying vec3 vLocal;
        varying vec3 vSize;
        varying vec3 vN;
        varying float vSeed;
        varying float vLevel;
        ${NOISE}
        void main() {
          // Windows on the four walls; the level of the music lights the tower from the ground up.
          float side = abs(vN.x) > 0.5 ? vLocal.z * vSize.z : vLocal.x * vSize.x;
          float hgt = vLocal.y * vSize.y;
          vec2 cell = vec2(side * 2.2, hgt * 1.6);
          vec2 f = fract(cell);
          vec2 fw = fwidth(cell);
          vec2 lo = smoothstep(vec2(0.22, 0.25) - fw, vec2(0.22, 0.25) + fw, f);
          vec2 hi = 1.0 - smoothstep(vec2(0.78, 0.75) - fw, vec2(0.78, 0.75) + fw, f);
          float win = lo.x * hi.x * lo.y * hi.y;
          // Far away single windows blend into an even glow instead of flickering.
          win = mix(win, 0.28, smoothstep(0.25, 0.8, max(fw.x, fw.y)));
          // The seed is a whole number: rounding removes the tiny interpolation noise that would speckle the hash.
          float seed = floor(vSeed + 0.5);
          float rnd = hash21(floor(cell) + seed);
          float lit = step(0.55, rnd) * step(vLocal.y, 0.12 + vLevel);
          vec3 wc = mix(uA, uB, step(0.5, hash21(vec2(seed, 3.0))));
          // Each wall catches a different amount of sky: the towers read as solid blocks.
          float wall = vN.y > 0.5 ? 1.5 : abs(vN.x) > 0.5 ? 1.0 : 0.45;
          vec3 c = uBody * wall + uSky * 0.05 * wall + wc * win * lit * (abs(vN.y) > 0.5 ? 0.0 : 1.0) * 0.85;
          // A lit edge on the roof line.
          c += wc * smoothstep(0.985, 1.0, vLocal.y) * 0.9;
          gl_FragColor = vec4(c, 1.0);
          ${TONE}
        }`,
    });
    const towerGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    towerGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 2), 1));
    towerGeo.setAttribute('aLevel', new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 2), 1).setUsage(THREE.DynamicDrawUsage));
    this.towers = inst(towerGeo, this.towerMat, SLOTS * 2);
  }

  setTheme(t: Theme) {
    const g = t.ground;
    const tu = this.terrainMat.uniforms;
    this.terrain.visible = g.kind === 'terrain';
    tu.uAmp.value = g.amp;
    tu.uScale.value = g.scale;
    tu.uTerrace.value = g.terrace;
    tu.uLow.value.set(g.low);
    tu.uHigh.value.set(g.high);
    tu.uSunCol.value.set(t.light.sun).multiplyScalar(t.light.intensity * 0.5);
    tu.uSkyCol.value.set(t.light.sky).multiplyScalar(0.55 * t.light.fill);
    tu.uGroundCol.value.set(t.light.ground).multiplyScalar(0.4 * t.light.fill);
    // The far land melts into the color the sky has at the horizon.
    tu.uHaze.value.set(t.sky.mid).add(col(t.sky.hor, 0.3));

    const fu = this.floorMat.uniforms;
    this.floor.visible = g.kind === 'plaza' || !!g.water;
    fu.uKind.value = g.kind === 'plaza' ? 0 : 1;
    fu.uCol.value.set(g.kind === 'plaza' ? g.high : g.water ? g.water.color : g.low);
    fu.uSky.value.set(t.sky.hor);
    fu.uBg.value.set(g.kind === 'plaza' ? g.low : t.bg);

    for (const f of this.frames) f.geometry = this.frameGeos[t.frame];
    this.lightColor.set(t.lanes[0]);
    this.rock.set(t.rock);
    this.spires.visible = t.props === 'spires';
    this.shards.visible = t.props === 'shards';
    this.asteroids.visible = t.props === 'asteroids';
    this.towers.visible = t.props === 'towers';
    const wu = this.towerMat.uniforms;
    wu.uBody.value.set(t.rock);
    wu.uA.value.set(t.sky.a);
    wu.uB.value.set(t.sky.b);
    wu.uSky.value.set(t.light.sky);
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
    const range = sp.far;
    const g = t.ground;

    // The land sits well below the road and follows its height slowly, so hills still feel like hills.
    const ahead = sp.ground(sp.atT(st.now + 2.5, this.s));
    const targetY = Math.min(sp.O.y - sp.atT(st.now, this.s2).lf, ahead.h) - 12;
    this.baseY = this.baseY === null ? targetY : lerp(this.baseY, targetY, damp(0.7, dt));
    const baseRel = this.baseY - sp.O.y;
    // The valley turns with the road, slowly: mountains must not jump when the road bends.
    this.heading = lerp(this.heading, ahead.hd, damp(0.6, dt));

    if (g.kind === 'terrain') {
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
    }
    if (this.floor.visible) {
      const y = g.kind === 'plaza' ? baseRel + 4 : baseRel + (g.water ? g.water.level * g.amp : 0);
      this.floor.position.set(cam.x, y, cam.z);
      const fu = this.floorMat.uniforms;
      const period = g.kind === 'plaza' ? 8 : 4096;
      fu.uOff.value.set(sp.O.x % period, sp.O.z % period);
      fu.uPulse.value = st.lvl.low * 0.6 * lk;
      fu.uTime.value = sp.time;
    }

    // Arches stand still in the world every FRAME_GAP; you fly through them.
    // The twist is a smooth wave along the row, so nothing snaps when the music changes.
    this.kick = Math.max(0, this.kick - dt * 3);
    this.kickS = lerp(this.kickS, this.kick, damp(14, dt));
    this.twist += dt * (0.22 + st.drop * 0.5);
    this.twistAmp = lerp(this.twistAmp, 0.03 + st.drop * 0.14, damp(1.2, dt));
    const show = st.opts.rings;
    // Painted in the color of the last beat; the light inside only lifts it a little, so the beams keep their shading.
    this.framePaint.lerp(this.lightColor, damp(3, dt));
    this.frameMat.color.copy(this.frameBase).lerp(this.framePaint, 0.5);
    this.frameMat.emissive.copy(this.framePaint).multiplyScalar((0.04 + this.kickS * 0.4 + st.lvl.low * 0.08) * lk);
    const first = Math.floor(sp.dNow / FRAME_GAP) + 1;
    for (let i = 0; i < FRAMES; i++) {
      const frame = this.frames[i];
      const d = (first + i) * FRAME_GAP;
      // New arches grow in at the far end instead of popping up.
      const appear = clamp((sp.dNow + range - d) / 6, 0, 1);
      sp.atD(d, this.s);
      // No arches over a glide, and the tunnel has its own rings.
      frame.visible = show && appear > 0 && this.s.gp < 0.5 && this.s.tn < 0.3;
      if (!frame.visible) continue;
      sp.place(this.s, 0, 0, frame.position);
      sp.orient(this.s, frame.quaternion);
      frame.rotateZ(Math.sin(this.twist + (first + i) * 0.45) * this.twistAmp);
      frame.scale.setScalar(0.35 + 0.65 * ease(appear));
    }

    // Beams: long lights on both sides that sweep slowly and flash with the bands.
    for (let i = 0; i < 8; i++) {
      const beam = this.lasers[i];
      const side = i < 4 ? -1 : 1;
      const k = i % 4;
      this.laserFlash[i] = Math.max(0, this.laserFlash[i] - dt * 2.2);
      const m = this.laserMats[i];
      m.opacity = clamp(((idle ? 0.06 : 0.0) + this.laserFlash[i] * 0.6 + st.drop * 0.08) * lk, 0, 1);
      beam.visible = m.opacity > 0.004;
      if (!beam.visible) continue;
      beam.position.set(cam.x + side * (16 + k * 7), cam.y - 8, cam.z - 90 - k * 35);
      const sweep = Math.sin(sp.time * (0.4 + k * 0.13) + k + (side > 0 ? 1.5 : 0)) * 0.35;
      beam.rotation.set(-0.25, 0, side * (0.35 + k * 0.12) + sweep);
      if (i % 2) m.color.copy(this.lightColor);
      else m.color.set(t.lanes[(k + 1) % 3]);
    }

    this.updateProps(range);
  }

  private updateProps(range: number) {
    const { sp } = this;
    const st = sp.state;
    const t = sp.theme;
    const d = this.dummy;
    const kind = t.props;
    const gap = kind === 'towers' ? 4.5 : kind === 'asteroids' ? 4 : 5.5;
    const first = Math.floor((sp.dNow - 6) / gap) + 1;
    const mesh = kind === 'spires' ? this.spires : kind === 'shards' ? this.shards : kind === 'asteroids' ? this.asteroids : this.towers;
    const seedAttr = this.towers.geometry.attributes.aSeed as THREE.InstancedBufferAttribute;
    const levelAttr = this.towers.geometry.attributes.aLevel as THREE.InstancedBufferAttribute;
    for (let i = 0; i < SLOTS; i++) {
      const k = first + i;
      const dist = k * gap;
      // Everything rises (or grows) into place as the road reaches it.
      const rise = ease(clamp((sp.dNow + range - dist) / 7, 0, 1));
      sp.ground(sp.atD(dist, this.s));
      const yaw = -Math.atan(this.s.hd);
      for (let side = 0; side < 2; side++) {
        const idx = i * 2 + side;
        const h1 = hash(k * 2 + side);
        const h2 = hash(k * 2 + side + 0.5);
        const h3 = hash(k * 2 + side + 0.25);
        const sign = side ? 1 : -1;
        const bar = st.bars[Math.floor(h2 * 31.99)];
        if (kind === 'spires') {
          const w = 1.1 + h1 * 2.1;
          // Most are low stumps under the road; a few stand tall, further out.
          const top = -8 + h3 * h3 * h3 * 22;
          sp.place(this.s, sign * (HALF_W + 4.5 + w + h2 * 9 + Math.max(0, top) * 0.9), -DEPTH, d.position);
          d.rotation.set(0, h1 * 6, 0);
          d.scale.set(w, Math.max(0.001, (DEPTH + top) * rise), w);
          this.tmpColor.copy(this.rock).multiplyScalar(0.7 + h2 * 0.6);
        } else if (kind === 'shards') {
          const w = 0.45 + h1 * 0.9;
          const top = 0.5 + h3 * 10;
          sp.place(this.s, sign * (HALF_W + 3.5 + h2 * 12), -DEPTH, d.position);
          // Always leaning away from the road.
          d.rotation.set((h1 - 0.5) * 0.3, h2 * 6, -sign * (0.03 + h3 * 0.16));
          d.scale.set(w, Math.max(0.001, (DEPTH + top) * rise * (1 + bar * 0.05)), w);
          this.tmpColor.copy(this.rock).multiplyScalar(0.75 + h2 * 0.5);
        } else if (kind === 'asteroids') {
          const size = 0.35 + h1 * h1 * 1.9;
          sp.place(this.s, sign * (HALF_W + 2.6 + size + h2 * 13), -5 + h3 * 13 + Math.sin(sp.time * 0.4 + k) * 0.3, d.position);
          d.rotation.set(sp.time * (0.1 + h1 * 0.3) + k, sp.time * (0.15 + h2 * 0.25) + h1 * 6, h3 * 6);
          const s = Math.max(0.001, size * rise);
          d.scale.set(s * (0.7 + h2 * 0.6), s * (0.6 + h3 * 0.5), s);
          this.tmpColor.copy(this.rock).multiplyScalar(0.6 + h3 * 0.7);
        } else {
          const w = 1.6 + h1 * 2.2;
          const height = 5 + h1 * h1 * 16;
          sp.place(this.s, sign * (6.5 + h2 * 8 + w / 2), -9, d.position);
          d.rotation.set(0, yaw, 0);
          d.scale.set(w, Math.max(0.001, (height + 9) * rise), w);
          seedAttr.setX(idx, Math.floor(h1 * 900) * 2 + side);
          levelAttr.setX(idx, 0.25 + bar * 0.75);
        }
        d.updateMatrix();
        mesh.setMatrixAt(idx, d.matrix);
        if (kind !== 'towers') mesh.setColorAt(idx, this.tmpColor);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (kind === 'towers') seedAttr.needsUpdate = levelAttr.needsUpdate = true;
    else if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
