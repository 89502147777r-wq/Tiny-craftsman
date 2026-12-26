import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { beamsOf, mats, HOLES, PILE } from './screwPiles.js';

// The bottom beams on the screw piles (обвязка) and the joists of the floor, «Фундамент → Обвязка». As on site: two layers of roll
// waterproofing on every head · the timbers on the axes of the walls, the long sides first, half-lapped at the corners and, over a head only,
// along their length · the diagonals and the level, then lag screws from below through the plates · the joists in steel hangers, their tops
// flush with the beams'.
// A timber: { type: 'sill', d: 'x' | 'z' (it runs along), c (its axis), s0, s1 (its ends), y (its underside), w (its side, mm), low (laid
//   first: its laps are cut from above), cuts: [[s0, s1, 't' | 'b']] (half its height off from the top / the bottom) }
// A joist: { type: 'joist', d, c, s0, s1, y, h (mm) }. On a pile (spile): pad — its waterproofing lies, lag — its lag screws are in.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const SILL = { sizes: [150, 200], stock: 6000, lap: 200, pad: 3, joistW: 50, step: 600, dense: 400, clear: 3000, edge: 30, span: 2600 };
export const sillY = (top) => top + MM(PILE.plateT + SILL.pad * 2);
export const same = (a, b) => a.d === b.d && Math.abs(a.c - b.c) < MM(20) && Math.abs(a.s0 - b.s0) < MM(20) && Math.abs(a.s1 - b.s1) < MM(20);
export const xz = (p, s, v = 0) => (p.d === 'x' ? [s, p.c + v] : [p.c + v, s]);   // (v across: + to +z for x, + to +x for z)

// the houses: fields that touch, on one level
function groups(F) {
  const rest = [...F], out = [], e = MM(60), hit = (a, b) => Math.abs(a.top - b.top) < MM(2) && a.x0 < b.x1 + e && a.x1 > b.x0 - e && a.z0 < b.z1 + e && a.z1 > b.z0 - e;
  while (rest.length) { const g = [rest.shift()]; for (let i = 0; i < g.length; i++) for (let j = rest.length - 1; j >= 0; j--) if (hit(g[i], rest[j])) g.push(rest.splice(j, 1)[0]); out.push(g); }
  return out;
}
// every timber and joist the fields ask for: [{ fields, w, y, pieces, joists, piles }]; a piece: the record + piles (under it), need (the pieces laid
// before it), miss (a head it can't do without is not there)
export function layout(O, w0 = 150) {
  const piles = O.all('spile'), laid = O.all('sill'), e = MM(60);
  return groups(O.all('spfield')).map((fs) => {
    const big = fs.reduce((a, b) => ((b.x1 - b.x0) * (b.z1 - b.z0) > (a.x1 - a.x0) * (a.z1 - a.z0) ? b : a)), long = big.x1 - big.x0 >= big.z1 - big.z0 ? 'x' : 'z', y = sillY(big.top);
    const inG = (x, z) => fs.some((f) => x > f.x0 - e && x < f.x1 + e && z > f.z0 - e && z < f.z1 + e), P = piles.filter((r) => inG(r.x, r.z));
    const had = laid.find((r) => Math.abs(r.y - y) < MM(5) && inG(...xz(r, (r.s0 + r.s1) / 2))), w = had?.w || w0, H = MM(w / 2);
    // the axes: those on one line made one
    const L = [];
    for (const [a, b, c, d] of fs.flatMap(beamsOf)) { const x = Math.abs(c - a) > Math.abs(d - b); let q = { d: x ? 'x' : 'z', c: x ? b : a, a: Math.min(x ? a : b, x ? c : d), b: Math.max(x ? a : b, x ? c : d) };
      for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (o.d === q.d && Math.abs(o.c - q.c) < MM(20) && o.a < q.b + e && o.b > q.a - e) { L.splice(i, 1); q = { ...o, a: Math.min(o.a, q.a), b: Math.max(o.b, q.b) }; } } L.push(q); }
    L.sort((a, b) => (b.d === long) - (a.d === long) || a.c - b.c || a.a - b.a);
    const pieces = [];
    for (const l of L) {
      const low = l.d === long, on = P.filter((r) => Math.abs((l.d === 'x' ? r.z : r.x) - l.c) < e).map((r) => ({ t: l.d === 'x' ? r.x : r.z, r })).filter((q) => q.t > l.a - e && q.t < l.b + e).sort((a, b) => a.t - b.t);
      const X = L.filter((m) => m.d !== l.d && m.c > l.a - e && m.c < l.b + e && l.c > m.a - e && l.c < m.b + e), node = (t) => X.some((m) => Math.abs(m.c - t) < MM(200)), a0 = l.a - H, b0 = l.b + H, max = MM(SILL.stock), half = MM(SILL.lap / 2);
      // cut to the stock's 6 m, the joints over the heads — where no other beam crosses, if there is such a one; in the next beam over
      // another head, where the lengths let it
      let cur = a0, lap = null, prev = null;
      for (let guard = 0; guard < 40; guard++) {
        let j = null; if (b0 - cur > max + MM(1)) { const can = on.filter((q) => q.t + half - cur <= max && q.t - cur > MM(1000) && b0 - q.t > MM(800)); const free = can.filter((q) => !node(q.t)), fit = free.filter((q) => b0 - q.t + half <= max); j = (L.indexOf(l) % 2 && fit[0]) || free.at(-1) || can.at(-1) || null; } 
        const nd = j && node(j.t), t = j && (nd ? X.find((m) => Math.abs(m.c - j.t) < MM(200)).c : j.t), s1 = !j ? b0 : nd ? t : t + half, cuts = [], need = [];
        if (lap != null) cuts.push([lap - half, lap + half, 'b']); if (prev) need.push(prev);
        for (const m of X) if (m.c + H > cur + MM(1) && m.c - H < s1 - MM(1)) cuts.push([Math.max(cur, m.c - H), Math.min(s1, m.c + H), low ? 't' : 'b']);
        if (j && !nd) cuts.push([t - half, t + half, 't']);
        const under = on.filter((q) => q.t > cur - e && q.t < s1 + e), st = under.map((q) => q.t), ends = [Math.max(cur, l.a), Math.min(s1, l.b)];
        const miss = (!j && b0 - cur > max + MM(1)) || !st.length || st[0] - ends[0] > MM(300) || ends[1] - st.at(-1) > MM(300) || st.some((v, i) => i && v - st[i - 1] > MM(SILL.span));
        const p = { type: 'sill', d: l.d, c: l.c, s0: cur, s1, y, w, low, cuts, piles: under.map((q) => q.r), need, miss, line: l };
        if (!low) for (const q of pieces) if (q.low && X.includes(q.line) && l.c > q.s0 - e && l.c < q.s1 + e && q.c > cur - e && q.c < s1 + e) need.push(q);
        pieces.push(p); prev = p; if (!j) break; lap = nd ? null : t; cur = nd ? t : t - half;
      }
    }
    // the joists: across the long way of each field, from beam to beam
    const joists = [];
    for (const f of fs) {
      const ax = f.x1 - f.x0 >= f.z1 - f.z0, [a, b, lo, hi] = ax ? [f.x0, f.x1, f.z0, f.z1] : [f.z0, f.z1, f.x0, f.x1], bays = beamsOf(f).length - 3, wide = ((hi - lo) / bays) / S - w > SILL.clear && w < 200, n = Math.ceil((b - a) / MM(wide ? SILL.dense : SILL.step) - 1e-3);
      for (let i = 1; i < n; i++) {
        const t = a + (b - a) * i / n, d = ax ? 'z' : 'x', half = MM(SILL.joistW / 2);
        if (L.some((l) => l.d === d && Math.abs(l.c - t) < H + half + MM(20) && l.a < hi - e && l.b > lo + e)) continue;
        const cs = [...new Set(L.filter((l) => l.d !== d && l.c > lo - e && l.c < hi + e && l.a < t && l.b > t).map((l) => l.c))].sort((p, q) => p - q);
        for (let k = 1; k < cs.length; k++) { const q = { type: 'joist', d, c: t, s0: cs[k - 1] + H, s1: cs[k] - H, y, h: w }; if (q.s1 - q.s0 < MM(200)) continue; if (joists.some((o) => o.d === q.d && Math.abs(o.c - q.c) < MM(300) && Math.min(o.s1, q.s1) - Math.max(o.s0, q.s0) > e)) continue; joists.push(q); }
      }
    }
    return { fields: fs, big, w, y, long, lines: L, pieces, joists, piles: P };
  });
}
// where a head's lag screws go: its holes under solid timber, no nearer its edges and ends than 30 mm; [x, z] about the pile
export function lagsAt(r, pieces) {
  const m = MM(SILL.edge), ok = (p, x, z) => { const s = p.d === 'x' ? x : z, v = Math.abs((p.d === 'x' ? z : x) - p.c); return v < MM(p.w / 2) - m && s > p.s0 + m && s < p.s1 - m && !p.cuts.some(([a, b, k]) => k === 'b' && s > a - m && s < b + m); };
  const near = pieces.filter((p) => Math.abs(p.d === 'x' ? r.z - p.c : r.x - p.c) < MM(60) && (p.d === 'x' ? r.x : r.z) > p.s0 - MM(60) && (p.d === 'x' ? r.x : r.z) < p.s1 + MM(60)), good = HOLES.map(([a, b]) => [MM(a), MM(b)]).filter(([a, b]) => near.some((p) => ok(p, r.x + a, r.z + b)));
  // (four along the beam that lies on the plate)
  const lead = near.find((p) => p.low) || near[0], along = ([a, b]) => (lead?.d === 'x' ? Math.abs(a) > Math.abs(b) : Math.abs(b) > Math.abs(a));
  return [...good.filter(along), ...good.filter((q) => !along(q))].slice(0, 4);
}
// the screws from above through the laps at a pile: [x, z] in the world
export function lapsAt(r, pieces) {
  const out = []; for (const p of pieces) for (const [a, b, k] of p.cuts) if (k === 't') { const [x, z] = xz(p, (a + b) / 2); if (Math.hypot(x - r.x, z - r.z) < MM(120)) { const l = b - a > MM(p.w + 20) ? MM(60) : MM(38), q = MM(p.w / 4); if (!out.some((o) => Math.hypot(o[0] - x, o[1] - z) < MM(110))) out.push([...xz(p, (a + b) / 2 - l, q)], [...xz(p, (a + b) / 2 + l, -q)]); } }
  return out;
}

// ---- how it looks ----
let _m = null;
export function woodMats(tex) {
  if (_m) return _m; const W = tex?.board?.diff ? tex.board : tex?.plank;
  if (W?.diff) for (const t of [W.diff, W.nor, W.arm]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const M = (o) => new THREE.MeshStandardMaterial(o);
  return (_m = {
    // (fresh sawn pine, B/R 0,58–0,68: the photo is warmer than that, its blue lifted; the bottom beam a little darker — brushed with an
    // antiseptic; the sawn ends darker than the sides: they drink it in)
    sill: M({ map: W?.diff || null, normalMap: W?.nor || null, roughness: 0.85, color: new THREE.Color().setRGB(0.85, 0.93, 1.1) }), joist: M({ map: W?.diff || null, normalMap: W?.nor || null, roughness: 0.85, color: new THREE.Color().setRGB(1, 1.06, 1.35) }),
    end: M({ map: rings(), roughness: 0.95, color: new THREE.Color().setRGB(0.5, 0.5, 0.55) }), hot: M({ color: 0xb4b9bc, roughness: 0.55, metalness: 0.6 }), pad: M({ color: 0x232426, roughness: 0.95 }), zinc: M({ color: 0xaeb4b8, roughness: 0.42, metalness: 0.65, side: THREE.DoubleSide }), bolt: M({ color: 0xc2b27a, roughness: 0.4, metalness: 0.7 }),
  });
}
// the sawn end of a timber: the rings round a heart off its middle, a few checks from it
function rings() {
  if (typeof document === 'undefined') return null;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }), I = g.createImageData(N, N), hx = 0.58 * N, hy = 0.36 * N;
  for (let i = 0; i < N * N; i++) { const x = i % N - hx, y = Math.floor(i / N) - hy, a = Math.atan2(y, x), d = Math.hypot(x, y * 1.06) * (1 + 0.025 * Math.sin(a * 3 + 1) + 0.012 * Math.sin(a * 7)), f = (d / 7.2) % 1, late = Math.max(0, 1 - Math.abs(f - 0.82) / 0.2), n = Math.random() * 10, k = 1 - 0.45 * late - (d < 4 ? 0.25 : 0) - 0.05 * (Math.sin(a * 140) > 0.7); I.data.set([200 * k + n, 163 * k + n, 112 * k + n * 0.7, 255], i * 4); }
  g.putImageData(I, 0, 0); g.strokeStyle = 'rgba(70,48,28,.75)'; for (const [a, l, w] of [[0.7, 62, 1.6], [2.6, 80, 1.8], [4.3, 48, 1.2]]) { g.lineWidth = w; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(a) * l * 0.5 + 2, hy + Math.sin(a) * l * 0.5); g.lineTo(hx + Math.cos(a) * l, hy + Math.sin(a) * l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const ROW = 1890 / 13;   // (a plank of the photo, mm: a face takes as much of it as it is wide — the knots round, their true size)
// a timber, w × h mm, in its place: [the sides, the sawn ends]; its half-laps cut. The grain runs along it, each face its own plank of the photo
export function timberGeo(p, w, h, seed = 0) {
  // (seen only: a shoulder of a lap 1 mm off the next timber — a dark line; a joist 2 mm short at each hanger)
  if (p.type === 'joist') p = { ...p, s0: p.s0 + MM(2), s1: p.s1 - MM(2) };
  const a = p.s0, W = MM(w), H = MM(h), sh = new THREE.Shape(), E = MM(1), G = MM(1), C = (p.cuts || []).map(([m, n, k]) => [m > a + E ? m - G : m, n < p.s1 - E ? n + G : n, k]), top = C.filter((q) => q[2] === 't').sort((m, n) => m[0] - n[0]), bot = C.filter((q) => q[2] === 'b').sort((m, n) => m[0] - n[0]), pts = [];
  const put = (s, y) => { const l = pts.at(-1); if (!l || Math.abs(l[0] - s) + Math.abs(l[1] - y) > 1e-7) pts.push([s, y]); };
  { let y = 0; put(a, bot[0] && bot[0][0] <= a + E ? H / 2 : 0); for (const [m, n] of bot) { if (m > a + E) { put(m, 0); put(m, H / 2); } if (n < p.s1 - E) { put(n, H / 2); put(n, 0); } } y = bot.at(-1) && bot.at(-1)[1] >= p.s1 - E ? H / 2 : 0; put(p.s1, y); }
  { put(p.s1, top.at(-1) && top.at(-1)[1] >= p.s1 - E ? H / 2 : H); for (const [m, n] of [...top].reverse()) { if (n < p.s1 - E) { put(n, H); put(n, H / 2); } if (m > a + E) { put(m, H / 2); put(m, H); } } put(a, top[0] && top[0][0] <= a + E ? H / 2 : H); }
  pts.forEach(([s, y], i) => (i ? sh.lineTo(s - a, y) : sh.moveTo(s - a, y))); sh.closePath();
  const X = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false }), P = X.attributes.position, N = X.attributes.normal, side = { p: [], n: [], u: [] }, end = { p: [], n: [], u: [] };
  const h0 = Math.abs(Math.sin(p.c * 91.7 + p.s0 * 37.3 + seed * 11.1) * 4375.5) % 1, tile = 1.89 * 1000 * S;
  for (let i = 0; i < P.count; i += 3) {
    const nx = Math.abs(N.getX(i)), ny = N.getY(i), nz = N.getZ(i), T = nx > 0.5 ? end : side, f = Math.abs(ny) > 0.5 ? (ny > 0 ? 0 : 1) : nz > 0 ? 2 : 3, row = (Math.floor(h0 * 13) + f * 4) % 13, dim = f < 2 ? w : h, F = Math.min(0.96, dim / ROW), sc = dim / (ROW * F), off = 0.02 + (0.96 - F) * ((h0 * 7 + f * 0.31) % 1), turn = Math.floor(((h0 * 5.3 + (N.getX(i) > 0 ? 0.37 : 0)) % 1) * 4);
    for (let k = i; k < i + 3; k++) { const s = P.getX(k), y = P.getY(k), v = P.getZ(k); T.p.push(s + a, y, v - W / 2); T.n.push(N.getX(k), ny, nz); if (T === end) { let a1 = v / W - 0.5, b1 = y / H - 0.5; for (let q = 0; q < turn; q++) [a1, b1] = [-b1, a1]; T.u.push(a1 + 0.5, b1 + 0.5); } else T.u.push(s / (tile * sc) + h0 * 3 + f * 0.37, (row + off + F * (f < 2 ? v / W : y / H)) / 13); }
  }
  X.dispose();
  return [side, end].map((q) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); if (p.d === 'z') g.rotateY(-Math.PI / 2); g.translate(p.d === 'x' ? 0 : p.c, p.y, p.d === 'x' ? p.c : 0); return g; });
}
// a timber in the hands of the job: a group about its middle (at its underside)
export function timberGroup(p, tex) {
  const m = woodMats(tex), jo = p.type === 'joist', g = new THREE.Group(), [cx, cz] = xz(p, (p.s0 + p.s1) / 2), G = timberGeo(p, jo ? SILL.joistW : p.w, jo ? p.h : p.w);
  G.forEach((q, i) => { q.translate(-cx, -p.y, -cz); const o = new THREE.Mesh(q, i ? m.end : jo ? m.joist : m.sill); o.castShadow = o.receiveShadow = true; g.add(o); }); return g;
}
// a joist hanger for a joist h high, on a beam's face at z = 0 with the joist out along +z, y = 0 — the joist's underside. part: 'iron', a flange's nails ('face', side ±1, the blow 0 / 1 that sends two of them in), a cheek's
// two ('cheek', side); none — all of it
export function hangerGeo(h, part = null, side = 0, blow = 0) {
  const L = [], B = (sx, sy, sz, x, y, z) => L.push(new THREE.BoxGeometry(MM(sx), MM(sy), MM(sz)).translate(MM(x), MM(y), MM(z)).toNonIndexed()), w = SILL.joistW, k = h - 35, C = (x, y, z, ry) => L.push(new THREE.CylinderGeometry(MM(4), MM(4), MM(1.6), 8).rotateX(Math.PI / 2).rotateY(ry).translate(MM(x), MM(y), MM(z)).toNonIndexed());
  const iron = !part || part === 'iron'; if (iron) B(w + 4, 2, 76, 0, -1, 38);
  for (const s of [1, -1]) { if (iron) { B(2, k, 76, s * (w / 2 + 1), k / 2, 38); B(38, k, 2, s * (w / 2 + 20), k / 2, 1); } for (let i = 0; i < 4; i++) if (!part || (part === 'face' && s === side && i >> 1 === blow)) C(s * (w / 2 + 14 + (i % 2) * 14), 18 + i * (k - 36) / 3, 2.6, 0); if (!part || (part === 'cheek' && s === side)) for (const y of [35, k - 25]) C(s * (w / 2 + 2.6), y, 45, Math.PI / 2); }
  const g = mergeGeometries(L); for (const q of L) q.dispose(); return g;
}
// (the two ends of a joist as matrices for its hangers)
export function hangersOf(j) { const f = j.d === 'x' ? [Math.PI / 2, -Math.PI / 2] : [0, Math.PI]; return [j.s0, j.s1].map((s, i) => { const [x, z] = xz(j, s); return new THREE.Matrix4().makeRotationY(f[i]).setPosition(x, j.y, z); }); }
export const lagGeo = () => { const w = new THREE.CylinderGeometry(MM(12), MM(12), MM(2), 18).translate(0, -MM(1), 0), h = new THREE.CylinderGeometry(MM(8.8), MM(8.8), MM(6.4), 6).translate(0, -MM(5.2), 0), g = mergeGeometries([w, h]); w.dispose(); h.dispose(); return g; };
// (the head flush with the timber: a course will lie on it)
export const lapGeo = () => new THREE.CylinderGeometry(MM(10), MM(10), MM(3), 16).translate(0, -MM(1.1), 0);
// (a screw's shank under / over its head, for the hand that drives it: smooth, then the thread, its point)
export function shankGeo(d, l, up) { const pts = [[0, 0], [d / 2, 0], [d / 2, l * 0.4]]; for (let y = l * 0.4; y < l - 10; y += 4.6) pts.push([d / 2, y], [d / 2 - 1.3, y + 2.3]); pts.push([d / 2 - 1, l - 8], [0.2, l]); const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(MM(x), MM(up ? y : -y))), 14); return g; }
export const padGeo = () => { const L = [0, 1].map((i) => new THREE.BoxGeometry(MM(212 - i * 3), MM(SILL.pad), MM(211)).rotateY(i ? 0.018 : -0.012).translate(0, MM(SILL.pad * (i + 0.5)), 0)), g = mergeGeometries(L); for (const q of L) q.dispose(); return g; };

export class SillView {
  constructor(app, tex) {
    this.app = app; this.tex = tex; this.group = new THREE.Group(); this.group.name = 'sills'; this.dirty = true; this.hide = new Set(); this.plan = null; this.ids = new Set(); this.built = false;
    app.objects.on((id, rec) => { if (rec ? ['sill', 'joist', 'spile', 'spfield'].includes(rec.type) : this.ids.has(id)) this.dirty = true; });
  }
  _make() {
    this.built = true; const m = woodMats(this.tex), I = (geo, mat, n) => { const o = new THREE.InstancedMesh(geo, mat, n); o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; this.group.add(o); return o; }, K = (mat) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; };
    this.wood = K(m.sill); this.jwood = K(m.joist); this.ends = K(m.end); this.pads = I(padGeo(), m.pad, 400); this.lags = I(lagGeo(), m.hot, 1600); this.laps = I(lapGeo(), m.bolt, 1600); this.hang = Object.fromEntries(SILL.sizes.map((h) => [h, I(hangerGeo(h), m.zinc, 1200)])); for (const o of [this.lags, this.laps]) o.castShadow = false;
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), mats().cord); this.lines.frustumCulled = false; this.group.add(this.lines);
  }
  // the outlines of what waits to be laid (the tool's stage): [timbers / joists]
  setPlan(list) { const k = list?.length ? list.map((p) => [p.d, p.c, p.s0, p.s1].map((v) => (+v ? v.toFixed(4) : v)).join()).join('|') : ''; if (k === this._pk) return; this._pk = k; if (!this.built && k) this._make(); if (!this.built) return;
    const pts = []; for (const p of list || []) { const h = MM(p.type === 'joist' ? p.h : p.w), v = MM(p.type === 'joist' ? SILL.joistW : p.w) / 2, c = [[p.s0, -v], [p.s1, -v], [p.s1, v], [p.s0, v]].map(([s, q]) => xz(p, s, q)); for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; for (const y of [p.y, p.y + h]) pts.push(a[0], y, a[1], b[0], y, b[1]); pts.push(a[0], p.y, a[1], a[0], p.y + h, a[1]); } }
    this.lines.geometry.dispose(); this.lines.geometry = new THREE.BufferGeometry(); this.lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); this.lines.visible = pts.length > 0; }
  update() {
    if (!this.dirty) return; this.dirty = false; const O = this.app.objects, sills = O.all('sill'), joists = O.all('joist'), piles = O.all('spile'), pads = piles.filter((r) => r.pad); this.ids = new Set([...sills, ...joists, ...piles, ...O.all('spfield')].map((r) => r.id));
    if (!this.built) { if (!sills.length && !joists.length && !pads.length) return; this._make(); }
    const M = new THREE.Matrix4(), ends = [], set = (o, L) => { const g = L.length ? mergeGeometries(L) : new THREE.BufferGeometry(); for (const q of L) q.dispose(); o.geometry.dispose(); o.geometry = g; o.visible = L.length > 0; }, make = (L, w, h) => L.filter((r) => !this.hide.has(r.id)).map((r) => { const [a, b] = timberGeo(r, w ?? r.w, h ? r.h : r.w); ends.push(b); return a; });
    set(this.wood, make(sills)); set(this.jwood, make(joists, SILL.joistW, true)); set(this.ends, ends);
    const inst = (o, L) => { o.count = Math.min(L.length, o.instanceMatrix.count); for (let i = 0; i < o.count; i++) o.setMatrixAt(i, L[i]); o.instanceMatrix.needsUpdate = true; }, at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z); void M;
    inst(this.pads, pads.filter((r) => !this.hide.has(r.id)).map((r) => at(r.x, r.top + MM(PILE.plateT), r.z)));
    const L = [], T = []; for (const r of piles) if (r.lag && !this.hide.has(r.id)) { for (const [a, b] of lagsAt(r, sills)) L.push(at(r.x + a, r.top, r.z + b)); const s = sills.find((p) => Math.abs(p.y - sillY(r.top)) < MM(5)); if (s) for (const [x, z] of lapsAt(r, sills)) T.push(at(x, s.y + MM(s.w), z)); }
    inst(this.lags, L); inst(this.laps, T); for (const h of SILL.sizes) inst(this.hang[h], joists.filter((j) => j.h === h && !this.hide.has(j.id)).flatMap(hangersOf));
  }
}
