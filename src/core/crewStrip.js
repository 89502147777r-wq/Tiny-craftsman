import * as THREE from 'three';
import { MODEL_SCALE, M_SAND, M_G5, M_G20, CONCRETE } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { FitJob, ease } from '../tools/fitJob.js';
import { digPit, bedPit, ramSteps } from '../tools/pitJob.js';
import { linesOf, contains, bbox } from '../world/outlines.js';
import { fieldsOf, FLOOR, layTime } from '../world/groundFloor.js';
import { rodsOf } from '../world/rebar.js';

// A strip foundation and the floor on the ground between its strips by the concrete crew (441, the owner: «пока без техники»): the trench by shovels, gravel in
// it rammed with a tamping rammer, the boards, the cage, the concrete from the hose in two layers, the boards off; then in every field sand and gravel, each
// rammed, the film, the insulation, the mesh, the slab level with the strips. By the state of the ground and the records, as all a crew does (crews.js)
const L = (ru, en) => (LANG === 'en' ? en : ru), M = 1 / MODEL_SCALE, MM = M / 1000, V = THREE.Vector3;
export const STRIP_K = 1.25;   // (more hands than a slab of the size takes)
export const BED = 100;

// ---- the state -------------------------------------------------------------------------------------------------
const cellsMemo = new WeakMap();
function cellsOf(t, o) {
  const key = JSON.stringify([o.pts, o.more, o.width, o.depth, t.nx]), was = cellsMemo.get(o.pts); if (was?.key === key) return was;
  const b = bbox(o), st = 0.1 * M, strip = [], R = fieldsOf(o).flatMap((f) => f.rects), field = R.map(() => []);
  for (let z = b.z0 + st / 2; z < b.z1; z += st) for (let x = b.x0 + st / 2; x < b.x1; x += st) { if (!t.inside(x, z)) continue; if (contains(o, x, z)) { if (!contains({ ...o, width: o.width - 90 * MM }, x, z)) continue; strip.push(t.index(x, z)); } else R.forEach(([x0, z0, x1, z1], k) => { const e = 60 * MM; if (x > x0 + e && x < x1 - e && z > z0 + e && z < z1 - e) field[k].push(t.index(x, z)); }); }
  const out = { key, strip, field, R }; cellsMemo.set(o.pts, out); return out;
}
function share(t, list, deep, sand, bed, conc) {
  const o = { n: list.length, dug: 0, sand: 0, bed: 0, comp: 0, conc: 0 }, K = t.lH.length / t.nat.length;
  for (const i of list) { let s = 0, g = 0; for (let k = 0; k < t.lN[i]; k++) { const m = t.lM[i * K + k], h = t.lH[i * K + k]; if (m === M_SAND) s += h; if (m === M_G5 || m === M_G20) g += h; }
    if (t.orig[i] - t.nat[i] > deep * MM) o.dug++; if (s > sand * MM) o.sand++; if (s + g > bed * MM) o.bed++; if (t.comp[i] > 0.8) o.comp++; if (t.conc[i] > conc * MM) o.conc++; }
  for (const k of ['dug', 'sand', 'bed', 'comp', 'conc']) o[k] /= Math.max(1, o.n); return o;
}
export function stripState(app, o) {
  const t = app.terrain, C = cellsOf(t, o), deep = o.depth * MODEL_SCALE; return { S: share(t, C.strip, Math.min(deep - 60, deep * 0.85), 1e9, 70, 350), F: C.field.map((l) => share(t, l, FLOOR.dig - 30, FLOOR.sand - 20, FLOOR.sand + FLOOR.grav - 20, 150)), R: C.R, rec: app.objects.all('floor').find((r) => r.outlineId === o.id) || null };
}
// (as crews.js's soil: what the sheet and the project ask of it)
export function stripSoil(app, o) { const { S, F } = stripState(app, o), n = Math.max(1, F.length), f = F.reduce((s, q) => s + q.conc, 0) / n; return { ...S, conc: F.length ? Math.min(S.conc, f) : S.conc, cast: S.conc }; }
export function stripLeft(app, o, forms) {
  const { S, F, rec } = stripState(app, o), cast = S.conc > 0.93, n = Math.max(1, F.length), f = F.reduce((s, q) => s + (q.conc > 0.93 ? 1 : 0.15 * q.dug + 0.2 * q.bed + (rec?.xps === 2 ? 0.25 : rec?.film ? 0.05 : 0)), 0) / n, st = cast ? 1 - (forms.length ? 0.05 : 0) : 0.35 * S.dug + 0.1 * S.bed + (forms.length ? 0.15 : 0);
  return Math.max(0, 1 - (F.length ? 0.6 * st + 0.4 * f : st));
}

// ---- the way along the strips: from line to line, s in the model's units ----
function wayOf(o) {
  const seg = []; let sum = 0; for (const Q of linesOf(o)) for (let k = 1; k < Q.length; k++) { const l = Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); if (l > 1e-6) { seg.push({ s: sum, l, a: Q[k - 1], b: Q[k] }); sum += l; } }
  const at = (s) => { const q = seg.find((e) => s <= e.s + e.l + 1e-9) || seg.at(-1), f = Math.max(0, Math.min(1, (s - q.s) / q.l)); return [q.a[0] + (q.b[0] - q.a[0]) * f, q.a[1] + (q.b[1] - q.a[1]) * f, Math.atan2(q.b[0] - q.a[0], q.b[1] - q.a[1])]; };
  const of = (x, z) => { let d = Infinity, s = 0; for (const e of seg) { const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], f = Math.max(0, Math.min(1, ((x - e.a[0]) * dx + (z - e.a[1]) * dz) / (e.l * e.l))), q = Math.hypot(e.a[0] + dx * f - x, e.a[1] + dz * f - z); if (q < d - 1e-7) { d = q; s = e.s + e.l * f; } } return s; };
  // (near: the same, only close to s0 along the way — the ring's end by its beginning, a joint of two strips)
  const near = (x, z, s0) => { let d = Infinity, s = s0; for (const e of seg) { if (e.s > s0 + 1e-6 || e.s + e.l < s0 - 1.5 * M) continue; const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], f = Math.max(0, Math.min(1, ((x - e.a[0]) * dx + (z - e.a[1]) * dz) / (e.l * e.l))), q = Math.hypot(e.a[0] + dx * f - x, e.a[1] + dz * f - z); if (q < d) { d = q; s = e.s + e.l * f; } } return s; };
  return { sum, at, of, near };
}
// the cells of the strips with their place on the way; the box they lie in
function gridOf(t, o, W) {
  const b = bbox(o), ix0 = Math.max(0, Math.floor(t.toCellX(b.x0))), ix1 = Math.min(t.rx, Math.ceil(t.toCellX(b.x1))), iz0 = Math.max(0, Math.floor(t.toCellZ(b.z0))), iz1 = Math.min(t.rz, Math.ceil(t.toCellZ(b.z1))), w = ix1 - ix0 + 1, cells = [];
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (contains(o, x, z)) cells.push({ i: iz * t.nx + ix, k: (iz - iz0) * w + ix - ix0, x, z, s: W.of(x, z) }); }
  const map = new Array(w * (iz1 - iz0 + 1)); for (const c of cells) map[c.k] = c;
  // (near: f for each cell within r of a point, and the ground marked there only)
  const near = (x, z, r, f) => { const a = Math.max(ix0, Math.floor(t.toCellX(x - r))), b1 = Math.min(ix1, Math.ceil(t.toCellX(x + r))), c0 = Math.max(iz0, Math.floor(t.toCellZ(z - r))), d = Math.min(iz1, Math.ceil(t.toCellZ(z + r))); for (let iz = c0; iz <= d; iz++) for (let ix = a; ix <= b1; ix++) { const c = map[(iz - iz0) * w + ix - ix0]; if (c) f(c); } t._touch(a, c0, b1, d); };
  return { cells, w, h: iz1 - iz0 + 1, near, touch: () => t._touch(ix0, iz0, ix1, iz1) };
}
const at3 = (app, x, z) => new V(x, app.terrain.heightAt(x, z), z);

// ---- gravel in the trench: barrowfuls along it, spread, rammed down from 115 to 100 mm ----
function bedStrip(app, o, ram) {
  const t = app.terrain, W = wayOf(o), G = gridOf(t, o, W), Z = G.cells.filter((c) => !(t.conc[c.i] > 1e-6)), H = BED * MM, over = 1.15, steps = [], n = Math.max(4, Math.round(W.sum / M / 1.1)), vol = Z.length * t.cellArea * H * over, heaps = [];
  const base = Z.map((c) => t.nat[c.i]).sort((a, b) => a - b)[Z.length >> 1], top = base + H; for (const c of Z) c.sat = 0;
  app.journal.begin('strip-bed', { id: o.id }, app.clock);
  steps.push([Math.max(3, n * 0.16), (u) => { const f = u * n; for (let k = 0; k < Math.min(n, Math.ceil(f)); k++) { const p = W.at(W.sum * (k + 0.5) / n); if (!heaps[k]) heaps[k] = t.heapStart(p[0], p[1], vol / n, Math.tan(38 * Math.PI / 180)); t.heapTo(heaps[k], vol / n * Math.min(1, f - k), M_G5); } if (u < 1 && Math.random() < 0.2) app.sfx?.pour?.(0.4, 'gravel_pour'); }]);
  const lay = (c, k) => { const y = base + H * (1 + (over - 1) * (1 - k)), h = t.loose[c.i], w = Math.max(0, y - t.nat[c.i]); if (h > w + 1e-7) t._pop(c.i, h - w); else if (w > h + 1e-7) t._push(c.i, w - h, M_G5); };
  steps.push([Math.max(2, W.sum / M * 0.1), (u) => { const f = W.sum * u; for (const c of Z) if (c.s <= f && !c.flat) { c.flat = true; lay(c, 0); } if (u >= 1) for (const c of Z) lay(c, 0); G.touch(); if (Math.random() < 0.2) app.sfx?.play?.('rake', { vol: 0.4 }); }]);
  if (ram) for (const Q of linesOf(o)) ramSteps(app, steps, Q, (x, z) => top + (over - 1) * H * 0.4, (x, z, u) => { const r = o.width * 0.72; G.near(x, z, r, (c) => { const d = Math.hypot(c.x - x, c.z - z); if (d > r || t.conc[c.i] > 1e-6) return; const k = Math.min(1, (r - d) / (r * 0.25)); if (k > c.sat) { c.sat = k; lay(c, k); t.comp[c.i] = Math.max(t.comp[c.i], k); } }); }, { passes: 1, v: 2, min: 1.5 });
  if (ram) steps.push([0, () => { for (const c of Z) { lay(c, 1); t.comp[c.i] = 1; } G.touch(); }]);
  const off = () => { app.concreteGear.set(null); app.sfx?.engine?.('compactor', 0); };
  new FitJob(app, { steps, onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); app.journal.commit(app.clock); } });
}

// a walk along the strips, line after line, at v m/s: a short stop at each corner (dwell, s), the tool lifted over to where the next line begins (hop, s) —
// { T, at: t → { p: [x, z, yaw], s (on wayOf), up: 0…1 — how far it is lifted } }
export function tourOf(o, v, { dwell = 0, hop = 1.2 } = {}) {
  const L = []; let t = 0, s = 0; for (const Q of linesOf(o)) { if (L.length) { const a = L.at(-1).b; L.push({ t, d: hop, a, b: Q[0], s0: s, s1: s, up: true }); t += hop; }
    for (let k = 1; k < Q.length; k++) { const l = Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); if (l < 1e-6) continue; const d = l / M / v; L.push({ t, d, a: Q[k - 1], b: Q[k], s0: s, s1: s + l }); t += d; s += l; if (dwell) { L.push({ t, d: dwell, a: Q[k - 1], b: Q[k], s0: s, s1: s, hold: true }); t += dwell; } } }
  return { T: t, L, at: (x) => { const q = L.find((e) => x <= e.t + e.d) || L.at(-1), f = q.hold ? 1 : Math.max(0, Math.min(1, (x - q.t) / q.d)), g = q.up ? ease(f) : f; return { p: [q.a[0] + (q.b[0] - q.a[0]) * g, q.a[1] + (q.b[1] - q.a[1]) * g, Math.atan2(q.b[0] - q.a[0], q.b[1] - q.a[1])], s: q.s0 + (q.s1 - q.s0) * f, up: q.up ? Math.sin(f * Math.PI) : 0, hop: !!q.up }; } };
}
// where the poker goes in along the strips, and how it moves there: down, held, up, over to the next place — aside only when it is out of the concrete.
// at(t) → { x, z, out: 0 (at its depth) … 1 (over the concrete), hop }
export function dipsOf(o, n) {
  const P = [], lines = linesOf(o).map((Q) => { const g = []; let l = 0; for (let k = 1; k < Q.length; k++) { const d = Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); if (d > 1e-6) { g.push([l, d, Q[k - 1], Q[k]]); l += d; } } return { g, l }; }), sum = lines.reduce((e, q) => e + q.l, 0); let t = 0;
  lines.forEach(({ g, l }, i) => { const m = Math.max(2, Math.round(n * l / sum)); for (let k = 0; k < m; k++) { const s = l * (k + 0.5) / m, [a, d, p, q] = g.find((e) => s <= e[0] + e[1]) || g.at(-1), f = (s - a) / d; if (i && !k) t += 0.9; P.push({ t, x: p[0] + (q[0] - p[0]) * f, z: p[1] + (q[1] - p[1]) * f, far: !!(i && !k) }); t += 0.36; } });
  return { T: t, n: P.length, at: (x) => { let k = P.findIndex((e) => x < e.t); k = k < 0 ? P.length - 1 : k - 1; if (k < 0) k = 0; const a = P[k], b = P[k + 1], u = (x - a.t) / 0.36; if (u < 0.22) return { x: a.x, z: a.z, out: 1 - ease(Math.max(0, u) / 0.22) }; if (u < 0.5) return { x: a.x, z: a.z, out: 0 }; if (u < 0.72) return { x: a.x, z: a.z, out: ease((u - 0.5) / 0.22) }; if (!b) return { x: a.x, z: a.z, out: 1 }; const g = ease(Math.min(1, (x - a.t - 0.26) / (b.t - a.t - 0.26))); return { x: a.x + (b.x - a.x) * g, z: a.z + (b.z - a.z) * g, out: 1 + (b.far ? Math.sin(g * Math.PI) * 1.2 : 0) }; } };
}
// ---- the concrete into the trench: two layers. It comes out of the hose and nowhere else: its front stands by where the stream falls, sloping ahead of it
// and into every strip that joins; the poker after it (the realist, 442) ----
function pourStrip(app, o, top) {
  const t = app.terrain, G = app.concreteGear, W = wayOf(o), D = gridOf(t, o, W), Z = D.cells, slope = 1.3 * M, sq = t.cell / slope, dg = sq * Math.SQRT2, K = new Float32Array(D.w * D.h), inn = new Uint8Array(D.w * D.h), LIFTS = 2, way = tourOf(o, 2.3, { dwell: 0.4 }), dips = dipsOf(o, 26), rub = tourOf(o, 2.5, { hop: 1 });
  for (const c of Z) { inn[c.k] = 1; c.H = Math.max(0, top - t.nat[c.i] - t.loose[c.i]); c.b = (Math.sin(c.x * 63 + c.z * 29) + Math.sin(c.z * 87 - c.x * 41)) * 6 * MM; }
  const low = Z.map((c) => t.nat[c.i] + t.loose[c.i]).sort((a, b) => a - b)[Z.length >> 1], NOSE = 240 * MM;   // (concreteGear holds the poker's nose so much under where it is set)
  const off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); app.sfx?.engine?.('vibro', 0); };
  const put = (c, h, sm) => { if (t.conc[c.i] <= 1e-6) { t.cBase[c.i] = 0; t.cTime[c.i] = app.clock; } t.cY[c.i] = 0.001; t.conc[c.i] = h; t.cSm[c.i] = sm; };
  app.journal.begin('strip-pour', { id: o.id }, app.clock); const steps = [[0.1, () => { app.sfx?.engine?.('pump', 0.5); }]], ground = (x, z) => (t.inside(x, z) ? t.heightAt(x, z) : top);
  for (let l = 0; l < LIFTS; l++) {
    let f = 0, on = false; steps.push([way.T + 0.8, (u) => {
      const x = u * (way.T + 0.8), w = way.at(Math.min(way.T, x)), run = x > way.T;
      if (u < 1) {
        // (over to the middle strip: the stream shut off, the hose lifted across)
        const q = at3(app, w.p[0], w.p[1]); if (w.hop) q.y = Math.max(q.y, top) + 0.45 * M * w.up; G.set('hose', q, 0);
        const P = G.pump, away = P?.ready ? Math.hypot(P.hand.x - w.p[0], P.hand.z - w.p[1]) : 9; on = !w.hop && !run && away < (on ? 0.8 : 0.12) * M; if (P?.ready) { if (!on) P.setStream(false); else P.setStream(true, ground, app.clock, 1 / 40); }
        // (the front: as far as the stream itself has come, never back)
        const at = P?.landing; if (at) { const s = Math.min(w.s, W.near(at.x, at.z, w.s)); f = Math.max(f, s); } if (w.hop || run) f = Math.max(f, w.s);
      } else { f = W.sum; G.pump?.setStream(false); G.set(null); }
      const g = f + 0.4 * slope + (run || u >= 1 ? 0.6 * slope * Math.min(1, (x - way.T) / 0.7) : 0); for (const c of Z) K[c.k] = f <= 0 ? 0 : Math.max(0, Math.min(1, (g - c.s) / slope)); if (u >= 1) for (const c of Z) K[c.k] = 1;
      // (it runs on by itself round a corner and into a strip that joins: no wall of concrete where the way ends)
      const w2 = D.w, N = K.length; for (let k = 0; k < N; k++) if (inn[k]) { const x = k % w2; let v = K[k]; if (x && inn[k - 1]) v = Math.max(v, K[k - 1] - sq); if (k >= w2) { if (inn[k - w2]) v = Math.max(v, K[k - w2] - sq); if (x && inn[k - w2 - 1]) v = Math.max(v, K[k - w2 - 1] - dg); if (x < w2 - 1 && inn[k - w2 + 1]) v = Math.max(v, K[k - w2 + 1] - dg); } K[k] = v; }
      for (let k = N - 1; k >= 0; k--) if (inn[k]) { const x = k % w2; let v = K[k]; if (x < w2 - 1 && inn[k + 1]) v = Math.max(v, K[k + 1] - sq); if (k + w2 < N) { if (inn[k + w2]) v = Math.max(v, K[k + w2] - sq); if (x && inn[k + w2 - 1]) v = Math.max(v, K[k + w2 - 1] - dg); if (x < w2 - 1 && inn[k + w2 + 1]) v = Math.max(v, K[k + w2 + 1] - dg); } K[k] = v; }
      for (const c of Z) { const k = K[c.k]; if (k <= 0) continue; const h = Math.max(0, c.H * (l + k * (2 - k)) / LIFTS + (k > 0.15 ? c.b * (l || k < 1 ? 1 : 0.6) : 0)); if (h > t.conc[c.i] || k >= 1) put(c, h, 0.3); }
      D.touch();
    }]);
    // (the poker: 26 places a layer, 50 mm off the gravel, 70 mm into the layer under)
    const lvl = l ? top : (top + low) / 2, deep = l ? (top + low) / 2 - 70 * MM : low + 50 * MM, high = lvl + 90 * MM; steps.push([dips.T, (u) => { if (u < 1) { const q = dips.at(u * dips.T); G.set('vibro', new V(q.x, deep + (high - deep) * q.out + NOSE, q.z), 0, true); } else G.set(null); app.sfx?.engine?.('vibro', u < 1 ? 0.35 : 0); app.sfx?.engine?.('pump', l || u < 1 ? 0 : 0.5); }]);
  }
  // (the top struck off along the boards)
  steps.push([rub.T, (u) => { const w = rub.at(u * rub.T), p = w.p; for (const c of Z) if ((c.s <= w.s || u >= 1) && t.cSm[c.i] < 0.7) put(c, c.H, 0.75); D.touch(); if (u < 1) G.set('trowel', new V(p[0], top + 0.4 * M * w.up, p[1]), p[2], u === 0); app.sfx?.play?.('trowel', { vol: 0.25, gap: 0.6 }); }], [0.1, () => off()]);
  new FitJob(app, { steps, onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); for (const c of Z) { put(c, c.H, 1); t.cY[c.i] = 0; } t.cActive = null; app.journal.commit(app.clock); } });
}

// ---- the floor -----------------------------------------------------------------------------------------------
// a layer of its record put down piece by piece (groundFloor.js draws it)
function layFloor(app, r, layers, patch, sound) {
  const view = app.floorView, off = () => { view.live = null; }; app.journal.begin('floor-' + layers[0][0], { id: r.outlineId }, app.clock); let k = -1;
  new FitJob(app, { steps: layers.map(([layer, dur]) => [dur, (u) => { view.live = { id: r.id, layer, u }; const n = Math.floor(u * dur * 3); if (n !== k && u < 1) { k = n; app.sfx?.play?.(sound, { vol: 0.5, gap: 0.2 }); } }]), onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); app.objects.update(r.id, patch); app.journal.commit(app.clock); } });
}
// the mesh: sheets of whole cells lapped by one, on plastic chairs 30 mm over the boards; the rows laid half a sheet off each other — never four sheets in
// one corner — and each a sheet's thickness over the ones it laps: three levels do (a brick bond coloured in three)
export function sheetsOf([x0, z0, x1, z1], y) {
  const c = FLOOR.cell, e = 50 * MM, out = [], long = x1 - x0 >= z1 - z0, cut = (a, b, max, half) => { const n = Math.max(1, Math.floor((b - a) / c + 1e-6)), a0 = (a + b - n * c) / 2, P = []; for (let k = 0; k < n;) { const m = Math.min(half && !k && n > max ? max >> 1 : max, n - k); P.push([a0 + k * c, a0 + (k + m) * c]); k += m; if (k < n) k -= 1; } return P; };
  const A = long ? [x0, x1] : [z0, z1], C = long ? [z0, z1] : [x0, x1];
  cut(C[0] + e, C[1] - e, 14).forEach(([c0, c1], j) => cut(A[0] + e, A[1] - e, 20, j % 2).forEach(([a0, a1], i) => { const q = i - ((j + 1) >> 1), lv = ((q + 2 * j) % 3 + 3) % 3; out.push({ type: 'mesh', ...(long ? { x0: a0, z0: c0, x1: a1, z1: c1 } : { x0: c0, z0: a0, x1: c1, z1: a1 }), y: y + lv * FLOOR.d * 2, cell: c, d: FLOOR.d }); }));
  // (the chairs: under crossings four cells apart, the outermost one cell in; where a sheet lies on another one that carries it)
  const at = (n) => { if (n < 3) return [n >> 1]; const k = Math.ceil((n - 2) / 4), P = []; for (let i = 0; i <= k; i++) P.push(1 + Math.round((n - 2) * i / k)); return P; }, base = y - FLOOR.cover * MM;
  for (const s of out) { const n = Math.round((s.x1 - s.x0) / c), m = Math.round((s.z1 - s.z0) / c); s.chairs = at(n).flatMap((i) => at(m).map((j) => [s.x0 + i * c, base, s.z0 + j * c, s.y - base])).filter(([x, , z]) => !out.some((q) => q.y < s.y - 1e-9 && x > q.x0 - 1e-6 && x < q.x1 + 1e-6 && z > q.z0 - 1e-6 && z < q.z1 + 1e-6)); }
  return out;
}
function layMesh(app, o, list) {
  const view = app.rebarView, bars = list.map((r) => rodsOf(r)), chairs = list.flatMap((r) => r.chairs), off = () => { view.live = null; view.dirty = true; }, low = list.map((r, i) => i).sort((a, b) => list[a].y - list[b].y), show = (n, k, u) => { const rods = []; for (let i = 0; i < k; i++) rods.push(...bars[low[i]]); if (u != null) { const h = 700 * MM * (1 - ease(u)); for (const b of bars[low[k]]) rods.push([b[0], b[1] + h, b[2], b[3], b[4] + h, b[5], b[6]]); } view.live = { rods, chairs: chairs.slice(0, n) }; view.dirty = true; };
  app.journal.begin('floor-mesh', { id: o.id }, app.clock); let was = 0;
  new FitJob(app, { steps: [[Math.min(2.4, 0.5 + chairs.length * 0.02), (u) => { const n = Math.ceil(chairs.length * u); if (n !== was) { was = n; show(n, 0); app.sfx?.play?.('plank', { vol: 0.2, gap: 0.12 }); } }], ...low.map((_, k) => [0.7, (u) => { show(chairs.length, k, u); if (u >= 1) app.sfx?.play?.('rebar', { vol: 0.5, gap: 0.1 }); }])], onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); for (const r of list) app.objects.add(r); app.journal.commit(app.clock); } });
}

// ---- the next piece of work, or null: all done ----
export function stripStep(C, r, o) {
  const app = C.app, t = app.terrain, O = app.objects, { S, F, R, rec } = stripState(app, o), forms = O.all('form').filter((f) => f.outlineId === o.id), ram = !r.bad.includes('compact');
  const slab = (f) => { const k = app.settings.slab; app.settings.slab = 400; try { f(); } finally { app.settings.slab = k; } }, num = (v) => (LANG === 'en' ? String(v) : String(v).replace('.', ','));
  if (S.conc < 0.93) {
    if (S.dug < 0.95 && S.bed < 0.5) return [L('Копают траншею лопатами', 'Digging the trench by hand'), () => digPit(app, o)];
    if (S.bed < 0.9 && S.conc < 0.05) return [L('Щебень 10 см на дно, трамбуют «ногой»', 'Gravel, 10 cm, rammed down'), () => bedStrip(app, o, ram)];
    if (!forms.length) return [L('Ставят опалубку', 'Setting the boards'), () => slab(() => app.formTool.formAround(o))];
    if (!O.all('cage').some((c) => c.outlineId === o.id) && !r.bad.includes('rebar')) return [L('Вяжут каркас', 'Tying the rebar'), () => slab(() => app.rebarTool.cageIn(o)), 0.6];
    return C.rain('pour') || [L('Льют бетон в два слоя', 'Pouring the concrete in two layers'), () => pourStrip(app, o, Math.min(...forms.map((f) => f.y1)))];
  }
  if (forms.length) return [L('Снимают опалубку', 'Taking the boards off'), () => { if (app.formTool.softFor(forms) > 0) C.days(); const [a, b] = o.pts; app.formTool.strip(new V((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2), {}); }];
  if (!R.length) return null;
  const k = (f) => F.findIndex((q) => q.conc < 0.9 && f(q)), where = (i) => (R.length > 1 ? L(`, часть ${i + 1} из ${R.length}`, `, part ${i + 1} of ${R.length}`) : ''), box = (i) => ({ id: o.id, kind: 'rect', x0: R[i][0], z0: R[i][1], x1: R[i][2], z1: R[i][3] }); let i;
  if ((i = k((q) => q.dug < 0.95 && q.bed < 0.5)) >= 0) return [L('Снимают грунт под пол, 20 см', 'Taking off 20 cm of soil for the floor') + where(i), () => { digPit(app, { ...box(i), depth: +(FLOOR.dig / MODEL_SCALE).toFixed(2), hand: true, say: (v) => L(`Снято 20 см под пол, вывезено ${num(v.toFixed(1))} м³ грунта`, `20 cm taken off for the floor, ${v.toFixed(1)} m³ of soil carted off`) }); }];
  if ((i = k((q) => q.sand < 0.95 && q.bed < 0.95)) >= 0) return [L('Песок под пол, 10 см', 'Sand under the floor, 10 cm') + where(i), () => bedPit(app, box(i), FLOOR.sand, 'sand', null, { ram, edge: true })];
  if ((i = k((q) => q.bed < 0.95)) >= 0) return [L('Щебень под пол, 10 см', 'Gravel under the floor, 10 cm') + where(i), () => bedPit(app, box(i), FLOOR.sand + FLOOR.grav, 'g5', null, { from: FLOOR.sand, ram, edge: true })];
  if ((i = k(() => true)) < 0) { const soft = R.some((q) => app.clock - t.cTime[t.index((q[0] + q[2]) / 2, (q[1] + q[3]) / 2)] < CONCRETE.stiff * CONCRETE.cure); return soft && rec?.cast ? [L('Бетон пола набирает прочность', 'The floor is hardening'), () => C.days()] : null; }
  const gy = () => { const q = R[0], v = []; for (let a = 1; a < 8; a++) for (let b = 1; b < 8; b++) v.push(t.heightAt(q[0] + (q[2] - q[0]) * a / 8, q[1] + (q[3] - q[1]) * b / 8)); return v.sort((a, b) => a - b)[v.length >> 1]; }, topY = () => t.heightAt(...mid(o));
  const put = (f) => { let q = rec; if (!q) { app.journal.begin('floor', { id: o.id }, app.clock); q = O.add({ type: 'floor', outlineId: o.id, y: +gy().toFixed(5), top: +topY().toFixed(5), rects: R.map((e) => e.map((v) => +v.toFixed(5))), film: false, xps: 0, cast: 0 }); app.journal.commit(app.clock); } f(q); };
  if (!rec?.film) return [L('Стелют плёнку с заводом на ленту', 'Laying the film, its edges up the strips'), () => put((q) => layFloor(app, q, [['film', layTime(o, q, 'film')]], { film: true }, 'fabric'))];
  if (rec.xps < 2) return [rec.xps ? L('Утеплитель, второй слой вразбежку', 'Insulation, the second layer, joints broken') : L('Лента по краю, утеплитель 5 см', 'Foam tape round the edge, insulation 5 cm'), () => layFloor(app, rec, rec.xps ? [['x1', layTime(o, rec, 'x1')]] : [['tape', layTime(o, rec, 'tape')], ['x0', layTime(o, rec, 'x0')]], { xps: rec.xps + 1 }, 'plank')];
  const y = rec.y + (FLOOR.xps * 2 + FLOOR.cover) * MM, open = R.slice(rec.cast), bare = open.filter((q) => !O.all('mesh').some((m) => m.x0 > q[0] && m.x1 < q[2] && m.z0 > q[1] && m.z1 < q[3])); if (bare.length && !r.bad.includes('rebar')) return [L('Раскладывают сетку', 'Laying the mesh'), () => layMesh(app, o, bare.flatMap((q) => sheetsOf(q, y)))];
  return C.rain('pour') || [L('Льют пол, вровень с лентой', 'Pouring the floor, level with the strips') + where(rec.cast), () => C.pour(box(rec.cast), { thick: FLOOR.xps * 2 + FLOOR.slab, skin: true, top: rec.top, done: () => O.update(rec.id, { cast: rec.cast + 1 }) })];
}
const mid = (o) => { const [a, b] = o.pts; return [a[0] + (b[0] - a[0]) * 0.37, a[1] + (b[1] - a[1]) * 0.37]; };
