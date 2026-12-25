/**
 * The scoreboard lives in the world: two glass plates that fly along beside the ship,
 * the score on the left and the multiplier with the combo on the right.
 * (The combo meter itself is on the ship's wings, see world.ts.)
 */
import * as THREE from 'three';
import { HALF_W, damp, lerp } from '../game/config';
import { DISPLAY_FONT, onFont } from '../ui/font';
import { easeOutBack } from './assets';
import { fresh, type Part, type Space } from './space';
import type { Theme } from './themes';

export interface HudData {
  visible: boolean;
  score: number;
  best: number;
  mult: number;
  combo: number;
  /** Accuracy in percent. */
  acc: number;
}

const W = 640;
const H = 320;
const PLATE_W = 1.9;
const PLATE_H = 0.95;

function plate() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // Nothing in the scenery may cover the numbers: they are drawn last, over everything.
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PLATE_W, PLATE_H),
    new THREE.MeshBasicMaterial({ map: tex, color: 0xe4e4e4, transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide, toneMapped: false })
  );
  mesh.renderOrder = 20;
  return { canvas, ctx: canvas.getContext('2d')!, tex, mesh };
}

/** No box behind the numbers: a soft shadow keeps them readable over any sky. */
function clean(g: CanvasRenderingContext2D, dark: boolean) {
  g.shadowColor = 'transparent';
  g.clearRect(0, 0, W, H);
  g.shadowColor = dark ? 'rgba(255, 255, 255, 0.9)' : 'rgba(6, 10, 28, 0.85)';
  g.shadowBlur = 22;
  g.shadowOffsetY = dark ? 0 : 3;
}

/** Text drawn twice: the second pass makes the shadow dense enough for bright worlds. */
function print(g: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, fill: string) {
  g.font = font;
  g.fillStyle = fill;
  g.fillText(text, x, y);
  g.fillText(text, x, y);
}

export class Hud3D implements Part {
  /** A narrow picture: no room beside the road, so the plates fly above it. */
  above = false;
  /** The portal's sign is in sight. Plates above the road would cover the next song's name, so they step aside. */
  sign = false;
  private left = plate();
  private right = plate();
  private data: HudData = { visible: false, score: 0, best: 0, mult: 1, combo: 0, acc: 100 };
  private drawn = '';
  private show = 0;
  private bump = 0;
  private s = fresh();
  private q = new THREE.Quaternion();
  private turn = new THREE.Quaternion();
  private e = new THREE.Euler();

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    scene.add(this.left.mesh, this.right.mesh);
    this.left.mesh.visible = this.right.mesh.visible = false;
    onFont(() => (this.drawn = ''));
  }

  setTheme(_t: Theme) {
    this.drawn = '';
  }

  set(d: HudData) {
    if (d.score > this.data.score) this.bump = 1;
    this.data = d;
  }

  private draw() {
    const d = this.data;
    const t = this.sp.theme;
    const hot = t.lanes[this.sp.state.glowC] || t.lanes[1];
    const key = `${d.score}|${d.best}|${d.mult}|${d.combo}|${d.acc}|${hot}|${t.id}`;
    if (key === this.drawn) return;
    this.drawn = key;

    // Left: the score, and how far it is from the best for this song.
    const ink = t.ink;
    const quiet = `${ink}d8`;
    const small = `500 27px ${DISPLAY_FONT}`;
    let g = this.left.ctx;
    clean(g, ink !== '#ffffff');
    g.textBaseline = 'alphabetic';
    g.textAlign = 'right';
    const score = d.score.toLocaleString('en-US');
    print(g, score, W - 24, 158, `800 ${score.length > 6 ? 84 : 104}px ${DISPLAY_FONT}`, ink);
    const ahead = d.best > 0 && d.score > d.best;
    print(g, ahead ? 'New best' : d.best ? `Best ${d.best.toLocaleString('en-US')}` : 'Score', W - 24, 210, small, ahead ? t.lanes[2] : quiet);
    if (d.best && !ahead) {
      // A thin line fills towards the best.
      const w = 250;
      g.fillStyle = `${ink}50`;
      g.fillRect(W - 24 - w, 234, w, 6);
      g.fillStyle = ink;
      g.fillRect(W - 24 - w * Math.min(1, d.score / d.best), 234, w * Math.min(1, d.score / d.best), 6);
    }
    this.left.tex.needsUpdate = true;

    // Right: the multiplier inside a gauge of ten steps to the next one, then the combo and the accuracy.
    g = this.right.ctx;
    clean(g, ink !== '#ffffff');
    g.textBaseline = 'alphabetic';
    const cx = 128;
    const cy = 134;
    const lit = d.mult >= 8 ? 10 : d.combo % 10;
    g.lineWidth = 13;
    for (let i = 0; i < 10; i++) {
      const a0 = -Math.PI / 2 + (i / 10) * Math.PI * 2 + 0.06;
      g.beginPath();
      g.arc(cx, cy, 98, a0, a0 + Math.PI / 5 - 0.12);
      g.strokeStyle = i < lit ? hot : `${ink}48`;
      g.stroke();
    }
    g.textAlign = 'center';
    print(g, `×${d.mult}`, cx, cy + 27, `800 74px ${DISPLAY_FONT}`, ink);
    g.textAlign = 'left';
    print(g, String(d.combo), 256, 150, `800 ${d.combo > 999 ? 70 : 88}px ${DISPLAY_FONT}`, ink);
    print(g, 'combo', 258, 192, small, quiet);
    print(g, `${d.acc}% caught`, 34, 292, small, quiet);
    this.right.tex.needsUpdate = true;
  }

  update(dt: number, idle: boolean) {
    const { sp } = this;
    const want = this.data.visible && !idle && !(this.above && this.sign) ? 1 : 0;
    // Nothing moves while paused, so there the plates go at once.
    this.show = dt ? lerp(this.show, want, damp(6, dt)) : want;
    this.bump = Math.max(0, this.bump - dt * 5);
    const on = this.show > 0.01;
    this.left.mesh.visible = this.right.mesh.visible = on;
    if (!on) return;
    this.draw();

    // A little ahead of the ship, just outside the curbs, turned in towards the camera.
    sp.atD(sp.dNow + 0.9, this.s);
    sp.orient(this.s, this.q);
    const grow = easeOutBack(Math.min(1, this.show));
    for (const side of [-1, 1]) {
      const p = side < 0 ? this.left : this.right;
      if (this.above) sp.place(this.s, side * 0.95, 2.5, p.mesh.position);
      else sp.place(this.s, side * (HALF_W + 0.42 + PLATE_W / 2), 0.7, p.mesh.position);
      p.mesh.quaternion.copy(this.q).multiply(this.turn.setFromEuler(this.e.set(-0.1, -side * 0.42, 0, 'YXZ')));
      p.mesh.scale.setScalar(grow * (1 + (side < 0 ? this.bump * 0.06 : 0)));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, this.show);
    }
  }
}
