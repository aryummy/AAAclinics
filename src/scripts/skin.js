// The outside of the face. Same skin as before; over the cheek, temple and jaw it can turn clear to show what lies beneath.
import * as THREE from 'three';

// Geometry is stored gzipped. If the server already unpacked it, use it as it is.
export async function fetchBin(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const buf = await res.arrayBuffer(), b = new Uint8Array(buf, 0, 2);
  return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
}

// vertex code shared by every layer that follows the face as it ages
// uHol above 0 hollows the face with age. Below 0 it fills it: broad, smooth fullness over the cheeks and lower face.
export const MORPH_PARS = `attribute vec3 aHol, aSag; uniform float uHol, uSag;
  const vec3 pC[2] = vec3[2](vec3(4.9, -.1, 8.7), vec3(5.0, -4.5, 7.4)), pS[2] = vec3[2](vec3(2.7, 2.2, 3.2), vec3(2.2, 1.7, 3.)), pD[2] = vec3[2](vec3(.50, -.04, .86), vec3(.74, -.16, .65)); const float pA[2] = float[2](.92, .62);
  vec3 puff(vec3 p){ vec3 o = vec3(0.); for (int i = 0; i < 2; i++) for (int k = -1; k < 2; k += 2) { vec3 m = vec3(float(k), 1., 1.), q = (p - pC[i] * m) / pS[i]; o += pD[i] * m * pA[i] * exp(-dot(q, q)); } return o; }
  vec3 puffN(vec3 p, vec3 n){ vec3 o = vec3(0.); for (int i = 0; i < 2; i++) for (int k = -1; k < 2; k += 2) { vec3 m = vec3(float(k), 1., 1.), q = (p - pC[i] * m) / pS[i]; o += 2. * q / pS[i] * pA[i] * exp(-dot(q, q)) * dot(pD[i] * m, n); } return o; }`;
export const MORPH = `position + aHol * max(uHol, 0.) + aSag * uSag + (uHol < 0. ? puff(position) * -uHol : vec3(0.))`;

// the skin clears in one sweep from the forehead to the jaw
export const OPENED = `float opened(vec3 p, float k, float n){ float o = clamp((10.4 - p.y) / 19.5, 0., 1.); return smoothstep(0., .16, k * 1.18 - o + (n - .5) * .10); }`;

export function skinMaterial(u) {
  const mat = new THREE.MeshPhysicalMaterial({ color: '#c6aca0', roughness: 0.52, sheen: 0.25, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffe6da'), envMapIntensity: 1, transparent: true });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 nHol, nSag; attribute vec4 aData; ${MORPH_PARS} varying vec3 vP; varying vec3 vZ;`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(normal + nHol * max(uHol, 0.) + nSag * uSag + (uHol < 0. ? puffN(position, normal) * -uHol : vec3(0.)));`)
      .replace('#include <begin_vertex>', `vec3 transformed = ${MORPH}; vP = position; vZ = vec3(aData.x, aData.y * 255., aData.z);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uVol, uOpen, uMask[5]; uniform vec3 uRed; uniform vec2 uFade; varying vec3 vP; varying vec3 vZ;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
        ${OPENED}
        float strokes(float d, float n){ float w = fwidth(d) * 1.2; return 1. - smoothstep(.17, .17 + w + .06, abs(fract(d + n * .35) - .5)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // lips and lids a touch warmer, so it reads as a person and not plaster
          float lip = exp(-pow(vP.x / 2.3, 4.) - pow((vP.y + 3.15) / .95, 4.)) * smoothstep(9.5, 11., vP.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .43, .39), lip * .42);
          // red marker hatching over the volume zones, drawn one zone at a time
          float go = clamp(uVol * 5.0 - floor(vZ.y + .5), 0., 1.);
          vec2 q = vec2(vP.x - vP.z * .55, vP.y);
          float n = vn(q * 1.7);
          float edge = smoothstep(.5, .6, vZ.x + (n - .5) * .22);
          float sweep = smoothstep(0., .18, go * 1.25 - clamp((q.y * .5 + q.x * .35) * .12 + .5, 0., 1.) * .9);
          float a = strokes(dot(q, vec2(.95, .62)) * 2.35, n);
          float b = strokes(dot(q, vec2(-.35, 1.)) * 1.9, vn(q * 2.3)) * step(1.5, vZ.y);
          float ink = max(a, b * .8) * edge * sweep * (.84 + .16 * vn(q * 9.));
          diffuseColor.rgb = mix(diffuseColor.rgb, uRed, ink * step(.001, uVol) * uMask[int(vZ.y + .5)]);
          diffuseColor.a *= smoothstep(uFade.x, uFade.y, vP.y);
        }`)
      .replace('#include <opaque_fragment>', `
        {
          // where the skin opens it thins to a clear film that still shows at glancing angles
          float n = vn(vP.xy * 1.1 + vP.z) * .6 + vn(vP.xy * 2.7 - vP.z) * .4;
          float gone = smoothstep(.5, .575, vZ.z + (n - .5) * .045) * opened(vP, uOpen, n);
          float nv = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
          diffuseColor.a *= mix(1., .015 + .5 * pow(1. - nv, 3.), gone);
        }
        #include <opaque_fragment>`);
  };
  return mat;
}
