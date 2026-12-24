import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { linesOf, contains, isClosed } from './outlines.js';
import { xpsTex } from './facade.js';

// The floor on the ground between the strips of a foundation (442, the owner: the strip and the floor in it by a crew): what is not of the ground
// itself — the film with its edges up the strips, the foam tape round each field (the slab moves apart from the strip), two layers of insulation
// boards laid with their joints broken. Sand, gravel, concrete are the terrain's (its concrete is told 200 mm thick there: the boards are in it).
// Record { type: 'floor', outlineId, y (the gravel's top), top (the strips' top), rects [[x0, z0, x1, z1]…], film, xps (layers: 0…2), cast (rects cast) }
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const FLOOR = { dig: 200, sand: 100, grav: 100, xps: 50, slab: 100, tape: 10, film: 3000, lap: 200, bw: 600, bl: 1200, cell: 0.15 / MODEL_SCALE, d: 0.005 / MODEL_SCALE, cover: 30 };

// its strips straight along x or z, closed round: what a crew can lay a floor in
export const squareStrip = (o) => isClosed(o) && !o.pool && linesOf(o).every((L) => L.slice(1).every(([x, z], i) => Math.min(Math.abs(x - L[i][0]), Math.abs(z - L[i][1])) < MM(5)));
// the fields between the strips → [{ rects: [[x0, z0, x1, z1]…] }…]: cut along every strip's sides, the pieces joined again into rectangles
const memo = new WeakMap();
export function fieldsOf(o) {
  const key = JSON.stringify([o.pts, o.more, o.width]), was = memo.get(o.pts); if (was?.key === key) return was.F; const h = o.width / 2, X = [], Z = [];
  for (const L of linesOf(o)) L.slice(1).forEach(([x, z], i) => { const [a, b] = L[i]; X.push(Math.min(a, x) - h, Math.max(a, x) + h); Z.push(Math.min(b, z) - h, Math.max(b, z) + h); });
  const uniq = (A) => A.sort((a, b) => a - b).filter((v, i) => !i || v - A[i - 1] > MM(20)), xs = uniq(X), zs = uniq(Z), nx = xs.length - 1, nz = zs.length - 1, g = new Int8Array(nx * nz), at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = contains(o, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2) ? 1 : 0;
  const flood = (k, v) => { const st = [k], out = []; let open = false; g[k] = v; while (st.length) { const c = st.pop(), i = c % nx, j = (c - i) / nx; out.push(c); for (const q of [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)]) { if (q < 0) open = true; else if (!g[q]) { g[q] = v; st.push(q); } } } return open ? null : out; };
  const F = []; for (let k = 0; k < g.length; k++) { if (g[k]) continue; const c = flood(k, 2); if (!c) continue; const left = new Set(c), rects = [];
    while (left.size) { const s = Math.min(...left), i0 = s % nx, j0 = (s - i0) / nx; let i1 = i0, j1 = j0; while (i1 + 1 < nx && left.has(at(i1 + 1, j0))) i1++; const row = (j) => { for (let i = i0; i <= i1; i++) if (!left.has(at(i, j))) return false; return true; }; while (j1 + 1 < nz && row(j1 + 1)) j1++; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) left.delete(at(i, j)); rects.push([xs[i0], zs[j0], xs[i1 + 1], zs[j1 + 1]]); }
    if (rects.some((r) => Math.min(r[2] - r[0], r[3] - r[1]) > MM(400))) F.push({ rects }); }
  memo.set(o.pts, { key, F }); return F;
}
// the sides of a rectangle that lie against a strip: [a, b, n] (n — into the field), one side in pieces where another part of the field opens
export function sidesOf(o, [x0, z0, x1, z1], R) {
  const out = [], e = MM(30), put = (a, b, n) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), cut = [0, l]; for (const q of R) for (const v of n[0] ? [q[1], q[3]] : [q[0], q[2]]) { const s = Math.abs(v - (n[0] ? a[1] : a[0])); if (s > MM(5) && s < l - MM(5)) cut.push(s); } cut.sort((p, q) => p - q); const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], at = (s) => [a[0] + u[0] * s, a[1] + u[1] * s];
    for (let k = 1; k < cut.length; k++) { const m = at((cut[k] + cut[k - 1]) / 2); if (cut[k] - cut[k - 1] > MM(5) && contains(o, m[0] - n[0] * e, m[1] - n[1] * e)) out.push([at(cut[k - 1]), at(cut[k]), n]); } };
  put([x0, z0], [x1, z0], [0, 1]); put([x0, z1], [x1, z1], [0, -1]); put([x0, z0], [x0, z1], [1, 0]); put([x1, z0], [x1, z1], [-1, 0]); return out;
}
// where the joints of the two layers begin over a length, mm (in halves of a board: a row's joints are half a board off the last one's): no piece under 150 mm at
// either end, the two layers' joints 200 mm and more apart (the realist, 442)
const jMemo = new Map();
export function jointsOf(len) {
  len = Math.round(len); if (jMemo.has(len)) return jMemo.get(len); const U = 600, end = (p) => Math.min(p || U, ((len - p) % U + U) % U || U), P = []; for (let p = 0; p < U; p += 25) P.push([p, len <= U && p >= len ? len : Math.min(end(p), 150)]);
  let best = null; for (const [a, ea] of P) for (const [b, eb] of P) { const d = Math.abs(a - b), q = Math.min(d, U - d), v = Math.min(ea / 150, eb / 150, q / 200, 1) * 1e3 - (a + Math.abs(300 - q)) * 0.01; if (!best || v > best[0]) best = [v, a, b]; }
  const r = [best[1], best[2]]; jMemo.set(len, r); return r;
}
// the boards of a layer in a rectangle: rows along its long side, the joints of one row half a board off the last one's
export function boardsIn([x0, z0, x1, z1], layer) {
  const long = x1 - x0 >= z1 - z0, t = MM(FLOOR.tape), A0 = (long ? x0 : z0) + t, A1 = (long ? x1 : z1) - t, C0 = (long ? z0 : x0) + t, C1 = (long ? z1 : x1) - t, L = MM(FLOOR.bl), W = MM(FLOOR.bw), pa = MM(jointsOf((A1 - A0) / S)[layer]), pc = MM(jointsOf((C1 - C0) / S)[layer]), out = [], e = MM(3); let row = 0;
  for (let c = C0 + pc - (pc > e ? W : 0); c < C1 - e; c += W, row++) for (let a = A0 + pa + (row % 2 ? L / 2 : 0) - L; a < A1 - e; a += L) { const a0 = Math.max(a, A0), a1 = Math.min(a + L, A1), c0 = Math.max(c, C0), c1 = Math.min(c + W, C1); if (a1 - a0 > e && c1 - c0 > e) out.push({ a0, a1, c0, c1, ua: (a0 - a) / L, uc: (c0 - c) / W, long }); }
  return out;
}
// the film's strips in a rectangle: 3 m wide along its longer side, lapped 200
const stripsIn = ([x0, z0, x1, z1]) => { const long = x1 - x0 >= z1 - z0, C0 = long ? z0 : x0, C1 = long ? z1 : x1, st = MM(FLOOR.film - FLOOR.lap), out = []; for (let c = C0, k = 0; !k || c < C1 - MM(FLOOR.lap); c += st, k++) out.push({ long, k, c0: c, c1: Math.min(C1, c + MM(FLOOR.film)), a0: long ? x0 : z0, a1: long ? x1 : z1 }); return out; };
// how a layer is laid: the film rolled out two rolls at a time at 1,5 m/s, then its edges turned up the strips and over them; the tape by three hands at 2 m/s;
// the boards one after another, three in the hands at once
const PACE = { roll: 1500, up: 1.6, tape: 2000, hands: 3, board: 0.36 };
const lanes = (len, n) => { const T = Array(n).fill(0); return { at: len.map((l) => { const k = T.indexOf(Math.min(...T)), t = T[k]; T[k] += l; return t; }), get T() { return Math.max(...T, 0); } }; };   // (each piece to the hand that is free first: when it begins, of its length)
const openOf = (r) => r.rects.slice(r.cast || 0);
function planOf(o, r, layer) {
  if (layer === 'film') { const P = openOf(r).flatMap(stripsIn), g = lanes(P.map((p) => (p.a1 - p.a0) / MM(PACE.roll)), 2); return { P, at: g.at, T: g.T + PACE.up, roll: g.T }; }
  if (layer === 'tape') { const P = r.rects.flatMap((q) => (o ? sidesOf(o, q, r.rects) : [])), g = lanes(P.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) / MM(PACE.tape)), PACE.hands); return { P, at: g.at, T: g.T }; }
  const P = openOf(r).flatMap((q) => boardsIn(q, layer === 'x1' ? 1 : 0)), g = lanes(P.map(() => PACE.board), PACE.hands), off = P.map((_, i) => (i % PACE.hands) * PACE.board / PACE.hands); return { P, at: g.at.map((t, i) => t + off[i]), T: g.T + PACE.board };
}
export const layTime = (o, r, layer) => Math.max(0.5, planOf(o, r, layer).T);

const MATS = {}; const mats = () => {
  if (MATS.film) return MATS; const nor = new THREE.TextureLoader().load('assets/textures/film_nor.jpg'); nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
  MATS.film = new THREE.MeshStandardMaterial({ color: 0xb9c2c6, roughness: 0.22, transparent: true, opacity: 0.23, normalMap: nor, normalScale: new THREE.Vector2(0.3, 0.3), side: THREE.DoubleSide, envMapIntensity: 0.4, depthWrite: false });   // (polyethylene 200 µm: greyish, two thirds clear — the gravel is seen through it; at a half and white it read as snow, 442)
  MATS.roll = new THREE.MeshStandardMaterial({ color: 0xb4bdc1, roughness: 0.3, envMapIntensity: 0.6 });
  MATS.xps = new THREE.MeshStandardMaterial({ ...xpsTex(50), color: 0xb4cc9e, vertexColors: true, side: THREE.DoubleSide }); MATS.tape = new THREE.MeshStandardMaterial({ color: 0x8b979e, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return MATS;
};
const quad = (P, U, [a, b, c, d], [p, q, r, s]) => { P.push(...a, ...b, ...c, ...a, ...c, ...d); U.push(...p, ...q, ...r, ...p, ...r, ...s); };
const geo = (P, U, C) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return g; };
const ez = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, wave = (v) => Math.sin(v * 71) * 0.6 + Math.sin(v * 173 + 1) * 0.4;

// each layer's pieces as they lie `t` seconds after it was begun (Infinity: laid) → { P, U, C, rolls }
const LAY = {
  film(o, r, t) {
    const { P: strips, at, roll } = planOf(o, r, 'film'), P = [], U = [], rolls = [], T = (a, b) => [a / MM(2750), b / MM(2750)], y = r.y;
    strips.forEach((q, i) => { const a1 = Math.min(q.a1, q.a0 + Math.max(0, t - at[i]) * MM(PACE.roll)), h = y + MM(0.8 + (q.k % 2) * 0.8), V = (s, c, d = 0) => (q.long ? [s, h + d, c] : [c, h + d, s]); if (a1 <= q.a0) return;
      const n = Math.max(1, Math.ceil((a1 - q.a0) / MM(500))), put = (c0, c1, d) => { for (let k = 0; k < n; k++) { const a = q.a0 + (a1 - q.a0) * k / n, b = q.a0 + (a1 - q.a0) * (k + 1) / n; quad(P, U, q.long ? [V(a, c0, d), V(a, c1, d), V(b, c1, d), V(b, c0, d)] : [V(a, c0, d), V(b, c0, d), V(b, c1, d), V(a, c1, d)], q.long ? [T(a, c0), T(a, c1), T(b, c1), T(b, c0)] : [T(a, c0), T(b, c0), T(b, c1), T(a, c1)]); } };
      put(q.c0, q.c1, 0); if (q.k) for (const d of [0.5, 0.8]) put(q.c0 - MM(25), q.c0 + MM(25), MM(d));   // (the seam taped, 50 mm)
      if (a1 < q.a1 - 1e-9) { const R = MM(75 - 20 * (a1 - q.a0) / (q.a1 - q.a0)), m = (q.c0 + q.c1) / 2; rolls.push({ at: q.long ? [a1, y + R, m] : [m, y + R, a1], R, l: q.c1 - q.c0, long: q.long }); } });
    // (its edges: turned up the strips' sides and laid over them 130 mm — they lift from the ground together, then fold; cut off when the slab is cast)
    const u = t === Infinity ? 1 : (t - roll) / PACE.up; if (u > 0) { const up = ez(u / 0.6), th = up * Math.PI / 2, f = ez((u - 0.55) / 0.45), H = r.top - y + MM(1.5), e = MM(1.5);
      for (const q of openOf(r)) for (const [a, b, n] of o ? sidesOf(o, q, r.rects) : []) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(l / MM(180))), lip = (k) => MM(130 + 9 * wave(k * 3.7 + a[0] * 40 + a[1] * 23)), turn = th + f * Math.PI / 2;
          for (let k = 0; k < m; k++) { const at = (k) => { const v = k / m, x = a[0] + (b[0] - a[0]) * v + n[0] * e, z = a[1] + (b[1] - a[1]) * v + n[1] * e, c = Math.cos(th) * H, L = lip(k), p1 = [x + n[0] * c, y + e + Math.sin(th) * H, z + n[1] * c]; return [[x, y + e, z], p1, [p1[0] + n[0] * Math.cos(turn) * L, p1[1] + Math.sin(turn) * L, p1[2] + n[1] * Math.cos(turn) * L], v * l / MM(2750), L]; }, A = at(k), B = at(k + 1), h1 = H / MM(2750), h2 = h1 + MM(130) / MM(2750);
            quad(P, U, [A[0], B[0], B[1], A[1]], [[A[3], 0], [B[3], 0], [B[3], h1], [A[3], h1]]); quad(P, U, [A[1], B[1], B[2], A[2]], [[A[3], h1], [B[3], h1], [B[3], h2], [A[3], h2]]); } } }
    return { P, U, rolls };
  },
  // (10 mm of foam against each strip, from the film to the slab's top — its edge is seen in the finished floor)
  tape(o, r, t) {
    const { P: S1, at } = planOf(o, r, 'tape'), P = [], U = [], z4 = [[0, 0], [1, 0], [1, 1], [0, 1]], cast = r.cast || 0, n0 = r.rects.map((q) => (o ? sidesOf(o, q, r.rects).length : 0)); let i = 0;
    n0.forEach((m, ri) => { for (let j = 0; j < m; j++, i++) { const [a, b, n] = S1[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), f = Math.min(1, Math.max(0, t - at[i]) * MM(PACE.tape) / l); if (f <= 0) continue; const w = MM(FLOOR.tape), e = MM(2.5), done = ri < cast, y0 = done ? r.top - MM(3) : r.y + MM(2), y1 = r.top + MM(done ? 0.7 : 0), A = [a[0] + n[0] * e, a[1] + n[1] * e], B = [a[0] + (b[0] - a[0]) * f + n[0] * e, a[1] + (b[1] - a[1]) * f + n[1] * e], C = [B[0] + n[0] * w, B[1] + n[1] * w], D = [A[0] + n[0] * w, A[1] + n[1] * w], up = (p, h) => [p[0], h, p[1]];
      quad(P, U, [up(A, y1), up(B, y1), up(C, y1), up(D, y1)], z4); quad(P, U, [up(D, y0), up(C, y0), up(C, y1), up(D, y1)], z4); } });
    return { P, U };
  },
  x0: (o, r, t) => boards(o, r, 0, t), x1: (o, r, t) => boards(o, r, 1, t),
};
// (each board let down from 300 mm, leaning, up to the ones that lie; no two of quite one tone, a dark line at the joints)
function boards(o, r, l, t) {
  const { P: B, at } = planOf(o, r, 'x' + l), P = [], U = [], C = [], y0 = r.y + MM(3 + l * FLOOR.xps), y1 = r.y + MM((l + 1) * FLOOR.xps), g = MM(1.2), L = MM(FLOOR.bl), W = MM(FLOOR.bw), k4 = MM(4);
  B.forEach((b, i) => { const u = Math.min(1, (t - at[i]) / PACE.board); if (u < 0) return; const v = 1 - ez(u), H = v * MM(300), tl = v * 0.12, off = v * MM(120), a0 = b.a0 + g, a1 = b.a1 - g, c0 = b.c0 + g, c1 = b.c1 - g, ua = (a) => b.ua + (a - b.a0) / L, uc = (c) => b.uc + (c - b.c0) / W, tone = 1 + 0.04 * wave(b.a0 * 13 + b.c0 * 29 + l);
    const V = (a, c, h) => { const y = h + H + (a - a0) * tl; return b.long ? [a + off, y, c + off] : [c + off, y, a + off]; }, col = (k) => { for (let q = 0; q < 6; q++) C.push(k, k, k); }, face = (p0, p1, q0, q1, k) => { quad(P, U, [V(p0, q0, y1), V(p0, q1, y1), V(p1, q1, y1), V(p1, q0, y1)], [[ua(p0), uc(q0)], [ua(p0), uc(q1)], [ua(p1), uc(q1)], [ua(p1), uc(q0)]]); col(k); };
    face(a0 + k4, a1 - k4, c0 + k4, c1 - k4, tone); face(a0, a0 + k4, c0, c1, tone * 0.62); face(a1 - k4, a1, c0, c1, tone * 0.62); face(a0 + k4, a1 - k4, c0, c0 + k4, tone * 0.62); face(a0 + k4, a1 - k4, c1 - k4, c1, tone * 0.62);
    for (const [p, w] of [[[a0, c1], [a1, c1]], [[a1, c0], [a0, c0]], [[a1, c1], [a1, c0]], [[a0, c0], [a0, c1]]]) { quad(P, U, [V(...p, y0), V(...w, y0), V(...w, y1), V(...p, y1)], [[0, 0.02], [0.8, 0.02], [0.8, 0.09], [0, 0.09]]); col(tone * 0.8); } });
  return { P, U, C };
}

export class FloorView {
  constructor(app) { this.app = app; this.group = new THREE.Group(); this.group.name = 'ground-floor'; app.scene.add(this.group); this.dirty = true; this.live = null; this.rolls = []; app.objects.on((id, r) => { if (!r || r.type === 'floor') this.dirty = true; }); }
  // live: { id, layer: 'film' | 'tape' | 'x0' | 'x1', u } — the layer being laid: drawn anew as it goes
  update() {
    const O = this.app.objects, lv = this.live, M = mats();
    if (this.dirty) { this.dirty = false; for (const m of this.group.children.slice()) { this.group.remove(m); m.geometry.dispose(); } this.rolls = []; this.lm = null; for (const r of O.all('floor')) for (const [k, has] of [['film', r.film], ['tape', r.xps > 0], ['x0', r.xps > 0], ['x1', r.xps > 1]]) if (has) this._put(r, k, Infinity); }
    const r = lv && O.get(lv.id), key = r ? lv.layer + lv.u : null; if (key === this._key) return; this._key = key; if (this.lm) { this.group.remove(this.lm); this.lm.geometry.dispose(); this.lm = null; }
    let n = 0; if (r) { const o = O.get(r.outlineId), T = (this._T?.k === lv.layer && this._T.id === r.id ? this._T : (this._T = { k: lv.layer, id: r.id, t: layTime(o, r, lv.layer) })).t, g = this._put(r, lv.layer, lv.u >= 1 ? Infinity : lv.u * T); this.lm = g.m;
      for (const q of g.rolls || []) { let m = this.rolls[n]; if (!m) { m = this.rolls[n] = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24).rotateX(Math.PI / 2), M.roll); m.castShadow = true; this.group.add(m); } n++; m.visible = true; m.position.set(...q.at); m.scale.set(q.R, q.R, q.l); m.rotation.y = q.long ? 0 : Math.PI / 2; } }
    for (let k = n; k < this.rolls.length; k++) this.rolls[k].visible = false;
  }
  _put(r, layer, t) { const g = LAY[layer](this.app.objects.get(r.outlineId), r, t); if (!g.P.length) return { m: null, rolls: g.rolls }; const m = new THREE.Mesh(geo(g.P, g.U, g.C), mats()[layer[0] === 'x' ? 'xps' : layer]); m.userData = { r: r.id, layer }; m.receiveShadow = true; m.castShadow = false; m.frustumCulled = t === Infinity; this.group.add(m); return { m, rolls: g.rolls }; }
}
// the area of a floor's rectangles, m²
export const floorArea = (rects) => rects.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0) * MODEL_SCALE ** 2;
