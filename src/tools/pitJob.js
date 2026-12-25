import * as THREE from 'three';
import { MODEL_SCALE, M_G20, M_G5, M_SAND } from '../config.js';
import { FitJob } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { plateOver, plateLanes, PLATE, SINK } from '../core/pourWay.js';
import { gradeY, contains, bbox, linesOf } from '../world/outlines.js';

// A marked pit dug by itself («Разметка» → a pit chosen → «Выкопать»; the films' foundations): the pool's way of digging
// (poolTool._dig) for any marked rectangle — layer by layer, bite after bite, each a rounded hollow going down over its
// own short time, back and forth over the pit, the soil thrown out; the walls cut straight and the bottom trimmed level
// at the end. The soil is taken away (said in the toast, as the pool's). → true if the job began
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export function digPit(app, o, done = null) {
  const t = app.terrain;
  if (!o || !['rect', 'trench'].includes(o.kind) || app.physJob) return false;
  // (a strip's trench too, 440: bite after bite along its lines, no wider than it)
  const trench = o.kind === 'trench', bb = bbox(o), y = gradeY(o), x0 = Math.min(bb.x0, bb.x1), x1 = Math.max(bb.x0, bb.x1), z0 = Math.min(bb.z0, bb.z1), z1 = Math.max(bb.z0, bb.z1);
  const way = trench ? linesOf(o).flatMap((L) => L.slice(1).map((b, k) => [L[k], b])) : [], tops = way.flatMap(([a, b]) => [0, 0.25, 0.5, 0.75, 1].map((u) => t.heightAt(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)));
  const g = trench ? Math.max(...tops) : t.heightAt((x0 + x1) / 2, (z0 + z1) / 2), deep = (g - y) / S;   // (mm, real)
  if (deep < 40) { app.ui?.toast('Котлован уже выкопан до отметки'); return false; }
  const inPit = (x, z) => (trench ? contains(o, x, z) : x >= x0 && x <= x1 && z >= z0 && z <= z1) && !(t.conc[t.index(x, z)] > 1e-6);
  const layers = Math.max(1, Math.ceil(deep / 650)), R = trench ? Math.max(350, o.width / S * 0.9) : Math.min(1250, Math.max(500, deep * 1.6)), SP = R * 1.08, rr = Math.random, before = t.totalVolume();
  const ns = Math.max(1, Math.ceil((x1 - x0) / MM(SP))), nt = Math.max(1, Math.ceil((z1 - z0) / MM(SP))), bites = [];
  for (let L = 0; L < layers; L++) {
    const yT = g - (g - y) * L / layers, yL = g - (g - y) * (L + 1) / layers - MM(L === layers - 1 ? 0 : 60);
    if (trench) { for (const [a, b] of way) { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / MM(SP))); for (let i = 0; i <= n; i++) bites.push({ x: a[0] + (b[0] - a[0]) * i / n, z: a[1] + (b[1] - a[1]) * i / n, R: MM(R * (0.9 + rr() * 0.3)), deep: yL - MM(rr() * 40), yT, seed: rr() * 6.28, p: 0 }); } continue; }
    for (let j = 0; j <= nt; j++) for (let i0 = 0; i0 <= ns; i0++) {
      const i = (j + L) % 2 ? ns - i0 : i0;
      const bx = x0 + (x1 - x0) * i / ns + (rr() - 0.5) * MM(SP) * 0.8, bz = z0 + (z1 - z0) * j / nt + (rr() - 0.5) * MM(SP) * 0.8;
      bites.push({ x: Math.max(x0, Math.min(x1, bx)), z: Math.max(z0, Math.min(z1, bz)), R: MM(R * (0.8 + rr() * 0.45)), deep: yL - MM(rr() * 60), yT, seed: rr() * 6.28, p: 0 });
    }
  }
  // (hand: by three men with spades, 442 — each in his own third, a front going along; a spade's bite, not a bucket's: ≤ 520 mm wide)
  const hand = o.hand && !trench; if (hand) { bites.length = 0; const lg = x1 - x0 >= z1 - z0, a0 = lg ? x0 : z0, a1 = lg ? x1 : z1, c0 = lg ? z0 : x0, c1 = lg ? z1 : x1, P = 290, na = Math.max(1, Math.ceil((a1 - a0) / MM(P))), nw = Math.max(1, Math.ceil((c1 - c0) / 3 / MM(P)));
    for (let j = 0; j <= na; j++) for (let i = 0; i < nw; i++) for (let w = 0; w < 3; w++) { const c = c0 + (c1 - c0) * (w + ((j % 2 ? nw - 1 - i : i) + 0.5) / nw) / 3, a = a0 + (a1 - a0) * j / na + (rr() - 0.5) * MM(60); bites.push({ x: lg ? a : c, z: lg ? c : a, R: MM(225 + rr() * 25), deep: y - MM(rr() * 25), yT: g, seed: rr() * 6.28, p: 0 }); } }
  const step = hand ? 0.05 : 0.045, life = hand ? 0.14 : 0.3, T = bites.length * step + life, sh = app.shovel, vis = sh?.root.visible, long = x1 - x0 >= z1 - z0;
  app.journal.begin('pit-dig', { id: o.id }, app.clock);
  const steps = [[0, () => { if (sh) sh.root.visible = !!hand; }], [T, (u) => {
    const now = u * T;
    for (let k = 0; k < bites.length; k++) {
      const b = bites[k], p = Math.max(0, Math.min(1, (now - k * step) / life));
      if (p <= b.p) continue;
      b.p = p;
      t.scoop(b.x, b.z, b.R, b.yT + (b.deep - b.yT) * p * p * (3 - 2 * p), b.yT, inPit, b.seed);
      if (p < 1 && rr() < 0.5) { const s = rr() < 0.5 ? 1 : -1; app.particles?.emit(new THREE.Vector3(b.x + (rr() - 0.5) * b.R, b.yT, b.z + (rr() - 0.5) * b.R), new THREE.Vector3(long ? 0 : s * (0.08 + rr() * 0.06), 0.2 + rr() * 0.15, long ? s * (0.08 + rr() * 0.06) : 0), 0, MM(30 + rr() * 30), 0, 0, 0); }
    }
    // (the spade seen at the middle man's bites)
    if (hand && sh) { const b = bites[Math.min(bites.length - 1, Math.max(0, Math.floor(Math.floor(now / step) / 3)) * 3 + 1)], q = Math.max(0, Math.min(1, b.p)); sh.root.visible = u < 1; sh.poseDig(new THREE.Vector3(b.x, b.yT, b.z), new THREE.Vector2(long ? 1 : 0, long ? 0 : 1), b.yT + (b.deep - b.yT) * q, false); }
    if (rr() < 0.15) app.sfx?.play?.('shovel_dig');
  }], [0, () => { if (sh) sh.root.visible = vis; }], [0.1, (u) => { if (u >= 1) t.levelTo(inPit, y, [x0, z0, x1, z1]); }]];
  new FitJob(app, { steps, parts: [], onAbort: () => app.journal.cancel(), commit: () => {
    app.journal.commit(app.clock);
    const out = Math.max(0, before - t.totalVolume()) * MODEL_SCALE ** 3, w = (x1 - x0) * MODEL_SCALE, h = (z1 - z0) * MODEL_SCALE;
    if (o.say) app.ui?.toast(o.say(out)); else if (trench) app.ui?.toast(LANG === 'en' ? `The trench is dug, ${(deep / 1000).toFixed(2)} m deep — ${out.toFixed(1)} m³ of soil carted off` : `Траншея выкопана, глубина ${(deep / 1000).toFixed(2).replace('.', ',')} м — вывезено ${out.toFixed(1).replace('.', ',')} м³ грунта`);
    else app.ui?.toast(`Котлован ${w.toFixed(1)} × ${h.toFixed(1)} м, глубина ${(deep / 1000).toFixed(2)} м — вынуто ${out.toFixed(1)} м³ (вывезено самосвалом)`);
    done?.(out);
  } });
  return true;
}

// A tamping rammer led along a way (points [x, z], model): pushed onto a job's steps. y(x, z) — the top it goes on; each(x, z, u) — what it has passed (null: nothing);
// v — m/s of the show
export function ramSteps(app, steps, pts, y, each, { passes = 1, v = 3.2, min = 1.2 } = {}) {
  const G = app.concreteGear, seg = []; let sum = 0; for (let p = 0; p < passes; p++) { const W = p % 2 ? pts.slice().reverse() : pts; for (let k = 1; k < W.length; k++) { const l = Math.hypot(W[k][0] - W[k - 1][0], W[k][1] - W[k - 1][1]); if (l > 1e-6) { seg.push([sum, l, W[k - 1], W[k]]); sum += l; } } }
  if (!sum) return; let was = 0;
  steps.push([Math.max(min, sum / MM(1000) / v), (u) => {
    const s1 = u * sum, n = Math.max(1, Math.ceil((s1 - was) / MM(80))); let at = null;
    for (let j = 1; j <= n; j++) { const s = was + (s1 - was) * j / n; let k = seg.findIndex(([a, l]) => s <= a + l + 1e-9); if (k < 0) k = seg.length - 1; const [a, l, p, q] = seg[k], f = Math.min(1, (s - a) / l); at = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[0] - p[0], q[1] - p[1])]; each?.(at[0], at[1], s / sum); }
    was = s1; app.sfx?.engine?.('compactor', u < 1 ? 0.6 : 0); G.plateOn = u < 1; if (u < 1) G.set('rammer', new THREE.Vector3(at[0], y(at[0], at[1]), at[1]), at[2]); else G.set(null);
  }]);
}

// The bed of a dug pit by itself (the pool's way, poolTool._bed, for any marked rectangle): the material tipped in heaps,
// spread level to `thick` mm, rammed with the plate lane after lane. mat: 'g20' | 'sand'. → true if the job began
export function bedPit(app, o, thick = 200, mat = 'g20', done = null, { from = 0, ram = true, edge = false } = {}) {   // (from: mm already lying there — a layer over a layer; ram: the plate)
  const t = app.terrain;
  if (!o || o.kind !== 'rect' || app.physJob) return false;
  const x0 = Math.min(o.x0, o.x1), x1 = Math.max(o.x0, o.x1), z0 = Math.min(o.z0, o.z1), z1 = Math.max(o.z0, o.z1), M = mat === 'sand' ? M_SAND : mat === 'g5' ? M_G5 : M_G20;
  const inPit = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  const ix0 = Math.max(0, Math.floor(t.toCellX(x0))), ix1 = Math.min(t.rx, Math.ceil(t.toCellX(x1))), iz0 = Math.max(0, Math.floor(t.toCellZ(z0))), iz1 = Math.min(t.rz, Math.ceil(t.toCellZ(z1)));
  const cells = []; for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (inPit(x, z) && !(t.conc[iz * t.nx + ix] > 1e-6)) cells.push([iz * t.nx + ix, x, z]); }
  if (!cells.length) return false;
  { const m = MM(400); app.particles?.clearIn?.(x0 - m, z0 - m, x1 + m, z1 + m); }   // (the bottom and its edge cleaned before the bed)
  const base = cells.map((c) => t.nat[c[0]]).sort((a, b) => a - b)[cells.length >> 1], want = MM(thick), yTop = base + want;
  const long = x1 - x0 >= z1 - z0, A0 = long ? x0 : z0, A1 = long ? x1 : z1, C0 = long ? z0 : x0, C1 = long ? z1 : x1, W = (p, c) => (long ? [p, c] : [c, p]);
  const soft = edge ? 0.13 * (want - MM(from)) : ram ? SINK * (want - MM(from)) : 0, area = (x1 - x0) * (z1 - z0), vol = area * (want - MM(from) + soft), heaps = [], steps = [];
  // (the heaps: barrowfuls — none wider than the pit, so nothing runs over its edge into a neighbour's; the realist)
  const tanA = Math.tan((mat === 'sand' ? 33 : 39) * Math.PI / 180), rH = Math.min(MM(900), 0.4 * (C1 - C0)), vH = Math.PI * rH ** 3 * tanA / 3, nH = Math.max(2, Math.min(80, Math.ceil(vol / vH)));
  const nC = Math.max(1, Math.min(Math.floor((C1 - C0) / (2.2 * rH)), Math.ceil(Math.sqrt(nH * (C1 - C0) / (A1 - A0))))), nA = Math.ceil(nH / nC), tH = Math.max(0.05, Math.min(0.4, 3.2 / nH));
  // (edge: spread 13 % high, it goes down under the sole; not rammed — it stays loose and uneven, the realist, 442)
  const rough = (x, z) => (Math.sin(x * 61 + z * 23) + Math.sin(z * 83 - x * 37)) * MM(6), sat = new Map(), lay = (c, k) => { const [i, x, z] = c, h = t.loose[i], w = Math.max(0, yTop + soft * (1 - k) + (ram || !edge ? 0 : rough(x, z)) - t.nat[i]); if (Math.abs(h - w) > 1e-7) { if (h > w) t._pop(i, h - w); else t._push(i, w - h, M); } };
  // (the ground told of what has changed alone — the cells laid since the last time — not of the whole pit: its mesh, its fins and its slumping
  // reckoned for 60 m² at every frame heated the owner's phone, 444)
  let bx = null; const mark = (i) => { const ix = i % t.nx, iz = (i / t.nx) | 0; if (!bx) bx = [ix, iz, ix, iz]; else { if (ix < bx[0]) bx[0] = ix; if (iz < bx[1]) bx[1] = iz; if (ix > bx[2]) bx[2] = ix; if (iz > bx[3]) bx[3] = iz; } }, tell = () => { if (bx) t._touch(...bx); bx = null; };
  const press = (x, z, r) => { for (const c of cells) { const d = Math.hypot(c[1] - x, c[2] - z); if (d >= r) continue; const k = Math.min(1, (r - d) / (r * 0.25)); if (k > (sat.get(c[0]) || 0)) { sat.set(c[0], k); lay(c, k); mark(c[0]); t.comp[c[0]] = Math.max(t.comp[c[0]], k); } } tell(); };
  app.journal.begin('pit-bed', { id: o.id }, app.clock);
  for (let h = 0; h < nH; h++) {
    const [hx, hz] = W(A0 + (A1 - A0) * (Math.floor(h / nC) + 0.5) / nA, C0 + (C1 - C0) * (h % nC + 0.5) / nC);
    steps.push([tH, (u) => {
      if (!heaps[h]) heaps[h] = t.heapStart(hx, hz, vol / nH, tanA);
      t.heapTo(heaps[h], vol / nH * u, M);
      if (u < 1 && Math.random() < 0.25) app.sfx?.pour?.(0.4, mat === 'sand' ? 'sand_pour' : 'gravel_pour');
    }]);
  }
  // (spread: a front going along the pit — behind it the layer lies level)
  steps.push([Math.max(0.6, (A1 - A0) / MM(1000) * 0.12), (u) => {
    const f = A0 + (A1 - A0) * u;
    for (const c of cells) if ((long ? c[1] : c[2]) <= f) { const h = t.loose[c[0]]; lay(c, 0); if (Math.abs(t.loose[c[0]] - h) > 1e-7) mark(c[0]); }   // (level at its top: the hollows the digging left under it are filled — the slab over it is as thick everywhere)
    tell();
    if (Math.random() < 0.2) app.sfx?.play?.('rake', { vol: 0.4 });
  }]);
  // (edge: by a strip of concrete — a rammer along it first, 150 mm off: the plate is not brought so near; the realist, 441)
  if (ram && edge) { const e = MM(180), a = x0 + e, b = x1 - e, c = z0 + e, d = z1 - e; if (b > a && d > c) ramSteps(app, steps, [[a, c], [b, c], [b, d], [a, d], [a, c]], () => yTop + soft * 0.4, (x, z) => press(x, z, MM(250)), { v: 2 }); }
  // (the plate: lane after lane on a serpentine; rammed where it has passed)
  if (ram) { const n7 = Math.max(1, Math.round((C1 - C0) / MM(700))), LN = edge ? Array.from({ length: n7 }, (_, k) => C0 + (C1 - C0) * (k + 0.5) / n7) : plateLanes(C0, C1), pts = [], m = MM(edge ? 335 : 250);   // (by a strip: half the plate's length and 60 mm)
    for (let k = 0; k < LN.length; k++) { const c = LN[k]; if (k % 2) pts.push(W(A1 - m, c), W(A0 + m, c)); else pts.push(W(A0 + m, c), W(A1 - m, c)); }
    const seg = []; let total = 0; for (let k = 1; k < pts.length; k++) { const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); seg.push([total, l]); total += l; }
    const wide = MM(450), G = app.concreteGear, half = MM(PLATE * 500) + 1e-6, inn = new Map(cells.map((c) => [c[0], c])); let was = 0;
    const at = (s) => { let k = seg.findIndex(([a, l]) => s <= a + l); if (k < 0) k = seg.length - 1; const [a, l] = seg[k], f = l > 0 ? Math.min(1, (s - a) / l) : 0, p = pts[k], q = pts[k + 1]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[0] - p[0], q[1] - p[1])]; };
    steps.push([Math.max(0.8, total / MM(1000) * (edge ? 0.4 : 0.125)), (u) => {
      const s = u * total; let k = seg.findIndex(([a, l]) => s <= a + l); if (k < 0) k = seg.length - 1;
      const [a, l] = seg[k], f = l > 0 ? Math.min(1, (s - a) / l) : 0, x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, z = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f;
      app.sfx?.engine?.('compactor', u < 1 ? 0.7 : 0);
      G.plateOn = true; G.set('plate', new THREE.Vector3(x, yTop + soft * 0.3, z), Math.atan2(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]), u === 0);
      if (edge) press(x, z, wide); else { plateOver(t, at, was, s, half, (i) => { const c = inn.get(i); if (c && t.comp[i] < 1) { lay(c, 1); t.comp[i] = 1; } }); was = s; }   // (a strip as wide as a lane, however fast it is shown: it was a disc a frame — the owner, 452)
      if (u >= 1) { t._touch(ix0, iz0, ix1, iz1); for (const c of cells) { lay(c, 1); t.comp[c[0]] = 1; } G.plateOn = false; G.set(null); }
    }]);
  }
  new FitJob(app, { steps, parts: [], onAbort: () => { app.journal.cancel(); app.concreteGear.set(null); app.sfx?.engine?.('compactor', 0); }, commit: () => {
    app.journal.commit(app.clock);
    if (LANG === 'en') app.ui?.toast(`${mat === 'sand' ? 'Sand' : mat === 'g5' ? 'Gravel 5–20' : 'Gravel 20–40'}, ${thick - from} mm, ${ram ? 'rammed' : 'laid loose'}: ${(vol * MODEL_SCALE ** 3).toFixed(1)} m³`); else app.ui?.toast(`${mat === 'sand' ? 'Песок' : mat === 'g5' ? 'Щебень 5–20' : 'Щебень 20–40'} слоем ${thick - from} мм ${ram ? 'утрамбован виброплитой' : 'насыпан'} — ${(vol * MODEL_SCALE ** 3).toFixed(1)} м³`);
    done?.();
  } });
  return true;
}
