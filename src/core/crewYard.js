import * as THREE from 'three';
import { wallUnits } from '../world/timberWalls.js';
import { MODEL_SCALE, M_G5, M_BLACK } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { FitJob } from '../tools/fitJob.js';
import { projectOf } from './projects.js';
import { FRONT } from './jobs.js';
import { WORK } from './yardValue.js';
import { PRICE } from './budget.js';
import { GATE, HX, HZ } from '../world/street.js';
import { newPool, poolFits, pitOutline, pitBox, deckRing, worldBox, faces, cellsOf as coatCells, sheetsOf, copeLayout, waterMax, MOSAICS, PW, PF, floorTopY, POOL } from '../world/pool.js';
import { eqBox, eqPlace, fitLadder } from '../world/poolKit.js';
import { digPlace, machinesHere } from './poolDig.js';
import { uStrength } from '../tools/lintels.js';
import { filletLine, lineWhy, kerbsOf, paversOf, lengthOf, kerbOuter, inQuads } from '../world/garden.js';
import { areaOf, mainDir } from '../world/lawn.js';
import { PLANTS } from '../world/plants.js';
import { bays2, pegXZ } from '../world/fence2.js';
import { PROPS } from '../world/siteProps.js';
import { WATER } from '../world/pitched.js';

// The plot by hired hands (the owner, 2026-12-23: «Пункт 3 делай» — fencers, a pool, the garden): what the player has marked out or begun is
// finished; with nothing there — a plain good plan of their own: a fence along the street (at the sides and the back the neighbours' stand), a
// pool behind the house or beside it, a path from the wicket to the door, a paved stand for the car behind the gate, turf, trees, lamps. Every
// piece of work is the player's own tool's, a journal entry each. All sizes here in metres.
const L = (ru, en) => (LANG === 'en' ? en : ru), M = 1 / MODEL_SCALE, MM = M / 1000, V = THREE.Vector3;
export const POOLS = { s: [6000, 3000], m: [7000, 3500], l: [8000, 4000] };
// what is chosen when they are hired: [key, name] — the first is the one ready chosen
export const OPTS = {
  fence: [['picket', ['Евроштакетник', 'Metal pickets']], ['slat', ['Доска ДПК', 'Composite boards']], ['prof', ['Профлист', 'Profiled sheet']], ['mesh', ['3D-сетка', 'Mesh panels']]],
  pool: [['s', ['6 × 3 м', '6 × 3 m']], ['m', ['7 × 3,5 м', '7 × 3.5 m']], ['l', ['8 × 4 м', '8 × 4 m']]],
  garden: [['front', ['Перед домом', 'In front of the house']], ['all', ['Весь участок', 'The whole plot']]],
};
export const optOf = (kind, o) => (OPTS[kind]?.some(([k]) => k === o) ? o : OPTS[kind]?.[0][0]);
const HIGH = 1800, SIDE = HX - 0.1, FZ = FRONT / M;

// the house on the plot: its box [x0, z0, x1, z1]; the door [x, z]
export function houseBox(app) {
  const p = projectOf(app); if (p) return [p.cx - p.a / 2, p.cz - p.b / 2, p.cx + p.a / 2, p.cz + p.b / 2];
  const U = wallUnits(app.objects).filter((u) => u.p && u.s); if (U.length < 40) return null; const xs = U.map((u) => u.p[0] / M), zs = U.map((u) => u.p[2] / M); return [Math.min(...xs) - 0.15, Math.min(...zs) - 0.15, Math.max(...xs) + 0.15, Math.max(...zs) + 0.15];
}
function doorOf(app) { const w = app.objects.all('window').filter((q) => String(q.key).startsWith('door') || q.key === 'portal').sort((a, b) => a.z - b.z)[0]; return w ? [w.x / M, w.z / M] : null; }
// the ways in from the street: the gate's bay and the wicket's [x0, x1] — of the fence that stands there, else where the crew puts them
export function ways(app) {
  const g = [GATE - 1.75, GATE + 1.75], f = app.objects.all('fence').find((r) => r.pegs && r.pts.some((p) => Math.abs(p[1] / M - FZ) < 2.5));
  if (f) { const B = bays2(f).map((b) => ({ ...b, x: [pegXZ(f, b.a.s)[0] / M, pegXZ(f, b.b.s)[0] / M].sort((a, b) => a - b) })), hung = (k) => B.find((b) => b.gate >= 0 && String(f.gates[b.gate].type).startsWith('wicket') === k)?.x; return { gate: hung(false) || B.find((b) => b.gate < 0 && !b.railed && b.L >= 3000 && b.L <= 4500)?.x || null, wicket: hung(true) || hung(false) || g, fence: f }; }
  // (the wicket: in line with the door where the gate leaves room for it, else on the gate's side that is handier for it)
  const d = doorOf(app)?.[0] ?? 0, put = (x) => [x - 0.5, x + 0.5], near = (x) => x > g[0] - 1.9 && x < g[1] + 1.9;
  const wicket = !near(d) ? put(d) : [g[0] - 0.5, g[1] + 0.5].map((x) => ({ x, off: Math.abs(x - d) })).sort((a, b) => (a.off > 0.35 && a.off < 1.9 ? 1 : 0) - (b.off > 0.35 && b.off < 1.9 ? 1 : 0) || a.off - b.off).map((q) => put(q.x))[0];
  return { gate: g, wicket, fence: null };
}
// ---- the fence along the street: its record, the posts at the gate and the wicket, the rest spread evenly (≤ 2,5 m) ----
export function fencePlan(app, kind) {
  const { gate, wicket } = ways(app), must = [-SIDE, ...gate, ...wicket, SIDE].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.02), xs = [];
  for (let i = 1; i < must.length; i++) { const a = must[i - 1], l = must[i] - a, way = [gate, wicket].some((w) => Math.abs(w[0] - a) < 0.03 && Math.abs(w[1] - must[i]) < 0.03), n = way ? 1 : Math.ceil(l / 2.5 - 0.001); for (let k = 0; k < n; k++) xs.push(a + l * k / n); }
  xs.push(SIDE); const pts = [[-SIDE * M, FRONT], [SIDE * M, FRONT]];
  return { type: 'fence', v: 2, pts, step: 2500, H: HIGH, kind, pegs: xs.map((x) => ({ s: Math.round((x + SIDE) * 1000) })), rails: [], filled: [], gates: [], done: {} };
}

// the gate: leaves where a car (4,6 m) stands clear of them, else a sliding one
export function gateOf(app) { const P = gardenPlan(app, 'front')?.paths[1]; return P && P.line[1][1] - P.line[0][1] < 6.7 ? 'slide' : 'swing'; }

// ---- the pool: where it goes ----
const over = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m, toM = (b) => b.map((v) => v / M);
const deckBox = (r, w = r.base?.w || 1500) => { const R = deckRing(r, w); return toM(worldBox(r, [R[0][0], R[0][1], R[1][2], R[1][3]])); };
const pathBoxes = (app) => app.objects.all('path').flatMap((r) => kerbOuter(r).map((q) => { const P = q.p || q, xs = P.map((v) => v[0] / M), zs = P.map((v) => v[1] / M); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; }));
// (the pit ≥ 2 m off the house's walls: its bottom lies 1,85 down, under the slab; the terrace clear of the blind area, the fences, the paths, the trees)
export function poolPlan(app, opt) {
  const H = houseBox(app); if (!H) return null; const [Lm, W] = POOLS[opt] || POOLS.s, cx = (H[0] + H[2]) / 2, paths = pathBoxes(app), plants = app.objects.all('plant'), stock = app.objects.all('stock').filter((q) => q.n > 0); let best = null;
  for (const turn of [false, true]) { const [w, d] = turn ? [W, Lm] : [Lm, W], hw = w / 2000 + 1.8, hd = d / 2000 + 1.8;
    for (let z = H[1] + hd; z <= HZ - 0.6 - hd + 1e-6; z += 0.25) for (let x = -HX + 0.6 + hw; x <= HX - 0.6 - hw + 1e-6; x += 0.25) {
      const deck = [x - hw, z - hd, x + hw, z + hd], pit = [x - w / 2000 - 0.85, z - d / 2000 - 0.85, x + w / 2000 + 0.85, z + d / 2000 + 0.85];
      if (over(deck, H, 1.1) || over(pit, H, 2) || paths.some((q) => over(deck, q, 0.2)) || plants.some((q) => over(deck, [q.x / M, q.z / M, q.x / M, q.z / M], PLANTS[q.kind]?.grp === 'tree' ? 1.8 : 0.5))) continue;
      const back = z > H[3] ? 0 : 6, score = (stock.some((q) => over(deck, [q.x / M, q.z / M, q.x / M, q.z / M], 0.8)) ? 4 : 0) + back + Math.abs(x - cx) * 0.35 + Math.max(0, z - H[3]) * 0.3 + (turn ? 0.5 : 0); if (!best || score < best.score) best = { score, x, z, turn };
    } }
  if (!best) return null; const at = new V(best.x * M, 0, best.z * M), rec = { ...newPool(app, at, best.turn).rec, L: Lm, W }; const u = rec.u;
  rec.o = [at.x - (u[0] * Lm / 2 - u[1] * W / 2) * MM, at.z - (u[1] * Lm / 2 + u[0] * W / 2) * MM].map((v) => +v.toFixed(6)); return poolFits(app, rec) ? null : rec;
}

// the walk to a door that opens onto the terrace's side, 20 mm under its sill; a step down on the side away from the house (the terrace's frame, mm)
function deckExt(app, r, w) {
  const R = deckRing(r, w), D = [R[0][0], R[0][1], R[1][2], R[1][3]], H = houseBox(app), out = []; if (!H) return out;
  const c = PF(r, (H[0] + H[2]) / 2 * M, (H[1] + H[3]) / 2 * M), along = c[1] < D[1] ? 1 : c[1] > D[3] ? 3 : c[0] < D[0] ? 0 : 2;
  for (const q of app.objects.all('window')) { if (!(q.h > 2000)) continue; const [s, t] = PF(r, q.x, q.z), h = (q.w || 1000) / 2 + 300;
    if (along === 1 || along === 3) { const a = Math.max(D[0], s - h), b = Math.min(D[2], s + h), gap = along === 1 ? D[1] - t : t - D[3]; if (b - a < 700 || gap < 250 || gap > 2600) continue; out.push(along === 1 ? [a, t + 170, b, D[1], 230] : [a, D[3], b, t - 170, 230]); }
    else { const a = Math.max(D[1], t - h), b = Math.min(D[3], t + h), gap = along === 0 ? D[0] - s : s - D[2]; if (b - a < 700 || gap < 250 || gap > 2600) continue; out.push(along === 0 ? [s + 170, a, D[0], b, 230] : [D[2], a, s - 170, b, 230]); } }
  const ms = (D[0] + D[2]) / 2, mt = (D[1] + D[3]) / 2; out.push(along === 1 ? [ms - 750, D[3], ms + 750, D[3] + 300, 150] : along === 3 ? [ms - 750, D[1] - 300, ms + 750, D[1], 150] : along === 0 ? [D[2], mt - 750, D[2] + 300, mt + 750, 150] : [D[0] - 300, mt - 750, D[0], mt + 750, 150]);
  return out.map((q) => q.map(Math.round));
}

// ---- the garden: the paths, the turf, the plants, the lamps ----
export function gardenPlan(app, opt) {
  const H = houseBox(app), D = doorOf(app); if (!H || !D) return null; const O = app.objects, W = ways(app), z0 = FZ + 0.15, zf = H[1] - 0.25, wx = (W.wicket[0] + W.wicket[1]) / 2, off = D[0] - wx, out = { paths: [], lawns: [], plants: [], lamps: [] };
  // (the path to the door: straight, or with a turn 1,4 m short of the wall; the car's stand ends clear of it)
  const straight = Math.abs(off) <= 0.4, zt = zf - 1.4, line = straight ? [[wx + off / 2, z0], [wx + off / 2, zf]] : [[wx, z0], [wx, zt], [D[0], zt], [D[0], zf]], fits = (ln, w) => !lineWhy(ln.map(([x, z]) => [x * M, z * M]), w);
  const walk = { line, W: 1200, round: 0 }; if (!fits(line, 1200)) walk.line = [[wx, z0], [wx, zt], [D[0], zt]]; out.paths.push(walk);
  // (the car's stand, 3,4 m wide: beside the walk — one paving with it, no kerb between them; as long as the walk's turn lets it: a car of 4,6 m clear of the leaves)
  if (W.gate && W.gate !== W.wicket) { const gx = (W.gate[0] + W.gate[1]) / 2, by = Math.abs(gx - wx) < 2.6, x = by ? wx + Math.sign(gx - wx) * 2.3 : gx, z1 = straight ? Math.min(z0 + 7, zf - 1.2) : zt + (Math.sign(D[0] - wx) === Math.sign(gx - wx) ? -0.6 : 0.6); if (z1 - z0 > 3) { const st = { line: [[x, z0], [x, z1]], W: 3400, round: 0 }; if (by) { const box = (q) => q.line.slice(1).map(([a, b], i) => { const [c, d] = q.line[i], h = q.W / 2000, e = i > 0 ? h : 0, f = i < q.line.length - 2 ? h : 0, X = c === a ? h : 0, Z = d === b ? h : 0, sx = Math.sign(a - c), sz = Math.sign(b - d); return [Math.min(c - sx * e, a + sx * f) - X, Math.min(d - sz * e, b + sz * f) - Z, Math.max(c - sx * e, a + sx * f) + X, Math.max(d - sz * e, b + sz * f) + Z]; }); st.seam = box(walk).map(([a, b, c, d]) => [a - 0.08, b - 0.08, c + 0.08, d + 0.08]); walk.seam = box(st); } out.paths.push(st); } }
  const s = HX - 0.35, rect = (x0, za, x1, zb) => [[x0, za], [x1, za], [x1, zb], [x0, zb]];
  const xm = (out.paths[0].line[0][0]); out.lawns.push(rect(-s, FZ + 0.35, xm, H[1] - 2.05), rect(xm, FZ + 0.35, s, H[1] - 2.05));   // (short of the bed along the front of the house)
  if (opt === 'all') { out.lawns.push(rect(-s, H[1] - 2.05, H[0] - 1.45, HZ - 0.35), rect(H[2] + 1.45, H[1] - 2.05, s, HZ - 0.35), rect(H[0] - 1.45, H[3] + 1.15, H[2] + 1.45, HZ - 0.35)); }
  // (a tree ≥ 3 m off the walls, 1,8 off the fences; the shrubs along the front; nothing on a path, in a pool)
  const boxes = [...pathBoxes(app), ...(O.all('path').length ? [] : out.paths.flatMap((q) => q.line.slice(1).map(([x, z], i) => { const [a, b] = q.line[i], h = q.W / 2000 + 0.1; return [Math.min(a, x) - h, Math.min(b, z) - h, Math.max(a, x) + h, Math.max(b, z) + h]; }))), ...O.all('pool').flatMap((r) => (r.eq ? [deckBox(r), toM(eqBox(r))] : [deckBox(r)]))];
  const free = (x, z, r) => Math.abs(x) < HX - 0.4 && Math.abs(z) < HZ - 0.4 && !boxes.some((b) => over([x, z, x, z], b, r)), put = (kind, x, z, r) => { if (free(x, z, r)) out.plants.push({ kind, x, z }); };
  const mid = (FZ + H[1]) / 2; put('tree', -13, mid, 1.2); put('wide', 13, mid - 0.4, 1.2); put('tree', -7.6, FZ + 2.6, 1.2); if (opt === 'all') { put('wide', -14, HZ - 2.4, 1.2); put('tree', 14.2, HZ - 2.4, 1.2); }
  for (const x of [H[0] + 0.5, H[0] + 1.6, H[2] - 1.6, H[2] - 0.5]) if (Math.abs(x - D[0]) > 1.1) put('ball', x, H[1] - 1.6, 0.45);
  for (const x of [H[0] - 0.9, H[2] + 0.9]) put('thuja', x, H[1] - 1.6, 0.5);
  // (the lamps: along the side of the path away from the car's stand, every 2,6 m, the last one by the door; where that side is taken — the other)
  const P = O.all('path').filter((r) => r.v === 2).sort((a, b) => a.W - b.W)[0], ln = P ? P.pts.map(([x, z]) => [x / M, z / M]) : walk.line, side = (P ? P.W : walk.W) / 2000 + 0.36, st = out.paths[1], q = st && st.line[0][0] < ln[0][0] ? -1 : 1, legs = ln.slice(1).map(([x, z], i) => { const [a, b] = ln[i], l = Math.hypot(x - a, z - b); return { a, b, l, ux: (x - a) / l, uz: (z - b) / l }; }), total = legs.reduce((v, g) => v + g.l, 0), n = Math.max(1, Math.ceil((total - 1.5) / 2.6));
  for (let k = 0; k <= n; k++) { let run = 0.8 + (total - 1.5) * k / n, i = 0; while (i < legs.length - 1 && run > legs[i].l) run -= legs[i++].l; const g = legs[i];
    for (const [d, sd] of [[0, q], [0.4, q], [-0.4, q], [0.8, q], [-0.8, q], [0, -q], [0.4, -q], [-0.4, -q]]) { const x = g.a + g.ux * (run + d) - g.uz * side * sd, z = g.b + g.uz * (run + d) + g.ux * side * sd; if (boxes.some((bx) => over([x, z, x, z], bx, 0.05)) || over([x, z, x, z], H, 0.15) || out.plants.some((e) => Math.hypot(e.x - x, e.z - z) < 0.5) || out.lamps.some((e) => Math.hypot(e.x - x, e.z - z) < 1.2)) continue; out.lamps.push({ kind: 'bollard', x, z }); break; } }
  return out;
}
const near = (app, q, r) => app.objects.all('plant').some((p) => Math.hypot(p.x / M - q.x, p.z / M - q.z) < r);
// (planted by the player already — as many as they would — is enough)
function lacking(app, P) {
  const all = app.objects.all('plant'), lamp = (p) => !!PLANTS[p.kind]?.glow, own = all.filter((p) => !lamp(p) && !P.plants.some((q) => Math.hypot(p.x / M - q.x, p.z / M - q.z) < 0.3)).length, ownL = all.filter((p) => lamp(p) && !P.lamps.some((q) => Math.hypot(p.x / M - q.x, p.z / M - q.z) < 0.3)).length;
  return { plants: own >= 5 ? [] : P.plants.filter((q) => !near(app, q, 0.3)), lamps: ownL >= 3 ? [] : P.lamps.filter((q) => !near(app, q, 0.3)) };
}
const lawnUp = (d) => !!(d?.soil && d?.grass && d?.water);

// ---- how much there is to do: { left, size, unit, wage (a good crew's, for all of it), why } ----
export function yardWork(app, kind, opt) {
  const st = app.levels.st, d = app.levels.def, O = app.objects; if (!st || !d || d.job) return null; opt = optOf(kind, opt);
  if (kind === 'fence') {
    const unit = ['м', 'm']; if (!st.poured || !houseBox(app)) return { left: 1, size: 35, unit, wage: 0, why: 'slab' };
    const f = ways(app).fence || O.all('fence')[0], len = f ? f.pegs[f.pegs.length - 1].s / 1000 : 2 * SIDE; if (!f) return { left: 1, size: len, unit, wage: WORK.fence * len };
    const P = f.pegs, B = bays2(f), n = P.length, done = 0.35 * P.filter((q) => q.post || q.pillar).length / n + 0.15 * P.filter((q) => q.fill >= 1 || q.pillar || q.hole === 'anchor').length / n + 0.5 * B.filter((b) => b.filled || b.gate >= 0).length / Math.max(1, B.length);
    return { left: Math.max(0, 1 - done), size: len, unit, wage: WORK.fence * len };
  }
  if (kind === 'pool') {
    const r = O.all('pool').at(-1), unit = ['м²', 'm²']; if (!st.poured || !houseBox(app)) return { left: 1, size: 18, unit, wage: 0, why: 'slab' };
    if (!r && !poolPlan(app, opt)) return { left: 1, size: 18, unit, wage: 0, why: 'space' };
    const [l, w] = r ? [r.L, r.W] : POOLS[opt], A = l * w / 1e6, deck = ((l + 3600) * (w + 3600) - (l + 600) * (w + 600)) / 1e6, wage = WORK.pool * A + WORK.deck * deck, S = ['dig', 'bed', 'form1', 'cage1', 'floor', 'cage2', 'form2', 'walls', 'strip', 'proof', 'tile', 'cope', 'ladder', 'eq', 'water', 'fill', 'base', 'deck', 'light'], at = r ? S.indexOf(poolNext(app, r)) : 0;
    return { left: at < 0 ? 0 : 1 - at / S.length, size: A, unit, wage };
  }
  if (kind === 'garden') {
    const unit = ['м²', 'm²']; if (!st.open?.ok) return { left: 1, size: 100, unit, wage: 0, why: 'open' }; const P = gardenPlan(app, opt); if (!P) return { left: 1, size: 100, unit, wage: 0, why: 'open' };
    const have = O.all('path').filter((r) => r.v === 2), lw = O.all('lawn'), aP = have.length ? have.map((r) => [lengthOf(r) / M * r.W / 1000, r.done?.pave ? 0 : 1]) : P.paths.map((q) => [q.line.slice(1).reduce((s, [x, z], i) => s + Math.hypot(x - q.line[i][0], z - q.line[i][1]), 0) * q.W / 1000, 1]);
    const need = lawnsLeft(app, P), area = (p) => { let s = 0; p.forEach(([x, z], i) => { const [a, b] = p[(i + 1) % p.length]; s += x * b - a * z; }); return Math.abs(s) / 2; }, paved = aP.reduce((s, q) => s + q[0], 0), aL = [...lw.map((r) => [areaOf(r.poly) / M / M, lawnUp(r.done) ? 0 : 1]), ...need.map((p) => [Math.max(0, area(p) - (P.lawns.indexOf(p) < 2 ? paved / 2 : 0)), 1])], K = lacking(app, P);
    const cost = (p) => (PLANTS[p.kind].glow ? WORK.lamp : PLANTS[p.kind].grp === 'tree' ? WORK.tree : WORK.bush), sum = (l, k) => l.reduce((s, q) => s + q[0] * (k ? q[1] : 1), 0), all = WORK.path * sum(aP) + WORK.turf * sum(aL) + [...P.plants, ...P.lamps].reduce((s, p) => s + cost(p), 0), todo = WORK.path * sum(aP, 1) + WORK.turf * sum(aL, 1) + [...K.plants, ...K.lamps].reduce((s, p) => s + cost(p), 0);
    return { left: all > 0 ? todo / all : 0, size: sum(aP) + sum(aL), unit, wage: all, paved: sum(aP) };
  }
  return null;
}
// the lawns of the plan not laid yet (one of the player's anywhere in its place — his will do)
function lawnsLeft(app, P) { const have = app.objects.all('lawn'); return P.lawns.filter((p) => { const x0 = p[0][0], z0 = p[0][1], x1 = p[2][0], z1 = p[2][1]; return x1 - x0 > 1 && z1 - z0 > 1 && !have.some((r) => { const xs = r.poly.map((q) => q[0] / M), zs = r.poly.map((q) => q[1] / M); return over([x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3], [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]); }); }); }

// ---- the site cleared where they work: the cabin, the skip, the pallets, the boards piled up — taken away on the truck ----
// (full: a pallet with its units still on it — back to the supplier for its money)
function clear(app, boxes, m = 0.4, full = false) {
  const O = app.objects, hit = (x, z, r) => boxes.some((b) => over([x - r, z - r, x + r, z + r], b, m)), out = [];
  for (const r of O.all('siteprop')) if (hit(r.x / M, r.z / M, Math.hypot(...(PROPS[r.kind]?.foot || [1000, 1000])) / 2000)) out.push(r);
  for (const r of O.all('stock')) if (hit(r.x / M, r.z / M, 0.8) && (full || !(r.n > 0))) out.push(r);
  for (const r of O.all('formpile')) if (hit(r.x / M, r.z / M, 1.8)) out.push(r);
  if (!out.length) return null;
  return [L('Освобождают место', 'Clearing the ground'), () => { const gone = new Set(); app.journal.begin('yard-clear', {}, app.clock); new FitJob(app, { steps: [[Math.min(3, 0.5 * out.length), (u) => { out.forEach((r, i) => { if (u >= (i + 1) / out.length && !gone.has(r.id)) { gone.add(r.id); if (!(r.type === 'stock' && r.n > 0)) O.remove(r.id); app.sfx?.play?.('plank', { gap: 0.2 }); } }); }]], onAbort: () => app.journal.cancel(), commit: () => { app.journal.commit(app.clock); for (const r of out) if (O.get(r.id)) app.budget.remove(r.id); } }); }];
}

// ---- the pool, stage by stage, by its tool ----
function poolNext(app, r) {
  const F = app.wallTool.pool, O = app.objects, bad = app.crews?.rec?.kind === 'pool' ? app.crews.rec.bad : [], all = (arr, n, ok) => { const s = (arr || []).join(''); return s.length >= n && [...s].every(ok); };
  let [k] = F.next(r); if (k === 'concrete') k = r.wall != null && O.get(r.wall) ? 'walls' : 'floor';
  // (one coat only: a careless crew calls it done; under a mosaic already laid it is too late)
  if (k === 'proof' && all(r.proof, faces(r).reduce((s, f) => { const [a, b] = coatCells(f); return s + a * b; }, 0), (c) => c >= (bad.includes('coat') || (r.tile || []).join('').replace(/0/g, '') ? '1' : '2'))) { const n = (L2) => { const m = F._progress(r, L2); return !!m && !/\d+ %|из \d/.test(m); }; k = !n('tile') ? 'tile' : !n('cope') ? 'cope' : !r.ladder ? 'ladder' : !r.eq && !r.noEq ? 'eq' : (r.water || 0) < waterMax(r) - 1 ? 'water' : !r.filled ? 'fill' : !r.base ? 'base' : !r.deck ? 'deck' : !r.light ? 'light' : null; }
  return k;
}
const eqPad = (r, e) => toM(eqBox({ ...r, eq: e }));
// (the ladder: at the short side nearer the house, by the corner; where that one cannot take it — the other)
function crewLadder(app, r) { const H = houseBox(app), c = H ? PF(r, (H[0] + H[2]) / 2 * M, (H[1] + H[3]) / 2 * M) : [0, 0], side = c[0] > r.L / 2 ? 1 : 3; return fitLadder(r, side, (c[1] < r.W / 2) === (side === 1) ? 750 : r.W - 750) || fitLadder(r, 4 - side, r.W / 2); }
function poolStep(app, C, rec) {
  const O = app.objects, F = app.wallTool.pool, s = app.settings; let r = O.all('pool').at(-1);
  if (!r) {
    const p = poolPlan(app, rec.opt); if (!p) return null; const c = clear(app, [deckBox(p)], 0.4, true); if (c) return c;
    return [L('Размечают бассейн', 'Setting the pool out'), () => new FitJob(app, { steps: [[1.4, (u) => { app.poolView.setLive({ ...p }); if (u < 1) app.sfx?.play?.('stake', { gap: 0.3, vol: 0.5 }); }]], cleanup: () => app.poolView.setLive(null), commit: () => app.journal.act('pool-set-out', {}, app.clock, () => { const o = O.add(pitOutline(p)), q = O.add({ ...p, pit: o.id }); F.sel = q.id; O.update(o.id, { poolId: q.id }); }) })];
  }
  F.sel = r.id; const k = poolNext(app, r), fb = r.floor != null ? O.get(r.floor) : null, wb = r.wall != null ? O.get(r.wall) : null, strong = (b, v) => uStrength(b, app.clock) >= v;
  if (k === 'dig') { const m = machinesHere(app); if (m === false) return [L('Едет экскаватор', 'The excavator is on its way'), () => {}]; const P = digPlace(app, r) || digPlace(app, r, false), c = clear(app, [deckBox(r), ...(P?.boxes || [])], 0.4, true); return c || [L('Копают котлован 1,85 м', 'Digging the pit, 1.85 m'), () => F._dig(r, fb)]; }
  if (k === 'bed') return app.crews.rain('pour') || [L('Щебень и подбетонка', 'Crushed stone and lean concrete'), () => F._bed(r, fb)];
  if (k === 'form1') return [L('Опалубка днища', 'Edge boards of the bottom slab'), () => F._form1(r, fb)];
  if (k === 'cage1') return [L('Вяжут арматуру днища', 'Tying the bars of the bottom'), () => F._cage1(r, fb)];
  if (k === 'floor') return app.crews.rain('pour') || [L('Льют днище', 'Pouring the bottom'), () => C.beltPour(fb)];
  if (k === 'cage2') return [L('Вяжут арматуру стен', 'Tying the bars of the walls'), () => { if (!strong(fb, 0.5)) C.wait(2, L('Прошло два дня: по днищу можно ходить', 'Two days later: the bottom can be walked on')); F._cage2(r, fb); }];
  if (k === 'form2') return [L('Щиты стен и закладные', 'The walls\' boards and the embedded parts'), () => { if (!strong(fb, 0.5)) C.days(); F._form2(r, fb, wb); }];
  if (k === 'walls') return app.crews.rain('pour') || [L('Льют стены чаши', 'Pouring the walls of the bowl'), () => C.beltPour(wb)];
  if (k === 'strip') return [L('Снимают опалубку', 'Taking the boards off'), () => { for (let i = 0; i < 4 && ![fb, wb].every((b) => b.stripped || strong(b, 1)); i++) C.days(); F._strip(O.get(r.id), O.get(fb.id), O.get(wb.id)); }];
  if (k === 'proof') return coat(app, r);
  if (k === 'tile') return app.crews.rain('glue') || [L('Клеят мозаику', 'Laying the mosaic'), () => { if (!(r.tile || []).join('').replace(/0/g, '')) C.wait(3, L('Прошло три дня: гидроизоляция набрала прочность', 'Three days later: the waterproofing has cured')); const ch = MOSAICS[F.mos][3], q = { ...r, tile: faces(r).map((f) => { const [a, b] = sheetsOf(f), old = r.tile?.[f.k] || ''; return Array.from({ length: a * b }, (_, i) => (old[i] && old[i] !== '0' ? old[i] : ch)).join(''); }) }; F._fitSheets(q, r, () => F._save('pool-tile', () => O.update(r.id, { tile: q.tile }))); }, 0.5];
  if (k === 'cope') return app.crews.rain('glue') || [L('Кладут бортовой камень', 'Setting the coping'), () => { const q = { ...r, copeCol: r.copeCol || F.copeCol, cope: [] }; for (const sd of copeLayout(r)) q.cope[sd.side] = '1'.repeat(sd.n); F._fitStones(q, r, () => F._save('pool-cope', () => O.update(r.id, { cope: q.cope, copeCol: q.copeCol }))); }, 0.6];
  if (k === 'ladder') return [L('Ставят лесенку', 'Setting the ladder'), () => F._ladder(r, crewLadder(app, r))];
  if (k === 'eq') { const e = eqPlace(app, r, 1500, null, deckExt(app, r, 1500)); if (!e) { F._save('pool-eq', () => O.update(r.id, { noEq: true })); return poolStep(app, C, rec); } const b = eqPad(r, e), c = clear(app, [b], 0.1, true); return c || [L('Трубы, насос и фильтр', 'The pipes, the pump, the filter'), () => F._eq(r, e)]; }
  if (k === 'water') return [L('Наполняют водой', 'Filling it with water'), () => { if (!(r.water > 0)) C.wait(7, L('Прошла неделя: клей и затирка окрепли', 'A week later: the glue and the grout are hard')); const w0 = r.water || 0, w1 = waterMax(r), end = () => { app.poolView.fillAt = null; app.poolView.setLive(null); }; app.poolView.fillAt = { id: r.id, on: true, show: true }; new FitJob(app, { steps: [[7, (u) => { app.poolView.setLive({ ...r, water: w0 + (w1 - w0) * u }); app.sfx?.loop?.('pool-water', 'water', u < 1 ? 0.6 : 0, 1, null, true); }]], cleanup: end, commit: () => F._save('pool-water', () => O.update(r.id, { water: Math.round(w1) })) }); }];
  if (k === 'fill') return [L('Засыпают пазухи песком', 'Filling the gap back with sand'), () => F._fill(r, fb, wb), 1.4];
  if (k === 'base') return [L('Лаги под террасу', 'The joists of the terrace'), () => { const w = [s.poolDeckW, s.poolDeck]; s.poolDeckW = 1500; if (!String(F.deckKey).match(/^(wpc|thermo)/)) s.poolDeck = 'wpc:teak'; F._base(r); [s.poolDeckW, s.poolDeck] = w; }];
  if (k === 'deck') return [L('Настилают террасу', 'Laying the terrace'), () => { if (!r.base.ext && String(r.base.key).match(/^(wpc|thermo)/)) F._save('pool-ext', () => O.update(r.id, { base: { ...r.base, ext: deckExt(app, r, r.base.w || 1500) } })); F._deck(O.get(r.id)); }];
  if (k === 'light') return [L('Включают подсветку', 'Switching the lights on'), () => new FitJob(app, { steps: [[0.4, () => {}]], commit: () => F._save('pool-light', () => O.update(r.id, { light: true })) })];
  return null;
}
// the coating: a coat at a time, the walls from the top down behind the brush, then the floor
function coat(app, r) {
  const F = app.wallTool.pool, list = [], C = POOL.cell; for (const f of faces(r)) { const [ni, nj] = coatCells(f), old = r.proof?.[f.k] || ''; for (let i = 0; i < ni * nj; i++) list.push({ f, i, ni, n: ni * nj, was: +(old[i] || 0), s: f.k + (((i % ni) + 0.5) / ni) }); }
  const c1 = list.every((q) => q.was >= 1), to = c1 ? 2 : 1; list.sort((a, b) => a.s - b.s); const strs = (m) => { const out = faces(r).map((f) => { const [a, b] = coatCells(f); return new Array(a * b); }); list.forEach((q, j) => { out[q.f.k][q.i] = Math.max(q.was, j < m ? to : 0); }); return out.map((a) => a.join('')); };
  const t0 = () => { if (c1) app.crews.wait(0.25, L('Прошло шесть часов: первый слой высох', 'Six hours later: the first coat is dry')); };
  return app.crews.rain('coat') || [c1 ? L('Гидроизоляция, второй слой', 'Waterproofing, the second coat') : L('Гидроизоляция, первый слой', 'Waterproofing, the first coat'), () => {
    t0(); const up = new V(0, 1, 0); let k = -1; new FitJob(app, { steps: [[5, (u) => { const m = Math.floor(u * 40); if (m !== k) { k = m; app.poolView.setLive({ ...r, proof: strs(Math.ceil(list.length * u)) }); app.sfx?.play?.('fabric', { gap: 0.4, vol: 0.4 }); } const q = list[Math.min(list.length - 1, Math.floor(list.length * u))], j = Math.floor(q.n / q.ni), sw = (0.5 + 0.45 * Math.sin(u * 160)) * j, p = q.f.P(((q.i % q.ni) + 0.5) * C, sw * C), [x, z] = PW(r, p[0], p[1]), nn = F._n(r, q.f.N); app.handTools.set('notch', new V(x, floorTopY(r) + p[2] * MM, z).addScaledVector(nn, 5 * MM), nn, Math.abs(nn.y) > 0.9 ? new V(r.u[0], 0, r.u[1]) : up, 0); }]], cleanup: () => { app.poolView.setLive(null); app.handTools.hide(); }, commit: () => F._save('pool-proof', () => app.objects.update(r.id, { proof: strs(list.length) })) });
  }];
}

// ---- the garden: the paths first (their troughs, their concrete), the trees and the lamps, the turf last ----
function gardenStep(app, C, rec) {
  const O = app.objects, A = app.wallTool.land, pw = A.pw, lw = A.lw, s = app.settings, P = gardenPlan(app, rec.opt); if (!P) return null;
  const paths = O.all('path').filter((r) => r.v === 2);
  if (!paths.length) {
    const c = clear(app, [...P.lawns.map((p) => [p[0][0], p[0][1], p[2][0], p[2][1]]), ...P.plants.map((q) => [q.x, q.z, q.x, q.z])], 0.2); if (c) return c;
    const recs = P.paths.map((q) => { const base = q.line.map(([x, z]) => [+(x * M).toFixed(5), +(z * M).toFixed(5)]), pts = filletLine(base, q.round); return { type: 'path', v: 2, base, pts, round: q.round, W: q.W, ...(q.seam ? { seam: q.seam.map((b) => b.map((v) => +(v * M).toFixed(5))) } : {}), g: +A._groundOf(P.paths[0].line.map(([x, z]) => [x * M, z * M])).toFixed(6), done: {}, kerbs: [], geo: [], laid: [], paver: pw.paver, col: pw.col }; });
    return [L('Размечают дорожки', 'Setting the paths out'), () => new FitJob(app, { steps: [[1.2, (u) => { if (u < 1) app.sfx?.play?.('stake', { gap: 0.3, vol: 0.5 }); }]], commit: () => app.journal.act('path-set-out', {}, app.clock, () => { for (const r of recs) A.sel = O.add(r).id; }) })];
  }
  // (stage by stage over all of it: every trough, every kerb, then the layers — nothing dug beside what is laid)
  const left = paths.filter((r) => !r.done?.pave && !pw.stageDone(r, 'pave')), kerbLeft = (r) => { const laid = new Set(r.kerbs || []); return kerbsOf(r).map((_, i) => i).filter((i) => !laid.has(i)); };
  for (const r of [left.find((q) => !pw.troughOK(q)) || left.find((q) => kerbLeft(q).length) || left.find((q) => !pw.stageDone(q, 'geo') && !rec.bad.includes('geo')) || left.find((q) => !pw.stageDone(q, 'grav')) || left.find((q) => !pw.stageDone(q, 'sand')) || left[0]].filter(Boolean)) {
    A.sel = r.id; const wide = r.W > 2000, n = wide ? L('стоянки', 'the car\'s stand') : L('дорожки', 'the path'), first = !left.some((q) => q.done?.geo || q.done?.grav), set = () => { if (first) C.wait(2, L('Прошло два дня: бетон под бордюром схватился', 'Two days later: the concrete under the kerbs has set')); };
    if (!pw.troughOK(r)) return [L(`Копают корыто ${n}`, `Digging the trough of ${n}`), () => A._dig(r)];
    const list = kerbLeft(r); if (list.length) return app.crews.rain('pour') || [L('Ставят бордюр на бетон', 'Setting the kerbs on concrete'), () => pw._kerbLay({ id: r.id, P: { list: list.slice(0, 12) } }), 2];
    const len = lengthOf(r) / MM; if (!pw.stageDone(r, 'geo') && !rec.bad.includes('geo')) return [L('Раскатывают геотекстиль', 'Rolling out the geotextile'), () => { set(); new FitJob(app, { steps: [[Math.max(1.5, len / 3000), (u) => { pw.view.setAnim(r.id, { geo: [0, len * u], roll: len * u, rolled: len * u }); app.sfx?.loop?.('geo-roll', 'fabric', u < 1 ? 0.6 : 0, 1, null, true); }]], cleanup: () => pw.view.setAnim(r.id, null), commit: () => pw._save('path-geo', () => O.update(r.id, { geo: [[0, len]], done: { ...(O.get(r.id).done || {}), geo: 1 } })) }); }];
    if (!pw.stageDone(r, 'grav')) return [L('Щебень 20 см, виброплита', 'Crushed stone, 20 cm, the plate'), () => { set(); A._grav(r); }];
    if (!pw.stageDone(r, 'sand')) return app.crews.rain('mud') || [L('Песок под правило', 'Sand, screeded'), () => A._sand(r)];
    return app.crews.rain('mud') || [L('Кладут плитку', 'Laying the pavers'), () => {
      const all = paversOf(r), had = r.laid || [], h = new Set(had), ord = all.map((q, i) => [q.ord, i]).filter(([, i]) => !h.has(i)).sort((a, b) => a[0] - b[0]).map((q) => q[1]); let k = -1; app.journal.begin('path-pave', {}, app.clock);
      new FitJob(app, { steps: [[Math.max(4, Math.min(12, ord.length / 45)), (u) => { const m = Math.floor(u * 36); if (m === k) return; k = m; const now = ord.slice(0, Math.ceil(ord.length * u)); pw.view.setAnim(r.id, { laid: now, pave: had.length + now.length }); app.sfx?.play?.('tile', { gap: 0.12 }); }]], onAbort: () => { app.journal.cancel(); pw.view.setAnim(r.id, null); }, commit: () => { O.update(r.id, { laid: [...had, ...ord], done: { ...(O.get(r.id).done || {}), pave: 1 } }); app.journal.commit(app.clock); pw.view.setAnim(r.id, null); } });
    }];
  }
  const open = paths.find((r) => !r.back); if (open) return app.crews.rain('mud') || [L('Засыпают пазухи за бордюром', 'Soil put back behind the kerbs'), () => new FitJob(app, { steps: [[1.4, (u) => { if (u < 1 && Math.random() < 0.15) app.sfx?.play?.('shovel_dig'); }]], commit: () => app.journal.act('path-back', {}, app.clock, () => { for (const r of paths) { pw._backfill(r, true); O.update(r.id, { back: 1 }); } }) })];
  const K = lacking(app, P), t = app.terrain, plant = (q) => A._plant({ kind: q.kind, x: +(q.x * M).toFixed(5), z: +(q.z * M).toFixed(5), g: +t.heightAt(q.x * M, q.z * M).toFixed(6), s: 1, rot: +((q.x * 7 + q.z * 3) % 6.28).toFixed(2) });
  const lawns = O.all('lawn').filter((r) => !lawnUp(r.done)), todo = lawnsLeft(app, P), bare = lawns.find((r) => !lw.soilOn(r)), grass = lawns.find((r) => !r.done?.grass), dry = lawns.find((r) => !r.done?.water);
  // (the soil on every lawn before the planting: a hole goes through it; the turf last of all, nothing dug near it any more)
  if (todo.length) { const polys = todo.map((p) => p.map(([x, z]) => [+(x * M).toFixed(5), +(z * M).toFixed(5)])); return [L('Размечают газон', 'Setting the lawn out'), () => new FitJob(app, { steps: [[0.8, (u) => { if (u < 1) app.sfx?.play?.('stake', { gap: 0.3, vol: 0.5 }); }]], commit: () => app.journal.act('lawn-area', {}, app.clock, () => { for (const poly of polys) A.lsel = O.add({ type: 'lawn', v: 2, poly, g: +A._groundIn(poly).toFixed(6), u: mainDir(poly), how: 'turf', strip: 80, done: {} }).id; }) })]; }
  // (the ground nothing is on: gravel along the fence out to the street, a bed of black soil under the shrubs by the house)
  const H = houseBox(app), strips = [[-HX + 0.05, -HZ + 0.03, HX - 0.05, FZ + 0.35, M_G5, L('Щебень вдоль забора', 'Gravel along the fence')], [H[0] - 1.45, H[1] - 2.05, H[2] + 1.45, H[1] - 1.15, M_BLACK, L('Клумба вдоль дома', 'The bed along the house')]];
  for (const [x0, z0, x1, z1, mat, say] of strips) {
    const qs = paths.flatMap((p) => kerbOuter(p)), at = (x, z) => t.inside(x, z) && !(t.conc[t.index(x, z)] > 1e-6) && !inQuads(qs, x, z); let n = 0, ok = 0; for (let i = 0; i < 60; i++) { const x = (x0 + (x1 - x0) * (i + 0.5) / 60) * M, z = (z0 + (z1 - z0) * (0.3 + 0.4 * (i % 2))) * M; if (at(x, z)) { n++; if (t.topMat(t.index(x, z)) === mat) ok++; } } if (!n || ok > n * 0.6) continue;
    return (mat === M_BLACK && app.crews.rain('mud')) || [say, () => { const ix0 = Math.max(0, Math.ceil(t.toCellX(x0 * M))), ix1 = Math.min(t.rx, Math.floor(t.toCellX(x1 * M))), iz0 = Math.max(0, Math.ceil(t.toCellZ(z0 * M))), iz1 = Math.min(t.rz, Math.floor(t.toCellZ(z1 * M))); let k = ix0; app.journal.begin('yard-strip', {}, app.clock);
      new FitJob(app, { steps: [[Math.max(2, (x1 - x0) / 7), (u) => { const to = Math.floor(ix0 + (ix1 + 1 - ix0) * u), from = k; for (; k < to; k++) for (let iz = iz0; iz <= iz1; iz++) if (at(t.toWorldX(k), t.toWorldZ(iz))) t._push(iz * t.nx + k, 50 * MM, mat); if (to > from) t._touch(from, iz0, Math.min(t.rx, to), iz1); if (u < 1 && Math.random() < 0.2) app.sfx?.pour?.(0.35, mat === M_G5 ? 'gravel_pour' : 'soil_pour'); }]], onAbort: () => app.journal.cancel(), commit: () => app.journal.commit(app.clock) }); }];
  }
  if (bare) return app.crews.rain('mud') || [L('Чернозём 10 см, грабли', 'Topsoil, 10 cm, raked'), () => { A.lsel = bare.id; lw._soil(bare); }];
  if (K.plants.length) { const q = K.plants[0]; return app.crews.rain('mud') || [PLANTS[q.kind].grp === 'tree' ? L('Сажают дерево', 'Planting a tree') : L('Сажают кусты', 'Planting shrubs'), () => plant(q)]; }
  if (K.lamps.length) return [L('Ставят светильники', 'Setting the lamps'), () => plant(K.lamps[0])];
  if (grass) return app.crews.rain('mud') || [L('Раскатывают газон', 'Rolling out the turf'), () => { A.lsel = grass.id; const h = s.lawnHow; s.lawnHow = grass.how || 'turf'; const lay = () => { s.lawnHow = O.get(grass.id).how || 'turf'; A._lGrass(O.get(grass.id)); s.lawnHow = h; }; lw.levelFirst(grass, lay); s.lawnHow = h; }];
  if (dry && WATER.rain > 0.3) return [L('Полил дождь: поливать не нужно', 'The rain has watered it'), () => new FitJob(app, { steps: [[1, () => {}]], commit: () => app.journal.act('lawn-water', {}, app.clock, () => O.update(dry.id, { done: { ...(O.get(dry.id).done || {}), water: 1 } })) })];
  if (dry) return [L('Поливают', 'Watering'), () => { A.lsel = dry.id; lw._water(dry); }];
  return null;
}
export const YARD_STEPS = { pool: poolStep, garden: gardenStep };
export const clearFence = (app) => clear(app, [[-HX, FZ - 0.3, HX, FZ + 0.3]], 0.2);
// where the camera looks while they work: [x, z, how far] in metres
export function yardLook(app, kind, opt) {
  if (kind === 'fence') return [0, FZ + 2, 30]; if (kind === 'garden') { const H = houseBox(app); return [0, (FZ + (H?.[1] ?? -3)) / 2, 26]; }
  const r = app.objects.all('pool').at(-1) || poolPlan(app, opt); if (!r) return [0, 0, 24]; const b = toM(pitBox(r)); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 17];
}
// the materials (USD, for all of it — as the till takes them, ± 10 %: test 2yc)
export function yardMat(app, kind, opt) {
  const w = yardWork(app, kind, opt), o = optOf(kind, opt), P = PRICE; if (!w || w.why) return 0;
  if (kind === 'fence') { const n = Math.ceil(w.size / 2.4) + 1; return n * (24.3 + 5.2) + (w.size - 4.5) * (9 + 1.8 * P.fence.fill[o]) + P.fence.gate[gateOf(app)] + P.fence.gate.wicket + 40; }
  if (kind === 'pool') { const r = app.objects.all('pool').at(-1), [l, b] = (r ? [r.L, r.W] : POOLS[o]).map((v) => v / 1000), pit = (l + 1.7) * (b + 1.7), per = 2 * (l + b) + 1, wall = per * 1.55; return pit * (1.85 * P.haul + 0.2 * P.gravel + 0.1 * P.concrete) + ((l + 0.7) * (b + 0.7) + wall) * 0.25 * P.concrete + POOL_BARS * ((l + 0.7) * (b + 0.7) + wall) + wall * 2 * P.board + (l * b + per * 1.55) * (2 * P.pool.coat + P.pool.mosaic) + per * 2 * P.pool.stone + P.pool.embeds + P.pool.ladder + P.pool.eq + l * b * 1.45 * P.pool.water + ((l + 3.6) * (b + 3.6) - (l + 0.6) * (b + 0.6)) * (18 + P.pool.joists) + per * 0.6 * 1.7 * P.sand; }
  const G = gardenPlan(app, o); return w.paved * 66 + (w.size - w.paved) * 9.5 + [...G.plants, ...G.lamps].reduce((v, q) => v + PLANTS[q.kind].usd + 6, 0);
}
const POOL_BARS = 22;   // (USD of bars in a m² of the bowl: two mats Ø12 every 200)
