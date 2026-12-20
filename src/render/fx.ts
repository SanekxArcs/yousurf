/** Hit effects: tumbling glass shards and sparks. Simulated in absolute coordinates, drawn relative to the floating origin. */
import * as THREE from 'three';
import { clamp } from '../game/config';
import { radialTexture } from './assets';
import type { Part, Space } from './space';

const MAX_SHARDS = 360;
const MAX_SPARKS = 600;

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

const WHITE = new THREE.Color('#ffffff');

export class Fx implements Part {
  private shards: Shard[] = [];
  private sparks: Spark[] = [];
  private shardMesh: THREE.InstancedMesh;
  private sparkGeo = new THREE.BufferGeometry();
  private sparkPos = new Float32Array(MAX_SPARKS * 3);
  private sparkCol = new Float32Array(MAX_SPARKS * 3);
  private dummy = new THREE.Object3D();

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    this.shardMesh = new THREE.InstancedMesh(
      new THREE.TetrahedronGeometry(0.05),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, envMapIntensity: 2.2, clearcoat: 1 }),
      MAX_SHARDS
    );
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shardMesh.setColorAt(i, WHITE);
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
    }
    scene.add(this.shardMesh);

    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setDrawRange(0, 0);
    const pts = new THREE.Points(
      this.sparkGeo,
      new THREE.PointsMaterial({ size: 0.16, map: radialTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    pts.frustumCulled = false;
    scene.add(pts);
  }

  setTheme() {}

  clear() {
    this.shards = [];
    this.sparks = [];
  }

  /** `rel` is a position relative to the floating origin. */
  shatter(rel: THREE.Vector3, color: THREE.Color, count: number, power: number) {
    const p = rel.clone().add(this.sp.O);
    const fwd = this.sp.speed;
    for (let i = 0; i < count && this.shards.length < MAX_SHARDS; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.3) * Math.PI * 0.8;
      const v = (2 + Math.random() * 4) * power;
      this.shards.push({
        p: p.clone(),
        // Shards keep a little of the forward motion, so they fly past the ship.
        v: new THREE.Vector3(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + 2, Math.sin(a) * Math.cos(e) * v - fwd * 0.2),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18),
        life: 0.7 + Math.random() * 0.5,
        s: 0.5 + Math.random() * 0.8,
        c: color.clone().lerp(WHITE, 0.35),
      });
    }
  }

  spark(rel: THREE.Vector3, color: THREE.Color, count: number, power: number) {
    const p = rel.clone().add(this.sp.O);
    for (let i = 0; i < count && this.sparks.length < MAX_SPARKS; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(power * (0.5 + Math.random()));
      this.sparks.push({ p: p.clone(), v, life: 0.5 + Math.random() * 0.3, max: 0.8, c: color.clone().multiplyScalar(1.5) });
    }
  }

  update(dt: number) {
    const O = this.sp.O;
    const m = this.dummy;
    let i = 0;
    this.shards = this.shards.filter((p) => (p.life -= dt) > 0);
    for (const p of this.shards) {
      p.v.y -= 9 * dt;
      p.v.multiplyScalar(1 - 1.2 * dt);
      p.p.addScaledVector(p.v, dt);
      p.r.x += p.w.x * dt;
      p.r.y += p.w.y * dt;
      p.r.z += p.w.z * dt;
      m.position.copy(p.p).sub(O);
      m.rotation.copy(p.r);
      m.scale.setScalar(p.s * clamp(p.life / 0.4, 0, 1));
      m.updateMatrix();
      this.shardMesh.setMatrixAt(i, m.matrix);
      this.shardMesh.setColorAt(i, p.c);
      i++;
    }
    m.scale.setScalar(0);
    m.updateMatrix();
    for (; i < MAX_SHARDS; i++) this.shardMesh.setMatrixAt(i, m.matrix);
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;

    this.sparks = this.sparks.filter((p) => (p.life -= dt) > 0);
    let j = 0;
    for (const p of this.sparks) {
      p.v.y -= 3 * dt;
      p.p.addScaledVector(p.v, dt);
      const a = clamp(p.life / p.max, 0, 1);
      this.sparkPos[j * 3] = p.p.x - O.x;
      this.sparkPos[j * 3 + 1] = p.p.y - O.y;
      this.sparkPos[j * 3 + 2] = p.p.z - O.z;
      this.sparkCol[j * 3] = p.c.r * a;
      this.sparkCol[j * 3 + 1] = p.c.g * a;
      this.sparkCol[j * 3 + 2] = p.c.b * a;
      j++;
    }
    this.sparkGeo.setDrawRange(0, j);
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.sparkGeo.attributes.color.needsUpdate = true;
  }
}
