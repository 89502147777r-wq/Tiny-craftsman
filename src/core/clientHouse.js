import * as THREE from 'three';
import { MODEL_SCALE, M_SAND, M_G5 } from '../config.js';
import { findBelt, beltCage } from '../tools/belt.js';
import { findHouse } from '../tools/pitchedTool.js';

// What stands on a client's plot before the job begins (jobs.js): his house, or a garage's slab and walls — put up at once by the game's
// own records, the way the player would build them: the bed, the slab with its top 250 over the ground (a blind area is 200 high at the
// wall and must not cover the damp course), the course bonded, lintels, the ring beam with its cage, the roof, the windows.
const M = 1 / MODEL_SCALE, MM = M / 1000, OLD = -5000;   // (OLD: cast long ago — set, dry)
const q90 = [0, Math.SQRT1_2, 0, Math.SQRT1_2];

export const ROW = 253, SLAB_T = 200, lintelRow = (p) => Math.floor(((p.sill || 0) + p.h) / ROW + 0.02);
// a house's storeys: [{ courses, ops, inner }] — one, given flat (a client's), or several (projects.js: floors)
export const floorsOf = (o) => o.floors || [{ courses: o.courses, ops: o.ops, inner: o.inner }];
// the lines of its walls (m, from the house's middle): the outer four — or six, a corner cut out of it (notch: { sx, sz: the corner, w, d }) —
// and the bearing walls inside. { id, X (runs along x), face (its outer face), inn (the way in), lo, hi, e: each end — 'cx' a corner standing
// out, 'cv' one going in, null butted }
export function wallLines(o, inner = o.inner) {
  const A = o.a / 2, B = o.b / 2, q = o.notch, out = [], cx = ['cx', 'cx'], add = (id, X, face, inn, lo, hi, e = cx) => out.push({ id, X, face, inn, lo, hi, e });
  const cut = (sx, sz) => !!q && q.sx === sx && q.sz === sz, w = q?.w || 0, d = q?.d || 0;
  add('s', true, B, -1, -A + (cut(-1, 1) ? w : 0), A - (cut(1, 1) ? w : 0)); add('n', true, -B, 1, -A + (cut(-1, -1) ? w : 0), A - (cut(1, -1) ? w : 0));
  add('e', false, A, -1, -B + (cut(1, -1) ? d : 0), B - (cut(1, 1) ? d : 0)); add('w', false, -A, 1, -B + (cut(-1, -1) ? d : 0), B - (cut(-1, 1) ? d : 0));
  if (q) { const zf = q.sz * (B - d), xf = q.sx * (A - w); add(q.sz > 0 ? 's2' : 'n2', true, zf, -q.sz, q.sx > 0 ? A - w : -A, q.sx > 0 ? A : -A + w, q.sx > 0 ? ['cv', 'cx'] : ['cx', 'cv']); add(q.sx > 0 ? 'e2' : 'w2', false, xf, -q.sx, q.sz > 0 ? B - d : -B, q.sz > 0 ? B : -B + d, q.sz > 0 ? ['cv', 'cx'] : ['cx', 'cv']); }
  (inner || []).forEach((v, k) => { const X = v.z != null; add(v.id || `i${k + 1}`, X, (X ? v.z : v.x) - 0.15, 1, v.from, v.to, [null, null]); });
  return out;
}
export const facing = (id) => ({ s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[id[0]] ?? null);
// the blocks of the walls, mm along each wall: [{ side, r, a, b, k: the storey, L: its line }] — each stretch between the openings (and the
// lintels' ends) laid whole: no piece under 150, a course's joints ≥ 100 from those under it, the corners bonded
export function courses(o) {
  const out = [];
  floorsOf(o).forEach((fl, k) => { for (const W of wallLines(o, fl.inner)) {
    const side = W.id, ops = fl.ops.filter((p) => p.side === side); let under = [];
    const runs = (r) => {
      const full = W.X === !(r % 2), end = (e, s) => (e === 'cx' ? (full ? 0 : 300) : e === 'cv' ? (full ? -300 : 0) : 0) * s;
      let R = [[W.lo * 1000 + end(W.e[0], 1), W.hi * 1000 + end(W.e[1], -1)]];
      for (const p of ops) { const c = p.at * 1000, w = p.w / 2 + (lintelRow(p) === r ? 250 : 0), y = r * ROW + 125; if (lintelRow(p) === r ? p.noLintel : !(y > (p.sill || 0) && y < (p.sill || 0) + p.h)) continue; R = R.flatMap(([a, b]) => (b <= c - w || a >= c + w ? [[a, b]] : [[a, c - w], [c + w, b]].filter(([u, v]) => v > u))); }
      return R;
    };
    for (let r = 0; r < fl.courses; r++) {
      const near = [...under, ...(r + 1 < fl.courses ? runs(r + 1).flat() : [])], joints = [];
      for (const [a, b] of runs(r)) {
        // (a careless crew: every course begun alike, a joint over a joint)
        if (o.stack) { const g = W.lo * 1000, c = [a]; for (let x = g + Math.ceil((a - g + 150) / 600) * 600; x < b - 150; x += 600) c.push(x); c.push(b); for (let q = 1; q < c.length; q++) out.push({ side, r, k, L: W, a: c[q - 1], b: c[q] }); continue; }
        // (the fewest pieces 150…600 long, a joint every 25 mm tried, none within 100 of one under it)
        const L = b - a, n = Math.floor(L / 25), cost = new Float64Array(n + 1).fill(1e9), from = new Int32Array(n + 1), piece = (l) => (l < 149.9 || l > 600.1 ? 1e9 : 1 + (l < 300 ? 0.4 : 0)); cost[0] = 0;
        for (let q = 6; q <= n; q++) { const x = a + q * 25, d = Math.min(1e9, ...near.map((v) => Math.abs(v - x))), hit = d < 100 ? 50 : d < 150 ? 0.2 : 0; for (let m = Math.max(0, q - 24); m <= q - 6; m++) { const v = cost[m] + piece((q - m) * 25) + hit; if (v < cost[q]) { cost[q] = v; from[q] = m; } } }
        let last = 0, v = 1e9; for (let m = 0; m <= n; m++) { const q = cost[m] + piece(L - m * 25); if (q < v) { v = q; last = m; } }
        const J = []; for (let q = last; q > 0; q = from[q]) J.unshift(a + q * 25); const c = [a, ...J, b]; for (let q = 1; q < c.length; q++) out.push({ side, r, k, L: W, a: c[q - 1], b: c[q] });
        joints.push(...c);
      }
      under = joints;
    }
  } });
  return out;
}
// o: { cx, cz (m), a, b (m: along x, z), courses, ops: [{ side 'n'|'s'|'e'|'w', at (m along it), w, h, sill (mm), key (none: the opening left empty) }], lip (m), up (the slab's top over the ground, mm: 250), belt, roof }
export function clientHouse(app, o) {
  const O = app.objects, t = app.terrain, cx = o.cx * M, cz = o.cz * M, ha = o.a / 2 * M, hb = o.b / 2 * M, lip = (o.lip ?? 0.02) * M, L = t.lH.length / t.nat.length, add = (r) => O.add(r).id;
  for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) {
    const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (Math.abs(x - cx) > ha + lip || Math.abs(z - cz) > hb + lip) continue;
    const i = iz * t.nx + ix;
    t.nat[i] = t.orig[i] - (500 - (o.up ?? 250)) * MM; t.lN[i] = 2; t.lM[i * L] = M_SAND; t.lH[i * L] = 150 * MM; t.lM[i * L + 1] = M_G5; t.lH[i * L + 1] = 100 * MM; t.loose[i] = 250 * MM; t.comp[i] = 1; t.conc[i] = 250 * MM; t.cTime[i] = OLD; t.cSm[i] = 1;
  }
  // (a car's way in: a ramp of gravel up to the slab before a wide opening at the floor — 2,9 m wide, 9 %)
  for (const p of o.ops) if (p.side === 'n' && !p.sill && p.w >= 2400) {
    const up = (o.up ?? 250) - 5, run = 1.1 * M * up / 95, z0 = cz - hb - lip, X = cx + p.at * M;
    for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz), i = iz * t.nx + ix; if (z >= z0 || z < z0 - run || Math.abs(x - X) > 1.45 * M || t.conc[i] > 0) continue; const h = up * MM * (1 - (z0 - z) / run); if (h < 3 * MM) continue; t.lN[i] = 1; t.lM[i * L] = M_G5; t.lH[i * L] = h; t.loose[i] = h; t.comp[i] = 1; }
  }
  t.markAll();
  const top = t.heightAt(cx, cz), P = housePieces(o, top), { y0, hz } = P;
  for (const q of [...P.dpc, ...P.units, ...P.lintels]) add(q);
  const wt = P.wt, V = new THREE.Vector3(cx, wt, cz);
  if (o.belt) {
    const f = findBelt(app, new THREE.Vector3(cx - ha / 2, wt, cz + hz), null, null), rec = f?.rec || f?.belt || f;
    if (rec?.mask) { const id = add({ ...rec, id: undefined }), b = O.get(id); add({ type: 'cage', beltId: id, ...beltCage(b) }); O.update(id, { lv: b.lv.map(() => b.H / MM), fill: 1, pourT: OLD, castT: OLD, stripped: true, set: true }); }
  }
  if (o.roof) { const h = findHouse(app, V); if (h) add({ type: 'proof', ...h, ...app.wallTool.proof.opts(null), ...o.roof, po: 0, done: Object.fromEntries(['plate', 'joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim'].map((k) => [k, true])) }); }
  for (const w of P.wins) add(w);
  return { top, wt };
}

// the records of a house by its project, on a slab whose top is at `top`: the damp course's rolls, the blocks (row by row: 100 a storey), the
// lintels, the windows and doors — what clientHouse puts up at once and a crew (crews.js) piece by piece; floors: [{ y0, wt }] of each storey
export function housePieces(o, top) {
  const cx = o.cx * M, cz = o.cz * M, H = ROW * MM, dpc = [], units = [], lintels = [], wins = [], F = floorsOf(o), floors = []; let base = top;
  for (const f of F) { const y0 = base + 20 * MM, wt = y0 + f.courses * H; floors.push({ y0, wt }); base = wt + SLAB_T * MM; }
  const on = (W, s) => { const c = (W.face + W.inn * 0.15) * M; return W.X ? [cx + s * M, cz + c] : [cx + c, cz + s * M]; };
  F.forEach((fl, k) => {
    const { y0 } = floors[k], lines = wallLines(o, fl.inner);
    // (the damp course under the walls, not across a doorway)
    if (!k) for (const W of lines) { let runs = [[W.lo, W.hi]]; for (const p of fl.ops) if (p.side === W.id && !p.sill) runs = runs.flatMap(([a, b]) => [[a, Math.min(b, p.at - p.w / 2000)], [Math.max(a, p.at + p.w / 2000), b]].filter(([u, v]) => v > u)); for (const [a, b] of runs) dpc.push({ type: 'dpc', a: on(W, a), b: on(W, b), y: top, w: 330 }); }
    for (const p of fl.ops) {
      const W = lines.find((q) => q.id === p.side); if (!W) continue; const [x, z] = on(W, p.at), yaw = facing(p.side) ?? (W.X ? 0 : Math.PI / 2);
      if (!p.noLintel) lintels.push({ type: 'unit', kind: 'lintel', lintel: true, free: true, row: k * 100 + lintelRow(p), p: [x, y0 + lintelRow(p) * H + 125 * MM, z], s: [(p.w + 494) * MM, 250 * MM, 300 * MM], q: W.X ? [0, 0, 0, 1] : q90 });
      if (p.key) wins.push({ type: 'window', key: p.key, col: p.col || o.col || 'white', w: p.w, h: p.h, t: 300, x, z, yaw, y: y0 + (p.sill || 0) * MM });
    }
  });
  courses(o).forEach((q, n) => { const [x, z] = on(q.L, (q.a + q.b) / 2000); units.push({ type: 'unit', kind: 'block', free: true, row: q.k * 100 + q.r, i: 0, p: [x, floors[q.k].y0 + q.r * H + 125 * MM, z], s: [(q.b - q.a - 3) * MM, 250 * MM, 300 * MM], q: q.L.X ? [0, 0, 0, 1] : q90, bedT: (q.r ? 3 : 20) * MM, sd: +((n * 0.6180339 + 0.31) % 1).toFixed(4) }); WALL.set(units.at(-1), `${q.k}${q.side}`); });
  return { dpc, units, lintels, wins, floors, y0: floors[0].y0, hz: o.b / 2 * M - 150 * MM, wt: floors.at(-1).wt };
}
export const WALL = new WeakMap();   // (a block's wall: a pair of hands to each — crews.js)
