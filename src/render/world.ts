/*
 * The 3D world (three.js): camera, ship, post-processing, and the parts of the scene
 * (sky, road, scenery, notes, effects). Each part follows the current theme.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { GameState, Note } from '../game/state';
import { AIR_Y, CAM_BACK, ORB_Y, SHIP_Y, TAIL, clamp, damp, lerp } from '../game/config';
import { setAir } from './air';
import { GLOWS, HULLS, PAINTS, makeEnvironment, radialTexture, shipGeometry } from './assets';
import { Hud3D, type HudData } from './hud';
import { Portal, type SongSign } from './portal';
import { Fx } from './fx';
import { RoadEvents } from './events';
import { Notes } from './notes';
import { type PadLabel, Road } from './road';
import { Scenery } from './scenery';
import { Sky } from './sky';
import { fresh, type Part, Space, col } from './space';
import { THEMES, type Theme } from './themes';

const L = 3; // seconds of road ahead of the ship (the audio lookahead)
const CAM_TRAIL = 0.1; // seconds the camera trails behind its place on the road
const LOOK_AHEAD = 0.78; // seconds ahead of the ship the camera looks at

/** Where the title menu's camera stands: for the whole scene, for the ship, for the world. */
export type Shot = 'start' | 'ship' | 'world';
const SHOTS: Record<Shot, { turn: number; dist: number; up: number; look: [number, number, number] }> = {
  start: { turn: 0.36, dist: 2.7, up: 0.62, look: [-0.95, 0.34, -1.4] },
  ship: { turn: 0.78, dist: 1.75, up: 0.72, look: [-0.72, 0.1, -0.12] },
  world: { turn: 0.16, dist: 6.4, up: 1.9, look: [-0.8, 1.5, -6] },
};

/** The last touch on the picture: color that comes alive with the combo, soft corners, and a pull towards the center in a rush. */
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1 }, uHurt: { value: 0 }, uRush: { value: 0 }, uAspect: { value: 1.7 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSat, uHurt, uRush, uAspect;
    varying vec2 vUv;
    void main() {
      vec2 p = vUv - vec2(0.5, 0.54);
      float r = length(p * vec2(uAspect, 1.0));
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (uRush > 0.01) {
        float k = uRush * 0.05 * smoothstep(0.3, 1.1, r);
        for (int i = 1; i < 6; i++) c += texture2D(tDiffuse, vUv - p * k * float(i) / 5.0).rgb;
        c /= 6.0;
      }
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat * (1.0 - uHurt * 0.65));
      c *= 1.0 - smoothstep(0.55, 1.35, r) * (0.3 + uHurt * 0.35);
      // A broken pixel (a tiny facet with no normal) takes its color from beside it.
      if (!(l >= 0.0 && l < 1000.0)) {
        c = texture2D(tDiffuse, vUv + vec2(0.004, 0.003)).rgb;
        if (!(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0)) c = vec3(0.2);
      }
      gl_FragColor = vec4(clamp(c, 0.0, 40.0), 1.0);
    }`,
};

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.05, 2000);
  readonly sp: Space;
  theme: Theme = THEMES[0];

  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  /** A lost combo drains the color for a moment. */
  private hurt = 0;
  private env: THREE.WebGLRenderTarget | null = null;
  private W = 1;
  private H = 1;
  private quality: 'high' | 'low' = 'high';

  private sky: Sky;
  private road: Road;
  private scenery: Scenery;
  private notes: Notes;
  private fx: Fx;
  private hud: Hud3D;
  private portal: Portal;
  private events: RoadEvents;
  private parts: Part[];

  private ship = new THREE.Group();
  private hull = '';
  private bodyMat = new THREE.MeshStandardMaterial({ flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  private trimMat = new THREE.MeshStandardMaterial({ color: 0x1b2030, metalness: 0.7, roughness: 0.4, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  private canopyMat = new THREE.MeshStandardMaterial({
    color: 0x14202e, emissive: col('#5ee7ff', 0.12), metalness: 0.9, roughness: 0.08, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.6,
  });
  private shipGlowMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  /** Fixed color of the ship's lights; null = the color of the last gem. */
  private glowColor: THREE.Color | null = null;
  /** Combo meter on the wings: bars and how many are lit (0..10). */
  private meterMats: THREE.MeshStandardMaterial[] = [];
  private meterLit = 0;
  private tint = new THREE.Color();
  /** Title menu: the camera comes round to show the ship. 0 = chase view, 1 = showroom. */
  showroom = false;
  shot: Shot = 'start';
  private cam = { ...SHOTS.start, look: new THREE.Vector3(...SHOTS.start.look) };
  private show = 0;
  private sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private engine: THREE.Sprite;
  private lastPy = 0;
  private tips = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private local = new THREE.Quaternion();
  private euler = new THREE.Euler();

  private s0 = fresh();
  private s1 = fresh();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camFresh = true;
  private bg = new THREE.Color();

  constructor(
    private canvas: HTMLCanvasElement,
    private state: GameState
  ) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = this.bg;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    const sh = this.sun.shadow;
    this.sun.castShadow = true;
    sh.mapSize.set(2048, 2048);
    sh.bias = -0.0006;
    sh.normalBias = 0.02;
    sh.radius = 2.5;
    Object.assign(sh.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 130 });
    sh.camera.updateProjectionMatrix();

    // Four samples per pixel: a low-poly world is all edges.
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 0.95);
    // The grade goes first: it also stops a broken pixel from reaching the bloom, which would spread it over the whole picture.
    this.composer.addPass((this.grade = new ShaderPass(GRADE)));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    const sp = (this.sp = new Space(state));
    this.sky = new Sky(sp, this.scene, this.camera);
    this.road = new Road(sp, this.scene);
    this.scenery = new Scenery(sp, this.scene, this.camera);
    this.notes = new Notes(sp, this.scene);
    this.fx = new Fx(sp, this.scene);
    this.hud = new Hud3D(sp, this.scene);
    this.portal = new Portal(sp, this.scene);
    this.events = new RoadEvents(sp, this.scene);
    this.parts = [this.road, this.scenery, this.notes, this.fx, this.hud, this.portal, this.events, this.sky];

    // Ship: faceted metal lit by the sun; its exhausts and wing lights take the color of the last gem.
    this.engine = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialTexture(), color: col('#ffffff', 1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })
    );
    this.setShip('dart', 'steel', 'auto');
    this.scene.add(this.ship);

    this.setTheme(THEMES[0]);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  // ---- settings ------------------------------------------------------------------

  setTheme(theme: Theme) {
    this.theme = theme;
    this.sp.theme = theme;
    this.bg.set(theme.bg);
    this.renderer.setClearColor(this.bg);
    // Under a bright sky only real lights may bloom, or the whole horizon would wash over the score.
    this.bloom.threshold = theme.ink === '#ffffff' ? 0.98 : 1.6;
    setAir(theme);
    const old = this.env;
    this.env = makeEnvironment(this.renderer, theme);
    this.scene.environment = this.env.texture;
    old?.dispose();
    // The key light comes from the body in the sky, lifted so it also reaches the sides that face the camera.
    this.sp.sunDir.set(theme.body.side * 1.5, theme.body.height * 0.5 + 330, -430).normalize();
    this.sun.color.set(theme.light.sun);
    this.sun.intensity = theme.light.intensity;
    this.hemi.color.set(theme.light.sky);
    this.hemi.groundColor.set(theme.light.ground);
    this.hemi.intensity = theme.light.fill;
    for (const p of this.parts) p.setTheme(theme);
  }

  /** Builds the ship the player chose: hull shape, paint and the color of its lights. */
  setShip(hull: string, paint: string, glow: string) {
    if (hull !== this.hull) {
      this.hull = hull;
      for (const c of [...this.ship.children]) {
        this.ship.remove(c);
        if (c instanceof THREE.Mesh) c.geometry.dispose();
      }
      for (const m of this.meterMats) m.dispose();
      const sg = shipGeometry(hull);
      this.meterMats = sg.meter.map(() => new THREE.MeshStandardMaterial({ color: 0x1a1d28, metalness: 0.3, roughness: 0.5 }));
      this.engine.position.set(...sg.exhaust);
      this.ship.add(
        new THREE.Mesh(sg.body, this.bodyMat),
        new THREE.Mesh(sg.trim, this.trimMat),
        new THREE.Mesh(sg.canopy, this.canopyMat),
        new THREE.Mesh(sg.glow, this.shipGlowMat),
        ...sg.meter.map((g, i) => new THREE.Mesh(g, this.meterMats[i])),
        this.engine
      );
      for (const m of this.ship.children) m.castShadow = m.receiveShadow = m instanceof THREE.Mesh && (m.material === this.bodyMat || m.material === this.trimMat);
    }
    const p = PAINTS[paint] || PAINTS.steel;
    this.bodyMat.color.set(p.color);
    this.bodyMat.metalness = p.metal;
    this.bodyMat.roughness = p.rough;
    const g = (GLOWS[glow] || GLOWS.auto).color;
    this.glowColor = g ? new THREE.Color(g) : null;
  }

  /** Score, combo and the rest for the plates beside the ship; `meter` is how many wing bars are lit (0..10). */
  /** Button names on the lanes for the gamepad frets layout; null hides them. */
  setPadLabels(labels: PadLabel[] | null) {
    this.road.setLabels(labels);
  }

  setHud(d: HudData, meter: number) {
    this.hud.set(d);
    this.meterLit = meter;
  }

  /** A portal on the road at heard time `t`, with the song that starts there and the world behind it. */
  openPortal(t: number, song: SongSign | null, next: Theme) {
    this.portal.open(t, song, next);
  }

  setQuality(q: 'high' | 'low') {
    this.quality = q;
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.W = r.width;
    this.H = r.height;
    // A pixel budget keeps huge windows and 4K screens smooth: past it the picture is rendered a bit softer.
    const budget = this.quality === 'high' ? 2.8e6 : 1.4e6;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 1.5 : 1, Math.sqrt(budget / (r.width * r.height)));
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(r.width, r.height, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(r.width, r.height);
    this.grade.uniforms.uAspect.value = r.width / r.height;
    this.sp.pixelRatio = pr;
    this.sun.castShadow = this.quality === 'high';
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
  }

  // ---- helpers ---------------------------------------------------------------------

  /** Relative position of a point on the road at time t, `lat` lanes to the right, `up` above it. */
  private at(t: number, lat: number, up: number, out: THREE.Vector3): THREE.Vector3 {
    return this.sp.place(this.sp.atT(t, this.s1), lat, up, out);
  }

  /** Like `at`, with the road's roll replaced by `rl`. */
  private atRoll(t: number, rl: number, lat: number, up: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.sp.atT(t, this.s1);
    s.rl = rl;
    return this.sp.place(s, lat, up, out);
  }

  /** Moves `pos` to `target`, a point on the road at time t: at once along the road, eased by `k` across it. */
  private follow(pos: THREE.Vector3, target: THREE.Vector3, t: number, k: number) {
    const along = this.at(t + 0.05, 0, 0, this.v3).sub(this.at(t, 0, 0, this.v4)).normalize();
    const gap = this.v4.copy(target).sub(pos);
    const ahead = gap.dot(along);
    pos.addScaledVector(along, ahead).addScaledVector(gap.addScaledVector(along, -ahead), k);
  }

  private project(p: THREE.Vector3): { x: number; y: number } {
    const v = this.v2.copy(p).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.W, y: (-v.y * 0.5 + 0.5) * this.H };
  }

  /** The ship on screen: its position, the middle lane's x and pixels per lane. For the mouse and HUD popups. */
  shipScreen(): { x: number; y: number; lane0: number; ppl: number } {
    const st = this.state;
    const p = this.project(this.at(st.now, st.px, SHIP_Y + st.py * AIR_Y, this.v1));
    const a = this.project(this.at(st.now, 0, 0, this.v1));
    const b = this.project(this.at(st.now, 1, 0, this.v1));
    return { x: p.x, y: p.y, lane0: a.x, ppl: Math.max(1, b.x - a.x) };
  }

  // ---- events from the game ------------------------------------------------------------

  onBeat(n: Note) {
    this.scenery.onBeat(n);
    this.events.onBeat(n);
    if (n.band === 0) this.road.onBass();
    if (n.band === 0 && this.sp.lights) {
      this.sky.flash = Math.max(this.sky.flash, 0.6);
      this.sky.flashColor.set(this.theme.lanes[n.c]);
    }
  }

  onHit(n: Note) {
    const p = this.at(this.state.now, n.lane - 1, ORB_Y + (n.air ? AIR_Y : 0), this.v1);
    const c = new THREE.Color(this.theme.lanes[n.c]);
    this.fx.shatter(p, c, 9, 1);
    this.fx.spark(p, c, 16, 4.5);
    // The ring opens on the road, or in the air around a floating gem; it grows with the multiplier.
    this.sp.orient(this.sp.atT(this.state.now, this.s1), this.local);
    this.fx.ring(this.at(this.state.now, n.lane - 1, n.air ? AIR_Y + 0.2 : 0.05, this.v1), this.local, c, 0.8 + this.sp.flow * 0.7);
  }

  /** A gem got away. The longer the combo it broke, the more it shows. */
  onMiss(combo: number) {
    if (combo >= 5) this.hurt = Math.min(1, 0.45 + combo / 60);
  }

  onCrash(n: Note) {
    const p = this.at(this.state.now, n.lane - 1, 0.4, this.v1);
    const c = new THREE.Color(this.theme.gate);
    this.fx.shatter(p, c, 26, 1.5);
    this.fx.spark(p, c, 30, 6);
    this.hurt = 1;
  }

  /** Back on the road after a glide: a burst under the ship and a flash in the sky. */
  onLand() {
    const st = this.state;
    for (let i = 0; i < 3; i++) {
      const p = this.at(st.now, i - 1, 0.1, this.v1);
      const c = new THREE.Color(this.theme.lanes[i]);
      this.fx.spark(p, c, 30, 6.5);
      this.sp.orient(this.sp.atT(st.now, this.s1), this.local);
      this.fx.ring(p, this.local, c, 1.6 + i * 0.5);
    }
    if (this.sp.lights) {
      this.sky.flash = 1;
      this.sky.flashColor.set(this.theme.lanes[st.glowC]);
    }
  }

  onHop(n: Note) {
    this.fx.spark(this.at(this.state.now, n.lane - 1, 0.5, this.v1), new THREE.Color('#ffffff'), 16, 3);
  }

  /** A run starts (or the title screen opens): snap the camera, drop old notes and effects. */
  reset() {
    this.camFresh = true;
    this.notes.clear();
    this.fx.clear();
    this.portal.close();
  }

  // ---- frame -------------------------------------------------------------------------------

  render(now: number, dt: number, idle = false) {
    if (!this.W) return;
    const { sp } = this;
    const st = this.state;
    sp.time += dt;
    sp.lights = st.opts.lights === 'off' ? 0 : st.opts.lights === 'calm' ? 0.55 : 1;

    // Floating origin: the road under the ship.
    const s0 = sp.atT(now, this.s0);
    sp.O.set(s0.x, s0.h, -s0.d);
    sp.dNow = s0.d;
    // The road reaches as far as the music is known; in a rush that is further.
    sp.far = (sp.atT(now + L + TAIL, this.s1).d - s0.d) * 0.98;
    const rush = s0.rs;
    sp.flow = lerp(sp.flow, st.running ? (st.mult() - 1) / 7 : 0.4, damp(1.5, dt));
    this.hurt = Math.max(0, this.hurt - dt * 1.6);

    // The camera rides the road behind the ship and looks ahead, so hills and bends feel physical.
    // It floats a little across the road and up and down, but along the road it keeps its place exactly:
    // easing that too made the ship and the pads under it jump whenever a frame came late.
    // Smoothed in absolute coordinates (JS numbers are float64), then made relative.
    const py = st.py;
    const tCam = sp.atD(sp.dNow - CAM_BACK, this.s1).t - CAM_TRAIL;
    const tLook = now + LOOK_AHEAD;
    // In a corkscrew the camera keeps the ship's roll: the point it looks at is already turned further.
    this.atRoll(tCam, s0.rl, st.px * 0.35, 1.8 + py * AIR_Y * 0.75, this.v1).add(sp.O);
    this.atRoll(tLook, s0.rl, st.px * 0.2, 0.45 + py * AIR_Y * 0.7, this.v2).add(sp.O);
    if (this.camFresh) {
      this.camPos.copy(this.v1);
      this.camLook.copy(this.v2);
      this.camFresh = false;
    } else {
      this.follow(this.camPos, this.v1, tCam, damp(10, dt));
      this.follow(this.camLook, this.v2, tLook, damp(8, dt));
    }
    this.camera.position.copy(this.camPos).sub(sp.O);
    this.v2.copy(this.camLook).sub(sp.O);
    // Title menu: come round to the ship's right side, close enough to see its paint, and drift a little.
    this.show = lerp(this.show, this.showroom ? 1 : 0, damp(2.6, dt));
    if (this.show > 0.002) {
      const k = this.show * this.show * (3 - 2 * this.show);
      // The camera follows the menu: close to the ship while it is being painted, far back to show a world.
      const to = SHOTS[this.shot];
      const e = damp(3, dt);
      const c = this.cam;
      c.turn = lerp(c.turn, to.turn, e);
      c.dist = lerp(c.dist, to.dist, e);
      c.up = lerp(c.up, to.up, e);
      c.look.lerp(this.v3.set(...to.look), e);
      const a = c.turn + Math.sin(sp.time * 0.22) * 0.09;
      sp.orient(s0, this.local);
      this.v3.set(Math.sin(a) * c.dist, c.up, Math.cos(a) * c.dist).applyQuaternion(this.local);
      this.v3.y += SHIP_Y;
      this.camera.position.lerp(this.v3, k);
      // Looking past the ship puts it on the right half of the screen; the menu has the left.
      this.v4.copy(c.look).applyQuaternion(this.local);
      this.v2.lerp(this.v4, k);
    }
    if (st.shake > 0 && st.opts.shake) {
      const k = st.shake * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * k;
      this.camera.position.y += (Math.random() - 0.5) * k;
    }
    // In a corkscrew the camera turns with the road, so the world (and the sky) rolls over.
    const sUp = sp.atT(now, this.s1);
    if (sUp.rl) {
      this.camera.up.set(-Math.sin(sUp.rl) / Math.sqrt(1 + sUp.hd * sUp.hd), Math.cos(sUp.rl), -Math.sin(sUp.rl) * sUp.hd / Math.sqrt(1 + sUp.hd * sUp.hd));
      this.camera.up.lerp(this.v3.set(0, 1, 0), this.show).normalize();
    } else this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.v2);
    const fov = 62 + st.drop * 9 + rush * 14;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // The key light and its shadows travel with the ship.
    this.at(now + Math.min(1.6, 13 / sp.speed), 0, 0, this.sun.target.position);
    this.sun.position.copy(sp.sunDir).multiplyScalar(60).add(this.sun.target.position);

    this.updateShip(now, dt);
    for (const p of this.parts) p.update(dt, idle);

    this.bloom.strength = 0.2 + st.drop * 0.1 + st.pulse * 0.03 + rush * 0.08 + sp.flow * 0.06;
    const g = this.grade.uniforms;
    g.uSat.value = 0.96 + sp.flow * 0.18;
    g.uHurt.value = this.hurt;
    g.uRush.value = Math.max(rush, st.drop * 0.35);
    if (this.quality === 'high') this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  private updateShip(now: number, dt: number) {
    const { sp } = this;
    const st = this.state;
    const bob = Math.sin(now * 3) * 0.03 + st.lvl.low * 0.04;
    const s = sp.atT(now, this.s1);
    sp.place(s, st.px, SHIP_Y + bob + st.py * AIR_Y, this.ship.position);
    // Follow the road's slope and bend, bank with lane changes, lean into bends, nose up while climbing.
    const turn = (sp.atT(now + 0.25, this.s0).hd - s.hd) * 6;
    const roll = clamp(-st.vx * 0.22 - turn, -0.65, 0.65);
    const climb = dt > 0 ? (st.py - this.lastPy) / dt : 0;
    this.lastPy = st.py;
    sp.orient(s, this.ship.quaternion);
    this.ship.quaternion.multiply(this.local.setFromEuler(this.euler.set(clamp(climb * 0.12, -0.35, 0.35), 0, roll)));
    this.tint.set(this.theme.lanes[st.glowC]);
    if (this.glowColor) this.tint.copy(this.glowColor);
    this.shipGlowMat.color.copy(this.tint).multiplyScalar(1.25 + st.pulse * 0.6);
    // Combo meter: the lit bars shine in the same color, the rest stay dark.
    for (let i = 0; i < this.meterMats.length; i++) {
      const on = i < this.meterLit;
      const m = this.meterMats[i];
      m.emissive.copy(this.tint).multiplyScalar(on ? 0.85 + st.pulse * 0.5 : 0);
      m.color.set(on ? 0x30343f : 0x1a1d28);
    }
    (this.engine.material as THREE.SpriteMaterial).color.copy(this.shipGlowMat.color).multiplyScalar(0.35);
    this.engine.scale.setScalar(0.2 + st.lvl.rms * 0.3 + Math.random() * 0.02);
    // Light trails: they draw every lane change in the air.
    this.ship.updateMatrixWorld();
    const h = HULLS[this.hull];
    const e = this.engine.position;
    const w = h.wing;
    this.tips[0].set(-w.span - 0.02, -0.01, w.tipB);
    this.tips[1].set(w.span + 0.02, -0.01, w.tipB);
    this.tips[2].copy(e);
    for (const p of this.tips) p.applyMatrix4(this.ship.matrixWorld).add(sp.O);
    this.v3.set(1, 0, 0).applyQuaternion(this.ship.quaternion);
    this.fx.trails.update(now, this.tips, this.v3, this.shipGlowMat.color, st.running ? 0.5 + sp.flow * 0.6 + st.pulse * 0.3 : 0.3, sp.O);
  }

  dispose() {
    this.renderer.dispose();
  }
}
