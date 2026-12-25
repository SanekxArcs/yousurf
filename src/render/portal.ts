/**
 * The portal between songs: a ring across the road with a veil in the colors of the world
 * behind it, and a banner with the cover and the name of the song that starts there.
 * When the song that ends can be rated, the left side of the veil is a like and the right side a dislike,
 * and arrows on the outer lanes lead there.
 */
import * as THREE from 'three';
import { CAM_BACK, RATE_COLORS, RATE_T, clamp, damp, lerp } from '../game/config';
import { easeOutBack } from './assets';
import { hazy } from './air';
import { DISPLAY_FONT, onFont } from '../ui/font';
import { NOISE, TONE, fresh, type Part, type Space, glsl } from './space';
import type { Theme } from './themes';
import { THUMB } from '../ui/thumb';

export interface SongSign {
  title: string;
  artist: string;
  art: string;
}

const RADIUS = 3.3;
const CENTER_Y = 1.7;
const SIGN_W = 1024;
const SIGN_H = 300;
const ARROWS = 7; // on each outer lane

/** A small white drawing as a texture; the material gives it its color. */
function stamp(draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  draw(g);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class Portal implements Part {
  private group = new THREE.Group();
  private ringMat = hazy(new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.45, flatShading: true }));
  private veilMat: THREE.ShaderMaterial;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private sign: THREE.Mesh;
  /** Road time of the portal; NaN = none. */
  private t = NaN;
  private song: SongSign | null = null;
  private art: HTMLImageElement | null = null;
  private s = fresh();
  private rate = false;
  /** How far each side is chosen, 0..1: like, dislike. */
  private pick = [0, 0];
  private thumbs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private arrows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[][] = [];

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.15, 6, 72), this.ringMat);
    ring.position.y = CENTER_Y;

    this.veilMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTop: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uHor: { value: new THREE.Color() },
        uA: { value: new THREE.Color() },
        uRate: { value: 0 },
        uPick: { value: new THREE.Vector2() },
        uLike: { value: new THREE.Color(RATE_COLORS[0]) },
        uDis: { value: new THREE.Color(RATE_COLORS[1]) },
      },
      vertexShader: glsl`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: glsl`
        uniform float uTime;
        uniform vec3 uTop, uMid, uHor, uA, uLike, uDis;
        uniform float uRate;
        uniform vec2 uPick;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          // A slow whirl of the next world's sky, thin in the middle so the road behind stays readable.
          float a = atan(p.y, p.x) + r * 2.6 - uTime * 0.7;
          float swirl = fbm(vec2(cos(a), sin(a)) * 1.6 + r * 3.0 - uTime * 0.25);
          vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.55, r));
          c = mix(c, uTop, smoothstep(0.5, 1.0, r));
          c += uA * smoothstep(0.55, 0.9, swirl) * 0.7;
          float alpha = (0.22 + 0.5 * smoothstep(0.25, 1.0, r)) * (0.65 + 0.35 * swirl);
          c *= 1.25;
          if (uRate > 0.5) {
            // The edges of the middle lane split the veil in three.
            float edge = 0.5 / 3.3;
            bool left = p.x < 0.0;
            float side = smoothstep(edge - 0.01, edge + 0.01, abs(p.x));
            float on = left ? uPick.x : uPick.y;
            float off = left ? uPick.y : uPick.x;
            vec3 tint = left ? uLike : uDis;
            c = mix(c, tint * (0.55 + 0.5 * swirl + on * 0.5), side * 0.85);
            alpha = mix(alpha * 0.8, (0.42 + 0.2 * swirl + on * 0.3) * (1.0 - off * 0.55), side);
            float line = smoothstep(0.022, 0.0, abs(abs(p.x) - edge));
            c = mix(c, vec3(1.3), line * 0.8);
            alpha = max(alpha, line * 0.75);
          }
          gl_FragColor = vec4(c, alpha);
          ${TONE}
        }`,
    });
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(RADIUS * 2, RADIUS * 2), this.veilMat);
    veil.position.y = CENTER_Y;
    veil.renderOrder = 4;

    this.canvas.width = SIGN_W;
    this.canvas.height = SIGN_H;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.1, (4.1 * SIGN_H) / SIGN_W),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false })
    );
    this.sign.position.set(0, CENTER_Y + 2.05, 0.05);
    this.sign.renderOrder = 5;

    const thumb = stamp((g) => {
      g.scale(256 / 24, 256 / 24);
      g.fillStyle = '#fff';
      g.fill(new Path2D(THUMB));
    });
    const arrow = stamp((g) => {
      g.strokeStyle = '#fff';
      g.lineWidth = 44;
      g.lineJoin = g.lineCap = 'round';
      g.stroke(new Path2D('M40 180L128 92L216 180'));
    });
    const flat = new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: thumb, transparent: true, depthWrite: false }));
      if (i) m.rotation.z = Math.PI;
      m.position.set(i ? 1.55 : -1.55, 1.75, 0.08);
      m.renderOrder = 5;
      this.thumbs.push(m);
      this.group.add(m);
      const row: (typeof this.arrows)[number] = [];
      for (let k = 0; k < ARROWS; k++) {
        const a = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: arrow, color: RATE_COLORS[i], transparent: true, depthWrite: false }));
        a.visible = false;
        a.renderOrder = 3;
        row.push(a);
        scene.add(a);
      }
      this.arrows.push(row);
    }

    onFont(() => this.paint());
    this.group.add(ring, veil, this.sign);
    this.group.visible = false;
    scene.add(this.group);
  }

  setTheme(t: Theme) {
    this.ringMat.color.set(t.rock).lerp(new THREE.Color(t.lanes[1]), 0.35);
  }

  /** Puts a portal on the road at time `t`. `next` is the world behind it; `rate` offers a like and a dislike. */
  open(t: number, song: SongSign | null, next: Theme, rate: boolean) {
    this.t = t;
    this.rate = rate;
    this.pick = [0, 0];
    for (const m of this.thumbs) m.visible = rate;
    this.veilMat.uniforms.uRate.value = rate ? 1 : 0;
    const u = this.veilMat.uniforms;
    u.uTop.value.set(next.sky.top);
    u.uMid.value.set(next.sky.mid);
    u.uHor.value.set(next.sky.hor);
    u.uA.value.set(next.sky.glow);
    this.ringMat.emissive.set(next.sky.glow).multiplyScalar(0.7);
    this.song = song;
    this.art = null;
    this.paint();
    if (song?.art) {
      const img = new Image();
      // The cover goes into a WebGL texture, which takes only images served with CORS headers.
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.song !== song) return;
        this.art = img;
        this.paint();
      };
      img.src = song.art;
    }
  }

  /** The banner with the next song is on screen. */
  get signShown() {
    return this.group.visible && this.sign.visible;
  }

  close() {
    this.t = NaN;
    this.group.visible = false;
    this.hideArrows();
  }

  private hideArrows() {
    for (const row of this.arrows) for (const a of row) a.visible = false;
  }

  /** Lights up the side the ship is heading for. After the portal the choice stays as it was made. */
  private updateRate(dt: number) {
    const { sp } = this;
    const st = sp.state;
    if (st.now < this.t) {
      const side = st.side();
      this.pick = this.pick.map((v, i) => lerp(v, side === (i ? 1 : -1) ? 1 : 0, damp(14, dt)));
    }
    this.veilMat.uniforms.uPick.value.set(this.pick[0], this.pick[1]);
    this.thumbs.forEach((m, i) => {
      const on = this.pick[i];
      const off = this.pick[1 - i];
      m.scale.setScalar((1.25 + on * 0.45 - off * 0.2) * (1 + st.pulse * 0.04));
      m.material.opacity = 1 - off * 0.6;
    });
    this.arrows.forEach((row, i) => {
      const on = this.pick[i];
      const off = this.pick[1 - i];
      row.forEach((a, k) => {
        const t = this.t - (RATE_T * (k + 0.6)) / ARROWS;
        const ahead = sp.atT(t, this.s).d - sp.dNow;
        const seen = clamp((sp.far - ahead) / 6, 0, 1);
        a.visible = seen > 0 && ahead > -CAM_BACK;
        if (!a.visible) return;
        sp.place(this.s, i ? 1 : -1, 0.035, a.position);
        sp.orient(this.s, a.quaternion);
        // A light runs along the arrows towards the portal.
        const run = 0.5 + 0.5 * Math.sin(sp.time * 9 + k * 1.1);
        a.material.opacity = seen * (0.45 + 0.3 * run + on * 0.25) * (1 - off * 0.6);
      });
    });
  }

  private paint() {
    const g = this.canvas.getContext('2d')!;
    const song = this.song;
    g.clearRect(0, 0, SIGN_W, SIGN_H);
    this.sign.visible = !!song;
    if (!song) return;
    g.beginPath();
    g.roundRect(4, 4, SIGN_W - 8, SIGN_H - 8, 30);
    g.fillStyle = 'rgba(10, 13, 28, 0.82)';
    g.fill();
    const size = SIGN_H - 60;
    let x = 44;
    if (this.art) {
      g.save();
      g.beginPath();
      g.roundRect(30, 30, size, size, 18);
      g.clip();
      try {
        g.drawImage(this.art, 30, 30, size, size);
      } catch {
        // A broken image: the banner works without the cover.
      }
      g.restore();
      x = 30 + size + 36;
    }
    const fit = (text: string, max: number) => {
      if (g.measureText(text).width <= max) return text;
      let cut = text;
      while (cut.length > 1 && g.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
      return `${cut.trimEnd()}…`;
    };
    const room = SIGN_W - x - 40;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = '#f3f0fa';
    g.font = `700 66px ${DISPLAY_FONT}`;
    g.fillText(fit(song.title, room), x, song.artist ? 142 : 178);
    if (song.artist) {
      g.fillStyle = 'rgba(243, 240, 250, 0.66)';
      g.font = `400 42px ${DISPLAY_FONT}`;
      g.fillText(fit(song.artist, room), x, 218);
    }
    this.tex.needsUpdate = true;
  }

  update(dt: number, idle: boolean) {
    const { sp } = this;
    if (Number.isNaN(this.t) || idle) {
      this.group.visible = false;
      this.hideArrows();
      return;
    }
    const ahead = sp.atT(this.t, this.s).d - sp.dNow;
    if (ahead < -CAM_BACK - 3) return this.close();
    if (this.rate) this.updateRate(dt);
    else this.hideArrows();
    const appear = clamp((sp.far - ahead) / 8, 0, 1);
    this.group.visible = appear > 0;
    if (!this.group.visible) return;
    sp.atT(this.t, this.s);
    sp.place(this.s, 0, 0, this.group.position);
    sp.orient(this.s, this.group.quaternion);
    this.group.scale.setScalar(0.3 + 0.7 * easeOutBack(appear));
    this.veilMat.uniforms.uTime.value = sp.time;
  }
}
