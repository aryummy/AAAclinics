// The outside of the face: painted skin, lips, brows, lashes and hair (tools/face/build_skin.py). Over the cheek, temple and jaw it can turn clear to show what lies beneath.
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
  const vec3 pC[2] = vec3[2](vec3(4.6, -.1, 8.7), vec3(4.4, -4.5, 7.4)), pS[2] = vec3[2](vec3(2.7, 2.2, 3.2), vec3(2.2, 1.7, 3.)), pD[2] = vec3[2](vec3(.50, -.04, .86), vec3(.74, -.16, .65)); const float pA[2] = float[2](.92, .62);
  vec3 puff(vec3 p){ vec3 o = vec3(0.); for (int i = 0; i < 2; i++) for (int k = -1; k < 2; k += 2) { vec3 m = vec3(float(k), 1., 1.), q = (p - pC[i] * m) / pS[i]; o += pD[i] * m * pA[i] * exp(-dot(q, q)); } return o; }
  vec3 puffN(vec3 p, vec3 n){ vec3 o = vec3(0.); for (int i = 0; i < 2; i++) for (int k = -1; k < 2; k += 2) { vec3 m = vec3(float(k), 1., 1.), q = (p - pC[i] * m) / pS[i]; o += 2. * q / pS[i] * pA[i] * exp(-dot(q, q)) * dot(pD[i] * m, n); } return o; }`;
export const MORPH = `position + aHol * max(uHol, 0.) + aSag * uSag + (uHol < 0. ? puff(position) * -uHol : vec3(0.))`;

// the skin clears in one sweep from the forehead to the jaw
export const OPENED = `float opened(vec3 p, float k, float n){ float o = clamp((10.4 - p.y) / 19.5, 0., 1.); return smoothstep(0., .16, k * 1.18 - o + (n - .5) * .10); }`;

// Hair. Strands run along circles through the bun and a point between the eyes (HAIRC and BUN in tools/face).
// Fine strands and their shine are drawn here, so they stay sharp however close the head comes.
const NOISE = `float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;
const HAIR = `uniform vec3 uKey; uniform float uKeyI; varying vec3 vT; float gHair = 0., gStrand = 0.;
  const vec3 HAIRC = vec3(0., 3.4, -1.), BUN = vec3(0., 3.3, -9.3);
  float strandsAt(vec2 q){ float w = length(fwidth(q)), h = 0., f = 1., a = .5; for (int i = 0; i < 4; i++) { h += a * (vn(q * f + float(i) * 17.3) - .5) * (1. - smoothstep(.3, .9, w * f)); f *= 2.7; a *= .64; } return h; }
  float headStrands(vec3 p){ vec3 ax = normalize(BUN - HAIRC), d = normalize(p - HAIRC), e1 = normalize(cross(ax, vec3(1., 0., 0.))), e2 = cross(ax, e1);
    return strandsAt(normalize(vec2(dot(d, e1), dot(d, e2)) + 1e-5) * 46. + acos(clamp(dot(d, ax), -1., 1.)) * vec2(.55, .31)); }
  vec3 strandBump(vec3 n, vec3 vp, float h, float k){ vec2 dh = vec2(dFdx(h), dFdy(h)) * k; vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2)); }
  // two bands of shine that run across the strands: a thin pale one, and a wider one in the hair's own colour
  vec3 hairShine(vec3 n, vec3 v, vec3 base, float s){ vec3 hk = normalize(uKey + v), t1 = normalize(vT + n * (s * .45 - .10)), t2 = normalize(vT + n * (s * .6 + .24));
    float a = dot(t1, hk), b = dot(t2, hk), lit = smoothstep(-.2, .45, dot(n, uKey));
    return uKeyI * lit * (vec3(1., .93, .84) * pow(max(1. - a * a, 0.), 110.) * .05 + base * pow(max(1. - b * b, 0.), 18.) * .95); }`;
const HAIR_T = `vec3 hD = normalize(position - vec3(0., 3.4, -1.)), hA = normalize(vec3(0., 3.3, -9.3) - vec3(0., 3.4, -1.)); vT = normalize(normalMatrix * (hA - hD * dot(hA, hD) + 1e-4));`;

// the bun at the back, wound in rings
export function bunMaterial(u) {
  const mat = new THREE.MeshPhysicalMaterial({ color: '#2c1b14', roughness: 0.46, envMapIntensity: 1 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aRing, aAlong; varying vec3 vT, vRing;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvT = normalize(normalMatrix * aAlong); vRing = aRing;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE} ${HAIR} varying vec3 vRing;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ngStrand = strandsAt(vec2(vRing.x * 21., vRing.y * 1.3 + vRing.z * .8)); diffuseColor.rgb *= clamp(1. + gStrand * 1.7, .35, 2.) * (.82 + .18 * smoothstep(-.3, .6, sin(vRing.x * 6.2)));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = strandBump(normal, -vViewPosition, gStrand, .05);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.directSpecular += hairShine(normal, normalize(vViewPosition), diffuseColor.rgb, gStrand);`);
  };
  return mat;
}

// tex: { map, normal, m } from build_skin.py. Without them the head falls back to one plain skin colour.
export function skinMaterial(u, tex = {}) {
  const painted = !!(tex.map && tex.m);
  const mat = new THREE.MeshPhysicalMaterial(painted
    ? { color: '#ffffff', map: tex.map, normalMap: tex.normal || null, normalScale: new THREE.Vector2(1, 1), roughnessMap: tex.m, aoMap: tex.m, aoMapIntensity: 1, roughness: 1, sheen: 0.22, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffe2d2'), envMapIntensity: 1, transparent: true }
    : { color: '#c6aca0', roughness: 0.52, sheen: 0.25, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffe6da'), envMapIntensity: 1, transparent: true });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 nHol, nSag; attribute vec4 aData; ${MORPH_PARS} varying vec3 vP; varying vec3 vZ; varying vec3 vT;`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(normal + nHol * max(uHol, 0.) + nSag * uSag + (uHol < 0. ? puffN(position, normal) * -uHol : vec3(0.)));`)
      .replace('#include <begin_vertex>', `vec3 transformed = ${MORPH}; vP = position; vZ = vec3(aData.x, aData.y * 255., aData.z); ${HAIR_T}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uVol, uOpen, uMask[5]; uniform vec3 uRed; uniform vec2 uFade; varying vec3 vP; varying vec3 vZ;
        ${NOISE} ${HAIR}
        ${OPENED}
        float strokes(float d, float n){ float w = fwidth(d) * 1.2; return 1. - smoothstep(.17, .17 + w + .06, abs(fract(d + n * .35) - .5)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          #ifdef USE_MAP
          gHair = texture2D(roughnessMap, vRoughnessMapUv).b;
          if (gHair > .01) { gStrand = headStrands(vP); diffuseColor.rgb *= mix(1., clamp(1. + gStrand * 1.15, .45, 1.7), gHair); }
          #else
          // lips and lids a touch warmer, so it reads as a person and not plaster
          float lip = exp(-pow(vP.x / 2.3, 4.) - pow((vP.y + 3.15) / .95, 4.)) * smoothstep(9.5, 11., vP.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .43, .39), lip * .42);
          #endif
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
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_MAP
        if (gHair > .01) normal = strandBump(normal, -vViewPosition, gStrand, .05 * gHair);
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifdef USE_MAP
        {
          // skin is not paint: where light turns to shadow a little of it travels through and comes out warm
          float nl = dot(normal, uKey);
          float through = smoothstep(-.5, .3, nl) * (1. - smoothstep(-.05, .8, nl));
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .32, .2) * through * uKeyI * .11 * (1. - gHair);
          if (gHair > .01) reflectedLight.directSpecular += gHair * hairShine(normal, normalize(vViewPosition), diffuseColor.rgb, gStrand);
        }
        #endif`)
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
