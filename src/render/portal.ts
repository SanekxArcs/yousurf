/**
 * The portal between songs: a ring across the road with a veil in the colors of the world
 * behind it, and a banner with the cover and the name of the song that starts there.
 */
import * as THREE from 'three';
import { CAM_BACK, clamp } from '../game/config';
import { easeOutBack } from './assets';
import { DISPLAY_FONT } from './hud';
import { NOISE, TONE, fresh, type Part, type Space, glsl } from './space';
import type { Theme } from './themes';

export interface SongSign {
  title: string;
  artist: string;
  art: string;
}

const RADIUS = 3.3;
const CENTER_Y = 1.7;
const SIGN_W = 1024;
const SIGN_H = 300;

export class Portal implements Part {
  private group = new THREE.Group();
  private ringMat = new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.45, flatShading: true });
  private veilMat: THREE.ShaderMaterial;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private sign: THREE.Mesh;
  /** Road time of the portal; NaN = none. */
  private t = NaN;
  private song: SongSign | null = null;
  private art: HTMLImageElement | null = null;
  private s = fresh();

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.26, 5, 12).rotateZ(Math.PI / 12), this.ringMat);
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
      },
      vertexShader: glsl`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: glsl`
        uniform float uTime;
        uniform vec3 uTop, uMid, uHor, uA;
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
          gl_FragColor = vec4(c * 1.25, alpha);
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

    this.group.add(ring, veil, this.sign);
    this.group.visible = false;
    scene.add(this.group);
  }

  setTheme(t: Theme) {
    this.ringMat.color.set(t.rock).lerp(new THREE.Color(t.lanes[1]), 0.35);
  }

  /** Puts a portal on the road at time `t`. `next` is the world behind it. */
  open(t: number, song: SongSign | null, next: Theme) {
    this.t = t;
    const u = this.veilMat.uniforms;
    u.uTop.value.set(next.sky.top);
    u.uMid.value.set(next.sky.mid);
    u.uHor.value.set(next.sky.hor);
    u.uA.value.set(next.sky.a);
    this.ringMat.emissive.set(next.lanes[1]).multiplyScalar(0.12);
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

  close() {
    this.t = NaN;
    this.group.visible = false;
  }

  private paint() {
    const g = this.canvas.getContext('2d')!;
    const song = this.song;
    g.clearRect(0, 0, SIGN_W, SIGN_H);
    this.sign.visible = !!song;
    if (!song) return;
    g.beginPath();
    g.roundRect(4, 4, SIGN_W - 8, SIGN_H - 8, 30);
    g.fillStyle = 'rgba(9, 9, 18, 0.78)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    g.stroke();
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
    g.font = `700 84px ${DISPLAY_FONT}`;
    g.fillText(fit(song.title, room), x, song.artist ? 142 : 178);
    if (song.artist) {
      g.fillStyle = 'rgba(243, 240, 250, 0.66)';
      g.font = `500 50px ${DISPLAY_FONT}`;
      g.fillText(fit(song.artist, room), x, 218);
    }
    this.tex.needsUpdate = true;
  }

  update(_dt: number, idle: boolean) {
    const { sp } = this;
    if (Number.isNaN(this.t) || idle) {
      this.group.visible = false;
      return;
    }
    const ahead = sp.atT(this.t, this.s).d - sp.dNow;
    if (ahead < -CAM_BACK - 3) return this.close();
    const appear = clamp((sp.far - ahead) / 8, 0, 1);
    this.group.visible = appear > 0;
    if (!this.group.visible) return;
    sp.place(this.s, 0, 0, this.group.position);
    sp.orient(this.s, this.group.quaternion);
    this.group.scale.setScalar(0.3 + 0.7 * easeOutBack(appear));
    this.veilMat.uniforms.uTime.value = sp.time;
  }
}
