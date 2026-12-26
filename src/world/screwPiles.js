import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';

// Screw piles (винтовые сваи), «Фундамент → Винтовые сваи»: the foundation of a timber house. As on site:
//   0 a peg at every pile, a cord round the house · 1 the pile screwed in, plumb, to below the frost · 2 all cut to one level (a laser) ·
//   3 the tube filled with a sand-cement mix · 4 the head: a plate on the tube, welded round, the seam painted
// A pile: { type: 'spile', x, z, g (the ground there), dep (how deep the tip is), L (its length), top (the level it is cut to — the
//   underside of the head's plate), stage, f (its field) }; a field: { type: 'spfield', x0, z0, x1, z1, top } — the axes of the walls
//   over it: the bottom beams will lie on them.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const PILE = {
  d: 108, wall: 4, blade: 300, pitch: 75, bladeUp: 120,    // (the blade's turn: it goes down its pitch each turn)
  hole: 26, holeAt: 60,                                    // (the holes the bar goes through, under the top: gone with the offcut)
  blade0: 2000, lens: [3000, 3500, 4000], over: 100,       // (the depth of the blade: the frost + 0,5 m; the lengths sold; what is left to cut at least)
  plate: 200, plateT: 6, sleeve: 121, sleeveH: 100,        // (the head: a plate on a sleeve that goes over the tube)
  up: 400, ups: [300, 600],                                // (the cut's height over the highest ground: the underside of the bottom beam)
  step: 2000, steps: [1500, 2500], span: 3500,             // (along a beam: 2,0 m — one storey of 150 timber, 1,5 — two storeys, 2,5 — 200 timber; between the beams that carry the joists)
  lever: 2500, dig: 250,                                   // (the pipes on the bar's ends; the starter hole)
};
export const DEP = PILE.blade0 + PILE.bladeUp;             // (the tip)
export const topMax = (r) => r.g - MM(r.dep) + MM(r.L);
// (where the tube ends now)
export const tubeTop = (r) => ((r.stage || 0) >= 2 ? r.top : topMax(r));

// the axes the bottom beams lie on: round the house, and along its longer side between, so that the joists span no more than PILE.span
export function beamsOf(f) {
  const w = f.x1 - f.x0, d = f.z1 - f.z0, out = [[f.x0, f.z0, f.x1, f.z0], [f.x1, f.z0, f.x1, f.z1], [f.x1, f.z1, f.x0, f.z1], [f.x0, f.z1, f.x0, f.z0]], alongX = w >= d, n = Math.ceil((alongX ? d : w) / MM(PILE.span) - 1e-3);
  for (let k = 1; k < n; k++) out.push(alongX ? [f.x0, f.z0 + d * k / n, f.x1, f.z0 + d * k / n] : [f.x0 + w * k / n, f.z0, f.x0 + w * k / n, f.z1]);
  return out;
}
// the piles of a field: at every corner and crossing of the beams, between them no farther than step mm; [x, z, corner]
export function spotsOf(f, step) {
  const B = beamsOf(f), out = [], put = (x, z, c) => { const q = out.find((p) => Math.hypot(p[0] - x, p[1] - z) < MM(20)); if (q) q[2] ||= c; else out.push([x, z, c]); };
  const w = f.x1 - f.x0, d = f.z1 - f.z0, alongX = w >= d, n = B.length - 3;
  for (const b of B) { const [a, c, u, v] = b, L = Math.hypot(u - a, v - c), across = (Math.abs(u - a) > Math.abs(v - c)) !== alongX, segs = across ? n : 1;
    for (let s = 0; s < segs; s++) { const k = Math.max(1, Math.ceil(L / segs / MM(step) - 1e-3)); for (let i = 0; i <= k; i++) { const t = (s + i / k) / segs; put(a + (u - a) * t, c + (v - c) * t, t < 1e-6 || t > 1 - 1e-6); } } }
  return out;
}

let _m = null;
export function mats() {
  if (_m) return _m;
  const M = (color, roughness, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  return (_m = {
    tube: M(0x5a6066, 0.45, 0.2, { side: THREE.DoubleSide, map: scuffs() }),   // (a two-part epoxy, dark grey, scuffed by the ground)
    plate: M(0x555b60, 0.5, 0.25), bare: M(0xb4b8bb, 0.35, 0.9), mix: M(0x6f6d66, 0.75), slag: M(0x35332f, 0.8, 0.2), blued: M(0x57486b, 0.4, 0.6), rope: M(0x141414, 0.8), dark: M(0x050505, 1),
    peg: M(0xb98d58, 0.85), red: M(0xc8322a, 0.6), cord: new THREE.LineBasicMaterial({ color: 0xe8612c }),
    ok: new THREE.MeshBasicMaterial({ color: 0x3fd46a, transparent: true, opacity: 0.75, depthWrite: false }), bad: new THREE.MeshBasicMaterial({ color: 0xe5483a, transparent: true, opacity: 0.75, depthWrite: false }),
    zinc: M(0x8d9295, 0.95, 0, { side: THREE.DoubleSide }), pipe: M(0x8b8f92, 0.5, 0.7), tape: M(0xc8322a, 0.8), body: M(0x1f6f6b, 0.45, 0.1), black: M(0x1b1c1e, 0.7), steel: M(0x77706a, 0.5, 0.8),
  });
}
function scuffs() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 512);
  let s = 7; const R = (k) => ((s = (s * 16807) % 2147483647) / 2147483647) * k;
  for (let k = 0; k < 60; k++) { g.globalAlpha = 0.25 + R(0.45); g.fillStyle = R(1) < 0.55 ? '#c9b291' : '#8d9299'; g.fillRect(R(128), R(512), 2 + R(16), 0.6 + R(1.2)); }   // (small scratches and chips from the lorry and the clamp)
  for (let k = 0; k < 14; k++) { g.globalAlpha = 0.18; g.fillStyle = '#7a7f86'; g.fillRect(0, R(512), 128, 1 + R(2)); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// (the plate's holes: eight, so that along either beam four lie ≥ 35 mm from its edges — a lag screw nearer splits the timber)
export const HOLES = [[70, 40], [70, -40], [-70, 40], [-70, -40], [40, 70], [-40, 70], [40, -70], [-40, -70]];
const cyl = (r0, r1, h, seg = 20, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
// the blade: one turn of a helix, welded round the tube over its point; its lower end at y = 0
export function bladeGeo() {
  const r0 = MM(PILE.d / 2 - 2), r1 = MM(PILE.blade / 2), n = 40, pos = [], idx = [], h = MM(PILE.pitch), t = MM(5);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, y = (i / n) * h, lead = Math.min(1, 0.45 + (i / n) * 3);   // (its leading edge cut back to a cutting corner)
    const R1 = r0 + (r1 - r0) * lead, c = Math.cos(a), s = -Math.sin(a);
    pos.push(r0 * c, y, r0 * s, R1 * c, y, R1 * s, r0 * c, y + t, r0 * s, R1 * c, y + t, R1 * s);
    if (i < n) { const b = i * 4; for (const [p, q, u, v] of [[0, 1, 5, 4], [2, 6, 7, 3], [1, 3, 7, 5]]) idx.push(b + p, b + q, b + u, b + p, b + u, b + v); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// the head: the plate with its holes for the lag screws, the sleeve under it welded to the tube (y = 0: the plate's underside)
function headGroup() {
  const m = mats(), g = new THREE.Group(), h = MM(PILE.plate / 2), sh = new THREE.Shape();
  sh.moveTo(-h, -h); sh.lineTo(h, -h); sh.lineTo(h, h); sh.lineTo(-h, h); sh.closePath();
  for (const [a, b] of HOLES) { const p = new THREE.Path(); p.absarc(MM(a), MM(b), MM(5.5), 0, Math.PI * 2, true); sh.holes.push(p); }
  const pl = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: MM(PILE.plateT), bevelEnabled: false, curveSegments: 10 }), m.plate); pl.rotation.x = -Math.PI / 2; g.add(pl);
  const r = MM(PILE.sleeve / 2), sl = new THREE.Mesh(cyl(r, r, MM(PILE.sleeveH), 28, true), m.plate); sl.position.y = -MM(PILE.sleeveH / 2); g.add(sl);
  const w = new THREE.Mesh(primerGeo(), m.zinc); w.position.y = -MM(PILE.sleeveH); w.userData.weld = true; g.add(w);
  return g;
}
export { headGroup };
// one pile in the hands of the job (its tip at y = 0, its length L mm), turning about y
export function pileGroup(L) {
  const m = mats(), g = new THREE.Group(), r = MM(PILE.d / 2), cone = 160, tube = new THREE.Mesh(cyl(r, r, MM(L - cone), 24, true), m.tube); tube.position.y = MM(cone + (L - cone) / 2);
  const tip = new THREE.Mesh(cyl(r, MM(4), MM(cone), 20), m.tube); tip.position.y = MM(cone / 2);
  const b = new THREE.Mesh(bladeGeo(), m.tube); b.position.y = MM(PILE.bladeUp); b.material = m.tube; g.add(tube, tip, b);
  for (const s of [1, -1]) { const h = new THREE.Mesh(new THREE.CircleGeometry(MM(PILE.hole / 2), 14), m.dark); h.position.set(s * (r + MM(0.8)), MM(L - PILE.holeAt), 0); h.rotation.y = s * Math.PI / 2; g.add(h); }
  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}
// the zinc primer brushed over the seam: a band ~40 mm, over the weld from the sleeve to the tube, its edges uneven (round it by draw range)
function primerGeo() {
  const a = PILE.sleeve / 2 + 0.8, b = PILE.d / 2 + 0.8, g = new THREE.LatheGeometry([[b, -21], [b, -7], [b + 4.5, -2], [a, 1], [a, 20]].map(([x, y]) => new THREE.Vector2(MM(x), MM(y))), 36), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const e = i % 5, k = Math.floor(i / 5) % 36; if (e === 0 || e === 4) P.setY(i, P.getY(i) + MM(1.6 * Math.sin(k * 0.52) + 0.8 * Math.sin(k * 1.22))); }
  g.computeVertexNormals(); return g;
}
// what turns the pile, two men walking it round: a split clamp bolted on the tube while the top is out of reach, then a bar through the
// holes; a pipe on each end (reach mm from the axis; y = 0: the grip). userData.pipes — taken off between the turns shown
export function leverGroup(reach, clamp = false) {
  const m = mats(), g = new THREE.Group(), pipes = new THREE.Group(), rod = (to, r, l, mat, x) => { const o = new THREE.Mesh(cyl(MM(r), MM(r), MM(l), 14), mat); o.rotation.z = Math.PI / 2; o.position.x = MM(x); o.castShadow = true; to.add(o); };
  if (clamp) {
    const R = PILE.d / 2; for (const s of [0, 1]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(MM(R + 9), MM(R + 9), MM(90), 20, 1, false, s * Math.PI + 0.06, Math.PI - 0.12), m.steel); h.castShadow = true; g.add(h); }
    for (const s of [1, -1]) { for (const k of [1, -1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(MM(14), MM(90), MM(42)), m.steel); f.position.set(MM(k * 10), 0, s * MM(R + 27)); g.add(f); const b = new THREE.Mesh(cyl(MM(7), MM(7), MM(58), 6), m.bare); b.rotation.z = Math.PI / 2; b.position.set(0, MM(k * 26), s * MM(R + 32)); g.add(b); } rod(g, 32, 170, m.steel, s * (R + 90)); }
  } else rod(g, 12, 1000, m.steel, 0);
  for (const s of [1, -1]) { rod(pipes, 24, reach - 120, m.pipe, s * (reach + 120) / 2); rod(pipes, 24.5, 160, m.tape, s * (reach - 80)); }
  g.add(pipes); g.userData.pipes = pipes; return g;
}
// what is left on the ground by a pile: the starter hole filled and tamped — a darker patch with a ragged edge (flat: a translucent mound showed the tube through it), a dark gap at the tube;
// open (before): the hole itself. A patch laid on the ground as it is
let _spot = null, _hole = null;
function patchTex(hole) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d', { willReadFrequently: true }), I = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) { const x = (i % 128) / 64 - 1, y = Math.floor(i / 128) / 64 - 1, a = Math.atan2(y, x), d = Math.hypot(x, y), e = 0.8 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 11) + 0.025 * Math.sin(a * 17 + 2), n = Math.random(), gap = !hole && d < 0.2 + 0.014 * Math.sin(a * 3 + 0.6) + 0.01 * Math.sin(a * 7);
    const v = hole ? 14 + 44 * Math.max(0, (d - 0.45) / 0.4) + 10 * n : gap ? 26 + 14 * n : 62 + 40 * n; I.data.set([v, v * 0.8, v * 0.62, 255 * Math.max(0, Math.min(1, (e - d) * (hole ? 5 : 7))) * (hole || gap ? 1 : 0.5 + 0.18 * n)], i * 4); }
  g.putImageData(I, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const patchMat = (hole) => new THREE.MeshStandardMaterial({ map: patchTex(hole), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
export function groundPatch(terrain, list, open = false) {
  const n = 12, R = MM(open ? 200 : 290), pos = [], uv = [], idx = [];
  list.forEach((r) => { const b = pos.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, v = j / n * 2 - 1; pos.push(r.x + u * R, terrain.heightAt(r.x + u * R, r.z + v * R) + MM(3), r.z + v * R); uv.push(u / 2 + 0.5, v / 2 + 0.5); if (i < n && j < n) { const k = b + j * (n + 1) + i; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Mesh(g, open ? (_hole ||= patchMat(true)) : (_spot ||= patchMat(false))); o.receiveShadow = true; o.frustumCulled = false; return o;
}
// the soil out of the starter hole beside it: ~22 l, Ø620 × 220
export function heapMesh(mat) {
  const g = new THREE.ConeGeometry(MM(310), MM(220), 28, 7).translate(0, MM(105), 0), P = g.attributes.position, H = (x, y, z) => { const q = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5; return q - Math.floor(q) - 0.5; };
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = Math.round(x / MM(4)), l = Math.round(y / MM(4)), q = Math.round(z / MM(4)); P.setXYZ(i, x + MM(34) * H(k, l, q), Math.min(y, MM(190)) + MM(26) * H(l, q, k), z + MM(34) * H(q, k, l)); }
  g.computeVertexNormals(); const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o;
}
// the runs of the mix down the tube from its brim
function runsGeo() { const g = new THREE.CylinderGeometry(MM(PILE.d / 2 + 1), MM(PILE.d / 2 + 1), MM(1), 48, 1, true), P = g.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) < 0) { const k = i % 49 % 48, a = [3, 14, 15, 27, 38].includes(k) ? [40, 65, 30, 50, 25][[3, 14, 15, 27, 38].indexOf(k)] : 3; P.setY(i, -MM(a)); } g.computeVertexNormals(); return g; }

export class ScrewPileView {
  constructor(app) {
    this.app = app; this.group = new THREE.Group(); this.group.name = 'screw-piles'; this.dirty = true; this.hide = new Set(); this.ghost = null;
    const m = mats(), N = (this.max = 400), I = (geo, mat, n = N) => { const o = new THREE.InstancedMesh(geo, mat, n); o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; this.group.add(o); return o; };
    const r = MM(PILE.d / 2);
    this.tube = I(cyl(r, r, 1, 24, true).translate(0, 0.5, 0), m.tube); this.tip = I(cyl(r, MM(4), MM(160), 16).translate(0, MM(80), 0), m.tube); this.blade = I(bladeGeo().translate(0, MM(PILE.bladeUp), 0), m.tube);
    this.fill = I(cyl(r * 0.94, r * 0.94, MM(4), 20).translate(0, -MM(2), 0), m.mix); this.void = I(cyl(r * 0.94, r * 0.94, MM(4), 20), m.dark);
    this.rim = I(new THREE.RingGeometry(r - MM(PILE.wall), r, 32).rotateX(-Math.PI / 2), m.bare); this.blue = I(cyl(r + MM(0.4), r + MM(0.4), MM(4), 28, true).translate(0, -MM(2), 0), m.blued); this.runs = I(runsGeo(), m.mix);
    this.holes = I(new THREE.CircleGeometry(MM(PILE.hole / 2), 14).rotateY(Math.PI / 2).translate(r + MM(0.8), 0, 0), m.dark, N * 2);
    this.soil = I(new THREE.DodecahedronGeometry(1, 0), app.particles?.mesh.material || m.peg, N * 9); this.spots = new THREE.Group(); this.group.add(this.spots);
    this.peg = I(new THREE.BoxGeometry(MM(40), MM(260), MM(40)).translate(0, MM(90), 0), m.peg); this.cap = I(new THREE.BoxGeometry(MM(42), MM(45), MM(42)).translate(0, MM(200), 0), m.red);
    const hs = [], H = headGroup(); H.updateMatrixWorld(true); H.traverse((o) => { if (o.isMesh) hs.push([o.geometry.clone().applyMatrix4(o.matrixWorld), o.material]); });
    this.heads = hs.map(([geo, mt]) => I(geo, mt));
    this.cords = new THREE.LineSegments(new THREE.BufferGeometry(), m.cord); this.cords.frustumCulled = false; this.group.add(this.cords);
    this.gOk = I(cyl(r, r, MM(500), 14).translate(0, MM(250), 0), m.ok); this.gBad = I(cyl(r, r, MM(500), 14).translate(0, MM(250), 0), m.bad); for (const q of [this.gOk, this.gBad]) q.castShadow = q.receiveShadow = false;
    app.objects.on((id, rec) => { if (rec ? rec.type === 'spile' || rec.type === 'spfield' : this.ids?.has(id)) this.dirty = true; });
  }
  setGhost(list, ok) {
    const M = new THREE.Matrix4(), put = (im, L) => { im.count = Math.min(this.max, L.length); L.slice(0, this.max).forEach((p, i) => im.setMatrixAt(i, M.makeTranslation(p.x, p.g, p.z))); im.instanceMatrix.needsUpdate = true; };
    put(this.gOk, ok ? list || [] : []); put(this.gBad, ok ? [] : list || []);
  }
  update() {
    // (the ground dug or filled round a pile: its patch laid again)
    if ((this._t = (this._t || 0) + 1) % 40 === 0 && this.lay?.some(([x, z, h]) => Math.abs(this.app.terrain.heightAt(x, z) - h) > MM(15))) this.dirty = true;
    if (!this.dirty) return; this.dirty = false;
    const O = this.app.objects, all = O.all('spile'), M = new THREE.Matrix4(), n = {}, ids = (this.ids = new Set(all.map((r) => r.id)));
    const put = (k, im, x, y, z, sy = 1) => { const i = (n[k] ||= 0); if (i >= this.max) return; im.setMatrixAt(i, M.makeScale(1, sy, 1).setPosition(x, y, z)); n[k]++; };
    for (const r of all) {
      if (this.hide.has(r.id)) continue; const s = r.stage || 0;
      if (!s) { put('peg', this.peg, r.x, r.g, r.z); put('cap', this.cap, r.x, r.g, r.z); continue; }
      const y0 = r.g - MM(r.dep), y1 = tubeTop(r);
      put('tube', this.tube, r.x, y0 + MM(160), r.z, y1 - y0 - MM(160)); put('tip', this.tip, r.x, y0, r.z); put('blade', this.blade, r.x, y0, r.z);
      if (s < 4) { put(s >= 3 ? 'fill' : 'void', s >= 3 ? this.fill : this.void, r.x, y1 - MM(s >= 3 ? 5 : 70), r.z); put('rim', this.rim, r.x, y1 + MM(0.4), r.z); }
      if (s === 2 || s === 3) put('blue', this.blue, r.x, y1, r.z); if (s === 3) put('runs', this.runs, r.x, y1, r.z);
      if (s === 1) for (const k of [0, 1]) { const i = (n.holes ||= 0); if (i < this.max * 2) { this.holes.setMatrixAt(i, new THREE.Matrix4().makeRotationY(k * Math.PI).setPosition(r.x, y1 - MM(PILE.holeAt), r.z)); n.holes++; } }
      if (s >= 4) this.heads.forEach((h, i) => put('h' + i, h, r.x, y1, r.z));
    }
    for (const k of ['tube', 'tip', 'blade', 'fill', 'void', 'peg', 'cap', 'rim', 'blue', 'runs', 'holes']) { this[k].count = n[k] || 0; this[k].instanceMatrix.needsUpdate = true; }
    this.heads.forEach((h, i) => { h.count = n['h' + i] || 0; h.instanceMatrix.needsUpdate = true; });
    // the ground at each pile that is in (where it still lies as it did)
    const t = this.app.terrain, in1 = all.filter((r) => r.stage && Math.abs(t.heightAt(r.x, r.z) - r.g) < MM(120) && t.conc[t.index(r.x, r.z)] < 1e-6), q = new THREE.Quaternion(), e = new THREE.Euler(), V = (x, y, z) => new THREE.Vector3(x, y, z); let c = 0; this.lay = all.filter((r) => r.stage).map((r) => [r.x, r.z, t.heightAt(r.x, r.z)]);
    for (const o of [...this.spots.children]) { this.spots.remove(o); o.geometry.dispose(); } if (in1.length) this.spots.add(groundPatch(t, in1));
    for (const r of in1) for (let i = 0; i < 9 && c < this.max * 9; i++) { const h = (k) => { const u = Math.sin(r.id * 12.99 + i * 78.23 + k * 37.7) * 43758.5; return u - Math.floor(u); }, a = h(1) * 6.28, d = MM(90 + 190 * h(2)), z = MM(5 + 10 * h(3)), x = r.x + Math.cos(a) * d, w = r.z + Math.sin(a) * d; this.soil.setMatrixAt(c++, M.compose(V(x, t.heightAt(x, w) + z * 0.4 + MM(6), w), q.setFromEuler(e.set(h(4) * 6, h(5) * 6, 0)), V(z, z * 0.8, z))); }
    this.soil.count = c; this.soil.instanceMatrix.needsUpdate = true;
    // (the cord: from a standing peg to the next along each beam, at their tops)
    const pts = [], seen = new Set(), up = MM(180);
    for (const f of O.all('spfield')) { ids.add(f.id); for (const [x0, z0, x1, z1] of beamsOf(f)) { const l = Math.hypot(x1 - x0, z1 - z0), on = all.map((r) => [((r.x - x0) * (x1 - x0) + (r.z - z0) * (z1 - z0)) / l, Math.abs((r.x - x0) * (z1 - z0) - (r.z - z0) * (x1 - x0)) / l, r]).filter(([k, d]) => d < MM(60) && k > -MM(60) && k < l + MM(60)).sort((a, b) => a[0] - b[0]).map((a) => a[2]);
      for (let i = 1; i < on.length; i++) { const a = on[i - 1], b = on[i], key = a.id < b.id ? a.id + '-' + b.id : b.id + '-' + a.id; if (a.stage || b.stage || this.hide.has(a.id) || this.hide.has(b.id) || seen.has(key)) continue; seen.add(key); pts.push(a.x, a.g + up, a.z, b.x, b.g + up, b.z); } } }
    this.cords.geometry.dispose(); this.cords.geometry = new THREE.BufferGeometry(); this.cords.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); this.cords.visible = pts.length > 0;
  }
}
