/**
 * Hit effects: small tumbling pieces of the gem, streaks of sparks, a ring that opens on the road, and the
 * light trails behind the ship. Simulated in absolute coordinates, drawn relative to the floating origin.
 */
import * as THREE from 'three';
import { clamp } from '../game/config';
import type { Part, Space } from './space';

const MAX_SHARDS = 260;
const MAX_SPARKS = 420;
const RINGS = 14;
const TRAIL = 46; // points per trail
const TRAIL_T = 0.42; // seconds of flight a trail remembers

interface Shard {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  w: THREE.Vector3;
  life: number;
  s: number;
  c: THREE.Color;
}
interface Spark {
  p: THREE.Vector3;
  v: THREE.Vector3;
  life: number;
  max: number;
  c: THREE.Color;
}
interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  p: THREE.Vector3;
  age: number;
  size: number;
}

const WHITE = new THREE.Color('#ffffff');
const Z = new THREE.Vector3(0, 0, 1);

/** Three ribbons behind the ship: one from each wing tip and a wider one from the engine. */
class Trails {
  private pts: { t: number; p: THREE.Vector3[]; side: THREE.Vector3 }[] = [];
  private mesh: THREE.Mesh;
  private pos = new Float32Array(3 * TRAIL * 2 * 3);
  private rgb = new Float32Array(3 * TRAIL * 2 * 3);

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.rgb, 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < TRAIL - 1; i++) {
        const a = (r * TRAIL + i) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  clear() {
    this.pts = [];
  }

  /** `tips` are absolute points: left tip, right tip, engine; `side` is the ship's right. */
  update(time: number, tips: THREE.Vector3[], side: THREE.Vector3, color: THREE.Color, power: number, O: THREE.Vector3) {
    const last = this.pts[0];
    // A paused or stalled frame adds nothing.
    if (!last || time > last.t) this.pts.unshift({ t: time, p: tips.map((v) => v.clone()), side: side.clone() });
    while (this.pts.length > 2 && (this.pts.length > 160 || time - this.pts[this.pts.length - 1].t > TRAIL_T)) this.pts.pop();
    const n = this.pts.length;
    for (let r = 0; r < 3; r++) {
      const wide = r === 2 ? 0.05 : 0.011;
      const gain = (r === 2 ? 0.28 : 0.8) * power;
      for (let i = 0; i < TRAIL; i++) {
        const q = this.pts[Math.min(n - 1, Math.round((i / (TRAIL - 1)) * (n - 1)))];
        const k = clamp(1 - (time - q.t) / TRAIL_T, 0, 1);
        const w = wide * (r === 2 ? k : 1);
        const f = gain * k * k;
        for (let e = 0; e < 2; e++) {
          const j = ((r * TRAIL + i) * 2 + e) * 3;
          const s = e ? w : -w;
          this.pos[j] = q.p[r].x + q.side.x * s - O.x;
          this.pos[j + 1] = q.p[r].y + q.side.y * s - O.y;
          this.pos[j + 2] = q.p[r].z + q.side.z * s - O.z;
          this.rgb[j] = color.r * f;
          this.rgb[j + 1] = color.g * f;
          this.rgb[j + 2] = color.b * f;
        }
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}

export class Fx implements Part {
  readonly trails: Trails;
  private shards: Shard[] = [];
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private nextRing = 0;
  private shardMesh: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private dir = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    const pool = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      for (let i = 0; i < n; i++) m.setColorAt(i, WHITE);
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.shardMesh = pool(new THREE.TetrahedronGeometry(0.045), new THREE.MeshStandardMaterial({ roughness: 0.25, flatShading: true, envMapIntensity: 0.8 }), MAX_SHARDS);
    this.sparkMesh = pool(
      new THREE.BoxGeometry(0.014, 0.014, 1),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      MAX_SPARKS
    );
    const ringGeo = new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2);
    for (let i = 0; i < RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      scene.add(mesh);
      this.rings.push({ mesh, mat, p: new THREE.Vector3(), age: 9, size: 1 });
    }
    this.trails = new Trails(scene);
  }

  setTheme() {}

  clear() {
    this.shards = [];
    this.sparks = [];
    for (const r of this.rings) r.age = 9;
    this.trails.clear();
  }

  /** `rel` is a position relative to the floating origin. */
  shatter(rel: THREE.Vector3, color: THREE.Color, count: number, power: number) {
    const p = rel.clone().add(this.sp.O);
    const fwd = this.sp.speed;
    for (let i = 0; i < count && this.shards.length < MAX_SHARDS; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI * 0.45;
      const v = (1.4 + Math.random() * 2.6) * power;
      this.shards.push({
        p: p.clone(),
        // The pieces keep most of the ship's speed: they burst around it instead of flying into the camera.
        v: new THREE.Vector3(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + 1, Math.sin(a) * Math.cos(e) * v - fwd * 0.92),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16),
        life: 0.45 + Math.random() * 0.35,
        s: 0.6 + Math.random() * 0.9,
        c: color.clone().lerp(WHITE, 0.12),
      });
    }
  }

  spark(rel: THREE.Vector3, color: THREE.Color, count: number, power: number) {
    const p = rel.clone().add(this.sp.O);
    const fwd = this.sp.speed;
    for (let i = 0; i < count && this.sparks.length < MAX_SPARKS; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).normalize().multiplyScalar(power * (0.5 + Math.random()));
      v.z -= fwd * 0.8;
      const life = 0.22 + Math.random() * 0.26;
      this.sparks.push({ p: p.clone(), v, life, max: life, c: color.clone().lerp(WHITE, 0.25).multiplyScalar(1.6) });
    }
  }

  /** A ring of light that opens on the road around a caught gem. */
  ring(rel: THREE.Vector3, q: THREE.Quaternion, color: THREE.Color, size: number) {
    const r = this.rings[this.nextRing++ % RINGS];
    r.p.copy(rel).add(this.sp.O);
    r.mesh.quaternion.copy(q);
    r.mat.color.copy(color);
    r.age = 0;
    r.size = size;
  }

  update(dt: number) {
    const O = this.sp.O;
    const m = this.dummy;
    this.shards = this.shards.filter((p) => (p.life -= dt) > 0);
    this.shards.forEach((p, i) => {
      p.v.y -= 8 * dt;
      p.p.addScaledVector(p.v, dt);
      p.r.x += p.w.x * dt;
      p.r.y += p.w.y * dt;
      p.r.z += p.w.z * dt;
      m.position.copy(p.p).sub(O);
      m.rotation.copy(p.r);
      m.scale.setScalar(p.s * clamp(p.life / 0.3, 0, 1));
      m.updateMatrix();
      this.shardMesh.setMatrixAt(i, m.matrix);
      this.shardMesh.setColorAt(i, p.c);
    });
    this.shardMesh.count = this.shards.length;
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;

    const fwd = this.sp.speed * 0.8;
    this.sparks = this.sparks.filter((p) => (p.life -= dt) > 0);
    this.sparks.forEach((p, i) => {
      p.v.y -= 5 * dt;
      p.p.addScaledVector(p.v, dt);
      const a = p.life / p.max;
      // Stretched along the way it flies, as seen from the ship.
      this.dir.copy(p.v);
      this.dir.z += fwd;
      const len = this.dir.length();
      m.position.copy(p.p).sub(O);
      m.quaternion.setFromUnitVectors(Z, this.dir.divideScalar(Math.max(0.001, len)));
      m.scale.set(a, a, 0.03 + len * 0.045 * a);
      m.updateMatrix();
      this.sparkMesh.setMatrixAt(i, m.matrix);
      this.sparkMesh.setColorAt(i, this.col.copy(p.c).multiplyScalar(a));
    });
    this.sparkMesh.count = this.sparks.length;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    for (const r of this.rings) {
      r.age += dt;
      const k = r.age / 0.5;
      r.mesh.visible = k < 1;
      if (k >= 1) continue;
      r.p.z -= this.sp.speed * 0.8 * dt;
      const o = 1 - (1 - k) * (1 - k) * (1 - k);
      r.mesh.position.copy(r.p).sub(O);
      r.mesh.scale.setScalar(r.size * (0.35 + 0.65 * o));
      r.mat.opacity = (1 - k) * (1 - k) * 0.9;
    }
  }
}
