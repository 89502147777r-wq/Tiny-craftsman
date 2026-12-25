import { faceRegion } from './coatRegion.js';
import { skinOf } from './capping.js';
import { StairView } from './stair.js';
import * as THREE from 'three';
import { boxOf } from '../tools/freeBrick.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { levels, worked, uLinks, UN } from '../tools/uPour.js';
import { plan, boardsOf, toWorld, toFrame, snapS, roundAt, BELT } from '../tools/belt.js';
import { SlabFormView, floorUnder } from './slabForm.js';
import { ColumnView } from './columns.js';
import { withBitumen } from './bitumen.js';
import { aacGlue, homeOf, aacLook, aacTint, glueOf, NO_GLUE } from './aacLook.js';
import { PALLETS } from '../core/budget.js';
import { buildWindow, buildCorner } from './windows.js';
import { buildRail } from './railing.js';
import { castDone, colTop, secOf, axisAt } from './columns.js';
import { SLAB, deckOf } from '../tools/slab.js';
import { buildLift, liftStops, ride, rideTime, rideEase } from './lift.js';
import { buildDoor, isDoor } from './doors.js';
import { kitsLoaded } from './openingKits.js';
import { buildRoof, roofBelts } from './roof.js';
import { facadeFaces, buildFacade, recOf, CELL } from './facade.js';
import { buildPitched, flatWindow, wingShape, GROUND } from './pitched.js';
import { outerBox, inBowl, wallTopY } from './pool.js';
import { buildBlind, streamMesh, setStream, blindTopAt, BLIND_TEX, BLIND_GROUND, BLIND, planOf as blindPlan, cellList, concLevels, gravTop } from './blind.js';
import { makeBoardMaterial } from './formwork.js';
import { variant } from './assets.js';
import { MODEL_SCALE, CONCRETE } from '../config.js';
import { makeCastConcreteMaterial, mortarPhoto } from './terrainMaterial.js';
import { mortarOf, castSpansAt } from '../tools/freeBrick.js';

// Masonry walls, laid the way they are on site.
// Records (objects store):
//   wall { a:[x,z], b:[x,z], kind, base, height, on, v } – the axis of a wall (model units),
//          base = the top of what it stands on, height = planned (real mm); on = the
//          wall it stands on (a tier: a brick plinth, the blockwork on it, …), same axis;
//          v = 2: whole units at corners / butt joints, the cut piece in the middle
//   bed  { wall, row, s0, s1 }                       – a strip of mortar / glue spread on
//          a course, s along the axis from a (real mm)
//   unit { wall, row, i, s0, s1, off, p, q, s, kind } – a block / brick as it was laid
// Sizes in real millimetres, converted with MODEL_SCALE.
// the facing bricks (the owner's choice 2026-11-14 of the CC0 brick walls — ambientCG and Poly Haven, CREDITS.md; single bricks cut
// out of them by their joints: scratchpad tex/atlas.py): their colours, each a band of the brick atlas (assets/textures/brick_atlas:
// band 0 — the filler brick's scan). The colours of before (red, handmade, grey) read as the nearest ones — not in the menu
export const FACING = {
  darkred: { name: 'Тёмно-красный', layer: 1 }, burgundy: { name: 'Бордовый', layer: 2 }, brown: { name: 'Коричневый', layer: 3 },
  yellow: { name: 'Жёлтый', layer: 4 }, white: { name: 'Белый', layer: 5 }, anthracite: { name: 'Графит', layer: 6 },
  olive: { name: 'Серо-оливковый', layer: 7 }, flash: { name: 'Флэш красный', layer: 8 }, flashlight: { name: 'Флэш светлый', layer: 9 },
  red: { name: 'Флэш красный', layer: 8, old: true }, handmade: { name: 'Флэш красный', layer: 8, old: true }, grey: { name: 'Серо-оливковый', layer: 7, old: true },
};
const BRICK_LAYERS = 10;
export const KINDS = {
  block: { name: 'Газоблок', L: 600, H: 250, T: 300, bed0: 20, bed: 3, head: 3, min: 100, lintelRows: 1 },     // aerated concrete on glue (first course on mortar)
  cinder: { name: 'Шлакоблок', L: 390, H: 188, T: 190, W: 190, bed0: 12, bed: 10, head: 10, min: 90, lintelRows: 1 },   // hollow cinder block on mortar (free masonry only)
  // brick walls by thickness in half-bricks (nb): ½ = 120, 1 = 250, 1½ = 380, 2 = 510, 2½ = 640 mm,
  // chain bond (stretcher and header courses alternate)
  brick: brickKind('Кирпич ½', 1),
  brick2: brickKind('Кирпич 1', 2),
  brick3: brickKind('Кирпич 1½', 3),
  brick4: brickKind('Кирпич 2', 4),
  brick5: brickKind('Кирпич 2½', 5),
};
function brickKind(name, nb) { return { name, nb, L: 250, H: 65, T: nb * 120 + (nb - 1) * 10, W: 120, bed0: 12, bed: 12, head: 10, min: 55, lintelRows: 2 }; }
// what a course of a brick wall is made of, from one face to the other: S – a stretcher
// leaf (120 across), H – a header leaf (250 across). Stretcher courses start with a
// stretcher face, header courses with headers: the leaves overlap the joints below.
export function brickLeaves(nb, r) {
  const seq = [];
  let rem = nb;
  if (nb === 1 || r % 2 === 0) { seq.push('S'); rem--; }
  while (rem >= 2) { seq.push('H'); rem -= 2; }
  if (rem) seq.push('S');
  return seq;
}
// the level of a tier (0 = on the foundation)
export function level(w, walls) {
  let n = 0, c = w;
  while (c?.on && n < 8) { c = walls.find((o) => o.id === c.on); n++; }
  return n;
}
// the top of a wall (model y): what the next tier stands on
export function topY(w) { const k = KINDS[w.kind]; return rowY(w, rows(w) - 1) + k.H * S; }
// openings (real mm above the bottom of the wall) and the lintel over them
export const OPENINGS = {
  window: { name: 'Окно', y0: 900, y1: 2100, minW: 500 },
  door: { name: 'Дверь', y0: 0, y1: 2100, minW: 700 },
};
const BEAR = 250;   // a lintel rests 250 mm on the masonry each side
const S = 1 / 1000 / MODEL_SCALE;   // real mm → model m
const MM = (v) => v * S;
// the faces of a formwork in the order a carpenter puts them up: each next the nearest to where the last one ended — round the
// ring, not here and there (the owner: the hammer beat the air, the boards went up on the far side; the film's camera jumped after it)
function inOrder(faces) {
  // (each face turned to start where the last one ended: [s0,t0,s1,t1,ns,nt] with s0,t0 the near end)
  const left = faces.slice(), out = [];
  let cur = left.shift(); out.push(cur);
  while (left.length) { const ex = cur[2], ez = cur[3]; let bi = 0, bd = Infinity, flip = false;
    for (let i = 0; i < left.length; i++) { const f = left[i], d0 = Math.hypot(f[0] - ex, f[1] - ez), d1 = Math.hypot(f[2] - ex, f[3] - ez); if (d0 < bd) { bd = d0; bi = i; flip = false; } if (d1 < bd) { bd = d1; bi = i; flip = true; } }
    const f = left.splice(bi, 1)[0]; cur = flip ? [f[2], f[3], f[0], f[1], f[4], f[5]] : f; out.push(cur); }
  return out;
}

export function axis(w) {
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz);
  return { ux: dx / len, uz: dz / len, nx: -dz / len, nz: dx / len, L: len / S };
}
export function rows(w) {
  const k = KINDS[w.kind];
  return Math.max(1, Math.floor((w.height - k.bed0) / (k.H + k.bed)));
}
// bottom of a course (model y)
export function rowY(w, r) { const k = KINDS[w.kind]; return w.base + (k.bed0 + r * (k.H + k.bed)) * S; }

// the other wall meeting this one at end e (0 = a, 1 = b): a corner
function cornerAt(w, e, walls) {
  const p = e ? w.b : w.a, tol = 0.012, lv = level(w, walls);
  for (const o of walls) {
    if (o.id === w.id || level(o, walls) !== lv) continue;
    for (const q of [o.a, o.b]) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < tol) return o;
  }
  return null;
}

// does end e of a wall butt into the face of another wall of its level (a partition)?
function abutsAt(w, e, walls) {
  const p = e ? w.b : w.a, lv = level(w, walls);
  for (const o of walls) {
    if (o.id === w.id || level(o, walls) !== lv) continue;
    const ax = axis(o), dx = p[0] - o.a[0], dz = p[1] - o.a[1], t = KINDS[o.kind].T / 2 * S;
    const d = Math.abs(dx * ax.nx + dz * ax.nz), s = (dx * ax.ux + dz * ax.uz) / S;
    if (Math.abs(d - t) < 0.003 && s > -KINDS[o.kind].T / 2 && s < ax.L + KINDS[o.kind].T / 2) return true;
  }
  return false;
}

// a course laid from an anchored start (a whole unit there) and, when the far end is
// anchored too, from that end as well: whole units at both ends, the cut piece(s) in
// between — placed so that its joints miss the joints of the course below (`avoid`),
// with a half unit next to the first one when nothing else staggers them
function anchoredGrid(a0, a1, len0, U, len1, k, avoid = []) {
  const both = len1 > 0;
  if (!both) { const out = []; for (let s = a0, first = true; s < a1; first = false) { const len = first ? len0 : U; out.push([s, s + len]); s += len + k.head; } return out; }
  if (a1 - a0 <= U + 1) return [[a0, a1]];
  const h = k.head, mid = (a0 + a1) / 2, N = Math.ceil((a1 - a0) / (U + h)) + 1;
  let best = null, bs = Infinity;
  const xs = [0];
  for (let x = Math.max(k.min, 100); x < U - 1; x += 25) xs.push(x);
  for (const half of [0, U / 2]) for (const halfB of [0, U / 2]) for (let n = 0; n <= N; n++) for (const x of xs) {
    // from a0: a whole one, (a half), n more whole ones, (a cut of x); from a1: whole ones
    // back to them; what is left between is one more cut (or nothing)
    const fw = [[a0, a0 + len0]];
    let s = a0 + len0 + h, ok = true;
    if (half) { fw.push([s, s + half]); s += half + h; }
    for (let i = 0; i < n; i++) { if (s + U > a1 - U - h + 1) { ok = false; break; } fw.push([s, s + U]); s += U + h; }
    if (!ok) break;
    if (x) { if (s + x > a1 - U - h + 1) continue; fw.push([s, s + x]); s += x + h; }
    const bw = [[a1 - len1, a1]];
    let e = a1 - len1 - h;
    if (halfB) { if (e - halfB < s + k.min) continue; bw.unshift([e - halfB, e]); e -= halfB + h; }   // a half next to the whole one at a1
    while (e - U >= s - 1) {
      bw.unshift([e - U, e]); e -= U + h;
      if (Math.abs(e + h - s) < 1) break;
      if (e - U < s && e - s < k.min) break;
    }
    const gap = e - s, pieces = [...fw];
    if (gap >= k.min) pieces.push([s, e]);
    else if (gap > -h + 1) continue;   // a sliver: not this way
    pieces.push(...bw);
    pieces.sort((p1, p2) => p1[0] - p2[0]);
    if (pieces.some((p1, i) => i && p1[0] < pieces[i - 1][1] + h - 1)) continue;
    const joints = pieces.slice(0, -1).map((p1) => p1[1] + h / 2);
    const clash = joints.filter((j) => avoid.some((a) => Math.abs(a - j) < 100)).length;
    const cuts = pieces.filter((p1) => p1[1] - p1[0] < U - 1);
    const score = clash * 1000 + (half ? 40 : 0) + (halfB ? 40 : 0) + cuts.length * 30 + Math.abs((cuts[0] ? (cuts[0][0] + cuts[0][1]) / 2 : mid) - mid) / 50;
    if (score < bs) { bs = score; best = pieces; }
  }
  return best || [[a0, a1]];
}

// the courses an opening takes (r0 ≤ r < r1) and the lintel over it (r1 … r1 + lintelRows − 1),
// its edges snapped to the courses
export function openingRows(w, o) {
  const k = KINDS[w.kind], c = k.H + k.bed;
  const r0 = Math.max(0, Math.round((o.y0 - (o.y0 > 0 ? k.bed0 : 0)) / c)), r1 = Math.max(r0 + 1, Math.round((o.y1 - k.bed0) / c));
  return { r0, r1, l1: r1 + k.lintelRows };
}

// The places of one course: [{ i, s0, s1, off, w, rot, cut, lintel }] — s along the axis
// (real mm from a), off across it, w the size across, rot = 1 for a header.
// The joints follow one running bond over the whole wall (every other course starts
// with a half; at a corner the courses of the two walls interlock); openings are cut
// out of it and a lintel bridges each opening in the course above it. A piece shorter
// than the minimum is never laid: it and its neighbour become two equal cut pieces.
export function course(w, r, walls, opens = []) {
  const k = KINDS[w.kind], { L } = axis(w);
  let a0 = 0, a1 = L;
  // an end at a corner or butting into another wall is anchored: the course starts there
  // with a whole unit (the corner overlap already staggers the joints), and the cut piece
  // goes into the middle of the wall — never at a corner
  const corner = [0, 1].map((e) => !!cornerAt(w, e, walls)), anch = [0, 1].map((e) => corner[e] || abutsAt(w, e, walls));
  for (const e of [0, 1]) {
    const o = cornerAt(w, e, walls);
    if (!o) continue;
    const pass = (r + (w.id < o.id ? 0 : 1)) % 2 === 0, t = KINDS[o.kind].T / 2;
    if (e === 0) a0 = pass ? -t : t; else a1 = pass ? L + t : L - t;
  }
  // what is not masonry in this course: openings, lintels (a lintel is one place)
  const gaps = [], lintels = [];
  for (const o of opens) {
    const { r0, r1, l1 } = openingRows(w, o);
    if (r >= r0 && r < r1) gaps.push([o.s0, o.s1, 0]);
    else if (r >= r1 && r < l1) {
      const g = [Math.max(a0, o.s0 - BEAR), Math.min(a1, o.s1 + BEAR)];
      gaps.push([g[0], g[1], k.head]);
      if (r === r1) lintels.push(g);
    }
  }
  gaps.sort((x, y) => x[0] - y[0]);
  const free = [];
  let f = a0;
  for (const [g0, g1, j] of gaps) { if (g0 - j > f) free.push([f, g0 - j]); f = Math.max(f, g1 + j); }
  if (a1 > f) free.push([f, a1]);
  const out = [];
  const lay = (len0, U, off, wAcross, rot, single = true) => {
    // the bond over the whole course, then clipped to the free stretches
    let grid = [];
    if (single && w.v >= 2 && (anch[0] || anch[1])) {
      const below = r > 0 ? courseMemo(w, r - 1, walls, opens).filter((x) => !x.lintel && (x.off || 0) === off).map((x) => x.s1 + k.head / 2) : [];
      // at a corner a whole unit every course; butting into a wall: whole and half by turns
      const endLen = (e) => (corner[e] ? U : r % 2 ? U / 2 : U);
      grid = anchoredGrid(a0, a1, anch[0] ? endLen(0) : len0, U, anch[1] ? endLen(1) : 0, k, below);
    }
    else for (let s = a0, first = true; s < a1; first = false) { const len = first ? len0 : U; grid.push([s, s + len]); s += len + k.head; }
    for (const [f0, f1] of free) {
      const ps = [];
      for (const [u0, u1] of grid) { const c0 = Math.max(u0, f0), c1 = Math.min(u1, f1); if (c1 - c0 > 1) ps.push([c0, c1]); }
      // no sliver: a piece under the minimum and its neighbour become two equal cuts
      const fix = (i, j) => { const t = ps[j][1] - ps[i][0]; const lo = Math.min(ps[i][0], ps[j][0]), hi = Math.max(ps[i][1], ps[j][1]); const h = (hi - lo - k.head) / 2; ps.splice(Math.min(i, j), 2, [lo, lo + h], [hi - h, hi]); void t; };
      if (ps.length > 1 && ps[0][1] - ps[0][0] < k.min) fix(0, 1);
      if (ps.length > 1 && ps.at(-1)[1] - ps.at(-1)[0] < k.min) fix(ps.length - 2, ps.length - 1);
      for (const [c0, c1] of ps) if (c1 - c0 >= Math.min(k.min, 30)) out.push({ s0: c0, s1: c1, off, w: wAcross, rot, cut: c1 - c0 < U - 1 });
    }
  };
  if (k.nb === 1) lay(r % 2 ? k.L / 2 : k.L, k.L, 0, k.T, 0);   // half-brick: stretcher bond
  else if (k.nb) {
    // leaves across the wall from one face: stretchers (¾ start every other stretcher
    // course: the joints step a quarter brick) and headers (a closer first)
    let x = -k.T / 2;
    for (const leaf of brickLeaves(k.nb, r)) {
      const wd = leaf === 'S' ? k.W : k.L, off = x + wd / 2;
      if (leaf === 'S') lay(r % 4 === 0 ? k.L : k.L * 0.75, k.L, off, k.W, 0, false);
      else lay(k.W / 2, k.W, off, k.L, 1, false);
      x += wd + k.head;
    }
  } else lay(r % 2 ? k.L / 2 : k.L, k.L, 0, k.T, 0);
  for (const [g0, g1] of lintels) out.push({ s0: g0, s1: g1, off: 0, w: k.T, rot: 0, lintel: true });
  out.sort((x, y) => x.s0 - y.s0 || x.off - y.off);
  out.forEach((x, i) => { x.i = i; });
  return out;
}

// course() remembered for a while (a course depends on the course below it)
const _memo = new Map();
function courseMemo(w, r, walls, opens) {
  const key = JSON.stringify([w.id, w.a, w.b, w.kind, w.height, w.base, w.v, w.on, r, walls.map((o) => [o.id, o.a, o.b, o.kind, o.on]), opens.map((o) => [o.s0, o.s1, o.kind, o.y0, o.y1])]);
  let c = _memo.get(key);
  if (!c) { if (_memo.size > 3000) _memo.clear(); c = course(w, r, walls, opens); _memo.set(key, c); }
  return c;
}

// where a course is solid (its places merged over the joints): [[s0, s1]…]
export function solid(w, r, walls, opens) {
  const iv = course(w, r, walls, opens).map((x) => [x.s0, x.s1]).sort((a, b) => a[0] - b[0]), out = [];
  for (const [a, b] of iv) { if (out.length && a - out.at(-1)[1] < 20) out.at(-1)[1] = Math.max(out.at(-1)[1], b); else out.push([a, b]); }
  return out;
}

// where mortar can go on a course: where the course is solid, but not over an opening
// below it (at a corner the other wall's course is under the end — that holds it too)
export function beddable(w, r, walls, opens) {
  let out = solid(w, r, walls, opens);
  if (r === 0) return out;
  for (const o of opens) {
    const { r0, r1 } = openingRows(w, o);
    if (r - 1 < r0 || r - 1 >= r1) continue;
    out = out.flatMap(([a, b]) => [[a, Math.min(b, o.s0)], [Math.max(a, o.s1), b]]).filter(([a, b]) => b - a > 10);
  }
  return out;
}

// is a place taken (a unit of this course covering its middle)
export function taken(units, r, sl) {
  const c = (sl.s0 + sl.s1) / 2;
  return units.some((u) => u.row === r && (u.off || 0) === (sl.off || 0) && u.s0 < c && u.s1 > c);
}

// can a place of course r be laid now: the course below must be there under it (a wall
// is raised in steps — a course may run ahead over the part already laid below it).
// Over an opening nothing is needed (a lintel rests on its two bearings); beyond the
// ends of the course below (a corner: the other wall's course) it is not checked.
function support(w, r, st) {
  const k = KINDS[w.kind];
  let units = st.units, lw = w, lr = r - 1;
  if (r === 0) {
    // a tier: on the top course of the wall below
    const low = w.on && st.walls.find((o) => o.id === w.on);
    if (!low) return () => true;
    units = st.lowUnits || []; lw = low; lr = rows(low) - 1;
  }
  const lk = KINDS[lw.kind], lopen = lw === w ? st.opens : (st.lowOpens || []);
  const below = course(lw, lr, st.walls, lopen);
  if (!below.length) return () => false;
  const lo = Math.min(...below.map((x) => x.s0)), hi = Math.max(...below.map((x) => x.s1));
  const laid = units.filter((u) => u.row === lr || (u.lintel && u.row <= lr && u.row + lk.lintelRows > lr)).map((u) => [u.s0 - lk.head - 1, u.s1 + lk.head + 1]);
  const beds = beddable(w, r, st.walls, st.opens);
  return (sl) => {
    for (const [a, b] of beds) {
      const c0 = Math.max(a, sl.s0, lo), c1 = Math.min(b, sl.s1, hi);
      if (c1 - c0 > 1 && covered(laid, c0, c1) < 0.98) return false;
    }
    return true;
  };
}

// the free places that can be laid now, over all courses: [{ r, sl }]
export function layable(w, st) {
  const out = [];
  for (let r = st.cur; r < st.n; r++) {
    const ok = support(w, r, st);
    for (const sl of course(w, r, st.walls, st.opens)) if (!taken(st.units, r, sl) && ok(sl)) out.push({ r, sl });
  }
  return out;
}

// the pallet beside a wall: how many units are still to lay, and how many of them are on
// the pallet standing there now (a pallet holds `cap`; an empty one is replaced by a full one)
export const PALLET = { block: { na: 2, nc: 2, nl: 6 }, brick: { na: 4, nc: 6, nl: 6 } };
export function palletStock(w, st) {
  let total = 0;
  for (let r = 0; r < st.n; r++) total += course(w, r, st.walls, st.opens).filter((x) => !x.lintel).length;
  const left = Math.max(0, total - st.units.filter((u) => !u.lintel).length);
  const g = PALLET[w.kind === 'block' ? 'block' : 'brick'], cap = g.na * g.nc * g.nl;
  return { left, cap, on: left ? (left - 1) % cap + 1 : 0, pallets: Math.ceil(left / cap) };
}

// what a cut piece is called on site
export function cutName(w, sl) {
  const len = Math.round(sl.s1 - sl.s0);
  if (w.kind === 'block') return `Доборный блок ${len} мм — отпилен по месту`;
  const L = sl.rot ? KINDS[w.kind].W : KINDS[w.kind].L;
  const f = len / L;
  const nm = Math.abs(f - 0.75) < 0.08 ? 'Трёхчетвёрка' : Math.abs(f - 0.5) < 0.08 ? 'Половинка' : Math.abs(f - 0.25) < 0.08 ? 'Четвертка' : 'Кирпич';
  return `${nm} — ${len} мм, отколот кирочкой`;
}

// where a slot's unit sits (model): centre, rotation, size (box scale)
export function slotPose(w, r, sl) {
  const k = KINDS[w.kind], { ux, uz, nx, nz } = axis(w);
  const sc = (sl.s0 + sl.s1) / 2 * S, off = sl.off * S;
  const p = new THREE.Vector3(w.a[0] + ux * sc + nx * off, rowY(w, r) + k.H * S / 2, w.a[1] + uz * sc + nz * off);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
  const h = sl.lintel ? k.lintelRows * (k.H + k.bed) - k.bed : k.H;
  p.y = rowY(w, r) + h * S / 2;
  const s = new THREE.Vector3((sl.s1 - sl.s0) * S, h * S, sl.w * S);
  return { p, q, s };
}

// how much of [s0,s1] the intervals cover (0…1)
export function covered(list, s0, s1) {
  const iv = list.map((x) => [Math.max(s0, x[0]), Math.min(s1, x[1])]).filter((x) => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
  let c = 0, e = s0;
  for (const [a, b] of iv) { if (b <= e) continue; c += b - Math.max(a, e); e = b; }
  return c / Math.max(1e-6, s1 - s0);
}

// the state of a wall: units by row, beds by row, the lowest course not finished
export function wallState(w, objects, extra = []) {
  const units = objects.all('unit').filter((u) => u.wall === w.id);
  const beds = objects.all('bed').filter((b) => b.wall === w.id);
  const walls = [...objects.all('wall').filter((o) => !extra.some((e) => e.id === o.id)), ...extra], opens = objects.all('opening').filter((o) => o.wall === w.id);
  const n = rows(w);
  let cur = n;
  for (let r = 0; r < n; r++) {
    const c = course(w, r, walls, opens);
    if (c.some((sl) => !taken(units, r, sl))) { cur = r; break; }
  }
  const lowUnits = w.on ? objects.all('unit').filter((u) => u.wall === w.on) : null;
  const lowOpens = w.on ? objects.all('opening').filter((o) => o.wall === w.on) : null;
  return { units, beds, walls, opens, cur, n, lowUnits, lowOpens };
}

// ---- view ------------------------------------------------------------------------------
export class WallView {
  constructor(objects, tex) {
    this.objects = objects;
    roofBelts(() => this.objects.all('belt'));   // (a roof sees its terrace's upstand, and a slab over it)
    this.group = new THREE.Group();
    this.group.name = 'walls';
    const box = new THREE.BoxGeometry(1, 1, 1);
    const at = aeratedTexture(false);
    const block = aacLook(new THREE.MeshStandardMaterial({ map: at, bumpMap: at, bumpScale: 0.35, roughness: 0.95, color: 0xffffff }));   // (the pores in relief: a sawn face, nearly smooth)
    const brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.85, color: 0xffffff });
    scanBrick(brick);
    this.max = { block: 4000, brick: 20000, cinder: 6000, mortar: 24000, lintel: 200, frame: 800 };
    this.blocks = new THREE.InstancedMesh(box, block, this.max.block);
    this.blocks.geometry = box.clone(); this.blocks.geometry.setAttribute('aGlue', new THREE.InstancedBufferAttribute(new Float32Array(this.max.block * 4), 4)); this.blocks.geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(this.max.block * 4), 4));   // (its joints: aacLook.js)
    this.bricks = new THREE.InstancedMesh(atlasBox(), brick, this.max.brick);
    this.bricks.geometry.setAttribute('aSkin', new THREE.InstancedBufferAttribute(new Float32Array(this.max.brick), 1));
    this.bricks.geometry.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array(this.max.brick), 1));
    // cinder blocks: the scanned hollow block (CC BY, CREDITS.md) — a box until it loads
    this.cinders = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 }), this.max.cinder);
    loadCinder(this.cinders);
    this.mortar = new THREE.InstancedMesh(box, mortarPhoto(new THREE.MeshStandardMaterial({ color: 0x8a857b, roughness: 0.95 }), { k: 1.1 }), this.max.mortar);   // cement-sand mortar: light grey
    // (the thin glue in the joints of the aerated blocks, flush with them: aacLook.js)
    this.glue = new THREE.InstancedMesh(box, aacGlue(), this.max.block * 2);
    // precast concrete lintels; the marked frame of a planned opening (orange, like the cord)
    // (the precast lintels: the concrete of the foundation, set, smooth from the steel mould)
    const lg = new THREE.BoxGeometry(1, 1, 1), nv = lg.attributes.position.count;
    lg.setAttribute('aPour', new THREE.Float32BufferAttribute(new Float32Array(nv).fill(-1e9), 1));
    lg.setAttribute('aSm', new THREE.Float32BufferAttribute(new Float32Array(nv).fill(0.6), 1));   // (vibrated, not trowelled: the grain shows)
    lg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(nv * 3).fill(1), 3));
    this.lintels = new THREE.InstancedMesh(lg, makeCastConcreteMaterial({ uClock: { value: 0 }, uCure: { value: 1 } }, { steel: true }), this.max.lintel);
    this.frames = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xff6a1c, roughness: 0.6, emissive: 0x401000 }), this.max.frame);
    this.cord = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0xff4a1c, roughness: 0.6 }));
    for (const m of [this.blocks, this.bricks, this.cinders, this.mortar, this.glue]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.group.add(m); }
    // pallets beside the walls: the wooden pallet (boards) — the blocks on it are drawn as blocks
    this.max.wood = 4000;   // (pallets, props, the formwork of a ring beam)
    this.wood = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xb9925e, roughness: 0.85 }), this.max.wood);
    // U-blocks (a channel open upwards: the shell of a monolithic lintel) and the concrete in them
    this.ublocks = new THREE.InstancedMesh(uShape(), block, this.max.block);
    this.ublocks.geometry.setAttribute('aGlue', new THREE.InstancedBufferAttribute(new Float32Array(this.max.block * 4), 4)); this.ublocks.geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(this.max.block * 4), 4));
    // the concrete in the channels: one surface along each run (its levels: uPour.js)
    this.concU = { uClock: { value: 0 }, uCure: { value: CONCRETE.cure } };   // (the clock: main.js)
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), makeCastConcreteMaterial(this.concU));
    this.fillLive = null;   // levels by U-block id while it is being poured / worked (the tool)
    this.fillLiveSm = null;   // and how much it is worked
    this.fillDirty = false;
    for (const m of [this.ublocks, this.fill]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    // the formwork of the ring beams: boards 150 mm tall (the photo of sawn planks, as the
    // foundation's), studs
    this.max.beltBoards = 3000;
    this.beltBoards = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), tex ? makeBoardMaterial(tex) : this.wood.material, this.max.beltBoards);
    this.beltBoards.geometry.setAttribute('aBoard', new THREE.InstancedBufferAttribute(new Float32Array(this.max.beltBoards * 3), 3));
    BLIND_TEX.tex = tex;
    if (tex) this.wood.material = new THREE.MeshStandardMaterial({ map: variant(tex.plank.diff, 0.12, 0.6), normalMap: variant(tex.plank.nor, 0.12, 0.6), roughness: 0.85, color: 0xd8c0a0 });
    this.beltBoards.castShadow = this.beltBoards.receiveShadow = true; this.beltBoards.frustumCulled = false; this.beltBoards.count = 0; this.group.add(this.beltBoards);
    // the formwork under a floor slab: deck, beams, props (slabForm.js)
    this.slabForm = new SlabFormView(this.group, tex);
    // (a stair under a slab still on its props: no prop through the flight — the props there are left out, as the crew sets them round it)
    this.slabForm.stairs = () => this.objects.all('stair');
    this.slabForm.boxes = () => this.objects.all('unit').filter((u) => u.p && u.s && u.q && u.kind !== 'prop').map(boxOf);   // (the masonry the slab's props and beams keep off)
    // the cast columns and the piles (columns.js)
    this.columns = new ColumnView(this.group, this.slabForm.plyMat, tex); this.columns.setConcreteUniforms(this.concU);
    this.stairs = new StairView(this.group, this.columns.mats, makeCastConcreteMaterial(this.concU, { steel: true }));   // (no board joints printed: its risers and sides are cast against single boards and plywood — the realist 391)   // (cast stairs and ready ones — stair.js)
    // the bitumen mastic brushed on any of it (bitumen.js)
    for (const m of [block, brick, this.lintels.material, this.fill.material, this.columns.concMat]) withBitumen(m);
    // corner U-blocks: the side wall cut where the channel across comes in (one mesh each)
    this.ucut = new THREE.Group(); this.group.add(this.ucut);
    this.spouts = new THREE.Group(); this.group.add(this.spouts);   // (a terrace upstand's overflow spouts)
    this._uGeo = new Map();
    this.ublocks.count = 0;
    // the anchor studs in the ring beams (М12, a hook at the foot), the washers and the nuts
    // on the wall plate over them
    this.max.studs = 1500;
    this.studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8), new THREE.MeshStandardMaterial({ color: 0x8c8f93, metalness: 0.8, roughness: 0.38 }), this.max.studs);
    this.studs.castShadow = true; this.studs.frustumCulled = false; this.studs.count = 0; this.group.add(this.studs);
    this.wood.castShadow = this.wood.receiveShadow = true; this.wood.frustumCulled = false; this.wood.count = 0; this.group.add(this.wood);
    this.lintels.castShadow = this.lintels.receiveShadow = true;
    for (const m of [this.lintels, this.frames]) { m.frustumCulled = false; m.count = 0; this.group.add(m); }
    this.cord.visible = false; this.group.add(this.cord);
    // the mortar under a brick being laid and what is pressed out of it (mortarSqueeze.js)
    this.squeeze = new THREE.Mesh(new THREE.BufferGeometry(), mortarPhoto(new THREE.MeshStandardMaterial({ color: 0x37342f, roughness: 0.86, side: THREE.DoubleSide }), { k: 0.45, tint: 0.1 }));   // (fresh mortar: the same wet dark grey as the bed spread for a course)
    this.squeeze.castShadow = this.squeeze.receiveShadow = true; this.squeeze.frustumCulled = false; this.squeeze.visible = false;
    this.group.add(this.squeeze);
    // the bed spread with the trowel ahead of a course being laid (wallTool's SpreadJob): a piece under each brick to come
    this.spreadG = new THREE.Group(); this.group.add(this.spreadG);
    this.spreadMat = mortarPhoto(new THREE.MeshStandardMaterial({ color: 0x37342f, roughness: 0.86, side: THREE.DoubleSide }), { k: 0.45, tint: 0.1 });   // (fresh mortar: wet, darker than set concrete)
    // where the carried unit would go: green — it can, red — it cannot
    this.hlMesh = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x35d06a, transparent: true, opacity: 0.45, depthWrite: false }));
    this.hlMesh.renderOrder = 5; this.hlMesh.visible = false; this.group.add(this.hlMesh);
    this.hl = null;        // { p, q, s, ok }
    // more of them (a ring beam's formwork, side by side): [{ p, q, s, ok }]
    this.hlMore = new THREE.Group(); this.group.add(this.hlMore); this.hlMany = null; this._hlBox = box;
    // the windows set in the openings (windows.js), and the one in the hand
    this.windows = new THREE.Group(); this.group.add(this.windows);
    this._win = new Map();   // id → { key, group }
    this._plateKey = new Map();   // proof id → what of it the walls follow
    this.liveWin = null;     // { key, w, h, t, x, y, z, yaw }
    // the flat roofs on the slabs (roof.js)
    this.roofs = new THREE.Group(); this.group.add(this.roofs);
    this.rails = new THREE.Group(); this.group.add(this.rails); this.railDirty = true;
    // the facade on the outside of the walls (facade.js): one group per face
    this.facades = new THREE.Group(); this.group.add(this.facades);
    this.liveFacade = null; this.facadeDirty = true; this._faces = null; this._facKnown = new Set();
    // the pitched roof (pitched.js)
    this.proofs = new THREE.Group(); this.group.add(this.proofs);
    // the blind area round the house (blind.js)
    this.blinds = new THREE.Group(); this.group.add(this.blinds);
    this.liveBlind = null; this.blindDirty = true;
    this.stream = streamMesh(); this.group.add(this.stream); this.blindStream = null; this._streamAt = null;
    BLIND_GROUND.at = (x, z) => (this.terrain ? this.terrain.heightAt(x, z) : null);
    Object.defineProperty(BLIND_GROUND, 't', { get: () => this.terrain || null, configurable: true });
    GROUND.at = (x, z) => blindTopAt(objects.all('blind'), x, z) ?? (this.terrain ? this.terrain.heightAt(x, z) : null);
    GROUND.normal = (x, z) => (blindTopAt(objects.all('blind'), x, z) == null && this.terrain ? this.terrain.normalAt(x, z, new THREE.Vector3()) : new THREE.Vector3(0, 1, 0));
    this.liveProof = null; this.proofDirty = true;
    for (const m of [this.blocks, this.bricks, this.cinders]) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
    this.owner = { blocks: [], bricks: [], cinders: [], lintels: [], frames: [], ublocks: [], fill: [], wood: [], beltBoards: [] };
    this.dirty = true;
    this.nextSd = 0.42;    // (the next block's own number: walls' put, LayJob)
    this.live = null;      // a unit in the hand / being set (wallTool)
    this.focus = null;     // wall id whose next course gets the cord
    this.marks = false;    // planned openings shown (while working on walls)
    objects.on((id, rec) => {
      if (rec?.type === 'pool' || this._poolIds?.has(id)) { this.blindDirty = true; return; }
      if (rec?.type === 'blind' || this._blindIds?.has(id)) { this.blindDirty = true; this.proofDirty = true; this.fillDirty = true; return; }
      if (rec?.type === 'proof' || rec?.type === 'rwin' || this._proofIds?.has(id)) {
        this.proofDirty = true;
        // (the walls built again only when the wall plate moved — the nuts on the studs follow it — or a
        // roof came or went; a sheet laid, a batten, the membrane: the roof only)
        const key = rec?.type === 'proof' ? JSON.stringify([rec.po, rec.wings?.length, rec.done?.plate, rec.done?.studs]) : null;
        if (rec?.type === 'proof' ? this._plateKey.get(id) !== key : !rec) { this._plateKey.set(id, key); this.dirty = true; this._faces = null; this.facadeDirty = true; }
        return;
      }
      if (rec?.type === 'rail' || rec?.type === 'lift' || this._railIds?.has(id)) { if (!(rec?.type === 'lift' && this._liftG?.has(id) && this._ride?.id === id)) this.railDirty = true; return; }
      if (rec?.type === 'facade' || this._facKnown.has(id)) { this.facadeDirty ||= 'part'; if (rec?.type === 'facade') this._facKnown.add(id); return; }
      if (rec?.type === 'stock' || this._stockIds?.has(id)) { this.dirty = true; return; }
      // (a column cast, or one gone: the frame's faces in «Фасад» change — its cladding — 376; not on every pour step)
      if (rec?.type === 'column' || this._colCast?.has(id)) { const c = !!rec && rec.fill > 0.5; if (c !== !!this._colCast?.get(id)) { (this._colCast || (this._colCast = new Map())).set(id, c); this._faces = null; this.facadeDirty = true; } }
      // (a stair placed, moved or gone: the props of a slab still on them keep off its plan — not on every pour step)
      if (rec?.type === 'stair' || this._stairKey?.has(id)) { const k = rec ? [rec.x, rec.z, rec.dir, rec.n, rec.g, rec.w, rec.model].join() : null; if ((this._stairKey ||= new Map()).get(id) !== k) { if (k) this._stairKey.set(id, k); else this._stairKey.delete(id); this.dirty = true; } return; }
      if (rec?.type === 'belt' && this._liftG?.size) this.railDirty = true;   // (a slab over a lift: its stops)
      if (['wall', 'unit', 'bed', 'opening', 'belt', 'window', 'roof'].includes(rec?.type) || this._known?.has(id)) { this.dirty = true; this._faces = null; if (rec?.type === 'unit' || !rec) this._byUnits = true; }
    });
  }

  // A rounded corner's edge form (the realist 385): bent plywood 18 mm (2 × 9; under R 1,5 m 3 × 6) — a smooth band on the arc, H + 10
  // high on the deck, its sheets 2440 along it (the outer layer's joint seen); under its foot a template — a strip of plywood 18 × 100 cut
  // to the arc in pieces ≤ 1220, nailed to the deck; studs 50 × 50 on it every 300 (R < 1,5 m: 250), H + 10; a brace every other stud —
  // 3/4 up it, as far out (45°), its top under the band's. nw — the wood instances so far; returns the new count
  _arcForm(b, nw) {
    const S = 1 / 1000 / MODEL_SCALE, th = 18 * S, hB = b.H + 10 * S, y0 = b.top, mat = (this._arcMat ||= Object.assign(this.slabForm.plyMat.clone(), { side: THREE.DoubleSide }));
    const m = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), Sv = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
    for (const [cs, ct, R, qs, qt] of b.round) {
      const at = (r, ph) => toWorld(b, cs + qs * Math.cos(ph) * r, ct + qt * Math.sin(ph) * r), len = R * Math.PI / 2;
      // a band between radii r0, r1 and heights ya, yb, from arc length a to e (on R), chords ≤ 30 mm; u — metres along the arc
      const pos = [], uv = [], idx = [];
      const band = (r0, r1, ya, yb, a, e) => {
        const n = Math.max(2, Math.ceil((e - a) / (30 * S))), o = pos.length / 3;
        for (let k = 0; k <= n; k++) {
          const L = a + (e - a) * k / n, ph = L / R, [xo, zo] = at(r1, ph), [xi, zi] = at(r0, ph), u = L * MODEL_SCALE;
          pos.push(xo, ya, zo, xo, yb, zo, xi, yb, zi, xi, ya, zi); uv.push(u, 0, u, (yb - ya) * MODEL_SCALE, u, (yb - ya) * MODEL_SCALE, u, 0);
        }
        for (let k = 0; k < n; k++) { const A = o + k * 4, B = A + 4; for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 0]]) idx.push(A + p, B + p, B + q, A + p, B + q, A + q); }
        // (the ends closed)
        for (const A of [o, o + n * 4]) idx.push(A, A + 1, A + 2, A, A + 2, A + 3);
      };
      const sheetL = 2440 * S, ns = Math.ceil(len / sheetL), gap = 1.5 * S;
      for (let k = 0; k < ns; k++) band(R, R + th, y0, y0 + hB, k * sheetL + (k ? gap / 2 : 0), Math.min(len, (k + 1) * sheetL) - (k < ns - 1 ? gap / 2 : 0));
      // the template on the deck: R + 18 … R + 118, 18 thick, pieces ≤ 1220 along the band's outer face
      const lenT = (R + th) * Math.PI / 2, nt = Math.ceil(lenT / (1220 * S));
      for (let k = 0; k < nt; k++) band(R + th, R + th + 100 * S, y0, y0 + th, (k * lenT / nt + (k ? 1 * S : 0)) * R / (R + th), (((k + 1) * lenT / nt) - (k < nt - 1 ? 1 * S : 0)) * R / (R + th));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.uOwner = b.id ?? null; this._arcG.add(mesh);
      // the studs and the braces
      const step = (R < 1500 * S ? 250 : 300) * S, nS = Math.max(2, Math.round((len - 200 * S) / step) + 1), rS = R + th + 25 * S, hb = 0.75 * hB;
      for (let k = 0; k < nS && nw < this.max.wood - 3; k++) {
        const L = 100 * S + (len - 200 * S) * k / (nS - 1), ph = L / R, [x, z] = at(rS, ph), [x2, z2] = at(rS + S, ph), ox = (x2 - x) / S, oz = (z2 - z) / S, yaw = Math.atan2(oz, -ox);
        Q.setFromAxisAngle(_Y, Math.atan2(-oz, ox));
        this.wood.setMatrixAt(nw, m.compose(P.set(x, y0 + th + (hB - th) / 2, z), Q, Sv.set(50 * S, hB - th, 50 * S))); this.owner.wood[nw++] = b.id ?? null;
        if (k % 2 || k === 0 || k === nS - 1) continue;   // (a brace every other stud — ≤ 600 apart, none at the ends)
        // (local x out along the radius: the brace from the stud's outer face 3/4 up, down and out to the deck)
        const [bx, bz] = at(rS + 25 * S + hb / 2, ph), Qb = Q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 4));   // (its top at the stud, its foot out)
        this.wood.setMatrixAt(nw, m.compose(P.set(bx, y0 + hb / 2, bz), Qb, Sv.set(hb * Math.SQRT2, 50 * S, 50 * S))); this.owner.wood[nw++] = b.id ?? null;
        void yaw;
      }
    }
    return nw;
  }

  update() {
    if (this.frozen) return;   // (a catastrophe is on: the house is shown by it)
    if (this._kitsAt !== kitsLoaded()) { this._kitsAt = kitsLoaded(); if (this._win) this._buildWindows(); }
    if (this.railDirty || this.liveRail !== this._liveRailAt) this._buildRails();
    // (a lift riding: its cabin eased from one stop to the other on the game's clock)
    const R = this._ride;
    if (R) {
      const g = this._liftG?.get(R.id), u = Math.min(1, ((this.clock ?? 0) - R.t0) / R.T);
      if (g) ride(g, R.from + (R.to - R.from) * rideEase(u));
      if (u >= 1 || !g) { this._ride = null; if (this.objects.get(R.id)) this.objects.update(R.id, { at: R.to }); }
    }
    // (a slab's formwork coming out piece by piece: drawn every frame; the last piece on the stack — the slab stripped)
    if ((this.slabForm.stripping || this.reveal?.slab) && this.terrain) this.slabForm.build([...this.objects.all('belt'), ...(this.liveBelt ? [this.liveBelt] : [])], floorUnder(this.terrain, this.objects.all('belt')), this.clock ?? 0, this.terrain, this.reveal);
    for (const id of this.slabForm.done.splice(0)) { const b = this.objects.get(id); if (b && !b.stripped) { const A = this.app; if (A?.journal) A.journal.act('belt-strip-done', {}, A.clock, () => this.objects.update(id, { stripped: true, set: true })); else this.objects.update(id, { stripped: true, set: true }); } }
    if (this.blindStream !== this._streamAt) { this._streamAt = this.blindStream; setStream(this.stream, this.blindStream?.r, this.blindStream); }
    // (blocks being laid one after another: the blocks themselves at once; what follows from them — the
    // facade over the walls, the roofs on them, the fill, the blind area — when the hand rests: each
    // block built them all again, a pause of its own on a phone)
    // (a unit being set — LayJob, `live` — moves every frame: the units again, not the facade, the roofs and the fill each time)
    const app = this.app, laying = !!app && (performance.now() - (app.lastInput || -1e9) < 900 || !!app.wallTool?.busy || !!this.live);
    // (concrete being poured or worked is always drawn, whatever waits for the hand to rest: the finger on the hose is no rest, and the
    // concrete of a slab, a ring beam, a lintel poured right after a change of the masonry was not seen till it was let go — the owner 2026-12-22)
    const pouring = !!(this.fillLive || this.beltLive || this.blindLive);
    if (this._late && !laying && !this.dirty) { this._late = false; this.facadeDirty = this.roofDirty = this.fillDirty = this.blindDirty = true; this._faces = null; }
    // (a facade being done is drawn too: a crew works with no pause at all, hired right after the masonry it was not seen till it had finished — 426)
    if (!this.dirty) { if (this.fillDirty && (!this._late || pouring)) this._buildFill(); if (this.roofDirty && !this._late) this._buildRoofs(); if (this.facadeDirty && (!this._late || this.liveFacade || this.facadeDirty === 'part')) this._buildFacades(); if (this.proofDirty) this._buildProofs(); if (this.blindDirty && !this._late) this._buildBlinds(); return; }
    this.dirty = false;
    const late = (this._byUnits || !!this.live) && laying; this._byUnits = false;
    if (late) this._late = true;
    const O = this.objects, walls = O.all('wall'), m = new THREE.Matrix4(), c = new THREE.Color();
    this._known = new Set([...walls, ...O.all('unit'), ...O.all('bed'), ...O.all('opening'), ...O.all('belt'), ...O.all('window'), ...O.all('roof')].map((r) => r.id));
    this._buildWindows();
    if (!late) { this._buildRoofs(); this._buildFacades(); }
    if (this.proofDirty) this._buildProofs();
    let nb = 0, ng = 0, nk = 0, nm = 0, nl = 0, nf = 0, nw = 0, nu = 0, ncb = 0, nbb = 0;
    const c3 = new THREE.Color();
    // (the fill's owners stay with its mesh: built again later — till then the concrete lay on the picture with no owner, a finger on it found
    // no U-block, no formwork)
    this.owner = { blocks: [], bricks: [], cinders: [], lintels: [], frames: [], ublocks: [], fill: this.owner.fill, wood: [], beltBoards: [] };
    this._buildN = (this._buildN || 0) + 1;   // (the units' instances laid again: what moveUnits kept is stale)
    const P = new THREE.Vector3(), Q = new THREE.Quaternion(), Sv = new THREE.Vector3();
    // the corner U-blocks (their cuts) — drawn on their own
    const cuts = uLinks(O.all('unit')).cuts, glue = glueOf(O.all('unit')), gB = this.blocks.geometry.attributes.aGlue, gU = this.ublocks.geometry.attributes.aGlue, hB = this.blocks.geometry.attributes.aHome, hU = this.ublocks.geometry.attributes.aHome;
    gB.needsUpdate = gU.needsUpdate = hB.needsUpdate = hU.needsUpdate = true;
    for (const c of [...this.ucut.children]) this.ucut.remove(c);
    // (a block's own number — its shade, its surface: `sd` given it in the hand (LayJob), so it does not change as it is laid; an old one's — its id)
    const own = (u, id) => u.sd ?? (id != null || u.id != null ? hash((id ?? u.id) * 7.31 + (u.row || 0)) : this.nextSd);
    const put = (u, id) => {
      P.fromArray(u.p); Q.fromArray(u.q); Sv.fromArray(u.s);
      const h = hash((u.row || 0) * 131 + (u.i || 0) * 17 + (id || 0) * 7 + Math.round(u.off || 0));   // (a free unit has no row / place: 0 — a NaN tint drew it black)
      if (u.lintel) {
        if (nl < this.max.lintel) { this.lintels.setMatrixAt(nl, m.compose(P, Q, Sv)); this.owner.lintels[nl++] = id; }
      } else if (u.kind === 'ublock') {
        // a U-block: the shell (its channel open upwards) and the concrete in the channel
        const cut = id != null && cuts.get(id);
        if (cut) {
          const key = cut.map((c) => `${c.side}:${(c.at / Sv.x).toFixed(3)}`).sort().join('|');
          if (!this._uGeo.has(key)) this._uGeo.set(key, uShape(cut.map((c) => ({ side: c.side, at: c.at / Sv.x, w: 150 / (Sv.x / S) }))));
          const mesh = new THREE.Mesh(this._uGeo.get(key), this.ublocks.material);
          mesh.position.copy(P); mesh.quaternion.copy(Q); mesh.scale.copy(Sv);
          mesh.castShadow = mesh.receiveShadow = true; mesh.userData.uOwner = id;
          this.ucut.add(mesh);
        } else if (nu < this.max.block) { this.ublocks.setMatrixAt(nu, m.compose(P, Q, Sv)); gU.array.set(glue.get(u) || NO_GLUE, nu * 4); homeOf(P, Q, own(u, id), hU.array, nu * 4); this.owner.ublocks[nu++] = id; }
      } else if (u.kind === 'prop') {
        // a temporary prop: the board and two posts down to the floor
        if (nw < this.max.wood - 3) {
          this.wood.setMatrixAt(nw, m.compose(P, Q, Sv)); this.owner.wood[nw++] = id;
          const ux = new THREE.Vector3(1, 0, 0).applyQuaternion(Q), ph = u.post || 0, d = 80 * S;
          for (const sg of [-1, 1]) {
            const C = P.clone().addScaledVector(ux, sg * (Sv.x / 2 - d)); C.y -= Sv.y / 2 + ph / 2;
            this.wood.setMatrixAt(nw, m.compose(C, Q, new THREE.Vector3(d, ph, d))); this.owner.wood[nw++] = id;
          }
        }
      } else if (u.kind === 'cinder') {
        if (ncb < this.max.cinder) {
          if (h > 0.5) Q.multiply(TURN);
          this.cinders.setMatrixAt(ncb, m.compose(P, Q, Sv));
          this.cinders.setColorAt(ncb, c.setRGB(0.9 + h * 0.12, 0.9 + h * 0.11, 0.9 + h * 0.1));
          this.owner.cinders[ncb++] = id;
        }
      } else if (u.kind === 'block' && nb < this.max.block) {
        const cut = u.cut ? 0.035 : 0;   // a sawn face is a shade whiter
        this.blocks.setMatrixAt(nb, m.compose(P, Q, Sv));
        this.blocks.setColorAt(nb, aacTint(c, own(u, id), cut)); gB.array.set(glue.get(u) || NO_GLUE, nb * 4); homeOf(P, Q, own(u, id), hB.array, nb * 4);
        this.owner.blocks[nb++] = id;
      } else if (u.kind === 'brick' || u.kind === 'brick2' || u.kind === 'brick3' || u.kind === 'brick4' || u.kind === 'brick5' || !u.kind) {
        if (nk >= this.max.brick) return;
        const f4 = Math.floor(h * 997) % 4;   // turned end for end / upside down: four bricks from one scan
        if (f4 & 1) Q.multiply(TURN);
        if (f4 & 2) Q.multiply(FLIP);
        this.bricks.geometry.attributes.aSkin.array[nk] = Math.floor(h * 7919) % 2 || 0;
        const fc = FACING[u.face];   // (a facing brick: its colour's band, its own colours — only the slight spread of a batch)
        this.bricks.geometry.attributes.aLayer.array[nk] = fc ? fc.layer : 0;
        this.bricks.setMatrixAt(nk, m.compose(P, Q, Sv));
        this.bricks.setColorAt(nk, fc ? c.setRGB(0.95 + h * 0.08, 0.95 + h * 0.07, 0.95 + h * 0.06) : brickTint(c, h));
        this.owner.bricks[nk++] = id;
      }
    };
    for (const w of walls) {
      const k = KINDS[w.kind], st = wallState(w, O), { ux, uz, nx, nz } = axis(w);
      const yaw = Math.atan2(-uz, ux), q = new THREE.Quaternion().setFromAxisAngle(_Y, yaw);
      for (const u of st.units) put(u, u.id);
      // mortar beds: a strip under the course, a little narrower than the wall
      for (const b of [...st.beds, ...(this.liveBed?.wall === w.id ? [this.liveBed] : [])]) {
        if (nm >= this.max.mortar) break;
        const t = b.row === 0 ? k.bed0 : k.bed, sc = (b.s0 + b.s1) / 2 * S;
        P.set(w.a[0] + ux * sc, rowY(w, b.row) - t * S / 2, w.a[1] + uz * sc);
        Sv.set((b.s1 - b.s0) * S, t * S, (k.T - (w.kind === 'block' ? 0.4 : 20)) * S);   // (flush: the facade's adhesive lies on the face)
        if (w.kind === 'block' && b.row > 0) { if (ng < this.max.block * 2) this.glue.setMatrixAt(ng++, m.compose(P, q, Sv)); }
        else this.mortar.setMatrixAt(nm++, m.compose(P, q, Sv));
      }
      // head joints between laid neighbours (brick: mortar shows; blocks: thin glue)
      const byRow = new Map();
      for (const u of st.units) { const key = `${u.row}:${u.off || 0}`; (byRow.get(key) || byRow.set(key, []).get(key)).push(u); }
      for (const list of byRow.values()) {
        list.sort((a, b) => a.s0 - b.s0);
        for (let j = 1; j < list.length && nm < this.max.mortar; j++) {
          const A = list[j - 1], B = list[j];
          if (B.s0 - A.s1 > (A.lintel || B.lintel ? 60 : k.head * 1.5) || B.s0 < A.s1) continue;   // (at the end of a lintel: filled up to 60 mm)
          const sc = (A.s1 + B.s0) / 2 * S, y = rowY(w, A.row) + k.H * S / 2;
          P.set(w.a[0] + ux * sc + nx * (A.off || 0) * S, y, w.a[1] + uz * sc + nz * (A.off || 0) * S);
          if (w.kind === 'block' && !A.lintel && !B.lintel) { Sv.set((B.s0 - A.s1) * S, k.H * S, A.s[2] - 0.4 * S); if (ng < this.max.block * 2) this.glue.setMatrixAt(ng++, m.compose(P, q, Sv)); continue; }
          Sv.set((B.s0 - A.s1) * S, k.H * S * 0.96, A.s[2] * 0.92);
          this.mortar.setMatrixAt(nm++, m.compose(P, q, Sv));
        }
      }
      // the pallet: 1200 × 800 mm, the rest of the blocks (bricks) stacked on it
      if (w.pallet && nw < 390) {
        const [px, pz, pyaw] = w.pallet, g = this.terrainY ? this.terrainY(px, pz) : w.base;
        const pq = new THREE.Quaternion().setFromAxisAngle(_Y, pyaw), ex = new THREE.Vector3(1, 0, 0).applyQuaternion(pq), ez = new THREE.Vector3(0, 0, 1).applyQuaternion(pq);
        const at = (a, y, c, sx, sy, sz) => { P.set(px + ex.x * a * S + ez.x * c * S, g + y * S, pz + ex.z * a * S + ez.z * c * S); Sv.set(sx * S, sy * S, sz * S); return m.compose(P, pq, Sv); };
        for (const c of [-350, 0, 350]) this.wood.setMatrixAt(nw++, at(0, 50, c, 1200, 100, 100));          // bearers
        for (let a = -540; a <= 540; a += 135) this.wood.setMatrixAt(nw++, at(a, 111, 0, 100, 22, 800));     // top boards
        // what is left on this pallet, as a stack (a full one replaces an empty one)
        const left = palletStock(w, st).on, bl = w.kind === 'block', pg = PALLET[bl ? 'block' : 'brick'];
        const L = bl ? 600 : 250, Hh = bl ? 250 : 65, Tt = bl ? 300 : 120, na = pg.na, nc = pg.nc;
        for (let i = 0; i < left; i++) {
          const lay = Math.floor(i / (na * nc)), j = i % (na * nc), ia = j % na, ic = Math.floor(j / na);
          const a = (ia - (na - 1) / 2) * (L + 4), c = (ic - (nc - 1) / 2) * (Tt + 4), y = 122 + lay * (Hh + 2) + Hh / 2;
          at(a, y, c, L, Hh, Tt);
          if (bl && nb < this.max.block) { this.blocks.setMatrixAt(nb, m.compose(P, pq, Sv)); this.blocks.setColorAt(nb, aacTint(c3, hash(i * 13 + w.id))); gB.array.set(NO_GLUE, nb * 4); homeOf(P, pq, hash(i * 13 + w.id), hB.array, nb * 4); this.owner.blocks[nb++] = null; }
          else if (!bl && nk < this.max.brick) { const h = hash(i * 7 + w.id); this.bricks.geometry.attributes.aLayer.array[nk] = FACING[w.face]?.layer || 0; this.bricks.setMatrixAt(nk, m.compose(P, pq, Sv)); this.bricks.setColorAt(nk, brickTint(c3, h)); this.owner.bricks[nk++] = null; }
        }
      }
      // planned openings: an orange frame on both faces until the masonry is round them
      for (const o of this.marks ? [...st.opens, ...(this.liveOpening?.wall === w.id ? [this.liveOpening] : [])] : []) {
        const { r0, r1 } = openingRows(w, o), y0 = rowY(w, r0) - (r0 === 0 ? k.bed0 * S : 0), y1 = rowY(w, r1) - k.bed * S;
        const bar = 25 * S;
        for (const sg of [-1, 1]) {
          const fo = sg * (k.T / 2 + 3) * S;
          const at = (s0, s1, ya, yb) => {
            if (nf >= this.max.frame) return;
            const sc = (s0 + s1) / 2 * S;
            P.set(w.a[0] + ux * sc + nx * fo, (ya + yb) / 2, w.a[1] + uz * sc + nz * fo);
            Sv.set(Math.max(bar, (s1 - s0) * S), Math.max(bar, yb - ya), 4 * S);
            this.frames.setMatrixAt(nf, m.compose(P, q, Sv)); this.owner.frames[nf++] = o.id;
          };
          at(o.s0, o.s0, y0, y1); at(o.s1, o.s1, y0, y1); at(o.s0, o.s1, y1 - bar, y1);
          if (r0 > 0) at(o.s0, o.s1, y0, y0 + bar);
        }
      }
      // the cord stretched along the top of the course being laid
      if (w.id === this.focus && st.cur < st.n) {
        const cs = course(w, st.cur, st.walls, st.opens);
        const s0 = Math.min(...cs.map((x) => x.s0)), s1 = Math.max(...cs.map((x) => x.s1));
        const off = (k.T / 2 + 4) * S, y = rowY(w, st.cur) + k.H * S;
        const A = new THREE.Vector3(w.a[0] + ux * (s0 - 150) * S + nx * off, y, w.a[1] + uz * (s0 - 150) * S + nz * off);
        const B = new THREE.Vector3(w.a[0] + ux * (s1 + 150) * S + nx * off, y, w.a[1] + uz * (s1 + 150) * S + nz * off);
        this.cord.visible = true;
        this.cord.position.copy(A).add(B).multiplyScalar(0.5);
        this.cord.quaternion.setFromUnitVectors(_Y, B.clone().sub(A).normalize());
        this.cord.scale.set(0.0012 / MODEL_SCALE, A.distanceTo(B), 0.0012 / MODEL_SCALE);
      }
    }
    // free masonry: the units, the bed under each and a head joint only between neighbours
    for (const u of O.all('unit')) if (u.free) put(u, u.id);
    // (the joints worked out once for each state of the plot — not for each move of a unit in the hand)
    if (!this._mort || this._mort.v !== O.ver) this._mort = { v: O.ver, list: mortarOf(O.all('unit'), this.app ? (x, z) => castSpansAt(this.app, x, z) : null) };
    for (const j of this._mort.list) {
      if (nm >= this.max.mortar) break;
      P.set(j.x, j.y, j.z); Q.setFromAxisAngle(_Y, j.yaw); Sv.set(j.l, j.h, j.w);
      // (thin glue — the aerated blocks'; a head joint's box turned: its x across the joint, along the wall)
      if (Math.min(j.l, j.h, j.w) < 6 * S && ng < this.max.block * 2) { if (j.w < 6 * S) { Q.setFromAxisAngle(_Y, j.yaw + Math.PI / 2); Sv.set(j.w, j.h, j.l); } Sv.z += 1.6 * S; this.glue.setMatrixAt(ng++, m.compose(P, Q, Sv)); continue; }
      this.mortar.setMatrixAt(nm++, m.compose(P, Q, Sv));
    }
    // the formwork of the ring beams (and the one being set up): boards on edge along the
    // faces of the top course, studs every 600 mm outside
    // (a stripped belt's boards stacked where its record says — b.pile [x, z]: flat, six a layer, the longest at the bottom — the realist:
    // boards don't vanish, they go onto a stack by the site)
    for (const b of O.all('belt')) {
      // (a slab's edge boards off at a week: in their own stack, b.sidesPile; a ring beam's, an upstand's — all of them, b.pile)
      const pile = b.kind === 'slab' ? (b.sidesOff || b.stripAt != null || b.stripped ? b.sidesPile : null) : b.stripped ? b.pile : null;
      if (!pile || !this.terrain) continue;
      const n = Math.min(90, Math.max(6, Math.round(boardsOf(b).reduce((a, f) => a + Math.hypot(f[2] - f[0], f[3] - f[1]), 0) / S / 1000 * Math.ceil((b.H / S + 100) / 150) / 3))), [px, pz] = pile, g = Math.max(this.terrain.heightAt(px, pz - 1500 * S), this.terrain.heightAt(px, pz), this.terrain.heightAt(px, pz + 1500 * S)), bw = 150 * S, bt = 25 * S, L = 3000 * S;   // (boards by the run of the formwork / 3 m; on the highest ground under it — never sunk at an end)
      for (let k = 0; k < n && nw < this.max.wood - 40; k++) {
        const lay = Math.floor(k / 6), i = k % 6, y = g + bt / 2 + lay * bt + 40 * S;
        Q.setFromAxisAngle(_Y, 0.02 * Math.sin(k * 7.1)); this.wood.setMatrixAt(nw, m.compose(P.set(px + (i - 2.5) * (bw + 4 * S), y, pz), Q, Sv.set(bw, bt, L))); this.owner.wood[nw++] = b.id ?? null;
      }
      // (on three bearers 50 × 50)
      for (const dz of [-1100, 0, 1100]) { Q.identity(); this.wood.setMatrixAt(nw, m.compose(P.set(px, g + 20 * S, pz + dz * S), Q, Sv.set(6 * (bw + 4 * S) + 100 * S, 40 * S, 50 * S))); this.owner.wood[nw++] = b.id ?? null; }
      // (the curing film's boards-weights 1000 × 25 × 100: stacked four a layer beside the edge boards' stack)
      if (b.kind === 'slab' && b.cureOff > 0) for (let k = 0; k < b.cureOff && nw < this.max.wood - 4; k++) {
        const lay = Math.floor(k / 4), i = k % 4, x = px + 1400 * S + (i - 1.5) * 104 * S, z = pz + 700 * S, X0 = px + 1190 * S, Z0 = pz + 200 * S, gy = Math.max(...[[0, 0], [420, 0], [0, 1000], [420, 1000]].map(([a, c]) => this.terrain.heightAt(X0 + a * S, Z0 + c * S)));   // (the stack on one level: the highest of its corners)
        Q.setFromAxisAngle(_Y, 0.03 * Math.sin(k * 5.3)); this.wood.setMatrixAt(nw, m.compose(P.set(x, gy + 12.5 * S + lay * 25 * S, z), Q, Sv.set(100 * S, 25 * S, 1000 * S))); this.owner.wood[nw++] = b.id ?? null;
      }
    }
    // (a rounded corner's edge form — bent plywood, its template, studs, braces: meshes of their own, rebuilt with the boards)
    if (!this._arcG) { this._arcG = new THREE.Group(); this.group.add(this._arcG); }
    for (const c of [...this._arcG.children]) { c.geometry.dispose(); this._arcG.remove(c); }
    for (const b of [...O.all('belt'), ...(this.liveBelt ? [this.liveBelt] : [])]) {
      if (b.stripped) continue;
      if (b.kind === 'slab' && (b.sidesOff || b.stripAt != null)) continue;   // (a slab's edge boards off first — at a week, the props stay: the foreman)
      const th = BELT.board * S, over = (b.over ?? BELT.over) * S, h = over + b.H, yc = b.top - over + h / 2, yaw = Math.atan2(-b.u[1], b.u[0]);
      let seed = (b.id || 7) * 9301;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      // (a lintel's end against a block: no board across it, the side boards stop at it)
      const cl = b.lform?.closed || [false, false], c0 = cl[0] ? 1 : 0, c1 = cl[1] ? 1 : 0;
      // (formwork going up — this.reveal = { id, u }: board after board, face after face)
      const rv = this.reveal && b.id != null && this.reveal.id === b.id ? this.reveal.ub ?? this.reveal.u : 1, faces = rv < 1 ? inOrder(boardsOf(b)) : boardsOf(b);
      const lim = rv >= 1 ? Infinity : Math.max(rv > 0 ? 1 : 0, Math.floor(rv * faces.length * Math.ceil((over + b.H) / (150.4 * S))));   // (the first board up at once: the hammer has one to nail)
      let shown = 0;
      // (a terrace's upstand: the outer board laps down the slab's edge; a board over the slab stands on it — over 0, never in the concrete)
      const slabU = b.kind === 'upstand' ? O.get(b.slab) : null, slabP = slabU ? plan(slabU) : null;
      const onSlab = (s, t) => { if (!slabP) return false; const i = Math.floor(s / slabU.c), j = Math.floor(t / slabU.c); return i >= 0 && j >= 0 && i < slabU.ni && j < slabU.nj && !!slabP.mask[j * slabU.ni + i]; };
      let arcAcc = 300 * S;   // (along a rounded corner's arc: a brace every 600 of it)
      for (const [s0, t0, s1, t1, ns, nt] of faces) {
        if (shown >= lim) break;
        if (nw >= this.max.wood - 40 || nbb >= this.max.beltBoards - 4) break;
        if ((ns < 0 && cl[0]) || (ns > 0 && cl[1])) continue;
        // a rounded corner's edge (b.round — snapS put the ends on the arc): a board bent round it, drawn as its chords — each turned
        // along its chord, out from the arc's centre, a hair longer (no gaps on the outside); on the deck, a brace every 600 of the arc
        // with a block under its foot (the realist 384's brace: 250 up, 225 out)
        // (a rounded corner's chords: the bent plywood band below draws that edge)
        if (b.round && Math.abs(s1 - s0) > 1e-7 && Math.abs(t1 - t0) > 1e-7 && roundAt(b, (s0 + s1) / 2, (t0 + t1) / 2)) continue;
        // (a follow slab's free edge — the deck under it, no wall: the board stands ON the plywood, H + 10, braced to it (the realist 384);
        // over a wall it laps 100 down its face as ever)
        const onDeck = b.kind === 'slab' && b.follow && (() => { const D = deckOf(b), i = Math.floor(((s0 + s1) / 2 - ns * b.c * 0.5) / b.c), j = Math.floor(((t0 + t1) / 2 - nt * b.c * 0.5) / b.c); return i >= 0 && j >= 0 && i < b.ni && j < b.nj && !!D[j * b.ni + i]; })();
        const up = onDeck ? 10 * S : 0, ov = (slabU && onSlab((s0 + s1) / 2 + ns * slabU.c * 0.5, (t0 + t1) / 2 + nt * slabU.c * 0.5)) || onDeck ? 0 : over, hh0 = ov + b.H + up, yc0 = b.top - ov + hh0 / 2;
        const along = ns === 0, L = Math.hypot(s1 - s0, t1 - t0) + (along ? (2 - c0 - c1) : 2) * th;
        const cs = (s0 + s1) / 2 + ns * th / 2 + (along ? (c0 - c1) * th / 2 : 0), ct = (t0 + t1) / 2 + nt * th / 2, [x, z] = toWorld(b, cs, ct);
        Q.setFromAxisAngle(_Y, along ? yaw : yaw + Math.PI / 2);
        // boards 150 mm tall from the bottom up, the top one ripped to what is left
        const bh = 150 * S, aB = this.beltBoards.geometry.attributes.aBoard;
        for (let y0 = b.top - ov; y0 < b.top + b.H + up - 1e-5; y0 += bh + 0.4 * S) {
          if (shown++ >= lim) break;
          const hh = Math.min(bh, b.top + b.H + up - y0);
          this.beltBoards.setMatrixAt(nbb, m.compose(P.set(x, y0 + hh / 2, z), Q, Sv.set(L, hh, th)));
          aB.setXYZ(nbb, rnd(), Math.floor(rnd() * 8) / 8, (L * MODEL_SCALE) / 1.87);
          this.owner.beltBoards[nbb++] = b.id ?? null;
        }
        if (slabU && ov === 0 && nw < this.max.wood - 2) { const [fx, fz] = toWorld(b, cs + ns * (th + 25 * S), ct + nt * (th + 25 * S)); this.wood.setMatrixAt(nw, m.compose(P.set(fx, b.top + 20 * S, fz), Q, Sv.set(L, 40 * S, 50 * S))); this.owner.wood[nw++] = b.id ?? null; }
        const n = Math.max(1, Math.round(L / (600 * S)));
        // (on the deck — the realist 384-2: a cleat 50 × 50 along the board on the plywood, its axis 250 off the board's face, nailed down;
        // a brace 50 × 50 from the board 250 up (≥ 0,6 of it) down to the cleat, about 45°, ~300 long, every 600 and 100 in from the ends)
        const htB = 0.75 * (b.H + up), cleatO = th / 2 + htB + 25 * S;   // (the brace: 3/4 up the board, as far out — 45°; the cleat at its foot)
        if (onDeck && nw < this.max.wood - 2) {
          // (its length the edge's own, its ends with the plywood's — no further: at a corner the two crossed in the square (the realist 2026-12-12))
          const [fx, fz] = toWorld(b, (s0 + s1) / 2 + ns * (th / 2 + cleatO), (t0 + t1) / 2 + nt * (th / 2 + cleatO));
          this.wood.setMatrixAt(nw, m.compose(P.set(fx, b.top + 25 * S, fz), Q, Sv.set(Math.hypot(s1 - s0, t1 - t0) - 60 * S, 50 * S, 50 * S))); this.owner.wood[nw++] = b.id ?? null;
        }
        // (an end at an inside corner of the outline: no brace within 300 of it — it would go into the other edge's board (the realist 385))
        const P2 = b.kind === 'slab' ? plan(b) : null, inP = (s2, t2) => { const i = Math.floor(s2 / b.c), j = Math.floor(t2 / b.c); return !!P2 && i >= 0 && j >= 0 && i < b.ni && j < b.nj && !!P2.mask[j * b.ni + i]; };
        const conc = [[s0, t0, -1], [s1, t1, 1]].map(([es, et, sg]) => (along ? inP(es + sg * b.c / 2, et + nt * b.c / 2) : inP(es + ns * b.c / 2, et + sg * b.c / 2)));
        if (onDeck) for (let k = 0; k <= n && nw < this.max.wood - 2; k++) {
          const ht = htB, hz = htB, vt = ht, f = k / n - 0.5, ofs = th / 2 + hz / 2;   // (3/4 of the board up, as far out: 45°, its top under the board's — the realist 385)
          if ((conc[0] && (f + 0.5) * (L - 200 * S) + 100 * S < 300 * S) || (conc[1] && (0.5 - f) * (L - 200 * S) + 100 * S < 300 * S)) continue;
          const ss = cs + (along ? f * (L - 200 * S) : 0) + ns * ofs, tt = ct + (along ? 0 : f * (L - 200 * S)) + nt * ofs, [sx, sz] = toWorld(b, ss, tt);
          // (its top against the board, its foot out: tilted from the board's local z, whichever way that is to the outward normal)
          const th0 = along ? yaw : yaw + Math.PI / 2, [nx0, nz0] = toWorld(b, cs + ns, ct + nt), [cx0, cz0] = toWorld(b, cs, ct), out = Math.sin(th0) * (nx0 - cx0) + Math.cos(th0) * (nz0 - cz0), ph = Math.atan2(hz, vt);
          const Qk = Q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), out > 0 ? -ph : ph));
          this.wood.setMatrixAt(nw, m.compose(P.set(sx, b.top + ht / 2, sz), Qk, Sv.set(50 * S, Math.hypot(hz, vt), 50 * S))); this.owner.wood[nw++] = b.id ?? null;
        }
        for (let k = 0; k <= n && !b.lform && !onDeck; k++) {
          const f = k / n - 0.5, ss = cs + (along ? f * (L - 60 * S) : 0) + ns * (th / 2 + 20 * S), tt = ct + (along ? 0 : f * (L - 60 * S)) + nt * (th / 2 + 20 * S);
          const [sx, sz] = toWorld(b, ss, tt);
          this.wood.setMatrixAt(nw, m.compose(P.set(sx, yc0 + 15 * S, sz), Q, Sv.set(40 * S, hh0 + 30 * S, 40 * S))); this.owner.wood[nw++] = b.id ?? null;
        }
      }
      if (b.round && b.kind === 'slab' && rv >= 1) nw = this._arcForm(b, nw);
      // (an upstand's two boards tied over the top: a batten across every 500 mm, nailed to both — the realist)
      if (slabU && shown >= lim && rv >= 1) for (const [a0, a1, l, hw, par] of b.segs || []) {
        const n = Math.max(1, Math.round((a1 - a0) / (500 * S)));
        for (let k = 0; k <= n && nw < this.max.wood - 2; k++) {
          const a = a0 + (a1 - a0) * k / n, [x, z] = toWorld(b, par ? a : l, par ? l : a);
          Q.setFromAxisAngle(_Y, par ? yaw + Math.PI / 2 : yaw);
          this.wood.setMatrixAt(nw, m.compose(P.set(x, b.top + b.H + 20 * S, z), Q, Sv.set(2 * hw + 2 * th + 120 * S, 40 * S, 40 * S))); this.owner.wood[nw++] = b.id ?? null;
        }
      }
    }
    // a terrace upstand's overflow: a grey PVC pipe Ø110 through it, 30 over the membrane (≈ 280 over the slab), 150 out of its face
    for (const c of [...this.spouts.children]) { c.geometry.dispose(); this.spouts.remove(c); }
    for (const b of O.all('belt')) {
      if (b.kind !== 'upstand' || !b.spout || typeof b.spout !== 'object' || Array.isArray(b.spout)) continue;
      // (set in the formwork before the concrete: from the inner face, flush, square to the face, 300 out past the concrete)
      const { x, z, nx, nz, w, y } = b.spout, len = w + 300 * S, cx = x + nx * (300 * S - w) / 2, cz = z + nz * (300 * S - w) / 2;
      const g = new THREE.CylinderGeometry(55 * S, 55 * S, len, 20, 1, true);
      g.rotateZ(Math.PI / 2); g.rotateY(-Math.atan2(nz, nx)); g.translate(cx, b.top + y, cz);
      const mpvc = this._pvc || (this._pvc = new THREE.MeshStandardMaterial({ color: 0x8d9093, roughness: 0.55, side: THREE.DoubleSide }));
      const mesh = new THREE.Mesh(g, mpvc); mesh.castShadow = true; this.spouts.add(mesh);
    }
    // a slab's curing film taken off (b.cureOff — its boards' count): rolled back up as it came off — a squashed, crumpled roll 1,5 m
    // × Ø250, milky and dirty with the laitance — on the ground by the edge boards' stack, its boards-weights stacked beside it (the
    // realist: off the slab before the next layers; as many boards as held it down)
    for (const b of O.all('belt')) {
      if (b.kind !== 'slab' || !(b.cureOff > 0) || !b.sidesPile || !this.terrain) continue;
      const [px, pz] = b.sidesPile, x = px + 1250 * S, z = pz - 700 * S, gy = this.terrain.heightAt(x, z);   // (inside the stack's place in the yard: YARD.boardsCure)
      const R = 190 * S, g = new THREE.CylinderGeometry(R, R, 1500 * S, 18, 8); g.rotateZ(Math.PI / 2);   // (Ø380: crumpled loose, 5–10 × its own volume — the realist)
      { const q = g.attributes.position; let sd = 11; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5);
        for (let i = 0; i < q.count; i++) { const r = 1 + rn() * 0.3; q.setY(i, q.getY(i) * 0.55 * r); q.setZ(i, q.getZ(i) * r); q.setX(i, q.getX(i) * (1 + rn() * 0.04)); } }
      g.computeVertexNormals(); g.rotateY(0.35); g.translate(x, gy + R * 0.55, z);
      const mf = this._cureM || (this._cureM = new THREE.MeshStandardMaterial({ color: 0xa9adad, roughness: 0.6, envMapIntensity: 0.4, normalMap: new THREE.TextureLoader().load("assets/textures/film_nor.jpg"), normalScale: new THREE.Vector2(2.4, 2.4) }));
      const mesh = new THREE.Mesh(g, mf); mesh.castShadow = true; this.spouts.add(mesh);
    }
    // the studs: from 40 mm over the bottom of the beam to 200 mm over its top (150 the wall
    // plate, 50 for the washer and the nut); a hook at the foot; the nut once the plate is on
    let ns = 0;
    const plated = this.objects.all('proof').filter((r) => r.done?.plate);
    for (const b of O.all('belt')) {
      if (!b.studs?.length) continue;
      const yTop = b.top + b.H, nut = plated.some((r) => Math.abs(r.y0 - yTop) < 40 * S), r6 = 6 * S;
      for (const [s, t] of b.studs) {
        if (ns >= this.max.studs - 4) break;
        const [x, z] = toWorld(b, s, t), y0 = b.top + 40 * S, y1 = yTop + 200 * S;
        Q.identity();
        this.studs.setMatrixAt(ns++, m.compose(P.set(x, (y0 + y1) / 2, z), Q, Sv.set(r6, y1 - y0, r6)));
        Q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
        this.studs.setMatrixAt(ns++, m.compose(P.set(x + 30 * S * b.u[0], y0, z + 30 * S * b.u[1]), Q.premultiply(new THREE.Quaternion().setFromAxisAngle(_Y, Math.atan2(-b.u[1], b.u[0]))), Sv.set(r6, 60 * S, r6)));
        if (nut) {
          const yp = yTop + 150 * S; Q.identity();
          this.studs.setMatrixAt(ns++, m.compose(P.set(x, yp + 2 * S, z), Q, Sv.set(25 * S, 4 * S, 25 * S)));   // the washer
          this.studs.setMatrixAt(ns++, m.compose(P.set(x, yp + 14 * S, z), Q, Sv.set(11 * S, 18 * S, 11 * S)));   // the nut
        }
      }
    }
    this.studs.count = ns; this.studs.instanceMatrix.needsUpdate = true; this.studs.computeBoundingSphere();
    // a lintel cast in place: under it over the opening the deck (plywood), the beams across
    // and the posts down to the floor; clamps (studs) round the side boards
    for (const b of [...O.all('belt'), ...(this.liveBelt ? [this.liveBelt] : [])]) {
      if (!b.lform || b.stripped || nw >= this.max.wood - 30) continue;
      const { g0, g1, floor } = b.lform, Wc = b.nj * b.c, th = BELT.board * S, yaw = Math.atan2(-b.u[1], b.u[0]), dk = 21 * S;
      const at = (s, t, y, sx, sy, sz, rot = 0) => { const [x, z] = toWorld(b, s, t); Q.setFromAxisAngle(_Y, yaw + rot); this.wood.setMatrixAt(nw, m.compose(P.set(x, y, z), Q, Sv.set(sx, sy, sz))); this.owner.wood[nw++] = b.id ?? null; };
      at((g0 + g1) / 2, Wc / 2, b.top - dk / 2, g1 - g0, dk, Wc + 2 * th);
      const span = g1 - g0, nb = span > 1300 * S ? Math.ceil(span / (900 * S)) + 1 : 2, by = b.top - dk - 50 * S;
      for (let k = 0; k < nb; k++) {
        const s = g0 + 80 * S + (span - 160 * S) * k / (nb - 1);
        at(s, Wc / 2, by, 50 * S, 100 * S, Wc + 2 * th + 160 * S);
        const ph = by - 50 * S - floor;
        if (ph > 0.002) at(s, Wc / 2, floor + ph / 2, 100 * S, ph, 100 * S);
      }
      // the clamps round the boards every 500 mm
      // (over the boards' tops — never through the concrete and the cage: the realist)
      for (let s = 150 * S; s < b.ni * b.c - 100 * S; s += 500 * S) at(s, Wc / 2, b.top + b.H + 40 * S, 40 * S, 40 * S, Wc + 2 * th + 80 * S);
    }
    // a ring beam's spans (a beam between pillars / a pillar and a wall, over an opening): under each
    // the deck of plywood at the beam's bottom, the side boards down to it, beams across every 600 mm
    // and props down to what is under it (the slab, a sill) — until the formwork comes off
    for (const b of [...O.all('belt'), ...(this.liveBelt ? [this.liveBelt] : [])]) {
      if (!b.spans || b.stripped || b.lform) continue;
      const yaw = Math.atan2(-b.u[1], b.u[0]), th = BELT.board * S, dk = 21 * S, c = b.c;
      const at = (s, t, y, sx, sy, sz) => { if (nw >= this.max.wood) return; const [x, z] = toWorld(b, s, t); Q.setFromAxisAngle(_Y, yaw); this.wood.setMatrixAt(nw, m.compose(P.set(x, y, z), Q, Sv.set(sx, sy, sz))); this.owner.wood[nw++] = b.id ?? null; };
      for (const [i0, j0, i1, j1, drop, floor] of b.spans) {
        const sA = i0 * c, sB = i1 * c, tA = j0 * c, tB = j1 * c, par = sB - sA >= tB - tA, bot = b.top - drop * S, over = BELT.over * S;
        const L = par ? sB - sA : tB - tA, W = par ? tB - tA : sB - sA;
        // (in the beam's own terms: al along the span, ac across)
        const pt = (al, ac) => (par ? [sA + al, (tA + tB) / 2 + ac] : [(sA + sB) / 2 + ac, tA + al]);
        const box = (al, ac, y, l, h, w) => { const [s2, t2] = pt(al, ac); at(s2, t2, y, par ? l : w, h, par ? w : l); };
        box(L / 2, 0, bot - dk / 2, L, dk, W + 2 * th);   // the deck
        if (drop > 0) for (const sg of [-1, 1]) box(L / 2, sg * (W / 2 + th / 2), (bot - dk + b.top - over) / 2, L, b.top - over - bot + dk, th);   // the side boards down to it
        const n = Math.max(2, Math.ceil(L / (600 * S)) + 1), by = bot - dk - 50 * S;
        for (let k = 0; k < n; k++) {
          const al = 80 * S + (L - 160 * S) * k / (n - 1);
          box(al, 0, by, 50 * S, 100 * S, W + 2 * th + 160 * S);   // a beam across
          const ph = by - 50 * S - floor;
          if (ph > 0.002 && (k % 2 === 0 || k === n - 1)) box(al, 0, floor + ph / 2, 80 * S, ph, 80 * S);   // a prop under every other one (≈ 1,2 m)
        }
      }
    }
    // the pallets bought (the budget): the wooden pallet, what is left on it stacked as it came
    this._stockIds = new Set(); const P3 = new THREE.Vector3();
    for (const s of O.all('stock')) {
      this._stockIds.add(s.id);
      const P = PALLETS[s.kind]; if (!P) continue;
      const g = (this.terrainY ? this.terrainY(s.x, s.z) : 0) + (s.lift || 0) * S, pq = new THREE.Quaternion().setFromAxisAngle(_Y, s.yaw || 0), ex = new THREE.Vector3(1, 0, 0).applyQuaternion(pq), ez = new THREE.Vector3(0, 0, 1).applyQuaternion(pq);
      const pl = (a, y, c, sx, sy, sz) => { P3.set(s.x + ex.x * a * S + ez.x * c * S, g + y * S, s.z + ex.z * a * S + ez.z * c * S); Sv.set(sx * S, sy * S, sz * S); return m.compose(P3, pq, Sv); };
      const pw = P.na * (P.L + 4) + 40, pd = P.nc * (P.T + 4) + 40;
      // (empty ones may be stacked: e pallets one on another, each a little askew)
      for (let lv = 0; lv < (s.e || 1); lv++) {
        const y0 = lv * 122, sk = lv ? (Math.floor(hash(s.id * 31 + lv) * 7) - 3) * 4 : 0;
        for (const c of [-pd / 2 + 50, 0, pd / 2 - 50]) if (nw < this.max.wood) { this.wood.setMatrixAt(nw, pl(sk, y0 + 50, c + sk / 2, pw, 100, 100)); this.owner.wood[nw++] = s.id; }
        for (let a = -pw / 2 + 50; a <= pw / 2 - 49; a += (pw - 100) / 7) if (nw < this.max.wood) { this.wood.setMatrixAt(nw, pl(a + sk, y0 + 111, sk / 2, 100, 22, pd)); this.owner.wood[nw++] = s.id; }
      }
      const per = P.na * P.nc;
      for (let i = 0; i < s.n; i++) {
        const lay = Math.floor(i / per), j = i % per, ia = j % P.na, ic = Math.floor(j / P.na);
        const a = (ia - (P.na - 1) / 2) * (P.L + 4), c = (ic - (P.nc - 1) / 2) * (P.T + 4), y = 122 + lay * (P.H + 2) + P.H / 2;
        pl(a, y, c, P.L, P.H, P.T);
        put({ p: P3.toArray(), q: pq.toArray(), s: Sv.toArray(), kind: s.kind, row: lay, i: j, off: 0 }, s.id);
      }
    }
    if (this.terrain) this.slabForm.build([...O.all('belt'), ...(this.liveBelt ? [this.liveBelt] : [])], floorUnder(this.terrain, O.all('belt')), this.clock ?? 0, this.terrain, this.reveal);
    if (!walls.some((w) => w.id === this.focus)) this.cord.visible = false;
    if (this.live) put(this.live, null);
    this.hlMesh.visible = !!this.hl;
    { const L = this.hlMany || [], G = this.hlMore;
      while (G.children.length < L.length) { const o = new THREE.Mesh(this._hlBox, this.hlMesh.material.clone()); o.renderOrder = 5; G.add(o); }
      G.children.forEach((o, k) => { const h = L[k]; o.visible = !!h; if (!h) return; o.position.fromArray(h.p); o.quaternion.fromArray(h.q); o.scale.fromArray(h.s).multiplyScalar(1.03); o.material.color.setHex(h.ok ? 0x35d06a : 0xe8402a); }); }
    if (this.hl) {
      this.hlMesh.position.fromArray(this.hl.p); this.hlMesh.quaternion.fromArray(this.hl.q);
      this.hlMesh.scale.fromArray(this.hl.s).multiplyScalar(1.03);
      this.hlMesh.material.color.setHex(this.hl.ok ? 0x35d06a : 0xe8402a);
    }
    this.blocks.count = nb; this.bricks.count = nk; this.cinders.count = ncb; this.mortar.count = nm; this.glue.count = ng; this.lintels.count = nl; this.frames.count = nf; this.wood.count = nw; this.ublocks.count = nu; this.beltBoards.count = nbb; this.beltBoards.geometry.attributes.aBoard.needsUpdate = true;
    for (const im of [this.blocks, this.bricks, this.cinders, this.mortar, this.glue, this.lintels, this.frames, this.wood, this.ublocks, this.beltBoards]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    if (!late || pouring) this._buildFill(); else this.fillDirty = true;
    for (const im of [this.blocks, this.bricks, this.cinders]) if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.bricks.geometry.attributes.aSkin.needsUpdate = true; this.bricks.geometry.attributes.aLayer.needsUpdate = true;
  }

  // the concrete in the U-block channels: a surface over the levels of each block (UN
  // samples, joined to the next block of the run), a little higher at the walls (it
  // clings), end caps where the run ends; fresh — dark and wet, set — light
  _buildFill() {
    this.fillDirty = false;
    const us = this.objects.all('unit').filter((u) => u.kind === 'ublock');
    const lvOf = (u) => this.fillLive?.get(u.id) ?? levels(u), smOf = (u) => this.fillLiveSm?.get(u.id) ?? worked(u);
    const pos = [], col = [], idx = [], own = [], pt = [], ws = [];
    const m = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), Sv = new THREE.Vector3(), v = new THREE.Vector3();
    const info = us.map((u) => { const yaw = 2 * Math.atan2(u.q[1], u.q[3]); return { u, lv: lvOf(u), ux: Math.cos(yaw), uz: -Math.sin(yaw) }; });
    // the neighbour's level at the shared end (or null)
    // the ends of the channels: joined end to end, or into a corner block's side
    const LK = uLinks(us), byId = new Map(info.map((a) => [a.u.id, a])), ends = new Map(), cutsOf = LK.cuts;
    for (const [i, fa, j, fb] of LK.links) {
      const A = LK.boxes[i].u, B = LK.boxes[j].u, corner = LK.cuts.get(A.id)?.length && Math.abs(Math.cos(LK.boxes[i].yaw - LK.boxes[j].yaw)) < 0.05;
      if (corner) ends.set(`${B.id}:${fb === 0 ? -1 : 1}`, { id: A.id, f: fa, corner: true });
      else { ends.set(`${A.id}:${fa === 0 ? -1 : 1}`, { id: B.id, f: fb }); ends.set(`${B.id}:${fb === 0 ? -1 : 1}`, { id: A.id, f: fa }); }
    }
    const endOf = (a, sg) => {
      const e = ends.get(`${a.u.id}:${sg}`), o = e && byId.get(e.id);
      if (o) return o.lv[e.f];
      for (const b of info) {
        if (b === a || Math.abs(b.u.p[1] - a.u.p[1]) > 0.0008) continue;
        const dx = b.u.p[0] - a.u.p[0], dz = b.u.p[2] - a.u.p[2], al = (dx * a.ux + dz * a.uz) * sg, sd = -dx * a.uz + dz * a.ux;
        if (Math.abs(sd) > 0.0008 || Math.abs(al - (a.u.s[0] + b.u.s[0]) / 2) > 0.0015) continue;
        // which end of b touches: the one facing a
        const same = b.ux * a.ux + b.uz * a.uz > 0;
        return (sg > 0) === same ? b.lv[0] : b.lv[UN - 1];
      }
      return null;
    };
    const fl = 60 / 250 - 0.5, hy = (h) => fl + Math.max(0, h) / 250, zs = [-0.25, -0.15, 0, 0.15, 0.25], lift = [1.5, 0.4, 0, 0.4, 1.5];
    for (const a of info) {
      const lv = a.lv;
      if (!lv.some((h) => h > 0.3)) continue;
      const u = a.u;
      P.fromArray(u.p); Q.fromArray(u.q); Sv.fromArray(u.s); m.compose(P, Q, Sv);
      // (the colour comes from the concrete shader, by the time it was poured; set = long ago)
      const c = [1, 1, 1], tp = u.set ? -1e6 : Math.max(u.wetT ?? -1e9, u.pourT ?? -1e9, u.castT ?? -1e9) > -1e9 ? Math.max(u.wetT ?? -1e9, u.pourT ?? -1e9, u.castT ?? -1e9) : 1e9;
      const nL = endOf(a, -1), nR = endOf(a, 1);
      // the stations along: the two ends and the cell centres
      const sm = smOf(u);
      const st = [[-0.5, nL != null ? (lv[0] + nL) / 2 : lv[0], sm[0]]];
      for (let i = 0; i < UN; i++) st.push([-0.5 + (i + 0.5) / UN, lv[i], sm[i]]);
      st.push([0.5, nR != null ? (lv[UN - 1] + nR) / 2 : lv[UN - 1], sm[UN - 1]]);
      // a corner block: the concrete stops at its closed end
      const cutHere = cutsOf.get(u.id);
      if (cutHere) for (const e of new Set(cutHere.map((c) => Math.sign(c.at) || 1))) {
        const lim = 0.5 - 0.125, keep = st.filter(([x]) => x * e < lim - 1e-6), last = e > 0 ? keep.at(-1) : keep[0];
        const cap = [e * lim, last[1], last[2]];
        st.length = 0; st.push(...(e > 0 ? [...keep, cap] : [cap, ...keep]));
      }
      // into a corner block: on through its cut side wall into its channel
      const cL = ends.get(`${u.id}:-1`)?.corner, cR = ends.get(`${u.id}:1`)?.corner;
      if (cL) st.unshift([-0.5 - 140 / (Sv.x / S), st[0][1], st[0][2]]);
      if (cR) st.push([0.5 + 140 / (Sv.x / S), st.at(-1)[1], st.at(-1)[2]]);
      const o = pos.length / 3, mh = Sv.y;
      for (const [x, h, w] of st) for (let k = 0; k < zs.length; k++) {
        // (worked concrete is flat to the walls: the meniscus goes)
        v.set(x, hy(h + (h > 0.3 ? lift[k] * (1 - 0.8 * w) : 0)), zs[k]).applyMatrix4(m);
        pos.push(v.x, v.y, v.z); col.push(...c); pt.push(tp); ws.push(w);
      }
      const W = zs.length;
      for (let i = 0; i + 1 < st.length; i++) for (let k = 0; k + 1 < W; k++) {
        const p0 = o + i * W + k, p1 = p0 + 1, p2 = p0 + W, p3 = p2 + 1;
        idx.push(p0, p1, p2, p1, p3, p2); own.push(u.id, u.id);
      }
      // end caps where the run ends (the open end of the channel)
      for (const [x, h, open, flip] of [[st[0][0], st[0][1], nL == null, true], [st.at(-1)[0], st.at(-1)[1], nR == null, false]]) {
        if (!open || h < 0.3) continue;
        const b = pos.length / 3;
        for (const [y, z] of [[hy(0), -0.25], [hy(0), 0.25], [hy(h), -0.25], [hy(h), 0.25]]) { v.set(x, y, z).applyMatrix4(m); pos.push(v.x, v.y, v.z); col.push(...c.map((q) => q * 0.85)); pt.push(tp); ws.push(0.3); }
        if (flip) idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); else idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        own.push(u.id, u.id);
      }
      void mh;
    }
    // the ring beams: a surface over the cells (the corners: the mean of the cells round
    // them), its sides down to the masonry where the plan ends (seen once stripped)
    const arcSide = [];   // (a rounded corner's face: its vertices' normals along the radius — smooth, not a face a chord: the realist 385)
    for (const b of this.objects.all('belt')) {
      const live = this.beltLive?.get(b.id), lv = live?.lv ?? b.lv, sw = live?.sm ?? b.sm ?? [];
      if (!lv.some((h) => h > 0.3)) continue;
      const P = plan(b), { ni, nj, c } = b, tw = Math.max(b.wetT ?? -1e9, b.pourT ?? -1e9, b.castT ?? -1e9), tp = b.set ? -1e6 : tw > -1e9 ? tw : 1e9;
      const vh = new Map(), vs = new Map();
      const corner = (i, j) => {
        const key = j * (ni + 1) + i;
        if (!vh.has(key)) {
          let sh = 0, ss = 0, n = 0;
          for (const [a, d] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) { if (a < 0 || d < 0 || a >= ni || d >= nj) continue; const k = P.index[d * ni + a]; if (k >= 0) { sh += lv[k]; ss += sw[k] ?? 0.3; n++; } }
          vh.set(key, n ? sh / n : 0); vs.set(key, n ? ss / n : 0.3);
        }
        return key;
      };
      const vert = (i, j, hmm) => { const key = corner(i, j), [x, z] = toWorld(b, ...snapS(b, i * c, j * c)); pos.push(x, b.top + (hmm ?? vh.get(key)) * S, z); col.push(1, 1, 1); pt.push(tp); ws.push(vs.get(key)); return pos.length / 3 - 1; };
      // (a span's cells: the beam's bottom lower by its drop)
      const dropAt = (i, j) => { for (const [i0, j0, i1, j1, dr] of b.spans || []) if (i >= i0 && i < i1 && j >= j0 && j < j1) return dr; return 0; };
      P.cells.forEach(([i, j], k) => {
        if (lv[k] <= 0.3) return;
        const a = vert(i, j), b2 = vert(i + 1, j), c2 = vert(i + 1, j + 1), d = vert(i, j + 1), dr = -dropAt(i, j);
        idx.push(a, d, b2, b2, d, c2); own.push(b.id, b.id);
        // its underside (seen over an opening it spans)
        { const a0 = vert(i, j, dr), b0 = vert(i + 1, j, dr), c0 = vert(i + 1, j + 1, dr), d0 = vert(i, j + 1, dr); idx.push(a0, b0, d0, b0, c0, d0); own.push(b.id, b.id); }
        // the sides where the ring ends — and where a span's deeper beam meets its support
        const nbIJ = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]];
        [[P.nb[k][0], [i + 1, j], [i + 1, j + 1]], [P.nb[k][1], [i, j + 1], [i, j]], [P.nb[k][2], [i + 1, j + 1], [i, j + 1]], [P.nb[k][3], [i, j], [i + 1, j]]].forEach(([q, e0, e1], n) => {
          if (q < 0) { const t0 = vert(...e0), t1 = vert(...e1), b0 = vert(...e0, dr), b1 = vert(...e1, dr); idx.push(t0, b0, t1, t1, b0, b1); own.push(b.id, b.id); if (b.round) arcSide.push([b, t0, t1, b0, b1]); return; }
          const dn = -dropAt(...nbIJ[n]);
          if (dn > dr + 1) { const t0 = vert(...e0, dn), t1 = vert(...e1, dn), b0 = vert(...e0, dr), b1 = vert(...e1, dr); idx.push(t0, b0, t1, t1, b0, b1); own.push(b.id, b.id); }
        });
      });
    }
    // the blind area's concrete: over the gravel, its surface at the levels of the cells, its
    // sides down at the edge (seen once the boards are off)
    for (const r of this.objects.all('blind')) {
      const live = this.blindLive?.get(r.id), lv = live?.lv ?? concLevels(r), sw = live?.sm ?? r.sm ?? [];
      if (!lv.some((h) => h > 0.3)) continue;
      const P = blindPlan(r), CL = cellList(P), C = P.C, tw = Math.max(r.wetT ?? -1e9, r.pourT ?? -1e9, r.castT ?? -1e9), tp = r.set ? -1e6 : tw > -1e9 ? tw : 1e9;
      const vh = new Map();
      const corner = (i, j) => {
        const key = j * (P.ni + 1) + i;
        if (!vh.has(key)) {
          let sh = 0, ss = 0, n = 0;
          for (const [a, d] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) { if (a < 0 || d < 0 || a >= P.ni || d >= P.nj) continue; const q = CL.index.get(d * P.ni + a); if (q === undefined) continue; sh += lv[q]; ss += sw[q] ?? 0.3; n++; }   // (its front runs out thin over the gravel)
          vh.set(key, [n ? sh / n : 0, n ? ss / n : 0.3]);
        }
        return vh.get(key);
      };
      const vert = (i, j, flat) => { const [h, w] = corner(i, j), [x, z] = P.W2(P.A0 + i * C, P.D0 + j * C); pos.push(x, gravTop(r, x, z) + (flat ? -2 : h) * S, z); col.push(1, 1, 1); pt.push(tp); ws.push(w); return pos.length / 3 - 1; };
      CL.keys.forEach((k, n) => {
        if (!(lv[n] > 0.3) && !CL.nb[n].some((q) => q >= 0 && lv[q] > 0.3)) return;
        const c = P.cells.get(k), a = vert(c.i, c.j), b2 = vert(c.i + 1, c.j), c2 = vert(c.i + 1, c.j + 1), d = vert(c.i, c.j + 1);
        idx.push(a, c2, b2, a, d, c2); own.push(r.id, r.id);
        for (const [q, e0, e1] of [[CL.nb[n][0], [c.i + 1, c.j + 1], [c.i + 1, c.j]], [CL.nb[n][1], [c.i, c.j], [c.i, c.j + 1]], [CL.nb[n][2], [c.i, c.j + 1], [c.i + 1, c.j + 1]], [CL.nb[n][3], [c.i + 1, c.j], [c.i, c.j]]]) {
          if (q >= 0 || !(lv[n] > 0.3)) continue;   // (sides only at the boards and the walls)
          const t0 = vert(...e0), t1 = vert(...e1), b0 = vert(...e0, true), b1 = vert(...e1, true);
          idx.push(t0, b0, t1, t1, b0, b1); own.push(r.id, r.id);
        }
      });
    }
    // the capitals: a slab carried by its cantilevers all round on one or two columns is thickened over each
    // (the realist: a 3,5 m cantilever at 350 does not pass L/d ≤ 8 — the depth at the support 350 + SLAB.cap);
    // a flared head cast with the slab, 45° from the column's face, as the slab's concrete gets in
    for (const b of this.objects.all('belt')) {
      if (!b.cants || !(b.fill > 0.3)) continue;
      const tw = Math.max(b.wetT ?? -1e9, b.pourT ?? -1e9, b.castT ?? -1e9), tp = tw > -1e9 ? tw : 1e9;
      for (const c of this.objects.all('column')) {
        if (!castDone(c) || Math.abs(colTop(c) - b.top) > MM(30)) continue;
        const sec = secOf(c), [cx, cz] = axisAt(c, colTop(c)), r0 = MM(sec.a / 2), h = MM(SLAB.cap) * Math.min(1, b.fill), r1 = r0 + h, y1 = b.top + MM(2), y0 = y1 - h;
        const n = sec.round ? 32 : 4, o = pos.length / 3, ang = (k) => (sec.round ? k / n * Math.PI * 2 : Math.PI / 4 + k / n * Math.PI * 2), R = (rr) => (sec.round ? rr : rr * Math.SQRT2);
        for (let k = 0; k <= n; k++) for (const [rr, y] of [[r0, y0], [r1, y1]]) { pos.push(cx + Math.cos(ang(k)) * R(rr), y, cz + Math.sin(ang(k)) * R(rr)); col.push(0.96, 0.96, 0.96); pt.push(tp); ws.push(0.3); }
        for (let k = 0; k < n; k++) { const a0 = o + k * 2, a1 = a0 + 2; idx.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1); own.push(b.id, b.id); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aPour', new THREE.Float32BufferAttribute(pt, 1));
    g.setAttribute('aSm', new THREE.Float32BufferAttribute(ws, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (arcSide.length) {
      const N = g.attributes.normal;
      for (const [b, ...vs] of arcSide) for (const v of vs) {
        const x = pos[v * 3], z = pos[v * 3 + 2], [ps, pt] = toFrame(b, x, z), Z = roundAt(b, ps, pt, 0.1 / MODEL_SCALE, 1e-9);
        if (!Z || Math.abs(Math.hypot(ps - Z[0], pt - Z[1]) - Z[2]) > 3e-4) continue;
        const [cx, cz] = toWorld(b, Z[0], Z[1]), l = Math.hypot(x - cx, z - cz), sg = Math.sign(N.getX(v) * (x - cx) + N.getZ(v) * (z - cz)) || 1; N.setXYZ(v, sg * (x - cx) / l, 0, sg * (z - cz) / l);   // (the way the face's own normal points — its winding)
      }
      N.needsUpdate = true;
    }
    this.fill.geometry.dispose();
    this.fill.geometry = g;
    this.fill.visible = idx.length > 0;
    this.owner.fill = own;
  }

  // the windows: built once for their opening (rebuilt when it changes)
  _buildWindows() {
    const recs = [...this.objects.all('window'), ...(this.liveWin ? [{ id: 'live', ...this.liveWin }] : [])], seen = new Set();
    for (const r of recs) {
      const key = `${r.key}:${r.w}:${r.h}:${r.t}:${r.col || 'white'}:${r.corner ? JSON.stringify(r.corner) : ''}:${r.recess ? 'r' : ''}:${r.frame ? JSON.stringify(r.frame) : ''}:${r.joint || ''}${r.conn ? 'c' : ''}${r.low ? 'l' : ''}${r.slide ? 's' : ''}:${kitsLoaded()}`;   // (built anew when the models have come)
      let e = this._win.get(r.id);
      if (!e || e.key !== key) {
        if (e) { this.windows.remove(e.group); e.group.traverse((o) => o.geometry?.dispose()); }
        const g = r.corner ? buildCorner(r.corner, r.h, r.col || 'anth') : (isDoor(r.key) ? buildDoor(r.key, r.w, r.h, r.t, r.col || 'white') : buildWindow(r.key, r.w, r.h, r.t, r.col || 'white', { recess: r.recess, frame: r.frame, joint: r.joint, conn: r.conn, floor: r.low, slide: r.slide }));
        g.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id === 'live' ? null : r.id; });
        this.windows.add(g);
        this._win.set(r.id, (e = { key, group: g }));
      }
      if (r.corner) {
        // (the corner's own basis: along leg A, up, along leg B; in the model's scale)
        const c = r.corner, S = 1 / 1000 / MODEL_SCALE;
        e.group.matrix.makeBasis(new THREE.Vector3(c.dA[0] * S, 0, c.dA[1] * S), new THREE.Vector3(0, S, 0), new THREE.Vector3(c.dB[0] * S, 0, c.dB[1] * S)).setPosition(c.O[0], r.y, c.O[1]);
        e.group.matrixWorldNeedsUpdate = true;
      } else { e.group.position.set(r.x, r.y, r.z); e.group.rotation.set(0, r.yaw, 0); }
      seen.add(r.id);
    }
    for (const [id, e] of [...this._win]) if (!seen.has(id)) { this.windows.remove(e.group); e.group.traverse((o) => o.geometry?.dispose()); this._win.delete(id); }
  }

  // a lift's cabin sent on: up a stop, from the top down to the ground (its ride takes rideTime)
  // a piece of spread mortar: from `at` (the middle of its start edge, on what it lies on) `len` along dir (unit, level),
  // `wid` across, `h` thick — rough, thicker than the joint, the trowel's furrow down its middle, ragged edges.
  // → { grow(u): how much of it the trowel has laid, mesh }
  addSpread(at, dir, len, wid, h) {
    // (its lumps by where it lies, not by the piece: the pieces of one bed meet without a step a brick apart)
    const NX = 9, NZ = 5, pos = [], idx = [], K = 1 / MM(1), wob = (x, z, a, b) => Math.sin((x * a + z * b) * K);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const u = i / (NX - 1), w = j / (NZ - 1) - 0.5, edge = j === 0 || j === NZ - 1;
      const wx = at.x + dir.x * u * len, wz = at.z + dir.z * u * len, n1 = wob(wx, wz, 0.071, 0.093), n2 = wob(wx + w * wid, wz, 0.19, 0.23);
      // (its edge a little in from the face under it, ragged; thick, rough, the trowel's furrow down its middle)
      const z = w * wid * (edge ? 0.9 + 0.05 * n1 : 1), y = edge ? h * 0.25 : h * (0.95 + 0.1 * n1 + 0.08 * n2) - h * 0.4 * Math.exp(-((w / 0.16) ** 2));
      pos.push(u * len, y, z);
    }
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i; idx.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1); }
    // (its sides down to what it lies on, its two ends closed)
    const base = pos.length / 3;
    for (const j of [0, NZ - 1]) for (let i = 0; i < NX; i++) pos.push(i / (NX - 1) * len, 0, (j ? 0.5 : -0.5) * wid * 0.92);
    for (let i = 0; i < NX - 1; i++) { idx.push(i, i + 1, base + i, i + 1, base + i + 1, base + i); const a = (NZ - 1) * NX + i, b = base + NX + i; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g0 = pos.length / 3; pos.push(0, 0, 0, len, 0, 0);
    for (let j = 0; j < NZ - 1; j++) { idx.push(j * NX, (j + 1) * NX, g0); idx.push(j * NX + NX - 1, (j + 1) * NX + NX - 1, g0 + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.spreadMat); mesh.receiveShadow = mesh.castShadow = true; mesh.frustumCulled = false;
    mesh.position.copy(at); mesh.rotation.y = Math.atan2(-dir.z, dir.x); mesh.scale.x = 1e-4; mesh.visible = false;
    this.spreadG.add(mesh); this.dirty = true;
    return { mesh, grow: (u) => { mesh.visible = u > 0.001; mesh.scale.x = Math.max(1e-4, u); } };
  }
  clearSpread() { for (const m of [...this.spreadG.children]) { m.geometry.dispose(); this.spreadG.remove(m); } }
  takeSpread(it) { if (it?.mesh.parent) { it.mesh.geometry.dispose(); this.spreadG.remove(it.mesh); } }
  // the board a formwork going up (this.reveal) has just put up at u — for the film's hammer, worked out at once from the same
  // order the boards go up in (read off the drawn frame it lagged a frame: metres, where the next face starts elsewhere)
  // the formwork's faces in the order they go up (closed lintel ends out): [{ x0, z0, x1, z1, ox, oz, y }] — the bottom board's line on
  // its outer side, its outward step (60 mm) — for the film's hammer and for check-film (is the hammer at a board that is up)
  boardFaces(b) {
    if (!b) return [];
    const th = BELT.board * S, over = (b.over ?? BELT.over) * S, cl = b.lform?.closed || [false, false], c0 = cl[0] ? 1 : 0, c1 = cl[1] ? 1 : 0, bh = 150 * S;
    return inOrder(boardsOf(b)).filter(([, , , , ns]) => !((ns < 0 && cl[0]) || (ns > 0 && cl[1]))).map(([s0, t0, s1, t1, ns, nt]) => {
      const off = ns === 0 ? (c0 - c1) * th / 2 : 0, [x0, z0] = toWorld(b, s0 + ns * th / 2 + off, t0 + nt * th / 2), [x1, z1] = toWorld(b, s1 + ns * th / 2 + off, t1 + nt * th / 2), [xo, zo] = toWorld(b, s0 + ns * (th / 2 + MM(60)) + off, t0 + nt * (th / 2 + MM(60)));
      return { x0, z0, x1, z1, ox: xo - x0, oz: zo - z0, y: b.top - over + Math.min(bh, b.top + b.H - (b.top - over)) / 2 };
    });
  }
  revealTip(b, u) {
    if (!b) return null;
    const th = BELT.board * S, over = (b.over ?? BELT.over) * S, cl = b.lform?.closed || [false, false], c0 = cl[0] ? 1 : 0, c1 = cl[1] ? 1 : 0, bh = 150 * S;
    const faces = inOrder(boardsOf(b)).filter(([, , , , ns]) => !((ns < 0 && cl[0]) || (ns > 0 && cl[1])));
    let nb = 0; for (let y0 = b.top - over; y0 < b.top + b.H - 1e-5; y0 += bh + 0.4 * S) nb++;
    if (!faces.length || !nb) return null;
    // (the hammer goes along the board being nailed, from the end the last one finished at to its other end — a carpenter's way:
    // where it ends the next board begins; at a face's middle it jumped metres from one face to the next)
    const all = Math.min(faces.length * nb - 1e-6, Math.max(0, u * Math.ceil((over + b.H) / (150.4 * S)) * boardsOf(b).length)), fi = Math.min(faces.length - 1, Math.floor(all / nb));
    const [s0, t0, s1, t1, ns, nt] = faces[fi], within = all - fi * nb, here = within / nb, row = Math.min(nb - 1, Math.floor(within));
    const along = ns === 0, off = along ? (c0 - c1) * th / 2 : 0;
    const ss = s0 + (s1 - s0) * here + ns * th / 2 + off, tt = t0 + (t1 - t0) * here + nt * th / 2, [x, z] = toWorld(b, ss, tt), [ox, oz] = toWorld(b, ss + ns * MM(60), tt + nt * MM(60));
    const y0 = b.top - over + row * (bh + 0.4 * S), tip = { x, y: y0 + Math.min(bh, b.top + b.H - y0) / 2, z, ox: ox - x, oz: oz - z };
    return tip;
  }
  rideLift(id) {
    const r = this.objects.get(id); if (!r || this._ride) return 0;
    // (up one stop at a time; from the top, back down to the ground)
    const n = liftStops(this.objects, r).length; if (!n) return 0;
    const from = Math.min(r.at || 0, n), to = from >= n ? 0 : from + 1, T = rideTime(this.objects, r, from, to);
    this._ride = { id, from, to, t0: this.clock ?? 0, T };
    return T;
  }
  get liftBusy() { return !!this._ride && !this.frozen; }
  // the glass railings (and the one in the hand: green — it goes there, red — it does not)
  _buildRails() {
    this.railDirty = false; this._liveRailAt = this.liveRail;
    for (const g of [...this.rails.children]) { this.rails.remove(g); g.traverse((o) => o.geometry?.dispose()); }
    const recs = this.objects.all('rail'), lifts = this.objects.all('lift');
    this._railIds = new Set([...recs, ...lifts].map((r) => r.id));
    // (a railing / a fascia going on in a film: this.railReveal = { id, u } — panel after panel)
    for (const r of recs) { const g = buildRail(r, null, this.railReveal && this.railReveal.id === r.id ? this.railReveal.u : 1); g.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id; }); this.rails.add(g); }
    // the lifts (their stops: the slabs over them with their opening)
    this._liftG = new Map();
    for (const r of lifts) {
      const g = buildLift(r, this.objects); g.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id; }); this.rails.add(g); this._liftG.set(r.id, g);
      if (this._ride?.id === r.id) ride(g, this._ride.from);
    }
    const lv = this.liveRail;
    if (lv) { const g = buildRail(lv.rec, lv.ok ? null : false); g.traverse((o) => { if (o.isMesh) o.userData.noPick = true; }); this.rails.add(g); }
  }

  // the roofs: rebuilt with the masonry (the parapet may change)
  // (447) the facade under the pieces of a parapet's cap: a piece is wide once the plaster is up to it — while the crew is at the facade only when it has put
  // the wide one on itself (r.capW)
  _capSkin(r) { const app = this.app; if (!app || !this.objects.all('facade').some((q) => q.pl || q.pan?.length || q.vp?.length) || (!r.capW && app.crews?.rec?.kind === 'facade')) return null; return (q) => skinOf(app, q); }
  _capKey() { return this.roofs.children.map((g) => g.children.find((o) => o.userData.cap)).filter(Boolean).map((o) => { const r = this.objects.get(o.userData.uOwner), f = r && this._capSkin(r); return o.userData.cap.pieces.map((q) => (f && f(q)?.d ? 1 : 0)).join(''); }).join('|'); }
  _buildRoofs() {
    this.roofDirty = false;
    for (const g of [...this.roofs.children]) { this.roofs.remove(g); g.traverse((o) => { o.geometry?.dispose(); }); }
    const units = this.objects.all('unit'), live = this.liveRoof, recs = [...this.objects.all('roof')];
    if (live && !recs.some((r) => r.slab === live.slab)) recs.push({ slab: live.slab, vap: [], xps: [], wedge: [], memS: [], copS: [], grav: [] });
    for (const r of recs) {
      const b = this.objects.get(r.slab);
      if (!b) continue;
      const g = buildRoof(b, units, r, live && live.slab === r.slab ? live : null, this._capSkin(r));
      if (!g) continue;
      g.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id ?? null; });
      this.roofs.add(g);
    }
    this._capWas = this.roofs.children.map((g) => g.children.find((o) => o.userData.cap)).filter(Boolean).map((o) => o.userData.cap.skins.map((q) => (q?.d ? 1 : 0)).join('')).join('|');
  }

  _buildProofs() {
    this.proofDirty = false;
    const sel = this.app?.settings?.wallKind === 'proof' ? (this.app.settings.proofWing ?? -1) : -1;
    const key = JSON.stringify([this.objects.all('proof'), this.objects.all('rwin'), this.liveProof, this.liveRwin, sel, this.objects.all('blind').map((r) => [r.id, r.fin, r.W])]);   // (the blind area: what the downpipes come down onto)
    if (key === this._proofKey) return;
    this._proofKey = key;
    for (const g of [...this.proofs.children]) { this.proofs.remove(g); g.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); }); }
    const recs = this.objects.all('proof'), live = this.liveProof, lw = this.liveRwin, wins = this.objects.all('rwin');
    this._proofIds = new Set([...recs, ...wins].map((r) => r.id));
    const list = recs.map((r) => [r, live && !live.ghost && (live.id == null || live.id === r.id) ? live : null]);
    if (live?.ghost) list.push([live.ghost, null]);
    for (const [r, lv] of list) {
      const ws = wins.filter((q) => q.host === r.id && !q.flat);
      if (lw && !lw.flat && r.id != null) ws.push(lw);
      const g = buildPitched(r, lv, ws);
      g.traverse((o) => { if (o.isMesh) o.userData.uOwner = o.userData.rwin ?? r.id ?? null; });
      // the wing chosen for its own type: its outline over the walls
      if (sel >= 0 && r.wings?.[sel]) {
        const w = r.wings[sel], f = wingShape(r, w), pts = [[-w.A, -w.B], [w.A, -w.B], [w.A, w.B], [-w.A, w.B], [-w.A, -w.B]].map(([a, d]) => new THREE.Vector3(...f.W(a, d, r.y0 + 0.002)));
        const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf0a53a, depthTest: false })); ln.renderOrder = 12; g.add(ln);
      }
      this.proofs.add(g);
    }
    // the windows in the flat roofs
    for (const q of [...wins.filter((q2) => q2.flat), ...(lw?.flat ? [lw] : [])]) {
      const g = flatWindow(q);
      g.traverse((o) => { if (o.isMesh) o.userData.uOwner = q.id ?? null; });
      this.proofs.add(g);
    }
  }

  _buildBlinds() {
    this.blindDirty = false;
    for (const g of [...this.blinds.children]) { this.blinds.remove(g); g.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); }); }
    const recs = this.objects.all('blind'), live = this.liveBlind;
    this._blindIds = new Set(recs.map((r) => r.id));
    // the ground inside the boards: what is poured there stays there (terrain.js zones)
    const zrs = recs.filter((r) => r.form && !r.stripped);
    // (and a pool's bowl, once its walls' formwork stands: what is heaped round it stays out
    // of it up to the walls' top)
    const pools = this.objects.all('pool').filter((r) => r.wall != null);
    this._poolIds = new Set(this.objects.all('pool').map((r) => r.id));
    if (this.terrain) {
      if (zrs.length || pools.length) {
        // (each building's area: its boards hold what is poured in it)
        const Z = zrs.map((zr) => {
          const P = blindPlan(zr), cs = [[P.A0, P.D0], [P.A0 + P.ni * P.C, P.D0], [P.A0, P.D0 + P.nj * P.C], [P.A0 + P.ni * P.C, P.D0 + P.nj * P.C]].map(([a, d]) => P.W2(a, d));
          // (by the boards: their top — what heaps over it runs out; by the walls: held)
          return { zr, P, bTop: zr.g + BLIND.top * S - BLIND.slope * zr.W + 10 * S, box: [Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[1])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1]))] };
        });
        const PZ = pools.map((r) => ({ r, box: outerBox(r), top: wallTopY(r) }));
        const at = (x, z) => Z.find((q) => { const k = q.P.cellAt(...q.P.frame(x, z)); return k >= 0 && q.P.cells.has(k); });
        const atP = (x, z) => PZ.find((q) => inBowl(q.r, x, z));
        const boxes = [...Z, ...PZ].map((q) => q.box);
        this.terrain.setZone((x, z) => !!atP(x, z) || !!at(x, z), [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))], (x, z) => { const p = atP(x, z); if (p) return p.top; const q = at(x, z); return q && q.P.distAt(...q.P.frame(x, z)) > q.zr.W - q.P.C * 1.5 ? q.bTop : 0; });
      } else this.terrain.setZone(null, null);
    }
    // (the boards carried: the other buildings' areas stay; what is being done: on its own area)
    const list = live?.form ? [...recs.filter((r) => r.id !== live.old), { ...live.form, id: null }] : recs;
    for (const r of list) {
      const g = buildBlind(r, live && !live.form && (live.id == null || live.id === r.id) ? live : null);
      g.traverse((o) => { if (o.isMesh) o.userData.uOwner = r.id ?? null; });
      this.blinds.add(g);
    }
  }

  // the faces of the walls (cached until the masonry changes)
  facadeFaces() {
    if (this._faces) return this._faces;
    const faces = this._faces = facadeFaces(this.objects), app = this.app;
    // (the faces of their own — piers, wall ends, reveals, slabs' edges: made with the others in facadeFaces, before the corners)
    // (each face's masonry region — where a coat on the bare wall may lie: computed when first asked for)
    if (app) for (const F of faces) Object.defineProperty(F, 'region', { get: () => faceRegion(app, F, faces), enumerable: true, configurable: true });
    // (a face of its own: its brackets on its masonry only — 50 mm in from its edges, as on a frame's concrete)
    if (app) for (const F of faces) if (F.coatOnly) Object.defineProperty(F, 'solid', { get: () => F.region, enumerable: true, configurable: true });
    return faces;
  }
  _buildFacades() {
    // (only the facade's records or what is being laid have changed — 'part': the faces that they touch are made anew, the others kept — a face
    // knows its own record and the ones it asked for, the walls round its corners. A house of 19 faces was all built again at every step of a
    // spatula, a third of a second each — 426)
    const recs = this.objects.all('facade'), live = this.liveFacade, faces = recs.length || live ? this.facadeFaces() : [], keep = new Set();
    const part = this.facadeDirty === 'part' && this._facWas === faces; this.facadeDirty = false; this._facWas = faces;
    for (const g of [...this.facades.children]) {
      const u = g.userData.fac; if (part && u && !u.live && live?.key !== u.F.key && recOf(recs, u.F) === u.r && u.asked.every(([G, q]) => recOf(recs, G) === q)) { keep.add(u.F); continue; }
      this.facades.remove(g); g.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
    }
    for (const r of recs) this._facKnown.add(r.id);
    for (const F of faces) {
      if (keep.has(F)) continue;
      const r = recOf(recs, F), lv = live && live.key === F.key ? live : null, asked = [];
      if (!r && !lv) continue;
      const g = buildFacade(F, r || {}, lv, (G) => { const q = recOf(recs, G); asked.push([G, q]); return q; }); g.userData.fac = { F, r, live: !!lv, asked };
      g.traverse((o) => { if (o.isMesh && !o.userData.noPick) o.userData.uOwner = r?.id ?? null; });
      this.facades.add(g);
    }
    if (!live && !this.roofDirty && this.roofs.children.length && this._capKey() !== this._capWas) this.roofDirty = true;   // (the plaster has come up to a parapet, or is gone from it)
  }

  // (380) units shoved by a machine before they are written back: their instances moved where they are now — `moved` id → { p, q } (the
  // record's pose → this), from the matrices as built (kept the first time; a rebuild drops them)
  moveUnits(moved) {
    const P0 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), A = new THREE.Matrix4(), B = new THREE.Matrix4(), M = new THREE.Matrix4();
    if (this._liveV !== this._buildN) { this._liveBase = new Map(); this._liveV = this._buildN; }
    for (const mesh of [this.blocks, this.bricks, this.cinders, this.ublocks]) {
      const own = mesh === this.blocks ? this.owner.blocks : mesh === this.bricks ? this.owner.bricks : mesh === this.cinders ? this.owner.cinders : this.owner.ublocks;
      let any = false;
      for (let i = 0; i < own.length; i++) {
        const mv = own[i] != null && moved.get(own[i]); if (!mv) continue;
        const u = this.objects.get(own[i]); if (!u) continue;
        const key = mesh.uuid + ':' + i; let base = this._liveBase.get(key); if (!base) { base = new THREE.Matrix4(); mesh.getMatrixAt(i, base); this._liveBase.set(key, base); }
        A.compose(P0.fromArray(u.p), Q0.fromArray(u.q), one).invert(); B.compose(P0.fromArray(mv.p), Q0.fromArray(mv.q), one);
        mesh.setMatrixAt(i, M.multiplyMatrices(B, A).multiply(base)); any = true;
      }
      if (any) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    }
  }
  ownerOf(hit) {
    if (hit.object === this.blocks) return this.owner.blocks[hit.instanceId];
    if (hit.object === this.bricks) return this.owner.bricks[hit.instanceId];
    if (hit.object === this.cinders) return this.owner.cinders[hit.instanceId];
    if (hit.object === this.lintels) return this.owner.lintels[hit.instanceId];
    if (hit.object === this.frames) return this.owner.frames[hit.instanceId];
    if (hit.object === this.ublocks) return this.owner.ublocks[hit.instanceId];
    if (hit.object.userData?.uOwner != null) return hit.object.userData.uOwner;
    if (hit.object === this.fill) return this.owner.fill[Math.floor(hit.faceIndex)] ?? null;
    if (hit.object === this.wood) return this.owner.wood[hit.instanceId] ?? null;
    if (hit.object === this.beltBoards) return this.owner.beltBoards[hit.instanceId] ?? null;
    return this.slabForm.ownerOf(hit);
  }
}

const _Y = new THREE.Vector3(0, 1, 0);
// a U-block in a unit box: the bottom (60 of 250 mm) and two walls (75 of 300 mm each)
function uShape(cuts = []) {
  // the base and the two side walls; a cut takes a piece out of a side wall (a corner block)
  const parts = [[0, -0.5 + 0.12, 0, 1, 0.24, 1]];
  for (const side of [-1, 1]) {
    let segs = [[-0.5, 0.5]];
    for (const c of cuts.filter((q) => q.side === side)) {
      const a = c.at - c.w / 2 - 0.01, b = c.at + c.w / 2 + 0.01;
      segs = segs.flatMap(([x0, x1]) => [[x0, Math.min(x1, a)], [Math.max(x0, b), x1]]).filter(([x0, x1]) => x1 - x0 > 0.005);
    }
    for (const [x0, x1] of segs) parts.push([(x0 + x1) / 2, 0.12, side * 0.375, x1 - x0, 0.76, 0.25]);
  }
  // a corner block: its outer end closed (an end wall 75 mm thick across the channel)
  for (const e of new Set(cuts.map((c) => Math.sign(c.at) || 1))) parts.push([e * (0.5 - 0.0625), 0.12, 0, 0.125, 0.76, 0.5]);
  const pos = [], nor = [], uv = [], idx = [];
  for (const [x, y, z, w, h, d] of parts) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    const o = pos.length / 3;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    idx.push(...Array.from(g.index.array, (i) => i + o));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
function hash(i) { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

// aerated concrete: the photo of a white mineral surface (Poly Haven «White Stucco», CC0 — no CC0 photo of an autoclaved aerated block
// exists; the owner: «make it believable») toned to the block's cool white-grey, its pores over it — many fine round ones, a few
// bigger, each with a lit lip — and the wire-saw's faint parallel lines; the glue's dark line and the chamfer's shadow at the edges
let _aac = null, _aacIn = null;
export function aeratedTexture(frame = true) {   // (frame: a block's edges on it; without — the plain surface, repeated: aacLook.js)
  if (frame ? _aac : _aacIn) return frame ? _aac : _aacIn;
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (!frame) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const rnd = (() => { let q = 11; return () => ((q = (q * 16807) % 2147483647) / 2147483647); })();
  const over = () => {
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * N, y = rnd() * N, big = rnd() > (frame ? 0.93 : 0.985), r = (big ? 1.6 + rnd() * 2.4 : 0.5 + rnd() * 1.1) * (frame ? 1 : big ? 0.55 : 0.72), fa = frame ? 1 : 0.5;   // (without the frame: a sawn face, nearly smooth)
      g.fillStyle = `rgba(${big ? '96,92,86' : '128,124,116'},${(0.28 + rnd() * 0.32) * fa})`; for (const [ox, oy] of frame ? [[0, 0]] : [[0, 0], [x < 5 ? N : -N, 0], [0, y < 5 ? N : -N]]) { g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill(); }
      if (big) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.8; g.beginPath(); g.arc(x - 0.4, y - 0.4, r + 0.6, Math.PI * 0.9, Math.PI * 1.6); g.stroke(); }
    }
    for (let y = 0; y < N; y += 2 + rnd() * 3) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '90,88,84'},${rnd() * 0.05})`; g.fillRect(0, y, N, 1); }
    if (frame) { g.strokeStyle = 'rgba(70,66,60,0.8)'; g.lineWidth = 8; g.strokeRect(0, 0, N, N);
    g.strokeStyle = 'rgba(90,86,80,0.3)'; g.lineWidth = 22; g.strokeRect(0, 0, N, N); }
    t.needsUpdate = true;
  };
  g.fillStyle = frame ? '#e9e7e1' : '#e6e6e7'; g.fillRect(0, 0, N, N); over();
  const img = new Image();
  img.onload = () => {
    if (frame) g.drawImage(img, img.width * 0.2, img.height * 0.2, img.width * 0.5, img.height * 0.5, 0, 0, N, N);
    else for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.save(); g.translate(N / 2, N / 2); g.scale(sx, sy); g.drawImage(img, img.width * 0.2, img.height * 0.2, img.width * 0.25, img.height * 0.25, 0, 0, N / 2, N / 2); g.restore(); }
    // (toned: lighter, a little cool — the photo is a warmer plaster; its relief kept)
    g.globalCompositeOperation = 'screen'; g.fillStyle = 'rgba(70,72,74,0.55)'; g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'saturation'; g.fillStyle = `rgba(128,128,128,${frame ? 0.75 : 1})`; g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'source-over'; over();
  };
  img.src = 'assets/textures/aerated/diff.jpg';
  return frame ? (_aac = t) : (_aacIn = t);
}

// the brick: a photo-scanned one (CC BY, CREDITS.md) baked onto a box — six faces in a 3 × 2
// atlas (px nx py ny pz nz, as BoxGeometry orders them) with a normal map of its chips; two
// skins side by side (the second has the beds for faces), picked per brick (aSkin)
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
function brickTint(c, h) { return c.setRGB(0.88 + h * 0.16, 0.7 + h * 0.12, 0.64 + h * 0.1); }
function atlasBox() {
  const g = new THREE.BoxGeometry(1, 1, 1), uv = g.attributes.uv, e = 0.006;
  for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) {
    const u = e + uv.getX(i) * (1 - 2 * e), v = e + uv.getY(i) * (1 - 2 * e), cx = f % 3, cy = Math.floor(f / 3);
    uv.setXY(i, (cx + u) / 6, (1 - cy + v) / 2);
  }
  return g;
}
function scanBrick(mat) {
  mat.onBeforeCompile = (sh) => {
    // (the skin: left or right half; the band: the filler brick or a facing colour — 8 bands down the atlas)
    const NL = BRICK_LAYERS.toFixed(1), band = (v) => `${v}.x += aSkin * 0.5; ${v}.y = (${v}.y + ${NL} - 1.0 - aLayer) / ${NL};`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSkin; attribute float aLayer;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n${band('vMapUv')}\n#endif\n#ifdef USE_NORMALMAP\n${band('vNormalMapUv')}\n#endif`);
  };
  const L = new THREE.TextureLoader(), base = 'assets/textures/brick_atlas/';
  mat.color.set(0xa04a34);
  L.load(base + 'col.jpg', (t) => {
    mat.color.set(0xffffff);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    mat.map = t; mat.needsUpdate = true;
    L.load(base + 'nor.jpg', (n) => { n.anisotropy = 4; mat.normalMap = n; mat.normalScale.set(1.4, 1.4); mat.needsUpdate = true; });
  });
}

function loadCinder(mesh) {
  const base = 'assets/models/cinder/';
  fetch(base + 'cinder.json').then((r) => r.json()).then((d) => {
    // the scan is 4 × 2 × 2 (x long, y up — the hollows — z across): to a unit box
    const g = new THREE.BufferGeometry(), p = d.pos.map((v, i) => v / (i % 3 === 0 ? 4 : 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(d.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
    g.setIndex(d.idx);
    // the scan has one hollow the whole length — a box (the realist): a 390 block has two, the web between them in the
    // middle, ~30 mm, as high as the shell
    const web = new THREE.BoxGeometry(0.075, 0.99, 0.76);
    const geo = mergeGeometries([g, web]) || g; geo.computeBoundingSphere();
    const L = new THREE.TextureLoader(), map = L.load(base + 'col.jpg'), nor = L.load(base + 'nor.jpg');
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = nor.anisotropy = 4;
    for (const t of [map, nor]) t.wrapS = t.wrapT = THREE.RepeatWrapping;   // (box-projected uv: the concrete tiles round it)
    mesh.material = withBitumen(new THREE.MeshStandardMaterial({ map, normalMap: nor, normalScale: new THREE.Vector2(1.6, 1.6), color: 0xb4b1ab, roughness: 0.95, side: THREE.DoubleSide }));
    mesh.geometry = geo;
  }).catch(() => {});
}

// a fired clay brick (the stand-in while the scan loads): speckles, darker flecks, slightly scorched edges
function brickTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) {
    const v = 150 + Math.random() * 105;
    g.fillStyle = `rgba(${v},${v * 0.92},${v * 0.88},0.5)`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  const e = g.createLinearGradient(0, 0, 0, 128);
  e.addColorStop(0, 'rgba(60,30,20,0.22)'); e.addColorStop(0.06, 'rgba(0,0,0,0)'); e.addColorStop(0.94, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(60,30,20,0.22)');
  g.fillStyle = e; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
