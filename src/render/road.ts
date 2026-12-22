/**
 * The road: a slab re-meshed every frame along the music-made curve, with raised curbs,
 * and three solid strike pads under the ship. Its far end fades out where new notes appear.
 */
import * as THREE from 'three';
import { CAM_BACK, HALF_W, STRIPE } from '../game/config';
import { AIR, air, hazy } from './air';
import { NOISE, TONE, fresh, type Part, type Space, glsl } from './space';
import type { Theme } from './themes';

const ROWS = 340;
const CURB_W = 0.075;
const CURB_H = 0.05;
const SLAB = 0.3;
const FINS = 44;
const FIN_GAP = 0.72;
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
  g.fillStyle = 'rgba(8, 10, 22, 0.55)';
  g.fill();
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
    g.font = `700 ${Math.round(n * size)}px "Segoe UI", system-ui, sans-serif`;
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
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(rows * 2 * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aGap', new THREE.BufferAttribute(new Float32Array(rows * 2), 1).setUsage(THREE.DynamicDrawUsage));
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
      attribute float aGap;
      varying float vGap;
      varying float vDepth;
      void main() {
        vGap = aGap;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: glsl`
      uniform vec3 uCol;
      uniform float uNear, uFar;
      varying float vDepth;
      varying float vGap;
      void main() {
        if (vGap > 0.001) discard;
        gl_FragColor = vec4(uCol, 1.0 - smoothstep(uNear, uFar, vDepth));
        ${TONE}
      }`,
  });
}

export class Road implements Part {
  private mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private shade: THREE.Mesh;
  private fins: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  /** Distance the last bass wave has run down the road. */
  private wave = 99;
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
        ...air,
        uLane: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
        uPad: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
        uBase: { value: new THREE.Color() },
        uLine: { value: new THREE.Color() },
        uSun: { value: sp.sunDir },
        uSunCol: { value: new THREE.Color() },
        uNear: { value: 20 },
        uFar: { value: 40 },
        uStyle: { value: 0 },
        uPulse: { value: 0 },
        uEnergy: { value: 0 },
        uCatchV: { value: 0 },
        uWave: { value: 99 },
        uCur: { value: 1 },
        uShipU: { value: 0.5 },
        uShipCol: { value: new THREE.Color() },
      },
      vertexShader: glsl`
        attribute float aGap;
        varying float vGap;
        varying vec2 vUv;
        varying vec3 vRel;
        varying float vDepth;
        void main() {
          vGap = aGap;
          vUv = uv;
          vRel = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: glsl`
        uniform vec3 uLane[3];
        uniform vec3 uPad[3];
        uniform vec3 uBase, uLine, uShipCol, uSun, uSunCol;
        uniform float uNear, uFar, uStyle, uPulse, uEnergy, uCatchV, uWave, uCur, uShipU;
        varying vec2 vUv;
        varying vec3 vRel;
        varying float vDepth;
        varying float vGap;
        ${NOISE}
        ${AIR}
        void main() {
          // Where the ship glides the road is cut off cleanly.
          if (vGap > 0.001) discard;
          float u = vUv.x, v = vUv.y;
          float lane = clamp(floor(u * 3.0), 0.0, 2.0);
          vec3 lc = lane < 0.5 ? uLane[0] : lane < 1.5 ? uLane[1] : uLane[2];
          vec3 pc = lane < 0.5 ? uPad[0] : lane < 1.5 ? uPad[1] : uPad[2];
          float aa = fwidth(u);
          float av = fwidth(v);
          float lu = fract(u * 3.0) - 0.5; // across the lane, -0.5 .. 0.5
          float ahead = v - uCatchV;

          // Panels: satin plates with thin seams, each a touch different.
          vec2 plate = vec2(lane, floor(v / STRIPE));
          float tone = hash21(plate + 11.0);
          vec3 c = uBase * (0.82 + tone * 0.34);
          float seam = 0.0;
          float sv = abs(fract(v / STRIPE) - 0.5) * STRIPE;
          sv = STRIPE * 0.5 - sv;
          seam = (1.0 - smoothstep(av * 0.6, av * 1.5 + 0.012, sv)) * (1.0 - smoothstep(0.15, 0.5, av));
          if (uStyle > 0.5 && uStyle < 1.5) {
            // Chevrons painted on the asphalt, pointing down the road.
            float k = fract((v - abs(lu) * 0.9) / (STRIPE * 2.0));
            c += smoothstep(0.0, av + 0.01, k) * (1.0 - smoothstep(0.09, 0.09 + av + 0.01, k)) * step(abs(lu), 0.3) * uLine * 0.06;
          } else if (uStyle > 1.5) {
            // A fine technical grid.
            float gv = abs(fract(v / (STRIPE * 0.25)) - 0.5);
            float gu = abs(fract(u * 12.0) - 0.5);
            float grid = max(smoothstep(0.5 - av * 2.2, 0.5, gv), smoothstep(0.5 - aa * 14.0, 0.5, gu)) * (1.0 - smoothstep(0.05, 0.25, av));
            c += grid * uLine * 0.05;
          }

          // Light from the world: the sun on the plates, and the sky mirrored in them at a low angle.
          vec3 n = cross(dFdx(vRel), dFdy(vRel));
          n = dot(n, n) > 1e-16 ? normalize(n) : vec3(0.0, 1.0, 0.0);
          vec3 view = normalize(vRel);
          if (dot(n, view) > 0.0) n = -n;
          c *= 0.62 + uSunCol * max(dot(n, uSun), 0.0);
          vec3 r = reflect(view, normalize(n + vec3(tone - 0.5, 0.0, hash21(plate) - 0.5) * 0.035));
          float up = step(0.0, n.y) * 0.8 + 0.2;
          float fres = 0.05 + 0.6 * pow(1.0 - clamp(dot(-view, n), 0.0, 1.0), 3.0);
          c = mix(c, skyAt(vec3(r.x, abs(r.y), r.z)), fres * up * (0.72 + tone * 0.2));
          c += aGlow * pow(max(dot(r, aBody), 0.0), 90.0) * 0.4 * up;
          c *= 1.0 - seam * 0.45;

          // Lane color: a wash from the edges in, stronger with the music, and thin inlaid lights between the lanes.
          float rim = smoothstep(0.18, 0.5, abs(lu));
          c += lc * (0.03 + 0.09 * rim * rim) * (0.7 + uEnergy * 0.9);
          float dl = min(abs(u - 1.0 / 3.0), abs(u - 2.0 / 3.0));
          float inlay = 1.0 - smoothstep(0.0028, 0.0028 + aa * 1.3, dl);
          float dash = uStyle < 0.5 ? step(0.3, fract(v / (STRIPE * 0.5))) : 1.0;
          c = mix(c, uLine * (0.75 + uEnergy * 0.5), inlay * dash * 0.8);

          // Each bass hit sends a line of light from the ship down the road.
          float wv = ahead - uWave;
          c += lc * exp(-wv * wv * 3.0) * 0.5 * smoothstep(34.0, 8.0, uWave) * (0.3 + rim);

          // The pad under the ship lights up; the pads themselves are solid rings on top of the road.
          vec2 q = vec2(lu, ahead);
          float rr = length(q);
          float on = 1.0 - clamp(abs(lane - uCur), 0.0, 1.0);
          c += pc * (1.0 - smoothstep(0.0, 0.34, rr)) * on * (0.12 + uPulse * 0.5);
          float cl = 1.0 - smoothstep(0.012, 0.012 + av * 1.4, abs(ahead));
          c += cl * uLine * (0.16 + uPulse * 0.3) * step(0.4, rr);
          // The ship lights the road under it.
          vec2 sd = vec2((u - uShipU) * 3.0, ahead - 0.1);
          c += uShipCol * exp(-dot(sd, sd) * 1.7) * (0.05 + uPulse * 0.2);

          c = hazed(c, vRel);
          gl_FragColor = vec4(c, 1.0 - smoothstep(uNear, uFar, vDepth));
          ${TONE}
        }`,
    });
    this.mesh = new THREE.Mesh(ribbon(ROWS, true), this.mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // Shadows of the gates, the gems and the ship fall on a second skin of the same shape.
    this.shade = new THREE.Mesh(this.mesh.geometry, new THREE.ShadowMaterial({ opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false }));
    this.shade.receiveShadow = true;
    this.shade.frustumCulled = false;
    this.shade.renderOrder = 1;
    scene.add(this.shade);

    // The equalizer stands along both edges of the road: slim fins, bass near the ship and highs in the distance.
    this.fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 1, 0.26).translate(0, 0.5, 0), hazy(new THREE.MeshBasicMaterial()), FINS * 2);
    this.fins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fins.frustumCulled = false;
    for (let i = 0; i < FINS * 2; i++) this.fins.setColorAt(i, this.c);
    scene.add(this.fins);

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
    const padGeo = new THREE.TorusGeometry(0.36, 0.022, 8, 56).rotateX(Math.PI / 2);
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
    u.uSunCol.value.set(t.light.sun).multiplyScalar(t.light.intensity * 0.3);
    u.uStyle.value = t.road.style === 'bands' ? 0 : t.road.style === 'chevrons' ? 1 : 2;
    for (const mats of this.stripMats) mats[2].uniforms.uCol.value.set(t.road.base).multiplyScalar(0.55);
  }

  /** A bass hit: a line of light runs from the ship to the far end. */
  onBass() {
    if (this.wave > 9) this.wave = 0;
  }

  update(dt: number) {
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
    const gaps = [this.mesh, ...this.strips.flat()].map((m) => m.geometry.attributes.aGap as THREE.BufferAttribute);
    const s = this.s;
    const p = this.v;
    for (let i = 0; i < ROWS; i++) {
      // Denser rows near the ship, where curvature is most visible.
      const k = i / (ROWS - 1);
      const d = d0 + (d1 - d0) * k * (0.45 + 0.55 * k);
      sp.atD(d, s);
      // Where the ship glides there is no road: the rows fold into the center line.
      const w = s.gp > 0.5 ? 0 : 1;
      for (const g of gaps) {
        g.setX(i * 2, 1 - w);
        g.setX(i * 2 + 1, 1 - w);
      }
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
    for (const g of gaps) g.needsUpdate = true;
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
    this.wave += dt * 46;
    u.uWave.value = sp.lights ? this.wave : 99;
    u.uCur.value = st.px + 1;
    u.uShipU.value = (st.px + HALF_W) / (2 * HALF_W);
    u.uShipCol.value.set(t.lanes[st.glowC]);
    for (let i = 0; i < 3; i++) u.uPad.value[i].set(byLane ? t.lanes[i] : '#ffffff');

    // Curbs in the colors of the outer lanes: the inner face in shade, the top catching the light.
    for (let side = 0; side < 2; side++) {
      const level = side ? st.lvl.mid : st.lvl.low;
      this.c.set(t.lanes[side ? 2 : 0]);
      const [inner, top, outer] = this.stripMats[side];
      inner.uniforms.uCol.value.copy(this.c).multiplyScalar(0.5 + level * 0.5);
      top.uniforms.uCol.value.copy(this.c).multiplyScalar(0.9 + level * 0.7);
      for (const m of [inner, top, outer]) {
        m.uniforms.uNear.value = near;
        m.uniforms.uFar.value = sp.far;
      }
    }

    this.fins.visible = st.opts.eq;
    if (this.fins.visible) {
      const o = this.dummy;
      const first = Math.ceil((sp.dNow + 1.6) / FIN_GAP);
      for (let i = 0; i < FINS; i++) {
        const d = (first + i) * FIN_GAP;
        const k = (d - sp.dNow) / (FINS * FIN_GAP);
        sp.atD(d, s);
        // They grow in from both ends, so none of them pops up.
        const edge = Math.min(1, (d - sp.dNow - 1.6) / 2.5, ((1 - k) * FINS) / 8, Math.max(0, (sp.dNow + sp.far * 0.9 - d) / 5));
        const v = st.bars[Math.min(31, Math.floor(k * 30))];
        const h = Math.max(0.0001, (0.05 + v * v * 0.8) * Math.max(0, edge)) * (s.gp > 0.5 ? 0 : 1);
        for (let side = 0; side < 2; side++) {
          sp.place(s, (side ? 1 : -1) * (HALF_W + 0.24), -0.04, o.position);
          sp.orient(s, o.quaternion);
          if (s.gp > 0.5 || h <= 0.0002) o.scale.setScalar(0);
          else o.scale.set(1, h, 1);
          o.updateMatrix();
          this.fins.setMatrixAt(i * 2 + side, o.matrix);
          this.fins.setColorAt(i * 2 + side, this.c.set(t.lanes[side ? 2 : 0]).multiplyScalar(0.32 + v * v * 0.95));
        }
      }
      this.fins.instanceMatrix.needsUpdate = true;
      this.fins.instanceColor!.needsUpdate = true;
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
      m.emissive.copy(m.color).multiplyScalar(0.3 + on * (0.35 + st.pulse * 1.1));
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
