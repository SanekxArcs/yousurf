/**
 * The air of a world: one sky color function shared by everything. The dome paints it, far things melt
 * into it, and the road, the water and the metal reflect it, so the whole picture is lit by one place.
 */
import * as THREE from 'three';
import { glsl } from './space';
import type { Theme } from './themes';

const airUniforms = () => ({
  aTop: { value: new THREE.Color() },
  aMid: { value: new THREE.Color() },
  aHor: { value: new THREE.Color() },
  aGlow: { value: new THREE.Color() },
  /** Direction to the visible sun, moon or planet. */
  aBody: { value: new THREE.Vector3(0, 0.1, -1) },
  /** 1 / distance at which things are about two thirds gone. */
  aDen: { value: 0.006 },
});

/** Uniforms every hazy material points at; `setAir` changes them all at once. */
export const air = airUniforms();
/** The same for a world that is still ahead. */
export const airAhead = airUniforms();

export function setAir(t: Theme, to = air) {
  to.aTop.value.set(t.sky.top);
  to.aMid.value.set(t.sky.mid);
  to.aHor.value.set(t.sky.hor);
  to.aGlow.value.set(t.sky.glow);
  to.aBody.value.set(t.body.side, t.body.height, -800).normalize();
  to.aDen.value = 1 / t.haze;
}

export const AIR = glsl`
uniform vec3 aTop, aMid, aHor, aGlow, aBody;
uniform float aDen;
vec3 skyAt(vec3 d) {
  float y = max(d.y, 0.0);
  vec3 c = mix(aHor, aMid, smoothstep(0.0, 0.26, y));
  c = mix(c, aTop, smoothstep(0.14, 0.8, y));
  float s = clamp(dot(d, aBody), 0.0, 1.0);
  return c + aGlow * (pow(s, 5.0) * 0.16 + pow(s, 28.0) * 0.3 + pow(s, 220.0) * 0.35);
}
/** Aerial perspective: rel is the position relative to the camera. */
vec3 hazed(vec3 c, vec3 rel) {
  float dist = max(length(rel), 0.001);
  float k = dist * aDen;
  vec3 d = rel / dist;
  return mix(c, skyAt(normalize(vec3(d.x, max(d.y, 0.0) * 0.5, d.z))), 1.0 - exp(-k * sqrt(k)));
}
`;

/** Makes a built-in material fade into the air with distance. */
export function hazy<T extends THREE.Material>(m: T, facets = false): T {
  // `facets`: the faces that look up are lighter whatever the light does, so a gem never turns into a flat spot.
  if (facets) m.defines = { ...m.defines, FACETS: '' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, air);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAir;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 airPos = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        airPos = instanceMatrix * airPos;
      #endif
      vAir = (modelMatrix * airPos).xyz - cameraPosition;`
    );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAir;\n${AIR}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      #ifdef FACETS
        float facet = normal.y * 0.5 + 0.5;
        gl_FragColor.rgb = gl_FragColor.rgb * mix(0.55, 1.2, facet) + vec3(0.16) * smoothstep(0.72, 1.0, facet);
      #endif
      gl_FragColor.rgb = hazed(gl_FragColor.rgb, vAir);`);
  };
  return m;
}
