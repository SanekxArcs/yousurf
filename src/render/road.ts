/**
 * The road: a slab re-meshed every frame along the music-made curve, with raised curbs,
 * and three solid strike pads under the ship. Its far end fades out where new notes appear.
 */
import * as THREE from 'three';
import { CAM_BACK, HALF_W, STRIPE } from '../game/config';
import { TONE, fresh, type Part, type Space, glsl } from './space';
import type { Theme } from './themes';

const ROWS = 240;
const CURB_W = 0.13;
const CURB_H = 0.08;
const SLAB = 0.34;
/** Fret labels: a disc lying inside each pad's ring. */
const LABEL_SIZE = 0.52;

/** A button name painted on a pad: a letter, or one of the PlayStation shapes. */
export type PadLabel = { text: string; color: string };

function drawLabel(g: CanvasRenderingContext2D, l: PadLabel) {
  const n = g.canvas.width;
  const c = n / 2;
  g.clearRect(0, 0, n, n);
  g.beginPath();
  g.arc(c, c, n * 0.46, 0, Math.PI * 2);
  g.fillStyle = 'rgba(8, 8, 16, 0.85)';
  g.fill();
  g.lineWidth = n * 0.06;
  g.strokeStyle = l.color;
  g.stroke();
  g.fillStyle = g.strokeStyle = l.color;
  g.lineWidth = n * 0.07;
  g.lineJoin = 'round';
  const r = n * 0.2;
  g.beginPath();
  if (l.text === 'square') g.rect(c - r * 0.85, c - r * 0.85, r * 1.7, r * 1.7);
  else if (l.text === 'triangle') {
    g.moveTo(c, c - r * 1.05);
    g.lineTo(c + r * 1.05, c + r * 0.75);
    g.lineTo(c - r * 1.05, c + r * 0.75);
    g.closePath();
  } else if (l.text === 'circle') g.arc(c, c, r, 0, Math.PI * 2);
  else if (l.text === 'cross') {
    g.moveTo(c - r, c - r);
    g.lineTo(c + r, c + r);
    g.moveTo(c + r, c - r);
    g.lineTo(c - r, c + r);
  } else {
    // Key names can be long ("Space", "Num 1"): smaller type for longer ones.
    const len = [...l.text].length;
    const size = len <= 1 ? 0.5 : len === 2 ? 0.38 : len <= 4 ? 0.27 : 0.21;
    g.font = `700 ${Math.round(n * size)}px Bahnschrift, "Segoe UI", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(l.text, c, c + n * 0.03);
    return;
  }
  g.stroke();
}

function ribbon(rows: number, withUv: boolean) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  if (withUv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(rows * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const idx: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  g.setIndex(idx);
  return g;
}

/** A plain color that fades out with distance, for the curbs and the sides of the slab. */
function fadeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: { uCol: { value: new THREE.Color() }, uNear: { value: 20 }, uFar: { value: 40 } },
    vertexShader: glsl`
      varying float vDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: glsl`
      uniform vec3 uCol;
      uniform float uNear, uFar;
      varying float vDepth;
      void main() {
        gl_FragColor = vec4(uCol, 1.0 - smoothstep(uNear, uFar, vDepth));
        ${TONE}
      }`,
  });
}

export class Road implements Part {
  private mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  /** Per side: the curb's inner face, its top, and the outer side of the slab. */
  private strips: THREE.Mesh[][] = [];
  private stripMats: THREE.ShaderMaterial[][] = [];
  private pads: THREE.Mesh[] = [];
  private padMats: THREE.MeshStandardMaterial[] = [];
  private labels: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; g: CanvasRenderingContext2D; tex: THREE.CanvasTexture }[] = [];
  private labelKey = '';
  private s = fresh();
  private s2 = fresh();
  private v = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(
    private sp: Space,
    scene: THREE.Scene
  ) {
    this.mat = new THREE.ShaderMaterial({
      defines: { STRIPE: STRIPE.toFixed(3) },
      side: THREE.DoubleSide,
      transparent: true,
      uniforms: {
        uLane: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
        uPad: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
        uBase: { value: new THREE.Color() },
        uLine: { value: new THREE.Color() },
        uSky: { value: new THREE.Color() },
        uNear: { value: 20 },
        uFar: { value: 40 },
        uStyle: { value: 0 },
        uPulse: { value: 0 },
        uEnergy: { value: 0 },
        uCatchV: { value: 0 },
        uCur: { value: 1 },
        uShipU: { value: 0.5 },
        uShipCol: { value: new THREE.Color() },
      },
      vertexShader: glsl`
        varying vec2 vUv;
        varying float vDepth;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: glsl`
        uniform vec3 uLane[3];
        uniform vec3 uPad[3];
        uniform vec3 uBase, uLine, uSky, uShipCol;
        uniform float uNear, uFar, uStyle, uPulse, uEnergy, uCatchV, uCur, uShipU;
        varying vec2 vUv;
        varying float vDepth;
        void main() {
          float u = vUv.x, v = vUv.y;
          float lane = clamp(floor(u * 3.0), 0.0, 2.0);
          vec3 lc = lane < 0.5 ? uLane[0] : lane < 1.5 ? uLane[1] : uLane[2];
          vec3 pc = lane < 0.5 ? uPad[0] : lane < 1.5 ? uPad[1] : uPad[2];
          vec3 c = uBase;
          float aa = fwidth(u);
          float av = fwidth(v);
          float dl = min(abs(u - 1.0 / 3.0), abs(u - 2.0 / 3.0));
          float divider = 1.0 - smoothstep(aa * 0.6, aa * 1.6 + 0.002, dl);

          if (uStyle < 0.5) {
            // Bands: alternating slabs, dashed dividers.
            c += step(0.5, fract(v / (2.0 * STRIPE))) * uBase * 0.55;
            c += divider * step(0.42, fract(v / STRIPE)) * uLine * 0.55;
          } else if (uStyle < 1.5) {
            // Chevrons pointing down the road, solid dividers.
            float k = fract((v - abs(u - 0.5) * 3.0) / (STRIPE * 1.5));
            c += smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.1, 0.16, k)) * uLine * 0.14;
            c += divider * uLine * 0.45;
          } else {
            // Cells: a fine technical grid, dotted dividers.
            float gv = abs(fract(v / (STRIPE * 0.5)) - 0.5) * (STRIPE * 0.5);
            float gu = abs(fract(u * 6.0) - 0.5) / 6.0;
            c += (1.0 - smoothstep(av * 0.6, av * 1.6, gv)) * uLine * 0.1;
            c += (1.0 - smoothstep(aa * 0.6, aa * 1.6, gu)) * uLine * 0.06;
            c += divider * step(0.7, fract(v / (STRIPE * 0.25))) * uLine * 0.7;
          }

          // Each lane is painted in its color, a little stronger when the music is.
          c += lc * 0.035 * (1.0 + uEnergy * 2.0);
          // The polished surface picks up the sky towards the far end.
          c += uSky * 0.07 * smoothstep(4.0, 30.0, vDepth);

          // The pad under the ship lights up; the pads themselves are solid rings on top of the road.
          vec2 q = vec2((u - (lane + 0.5) / 3.0) * 3.0, v - uCatchV);
          float rr = length(q);
          float on = 1.0 - clamp(abs(lane - uCur), 0.0, 1.0);
          c += pc * (1.0 - smoothstep(0.0, 0.34, rr)) * on * (0.1 + uPulse * 0.4);
          // Catch line across the road.
          float cl = 1.0 - smoothstep(0.0, 0.03, abs(v - uCatchV));
          c += cl * vec3(1.0) * (0.05 + uPulse * 0.3) * step(0.4, rr);
          // The ship lights the road under it.
          vec2 sd = vec2((u - uShipU) * 3.0, v - uCatchV);
          c += uShipCol * exp(-dot(sd, sd) * 1.6) * (0.06 + uPulse * 0.22);

          gl_FragColor = vec4(c, 1.0 - smoothstep(uNear, uFar, vDepth));
          ${TONE}
        }`,
    });
    this.mesh = new THREE.Mesh(ribbon(ROWS, true), this.mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    for (let side = 0; side < 2; side++) {
      const meshes: THREE.Mesh[] = [];
      const mats: THREE.ShaderMaterial[] = [];
      for (let part = 0; part < 3; part++) {
        const m = fadeMaterial();
        const strip = new THREE.Mesh(ribbon(ROWS, false), m);
        strip.frustumCulled = false;
        meshes.push(strip);
        mats.push(m);
        scene.add(strip);
      }
      this.strips.push(meshes);
      this.stripMats.push(mats);
    }

    // Strike pads: solid rings lying on the road under the ship.
    const padGeo = new THREE.TorusGeometry(0.34, 0.035, 8, 48).rotateX(Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshStandardMaterial({ metalness: 0.6, roughness: 0.3 });
      const pad = new THREE.Mesh(padGeo, m);
      this.pads.push(pad);
      this.padMats.push(m);
      scene.add(pad);
    }

    // Fret labels: which button picks each lane. Hidden unless the frets layout is on.
    const labelGeo = new THREE.PlaneGeometry(LABEL_SIZE, LABEL_SIZE).rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const mesh = new THREE.Mesh(labelGeo, mat);
      mesh.renderOrder = 4;
      mesh.visible = false;
      scene.add(mesh);
      this.labels.push({ mesh, mat, g: canvas.getContext('2d')!, tex });
    }
  }

  /** Paints the button names on the lanes, or hides them (null). */
  setLabels(labels: PadLabel[] | null) {
    const key = labels ? JSON.stringify(labels) : '';
    if (key === this.labelKey) return;
    this.labelKey = key;
    this.labels.forEach((l, i) => {
      l.mesh.visible = !!labels;
      if (!labels) return;
      drawLabel(l.g, labels[i]);
      l.tex.needsUpdate = true;
    });
  }

  setTheme(t: Theme) {
    const u = this.mat.uniforms;
    for (let i = 0; i < 3; i++) u.uLane.value[i].set(t.lanes[i]);
    u.uBase.value.set(t.road.base);
    u.uLine.value.set(t.road.line);
    u.uSky.value.set(t.light.sky);
    u.uStyle.value = t.road.style === 'bands' ? 0 : t.road.style === 'chevrons' ? 1 : 2;
    for (const mats of this.stripMats) mats[2].uniforms.uCol.value.set(t.road.base).multiplyScalar(0.55);
  }

  update() {
    const { sp } = this;
    const st = sp.state;
    const d0 = sp.dNow - CAM_BACK - 4;
    const d1 = sp.dNow + sp.far / 0.98;
    // Stripe phase from a nearby multiple, to keep the numbers small in float32.
    const period = 6 * STRIPE;
    const base = Math.floor(sp.dNow / period) * period;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute;
    const stripPos = this.strips.map((side) => side.map((m) => m.geometry.attributes.position as THREE.BufferAttribute));
    const s = this.s;
    const p = this.v;
    for (let i = 0; i < ROWS; i++) {
      // Denser rows near the ship, where curvature is most visible.
      const k = i / (ROWS - 1);
      const d = d0 + (d1 - d0) * k * (0.45 + 0.55 * k);
      sp.atD(d, s);
      // Where the ship glides there is no road: the rows fold into the center line.
      const w = s.gp > 0.5 ? 0 : 1;
      sp.place(s, -HALF_W * w, 0, p);
      pos.setXYZ(i * 2, p.x, p.y, p.z);
      sp.place(s, HALF_W * w, 0, p);
      pos.setXYZ(i * 2 + 1, p.x, p.y, p.z);
      uv.setXY(i * 2, 0, d - base);
      uv.setXY(i * 2 + 1, 1, d - base);
      for (let side = 0; side < 2; side++) {
        const sign = side ? w : -w;
        const [inner, top, outer] = stripPos[side];
        sp.place(s, sign * HALF_W, 0, p);
        inner.setXYZ(i * 2, p.x, p.y, p.z);
        sp.place(s, sign * HALF_W, CURB_H * w, p);
        inner.setXYZ(i * 2 + 1, p.x, p.y, p.z);
        top.setXYZ(i * 2, p.x, p.y, p.z);
        sp.place(s, sign * (HALF_W + CURB_W), CURB_H * w, p);
        top.setXYZ(i * 2 + 1, p.x, p.y, p.z);
        outer.setXYZ(i * 2, p.x, p.y, p.z);
        sp.place(s, sign * (HALF_W + CURB_W), -SLAB * w, p);
        outer.setXYZ(i * 2 + 1, p.x, p.y, p.z);
      }
    }
    pos.needsUpdate = uv.needsUpdate = true;
    for (const side of stripPos) for (const a of side) a.needsUpdate = true;

    const t = sp.theme;
    const byLane = st.opts.colors !== 'band';
    const near = sp.far * 0.7;
    const u = this.mat.uniforms;
    u.uNear.value = near;
    u.uFar.value = sp.far;
    u.uPulse.value = st.pulse;
    u.uEnergy.value = st.track.energy * 0.6 + st.lvl.low * 0.4;
    u.uCatchV.value = sp.dNow - base;
    u.uCur.value = st.px + 1;
    u.uShipU.value = (st.px + HALF_W) / (2 * HALF_W);
    u.uShipCol.value.set(t.lanes[st.glowC]);
    for (let i = 0; i < 3; i++) u.uPad.value[i].set(byLane ? t.lanes[i] : '#ffffff');

    // Curbs in the colors of the outer lanes: the inner face in shade, the top catching the light.
    for (let side = 0; side < 2; side++) {
      const level = side ? st.lvl.mid : st.lvl.low;
      this.c.set(t.lanes[side ? 2 : 0]);
      const [inner, top, outer] = this.stripMats[side];
      inner.uniforms.uCol.value.copy(this.c).multiplyScalar(0.4 + level * 0.5);
      top.uniforms.uCol.value.copy(this.c).multiplyScalar(0.95 + level * 0.9);
      for (const m of [inner, top, outer]) {
        m.uniforms.uNear.value = near;
        m.uniforms.uFar.value = sp.far;
      }
    }

    // Pads follow the road under the ship; the one below the ship glows and swells on a catch.
    sp.atD(sp.dNow, s);
    const onRoad = s.gp < 0.5;
    for (let i = 0; i < 3; i++) {
      const pad = this.pads[i];
      pad.visible = onRoad;
      const on = 1 - Math.min(1, Math.abs(i - 1 - st.px));
      sp.place(s, i - 1, 0.04, pad.position);
      sp.orient(s, pad.quaternion);
      pad.scale.setScalar(1 + on * (0.06 + st.pulse * 0.14));
      const m = this.padMats[i];
      m.color.set(byLane ? t.lanes[i] : '#ffffff');
      m.emissive.copy(m.color).multiplyScalar(0.15 + on * (0.4 + st.pulse * 0.9));
    }
    if (this.labelKey) {
      const s2 = this.s2;
      sp.atD(sp.dNow, s2);
      for (let i = 0; i < 3; i++) {
        const l = this.labels[i];
        const on = 1 - Math.min(1, Math.abs(i - 1 - st.px));
        l.mesh.visible = onRoad;
        sp.place(s2, i - 1, 0.035, l.mesh.position);
        sp.orient(s2, l.mesh.quaternion);
        l.mesh.scale.setScalar(1 + on * (0.06 + st.pulse * 0.14));
        l.mat.opacity = 0.8 + on * 0.2;
      }
    }
  }
}
