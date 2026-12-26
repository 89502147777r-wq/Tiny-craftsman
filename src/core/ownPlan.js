import { MODEL_SCALE, TRAY } from '../config.js';
import { wallUnits } from '../world/timberWalls.js';
import { occupied } from '../world/yard.js';
import { courses } from './clientHouse.js';
import { contains } from '../world/outlines.js';
import { squareStrip } from '../world/groundFloor.js';

// A project of the player's own (437, the owner: «Давай делай и бригады» — the crews on a house of one's own): what he wants — a house or a garage, its size,
// its storeys, its roof, its windows — made into the same drawing the ready projects are (projects.js: T), so every crew can build by it. Kept in the
// record itself: { type: 'project', key: 'own', own: { kind, a, b, n, roof, glass }, x, z }; there may be several, one building each.
const HX = TRAY.innerX / 2 * MODEL_SCALE, HZ = TRAY.innerZ / 2 * MODEL_SCALE;   // (half the plot, m)
const M = 1 / MODEL_SCALE, MM = M / 1000, r5 = (v) => +(Math.round(v / 0.05) * 0.05).toFixed(2);
// (a stair and its landing need 7 × 6,5 m inside; the slabs span no more than 6 m)
export function limitsOf(q) {
  if (q.kind === 'garage') return { a: [3.5, 7.5], b: [5.5, 7], n: 1 };
  return q.n > 1 ? { a: [7, 12], b: [6.5, 10], n: 3 } : { a: [4, 12], b: [4, 10], n: 3 };
}
export const DEF = { kind: 'house', a: 9, b: 7, n: 1, roof: 'gable', glass: false };
export function tidy(q) {
  const o = { ...DEF, ...q }; if (o.kind === 'garage') { o.n = 1; o.glass = false; } o.n = Math.max(1, Math.min(3, Math.round(o.n))); const l = limitsOf(o), fit = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.floor(v * 10 + 0.01) / 10));
  return { kind: o.kind, a: fit(o.a, l.a), b: fit(o.b, l.b), n: o.n, roof: o.roof, glass: !!o.glass, ...(o.base === 'strip' ? { base: 'strip' } : {}) };   // (base: what it stands on — a slab unless told, 441)
}
// (where the gates stand: in the middle of their bays, or as little beside it as leaves no sliver of a block at a lintel's end — none under 150 mm)
function gatesAt(a, b) {
  const mid = a >= 7 ? [-a / 4, a / 4] : [0], S = [0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2], fits = (at) => {
    if (at.some((x, i) => x - 1.25 - (i ? at[i - 1] + 1.25 : -a / 2) < 0.45) || a / 2 - at.at(-1) - 1.25 < 0.45) return false;
    return courses({ a, b, k: 1, courses: 10, ops: at.map((x) => ({ side: 'n', at: x, w: 2500, h: 2277, sill: 0, key: 'gar1' })) }).every((q) => q.side !== 'n' || q.b - q.a >= 149); };
  const tries = mid.length === 1 ? S.map((d) => [d]) : S.flatMap((d) => S.map((e) => [d, e])).sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - Math.abs(q[0]) - Math.abs(q[1]) || Math.abs(p[0] + p[1]) - Math.abs(q[0] + q[1]));
  for (const d of tries) { const at = mid.map((x, i) => r5(x + d[i])); if (fits(at)) return at; } return mid.map(r5);
}
const memo = new Map();
export function ownPlan(q0) {
  const q = tidy(q0), key = `own:${JSON.stringify(q)}`; if (memo.has(key)) return memo.get(key); const { a, b, n, roof, kind } = q, A = a / 2, B = b / 2, flat = roof === 'flat';
  const win = (side, at, w) => ({ side, at: r5(at), w, h: 1265, sill: 1012, key: w < 1200 ? 'pvc1' : 'pvc2' }), big = (at, w) => ({ side: 's', at: r5(at), w, h: 2277, sill: 0, key: 'floor' });
  let floors, inner = [], well = null;
  if (kind === 'garage') floors = [{ courses: 10, ops: [...gatesAt(a, b).map((x) => ({ side: 'n', at: r5(x), w: 2500, h: 2277, sill: 0, key: 'gar1' })), win('s', 0, 1200)] }];
  else {
    // the bearing walls inside, across the house: under the slabs
    const X = (n > 1 || flat) && a > 6.5 ? (a > 10 ? [r5(-a / 6), r5(a / 6)] : [r5(a * 0.055)]) : []; inner = X.map((x, i) => ({ id: `i${i + 1}`, x, from: -(B - 0.3), to: B - 0.3 }));
    if (n > 1) { const z1 = r5(B - 1.2); well = [r5(A - 1.4), r5(z1 - 3.85), r5(A - 0.35), z1]; }
    // the rooms along the street and the yard: each its windows, evenly
    const E = [-A + 0.3, ...X.flatMap((x) => [x - 0.15, x + 0.15]), A - 0.3], bays = []; for (let i = 0; i < E.length; i += 2) bays.push([E[i], E[i + 1]]);
    const room = (s, L) => L.find((w) => w <= s * 1000 - 795) || 900, wide = (s) => room(s, s >= 3 ? [1800] : [1500, 1200]), tall = (s) => room(s, [2400, 2000, 1800, 1500, 1200]);   // (≥ 400 to a corner's inner face: the lintel's bearing and a piece of a block)
    const row = (side, glass, door) => bays.flatMap(([x0, x1], i) => { const W = x1 - x0, last = door && i === bays.length - 1, c = last ? (W < 3.8 ? 1 : Math.max(2, Math.floor(W / 2.5))) : Math.max(1, Math.floor(W / (glass ? 3.4 : 3.2))), s = W / c, di = last ? c >> 1 : -1; return Array.from({ length: c }, (_, k) => { const at = x0 + s * (k + 0.5); return k === di ? { side, at: r5(at), w: 1000, h: 2277, sill: 0, key: 'door1' } : glass ? big(at, tall(s)) : win(side, at, wide(s)); }); });
    const ends = (side) => (side === 'e' && n > 1 ? (b >= 7.5 ? [win('e', -B + 1.6, 1200)] : []) : b >= 7 ? [win(side, -b / 4, 1500), win(side, b / 4, 1500)] : [win(side, 0, b >= 5 ? 1500 : 1200)]);
    const pass = inner.map((v) => ({ side: v.id, at: r5(-B + 1.6), w: 900, h: 2277, sill: 0 }));
    floors = Array.from({ length: n }, (_, i) => ({ courses: 11, inner, ops: [...row('n', false, i === 0), ...row('s', q.glass && i === 0, false), ...ends('w'), ...ends('e'), ...pass] }));
  }
  const ops = floors.flatMap((f) => f.ops), many = n > 1 || flat;
  const p = { key, own: q, name: kind === 'garage' ? ['Свой гараж', 'Your own garage'] : ['Свой проект', 'Your own project'], a, b, k: 1, courses: floors[0].courses, ops, ...(many ? { inner, floors: [...floors, ...(flat ? [{ courses: 2, ops: [], inner: [], parapet: true }] : [])] } : {}), ...(well ? { well } : {}), storeys: n, belt: !flat, roof: { style: roof, pitch: roof === 'gable' ? 30 : roof === 'hip' ? 25 : roof === 'mono' ? 12 : undefined }, villa: n === 2 && a * b >= 90, rooms: ['', ''], gate: kind === 'garage', ...(q.base ? { base: q.base } : {}) };
  memo.set(key, p); return p;
}
// the strips it stands on (441): round under the outer walls, 400 mm wide, 50 mm out past them as a slab's edge is; across under each bearing wall inside.
// 700 mm deep: 100 of gravel, 600 of concrete in the ground, 200 over it
export const STRIP = { w: 400, deep: 700 };
export function stripOutline(p, cx, cz) {
  const A = (p.a / 2 + 0.05 - STRIP.w / 2000) * M, B = (p.b / 2 + 0.05 - STRIP.w / 2000) * M, more = (p.inner || []).map((v) => { const end = (e, w, side) => (Math.abs(Math.abs(e) - (side / 2 - 0.3)) < 0.35 ? Math.sign(e) * w : e * M); return v.x != null ? [[cx + v.x * M, cz + end(v.from, B, p.b)], [cx + v.x * M, cz + end(v.to, B, p.b)]] : [[cx + end(v.from, A, p.a), cz + v.z * M], [cx + end(v.to, A, p.a), cz + v.z * M]]; });
  return { type: 'outline', kind: 'trench', pts: [[cx - A, cz - B], [cx + A, cz - B], [cx + A, cz + B], [cx - A, cz + B], [cx - A, cz - B]], width: STRIP.w * MM, depth: +(STRIP.deep / MODEL_SCALE).toFixed(1), ...(more.length ? { more } : {}) };
}
// are its bearing walls inside over strips of this one?
export const bears = (o, p, cx, cz) => stripOutline(p, cx, cz).more?.every((L) => [0.2, 0.5, 0.8].every((u) => contains(o, L[0][0] + (L[1][0] - L[0][0]) * u, L[0][1] + (L[1][1] - L[0][1]) * u))) ?? true;

// the player's own projects on the plot, as projectOf gives a ready one
export const plansOf = (app) => app.objects.all('project').filter((r) => r.key === 'own' && r.own).map((r) => ({ ...ownPlan(r.own), cx: r.x * MODEL_SCALE, cz: r.z * MODEL_SCALE, id: r.id }));

// ---- where it can stand ----
const side = (o) => (o.kind === 'rect' ? [o.x0, o.z0, o.x1, o.z1] : (() => { const w = (o.width || 0) / 2, X = o.pts.map((p) => p[0]), Z = o.pts.map((p) => p[1]); return [Math.min(...X) - w, Math.min(...Z) - w, Math.max(...X) + w, Math.max(...Z) + w]; })()).map((v) => v * MODEL_SCALE);
const work = (app, [x0, z0, x1, z1]) => wallUnits(app.objects).some((u) => u.p && u.p[0] > x0 * M && u.p[0] < x1 * M && u.p[2] > z0 * M && u.p[2] < z1 * M);
// an outline marked and still without walls (the player's: the crew builds on it), its size to 0,3 m
export const bareRects = (app) => { const P = plansOf(app); return app.objects.all('outline').filter((o) => o.kind === 'rect' && !o.pool && !work(app, side(o)) && !P.some((p) => p.cx * M > o.x0 && p.cx * M < o.x1 && p.cz * M > o.z0 && p.cz * M < o.z1)); };
// (and the strips he has marked, closed round — 441)
export const bareStrips = (app) => { const P = plansOf(app); return app.objects.all('outline').filter((o) => o.kind === 'trench' && squareStrip(o) && !work(app, side(o)) && !P.some((p) => { const [x0, z0, x1, z1] = side(o); return p.cx > x0 && p.cx < x1 && p.cz > z0 && p.cz < z1; })); };
export const sizeOut = (o) => { const [x0, z0, x1, z1] = side(o); return { a: x1 - x0, b: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 }; };
// → { x, z (model), outline } or { why: 'space' }. The gaps to what stands there: beside it the truck and the excavator's swing (3,6 m), else 1,5 m
// the way out of a garage: before each gate, 250 mm wider than it each way, to the street — nothing is put there, neither before a garage nor by one after
// ([x0, z0, x1, z1], m: the realist, 437 — on an empty plot the garage stood behind the house, its gate 1.5 m from the house's wall)
const lanesAt = (p, x, z) => p.ops.filter((o) => o.side === 'n' && /^gar/.test(o.key || '')).map((o) => [x + o.at - o.w / 2000 - 0.25, -HZ, x + o.at + o.w / 2000 + 0.25, z - p.b / 2]);
export function gateLanes(app, skip = null) {
  const L = app.objects.all('project').filter((r) => r.key === 'own' && r.id !== skip).flatMap((r) => lanesAt(ownPlan(r.own), r.x / M, r.z / M));
  for (const w of app.objects.all('window')) if (/^gar/.test(w.key || '')) { const x = w.x / M, z = w.z / M, h = w.w / 2000 + 0.25; if (!L.some((l) => x > l[0] && x < l[2] && Math.abs(z - l[3]) < 0.6)) { const dx = Math.sin(w.yaw || 0), dz = Math.cos(w.yaw || 0), n = app.objects.all('unit').length && Math.abs(dz) >= Math.abs(dx); L.push(n ? [x - h, -HZ, x + h, z] : [x - 6, z - h, x + 6, z + h]); } }
  return L;
}
export function siteForOwn(app, p, skip = null) {
  const fit = [...bareRects(app), ...bareStrips(app)].map((o) => [o, sizeOut(o)]).find(([, q]) => Math.abs(q.a - p.a - 0.1) < 0.3 && Math.abs(q.b - p.b - 0.1) < 0.3); if (fit) return { x: fit[1].cx * M, z: fit[1].cz * M, outline: fit[0] };
  const O = app.objects, box = O.all('outline').filter((o) => o.id !== skip && (o.kind === 'rect' || o.pts?.length)).map(side), dots = occupied(app).filter((q) => !q.what.startsWith('machine')).map((q) => [q.x / M, q.z / M, q.r / M]);
  for (const u of wallUnits(O)) if (u.p && u.s && u.kind !== 'prop') { const x = u.p[0] / M, z = u.p[2] / M; if (!box.some((b) => x > b[0] - 0.4 && x < b[2] + 0.4 && z > b[1] - 0.4 && z < b[3] + 0.4)) box.push([x - 0.5, z - 0.5, x + 0.5, z + 0.5]); }
  for (const s of O.all('stock')) if (!s.lift) dots.push([s.x / M, s.z / M, 0.9]); for (const s of O.all('plant')) if (s.x != null) dots.push([s.x / M, s.z / M, 0.8]);
  const A = p.a / 2 + 0.05, B = p.b / 2 + 0.05, old = gateLanes(app), mine = lanesAt(p, 0, 0), over = (a, b, g = 0) => a[0] < b[2] + g && a[2] > b[0] - g && a[1] < b[3] && a[3] > b[1];
  // (the piles in the garage's way out are carted off when the work is done: a place with none first, else past them)
  for (const [gap, piles] of [[3.6, 1], [1.5, 1], [3.6, 0], [1.5, 0]]) { if (!piles && !mine.length) continue; let best = null, bd = Infinity;
    for (let x = Math.ceil((-HX + A + 0.8) * 4) / 4; x <= HX - A - 0.8; x += 0.25) for (let z = Math.ceil(Math.max(-HZ + B + 4.5, -7 + B) * 5) / 5; z <= HZ - B - 1; z += 0.2) {
      const d = Math.abs(x) + Math.abs(z - 0.4) * 1.2; if (d >= bd) continue; const me = [x - A, z - B, x + A, z + B];
      if (box.some((b) => x - A < b[2] + gap && x + A > b[0] - gap && z - B < b[3] + 1.5 && z + B > b[1] - 1.5) || old.some((l) => over(me, l))) continue;
      const way = mine.map((l) => [l[0] + x, l[1], l[2] + x, z - B]); if (way.some((l) => box.some((b) => over(b, l)))) continue;
      if (piles && way.some((l) => dots.some(([u, v, r]) => u > l[0] - r && u < l[2] + r && v < l[3] + r))) continue;
      if (dots.some(([u, v, r]) => Math.hypot(Math.max(0, Math.abs(u - x) - A), Math.max(0, Math.abs(v - z) - B)) < r + 0.4)) continue; bd = d; best = [x, z]; }
    if (best) return { x: best[0] * M, z: best[1] * M, outline: null, tight: gap < 3 }; }
  return { why: 'space' };
}
// (beside the pit: room for the truck and the excavator that backs to the street — else the pit is dug by hand)
export const digRoom = (app, o) => { const [x0, z0, x1, z1] = side(o), R = [x0 - 3.5, z0 - 6, x1 + 3.5, z1]; return !work(app, R) && !app.objects.all('outline').some((q) => q.id !== o.id && (() => { const b = side(q); return b[0] < R[2] && b[2] > R[0] && b[1] < R[3] && b[3] > R[1]; })()); };
