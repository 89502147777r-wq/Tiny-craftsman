import * as THREE from 'three';
import { MODEL_SCALE, M_SAND, M_G5 } from '../config.js';
import { findBelt, beltCage } from '../tools/belt.js';
import { findHouse } from '../tools/pitchedTool.js';

// What stands on a client's plot before the job begins (jobs.js): his house, or a garage's slab and walls — put up at once by the game's
// own records, the way the player would build them: the bed, the slab with its top 250 over the ground (a blind area is 200 high at the
// wall and must not cover the damp course), the course bonded, lintels, the ring beam with its cage, the roof, the windows.
const M = 1 / MODEL_SCALE, MM = M / 1000, OLD = -5000;   // (OLD: cast long ago — set, dry)
const q90 = [0, Math.SQRT1_2, 0, Math.SQRT1_2];

export const ROW = 253, lintelRow = (p) => Math.floor(((p.sill || 0) + p.h) / ROW + 0.02);
// the blocks of the walls, mm along each side from its middle: [{ side, r, a, b }] — each stretch between the openings (and the lintels'
// ends) laid whole: no piece under 150, a course's joints ≥ 100 from those under it, the corners bonded
export function courses(o) {
  const out = [];
  for (const side of ['s', 'n', 'e', 'w']) {
    const X = side === 's' || side === 'n', len = (X ? o.a : o.b) * 500, ops = o.ops.filter((p) => p.side === side); let under = [];
    const runs = (r) => {
      let R = [[-len + (X === !(r % 2) ? 0 : 300), len - (X === !(r % 2) ? 0 : 300)]];
      for (const p of ops) { const c = p.at * 1000, w = p.w / 2 + (lintelRow(p) === r ? 250 : 0), y = r * ROW + 125; if (lintelRow(p) === r ? p.noLintel : !(y > (p.sill || 0) && y < (p.sill || 0) + p.h)) continue; R = R.flatMap(([a, b]) => (b <= c - w || a >= c + w ? [[a, b]] : [[a, c - w], [c + w, b]].filter(([u, v]) => v > u))); }
      return R;
    };
    for (let r = 0; r < o.courses; r++) {
      const near = [...under, ...(r + 1 < o.courses ? runs(r + 1).flat() : [])], joints = [];
      for (const [a, b] of runs(r)) {
        // (a careless crew: every course begun alike, a joint over a joint)
        if (o.stack) { const g = -len, c = [a]; for (let x = g + Math.ceil((a - g + 150) / 600) * 600; x < b - 150; x += 600) c.push(x); c.push(b); for (let k = 1; k < c.length; k++) out.push({ side, r, a: c[k - 1], b: c[k] }); continue; }
        // (the fewest pieces 150…600 long, a joint every 25 mm tried, none within 100 of one under it)
        const L = b - a, n = Math.floor(L / 25), cost = new Float64Array(n + 1).fill(1e9), from = new Int32Array(n + 1), piece = (l) => (l < 149.9 || l > 600.1 ? 1e9 : 1 + (l < 300 ? 0.4 : 0)); cost[0] = 0;
        for (let k = 6; k <= n; k++) { const x = a + k * 25, d = Math.min(1e9, ...near.map((q) => Math.abs(q - x))), hit = d < 100 ? 50 : d < 150 ? 0.2 : 0; for (let m = Math.max(0, k - 24); m <= k - 6; m++) { const v = cost[m] + piece((k - m) * 25) + hit; if (v < cost[k]) { cost[k] = v; from[k] = m; } } }
        let end = 0, v = 1e9; for (let m = 0; m <= n; m++) { const q = cost[m] + piece(L - m * 25); if (q < v) { v = q; end = m; } }
        const J = []; for (let k = end; k > 0; k = from[k]) J.unshift(a + k * 25); const c = [a, ...J, b]; for (let k = 1; k < c.length; k++) out.push({ side, r, a: c[k - 1], b: c[k] });
        joints.push(...c);
      }
      under = joints;
    }
  }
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

// the records of a house by its project, on a slab whose top is at `top`: the damp course's rolls, the blocks (row by row), the lintels
// (r: the course each is in), the windows and doors — what clientHouse puts up at once and a crew (crews.js) piece by piece
export function housePieces(o, top) {
  const cx = o.cx * M, cz = o.cz * M, ha = o.a / 2 * M, hb = o.b / 2 * M, hx = ha - 150 * MM, hz = hb - 150 * MM, y0 = top + 20 * MM, H = ROW * MM, dpc = [];
  // (the damp course under the walls, not across a doorway)
  for (const [side, sg] of [['s', 1], ['n', -1], ['e', 1], ['w', -1]]) {
    const X = side === 's' || side === 'n', h = X ? ha : hb; let runs = [[-h, h]];
    for (const p of o.ops) if (p.side === side && !p.sill) { const c0 = p.at * M - p.w / 2 * MM, c1 = p.at * M + p.w / 2 * MM; runs = runs.flatMap(([a, b]) => [[a, Math.min(b, c0)], [Math.max(a, c1), b]].filter(([u, v]) => v > u)); }
    for (const [a, b] of runs) dpc.push({ type: 'dpc', a: X ? [cx + a, cz + sg * hz] : [cx + sg * hx, cz + a], b: X ? [cx + b, cz + sg * hz] : [cx + sg * hx, cz + b], y: top, w: 330 });
  }
  const at = (p) => { const X = p.side === 's' || p.side === 'n', sg = p.side === 's' || p.side === 'e' ? 1 : -1; return { x: X ? cx + p.at * M : cx + sg * hx, z: X ? cz + sg * hz : cz + p.at * M, yaw: { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[p.side] }; };
  const units = courses(o).map((q, n) => {
    const X = q.side === 's' || q.side === 'n', sg = q.side === 's' || q.side === 'e' ? 1 : -1, y = y0 + q.r * H + 125 * MM, k = (q.a + q.b) / 2 * MM;
    return { type: 'unit', kind: 'block', free: true, row: q.r, i: 0, p: X ? [cx + k, y, cz + sg * hz] : [cx + sg * hx, y, cz + k], s: [(q.b - q.a - 3) * MM, 250 * MM, 300 * MM], q: X ? [0, 0, 0, 1] : q90, bedT: (q.r ? 3 : 20) * MM, sd: +((n * 0.6180339 + 0.31) % 1).toFixed(4) };
  });
  const lintels = o.ops.filter((p) => !p.noLintel).map((p) => { const w = at(p); return { type: 'unit', kind: 'lintel', lintel: true, free: true, row: lintelRow(p), p: [w.x, y0 + lintelRow(p) * H + 125 * MM, w.z], s: [(p.w + 494) * MM, 250 * MM, 300 * MM], q: p.side === 'e' || p.side === 'w' ? q90 : [0, 0, 0, 1] }; });
  const wins = o.ops.filter((p) => p.key).map((p) => ({ type: 'window', key: p.key, col: 'white', w: p.w, h: p.h, t: 300, ...at(p), y: y0 + (p.sill || 0) * MM }));
  return { dpc, units, lintels, wins, y0, hz, wt: y0 + o.courses * H };
}
