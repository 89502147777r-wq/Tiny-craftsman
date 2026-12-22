import * as THREE from 'three';
import { TRAY, MODEL_SCALE, SOIL_TILE } from '../config.js';
import { loadModel } from './machines/models.js';

// The street round the plot (the place «Улица»): the road with its kerbs and pavements, ready-made neighbour houses on their
// lots all round, fences, hedges, trees, cars, lamps — and a wood closing the view on every side, so nothing breaks off: the
// road curves away behind the houses at both ends and goes in among the trees; the photo (mountains) begins behind the crowns.
// Everything is in metres in one group (the plot's middle at 0, the street at −z), a kind of thing one InstancedMesh a material.
// What stands between the camera and what it looks at melts away (a house across the road would hide the plot).
export const RO = 141;                                     // the ground's edge (m)
export const HX = TRAY.innerX / 2 * MODEL_SCALE, HZ = TRAY.innerZ / 2 * MODEL_SCALE;
const ROAD = 3, WALK = 1.8, KERB = 0.12, ROADZ = -20;       // half the carriageway, the pavement with its kerb, the kerb's height, the road's axis
export const ROAD_LANE = ROADZ + 1.5;                       // the lane on the owner's side (z, m)
const PI = Math.PI;

// ---- the plan ------------------------------------------------------------------------------------------------------------
// houses: [model, x, z, yaw] (front +z at yaw 0)
export const HOUSES = [
  // across the road
  ['house10', -36, -37.6, 0], ['house1', -12, -39, 0], ['house8', 13, -36.6, 0], ['house4', 32, -37.6, 0], ['house11', 55, -37.8, 0],
  // to the left and to the right along the owner's side
  ['house11', -32, -2, PI], ['house4', -56, -2.4, PI], ['house8', -82, -5, PI - 0.4], ['house10', 30, -2.4, PI], ['house8', 53, -1.4, PI],
  // behind
  ['house4', -34, 29, 0], ['house1', -6, 30, 0], ['house11', 24, 29, 0], ['house10', 50, 29, 0],
  // the next row, over the roofs across the road; beyond the bends
  ['house11', -20, -74, 0], ['house8', 6, -72, 0], ['house10', 30, -75, 0], ['house1', 60, -73, 0], ['house10', 92, 0, -PI / 2], ['house1', 95, 28, -PI / 2], ['house8', -94, -52, PI / 2],
];
export const SIZE = { house1: [19.5, 15.5, 8.6], house4: [9.4, 12.7, 9.4], house8: [10.9, 10.4, 3.8], house10: [7.9, 12.7, 6.8], house11: [17.1, 13.2, 5] };
// driveways: [x, z where it ends, side (−1 across the road, 1 the owner's), width]; the owner's own: a way in for the trucks
export const DRIVES = [[-29, -40, -1, 3.2], [0.4, -40, -1, 3.2], [21, -38, -1, 3.2], [39, -40, -1, 3.2], [43.4, -36, -1, 3.2],
  [-20.8, 0, 1, 3], [-48, 0, 1, 3.2], [23, 0, 1, 3], [44.5, 0, 1, 3], [11, -HZ, 1, 4.5]];
const CARS = [[-29, -36, 0, 0], [21, -34.5, PI, 1], [-48, -3, 0, 2], [44.5, -3.5, PI, 3], [-9, ROADZ - 1.95, PI / 2, 4], [36, ROADZ - 1.95, PI / 2, 1], [0.4, -36.5, PI, 2]];
const CAR_COL = [0xffffff, 0x9fb4c8, 0xc8b9a6, 0x8f9690, 0xd8d8d8];
// fences: [x0, z0, x1, z1]
const FB = HZ + 0.4, FX = HX + 0.35;
export const FENCES = [
  [-FX, -HZ + 0.2, -FX, FB], [FX, -HZ + 0.2, FX, FB], [-FX, FB, FX, FB],
  [-45, -8, -45, FB], [-68, FB, -FX, FB], [-68, -8, -68, FB], [41, -8, 41, FB], [FX, FB, 65.5, FB],
  [-48, FB, -48, 44], [-20, FB, -20, 44], [10, FB, 10, 44], [38, FB, 38, 44], [62, FB, 62, 44], [-48, 44, 62, 44],
  [-46, -32, -46, -55], [-27, -32, -27, -55], [3, -32, 3, -55], [23, -32, 23, -55], [41, -32, 41, -55], [67, -32, 67, -55], [-46, -55, 67, -55],
];
// the road's axis: straight past the plot, then away round a bend at both ends — to the wood
export function roadPath() {
  const p = [];
  for (let z = -140; z < -45; z += 3) { const u = Math.max(0, (-60 - z) / 80); p.push([-73 - 14 * u * u, z]); }
  for (let a = 0; a < 90; a += 4) { const t = a * PI / 180; p.push([-48 - 25 * Math.cos(t), -45 + 25 * Math.sin(t)]); }
  for (let x = -48; x < 48; x += 0.6) p.push([x, ROADZ]);
  for (let a = 0; a <= 90; a += 4) { const t = a * PI / 180; p.push([48 + 25 * Math.sin(t), 5 - 25 * Math.cos(t)]); }
  for (let z = 8; z < 141; z += 3) { const u = Math.max(0, (z - 40) / 90); p.push([73 + 16 * u * u, z]); }
  return p.filter(([x, z]) => Math.hypot(x, z) < RO - 1);   // (to the edge of the ground, in the wood)
}
let _rp = null;
export const toRoad = (x, z) => { _rp ||= roadPath(); let d = 1e9; for (const [a, b] of _rp) d = Math.min(d, (a - x) ** 2 + (b - z) ** 2); return Math.sqrt(d); };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const houseHit = (x, z, m) => HOUSES.some(([k, hx, hz, a]) => { const c = Math.cos(a), s = Math.sin(a), dx = x - hx, dz = z - hz, [w, d] = SIZE[k]; return Math.abs(dx * c - dz * s) < w / 2 + m && Math.abs(dx * s + dz * c) < d / 2 + m; });
const driveHit = (x, z, m) => DRIVES.some(([dx, ze, s, w]) => Math.abs(x - dx) < w / 2 + m && (s < 0 ? z > ze - 4 && z < ROADZ : z < ze + 4 && z > ROADZ));
// the trees: near ones [x, z, kind, height, yaw], and the wood round it all [x, z, kind, height]
export function treePlan() {
  const R = rng(4177), near = [], far = [], free = (x, z, r, list, gap) => toRoad(x, z) > ROAD + WALK + r && !houseHit(x, z, r) && !driveHit(x, z, 0.8) && (Math.abs(x) > HX + 5 || Math.abs(z) > HZ + 5) && list.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > gap * gap);
  // (picked places: the front gardens, the corners of the lots behind)
  for (const [x, z, k, h] of [[-24, -28.2, 0, 7.5], [6, -28.4, 1, 6.5], [26.4, -28.4, 0, 7], [-43, -29.5, 2, 9], [64, -30, 1, 7.5], [-41.8, -11.4, 1, 6.5], [38.6, -11, 0, 7.5], [-26, 20.5, 0, 8], [6, 20, 2, 9], [34, 20.5, 1, 7], [-24, 40, 1, 7.5], [14, 40, 0, 8.5]]) near.push([x, z, k, h, R() * 6.28]);
  for (let i = 0; i < 2600 && near.length < 74; i++) { const x = (R() * 2 - 1) * 100, z = (R() * 2 - 1) * 88; if (Math.hypot(x, z) < 92 && free(x, z, 2.6, near, 7)) near.push([x, z, Math.floor(R() * 4) % 4, 5.5 + R() * 4.5, R() * 6.28]); }
  for (let i = 0; i < 40000 && far.length < 1000; i++) {
    const a = R() * 2 * PI, r = 52 + 86 * Math.sqrt(R()), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > -57 && z < 47 && x > -70 && x < 68) continue;                                   // (the lots)
    if (r < 84 && R() < 0.55) continue;                                                       // (thinner towards the houses)
    if (z > -66 && z < -57 && Math.abs(x) < 60) continue;
    if ((r < 116 ? toRoad(x, z) > ROAD + 4.5 : true) && !houseHit(x, z, 4) && near.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > 16) && far.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > (r > 112 ? 9 : 17))) far.push([x, z, Math.floor(R() * 4), 7 + R() * 4 + (r > 108 ? 3 : 0)]);
  }
  return { near, far };
}
// hedges: pieces 2 m long along the front gardens across the road and the owner's side
function hedgePlan() {
  const out = [];
  for (const [x0, x1, z] of [[-45, 66, -26.3], [-44.5, -20.4, -13.4], [20.4, 40.5, -13.4]]) for (let x = x0 + 1; x < x1; x += 1.7) if (!driveHit(x, z + (z < ROADZ ? 1 : 0), 1.1) && !HOUSES.some(([, hx, hz]) => Math.abs(hx - x) < 1.5 && (hz < ROADZ) === (z < ROADZ) && Math.abs(hz - z) < 20)) out.push([x, z, 0]);
  return out;
}

// ---- the pieces --------------------------------------------------------------------------------------------------------------
// a crown: sprays of leaves (cards) over a ball drawn out — full from every side, 2 triangles a card; its light as a ball's
function crown(seed, n, [rx, ry, rz], cy, size, box = false) {
  const R = rng(seed), pos = [], nor = [], uv = [], col = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + 0.5) / n, t = i * 2.39996 + R() * 0.7, r = Math.sqrt(1 - y * y), k = 0.62 + 0.38 * Math.sqrt(R());
    d.set(Math.cos(t) * r, y, Math.sin(t) * r);
    if (box) { const m = Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)); d.multiplyScalar(0.92 / m); }
    const c = [d.x * rx * k, cy + d.y * ry * k, d.z * rz * k];
    // (the card across its spoke, tilted at random)
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()).multiply(new THREE.Quaternion().setFromEuler(e.set((R() - 0.5) * 1.7, (R() - 0.5) * 1.7, R() * 6.28)));
    const s = size * (0.8 + 0.45 * R()); a.set(s / 2, 0, 0).applyQuaternion(q); b.set(0, s / 2, 0).applyQuaternion(q);
    const v = pos.length / 3, sh = (0.62 + 0.38 * k) * (0.72 + 0.28 * (d.y * 0.5 + 0.5)) * (0.9 + 0.2 * R());
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [c[0] + a.x * u + b.x * w, c[1] + a.y * u + b.y * w, c[2] + a.z * u + b.z * w]; pos.push(...p);
      const N = new THREE.Vector3(p[0] / rx, (p[1] - cy) / ry + 0.35, p[2] / rz).normalize(); nor.push(N.x, N.y, N.z); uv.push((u + 1) / 2, (w + 1) / 2); col.push(sh, sh, sh);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  return geo(pos, nor, uv, idx, col);
}
function geo(pos, nor, uv, idx, col) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); if (!nor) g.computeVertexNormals(); return g;
}
// a model's meshes with their places baked in, plain floats (the files are quantized)
function parts(scene) {
  scene.updateMatrixWorld(true); const out = [];
  scene.traverse((o) => { if (!o.isMesh) return; const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(o.geometry.attributes)) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } g.setIndex(o.geometry.index); g.applyMatrix4(o.matrixWorld); out.push({ g, m: o.material }); });
  return out;
}
// one crown variant: its trunk's model, the crown's radii, its middle, sprays, tint (the tree 1 m tall: scaled by its height)
const KINDS = [
  { trunk: 'tree_c', r: [0.34, 0.30, 0.34], cy: 0.66, n: 130, s: 0.27, tint: 0xffffff },
  { trunk: 'tree_c', r: [0.40, 0.27, 0.38], cy: 0.68, n: 140, s: 0.28, tint: 0xd9e6a8 },
  { trunk: 'tree_a', r: [0.27, 0.37, 0.27], cy: 0.60, n: 130, s: 0.25, tint: 0xa9c79a },
  { trunk: 'tree_a', r: [0.15, 0.43, 0.15], cy: 0.53, n: 110, s: 0.17, tint: 0x8fb08a },   // (a slender one)
];

// ---- the shaders' common pieces --------------------------------------------------------------------------------------------------
const FADE_V = '#include <common>\nattribute float aFade; varying float vFade;', FADE_F = `#include <common>
  varying float vFade; void tcMelt() { if (vFade > 0.001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vFade) discard; }`;
function melts(m, extra) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', FADE_V).replace('#include <project_vertex>', '#include <project_vertex>\nvFade = aFade; if (aFade > 0.99) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FADE_F).replace('#include <map_fragment>', 'tcMelt();\n#include <map_fragment>');
    extra?.(sh);
  };
  m.customProgramCacheKey = () => 'street-' + (extra ? extra.key : 'melt');
  return m;
}

export class Street {
  constructor(app, backdrop) {
    this.app = app; this.bd = backdrop;
    this.group = new THREE.Group(); this.group.name = 'street';
    this.group.scale.setScalar(1 / MODEL_SCALE); this.group.position.y = TRAY.soil - 0.0012;
    this.group.visible = false;
    this.items = [];          // what may stand in the way: { x, z, r, h, set(fade), f }
    this.U = { tShade: { value: null }, uShade: { value: 0 }, uNight: { value: 0 }, uLamps: { value: [] } };
    this.casters = new THREE.Scene(); this.sunKey = '';
    app.scene.add(this.group);
  }

  load() { return (this._p ||= this._build()); }

  async _build() {
    const names = [...new Set(HOUSES.map((h) => h[0]))], tex = (u) => this.bd._photo(u);
    const [lawn, asph, pave, planks, leaf, lamp, car, ta, tc, ...hs] = await Promise.all([
      tex('assets/textures/lawn/col.jpg'), tex('assets/textures/asphalt_04/diff.jpg'), tex('assets/textures/concrete_pavement/diff.jpg'), tex('assets/textures/raw_plank_wall/diff.jpg'), tex('assets/textures/leaf_cluster/diff.webp'),
      loadModel('street/lamp'), loadModel('street/car'), loadModel('street/tree_a'), loadModel('street/tree_c'), ...names.map((n) => loadModel('street/' + n)),
    ]);
    for (const t of [lawn, asph, pave, planks]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; }
    leaf.generateMipmaps = true;
    this._roads(asph, pave); this._ground(lawn);
    // the houses
    names.forEach((n, i) => {
      const at = HOUSES.filter((h) => h[0] === n), T = [0xffffff, 0xf4ead8, 0xe2e8ec, 0xf0e2d2, 0xe6ece0];
      this._inst(parts(hs[i].scene), at.map(([, x, z, a]) => [x, 0, z, a, 1]), { r: Math.hypot(SIZE[n][0], SIZE[n][1]) / 2, h: SIZE[n][2], tint: at.map((_, k) => T[(k * 2 + i) % 5]), glow: true, near: 45 });
    });
    this._inst(parts(car.scene), CARS.map(([x, z, a]) => [x, 0.03, z, a, 1]), { r: 2.2, h: 1.4, tint: CARS.map((c) => CAR_COL[c[4 - 1]]), only: /Body/ });
    this._lamps(parts(lamp.scene)); this._fences(planks); this._trees(leaf, { tree_a: parts(ta.scene), tree_c: parts(tc.scene) });
    this.target = new THREE.WebGLRenderTarget(2048, 2048, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
    this.U.tShade.value = this.target.texture;
    return this;
  }

  // the same thing at many places: one InstancedMesh a material; at: [x, y, z, yaw, scale | [sx, sy, sz]]
  _inst(ps, at, o = {}) {
    const n = at.length, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), C = new THREE.Color();
    fade.setUsage(THREE.DynamicDrawUsage);
    const mats = at.map(([x, y, z, a, s]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(Y, a), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)).clone());
    const close = o.near ? at.map((p, i) => i).filter((i) => Math.abs(at[i][0]) < o.near && at[i][2] > ROADZ && at[i][2] < o.near) : [];
    for (const { g, m } of ps) {
      const mat = o.mat || this._mat(m, o); g.setAttribute('aFade', fade);
      const I = new THREE.InstancedMesh(g, mat, n); mats.forEach((q, i) => I.setMatrixAt(i, q)); I.frustumCulled = false; I.castShadow = I.receiveShadow = false; I.name = 'street-' + (m.name || 'part');
      if (o.tint && (!o.only || o.only.test(m.name))) at.forEach((_, i) => I.setColorAt(i, C.set(o.tint[i])));
      this.group.add(I);
      // its shadow in the street's own shadow picture
      const S = new THREE.InstancedMesh(g, this._shadeMat(m), n); S.instanceMatrix = I.instanceMatrix; S.frustumCulled = false; this.casters.add(S);
      // the near ones throw a real shadow too: on the plot, on what is built there
      if (close.length) { const K = new THREE.InstancedMesh(g, m, close.length); close.forEach((i, k) => K.setMatrixAt(k, mats[i])); K.castShadow = true; K.frustumCulled = false; K.layers.set(1); K.name = 'street-shadow'; K.userData.noWet = true; this.group.add(K); }
    }
    const set = (i) => (f) => { fade.setX(i, f); fade.needsUpdate = true; };
    if (o.r) at.forEach(([x, , z, , s], i) => { const k = typeof s === 'number' ? s : 1; this.items.push({ x, z, r: o.r * k, h: o.h * k, f: 0, set: set(i) }); });
    return { fade, set };
  }
  _mat(m, o) {
    const q = m.clone(); q.metalness = 0; q.emissive?.set(0); if (/fence|leaves|solid/.test(m.name)) q.roughness = 1; q.side = THREE.DoubleSide; q.map = m.map;
    if (o.glow && /glass/i.test(m.name)) {   // (at night some of the windows are lit)
      q.roughness = 0.12; const x = (sh) => { sh.uniforms.uNight = this.U.uNight; sh.vertexShader = sh.vertexShader.replace('varying float vFade;', 'varying float vFade; varying vec3 vWin;').replace('#include <project_vertex>', '#include <project_vertex>\nvWin = floor(position / vec3(2.6, 2.7, 2.6) + 0.5) + instanceMatrix[3].xyz * 0.37;');
        sh.fragmentShader = sh.fragmentShader.replace('varying float vFade;', 'varying float vFade; varying vec3 vWin; uniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * uNight * 0.42 * step(0.62, fract(sin(dot(floor(vWin * 3.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453));'); }; x.key = 'win';
      return melts(q, x);
    }
    return melts(q);
  }
  _shadeMat(m) {
    const cut = m.alphaTest > 0 && m.map;
    this._sun ||= { value: new THREE.Vector3(0, 1, 0) };
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uSun: this._sun, tMap: { value: cut ? m.map : null } }, defines: cut ? { CUT: 1 } : {},
      vertexShader: `uniform vec3 uSun; varying vec2 vU; void main() { vU = uv; vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz; p.xz -= uSun.xz * p.y; gl_Position = vec4(p.x / 75.0, p.z / 75.0, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vU; uniform sampler2D tMap; void main() {\n#ifdef CUT\nif (texture2D(tMap, vU).a < 0.4) discard;\n#endif\ngl_FragColor = vec4(1.0); }` });
  }

  // a material lying on the ground: its texture over the place (m), the neighbours' shadows, the lamps' light
  _laid(map, tile, extra, key) {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.U, { tSoil: { value: this.app.tex.top.diff } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvP = position.xz; vMapUv = vP / ${tile.toFixed(3)};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vP; uniform sampler2D tShade; uniform sampler2D tSoil; uniform float uShade; uniform float uNight; uniform vec2 uLamps[${this.U.uLamps.value.length || 1}];
        float sH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }
        float sF(vec2 p) { return sN(p) * 0.5 + sN(p * 2.7) * 0.3 + sN(p * 7.1) * 0.2; }
        float shd(vec2 p) { vec2 u = p / 150.0 + 0.5; if (max(abs(p.x), abs(p.y)) > 74.5) return 0.0; const float e = 0.0004; return 0.25 * (texture2D(tShade, u + vec2(e, e)).r + texture2D(tShade, u + vec2(-e, e)).r + texture2D(tShade, u + vec2(e, -e)).r + texture2D(tShade, u + vec2(-e, -e)).r); }`)
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + extra)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        float sq = shd(vP) * uShade; reflectedLight.directDiffuse *= 1.0 - 0.94 * sq; reflectedLight.directSpecular *= 1.0 - sq;`)
        .replace('#include <emissivemap_fragment>', `float lg = 0.0; for (int i = 0; i < ${this.U.uLamps.value.length || 1}; i++) { vec2 q = vP - uLamps[i]; lg += 1.0 / (1.0 + dot(q, q) * 0.06) * smoothstep(17.0, 4.0, length(q)); }
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * lg * uNight * 0.55;`);
    };
    m.customProgramCacheKey = () => 'street-laid-' + key; return m;
  }
  _add(g, m) { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; }

  _roads(asph, pave) {
    const P = roadPath(), n = P.length, T = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    // the lamps: along the pavement across the road, every 28 m (their light in the ground's shader — before it is made)
    this.lampAt = []; let run = 10;
    for (let i = 1; i < n; i++) { run += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (run >= 28 && Math.hypot(...P[i]) < 88) { const [x, z] = [P[i][0] + T[i][1] * 4.3, P[i][1] - T[i][0] * 4.3]; if (driveHit(x, z, 0.5)) continue; run = 0; this.lampAt.push([x, z, Math.atan2(T[i][1], T[i][0])]); } }
    this.U.uLamps.value = this.lampAt.map(([x, z]) => new THREE.Vector2(x, z));
    const strip = (prof) => { const pos = [], idx = [], k = prof.length; P.forEach(([x, z], i) => { for (const f of prof) { const [o, y] = typeof f === 'function' ? f(x, z) : f; pos.push(x - T[i][1] * o, y, z + T[i][0] * o); } if (i) for (let j = 0; j < k - 1; j++) { const a = (i - 1) * k + j, b = a + 1, c = i * k + j, d = c + 1; idx.push(a, b, c, b, d, c); } }); return geo(pos, null, null, idx); };
    // the carriageway: a little crowned, falling to the kerbs
    this._add(strip([[-ROAD - 0.02, 0.02], [-1.5, 0.05], [0, 0.065], [1.5, 0.05], [ROAD + 0.02, 0.02]]), this._laid(asph, 3.4, `
      float wr = sF(vP * 0.35); diffuseColor.rgb *= vec3(0.44, 0.455, 0.475) * (0.8 + 0.4 * wr);`, 'asph'));
    // the pavements: the kerb, lowered at the driveways (over 0,8 m), the paving falling a little outwards
    const drop = (x, z, s) => { if (Math.abs(z - ROADZ) > 0.01) return KERB; let h = 1; for (const [dx, , sd, w] of DRIVES) if (sd === s) h = Math.min(h, Math.max(0, Math.min(1, (Math.abs(x - dx) - w / 2) / 0.8))); return 0.04 + (KERB - 0.04) * h * h * (3 - 2 * h); };
    const mp = this._laid(pave, 2.4, 'diffuseColor.rgb *= 0.95 + 0.3 * sF(vP * 0.8);', 'pave');
    // (the kerb: its own stone — a strip of its own)
    const mk = this._laid(pave, 1.1, 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.44, 0.42), 0.6) * (0.95 + 0.25 * sF(vP * 5.0)); diffuseColor.rgb *= 1.0 - 0.3 * step(0.985, fract(vP.x)) ;', 'kerb');
    for (const s of [1, -1]) {
      const y = (x, z) => drop(x, z, s), o = (d) => s * (ROAD + d), f = (d, h) => (x, z) => [o(d), h(y(x, z))], order = (a) => (s > 0 ? a : a.reverse());
      this._add(strip(order([f(0, () => 0), f(0, (h) => h - 0.015), f(0.02, (h) => h), f(0.16, (h) => h)])), mk);
      this._add(strip(order([f(0.16, (h) => h), f(WALK, (h) => Math.min(h, 0.08)), f(WALK + 0.03, () => -0.02)])), mp);
    }
    // the driveways and the paths to the doors
    const pos = [], idx = [], quad = (x0, x1, z0, z1, y0, y1) => { const v = pos.length / 3; pos.push(x0, y0, z0, x1, y0, z0, x1, y1, z1, x0, y1, z1); idx.push(v, v + 2, v + 1, v, v + 3, v + 2); };
    for (const [x, ze, s, w] of DRIVES) if (s < 0) quad(x - w / 2, x + w / 2, ze, ROADZ - ROAD - WALK + 0.02, 0.03, 0.045); else quad(x - w / 2, x + w / 2, ROADZ + ROAD + WALK - 0.02, ze, 0.045, ze < -10 ? 0.02 : 0.03);
    for (const [k, x, z, a] of HOUSES) if (Math.abs(x) < 60 && Math.abs(z) < 45 && z < 10) { const f = z < ROADZ ? z + SIZE[k][1] / 2 : z - SIZE[k][1] / 2; if (z < ROADZ) quad(x - 0.65, x + 0.65, f - 1, ROADZ - ROAD - WALK + 0.02, 0.028, 0.04); else quad(x - 0.65, x + 0.65, ROADZ + ROAD + WALK - 0.02, f + 1, 0.04, 0.028); }
    this._add(geo(pos, null, null, idx), this._laid(pave, 3.1, 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.5) * (0.85 + 0.4 * sF(vP * 0.6));', 'drive'));
  }

  _ground(lawn) {
    // grass: two scales of it, patches; the plot's own soil trodden out a little over its edge; dark, bare ground in the wood
    const m = this._laid(lawn, 2.6, `
      vec3 g2 = texture2D(map, vP / 7.3 + 0.37).rgb; float a = sF(vP * 0.12), b = sF(vP * 0.7 + 5.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, g2, 0.45) * (0.72 + 0.4 * a + 0.22 * b); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.08, 0.8), smoothstep(0.5, 0.75, sF(vP * 0.21 + 11.0)) * 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.14);
      float e = max(abs(vP.x) - ${HX.toFixed(3)}, abs(vP.y) - ${HZ.toFixed(3)}); float so = 1.0 - smoothstep(0.15, 1.1, e + (sF(vP * 1.9) - 0.5) * 1.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tSoil, vP * ${(1 / MODEL_SCALE).toFixed(5)} * ${(1 / SOIL_TILE).toFixed(3)}).rgb * vec3(0.9, 0.81, 0.68), so);
      diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(70.0, 92.0, length(vP) + (sF(vP * 0.09) - 0.5) * 26.0);`, 'grass');
    const g = this.bd.holeDisc(RO / MODEL_SCALE); g.scale(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE); this._add(g, m);
  }

  _lamps(ps) {
    const at = this.lampAt.map(([x, z, a]) => [x, 0.08, z, -a - PI / 2, 1]);
    this._inst(ps, at, { r: 0.6, h: 5.6 });
    for (const o of this.group.children) if (o.isInstancedMesh && /glass/.test(o.name) && /lamp/.test(o.material.name)) { this.bulb = o.material; this.bulb.emissive.set(0xffc27a); this.bulb.emissiveIntensity = 0; }
  }

  _fences(planks) {
    const L = 2.4, at = [], tops = [];
    for (const [x0, z0, x1, z1] of FENCES) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / L)), a = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; at.push([x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, a, [l / n / L, 1, 1]]); } }
    // a panel: boards (planks' texture), its post, a rail over it
    const box = (w, h, d, x, y, z, ru) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getY(i) / 3.4 + 0.08, p.getX(i) / ru); return g; };
    const gs = [box(L, 1.7, 0.03, 0, 0.92, 0, 1.6), box(0.1, 1.95, 0.1, -L / 2, 0.97, 0, 1.6), box(L, 0.05, 0.09, 0, 1.79, 0, 1.6)], pos = [], nor = [], uv = [], idx = [];
    for (const g of gs) { const b = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); idx.push(...Array.from(g.index.array, (i) => i + b)); }
    const m = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.9, color: 0xcfc8bc }); m.name = 'fence';
    this._inst([{ g: geo(pos, nor, uv, idx), m }], at, { r: 1.25, h: 1.9, near: 24 });
  }

  _trees(leaf, trunks) {
    const { near, far } = treePlan(), Lm = new THREE.MeshStandardMaterial({ map: leaf, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1 }); Lm.name = 'leaves';
    const flat = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; flat.key = 'leaf';
    const lm = melts(Lm.clone(), flat), kinds = KINDS.map((K, i) => {
      // the trunk to a tree 1 m tall, under the crown's middle; it ends inside the crown
      const ps = trunks[K.trunk].map(({ g, m }) => ({ g: g.clone(), m })), bb = new THREE.Box3(); ps.forEach(({ g }) => { g.computeBoundingBox(); bb.union(g.boundingBox); });
      const s = (K.cy + K.r[1] * 0.55) / bb.max.y; let tx = 0, tz = 0, n = 0; const top = bb.max.y * 0.55; ps.forEach(({ g }) => { const p = g.attributes.position; for (let j = 0; j < p.count; j++) if (p.getY(j) > top) { tx += p.getX(j); tz += p.getZ(j); n++; } });
      // (its boughs drawn in: inside the crown)
      ps.forEach(({ g }) => { const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const y = p.getY(j), q = Math.min(1, Math.max(0, (y / bb.max.y - 0.35) / 0.4)), k = 1 - 0.45 * q; p.setXYZ(j, (p.getX(j) - tx / n * q) * k * s, y * s, (p.getZ(j) - tz / n * q) * k * s); } });
      const c = crown(31 + i * 7, K.n, K.r, K.cy, K.s); return { ps, c, tint: K.tint };
    });
    const R = rng(99), C = new THREE.Color(), shade = (t) => C.set(t).multiplyScalar(0.85 + 0.3 * R()).getHex();
    kinds.forEach((K, i) => {
      const at = near.filter((t) => t[2] === i).map(([x, z, , h, a]) => [x, 0, z, a, h]); if (!at.length) return;
      const w = Math.max(...KINDS[i].r) + 0.08;
      this._inst(K.ps, at, { r: w, h: 1, near: 30 }); this._inst([{ g: K.c, m: Lm }], at, { r: w, h: 1, near: 30, mat: lm, tint: at.map(() => shade(K.tint)) });
    });
    // hedges
    const hg = crown(77, 90, [1.02, 0.58, 0.46], 0.62, 0.55, true); this._inst([{ g: hg, m: Lm }], hedgePlan().map(([x, z, a], i) => [x, 0, z, a + (i % 2) * PI, 1]), { r: 1.1, h: 1.2, mat: lm, tint: hedgePlan().map(() => shade(0xb9cf9c)) });
    this._wood(kinds, far, leaf, shade);
    this.plan = { near, far };
  }

  // the wood: pictures of the same trees, taken once from the side, each turned to the camera
  _wood(kinds, far, leaf, shade) {
    const r = this.app.renderer, W = 256, rt = new THREE.WebGLRenderTarget(W * 4, W, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace }), s = new THREE.Scene(), keep = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping, ac = r.autoClear;
    r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.setClearColor(new THREE.Color(0.07, 0.11, 0.03), 0); r.clear(); r.autoClear = false;
    const cam = new THREE.OrthographicCamera(-0.52, 0.52, 1.04, 0, -5, 5);
    kinds.forEach((K, i) => {
      s.clear(); const bark = new THREE.MeshBasicMaterial({ color: 0x4a3d30 });
      for (const p of K.ps) s.add(new THREE.Mesh(p.g, bark));
      s.add(new THREE.Mesh(K.c, new THREE.MeshBasicMaterial({ map: leaf, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide })));
      rt.viewport.set(i * W, 0, W, W); rt.scissor.set(i * W, 0, W, W); rt.scissorTest = true; r.setRenderTarget(rt); r.render(s, cam);
    });
    r.setRenderTarget(keep); r.setClearColor(cc, ca); r.toneMapping = tm; r.autoClear = ac;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.52, 0, 0, 0.52, 0, 0, 0.52, 1.04, 0, -0.52, 1.04, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(far.length * 4), col = new Float32Array(far.length * 4), C = new THREE.Color(); far.forEach(([x, z, k, h], i) => { at.set([x, z, h * 1.05, h], i * 4); C.set(shade(KINDS[k].tint)); col.set([C.r, C.g, C.b, k], i * 4); });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 4)); g.instanceCount = far.length;
    const m = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, roughness: 1, side: THREE.DoubleSide }); m.name = 'wood';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHaze = (this.hazeU = { value: new THREE.Color(0.4, 0.45, 0.5) });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAt; attribute vec4 aCol; varying vec3 vC; varying vec2 vQ; varying float vDist;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((uv.x * 0.98 + 0.01 + aCol.a) * 0.25, uv.y); vC = aCol.rgb; vQ = uv;')
        .replace('#include <begin_vertex>', `vec3 cw = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec2 to = normalize(cw.xz - aAt.xy); vDist = distance(cw.xz, aAt.xy);
          vec3 transformed = vec3(aAt.x + to.y * position.x * aAt.w, position.y * aAt.z, aAt.y - to.x * position.x * aAt.w);`)
        // (its light: a ball's — the side to the sun brighter)
        .replace('#include <beginnormal_vertex>', 'vec3 cn = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec2 tn = normalize(cn.xz - aAt.xy); float sx = uv.x * 2.0 - 1.0; vec3 objectNormal = normalize(vec3(tn.x * 0.6 + tn.y * sx, 0.9 * uv.y + 0.1, tn.y * 0.6 - tn.x * sx));');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; varying vec2 vQ; varying float vDist; uniform vec3 uHaze;')
        .replace('#include <map_fragment>', `vec4 wt = texture2D(map, vMapUv, -1.0); diffuseColor.a = wt.a;
          // (its sprays: lit and dark clumps that hold at a distance, where the leaves themselves run together)
          vec2 cq = vQ * 9.0 + vC.xy * 40.0; vec2 ci = floor(cq), cf = fract(cq) - 0.5; float cl = fract(sin(dot(ci, vec2(127.1, 311.7))) * 43758.5453);
          vec3 lf = wt.rgb / max(wt.a, 0.35); float ll = dot(lf, vec3(0.33)); lf *= mix(0.6, 1.25, smoothstep(0.03, 0.16, ll));
          diffuseColor.rgb = lf * vC * mix(0.32, 0.92, smoothstep(0.1, 0.95, vQ.y)) * (0.8 + 0.4 * cl * smoothstep(0.7, 0.2, length(cf)));`)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    m.customProgramCacheKey = () => 'street-wood';
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = 'street-wood'; this.group.add(o); this.woodRT = rt;
  }

  // the shadows of the street's things on its ground: drawn once, again when the sun has gone on 2°
  _shade() {
    const d = this.app.workshop.sun.userData.dir, y = Math.max(d.y, 0.12), key = `${Math.round(Math.atan2(d.z, d.x) * 28)}|${Math.round(Math.asin(Math.min(1, d.y)) * 28)}`;
    if (key === this.sunKey) return false; this.sunKey = key;
    this._sun.value.set(d.x / y, 1, d.z / y);
    const r = this.app.renderer, keep = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), cam = (this._cam ||= new THREE.Camera());
    r.setRenderTarget(this.target); r.setClearColor(0, 1); r.clear(); const ac = r.autoClear; r.autoClear = false; r.render(this.casters, cam); r.autoClear = ac; r.setRenderTarget(keep); r.setClearColor(cc, ca);
    this.U.uShade.value = 1; return true;
  }

  // another place chosen: off the GPU (kept in memory — up again when the street is)
  release() {
    this.group.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material.map && o.material.map !== this.woodRT.texture) o.material.map.dispose(); });
    this.target.dispose(); this.sunKey = '';
  }

  // what stands between the camera and what it looks at melts away in 0,3 s, and comes back
  // (the camera and the target in metres in the group; a thing over the line of sight, within the frame's width there)
  inWay(cam, tgt, o) {
    const dx = tgt.x - cam.x, dz = tgt.z - cam.z, l = Math.hypot(dx, dz), px = o.x - cam.x, pz = o.z - cam.z, d = Math.hypot(px, pz);
    if (d < o.r + 1.5 && cam.y < o.h + 2.5) return true;   // (the camera in it)
    if (l < 0.5) return false;
    const t = (px * dx + pz * dz) / l, side = Math.abs(px * dz - pz * dx) / l; if (t < -o.r || t > l + o.r * 0.5) return false;
    // (what is right beyond the target, or beside it, stays)
    if (t > l - o.r * 0.6 && side > 0.5 * o.r) return false;
    if (side > o.r + Math.max(0, t) * 0.24) return false;
    const far = Math.min(l, t + o.r), y = cam.y + (tgt.y - cam.y) * (far / l); return y < o.h + 0.3;
  }
  update(dt) {
    if (!this.group.visible || !this.target) return;
    const app = this.app, S = MODEL_SCALE, y0 = this.group.position.y, c = app.camera.position, t = app.rig.target;
    const cam = { x: c.x * S, y: (c.y - y0) * S, z: c.z * S }, tgt = { x: t.x * S, y: Math.max(0, (t.y - y0) * S), z: t.z * S }; let live = false;
    for (const o of this.items) { const g = this.inWay(cam, tgt, o) ? 1 : 0; if (o.f === g) continue; o.f = g > o.f ? Math.min(1, o.f + dt / 0.3) : Math.max(0, o.f - dt / 0.3); o.set(o.f); live = true; }
    if (live) app.poke?.();
    const n = app.sky?.night ?? 0; this.U.uNight.value = n; if (this.bulb) this.bulb.emissiveIntensity = 3 * n;
    this._shade();
  }
}
