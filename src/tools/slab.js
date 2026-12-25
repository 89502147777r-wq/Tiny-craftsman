import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { COL_SECS, secOf, axisAt, colTop, castDone } from '../world/columns.js';
import { findBelt, openTops, dropSills, plan, toWorld, toFrame, beltContains, rle, unrle, snapS, roundAt } from './belt.js';
import { boxOf, unitBoxes } from './freeBrick.js';

// The floor slab (монолитное перекрытие) cast on the top of the walls (or on a cast ring
// beam), as on site: the formwork deck — film-faced plywood on timber beams (secondary
// every 500 mm, primary every 1,5 m) on telescopic steel props every 1,2 m standing on the
// floor below — and edge boards round it; a cage of two mats Ø12 every 200 mm both ways
// (the bottom one on plastic chairs, the top one on "frogs"); concrete from the hose,
// the vibrator, the rule, the trowel; once it has the strength the props come out.
//
// A cantilever (консоль): the slab runs on past one wall into the air (the "floating"
// floors of a high-tech house). Over it the bars that carry it are at the TOP (the slab
// is stretched along its top there): extra top bars Ø14 between the top mat's bars, from
// the edge back into the slab 1,5 × the cantilever.
//
// The slab is a ring-beam record (belt.js) of its own kind: the same plan of cells in the
// frame of the walls (100 mm here), the same concrete in it.
//   belt { kind: 'slab', … , deck (run lengths: the cells over the open, on the props),
//          cant: [ds, dt, mm] (the side of the cantilever in the frame, its length) }
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const SLAB = { open: 6000, cell: 100, H: 200, cover: 25, bar: 12, step: 200, cantBar: 14, deck: 18, sec: 500, prim: 1500, prop: 1200, beamH: 200, beamW: 80, Hc: 350, cap: 500 };   // (cap: the capital under a slab on one or two columns — walls.js)
// the cantilevers of a slab: one side ([ds, dt, mm]) or all round (a slab on one column)
export const cantsOf = (b) => b?.cants || (b?.cant ? [b.cant] : []);
export const isSlab = (b) => b?.kind === 'slab';

// The slab over the walls under the finger: { rec, n, area (m²), exists } or null.
// cantMm: the cantilever, on the side of the house nearest the finger
// opts (a project's slab — the «sail» of a villa): { H (mm, the slab's depth: 300 for a 3 m cantilever — the foreman), cants:
// [[dx, dz, mm], …] — cantilevers on given sides (a world direction each: past the walls that way, the whole side; two that meet
// — the corner filled too), within: [x0, z0, x1, z1] — only the walls in it carry it (a ring cast over two buildings at once: the
// slab on one of them, the other — a joint off), bridge: the widest gap (mm) in the walls under it still closed over }
export function findSlab(app, p, screen, finger, cantMm = 0, opts = {}) {
  const belts = app.objects.all('belt');
  // on cast columns / piles (no walls under it): the slab over the group of them
  const P = findPileSlab(app, p, screen, finger, belts, cantMm);
  if (P) return P;
  // on a cast ring beam: the slab goes on its top
  let base = belts.find((b) => !isSlab(b) && b.fill > 0.5 && beltContains(b, p.x, p.z) && p.y > b.top + b.H * 0.5 && p.y < b.top + b.H + MM(60));
  let T;
  if (base) T = base.top + Math.max(...base.lv) * S;
  else {
    const B = findBelt(app, p, screen, finger);
    if (!B) return null;
    base = B.rec; T = base.top;
    // a ring beam already on these walls: the slab goes on it, not under it
    if (belts.some((b) => !isSlab(b) && Math.abs(b.top - T) < MM(20) && beltContains(b, p.x, p.z))) return null;
    // separate pieces of masonry at this level (the owner, 2026-12-04: an L-corner, a wall, two piers — «хотел сделать перекрытие, но
    // не смог»): the ring under the finger is only its own piece; the slab goes over all of them — the rectangle of their outer faces —
    // when what the walls close round (as before) is under 60 % of it and no point of it is further than SLAB.open / 2 from the masonry
    if (!opts._raw) {
      const H = rawPieces(app, base, T);
      if (H) {
        const old = findSlab(app, p, screen, finger, 0, { ...opts, cants: null, fcants: null, _raw: true });
        if (!old || old.inside < 0.6 * H.cells) { base = H.base; opts = { ...opts, _hull: true }; }
      }
    }
  }
  const cmax = Math.max(cantMm, ...(opts.cants || opts.fcants || []).map((q) => q[2]));
  const c = MM(SLAB.cell), R = Math.round(MM(opts.bridge ? opts.bridge / 2 : 1600) / c), pad = Math.ceil(MM(cmax) / c) + 1;   // (opts.bridge: the widest gap in the walls the slab closes over — a ring beam bridging glass 2 × 2,5 m round a pier)   // (R: openings up to 3,2 m in the top course are bridged)
  const W = Math.ceil(base.ni * base.c / c), Hh = Math.ceil(base.nj * base.c / c), ni = W + 2 * pad, nj = Hh + 2 * pad;
  // (a game's slab: its cells' edges on the walls' faces — the outermost faces of each way at a cell edge, the realist 384: a grid off the
  // faces by half a cell made the overhang round a step 250 / 350 instead of 300; the rest of the faces snapped to (rec.lines))
  let offS = 0, offT = 0, faceS = null, faceT = null, wallBx = null;
  if (opts.follow) {
    const yaw0 = Math.atan2(-base.u[1], base.u[0]);
    const bx = openTops(unitBoxes(app).filter((q) => q.u.kind !== 'prop'), T).filter((q) => Math.abs(Math.sin(2 * (q.yaw - yaw0))) < 0.05);
    faceS = []; faceT = []; wallBx = bx;
    for (const q of bx) { const [cs, ct] = toFrame(base, q.x, q.z), par = Math.abs(Math.cos(q.yaw - yaw0)) > 0.7, hs = par ? q.hl : q.hw, ht = par ? q.hw : q.hl; faceS.push(cs - hs, cs + hs); faceT.push(ct - ht, ct + ht); }
    if (faceS.length) { const m0 = Math.min(...faceS), n0 = Math.min(...faceT); offS = m0 - Math.floor(m0 / c + 1e-6) * c; offT = n0 - Math.floor(n0 / c + 1e-6) * c; if (offS > c - MM(0.5)) offS = 0; if (offT > c - MM(0.5)) offT = 0; }
  }
  const at = (i, j) => toWorld(base, (i - pad + 0.5) * c + offS, (j - pad + 0.5) * c + offT);
  // the supports: the cells over the walls (the ring under them)
  const sup = new Uint8Array(ni * nj);
  let i0 = Infinity, i1 = -1, j0 = Infinity, j1 = -1;
  const wIn = opts.within ? (x, z) => x >= opts.within[0] && x <= opts.within[2] && z >= opts.within[1] && z <= opts.within[3] : () => true;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (beltContains(base, ...at(i, j)) && wIn(...at(i, j))) { sup[j * ni + i] = 1; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  if (i1 < 0) return null;
  // inside: all that the walls close round (what is not reached from outside). An opening
  // in the top course (a window up to the slab, a door) does not let the outside in: gaps
  // up to 2R between the walls along a row / a column of cells are closed for this
  const blk = sup.slice();
  const bridge = (n, m, at) => {
    for (let a = 0; a < m; a++) {
      let last = -1;
      for (let b = 0; b < n; b++) {
        if (!sup[at(a, b)]) continue;
        if (last >= 0 && b - last > 1 && b - last - 1 <= 2 * R) for (let q = last + 1; q < b; q++) blk[at(a, q)] = 1;
        last = b;
      }
    }
  };
  bridge(ni, nj, (j, i) => j * ni + i);
  bridge(nj, ni, (i, j) => j * ni + i);
  // an open corner (both walls stop short of it — a corner glazed from floor to slab): the slab
  // goes on over it, out to the corner (a cantilever on the two walls). At a corner of the walls'
  // outline: along its row and its column the walls begin within 2R of it — the notch between is
  // closed (a bigger one is the house's own shape: an L)
  const topBx = wallBx || openTops(unitBoxes(app).filter((q) => q.u.kind !== 'prop'), T);
  const real = (i, j) => { if (!sup[j * ni + i]) return false; const [x, z] = at(i, j); return topBx.some((q) => { const dx = x - q.x, dz = z - q.z; return Math.abs(dx * q.ux + dz * q.uz) <= q.hl + c * 0.6 && Math.abs(-dx * q.uz + dz * q.ux) <= q.hw + c * 0.6; }); };
  for (const [ci, cj, si, sj] of [[i0, j0, 1, 1], [i1, j0, -1, 1], [i0, j1, 1, -1], [i1, j1, -1, -1]]) {
    if (sup[cj * ni + ci]) continue;
    let di = 0, dj = 0;
    while (di <= 2 * R && !sup[cj * ni + ci + si * di]) di++;
    while (dj <= 2 * R && !sup[(cj + sj * dj) * ni + ci]) dj++;
    if (di > 2 * R || dj > 2 * R) continue;
    // (a step of the plan, not a glazed corner: a wall runs along the notch's inner side — across most of its width or height — the
    // owner's house with its front part standing out; the notch is outside)
    // (counted on the masonry itself, not the ring's cells: the ring bridges the gap between two piers — the owner's open corner with a
    // pier at each wall's end, 2,15 m in: the bridge read as a wall along the notch, the corner was cut out of the slab and its glass had
    // nothing over it)
    let along = 0, down = 0;
    for (let a = 0; a < di; a++) along += real(ci + si * a, cj + sj * dj) ? 1 : 0;
    for (let d = 0; d < dj; d++) down += real(ci + si * di, cj + sj * d) ? 1 : 0;
    if (along >= 0.8 * di || down >= 0.8 * dj) continue;
    for (let a = 0; a < di; a++) for (let d = 0; d < dj; d++) blk[(cj + sj * d) * ni + ci + si * a] = 1;
  }
  // an open side (the owner: a box of three walls — the slab lay on the walls' tops only, the inside was «outside»): a side of the
  // walls' outline with walls at both ends of it and none between — a U — is closed over, up to SLAB.open (a slab's span; wider —
  // the house's own shape: a courtyard). Looked for on the outline's edge row and up to 2R in (walls of unequal length: at the
  // shorter one's end); an L — walls at one end only — is not
  const open = Math.round(MM(SLAB.open) / c);
  for (const rows of [true, false]) {
    // (lines a: rows (a = j) or columns (a = i); lo/hi — the outline's first and last line, b0/b1 — its ends along a line)
    const at = rows ? (a, b) => a * ni + b : (a, b) => b * ni + a, [lo, hi, b0, b1] = rows ? [j0, j1, i0, i1] : [i0, i1, j0, j1];
    for (const [a0, da] of [[lo, 1], [hi, -1]]) {
      for (let k = 0; k <= 2 * R; k++) {
        const a = a0 + da * k;
        if (a < lo || a > hi) break;
        let first = -1, last = -1;
        for (let b = b0; b <= b1; b++) if (sup[at(a, b)]) { if (first < 0) first = b; last = b; }
        if (first < 0 || first - b0 > 2 * R || b1 - last > 2 * R) continue;
        let done = false, prev = -1;
        for (let b = first; b <= last; b++) {
          if (!sup[at(a, b)]) continue;
          if (prev >= 0 && b - prev > 1 && b - prev - 1 <= open) { for (let q = prev + 1; q < b; q++) blk[at(a, q)] = 1; done = true; }
          prev = b;
        }
        if (done) break;
      }
    }
  }
  const out = new Uint8Array(ni * nj), st = [];
  for (let i = 0; i < ni; i++) for (const j of [0, nj - 1]) if (!blk[j * ni + i] && !out[j * ni + i]) { out[j * ni + i] = 1; st.push(j * ni + i); }
  for (let j = 0; j < nj; j++) for (const i of [0, ni - 1]) if (!blk[j * ni + i] && !out[j * ni + i]) { out[j * ni + i] = 1; st.push(j * ni + i); }
  while (st.length) {
    const k = st.pop(), i = k % ni, j = (k / ni) | 0;
    for (const [a, d] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || d < 0 || a >= ni || d >= nj) continue; const q = d * ni + a; if (!blk[q] && !out[q]) { out[q] = 1; st.push(q); } }
  }
  const m = new Uint8Array(ni * nj);
  for (let k = 0; k < m.length; k++) m[k] = out[k] ? 0 : 1;
  // separate pieces of masonry (the owner, 2026-12-04: an L-corner, a wall, two piers — «хотел сделать перекрытие, но не смог»): no
  // ring closes round anything, the slab is over all of them — the rectangle of their outer faces. Taken when the walls are two pieces
  // or more and what they close round is under 60 % of that rectangle (a house of one ring, an L-shaped one, a U: as before), and no
  // point of it is further than SLAB.open / 2 from the masonry (a slab's span)
  let inside = 0; for (let k = 0; k < m.length; k++) inside += m[k];
  const hull = !!opts._hull;
  // («Прямоугольником», the owner 2026-12-05: «чтобы я мог сам выбрать — по контуру стен или сплошным»): the rectangle of the walls'
  // outer faces, notches and steps of the plan filled
  if (hull || opts.shape === 'solid') for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) m[j * ni + i] = 1;
  const core0 = m.slice();   // (the slab before its overhangs — the walls' outline or the rectangle: where the overhang strips start)
  // the side nearest the finger (a cantilever goes there; a tap on a slab's formwork changes that side's overhang)
  const [ps, pt] = toFrame(base, p.x, p.z), fi = (ps - offS) / c + pad - 0.5, fj = (pt - offT) / c + pad - 0.5;
  const side = [[1, 0, i1 - fi], [-1, 0, fi - i0], [0, 1, j1 - fj], [0, -1, fj - j0]].reduce((a, b) => (Math.abs(b[2]) < Math.abs(a[2]) ? b : a)).slice(0, 2);
  // the cantilever: past the wall on the side of the house nearest the finger, the whole width
  let cant = null;
  if (opts.follow && cantMm > 0 && !opts.fcants) opts = { ...opts, fcants: [[side[0], side[1], cantMm]] };   // (a game's slab: its one overhang the way of the others)
  if (cantMm > 0 && !opts.fcants) {
    const [ds, dt] = side;
    const n = Math.round(MM(cantMm) / c);
    for (let k = 1; k <= n; k++) {
      if (ds) { const i = ds > 0 ? i1 + k : i0 - k; for (let j = j0; j <= j1; j++) m[j * ni + i] = 1; }
      else { const j = dt > 0 ? j1 + k : j0 - k; for (let i = i0; i <= i1; i++) m[j * ni + i] = 1; }
    }
    cant = [ds, dt, cantMm];
  }
  let cants = null;
  if (opts.cants?.length || opts.fcants) {
    // (each given way in the frame of the walls: the side it points to most; opts.fcants — given in the frame already: [ds, dt, mm])
    const fr = opts.fcants ? opts.fcants.filter((q) => q[2] > 0) : opts.cants.map(([dx, dz, mm]) => { const [a, b] = toFrame(base, base.o[0] + dx, base.o[1] + dz), [a0, b0] = toFrame(base, base.o[0], base.o[1]), s1 = a - a0, t1 = b - b0; return Math.abs(s1) >= Math.abs(t1) ? [Math.sign(s1), 0, mm] : [0, Math.sign(t1), mm]; });
    if (opts.follow) {
      // (the game's: the overhang follows the slab's own outline — round every step of the plan (the owner's house: a front part stood out,
      // the roof's edge went round it): the outline moved out by the overhang of each way — the shape grown by a rectangle [−n−s, n+s] ×
      // [−n−t, n+t], rows then columns; the corners between two overhangs filled)
      const nOf = (a, b) => Math.round(MM((fr.find((q) => q[0] === a && q[1] === b) || [0, 0, 0])[2]) / c);
      const pS = nOf(1, 0), mS = nOf(-1, 0), pT = nOf(0, 1), mT = nOf(0, -1), r1 = new Uint8Array(ni * nj);
      for (let j = 0; j < nj; j++) { let last = -1e9; for (let i = 0; i < ni; i++) { if (m[j * ni + i]) last = i; if (i - last <= pS) r1[j * ni + i] = 1; } last = 1e9; for (let i = ni - 1; i >= 0; i--) { if (m[j * ni + i]) last = i; if (last - i <= mS) r1[j * ni + i] = 1; } }
      for (let i = 0; i < ni; i++) { let last = -1e9; for (let j = 0; j < nj; j++) { if (r1[j * ni + i]) last = j; if (j - last <= pT) m[j * ni + i] = 1; } last = 1e9; for (let j = nj - 1; j >= 0; j--) { if (r1[j * ni + i]) last = j; if (last - j <= mT) m[j * ni + i] = 1; } }
    } else for (const [ds, dt, mm] of fr) {
      const n = Math.round(MM(mm) / c);
      for (let k = 1; k <= n; k++) {
        if (ds) { const i = ds > 0 ? i1 + k : i0 - k; for (let j = j0; j <= j1; j++) m[j * ni + i] = 1; }
        else { const j = dt > 0 ? j1 + k : j0 - k; for (let i = i0; i <= i1; i++) m[j * ni + i] = 1; }
      }
    }
    // (two that meet: the corner between them filled — the slab goes on round it, diagonal top bars there — slabCage)
    if (!opts.follow) for (const A of fr) for (const B of fr) {
      if (!A[0] || !B[1]) continue;
      const na = Math.round(MM(A[2]) / c), nb = Math.round(MM(B[2]) / c);
      for (let a = 1; a <= na; a++) for (let b2 = 1; b2 <= nb; b2++) { const i = A[0] > 0 ? i1 + a : i0 - a, j = B[1] > 0 ? j1 + b2 : j0 - b2; m[j * ni + i] = 1; }
    }
    cants = fr.length ? fr : null; cant = null;
  }
  // rounded corners (the owner, 2026-12-06: the villas of his pictures — a slab's corners on a radius): every convex corner of the outline
  // on opts.round mm — not more than either edge at it (half, if it ends at another convex corner), and the arc never into the walls' outline (core0): it cuts the overhang
  // only (no curved masonry in the game) — less overhang, a smaller radius. rnd: [corner vertex i, j, R in cells, qs, qt] (qs, qt — the
  // way out of the slab at that corner)
  // opts.roundAt — some corners only (the owner, 2026-12-06: «а если нужно скруглить не все углы?»): [x, z, R mm, ox, oz] each — the sharp
  // corner's place on the plot and its way out (world); a corner of this outline takes the one nearest it (≤ 1,6 m) with the same way out
  // — it follows its corner when the overhang changes. cornersW — every convex corner [x, z, ox, oz] (a tap finds the one by the finger)
  const rnd = [], cornersW = [], roundAt = [];
  if (opts.follow) {
    // (on the outline as it was before any corner was cut — a cut corner's staircase is no corner, an edge keeps its length)
    const m0 = m.slice(), inM = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && !!m0[j * ni + i];
    for (let vj = 1; vj < nj; vj++) for (let vi = 1; vi < ni; vi++) {
      const q = [inM(vi - 1, vj - 1), inM(vi, vj - 1), inM(vi - 1, vj), inM(vi, vj)];
      if (q.filter(Boolean).length !== 1) continue;
      const k = q.indexOf(true), si = k % 2 ? 1 : -1, sj = k > 1 ? 1 : -1;   // (the inside cell's way from the vertex)
      const [wx, wz] = toWorld(base, (vi - pad) * c + offS, (vj - pad) * c + offT), [ox1, oz1] = toWorld(base, (vi - pad - si) * c + offS, (vj - pad - sj) * c + offT), wo = [Math.sign(Math.round((ox1 - wx) / c * 1e6)), Math.sign(Math.round((oz1 - wz) / c * 1e6))];
      cornersW.push([+wx.toFixed(6), +wz.toFixed(6), ...wo]);
      let Rw = opts.round > 0 ? MM(opts.round) / c : 0;
      if (!(opts.round > 0) && opts.roundAt?.length) {
        let best = null, bd = MM(1600);
        for (const e of opts.roundAt) { const d = Math.hypot(e[0] - wx, e[1] - wz); if (d < bd && e[3] === wo[0] && e[4] === wo[1]) { bd = d; best = e; } }
        if (best && best[2] > 0) { Rw = MM(best[2]) / c; roundAt.push([+wx.toFixed(6), +wz.toFixed(6), best[2], ...wo]); }
      }
      if (!(Rw > 0)) continue;
      // (the two edges at it: their length while the cells along stay on the outline)
      let La = 0; while (inM(vi + (si > 0 ? La : -La - 1), vj + (sj > 0 ? 0 : -1)) && !inM(vi + (si > 0 ? La : -La - 1), vj + (sj > 0 ? -1 : 0))) La++;
      let Lb = 0; while (inM(vi + (si > 0 ? 0 : -1), vj + (sj > 0 ? Lb : -Lb - 1)) && !inM(vi + (si > 0 ? -1 : 0), vj + (sj > 0 ? Lb : -Lb - 1))) Lb++;
      // (an edge that ends at another convex corner shares itself with it — half; at a step (concave) — all of it)
      const endA = inM(vi + (si > 0 ? La : -La - 1), vj + (sj > 0 ? 0 : -1)), endB = inM(vi + (si > 0 ? 0 : -1), vj + (sj > 0 ? Lb : -Lb - 1));
      let Rc = Math.min(Rw, endA ? La : La / 2, endB ? Lb : Lb / 2);
      // (the arc off the walls' outline: no cell of core0 in the corner's square past the arc)
      const cutCore = (r) => { for (let a = 0; a < Math.ceil(r); a++) for (let b2 = 0; b2 < Math.ceil(r); b2++) { const i = vi + (si > 0 ? a : -a - 1), j = vj + (sj > 0 ? b2 : -b2 - 1); if (i < 0 || j < 0 || i >= ni || j >= nj || !core0[j * ni + i]) continue; if (Math.hypot(r - a, r - b2) > r - 0.02) return true; } return false; };   // (its corner nearest the slab's — the wall's own corner, not the cell's middle)
      while (Rc >= 2 && cutCore(Rc)) Rc -= 1;
      if (Rc < 2) continue;   // (under 200 mm: square)
      rnd.push([vi, vj, Rc, -si, -sj]);
      for (let a = 0; a < Math.ceil(Rc); a++) for (let b2 = 0; b2 < Math.ceil(Rc); b2++) { const i = vi + (si > 0 ? a : -a - 1), j = vj + (sj > 0 ? b2 : -b2 - 1); if (Math.hypot(Rc - (a + 0.5), Rc - (b2 + 0.5)) > Rc) m[j * ni + i] = 0; }
    }
  }
  // cropped to what is in it
  let a0 = ni, a1 = -1, b0 = nj, b1 = -1;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (m[j * ni + i]) { a0 = Math.min(a0, i); a1 = Math.max(a1, i); b0 = Math.min(b0, j); b1 = Math.max(b1, j); }
  const NI = a1 - a0 + 1, NJ = b1 - b0 + 1, mask = new Uint8Array(NI * NJ), deck = new Uint8Array(NI * NJ), core = new Uint8Array(NI * NJ);
  let n = 0;
  for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) {
    const k = (j + b0) * ni + (i + a0);
    if (!m[k]) continue;
    mask[j * NI + i] = 1; n++; if (core0[k]) core[j * NI + i] = 1;
    // (a follow slab: the deck wherever no masonry is under the cell — the ring beam's bridging over a door in the ring is not a support:
    // the realist 384-2 found a hole 2,7 × 0,3 m in the deck over the projection's opening)
    if (!sup[k] || (wallBx && !wallBx.some((q) => { const [x, z] = toWorld(base, (i + a0 - pad + 0.5) * c + offS, (j + b0 - pad + 0.5) * c + offT), dx = x - q.x, dz = z - q.z; return Math.abs(dx * q.ux + dz * q.uz) <= q.hl + MM(20) && Math.abs(-dx * q.uz + dz * q.ux) <= q.hw + MM(20); }))) deck[j * NI + i] = 1;   // (20: a cell's middle in a joint between blocks is on the wall)
  }
  const [ox, oz] = toWorld(base, (a0 - pad) * c + offS, (b0 - pad) * c + offT);
  const rec = {
    type: 'belt', kind: 'slab', o: [+ox.toFixed(6), +oz.toFixed(6)], u: base.u.slice(), c: +c.toFixed(7), ni: NI, nj: NJ,
    mask: rle(mask), deck: rle(deck), top: +T.toFixed(6), H: +MM(opts.H || SLAB.H).toFixed(6), lv: new Array(n).fill(0), sm: new Array(n).fill(0.3), fill: 0, segs: [],
    cant, ...(cants ? { cants } : {}), ...(opts.follow ? { follow: 1 } : {}), ...(opts.shape === 'solid' ? { shape: 'solid' } : {}),
    // (rounded corners: [centre s, t (the slab's frame), R, qs, qt — the way out]; roundR — the radius asked for)
    ...(rnd.length ? { round: rnd.map(([vi, vj, Rc, qs, qt]) => [+((vi - a0) * c - qs * Rc * c).toFixed(6), +((vj - b0) * c - qt * Rc * c).toFixed(6), +(Rc * c).toFixed(6), qs, qt]) } : {}),
    ...(opts.follow && opts.round > 0 ? { roundR: opts.round } : {}),
    ...(roundAt.length ? { roundAt } : {}), ...(opts.follow ? { corners: cornersW } : {}),
  };
  rec.clip = slabClip(rec, app.objects.all('unit'), belts);
  if (faceS?.length) {
    // (the lines the slab's edges are snapped to (snapS): the walls' faces and each moved out by its way's overhang — every edge «face +
    // overhang» to the millimetre, a step's too, not only the outline's outer rectangle; the slab's own frame)
    const ds0 = (a0 - pad) * c + offS, dt0 = (b0 - pad) * c + offT, mmOf = (a, b) => MM((cants || []).find((q) => q[0] === a && q[1] === b)?.[2] || 0);
    const uniq = (v) => [...new Set(v.map((x) => +x.toFixed(6)))].sort((p, q) => p - q);
    rec.lines = [uniq(faceS.flatMap((f) => [f, f + mmOf(1, 0), f - mmOf(-1, 0)]).map((f) => f - ds0)), uniq(faceT.flatMap((f) => [f, f + mmOf(0, 1), f - mmOf(0, -1)]).map((f) => f - dt0))];
  }
  if (rec.lines) {
    // (only the lines the outline's edges are on — not every block's joint face: snapS takes the nearest within 0,8 of a cell)
    const MK = unrle(rec.mask, rec.ni * rec.nj), mk = (i, j) => i >= 0 && j >= 0 && i < rec.ni && j < rec.nj && MK[j * rec.ni + i];
    const edgeS = (L) => { const i = Math.round(L / c); if (Math.abs(L - i * c) > MM(1)) return false; for (let j = 0; j < rec.nj; j++) if (mk(i - 1, j) !== mk(i, j)) return true; return false; };
    const edgeT = (L) => { const j = Math.round(L / c); if (Math.abs(L - j * c) > MM(1)) return false; for (let i = 0; i < rec.ni; i++) if (mk(i, j - 1) !== mk(i, j)) return true; return false; };
    rec.lines = [rec.lines[0].filter(edgeS), rec.lines[1].filter(edgeT)];
  }
  if (opts.follow) rec.core = rle(core);
  liftHoles(app, rec);
  const exists = belts.some((b) => isSlab(b) && Math.abs(b.top - rec.top) < MM(30) && beltContains(b, p.x, p.z));
  return { rec, n, area: n * (SLAB.cell / 1000) ** 2, exists, side, hull, inside: inside * (c / MM(SLAB.cell)) ** 2 };
}

// (separate pieces of masonry under one slab: the units with their tops at T and square to the walls' frame, in a grid of the slab's
// cells over their bounds — ≥ 2 pieces (touching across a joint is one), every cell of the bounds within SLAB.open / 2 of them →
// { base: a ring-like plan of them (o, u, c, ni, nj, mask — what findSlab reads), cells: the bounds' count of cells } — or null)
function rawPieces(app, ref, T) {
  // (one frame whichever piece is under the finger: of the walls' four ways the one nearest +x — a wall along z and a pier along x give
  // the same slab, its sides the same; an overhang set on one side is found again from another piece)
  let [ux, uz] = ref.u; while (!(ux > Math.abs(uz) - 1e-9)) [ux, uz] = [uz, -ux];
  const c = MM(SLAB.cell), yaw0 = Math.atan2(-uz, ux);
  const ub = unitBoxes(app).filter((b) => b.u.kind !== 'prop'), boxes = dropSills(ub, openTops(ub, T), T).filter((b) => Math.abs(Math.sin(2 * (b.yaw - yaw0))) < 0.05);
  if (boxes.length < 2) return null;
  const F = boxes.map((b) => { const s = b.x * ux + b.z * uz, t = -b.x * uz + b.z * ux, par = Math.abs(Math.cos(b.yaw - yaw0)) > 0.7; return { s, t, hs: par ? b.hl : b.hw, ht: par ? b.hw : b.hl }; });
  const s0 = Math.min(...F.map((f) => f.s - f.hs)), t0 = Math.min(...F.map((f) => f.t - f.ht)), s1 = Math.max(...F.map((f) => f.s + f.hs)), t1 = Math.max(...F.map((f) => f.t + f.ht));
  const ni = Math.ceil((s1 - s0) / c - 1e-6), nj = Math.ceil((t1 - t0) / c - 1e-6);
  if (ni * nj > 250000 || ni < 2 || nj < 2) return null;
  const m = new Uint8Array(ni * nj), e = MM(4);
  for (const f of F) {
    const i0 = Math.max(0, Math.ceil((f.s - f.hs - e - s0) / c - 0.5)), i1 = Math.min(ni - 1, Math.floor((f.s + f.hs + e - s0) / c - 0.5));
    const j0 = Math.max(0, Math.ceil((f.t - f.ht - e - t0) / c - 0.5)), j1 = Math.min(nj - 1, Math.floor((f.t + f.ht + e - t0) / c - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) m[j * ni + i] = 1;
  }
  // the pieces (8 ways round)
  const lab = new Uint8Array(ni * nj); let n = 0;
  for (let k0 = 0; k0 < ni * nj && n < 2; k0++) {
    if (!m[k0] || lab[k0]) continue;
    n++; const st = [k0]; lab[k0] = 1;
    while (st.length) { const k = st.pop(), i = k % ni, j = (k / ni) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= ni || b >= nj) continue; const q = b * ni + a; if (m[q] && !lab[q]) { lab[q] = 1; st.push(q); } } }
  }
  if (n < 2) return null;
  // (every cell of the bounds within reach of the masonry: two passes of the chamfer distance)
  const d = new Float32Array(ni * nj), reach = MM(SLAB.open / 2) / c;
  for (let k = 0; k < d.length; k++) d[k] = m[k] ? 0 : 1e9;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const k = j * ni + i; let v = d[k]; if (i) v = Math.min(v, d[k - 1] + 1); if (j) v = Math.min(v, d[k - ni] + 1); if (i && j) v = Math.min(v, d[k - ni - 1] + 1.4142); if (j && i < ni - 1) v = Math.min(v, d[k - ni + 1] + 1.4142); d[k] = v; }
  for (let j = nj - 1; j >= 0; j--) for (let i = ni - 1; i >= 0; i--) { const k = j * ni + i; let v = d[k]; if (i < ni - 1) v = Math.min(v, d[k + 1] + 1); if (j < nj - 1) v = Math.min(v, d[k + ni] + 1); if (i < ni - 1 && j < nj - 1) v = Math.min(v, d[k + ni + 1] + 1.4142); if (j < nj - 1 && i) v = Math.min(v, d[k + ni - 1] + 1.4142); d[k] = v; }
  for (let k = 0; k < d.length; k++) if (d[k] > reach) return null;
  const o = [ux * s0 - uz * t0, uz * s0 + ux * t0];
  return { base: { id: `pieces:${o[0].toFixed(5)}:${o[1].toFixed(5)}:${ni}x${nj}`, o, u: [ux, uz], c, ni, nj, mask: rle(m), top: T }, cells: ni * nj };
}

// The slab on cast columns / piles (a slab on piles, a terrace on columns): the column under the
// finger (its top nearest on the screen), the cast ones with their tops at that level (± 30 mm),
// each within 6 m of another of them; at least three. A rectangle round their tops (out by 100 mm
// past their faces), on the plot's axes; the cells over the tops carry it, the rest is the deck on
// the props (they stand on the ground / what is under it).
// cantMm: the cantilever — past the piles' edge on the side nearest the finger, the whole width (on its own
// props and formwork like the rest; its top bars back into the slab as over walls)
// (on one or two columns — a tree column's trunk, its branches: a slab carried by its cantilevers all round,
// SLAB.Hc thick — no slab stands on fewer than three columns without them)
// (a lift's shaft standing on its own carries one too: on the bearing plates of its posts — as one support,
// its section the shaft's; the slab gets its opening over the shaft — the cabin rides up through it)
export function findPileSlab(app, p, screen, finger, belts = app.objects.all('belt'), cantMm = 0) {
  const shafts = app.objects.all('lift').map((r) => ({ id: 'lift' + r.id, x: r.x, z: r.z, y0: r.y0, h: r.top - r.y0, tilt: [0, 0], sec: 'sq', a: Math.max(r.w, r.d) + 2 * 130, lift: r }));
  const cols = [...app.objects.all('column').filter(castDone), ...shafts];
  if (cols.length < (cantMm > 0 ? 1 : 3)) return null;
  let pick = null, bd = Infinity;
  for (const r of cols) {
    const top = colTop(r), [x, z] = axisAt(r, top);
    let d;
    if (finger) { const sp = screen(new THREE.Vector3(x, top, z)); if (!sp.front) continue; d = Math.hypot(sp.x - finger.x, sp.y - finger.y); if (d > 110) continue; }
    else { d = Math.hypot(p.x - x, p.z - z); if (d > MM(secOf(r).a)) continue; d += Math.abs(p.y - top); }   // (a column over a pile: the one whose top is at the point)
    if (d < bd) bd = d, pick = r;
  }
  if (!pick) return null;
  const T = colTop(pick), same = cols.filter((r) => Math.abs(colTop(r) - T) < MM(30)), grp = [pick];
  for (let grew = true; grew;) { grew = false; for (const r of same) if (!grp.includes(r) && grp.some((q) => Math.hypot(q.x - r.x, q.z - r.z) < MM(6000))) { grp.push(r); grew = true; } }
  const round = grp.length < 3;
  if (round && !(cantMm > 0)) return null;
  const c = MM(SLAB.cell), tops = grp.map((r) => { const [x, z] = axisAt(r, colTop(r)); return { x, z, a: MM(secOf(r).a / 2), round: secOf(r).round }; });
  let x0 = Math.min(...tops.map((t) => t.x - t.a)) - MM(100), x1 = Math.max(...tops.map((t) => t.x + t.a)) + MM(100);
  let z0 = Math.min(...tops.map((t) => t.z - t.a)) - MM(100), z1 = Math.max(...tops.map((t) => t.z + t.a)) + MM(100);
  let cant = null, cants = null;
  if (round) { const L = MM(cantMm); x0 -= L; x1 += L; z0 -= L; z1 += L; cants = [[1, 0, cantMm], [-1, 0, cantMm], [0, 1, cantMm], [0, -1, cantMm]]; } else if (cantMm > 0) {
    const q = finger && p ? p : { x: (x0 + x1) / 2, z: z1 }, sides = [[1, 0, x1 - q.x], [-1, 0, q.x - x0], [0, 1, z1 - q.z], [0, -1, q.z - z0]];
    const [ds, dt] = sides.reduce((a, b) => (Math.abs(b[2]) < Math.abs(a[2]) ? b : a)), L = MM(cantMm);
    if (ds > 0) x1 += L; else if (ds < 0) x0 -= L; else if (dt > 0) z1 += L; else z0 -= L;
    cant = [ds, dt, cantMm];
  }
  const ni = Math.max(1, Math.round((x1 - x0) / c)), nj = Math.max(1, Math.round((z1 - z0) / c)), n = ni * nj;
  const mask = new Uint8Array(n).fill(1), deck = new Uint8Array(n).fill(1);
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const x = x0 + (i + 0.5) * c, z = z0 + (j + 0.5) * c;
    if (tops.some((t) => (t.round ? Math.hypot(x - t.x, z - t.z) <= t.a : Math.abs(x - t.x) <= t.a && Math.abs(z - t.z) <= t.a))) deck[j * ni + i] = 0;
  }
  const rec = {
    type: 'belt', kind: 'slab', o: [+x0.toFixed(6), +z0.toFixed(6)], u: [1, 0], c: +c.toFixed(7), ni, nj,
    mask: rle(mask), deck: rle(deck), top: +T.toFixed(6), H: +MM(round ? SLAB.Hc : SLAB.H).toFixed(6), lv: new Array(n).fill(0), sm: new Array(n).fill(0.3), fill: 0, segs: [],
    cant, piles: grp.length, ...(cants ? { cants } : {}),
  };
  rec.clip = [0, 0, +(ni * c).toFixed(6), +(nj * c).toFixed(6)];
  liftHoles(app, rec);
  const exists = belts.some((b) => isSlab(b) && Math.abs(b.top - rec.top) < MM(30) && beltContains(b, tops[0].x, tops[0].z));
  return { rec, n, area: n * (SLAB.cell / 1000) ** 2, exists };
}


// the openings over the lifts under a slab being set out (the shaft inside its posts, + 20 mm all round):
// in the formwork before the concrete, as on site; flagged [.., 1] — a lift's (no skylight on a roof there)
export function liftHoles(app, rec) {
  for (const L of app.objects.all('lift')) {
    if (L.top > rec.top + MM(30)) continue;
    const [s, t] = toFrame(rec, L.x, L.z);
    if (s < 0 || t < 0 || s > rec.ni * rec.c || t > rec.nj * rec.c) continue;
    const hw = MM(L.w / 2 - 120 + 20), hd = MM(L.d / 2 - 120 + 20), ax = Math.abs(L.u[0]) > 0.5;
    const ex = ax ? hd : hw, ez = ax ? hw : hd;
    // (the cells over the shaft were marked «on a support» — no deck: inside its posts it is open, the hole goes there)
    const dk = unrle(rec.deck, rec.ni * rec.nj), [sa, ta] = toFrame(rec, L.x - ex, L.z - ez), [sb, tb] = toFrame(rec, L.x + ex, L.z + ez);
    for (let j = Math.max(0, Math.floor(Math.min(ta, tb) / rec.c)); j < Math.min(rec.nj, Math.ceil(Math.max(ta, tb) / rec.c)); j++) for (let i = Math.max(0, Math.floor(Math.min(sa, sb) / rec.c)); i < Math.min(rec.ni, Math.ceil(Math.max(sa, sb) / rec.c)); i++) dk[j * rec.ni + i] = 1;
    rec.deck = rle(dk);
    const H = slabHole(rec, L.x - ex, L.z - ez, L.x + ex, L.z + ez);
    if (!H.patch) continue;
    Object.assign(rec, H.patch);
    rec.holes = rec.holes.map((q, k) => (k === rec.holes.length - 1 ? [...q.slice(0, 4), 1] : q));
  }
}

// the slab's true outline in its frame: the outer faces of what carries it (the walls whose
// top is its bottom, a ring beam cast on them), out by the cantilever — or null
export function slabClip(b, units, belts) {
  const pts = [], inGrid = ([s, t]) => s > -b.c * 2 && t > -b.c * 2 && s < (b.ni + 2) * b.c && t < (b.nj + 2) * b.c;
  for (const u of units) {
    if (!u.p || !u.s || !u.q || u.kind === 'prop' || Math.abs(u.p[1] + u.s[1] / 2 - b.top) > MM(30)) continue;
    const x = boxOf(u);
    for (const [a, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(toFrame(b, x.x + x.ux * x.hl * a - x.uz * x.hw * w, x.z + x.uz * x.hl * a + x.ux * x.hw * w));
  }
  for (const r of belts || []) {
    if (isSlab(r) || !(r.fill > 0.3) || Math.abs(r.top + r.H - b.top) > MM(30) || !r.segs) continue;
    for (const [a0, a1, l, h, par] of r.segs) for (const [a, o] of [[a0, -h], [a1, -h], [a0, h], [a1, h]]) pts.push(toFrame(b, ...toWorld(r, par ? a : l + o, par ? l + o : a)));
  }
  const q = pts.filter(inGrid);
  if (q.length < 4) return null;
  const c = [Math.min(...q.map((v) => v[0])), Math.min(...q.map((v) => v[1])), Math.max(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1]))];
  for (const [ds, dt, mm] of cantsOf(b)) { if (ds > 0) c[2] += MM(mm); if (ds < 0) c[0] -= MM(mm); if (dt > 0) c[3] += MM(mm); if (dt < 0) c[1] -= MM(mm); }
  return c.map((v) => +v.toFixed(6));
}

// the deck cells of a slab (over the open)
const _deck = new Map();
export function deckOf(b) {
  const key = b.id + ':' + b.ni + 'x' + b.nj;
  const c = _deck.get(key);
  if (c && c.rec === b.deck) return c.m;
  const m = unrle(b.deck, b.ni * b.nj);
  _deck.set(key, { rec: b.deck, m });
  return m;
}

// The formwork of an overhang that follows the plan's steps (b.follow, the realist 384): the overhang cut into strips, one a face of the
// walls' outline — a strip along s (its edge out ±t) takes the convex corners, one along t stops 20 mm short of them. In each: the primaries
// PARALLEL to the face — line A on brackets in the wall (axis 60 off the face, 70 for an overhang > 400), line B on props (100 in from the
// edge, 125), between them on props every ≤ 1,2 m; each on ≥ 2 supports ≤ 1,2 m apart, its end ≤ 300 past one; the secondaries across
// every ≤ 500, from 30 off the face to the edge + 100 (the plywood's lip under the edge board) — where the next strip is, 20 short of it.
// A piece < 1 m — timber 100 × 200, not an H20. Props ≥ 130 mm off any face of the masonry, their soles along their beam.
// Out: { sec, prim (each [s0, t0, s1, t1, timber]), props ([x, z, f0, top, alongT]), brackets ([x, z, y, dx, dz, depth]) }
function followForm(b, floor, M0, core, B2, yPrim) {
  const { ni, nj, c } = b, N = ni * nj, cants = b.cants || [], cantOf = (ds, dt) => Math.round(MM(cants.find((q) => q[0] === ds && q[1] === dt)?.[2] || 0) / c - 1e-6);
  const O = new Uint8Array(N); for (let k = 0; k < N; k++) O[k] = M0[k] && !core[k] ? 1 : 0;
  const inC = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && core[j * ni + i];
  // each overhang cell: its strip's kind (1 — along s, its normal ±t; 2 — along t) and the normal's sign
  const kind = new Int8Array(N), sgn = new Int8Array(N), fc = new Int32Array(N);   // (fc: the row / column of the core cell its face is on)
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const k = j * ni + i; if (!O[k]) continue;
    let done = false;
    for (const dt of [1, -1]) { const n = cantOf(0, dt); for (let q = 1; q <= n && !done; q++) if (inC(i, j - dt * q)) { kind[k] = 1; sgn[k] = dt; fc[k] = j - dt * q; done = true; } }
    for (const ds of [1, -1]) { const n = cantOf(ds, 0); for (let q = 1; q <= n && !done; q++) if (inC(i - ds * q, j)) { kind[k] = 2; sgn[k] = ds; fc[k] = i - ds * q; done = true; } }
    if (!done) {
      // (a convex corner: to the strip along s, the side the nearest core cell is on)
      let best = Infinity;
      for (let dj = -40; dj <= 40; dj++) for (let di = -40; di <= 40; di++) if (inC(i + di, j + dj) && dj !== 0 && di * di + dj * dj < best) { best = di * di + dj * dj; kind[k] = 1; sgn[k] = dj < 0 ? 1 : -1; fc[k] = j + dj; }
    }
  }
  // the strips: connected cells of a kind, a sign and a face (the projection's front and the recessed fronts — two strips)
  const comp = new Int32Array(N).fill(-1), comps = [];
  for (let k0 = 0; k0 < N; k0++) {
    if (!kind[k0] || comp[k0] >= 0) continue;
    const id = comps.length, cells = [k0]; comp[k0] = id;
    for (let h = 0; h < cells.length; h++) { const k = cells[h], i = k % ni, j = (k / ni) | 0; for (const [a, e] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || e < 0 || a >= ni || e >= nj) continue; const k2 = e * ni + a; if (comp[k2] < 0 && kind[k2] === kind[k0] && sgn[k2] === sgn[k0] && fc[k2] === fc[k0]) { comp[k2] = id; cells.push(k2); } } }
    comps.push({ id, cells, kind: kind[k0], sg: sgn[k0], fc: fc[k0] });
  }
  const sec = [], prim = [], props = [], brackets = [], dbg = [];
  const clearProp = (s, t) => !B2 || !B2.some((q) => s > q[0] - MM(130) && s < q[2] + MM(130) && t > q[1] - MM(130) && t < q[3] + MM(130));
  for (const C of comps) {
    // in the strip's own terms: a — along its face, n — out from it; P(a, n) → [s, t]; its cells as (ia, in)
    const T = C.kind === 1, P = (a, n) => (T ? [a, n] : [n, a]), cellAN = (ia, inn) => (T ? inn * ni + ia : ia * ni + inn), nA = T ? ni : nj, nN = T ? nj : ni;
    const own = (ia, inn) => ia >= 0 && inn >= 0 && ia < nA && inn < nN && comp[cellAN(ia, inn)] === C.id;
    let n0 = Infinity, n1 = -Infinity, a0 = Infinity, a1 = -Infinity;
    for (const k of C.cells) { const i = k % ni, j = (k / ni) | 0, ia = T ? i : j, inn = T ? j : i; n0 = Math.min(n0, inn); n1 = Math.max(n1, inn); a0 = Math.min(a0, ia); a1 = Math.max(a1, ia); }
    const sg = C.sg, nf = sg > 0 ? (C.fc + 1) * c : C.fc * c, ne = sg > 0 ? (n1 + 1) * c : n0 * c, cant = Math.abs(ne - nf);
    // (what is past the end of a run along a: the slab's edge — free; another strip — 20 short; the wall's — 70 short)
    const past = (ia, inn) => { if (ia < 0 || ia >= nA) return 0; const k = cellAN(ia, inn); return !M0[k] ? 0 : core[k] ? MM(70) : MM(20); };
    const rowRuns = (n) => { const inn = Math.floor(n / c), out = []; for (let ia = a0; ia <= a1;) { if (!own(ia, inn)) { ia++; continue; } const s0 = ia; while (own(ia, inn)) ia++; out.push([s0 * c + past(s0 - 1, inn), ia * c - past(ia, inn)]); } return out; };
    const nA_ = sg * (cant <= MM(400) ? MM(62) : MM(72)),   // (the axis 60 / 70 off the face — 2 over: the beam's 40 + 20 clear, not 19,99)
     nB_ = sg * (cant <= MM(400) ? MM(100) : MM(125));
    const lineA = nf + nA_, lineB = ne - nB_, ls = cant <= MM(400) ? [[lineB, false]] : [[lineA, true]];
    // (an overhang ≤ 400: one primary on props 100 in from the edge — A 60 off the face and B 200 off it were 138 apart, two beams side by
    // side on brackets and props: the realist 384-2)
    if (cant > MM(400) && sg * (lineB - lineA) >= MM(120)) {
      const m = Math.ceil(sg * (lineB - lineA) / MM(1200));
      for (let q = 1; q <= m; q++) ls.push([lineA + (lineB - lineA) * q / m, false]);
    }
    // (a prop: ≥ 130 off any face of the masonry, its sole (600 × 200 along its beam) clear of another's — moved along up to 300)
    const putProp = (v, n, a, e) => {
      for (const dv of [0, MM(60), -MM(60), MM(120), -MM(120), MM(200), -MM(200), MM(300), -MM(300)]) {
        const w = Math.min(e - MM(50), Math.max(a + MM(50), v + dv)), [s, t] = P(w, n);
        if (!clearProp(s, t)) continue;
        const [x, z] = toWorld(b, s, t);
        if (props.some((q) => Math.hypot(q[0] - x, q[1] - z) < MM(220))) continue;
        // (on its own line ≥ 600 from the next — the soles end to end, not over each other: the realist 384-2)
        if (mine.some((q) => Math.abs(q[1] - n) < MM(30) && Math.abs(q[0] - w) < MM(590))) continue;
        const f = floor(x, z); if (yPrim - f > MM(300)) { props.push([x, z, f, yPrim, T ? 0 : 1]); mine.push([w, n]); }
        return w;
      }
      return null;
    };
    const mine = [];   // (this strip's props: [along, line])
    // (props on a line ≥ 600 apart — their soles 600 long end to end: a piece < 600 — one in its middle; < 900 — two 600 apart about it)
    const along = (a, e, from, to) => { const L = to - from, md = (from + to) / 2, m = Math.max(1, Math.ceil((L - MM(300)) / MM(1200))); return L < MM(600) ? [md] : L < MM(900) ? [md - MM(300), md + MM(300)] : Array.from({ length: m + 1 }, (_, q) => from + MM(150) + (L - MM(300)) * q / m); };
    for (const [n, onWall] of ls) for (let [a, e] of rowRuns(n)) {
      if (e - a < MM(150)) continue;
      if (onWall && B2) {
        // line A: on brackets in the wall behind it — on a block's body (40 in from its ends, not on a joint), ≤ 1,2 m apart; where there is
        // no wall behind for > 400 — props; a stub ≤ 400 past the wall's end — the beam cut 280 past its last bracket (the corner's
        // secondaries on it and on line B — the realist 384)
        const iv = B2.filter((q) => (T ? Math.abs((sg > 0 ? q[3] : q[1]) - nf) < MM(30) : Math.abs((sg > 0 ? q[2] : q[0]) - nf) < MM(30))).map((q) => (T ? [q[0] + MM(40), q[2] - MM(40)] : [q[1] + MM(40), q[3] - MM(40)])).map(([u, w]) => [Math.max(u, a + MM(30)), Math.min(w, e - MM(30))]).filter(([u, w]) => w >= u).sort((p, q) => p[0] - q[0]);
        const cov = (lo, hi) => { let best = null; for (const [u, w] of iv) if (u <= hi && w >= lo) best = Math.max(best ?? -Infinity, Math.min(w, hi)); return best; };
        const first = (lo) => { let best = null; for (const [u, w] of iv) if (w >= lo) { const v = Math.max(u, lo); if (best == null || v < best) best = v; } return best; };
        const pos = [];
        if (iv.length) {
          let x = cov(a, a + MM(150)) ?? first(a); if (x != null) pos.push(x);
          const E = e - MM(150);
          while (x != null && x < E - MM(1)) { let nx = cov(x + MM(1), Math.min(x + MM(1200), E)); if (nx == null || nx <= x + MM(50)) nx = first(x + MM(1)); if (nx == null || nx <= x) break; pos.push(nx); x = nx; }
        }
        if (pos.length) {
          const A0 = pos[0] - a > MM(400) ? a : Math.max(a, pos[0] - MM(280)), E0 = e - pos[pos.length - 1] > MM(400) ? e : Math.min(e, pos[pos.length - 1] + MM(280));
          prim.push([...P(A0, n), ...P(E0, n), E0 - A0 < MM(1000)]);
          for (const w of pos) { const q = B2.find((q2) => (T ? w > q2[0] && w < q2[2] && Math.abs((sg > 0 ? q2[3] : q2[1]) - nf) < MM(30) : w > q2[1] && w < q2[3] && Math.abs((sg > 0 ? q2[2] : q2[0]) - nf) < MM(30))); const [x0, z0] = toWorld(b, ...P(w, nf)), [x1, z1] = toWorld(b, ...P(w, n)); brackets.push([x0, z0, yPrim, x1 - x0, z1 - z0, q ? (T ? q[3] - q[1] : q[2] - q[0]) : 0]); }
          // (no wall for > 1,2 m between brackets, or > 400 at an end: props there)
          const gaps = [[A0, pos[0]], ...pos.slice(1).map((w, k) => [pos[k], w]), [pos[pos.length - 1], E0]];
          for (const [u, w] of gaps) if (w - u > MM(1200) || ((u === A0 || w === E0) && w - u > MM(400))) for (const v of along(u, w, u, w).filter((v) => v > u + MM(100) && v < w - MM(100))) putProp(v, n, A0, E0);
          continue;
        }
      }
      const np0 = props.length, nm0 = mine.length, placed = along(a, e, a, e).map((v) => putProp(v, n, a, e)).filter((w) => w != null);
      if (e - a < MM(900) && placed.length < 2) {
        // (a short piece where two props 600 apart do not both fit (a corner's): one in its middle, the beam cut to 300 either side of it)
        props.splice(np0); mine.splice(nm0);
        const w = putProp((a + e) / 2, n, a, e);
        if (w != null) { const a2 = Math.max(a, w - MM(300)), e2 = Math.min(e, w + MM(300)); prim.push([...P(a2, n), ...P(e2, n), true]); }
        continue;
      }
      prim.push([...P(a, n), ...P(e, n), e - a < MM(1000)]);
    }
    // the secondaries across, every ≤ 500 along the face, from 30 off it to the edge + 100 (free) or 20 short of the next strip
    const m = Math.max(1, Math.ceil((a1 + 1 - a0) * c / MM(500)));
    for (let q = 0; q <= m; q++) {
      const a = a0 * c + MM(100) + ((a1 + 1 - a0) * c - MM(200)) * q / m, ia = Math.floor(a / c);
      let lo = Infinity, hi = -Infinity; for (let inn = n0; inn <= n1; inn++) if (own(ia, inn)) { lo = Math.min(lo, inn); hi = Math.max(hi, inn); }
      if (lo > hi) continue;
      const outI = sg > 0 ? hi + 1 : lo - 1, offM = (d) => outI < 0 || outI >= nN || ia + d < 0 || ia + d >= nA || !M0[cellAN(ia + d, outI)], outFree = offM(0) && (!T || [1, 2, 3, -1, -2, -3].every(offM)), inI = sg > 0 ? lo - 1 : hi + 1, inCore = inI >= 0 && inI < nN && core[cellAN(ia, inI)];
      const from = (sg > 0 ? lo * c : (hi + 1) * c) + sg * (inCore ? MM(30) : MM(20)), to = (sg > 0 ? (hi + 1) * c : lo * c) + sg * (outFree ? MM(300) : -MM(20));   // (300 past a free edge: the plywood under the edge board's braces)
      if (sg * (to - from) > MM(100)) sec.push([...P(a, from), ...P(a, to), Math.abs(to - from) < MM(1000)]);
    }
  }
  if (b.round) roundForm(b, floor, yPrim, B2, sec, prim, props);
  return { sec, prim, props, brackets };
}

// a convex polygon cut by a disk (centre cs, ct, radius Rp): the disk as a polygon of chords ≤ 30 mm (convex clip, Sutherland–Hodgman)
export function clipDisk(poly, cs, ct, Rp) {
  const n = Math.max(64, Math.ceil(2 * Math.PI * Rp / MM(30)));
  let out = poly;
  for (let k = 0; k < n && out.length; k++) {
    const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, A = [cs + Math.cos(a0) * Rp, ct + Math.sin(a0) * Rp], B = [cs + Math.cos(a1) * Rp, ct + Math.sin(a1) * Rp];
    // (keep the side of A→B the centre is on)
    const side = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]), sc = side([cs, ct]) > 0 ? 1 : -1, inn = (p) => side(p) * sc >= -1e-12;
    // (only the chords near the polygon matter — skip the far ones)
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2; if (!out.some(([u, v]) => Math.hypot(u - mx, v - my) < MM(400))) continue;
    const res = [];
    for (let i = 0; i < out.length; i++) {
      const P = out[i], Q = out[(i + 1) % out.length], ip = inn(P), iq = inn(Q);
      if (ip) res.push(P);
      if (ip !== iq) { const sp = side(P), sq = side(Q), u = sp / (sp - sq); res.push([P[0] + (Q[0] - P[0]) * u, P[1] + (Q[1] - P[1]) * u]); }
    }
    out = res;
  }
  return out;
}

// Under a rounded corner (the realist 385) — polar, as under a curved edge on site: past the walls in the corner's square (r ≥ rIn — the
// walls' farthest point there + 150) the straight strips' beams, secondaries and props are cut back (their beams get a prop ≤ 300 from
// the cut); there — rings of chords (≤ 30°, ≤ 1,1 m; under 1 m timber) on props at their ends (shared, ≥ 100 off the face): the outer one
// at R − 125, the others in every ≤ 1 m to rIn + 100; the secondaries radial, across the rings, ≤ 400 apart at the edge, from the walls
// (+ 130) or rIn to R + 200 (the plywood out to R + 300 — the realist's ≤ 150 of sheet past the last)
function roundForm(b, floor, yPrim, B2, sec, prim, props) {
  const { ni, nj, c } = b, CO = b.core ? unrle(b.core, ni * nj) : null;
  const clearProp = (s, t) => !B2 || !B2.some((q) => s > q[0] - MM(130) && s < q[2] + MM(130) && t > q[1] - MM(130) && t < q[3] + MM(130));
  const putProp = (s, t, alongT) => { const [x, z] = toWorld(b, s, t), f = floor(x, z); if (yPrim - f > MM(300) && !props.some((q) => Math.hypot(q[0] - x, q[1] - z) < MM(150))) props.push([x, z, f, yPrim, alongT ? 1 : 0]); };
  const coreAt = (s, t) => { const i = Math.floor(s / c), j = Math.floor(t / c); return !!CO && i >= 0 && j >= 0 && i < ni && j < nj && !!CO[j * ni + i]; };
  const add = [];   // (the rings and the fans — added after every corner has cut its strips: one corner's must not be cut by another's)
  for (const Z of b.round) {
    const [cs, ct, R, qs, qt] = Z, inQ = (s, t) => (s - cs) * qs > 1e-9 && (t - ct) * qt > 1e-9 && (s - cs) * qs <= R + MM(400) && (t - ct) * qt <= R + MM(400), rOf = (s, t) => Math.hypot(s - cs, t - ct);
    const at = (r, ph) => [cs + qs * Math.cos(ph) * r, ct + qt * Math.sin(ph) * r];
    // (how far out the walls reach on a ray from the centre; rIn — past them all)
    const wallR = (ph) => { let w = 0; for (let r = 0; r <= R; r += c / 4) if (coreAt(...at(r, ph))) w = r; return w; };
    let wMax = 0, wMin = Infinity; for (let k = 0; k <= 45; k++) { const w = wallR(k / 45 * Math.PI / 2); wMax = Math.max(wMax, w); if (w > 0) wMin = Math.min(wMin, w); }
    // (a thin overhang all round the arc — ≤ 400 past the walls (the realist 384-2's rule for a straight edge): one ring 100 in from the
    // edge, the secondaries from the walls + 30 over it to R + 200)
    const thin = wMin < Infinity && R - wMin <= MM(400);
    // (the walls out near the arc — a thin overhang: the ring R − 300 … R + 300 only, chords and secondaries off the masonry)
    const rIn = Math.min(R - MM(300), Math.max(MM(300), wMax > 0 ? wMax + MM(150) : R - MM(1300)));
    const cutR = (q, lim) => {
      // (a segment's part out in the quadrant past lim cut off: null — none of it left)
      let p0 = [q[0], q[1]], p1 = [q[2], q[3]];
      const out = (p) => inQ(...p) && rOf(...p) > lim;
      if (out(p0) && out(p1)) return null;
      for (const end of [0, 1]) {
        const E = end ? p1 : p0, O = end ? p0 : p1; if (!out(E)) continue;
        let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2, P = [O[0] + (E[0] - O[0]) * m, O[1] + (E[1] - O[1]) * m]; if (out(P)) hi = m; else lo = m; }
        const N = [O[0] + (E[0] - O[0]) * lo, O[1] + (E[1] - O[1]) * lo]; if (end) p1 = N; else p0 = N;
      }
      return [p0[0], p0[1], p1[0], p1[1]];
    };
    for (let k = prim.length - 1; k >= 0; k--) { const r2 = cutR(prim[k], rIn); if (!r2 || Math.hypot(r2[2] - r2[0], r2[3] - r2[1]) < MM(150)) prim.splice(k, 1); else prim[k] = [...r2, Math.hypot(r2[2] - r2[0], r2[3] - r2[1]) < MM(1000)]; }
    for (let k = sec.length - 1; k >= 0; k--) { const r2 = cutR(sec[k], rIn - MM(20)); if (!r2 || Math.hypot(r2[2] - r2[0], r2[3] - r2[1]) < MM(150)) sec.splice(k, 1); else sec[k] = [...r2, Math.hypot(r2[2] - r2[0], r2[3] - r2[1]) < MM(1000)]; }
    for (let k = props.length - 1; k >= 0; k--) { const [ps, pt] = toFrame(b, props[k][0], props[k][1]); if (inQ(ps, pt) && rOf(ps, pt) > rIn - MM(50)) props.splice(k, 1); }
    add.push(() => {
      // the rings of chords (a chord over the masonry — left out, its props too)
      const rings = [], n0 = thin ? 0 : Math.max(0, Math.ceil((R - MM(125) - (rIn + MM(100))) / MM(1000)));
      for (let k = 0; k <= n0; k++) rings.push(thin ? R - MM(100) : n0 ? R - MM(125) - (R - MM(125) - (rIn + MM(100))) * k / n0 : R - MM(125));
      const offWall = (p, q) => { for (let u = 0; u <= 1; u += 0.1) { const s2 = p[0] + (q[0] - p[0]) * u, t2 = p[1] + (q[1] - p[1]) * u; if (B2 && B2.some((w) => s2 > w[0] - MM(60) && s2 < w[2] + MM(60) && t2 > w[1] - MM(60) && t2 < w[3] + MM(60))) return false; if (coreAt(s2, t2)) return false; } return true; };
      for (const Rc of rings) {
        const n = Math.max(3, Math.ceil(Rc * Math.PI / 2 / MM(1100))), ok = [];
        // (each chord short of the joint by its half width × tan of half the turn + 2: the ends butt over the prop's head, no wedge of one
        // in the next — the realist 385-2)
        const tr = Math.PI / 2 / n, cut = MM(52) * Math.tan(tr / 2) + MM(2);
        for (let k = 0; k < n; k++) { const a0 = at(Rc, k / n * Math.PI / 2), e0 = at(Rc, (k + 1) / n * Math.PI / 2), L = Math.hypot(e0[0] - a0[0], e0[1] - a0[1]); if (!offWall(a0, e0)) continue; ok.push(k); const ux = (e0[0] - a0[0]) / L, uy = (e0[1] - a0[1]) / L, ca = k > 0 ? cut : 0, ce = k < n - 1 ? cut : 0; prim.push([a0[0] + ux * ca, a0[1] + uy * ca, e0[0] - ux * ce, e0[1] - uy * ce, L < MM(1000)]); }
        for (let k = 0; k <= n; k++) { if (!ok.includes(k) && !ok.includes(k - 1)) continue; const ph = k / n * Math.PI / 2, [ps, pt] = at(Rc, ph); if (clearProp(ps, pt)) putProp(ps, pt, Math.abs(Math.cos(ph)) > Math.abs(Math.sin(ph))); }
      }
      // the radial secondaries (off the masonry; on two rings at least — else a short one by the edge on the outer ring and the wall)
      const ns = Math.ceil((R + MM(200)) * Math.PI / 2 / MM(400));
      for (let k = 0; k < ns; k++) {
        const ph = (k + 0.5) / ns * Math.PI / 2, w = wallR(ph), rFan = MM(120) * ns / (Math.PI / 2), r0 = Math.max(rFan, thin ? (w > 0 ? w + MM(30) : rIn) : Math.max(rIn, w + MM(130))), r1 = R + MM(200);   // (rFan: the fan's beams ≥ 120 apart at their inner ends — not into each other)
        if (r1 - r0 < (thin ? MM(200) : MM(300))) continue;
        const a = at(r0, ph), e = at(r1, ph); sec.push([a[0], a[1], e[0], e[1], r1 - r0 < MM(1000)]);
      }
    });
  }
  const n0 = prim.length, m0 = sec.length;
  for (const f of add) f();
  // (a straight primary left by a corner — cut back off any chord of a ring it runs into: 20 clear, the beams' plan boxes; under 150 left — off)
  const box = (q, w) => { const L = Math.hypot(q[2] - q[0], q[3] - q[1]), ux = (q[2] - q[0]) / L, uy = (q[3] - q[1]) / L; return { c: [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2], u: [ux, uy], h: [L / 2, w / 2] }; };
  const hit = (A, B) => { for (const ax of [A.u, [-A.u[1], A.u[0]], B.u, [-B.u[1], B.u[0]]]) { const pr = (X) => Math.abs(X.u[0] * ax[0] + X.u[1] * ax[1]) * X.h[0] + Math.abs(-X.u[1] * ax[0] + X.u[0] * ax[1]) * X.h[1]; if (Math.abs((B.c[0] - A.c[0]) * ax[0] + (B.c[1] - A.c[1]) * ax[1]) >= pr(A) + pr(B) + MM(20)) return false; } return true; };
  const wOf = (q) => MM(q[4] ? 100 : 80);
  // (the same for the strips' secondaries against the fans' radial ones — one level)
  for (const [L, k0] of [[prim, n0], [sec, m0]]) {
    const rings = L.slice(k0).map((q) => box(q, wOf(q)));
    for (let k = k0 - 1; k >= 0; k--) {
      let q = L[k];
      for (const C of rings) {
        if (!hit(box(q, wOf(q)), C)) continue;
        const d0 = Math.hypot(q[0] - C.c[0], q[1] - C.c[1]), d1 = Math.hypot(q[2] - C.c[0], q[3] - C.c[1]), near = d0 < d1 ? 0 : 1;
        let lo = 0, hi = 1; const at = (u) => (near ? [q[0], q[1], q[0] + (q[2] - q[0]) * u, q[1] + (q[3] - q[1]) * u] : [q[2] + (q[0] - q[2]) * u, q[3] + (q[1] - q[3]) * u, q[2], q[3]]);
        for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2, r2 = at(m); if (Math.hypot(r2[2] - r2[0], r2[3] - r2[1]) > MM(1) && !hit(box([...r2, q[4]], wOf(q)), C)) lo = m; else hi = m; }
        const r2 = at(lo); q = [...r2, Math.hypot(r2[2] - r2[0], r2[3] - r2[1]) < MM(1000)];
      }
      if (Math.hypot(q[2] - q[0], q[3] - q[1]) < MM(150)) L.splice(k, 1); else L[k] = q;
    }
  }
  // a cut straight primary: a prop within 300 of each end
  for (const q of prim) {
    const L = Math.hypot(q[2] - q[0], q[3] - q[1]); if (L < MM(50)) continue;
    const ux = (q[2] - q[0]) / L, uy = (q[3] - q[1]) / L;
    for (const end of [0, 1]) {
      const has = props.some((p) => { const [ps, pt] = toFrame(b, p[0], p[1]), a = (ps - q[0]) * ux + (pt - q[1]) * uy, dd = Math.abs(-(ps - q[0]) * uy + (pt - q[1]) * ux); return dd < MM(40) && Math.abs(a - (end ? L : 0)) <= MM(300); });
      if (has || !roundAt(b, end ? q[2] : q[0], end ? q[3] : q[1], MM(400))) continue;
      const a = end ? L - Math.min(MM(150), L / 2) : Math.min(MM(150), L / 2), ps = q[0] + ux * a, pt = q[1] + uy * a, Zp = roundAt(b, ps, pt, MM(400));
      if (Zp && Math.hypot(ps - Zp[0], pt - Zp[1]) > Zp[2] - MM(130)) continue;   // (not under the arc's edge)
      if (clearProp(ps, pt)) putProp(ps, pt, Math.abs(uy) > Math.abs(ux));
    }
  }
}

// The formwork under it, in the frame: the deck as rectangles of plywood, the secondary and
// primary beams (runs over the deck), the props on the primaries (on the floor below).
// floor(x, z): the height of what a prop stands on
// below: the props of a slab still propped under this one ([x, z, …] each) — the props of this one go over them, line over line, as
// on site (the load of the upper floor's concrete straight down the props under it, never onto the lower slab's middle between them)
export function slabForm(b, floor, below = null, boxes = null) {
  const DF = deckOf(b), { ni, nj, c } = b, onD = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && DF[j * ni + i];
  // (a slab round the plan's steps: the beams inside the walls' outline as ever, the overhang's strips by followForm)
  const CORE = b.follow && b.core ? unrle(b.core, ni * nj) : null, D = CORE ? DF.map((v, k) => (v && CORE[k] ? 1 : 0)) : DF, on = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && D[j * ni + i];
  const deck = [];
  // (a rounded corner's cells the plywood's curved edge (R + 300) crosses — cut to it, each its polygon (the realist 385: a smooth cut, not
  // a staircase of cells); the rest of the deck as rectangles)
  // (a rounded corner: the cells the arc crosses cut to it; past it a ring of plywood R … R + 300 — quads on the same circle's vertices
  // (no gap, no overlap), out of the slab's cells (its square ends at the arc))
  const arcCells = new Map(), ring = [];
  for (const Z of b.round || []) {
    const [cs, ct, Rr, qs, qt] = Z;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      if (!onD(i, j) || roundAt(b, (i + 0.5) * c, (j + 0.5) * c) !== Z) continue;
      const s0 = i * c, s1 = s0 + c, t0 = j * c, t1 = t0 + c, far = Math.max(...[[s0, t0], [s1, t0], [s1, t1], [s0, t1]].map(([u, v]) => Math.hypot(u - cs, v - ct)));
      if (far > Rr) arcCells.set(j * ni + i, clipDisk([[s0, t0], [s1, t0], [s1, t1], [s0, t1]], cs, ct, Rr));
    }
    const n = Math.max(64, Math.ceil(2 * Math.PI * Rr / MM(30))), th0 = Math.atan2(qt, qs) - Math.PI / 4, th1 = th0 + Math.PI / 2, Ro = Rr + MM(300);
    const angs = [th0]; for (let k = Math.ceil(th0 / (2 * Math.PI / n) + 1e-9); k * 2 * Math.PI / n < th1 - 1e-9; k++) angs.push(k * 2 * Math.PI / n); angs.push(th1);
    const pt = (r, a) => [cs + Math.cos(a) * r, ct + Math.sin(a) * r];
    for (let k = 0; k + 1 < angs.length; k++) { const q = [pt(Rr, angs[k]), pt(Ro, angs[k]), pt(Ro, angs[k + 1]), pt(Rr, angs[k + 1])]; const ar = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); ring.push(ar < 0 ? q.reverse() : q); }
  }
  const onR = (i, j) => onD(i, j) && !arcCells.has(j * ni + i);
  // rows of deck cells merged into rectangles (the same run in the next rows joins it)
  const open = new Map();
  for (let j = 0; j <= nj; j++) {
    const runs = new Set();
    if (j < nj) for (let i = 0; i < ni;) { if (!onR(i, j)) { i++; continue; } const s = i; while (onR(i, j)) i++; runs.add(`${s}:${i}`); }
    for (const [k, r] of [...open]) if (!runs.has(k)) { deck.push([r[0] * c, r[1] * c, r[2] * c, j * c]); open.delete(k); }
    for (const k of runs) if (!open.has(k)) { const [s, e] = k.split(':').map(Number); open.set(k, [s, j, e]); }
  }
  const yDeck = b.top - MM(SLAB.deck), ySec = yDeck - MM(SLAB.beamH), yPrim = ySec - MM(SLAB.beamH);
  // runs of deck cells along a line: [from, to] in the frame
  const runsAlong = (fixed, alongS) => {
    const out = [], n = alongS ? ni : nj, k = Math.floor(fixed / c);
    for (let a = 0; a < n;) {
      if (!(alongS ? on(a, k) : on(k, a))) { a++; continue; }
      const s = a; while (alongS ? on(a, k) : on(k, a)) a++;
      out.push([s * c, a * c]);
    }
    return out;
  };
  const sec = [], prim = [], props = [], brackets = [];
  // (the masonry under the slab: its cells — in the slab, not the deck (the realist 380: the beams, the props off its faces))
  const M0 = unrle(b.mask, ni * nj), wall = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && M0[j * ni + i] && !DF[j * ni + i];
  // secondary beams along s, every 500 mm across — and one ≤ 150 mm off a face of the masonry the deck runs along (its edge not hanging)
  // (one by a face, 100 off it — over the primaries that stop 70 short of it; a regular one nearer the face than that (50 off) ran in front
  // of those primaries' ends, on one only: moved out to the 100)
  const secT = [];
  const inBand = (t) => { const j = Math.floor(t / c); for (let i = 0; i + 4 < ni; i++) if (wall(i, j) && wall(i + 1, j) && wall(i + 2, j) && wall(i + 3, j) && wall(i + 4, j)) return true; return false; };
  for (let t = MM(150); t < nj * c; t += MM(SLAB.sec)) secT.push(t);
  for (let j = 0; j < nj; j++) for (const dj of [1, -1]) {
    let any = false; for (let i = 0; i < ni && !any; i++) any = on(i, j) && wall(i, j + dj);
    if (!any) continue;
    const t = dj > 0 ? (j + 1) * c - MM(100) : j * c + MM(100), face = dj > 0 ? (j + 1) * c : j * c, k = secT.findIndex((q) => Math.abs(q - t) <= MM(150));
    if (k < 0) secT.push(t); else if (inBand(secT[k]) || (Math.abs(secT[k] - face) < MM(250) && (secT[k] - face) * (t - face) > 0)) secT[k] = t;   // (onto the face's line: 100 off it — one ≤ 250 off it moved there)
  }
  // (a regular one whose line is in a wall's band (a wall along s): past that wall's end it was a stub on one primary, in the masonry — the
  // realist 2026-12-12; the plywood there is on the two by the wall's faces)
  for (let k = secT.length - 1; k >= 0; k--) if (inBand(secT[k])) secT.splice(k, 1);
  // (by the masonry's own faces, not the 100 mm cells: 100 off a face — on the cells' one a secondary was 7 mm into the back wall)
  if (boxes) for (const q of boxes) {
    const [cs, ct] = toFrame(b, q.x, q.z), ca = Math.abs(q.ux * b.u[0] + q.uz * b.u[1]), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    const f0 = ct - q.hl * sa - q.hw * ca, f1 = ct + q.hl * sa + q.hw * ca, w = 2 * (q.hl * ca + q.hw * sa);
    if (w < MM(500)) continue;
    for (let k = 0; k < secT.length; k++) { if (secT[k] < f0 && f0 - secT[k] < MM(160)) secT[k] = f0 - MM(100); else if (secT[k] > f1 && secT[k] - f1 < MM(160)) secT[k] = f1 + MM(100); }
  }
  for (const t of secT) for (const [a, e] of runsAlong(t, true)) sec.push([a, t, e, t]);
  // primary beams along t, every 1,5 m (the first 300 mm in), the props under them
  let s0 = Infinity, s1 = -Infinity;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (on(i, j)) { s0 = Math.min(s0, i * c); s1 = Math.max(s1, (i + 1) * c); }
  // (the props under, in this slab's frame: their lines along t — s rounded to 50 mm — and the t of each on its line)
  const under = new Map();
  if (below?.length) for (const q of below) { const [ps, pt] = toFrame(b, q[0], q[1]); if (ps < s0 + MM(150) || ps > s1 - MM(150)) continue; const key = Math.round(ps / MM(50)); const L = under.get(key) || under.set(key, { s: ps, ts: [] }).get(key); L.ts.push(pt); }
  const lines = under.size >= 2 ? [...under.values()].sort((p, q) => p.s - q.s) : null;
  if (s1 > s0) {
    // (a free edge — no masonry under the slab past its last column of deck cells (the owner's screenshot 2026-12-12, the realist): the line
    // there 150 in from the edge, not 300 — it clears a wall's end stopping at the edge (≥ 130 from its face); the grid between it and the
    // line by the wall, ≤ 1,5 m apart — no grid line within 600 of the edge's, no short pieces, no extra rows of props)
    const colFree = (i, sg) => { let n0 = 0, f = 0; for (let j = 0; j < nj; j++) if (on(i, j)) { n0++; if (!wall(i + sg, j)) f++; } return n0 > 0 && f / n0 > 0.5; };
    const flush = !cantsOf(b).some((q) => q[2] > 0), fA = flush && colFree(Math.round(s0 / c), -1), fE = flush && colFree(Math.round(s1 / c) - 1, 1), sA = s0 + MM(fA ? 150 : 300), sE = s1 - MM(fE ? 150 : 300);
    // (≤ 1,5 m apart on a slab with no overhang; with one, as before — its strips' lines on brackets by the masonry (the realist 380))
    const n = Math.max(1, flush ? Math.ceil((sE - sA) / MM(SLAB.prim) - 1e-6) : Math.round((sE - sA) / MM(SLAB.prim)));
    const ss = lines || Array.from({ length: n + 1 }, (_, k) => ({ s: sA + (sE - sA) * k / n, ts: null }));
    // (a line off the masonry: its prop's axis ≥ 130 mm from a face of it — the beam 20–50 off, the plate and the sole clear — moved the
    // least way that clears; along its whole length over the deck)
    // (boxes: the masonry's own boxes (world, freeBrick.boxOf) — its faces are not on the 100 mm cells; without them, the cells)
    const B2 = boxes ? boxes.map((q) => { const [cs, ct] = toFrame(b, q.x, q.z), ca = Math.abs(q.ux * b.u[0] + q.uz * b.u[1]), sa = Math.sqrt(Math.max(0, 1 - ca * ca)); return [cs - q.hl * ca - q.hw * sa, ct - q.hl * sa - q.hw * ca, cs + q.hl * ca + q.hw * sa, ct + q.hl * sa + q.hw * ca]; }) : null;
    const clearOf = (s) => {
      if (!(s > s0 + MM(40) && s < s1 - MM(40))) return false;
      if (B2) { for (const [a, e] of runsAlong(s, false)) for (const q of B2) if (s > q[0] - MM(130) && s < q[2] + MM(130) && e > q[1] && a < q[3]) return false; return true; }
      const i0 = Math.floor((s - MM(130)) / c), i1 = Math.floor((s + MM(130) - 1e-9) / c); for (let i = i0; i <= i1; i++) for (let j = 0; j < nj; j++) if (wall(i, j) && on(Math.floor(s / c), j)) return false; return true;
    };
    // (moved toward the middle of the slab first — not out into a cantilever's narrow strip, which gets lines of its own below)
    const mid = (s0 + s1) / 2, inner = (q) => q > s0 + MM(400) && q < s1 - MM(400), fit = (s) => { if (lines || clearOf(s)) return s; const sg0 = s < mid ? 1 : -1; for (const sg of [sg0, -sg0]) for (let d = MM(50); d <= s1 - s0; d += MM(50)) if (inner(s + sg * d) && clearOf(s + sg * d)) return s + sg * d; return s; };
    // (how far a line at s is from the masonry beside its runs — the boxes; null: none within 0,5 m)
    const faceOff = (s) => { let best = null; if (B2) for (const [a, e] of runsAlong(s, false)) for (const q of B2) { if (!(e > q[1] && a < q[3])) continue; for (const f of [q[0], q[2]]) if (Math.abs(f - s) < MM(500) && (best == null || Math.abs(f - s) < Math.abs(best - s))) best = f; } return best; };
    const lineAt = new Map();
    // (span: [t0, t1] — a line for a few short pieces of secondary only (the owner's screenshot 2026-12-12: a 300 mm piece by a wall's end gave
    // two primaries down the whole 7 m free edge, two more rows of props by the one there): it runs over those pieces ± 600, not the slab)
    const addLine = (s, under1, stagger, bracket = false, span = null) => {
      for (let [a, e] of runsAlong(s, false)) {
        // (a run that ends at the masonry (not at the slab's edge): the beam stops 70 mm short of its face)
        const k = Math.floor(s / c);
        if (wall(k, Math.floor(a / c) - 1) || (B2 && B2.some((q) => s > q[0] && s < q[2] && Math.abs(q[3] - a) < MM(60)))) a += MM(70);
        if (wall(k, Math.ceil(e / c)) || (B2 && B2.some((q) => s > q[0] && s < q[2] && Math.abs(q[1] - e) < MM(60)))) e -= MM(70);
        if (span) { a = Math.max(a, span[0]); e = Math.min(e, span[1]); }
        if (e - a < MM(200)) continue;
        prim.push([s, a, s, e]);
        let free = [[a, e]];
        if (bracket && B2) {
          // (on brackets anchored in the masonry, every ≤ 1,2 m, two at least, where a face is beside it (within 150 mm) — the rest of it on
          // props: the realist 380): [x, z (on the face), y (the shelf's top = the beam's bottom), dx, dz (from the face to the beam's axis)]
          const by = B2.map((q) => [q, Math.abs(q[0] - s) < Math.abs(q[2] - s) ? q[0] : q[2]]).filter(([q, f]) => Math.abs(f - s) < MM(150) && q[3] > a && q[1] < e).sort((p, q) => p[0][1] - q[0][1]);
          for (const [q, f] of by) {
            const t0 = Math.max(a, q[1]), t1 = Math.min(e, q[3]); if (t1 - t0 < MM(100)) continue;
            const m = Math.max(2, Math.ceil((t1 - t0) / MM(1200)) + 1), in0 = Math.min(MM(100), (t1 - t0) / 4);
            for (let k = 0; k < m; k++) { const t = t0 + in0 + (t1 - t0 - 2 * in0) * k / (m - 1), [x0, z0] = toWorld(b, f, t), [x1, z1] = toWorld(b, s, t); brackets.push([x0, z0, yPrim, x1 - x0, z1 - z0, q[2] - q[0]]); }   // (its bolt through the wall: the box's depth across that face)
            free = free.flatMap(([u, v]) => [[u, Math.min(v, t0)], [Math.max(u, t1), v]]).filter(([u, v]) => v - u > MM(250));
          }
        }
        for (const [a2, e2] of free) {
        const ts = under1 ? under1.filter((t) => t > a2 + MM(100) && t < e2 - MM(100)).sort((p, q) => p - q) : [];
        const m = Math.max(1, Math.ceil((e2 - a2 - MM(400)) / MM(SLAB.prop) - 1e-6));   // (≤ 1,2 m: rounded up — to the nearest it was 1,38 m on 3,16 m runs)
        const list = ts.length ? ts : Array.from({ length: m + 1 }, (_, q) => a2 + MM(200) + (e2 - a2 - MM(400)) * (q + (stagger && m > 1 ? 0.5 : 0)) / m).filter((t) => t <= e2 - MM(150) && t >= a2 + MM(100));
        for (const t of list) {
          const [x, z] = toWorld(b, s, t), f = floor(x, z);
          if (yPrim - f > MM(300)) props.push([x, z, f, yPrim]);
        }
        }
      }
      lineAt.set(s, true);
    };
    for (const { s, ts: under1 } of ss) addLine(fit(s), under1, false);
    // every piece of a secondary beam on two primaries at least (the realist 380: a 300 mm piece in an overhang's strip on the one line at the
    // wall's face, its other end with the edge board in the air): a line of its own 125 mm in from the free end — staggered props if close by
    if (!lines) for (let pass = 0; pass < 2; pass++) {
      // (the primaries under a piece: their line within it (40 mm in from its ends), their run over its t)
      const under2 = (a, t, e) => prim.filter(([ps, p0, , p1]) => ps >= a + MM(40) && ps <= e - MM(40) && t >= Math.min(p0, p1) - 1e-9 && t <= Math.max(p0, p1) + 1e-9).map((q) => q[0]);
      const add = [];
      for (const [a, t, e] of sec) {
        const on2 = [...new Set(under2(a, t, e))];
        if (on2.length >= 2) continue;
        // (a short piece: its two lines a quarter in from its ends; a longer one: 125 mm in from the end with none)
        const L = e - a, inn = Math.max(MM(45), Math.min(MM(125), L / 4));
        // (a strip off the masonry (an overhang): a line 125 mm in from its free edge on props, one 70 mm off the masonry's face on brackets)
        // (which end of it is at the masonry: a face of a box over its t within 60 mm of that end)
        const atM = (end) => !!(B2 && B2.some((q) => t > q[1] - MM(5) && t < q[3] + MM(5) && (Math.abs(q[0] - end) < MM(60) || Math.abs(q[2] - end) < MM(60))));
        const mA = atM(a), mE = atM(e), want = [];
        if (mA && !mE) want.push([a + MM(70), true], [e - MM(125), false]);
        else if (mE && !mA) want.push([e - MM(70), true], [a + MM(125), false]);
        else for (const q of (on2.length ? [on2[0] - a > e - on2[0] ? a + inn : e - inn] : [a + inn, e - inn])) want.push([q, !clearOf(q)]);
        for (const [q, br] of want) if (q > a + MM(40) && q < e - MM(40) && !on2.some((v) => Math.abs(v - q) < MM(85)) && !add.some((v) => Math.abs(v[0] - q) < MM(30))) add.push([q, br, t, t]);
        for (const v of add) if (want.some(([q]) => Math.abs(v[0] - q) < MM(30))) { v[2] = Math.min(v[2], t); v[3] = Math.max(v[3], t); }
      }
      if (!add.length) break;
      for (const [q, br, ta, tb] of add) addLine(q, null, [...lineAt.keys()].some((v) => Math.abs(v - q) < MM(200)), br, [ta - MM(600), tb + MM(600)]);
    }
  }
  // (the props of the beams inside: soles along their primaries — along t)
  for (const p of props) p[4] = 1;
  if (CORE) {
    const B2f = boxes ? boxes.map((q) => { const [cs, ct] = toFrame(b, q.x, q.z), ca = Math.abs(q.ux * b.u[0] + q.uz * b.u[1]), sa = Math.sqrt(Math.max(0, 1 - ca * ca)); return [cs - q.hl * ca - q.hw * sa, ct - q.hl * sa - q.hw * ca, cs + q.hl * ca + q.hw * sa, ct + q.hl * sa + q.hw * ca]; }) : null;
    const F = followForm(b, floor, M0, CORE, B2f, yPrim);
    sec.push(...F.sec); prim.push(...F.prim); props.push(...F.props); brackets.push(...F.brackets);
  }
  // (one of a kind: two props < 300 mm apart — one; two brackets < 100 — one (the realist 384))
  // (under 1 m — timber, not an H20 cut to a stub: the realist 384)
  if (CORE) for (const q of [...sec, ...prim]) if (Math.hypot(q[2] - q[0], q[3] - q[1]) < MM(1000)) q[4] = true;
  const near = (L, r) => L.filter((p, k) => !L.some((q, k2) => k2 < k && Math.hypot(p[0] - q[0], p[1] - q[1]) < r));
  const props1 = near(props, MM(150)), brackets1 = near(brackets, MM(100));
  // the plywood 300 mm past a free edge of the slab (the realist 384-2: the edge board's braces and their cleat on it) (no wall under it): the edge board stands on it (the realist 384)
  const freeOut = (i, j) => !(i >= 0 && j >= 0 && i < ni && j < nj && M0[j * ni + i]);
  const lip = MM(300), deck2 = deck.slice(), lips = [];
  const B2f = CORE && boxes ? boxes.map((q) => { const [cs, ct] = toFrame(b, q.x, q.z), ca = Math.abs(q.ux * b.u[0] + q.uz * b.u[1]), sa = Math.sqrt(Math.max(0, 1 - ca * ca)); return [cs - q.hl * ca - q.hw * sa, ct - q.hl * sa - q.hw * ca, cs + q.hl * ca + q.hw * sa, ct + q.hl * sa + q.hw * ca]; }) : null;
  if (CORE) {
    // (per run of free edge cells: a strip 300 wide outward; at a concave corner of the outline the run along s stops 300 short — the strip
    // along t (and its secondaries) has that corner's plywood; no square past a convex corner)
    const inM = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && !!M0[j * ni + i];
    // (a rounded corner's square: its plywood is the deck cells out to the arc + 300 already (findSlab) — no strips over them)
    const inRound = (i, j) => !!roundAt(b, (i + 0.5) * c, (j + 0.5) * c);
    for (const [di, dj] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const alongS = di === 0, nA = alongS ? ni : nj, nN = alongS ? nj : ni;
      for (let q = 0; q < nN; q++) {
        const cellIn = (a) => (alongS ? [a, q] : [q, a]), free = (a) => { const [i, j] = cellIn(a); return onD(i, j) && inM(i, j) && !inM(i + di, j + dj) && !inRound(i, j); };
        for (let a = 0; a < nA;) {
          if (!free(a)) { a++; continue; }
          const a0 = a; while (a < nA && free(a)) a++;
          let u0 = a0 * c, u1 = a * c;
          const conc = (aa) => { const [i, j] = cellIn(aa); return inM(i + di, j + dj); };
          if (alongS && conc(a0 - 1)) u0 += lip; if (alongS && conc(a)) u1 -= lip;
          if (u1 - u0 < MM(50)) continue;
          const e0 = (dj > 0 || di > 0) ? (q + 1) * c : q * c, e1 = e0 + (dj || di) * lip;
          // (its ends at a wall's end by the edge: on that face ± 5, not on the 100 mm cells — the realist 2026-12-12: it ran 12 past it)
          if (B2f) {
            const byEdge = (bx) => (alongS ? bx[1] - MM(5) <= Math.max(e0, e1) && bx[3] + MM(5) >= Math.min(e0, e1) - MM(400) : bx[0] - MM(5) <= Math.max(e0, e1) && bx[2] + MM(5) >= Math.min(e0, e1) - MM(400));
            for (const bx of B2f) { if (!byEdge(bx)) continue; const lo = alongS ? bx[0] : bx[1], hi = alongS ? bx[2] : bx[3];
              if (Math.abs(hi - u0) < MM(100)) u0 = hi; if (Math.abs(lo - u1) < MM(100)) u1 = lo; }
          }
          deck2.push(alongS ? [u0, Math.min(e0, e1), u1, Math.max(e0, e1)] : [Math.min(e0, e1), u0, Math.max(e0, e1), u1]);
          lips.push({ alongS, sg: dj || di, e0, u0, u1 });
        }
      }
    }
  }
  // (a slab with no overhang only: an overhang's strips have their own beams (followForm))
  if (CORE && lips.length && !cantsOf(b).some((q) => q[2] > 0)) {
    // (the corner of two free edges: the square 300 × 300 past it — the two boards meet on plywood, not in the air (the realist 2026-12-12))
    for (const L of lips.filter((q) => q.alongS)) for (const M of lips.filter((q) => !q.alongS)) {
      const sEdge = M.e0, tEdge = L.e0, atS = Math.abs((M.sg > 0 ? L.u1 : L.u0) - sEdge) < MM(5), atT = Math.abs((L.sg > 0 ? M.u1 : M.u0) - tEdge) < MM(5);
      if (atS && atT) deck2.push([Math.min(sEdge, sEdge + M.sg * lip), Math.min(tEdge, tEdge + L.sg * lip), Math.max(sEdge, sEdge + M.sg * lip), Math.max(tEdge, tEdge + L.sg * lip)]);
    }
    // (the plywood past the edge on beams, not a bare shelf: the primaries and secondaries that end at a free edge run on under it to 20
    // short of its outer edge, and a secondary of its own along each strip across them, 200 out)
    const lipRect = (u, v) => deck2.slice(deck.length).find((r) => u > r[0] + 1e-7 && u < r[2] - 1e-7 && v > r[1] + 1e-7 && v < r[3] - 1e-7);
    const hop = MM(150);
    for (const q of prim) { if (q[1] === q[3] || q[0] !== q[2]) continue; const lo = Math.min(q[1], q[3]), hi = Math.max(q[1], q[3]);
      const rH = lipRect(q[0], hi + hop), rL = lipRect(q[0], lo - hop); if (rH) { if (q[3] >= q[1]) q[3] = rH[3] - MM(20); else q[1] = rH[3] - MM(20); } if (rL) { if (q[1] <= q[3]) q[1] = rL[1] + MM(20); else q[3] = rL[1] + MM(20); } }
    for (const q of sec) { if (q[1] !== q[3]) continue; const lo = Math.min(q[0], q[2]), hi = Math.max(q[0], q[2]);
      const rH = lipRect(hi + hop, q[1]), rL = lipRect(lo - hop, q[1]); if (rH) { if (q[2] >= q[0]) q[2] = rH[2] - MM(20); else q[0] = rH[2] - MM(20); } if (rL) { if (q[0] <= q[2]) q[0] = rL[0] + MM(20); else q[2] = rL[0] + MM(20); } }
    for (const L of lips.filter((q) => q.alongS)) {
      const t = L.e0 + L.sg * MM(200); let a0 = L.u0 + MM(20), a1 = L.u1 - MM(20);
      // (on through the corner square, if there is one)
      if (lipRect(L.u1 + hop, t)) a1 = lipRect(L.u1 + hop, t)[2] - MM(20); if (lipRect(L.u0 - hop, t)) a0 = lipRect(L.u0 - hop, t)[0] + MM(20);
      // (on two primaries at least — those run on under the lip; ≤ 300 past the outer ones)
      const under = prim.filter((q) => q[0] === q[2] && q[0] > a0 - MM(40) && q[0] < a1 + MM(40) && t >= Math.min(q[1], q[3]) - 1e-9 && t <= Math.max(q[1], q[3]) + 1e-9).map((q) => q[0]);
      if (under.length < 2) continue;
      a0 = Math.max(a0, Math.min(...under) - MM(300)); a1 = Math.min(a1, Math.max(...under) + MM(300));
      if (a1 - a0 > MM(200)) sec.push([a0, t, a1, t]);
    }
  }
  // (the deck as convex polygons, a rounded corner's cut cells among them — the view lays the sheets over them on one grid)
  const deckPolys = CORE ? [...deck2.map(([s0, t0, s1, t1]) => [[s0, t0], [s1, t0], [s1, t1], [s0, t1]]), ...[...arcCells.values()].filter((q) => q.length >= 3), ...ring] : null;
  // (the beams not snapped to the outline's faces — that moved a beam off its props (the realist 384); the deck is)
  const sn = (r) => [...snapS(b, r[0], r[1]), ...snapS(b, r[2], r[3])];
  return { deck: CORE ? deck2 : deck2.map(sn), ...(deckPolys ? { deckPolys } : {}), sec: CORE ? sec : sec.map(sn), prim: CORE ? prim : prim.map(sn), props: props1, brackets: brackets1, yDeck, ySec, yPrim };
}

// The cage: two mats Ø12 every 200 mm both ways (bottom: 25 mm cover on plastic chairs,
// top: 25 mm under the top on frogs), wire at every other crossing; over a cantilever extra
// top bars Ø14 between the top mat's bars, back into the slab 1,5 × the cantilever
// the cells of a slab over what carries it (the masonry or a cast column with its top at the slab's soffit, ± 60): the rest of its edge
// is free — the deck of a slab set on a ring beam takes the ring's bridging over an opening as carried, the cage must not (the realist 380)
export function carried(b, objects) {
  const { ni, nj, c } = b, out = new Uint8Array(ni * nj), tol = MM(60);
  for (const u of objects.all('unit')) {
    if (!(u.p && u.s && u.q) || u.kind === 'prop') continue;
    const B = boxOf(u);
    if (Math.abs(B.top - b.top) > tol) continue;
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => toFrame(b, B.x + B.ux * B.hl * p - B.uz * B.hw * q, B.z + B.uz * B.hl * p + B.ux * B.hw * q));
    const i0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[0])) / c)), i1 = Math.min(ni - 1, Math.floor(Math.max(...pts.map((q) => q[0])) / c));
    const j0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[1])) / c)), j1 = Math.min(nj - 1, Math.floor(Math.max(...pts.map((q) => q[1])) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const [x, z] = toWorld(b, (i + 0.5) * c, (j + 0.5) * c), dx = x - B.x, dz = z - B.z;
      if (Math.abs(dx * B.ux + dz * B.uz) <= B.hl && Math.abs(-dx * B.uz + dz * B.ux) <= B.hw) out[j * ni + i] = 1;   // (the cell's middle on it)
    }
  }
  // (a column or a shaft under it carries a slab on piles at a point — its edges are free all the same: the realist)
  return out;
}
export function slabCage(b, objects = null) {
  const P = plan(b), { ni, nj, c } = b, bars = [], ties = [], chairs = [], frogs = [], ubars = [];
  const d = MM(SLAB.bar), cov = MM(SLAB.cover), st = MM(SLAB.step), y0 = b.top, H = b.H;
  const inside = (s, t) => { const i = Math.floor(s / c), j = Math.floor(t / c); return i >= 0 && j >= 0 && i < ni && j < nj && P.mask[j * ni + i]; };
  // (380, the realist: a free edge — no wall under it: the open side of a «П», a cantilever, a notch, an opening's; a slab on piles — all its
  // edges): the mesh's bars end 45 from it (the U-bar's upright in the cover — cover + d + a gap), a U-bar beside each, two bars along it
  // in the U's inner corners; over a wall — as it was)
  const D = deckOf(b), CR = objects ? carried(b, objects) : null, free = (s, t) => { const i = Math.floor(s / c), j = Math.floor(t / c); return i >= 0 && j >= 0 && i < ni && j < nj && P.mask[j * ni + i] && (CR ? !CR[j * ni + i] : b.piles > 0 || D[j * ni + i] === 1); };
  const endF = cov + d + MM(8);
  const W = (s, t, y) => { const [x, z] = toWorld(b, s, t); return [+x.toFixed(5), +y.toFixed(5), +z.toFixed(5)]; };
  // the runs of the plan along a line, less the cover at the ends
  const runs = (fixed, alongS) => {
    const out = [], L = alongS ? ni * c : nj * c, q = MM(10);
    let a = null;
    const N = Math.ceil(L / q);
    for (let k = 0; k <= N; k++) {
      const x = (k + 0.5) * q, inn = k < N && (alongS ? inside(x, fixed) : inside(fixed, x));
      if (inn && a == null) a = x - q / 2;
      if (!inn && a != null) {
        // (to the true faces; at a rounded corner — where this line meets the arc, not the cell edge pulled along a radius)
        // (off: the cover, along the radius — a bar's end that far inside the arc, wherever the line meets it)
        const arcAx = (v, off = 0) => { for (const [cs, ct, R, qs, qt] of b.round || []) { const [ca, qa, cf, qf] = alongS ? [cs, qs, ct, qt] : [ct, qt, cs, qs]; if ((fixed - cf) * qf > 0 && (v - ca) * qa > 0 && (fixed - cf) * qf <= R + b.c && (v - ca) * qa <= R + b.c) { const h = fixed - cf, R2 = R - off; return Math.abs(h) < R2 ? ca + qa * Math.sqrt(R2 * R2 - h * h) : ca; } } return null; };
        const ax = (v) => arcAx(v) ?? (alongS ? snapS(b, v, fixed)[0] : snapS(b, fixed, v)[1]), a2 = ax(a), e2 = ax(x - q / 2);
        const at = (v) => (alongS ? free(v, fixed) : free(fixed, v)), f0 = at(Math.max(a2, a - q / 2) + c / 2), f1 = at(Math.min(e2, x - q / 2) - c / 2);   // (half a cell in: the true face may lie past the cells' edge)
        const oA = f0 ? endF : cov, oE = f1 ? endF : cov, aI = arcAx(a, oA) ?? a2 + oA, eI = arcAx(x - q / 2, oE) ?? e2 - oE;
        if (e2 - a2 > 2 * cov + MM(100) && eI - aI > MM(100)) out.push([aI, eI, a2, e2, f0, f1]);
        a = null;
      }
    }
    return out;
  };
  const yb1 = y0 + cov + d / 2, yb2 = yb1 + d, yt2 = y0 + H - cov - d / 2, yt1 = yt2 - d;
  const [S0, T0, S1, T1] = b.clip || [0, 0, ni * c, nj * c];
  const mg = cov + 2 * d + MM(11);   // (the outer bars ≥ 60 off a face: beside the bar in the U's corner — the realist)
  const lines = (lo, hi) => { const n = Math.floor((hi - lo - 2 * mg) / st); const off = lo + (hi - lo - n * st) / 2; return Array.from({ length: n + 1 }, (_, k) => off + k * st); };
  const tL = lines(T0, T1), sL = lines(S0, S1);
  for (const [y, yx] of [[yb1, yb2], [yt1, yt2]]) {
    for (const t of tL) for (const [a, e] of runs(t, true)) bars.push([...W(a, t, y), ...W(e, t, y), +d.toFixed(6)]);
    for (const s of sL) for (const [a, e] of runs(s, false)) bars.push([...W(s, a, yx), ...W(s, e, yx), +d.toFixed(6)]);
  }
  // wire: every other crossing of each mat
  for (let p = 0; p < tL.length; p += 2) for (let q = 0; q < sL.length; q += 2) {
    const t = tL[p], s = sL[q];
    if (!inside(s, t)) continue;
    for (const y of [yb1 + d / 2, yt1 + d / 2]) ties.push([...W(s, t, y), +(d * 0.9).toFixed(6), 0.785]);
  }
  // chairs under the bottom mat and frogs between the mats, about every 1 m
  for (let p = 2; p < tL.length; p += 5) for (let q = 2; q < sL.length; q += 5) {
    const t = tL[p], s = sL[q];
    if (!inside(s, t)) continue;
    const [x, , z] = W(s + st / 2, t, y0);
    chairs.push([x, +y0.toFixed(5), z, +(yb1 - d / 2 - y0).toFixed(6)]);
    const [fx, , fz] = W(s, t + st / 2, y0);
    frogs.push([fx, +(yb2 + d / 2).toFixed(5), fz, ((p + q) % 2) * Math.PI / 2, +(yt1 - yb2 - d).toFixed(6)]);
  }
  // round an opening: two bars along each side in both mats (400 mm on past the corners),
  // a diagonal bar at each corner (the cracks start there)
  for (const [a0, b0, a1, b1] of b.holes || []) {
    const S0 = a0 * c, S1 = a1 * c, T0 = b0 * c, T1 = b1 * c, ext = MM(400);
    const seg = (fixed, from, to, alongS, y) => { for (const [a, e] of runs(fixed, alongS)) { const f = Math.max(a, from), t = Math.min(e, to); if (t - f > MM(200)) bars.push(alongS ? [...W(f, fixed, y), ...W(t, fixed, y), +d.toFixed(6)] : [...W(fixed, f, y), ...W(fixed, t, y), +d.toFixed(6)]); } };
    for (const [ys, yt] of [[yb1, yb2], [yt1, yt2]]) for (const o of [MM(60), MM(110)]) {
      seg(T0 - o, S0 - ext, S1 + ext, true, ys); seg(T1 + o, S0 - ext, S1 + ext, true, ys);
      seg(S0 - o, T0 - ext, T1 + ext, false, yt); seg(S1 + o, T0 - ext, T1 + ext, false, yt);
    }
    for (const [cs, ct, gs, gt] of [[S0, T0, -1, -1], [S1, T0, 1, -1], [S1, T1, 1, 1], [S0, T1, -1, 1]]) {
      // across the corner, 150 mm out from it, 800 mm long
      const ms = cs + gs * MM(150) / Math.SQRT2, mt = ct + gt * MM(150) / Math.SQRT2, h = MM(400) / Math.SQRT2;
      const e0 = [ms - gt * h, mt + gs * h], e1 = [ms + gt * h, mt - gs * h], inn = ([a, b]) => [[0, 0], [cov, 0], [-cov, 0], [0, cov], [0, -cov]].every(([u, v]) => inside(a + u, b + v));
      if (!inn(e0) || !inn(e1)) continue;   // (by an edge of the slab: it would stick out)
      for (const y of [yb2 + d, yt1 - d]) bars.push([...W(...e0, y), ...W(...e1, y), +d.toFixed(6)]);
    }
  }
  // the cantilever: the bars that carry it — on top, between the top mat's
  for (const [ds, dt, mm] of cantsOf(b)) {
    const dc = MM(SLAB.cantBar), back = MM(mm) * 1.5 + MM(mm), y = ds ? yt2 - (d + dc) / 2 : yt1 + (d + dc) / 2;   // (Ø14 against the Ø12 across it — not 1 mm into them)   // (beside the top mat's bars that run the same way)
    if (b.follow) {
      // (a game's slab, its overhang round the steps of the plan — the realist 384: on every line the bar from the slab's own edge that way,
      // over the overhang and the wall under it, on max(1,5 × this line's overhang, 560) past the wall's inner face; only where the slab's
      // core (the plan inside the walls' outline) is behind that edge — a bar across the overhang of a side edge has nothing to go back into)
      const CO = b.core ? unrle(b.core, ni * nj) : null, cellOf = (s, t) => { const i = Math.floor(s / c), j = Math.floor(t / c); return i >= 0 && j >= 0 && i < ni && j < nj ? j * ni + i : -1; };
      const sg = ds || dt, lines = ds ? tL.slice(0, -1).map((v) => v + st / 2) : sL.slice(0, -1).map((v) => v + st / 2), at = (L, v) => (ds ? cellOf(v, L) : cellOf(L, v));
      for (const L of lines) {
        const R = runs(L, !!ds); if (!R.length) continue;
        const [a, e] = sg > 0 ? R[R.length - 1] : R[0], edge = sg > 0 ? e - endF : a + endF, edge0 = sg > 0 ? e : a;
        let v = edge0 - sg * c / 2, k = at(L, v);
        if (CO) { while (k >= 0 && !CO[k] && P.mask[k]) { v -= sg * c; k = at(L, v); } if (k < 0 || !CO[k]) continue; }   // (no core behind: a side's)
        const cantHere = Math.abs(edge0 - (v + sg * c / 2));
        // (the wall under: the core's cells off the deck; its inner face — the first deck cell past them)
        while (k >= 0 && P.mask[k] && !D[k]) { v -= sg * c; k = at(L, v); }
        const face = v + sg * c / 2, inn = face - sg * Math.max(1.5 * cantHere, MM(560));
        const f = Math.max(a, Math.min(inn, edge)), g = Math.min(e, Math.max(inn, edge));
        if (g - f > MM(300)) bars.push(ds ? [...W(f, L, y), ...W(g, L, y), +dc.toFixed(6)] : [...W(L, f, y), ...W(L, g, y), +dc.toFixed(6)]);
      }
      continue;
    }
    if (ds) {
      const iEdge = ds > 0 ? S1 - endF : S0 + endF, iIn = iEdge - ds * back;
      const lo = Math.min(iIn, iEdge), hi = Math.max(iIn, iEdge);
      for (const t of tL.slice(0, -1).map((v) => v + st / 2)) if (inside(iEdge - ds * MM(50), t)) for (const [a, e] of runs(t, true)) { const f = Math.max(a, lo), g = Math.min(e, hi); if (g - f > MM(300)) bars.push([...W(f, t, y), ...W(g, t, y), +dc.toFixed(6)]); }
    } else {
      const jEdge = dt > 0 ? T1 - endF : T0 + endF, jIn = jEdge - dt * back;
      const lo = Math.min(jIn, jEdge), hi = Math.max(jIn, jEdge);
      for (const s of sL.slice(0, -1).map((v) => v + st / 2)) if (inside(s, jEdge - dt * MM(50))) for (const [a, e] of runs(s, false)) { const f = Math.max(a, lo), g = Math.min(e, hi); if (g - f > MM(300)) bars.push([...W(s, f, y), ...W(s, g, y), +dc.toFixed(6)]); }
    }
  }
  // the U-bars at the free ends: one beside each line's bars (the bottom and top mats' along the same way), its upright on the cover
  // (axis cover + d/2 off the face), legs ≥ 2H (400; a cantilever's 700) cut to the run; two ties a leg; the edge's two bars in its corners
  const o0 = toWorld(b, 0, 0), sA = toWorld(b, 1, 0), tA = toWorld(b, 0, 1), us = [sA[0] - o0[0], sA[1] - o0[1]], ut = [tA[0] - o0[0], tA[1] - o0[1]];
  const nrm = (v) => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; }, Us = nrm(us), Ut = nrm(ut), side = d + MM(1.5), legW = Math.max(MM(400), 2 * H);
  const edges = new Map();   // (per side and face position: the free ends' along-positions — the edge bars over them)
  for (const [alongS, Ls, Lp, yl, yh, up2] of [[true, tL, sL, yb1, yt1, 1], [false, sL, tL, yb2, yt2, -1]]) for (const f of Ls) for (const [, , a2, e2, f0, f1] of runs(f, alongS)) {
    for (const [end, fr, face, dir] of [[0, f0, a2, 1], [1, f1, e2, -1]]) {
      if (!fr) continue;
      // (an end on a rounded corner's arc: its U-bars are the arc's own — radial, every 200 along it, below)
      { const [ps, pt] = alongS ? [face, f] : [f, face]; if (roundAt(b, ps, pt)) continue; }
      const up = face + dir * (cov + d / 2), leg = Math.min(legW, e2 - a2 - 2 * cov - d), along = f + side;
      if (leg < MM(150)) continue;
      const [x, , z] = alongS ? W(up, along, 0) : W(along, up, 0), inw = alongS ? [Us[0] * dir, Us[1] * dir] : [Ut[0] * dir, Ut[1] * dir];
      ubars.push([x, +yl.toFixed(5), z, +inw[0].toFixed(5), +inw[1].toFixed(5), +(yh - yl).toFixed(6), +d.toFixed(6), +leg.toFixed(6)]);
      // (tied where the legs really cross bars (the realist 380-2): to the edge's bar in the U's corner (on the lower leg, under the upper),
      // and to the nearest bar of the mesh across the leg — over it for a leg in the lower layer, under it for one in the upper)
      const tie = (p, y) => { const [tx, , tz] = alongS ? W(p, along, 0) : W(along, p, 0); ties.push([tx, +y.toFixed(5), tz, +(d * 0.9).toFixed(6), 0.785]); };
      const mp = Lp.filter((p) => (p - up) * dir >= 1.5 * d && (p - up) * dir <= leg - MM(20)).sort((p, q) => (p - up) * dir - (q - up) * dir)[0];
      if (mp != null) { tie(mp, yl + up2 * d / 2); tie(mp, yh + up2 * d / 2); }
      const key = (alongS ? 's' : 't') + end + ':' + Math.round(face / MM(5));
      (edges.get(key) || edges.set(key, { alongS, face, dir, yl, yh, at: [], tie: [] }).get(key)).at.push(f);
      edges.get(key).tie.push([along, up + dir * d]);   // (to the edge's bars — tied where they are laid)
    }
  }
  for (const E of edges.values()) {
    // (the edge's bars: in the U's inner corners — on its lower leg, under its upper — from the first U to the last, + 150 each way, in the slab)
    E.at.sort((p, q) => p - q);
    let r0 = E.at[0];
    for (let k = 0; k < E.at.length; k++) {
      if (k + 1 < E.at.length && E.at[k + 1] - E.at[k] < st * 1.6) continue;
      const lo = r0 - MM(150), hi = E.at[k] + MM(150), pos = E.face + E.dir * (cov + d / 2 + d);
      const span = E.alongS ? runs(pos, false) : runs(pos, true), seg = span.find(([a, e]) => a <= r0 + MM(1) && e >= E.at[k] - MM(1));
      if (seg) { const f = Math.max(lo, seg[0]), g = Math.min(hi, seg[1]);
        for (const y of [E.yl + d, E.yh - d]) bars.push(E.alongS ? [...W(pos, f, y), ...W(pos, g, y), +d.toFixed(6)] : [...W(f, pos, y), ...W(g, pos, y), +d.toFixed(6)]);
        for (const [al, p] of E.tie) if (al >= f && al <= g) for (const y of [E.yl + d / 2, E.yh - d / 2]) { const [tx, , tz] = E.alongS ? W(p, al, 0) : W(al, p, 0); ties.push([tx, +y.toFixed(5), tz, +(d * 0.9).toFixed(6), 0.785]); } }
      r0 = E.at[k + 1];
    }
  }
  // an inside corner of the outline (a «П»'s corner, a notch's bottom) between free edges: two diagonals Ø12 800 at 45°, 150 out from it
  // (top and bottom — the crack starts there, as at an opening's corners)
  for (let j = 1; j < nj; j++) for (let i = 1; i < ni; i++) {
    const m = (a, q) => !!P.mask[q * ni + a], cs = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]], inn = cs.filter(([a, q]) => m(a, q));
    if (inn.length !== 3) continue;
    const [mi, mj] = cs.find(([a, q]) => !m(a, q)), gs = mi < i ? 1 : -1, gt = mj < j ? 1 : -1;
    if (!free((i + gs * 0.5) * c, (j - gt * 0.5) * c) || !free((i - gs * 0.5) * c, (j + gt * 0.5) * c)) continue;
    const [cs0, ct0] = [i * c, j * c], ms = cs0 + gs * MM(150) / Math.SQRT2, mt = ct0 + gt * MM(150) / Math.SQRT2, h = MM(400) / Math.SQRT2;
    const e0 = [ms - gt * h, mt + gs * h], e1 = [ms + gt * h, mt - gs * h], ok = ([a, q]) => [[0, 0], [cov, 0], [-cov, 0], [0, cov], [0, -cov]].every(([u, v]) => inside(a + u, q + v));
    if (!ok(e0) || !ok(e1)) continue;
    for (const y of [yb2 + d, yt1 - d]) bars.push([...W(...e0, y), ...W(...e1, y), +d.toFixed(6)]);
  }
  // a rounded corner's edge (the realist 385): U-bars RADIAL — at right angles to the face — every 200 along the arc (the first and the
  // last 150 from its ends), the upright on the cover by the radius (axis R − cover − d/2), the legs in along the radius, on the bottom mat
  // and under the top one (they cross both its layers); the two edge bars in the U's corners bent to the arc (R − cover − 1,5 d), on
  // through the tangent points 600 along the straight edges (50 d — beside its straight edge bars, one d in), tied at every U
  const bents = [];
  for (const [cs, ct, Rr, qs, qt] of b.round || []) {
    const Ra = Rr - cov - d / 2 - MM(1), len = Ra * Math.PI / 2,   // (1 mm in: the cover not 24,9 by rounding)
      n = Math.max(2, Math.round((len - MM(300)) / MM(200)) + 1), yl = yb2 + d, yh = yt1 - d;
    const P2 = (r, ph) => [cs + qs * Math.cos(ph) * r, ct + qt * Math.sin(ph) * r];   // (ph 0 — out along s, π/2 — out along t)
    const leg = Math.min(Math.max(MM(400), 2 * H), Rr - MM(100));
    for (let k = 0; k < n; k++) {
      const ph = (MM(150) + (len - MM(300)) * k / (n - 1)) / Ra, [ps, pt] = P2(Ra, ph), [x, z] = toWorld(b, ps, pt), [ix, iz] = toWorld(b, cs, ct), l = Math.hypot(ix - x, iz - z);
      ubars.push([+x.toFixed(5), +yl.toFixed(5), +z.toFixed(5), +((ix - x) / l).toFixed(5), +((iz - z) / l).toFixed(5), +(yh - yl).toFixed(6), +d.toFixed(6), +leg.toFixed(6)]);
      // (tied to the edge bars in its corners, top and bottom)
      for (const y of [yl + d / 2, yh - d / 2]) { const [tx, tz] = toWorld(b, ...P2(Rr - cov - 1.5 * d, ph)); ties.push([+tx.toFixed(5), +y.toFixed(5), +tz.toFixed(5), +(d * 0.9).toFixed(6), 0.785]); }
    }
    // the edge bars: the arc in chords ≤ 50, the tails 600 along the tangent lines, one d further in (beside the straight edge's bars)
    const Rb = Rr - cov - 1.5 * d, m = Math.max(8, Math.ceil(Rb * Math.PI / 2 / MM(50))), lap = MM(600);
    const pts = [];
    { const [a, t0] = P2(Rb - d, 0); pts.push([a, t0 - qt * lap]); }
    for (let k = 0; k <= m; k++) pts.push(P2(Rb, (k / m) * Math.PI / 2));
    { const [s1, a] = P2(Rb - d, Math.PI / 2); pts.push([s1 - qs * lap, a]); }
    const [ox, oz] = toWorld(b, 0, 0), [sx, sz] = toWorld(b, 1, 0), [tx, tz] = toWorld(b, 0, 1), X = [sx - ox, 0, sz - oz], Y = [tx - ox, 0, tz - oz];
    const nX = Math.hypot(X[0], X[2]), nY = Math.hypot(Y[0], Y[2]);
    // (in the slab's own frame: X along s, Y along t — horizontal; a flat bent bar at each level)
    for (const y of [yl + d, yh - d]) bents.push({ o: [+ox.toFixed(5), +y.toFixed(5), +oz.toFixed(5)], X: [X[0] / nX, 0, X[2] / nX], Y: [Y[0] / nY, 0, Y[2] / nY], pts: pts.map(([u, v]) => [+u.toFixed(6), +v.toFixed(6)]), d: +d.toFixed(6), R: +(2.5 * d).toFixed(6), g: -1, kind: 'arc' });
  }
  return { type: 'cage', outlineId: null, beltId: b.id, bars, chairs, frogs, ties, ubars, tied: true, stars: [], d, ...(bents.length ? { bents } : {}) };
}

// An opening (a stair well) set out in the formwork before the concrete, as on site: a box
// of boards on the deck — the plywood and the props go there, the bars stop short of it
// and it gets its own bars round it. Only the cells over the open go (over a wall the
// slab stays). (x0, z0)–(x1, z1): two corners. → { patch, rect: [i0, j0, i1, j1], w, l (mm) }
// or { why }
// notch: a cut out of the slab's edge (round a neighbour standing through it — a fireplace's tower with its own foundation, a joint
// 30 mm round): any width, its sides the slab's own edges (no ring of bars, no box: the edge boards and the edge's U-bars there)
export function slabHole(b, x0, z0, x1, z1, notch = false) {
  const [sa, ta] = toFrame(b, x0, z0), [sb, tb] = toFrame(b, x1, z1), c = b.c;
  const i0 = Math.max(0, Math.round(Math.min(sa, sb) / c)), i1 = Math.min(b.ni, Math.round(Math.max(sa, sb) / c));
  const j0 = Math.max(0, Math.round(Math.min(ta, tb) / c)), j1 = Math.min(b.nj, Math.round(Math.max(ta, tb) / c));
  const P = plan(b), D = deckOf(b), mask = P.mask.slice(), deck = D.slice();
  let gone = 0, a0 = Infinity, a1 = -1, b0 = Infinity, b1 = -1;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const k = j * b.ni + i;
    if (!mask[k] || !deck[k]) continue;
    mask[k] = 0; deck[k] = 0; gone++;
    a0 = Math.min(a0, i); a1 = Math.max(a1, i + 1); b0 = Math.min(b0, j); b1 = Math.max(b1, j + 1);
  }
  const w = (a1 - a0) * SLAB.cell, l = (b1 - b0) * SLAB.cell;
  if (!gone || (!notch && Math.min(w, l) < 600)) return { why: 'Проём меньше 600 мм — протяните шире' };
  const lv = [], sm = [];
  P.cells.forEach(([i, j], k) => { if (mask[j * b.ni + i]) { lv.push(b.lv[k]); sm.push(b.sm[k]); } });
  const rect = [a0, b0, a1, b1];
  return { patch: { mask: rle(mask), deck: rle(deck), lv, sm, ...(notch ? {} : { holes: [...(b.holes || []), rect] }) }, rect, w, l };
}

// (a row of sections, 446: a floor over one of them ends on the middle of the wall it shares — half of it left for the neighbour's floor to bear on (150 and 150), as
// two pours meet over a bearing wall; one over both goes on over it. secs: the sections, model units on x)
export function slabEdge(b, secs) {
  let q = b; for (let i = 0; i + 1 < secs.length; i++) {
    const ax = secs[i][1], P = plan(q), far = 1000 * S; let l = 0, r = 0; const X = P.cells.map(([a, c]) => toWorld(q, (a + 0.5) * q.c, (c + 0.5) * q.c)[0]); for (const x of X) { if (x < ax - far) l++; else if (x > ax + far) r++; } if (!l === !r) continue;
    const mask = P.mask.slice(), deck = deckOf(q).slice(), lv = [], sm = []; let gone = 0; P.cells.forEach(([a, c], n) => { if (l ? X[n] > ax + 1e-6 : X[n] < ax - 1e-6) { const k = c * q.ni + a; mask[k] = 0; deck[k] = 0; gone++; } else { lv.push(q.lv[n]); sm.push(q.sm[n]); } });
    if (!gone) continue; const [s, t] = toFrame(q, ax, q.o[1]), along = Math.abs(q.u[0]) > 0.7, L = q.lines || [[], []]; q = { ...q, mask: rle(mask), deck: rle(deck), lv, sm, lines: [along ? [...L[0], +s.toFixed(6)] : L[0], along ? L[1] : [...L[1], +t.toFixed(6)]] };
  }
  return q;
}

// a slab up to those cast at its level before (a row's first section, 446): without the cells that lie on theirs — over the walls between them, in their openings too
export function slabMinus(b, others) {
  const P = plan(b), mask = P.mask.slice(), deck = deckOf(b).slice(), lv = [], sm = []; let gone = 0;
  P.cells.forEach(([i, j], n) => { const k = j * b.ni + i, [x, z] = toWorld(b, (i + 0.5) * b.c, (j + 0.5) * b.c); if (others.some((q) => beltContains(q, x, z) || (q.holes || []).some((h) => { const [a, c] = toFrame(q, x, z); return a > h[0] * q.c && a < h[2] * q.c && c > h[1] * q.c && c < h[3] * q.c; }))) { mask[k] = 0; deck[k] = 0; gone++; } else { lv.push(b.lv[n]); sm.push(b.sm[n]); } });
  return gone ? { ...b, mask: rle(mask), deck: rle(deck), lv, sm } : b;
}

// the cantilever as words: «консоль 1,5 м»
// (an overhang under 1 m reads as «свес … мм», a longer one — «консоль … м»; the numbers change — written in the language itself)
const EN_ = () => LANG === 'en';
const cantLen = (mm) => (mm < 1000 ? `${mm} ${EN_() ? 'mm' : 'мм'}` : `${(mm / 1000).toFixed(1).replace('.', EN_() ? '.' : ',')} ${EN_() ? 'm' : 'м'}`);
const cantWord = (mm) => (mm < 1000 ? (EN_() ? 'overhang' : 'свес') : (EN_() ? 'cantilever' : 'консоль'));
// the rounded corners in words: «, углы R 1,5 м» — and why smaller than asked (the arc would cut the walls / the edge too short)
export const roundText = (b, want = 0) => {
  const en = EN_(), Rs = (b.round || []).map((q) => Math.round(q[2] / MM(100)) / 10), f = (v) => (en ? v.toFixed(1) : v.toFixed(1).replace('.', ','));
  if (!want) return '';
  if (!Rs.length) return en ? ', corners square (no room for a radius: more overhang)' : ', углы прямые (скруглить негде: нужен свес больше)';
  const lo = Math.min(...Rs), hi = Math.max(...Rs), less = hi < want / 1000 - 0.05;
  return `${en ? ', corners R ' : ', углы R '}${lo === hi ? f(lo) : f(lo) + '–' + f(hi)} ${en ? 'm' : 'м'}${less ? (en ? ' (less than asked: the arc would cut the walls — more overhang)' : ' (меньше заданного: дуга резала бы стены — нужен свес больше)') : ''}`;
};
export const cantText = (b) => {
  const C = cantsOf(b);
  if (!C.length) return EN_() ? 'no overhang' : 'без свеса';
  if (C.length === 4 && C.every((q) => q[2] === C[0][2])) return `${cantWord(C[0][2])} ${cantLen(C[0][2])} ${EN_() ? 'all round' : 'кругом'}`;
  return C.map((q) => `${cantWord(q[2])} ${cantLen(q[2])}`).join(', ');
};

// Slabs «по контуру стен» cast by builds before 402 with an open corner cut out of them (the owner, 2026-12-13: «почему слева сверху не
// встаёт окно» — a pier at each wall's end 2,15 m in from the corner; the ring bridged them and the bridge read as a wall along the notch:
// the slab went round the corner, its glass had nothing over it): on loading, a notch at a corner of the slab's outline — both ways ≤ 3,2 m,
// the masonry at the slab's level along its inner sides under 80 % of them — is filled, as the slab is found now (its level, its smoothing
// as the rest; its cage is laid out again with it)
export function mendOpenCorners(app) {
  const units = unitBoxes(app);
  for (const b of app.objects.all('belt')) {
    if (!isSlab(b) || !b.follow || b.round || !b.mask || !b.lv) continue;
    const { ni, nj } = b, m = unrle(b.mask, ni * nj), R2 = Math.round(MM(3200) / b.c);
    let i0 = Infinity, i1 = -1, j0 = Infinity, j1 = -1;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (m[j * ni + i]) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    if (i1 < 0) continue;
    const top = units.filter((q) => q.u.kind !== 'prop' && q.top <= b.top + MM(5) && q.top > b.top - MM(45));
    const real = (i, j) => { const [x, z] = toWorld(b, (i + 0.5) * b.c, (j + 0.5) * b.c); return top.some((q) => { const dx = x - q.x, dz = z - q.z; return Math.abs(dx * q.ux + dz * q.uz) <= q.hl + b.c * 0.6 && Math.abs(-dx * q.uz + dz * q.ux) <= q.hw + b.c * 0.6; }); };
    const add = [];
    for (const [ci, cj, si, sj] of [[i0, j0, 1, 1], [i1, j0, -1, 1], [i0, j1, 1, -1], [i1, j1, -1, -1]]) {
      if (m[cj * ni + ci]) continue;
      let di = 0, dj = 0;
      while (di <= R2 && !m[cj * ni + ci + si * di]) di++;
      while (dj <= R2 && !m[(cj + sj * dj) * ni + ci]) dj++;
      if (di > R2 || dj > R2 || di < 3 || dj < 3) continue;
      let empty = true; for (let a = 0; a < di && empty; a++) for (let d = 0; d < dj; d++) if (m[(cj + sj * d) * ni + ci + si * a]) { empty = false; break; }
      if (!empty) continue;
      let along = 0, down = 0;
      for (let a = 0; a < di; a++) along += real(ci + si * a, cj + sj * dj) ? 1 : 0;
      for (let d = 0; d < dj; d++) down += real(ci + si * di, cj + sj * d) ? 1 : 0;
      if (along >= 0.8 * di || down >= 0.8 * dj) continue;
      // (both walls really run up to the notch: the masonry on the outline's edge row and column just past it)
      if (!real(ci + si * di, cj) && !real(ci + si * (di + 1), cj)) continue;
      if (!real(ci, cj + sj * dj) && !real(ci, cj + sj * (dj + 1))) continue;
      for (let a = 0; a < di; a++) for (let d = 0; d < dj; d++) add.push((cj + sj * d) * ni + ci + si * a);
    }
    if (!add.length) continue;
    const med = (arr) => { const s = [...arr].sort((p, q) => p - q); return s[s.length >> 1] ?? 0; };
    const lv0 = med(b.lv), sm0 = b.sm ? med(b.sm) : 0.9, old = plan(b), m2 = m.slice();
    for (const k of add) m2[k] = 1;
    const lv = [], sm = [];
    for (let k = 0; k < ni * nj; k++) if (m2[k]) { const i = old.index[k]; lv.push(i >= 0 ? b.lv[i] : lv0); sm.push(i >= 0 ? (b.sm?.[i] ?? sm0) : sm0); }
    const patch = { mask: rle(m2), lv, ...(b.sm ? { sm } : {}) };
    if (b.core) { const c0 = unrle(b.core, ni * nj); for (const k of add) c0[k] = 1; patch.core = rle(c0); }
    app.objects.update(b.id, patch);
  }
}
