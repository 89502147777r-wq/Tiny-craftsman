import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { layout, timberGeo, woodMats, xz } from './sills.js';
import { mats } from './screwPiles.js';

// The walls of squared timber on the bottom beams, «Стены → Брус». As on site: jute on the course below · the timbers of a course, at a corner one runs
// through and the other butts into it on a tongue, the next course the other way round · along a wall longer than 6 m a half-lap, never over the last
// one nor by an opening · birch pegs through two courses and a half, staggered · the openings lined with a П-shaped casing, over it a gap filled with
// jute (a log wall settles: the owner — the gap only, the walls themselves stay as they are) · the top course is the wall plate.
// A house: { type: 'lhouse', x, z (the middle of its biggest field), y (the top of the bottom beams), w (their side, mm), n (its courses),
//   on: [[d, c, s0, s1]] (the inner walls the player chose), ops: [{ d, c, s0, s1 (the rough opening), k0, k1 (its courses, the gap's the last), door, cased }] }
// A timber: { type: 'log', h (its house), r (its course), d, c, s0, s1, y, w, cuts (as a bottom beam's), ten: [0 | 1, 0 | 1] (a tongue at that end) }
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const TW = { h: 140, jute: 3, pitch: 143, plane: 5, courses: [18, 20], stock: 6000, lap: 200, apart: 600, tongue: 50, jamb: 50, head: 36, pier: 900, inner: 400, over: 2, sill: 6, top: 16, long: 6000, peg: [25, 350] };
export const OPS = { w900: [900, 0], w1200: [1200, 0], w1500: [1500, 0], w1800: [1800, 0], d1000: [1000, 1], d1800: [1800, 1] };   // (the clear width of the casing, mm; a doorway)
export const rowY = (h, r) => h.y + MM(TW.jute + r * TW.pitch);
const e = MM(20), n6 = (v) => +v.toFixed(6);
const key = (p) => `${p.d}:${Math.round(p.c / MM(10))}:${p.r}:${Math.round(p.s0 / MM(10))}:${Math.round(p.s1 / MM(10))}`;

// the timbers a course is made of, for every house whose base is there: [{ g, h (its record or what it would be), id, ready, segs, runs, rows: [[piece]] }]
export function houses(O, n0 = 20) {
  const L = O.all('lhouse'), out = [];
  for (const g of layout(O)) {
    const sills = O.all('sill'), laid = g.pieces.length && g.pieces.every((p) => sills.some((r) => r.d === p.d && Math.abs(r.c - p.c) < e && Math.abs(r.s0 - p.s0) < e && Math.abs(r.s1 - p.s1) < e));
    const J = O.all('joist'), fixed = g.piles.every((r) => r.stage < 4 || r.lag), floored = g.joists.every((p) => J.some((r) => r.d === p.d && Math.abs(r.c - p.c) < e && Math.abs(r.s0 - p.s0) < e));
    const x = (g.big.x0 + g.big.x1) / 2, z = (g.big.z0 + g.big.z1) / 2, y = g.y + MM(g.w), rec = L.find((r) => Math.hypot(r.x - x, r.z - z) < MM(300) && Math.abs(r.y - y) < MM(10));
    const h = rec || { type: 'lhouse', x: n6(x), z: n6(z), y: n6(y), w: g.w, n: n0, on: [], ops: [] }, H = { g, h, id: rec?.id ?? null, ready: !!laid && fixed && floored, laid: !!laid };
    H.segs = segments(g, h); H.runs = runsOf(H.segs.filter((q) => q.outer || q.on)); H.rows = courses(H); out.push(H);
  }
  return out;
}
// the axes cut at their crossings: outer — the house on one side of it only; on — an inner wall chosen
function segments(g, h) {
  const inside = (x, z) => g.fields.some((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1), out = [];
  for (const l of g.lines) {
    const t = [...new Set([l.a, l.b, ...g.lines.filter((m) => m.d !== l.d && m.c > l.a + e && m.c < l.b - e && l.c > m.a - e && l.c < m.b + e).map((m) => m.c)])].sort((a, b) => a - b);
    for (let i = 1; i < t.length; i++) { if (t[i] - t[i - 1] < MM(100)) continue; const s = (t[i] + t[i - 1]) / 2, a = inside(...xz(l, s, MM(200))), b = inside(...xz(l, s, -MM(200))); if (!a && !b) continue;
      const q = { d: l.d, c: l.c, s0: t[i - 1], s1: t[i], outer: a !== b, out: a ? -1 : 1 }; q.on = !q.outer && h.on.some(([d, c, s0, s1]) => d === q.d && Math.abs(c - q.c) < e && s0 < s && s1 > s); out.push(q); }
  }
  return out;
}
function runsOf(segs) {
  const out = []; for (const q of [...segs].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.c - b.c || a.s0 - b.s0))) { const l = out.at(-1); if (l && l.d === q.d && Math.abs(l.c - q.c) < e && q.s0 - l.b < e) { l.b = q.s1; l.segs.push(q); } else out.push({ d: q.d, c: q.c, a: q.s0, b: q.s1, segs: [q] }); }
  for (const l of out) l.X = out.filter((m) => m.d !== l.d && m.c > l.a - e && m.c < l.b + e && l.c > m.a - e && l.c < m.b + e).map((m) => ({ t: m.c, m, end: Math.abs(m.c - l.a) < e ? 0 : Math.abs(m.c - l.b) < e ? 1 : null, ends: Math.abs(l.c - m.a) < e || Math.abs(l.c - m.b) < e })).sort((a, b) => a.t - b.t);
  return out;
}
const goes = (d, r) => (r + (d === 'x' ? 0 : 1)) % 2 === 0;   // (who runs through a crossing in this course)
function courses({ h, runs }) {
  const W = h.w - TW.plane, half = MM(W / 2), rows = [], last = new Map(), lh = MM(TW.lap / 2);
  for (let r = 0; r < h.n; r++) {
    const row = [];
    for (const l of runs) {
      // its stretches: from face to face (through a corner — to the outer face of the other wall; butted — to its near one)
      let from = l.a, t0 = 0; const st = [], go = goes(l.d, r);
      for (const q of l.X) { if (q.end === 0) { const thru = q.ends && go; from = l.a + (thru ? -half : half); t0 = thru ? 0 : 1; } else if (q.end === 1) continue; else if (!q.ends && !go) { st.push([from, q.t - half, t0, 1]); from = q.t + half; t0 = 1; } }
      const q1 = l.X.find((q) => q.end === 1), thru = q1 && q1.ends && go; st.push([from, l.b + (q1 ? (thru ? half : -half) : 0), t0, q1 && !thru ? 1 : 0]);
      // the openings out of them
      let P = st; for (const o of h.ops) if (o.d === l.d && Math.abs(o.c - l.c) < e && r >= o.k0 && r < o.k1) P = P.flatMap(([a, b, p, q]) => (o.s1 <= a || o.s0 >= b ? [[a, b, p, q]] : [[a, o.s0, p, 0], [o.s1, b, 0, q]].filter((v) => v[1] - v[0] > MM(60))));
      // cut to the stock: the half-laps ≥ 600 from the last course's, off the crossings, not over / under an opening
      const was = last.get(l) || [], now = [], bad = h.ops.filter((o) => o.d === l.d && Math.abs(o.c - l.c) < e && r >= o.k0 - 1 && r <= o.k1 + 1);
      for (const [a, b, p, q] of P) {
        let cur = a, lap = null;
        for (let guard = 0; guard < 12; guard++) {
          let j = null;
          if (b - cur > MM(TW.stock) + MM(1)) {
            const ok = (t, k) => t - cur > MM(1000) && b - t > MM(1000) && !(k < 2 && was.some((v) => Math.abs(v - t) < MM(TW.apart))) && !(k < 1 && bad.some((o) => t + lh > o.s0 - MM(250) && t - lh < o.s1 + MM(250))) && !l.X.some((v) => Math.abs(v.t - t) < MM(300));
            const max = cur + MM(TW.stock) - lh, min = Math.max(cur + MM(1000), b - MM(TW.stock) + lh); for (let k = 0; k < 3 && j == null; k++) { for (let t = max; t > cur + MM(1000); t -= MM(50)) if (ok(t, k) && (t >= min || b - cur > 2 * MM(TW.stock) - 2 * lh)) { j = t; if (r % 2 && t - MM(1300) > min && ok(t - MM(1300), k)) j = t - MM(1300); break; } } j ??= max;
          }
          const s1 = j == null ? b : j + lh, cuts = []; if (lap != null) cuts.push([n6(lap - lh), n6(lap + lh), 'b']); if (j != null) cuts.push([n6(j - lh), n6(j + lh), 't']);
          row.push({ type: 'log', r, d: l.d, c: n6(l.c), s0: n6(cur), s1: n6(s1), y: n6(rowY(h, r)), w: W, cuts, ten: [lap == null ? p : 0, j == null ? q : 0], run: l }); if (j == null) break; now.push(j); lap = j; cur = j - lh;
        }
      }
      last.set(l, now);
    }
    // (of a half-lap the lower half first)
    rows.push(row);
  }
  return rows;
}
export const logKey = key;
// where an opening of a clear width fits nearest to s on a run, or why not: → { s0, s1 } | { why: 'none' | 'crowd' }
export function fitOp(H, l, s, clear) {
  const W = MM(clear + 2 * TW.jamb), outer = l.segs[0].outer, pier = MM(outer ? TW.pier : TW.inner), half = MM(H.h.w / 2);
  const stops = [...l.X.map((q) => (q.end === 0 ? [q.t - 1, q.t - half + pier] : q.end === 1 ? [q.t + half - pier, q.t + 1] : [q.t - half - MM(TW.inner), q.t + half + MM(TW.inner)])), ...H.h.ops.filter((o) => o.d === l.d && Math.abs(o.c - l.c) < e).map((o) => [o.s0 - pier, o.s1 + pier])].sort((a, b) => a[0] - b[0]);
  let best = null, cur = l.a; const tryIt = (a, b) => { if (b - a < W - 1e-7) return; const m = Math.max(a + W / 2, Math.min(b - W / 2, Math.round(s / MM(50)) * MM(50))); if (best == null || Math.abs(m - s) < Math.abs(best - s)) best = m; };
  for (const [a, b] of stops) { tryIt(cur, a); cur = Math.max(cur, b); } tryIt(cur, l.b);
  if (best == null) return { why: 'none' }; if (Math.abs(best - s) > W / 2 + MM(900)) return { why: 'crowd' }; return { s0: n6(best - W / 2), s1: n6(best + W / 2) };
}
// the longest stretch of an outer wall with no wall across it, mm
export const longest = (H) => Math.max(0, ...H.runs.filter((l) => l.segs[0].outer).flatMap((l) => { const t = [l.a, ...l.X.map((q) => q.t), l.b].sort((a, b) => a - b); return t.slice(1).map((v, i) => (v - t[i]) / S); }));
// the pegs of a timber: along it, mm-true: by its ends, then ≤ 1,5 m apart, a course's off the last one's
// (three courses in turn: a peg goes 350 down, 60 of it in the course under the next — not onto the head of the one there; over an opening none, it would come out of the gap)
export function pegsOf(p, ops = []) {
  const L = p.s1 - p.s0, m = Math.min(300, L / S * 0.25), off = Math.min(90, L / S * 0.08), k = p.r % 3, a = MM(m + off * k), b = MM(m + off * (2 - k)), n = Math.max(1, Math.ceil((L - a - b) / MM(1500) - 1e-6)), bad = ops.filter((o) => o.d === p.d && Math.abs(o.c - p.c) < e && p.r >= o.k1 && p.r <= o.k1 + 1);
  return Array.from({ length: n + 1 }, (_, i) => p.s0 + a + (L - a - b) * i / n).filter((s) => !bad.some((o) => s > o.s0 - MM(60) && s < o.s1 + MM(60)));
}
export const pegLen = (r) => (r ? TW.peg[1] : 240);   // (the first course's: into the bottom beam, not out of it)
// what of its course a timber comes down onto or into: the lower half of its lap, the walls its tongues go into
export function needs(p, row) {
  const out = []; for (const i of [0, 1]) if (p.ten[i]) { const s = i ? p.s1 : p.s0, q = row.find((v) => v.d !== p.d && Math.abs(v.c - s) < MM(p.w / 2 + 20) && v.s0 < p.c + e && v.s1 > p.c - e); if (q) out.push(q); }
  for (const [a, b, k] of p.cuts) if (k === 'b') { const q = row.find((v) => v !== p && v.d === p.d && Math.abs(v.c - p.c) < e && v.cuts.some((c) => c[2] === 't' && Math.abs(c[0] - a) < e)); if (q) out.push(q); } return out;
}

// ---- for the rest of the game: the timbers as pieces of a wall (p, s, q as a brick's) ----
const QX = [0, 0, 0, 1], QZ = [0, -Math.SQRT1_2, 0, Math.SQRT1_2]; let _c = null;
export function timberUnits(O) {
  if (_c && _c.O === O && _c.v === O.ver) return _c.L;
  const H = new Map(O.all('lhouse').map((h) => [h.id, h])), L = [], put = (r, s0, s1, y, h, w, x = {}) => { const [px, pz] = xz(r, (s0 + s1) / 2); L.push({ id: r.id, kind: 'timber', p: [px, y + MM(h / 2), pz], s: [s1 - s0, MM(h), MM(w)], q: r.d === 'x' ? QX : QZ, bedT: MM(TW.jute), ...x }); };
  for (const r of O.all('log')) { let { s0, s1 } = r; for (const o of H.get(r.h)?.ops || []) if (o.cased && o.d === r.d && Math.abs(o.c - r.c) < e && r.r >= o.k0 && r.r < o.k1 - 1) { if (Math.abs(s1 - o.s0) < e) s1 += MM(TW.jamb); if (Math.abs(s0 - o.s1) < e) s0 -= MM(TW.jamb); } put(r, s0, s1, r.y, TW.h, r.w, { log: r }); }
  for (const h of H.values()) for (const o of h.ops) if (o.cased) put({ ...o, id: h.id }, o.s0, o.s1, rowY(h, o.k1 - 1), TW.head, h.w - TW.plane, { bedT: 0 });
  _c = { O, v: O.ver, L }; return L;
}
export const wallUnits = (O) => { const T = timberUnits(O), U = O.all('unit'); return T.length ? [...U, ...T] : U; };
// the rough opening at a place, not lined yet (no window goes in it)
export const uncased = (O, x, z) => O.all('lhouse').some((h) => h.ops.some((o) => { const s = o.d === 'x' ? x : z, v = o.d === 'x' ? z : x; return !o.cased && Math.abs(v - o.c) < MM(200) && s > o.s0 && s < o.s1; }));
// the floor of the timber house over / by a place: the top of its joists, or null
export const timberFloor = (O, x, z) => { for (const h of O.all('lhouse')) for (const f of O.all('spfield')) if (Math.abs(f.top - h.y) < MM(400) && x > f.x0 - MM(300) && x < f.x1 + MM(300) && z > f.z0 - MM(300) && z < f.z1 + MM(300)) return h.y; return null; };

// ---- how it looks ----
let _m = null;
export function wallMats(tex) { if (_m) return _m; const W = woodMats(tex), M = (o) => new THREE.MeshStandardMaterial(o); return (_m = { wood: W.joist, end: W.end, jute: M({ color: 0x9a7b4c, roughness: 1 }), peg: M({ color: 0xcdb287, roughness: 0.8 }), steel: M({ color: 0x8f9498, roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide }), dark: M({ color: 0x2a1c10, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) }); }
const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), place = (g, d, c) => { if (d === 'z') g.rotateY(-Math.PI / 2); return g.translate(d === 'x' ? 0 : c, 0, d === 'x' ? c : 0); };
// a timber: [its sides (and its tongues), its sawn ends]
export function logGeo(p) {
  const [a, b] = timberGeo(p, p.w, TW.h, p.r * 7.3 + 1), T = []; for (const i of [0, 1]) if (p.ten?.[i]) { const l = MM(TW.tongue - 2), g = box(l, MM(TW.h + 1), MM(50), i ? p.s1 + l / 2 : p.s0 - l / 2, p.y + MM(TW.h / 2 + 0.5), 0).toNonIndexed(), u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 0.03, u.getY(k) * 0.03 + 0.04); T.push(place(g, p.d, p.c)); }
  if (!T.length) return [a, b]; const m = mergeGeometries([a, ...T]); a.dispose(); for (const q of T) q.dispose(); return [m, b];
}
export function logGroup(p, tex) { const m = wallMats(tex), g = new THREE.Group(), [x, z] = xz(p, (p.s0 + p.s1) / 2); logGeo(p).forEach((q, i) => { q.translate(-x, -p.y, -z); const o = new THREE.Mesh(q, i ? m.end : m.wood); o.castShadow = o.receiveShadow = true; g.add(o); }); return g; }
// the jute under a timber: 130 wide, its edge seen in the joint
export const juteGeo = (p) => place(box(p.s1 - p.s0 - MM(4), MM(TW.jute + 1), MM(p.w - 9), (p.s0 + p.s1) / 2, p.y - MM(TW.jute / 2), 0), p.d, p.c);
// a joint half-lapped / a tongue not covered yet: its groove, dark, in the timber beside
const grooves = (p) => [0, 1].filter((i) => p.ten?.[i]).map((i) => ({ d: p.d, c: p.c, s: i ? p.s1 : p.s0, o: i ? 1 : -1, y: p.y }));
// (full: the tongue is in it — only the 2,5 mm round it seen)
const grooveGeo = (g) => { const l = MM(TW.tongue + 5); if (g.full) { const y = g.y + MM(TW.h / 2 + 0.6), m = [[l, 3, l / 2, 26.5], [l, 3, l / 2, -26.5], [MM(3), 56, l - MM(1.5), 0]].map(([sx, sz, s, v]) => box(sx, MM(TW.h), MM(sz), g.s + g.o * s, y, MM(v))), q = mergeGeometries(m); for (const v of m) v.dispose(); return place(q, g.d, g.c); } return place(box(l, MM(TW.h), MM(55), g.s + g.o * (l / 2 - MM(0.8)), g.y + MM(TW.h / 2 + 0.6), 0), g.d, g.c); };
// the casing of an opening: [the left jamb, the right one, the head, the jute over it]
export function caseGeos(h, o) {
  const w = MM(h.w - TW.plane), y0 = rowY(h, o.k0) - (o.k0 ? MM(TW.jute) : MM(TW.jute)), y1 = rowY(h, o.k1 - 1), J = MM(TW.jamb), top = y1 + MM(TW.head), yT = rowY(h, o.k1) - MM(TW.jute);
  const B = (s0, s1, a, b, d) => { const g = timberGeo({ type: 'case', d: o.d, c: o.c, s0, s1, y: a, cuts: [] }, d / S, (b - a) / S, s0 * 91); return mergeGeometries(g); };
  // (a jamb stands: its grain runs up it)
  const up = (s) => { const L = y1 - y0, g = mergeGeometries(timberGeo({ type: 'case', d: 'x', c: 0, s0: 0, s1: L, y: 0, cuts: [] }, w / S, TW.jamb, s * 77)); g.rotateZ(Math.PI / 2).translate(s + J, y0, 0); return place(g, o.d, o.c); };
  return [up(o.s0), up(o.s1 - J), B(o.s0 + MM(1), o.s1 - MM(1), y1, top, w), place(box(o.s1 - o.s0 - MM(2), yT - top, w - MM(16), (o.s0 + o.s1) / 2, (yT + top) / 2, 0), o.d, o.c)];
}
export const pegGeo = (l) => new THREE.CylinderGeometry(MM(TW.peg[0] / 2), MM(TW.peg[0] / 2 - 1), MM(l), 14).translate(0, -MM(l / 2), 0);
// the auger Ø25: a core and one ribbon wound round it, its point at y = 0, going up
export function augerGeo(l = 430) {
  const n = 160, P = [], I = [], r0 = MM(4), r1 = MM(12.3); for (let i = 0; i <= n; i++) { const a = i / n * (l - 60) / 32 * 2 * Math.PI, y = MM(4 + (l - 60) * i / n); for (const [r, h] of [[r0, 0], [r1, 0], [r1, MM(5)], [r0, MM(5)]]) P.push(Math.cos(a) * r, y + h, -Math.sin(a) * r); if (i < n) { const b = i * 4; for (const [p, q] of [[0, 1], [1, 2], [2, 3]]) I.push(b + p, b + q, b + 4 + q, b + p, b + 4 + q, b + 4 + p); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const a = g.toNonIndexed(); a.computeVertexNormals(); const c = new THREE.CylinderGeometry(r0, MM(1), MM(l), 10).translate(0, MM(l / 2), 0).toNonIndexed(); c.deleteAttribute('uv'); const m = mergeGeometries([a, c]); g.dispose(); a.dispose(); c.dispose(); return m;
}

export class TimberView {
  constructor(app, tex) {
    this.app = app; this.tex = tex; this.group = new THREE.Group(); this.group.name = 'timber'; this.geo = new Map(); this.dirty = true; this.ids = new Set(); this.hide = new Set();
    app.objects.on((id, rec) => { if (rec ? rec.type === 'log' || rec.type === 'lhouse' : this.ids.has(id)) this.dirty = true; });
  }
  _make() {
    this.built = true; const m = wallMats(this.tex), K = (mat, sh = true) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); o.castShadow = sh; o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; };
    this.wood = K(m.wood); this.ends = K(m.end); this.jute = K(m.jute, false); this.dark = K(m.dark, false); this.boards = K(m.wood); this.pegs = new THREE.InstancedMesh(new THREE.CylinderGeometry(MM(12.5), MM(12.5), MM(2), 14), m.peg, 3000); this.pegs.count = 0; this.pegs.frustumCulled = false; this.pegs.receiveShadow = true; this.group.add(this.pegs);
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), mats().cord); this.lines.frustumCulled = false; this.lines.userData.noPick = true; this.lines.raycast = () => {}; this.app.scene.add(this.lines);
  }
  // the lines of the tool's stage: boxes [{ d, c, s0, s1, y0, y1, w }]
  setPlan(list) {
    const k = list?.length ? list.map((p) => [p.d, p.c, p.s0, p.s1, p.y0, p.y1].map((v) => (+v ? v.toFixed(4) : v)).join()).join('|') : ''; if (k === this._pk) return; this._pk = k; if (!this.built) { if (!k) return; this._make(); }
    const P = []; for (const p of list || []) { const v = MM(p.w) / 2, c = [[p.s0, -v], [p.s1, -v], [p.s1, v], [p.s0, v]].map(([s, q]) => xz(p, s, q)); for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; for (const y of [p.y0, p.y1]) P.push(a[0], y, a[1], b[0], y, b[1]); P.push(a[0], p.y0, a[1], a[0], p.y1, a[1]); } }
    this.lines.geometry.dispose(); this.lines.geometry = new THREE.BufferGeometry(); this.lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.lines.visible = P.length > 0;
  }
  update() {
    if (!this.dirty) return; this.dirty = false; const O = this.app.objects, logs = O.all('log'), H = O.all('lhouse'); this.ids = new Set([...logs, ...H].map((r) => r.id)); if (!this.built) { if (!logs.length) return; this._make(); }
    // (each timber's shape made once: a house has a hundred and more)
    for (const [id, q] of this.geo) if (!this.ids.has(id)) { q.forEach((g) => g.dispose()); this.geo.delete(id); } for (const r of logs) if (!this.geo.has(r.id)) this.geo.set(r.id, [...logGeo(r), juteGeo(r)]);
    const set = (o, L, own) => { o.geometry.dispose(); o.geometry = L.length ? mergeGeometries(L) : new THREE.BufferGeometry(); o.visible = L.length > 0; if (own) for (const q of L) q.dispose(); }, G = [...this.geo].filter(([id]) => !this.hide.has(id)).map(([, q]) => q);
    set(this.wood, G.map((q) => q[0])); set(this.ends, G.map((q) => q[1])); set(this.jute, G.map((q) => q[2]));
    const C = [], F = []; for (const h of H) for (const o of h.ops) if (o.cased) { const g = caseGeos(h, o); C.push(g[0], g[1], g[2]); F.push(g[3]); } set(this.boards, C, true);
    if (F.length) { const q = mergeGeometries([this.jute.geometry, ...F]); this.jute.geometry.dispose(); this.jute.geometry = q; for (const g of F) g.dispose(); }
    // (the pegs' heads and the grooves waiting for a tongue: of each house's last courses only — the rest are covered)
    const top = new Map(); for (const r of logs) top.set(r.h, Math.max(top.get(r.h) ?? -1, r.r)); let n = 0; const M = new THREE.Matrix4(); for (const r of logs) if (r.r >= top.get(r.h) - 1 || H.find((h) => h.id === r.h)?.ops.some((o) => r.r === o.k0 - 1)) for (const s of pegsOf(r, H.find((h) => h.id === r.h)?.ops)) { if (n >= 3000) break; const [x, z] = xz(r, s); this.pegs.setMatrixAt(n++, M.makeTranslation(x, r.y + MM(TW.h - 0.4), z)); } this.pegs.count = n; this.pegs.instanceMatrix.needsUpdate = true;
  }
  setGrooves(list) { if (!this.built) { if (!list.length) return; this._make(); } const k = list.map((g) => [g.d, g.c, g.s, g.y, g.full].join()).join('|'); if (k === this._gk) return; this._gk = k; const L = list.map(grooveGeo); this.dark.geometry.dispose(); this.dark.geometry = L.length ? mergeGeometries(L) : new THREE.BufferGeometry(); this.dark.visible = L.length > 0; for (const g of L) g.dispose(); }
}
export { grooves };
