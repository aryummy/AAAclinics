// The 3D head. One canvas, one state object; the page moves targets and this file eases to them.
// Geometry: ICT-FaceKit (MIT, USC ICT), prepared by tools/face/build_head.py.
import * as THREE from 'three';
import { REST } from './rest.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { skinMaterial, bunMaterial, MORPH, MORPH_PARS, OPENED, fetchBin } from './skin.js';
import { loadTissue, tissueMaterials } from './tissue.js';

const INK = '#21160d', WHITE = new THREE.Color('#ffffff');

export { REST };

async function loadGeometry(url) {
  const buf = await fetchBin(url);
  const [n, ni, big, nd] = new Uint32Array(buf, 0, 4), m = n - nd;
  let o = 16;
  const i16 = () => { const a = new Int16Array(buf.slice(o, o + n * 6)); o += n * 6; return a; };
  const p = i16(), h = i16(), s = i16();
  const uv = new Uint16Array(buf.slice(o, o + n * 4)); o += n * 4;
  const data = new Uint8Array(buf, o, n * 4); o += n * 4;
  const dup = new Uint32Array(buf.slice(o, o + nd * 4)); o += nd * 4;
  o += (4 - ((o - 16) % 4)) % 4;
  const index = big ? new Uint32Array(buf, o, ni) : new Uint16Array(buf, o, ni);

  const pos = new Float32Array(n * 3), hol = new Float32Array(n * 3), sag = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { pos[i] = p[i] * 20 / 32767; hol[i] = h[i] / 32767; sag[i] = s[i] / 32767; }
  // points on a texture seam share one normal, so the seam never shows
  const weld = index.map((i) => (i < m ? i : dup[i - m]));
  const normals = (add) => {
    const v = pos.slice(); if (add) for (let i = 0; i < v.length; i++) v[i] += add[i];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(v, 3));
    g.setIndex(new THREE.BufferAttribute(weld, 1));
    g.computeVertexNormals();
    const a = g.attributes.normal.array; for (let i = 0; i < nd; i++) a.copyWithin((m + i) * 3, dup[i] * 3, dup[i] * 3 + 3);
    return a;
  };
  const n0 = normals(), nh = normals(hol), ns = normals(sag);
  for (let i = 0; i < n0.length; i++) { nh[i] -= n0[i]; ns[i] -= n0[i]; }

  const g = new THREE.BufferGeometry(), add = (k, a, c, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, c, norm));
  add('position', pos, 3); add('normal', n0, 3); add('uv', uv, 2, true); add('aData', data, 4, true);
  add('aHol', hol, 3); add('aSag', sag, 3); add('nHol', nh, 3); add('nSag', ns, 3);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// A small tileable cloud texture, made here so nothing has to be downloaded.
function cloudTexture(size = 256) {
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const out = new Float32Array(size * size);
  let amp = 0.5;
  for (let cells = 4; cells <= 64; cells *= 2, amp *= 0.52) {
    const grid = Float32Array.from({ length: cells * cells }, rnd);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = x / size * cells, gy = y / size * cells, x0 = gx | 0, y0 = gy | 0;
      let fx = gx - x0, fy = gy - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const a = grid[y0 * cells + x0], b = grid[y0 * cells + (x0 + 1) % cells];
      const c = grid[((y0 + 1) % cells) * cells + x0], d = grid[((y0 + 1) % cells) * cells + (x0 + 1) % cells];
      out[y * size + x] += amp * ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy);
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < out.length; i++) { const v = Math.max(0, Math.min(255, (out[i] - 0.12) * 330)); data.set([v, v, v, 255], i * 4); }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const SCREEN_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`;

export async function createHead(canvas, { hi = true, base = '/models/', still = false, calm = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0, 0);

  // painted skin; if a picture does not load the head is drawn in one plain skin colour
  const paint = (name, colour) => new Promise((ok) => new THREE.TextureLoader().load(`${base}${name}.webp`, (t) => { if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); ok(t); }, undefined, () => ok(null)));
  const [geometry, marks, skinMap, skinRelief, skinMix] = await Promise.all([
    loadGeometry(`${base}head-${hi ? 'hi' : 'lo'}.bin`),
    fetch(`${base}marks.json`).then((r) => r.json()),
    paint(hi ? 'skin' : 'skin-lo', true), paint('skin-n'), paint('skin-m'),
  ]);

  const scene = new THREE.Scene();
  const studio = () => { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.06).texture; pm.dispose(); };
  studio();
  const camera = new THREE.PerspectiveCamera(20, 1, 10, 400);
  const DIST = 104;
  camera.position.set(0, 0, DIST);

  const rig = new THREE.Group(); scene.add(rig);       // position and scale on screen
  const head = new THREE.Group(); rig.add(head);       // rotation

  // --- light: a soft studio key, cool fill, warm rim from the halo
  const key = new THREE.DirectionalLight('#fffaf4', 2.5);
  key.position.set(-26, 30, 34); key.castShadow = true;
  key.shadow.mapSize.setScalar(hi ? 2048 : 1024);
  Object.assign(key.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 110 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.09; key.shadow.radius = 5;
  const fill = new THREE.DirectionalLight('#c9d8e6', 0.55); fill.position.set(34, 2, 18);
  const rimL = new THREE.DirectionalLight('#ffd3a0', 0); rimL.position.set(-24, 12, -26);
  const rimR = new THREE.DirectionalLight('#ffd3a0', 0); rimR.position.set(26, 16, -22);
  scene.add(key, key.target, fill, rimL, rimR);

  // --- skin
  const u = {
    uHol: { value: 0 }, uSag: { value: 0 }, uVol: { value: 0 }, uOpen: { value: 0 }, uMask: { value: [1, 1, 1, 1, 1] }, uRed: { value: new THREE.Color('#c0101a') },
    uFade: { value: new THREE.Vector2(-17.6, -9.5) }, uKeyI: { value: 0 }, uKey: { value: new THREE.Vector3(-26, 30, 34).normalize() },
  };
  const skin = skinMaterial(u, { map: skinMap, normal: skinRelief, m: skinMix });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MORPH_PARS} attribute vec4 aData; varying float vO; varying vec3 vP;`)
      .replace('#include <begin_vertex>', `vec3 transformed = ${MORPH}; vO = aData.z; vP = position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uOpen; varying float vO; varying vec3 vP; ${OPENED}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (vO > .535 && opened(vP, uOpen, .5) > .5) discard;`);
  };
  const face = new THREE.Mesh(geometry, skin);
  face.castShadow = face.receiveShadow = true; face.customDepthMaterial = depth; face.renderOrder = 3; face.frustumCulled = false;
  head.add(face);
  // the inside of the mesh, so the lid and lip seams read as dark lines instead of holes
  const inner = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#4a2f2a', side: THREE.BackSide, transparent: true }));
  inner.material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MORPH_PARS} varying float vY;`)
      .replace('#include <begin_vertex>', `vec3 transformed = ${MORPH}; vY = position.y;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vY;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a *= smoothstep(-8., -5., vY);`);
  };
  inner.renderOrder = 2.5; inner.frustumCulled = false; head.add(inner);

  // the hair is gathered in a low bun; only drawn when the painted skin (and so the hair) is there
  if (skinMap && skinMix) {
    const g = new THREE.SphereGeometry(1, hi ? 56 : 36, hi ? 40 : 26), p = g.attributes.position, ring = new Float32Array(p.count * 3), along = new Float32Array(p.count * 3);
    const out = new THREE.Vector3(0, -0.16, -1).normalize(), ex = new THREE.Vector3(1, 0, 0), ey = new THREE.Vector3().crossVectors(ex, out), q = new THREE.Vector3(), t = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i); const lon = Math.atan2(q.z, q.x), lat = Math.acos(THREE.MathUtils.clamp(q.y, -1, 1)), turn = lat + 0.16 * Math.sin(lon + 1) + 0.07 * Math.sin(lon * 3);
      const r = (1 + 0.05 * Math.sin(turn * 6.2)) * (0.95 + 0.05 * Math.sin(lon * 2 + 0.6)) * (1 - 0.16 * Math.exp(-lat * lat * 9)), s = Math.sin(lat) * r, c = Math.cos(lat) * r;       // y of the ball points out of the head
      t.set(0, 3.3, -9.3).addScaledVector(ex, Math.cos(lon) * s * 2.95).addScaledVector(ey, Math.sin(lon) * s * 2.6).addScaledVector(out, c * 1.95);
      p.setXYZ(i, t.x, t.y, t.z); ring.set([turn, Math.cos(lon), Math.sin(lon)], i * 3);
      t.set(0, 0, 0).addScaledVector(ex, -Math.sin(lon)).addScaledVector(ey, Math.cos(lon)); along.set([t.x, t.y, t.z], i * 3);
    }
    g.setAttribute('aRing', new THREE.BufferAttribute(ring, 3)); g.setAttribute('aAlong', new THREE.BufferAttribute(along, 3)); g.computeVertexNormals();
    const bun = new THREE.Mesh(g, bunMaterial(u)); bun.castShadow = bun.receiveShadow = true; bun.frustumCulled = false; bun.renderOrder = 2.8; head.add(bun);
  }

  // --- marks that sit on the skin and move with it
  const morph = (a, out, off = 0) => { const h = Math.max(0, cur.hollow); return out.set(
    a[0] + a[6] * h + a[9] * cur.sag + a[3] * off,
    a[1] + a[7] * h + a[10] * cur.sag + a[4] * off,
    a[2] + a[8] * h + a[11] * cur.sag + a[5] * off); };
  const cur = { ...REST }, target = { ...REST };

  // --- what lies beneath: loaded after the face is on screen, shown where the skin turns clear
  const ligNow = marks.ligaments.map(() => 1), ligAim = ligNow.slice(), zoneAim = [1, 1, 1, 1, 1];
  const tissue = tissueMaterials(u, ligNow), under = new THREE.Group(); under.visible = false; head.add(under);
  const file = `${base}anatomy-${hi ? 'hi' : 'lo'}.bin`;
  let ready = null; // only fetched if a page opens the skin; the LVL pages now mark the ligaments on the skin instead
  const anatomy = () => ready ??= loadTissue(file).catch(() => new Promise((r) => setTimeout(r, 2500)).then(() => loadTissue(file))).then((g) => {
    [['body', 2.7], ['ligaments', 2.8]].forEach(([k, order]) => {
      const m = new THREE.Mesh(g[k], tissue[k]); m.renderOrder = order; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = k === 'ligaments'; m.customDepthMaterial = tissue.shadow; under.add(m);
    });
    loaded = true; dirty = true;
  }).catch((e) => console.warn('Anatomy not available', e));
  let loaded = false;

  const liftMat = new THREE.ShaderMaterial({
    transparent: true, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(INK) }, uA: { value: 1 } },
    vertexShader: `attribute float aOff; varying float vT; varying float vO; void main(){ vT = uv.x; vO = aOff; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uT, uA; uniform vec3 uC; varying float vT; varying float vO; void main(){ float t = clamp(uT * 1.6 - vO * .6, 0., 1.); if (vT > t || t <= 0.) discard; gl_FragColor = vec4(uC, uA * smoothstep(0., .22, vT)); }`,
  });
  const arrows = marks.lift.map((path, k) => {
    const pts = path.map((a, i) => { const t = i / (path.length - 1), off = 0.28 + Math.sin(t * Math.PI) * 0.5 + t * 0.35; return new THREE.Vector3(a[0] + a[3] * off, a[1] + a[4] * off, a[2] + a[5] * off); });
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 48, 0.1, 8);
    g.setAttribute('aOff', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k / marks.lift.length), 1));
    const tube = new THREE.Mesh(g, liftMat); tube.renderOrder = 5;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.0, 20), new THREE.MeshBasicMaterial({ color: INK, transparent: true })); cone.renderOrder = 5;
    head.add(tube, cone);
    return { curve, cone, off: k / marks.lift.length };
  });

  // --- ligaments marked on the skin, the way a clinician marks a face before treatment: a dotted line along each one and a peg where it holds
  const PEN = new THREE.Color('#2c5a70'), PEN_RIM = new THREE.Color('#fbf4ea');
  const penU = { uHol: u.uHol, uSag: u.uSag, uT: { value: 0 }, uOn: { value: ligNow }, uC: { value: PEN }, uR: { value: PEN_RIM }, uTime: { value: 0 } };
  const PEN_V = `attribute vec3 aH, aS; attribute vec4 aM; uniform float uHol, uSag; varying vec4 vM; void main(){ vM = aM; vec3 p = position + aH * max(uHol, 0.) + aS * uSag; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`;
  const penMat = (frag) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: penU, vertexShader: PEN_V,
    fragmentShader: `uniform float uT, uOn[8], uTime; uniform vec3 uC, uR; varying vec4 vM;
      float grow(float li){ return clamp((uT * 1.45 - li / 8. * .45) * 1.6, 0., 1.); }
      void main(){ int li = int(vM.x + .5); float on = uOn[li], f = clamp((on - 1.) / .35, 0., 1.), a = clamp(on, 0., 1.); vec4 o = vec4(0.); ${frag}
        if (o.a < .004) discard; gl_FragColor = o;
        #include <colorspace_fragment>
      }` });
  // dots along the line: y is the distance along it, z how far along (0 to 1), w across (-1 to 1)
  const DOT = .42, HW = .16;
  const lineMat = penMat(`if (vM.z > grow(vM.x)) discard; vec2 q = vec2((fract(vM.y / ${DOT}) - .5) * ${DOT}, vM.w * ${HW}); float r = mix(.1, .135, f), d = length(q);
    o = vec4(uC, a * (1. - smoothstep(r - .025, r, d)) * .92);`);
  // the peg: a filled dot with a pale rim and, when it is the one picked, a ring that breathes out from it
  const pegMat = penMat(`float g = grow(vM.x); if (g < .02) discard; float d = length(vM.zw) / min(1., g * 3.), k = mix(.36, .42, f);
    float core = 1. - smoothstep(k - .04, k, d), rim = 1. - smoothstep(k + .12, k + .16, d), ring = f * (1. - smoothstep(.025, .055, abs(d - (.7 + .12 * sin(uTime * 2.2))))) * .85;
    o = vec4(mix(uR, uC, core), max(rim * .96, ring) * a); if (core < .5 && rim < .5) o.rgb = uC;`);
  const ligGeo = (() => {
    const P = [], H = [], S = [], M = [], I = [], pegs = []; let v = 0;
    const lerp = (a, b, t, k) => a[k] + (b[k] - a[k]) * t, at = (path, t, k0) => { const f = t * (path.length - 1), i = Math.min(path.length - 2, Math.floor(f)); return [0, 1, 2].map((j) => lerp(path[i], path[i + 1], f - i, k0 + j)); };
    const n = new THREE.Vector3(), tg = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3();
    marks.ligaments.forEach((lig, li) => {
      const all = lig.paths.flat(), mean = [0, 1, 2].map((j) => all.reduce((s, a) => s + a[j], 0) / all.length);
      const peg = all.reduce((best, a) => (Math.hypot(a[0] - mean[0], a[1] - mean[1], a[2] - mean[2]) < Math.hypot(best[0] - mean[0], best[1] - mean[1], best[2] - mean[2]) ? a : best));
      pegs.push({ id: lig.id, label: lig.label, a: peg });
      lig.paths.forEach((path) => {
        if (path.length < 2) return;
        const curve = new THREE.CatmullRomCurve3(path.map((a) => new THREE.Vector3(a[0], a[1], a[2]))), N = Math.max(8, Math.round(curve.getLength() / .06));
        let dist = 0, prev = null;
        for (let i = 0; i <= N; i++) {
          const t = i / N; curve.getPoint(t, p); n.fromArray(at(path, t, 3)).normalize(); curve.getTangent(t, tg); b.crossVectors(n, tg).normalize();
          if (prev) dist += p.distanceTo(prev); prev = (prev || new THREE.Vector3()).copy(p);
          const h = at(path, t, 6), s = at(path, t, 9);
          for (const side of [-1, 1]) { P.push(p.x + n.x * .09 + b.x * HW * side, p.y + n.y * .09 + b.y * HW * side, p.z + n.z * .09 + b.z * HW * side); H.push(...h); S.push(...s); M.push(li, dist, t, side); }
          if (i) I.push(v - 2, v - 1, v, v - 1, v + 1, v); v += 2;
        }
      });
    });
    const line = new THREE.BufferGeometry(); line.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); line.setAttribute('aH', new THREE.Float32BufferAttribute(H, 3)); line.setAttribute('aS', new THREE.Float32BufferAttribute(S, 3)); line.setAttribute('aM', new THREE.Float32BufferAttribute(M, 4)); line.setIndex(I);
    const Q = [], QH = [], QS = [], QM = [], QI = []; let w = 0;
    pegs.forEach(({ a }, li) => {
      n.set(a[3], a[4], a[5]).normalize(); b.set(0, 1, 0).cross(n).normalize(); tg.crossVectors(n, b);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { Q.push(a[0] + n.x * .07 + (b.x * x + tg.x * y) * .62, a[1] + n.y * .07 + (b.y * x + tg.y * y) * .62, a[2] + n.z * .07 + (b.z * x + tg.z * y) * .62); QH.push(a[6], a[7], a[8]); QS.push(a[9], a[10], a[11]); QM.push(li, 0, x, y); }
      QI.push(w, w + 1, w + 2, w, w + 2, w + 3); w += 4;
    });
    const dots = new THREE.BufferGeometry(); dots.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); dots.setAttribute('aH', new THREE.Float32BufferAttribute(QH, 3)); dots.setAttribute('aS', new THREE.Float32BufferAttribute(QS, 3)); dots.setAttribute('aM', new THREE.Float32BufferAttribute(QM, 4)); dots.setIndex(QI);
    return { line, dots, pegs };
  })();
  const penLine = new THREE.Mesh(ligGeo.line, lineMat), penPegs = new THREE.Mesh(ligGeo.dots, pegMat);
  penLine.renderOrder = 4; penPegs.renderOrder = 4.1; penLine.frustumCulled = penPegs.frustumCulled = false; head.add(penLine, penPegs);

  // --- halo: the lit ring on the clinic wall
  const haloGroup = new THREE.Group(); haloGroup.position.z = -16; scene.add(haloGroup);
  const R = 16.5;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.34, 20, 160), new THREE.MeshBasicMaterial({ color: '#ffe9c8', transparent: true, toneMapped: false }));
  ring.renderOrder = 1;
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uI: { value: 0 }, uDark: { value: 0 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uI, uDark; varying vec2 vP; void main(){ float r = length(vP), d = abs(r - ${R.toFixed(1)});
      float g = exp(-d * .34) * .62 + exp(-d * 1.5) * .5; float inner = smoothstep(${R.toFixed(1)}, 0., r) * .10;
      float a = (g + inner) * uI * smoothstep(40., 24., r); vec3 c = mix(vec3(1., .80, .54), vec3(1., .72, .38), uDark); gl_FragColor = vec4(c, a * mix(.62, .72, uDark)); }`,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(84, 84), glowMat); glow.renderOrder = 0;
  haloGroup.add(glow, ring);

  // --- mist
  const cloud = cloudTexture();
  const fogMat = (front) => new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uMap: { value: cloud }, uT: { value: 0 }, uA: { value: 0 }, uAspect: { value: 1.6 }, uC: { value: new THREE.Color('#f0e6da') } },
    vertexShader: SCREEN_VERT,
    fragmentShader: `uniform sampler2D uMap; uniform float uT, uA, uAspect; uniform vec3 uC; varying vec2 vUv;
      void main(){ vec2 p = vec2(vUv.x * uAspect, vUv.y);
        float a = texture2D(uMap, p * ${front ? '.42' : '.30'} + vec2(uT * ${front ? '.011' : '-.006'}, uT * .002)).r;
        float b = texture2D(uMap, p * ${front ? '.95' : '.70'} + vec2(uT * -.016, uT * .004) + a * .12).r;
        float n = a * .68 + b * .42;
        float band = ${front ? 'smoothstep(.43, -.03, vUv.y + (n - .5) * .30)' : 'smoothstep(.95, .05, vUv.y + (n - .5) * .5) * .6'};
        gl_FragColor = vec4(mix(uC, uC * 1.0 + vec3(.085) * step(.4, uC.r), smoothstep(.35, .95, n)), clamp(band * (.35 + n * 1.05), 0., 1.) * uA);
        #include <colorspace_fragment>
      }`,
  });
  const fogBack = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fogMat(false)), fogFront = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fogMat(true));
  fogBack.renderOrder = 2; fogFront.renderOrder = 9; fogBack.frustumCulled = fogFront.frustumCulled = false;
  scene.add(fogBack, fogFront);

  // --- size
  let W = 1, H = 1, visW = 1, visH = 1;
  const resize = () => {
    W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, hi ? 2 : 1.75, Math.sqrt(7.2e6 / (W * H)))); // very large windows are drawn a little softer, not slower
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * DIST; visW = visH * camera.aspect;
    fogBack.material.uniforms.uAspect.value = fogFront.material.uniforms.uAspect.value = camera.aspect;
  };
  resize();
  const ro = new ResizeObserver(() => { resize(); dirty = true; }); ro.observe(canvas);

  const pointer = { x: 0, y: 0, cx: 0, cy: 0 };
  if (!still && !calm && matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { pointer.x = e.clientX / innerWidth - 0.5; pointer.y = e.clientY / innerHeight - 0.5; }, { passive: true });

  const v3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
  let dirty = true, last = 0, time = 0, running = false, raf = 0, drift = false;
  const frameCbs = new Set();
  const clamp01 = THREE.MathUtils.clamp;

  const draw = () => {
    u.uHol.value = cur.hollow; u.uSag.value = cur.sag; u.uVol.value = cur.vol; u.uOpen.value = loaded ? cur.open : 0; canvas.style.opacity = cur.opacity > 0.995 ? '' : cur.opacity.toFixed(3);
    rig.position.set(cur.x * visW, cur.y * visH, 0); rig.scale.setScalar(cur.scale);
    head.rotation.set(cur.pitch + pointer.cy * 0.07, cur.yaw + pointer.cx * 0.16 + (still || calm ? 0 : Math.sin(time * 0.45) * 0.035 * cur.fog), 0);
    key.target.position.copy(rig.position); key.position.set(rig.position.x - 26, rig.position.y + 30, 34);
    const d = cur.dark;
    key.intensity = 2.7 - d * 1.6; u.uKeyI.value = key.intensity; fill.intensity = 0.55 - d * 0.35; scene.environmentIntensity = 0.34 - d * 0.2;
    rimL.intensity = rimR.intensity = cur.halo * (1.1 + d * 4.2);
    u.uLig.value = cur.lig; under.visible = loaded && cur.open > 0.002; if (target.open > 0) anatomy();
    penU.uT.value = cur.open > 0.002 ? 0 : cur.lig; penU.uTime.value = time; penLine.visible = penPegs.visible = penU.uT.value > 0.003;
    liftMat.uniforms.uT.value = cur.lift; liftMat.uniforms.uC.value.set(INK).lerp(WHITE, d);
    arrows.forEach(({ curve, cone, off }) => {
      const t = clamp01(cur.lift * 1.6 - off * 0.6, 0, 1); cone.visible = t > 0.06; if (!cone.visible) return;
      curve.getPointAt(t, v3); cone.position.copy(v3); curve.getTangentAt(t, nrm); cone.quaternion.setFromUnitVectors(up, nrm); cone.scale.setScalar(Math.min(1, t * 2.4)); cone.material.color.set(INK).lerp(WHITE, d);
    });
    haloGroup.position.x = (cur.x + cur.haloX) * visW * 1.15; haloGroup.position.y = (cur.y + cur.haloY) * visH * 1.15 + 1.5 * cur.scale; haloGroup.scale.setScalar(cur.scale);
    haloGroup.visible = cur.halo > 0.003; ring.material.opacity = cur.halo; glowMat.uniforms.uI.value = cur.halo * (0.55 + d * 0.45); glowMat.uniforms.uDark.value = d;
    for (const f of [fogBack, fogFront]) { f.visible = cur.fog > 0.003; f.material.uniforms.uA.value = cur.fog; f.material.uniforms.uT.value = time; f.material.uniforms.uC.value.set('#f0e6da').lerp(new THREE.Color('#1a110a'), d); }
    renderer.render(scene, camera);
    frameCbs.forEach((f) => f(api));
  };

  const tick = (now) => {
    raf = running ? requestAnimationFrame(tick) : 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; time += dt;
    const k = 1 - Math.exp(-dt * 7.5);
    for (const key in target) { const diff = target[key] - cur[key]; if (Math.abs(diff) > 1e-5) { cur[key] += diff * k; dirty = true; } }
    const px = pointer.x - pointer.cx, py = pointer.y - pointer.cy; if (Math.abs(px) + Math.abs(py) > 1e-4) { pointer.cx += px * k * 0.6; pointer.cy += py * k * 0.6; dirty = true; }
    const ease = (now_, aim) => { for (let i = 0; i < aim.length; i++) { const diff = aim[i] - now_[i]; if (Math.abs(diff) > 1e-3) { now_[i] += diff * k; dirty = true; } } };
    ease(ligNow, ligAim); ease(u.uMask.value, zoneAim);
    if (cur.fog > 0.003 && !calm) { drift = !drift; if (drift) dirty = true; }
    if (penLine.visible && ligNow.some((v) => v > 1.01) && !calm) dirty = true; // the picked peg's ring breathes // mist alone needs only every other frame
    if (dirty) { dirty = false; draw(); }
  };

  const api = {
    marks, state: cur, target, canvas, pegs: ligGeo.pegs, ligNow, get ready() { return anatomy(); }, get anatomy() { return loaded; },
    set(next, jump = false) { Object.assign(target, next); if (jump) Object.assign(cur, target); dirty = true; },
    // show only some ligaments and zones; no argument shows them all
    focus(f, strength = 1.25) {
      marks.ligaments.forEach((l, i) => { ligAim[i] = f ? (f.ligs.includes(l.id) ? strength : 0) : 1; });
      marks.zones.forEach((z, i) => { zoneAim[i] = f ? (f.zones.includes(z.id) ? 1 : 0) : 1; });
      if (still) { ligAim.forEach((v, i) => { ligNow[i] = v; }); u.uMask.value = zoneAim.slice(); } dirty = true;
    },
    start() { if (running || still) return; running = true; last = performance.now(); raf = requestAnimationFrame(tick); },
    stop() { running = false; cancelAnimationFrame(raf); },
    renderOnce() { Object.assign(cur, target); draw(); },
    onFrame(f) { frameCbs.add(f); dirty = true; return () => frameCbs.delete(f); },
    // screen position of a mark, in canvas pixels; `front` is false when it has turned away
    project(a, off = 0) {
      morph(a, v3, off); head.localToWorld(v3); const z = nrm.set(a[3], a[4], a[5]).applyQuaternion(head.quaternion).z;
      v3.project(camera); return { x: (v3.x * 0.5 + 0.5) * W, y: (-v3.y * 0.5 + 0.5) * H, front: z > -0.05, facing: z };
    },
  };
  // the browser may take the graphics context away and give it back
  let lost = 0; const root = document.documentElement;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = setTimeout(() => root.classList.add('no-gl'), 2500); });
  canvas.addEventListener('webglcontextrestored', () => { clearTimeout(lost); root.classList.remove('no-gl'); studio(); resize(); dirty = true; });
  return api;
}
