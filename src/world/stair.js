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

// the flight's numbers in mm: H, the rise h, the run L, the slope, the soffit's offset; the heel aF (the soffit comes down to
// 100 mm over the floor there, then a square face down to it — the realist 391: not a feather edge to nothing); the top kink ak (the
// soffit's last 300 mm up to the slab's soffit — no 59 mm step under the well's edge)
export function stairNums(r) {
  const H = (r.y1 - r.y0) / S, n = Math.max(2, r.n | 0), h = H / n, g = r.g, L = (n - 1) * g, th = Math.atan2(h, g), cs = Math.cos(th);
  const tp = r.t / cs, s = h / g, aF = Math.min(L, (HEEL + tp) / s), yb = H - (r.slabT || 200), kink = s * L - tp < yb - 5, ak = kink ? Math.max(aF, L - 300) : L;
  return { H, n, h, g, L, th, cs, s, tp, aF, yb, kink, ak, w: r.w, t: r.t };
}
const HEEL = 100;
// the soffit's height at a (mm, over the floor) — the straight line, and with its top kink
const sof = (N, a) => N.s * a - N.tp;
const sofK = (N, a) => (N.kink && a > N.ak ? sof(N, N.ak) + (N.yb - sof(N, N.ak)) * (a - N.ak) / (N.L - N.ak) : sof(N, a));
// the matrix from the flight's own frame (mm: a up the run, y up, b across) to the world
export function stairMatrix(r) {
  const [ux, uz] = r.dir, rx = -uz, rz = ux, k = S;
  return new THREE.Matrix4().set(ux * k, 0, rx * k, r.x, 0, k, 0, r.y0, uz * k, 0, rz * k, r.z, 0, 0, 0, 1);
}
// a point of the flight's frame (mm) in the world
export function stairPoint(r, a, y, b = 0) { return new THREE.Vector3(a, y, b).applyMatrix4(stairMatrix(r)); }
// the profile of its concrete (mm, a / y): the steps up, the top riser (the slab's edge), down the soffit to the heel
export function stairProfile(r) {
  const N = stairNums(r), P = [];
  for (let k = 0; k < N.n - 1; k++) P.push([k * N.g, k * N.h], [k * N.g, (k + 1) * N.h]);
  P.push([N.L, (N.n - 1) * N.h], [N.L, N.H]);
  if (N.kink) P.push([N.L, N.yb], [N.ak, sof(N, N.ak)]); else P.push([N.L, sof(N, N.L)]);
  P.push([N.aF, HEEL], [N.aF, 0]);
  return P;
}
// the concrete as far as it is poured, to a level y (mm): not a flat pond — laid step by step, its front a tongue down the
// deck at 12° under the current step (the realist 391); the steps behind it full to their nosings
const TONGUE = Math.tan(12 * Math.PI / 180);
export function stairClip(P, y, N) {
  const aY = N ? (y - N.h) / N.s : 0, f = (p) => p[1] + (N ? TONGUE * (p[0] - aY) : 0) - y, out = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], fa = f(A), fb = f(B);
    if (fa <= 0) out.push(A);
    if ((fa <= 0) !== (fb <= 0)) { const u = fa / (fa - fb); out.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u]); }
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
  const N = stairNums(r), P = fill >= 0.999 ? stairProfile(r) : stairClip(stairProfile(r), N.H * Math.max(0.002, fill), N);
  const g = extrude(r, P, -N.w / 2, N.w / 2); if (!g) return null;
  const n = g.attributes.position.count;
  g.setAttribute('aPour', new THREE.Float32BufferAttribute(new Float32Array(n).fill(pourT ?? -1e9), 1));
  g.setAttribute('aSm', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.9), 1));   // (the treads trowelled)
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.computeVertexNormals();
  return g;
}

// ---- the formwork --------------------------------------------------------------------------------------
// a box in the flight's frame (mm): its middle, its sizes along a / y / b, turned by ang about b (and by angX about a)
function box(r, c, sz, ang = 0, angX = 0) {
  const g = new THREE.BoxGeometry(sz[0], sz[1], sz[2]);
  if (angX) g.rotateX(angX);
  if (ang) g.rotateZ(ang);
  g.translate(c[0], c[1], c[2]); g.applyMatrix4(stairMatrix(r));
  return g;
}
// a cylinder in the flight's frame from A to B (mm), radius rad (mm), its ends closed (no holes seen into a bar's end)
function cyl(r, A, B, rad, seg = 8) {
  const M = stairMatrix(r), a = new THREE.Vector3(...A).applyMatrix4(M), b = new THREE.Vector3(...B).applyMatrix4(M), L = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(MM(rad), MM(rad), L, seg, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_Y, b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return { g, L };
}
// the support under one line of the formwork, by its height (the realist 391: a telescopic prop is 1,6–3,6 m; lower — a timber
// post 100 × 100 on wedges; under 0,4 m — a block on the sole board): its geometries into pr.geo
function support(r, pr, a, b, top) {
  pr.geo.wood.push(box(r, [a, 25, b], [200, 50, 600]));   // (the sole board)
  const hgt = top - 50;
  if (hgt < 400) { pr.geo.wood.push(box(r, [a, 50 + hgt / 2, b], [100, hgt, 100])); return; }
  if (hgt < 1600) {
    for (const sg of [-1, 1]) pr.geo.wood.push(box(r, [a + sg * 20, 65, b], [140, 15, 100], sg * 0.1));   // (a pair of wedges)
    pr.geo.wood.push(box(r, [a, 80 + (top - 80) / 2, b], [100, top - 80, 100])); return;
  }
  // the prop as on the slab's: base plate, the painted tube, the nut with its handles, the pin, the galvanised tube, the U-head
  pr.geo.galv.push(box(r, [a, 54, b], [150, 8, 150]));
  const mid2 = 58 + (top - 70 - 58) * 0.55;
  pr.geo.prop.push(cyl(r, [a, 58, b], [a, mid2, b], 30, 10).g);
  pr.geo.prop.push(cyl(r, [a, mid2, b], [a, mid2 + 45, b], 44, 10).g);
  pr.geo.galv.push(box(r, [a, mid2 + 22, b], [180, 12, 12]));
  pr.geo.galv.push(cyl(r, [a, mid2 - 80, b], [a, top - 70, b], 24, 10).g);
  pr.geo.galv.push(box(r, [a, mid2 + 80, b], [12, 12, 110]));
  pr.geo.galv.push(box(r, [a, top - 65, b], [150, 10, 120]));
  for (const sg of [-1, 1]) pr.geo.galv.push(box(r, [a + sg * 55, top - 30, b], [8, 70, 120]));
}
// the formwork's pieces in the order they go up, each { kind: 'props' | 'ledger' | 'joist' | 'deck' | 'heel' | 'side' | 'riser',
// geo: { ply, wood, prop, galv } (geometries by material), from: [a, y, b] (where it comes from), out: [a, y, b] (where it goes
// when struck — down off the concrete first, then this way)}. The riser boards go on after the cage (the realist 391).
export function stairForm(r) {
  const N = stairNums(r), out = [], slope = N.th, W = N.w, cs = N.cs;
  const P = (kind, from, outV) => { const p = { kind, from, out: outV, geo: { ply: [], wood: [], prop: [], galv: [] } }; out.push(p); return p; };
  // the joists' underside: the soffit less the deck 21 and the joist 100 (plumb); the deck's underside
  const yjb = (a) => sofK(N, a) - 121 / cs, ydb = (a) => sofK(N, a) - 21 / cs;
  const aT = (N.tp + 21 / cs) / N.s, aJ = (N.tp + 121 / cs) / N.s, aD = (HEEL + N.tp + 21 / cs) / N.s;
  const DW = W + 2 * 21 + 2 * 180, half = W / 2 + 21 + 120;
  // the lines of supports: the first 400 past the joists' foot, every ≤ 1,1 m, the last ≤ 200 from the top end; under each a
  // level ledger 100 × 100 the joists bear on by its downhill edge, a wedge on each joist over its uphill edge
  const lines = []; for (let a = aJ + 400; a < N.L - 300; a += 1100) lines.push(a); lines.push(N.L - 200);
  const nj = Math.max(3, Math.ceil(2 * half / 350) + 1), jb = Array.from({ length: nj }, (_, i) => -half + 2 * half * i / (nj - 1));
  lines.forEach((a, li) => {
    const top = yjb(a - 50), sg = li % 2 ? 1 : -1, pr = P('props', [0, 0, sg * 400], [0, -60, sg * 900]);
    for (const b of [-(W / 2 - 60), W / 2 - 60]) support(r, pr, a, b, top - 100);
    const lg = P('ledger', [0, 0, -sg * 700], [0, -50, -sg * 900]);
    lg.geo.wood.push(box(r, [a, top - 50, 0], [100, 100, DW + 100]));
    for (const b of jb) { const g = extrude(r, [[a - 50, top], [a + 50, top], [a + 50, yjb(a + 50)]], b - 25, b + 25); if (g) lg.geo.wood.push(g); }
  });
  // the joists 50 × 100 on edge along the slope, cut square to the floor at their foot against a stop timber on it
  { const js = P('joist', [-500, 0, 0], [0, -50, 900]), yt = (a) => ydb(a);
    const kp = N.kink ? [[N.ak, yt(N.ak)]] : [], kb = N.kink ? [[N.ak, yjb(N.ak)]] : [];
    for (const b of jb) { const g = extrude(r, [[aT, 0], ...kp, [N.L, yt(N.L)], [N.L, yjb(N.L)], ...kb, [aJ, 0]], b - 25, b + 25); if (g) js.geo.wood.push(g); }
    js.geo.wood.push(box(r, [aJ - 25, 50, 0], [50, 100, DW])); }
  // the deck: film-faced plywood 21 in sheets 2440 along the slope × 1220 across, 2 mm joints, wider than the flight by 180 each side
  { const d = P('deck', [0, 300, 0], [0, -50, -900]), a0 = aD, aE = N.L, Ls = (aE - a0) / cs, nS = Math.ceil(Ls / 2440), nB = Math.ceil(DW / 1220);
    for (let i = 0; i < nS; i++) for (let j = 0; j < nB; j++) {
      const s0 = Ls * i / nS, s1 = Ls * (i + 1) / nS, b0 = -DW / 2 + DW * j / nB, b1 = -DW / 2 + DW * (j + 1) / nB;
      const A0 = a0 + s0 * cs + 1, A1 = a0 + s1 * cs - 1;
      const mid = N.kink && N.ak > A0 && N.ak < A1 ? [N.ak] : [];
      const g = extrude(r, [[A0, sofK(N, A0)], ...mid.map((q) => [q, sofK(N, q)]), [A1, sofK(N, A1)], [A1, ydb(A1)], ...mid.map((q) => [q, ydb(q)]), [A0, ydb(A0)]], b0 + 1, b1 - 1); if (g) d.geo.ply.push(g);
    } }
  // the heel: a board 18 across its square face, on the floor
  { const h = P('heel', [-300, 0, 0], [-500, 0, 0]); h.geo.ply.push(box(r, [N.aF + 9, HEEL / 2, 0], [18, HEEL, W + 42])); }
  // the side boards: plywood 21, their top straight 30 over the nosings' line, down to the deck; studs every second step, a kicker
  // 50 × 50 along the deck by them and a brace at 45° from each stud to the deck's edge
  const top0 = (a) => N.h + N.s * a + 30;
  const sideP = [[-60, 0], [-60, top0(-60)], [N.L, N.H + 30]];
  if (N.kink) sideP.push([N.L, N.yb], [N.ak, sof(N, N.ak)]); else sideP.push([N.L, sof(N, N.L)]);
  sideP.push([N.aF, HEEL], [N.aF, 0]);
  for (const sgn of [-1, 1]) {
    const sd = P('side', [0, 0, sgn * 600], [0, 40, sgn * 700]), g = extrude(r, sideP, sgn > 0 ? W / 2 : -W / 2 - 21, sgn > 0 ? W / 2 + 21 : -W / 2);
    if (g) sd.geo.ply.push(g);
    const bo = sgn * (W / 2 + 21 + 25);
    for (let k = 1; k < N.n - 1; k += 2) {
      const a = k * N.g + N.g / 2, y0 = sofK(N, a), y1 = top0(a) - 10;
      if (a < aD) continue;
      sd.geo.wood.push(box(r, [a, (y0 + y1) / 2, bo], [50, y1 - y0, 50]));
      const d = Math.min(130, (y1 - y0) * 0.6), L2 = Math.SQRT2 * d;
      sd.geo.wood.push(box(r, [a, y0 + d / 2, bo + sgn * (25 + d / 2)], [40, L2, 40], 0, sgn * Math.PI / 4));
    }
    { const a0 = aD + 50, a1 = N.L - 50, ca = (a0 + a1) / 2; sd.geo.wood.push(box(r, [ca, sofK(N, ca) + 25, bo], [(a1 - a0) / cs, 50, 50], slope)); }
  }
  // the riser boards 40: each its own piece (they go on one by one, from the bottom), top = the nosing, bottom over the tread below;
  // cleats 50 × 50 nailed to the side boards over the tread (never into it); a timber over them along the flight (wider than 1 m)
  for (let k = 0; k < N.n - 1; k++) {
    const rs = P('riser', [-250, 120, 0], [-120, 200, 0]), a = k * N.g - 20, y0 = k * N.h + 2, y1 = (k + 1) * N.h;
    rs.geo.wood.push(box(r, [a, (y0 + y1) / 2, 0], [40, y1 - y0, W]));
    for (const sgn of [-1, 1]) rs.geo.wood.push(box(r, [a - 45, (y0 + y1 + 20) / 2, sgn * (W / 2 - 25)], [50, y1 + 20 - y0, 50]));
    rs.step = k;
  }
  if (W > 1000) { const t = P('riser', [-250, 120, 0], [0, 250, 0]), ca = N.L / 2; t.geo.wood.push(box(r, [ca, top0(ca) + 40, 0], [N.L / cs, 50, 100], slope)); t.step = N.n; }
  return out;
}

// ---- the cage ------------------------------------------------------------------------------------------
// the bars in the flight's frame: [[A, B, d (mm), tag], …] (A, B — [a, y, b], mm; tag: 'start' the starter bars (in the floor and
// out of the slab's edge, lapped 40d = 480 with the bottom bars), 'bot' the bottom bars, 'dist' the distribution bars, k — the bars
// of step k)
export function stairBars(r) {
  const N = stairNums(r), c = STAIR.cover, out = [], W = N.w;
  const nrm = [-Math.sin(N.th), Math.cos(N.th)];   // (up, square to the soffit)
  const over = (a, d) => [a + nrm[0] * d, sofK(N, a) + nrm[1] * d];
  const aS = N.aF + 30, aE = N.L - 30;
  // the bottom bars Ø12 every 150 along the slope, following the soffit's kink at the top
  const nm = Math.max(3, Math.floor((W - 2 * c - 12) / 150) + 1), bs = [];
  for (let i = 0; i < nm; i++) bs.push(-W / 2 + c + 6 + (W - 2 * c - 12) * i / (nm - 1));
  for (const b of bs) {
    const A = over(aS, c + 6), K = over(N.ak - 30, c + 6), E = [aE, (N.kink ? N.yb : sof(N, aE)) + c + 6];
    out.push([[A[0], A[1], b], [K[0], K[1], b], 12, 'bot']);
    if (N.kink) out.push([[K[0], K[1], b], [E[0], E[1], b], 12, 'bot']);
    // the starters beside each (14 mm across, touching): an L in the floor (150 down, 480 along), and out of the slab's edge
    const bb = b + (b > 0 ? -14 : 14), aL = N.aF - 60, U = over(aL + 480 * N.cs, c + 6);
    out.push([[aL, -150, bb], [aL, c + 6, bb], 12, 'start'], [[aL, c + 6, bb], [U[0], U[1], bb], 12, 'start']);
    const yS = N.yb + c + 6, D = over(N.L - 30 - 480 * N.cs, c + 6);
    out.push([[N.L + 450, yS, bb], [N.L - 30, yS, bb], 12, 'start'], [[N.L - 30, yS, bb], [D[0], D[1], bb], 12, 'start']);
  }
  // the distribution bars Ø8 every 200 across, on top of them
  const L = (N.ak - aS) / N.cs;
  for (let s = 50; s < L - 30; s += 200) { const a = aS + s * N.cs, [pa, py] = over(a, c + 12 + 4); if (py < c) continue; out.push([[pa, py, -W / 2 + c], [pa, py, W / 2 - c], 8, 'dist']); }
  // in each step: an L bar Ø8 along its riser and its tread every 200 across, a nosing bar Ø10 in its corner (touching: 4 + 5 mm)
  for (let k = 0; k < N.n - 1; k++) {
    const aN = (k + 1) * N.g, yN = (k + 1) * N.h;
    const fa = k * N.g + c + 5, ty = yN - c - 5, ba = aN - 10, by = Math.max(sofK(N, ba) + c + 20, k * N.h);
    for (let b = -W / 2 + c + 40; b <= W / 2 - c - 40 + 1; b += 200) {
      out.push([[fa, Math.max(sofK(N, fa) + c + 16, k * N.h + c), b], [fa, ty, b], 8, k], [[fa, ty, b], [ba, ty, b], 8, k]);
      if (ty - by > 30) out.push([[ba, ty, b], [ba, by, b], 8, k]);
    }
    out.push([[fa + 9, ty - 9, -W / 2 + c], [fa + 9, ty - 9, W / 2 - c], 10, k]);
  }
  return out;
}
// the plastic chairs (25) under the bottom bars on the deck, ~4 per m²: [[A, B], …] (the deck to the bar's underside, square to it)
export function stairChairs(r) {
  const N = stairNums(r), c = STAIR.cover, W = N.w, out = [], nrm = [-Math.sin(N.th), Math.cos(N.th)];
  const nm = Math.max(3, Math.floor((W - 2 * c - 12) / 150) + 1), len = (N.L - N.aF) / N.cs, step = nm / (4 * W / 1000) * 1000;
  for (let i = 0; i < nm; i++) {
    const b = -W / 2 + c + 6 + (W - 2 * c - 12) * i / (nm - 1);
    for (let s = 200 + (i % 2) * step / 2; s < len - 150; s += step) { const a = N.aF + s * N.cs, y = sofK(N, a); out.push([[a, y, b], [a + nrm[0] * c, y + nrm[1] * c, b]]); }
  }
  return out;
}
const barGeo = (r, A, B, d) => { const { g, L } = cyl(r, A, B, d / 2, 7); g.setAttribute('aRib', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(L / (2 * MM(d / 2) * REBAR_TILE)), 1)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g.index ? g.toNonIndexed() : g; };
export function stairCageGeo(r) {
  const gs = stairBars(r).map(([A, B, d]) => barGeo(r, A, B, d));
  return gs.length ? mergeGeometries(gs) : null;
}
const _chairMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.7 });
// the cage in its pieces as they go in (the realist 391, as the slab's — 355): the chairs, the starters, each bottom bar, each
// distribution bar, each step's bars — { phase, key } on each group's userData
export function stairCagePieces(r, rebar, mat = null) {
  const by = new Map(), add = (tag, g) => { (by.get(tag) || by.set(tag, []).get(tag)).push(g); };
  stairBars(r).forEach(([A, B, d, tag], i) => add(tag === 'bot' || tag === 'dist' ? tag + ':' + i : 'p:' + tag, barGeo(r, A, B, d)));
  const out = [];
  const ch = stairChairs(r).map(([A, B]) => { const { g } = cyl(r, A, B, 11, 6); for (const n of Object.keys(g.attributes)) if (!['position', 'normal'].includes(n)) g.deleteAttribute(n); return g.index ? g.toNonIndexed() : g; });
  if (ch.length) { const G = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(ch), mat || _chairMat); m.userData.uOwner = r.id ?? null; G.add(m); G.userData.phase = 'chair'; out.push(G); }
  // (the bottom bars of one side and its lapped part: in the order they are laid — starters, bottom, distribution, the steps up)
  const order = [...by.keys()].sort((p, q) => rank(p) - rank(q));
  for (const k of order) { const G = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(by.get(k)), mat || rebar); m.userData.uOwner = r.id ?? null; G.add(m); G.userData.phase = k.split(':')[0] === 'p' ? 'step' : k.split(':')[0]; out.push(G); }
  return out;
}
const rank = (k) => { const [t, v] = k.split(':'); if (t === 'p') return v === 'start' ? 1000 : 3e6 + (+v || 0); return t === 'bot' ? 2000 + +v : 1e6 + +v; };

// ---- the view ------------------------------------------------------------------------------------------
export const castDone = (r) => (r.fill || 0) >= 0.999;
export class StairView {
  constructor(group, mats, concMat) {
    this.group = new THREE.Group(); this.group.name = 'stairs'; group.add(this.group);
    this.mats = mats; this.concMat = concMat; this.rebar = makeRebarMaterial();
    this.items = new Map(); this.live = new Map(); this.ghost = null; this.models = new StairModels();
  }
  // the formwork's pieces as groups (the fitting animation moves them one by one); mat: one material for all (a ghost); kinds —
  // which (null: all)
  formGroup(r, mat = null, kinds = null) {
    const G = new THREE.Group();
    for (const p of stairForm(r)) {
      if (kinds && !kinds.includes(p.kind)) continue;
      const g = new THREE.Group(); g.userData.kind = p.kind; g.userData.from = p.from; g.userData.out = p.out; g.userData.step = p.step;
      for (const k of Object.keys(p.geo)) {
        if (!p.geo[k].length) continue;
        const geo = mergeGeometries(p.geo[k].map((q) => { const z = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(z.attributes)) if (!['position', 'normal', 'uv'].includes(n)) z.deleteAttribute(n); if (!z.attributes.uv) z.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(z.attributes.position.count * 2), 2)); if (!z.attributes.normal) z.computeVertexNormals(); return z; }));
        const m = new THREE.Mesh(geo, mat || this.mats[k] || this.mats.wood); m.castShadow = !mat; m.receiveShadow = true; m.userData.uOwner = r.id ?? null; g.add(m);
      }
      G.add(g);
    }
    return G;
  }
  cageGroup(r, mat = null) { const g = new THREE.Group(); for (const p of stairCagePieces(r, this.rebar, mat)) g.add(p); return g; }
  // the kinds of formwork standing: before the cage no riser boards (they go on after it); the sides struck first (sidesOff)
  static formKinds(r) {
    if (!r.form || r.stripped) return [];
    const K = ['props', 'ledger', 'joist', 'deck'];
    if (!r.sidesOff) K.push('heel', 'side'); if (r.cage && !r.sidesOff) K.push('riser');
    return K;
  }
  // the record's form and cage built once (their own key) — a pour step changes only the concrete (the realist 391: the cage's
  // 360 bars and the formwork were merged again on every step of the pour)
  _build(r) {
    const g = new THREE.Group();
    if (r.kind === 'ready') { if (this.models) { const m = this.models.mesh(r); if (m) { m.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id; }); g.add(m); } } return g; }
    const kinds = StairView.formKinds(r); if (kinds.length) g.add(this.formGroup(r, null, kinds));
    return g;
  }
  _conc(r, fill) {
    if (!(fill > 0)) return null;
    const geo = stairConcrete(r, fill, r.pourT); if (!geo) return null;
    const c = new THREE.Mesh(geo, this.concMat); c.castShadow = true; c.receiveShadow = true; c.userData.uOwner = r.id; c.userData.conc = 1; return c;
  }
  update(objects) {
    const seen = new Set();
    for (const r of objects.all('stair')) {
      const lv = this.live.get(r.id), fill = lv ? lv.fill : (r.fill || 0), rr = { ...r, pourT: r.pourT ?? lv?.t };
      const gkey = JSON.stringify([r.x, r.z, r.y0, r.y1, r.n, r.g, r.w, r.t, r.dir, r.form, r.cage, r.stripped, r.sidesOff, r.kind, r.model, r.slabT, this.models?.ver ?? 0]);
      const ckey = r.cage && !(fill >= 0.999) ? gkey : null, fkey = JSON.stringify([Math.round(fill * 300), r.pourT]);
      seen.add(r.id);
      let it = this.items.get(r.id);
      if (it && it.gkey !== gkey) { this._drop(it.g); if (it.cage) this._drop(it.cage); if (it.conc) this._drop(it.conc); this.items.delete(r.id); it = null; }
      if (!it) { it = { gkey, g: this._build(rr), cage: null, conc: null, ckey: null, fkey: null }; this.group.add(it.g); this.items.set(r.id, it); }
      if (it.ckey !== ckey) { if (it.cage) this._drop(it.cage); it.cage = ckey ? this.cageGroup(rr) : null; if (it.cage) this.group.add(it.cage); it.ckey = ckey; }
      if (it.fkey !== fkey) { if (it.conc) this._drop(it.conc); it.conc = this._conc(rr, fill); if (it.conc) this.group.add(it.conc); it.fkey = fkey; }
    }
    for (const [id, it] of this.items) if (!seen.has(id)) { this._drop(it.g); if (it.cage) this._drop(it.cage); if (it.conc) this._drop(it.conc); this.items.delete(id); }
  }
  _drop(g) { this.group.remove(g); g.traverse((o) => { if ((o.isMesh || o.isLineSegments) && !o.userData.shared) o.geometry.dispose(); }); }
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
