import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { boxOf } from './freeBrick.js';
import { beltContains, cellAt, plan } from './belt.js';
import { secOf, colTop, fillOf } from '../world/columns.js';
import { LANG } from '../i18n/i18n.js';
import { wallUnits } from '../world/timberWalls.js';

// The openings left in the masonry (by hand, block by block, or by a wall drawn with an
// opening): along each line of wall, in each course, the gaps between the units; a gap
// over the same place course after course is an opening — from the top of the course
// under it (or the floor) up to what spans it (a lintel, U-blocks, a ring beam, a slab).
//   → [{ x, z (the middle of the opening on the middle of the wall), y0, y1 (model),
//        w, h, t (mm), yaw (the window's: local +z = outside), ok, why }]
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const MIN_W = 350, MIN_H = 350;
const BAY_W = [450, 9000];   // (a frame's bay glazed: under 450 the frames eat the glass; over 6 m — several frames on coupling mullions, to 9 m)
const STRIP_FIRST = 'Под плитой ещё опалубка — сначала распалубка (стойки стоят в проёме)';
const NO_FLOOR = 'Под проёмом нет пола — сначала плита или ростверк между колоннами';

// the lines of wall: a direction (one way only), the offset across it (d), the half
// thickness (hw), the units along it { a0, a1, bot, top, b }
export function wallLines(units) {
  const lines = [];
  for (const b of units) {
    for (const [ax, az, along, across] of [[b.ux, b.uz, b.hl, b.hw], [-b.uz, b.ux, b.hw, b.hl]]) {
      // (a unit belongs to the line it runs along; a header / a turned one to both)
      if (along < across * 0.9 && across > MM(150)) continue;
      let ux = ax, uz = az;
      if (ux < -1e-6 || (Math.abs(ux) < 1e-6 && uz < 0)) { ux = -ux; uz = -uz; }
      const d = -b.x * uz + b.z * ux, a = b.x * ux + b.z * uz;
      let L = lines.find((l) => Math.abs(l.ux * uz - l.uz * ux) < 0.05 && Math.abs(l.d - d) < Math.max(l.hw, across) + MM(40));   // (laid by hand: up to 3° and 40 mm off)
      if (!L) lines.push((L = { ux, uz, d, hw: across, units: [] }));
      L.hw = Math.max(L.hw, across);
      L.units.push({ a0: a - along, a1: a + along, bot: b.bot, top: b.top, b });
    }
  }
  return lines;
}
// the courses of a line of wall: the units by the levels of their bottoms → [{ bot, top, us }]
// (a course of bricks under blocks is a course of its own: the step to the next one is over
// half the lower of the two units, not of the block; but bricks laid at the height of a course
// of blocks — a brick pier on the same line — are of that course (the one they are mostly
// beside), not courses between)
export function courseLevels(units) {
  const lv = [];
  for (const u of [...units].sort((p, q) => p.bot - q.bot)) {
    const uh = u.top - u.bot;
    let c = lv.at(-1), own = true;
    if (c && u.bot - c.bot > Math.min(uh, c.us[0].top - c.us[0].bot) * 0.5) {
      c = null;
      for (let i = lv.length - 1; i >= 0 && lv[i].top > u.bot; i--) if (uh < lv[i].h * 0.75 && Math.min(u.top, lv[i].top) - u.bot >= uh * 0.5) { c = lv[i]; own = false; break; }
    }
    if (!c) lv.push({ bot: u.bot, top: u.top, h: uh, us: [u] }); else { c.us.push(u); if (own) { c.top = Math.max(c.top, u.top); c.h = Math.max(c.h, uh); } }
  }
  return lv;
}
// (wood: the walls of squared timber too — for the openings; the facades are for masonry)
export const masonry = (app, wood = true) => (wood ? wallUnits(app.objects) : app.objects.all('unit')).filter((u) => u.p && u.s && u.q && u.kind !== 'prop').map(boxOf);

// the cast upright columns (poured at least to their middle): jambs of the openings between them
//   → [{ x, z, h (half the section, model), bot, top, r }]
export function columnJambs(app) {
  return app.objects.all('column').filter((r) => fillOf(r) > 0.5 && Math.hypot(r.tilt?.[0] || 0, r.tilt?.[1] || 0) < 0.01)
    .map((r) => ({ x: r.x, z: r.z, h: MM(secOf(r).a) / 2, bot: r.y0, top: colTop(r), r }));
}
// cast concrete (a slab, a raft, a ground beam) with its top at y (± 30 mm) over (x, z): a floor to stand on
function castFloorAt(app, x, z, y, below = MM(30), above = MM(30)) {
  for (const b of app.objects.all('belt')) {
    if (!(b.fill > 0.3)) continue;
    const k = cellAt(b, x, z), i = k < 0 ? -1 : plan(b).index[k];
    if (i >= 0) { const d = b.top + (b.lv[i] || 0) * S - y; if (d >= -below && d <= above) return true; }
  }
  // (a slab cast in its boards on the ground — «Фундамент»: its concrete is in the terrain, not a record — the owner's frame stood on one)
  const g = groundConcAt(app, x, z);
  return g != null && g - y >= -below && g - y <= above;
}
// the top of the concrete cast in the terrain at (x, z) (a ground slab, a strip), or null
function groundConcAt(app, x, z) {
  const t = app.terrain; if (!t?.inside?.(x, z)) return null;
  const i = t.index(x, z);
  return t.conc[i] > MM(20) && !(t.top?.[i] > MM(20)) ? t.heightAt(x, z) : null;
}
// the slab whose soffit spans an opening at (x, z) (or each side of it): the lowest one between lo and hi
function slabOver(app, x, z, lo, hi, side) {
  let best = null;
  for (const b of app.objects.all('belt')) {
    if (!(b.fill > 0.3) || b.top < lo || b.top > hi) continue;
    if (!beltContains(b, x, z) && !(side && side.every(([sx, sz]) => beltContains(b, sx, sz)))) continue;
    if (!best || b.top < best.top) best = b;
  }
  return best;
}

export function findOpenings(app) {
  const units = masonry(app), cols = columnJambs(app);
  if (!units.length) return columnBays(app, cols, units, []);
  // the middle of the masonry (which side of a wall is outside)
  let cx = 0, cz = 0; for (const b of units) { cx += b.x; cz += b.z; } cx /= units.length; cz /= units.length;
  const lines = wallLines(units);
  const out = [];
  for (const L of lines) {
    if (L.units.length < 3) continue;
    // its courses: the levels of the bottoms of the units
    const lv = courseLevels(L.units);
    // the columns standing in this line of wall (cast in it, the masonry laid up to them): jambs
    // (its section across the wall over ≥ 50 mm of the wall's thickness: a column set in front of a curtain wall is not a jamb)
    const jambs = cols.map((c) => ({ ...c, a: c.x * L.ux + c.z * L.uz, d: -c.x * L.uz + c.z * L.ux })).filter((c) => Math.min(c.d + c.h, L.d + L.hw) - Math.max(c.d - c.h, L.d - L.hw) >= MM(50));
    // each course: the masonry along it (joints bridged) and the columns beside it, the gaps between
    const covered = (c) => { const iv = [...c.us.map((u) => [u.a0, u.a1]), ...jambs.filter((j) => j.bot < c.bot + MM(30) && j.top > c.top - MM(30)).map((j) => [j.a - j.h, j.a + j.h])].sort((p, q) => p[0] - q[0]), m = []; for (const v of iv) { if (m.length && v[0] <= m.at(-1)[1] + MM(30)) m.at(-1)[1] = Math.max(m.at(-1)[1], v[1]); else m.push([...v]); } return m; };
    const gaps = lv.map((c) => { const m = covered(c), g = []; for (let i = 1; i < m.length; i++) if (m[i][0] - m[i - 1][1] >= MM(MIN_W)) g.push([m[i - 1][1], m[i][0]]); return g; });
    const used = lv.map(() => new Set());
    for (let k = 0; k < lv.length; k++) gaps[k].forEach((g0, gi) => {
      if (used[k].has(gi)) return;
      // up the courses while the gap goes on (the width: what is open in all of them)
      // (only the courses with masonry by the gap count: the courses of a pier or a wall further
      // along the same line, laid to other heights, neither stop nor split it)
      let a0 = g0[0], a1 = g0[1], top = k, prev = k;
      const by = (c) => c.us.some((u) => u.a1 > a0 - MM(300) && u.a0 < a1 + MM(300)) || jambs.some((j) => j.bot < c.bot + MM(30) && j.top > c.top - MM(30) && j.a + j.h > a0 - MM(300) && j.a - j.h < a1 + MM(300));   // (a column beside it counts)
      used[k].add(gi);
      for (let q = k + 1; q < lv.length; q++) {
        if (!by(lv[q])) continue;
        if (lv[q].bot - lv[prev].top > MM(60)) break;   // (a slab / a ring beam between: the next storey's opening)
        const j = gaps[q].findIndex((g) => Math.min(a1, g[1]) - Math.max(a0, g[0]) >= MM(MIN_W));
        if (j < 0) break;
        // a lintel cast in place spans it at this course (the course beside it, the gap filled
        // with concrete): the opening stops under it (a floor slab cast inside at this level does not)
        { const m = (a0 + a1) / 2, mx = L.ux * m - L.uz * L.d, mz = L.uz * m + L.ux * L.d;
          if (app.objects.all('belt').some((b) => b.kind !== 'slab' && b.fill > 0.3 && b.top > lv[prev].top - MM(30) && b.top < lv[q].bot + MM(40) && beltContains(b, mx, mz))) break; }
        used[q].add(j); a0 = Math.max(a0, gaps[q][j][0]); a1 = Math.min(a1, gaps[q][j][1]); top = prev = q;
      }
      // the bottom: the top of the course under it, or the floor (the bed under the first course)
      // the storey: back down to the first course over a slab / the foundation
      let k0 = k, kb = -1;
      for (let i = k - 1; i >= 0; i--) { if (!by(lv[i])) continue; if (kb < 0) kb = i; if (lv[k0].bot - lv[i].top <= MM(60)) k0 = i; else break; }
      const first = k === k0, yTop = lv[top].top;
      let y0 = !first ? lv[kb].top : lv[k].bot - (lv[k].us[0].b.u.bedT ?? MM(20));
      // nothing under it down to the bottom of the masonry beside it (any of it — a first course
      // laid a little off this line, a slab cast in the gap): the opening goes on down there
      const band = L.hw + MM(200), near = [];
      for (const b of units) {
        const ba = b.x * L.ux + b.z * L.uz, bd = -b.x * L.uz + b.z * L.ux, ext = Math.abs(b.hl * (b.ux * L.ux + b.uz * L.uz)) + Math.abs(b.hw * (-b.uz * L.ux + b.ux * L.uz));
        if (Math.abs(bd - L.d) < band && ba + ext > a0 - MM(1500) && ba - ext < a1 + MM(1500) && b.top > lv[k0].bot - MM(150)) near.push({ b, ba, ext });   // (this storey's)
      }
      const under = near.some((q) => q.ba + q.ext > a0 + MM(20) && q.ba - q.ext < a1 - MM(20) && q.b.bot < y0 - MM(5));
      const deep = Math.min(...near.map((q) => q.b.bot - (q.b.u.bedT ?? MM(20))));
      if (!under && deep < y0 - MM(30)) y0 = deep;
      // the top: a lintel / U-blocks / the next course spanning it, or a ring beam / a slab on the walls
      // the plane of this storey's wall by the opening (a wall upstairs set a little off the one
      // under it is on the same line, but the window goes in its own plane): the middle of the
      // units of these courses near it
      let Ld = L.d;
      { const ds = []; for (let q = k; q <= top; q++) for (const u of lv[q].us) if (u.a1 > a0 - MM(1200) && u.a0 < a1 + MM(1200)) ds.push(-u.b.x * L.uz + u.b.z * L.ux);
        if (ds.length) { ds.sort((p, q) => p - q); Ld = ds[ds.length >> 1]; } }
      // (between two columns: the window in the plane of their axes, as deep as they are — the jambs are theirs)
      const cj = jambs.filter((j) => Math.abs(j.a + j.h - a0) < MM(40) || Math.abs(j.a - j.h - a1) < MM(40));
      let T = L.hw * 2;
      if (cj.length >= 2) { Ld = cj.reduce((v, j) => v + j.d, 0) / cj.length; T = 2 * Math.min(...cj.map((j) => j.h)); }
      const mid = (a0 + a1) / 2, x = L.ux * mid - L.uz * Ld, z = L.uz * mid + L.ux * Ld;
      let y1 = null, why = null;
      const over = L.units.filter((u) => u.bot > yTop - MM(5) && u.bot < yTop + MM(80) && u.a0 < a1 && u.a1 > a0);
      if (over.length) {
        const iv = over.map((u) => [u.a0, u.a1]).sort((p, q) => p[0] - q[0]); let reach = a0 + MM(5), ok = true;
        for (const v of iv) { if (v[0] > reach + MM(30)) { ok = false; break; } reach = Math.max(reach, v[1]); }   // (the joints between them bridged)
        y1 = Math.min(...over.map((u) => u.bot)) - (over[0].b.u.bedT ?? 0);
        if (!ok || reach < a1 - MM(5)) why = 'Над проёмом кладка не сплошная — положите перемычку или U-блоки';
      } else {
        // a ring beam / a slab cast on the walls each side of it (its plan may stop at the gap:
        // it was set out on the masonry) spans it
        const side = (a) => [L.ux * a - L.uz * Ld, L.uz * a + L.ux * Ld];
        // (a column for a jamb: the slab on it — the masonry beside may stop short of its soffit)
        const hi = cj.length ? Math.max(yTop, ...cj.map((j) => j.top)) : yTop;
        const bl = slabOver(app, x, z, yTop - MM(30), hi + MM(80), [side(a0 - MM(150)), side(a1 + MM(150))]);
        // (a slab or a beam cast on the columns: on its props till stripped)
        if (bl) { y1 = bl.top; if (cj.length && !bl.stripped) why = STRIP_FIRST; }
        else { y1 = yTop; why = 'Над проёмом нет перемычки — сначала перемычка, U-блоки или перекрытие'; }
      }
      const w = (a1 - a0) / S, h = (y1 - y0) / S;
      if (h < MIN_H) return;
      // the outside: away from the middle of the masonry
      const nx = -L.uz, nz = L.ux, outSign = (x - cx) * nx + (z - cz) * nz >= 0 ? 1 : -1;
      const yaw = Math.atan2(-L.uz, L.ux) + (outSign > 0 ? 0 : Math.PI);
      const floor0 = Math.min(deep, lv[k0].bot - (lv[k0].us[0].b.u.bedT ?? MM(20)));   // (a doorway: from the floor, or over the first course — a step; a brick plinth under it too: ≤ 450 mm)
      out.push({ x, z, y0, y1, w: Math.round(w), h: Math.round(h), t: Math.round(T / S), yaw, ok: !why, why, floor: y0 - floor0 < MM(450), line: L });
    });
  }
  return columnBays(app, cols, units, out);
}

// the bays of a frame: two columns on a slab (a raft, a ground beam) with a slab cast on them, nothing laid
// between — an opening from the floor up to the soffit, the columns its jambs (a frame's glazing). Only
// the bays of the outline: a bay with columns on both sides of it (inside a grid) is not glazed.
// why the pairs of columns near an opening were not taken (the owner: «так и не встают окна» — the toast says which, not a riddle):
// [{ x, z (the pair's middle), why }] of the last search
export const bayRejects = [];
function columnBays(app, cols, units, out) {
  bayRejects.length = 0;
  // (columns that cannot be jambs at all: said where they stand)
  for (const r of app.objects.all('column')) {
    if (cols.some((c) => c.r === r)) continue;
    const ru = fillOf(r) <= 0.5 ? 'колонна ещё не залита бетоном' : 'колонна наклонная — в косой откос раму не ставят', en = fillOf(r) <= 0.5 ? 'the column is not cast yet' : 'the column leans — a frame does not go to a slanted jamb';
    bayRejects.push({ x: r.x, z: r.z, why: LANG === 'en' ? en : ru });
  }
  if (cols.length < 2) return out;
  const no = (A, B, ru, en) => bayRejects.push({ x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, why: LANG === 'en' ? en : ru });
  let cx = 0, cz = 0, n = 0;
  for (const q of [...cols, ...units]) { cx += q.x; cz += q.z; n++; }
  cx /= n; cz /= n;
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
    const A = cols[i], B = cols[j], dx = B.x - A.x, dz = B.z - A.z, D = Math.hypot(dx, dz);
    if (D > MM(BAY_W[1]) + A.h + B.h) continue;
    // along a line of the plan (x or z), their faces 450 mm to 9 m apart
    const ux = dx / D, uz = dz / D;
    // (set out by a finger: along the slab's sides within 20° — not across a grid's diagonal)
    if (Math.min(Math.abs(ux), Math.abs(uz)) > Math.sin(0.35)) { if (Math.min(Math.abs(ux), Math.abs(uz)) < Math.sin(0.6)) { const deg = Math.round(Math.asin(Math.min(Math.abs(ux), Math.abs(uz))) * 180 / Math.PI); no(A, B, `колонны стоят косо к сторонам плиты (${deg}°, можно до 20°)`, `the columns are askew to the slab's sides (${deg}°, up to 20°)`); } continue; }
    // (a square column's half across the line: its section seen along it)
    const hx = (c) => (secOf(c.r).round ? c.h : c.h * (Math.abs(ux) + Math.abs(uz)));
    const hA = hx(A), hB = hx(B), w = D - hA - hB;
    if (w < MM(BAY_W[0])) continue;
    // (columns of other heights: not one storey's bay — up to 100 mm: set by hand on a slab poured without the screed's rule)
    // (columns of different storeys — one on the slab over the other: no bay between them, nothing to say)
    if (Math.min(A.top, B.top) - Math.max(A.bot, B.bot) < MM(500)) continue;
    if (Math.abs(A.top - B.top) > MM(100)) { const dmm = Math.round(Math.abs(A.top - B.top) / S); no(A, B, `верх колонн разный на ${dmm} мм (можно до 100)`, `the columns' tops differ by ${dmm} mm (up to 100)`); continue; }
    const t = Math.min(A.h, B.h), x = (A.x + B.x) / 2 + (ux * (hA - hB)) / 2, z = (A.z + B.z) / 2 + (uz * (hA - hB)) / 2;
    const al = (c) => (c.x - A.x) * ux + (c.z - A.z) * uz, ac = (c) => (c.x - A.x) * -uz + (c.z - A.z) * ux;
    // no column between them (the bay is to the next one)
    // (only this storey's columns: those under or over the pair on other storeys — on the same axes — are not between them)
    const same = (c) => c.bot < Math.min(A.top, B.top) - MM(300) && c.top > Math.max(A.bot, B.bot) + MM(300);
    if (cols.some((c, k) => k !== i && k !== j && same(c) && Math.abs(ac(c)) < c.h + t && al(c) > hA && al(c) < D - hB)) continue;
    // columns beside the bay on each side (along it, up to 9 m off): both — an inner axis of the grid
    const sideHas = (sg) => cols.some((c, k) => k !== i && k !== j && same(c) && al(c) > -A.h && al(c) < D + B.h && ac(c) * sg > MM(600) && ac(c) * sg < MM(9000) && Math.abs(c.top - Math.min(A.top, B.top)) < MM(300));
    const sp = sideHas(1), sn = sideHas(-1);
    if (sp && sn) continue;
    // the floor: the higher of their feet; the head: a slab on both
    const y0 = Math.max(A.bot, B.bot), top = Math.min(A.top, B.top);
    const sl = slabOver(app, x, z, top - MM(100), Math.max(A.top, B.top) + MM(100), [[A.x, A.z], [B.x, B.z]]);
    if (!sl) {
      // (a slab over them at another height, or none)
      const any = app.objects.all('belt').filter((b) => b.fill > 0.3 && b.top > y0 + MM(500) && beltContains(b, x, z)).sort((a, b) => a.top - b.top)[0];
      if (!any) no(A, B, 'на этих колоннах нет залитого перекрытия', 'there is no cast slab on these columns');
      else { const dmm = Math.round((any.top - top) / S); no(A, B, `низ плиты на ${dmm} мм от верха колонн — плита не на них`, `the slab's underside is ${dmm} mm off the columns' tops — not on them`); }
      continue;
    }
    const y1 = sl.top;
    if (y1 - y0 < MM(1800)) { { const hm = ((y1 - y0) / S / 1000).toFixed(2), cm = (Math.min(A.top - A.bot, B.top - B.bot) / S / 1000).toFixed(2); no(A, B, `колонны ${cm.replace('.', ',')} м, от пола до плиты ${hm.replace('.', ',')} м — нужно не меньше 1,8 м (этаж 2,7–3 м): колонны выше — «Колонны» → «Размеры» → «Высота, рядов»`, `the columns are ${cm} m, ${hm} m from the floor to the slab — at least 1.8 m is needed (a storey 2.7–3 m): taller columns — «Columns» → «Sizes» → «Height, courses»`); } continue; }   // (under 1,8 m between the columns' feet and the slab: a crawl space on piles, not a storey)
    // masonry laid in the bay: its openings are the masonry's own (found above)
    if (units.some((u) => al(u) > hA && al(u) < D - hB && Math.abs(ac(u)) < t + MM(200) && u.top > y0 + MM(30) && u.bot < y1 - MM(30))) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(MM(150), w / 2) && Math.abs(o.y0 - y0) < MM(300))) continue;
    // what the window stands on: cast concrete at the columns' feet all along the bay (+100 each side), not the ground
    let floorOk = true;
    for (let k = 0; k <= 8 && floorOk; k++) { const a = hA - MM(100) + (w + MM(200)) * k / 8, px = A.x + ux * a, pz = A.z + uz * a;
      if (!castFloorAt(app, px, pz, y0, MM(150), MM(60))) floorOk = false; }   // (a floor poured by hand: bumps of ±60 mm)
    let lux = ux, luz = uz; if (lux < -1e-6 || (Math.abs(lux) < 1e-6 && luz < 0)) { lux = -lux; luz = -luz; }
    const d = -x * luz + z * lux, nx = -luz, nz = lux;
    // the outside: the side with no columns (a row on its own: away from the middle of the building)
    const s0 = (lux === ux && luz === uz) ? 1 : -1;   // (ac's side +1 in the line's own normal)
    // (two columns on their own: the house is where the slab over them goes — its middle; the centre of the columns is on the line)
    let mx = cx, mz = cz; if (!sp && !sn) { const P = plan(sl); let n2 = 0, sx = 0, sz = 0; for (let k = 0; k < sl.ni * sl.nj; k++) if (P.index[k] >= 0) { const ii = k % sl.ni, jj = (k / sl.ni) | 0, s1 = (ii + 0.5) * sl.c, t1 = (jj + 0.5) * sl.c; sx += sl.o[0] + sl.u[0] * s1 - sl.u[1] * t1; sz += sl.o[1] + sl.u[1] * s1 + sl.u[0] * t1; n2++; } if (n2) { mx = sx / n2; mz = sz / n2; } }
    const outSign = sp !== sn ? (sp ? -s0 : s0) : (x - mx) * nx + (z - mz) * nz >= 0 ? 1 : -1;
    const yaw = Math.atan2(-luz, lux) + (outSign > 0 ? 0 : Math.PI);
    const why = !floorOk ? NO_FLOOR : !sl.stripped ? STRIP_FIRST : null;
    out.push({ x, z, y0, y1, w: Math.round(w / S), h: Math.round((y1 - y0) / S), t: Math.round((2 * t) / S), yaw, ok: !why, why, floor: true, cols: [A.r.id, B.r.id], line: { ux: lux, uz: luz, d, hw: t, units: [] } });
  }
  return out;
}

// the opening the finger is over (on the screen: inside its outline, else the nearest
// middle within 160 px); screen(v) → { x, y, front }
export function openingAt(list, p, screen, finger) {
  let best = null, bd = Infinity;
  for (const o of list) {
    const c = new THREE.Vector3(o.x, (o.y0 + o.y1) / 2, o.z);
    let d;
    if (finger) {
      const sp = screen(c); if (!sp.front) continue;
      d = Math.hypot(sp.x - finger.x, sp.y - finger.y);
      // inside its outline on the screen: the corners
      const ux = Math.cos(o.yaw), uz = -Math.sin(o.yaw), hw = o.w * S / 2;
      const cs = [[-hw, o.y0], [hw, o.y0], [hw, o.y1], [-hw, o.y1]].map(([a, y]) => screen(new THREE.Vector3(o.x + ux * a, y, o.z + uz * a)));
      const xs = cs.map((q) => q.x), ys = cs.map((q) => q.y);
      if (finger.x > Math.min(...xs) && finger.x < Math.max(...xs) && finger.y > Math.min(...ys) && finger.y < Math.max(...ys)) d *= 0.2;
      else if (d > 160) continue;
    } else { d = Math.hypot(p.x - o.x, p.z - o.z); if (d > o.w * S / 2 + 0.03 || p.y < o.y0 - 0.01 || p.y > o.y1 + 0.01) continue; }
    if (d < bd) bd = d, best = o;
  }
  return best;
}

// Corner openings (for corner glazing): two walls meeting at a corner, both stopping short of it
// course after course — the corner itself open from the floor (or a sill course) up to the slab /
// the ring beam cast over it, which carries the corner (a cantilever: no post in the corner).
//   → [{ corner: true, O: [x, z] (the outer corner), dA, dB (unit, from the corner along each wall
//        toward its masonry), wA, wB (mm: the corner to each wall's masonry), tA, tB (mm), y0, y1,
//        x, z, w, h, yaw (for picking: leg A), ok, why, floor }]
export function findCorners(app) {
  const units = masonry(app);
  if (units.length < 6) return columnCorners(app);
  let cx = 0, cz = 0; for (const b of units) { cx += b.x; cz += b.z; } cx /= units.length; cz /= units.length;
  const lines = wallLines(units).filter((L) => L.units.length >= 3), out = [];
  // a course of a line: its bottom, top and what it covers along it (the joints bridged)
  const courses = (L) => {
    const lv = courseLevels(L.units);
    for (const c of lv) { const iv = c.us.map((u) => [u.a0, u.a1]).sort((p, q) => p[0] - q[0]), m = []; for (const v of iv) { if (m.length && v[0] <= m.at(-1)[1] + MM(30)) m.at(-1)[1] = Math.max(m.at(-1)[1], v[1]); else m.push([...v]); } c.m = m; }
    return lv;
  };
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const A = lines[i], B = lines[j];
    if (Math.abs(A.ux * B.ux + A.uz * B.uz) > 0.05) continue;
    // where their axes cross: a point of a line has p·n = d (n = (−uz, ux))
    const det = -A.uz * B.ux + A.ux * B.uz;
    if (Math.abs(det) < 1e-9) continue;
    const Cx = (A.d * B.ux - A.ux * B.d) / det, Cz = (-A.uz * B.d + B.uz * A.d) / det;
    const aC = Cx * A.ux + Cz * A.uz, bC = Cx * B.ux + Cz * B.uz;
    // each wall's masonry on one side of the corner only, and near it (not a wall far off on the same line)
    const side = (L, c) => { const m = L.units.map((u) => (u.a0 + u.a1) / 2 - c); return m.every((v) => v > 0) ? 1 : m.every((v) => v < 0) ? -1 : 0; };
    const sA = side(A, aC), sB = side(B, bC);
    if (!sA || !sB) continue;
    const endA = sA > 0 ? Math.min(...A.units.map((u) => u.a0)) : Math.max(...A.units.map((u) => u.a1)), endB = sB > 0 ? Math.min(...B.units.map((u) => u.a0)) : Math.max(...B.units.map((u) => u.a1));
    if (Math.abs(endA - aC) > MM(7000) || Math.abs(endB - bC) > MM(7000)) continue;
    // the courses: open at the corner in both (the masonry's end in each this far from the corner)
    const ca = courses(A), cb = courses(B), lv = [];
    for (const c of ca) {
      const d = cb.find((q) => Math.abs(q.bot - c.bot) < (c.top - c.bot) * 0.5);
      if (!d) continue;
      const gap = (cs, cc, s, hwO) => { const e = s > 0 ? Math.min(...cs.m.map((v) => v[0]).filter((v) => v > cc - hwO - MM(30))) : Math.max(...cs.m.map((v) => v[1]).filter((v) => v < cc + hwO + MM(30))); return Number.isFinite(e) ? Math.abs(e - cc) - hwO : 0; };
      lv.push({ bot: Math.min(c.bot, d.bot), top: Math.max(c.top, d.top), gA: gap(c, aC, sA, B.hw), gB: gap(d, bC, sB, A.hw), bed: c.us[0].b.u.bedT ?? MM(20) });
    }
    // the open run at the top of the storey: down from the top course while both are open
    let k1 = lv.length - 1; while (k1 >= 0 && !(lv[k1].gA >= MM(MIN_W) && lv[k1].gB >= MM(MIN_W))) k1--;
    if (k1 < 0) continue;
    let k0 = k1; while (k0 > 0 && lv[k0 - 1].gA >= MM(MIN_W) && lv[k0 - 1].gB >= MM(MIN_W) && lv[k0].bot - lv[k0 - 1].top < MM(60)) k0--;
    const gA = Math.min(...lv.slice(k0, k1 + 1).map((c) => c.gA)), gB = Math.min(...lv.slice(k0, k1 + 1).map((c) => c.gB));
    const y0 = k0 > 0 && lv[k0].bot - lv[k0 - 1].top < MM(60) ? lv[k0 - 1].top : lv[k0].bot - lv[k0].bed, yTop = lv[k1].top;
    // the outer corner (the outer faces of both walls), the walls' directions from it
    const nAx = -A.uz, nAz = A.ux, nBx = -B.uz, nBz = B.ux;
    const oA = ((Cx - cx) * nAx + (Cz - cz) * nAz) >= 0 ? 1 : -1, oB = ((Cx - cx) * nBx + (Cz - cz) * nBz) >= 0 ? 1 : -1;
    const Ox = Cx + nAx * oA * A.hw + nBx * oB * B.hw, Oz = Cz + nAz * oA * A.hw + nBz * oB * B.hw;
    const dA = [A.ux * sA, A.uz * sA], dB = [B.ux * sB, B.uz * sB];
    const wA = Math.round((gA + 2 * B.hw) / S), wB = Math.round((gB + 2 * A.hw) / S);
    // over it: a slab / a ring beam cast over the corner carries it
    const px = Ox + (dA[0] + dB[0]) * MM(100), pz = Oz + (dA[1] + dB[1]) * MM(100);
    const bl = app.objects.all('belt').find((b) => b.fill > 0.3 && b.top > yTop - MM(30) && b.top < yTop + MM(80) && beltContains(b, px, pz));
    const y1 = bl ? bl.top : yTop, h = Math.round((y1 - y0) / S);
    if (h < MIN_H) continue;
    // (the floor under the corner: the highest of the slabs under it and the lowest course of THIS storey — a wall's line may run on
    // through the storeys, its lowest unit on the ground floor)
    const below = [...A.units, ...B.units].map((u) => u.bot - (u.b.u.bedT ?? MM(20))).filter((v) => v <= y0 + MM(30));
    const slabs = app.objects.all('belt').filter((b) => b.fill > 0.3 && b.top <= y0 + MM(30) && beltContains(b, px, pz)).map((b) => b.top);
    const floor0 = Math.max(slabs.length ? Math.max(...slabs) : -Infinity, ...below.filter((v) => !slabs.length || v >= Math.max(...slabs) - MM(30)), below.length ? Math.min(...below) : y0);
    const mx = Ox + dA[0] * MM(wA / 2) + dB[0] * MM(150), mz = Oz + dA[1] * MM(wA / 2) + dB[1] * MM(150);
    out.push({ corner: true, O: [+Ox.toFixed(6), +Oz.toFixed(6)], dA, dB, wA, wB, tA: Math.round(A.hw * 2 / S), tB: Math.round(B.hw * 2 / S), y0, y1, h, w: Math.min(wA, wB), t: Math.round(A.hw * 2 / S),
      x: mx, z: mz, yaw: Math.atan2(-dA[1], dA[0]), ok: !!bl, why: bl ? null : 'Над угловым проёмом нужна плита или монолитный пояс — угол без стойки держит перекрытие (консоль)', floor: y0 - floor0 < MM(450) });
  }
  return [...out, ...columnCorners(app)];
}

// Corner glazing in a frame of columns (the owner, 2026-12-03: a storey of columns with no column in a corner — the slab over it
// carries the corner as a cantilever): for each cast slab, the columns of one storey under it (tops at its underside ± 100); a
// corner of their rows with no column in it (none within 600 mm of where the two rows cross) and the slab over it — two legs
// from the corner, each to the face of the nearest column of its row; the glass lines 105 in from the columns' outer faces.
//   → openings as findCorners gives them
function columnCorners(app) {
  const out = [], all = columnJambs(app), units = masonry(app);
  for (const sl of app.objects.all('belt')) {
    if (!(sl.fill > 0.3) || !(sl.piles >= 3)) continue;   // (a slab laid on columns)
    const ux = sl.u[0], uz = sl.u[1];
    const cs = all.filter((c) => Math.abs(c.top - sl.top) < MM(100) && beltContains(sl, c.x, c.z)).map((c) => ({ ...c, s: c.x * ux + c.z * uz, t: -c.x * uz + c.z * ux, hs: secOf(c.r).round ? c.h : c.h * (Math.abs(ux) + Math.abs(uz)) }));
    if (cs.length < 3) continue;
    const S0 = Math.min(...cs.map((c) => c.s)), S1 = Math.max(...cs.map((c) => c.s)), T0 = Math.min(...cs.map((c) => c.t)), T1 = Math.max(...cs.map((c) => c.t));
    if (S1 - S0 < MM(900) || T1 - T0 < MM(900)) continue;
    const row = MM(400);
    for (const sc of [S0, S1]) for (const tc of [T0, T1]) {
      // the rows meeting at this corner: along t = tc (leg A, along s) and along s = sc (leg B, along t)
      const ra = cs.filter((c) => Math.abs(c.t - tc) < row), rb = cs.filter((c) => Math.abs(c.s - sc) < row);
      if (!ra.length || !rb.length) continue;
      // (the corner's own column: the two rows' nearest ends meet)
      const A = ra.sort((p, q) => Math.abs(p.s - sc) - Math.abs(q.s - sc))[0], B = rb.sort((p, q) => Math.abs(p.t - tc) - Math.abs(q.t - tc))[0];
      const Cs = B.s, Ct = A.t;
      if (cs.some((c) => Math.hypot(c.s - Cs, c.t - Ct) < MM(600))) continue;
      // (a cell of the frame with this one corner left open: its other three columns stand — the one across from the corner too)
      if (!cs.some((c) => Math.hypot(c.s - A.s, c.t - B.t) < MM(600))) continue;
      // (masonry at the corner: a wall's own corner — findCorners above; not a frame's)
      if (units.some((u) => Math.hypot(u.x * ux + u.z * uz - Cs, -u.x * uz + u.z * ux - Ct) < MM(1500) && u.top > Math.max(A.bot, B.bot) && u.bot < sl.top)) continue;
      const sa = Math.sign(A.s - Cs), sb = Math.sign(B.t - Ct);
      if (!sa || !sb) continue;
      // outward: away from the columns' middle
      const oS = -sa, oT = -sb;
      const Os = Cs + oS * B.hs, Ot = Ct + oT * A.hs;
      const wA = Math.round((Math.abs(A.s - Os) - A.hs) / S), wB = Math.round((Math.abs(B.t - Ot) - B.hs) / S);
      if (wA < 500 || wB < 500 || wA > 7000 || wB > 7000) continue;
      const W = (s1, t1) => [s1 * ux - t1 * uz, s1 * uz + t1 * ux];
      const O = W(Os, Ot), dA = [ux * sa, uz * sa], dB = [-uz * sb, ux * sb];
      // the slab over the corner (a cantilever reaches it), the floor under both legs
      const pin = W(Os - oS * MM(200), Ot - oT * MM(200));
      if (!beltContains(sl, pin[0], pin[1])) continue;
      const y0 = Math.max(A.bot, B.bot), y1 = sl.top;
      if (y1 - y0 < MM(1800)) continue;
      let floorOk = true;
      for (const [d, w] of [[dA, wA], [dB, wB]]) for (let k = 0; k <= 6 && floorOk; k++) { const a = MM(w) * k / 6, px = O[0] + d[0] * a + (dA[0] + dB[0]) * MM(120), pz = O[1] + d[1] * a + (dA[1] + dB[1]) * MM(120); if (!castFloorAt(app, px, pz, y0, MM(150), MM(60))) floorOk = false; }
      const why = !floorOk ? NO_FLOOR : !sl.stripped ? STRIP_FIRST : null;
      const mx = O[0] + dA[0] * MM(wA / 2) + dB[0] * MM(150), mz = O[1] + dA[1] * MM(wA / 2) + dB[1] * MM(150);
      out.push({ corner: true, frame: true, O: [+O[0].toFixed(6), +O[1].toFixed(6)], dA, dB, wA, wB, tA: Math.round(A.hs * 2 / S), tB: Math.round(B.hs * 2 / S), y0, y1, h: Math.round((y1 - y0) / S), w: Math.min(wA, wB), t: Math.round(A.hs * 2 / S),
        x: mx, z: mz, yaw: Math.atan2(-dA[1], dA[0]), ok: !why, why, floor: true, cols: [A.r.id, B.r.id] });
    }
  }
  return out;
}

// A recessed glazing line (the owner, 2026-12-01: panoramic windows set back in the wall — under a slab that projects over them,
// between side walls / columns): the finger on the floor of a recess under a cast slab → the glass across it at the finger's depth,
// from the support on one side to the support on the other (masonry, columns), from the floor slab to the soffit (or a beam /
// a capital under it); no further out than 200 mm from the slab's edge (the frame, the edge's finish, the drip). Open on two sides
// — a corner of the slab over it, a support along each of the other two: corner glazing (no post in the corner).
//   → an opening as findOpenings / findCorners give (recess: true), or null
const RECESS_W = [450, 12000];   // (over 6 m: aluminium frames side by side on coupling mullions — windows.js)
const EDGE_MIN = 200, RECESS_H = 1500;
export function recessAt(app, p) {
  if (!p) return null;
  // the floor: cast concrete with its top just under the point (the highest such); the head: the lowest soffit over it, ≥ 1,8 m up
  let floor = null, fy = -Infinity;
  for (const b of app.objects.all('belt')) {
    if (!(b.fill > 0.3)) continue;
    const k = cellAt(b, p.x, p.z), i = k < 0 ? -1 : plan(b).index[k];
    if (i < 0) continue;
    const t = b.top + (b.lv[i] || 0) * S;
    if (t <= p.y + MM(60) && t > fy) { fy = t; floor = b; }
  }
  // (or a slab cast in its boards on the ground: its concrete in the terrain)
  { const g = groundConcAt(app, p.x, p.z); if (g != null && g <= p.y + MM(60) && g > fy) { fy = g; floor = 'ground'; } }
  if (!floor) return null;
  // (from 1,5 m clear — as a floor-to-ceiling window goes; the owner's upper storey is 1,79 m, 2026-12-13)
  const head = slabOver(app, p.x, p.z, fy + MM(RECESS_H), fy + MM(6000));
  if (!head) return null;
  const y0 = fy;
  // the supports: masonry units (over their bed joints: a probe at a joint is not a gap in the wall) and cast columns
  const units = masonry(app), boxes = units.map((b) => ({ x: b.x, z: b.z, ux: b.ux, uz: b.uz, hl: b.hl, hw: b.hw, bot: b.bot - MM(15), top: b.top + MM(15) }));
  const cols = columnJambs(app);
  for (const c of cols) boxes.push({ x: c.x, z: c.z, ux: 1, uz: 0, hl: c.h, hw: c.h, bot: c.bot, top: c.top, round: secOf(c.r).round });
  // the nearest support along (dx, dz) from (x, z) at the height y (≤ 12 m): { d, b }, d −1 — the point inside one
  const ray = (x, z, dx, dz, y) => {
    let best = Infinity, bb = null;
    for (const b of boxes) {
      if (b.bot > y || b.top < y) continue;
      const rx = x - b.x, rz = z - b.z, a = rx * b.ux + rz * b.uz, c = -rx * b.uz + rz * b.ux, da = dx * b.ux + dz * b.uz, dc = -dx * b.uz + dz * b.ux;
      let t0 = -Infinity, t1 = Infinity;
      for (const [o, d, h] of [[a, da, b.hl], [c, dc, b.hw]]) {
        if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) { t0 = Infinity; break; } continue; }
        const u0 = (-h - o) / d, u1 = (h - o) / d; t0 = Math.max(t0, Math.min(u0, u1)); t1 = Math.min(t1, Math.max(u0, u1));
      }
      if (t0 > t1 || t1 < 0) continue;
      if (t0 < 0) return { d: -1, b };
      if (t0 < best) { best = t0; bb = b; }
    }
    return best <= MM(RECESS_W[1]) ? { d: best, b: bb } : { d: Infinity, b: null };
  };
  const ys = [y0 + MM(200), y0 + MM(1300), head.top - MM(250)];
  // a side: the support found at 2 of the 3 heights at least (the third may look into a window in that wall); its nearest face
  const side = (x, z, dx, dz) => {
    let d = Infinity, n = 0, round = false, b = null;
    for (const y of ys) { const r = ray(x, z, dx, dz, y); if (r.d < 0) return { d: -1 }; if (Number.isFinite(r.d)) { n++; if (r.d < d) { d = r.d; round = !!r.b.round; b = r.b; } } }
    return n >= 2 ? { d, round, b } : { d: Infinity };
  };
  // the axes: the plan's, and the nearest wall's (a house set at an angle)
  const axes = [[1, 0], [0, 1]];
  { let nb = null, nd = MM(6000); for (const b of units) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < nd) { nd = d; nb = b; } }
    if (nb && Math.min(Math.abs(nb.ux), Math.abs(nb.uz)) > 0.02) axes.push([nb.ux, nb.uz], [-nb.uz, nb.ux]); }
  // how far the slab over runs from (x, z) along (dx, dz) (its edge), to 20 m
  const edge = (x, z, dx, dz) => { for (let d = MM(50); d < MM(20000); d += MM(50)) if (!beltContains(head, x + dx * d, z + dz * d)) return d - MM(25); return Infinity; };
  const snap = (v) => Math.round(v / MM(50)) * MM(50);
  // the point itself no nearer the slab's edge than 200 mm, along each axis (the glass is set back of it)
  { const q0 = p; p = { x: p.x, y: p.y, z: p.z }; void q0;
    for (const [ux, uz] of axes) for (const sg of [-1, 1]) { const e = edge(p.x, p.z, ux * sg, uz * sg); if (e < MM(EDGE_MIN)) { const k = MM(EDGE_MIN) - e + MM(10); p.x -= ux * sg * k; p.z -= uz * sg * k; } } }
  let best = null, corner = null;
  for (const [ux, uz] of axes) {
    const A = side(p.x, p.z, -ux, -uz), B = side(p.x, p.z, ux, uz);
    if (A.d < 0 || B.d < 0) return null;
    if (Number.isFinite(A.d) && Number.isFinite(B.d)) { const w = A.d + B.d; if (w >= MM(RECESS_W[0]) && w <= MM(RECESS_W[1]) && (!best || w < best.w)) best = { ux, uz, w }; }
    else if (Number.isFinite(A.d) !== Number.isFinite(B.d)) (corner ||= []).push({ ux, uz, sg: Number.isFinite(A.d) ? -1 : 1 });   // (sg: toward the support)
  }
  if (!best && corner?.length >= 2) return cornerRecess(app, p, corner, side, edge, snap, head, y0);
  if (!best) return null;
  const { ux, uz } = best, nx = -uz, nz = ux;
  // the outside: the side with no wall behind the glass (the rooms); either way — toward the nearer edge of the slab over it
  const s0 = -p.x * uz + p.z * ux, ln = (s) => [p.x + nx * (s - s0), p.z + nz * (s - s0)];
  const bp = ray(p.x, p.z, nx, nz, ys[1]).d, bn = ray(p.x, p.z, -nx, -nz, ys[1]).d;
  const out = Number.isFinite(bp) !== Number.isFinite(bn) ? (Number.isFinite(bp) ? -1 : 1) : edge(p.x, p.z, nx, nz) <= edge(p.x, p.z, -nx, -nz) ? 1 : -1;
  // the line at the finger's depth (to 50 mm), not nearer the slab's edge outside than 200 mm
  let s = snap(s0);
  { const [lx, lz] = ln(s), e = edge(lx, lz, nx * out, nz * out); if (e < MM(EDGE_MIN)) s -= out * (Math.ceil((MM(EDGE_MIN) - e) / MM(50)) * MM(50)); }
  let [lx, lz] = ln(s), A = side(lx, lz, -ux, -uz), B = side(lx, lz, ux, uz);
  if (!(A.d >= 0 && B.d >= 0 && Number.isFinite(A.d) && Number.isFinite(B.d))) return null;
  // (an opening in a wall's line — its two sides masonry of one depth: a wall's end and a pier facing it, the owner's «зелёный проём»: not a
  // recess but a window in the thickness of the wall, as any — its frame 70 in from the outer face, the joints foamed and taped, on a
  // support on the bare slab, its top under the slab with a sliding joint; the depth the finger was at does not matter — the realist)
  let jamb = null;
  // (each side's masonry along the glass's normal, from 20 mm inside its face: a pier or a wall's end is short (≤ 700), a cheek of a recess runs
  // on — a wall's opening needs one short side within the other)
  { const inAny = (x, z, y) => boxes.some((b) => y >= b.bot && y <= b.top && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) < b.hw);
    const ext = (dx, dz, d) => { const y = ys[1], bx = lx + dx * (d + MM(20)), bz = lz + dz * (d + MM(20)), c = bx * nx + bz * nz; if (!inAny(bx, bz, y)) return null;
      const at = (v) => inAny(bx + nx * v, bz + nz * v, y);
      // (25 mm steps to the edge, then halved to 1 mm)
      const reach = (sg) => { let v = 0; while (Math.abs(v) < MM(3000) && at(v + sg * MM(25))) v += sg * MM(25); let a = v, b = v + sg * MM(25); for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (at(m)) a = m; else b = m; } return a; };
      return [c + reach(-1), c + reach(1)]; };
    const da = !A.round && ext(-ux, -uz, A.d), db = !B.round && ext(ux, uz, B.d);
    if (da && db) { const short = [da, db].filter((e) => e[1] - e[0] <= MM(700)).sort((p, q) => (p[1] - p[0]) - (q[1] - q[0]))[0];
      if (short) { const lo = Math.max(da[0], db[0]), hi = Math.min(da[1], db[1]); if (hi - lo >= MM(100)) jamb = [lo, hi]; } } }
  if (jamb) { const sm = (jamb[0] + jamb[1]) / 2, here = lx * nx + lz * nz; lx += nx * (sm - here); lz += nz * (sm - here); A = side(lx, lz, -ux, -uz); B = side(lx, lz, ux, uz);
    if (!(A.d >= 0 && B.d >= 0 && Number.isFinite(A.d) && Number.isFinite(B.d))) return null; }
  const w = A.d + B.d;
  if (w < MM(RECESS_W[0]) || w > MM(RECESS_W[1])) return null;
  const x = lx + ux * (B.d - A.d) / 2, z = lz + uz * (B.d - A.d) / 2;
  const L = { x, z, ux, uz, w };
  const { why: why0, y1 } = recessLine(app, head, y0, [L]);
  let why = why0 || (A.round || B.round ? 'К круглой колонне раму ставят через доборный профиль — здесь витраж упрётся в округлость: поставьте его к плоской опоре' : null);
  const yaw = Math.atan2(nx * out, nz * out);
  // (behind the glass to the back wall under 0,9 m: said, not refused)
  const back = ray(x, z, -nx * out, -nz * out, ys[1]).d, note = Number.isFinite(back) && back < MM(900);
  let lux = ux, luz = uz; if (lux < -1e-6 || (Math.abs(lux) < 1e-6 && luz < 0)) { lux = -lux; luz = -luz; }
  if (jamb) return { x, z, y0, y1, w: Math.round(w / S), h: Math.round((y1 - y0) / S), t: Math.round((jamb[1] - jamb[0]) / S), yaw, ok: !why, why, floor: true, jamb: true, cols: true, line: { ux: lux, uz: luz, d: -x * luz + z * lux, hw: (jamb[1] - jamb[0]) / 2, units: [] } };
  return { x, z, y0, y1, w: Math.round(w / S), h: Math.round((y1 - y0) / S), t: 200, yaw, ok: !why, why, note, floor: true, recess: true, line: { ux: lux, uz: luz, d: -x * luz + z * lux, hw: MM(100), units: [] } };
}

// the glass lines of a recess { x, z, ux, uz, w } (each from its middle) under the slab `head` on the floor at y0: 9 points along
// each — concrete under at y0 (± 30 mm), the slab over, stripped; the top — the lowest thing under the slab over them (a beam,
// a ring beam, a capital flared 45° from its column) → { why, y1 }
function recessLine(app, head, y0, lines) {
  let y1 = head.top, why = null;
  const belts = app.objects.all('belt').filter((b) => b !== head && b.fill > 0.3 && b.top > y0 + MM(RECESS_H) && b.top < head.top - MM(5));
  const caps = head.cants ? app.objects.all('column').filter((c) => fillOf(c) >= 1 && Math.abs(colTop(c) - head.top) < MM(30)) : [];
  for (const L of lines) for (let k = 0; k <= 8; k++) {
    const t = -L.w / 2 + MM(100) + (L.w - MM(200)) * k / 8, px = L.x + L.ux * t, pz = L.z + L.uz * t;
    if (!why && !castFloorAt(app, px, pz, y0)) why = 'Под окном нет пола по всей ширине — сначала плита';
    if (!why && !beltContains(head, px, pz)) why = 'Над окном нет плиты по всей ширине — витраж ставят под перекрытие';
    for (const b of belts) if (beltContains(b, px, pz)) y1 = Math.min(y1, b.top);
    for (const c of caps) { const a = MM(secOf(c).a) / 2, e = secOf(c).round ? Math.hypot(px - c.x, pz - c.z) - a : Math.max(Math.abs(px - c.x), Math.abs(pz - c.z)) - a; if (e < MM(500)) y1 = Math.min(y1, head.top - (MM(500) - Math.max(0, e))); }
  }
  if (!why && !head.stripped) why = STRIP_FIRST;
  return { why, y1 };
}

// corner glazing in a recess: the slab over it open on two sides; along each of the other two a support (a wall, a column) —
// the two glass lines meet at the finger's point (to 50 mm), each ≥ 200 mm in from the slab's edges, the corner without a post
function cornerRecess(app, p, axes, side, edge, snap, head, y0) {
  const [a1, a2] = [axes[0], axes.find((q) => Math.abs(q.ux * axes[0].ux + q.uz * axes[0].uz) < 0.05)];
  if (!a2) return null;
  // dA, dB: from the corner toward each support; outside — away from both
  const dA = [a1.ux * a1.sg, a1.uz * a1.sg], dB = [a2.ux * a2.sg, a2.uz * a2.sg];
  // the corner point: snapped, then pulled in so each glass line is ≥ 200 mm from the edge out across it
  let cx = snap(p.x), cz = snap(p.z);
  for (const [o, q] of [[dA, dB], [dB, dA]]) {   // (the line along o is set off the edge across it: out = −q)
    const e = edge(cx, cz, -q[0], -q[1]);
    if (e < MM(EDGE_MIN)) { const k = Math.ceil((MM(EDGE_MIN) - e) / MM(50)) * MM(50); cx += q[0] * k; cz += q[1] * k; }
    void o;
  }
  const Q = MM(105), sa = side(cx, cz, dA[0], dA[1]), sb = side(cx, cz, dB[0], dB[1]);
  if (!(sa.d > 0 && sb.d > 0 && Number.isFinite(sa.d) && Number.isFinite(sb.d))) return null;
  if (sa.d < MM(350) || sb.d < MM(350)) return null;
  const O = [cx - (dA[0] + dB[0]) * Q, cz - (dA[1] + dB[1]) * Q];
  const lines = [{ x: cx + dA[0] * sa.d / 2, z: cz + dA[1] * sa.d / 2, ux: dA[0], uz: dA[1], w: sa.d }, { x: cx + dB[0] * sb.d / 2, z: cz + dB[1] * sb.d / 2, ux: dB[0], uz: dB[1], w: sb.d }];
  const { why, y1 } = recessLine(app, head, y0, lines);
  const wA = Math.round((sa.d + Q) / S), wB = Math.round((sb.d + Q) / S);
  // (for picking: leg A; its outside — away from leg B's support)
  const yaw = Math.atan2(-dB[0], -dB[1]);
  return { corner: true, recess: true, O, dA, dB, wA, wB, tA: 200, tB: 200, y0, y1, x: lines[0].x, z: lines[0].z, w: Math.round(sa.d / S), h: Math.round((y1 - y0) / S), yaw, ok: !why, why, floor: true, line: { ux: Math.abs(dA[0]), uz: Math.abs(dA[1]), d: 0, hw: MM(100), units: [] } };
}

// One side of a corner opening for a straight window / door (the owner, 2026-12-13: «теперь встаёт угловое, но другие не встают»): the leg
// the finger is nearer (along it, as a share of its length) — as an ordinary opening in its wall's line. Two straight frames meet in the corner
// as on a site, on a corner connector of their system (the realist): a square profile 70 × 70 in the corner square (70…140 in from both
// outer faces), both frames end on its faces, 140 from the corner; no post, the slab over it carries the corner.
//   → an opening {x, z, y0, y1, w, h, t, yaw, ok, why, floor, leg: 'A' | 'B', of: the corner} or null (a leg under MIN_W)
export const LEG = { out: 70, deep: 70 };
export function cornerLeg(o, p) {
  const [Ox, Oz] = o.O, rx = p ? p.x - Ox : 0, rz = p ? p.z - Oz : 0;
  const sA = rx * o.dA[0] + rz * o.dA[1], sB = rx * o.dB[0] + rz * o.dB[1];
  const legA = sA / o.wA >= sB / o.wB;
  const [d, e, wd, te, tself] = legA ? [o.dA, o.dB, o.wA, o.tB, o.tA] : [o.dB, o.dA, o.wB, o.tA, o.tB];
  // (A: from the plane of B's frame's outside face; B: from A's frame's inside face)
  const from = LEG.out + LEG.deep, w = wd - from;
  if (w < MIN_W) return null;
  const a = (from + wd) / 2, c = tself / 2, x = Ox + d[0] * MM(a) + e[0] * MM(c), z = Oz + d[1] * MM(a) + e[1] * MM(c);
  // (the window's local +z — outside: away from the other leg's wall, i.e. −e)
  const yaw = Math.atan2(-e[0], -e[1]);
  // (which end of the frame — local ±x = (cos yaw, −sin yaw) — is at the corner: no mounting gap there, the frames touch)
  const joint = -(d[0] * Math.cos(yaw) - d[1] * Math.sin(yaw)) > 0 ? 1 : -1;
  void te;
  return { x, z, y0: o.y0, y1: o.y1, w: Math.round(w), h: o.h, t: tself, yaw, joint, ok: o.ok, why: o.why, floor: o.floor, leg: legA ? 'A' : 'B', of: o, cO: o.O, ...(o.frame ? { cols: true } : {}) };
}

// The glass across a recess the finger looks THROUGH (the owner, 2026-12-13: «окно вставало в зелёный проём» — a room's open side between
// a wall's end and a pier, under the slab; the finger on it hits the wall behind, not the floor): from the point hit back along the line of
// sight to the camera, a recess looked for every 100 mm (at that height: its storey's floor and slab); the one whose glass the line crosses
// inside its outline, nearest the point hit. → as recessAt, or null
export function recessThrough(app, p, eye) {
  if (!p || !eye) return null;
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, hl = Math.hypot(dx, dz);
  if (hl < MM(300)) return null;
  const hx = dx / hl, hz = dz / hl, seen = new Set();
  for (let t = MM(100); t < Math.min(hl - MM(100), MM(8000)); t += MM(100)) {
    const R = recessAt(app, { x: p.x - hx * t, y: p.y - dy / hl * t, z: p.z - hz * t });
    if (!R?.ok || R.corner) continue;
    const key = Math.round(R.x / MM(10)) + ':' + Math.round(R.z / MM(10)) + ':' + R.w; if (seen.has(key)) continue; seen.add(key);
    // (the line of sight crosses its plane inside it, between the eye and the point)
    const nx = Math.sin(R.yaw), nz = Math.cos(R.yaw), den = dx * nx + dz * nz;
    if (Math.abs(den) < 1e-9) continue;
    const u = ((R.x - eye.x) * nx + (R.z - eye.z) * nz) / den;
    if (u <= 0 || u > 1 + 1e-6) continue;
    const cx = eye.x + dx * u, cy = eye.y + dy * u, cz = eye.z + dz * u, a = (cx - R.x) * Math.cos(R.yaw) - (cz - R.z) * Math.sin(R.yaw);
    if (Math.abs(a) <= R.w * S / 2 && cy >= R.y0 - MM(20) && cy <= R.y1 + MM(20)) return R;
  }
  return null;
}
