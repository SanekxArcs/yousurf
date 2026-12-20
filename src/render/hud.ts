/**
 * The scoreboard lives in the world: two glass plates that fly along beside the ship,
 * the score on the left and the multiplier with the combo on the right.
 * (The combo meter itself is on the ship's wings, see world.ts.)
 */
import * as THREE from 'three';
import { HALF_W, damp, lerp } from '../game/config';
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

const W = 512;
const H = 256;
const PLATE_W = 1.5;
const PLATE_H = 0.75;
export const DISPLAY_FONT = 'Bahnschrift, "DIN Alternate", "Segoe UI", Arial, sans-serif';

function plate() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PLATE_W, PLATE_H),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  mesh.renderOrder = 5;
  return { canvas, ctx: canvas.getContext('2d')!, tex, mesh };
}

/** A rounded glass plate with a colored edge on the side that faces the road. */
function backdrop(g: CanvasRenderingContext2D, edge: string, edgeOnRight: boolean) {
  g.clearRect(0, 0, W, H);
  g.beginPath();
  g.roundRect(4, 4, W - 8, H - 8, 26);
  g.fillStyle = 'rgba(9, 9, 18, 0.62)';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  g.stroke();
  g.fillStyle = edge;
  g.beginPath();
  g.roundRect(edgeOnRight ? W - 18 : 10, 34, 8, H - 68, 4);
  g.fill();
}

export class Hud3D implements Part {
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

    // Left: the score, and the best for this song under it.
    let g = this.left.ctx;
    backdrop(g, t.lanes[0], true);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'right';
    g.fillStyle = 'rgba(243, 240, 250, 0.6)';
    g.font = `500 30px ${DISPLAY_FONT}`;
    g.fillText('Score', W - 42, 62);
    g.fillStyle = '#f3f0fa';
    const score = d.score.toLocaleString('en-US');
    g.font = `700 ${score.length > 7 ? 92 : 112}px ${DISPLAY_FONT}`;
    g.fillText(score, W - 42, 168);
    if (d.best) {
      g.fillStyle = 'rgba(243, 240, 250, 0.6)';
      g.font = `500 30px ${DISPLAY_FONT}`;
      g.fillText(`Best ${d.best.toLocaleString('en-US')}`, W - 42, 218);
    }
    this.left.tex.needsUpdate = true;

    // Right: the multiplier in the color of the last gem, then combo and accuracy.
    g = this.right.ctx;
    backdrop(g, t.lanes[2], false);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = hot;
    g.font = `700 132px ${DISPLAY_FONT}`;
    g.fillText(`×${d.mult}`, 42, 162);
    const x = 42 + g.measureText(`×${d.mult}`).width + 26;
    g.fillStyle = '#f3f0fa';
    g.font = `700 64px ${DISPLAY_FONT}`;
    g.fillText(String(d.combo), x, 112);
    g.fillStyle = 'rgba(243, 240, 250, 0.6)';
    g.font = `500 30px ${DISPLAY_FONT}`;
    g.fillText('combo', x, 152);
    g.fillText(`Accuracy ${d.acc}%`, 42, 218);
    this.right.tex.needsUpdate = true;
  }

  update(dt: number, idle: boolean) {
    const { sp } = this;
    const want = this.data.visible && !idle ? 1 : 0;
    this.show = lerp(this.show, want, damp(6, dt));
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
      sp.place(this.s, side * (HALF_W + 0.5 + PLATE_W / 2), 0.66, p.mesh.position);
      p.mesh.quaternion.copy(this.q).multiply(this.turn.setFromEuler(this.e.set(-0.1, -side * 0.42, 0, 'YXZ')));
      p.mesh.scale.setScalar(grow * (1 + (side < 0 ? this.bump * 0.05 : 0)));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, this.show);
    }
  }
}
