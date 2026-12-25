import { MODEL_SCALE } from '../config.js';

// How a wide slab is poured and rammed by hand (452, the owner: «шланг идет в сторону, а бетон идет полосой на всю площадь», «вот какие следы
// после виброплиты»): the concrete is where the stream has fallen and nowhere else; the plate leaves a strip as wide as itself, whatever its pace.
const M = 1 / MODEL_SCALE; export const OPEN = 1.6;
const ease = (u) => u * u * (3 - 2 * u);

// the hose's way over a rectangle (a along the slab, c across it; model): bay after bay across, ≤ `pitch` m each, `v` m/s — no faster than a man walks a
// full hose (pumpHose: 2,6). → { T, at: t → [a, c] }
export function bayWay(a0, a1, c0, c1, { pitch = 1.7, v = 2.3, edge = 0.6 } = {}) {
  const e = edge * M, A = a1 - a0, C = c1 - c0, n = Math.max(1, Math.ceil((A - 2 * e) / (pitch * M)) + 1), P = [], ca = c0 + Math.min(e, C / 2), cb = c1 - Math.min(e, C / 2);
  for (let k = 0; k < n; k++) { const a = n > 1 ? a0 + Math.min(e, A / 2) + (A - 2 * Math.min(e, A / 2)) * k / (n - 1) : (a0 + a1) / 2; P.push(...(k % 2 ? [[a, cb], [a, ca]] : [[a, ca], [a, cb]])); }
  const S = []; let sum = 0; for (let k = 1; k < P.length; k++) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); const q = k % 2 ? l : l * 1.6; if (l > 1e-9) { S.push([sum, q, P[k - 1], P[k]]); sum += q; } }   // (slower over to the next bay: all of it is new ground — the pump gives no more there)
  const lines = Array.from({ length: n }, (_, k) => P[2 * k][0]);   // (the bays' own lines)
  return { T: sum / M / v + OPEN, n, lines, at: (t) => { const s = Math.max(0, Math.min(sum, (t - OPEN) * v * M)), q = S.find((g) => s <= g[0] + g[1]) || S.at(-1); if (!q) return P[0]; const f = Math.min(1, (s - q[0]) / q[1]); return [q[2][0] + (q[3][0] - q[2][0]) * f, q[2][1] + (q[3][1] - q[2][1]) * f]; } };
}
// what the stream has laid: cells [[a, c], …] → { k: how full each is, 0…1, to(a, c): the stream has come here — → the cells that grew, rest(u): it runs level by itself }
// full within `full` m of it, down to nothing at `foot`: a tongue with a soft edge
export function tongue(cells, { full = 0.75, foot = 1.75 } = {}) {
  const B = 0.5 * M, bins = new Map(), key = (i, j) => i * 100003 + j, k = new Float32Array(cells.length), w = new Float32Array(cells.length); let last = null, base = null;
  // (its edge uneven, in no pattern: waves of several lengths across one another)
  cells.forEach(([a, c], i) => { const x = a / M, z = c / M; w[i] = (Math.sin(3.1 * x + 1.7 * z + Math.sin(1.3 * z)) + Math.sin(5.3 * z - 2.2 * x + 1.4 * Math.sin(0.9 * x)) * 0.8 + Math.sin(9.7 * x + 4.1 * z) * 0.5) * 0.04; const q = key(Math.floor(a / B), Math.floor(c / B)); (bins.get(q) || bins.set(q, []).get(q)).push(i); });
  // (f, e: how far it is full, how far its foot — a stream just turned on heaps up from nothing in OPEN s)
  let age = 0; const stamp = (a, c, out, g) => {
    const f = full * g, e = 0.2 + (foot - 0.2) * g, h = 0.25 + 0.75 * g, R = e * 1.1 * M; for (let i = Math.floor((a - R) / B); i <= Math.floor((a + R) / B); i++) for (let j = Math.floor((c - R) / B); j <= Math.floor((c + R) / B); j++) for (const q of bins.get(key(i, j)) || []) {
      if (k[q] >= 1) continue; const da = cells[q][0] - a, dc = cells[q][1] - c, d = Math.hypot(da, dc) / M; if (d > e * 1.1) continue;
      const v = Math.min(1, (e * (1 + w[q]) - d) / (e - f)) * h; if (v > k[q]) { k[q] = v; out.add(q); }
    }
  };
  // stop(): the stream is off — it will heap up anew where it is next, no tongue drawn over there
  return { k, stop() { last = null; age = 0; }, to(a, c, dt = 1) { const out = new Set(), p = last || [a, c], n = Math.max(1, Math.ceil(Math.hypot(a - p[0], c - p[1]) / (0.12 * M))), a0 = age; age += dt; for (let i = 1; i <= n; i++) stamp(p[0] + (a - p[0]) * i / n, p[1] + (c - p[1]) * i / n, out, Math.min(1, (a0 + dt * i / n) / OPEN) ** 0.6); last = [a, c]; return out; },
    rest(u) { base ||= k.slice(); const out = []; for (let i = 0; i < k.length; i++) if (k[i] < 1) { k[i] = Math.max(k[i], base[i] + (1 - base[i]) * u); out.push(i); } return out; } };
}
// the poker over a rectangle: put in at places a stride apart, down, held, up, on to the next — aside only when it is out of the concrete.
// → { T, n, at: t → { a, c, out: 0 (at its depth) … 1 (over the concrete) } }
export function pokes(a0, a1, c0, c1, { min = 6, max = 16 } = {}) {
  const A = a1 - a0, C = c1 - c0, n = Math.max(min, Math.min(max, A * C / M / M / 3)), s = Math.sqrt(A * C / n), na = Math.max(1, Math.round(A / s)), nc = Math.max(1, Math.round(C / s)), P = [], IN = 0.28, HOLD = 0.2, UP = 0.3; let T = 0;
  for (let i = 0; i < na; i++) for (let j = 0; j < nc; j++) P.push({ a: a0 + A * (i + 0.5) / na, c: c0 + C * ((i % 2 ? nc - 1 - j : j) + 0.5) / nc });
  P.forEach((p, k) => { const q = P[k + 1]; p.t = T; p.go = q ? Math.max(0.35, Math.hypot(q.a - p.a, q.c - p.c) / M * 1.5 / 5.5) : 0.1; T += IN + HOLD + UP + p.go; });   // (over to the next place 5,5 m/s at most)
  return { T, n: P.length, P, r: s * 0.6 + 0.1 * M, at: (t) => { let k = P.length - 1; while (k > 0 && P[k].t > t) k--; const p = P[k], q = P[k + 1] || p; let u = Math.max(0, t - p.t); const o = (out) => ({ a: p.a, c: p.c, out, k, done: Math.min(1, Math.max(0, (t - p.t - IN) / HOLD)) }); if (u < IN) return o(1 - ease(u / IN)); u -= IN; if (u < HOLD) return o(0); u -= HOLD; if (u < UP) return o(ease(u / UP)); const g = ease(Math.min(1, (u - UP) / p.go)); return { ...o(1), a: p.a + (q.a - p.a) * g, c: p.c + (q.c - p.c) * g }; } };
}
// what the poker has worked round its places by t: near(a, c, t) → 0…1 (a soft edge of 150 mm)
export const poked = (D) => { let from = 0; return (list, t, each) => { const z = D.at(t); for (let k = from; k <= z.k; k++) { const p = D.P[k], g = k < z.k ? 1 : z.done; if (g <= 0) break; const R = D.r * 1.12; for (let i = 0; i < list.length; i++) { const da = list[i][0] - p.a, dc = list[i][1] - p.c; if (Math.abs(da) > R || Math.abs(dc) > R) continue; const v = g * Math.max(0, Math.min(1, (R - Math.hypot(da, dc)) / (0.15 * M))); if (v > 0) each(i, v); } if (g >= 1) from = k + 1; } }; };
// the rule, 1,8 m wide, bay by bay on a serpentine, slid across to the next one: u → { w: the bay, b: where it is across them, in bays, g: how far along it 0…1, has(l, x): has bay l been struck at x 0…1 }
export const ruleAt = (u, rows) => { const X = 0.16, f = Math.min(1, u) * (rows + (rows - 1) * X) * 0.9999, w = Math.floor(f / (1 + X)), r = f - w * (1 + X), v = Math.min(1, r), g = w % 2 ? 1 - v : v; return { w, b: w + ease(Math.max(0, r - 1) / X), g, has: (l, x) => u >= 1 || l < w || (l === w && (w % 2 ? x >= g : x <= g)) }; };
// the hose held over (x, y, z), its stream on; → where the concrete falls [x, z], null while the hand is still on its way there
export function streamAt(app, q, ground) {
  const G = app.concreteGear, P = G.pump; G.set('hose', q, 0); if (!P?.ready) return null;
  if (Math.hypot(P.hand.x - q.x, P.hand.z - q.z) > (P.landing ? 1.6 : 0.9) * M) { P.setStream(false); return null; }
  P.setStream(true, ground, app.clock, 1 / 40); return P.landing ? [P.landing.x, P.landing.z] : null;
}

// ---- the plate compactor: what it has gone over between two moments of its work, stamp by stamp (its sole, turned as it goes), never a chain of discs ----
// at(s) → [x, z, yaw]; from s0 to s1 (model); half: half the strip; each(i): a cell of the ground under it
export function plateOver(t, at, s0, s1, half, each, nose = 0.24 * M, steps = 0) {   // (steps: how many stamps, when s is no length)
  const n = Math.max(1, steps || Math.ceil(Math.abs(s1 - s0) / (0.1 * M))), R = Math.hypot(half, nose); let bx = null;
  for (let j = 0; j <= n; j++) {
    const [x, z, yaw] = at(s0 + (s1 - s0) * j / n), sx = Math.sin(yaw), cx = Math.cos(yaw), i0 = Math.max(0, Math.floor(t.toCellX(x - R))), i1 = Math.min(t.rx, Math.ceil(t.toCellX(x + R))), k0 = Math.max(0, Math.floor(t.toCellZ(z - R))), k1 = Math.min(t.rz, Math.ceil(t.toCellZ(z + R)));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const dx = t.toWorldX(i) - x, dz = t.toWorldZ(k) - z; if (Math.abs(dx * sx + dz * cx) <= nose && Math.abs(dx * cx - dz * sx) <= half) each(k * t.nx + i, t.toWorldX(i), t.toWorldZ(k)); }
    bx = bx ? [Math.min(bx[0], i0), Math.min(bx[1], k0), Math.max(bx[2], i1), Math.max(bx[3], k1)] : [i0, k0, i1, k1];
  }
  if (bx) t._touch(...bx);
}

// the lanes of a plate 450 mm wide over a strip c0…c1: the outer ones along its edges, each over the last by 60 mm at least → the lanes' middles
export const PLATE = 0.45;
// (a bed goes down under the plate — 7 % of its thickness: 150 mm of sand 10, 200 of stone 14; the realist, 452. Spread so much higher, then set)
export const SINK = 0.07;
export const settle = (t, i, y) => { const h = t.nat[i] + t.loose[i]; if (h > y + 1e-7) t._pop(i, Math.min(h - y, t.loose[i])); };
export function plateLanes(c0, c1, m = M) { const W = (c1 - c0) / m, n = W <= PLATE + 0.02 ? 1 : Math.ceil((W - PLATE) / 0.39) + 1, h = PLATE / 2 * m; return n === 1 ? [(c0 + c1) / 2] : Array.from({ length: n }, (_, k) => c0 + h + (c1 - c0 - 2 * h) * k / (n - 1)); }
