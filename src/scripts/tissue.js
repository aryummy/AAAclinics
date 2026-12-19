// What lies under the skin on one side of the face: muscle, tendon, gland and the retaining ligaments.
// Shapes come from tools/face/anatomy_data.py; the surface detail is computed here, so there are no images to load.
import * as THREE from 'three';
import { MORPH, MORPH_PARS, fetchBin } from './skin.js';

export async function loadTissue(url) {
  const buf = await fetchBin(url), [n, ni, big, split] = new Uint32Array(buf, 0, 4);
  let o = 16;
  const take = (T, c) => { const a = new T(buf.slice(o, o + n * c * T.BYTES_PER_ELEMENT)); o += n * c * T.BYTES_PER_ELEMENT; return a; };
  const p = take(Int16Array, 3), t = take(Int16Array, 2), nr = take(Int8Array, 4), h = take(Int8Array, 4), s = take(Int8Array, 4), a = take(Uint8Array, 4), b = take(Uint8Array, 4);
  o += (4 - ((o - 16) % 4)) % 4;
  const index = big ? new Uint32Array(buf, o, ni) : new Uint16Array(buf, o, ni);
  const pos = Float32Array.from(p, (v) => v * 20 / 32767), uv = Float32Array.from(t, (v) => v * 40 / 32767);
  const make = (from, count) => {
    const g = new THREE.BufferGeometry(), add = (k, d, c, norm) => g.setAttribute(k, shared[k] ??= new THREE.BufferAttribute(d, c, norm));
    add('position', pos, 3); add('uv', uv, 2); add('normal', nr, 4, true); add('aHol', h, 4, true); add('aSag', s, 4, true); add('aA', a, 4, true); add('aB', b, 4);
    g.setIndex(new THREE.BufferAttribute(index.subarray(from, from + count), 1)); return g;
  };
  const shared = {};
  return { body: make(0, split), ligaments: make(split, ni - split) };
}

const C = (c) => ({ value: new THREE.Color(c) });

export function tissueMaterials(u, ligNow) {
  Object.assign(u, { uLig: { value: 0 }, uLigNow: { value: ligNow }, mDeep: C('#6a2b27'), mBase: C('#9e4a40'), mPale: C('#c98c7b'), mTen: C('#e6d8bd'), mLig: C('#f4e8cf'), mBed: C('#dcb083'), mFat: C('#f4d694'), mGland: C('#d9b193'), mBone: C('#e3d2bb') });
  const build = (lig) => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.4, transparent: true, side: lig ? THREE.DoubleSide : THREE.FrontSide, specularIntensity: 0.9 });
    m.defines = { ...m.defines, ...(lig ? { LIG: 1 } : {}) };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${MORPH_PARS} attribute vec4 aA, aB; varying vec2 tU; varying vec4 tA, tB; varying vec3 tP;`)
        .replace('#include <begin_vertex>', `vec3 transformed = ${MORPH}; tU = uv; tA = vec4(floor(aA.x * 255. / 40. + .5), aA.yzw); tB = vec4(aB.x, aB.yzw / 255.); tP = position;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 tU; varying vec4 tA, tB; varying vec3 tP; uniform float uLig, uLigNow[8]; uniform vec3 mDeep, mBase, mPale, mTen, mLig, mBed, mFat, mGland, mBone;
          float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
          // rounded lobes packed together: distance to the nearest edge between two of them, and a value per lobe
          vec2 lobes(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(h21(i + g), h21(i + g + 31.7)); float d = length(g + o - f); if (d < a) { b = a; a = d; id = h21(i + g + 9.1); } else if (d < b) b = d; } return vec2(b - a, id); }
          float tKind, tTen, tGain;
          // height of the surface in cm: bundles of fibres, finer fibres inside them
          float fibre(vec2 q){
            float s = tA.w * 57.;
            if (tKind < .5) {
              float f = q.y / .155 + vn(vec2(q.x * .42, q.y * 1.1 + s)) * 1.5 + vn(vec2(q.x * 1.6, q.y * 3. + s)) * .35, p = fract(f), g = q.y / .036 + vn(vec2(q.x * .9, q.y * 7. + s)) * 2.2, k = fract(g);
              return (pow(4. * p * (1. - p), .6) * .020 + 4. * k * (1. - k) * .0042) * (1. - tTen * .72) + vn(vec2(q.x * 5., q.y * 22. + s)) * .004;
            }
            if (tKind < 2.5) { float g = q.y / (tKind > 1.5 ? .021 : .032) + vn(vec2(q.x * 1.1, q.y * 9. + s)) * 2.4, k = fract(g); return 4. * k * (1. - k) * .0040 + vn(vec2(q.x * 2.2, q.y * 26. + s)) * .0055; }
            if (tKind < 3.5) { float e = lobes(q * 2.9 + vn(q * 1.4) * .8).x; return smoothstep(0., .8, e) * .06 + vn(q * 9.) * .006; }
            if (tKind > 4.5 && tKind < 5.5) return vn(vec2(q.x * 2.2, q.y * 5.)) * .016 + vn(q * 11.) * .003;
            return vn(q * 7. + s) * .006;
          }`)
        .replace('#include <color_fragment>', `
          tKind = tA.x; tTen = tA.y; float s0 = tA.w * 57., hgt = fibre(tU); vec3 col; float aa = 1.;
          if (tKind < .5) {
            float f = tU.y / .155 + vn(vec2(tU.x * .42, tU.y * 1.1 + s0)) * 1.5 + vn(vec2(tU.x * 1.6, tU.y * 3. + s0)) * .35, id = h21(vec2(floor(f), s0)), p = fract(f);
            float groove = 1. - smoothstep(.0, .20, min(p, 1. - p)), fine = mix(.5, vn(vec2(tU.x * 1.3, tU.y * 34. + s0)), 1. - smoothstep(.010, .030, fwidth(tU.y)));
            col = mix(mBase, mPale, id * .42 + fine * .30 - .12); col = mix(col, mDeep, groove * .55 + (1. - fine) * .14);
            col = mix(col, mPale * 1.10, smoothstep(.80, .97, vn(vec2(tU.x * .55, tU.y * 17. + s0))) * .55);   // thin pale sheaths between bundles
            float ten = clamp(tTen + (vn(vec2(tU.x * .8, tU.y * 12. + s0)) - .5) * .55 * step(.02, tTen) * step(tTen, .98), 0., 1.);
            col = mix(col, mTen * (.86 + .2 * fine), smoothstep(.15, .85, ten) * (1. - .50 * uLig)); tTen = ten;      // muscle shows through its white sheet once the ligaments are drawn
            aa = smoothstep(0., .5, tB.z * 1.5 - vn(vec2(floor(tU.y / .07), s0)) * .9 * step(tB.z, .999) + .0) ;
            aa = max(aa, step(.999, tB.z)); aa *= smoothstep(0., .07, tB.w - .03 * vn(vec2(tU.x * 4., s0)));
          } else if (tKind < 1.5) { col = mTen * (.84 + .24 * vn(vec2(tU.x * 1.1, tU.y * 30. + s0))); aa = smoothstep(0., .22, tB.w) * .96; }
          else if (tKind < 2.5) {
            int li = int(tB.x + .5); float on = uLigNow[li], start = (tB.x + tB.y * .88) / 8., grow = clamp((uLig * 1.03 - start) * 13., 0., 1.);
            float fine = mix(.5, vn(vec2(tU.x * 1.2, tU.y * 40. + s0)), 1. - smoothstep(.010, .026, fwidth(tU.y))), hair = mix(.5, vn(vec2(tU.x * .7, tU.y * 95. + s0)), 1. - smoothstep(.004, .012, fwidth(tU.y)));
            col = mLig * (.80 + .22 * fine + .10 * hair); col = mix(col, mFat * .95, .16 * vn(tU * vec2(2., 8.) + s0));
            col = mix(col * vec3(.74, .64, .56), col, clamp(on, 0., 1.)); tGain = max(0., on - 1.);
            float id = h21(vec2(floor(tU.y / .026 + vn(vec2(tU.x * 1.5, tU.y * 12. + s0)) * 1.3), s0));
            float split = vn(vec2(tU.x * 2.1 + s0, tU.y * 15. + s0)), open = smoothstep(.0, .25, tB.z) * smoothstep(1., .8, tB.z) * step(.75, tTen);      // broad sheets stay whole
            col = mix(mix(mTen, mPale, .35) * .9, col, smoothstep(.0, .30, tB.z + .12 * (fine - .5)));      // the foot melts into the layer it grows from
            aa = smoothstep(0., .34, tB.w + .22 * (fine - .5)) * smoothstep(.0, .24, tB.z + .12 * (id - .5));
            aa *= 1. - open * (1. - smoothstep(.20, .36, split)) * .40;                                     // long narrow openings between the fibres
            float reach = mix(1., .60 + .42 * id, step(.71, tB.z)); aa *= smoothstep(reach, reach - .10, tB.z);  // each thread ends at its own depth in the skin
            aa *= smoothstep(grow * 1.16, grow * 1.16 - .10, tB.z) * mix(.62, 1., clamp(on, 0., 1.));
          }
          else if (tKind < 3.5) { vec2 l = lobes(tU * 2.9 + vn(tU * 1.4) * .8); col = mix(mBed, mFat, .35 + .55 * l.y) * mix(.84, 1., smoothstep(0., .5, l.x)); }
          else if (tKind > 4.5 && tKind < 5.5) { col = mBone * (.90 + .12 * vn(vec2(tU.x * 2., tU.y * 6.))); col = mix(col, mPale, .14 * vn(tU * 2.6 + 5.)); aa = smoothstep(0., .25, tB.w); }
          else if (tKind > 5.5) { col = mix(mBed, mFat, .45 + .5 * h21(vec2(s0, 2.))) * (.92 + .12 * h21(vec2(s0, 5.))) * mix(.74, 1., smoothstep(.0, .45, tB.w)); }
          else { col = mix(mGland, mFat, .18 + .3 * h21(vec2(s0, 2.))) * (.86 + .2 * h21(vec2(s0, 5.))) * mix(.72, 1., smoothstep(.0, .4, tB.w)); }
          float occ = tA.z; col *= pow(vec3(occ), vec3(.50, .74, .80));
          if (tKind < 1.5 || tKind > 2.5) col = mix(col, vec3(dot(col, vec3(.3, .5, .2))) * vec3(1.06, .98, .94), uLig * (tKind > 5.5 ? .0 : .14)) * (1. - uLig * .08);
          if (tKind < 1.5 || tKind > 2.5) col *= mix(vec3(.13, .05, .045), vec3(1.), smoothstep(.10, .34, abs(tP.y - 3.12 - .02 * abs(tP.x + 3.2)) + step(tP.x, -4.75) + step(-1.35, tP.x)));   // the line between closed lids stays dark
          if (aa < .004) discard;
          diffuseColor = vec4(col, aa);`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = tKind < .5 ? mix(.46, .36, tTen) : tKind < 1.5 ? .34 : tKind < 2.5 ? .40 : tKind < 3.5 ? .44 : tKind < 4.5 ? .44 : tKind < 5.5 ? .50 : .34;`)
        .replace('#include <normal_fragment_maps>', `
          {
            vec3 e0 = dFdx(-vViewPosition), e1 = dFdy(-vViewPosition); vec2 d0 = dFdx(tU), d1 = dFdy(tU);
            vec3 q1 = cross(e1, normal), q0 = cross(normal, e0), T = q1 * d0.x + q0 * d1.x, B = q1 * d0.y + q0 * d1.y; float dt = max(dot(T, T), dot(B, B)), sc = dt > 0. ? inversesqrt(dt) : 0.;
            float px = max(length(d0), length(d1)), k = 1. - smoothstep(.012, .06, px); vec2 ee = vec2(max(.006, px), 0.);
            float hu = (fibre(tU + ee.xy) - hgt) / ee.x, hv = (fibre(tU + ee.yx) - hgt) / ee.x;
            normal = normalize(normal - (T * sc * hu + B * sc * hv) * (.45 + .75 * k));
          }`)
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * (tKind > 1.5 && tKind < 2.5 ? .10 + tGain * .5 : .02);`)
        .replace('#include <aomap_fragment>', `reflectedLight.indirectSpecular *= mix(.35, 1., tA.z); reflectedLight.directSpecular *= mix(.3, 1., tA.z);`);
    };
    m.customProgramCacheKey = () => `tissue${lig}`;
    return m;
  };
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  shadow.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MORPH_PARS} attribute vec4 aB; varying vec3 tB;`).replace('#include <begin_vertex>', `vec3 transformed = ${MORPH}; tB = vec3(aB.x, aB.yz / 255.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uLig; varying vec3 tB;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (tB.z > clamp((uLig * 1.03 - (tB.x + tB.y * .88) / 8.) * 13., 0., 1.) * 1.1) discard;`);
  };
  return { body: build(false), ligaments: build(true), shadow };
}
