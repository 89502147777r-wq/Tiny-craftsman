import * as THREE from 'three';
import { MODEL_SCALE as S, TRAY } from '../config.js';
import { PLANTS, spotsOf } from './plants.js';
import { legsOf, legW } from './garden.js';
import { MeshoptSimplifier } from '../../vendor/meshopt/meshopt_simplifier.js';
import { kitsPending } from './openingKits.js';
import { PW, outer, deckRing } from './pool.js';
import { homePlace, HX, HZ } from './street.js';
import { wallUnits } from './timberWalls.js';

// A sold house made light, to stand on the street among the neighbours (the owner, 2026-12-23: «делай чтобы проданные дома оставались на
// улице»): the house as it was built is some 400 000 triangles; what is seen of it from outside is kept, its corners drawn together, and its look
// is taken once, straight on from six sides, onto one picture. Local metres: the middle of the house at 0, the ground at 0, its street front to +z.
export const ATLAS = 1024, MAXTRI = 18000;
const M = 1 / S, V = THREE.Vector3, breath = () => new Promise((r) => setTimeout(r, 0));
// the six sides: where it is looked from, what is right and what is up in its picture
const SIDES = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]].map((q) => q.map((v) => new V(...v)));

// the walls' boxes: the middle of the house, its size, its floor (world units)
export function placeOf(app) {
  const us = wallUnits(app.objects).filter((u) => u.p && u.s && u.q && u.kind !== 'prop'); if (us.length < 30) return slabOf(app);
  const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (const u of us) { const X = Math.abs(u.q[1]) < 0.38 || Math.abs(u.q[1]) > 0.92, hx = (X ? u.s[0] : u.s[2]) / 2, hz = (X ? u.s[2] : u.s[0]) / 2; b[0] = Math.min(b[0], u.p[0] - hx); b[1] = Math.max(b[1], u.p[0] + hx); b[2] = Math.min(b[2], u.p[2] - hz); b[3] = Math.max(b[3], u.p[2] + hz); b[4] = Math.min(b[4], u.p[1] - u.s[1] / 2); b[5] = Math.max(b[5], u.p[1] + u.s[1] / 2); }
  return { x: (b[0] + b[1]) / 2, z: (b[2] + b[3]) / 2, w: (b[1] - b[0]) * S, d: (b[3] - b[2]) * S, base: b[4], top: b[5], low: us.filter((u) => u.p[1] - u.s[1] / 2 < b[4] + 0.06 * M) };
}

// (sold with no walls yet: the slab in the ground, by its outline)
function slabOf(app) {
  const t = app.terrain; for (const o of app.objects.all('outline')) { const X = o.kind === 'rect' ? [o.x0, o.x1] : (o.pts || []).map((p) => p[0]), Z = o.kind === 'rect' ? [o.z0, o.z1] : (o.pts || []).map((p) => p[1]); if (X.length < 2) continue; const x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), x = (x0 + x1) / 2, z = (z0 + z1) / 2; if (!t.inside(x, z) || t.conc[t.index(x, z)] < 0.05 * M) continue; const y = t.heightAt(x, z), w = x1 - x0, d = z1 - z0; return { x, z, w: w * S, d: d * S, base: y, top: y, slab: true, low: [{ p: [x, y, z], s: [w, 0, d], q: [0, 0, 0, 1] }] }; } return null;
}

// what is seen of it: the meshes of the masonry's view, without its marks and what is being laid
function meshesOf(app) {
  const W = app.wallView, off = new Set([W.hlMesh, W.hlMore, W.cord, W.stream, W.spreadG, W.squeeze, W.studs, W.wood, W.frames, W.beltBoards, app.gardenView.group, app.poolView.group]), out = [];
  const go = (o) => { if (!o.visible || off.has(o)) return; if (o.isMesh && (!o.isInstancedMesh || o.count)) out.push(o); o.children.forEach(go); }; go(W.group);
  for (const e of app.gardenView.parts.values()) if (e.porch || e.canopy || e.number || e.flight) shown(e.g, out);   // (the porch, the canopy, the lights on the walls go with the house)
  return out;
}
// (the soft discs of light on the ground are for the night: left out)
// (userData.glow, .ball, .lens: the part itself, or a mark on the part)
function shown(o, out, skip = new Set()) { const u = o.userData; for (const q of [u.glow, u.ball]) if (q?.isObject3D) skip.add(q); if (u.lens?.isObject3D) u.lens.userData.lit = true; if (!o.visible || skip.has(o) || u.glow === true || u.noPick) return out; if (o.isMesh && !(o.material?.transparent && o.material.opacity < 0.2 && !o.material.userData.pane) && (!o.isInstancedMesh || o.count)) out.push(o); o.children.forEach((c) => shown(c, out, skip)); return out; }
// (the blocks on their pallets are drawn with the walls' own: left out)
function loose(app) { const W = app.wallView, out = new Map(); for (const k of ['blocks', 'bricks', 'cinders', 'ublocks']) { const own = W.owner[k]; for (let i = 0; i < W[k].count; i++) if (app.objects.get(own[i])?.type !== 'unit') (out.get(W[k]) || out.set(W[k], new Set()).get(W[k])).add(i); } return out; }
const glassy = (m) => m.transparent && (m.opacity < 0.75 || m.userData.pane);

export async function bakeHome(app, n = 1, lot) {
  const P = placeOf(app); if (!P) return null; const W = app.wallView, t0 = performance.now();
  await kitsPending().catch(() => {}); await breath();   // (the models of its windows and door)
  for (let i = 0; i < 60 && (W.dirty || W._late || W.facadeDirty || W.roofDirty || W.fillDirty); i++) { W.update(); await new Promise((r2) => setTimeout(r2, 50)); }   // (the facade and the roof are put off till the hand rests: all of it is to be there)
  app.scene.updateMatrixWorld(true);
  const ground = TRAY.soil, k = new THREE.Matrix4().makeScale(-S, S, -S).multiply(new THREE.Matrix4().makeTranslation(-P.x, -ground, -P.z)), X1 = P.w / 2 + 1.4, Z1 = P.d / 2 + 1.4;
  // the plinth: the slab under the walls, down into the ground (the slab itself is the plot's ground)
  const base = (P.base - ground) * S, plinth = []; for (const u of P.low) { const g = new THREE.BoxGeometry(u.s[0] + 0.1 * M, (base + 0.5) * M, u.s[2] + 0.1 * M); g.applyMatrix4(new THREE.Matrix4().compose(new V(u.p[0], P.base - (base + 0.5) / 2 * M, u.p[2]), new THREE.Quaternion(...u.q), new V(1, 1, 1))); plinth.push(g); }
  // (under the doors too; and its floor: the slab, if it has one — seen through an opening, from above while there is no roof)
  { const t = app.terrain, conc = (x, z) => (t?.inside(x, z) ? t.conc[t.index(x, z)] : 0), H0 = (base + 0.5) * M, box = (x, z, w, d, dy = 0) => plinth.push(new THREE.BoxGeometry(w, H0, d).translate(x, P.base - H0 / 2 - dy * M, z)), wall = P.low[0]?.p || [P.x, 0, P.z];
    const corner = (i, j) => P.low.some((u) => Math.hypot(u.p[0] - P.x - i * P.w / 2 * M, u.p[2] - P.z - j * P.d / 2 * M) < 0.75 * M), rect = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => corner(i, j)), slab = P.slab || !(conc(wall[0], wall[2]) > 0.05 * M && conc(P.x, P.z) < 0.05 * M);
    if (slab && rect) box(P.x, P.z, (P.w + 0.1) * M, (P.d + 0.1) * M, 0.004); else { for (const w of app.objects.all('window').concat(app.objects.all('door'))) if (w.w && Math.abs(w.y - P.base) < 0.2 * M) { const c = Math.abs(Math.cos(w.yaw || 0)) > 0.7; box(w.x, w.z, c ? w.w / 1000 * M : 0.4 * M, c ? 0.4 * M : w.w / 1000 * M, 0.004); }
      if (slab) { const n = Math.round(P.d / 0.5); for (let j = 0; j < n; j++) { const z = P.z + ((j + 0.5) / n - 0.5) * P.d * M; let a = null, e = null; for (let x = -P.w / 2 + 0.1; x < P.w / 2; x += 0.2) if (conc(P.x + x * M, z) > 0.05 * M) { a ??= x; e = x; } if (a != null) box(P.x + (a + e) / 2 * M, z, (e - a) * M, P.d / n * M, 0.004); } } } }
  const pm = new THREE.MeshStandardMaterial({ color: 0xa8a49a, roughness: 0.95 }), extra = new THREE.Group(); for (const g of plinth) extra.add(new THREE.Mesh(g, pm)); extra.updateMatrixWorld(true);
  const list = [...meshesOf(app), ...extra.children], under = (o, ...a) => { let q = o; while (q && !a.includes(q)) q = q.parent; return !!q; };
  const H = await shoot(app, k, list, { stock: loose(app), extra, max: MAXTRI, roofy: list.map((o) => under(o, W.proofs, W.roofs)), cover: list.map((o) => !!o.userData.sheet), cls: list.map((o) => ([].concat(o.material).some(glassy) ? 1 : lit(o) ? 2 : 0)), inside: (q, x, z, y) => under(list[q], app.gardenView.group) || (Math.abs(x) < X1 && Math.abs(z) < Z1 && y > -0.3) });
  for (const g of plinth) g.dispose(); pm.dispose(); if (!H) return null;

  // ---- what the years need to know: where the windows are, how high the walls ----
  const v = new V(), wins = app.objects.all('window').concat(app.objects.all('door')).filter((w) => w.w && w.h).map((w) => { v.set(w.x, w.y, w.z).applyMatrix4(k); const yaw = (w.yaw || 0) + Math.PI, nx = Math.sin(yaw), nz = Math.cos(yaw), d = [[P.d / 2 - v.z, 0], [P.d / 2 + v.z, 1], [P.w / 2 - v.x, 2], [P.w / 2 + v.x, 3]].filter(([, i]) => (i < 2) === (Math.abs(nz) > Math.abs(nx))).sort((a, b) => a[0] - b[0])[0]; return { s: d[1], x: +(d[1] < 2 ? v.x : v.z).toFixed(2), y: +v.y.toFixed(2), w: w.w / 1000, h: w.h / 1000, door: String(w.key || '').startsWith('door') ? 1 : 0 }; }).filter((w) => Math.abs(w.x) < 12);
  const door = wins.find((w) => w.door && w.s === 0), out = { v: 1, ...H, wins, base, top: (P.top - ground) * S, w: P.w, d: P.d, h: H.hi[1], out: [H.hi[0] - H.lo[0], H.hi[2] - H.lo[2]], door: door ? door.x : null, fac: app.objects.all('facade').length > 0, ...wallsOf(app, P, k) };
  out.yard = await bakeYard(app, n, P, k, out, lot); out.info.ms = Math.round(performance.now() - t0); return out;
}
// (each wall's own top — under the eaves, by its corners; how its blocks are laid; whether it has a blind area)
function wallsOf(app, P, k) {
  const us = wallUnits(app.objects).filter((u) => u.p && u.s && u.q && u.kind !== 'prop'), v = new V(), tops = [0, 0, 0, 0], kinds = new Map(), t = app.terrain; for (const u of us) { kinds.set(u.kind, (kinds.get(u.kind) || 0) + 1); v.set(...u.p).applyMatrix4(k); const top = v.y + u.s[1] * S / 2; [[P.d / 2 - v.z, P.w / 2 - Math.abs(v.x)], [P.d / 2 + v.z, P.w / 2 - Math.abs(v.x)], [P.w / 2 - v.x, P.d / 2 - Math.abs(v.z)], [P.w / 2 + v.x, P.d / 2 - Math.abs(v.z)]].forEach(([a, b], s) => { if (a < 0.45 && b < 0.7) tops[s] = Math.max(tops[s], top); }); }
  const kind = [...kinds].sort((a, b) => b[1] - a[1])[0]?.[0] || 'block', one = us.find((u) => u.kind === kind), top = (P.top - TRAY.soil) * S; let hard = 0; for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x = P.x + i * (P.w / 2 + 0.5) * M, z = P.z + j * (P.d / 2 + 0.5) * M; if (t?.inside(x, z) && t.conc[t.index(x, z)] > 0.03 * M) hard++; }
  return { tops: tops.map((q) => +(q || top).toFixed(2)), mortar: kind === 'brick' || kind === 'cinder', course: one ? +(one.s[1] * S + 0.003).toFixed(3) : 0.25, blind: hard >= 3 };
}
const lit = (o) => !!o.userData.lit || o.userData.lens === true;

// ---- the plot round it: the fence and the lamps as things, the paths and the pool as the picture of them from above; of the plants — what grows
// where (the street has trees of its own). A lot on the street is narrower than the player's plot (18–30 m for 36): all is drawn in to it round the
// house — a fence and a path with the ground, a pool, a lamp, a tree whole, only moved. (The lawn is there already: all the street's lots are green.)
const WATER = { t: 0x35a3a8, b: 0x2673ad };   // (by its mosaic; else as a clean pool looks)
// one axis: the plot from -a0 to a1 round a house h from its middle → the lot from -b0 to b1
const squeeze = (h, a0, a1, b0, b1) => (v) => (v > h ? h + (v - h) * Math.max(0.05, (b1 - h) / (a1 - h)) : v < -h ? -h + (v + h) * Math.max(0.05, (b0 - h) / (a0 - h)) : v);
// a thing from p to q along it, kept whole where there is room: the free ground on both sides of it drawn in alike
function whole(h, a0, a1, b0, b1) {
  const f = squeeze(h, a0, a1, b0, b1), side = (p, q, a, b) => { const w = q - p, L = a - h, N = b - h, room = N - w; if (p < h - 0.01 || room < 0.6) return null; const g = Math.max(0.01, L - w); return h + room * (p - h) / g; };
  return (p, q) => { if (p > -h && q < h) return { k: 1, o: 0 }; let at = null; if (p >= h - 0.01) at = side(p, q, a1, b1); else if (q <= -h + 0.01) { const t = side(-q, -p, a0, b0); at = t == null ? null : -t - (q - p); } if (at != null) return { k: 1, o: at - p }; const A = f(p), B = f(q), kk = (B - A) / Math.max(0.01, q - p); return { k: kk, o: A - p * kk }; };
}
async function bakeYard(app, n, P, k, home, lot) {
  const O = app.objects, G = app.gardenView, done = (r) => (r.v === 2 ? (r.laid || []).length > 0 : !!r.done?.pave), fences = O.all('fence').filter((r) => (r.pegs || []).some((q) => q.post)), paths = O.all('path').filter(done), pools = O.all('pool').filter((r) => r.wall != null), plants = O.all('plant');
  if (!fences.length && !paths.length && !pools.length && !plants.length) return null;
  const v = new V(), loc = (x, z) => { v.set(x, TRAY.soil, z).applyMatrix4(k); return [v.x, v.z]; }, px = P.x * S, pz = P.z * S, L = homePlace(n, home.out, true, lot), hx = home.out[0] / 2, hz = home.out[1] / 2;
  const ax = [hx, HX - px, HX + px, L.hw, L.hw], az = [hz, HZ - pz, HZ + pz, L.back, L.front], fx = squeeze(...ax), fz = squeeze(...az), wx = whole(...ax), wz = whole(...az);
  const rigid = (pts) => { const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), a = wx(Math.min(...xs), Math.max(...xs)), b = wz(Math.min(...zs), Math.max(...zs)); return (x, z) => [x * a.k + a.o, z * b.k + b.o]; }, ground = (x, z) => [fx(x), fz(z)];
  const list = [], warp = [], pic = [], cls = [], flats = [], grow = [], add = (g, w, onlyPic) => { for (const o of shown(g, [])) { list.push(o); warp.push(w); pic.push(!!onlyPic); cls.push(lit(o) ? 2 : 0); } };
  for (const e of G.parts.values()) {
    const r = e.rec; if (!r || r.id == null) continue;
    if (e.fence && fences.includes(r)) { for (const n2 of ['posts', 'rails', 'fill', 'gates']) if (e.sub[n2]) add(e.sub[n2], ground); }
    else if (e.plant && /^globe/.test(PLANTS[r.kind]?.light)) { const [x, z] = loc(r.x, r.z), [a, b] = rigid([[x - 0.3, z - 0.3], [x + 0.3, z + 0.3]])(x, z); grow.push(['globe', +a.toFixed(2), +b.toFixed(2), r.kind === 'globe5' ? 0.5 : 0.3, r.kind]); }
    else if (e.plant && PLANTS[r.kind]?.light) { const [x, z] = loc(r.x, r.z); if (e.sub.body) add(e.sub.body, rigid([[x - 0.3, z - 0.3], [x + 0.3, z + 0.3]])); }
    else if (e.plant && PLANTS[r.kind]) { const g = PLANTS[r.kind].grp, R = g === 'tree' ? 1 : 0.4; v.setScalar(0); const box = new THREE.Box3().setFromObject(e.sub.body || e.g), h = box.isEmpty() ? 1 : (box.max.y - box.min.y) * S; for (const [X, Z] of spotsOf(r)) { const [x, z] = loc(X, Z), [a, b] = rigid([[x - R, z - R], [x + R, z + R]])(x, z); if (g !== 'pot') grow.push([r.kind === 'fir' || r.kind === 'pine' || r.kind === 'thuja' ? 'fir' : g, +a.toFixed(2), +b.toFixed(2), +h.toFixed(2), r.kind]); } }
    else if (paths.includes(r)) {
      add(e.g, ground, true); const hw = (r.W / 2 + 80) / 1000 * M;
      for (const g of legsOf(r)) { const n3 = Math.max(1, Math.ceil(g.L / M / 1.0)); for (let i = 0; i < n3; i++) { const a = g.a0 + g.L * i / n3, b = g.a0 + g.L * (i + 1) / n3; flats.push({ pts: [legW(g, a, -hw), legW(g, b, -hw), legW(g, b, hw), legW(g, a, hw)].map((q) => loc(...q)), y: 0.03, warp: ground, cls: 0 }); } }
    }
  }
  for (const e of app.poolView.parts.values()) {
    const r = e.rec; if (!pools.includes(r)) continue; for (const n2 of ['proof', 'tile', 'cope', 'deck']) if (e.sub[n2]) add(e.sub[n2], null, true);
    const R = r.deck && r.base ? deckRing(r, r.base.w || 1500) : null, o = R ? [Math.min(...R.map((q) => q[0])), Math.min(...R.map((q) => q[1])), Math.max(...R.map((q) => q[2])), Math.max(...R.map((q) => q[3]))] : outer(r), rect = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]].map((q) => loc(...PW(r, ...q))), w = rigid(rect(o));
    flats.push({ pts: rect(o), y: 0.05, warp: w, cls: 0 }); if (r.water > 1) flats.push({ pts: rect([0, 0, r.L, r.W]), y: 0.08, warp: w, cls: 3 });
  }
  const Y = list.length || flats.length ? await shoot(app, k, list, { stock: new Map(), max: 12000, roofy: list.map(() => false), cls, pic, warp, flats, inside: (q, x, z, y) => y > 0.03 }) : null;
  // (the way in: the gate the nearest to the road, or the path's end; the drive from the road comes to it)
  let gate = null; const ways = []; for (const r of fences) for (const q of r.gates || []) { const e = [...G.parts.values()].find((x) => x.rec === r), g = e?.gl?.[(r.gates || []).indexOf(q)]?.group; if (!g) continue; g.getWorldPosition(v).applyMatrix4(k); const [x, z] = ground(v.x, v.z); if (z > L.front - 2) ways.push([+x.toFixed(2), +z.toFixed(2), Math.max(1.2, Math.min(5, q.w / 1000))]); if (!gate || z > gate.z + 1 || (z > gate.z - 1 && q.w / 1000 > gate.w)) gate = { x, z, w: q.w / 1000 }; }
  if (!gate) for (const r of paths) { const l = legsOf(r); for (const g of [l[0], l.at(-1)]) for (const a of [g.a0, g.a0 + g.L]) { const [x, z] = ground(...loc(...legW(g, a, 0))); if (z > hz + 1 && (!gate || z > gate.z)) gate = { x, z, w: r.W / 1000 }; } }
  if (gate && !ways.length) ways.push([+gate.x.toFixed(2), +gate.z.toFixed(2), Math.max(1.2, Math.min(5, gate.w))]);
  // (two ways in side by side are paved as one)
  ways.sort((a, b) => a[0] - b[0]); for (let i = 0; i + 1 < ways.length;) { const [a, b] = [ways[i], ways[i + 1]], x0 = a[0] - a[2] / 2, x1 = b[0] + b[2] / 2; if (b[0] - b[2] / 2 - a[0] - a[2] / 2 < 0.8) ways.splice(i, 2, [+((x0 + x1) / 2).toFixed(2), Math.min(a[1], b[1]), +(x1 - x0).toFixed(2)]); else i++; }
  return { ...(Y || {}), grow, meta: { fence: fences.length > 0, ways, pool: pools.length, water: WATER[/[a-z]/.exec((pools[0]?.tile || []).join(''))?.[0]] || 0x3f9fae, plants: grow.length } };
}

// the things of the list as one light model with its picture. o: { stock, extra, max, roofy, cls (0 a wall, 1 glass, 2 a lamp, 3 water), pic (only its
// picture), flats: [{ pts, y, warp, cls }] (what lies on the ground), warp: how each is moved, inside: what of it is taken }
async function shoot(app, k, list, o0) {
  const W = app.wallView, r = app.renderer, back = k.clone().invert(), { stock, extra, roofy, cover } = o0, MAX = o0.max;
  // ---- every triangle, in local metres ----
  let n = 0; for (const o of list) { const g = o.geometry, c = g.index ? g.index.count : g.attributes.position.count, dr = Math.min(c, g.drawRange.count === Infinity ? c : g.drawRange.count); n += Math.floor(dr / 3) * (o.isInstancedMesh ? o.count : 1); }
  let pos = new Float32Array(n * 9), src = new Uint16Array(n), T = 0, slopeAt; const mat = new THREE.Matrix4(), im = new THREE.Matrix4(), v = new V();
  for (let q = 0; q < list.length; q++) {
    const o = list[q], g = o.geometry, A = g.attributes.position, I = g.index, c = I ? I.count : A.count, end = Math.min(c, g.drawRange.start + (g.drawRange.count === Infinity ? c : g.drawRange.count)); if (o0.pic?.[q]) continue;
    for (let i = 0, m = o.isInstancedMesh ? o.count : 1; i < m; i++) {
      if (stock.get(o)?.has(i)) continue;
      mat.multiplyMatrices(k, o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(i, im); mat.multiply(im); } if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius * mat.getMaxScaleOnAxis() < 0.02) continue;   // (a screw's head: nothing from the street)
      for (let t = g.drawRange.start; t + 2 < end; t += 3) {
        const at = T * 9; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(A, I ? I.getX(t + j) : t + j).applyMatrix4(mat); pos[at + j * 3] = v.x; pos[at + j * 3 + 1] = v.y; pos[at + j * 3 + 2] = v.z; }
        const mx = (pos[at] + pos[at + 3] + pos[at + 6]) / 3, mz = (pos[at + 2] + pos[at + 5] + pos[at + 8]) / 3, my = Math.max(pos[at + 1], pos[at + 4], pos[at + 7]);
        if (Number.isFinite(mx + mz + my) && o0.inside(q, mx, mz, my)) src[T++] = q;
      }
    }
    if (q % 40 === 39) await breath();
  }
  pos = pos.subarray(0, T * 9); if (T < 12 && !o0.flats?.length) return null;
  const lo = new V(1e9, 1e9, 1e9), hi = new V(-1e9, -1e9, -1e9); for (let i = 0; i < T * 3; i++) { v.fromArray(pos, i * 3); lo.min(v); hi.max(v); } for (const f of o0.flats || []) for (const [x, z] of f.pts) { v.set(x, f.y, z); lo.min(v); hi.max(v); } lo.y = Math.max(lo.y, -0.45); const mid = lo.clone().add(hi).multiplyScalar(0.5), half = hi.clone().sub(lo).multiplyScalar(0.5);

  // ---- which of them are seen from outside: each its own colour, looked at from 14 sides ----
  const keepRT = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping, ac = r.autoClear, sh = r.shadowMap.autoUpdate;
  const hold = (f) => { r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.shadowMap.autoUpdate = false; try { return f(); } finally { r.setRenderTarget(keepRT); r.setClearColor(cc, ca); r.toneMapping = tm; r.autoClear = ac; r.shadowMap.autoUpdate = sh; } };
  const ids = new Uint8Array(T * 12); for (let i = 0; i < T; i++) for (let j = 0; j < 3; j++) { const a = (i * 3 + j) * 4, id = i + 1; ids[a] = id & 255; ids[a + 1] = id >> 8 & 255; ids[a + 2] = id >> 16 & 255; ids[a + 3] = 255; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('aId', new THREE.BufferAttribute(ids, 4, true));
  const idM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'attribute vec4 aId; varying vec4 vI; void main() { vI = aId; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec4 vI; void main() { gl_FragColor = vec4(floor(vI.rgb * 255.0 + 0.5) / 255.0, 1.0); }' });
  const depM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vZ; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vZ = -p.z; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float vZ; void main() { float d = clamp(vZ / 80.0, 0.0, 0.9999) * 255.0; gl_FragColor = vec4(floor(d) / 255.0, fract(d), 0.0, 1.0); }' });
  const scn = new THREE.Scene(), solid = new THREE.Mesh(G, idM); solid.frustumCulled = false; scn.add(solid);
  const camera = (dir, right, up, a, b, world = false) => { const c = new THREE.OrthographicCamera(-a, a, b, -b, 0.1, 80), e = new THREE.Matrix4().makeBasis(right, up, dir).setPosition(mid.clone().addScaledVector(dir, 40)); if (world) { c.left *= M; c.right *= M; c.top *= M; c.bottom *= M; c.near *= M; c.far *= M; c.updateProjectionMatrix(); const o = new V().setFromMatrixPosition(e).applyMatrix4(back), t = (q) => q.clone().transformDirection(back); e.makeBasis(t(right), t(up), t(dir)).setPosition(o); } c.matrixAutoUpdate = false; c.matrix.copy(e); c.matrixWorldNeedsUpdate = true; return c; };
  const R0 = 1024, rt = new THREE.WebGLRenderTarget(R0, R0, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), px = new Uint8Array(R0 * R0 * 4), seen = new Uint8Array(T), rad = half.length();
  const looks = SIDES.map(([d, x, y]) => [d, x, y]); for (const p of [0.12, 0.65]) for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, d = new V(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)), x = new V(0, 1, 0).cross(d).normalize(); looks.push([d, x, d.clone().cross(x)]); }
  for (const [d, x, y] of looks) { hold(() => { r.setRenderTarget(rt); r.setClearColor(0, 0); r.render(scn, camera(d, x, y, rad, rad)); r.readRenderTargetPixels(rt, 0, 0, R0, R0, px); }); for (let i = 0; i < px.length; i += 4) { const id = px[i] | px[i + 1] << 8 | px[i + 2] << 16; if (id && id <= T) seen[id - 1] = 1; } await breath(); }
  rt.dispose();

  // ---- a roof's sheets laid flat on their slopes: the picture has their waves, and a wave with a corner in ten kept is a heap of folds ----
  // (a sheet is one plane's: its mean lie is the slope; those in one plane put together; the plane at the waves' crests, or what lies in their troughs shows)
  const slopes = []; slopeAt = new Uint8Array(T); if (cover) {
    const a = new V(), b = new V(), c = new V(), n = new V(), mids = new Map(), tri = (i) => { a.fromArray(pos, i * 9); b.fromArray(pos, i * 9 + 3); c.fromArray(pos, i * 9 + 6); n.crossVectors(b.sub(a), v.copy(c).sub(a)); b.add(a); const l = n.length(); if (l > 1e-12) n.multiplyScalar((n.y < 0 ? -1 : 1) / l); c.add(a).add(b).multiplyScalar(1 / 3); return l; };
    for (let i = 0; i < T; i++) { if (!cover[src[i]]) continue; const l = tri(i); let m = mids.get(src[i]); if (!m) mids.set(src[i], (m = { n: new V(), c: new V(), l: 0, of: [src[i]] })); m.n.addScaledVector(n, l); m.c.addScaledVector(c, l); m.l += l; }
    const at = new Map(); for (const m of [...mids.values()].sort((p, q) => q.l - p.l)) { m.n.normalize(); m.c.multiplyScalar(1 / m.l); const p = slopes.find((q) => q.n.dot(m.n) > 0.995 && Math.abs(q.n.dot(v.copy(m.c).sub(q.c))) < 0.06); if (p) { p.n.multiplyScalar(p.l).addScaledVector(m.n, m.l).normalize(); p.c.multiplyScalar(p.l).addScaledVector(m.c, m.l).multiplyScalar(1 / (p.l + m.l)); p.l += m.l; at.set(m.of[0], p); } else if (slopes.length < 200) { m.i = slopes.length; m.top = 0; slopes.push(m); at.set(m.of[0], m); } }
    const lie = (i, j, p) => p.n.dot(v.fromArray(pos, i * 9 + j).sub(p.c)); for (let i = 0; i < T; i++) { const p = at.get(src[i]); if (p) for (let j = 0; j < 9; j += 3) p.top = Math.max(p.top, Math.min(0.05, lie(i, j, p))); } for (const p of slopes) p.c.addScaledVector(p.n, p.top * 0.8);
    for (let i = 0; i < T; i++) { const p = at.get(src[i]); if (!p) continue; slopeAt[i] = p.i + 1; for (let j = 0; j < 9; j += 3) { const h = lie(i, j, p); v.fromArray(pos, i * 9 + j).addScaledVector(p.n, -h).toArray(pos, i * 9 + j); } }
  }
  // ---- the corners drawn together: small things to a finger's breadth, a roof's waves coarser; as fine as the number of triangles lets ----
  const pack = (cell, coarse) => {
    const cells = new Map(), P3 = [], cnt = [], vid = new Int32Array(T * 3).fill(-1), touched = [];
    for (let i = 0; i < T; i++) { if (pos[i * 9 + 1] < -0.45 && pos[i * 9 + 4] < -0.45 && pos[i * 9 + 7] < -0.45) continue; if (whole2[slopeAt[i]]) continue; const c = roofy[src[i]] ? coarse : cell, z = roofy[src[i]] ? 1 : 0; for (let j = 0; j < 3; j++) { const a = i * 9 + j * 3, x = pos[a], y = Math.max(-0.45, pos[a + 1]), w = pos[a + 2], key = ((Math.round(x / c) + 2048) * 4096 + Math.round(y / c) + 1024) * 4096 * 2 + (Math.round(w / c) + 2048) * 2 + z; let id = cells.get(key); if (id === undefined) { id = cnt.length; cells.set(key, id); cnt.push(0); P3.push(0, 0, 0); touched.push(0); } vid[i * 3 + j] = id; P3[id * 3] += x; P3[id * 3 + 1] += y; P3[id * 3 + 2] += w; cnt[id]++; if (seen[i]) touched[id] = 1; } }
    for (let i = 0; i < cnt.length; i++) for (let j = 0; j < 3; j++) P3[i * 3 + j] /= cnt[i];
    const had = new Set(), tri = []; for (let i = 0; i < T; i++) { const a = vid[i * 3], b = vid[i * 3 + 1], c = vid[i * 3 + 2]; if (a < 0 || a === b || b === c || a === c || !(seen[i] || (cover?.[src[i]] && touched[a] && touched[b] && touched[c]))) continue; const s = [a, b, c].sort((x, y) => x - y), key = (s[0] * 1048576 + s[1]) * 4096 + s[2] % 4096 + ':' + s[2]; if (had.has(key)) continue; had.add(key); tri.push(i); }
    return { P3, vid, tri };
  };
  // (a slope with no holes in it is one plane from edge to edge: its outline is enough; else its own triangles, small)
  const gone = new Set(), hulls = [], whole2 = new Uint8Array(201); for (const p of slopes) {
    const u = new V(-p.n.z, 0, p.n.x).normalize(), w = u.clone().cross(p.n).normalize(), pts = [], cells = new Set(), a = [0, 0, 0]; if (u.lengthSq() < 0.5) { u.set(1, 0, 0); w.set(0, 0, 1); }
    for (let i = 0; i < T; i++) { if (slopeAt[i] !== p.i + 1) continue; for (let j = 0; j < 3; j++) { v.fromArray(pos, i * 9 + j * 3).sub(p.c); a[j] = [v.dot(u), v.dot(w)]; pts.push(a[j]); } for (let q = 0; q <= 3; q++) for (let e = 0; e <= 3 - q; e++) { const f = 3 - q - e; cells.add(Math.floor((a[0][0] * q + a[1][0] * e + a[2][0] * f) / 3 / 0.15) * 4096 + Math.floor((a[0][1] * q + a[1][1] * e + a[2][1] * f) / 3 / 0.15)); } }
    pts.sort((x, y) => x[0] - y[0] || x[1] - y[1]); const half2 = (L) => { const o = []; for (const q of L) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (q[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (q[0] - o.at(-2)[0]) <= 1e-4) o.pop(); o.push(q); } o.pop(); return o; }, H = [...half2(pts), ...half2(pts.reverse())]; let A = 0; H.forEach((q, i) => { const z = H[(i + 1) % H.length]; A += q[0] * z[1] - z[0] * q[1]; }); A = Math.abs(A) / 2;
    if (H.length > 2 && cells.size * 0.0225 > A * 0.93) { whole2[p.i + 1] = 1; { const mx = H.reduce((q, z) => q + z[0], 0) / H.length, my = H.reduce((q, z) => q + z[1], 0) / H.length; for (const z of H) { z[0] += Math.sign(z[0] - mx) * 0.035; z[1] += (z[1] - my) * w.y < 0 ? Math.sign(z[1] - my) * 0.08 : Math.sign(z[1] - my) * 0.035; } }   // (a little over its edge)
      hulls.push({ p, pts: H.map(([x, y]) => p.c.clone().addScaledVector(u, x).addScaledVector(w, y)) });
      // (what lies right under the sheets or in their waves — the battens' ends, the plaster's top — is hidden by them)
      const S2 = Math.sign(H.reduce((q, z, i) => { const e = H[(i + 1) % H.length]; return q + z[0] * e[1] - e[0] * z[1]; }, 0)), under = (i) => { for (let j = 0; j < 9; j += 3) { v.fromArray(pos, i * 9 + j).sub(p.c); const h = v.dot(p.n); if (h > 0.03 || h < -0.09) return false; const x = v.dot(u), y = v.dot(w); if (H.some((q, k) => { const e = H[(k + 1) % H.length], l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1; return ((e[0] - q[0]) * (y - q[1]) - (e[1] - q[1]) * (x - q[0])) * S2 / l < -0.05; })) return false; } return true; };
      for (let i = 0; i < T; i++) if (seen[i] && !slopeAt[i] && under(i)) seen[i] = 0;
      // (the wall's own top brought down under the roof where it comes through it)
      const over = (at) => { v.fromArray(pos, at).sub(p.c); const h = v.dot(p.n); if (h < -0.02) return h; const x = v.dot(u), y = v.dot(w); return H.some((q, k) => { const e = H[(k + 1) % H.length], l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1; return ((e[0] - q[0]) * (y - q[1]) - (e[1] - q[1]) * (x - q[0])) * S2 / l < 0.01; }) ? -9 : h; };
      for (let i = 0; i < T; i++) { if (!seen[i] || slopeAt[i] || roofy[src[i]]) continue; const h = [0, 3, 6].map((j) => over(i * 9 + j)), m = Math.max(...h); if (m > 0.3) { seen[i] = 0; gone.add(src[i]); } else if (m > -0.02) h.forEach((q, j) => { if (q > -0.02) pos[i * 9 + j * 3 + 1] -= (q + 0.02) / p.n.y; }); } }
  }
  const cell = 0.02, coarse = 0.07; let K = pack(cell, coarse), off = 0;
  // (still too many: flat faces first, then the least seen — meshoptimizer's; the panes, the lamps and the rest each apart, their borders stay)
  if (K.tri.length > MAX) {
    await MeshoptSimplifier.ready; await breath(); const by = new Map(), P3 = Float32Array.from(K.P3), own = new Int32Array(P3.length / 3).fill(-1), k0 = K.tri.length, vid = [], src2 = [], at2 = []; for (const t of K.tri) { const c = `${o0.cls?.[src[t]] || 0},${slopeAt[t]}`; if (!by.has(c)) by.set(c, []); by.get(c).push(t); }
    for (const [c, L] of by) { const I = new Uint32Array(L.length * 3); L.forEach((t, i) => { for (let j = 0; j < 3; j++) { I[i * 3 + j] = K.vid[t * 3 + j]; own[I[i * 3 + j]] = src[t]; } }); const [R, e] = MeshoptSimplifier.simplify(I, P3, 3, Math.floor(L.length * MAX / k0) * 3, 0.12, ['ErrorAbsolute', 'Prune']); off = Math.max(off, e); const sl = +c.split(',')[1]; for (let i = 0; i < R.length; i += 3) { vid.push(R[i], R[i + 1], R[i + 2]); src2.push(own[R[i]]); at2.push(sl); } await breath(); }
    K = { P3: K.P3, vid, tri: src2.map((_, i) => i) }; src = src2; slopeAt = at2;
  }

  // ---- the six pictures on one sheet, as big as they go ----
  const size = SIDES.map(([d, x, y], i) => { const a = Math.abs(x.dot(half)) * 2 + 0.06, b = Math.abs(y.dot(half)) * 2 + 0.06; return { a, b, k: i === 5 ? 0.4 : 1 }; });
  const fit = (s) => { const q = size.map((z, i) => ({ i, w: Math.ceil(z.a * z.k * s) + 4, h: Math.ceil(z.b * z.k * s) + 4 })).sort((a, b) => b.h - a.h), at = []; let x = 0, y = 0, row = 0; for (const z of q) { if (z.w > ATLAS) return null; if (x + z.w > ATLAS) { x = 0; y += row; row = 0; } if (y + z.h > ATLAS) return null; at[z.i] = { x: x + 2, y: y + 2, w: z.w - 4, h: z.h - 4 }; x += z.w; row = Math.max(row, z.h); } return at; };
  let s0 = 10, s1 = 200; for (let i = 0; i < 24; i++) { const m = (s0 + s1) / 2; if (fit(m)) s0 = m; else s1 = m; } const rects = fit(s0);
  // the colours: its own materials in an even light, a little stronger from where it is looked at (the waves of a roof, the joints stay read)
  const col = new THREE.WebGLRenderTarget(ATLAS * 2, ATLAS * 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), dep = new THREE.WebGLRenderTarget(ATLAS, ATLAS, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), out = new THREE.WebGLRenderTarget(ATLAS, ATLAS);
  const stage = new THREE.Scene(), amb = new THREE.AmbientLight(0xffffff, Math.PI * 0.72), sun = new THREE.DirectionalLight(0xffffff, Math.PI * 0.28), dark = new THREE.MeshBasicMaterial({ color: 0x20282c, side: THREE.DoubleSide }); stage.add(amb, sun, sun.target); if (extra) stage.add(extra);
  const parent = W.group.parent, place = parent.children.indexOf(W.group), was = new Map(), swap = [], hid = [];
  const depth = new Uint8Array(ATLAS * ATLAS * 4), img = new Uint8Array(ATLAS * ATLAS * 4), listed = new Set(list), cams = SIDES.map(([d, x, y], i) => camera(d, x, y, size[i].a / 2, size[i].b / 2));
  const flat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: col.texture } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { vec4 c = texture2D(t, u); vec3 l = clamp(c.rgb / max(c.a, 0.01), 0.0, 1.0); gl_FragColor = vec4(mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l)), c.a > 0.6 ? 1.0 : 0.0); }' })); flat.frustumCulled = false; const fs = new THREE.Scene(); fs.add(flat);
  const each = (rt2, f, z) => { r.setRenderTarget(rt2); r.setClearColor(0, 0); r.clear(); r.autoClear = false; rects.forEach((q, i) => { rt2.viewport.set(q.x * z, q.y * z, q.w * z, q.h * z); rt2.scissor.set(q.x * z, q.y * z, q.w * z, q.h * z); rt2.scissorTest = true; r.setRenderTarget(rt2); f(i); }); };
  hold(() => {
    solid.material = depM; each(dep, (i) => r.render(scn, cams[i]), 1); r.readRenderTargetPixels(dep, 0, 0, ATLAS, ATLAS, depth);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), kept = [];
    try {
      for (const [o, set] of stock) { kept.push([o, o.instanceMatrix.array.slice()]); for (const i of set) o.setMatrixAt(i, zero); o.instanceMatrix.needsUpdate = true; }
      W.group.traverse((o) => { if (o.isMesh && !listed.has(o)) { if (o.visible) hid.push(o); o.visible = false; } }); for (const o of list) { if ([].concat(o.material).some(glassy)) { swap.push([o, o.material]); o.material = dark; } for (const m of [].concat(o.material)) if (m.metalness > 0 && !was.has(m)) { was.set(m, m.metalness); m.metalness = 0; } }
      for (const q of gone) if (list[q].userData.flash || list[q].isInstancedMesh || list[q].geometry.attributes.position.count < 60) { if (list[q].visible) hid.push(list[q]); list[q].visible = false; }   // (out of the picture from above too)
      stage.add(W.group);
      each(col, (i) => { const [d, x, y] = SIDES[i], c = camera(d, x, y, size[i].a / 2, size[i].b / 2, true); sun.position.copy(d.clone().transformDirection(back)); sun.target.position.set(0, 0, 0); r.render(stage, c); }, 2);
    } finally { parent.add(W.group); parent.children.splice(parent.children.indexOf(W.group), 1); parent.children.splice(place, 0, W.group); for (const o of hid) o.visible = true; for (const [o, a] of kept) { o.instanceMatrix.array.set(a); o.instanceMatrix.needsUpdate = true; } for (const [o, m] of swap) o.material = m; for (const [m, q] of was) m.metalness = q; }
    r.autoClear = true; r.setRenderTarget(out); r.setClearColor(0, 0); r.render(fs, new THREE.Camera()); r.readRenderTargetPixels(out, 0, 0, ATLAS, ATLAS, img);
  });
  await breath();

  // ---- every kept triangle to the picture that sees it; one hidden in all of them — a point of its own thing that is seen ----
  const nor = new V(), e1 = new V(), e2 = new V(), pt = [new V(), new V(), new V()], c0 = new V(), of = K.vid, val = (id, o) => o.fromArray(K.P3, id * 3), spot = new Map(), left = [], face = [];
  const uvAt = (i, p) => { const [, x, y] = SIDES[i], q = rects[i], z = size[i]; v.copy(p).sub(mid); return [q.x + (v.dot(x) / z.a + 0.5) * q.w, q.y + (v.dot(y) / z.b + 0.5) * q.h]; };
  const sees = (i, p, tol = 0.09) => { const [a, b] = uvAt(i, p), at = (Math.min(ATLAS - 1, Math.max(0, Math.floor(b))) * ATLAS + Math.min(ATLAS - 1, Math.max(0, Math.floor(a)))) * 4; if (!img[at + 3]) return false; const d = (depth[at] + depth[at + 1] / 255) / 255 * 80, my = 40 - v.copy(p).sub(mid).dot(SIDES[i][0]); return my < d + tol; };
  const cq = new V(), mostly = (i) => { let k = sees(i, c0) ? 2 : 0; for (const p of pt) if (sees(i, cq.copy(c0).lerp(p, 0.6))) k++; return k > 2; };   // (a big face by more than its middle)
  for (const t of K.tri) {
    for (let j = 0; j < 3; j++) val(of[t * 3 + j], pt[j]); nor.crossVectors(e1.subVectors(pt[1], pt[0]), e2.subVectors(pt[2], pt[0])); if (nor.lengthSq() < 1e-12) continue; nor.normalize(); c0.copy(pt[0]).add(pt[1]).add(pt[2]).multiplyScalar(1 / 3);
    const by = SIDES.map(([d], i) => [Math.abs(nor.dot(d)) * (i > 3 ? 0.92 : 1), i]).sort((a, b) => b[0] - a[0]); let s = -1; for (const [w, i] of by) if (w > 0.3 && mostly(i)) { s = i; break; } if (cover?.[src[t]] && Math.abs(nor.y) < 0.98 && s !== 4 && sees(4, c0, 0.35)) s = 4;   // (the roof's sheets: their steps too as they look from above)
    if (s < 0) for (const [, i] of by) if (sees(i, c0, 0.35)) { s = i; break; }   // (a sliver in a joint, a reveal: the look of what is right beside it)
    const q = { t, s, n: nor.clone(), r: slopeAt[t] ? slopes[slopeAt[t] - 1] : null }; if (s >= 0) { const z = SIDES[s][0]; if (q.n.dot(z) < -0.02) { q.n.negate(); q.flip = true; } if (!spot.has(src[t])) spot.set(src[t], uvAt(s, c0)); } else left.push(q); face.push(q);
  }
  const any = spot.values().next().value || [0, 0]; for (const q of left) q.at = spot.get(src[q.t]) || any;
  // (the shades of a corner together where the faces look nearly one way: a roof's waves — smooth, a wall's corner — sharp)
  const bucket = (n) => `${Math.round(n.x * 1.4)},${Math.round(n.y * 1.4)},${Math.round(n.z * 1.4)}`, sum = new Map(); for (const q of face) { for (let j = 0; j < 3; j++) val(of[q.t * 3 + j], pt[j]); const ar = e1.subVectors(pt[1], pt[0]).cross(e2.subVectors(pt[2], pt[0])).length(); q.b = bucket(q.n); for (let j = 0; j < 3; j++) { const key = of[q.t * 3 + j] + '|' + q.b; let s = sum.get(key); if (!s) sum.set(key, (s = new V())); s.addScaledVector(q.n, ar + 1e-7); } }
  const vs = new Map(), Pq = [], Nq = [], Uq = [], idx = [[], [], [], []]; for (const q of face) { const tri = [], wp = o0.warp?.[src[q.t]]; for (let j = 0; j < 3; j++) { const id = of[q.t * 3 + j], key = id + '|' + (q.r ? 'p' + q.r.i : q.b) + '|' + (q.at ? `x${src[q.t]}` : q.s) + (wp ? '|' + src[q.t] : ''); let w = vs.get(key); if (w === undefined) { w = Pq.length / 3; vs.set(key, w); val(id, pt[0]); const m = (q.r ? q.r.n : sum.get(id + '|' + q.b)).clone().normalize(), a = q.at || uvAt(q.s, pt[0]); const [X, Z] = wp ? wp(pt[0].x, pt[0].z) : [pt[0].x, pt[0].z]; Pq.push(Math.round(X * 1000), Math.round(pt[0].y * 1000), Math.round(Z * 1000)); Nq.push(Math.round(m.x * 127), Math.round(m.y * 127), Math.round(m.z * 127)); Uq.push(Math.round(a[0] / ATLAS * 65535), Math.round(a[1] / ATLAS * 65535)); } tri.push(w); } if (q.r && q.n.dot(q.r.n) < 0) q.flip = !q.flip; if (q.flip) tri.reverse(); idx[o0.cls[src[q.t]]].push(...tri); }
  for (const { p, pts } of hulls) { const n0 = Pq.length / 3; for (const q of pts) { const a = uvAt(4, q); Pq.push(Math.round(q.x * 1000), Math.round(q.y * 1000), Math.round(q.z * 1000)); Nq.push(Math.round(p.n.x * 127), Math.round(p.n.y * 127), Math.round(p.n.z * 127)); Uq.push(Math.round(a[0] / ATLAS * 65535), Math.round(a[1] / ATLAS * 65535)); } const up = e1.subVectors(pts[1], pts[0]).cross(e2.subVectors(pts[2], pts[0])).dot(p.n) > 0; for (let i = 2; i < pts.length; i++) idx[0].push(...(up ? [n0, n0 + i - 1, n0 + i] : [n0, n0 + i, n0 + i - 1])); }
  for (const f of o0.flats || []) { const n0 = Pq.length / 3; for (const [x, z] of f.pts) { const a = uvAt(4, pt[0].set(x, f.y, z)), [X, Z] = f.warp(x, z); Pq.push(Math.round(X * 1000), Math.round(f.y * 1000), Math.round(Z * 1000)); Nq.push(0, 127, 0); Uq.push(Math.round(a[0] / ATLAS * 65535), Math.round(a[1] / ATLAS * 65535)); } const [p, q, w] = [0, 1, 2].map((i) => f.warp(...f.pts[i])), up = (q[1] - p[1]) * (w[0] - p[0]) - (q[0] - p[0]) * (w[1] - p[1]) > 0; idx[f.cls].push(...(up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => i + n0)); }

  // ---- the sheet: the edges of the pictures spread over the empty (no black line at a corner), the right way up for a canvas ----
  { let edge = []; const A = ATLAS, on = (i) => img[i * 4 + 3]; for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) { const i = y * A + x; if (!on(i)) continue; if ((x && !on(i - 1)) || (x < A - 1 && !on(i + 1)) || (y && !on(i - A)) || (y < A - 1 && !on(i + A))) edge.push(i); } for (let p = 0; p < 10 && edge.length; p++) { const nx = []; for (const i of edge) { const x = i % A, y = (i / A) | 0; for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < A - 1], [i - A, y > 0], [i + A, y < A - 1]]) if (ok && !on(j)) { img[j * 4] = img[i * 4]; img[j * 4 + 1] = img[i * 4 + 1]; img[j * 4 + 2] = img[i * 4 + 2]; img[j * 4 + 3] = 254; nx.push(j); } } edge = nx; } }
  const cv = document.createElement('canvas'); cv.width = cv.height = ATLAS; const g2 = cv.getContext('2d'), D = g2.createImageData(ATLAS, ATLAS); for (let y = 0; y < ATLAS; y++) D.data.set(img.subarray(y * ATLAS * 4, (y + 1) * ATLAS * 4), (ATLAS - 1 - y) * ATLAS * 4); for (let i = 3; i < D.data.length; i += 4) { if (!D.data[i]) { D.data[i - 3] = 120; D.data[i - 2] = 116; D.data[i - 1] = 108; } D.data[i] = 255; } g2.putImageData(D, 0, 0);
  const jpg = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.88));
  col.dispose(); dep.dispose(); out.dispose(); G.dispose(); idM.dispose(); depM.dispose(); dark.dispose(); flat.geometry.dispose(); flat.material.dispose();
  const Idx = idx.flat(); return { pos: new Int16Array(Pq), nor: new Int8Array(Nq), uv: new Uint16Array(Uq), idx: Pq.length / 3 > 65535 ? new Uint32Array(Idx) : new Uint16Array(Idx), cuts: idx.map((q) => q.length), img: jpg, sides: rects.map((q, i) => ({ ...q, a: size[i].a, b: size[i].b })), mid: mid.toArray(), lo: lo.toArray(), hi: hi.toArray(),
    info: { from: T, tri: Idx.length / 3, off: +off.toFixed(3), slopes: slopes.length, whole: hulls.length, pxm: +s0.toFixed(0), kb: Math.round(jpg.size / 1024) } };
}
