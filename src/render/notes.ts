/**
 * Notes on the road: faceted gems (one shape per color) with an orbiting ring, and solid barriers.
 * Views are pooled; every one is glued to the road's slope and bend.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR_Y, ORB_Y, clamp, damp, lerp } from '../game/config';
import { hazy } from './air';
import { easeOutBack, radialTexture } from './assets';
import { fresh, type Part, type Space, col } from './space';
import type { Theme } from './themes';

const L = 3; // seconds a note travels (the audio lookahead)

interface GemView {
  group: THREE.Group;
  gem: THREE.Mesh;
  halo: THREE.Mesh;
  stem: THREE.Mesh;
  base: THREE.Mesh;
  shadow: THREE.Mesh;
  /** Glide height it is drawn at: eases to the road's, so gems glide down when a landing is planned. */
  lf: number;
}

export class Notes implements Part {
  private gemPool: GemView[] = [];
  private gatePool: THREE.Group[] = [];
  private gems = new Map<number, GemView>();
  private gates = new Map<number, THREE.Group>();

  private gemMats: THREE.MeshPhysicalMaterial[] = [];
  private trimMats: THREE.MeshStandardMaterial[] = [];
  /** The light each gem throws on the road under it. */
  private poolMats: THREE.MeshBasicMaterial[] = [];
  private gateBodyMat = new THREE.MeshStandardMaterial({ color: 0x23252f, metalness: 0.7, roughness: 0.4, flatShading: true });
  private gateTrimMat = new THREE.MeshBasicMaterial();

  // A diamond, a cube standing on its corner and a faceted ball: you can tell the lane by the silhouette alone.
  private gemGeos = [
    new THREE.OctahedronGeometry(0.32).scale(1, 1.32, 1),
    new THREE.BoxGeometry(0.42, 0.42, 0.42).rotateZ(Math.PI / 4).rotateX(Math.atan(Math.SQRT1_2)),
    new THREE.IcosahedronGeometry(0.33, 0),
  ];
  private haloGeo = new THREE.TorusGeometry(0.49, 0.011, 6, 56);
  private stemGeo = new THREE.CylinderGeometry(0.012, 0.022, 1, 6).translate(0, 0.5, 0);
  private baseGeo = new THREE.TorusGeometry(0.3, 0.02, 6, 40).rotateX(Math.PI / 2);
  private shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private gateBodyGeo = new THREE.BoxGeometry(0.9, 0.56, 0.2).translate(0, 0.33, 0);
  private gateTrimGeo = mergeGeometries([
    new THREE.BoxGeometry(0.96, 0.07, 0.25).translate(0, 0.645, 0),
    new THREE.BoxGeometry(0.96, 0.05, 0.25).translate(0, 0.025, 0),
  ])!;
  private s = fresh();

  constructor(
    private sp: Space,
    private scene: THREE.Scene
  ) {
    for (let i = 0; i < 3; i++) {
      // Polished stone: flat facets catch the sun and the sky, a little inner light keeps the color readable in shadow.
      this.gemMats.push(
        hazy(new THREE.MeshPhysicalMaterial({ roughness: 0.24, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.06, flatShading: true, envMapIntensity: 0.9 }), true)
      );
      this.trimMats.push(new THREE.MeshStandardMaterial({ color: 0xf2f4ff, metalness: 0.9, roughness: 0.25 }));
    }
    const soft = radialTexture();
    for (let i = 0; i < 3; i++) this.poolMats.push(new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.55, blending: THREE.AdditiveBlending }));
  }

  setTheme(t: Theme) {
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Color(t.lanes[i]);
      this.gemMats[i].color.copy(c);
      this.gemMats[i].emissive.copy(c).multiplyScalar(0.3);
      this.poolMats[i].color.copy(c);
      this.trimMats[i].emissive.copy(c).multiplyScalar(0.45);
    }
    this.gateTrimMat.color.copy(col(t.gate, 1.5));
  }

  clear() {
    for (const v of this.gems.values()) this.releaseGem(v);
    for (const g of this.gates.values()) this.releaseGate(g);
    this.gems.clear();
    this.gates.clear();
  }

  private takeGem(): GemView {
    const v = this.gemPool.pop();
    if (v) {
      v.group.visible = true;
      return v;
    }
    const group = new THREE.Group();
    const gem = new THREE.Mesh(this.gemGeos[0], this.gemMats[0]);
    const halo = new THREE.Mesh(this.haloGeo, this.trimMats[0]);
    const stem = new THREE.Mesh(this.stemGeo, this.trimMats[0]);
    const base = new THREE.Mesh(this.baseGeo, this.gemMats[0]);
    const shadow = new THREE.Mesh(this.shadowGeo, this.poolMats[0]);
    // The ring is tilted first and then turns around the gem, like a little orbit.
    halo.rotation.order = 'YXZ';
    base.position.y = 0.04;
    shadow.position.y = 0.015;
    shadow.renderOrder = 2;
    gem.castShadow = true;
    group.add(gem, halo, stem, base, shadow);
    this.scene.add(group);
    return { group, gem, halo, stem, base, shadow, lf: -1 };
  }

  private releaseGem(v: GemView) {
    v.group.visible = false;
    this.gemPool.push(v);
  }

  private takeGate(): THREE.Group {
    const g = this.gatePool.pop();
    if (g) {
      g.visible = true;
      return g;
    }
    const group = new THREE.Group();
    const wall = new THREE.Mesh(this.gateBodyGeo, this.gateBodyMat);
    wall.castShadow = true;
    group.add(wall, new THREE.Mesh(this.gateTrimGeo, this.gateTrimMat));
    this.scene.add(group);
    return group;
  }

  private releaseGate(g: THREE.Group) {
    g.visible = false;
    this.gatePool.push(g);
  }

  update(dt = 0) {
    const { sp } = this;
    const st = sp.state;
    const now = st.now;
    const lv = [st.lvl.low, st.lvl.mid, st.lvl.high];
    const seen = new Set<number>();
    for (const n of st.notes) {
      if (n.dead || n.state === 1 || n.state === 3 || n.t < now - 0.25) continue;
      seen.add(n.id);
      // Grow in with a little overshoot as the note appears at the far end of the road.
      const age = L - (n.t - now);
      const grow = age < 0.55 ? Math.max(0, easeOutBack(clamp(age / 0.55, 0, 1))) : 1;
      // Passed notes shrink away instead of flying into the camera.
      const pass = n.t < now ? clamp(1 - (now - n.t) / 0.25, 0, 1) : 1;
      const s = sp.atT(n.t, this.s);
      if (n.kind === 'orb') {
        let v = this.gems.get(n.id);
        if (!v) {
          v = this.takeGem();
          v.lf = -1;
          this.gems.set(n.id, v);
        }
        v.lf = v.lf < 0 ? s.lf : lerp(v.lf, s.lf, damp(7, dt));
        s.h += v.lf - s.lf;
        const y = ORB_Y + (n.air ? AIR_Y : 0);
        sp.place(s, n.lane - 1, 0, v.group.position);
        sp.orient(s, v.group.quaternion);
        // A missed gem sinks into the road as a whole, stem and base included.
        v.group.scale.setScalar(Math.max(0.001, pass));
        const k = Math.max(0.001, grow) * (1 + lv[n.band] * 0.12);
        const spin = sp.time * 1.3 + n.id * 1.7;
        v.gem.geometry = this.gemGeos[n.c];
        v.gem.material = this.gemMats[n.c];
        v.gem.position.y = y + Math.sin(sp.time * 2.2 + n.id) * 0.03;
        v.gem.rotation.y = spin;
        v.gem.scale.setScalar(k);
        // The orbit ring marks the floating gems only: on the road the gem itself is enough.
        v.halo.visible = n.air;
        v.halo.material = this.trimMats[n.c];
        v.halo.position.y = v.gem.position.y;
        v.halo.rotation.set(Math.PI / 2 - 0.42, -spin * 0.8, 0);
        v.halo.scale.setScalar(k);
        // Floating gems stand on a thin mast with a ring on the road that marks the lane.
        v.stem.visible = v.base.visible = n.air;
        if (n.air) {
          v.stem.material = this.trimMats[n.c];
          v.stem.scale.set(k, y - 0.36, k);
          v.base.material = this.gemMats[n.c];
          v.base.scale.setScalar(k);
        }
        v.shadow.material = this.poolMats[n.c];
        v.shadow.scale.setScalar(k * (n.air ? 1.1 : 1.7));
        v.shadow.visible = s.gp < 0.5;
      } else {
        let g = this.gates.get(n.id);
        if (!g) {
          g = this.takeGate();
          this.gates.set(n.id, g);
        }
        const k = Math.max(0.001, grow * pass);
        sp.place(s, n.lane - 1, 0, g.position);
        sp.orient(s, g.quaternion);
        g.scale.set(k, k, 1);
      }
    }
    for (const [id, v] of this.gems) {
      if (!seen.has(id)) {
        this.releaseGem(v);
        this.gems.delete(id);
      }
    }
    for (const [id, g] of this.gates) {
      if (!seen.has(id)) {
        this.releaseGate(g);
        this.gates.delete(id);
      }
    }
  }
}
