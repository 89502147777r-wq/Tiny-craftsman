import * as THREE from 'three';
import { LANG } from '../i18n/i18n.js';
import { homeLot, homePlace, HOMES_MAX } from './street.js';
import { loadHome } from '../core/storage.js';
import { ATLAS } from './homeBake.js';

// The sold houses put up on the street (homeBake.js took them; street.js gives each its lot): their triangles and their picture as the neighbours'
// models are; a board at the front; and what the builder saved on comes out with the years — a year is a house sold after it.
const usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

// which of the sold stand on it: the last on each lot, not the one still on the player's own plot
export const lotOf = (q) => q.lot ?? homeLot(q.n);
export function standing(sold, here = 0) {
  const by = new Map(); sold.forEach((q, i) => { if (q.home && q.n !== here) by.set(lotOf(q), { ...q.home, n: q.n, lot: lotOf(q), price: q.price, stars: q.stars, raw: q.raw, bad: q.bad || [], age: sold.length - 1 - i }); }); return [...by.values()].sort((a, b) => a.age - b.age).slice(0, HOMES_MAX);
}
export async function homesOf(sold, here) {
  const out = []; for (const o of standing(sold, here)) { try { const b = await loadHome(o.n); if (b?.img) out.push({ o, parts: await partsOf(b, (g) => { if ((o.bad.length || o.raw) && o.age > 0) try { years(g, b, o.bad, Math.min(1, o.age / 2), o.n, o.raw); } catch (e) { console.error('years', e); } }, o), board: board(o), ground: groundOf(b, o, homePlace(o.n, o.out, !!o.yard, o.lot).front), yard: o.yard && b.yard ? { parts: b.yard.pos ? await partsOf(b.yard, null, o, b.yard.meta.water) : null, grow: b.yard.grow } : null }); } catch (e) { console.warn('a sold house', o.n, e); } } return out;
}
async function partsOf(b, draw, home, water = 0x3f9fae) {
  const im = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(b.img); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = rej; i.src = u; });
  const c = document.createElement('canvas'); c.width = c.height = ATLAS; const g = c.getContext('2d'); g.drawImage(im, 0, 0); draw?.(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const at = (n, k, d) => new THREE.BufferAttribute(Float32Array.from(n, (v) => v / k), d), P = at(b.pos, 1000, 3), N = at(b.nor, 127, 3), U = at(b.uv, 65535, 2), geo = (I) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', P); q.setAttribute('normal', N); q.setAttribute('uv', U); q.setIndex(new THREE.BufferAttribute(I, 1)); return q; };
  // (at night somebody is at home behind two windows of five, one at least to the street; nobody in an unfinished one, its lamps off)
  const R = rng(home.n * 401 + 3), ws = b.wins || [], lit = new Set(ws.map((w, i) => [R(), i]).sort((a, c) => a[0] - c[0]).slice(0, Math.max(1, Math.round(ws.length * 0.4))).map((q) => q[1])); if (![...lit].some((i) => ws[i]?.s === 0)) { const f = ws.findIndex((w) => w.s === 0 && !w.door); if (f >= 0) lit.add(f); } if (home.raw) lit.clear();
  const isLit = (i) => { const x = b.pos[i * 3] / 1000, y = b.pos[i * 3 + 1] / 1000, z = b.pos[i * 3 + 2] / 1000; let at = -1, best = 1e9; ws.forEach((w, j) => { const a = w.s < 2 ? x : z, c = w.s === 0 ? b.d / 2 - z : w.s === 1 ? b.d / 2 + z : w.s === 2 ? b.w / 2 - x : b.w / 2 + x, d = Math.abs(a - w.x) + Math.abs(y - w.y - w.h / 2) + Math.abs(c); if (d < best) { best = d; at = j; } }); return lit.has(at); };
  // (its walls; its glass; its lamps, lit at night; the water of its pool)
  const M = [['home', { map: t, roughness: 0.88 }], ['home-glass', { color: 0x2a343a, roughness: 0.12 }], ['home-lamp', { color: 0xf6efe0, roughness: 0.4 }], ['home-water', { color: water, roughness: 0.16 }]]; if (home.raw) M[2][0] = 'home-off'; const out = []; let n = 0;
  b.cuts.forEach((k, i) => { if (k && i === 1 && ws.length) { const I = [[], []]; for (let t = n; t < n + k; t += 3) I[isLit(b.idx[t]) ? 1 : 0].push(b.idx[t], b.idx[t + 1], b.idx[t + 2]); I.forEach((q, on) => { if (!q.length) return; const m = new THREE.MeshStandardMaterial(M[1][1]); m.name = on ? 'home-lit' : 'home-pane'; out.push({ g: geo(new b.idx.constructor(q)), m }); }); } else if (k) { const m = new THREE.MeshStandardMaterial(M[i][1]); m.name = M[i][0]; out.push({ g: geo(b.idx.slice(n, n + k)), m }); } n += k; }); return out;
}

// ---- what was saved on, seen from the street: k 0…1 — how far it has gone (1 — two houses later) ----
// (the realist, 429: a corner that settles — cracks up TOWARDS it, wider above, on its two walls only; an opening with no lintel — two branches meeting over
// its middle; the damp — one front round the house, soft, darkest below, salt along it. A picture's point is 20–26 mm: a crack is a thin line that dies away.
// Each trace has its own dice and is reckoned whole: with the years it grows, it does not jump.)
export function years(g, b, bad, k, seed = 1, raw = false) {
  const has = (q) => bad.includes(q), SG = [1, -1, -1, 1], W0 = b.w, D0 = b.d, step = b.course || 0.25, lerp = (p, q, t) => p + (q - p) * t, sm = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // the height of the damp round the house: one closed curve
  const ph = [0, 1, 2].map((i) => rng(seed * 101 + i * 17 + 3)()), LP = 2 * (W0 + D0), front = (u) => { let v = 0; [[LP / Math.max(3, Math.round(LP / 1.9)), 0.05], [LP / Math.max(5, Math.round(LP / 1.1)), 0.035], [LP / Math.max(9, Math.round(LP / 0.55)), 0.018]].forEach(([l, a], i) => { v += a * Math.sin((u / l + ph[i]) * 2 * Math.PI); }); return (b.fac ? 0.36 : 0.68) * (0.6 + 0.4 * k) + v; };
  const U0 = [0, W0 + D0, W0, 2 * W0 + D0];   // (where each wall begins on the way round: the front to the right, the right side, the back, the left side)
  for (let s = 0; s < 4; s++) {
    const q = b.sides[s], m = s < 2 ? b.mid[0] : b.mid[2], E = (s < 2 ? W0 : D0) / 2, S = q.w / q.a, X = (x) => q.x + ((x - SG[s] * m) / q.a + 0.5) * q.w, Y = (y) => ATLAS - (q.y + ((y - b.mid[1]) / q.b + 0.5) * q.h);
    const wins = b.wins.filter((w) => w.s === s).map((w) => ({ ...w, x: w.x * SG[s] })).sort((a, c) => a.x - c.x), y0 = b.base, y1 = b.tops?.[s] ?? b.top; let dn = 0; const dice = () => rng(seed * 7919 + s * 977 + (++dn) * 131 + 11);
    g.save(); g.beginPath(); g.rect(X(-E - 0.05), Y(y1), (2 * E + 0.1) * S, (y1 + 0.3) * S); for (const w of wins) g.rect(X(w.x + w.w / 2 + 0.05), Y(w.y + w.h + 0.05), -(w.w + 0.1) * S, (w.h + 0.1) * S); g.clip('evenodd'); g.lineJoin = 'round'; g.lineCap = 'butt';
    const soft = (x, y, r, c, a) => { const G = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * S); G.addColorStop(0, `rgba(${c},${a})`); G.addColorStop(1, `rgba(${c},0)`); g.fillStyle = G; g.fillRect(X(x) - r * S, Y(y) - r * S, 2 * r * S, 2 * r * S); };
    // a stain running down from a point: soft at its sides, narrower below, a darker rim at its end
    const run = (x, y, w, l, c, a, w1 = 0.45) => { const n = Math.max(3, Math.round(l * S)); for (let i = 0; i < n; i++) { const t = i / n, W = w * lerp(1, w1, t) * S, A = a * (1 - t) + (t > 0.86 ? a * 0.18 : 0), G = g.createLinearGradient(X(x) - W, 0, X(x) + W, 0); G.addColorStop(0, `rgba(${c},0)`); G.addColorStop(0.5, `rgba(${c},${A})`); G.addColorStop(1, `rgba(${c},0)`); g.fillStyle = G; g.fillRect(X(x) - W, Y(y) + i, 2 * W, 1); } };
    // a crack from a to b, broken every 40–120 mm; through plaster and thin-jointed blocks a ragged slant (a quarter of it along a joint on bare blocks), in
    // brickwork laid in mortar — steps along the joints; its first part strong, its end a hair
    const crack = (xa, ya, xb, yb, o = {}) => {
      const R = dice(), L = Math.hypot(xb - xa, yb - ya); if (L < 0.08) return; const p = [[xa, ya]], ux = (xb - xa) / L, uy = (yb - ya) / L, thin = b.fac || !b.mortar;
      if (thin) { let l = 0, sg = R() < 0.5 ? 1 : -1; while (l < L) { const d = 0.05 + 0.08 * R(), n = Math.min(L, l + d), e = n >= L ? 0 : sg * d * (0.14 + 0.2 * R()) + 0.012 * (R() - 0.5); sg = -sg; const x = xa + ux * n - uy * e, y = ya + uy * n + ux * e, z = p.at(-1); if (!b.fac && R() < 0.22) p.push(R() < 0.5 ? [x, z[1]] : [z[0], y]); p.push([x, y]); l = n; } }
      else { let x = xa, y = ya; const n = Math.max(1, Math.round(Math.abs(yb - ya) / step)); for (let i = 0; i < n; i++) { x = lerp(xa, xb, (i + 0.4 + 0.5 * R()) / n); p.push([x, y]); y = lerp(ya, yb, (i + 1) / n); p.push([x, y]); } }
      // (a little stronger than life: seen on a phone from across the road)
      const { w: w9 = 1.2, w1 = 0.5, a: a9 = 0.5, a1 = 0.12, grow = k, arms = 1, dirt = 0 } = o, w = w9 * 1.2, a = Math.min(0.75, a9 * 1.4); let all = 0; for (let i = 1; i < p.length; i++) all += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); let l = 0; const end = all * Math.min(1, grow), at = [];
      for (let i = 1; i < p.length && l < end; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) || 1e-6, f = Math.min(1, (end - l) / d), t = (l + d / 2) / all, e = [lerp(p[i - 1][0], p[i][0], f), lerp(p[i - 1][1], p[i][1], f)]; for (const [c, W, A] of [...(dirt ? [['92,84,70', 3.4, dirt]] : []), ['70,66,60', lerp(w, w1, t), lerp(a, a1, t)]]) { g.strokeStyle = `rgba(${c},${A})`; g.lineWidth = W; g.beginPath(); g.moveTo(X(p[i - 1][0]), Y(p[i - 1][1])); g.lineTo(X(e[0]), Y(e[1])); g.stroke(); } l += d; if (t > 0.25 && t < 0.75) at.push(p[i]); }
      if (arms && k > 0.7 && at.length) for (let i = 0; i < arms; i++) { const z = at[Math.floor(R() * at.length)], r = (R() < 0.5 ? 1 : -1) * (0.5 + 0.35 * R()), l2 = 0.15 + 0.2 * R(), c = Math.cos(r), n = Math.sin(r); crack(z[0], z[1], z[0] + (ux * c - uy * n) * l2, z[1] + (ux * n + uy * c) * l2, { w: w9 / 2, w1: 0.35, a: a9 * 0.6, a1: 0.08, arms: 0, grow: 1 }); }
    };
    const R = dice(), taken = new Set();

    // ---- the damp from below: a soft front, the plinth dark too; its salt, its mould ----
    if (has('dpc')) {
      const x0 = X(-E - 0.05), n = Math.ceil((2 * E + 0.1) * S), hs = []; for (let i = 0; i < n; i++) { const u = i / S - 0.05; hs.push(front(U0[s === 1 ? 1 : s === 2 ? 2 : s === 3 ? 3 : 0] + u)); }
      const base = Y(y0); for (let i = 0; i < n; i++) { const h = hs[i] * S, G = g.createLinearGradient(0, base, 0, base - h); G.addColorStop(0, `rgba(72,66,52,${0.5 * k})`); G.addColorStop(0.5, `rgba(78,72,58,${0.33 * k})`); G.addColorStop(0.85, `rgba(84,78,64,${0.17 * k})`); G.addColorStop(1, 'rgba(92,86,72,0)'); g.fillStyle = G; g.fillRect(x0 + i, base - h, 1.02, h); }
      g.fillStyle = `rgba(70,64,52,${0.16 * k})`; g.fillRect(x0, base, n, 0.6 * S);
      const M = dice(); let on = 0; for (let i = 0; i < n; i++) { if (on-- < -0.35 * S * (0.4 + M())) on = S * (0.15 + 0.5 * M()); if (on > 0 && k > 0.4) { const t = 0.03 + 0.04 * M(); g.fillStyle = `rgba(238,236,228,${(0.16 + 0.2 * M()) * k})`; g.fillRect(x0 + i, base - (hs[i] - 0.03) * S, 1.02, t * S); } }
      if (k > 0.5) { const z = (k - 0.5) * 2, spots = Math.round(2 * E * (s === 1 ? 2.6 : 1.7)); for (let i = 0; i < spots; i++) { let x = (M() * 2 - 1) * E; if (M() < 0.45) x = Math.sign(x || 1) * (E - 0.7 * M() * M()); const r = 0.04 + 0.1 * M(), y = y0 + 0.02 + 0.28 * M() * M(), c = Math.round(18 + r * 260); for (let j = 0; j < c; j++) { const a = M() * 6.28, d = r * Math.sqrt(M()); g.fillStyle = `rgba(44,52,38,${(0.16 + 0.22 * M()) * z})`; g.fillRect(X(x + Math.cos(a) * d * 1.5), Y(y + Math.sin(a) * d), 1 + M(), 1 + M()); } } }
      if (b.fac && k > 0.9) for (let i = 0; i < 4; i++) { const x = (M() * 2 - 1) * E * 0.9, y = y0 + 0.1 + 0.18 * M(), r = 0.03 + 0.07 * M(); g.fillStyle = 'rgba(150,146,136,0.55)'; g.beginPath(); for (let j = 0; j < 9; j++) { const a = j / 9 * 6.28, d = r * (0.6 + 0.6 * M()); g.lineTo(X(x + Math.cos(a) * d * 1.4), Y(y + Math.sin(a) * d)); } g.fill(); }
    }
    // ---- a corner settles (loose bed, no cage, no foundation): up to it from the windows by it, wide above ----
    for (const [why, sides] of [['compact', { 0: 1, 2: -1 }], ['rebar', { 0: -1, 3: 1 }], ['base', { 0: -1, 3: 1 }]]) {
      if (!has(why) || !(s in sides) || (why === 'base' && has('rebar'))) continue; const o = sides[s], O = { w: 1.3, w1: 0.6, a: 0.52, a1: 0.18, dirt: 0.06 };
      if (!wins.length) { crack(o * (E - 0.7), y1 - 0.12, o * (E - 2.3), y0 + 0.35, O); continue; }
      const by = new Map(); for (const w of wins) { const f = Math.round((w.y + w.h) / 2.2), z = by.get(f); if (!z || w.x * o > z.x * o) by.set(f, w); }
      for (const w of by.values()) { taken.add(w); const X1 = w.x + o * w.w / 2, Y1 = w.y + w.h, room = Math.max(0.15, E - 0.06 - X1 * o), L = 1.2 + 0.6 * R(), up = Math.min(y1 - 0.08 - Y1, L * 0.78), dx = Math.min(room, up * (0.6 + 0.35 * R())); if (up > 0.15) crack(X1 + o * dx, Y1 + up, X1, Y1, O); const low = w.y - y0; if (low > 0.4) { const l = Math.min(low - 0.08, 0.45 + 0.3 * R()); crack(w.x - o * w.w / 2, w.y, w.x - o * (w.w / 2 + l * 0.8), w.y - l, { ...O, w: 0.9, a: 0.34, dirt: 0 }); } }
    }
    // ---- no lintel: the triangle over the opening parts ----
    if (has('lintel')) { const wide = [...wins].sort((a, c) => c.w - a.w)[0]; for (const w of wins) { const r = R(), r2 = R(), sg = R() < 0.5 ? 1 : -1; if (taken.has(w)) continue; const full = w === wide || (wins.length > 1 && taken.has(wide) && w === wins.find((z) => !taken.has(z))), ax = w.x + (r - 0.5) * 0.2 * w.w, yb = w.y + w.h, ay = yb + Math.min((0.52 + 0.14 * r2) * w.w, y1 - 0.12 - yb), O = { w: 1.05, w1: 0.5, a: 0.42, a1: 0.14, grow: 0.12 + 0.88 * k }; if (ay - yb < 0.12) continue; if (full) { crack(w.x - w.w / 2, yb, ax, ay, O); crack(w.x + w.w / 2, yb, ax, ay, { ...O, arms: 0 }); crack(w.x + 0.05, yb, w.x + 0.02, yb + Math.min(0.22, ay - yb), { w: 0.8, a: 0.3, arms: 0 }); } else if (r < 0.45) crack(w.x + sg * w.w / 2, yb, lerp(w.x + sg * w.w / 2, ax, 0.75), lerp(yb, ay, 0.75), { ...O, a: 0.28, arms: 0 }); } }
    // ---- no mesh in the plaster: hairs along the boards' joints, slants off the windows' corners ----
    if (has('fmesh') && b.fac) {
      const F = dice(), hair = (p, a) => { const n = p.length - 1; for (let i = 0; i < n; i++) { const e = Math.min(1, Math.min(i + 0.6, n - i - 0.4) / 2); g.strokeStyle = `rgba(74,70,64,${a * k * e})`; g.lineWidth = 0.7; g.beginPath(); g.moveTo(X(p[i][0]), Y(p[i][1])); g.lineTo(X(p[i + 1][0]), Y(p[i + 1][1])); g.stroke(); } }, rows = Math.max(1, Math.floor((y1 - y0 - 0.2) / 0.5)), want = 2 * E * rows * 0.25; let sum = 0;
      for (let t = 0; t < 40 && sum < want; t++) { const r = 1 + Math.floor(F() * rows), y = y0 + r * 0.5, n = 1 + Math.floor(F() * 3), x = -E + Math.floor(F() * (2 * E - n)) + (r % 2) * 0.5, l = n + 0.3 * F(), p = []; for (let d = 0; d <= l; d += 0.11) if (x + d < E) p.push([x + d, y + 0.014 * (F() - 0.5)]); hair(p, 0.18 + 0.12 * F()); sum += l; if (F() < 0.4 && y + 0.5 < y1) { const v = [], xx = x + Math.floor(F() * n) + 0.5; for (let d = 0; d <= 0.5; d += 0.1) v.push([Math.min(E, xx) + 0.012 * (F() - 0.5), y + d]); hair(v, 0.2); } }
      for (const w of wins) for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) if (F() < 0.6 && !(w.door && j < 0)) { const l = 0.18 + 0.12 * F(), x = w.x + i * w.w / 2, y = w.y + (j > 0 ? w.h : 0); crack(x, y, x + i * l, y + j * l, { w: 0.8, w1: 0.5, a: 0.3, a1: 0.08, arms: 0 }); }
    }
    // ---- blocks laid with no bond: a crack up the pier, a joint over a joint ----
    if (has('bond') && s < 3 - (seed % 2)) { const F = dice(); for (let t = 0; t < 30; t++) { const x = (F() * 2 - 1) * (E - 0.5); if (wins.some((w) => Math.abs(w.x - x) < w.w / 2 + 0.4)) continue; const h = b.fac ? 1 + 0.8 * F() : (y1 - y0) * (0.6 + 0.2 * F()), ya = y0 + 0.2, p = []; let sg = 1; if (b.fac) { crack(x, ya + 0.3, x + 0.06, Math.min(y1 - 0.2, ya + 0.3 + h), { w: 0.8, a: 0.24, a1: 0.08, arms: 0 }); break; } for (let y = ya; y < Math.min(y1 - 0.1, ya + h * k); y += step) { const e = sg * (0.015 + 0.025 * F()); sg = -sg; p.push([x + e, y], [x + e, y + step]); } g.strokeStyle = `rgba(70,66,60,${0.25 + 0.2 * k})`; g.lineWidth = 1; g.beginPath(); p.forEach((z, i) => (i ? g.lineTo(X(z[0]), Y(z[1])) : g.moveTo(X(z[0]), Y(z[1])))); g.stroke(); break; } }
    // ---- no ring beam: along the course under the roof from the corners, and down from it ----
    if (has('belt')) {
      const F = dice(), y = y1 - 0.2 - 0.05 * F(), gable = b.top - y1 > 0.4, far = gable ? 0.5 + 0.5 * F() : E * (0.35 + 0.6 * k); for (const o of [-1, 1]) { let gap = 0; for (let d = 0; d < far; d += 0.1) { if (gap > 0) { gap--; continue; } if (F() < 0.1) gap = 2 + Math.floor(F() * 3); const t = d / E; g.strokeStyle = `rgba(70,66,60,${lerp(0.36, 0.12, t) * (0.5 + 0.5 * k)})`; g.lineWidth = lerp(1.1, 0.6, t); g.beginPath(); g.moveTo(X(o * (E - d)), Y(y + 0.014 * (F() - 0.5))); g.lineTo(X(o * (E - d - 0.1)), Y(y + 0.014 * (F() - 0.5))); g.stroke(); } }
      if (!gable) for (const x of [-(E - 0.4 - 0.3 * F()), E - 0.4 - 0.3 * F(), (F() - 0.5) * E]) if (!wins.some((w) => Math.abs(w.x - x) < w.w / 2 + 0.1 && w.y + w.h > y - 0.7)) crack(x, y, x + (x > 0 ? -1 : 1) * 0.2 * F(), y - 0.35 - 0.35 * F(), { w: 0.9, a: 0.34, a1: 0.08, arms: 0 });
    }
    // ---- no foam round the windows: the wet at their lower corners, runs off the sill's ends ----
    if (has('foam')) for (const w of wins) if (!w.door) for (const o of [-1, 1]) { const x = w.x + o * (w.w / 2 + 0.06); soft(x, w.y - 0.1, 0.13 + 0.06 * R(), '78,72,58', 0.2 * k); run(x, w.y - 0.05, 0.035 + 0.02 * R(), Math.min(w.y - y0, (0.3 + 0.4 * R()) * (0.5 + 0.5 * k)), '78,72,58', 0.26 * k, 0.6); }
    // ---- no membrane under the roof: tea-coloured runs from under the eaves, about a place or two ----
    if (has('memb')) { const F = dice(), gable = b.top - y1 > 0.4, at = [(F() * 2 - 1) * E * 0.8, (F() * 2 - 1) * E * 0.8]; for (let i = 0; i < (gable ? 1 : 4); i++) run(at[i % 2] + (F() - 0.5) * 0.7, y1, 0.05 + 0.05 * F(), (0.4 + 0.8 * F()) * (0.5 + 0.5 * k), '100,80,48', 0.55 * k); }
    // ---- unfinished, open to the rain: runs from the top of the walls and under the openings, soil splashed up ----
    if (raw) { const F = dice(); for (let i = 0; i < E * 3; i++) run((F() * 2 - 1) * E, y1, 0.04 + 0.08 * F(), 0.2 + 0.4 * F(), '74,72,66', 0.16 * k, 0.6); for (const w of wins) if (!w.door) run(w.x + (F() - 0.5) * w.w * 0.8, w.y, 0.06 + 0.05 * F(), 0.2 + 0.3 * F(), '74,72,66', 0.15 * k); const G = g.createLinearGradient(0, Y(y0), 0, Y(y0 + 0.28)); G.addColorStop(0, `rgba(112,92,68,${0.2 * k})`); G.addColorStop(1, 'rgba(112,92,68,0)'); g.fillStyle = G; g.fillRect(X(-E - 0.05), Y(y0 + 0.28), (2 * E + 0.1) * S, 0.28 * S); }
    g.restore();
  }
}
// the ground about it: trodden soil — a ragged band and the lorries' way to the road by an unfinished house, a narrow strip by a finished one; or the blind area
// it was given (one picture on the lawn; local metres, the street to +z)
export function groundOf(b, o, front) {
  const raw = o.raw, yard = !!o.yard, w = b.w / 2 + 0.05, d = b.d / 2 + 0.05, m = raw ? (yard ? 1.3 : 2.5) : b.blind ? 1 : 0.55, tr = raw && !yard ? front : 0, X1 = w + m + 0.7, Z0 = -d - m - 0.7, Z1 = Math.max(d + m + 0.7, tr), W = 2 * X1, H = Z1 - Z0, K = Math.min(26, 512 / Math.max(W, H)), c = document.createElement('canvas'); c.width = Math.ceil(W * K); c.height = Math.ceil(H * K); const g = c.getContext('2d', { willReadFrequently: true }), R = rng(o.n * 613 + 7), X = (x) => (x + X1) * K, Y = (z) => (z - Z0) * K, I = g.createImageData(c.width, c.height), N = 24, noise = Array.from({ length: N * N }, () => R()), at = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, q = (a, e) => noise[((e % N + N) % N) * N + (a % N + N) % N]; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; }, xt = (o.door ?? 0) * 0.5;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const a = x / K - X1, z = y / K + Z0, e = Math.hypot(Math.max(0, Math.abs(a) - w), Math.max(0, Math.abs(z) - d)), n = at(a * 1.1 + 40, z * 1.1 + 40), n2 = at(a * 5 + 9, z * 5 + 9), rag = raw ? 0.8 : b.blind ? 0.02 : 0.24; let A = (m + (n - 0.5) * rag - e) / (raw ? 0.3 : b.blind ? 0.05 : 0.15); if (tr) A = Math.max(A, z > 0 ? (1.4 + (n - 0.5) * 0.7 - Math.abs(a - xt)) / 0.3 : 0); A = Math.max(0, Math.min(1, A)); if (raw && n2 > 0.72) A *= 0.25;
    const rut = tr && z > d ? Math.max(0, 1 - Math.abs(Math.abs(a - xt) - 0.85) / 0.22) : 0, l = 0.86 + 0.28 * n2 - 0.16 * rut, C = b.blind && !raw ? [158, 156, 150] : [128, 113, 94], i = (y * c.width + x) * 4; I.data[i] = C[0] * l; I.data[i + 1] = C[1] * l; I.data[i + 2] = C[2] * l; I.data[i + 3] = A * 255;
  }
  g.putImageData(I, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const mt = new THREE.MeshStandardMaterial({ map: t, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); mt.name = 'home-ground'; return [{ g: new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2).translate(0, 0.015, (Z0 + Z1) / 2), m: mt }];
}

// the board: sold, for how much, its stars
function board(o) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 288; const q = c.getContext('2d'); q.fillStyle = '#9a7a52'; q.fillRect(0, 0, 384, 288); q.fillStyle = '#f4efe4'; q.fillRect(0, 0, 384, 256); q.fillStyle = '#2f6b3a'; q.fillRect(0, 0, 384, 84);
  q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; q.font = '700 52px system-ui, sans-serif'; q.fillText(LANG === 'en' ? 'SOLD' : 'ПРОДАНО', 192, 45); q.fillStyle = '#23211d'; q.font = '700 68px system-ui, sans-serif'; q.fillText(usd(o.price), 192, 136);
  if (o.raw) { q.font = '600 40px system-ui, sans-serif'; q.fillText(LANG === 'en' ? 'unfinished' : 'недострой', 192, 214); } else for (let i = 0; i < 3; i++) { q.beginPath(); for (let j = 0; j < 10; j++) { const a = j * Math.PI / 5 - Math.PI / 2, r = j % 2 ? 11 : 26; q.lineTo(192 + (i - 1) * 66 + Math.cos(a) * r, 212 + Math.sin(a) * r); } q.closePath(); q.fillStyle = i < o.stars ? '#e39a2d' : '#d6cfbf'; q.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }); m.name = 'home-board';
  const pos = [], nor = [], uv = [], idx = [], put = (g, face) => { const v = pos.length / 3, U = g.attributes.uv; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < U.count; i++) uv.push(face ? U.getX(i) : 0.5, face ? 1 / 9 + U.getY(i) * 8 / 9 : 0.05); idx.push(...Array.from(g.index.array, (i) => i + v)); };
  for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.08, 1.9, 0.08).translate(s * 0.72, 0.95, -0.055)); put(new THREE.BoxGeometry(1.62, 1.08, 0.02).translate(0, 1.38, 0)); put(new THREE.PlaneGeometry(1.6, 1.0667).translate(0, 1.38, 0.013), true); put(new THREE.PlaneGeometry(1.6, 1.0667).rotateY(Math.PI).translate(0, 1.38, -0.1), true); put(new THREE.BoxGeometry(1.62, 1.08, 0.004).translate(0, 1.38, -0.097));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return [{ g, m }];
}
