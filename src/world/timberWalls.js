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
    // the slots: for the tongues that come into it — [where, from which side]; at an opening — for its casing's key
    for (const p of row) { p.sl = []; p.gr = [0, 0]; for (const o of h.ops) if (o.d === p.d && Math.abs(o.c - p.c) < e && r >= o.k0 && r < o.k1) { if (Math.abs(p.s1 - o.s0) < e) p.gr[1] = 1; if (Math.abs(p.s0 - o.s1) < e) p.gr[0] = 1; } }
    for (const p of row) for (const i of [0, 1]) if (p.ten[i]) into(p, i, row)?.sl.push([p.c, i ? -1 : 1]);
    rows.push(row);
  }
  return rows;
}
const into = (p, i, row) => { const s = i ? p.s1 : p.s0; return row.find((v) => v.d !== p.d && Math.abs(v.c - s) < MM(p.w / 2 + 20) && v.s0 < p.c + e && v.s1 > p.c - e); };   // (the timber its tongue goes into)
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
  const out = []; for (const i of [0, 1]) if (p.ten[i]) { const q = into(p, i, row); if (q) out.push(q); }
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
export const rnd = (...a) => { const v = Math.sin(a.reduce((q, w, i) => q + w * [91.7, 37.3, 11.13, 53.9][i], 0.7)) * 43758.5; return v - Math.floor(v); };
const canvas = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
const texOf = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
// the sawn ends: four of them (the heart in the middle, by an edge, out of the timber; without a check, with one or two)
function endTex() {
  if (typeof document === 'undefined') return null; const N = 256, c = canvas(2 * N), g = c.getContext('2d', { willReadFrequently: true });
  [[0.52, 0.47, []], [0.3, 0.86, [[4.2, 95]]], [1.3, -0.25, []], [0.62, 0.3, [[1.9, 70], [3.4, 45]]]].forEach(([hx, hy, ck], q) => {
    const I = g.createImageData(N, N); for (let i = 0; i < N * N; i++) { const x = i % N - hx * N, y = Math.floor(i / N) - hy * N, a = Math.atan2(y, x), d = Math.hypot(x, y * 1.06) * (1 + 0.025 * Math.sin(a * 3 + q) + 0.012 * Math.sin(a * 7)), f = (d / (6.4 + q * 0.6)) % 1, late = Math.max(0, 1 - Math.abs(f - 0.82) / 0.2), n = Math.random() * 10, k = 1 - 0.36 * late - (d < 4 ? 0.25 : 0) - 0.05 * (Math.sin(a * 140) > 0.7); I.data.set([200 * k + n, 166 * k + n, 124 * k + n * 0.8, 255], i * 4); }
    const ox = q % 2 * N, oy = (q >> 1) * N; g.putImageData(I, ox, oy); g.save(); g.beginPath(); g.rect(ox, oy, N, N); g.clip(); g.strokeStyle = 'rgba(70,48,28,.7)'; for (const [a, l] of ck) { g.lineWidth = 1.7; g.beginPath(); g.moveTo(ox + hx * N, oy + hy * N); g.lineTo(ox + hx * N + Math.cos(a) * l * 0.5 + 2, oy + hy * N + Math.sin(a) * l * 0.5); g.lineTo(ox + hx * N + Math.cos(a) * l, oy + hy * N + Math.sin(a) * l); g.stroke(); } g.restore();
  }); return texOf(c);
}
// jute / tow: grey-beige fibres every which way along it, a dark sliver of the stalk here and there (350 mm of it)
function juteTex() {
  if (typeof document === 'undefined') return null; const N = 512, c = canvas(N), g = c.getContext('2d'); g.fillStyle = 'rgb(150,129,101)'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 5200; i++) { const x = Math.random() * N, y = Math.random() * N, l = 30 + Math.random() * 60, a = (Math.random() - 0.5) * 1.5, k = 0.72 + Math.random() * 0.55, b = (Math.random() - 0.5) * 24; g.strokeStyle = `rgba(${168 * k},${145 * k},${113 * k},.6)`; g.lineWidth = 0.6 + Math.random() * 1; for (const [dx, dy] of [[0, 0], [x > N / 2 ? -N : N, 0], [0, y > N / 2 ? -N : N]]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.quadraticCurveTo(x + dx + l / 2 * Math.cos(a) - b * Math.sin(a), y + dy + l / 2 * Math.sin(a) + b, x + dx + l * Math.cos(a), y + dy + l * Math.sin(a)); g.stroke(); } }
  for (let i = 0; i < 130; i++) { const x = Math.random() * N, y = Math.random() * N, a = Math.random() * 3; g.strokeStyle = 'rgba(78,60,40,.75)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke(); } return texOf(c);
}
// the end of a roll Ø240: its turns every 7 mm, the hole Ø50
function rollTex() { if (typeof document === 'undefined') return null; const N = 512, c = canvas(N), g = c.getContext('2d'), R = N / 2; g.fillStyle = 'rgb(158,136,106)'; g.fillRect(0, 0, N, N); g.strokeStyle = 'rgba(74,58,40,.8)'; g.lineWidth = 3; g.beginPath(); for (let a = 0; a < 2 * Math.PI * 14; a += 0.08) { const r = (24 + 7 * a / (2 * Math.PI)) / 120 * R; g.lineTo(R + Math.cos(a) * r, R + Math.sin(a) * r); } g.stroke(); g.fillStyle = 'rgb(28,22,16)'; g.beginPath(); g.arc(R, R, 25 / 120 * R, 0, 7); g.fill(); return texOf(c); }
let _m = null;
export function wallMats(tex) {
  if (_m) return _m; const B = woodMats(tex), M = (o) => new THREE.MeshStandardMaterial(o), wood = B.joist.clone(), C = (r, g, b) => new THREE.Color().setRGB(r, g, b); wood.vertexColors = true;
  return (_m = { wood, end: M({ map: endTex(), roughness: 0.95, color: C(0.62, 0.64, 0.76), vertexColors: true }), jute: M({ map: juteTex(), roughness: 1, vertexColors: true, side: THREE.DoubleSide }), roll: M({ map: rollTex(), roughness: 1 }), peg: M({ map: B.end.map, color: C(0.62, 0.64, 0.8), roughness: 0.85 }), steel: M({ color: 0x8f9498, roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide }), dark: M({ color: 0x2a1c10, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) });
}
export const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), place = (g, d, c) => { if (d === 'z') g.rotateY(-Math.PI / 2); return g.translate(d === 'x' ? 0 : c, 0, d === 'x' ? c : 0); };
export const paint = (g, r = 1, gr = r, b = r) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([r, gr, b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (q !== g) g.dispose(); return q; };
export const join = (L) => { if (L.length === 1) return L[0]; const m = mergeGeometries(L); for (const q of L) q.dispose(); return m; };
// each timber its own tone: ± 7,5 % lighter or darker, ± 2 % warmer (as seen; the colour is linear)
export function toneOf(p) { const k = 1 + (rnd(p.c, p.s0, p.r) - 0.5) * 0.15, w = (rnd(p.s0, p.r, p.c) - 0.5) * 0.04; return [(k * (1 + w)) ** 2.2, k ** 2.2, (k * (1 - w)) ** 2.2]; }
const HOLE = 13.5, SUNK = 10, CH = 4, SLOT = 55, SHY = 2.5, TILE = 1890, ROW = TILE / 13;
class Faces {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tri(P, n, U, c) { for (const i of [0, 1, 2]) { this.p.push(...P[i]); this.n.push(...n); this.u.push(...U[i]); this.c.push(...c); } }
  poly(P, n, U, c) { const a = P[0], b = P[1], d = P[2], x = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])], f = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0; for (let i = 1; i + 1 < P.length; i++) { const T = f ? [0, i + 1, i] : [0, i, i + 1]; this.tri(T.map((q) => P[q]), n, T.map((q) => U[q]), c); } }
  geo(p) { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.scale(S, S, S); g.translate(p.s0, p.y, 0); return place(g, p.d, p.c); }
}
// where on the photo a face's point is (f: 0 top, 1 bottom, 2 / 3 the sides; t: 0…1 across it): each face its own plank
const grain = (p) => { const h0 = rnd(p.c, p.s0, p.r * 7.3 + 1); return (f, s, t) => { const dim = f < 2 ? p.w : TW.h, F = Math.min(0.96, dim / ROW), off = 0.02 + (0.96 - F) * ((h0 * 7 + f * 0.31) % 1); return [s / (TILE * dim / (ROW * F)) + h0 * 3 + f * 0.37, ((Math.floor(h0 * 13) + f * 4) % 13 + off + F * t) / 13]; }; };
// a timber as it is cut: its half-laps, its tongues, the slots the others' tongues go into, the groove at an opening, its long edges eased 4 × 45°, the holes of its
// pegs (pegs: where) → [its sides, its sawn ends]. (Worked out in mm from its end; v across it, turned with it.)
export function logGeo(p, pegs = null) {
  const L = (p.s1 - p.s0) / S, H = TW.h, w = p.w / 2, sg = p.d === 'x' ? 1 : -1, at = (s) => (s - p.s0) / S, side = new Faces(), end = new Faces(), uv = grain(p), tone = toneOf(p), dim = (k) => tone.map((q) => q * k), et = tone.map((q) => 1 + (q - 1) * 0.5), ed = (k) => et.map((q) => q * k);
  const a0 = p.ten?.[0] ? SHY : 0, b0 = L - (p.ten?.[1] ? SHY : 0), cuts = (p.cuts || []).map(([a, b, k]) => [at(a), at(b), k]).map(([a, b, k]) => [a > 1 ? a - 1 : -1, b < L - 1 ? b + 1 : L + 1, k]), slots = (p.sl || []).map(([s, q]) => [at(s) - SLOT / 2, at(s) + SLOT / 2, q * sg]), br = [a0, b0];
  if (p.gr?.[0]) br.push(SLOT); if (p.gr?.[1]) br.push(L - SLOT); for (const [a, b] of [...cuts, ...slots]) br.push(a, b); const B = [...new Set(br.filter((q) => q >= a0 && q <= b0))].sort((a, b) => a - b), st = [];
  for (let i = 1; i < B.length; i++) { const a = B[i - 1], b = B[i], m = (a + b) / 2; if (b - a < 0.2) continue; let y0 = 0, y1 = H; for (const [c, d, k] of cuts) if (m > c && m < d) { if (k === 't') y1 = H / 2; else y0 = H / 2; } let v = [[-w, w]]; const q = slots.filter((o) => m > o[0] && m < o[1]); if (q.length) v = [[q.some((o) => o[2] < 0) ? -w + SLOT : -w, q.some((o) => o[2] > 0) ? w - SLOT : w]]; if ((p.gr?.[0] && m < SLOT) || (p.gr?.[1] && m > L - SLOT)) v = [[-w, -SLOT / 2], [SLOT / 2, w]]; st.push({ a, b, y0, y1, v }); }
  if (p.ten?.[0]) st.unshift({ a: 2 - TW.tongue, b: a0, y0: 0, y1: H, v: [[-25, 25]] }); if (p.ten?.[1]) st.push({ a: b0, b: L + TW.tongue - 2, y0: 0, y1: H, v: [[-25, 25]] });
  const turn = Math.floor(rnd(p.r, p.c, p.s0) * 16), same = (q, o) => q && o && q.y0 === o.y0 && q.y1 === o.y1 && q.v.flat().join() === o.v.flat().join();
  st.forEach((q, i) => { for (const [v0, v1] of q.v) {
    const c0 = v0 === -w ? CH : 0, c1 = v1 === w ? CH : 0, bt = q.y0 === 0, tp = q.y1 === H, lo = (c) => q.y0 + (bt ? c : 0), hi = (c) => q.y1 - (tp ? c : 0), T = (v) => (v + w) / (2 * w);
    for (const [v, c, n, f] of [[v0, c0, -1, 3], [v1, c1, 1, 2]]) { const k = Math.abs(v) === w || Math.abs(v) === 25 ? tone : dim(0.3), y0 = lo(c), y1 = hi(c); side.poly([[q.a, y0, v], [q.b, y0, v], [q.b, y1, v], [q.a, y1, v]], [0, 0, n], [uv(f, q.a, y0 / H), uv(f, q.b, y0 / H), uv(f, q.b, y1 / H), uv(f, q.a, y1 / H)], k);
      if (c) for (const [on, y, d] of [[bt, 0, 1], [tp, H, -1]]) if (on) side.poly([[q.a, y + d * c, v], [q.b, y + d * c, v], [q.b, y, v - n * c], [q.a, y, v - n * c]], [0, -d * Math.SQRT1_2, n * Math.SQRT1_2], [uv(f, q.a, y / H), uv(f, q.b, y / H), uv(f, q.b, (y + d * c) / H), uv(f, q.a, (y + d * c) / H)], dim(d < 0 ? 0.4 : 0.8)); }   // (the upper one catches the sky: darker, or the joints read as light lines from afar)
    { const y = q.y0, u0 = v0 + (bt ? c0 : 0), u1 = v1 - (bt ? c1 : 0); side.poly([[q.a, y, u0], [q.b, y, u0], [q.b, y, u1], [q.a, y, u1]], [0, -1, 0], [uv(1, q.a, T(u0)), uv(1, q.b, T(u0)), uv(1, q.b, T(u1)), uv(1, q.a, T(u1))], tone); }
    const y = q.y1, u0 = v0 + (tp ? c0 : 0), u1 = v1 - (tp ? c1 : 0), hs = tp && pegs ? pegs.map(at).filter((s) => s > q.a + 20 && s < q.b - 20) : [];
    if (!hs.length) side.poly([[q.a, y, u0], [q.b, y, u0], [q.b, y, u1], [q.a, y, u1]], [0, 1, 0], [uv(0, q.a, T(u0)), uv(0, q.b, T(u0)), uv(0, q.b, T(u1)), uv(0, q.a, T(u1))], tone);
    else {
      const sh = new THREE.Shape([[q.a, -u1], [q.b, -u1], [q.b, -u0], [q.a, -u0]].map((o) => new THREE.Vector2(...o))); for (const s of hs) { const h = new THREE.Path(); h.absarc(s, 0, HOLE, 0, Math.PI * 2, true); sh.holes.push(h); }
      const g = new THREE.ShapeGeometry(sh, 8), P = g.attributes.position, I = g.index; for (let k = 0; k < I.count; k += 3) { const V = [0, 1, 2].map((o) => { const j = I.getX(k + o); return [P.getX(j), y, -P.getY(j)]; }); side.poly(V, [0, 1, 0], V.map((o) => uv(0, o[0], T(o[2]))), tone); } g.dispose();
      // (the wall of the hole and, round the peg's head, its dark)
      for (const s of hs) { const R = Array.from({ length: 16 }, (_, k) => [s + Math.cos(k * Math.PI / 8) * HOLE, Math.sin(k * Math.PI / 8) * HOLE, k]); R.forEach(([x, z, k], j) => { const [x1, z1] = R[(j + 1) % 16]; side.poly([[x, y, z], [x1, y, z1], [x1, y - 14, z1], [x, y - 14, z]], [-Math.cos((k + 0.5) * Math.PI / 8), 0, -Math.sin((k + 0.5) * Math.PI / 8)], [0, 1, 2, 3].map(() => uv(0, x, 0.5)), dim(0.16)); }); side.poly(R.map(([x, z]) => [x, y - 13.5, z]), [0, 1, 0], R.map(([x]) => uv(0, x, 0.5)), dim(0.07)); }
    }
    // its ends, where the next stretch is not the same
    for (const [x, n, o] of [[q.a, -1, st[i - 1]], [q.b, 1, st[i + 1]]]) if (!same(q, o)) { const l0 = lo(0), h1 = hi(0), C0 = bt ? c0 : 0, C1 = bt ? c1 : 0, D0 = tp ? c0 : 0, D1 = tp ? c1 : 0, R = [[v0 + C0, l0], [v1 - C1, l0], [v1, l0 + C1], [v1, h1 - D1], [v1 - D1, h1], [v0 + D0, h1], [v0, h1 - D0], [v0, l0 + C0]], cell = (turn + (n > 0 ? 1 : 0) * 5) % 4, rot = (turn >> 2) + (n > 0 ? 1 : 0), deep = o && (o.v.length > q.v.length || o.v[0][1] - o.v[0][0] !== q.v[0][1] - q.v[0][0]) && Math.abs(q.v[0][0]) !== 25;
      end.poly(R.map(([v, y]) => [x, y, v]), [n, 0, 0], R.map(([v, y]) => { let a = v / (2 * w), b = y / H - 0.5; for (let k = 0; k < rot % 4; k++) [a, b] = [-b, a]; return [(cell % 2 + 0.5 + a * 0.98) / 2, ((cell >> 1) + 0.5 + b * 0.98) / 2]; }), ed(deep ? 0.35 : 1)); }
  } });
  return [side.geo(p), end.geo(p)];
}
// a check along a timber's side, one timber in three: 1–2 mm wide, 0,4–1,5 m long, by the middle of its height
export function checkGeo(p) {
  const L = (p.s1 - p.s0) / S; if (L < 1200 || rnd(p.r, p.s0, p.c, 3) > 0.34) return null; const F = new Faces(), w = p.w / 2 + 0.25, l = Math.min(400 + 1100 * rnd(p.c, p.r, 5), L - 700), a = 350 + (L - 700 - l) * rnd(p.s0, p.r, 9), y = TW.h * (0.42 + 0.16 * rnd(p.r, p.c, 2)), n = Math.max(6, Math.round(l / 90)), Y = (i) => y + 5 * Math.sin(i * 0.9 + p.r) + 3 * Math.sin(i * 2.3), T = (i) => 0.15 + 0.85 * Math.sin(Math.PI * i / n);
  for (const v of [-1, 1]) for (let i = 0; i < n; i++) F.poly([[a + l * i / n, Y(i) - T(i), v * w], [a + l * (i + 1) / n, Y(i + 1) - T(i + 1), v * w], [a + l * (i + 1) / n, Y(i + 1) + T(i + 1), v * w], [a + l * i / n, Y(i) + T(i), v * w]], [0, 0, v], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1]); return F.geo(p);
}
// jute as it lies: its uv in mm of the photo, its edges in the joint darker (k)
const JW = 350, juted = (g, k = 1) => { const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal, U = q.attributes.uv; if (q !== g) g.dispose(); const C = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const up = Math.abs(N.getY(i)) > 0.5, c = (up ? 1 : 0.2) * k; U.setXY(i, P.getX(i) / S / JW, (up ? P.getZ(i) : P.getY(i) + P.getZ(i)) / S / JW); C.set([c, c, c], i * 3); } q.setAttribute('color', new THREE.BufferAttribute(C, 3)); return q; };
export const JUTE = 7;   // (mm, before a timber is on it)
// the jute under a timber: 130 wide, back from the faces
export const juteGeo = (p) => place(juted(box(p.s1 - p.s0 - MM(4), MM(TW.jute), MM(p.w - 15), (p.s0 + p.s1) / 2, p.y - MM(TW.jute / 2), 0)), p.d, p.c);
// in a corner: round the tongue and in its shoulders
export function cornerJute(p) {
  const L = []; for (const i of [0, 1]) if (p.ten?.[i]) { const o = i ? 1 : -1, s = i ? p.s1 : p.s0, y = p.y + MM(TW.h / 2), h = MM(TW.h - 1), B = (l, z, a, v) => L.push(juted(box(MM(l), h, MM(z), s + o * MM(a), y, MM(v)), 0.7)); B(48, 2.4, 24, 26.3); B(48, 2.4, 24, -26.3); B(6, 55, 51.5, 0); const z = (p.w - 15 - 55) / 2; B(SHY, z, -SHY / 2, 27.5 + z / 2); B(SHY, z, -SHY / 2, -27.5 - z / 2); }
  return L.length ? place(join(L), p.d, p.c) : null;
}
// the disc of its top over a peg's hole, till it is bored
const plugGeo = (p, s) => { const F = new Faces(), uv = grain(p), x = (s - p.s0) / S, R = Array.from({ length: 24 }, (_, k) => [x + Math.cos(k * Math.PI / 12) * (HOLE + 0.3), Math.sin(k * Math.PI / 12) * (HOLE + 0.3)]); F.poly(R.map(([a, v]) => [a, TW.h, v]), [0, 1, 0], R.map(([a, v]) => uv(0, a, v / p.w + 0.5)), toneOf(p)); return F.geo(p); };
// a timber in the hands: about its middle, at its underside; pegs: its holes, plugged (userData.plugs)
export function logGroup(p, tex, pegs = []) {
  const m = wallMats(tex), g = new THREE.Group(), [x, z] = xz(p, (p.s0 + p.s1) / 2), add = (q, mat, sh = true) => { if (!q) return null; q.translate(-x, -p.y, -z); const o = new THREE.Mesh(q, mat); o.castShadow = sh; o.receiveShadow = true; g.add(o); return o; };
  const [a, b] = logGeo(p, pegs); add(a, m.wood); add(b, m.end); add(checkGeo(p), m.dark, false); add(cornerJute(p), m.jute, false); g.userData.plugs = pegs.map((s) => add(plugGeo(p, s), m.wood, false)); return g;
}
// a roll of jute, its axis across the wall: the turns of its ends are kept 7 mm whatever its radius is (roll(r), mm)
export function juteRoll(p, tex) {
  const m = wallMats(tex), g = new THREE.CylinderGeometry(1, 1, MM(130), 28).rotateX(Math.PI / 2), C = g.attributes.uv, N = g.attributes.normal, P = g.attributes.position, cap = [], n = P.count, col = new Float32Array(n * 3).fill(1); for (let i = 0; i < n; i++) if (Math.abs(N.getZ(i)) > 0.5) cap.push([i, P.getX(i), P.getY(i)]); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (p.d === 'z') g.rotateY(-Math.PI / 2);
  const o = new THREE.Mesh(g, [m.jute, m.roll, m.roll]); o.userData.roll = (r) => { o.scale.set(p.d === 'x' ? MM(r) : 1, MM(r), p.d === 'x' ? 1 : MM(r)); for (const [i, x, y] of cap) C.setXY(i, 0.5 + x * r / 240, 0.5 + y * r / 240); C.needsUpdate = true; }; return o;
}
export const rollR = (gone) => Math.sqrt(Math.max(35 * 35, 120 * 120 - gone * JUTE / Math.PI));   // (its radius, mm, when so many mm of it lie)

// the casing of an opening: [the left jamb, the right one, the head]; its key in the grooves of the timbers (keyGeos: seen only as it goes in); the tow in the gap over it (towGeos: in wads)
const sizes = (h, o) => ({ w: MM(h.w - TW.plane), y0: rowY(h, o.k0) - MM(TW.jute), y1: rowY(h, o.k1 - 1), top: rowY(h, o.k1 - 1) + MM(TW.head), yT: rowY(h, o.k1) - MM(TW.jute) });
// a board on edge or flat, its grain along it: from (s, y, v) mm-free world sizes; up — it stands
function board(o, s0, s1, y0, y1, v, t, up, k = 1) {
  const L = up ? y1 - y0 : s1 - s0, W = up ? s1 - s0 : y1 - y0, g = join(timberGeo({ type: 'case', d: 'x', c: 0, s0: 0, s1: L, y: 0, cuts: [] }, t / S, W / S, (s0 + y0 * 3 + v) * 77)); if (up) g.rotateZ(Math.PI / 2).translate(s1, y0, 0); else g.translate(s0, y0, 0); g.translate(0, 0, o.d === 'x' ? v : -v); return paint(place(g, o.d, o.c), k);
}
export function caseGeos(h, o) { const { w, y0, y1, top } = sizes(h, o), J = MM(TW.jamb); return [board(o, o.s0, o.s0 + J, y0, y1, 0, w, true), board(o, o.s1 - J, o.s1, y0, y1, 0, w, true), board(o, o.s0 + MM(1), o.s1 - MM(1), y1, top, 0, w, false, 0.94)]; }
export function keyGeos(h, o) { const { y0, top } = sizes(h, o), J = MM(50), t = MM(50); return [board(o, o.s0 - J, o.s0, y0, top, 0, t, true, 0.9), board(o, o.s1, o.s1 + J, y0, top, 0, t, true, 0.9)]; }
// the screws of the jambs: where, their heads sunk
export function caseScrews(h, o) { const { y0, y1 } = sizes(h, o), n = Math.ceil((y1 - y0 - MM(200)) / MM(400)); return [0, 1].map((q) => Array.from({ length: n + 1 }, (_, i) => [q ? o.s1 - MM(TW.jamb) : o.s0 + MM(TW.jamb), y0 + MM(100) + (y1 - y0 - MM(200)) * i / n])); }
const headsGeo = (h, o) => join(caseScrews(h, o).flatMap((L, q) => L.map(([s, y]) => { const g = new THREE.CircleGeometry(MM(5), 10).rotateY(q ? -Math.PI / 2 : Math.PI / 2).translate(s + MM(q ? -0.3 : 0.3), y, 0).toNonIndexed(); return paint(place(g, o.d, o.c)); })));
export function towGeos(h, o) {
  const { w, top, yT } = sizes(h, o), n = Math.max(3, Math.min(5, Math.round((o.s1 - o.s0) / MM(400)))), L = (o.s1 - o.s0 - MM(2)) / n, Hh = (yT - top) / S, out = [];
  for (let k = 0; k < n; k++) {
    const a = k * L / S, F = new Faces(), ns = Math.max(4, Math.round(L / MM(28))), ny = 12, len = L / S, half = w / S / 2;
    const N1 = (s, y, q) => { const a = Math.floor(s), b = Math.floor(y), f = s - a, g = y - b, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (m, n) => rnd(m, n, q); return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v; };
    const V = (i, j, sd) => { const s = a + len * i / ns, lay = Math.min(2.999, j / ny * 3 + 0.18 * Math.sin(s * 0.013 + sd)), f = Math.max(0, lay) % 1; return [len * i / ns, Hh * j / ny, sd * (half - 22 + 8 * Math.sin(Math.PI * f) + (N1(s / 45, j / 2.2, sd) - 0.5) * 9), (0.6 + 0.35 * Math.sin(Math.PI * f)) * (0.85 + 0.3 * N1(s / 30, j / 1.5, sd + 5))]; };
    // (smooth over its wads: each point its own normal and shade)
    const nor = (i, j, sd) => { const a = V(i + 1, j, sd), b = V(i - 1, j, sd), c = V(i, j + 1, sd), d = V(i, j - 1, sd), x = new THREE.Vector3(); x.x = -(a[2] - b[2]) / (a[0] - b[0]) * sd; x.y = -(c[2] - d[2]) / (c[1] - d[1]) * sd; x.z = sd; x.normalize(); return [x.x, x.y, x.z]; };
    for (const sd of [-1, 1]) for (let i = 0; i < ns; i++) for (let j = 0; j < ny; j++) { const Q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]; if (sd < 0) Q.reverse(); for (const T of [[0, 1, 2], [0, 2, 3]]) for (const t of T) { const [m, n] = Q[t], q = V(m, n, sd); F.p.push(q[0], q[1], q[2]); F.n.push(...nor(m, n, sd)); F.u.push((q[0] + a) / JW, q[1] / JW + sd * 0.3); F.c.push(q[3], q[3], q[3]); } }
    out.push(F.geo({ s0: o.s0 + MM(1) + k * L, y: top, d: o.d, c: o.c }));
  }
  return out;
}
// the boards round a window or a door in its casing, 20 thick, nailed to the casing alone: the sides 100, the top 165 — over the head and the gap, 32 onto the timber;
// and in the reveal a strip over the joint with the frame. → [the sides (strips with them), the top] (each: outside and inside at once)
export const TRIM = { side: 100, top: 165, t: 20, back: 10, ear: 20 };
export function trimGeos(h, o) {
  const { w, y0, y1 } = sizes(h, o), J = MM(TW.jamb), c0 = o.s0 + J, c1 = o.s1 - J, b = MM(TRIM.back), sW = MM(TRIM.side), T = MM(TRIM.t), yB = y1 + b, door = !!o.door, out = h.x == null ? 1 : Math.sign(o.c - (o.d === 'x' ? h.z : h.x)) || 1, L = [[], [], []];
  for (const sd of [out, -out]) {
    const v = sd * (w / 2 + T / 2), foot = y0 + MM(door ? 0 : sd === out ? 34 : 49);
    L[0].push(board(o, c0 - b - sW, c0 - b, foot, yB, v, T, true, 1.02)); L[1].push(board(o, c1 + b, c1 + b + sW, foot, yB, v, T, true, 0.98)); L[2].push(board(o, c0 - b - sW - MM(TRIM.ear), c1 + b + sW + MM(TRIM.ear), yB, yB + MM(TRIM.top), v, T, false, 1.04));
    // (a window's frame 70 deep, 70 in from the outer face; a door's 40 in)
    const z = sd === out ? w / 2 - MM(door ? 34 : 64) : door ? null : w / 2 - MM(146), q = MM(door ? 25 : 28), t = MM(10); if (z == null || z < -w / 2 + MM(5)) continue; const vz = out * z, f2 = y0 + MM(door ? 0 : 50);
    if (door) { const zb = out * (w / 2 - MM(74)), tb = MM(76), g = MM(16); L[0].push(board(o, c0, c0 + g, f2, y1, zb, tb, true, 0.8)); L[1].push(board(o, c1 - g, c1, f2, y1, zb, tb, true, 0.8)); L[2].push(board(o, c0 + g, c1 - g, y1 - g, y1, zb, tb, false, 0.8)); }   // (its frame stands deeper: the foam beside it covered to it)
    L[0].push(board(o, c0, c0 + q, f2, y1, vz, t, true)); L[1].push(board(o, c1 - q, c1, f2, y1, vz, t, true)); L[2].push(board(o, c0 + q, c1 - q, y1 - q, y1, vz, t, false));
  }
  return L.map(join);
}
export const pegGeo = (l) => new THREE.CylinderGeometry(MM(TW.peg[0] / 2), MM(TW.peg[0] / 2 - 1), MM(l), 14).translate(0, -MM(l / 2), 0);
export const PEG_SUNK = SUNK;
// the auger Ø25: a core and one ribbon wound round it, its point at y = 0, going up
export function augerGeo(l = 430) {
  const n = 160, P = [], I = [], r0 = MM(4), r1 = MM(12.3); for (let i = 0; i <= n; i++) { const a = i / n * (l - 60) / 32 * 2 * Math.PI, y = MM(4 + (l - 60) * i / n); for (const [r, h] of [[r0, 0], [r1, 0], [r1, MM(5)], [r0, MM(5)]]) P.push(Math.cos(a) * r, y + h, -Math.sin(a) * r); if (i < n) { const b = i * 4; for (const [p, q] of [[0, 1], [1, 2], [2, 3]]) I.push(b + p, b + q, b + 4 + q, b + p, b + 4 + q, b + 4 + p); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const a = g.toNonIndexed(); a.computeVertexNormals(); const c = new THREE.CylinderGeometry(r0, MM(1), MM(l), 10).translate(0, MM(l / 2), 0).toNonIndexed(); c.deleteAttribute('uv'); const m = mergeGeometries([a, c]); g.dispose(); a.dispose(); c.dispose(); return m;
}

export class TimberView {
  constructor(app, tex) {
    this.app = app; this.tex = tex; this.group = new THREE.Group(); this.group.name = 'timber'; this.geo = new Map(); this.dirty = true; this.ids = new Set(); this.hide = new Set(); this.trimmed = null; this.anim = [];
    app.objects.on((id, rec) => { if (rec ? ['log', 'lhouse', 'window', 'door'].includes(rec.type) : this.ids.has(id)) this.dirty = true; });
  }
  _make() {
    this.built = true; const m = wallMats(this.tex), K = (mat, sh = true) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); o.castShadow = sh; o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; };
    this.wood = K(m.wood); this.ends = K(m.end); this.jute = K(m.jute, false); this.dark = K(m.dark, false); this.boards = K(m.wood); this.pegs = new THREE.InstancedMesh(new THREE.CylinderGeometry(MM(12.5), MM(12.5), MM(2), 14).translate(0, -MM(1), 0), m.peg, 3000); this.pegs.count = 0; this.pegs.frustumCulled = false; this.pegs.receiveShadow = true; this.group.add(this.pegs);
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), mats().cord); this.lines.frustumCulled = false; this.lines.userData.noPick = true; this.lines.raycast = () => {}; this.app.scene.add(this.lines);
  }
  // the lines of the tool's stage: boxes [{ d, c, s0, s1, y0, y1, w }]
  setPlan(list) {
    const k = list?.length ? list.map((p) => [p.d, p.c, p.s0, p.s1, p.y0, p.y1].map((v) => (+v ? v.toFixed(4) : v)).join()).join('|') : ''; if (k === this._pk) return; this._pk = k; if (!this.built) { if (!k) return; this._make(); }
    const P = []; for (const p of list || []) { const v = MM(p.w) / 2, c = [[p.s0, -v], [p.s1, -v], [p.s1, v], [p.s0, v]].map(([s, q]) => xz(p, s, q)); for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; for (const y of [p.y0, p.y1]) P.push(a[0], y, a[1], b[0], y, b[1]); P.push(a[0], p.y0, a[1], a[0], p.y1, a[1]); } }
    this.lines.geometry.dispose(); this.lines.geometry = new THREE.BufferGeometry(); this.lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.lines.visible = P.length > 0;
  }
  // the openings with a window or a door in them: their boards are on
  _framed(H) { const O = this.app.objects, W = [...O.all('window'), ...O.all('door')], out = []; for (const h of H) for (const o of h.ops) if (o.cased && W.some((w) => { const a = o.d === 'x' ? w.x : w.z, c = o.d === 'x' ? w.z : w.x; return Math.abs(c - o.c) < MM(200) && a > o.s0 && a < o.s1 && w.y > h.y - MM(300) && w.y < h.y + MM(h.n * TW.pitch); })) out.push([h, o, [h.id, o.d, o.c, o.s0].join()]); return out; }
  _trims(dt) {
    // (a window just set: the side boards, then the top one, 0,65 s each)
    for (const a of this.anim) { a.t += dt; a.M.forEach((o, q) => { const u = Math.max(0, Math.min(1, (a.t - q * 0.65) / 0.55)), w = 1 - u * u * (3 - 2 * u); o.visible = a.t > q * 0.65; const v = MM(260) * w * a.out; o.position.set(a.d === 'x' ? 0 : v, q === 2 ? MM(60) * w : 0, a.d === 'x' ? v : 0); if (u >= 1 && a.n <= q) { a.n = q + 1; this.app.sfx?.play?.('plank', { rate: 0.95, at: a.at }); this.app.sfx?.seq?.(['hammer_nail', 'hammer_nail'], 0.25, { at: a.at }); } }); if (a.t > 2) this._drop(a); }
  }
  _drop(a) { for (const o of a.M) { this.group.remove(o); o.geometry.dispose(); } this.anim = this.anim.filter((q) => q !== a); this.dirty = true; }
  update(dt = 1 / 60) {
    if (this.anim.length) this._trims(dt); if (!this.dirty) return; this.dirty = false; const O = this.app.objects, logs = O.all('log'), H = O.all('lhouse'); this.ids = new Set([...logs, ...H, ...O.all('window'), ...O.all('door')].map((r) => r.id)); if (!this.built) { if (!logs.length) { this.trimmed = null; return; } this._make(); }
    const hs = new Map(H.map((h) => [h.id, h])), top = new Map(); for (const r of logs) top.set(r.h, Math.max(top.get(r.h) ?? -1, r.r));
    // (the pegs' heads in their holes: of each house's last courses and by the openings — the rest are covered)
    const bare = (r) => r.r >= top.get(r.h) - 1 || hs.get(r.h)?.ops.some((o) => r.r === o.k0 - 1);
    // (each timber's shape made once: a house has a hundred and more)
    const free = (q) => q.L.forEach((g) => g?.dispose()); for (const [id, q] of this.geo) if (!this.ids.has(id)) { free(q); this.geo.delete(id); }
    for (const r of logs) { const b = !!bare(r), q = this.geo.get(r.id); if (q?.b === b) continue; const [a, c] = logGeo(r, b ? pegsOf(r, hs.get(r.h)?.ops) : null); if (q) { q.L[0].dispose(); q.L[1].dispose(); q.L[0] = a; q.L[1] = c; q.b = b; } else this.geo.set(r.id, { b, L: [a, c, join([juteGeo(r), cornerJute(r)].filter(Boolean)), checkGeo(r)] }); }
    const set = (o, L, own) => { o.geometry.dispose(); o.geometry = L.length ? mergeGeometries(L) : new THREE.BufferGeometry(); o.visible = L.length > 0; if (own) for (const q of L) q.dispose(); }, G = [...this.geo].filter(([id]) => !this.hide.has(id)).map(([, q]) => q.L);
    const C = [], F = [], D = []; for (const h of H) for (const o of h.ops) if (o.cased) { C.push(...caseGeos(h, o)); F.push(...towGeos(h, o)); D.push(headsGeo(h, o)); }
    // the boards round the windows: a new one's go up before the eyes, the rest are there
    const W = this._framed(H), now = new Set(W.map((q) => q[2])), fresh = this.trimmed ? W.filter((q) => !this.trimmed.has(q[2])) : []; for (const a of [...this.anim]) if (!now.has(a.k)) { this._drop(a); this.dirty = false; }
    if (fresh.length === 1) { const [h, o, k] = fresh[0], out = Math.sign(o.c - (o.d === 'x' ? h.z : h.x)) || 1, [x, z] = xz(o, (o.s0 + o.s1) / 2); this.anim.push({ k, t: 0, n: 0, d: o.d, out, at: new THREE.Vector3(x, h.y + MM(1500), z), M: trimGeos(h, o).map((g) => { const m = new THREE.Mesh(g, wallMats().wood); m.castShadow = m.receiveShadow = true; m.visible = false; this.group.add(m); return m; }) }); }
    this.trimmed = now; for (const [h, o, k] of W) if (!this.anim.some((a) => a.k === k)) C.push(...trimGeos(h, o));
    set(this.wood, G.map((q) => q[0])); set(this.ends, G.map((q) => q[1])); set(this.boards, C, true); const J = G.map((q) => q[2]); set(this.jute, [...J, ...F]); set(this.dark, [...G.map((q) => q[3]).filter(Boolean), ...D]); for (const g of [...F, ...D]) g.dispose();
    let n = 0; const M = new THREE.Matrix4(); for (const r of logs) if (bare(r) && !this.hide.has(r.id)) for (const s of pegsOf(r, hs.get(r.h)?.ops)) { if (n >= 3000) break; const [x, z] = xz(r, s); this.pegs.setMatrixAt(n++, M.makeTranslation(x, r.y + MM(TW.h - SUNK), z)); } this.pegs.count = n; this.pegs.instanceMatrix.needsUpdate = true;
  }
}
