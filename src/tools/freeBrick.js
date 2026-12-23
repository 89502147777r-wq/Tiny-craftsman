import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { KINDS } from '../world/walls.js';
import { cellAt, plan, toFrame, snapS } from './belt.js';
import { COL_SECS, secOf, axisAt, colTop, castDone } from '../world/columns.js';

// Free masonry: bricks (and blocks next to other blocks) are laid one by one, anywhere —
// no wall records, no planned courses. Where a carried unit goes is worked out from what
// is around the finger:
//   beside one of its kind – it continues the course (head joint), lies alongside it (the
//                      next leaf), or turns 90° at its end for a corner (flush with one
//                      face) — the same course height as that one;
//   on bricks / blocks – on the top of what is under it (bed joint): along it at quarter
//                      steps, flush with one face or in the middle, or turned across it
//                      («Повернуть»);
//   on the ground      – a slab, a strip, the ground: on the highest point under it,
//                      parallel to the nearest edge of that surface (flush with it when
//                      close), «Повернуть» turns it.
// Beside wins over on top, on top over the bare ground, then the nearest to the finger
// on the screen; refused (red) when it would cut into masonry or has nothing under it.
const S = 1 / 1000 / MODEL_SCALE;
const _Y = new THREE.Vector3(0, 1, 0);

// sizes of a free unit (model): length, height, width, head joint, bed joint, first bed
const blockish = (k) => k === 'block' || k === 'ublock';
export function dims(kind, half = false) {
  if (kind === 'cinder') { const k = KINDS.cinder; return { L: (half ? (k.L - k.head) / 2 : k.L) * S, Lf: k.L * S, H: k.H * S, W: k.W * S, J: k.head * S, B: k.bed * S, B0: k.bed0 * S, kind: 'cinder', grp: 'cinder' }; }
  const k = KINDS[blockish(kind) ? 'block' : 'brick'];
  // half: a half unit (sawn / broken in two: a joint shorter than half)
  return { L: (half ? (k.L - k.head) / 2 : k.L) * S, Lf: k.L * S, H: k.H * S, W: (k.W || k.T) * S, J: k.head * S, B: k.bed * S, B0: k.bed0 * S, kind: kind === 'ublock' ? 'ublock' : blockish(kind) ? 'block' : 'brick', grp: blockish(kind) ? 'block' : 'brick' };
}
const group = (u) => (u.kind === 'prop' ? 'prop' : u.kind === 'cinder' ? 'cinder' : blockish(u.kind) ? 'block' : 'brick');

function yawOf(q) { const v = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().fromArray(q)); return Math.atan2(-v.z, v.x); }

// a laid unit as a box: centre, axes, half sizes, bottom / top
// (the units as boxes, made once for each state of the plot — a brick house has thousands)
let _bx = null;
export function unitBoxes(app) {
  const v = app.objects.ver || 0;
  if (!_bx || _bx.v !== v || _bx.o !== app.objects) _bx = { v, o: app.objects, all: app.objects.all('unit').filter((u) => u.p && u.s && u.q).map(boxOf) };
  return _bx.all;
}
// the units near a place (a grid of 1 m cells, each unit in every cell it reaches): what is near
// a place is looked up, not searched for among all
export function boxesNear(app, x, z, r) {
  const all = unitBoxes(app), C = 0.1;
  if (!_bx.grid) {
    const g = _bx.grid = new Map();
    for (const b of all) {
      const R = Math.max(b.hl, b.hw) * 1.42;
      for (let i = Math.floor((b.x - R) / C); i <= Math.floor((b.x + R) / C); i++) for (let j = Math.floor((b.z - R) / C); j <= Math.floor((b.z + R) / C); j++) { const k = i * 100003 + j; (g.get(k) || g.set(k, []).get(k)).push(b); }
    }
  }
  const out = [], st = _bx.st = (_bx.st || 0) + 1;   // (each unit once: marked with this look-up's number)
  for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) { const L = _bx.grid.get(i * 100003 + j); if (L) for (const b of L) if (b._st !== st) { b._st = st; out.push(b); } }
  return out;
}
export function boxOf(u) {
  const yaw = yawOf(u.q);
  return { u, x: u.p[0], z: u.p[2], yaw, ux: Math.cos(yaw), uz: -Math.sin(yaw), hl: u.s[0] / 2, hw: u.s[2] / 2, bot: u.p[1] - u.s[1] / 2, top: u.p[1] + u.s[1] / 2, kind: u.lintel ? 'lintel' : group(u) };
}

// two boxes overlap in plan (separating axes), shrunk a little
function overlap2(a, b, shrink = 0.4 * S) {
  for (const [ax, az] of [[a.ux, a.uz], [-a.uz, a.ux], [b.ux, b.uz], [-b.uz, b.ux]]) {
    const ra = Math.abs(a.hl * (a.ux * ax + a.uz * az)) + Math.abs(a.hw * (-a.uz * ax + a.ux * az));
    const rb = Math.abs(b.hl * (b.ux * ax + b.uz * az)) + Math.abs(b.hw * (-b.uz * ax + b.ux * az));
    if (Math.abs((b.x - a.x) * ax + (b.z - a.z) * az) >= ra + rb - 2 * shrink) return false;
  }
  return true;
}
function inside(b, x, z, m = 0) {
  const dx = x - b.x, dz = z - b.z;
  return Math.abs(dx * b.ux + dz * b.uz) <= b.hl + m && Math.abs(-dx * b.uz + dz * b.ux) <= b.hw + m;
}

// the bed joint under a laid unit (model): stored on free ones; a course of a wall: the
// first one on mortar, the others on glue / mortar
function bedOf(u, D) { return u.bedT ?? (u.row === 0 && !u.free ? D.B0 : D.B); }

// The concrete of a ring beam (армопояс) over (x, z): its top, or -Infinity. The next
// course goes on it (on mortar, like the first course on a slab), never into it.
// (maxBase: only what is cast from that height down — a slab whose underside is over it is a roof over the masonry being laid, not the
// surface it goes on: the owner, 2026-12-12 «кладку и под уже готовой крышей»)
export function beltTopAt(app, x, z, maxBase = Infinity, spans = null) {
  let h = -Infinity;
  for (const b of app.objects.all('belt')) {
    if (!(b.fill > 0)) continue;
    if (b.top > maxBase && !spans) continue;
    const k = cellAt(b, x, z), P = k < 0 ? null : plan(b), i = k < 0 ? -1 : P.index[k];
    if (i < 0) continue;
    // (an edge cell: the cast edge where it really is — its boards on the masonry's faces (snapS), not the 100 mm cell: the owner,
    // 2026-12-12 — a block butted to a wall under a slab went red, the slab's last cell 82 mm past the wall's face)
    const [s0, t0] = toFrame(b, x, z), ci = k % b.ni, cj = (k / b.ni) | 0, off = (di, dj) => { const q = ci + di, r = cj + dj; return q < 0 || r < 0 || q >= b.ni || r >= b.nj || P.index[r * b.ni + q] < 0; };
    if (off(1, 0) && s0 > snapS(b, (ci + 1) * b.c, t0)[0] - 3 * S) continue;
    if (off(-1, 0) && s0 < snapS(b, ci * b.c, t0)[0] + 3 * S) continue;
    if (off(0, 1) && t0 > snapS(b, s0, (cj + 1) * b.c)[1] - 3 * S) continue;
    if (off(0, -1) && t0 < snapS(b, s0, cj * b.c)[1] + 3 * S) continue;
    const top = b.top + (b.lv[i] || 0) * S;
    if (spans) spans.push([b.top, top]); else h = Math.max(h, top);
  }
  return h;
}
// The top of a cast column / pile over (x, z) (columns.js), or -Infinity: masonry goes on it
export function colTopAt(app, x, z, maxBase = Infinity, spans = null) {
  let h = -Infinity;
  for (const r of app.objects.all('column')) {
    if (!castDone(r)) continue;
    if ((r.y0 ?? -Infinity) > maxBase && !spans) continue;
    const top = colTop(r), [cx, cz] = axisAt(r, top), sec = secOf(r), a = sec.a / 2 / 1000 / MODEL_SCALE;
    if (sec.round ? Math.hypot(x - cx, z - cz) <= a : Math.abs(x - cx) <= a && Math.abs(z - cz) <= a) { if (spans) spans.push([r.y0 ?? -Infinity, top]); else h = Math.max(h, top); }
  }
  return h;
}
// the cast concrete over (x, z) things are laid on: a ring beam / a slab, a column's top (maxBase: not what is cast over that height)
export function castTopAt(app, x, z, maxBase = Infinity) { return Math.max(beltTopAt(app, x, z, maxBase), colTopAt(app, x, z, maxBase)); }
// all the cast concrete over (x, z) as [bottom, top] spans — what a unit must not cut into, under it or over it
export function castSpansAt(app, x, z) { const out = []; beltTopAt(app, x, z, Infinity, out); colTopAt(app, x, z, Infinity, out); return out; }
// the surface free masonry goes on: the ground / a slab, a ring beam's concrete on the walls, the
// top of a cast column / pile
// (refY: the level being worked at — concrete cast higher (a slab, a roof over it) is not its surface, only something not to cut into)
function surface(app, refY = Infinity) {
  const t = app.terrain;
  if (!app.objects.all('belt').some((b) => b.fill > 0) && !app.objects.all('column').some(castDone)) return t;
  const mb = refY + 60 * S;
  return {
    inside: (x, z) => t.inside(x, z) || castTopAt(app, x, z, mb) > -Infinity, index: (x, z) => t.index(x, z), conc: t.conc, cell: t.cell,
    heightAt: (x, z) => Math.max(t.heightAt(x, z), castTopAt(app, x, z, mb)),
    spans: (x, z) => castSpansAt(app, x, z),
  };
}
// a place cuts into a ring beam's concrete (its bottom under the top of the concrete there)
// (any cast concrete over its footprint between its bottom and its top: a ring beam it would cut into — or a slab over it, its top under the
// slab's underside: under a roof, laid up to it, not into it)
// the gap left over masonry under a slab (packed with mortar: 20 mm — 10 a hair on the screen, no trowel gets in: the realist)
const GAP = 20 * S;
function inBelt(t, c) {
  if (!t.spans) return false;
  for (const a of [-0.9, 0, 0.9]) for (const b of [-0.9, 0, 0.9]) {
    for (const [lo, hi] of t.spans(c.x + c.ux * c.hl * a - c.uz * c.hw * b, c.z + c.uz * c.hl * a + c.ux * c.hw * b)) if (lo < c.top + (lo > c.bot ? GAP : 0) - 1e-5 && hi > c.bot + 1e-5) return true;   // (under a slab: 20 mm off its underside at least — packed with mortar, not butted: the realist)
  }
  return false;
}

// opts.ground = false: only places by / on masonry (none on the bare ground)
export function placeUnit(app, kind, p, screen, finger, turn, opts = {}) {
  const t = surface(app, p?.y ?? Infinity), D = dims(kind, opts.half), { L, H, W, J, B, B0 } = D;
  const cand = (x, z, yaw, bot, bed, how) => ({ x, z, yaw, ux: Math.cos(yaw), uz: -Math.sin(yaw), hl: L / 2, hw: W / 2, bot, top: bot + H, bed, how });
  const boxes = unitBoxes(app), around = (c, r = 0) => boxesNear(app, c.x, c.z, Math.max(c.hl, c.hw) * 1.42 + r);
  // under a slab: a top that would come within 20 mm of its underside cut down to it (a block sawn to height — the gap packed with mortar)
  const trimTop = (c) => {
    if (!t.spans) return;
    let lim = c.top;
    if (D.grp === 'brick') return;   // (a brick is not cut in height: up to 40 mm under a slab — mortar)
    const hMin = (D.grp === 'cinder' ? 90 : 50) * S;   // (an aerated block sawn to any strip ≥ 50 mm, a cinder block ≥ 90: the realist)
    for (const a of [-0.9, 0, 0.9]) for (const b of [-0.9, 0, 0.9]) for (const [lo] of t.spans(c.x + c.ux * c.hl * a - c.uz * c.hw * b, c.z + c.uz * c.hl * a + c.ux * c.hw * b)) if (lo > c.bot + hMin + GAP && lo < c.top + GAP) lim = Math.min(lim, lo - GAP);
    if (lim < c.top - 1e-6) { c.top = lim; c.trim = true; }
  };
  let cands = [];
  // (with a finger: a place far from it on the screen is not even considered — the magnet moves a
  // place at most about half a unit, so 170 px round the finger keeps all that could win)
  const _v = new THREE.Vector3(), far = (c) => { if (!finger) return false; const sp = screen(_v.set(c.x, c.bot, c.z)); c._d = Math.hypot(sp.x - finger.x, sp.y - finger.y); return !sp.front || c._d > 170; };
  const push = (c) => { if (!far(c)) cands.push(c); };
  // near the finger: on the screen (the finger is often over the ground behind a unit),
  // else in the plot
  const near = (b, px) => {
    if (!finger) return Math.hypot(b.x - p.x, b.z - p.z) < 0.07 + b.hl;
    const sp = screen(new THREE.Vector3(b.x, b.top, b.z));
    return sp.front && Math.hypot(sp.x - finger.x, sp.y - finger.y) < px;
  };
  // beside one of its kind: continue the course, the next leaf, a corner
  for (const n of boxes) {
    if ((n.kind !== D.grp && !(n.kind === 'lintel' && D.grp === 'block')) || !near(n, 240)) continue;
    const nx = -n.uz, nz = n.ux, bed = bedOf(n.u, D);   // the same course: the same bed under it
    for (const sg of [-1, 1]) {
      const a = n.hl + J + L / 2;
      { const cc = cand(n.x + n.ux * a * sg, n.z + n.uz * a * sg, n.yaw, n.bot, bed, 'beside'); cc.across = false; push(cc); }
      const b = n.hw + J + W / 2;
      { const cc = cand(n.x + nx * b * sg, n.z + nz * b * sg, n.yaw, n.bot, bed, 'beside'); cc.leaf = true; push(cc); }
      for (const sd of [-1, 1]) {
        const c = n.hl + J + W / 2, f = L / 2 - n.hw;
        const cc = cand(n.x + n.ux * c * sg + nx * f * sd, n.z + n.uz * c * sg + nz * f * sd, n.yaw + Math.PI / 2, n.bot, bed, 'beside'); cc.across = true; push(cc);
      }
    }
  }
  // a gap in the course a whole unit does not go into (the owner, 2026-12-12: «в нижний ряд ровно заходит половинка, а в верхнем целый не
  // влезет — должна вставать половинка, а по краям равномерно заполняться раствором»): from the end of a unit of the course along its line
  // to what stops it — a unit, another wall, a slab's edge or its underside (the course a little higher than under a slab: the top cut down,
  // `trimTop`) — a unit cut to it, the usual joint at its two ends (`jt`)
  if (!opts.half) for (const n of boxes) {
    if (n.kind !== D.grp || !near(n, 240)) continue;
    const bed = bedOf(n.u, D), Jg = Math.max(J, 2 * S);
    for (const sg of [-1, 1]) {
      const at = (s0, s1) => { const m = n.hl + (s0 + s1) / 2; const cc = cand(n.x + n.ux * m * sg, n.z + n.uz * m * sg, n.yaw, n.bot, bed, 'fit'); cc.hl = (s1 - s0) / 2; trimTop(cc); return cc; };
      const clear = (cc) => cc.top - cc.bot >= Math.min(H, (D.grp === 'cinder' ? 90 : 50) * S) - 1e-6 && !boxesNear(app, cc.x, cc.z, Math.max(cc.hl, cc.hw) * 1.42).some((o) => o !== n && cc.bot < o.top - 1e-5 && cc.top > o.bot + 1e-5 && overlap2(cc, o, 0.2 * S)) && !inBelt(t, cc);
      const st = 5 * S, maxG = L + 2 * J + st;
      if (!clear(at(0.3 * S, st))) continue;
      let G = st;
      while (G < maxG && clear(at(G, G + st))) G += st;
      if (G >= maxG) continue;   // (a whole one goes: «beside»)
      let lo = G, hi = G + st;
      for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (clear(at(m - 0.5 * S, m))) lo = m; else hi = m; }
      G = lo - 0.3 * S;
      const minL = (kind === 'cinder' ? KINDS.cinder.min : KINDS[blockish(kind) ? 'block' : 'brick'].min || 60) * S;
      // (always cut to the gap — two usual joints, glue 3 mm / mortar 10: the owner, 2026-12-12 «давай резать, всегда в подобных ситуациях»;
      // a half with wide mortar read as a patch — the realist)
      const Lc = G - 2 * Jg;
      if (Lc < minL) continue;
      const jt = (G - Lc) / 2, cc = at(jt, jt + Lc);
      if (!clear(cc)) continue;
      cc.fit = { L: Lc, jt }; cc.across = false; push(cc);
    }
  }
  // on the top of a unit: along it at quarter steps, flush with a face or in the middle,
  // or turned across it
  for (const b of boxes) {
    if (!(inside(b, p.x, p.z, 0.006) || near(b, 170))) continue;
    const bx = -b.uz, bz = b.ux, q = (D.Lf + J) / 4, n = Math.floor((b.hl + L / 2) / q), onFace = inside(b, p.x, p.z, 0.002) && Math.abs(p.y - b.top) < 0.002;   // the finger on its top face
    for (let k = -n; k <= n; k++) for (const [yaw, half] of [[b.yaw, W / 2], [b.yaw + Math.PI / 2, L / 2]]) {
      const offs = new Set([0, +(b.hw - half).toFixed(7), -(b.hw - half).toFixed(7)]);
      for (const o of offs) { const c = cand(b.x + b.ux * k * q + bx * o, b.z + b.uz * k * q + bz * o, yaw, b.top + B, B, 'top'); c.across = yaw !== b.yaw; c.onFace = onFace; push(c); }
    }
  }
  // (the nearest 120 to the finger: the rest could not win — the score is the distance on the screen
  // give or take 60 px)
  if (finger && cands.length > 120) cands = cands.sort((a, b) => a._d - b._d).slice(0, 120);
  // on the ground / a slab (the first bed is thicker under a block: mortar, not glue)
  if (opts.ground !== false && t.inside(p.x, p.z)) {
    const e = edgeNear(t, p);
    let yaw = opts.yaw ?? (e ? Math.atan2(-e.uz, e.ux) : 0);
    if (turn) yaw += Math.PI / 2;
    let x = p.x, z = p.z;
    if (e && !turn && e.d < W / 2 + 0.03) { x += e.nx * (e.d - W / 2); z += e.nz * (e.d - W / 2); }   // flush with the edge
    const c = cand(x, z, yaw, 0, B0, 'ground');
    let g = -Infinity;
    for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const px = x + c.ux * c.hl * a * 0.95 - c.uz * c.hw * b * 0.95, pz = z + c.uz * c.hl * a * 0.95 + c.ux * c.hw * b * 0.95;
      if (t.inside(px, pz)) g = Math.max(g, t.heightAt(px, pz));
    }
    c.bot = g + B0; c.top = c.bot + H;
    cands.push(c);
  }
  // the first course on the ground / a slab is laid to one level (a level line, as on
  // site), not following every bump of the slab: a place by the ground takes the level of
  // the course already there nearby, and its bed is whatever is between it and the slab
  // (0,4 … 2,5 × the usual bed). The first unit sets the level: the highest point of the
  // slab under it + the usual bed.
  // (the units of the first course: found once for each state of the plot and the ground)
  const gk = D.grp + '|' + (app.terrain.version || 0);
  if (!_bx.gc || _bx.gc.k !== gk) _bx.gc = { k: gk, list: boxes.filter((b) => b.kind === D.grp && b.u.free && (() => { const g = groundUnder(t, b.x, b.z, b); return g > -Infinity && b.bot - g >= -CHIP - 1e-6 && b.bot - g < Math.max(B0 * 2.6, BEDMAX + 1e-6) && !around(b).some((o) => o !== b && o.top <= b.bot + 1e-5 && o.top > g + 1e-4 && overlap2(o, b)); })()) };
  const groundCourse = _bx.gc.list;
  // the course keeps its level over the slab's rises too (the owner, 2026-12-23: «почему блоки встают не вровень» — where the slab came up to
  // the course the next block was set on its own spot, a step of 25–36 mm): the bed thins to nothing, a knob up to CHIP is knocked off
  const fits = (b) => b >= -CHIP && b <= Math.max(B0 * 2.5, BEDMAX), bedAt = (b) => Math.max(b, 2 * S);
  for (const c of cands) {
    if (c.how === 'top' || c.how === 'fit' || c.gone) continue;
    const g = groundUnder(t, c.x, c.z, c);
    if (g === -Infinity || around(c).some((o) => o.top <= c.bot + 1e-5 && o.top > g + 1e-4 && overlap2(o, c))) continue;   // (not on the ground)
    if (c.how === 'ground' && !c.snap) {
      let lv = null, dl = 0.2;
      for (const b of groundCourse) { const d = Math.hypot(b.x - c.x, b.z - c.z); if (d < dl && fits(b.bot - g)) { dl = d; lv = b.bot; } }
      // (none near: the course begun anywhere on this slab — one level all round the house, however far the next wall starts)
      if (lv == null) { const on = slabOf(app, c.x, c.z); if (on) { dl = Infinity; for (const b of groundCourse) { const d = Math.hypot(b.x - c.x, b.z - c.z); if (d < dl && fits(b.bot - g) && on[t.index(b.x, b.z)]) { dl = d; lv = b.bot; } } } }
      // (the first unit on a slab: its level from the slab's highest point)
      if (lv == null) { const top = slabTop(app, c.x, c.z); if (top != null && top + B0 - g <= BEDMAX) lv = Math.max(g + B0 * 0.4, top + B0); }
      if (lv != null && fits(lv - g)) { c.bot = lv; c.top = lv + H; }
    }
    if (fits(c.bot - g)) c.bed = bedAt(c.bot - g);
  }
  // score: on the screen (the top centre of it), else in the plot
  // a magnet: a place on the top or on the ground near a unit of the same course is set
  // exactly against it — in line with it and one joint away (parallel), or into the
  // corner at its end, flush with one of its faces (turned) — the course stays true
  const snapped = [];
  for (const c of cands) {
    if (c.how === 'beside' || c.how === 'fit') continue;
    let best = null;
    for (const n of around(c, L)) {
      // (auto-alignment: a neighbour a little higher or lower — an uneven slab, a course
      // laid a little off — still sets the line; within a third of a course)
      if ((n.kind !== D.grp && n.kind !== 'lintel') || Math.abs(n.bot - c.bot) > Math.max(0.35 * H, c.how === 'ground' ? BEDMAX : 0)) continue;
      const dx = c.x - n.x, dz = c.z - n.z, along = dx * n.ux + dz * n.uz, side = -dx * n.uz + dz * n.ux;
      const par = Math.abs(Math.sin(c.yaw - n.yaw)) < 0.05, perp = Math.abs(Math.cos(c.yaw - n.yaw)) < 0.05;
      const spots = [];
      if (par) {
        if (Math.abs(side) > n.hw + c.hw) continue;
        spots.push([Math.sign(along || 1) * (n.hl + J + c.hl), 0, 'line']);
      } else if (perp) {
        // turned: across the end of n, flush with one of its faces …
        spots.push([Math.sign(along || 1) * (n.hl + J + c.hw), Math.sign(side || 1) * (c.hl - n.hw), 'flush']);
        // … or its end butting into the long face of n, flush with n's end (n runs past the corner)
        for (const e of [-1, 1]) spots.push([e * (n.hl - c.hw), Math.sign(side || 1) * (n.hw + J + c.hl), 'flush']);
        // … or just butting into it where it is (over what is under it) — only when flush won't do
        if (Math.abs(along) <= n.hl + c.hw) spots.push([along, Math.sign(side || 1) * (n.hw + J + c.hl), 'free']);
      } else continue;
      for (const [ta, ts, kind] of spots) {
        const d = Math.hypot(along - ta, side - ts);
        // (in that unit's course: its height and its bed)
        if (d < L * 0.45) {
          const x = n.x + n.ux * ta - n.uz * ts, z = n.z + n.uz * ta + n.ux * ts;
          // its height: that unit's course; on the ground the bed takes up the unevenness
          // (thicker or thinner, within reason); on a top it stays on what is under it
          let bot = n.bot, bed = c.how === 'ground' ? bedOf(n.u, D) : c.bed;
          if (Math.abs(n.bot - c.bot) > 0.0006) {
            if (c.how === 'ground') {
              const g = groundUnder(t, x, z, c);
              if (fits(n.bot - g)) bed = bedAt(n.bot - g);   // (a low spot: a thicker bed)
              else { bot = g + B0; bed = B0; }
            } else { bot = c.bot; bed = c.bed; }
          }
          snapped.push({ ...c, x, z, bot, top: bot + H, bed, snap: kind === 'flush' ? 2 : 1 }); c.gone = true;   // (the loose place goes: only the true one stays)
        }
      }
    }
    void best;
  }
  // against a wall of another kind (bricks to a block wall, a block to a brick one — a facing leaf, a lining inside, a pier at a wall): a place
  // on the ground or a top that runs into it is set square to it and out of it, one joint off its face (the owner, 2026-12-12: «вплотную к
  // стене и снаружи и внутри со всех сторон»); twice — a corner of two walls
  for (const c of cands) {
    if (c.how === 'beside' || c.how === 'fit' || c.snap || c.gone) continue;
    let m = c, moved = false;
    for (let it = 0; it < 2; it++) {
      const n = around(m, L).find((o) => o.kind !== D.grp && o.kind !== 'lintel' && o.u.free && m.bot < o.top - 1e-5 && m.top > o.bot + 1e-5 && overlap2(m, o));
      if (!n) break;
      const dx = m.x - n.x, dz = m.z - n.z, side = -dx * n.uz + dz * n.ux, along = dx * n.ux + dz * n.uz;
      const par = Math.abs(Math.sin(m.yaw - n.yaw)) < 0.35, yaw = par ? n.yaw : n.yaw + Math.PI / 2, ux = Math.cos(yaw), uz = -Math.sin(yaw);
      const half = par ? m.hw : m.hl, out = Math.abs(side) / n.hw >= Math.abs(along) / n.hl;   // (out of its long face, or past its end)
      let x, z;
      const Jw = Math.max(J, dims(n.kind).J || 0, 10 * S);   // (a mortar joint between two kinds: the bigger, ≥ 10 mm — the realist)
      if (out) { const ts = Math.sign(side || 1) * (n.hw + Jw + half); x = n.x + n.ux * along - n.uz * ts; z = n.z + n.uz * along + n.ux * ts; }
      else { const ta = Math.sign(along || 1) * (n.hl + Jw + (par ? m.hl : m.hw)); x = n.x + n.ux * ta - n.uz * side; z = n.z + n.uz * ta + n.ux * side; }
      m = { ...m, x, z, yaw, ux, uz }; moved = true;
    }
    if (moved && Math.hypot(m.x - c.x, m.z - c.z) < L * 0.8) { snapped.push({ ...m, snap: 1, walled: true }); c.gone = true; }
  }
  cands = cands.filter((c) => !c.gone);
  cands.push(...snapped);
  // no turning by itself: every place has the direction of the work (the last unit laid,
  // or what it goes on / by), «Повернуть» turns it by 90°
  if (opts.yaw != null) {
    const want = opts.yaw + (turn ? Math.PI / 2 : 0);
    cands = cands.filter((c) => Math.abs(Math.sin(c.yaw - want)) <= 0.05);
  } else if (turn) {
    cands = cands.filter((c) => c.how === 'ground' || c.across);
  } else cands = cands.filter((c) => !c.across);
  const bias = { beside: 0, fit: 0, top: finger ? 22 : 20, ground: finger ? 45 : 60 };
  let best = null, bd = Infinity, bestBad = null, bb = Infinity;
  // places by / on the masonry first: when one of them fits, the bare ground (often the
  // ground far behind a wall, under a finger held over it) is a worse guess
  cands.sort((a, b) => (a.how === 'ground') - (b.how === 'ground'));
  for (const c of cands) {
    if (c.how === 'ground' && best) c.late = true;
    const top = new THREE.Vector3(c.x, c.bot, c.z);   // the middle of its bed: the finger is on the surface it goes on
    let d;
    if (finger) { const sp = screen(top); if (!sp.front) continue; d = Math.hypot(sp.x - finger.x, sp.y - finger.y); if (d > 110) continue; }
    else { d = top.distanceTo(p) * 4000; }
    d += c.how === 'top' && c.onFace ? 0 : bias[c.how];
    if (c.late) d += finger ? 50 : 100;
    if (c.leaf && !inside(c, p.x, p.z)) d += finger ? 25 : 60;   // the next leaf: only where the finger really is
    if (c.snap) d -= c.snap === 2 ? (finger ? 45 : 60) : (finger ? 6 : 10);   // set true against a neighbour (into a corner flush wins)
    trimTop(c);   // (under a slab: the top cut down to it)
    const nb = around(c), ok = !nb.some((b) => c.bot < b.top - 1e-5 && c.top > b.bot + 1e-5 && overlap2(c, b)) && !inBelt(t, c) && supported(t, nb, c, c.snap === 2);
    if (ok && d < bd) { bd = d; best = c; }
    if (!ok && d < bb) { bb = d; bestBad = c; }
  }
  const c = best || bestBad;
  if (!c) return null;
  if (best && !c.snap && !c.fit) alignToBelow(t, around(c, 0.1), c, D);
  const q = new THREE.Quaternion().setFromAxisAngle(_Y, c.yaw);
  const Hc = c.top - c.bot;
  return { ok: !!best, how: c.how, kind: D.kind, half: !!opts.half || !!c.fit || c.trim, ...(c.fit ? { jt: +(c.fit.jt / S).toFixed(1), lenMm: Math.round(c.fit.L / S) } : {}), bedMm: Math.round((c.bed ?? B) / S), p: new THREE.Vector3(c.x, c.bot + Hc / 2, c.z), q, s: new THREE.Vector3(c.hl * 2, Hc, W), bedY: c.bot - (c.bed ?? B) / 2, bedT: c.bed ?? B };
}

// Auto-alignment: a place on the masonry is set true to the course under it — square
// to it (the angle rounded to it), a face flush with the nearest face under it when they
// are within 60 mm, an end flush with an end under it within 30 mm (a corner) — so the
// courses stay plumb even where the finger (or the unit below) was a little off. Not
// when it leaves it hanging or runs into something.
function alignToBelow(t, boxes, c, D) {
  const bed = c.bot - (c.bed ?? 0);
  const under = boxes.filter((b) => Math.abs(b.top - bed) < 0.0015 && overlap2(c, b));
  if (!under.length) return;
  const was = { x: c.x, z: c.z, yaw: c.yaw, ux: c.ux, uz: c.uz };
  // square to the biggest one under it
  const b0 = under.reduce((a, b) => (b.hl * b.hw > a.hl * a.hw ? b : a));
  const k = Math.round((c.yaw - b0.yaw) / (Math.PI / 2));
  if (Math.abs(c.yaw - b0.yaw - k * Math.PI / 2) < 0.1) { c.yaw = b0.yaw + k * Math.PI / 2; c.ux = Math.cos(c.yaw); c.uz = -Math.sin(c.yaw); }
  // the faces: along c's two axes, the nearest parallel face under it
  for (const [ax, az, half, tol] of [[-c.uz, c.ux, c.hw, 60 * S], [c.ux, c.uz, c.hl, 30 * S]]) {
    let best = null;
    for (const b of under) for (const [bx, bz, bh] of [[-b.uz, b.ux, b.hw], [b.ux, b.uz, b.hl]]) {
      if (Math.abs(ax * bx + az * bz) < 0.995) continue;
      const sb = (b.x * ax + b.z * az), sc = (c.x * ax + c.z * az);
      for (const fb of [sb - bh, sb + bh]) for (const fc of [sc - half, sc + half]) {
        const d = fb - fc;
        if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best))) best = d;
      }
    }
    if (best) { c.x += ax * best; c.z += az * best; }
  }
  const clash = boxes.some((b) => c.bot < b.top - 1e-5 && c.top > b.bot + 1e-5 && overlap2(c, b));
  if (clash || inBelt(t, c) || !supported(t, boxes, c)) Object.assign(c, was);
}

// the highest ground under a place (its middle and near its corners)
// the highest point of the slab / the foundation (the cast concrete joined to the point):
// the first course is set to it, as on site — the level line from the top of the highest
// bump; everywhere lower the bed of mortar is thicker (null: not on concrete)
// (not the concrete spilt beside it: over the slab's top it made the level unreachable, and every unit was set on its own spot; a narrow
// knob — less than 1 % of the slab — is partly knocked off, one too high for any bed does not set the level)
const _slab = { v: -1, seen: null, max: 0 };
function slabOf(app, x, z) { return slabTop(app, x, z) == null ? null : _slab.seen; }
function slabTop(app, x, z) {
  const t = app.terrain;
  if (!t.inside(x, z)) return null;
  const i0 = t.index(x, z), is = (i) => t.conc[i] > 1e-6 && !t.cSpill?.[i];
  if (!is(i0)) return null;
  if (_slab.v === t.version && _slab.seen && _slab.seen[i0]) return _slab.max;
  const seen = (_slab.seen && _slab.seen.length === t.conc.length) ? _slab.seen.fill(0) : new Uint8Array(t.conc.length), n = t.nx, st = [i0], hs = [];
  seen[i0] = 1;
  while (st.length && hs.length < 600000) {
    const i = st.pop(); hs.push(t.hAt(i));
    const ix = i % n;
    for (const j of [ix > 0 ? i - 1 : -1, ix < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < seen.length && !seen[j] && is(j)) { seen[j] = 1; st.push(j); }
  }
  const h = Float64Array.from(hs).sort(), top = h[h.length - 1], most = h[Math.floor((h.length - 1) * 0.99)];
  Object.assign(_slab, { v: t.version, seen, max: top - most > BEDMAX ? most : Math.max(most, top - CHIP / 2) });
  return _slab.max;
}
// the thickest a bed of mortar under the first course may be
const BEDMAX = 0.12 / MODEL_SCALE;
// the highest knob of the slab knocked off under a unit of the first course
const CHIP = 0.03 / MODEL_SCALE;

function groundUnder(t, x, z, c) {
  let g = -Infinity;
  for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const px = x + c.ux * c.hl * a * 0.95 - c.uz * c.hw * b * 0.95, pz = z + c.uz * c.hl * a * 0.95 + c.ux * c.hw * b * 0.95;
    if (t.inside(px, pz)) g = Math.max(g, t.heightAt(px, pz));
  }
  return g;
}

// it stands: its centre over something (it does not tip over) and at least a third of it
// (3 of 9 points) on a top at its bed, or on the ground
function supported(t, boxes, c, lenient = false) {
  const bed = c.bot - (c.bed ?? 0);
  // on a top at its bed (a joint between two is bridged), or on the ground
  const on = (x, z) => boxes.some((u) => Math.abs(u.top - bed) < 0.0015 && inside(u, x, z, KINDS.brick.head * S)) || (t.inside(x, z) && t.heightAt(x, z) > bed - 0.004 && t.heightAt(x, z) < bed + CHIP + 2 * S);
  if (!lenient && !on(c.x, c.z)) return false;   // (set true into a corner: a third under it is enough)
  let n = 0;
  for (const a of [-0.8, 0, 0.8]) for (const b of [-0.8, 0, 0.8]) if (on(c.x + c.ux * c.hl * a - c.uz * c.hw * b, c.z + c.uz * c.hl * a + c.ux * c.hw * b)) n++;
  return n >= 3;
}

// the nearest edge of the surface under p (a slab edge, a step) along the axes, ≤ 0.6 m
function edgeNear(t, p) {
  const conc = (x, z) => t.conc[t.index(x, z)] > 1e-4, on = conc(p.x, p.z), h0 = t.heightAt(p.x, p.z);
  const same = (x, z) => t.inside(x, z) && (!on || conc(x, z)) && Math.abs(t.heightAt(x, z) - h0) < 0.006;
  const far = 0.6 / MODEL_SCALE, st = t.cell * 0.5;
  let best = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let d = 0;
    while (d < far && same(p.x + dx * (d + st), p.z + dz * (d + st))) d += st;
    if (d >= far) continue;
    // the edge is between d and d + st: found to a fraction of a millimetre (the first
    // course is set flush with it)
    let lo = d, hi = d + st;
    for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (same(p.x + dx * m, p.z + dz * m)) lo = m; else hi = m; }
    if (!best || lo < best.d) best = { d: (lo + hi) / 2, nx: dx, nz: dz, ux: -dz, uz: dx };
  }
  return best;
}

// the mortar of free masonry, drawn: the bed under each unit (a little inside its faces)
// and a head joint only where a neighbour of the course is there — nothing at free ends
// (spansAt: the cast concrete over (x, z) as [bottom, top] — the gap up to a slab's underside, ≤ 40 mm, packed with mortar)
export function mortarOf(units, spansAt = null) {
  const out = [], list = units.filter((u) => u.free && u.p && u.s && u.q && u.kind !== 'prop').map(boxOf);
  // (a cell longer than a block: the neighbours are in the 3 × 3 round it — and by the height too,
  // a course of its own: the courses over and under were most of the pairs looked at, each block of a
  // tall wall tried against hundreds)
  const cell = 0.07, cy = 0.03, grid = new Map(), gk = (gx, gy, gz) => ((gx + 4096) * 8192 + (gz + 4096)) * 512 + (gy + 256);
  // (a long one — a lintel — in every cell along it: the units at its ends find it)
  list.forEach((b, i) => {
    const R = Math.max(b.hl, b.hw);
    for (let gx = Math.floor((b.x - R) / cell); gx <= Math.floor((b.x + R) / cell); gx++) for (let gz = Math.floor((b.z - R) / cell); gz <= Math.floor((b.z + R) / cell); gz++) for (let gy = Math.floor(b.bot / cy); gy <= Math.floor(b.top / cy); gy++) { const k = gk(gx, gy, gz); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  });
  const done = new Set();
  // the half size of a box along a direction
  const half = (b, ax, az) => Math.abs(b.hl * (b.ux * ax + b.uz * az)) + Math.abs(b.hw * (-b.uz * ax + b.ux * az));
  for (const [i, b] of list.entries()) {
    const D = dims(b.kind), inset = 1 * S, bed = bedOf(b.u, D);   // (struck flush with the faces: the joint shows)
    // the bed — under a lintel only where it rests (on the jambs, not over the opening), down
    // to what is under each end (a jamb a few mm lower: a thicker bed)
    if (b.kind === 'lintel') {
      for (const o of list) {
        if (o === b || o.kind === 'lintel' || o.top > b.bot + 0.5 * S || o.top < b.bot - bed - 60 * S) continue;
        const so = (o.x - b.x) * b.ux + (o.z - b.z) * b.uz, co = -(o.x - b.x) * b.uz + (o.z - b.z) * b.ux;
        const s0 = Math.max(-b.hl, so - half(o, b.ux, b.uz)) + inset, s1 = Math.min(b.hl, so + half(o, b.ux, b.uz)) - inset;
        const c0 = Math.max(-b.hw, co - half(o, -b.uz, b.ux)) + inset, c1 = Math.min(b.hw, co + half(o, -b.uz, b.ux)) - inset;
        if (s1 - s0 < 20 * S || c1 - c0 < 20 * S) continue;
        const sm = (s0 + s1) / 2, cm = (c0 + c1) / 2, h = b.bot - o.top;
        out.push({ x: b.x + b.ux * sm - b.uz * cm, y: o.top + h / 2, z: b.z + b.uz * sm + b.ux * cm, yaw: b.yaw, l: s1 - s0, h: Math.max(h, 0.5 * S), w: c1 - c0 });
      }
    } else out.push({ x: b.x, y: b.bot - bed / 2, z: b.z, yaw: b.yaw, l: b.hl * 2 - 2 * inset, h: bed, w: b.hw * 2 - 2 * inset });
    // a unit fitted into a gap (`jt`): its two end joints, even, full of mortar — to a unit, another wall, a slab's edge alike
    if (b.u.jt && b.kind !== 'lintel') { const w = b.u.jt * S; for (const sg of [-1, 1]) out.push({ x: b.x + b.ux * (b.hl + w / 2) * sg, y: (b.bot - bed + b.top - 1 * S) / 2, z: b.z + b.uz * (b.hl + w / 2) * sg, yaw: b.yaw, l: w, h: b.top - 1 * S - b.bot + bed, w: b.hw * 2 - 2 * inset }); }
    // the gap over the top course under a slab (≥ 10 mm left when laid): packed with mortar where the slab is over it (the owner, 2026-12-12:
    // «зазоры между стеной и кладкой — если рядом, заполняй раствором»)
    if (spansAt && b.kind !== 'lintel') {
      let s0 = Infinity, s1 = -Infinity, y1 = Infinity;
      const N = Math.max(2, Math.ceil(b.hl * 2 / (60 * S))), st = b.hl * 2 / N;
      for (let k = 0; k < N; k++) {
        const sa = -b.hl + st * (k + 0.5); let lo = Infinity;
        for (const [l] of spansAt(b.x + b.ux * sa, b.z + b.uz * sa)) if (l >= b.top - 1 * S && l - b.top <= 40 * S) lo = Math.min(lo, l);
        if (lo < Infinity) { s0 = Math.min(s0, sa - st / 2); s1 = Math.max(s1, sa + st / 2); y1 = Math.min(y1, lo); }
      }
      s0 = Math.max(s0, -b.hl + inset); s1 = Math.min(s1, b.hl - inset);
      if (s1 - s0 > 20 * S && y1 - b.top > 0.5 * S) { const sm = (s0 + s1) / 2; out.push({ x: b.x + b.ux * sm, y: (b.top + y1) / 2, z: b.z + b.uz * sm, yaw: b.yaw, l: s1 - s0, h: y1 - b.top, w: b.hw * 2 - 12 * S }); }   // (struck 6 mm back from each face)
    }
    // the vertical joints to the neighbours of the course (each pair once): end to end, the
    // two leaves side by side, a header against a stretcher, a corner — wherever two faces
    // of the course face each other a joint apart, over the length they share
    const cx = Math.floor(b.x / cell), cz = Math.floor(b.z / cell), ym = Math.floor((b.bot + b.top) / 2 / cy);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) for (const j of grid.get(gk(gx, ym, gz)) || []) {
      if (j === i || done.has(i < j ? i * 100003 + j : j * 100003 + i)) continue;
      done.add(i < j ? i * 100003 + j : j * 100003 + i);
      const o = list[j];
      // (one course: side by side over most of their height — a lintel two bricks high beside
      // its course, a jamb a few mm off: the joint over the height they share)
      const y0 = Math.max(b.bot, o.bot), y1 = Math.min(b.top, o.top);
      if (y1 - y0 < 0.6 * Math.min(b.top - b.bot, o.top - o.bot)) continue;
      const c = Math.abs(Math.cos(o.yaw - b.yaw)), sn = Math.abs(Math.sin(o.yaw - b.yaw));
      if (!(c > 0.998 || sn > 0.998)) continue;   // (square to each other only)
      // (a facing leaf to the wall behind it — brick to block: the collar joint filled up to 30 mm (the owner, 2026-12-12: three bricks against
      // the wall had it, the closer at the row's end, 22 mm off a wall 0,5° out of line, had none))
      const Jmax0 = b.kind === 'lintel' || o.kind === 'lintel' ? 60 * S : Math.max(dims(b.kind).J, dims(o.kind).J) * 1.8 + 1.5 * S;   // (at the end of a lintel: filled up to 60 mm)
      for (const [nx, nz, mx, mz, yaw] of [[b.ux, b.uz, -b.uz, b.ux, b.yaw + Math.PI / 2], [-b.uz, b.ux, b.ux, b.uz, b.yaw]]) {
        // (the collar joint only — across the brick, its long face to the wall: up to 30 mm; a head joint to the other kind as ever (≤ 15): the realist)
        // (a unit fitted into a gap draws its own end joints)
        if ((b.u.jt && Math.abs(nx * b.ux + nz * b.uz) > 0.9) || (o.u.jt && Math.abs(nx * o.ux + nz * o.uz) > 0.9)) continue;
        // (any two kinds — a facing leaf to the wall behind it, a block lining to a cinder wall: the joint along a long face filled up to 30 mm)
        const collar = b.kind !== o.kind && b.kind !== 'lintel' && o.kind !== 'lintel' && (Math.abs(nx * b.ux + nz * b.uz) < 0.1 || Math.abs(nx * o.ux + nz * o.uz) < 0.1);   // (the brick's long face to the wall — its face or a corner block's end in that plane)
        const Jmax = collar ? 30 * S : Jmax0;
        const pb = b.x * nx + b.z * nz, po = o.x * nx + o.z * nz, rb = half(b, nx, nz), ro = half(o, nx, nz);
        const gap = Math.abs(po - pb) - rb - ro;
        if (gap < -0.3 * S || gap > Jmax) continue;
        // the length they share along the face
        const qb = b.x * mx + b.z * mz, qo = o.x * mx + o.z * mz, sb = half(b, mx, mz), so = half(o, mx, mz);
        const m0 = Math.max(qb - sb, qo - so) + inset, m1 = Math.min(qb + sb, qo + so) - inset;
        if (m1 - m0 < 20 * S) continue;
        const g = Math.max(gap, 0.5 * S), n0 = pb + Math.sign(po - pb) * (rb + g / 2), mm = (m0 + m1) / 2;
        // (a box: l along its yaw = the length shared, w across = the joint)
        const yb = Math.max(b.bot - bed, o.bot - bedOf(o.u, dims(o.kind))), yt = y1 - 1 * S;
        const J = (l0, l1, y0, y1) => { const c = (l0 + l1) / 2; out.push({ x: nx * n0 + mx * c, y: (y0 + y1) / 2, z: nz * n0 + mz * c, yaw: Math.atan2(-mz, mx), l: l1 - l0, h: y1 - y0, w: g }); };
        // (two U-blocks end to end: the glue only on the U — the base and the two side walls; the
        // channel stays open for the cage and the concrete)
        if (b.u.kind === 'ublock' && o.u.kind === 'ublock' && Math.abs(nx * b.ux + nz * b.uz) > 0.9) {
          const W = m1 - m0, yBase = Math.min(b.bot, o.bot) + 0.24 * (b.top - b.bot);
          J(m0, m1, yb, yBase); J(m0, m0 + 0.25 * W, yBase, yt); J(m1 - 0.25 * W, m1, yBase, yt);
        } else J(m0, m1, yb, yt);   // (down through the bed: no hole under it)
        break;
      }
    }
  }
  return out;
}

// the tops of the free masonry, for laying a block wall on it: the highest top over (x, z)
// (the joints bridged), or -Infinity
export function freeTops(app) { return app.objects.all('unit').filter((u) => u.free && u.p && u.s && u.q).map(boxOf); }
export function topAt(boxes, x, z) {
  let h = -Infinity;
  for (const b of boxes) if (b.top > h && inside(b, x, z, KINDS.brick.head * S * 0.75)) h = b.top;
  return h;
}
