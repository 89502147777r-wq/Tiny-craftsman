import { MODEL_SCALE } from '../config.js';
import { unitBoxes } from '../tools/freeBrick.js';
import { plan, toWorld, snapS } from '../tools/belt.js';

// Where a coat on the bare masonry may lie (the owner, 2026-12-13: «я наносил клей на стены и получался ужас — где-то он наносился на
// воздух (в основном возле углов), где-то вообще не наносился»): a face of «Фасад» is one rectangle per wall side — over an open corner, a
// storey set back or a slab's edge it is wider or narrower than the masonry. The coats of a bare wall (glue, mesh, plaster, finish) lie on
// the masonry itself: every open upright face of the units (blocks, bricks, cinder blocks, lintels; facing brick is not coated) and of the
// slabs' edges on the walls, gathered into planes (one direction, within 30 mm in depth), what is closed by masonry in front taken off,
// the joints bridged; a free end of a wall — one straight edge at its most protruding course (≤ 60 mm: the bond's steps filled); then each
// piece goes to the face of «Фасад» of that plane nearest it. → faceRegion(app, F): [[a0, y0, a1, y1]…] in F's frame
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
// (join: one plane within 20 mm in depth — a thin coat follows the base ±5 mm, a step over 20 is a plane of its own (the realist);
// bridge: a gap in the masonry up to 50 mm closed (filled with mortar before the coat); end: a free end's bond steps up to 60 mm)
export const COAT = { join: 20, bridge: 50, end: 60 };
const DIRQ = 2000;
const PLASTER = COAT;

// every open face of the masonry and the slabs' edges, as faces {n: [nx, nz], d, a0, a1, y0, y1, kind, box}
export function rawFaces(app) {
  const out = [], boxes = unitBoxes(app).filter((b) => b.u.kind !== 'prop');
  for (const b of boxes) {
    const kind = b.kind === 'lintel' ? 'lintel' : b.u.kind === 'cinder' ? 'cinder' : b.kind === 'brick' ? 'brick' : 'block', bed = b.u.bedT ?? 0, facing = !!b.u.face;
    for (const [ux, uz, h, w] of [[b.ux, b.uz, b.hl, b.hw], [-b.ux, -b.uz, b.hl, b.hw], [-b.uz, b.ux, b.hw, b.hl], [b.uz, -b.ux, b.hw, b.hl]]) {
      const d = b.x * ux + b.z * uz + h, tx = -uz, tz = ux, ac = b.x * tx + b.z * tz;
      out.push({ n: [ux, uz], d, a0: ac - w, a1: ac + w, y0: b.bot - bed, y1: b.top, kind, facing, box: b });
    }
  }
  // the slabs' edges (a cast slab, a ring beam): along the outline of its cells, the grid lines on the walls' faces (snapS)
  for (const b of app.objects.all('belt')) {
    if (!(b.fill > 0.3) || b.kind === 'pool' || b.kind === 'upstand') continue;
    // (a floor slab — every edge of it, wherever it is: on the walls, on columns, over an open corner, a cantilever — one style of the
    // front, the owner 2026-12-15 «все торцы плит мажутся клеем»; a ring beam / a strip of another kind — only one on the walls (masonry at
    // its level), not a foundation on the ground)
    if (b.kind !== 'slab' && !boxes.some((q) => Math.abs(q.top - b.top) < MM(60))) continue;
    const P = plan(b), y0 = b.top; let y1 = b.top + Math.max(...(b.lv?.length ? b.lv : [b.H / S])) * S;
    // (up to the masonry laid on it: the bed joint of the first course, 3 mm, was no one's — a slit right round the house at each floor through
    // the boards and the plaster alike — 426)
    const on = boxes.map((q) => q.bot - (q.u.bedT ?? 0)).filter((y) => y > y1 && y - y1 < MM(20)); if (on.length) y1 = Math.min(...on);
    for (const [i, j] of P.cells) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = i + di, r = j + dj;
      if (q >= 0 && r >= 0 && q < b.ni && r < b.nj && P.index[r * b.ni + q] >= 0) continue;
      // (the edge of the cell between it and the outside, in the slab's frame, snapped onto the walls' faces)
      const s0 = (di > 0 ? i + 1 : di < 0 ? i : i) * b.c, s1 = (di > 0 ? i + 1 : di < 0 ? i : i + 1) * b.c, t0 = (dj > 0 ? j + 1 : dj < 0 ? j : j) * b.c, t1 = (dj > 0 ? j + 1 : dj < 0 ? j : j + 1) * b.c;
      const [sa, ta] = snapS(b, s0, t0), [sb, tb] = snapS(b, s1, t1), [xa, za] = toWorld(b, sa, ta), [xb, zb] = toWorld(b, sb, tb);
      const ux = b.u[0] * di - b.u[1] * dj, uz = b.u[1] * di + b.u[0] * dj, tx = -uz, tz = ux;
      const ca = xa * tx + za * tz, cb = xb * tx + zb * tz;
      out.push({ n: [ux, uz], d: xa * ux + za * uz, a0: Math.min(ca, cb), a1: Math.max(ca, cb), y0, y1, kind: 'conc', slab: b.id });
    }
  }
  return { faces: out, boxes };
}

// intervals: union with gaps ≤ g bridged
function union(iv, g) {
  iv.sort((p, q) => p[0] - q[0]);
  const m = [];
  for (const v of iv) { if (m.length && v[0] <= m.at(-1)[1] + g) m.at(-1)[1] = Math.max(m.at(-1)[1], v[1]); else m.push([v[0], v[1]]); }
  return m;
}
function minus(iv, cut) {
  let out = iv;
  for (const [c0, c1] of cut) { const nx = []; for (const [a, b] of out) { if (c1 <= a || c0 >= b) { nx.push([a, b]); continue; } if (c0 > a) nx.push([a, c0]); if (c1 < b) nx.push([c1, b]); } out = nx; }
  return out;
}

// the planes of the masonry: {n, t, d (the most protruding face), bands: [{y0, y1, iv: [[a0, a1]…]}], a0, a1, y0, y1}
let _cache = null;
export function wallPlanes(app) {
  const ver = app.objects.ver || 0;
  if (_cache && _cache.v === ver && _cache.o === app.objects) return _cache.planes;
  const { faces, boxes } = rawFaces(app), J = MM(PLASTER.join), G = MM(PLASTER.bridge);
  // group by direction, then by depth
  const byDir = new Map();
  for (const f of faces) { const k = Math.round(Math.atan2(f.n[1], f.n[0]) * DIRQ); (byDir.get(k) || byDir.set(k, []).get(k)).push(f); }
  // (a direction and its neighbour key are the same direction: merged)
  const keys = [...byDir.keys()].sort((p, q) => p - q);
  for (let i = 1; i < keys.length; i++) if (keys[i] - keys[i - 1] <= 20 && byDir.has(keys[i - 1])) { byDir.get(keys[i - 1]).push(...byDir.get(keys[i])); byDir.delete(keys[i]); keys[i] = keys[i - 1]; }
  // (a slab's edge is long and straight: in a plane of masonry turned to it (the owner's walls 0,73° off the axes, the slab square to them)
  // one flat coat is off its edge by up to 23 mm at an end — the coat inside the concrete there, the edge bare (the owner 2026-12-15: «торец
  // под открытым углом»). An edge joins the masonry's direction only if over its length it is off it by under 1 mm; else its own)
  for (const [k, list] of [...byDir]) {
    const [nx, nz] = (list.find((f) => f.kind !== 'conc') || list[0]).n, out = list.filter((f) => f.kind === 'conc' && (list.some((g) => g.kind !== 'conc') || Math.abs(f.n[0] * nz - f.n[1] * nx) * (f.a1 - f.a0) >= MM(1)));
    if (!out.length) continue;
    byDir.set(k, list.filter((f) => !out.includes(f)));
    for (const f of out) { const kk = 'c' + Math.round(Math.atan2(f.n[1], f.n[0]) * 1e5); (byDir.get(kk) || byDir.set(kk, []).get(kk)).push(f); }
  }
  for (const [k, list] of [...byDir]) if (!list.length) byDir.delete(k);
  const planes = [];
  for (const list of byDir.values()) {
    const [nx, nz] = (list.find((f) => f.kind !== 'conc') || list[0]).n, tx = -nz, tz = nx;
    // (each face in the plane's own frame — by its corners: a unit turned a few tenths of a degree stands out at one end by 1–3 mm, more
    // than a 3 mm coat; the realist, the joints showed through)
    for (const f of list) {
      const tfx = -f.n[1], tfz = f.n[0], P0 = [f.n[0] * f.d + tfx * f.a0, f.n[1] * f.d + tfz * f.a0], P1 = [f.n[0] * f.d + tfx * f.a1, f.n[1] * f.d + tfz * f.a1];
      f.dn = Math.max(P0[0] * nx + P0[1] * nz, P1[0] * nx + P1[1] * nz);
      const t0 = P0[0] * tx + P0[1] * tz, t1 = P1[0] * tx + P1[1] * tz; f.a0 = Math.min(t0, t1); f.a1 = Math.max(t0, t1); f.d = f.dn;
    }
    list.sort((p, q) => q.d - p.d);
    // (clusters in depth: from the most protruding face, all within 20 mm behind it one plane — not a chain of neighbours, which ran on
    // and broke at random: a step round two or three blocks in the middle of a wall, the realist)
    const cl = [];
    for (const f of list) { const c = cl.at(-1); if (c && c.dmax - f.d <= J) c.fs.push(f); else cl.push({ fs: [f], dmax: f.d, dmin: f.d }); }
    for (const c of cl) {
      // the open part of each face: what is in front of it within J (masonry, not this face's own unit) taken off
      const rects = [];
      for (const f of c.fs) {
        if (f.facing) continue;
        let open = [[f.a0, f.y0, f.a1, f.y1]];
        for (const B of boxes) {
          if (B === f.box || B.top <= f.y0 + MM(1) || B.bot >= f.y1 - MM(1)) continue;
          const hn = Math.abs(B.hl * (B.ux * nx + B.uz * nz)) + Math.abs(B.hw * (-B.uz * nx + B.ux * nz)), cn = B.x * nx + B.z * nz;
          if (cn + hn <= f.d + MM(1) || cn - hn >= c.dmax + J) continue;
          const ht = Math.abs(B.hl * (B.ux * tx + B.uz * tz)) + Math.abs(B.hw * (-B.uz * tx + B.ux * tz)), ct = B.x * tx + B.z * tz;
          if (ct + ht <= f.a0 || ct - ht >= f.a1) continue;
          // (what each unit in front covers taken off as a rectangle — 434: a unit over part of the height left the whole width of the rest open,
          // whatever else stood before it: the joints between the blocks of a wall were free ends, boards of insulation laid out in them)
          const y0 = B.bot - (B.u.bedT ?? 0) <= f.y0 + MM(2) ? f.y0 : B.bot - (B.u.bedT ?? 0), y1 = B.top >= f.y1 - MM(2) ? f.y1 : B.top, s0 = ct - ht, s1 = ct + ht;
          open = open.flatMap(([a, y, b, t]) => { if (s0 >= b || s1 <= a || y0 >= t || y1 <= y) return [[a, y, b, t]]; const lo = Math.max(y, y0), hi = Math.min(t, y1); return [[a, y, b, lo], [a, hi, b, t], [a, lo, s0, hi], [s1, lo, b, hi]].filter((q) => q[2] - q[0] > 1e-7 && q[3] - q[1] > 1e-7); });
          if (!open.length) break;
        }
        for (const [a0, y0, a1, y1] of open) if (a1 - a0 > MM(5) && (y1 - y0 > MM(2) || y1 - y0 > (f.y1 - f.y0) * 0.9)) rects.push({ a0, a1, y0, y1, kind: f.kind, f });
      }
      // (slivers of a course laid a little higher or lower than its neighbour are kept: they close the bands — only a plane of slivers alone
      // is dropped below)
      const R = rects;
      if (!R.length) continue;
      // bands
      const ys = [...new Set(R.flatMap((r) => [r.y0, r.y1]).map((y) => Math.round(y / MM(0.5))))].sort((p, q) => p - q).map((k) => k * MM(0.5));
      let bands = [];
      for (let k = 0; k + 1 < ys.length; k++) {
        const y0 = ys[k], y1 = ys[k + 1], iv = union(R.filter((r) => r.y0 <= y0 + MM(0.3) && r.y1 >= y1 - MM(0.3)).map((r) => [r.a0, r.a1]), G);
        if (iv.length) bands.push({ y0, y1, iv });
      }
      // (thin gaps between bands — a bed joint left open: bridged with what both sides share)
      const nb = [];
      for (const b of bands) {
        const p = nb.at(-1);
        if (p && b.y0 > p.y1 && b.y0 - p.y1 <= G) { const sh = []; for (const [a, bb] of p.iv) for (const [c0, c1] of b.iv) { const lo = Math.max(a, c0), hi = Math.min(bb, c1); if (hi > lo) sh.push([lo, hi]); } if (sh.length) nb.push({ y0: p.y1, y1: b.y0, iv: sh }); }
        nb.push(b);
      }
      bands = [];
      for (const b of nb) { const p = bands.at(-1); if (p && Math.abs(p.y1 - b.y0) < MM(0.3) && p.iv.length === b.iv.length && p.iv.every((v, i) => Math.abs(v[0] - b.iv[i][0]) < MM(0.5) && Math.abs(v[1] - b.iv[i][1]) < MM(0.5))) p.y1 = b.y1; else bands.push({ y0: b.y0, y1: b.y1, iv: b.iv.map((v) => [...v]) }); }
      // (a free end: the bond's steps up to 60 mm — the coat runs on to the most protruding course, one straight edge)
      straighten(bands, MM(COAT.end));
      if (!bands.length) continue;
      const a0 = Math.min(...bands.flatMap((b) => b.iv.map((v) => v[0]))), a1 = Math.max(...bands.flatMap((b) => b.iv.map((v) => v[1])));
      planes.push({ n: [nx, nz], t: [tx, tz], d: c.dmax, bands, a0, a1, y0: bands[0].y0, y1: bands.at(-1).y1, conc: c.fs.every((f) => f.kind === 'conc') });
    }
  }
  _cache = { v: ver, o: app.objects, planes };
  return planes;
}
// the ends of the intervals of neighbouring bands within g of each other: all to the outermost (each end a chain of bands that touch)
function straighten(bands, g) {
  for (const side of [0, 1]) {
    for (let k = 0; k < bands.length; k++) for (const v of bands[k].iv) {
      // (the run of ends this one belongs to: up and down through touching bands, an end within g)
      let best = v[side];
      for (const dir of [-1, 1]) {
        let e = v[side], j = k;
        for (;;) {
          const nb = bands[j + dir]; if (!nb || Math.abs(dir < 0 ? bands[j].y0 - nb.y1 : nb.y0 - bands[j].y1) > MM(1)) break;
          const w = nb.iv.find((q) => Math.abs(q[side] - e) <= g && q[1] > v[0] - g && q[0] < v[1] + g); if (!w) break;
          e = w[side]; best = side ? Math.max(best, e) : Math.min(best, e); j += dir;
        }
      }
      v[side] = best;
    }
    for (const b of bands) b.iv = union(b.iv, 0);
  }
}

// a plane of the masonry goes to a face of «Фасад» in its plane (within 40 mm) and of its direction — so near that, drawn in the face's
// plane, the coat is off the plane by under 1 mm over its whole length: a slab cast square to the axes under walls turned 0,73° (the owner's
// house) was given to the wall's face and drawn in its plane — 23 mm off at the far end of a 3,5 m edge, the coat inside the concrete; the
// edge under the open corner bare (the owner 2026-12-15). Such a plane gets a face of its own (coatFaces)
// the planes for these faces: a concrete one that a face of concrete («Фасад»'s own: a slab's edge on piles, the front over a recess) takes only
// at its own height — the edges of two floors in one plane are one plane, and the upper one's went to the face 3 m under it: no boards on it
// ever (434). The rest is a plane apart (free: not for those faces)
function planesFor(app, faces) {
  return wallPlanes(app).flatMap((P) => {
    if (!P.conc) return [P];
    const own = faces.filter((F) => !F.coatOnly && owns(P, F)); if (!own.length) return [P];
    const at = (b) => own.some((F) => b.y1 > F.y0 - MM(20) && b.y0 < F.y1 + MM(20)), far = P.bands.filter((b) => !at(b)); if (!far.length) return [P];
    const part = (bands, x) => ({ ...P, ...x, bands, y0: Math.min(...bands.map((b) => b.y0)), y1: Math.max(...bands.map((b) => b.y1)), a0: Math.min(...bands.flatMap((b) => b.iv.map((v) => v[0]))), a1: Math.max(...bands.flatMap((b) => b.iv.map((v) => v[1]))) });
    const near = P.bands.filter(at); return [...(near.length ? [part(near, {})] : []), part(far, { free: true })];
  });
}
// (F.edge: a slab's edge on piles whose boards are set back into the walls' plane — its concrete is where it was; not known here, the edge got
// a second face and a second set of boards — 434)
function owns(P, F) {
  if (F.M || F.ceil || (P.free && !F.coatOnly) || (P.conc && !F.coatOnly && !F.frame && F.overOpen == null)) return false;   // (a slab's edge: only its own face — or a face made of concrete itself: a frame's, the front over a recess)
  const c = P.n[0] * F.sg * F.nx + P.n[1] * F.sg * F.nz;
  return c > 0.999 && Math.abs(P.d - F.sg * (F.P0 ?? F.edge ?? F.P)) < MM(40) && Math.sqrt(Math.max(0, 1 - c * c)) * (P.a1 - P.a0) < MM(1);
}
// the region of a face of «Фасад» (its frame: a = x·ux + z·uz, y) — the pieces of its plane nearest it
// (cached with the faces: «Фасад» builds them anew when the masonry or a slab changes — not on every stroke of a coat)
const _reg = new WeakMap();
export function faceRegion(app, F, faces) {
  let m = _reg.get(faces); if (!m) { m = new Map(); _reg.set(faces, m); _cache = null; assign(app, faces, m); }
  return m.get(F) || [];
}
// each piece: [a0, y0, a1, y1] with .d (its plane in front of the face's masonry, outward: drawn there — a course set back, a slab's edge
// standing out) and .e0 / .e1 (its end along a is the end of the masonry there — a corner, a reveal, a wall's end: the coat runs on by its
// own thickness to close the corner)
function assign(app, faces, map) {
  for (const F of faces) map.set(F, []);
  for (const P of planesFor(app, faces)) {
    const own = faces.filter((F) => owns(P, F));
    if (!own.length) continue;
    for (const b of P.bands) for (const [t0, t1] of b.iv) {
      // (the piece in each face's frame: a along its ux, uz)
      const pc = own.map((F) => { const k = P.t[0] * F.ux + P.t[1] * F.uz, o = P.d * (P.n[0] * F.ux + P.n[1] * F.uz), a0 = o + k * t0, a1 = o + k * t1;
        const r = [Math.min(a0, a1), b.y0, Math.max(a0, a1), b.y1], cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
        r.d = P.d - F.sg * F.P; r.e0 = r.e1 = true;
        const dist = Math.max(0, F.a0 - cx, cx - F.a1) + Math.max(0, F.y0 - cy, cy - F.y1);
        return { F, r, dist }; });
      const w = pc.sort((p, q) => p.dist - q.dist)[0];
      // (two clusters of one direction within 40 mm of the face may cover the same patch: what is there already is taken off — no coat twice)
      let parts = [w.r];
      for (const q of map.get(w.F)) parts = parts.flatMap((r) => cut(r, q));
      map.get(w.F).push(...parts.filter((r) => r[2] - r[0] > MM(1) && r[3] - r[1] > MM(1)));
    }
  }
  // (a gap up to 50 mm between pieces of different planes of one face — the top course 20 mm under a slab's edge: packed with mortar on a
  // site, the coat goes over it; left open, the masonry showed through a dark «Г» — the realist): filled at the nearer piece's depth
  const G = MM(COAT.bridge);
  for (const [, L] of map) {
    const add = [];
    for (const p of L) for (const q of L) {
      if (p === q) continue;
      // (p under q)
      const gy = q[1] - p[3], a0 = Math.max(p[0], q[0]), a1 = Math.min(p[2], q[2]);
      if (gy > MM(0.3) && gy <= G && a1 - a0 > MM(5)) { const r = [a0, p[3], a1, q[1]]; r.d = Math.max(p.d || 0, q.d || 0); r.e0 = r.e1 = false; add.push(r); }
      // (p left of q)
      const ga = q[0] - p[2], y0 = Math.max(p[1], q[1]), y1 = Math.min(p[3], q[3]);
      if (ga > MM(0.3) && ga <= G && y1 - y0 > MM(5)) { const r = [p[2], y0, q[0], y1]; r.d = Math.max(p.d || 0, q.d || 0); r.e0 = r.e1 = false; add.push(r); }
    }
    // (none of them over a piece already there, nor over each other)
    let parts = []; for (const r of add) { let ps = [r]; for (const q of [...L, ...parts]) ps = ps.flatMap((v) => cut(v, q)); parts.push(...ps.filter((v) => v[2] - v[0] > MM(1) && v[3] - v[1] > MM(1))); }
    L.push(...parts);
  }
}
// the planes of the masonry no face of «Фасад» takes — a pier, a wall's free end, a reveal, a slab's edge over an open corner («Фасад» makes
// faces of lines of ≥ 3 units, outside only), and every wall's side toward the rooms (the owner, 2026-12-13: «те же слои Фасада (клей,
// сетка, штукатурка) и на стенах комнат; и посмотри, чтобы торцы тоже промазывались»): a face each of their own, for the coats
export function coatFaces(app, faces) {
  const out = [];
  for (const P of planesFor(app, faces)) {
    if (faces.some((F) => owns(P, F))) continue;
    const nx = P.n[0], nz = P.n[1], ux = nz, uz = -nx, a = (t) => -t;
    // (its extent along by its masonry over 50 mm high — not a sliver of a bed joint 4 m off: a reveal 300 wide read as a wall 4,8 m long;
    // the slivers keep their coats, by the region)
    const big = P.bands.filter((b) => b.y1 - b.y0 >= MM(50)), t0 = big.length ? Math.min(...big.flatMap((b) => b.iv.map((v) => v[0]))) : P.a0, t1 = big.length ? Math.max(...big.flatMap((b) => b.iv.map((v) => v[1]))) : P.a1;
    out.push({ ux, uz, nx, nz, sg: 1, P: P.d, a0: a(t1), a1: a(t0), y0: P.y0, y1: P.y1, holes: [], hw: MM(100), wrap0: true, wrap1: true, ledge: false, ru: 1, coatOnly: true, conc: !!P.conc });   // (wrap: the layers over its boards run on round its ends — over the next walls' boards' edges; cut to its masonry in cutPiece)
  }
  return out;
}
// a rect minus another: up to four rects
function cut(r, q) {
  if (q[0] >= r[2] || q[2] <= r[0] || q[1] >= r[3] || q[3] <= r[1]) return [r];
  const out = [], mk = (v, e0, e1) => { v.d = r.d; v.e0 = e0; v.e1 = e1; return v; };
  if (q[1] > r[1]) out.push(mk([r[0], r[1], r[2], q[1]], r.e0, r.e1));
  if (q[3] < r[3]) out.push(mk([r[0], q[3], r[2], r[3]], r.e0, r.e1));
  const y0 = Math.max(r[1], q[1]), y1 = Math.min(r[3], q[3]);
  if (q[0] > r[0]) out.push(mk([r[0], y0, q[0], y1], r.e0, false));
  if (q[2] < r[2]) out.push(mk([q[2], y0, r[2], y1], false, r.e1));
  return out;
}
// the region's pieces one over another of one width as one: the courses are bands of it — a board is not cut at every bed joint (its dowels 20 mm
// off a cut that is not there, a board in two — 434)
const _tall = new WeakMap();
export function tallRegion(R) {
  let t = _tall.get(R); if (t && t.n === R.length) return t.L;
  const L = [];
  for (const r of [...R].sort((p, q) => p[1] - q[1])) {
    const p = L.find((q) => Math.abs(q[3] - r[1]) < MM(1) && Math.abs(q[0] - r[0]) < MM(1.5) && Math.abs(q[2] - r[2]) < MM(1.5) && !!q.e0 === !!r.e0 && !!q.e1 === !!r.e1);
    if (p) { p[3] = r[3]; p[0] = Math.min(p[0], r[0]); p[2] = Math.max(p[2], r[2]); } else { const q = [...r]; q.e0 = r.e0; q.e1 = r.e1; L.push(q); }
  }
  _tall.set(R, { n: R.length, L }); return L;
}
