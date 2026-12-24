import * as THREE from 'three';
import { TRAY, MODEL_SCALE, SOIL_TILE } from '../config.js';
import { loadModel } from './machines/models.js';

// The street round the plot (the place «Улица»): the road with its kerbs and pavements, ready-made neighbour houses on their
// lots all round, fences, hedges, trees, cars, lamps — and a wood closing the view on every side, so nothing breaks off: the
// road curves away behind the houses at both ends and goes in among the trees; the photo (mountains) begins behind the crowns.
// Everything is in metres in one group (the plot's middle at 0, the street at −z), a kind of thing one InstancedMesh a material.
// What stands between the camera and what it looks at melts away (a house across the road would hide the plot).
export const RO = 141;                                     // the ground's edge (m)
export const HX = TRAY.innerX / 2 * MODEL_SCALE, HZ = TRAY.innerZ / 2 * MODEL_SCALE;
const ROAD = 3, WALK = 1.8, KERB = 0.12, ROADZ = -20;       // half the carriageway, the pavement with its kerb, the kerb's height, the road's axis
export const ROAD_LANE = ROADZ + 1.5;                       // the lane on the owner's side (z, m)
export const GATE = 1;                                      // the owner's way in (x, m): between the toilet and the skip where they stand at the start
const PI = Math.PI;

let _dr = null, _cars = null;
// ---- the plan ------------------------------------------------------------------------------------------------------------
// houses: [model, x, z, yaw, the side its driveway goes past (local x)] (front +z at yaw 0)
export const HOUSES = [
  // across the road
  ['house10', -36, -37.6, 0, 1], ['house1', -12, -39, 0, 1], ['house8', 13, -36.6, 0, 1], ['house4', 32, -37.6, 0, 1], ['house11', 55, -37.8, 0, 1],
  // to the left and to the right along the owner's side
  ['house11', -32, -2, PI, 1], ['house4', -56, -2.4, PI, -1], ['house8', -82, -5, PI - 0.4, -1], ['house10', 30, -2.4, PI, 1], ['house8', 53, -1.4, PI, 1],
  // behind: their fronts to the back street
  ['house4', -34, 29, 0, 1], ['house1', -6, 30, 0, 1], ['house11', 24, 29, 0, 1], ['house10', 50, 29, 0, 1],
  // the next row, over the roofs across the road, on its lane; beyond the bends
  ['house11', -20, -74, 0, 1], ['house8', 6, -72, 0, 1], ['house10', 30, -75, 0, 1], ['house1', 60, -73, 0, 1], ['house10', 92, 0, -PI / 2, 1], ['house1', 95, 28, -PI / 2, 1], ['house8', -94, -52, PI / 2, -1],
];
export const SIZE = { house1: [19.5, 15.5, 8.6], house4: [9.4, 12.7, 9.4], house8: [10.9, 10.4, 3.8], house10: [7.9, 12.7, 6.8], house11: [17.1, 13.2, 5] };
// (off the models, local: the door's axis; the garage door's axis — or a driveway beside the house —, how far back it goes, its width,
// the garage's sill; how deep the house is set in the ground)
export const LOT = { house1: { door: -4.46, x: 6.1, back: 7.4, w: 5, sill: 0.15, sink: 0.45 }, house4: { door: 0, x: 7, back: 1, w: 3.2 }, house8: { door: 0.55, x: 7.6, back: 1, w: 3.2 }, house10: { door: 0, x: 6.4, back: 1, w: 3 }, house11: { door: 0.57, x: -4.9, back: 2.2, w: 5.4 } };
// The houses the player built and sold (the owner, 2026-12-23): they take the neighbours' places, the nearest first — [which house of the plan, its lot
// between the fences]; after six the oldest goes. homes: [{ i: the house's number, w, d, h, out, door, … }] (homeBake.js, levels.js)
// (445, the owner: «купил соседний участок, где был дом» → «сделай их пустыми»: in the career all these lots are empty, for sale, till a house of the player's
// stands on one — the lot bought is the lot the house stands on when it is sold; two more at the ends, so that there is a choice with some of them built up)
export const HOME_LOTS = [[5, -45, -18.4], [8, 18.4, 41], [1, -27, 3], [2, 3, 23], [0, -46, -27], [3, 23, 41], [6, -68, -45], [4, 41, 67]];
export const homeLot = (n) => (n - 1) % 6;   // (a house from before 445, its lot not written down)
// the houses standing at once: the newest
export const HOMES_MAX = 6;
const PLAN0 = HOUSES.map((h) => [...h]);
// where the n-th sold house stands: its middle, half the lot's width, how far the lot goes in front of it and behind — alone in the middle of the lot if
// its plot came with it (yard: its own way in), else with a driveway beside it; its front where the old one's was
export function homePlace(n, out, yard = true, lot = homeLot(n)) {
  const [i, x0, x1] = HOME_LOTS[lot], old = PLAN0[i], own = Math.cos(old[3]) < 0, w = out[0], W = yard ? w : w + 0.7 + 3, dir = own ? -1 : 1, z = old[2] + dir * (SIZE[old[0]][1] - out[1]) / 2;
  return { i, own, x: (x0 + x1) / 2 - dir * old[4] * (W - w) / 2, z, side: old[4], hw: (x1 - x0) / 2 - 0.3, front: Math.abs(z - ROADZ) - ROAD - WALK - 0.7, back: Math.abs(z - (own ? FB : -55)) - 0.35, x0, x1 };
}
// an empty lot: its middle, which way its front looks (+1: to +z), where its board stands — by the pavement, a little aside
export function lotPlace(lot) {
  const [i, x0, x1] = HOME_LOTS[lot], old = PLAN0[i], own = Math.cos(old[3]) < 0, dir = own ? -1 : 1, x = (x0 + x1) / 2, w = x1 - x0, bx = x - dir * w * 0.12; let z = old[2]; while (offRoad(bx, z) > WALK + 1.6 && Math.abs(z - old[2]) < 40) z += dir * 0.2;
  return { x, z: old[2], dir, w, x0, x1, own, board: [bx, z, own ? PI : 0] };
}
SIZE.none = [0, 0, 0]; LOT.none = { door: 0, x: 0, back: 0, w: 0, nopath: true, nodrive: true, nocar: true };
let EMPTY = [];   // the empty lots' ground: no trees, no hedges of the street's
const inEmpty = (x, z, m = 0) => EMPTY.some(([a, b, c, d]) => x > a - m && x < c + m && z > b - m && z < d + m);
export function setHomes(homes, career = false) {
  HOUSES.forEach((h, i) => h.splice(0, 5, ...PLAN0[i])); _dr = null; _cars = null; YARDS = []; RAWS = []; EMPTY = [];
  if (career) { const on = new Set(homes.map((o) => o.lot ?? homeLot(o.n))); HOME_LOTS.forEach(([i, x0, x1], k) => { if (on.has(k)) return; const p = PLAN0[i], own = Math.cos(p[3]) < 0; HOUSES[i].splice(0, 5, 'none', (x0 + x1) / 2, p[2], p[3], p[4]); EMPTY.push(own ? [x0, -15, x1, FB] : [x0, -55, x1, -25]); }); }
  for (const o of homes) {
    const key = `home${o.n}`, y = o.yard, q = homePlace(o.n, o.out, !!y, o.lot), w = o.out[0], side = q.side;
    SIZE[key] = [w, o.out[1], o.h]; LOT[key] = { door: o.door ?? 0, x: w / 2 + 0.7 + 1.5, back: 1, w: 3, nopath: o.door == null || o.raw, nocar: !!o.raw, nodrive: !!o.raw };
    // (its own way in: the drive from the road to its gate or its path; no gate and no path — no drive)
    if (o.raw && !y) RAWS.push([q.x0, q.z - 30, q.x1, q.z + 30]);
    if (y) { LOT[key] = { ...LOT[key], ways: y.ways, nopath: true, nocar: true, front: q.front }; YARDS.push([q.x0, Math.min(q.z - (q.own ? q.front : q.back), q.z + (q.own ? q.back : q.front)), q.x1, Math.max(q.z - (q.own ? q.front : q.back), q.z + (q.own ? q.back : q.front)), y.fence]); }
    HOUSES[q.i].splice(0, 5, key, q.x, q.z, q.own ? PI : 0, side);
  }
}
let RAWS = [];
let YARDS = [];   // the lots with a plot of their own: no trees, no hedge of the street's on them
const inYard = (x, z, m = 0, fence = false) => YARDS.some(([a, b, c, d, f]) => (!fence || f) && x > a - m && x < c + m && z > b - m && z < d + m);
// fences: [x0, z0, x1, z1]; cut where another one meets it
const FB = HZ + 0.4, FX = HX + 0.35;
const LINES = [
  [-FX, -HZ + 1.2, -HX + 0.09, -HZ + 1.2], [HX - 0.09, -HZ + 1.2, FX, -HZ + 1.2],   // (their returns to the ends of a fence along the street: no gap to walk through)
  [-FX, -HZ + 0.2, -FX, FB], [FX, -HZ + 0.2, FX, FB], [-FX, FB, FX, FB],
  [-45, -8, -45, FB], [-68, FB, -FX, FB], [-68, -8, -68, FB], [41, -8, 41, FB], [FX, FB, 65.5, FB],
  [-48, FB, -48, 36], [-20, FB, -20, 36], [10, FB, 10, 36], [38, FB, 38, 36], [62, FB, 62, 36],
  [-46, -32, -46, -55], [-27, -32, -27, -55], [3, -32, 3, -55], [23, -32, 23, -55], [41, -32, 41, -55], [67, -32, 67, -55], [-46, -55, 67, -55],
];
export const FENCES = LINES.flatMap(([a, b, c, d]) => {
  const l = Math.hypot(c - a, d - b), at = [0, 1]; for (const q of LINES) for (const [x, z] of [[q[0], q[1]], [q[2], q[3]]]) { const t = ((x - a) * (c - a) + (z - b) * (d - b)) / l / l; if (t * l > 1.2 && (1 - t) * l > 1.2 && Math.abs((x - a) * (d - b) - (z - b) * (c - a)) / l < 0.3) at.push(t); }
  at.sort((x, y) => x - y); return at.slice(1).map((t, i) => [a + (c - a) * at[i], b + (d - b) * at[i], a + (c - a) * t, b + (d - b) * t]).filter((f) => Math.hypot(f[2] - f[0], f[3] - f[1]) > 0.5);
});
// the roads' axes. The owner's: straight past the plot, then away round a bend at both ends — to the wood
const inWood = (p) => p.filter(([x, z]) => Math.hypot(x, z) < RO - 1);   // (to the edge of the ground, in the wood)
export function roadPath() {
  const p = [];
  for (let z = -140; z < -45; z += z > -67 && z < -54 ? 0.6 : 2) { const u = Math.max(0, (-60 - z) / 80); p.push([-73 - 14 * u * u, z]); }
  for (let a = 0; a < 90; a += 2) { const t = a * PI / 180; p.push([-48 - 25 * Math.cos(t), -45 + 25 * Math.sin(t)]); }
  for (let x = -48; x < 48; x += 0.6) p.push([x, ROADZ]);
  for (let a = 0; a <= 90; a += 2) { const t = a * PI / 180; p.push([48 + 25 * Math.sin(t), 5 - 25 * Math.cos(t)]); }
  for (let z = 6; z < 141; z += z < 54 ? 0.6 : 2) { const u = Math.max(0, (z - 40) / 90); p.push([73 + 16 * u * u, z]); }
  return inWood(p);
}
// (the back street, for the houses behind; the lane of the second row: out of the owner's road, their other ends in the wood)
const BACKZ = 48, LANEZ = -60.5;
const backPath = () => { const p = []; for (let x = 70; x > -140; x -= x > -50 ? 0.6 : 2) { const u = Math.max(0, (-45 - x) / 80); p.push([x, BACKZ + 24 * u * u]); } return inWood(p); };
const lanePath = () => { const p = []; for (let x = -70; x < 140; x += 2) { const u = Math.max(0, (x - 74) / 60); p.push([x, LANEZ - 14 * u * u]); } return inWood(p); };
export const ROADS = [{ path: roadPath, half: ROAD, walks: [1, -1] }, { path: backPath, half: 2.75, walks: [1] }, { path: lanePath, half: 2.5, walks: [] }];
let _rp = null;
const paths = () => (_rp ||= ROADS.map((q) => ({ ...q, p: q.path() })));
// how far from the nearest road's carriageway (its edge)
const offRoad = (x, z) => { let d = 1e9; for (const { p, half } of paths()) { let e = 1e9; for (const [a, b] of p) e = Math.min(e, (a - x) ** 2 + (b - z) ** 2); d = Math.min(d, Math.sqrt(e) - half); } return d; };
export const toRoad = (x, z) => offRoad(x, z) + ROAD;
const local = ([, hx, hz, a], x, z) => [hx + x * Math.cos(a) + z * Math.sin(a), hz - x * Math.sin(a) + z * Math.cos(a)];
// straight ahead of a house from a point of it to the carriageway's edge
function ahead(h, x, z) { const a = local(h, x, z), d = [Math.sin(h[3]), Math.cos(h[3])]; for (let t = 0; t < 60; t += 0.1) { const X = a[0] + d[0] * t, Z = a[1] + d[1] * t; if (offRoad(X, Z) < 0.02) return { a, b: [X, Z] }; } return null; }
// driveways and the paths to the doors: { a: at the house, b: at the carriageway's edge, w, sill, house }
export function drives() {
  if (_dr) return _dr; _dr = [];
  HOUSES.forEach((h, i) => { const L = LOT[h[0]]; if (L.ways) { for (const [x, z, w] of L.ways) { const e = ahead(h, x, Math.min(z, L.front)); if (e) _dr.push({ ...e, w, sill: 0, house: i, path: w < 2 }); } return; } const d = ahead(h, L.x * h[4], L.back), q = ahead(h, L.door, SIZE[h[0]][1] / 2 - 0.4); if (d && !L.nodrive) _dr.push({ ...d, w: L.w, sill: L.sill || 0, house: i, run: L.back < 5 ? 0 : 1 }); if (q && !L.nopath) _dr.push({ ...q, w: 1.2, sill: 0, house: i, path: true }); });
  _dr.push({ a: [GATE, -HZ], b: [GATE, ROADZ + ROAD], w: 6.5, sill: 0, site: true });
  return _dr;
}
const along = (d, x, z) => { const l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), ux = (d.b[0] - d.a[0]) / l, uz = (d.b[1] - d.a[1]) / l, px = x - d.a[0], pz = z - d.a[1]; return [px * ux + pz * uz, Math.abs(px * uz - pz * ux), l]; };
const driveHit = (x, z, m) => drives().some((d) => { const [t, o, l] = along(d, x, z); return o < d.w / 2 + m && t > -m && t < l + 2; });
// cars: on the driveways [house, m from the pavement, turned, colour], at the kerb [x, z, yaw, colour] (the far lane drives to −x)
const CAR_COL = [0xf2f2ee, 0x3c3f44, 0x283c5f, 0x6e1c1e, 0xb4b8bc];
export const cars = () => (_cars ||= [[0, 7, 0, 0], [1, 4, 1, 2], [4, 4.5, 0, 1], [6, 8, 0, 4], [9, 6, 1, 3], [13, 5, 0, 1], [10, 6, 0, 2]].filter(([h]) => !LOT[HOUSES[h][0]].nocar).map(([h, t, back, c]) => { const d = drives().find((q) => q.house === h && !q.path), l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), k = (l - WALK - t) / l; return [d.a[0] + (d.b[0] - d.a[0]) * k, d.a[1] + (d.b[1] - d.a[1]) * k, HOUSES[h][3] + (back ? PI : 0), c]; })
  .concat([[-15, ROADZ - 1.95, -PI / 2, 4], [28, ROADZ - 1.95, -PI / 2, 0]]));
const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const houseHit = (x, z, m) => HOUSES.some(([k, hx, hz, a]) => { const c = Math.cos(a), s = Math.sin(a), dx = x - hx, dz = z - hz, [w, d] = SIZE[k]; return Math.abs(dx * c - dz * s) < w / 2 + m && Math.abs(dx * s + dz * c) < d / 2 + m; });
export const toFence = (x, z) => Math.min(...FENCES.map(([a, b, c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / l)); return Math.hypot(a + (c - a) * t - x, b + (d - b) * t - z); }));
// the trees: near ones [x, z, kind, height, yaw]; the wood round it all [x, z, kind, height] (4 — a fir), its undergrowth the same (5)
export function treePlan() {
  const R = rng(4177), near = [], far = [], low = [], lot = (x, z) => z > -56 && z < 46 && x > -70 && x < 69.5;
  const free = (x, z, r, gap) => !inYard(x, z, r) && !inEmpty(x, z, r * 0.6) && offRoad(x, z) > WALK + r && !houseHit(x, z, r) && !driveHit(x, z, 0.9) && (Math.abs(x) > HX + 5 || Math.abs(z) > HZ + 5) && toFence(x, z) > 1.6 && near.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > gap * gap) && !HEDGES.some(([a, b, c]) => x > a - 1.6 && x < b + 1.6 && Math.abs(z - c) < 1.8);
  // (picked places: the front gardens, the corners of the lots behind)
  for (const [x, z, k, h] of [[-24.6, -29, 0, 7.5], [8, -29, 1, 6.5], [26, -29.5, 0, 7], [-42.5, -30, 2, 9], [64, -31, 1, 7.5], [-42, -10.6, 1, 6.5], [38, -10.4, 0, 7.5], [-26, 19, 0, 8], [6.5, 19, 2, 9], [34, 19, 1, 7]]) if (free(x, z, 1.5, 6)) near.push([x, z, k, h, R() * 6.28]);
  for (let i = 0; i < 4000 && near.length < 74; i++) { const x = (R() * 2 - 1) * 100, z = (R() * 2 - 1) * 88; if (Math.hypot(x, z) < 92 && free(x, z, 2.6, 7)) near.push([x, z, Math.floor(R() * 4) % 4, 5.5 + R() * 4.5, R() * 6.28]); }
  const wood = (x, z, m) => !lot(x, z) && !(z > 46 && z < 55 && x > -60 && x < 69.5) && (Math.hypot(x, z) < 118 ? offRoad(x, z) > m : true) && !houseHit(x, z, 4) && !driveHit(x, z, 2.5);
  for (let i = 0; i < 40000 && far.length < 1000; i++) {
    const a = R() * 2 * PI, r = 52 + 86 * Math.sqrt(R()), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (r < 80 && R() < 0.4) continue;                                                       // (thinner towards the houses)
    if (wood(x, z, 4.5) && near.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > 16) && far.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > (r > 112 ? 9 : 17))) {
      const fir = R() < (r < 84 ? 0.1 : r < 110 ? 0.35 : 0.7), h = (r < 84 ? 7 + R() * 4 : 10.5 + R() * 5.5) * (fir ? 1.15 : 1); far.push([x, z, fir ? 4 : Math.floor(R() * 4), h]); }
  }
  // the undergrowth: a closed ring in front of the photo's foot; bushes along the wood's edge
  for (let a = 0; a < 360; a += 0.82) { const t = a * PI / 180, r = 127 + 9 * R(); low.push([Math.cos(t) * r, Math.sin(t) * r, 5, 3.4 + R()]); }
  for (let i = 0; i < 6000 && low.length < 640; i++) { const a = R() * 2 * PI, r = 56 + 40 * R(), x = Math.cos(a) * r, z = Math.sin(a) * r; if (wood(x, z, 3) && far.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 16) && low.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > 4)) low.push([x, z, 5, 1.3 + R() * 1.3]); }
  return { near, far, low };
}
// hedges: [x0, x1, z] along the front gardens; pieces of them 1,2 m apart, clear of the driveways and the paths
const HEDGES = [[-45, 41, -26.6], [47, 66, -26.6], [-44.4, -20.4, -12.9], [20.4, 40.4, -12.9]];
function hedgePlan() {
  const out = []; for (const [x0, x1, z] of HEDGES) for (let x = x0 + 0.6; x < x1; x += 1.2) if (!inYard(x, z, 0.6, true) && !inEmpty(x, z, 0.2) && !RAWS.some(([a, b, c, d]) => x > a && x < c && z > b && z < d) && !driveHit(x, z, 1.15) && offRoad(x, z) > WALK + 0.8) out.push([x, z]);
  return out;
}

// ---- the pieces --------------------------------------------------------------------------------------------------------------
// sprays of leaves (cards) at the given places: [x, y, z, size, outward]; their light as a ball's round the middle
function sprays(R, list, mid, r, tilt = 1.7) {
  const pos = [], nor = [], uv = [], col = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), N = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  for (const [x, y, z, size, d, k] of list) {
    // (the card across its spoke, tilted at random)
    q.setFromUnitVectors(Z, N.copy(d).normalize()).multiply(new THREE.Quaternion().setFromEuler(e.set((R() - 0.5) * tilt, (R() - 0.5) * tilt, R() * 6.28)));
    const s = size * (0.8 + 0.45 * R()); a.set(s / 2, 0, 0).applyQuaternion(q); b.set(0, s / 2, 0).applyQuaternion(q);
    const v = pos.length / 3, h = (y - mid[1]) / r[1], sh = (0.62 + 0.38 * k) * (0.72 + 0.28 * Math.max(0, Math.min(1, h * 0.5 + 0.5))) * (0.9 + 0.2 * R());
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [x + a.x * u + b.x * w, y + a.y * u + b.y * w, z + a.z * u + b.z * w]; pos.push(...p);
      N.set((p[0] - mid[0]) / r[0] + d.x * 0.8, (p[1] - mid[1]) / r[1] + d.y * 0.8 + 0.35, (p[2] - mid[2]) / r[2] + d.z * 0.8).normalize(); nor.push(N.x, N.y, N.z); uv.push((u + 1) / 2, (w + 1) / 2); col.push(sh, sh, sh);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  return geo(pos, nor, uv, idx, col);
}
const onBall = (i, n, R) => { const y = 1 - 2 * (i + 0.5) / n, t = i * 2.39996 + R() * 0.7, r = Math.sqrt(1 - y * y); return new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r); };
// a crown: six masses of leaves, uneven, the sky between them
function crown(seed, n, [rx, ry, rz], cy, size) {
  const R = rng(seed), out = [], L = 6, turn = R() * 6.28;
  for (let j = 0; j < L; j++) {
    const t = turn + j * 2.39996, up = -0.62 + 1.24 * ((j * 0.618 + 0.2) % 1), o = 0.5 + 0.12 * R(), k = 0.5 + 0.15 * R(), c = [Math.cos(t) * rx * o * Math.sqrt(1 - up * up * 0.6), cy + up * ry * 0.62, Math.sin(t) * rz * o * Math.sqrt(1 - up * up * 0.6)], m = Math.round(n / L);
    for (let i = 0; i < m; i++) { const d = onBall(i, m, R), q = 0.62 + 0.38 * Math.sqrt(R()); out.push([c[0] + d.x * rx * k * q, c[1] + d.y * ry * k * q, c[2] + d.z * rz * k * q, size, d, q]); }
  }
  return sprays(R, out, [0, cy, 0], [rx, ry, rz]);
}
// a fir 1 m tall: boughs drooping in rings, narrower and narrower, nearly down to the ground
function fir(seed) {
  const R = rng(seed), out = []; for (let j = 0; j < 15; j++) { const y = 0.09 + 0.86 * Math.pow(j / 14, 0.9), r = 0.165 * (1 - y) + 0.012, m = Math.max(3, Math.round(15 * (1 - y) + 2)); for (let i = 0; i < m; i++) { const t = i / m * 6.283 + j * 1.3 + R() * 0.4, q = 0.7 + 0.3 * R(); out.push([Math.cos(t) * r * q, y + (R() - 0.5) * 0.03, Math.sin(t) * r * q, 0.17 * (1 - y) + 0.05, new THREE.Vector3(Math.cos(t), 0.75, Math.sin(t)), q]); } }
  return sprays(R, out, [0, 0.4, 0], [0.18, 0.6, 0.18], 0.9);
}
// a bush 1 m high, a clipped piece of a hedge (1,3 × 1,1 × 0,8 m; flat on top, down to the ground)
function bush(seed) { const R = rng(seed), out = []; for (let i = 0; i < 90; i++) { const d = onBall(i, 90, R), q = 0.7 + 0.3 * R(); out.push([d.x * 0.42 * q, 0.44 + d.y * 0.44 * q, d.z * 0.42 * q, 0.3, d, q]); } return sprays(R, out, [0, 0.4, 0], [0.45, 0.5, 0.45]); }
function hedge(seed) {
  const R = rng(seed), out = [], X = 0.62, Y = 1.02, Z = 0.34, put = (x, y, z, d) => out.push([x, y, z, 0.35, d, 0.9 + 0.1 * R()]);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) for (const s of [-1, 1]) put(-X + (i + R()) * X * 0.4, 0.1 + (j + 0.6 * R()) * 0.25, s * Z, new THREE.Vector3(0, 0.15, s));
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) put(-X + (i + R()) * X / 3, Y, -Z + (j + R()) * Z * 0.67, new THREE.Vector3(0, 1, 0));
  for (const s of [-1, 1]) for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) put(s * X, 0.1 + (j + 0.5 * R()) * 0.25, -Z + (i + R()) * Z, new THREE.Vector3(s, 0.1, 0));
  return sprays(R, out, [0, 0.5, 0], [0.8, 0.7, 0.5], 0.9);
}
function geo(pos, nor, uv, idx, col) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); if (!nor) g.computeVertexNormals(); return g;
}
// a model's meshes with their places baked in, plain floats (the files are quantized)
function parts(scene) {
  scene.updateMatrixWorld(true); const out = [];
  scene.traverse((o) => { if (!o.isMesh) return; const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(o.geometry.attributes)) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } g.setIndex(o.geometry.index); g.applyMatrix4(o.matrixWorld); out.push({ g, m: o.material }); });
  return out;
}
// one crown variant: its trunk's model, the crown's radii, its middle, sprays, tint (the tree 1 m tall: scaled by its height)
const KINDS = [
  { trunk: 'tree_c', slim: 0.42, r: [0.35, 0.30, 0.34], cy: 0.66, n: 156, s: 0.2, tint: 0xffffff },
  { trunk: 'tree_c', slim: 0.42, r: [0.40, 0.27, 0.38], cy: 0.68, n: 168, s: 0.21, tint: 0xd9e6a8 },
  { trunk: 'tree_a', slim: 0.85, r: [0.28, 0.37, 0.28], cy: 0.60, n: 156, s: 0.19, tint: 0xa9c79a },
  { trunk: 'tree_a', slim: 0.7, r: [0.16, 0.43, 0.16], cy: 0.53, n: 132, s: 0.15, tint: 0x8fb08a },   // (a slender one)
  { fir: true, r: [0.17, 0.5, 0.17], tint: 0x6f8f6c }, { bush: true, r: [0.45, 0.5, 0.45], tint: 0xa3b886 },
];
// a leaf lets a quarter of the sun through: the side away from it is not black
const THROUGH = `#include <lights_fragment_begin>
  #if NUM_DIR_LIGHTS > 0
  reflectedLight.directDiffuse += directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb) * 0.25 * (1.0 - saturate(dot(normal, directionalLights[0].direction)));
  #endif`;
const FLAT = THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0');

// ---- the shaders' common pieces --------------------------------------------------------------------------------------------------
const FADE_V = '#include <common>\nattribute float aFade; varying float vFade;', FADE_F = `#include <common>
  varying float vFade; void tcMelt() { if (vFade > 0.001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vFade) discard; }`;
function melts(m, extra) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', FADE_V).replace('#include <project_vertex>', '#include <project_vertex>\nvFade = aFade; if (aFade > 0.99) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FADE_F).replace('#include <map_fragment>', 'tcMelt();\n#include <map_fragment>');
    extra?.(sh);
  };
  m.customProgramCacheKey = () => 'street-' + (extra ? extra.key : 'melt');
  return m;
}

// where a sold house's board stands: on its front lawn, 0,9 m behind the pavement, on the side away from the driveway; across the road it faces the plot, beside
// the plot it stands square to the road — read from the plot and from the road both
export function boardAt(h) {
  const L = LOT[h[0]]; let bx = -h[4] * (SIZE[h[0]][0] / 2 - 1.2); for (const f of [-1, 0.55, -0.55, 0.2, -0.2]) if (L.ways?.some(([x, , w]) => Math.abs(bx - x) < w / 2 + 1.1)) bx = h[4] * f * (SIZE[h[0]][0] / 2 + 1);
  const a = ahead(h, bx, 0), l = Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]), k = (l - WALK - (L.front ? 0.35 : 1)) / l;
  return [a.a[0] + (a.b[0] - a.a[0]) * k, a.a[1] + (a.b[1] - a.a[1]) * k, Math.cos(h[3]) < 0 ? PI / 2 : 0];
}
// what grows on the empty lots: { patch: [x, z, r, tone, squash, turn], bald: [x, z, r], grass: [x, 0, z, yaw, height, straw], bush, pegs }
let _wild = null, _wildKey = '';
function wildPlan() {
  const key = JSON.stringify(EMPTY); if (_wild && _wildKey === key) return _wild; _wildKey = key; const W = (_wild = { patch: [], bald: [], grass: [], bush: [], pegs: [] }), R = rng(911);
  for (const [a, b, c, d] of EMPTY) {
    const own = b > -20, back = own ? d : b, sg = own ? -1 : 1, w = c - a, front = (x) => { let p = back, q = ROADZ; for (let i = 0; i < 12; i++) { const m = (p + q) / 2; if (offRoad(x, m) > WALK) p = m; else q = m; } return p; }, F = front((a + c) / 2), dep = Math.abs(F - back), at = () => [a + 0.6 + R() * (w - 1.2), back + sg * (0.8 + R() * (dep - 1.6))], dark = [];
    for (let i = 0; i < 60; i++) { const [x, z] = at(), r = 0.9 + 2.4 * R(), q = R(), v = Math.round(q < 0.36 ? 172 + 18 * R() : q < 0.72 ? 40 + 34 * R() : 100 + 50 * R()); W.patch.push([x, z, r, v, 0.6 + 0.4 * R(), R() * 3]); if (v < 90) dark.push([x, z, r]); }
    for (let i = 3 + Math.floor(R() * 3); i > 0; i--) { const [x, z] = at(); W.bald.push([x, z, 0.4 + 0.65 * R()]); }
    const put = (x, z, h) => { if (x > a + 0.15 && x < c - 0.15 && offRoad(x, z) > WALK - 0.02 && !W.bald.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] * 0.8)) W.grass.push([x, 0, z, R() * 6.28, h, R() < 0.35 ? 1 : 0]); };
    for (let i = 0; i < 165; i++) { const u = R() * (w + 2 * dep), o = 0.15 + 0.95 * R() ** 1.5, h = 0.4 + 0.3 * R(); if (u < w) put(a + u, back + sg * o, h); else if (u < w + dep) put(a + o, back + sg * (u - w), h); else put(c - o, back + sg * (u - w - dep), h); }
    for (let i = 0; i < 135; i++) { const p = dark[Math.floor(R() * dark.length)] || [(a + c) / 2, back + sg * dep / 2, 3], t = R() * 6.28, q = p[2] * Math.sqrt(R()); put(p[0] + Math.cos(t) * q, p[1] + Math.sin(t) * q, 0.15 + 0.2 * R()); }
    for (let x = a + 0.4; x < c - 0.3; x += 0.4 + 0.6 * R()) put(x, front(x) + sg * -0.02, 0.1 + 0.1 * R());   // (over the pavement's edge)
    for (let g = 0, left = 3 + Math.floor(R() * 3); left > 0; g++) { const s = R() < 0.5 ? 0 : 1, along = back + sg * (3 + R() * (dep * 0.55)), n = Math.min(left, 2 + Math.floor(R() * 2)); left -= n; for (let i = 0; i < n; i++) { const h = 0.5 + 0.9 * R(), o = 0.45 + h * 0.6 + R() * 0.5, x = s ? c - o : a + o, z = along + sg * i * (0.5 + 0.6 * R()); W.bush.push([x, z, 5, h, R() * 6.28, 1]); for (let k = 0; k < 4; k++) put(x + (R() - 0.5) * h, z + (R() - 0.5) * h, 0.3 + 0.2 * R()); } }
    for (const x of [a + 0.3, c - 0.3]) W.pegs.push([x, back + sg * 0.3], [x, front(x) + sg * -0.3]);
  }
  return W;
}
// a tuft a metre high (scaled to its place): six blades of two pieces, 24 triangles; dry — its upper half straw
function tuftOf(dry) {
  const R = rng(77 + dry), pos = [], col = [], idx = [], nor = [], lo = [0.07, 0.10, 0.032], hi = dry ? [0.42, 0.34, 0.16] : [0.17, 0.24, 0.07];
  for (let b = 0; b < 6; b++) { const a = b * 1.05 + R(), dx = Math.cos(a), dz = Math.sin(a), len = 0.65 + 0.35 * R(), lean = 0.25 + 0.4 * R(), ox = (R() - 0.5) * 0.3, oz = (R() - 0.5) * 0.3, v = pos.length / 3; for (let s = 0; s < 3; s++) { const f = s / 2, X = ox + dx * lean * f * f, Z = oz + dz * lean * f * f, Y = len * f, w = 0.045 * (1 - 0.85 * f); pos.push(X + dz * w, Y, Z - dx * w, X - dz * w, Y, Z + dx * w); for (let k = 0; k < 2; k++) { col.push(...lo.map((q, i) => q + (hi[i] - q) * f)); nor.push(dx * 0.3, 0.95, dz * 0.3); } if (s) idx.push(v + s * 2 - 2, v + s * 2 - 1, v + s * 2, v + s * 2 - 1, v + s * 2 + 1, v + s * 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
export class Street {
  constructor(app, backdrop) {
    this.app = app; this.bd = backdrop;
    this.group = new THREE.Group(); this.group.name = 'street';
    this.group.scale.setScalar(1 / MODEL_SCALE); this.group.position.y = TRAY.soil - 0.0012;
    this.group.visible = false;
    this.hazeU = { value: new THREE.Color(0.3, 0.38, 0.42) };
    this.items = [];          // what may stand in the way: { x, z, r, h, set(fade), f }
    this.U = { tShade: { value: null }, uShade: { value: 0 }, uNight: { value: 0 }, uLamps: { value: [] } };
    this.casters = new THREE.Scene(); this.sunKey = '';
    app.scene.add(this.group);
  }

  load() { return (this._p ||= this._build()); }

  async _build() {
    const mine = new Map(); if (this.homes) { const got = await this.homes().catch((e) => { console.warn('the sold houses', e); return []; }); setHomes(got.map((q) => q.o), true); for (const q of got) mine.set(`home${q.o.n}`, q); }
    const names = [...new Set(HOUSES.map((h) => h[0]))].filter((n) => n !== 'none'), tex = (u) => this.bd._photo(u);
    const [lawn, asph, stone, leaf, lamp, car, ta, tc, ...hs] = await Promise.all([
      tex('assets/textures/lawn/col.jpg'), tex('assets/textures/asphalt_04/diff.jpg'), tex('assets/textures/gravel_floor_02/diff.jpg'), tex('assets/textures/leaf_cluster/diff.webp'),
      loadModel('street/lamp'), loadModel('street/car'), loadModel('street/tree_a'), loadModel('street/tree_c'), ...names.map((n) => (mine.has(n) ? null : loadModel('street/' + n))),
    ]);
    for (const t of [lawn, asph, stone]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; }
    leaf.generateMipmaps = true;
    const foot = names.map((n, i) => (mine.has(n) ? mine.get(n).parts : parts(hs[i].scene))), plan = (this.plan = treePlan());
    this._masks(names, foot, plan);
    this.U.tStone = { value: stone };
    this._lampPlan(); this._roads(asph, lawn); this._ground(lawn);
    // the houses
    names.forEach((n, i) => {
      const at = HOUSES.filter((h) => h[0] === n), T = [0xffffff, 0xf4ead8, 0xe2e8ec, 0xf0e2d2, 0xe6ece0];
      this._inst(foot[i], at.map(([, x, z, a]) => [x, -(LOT[n].sink || 0), z, a, 1]), { r: Math.hypot(SIZE[n][0], SIZE[n][1]) / 2, h: SIZE[n][2], tint: mine.has(n) ? null : at.map((_, k) => T[(k * 2 + i) % 5]), glow: true, near: 45 });
    });
    for (const [n, q] of mine) { const h = HOUSES.find((e) => e[0] === n); this._inst(q.ground, [[h[1], 0, h[2], h[3], 1]], { flat: true }); }
    const balls = [], ball = new THREE.SphereGeometry(0.5, 12, 8).translate(0, 0.47, 0);
    for (const [n, q] of mine) if (q.yard) { const h = HOUSES.find((e) => e[0] === n); if (q.yard.parts) this._inst(q.yard.parts, [[h[1], 0, h[2], h[3], 1]], { glow: true }); const c = Math.cos(h[3]), R = rng(q.o.n * 31 + 5); for (const [g, x, z, H] of q.yard.grow) if (g === 'globe') balls.push([h[1] + x * c, 0, h[2] + z * c, 0, H, q.o.raw]); else plan.near.push([h[1] + x * c, h[2] + z * c, g === 'tree' ? Math.floor(R() * 4) % 4 : g === 'fir' ? 4 : 5, Math.min(H, 10), R() * 6.28]); }
    for (const off of [false, true]) { const at = balls.filter((e) => !!e[5] === off); if (at.length) { const m = new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.4 }); m.name = off ? 'home-off' : 'home-lamp'; this._inst([{ g: ball, m }], at.map((e) => e.slice(0, 5)), { glow: true }); } }
    for (const [n, q] of mine) { const h = HOUSES.find((e) => e[0] === n), at = boardAt(h); this._inst(q.board, [[at[0], 0, at[1], at[2], 1]], { r: 1, h: 1.9 }); }
    // (the empty lots: weeds along their fences, a board «for sale» on each — but the one being built on; while a plot is chosen — levels.js's own, with the prices)
    if (EMPTY.length) {
      const taken = this.homes?.taken?.() ?? -1, on = [...mine.values()].map((q) => q.o.lot ?? homeLot(q.o.n)), W = wildPlan();
      for (const b of W.bush) plan.near.push(b);
      // (nobody mows it: tall grass, a third of it gone to straw; no shadows of its own)
      for (const k of [0, 1]) this._inst([{ g: tuftOf(k), m: Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), { name: 'wild' }) }], W.grass.filter((q) => q[5] === k).map((q) => q.slice(0, 5)), { flat: true });
      // (the surveyor's pegs at its corners)
      const peg = (h0, h1, col, n) => this._inst([{ g: new THREE.BoxGeometry(0.04, h1 - h0, 0.04).translate(0, (h0 + h1) / 2, 0), m: Object.assign(new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }), { name: n }) }], W.pegs.map(([x, z]) => [x, 0, z, 0.3, 1]), { flat: true }); peg(-0.1, 0.4, 0xa98a5c, 'peg'); peg(0.4, 0.5, 0xe8641c, 'peg-top');
      const at = HOME_LOTS.map((_, k) => k).filter((k) => k !== taken && !on.includes(k)).map((k) => { const q = lotPlace(k).board; return [q[0], 0, q[1], q[2] + (q[2] ? 0.35 : -0.35), 1]; }), n0 = this.group.children.length;
      if (at.length && this.homes?.board) this._inst(this.homes.board(), at, { r: 1.2, h: 2.4 }); this.sale = this.group.children.slice(n0); this.showSale(this._sale !== false);
    }
    this._inst(parts(car.scene), cars().map(([x, z, a]) => [x, 0.04, z, a, 1]), { r: 2.2, h: 1.4, tint: cars().map((c) => CAR_COL[c[3]]), only: /Body/ });
    this._lamps(parts(lamp.scene)); this._fences(); this._trees(leaf, { tree_a: parts(ta.scene), tree_c: parts(tc.scene) });
    this.target = new THREE.WebGLRenderTarget(2048, 2048, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
    this.U.tShade.value = this.target.texture;
    return this;
  }

  showSale(on) { this._sale = on; for (const m of this.sale || []) m.visible = on; }

  // the same thing at many places: one InstancedMesh a material; at: [x, y, z, yaw, scale | [sx, sy, sz]]
  _inst(ps, at, o = {}) {
    const n = at.length, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), C = new THREE.Color();
    fade.setUsage(THREE.DynamicDrawUsage);
    const mats = at.map(([x, y, z, a, s]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(Y, a), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)).clone());
    const close = o.flat ? [] : o.real ? at.map((p, i) => i) : o.near ? at.map((p, i) => i).filter((i) => Math.abs(at[i][0]) < o.near && at[i][2] > ROADZ && at[i][2] < o.near) : [];
    for (const { g, m } of ps) {
      const mat = o.mat || this._mat(m, o); g.setAttribute('aFade', fade);
      const I = new THREE.InstancedMesh(g, mat, n); mats.forEach((q, i) => I.setMatrixAt(i, q)); I.frustumCulled = false; I.castShadow = I.receiveShadow = false; I.name = 'street-' + (m.name || 'part');
      if (o.tint && (!o.only || o.only.test(m.name))) at.forEach((_, i) => I.setColorAt(i, C.set(o.tint[i])));
      this.group.add(I);
      // its shadow in the street's own shadow picture
      if (!o.real && !o.flat) { const S = new THREE.InstancedMesh(g, this._shadeMat(m), n); S.instanceMatrix = I.instanceMatrix; S.frustumCulled = false; this.casters.add(S); }
      // the near ones throw a real shadow too: on the plot, on what is built there
      if (close.length) { const K = new THREE.InstancedMesh(g, m, close.length); close.forEach((i, k) => K.setMatrixAt(k, mats[i])); K.castShadow = true; K.frustumCulled = false; K.layers.set(1); K.name = 'street-shadow'; K.userData.noWet = true; this.group.add(K); }
    }
    const set = (i) => (f) => { fade.setX(i, f); fade.needsUpdate = true; };
    if (o.r) at.forEach(([x, , z, , s], i) => { const k = typeof s === 'number' ? s : 1; this.items.push({ x, z, r: o.r * k, h: o.h * k, f: 0, set: set(i), g: o.group?.[i] ?? -1 }); });
    return { fade, set };
  }
  _mat(m, o) {
    const q = m.clone(); q.metalness = 0; q.emissive?.set(0); if (/fence|leaves|solid/.test(m.name)) q.roughness = 1; q.side = THREE.DoubleSide; q.map = m.map;
    if (o.glow && /glass/i.test(m.name)) {   // (at night some of the windows are lit)
      q.roughness = 0.12; const x = (sh) => { sh.uniforms.uNight = this.U.uNight; sh.vertexShader = sh.vertexShader.replace('varying float vFade;', 'varying float vFade; varying vec3 vWin;').replace('#include <project_vertex>', '#include <project_vertex>\nvWin = floor(position / vec3(2.6, 2.7, 2.6) + 0.5) + instanceMatrix[3].xyz * 0.37;');
        sh.fragmentShader = sh.fragmentShader.replace('varying float vFade;', 'varying float vFade; varying vec3 vWin; uniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * uNight * 0.42 * step(0.62, fract(sin(dot(floor(vWin * 3.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453));'); }; x.key = 'win';
      return melts(q, x);
    }
    if (o.glow && m.name === 'home-lit') { const x = (sh) => { sh.uniforms.uNight = this.U.uNight; sh.fragmentShader = sh.fragmentShader.replace('varying float vFade;', 'varying float vFade; uniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * uNight * 0.42;'); }; x.key = 'homelit'; return melts(q, x); }
    if (o.glow && m.name === 'home-lamp') { const x = (sh) => { sh.uniforms.uNight = this.U.uNight; sh.fragmentShader = sh.fragmentShader.replace('varying float vFade;', 'varying float vFade; uniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * uNight * 1.8;'); }; x.key = 'homelamp'; return melts(q, x); }
    return melts(q);
  }
  _shadeMat(m) {
    const cut = m.alphaTest > 0 && m.map;
    this._sun ||= { value: new THREE.Vector3(0, 1, 0) };
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uSun: this._sun, tMap: { value: cut ? m.map : null } }, defines: cut ? { CUT: 1 } : {},
      vertexShader: `uniform vec3 uSun; varying vec2 vU; void main() { vU = uv; vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz; p.xz -= uSun.xz * p.y; gl_Position = vec4(p.x / 75.0, p.z / 75.0, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vU; uniform sampler2D tMap; void main() {\n#ifdef CUT\nif (texture2D(tMap, vU).a < 0.4) discard;\n#endif\ngl_FragColor = vec4(1.0); }` });
  }

  // what the ground knows of what stands on it, from above: near (150 × 150 m) — R: mulch round the houses and the trees, G: darker at
  // their feet and under the cars, B: each lot's own lawn; far (290 × 290 m) — the wood's floor
  _masks(names, foot, { near, far }) {
    const cv = (W) => { const c = document.createElement('canvas'); c.width = c.height = W; return c; }, W = 1024, K = W / 150, px = (v) => (v + 75) * K;
    const shape = names.map((n, i) => { const c = cv(480), g = c.getContext('2d'); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 3; for (const { g: q } of foot[i]) { const P = q.attributes.position, I = q.index.array; for (let k = 0; k < I.length; k += 3) { if (Math.max(P.getY(I[k]), P.getY(I[k + 1]), P.getY(I[k + 2])) > 2.4 || Math.min(P.getY(I[k]), P.getY(I[k + 1]), P.getY(I[k + 2])) > 0.8) continue; g.beginPath(); for (let j = 0; j < 3; j++) g.lineTo(240 + P.getX(I[k + j]) * 20, 240 + P.getZ(I[k + j]) * 20); g.closePath(); g.fill(); g.stroke(); } } return c; });
    const houses = (g, all = true) => { for (const [n, x, z, a] of HOUSES) { if (n === 'none' || (!all && /^home/.test(n))) continue; g.save(); g.translate(px(x), px(z)); g.rotate(-a); g.scale(K / 20, K / 20); g.drawImage(shape[names.indexOf(n)], -240, -240); g.restore(); } };
    const layer = (blur, f) => { const c = cv(W), g = c.getContext('2d'), t = cv(W), h = t.getContext('2d'); g.fillStyle = g.strokeStyle = '#fff'; f(g); if (blur) { h.fillStyle = '#000'; h.fillRect(0, 0, W, W); h.filter = `blur(${blur * K}px)`; h.drawImage(c, 0, 0); } return h.getImageData(0, 0, W, W).data; };
    const dot = (g, x, z, r) => { g.beginPath(); g.arc(px(x), px(z), r * K, 0, 7); g.fill(); };
    const R = layer(0.16, (g) => { for (let a = 0; a < 8; a++) { g.save(); g.translate(Math.cos(a * PI / 4) * 0.55 * K, Math.sin(a * PI / 4) * 0.55 * K); houses(g, false); g.restore(); } for (const t of near) if (!t[5]) dot(g, t[0], t[1], 0.75); if (EMPTY.length) for (const [x, z, r] of wildPlan().bald) for (let i = 0; i < 5; i++) dot(g, x + Math.cos(i * 1.7 + x) * r * 0.45, z + Math.sin(i * 1.7 + x) * r * 0.45, r * (0.4 + 0.12 * (i % 3))); });
    const G = layer(0.28, (g) => { houses(g); g.lineWidth = 0.35 * K; for (const [a, b, c, d] of FENCES) { g.beginPath(); g.moveTo(px(a), px(b)); g.lineTo(px(c), px(d)); g.stroke(); } for (const [x, z, a] of cars()) { g.save(); g.translate(px(x), px(z)); g.rotate(-a); g.fillRect(-0.85 * K, -2.1 * K, 1.7 * K, 4.2 * K); g.restore(); } for (const [x, z] of hedgePlan()) g.fillRect(px(x - 0.65), px(z - 0.5), 1.3 * K, K); });
    // (128 — the lawn as it is; lots lighter, darker, two mown in stripes)
    const B = layer(0.1, (g) => { g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, W, W); const lots = [[-46, -56, 19, 31, 112], [-27, -56, 30, 31, 146, 1], [3, -56, 20, 31, 120], [23, -56, 18, 31, 150], [41, -56, 26, 31, 108], [-45, -14, 27, 28, 142], [-68, -14, 23, 28, 114], [18, -14, 23, 28, 108], [41, -14, 25, 28, 140, 1], [-48, 13.7, 28, 31, 116], [-20, 13.7, 30, 31, 140], [10, 13.7, 28, 31, 110], [38, 13.7, 24, 31, 148]];
      this._wild = () => { if (!EMPTY.length) return; for (const [x, z, r, v, sq, t] of wildPlan().patch) { const G = g.createRadialGradient(0, 0, r * K * 0.3, 0, 0, r * K); G.addColorStop(0, `rgba(${v},${v},${v},0.9)`); G.addColorStop(1, `rgba(${v},${v},${v},0)`); g.save(); g.translate(px(x), px(z)); g.rotate(t); g.scale(1, sq); g.fillStyle = G; g.beginPath(); g.arc(0, 0, r * K, 0, 7); g.fill(); g.restore(); } for (const [x, z, r] of wildPlan().bald) { g.fillStyle = 'rgb(235,235,235)'; g.beginPath(); g.arc(px(x), px(z), r * 1.1 * K, 0, 7); g.fill(); } };   // (an empty lot is not mown)
      for (const [x, z, w, d, v, st] of lots) { g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(px(x), px(z), w * K, d * K); if (st) { g.fillStyle = `rgb(${v - 16},${v - 16},${v - 16})`; for (let q = 0; q < w; q += 1.1) g.fillRect(px(x + q), px(z), 0.55 * K, d * K); } } this._wild(); });
    const c = cv(W), g = c.getContext('2d'), D = g.createImageData(W, W); for (let i = 0; i < W * W * 4; i += 4) { D.data[i] = R[i]; D.data[i + 1] = G[i]; D.data[i + 2] = B[i]; D.data[i + 3] = 255; } g.putImageData(D, 0, 0);
    const F = cv(512), f = F.getContext('2d'); f.fillStyle = '#000'; f.fillRect(0, 0, 512, 512); f.filter = 'blur(2.5px)'; f.fillStyle = '#fff'; for (const [x, z] of far) { f.beginPath(); f.arc((x + 145) / 290 * 512, (z + 145) / 290 * 512, 3.6 / 290 * 512, 0, 7); f.fill(); }
    const T = (q) => { const t = new THREE.CanvasTexture(q); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
    this.U.tMask = { value: T(c) }; this.U.tWood = { value: T(F) };
  }

  // a material lying on the ground: its texture over the place (m), the neighbours' shadows, the lamps' light
  // (vP — where on the ground, vS — along and across a road or a driveway, m)
  _laid(map, tile, extra, key) {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 }), n = this.U.uLamps.value.length || 1;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.U, { tSoil: { value: this.app.tex.top.diff } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec2 vS;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvP = position.xz; vS = uv; vMapUv = vP / ${tile.toFixed(3)};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vP; varying vec2 vS; uniform sampler2D tShade; uniform sampler2D tSoil; uniform sampler2D tMask; uniform sampler2D tWood; uniform sampler2D tStone; uniform float uShade; uniform float uNight; uniform vec2 uLamps[${n}];
        float sH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }
        float sF(vec2 p) { return sN(p) * 0.5 + sN(p * 2.7) * 0.3 + sN(p * 7.1) * 0.2; }
        // (a thin line, its middle d away, w its half width: fainter, not broken, far off)
        float ln(float d, float w) { float f = fwidth(d) + 1e-4; return smoothstep(w + f, w, d) * min(1.0, 2.0 * w / f); }
        float every(float x, float p) { return abs(fract(x / p + 0.5) - 0.5) * p; }
        // the mud the lorries carry out: two wheel tracks over the pavement, on along the lane, fading
        float mud(vec2 p) { float x = p.x - ${GATE.toFixed(2)}, z = p.y - ${ROAD_LANE.toFixed(2)}, a = max(1.0 - smoothstep(0.16, 0.32, abs(abs(x) - 0.95)) , 0.0) * smoothstep(-2.6, 0.5, z), b = (1.0 - smoothstep(0.14, 0.34, abs(abs(z) - 0.95))) * (1.0 - smoothstep(2.0, 14.0, abs(x)));
          return clamp(max(a, b * 0.7) * (0.45 + 0.8 * sF(p * vec2(2.3, 2.9))), 0.0, 1.0) * 0.62; }
        float shd(vec2 p) { vec2 u = p / 150.0 + 0.5; if (max(abs(p.x), abs(p.y)) > 74.5) return 0.0; const float e = 0.0004; return 0.25 * (texture2D(tShade, u + vec2(e, e)).r + texture2D(tShade, u + vec2(-e, e)).r + texture2D(tShade, u + vec2(e, -e)).r + texture2D(tShade, u + vec2(-e, -e)).r); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float grey = dot(diffuseColor.rgb, vec3(0.333)) / 0.185; vec3 mk = max(abs(vP.x), abs(vP.y)) < 74.5 ? texture2D(tMask, vP / 150.0 + 0.5).rgb : vec3(0.0, 0.0, 0.502);
          ${extra}
          diffuseColor.rgb *= 1.0 - 0.45 * mk.g;`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        float sq = shd(vP) * uShade; reflectedLight.directDiffuse *= 1.0 - 0.94 * sq; reflectedLight.directSpecular *= 1.0 - sq;`)
        .replace('#include <emissivemap_fragment>', `float lg = 0.0; for (int i = 0; i < ${n}; i++) { vec2 q = vP - uLamps[i]; lg += 1.0 / (1.0 + dot(q, q) * 0.06) * smoothstep(17.0, 4.0, length(q)); }
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * lg * uNight * 0.55;`);
    };
    m.customProgramCacheKey = () => 'street-laid-' + key; return m;
  }
  _add(g, m) { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; }

  // the lamps: on the grass behind the pavement across the road, every 28 m (before the ground: their light is in its shader)
  _lampPlan() {
    const P = roadPath(); this.lampAt = []; let run = 16;
    for (let i = 1; i < P.length; i++) {
      const dx = P[i][0] - P[i - 1][0], dz = P[i][1] - P[i - 1][1], l = Math.hypot(dx, dz); run += l; if (run < 28 || Math.hypot(...P[i]) > 88) continue;
      const x = P[i][0] + dz / l * 5.2, z = P[i][1] - dx / l * 5.2; if (driveHit(x, z, 0.8) || offRoad(x, z) < 2) continue; run = 0; this.lampAt.push([x, z, Math.atan2(dz, dx)]);
    }
    this.U.uLamps.value = this.lampAt.map(([x, z]) => new THREE.Vector2(x, z));
  }

  _roads(asph, lawn) {
    const mAsph = this._laid(asph, 3.4, `
      float o = abs(vS.y); diffuseColor.rgb = vec3(0.088, 0.09, 0.094) * grey * (0.9 + 0.2 * sF(vP * 0.35));
      // (worn paler where the wheels run; patches; sealed cracks; the gutter with its grit; a manhole, a drain)
      diffuseColor.rgb *= 1.0 + 0.08 * (1.0 - smoothstep(0.2, 0.42, min(abs(o - 0.75), abs(o - 2.15))));
      vec2 c = vec2(floor(vS.x / 23.0), sign(vS.y)), pq = vec2(mod(vS.x, 23.0) - 4.0 - 14.0 * sH(c), o - 1.5); diffuseColor.rgb *= 1.0 - 0.2 * step(0.45, sH(c + 7.0)) * step(abs(pq.x), 1.5) * step(abs(pq.y), 0.75);
      float ck = floor(vS.x / 17.0), cx = mod(vS.x, 17.0) - 3.0 - 11.0 * sH(vec2(ck, 3.0)) - (sF(vec2(vS.y * 0.9, ck)) - 0.5) * 1.6; diffuseColor.rgb *= 1.0 - 0.55 * ln(abs(cx), 0.016) * step(-1.0 + 2.0 * sH(vec2(ck, 5.0)), vS.y * 0.4);
      diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.86, smoothstep(2.66, 2.72, o)), vec3(0.2, 0.16, 0.11), 0.4 * smoothstep(2.6, 2.98, o) * sF(vP * 3.0));
      float mh = length(vec2(mod(vS.x + 8.0, 40.0) - 20.0, vS.y - 1.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07) * (1.0 + 0.6 * step(0.5, fract(vS.x * 14.0)) * step(0.5, fract(vS.y * 14.0))), step(mh, 0.31)); diffuseColor.rgb *= 1.0 - 0.5 * ln(abs(mh - 0.33), 0.02);
      vec2 dq = vec2(mod(vS.x + 3.0, 35.0) - 17.5, o - 2.74); if (max(abs(dq.x), abs(dq.y)) < 0.225) diffuseColor.rgb = vec3(0.05) * (0.4 + 1.6 * step(0.5, fract(dq.x * 13.0)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.08, 0.048), mud(vP));`, 'asph');
    const mWalk = this._laid(asph, 2.7, `diffuseColor.rgb = vec3(0.29, 0.28, 0.255) * mix(1.0, grey, 0.6) * (0.9 + 0.2 * sF(vP * 0.5)); diffuseColor.rgb *= 1.0 - 0.45 * max(ln(every(vS.x, 1.5), 0.004), ln(every(vS.x, 6.0), 0.009));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.08, 0.048), max(mud(vP), 0.35 * sF(vP * 1.7) * (1.0 - smoothstep(2.0, 4.5, abs(vP.x - ${GATE.toFixed(2)}))) * step(${(ROADZ + 1).toFixed(1)}, vP.y) * step(vP.y, -13.0)));`, 'walk');
    const mKerb = this._laid(asph, 1.3, 'diffuseColor.rgb = vec3(0.27, 0.262, 0.24) * mix(1.0, grey, 0.6); diffuseColor.rgb *= 1.0 - 0.5 * ln(every(vS.x, 3.0), 0.005); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.08, 0.048), mud(vP));', 'kerb');
    const mDrive = this._laid(asph, 3.1, `diffuseColor.rgb = vec3(0.262, 0.252, 0.23) * mix(1.0, grey, 0.7) * (0.86 + 0.28 * sF(vP * 0.45)); diffuseColor.rgb *= 1.0 - 0.45 * max(ln(every(vS.x, 3.0), 0.005), ln(abs(vS.y), 0.005) * step(2.0, abs(vS.y) + vS.x * 0.0 + 2.0));
      diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.34, 0.12, length(vec2(vS.x - 6.5, vS.y - 0.2)) + 0.2 * (sF(vP * 4.0) - 0.5));`, 'drive');
    this.mGrass = this._grass(lawn);
    // (the kerb lowered at the driveways, over 0,8 m; none where another road comes in)
    const cuts = drives().filter((d) => !d.path), joins = [[70, BACKZ, 2.75], [-70, LANEZ, 2.5]];
    const lift = (x, z) => { let h = 1; for (const d of cuts) { const [t, o, l] = along(d, x, z); if (t > l - 5 && t < l + 1.5) h = Math.min(h, Math.max(0, (o - d.w / 2) / 0.8)); } h = Math.min(1, h); let y = 0.04 + (KERB - 0.04) * h * h * (3 - 2 * h); for (const [a, b, w] of joins) if (Math.abs(x - a) < 6) { const k = Math.max(0, Math.min(1, (Math.abs(z - b) - w - 0.1) / 0.8)); y = Math.min(y, -0.05 + (KERB + 0.05) * k); } return y; };
    for (const { p: P, half, walks } of paths()) {
      const n = P.length, T = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }), S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const strip = (prof, k = 1) => { const pos = [], uv = [], idx = [], c = prof.length; P.forEach(([x, z], i) => { for (const f of prof) { const o = f[0], X = x - T[i][1] * o, Z = z + T[i][0] * o; pos.push(X, typeof f[1] === 'function' ? f[1](lift(x - T[i][1] * Math.sign(o) * half, z + T[i][0] * Math.sign(o) * half)) : f[1], Z); uv.push(S[i], o * k); } if (i) for (let j = 0; j < c - 1; j++) { const a = (i - 1) * c + j, b = a + 1, d = i * c + j, e = d + 1; idx.push(a, b, d, b, e, d); } }); return geo(pos, null, uv, idx); };
      // the carriageway: a little crowned, falling to the kerbs
      this._add(strip([[-half - 0.02, 0.02], [-half / 2, 0.05], [0, 0.065], [half / 2, 0.05], [half + 0.02, 0.02]], ROAD / half), mAsph);
      for (const s of walks) {
        const W = half === ROAD ? WALK : 1.5, q = (d, h) => [s * (half + d), h], order = (a) => (s > 0 ? a : a.reverse());
        this._add(strip(order([q(0.001, () => -0.02), q(0.001, (h) => h - 0.015), q(0.02, (h) => h), q(0.16, (h) => h)])), mKerb);
        // (the paving falls to the road, 1,8 %; the lawn comes up to its back edge)
        this._add(strip(order([q(0.16, (h) => h), q(W, (h) => h + 0.03), q(W + 0.02, (h) => h + 0.01)])), mWalk);
        this._add(strip(order([q(W + 0.01, (h) => h + 0.018), q(W + 0.7, (h) => (h + 0.018) * 0.5), q(W + 1.5, () => -0.004)])), this.mGrass);
      }
    }
    // the driveways and the paths to the doors: from the pavement's back edge down to the lawn, up to a garage's sill
    const pos = [], uv = [], idx = [];
    for (const d of drives()) {
      if (d.site) continue; const l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), ux = (d.b[0] - d.a[0]) / l, uz = (d.b[1] - d.a[1]) / l, back = Math.abs(d.b[1] - LANEZ) < 3.5, W = back ? 0 : d.b[1] > 44 && d.b[0] < 69 ? 1.5 : WALK, h = back ? 0.022 : (d.path ? KERB : 0.04) + 0.036, end = l - W + (back ? 0.05 : -0.01);
      const at = [[0, d.sill || 0.035]]; if (d.sill) at.push([0.5, d.sill], [2, 0.035]); at.push([end - 1.5, 0.03], [end - 0.7, back ? 0.028 : h * 0.5 + 0.022], [end, h]);
      at.forEach(([t, y], i) => { const v = pos.length / 3; for (const s of [-1, 1]) { pos.push(d.a[0] + ux * t - uz * s * d.w / 2, y, d.a[1] + uz * t + ux * s * d.w / 2); uv.push(end - t, s * d.w / 2); } if (i) idx.push(v - 2, v - 1, v, v - 1, v + 1, v); });
      // (a garage's ramp: its sides closed)
      if (d.sill) for (const s of [-1, 1]) { const v = pos.length / 3; for (const [t, y] of [[0, 0], [0, d.sill], [0.5, d.sill], [2, 0.035], [2, 0]]) { pos.push(d.a[0] + ux * t - uz * s * d.w / 2, y, d.a[1] + uz * t + ux * s * d.w / 2); uv.push(1, 0.5); } for (const t of [[0, 1, 2], [0, 2, 3], [0, 3, 4]]) idx.push(...(s < 0 ? t : [t[0], t[2], t[1]]).map((k) => v + k)); }
    }
    this._add(geo(pos, null, uv, idx), mDrive);
  }

  _grass(lawn) {
    // grass: two scales of it, patches, each lot its own; mulch round the houses and the trees; the gate's gravel; the plot's own soil
    // trodden out a little towards the street (not over its fences); the wood's floor
    return this._laid(lawn, 2.6, `
      vec3 g2 = texture2D(map, vP / 7.3 + 0.37).rgb; float a = sF(vP * 0.12), b = sF(vP * 0.7 + 5.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, g2, 0.45) * (0.74 + 0.36 * a + 0.22 * b) * (0.55 + 0.9 * mk.b); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.08, 0.8), smoothstep(0.5, 0.75, sF(vP * 0.21 + 11.0)) * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.42, 1.08, 0.72), smoothstep(0.6, 0.68, mk.b));   // (burnt grass: the empty lots')
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.24);
      float n1 = sF(vP * 3.1), ml = smoothstep(0.42, 0.58, mk.r + (n1 - 0.5) * 0.35); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.045, 0.024), vec3(0.17, 0.125, 0.078), smoothstep(0.76, 0.86, mk.b)) * (0.5 + 1.1 * sF(vP * 14.0)), ml);
      float side = max(abs(vP.x) - ${HX.toFixed(3)}, vP.y - ${HZ.toFixed(3)}), fr = -vP.y - ${HZ.toFixed(3)};
      float gate = 1.0 - smoothstep(3.0, 6.0, abs(vP.x - ${GATE.toFixed(2)}) + (n1 - 0.5) * 3.0);
      float so = side > 0.0 ? 1.0 - smoothstep(0.22, 0.38, side + (n1 - 0.5) * 0.12) : 1.0 - smoothstep(0.15, 1.0 + gate * 1.2, fr + (sF(vP * 1.9) - 0.5) * 1.5); so *= step(fr, side > 0.0 ? 0.0 : 2.0);
      vec3 soil = texture2D(tSoil, vP * ${(1 / MODEL_SCALE).toFixed(5)} * ${(1 / SOIL_TILE).toFixed(3)}).rgb; float sl = dot(soil, vec3(0.3, 0.59, 0.11)); soil = mix(soil, sl * vec3(1.02, 0.9, 0.72), 0.42) * 0.8;
      diffuseColor.rgb = mix(diffuseColor.rgb, soil, so);
      float gw = mix(3.2, 2.25, clamp((vP.y + 15.2) / 1.85, 0.0, 1.0)) + (n1 - 0.5) * 0.7, gv = step(vP.y, 0.0) * smoothstep(0.12, -0.12, abs(vP.x - ${GATE.toFixed(2)}) - gw) * smoothstep(-15.6, -15.1, vP.y);
      vec3 st = texture2D(tStone, vP / 1.6).rgb; st = mix(st, vec3(dot(st, vec3(0.333))), 0.6) * 0.62; st = mix(st, soil * 0.8, 0.55 * (1.0 - smoothstep(0.16, 0.36, abs(abs(vP.x - ${GATE.toFixed(2)}) - 0.95))) + 0.25 * b); diffuseColor.rgb = mix(diffuseColor.rgb, st, gv);
      float wd = texture2D(tWood, vP / 290.0 + 0.5).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.045, 0.024) * (0.6 + 0.9 * sF(vP * 1.3)) + vec3(0.0, 0.012, 0.0) * a, 0.86 * smoothstep(0.15, 0.6, wd + (a - 0.5) * 0.3));
      for (int i = 0; i < ${this.U.uLamps.value.length || 1}; i++) { float pd = distance(vP, uLamps[i]) + (sF(vP * 9.0) - 0.5) * 0.12; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.115, 0.075) * (0.7 + 0.6 * sF(vP * 21.0)), 1.0 - smoothstep(0.2, 0.32, pd)); }   // (trodden earth: its pale pad stayed on the grass as an oval while the post melted)`, 'grass');
  }
  _ground() { const g = this.bd.holeDisc(RO / MODEL_SCALE); g.scale(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE); this._add(g, this.mGrass); }

  _lamps(ps) {
    const at = this.lampAt.map(([x, z, a]) => [x, 0.06, z, -a - PI / 2, 0.8]);
    this._inst(ps, at, { r: 0.6, h: 5.6, real: true });   // (a thin post: its shadow the sun's own, sharp)
    for (const o of this.group.children) if (o.isInstancedMesh && o.name !== 'street-shadow' && /glass/.test(o.name) && /lamp/.test(o.material.name)) { this.bulb = o.material; this.bulb.emissive.set(0xffc27a); this.bulb.emissiveIntensity = 0; }
  }

  _fences() {
    // boards 146 mm apart, each whole from top to bottom, its own shade; gaps between them; darker at the ground
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const q = c.getContext('2d'), R = rng(12), n = 16, w = 512 / n;
    for (let i = 0; i < n; i++) { const v = 0.9 + 0.2 * R(); q.fillStyle = `rgb(${200 * v | 0},${178 * v | 0},${148 * v | 0})`; q.fillRect(i * w, 0, w, 256); for (let k = 0; k < 9; k++) { q.strokeStyle = `rgba(${R() < 0.6 ? '70,48,28' : '240,225,200'},${0.06 + 0.12 * R()})`; q.beginPath(); const x = (i + R()) * w; q.moveTo(x, 0); q.bezierCurveTo(x + 5 * (R() - 0.5), 85, x + 5 * (R() - 0.5), 170, x + 3 * (R() - 0.5), 256); q.stroke(); } for (let k = 0; k < 2; k++) if (R() < 0.7) { q.fillStyle = 'rgba(70,42,22,0.5)'; q.beginPath(); q.ellipse((i + 0.25 + 0.5 * R()) * w, R() * 256, 1.7, 2.6, 0, 0, 7); q.fill(); } }
    for (let i = 0; i <= n; i++) { q.fillStyle = '#1d1610'; q.fillRect(i * w - 0.9, 0, 1.8, 256); } const lo = q.createLinearGradient(0, 226, 0, 256); lo.addColorStop(0, 'rgba(30,24,16,0)'); lo.addColorStop(1, 'rgba(30,24,16,0.42)'); q.fillStyle = lo; q.fillRect(0, 226, 512, 30);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.wrapS = THREE.RepeatWrapping;
    const L = 2.4, at = [], tone = [], line = [], posts = [], pt = [], pl = [], tones = [0xd9d2c4, 0x8f7050, 0xe6cfa8], R2 = rng(5);
    FENCES.forEach(([x0, z0, x1, z1], j) => {
      const l = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(l / L)), a = Math.atan2(-(z1 - z0), x1 - x0), own = [x0, x1].every((x) => Math.abs(x) <= FX + 0.1) && [z0, z1].every((z) => z > -HZ && z <= FB + 0.1), t = own ? 0xe6cfa8 : tones[Math.floor(R2() * 3)];
      for (let i = 0; i < k; i++) { const u = (i + 0.5) / k; at.push([x0 + (x1 - x0) * u, 0, z0 + (z1 - z0) * u, a, [l / k / L, 1, 1]]); tone.push(t); line.push(j); }
      // (a post at every joint and at both ends; one where lines meet)
      for (let i = 0; i <= k; i++) { const x = x0 + (x1 - x0) * i / k, z = z0 + (z1 - z0) * i / k; if (posts.some((p) => Math.hypot(p[0] - x, p[2] - z) < 0.6)) continue; posts.push([x, 0, z, a, 1]); pt.push(t); pl.push(j); }
    });
    const join = (gs) => { const pos = [], nor = [], uv = [], idx = []; for (const g of gs) { const b = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); idx.push(...Array.from(g.index.array, (i) => i + b)); } return geo(pos, nor, uv, idx); };
    // (a plain piece: its uv on one board, along the grain)
    const box = (w, h, d, x, y, z, plain) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), p = g.attributes.position, uv = g.attributes.uv; if (plain) for (let i = 0; i < p.count; i++) uv.setXY(i, 0.012 + 0.03 * uv.getX(i), 0.3 + 0.6 * uv.getY(i)); return g; };
    const m = new THREE.MeshStandardMaterial({ map, roughness: 1 }); m.name = 'fence';
    this._inst([{ g: join([box(L, 1.75, 0.02, 0, 0.925, 0), ...[0.25, 0.95, 1.6].map((y) => box(L, 0.09, 0.04, 0, y, 0.03, true))]), m }], at, { r: 1.25, h: 1.9, near: 24, tint: tone, group: line });
    this._inst([{ g: join([box(0.1, 1.87, 0.1, 0, 0.935, 0.03, true), box(0.13, 0.03, 0.13, 0, 1.885, 0.03, true)]), m }], posts, { r: 0.1, h: 1.9, near: 24, tint: pt, group: pl });
    this.posts = posts;
  }

  _trees(leaf, trunks) {
    const { near, far, low } = this.plan, Lm = new THREE.MeshStandardMaterial({ map: leaf, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1 }); Lm.name = 'leaves';
    const flat = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', FLAT).replace('#include <lights_fragment_begin>', THROUGH); }; flat.key = 'leaf';
    const bark = new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 1 }); bark.name = 'bark';
    const lm = melts(Lm.clone(), flat), kinds = KINDS.map((K, i) => {
      if (K.fir) return { ps: [{ g: new THREE.CylinderGeometry(0.004, 0.012, 0.8, 5).translate(0, 0.4, 0), m: bark }], c: fir(5), tint: K.tint };
      if (K.bush) return { ps: [], c: bush(9), tint: K.tint };
      // the trunk to a tree 1 m tall, under the crown's middle; it ends inside the crown
      const ps = trunks[K.trunk].map(({ g, m }) => ({ g: g.clone(), m })), bb = new THREE.Box3(); ps.forEach(({ g }) => { g.computeBoundingBox(); bb.union(g.boundingBox); });
      const s = (K.cy + K.r[1] * 0.55) / bb.max.y; let tx = 0, tz = 0, n = 0; const top = bb.max.y * 0.55; ps.forEach(({ g }) => { const p = g.attributes.position; for (let j = 0; j < p.count; j++) if (p.getY(j) > top) { tx += p.getX(j); tz += p.getZ(j); n++; } });
      // (its boughs drawn in: inside the crown)
      ps.forEach(({ g }) => { const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const y = p.getY(j), q = Math.min(1, Math.max(0, (y / bb.max.y - 0.35) / 0.4)), k = K.slim * (1 - 0.3 * q); p.setXYZ(j, (p.getX(j) - tx / n * q) * k * s, y * s - 0.013, (p.getZ(j) - tz / n * q) * k * s); } });
      const c = crown(31 + i * 7, K.n, K.r, K.cy, K.s); return { ps, c, tint: K.tint };
    });
    const R = rng(99), C = new THREE.Color(), shade = (t) => C.set(t).multiplyScalar(0.85 + 0.3 * R()).getHex();
    kinds.forEach((K, i) => {
      const at = near.filter((t) => t[2] === i).map(([x, z, , h, a]) => [x, 0, z, a, h]); if (!at.length) return;
      const w = Math.max(...KINDS[i].r) + 0.08;
      this._inst(K.ps, at, { r: w, h: 1, near: 30 }); this._inst([{ g: K.c, m: Lm }], at, { r: w, h: 1, near: 30, mat: lm, tint: at.map(() => shade(K.tint)) });
    });
    // hedges
    const H = hedgePlan(), at = H.map(([x, z], i) => [x, 0, z, (i % 2) * PI, 1]), core = new THREE.BoxGeometry(1.22, 0.98, 0.6).translate(0, 0.49, 0), cm = new THREE.MeshStandardMaterial({ color: 0x1c2a12, roughness: 1 }); cm.name = 'hedge-core'; this.hedges = H;
    this._inst([{ g: hedge(77), m: Lm }], at, { r: 0.7, h: 1.2, mat: lm, tint: H.map(() => shade(0xb9cf9c)) }); this._inst([{ g: core, m: cm }], at, { r: 0.7, h: 1.2 });
    this._wood(kinds, far.concat(low), leaf, shade);
  }

  // the wood: pictures of the same trees, taken once from the side, each turned to the camera
  _wood(kinds, far, leaf, shade) {
    const r = this.app.renderer, W = 256, rt = new THREE.WebGLRenderTarget(W * 6, W, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace }), s = new THREE.Scene(), keep = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping, ac = r.autoClear;
    r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.setClearColor(new THREE.Color(0.07, 0.11, 0.03), 0); r.clear(); r.autoClear = false;
    const cam = new THREE.OrthographicCamera(-0.52, 0.52, 1.04, 0, -5, 5);
    kinds.forEach((K, i) => {
      s.clear(); const bark = new THREE.MeshBasicMaterial({ color: 0x4a3d30 });
      for (const p of K.ps) s.add(new THREE.Mesh(p.g, bark));
      s.add(new THREE.Mesh(K.c, new THREE.MeshBasicMaterial({ map: leaf, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide })));
      rt.viewport.set(i * W, 0, W, W); rt.scissor.set(i * W, 0, W, W); rt.scissorTest = true; r.setRenderTarget(rt); r.render(s, cam);
    });
    r.setRenderTarget(keep); r.setClearColor(cc, ca); r.toneMapping = tm; r.autoClear = ac;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.52, 0, 0, 0.52, 0, 0, 0.52, 1.04, 0, -0.52, 1.04, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(far.length * 4), col = new Float32Array(far.length * 4), C = new THREE.Color(); far.forEach(([x, z, k, h], i) => { at.set([x, z, h * 1.05, h], i * 4); C.set(shade(KINDS[k].tint)); col.set([C.r, C.g, C.b, k], i * 4); });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 4)); g.instanceCount = far.length;
    const m = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, roughness: 1, side: THREE.DoubleSide }); m.name = 'wood';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHaze = this.hazeU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAt; attribute vec4 aCol; varying vec3 vC; varying vec2 vQ; varying float vDist;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((uv.x * 0.98 + 0.01 + aCol.a) / 6.0, uv.y); vC = aCol.rgb; vQ = uv;')
        .replace('#include <begin_vertex>', `vec3 cw = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec2 to = normalize(cw.xz - aAt.xy); vDist = distance(cw.xz, aAt.xy);
          vec3 transformed = vec3(aAt.x + to.y * position.x * aAt.w, position.y * aAt.z, aAt.y - to.x * position.x * aAt.w);`)
        // (its light: a ball's — the side to the sun brighter)
        .replace('#include <beginnormal_vertex>', 'vec3 cn = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec2 tn = normalize(cn.xz - aAt.xy); float sx = uv.x * 2.0 - 1.0; vec3 objectNormal = normalize(vec3(tn.x * 0.6 + tn.y * sx, 0.9 * uv.y + 0.1, tn.y * 0.6 - tn.x * sx));');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; varying vec2 vQ; varying float vDist; uniform vec3 uHaze;')
        .replace('#include <map_fragment>', `vec4 wt = texture2D(map, vMapUv, -1.0); diffuseColor.a = wt.a;
          // (its sprays: lit and dark clumps that hold at a distance, where the leaves themselves run together)
          vec2 cq = vQ * 9.0 + vC.xy * 40.0; vec2 ci = floor(cq), cf = fract(cq) - 0.5; float cl = fract(sin(dot(ci, vec2(127.1, 311.7))) * 43758.5453);
          vec3 lf = wt.rgb / max(wt.a, 0.35); float ll = dot(lf, vec3(0.33)); lf *= mix(0.6, 1.25, smoothstep(0.03, 0.16, ll));
          diffuseColor.rgb = lf * vC * mix(0.5, 0.95, smoothstep(0.1, 0.95, vQ.y)) * mix(0.8 + 0.4 * cl * smoothstep(0.7, 0.2, length(cf)), 0.95, smoothstep(70.0, 120.0, vDist));`)
        .replace('#include <normal_fragment_begin>', FLAT).replace('#include <lights_fragment_begin>', THROUGH)
        // (the air between: paler and bluer farther off, as the photo's own slopes)
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uHaze, 0.15 * smoothstep(55.0, 145.0, vDist));\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'street-wood'; m.side = THREE.DoubleSide;
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = 'street-wood'; this.group.add(o); this.woodRT = rt;
  }

  // the shadows of the street's things on its ground: drawn once, again when the sun has gone on 2°
  _shade() {
    const d = this.app.workshop.sun.userData.dir, y = Math.max(d.y, 0.12), key = `${Math.round(Math.atan2(d.z, d.x) * 28)}|${Math.round(Math.asin(Math.min(1, d.y)) * 28)}`;
    if (key === this.sunKey) return false; this.sunKey = key;
    this._sun.value.set(d.x / y, 1, d.z / y);
    const r = this.app.renderer, keep = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), cam = (this._cam ||= new THREE.Camera());
    r.setRenderTarget(this.target); r.setClearColor(0, 1); r.clear(); const ac = r.autoClear; r.autoClear = false; r.render(this.casters, cam); r.autoClear = ac; r.setRenderTarget(keep); r.setClearColor(cc, ca);
    this.U.uShade.value = 1; return true;
  }

  // another place chosen: off the GPU (kept in memory — up again when the street is)
  release() {
    this.group.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material.map && o.material.map !== this.woodRT.texture) o.material.map.dispose(); });
    this.target.dispose(); this.sunKey = '';
  }

  // what stands between the camera and what it looks at melts away in 0,3 s, and comes back
  // (the camera and the target in metres in the group; a thing over the line of sight, within the frame's width there)
  inWay(cam, tgt, o) {
    const dx = tgt.x - cam.x, dz = tgt.z - cam.z, l = Math.hypot(dx, dz), px = o.x - cam.x, pz = o.z - cam.z, d = Math.hypot(px, pz);
    if (d < o.r + 1.5 && cam.y < o.h + 2.5) return true;   // (the camera in it)
    if (l < 0.5) return false;
    const t = (px * dx + pz * dz) / l, side = Math.abs(px * dz - pz * dx) / l; if (t < -o.r || t > l + o.r * 0.5) return false;
    // (what is right beyond the target, or beside it, stays)
    if (t > l - o.r * 0.6 && side > 0.5 * o.r) return false;
    if (side > o.r + Math.max(0, t) * 0.24) return false;
    const far = Math.min(l, t + o.r), y = cam.y + (tgt.y - cam.y) * (far / l); return y < o.h + 0.3;
  }
  update(dt) {
    if (!this.group.visible || !this.target) return;
    const app = this.app, S = MODEL_SCALE, y0 = this.group.position.y, c = app.camera.position, t = app.rig.target;
    const cam = { x: c.x * S, y: (c.y - y0) * S, z: c.z * S }, tgt = { x: t.x * S, y: Math.max(0, (t.y - y0) * S), z: t.z * S }; let live = false;
    // (a fence goes a line at a time, from corner to corner: no stub without its post)
    const gone = (this._gone ||= new Set()); gone.clear(); for (const o of this.items) if ((o.way = this.inWay(cam, tgt, o)) && o.g >= 0) gone.add(o.g);
    for (const o of this.items) { const g = o.way || (o.g >= 0 && gone.has(o.g)) ? 1 : 0; if (o.f === g) continue; o.f = g > o.f ? Math.min(1, o.f + dt / 0.3) : Math.max(0, o.f - dt / 0.3); o.set(o.f); live = true; }
    if (live) app.poke?.();
    const n = app.sky?.night ?? 0, dim = this.bd.current?.sky?.material.uniforms.uDim.value; if (dim) this.hazeU.value.setRGB(0.28 * dim.r, 0.36 * dim.g, 0.34 * dim.b); this.U.uNight.value = n; if (this.bulb) this.bulb.emissiveIntensity = 3 * n;
    this._shade();
  }
}
