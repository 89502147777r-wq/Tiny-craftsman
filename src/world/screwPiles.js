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
    tube: M(0x3a3e42, 0.55, 0.25, { side: THREE.DoubleSide, map: scuffs() }),   // (a two-part epoxy, dark grey, scuffed by the ground)
    plate: M(0x3f4347, 0.5, 0.3), bare: M(0xb4b8bb, 0.35, 0.9), mix: M(0x9a968c, 0.95), dark: M(0x050505, 1),
    peg: M(0xb98d58, 0.85), red: M(0xc8322a, 0.6), cord: new THREE.LineBasicMaterial({ color: 0xe8612c }),
    ok: new THREE.MeshBasicMaterial({ color: 0x3fd46a, transparent: true, opacity: 0.75, depthWrite: false }), bad: new THREE.MeshBasicMaterial({ color: 0xe5483a, transparent: true, opacity: 0.75, depthWrite: false }),
    zinc: M(0x9ba0a3, 0.7, 0.35), pipe: M(0x8b8f92, 0.5, 0.7), tape: M(0xc8322a, 0.8), body: M(0x1f6f6b, 0.45, 0.1), black: M(0x1b1c1e, 0.7), steel: M(0x77706a, 0.5, 0.8),
  });
}
function scuffs() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 512);
  let s = 7; const R = (k) => ((s = (s * 16807) % 2147483647) / 2147483647) * k;
  for (let k = 0; k < 260; k++) { g.globalAlpha = 0.08 + R(0.16); g.fillStyle = R(1) < 0.7 ? '#b9a58a' : '#7d828a'; const w = 1 + R(22); g.fillRect(R(128), R(512), w, 0.6 + R(1.6)); }   // (it turns as it goes down: the scratches run round it)
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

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
// the head: the plate with its four holes for the lag screws, the sleeve under it welded to the tube (y = 0: the plate's underside)
function headGroup() {
  const m = mats(), g = new THREE.Group(), h = MM(PILE.plate / 2), sh = new THREE.Shape();
  sh.moveTo(-h, -h); sh.lineTo(h, -h); sh.lineTo(h, h); sh.lineTo(-h, h); sh.closePath();
  for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const p = new THREE.Path(); p.absarc(a * MM(70), b * MM(70), MM(5.5), 0, Math.PI * 2, true); sh.holes.push(p); }
  const pl = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: MM(PILE.plateT), bevelEnabled: false, curveSegments: 10 }), m.plate); pl.rotation.x = -Math.PI / 2; g.add(pl);
  const r = MM(PILE.sleeve / 2), sl = new THREE.Mesh(cyl(r, r, MM(PILE.sleeveH), 28, true), m.plate); sl.position.y = -MM(PILE.sleeveH / 2); g.add(sl);
  const w = new THREE.Mesh(new THREE.TorusGeometry(MM(PILE.d / 2 + 3), MM(4), 6, 28), m.zinc); w.rotation.x = Math.PI / 2; w.position.y = -MM(PILE.sleeveH); w.userData.weld = true; g.add(w);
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
// the bar through the pile's holes with a pipe on each end (reach mm from the axis; y = 0: the top of the pile): two men walk it round
export function leverGroup(reach) {
  const m = mats(), g = new THREE.Group(), rod = (r, l, mat, x) => { const o = new THREE.Mesh(cyl(MM(r), MM(r), MM(l), 14), mat); o.rotation.z = Math.PI / 2; o.position.set(MM(x), -MM(PILE.holeAt), 0); o.castShadow = true; g.add(o); };
  rod(12, 1000, m.steel, 0); for (const s of [1, -1]) { rod(24, reach - 120, m.pipe, s * (reach + 120) / 2); rod(24.5, 160, m.tape, s * (reach - 80)); }
  return g;
}

export class ScrewPileView {
  constructor(app) {
    this.app = app; this.group = new THREE.Group(); this.group.name = 'screw-piles'; this.dirty = true; this.hide = new Set(); this.ghost = null;
    const m = mats(), N = (this.max = 400), I = (geo, mat, n = N) => { const o = new THREE.InstancedMesh(geo, mat, n); o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; this.group.add(o); return o; };
    const r = MM(PILE.d / 2);
    this.tube = I(cyl(r, r, 1, 24, true).translate(0, 0.5, 0), m.tube); this.tip = I(cyl(r, MM(4), MM(160), 16).translate(0, MM(80), 0), m.tube); this.blade = I(bladeGeo().translate(0, MM(PILE.bladeUp), 0), m.tube);
    this.fill = I(cyl(r * 0.94, r * 0.94, MM(4), 20).translate(0, -MM(2), 0), m.mix); this.void = I(cyl(r * 0.94, r * 0.94, MM(4), 20), m.dark);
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
    if (!this.dirty) return; this.dirty = false;
    const O = this.app.objects, all = O.all('spile'), M = new THREE.Matrix4(), n = {}, ids = (this.ids = new Set(all.map((r) => r.id)));
    const put = (k, im, x, y, z, sy = 1) => { const i = (n[k] ||= 0); if (i >= this.max) return; im.setMatrixAt(i, M.makeScale(1, sy, 1).setPosition(x, y, z)); n[k]++; };
    for (const r of all) {
      if (this.hide.has(r.id)) continue; const s = r.stage || 0;
      if (!s) { put('peg', this.peg, r.x, r.g, r.z); put('cap', this.cap, r.x, r.g, r.z); continue; }
      const y0 = r.g - MM(r.dep), y1 = tubeTop(r);
      put('tube', this.tube, r.x, y0 + MM(160), r.z, y1 - y0 - MM(160)); put('tip', this.tip, r.x, y0, r.z); put('blade', this.blade, r.x, y0, r.z);
      if (s < 4) put(s >= 3 ? 'fill' : 'void', s >= 3 ? this.fill : this.void, r.x, y1 - MM(s >= 3 ? 3 : 260), r.z);
      if (s >= 4) this.heads.forEach((h, i) => put('h' + i, h, r.x, y1, r.z));
    }
    for (const k of ['tube', 'tip', 'blade', 'fill', 'void', 'peg', 'cap']) { this[k].count = n[k] || 0; this[k].instanceMatrix.needsUpdate = true; }
    this.heads.forEach((h, i) => { h.count = n['h' + i] || 0; h.instanceMatrix.needsUpdate = true; });
    // (the cord: round a field while some of its pegs stand)
    const pts = [];
    for (const f of O.all('spfield')) { ids.add(f.id); if (!all.some((r) => r.f === f.id && !r.stage)) continue; const y = f.top - MM(PILE.up) + MM(190), P = [[f.x0, f.z0], [f.x1, f.z0], [f.x1, f.z1], [f.x0, f.z1]]; P.forEach(([x, z], i) => { const [u, w] = P[(i + 1) % 4]; pts.push(x, y, z, u, y, w); }); for (const [a, b, c, d] of beamsOf(f).slice(4)) pts.push(a, y, b, c, y, d); }
    this.cords.geometry.dispose(); this.cords.geometry = new THREE.BufferGeometry(); this.cords.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); this.cords.visible = pts.length > 0;
  }
}
