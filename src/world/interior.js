import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { isDoor, DOORS } from './doors.js';
import { WINDOWS } from './windows.js';
import { projectOf, secOf } from '../core/projects.js';
import { isSlab } from '../tools/slab.js';
import { toWorld, beltContains } from '../tools/belt.js';
import { stairNums } from './stair.js';
import { wallUnits, timberFloor } from './timberWalls.js';
import { woodMats } from './sills.js';
import { loadModel } from './machines/models.js';
import { FURN } from './furniture.js';
import { wallpaper, artwork, PAPERS, KID_PAPERS, ARTS, KID_ARTS } from './decor.js';

// «Готово»: the house lived in. Behind each window (the windows of one wall close together: one room)
// a room is found by looking round from it — its floor (the slab under it), its ceiling, how deep it
// goes and how wide (to the walls inside) — and furnished as such a room is, in a style of its own:
// Scandinavian, Japandi, loft, modern classic, minimal, boho; a child's room in its colours. Real
// furniture (furniture.js: Poly Haven CC0, Sketchfab CC BY — CREDITS.md), the walls painted, papered
// (decor.js), panelled in wooden slats, in mouldings; pictures drawn for the room; curtains, blinds;
// the floor's own wood. No two rooms alike: the dice of the house and of each room (its floor
// counted) choose the kind, the style, the layout, its side, the pieces, the colours. At dusk the
// lamps go on — in most rooms, not all — and the light spills out onto the ground.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const _rc = new THREE.Raycaster();
const TEX = {};
function tex(folder, file, srgb, rep = 1) {
  const key = folder + '/' + file + rep;
  if (TEX[key]) return TEX[key];
  const t = new THREE.TextureLoader().load(`assets/textures/${folder}/${file}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(rep, rep);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return (TEX[key] = t);
}

// ---- the rooms ------------------------------------------------------------------------------------------
// what the house is made of, to look round in (not the garden, not the glass)
function solids(app) {
  const out = [];
  app.wallView.group.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && !o.userData.glow && !o.userData.noPick && o.material && !(o.material.transparent && (o.material.opacity < 0.6 || o.material.userData.pane)) && !o.userData.room) out.push(o); });
  return out;
}
function cast(objs, from, dir, far) {
  _rc.set(from, dir); _rc.far = far;
  const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  return _rc.intersectObjects(objs, false).find((h) => shown(h.object)) || null;
}
// The floor plan behind the windows: for each floor, the masonry at the height of a hand (the
// blocks and bricks laid, the windows and doors in their openings) drawn into a grid in the house's
// axes; what the outside can't reach from the grid's edge is inside — its rooms the masonry's own
// (inner walls) or, a hall with no walls in it, rooms of our own: cut by plasterboard partitions,
// each with its doorway, never across a window or a door, until each is a room's size and has a
// blank wall to stand the furniture on. The height to the top of the walls (not to the roof: a
// ceiling under the attic). Each room: its front the wall with the most glass, its openings on all
// four walls (the furniture keeps clear of them).
// → [{ wins, yaw, floor, ceil, o, u, n, a0, a1, D, walls: { F, B, L, R: { ext, open: [[s0, s1, y0, y1, door]] } }, kind, seed }]
export function roomsOf(app) {
  // (corner glazing, 451: a window in each of its two walls, up to the corner — left out, the corner was a hole and the whole floor «outside»)
  const legs = (w) => { const c = w.corner; return [[c.dA, c.dB, c.wA], [c.dB, c.dA, c.wB]].map(([d, i, len]) => ({ key: w.key, id: w.id, w: len, h: w.h, t: w.t || 300, x: c.O[0] + d[0] * MM(len / 2) + i[0] * MM((w.t || 300) / 2), z: c.O[1] + d[1] * MM(len / 2) + i[1] * MM((w.t || 300) / 2), y: w.y, yaw: Math.atan2(-i[0], -i[1]) })); };
  const all = app.objects.all('window').flatMap((w) => (w.corner ? legs(w) : [w])), wins = all.filter((w) => !isDoor(w.key));
  if (!wins.length) return [];
  const objs = solids(app), t = app.terrain, rooms = [];
  // (each opening's floor: the slab under a point inside, else the ground; a door: its threshold)
  const floorOf = (w) => {
    if (isDoor(w.key)) return w.y;
    const tf = timberFloor(app.objects, w.x, w.z); if (tf != null) return tf;   // (over the joists: they are not the masonry's to be looked at)
    const out = new THREE.Vector3(Math.sin(w.yaw), 0, Math.cos(w.yaw)), K = WINDOWS[w.key] || {}, sill = K.sill ? MM(900) : 0;
    const probe = new THREE.Vector3(w.x, 0, w.z).addScaledVector(out, -MM((w.t || 300) / 2 + 600)); probe.y = w.y + MM(300);
    const down = cast(objs, probe, new THREE.Vector3(0, -1, 0), MM(1500));
    let f = down ? down.point.y : (t.inside(probe.x, probe.z) ? t.heightAt(probe.x, probe.z) : w.y - sill);
    if (f > w.y + MM(50) || f < w.y - MM(1300)) f = w.y - sill;
    return f;
  };
  const fl = new Map(all.map((w) => [w, floorOf(w)]));
  // (how deep an opening's reveal is from the room to its frame: along a ray at its top rail, over the sill's board — 449, the reveals plastered)
  const frameIn = (w) => { const out = new THREE.Vector3(Math.sin(w.yaw), 0, Math.cos(w.yaw)), t2 = MM(w.t || 300), p = new THREE.Vector3(w.x, w.y + MM(w.h - 45), w.z).addScaledVector(out, -t2 / 2 - MM(100)), hit = DOORS[w.key]?.garage ? null : cast(objs, p, out, t2 + MM(100)); return hit ? Math.max(0, hit.distance - MM(100)) : 0; };
  const levels = [];
  for (const w of wins) { const f = fl.get(w); if (!levels.some((q) => Math.abs(q - f) < MM(400))) levels.push(f); }
  levels.sort((p, q) => p - q);
  // the house's axes: along the walls of the first window
  const th = wins[0].yaw, ex = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th)), ez = new THREE.Vector3(Math.sin(th), 0, Math.cos(th));
  const X = (x, z) => x * ex.x + z * ex.z, Z = (x, z) => x * ez.x + z * ez.z, W = (a, b) => new THREE.Vector3(a * ex.x + b * ez.x, 0, a * ex.z + b * ez.z);
  const units = wallUnits(app.objects), flights = flightsOf(app), slabs = app.objects.all('belt').filter((b) => isSlab(b) && b.holes?.length), plates = app.objects.all('belt').filter((b) => isSlab(b) && b.fill > 0.3), walled = new Set();
  for (const floor of levels) {
    // (the stairs on this floor and the wells in the slabs under it and over it, world corners: the rooms keep clear of them — 449)
    const keep = flights.flatMap((q) => (Math.abs(q.y0 - floor) < MM(400) ? [{ at: 'foot', pts: q.foot, h: 2100 }, { at: 'flight', pts: q.run, h: 9e3 }] : Math.abs(q.y1 - floor) < MM(400) ? [{ at: 'land', pts: q.land, h: 2100, dir: q.dir }] : []));
    for (const b of slabs) { const lo = Math.abs(b.top + b.H - floor) < MM(400), hi = b.top > floor + MM(2000) && b.top < floor + MM(3700); if (lo || hi) for (const [i0, j0, i1, j1] of b.holes) keep.push({ at: lo ? 'well' : 'over', h: 9e3, th: b.H / S, pts: [[i0, j0], [i1, j0], [i1, j1], [i0, j1]].map(([i, j]) => toWorld(b, i * b.c, j * b.c)) }); }
    const flat = keep.map((q) => { const xs = q.pts.map((p) => X(...p)), zs = q.pts.map((p) => Z(...p)); return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; });
    const ops = all.filter((w) => Math.abs(fl.get(w) - floor) < MM(400) || (isDoor(w.key) && Math.abs(w.y - floor) < MM(400)));
    const ys = floor + MM(1200);
    // (the masonry round: the courses through the height of a hand; the top of the walls)
    const near = (x, z) => ops.some((w) => Math.hypot(w.x - x, w.z - z) < MM(16000));
    const us = units.filter((u) => u.p && u.s && Math.abs(u.p[1] - ys) < u.s[1] / 2 + MM(5) && near(u.p[0], u.p[2]));
    if (!us.length) continue;
    let top = floor + MM(2700);
    { const tops = units.filter((u) => u.p && u.s && near(u.p[0], u.p[2]) && u.p[1] > floor && u.p[1] < floor + MM(4500)).map((u) => u.p[1] + u.s[1] / 2); if (tops.length) top = Math.max(...tops); }
    // the grid (50 mm), its bounds round the masonry
    const c = MM(50), pts = [...us.map((u) => [X(u.p[0], u.p[2]), Z(u.p[0], u.p[2])]), ...ops.map((w) => [X(w.x, w.z), Z(w.x, w.z)])];
    const gx0 = Math.min(...pts.map((q) => q[0])) - MM(800), gz0 = Math.min(...pts.map((q) => q[1])) - MM(800);
    const nx = Math.ceil((Math.max(...pts.map((q) => q[0])) + MM(800) - gx0) / c), nz = Math.ceil((Math.max(...pts.map((q) => q[1])) + MM(800) - gz0) / c);
    if (nx * nz > 600 * 600) continue;
    // (the masonry at a hand's height and over the doors: a doorway in an inner wall, under its lintel,
    // parts two rooms; g12 — at a hand's height only: the doorways open in it)
    const g = new Uint8Array(nx * nz), g12 = new Uint8Array(nx * nz);   // g: 1 masonry, 2 outside, 3+ rooms
    // a rectangle (its middle, its yaw, its size) filled — a little bigger: the joints closed
    const fill = (cx, cz, yaw, sw, sd, both = true) => {
      const ca = Math.cos(yaw - th), sa = Math.sin(yaw - th), hx = sw / 2 + MM(30), hz = sd / 2 + MM(30);
      const R = Math.abs(ca) * hx + Math.abs(sa) * hz, Rz = Math.abs(sa) * hx + Math.abs(ca) * hz, X0 = X(cx, cz), Z0 = Z(cx, cz);
      for (let i = Math.max(0, Math.floor((X0 - R - gx0) / c)); i <= Math.min(nx - 1, Math.ceil((X0 + R - gx0) / c)); i++) for (let k = Math.max(0, Math.floor((Z0 - Rz - gz0) / c)); k <= Math.min(nz - 1, Math.ceil((Z0 + Rz - gz0) / c)); k++) {
        const px = gx0 + (i + 0.5) * c - X0, pz = gz0 + (k + 0.5) * c - Z0, lx = px * ca - pz * sa, lz = px * sa + pz * ca;
        if (Math.abs(lx) <= hx && Math.abs(lz) <= hz) { g[i + k * nx] = 1; if (both) g12[i + k * nx] = 1; }
      }
    };
    for (const u of us) { const q = u.q || [0, 0, 0, 1], yaw = 2 * Math.atan2(q[1], q[3]); fill(u.p[0], u.p[2], yaw, u.s[0], u.s[2]); }
    const y2 = floor + MM(2350);
    if (y2 < top - MM(60)) for (const u of units) if (u.p && u.s && Math.abs(u.p[1] - y2) < u.s[1] / 2 + MM(5) && !(Math.abs(u.p[1] - ys) < u.s[1] / 2 + MM(5)) && near(u.p[0], u.p[2])) { const q = u.q || [0, 0, 0, 1]; fill(u.p[0], u.p[2], 2 * Math.atan2(q[1], q[3]), u.s[0], u.s[2], false); }
    for (const w of ops) fill(w.x, w.z, w.yaw, MM(w.w), MM(w.t || 300));
    const cellAt = (G2, xx, zz) => { const i = Math.floor((xx - gx0) / c), k = Math.floor((zz - gz0) / c); return i >= 0 && k >= 0 && i < nx && k < nz ? G2[i + k * nx] : 0; };
    // the outside: from the edge
    const st = [];
    for (let i = 0; i < nx; i++) for (const k of [0, nz - 1]) st.push(i + k * nx);
    for (let k = 0; k < nz; k++) for (const i of [0, nx - 1]) st.push(i + k * nx);
    const flood = (seed, v) => { const q = Array.isArray(seed) ? seed : [seed]; let n = 0, i0 = 1e9, i1 = -1, k0 = 1e9, k1 = -1; while (q.length) { const id = q.pop(); if (g[id] !== 0) continue; g[id] = v; n++; const i = id % nx, k = (id - i) / nx; i0 = Math.min(i0, i); i1 = Math.max(i1, i); k0 = Math.min(k0, k); k1 = Math.max(k1, k); if (i > 0) q.push(id - 1); if (i < nx - 1) q.push(id + 1); if (k > 0) q.push(id - nx); if (k < nz - 1) q.push(id + nx); } return { n, i0, i1, k0, k1 }; };
    flood(st, 2);
    // the rooms the masonry closes (a hall, or rooms with walls of their own)
    // (what is over this floor: its slabs — a room is made only under them, when there are any)
    const over = plates.filter((b) => b.top > floor + MM(2000) && b.top < floor + MM(4000)), under = (i, k) => !over.length || over.some((b) => { const p = W(gx0 + (i + 0.5) * c, gz0 + (k + 0.5) * c); return beltContains(b, p.x, p.z); });
    for (const w of ops) walled.add(w);
    // (a wall not closed yet — a wide opening waiting for its window, a corner not laid — let the outside in: what lies behind a window of such
    // a floor and sees a wall on three sides of it, or the like of it both ways, is inside all the same — 451)
    const orphans = ops.filter((w) => !isDoor(w.key)).map((w) => { const q = MM((w.t || 300) / 2 + 250), x = w.x - Math.sin(w.yaw) * q, z = w.z - Math.cos(w.yaw) * q; return Math.floor((X(x, z) - gx0) / c) + Math.floor((Z(x, z) - gz0) / c) * nx; }).filter((id) => g[id] === 2);
    const rescued = new Set(), strays = new Set();
    if (orphans.length) {
      const sees = new Uint8Array(g.length), mark = (from, step, n, bit) => { let on = false; for (let q = 0, id = from; q < n; q++, id += step) { if (g[id] === 1) on = true; else if (on) sees[id] |= bit; } };
      for (let k = 0; k < nz; k++) { mark(k * nx, 1, nx, 1); mark(k * nx + nx - 1, -1, nx, 2); }
      for (let i = 0; i < nx; i++) { mark(i, nx, nz, 4); mark(i + (nz - 1) * nx, -nx, nz, 8); }
      const IN = new Uint8Array(g.length), n3 = (b) => (b & 1) + (b >> 1 & 1) + (b >> 2 & 1) + (b >> 3 & 1);
      for (let id = 0; id < g.length; id++) if (g[id] === 2 && n3(sees[id]) >= 3 && under(id % nx, Math.floor(id / nx))) IN[id] = 1;
      const next = (id, step, n) => { for (let q = 0, e = id + step; q < n; q++, e += step) { if (g[e] === 1) return 0; if (IN[e] === 1) return 1; } return 0; };
      for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const id = i + k * nx; if (g[id] === 2 && !IN[id] && under(i, k) && (next(id, -1, i) || next(id, 1, nx - 1 - i)) && (next(id, -nx, k) || next(id, nx, nz - 1 - k))) IN[id] = 2; }
      for (let id = 0; id < g.length; id++) if (IN[id]) { g[id] = 0; strays.add(id); }
      for (const id of orphans) if (g[id] === 0) rescued.add(id);
    }
    const halls = [];
    for (let id = 0, v = 3; id < g.length; id++) if (g[id] === 0) { const open = rescued.size > 0, r = flood(id, v++); r.v = v - 1; r.open = open && [...rescued].some((q) => g[q] === r.v); if (open && !r.open && r.n && strays.has(id)) continue; if (r.n * c * c > MM(1000) * MM(1000) * 3) halls.push(r); }
    // a floor that is no rectangle (a step in the wall, an L) cut into ones that keep to the masonry (451: the rooms were as big as the whole
    // outline, and stood out of the house); where two meet — a partition with a doorway, or an archway to a bay
    const pieces = (h) => {
      const own = (i, k) => g[i + k * nx] === h.v, BAD = 10, out = [], cuts = [];
      const trim = ([i0, i1, k0, k1]) => { let a = 1e9, b = -1, d = 1e9, e = -1; for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (own(i, k)) { a = Math.min(a, i); b = Math.max(b, i); d = Math.min(d, k); e = Math.max(e, k); } return b < 0 ? null : [a, b, d, e]; };
      // (the edge drawn back out of a gap in the wall: to the wall's inner face)
      const back = (R) => { if (!R || !h.open) return R; R = R.slice(); for (const [n, s] of [[0, 1], [1, -1], [2, 1], [3, -1]]) { const line = (d) => { let m = 0; const e = R[n] + s * d; if (n < 2) for (let k = R[2]; k <= R[3]; k++) m += g[e + k * nx] === 1; else for (let i = R[0]; i <= R[1]; i++) m += g[i + e * nx] === 1; return m; }; let best = 0, v = line(0); if (R[n < 2 ? 1 : 3] - R[n < 2 ? 0 : 2] < 30) continue; for (let d = 1; d <= 12 && v > 0; d++) { const q = line(d); if (q < v) { v = q; best = d; } } R[n] += s * best; } return R; };
      // (a place of 0,5 × 0,5 m in it that is not the room's, nor all masonry: a step of the outline)
      const bad = ([i0, i1, k0, k1]) => { const run = new Int16Array((i1 - i0 + 2) * 2), wide = i1 - i0 + 2; let prev = run.subarray(0, wide), cur = run.subarray(wide); for (let k = k0; k <= k1; k++) { cur[0] = 0; let diag = 0; for (let i = i0; i <= i1; i++) { const j = i - i0 + 1, up = prev[j]; cur[j] = own(i, k) ? 0 : 1 + Math.min(cur[j - 1], up, diag); diag = up; if (cur[j] >= BAD) for (let q = 0; q < BAD; q++) for (let p = 0; p < BAD; p++) if (g[i - p + (k - q) * nx] !== 1) return true; } [prev, cur] = [cur, prev]; } return false; };
      const spare = (R) => { let m = 0; for (let k = R[2]; k <= R[3]; k++) for (let i = R[0]; i <= R[1]; i++) if (!own(i, k) && g[i + k * nx] !== 1) m++; return m; };
      const go = (R0, depth) => {
        const R = back(trim(R0)); if (!R) return; if (depth > 6 || !bad(R)) { out.push(R); return; }
        const [i0, i1, k0, k1] = R; let best = null;
        for (const ax of ['x', 'z']) {
          const lo = ax === 'x' ? i0 : k0, hi = ax === 'x' ? i1 : k1, a = ax === 'x' ? k0 : i0, b = ax === 'x' ? k1 : i1, at = (e, q) => (ax === 'x' ? own(e, q) : own(q, e)); let last = null;
          for (let e = lo; e <= hi; e++) {
            let n = 0; for (let q = a; q <= b; q++) n += at(e, q);
            if (last != null && Math.abs(n - last) >= 6 && e - lo >= 4 && hi - e >= 4) {
              const kids = (ax === 'x' ? [[i0, e - 1, k0, k1], [e, i1, k0, k1]] : [[i0, i1, k0, e - 1], [i0, i1, e, k1]]).map(trim).filter(Boolean); let meet = 0; for (let q = a; q <= b; q++) meet += at(e, q) && at(e - 1, q);
              const v = (ax === 'x' ? gx0 : gz0) + e * c, small = kids.reduce((m, q) => m + ((q[1] - q[0] + 1) * (q[3] - q[2] + 1) < 1200 || Math.min(q[1] - q[0], q[3] - q[2]) < 22 ? 300 : 0), 0);
              const across = ops.some((w) => { const zw = Math.abs(Math.cos(w.yaw - th)) > 0.7; if (zw !== (ax === 'x')) return false; const s = ax === 'x' ? X(w.x, w.z) : Z(w.x, w.z), o = ax === 'x' ? Z(w.x, w.z) : X(w.x, w.z), g0 = ax === 'x' ? gz0 : gx0; return Math.abs(s - v) < MM(w.w / 2 + 60) && o > g0 + a * c - MM(500) && o < g0 + (b + 1) * c + MM(500); });
              const score = kids.reduce((m, q) => m + spare(q), 0) + small + (across ? 1600 : 0) + meet * 0.5; if (!best || score < best.score) best = { score, ax, e };
            }
            last = n;
          }
        }
        if (!best) { out.push(R); return; }
        const { ax, e } = best; let s = null; const a = ax === 'x' ? k0 : i0, b = ax === 'x' ? k1 : i1, base = ax === 'x' ? gz0 : gx0, runs = [];
        for (let q = a; q <= b + 1; q++) { const m = q <= b && (ax === 'x' ? own(e, q) && own(e - 1, q) : own(q, e) && own(q, e - 1)); if (m && s == null) s = q; else if (!m && s != null) { if (q - s >= 8) runs.push([s, q]); s = null; } }
        for (const [p, q] of runs) cuts.push({ ax, at: (ax === 'x' ? gx0 : gz0) + e * c, from: base + p * c, to: base + q * c });
        go(ax === 'x' ? [i0, e - 1, k0, k1] : [i0, i1, k0, e - 1], depth + 1); go(ax === 'x' ? [e, i1, k0, k1] : [i0, i1, e, k1], depth + 1);
      };
      go([h.i0, h.i1, h.k0, h.k1], 0); if (out.length === 1) return [{ ...h, i0: out[0][0], i1: out[0][1], k0: out[0][2], k1: out[0][3], cuts: [] }];
      const rooms2 = out.filter((R) => (R[1] - R[0] + 1) >= 18 && (R[3] - R[2] + 1) >= 18 && (R[1] - R[0] + 1) * (R[3] - R[2] + 1) >= 800);
      for (const q of cuts) {
        // (its doorway: 900, or — to a bay less than 2 m deep — nearly the whole width; clear of the stairs, of the other partitions' ends)
        const by = rooms2.filter((R) => { const [p, n, lo, hi] = q.ax === 'x' ? [gx0 + R[0] * c, gx0 + (R[1] + 1) * c, gz0 + R[2] * c, gz0 + (R[3] + 1) * c] : [gz0 + R[2] * c, gz0 + (R[3] + 1) * c, gx0 + R[0] * c, gx0 + (R[1] + 1) * c]; return (Math.abs(p - q.at) < MM(5) || Math.abs(n - q.at) < MM(5)) && lo < q.to - MM(400) && hi > q.from + MM(400); });
        const len = q.to - q.from, bay = by.some((R) => (q.ax === 'x' ? R[1] - R[0] : R[3] - R[2]) < 40), dw = bay ? Math.max(MM(700), Math.min(MM(3000), len - MM(300))) : MM(900);
        if (by.length < 2 || len < dw + MM(100)) continue; const free = (v) => !flat.some(([p0, p1, q0, q1]) => (q.ax === 'x' ? q.at > p0 - MM(300) && q.at < p1 + MM(300) && q1 > v && q0 < v + dw : q.at > q0 - MM(300) && q.at < q1 + MM(300) && p1 > v && p0 < v + dw)) && !cuts.some((o) => o !== q && o.ax !== q.ax && o.at > v - MM(60) && o.at < v + dw + MM(60) && q.at > o.from - MM(100) && q.at < o.to + MM(100));
        let v = q.from + (bay ? (len - dw) / 2 : Math.min(MM(500), (len - dw) / 2)); if (!free(v)) for (let s = q.from + MM(50); s <= q.to - dw - MM(50); s += MM(100)) if (free(s)) { v = s; break; }
        q.door = [v, v + dw];
      }
      return rooms2.map((R) => ({ ...h, i0: R[0], i1: R[1], k0: R[2], k1: R[3], cuts }));
    };
    for (const h of halls.flatMap(pieces)) {
      // its faces: the edges of its cells (the masonry drawn a little fat: they stand a hair in front of it)
      const x0 = gx0 + h.i0 * c, x1 = gx0 + (h.i1 + 1) * c, z0 = gz0 + h.k0 * c, z1 = gz0 + (h.k1 + 1) * c;
      // the openings on its walls: [side, from, to (along the wall, house axes), y0, y1, door, w]
      const on = [];
      for (const w of ops) {
        const px = X(w.x, w.z), pz = Z(w.x, w.z), hw = MM(w.w) / 2, y0 = w.y - floor, y1 = y0 + MM(w.h), door = isDoor(w.key), tol = MM((w.t || 300) / 2 + 250), zw = Math.abs(Math.cos(w.yaw - th)) > 0.7, inX = px + hw > x0 + MM(150) && px - hw < x1 - MM(150), inZ = pz + hw > z0 + MM(150) && pz - hw < z1 - MM(150);
        if (zw && Math.abs(pz - z1) < tol && inX) on.push(['+z', px - hw, px + hw, y0, y1, door, w]);
        else if (zw && Math.abs(pz - z0) < tol && inX) on.push(['-z', px - hw, px + hw, y0, y1, door, w]);
        else if (!zw && Math.abs(px - x1) < tol && inZ) on.push(['+x', pz - hw, pz + hw, y0, y1, door, w]);
        else if (!zw && Math.abs(px - x0) < tol && inZ) on.push(['-x', pz - hw, pz + hw, y0, y1, door, w]);
      }
      // cut into rooms: [x0, x1, z0, z1, parts: { side: 'ext' | partition }]
      const leaves = [], parts = h.cuts.slice();
      const split = (R, depth = 0) => {
        const [a0, a1, b0, b1] = R, wX = a1 - a0, wZ = b1 - b0, area = wX * wZ / MM(1000) / MM(1000);
        const touch = { '+z': Math.abs(b1 - z1) < 1e-6, '-z': Math.abs(b0 - z0) < 1e-6, '+x': Math.abs(a1 - x1) < 1e-6, '-x': Math.abs(a0 - x0) < 1e-6 };
        const opsIn = (side, lo, hi) => (touch[side] ? on.filter((o) => o[0] === side && o[2] > lo && o[1] < hi) : []);
        const sides = { '+z': opsIn('+z', a0, a1), '-z': opsIn('-z', a0, a1), '+x': opsIn('+x', b0, b1), '-x': opsIn('-x', b0, b1) };
        // (the partitions already cut, as blank walls: a room needs one without windows)
        const blank = Object.values(sides).some((v) => !v.length);
        if ((area <= 26 && blank) || area < 9 || depth > 4) { leaves.push(R); return; }
        let best = null;
        for (const ax of ['x', 'z']) {
          const L = ax === 'x' ? wX : wZ, lo = ax === 'x' ? a0 : b0;
          if (L < MM(5400)) continue;
          for (let tt = lo + MM(2600); tt <= lo + L - MM(2600); tt += MM(100)) {
            // (not across an opening: the partition meets the outer wall clear of it)
            const meets = (sd) => (sd === '+z' ? Math.abs(b1 - z1) < 1e-6 : sd === '-z' ? Math.abs(b0 - z0) < 1e-6 : sd === '+x' ? Math.abs(a1 - x1) < 1e-6 : Math.abs(a0 - x0) < 1e-6);
            const hitsOp = on.some((o) => (ax === 'x' ? o[0][1] === 'z' : o[0][1] === 'x') && meets(o[0]) && tt > o[1] - MM(150) && tt < o[2] + MM(150));
            if (hitsOp || h.cuts.some((q) => q.door && q.ax !== ax && tt > q.door[0] - MM(150) && tt < q.door[1] + MM(150) && (ax === 'x' ? q.at > b0 - MM(5) && q.at < b1 + MM(5) : q.at > a0 - MM(5) && q.at < a1 + MM(5))) || flat.some(([p0, p1, q0, q1]) => (ax === 'x' ? tt > p0 - MM(100) && tt < p1 + MM(100) && q1 > b0 && q0 < b1 : tt > q0 - MM(100) && tt < q1 + MM(100) && p1 > a0 && p0 < a1))) continue;
            const A = ax === 'x' ? [a0, tt, b0, b1] : [a0, a1, b0, tt], B = ax === 'x' ? [tt, a1, b0, b1] : [a0, a1, tt, b1];
            const glass = (Rr) => on.filter((o) => !o[5] && ((o[0][1] === 'z' && o[1] < Rr[1] && o[2] > Rr[0] && (o[0] === '+z' ? Math.abs(Rr[3] - z1) < 1e-6 : Math.abs(Rr[2] - z0) < 1e-6)) || (o[0][1] === 'x' && o[1] < Rr[3] && o[2] > Rr[2] && (o[0] === '+x' ? Math.abs(Rr[1] - x1) < 1e-6 : Math.abs(Rr[0] - x0) < 1e-6)))).length;
            const opp = ax === 'x' ? sides['+x'].length && sides['-x'].length : sides['+z'].length && sides['-z'].length;
            const score = Math.abs((tt - lo) / L - 0.5) + (glass(A) && glass(B) ? 0 : 2) + (L >= Math.max(wX, wZ) ? 0 : 0.3) - (opp ? 0.6 : 0);
            if (!best || score < best.score) best = { score, ax, tt, A, B };
          }
        }
        if (!best) { leaves.push(R); return; }
        // the partition, its doorway near one end (the middle of the wall left for the furniture)
        const len = best.ax === 'x' ? wZ : wX, s0 = best.ax === 'x' ? b0 : a0, dw = MM(900), clearAt = (v) => !flat.some(([p0, p1, q0, q1]) => (best.ax === 'x' ? best.tt > p0 - MM(800) && best.tt < p1 + MM(800) && q1 > v && q0 < v + dw : best.tt > q0 - MM(800) && best.tt < q1 + MM(800) && p1 > v && p0 < v + dw));
        let dp = s0 + Math.min(MM(500), len * 0.15); if (!clearAt(dp)) for (let v = s0 + MM(200); v < s0 + len - dw - MM(200); v += MM(100)) if (clearAt(v)) { dp = v; break; }
        parts.push({ ax: best.ax, at: best.tt, from: s0, to: s0 + len, door: [dp, dp + dw] });
        split(best.A, depth + 1); split(best.B, depth + 1);
      };
      split([x0, x1, z0, z1]);
      for (const [a0, a1, b0, b1] of leaves) {
        // each wall of the room: the house's own (outside) or a partition; its openings (doors of the partitions too)
        const wallOf = (side) => {
          const ax = side[1] === 'z' ? 'z' : 'x', at = side === '+z' ? b1 : side === '-z' ? b0 : side === '+x' ? a1 : a0, lo = ax === 'z' ? a0 : b0, hi = ax === 'z' ? a1 : b1;
          const pts = parts.filter((q) => q.ax === ax && Math.abs(q.at - at) < MM(5) && q.from < hi - MM(5) && q.to > lo + MM(5)), got = on.filter((o) => o[0] === side && o[2] > lo && o[1] < hi);
          // (a wall part partition, part the house's own: its openings both; it is the house's when it has a window)
          const mixed = pts.reduce((m, q) => m + Math.min(hi, q.to) - Math.max(lo, q.from), 0) < hi - lo - MM(350), pt = pts.length > 0 && !(mixed && got.length);
          const open = pts.filter((q) => q.door && q.door[1] > lo && q.door[0] < hi).map((q) => [q.door[0], q.door[1], 0, MM(2100), true, null, MM(100)]);
          if (!pts.length || mixed) open.push(...got.map((o) => [Math.max(lo, o[1]), Math.min(hi, o[2]), o[3], o[4], o[5], o[6]]));
          if (!pts.length || mixed) {
            // (a doorway in the masonry: open at a hand's height, closed over the doors — the lintel)
            const dir = side[0] === '+' ? 1 : -1;
            let run = null;
            const runs = [];
            for (let v = lo + MM(25); v <= hi; v += MM(50)) {
              const at2 = at + dir * MM(120), xx = ax === 'z' ? v : at2, zz = ax === 'z' ? at2 : v;
              const gap = cellAt(g, xx, zz) === 1 && cellAt(g12, xx, zz) !== 1;
              if (gap && !run) run = [v, v]; else if (gap) run[1] = v; else if (run) { runs.push(run); run = null; }
            }
            if (run) runs.push(run);
            // (451: a gap in a wall not closed yet, open up to the slab: left open, no plaster across it)
            if (h.open) { let s = null; for (let v = lo + MM(25); v <= hi + MM(50); v += MM(50)) { const at2 = at + dir * MM(120), bare = v <= hi && cellAt(g, ax === 'z' ? v : at2, ax === 'z' ? at2 : v) !== 1 && !pts.some((q) => v > q.from - MM(100) && v < q.to + MM(100)); if (bare && s == null) s = v; else if (!bare && s != null) { if (v - s > MM(450)) open.push([s - MM(25), v - MM(25), 0, MM(3300), true, null, 0]); s = null; } } }
            for (const [s0, s1] of runs) if (s1 - s0 > MM(450)) {
              // (how thick the wall is there: through it beside the doorway — the doorway lined to its middle from each room)
              let n = 0; for (const e of [s0 - MM(150), s1 + MM(150)]) { let m = 0; for (let j = 0; j < 14; j++) { const at2 = at + dir * MM(25 + 50 * j); if (cellAt(g12, ax === 'z' ? e : at2, ax === 'z' ? at2 : e) !== 1) break; m++; } n = Math.max(n, m); }
              open.push([s0 - MM(25), s1 + MM(25), 0, Math.min(MM(2100), top - floor - MM(300)), true, null, MM(50 * Math.min(n, 9))]);
            }
          }
          return { ext: !pt, open, lo, hi };
        };
        const walls = { '+z': wallOf('+z'), '-z': wallOf('-z'), '+x': wallOf('+x'), '-x': wallOf('-x') };
        const glassOn = (k) => walls[k].ext ? walls[k].open.filter((o) => !o[4]).reduce((sum, o) => sum + (o[1] - o[0]) * (o[3] - o[2]), 0) : 0;
        // (a room with a garage door in its wall is the garage: its front that wall, the car facing it)
        const gWall = Object.keys(walls).find((k) => walls[k].ext && walls[k].open.some((q) => q[5] && DOORS[q[5].key]?.garage));
        const front = gWall || Object.keys(walls).sort((p, q) => glassOn(q) - glassOn(p))[0];
        // the room's own frame: o on its front wall's inner face, u along it, n out through it
        const nW = W(front === '+x' ? 1 : front === '-x' ? -1 : 0, front === '+z' ? 1 : front === '-z' ? -1 : 0), u = new THREE.Vector3(nW.z, 0, -nW.x);
        const corners = [W(a0, b0), W(a1, b0), W(a0, b1), W(a1, b1)], o = corners.reduce((m, q) => (q.dot(nW) > m.dot(nW) + 1e-9 ? q : m)).clone();
        const A = corners.map((q) => q.clone().sub(o).dot(u)), Dd = corners.map((q) => -q.clone().sub(o).dot(nW));
        const ra0 = Math.min(...A), ra1 = Math.max(...A), D = Math.max(...Dd);
        // (its walls in its own frame: F the front, B the back, L at a0, R at a1; openings along them in a / d)
        const toRoom = (k) => {
          const wl = walls[k], n2 = W(k === '+x' ? 1 : k === '-x' ? -1 : 0, k === '+z' ? 1 : k === '-z' ? -1 : 0);
          const role = n2.dot(nW) > 0.5 ? 'F' : n2.dot(nW) < -0.5 ? 'B' : n2.dot(u) > 0 ? 'R' : 'L';
          const along = (v) => { const P = k[1] === 'z' ? W(v, k === '+z' ? b1 : b0) : W(k === '+x' ? a1 : a0, v), q = P.sub(o); return role === 'F' || role === 'B' ? q.dot(u) : -q.dot(nW); };
          return [role, { ext: wl.ext, open: wl.open.map((q) => { const s0 = along(q[0]), s1 = along(q[1]); return [Math.min(s0, s1) / S, Math.max(s0, s1) / S, q[2] / S, q[3] / S, q[4], (q[6] || (q[5] && wl.ext ? frameIn(q[5]) : 0)) / S, !!q[5], q[5]?.id]; }) }];
        };
        const rw = Object.fromEntries(Object.keys(walls).map(toRoom));
        const fw = walls[front].open.filter((q) => !q[4] && q[5]).map((q) => q[5]);
        const rwins = Object.values(walls).flatMap((wl) => (wl.ext ? wl.open.filter((q) => !q[4] && q[5]).map((q) => q[5]) : []));
        // (the ceiling: up from the middle of the room — beside the flight and its well where they are in it)
        let ceil = top;
        for (const [fx, fz] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.8], [0.2, 0.8], [0.8, 0.2], [0.5, 0.95], [0.5, 0.05]]) {
          const px = a0 + (a1 - a0) * fx, pz = b0 + (b1 - b0) * fz; if (flat.some(([p0, p1, q0, q1]) => px > p0 - MM(150) && px < p1 + MM(150) && pz > q0 - MM(150) && pz < q1 + MM(150))) continue;
          const hit = cast(objs, W(px, pz).setY(floor + MM(1200)), new THREE.Vector3(0, 1, 0), MM(4000)); if (hit && hit.point.y < ceil) ceil = hit.point.y; break;
        }
        const mine = keep.map((q) => { const v = q.pts.map(([x, z]) => new THREE.Vector3(x, 0, z).sub(o)), a = v.map((p) => p.dot(u) / S), d = v.map((p) => -p.dot(nW) / S), R = [Math.max(ra0 / S, Math.min(...a)), Math.min(ra1 / S, Math.max(...a)), Math.max(0, Math.min(...d)), Math.min(D / S, Math.max(...d))]; return { at: q.at, h: q.h, th: q.th, r: R, dir: q.dir && [q.dir[0] * u.x + q.dir[1] * u.z, -(q.dir[0] * nW.x + q.dir[1] * nW.z)] }; }).filter((q) => q.r[1] - q.r[0] > 60 && q.r[3] - q.r[2] > 60);
        // (451: never over the slab above, wherever in the room it is)
        for (const b of over) if ([[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].some(([fx, fz]) => { const p = W(a0 + (a1 - a0) * fx, b0 + (b1 - b0) * fz); return beltContains(b, p.x, p.z); })) ceil = Math.min(ceil, b.top);
        ceil = Math.min(floor + MM(3300), Math.max(floor + MM(2400), ceil));
        rooms.push({ keep: mine, garage: !!gWall, wins: rwins, fwins: fw, yaw: Math.atan2(nW.x, nW.z), floor, ceil, D, o, u, n: nW, a0: ra0, a1: ra1, walls: rw, big: fw.some((w) => !(WINDOWS[w.key] || {}).sill), glass: glassOn(front), door: Object.values(walls).some((wl) => wl.ext && wl.open.some((q) => q[4])) });
      }
    }
  }
  // (a window with no masonry round it — a wall not laid of blocks: the room behind it a box of our own)
  for (const w of wins) {
    // (451: only there — a box of 4,2 m behind a window of masonry stood out through the walls)
    if (walled.has(w) || rooms.some((r) => r.wins.includes(w))) continue;
    const floor = fl.get(w), nW = new THREE.Vector3(Math.sin(w.yaw), 0, Math.cos(w.yaw)), u = new THREE.Vector3(nW.z, 0, -nW.x);
    const o = new THREE.Vector3(w.x, 0, w.z).addScaledVector(nW, -MM((w.t || 300) / 2)), hw = w.w / 2, y0 = (w.y - floor) / S;
    const a0 = MM(-hw - 1500), a1 = MM(hw + 1500), D = MM(4200), part = (L) => ({ ext: false, open: [], len: L });
    rooms.push({ wins: [w], fwins: [w], yaw: w.yaw, floor, ceil: floor + MM(2800), D, o, u, n: nW, a0, a1, walls: { F: { ext: true, open: [[-hw, hw, y0, y0 + w.h, false]] }, B: part(), L: part(), R: part() }, big: !(WINDOWS[w.key] || {}).sill, glass: w.w * w.h, door: false });
  }
  // (each room its kind, as a home is planned — the owner, 449: «логичную»: where the stairs come and the way in — the hall; on the ground
  // floor the living room behind the most glass, the kitchen the next one — or in the living room itself when there is no other; upstairs
  // the bedrooms, the largest the parents'; a house of one floor has its bedroom there)
  const lvls = [...new Set(rooms.map((r) => Math.round(r.floor / MM(1500))))].sort((p, q) => p - q);
  const hs = houseSeed(rooms);
  // (a row of sections, 446: each a home of its own — its living room, its kitchen, its bedrooms)
  const row = projectOf(app), sec = (r) => (row?.secs ? secOf(row, r.o.x + r.u.x * (r.a0 + r.a1) / 2 - r.n.x * r.D / 2) : 0);
  // (the bathroom, 450: the smallest room with a window that is left on the floor — one a floor, where the home has rooms enough)
  const bathOf = (rest, m2) => { const b = rest.filter((r) => m2(r) >= 3.5 && !r.keep?.some((q) => q.at !== 'over') && !r.door).sort((p, q) => !!p.big - !!q.big || m2(p) - m2(q))[0]; if (b) b.kind = 'bath'; return rest.filter((r) => r !== b); };
  for (const lv of lvls) for (const home of new Set(rooms.map(sec))) {
    const on = rooms.filter((r) => sec(r) === home && Math.round(r.floor / MM(1500)) === lv).sort((p, q) => !!p.garage - !!q.garage || 0).sort((p, q) => q.glass * (q.a1 - q.a0) * q.D - p.glass * (p.a1 - p.a0) * p.D);
    const m2 = (r) => (r.a1 - r.a0) * r.D / S / S / 1e6, side = (r) => Math.min(r.a1 - r.a0, r.D) / S;
    on.forEach((r) => { r.lv = lvls.indexOf(lv); r.seed = mix(hs, Math.round(r.o.x * 1e4), Math.round(r.o.z * 1e4), r.lv * 7919); r.kind = r.garage ? 'garage' : null; });
    let rest = on.filter((r) => !r.garage);
    const halls = rest.filter((r) => !r.glass || (r.keep?.some((q) => q.at !== 'over') && m2(r) < 22) || (r.door && side(r) < 2400) || side(r) < 1700);
    if (rest.length > halls.length) { for (const r of halls) r.kind = 'hall'; rest = rest.filter((r) => !r.kind); } else for (const r of rest.filter((q) => !q.glass)) { r.kind = 'hall'; rest = rest.filter((q) => q !== r); }
    const above = rooms.some((r) => sec(r) === home && r.glass && Math.round(r.floor / MM(1500)) > lv);
    if (lvls.indexOf(lv) === 0) {
      const L = rest.shift(); if (!L) continue;
      L.kind = 'living';
      // (one floor and two rooms: the other one the bedroom, the kitchen in the living room)
      const big = rest.filter((r) => m2(r) >= 6.5).sort((p, q) => m2(q) - m2(p)), K = (above || rest.length > 1 || m2(L) < 18) ? big[big.length > 1 && !above ? 1 : 0] : null;
      if (K) { K.kind = 'kitchen'; rest = rest.filter((r) => r !== K); } else L.open = true;
      // (a room walked through from the street, three doors and more in it: the hall, not a bedroom)
      for (const r of rest) if (r.door && Object.values(r.walls).flatMap((w) => w.open).filter((q) => q[4]).length >= 3) r.kind = 'hall'; rest = rest.filter((r) => !r.kind);
      if (rest.length > (above ? 0 : 1)) rest = bathOf(rest, m2);
      const next = above ? ['study', 'bed', 'kids'] : ['bed', 'kids', 'study', 'bed']; rest.sort((p, q) => m2(q) - m2(p)).forEach((r, i) => { r.kind = next[i % next.length]; });
    } else {
      if (rest.length > 2) rest = bathOf(rest, m2);
      const next = hs % 2 ? ['bed', 'kids', 'study', 'kids'] : ['bed', 'kids', 'kids', 'study']; rest.sort((p, q) => m2(q) - m2(p)).forEach((r, i) => { r.kind = next[i % next.length]; });
    }
  }
  for (const r of rooms) r.timber = timberFloor(app.objects, r.o.x, r.o.z) != null;
  return rooms;
}
// the stairs as the rooms see them (world corners [x, z]): the flight, the floor before its foot, the landing it comes up to
function flightsOf(app) {
  return app.objects.all('stair').filter((r) => r.dir && r.y1 != null).map((r) => {
    const N = stairNums(r), sp = r.D ? r.D / 2 : 0, w = sp || r.w / 2, a0 = sp ? -sp : 0, a1 = sp || N.L, [ux, uz] = r.dir;
    const P = (a, b) => [r.x + (ux * a - uz * b) * S, r.z + (uz * a + ux * b) * S], box = (p, q) => [P(p, -w), P(q, -w), P(q, w), P(p, w)];
    return { y0: r.y0, y1: r.y1, dir: r.dir, run: box(a0, a1), foot: box(a0 - 900, a0), land: box(a1, a1 + 900) };
  });
}
// a lamp's model cut at the ceiling: what is over it brought down to it (its cord only; the geometry baked in plain floats — the packed one can't hold it)
function cutTop(scene, top) {
  scene.updateMatrixWorld(true); const inv = scene.matrixWorld.clone().invert(), v = new THREE.Vector3(), k = scene.scale.y;
  scene.traverse((o) => {
    if (!o.isMesh) return; const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), src = o.geometry.attributes.position, p = new Float32Array(src.count * 3); let hit = false; const back = m.clone().invert();
    for (let i = 0; i < src.count; i++) { v.fromBufferAttribute(src, i).applyMatrix4(m); if (v.y > top / k) { v.y = top / k; hit = true; } v.applyMatrix4(back); p.set([v.x, v.y, v.z], i * 3); }
    if (hit) { o.geometry = o.geometry.clone(); o.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); o.userData.cut = 1; }
  });
}
function mix(...v) { let h = 2166136261; for (const x of v) { h ^= x & 0xffffffff; h = Math.imul(h, 16777619); h ^= h >>> 13; } return (h >>> 0) % 2147483646 + 1; }
function rnd1(s) { return ((s * 16807) % 2147483647) / 2147483647; }
function houseSeed(rooms) { return mix(rooms.length, ...rooms.flatMap((r) => r.wins.map((w) => Math.round(w.x * 1e3) + Math.round(w.z * 1e3) * 31))); }

// ---- the styles -------------------------------------------------------------------------------------------
// walls (paints), the accent walls it likes, its floors (deck textures and their tint), fabrics, the
// kitchen's fronts, curtains, rugs, the pictures' colours, its papers, its lamps
export const STYLES = {
  scandi: { walls: [0xf3f0ea, 0xeeeae3, 0xf6f4ef], accent: ['slats', 'paint', 'paper', 'paint'], paint: [0xb9c4b1, 0xd8cdbd, 0xa9b8c2, 0xe3d3c3], floor: [['oakporc', 0xf0e6da], ['oakporc', 0xe6d8c6]], slat: ['oakporc', 0xe8dccb], fab: [0xc9c4bb, 0x9ea4a8, 0xdcd4c7], kit: [0xf2f1ec, 0xdad6cf, 0xb9c4b1], top: 0xe0d2bc, curtain: [0xf3efe7, 0xe6e0d4], rug: [0xd8d1c4, 0xa6adb0, 0xcbbfae], art: [[0x8fa3ad, 0xd6b48c, 0x2f3b45], [0xc9a27e, 0x6d7f6a, 0xe6d5c3]], paper: ['stripes', 'linen', 'dots', 'herring'], pend: ['pend_dome', 'pend_globo', 'pend_linear'] },
  japandi: { walls: [0xebe4d8, 0xe6ddcf], accent: ['slats', 'slats', 'paint'], paint: [0xcdbba2, 0xb8a58c, 0x9a9183], floor: [['teak', 0xd9c4ab], ['oakporc', 0xd8c3a8]], slat: ['walnut', 0xb89b80], fab: [0xd6cbb8, 0xb3a690, 0x8c8172], kit: [0xd8cdbb, 0x6f6458, 0xe9e2d6], top: 0x7a6552, curtain: [0xe6dccb, 0xd2c4ad], rug: [0xcbbfa9, 0xa79a84], art: [[0x3b3631, 0xa88b6a, 0xe2d6c4], [0x6d6a55, 0xc2a37f, 0x2d2a26]], paper: ['linen', 'arches', 'herring'], pend: ['pend_dome', 'pend_linear', 'pend_bar'] },
  loft: { walls: [0xb9b6b0, 0xa9a6a0, 0xcbc7c0], accent: ['brick', 'concrete', 'slats', 'paint'], paint: [0x3d4246, 0x5a4a3e, 0x2f3a36], floor: [['walnut', 0xc9b29a], ['wenge', 0xd6c3ad]], slat: ['wenge', 0x9b8a7a], fab: [0x5a5652, 0x7a5b45, 0x3d4044], kit: [0x2f3133, 0x3e4a43, 0x5c5f61], top: 0x8a7a6a, curtain: [0x55585b, 0x8a857c], rug: [0x6f6a64, 0x8f7a63, 0x4a4d50], art: [[0xd9502b, 0x1f2328, 0xe6e2da], [0xe4b33b, 0x2a3640, 0xb7b0a4]], paper: ['geo', 'herring'], pend: ['pend_industrial', 'pend_loft', 'pend_bar'] },
  classic: { walls: [0xece5d9, 0xe6ddd0, 0xf1ebe1], accent: ['mould', 'paper', 'mould', 'paint'], paint: [0x6d7f8c, 0x8a9a85, 0xc4a99a, 0x2f4a5c], floor: [['oakporc', 0xd8c2a3], ['teak', 0xc8ae8f]], slat: ['walnut', 0xb59c84], fab: [0x2f4a5c, 0x40594a, 0xcdbfa8, 0x8a5c55], kit: [0xe9e4da, 0x8a9a85, 0x2f4a5c], top: 0xe8e4de, curtain: [0xd9ccb6, 0xbfa98c, 0x8a9a85], rug: [0xc9b79b, 0x8b6f5a, 0x6d7f8c], art: [[0x5c6e5a, 0xc7a46b, 0x2e2a25], [0x8a5c55, 0xd8c3a0, 0x33465a]], paper: ['stripes', 'leaves', 'arches'], pend: ['pend_globo', 'pend_dome'] },
  minimal: { walls: [0xf7f7f5, 0xf1f1ef], accent: ['paint', 'slats', 'concrete'], paint: [0x2b2d2f, 0xd9d9d6, 0x8c9094], floor: [['grey', 0xe0dedb], ['oakporc', 0xf2ebe3]], slat: ['wenge', 0x50504e], fab: [0xdedcd8, 0x2e3032, 0xb8b6b2], kit: [0xf4f4f2, 0x2b2d2f, 0xc9c7c3], top: 0x2b2d2f, curtain: [0xf5f5f2, 0xd8d6d2], rug: [0xd6d4d0, 0x8e8c88], art: [[0x111111, 0xd9d9d6, 0xb0aea9], [0x2b2d2f, 0xc79f74, 0xf0eee9]], paper: ['linen', 'stripes'], pend: ['pend_linear', 'pend_dome', 'pend_bar'] },
  boho: { walls: [0xf0e6d8, 0xead9c4], accent: ['paper', 'paint', 'paper'], paint: [0xc07b5a, 0xd9a47c, 0x8f9a72, 0xcf9f6b], floor: [['teak', 0xdcc2a2], ['oakporc', 0xe2cdb3]], slat: ['oakporc', 0xd5bc9c], fab: [0xd9c4a5, 0xb36f4f, 0x8f9a72], kit: [0xe9dfcf, 0x8f9a72, 0xc07b5a], top: 0xc9b08f, curtain: [0xeadcc5, 0xd9b48f], rug: [0xc98e64, 0xd9c4a5, 0x8f9a72], art: [[0xc07b5a, 0xe6c79c, 0x5b6b4f], [0xd99a6c, 0x8f9a72, 0xf2e3cc]], paper: ['leaves', 'arches', 'dots', 'geo'], pend: ['pend_globo', 'pend_dome', 'pend_industrial'] },
};
export const STYLE_NAMES = { scandi: 'Скандинавский', japandi: 'Джапанди', loft: 'Лофт', classic: 'Современная классика', minimal: 'Минимализм', boho: 'Бохо' };
const KIDS = { walls: [0xf6f1e8, 0xf2ece4], paint: [0xbfd8e6, 0xf2d0c4, 0xd8e6c4, 0xf3e2a9, 0xd6cbe6], inks: [[0xf2b5a7, 0xa7cbe0, 0xf5d88f], [0x9cc3e4, 0xffffff, 0xf2c48d], [0xa8d5ba, 0xf2b5a7, 0xd6cbe6]], fab: [0xa7cbe0, 0xf2b5a7, 0xa8d5ba, 0xf5d88f], rug: [0xa7cbe0, 0xf2b5a7, 0xa8d5ba, 0xf5d88f, 0xd6cbe6] };

// ---- the room built ---------------------------------------------------------------------------------------
const WARM = new THREE.Color(0xffd9ae);
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const hex = (c) => '#' + new THREE.Color(c).getHexString();

// a floor of boards (449): 12 of 160 mm across, 1–2 m long, their ends staggered, each cut from its own place of the wood, a shade lighter or darker, the joints dark;
// the wood quietened (a red floor glowed like brick at night). One canvas of 1,92 × 2,4 m for the house; tint — the style's
const FLOORS = {};
function boards(name, tint) {
  const key = name + tint; if (FLOORS[key]) return FLOORS[key];
  const cw = 768, ch = 960, t = canvasTex(cw, ch, (g) => { g.fillStyle = '#b79a78'; g.fillRect(0, 0, cw, ch); }, true); t.anisotropy = 8; FLOORS[key] = t;
  const im = new Image(); im.onload = () => {
    const g = t.image.getContext('2d'), rnd = (() => { let s = 91; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), bw = cw / 12, across = name === 'teak';   // (the teak's grain runs up the picture, the others' across it)
    for (let i = 0; i < 12; i++) {
      let y = -rnd() * ch * 0.5 - (i % 3) * ch * 0.21; const cuts = [];
      while (y < ch) { const L = ch * (0.5 + 0.33 * rnd()); cuts.push([y, L]); y += L; }
      for (const [y0, L] of cuts) {
        const sx = rnd() * 800, sy = rnd() * 200, w = 90, l = 800; g.save(); g.translate(i * bw, y0);
        if (across) g.drawImage(im, sx, sy, w, l, 0, 0, bw, L); else { g.rotate(Math.PI / 2); g.drawImage(im, sy, sx, l, w, 0, -bw, L, bw); }
        g.restore(); const v = (rnd() - 0.5) * 0.15; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(i * bw, y0, bw, L);
        g.fillStyle = 'rgba(30,18,8,0.4)'; g.fillRect(i * bw, y0, bw, 1);
      }
      g.fillStyle = 'rgba(30,18,8,0.38)'; g.fillRect(i * bw, 0, 1, ch);
    }
    const c = new THREE.Color(tint); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#' + c.getHexString(); g.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'saturation'; g.globalAlpha = name === 'oakporc' || name === 'grey' ? 0.18 : 0.45; g.fillStyle = '#808080'; g.fillRect(0, 0, cw, ch); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; t.needsUpdate = true;
  }; im.src = `assets/textures/deck/${name}/col.jpg`;
  return t;
}
// tiles of a bathroom, 1,2 × 1,2 m of them: on the walls 600 × 300 laid in a running bond, on the floor 600 × 600; joints of 3 mm, each a touch lighter or darker
const TILES = {};
function tiles(col, floor) {
  const key = col + (floor ? 'f' : 'w'); if (TILES[key]) return TILES[key];
  const c = new THREE.Color(col), dark = c.clone().multiplyScalar(0.78), spread = 0.3126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.6 ? 0.02 : 0.06, n = 512, w = n / 2, h = floor ? n / 2 : n / 4; let s = 17; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return (TILES[key] = canvasTex(n, n, (g) => {
    g.fillStyle = '#' + dark.getHexString(); g.fillRect(0, 0, n, n);
    for (let j = 0; j * h < n; j++) for (let i = -1; i < 2; i++) {
      const x = i * w + (!floor && j % 2 ? w / 2 : 0), v = 1 - spread + spread * ((((i + 2) % 2) * 3 + j * 5) % 7) / 6; g.fillStyle = '#' + c.clone().multiplyScalar(v).getHexString(); g.fillRect(x + 0.7, j * h + 0.7, w - 1.4, h - 1.4);
      if (floor) for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},0.035)`; g.fillRect(x + 4 + rnd() * (w - 60), j * h + 4 + rnd() * (h - 20), 10 + rnd() * 40, 2 + rnd() * 8); }
    }
  }, true));
}
// how much of a model's material is metal (the mean of its map × its factor), once a map: its map goes, and what is not metal must not stay so — black (452)
const METAL = new WeakMap();
function metalOf(m) {
  const T = m.metalnessMap, I = T?.image; if (!I) return m.metalness; if (METAL.has(I)) return METAL.get(I) * m.metalness;
  let v = 0; try { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(I, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; for (let i = 2; i < d.length; i += 4) v += d[i] / 255 / 256; } catch { v = 0; }
  METAL.set(I, v); return v * m.metalness;
}
// how a lamp lights a wall and a ceiling: brighter toward its middle, darker in the corners (u along it, v up); by day the corners a little shaded
let LIT = null, SHADE = null;
const litTex = () => LIT || (LIT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, w, h); const q = g.createRadialGradient(w / 2, h * 0.42, 4, w / 2, h * 0.42, w * 0.62); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,255,255,0.72)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }));
const shadeTex = () => SHADE || (SHADE = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (const [x0, y0, x1, y1] of [[0, 0, 14, 0], [w, 0, w - 14, 0], [0, 0, 0, 14], [0, h, 0, h - 14]]) { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, 'rgba(0,0,0,0.16)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); } }));
// the light of a bathroom's spots on its walls (a map of light, 450): a cone under each, brightest a hand under the ceiling, the foot of the wall in half shade
let CONES = null;
const coneTex = () => CONES || (CONES = canvasTex(256, 128, (g, w, h) => { const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, '#a4a4a4'); v.addColorStop(0.35, '#b0b0b0'); v.addColorStop(1, '#7c7c7c'); g.fillStyle = v; g.fillRect(0, 0, w, h); for (const x of [w / 6, w / 2, w * 5 / 6]) { const q = g.createRadialGradient(x, h * 0.13, 2, x, h * 0.32, w * 0.17); q.addColorStop(0, 'rgba(255,255,255,0.95)'); q.addColorStop(0.4, 'rgba(255,255,255,0.45)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); } }));
// the parts of the lamps' models that shine
const SHINE = /ceiling_globe|ceiling_lamp_01_glass|Glass_plafon|Plastico|industrial_lamp_glass|Glass_Clear_Fog|Plafon_vnytri|^Glow$|_Defaultsaf$/;
// how far apart two colours are to the eye (0…1, sRGB)
const apart = (a, b) => { const p = new THREE.Color(a).convertLinearToSRGB(), q = new THREE.Color(b).convertLinearToSRGB(); return Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b) / Math.sqrt(3); };

export function buildRoom(r) {
  let sd = r.seed || 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
  const G = new THREE.Group(), A0 = r.a0 / S, A1 = r.a1 / S, D = r.D / S, H = (r.ceil - r.floor) / S, W = A1 - A0, cA = (A0 + A1) / 2;
  G.position.set(r.o.x, r.floor, r.o.z); G.rotation.y = r.yaw;
  const kids = r.kind === 'kids', st = r.style = r.style || pick(Object.keys(STYLES)), Y = STYLES[st], HOME = STYLES[r.base || st];   // (the floor the whole house's: r.base)
  const mats = [], lamps = [], shine = [];
  // (each material of the room glows with its own colour and its own texture at night when its lamps are on — 449: one warm colour for
  // everything washed the room into a single cream tone; all the textured ones alike: no more kinds of shader than before)
  const glow = (m, g) => { m.emissive = m.emissive || new THREE.Color(); m.emissive.copy(WARM); if (m.map) m.emissive.lerp(new THREE.Color(1, 1, 1), 0.5); if (m.color) m.emissive.multiply(m.color); m.emissiveMap = m.map || null; m.userData.glow = g; mats.push(m); return m; };
  const M = (o, g = 0.55) => glow(std(o), g);
  const box = (m, a0, a1, d0, d1, y0, y1, par = G) => { const o = new THREE.Mesh(new THREE.BoxGeometry(MM(Math.max(1, a1 - a0)), MM(Math.max(1, y1 - y0)), MM(Math.max(1, d1 - d0))), m); o.position.set(MM((a0 + a1) / 2), MM((y0 + y1) / 2), -MM((d0 + d1) / 2)); o.receiveShadow = true; o.userData.merge = 1; par.add(o); return o; };
  const wood = (name, tint, rep = 1) => { const t = tex('deck/' + name, 'col.jpg', true).clone(); t.needsUpdate = true; t.userData.own = 1; t.repeat.set(rep, rep); return M({ map: t, color: tint, roughness: 0.6 }, 0.5); };
  // the openings on each wall of the room (F the front, B the back, L at A0, R at A1): [s0, s1, y0, y1, door] mm
  const OW = { F: [], B: [], L: [], R: [], ...Object.fromEntries(Object.entries(r.walls || {}).map(([k, v]) => [k, v.open])) };
  const EXT = { F: true, B: !r.walls || r.walls.B?.ext, L: !r.walls || r.walls.L?.ext, R: !r.walls || r.walls.R?.ext };
  const opLen = (k) => OW[k].reduce((m, q) => m + q[1] - q[0], 0);
  // (the furniture on the side walls goes on the left: mirrored so the left is the one with fewer openings)
  const mir = opLen('L') === opLen('R') ? rnd() < 0.5 : opLen('L') > opLen('R'), A = (a) => (mir ? A0 + A1 - a : a), side = (rot) => (mir ? -rot : rot);
  // the shell: the floor in the style's wood, the walls painted, the ceiling white
  const wallCol = kids ? pick(KIDS.walls) : r.kind === 'bath' ? pick([0xf1efea, 0xe9e5dc, 0xe4e6e6]) : pick(Y.walls), [fl, ft] = HOME.floor[(r.floorPick || 0) % HOME.floor.length];
  const gar = r.kind === 'garage', wet = r.kind === 'bath';
  const mWall = M({ color: gar ? pick([0xdcdcd8, 0xe6e4df, 0xcfd2d4]) : wallCol }, 1.0), mCeil = M({ color: 0xf6f4f0, map: gar ? null : shadeTex() }, 1.25);
  if (!gar) { mWall.map = shadeTex(); mWall.emissiveMap = mCeil.emissiveMap = litTex(); for (const m of [mWall, mCeil]) m.emissive.copy(WARM).multiply(m.color); }
  // (a house of squared timber: its walls bare inside, course over course — the photo's 13 planks to 13 courses, in line with the ones outside)
  const wC = new THREE.Color().setRGB(0.9, 0.93, 1.13), mLog = r.timber ? M({ map: woodMats().joist.map, color: wC, roughness: 0.8 }, 0.8) : null, mRev = r.timber ? M({ map: woodMats().joist.map, color: wC, roughness: 0.75 }, 0.8) : mWall;
  const long = D > W;   // (the boards along the room)
  // (the garage's floor: a grey epoxy over the screed, a little shine, the dust of tyres)
  const mFloor = gar ? M({ map: canvasTex(256, 256, (g) => { g.fillStyle = '#9a9c9e'; g.fillRect(0, 0, 256, 256); for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '30,30,30'},${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 4, 1 + Math.random() * 4); } }, true), color: 0xc8cacc, roughness: 0.35 }, 0.6) : wet ? M({ map: tiles(pick([0xb9b4ab, 0x8f9194, 0xa39c90, 0x6f7275]), true), roughness: 0.6 }, 0.75) : M({ map: boards(fl, ft), roughness: 0.55 }, 0.75);
  if (gar) mFloor.map.repeat.set(Math.max(1, W / 2000), Math.max(1, D / 2000));
  // (the floor and the ceiling: sheets with the stairs' wells cut out of them — 449; the ceiling 14 mm under the slab, not in its plane)
  const keep = r.keep || [], snug = (c) => [c[0] - A0 < 120 ? A0 : c[0], A1 - c[1] < 120 ? A1 : c[1], c[2] < 120 ? 0 : c[2], D - c[3] < 120 ? D : c[3]], wells = (at) => keep.filter((q) => q.at === at).map((q) => (at === 'well' ? snug(q.r) : q.r));
  // (the tiles laid from the middle of a wall: the cut ones at both its ends alike, none narrower than 150)
  const offs = (L, step) => { const c = (L / 2) % step; return (L / 2) % step + (c < 150 ? step / 2 : 0); };
  const sheet = (m, y, up, cut) => {
    const xs = [...new Set([A0, A1, ...cut.flatMap((c) => [c[0], c[1]])])].sort((p, q) => p - q), ds = [...new Set([0, D, ...cut.flatMap((c) => [c[2], c[3]])])].sort((p, q) => p - q), P = [], N = [], T = [], I = [];
    for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k + 1 < ds.length; k++) {
      const [a0, a1, d0, d1] = [xs[i], xs[i + 1], ds[k], ds[k + 1]], ca = (a0 + a1) / 2, cd = (d0 + d1) / 2; if (cut.some((c) => ca > c[0] && ca < c[1] && cd > c[2] && cd < c[3])) continue;
      const n = P.length / 3; for (const [a, d] of [[a0, d0], [a1, d0], [a1, d1], [a0, d1]]) { P.push(MM(a), MM(y), -MM(d)); N.push(0, up ? 1 : 0.35, up ? 0 : 0.937);   // (the ceiling takes the light as the walls do — off the floor and the windows; straight down it had none and stood olive)
      T.push(...(wet && m === mFloor ? [(a - A0 - offs(W, 600)) / 1200, (d - offs(D, 600)) / 1200] : m === mFloor && !gar ? (long ? [a / 1920, d / 2400] : [d / 1920, a / 2400]) : [(a - A0) / W, d / D])); } I.push(...(up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((v) => v + n));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
    const o = new THREE.Mesh(g, m); o.receiveShadow = true; G.add(o);
  };
  sheet(mFloor, 12, true, wells('well')); sheet(mCeil, H - 14, false, wells('over'));
  // a panel on a wall over [s0, s1] × [y0, y1] (along it; up), at `off` in from its face, `th` thick —
  // in pieces round the wall's openings (a window, a door, a partition's doorway stay open)
  const panel = (wall, m, s0, s1, y0, y1, off = 2, th = 6) => {
    const holes = OW[wall].filter((q) => q[1] > s0 && q[0] < s1 && q[3] > y0 && q[2] < y1).sort((p, q) => p[0] - q[0]);
    const rect = (a, b, c, d) => {
      if (b - a < 2 || d - c < 2) return;
      const o = wall === 'B' ? box(m, a, b, D - off - th, D - off, c, d) : wall === 'F' ? box(m, a, b, off, off + th, c, d) : wall === 'L' ? box(m, A0 + off, A0 + off + th, a, b, c, d) : box(m, A1 - off - th, A1 - off, a, b, c, d); if (m === mWall) onUv(o, wall); else if (m === mLog) logUv(o, wall); else if (m.userData.tile) tileUv(o, wall);
    };
    let x = s0;
    for (const q of holes) { rect(x, Math.max(x, q[0]), y0, y1); rect(Math.max(s0, q[0]), Math.min(s1, q[1]), y0, Math.max(y0, q[2])); rect(Math.max(s0, q[0]), Math.min(s1, q[1]), Math.min(y1, q[3]), y1); x = Math.max(x, q[1]); }
    rect(x, s1, y0, y1);
  };
  // (the wall's own shading laid along the whole of it, whatever pieces it is in)
  const onUv = (o, k) => { const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, [lo, hi] = span(k), side = k === 'L' || k === 'R'; for (let i = 0; i < p.count; i++) { const s = side ? -(p.getZ(i) + o.position.z) / S : (p.getX(i) + o.position.x) / S; uv.setXY(i, (s - lo) / (hi - lo), (p.getY(i) + o.position.y) / S / H); } return o; };
  const logUv = (o, k) => { const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, side = k === 'L' || k === 'R', at0 = 'FBLR'.indexOf(k) * 0.37; for (let i = 0; i < p.count; i++) { const s = side ? -(p.getZ(i) + o.position.z) / S : (p.getX(i) + o.position.x) / S; uv.setXY(i, s / 1890 + at0, ((p.getY(i) + o.position.y) / S - 3) / 1859); } return o; };
  // (tiles: a map of 1,2 m, true to size on each face of a box, the joints running on from the wall; the wall's light in the second map)
  const tileUv = (o, k) => {
    onUv(o, k); const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, [lo, hi] = span(k), side = k === 'L' || k === 'R', u0 = lo + offs(hi - lo, 300); g.setAttribute('uv1', uv.clone());
    for (let i = 0; i < p.count; i++) { const a = (p.getX(i) + o.position.x) / S, d = -(p.getZ(i) + o.position.z) / S, y = (p.getY(i) + o.position.y) / S, s = side ? d : a, q = side ? a : d, thru = Math.abs(side ? n.getZ(i) : n.getX(i)) > 0.5; uv.setXY(i, (thru ? q : s - u0) / 1200, (Math.abs(n.getY(i)) > 0.5 ? q : y) / 1200); }
    return o;
  };
  const span = (wall) => (wall === 'F' || wall === 'B' ? [A0, A1] : [0, D]);
  // the walls: the house's own painted (a hair in front of its face, whichever finish is on it), the
  // partitions of plasterboard (half of each here, the other half the next room's)
  for (const k of ['F', 'B', 'L', 'R']) { const [s0, s1] = span(k); if (EXT[k]) panel(k, mLog && !wet ? mLog : mWall, s0, s1, 0, H); else panel(k, mWall, s0, s1, 0, H, 0, 50); }
  const mSkirt = M({ color: 0xf4f2ee }, 0.6);
  if (!wet) for (const k of ['F', 'B', 'L', 'R']) { const [s0, s1] = span(k); panel(k, mSkirt, s0, s1, 0, 70, EXT[k] ? 8 : 50, 12); }   // (the skirting)
  // along a wall k: s along it, q out from it into the room → a / d; a box there; a piece's turn (th 0: facing out from the wall, + toward +s)
  const KS = ['B', 'L', 'R', 'F'], ROT = { B: 0, F: Math.PI, L: Math.PI / 2, R: -Math.PI / 2 }, HAND = { B: 1, L: 1, F: -1, R: -1 };
  const at = (k, s, q) => (k === 'B' ? [s, D - q] : k === 'F' ? [s, q] : k === 'L' ? [A0 + q, s] : [A1 - q, s]);
  const boxW = (m, k, s0, s1, q0, q1, y0, y1) => { const [p, q] = [at(k, s0, q0), at(k, s1, q1)], o = box(m, Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]), y0, y1); if (m === mRev && r.timber) { const P = o.geometry.attributes.position, U = o.geometry.attributes.uv, up = y1 - y0 > Math.abs(s1 - s0); for (let i = 0; i < P.count; i++) { const a = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v / S), f = k === 'F' || k === 'B'; U.setXY(i, (up ? a[1] : a[f ? 0 : 2]) / 1890, (a[f ? 2 : 0] + (up ? a[f ? 0 : 2] : a[1])) / 1890 + 0.02); } } return o; };
  // the doorways in the walls inside: lined to the wall's middle, the floor through, the casing round
  for (const k of ['F', 'B', 'L', 'R']) for (const q of OW[k]) {
    if (!q[4] || q[6] || !q[5]) continue; const [s0, s1, , y1] = q, half = q[5] / 2, f = EXT[k] ? 14 : 50;
    boxW(mFloor, k, s0, s1, -half, 0, 0, 12); for (const [p0, p1] of [[s0 - 20, s0 + 20], [s1 - 20, s1 + 20]]) boxW(mSkirt, k, p0, p1, -half, f, 0, y1); boxW(mSkirt, k, s0, s1, -half, f, y1 - 20, y1 + 20);
    for (const [p0, p1] of [[s0 - 75, s0 + 15], [s1 - 15, s1 + 75]]) boxW(mSkirt, k, p0, p1, 0, f + 12, 12, y1 + 75); boxW(mSkirt, k, s0 - 75, s1 + 75, 0, f + 12, y1 - 15, y1 + 75);
  }
  // the reveals of the windows and the outer doors: plastered to the frame, the floor on through a tall one to it
  for (const k of ['F', 'B', 'L', 'R']) for (const q of OW[k]) {
    if (!q[6] || !(q[5] > 30)) continue; const [s0, s1, y0, y1] = q, dep = q[5] + 10;
    for (const [p0, p1] of [[s0 - 2, s0 + 9], [s1 - 9, s1 + 2]]) boxW(mRev, k, p0, p1, -dep, 8, Math.max(12, y0), y1); { const o = boxW(mRev, k, s0, s1, -dep, 8, y1 - 9, y1 + 2), N = o.geometry.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getY(i) < -0.5) N.setXYZ(i, 0, 0.35, 0.937); }   // (its underside lit as the ceiling is)
    if (y0 < 60) boxW(mFloor, k, s0, s1, -dep, 0, 0, Math.max(12, y0 + 6));
  }
  // the well of the stairs: its edges cased, a balustrade 1 m high round it — not along a wall, nor where the flight comes up
  const up = keep.find((q) => q.at === 'land')?.dir;
  for (const w of keep.filter((q) => q.at === 'well')) {
    const [a0, a1, d0, d1] = w.r, th = w.th || 200, sm = r.stairMat, oak = sm ? M({ map: sm.map || null, color: sm.color.clone(), roughness: 0.6 }, 0.5) : wood('oakporc', 0xc9a67c, 0.3), E = [[a0, d0, a0, d1, -1, 0], [a1, d0, a1, d1, 1, 0], [a0, d0, a1, d0, 0, -1], [a0, d1, a1, d1, 0, 1]];
    for (const [x0, z0, x1, z1, nx, nz] of E) {
      box(mSkirt, nx < 0 ? x0 : nx > 0 ? x0 - 12 : x0, nx < 0 ? x0 + 12 : nx > 0 ? x0 : x1, nz < 0 ? z0 : nz > 0 ? z0 - 12 : z0, nz < 0 ? z0 + 12 : nz > 0 ? z0 : z1, -th - 14, 12);
      const gap = nx < 0 ? a0 - A0 : nx > 0 ? A1 - a1 : nz < 0 ? d0 : D - d1; if (gap > 1 && gap < 120) box(mSkirt, nx < 0 ? A0 : x0, nx > 0 ? A1 : x1, nz < 0 ? 0 : z0, nz > 0 ? D : z1, -th, 14); else if (gap >= 120) box(oak, nx < 0 ? x0 - 50 : nx > 0 ? x0 - 16 : x0, nx < 0 ? x0 + 16 : nx > 0 ? x0 + 50 : x1, nz < 0 ? z0 - 50 : nz > 0 ? z0 - 16 : z0, nz < 0 ? z0 + 16 : nz > 0 ? z0 + 50 : z1, 0, 25);
      if ((nx < 0 && a0 - A0 < 250) || (nx > 0 && A1 - a1 < 250) || (nz < 0 && d0 < 250) || (nz > 0 && D - d1 < 250) || (up && nx * up[0] + nz * up[1] > 0.5)) continue;
      const L = nx ? z1 - z0 : x1 - x0, pt = (s) => (nx ? [x0 + nx * 60, z0 + s] : [x0 + s, z0 + nz * 60]), bar = (s, half, y0, y1) => { const [a, d] = pt(s); box(oak, a - half, a + half, d - half, d + half, y0, y1); };
      const at0 = up && sm?.rail ? (nx ? up[1] : up[0]) : 0;   // (the end where the flight comes up: its own newel stands there)
      for (const s of [0, L]) if (!(at0 && (s ? 1 : -1) * at0 > 0.5)) bar(s, 42, 12, 1060);
      for (let i = 1, n = Math.max(1, Math.round(L / 115)); i < n; i++) bar(L * i / n, 16, 90, 960);
      for (const [y0, y1, h] of [[960, 1010, 32], [60, 95, 24]]) { const [p, q] = [pt(0), pt(L)]; box(oak, Math.min(p[0], q[0]) - (nx ? h : 0), Math.max(p[0], q[0]) + (nx ? h : 0), Math.min(p[1], q[1]) - (nx ? 0 : h), Math.max(p[1], q[1]) + (nx ? 0 : h), y0, y1); }
    }
  }

  // an accent wall: slats, a paper, a paint, mouldings, brick or concrete — on the wall k over s0..s1
  const accent = (k, a0, a1, kind = kids ? pick(['paper', 'paper', 'paint']) : pick(Y.accent)) => {
    if (kind === 'slats') {
      const [wn, wt] = Y.slat, m = wood(wn, wt, 0.3), n = Math.floor((a1 - a0) / 60), g = new THREE.BoxGeometry(MM(40), MM(H - 90), MM(20));
      const im = new THREE.InstancedMesh(g, m, n), o = new THREE.Object3D();
      panel(k, M({ color: 0x1d1d1d }, 0.2), a0, a1, 0, H, 7, 3); o.rotation.y = ROT[k];
      for (let i = 0; i < n; i++) { const x = a0 + 30 + i * 60; if (OW[k].some((q) => x > q[0] - 30 && x < q[1] + 30)) { o.position.set(0, -1, 0); o.scale.setScalar(1e-4); o.updateMatrix(); im.setMatrixAt(i, o.matrix); o.scale.setScalar(1); continue; } { const [pa, pd] = at(k, x, 19); o.position.set(MM(pa), MM((H - 90) / 2 + 70), -MM(pd)); } o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
      im.castShadow = im.receiveShadow = true; G.add(im);
    } else if (kind === 'paper') {
      const t = kids ? wallpaper(pick(KID_PAPERS), pick(KIDS.walls), pick(KIDS.inks), sd) : wallpaper(pick(Y.paper), pick(Y.walls), pick(Y.art), sd);
      t.repeat.set((a1 - a0) / 600, H / 600); panel(k, M({ map: t }, 0.9), a0, a1, 0, H, 8, 6);
    } else if (kind === 'mould') {
      panel(k, M({ color: pick(Y.paint) }, 0.9), a0, a1, 0, H, 8, 6);
      const mm = M({ color: 0xf4f1ea }, 0.8), n = Math.max(1, Math.round((a1 - a0) / 1100)), w = (a1 - a0) / n;
      for (let i = 0; i < n; i++) for (const [y0, y1] of [[300, 1000], [1250, H - 350]]) {
        const x0 = a0 + i * w + 150, x1 = a0 + (i + 1) * w - 150; if (y1 - y0 < 300 || OW[k].some((q) => q[1] > x0 && q[0] < x1 && q[3] > y0 && q[2] < y1)) continue;
        boxW(mm, k, x0, x1, 8, 30, y0, y0 + 30); boxW(mm, k, x0, x1, 8, 30, y1 - 30, y1); boxW(mm, k, x0, x0 + 30, 8, 30, y0, y1); boxW(mm, k, x1 - 30, x1, 8, 30, y0, y1);
      }
      boxW(mm, k, a0, a1, 8, 40, H - 80, H);
    } else if (kind === 'brick') {
      const t = canvasTex(512, 512, (g) => { g.fillStyle = '#d8d2c8'; g.fillRect(0, 0, 512, 512); for (let y = 0; y < 512; y += 32) for (let x = -64; x < 512; x += 128) { const xo = x + ((y / 32) % 2 ? 64 : 0); g.fillStyle = `hsl(${12 + Math.random() * 10},${35 + Math.random() * 20}%,${36 + Math.random() * 14}%)`; g.fillRect(xo + 3, y + 3, 122, 26); } }, true);
      t.repeat.set((a1 - a0) / 1000, H / 1000); panel(k, M({ map: t, roughness: 0.95 }, 0.6), a0, a1, 0, H, 8, 6);
    } else if (kind === 'concrete') {
      const t = canvasTex(256, 256, (g) => { g.fillStyle = '#9d9a95'; g.fillRect(0, 0, 256, 256); for (let k = 0; k < 3000; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 2 + Math.random() * 6); } g.strokeStyle = 'rgba(0,0,0,0.12)'; g.strokeRect(0, 0, 256, 128); for (const [x, y] of [[20, 20], [236, 20], [20, 108], [236, 108]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fill(); } }, true);
      t.repeat.set((a1 - a0) / 1200, H / 1200); panel(k, M({ map: t, roughness: 0.9 }, 0.6), a0, a1, 0, H, 8, 6);
    } else panel(k, M({ color: kids ? pick(KIDS.paint) : pick(Y.paint) }, 0.9), a0, a1, 0, H, 8, 6);
  };
  // a picture (or two, or three) on the wall k over s, its bottom at y; not over a window, nor behind a tall piece
  const arts = [];
  const art = (k, sm, y, wide) => {
    // (wide: the length of the piece it hangs over — the pictures over 0,55–0,7 of it)
    const all = wide ? wide * (0.55 + 0.15 * rnd()) : 0, n = wide ? pick(H - y < 800 ? [1, 2, 3] : [1, 2, 3]) : 1, gap = 100, w = wide ? (all - (n - 1) * gap) / n : pick([450, 600]), h = Math.min(H - y - 180, 900, n === 1 && wide ? w * 0.6 : w * 1.35), [lo, hi] = span(k);
    if (h < 260 || w < 200) return;
    const frame = M({ color: pick([0x1d1d1d, 0xf4f2ee, 0xb08a62, 0xc9a86a]), roughness: 0.5 }, 0.4);
    for (let i = 0; i < n; i++) {
      const x = sm + (i - (n - 1) / 2) * (w + gap), p = at(k, x - w / 2, 0), q = at(k, x + w / 2, 60), R = [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])];
      if (OW[k].some((o) => o[1] > x - w / 2 - 60 && o[0] < x + w / 2 + 60 && o[3] > y && o[2] < y + h) || x - w / 2 < lo + 80 || x + w / 2 > hi - 80 || placed.some((c) => R[1] > c[0] && R[0] < c[1] && R[3] > c[2] && R[2] < c[3] && c[5] > y + 30)) continue;
      const kind = kids ? pick(KID_ARTS) : pick(ARTS), t = artwork(kind, kids ? pick(KIDS.inks) : pick(Y.art), sd + i * 101, 256, Math.round(256 * h / w));
      arts.push(k); boxW(frame, k, x - w / 2, x + w / 2, 8, 34, y, y + h);
      boxW(M({ map: t, roughness: 0.8 }, 0.5), k, x - w / 2 + 25, x + w / 2 - 25, 34, 36, y + 25, y + h - 25);
    }
  };
  // a rug: a flat in its colours — plain with a border, striped, a diamond, round
  const rugs = [], floorCol = new THREE.Color(0xc2a98a).multiply(new THREE.Color(ft || 0xffffff));
  const rug = (a, d, w, dep, round = kids && rnd() < 0.6) => {
    const base = kids ? KIDS.rug : [...Y.rug, ...Y.fab], clear2 = base.filter((c) => apart(c, floorCol) > 0.13 && apart(c, wallCol) > 0.08); rugs.push([a - w / 2, a + w / 2, d - dep / 2, d + dep / 2]);
    const cols = [clear2.length ? pick(clear2) : 0x6f7478, pick(base)], kind = pick(['border', 'stripes', 'diamond', 'plain']);
    const t = canvasTex(256, 256, (g) => {
      g.fillStyle = hex(cols[0]); g.fillRect(0, 0, 256, 256); g.fillStyle = hex(cols[1]);
      if (round) { for (let k = 0; k < 5; k++) { g.globalAlpha = 0.35; g.beginPath(); g.arc(128, 128, 120 - k * 24, 0, 7); g.lineWidth = 6; g.strokeStyle = hex(cols[k % 2]); g.stroke(); } }
      else if (kind === 'border') { g.fillRect(0, 0, 256, 18); g.fillRect(0, 238, 256, 18); g.fillRect(0, 0, 18, 256); g.fillRect(238, 0, 18, 256); }
      else if (kind === 'stripes') for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 12, 256);
      else if (kind === 'diamond') { g.globalAlpha = 0.6; for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) { g.beginPath(); g.moveTo(x + 32, y + 4); g.lineTo(x + 60, y + 32); g.lineTo(x + 32, y + 60); g.lineTo(x + 4, y + 32); g.fill(); } }
      for (let k = 0; k < 4000; k++) { g.globalAlpha = 0.05; g.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    });
    const m = M({ map: t, roughness: 1 }, 0.5);
    if (round) { const o = new THREE.Mesh(new THREE.CylinderGeometry(MM(w / 2), MM(w / 2), MM(10), 40), m); o.position.set(MM(a), MM(17), -MM(d)); o.receiveShadow = true; G.add(o); }
    else box(m, a - w / 2, a + w / 2, d - dep / 2, d + dep / 2, 12, 22);
  };

  // (how the windows are dressed: known before the furniture — it keeps off the curtains)
  const how = wet ? pick(['roman', 'venetian']) : r.kind === 'kitchen' || r.kind === 'study' ? pick(['roman', 'venetian', 'sheer']) : st === 'minimal' ? pick(['venetian', 'sheer']) : pick(['sheer', 'sheer', 'heavy', 'roman']);
  const draped = how === 'sheer' || how === 'heavy';

  const cushion = (() => { const L = [...Y.fab, ...Y.paint].filter((c) => apart(c, wallCol) > 0.14); return L.length ? pick(L) : 0x8c9196; })();   // (a white sofa takes a cloth of the style that stands off the wall)
  // the door leaves of the bedrooms, a study, a kitchen: a plain one with two panels, open to 90° into the room by the nearer side wall
  const leaves = () => {
    if (!['bed', 'kids', 'study', 'bath'].includes(r.kind)) return;
    for (const k of KS) for (const q of OW[k]) {
      if (!q[4] || q[6] || q[1] - q[0] > 1000 || q[3] > 2500) continue;
      { const [a, d] = at(k, (q[0] + q[1]) / 2, 0), p = r.o.clone().addScaledVector(r.u, MM(a)).addScaledVector(r.n, -MM(d)).setY(r.floor); if (r.hung?.some((e) => e.distanceTo(p) < MM(700))) continue; r.hung?.push(p); }   // (one leaf in a doorway: the first of its two rooms hangs it)
      const [lo, hi] = span(k), e = q[0] - lo < hi - q[1], f = EXT[k] ? 14 : 50, w = q[1] - q[0] - 60, s = e ? q[0] + 20 : q[1] - 60, y1 = q[3] - 26, m = M({ color: 0xefece5, roughness: 0.5 }, 0.6), h = M({ color: 0x2b2b2b, metalness: 0.6, roughness: 0.4 }, 0.3);
      boxW(m, k, s, s + 40, f + 14, f + 14 + w, 22, y1); for (const [y0, y2] of [[180, 900], [1060, y1 - 160]]) for (const x of [s - 4, s + 40]) boxW(mSkirt, k, x, x + 4, f + 140, f + 14 + w - 126, y0, y2);
      for (const x of [s - 45, s + 40]) boxW(h, k, x, x + 45, f + w - 60, f + w - 40, 992, 1008); for (const x of [s - 50, s + 78]) boxW(h, k, x, x + 12, f + w - 160, f + w - 40, 992, 1008);
      for (const y of [250, 1100, y1 - 220]) boxW(h, k, e ? s - 8 : s + 40, e ? s : s + 48, f + 8, f + 22, y, y + 90);
      const [p, v] = [at(k, s - 60, 0), at(k, s + 100, f + 14 + w)]; placed.push([Math.min(p[0], v[0]), Math.max(p[0], v[0]), Math.min(p[1], v[1]), Math.max(p[1], v[1]), 0, 2100]);
    }
  };
  // the furniture: a model (furniture.js) in its real size; at (a, d) on the floor (or at y), turned
  // by rot (0: facing the window, π/2: facing along +a); its footprint returned
  const dims = (key, rot = 0) => { const [w, h, d] = FURN[key].s.map((v) => v * 1000), q = Math.abs(Math.sin(rot)) > 0.5; return { w: q ? d : w, dep: q ? w : d, h, W: w, Dp: d }; };
  // (a piece is not stood in front of a window lower than it, nor of a door, nor in the way in from a
  // door; moved along its wall to the nearest free place, else left out)
  const feet = [], placed = keep.filter((q) => q.at !== 'over').map((q) => [...q.r, 0, q.h]);   // (the pieces stood so far: [x0, x1, z0, z1, y0, y1]; the stairs, their foot and landing kept clear)
  const curtains = () => { if (draped && !gar && r.kind !== 'hall') for (const k of KS) for (const q of OW[k]) if (!q[4]) for (const [s0, s1] of [[q[0] - 400, q[0] + 60], [q[1] - 60, q[1] + 400]]) { const [p, v] = [at(k, s0, 0), at(k, s1, 175)]; placed.push([Math.min(p[0], v[0]), Math.max(p[0], v[0]), Math.min(p[1], v[1]), Math.max(p[1], v[1]), 0, H]); } };   // (in the kitchen's room: after its run, which may stand under a window)
  if (!r.open && r.kind !== 'kitchen') curtains();
  const blocked = (a, d, f, y, solid = true) => {
    const x0 = a - f.w / 2, x1 = a + f.w / 2, z0 = d - f.dep / 2, z1 = d + f.dep / 2, h = y + f.h;
    if (x0 < A0 - 5 || x1 > A1 + 5 || z0 < -5 || z1 > D + 5) return true;
    if (solid && placed.some((p) => x1 > p[0] + 20 && x0 < p[1] - 20 && z1 > p[2] + 20 && z0 < p[3] - 20 && h > p[4] && y < p[5])) return true;
    if (y > 1900) return false;
    const hit = (k, s0, s1) => OW[k].some((q) => q[1] > s0 && q[0] < s1 && (q[4] || q[2] < h + 50));
    if ((z1 > D - 300 && hit('B', x0, x1)) || (z0 < 300 && hit('F', x0, x1)) || (x0 < A0 + 300 && hit('L', z0, z1)) || (x1 > A1 - 300 && hit('R', z0, z1))) return true;
    const way = 900, ov = (p0, p1, q0, q1) => p1 > q0 && p0 < q1;
    for (const q of OW.B) if (q[4] && ov(x0, x1, q[0], q[1]) && z1 > D - way) return true;
    for (const q of OW.F) if (q[4] && ov(x0, x1, q[0], q[1]) && z0 < way) return true;
    for (const q of OW.L) if (q[4] && ov(z0, z1, q[0], q[1]) && x0 < A0 + way) return true;
    for (const q of OW.R) if (q[4] && ov(z0, z1, q[0], q[1]) && x1 > A1 - way) return true;
    return false;
  };
  const ways = [];   // (the floor kept free before what stands there already — the way to a bed, a wardrobe, a sink: nothing is stood in it)
  const taken = (a, d, f, y, solid) => blocked(a, d, f, y, solid) || (solid && y < 300 && inWay(a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2));
  const put = (key, a, d, rot = 0, y = 0, exact = false) => {
    if (!key || !FURN[key]) return null;
    // (chairs go under their table, the small things on others: not kept apart)
    const solid = ![].concat(FURN[key].c).some((c) => ['dchair', 'barstool', 'ochair', 'kidchair', 'toy', 'vase', 'pend', 'gsmall', 'tube'].includes(c)) && y < 300;
    const drive = [].concat(FURN[key].c).includes('car');   // (the car stands in the way in: the garage door's)
    { const f = dims(key, rot);
      if (!exact && !drive && taken(a, d, f, y, solid)) {
        // (along the wall it stands at: the nearest free place)
        const byAB = Math.min(d, D - d) <= Math.min(a - A0, A1 - a);
        let ok = false;
        for (let k = 1; k <= 30 && !ok; k++) for (const sg of [1, -1]) { const s2 = sg * k * 100; if (byAB ? !taken(a + s2, d, f, y, solid) : !taken(a, d + s2, f, y, solid)) { if (byAB) a += s2; else d += s2; ok = true; break; } }
        if (!ok) return null;
      }
      if (solid || (exact && y < 300)) placed.push([a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2, y, y + f.h]); }
    if (y < 30) { const f = dims(key, rot); feet.push([a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2]); }
    const holder = new THREE.Group(); holder.name = 'F:' + key; holder.position.set(MM(a), MM(y + 12), -MM(d)); holder.rotation.y = rot; G.add(holder);
    if (key === 'mirror') { const o = new THREE.Mesh(new THREE.CylinderGeometry(MM(345), MM(345), MM(4), 40), M({ color: 0xcfd3d6, roughness: 0.08 }, 0.75)); o.rotation.x = Math.PI / 2; o.position.set(0, MM(400), MM(33)); holder.add(o); }   // (the glass out over the model's dark plate: seen from the side, it was a black disc)
    loadModel('interior/' + key).then(({ scene }) => {
      scene.scale.setScalar(MM(1000)); if (FURN[key].rot) scene.rotation.y = FURN[key].rot; if (FURN[key].k) { const [kx, ky, kz] = FURN[key].k; holder.scale.set(kx, ky, kz); }
      const pend = [].concat(FURN[key].c).includes('pend'), topY = MM(H - 14 - y - 12); if (pend && FURN[key].s[1] / MODEL_SCALE > topY) cutTop(scene, topY);
      const cache = new Map(), cloth = FURN[key].cloth ? new THREE.Color(cushion) : null;
      scene.traverse((o) => {
        if (!o.isMesh) return; o.userData.room = 1; o.userData.shared = o.userData.cut ? 0 : 1; o.castShadow = false; o.receiveShadow = true;   // (its geometry the model's own, shared)
        // (a model's material in the few kinds the rooms use: its colour and relief maps kept, the
        // others — roughness, metal, occlusion maps — left out: fewer textures, fewer shaders to build)
        const one = (m) => { if (!cache.has(m)) { const c = m.clone(); if (c.metalnessMap) c.metalness = metalOf(c) > 0.75 ? 0.45 : 0; else if (c.metalness > 0.45) c.metalness = /met[ae]l|chrom|crom|alum|steel|inox|iron|brass|gold/i.test(c.name) ? 0.45 : 0;   /* (a bunk bed's wood and linen said to be all metal, with no map: no such map in the file means 1) */  c.roughnessMap = null; c.metalnessMap = null; c.aoMap = null; c.lightMap = null; c.emissiveMap = null; glow(c, 0.45); if (/^m_glass/.test(m.name)) { c.map = c.emissiveMap = c.normalMap = null; c.color.set(0xdfe9e8); c.transparent = true; c.opacity = 0.2; c.depthWrite = false; c.roughness = 0.05; c.metalness = 0; } else if (wet && /^m_shower|hrome|Nickel|d8443d84|79b33c01/.test(m.name)) { c.map = c.normalMap = c.emissiveMap = null; c.color.set(0xc9ccce); c.metalness = 0.5; c.roughness = 0.2; c.emissive.copy(WARM).multiply(c.color); } else if (c.transparent && c.opacity > 0.9) c.transparent = false; if (SHINE.test(m.name)) { mats.pop(); shine.push(c); c.emissive.set(0xffcf9a); c.emissiveMap = c.map; c.userData.day = m.name.startsWith('Plastico') ? 0.5 : 0.12; } else if (/^espejo/.test(m.name)) { c.map = c.emissiveMap = null; c.color.set(0xcfd3d6); c.roughness = 0.08; c.metalness = 0; c.emissive.copy(WARM); c.userData.glow = 0.75; } else if (cloth) { c.color.multiply(cloth); c.emissive.multiply(cloth); } cache.set(m, c); } return cache.get(m); };
        o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
        if (FURN[key].tint) { const c = new THREE.Color(FURN[key].tint); o.material.color?.multiply(c); o.material.emissive?.multiply(c); }
      });
      holder.add(scene);
      if (G.userData.lit != null) G.userData.apply?.();
    }).catch(() => {});
    return { ...dims(key, rot), a, d };
  };
  const cand = (cat) => Object.keys(FURN).filter((k) => [].concat(FURN[k].c).includes(cat) && !(cat === 'floorlamp' && FURN[k].s[0] > 0.8)), choose = (cat, fit) => {
    let L = cand(cat).filter((k) => (FURN[k].st || []).includes(kids ? 'kids' : st)); if (!L.length) L = cand(cat);
    if (fit) { const F = L.filter((k) => fit(dims(k))); if (F.length) L = F; }
    return L.length ? pick(L) : null;
  };
  const back = (cat, a, fit, gap = 30) => { const k = typeof cat === 'string' && FURN[cat] ? cat : choose(cat, fit); if (!k) return null; const f = dims(k); return put(k, A(a), D - f.dep / 2 - gap, 0); };
  // against the left wall (the right one when mirrored), facing across the room
  const onSide = (cat, d, fit, gap = 30, far = false) => { const k = typeof cat === 'string' && FURN[cat] ? cat : choose(cat, fit); if (!k) return null; const f = dims(k, Math.PI / 2), left = far ? A1 : A0, s = far ? -1 : 1; return put(k, A(left + s * (f.w / 2 + gap)), d, side(s * Math.PI / 2)); };
  const lampAt = (a, d, y, size = 90) => { const b = new THREE.Mesh(new THREE.SphereGeometry(MM(size), 12, 8), lampMat); b.position.set(MM(a), MM(y), -MM(d)); G.add(b); lamps.push(b); };
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffc77a, emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
  // a pendant over (a, d): its shade with its bottom at `low` over the floor, turned along the table (rot); the model's own cord cut at the ceiling or drawn on up to it, a rose there
  const pendant = (a, d, key = kids ? pick(['pend_globo', 'pend_dome']) : pick(Y.pend), low = 1960, rot = W > D ? 0 : Math.PI / 2) => {
    if (!FURN[key]) key = choose('pend'); if (!key || wells('over').some((c) => a > c[0] - 150 && a < c[1] + 150 && d > c[2] - 150 && d < c[3] + 150)) return false;
    if (FURN[key].s[1] < 0.6 && !/bar|linear/.test(key)) low = H - FURN[key].s[1] * 1000 - 30;   // (a fan, a lamp close under the ceiling)
    const f = dims(key), P = put(key, a, d, rot, low - 12, low < 1900); if (!P) return false;
    const m = M({ color: 0x3c3c3c }, 0.3); cyl(m, P.a, P.d, H - 38, H - 13, 55); if (low + f.h < H - 38) cyl(m, P.a, P.d, low + f.h - 20, H - 30, 4.5);
    return true;
  };
  const cyl = (m, a, d, y0, y1, r0, r1 = r0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(MM(r1), MM(r0), MM(y1 - y0), 14), m); o.position.set(MM(a), MM((y0 + y1) / 2), -MM(d)); o.userData.merge = 1; G.add(o); return o; };
  const tableLamp = (a, d, y) => { const sh = new THREE.Mesh(new THREE.CylinderGeometry(MM(95), MM(135), MM(190), 18, 1, true), lampMat); sh.position.set(MM(a), MM(y + 345), -MM(d)); G.add(sh); lamps.push(sh); const m = M({ color: pick([0xd9d4ca, 0x2b2b2b, 0xb08a62]) }, 0.3); cyl(m, a, d, y, y + 15, 55); cyl(m, a, d, y + 15, y + 60, 48, 40); cyl(m, a, d, y + 60, y + 340, 10); };
  const tvMat = std({ color: 0x0b0c0f, roughness: 0.15, metalness: 0.3, emissive: 0x24344d, emissiveIntensity: 0 }); tvMat.userData.tv = 1;

  // ---- the layouts ----
  // A room is furnished in groups (449: «качественную и логичную отделку и мебель»): what belongs together — the TV, the sofa facing it, the
  // table between them; a bed and its nightstands; a desk and its chair — tried against every wall at every 100 mm, all of the group or none,
  // clear of the windows, the doors and the ways in from them, the stairs; the place that suits it best is taken.
  // a piece: { key, s (along the wall from the group's middle), q (its middle's distance from the wall), th, y, opt }; or { clear: [s0, s1, q0, q1] }
  const deep = (k) => (k === 'B' || k === 'F' ? D : W), lenW = (k) => { const [p, q] = span(k); return q - p; };
  const glassOf = (k) => OW[k].reduce((m, q) => m + (q[4] ? 0 : q[1] - q[0]), 0), turn = (k, th) => ROT[k] + HAND[k] * (th || 0);
  const where = (k, s0, p) => {
    if (p.clear) { const [u, v] = [at(k, s0 + p.clear[0], p.clear[2]), at(k, s0 + p.clear[1], p.clear[3])]; return { a: (u[0] + v[0]) / 2, d: (u[1] + v[1]) / 2, f: { w: Math.abs(u[0] - v[0]), dep: Math.abs(u[1] - v[1]), h: 0 } }; }
    const [a, d] = at(k, s0 + p.s, p.q), rot = turn(k, p.th), f = dims(p.key, rot), sk = Math.abs(Math.sin(2 * rot));
    if (sk > 0.1) { const m = Math.max(f.w, f.dep) * (1 + 0.12 * sk); f.w = f.dep = m; }
    return { a, d, f, rot };
  };
  const inWay = (x0, x1, z0, z1) => ways.some((c) => x1 > c[0] + 5 && x0 < c[1] - 5 && z1 > c[2] + 5 && z0 < c[3] - 5);
  const over = (x0, x1, z0, z1, y0, y1) => placed.some((p) => x1 > p[0] + 20 && x0 < p[1] - 20 && z1 > p[2] + 20 && z0 < p[3] - 20 && y1 > p[4] && y0 < p[5]);
  const ok = (k, s0, p) => {
    const { a, d, f } = where(k, s0, p);
    if (p.clear) return a - f.w / 2 >= A0 - 5 && a + f.w / 2 <= A1 + 5 && d - f.dep / 2 >= -5 && d + f.dep / 2 <= D + 5 && !over(a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2, 0, 1800);
    return !blocked(a, d, f, p.y || 0, true) && !inWay(a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2);
  };
  // (also: places along a wall to try besides those every 100 mm — a corner)
  const group = (walls, pieces, score = () => 0, qs = [0], also = () => []) => {
    let best = null; const must = pieces.filter((p) => !p.opt), may = pieces.filter((p) => p.opt);
    const sh = (p, dq) => (dq ? (p.clear ? { clear: [p.clear[0], p.clear[1], p.clear[2] + dq, p.clear[3] + dq] } : { ...p, q: p.q + dq }) : p);
    for (const k of walls) { const [lo, hi] = span(k); const at0 = also(k); for (let s0 = lo + 200; s0 <= hi - 200; s0 += 100) at0.push(s0); for (const dq of qs) for (const s0 of at0) {
      if (!must.every((p) => ok(k, s0, sh(p, dq)))) continue;
      const v = score(k, s0, dq) + 0.35 * may.filter((p) => ok(k, s0, sh(p, dq))).length; if (!best || v > best.v + 1e-9) best = { v, k, s0, dq };
    } }
    return best && { ...best, may: may.map((p) => sh(p, best.dq)).filter((p) => ok(best.k, best.s0, p)), must: must.map((p) => sh(p, best.dq)) };
  };
  // (what is stood keeps its clear floor from then on: [a0, a1, d0, d1, how many pieces stood before])
  const stand = (g) => { const out = {}; for (const p of [...g.must, ...g.may]) if (!p.clear) { const { a, d, rot } = where(g.k, g.s0, p); out[p.as || p.key] = put(p.key, a, d, rot, p.y || 0, true); } if (!wet) for (const p of g.must) if (p.clear) { const { a, d, f } = where(g.k, g.s0, p); ways.push([a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2, G.children.reduce((n, q) => n + q.name.startsWith('F:'), 0)]); } return out; };
  const mid = (k, s) => { const [lo, hi] = span(k); return -Math.abs(s - (lo + hi) / 2) / (hi - lo); };
  // the pieces of a kind that suit the style first, then the others, in the dice's order
  const kinds = (cat, fit = () => true) => { const all = cand(cat).filter((k) => fit(dims(k))), own = all.filter((k) => (FURN[k].st || []).includes(kids ? 'kids' : st)), mix2 = (L) => L.map((k) => [rnd(), k]).sort((p, q) => p[0] - q[0]).map((p) => p[1]); return [...mix2(own), ...mix2(all.filter((k) => !own.includes(k)))]; };
  // one piece against a wall, the middle of a blank one best; free: the floor left clear before it
  const onWall = (cat, { free = 600, fit, walls = KS, score = mid, add = () => [] } = {}) => {
    for (const key of [].concat(cat).flatMap((c) => kinds(c, fit)).slice(0, 5)) { const f = dims(key), g = group(walls, [{ key, s: 0, q: f.dep / 2 + 25, as: 'main' }, { clear: [-f.w / 2, f.w / 2, f.dep + 40, f.dep + free] }, ...add(f)], (k, s) => score(k, s) - (glassOf(k) ? 0.3 : 0)); if (g) return { ...g, f, key, got: stand(g) }; }
    return null;
  };
  const corner = (cat, only = 9) => { const L = kinds(cat).slice(0, 3); let n = 0; for (const key of L) for (const [k, e] of [['F', 0], ['F', 1], ['B', 0], ['B', 1]].sort(() => rnd() - 0.5)) { if (n >= only) return; const f = dims(key), [lo, hi] = span(k), p = { key, s: 0, q: f.dep / 2 + 90 }, s = e ? hi - f.w / 2 - 90 : lo + f.w / 2 + 90; if (ok(k, s, p)) { stand({ k, s0: s, must: [p], may: [] }); n++; } } };
  const rugAt = (k, s, q, w, dep) => { const [a, d] = at(k, s, q), x = k === 'L' || k === 'R'; const rw = Math.min(x ? dep : w, 2 * Math.min(a - A0, A1 - a) - 80), rd = Math.min(x ? w : dep, 2 * Math.min(d, D - d) - 80); if (rw > 700 && rd > 700 && !keep.some((c) => c.at !== 'over' && a + rw / 2 > c.r[0] && a - rw / 2 < c.r[1] && d + rd / 2 > c.r[2] && d - rd / 2 < c.r[3])) rug(a, d, rw, rd); };
  const accentAt = (k, s, w) => { const [lo, hi] = span(k); accent(k, Math.max(lo, s - w / 2), Math.min(hi, s + w / 2)); };

  // the living room's sofa group: the TV on its wall, the sofa facing it 2,2–3,6 m off, the table between, an armchair, a lamp
  const lounge = (dry = false) => {
    // (with the kitchen in the same room: at the other end from it, the table between them; no armchair where the table needs the floor)
    const tight = r.open && W * D < 36e6, away = (k, s, q) => { const p = at(k, s, q), c = at(run.k, run.s, 300); return 1.5 * Math.hypot(p[0] - c[0], p[1] - c[1]) / Math.max(W, D); };
    const sofas = kinds('sofa', (f) => f.dep < 1300), tus = kinds('tvunit', (f) => f.w >= 1200 && f.w < 2500), cts = kinds('ctable'), ac = kinds('armchair')[0], af = dims(ac), fl = kinds('floorlamp')[0], sd2 = kinds('side')[0];
    const tvOk = (k, s) => !OW[k].some((o) => o[1] > s - 700 && o[0] < s + 700 && o[3] > 700 && o[2] < 1550);
    // (a narrow room: the slimmest table, then none — the side table does)
    const thin = cts.slice().sort((p, q) => dims(p).dep - dims(q).dep)[0], shapes = [cts[0], ...(thin !== cts[0] ? [thin] : []), ...(dry ? [] : [null])]; let ct = cts[0], cf = dims(ct);
    for (const shape of shapes) for (const so of sofas.slice(0, dry ? 2 : 6)) for (const tu of tus.slice(0, dry ? 1 : 3)) {
      cf = shape ? dims(shape) : { w: 0, dep: 0, h: 0 };
      const sf = dims(so), tf = dims(tu); let best = null, between = null;
      for (const k of KS) for (const qb of [deep(k) - 40, deep(k) - 235, deep(k) - 750, 3900, 3500, 3200]) {   // (qb: the sofa's back)
        const qs = qb - sf.dep / 2, qt = qb - sf.dep - 420 - cf.dep / 2; if (qb > deep(k) - 30 || qb > 5000 || qt - cf.dep / 2 < tf.dep + (shape ? 500 : 300)) continue;
        const wallS = qb > deep(k) - 240;
        const g = group([k], [{ key: tu, s: 0, q: tf.dep / 2 + 25, as: 'tu' }, { key: so, s: 0, q: qs, th: Math.PI, as: 'sofa' }, ...(shape ? [{ key: shape, s: 0, q: qt, th: Math.PI, as: 'ct' }] : []), ...(tight ? [] : [{ key: ac, s: sf.w / 2 + af.w / 2 - 150, q: qt - 150, th: -Math.PI / 2 - 0.35, opt: 1, as: 'ac' }]), { key: fl, s: -sf.w / 2 - 330, q: qs + 100, th: Math.PI, opt: 1 }, { key: sd2, s: sf.w / 2 + 360, q: qs, th: Math.PI, opt: 1 }],
          (k2, s) => (tvOk(k2, s) ? 0 : -50) + (r.open && run ? away(k2, s, qt) : mid(k2, s)) + (wallS ? 0.5 : 0) - (glassOf(k2) ? 0.4 : 0));
        if (g && g.v > -10 && (!best || g.v > best.v)) best = { ...g, qs, qt, qb, wallS };
      }
      if (!best) continue;
      // (nothing is stood between the TV and the sofa)
      { const w2 = sf.w / 2 + 100, [p, q] = [at(best.k, best.s0 - w2, 0), at(best.k, best.s0 + w2, best.qb)], zone = [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]), 0, 1700]; if (dry) { placed.push(zone); return true; } between = zone; }
      const { k, s0, qt, wallS } = best, th = dims(tu).h, opp = { B: 'F', F: 'B', L: 'R', R: 'L' }[k];
      accentAt(k, s0, Math.min(3400, tf.w + 900)); stand(best); placed.push(between);
      boxW(tvMat, k, s0 - 615, s0 + 615, 30, 62, Math.max(780, th + 130), Math.max(780, th + 130) + 700);
      rugAt(k, s0, qt + 150, sf.w + 400, Math.min(2600, cf.dep + 1300)); const P = at(k, s0, qt); pendant(P[0], P[1]);
      if (wallS) art(opp, s0, sf.h + 200, sf.w);
      return true;
    }
    if (dry) return false;
    cf = dims(ct);
    // (no wall for a TV: the sofa and its table by themselves, the back to a wall, else in the middle facing the light)
    for (const so of sofas) { const sf = dims(so), P = [{ key: so, s: 0, q: sf.dep / 2 + 30, as: 'sofa' }, { key: ct, s: 0, q: sf.dep + 450 + cf.dep / 2, as: 'ct' }, { key: ac, s: sf.w / 2 + af.w / 2 - 150, q: sf.dep + 700, th: -Math.PI / 2 - 0.35, opt: 1 }, { key: fl, s: -sf.w / 2 - 330, q: 350, opt: 1 }];
      const g = group(KS, P, mid) || group(KS, P, mid, [700, 1200, 1700]); if (!g) continue;
      stand(g); if (!g.dq) { accentAt(g.k, g.s0, 3400); art(g.k, g.s0, sf.h + 200, sf.w); } rugAt(g.k, g.s0, g.dq + sf.dep + 400, sf.w + 400, cf.dep + 1300); const p = at(g.k, g.s0, g.dq + sf.dep + 450 + cf.dep / 2); pendant(p[0], p[1]); return true; }
    return false;
  };
  // the dining table with a chair for each place, by the kitchen; two chairs at a small one
  let run = null;   // (the kitchen's run of units: its wall, its middle)
  const table = (dry = false) => {
    const tb = kinds('dtable')[0], tf = dims(tb), ch = kinds('dchair')[0], n = Math.max(1, 0) && tf.w > 1500 ? [-1, 1] : [0], qs = []; for (let q = 0; q < 8000; q += 150) qs.push(q);
    for (const [two, gap] of [[true, 420], [true, 200], [2, 150], [false, 150]]) {
      const seats = two === 2 ? [...n.map((e) => [e * tf.w / 4, 1]), 'L', 'R'] : two ? [-1, 1].flatMap((s) => n.map((e) => [e * tf.w / 4, s])) : n.map((e) => [e * tf.w / 4, 1]), z = tf.dep / 2 + 160, both = two === true, side3 = two === 2 ? 700 : gap;   // (2: one long side by a wall, a chair at each end)
      const P = [{ key: tb, s: 0, q: 0, as: 'table' }, { clear: [-tf.w / 2 - side3, tf.w / 2 + side3, both ? -z - 230 : -tf.dep / 2, z + 230 + gap * 0.5] }, ...seats.map((e, i) => (e === 'L' || e === 'R' ? { key: ch, s: (e === 'L' ? -1 : 1) * (tf.w / 2 + 160), q: 0, th: (e === 'L' ? 1 : -1) * Math.PI / 2, as: 'c' + i } : { key: ch, s: e[0], q: e[1] * z, th: e[1] > 0 ? Math.PI : 0, as: 'c' + i }))];
      const rp = run && at(run.k, run.s, 2100), g = group(['F', 'L'], P, (k, s, q) => { const [a, d] = at(k, s, q); return -(rp ? Math.hypot(a - rp[0], d - rp[1]) / 1000 : Math.hypot(a - cA, d - D / 2) / 1000); }, qs);
      if (!g) continue; if (dry) return true;
      stand(g); const [a, d] = at(g.k, g.s0, g.dq), x = g.k === 'L'; pendant(a, d, undefined, tf.h + 780, x ? Math.PI / 2 : 0); const v = kinds('vase')[0]; if (v) put(v, a + (x ? 0 : 150), d + (x ? 150 : 0), 0, tf.h, true); return true;
    }
    return false;
  };
  const dining = () => table();
  // the kitchen: a run of units 600 deep on the best wall — the sink under the window if there is one, the hob with its oven and hood on a blank
  // piece of wall, the fridge at an end; the fronts parted, the wall units where no window is. rest(): what must still find room after it
  const kitchen = (rest = () => true) => {
    const fr = kinds('fridge')[0], ff = dims(fr), list = [];
    for (const n of [6, 5, 4, 3, 2]) { const w = n * 600 + 300, tot = w + ff.w + 20;
      for (const k of KS) { const [lo, hi] = span(k); for (let s = lo + 20; s + tot <= hi - 15; s += 100) for (const e of [0, 1]) {
        const u0 = e ? s + ff.w + 20 : s, u1 = u0 + w, fs = e ? s + ff.w / 2 : u1 + 20 + ff.w / 2, q = [{ u: (u0 + u1) / 2, w, h: 850, dep: 620 }, { u: fs, w: ff.w, h: ff.h, dep: ff.dep }];
        if (!q.every((o) => { const [a, d] = at(k, o.u, o.dep / 2), x = k === 'L' || k === 'R'; return !blocked(a, d, { w: x ? o.dep : o.w, dep: x ? o.w : o.dep, h: o.h }, 0, true); }) || !ok(k, s + tot / 2, { clear: [-tot / 2, tot / 2, 640, 1500] })) continue;
        const wn = OW[k].filter((o) => !o[4] && o[1] > u0 && o[0] < u1), edge = Math.min(s - lo, hi - s - tot);
        list.push({ v: (r.open && (k === 'F' || k === 'B') === (D > W) ? 1 : 0) + Math.min(n, 5) * 1.1 - edge / 1500 + (wn.length ? 0.3 : 0.2) - (wn.reduce((m, o) => m + Math.min(u1, o[1]) - Math.max(u0, o[0]), 0) > w - 900 ? 1.5 : 0), k, s, e, u0, u1, n, fs, tot });
      } } }
    list.sort((p, q) => q.v - p.v); let P = null; const seen = new Set();
    for (const c of list.filter((q) => { const key = [q.k, q.n, q.e, Math.round(q.s / 400)].join(); return !seen.has(key) && seen.add(key); }).slice(0, 60)) {
      const n0 = placed.length, [p, q] = [at(c.k, c.s, 0), at(c.k, c.s + c.tot, 1400)]; placed.push([Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]), 0, 1800]); run = { k: c.k, s: c.s + c.tot / 2, w: c.tot };
      const good = rest(); placed.length = n0; if (good) { P = c; break; }
    }
    P = P || list[0]; if (!P) { run = null; return false; }
    const { k, u0, u1, n, fs, tot, s } = P; run = { k, s: s + tot / 2, w: tot };
    const kitC = [...Y.kit, ...Y.paint].filter((c) => apart(c, wallCol) > 0.12), front = M({ color: kitC.length ? pick(kitC) : 0x6f7a78, roughness: 0.45 }, 0.55), top = M({ color: Y.top, roughness: 0.35 }, 0.5), dark = M({ color: 0x1c1c1c }, 0.2), glass = M({ color: 0x0c0d10, roughness: 0.12, metalness: 0.2 }, 0.15), steel = M({ color: 0xb9bcbf, metalness: 0.7, roughness: 0.3 }, 0.2), handle = M({ color: pick([0x1a1a1a, 0xb8955a, 0xb9bcbf]), metalness: 0.7, roughness: 0.3 }, 0.2);
    const f0 = at(k, fs, ff.dep / 2 + 20); put(fr, f0[0], f0[1], turn(k, 0), 0, true);
    { const [p, q] = [at(k, u0, 0), at(k, u1, 620)]; placed.push([Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]), 0, 910]); const [p2, q2] = [at(k, s, 0), at(k, s + tot, 1400)]; placed.push([Math.min(p2[0], q2[0]), Math.max(p2[0], q2[0]), Math.min(p2[1], q2[1]), Math.max(p2[1], q2[1]), 0, 860]); }   // (the way along it)
    const cor = fs > u1 ? u0 : u1 - 300, m0 = fs > u1 ? u0 + 300 : u0, mods = Array.from({ length: n }, (_, i) => m0 + 300 + i * 600),   // (a narrow unit in the corner: the hob clear of the wall)
       win = (x, y0, y1) => OW[k].find((o) => o[1] > x - 300 && o[0] < x + 300 && o[3] > y0 && o[2] < y1), blank = mods.filter((x) => !win(x, 900, 2250));
    const wm = OW[k].filter((o) => !o[4] && o[1] > u0 && o[0] < u1).map((o) => (o[0] + o[1]) / 2)[0], near = (L, x) => L.slice().sort((p, q) => Math.abs(p - x) - Math.abs(q - x))[0];
    const hobs = (blank.length ? blank : mods).filter((x) => n < 3 || Math.abs(x - fs) > ff.w / 2 + 550), hob = near(hobs.length ? hobs : mods, fs > u1 ? u0 + 600 : u1 - 600), sink = near(mods.filter((x) => Math.abs(x - hob) > (n > 2 ? 900 : 500)), wm ?? (hob + (fs > u1 ? 1 : -1) * 1200)) ?? mods.find((x) => x !== hob);
    boxW(dark, k, u0, u1, 0, 540, 0, 100); boxW(dark, k, u0 + 4, u1 - 4, 0, 578, 100, 868); boxW(top, k, u0, u1, 0, 620, 870, 910);
    boxW(front, k, cor + 2, cor + 298, 578, 600, 104, 866); boxW(handle, k, cor + 90, cor + 210, 602, 622, 806, 818); { const e = fs > u1 ? u0 : u1; boxW(front, k, e - 9, e + 9, 0, 602, 0, 869); }
    for (const x of mods) {
      if (x === hob) { boxW(glass, k, x - 297, x + 297, 578, 600, 270, 862); boxW(handle, k, x - 240, x + 240, 604, 630, 740, 756); boxW(steel, k, x - 297, x + 297, 578, 601, 780, 862); boxW(front, k, x - 298, x + 298, 578, 600, 104, 266); boxW(glass, k, x - 290, x + 290, 60, 570, 910, 916); continue; }
      const dr = (Math.round((x - u0) / 600) % 2 === 0) && x !== sink; for (const [y0, y1] of dr ? [[104, 356], [360, 612], [616, 866]] : [[104, 866]]) { boxW(front, k, x - 298, x + 298, 578, 600, y0, y1); boxW(handle, k, x - 110, x + 110, 602, 622, y1 - 60, y1 - 48); }
    }
    if (sink != null) { boxW(steel, k, x0(sink, 250), x0(sink, -250), 110, 530, 910, 914); boxW(dark, k, sink - 215, sink + 215, 145, 495, 912, 916); const lowT = win(sink, 900, 1300), hy = lowT ? 1010 : 1190; boxW(steel, k, sink - 14, sink + 14, 62, 90, 910, hy); boxW(steel, k, sink - 12, sink + 12, 62, 260, hy - 12, hy + 10); }
    // the splashback round the window, the hood, the wall units (or oak shelves) on the blank modules
    panel(k, M({ color: pick([0xf2f0eb, 0xdedbd5, 0x9fb3b0, 0xd9c7b0]), roughness: 0.2 }, 0.6), u0, u1, 910, 1500, 14, 6);
    const shelves = rnd() < 0.35, oakS = M({ color: 0x8a6d50 }, 0.4), hT = Math.min(2220, H - 60);
    if (!shelves && !OW[k].some((o) => o[1] > cor && o[0] < cor + 300 && o[3] > 900 && o[2] < 2250)) { boxW(front, k, cor + 1, cor + 299, 14, 316, 1502, hT - 2); boxW(front, k, cor + 2, cor + 298, 318, 340, 1500, hT); }
    for (const x of blank) {
      if (!shelves || x === hob) boxW(lampMat, k, x - 260, x + 260, 200, 212, x === hob ? 1552 : 1492, x === hob ? 1560 : 1502);
      if (x === hob) { boxW(steel, k, x - 299, x + 299, 14, 480, 1560, 1620); boxW(shelves ? steel : front, k, x - (shelves ? 130 : 298), x + (shelves ? 130 : 298), 14, shelves ? 280 : 340, 1620, shelves ? H - 14 : hT); continue; }
      if (shelves) { for (const y of [1520, 1880]) { boxW(oakS, k, x - 300, x + 300, 14, 250, y, y + 32); if (rnd() < 0.7) { const v = kinds('vase')[0], [a, d] = at(k, x + (rnd() - 0.5) * 300, 130); if (v) put(v, a, d, 0, y + 20, true); } } }
      else { boxW(front, k, x - 299, x + 299, 14, 316, 1502, hT - 2); boxW(front, k, x - 298, x + 298, 318, 340, 1500, hT); }
    }
    { const pl = kinds('plantS')[0], x = mods.find((m) => m !== hob && m !== sink) ?? null; if (pl && x != null) { const [a, d] = at(k, x + 120, 220); put(pl, a, d, 0, 898, true); } }
    return true;
  };
  const x0 = (x, e) => x - e;
  // at least one picture in a room: on the first wall with a blank place for it, its middle outward
  const hang = () => { for (const k of KS.slice().sort((p, q) => glassOf(p) - glassOf(q))) { const [lo, hi] = span(k), m = (lo + hi) / 2; for (let e = 0; e < (hi - lo) / 2 - 300; e += 150) for (const s of [m - e, m + e]) { if (arts.length) return; if (!run || k !== run.k || Math.abs(s - run.s) > run.w / 2 + 300) art(k, s, 1200, false); } } };
  // what is left of the room: a plant or two, pictures on the blank walls, a bookcase
  const extras = (plants = 2, books = false) => {
    if (books) onWall(['bookcase', 'shelf'], { free: 700, fit: (f) => f.w < 1700 });
    corner('plant', plants);
    const k = KS.filter((q) => !glassOf(q)).sort(() => rnd() - 0.5)[0]; if (k) { const [lo, hi] = span(k); art(k, lo + (hi - lo) * pick([0.3, 0.5, 0.7]), 1200, false); }
  };
  const living = () => {
    if (r.open) { kitchen(() => { const n = placed.length; curtains(); const good = lounge(true) && (W * D < 20e6 || table(true)); placed.length = n; return good; }); curtains(); lounge(); table(); extras(1); }
    else { lounge(); if (W * D > 27e6) table(); extras(2, true); }
  };
  // a child's room: the bed along the wall in a corner, one nightstand at its head, the desk, the floor left to play on with its rug
  const nursery = () => {
    const L = pick([['kidbed', 'bunk'], ['bunk', 'kidbed'], ['kidbed', 'crib']]).flatMap((c) => kinds(c)); let g = null, f = null;
    for (const free of [700, 450]) { for (const key of L) { f = dims(key); const tall = f.dep > f.w, len = Math.max(f.w, f.dep), wd = Math.min(f.w, f.dep), ns = tall ? kinds('nightstand')[0] : null, nf = ns && dims(ns);
      const P = [{ key, s: 0, q: wd / 2 + 30, th: tall ? Math.PI / 2 : 0, as: 'bed' }, { clear: [-len / 2, len / 2, wd + 30, wd + free] }, ...(ns ? [{ key: ns, s: -len / 2 - nf.w / 2 - 50, q: nf.dep / 2 + 30, opt: 1, as: 'n' }] : [])];
      g = group(KS, P, (k, s) => -2 * mid(k, s) - (glassOf(k) ? 0.4 : 0)); if (g) { g.len = len; break; } } if (g) break; }
    if (g) { accentAt(g.k, g.s0, lenW(g.k)); const got = stand(g); if (got.n) tableLamp(got.n.a, got.n.d, got.n.h + 12); if (f.h < 1300) art(g.k, g.s0, 1250, g.len * 0.8); }
    if (!onWall('wardrobe', { free: 650, score: (k, s) => -mid(k, s) }) && !onWall('wardrobe', { free: 450, score: (k, s) => -mid(k, s) })) onWall('dresser', { free: 450 });
    const oc = kinds('ochair')[0]; let q = null; for (const dk of kinds('desk')) { const df = dims(dk); q = group(KS, [{ key: dk, s: 0, q: df.dep / 2 + 25 }, { key: oc, s: 0, q: df.dep + 330, th: Math.PI }], (k, s) => -mid(k, s) * 0.6 + (glassOf(k) ? 0.3 : 0)); if (q) break; } if (q) stand(q); else { const kt = kinds('kidtable')[0], z = group(KS, [{ key: kt, s: 0, q: dims(kt).dep / 2 + 100 }]); if (z) stand(z); }
    onWall('shelf', { free: 500, fit: (e) => e.h < 1600 && e.w < 1600, score: (k, s) => -mid(k, s) });
    const qs = []; for (let i = 0; i < 40; i++) qs.push(i * 150);
    for (const z of [1900, 1500, 1200]) { const p = group(['F'], [{ clear: [-z / 2, z / 2, -z / 2, z / 2] }], (k, s, d) => -Math.hypot(s - cA, d - D / 2) / 1000, qs); if (!p) continue; rug(p.s0, p.dq, z, z, true); for (let i = 0; i < 2; i++) { const ty = kinds('toy')[i]; if (ty) put(ty, p.s0 + (i ? 0.55 : -0.55) * z * 0.6, p.dq + (i ? -0.3 : 0.3) * z, 0.7 - i, 0, true); } pendant(p.s0, p.dq); break; }
  };
  const bed = () => {
    const cats = kids ? pick([['kidbed', 'bunk'], ['bunk', 'kidbed'], ['kidbed', 'crib']]) : ['bed'];
    const L = cats.flatMap((c) => kinds(c)); if (!kids && W * D < 11e6) L.sort((p, q) => dims(p).w - dims(q).w);
    let g = null, b = null;
    for (const side2 of kids ? [[600, 0, 600], [500, 0, 350]] : [[550, 550, 600], [600, 0, 600], [500, 0, 350]]) { for (const key of L) { const f = dims(key), ns = f.dep > 1500 ? kinds('nightstand')[0] : null, nf = ns && dims(ns);
      const P = (e) => [{ key, s: 0, q: f.dep / 2 + 30, as: 'bed' }, { clear: [f.w / 2, f.w / 2 + side2[e], 700, f.dep] }, { clear: [-f.w / 2 - side2[1 - e], -f.w / 2, 700, f.dep] }, { clear: [-f.w / 2, f.w / 2, f.dep + 30, f.dep + side2[2]] }, ...(ns ? [-1, 1].map((s) => ({ key: ns, s: s * (f.w / 2 + nf.w / 2 + 50), q: nf.dep / 2 + 30, opt: 1, as: 'n' + s })) : [])];
      const sc = (k, s) => (side2[1] ? mid(k, s) : -mid(k, s) * 0.5) - (glassOf(k) ? 1 : 0);
      g = group(KS, P(0), sc) || (side2[1] ? null : group(KS, P(1), sc)); if (g) { b = f; break; } } if (g) break; }
    if (g) {
      const { k, s0 } = g; accentAt(k, s0, Math.min(lenW(k), b.w + 1500)); const got = stand(g);
      for (const s of [-1, 1]) { const n = got['n' + s]; if (n) tableLamp(n.a, n.d, n.h + 12); }
      if (b.h < 1700) art(k, s0, Math.max(b.h, 750) + 180, b.w);
      rugAt(k, s0, b.dep * 0.62, b.w + 1100, Math.min(2200, b.dep)); pendant(...at(k, s0, Math.min(deep(k) - 500, b.dep * 0.7)));
    } else {
      // (no room for it head to a wall with a way round: along a wall, the narrowest; then a single one — a bedroom is never left without)
      const L2 = kinds('bed').sort((p, q) => dims(p).w - dims(q).w); let z = null;
      for (const [keys, free] of [[L2, 400], [kinds('kidbed'), 450], [L2, 200], [kinds('kidbed'), 150]]) {
        for (const key of keys) { const f = dims(key), tall = f.dep > f.w, wd = Math.min(f.w, f.dep), len = Math.max(f.w, f.dep); z = group(KS, [{ key, s: 0, q: wd / 2 + 30, th: tall ? Math.PI / 2 : 0 }, { clear: [-len / 2, len / 2, wd + 30, wd + free] }], (k, s) => -mid(k, s)); if (z) break; }
        if (z) { stand(z); break; }
      }
      pendant(cA, D / 2);
    }
    if (!onWall('wardrobe', { free: 650, score: (k, s) => -mid(k, s) }) && !onWall('wardrobe', { free: 450, score: (k, s) => -mid(k, s) }) && kids) onWall('dresser', { free: 500 });   // (into a corner: the wall's end)
    if (kids) {
      const dk = kinds('desk')[0], df = dims(dk), oc = kinds('ochair')[0], q = group(KS, [{ key: dk, s: 0, q: df.dep / 2 + 25, as: 'desk' }, { key: oc, s: 0, q: df.dep + 330, th: Math.PI }], (k, s) => mid(k, s)); if (q) stand(q); else { const kt = kinds('kidtable')[0]; const z = kt && group(KS, [{ key: kt, s: 0, q: dims(kt).dep / 2 + 100 }]); if (z) stand(z); }
      const sh = onWall('shelf', { free: 500, fit: (f) => f.h < 1600 && f.w < 1600 }); void sh;
      for (let i = 0; i < 2; i++) { const ty = kinds('toy')[i], q2 = ty && group(KS, [{ key: ty, s: 0, q: 500, th: 0.5 }], () => rnd()); if (q2) stand(q2); }
    } else {
      const dr = onWall('dresser', { free: 600 }); if (dr) { const m = kinds('mirror')[0], [a, d] = at(dr.k, dr.s0, 40), v = kinds('vase')[0]; if (m && !OW[dr.k].some((o) => o[1] > dr.s0 - 450 && o[0] < dr.s0 + 450 && o[3] > 1100)) put(m, a, d, turn(dr.k, 0), 1100, true); if (v) { const [a2, d2] = at(dr.k, dr.s0 + dr.f.w / 3, dr.f.dep / 2); put(v, a2, d2, 0, dr.f.h, true); } }
      if (W * D > 15e6) { const ac = kinds('armchair')[0], af = dims(ac), fl = kinds('floorlamp')[0], q = group(KS, [{ key: ac, s: 0, q: af.dep / 2 + 180, th: 0.3 }, { key: fl, s: -af.w / 2 - 350, q: 300, opt: 1 }], (k, s) => -mid(k, s) + (glassOf(k) ? 0.4 : 0)); if (q) stand(q); }
      corner('plant', 1);
    }
  };
  const study = () => {
    let q = null; for (const dk of kinds('desk')) { const df = dims(dk), oc = kinds('ochair')[0]; q = group(KS, [{ key: dk, s: 0, q: df.dep / 2 + 25, as: 'desk' }, { key: oc, s: 0, q: df.dep + 330, th: Math.PI, as: 'chair' }], (k, s) => mid(k, s) - (glassOf(k) ? 0.2 : 0)); if (!q) continue; accentAt(q.k, q.s0, lenW(q.k)); stand(q); const [a, d] = at(q.k, q.s0 + df.w / 2 - 170, 200); tableLamp(a, d, df.h + 12); art(q.k, q.s0, 1350, df.w * 1.3); rugAt(q.k, q.s0, df.dep + 700, 2000, 1500); break; }
    onWall(['bookcase', 'shelf'], { free: 650 });
    const so = kinds('sofa', (f) => f.w < 2150 && f.dep < 1000)[0], sf = so && dims(so), g = so && W * D > 11e6 ? group(KS, [{ key: so, s: 0, q: sf.dep / 2 + 30 }, { clear: [-sf.w / 2, sf.w / 2, sf.dep + 30, sf.dep + 600] }], mid) : null;
    if (g) stand(g); else { const ac = kinds('armchair')[0], z = group(KS, [{ key: ac, s: 0, q: dims(ac).dep / 2 + 150, th: 0.3 }], (k, s) => -mid(k, s)); if (z) stand(z); }
    { const gt = kinds('guitar')[0], z = gt && rnd() < 0.5 && group(KS, [{ key: gt, s: 0, q: 120 }], (k, s) => -mid(k, s)); if (z) stand(z); }
    pendant(cA, D / 2); extras(1);
  };
  // the hall: the shoes' cabinet with a mirror over it, a plant, pictures, its lamps; the way left clear
  // the bathroom (450): tiled to the ceiling, the wall across from the window in a colour (it is seen through it); the basin with its mirror
  // there, the shower in a corner away from the window, the toilet hung on its boxed frame, a bath where there is room, the washing machine,
  // a towel rail, spots, a vent. Before each piece its floor is kept (`ways`): nothing stands in the way to the shower or behind a door.
  const bath = () => {
    const tone = pick([0x7d8f8a, 0x9aa79a, 0x6f8391, 0xb79f86, 0x6c7a72]), tile = (c) => { const m = M({ map: tiles(c), roughness: 0.3 }, 0.24); m.userData.tile = 1; m.lightMap = coneTex(); m.lightMap.channel = 1; m.lightMapIntensity = 0; return m; };
    const mT = tile(wallCol), mA = tile(tone), off = (k) => (EXT[k] ? 8 : 50), skin = (k) => off(k) + 9, OPP = { F: 'B', B: 'F', L: 'R', R: 'L' }, ends = (k) => (k === 'B' || k === 'F' ? ['L', 'R'] : ['F', 'B']);
    const steel = M({ color: 0xc9ccce, metalness: 0.5, roughness: 0.2 }, 0.45), white = M({ color: 0xf2f1ed, roughness: 0.35 }, 0.55);
    const win = KS.slice().sort((p, q) => glassOf(q) - glassOf(p))[0], doorOn = (k) => OW[k].some((q) => q[4]);
    // the doors: the quarter their leaf turns through
    for (const k of KS) for (const q of OW[k]) if (q[4]) { const [p, e] = [at(k, q[0] - 50, 0), at(k, q[1] + 50, q[1] - q[0])]; ways.push([Math.min(p[0], e[0]), Math.max(p[0], e[0]), Math.min(p[1], e[1]), Math.max(p[1], e[1])]); }
    // (no window behind what stands over it up to `top`; in a corner to the tile, else clear of it)
    const bare = (k, s, w, top) => !OW[k].some((o) => o[1] > s - w / 2 - 40 && o[0] < s + w / 2 + 40 && o[2] < top);
    const gaps = (k, s, w) => { const [lo, hi] = span(k), [p, q] = ends(k); return [s - w / 2 - lo - skin(p), hi - skin(q) - s - w / 2]; };
    const flush = (w) => (k) => { const [lo, hi] = span(k), [p, q] = ends(k); return [lo + skin(p) + w / 2 + 1, hi - skin(q) - w / 2 - 1]; };
    const keepWay = (g) => { for (const p of g.must) if (p.clear && p.way) { const { a, d, f } = where(g.k, g.s0, p); ways.push([a - f.w / 2, a + f.w / 2, d - f.dep / 2, d + f.dep / 2]); } };
    const best = (mk, w, top, score, also) => { let b = null; for (const k of KS) { const g = group([k], mk(k), (kk, s) => score(kk, s) - (bare(kk, s, w, top) && Math.min(...gaps(kk, s, w)) >= -3 ? 0 : 50), [0], also); if (g && g.v > -20 && (!b || g.v > b.v)) b = g; } if (b) { b.got = stand(b); keepWay(b); } return b; };
    const near = (k, s) => -Math.min(...gaps(k, s, 0)) / 1000;
    // the basin first, across from the window: the wide one, else the small; a door there — the wall beside
    let v = null, vf = null; for (const free of [700, 550]) { for (const key of kinds('vanity').sort((p, q) => dims(q).w - dims(p).w)) { vf = dims(key); v = best((k) => [{ key, s: 0, q: skin(k) + 1 + vf.dep / 2 }, { clear: [-vf.w / 2, vf.w / 2, skin(k) + vf.dep + 5, skin(k) + vf.dep + free], way: 1 }], vf.w, 1950, (k, s) => (k === OPP[win] ? 1 : k === win ? -1 : 0) + mid(k, s) * 0.5 - (doorOn(k) ? 0.3 : 0) - (Math.min(...gaps(k, s, vf.w)) < 100 ? 0.5 : 0)); if (v) break; } if (v) break; }
    // the shower: tight in a corner, its doors free, far from the window
    const sh = 'shower_cabin', sf = dims(sh), wq = OW[win].find((q) => !q[4]), wp = wq ? at(win, (wq[0] + wq[1]) / 2, 0) : [cA, 0]; let g = null;
    for (const free of [700, 600]) { g = best((k) => [{ key: sh, s: 0, q: skin(k) + 1 + sf.dep / 2 }, { clear: [-sf.w / 2, sf.w / 2, skin(k) + sf.dep + 5, skin(k) + sf.dep + free], way: 1 }], sf.w, 2300, (k, s) => { const p = at(k, s, 600); return (Math.min(...gaps(k, s, sf.w)) < 5 ? 0 : -30) - (k === win ? 1 : 0) + Math.hypot(p[0] - wp[0], p[1] - wp[1]) / 3000; }, flush(sf.w)); if (g) break; }
    // the toilet: its frame boxed in and tiled 1,15 m high, the button over it; the box in the corner, or clear of it
    const wc = kinds('wc')[0], wf = dims(wc); let c = null;
    for (const free of [600, 530]) { c = best((k) => { const b = skin(k) + 200; return [{ key: wc, s: 0, q: b + wf.dep / 2 + 1 }, { clear: [-400, 400, 60, b] }, { clear: [-330, 330, b + wf.dep + 5, b + wf.dep + free], way: 1 }, { clear: [-330, -wf.w / 2 - 5, b, b + wf.dep], way: 1 }, { clear: [wf.w / 2 + 5, 330, b, b + wf.dep], way: 1 }]; }, 800, 1200, (k, s) => { const e = Math.min(...gaps(k, s, 800)); return (e < 5 || e >= 300 ? 0 : -5) + 0.6 * near(k, s); }, flush(800)); if (c) break; }
    if (c) {
      const { k, s0: s } = c, b = skin(k) + 200, [p, e] = [at(k, s - 400, 0), at(k, s + 400, b)]; placed.push([Math.min(p[0], e[0]), Math.max(p[0], e[0]), Math.min(p[1], e[1]), Math.max(p[1], e[1]), 0, 1160]); feet.push([Math.min(p[0], e[0]), Math.max(p[0], e[0]), Math.min(p[1], e[1]), Math.max(p[1], e[1])]);
      tileUv(boxW(mT, k, s - 400, s + 400, 0, b, 0, 1150), k); boxW(white, k, s - 402, s + 402, 0, b + 6, 1150, 1170);
      boxW(steel, k, s - 123, s + 123, b, b + 10, 940, 1105); for (const x of [-58, 58]) boxW(white, k, s + x - 48, s + x + 48, b + 10, b + 14, 965, 1080);
      // (the paper in its holder on the wall or beside the box; the vent high over it)
      const [l, h] = gaps(k, s, 800), near2 = Math.min(l, h) < 5 ? ends(k)[l < h ? 0 : 1] : null;
      if (near2) { const q = b + wf.dep + 230, o = k === 'B' ? D - q : k === 'R' ? A1 - q : k === 'F' ? q : A0 + q; if (!OW[near2].some((w) => w[1] > o - 120 && w[0] < o + 120)) { boxW(steel, near2, o - 75, o + 75, skin(near2), skin(near2) + 8, 745, 775); const P = at(near2, o, skin(near2) + 62), roll = new THREE.Mesh(new THREE.CylinderGeometry(MM(52), MM(52), MM(100), 18), white); roll.position.set(MM(P[0]), MM(700), -MM(P[1])); if (near2 === 'L' || near2 === 'R') roll.rotation.x = Math.PI / 2; else roll.rotation.z = Math.PI / 2; roll.userData.merge = 1; G.add(roll); } }
      if (bare(k, s, 150, H - 100)) { boxW(white, k, s - 80, s + 80, skin(k), skin(k) + 12, H - 280, H - 120); for (let i = 0; i < 6; i++) boxW(M({ color: 0x8d8f90 }, 0.2), k, s - 62, s + 62, skin(k) + 12, skin(k) + 13, H - 262 + i * 22, H - 254 + i * 22); }
    }
    // a bath where there is room, best under the window: 150 clear of the walls and of what stands by; its tap on the floor behind it, its mat
    const tb = kinds('tub')[0], tf = dims(tb), tp = kinds('tubtap')[0], pf = dims(tp), back = 40 + pf.dep;
    const tub = W * D > 8.5e6 && best((k) => { const b = skin(k) + back; return [{ key: tb, s: 0, q: b - 120 + tf.dep / 2 }, { clear: [-tf.w / 2 - 130, tf.w / 2 + 130, 60, b - 120 + tf.dep] }, { clear: [-tf.w / 2, tf.w / 2, b - 115 + tf.dep, b - 120 + tf.dep + 600], way: 1 }]; }, 0, 0, (k, s) => (Math.min(...gaps(k, s, tf.w)) >= 145 ? 0 : -50) + (k === win ? 1 : 0) + mid(k, s));
    if (tub) { const { k, s0: s } = tub, t0 = at(k, s, skin(k) + 30 + pf.dep / 2), m0 = at(k, s, skin(k) + back - 120 + tf.dep + 40 + 250), x = k === 'L' || k === 'R'; put(tp, t0[0], t0[1], turn(k, 0), 0, true); rug(m0[0], m0[1], x ? 500 : 800, x ? 800 : 500, false); }
    if (g) { const [a, d] = at(g.k, g.s0, skin(g.k) + sf.dep + 40 + 240), x = g.k === 'L' || g.k === 'R'; if (!tub || !rugs.some((q) => a + 400 > q[0] && a - 400 < q[1] && d + 400 > q[2] && d - 400 < q[3])) rug(a, d, x ? 480 : 750, x ? 750 : 480, false); }
    const wk = kinds('washer')[0], kf = dims(wk), wm = best((k) => [{ key: wk, s: 0, q: skin(k) + 60 + kf.dep / 2 }, { clear: [-kf.w / 2, kf.w / 2, skin(k) + kf.dep + 65, skin(k) + kf.dep + 660], way: 1 }], kf.w, 900, near, (k) => flush(kf.w + 60)(k));
    if (wm) { const tw = kinds('towels')[0], [a, d] = at(wm.k, wm.s0, skin(wm.k) + 60 + kf.dep / 2); for (let i = 0; i < 2; i++) put(tw, a, d, turn(wm.k, i ? 0.06 : -0.04), kf.h + i * 88, true); }
    // (the towel rail 550 up, its two pipes to the wall, a towel hung over a bar of it)
    const tr = kinds('towelrail')[0], rf = dims(tr), rr = best((k) => [{ key: tr, s: 0, q: skin(k) + 3 + rf.dep / 2, y: 550 }, { clear: [-rf.w / 2, rf.w / 2, skin(k) + rf.dep + 5, skin(k) + rf.dep + 300] }], rf.w, 1900, (k, s) => mid(k, s) + (k === OPP[win] ? 0.6 : 0));
    if (rr) {
      const { k, s0: s } = rr, q0 = skin(k) + 3 + rf.dep; for (const e of [-1, 1]) { boxW(steel, k, s + e * 255 - 11, s + e * 255 + 11, skin(k) + 30, skin(k) + 52, 490, 560); boxW(steel, k, s + e * 255 - 11, s + e * 255 + 11, skin(k), skin(k) + 52, 480, 502); boxW(steel, k, s + e * 255 - 28, s + e * 255 + 28, skin(k), skin(k) + 6, 463, 519); }
      const c1 = new THREE.Color(cushion), m = M({ roughness: 1, side: THREE.DoubleSide, map: canvasTex(64, 128, (x) => { x.fillStyle = hex(c1); x.fillRect(0, 0, 64, 128); x.fillStyle = hex(c1.clone().lerp(new THREE.Color(1, 1, 1), 0.5)); x.fillRect(0, 112, 64, 5); x.fillStyle = 'rgba(0,0,0,0.05)'; for (let i = 0; i < 128; i += 3) x.fillRect(0, i, 64, 1); }) }, 0.5);
      const pl = new THREE.PlaneGeometry(1, 1, 16, 26), P = pl.attributes.position, top = 1500;   // (over the bar: 470 behind, 570 before; soft folds toward its foot)
      for (let i = 0; i < P.count; i++) { const u = P.getX(i), v = (0.5 - P.getY(i)) * 1080, f = v - 480, up = Math.abs(f) < 40 ? Math.cos(f / 40 * Math.PI / 2) * 16 : 0, low = Math.min(1, Math.abs(f) / 400), q = f < 0 ? q0 - 34 * Math.min(1, -f / 40) : q0 + 14 * Math.min(1, f / 40) + low * 8 * (1 + Math.sin(u * 17 + 0.6)); const [a, d] = at(k, s + u * (370 - 14 * low), q); P.setXYZ(i, MM(a), MM(top + up - Math.max(0, Math.abs(f) - 10) + 5 * low * Math.sin(u * 9)), -MM(d)); }
      pl.computeVertexNormals(); const o = new THREE.Mesh(pl, m); o.userData.merge = 1; G.add(o);
    }
    // the colour across from the window, or beside the basin when a door is there; never the window's own wall
    const blank = (k) => lenW(k) - OW[k].reduce((n, q) => n + q[1] - q[0], 0), feature = [OPP[win], v?.k, ...KS].find((k) => k && !glassOf(k) && blank(k) >= 1500) || OPP[win]; G.userData.feature = [feature, win, glassOf(feature)];
    for (const k of KS) { const [s0, s1] = span(k); panel(k, k === feature ? mA : mT, s0, s1, 0, H - 14, off(k), 9); }
    for (const k of KS) for (const q of OW[k]) if (q[4] && !q[6]) boxW(steel, k, q[0] + 20, q[1] - 20, -18, 18, 12, 16);   // (a strip where the tiles meet the boards)
    if (v) {
      // the mirror over the basin: the wall across from it, the window, the lamp's stripe; a light over it, a soap bottle and a cup
      const { k, s0: s } = v, w = Math.max(600, vf.w - 60), q = skin(k), y = 1180, far = new THREE.Color(OPP[k] === feature ? tone : wallCol).multiplyScalar(0.86), wd = OW[OPP[k]].find((e) => !e[4]);
      const glass = (dark) => canvasTex(256, 256, (x) => {
        x.fillStyle = hex(far); x.fillRect(0, 0, 256, 256); x.fillStyle = 'rgba(0,0,0,0.14)'; for (let j = 0; j < 8; j++) { x.fillRect(0, j * 34, 256, 1); for (let i = 0; i < 5; i++) x.fillRect(i * 68 + (j % 2 ? 34 : 0), j * 34, 1, 34); }
        const gd = x.createLinearGradient(0, 0, 60, 256); gd.addColorStop(0, 'rgba(255,255,255,0.35)'); gd.addColorStop(0.5, 'rgba(255,255,255,0)'); gd.addColorStop(1, 'rgba(0,0,0,0.3)'); x.fillStyle = gd; x.fillRect(0, 0, 256, 256);
        if (wd) { x.fillStyle = '#f4f3ee'; x.fillRect(86, 40, 92, 118); x.fillStyle = dark ? '#1b222c' : '#cfe0ea'; x.fillRect(93, 47, 36, 104); x.fillRect(135, 47, 36, 104); x.fillStyle = dark ? '#141a1c' : '#93a88c'; x.fillRect(93, 112, 36, 39); x.fillRect(135, 112, 36, 39); } else { x.fillStyle = '#ebe8e0'; x.fillRect(150, 50, 62, 206); x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(158, 62, 46, 80); }
        x.fillStyle = 'rgba(255,250,240,0.9)'; x.fillRect(24, 6, 208, 5); x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 5; x.strokeRect(2, 2, 252, 252);
      });
      boxW(M({ color: 0x2b2b2b }, 0.3), k, s - w / 2 - 8, s + w / 2 + 8, q, q + 18, y - 8, y + 758); const mg = M({ map: glass(false), roughness: 0.1 }, 0.6); mg.emissiveMap = glass(true); boxW(mg, k, s - w / 2, s + w / 2, q + 18, q + 21, y, y + 750); boxW(steel, k, s - w / 2 + 35, s + w / 2 - 35, q, q + 45, y + 803, y + 820); boxW(lampMat, k, s - w / 2 + 40, s + w / 2 - 40, q + 6, q + 44, y + 790, y + 803);
      if (vf.w > 700) { const [a, d] = at(k, s + 330, q + 230), [a2, d2] = at(k, s + 335, q + 130); cyl(M({ color: 0x3b3a37, roughness: 0.4 }, 0.4), a, d, 797, 930, 30); cyl(steel, a, d, 930, 968, 8); cyl(white, a2, d2, 797, 895, 34, 38); }
    }
    // the spots: a lamp to each 2 m², 600 clear of the walls
    for (let i = 0, nx = Math.max(1, Math.min(3, Math.round(W / 1400))), nd = Math.max(1, Math.min(3, Math.round(D / 1400))); i < nx * nd; i++) { const e = (L, n, j) => (n > 1 ? 650 + (L - 1300) * j / (n - 1) : L / 2), a = A0 + e(W, nx, i % nx), d = e(D, nd, Math.floor(i / nx)); cyl(white, a, d, H - 19, H - 13, 43); cyl(lampMat, a, d, H - 21, H - 18, 28); }
    if (W * D > 9e6) corner('plant', 1);
  };
  const hall = () => {
    if (Math.min(W, D) > 1300) { const c = r.door ? onWall(['sideboard'], { free: 800, fit: (f) => f.w < 1100 && f.dep < 450 }) : (onWall(['shelf', 'bookcase'], { free: 850, fit: (f) => f.w < 1200 && f.dep < 400 }), null); if (c) { const m = kinds('mirror')[0], [a, d] = at(c.k, c.s0, 40); if (m && !OW[c.k].some((o) => o[1] > c.s0 - 450 && o[0] < c.s0 + 450 && o[3] > 1000)) put(m, a, d, turn(c.k, 0), 1050, true); const v = kinds('vase')[0], p = at(c.k, c.s0 - 200, c.f.dep / 2); if (v) put(v, p[0], p[1], 0, c.f.h, true); } }
    const x = W > D, L = x ? W : D, n = Math.max(1, Math.round(L / 3200)), wall = x ? ['F', 'B'] : ['L', 'R'];
    for (let i = 0; i < n; i++) for (const e of [0, 0.15, -0.15, 0.3, -0.3]) if (pendant(x ? A0 + W * ((i + 0.5) / n + e) : cA, x ? D / 2 : D * ((i + 0.5) / n + e), 'pend_dome', 2110)) break;   // (not under the well: beside it)
    for (const k of wall) { const [lo, hi] = span(k); if (!glassOf(k)) for (const e of [0.2, 0.5, 0.8]) if (!keep.some((c) => c.at !== 'land' && c.at !== 'over' && (() => { const [a, d] = at(k, lo + (hi - lo) * e, 300); return a > c.r[0] - 300 && a < c.r[1] + 300 && d > c.r[2] - 300 && d < c.r[3] + 300; })())) art(k, lo + (hi - lo) * e, 1200, false); }
    if (Math.min(W, D) > 1500) corner('plant', 1);
  };
  // the garage: the car in the middle facing its door; along one side the bench with its pegboard and
  // tools, along the other the tool chest and cart, the tyres, the ladder, the bike, the mower, the cans;
  // the racks of boxes on the back wall; tube lights under the ceiling
  const garage = () => {
    const car = choose('car'), cf = car && dims(car);
    if (car && W > cf.w + 1000 && D > cf.dep + 800) put(car, A(cA), Math.max(cf.dep / 2 + 350, Math.min(D / 2, D - cf.dep / 2 - 900)), 0);
    // the bench: a drawer cabinet with a worktop, the pegboard over it, the vice, the drill and the paints on it
    const bn = onSide('bench', Math.min(D - 800, D * 0.62), null, 30, false);
    if (bn) {
      const wa = mir ? A1 : A0, s2 = mir ? -1 : 1, d0 = bn.d - 650, d1 = bn.d + 650;
      const peg = canvasTex(256, 160, (g) => { g.fillStyle = '#c9a77c'; g.fillRect(0, 0, 256, 160); g.fillStyle = 'rgba(40,28,15,0.55)'; for (let y = 6; y < 160; y += 12) for (let x = 6; x < 256; x += 12) { g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); } }, true);
      box(M({ map: peg, roughness: 0.8 }, 0.6), mir ? wa - 20 : wa + 4, mir ? wa - 4 : wa + 20, d0, d1, bn.h + 250, bn.h + 1050);
      // (the tools hung on it: wrenches, a saw, a hammer — dark shapes on hooks)
      const steel = M({ color: 0x5c6064, metalness: 0.7, roughness: 0.4 }, 0.3), grip = M({ color: pick([0xc0392b, 0x2c6fb7, 0xe0a526]), roughness: 0.6 }, 0.3);
      for (let k = 0; k < 7; k++) { const d = d0 + 120 + k * 160, h0 = bn.h + 420 + (k % 3) * 120; box(steel, mir ? wa - 40 : wa + 20, mir ? wa - 20 : wa + 40, d - 12, d + 12, h0, h0 + 260 - (k % 2) * 80); box(grip, mir ? wa - 44 : wa + 18, mir ? wa - 18 : wa + 44, d - 18, d + 18, h0, h0 + 90); }
      box(M({ color: 0x7a5c3e, roughness: 0.7 }, 0.4), mir ? wa - bn.w - 40 : wa + 10, mir ? wa - 10 : wa + bn.w + 40, d0 + 100, d1 - 100, bn.h, bn.h + 40);   // (the worktop)
      const ax = A(A0 + bn.w / 2 + 30);
      const v = choose('vice'); if (v) put(v, ax, bn.d - 420, side(Math.PI / 2), bn.h + 40);
      for (const [cat, dd] of [['gdrill', 0], ['spray', 250], ['gtoolbox', -150]]) { const k = choose(cat); if (k) put(k, ax, bn.d + dd, side(Math.PI / 2 * (rnd() < 0.5 ? 1 : -1)), bn.h + 40); }
    }
    // the racks on the back wall, boxes and crates on their shelves
    const nR = Math.max(1, Math.min(3, Math.floor((W - 800) / 1200)));
    for (let k = 0; k < nR; k++) {
      const rk = back('grack', nR === 1 ? cA : A0 + 700 + k * (W - 1400) / (nR - 1));
      if (!rk) continue;
      for (const f of [0.03, 0.42, 0.62, 0.82]) { const c2 = choose(pick(['gbox', 'gcrate', 'gbox'])); if (c2 && rnd() < 0.8) put(c2, rk.a + (rnd() - 0.5) * Math.max(0, rk.w - 450), rk.d, (rnd() - 0.5) * 0.3, rk.h * f); }
    }
    // along the other side: what stands on the floor of a garage
    let d = 450;
    for (const cat of ['gchest', 'tyres', 'ladder', 'bike', 'mower', 'gcart', 'jerry', 'gen', 'broom', 'pump']) {
      if (d > D - 500) break;
      if (cat === 'tyres') {
        // (a stack of four, lying)
        const t = choose('tyre'); if (!t) continue; const tf = dims(t);
        const x = mir ? A0 + tf.w / 2 + 60 : A1 - tf.w / 2 - 60;
        for (let k = 0; k < 4; k++) { const hd = new THREE.Group(); hd.position.set(MM(x), MM(12 + tf.Dp / 2 + k * tf.Dp), -MM(d + tf.h / 2)); hd.rotation.x = Math.PI / 2; G.add(hd); loadModel('interior/' + t).then(({ scene }) => { scene.scale.setScalar(MM(1000)); scene.position.y = -MM(tf.h / 2); scene.traverse((o) => { if (o.isMesh) { o.userData.room = 1; o.userData.shared = 1; o.castShadow = false; o.material = glow(o.material.clone(), 0.4); } }); hd.add(scene); }).catch(() => {}); }
        placed.push([x - tf.w / 2, x + tf.w / 2, d, d + tf.h, 0, 4 * tf.Dp]); d += tf.h + 250; continue;
      }
      const k = choose(cat); if (!k) continue;
      const f = dims(k, Math.PI / 2), at = d + f.dep / 2;
      const q = onSide(k, at, null, 40, true);
      if (q) d = q.d + q.dep / 2 + 200;
    }
    const hr = choose('hose'); if (hr) put(hr, A(A1 - 400), D - 160, 0, 1200);
    // the lights: tube fittings on the ceiling, their tubes glowing at night
    for (const dd of [D * 0.3, D * 0.7]) { const tl = choose('tube'); if (tl) put(tl, A(cA), dd, Math.PI / 2, H - 60); const b = new THREE.Mesh(new THREE.BoxGeometry(MM(1200), MM(25), MM(60)), lampMat); b.rotation.y = Math.PI / 2; b.position.set(MM(A(cA)), MM(H - 40), -MM(dd)); G.add(b); lamps.push(b); }
  };
  leaves();
  if (r.kind === 'garage') garage();
  else if (r.kind === 'living') living();
  else if (r.kind === 'kitchen') { kitchen(); curtains(); dining(); extras(1); }
  else if (r.kind === 'kids') nursery();
  else if (r.kind === 'bed') bed();
  else if (wet) bath();
  else if (r.kind === 'study') study();
  else hall();
  if (!gar && !wet) hang();

  // the shade under each piece that stands on the floor, and along the foot of the walls: one dark mesh, its edges fading out (vertex alpha)
  if (!gar) {
    const P = [], C = [], I = [], vt = (a, d, al) => { P.push(MM(a), MM(25), -MM(d)); C.push(0, 0, 0, al); return P.length / 3 - 1; };
    const patch = ([a0, a1, d0, d1], al, inn, out) => { const o = [[a0 - out, d0 - out], [a1 + out, d0 - out], [a1 + out, d1 + out], [a0 - out, d1 + out]].map(([a, d]) => vt(Math.max(A0, Math.min(A1, a)), Math.max(0, Math.min(D, d)), 0)), i = [[a0 + inn, d0 + inn], [a1 - inn, d0 + inn], [a1 - inn, d1 - inn], [a0 + inn, d1 - inn]].map(([a, d]) => vt(a, d, al)); I.push(i[0], i[1], i[2], i[0], i[2], i[3]); for (let n = 0; n < 4; n++) { const m = (n + 1) % 4; I.push(o[n], o[m], i[m], o[n], i[m], i[n]); } };
    for (const p of feet) patch(p, 0.42, Math.min(60, (p[1] - p[0]) / 4, (p[3] - p[2]) / 4), 100);
    if (P.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); o.renderOrder = 1; o.userData.contact = feet.length; G.add(o); }
  }

  // the windows: sheers drawn to the sides, heavy curtains, a roman blind or a venetian one
  G.updateMatrixWorld(true);
  const blind = wet ? 2.2 : 1.6, cc = kids ? pick(KIDS.fab) : pick(Y.curtain), mSheer = glow(new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.9, transparent: true, opacity: 0.78, side: THREE.DoubleSide }), 1.5), mHeavy = M({ color: cc, side: THREE.DoubleSide, roughness: 0.95 }, blind);
  for (const w of gar || r.kind === 'hall' ? [] : r.wins) {
    const half = w.w / 2, y0 = (w.y - r.floor) / S, y1 = y0 + w.h, out = new THREE.Vector3(Math.sin(w.yaw), 0, Math.cos(w.yaw));
    const Wn = new THREE.Group(); Wn.position.set(w.x, r.floor, w.z).addScaledVector(out, -MM((w.t || 300) / 2)); Wn.rotation.y = w.yaw;
    // (how far the wall goes on past the window each way, to a corner or half-way to the next window: the curtain hangs within it)
    const wx = { x: Math.cos(w.yaw), z: -Math.sin(w.yaw) }, room = (s) => { let m = 9e9; for (const [a, d] of [[A0, 0], [A1, 0], [A1, D], [A0, D]]) { const P = r.o.clone().addScaledVector(r.u, MM(a)).addScaledVector(r.n, -MM(d)), v = s * ((P.x - w.x) * wx.x + (P.z - w.z) * wx.z) / S; if (v > half * 0.5) m = Math.min(m, v - half); }
      for (const w2 of r.wins) if (w2 !== w && Math.abs(w2.yaw - w.yaw) < 0.1) { const v = s * ((w2.x - w.x) * wx.x + (w2.z - w.z) * wx.z) / S; if (v > 0) m = Math.min(m, (v - half - w2.w / 2) / 2); } return Math.max(0, m); };
    // (over the kitchen's run: a short roman blind, no curtains down onto the worktop)
    const worktop = run && OW[run.k].some((q) => q[7] === w.id && q[1] > run.s - run.w / 2 && q[0] < run.s + run.w / 2);
    if (worktop) { box(mHeavy, -half, half, 50, 70, y1 - (y1 - y0) * 0.22, y1 + 60, Wn); G.attach(Wn); continue; }
    if (how === 'roman' || how === 'venetian') {
      const down = (y1 - y0) * (G.userData.down = 0.15 + 0.1 * rnd()), m = how === 'roman' ? mHeavy : M({ color: pick([0xf2f0eb, 0xd8d2c6, 0x2b2b2b, 0xb08a62]) }, 0.8);
      if (how === 'roman') { const n = 3, h = (down + 60) / n; for (let i = 0; i < n; i++) box(m, -half, half, 44 + 5 * (n - i), 58 + 9 * (n - i), y1 - down + i * h, y1 - down + (i + 1) * h + 12, Wn); } else box(m, -half, half, 50, 70, y1 - down, y1 + 60, Wn);
      if (how === 'venetian') for (let y = y1 - down + 30; y < y1; y += 60) box(m, -half, half, 40, 80, y, y + 6, Wn);
    } else for (const s of [-1, 1]) {
      const heavy = how === 'heavy', cw = Math.min(heavy ? 600 : 750, half * (0.45 + 0.25 * rnd())), hh = H - 75 - 27, g = new THREE.PlaneGeometry(MM(cw), MM(hh), 14, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, MM(heavy ? 45 : 30) * Math.sin(p.getX(i) / MM(cw) * Math.PI * (heavy ? 5 : 7)));
      g.computeVertexNormals();
      const c = new THREE.Mesh(g, heavy ? mHeavy : mSheer); const past = Math.min(cw - 150, 330, room(s) - 90); c.position.set(MM(s * (half + past - cw / 2)), MM(27 + hh / 2), -MM(112)); c.userData.merge = 1; Wn.add(c);
      if (heavy && rnd() < 0.6) { const c2 = new THREE.Mesh(g, mSheer); c2.position.set(MM(s * (half * 0.5)), MM(27 + hh / 2), -MM(80)); c2.scale.x = half / cw * 1.0; Wn.add(c2); }
    }
    // the rail the curtains hang on, a little longer than they reach, on its brackets from the wall
    if (draped) { const mr = M({ color: 0x3a3a3a, metalness: 0.5 }, 0.3), e = [-1, 1].map((s) => s * (half + Math.min(390, room(s) - 30))); box(mr, e[0], e[1], 100, 125, H - 76, H - 51, Wn); for (const x of e[1] - e[0] > 2000 ? [e[0] + 80, 0, e[1] - 80] : [e[0] + 80, e[1] - 80]) { box(mr, x - 9, x + 9, 2, 125, H - 74, H - 56, Wn); box(mr, x - 20, x + 20, 0, 12, H - 95, H - 40, Wn); } }
    G.attach(Wn);
  }
  // (the boxes and the curtains of one material: one mesh — a room is drawn in a few dozen calls, not
  // hundreds; none of it casts a shadow: the house's own walls do)
  G.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(G.matrixWorld).invert(), byMat = new Map(), gone = [];
  G.traverse((o) => { if (!o.isMesh || !o.userData.merge || o.userData.shared) return; const g2 = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(g2); gone.push(o); });
  for (const o of gone) { o.parent.remove(o); o.geometry.dispose(); }
  for (const [m, list] of byMat) {
    const ok = list.every((g2) => !!g2.index) || list.every((g2) => !g2.index);
    const geo = ok ? mergeGeometries(list, false) : null;
    if (geo) { const ms = new THREE.Mesh(geo, m); ms.receiveShadow = true; G.add(ms); for (const g2 of list) g2.dispose(); }
    else for (const g2 of list) { const ms = new THREE.Mesh(g2, m); ms.receiveShadow = true; G.add(ms); }
  }
  G.traverse((o) => { if (o.isMesh || o.isInstancedMesh) { o.userData.room = 1; if (!o.userData.shared) o.castShadow = false; } });
  // at night: lit or not (most rooms are), how bright
  G.userData.lit = rnd() < 0.75 || r.kind === 'living' || r.kind === 'hall'; G.userData.bright = 0.7 + 0.5 * rnd();
  G.userData.mats = mats; G.userData.lamps = lamps; G.userData.lampMat = lampMat; G.userData.tv = tvMat; G.userData.shine = shine; G.userData.arts = arts.length; G.userData.tvOn = r.kind === 'living' && rnd() < 0.5;
  G.userData.ways = ways; G.userData.lift = wet ? 1.5 : 1.25; G.userData.kind = r.kind; G.userData.open = !!r.open; G.userData.style = st;
  return G;
}

// the light spilling out of a window onto the ground in front of it at night
function spill(w, floor) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,205,140,0.85)'); gr.addColorStop(1, 'rgba(255,205,140,0)'); g.fillStyle = gr; g.fillRect(8, 0, 48, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const L = MM(2600), q = new THREE.Mesh(new THREE.PlaneGeometry(MM(w.w * 1.3), L), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  q.rotation.x = -Math.PI / 2; q.rotation.z = w.yaw; const out = new THREE.Vector3(Math.sin(w.yaw), 0, Math.cos(w.yaw));
  q.position.set(w.x + out.x * (L / 2 + MM(w.t / 2 || 150)), floor + MM(20), w.z + out.z * (L / 2 + MM(w.t / 2 || 150)));
  q.renderOrder = 7; q.userData.glow = 1; q.userData.spill = 1;
  return q;
}
// the whole house: its rooms (seed: a new set of dice each time «Готово» is pressed again)
export function buildInterior(app, seed = 0) {
  const G = new THREE.Group(), rooms = roomsOf(app), t = app.terrain, ground = Math.min(...rooms.map((q) => q.floor));
  const styles = Object.keys(STYLES), base = styles[mix(seed, rooms.length) % styles.length];
  // (the stairs' own wood for the balustrade; the stairs lit with the hall)
  const stairs = [], seenM = new Set(); app.wallView.stairs?.group?.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.emissive && !m.transparent && !seenM.has(m)) { seenM.add(m); stairs.push({ m, was: [m.emissive.clone(), m.emissiveMap, m.emissiveIntensity] }); m.emissive.set(0xffecd6).multiply(m.color); m.emissiveMap = m.map; m.needsUpdate = true; } });
  G.userData.stairs = stairs; const wd = stairs.find((q) => q.m.map)?.m, railed = app.objects.all('stair').some((q) => q.kind === 'ready'); const hung = []; for (const r of rooms) { r.hung = hung; r.base = base; r.floorPick = mix(seed, 5) % 7; if (wd) r.stairMat = { map: wd.map, color: wd.color, rail: railed }; }
  for (const r of rooms) {
    r.seed = mix(r.seed, seed);
    // (the house has a style; some rooms their own)
    r.style = rnd1(r.seed) < 0.6 ? base : styles[mix(r.seed, 3) % styles.length];
    const R = buildRoom(r); G.add(R);
    R.userData.spills = []; R.userData.winIds = r.wins.map((w) => w.id);
    for (const w of r.wins) {
      if (r.floor > ground + MM(1500)) continue;
      const out = new THREE.Vector3(Math.sin(w.yaw), 0, Math.cos(w.yaw)), gx = w.x + out.x * MM(800), gz = w.z + out.z * MM(800);
      const q = spill(w, t.inside(gx, gz) ? t.heightAt(gx, gz) : r.floor); G.add(q); R.userData.spills.push(q);
    }
  }
  G.userData.rooms = rooms.length; G.userData.list = rooms.map((r) => r.kind + ':' + r.style);
  return G;
}
// by day the rooms lit by the windows (a little of their own glow); at night lit rooms warm, the lamps
// bright, the TV flickering blue, the light out of the windows; the dark ones dark
// the rooms gone: the stairs' own materials as they were
export function interiorOff(G) { for (const { m, was } of G.userData.stairs || []) { m.emissive.copy(was[0]); m.emissiveMap = was[1]; m.emissiveIntensity = was[2]; m.needsUpdate = true; } G.userData.stairs = []; }
export function interiorLight(G, k, time = 0) {
  for (const q of G.userData.stairs || []) q.m.emissiveIntensity = 0.03 * (1 - k) + 0.27 * k;   // (the stairs in the lit hall)
  for (const R of G.children) {
    const u = R.userData; if (!u.mats) continue;
    const on = u.lit ? k * u.bright * 0.5 * (u.lift || 1) : 0, day = 0.07 * (1 - k);
    for (const m of u.mats) { m.emissiveIntensity = m.userData.glow * (day + on); if (m.lightMap) m.lightMapIntensity = on * 2.1; }
    for (const m of u.shine || []) m.emissiveIntensity = Math.max(m.userData.day * (1 - k), u.lit ? 1.5 * k * 1.4 : 0);
    u.lampMat.emissiveIntensity = u.lit ? 0.3 + 2.6 * k : 0.15 * (1 - k);
    u.tv.emissiveIntensity = u.tvOn && u.lit ? k * (0.8 + 0.4 * Math.sin(time * 7) * Math.sin(time * 2.3)) : 0;
    for (const q of u.spills || []) q.material.opacity = u.lit ? 0.55 * k : 0;
  }
}
