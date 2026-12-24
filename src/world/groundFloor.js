import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { linesOf, contains, isClosed } from './outlines.js';
import { xpsTex } from './facade.js';

// The floor on the ground between the strips of a foundation (441, the owner: the strip and the floor in it by a crew): what is not of the ground
// itself — the film with its edges up the strips, the foam tape round each field (the slab moves apart from the strip), two layers of insulation
// boards laid with their joints broken. Sand, gravel, concrete are the terrain's (its concrete is told 200 mm thick there: the boards are in it).
// Record { type: 'floor', outlineId, y (the gravel's top), top (the strips' top), rects [[x0, z0, x1, z1]…], film, xps (layers: 0…2), cast (rects cast) }
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const FLOOR = { dig: 200, sand: 100, grav: 100, xps: 50, slab: 100, tape: 10, film: 3000, lap: 200, bw: 600, bl: 1200, cell: 0.15 / MODEL_SCALE, d: 0.005 / MODEL_SCALE, cover: 30 };

// its strips straight along x or z, closed round: what a crew can lay a floor in
export const squareStrip = (o) => isClosed(o) && !o.pool && linesOf(o).every((L) => L.slice(1).every(([x, z], i) => Math.min(Math.abs(x - L[i][0]), Math.abs(z - L[i][1])) < MM(5)));
// the fields between the strips → [{ rects: [[x0, z0, x1, z1]…] }…]: cut along every strip's sides, the pieces joined again into rectangles
const memo = new WeakMap();
export function fieldsOf(o) {
  const key = JSON.stringify([o.pts, o.more, o.width]), was = memo.get(o.pts); if (was?.key === key) return was.F; const h = o.width / 2, X = [], Z = [];
  for (const L of linesOf(o)) L.slice(1).forEach(([x, z], i) => { const [a, b] = L[i]; X.push(Math.min(a, x) - h, Math.max(a, x) + h); Z.push(Math.min(b, z) - h, Math.max(b, z) + h); });
  const uniq = (A) => A.sort((a, b) => a - b).filter((v, i) => !i || v - A[i - 1] > MM(20)), xs = uniq(X), zs = uniq(Z), nx = xs.length - 1, nz = zs.length - 1, g = new Int8Array(nx * nz), at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = contains(o, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2) ? 1 : 0;
  const flood = (k, v) => { const st = [k], out = []; let open = false; g[k] = v; while (st.length) { const c = st.pop(), i = c % nx, j = (c - i) / nx; out.push(c); for (const q of [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)]) { if (q < 0) open = true; else if (!g[q]) { g[q] = v; st.push(q); } } } return open ? null : out; };
  const F = []; for (let k = 0; k < g.length; k++) { if (g[k]) continue; const c = flood(k, 2); if (!c) continue; const left = new Set(c), rects = [];
    while (left.size) { const s = Math.min(...left), i0 = s % nx, j0 = (s - i0) / nx; let i1 = i0, j1 = j0; while (i1 + 1 < nx && left.has(at(i1 + 1, j0))) i1++; const row = (j) => { for (let i = i0; i <= i1; i++) if (!left.has(at(i, j))) return false; return true; }; while (j1 + 1 < nz && row(j1 + 1)) j1++; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) left.delete(at(i, j)); rects.push([xs[i0], zs[j0], xs[i1 + 1], zs[j1 + 1]]); }
    if (rects.some((r) => Math.min(r[2] - r[0], r[3] - r[1]) > MM(400))) F.push({ rects }); }
  memo.set(o.pts, { key, F }); return F;
}
// the sides of a rectangle that lie against a strip: [a, b, n] (n — into the field), one side in pieces where another part of the field opens
export function sidesOf(o, [x0, z0, x1, z1], R) {
  const out = [], e = MM(30), put = (a, b, n) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), cut = [0, l]; for (const q of R) for (const v of n[0] ? [q[1], q[3]] : [q[0], q[2]]) { const s = Math.abs(v - (n[0] ? a[1] : a[0])); if (s > MM(5) && s < l - MM(5)) cut.push(s); } cut.sort((p, q) => p - q); const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], at = (s) => [a[0] + u[0] * s, a[1] + u[1] * s];
    for (let k = 1; k < cut.length; k++) { const m = at((cut[k] + cut[k - 1]) / 2); if (cut[k] - cut[k - 1] > MM(5) && contains(o, m[0] - n[0] * e, m[1] - n[1] * e)) out.push([at(cut[k - 1]), at(cut[k]), n]); } };
  put([x0, z0], [x1, z0], [0, 1]); put([x0, z1], [x1, z1], [0, -1]); put([x0, z0], [x0, z1], [1, 0]); put([x1, z0], [x1, z1], [-1, 0]); return out;
}
// the boards of a layer in a rectangle: rows along its long side, the joints of one row half a board off the last one's, the second layer half a board off the first both ways
export function boardsIn([x0, z0, x1, z1], layer) {
  const long = x1 - x0 >= z1 - z0, A0 = long ? x0 : z0, A1 = long ? x1 : z1, C0 = long ? z0 : x0, C1 = long ? z1 : x1, L = MM(FLOOR.bl), W = MM(FLOOR.bw), t = MM(FLOOR.tape), out = []; let row = 0;
  for (let c = C0 + t - (layer ? W / 2 : 0); c < C1 - t - MM(5); c += W, row++) for (let a = A0 + t - ((row % 2) * 0.5 + (layer ? 0.25 : 0)) * L; a < A1 - t - MM(5); a += L) { const a0 = Math.max(a, A0 + t), a1 = Math.min(a + L, A1 - t), c0 = Math.max(c, C0 + t), c1 = Math.min(c + W, C1 - t); if (a1 - a0 > MM(5) && c1 - c0 > MM(5)) out.push({ a0, a1, c0, c1, ua: (a0 - a) / L, uc: (c0 - c) / W, long }); }
  return out;
}

const MATS = {}; const mats = () => {
  if (MATS.film) return MATS; const nor = new THREE.TextureLoader().load('assets/textures/film_nor.jpg'); nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
  MATS.film = new THREE.MeshStandardMaterial({ color: 0xdfe4e6, roughness: 0.32, transparent: true, opacity: 0.55, normalMap: nor, side: THREE.DoubleSide, envMapIntensity: 0.6, depthWrite: false });   // (polyethylene 200 µm: milky, half clear — the gravel is seen through it)
  MATS.xps = new THREE.MeshStandardMaterial({ ...xpsTex(50), side: THREE.DoubleSide }); MATS.tape = new THREE.MeshStandardMaterial({ color: 0x8b979e, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return MATS;
};
const quad = (P, U, [a, b, c, d], [p, q, r, s]) => { P.push(...a, ...b, ...c, ...a, ...c, ...d); U.push(...p, ...q, ...r, ...p, ...r, ...s); };
const geo = (P, U) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); return g; };

export class FloorView {
  constructor(app) { this.app = app; this.group = new THREE.Group(); this.group.name = 'ground-floor'; app.scene.add(this.group); this.dirty = true; this.live = null; app.objects.on((id, r) => { if (!r || r.type === 'floor') this.dirty = true; }); }
  // live: { id, layer: 'film' | 'tape' | 'x0' | 'x1', u } — the layer being laid, piece by piece
  update() {
    const O = this.app.objects, lv = this.live;
    if (this.dirty) { this.dirty = false; for (const m of this.group.children.slice()) { this.group.remove(m); m.geometry.dispose(); } for (const r of O.all('floor')) this._build(r); }
    for (const m of this.group.children) { const { r, layer, ends, has } = m.userData, on = lv && lv.id === r && lv.layer === layer; m.visible = has || !!on; m.geometry.setDrawRange(0, has || !on ? Infinity : ends[Math.min(ends.length - 1, Math.floor(lv.u * ends.length + 1e-6))] || 0); if (!has && on && lv.u >= 1) m.geometry.setDrawRange(0, Infinity); }
  }
  _mesh(r, layer, P, U, ends, mat, has) { if (!P.length) return; const m = new THREE.Mesh(geo(P, U), mat); m.userData = { r: r.id, layer, ends, has }; m.receiveShadow = true; m.castShadow = false; this.group.add(m); }
  _build(r) {
    const M = mats(), o = this.app.objects.get(r.outlineId), y = r.y, cast = r.cast || 0, open = r.rects.filter((_, i) => i >= cast), sides = o ? r.rects.map((q) => sidesOf(o, q, r.rects)) : r.rects.map(() => []);
    // the film: strips 3 m wide along the longer side, lapped 200, each a hair over the last; up the strips' sides to their top (cut off there when the slab is cast)
    { const P = [], U = [], ends = []; for (const q of open) { const [x0, z0, x1, z1] = q, long = x1 - x0 >= z1 - z0, C0 = long ? z0 : x0, C1 = long ? z1 : x1, st = MM(FLOOR.film - FLOOR.lap); let k = 0;
        for (let c = C0; k === 0 || c < C1 - MM(FLOOR.lap); c += st, k++) { const c1 = Math.min(C1, c + MM(FLOOR.film)), h = y + MM(0.8 + (k % 2) * 0.8), A0 = long ? x0 : z0, A1 = long ? x1 : z1, n = Math.max(1, Math.ceil((A1 - A0) / MM(500)));
          for (let i = 0; i < n; i++) { const a = A0 + (A1 - A0) * i / n, b = A0 + (A1 - A0) * (i + 1) / n, V = (s, t) => (long ? [s, h, t] : [t, h, s]), T = (s, t) => [s / MM(1500), t / MM(1500)]; quad(P, U, long ? [V(a, c), V(a, c1), V(b, c1), V(b, c)] : [V(a, c), V(b, c), V(b, c1), V(a, c1)], long ? [T(a, c), T(a, c1), T(b, c1), T(b, c)] : [T(a, c), T(b, c), T(b, c1), T(a, c1)]); ends.push(P.length / 3); } }
        for (const [a, b, n] of sides[r.rects.indexOf(q)]) { const e = MM(1.5), A = [a[0] + n[0] * e, a[1] + n[1] * e], B = [b[0] + n[0] * e, b[1] + n[1] * e], l = Math.hypot(b[0] - a[0], b[1] - a[1]) / MM(1500), H = r.top - y; quad(P, U, [[A[0], y, A[1]], [B[0], y, B[1]], [B[0], r.top + MM(20), B[1]], [A[0], r.top + MM(20), A[1]]], [[0, 0], [l, 0], [l, H / MM(1500)], [0, H / MM(1500)]]); ends.push(P.length / 3); } }
      this._mesh(r, 'film', P, U, ends, M.film, !!r.film); }
    // the tape: 10 mm of foam against each strip, from the film to the slab's top — its edge is seen in the finished floor
    { const P = [], U = [], ends = [], z4 = [[0, 0], [1, 0], [1, 1], [0, 1]]; r.rects.forEach((q, i) => { for (const [a, b, n] of sides[i]) { const t = MM(FLOOR.tape), e = MM(2), y0 = i < cast ? r.top - MM(3) : y + MM(2), y1 = r.top + MM(i < cast ? 0.7 : 0), A = [a[0] + n[0] * e, a[1] + n[1] * e], B = [b[0] + n[0] * e, b[1] + n[1] * e], C = [B[0] + n[0] * t, B[1] + n[1] * t], D = [A[0] + n[0] * t, A[1] + n[1] * t], up = (p, h) => [p[0], h, p[1]];
        quad(P, U, [up(A, y1), up(B, y1), up(C, y1), up(D, y1)], z4); quad(P, U, [up(D, y0), up(C, y0), up(C, y1), up(D, y1)], z4); ends.push(P.length / 3); } });
      this._mesh(r, 'tape', P, U, ends, M.tape, (r.xps || 0) > 0); }
    // the boards
    for (const l of [0, 1]) { const P = [], U = [], ends = [], y0 = y + MM(3 + l * FLOOR.xps), y1 = y + MM((l + 1) * FLOOR.xps), g = MM(0.8), L = MM(FLOOR.bl), W = MM(FLOOR.bw);
      for (const q of open) for (const b of boardsIn(q, l)) { const V = (a, c, h) => (b.long ? [a, h, c] : [c, h, a]), a0 = b.a0 + g, a1 = b.a1 - g, c0 = b.c0 + g, c1 = b.c1 - g, u0 = b.ua, u1 = b.ua + (b.a1 - b.a0) / L, v0 = b.uc, v1 = b.uc + (b.c1 - b.c0) / W;
          quad(P, U, [V(a0, c0, y1), V(a0, c1, y1), V(a1, c1, y1), V(a1, c0, y1)], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]);
          for (const [p, w] of [[[a0, c1], [a1, c1]], [[a1, c0], [a0, c0]], [[a1, c1], [a1, c0]], [[a0, c0], [a0, c1]]]) quad(P, U, [V(...p, y0), V(...w, y0), V(...w, y1), V(...p, y1)], [[0, 0.02], [0.8, 0.02], [0.8, 0.09], [0, 0.09]]); ends.push(P.length / 3); }
      this._mesh(r, 'x' + l, P, U, ends, M.xps, (r.xps || 0) > l); }
  }
}
// the area of a floor's rectangles, m²
export const floorArea = (rects) => rects.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0) * MODEL_SCALE ** 2;
