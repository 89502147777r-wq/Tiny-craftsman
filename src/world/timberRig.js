import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { xz } from './sills.js';
import { TW, rowY, logKey, wallUnits, wallMats, paint, join, rnd } from './timberWalls.js';
import { occupied } from './yard.js';

// What the walls of squared timber are laid from once they are over 1,2 m: platforms inside along every wall, and outside the skids the timbers go up. They belong to the house, not to
// a job: they stand between the courses and while nothing is done, go up piece by piece, and are taken off after the last course.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S, V = (x, y, z) => new THREE.Vector3(x, y, z), e = MM(20), TILE = 1890;
export const RIG = { from: 9, h: 1200, off: 140, w: 600, step: 1800, t: 50, stock: [4200, 3400], sq: 100, sunk: 5, back: 370, speed: 1.4 };
export const rigOn = (H) => H.ready && H.k >= RIG.from && H.k < H.rows.length;
export const deckY = (H) => H.h.y + MM(RIG.h);
export const inSide = (H, l) => (l.c > (l.d === 'x' ? (H.g.big.z0 + H.g.big.z1) / 2 : (H.g.big.x0 + H.g.big.x1) / 2) ? -1 : 1);   // (an inner wall's timbers wait on this side of it, its platform is on the other)
export const soft = (u) => { const r = 0.14, k = 1 / (1 - r); return u <= 0 ? 0 : u >= 1 ? 1 : u < r ? k * u * u / 2 / r : u > 1 - r ? 1 - k * (1 - u) ** 2 / 2 / r : k * (u - r / 2); };
// boards that have been from site to site: greyer and darker than the new wall, each its own
const worn = (g, q, k = 1) => { const v = (0.5 + 0.17 * rnd(q, 3.1)) * k; return paint(g, v, v * 0.99, v * 1.13); };
// a bar from a to b, w across × t deep, the grain along it
function bar(a, b, w, t, k = 1) {
  const A = V(...a), B = V(...b), L = A.distanceTo(B), g = new THREE.BoxGeometry(L, t, w).toNonIndexed(), U = g.attributes.uv, P = g.attributes.position, q = a[0] * 71 + a[2] * 37 + b[1] * 13, o = 0.04 * (1 + Math.floor(rnd(q) * 20)); for (let i = 0; i < U.count; i++) U.setXY(i, P.getX(i) / S / TILE + q, (P.getY(i) + P.getZ(i)) / S / TILE + o);
  worn(g, q, k); const C = g.attributes.color, N = g.attributes.normal; for (let i = 0; i < C.count; i++) if (Math.abs(N.getX(i)) > 0.5) C.setXYZ(i, C.getX(i) * 0.6, C.getY(i) * 0.6, C.getZ(i) * 0.6);
  const x = B.clone().sub(A).normalize(), y = Math.abs(x.y) > 0.9 ? V(0, 0, 1) : V(0, 1, 0), z = x.clone().cross(y).normalize(); return g.applyMatrix4(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(A.add(B).multiplyScalar(0.5)));
}
// (worked out along x; along z — mirrored over the diagonal, the faces turned back)
const swap = (g, d) => { if (d === 'z') { const { position: P, normal: N, uv: U, color: C } = g.attributes; for (const A of [P, N]) for (let i = 0; i < A.count; i++) A.setXYZ(i, A.getZ(i), A.getY(i), A.getX(i)); for (const A of [P, N, U, C]) for (let i = 0; i < A.count; i += 3) for (let k = 0; k < A.itemSize; k++) { const a = (i + 1) * A.itemSize + k, b = (i + 2) * A.itemSize + k, v = A.array[a]; A.array[a] = A.array[b]; A.array[b] = v; } } return g; };
// a trestle 1,15 m high: its head 100 × 100 across the platform, four legs 50 × 90 set apart, a tie and a brace on each side
function trestle(s, y, c) { const m = MM, hd = RIG.h - 100, L = [bar([s, y + m(hd - 50), c - m(350)], [s, y + m(hd - 50), c + m(350)], m(100), m(100))]; for (const a of [-1, 1]) { for (const b of [-1, 1]) L.push(bar([s + a * m(230), y + m(12), c + b * m(330)], [s + a * m(55), y + m(hd - 20), c + b * m(270)], m(50), m(90), 0.95 + 0.05 * b * a)); L.push(bar([s + a * m(196), y + m(320), c - m(330)], [s + a * m(196), y + m(320), c + m(330)], m(90), m(25)), bar([s + a * m(165), y + m(420), c - m(300)], [s + a * m(110), y + m(980), c + m(280)], m(80), m(22))); } return join(L); }
export const standGeo = (d, s, c, y) => swap(join([trestle(s, y + MM(RIG.t), c), ...[-230, 230].map((a) => bar([s + MM(a), y + MM(RIG.t / 2), c - MM(650)], [s + MM(a), y + MM(RIG.t / 2), c + MM(650)], MM(200), MM(RIG.t)))]), d);

// ---- the platforms: where [{ d, c (its middle), s0, s1, in (which way the room is), from (how far off it its pieces are carried from) }] — none in another, none in a wall
// (how far from its wall what lies on the joists under it goes: over two joists more when they run along the wall, else a board's width past its legs)
const along = (H, d, wall, side) => [...new Set(H.g.joists.filter((p) => p.d === d).map((p) => +p.c.toFixed(5)))].map((c) => (c - wall) * side).filter((v) => v > MM(100)).sort((a, b) => a - b);
const reach = (H, d, wall, side) => (H.g.joists.some((p) => p.d !== d) ? MM(RIG.off + 700) : (along(H, d, wall, side).find((v) => v > MM(RIG.off + 640)) ?? MM(RIG.off + 1000)) + MM(80));
export function decks(H) {
  const half = MM(H.h.w / 2), out = [], gap = MM(60), hw = MM(RIG.w / 2), R = (q) => (q.d === 'x' ? [q.s0, q.s1, q.c - hw, q.c + hw] : [q.c - hw, q.c + hw, q.s0, q.s1]), hit = (a, b) => a[0] < b[1] + gap && a[1] > b[0] - gap && a[2] < b[3] + gap && a[3] > b[2] - gap;
  for (const d of ['x', 'z']) for (const l of H.runs.filter((q) => q.d === d)) {
    const side = l.segs[0].outer ? -l.segs[0].out : -inSide(H, l), c = l.c + side * (half + MM(RIG.off + RIG.w / 2)), t = [l.a, ...l.X.map((q) => q.t).filter((v) => v > l.a + e && v < l.b - e), l.b];
    for (let i = 1; i < t.length; i++) { const wall = l.c + side * half, q = { d, c, in: side, far: wall + side * reach(H, d, wall, side), s0: t[i - 1] + half + gap, s1: t[i] - half - gap }; for (const o of out) if (hit(R(q), R(o))) { const r = R(o), [a, b] = o.d === d ? (d === 'x' ? r.slice(0, 2) : r.slice(2)) : [Math.min(o.c - hw, o.far), Math.max(o.c + hw, o.far)]; if (a - q.s0 > q.s1 - b) { q.s1 = a - MM(10); if (o.d !== d) q.b1 = o.c - hw - q.s1; else q.s1 -= gap; } else { q.s0 = b + MM(10); if (o.d !== d) q.b0 = q.s0 - o.c - hw; else q.s0 += gap; } } if (q.s1 - q.s0 > MM(900) && !out.some((o) => hit(R(q), R(o)))) out.push(q); }
  }
  for (const q of out) { const lap = (o) => o.d === q.d && (o.a ?? o.s0) < q.s1 - e && (o.b ?? o.s1) > q.s0 + e && (o.c - q.c) * q.in > MM(100), D = out.filter(lap).map((o) => Math.abs(o.c - q.c) / 2 - MM(430)), W = H.runs.filter(lap).map((o) => Math.abs(o.c - q.c) - half - MM(430)); q.from = Math.max(0, Math.min(MM(1300), ...D, ...W)); q.from0 = Math.max(0, Math.min(q.from, ...out.filter(lap).map((o) => Math.abs(o.far - q.far) / 2 - MM(20)))); }
  return out;
}
// the pieces of one, in the order they go up: [{ g (about its own middle), at, t0, k: 0 a board under the trestles | 1 a trestle | 2 a plank, L }]; ready — when its planks are all up on their height
function pieces(H, q) {
  const L = q.s1 - q.s0, n = Math.max(1, Math.ceil((L - MM(500)) / MM(RIG.step))), y = H.h.y, bt = MM(RIG.t), at = Array.from({ length: n + 1 }, (_, i) => q.s0 + MM(250) + (L - MM(500)) * i / n), out = [], wall = q.c - q.in * MM(RIG.w / 2 + RIG.off);
  const add = (g, k, t0) => { swap(g, q.d); g.computeBoundingBox(); const m = g.boundingBox.getCenter(V(0, 0, 0)); g.translate(-m.x, -m.y, -m.z); out.push({ g, at: m, t0, k, d: q.d, from: q.in * (k ? q.from : q.from0), L }); }, cut = (xs) => { const c = [q.s0]; let a = q.s0; xs.forEach((s, i) => { if ((xs[i + 1] ?? q.s1) - a > MM(6000) && s - a > MM(300)) { c.push(s); a = s; } }); c.push(q.s1); return c; };
  if (H.g.joists.some((p) => p.d !== q.d)) { const xs = H.g.joists.filter((p) => p.d !== q.d && p.c > q.s0 && p.c < q.s1).map((p) => p.c).sort((a, b) => a - b), c = cut([...new Set(xs)]); for (const [j, v] of [-300, 300].entries()) for (let i = 1; i < c.length; i++) add(bar([c[i - 1] + MM(1), y + bt / 2, q.c + MM(v)], [c[i] - MM(1), y + bt / 2, q.c + MM(v)], MM(200), bt), 0, 0.1 * (2 * i + j - 2)); }
  else {
    // (the joists along the wall: a batten 50 × 50 nailed to the beam's inner face, level with them, and short boards from it over the next two)
    const end = reach(H, q.d, wall, q.in); q.batten = true; add(bar([q.s0, y - bt / 2, wall + q.in * MM(26)], [q.s1, y - bt / 2, wall + q.in * MM(26)], MM(48), MM(48)), 0, 0);
    at.forEach((s, i) => { for (const a of [-230, 230]) { const x = Math.max(q.s0 + MM(100), Math.min(q.s1 - MM(100), s + MM(a))); add(bar([x, y + bt / 2, wall + q.in * MM(8)], [x, y + bt / 2, wall + q.in * end], MM(200), bt), 0, 0.06 * (2 * i + (a > 0))); } });
  }
  const t1 = Math.max(...out.map((p) => p.t0)) + 1.05; at.forEach((s, i) => add(trestle(s, y + bt, q.c), 1, t1 + 0.15 * i)); const t2 = t1 + 0.15 * n + 1.08, c = cut(at.slice(1, -1)), yd = y + bt + MM(RIG.h - 100) + bt / 2;
  // (up beside the trestles one after another, the one by the wall first; where the platform across stands off, boards over the gap)
  const lane = MM(500), up = (v, a, b, y1, t0) => { add(bar([a, y1, q.c + v * q.in], [b, y1, q.c + v * q.in], MM(198), bt), 2, t0); const p = out.at(-1); p.from = q.in * (lane - v); p.L = b - a; };
  let last = t2; for (const [j, v] of [-201, 0, 201].entries()) for (let i = 1; i < c.length; i++) up(MM(v), c[i - 1] + MM(1), c[i] - MM(1), yd, last = t2 + 0.58 * j + 0.13 * (i - 1));
  for (const [g, a, o] of [[q.b0, q.s0, 1], [q.b1, q.s1, -1]]) if (g > MM(150)) for (const v of [-201, 0, 201]) { const e0 = a - o * (g + MM(200)), e1 = a + o * MM(200); last += 0.58; up(MM(v), Math.min(e0, e1), Math.max(e0, e1), yd + bt, last); }
  out.ready = last + 1.2; out.end = last + 2.3; return out;
}
// where a piece is, t after its deck was begun: carried over the joists from the room's middle; a plank first up beside the trestles, one end ahead, then across onto them
function pose(m, p, t) {
  const D = 1.05, u = (t - p.t0) / D; if (u <= 0) return false; let v, y, r = 0;
  if (p.k < 2) { v = 1 - soft(u); y = p.k ? (u < 0.2 ? -50 + 85 * u / 0.2 : u < 0.88 ? 35 : 35 * Math.max(0, 1 - u) / 0.12) : 60 * Math.min(1, u * 6, Math.max(0, 1 - u) * 10); }
  else { const h = RIG.h - 100; v = u < 1 ? 1 : 1 - soft(u - 1); y = u < 1 ? 20 - h + (h + 50) * soft(u) : u < 2 ? 70 : 70 * Math.max(0, 1 - (u - 2) / 0.2); r = u < 1 ? Math.asin(Math.min(0.2, MM(240) / p.L) * Math.sin(Math.PI * u)) : 0; }
  m.position.copy(p.at); m.position[p.d === 'x' ? 'z' : 'x'] += p.from * v; m.position.y += MM(y); m.rotation.set(p.d === 'z' ? r : 0, 0, p.d === 'x' ? r : 0); return true;
}

// ---- the skids: a pair to each outer timber of a course, one length for the whole wall, its top through the edge of the last course, its foot dug in
const pt = (l, s, v, y) => { const [x, z] = xz(l, s, v); return V(x, y, z); };
// whether there is room for them outside a wall, and for what waits beyond: 1 the long ones, 2 the short ones, 0 none — its timbers come from the platform then
function room(app, H, l) {
  const t = app.terrain, side = l.segs[0].out, W = MM(H.h.w / 2), occ = occupied(app), U = wallUnits(app.objects).filter((u) => u.log?.h !== H.id && u.id !== H.id), near = l.a + W, far = l.b - W;
  return RIG.stock.findIndex((L) => { const deep = MM(L + RIG.back + 520), g0 = t.heightAt(...xz(l, (near + far) / 2, side * (W + MM(300)))); if (H.h.y + MM(H.rows.length * TW.pitch) - g0 > MM(L * 0.92)) return false; const nv = Math.ceil(deep / MM(300)), ns = Math.max(2, Math.ceil((far - near) / MM(400)));
    for (let i = 0; i <= ns; i++) for (let j = 0; j <= nv; j++) { const [x, z] = xz(l, near + (far - near) * i / ns, side * (W + MM(120) + (deep - MM(120)) * j / nv)); if (!t.inside(x, z) || Math.abs(t.heightAt(x, z) - g0) > MM(450) || H.g.fields.some((f) => x > f.x0 - W && x < f.x1 + W && z > f.z0 - W && z < f.z1 + W) || occ.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + MM(150)) || U.some((u) => Math.abs(u.p[0] - x) < Math.max(u.s[0], u.s[2]) / 2 + MM(100) && Math.abs(u.p[2] - z) < Math.max(u.s[0], u.s[2]) / 2 + MM(100) && u.p[1] > g0)) return false; } return true; }) + 1;
}
// which walls have them: where two walls turn in towards each other, one of them only
function sides(app, H) {
  const M = new Map(), W = MM(H.h.w / 2); for (const d of ['x', 'z']) for (const l of H.runs) if (l.d === d && l.segs[0].outer) { const o = l.segs[0].out; let k = room(app, H, l); if (k && l.X.some((q) => (o > 0 ? q.m.b > l.c + W + e : q.m.a < l.c - W - e) && q.m.segs[0].outer && M.get(q.m))) k = 0; M.set(l, k ? RIG.stock[k - 1] : 0); } return M;
}
function lean(arr, gy, L) { let th = 0.6; for (let i = 0; i < 12; i++) { const l0 = MM(RIG.sq * Math.sin(th) + 2) / Math.cos(th); th = Math.asin(Math.min(0.96, (arr - gy - MM(RIG.sunk)) / (MM(L) + l0))); } return th; }
function skidGeo(L) {
  const k = MM(RIG.sq), g = [bar([0, -k / 2, 0], [MM(L - 260), -k / 2, 0], k, k), bar([MM(L - 260), -k / 2, 0], [MM(L), -k / 2, 0], k, k, 0.55)]; for (const v of [-28, 24]) { const q = new THREE.PlaneGeometry(MM(L - 700), MM(16)).rotateX(-Math.PI / 2).translate(MM(L / 2 - 60), MM(0.5), MM(v)).toNonIndexed(), U = q.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * 1.7, 0.31 + U.getY(i) * 0.008); g.push(paint(q, 0.95, 0.97, 1.05)); } return join(g);   // (two rubbed stripes where the timbers have gone up)
}

export class TimberRig {
  constructor(app) { this.app = app; this.group = new THREE.Group(); this.group.name = 'timber-rig'; this.D = new Map(); this.K = []; this.way = new Map(); this.first = true; }
  _mesh(g, m) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.raycast = () => {}; o.visible = false; this.group.add(o); return o; }
  // what stands now, for the houses being laid: called when the records change
  sync(list) {
    if (!this.group.parent) { if (!list.length) { this.first = false; return; } this.app.timberView.group.add(this.group); } const m = wallMats(), now = new Map(list.map((H) => [`${H.h.x}:${H.h.z}:${H.h.y}:${H.h.on.length}`, H]));
    for (const [k, H] of now) { const o = this.D.get(k); if (o) { o.dir = 1; continue; } const Q = decks(H), P = Q.map((q) => pieces(H, q)), z0 = Math.max(0, ...P.filter((_, i) => Q[i].d === 'x').map((p) => p.ready)); const all = P.flatMap((p, i) => p.map((v) => ({ ...v, t0: v.t0 + (Q[i].d === 'z' ? z0 : 0) }))), T = Math.max(...P.map((p, i) => p.end + (Q[i].d === 'z' ? z0 : 0))); this.D.set(k, { M: all.map((p) => { const o = this._mesh(p.g, m.wood); o.userData.piece = p; return o; }), T, t: this.first ? T : 0, dir: 1, one: null, seen: 0 }); }
    for (const [k, o] of this.D) if (!now.has(k) && o.dir > 0) o.dir = -1;
    // the skids of the course: the ones that stand and will do — put higher; new ones where there is none
    const want = []; this.way = new Map(); for (const H of now.values()) {
      const M = sides(this.app, H), t = this.app.terrain, W = MM((H.h.w - TW.plane) / 2), arr = rowY(H.h, H.k) - MM(TW.jute);
      for (const p of H.rows[H.k]) { const l = p.run, L = M.get(l); if (L == null) continue; if (!L) { this.way.set(logKey(p), { inside: true }); continue; }
        const side = l.segs[0].out, Lp = p.s1 - p.s0, hole = (s) => H.h.ops.some((o) => o.d === p.d && Math.abs(o.c - p.c) < e && H.k > o.k0 && H.k <= o.k1 && s > o.s0 - MM(80) && s < o.s1 + MM(80)), ok = (s, i) => s > p.s0 + MM(150) && s < p.s1 - MM(150) && !hole(s) && (i ? s > p.s1 - Lp * 0.45 : s < p.s0 + Lp * 0.45), S2 = [];
        for (const i of [0, 1]) { const ideal = i ? p.s1 - Math.max(MM(300), Lp * 0.2) : p.s0 + Math.max(MM(300), Lp * 0.2), free = this.K.filter((k) => !k.off && !want.some((w) => w.old === k) && k.d === p.d && k.L === L && Math.abs(k.c - p.c) < e && k.side === side && ok(k.to.s, i)).sort((a, b) => Math.abs(a.to.s - ideal) - Math.abs(b.to.s - ideal))[0]; let s = free ? free.to.s : ideal; if (!free) for (let q = 0; q < 60 && !ok(s, i); q++) s = ideal + (q % 2 ? 1 : -1) * MM(50) * (q + 1) / 2; S2.push([s, free]); }
        const v = side * (W + MM(L * 0.8)), gy = S2.reduce((a, [s]) => a + (t.inside(...xz(p, s, v)) ? t.heightAt(...xz(p, s, v)) : H.h.y - MM(400)), 0) / 2, th = lean(arr, gy, L), w = { L, th, arr, side, s: S2.map((q) => q[0]), far: Math.max(...S2.map(([, k]) => (k ? MM(L) * Math.cos(k.to.th) + MM(100) * Math.sin(k.to.th) : MM(L)))) }; this.way.set(logKey(p), w); for (const [s, old] of S2) want.push({ old, d: p.d, c: p.c, side, L, W, to: { s, th, arr, gy } }); }
    }
    for (const k of this.K) if (!k.off && !want.some((w) => w.old === k)) { k.off = true; k.t = 0; k.T = 1.9; }
    for (const w of want) { const k = w.old; if (k) { if (Math.abs(k.to.th - w.to.th) + Math.abs(k.to.arr - w.to.arr) < 1e-6) continue; k.was = { ...k.to }; k.to = w.to; k.t = 0; k.T = Math.max(0.6, Math.abs(k.to.s - k.was.s) / MM(1200)); k.still = false; } else { const o = this._mesh(skidGeo(w.L), m.wood), fix = this._fix(w); this.K.push({ ...w, o, fix, was: null, t: this.first ? 9 : -0.12 * this.K.filter((q) => q.t <= 0).length, T: 2.3, still: false }); } }
    this.first = false; this.update(0);
  }
  // the batten nailed under its head, the staple, the earth round its foot
  _fix(w) { const m = wallMats(); return [this._mesh(swap(bar([-MM(150), 0, 0], [MM(150), 0, 0], MM(50), MM(50)), w.d), m.wood), this._mesh(new THREE.CylinderGeometry(MM(4.5), MM(4.5), MM(250), 8), m.steel), this._mesh(new THREE.SphereGeometry(MM(165), 14, 8), (this.soil ||= new THREE.MeshStandardMaterial({ color: 0x6e5a42, roughness: 1 })))]; }
  // from: flat on the ground in its own line, head at the wall → its head up the wall, the foot after it, dug in; u 0…1
  _put(k, q, u, hump = 0) {
    const th = q.th * u, sn = Math.sin(th), cs = Math.cos(th), sq = MM(RIG.sq), sink = Math.max(0, (u - 0.85) / 0.15), line = MM(RIG.sq * sn + 2 + 45 * (1 - u)), foot = q.gy + (sq * cs + MM(2)) * (1 - sink) + MM(RIG.sunk) * sink + hump, head = foot + MM(k.L) * sn, o0 = pt({ d: k.d, c: 0 }, 0, k.side * cs, -sn), n = pt({ d: k.d, c: 0 }, 0, k.side * sn, cs), z = o0.clone().cross(n);
    k.o.visible = true; k.o.position.copy(pt(k, q.s, k.side * (k.W + line), head)); k.o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(o0, n, z)); k.pose = { s: q.s, th };
  }
  _still(k) {
    const { s, th, gy } = k.to, sn = Math.sin(th), cs = Math.cos(th), hd = gy + MM(RIG.sunk) + MM(k.L) * sn, low = hd - MM(RIG.sq) * cs, [b, st, so] = k.fix; for (const o of k.fix) o.visible = true;
    b.position.copy(pt(k, s, k.side * (k.W + MM(25)), low - MM(27) - MM(54) * Math.tan(th)));
    const A = pt(k, s + MM(56), k.side * k.W, low - MM(40)), B = pt(k, s + MM(56), k.side * (k.W + MM(100 * sn) + MM(150) * cs), hd - MM(150) * sn - MM(45) * cs); st.position.copy(A).add(B).multiplyScalar(0.5); st.scale.y = A.distanceTo(B) / MM(250); st.quaternion.setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize());
    so.position.copy(pt(k, s, k.side * (k.W + MM(100 * sn) + MM(k.L - 20) * cs), gy - MM(4))); so.scale.set(1, 0.26, 1);
  }
  // seconds till the skids stand; till the platforms do
  left() { let v = 0; for (const k of this.K) if (!k.off && !k.still) v = Math.max(v, k.T - k.t); return Math.max(0, v); }
  deckLeft() { let v = 0; for (const o of this.D.values()) if (o.dir > 0) v = Math.max(v, o.T - o.t); return Math.max(0, v); }
  update(dt) {
    const sfx = this.app.sfx;
    for (const [key, o] of this.D) {
      if (o.one && o.dir > 0) continue; if (o.one) { this.group.remove(o.one); o.one.geometry.dispose(); o.one = null; }
      o.t = Math.max(0, Math.min(o.T, o.t + dt * o.dir)); let n = 0; for (const m of o.M) { m.visible = pose(m, m.userData.piece, o.t); if (o.t > m.userData.piece.t0 + (m.userData.piece.k === 2 ? 2.2 : 1.05)) n++; } if (n !== o.seen && dt) sfx?.play?.('plank', { rate: 0.85, gap: 0.12 }); o.seen = n;
      if (o.dir > 0 && o.t >= o.T) { const G = o.M.map((m) => { m.visible = false; const g = m.geometry.clone(); return g.translate(...m.userData.piece.at.toArray()); }); o.one = this._mesh(join(G), wallMats().wood); o.one.visible = true; } else if (o.dir < 0 && o.t <= 0) { for (const m of o.M) { this.group.remove(m); m.geometry.dispose(); } this.D.delete(key); }
    }
    for (const k of [...this.K]) {
      if (k.still && !k.off) continue; k.t += dt; const u = soft(k.t / k.T); if (k.t < 0) continue; if (k.still || k.t < k.T) for (const o of k.fix) o.visible = false; k.still = false;
      if (k.off) { this._put(k, k.to, 1 - u); if (k.t > k.T + 0.4) { for (const o of [k.o, ...k.fix]) { this.group.remove(o); o.geometry.dispose(); } this.K.splice(this.K.indexOf(k), 1); } continue; }
      if (k.was) { const q = {}; for (const i in k.to) q[i] = k.was[i] + (k.to[i] - k.was[i]) * u; this._put(k, q, 1, MM(75) * Math.sin(Math.PI * u)); } else this._put(k, k.to, u);
      if (k.t >= k.T) { k.still = true; k.was = null; this._still(k); if (dt) { sfx?.play?.('plank', { at: k.o.position, rate: 0.8, gap: 0.2 }); sfx?.play?.('hammer_nail', { at: k.o.position, gap: 0.2 }); } }
    }
  }
}
