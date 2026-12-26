import * as THREE from 'three';
import { wallUnits } from './timberWalls.js';
import { MODEL_SCALE, CONCRETE, M_G5 } from '../config.js';
import { mortarPhoto } from './terrainMaterial.js';

// A lump of set concrete (the owner, 2026-11-16: «a drop of concrete on the ground is a dab — not a pillar down to the bottom when
// the ground round it is dug; a bucket picks it up whole and carries it, into the truck too»; the realist, 2026-11-17).
// Concrete spilt off the formwork onto the open ground (marked when poured — terrain._spillAt), once firm, ≥ 25 mm and ≤ 0,25 m
// thick, leaves the ground's concrete and becomes ONE thing per spill — a record { type: 'lump', x, z, y, yaw, cells: [[dx, dz, h,
// b] mm…] (b: its underside over its lowest point — the imprint of the ground it set on), at: 'ground' | 'truck', tx, ty, tz }.
// It lies in its imprint and along the slope (≤ 35°); dug under, it goes down; over a pit's edge it tips and slides in; what is
// heaped by it covers it, never lifts it; shoved, it rides on the surface; a bucket's teeth that hit a big one break it into uneven
// pieces 0,2–0,7 m (`breakLump`) — what fits, the bucket takes; tipped out, it falls; the truck's body tipping lets them slide out
// with the load one after another and fly 0,5–1,5 m off the tailgate; to the tip — gone with the load.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S, G = 9.81 / MODEL_SCALE;
export const LUMP = { thick: 0.5, minT: 0.025, minA: 0.01, whole: 0.3, slope: 35 };
const TAN = Math.tan(LUMP.slope * Math.PI / 180), UP = new THREE.Vector3(0, 1, 0);

// the ground's firm spills → lumps, one per spill (called now and then: main.js)
export function scanLumps(app) {
  if (app._mendLumps) { app._mendLumps = false; mendCastLumps(app); }
  const t = app.terrain, { nx, conc } = t, N = conc.length, firm = CONCRETE.stiff * 1.05, thin = MM(LUMP.thick * 1000), minT = MM(LUMP.minT * 1000);
  // (all of a lone heap or spill, its thin rim too — the rim left in the ground stood as spikes when a pit was dug round it: the owner,
  // 2026-11-24; a heap on the open ground, not spilt off a formwork, is one too, up to 4 m² — larger, it is a slab cast there)
  // (a spill marks what it ran on into: concrete joined to it outside the boards is the same spill — in ground dug by the formwork too,
  // where it was taken for a blinding cast there: older saves, and what ran on before the mark was carried — the owner, 2026-12-08)
  t.spreadSpill();
  const spill = (i) => conc[i] > 1e-6 && conc[i] <= thin && t.loneConc(i) && t.curedAt(i) >= firm;
  const seen = new Uint8Array(N), made = [];
  for (let s = 0; s < N; s++) {
    if (seen[s] || conc[s] < minT || !spill(s)) continue;
    const list = [s], st = [s]; seen[s] = 1;
    while (st.length) {
      const i = st.pop(), ix = i % nx, iz = (i / nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const jx = ix + dx, jz = iz + dz; if ((!dx && !dz) || jx < 0 || jz < 0 || jx > t.rx || jz > t.rz) continue;
        const j = jz * nx + jx; if (seen[j] || !spill(j)) continue; seen[j] = 1; st.push(j); list.push(j);
      }
    }
    if (list.length * t.cellArea * MODEL_SCALE * MODEL_SCALE < LUMP.minA) continue;   // (a speck: a stain, crumbled with the soil)
    // (joined to concrete that is not a spill — a slab or a footing cast there: it is part of that body, not a lump to cut out of it — the owner's
    // slab, 2026-12-08: cells of it marked a spill set into full-depth columns standing up out of it)
    { const inL = new Set(list); let joined = false;
      for (const i of list) { const ix = i % nx, iz = (i / nx) | 0; for (let dz = -1; dz <= 1 && !joined; dz++) for (let dx = -1; dx <= 1; dx++) { const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx > t.rx || jz > t.rz) continue; const j = jz * nx + jx; if (!inL.has(j) && conc[j] > 1e-6 && !t.wall[j] && t.cSpill[j] !== 1) { joined = true; break; }   /* (more of the spill, not set yet: not a body it is part of) */ } if (joined) break; }
      if (joined) continue; }
    if (!list.some((i) => conc[i] >= minT)) continue;   // (a crust all of it: crumbles with the soil — Terrain.thinStain)
    if (!list.some((i) => t.cSpill[i] === 1) && list.length * t.cellArea * MODEL_SCALE * MODEL_SCALE > 4) continue;   // (poured there, wide: a slab)
    // (something stands on it — masonry, a column, a lift's shaft, a damp course, a site's thing: a base poured for it, not a spill —
    // the realist; it stays cast in the ground)
    { let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity; for (const i of list) { const x = t.toWorldX(i % nx), z = t.toWorldZ((i / nx) | 0); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
      const inB = (x, z, r = 0) => x > X0 - r && x < X1 + r && z > Z0 - r && z < Z1 + r, O = app.objects;
      if (wallUnits(O).some((u) => inB(u.p[0], u.p[2], Math.max(u.s[0], u.s[2]) / 2)) || ['column', 'spile', 'lift', 'siteprop'].some((ty) => O.all(ty).some((r) => r.x != null && inB(r.x, r.z, MM(300))))
        || O.all('dpc').some((r) => r.a && (inB(r.a[0], r.a[1]) || inB(r.b[0], r.b[1])))) { for (const i of list) seen[i] = 1; continue; } }
    // (the soil left standing under it where the ground round it was dug: it was held by the concrete only — it slumps now)
    // (narrow: a column or a corner standing out — 5 of its 8 neighbours lower by > 0,15 m — down to its neighbours, three passes; a wider
    // block of soil under the heap stays: undug ground, the bucket takes it now)
    for (let pass = 0; pass < 3; pass++) for (const i of list) { const ix = i % nx, iz = (i / nx) | 0, hs = [];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const jx = ix + dx, jz = iz + dz; if ((!dx && !dz) || jx < 0 || jz < 0 || jx > t.rx || jz > t.rz) continue; const j = jz * nx + jx; hs.push(t.nat[j] + t.loose[j]); }
      hs.sort((a, b) => a - b); const me = t.nat[i] + t.loose[i], low = hs.filter((h) => h < me - MM(150)).length;
      if (low >= 5) { const ex = t.nat[i] - Math.max(hs[Math.min(4, hs.length - 1)], t.nat[i] - (me - hs[0])); if (ex > 0) { t.nat[i] -= ex; t.deposit(t.toWorldX(ix), t.toWorldZ(iz), ex * t.cellArea, t.cell * 1.5, 0, 0); } } }
    let cx = 0, cz = 0, bot = Infinity; const poured = [...list.map((i) => t.cTime[i])].sort((p, q) => p - q)[list.length >> 1];
    for (const i of list) { cx += t.toWorldX(i % nx); cz += t.toWorldZ((i / nx) | 0); bot = Math.min(bot, t.nat[i] + t.loose[i]); }
    cx /= list.length; cz /= list.length;
    const cells = list.map((i) => [Math.round((t.toWorldX(i % nx) - cx) / S), Math.round((t.toWorldZ((i / nx) | 0) - cz) / S), Math.round(conc[i] / S), Math.round((t.nat[i] + t.loose[i] - bot) / S)]);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const i of list) { const ix = i % nx, iz = (i / nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); conc[i] = 0; t.cBase[i] = 0; t.cSm[i] = 0; t.cSpill[i] = 0; }
    t._concTouch(x0, z0, x1, z1); t._touch(x0, z0, x1, z1);
    made.push(app.objects.add({ type: 'lump', x: +cx.toFixed(6), z: +cz.toFixed(6), y: +bot.toFixed(6), yaw: 0, cells, cell: +(t.cell / S).toFixed(3), at: 'ground', poured: +poured.toFixed(2) }).id);   // (its cell as it is, 31,4 mm — rounded, the cells' keys drifted over a metre: neighbours lost)
  }
  return made;
}

// (an older build cut «lumps» out of a slab cast in its boards — its cells marked a spill whatever marked them; they stood up out of it as
// spikes: the owner, 2026-12-08). A lump lying ≥ 50 % over a formwork's inside goes; the slab there is filled level again: every cell inside
// those boards up to the slab's own surface (the median of it), poured when the slab was
export function mendCastLumps(app) {
  const t = app.terrain, O = app.objects, nx = t.nx, bad = [];
  for (const r of O.all('lump')) {
    if (r.at && r.at !== 'ground') continue;
    const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0); let inn = 0;
    for (const c of r.cells) { const x = r.x + MM(c[0]) * cs + MM(c[1]) * sn, z = r.z - MM(c[0]) * sn + MM(c[1]) * cs; if (t.inside(x, z) && t._castCell(t.index(x, z))) inn++; }
    if (inn >= r.cells.length * 0.5) bad.push(r);
  }
  if (!bad.length) return 0;
  for (const r of bad) O.remove(r.id);
  // the inside of each formwork they lay on: one body of cells (enclosed or in a cast zone), its surface level
  const seen = new Uint8Array(t.conc.length);
  for (const r of bad) {
    const s0 = t.index(r.x, r.z); if (seen[s0] || !t._castCell(s0)) continue;
    const list = [], st = [s0]; seen[s0] = 1;
    while (st.length) { const i = st.pop(); list.push(i); const ix = i % nx, iz = (i / nx) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx > t.rx || jz > t.rz) continue; const j = jz * nx + jx; if (seen[j] || t.wall[j] || !t._castCell(j)) continue; seen[j] = 1; st.push(j); } }
    const tops = list.filter((i) => t.conc[i] > 1e-6).map((i) => t.nat[i] + t.loose[i] + t.conc[i]).sort((a, b) => a - b), times = list.filter((i) => t.conc[i] > 1e-6).map((i) => t.cTime[i]).sort((a, b) => a - b);
    if (tops.length < 10) continue;
    const lvl = tops[tops.length >> 1], tm = times[times.length >> 1];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const i of list) { const h = t.nat[i] + t.loose[i] + t.conc[i]; if (h < lvl - MM(5)) { if (t.conc[i] <= 1e-6) { t.cBase[i] = 0; t.cSm[i] = 0.5; t.cY[i] = 0; } t.conc[i] += lvl - h; t.cTime[i] = tm; t.cSpill[i] = 0; } else if (t.cSpill[i]) t.cSpill[i] = 0;
      const ix = i % nx, iz = (i / nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); }
    t._concTouch(x0, z0, x1, z1); t._touch(x0, z0, x1, z1);
  }
  return bad.length;
}

// the lump on the ground under (x, z) — within pad of its cells (model units) — or null
export function lumpAt(app, x, z, pad = 0) {
  let best = null, bd = Infinity;
  for (const r of app.objects.all('lump')) {
    if (r.at && r.at !== 'ground') continue;
    const C = MM(r.cell || 30), cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), dx = x - r.x, dz = z - r.z, lx = (dx * cs - dz * sn) / S, lz = (dx * sn + dz * cs) / S;
    for (const c of r.cells) { const d = Math.max(Math.abs(c[0] - lx), Math.abs(c[1] - lz)) * S - C / 2; if (d < bd) { bd = d; best = r; } }
  }
  return bd <= pad ? best : null;
}

// a crowbar's lever under its edge (the realist, 386): one piece 0,2–0,36 m comes off where the bar is, along a crack across the lump (a
// little wavering), the rest stays one lump (or as many as it falls into); the broken faces marked as `breakLump` marks them → new ids
// (o.R: how far from the bar it breaks, mm; o.pick(x, z): which of it comes off, given by the caller — a bucket's mouth; o.flat: what comes off
// is not left askew). `leverOff.off` — what came off (the whole of a small lump: itself), the rest of the ids stay where they lay
export function leverOff(app, id, at, rnd = Math.random, o = {}) {
  leverOff.off = []; leverOff.on = true; try { return _lever(app, id, at, rnd, o); } finally { leverOff.on = false; }
}
function _lever(app, id, at, rnd, o) {
  const O = app.objects, r = O.get(id); if (!r) return [];
  const C = r.cell || 30, cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), dx = at.x - r.x, dz = at.z - r.z, H = [(dx * cs - dz * sn) / S, (dx * sn + dz * cs) / S];
  const X0 = r.cells[0][0], Z0 = r.cells[0][1], key = (c) => Math.round((c[0] - X0) / C) + ',' + Math.round((c[1] - Z0) / C);
  const near = new Set(); if (o.pick) { for (const c of r.cells) if (o.pick(r.x + MM(c[0]) * cs + MM(c[1]) * sn, r.z - MM(c[0]) * sn + MM(c[1]) * cs)) near.add(key(c)); }
  else {
    // (it breaks across, along a broken line of 2–4 nearly straight runs, its two sides aslant — not round the bar's point like a bitten biscuit;
    // no piece over 10 l (25 kg): what one man lifts — the realist, 427)
    let mx = 0, mz = 0, n = 0, h = 0; for (const c of r.cells) if (Math.hypot(c[0] - H[0], c[1] - H[1]) < 400) { mx += c[0]; mz += c[1]; h += c[2]; n++; }
    mx = mx / Math.max(1, n) - H[0]; mz = mz / Math.max(1, n) - H[1]; h = h / Math.max(1, n) || 60; let l = Math.hypot(mx, mz); if (l < 5) { mx = 1; mz = 0; l = 1; } mx /= l; mz /= l;
    const deep = o.R ? o.R * 1.5 : 200 + rnd() * (h > 100 ? 100 : 160); let wide = o.R ? o.R * 2 : 250 + rnd() * 200; wide = Math.max(150, Math.min(wide, 9.5e6 / (deep * h)));
    const runs = 2 + Math.floor(rnd() * 3), kn = Array.from({ length: runs + 1 }, () => (rnd() - 0.5) * Math.min(60, wide * 0.2)), sl = [Math.tan(0.1 + rnd() * 0.2), Math.tan(0.1 + rnd() * 0.2)];
    for (const c of r.cells) { const x = c[0] - H[0], z = c[1] - H[1], s = x * mx + z * mz, a = -x * mz + z * mx, k = Math.max(0, Math.min(runs - 1e-6, (a / wide + 0.5) * runs)), i = Math.floor(k), line = kn[i] + (kn[i + 1] - kn[i]) * (k - i);
      if (s > -deep * 0.6 && s <= deep + line && a >= -wide / 2 + Math.max(0, s) * sl[0] * 0.5 && a <= wide / 2 - Math.max(0, s) * sl[1] * 0.5) near.add(key(c)); }
    { let v = 0; for (const c of r.cells) if (near.has(key(c))) v += c[2]; v *= C * C / 1e6; if (v > 10.5) { const L = r.cells.filter((c) => near.has(key(c))).sort((p, q) => (q[0] - H[0]) * mx + (q[1] - H[1]) * mz - (p[0] - H[0]) * mx - (p[1] - H[1]) * mz); for (const c of L) { if (v <= 10.5) break; near.delete(key(c)); v -= c[2] * C * C / 1e6; } } }
  }
  // (no crumbs of a cell or two along the line: they stay on the side they are nearer to)
  { const by = new Map(r.cells.map((c) => [key(c), c])), seen = new Set(), parts = []; for (const k0 of by.keys()) { if (seen.has(k0)) continue; const side = near.has(k0), list = [], st = [k0]; seen.add(k0); while (st.length) { const k = st.pop(), [a, b] = k.split(',').map(Number); list.push(k); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (a + u) + ',' + (b + v); if (by.has(q) && !seen.has(q) && near.has(q) === side) { seen.add(q); st.push(q); } } } parts.push([side, list]); }
    if (parts.length > 2) for (const [side, list] of parts) if (list.length < 6 && list.length < r.cells.length / 3) for (const k of list) side ? near.delete(k) : near.add(k); }
  if (!near.size) return [];
  if (near.size === r.cells.length) { leverOff.off = [id]; return [id]; }
  const byKey = new Map(r.cells.map((c) => [key(c), c])), seen = new Set(), comps = [];
  for (const c of r.cells) { const k0 = key(c); if (seen.has(k0)) continue; const inA = near.has(k0), list = [], st = [c]; seen.add(k0);
    while (st.length) { const q = st.pop(); list.push(q); const [a, b] = key(q).split(',').map(Number); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = (a + u) + ',' + (b + v), n = byKey.get(kk); if (n && !seen.has(kk) && near.has(kk) === inA) { seen.add(kk); st.push(n); } } }
    comps.push(list); }
  const ids = [], bits = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
  O.remove(id);
  for (const list of comps) {
    const mx = list.reduce((a, c) => a + c[0], 0) / list.length, mz = list.reduce((a, c) => a + c[1], 0) / list.length, inL = new Set(list.map(key));
    const cells = list.map((c) => { const [a, b] = key(c).split(',').map(Number); let m = c[4] === 1 ? 15 : (c[4] || 0) & 15; for (const [u, v, bit] of bits) { const kk = (a + u) + ',' + (b + v); if (byKey.has(kk) && !inL.has(kk)) m |= bit; } return [Math.round(c[0] - mx), Math.round(c[1] - mz), c[2], c[3] || 0, m ? m | 16 : 0]; });
    const wx = r.x + MM(mx) * cs + MM(mz) * sn, wz = r.z - MM(mx) * sn + MM(mz) * cs, rec = { type: 'lump', x: +wx.toFixed(6), z: +wz.toFixed(6), y: r.y, yaw: r.yaw || 0, cells, cell: C, at: 'ground' };
    if (r.poured != null) rec.poured = r.poured;
    const off = near.has(key(list[0])) || list.length * C * C < 4000;   // (and a crumb of the rest, under 0,004 m²: with it)
    if (off && !o.flat) rec.tilt = [+((rnd() - 0.5) * 0.06).toFixed(4), +((rnd() - 0.5) * 0.06).toFixed(4)];   // (the piece levered up and dropped: a little askew)
    const nid = O.add(rec).id; ids.push(nid); if (off) leverOff.off.push(nid);
  }
  return ids;
}
// the point of its edge nearest (x, z) — where a bar or a blade gets under it (not in its middle: it rings there)
// `free(x, z)` — is a point 80 mm out from it open ground: such an edge first (a bar goes in there), any other only when none is near
export function edgeNear(r, x, z, free = null) {
  const C = r.cell || 30, cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), X0 = r.cells[0][0], Z0 = r.cells[0][1], kk = (a, b) => a * 8192 + b, set = new Set(r.cells.map((c) => kk(Math.round((c[0] - X0) / C), Math.round((c[1] - Z0) / C))));
  let best = null, bd = Infinity;
  for (const c of r.cells) { const a = Math.round((c[0] - X0) / C), b = Math.round((c[1] - Z0) / C); if (set.has(kk(a + 1, b)) && set.has(kk(a - 1, b)) && set.has(kk(a, b + 1)) && set.has(kk(a, b - 1))) continue;
    const wx = r.x + MM(c[0]) * cs + MM(c[1]) * sn, wz = r.z - MM(c[0]) * sn + MM(c[1]) * cs, d = Math.hypot(wx - x, wz - z); if (d >= bd) continue;
    let ok = true, ox = 0, oz = 0;
    if (free) { ok = false; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (set.has(kk(a + u, b + v))) continue; const gx = u * cs + v * sn, gz = -u * sn + v * cs; if (free(wx + gx * MM(C / 2 + 80), wz + gz * MM(C / 2 + 80))) { ok = true; ox = gx; oz = gz; break; } } }
    const e = d + (ok ? 0 : MM(600)); if (e < bd) { bd = e; best = { x: wx + ox * MM(C / 2), z: wz + oz * MM(C / 2), d, h: c[2], free: ok }; } }
  return best;
}

// its size: r — the farthest of it from its middle (model units), h — its thickest, vol (m³), area (m²)
// how high its underside is over its origin (it lay on uneven ground, its cells' undersides follow it): laid on steel or a blade, that is what
// rests on it, not the origin (it hung 70 mm over the shovel — 427)
export function lumpBase(r) { let b = Infinity; for (const c of r.cells) b = Math.min(b, c[3] || 0); return Number.isFinite(b) ? MM(b) : 0; }
export function lumpSize(r) {
  const c = MM(r.cell || 30) / 2, a = Math.pow((r.cell || 30) / 1000, 2); let r2 = 0, h = 0, v = 0;
  for (const [dx, dz, hh] of r.cells) { r2 = Math.max(r2, Math.hypot(MM(dx), MM(dz)) + c); h = Math.max(h, MM(hh)); v += hh / 1000 * a; }
  return { r: r2, h, vol: v, area: r.cells.length * a };
}

// its extent along a world direction (ux, uz), model units — across a bucket's mouth, along it (the realist: what passes the mouth is
// measured in the bucket's axes, not by the farthest corner)
export function lumpExtent(r, ux, uz) {
  const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), c = MM(r.cell || 30); let lo = Infinity, hi = -Infinity;
  for (const [dx, dz] of r.cells) { const X = MM(dx) * cs + MM(dz) * sn, Z = -MM(dx) * sn + MM(dz) * cs, d = X * ux + Z * uz; lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return hi - lo + c;
}
// its mean thickness (model units) — what it breaks by
export function lumpThick(r) { let s = 0; for (const c of r.cells) s += c[2]; return MM(s / Math.max(1, r.cells.length)); }
// how long a bucket must bear on it before it cracks (s): 25 mm 0,1 s, 150 mm 0,7 s, thicker ~h² (250 mm ~1,9 s: 2–3 bearings) — the realist
// («green» concrete — set but young, under ~2 cure times (10 min of the game): it breaks with no bearing, in smaller pieces — the realist, 386)
export function green(r, clock) { return r.poured != null && clock != null && (clock - r.poured) / CONCRETE.cure < 2; }
export function pressNeed(r, clock) { const h = lumpThick(r) * MODEL_SCALE, k = green(r, clock) ? 0.15 : 1; return k * (h <= 0.15 ? 0.1 + 0.6 * Math.max(0, h - 0.025) / 0.125 : Math.min(3.5, 0.7 * (h / 0.15) ** 2)); }
// the size its pieces break to: 3–6 of its thicknesses (4,5 h), not under 80 mm, none wider than what the bucket takes
export function chipR(r, w, clock) { const R = Math.max(MM(80), Math.min(2.5 * lumpThick(r), w * 0.45)); return green(r, clock) ? Math.max(MM(50), R * 0.5) : R; }   // (a radius: the pieces come out ~2 of it across — 3–6 thicknesses)

// it breaks where it is hit (the realist, 2026-11-24): from the point `at` (world) 3–5 nearly straight cracks run out; what is within
// 3–6 of its thicknesses of it comes off in wedges between them, the rest stays one slab (one through-crack across it now and then);
// the broken faces marked (a cell's 5th: 1 — drawn full height, light, `_geo`); 5–15 % of what comes off is crumbs (crushed grit that
// stays on the ground — the particles carry it); the pieces part 5–30 mm from the blow, the wedges tilted 3–10°; dust low and short.
// → the new ids (the old one gone); `breakLump.last` — { crumbs (m³), before, after (m³) } for the tests
export function breakLump(app, id, maxR, rnd = Math.random, at = null) {
  const O = app.objects, r = O.get(id); if (!r) return [];
  const C = r.cell || 30, A = Math.pow(C / 1000, 2), cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0);
  const vol0 = r.cells.reduce((a, c) => a + c[2] / 1000 * A, 0), hMean = r.cells.reduce((a, c) => a + c[2], 0) / r.cells.length;
  // (the blow in its own frame, mm; none given — its middle)
  let H = [0, 0];
  if (at) { const dx = at.x - r.x, dz = at.z - r.z; H = [(dx * cs - dz * sn) / S, (dx * sn + dz * cs) / S]; }
  { let bd = Infinity, bc = null; for (const c of r.cells) { const d = Math.hypot(c[0] - H[0], c[1] - H[1]); if (d < bd) bd = d, bc = c; } if (bd > C * 2) H = [bc[0], bc[1]]; }
  // (mm: the wedges' reach — 1–2 radii of relative stiffness of a slab on the ground, l = (E h³ / 12(1 − ν²) k)^¼ (E 30 GPa, ν 0,2, k 50 MN/m³):
  // 150 mm ≈ 0,65 m, 30 mm ≈ 0,19 m; on a narrow slab they run out to its edges — the realist. A wedge wider than the bucket is split after)
  const lRel = Math.pow(30e9 * Math.pow(hMean / 1000, 3) / (12 * 0.96 * 5e7), 0.25) * 1000, Rc = Math.max(80, lRel * 1.1);
  const nRay = 3 + Math.floor(rnd() * 3), a0 = rnd() * Math.PI * 2, rays = [];
  for (let k = 0; k < nRay; k++) rays.push(a0 + (k + 0.25 + rnd() * 0.5) * Math.PI * 2 / nRay);
  const wob = rnd() * 10, reach = rays.map(() => 0.9 + rnd() * 0.8);
  const sector = (c) => {   // (which wedge: between which rays its bearing lies — the cracks nearly straight, a little wavering)
    const d = Math.hypot(c[0] - H[0], c[1] - H[1]), ang = Math.atan2(c[1] - H[1], c[0] - H[0]) + Math.sin(d * 0.012 + wob) * 0.05;
    let best = nRay - 1; for (let k = 0; k < nRay; k++) { const lo = rays[k], hi = rays[(k + 1) % nRay] + (k + 1 === nRay ? Math.PI * 2 : 0); let a = ang; while (a < lo) a += Math.PI * 2; if (a < hi) { best = k; break; } }
    return best;
  };
  // (its cells' keys counted from its first cell: its cells lie half a cell off the round millimetres — rounded alone, neighbours merged)
  const X0 = r.cells[0][0], Z0 = r.cells[0][1], group = new Map(), key = (c) => Math.round((c[0] - X0) / C) + ',' + Math.round((c[1] - Z0) / C);
  const through = rnd() < 0.5 ? Math.floor(rnd() * nRay) : -1;
  for (const c of r.cells) {
    const d = Math.hypot(c[0] - H[0], c[1] - H[1]), k = sector(c), lim = Rc * (reach[k] + 0.12 * Math.sin(Math.atan2(c[1] - H[1], c[0] - H[0]) * 3 + wob));
    if (d <= lim) group.set(key(c), 'w' + k);
    else if (through >= 0) { const ra = rays[through], side = Math.cos(ra) * (c[1] - H[1]) - Math.sin(ra) * (c[0] - H[0]) + Math.sin(d * 0.01 + wob) * 15; group.set(key(c), side > 0 ? 'rA' : 'rB'); }
    else group.set(key(c), 'r');
  }
  // (the pieces: each group's connected parts)
  const byKey = new Map(r.cells.map((c) => [key(c), c])), seen = new Set(), comps = [];
  for (const c of r.cells) {
    const k0 = key(c); if (seen.has(k0)) continue;
    const g = group.get(k0), list = [], st = [c]; seen.add(k0);
    while (st.length) { const q = st.pop(); list.push(q); const [a, b] = key(q).split(',').map(Number); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = (a + u) + ',' + (b + v), n = byKey.get(kk); if (n && !seen.has(kk) && group.get(kk) === g) { seen.add(kk); st.push(n); } } }
    comps.push({ g, list, rest: g[0] === 'r' });
  }
  // (a wedge still wider than the bucket takes: split again, unevenly)
  const pieces = [];
  // (a wedge wider than the bucket takes: cut into pieces ~2 maxR across — seeds spread over it (each the farthest from the others),
  // each cell to its nearest, the cut wavering; not halved at random — that left slivers)
  const split = (cells, rest, depth = 0) => {
    const mx = cells.reduce((a, c) => a + c[0], 0) / cells.length, mz = cells.reduce((a, c) => a + c[1], 0) / cells.length;
    const rr = Math.max(...cells.map((c) => Math.hypot(c[0] - mx, c[1] - mz))) + C / 2, mR = maxR / S;
    if (rest || rr <= mR * 1.15 || cells.length <= 12 || depth >= 3) { pieces.push({ g: cells, mx, mz, rest }); return; }
    const k = Math.max(2, Math.min(24, Math.round(cells.length * C * C / (Math.PI * mR * mR * 0.8)))), seeds = [cells[Math.floor(rnd() * cells.length)]];
    while (seeds.length < k) { let best = null, bd = -1; for (let q = 0; q < cells.length; q += 3) { const c = cells[q]; let d = Infinity; for (const s0 of seeds) d = Math.min(d, Math.hypot(c[0] - s0[0], c[1] - s0[1])); d *= 0.85 + 0.3 * rnd(); if (d > bd) bd = d, best = c; } seeds.push(best); }
    const grp = seeds.map(() => []);
    for (const c of cells) { let bi = 0, bd = Infinity; for (let n = 0; n < k; n++) { const d = Math.hypot(c[0] - seeds[n][0], c[1] - seeds[n][1]) + Math.sin(c[0] * 0.017 + c[1] * 0.011 + n * 2.3) * 18; if (d < bd) bd = d, bi = n; } grp[bi].push(c); }
    for (const g of grp) if (g.length) split(g, false, depth + 1);
  };
  for (const p of comps) split(p.list, p.rest);
  // (its broken faces: a cell whose neighbour went to another piece)
  const pieceOf = new Map(); pieces.forEach((p, n) => { for (const c of p.g) pieceOf.set(key(c), n); });
  const crack = [];
  // (c[4]: which of its sides are broken — bits 1 −z, 2 +x, 4 +z, 8 −x; its poured sides stay as they were)
  for (const p of pieces) for (const c of p.g) { const [a, b] = key(c).split(',').map(Number), n0 = pieceOf.get(key(c)); let br = c[4] === 1 ? 31 : (c[4] || 0); for (const [u, v, bit] of [[1, 0, 2], [-1, 0, 8], [0, 1, 4], [0, -1, 1]]) { const n = pieceOf.get((a + u) + ',' + (b + v)); if (n != null && n !== n0) { br |= bit | 16; if (n > n0) crack.push({ c, u, v }); } } c[4] = br; }   // (16: the sides' format — a bare 1 is an old record's «broken»)
  // (crumbs: off what came off — 10–15 % of a thin one, 5 % of a thick; specks under 0,01 m² crumble whole)
  const frac = hMean < 50 ? 0.12 : 0.06; let crumbs = 0;
  const cosY = Math.cos(r.yaw || 0), sinY = Math.sin(r.yaw || 0), wx = (dx, dz) => r.x + MM(dx) * cosY + MM(dz) * sinY, wz = (dx, dz) => r.z - MM(dx) * sinY + MM(dz) * cosY;
  O.remove(id);
  const ids = [], pieceKept = [];
  for (const p of pieces) {
    const vol = p.g.reduce((a, c) => a + c[2] / 1000 * A, 0);
    // (a speck, or a sliver one or two cells wide — it crumbles: such a thin strip of concrete does not hold together)
    const ex = (f) => { let lo = Infinity, hi = -Infinity; for (const c of p.g) { const v = f(c); lo = Math.min(lo, v); hi = Math.max(hi, v); } return (hi - lo) / C + 1; };
    if (p.g.length * A < 0.007 || Math.min(ex((c) => c[0]), ex((c) => c[1]), ex((c) => c[0] + c[1]) / 1.41, ex((c) => c[0] - c[1]) / 1.41) < 2.5) { crumbs += vol; continue; }
    let k = 1; if (!p.rest) { k = 1 - frac; crumbs += vol * frac; }
    const bmin = Math.min(...p.g.map((c) => c[3] || 0));
    // (parted from the blow 5–30 mm — the slab left 0–5; the wedges tilted 3–10° about a level axis)
    const ox = p.mx - H[0], oz = p.mz - H[1], ol = Math.hypot(ox, oz) || 1, gap = rnd() * 3,   /* (borne on from above, a slab on the ground hardly parts sideways: its gaps open from the wedges' tilt — the realist) */ mx = p.mx + ox / ol * gap, mz = p.mz + oz / ol * gap;
    // (a wedge sinks with its point toward the blow — the ground pressed there: a funnel, 2–6°; the realist)
    const tl = p.rest ? 0 : (2 + rnd() * 4) * Math.PI / 180, hx = -ox / ol, hz = -oz / ol, tdx = hx * cosY + hz * sinY, tdz = -hx * sinY + hz * cosY;
    const rec = { type: 'lump', x: +wx(mx, mz).toFixed(6), z: +wz(mx, mz).toFixed(6), y: +((r.y ?? 0) + MM(bmin)).toFixed(6), yaw: r.yaw || 0,
      cells: p.g.map((c) => [Math.round(c[0] - p.mx), Math.round(c[1] - p.mz), Math.max(1, Math.round(c[2] * k)), (c[3] || 0) - bmin, c[4] || 0]), cell: C, at: 'ground' };
    if (r.poured != null) rec.poured = r.poured;
    if (tl) rec.tilt = [+(tdz * tl).toFixed(4), +(-tdx * tl).toFixed(4)];   // (about x: +z side down; about z: +x side up — the side toward the blow down)
    ids.push(O.add(rec).id); pieceKept.push(...p.g);
  }
  // (the crumbs — the realist, 439: not a round heap a grain with a white stone on top. Their volume is laid thin over the ground the slab lay on —
  // in the cracks and where a sliver crumbled whole first, never over its top: what a bucket takes up after; what is seen of them — grains strewn
  // along the cracks, thick at the break itself and thin 50 mm off it, on the pieces and beside them, of the concrete's own grey)
  const P = app.particles, t = app.terrain, top = (r.y ?? 0);
  if (t && crumbs > 0) {
    const near = new Set(crack.map((q) => key(q.c))), kept = new Set(pieceKept), all = new Set(r.cells.map(key)), rim = (c) => { const [a, b] = key(c).split(',').map(Number); return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => !all.has((a + u) + ',' + (b + v))); };
    const L = r.cells.map((c) => { const x = wx(c[0], c[1]), z = wz(c[0], c[1]), i = t.inside(x, z) ? t.index(x, z) : -1; return { c, i: i >= 0 && t.stop?.[i] !== 1 ? i : -1, lim: c[2] / 1000 * A * (kept.has(c) ? 0.4 : 0.6), w: 0 }; }).filter((q) => q.i >= 0); let sum = 0;
    // (thinner than ~20 mm the soil shows red through it; at the slab's rim none — a few millimetres there read as paint on the soil)
    for (const pass of [(c) => !kept.has(c), (c) => near.has(key(c)), (c) => kept.has(c) && !rim(c), () => true]) { const l = L.filter((q) => pass(q.c)), room = l.reduce((a, q) => a + q.lim - q.w, 0), f = room > 0 ? Math.min(1, (crumbs - sum) / room) : 0; if (f > 1e-9) for (const q of l) { const d = (q.lim - q.w) * f; q.w += d; sum += d; } }
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    for (const q of L) { if (!(q.w > 0)) continue; const ix = q.i % t.nx, iz = (q.i - ix) / t.nx; t._push(q.i, q.w / MODEL_SCALE ** 3 / t.cellArea, M_G5); x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); }
    if (x1 >= 0) t._touch(x0, z0, x1, z1); if (crumbs - sum > 1e-9) t.deposit(r.x, r.z, (crumbs - sum) / MODEL_SCALE ** 3, MM(300), 0, M_G5);
  }
  if (P && crumbs > 0 && r.cells.length) {
    const gone = r.cells.filter((c) => !pieceKept.includes(c)), nG = Math.min(240, gone.length * 14), n = Math.max(60, Math.min(600 - nG, Math.round(crack.length * C / 1000 * 110)));
    // (thicker at the blow and where cracks meet, thinner along a quiet stretch)
    const W = crack.map(({ c }) => (0.5 + rnd()) * (Math.hypot(c[0] - H[0], c[1] - H[1]) < 120 ? 2.5 : 1) * (crack.filter((q) => Math.abs(q.c[0] - c[0]) + Math.abs(q.c[1] - c[1]) < C * 1.5).length > 4 ? 2 : 1)), sW = W.reduce((a, b) => a + b, 0);
    for (let q = 0; q < nG + n; q++) {
      let c, dx, dz, d; const u = rnd();
      if (q < nG) { c = gone[q % gone.length]; dx = (rnd() - 0.5) * C; dz = (rnd() - 0.5) * C; d = 6 + Math.pow(u, 1.4) * 14; }
      else if (crack.length) {
        let e = rnd() * sW, k = 0; while (k < W.length - 1 && (e -= W[k]) > 0) k++; const { c: cc, u: a, v: b } = crack[k], f = rnd(), off = (f < 0.6 ? f / 0.6 * 25 : f < 0.85 ? 25 + (f - 0.6) / 0.25 * 25 : 50 + (f - 0.85) / 0.15 * 40) * (rnd() < 0.5 ? -1 : 1), al = (rnd() - 0.5) * C;
        c = cc; dx = a * (C / 2 + off) + b * al; dz = b * (C / 2 + off) + a * al; d = u < 0.6 ? 4 + u / 0.6 * 4 : u < 0.95 ? 8 + (u - 0.6) / 0.35 * 7 : 15 + (u - 0.95) / 0.05 * 10;
      } else { c = r.cells[Math.floor(rnd() * r.cells.length)]; dx = (rnd() - 0.5) * C; dz = (rnd() - 0.5) * C; d = 4 + u * 11; }
      const k = 0.7 + rnd() * 0.4, w = rnd();
      P.grain(new THREE.Vector3(wx(c[0] + dx, c[1] + dz), top + MM((c[3] || 0) + c[2] + 15 + rnd() * 45), wz(c[0] + dx, c[1] + dz)), new THREE.Vector3((rnd() - 0.5) * MM(60), MM(rnd() * 250), (rnd() - 0.5) * MM(60)), MM(d / 2), [0.285 * k, (0.268 - 0.008 * w) * k, (0.236 - 0.018 * w) * k], M_G5, id);
    }
  }
  // (dust: a little, low, a second at most — concrete on damp ground hardly dusts)
  const D = app.machineTool?.puffs; if (D) for (let q = 0; q < 5; q++) { const c = crack[Math.floor(rnd() * Math.max(1, crack.length))]?.c || r.cells[0]; D.emit('chip', new THREE.Vector3(wx(c[0], c[1]), top + MM(c[2] + 60), wz(c[0], c[1])), new THREE.Vector3((rnd() - 0.5) * MM(400), 0, (rnd() - 0.5) * MM(400)), 0.6); }
  const after = ids.reduce((a, i) => a + O.get(i).cells.reduce((b, c) => b + c[2] / 1000 * A, 0), 0);
  breakLump.last = { crumbs, before: vol0, after, pieces: ids.length };
  { const p = at ? new THREE.Vector3(at.x, top, at.z) : new THREE.Vector3(r.x, top, r.z); app.sfx?.play?.('stone', { at: p, vol: 0.8 }); app.sfx?.play?.('metal_hit', { at: p, vol: 0.35 }); app.sfx?.play?.('debris', { at: p, vol: 0.45 }); }   // (the dry crack at the blow, the bits settling)
  return ids;
}

let _mat = null;
// (a fresh break shows its aggregate: broken stones 5–20 mm, darker and warmer than the cement, 35–45 % of it, and the pits of those
// that fell out — drawn in the shader on the broken faces (their vertex colour over 1,1 marks them), not in the mesh: the realist)
const mat = () => {
  if (_mat) return _mat;
  const m = mortarPhoto(new THREE.MeshStandardMaterial({ color: CONCRETE.color, roughness: 0.93, vertexColors: true }), { tile: 1.23, k: 1.0, tint: 0.3 });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFace;\nvarying vec2 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;');
    // (on a break the photo's own light and relief are held down: there its stones show)
    sh.fragmentShader = sh.fragmentShader.replace('mix(1.0, d, uMortK)', 'mix(1.0, d, uMortK * (vColor.r > 1.1 ? 0.35 : 1.0))').replace('vec4(wp, 0.0)).xyz * 0.9', 'vec4(wp, 0.0)).xyz * (vColor.r > 1.1 ? 0.3 : 0.9)')
      .replace('#include <common>', `#include <common>
        varying vec2 vFace;
        vec2 lhash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
        // (the stones on a break: x — inside one (0…1 to its middle), y — a pit of one that fell out)
        vec2 lStones(vec2 p) { vec2 ip = floor(p), fp = fract(p); float st = 0.0, pit = 0.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), h = lhash(ip + g), c = g + 0.2 + 0.6 * h - fp;
            float rad = 0.22 + 0.22 * fract(h.x * 7.3), d = length(c * vec2(1.0, 0.8 + 0.4 * h.y)), in_ = 1.0 - smoothstep(rad * 0.85, rad, d);
            if (h.y < 0.8) st = max(st, in_ * (1.0 - d / rad)); else if (h.y > 0.94) pit = max(pit, in_); }
          return vec2(st, pit); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_COLOR
        if (vColor.r > 1.1) { vec2 q = vFace * ${(MODEL_SCALE / 0.016).toFixed(1)};   // (a cell ~16 mm: stones 5–20 mm)
          vec2 s = lStones(q) + 0.5 * lStones(q * 2.3 + 7.1);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.6, 0.52), clamp(s.x * 3.0, 0.0, 1.0));
          diffuseColor.rgb *= 1.0 - 0.35 * clamp(s.y, 0.0, 1.0); }
        #endif`);
  };
  m.customProgramCacheKey = () => 'lumpBreak2';
  return (_mat = m);
};

// a lump's outline in plan (the owner, 438: «край ступенчатый, пиксельный»). Its record stays cells of 31 mm — what the bucket, the bar and the
// volume go by; only the line drawn round them is another: the stairs run into a line (Taubin's smoothing: they go, the lump does not shrink),
// then the edge's own unevenness — a poured rim rounded, in shallow tongues ± 4 mm; a broken one nearly straight, with bits 1–5 mm chipped off it
// (inward only: two pieces of one slab do not run into each other). cells: Map 'a,b' → [h, b, broken sides]; V: its corners — each gets ox, oz (in
// cells). → (v0, v1) => the points between two corners of the rim, [[x, z], …] in cells
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const SUB = 3, REACH = 0.7, NB4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
function outline(cells, V, C, corners) {
  const L = [], all = [], K = (a, b) => a + ',' + b, XZ = new Map(), xz = (k) => { let q = XZ.get(k); if (!q) XZ.set(k, q = k.split(',').map(Number)); return q; };
  for (const v of V.values()) { v.ox = v.oz = 0; v.to = v.from = null; v.neck = false; v.long = null; }
  // (the rim walked round: from each corner to the next)
  for (const k of cells.keys()) { const [a, b] = xz(k), brk = cells.get(k)[2], bits = brk === 1 ? 15 : brk & 15, c = corners.get(k).map((q) => V.get(q)); c.open = [false, false, false, false]; all.push(c);
    SIDES.forEach(([u, w], e) => { if (cells.has(K(a + u, b + w))) return; c.open[e] = true; const p = c[e], n = c[(e + 1) % 4]; if (p.to) p.neck = true; if (n.from) n.neck = true; p.to = n; n.from = p; p.toB = !!(bits & [1, 2, 4, 8][e]); L.push(p); }); }
  for (const [k, v] of V) { const [a, b] = xz(k); v.a = a; v.c = b; }
  const edge = all.filter((c) => c.some((v) => v.to));
  const R = L.filter((v) => !v.neck), X = (v) => v.a + v.ox, Z = (v) => v.c + v.oz, lim = (v) => Math.max(-REACH, Math.min(REACH, v));
  const pass = (list, l) => { const m = list.map((v) => [v, v.ox + l * ((X(v.from) + X(v.to)) / 2 - X(v)), v.oz + l * ((Z(v.from) + Z(v.to)) / 2 - Z(v))]); for (const [v, x, z] of m) { v.ox = lim(x); v.oz = lim(z); } };
  // (a rim of a cell or two, 12 corners at most: twice — more of it draws it in to a point)
  for (const v of R) if (v.long == null) { let q = v, n = 0; do { q = q.to; n++; } while (q !== v && n < 13); const long = n > 12; q = v; n = 0; do { q.long = long; q = q.to; n++; } while (q !== v && n < 13); }
  { const big = R.filter((v) => v.long); for (let p = 0; p < 40; p++) { const l = p < 2 ? R : big; pass(l, 0.55); pass(l, -0.58); } }
  // (a small piece would draw in to a point: each rim's own area given back to it, about its middle)
  { const seen = new Set(); for (const v of R) { if (seen.has(v)) continue; const l = []; let q = v, neck = false; do { l.push(q); seen.add(q); neck ||= q.neck; q = q.to; } while (q !== v && !neck && l.length < 80); if (neck || q !== v) continue;
      const ar = (x, z) => Math.abs(l.reduce((a, w) => a + x(w) * z(w.to) - x(w.to) * z(w), 0)) / 2, k = Math.sqrt(ar((w) => w.a, (w) => w.c) / Math.max(0.05, ar(X, Z))), cx = l.reduce((a, w) => a + X(w), 0) / l.length, cz = l.reduce((a, w) => a + Z(w), 0) / l.length; for (const w of l) { w.ox = lim(cx + (X(w) - cx) * k - w.a); w.oz = lim(cz + (Z(w) - cz) * k - w.c); } } }
  // (its unevenness, out along the edge's normal; x, z in cells)
  const rough = (x, z, br) => { const X1 = x * C, Z1 = z * C; return br ? -5 * Math.pow(Math.abs(noise(X1 / 13, Z1 / 13) * 2 - 1), 1.3) / C : ((noise(X1 / 46 + 9, Z1 / 46) - 0.5) * 9 + (noise(X1 / 15, Z1 / 15 + 5) - 0.5) * 3) / C; };
  for (const [v, x, z] of R.map((v) => { const dx = X(v.to) - X(v.from), dz = Z(v.to) - Z(v.from), l = Math.hypot(dx, dz) || 1, r = rough(X(v), Z(v), v.toB && v.from.toB); return [v, dz / l * r, -dx / l * r]; })) { v.ox = lim(v.ox + x); v.oz = lim(v.oz + z); }
  const between = (p, n) => {
    const P = [X(p), Z(p)], N = [X(n), Z(n)], br = p.toB, dx = N[0] - P[0], dz = N[1] - P[1], l = Math.hypot(dx, dz) || 1, out = [];
    // (a poured rim bends round through its corners — Catmull–Rom; a broken one goes straight from one to the next)
    const A = p.neck || br || p.from.neck ? null : [X(p.from), Z(p.from)], D = n.neck || br || n.to.neck ? null : [X(n.to), Z(n.to)], cr = (i, t) => { const a = A ? A[i] : 2 * P[i] - N[i], d = D ? D[i] : 2 * N[i] - P[i]; return 0.5 * (2 * P[i] + (N[i] - a) * t + (2 * a - 5 * P[i] + 4 * N[i] - d) * t * t + (3 * P[i] - a - 3 * N[i] + d) * t * t * t); };
    for (let j = 1; j < SUB; j++) { const t = j / SUB, x = br ? P[0] + dx * t : cr(0, t), z = br ? P[1] + dz * t : cr(1, t), r = rough(x, z, br) * (br ? 0.8 : 0.4) * Math.sin(Math.PI * t); out.push([x + dz / l * r, z - dx / l * r]); }
    return out;
  };
  // (the corners inside it follow the rim — three passes; and no cell turned over by it: where one would be, its corners come back toward their places)
  // (only near the rim: three corners in — the middle of a big one is as it was)
  const near = new Map(); { let front = L; for (let p = 0; p < 3; p++) { const next = []; for (const v of front) for (const [u, w] of NB4) { const q = V.get(K(v.a + u, v.c + w)); if (q && !q.to && !near.has(q)) { near.set(q, null); next.push(q); } } front = next; }
    for (const v of near.keys()) near.set(v, NB4.map(([u, w]) => V.get(K(v.a + u, v.c + w)) || V.get(K(v.a + u, v.c + w) + ',1'))); for (let p = 0; p < 3; p++) { const m = []; for (const [v, n] of near) m.push(v, (n[0].ox + n[1].ox + n[2].ox + n[3].ox) / 4, (n[0].oz + n[1].oz + n[2].oz + n[3].oz) / 4); for (let i = 0; i < m.length; i += 3) { m[i].ox = m[i + 1]; m[i].oz = m[i + 2]; } } }
  let todo = edge; for (let p = 0; p < 8 && todo.length; p++) { const bad = todo.filter((q) => { const mx = (X(q[0]) + X(q[1]) + X(q[2]) + X(q[3])) / 4, mz = (Z(q[0]) + Z(q[1]) + Z(q[2]) + Z(q[3])) / 4, turn = (x, z, u, w) => (x - mx) * (w - mz) - (z - mz) * (u - mx) <= 0.004;
      for (let e = 0; e < 4; e++) { const m = q[e], n = q[(e + 1) % 4]; let x = X(m), z = Z(m); if (q.open[e]) for (const [u, w] of between(m, n)) { if (turn(x, z, u, w)) return true; x = u; z = w; } if (turn(x, z, X(n), Z(n))) return true; } return false; });
    if (!bad.length) break; for (const q of bad) for (const v of q) { v.ox *= 0.85; v.oz *= 0.85; } }   // (those beside it looked at again too: they share its corners)
  // (its underside there too: the cells' at the place the corner has come to, then run into a line along the rim — or the stairs come back as a saw
  // up and down where it hangs over a pit's crest; ≤ 20 mm, the corners inside following)
  const under = (x, z) => { const i = Math.floor(x - 0.5), j = Math.floor(z - 0.5), f = x - 0.5 - i, g = z - 0.5 - j; let s = 0, n = 0; for (const [u, w, q] of [[0, 0, (1 - f) * (1 - g)], [1, 0, f * (1 - g)], [0, 1, (1 - f) * g], [1, 1, f * g]]) { const c = cells.get(K(i + u, j + w)); if (c && q > 1e-6) { s += c[1] * q; n += q; } } return n > 0.02 ? s / n : null; };
  for (const v of V.values()) { v.b0 = v.b; v.db = 0; } for (const v of R) v.b = under(X(v), Z(v)) ?? v.b; for (const v of R) v.b1 = v.b;
  for (let p = 0; p < 20; p++) for (const l of [0.5, -0.53]) { const m = R.map((v) => v.b + l * ((v.from.b + v.to.b) / 2 - v.b)); R.forEach((v, i) => { v.b = Math.max(v.b1 - 20, Math.min(v.b1 + 20, m[i])); }); }
  for (let p = 0; p < 7; p++) { const m = R.map((v) => (v.b + (v.from.b + v.to.b) / 2) / 2); R.forEach((v, i) => { v.b = m[i]; }); }   // (the bends the limit left)
  for (const v of R) v.db = v.b - v.b0; for (let p = 0; p < 3; p++) { const m = [...near].map(([v, n]) => [v, (n[0].db + n[1].db + n[2].db + n[3].db) / 4]); for (const [v, d] of m) v.db = d; } for (const v of near.keys()) v.b = v.b0 + v.db;
  // (how far along its rim each corner lies, in cells — counted from where a break begins, if one does)
  { const seen = new Set(), S = (q) => { let l = 0, a = X(q), b = Z(q); for (const [x, z] of [...between(q, q.to), [X(q.to), Z(q.to)]]) { l += Math.hypot(x - a, z - b); a = x; b = z; } return l; }; for (const pass of [0, 1]) for (const v of R) { if (seen.has(v) || (!pass && !(v.toB && !v.from.toB))) continue; let q = v, s = 0; do { if (seen.has(q)) break; seen.add(q); q.s = s; s += S(q); q = q.to; } while (q !== v); } }
  return between;
}

// a piece's top by cells: the triangles that look up, each in every cell it touches → what is at a point of it: height, normal
function topGrid(g, C) {
  const P = g.attributes.position, I = g.index.array, M = new Map(); let R = 0;
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i], I[i + 1], I[i + 2]], ax = P.getX(a), az = P.getZ(a), bx = P.getX(b), bz = P.getZ(b), cx = P.getX(c), cz = P.getZ(c), D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (D > -1e-12) continue;   // (seen from above: turned this way)
    const t = [ax, az, P.getY(a), bx, bz, P.getY(b), cx, cz, P.getY(c), D]; R = Math.max(R, Math.hypot(ax, az), Math.hypot(bx, bz), Math.hypot(cx, cz));
    for (let u = Math.floor(Math.min(ax, bx, cx) / C); u <= Math.floor(Math.max(ax, bx, cx) / C); u++) for (let w = Math.floor(Math.min(az, bz, cz) / C); w <= Math.floor(Math.max(az, bz, cz) / C); w++) { const k = u * 4096 + w; let l = M.get(k); if (!l) M.set(k, l = []); l.push(t); }
  }
  return { M, C, R: R * 1.05 };
}
function topIn(T, x, z) {
  const l = T.M.get(Math.floor(x / T.C) * 4096 + Math.floor(z / T.C)); if (!l) return null; let best = null, y = -Infinity;
  for (const t of l) { const [ax, az, ay, bx, bz, by, cx, cz, cy, D] = t, u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, w = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D; if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue; const h = ay + (by - ay) * u + (cy - ay) * w; if (h > y) { y = h; best = t; } }
  if (!best) return null; const [ax, az, ay, bx, bz, by, cx, cz, cy] = best, n = new THREE.Vector3(bx - ax, by - ay, bz - az).cross(new THREE.Vector3(cx - ax, cy - ay, cz - az)).normalize(); return { y, n };
}

// the view: each lump a smooth dab — its top the cells' heights over its underside (the imprint), smoothed, its rim thinning out to
// 5–10 mm, its underside and rim soiled; lying in its imprint along the slope, falling, sliding; in a bucket (machineTool's `holds`);
// in the truck's body, sliding out as it tips
export class LumpView {
  constructor(app) {
    this.app = app; this.group = new THREE.Group(); this.group.name = 'lumps'; app.scene.add(this.group);
    this.meshes = new Map(); this.fall = new Map(); this.slide = new Map(); this.shoved = new Set(); this.holds = []; this.gone = []; this.tips = new Map(); this.chute = new Map(); this.dirty = true;
    { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); const m = new THREE.Mesh(g, this._fades()[0]); m.visible = false; app.scene.add(m); }   // (its see-through material compiled with the rest at the start, not at the first piece carried off)
    if (app.particles) app.particles.onto = { hit: (x, z) => this.topAt(x, z), has: (id) => !!app.objects.get(id), mesh: (id) => (this.isHeld(id) || (app.objects.get(id)?.at || 'ground') !== 'ground' ? null : this.meshes.get(id)) };   // (grains lie on them: particles.js)
    app.objects.on((id, rec) => { if (rec?.type === 'lump' && !leverOff.on && !this._staining && !this.meshes.has(id)) for (const g of [...this.gone]) this._goneEnd(g);   /* (undone while it is carried off: it lies there again) */ if (!rec || rec.type === 'lump' || this.meshes.has(id)) this.dirty = true; });
  }
  // carried off to the waste (`ids` — what came off in one go, together): the edge the bar is under (`e`, world) comes up 60–120 mm in 0,35 s,
  // turned on the opposite one; then taken by hand and lifted toward `to` (world), ≤ 2 m/s, slower the heavier it is (1,3 s — 5 kg, 1,8 s —
  // 25 kg), and it dissolves, its size kept (the realist, 427). Its records are gone at once
  takeOff(ids, to, e = null) {
    const O = this.app.objects, rs = [].concat(ids).map((id) => O.get(id)).filter(Boolean); if (!rs.length) return 0;
    let vol = 0; const ms = []; let big = null;
    for (const r of rs) {
      let m = this.meshes.get(r.id); const sz = lumpSize(r); vol += sz.vol;
      if (!m) { m = new THREE.Mesh(this._geo(r), mat()); m.castShadow = m.receiveShadow = true; const P = this.pose(r); m.position.set(r.x, Math.max(P.y, Math.min(r.y ?? P.y, P.y + MM(60))), r.z); m.quaternion.copy(P.q); this.group.add(m); this.meshes.set(r.id, m); }
      if (!big || sz.vol > big.vol) big = { r, m, vol: sz.vol };
      this._staining = true; try { this.stain(r); } finally { this._staining = false; }
      this.meshes.delete(r.id); this.fall.delete(r.id); this.slide.delete(r.id); this.tips?.delete(r.id); ms.push({ m, p: m.position.clone(), q: m.quaternion.clone() });
    }
    const c = big.m.position, view = new THREE.Vector3(to.x - c.x, 0, to.z - c.z).normalize(), a = e ? new THREE.Vector3(e.x - c.x, 0, e.z - c.z) : view.clone(); if (a.length() < MM(10)) a.copy(view); a.normalize();
    // (how far it reaches along that line: to the edge that comes up, to the one it turns on)
    let lo = Infinity, hi = -Infinity; const C = MM(big.r.cell || 30) / 2, cs = Math.cos(big.r.yaw || 0), sn = Math.sin(big.r.yaw || 0);
    for (const q of big.r.cells) { const s = (MM(q[0]) * cs + MM(q[1]) * sn) * a.x + (-MM(q[0]) * sn + MM(q[1]) * cs) * a.z; lo = Math.min(lo, s - C); hi = Math.max(hi, s + C); }
    const piv = c.clone().addScaledVector(a, lo), up = Math.max(0.21, Math.min(0.4, Math.asin(Math.min(0.9, MM(90) / (hi - lo))))), kg = vol * 2300;
    const T = 1.3 + 0.5 * Math.max(0, Math.min(1, (kg - 5) / 20));
    const free = this._fades().find((f) => !this.gone.some((g) => g.fade === f)); if (!free) { const old = this.gone[0]; this._goneEnd(old); }   // (two in the air at the most)
    this.gone.push({ ids: rs.map((r) => r.id), ms, t: 0, T, up, view, piv, ax: new THREE.Vector3(-a.z, 0, a.x), kg, e, fade: free || this._fades().find((f) => !this.gone.some((g) => g.fade === f)) });
    for (const r of rs) O.remove(r.id);
    return vol;
  }
  // (two see-through twins of its material: one a piece in the air — made at the start, compiled with the rest)
  _fades() {
    return this._fade ||= [0, 1].map(() => { const b = mat(), f = b.clone(); f.onBeforeCompile = b.onBeforeCompile; f.customProgramCacheKey = b.customProgramCacheKey; f.transparent = true; return f; });
  }
  _goneEnd(g) { for (const { m } of g.ms) { this.group.remove(m); m.geometry.dispose(); } const k = this.gone.indexOf(g); if (k >= 0) this.gone.splice(k, 1); }
  _gone(dt) {
    const s3 = (u) => u * u * (3 - 2 * u);
    for (const g of [...this.gone]) {
      g.t += dt; if (g.t >= g.T) { this._goneEnd(g); continue; }
      const a = s3(Math.min(1, g.t / 0.35)), b = s3(Math.max(0, Math.min(1, (g.t - 0.35) / (g.T - 0.35)))), q = new THREE.Quaternion().setFromAxisAngle(g.ax, g.up * a + 0.12 * b), out = Math.max(0, (g.t - (g.T - 0.28)) / 0.28);
      for (const { m, p, q: q0 } of g.ms) {
        m.quaternion.copy(q0).premultiply(q); m.position.copy(p).sub(g.piv).applyQuaternion(q).add(g.piv).addScaledVector(g.view, MM(450) * b); m.position.y += MM(600) * b;
        if (out > 0) { m.material = g.fade; m.castShadow = false; }
      }
      if (out > 0) g.fade.opacity = 1 - out;
    }
  }
  // the ground under the lumps that lie open on it: a blade skims over them, it does not cut the soil from under them (terrain.lid: cell → the
  // height of the lump's underside there); a buried one covers nothing, and a cut well under one (> 120 mm) takes the soil with it
  lid() {
    const t = this.app.terrain, L = new Map(), U = new Map();   // (U: a piece under the soil — its top: the shovel uncovers it, it does not go through it into the soil below, 441)
    for (const r of this.app.objects.all('lump')) { if ((r.at && r.at !== 'ground') || this.isHeld(r.id)) continue; const m = this.meshes.get(r.id), y0 = m ? m.position.y : r.y ?? 0, x0 = m ? m.position.x : r.x, z0 = m ? m.position.z : r.z, cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0);
      for (const c of r.cells) { const x = x0 + MM(c[0]) * cs + MM(c[1]) * sn, z = z0 - MM(c[0]) * sn + MM(c[1]) * cs; if (!t.inside(x, z)) continue; const i = t.index(x, z), b = y0 + MM(c[3] || 0), g = t.nat[i] + t.loose[i]; if (b + MM(c[2]) < g - MM(15)) { U.set(i, Math.max(U.get(i) ?? -Infinity, b + MM(c[2]))); continue; } if (b > g + MM(80)) continue; L.set(i, Math.min(L.get(i) ?? Infinity, Math.min(b, g))); } }
    t.lid = L.size ? L : null; t.lidU = U.size ? U : null; return t.lid;
  }
  // what of the lumps on the ground is highest at x, z → { id, p (world), n } or null. (By a grid of its top's triangles, made once a piece: a ray
  // through all of them for each of 600 grains was a stop of 72 ms)
  topAt(x, z) {
    let best = null; const v = this._v ||= new THREE.Vector3();
    for (const r of this.app.objects.all('lump')) {
      if ((r.at && r.at !== 'ground') || this.isHeld(r.id)) continue; const m = this.meshes.get(r.id); if (!m) continue;
      const T = m.geometry.userData.tops ||= topGrid(m.geometry, MM(r.cell || 30)); if (Math.hypot(m.position.x - x, m.position.z - z) > T.R) continue;
      m.updateMatrixWorld(); let y = m.position.y, h = null;
      for (let k = 0; k < 3; k++) { m.worldToLocal(v.set(x, y, z)); h = topIn(T, v.x, v.z); if (!h) break; y = m.localToWorld(v.set(v.x, h.y, v.z)).y; }   // (tilted a little: the point under it found in three steps)
      if (h && (!best || y > best.p.y)) best = { id: r.id, p: new THREE.Vector3(x, y, z), n: h.n.clone().transformDirection(m.matrixWorld) };
    }
    return best;
  }
  get held() { return this.holds[0] || null; }
  isHeld(id) { return this.holds.some((h) => h.id === id); }
  _geo(r) {
    const C = r.cell || 30, cs = MM(C), key = (a, b) => a + ',' + b, cells = new Map(), X0 = r.cells[0][0], Z0 = r.cells[0][1];   // (keyed from its first cell — see breakLump)
    for (const [dx, dz, h, b, br] of r.cells) cells.set(key(Math.round((dx - X0) / C), Math.round((dz - Z0) / C)), [h, b || 0, br || 0]);
    // (each cell's corners; where two cells touch by a corner only it is two corners, one a cell's — a point holds nothing: a gap 8–20 mm there)
    const corners = new Map(), V = new Map();
    for (const [k, cell] of cells) {
      const [a, b] = k.split(',').map(Number), c = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]].map(([x, z]) => { const nw = cells.has(key(x - 1, z - 1)), ne = cells.has(key(x, z - 1)), sw = cells.has(key(x - 1, z)), se = cells.has(key(x, z)); return key(x, z) + (x === a && ((nw && se && !ne && !sw) || (ne && sw && !nw && !se)) ? ',1' : ''); }); corners.set(k, c);
      for (const q of c) { let v = V.get(q); if (!v) V.set(q, v = { h: 0, b: 0, n: 0, br: false, rim: true }); v.h += cell[0]; v.b += cell[1]; v.n++; }
    }
    // (its poured rim thins out to a skin; a broken edge stands its full height — a face, not a dab: the realist)
    for (const v of V.values()) { v.h /= v.n; v.b /= v.n; v.rim = v.n < 4; }
    for (const [k, c] of cells) { if (!c[2]) continue; const cb = c[2] === 1 ? 15 : c[2] & 15, q = corners.get(k); for (let e = 0; e < 4; e++) if (cb & [1, 2, 4, 8][e]) V.get(q[e]).br = V.get(q[(e + 1) % 4]).br = true; }
    for (const v of V.values()) if (v.rim && !v.br) v.h = Math.max(6, v.h * 0.18);
    // (its outline in plan: a line, not the cells' 31 mm stairs — `outline` below: where each rim corner goes, and the points between two of them)
    const rim = outline(cells, V, C, corners);
    // (a break's top runs smooth along it too, down to the poured skin where it comes out to the rim: left as they were, a lone corner over a thick
    // spot by the boards stood up between a skin and a thin one — a spike of 57 mm)
    { const F = [...V.values()].filter((v) => v.br && v.to && v.from && !v.neck); for (const v of F) if (!v.toB || !v.from.toB) v.h *= 0.5; for (let p = 0; p < 3; p++) { const m = F.map((v) => (v.h * 2 + v.from.h + v.to.h) / 4); F.forEach((v, i) => { v.h = m[i]; }); } }
    for (let p = 0; p < 2; p++) {   // (the top smoothed: a poured skin, not steps)
      const nh = new Map();
      for (const [k, v] of V) { if (v.rim) { nh.set(k, v.h); continue; } const [a, b] = k.split(',').map(Number); let s = v.h * 2, n = 2; for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = V.get(key(a + u, b + w)); if (q && !q.rim) { s += q.h; n++; } } nh.set(k, s / n); }
      for (const [k, h] of nh) V.get(k).h = h;
    }
    const pos = [], col = [], idx = [], face = [], ti = new Map(), bi = new Map(), fi = new Map(), flat = [];
    const put = (x, y, z, r, g, b, s = 0) => { pos.push(x, y, z); col.push(r, g, b); face.push(s, y); return pos.length / 3 - 1; };
    const add = (k, q, top) => { const m = top ? ti : bi; if (m.has(k)) return m.get(k); const L = top ? 1 - 0.28 * q.d : 0.55, i = put(MM(X0) + (q.x - 0.5) * cs, MM(q.b) + (top ? MM(q.h) : 0), MM(Z0) + (q.z - 0.5) * cs, L, L * 0.97, L * 0.93); m.set(k, i); return i; };
    const at = (k) => { const v = V.get(k); if (!v.q) { const [a, b] = k.split(',').map(Number); v.q = { x: a + v.ox, z: b + v.oz, h: v.h, b: v.b, d: v.rim && !v.br ? 1 : 0 }; } return v.q; };
    for (const k of cells.keys()) {
      const [a, b] = k.split(',').map(Number), c = corners.get(k);
      const brk = cells.get(k)[2], bits = brk === 1 ? 15 : brk & 15, open = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([da, db]) => !cells.has(key(a + da, b + db)));   // (an old record: 1 — all its open sides)
      if (!open.some(Boolean)) { const t = c.map((q) => add(q, at(q), true)), u = c.map((q) => add(q, at(q), false)); idx.push(t[0], t[2], t[1], t[0], t[3], t[2], u[0], u[1], u[2], u[0], u[2], u[3]); continue; }
      // (a cell on the rim: a fan from its middle to its corners and to the points of the outline between them)
      const ring = []; for (let e = 0; e < 4; e++) { const p = at(c[e]), n = at(c[(e + 1) % 4]); ring.push([c[e], p, e]); if (open[e]) rim(V.get(c[e]), V.get(c[(e + 1) % 4])).forEach(([x, z], j, l) => { const f = (j + 1) / (l.length + 1), m = (i) => p[i] + (n[i] - p[i]) * f; ring.push([k + '|' + e + '|' + j, { x, z, h: m('h'), b: m('b'), d: m('d') }, e]); }); }
      let run = 0;
      const T = ring.map(([q, v]) => add(q, v, true)), U = ring.map(([q, v]) => add(q, v, false)), N = ring.length, mid = { x: 0, z: 0, h: 0, b: 0, d: 0 };
      for (const q of c) { const v = at(q); mid.x += v.x / 4; mid.z += v.z / 4; mid.h += v.h / 4; mid.b += v.b / 4; mid.d += v.d / 4; }
      const t0 = add(k + '|m', mid, true), u0 = add(k + '|m', mid, false);
      for (let j = 0; j < N; j++) {
        const j1 = (j + 1) % N, e = ring[j][2]; idx.push(t0, T[j1], T[j], u0, U[j], U[j1]); if (!open[e]) continue;
        if (!(bits & [1, 2, 4, 8][e])) { idx.push(T[j], T[j1], U[j1], T[j], U[j1], U[j]); continue; }   // (its rim: the top down to the underside)
        // (a broken face: its own vertices — a sharp edge, fresh: lighter than a poured edge facing the same way by 20–40 sRGB, down to its
        // foot; shared along the crack — one face, not a strip a cell — and level-normalled after)
        // (how far along the edge it is: its stones are drawn by that and the height, on a face lying any way — by x + z they ran into stripes at 45°)
        if (ring[j][0] === c[e]) run = V.get(c[e]).s; const s0 = run, s1 = run += Math.hypot(ring[j1][1].x - ring[j][1].x, ring[j1][1].z - ring[j][1].z), seam = ring[j1][0] === c[(e + 1) % 4] && Math.abs(V.get(c[(e + 1) % 4]).s - s1) > 1e-3 ? 'w' : '';
        const q = [[T[j], ring[j][0], 1.6, s0], [T[j1], ring[j1][0] + seam, 1.6, s1], [U[j1], ring[j1][0] + seam, 1.3, s1], [U[j], ring[j][0], 1.3, s0]].map(([i, w, L, S0], n) => { const fk = w + (n < 2 ? 't' : 'b'); if (fi.has(fk)) return fi.get(fk); const id = put(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], L, L * 0.98, L * 0.95, S0 * cs); fi.set(fk, id); flat.push(id); return id; });
        idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 2)); g.setIndex(idx); g.computeVertexNormals();
    { const N = g.attributes.normal; for (const i of flat) { const x = N.getX(i), z = N.getZ(i), l = Math.hypot(x, z) || 1; N.setXYZ(i, x / l, 0, z / l); } }   // (a broken face stands upright: its normals level)
    return g;
  }
  // where it rests: its imprint along the plane of the ground under it (≤ 35°), as low as it goes with all of it over the ground
  // → { y (its origin's height), q (its turn), steep (the slope it would need) }
  pose(r, x = r.x, z = r.z) {
    const t = this.app.terrain, cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), step = Math.max(1, Math.floor(r.cells.length / 48)), P = [];
    for (let k = 0; k < r.cells.length; k += step) { const [dx, dz, , b] = r.cells[k], X = MM(dx) * cs + MM(dz) * sn, Z = -MM(dx) * sn + MM(dz) * cs; if (t.inside(x + X, z + Z)) P.push([X, Z, t.heightAt(x + X, z + Z) - MM(b || 0)]); }
    if (!P.length) return { y: r.y ?? 0, q: new THREE.Quaternion().setFromAxisAngle(UP, r.yaw || 0), steep: 0 };
    // (the plane by least squares, its slope held to 35°)
    let sx = 0, sz = 0, sv = 0, sxx = 0, szz = 0, sxz = 0, sxv = 0, szv = 0; const n = P.length;
    for (const [X, Z, v] of P) { sx += X; sz += Z; sv += v; sxx += X * X; szz += Z * Z; sxz += X * Z; sxv += X * v; szv += Z * v; }
    const mx = sx / n, mz = sz / n, mv = sv / n, cxx = sxx / n - mx * mx, czz = szz / n - mz * mz, cxz = sxz / n - mx * mz, cxv = sxv / n - mx * mv, czv = szv / n - mz * mv, det = cxx * czz - cxz * cxz;
    let a = det > 1e-12 ? (cxv * czz - czv * cxz) / det : 0, c = det > 1e-12 ? (czv * cxx - cxv * cxz) / det : 0;
    const gr = Math.hypot(a, c), steep = Math.atan(gr); if (gr > TAN) { a *= TAN / gr; c *= TAN / gr; }
    let y = -Infinity; for (const [X, Z, v] of P) y = Math.max(y, v - a * X - c * Z);
    const nrm = new THREE.Vector3(-a, 1, -c).normalize(), q = new THREE.Quaternion().setFromUnitVectors(UP, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(UP, r.yaw || 0));
    // (a wedge broken off: tilted 3–10° in its bed, one edge up — its low edge pressed into the ground, not floating)
    if (r.tilt) { const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.tilt[0], 0, r.tilt[1])); q.premultiply(tq); y += Math.sin(Math.hypot(r.tilt[0], r.tilt[1])) * lumpSize(r).r * 0.8 - MM(5); }   // (its point ≤ ~10 mm into the ground, its outer edge up)
    return { y, q, steep };
  }
  update(dt = 1 / 60) {
    if (this.gone.length) this._gone(dt);
    if ((this._lidT = (this._lidT || 0) + dt) > 0.15) { this._lidT = 0; this.lid(); }
    const O = this.app.objects, seen = new Set(), T = this.app.machineTool?.truck, t = this.app.terrain;
    for (const r of O.all('lump')) {
      seen.add(r.id);
      let m = this.meshes.get(r.id);
      if (!m) { m = new THREE.Mesh(this._geo(r), mat()); m.castShadow = m.receiveShadow = true; m.userData.lumpId = r.id; this.group.add(m); this.meshes.set(r.id, m); }
      if (this.isHeld(r.id)) { this.tips.delete(r.id); continue; }   // (in a bucket: machineTool moves it)
      if (this.chute.has(r.id) && this._chute(r, m, dt)) continue;
      if (r.at === 'truck' && T?.bed && T.root.visible) {
        // (in the body; tipped, it slides with the load to the tailgate — the one nearest it first — and off it, flying 0,5–1,5 m)
        if (T.tip > 0.35) {
          const v = MM(800) * Math.min(1, (T.tip - 0.35) / 0.3) * (0.8 + ((r.id * 7919) % 100) / 250);
          r.tx = +(r.tx - v * dt).toFixed(6);
          if (r.tx < T.x0 + MM(150)) {
            const p = T.bed.localToWorld(new THREE.Vector3(r.tx, r.ty, r.tz)), fx = Math.cos(T.yaw), fz = -Math.sin(T.yaw), sp = MM(1000 + ((r.id * 104729) % 1000));
            O.update(r.id, { at: 'ground', x: +p.x.toFixed(6), z: +p.z.toFixed(6) }); this.fall.set(r.id, { y: p.y, v: 0, vx: -fx * sp, vz: -fz * sp });
            if (T.load > 0) T.load = Math.max(0, T.load - lumpSize(r).vol / MODEL_SCALE ** 3 / (T.cap || 1));
            m.position.copy(p); m.userData.placed = true; continue;
          }
        }
        const p = T.bed.localToWorld(new THREE.Vector3(r.tx, r.ty, r.tz)); m.position.copy(p); m.quaternion.copy(T.root.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(UP, r.yaw || 0)); continue;
      }
      // (on the ground: in its imprint along the slope — at g down to it when it is higher. Never up of itself: what is heaped by or
      // over it buries it — the owner: covered, it is not seen; its height kept in its record so a saved game keeps it so)
      const sz = lumpSize(r);
      let P = this.pose(r), F = this.fall.get(r.id);
      let y = F ? F.y : m.userData.placed ? m.position.y : Math.min(r.y ?? P.y, P.y);
      if (!F && !m.userData.placed && r.y != null && r.y > P.y + MM(5)) { this.fall.set(r.id, { y: r.y, v: 0 }); y = r.y; F = this.fall.get(r.id); }
      const onTop = !F && y >= P.y - MM(10);
      if (onTop && m.userData.placed) {
        if (P.y > y && this.shoved.has(r.id)) y = P.y;   // (shoved onto higher ground: on it)
        // (steeper under it than it holds on — over a pit's edge, a heap's side past ~35°: it slides down, faster and faster; below its
        // friction angle it slows down and stops, at 30° at the latest)
        const e = Math.max(sz.r, MM(150)), gx = (t.heightAt(r.x + e, r.z) - t.heightAt(r.x - e, r.z)) / (2 * e), gz = (t.heightAt(r.x, r.z + e) - t.heightAt(r.x, r.z - e)) / (2 * e);
        const sl = Math.hypot(gx, gz), ang = Math.max(Math.atan(sl), P.steep > 0.61 ? Math.min(P.steep, 1.2) : 0), S0 = this.slide.get(r.id);
        const a0 = G * (Math.sin(ang) - 0.62 * Math.cos(ang)), v0 = S0 ? Math.max(0, S0.v + a0 * dt) : 0;
        if (sl > 1e-6 && (S0 ? v0 > 0 && ang > 0.52 : ang > 0.61)) {
          const v = S0 ? v0 : Math.max(0, a0 * dt), dx = -gx / sl, dz = -gz / sl, nx = r.x + dx * v * dt * Math.cos(ang), nz = r.z + dz * v * dt * Math.cos(ang);
          if (t.inside(nx, nz)) { r.x = +nx.toFixed(6); r.z = +nz.toFixed(6); P = this.pose(r); if (y - P.y < MM(30)) y = P.y; }
          this.slide.set(r.id, { v });
        } else if (S0) { this.slide.delete(r.id); this.app.sfx?.play?.('stone', { at: m.position, vol: 0.3 }); }
      } else this.slide.delete(r.id);
      if (y > P.y + MM(5)) {
        const F1 = this.fall.get(r.id) || { v: 0 }, v = F1.v + G * dt; y = Math.max(P.y, y - v * dt);
        if (F1.vx) { r.x = +(r.x + F1.vx * dt).toFixed(6); r.z = +(r.z + F1.vz * dt).toFixed(6); P = this.pose(r); }
        if (y > P.y) this.fall.set(r.id, { ...F1, y, v }); else { this.fall.delete(r.id); if (v > G * 0.15) this.app.sfx?.play?.('stone', { at: m.position, vol: 0.4 }); }
      } else this.fall.delete(r.id);
      if (!this.fall.has(r.id) && Math.abs((r.y ?? -1e9) - y) > MM(5)) r.y = +y.toFixed(6);   // (kept quietly: not a change of its own)
      m.position.set(r.x, y, r.z);
      if (y >= P.y - MM(10)) m.quaternion.slerp(P.q, m.userData.placed ? Math.min(1, dt * 8) : 1);   // (lying: along what is under it; buried: as it was)
      m.userData.placed = true;
    }
    // (lifted at an edge by a bucket: turned on its far end over how it lies)
    for (const [id, k] of [...this.tips]) { const m = this.meshes.get(id), r = O.get(id); if (!m || !r || this.isHeld(id)) { this.tips.delete(id); continue; }
      k.hold -= dt; const g = k.hold > 0 ? k.goal : 0; k.a = g > k.a ? Math.min(g, k.a + k.v * dt) : Math.max(g, k.a - k.v * dt); if (k.hold <= 0 && k.a <= 1e-5) { this.tips.delete(id); m.position.y = k.y ?? m.position.y; continue; }
      k.y = m.position.y; const q = new THREE.Quaternion().setFromAxisAngle(k.ax, k.a), P = this.pose(r), piv = new THREE.Vector3(k.p[0], m.position.y, k.p[1]);
      m.quaternion.copy(P.q).premultiply(q); m.position.sub(piv).applyQuaternion(q).add(piv); k.up = m.position.y - k.y; }
    for (const [id, m] of this.meshes) if (!seen.has(id)) { this.group.remove(m); m.geometry.dispose(); this.meshes.delete(id); this.fall.delete(id); this.chute.delete(id); }
    this.holds = this.holds.filter((h) => O.get(h.id));
    this.shoved.clear();
  }
  // off a tipped blade: one after another they slide down it (0,3–0,8 m/s), off its lip and down to where they lie. `follow(k)` — its place on the
  // blade while it waits (world position and turn), `lip` — where it leaves it
  slideOff(id, wait, follow, lip, end) { this.chute.set(id, { t: -wait, follow, lip, end }); }
  _chute(r, m, dt) {
    const c = this.chute.get(r.id); c.t += dt;
    if (c.t < 0) { const f = c.follow?.(); if (f) { m.position.copy(f.p); m.quaternion.copy(f.q); } return true; }
    if (!c.a) { c.a = m.position.clone(); c.qa = m.quaternion.clone(); c.b = c.lip(); c.d1 = Math.max(MM(20), c.a.distanceTo(c.b)); c.v = MM(300); c.s = 0; }
    if (c.s < c.d1) { c.v = Math.min(MM(800), c.v + G * 0.25 * dt); c.s = Math.min(c.d1, c.s + c.v * dt); m.position.lerpVectors(c.a, c.b, c.s / c.d1); return true; }
    if (!c.T) { c.e = c.end(r); c.h = Math.max(0, c.b.y - c.e.p.y); c.T = Math.max(0.12, Math.hypot(c.b.x - c.e.p.x, c.b.z - c.e.p.z) / MM(1500), Math.sqrt(2 * c.h / G)); c.f = 0; }
    c.f = Math.min(1, c.f + dt / c.T); { const e = c.end(r); c.e.p.lerp(e.p, 0.3); c.e.q = e.q; }   // (the soil tipped with it heaps up where it comes down)
    m.position.lerpVectors(c.b, c.e.p, c.f); m.position.y = c.b.y - (c.b.y - c.e.p.y) * c.f * c.f; m.quaternion.copy(c.qa).slerp(c.e.q, c.f);
    if (c.f < 1) return true;
    this.chute.delete(r.id); m.userData.placed = true; this.app.sfx?.play?.('stone', { at: m.position, vol: 0.45 }); return false;
  }
  // how deep a point (world) is in a lump lying on the ground — one big enough to bear on (≥ 0,2 m²), not held; the bucket is held by it
  // like by firm ground (the realist: the teeth bear on it, the machine's front comes up, then it cracks). The lowest 35 % of its
  // thickness is not counted: teeth there are under its edge, lifting it, not bearing on it. → { d, id, at } (d model units)
  solidDepth(P, skip) {
    let best = { d: 0, id: null, at: null };
    for (const r of this.app.objects.all('lump')) {
      if (r.at !== 'ground' || this.isHeld(r.id) || skip?.(r)) continue;
      const m = this.meshes.get(r.id); if (!m || !m.userData.placed) continue;
      let ud = m.userData; if (!ud.cm || ud.cmFor !== r.cells) { const C = r.cell || 30, X0 = r.cells[0][0], Z0 = r.cells[0][1]; ud.cm = new Map(r.cells.map((c) => [Math.round((c[0] - X0) / C) + ',' + Math.round((c[1] - Z0) / C), c])); ud.cmFor = r.cells; ud.sz = lumpSize(r); ud.o = [X0, Z0]; }
      if (ud.sz.area < 0.03) continue;   // (a broken-off wedge too: the bucket comes down onto it, not through it)
      const cx = m.position.x, cz = m.position.z, R0 = ud.sz.r + MM(100); let inv = null;
      for (const q of P) {
        if (Math.abs(q.x - cx) > R0 || Math.abs(q.z - cz) > R0) continue;
        if (!inv) { m.updateMatrixWorld(true); inv = new THREE.Matrix4().copy(m.matrixWorld).invert(); }
        const l = q.clone().applyMatrix4(inv), C = r.cell || 30, c = ud.cm.get(Math.round((l.x - MM(ud.o[0])) / MM(C)) + ',' + Math.round((l.z - MM(ud.o[1])) / MM(C))); if (!c) continue;
        const b = MM(c[3] || 0), h = MM(c[2]), d = b + h - l.y;
        if (l.y > b + h * 0.35 && d > 0 && d > best.d) best = { d: Math.min(d, MM(300)), id: r.id, at: q.clone() };
      }
    }
    return best;
  }
  // lifted off the ground: where it lay stays marked — the ground pressed 0–5 mm, ragged, and a grey film of the cement that went
  // into it (a 2 mm grit film — its volume taken off the lump itself: nothing out of nothing) — a stain and a dent, not a layer (the realist)
  stain(r) {
    const t = this.app.terrain, m = this.meshes.get(r.id); if (!t || !m) return;
    const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), C = r.cell || 30, step = Math.max(1, Math.round(90 / C)), touched = [];
    let film = 0;
    for (let k = 0; k < r.cells.length; k += step) {
      const [dx, dz] = r.cells[k], X = MM(dx) * cs + MM(dz) * sn, Z = -MM(dx) * sn + MM(dz) * cs, x = m.position.x + X, z = m.position.z + Z; if (!t.inside(x, z)) continue;
      const i = t.index(x, z), dent = MM(4.5 + 1.5 * Math.sin(x * 731 + z * 977)); if (t.conc[i] <= 1e-6) { t.nat[i] -= dent; touched.push(i); }
      const v = MM(C) * MM(C) * step * MM(1.5); t.deposit(x, z, v, MM(50), 0, M_G5); film += v;
    }
    if (touched.length) { let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1; for (const i of touched) { const ix = i % t.nx, iz = (i / t.nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); } t._touch(Math.max(0, x0 - 1), Math.max(0, z0 - 1), Math.min(t.rx, x1 + 1), Math.min(t.rz, z1 + 1)); }
    const vol = lumpSize(r).vol / MODEL_SCALE ** 3; if (vol > 0 && film > 0) { const k = Math.max(0.5, 1 - film / vol); this.app.objects.update(r.id, { cells: r.cells.map((c) => [c[0], c[1], Math.max(1, Math.round(c[2] * k)), ...c.slice(3)]) }); }
    return film * MODEL_SCALE ** 3;
  }
  // let go at the mesh's present place (world): it falls from there
  drop(id, vx = 0, vz = 0) { const m = this.meshes.get(id); if (m) this.fall.set(id, { y: m.position.y, v: 0, vx, vz }); }
}
