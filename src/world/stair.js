import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { makeRebarMaterial, REBAR_TILE } from './rebar.js';
import { StairModels } from './stairModels.js';

// A cast stair (монолитный марш) between two floors, as on a private-house site (the foreman, 2026-12-09):
// a straight flight — one inclined slab with its steps on it — from the floor's concrete up to the edge of
// the stair well in the slab above; cast after that slab, onto its starter bars. Its stages (stairTool.js):
//   form  – the soffit formwork: telescopic props on sole boards, timber ledgers across, joists along the
//           slope, the inclined film-faced deck; the side boards cut to the steps' profile; the riser boards
//           hung between them (their lower edge bevelled 45°); a board closing its top end under the slab;
//   cage  – the bottom bars Ø12 every 150 along the slope (cover 25), distribution bars Ø8 every 200 across
//           on them, an L bar Ø8 in each step and a nosing bar Ø10 along it;
//   pour  – concrete from the bottom step up (the hose, «Бетон»): it fills the flight to a level;
//   strip – once it has the strength: the riser boards, the side boards, then the deck with its props.
//   stair { kind: 'conc', x, z (the foot: the first riser's face, the flight's middle), dir: [ux, uz] (the
//           way up), y0 (the floor's top), y1 (the slab's top above), n (risers), g (going, mm), w (width,
//           mm), t (the waist — the slab's thickness under the steps, mm), form, cage, fill (0…1),
//           pourT, stripped, slabT (the upper slab's thickness, mm) }
//   stair { kind: 'ready', model, … the same frame } — a ready stair (a model, stairModels.js)
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const _Y = new THREE.Vector3(0, 1, 0);
export const STAIR = { cover: 25, rise: [150, 200], going: [250, 320], width: [800, 1400], waist: [120, 220], H: [2400, 3600] };

// the flight's numbers in mm: H, the rise h, the run L, the slope, the soffit's offset
export function stairNums(r) {
  const H = (r.y1 - r.y0) / S, n = Math.max(2, r.n | 0), h = H / n, g = r.g, L = (n - 1) * g, th = Math.atan2(h, g), cs = Math.cos(th);
  const tp = r.t / cs, s = h / g, aF = tp / s;   // (the soffit y = s·a − tp; it meets the floor at a = aF)
  return { H, n, h, g, L, th, cs, s, tp, aF, w: r.w, t: r.t };
}
// the soffit's height at a (mm, over the floor)
const sof = (N, a) => N.s * a - N.tp;
// the matrix from the flight's own frame (mm: a up the run, y up, b across) to the world
export function stairMatrix(r) {
  const [ux, uz] = r.dir, rx = -uz, rz = ux, k = S;
  return new THREE.Matrix4().set(ux * k, 0, rx * k, r.x, 0, k, 0, r.y0, uz * k, 0, rz * k, r.z, 0, 0, 0, 1);
}
// a point of the flight's frame (mm) in the world
export function stairPoint(r, a, y, b = 0) { return new THREE.Vector3(a, y, b).applyMatrix4(stairMatrix(r)); }
// the profile of its concrete (mm, a / y): the steps up, the top riser (the slab's edge), down the soffit
export function stairProfile(r) {
  const N = stairNums(r), P = [];
  for (let k = 0; k < N.n - 1; k++) P.push([k * N.g, k * N.h], [k * N.g, (k + 1) * N.h]);
  P.push([N.L, (N.n - 1) * N.h], [N.L, N.H], [N.L, Math.min(N.H - (r.slabT || 200), sof(N, N.L))], [Math.min(N.aF, N.L), 0]);
  return P;
}
// the profile cut level at y (Sutherland–Hodgman, the half-plane under it)
export function stairClip(P, y) { return clipBelow(P, y); }
function clipBelow(P, y) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], ia = A[1] <= y, ib = B[1] <= y;
    if (ia) out.push(A);
    if (ia !== ib) { const u = (y - A[1]) / (B[1] - A[1]); out.push([A[0] + (B[0] - A[0]) * u, y]); }
  }
  return out;
}
// a polygon (a / y, mm) extruded across the flight from b0 to b1 (mm), in the world
function extrude(r, P, b0, b1) {
  if (P.length < 3) return null;
  const sh = new THREE.Shape(P.map(([a, y]) => new THREE.Vector2(a, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: b1 - b0, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, b0); g.applyMatrix4(stairMatrix(r));
  return g.index ? g.toNonIndexed() : g;
}
// the concrete as far as it is poured (fill 0…1 of the height)
export function stairConcrete(r, fill, pourT) {
  const N = stairNums(r), P = fill >= 0.999 ? stairProfile(r) : clipBelow(stairProfile(r), N.H * Math.max(0.002, fill));
  const g = extrude(r, P, -N.w / 2, N.w / 2); if (!g) return null;
  const n = g.attributes.position.count;
  g.setAttribute('aPour', new THREE.Float32BufferAttribute(new Float32Array(n).fill(pourT ?? -1e9), 1));
  g.setAttribute('aSm', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.6), 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.computeVertexNormals();
  return g;
}

// ---- the formwork --------------------------------------------------------------------------------------
// a box in the flight's frame (mm): its middle, its sizes along a / y / b, turned by ang about b
function box(r, c, sz, ang = 0) {
  const g = new THREE.BoxGeometry(sz[0], sz[1], sz[2]);
  if (ang) g.rotateZ(ang);
  g.translate(c[0], c[1], c[2]); g.applyMatrix4(stairMatrix(r));
  return g;
}
// a cylinder in the flight's frame from A to B (mm), radius rad (mm)
function cyl(r, A, B, rad, seg = 8) {
  const M = stairMatrix(r), a = new THREE.Vector3(...A).applyMatrix4(M), b = new THREE.Vector3(...B).applyMatrix4(M), L = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(MM(rad), MM(rad), L, seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_Y, b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return { g, L };
}
// the formwork's pieces in the order they go up, each { kind: 'props' | 'ledger' | 'joist' | 'deck' | 'side' |
// 'riser' | 'end', geo: { ply, wood, prop, galv } (geometries by material), from: [a, y, b] (where it comes from) }
export function stairForm(r) {
  const N = stairNums(r), out = [], slope = N.th, W = N.w;
  const P = (kind, from) => { const p = { kind, from, geo: { ply: [], wood: [], prop: [], galv: [] } }; out.push(p); return p; };
  // under the soffit: the deck 21, the joists 50 × 100 on edge, the ledgers 100 × 100 across, the props
  const nrm = [Math.sin(slope), -Math.cos(slope)], dir = [Math.cos(slope), Math.sin(slope)];
  const under = (a, d) => [a + nrm[0] * d, sof(N, a) + nrm[1] * d];   // (a point d mm under the soffit, square to it)
  const a0 = Math.max(0, N.aF), a1 = N.L, len = (a1 - a0) / N.cs, mid = (a0 + a1) / 2;
  // the props' lines: every ~1,1 m along the run, the first 400 past where the soffit leaves the floor
  const lines = []; for (let a = a0 + 450; a < a1 - 150; a += 1100) lines.push(a); if (!lines.length) lines.push((a0 + a1) / 2);
  const half = W / 2 + 60;
  for (const a of lines) {
    // the ledger: under the joists, level, across the width + 150 each side
    const [, yj] = under(a, 21 + 100), y = yj - 50;
    const pr = P('props', [0, 0, 0]);
    for (const b of [-(W / 2 - 120), W / 2 - 120]) {
      // the prop: its base plate on a sole board, the red outer tube, the galvanised inner one with the fork
      pr.geo.wood.push(box(r, [a, 25, b], [200, 50, 600]));
      pr.geo.galv.push(box(r, [a, 54, b], [150, 8, 150]));
      const top = y - 50, mid2 = 58 + (top - 58) * 0.55;
      pr.geo.prop.push(cyl(r, [a, 58, b], [a, mid2, b], 30, 10).g);
      pr.geo.galv.push(cyl(r, [a, mid2 - 80, b], [a, top - 10, b], 24, 10).g);
      pr.geo.galv.push(box(r, [a, top - 5, b], [120, 10, 120]));
    }
    const lg = P('ledger', [0, 400, 0]); lg.geo.wood.push(box(r, [a, y, 0], [100, 100, W + 300]));
  }
  // the joists along the slope, every ≤ 350 across, on edge under the deck
  const nj = Math.max(3, Math.ceil((W + 60) / 350) + 1), js = P('joist', [0, 500, 0]);
  for (let i = 0; i < nj; i++) { const b = -half + 2 * half * i / (nj - 1), [ca, cy] = under(mid, 21 + 50); js.geo.wood.push(box(r, [ca, cy, b], [len, 100, 50], slope)); }
  // the deck: film-faced plywood 21, the flight's width + the side boards' feet
  { const d = P('deck', [0, 600, 0]), [ca, cy] = under(mid, 10.5); d.geo.ply.push(box(r, [ca, cy, 0], [len, 21, W + 2 * 21 + 120], slope)); }
  // the side boards: plywood 21, cut to the steps (30 mm over each nosing), down to the deck; a stud every step
  const sideP = [];
  for (let k = 0; k < N.n - 1; k++) sideP.push([k * N.g - 20, k * N.h + 30], [(k + 1) * N.g - 20, (k + 1) * N.h + 30]);
  sideP.push([N.L, N.H - (r.slabT || 200)], [N.L, sof(N, N.L)], [a0, 0]);
  for (const sgn of [-1, 1]) {
    const sd = P('side', [0, 0, sgn * 700]), g = extrude(r, sideP, sgn > 0 ? W / 2 : -W / 2 - 21, sgn > 0 ? W / 2 + 21 : -W / 2);
    if (g) sd.geo.ply.push(g);
    // the studs on its outside: square to the slope, every second step, and a brace to the deck's edge
    for (let k = 1; k < N.n - 1; k += 2) { const a = k * N.g + N.g / 2, y0 = sof(N, a), y1 = (k + 1) * N.h + 20; sd.geo.wood.push(box(r, [a, (y0 + y1) / 2, sgn * (W / 2 + 21 + 25)], [50, y1 - y0, 50])); }
  }
  // the riser boards: 40 mm, the step's height, between the side boards; their lower edge bevelled (a board
  // set 30 mm up), held to the side boards by cleats; a timber over them along the flight (wider than 1 m)
  const rs = P('riser', [-300, 200, 0]);
  for (let k = 0; k < N.n - 1; k++) {
    const a = k * N.g - 20, y0 = k * N.h + 2, y1 = (k + 1) * N.h + 30;
    rs.geo.wood.push(box(r, [a, (y0 + y1) / 2, 0], [40, y1 - y0, W]));
    for (const sgn of [-1, 1]) rs.geo.wood.push(box(r, [a - 45, (y0 + y1) / 2, sgn * (W / 2 - 25)], [50, y1 - y0 + 40, 50]));
  }
  if (W > 1000) { const [ca] = [mid]; rs.geo.wood.push(box(r, [ca, (sof(N, ca) + N.s * ca) / 2 + N.h + 90, 0], [len, 50, 100], slope)); }
  // the top end under the slab: a board closing the flight's end below the slab's soffit
  { const e = P('end', [300, 0, 0]), y0 = sof(N, N.L), y1 = N.H - (r.slabT || 200); if (y1 - y0 > 20) e.geo.ply.push(box(r, [N.L + 10.5, (y0 + y1) / 2, 0], [21, y1 - y0, W + 42])); }
  return out;
}

// ---- the cage ------------------------------------------------------------------------------------------
// the bars in the flight's frame: [[A, B, d (mm)], …] (A, B — [a, y, b], mm)
export function stairBars(r) {
  const N = stairNums(r), c = STAIR.cover, out = [], W = N.w, slope = N.th;
  const nrm = [-Math.sin(slope), Math.cos(slope)];   // (up, square to the soffit)
  const over = (a, d) => [a + nrm[0] * d, sof(N, a) + nrm[1] * d];
  const aS = Math.max(0, N.aF) + 30, aE = N.L - 30;
  // the bottom bars Ø12 every 150 along the slope (their ends: down into the floor's starter bars, up into the slab's)
  const nm = Math.max(3, Math.floor((W - 2 * c - 12) / 150) + 1);
  for (let i = 0; i < nm; i++) {
    const b = -W / 2 + c + 6 + (W - 2 * c - 12) * i / (nm - 1), A = over(aS, c + 6), B = over(aE, c + 6);
    out.push([[A[0], Math.max(c, A[1]), b], [B[0], B[1], b], 12]);
  }
  // the distribution bars Ø8 every 200 across, on top of them
  const L = (aE - aS) / N.cs;
  for (let s = 50; s < L - 30; s += 200) { const a = aS + s * N.cs, [pa, py] = over(a, c + 12 + 4); if (py < c) continue; out.push([[pa, py, -W / 2 + c], [pa, py, W / 2 - c], 8]); }
  // in each step: an L bar Ø8 along its riser and its tread every 200 across, a nosing bar Ø10 along the step
  for (let k = 0; k < N.n - 1; k++) {
    const aN = (k + 1) * N.g, yN = (k + 1) * N.h;   // (the nosing of step k is at a = k·g, y = (k+1)·h — its tread back to (k+1)·g)
    const fa = k * N.g + c + 5, ty = yN - c - 5, ba = aN - 10, by = Math.max(sof(N, ba) + c + 20, k * N.h);
    for (let b = -W / 2 + c + 40; b <= W / 2 - c - 40 + 1; b += 200) {
      out.push([[fa, Math.max(sof(N, fa) + c + 16, k * N.h + c), b], [fa, ty, b], 8], [[fa, ty, b], [ba, ty, b], 8]);
      if (ty - by > 30) out.push([[ba, ty, b], [ba, by, b], 8]);
    }
    out.push([[fa + 6, ty - 9, -W / 2 + c], [fa + 6, ty - 9, W / 2 - c], 10]);
  }
  return out;
}
export function stairCageGeo(r) {
  const gs = stairBars(r).map(([A, B, d]) => { const { g, L } = cyl(r, A, B, d / 2, 7); g.setAttribute('aRib', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(L / (2 * MM(d / 2) * REBAR_TILE)), 1)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g.index ? g.toNonIndexed() : g; });
  return gs.length ? mergeGeometries(gs) : null;
}

// ---- the view ------------------------------------------------------------------------------------------
export const castDone = (r) => (r.fill || 0) >= 0.999;
export class StairView {
  constructor(group, mats, concMat) {
    this.group = new THREE.Group(); this.group.name = 'stairs'; group.add(this.group);
    this.mats = mats; this.concMat = concMat; this.rebar = makeRebarMaterial();
    this.items = new Map(); this.live = new Map(); this.ghost = null; this.models = new StairModels();
  }
  // the formwork's pieces as groups (the fitting animation moves them one by one); mat: one material for all (a ghost)
  formGroup(r, mat = null) {
    const G = new THREE.Group();
    for (const p of stairForm(r)) {
      const g = new THREE.Group(); g.userData.kind = p.kind; g.userData.from = p.from;
      for (const k of Object.keys(p.geo)) {
        if (!p.geo[k].length) continue;
        const geo = mergeGeometries(p.geo[k].map((q) => { const z = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(z.attributes)) if (!['position', 'normal', 'uv'].includes(n)) z.deleteAttribute(n); if (!z.attributes.uv) z.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(z.attributes.position.count * 2), 2)); if (!z.attributes.normal) z.computeVertexNormals(); return z; }));
        const m = new THREE.Mesh(geo, mat || this.mats[k] || this.mats.wood); m.castShadow = !mat; m.receiveShadow = true; m.userData.uOwner = r.id ?? null; g.add(m);
      }
      G.add(g);
    }
    return G;
  }
  cageGroup(r, mat = null) {
    const g = new THREE.Group(), geo = stairCageGeo(r);
    if (geo) { const m = new THREE.Mesh(geo, mat || this.rebar); m.userData.uOwner = r.id ?? null; g.add(m); }
    return g;
  }
  _build(r, fill) {
    const g = new THREE.Group();
    if (r.kind === 'ready') { if (this.models) { const m = this.models.mesh(r); if (m) { m.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id; }); g.add(m); } } return g; }
    if (r.cage && !(fill >= 0.999)) g.add(this.cageGroup(r));
    if (fill > 0) { const geo = stairConcrete(r, fill, r.pourT); if (geo) { const c = new THREE.Mesh(geo, this.concMat); c.castShadow = true; c.receiveShadow = true; c.userData.uOwner = r.id; c.userData.conc = 1; g.add(c); } }
    if (r.form && !r.stripped) g.add(this.formGroup(r));
    return g;
  }
  update(objects) {
    const seen = new Set();
    for (const r of objects.all('stair')) {
      const lv = this.live.get(r.id), fill = lv ? lv.fill : (r.fill || 0);
      const key = JSON.stringify([r.x, r.z, r.y0, r.y1, r.n, r.g, r.w, r.t, r.dir, r.form, r.cage, r.stripped, r.kind, r.model, r.pourT, Math.round(fill * 300), this.models?.ver ?? 0]);
      seen.add(r.id);
      const it = this.items.get(r.id);
      if (it && it.key === key) continue;
      if (it) this._drop(it.g);
      const g = this._build({ ...r, pourT: r.pourT ?? lv?.t }, fill); this.group.add(g); this.items.set(r.id, { key, g });
    }
    for (const [id, it] of this.items) if (!seen.has(id)) { this._drop(it.g); this.items.delete(id); }
  }
  _drop(g) { this.group.remove(g); g.traverse((o) => { if (o.isMesh && !o.userData.shared) o.geometry.dispose(); }); }
  // where it would go: its concrete faint and its outline, green / red
  setGhost(r, ok) {
    if (this.ghost) { this._drop(this.ghost); this.ghost = null; }
    if (!r) return;
    const col = ok ? 0x35d06a : 0xe0453a, g = new THREE.Group();
    const geo = r.kind === 'ready' ? null : stairConcrete(r, 1, 0);
    if (geo) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false })); m.renderOrder = 5; g.add(m); const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: col })); g.add(e); }
    else if (this.models) { const m = this.models.mesh(r, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false })); if (m) g.add(m); }
    g.traverse((o) => { if (o.isMesh || o.isLineSegments) o.raycast = () => {}; });
    this.ghost = g; this.group.add(g);
  }
}
