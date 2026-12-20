/**
 * What the road events add to the scene: the tunnel's rings, lit by the beat, and the light
 * streaks that fly past in a speed rush. The glide and the corkscrew need nothing extra:
 * they are in the road's shape.
 */
import * as THREE from 'three';
import type { Note } from '../game/state';
import { clamp } from '../game/config';
import { fresh, type Part, type Space } from './space';
import type { Theme } from './themes';

const RINGS = 44;
const RING_GAP = 1.8;
const STREAKS = 70;
const STREAK_SPAN = 80;

export class RoadEvents implements Part {
  private rings: THREE.Mesh[] = [];
  private ringMats: THREE.MeshStandardMaterial[] = [];
  private streaks: { mesh: THREE.Mesh; d: number; lat: number; up: number }[] = [];
  private streakMats: THREE.MeshBasicMaterial[] = [];
  private lanes: THREE.Color[] = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  private kick = 0;
  private kickC = 0;
  private s = fresh();

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    // Hexagonal rings around the road, a bit wider than the road and the upper level.
    const ringGeo = new THREE.TorusGeometry(2.45, 0.07, 4, 6).rotateZ(Math.PI / 6);
    for (let i = 0; i < RINGS; i++) {
      const m = new THREE.MeshStandardMaterial({ color: 0x0c0c14, metalness: 0.5, roughness: 0.4, flatShading: true });
      const ring = new THREE.Mesh(ringGeo, m);
      ring.visible = false;
      scene.add(ring);
      this.rings.push(ring);
      this.ringMats.push(m);
    }
    const streakGeo = new THREE.BoxGeometry(0.035, 0.035, 4);
    for (let i = 0; i < 3; i++) {
      this.streakMats.push(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    }
    for (let i = 0; i < STREAKS; i++) {
      const mesh = new THREE.Mesh(streakGeo, this.streakMats[i % 3]);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      const side = i % 2 ? 1 : -1;
      this.streaks.push({ mesh, d: Math.random() * STREAK_SPAN, lat: side * (2.4 + Math.random() * 6), up: -1.5 + Math.random() * 6 });
    }
  }

  setTheme(t: Theme) {
    for (let i = 0; i < 3; i++) {
      this.lanes[i].set(t.lanes[i]);
      this.streakMats[i].color.set(t.lanes[i]);
    }
  }

  /** Bass beats light the tunnel. */
  onBeat(n: Note) {
    if (n.band !== 0) return;
    this.kick = 1;
    this.kickC = n.c;
  }

  update(dt: number) {
    const { sp } = this;
    const lk = sp.lights;
    this.kick = Math.max(0, this.kick - dt * 2.6);

    // Tunnel rings stand still on the road every RING_GAP; the beat runs through them as a wave.
    const first = Math.floor((sp.dNow - 4) / RING_GAP) + 1;
    const range = sp.far;
    for (let i = 0; i < RINGS; i++) {
      const ring = this.rings[i];
      const k = first + i;
      const d = k * RING_GAP;
      sp.atD(d, this.s);
      const tn = this.s.tn;
      const appear = clamp((sp.dNow + range - d) / 6, 0, 1);
      ring.visible = tn > 0.02 && appear > 0 && this.s.gp < 0.5;
      if (!ring.visible) continue;
      sp.place(this.s, 0, 0.85, ring.position);
      sp.orient(this.s, ring.quaternion);
      const sc = (0.4 + 0.6 * tn) * (0.5 + 0.5 * appear);
      ring.scale.set(sc, sc, 1);
      const m = this.ringMats[i];
      const wave = Math.max(0, 1 - Math.abs((d - sp.dNow) / range - (1 - this.kick)) * 4);
      m.emissive.copy(this.lanes[(k + this.kickC) % 3]).multiplyScalar((0.18 + this.kick * 0.5 + wave * 1.6) * Math.max(lk, 0.3) * tn);
    }

    // Rush: streaks of light around the road, coming faster the faster the road is.
    const rs = sp.atD(sp.dNow, this.s).rs;
    const op = rs * 0.75 * Math.max(lk, 0.4);
    for (const m of this.streakMats) m.opacity = op;
    for (const st of this.streaks) {
      if (st.d < sp.dNow - 6) st.d = sp.dNow + STREAK_SPAN * (0.3 + Math.random() * 0.7);
      else if (st.d > sp.dNow + STREAK_SPAN) st.d = sp.dNow + Math.random() * STREAK_SPAN;
      st.mesh.visible = op > 0.01;
      if (!st.mesh.visible) continue;
      sp.atD(st.d, this.s);
      sp.ground(this.s);
      sp.place(this.s, st.lat, st.up, st.mesh.position);
      sp.orient(this.s, st.mesh.quaternion);
      st.mesh.scale.z = 1 + rs * 1.5;
    }
  }
}
