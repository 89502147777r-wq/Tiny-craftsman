import * as THREE from 'three';
import { PILE, tubeTop } from '../world/screwPiles.js';
import { Cab, CAB, CAB_SKID } from '../world/cab.js';
// the skid steer's: its eye in the loader's frame (+x ahead, m): 0,2 behind the cab's middle, 1,89 up — the cab's roof 2,24, its floor 0,74,
// the door 0,46 ahead, the back window 0,82 behind (the model's own glass and frame there)
const SKID_EYE = [-0.2, 1.89];
const SKID_BOX = { x0: CAB_SKID.right - 0.04, x1: CAB_SKID.left + 0.04, y0: CAB_SKID.floor - 0.03, y1: CAB_SKID.roof + 0.6, z0: CAB_SKID.back - 0.06, z1: CAB_SKID.front + 0.22 };   // (forward past the door: the model's cab frame stands out to 0,65 m — a yellow band under the pane; up through the model's roof: its skylight shows the sky, our headliner is the ceiling — the realist, round 2)
const CAB_BOX = { x0: CAB.right - 0.005, x1: CAB.left + 0.005, y0: CAB.floor - 0.005, y1: CAB.roof - 0.01, z0: CAB.back - 0.005, z1: CAB.front + 0.005 };   // (to the walls' outer faces and under the floor's top: nothing of the machine shows in a crack between them — the owner: tracks through the floor)
import { PROPS } from '../world/siteProps.js';
import { lumpSize, lumpBase, breakLump, LUMP, lumpExtent, lumpThick, pressNeed, chipR, leverOff } from '../world/lumps.js';
const UP3 = new THREE.Vector3(0, 1, 0);
import { MODEL_SCALE } from '../config.js';
import { ROAD_LANE } from '../world/street.js';
import { Loader } from '../world/loader.js';
import { Truck, TRUCK_LOAD } from '../world/truck.js';
import { Excavator } from '../world/excavator.js';
import { LANG } from '../i18n/i18n.js';
import { Grader } from './grade.js';
import { houseOutside } from './pitchedTool.js';
import { boxOf } from './freeBrick.js';
import { Shove } from './shove.js';
import { rodsOf } from '../world/rebar.js';
const _qN = new THREE.Quaternion(), _zN = new THREE.Vector3(0, 0, 1);
import { pegXZ, gOf, postTop } from '../world/fence2.js';
import { makeLoadMaterial } from '../world/terrainMaterial.js';
import { Puffs } from '../world/smoke.js';
import { Streams } from '../world/stream.js';
import { lawnLine, lawnPegs } from '../world/lawnView.js';

// The site machines, driven by the finger (no joysticks):
//   grade – draw a line over the plot: the skid-steer loader drives to its start, lowers its bucket
//           and goes along it; the bucket's edge is held at the design level — what stands over it
//           is cut off, the hollows are filled from what it carries (grade.js); a full bucket pushes
//           the rest on ahead; at the end what is left is a heap there.
//   haul  – touch a heap: the tipper comes in and stands at the edge of the plot nearest to it; the
//           loader drives into the heap, fills its bucket, takes it to the truck, lifts and tips it
//           into the body — again and again till the heap is down to the level; a full truck drives
//           off and comes back empty (what it took away is counted).
// Each grading pass and each bucket tipped into the truck is one journal action; the machines'
// places and the truck's load are records (`vehicle`), so undo puts them back.
const R = (m) => m / MODEL_SCALE;
const LANGX = () => LANG === 'en';
const SPEED = R(2.2), TURN = 1.4;                 // m/s, rad/s (a skid steer turns on the spot)
const BUCKET = 0.45;                               // m³ the bucket holds
// a falling bit of a load, by material: its radius (as the particles take it, model units) — dry sand a fine curtain of
// 4–10 mm grains, crushed stone its own size (5–20, 20–40), clods of 30–150 mm only of soil and black topsoil; and how many
// bits for the same stream (fine sand: many more)
export function crumbR(m, r = Math.random) {
  const u = r(), d = m === 1 ? 0.004 + r() * 0.006 : m === 2 ? 0.005 + r() * 0.015 : m === 3 ? 0.02 + r() * 0.02
    : u < 0.65 ? 0.008 + r() * 0.022 : u < 0.93 ? 0.03 + r() * 0.05 : 0.08 + r() * 0.07;
  return d / 2 / MODEL_SCALE;
}
export const CRUMB_N = [1, 6, 2, 1, 1];
// (sand: wet beach sand, 15–25 % darker than its dry face — sRGB ~160/130/92; 0xc9a46a read as flour — the realist, 2026-12-09)
// (a landing faster than this — share of a body a second — is a bucketful tipped at once: a blow; slower — let out, a stream)
export const LAND = { fast: 0.12 };
// (the bucket's angle of attack for a film's driver: at the touch, and at a stroke's end)
export const ATTACK = { touch: 33 * Math.PI / 180, end: 12 * Math.PI / 180 };
const BUCKET_COL = [0x6f5137, 0xa0825c, 0xa3a29e, 0x86847f, 0x33271f].map((c) => new THREE.Color(c));   // soil, sand, gravels

export class MachineTool {
  constructor(app) {
    this.app = app;
    this.grader = new Grader(app);
    this.loader = null; this.truck = null;
    this.state = 'idle';     // idle | work (grading) | haul
    this.path = [];
    this.finger = false;
    app.objects.on((id, rec) => {
      if (rec?.type !== 'vehicle' || this.state === 'work' || this.state === 'haul') return;
      if (rec.kind === 'loader' && this.loader?.loaded) this.loader.place(app.terrain, rec.x, rec.z, rec.yaw);
      if (rec.kind === 'excavator' && this.exc?.loaded) { const E = this.exc; E.place(app.terrain, rec.x, rec.z, rec.yaw); for (const k of ['swing', 'boom', 'stick', 'curl']) E[k] = E[k + 'Goal'] = rec[k] || 0; E.load = rec.load || 0; }
      if (rec.kind === 'truck' && this.truck?.loaded) { this.truck.place(app.terrain, rec.x, rec.z, rec.yaw); this.truck.load = rec.load || 0; this.truck.setMix(rec.mix); this.truck.root.visible = !rec.away; }
    });
  }
  get machine() { return this.loader; }
  get mode() { const m = this.app.settings.machineMode; return m === 'haul' || m === 'grade' ? m : 'area'; }
  busy() { return this.state !== 'idle' && this.state !== 'drive'; }
  get driving() { return this.state === 'drive'; }
  // (driven by hand and moving — a stick held, or just let go, or still rolling: the frame and the shadows follow it each frame — they
  // were 10 a second behind a driven machine: the owner, «тени идут рывками и с запозданием за техникой»)
  driveActive() {
    if (this.state !== 'drive') return false;
    const s = this.stick || { l: [0, 0], r: [0, 0] };
    return !!(s.l[0] || s.l[1] || s.r[0] || s.r[1]) || (this.idleT ?? 1) < 0.6 || Math.abs(this.v || 0) > R(0.03);
  }
  recOf(kind) { return this.app.objects.all('vehicle').find((r) => r.kind === kind) || null; }
  get rec() { return this.recOf('loader'); }
  get cap() { return R(1) ** 3 * BUCKET / this.app.terrain.cellArea; }

  // the loader on the plot: where it was left, else parked at the near left corner
  ensure() {
    this.app.trace?.('техника: погрузчик');
    if (this.loader) return this.loader.ready;
    const app = this.app, t = app.terrain, L = (this.loader = new Loader());
    return L.ready.then(() => {
      app.scene.add(L.root);
      L.soil.material = makeLoadMaterial(app.terrainMat); L.soil.material.objScale.copy(L.soil.scale);
      const r = this.rec, x0 = t.toWorldX(0) + R(2.5), z0 = t.toWorldZ(t.rz) - R(2.5);
      L.place(t, r?.x ?? x0, r?.z ?? z0, r?.yaw ?? 0);
      app.ui?.refresh();
    });
  }
  ensureTruck() {
    this.app.trace?.('техника: самосвал');
    if (this.truck) return this.truck.ready;
    const app = this.app, T = (this.truck = new Truck());
    return T.ready.then(() => {
      app.scene.add(T.root);
      T.soil.material = makeLoadMaterial(app.terrainMat); T.soil.material.objScale.set(T.soil.scale.x, 1, T.soil.scale.z); T._mixDirty = true;
      // (whatever falls into its body — off a shovel, a bucket, a stream of crumbs — is in it, not through it onto the ground)
      app.particles.catcher = (p, vol, mat, force) => T.catchCrumb(p, vol, mat, force);
      T.onLand = (e) => this._onLand(e);   // (a bucketful landing in the body: its sound and its dust, when and where it lands)
      const r = this.recOf('truck');
      if (r) { T.place(app.terrain, r.x, r.z, r.yaw); T.load = r.load || 0; T.setMix(r.mix); T.root.visible = !r.away; } else T.root.visible = false;
    });
  }
  // the mini excavator: where it was left, else at the far right corner, facing into the plot
  ensureExc() {
    this.app.trace?.('техника: экскаватор');
    if (this.exc) return this.exc.ready;
    const app = this.app, t = app.terrain, E = (this.exc = new Excavator());
    return E.ready.then(() => {
      app.scene.add(E.root);
      const r = this.recOf('excavator');
      E.place(t, r?.x ?? t.toWorldX(t.rx) - R(2), r?.z ?? t.toWorldZ(t.rz) - R(5.5), r?.yaw ?? Math.PI / 2);
      // (all of its tracks on the plot, clear of the houses: else the nearest place it fits)
      if (!this._fits('excavator', E.x, E.z, E.yaw)) { const q = this._clearNear(E.x, E.z, E.yaw, 'excavator'); if (q) E.place(t, q.x, q.z, q.yaw); }
      if (r) { for (const k of ['swing', 'boom', 'stick', 'curl']) E[k] = E[k + 'Goal'] = r[k] || 0; E.load = r.load || 0; }
      E.update(0);
    });
  }
  _saveExc() {
    const app = this.app, E = this.exc, r = this.recOf('excavator');
    const rec = { x: +E.x.toFixed(5), z: +E.z.toFixed(5), yaw: +Math.atan2(Math.sin(E.yaw), Math.cos(E.yaw)).toFixed(4), swing: +E.swingGoal.toFixed(3), boom: +E.boomGoal.toFixed(3), stick: +E.stickGoal.toFixed(3), curl: +E.curlGoal.toFixed(3), load: +E.load.toFixed(3) };
    if (r) app.objects.update(r.id, rec); else app.objects.add({ type: 'vehicle', kind: 'excavator', ...rec });
  }
  show(on) { if (on) this.ensure(); }

  down(p) {
    const app = this.app;
    if (this.state === 'drive') return false;   // (the finger turns the camera round the machine)
    if (!this.loader?.loaded) { this.ensure(); app.ui?.toast('Погрузчик заезжает на участок…'); return true; }
    if (!app.terrain.inside(p.x, p.z)) return false;
    if (this.state === 'idle' && app.crews?.rent(this.mode === 'area' || this.mode === 'haul' ? 'haul' : 'loader', () => {})) return true;
    if (this.mode === 'area') {
      if (this.state !== 'idle' || this.area) { app.ui?.toast(LANGX() ? 'The loader is at work in its area — wait till it is done' : 'Погрузчик работает в своей области — дождитесь, пока закончит'); return true; }
      this.rect = { a: [p.x, p.z], b: [p.x, p.z] }; this._rectDraw(); return true;
    }
    if (this.mode === 'haul') { this._haulAt(p); return true; }
    if (this.state === 'haul') return true;
    if (this.state === 'idle') {
      app.journal.begin('grade', { machine: 'loader' }, app.clock);
      this._design();
      this.out = houseOutside(app);
      this.start = { x: this.loader.x, z: this.loader.z, yaw: this.loader.yaw };
      this.state = 'work'; this.cutting = false; this.moved = 0; this._said = false;
      this.path = [];
      app.sfx.scrapeStart(); app.sfx.scrapeLevel(0.3);
    }
    this.finger = true;
    this._add(p);
    return true;
  }
  _add(p) {
    const q = this.path.at(-1);
    if (q && Math.hypot(p.x - q.x, p.z - q.z) < R(0.25)) return;
    if (this.out && this.out(p.x, p.z) !== true) return;   // (not into a house)
    this.path.push({ x: p.x, z: p.z });
  }
  move(p) {
    if (this.rect && p) { this.rect.b = [p.x, p.z]; this._rectDraw(); const w = Math.abs(this.rect.b[0] - this.rect.a[0]) * MODEL_SCALE, h = Math.abs(this.rect.b[1] - this.rect.a[1]) * MODEL_SCALE; this.app.ui?.showMeasure?.(`${w.toFixed(1)} × ${h.toFixed(1)} м = ${(w * h).toFixed(1)} м²`.replace(/\./g, LANGX() ? '.' : ',')); return; }
    if (this.state === 'work' && this.finger) this._add(p);
  }
  up() { this.finger = false; if (this.rect) { this.app.sfx?.play?.('cord'); const r = this.rect; this.rect = null; this.app.ui?.hideMeasure?.(); this._areaStart(r); } }
  interrupt() { this.finger = false; if (this.rect) { this.rect = null; this._rectDraw(); this.app.ui?.hideMeasure?.(); } }

  // ---- «Погрузчик в самосвал»: an area set out by a string on pegs; in it the loader cuts the heaps and
  // the bumps down to the level most of it lies at, fills the pits with that, and what is left over it
  // loads into the truck, bucket by bucket, till the area is level ----
  _design() {
    const app = this.app, g = this.grader;
    g.design(app.settings.gradeSlope ?? 1.5);
    const A = this.area;
    if (!A) return;
    const free0 = g.free;
    g.free = (i, x, z) => x > A.x0 && x < A.x1 && z > A.z0 && z < A.z1 && free0(i, x, z);
    g.target = () => A.base;
  }
  _rectDraw() {
    const app = this.app, r = this.rect || this.area;
    if (this._rectG) { app.scene.remove(this._rectG); this._rectG.traverse((o) => o.geometry?.dispose?.()); this._rectG = null; }
    if (!r) return;
    const [x0, x1, z0, z1] = r.a ? [Math.min(r.a[0], r.b[0]), Math.max(r.a[0], r.b[0]), Math.min(r.a[1], r.b[1]), Math.max(r.a[1], r.b[1])] : [r.x0, r.x1, r.z0, r.z1];
    if (x1 - x0 < R(0.2) || z1 - z0 < R(0.2)) return;
    const L = { poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], g: app.terrain.heightAt((x0 + x1) / 2, (z0 + z1) / 2), u: [1, 0] };
    const G = (this._rectG = new THREE.Group()); G.add(lawnLine(app, L), lawnPegs(app, L)); app.scene.add(G);
  }
  _areaStart(rc) {
    const app = this.app, t = app.terrain, L = this.loader;
    const x0 = Math.max(t.toWorldX(0), Math.min(rc.a[0], rc.b[0])), x1 = Math.min(t.toWorldX(t.rx), Math.max(rc.a[0], rc.b[0])), z0 = Math.max(t.toWorldZ(0), Math.min(rc.a[1], rc.b[1])), z1 = Math.min(t.toWorldZ(t.rz), Math.max(rc.a[1], rc.b[1]));
    if (x1 - x0 < R(1.5) || z1 - z0 < R(1.5)) { this._rectDraw(); app.ui?.toast(LANGX() ? 'Stretch the string wider — at least 1.5 × 1.5 m' : 'Растяните шнур шире — хотя бы 1,5 × 1,5 м'); return; }
    // (the level: the one most of the free ground in it lies at — ±25 mm round the commonest)
    this.area = { x0, x1, z0, z1, base: 0 };
    this.grader.design(app.settings.gradeSlope ?? 1.5);
    const free0 = this.grader.free, hs = [];
    for (let x = x0 + R(0.1); x < x1; x += R(0.2)) for (let z = z0 + R(0.1); z < z1; z += R(0.2)) { const i = t.index(x, z); if (free0(i, x, z)) hs.push(t.nat[i] + t.loose[i]); }
    if (!hs.length) { this.area = null; this._rectDraw(); app.ui?.toast(LANGX() ? 'No free ground in it — concrete or a house' : 'Здесь нет свободной земли — бетон или дом'); return; }
    hs.sort((a, b) => a - b);
    let best = 0, b0 = 0;
    for (let i = 0, j = 0; i < hs.length; i++) { while (hs[i] - hs[j] > R(0.05)) j++; if (i - j + 1 > best) best = i - j + 1, b0 = j; }
    this.area.base = best >= hs.length * 0.3 ? hs.slice(b0, b0 + best).reduce((a, v) => a + v, 0) / best : hs[hs.length >> 1];
    this._rectDraw();
    this._design();
    // the passes: side by side across the area, the bucket's width apart, all the same way (it backs to
    // the start of the next with its bucket up); each from just before the area to its far side
    const along = x1 - x0 >= z1 - z0, A0 = along ? x0 : z0, A1 = along ? x1 : z1, C0 = along ? z0 : x0, C1 = along ? z1 : x1;
    L.update(0); const e = L.edgeWorld(new THREE.Vector3()), off = (e.x - L.x) * Math.cos(L.yaw) - (e.z - L.z) * Math.sin(L.yaw), sp = L.bucketW * 0.85;
    const P = (a, c, cut) => (along ? { x: a, z: c, cut } : { x: c, z: a, cut });
    this.path = [];
    for (let c = C0 + L.bucketW * 0.45; c <= C1 - L.bucketW * 0.3 + 1e-9; c += sp) this.path.push(P(A0 - off - R(0.5), c, false), P(A1 - off, c, true));
    app.journal.begin('grade', { machine: 'loader' }, app.clock);
    this.out = houseOutside(app);
    this.start = { x: L.x, z: L.z, yaw: L.yaw };
    this.state = 'work'; this.cutting = false; this.moved = 0; this._said = false; this.finger = false;
    app.sfx.scrapeStart(); app.sfx.scrapeLevel(0.3);
    const w = (x1 - x0) * MODEL_SCALE, h = (z1 - z0) * MODEL_SCALE;
    app.ui?.toast(LANGX() ? `Area ${w.toFixed(1)} × ${h.toFixed(1)} m: the loader cuts the heaps and the bumps, fills the pits, then loads the rest into the truck` : `Область ${w.toFixed(1).replace('.', ',')} × ${h.toFixed(1).replace('.', ',')} м: погрузчик срезает кучи и бугры, засыпает ямы, остальное грузит в самосвал`);
    app.ui?.refresh();
  }
  // the highest place in the area over its level (a heap left) — null when it is level
  _areaNext() {
    const A = this.area, t = this.app.terrain, g = this.grader;
    if (!A) return null;
    let best = R(0.03), at = null;
    for (let x = A.x0 + R(0.1); x < A.x1; x += R(0.15)) for (let z = A.z0 + R(0.1); z < A.z1; z += R(0.15)) { const i = t.index(x, z); if (!g.free(i, x, z)) continue; const o = t.nat[i] + t.loose[i] - A.base; if (o > best) { best = o; at = { x, z }; } }
    return at && this._over(at.x, at.z, R(1.4)) > 0.03 ? at : null;
  }
  _areaDone(msg) {
    const app = this.app;
    this.area = null; this._rectDraw();
    app.ui?.toast(msg ?? (LANGX() ? 'The area is level: the heaps and the bumps cut, the pits filled, the rest taken away' : 'Область выровнена: кучи и бугры срезаны, ямы засыпаны, лишнее вывезено'));
    this._design();
  }

  // the bucket's arm set so its edge is at height y (bisection over the lift)
  _armFor(y, low = false) {   // (low: the bucket's lowest point, not its edge)
    const L = this.loader, e = new THREE.Vector3();
    let lo = -0.35, hi = 1.0;
    const keep = L.arm;
    for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; L.arm = m; L.update(0); if (low) L.lowWorld(e); else L.edgeWorld(e); if (e.y > y) hi = m; else lo = m; }
    L.arm = keep; L.update(0);
    return (lo + hi) / 2;
  }
  // one frame of driving towards (tx, tz): turns on the spot, then on; a house in the way stops it
  // → { step (model m), d (left to go), blocked }
  _drive(dt, tx, tz, slow = 1) {
    const app = this.app, t = app.terrain, L = this.loader;
    // (far off: round what stands in the way — the site's things, masonry, the other machines (the owner: they stop at them now);
    // the way found once for a goal, its corners driven one by one; the last 2 m straight at it, as before)
    { const D = Math.hypot(tx - L.x, tz - L.z), W = this._way;
      if (D > R(2.5)) {
        if (!W || Math.hypot(W.tx - tx, W.tz - tz) > R(0.3)) this._way = { tx, tz, pts: this._plan(L.x, L.z, tx, tz) };
        const pts = this._way.pts;
        while (pts?.length > 1 && Math.hypot(pts[0][0] - L.x, pts[0][1] - L.z) < R(0.5)) pts.shift();
        if (pts?.length > 1) { tx = pts[0][0]; tz = pts[0][1]; }
      } else this._way = null; }
    const dx = tx - L.x, dz = tz - L.z, d = Math.hypot(dx, dz);
    if (d < R(0.12)) return { step: 0, d, blocked: false };
    let err = Math.atan2(-dz, dx) - L.yaw;
    while (err > Math.PI) err -= Math.PI * 2; while (err < -Math.PI) err += Math.PI * 2;
    const yaw = L.yaw + Math.sign(err) * Math.min(Math.abs(err), TURN * dt);
    let step = Math.abs(err) < 0.6 ? Math.min(d, SPEED * slow * dt * (1 - Math.abs(err) / 0.6 * 0.7)) : 0;
    const fx = Math.cos(yaw), fz = -Math.sin(yaw), nx = L.x + fx * step, nz = L.z + fz * step;
    let blocked = false;
    if (step > 0 && !this._fits('loader', nx, nz, yaw)) { blocked = true; step = 0; }
    L.place(t, L.x + fx * step, L.z + fz * step, yaw);
    if (step) this._tracks('loader', step);
    return { step, d: d - step, blocked, fx, fz };
  }
  // a way for the loader from (x0, z0) to (x1, z1) round what stands on the plot: a grid of 0,4 m, a cell shut when something stands
  // within the loader's reach of it (its half-length 2 m and a margin), A* over it, then straightened where the line is clear.
  // → [[x, z]…] ending at the goal, or null (no way: driven straight, stopped by what is there — as before)
  _plan(x0, z0, x1, z1) {
    const t = this.app.terrain, c = R(0.4), nx = Math.ceil(2 * t.halfX / c) + 1, nz = Math.ceil(2 * t.halfZ / c) + 1, N = nx * nz;
    const X = (i) => -t.halfX + (i % nx) * c, Z = (i) => -t.halfZ + ((i / nx) | 0) * c, cellOf = (x, z) => Math.max(0, Math.min(nz - 1, Math.round((z + t.halfZ) / c))) * nx + Math.max(0, Math.min(nx - 1, Math.round((x + t.halfX) / c)));
    const others = [this.truck, this.exc].filter((m) => m?.loaded && m.root?.visible !== false);
    const ring = [[0, 0]]; for (let k = 0; k < 8; k++) ring.push([Math.cos(k * Math.PI / 4) * R(1.7), Math.sin(k * Math.PI / 4) * R(1.7)]);
    const shut = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const x = X(i), z = Z(i);
      if (!t.inside(x, z) || (this.out && this.out(x, z) !== true)) { shut[i] = 1; continue; }
      for (const [a, b] of ring) { const px = x + a, pz = z + b; if (t.inside(px, pz) && this._obstTop(px, pz) > -Infinity) { shut[i] = 1; break; } }
      if (!shut[i]) for (const m of others) if (Math.hypot(x - m.x, z - m.z) < R(3.6)) { shut[i] = 1; break; }
    }
    const s0 = cellOf(x0, z0), g = cellOf(x1, z1); shut[s0] = 0; shut[g] = 0;
    const cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), open = [[0, s0]]; cost[s0] = 0;
    const H = (i) => Math.hypot(X(i) - X(g), Z(i) - Z(g));
    let found = false, it = 0;
    while (open.length && it++ < 60000) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
      const [, i] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (i === g) { found = true; break; }
      const ix = i % nx, iz = (i / nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        const j = jz * nx + jx; if (shut[j]) continue;
        const nc = cost[i] + (dx && dz ? 1.4142 : 1) * c; if (nc >= cost[j]) continue;
        cost[j] = nc; from[j] = i; open.push([nc + H(j), j]);
      }
    }
    if (!found) return null;
    const cells = []; for (let i = g; i >= 0; i = from[i]) cells.unshift(i);
    // (straightened: from each corner on to the farthest one in a clear line)
    const clear = (a, b) => { const n = Math.ceil(Math.hypot(X(a) - X(b), Z(a) - Z(b)) / (c * 0.5)); for (let k = 0; k <= n; k++) { const q = cellOf(X(a) + (X(b) - X(a)) * k / n, Z(a) + (Z(b) - Z(a)) * k / n); if (shut[q]) return false; } return true; };
    const out = []; let k = 0;
    while (k < cells.length - 1) { let j = cells.length - 1; while (j > k + 1 && !clear(cells[k], cells[j])) j--; out.push([X(cells[j]), Z(cells[j])]); k = j; }
    out[out.length - 1] = [x1, z1];
    return out;
  }
  // turn on the spot to face (tx, tz) → true when it does
  _face(dt, tx, tz) {
    const L = this.loader;
    let err = Math.atan2(-(tz - L.z), tx - L.x) - L.yaw;
    while (err > Math.PI) err -= Math.PI * 2; while (err < -Math.PI) err += Math.PI * 2;
    L.place(this.app.terrain, L.x, L.z, L.yaw + Math.sign(err) * Math.min(Math.abs(err), TURN * dt));
    return Math.abs(err) < 0.03;
  }

  update(dt) { this._update(dt); this._nod(dt); this._rock(dt); (this.shove ||= new Shove(this)).update(dt); }
  // (380) a wheel over a brick lying flat: the machine rocks over it — up by atan(h / track) and down in ~0,35 s (the last frame's tilt
  // taken off first: a standing machine is not set again by its own placing)
  _rock(dt) {
    const K = this._roll; if (!K?.M?.root) return;
    const q = K.M.root.quaternion; if (K.q && K.after && q.equals(K.after)) q.multiply(K.q.clone().invert());   // (not set again since: our tilt off)
    K.t += dt; const T = 0.35;
    if (K.t >= T) { this._roll = null; return; }
    const a = K.amp * Math.sin(Math.PI * K.t / T); this._rollPeak = Math.max(this._rollPeak || 0, Math.abs(a));
    K.q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a); q.multiply(K.q); K.after = q.clone();
  }
  _update(dt) {
    // (the bucket's footprint is a wall only in a frame it went: a frame it was not worked, nothing is left standing there)
    if (this._footSet && !this._footNow) { this.app.terrain.setStopCells?.('excBucket', null); this._footSet = false; } this._footNow = false;
    if (!this.loader && this.rec) this.ensure();   // (a project with the loader on its plot)
    if (!this.truck && this.recOf('truck')) this.ensureTruck();
    if (!this.exc && this.recOf('excavator')) this.ensureExc();
    if (this.exc?.loaded && !(this.state === 'drive' && this.drv === 'excavator')) this.exc.update(dt);
    this._lumps(dt);   // (a lump of set concrete in a bucket, let go, in the truck — world/lumps.js)
    const L = this.loader;
    // (the truck with no loader on the plot — loaded by the excavator, by shovels — lives too)
    if (!L?.loaded) { if (this.truck?.loaded) { this.truck.update(dt); this._overTop(); } return; }
    let moved = 0;
    if (this.state === 'drive') this._driveStep(dt);
    else {
      if (this.state === 'work') moved = this._gradeStep(dt);
      else if (this.state === 'haul') moved = this._haulStep(dt);
      L.soil.material.setMix?.(this._mixW());
      L.update(dt, moved);
    }
    this.truck?.update(dt); this._overTop();
    this._life(dt);
  }
  // what an excavator tips lands in the truck's body (Truck.onLand, a frame's landing: f — share of a body, v — m/s, steel — on the bare
  // floor, p — world, src.rate — how fast it left the bucket, body/s): the realist, 2026-12-09 — the sound and the dust when it lands,
  // not when the bucket opens; a bucketful at once — a blow (a boom on the steel, a soft «whump» on sand), a dust skirt 1–2 m; let out
  // slowly — the hiss of the stream as loud as it flows, a little haze
  _onLand(e) {
    const app = this.app, sfx = app.sfx, now = app.clock || 0, P = (this.puffs ||= new Puffs(app.scene));
    const S = (this._landS ||= { last: -9, t0: -9, steel: false });
    const fresh = e.src?.id != null ? e.src.id !== S.id : now - S.last > 0.45; S.last = now; S.id = e.src?.id;
    const fast = e.src?.fast ?? (e.src?.rate || 0) > LAND.fast, at = e.p;
    if (fresh) { S.t0 = now; S.steel = e.steel; S.fast = fast; S.n = (S.n || 0) + 1;
      if (fast) {
        if (e.steel) { sfx.play('thud', { vol: 1, rate: 0.8, at, gap: 0 }); sfx.play('metal_hit', { vol: 0.3, rate: 0.65, at, gap: 0 }); sfx._after(0.1, () => sfx.play('sand_pour', { vol: 0.35, at, gap: 0 })); sfx.play('creak', { vol: 0.2, at, gap: 0 }); }
        else { sfx.play('soil_dump', { vol: 0.65, at, gap: 0 }); sfx.play('sand_pour', { vol: 0.3, at, gap: 0 }); sfx.play('creak', { vol: 0.12, at, gap: 0 }); }
        (this.landLog ||= []).push({ t: now, kind: ['sand', 'steel'][e.steel ? 1 : 0] });
        // (a skirt of dust running out from where it hit, then a veil rising and drifting: on the steel more — the grains bounce off it)
        const n = e.steel ? 14 : 9, sp = e.steel ? 1.7 : 1.3;
        for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + Math.random() * 0.4, c = Math.cos(a), sn = Math.sin(a);
          P.emit('sandring', at.clone().add(new THREE.Vector3(c * R(0.25), R(0.15), sn * R(0.25))), new THREE.Vector3(c * R(sp), 0, sn * R(sp)), e.steel ? 1 : 0.75); }
        for (let k = 0; k < (e.steel ? 4 : 3); k++) P.emit('sandveil', at.clone().add(new THREE.Vector3((Math.random() - 0.5) * R(0.6), R(0.3), (Math.random() - 0.5) * R(0.6))), new THREE.Vector3(R(0.4), 0, R(0.2)), 0.8);
      } else (this.landLog ||= []).push({ t: now, kind: 'pour' });
    }
    if (!fast) {
      // (the stream's hiss as loud as it flows; on the bare steel at first, a rattle of grains on metal)
      const r = (e.f / Math.max(e.dt || 1 / 30, 1e-3)) / LAND.fast, vol = Math.min(0.4, 0.15 + 0.25 * r);
      sfx.loop('exc-pour', 'sand_pour', vol, 0.95 + 0.1 * Math.random(), at, true);
      if (S.steel && now - S.t0 < 0.5) sfx.loop('exc-pour-steel', 'gravel_pour', 0.12, 1.1, at, true);
      if (Math.random() < 0.15) P.emit('sandveil', at.clone().add(new THREE.Vector3(0, R(0.1), 0)), new THREE.Vector3(R(0.2), 0, R(0.1)), 0.35);
    }
  }
  // the engines (their sound), the exhaust and the dust off the wheels — while the machines work
  _life(dt) {
    const app = this.app, L = this.loader, T = this.truck, cam = app.camera.position;
    const P = (this.puffs ||= new Puffs(app.scene));
    const wet = (app.terrainMat?.userData?.uniforms?.uWet?.value ?? 0) > 0.3;
    const one = (id, M, on, kind) => {
      const st = (this._mv ||= {})[id] ||= { x: M.x, z: M.z, sp: 0, ex: 0, du: 0 };
      const sp = Math.hypot(M.x - st.x, M.z - st.z) / Math.max(dt, 1e-3); st.x = M.x; st.z = M.z;
      st.sp += (sp - st.sp) * Math.min(1, dt * 5);
      const top = kind === 'loader' ? SPEED : R(4), [rx, ry] = this.stick?.r ?? [0, 0];
      const work = kind === 'loader' ? (rx || ry ? 0.35 : 0) + (this._drag || 0) * 0.3 + L.load * 0.1 : (T.tipGoal > T.tip + 0.01 ? 0.4 : 0);
      const rpm = on ? Math.min(1, 0.08 + 0.6 * Math.min(1, st.sp / top) + work) : 0;
      const loud = on && M.root.visible ? 1 / (1 + cam.distanceTo(M.root.position) / R(14)) : 0;
      app.sfx.engine(id, loud * 0.6, rpm);
      if (!on || !M.root.visible) return;
      // (the exhaust: a puff now and then idling, thick and dark pulling)
      st.ex += dt * (1.2 + 9 * rpm);
      while (st.ex >= 1) { st.ex -= 1; const p = M.root.localToWorld(kind === 'loader' ? new THREE.Vector3(R(-1.25), R(2.05), R(0.42)) : new THREE.Vector3(R(-0.3), R(0.35), R(-0.85))); P.emit('smoke', p, new THREE.Vector3(0, 0, 0), 0.5 + rpm); }
      // (the dust: off dry loose ground under the wheels, as fast as it goes)
      if (wet || st.sp < R(0.2)) return;
      st.du += dt * 6 * Math.min(1, st.sp / top);
      while (st.du >= 1) {
        st.du -= 1;
        const w = kind === 'loader' ? L.body.localToWorld(L.wheels[(Math.random() * 4) | 0].at.clone()) : T.root.localToWorld(new THREE.Vector3(T.wheels.length ? T.wheels[(Math.random() * T.wheels.length) | 0].g.position.x : 0, 0, (Math.random() < 0.5 ? -1 : 1) * R(0.75)));
        const t = app.terrain; if (!t.inside(w.x, w.z) || t.loose[t.index(w.x, w.z)] < R(0.005)) continue;
        w.y = t.heightAt(w.x, w.z) + R(0.1); P.emit('dust', w, new THREE.Vector3(0, 0, 0), 0.6 + 0.6 * Math.min(1, st.sp / top));
      }
    };
    if (L?.loaded) one('loader', L, this.state !== 'idle', 'loader');
    if (T?.loaded) one('truck', T, this.state === 'haul' || (this.state === 'drive' && this.drv === 'truck'), 'truck');
    // (the excavator: its engine as hard as the sticks work it, the hydraulics whining while a ram moves;
    // the truck backing up beeps)
    const E = this.exc, inE = this.state === 'drive' && this.drv === 'excavator';
    if (E?.loaded) {
      const [a, b] = this.stick?.l ?? [0, 0], [c, d] = this.stick?.r ?? [0, 0], work = inE ? Math.min(1, Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d)) : 0;
      const loud = inE ? 1 / (1 + cam.distanceTo(E.root.position) / R(14)) : 0;
      const bear = this._bearNow && performance.now() / 1000 - this._bearNow < 0.25;   // (bearing on concrete: the engine under load, +30 %)
      // (a full bucket lifted and swung: the engine under load, +3–5 dB and its note up — the realist, 2026-12-09)
      const heavy = (E.load || 0) > 0.3 && (d < -0.2 || Math.abs(a) > 0.2) ? 1.5 : 1;
      app.sfx.engine('excavator', loud * 0.6 * (bear ? 1.3 : heavy), bear ? 0.95 : Math.min(1, 0.15 + 0.7 * work + (heavy > 1 ? 0.08 : 0)));
      app.sfx.engine('hydraulic', inE && this.excMode !== 'drive' ? loud * 0.5 * work : 0);
    }
    if (T?.loaded) app.sfx.engine('backup', this.state === 'drive' && this.drv === 'truck' && this.v < -R(0.1) ? 0.35 : 0);
    this._flushPush();
    P.update(dt);
    (this.streams ||= new Streams(app.scene)).update(dt);
  }

  // ---- grading -------------------------------------------------------------------------------------
  _gradeStep(dt) {
    const app = this.app, t = app.terrain, g = this.grader, L = this.loader;
    let moved = 0;
    const tg = this.path[0];
    if (tg) {
      const r = this._drive(dt, tg.x, tg.z);
      if (r.blocked) { this.path.shift(); this.cutting = this.path[0]?.cut ?? this.cutting; if (!this._said) { this._said = true; app.ui?.toast('Дом на пути — погрузчик туда не едет, ведите в обход'); } }
      else if (r.d < R(0.15)) { this.path.shift(); this.cutting = this.path[0]?.cut ?? true; }
      moved = r.step;
      if (this.cutting && r.step > 0) {
        // (the edge along the way it moved: the cut and the fill under it, in short steps; a full
        // bucket goes on cutting — what does not go in is pushed on ahead of it, a windrow)
        const e = L.edgeWorld(new THREE.Vector3()), n = Math.max(1, Math.ceil(r.step / (t.cell * 0.7)));
        for (let k = n - 1; k >= 0; k--) g.blade(e.x - r.fx * r.step * k / n, e.z - r.fz * r.step * k / n, r.fx, r.fz, L.bucketW / 2);
        this.moved += r.step;
      }
    } else if (!this.finger) { this.finish(); return 0; }
    const e = L.edgeWorld(new THREE.Vector3());
    L.armGoal = this.cutting ? this._armFor(g.target(e.x, e.z)) : 0.25;
    L.tiltGoal = this.cutting ? 0 : 0.35;
    L.load = Math.min(1, g.load / this.cap);
    app.sfx.scrapeLevel(0.25 + 0.4 * L.load);
    return moved;
  }

  // the pass is over: what is left in the bucket a heap there, the loader's place recorded, committed
  finish() {
    const app = this.app, L = this.loader, t = app.terrain;
    if (this.state === 'drive') { this.exit(); return; }
    if (this.state === 'haul') { this._haulEnd(); return; }
    if (this.state !== 'work') return;
    this.state = 'idle'; this.path = []; this.finger = false;
    app.sfx.scrapeStop();
    const e = L.edgeWorld(new THREE.Vector3()), fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw);
    this.grader.drop(e.x, e.z, fx, fz, L.bucketW / 2);
    for (let i = 0; i < 40000 && t.active; i++) t.relax(1);
    L.load = 0; L.armGoal = 0.25; L.tiltGoal = 0.35;
    this._savePose();
    app.journal.commit(app.clock);
    if (this.area) {
      // (the passes done: what is left over the level — the heap at the end of each pass — into the truck)
      const nx = this._areaNext();
      if (nx) { app.ui?.toast(LANGX() ? 'Level, the pits filled; what is left over goes into the truck' : 'Выровнено, ямы засыпаны; лишнее — в самосвал'); this._haulAt(nx); if (this.state !== 'haul') this._areaDone(); }
      else this._areaDone();
      app.ui?.refresh(); return;
    }
    app.ui?.toast(this.moved > R(0.5) ? 'Погрузчик выровнял полосу по проектной отметке — бугры срезаны, ямы засыпаны, уклон от дома' : 'Погрузчик на месте — ведите пальцем по участку, где ровнять');
    app.ui?.refresh();
  }
  _savePose() {
    const app = this.app, L = this.loader, pose = { x: +L.x.toFixed(5), z: +L.z.toFixed(5), yaw: +Math.atan2(Math.sin(L.yaw), Math.cos(L.yaw)).toFixed(4) }, r = this.rec;
    if (r) app.objects.update(r.id, pose); else app.objects.add({ type: 'vehicle', kind: 'loader', ...pose });
  }
  _saveTruck(patch) {
    const app = this.app, T = this.truck, r = this.recOf('truck');
    const rec = { x: +T.x.toFixed(5), z: +T.z.toFixed(5), yaw: +T.yaw.toFixed(4), load: +T.load.toFixed(4), mix: T.mixW().map((v) => +v.toFixed(3)), ...patch };
    if (r) app.objects.update(r.id, rec); else app.objects.add({ type: 'vehicle', kind: 'truck', hauled: 0, ...rec });
  }

  // ---- loading the truck -----------------------------------------------------------------------
  // what stands over the level round a point, real m³
  _over(x, z, r) {
    const t = this.app.terrain, g = this.grader, n = Math.ceil(r / t.cell), cx = t.toCellX(x), cz = t.toCellZ(z);
    let v = 0;
    for (let iz = Math.max(0, Math.floor(cz - n)); iz <= Math.min(t.rz, Math.ceil(cz + n)); iz += 2) for (let ix = Math.max(0, Math.floor(cx - n)); ix <= Math.min(t.rx, Math.ceil(cx + n)); ix += 2) {
      if (Math.hypot(ix - cx, iz - cz) > n) continue;
      const i = iz * t.nx + ix, px = t.toWorldX(ix), pz = t.toWorldZ(iz);
      if (!g.free(i, px, pz)) continue;
      const o = t.nat[i] + t.loose[i] - g.target(px, pz); if (o > 0) v += o * 4;
    }
    return v * t.cellArea * MODEL_SCALE ** 3;
  }
  // the top of what stands over the level round a point (the next bucketful is taken there)
  _peak(x, z, r) {
    const t = this.app.terrain, g = this.grader, n = Math.ceil(r / t.cell), cx = t.toCellX(x), cz = t.toCellZ(z);
    let best = 0, bx = x, bz = z;
    for (let iz = Math.max(0, Math.floor(cz - n)); iz <= Math.min(t.rz, Math.ceil(cz + n)); iz += 2) for (let ix = Math.max(0, Math.floor(cx - n)); ix <= Math.min(t.rx, Math.ceil(cx + n)); ix += 2) {
      if (Math.hypot(ix - cx, iz - cz) > n) continue;
      const i = iz * t.nx + ix, px = t.toWorldX(ix), pz = t.toWorldZ(iz);
      if (!g.free(i, px, pz)) continue;
      const o = t.nat[i] + t.loose[i] - g.target(px, pz); if (o > best) best = o, bx = px, bz = pz;
    }
    return { x: bx, z: bz };
  }
  // where the truck stands for a heap: along the edge of the plot nearest to it, clear of houses
  _parkFor(p) {
    const t = this.app.terrain, hx = t.toWorldX(t.rx), hz = t.toWorldZ(t.rz), m = R(1.5), e = R(this.app.backdrop.onStreet ? 3.8 : 3);
    const cl = (v, h) => Math.max(-h + e, Math.min(h - e, v));
    const edges = [
      { at: (s) => ({ x: s, z: -hz + m }), s0: cl(p.x, hx), h: hx, yaw: 0 },
      { at: (s) => ({ x: s, z: hz - m }), s0: cl(p.x, hx), h: hx, yaw: Math.PI },
      { at: (s) => ({ x: -hx + m, z: s }), s0: cl(p.z, hz), h: hz, yaw: -Math.PI / 2 },
      { at: (s) => ({ x: hx - m, z: s }), s0: cl(p.z, hz), h: hz, yaw: Math.PI / 2 },
    ];
    // (on a street: in only from the road — along the front, or straight in along a side fence; never at the back)
    if (this.app.backdrop.onStreet) { edges.splice(1, 1); edges[2].yaw = -Math.PI / 2; }
    // (each edge: the place nearest the heap, else along the edge either way, half a metre a step,
    // till the truck's whole outline is clear of the houses and the walls)
    const cands = [];
    for (const E of edges) for (let k = 0; k < 80; k++) {
      const sv = E.s0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * R(0.5);
      if (Math.abs(sv) > E.h - e) continue;
      const c = E.at(sv);
      if (this._fits('truck', c.x, c.z, E.yaw)) { cands.push({ ...c, yaw: E.yaw }); break; }
    }
    cands.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    return cands[0] || null;
  }
  _haulAt(p) {
    const app = this.app;
    if (this.state === 'work') return;
    this._design();
    this.out = houseOutside(app);
    if (this._over(p.x, p.z, R(1.4)) < 0.05) { app.ui?.toast('Здесь нечего вывозить: земля не выше проектной отметки — коснитесь кучи'); return; }
    this.heap = { x: p.x, z: p.z }; this.empty = 0;
    if (this.state === 'haul') { app.ui?.toast('Следующая куча — погрузчик возьмётся за неё'); return; }
    this.state = 'haul'; this.phase = 'truck'; this.wait = 0;
    app.ui?.refresh();
    this.ensureTruck().then(() => {
      const T = this.truck, r = this.recOf('truck');
      if (r && !r.away && T.root.visible && this.state === 'haul') { this.park = { x: T.x, z: T.z, yaw: T.yaw }; this._sideOf(); this.phase = 'toHeap'; return; }
      const pk = this._parkFor(p);
      if (!pk) { app.ui?.toast('Самосвалу негде встать у края участка'); this.state = 'idle'; return; }
      this.park = pk; this._arrive();
    });
  }
  // the side of the truck the loader comes to: towards the middle of the plot
  _sideOf() {
    const T = this.truck, c = Math.cos(T.yaw), s = Math.sin(T.yaw), a = [s, c], b = [-s, -c];   // (the two sides: the truck's local ±z)
    this.side = Math.hypot(T.x + a[0], T.z + a[1]) < Math.hypot(T.x + b[0], T.z + b[1]) ? a : b;
  }
  _arrive() {
    const T = this.truck, pk = this.park;
    T.load = 0; T.root.visible = true;
    this.drive = this._route(pk, true);
    this.phase = 'arrive';
    this.app.ui?.toast('Самосвал заезжает на участок');
  }
  // the truck's way in to its place (or out of it): a curve from off the plot, beside it, turning in
  // along the edge — and out the same way on ahead, off the plot
  _route(pk, come) {
    const fx = Math.cos(pk.yaw), fz = -Math.sin(pk.yaw), sx = Math.sin(pk.yaw), sz = Math.cos(pk.yaw);
    const o = Math.sign(pk.x * sx + pk.z * sz) || 1, nx = sx * o, nz = sz * o;   // (out of the plot)
    const P = (a, b) => [pk.x + fx * R(a) + nx * R(b), pk.z + fz * R(a) + nz * R(b)];
    if (this.app.backdrop.onStreet) {   // (from its lane in along the front and on; along a side fence: it turns in off the road, and backs out)
      const lane = ROAD_LANE / MODEL_SCALE, l = (pk.z - lane) * MODEL_SCALE, s = Math.sign(pk.x) || 1;
      if (Math.abs(fx) > 0.5) return { pts: come ? [P(-26, l), P(-12, l), P(-7, 0), P(0, 0)] : [P(0, 0), P(7, 0), P(12, l), P(26, l)], t: 0, dur: 7, in: come };
      return { pts: [[pk.x - s * R(12), lane], [pk.x, lane], [pk.x, lane - R(1)], [pk.x, pk.z]], t: 0, dur: 7, in: come, back: !come };
    }
    const pts = come ? [P(-16, 14), P(-9, 6), P(-5, 0), P(0, 0)] : [P(0, 0), P(5, 0), P(9, 6), P(18, 16)];
    return { pts, t: 0, dur: 6, in: come };
  }
  _along(D, e) {
    if (D.back) e = 1 - e;   // (backing out the way it came)
    const [a, b, c, d] = D.pts, u = 1 - e;
    const B = (i) => u * u * u * a[i] + 3 * u * u * e * b[i] + 3 * u * e * e * c[i] + e * e * e * d[i];
    const dB = (i) => 3 * u * u * (b[i] - a[i]) + 6 * u * e * (c[i] - b[i]) + 3 * e * e * (d[i] - c[i]);
    return [B(0), B(1), Math.atan2(-dB(1), dB(0))];
  }
  _haulStep(dt) {
    const app = this.app, t = app.terrain, g = this.grader, L = this.loader, T = this.truck;
    const ph = this.phase;
    let moved = 0;
    const bucket = (arm, tilt) => { L.armGoal = arm; L.tiltGoal = tilt; };
    if (ph === 'truck') { bucket(0.25, 0.35); return 0; }
    if (ph === 'arrive' || ph === 'leave') {
      const D = this.drive; D.t = Math.min(D.dur, D.t + dt); const k = D.t / D.dur, e = D.in ? 1 - (1 - k) ** 2 : k * k;   // (slowing as it comes in, gathering speed going)
      const [x, z, yaw] = this._along(D, e); T.place(t, x, z, yaw);
      if (D.t >= D.dur) {
        if (ph === 'arrive') { this._sideOf(); if (!app.journal.pending) app.journal.act('truck-in', {}, app.clock, () => this._saveTruck({ away: false })); this.phase = this.heap ? 'toHeap' : 'idle'; }
        else {
          // (away on the road: it tips at the tip, out of sight, and comes back empty a little later)
          const r = this.recOf('truck'), got = T.load * TRUCK_LOAD, total = (r?.hauled || 0) + got;
          app.journal.act('truck-out', {}, app.clock, () => { this._saveTruck({ load: 0, hauled: +total.toFixed(3), away: true }); for (const l of app.objects.all('lump')) if (l.at === 'truck') app.objects.remove(l.id); });
          this.got = T.load;
          app.ui?.toast(`Самосвал вывез ${got.toFixed(1).replace('.', ',')} м³ — всего вывезено ${total.toFixed(1).replace('.', ',')} м³`);
          this.wait = 6; this.phase = 'away';
        }
      }
      bucket(0.25, 0.35);
      return 0;
    }
    if (ph === 'away') {
      this.wait -= dt;
      T.root.visible = false; T.load = 0; T.tip = T.tipGoal = 0;
      if (this.wait <= 0) this._arrive();
      bucket(0.25, 0.35); return 0;
    }
    if (ph === 'idle' || !this.heap) { this._haulEnd(); return 0; }
    const H = this.heap;
    if (ph === 'toHeap') {
      // (it comes at the heap from the side away from nothing in particular: straight from where it is)
      // (the way in: straight from where it is when it picks the spot — or, when that way was found
      // shut, from another side; kept till the next bucketful)
      if (!this.aim) {
        this.aim = this._peak(H.x, H.z, R(1.6));
        let dx = this.aim.x - L.x, dz = this.aim.z - L.z, d = Math.hypot(dx, dz);
        if (d < R(0.5)) { dx = Math.cos(L.yaw); dz = -Math.sin(L.yaw); d = 1; }
        const rot = this.side2 || 0;
        this.into = [(dx * Math.cos(rot) - dz * Math.sin(rot)) / d, (dx * Math.sin(rot) + dz * Math.cos(rot)) / d];
      }
      const A = this.aim;
      const ax = A.x - this.into[0] * R(2.6), az = A.z - this.into[1] * R(2.6);
      const r = this._drive(dt, ax, az); moved = r.step;
      if (r.blocked) {
        if ((this.tries = (this.tries || 0) + 1) <= 5) { this.side2 = (this.side2 || 0) + 1.1; this.aim = null; return 0; }
        app.ui?.toast(this._over(H.x, H.z, R(1.4)) < 0.3 ? 'Куча вывезена — остатки разровняйте ковшом' : 'К куче погрузчику не подъехать — мешает самосвал, дом или стена'); this._haulEnd(); return 0;
      }
      if (r.d < R(0.2)) { this.phase = 'push'; app.journal.begin('haul', { machine: 'loader' }, app.clock); app.sfx.scrapeStart(); }
      bucket(0.25, 0.35);
    } else if (ph === 'push') {
      // the bucket on the level, into the heap till it is full
      const e = L.edgeWorld(new THREE.Vector3());
      bucket(this._armFor(g.target(e.x, e.z)), 0);
      const r = this._drive(dt, this.aim.x + this.into[0] * R(0.8), this.aim.z + this.into[1] * R(0.8), 0.5); moved = r.step;
      if (r.step > 0) { const n = Math.max(1, Math.ceil(r.step / (t.cell * 0.7))); for (let k = n - 1; k >= 0; k--) g.blade(e.x - r.fx * r.step * k / n, e.z - r.fz * r.step * k / n, r.fx, r.fz, L.bucketW / 2, this.cap); }
      L.load = Math.min(1, g.load / this.cap);
      app.sfx.scrapeLevel(0.3 + 0.4 * L.load);
      if (r.blocked && g.load < this.cap * 0.1 && (this.tries = (this.tries || 0) + 1) <= 5) {
        // (shut in at once — the truck, a wall: back out and come at it from another side)
        app.journal.cancel(); app.sfx.scrapeStop(); this.side2 = (this.side2 || 0) + 1.1; this.aim = null; this.phase = 'backoff'; this.backD = R(1.2);
      } else if (g.load >= this.cap * 0.97 || r.d < R(0.2) || r.blocked) { this.phase = 'curl'; this.wait = 0.7; app.sfx.scrapeStop(); if (g.load >= this.cap * 0.3) this.tries = 0; }
    } else if (ph === 'curl') {
      bucket(0.3, 0.55); this.wait -= dt;
      if (this.wait <= 0) this.phase = T?.root.visible && this.truck.loaded ? 'toTruck' : 'hold';
    } else if (ph === 'hold') {
      // (the truck is away: the loader waits with its bucket full)
      bucket(0.3, 0.55); if (T?.root.visible && this.phase !== 'arrive' && this.drive?.t >= this.drive?.dur) this.phase = 'toTruck';
    } else if (ph === 'toTruck') {
      const c = T.bedCentre(new THREE.Vector3()), off = T.width / 2 + R(1.4), ax = c.x + this.side[0] * off, az = c.z + this.side[1] * off;
      const r = this._drive(dt, ax, az); moved = r.step;
      if (r.d < R(0.2) || r.blocked) this.phase = 'faceTruck';
      bucket(0.3, 0.55);
    } else if (ph === 'faceTruck') {
      const c = T.bedCentre(new THREE.Vector3());
      if (this._face(dt, c.x, c.z)) { this.phase = 'lift'; this.wait = 1.4; }
      bucket(0.3, 0.55);
    } else if (ph === 'lift') {
      this._dumpV = null;
      bucket(0.95, 0.5); this.wait -= dt;
      // (raised: it creeps on until the bucket's lip is over the middle of the body — the load lands
      // in the middle, not against the near side)
      if (L.lowWorld(new THREE.Vector3()).y > T.y + T.bodyBox.max.y + R(0.1)) {
        const c = T.bedCentre(new THREE.Vector3()), e = L.edgeWorld(new THREE.Vector3()), q = T.root.worldToLocal(e.clone()), bb = T.bodyBox;
        const off = q.z - (bb.min.z + bb.max.z) / 2, far = Math.abs(off) > R(0.12) && Math.sign(off) === Math.sign(T.root.worldToLocal(new THREE.Vector3(L.x, c.y, L.z)).z - (bb.min.z + bb.max.z) / 2);
        if (far && (this.creep = (this.creep || 0) + dt) < 5) { const r = this._drive(dt, c.x, c.z, 0.45); moved = r.step; if (r.blocked) this.creep = 9; this.wait = Math.max(this.wait, 0.05); }
      }
      if (this.wait <= 0) { this.phase = 'dump'; this.wait = 1.0; this.creep = 0; }
    } else if (ph === 'dump') {
      bucket(0.95, -0.9); this.wait -= dt;
      // (where it lands: the operator shakes the bucket over the body as it empties, the load leaves it
      // sliding on forward — along the body's middle, not against its near side)
      const landAt = () => { const q = T.root.worldToLocal(L.edgeWorld(new THREE.Vector3()).add(new THREE.Vector3(Math.cos(L.yaw) * R(0.35), 0, -Math.sin(L.yaw) * R(0.35)))), bb = T.bodyBox, mz = (bb.min.z + bb.max.z) / 2; q.z = mz + (q.z - mz) * 0.2; return T.root.localToWorld(q); };
      if (!this._dumpV) {
        // (as much as the body takes; the rest runs over its side)
        const v = g.realVolume(), into = Math.min(v, Math.max(0, (1 - T.load) * TRUCK_LOAD));
        T.addMix(this._mixW(), into / TRUCK_LOAD);
        this._dumpV = { v, into, done: 0, col: this._mix().clone() };
        app.sfx.play(into > 0 ? 'dump_truck' : 'soil_dump', { at: L.root.position });
      }
      const D = this._dumpV;
      L.load = Math.max(0, L.load - dt * 1.4);
      if (L.tilt < -0.3 && D.done < D.into) {
        // (it runs into the body as the bucket tips: a stream off the lip, the heap growing under it)
        const e = L.edgeWorld(new THREE.Vector3()), fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), r = Math.random, hw = L.bucketW / 2, land = landAt();
        const dv = Math.min(D.into - D.done, D.into * dt * 1.6); D.done += dv;
        T.pourLine(new THREE.Vector3(land.x, Math.max(land.y, e.y), land.z), new THREE.Vector3(Math.sin(L.yaw), 0, Math.cos(L.yaw)), hw, dv / TRUCK_LOAD);   // (from the lip's height: it heaps when it has fallen)
        const ly = land.clone(); ly.y = Math.max(T.surfaceAt(land), e.y - R(2));
        (this.streams ||= new Streams(app.scene)).set(1, e, ly, hw * 1.7, D.col, 1, new THREE.Vector3(-fz, 0, fx));
        const mw = this._mixW(), nb = Math.round(6 * (1 + 5 * mw[1])); for (let j = 0; j < nb; j++) { const w = (r() * 2 - 1) * hw * 0.9; let m = 0, u = r(); for (let q = 0; q < 5; q++) { u -= mw[q]; if (u <= 0) { m = q; break; } } app.particles.emit(new THREE.Vector3(e.x + fz * w, e.y, e.z - fx * w), new THREE.Vector3(fx * R(0.4) * r(), -R(0.3) * r(), fz * R(0.4) * r()), 0, crumbR(m), 0, 0, m); }
      }
      if (this.wait <= 0) {
        // the bucketful is in the body: one action — the heap lower, the truck fuller
        const { v, into } = D; this.aim = null; this.empty = v < 0.03 ? this.empty + 1 : 0;
        if (D.done < into) T.pourLine(landAt(), new THREE.Vector3(Math.sin(L.yaw), 0, Math.cos(L.yaw)), L.bucketW / 2, (into - D.done) / TRUCK_LOAD);
        const k = v > 0 ? 1 - into / v : 0;
        if (k > 0) { const sp = this._overSide(L.edgeWorld(new THREE.Vector3())); for (const m of [0, 1, 2, 3]) if (g.carry[m] > 0) t.deposit(sp.x, sp.z, g.carry[m] * k * t.cellArea, R(0.5), 0, m); }
        g.carry.fill(0); L.load = 0; this._dumpV = null;
        this._savePose(); this._saveTruck({ away: false });
        app.journal.commit(app.clock);
        this.phase = 'lower'; this.wait = 1.0;
      }
    } else if (ph === 'lower') {
      bucket(0.25, 0.35); this.wait -= dt;
      if (this.wait <= 0) {
        if (T.load >= 0.9) {
          this.drive = this._route({ x: T.x, z: T.z, yaw: T.yaw }, false);
          this.phase = 'leave';
          app.ui?.toast('Самосвал полный — уезжает, вернётся пустым');
        }
        const nx = (this._over(H.x, H.z, R(1.4)) < 0.03 || this.empty >= 3) && this.area ? this._areaNext() : null;
        if (nx) { this.heap = nx; this.empty = 0; this.aim = null; if (this.phase !== 'leave') { this.phase = 'backoff'; this.backD = R(1.6); } }
        else if (this._over(H.x, H.z, R(1.4)) < 0.03 || this.empty >= 3) { if (this.area) this._areaDone(); else app.ui?.toast('Куча вывезена до проектной отметки'); this.heap = null; if (this.phase !== 'leave') this._haulEnd(); }
        else if (this.phase !== 'leave') { this.phase = 'backoff'; this.backD = R(1.6); }
      }
    } else if (ph === 'backoff') {
      // (back off from the truck's side before turning to the heap — its bucket clear of the body)
      bucket(0.25, 0.35);
      const st = Math.min(SPEED * 0.7 * dt, this.backD), fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), nx = L.x - fx * st, nz = L.z - fz * st;
      if (st > 0 && this._fits('loader', nx, nz, L.yaw, true)) { L.place(t, nx, nz, L.yaw); moved = -st; this.backD -= st; } else this.backD = 0;
      if (this.backD <= 1e-6) this.phase = this.heap ? 'toHeap' : 'idle';
    }
    return moved;
  }
  _haulEnd() {
    const app = this.app;
    if (app.journal.pending?.type === 'haul') app.journal.cancel();
    this.grader.carry.fill(0); if (this.loader) { this.loader.load = 0; this.loader.armGoal = 0.25; this.loader.tiltGoal = 0.35; }
    if (this.phase === 'leave' || this.phase === 'away' || this.phase === 'arrive') { this.heap = null; return; }   // (the truck finishes its trip)
    this.state = 'idle'; this.phase = null; this.heap = null;
    if (this.area) this._areaDone();
    app.sfx.scrapeStop();
    app.ui?.refresh();
  }

  // ---- driving by hand ------------------------------------------------------------------------------
  // the left stick drives, the right one works the bucket (the loader) or the body (the truck); the
  // camera rides behind. What it does is one action from the sticks touched till they are let go.
  enter(kind) {
    const app = this.app;
    if (this.state !== 'idle') return;
    if (app.crews?.rent(kind, () => this.enter(kind))) return;
    Promise.all([this.ensure(), kind === 'truck' ? this.ensureTruck() : null, kind === 'excavator' ? this.ensureExc() : null, this.recOf('truck') ? this.ensureTruck() : null]).then(() => {
      if (this.state !== 'idle') return;
      this.out = houseOutside(app);
      this._design();
      if (kind === 'truck') {
        const T = this.truck, r = this.recOf('truck');
        if (!r || r.away || !T.root.visible) {
          const L = this.loader, pk = this._parkFor({ x: L.x, z: L.z });
          if (!pk) { app.ui?.toast('Самосвалу негде встать у края участка'); return; }
          T.tip = T.tipGoal = 0; T.load = r?.away ? 0 : T.load; T.place(app.terrain, pk.x, pk.z, pk.yaw); T.root.visible = true;
          app.journal.act('truck-in', {}, app.clock, () => this._saveTruck({ away: false }));
        }
      }
      // (a machine left in a wall — a project from before the walls were looked at — is moved out to
      // the nearest clear place first, else it could not move at all)
      const M = kind === 'truck' ? this.truck : kind === 'excavator' ? this.exc : this.loader;
      if (kind !== 'excavator' && !this._fits(kind, M.x, M.z, M.yaw)) {
        const q = kind === 'truck' ? this._parkFor({ x: M.x, z: M.z }) : this._clearNear(M.x, M.z, M.yaw);
        if (q) app.journal.act('move-out', {}, app.clock, () => { M.place(app.terrain, q.x, q.z, q.yaw); if (kind === 'truck') this._saveTruck({}); else this._savePose(); });
      }
      this.state = 'drive'; this.drv = kind; this.stick = { l: [0, 0], r: [0, 0] };
      this.v = 0; this.camOff = 0; this._camYaw = null; this.idleT = 0; this.holdY = null; this.holdRel = null; this.armSet = null; this.view ??= 'cab';   // (from the cab's front: the bucket and the arms below, the way ahead)
      if (kind === 'loader') { this.loader.armGoal = 0; this.loader.tiltGoal = 0; }
      if (kind === 'excavator') { this.excMode = 'dig'; this.view = 'back'; }
      if (kind === 'truck') this._exitSigns(true);
      app.rig.goal.dist = R(kind === 'truck' ? 14 : 10); app.rig.goal.pitch = 0.5;
      app.sfx.play('car_door', { vol: 0.8 });
      app.sfx.scrapeStart('screed'); app.sfx.scrapeLevel(0);   // (silent until the bucket works the ground: it scraped all the time, over the diesel — the owner)
      app.ui?.toast(kind === 'excavator' ? 'Вы в экскаваторе. Копание: левый джойстик — поворот башни и рукоять, правый — стрела и ковш. Кнопка «Ход» — ехать на гусеницах' : kind === 'truck' ? 'Вы в самосвале: левый джойстик — газ и руль, правый вверх/вниз — кузов. Вывоз грунта — выезжайте за край участка (стрелка «Вывоз»)' : 'Вы в погрузчике: левый джойстик — езда, правый: вверх/вниз — стрела, влево/вправо — ковш');
      app.ui?.refresh();
    });
  }
  exit() {
    const app = this.app;
    if (this.state !== 'drive') return;
    this._commitDrive();
    this.state = 'idle'; this.stick = { l: [0, 0], r: [0, 0] };
    app.terrain.setStopCells?.('excBucket', null); this._footSet = false;   // (the bucket's footprint: no wall left behind)
    this._cabInside?.(false); this._loaderCab?.(false);   // (the cab from inside: off with the driver)
    app.sfx.scrapeStop(); app.sfx.play('car_door', { vol: 0.8 });
    if (app.rig.shakeKeep != null) { app.rig.shake = app.rig.shakeKeep; app.rig.shakeKeep = null; }
    this._fov(null); this._mirrors(null); this._exitSigns(false);
    app.rig.goal.dist = R(16); app.rig.goal.pitch = 0.6;
    app.ui?.refresh();
  }
  // the rear-view mirrors, in the cab: the truck's two by its doors, the loader's one over the
  // windscreen (looking back over the cab) — M the machine, f its forward; null: none
  // the cab from inside: made once (with the excavator), hung on its house at the seat; on — the model's own cab parts hidden
  _cabInside(on) {
    const E = this.exc; if (!E?.house) return;
    if (!this.cab && !on) return;   // (the cab and its driver loaded only when first looked out of)
    if (!this.cab) { this.cab = new Cab(this.app); this.cab.group.position.set(0.62, 1.2, 0.5); this.cab.group.scale.setScalar(1 / 0.8); E.house.add(this.cab.group);   // (the house's units are the model's metres at 0,8: 1 m = 1,25 of them)
      // (the model's cab: its parts inside the cab's box on the house — shown again when off)
      const inv = new THREE.Matrix4(); E.root.updateMatrixWorld(true); inv.copy(E.house.matrixWorld).invert(); this._cabParts = []; this._cabMats = new Set();
      // (and the rest of the house — its deck, the shell's faces — cut away inside the cab's box: the planes face out, a point inside all
      // six is not drawn; set on its materials only while in the cab)
      this._clip = Array.from({ length: 6 }, () => new THREE.Plane());
      E.house.traverse((o) => { if (!o.isMesh) return; for (let p = o; p && p !== E.house; p = p.parent) if (p === E.boomP || p === this.cab.group) return;
        for (const m of [o.material].flat()) if (m) this._cabMats.add(m);
        // (more than half its points inside the cab's box: a part of the cab — its frame, glass, seat, levers)
        const pa = o.geometry.attributes.position, m = inv.clone().multiply(o.matrixWorld), v = new THREE.Vector3(); let n = 0, k = 0;
        for (let i = 0; i < pa.count; i += 3) { v.fromBufferAttribute(pa, i).applyMatrix4(m); n++; if (v.x > 0.12 && v.x < 1.3 && v.y > 0.66 && v.y < 1.75 && v.z > -0.35 && v.z < 1.3) k++; }
        if (n && k / n > 0.5) this._cabParts.push(o); });
      // (and the undercarriage: the tracks' top stands up into the cab's box, over its floor — the owner saw them through the floor)
      E.root.traverse((o) => { if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (p === E.house) return; for (const m of [o.material].flat()) if (m) this._cabMats.add(m); }); }
    if (on) this._cabClip(this.cab, CAB_BOX, this._clip);
    if (this._cabOn === on) return; this._cabOn = on;
    this.cab.group.visible = on; for (const o of this._cabParts) o.visible = !on;
    // (the model's light flat covers by the boom's foot read as cardboard from the seat: the machine's yellow there — the realist)
    E.house.traverse((o) => { if (!o.isMesh || !/^house_(6|18)$/.test(o.name)) return; const m = o.material; if (!m?.color) return; m.userData.c0 ??= m.color.clone(); if (on) m.color.copy(m.userData.c0).multiply(new THREE.Color(0.95, 0.68, 0.22)); else m.color.copy(m.userData.c0); });
    this.app.renderer.localClippingEnabled = on || this.app.renderer.localClippingEnabled;
    for (const m of this._cabMats) { m.clippingPlanes = on ? this._clip : null; m.clipIntersection = on; m.needsUpdate = true; }
    if (!on) { this._lookSet = null; const c = this.app.camera; if (this._near0 != null) { c.near = this._near0; this._near0 = null; c.updateProjectionMatrix(); } }
  }
  // the cab's box (its own metres, a little inside its walls) in the world now, as six planes facing out
  // the skid steer's cab from inside (the owner, 2026-11-27, a photo from one): made once, hung on the loader at the seat; on — the model's
  // own cab (its body is one mesh: cut away inside the cab's box, its side covers and back glass with it) not drawn
  _loaderCab(on) {
    const L = this.loader; if (!L?.loaded) return;
    if (!this.lcab && !on) return;
    if (!this.lcab) {
      const c = (this.lcab = new Cab(this.app, 'skid')); c.group.position.set(R(SKID_EYE[0]), R(SKID_EYE[1]), 0); c.group.rotation.y = Math.PI / 2; c.group.scale.setScalar(R(1)); L.root.add(c.group);
      this._lclip = Array.from({ length: 6 }, () => new THREE.Plane()); this._lcabMats = new Set();
      L.root.traverse((o) => { if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (p === c.group || p === L.armP) return; for (const m of [o.material].flat()) if (m && /body|window|roof_light/.test(m.name || '')) this._lcabMats.add(m); });
    }
    if (on) this._cabClip(this.lcab, SKID_BOX, this._lclip);
    if (this._lcabOn === on) return; this._lcabOn = on;
    this.lcab.group.visible = on;
    this.app.renderer.localClippingEnabled = on || this.app.renderer.localClippingEnabled;
    for (const m of this._lcabMats) { m.clippingPlanes = on ? this._lclip : null; m.clipIntersection = on; m.needsUpdate = true; }
    if (!on) { this._lookSet = null; const cm = this.app.camera; if (this._near0 != null) { cm.near = this._near0; this._near0 = null; cm.updateProjectionMatrix(); } }
  }
  _cabClip(cab, b, clip) {
    const G = cab.group; G.updateMatrixWorld(true);
    const o = G.getWorldPosition(new THREE.Vector3()), q = G.getWorldQuaternion(new THREE.Quaternion()), s = G.getWorldScale(new THREE.Vector3()).x;
    const faces = [[1, 0, 0, b.x1], [-1, 0, 0, -b.x0], [0, 1, 0, b.y1], [0, -1, 0, -b.y0], [0, 0, 1, b.z1], [0, 0, -1, -b.z0]];
    faces.forEach(([x, y, z, d], i) => { const n = new THREE.Vector3(x, y, z).applyQuaternion(q); clip[i].set(n, -(n.dot(o) + d * s)); });
  }
  _mirrors(M, f) {
    const mr = this.app.mirrors;
    if (!mr) return;
    const kind = M && this.view === 'cab' ? this.drv : null;
    if (this._mrKind !== kind) {
      this._mrKind = kind;
      mr.set(kind === 'truck' ? [{ rect: [0.02, 0.4, 0.15, 0.17] }, { rect: [0.83, 0.4, 0.15, 0.17] }] : kind === 'loader' ? [{ rect: [0.41, 0.012, 0.18, 0.075] }] : null);
    }
    if (!kind) return;
    M.root.updateMatrixWorld(true);
    const side = new THREE.Vector3(Math.sin(M.yaw), 0, Math.cos(M.yaw)), back = f.clone().negate();
    if (kind === 'truck') {
      const hw = this.truck.width / 2 + R(0.2);
      // (the left one shows the left side behind, the right one the right — each turned out a little)
      for (const [k, s] of [[0, -1], [1, 1]]) {
        const pos = new THREE.Vector3(M.x, M.y + R(1.75), M.z).addScaledVector(f, R(1.9)).addScaledVector(side, s * hw);
        mr.aim(k, pos, back.clone().addScaledVector(side, s * 0.12).add(new THREE.Vector3(0, -0.06, 0)));
      }
    } else {
      const pos = new THREE.Vector3(M.x, M.y + R(2.3), M.z).addScaledVector(f, -R(1.3));
      mr.aim(0, pos, back.clone().add(new THREE.Vector3(0, -0.18, 0)));
    }
  }
  _fov(f) {
    const c = this.app.camera;
    if (f == null) { if (this.fov0 == null) return; f = this.fov0; this.fov0 = null; } else this.fov0 ??= c.fov;
    if (c.fov !== f) { c.fov = f; c.updateProjectionMatrix(); }
  }
  setView(v) {
    const app = this.app;
    this.view = v; this._camYaw = null; this.camOff = 0;
    if (v !== 'cab') { app.rig.goal.dist = R(this.drv === 'truck' ? 14 : 10); app.rig.goal.pitch = 0.5; }
    app.ui?.refresh();
  }
  joystick(side, x, y) {
    if (this.state !== 'drive') return;
    // (the right stick works one thing at a time — the arms or the bucket, whichever it is pushed more
    // to: a thumb pulling it down always strays a little sideways, and the bucket would tip with it)
    if (side === 'r') { if (Math.abs(x) < Math.abs(y) * 0.7) x = 0; else if (Math.abs(y) < Math.abs(x) * 0.7) y = 0; }
    this.stick[side] = [x, y];
  }
  _commitDrive() {
    const app = this.app;
    if (app.journal.pending?.type !== 'drive') return;
    if (this.drv === 'excavator') this._saveExc(); else this._savePose();
    if (this.truck?.root.visible && this.recOf('truck')) this._saveTruck({});
    app.journal.commit(app.clock);
  }
  // the loader's own size (m, in its frame: a0 back … a1 front, hb half width; bucketA — where its bucket begins), read once from the
  // model (the owner: «останавливается сильно заранее» — it was a box 0,3 m longer than the bucket and 0,16 m wider on each side)
  // the arms and the bucket moving (raised, lowered, curled, tipped) into a thing standing there — a column, a block, a board: they stop
  // where they were (the realist: the bucket swung 172 mm into a column standing still — only the machine's going was looked at)
  _armGuard(f) {
    const L = this.loader, was = [L.arm, L.tilt], ok0 = this._fits('loader', L.x, L.z, L.yaw, true);
    f();
    if (ok0 && !this._fits('loader', L.x, L.z, L.yaw, true)) { L.arm = L.armGoal = this.armSet = was[0]; L.tilt = L.tiltGoal = was[1]; L.update(0); }
  }
  // the body and the wheels read once; the bucket's reach from its own box at its pose now — curled back it is shorter, tipped forward
  // its teeth further on (the realist: read once in one pose, «early» or «through» in another)
  _loaderDims() {
    const L = this.loader;
    if (!L?.loaded) return null;
    L.root.updateMatrixWorld(true);
    if (this._ld?.L !== L) {
      const fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), v = new THREE.Vector3(), lim = { a0: Infinity, a1: -Infinity, hb: 0 }, inv = new THREE.Matrix4().copy(L.bucketP.matrixWorld).invert(), bb = new THREE.Box3();
      const inBucket = (o) => { for (let p = o; p; p = p.parent) if (p === L.bucketP) return true; return false; };
      L.root.traverse((o) => {
        if (!o.isMesh || !o.visible || o === L.soil) return;
        const a = o.geometry.attributes.position, bk = inBucket(o);
        for (let i = 0; i < a.count; i += 2) {
          v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
          if (bk) { bb.expandByPoint(v.clone().applyMatrix4(inv)); continue; }
          const dx = (v.x - L.x) * MODEL_SCALE, dz = (v.z - L.z) * MODEL_SCALE, u = dx * fx + dz * fz, w = -dx * fz + dz * fx;
          lim.a0 = Math.min(lim.a0, u); lim.a1 = Math.max(lim.a1, u); lim.hb = Math.max(lim.hb, Math.abs(w));
        }
      });
      if (!isFinite(lim.a0) || bb.isEmpty()) return null;
      this._ld = { L, a0: lim.a0, body1: lim.a1, hb: lim.hb, box: bb, corners: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z)) };
    }
    const D = this._ld, fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), v = new THREE.Vector3();
    // (while the body nods from a knock: the reach it had — the nod swung the bucket out and back, the machine crept on after it)
    if (this._bump?.M === L && D.a1 != null) return D;
    let b0 = Infinity, b1 = -Infinity, w = 0;
    for (const c of D.corners) { v.copy(c).applyMatrix4(L.bucketP.matrixWorld); const dx = (v.x - L.x) * MODEL_SCALE, dz = (v.z - L.z) * MODEL_SCALE, u = dx * fx + dz * fz; b0 = Math.min(b0, u); b1 = Math.max(b1, u); w = Math.max(w, Math.abs(-dx * fz + dz * fx)); }
    D.a1 = Math.max(D.body1, b1); D.bucketA = b0; D.hbB = w;
    return D;
  }
  // the machine's outline there clear of houses, of the other machine and of the plot's edge
  _fits(kind, x, z, yaw, noOther = false) {
    // (its outline every 20 cm — a 30 cm wall, a gate's post, cannot slip between two points — and
    // its middle line. The loader's bucket and the arms' ends, its front 1 m, are stopped by what stands higher than its
    // bottom — lifted over the truck's side or a low wall it goes over it)
    const t = this.app.terrain, fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const ET = this.exc?.track, LD = this._loaderDims(), dims = (k) => (k === 'truck' ? [-2.35, 2.35, 0.9] : k === 'excavator' ? (ET ? [ET.x0 * MODEL_SCALE, ET.x1 * MODEL_SCALE, ET.w * MODEL_SCALE / 2] : [-2.3, 0.4, 0.8]) : LD ? [LD.a0, LD.a1, LD.hb] : [-1.5, 2.0, 1.0]);
    const [a0, a1, hb] = dims(kind), st = 0.2, pts = [], bA = LD?.bucketA ?? 0.95;
    for (let a = a0; a <= a1 + 1e-6; a += st) pts.push([a, hb], [a, -hb], [a, 0]);
    for (let b = -hb + st; b < hb - 1e-6; b += st) pts.push([a0, b], [a1, b]);
    // (every other machine on the plot, each its own outline — the owner: the excavator drove through the loader while the
    // truck was there, for only one other was looked at)
    const others = noOther ? [] : [['loader', this.loader], ['truck', this.truck], ['excavator', this.exc]].filter(([k, m]) => k !== kind && m?.loaded && m.root?.visible !== false)
      .map(([k, m]) => { const [o0, o1, ob] = kind === 'truck' && k === 'loader' ? [-1.6, 1.6, 1.0] : dims(k); return { m, o0: o0 - 0.05, o1: o1 + 0.05, ob: (k === 'truck' && m.width ? m.width * MODEL_SCALE / 2 : ob) + 0.05, top: k === 'truck' && kind === 'loader' && m.bodyBox ? m.y + m.bodyBox.max.y : Infinity }; });   // (the loader comes right up to the body's side; its bucket lifted over the body's side goes over it)
    const bucketY = kind === 'loader' && this.loader?.loaded ? this.loader.lowWorld(new THREE.Vector3()).y : null;
    // (the excavator's boom, stick and bucket too, not its tracks only — the owner: the loader and the truck drove through its boom
    // and bucket): the arm as a chain of pins (boom → stick → bucket → teeth) with its thickness; a machine passes under it only where
    // the arm's underside is over the machine's top (the loader's cab 3,0 m, the truck's 3,3 m)
    const arm = !noOther && kind !== 'excavator' ? this._armSegs() : [], underArm = (px, pz) => this._armOver(kind, px, pz, arm);
    for (const [a, b] of pts) {
      const px = x + fx * R(a) - fz * R(b), pz = z + fz * R(a) + fx * R(b), bucket = bucketY != null && a > bA;
      if (kind === 'truck' ? (this.app.backdrop.onStreet ? !t.inside(px, pz) && !(pz < 0 && pz > -t.halfZ - R(7.4) && Math.abs(px) < t.halfX + R(1)) : Math.abs(px) > t.halfX + R(6) || Math.abs(pz) > t.halfZ + R(6)) : !t.inside(px, pz)) return false;
      if (!bucket && this.out && this.out(px, pz) !== true) return false;
      const top = this._obstTop(px, pz, false, R(0.02));   // (2 cm round a block: it comes right up to it — the owner: «останавливается сильно заранее»)
      if (bucket ? top > bucketY : top > -Infinity) return false;
      if (arm.length && underArm(px, pz)) return false;
      for (const O of others) {
        const dx = px - O.m.x, dz = pz - O.m.z, ox = Math.cos(O.m.yaw), oz = -Math.sin(O.m.yaw), u = dx * ox + dz * oz, w = -dx * oz + dz * ox;
        if (u > R(O.o0) && u < R(O.o1) && Math.abs(w) < R(O.ob) && (!bucket || bucketY < O.top)) return false;
      }
    }
    // formwork, rebar, columns, shafts, fences: the machine's outline as a rectangle against their boxes, exactly (the loader's front
    // metre — its bucket — over what is under the bucket's bottom)
    const g0 = t.heightAt(x, z), tall = R(kind === 'truck' ? 3.3 : 3.0);
    const rects = bucketY != null ? [[a0, bA, null], [bA, a1, bucketY]] : [[a0, a1, null]];
    for (const [r0, r1, over] of rects) {
      const ca = (r0 + r1) / 2, ha = R((r1 - r0) / 2), hb2 = R(hb), ok = (b) => !b.flat && !(b._free && b._free === this._pushId) && b.bot < g0 + tall && (over == null || b.top > over);   // (_free: shoved out of the way this very step (shove.js) — clear of the outline already, by 2 mm)
      if (this._hitBoxes(x + fx * R(ca), z + fz * R(ca), fx, fz, ha, hb2, ok)) { this._hitMat = this._hitB?.mat; return false; }
      // (masonry, blocks lying about, pallets: the same rectangle, 2 cm out, exactly — the outline's points every 0,2 m let a block's
      // corner in between them by 60–70 mm coming at it at 30–45°: the realist)
      this._obstTop(x, z, false);
      if (this._wg && this._hitBoxes(x + fx * R(ca), z + fz * R(ca), fx, fz, ha + R(0.02), hb2 + R(0.02), ok, this._wg)) { this._hitMat = 'concrete'; return false; }
    }
    return true;
  }
  // a rectangle (centre, its long axis (fx, fz), half sizes) against the boxes of formwork, rebar… standing over the ground: any
  // overlapping (separating axes)? `ok(b)` — which count
  _hitBoxes(cx, cz, fx, fz, ha, hb, ok, grid = null) {
    const g = grid || this._xBoxes(), C = R(2), r = Math.hypot(ha, hb), t = this.app.terrain, seen = new Set();
    this._hitB = null;
    for (let i = Math.floor((cx - r) / C); i <= Math.floor((cx + r) / C); i++) for (let j = Math.floor((cz - r) / C); j <= Math.floor((cz + r) / C); j++) {
      for (const b of g.get(i * 65536 + j) || []) {
        if (seen.has(b)) continue; seen.add(b);
        if (!(b.top > (t.inside(b.x, b.z) ? t.heightAt(b.x, b.z) : -Infinity) + R(0.02))) continue;
        if (ok && !ok(b)) continue;
        const dx = b.x - cx, dz = b.z - cz;
        // axes: the rectangle's two, the box's two
        const A = [[fx, fz, ha, hb], [-fz, fx, hb, ha]], B = [[b.ux, b.uz], [-b.uz, b.ux]];
        let sep = false;
        for (const [ax, az] of [[fx, fz], [-fz, fx], [b.ux, b.uz], [-b.uz, b.ux]]) {
          const d = Math.abs(dx * ax + dz * az);
          const ra = ha * Math.abs(fx * ax + fz * az) + hb * Math.abs(-fz * ax + fx * az);
          const rb = b.hl * Math.abs(B[0][0] * ax + B[0][1] * az) + b.hw * Math.abs(B[1][0] * ax + B[1][1] * az);
          if (d > ra + rb) { sep = true; break; }
        }
        void A;
        if (!sep) { this._hitB = b; return true; }
      }
    }
    return false;
  }
  // the excavator's tail (its house behind the slew ring, as high as the house) at swing `sw`: in something standing there?
  _tailHit(E, sw) {
    const t = this.app.terrain;
    if (!this._tail) {
      // (the house's own size, in its frame: its back end, its width, its underside — read once from its meshes, the boom left out)
      E.root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(E.house.matrixWorld).invert(), bb = new THREE.Box3(), v = new THREE.Vector3(), boom = E.boomP;
      E.house.traverse((o) => { if (!o.isMesh) return; let p = o; while (p && p !== E.house) { if (p === boom) return; p = p.parent; } const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += 7) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); bb.expandByPoint(v); } });
      const bp = new THREE.Vector3().setFromMatrixPosition(boom.matrixWorld).applyMatrix4(inv);
      // (the boom's side is the front: the tail the other way along the longer of x / z)
      const axX = (bb.max.x - bb.min.x) >= (bb.max.z - bb.min.z), front = axX ? Math.sign(bp.x || 1) : Math.sign(bp.z || 1);
      this._tail = { axX, back: axX ? (front > 0 ? bb.min.x : bb.max.x) : (front > 0 ? bb.min.z : bb.max.z), w0: axX ? bb.min.z : bb.min.x, w1: axX ? bb.max.z : bb.max.x, y0: bb.min.y, y1: bb.max.y, front };
    }
    const T = this._tail, sw0 = E.swing; E.swing = sw; E.house.rotation.y = sw; E.root.updateMatrixWorld(true);
    const pts = [], v = new THREE.Vector3(), n = 9;
    for (let k = 0; k <= n; k++) { const w = T.w0 + (T.w1 - T.w0) * k / n; pts.push(T.axX ? v.set(T.back, T.y0, w).clone() : v.set(w, T.y0, T.back).clone()); }
    // (and its back corners a little forward along its sides)
    for (const f of [0.15, 0.3]) { const b = T.back * (1 - f); pts.push(T.axX ? new THREE.Vector3(b, T.y0, T.w0) : new THREE.Vector3(T.w0, T.y0, b), T.axX ? new THREE.Vector3(b, T.y0, T.w1) : new THREE.Vector3(T.w1, T.y0, b)); }
    const M = E.house.matrixWorld, hh = (T.y1 - T.y0);
    let hit = false;
    for (const q of pts) {
      q.applyMatrix4(M);
      if (!t.inside(q.x, q.z)) continue;
      const top = this._obstTop(q.x, q.z);
      if (top > q.y) { // (something there higher than the tail's underside — and not all under it)
        const l = this._boxesAt(q.x, q.z); if (l.some((b) => b.top > q.y && b.bot < q.y + hh)) { hit = true; break; }
      }
    }
    E.swing = sw0; E.house.rotation.y = sw0; E.root.updateMatrixWorld(true);
    return hit;
  }
  // the boxes standing at a point (masonry, formwork…, the site's things)
  _boxesAt(x, z) {
    const ck = Math.floor(x / R(2)) * 65536 + Math.floor(z / R(2)), m = R(0.05);
    return [...(this._wg?.get(ck) || []), ...(this._xBoxes().get(ck) || []), ...this._propBoxes()].filter((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.ux + dz * b.uz) < b.hl + m && Math.abs(-dx * b.uz + dz * b.ux) < b.hw + m; });
  }
  // how far along a step from where M is to (nx, nz, yaw) it can go: the last free place, halving the step 7 times (≤ 1/128 of it)
  _reach(kind, M, nx, nz, yaw) {
    if (this._fits(kind, nx, nz, yaw)) return 1;
    const x0 = M.x, z0 = M.z, y0 = M.yaw; let lo = 0, hi = 1;
    if (!this._fits(kind, x0, z0, y0)) return 0;
    for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (this._fits(kind, x0 + (nx - x0) * m, z0 + (nz - z0) * m, y0 + (yaw - y0) * m)) lo = m; else hi = m; }
    this._fits(kind, x0 + (nx - x0) * hi, z0 + (nz - z0) * hi, y0 + (yaw - y0) * hi);   // (what it met: its material for the knock)
    return lo;
  }
  // it ran into something going at v: a short nod of the body (0,5–1,5° forward and back in ~0,3 s, dying out) and a knock as loud as
  // it went — one a touch, not one a frame while the stick is held (the realist, 362)
  _knock(kind, M, v) {
    const sp = Math.abs(v) * MODEL_SCALE;   // (m/s)
    if (sp < 0.3 || (this._bump && this._bump.M === M && this._bump.t < 0.5)) return;
    const amp = THREE.MathUtils.degToRad(0.5 + Math.min(1, (sp - 0.3) / 2.2)), mat = this._hitMat || 'steel';
    this._bump = { M, t: 0, amp: amp * Math.sign(v || 1), q0: M.root.quaternion.clone(), x: M.x, z: M.z, yaw: M.yaw };
    this.app.sfx?.play?.(mat === 'wood' ? 'plank' : mat === 'concrete' ? 'thud' : 'metal_hit', { vol: Math.min(1, 0.35 + sp * 0.25), at: M.root.position, gap: 0.3 });
  }
  _nod(dt) {
    const B = this._bump; if (!B) return;
    B.t += dt;
    const M = B.M, still = Math.abs(M.x - B.x) < 1e-9 && Math.abs(M.z - B.z) < 1e-9 && Math.abs(M.yaw - B.yaw) < 1e-9;
    // (moved on, or done: as it was — moved, its own placing has set it)
    if (!still || B.t > 0.4) { if (still) M.root.quaternion.copy(B.q0); this._bump = null; return; }
    // (forward and back once in 0,3 s, dying out: the nose down first — round the machine's own middle)
    const a = B.amp * Math.sin(2 * Math.PI * B.t / 0.3) * Math.exp(-B.t / 0.14);
    B.ang = a;
    M.root.quaternion.copy(B.q0).multiply(_qN.setFromAxisAngle(_zN, -a));
  }

  // the excavator's arm (boom → stick → bucket → teeth) as segments between its pins (world), or none
  _armSegs() {
    const E = this.exc; if (!E?.loaded || E.root?.visible === false) return [];
    E.root.updateMatrixWorld(true);
    const P = [E.boomP, E.stickP, E.bucketP].map((n) => new THREE.Vector3().setFromMatrixPosition(n.matrixWorld)); P.push(E.teethWorld(new THREE.Vector3()));
    const out = []; for (let i = 0; i < P.length - 1; i++) out.push([P[i], P[i + 1]]); return out;
  }
  // is (px, pz) under the excavator's arm lower than the top of a `kind` standing there (the arm's thickness taken off)?
  _armOver(kind, px, pz, arm = this._armSegs()) {
    const t = this.app.terrain, armR = R(0.55), armT = R(0.45), tall = this._tallOf(kind);
    for (const [p, q] of arm) { const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz, u = L2 > 1e-12 ? Math.max(0, Math.min(1, ((px - p.x) * dx + (pz - p.z) * dz) / L2)) : 0;
      if (Math.hypot(p.x + dx * u - px, p.z + dz * u - pz) > armR) continue; if (p.y + (q.y - p.y) * u - armT < t.heightAt(px, pz) + tall) return true; }
    return false;
  }
  // the nearest place the loader fits (rings round, 25 cm apart)
  _clearNear(x, z, yaw, kind = 'loader') {
    for (let r = R(0.25); r < R(12); r += R(0.25)) for (let k = 0, n = Math.ceil(r / R(0.25)) * 6; k < n; k++) {
      const a = k / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (this._fits(kind, px, pz, yaw)) return { x: px, z: pz, yaw };
    }
    return null;
  }
  // the top of what stands there that a machine cannot go through — a block of masonry (a house's, a
  // lone wall's, a gate's post), a pallet of blocks by a wall — 5 cm round it; −∞: nothing. In a grid
  // of 2 m cells, made again when the blocks or the walls change.
  _obstTop(x, z, withX = true, m = R(0.05)) {
    const C = R(2), t = this.app.terrain;
    // (looked at again only when the store has changed — this is asked for every point of the bucket and the arm, many a step)
    if (this._wver !== this.app.objects.ver || !this._wg) {
    this._wver = this.app.objects.ver;
    const us = this.app.objects.all('unit'), ws = this.app.objects.all('wall');
    const key = us.length + ':' + (us.at(-1)?.id ?? 0) + ':' + ws.length + ':' + (ws.at(-1)?.id ?? 0) + ':' + ws.map((w) => w.pallet?.join() ?? '').join('|');
    if (this._wk !== key) {
      this._wk = key; const grid = (this._wg = new Map());
      const add = (b) => {
        const r = Math.hypot(b.hl, b.hw) + R(0.05);
        for (let i = Math.floor((b.x - r) / C); i <= Math.floor((b.x + r) / C); i++) for (let j = Math.floor((b.z - r) / C); j <= Math.floor((b.z + r) / C); j++) {
          const k = i * 65536 + j; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(b);
        }
      };
      for (const u of us) if (u.p && u.s && u.q && u.kind !== 'prop') add(boxOf(u));
      // (a pallet: 1200 × 800 mm, its stack of blocks ≈1,3 m high)
      for (const w of ws) if (w.pallet) { const [px, pz, py] = w.pallet, g = t.heightAt(px, pz); add({ x: px, z: pz, ux: Math.cos(py), uz: -Math.sin(py), hl: R(0.6), hw: R(0.4), bot: g, top: g + R(1.3) }); }
    }
    }
    const ck = Math.floor(x / C) * 65536 + Math.floor(z / C), xg = withX ? this._xBoxes().get(ck) : null;
    const l = [...(this._wg.get(ck) || []), ...(xg || []), ...this._propBoxes()];
    if (!l.length) return -Infinity;
    const g = t.heightAt(x, z);
    let top = -Infinity;
    // (formwork, rebar, columns… — only what stands over the ground there: a cage under the concrete poured over it is not in the way)
    for (const b of l) { if (b.flat || (b._free && b._free === this._pushId)) continue; const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.ux + dz * b.uz) < b.hl + m && Math.abs(-dx * b.uz + dz * b.ux) < b.hw + m && b.bot < g + R(2.5) && b.top > top && (!b.over || b.top > g + R(0.02))) top = b.top; }
    return top;
  }
  // the rest that stands on the plot and a machine must not go through (the owner, 362: «техника не видит ни опалубку, ни арматуру,
  // ничего — проезжает сквозь»): formwork boards, rebar (cages, bars, meshes), columns and piles, lift shafts, fence posts and rails —
  // boxes in the same 2 m grid, made again when one of them changes. A bar is at least 0,2 m wide here: a machine's outline is
  // looked at every 0,2 m, a 12 mm bar would slip between two points (and a slab cage of bars every 0,2 m is one solid block)
  _xBoxes() {
    const O = this.app.objects;
    if (this._xver === O.ver && this._xg) return this._xg;
    this._xver = O.ver;
    const recs = ['form', 'cage', 'bar', 'mesh', 'column', 'spile', 'sill', 'joist', 'log', 'lift', 'fence'].flatMap((k) => O.all(k));
    if (this._xg && this._xr && recs.length === this._xr.length && recs.every((r, i) => r === this._xr[i])) return this._xg;
    this._xr = recs;
    const C = R(2), grid = (this._xg = new Map()), t = this.app.terrain; this._xl = [];
    let lastB = null; const last = () => lastB;
    const add = (b) => {
      b.over = true; lastB = b; this._xl.push(b);
      const r = Math.hypot(b.hl, b.hw) + R(0.05);
      for (let i = Math.floor((b.x - r) / C); i <= Math.floor((b.x + r) / C); i++) for (let j = Math.floor((b.z - r) / C); j <= Math.floor((b.z + r) / C); j++) {
        const k = i * 65536 + j; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(b);
      }
    };
    // a stretch from (ax, az) to (bx, bz), hw either side of it, from bot to top
    const run = (ax, az, bx, bz, hw, bot, top) => {
      const L = Math.hypot(bx - ax, bz - az), ux = L > 1e-9 ? (bx - ax) / L : 1, uz = L > 1e-9 ? (bz - az) / L : 0;
      add({ x: (ax + bx) / 2, z: (az + bz) / 2, ux, uz, hl: L / 2 + hw, hw, bot, top });
    };
    // (true sizes: a bar Ø + 10 mm, a board 25 mm + its stakes — the outline is tested against these boxes exactly (_hitBoxes), not by
    // points every 0,2 m: a machine comes up to them, 0–30 mm short — the realist, 362)
    const thin = R(0.005);
    for (const r of recs) {
      if (r.type === 'form') {
        if (!r.a || !r.b) continue;
        run(r.a[0], r.a[1], r.b[0], r.b[1], R(0.03), r.y0 - R(0.05), r.y1); last().mat = 'wood';
      } else if (r.type === 'cage' || r.type === 'bar' || r.type === 'mesh') {
        let rods; try { rods = rodsOf(r); } catch { rods = []; }
        for (const q of rods) { run(q[0], q[2], q[3], q[5], q[6] / 2 + thin, Math.min(q[1], q[4]) - q[6] / 2, Math.max(q[1], q[4]) + q[6] / 2); last().mat = 'steel'; }
      } else if (r.type === 'column') {
        const a = R((r.a || 300) / 1000) / 2 + R(0.01);
        add({ x: r.x, z: r.z, ux: 1, uz: 0, hl: a, hw: a, bot: r.y0 - (r.dep || 0), top: r.y0 + (r.h || R(3)), mat: 'concrete' });
      } else if (r.type === 'spile') {
        if (!r.stage) continue;   // (a peg: nothing to a machine)
        const a = R(PILE.d / 2000) + R(0.02); add({ x: r.x, z: r.z, ux: 1, uz: 0, hl: a, hw: a, bot: r.g - R(r.dep / 1000), top: tubeTop(r), mat: 'steel' });
      } else if (r.type === 'sill' || r.type === 'joist' || r.type === 'log') {
        const h = R(r.type === 'log' ? 0.143 : (r.h || r.w) / 1000), hw = R((r.w || 50) / 2000), m = (r.s0 + r.s1) / 2, x = r.d === 'x'; add({ x: x ? m : r.c, z: x ? r.c : m, ux: x ? 1 : 0, uz: x ? 0 : 1, hl: (r.s1 - r.s0) / 2, hw, bot: r.y, top: r.y + h, mat: 'wood' });
      } else if (r.type === 'lift') {
        const ux = r.u?.[0] ?? 1, uz = r.u?.[1] ?? 0;
        add({ x: r.x, z: r.z, ux, uz, hl: R((r.w || 1600) / 2000), hw: R((r.d || 1700) / 2000), bot: r.y0, top: r.top, mat: 'steel' });
      } else if (r.type === 'fence' && r.v === 2) {
        for (const q of r.pegs || []) {
          if (!q.post) continue;
          const [x, z] = pegXZ(r, q.s), a = R((q.post.a || 60) / 2000) + R(0.03);
          add({ x, z, ux: 1, uz: 0, hl: a, hw: a, bot: gOf(r, q) - R(0.1), top: postTop(r, q), mat: 'steel' });
        }
        // (its rails: the fence's line between the posts they span, every 0,5 m — the line may turn)
        for (const q of r.rails || []) {
          const n = Math.max(1, Math.ceil((q.b - q.a) / 500));
          for (let k = 0; k < n; k++) {
            const [ax, az] = pegXZ(r, q.a + (q.b - q.a) * k / n), [bx, bz] = pegXZ(r, q.a + (q.b - q.a) * (k + 1) / n), g = gOf(r, null);
            run(ax, az, bx, bz, R(0.05), g, (q.y != null ? g + R(q.y / 1000) : g + R(1.8)) + R(0.05)); last().mat = 'steel';
          }
        }
      }
    }
    void t;
    return grid;
  }
  // the site's things (the cabin, the pallets, the timber, the skip…) as boxes: the machines and the bucket stop at them (the owner,
  // 2026-11-16); each its footprint turned with it, as high as its model stands — a few, each cached by where it stands
  _propBoxes() {
    // (once a step: asked for every point of the bucket)
    if (this._pbT === this.app.clock && this._pb) return this._pb;
    const t = this.app.terrain, SP = this.app.siteProps, out = [], C = (this._pbc ||= new Map());
    for (const r of this.app.objects.all('siteprop')) {
      const P = PROPS[r.kind]; if (!P) continue;
      const m = SP?.meshes.get(r.id), key = `${r.x},${r.z},${r.yaw},${m?.position.y ?? ''},${m?.children.length ?? 0}`;
      let b = C.get(r.id);
      if (!b || b.key !== key) {
        const g = t.heightAt(r.x, r.z); let top = g + R(1.0);
        if (m && m.children.length) { const bb = new THREE.Box3().setFromObject(m); if (Number.isFinite(bb.max.y)) top = bb.max.y; }
        b = { key, x: r.x, z: r.z, ux: Math.cos(r.yaw || 0), uz: -Math.sin(r.yaw || 0), hl: R(P.foot[0] / 2000), hw: R(P.foot[1] / 2000), bot: g - R(0.05), top };
        C.set(r.id, b);
      }
      out.push(b);
    }
    this._pbT = this.app.clock; this._pb = out;
    return out;
  }
  // how deep a point is inside something standing on the plot (masonry, a pallet, a site thing) — 0 if it is not
  // the loader and the truck as boxes for the excavator's bucket and arm (the realist: the bucket stops at the cab and the body's side;
  // over the body it passes over its sides only): the truck's body up to its sides' top as it is now (tipped — its raised end), its cab
  // up to 2,7 m; the loader's body to 3,0 m and its bucket where it is. Once a step (the clock): the arm's points ask often
  _machBoxes() {
    if (this._mbT === this.app.clock && this._mb) return this._mb;
    const t = this.app.terrain, out = [], L = this.loader, T = this.truck, V3 = THREE.Vector3;
    if (T?.loaded && T.root?.visible !== false) {
      const fx = Math.cos(T.yaw), fz = -Math.sin(T.yaw), g = t.heightAt(T.x, T.z), hw = (T.width || R(2.3)) / 2;
      let b0 = -R(2.35), b1 = R(0.6), top = g + R(2.5);
      if (T.bed && Number.isFinite(T.hx)) { T.root.updateMatrixWorld(true); b0 = Infinity; b1 = -Infinity; top = -Infinity; const v = new V3();
        for (const x of [T.x0, T.x0 + T.hx]) for (const y of [T.floor, T.rim]) for (const z of [-T.hz / 2, T.hz / 2]) { T.bed.localToWorld(v.set(x, y, z)); const a = (v.x - T.x) * fx + (v.z - T.z) * fz; b0 = Math.min(b0, a); b1 = Math.max(b1, a); top = Math.max(top, v.y); } }
      const box = (a0, a1, tp) => ({ who: 'truck', g, x: T.x + fx * (a0 + a1) / 2, z: T.z + fz * (a0 + a1) / 2, ux: fx, uz: fz, hl: Math.max(R(0.1), (a1 - a0) / 2), hw, bot: g - R(0.1), top: tp });
      out.push(box(b0, b1, top));
      const tl = T.bed && T.tailLip ? T.tailLip(new V3()) : null, ta = tl ? (tl.x - T.x) * fx + (tl.z - T.z) * fz : -1;   // (the cab: on the side away from the tail)
      out.push(ta < 0 ? box(b1, R(2.35), g + R(2.7)) : box(-R(2.35), b0, g + R(2.7)));
    }
    if (L?.loaded && L.root?.visible !== false) {
      const fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), g = t.heightAt(L.x, L.z);
      out.push({ who: 'loader', g, x: L.x + fx * R(0.25), z: L.z + fz * R(0.25), ux: fx, uz: fz, hl: R(1.75), hw: R(1.0), bot: g - R(0.1), top: g + R(3.0) });
      const b = L.lowWorld(new V3()); out.push({ who: 'loader', g, x: b.x, z: b.z, ux: fx, uz: fz, hl: R(0.6), hw: R(1.2), bot: b.y - R(0.05), top: b.y + R(0.9) });
    }
    this._mbT = this.app.clock; this._mb = out; return out;
  }
  // how high a machine of that kind stands now, over its ground (the realist: a tipped body, a lifted bucket — not a constant)
  _tallOf(kind) { let h = R(kind === 'truck' ? 3.3 : 3.0); for (const b of this._machBoxes()) if (b.who === kind) h = Math.max(h, b.top - b.g); return h; }
  _inObst(q) {
    this._obstTop(q.x, q.z);   // (the grid fresh)
    const ck = Math.floor(q.x / R(2)) * 65536 + Math.floor(q.z / R(2));
    const l = [...(this._wg?.get(ck) || []), ...(this._xBoxes().get(ck) || []), ...this._propBoxes(), ...this._machBoxes()]; if (!l.length) return 0;
    let w = 0;
    for (const b of l) { const dx = q.x - b.x, dz = q.z - b.z; if (Math.abs(dx * b.ux + dz * b.uz) < b.hl && Math.abs(-dx * b.uz + dz * b.ux) < b.hw && q.y < b.top && q.y > b.bot) w = Math.max(w, Math.min(b.top - q.y, R(0.3))); }
    return w;
  }
  _driveStep(dt) {
    const app = this.app, t = app.terrain, g = this.grader, L = this.loader, T = this.truck;
    this._wallPass = null;
    if (this.drv === 'excavator' && this.autoExc && this.excMode === 'dig') this.excDrive(dt, this.autoExc.swing, true, this.autoExc.dig != null ? this.autoExc : null);   // (a film's driver: on the sticks)
    const [lx, ly] = this.stick.l, [rx, ry] = this.stick.r, on = lx || ly || rx || ry;
    if (on) { this.idleT = 0; if (!app.journal.pending) app.journal.begin('drive', { machine: this.drv }, app.clock); }
    else { this.idleT = (this.idleT || 0) + dt; if (app.journal.pending?.type === 'drive' && this.idleT > 0.4) this._commitDrive(); }
    let moved = 0;
    if (this.drv === 'excavator') this._excStep(dt, lx, ly, rx, ry);
    else if (this.drv === 'truck') {
      // a truck: speeds up and slows down, steers its front wheels (it turns as it goes)
      this.v += (-ly * R(4) - this.v) * (1 - Math.exp(-dt * 1.8));
      if (Math.abs(this.v) < R(0.02) && !ly) this.v = 0;
      const yaw = T.yaw - lx * 0.55 * this.v / R(2.5) * dt, f = [Math.cos(yaw), -Math.sin(yaw)];
      const nx = T.x + f[0] * this.v * dt, nz = T.z + f[1] * this.v * dt;
      if (this.v) (this.shove ||= new Shove(this)).push('truck', T, nx, nz, yaw);   // (380: what lies loose in its way shoved, run over, crushed)
      const fT = this.v ? this._reach('truck', T, nx, nz, yaw) : 0;
      if (this.v && fT > 0) {
        const keep = [T.x, T.z, T.yaw];
        T.place(t, T.x + (nx - T.x) * fT, T.z + (nz - T.z) * fT, T.yaw + (yaw - T.yaw) * fT);
        if (fT < 1) { this._knock('truck', T, this.v); this.v = 0; }
        if (this._tooSteep('truck', T, keep)) { T.place(t, ...keep); this.v = 0; }
        else this._tracks('truck', this.v * dt);
      } else { if (this.v) this._knock('truck', T, this.v); this.v = 0; }
      T.tipGoal = Math.max(0, Math.min(0.8, T.tipGoal - ry * 0.5 * dt));
      // the body up: the soil runs out over the tailgate, a heap behind it
      this._tipOut(dt);
      this._offPlot();
      app.sfx.scrapeLevel(0);   // (a truck going has no bucket on the ground: its engine only)
    } else {
      // the skid steer: on the spot or on, the left stick forward / round; the right one the arms (up /
      // down) and the bucket (left curls it back, right tips it)
      // (heavy going: cutting and pushing with a full bucket it goes slower — down to half its speed)
      // (and too much in front of it — a big windrow, a full bucket, firm ground — its wheels lose their
      // grip: it goes slower and slower, stops, its wheels spinning on the spot, digging in)
      const drag = this._drag ?? 0, slip = ly < 0 ? (this._slip ?? 0) : 0;
      this.v += (-ly * SPEED * (1 - 0.5 * drag) * (1 - slip) - this.v) * (1 - Math.exp(-dt * 4));
      if (Math.abs(this.v) < R(0.02) && !ly) this.v = 0;
      const yaw = L.yaw - lx * TURN * dt, f = [Math.cos(yaw), -Math.sin(yaw)];
      const nx = L.x + f[0] * this.v * dt, nz = L.z + f[1] * this.v * dt;
      if (this.v || lx) (this.shove ||= new Shove(this)).push('loader', L, nx, nz, yaw);
      const fL = this._reach('loader', L, nx, nz, yaw);
      if (fL > 0) {
        const keep = [L.x, L.z, L.yaw];
        L.place(t, L.x + (nx - L.x) * fL, L.z + (nz - L.z) * fL, L.yaw + (yaw - L.yaw) * fL); moved = this.v * dt * fL;
        if (this._tooSteep('loader', L, keep)) { L.place(t, ...keep); moved = 0; this.v = 0; }
        else if (fL < 1) { this._knock('loader', L, this.v); this.v = 0; }
      } else { if (this.v) this._knock('loader', L, this.v); this.v = 0; if (lx && this._fits('loader', L.x, L.z, yaw)) L.place(t, L.x, L.z, yaw); }
      if (moved || lx) this._tracks('loader', moved);
      // (armSet: where the stick has put the arms — what the ground does to the bucket for a while, lifting
      // it where it bears on it, does not move that)
      this._was = [L.arm, L.tilt];   // (where the bucket was: it goes back there if it would go into the ground)
      this.armSet = Math.max(-0.35, Math.min(1.0, (this.armSet ?? L.armGoal) - ry * 0.7 * dt));
      L.armGoal = this.armSet;
      L.tiltGoal = Math.max(-1.0, Math.min(0.6, L.tiltGoal - rx * 1.4 * dt));
      // what the bucket holds as it is tipped: curled back all of it (heaped); level ≈ 80 % (the heap on
      // top runs off); nose down less and less — and a jerk of the arms or a bump shakes some more off
      {
        const tl = L.tilt, hold = tl >= 0.4 ? 1 : tl >= 0 ? 0.8 + 0.2 * tl / 0.4 : Math.max(0.15, 0.8 + tl / 0.45 * 0.65);
        const pv = this._prevPose || [L.arm, L.pitch, L.roll], jerk = Math.abs(L.arm - pv[0]) / Math.max(dt, 1e-3) > 0.5 ? 0.05 : 0, bump = (Math.abs(L.pitch - pv[1]) + Math.abs(L.roll - pv[2])) / Math.max(dt, 1e-3) > 0.35 ? 0.06 : 0;
        this._prevPose = [L.arm, L.pitch, L.roll];
        this.capNow = Math.max(this.cap * 0.1, this.cap * Math.max(0.1, hold - jerk - bump) - this._lumpL('loader'));   // (less what the pieces of concrete in it take)
      }
      // the arms hold where they are set: going on, the edge goes at that height and takes all over it
      // — no deeper unless lowered. Lowered, the bucket lies on what is under it — the ground, or a
      // heap's top: it sinks a little into loose material (up to ≈8 cm), its nose tipped down cuts a
      // little into firm ground (≈5 cm). To take a heap it is put down on the ground before it and
      // driven in.
      const e = L.edgeWorld(new THREE.Vector3());
      if (ry > 0) {
        // (where it would rest with the machine on all four wheels)
        if (L.lift) { L.lift = 0; L.place(t, L.x, L.z, L.yaw); L.update(0); }
        const b = L.lowWorld(new THREE.Vector3()), floor = this._bed(b), lo = this._armFor(floor, true);
        // (pressed on further, slowly, a little: it lifts the front — see below)
        if (this.armSet < lo) { this.armSet = Math.max(this.armSet + ry * 0.7 * dt * 0.75, lo - 0.06); L.armGoal = this.armSet; }
      }
      L.update(0); L.edgeWorld(e);
      // (the level it cuts at: where the edge was when the bucket was last set; lowered again, it goes deeper)
      // (only lowering the arms or tipping the nose down takes it lower; lifting or curling only higher —
      // the machine pitching meanwhile does not move it)
      // (held as a height over the ground the wheels stand on — the bucket goes with the machine, up a
      // slope and down it, but its pitching as the front wheels drop into the cut does not take it down)
      // (and taken a moment after the stick is let go too: the arms come to where they were put a little
      // after it)
      const ref = this._firmUnder(), rel = e.y - ref;
      if (ry || rx) this.setT = 0.6; else this.setT = Math.max(0, (this.setT || 0) - dt);
      if (this.holdRel == null || ry > 0 || rx > 0 || (this.setT > 0 && !ry && !rx)) this.holdRel = Math.max(rel, -R(0.15) * Math.min(1, Math.max(0, -L.tilt / 0.3)));   // (pressed down level it slides on the ground, no deeper; its nose tipped down, it bites — ≤ 15 cm)
      else if (ry < 0 || rx < 0) this.holdRel = Math.max(this.holdRel, rel);
      this.holdY = ref + this.holdRel;
      // (going on, the sticks let go, the level the edge holds is steadied: the machine rocking over the
      // bumps under its wheels does not rock the cut — an operator's hands, the float — only the
      // lie of the ground over a metre or so takes it up or down)
      const steady = moved !== 0 && !ry && !rx && this.setT <= 0;
      this._cutF = steady && this._cutF != null && Math.sign(moved) === this._cutDir ? this._cutF + (this.holdY - this._cutF) * Math.min(1, dt / 0.35) : this.holdY;
      this._cutDir = Math.sign(moved);
      const cutY = g.lidY = this._cutF;
      // (going on, the stick let go, the arms keep the edge at that level as the machine rides up on what
      // it leaves or dips — like a grade control: what it cuts is where the edge is)
      // (not while its front is up on the bucket: that is the ground holding it, not the level)
      if (moved && !ry && !rx && L.tilt > -0.45 && L.tilt < 0.15 && Math.abs(e.y - cutY) > R(0.01) && !((L.lift || 0) > 0.01 && cutY < e.y)) {
        const a = this._armFor(cutY); L.arm = L.armGoal = this.armSet = a; L.update(0); L.edgeWorld(e);
      }
      const hw = Math.max(L.bucketW / 2, R(0.95));   // (a bucket is as wide as the wheels' track, or wider: they go where it has cut)
      // going on with the edge in the ground: it cuts at the edge's height into the bucket; a full bucket
      // pushes what stands over its edge on ahead of it (it runs off to the sides as a windrow)
      if (moved > 0 && (L.tilt >= 0.15 || L.tilt <= -0.45)) {
        // (curled back it is shut: nothing goes in — its bottom pushes what stands over it on ahead)
        // (all of its bottom, from the edge back, at the height of its lowest point — what stands over it
        // goes on ahead at once, not through it)
        // (curled, its edge is up and back: what leads is the round of its bottom; tipped right down, the
        // edge pointing at the ground and its bottom facing ahead — either way, the frontmost of its bottom
        // points leads; the push from there back to the hindmost, at the height of its lowest point)
        const by = L.lowWorld(new THREE.Vector3()).y, v = new THREE.Vector3();
        let fr = -Infinity, bk = Infinity, fp = null;
        for (const p of L.bottom) { v.copy(p).applyMatrix4(L.bucketP.matrixWorld); const a = v.x * f[0] + v.z * f[1]; if (a > fr) { fr = a; fp = v.clone(); } if (a < bk) bk = a; }
        const clear = () => { for (let d = 0; d <= fr - bk + t.cell; d += t.cell * 0.7) this._bulldoze(fp.x - f[0] * d, fp.z - f[1] * d, f, hw, by, d, true); };   // (its round bottom slides over firm ground: only what is loose)
        clear(); this._wallPass = clear;
      }
      const nat0 = g.natCut || 0;
      // (a pass: going on with the edge set — the firm ground it meets is bitten ≤ 5 cm under where it
      // was when the pass began, however slowly it goes or long it stalls there: no pits where it slows)
      const cutting = moved > 0 && L.tilt > -0.45 && L.tilt < 0.15, dragging = moved < 0 && L.tilt > -0.45 && L.tilt < 0.3, dir = cutting ? 1 : dragging ? -1 : 0;
      if (!dir || ry || rx || dir !== this._passDir) this._passNat = dir ? new Map() : null; else if (!this._passNat) this._passNat = new Map();
      this._passDir = dir;
      // (the level the 5 cm are counted from: the firm ground round the point as the bucket meets it —
      // over ±25 cm, most of it: a narrow ridge or a lump is not a level of its own, it goes)
      const PN = this._passNat, n0 = (px, pz) => {
        const i = t.index(px, pz); let v = PN.get(i);
        if (v === undefined) {
          const hs = [];
          for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const qx = px + a * R(0.12), qz = pz + c * R(0.12); if (t.inside(qx, qz)) hs.push(t.nat[t.index(qx, qz)]); }
          hs.sort((p2, q2) => p2 - q2); v = Math.min(t.nat[i], hs[Math.floor(hs.length * 0.6)]); PN.set(i, v);
        }
        return v;
      };
      if (cutting) {
        // (firm ground gives ≤ 5 cm a pass, however the nose is tipped: deeper takes more passes; what is
        // loose over it all goes)
        const keep = g.target; g.target = (px, pz) => Math.max(cutY, n0(px, pz) - R(0.05));
        const n = Math.max(1, Math.ceil(moved / (t.cell * 0.7)));
        for (let k = n - 1; k >= 0; k--) {
          const bx = e.x - f[0] * moved * k / n, bz = e.z - f[1] * moved * k / n;
            g.blade(bx, bz, f[0], f[1], hw, this.capNow, true);
          if (g.load >= this.capNow * 0.98) this._bulldoze(bx, bz, f, hw, cutY);
        }
        // (and the bucket is a wall: what has run back over the edge into its mouth since — the pile
        // ahead slumping — is taken again, so the wheels behind go on the cut ground; once more after
        // the ground has slumped this frame)
        if (g.load >= this.cap * 0.98) { const ex = e.x, ez = e.z, cy = cutY; this._wallPass = () => { for (let d = 0; d < R(0.7); d += t.cell * 0.7) this._bulldoze(ex - f[0] * d, ez - f[1] * d, f, hw, cy, d, true); }; }
        // (behind the edge only what is loose: the firm ground was bitten once, at the edge)
        g.target = (px, pz) => Math.max(cutY, t.nat[t.index(px, pz)]);
        for (let d = t.cell * 0.7; d < R(1.8); d += t.cell * 0.7) {   // (under the bucket and on to the front wheels)
          const bx = e.x - f[0] * d, bz = e.z - f[1] * d;
          g.blade(bx, bz, f[0], f[1], hw, this.capNow, true);
          if (g.load >= this.capNow * 0.98) this._bulldoze(bx, bz, f, hw, cutY, d, true);
        }
        g.target = keep;
      }
      // going back with the bucket down on the ground: its flat bottom drags behind it — the bumps it
      // passes over are taken to its level and what it carries (and drags) fills the hollows; a full
      // load is dragged on back. Forward and back once or twice and the ground is level.
      if (dragging) {
        // (its bottom's level steadied as the edge's: the wheels going first over the bumps rock the
        // machine, not the drag; the firm ground ≤ 5 cm a pass, as going on)
        const b = L.lowWorld(new THREE.Vector3()), by = cutY - (e.y - b.y);
        if (by < Math.min(t.heightAt(b.x, b.z), t.orig[t.index(b.x, b.z)]) + R(0.2)) {
          // (what its back scrapes off is a roll of soil before it — not in the bucket: it fills the
          // hollows the bucket passes over and goes on with it; what is in the bucket stays in it)
          const keep = g.target, inB = g.carry; g.target = (px, pz) => Math.max(by, n0(px, pz) - R(0.05));
          g.carry = this._dragC || (this._dragC = new Float64Array(4));
          const back = [-f[0], -f[1]], m = -moved, n = Math.max(1, Math.ceil(m / (t.cell * 0.7)));
          for (let k = n - 1; k >= 0; k--) for (const d of [R(0.6), R(0.35), R(0.1)]) {
            const bx = e.x - f[0] * (d - m * k / n), bz = e.z - f[1] * (d - m * k / n);
            g.blade(bx, bz, back[0], back[1], hw, this.cap * 1.5, false);
          }
          g.carry = inB; g.target = keep;
          this._dragAt = { x: e.x - f[0] * R(0.7), z: e.z - f[1] * R(0.7), back, by, hw };
        }
      }
      // (the drag over: the roll before the bucket's back stays there, spread into the hollows round it)
      if (!dragging && this._dragC && this._dragC.some((v) => v > 0)) {
        const D = this._dragAt, inB = g.carry, keep = g.target;
        g.carry = this._dragC; g.target = () => D.by;
        g.drop(D.x, D.z, D.back[0], D.back[1], D.hw);
        g.carry = inB; g.target = keep; this._dragC.fill(0);
      }
      // curled back with the edge in the soil: what lies over it in the bucket's mouth goes in
      if (rx < 0 && L.tilt < 0.35 && g.load < this.cap && e.y < t.heightAt(e.x, e.z)) this._scoopStrip(e, f, L.bucketW / 2);
      if (rx >= 0) this._scooped?.clear();   // (a new curl: a new sliver)
      // (it lies on what is under it — the ground it has cut, a heap: the machine dipping into the cut
      // does not sink it through)
      // (standing, the bucket pressed into loose soil: what is under its bottom is pushed out to its sides)
      if (!moved && L.tilt > -0.45) this._displace(e, f);
      // the bucket bearing on the ground (lowered on it, its nose tipped down on it, the machine dipping
      // into its cut): it does not go in — the machine's front comes up on the rear wheels instead (up to
      // ≈20°; further the stick does nothing). After the cut and the push: what it goes through is gone.
      this._liftFor(t); L.edgeWorld(e);
      // (pressed down standing — on the ground, more when it lifts the front: the ground under its bottom
      // is pressed denser)
      if (ry > 0 && !moved && L.tilt > -0.45) {
        const b = L.lowWorld(new THREE.Vector3());
        if (b.y < this._bed(b) + R(0.03)) t.compactStep(e.x - f[0] * R(0.3), e.z - f[1] * R(0.3), f[0], f[1], L.bucketW, R(0.55), dt * (L.lift > 0.005 ? 1.2 : 0.4));
      }
      // tipped: it runs out over the lip as it tips — the more, the faster; into the body when it is
      // over it, else it falls and lands where it falls
      // (what it does not hold runs off its lip and its sides)
      if (L.tilt >= -0.45 && g.load > this.capNow * 1.02) this._spill(dt, e, f, g.load - this.capNow);
      if (L.tilt < -0.45 && g.load > 1e-9) this._pour(dt, e, f, hw);
      else if (this._intoTruck && g.load <= 1e-9) { this._intoTruck = false; app.ui?.toast(`В кузове ${(T.load * TRUCK_LOAD).toFixed(1).replace('.', ',')} из ${TRUCK_LOAD} м³`); }
      this._drag = moved > 0 && L.tilt > -0.45 && L.tilt < 0.15 && cutY < t.heightAt(e.x + f[0] * R(0.3), e.z + f[1] * R(0.3)) ? Math.min(1, g.load / this.cap) : 0;
      // (firm ground is heavy going: cutting it at ~0,1 m³/s it goes at half its speed)
      { const natV = ((g.natCut || 0) - nat0) * t.cellArea * MODEL_SCALE ** 3; if (natV > 0) this._drag = Math.min(1, Math.max(this._drag, natV / Math.max(dt, 1e-3) / 0.1)); }
      L.soil.material.setMix?.(this._mixW());
      L.load = Math.min(1, g.load / this.cap);
      app.sfx.scrapeLevel(this._drag > 0 ? 0.15 + Math.min(0.5, Math.abs(this.v) / SPEED * 0.3 + L.load * 0.2) : 0);   // (only the bucket cutting / pushing the soil scrapes)
      // (the grip: what is in front of the bucket, how full it is, how firm the ground it cuts)
      {
        let slip = 0;
        if (ly < 0) {
          const st = t.cell * 3, lw = L.lowWorld(new THREE.Vector3()), cy = Math.min(this.holdY ?? e.y, lw.y); let v = 0;
          for (let d = 0; d < R(0.7); d += st) for (let q = -hw; q <= hw; q += st) { const px = e.x + f[0] * d - f[1] * q, pz = e.z + f[1] * d + f[0] * q; if (!t.inside(px, pz)) continue; const o = t.heightAt(px, pz) - cy; if (o > 0) v += o; }
          // (an empty bucket goes into a loose heap easily, filling; a full one pushes what is in front of it — the windrow — and that is what stops it)
          const pileV = v * st * st * MODEL_SCALE ** 3, full = g.load >= this.capNow * 0.95 || L.tilt >= 0.15 || L.tilt <= -0.45,   // (shut or tipped right down it takes nothing in: all it meets is pushed)
           resist = pileV / (full ? 0.55 : 1.6) + (g.load / this.cap) * 0.2 + (this._drag || 0) * 0.4;
          slip = Math.max(0, Math.min(1, (resist - 1) / 0.6));
        }
        this._slip = (this._slip || 0) + (slip - (this._slip || 0)) * Math.min(1, dt * 3);
        if (this._slip > 0.6 && ly < 0) {
          // (spinning on the spot: the wheels turn, dig into the ground under them, throw it back)
          const spinD = -ly * SPEED * dt * this._slip;
          this._armGuard(() => L.update(dt, moved + spinD * 0.8));
          if (app.journal.pending) for (const w of L.wheels.slice(2)) {
            const p = L.body.localToWorld(w.at.clone()), i = t.index(p.x, p.z);
            if (!g.free(i, p.x, p.z)) continue;
            // (≈2 cm a second, loose or firm; a hole no deeper than ~25 cm under the plot as it was)
            const tmp = (this._rutC ||= new Float64Array(4)), dig = Math.max(0, Math.min(R(0.0007) * this._slip, t.nat[i] + t.loose[i] - (t.orig[i] - R(0.25))));
            if (dig > 0) for (let a = -R(0.12); a <= R(0.12); a += t.cell) { const px = p.x - f[1] * a, pz = p.z + f[0] * a; if (t.inside(px, pz)) g.cut(t.index(px, pz), dig, tmp); }
            const bx = p.x - f[0] * R(0.6), bz = p.z - f[1] * R(0.6);
            for (const m of [0, 1, 2, 3]) if (tmp[m] > 0) { if (t.inside(bx, bz)) t.deposit(bx, bz, tmp[m] * t.cellArea, R(0.3), 0, m); tmp[m] = 0; }
            t._touch(Math.max(0, Math.floor(t.toCellX(p.x)) - 12), Math.max(0, Math.floor(t.toCellZ(p.z)) - 12), Math.min(t.rx, Math.ceil(t.toCellX(p.x)) + 12), Math.min(t.rz, Math.ceil(t.toCellZ(p.z)) + 12));
          }
          if (!this._slipSaid) { this._slipSaid = true; app.ui?.toast('Колёса буксуют — слишком много перед ковшом. Отъедьте и возьмите меньше'); setTimeout(() => (this._slipSaid = false), 6000); }
        } else this._armGuard(() => L.update(dt, moved));
      }
    }
    const M = this.drv === 'truck' ? T : this.drv === 'excavator' ? this.exc : L, rig = app.rig, ex = this.drv === 'excavator', yawV = M.yaw + (ex ? this.exc.swing : 0);
    if (ex) this._cabInside(this.view === 'cab');
    if (this.drv === 'loader') this._loaderCab(this.view === 'cab');
    if (this.view === 'free') { this._mirrors(null); return; }   // (the camera left where it is)
    // the excavator's cab from inside (the owner, 2026-11-19): its own cab hidden, the real-size one round the driver's eyes shown, he
    // seated with his hands on the joysticks (as the sticks on the screen go) and his boots on the pedals; a finger off the sticks turns
    // the look (held where it is let go)
    const IC = ex ? this.cab : this.drv === 'loader' ? this.lcab : null;
    if (IC && this.view === 'cab' && IC.man) {
      if (!ex) this._mirrors(null);   // (no mirror over a skid steer's door)
      const G = IC.group; G.updateMatrixWorld(true);
      const sc = G.getWorldScale(new THREE.Vector3()).x;
      if (this._lookSet) { this.lookYaw = THREE.MathUtils.clamp((this.lookYaw || 0) + (rig.goal.yaw - this._lookSet[0]), -1.9, 1.9); this.lookPitch = THREE.MathUtils.clamp((this.lookPitch || 0) + (rig.goal.pitch - this._lookSet[1]), -0.9, 0.9); }
      // (looking at the bucket, not the knees: 0,3 down — the realist; the eye turns about the neck, 0,10 over it and 0,09 ahead of it, as
      // a head does; down no further than 1,2 rad)
      const Y = yawV + (this.lookYaw || 0), P = 0.3 + (this.lookPitch || 0), D = R(0.6), dir = new THREE.Vector3(Math.cos(Y) * Math.cos(P), -Math.sin(P), -Math.sin(Y) * Math.cos(P));
      const up = new THREE.Vector3(Math.cos(Y) * Math.sin(P), Math.cos(P), -Math.sin(Y) * Math.sin(P)), neck = G.localToWorld(new THREE.Vector3(0, -0.1, -0.09));
      const e = neck.addScaledVector(up, 0.1 * sc).addScaledVector(dir, 0.09 * sc);
      rig.setState({ target: [e.x + dir.x * D, e.y + dir.y * D, e.z + dir.z * D], yaw: Y - Math.PI / 2, pitch: P, dist: D }, true);
      // (the near plane close: the hands and the shoulders a hand's width from the eye are not cut)
      { const c = this.app.camera; this._near0 ??= c.near; if (c.near !== R(0.02)) { c.near = R(0.02); c.updateProjectionMatrix(); } }
      this._lookSet = [rig.goal.yaw, rig.goal.pitch];
      this._camYaw = null; rig.shakeKeep ??= rig.shake; rig.shake = false;
      // (wide, as the owner's photo from a cab: ~95° across — the bucket, the ground ahead, the hands and the knees in sight; on a tall phone the
      // height then is capped at 120°, past that the edges stretch)
      { const asp = Math.max(0.3, this.app.camera.aspect || 1), v = 2 * Math.atan(Math.tan(95 * Math.PI / 360) / asp) * 180 / Math.PI; this._fov(Math.min(120, Math.max(75, v))); }
      // (travelling — the pedals and levers go with the tracks, the joysticks stay in the middle: the realist)
      const drive = this.excMode === 'drive', [lx, ly] = this.stick.l, fw = THREE.MathUtils.clamp((this.v || 0) / R(1.3), -1, 1);
      const pedals = drive ? [THREE.MathUtils.clamp(fw + lx, -1, 1), THREE.MathUtils.clamp(fw - lx, -1, 1)] : [0, 0];
      // (a skid steer: the left stick drives, the right one works the arms and the bucket — both grips go as on the screen; the pedals stay)
      if (!ex) IC.pose({ l: this.stick.l, r: this.stick.r, pedals: [0, 0], look: this.lookYaw || 0 }, Math.min(0.2, dt));
      else IC.pose({ l: drive ? [0, 0] : this.stick.l, r: drive ? [0, 0] : this.stick.r, pedals, look: this.lookYaw || 0 }, Math.min(0.2, dt));
      void ly;
      return;
    }
    if (this.view === 'cab' || this.view === 'roof') {
      // from the driver's seat: looking ahead and down at where the bucket works (held still, no lag)
      const f = new THREE.Vector3(Math.cos(yawV), 0, -Math.sin(yawV)), roof = this.view === 'roof', seat = this.seatAt || (ex ? (roof ? [0.62, 1.75, 0.3] : [0.62, 1.2, 0.5]) : roof ? (this.drv === 'truck' ? [1.3, 2.75] : [0.85, 2.55]) : this.drv === 'truck' ? [1.45, 1.6] : [0.62, 1.75]);
      if (ex) M.root.updateMatrixWorld(true);
      // (the excavator's seat: in the cab on the house's left, in the model's metres — the house's own frame)
      const e = ex ? new THREE.Vector3(seat[0], seat[1], seat[2]).applyMatrix4(this.exc.house.matrixWorld) : new THREE.Vector3(seat[0] * R(1), seat[1] * R(1), 0).applyMatrix4(M.root.matrixWorld);
      const [la, ld] = this.lookAt || (ex ? (roof ? [5, 3.2] : [5, 2.4]) : roof ? (this.drv === 'truck' ? [5.5, 2.3] : [1.35, 2.4]) : this.drv === 'truck' ? [8, 1.2] : [2.6, 1.8]), ahead = R(la), drop = R(ld);   // (the loader: steep down — the bucket in the middle of the picture)
      rig.setState({ target: [e.x + f.x * ahead, e.y - drop, e.z + f.z * ahead], yaw: yawV - Math.PI / 2, pitch: Math.atan2(drop, ahead), dist: Math.hypot(ahead, drop) }, true);
      this._camYaw = null; rig.shakeKeep ??= rig.shake; rig.shake = false;
      this._fov(this.drv === 'truck' ? 70 : ex ? 80 : 92);   // (wide, as a camera in a cab: the bucket below and the way ahead both in sight)
      if (!ex) this._mirrors(M, f);
      return;
    }
    if (rig.shakeKeep != null) { rig.shake = rig.shakeKeep; rig.shakeKeep = null; }
    this._fov(null); this._mirrors(null);
    // the camera behind it (a finger turning it round keeps its turn)
    if (this._camYaw != null) this.camOff += rig.goal.yaw - this._camYaw;
    rig.goal.yaw = this._camYaw = yawV - Math.PI / 2 + this.camOff;
    const ahead = R(this.drv === 'truck' ? 1.5 : ex ? 3.5 : 2);   // (a little ahead of it: what it goes into is in sight)
    rig.goal.target.set(M.x + Math.cos(yawV) * ahead, M.y + R(0.8), M.z - Math.sin(yawV) * ahead); rig.clampTarget();
  }

  // ---- the excavator by hand ------------------------------------------------------------------------
  // «Копание» (ISO): the left stick turns the house (left / right) and works the stick (forward — out,
  // back — in); the right one the boom (up / down) and the bucket (left — curl in, right — open).
  // «Ход»: the left stick drives on the tracks (forward / back, turning on the spot), the right one
  // still the boom and the bucket. The teeth under the ground cut what is over them into the bucket
  // (up to its 0,4 m³); opened, the bucket lets it go — into the truck's body under it, else in a heap.
  // the excavator driven as a driver digs (the films; one day a button): the bucket opened — its teeth down — the stick out,
  // the boom lowered till the teeth are in (never pressed down on the bucket's back: the owner saw the heel hit the ground and
  // the machine rise), the stick drawn in with the boom holding the teeth 150–350 mm deep, the bucket curled, lifted, swung
  // round (`swing` rad: π — tipped behind it), opened, swung back. Returns the phase.
  // toStick: what it would do written to the sticks only (this.stick) — the game's own drive step moves the machine from them, as from a
  // thumb: the driver's hands in the cab and the sticks on the screen go with it (the films: «it is a game» — one source for all three)
  // aim { dig, dump }: the house's swings (rad) it digs at and tips at — a driver taking the next strip each time (the same spot again, the
  // bucket's back sat on the far lip of the last cut and its teeth hung over the hole: it heaved, dug nothing — the film's second scoop)
  excDrive(dt, swing = Math.PI, toStick = false, aim = null) {
    const E = this.exc, t = this.app.terrain; if (!E) return null;
    const A = (this._ad ||= { ph: 'reach', t: 0, sw: 0 }), L = E.lim || E.constructor.LIM, mm = (v) => v / 1000 / MODEL_SCALE;
    const teeth = E.teethWorld(new THREE.Vector3()), depth = t.inside(teeth.x, teeth.z) ? (t.heightAt(teeth.x, teeth.z) - teeth.y) : -1;
    const g = this.digG, cap = (1 / MODEL_SCALE) ** 3 * 0.4 / t.cellArea, full = g && g.load >= cap * 0.9;   // (not by holdShare: open, the bucket «holds» nothing yet)
    let lx = 0, ly = 0, rx = 0, ry = 0;
    const go = (ph) => { A.ph = ph; A.t = 0; A.open = false; A.relief = false; aim?.onPhase?.(ph); };
    const rad = () => Math.hypot(teeth.x - E.x, teeth.z - E.z), reachLy = () => { const d = rad() - mm(aim.reach); return d < -mm(150) ? -1 : d > mm(150) ? 0.6 : 0; };   // (a film counts its scoops by it — also in the steps it skips)
    A.t += dt;
    switch (A.ph) {
      // (the bucket set to its angle of attack: the bottom by the teeth ~30° to the ground, the heel up — the realist, 2026-12-09: it went in
      // «stood on its teeth», 60–75°; a film's driver only — a player sets it with the stick)
      case 'reach': { ly = E.stick > L.stick[0] + 0.08 ? -1 : 0; const at = aim ? this._attack(E, ATTACK.touch) : null; rx = at ? at.rx : E.curl > (this.adCurl ?? 0.2) + 0.04 ? 1 : E.curl < (this.adCurl ?? 0.2) - 0.04 ? -1 : 0; ry = depth > -mm(450) ? -1 : depth < -mm(900) ? 0.4 : 0; if ((!ly && (at ? Math.abs(at.err) < 0.06 : !rx)) || A.t > 2.6) go('lower'); break; }   /* (the bucket kept clear of the ground while it reaches: near it, the stick going out was held by it) */
      case 'lower': ry = depth > -mm(250) ? 0.3 : 1; ly = depth > -mm(250) ? (aim ? 0.6 : 0.5) : 0;   // (slowly the last bit: the teeth set in, the heel never pressed)
        if (aim) rx = this._attack(E, ATTACK.touch).rx;   // (in at a slant, the stick drawing in as the boom comes down: along ≥ down — the realist)
         if (depth > mm(120) || E.heave > 0 || E.boom <= L.boom[0] + 0.02 || A.t > 2.5) go('drag'); break;
      case 'drag': ly = 0.45 * (aim?.drag ?? 1); rx = aim ? Math.min(-0.25, this._attack(E, ATTACK.touch + (ATTACK.end - ATTACK.touch) * Math.min(1, A.t / 2)).rx) : -0.25;   // (the bucket turning in as it goes: the teeth 30–35° to the way at the start, 10–15° at the end, the heel off the cut) ry = depth < mm(aim ? 200 : 100) ? 0.4 : depth > mm(aim ? 330 : 250) ? -0.5 : 0; if (E.heave > 0) ry = -1;   // (a film's driver: 200–330 deep in sand — a 0,4 m³ bucket fills in 1,5–2,5 m of stroke: the realist)   // (a 2 m stroke, 100–250 deep: ~1,5 s to fill)
        // (the cut ends ~1 m before the tracks' front idler — under the machine the edge would fall in: the realist)
        if (full || E.stick >= L.stick[1] - 0.08 || Math.hypot(teeth.x - E.x, teeth.z - E.z) < mm(1850 + 1000) || A.t > 3) go('curl'); break;
      // (curled, lifted and swung together — a driver's one movement: the swing starts once the teeth are 0,3 m out of the ground,
      // the boom up only as far as clears the edge and the heap, ~1 m)
      case 'curl': rx = E.curl < L.curl[1] - 0.1 ? -1 : 0; ry = -1; ly = E.holdShare() < 0.97 && E.stick < L.stick[1] - 0.05 ? 1 : 0;   /* (the stick drawn in till the bucket holds it all: nothing spilt on the way) */ if (depth < -mm(300)) { A.sw = 0; go('swing'); } else if (A.t > 2) { A.sw = 0; go('swing'); } break;
      case 'swing': lx = 1; rx = E.curl < L.curl[1] - 0.1 ? -1 : 0; ly = E.holdShare() < 0.97 && E.stick < L.stick[1] - 0.05 ? 1 : 0; ry = depth > -mm(1100) && E.boom < L.boom[1] - 0.05 ? -1 : 0; A.sw += 1.0 * dt; if (aim) { lx = Math.min(1, Math.max(0.15, (E.swingGoal - aim.dump) * 4)); if (aim.lift) { ry = depth > -mm(aim.lift) && E.boom < L.boom[1] - 0.05 ? -1 : 0; if (depth > -mm(aim.lift * 0.6)) lx = Math.min(lx, 0.25); else if (aim.reach) ly = reachLy(); } if (E.swingGoal <= aim.dump + 0.01) go('dump'); } else if (A.sw >= swing) go('dump'); break;
      case 'dump': ly = E.stick > -0.1 ? -1 : 0; ry = depth > -mm(aim?.lift || 1500) && E.boom < L.boom[1] - 0.05 ? -1 : 0; rx = depth < -mm(900) && E.stick < 0.15 ? 1 : 0;
        // (loading a truck: the teeth brought down to `dumpH` over the ground — 0,4 m over its sides — and out to `reach`, then opened: tipped from
        // 3 m it splashed over the sides, a heap by the wheel — the realist)
        if (aim?.dumpH) { const dh = -depth - mm(aim.dumpH); ry = dh > mm(80) ? 0.6 : dh < -mm(80) ? -0.6 : 0; if (aim.reach) ly = reachLy(); const there = Math.abs(dh) < mm(250) && (!aim.reach || Math.abs(rad() - mm(aim.reach)) < mm(300)); if (!A.open && (there || A.t > 2.5)) { A.open = true; this._openAt = { t: +A.t.toFixed(2), there, dh: Math.round(dh * MODEL_SCALE * 1000), r: Math.round((rad() - mm(aim.reach || 0)) * MODEL_SCALE * 1000) }; } if (A.open && !A.relief && E.curl <= L.curl[0] + 0.03) { A.relief = true; this.app.sfx?.play?.('hydraulic', { vol: 0.2, at: E.root.position, gap: 0 }); }   /* (the ram at its end: the relief valve's hiss) */ rx = A.open ? (aim.slow ? 0.35 : 1) : 0; if (A.open) { ry = 0; ly = 0; } }   /* (held still while it opens: one heap, not two with the floor between — the realist; aim.slow: let out, a stream for 2–4 s) */   /* (the stick out and the bucket high first: opened close in, its teeth swung into the ground) */   /* (held over the heap it grows: the bucket tips right out) */ if (((E.curl <= L.curl[0] + 0.25 || (this.digG?.load ?? 0) < cap * 0.03) && A.t > 0.6) || A.t > 4) { A.sw = 0; go('back'); } break;
      // (swung back with the boom coming down and the stick going out on the way)
      case 'back': lx = aim ? -Math.min(1, Math.max(0.15, (aim.dig - E.swingGoal) * 4)) : -1; A.sw += 1.0 * dt; ry = depth < -mm(700) && !(aim?.lift && E.swingGoal < aim.dump + 0.7) ? 0.5 : 0; ly = E.stick > L.stick[0] + 0.08 ? -1 : 0; rx = E.curl > (this.adCurl ?? 0.2) + 0.04 ? 1 : 0; if (aim ? E.swingGoal >= aim.dig - 0.01 : A.sw >= swing) go('reach'); break;
    }
    if (toStick) { this.stick = { l: [lx, ly], r: [rx, ry] }; return A.ph; }
    this._excStep(dt, lx, ly, rx, ry);
    return A.ph;
  }

  // the stick to give the bucket to bring its angle of attack (the bottom by the teeth to the ground, rad) to `goal`: { rx, err, ang }
  _attack(E, goal) {
    const b0 = E.bottomWorld(); if (!b0) return { rx: 0, err: 0, ang: 0 };
    const c = E.curl; E.bucketP.rotation.x = c + 0.02; const b1 = E.bottomWorld(); E.bucketP.rotation.x = c; E.root.updateMatrixWorld(true);
    const g = (b1.ang - b0.ang) / 0.02, err = b0.ang - goal;
    // (curlGoal goes by −rx·1,2·dt: the angle back to the goal at ~3/s)
    return { rx: Math.abs(g) > 1e-3 ? Math.max(-1, Math.min(1, err / g * 6)) : 0, err, ang: b0.ang };
  }
  _excStep(dt, lx, ly, rx, ry) {
    this._rxNow = rx;
    const app = this.app, t = app.terrain, E = this.exc;
    const g = (this.digG ||= new Grader(app)); this._teethY = E.teethWorld(new THREE.Vector3()).y;
    g.free = (i, x, z) => t.zone[i] !== 1 && (t.conc[i] <= 1e-6 || t.thinStain(i) || t.wetSpill(i)) && t.top[i] <= 0 && !(t.lid && t.lidded(i, this._teethY)) && (!this.out || this.out(x, z) === true);
    const cap = R(1) ** 3 * 0.4 / t.cellArea;   // (a 13 t machine's bucket: 0,4 m³)
    // (the bucket's points before anything moves this step — driven too: the owner's screen recording, 2026-11-19 — driven into a heap,
    // it went through the bucket's walls: the shove took its «before» after the machine had moved, and saw no move)
    const lipOf = () => { const tp = E.teethWorld(new THREE.Vector3()), hy = E.yaw + E.swing, ux = Math.sin(hy), uz = Math.cos(hy), hw = E.bucketW / 2, out = []; for (let k = -4; k <= 4; k++) out.push(new THREE.Vector3(tp.x + ux * hw * k / 4, tp.y, tp.z + uz * hw * k / 4)); return out; };
    const start0 = { hp: E.hardPoints(), lip: lipOf(), ip: E.interiorPoints ? E.interiorPoints() : [] }; start0.pp = E.pushPoints ? E.pushPoints() : start0.hp;
    if (this.excMode === 'drive') {
      this.v += (-ly * R(1.3) - this.v) * (1 - Math.exp(-dt * 3));
      if (Math.abs(this.v) < R(0.01) && !ly) this.v = 0;
      let yaw = E.yaw - lx * 0.8 * dt, nx = E.x + Math.cos(yaw) * this.v * dt, nz = E.z - Math.sin(yaw) * this.v * dt;
      // (up to what it meets, 0–30 mm short — not a stop in the air: the last free place of the step)
      if (this.v || lx) (this.shove ||= new Shove(this)).push('excavator', E, nx, nz, yaw);
      const fE = (this.v || lx) ? this._reach('excavator', E, nx, nz, yaw) : 0;
      if (fE > 0 && fE < 1) { nx = E.x + (nx - E.x) * fE; nz = E.z + (nz - E.z) * fE; yaw = E.yaw + (yaw - E.yaw) * fE; this._knock('excavator', E, this.v); this._excHit = true; }
      if ((this.v || lx) && fE > 0) {
        // (the bucket goes with the machine: its back, bottom and sides shove a heap on as it drives — the owner: driven into a heap,
        // the bucket's back went through it; the arm only shoved when it moved)
        // (as the loader's bucket does: what is loose over the bucket's bottom, in its footprint, carried on to before its leading
        // face — point by point shoving moved the soil inside the footprint back and forth, the heap stayed (the test))
        const hitP = () => { let w = 0; for (const q of [...E.hardPoints(), E.teethWorld(new THREE.Vector3())]) w = Math.max(w, this._inObst(q)); return w; }, hit0 = hitP();
        const keep = [E.x, E.z, E.yaw]; E.place(t, nx, nz, yaw);
        const hit1 = hitP();   // (its arm and bucket carried into a cab, a body's side, masonry, a site's thing: it stops — the realist)
        if (this._tooSteep('excavator', E, keep) || (hit1 > R(0.03) && hit1 > hit0 + 1e-6)) { E.place(t, ...keep); this.v = 0; }
        else {
          this._tracks('excavator', Math.hypot(nx - keep[0], nz - keep[1]) + Math.abs(yaw - keep[2]) * R(1));   // (the tracks press the ground)
          const mx = E.x - keep[0], mz = E.z - keep[1], ml = Math.hypot(mx, mz), P = E.pushPoints ? E.pushPoints() : E.hardPoints();
          if (ml > 1e-9 && P.length) {
            const f = [mx / ml, mz / ml]; let fr = -Infinity, bk = Infinity, by = Infinity, cs = 0;
            for (const q of P) { const a = q.x * f[0] + q.z * f[1]; fr = Math.max(fr, a); bk = Math.min(bk, a); by = Math.min(by, q.y); cs += -q.x * f[1] + q.z * f[0]; }
            cs /= P.length; const fx0 = f[0] * fr - f[1] * cs, fz0 = f[1] * fr + f[0] * cs;
            // (its mouth leading — open toward the way it goes: what it meets goes into it, up to its fill; the rest is shoved on — the
            // realist: its back leading shoves a windrow, its mouth leading fills)
            { let cx = 0, cy = 0, cz = 0; for (const q of P) { cx += q.x; cy += q.y; cz += q.z; } const mo = E.mouthWorld ? E.mouthWorld(new THREE.Vector3()) : null;
              const nxm = mo ? mo.x - cx / P.length : 0, nzm = mo ? mo.z - cz / P.length : 0, nl = Math.hypot(nxm, nzm);
              let room = cap * E.holdShare() - g.load - this._lumpL();
              if (nl > 1e-9 && (nxm * f[0] + nzm * f[1]) / nl > 0.3 && room > 0) {
                const hwB = (E.bucketW || R(1)) / 2; let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
                for (let d = 0; d <= fr - bk && room > 0; d += t.cell * 0.7) for (let q2 = -hwB; q2 <= hwB && room > 0; q2 += t.cell * 0.7) {
                  const px = fx0 - f[0] * d - f[1] * q2, pz = fz0 - f[1] * d + f[0] * q2; if (!t.inside(px, pz)) continue;
                  const i = t.index(px, pz); if (!g.free(i, px, pz)) continue;
                  const over = Math.min(t.nat[i] + t.loose[i] - by, t.loose[i]), take = Math.min(over, room); if (!(take > 1e-7)) continue;
                  g.cut(i, take); room -= take; const ix = i % t.nx, iz = (i / t.nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz);
                }
                if (x1 >= 0) t._touch(Math.max(0, x0 - 1), Math.max(0, z0 - 1), Math.min(t.rx, x1 + 1), Math.min(t.rz, z1 + 1));
              } }
            for (let d = 0; d <= fr - bk + t.cell; d += t.cell * 0.7) this._bulldoze(fx0 - f[0] * d, fz0 - f[1] * d, f, (E.bucketW || R(1)) / 2, by, d, true);
          }
        }
      } else { if (this.v) this._knock('excavator', E, this.v); this.v = 0; }
      if (this._excHit) { this._excHit = false; this.v = 0; }
    } else {
      const bog = Math.max(0.2, 1 - (this._pushLoad || 0) / 1.0);   // (shoving a heap: slower, down to a fifth at 1 m³ before it — the realist)
      this._pushLoad = (this._pushLoad || 0) * Math.exp(-dt * 1.2);
      { const sg0 = E.swingGoal, sg1 = sg0 - lx * 1.0 * dt * bog;   // (1 rad/s: a 13–20 t machine's slew — the realist)
        // (its tail — the counterweight — swung into a column, a shaft, masonry, a site's thing: the house stops at it, up to it — the
        // realist, 362)
        if (lx && this._tailHit(E, sg1)) {
          let lo = 0, hi = 1; for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (this._tailHit(E, sg0 + (sg1 - sg0) * m)) hi = m; else lo = m; }
          E.swingGoal = sg0 + (sg1 - sg0) * lo; if (!this._tailT || this.app.clock - this._tailT > 0.6) { this._tailT = this.app.clock; this.app.sfx?.play?.('metal_hit', { vol: 0.5, at: E.root.position, gap: 0.3 }); }
        } else E.swingGoal = sg1; }
      E.stickGoal += ly * 0.7 * dt * bog;
    }
    E.boomGoal -= ry * 0.55 * dt * (1 - 0.15 * (E.load || 0));   // (a full bucket lifts 10–20 % slower — the realist)
    E.curlGoal -= rx * 1.2 * dt;
    // the ground under what goes into it: how deep the deepest of the points is in it
    // (the FIRM ground holds the bucket — its own soil, concrete — not what is loose on it: a heap is shoved, not leant on)
    const firm = (x, z) => t.firmAt(x, z);   // (its own ground and concrete, as smooth as the surface — no heap in it)
    const under = (P) => { let w = 0; for (const q of P) if (t.inside(q.x, q.z)) w = Math.max(w, firm(q.x, q.z) - q.y); return w; };
    const inO = (P) => { let w = 0; for (const q of P) w = Math.max(w, this._inObst(q)); return w; };   // (what stands on it — masonry, the site's things: held from below as from above)   // (the ground — and what stands on it: masonry, the site's things — holds the bucket)
    // (a lump of set concrete lying there holds it as the ground does — the teeth bear on it, then it cracks: `_bear`; the realist)
    const LV = app.lumpView, inL = (P) => LV ? LV.solidDepth(P) : { d: 0 }, lump0 = inL([...E.hardPoints(), E.teethWorld(new THREE.Vector3())]).d;
    const pose0 = E.pose(), obst0 = inO([...E.hardPoints(), E.teethWorld(new THREE.Vector3())]), deep0 = under(E.hardPoints()), deepS0 = under(E.stickPoints()), before = E.teethWorld(new THREE.Vector3()), tDeep0 = under([before]);
    // (the line of its teeth across its width, before and after the move: what leads a sideways slew through a heap)
    const lip = () => { const tp = E.teethWorld(new THREE.Vector3()), hy = E.yaw + E.swing, ux = Math.sin(hy), uz = Math.cos(hy), hw = E.bucketW / 2, out = []; for (let k = -4; k <= 4; k++) out.push(new THREE.Vector3(tp.x + ux * hw * k / 4, tp.y, tp.z + uz * hw * k / 4)); return out; };
    const hp0 = E.hardPoints(), lip0 = lip(), pp0 = E.pushPoints ? E.pushPoints() : hp0;
    E.update(dt);
    const p = E.teethWorld(new THREE.Vector3()), mv = p.clone().sub(before), moving = mv.length() > R(0.00005);
    // (digging: the teeth leading — the way they go as it curls in — not full, not tipped)
    // (full, it still cuts while it is in no deeper than 85 % of its depth: what does not fit runs out over its lip —
    // a driver drags a full bucket on so; deeper, the ground holds it)
    const hold = Math.max(0, cap * E.holdShare() - this._lumpL()), bucketDeep = R(1.0) * 0.8, full = g.load >= hold * 0.98;
    const edge = E.cutDir(new THREE.Vector3()), lead = E.edgeDir(new THREE.Vector3()), mvl = mv.length() || 1, ahx = p.x + mv.x / mvl * t.cell * 2, ahz = p.z + mv.z / mvl * t.cell * 2, teethIn = (t.inside(ahx, ahz) && t.heightAt(ahx, ahz) > p.y + R(0.01)) || (t.inside(p.x, p.z) && t.heightAt(p.x, p.z) > p.y + R(0.01)), cutting = moving && !E.open && teethIn && (!full || tDeep0 < bucketDeep * 0.85) && mv.dot(edge) > mv.length() * 0.2 && mv.dot(lead) > mv.length() * 0.42;   // (and its teeth in the ground, or the ground just ahead of them over them: over it all, they cut nothing)   // (the teeth going where they point — as the bucket curls in; its back first only pushes)
    // (and its teeth leading the way it goes — within ~65° of it (the realist): the owner, 2026-11-19 — curled right in and drawn toward
    // the cab, the teeth went the way they cut (their arc's tangent) though pointing up, across the way: it filled at once, shut. Curled
    // and lifted at a stroke's end, or cutting a face upward, the teeth still lead: it cuts)
    // (its mouth not facing the way it goes — curled so it faces up, drawn teeth first: it skims — what is over its teeth goes in, what
    // its body meets below them is shoved, not taken (the owner, 2026-11-19: shut, drawn toward the cab, «it fills at once»); its mouth
    // facing the way it goes, as it digs — all it goes through is the cut, into it)
    const ov = E.openVec?.(new THREE.Vector3()), skim = cutting && !!ov && mv.dot(ov) < mv.length() * 0.35;
    this._excCut = cutting;   // (for a lump of concrete in its way: world/lumps.js)
    // (the owner: its back, bottom and sides shove what is loose — heaps, spoil — as it moves or slews; not cutting, its teeth too:
    // swung sideways through a heap, they go first)
    // (the bucket's back, bottom and sides shove what is over them — dense across its width (pushPoints), not the shell's sparse vertices)
    { const pp1 = E.pushPoints ? E.pushPoints() : E.hardPoints(), st0 = E.stickPoints(); if (!cutting || skim) this._excShove([...start0.pp, ...start0.hp, ...start0.lip, ...start0.ip], [...pp1, ...E.hardPoints(), ...lip(), ...(E.interiorPoints ? E.interiorPoints() : [])], p, skim); else this._excPush(hp0, E.hardPoints(), p); }   // (shoving: all its shell, not its back, bottom and sides alone — the owner, 2026-11-19: a heap showed through the bucket's top and hood, outside the footprint)
    // (what goes in a step: no faster than the realist's rate — the mouth's width × its speed × the height cut, ~0,5 m³/s for a 0,4 m³
    // bucket: a step's fill a jump otherwise, its heap leaping up)
    let budget = R(1) ** 3 * 0.55 * dt / t.cellArea;
    if (cutting && t.inside(p.x, p.z)) {
      const hy = E.yaw + E.swing, ux = Math.sin(hy), uz = Math.cos(hy), hw = E.bucketW / 2, depth = R(1.0) * 0.8;
      let any = false, x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
      // (the cut over every cell the edge and the body pass, once a cell (the deepest asked), the whole width at once — the step's rate
      // or the bucket's room short: every cell cut less, not some bands cut and some left standing between: thin walls of ground — the
      // owner's «колья», the realist)
      const cuts = new Map(), want = (i, d) => { if (d > 1e-7 && d > (cuts.get(i) || 0)) cuts.set(i, d); };
      for (let q = -hw; q <= hw; q += t.cell * 0.5) {
        const px = p.x + ux * q, pz = p.z + uz * q; if (!t.inside(px, pz)) continue;
        const i = t.index(px, pz); if (!g.free(i, px, pz)) continue;
        // (what lies over the teeth, as high as the bucket is deep: into it — what is higher stays)
        const s = t.nat[i] + t.loose[i], d = Math.min((s - p.y) * Math.min(1, mv.length() / t.cell), depth);   // (the column over its teeth as far as they went this step, not a whole cell's row each step)
        want(i, d);
      }
      // (the teeth's furrows: 5 teeth across, ~ every 200 mm — each tooth a little deeper than the edge, 30 mm: the floor of the cut
      // grooved along the way, not glassy (the realist, 357: «в следе 5–6 борозд глубиной 20–40 мм»); shallower than a fin, they stay)
      const tooth = (q) => { const f = (q + hw) / (2 * hw) * 5 - 0.5, d = Math.abs(f - Math.round(f)) * (2 * hw) / 5; return Math.round(f) >= 0 && Math.round(f) <= 4 && d < t.cell * 0.6; };
      if (!skim) for (let k = 0; k < 5; k++) { const q = -hw + (k + 0.5) * (2 * hw) / 5, px = p.x + ux * q, pz = p.z + uz * q; if (!t.inside(px, pz)) continue;
        const i = t.index(px, pz); if (!g.free(i, px, pz)) continue; const s = t.nat[i] + t.loose[i]; if (s > p.y && t.nat[i] > p.y) want(i, Math.min(s - p.y + R(0.035), depth)); }
      // (and what the bucket's body goes through behind its teeth on the stroke: into it too — the bucket
      // is the cut; not the stick's end, that is held by the ground)
      // (each point of it in the ground: a line across the bucket's width there, down to it — the cut as
      // wide as the bucket, its walls straight)
      // (the bucket's body behind its teeth: its lowest line along it, bin by bin — the bins it leaves out filled
      // between their neighbours — cut across all its width: the cut is the bucket's own shape, smooth, no ribs)
      if (!skim) { const lx = uz, lz = -ux, bin = t.cell, low = new Map();
        // (the bucket's underside swept over the step, not where it is at its end: it turns and moves a cell or more a frame — the cells
        // between two of its places stood as ridges, crumbled after (the realist, 357-2): its shell at the step's start, at its end and between)
        // (as many places between as its points moved — 4 to 8, one every 5 cm; a jump over 1,5 m is the machine put elsewhere)
        const shNow = E.shellPoints(), shift = this._shellPrev && this._shellPrev.length === shNow.length ? Math.max(...shNow.map((q, k) => q.distanceTo(this._shellPrev[k]))) : Infinity;
        const shPrev = shift < R(1.5) ? this._shellPrev : null, nS = shPrev ? Math.min(8, Math.max(4, Math.ceil(shift / R(0.05)))) : 0;
        const swept = [p, ...shNow]; if (shPrev) for (let k = 0; k < shNow.length; k++) for (let j = 0; j < nS; j++) swept.push(shPrev[k].clone().lerp(shNow[k], j / nS));
        for (const c of swept) { if (!t.inside(c.x, c.z)) continue; const k = Math.round(((c.x - p.x) * lx + (c.z - p.z) * lz) / bin); low.set(k, Math.min(low.get(k) ?? Infinity, c.y)); }
        const ks = [...low.keys()].sort((a, b) => a - b);
        for (let n = 0; n + 1 < ks.length; n++) for (let k = ks[n] + 1; k < ks[n + 1]; k++) low.set(k, low.get(ks[n]) + (low.get(ks[n + 1]) - low.get(ks[n])) * (k - ks[n]) / (ks[n + 1] - ks[n]));
        for (const [k, y] of low) {
          const cx = p.x + lx * k * bin, cz = p.z + lz * k * bin;
          for (let q = -hw; q <= hw; q += t.cell * 0.5) {
            const px = cx + ux * q, pz = cz + uz * q; if (!t.inside(px, pz)) continue;
            const i = t.index(px, pz); if (!g.free(i, px, pz)) continue;
            want(i, t.nat[i] + t.loose[i] - y + (tooth(q) && t.nat[i] > y ? R(0.035) : 0));   // (furrows only in the native ground: in loose soil they run in)
          }
        } }
      { let tot = 0; for (const d of cuts.values()) tot += d;
        const k = tot > 0 ? Math.max(0, Math.min(1, budget / tot, (cap * 1.3 - g.load - this._lumpL()) / tot)) : 0;
        if (k > 0) for (const [i, d] of cuts) { g.cut(i, d * k); any = true; const ix = i % t.nx, iz = (i / t.nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); }
        budget -= tot * k; }
      this._shellPrev = E.shellPoints().map((q) => q.clone());
      if (any) { app.sfx.play('gravel_dig', { gap: 0.45, at: p }); t._touch(Math.max(0, x0 - 2), Math.max(0, z0 - 2), Math.min(t.rx, x1 + 2), Math.min(t.rz, z1 + 2)); if (Math.random() < 0.3) app.particles?.emit(p.clone(), new THREE.Vector3((Math.random() - 0.5) * R(0.3), R(0.4), (Math.random() - 0.5) * R(0.3)), 0, R(0.03 + Math.random() * 0.03), 0, 0, 0); }
    }
    // the ground holds: the bucket's shell and the stick's end do not go into it (nor the teeth, but along
    // their cut). Pressed down on it with the boom, the machine's front comes up on the rear of its tracks
    // (to ≈10°); further — or any other way into it — the move does not happen.
    {
      // (on the stroke the bucket is the cut: only the stick's end is held then)
      const tol = R(0.03), deep = cutting ? under(E.stickPoints()) : under(E.hardPoints()), tDeep = cutting ? 0 : under([p]);
      // (a move that lifts the bucket is never held: pressed in, its front up, the boom raised must get it out — the front coming
      // down first would put the teeth deeper for a frame, and the machine would stay stuck)
      const lift = p.y > before.y + R(0.0003) && ry < 0;
      const obst = inO([...E.hardPoints(), p]), LD = inL([...E.hardPoints(), p]), badL = LD.d > tol && LD.d > lump0 + 1e-6, bad = badL || (obst > tol && obst > obst0 + 1e-6) || (!lift && ((deep > tol && deep > (cutting ? deepS0 : deep0) + 1e-6) || (tDeep > tol && tDeep > tDeep0 + 1e-6)));
      if (bad) {
        this._bad = { deep: +(deep / R(0.001)).toFixed(0), tDeep: +(tDeep / R(0.001)).toFixed(0), deep0: +(deep0 / R(0.001)).toFixed(0), obst: +(Math.max(0, ...E.hardPoints().map((q) => this._inObst(q))) / R(0.001)).toFixed(0), cutting };   // (what held it last: for the tests)
        let ok = false;
        if (!cutting && ry > 0 && E.boom < pose0[1]) for (let h = E.heave + 0.01; h <= (badL ? 0.035 : 0.18) && !ok; h += 0.005) { E.heave = h; E._apply(); ok = under(E.hardPoints()) <= Math.max(tol, deep0) && (cutting || under([E.teethWorld(new THREE.Vector3())]) <= Math.max(tol, tDeep0)) && inL([...E.hardPoints(), E.teethWorld(new THREE.Vector3())]).d <= Math.max(tol, lump0); }   // (on a slab of concrete the front rises 50–150 mm, then it stalls: the realist)
        if (!ok) { E.setPose(pose0); if (!this._thudT || performance.now() - this._thudT > 900) { this._thudT = performance.now(); app.sfx.play('metal_hit', { at: p, vol: 0.45 }); } }
        E.swingGoal = E.swing; E.boomGoal = E.boom; E.stickGoal = E.stick; E.curlGoal = E.curl;
        if (badL) { const r = app.objects.get(LD.id); if (r) this._bear(dt, r, LD.at, E.bucketW); }
      } else if (this._bounce) {
        // (it cracked: the front drops back on its tracks with a rock or two, 0,3–0,4 s — the bucket goes down through the break)
        const B = this._bounce; B.t += dt; E.heave = B.t > 0.4 ? 0 : B.h * Math.exp(-B.t * 9) * Math.abs(Math.cos(B.t * 22)); E._apply();
        if (B.t > 0.4) { this._bounce = null; app.sfx.play('stone', { at: E.root.position, vol: 0.4 }); }
      } else if (E.heave > 0 && ry <= 0) {
        // (let go or lifted: the front comes down again, as far as the bucket lets it)
        const h0 = E.heave; E.heave = Math.max(0, h0 - dt * 0.5); E._apply();
        if (under(E.hardPoints()) > Math.max(tol, deep)) { E.heave = h0; E._apply(); }
        else if (h0 > 0.02 && E.heave === 0) app.sfx.play('stone', { at: E.root.position, vol: 0.4 });
      }
    }
    // (what it does not hold turned as it is runs out over its lower lip — a little tipped: the heap's top; opened:
    // all of it — into the body of the truck under it, else onto the ground)
    // (dug soil is a little sticky: it starts to run only when there is a few per cent more than the bucket holds turned
    // so; once running, it runs down to what it holds)
    const holdNow = Math.max(0, cap * E.holdShare() - this._lumpL());   // (the lumps in it take their room: the soil over runs out)
    if (g.load <= holdNow + 1e-9) { this._excRun = false; this._lipPrev = null; }
    if (g.load > holdNow + (this._excRun ? 1e-9 : cap * 0.04)) {
      // (one tipping: its landing is one blow, one sound — however its flow pauses: a new one only when the bucket has been filled since, or shut for longer than 0,8 s. The run ended by
      // itself where the bucket for a moment held what was left, and the rest of the same bucketful counted, and boomed, as another — 437)
      if (!this._excRun && (!(g.load <= (this._spillLow ?? -1) + cap * 0.02) || (app.clock || 0) - (this._spillT ?? -9) > 0.8)) this._spillId = (this._spillId || 0) + 1;
      this._excRun = true;
      const m = E.lipWorld(new THREE.Vector3()), T = this.truck, part = g.load - holdNow < cap * 0.006 ? (g.load - holdNow) / g.load : Math.min(1, ((g.load - holdNow) / g.load) * Math.min(1, dt * 6) + (holdNow < cap * 0.02 ? dt * 1.5 : 0));   // (the last of it at once — no endless trickle)
      let into = false;
      if (T?.loaded && T.root.visible) { const q = T.root.worldToLocal(m.clone()), b = T.bodyBox; into = q.x > b.min.x && q.x < b.max.x && q.z > b.min.z && q.z < b.max.z && m.y > T.y + b.min.y; }
      const take = [0, 0, 0, 0, 0]; for (let k = 0; k < 5; k++) { take[k] = g.carry[k] * (g.load * part < 1e-9 ? 1 : part); g.carry[k] -= take[k]; }
      this._spillT = app.clock || 0; this._spillLow = g.carry.reduce((a, b) => a + b, 0);
      const v = take.reduce((a, b) => a + b, 0);
      // (into the body: its sound where it lands, as it lands — the truck's `onLand`; on the ground, as it leaves the lip)
      if (!into) {
        // (one blow a tipping, when it has fallen; after it — the stream, as loud as it flows)
        const fall = Math.sqrt(2 * Math.max(0, m.y - t.heightAt(m.x, m.z)) * MODEL_SCALE / 9.81);
        if (this._gndId !== this._spillId) { this._gndId = this._spillId; this._gndT = (app.clock || 0) + fall; const at = m.clone(); app.sfx._after(fall, () => app.sfx.play('soil_dump', { gap: 0, at })); }
        else if ((app.clock || 0) > this._gndT + 0.3) app.sfx.loop('exc-pour', 'sand_pour', Math.min(0.3, 0.08 + v * t.cellArea * MODEL_SCALE ** 3 / Math.max(dt, 1e-3) * 0.5), 1, m, true);
      }
      if (into) {
        // (all of it into the body: what the body does not hold at its angle runs over its sides — the truck's own)
        const inT = v * t.cellArea * MODEL_SCALE ** 3, fr = inT / TRUCK_LOAD, rate = fr / Math.max(dt, 1e-3);
        T.addMix(take, fr);
        const across = new THREE.Vector3(Math.sin(E.yaw + E.swing), 0, Math.cos(E.yaw + E.swing));
        T.pourLine(m, across, E.bucketW / 2, fr, { kind: 'exc', rate, fast: (this._rxNow ?? 1) > 0.6, id: this._spillId });   // (at once or let out: by how the bucket is opened — the stick)
        // (a curtain the lip's width down to where it lands — sand leaves a bucket as one mass, not as grains: the realist, 2026-12-09;
        // as thick as it flows: 0,08–0,25 m tipped at once, 0,03–0,06 m let out slowly)
        { const land = m.clone(); land.y = T.surfaceAt(land); const col = this._mixOf(take).clone();
          const th = Math.max(R(0.03), Math.min(R(0.25), R(0.03) + rate * R(0.6)));
          const SS = (this.streams ||= new Streams(app.scene)); SS.dense(1); SS.set(1, m, land, E.bucketW * 0.9, col.multiplyScalar(0.6), Math.min(1, 0.3 + rate * 3), across, th); }   // (lit as the heap is: ×0,6 — it came out pale, a sheet of light)
        // (clods 50–200 mm, 6–15 a bucketful, falling with it and breaking where they land — their volume is in the curtain's)
        this._clodAcc = (this._clodAcc || 0) + 9 * fr / 0.2;
        const cc = this._mixOf(take), ccol = [cc.r * 0.8, cc.g * 0.8, cc.b * 0.8];   // (their own colour, plain — the heap's wet sand; drawn ×2,2 over the photo they came white)
        for (; this._clodAcc >= 1; this._clodAcc--) { const lp = E.lipWorld(new THREE.Vector3(), Math.random() * 2 - 1); let mm = 0, u = Math.random() * v; for (; mm < 4 && u > take[mm]; mm++) u -= take[mm];
          app.particles?.emit(lp, new THREE.Vector3((Math.random() - 0.5) * R(0.3), -R(0.4 + Math.random() * 0.6), (Math.random() - 0.5) * R(0.3)), 0, R(0.025 + Math.random() * 0.075), 0, 0, mm, true, ccol); }
      } else {
        // (onto the ground: it falls off all the lip's width as clods and crumbs, each with its share — the ridge under it
        // grows where they land, not before they get there)
        // (it leaves the teeth along the bottom, 0,5–1,2 m/s, with the bucket's own way — the ridge a little past the
        // plumb of the lip; dug soil comes as clods of all sizes: many small, some fist-big, a few 200–300 mm; sand fine)
        const P = app.particles, N = Math.max(1, Math.min(28, Math.round(v / Math.max(1e-12, cap) * 240))), crumbs = v > cap * 0.002;
        const lp0 = E.lipWorld(new THREE.Vector3()), lv = this._lipPrev ? lp0.clone().sub(this._lipPrev).divideScalar(Math.max(dt, 1e-3)) : new THREE.Vector3(); this._lipPrev = lp0;
        if (lv.length() > R(3)) lv.setLength(R(3));
        const dir = E.spillDir(new THREE.Vector3()), sand = take[1] > v * 0.5, sz = [], ms = [];
        for (let q = 0; q < N; q++) { const u = Math.random(); sz.push(sand ? R(0.01 + Math.random() * 0.02) : u < 0.7 ? R(0.03 + Math.random() * 0.03) : u < 0.95 ? R(0.08 + Math.random() * 0.07) : R(0.2 + Math.random() * 0.1));
          let m = 0, w = Math.random() * v; for (; m < 4 && w > take[m]; m++) w -= take[m]; ms.push(m); }
        const s3 = sz.reduce((a, b) => a + b ** 3, 0) || 1;
        for (let q = 0; q < N; q++) { const lp = E.lipWorld(new THREE.Vector3(), Math.random() * 2 - 1), m = ms[q], share = v * sz[q] ** 3 / s3 * t.cellArea;
          if (!P || !crumbs || !t.inside(lp.x, lp.z)) { if (t.inside(lp.x, lp.z)) t.deposit(lp.x, lp.z, share, R(0.22), 0, m); continue; }
          const vel = dir.clone().multiplyScalar(R(0.5 + Math.random() * 0.7)).add(lv).add(new THREE.Vector3((Math.random() - 0.5) * R(0.2), 0, (Math.random() - 0.5) * R(0.2)));
          P.emit(lp, vel, share, sz[q] / 1.0, m === 1 ? 0 : 0.06, 0, m, true); }
      }
      // (into the truck: no small crumbs — 4–10 mm grains seen from 8 m were pixels, ~1000 a bucketful: the curtain and the clods above)
      if (g.load < cap * 0.01) g.carry.fill(0);
    }
    E.load = Math.min(1, (g.load + this._lumpL()) / cap);
    // (the soil in it as it lies: level in it, heaped on top — its share of a heaped bucket)
    E.soilColor(this._mixOf(g.carry));
  }
  _mixOf(c) { const tot = c[0] + c[1] + c[2] + c[3] + c[4], out = (this._mc ||= new THREE.Color()); out.setRGB(0, 0, 0); if (tot <= 0) return out.copy(BUCKET_COL[0]); for (let k = 0; k < 5; k++) out.r += BUCKET_COL[k].r * c[k] / tot, out.g += BUCKET_COL[k].g * c[k] / tot, out.b += BUCKET_COL[k].b * c[k] / tot; return out; }
  setExcMode(m) { this.excMode = m; this.app.ui?.toast(m === 'drive' ? 'Ход: левый джойстик — вперёд/назад и разворот на гусеницах' : 'Копание: левый — башня и рукоять, правый — стрела и ковш'); this.app.ui?.refresh(); }

  // ---- where the soil goes: off the plot, to the tip ---------------------------------------------
  // the truck driven by hand out past the plot's edge (by the «Вывоз» arrows) with a load: it goes to
  // the tip and comes back empty, where it went out
  _offPlot() {
    const app = this.app, t = app.terrain, T = this.truck, out = Math.max(Math.abs(T.x) - t.halfX, Math.abs(T.z) - t.halfZ);
    if (out < R(3) || T.load < 0.02 || this._tipT) return;
    const r = this.recOf('truck'), got = T.load * TRUCK_LOAD, total = (r?.hauled || 0) + got;
    this._tipT = 1;
    for (const l of app.objects.all('lump')) if (l.at === 'truck') app.objects.remove(l.id);   // (a lump in the body: gone to the tip with the load)
    T.load = 0; T.tip = T.tipGoal = 0; T.setMix([1, 0, 0, 0, 0]);
    app.sfx.play('truck_tip', { vol: 0.5 });
    if (app.journal.pending?.type === 'drive') this._commitDrive();
    app.journal.act('truck-out', {}, app.clock, () => this._saveTruck({ load: 0, hauled: +total.toFixed(3) }));
    app.ui?.toast(LANGX() ? `The truck took ${got.toFixed(1)} m³ to the tip and came back empty — ${total.toFixed(1)} m³ hauled in all` : `Самосвал отвёз на полигон ${got.toFixed(1).replace('.', ',')} м³ и вернулся пустым — всего вывезено ${total.toFixed(1).replace('.', ',')} м³`);
    setTimeout(() => { this._tipT = 0; }, 3000);
  }
  // the «Вывоз» arrows on the ground just past each edge of the plot (shown while the truck is driven)
  _exitSigns(on) {
    const app = this.app, t = app.terrain;
    if (!on) { if (this._signs) this._signs.visible = false; return; }
    if (!this._signs) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
      g.fillStyle = 'rgba(255,210,0,0.92)'; g.beginPath(); g.moveTo(40, 96); g.lineTo(330, 96); g.lineTo(330, 40); g.lineTo(480, 128); g.lineTo(330, 216); g.lineTo(330, 160); g.lineTo(40, 160); g.closePath(); g.fill();
      g.fillStyle = '#1b1b1b'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(LANGX() ? 'SOIL OUT' : 'ВЫВОЗ', 200, 130);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const G = (this._signs = new THREE.Group()), mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      for (const [x, z, a] of [[t.halfX + R(1.8), 0, 0], [-t.halfX - R(1.8), 0, Math.PI], [0, t.halfZ + R(1.8), -Math.PI / 2], [0, -t.halfZ - R(1.8), Math.PI / 2]]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(R(3), R(1.5)).rotateX(-Math.PI / 2), mat); m.rotation.y = a; m.position.set(x, t.heightAt(Math.max(-t.halfX, Math.min(t.halfX, x)), Math.max(-t.halfZ, Math.min(t.halfZ, z))) + R(0.05), z); m.renderOrder = 5; G.add(m);
      }
      app.scene.add(G);
    }
    // (on a street: only out to the road, over its kerb)
    const st = app.backdrop.onStreet; this._signs.children.forEach((m, i) => { m.visible = !st || i === 3; }); this._signs.position.y = st ? R(0.12) : 0;
    this._signs.visible = true;
  }

  // too steep for it: up or down a slope over its limit, or across one (a loaded bucket held high
  // makes it tip sooner) — it stays where it was (keep: its pose before), with a word once
  _tooSteep(kind, M, keep) {
    const L = this.loader, high = kind === 'loader' ? Math.min(1, L.load) * Math.max(0, L.arm) : 0;
    const [pm, rm] = kind === 'truck' ? [0.35, 0.3 - 0.06 * (this.truck.load || 0)] : [0.45, 0.4 - 0.15 * high];
    const was = keep && this._slope?.[kind];
    const bad = Math.abs(M.pitch ?? 0) > pm || Math.abs(M.roll ?? 0) > rm;
    // (only a move that makes it steeper is stopped: from too steep it may go back)
    const worse = bad && (!was || Math.abs(M.pitch ?? 0) + Math.abs(M.roll ?? 0) > was + 1e-4);
    if (!worse) { (this._slope ||= {})[kind] = Math.abs(M.pitch ?? 0) + Math.abs(M.roll ?? 0); return false; }
    if (!this._steepSaid) { this._steepSaid = true; this.app.ui?.toast(Math.abs(M.roll ?? 0) > rm ? 'Слишком крутой склон поперёк — машина может опрокинуться' + (high > 0.2 ? ': опустите ковш' : '') : 'Слишком круто — машина туда не заедет'); setTimeout(() => (this._steepSaid = false), 4000); }
    return true;
  }
  // the wheels over loose material press it down: each pass a little more compact, a rut (the same
  // settling as under the plate compactor; the heavier machine, the more) — only within an action
  _tracks(kind, moved) {
    const app = this.app, t = app.terrain;
    if (!app.journal.pending) return;
    const pts = [], d = Math.max(Math.abs(moved), R(0.05));
    if (kind === 'excavator') { const E = this.exc, Tr = E.track; if (!Tr) return; E.root.updateMatrixWorld(true); const hz = Tr.w / 2 - R(0.3); for (let f = 0.1; f <= 0.9; f += 0.2) for (const sz of [-1, 1]) pts.push(E.root.localToWorld(new THREE.Vector3(Tr.x0 + (Tr.x1 - Tr.x0) * f, 0, sz * hz))); }   // (along both tracks, shoe-wide)
    else if (kind === 'loader') { const L = this.loader; for (const w of L.wheels) pts.push(L.body.localToWorld(w.at.clone())); }
    else { const T = this.truck; for (const w of T.wheels) pts.push(T.root.localToWorld(new THREE.Vector3((w.steer || w.g.parent).position.x, 0, w.zw ?? 0))); }   // (each tyre where it rolls)
    const M = kind === 'loader' ? this.loader : kind === 'excavator' ? this.exc : this.truck, fx = Math.cos(M.yaw), fz = -Math.sin(M.yaw);
    const gain = kind === 'loader' ? 0.3 : kind === 'excavator' ? 0.45 : 0.3 + 0.25 * (this.truck.load || 0);   // (a 13 t machine on its tracks: more than a wheel's pass, spread wider)   // (a pass of a wheel ≈ several of the plate)
    for (const p of pts) t.compactStep(p.x, p.z, fx, fz, kind === 'excavator' ? R(0.3) : R(0.28), d, gain);
  }
  // what the bucket does not hold any more (amount: carry units) — off its lip and its sides, as
  // crumbs falling: to the ground, or into the truck's body when it is over it
  _spill(dt, e, f, amount) {
    const app = this.app, t = app.terrain, g = this.grader, L = this.loader, T = this.truck, r = Math.random;
    const a = Math.min(amount, this.cap * 1.2 * dt), k = a / g.load, hw = L.bucketW / 2;
    for (const m of [0, 1, 2, 3, 4]) {
      const q = g.carry[m] * k; if (q <= 0) continue;
      g.carry[m] -= q;
      const vol = q * t.cellArea, N = 6;
      for (let j = 0; j < N; j++) {
        // (mostly over the lip, some off the sides)
        const side = r() < 0.3, w = side ? (r() < 0.5 ? -1 : 1) * hw * 1.02 : (r() * 2 - 1) * hw * 0.9, back = side ? r() * R(0.5) : -R(0.03);
        const pos = new THREE.Vector3(e.x - f[1] * w - f[0] * back, e.y + R(0.25), e.z + f[0] * w - f[1] * back);
        const over = T?.root.visible && T.loaded ? T.root.worldToLocal(pos.clone()) : null, bb = T?.bodyBox;
        const inTruck = over && over.x > bb.min.x && over.x < bb.max.x && over.z > bb.min.z && over.z < bb.max.z;
        if (inTruck) { T.addMix(m, vol / N / T.cap); T.pourAt(pos, vol / N / T.cap); app.particles.emit(pos, new THREE.Vector3(0, -R(0.2), 0), 0, crumbR(m), 0, 0, m); }
        else app.particles.emit(pos, new THREE.Vector3((r() - 0.5) * R(0.2), -R(0.1), (r() - 0.5) * R(0.2)), vol / N, crumbR(m), m === 1 ? 0 : 0.05, 0, m);
      }
    }
  }
  // what is under the bucket's bottom, above it, where it has been pressed into loose soil: out to its
  // sides (half each way), just past them
  _displace(e, f) {
    const t = this.app.terrain, g = this.grader, L = this.loader, by = L.lowWorld(new THREE.Vector3()).y, hw = L.bucketW / 2, st = t.cell * 0.7;
    if (by > Math.max(t.heightAt(e.x, e.z), t.heightAt(e.x - f[0] * R(0.3), e.z - f[1] * R(0.3)), t.heightAt(e.x - f[0] * R(0.6), e.z - f[1] * R(0.6))) + R(0.03)) return;   // (in the air)
    const side = (this._sideC ||= [new Float64Array(4), new Float64Array(4)]);
    let any = false, k = 0;
    for (let d = 0; d <= R(0.6); d += st) for (let q = -hw; q <= hw; q += st) {
      const px = e.x - f[0] * d - f[1] * q, pz = e.z - f[1] * d + f[0] * q;
      if (!t.inside(px, pz)) continue;
      const i = t.index(px, pz); if (!g.free(i, px, pz) || t.loose[i] <= 0) continue;
      const over = Math.min(t.nat[i] + t.loose[i] - by, t.loose[i]);
      if (over > 1e-6) { g.cut(i, over, side[q < 0 ? 0 : 1]); any = true; }
      k++;
    }
    if (!any) return;
    t._touch(Math.max(0, Math.floor(t.toCellX(e.x) - 30)), Math.max(0, Math.floor(t.toCellZ(e.z) - 30)), Math.min(t.rx, Math.ceil(t.toCellX(e.x) + 30)), Math.min(t.rz, Math.ceil(t.toCellZ(e.z) + 30)));
    for (const [s, c] of [[-1, side[0]], [1, side[1]]]) {
      const px = e.x - f[0] * R(0.3) - f[1] * s * (hw + R(0.15)), pz = e.z - f[1] * R(0.3) + f[0] * s * (hw + R(0.15));
      for (const m of [0, 1, 2, 3]) if (c[m] > 0) { if (t.inside(px, pz)) t.deposit(px, pz, c[m] * t.cellArea, R(0.25), 0, m); c[m] = 0; }
    }
  }
  // the firm ground under the loader's wheels (the plot, or what has been dug of it — not loose stuff
  // they run on, a layer being spread): what the bucket's height is held from
  _firmUnder() {
    const L = this.loader, t = this.app.terrain; let s = 0, n = 0;
    for (const w of L.wheels) { const p = L.body.localToWorld(w.at.clone()); if (!t.inside(p.x, p.z)) continue; const i = t.index(p.x, p.z); s += Math.min(t.heightAt(p.x, p.z), t.nat[i] + t.conc[i] + Math.max(0, t.top[i])); n++; }
    return n ? s / n : L.y;
  }
  // the lift of the loader's front that keeps its bucket on (not in) the ground
  _liftFor(t) {
    const L = this.loader, b = new THREE.Vector3();
    const ok = (lift) => { L.lift = lift; L.place(t, L.x, L.z, L.yaw); L.update(0); L.lowWorld(b); return b.y >= this._bed(b) - R(0.005); };
    if (ok(0)) return;
    let lo = 0, hi = 0.35;
    if (!ok(hi)) {
      // (the front as high as it goes: the arms and the bucket stay where they were — the stick does nothing more)
      const [a0, t0] = this._was || [L.arm, L.tilt];
      L.arm = Math.max(L.arm, a0); L.tilt = Math.max(L.tilt, t0); L.tiltGoal = Math.max(L.tiltGoal, L.tilt); this.armSet = L.armGoal = Math.max(L.armGoal, L.arm);
      ok(hi); return;
    }
    for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    ok(hi);
  }
  // how low the bucket's lowest point can go at b: the top there, less what it sinks into loose
  // material (≤ 8 cm) or its nose cuts into firm ground (≤ 5 cm, tipped down)
  _bed(b) {
    const t = this.app.terrain, L = this.loader, T = this.truck;
    const i = t.index(b.x, b.z);
    let bed = t.heightAt(b.x, b.z) - Math.min(t.loose[i], R(0.08));
    // (on bare firm ground the bottom bears over its width and depth, not on one point: it rests where
    // most of the ground under it is — a narrow ridge of it, a lump, does not hold it up: it gets cut)
    if (t.loose[i] < R(0.01) && t.conc[i] <= 1e-6) {
      const fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), hw = L.bucketW / 2, hs = [];
      for (const u of [-0.25, 0, 0.25]) for (const v of [-0.8, -0.4, 0, 0.4, 0.8]) {
        const x = b.x + fx * R(u) - fz * hw * v, z = b.z + fz * R(u) + fx * hw * v;
        if (t.inside(x, z)) { const k = t.index(x, z); hs.push(t.nat[k] + t.conc[k] + Math.max(0, t.top[k])); }
      }
      hs.sort((p, q) => p - q);
      if (hs.length) bed = Math.min(bed, hs[Math.floor(hs.length * 0.6)]);
    }
    bed -= R(0.05) * Math.min(1, Math.max(0, -L.tilt / 0.3));
    // (on a wall, a post, a pallet's stack, a block lying there: on its top — under all of the bucket, not under its lowest point only:
    // the owner, «ковш опускается сквозь них» — the lowest point was off the row of blocks, the rest of the bucket went into it)
    bed = Math.max(bed, this._obstTop(b.x, b.z));
    if (L?.loaded && L.bottom) {
      const fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw), hw = L.bucketW / 2, v = new THREE.Vector3();
      L.root.updateMatrixWorld(true);
      // (along its bottom every 5 cm — its four points were ~0,45 m apart, a row of blocks 0,19 m wide went in between them — and across
      // it at five places)
      const W = L.bottom.map((p) => p.clone().applyMatrix4(L.bucketP.matrixWorld));
      for (let s = 0; s < W.length - 1; s++) {
        const n = Math.max(1, Math.ceil(W[s].distanceTo(W[s + 1]) / R(0.05)));
        for (let q = 0; q <= n; q++) {
          v.lerpVectors(W[s], W[s + 1], q / n);
          for (const k of [-1, -0.5, 0, 0.5, 1]) { const x = v.x - fz * hw * k, z = v.z + fx * hw * k, top = this._obstTop(x, z, true, R(0.01)); if (top > -Infinity && top <= v.y + R(0.03)) bed = Math.max(bed, top + (b.y - v.y)); }   // (only what is under it: a bar, a board beside it and higher — not something to lie on)
        }
      }
    }
    // (over the truck: on its side's top, or inside the body on its floor — on the load in it)
    if (T?.loaded && T.root.visible) {
      const q = T.root.worldToLocal(b.clone()), bb = T.bodyBox, w = R(0.12);
      if (q.x > bb.min.x && q.x < bb.max.x && q.z > bb.min.z && q.z < bb.max.z) {
        const inner = q.x > bb.min.x + w && q.x < bb.max.x - w && q.z > bb.min.z + w && q.z < bb.max.z - w;
        bed = Math.max(bed, inner ? T.surfaceAt(b) : T.root.localToWorld(new THREE.Vector3(q.x, bb.max.y, q.z)).y);
      }
    }
    return bed;
  }
  // curling back with the edge in the soil: the strip just ahead of the edge, as wide as the bucket,
  // goes in down to the edge's height (a straight bite — not a round pit)
  _scoopStrip(e, f, hw) {
    const t = this.app.terrain, g = this.grader, st = t.cell * 0.7;
    this._scooped ||= new Set();
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    for (let d = -R(0.05); d <= R(0.3) && g.load < this.cap; d += st) for (let q = -hw; q <= hw; q += st) {
      const px = e.x + f[0] * d - f[1] * q, pz = e.z + f[1] * d + f[0] * q;
      if (!t.inside(px, pz)) continue;
      const i = t.index(px, pz); if (!g.free(i, px, pz)) continue;
      // (what is loose in front of it goes in; of firm ground only a sliver, ≤ 2 cm — curling in place
      // does not dig: the bucket is filled by driving into the heap)
      const sl = this._scooped.has(i) ? 0 : R(0.02); this._scooped.add(i);
      const over = Math.min(t.nat[i] + t.loose[i] - e.y, t.loose[i] + sl);
      if (over > 1e-7) { g.cut(i, Math.min(over, this.cap - g.load)); const ix = i % t.nx, iz = (i / t.nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); }
    }
    if (x1 >= 0) t._touch(x0, z0, x1, z1);
  }
  // after the ground has slumped this frame: the pushing bucket's footprint cleared again
  afterRelax() {
    if (this.state !== 'drive') return;
    // (round the bucket the soil it piles up slumps to its angle of repose every frame, whatever the
    // phone's time for the rest of the ground: no walls of soil standing up in front of it)
    if (this._slumpAt) {
      const t = this.app.terrain, [x, z] = this._slumpAt, n = Math.ceil(R(1.8) / t.cell), cx = Math.round(t.toCellX(x)), cz = Math.round(t.toCellZ(z));
      const box = { x0: Math.max(0, cx - n), z0: Math.max(0, cz - n), x1: Math.min(t.rx, cx + n), z1: Math.min(t.rz, cz + n) }, keep = t.active;
      t.active = { ...box };
      // (on a time budget: what is not settled now goes on settling in the next frames — two or three
      // of them, unseen — instead of holding this one up)
      const t0 = performance.now();
      for (let k = 0; k < 24 && t.active && (k < 2 || performance.now() - t0 < 3.5); k++) t.relax(1);
      // (a heap tipped out of the body: its ridges, where the grid's slump leaves them, roll off a
      // little — loose grains run from each cell to a lower neighbour — so it stands round, as a cone)
      if (this._roundHeap) {
        const { nx: N, nat, loose } = t;
        for (let it = 0; it < 3; it++) for (let iz = box.z0 + 1; iz < box.z1; iz++) for (let ix = box.x0 + 1; ix < box.x1; ix++) {
          const i = iz * N + ix;
          if (loose[i] <= 0) continue;
          for (const j of [i + 1, i + N]) {
            const d = nat[i] + loose[i] - nat[j] - loose[j], src = d > 0 ? i : j, m = Math.min(Math.abs(d) * 0.12, loose[src]);
            if (m > 1e-8) t._move(src, d > 0 ? j : i, m);
          }
        }
        t._touch?.(box.x0, box.z0, box.x1, box.z1);
        this._roundHeap = false;
      }
      t.active = keep ? { x0: Math.min(keep.x0, box.x0), z0: Math.min(keep.z0, box.z0), x1: Math.max(keep.x1, box.x1), z1: Math.max(keep.z1, box.z1) } : t.active;
      this._slumpAt = null;
    }
    if (this._wallPass) { this._wallPass(); this._wallPass = null; }
    this._flushPush();
  }
  // what stands over the edge across the bucket, moved on ahead of it
  // a lump of set concrete (world/lumps.js) and the buckets (the realist, 2026-11-24 — «очень слабо и нереалистично», the owner):
  // the teeth come under its edge as the bucket scoops: one that passes the mouth (across ≤ 0,85 of it — 0,9 the loader's; along ≤ the
  // bucket's depth + 0,25 m) and has room in it (its volume counts in the bucket's load) is taken on the teeth — it rides there, turning
  // with the bucket, its edge lifted, and slides in only when the floor is steeper than ~30° (concrete on steel μ 0,55), to its own
  // place on the soil in it, side by side with the others; tipped the other way past ~35–40°, they slide out one by one, the nearest
  // the lip first, off the teeth with their speed — into the truck's body under it, else onto the ground. One too big for the mouth,
  // the teeth under its edge, cracks there after it is borne on a while (`_bear`). Lifted, it leaves its imprint (`stain`).
  _lumps(dt = 1 / 60) {
    const app = this.app, LV = app.lumpView; if (!LV) return;
    const E = this.exc, L = this.loader, T = this.truck, O = app.objects, G = 9.81 / MODEL_SCALE, MU = 0.55;
    let by = null, node = null, edge = null, inside = null, w = 0, scoop = false, deep = 0, cx = 0, cz = 0;
    if (this.state === 'drive' && this.drv === 'excavator' && E?.loaded) { by = 'exc'; node = E.bucketP; edge = E.teethWorld(new THREE.Vector3()); inside = E.mouthWorld(new THREE.Vector3()); w = E.bucketW; scoop = !!this._excCut; deep = R(0.9); const hy = E.yaw + E.swing; cx = Math.sin(hy); cz = Math.cos(hy); }
    else if (L?.loaded && L.bucketP && (this.state !== 'drive' || this.drv === 'loader')) { by = 'loader'; node = L.bucketP; edge = L.edgeWorld(new THREE.Vector3()); node.updateMatrixWorld(true); inside = edge.clone().lerp(node.getWorldPosition(new THREE.Vector3()), 0.45);
      // (on its steel floor: the point half-way to the pivot is over it — the floor read as sloping 25° out, what was taken slid off at once, 427)
      if (!node.userData.inL) { const so = L.soil?.visible; if (L.soil) L.soil.visible = false; node.userData.inL = node.worldToLocal(this._bucketFloor(node, inside)); if (L.soil) L.soil.visible = so; }
      inside = node.localToWorld(node.userData.inL.clone()); w = L.bucketW || R(2); scoop = L.tilt > -0.45 && L.tilt < 0.45 && (this.state !== 'drive' || (this.v || 0) > 0); deep = R(1.0); cx = -Math.sin(L.yaw); cz = -Math.cos(L.yaw); }
    // (what another bucket held — the machine left: it falls)
    for (const h of [...LV.holds]) if (h.by !== by && h.by !== 'shovel') { LV.holds.splice(LV.holds.indexOf(h), 1); if (O.get(h.id)) LV.drop(h.id); }
    if (!by) return;
    this._lumpT = (this._lumpT || 0) + dt;
    node.updateMatrixWorld(true);
    const fd = edge.clone().sub(inside), fl = fd.length() || 1, alpha = Math.asin(Math.max(-1, Math.min(1, fd.y / fl)));   // (the floor's slope: + teeth up — in; − tipped — out)
    const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
    // (each on what is under it — the steel, the soil in the bucket, another piece: up with the heap as it grows, down with it as it runs out
    // (≤ 1 m/s), in both machines; one the soil would bury comes up on it, a third of it at least showing — the realist, 427)
    { const so = (by === 'loader' ? L : E).soil, on = !!so?.visible; this._supT = (this._supT || 0) - dt;
      const look = this._supT <= 0; if (look) { this._supT = 0.1; if (on) so.updateMatrixWorld(true); }
      for (const h of LV.holds) if (h.base && h.st !== 'out') {
        const n = h.nL.clone().transformDirection(node.matrixWorld), b = node.localToWorld(h.base.clone());
        // (a plane under it: through what is under 9 of its own cells — the soil, the pieces it lies on; leaning with it by ≤ 45°, over the pieces, its edges pressed into the soil by ≤ 40 mm
        // where that is lumpy, its middle showing — by its middle alone a flat one stood out of the heap's side as a shelf: the realist, 437)
        if (look) { h.goal = R(0.003); h.qS = null; h.ga = h.gs = 0;
          const A = h.aL.clone().transformDirection(node.matrixWorld), D = h.dL.clone().transformDirection(node.matrixWorld), under = (h.on || []).map(([id]) => LV.holds.find((k) => k.id === id)).filter((k) => k?.occ);
          if (on || under.length) { const rc = (this._floorRc ||= new THREE.Raycaster()), dn = n.clone().negate(), F = R(0.7), ca = 1 / Math.hypot(1, h.pa || 0), cs = 1 / Math.hypot(1, h.ps || 0), P = [];
            for (const [a, q, un, fl0 = 0] of h.pts) { const x = a * ca, y = q * cs; let v = fl0, hard = true; if (on) { rc.set(b.clone().addScaledVector(A, x).addScaledVector(D, y).addScaledVector(n, F), dn); rc.far = F * 1.2; const e = rc.intersectObject(so, false)[0]; if (e && F - e.distance > v) { v = F - e.distance; hard = false; } }
              for (const k of under) { const th = k.occ.get(k.ok(h.o + a, h.q + q)); if (th) { const w = k.goal + (h.o + a - k.o) * (k.ga || 0) + (h.q + q - k.q) * (k.gs || 0) + th + R(0.002); if (w > v) { v = w; hard = true; } } }
              P.push([x, y, v - un, hard]); }
            // (where the heap falls away or stands up steeper than 45° from its middle — it hangs over the one, is let into the other: not leant by them)
            const c0 = P[0], near = P.filter((p) => p === c0 || p[3] && p[2] > c0[2] || Math.abs(p[2] - c0[2]) <= Math.hypot(p[0] - c0[0], p[1] - c0[1]) + R(0.015)), F0 = near.length >= 3 ? near : [c0];
            // (least squares: v = c + ga·x + gs·y)
            P.splice(0, P.length, ...F0); const N = P.length, m = [0, 1, 2].map((e) => P.reduce((u, p) => u + p[e], 0) / N); let xx = 0, yy = 0, xy = 0, xv = 0, yv = 0; for (const p of P) { const x = p[0] - m[0], y = p[1] - m[1], v = p[2] - m[2]; xx += x * x; yy += y * y; xy += x * y; xv += x * v; yv += y * v; }
            const det = xx * yy - xy * xy, cl = (x) => Math.max(-0.95, Math.min(0.95, x)); if (N >= 3 && det > 1e-3 * xx * yy) { h.ga = cl((xv * yy - yv * xy) / det); h.gs = cl((yv * xx - xv * xy) / det); }
            let c = m[2] - h.ga * m[0] - h.gs * m[1]; const sink = Math.min(R(0.03), h.hh * 0.6); c += Math.max(-R(0.02), ...P.map((p) => p[2] - (c + h.ga * p[0] + h.gs * p[1]) - (p[3] ? R(0.002) : p === c0 ? sink : R(0.04)))); h.goal = Math.max(h.goal, c + R(0.003)); h.pa = h.ga; h.ps = h.gs;
            if (Math.abs(h.ga) + Math.abs(h.gs) > 0.01) { const NW = n.clone().addScaledVector(A, -h.ga).addScaledVector(D, -h.gs).normalize(), NL = NW.applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv)).normalize(); h.qS = new THREE.Quaternion().setFromUnitVectors(h.nL, NL); } } }
        h.qL = (h.qL || new THREE.Quaternion()).slerp(h.qS || new THREE.Quaternion(), 1 - Math.exp(-dt * 8));
        const g = h.goal ?? 0;
        h.lift = g > h.lift ? Math.min(g, h.lift + R(3) * dt) : Math.max(g, h.lift - R(1) * dt);
        h.to.copy(b.addScaledVector(n, h.lift - h.bs).applyMatrix4(inv)); } }
    const e0 = this._lipAt, drawn = by === 'exc' && e0 && e0.by === by ? (scoop ? 1 : 0) * Math.max(0, ((edge.x - e0.x) * fd.x + (edge.y - e0.y) * fd.y + (edge.z - e0.z) * fd.z) / fl) + Math.max(0, alpha - e0.alpha) * R(1.2) : 0; this._lipAt = { by, x: edge.x, y: edge.y, z: edge.z, alpha };
    // (the ones held: on the teeth, sliding in, lying in, sliding out)
    for (const h of [...LV.holds]) {
      if (h.by === 'shovel') continue;
      const m = LV.meshes.get(h.id), r = O.get(h.id); if (!m || !r) { LV.holds.splice(LV.holds.indexOf(h), 1); continue; }
      if (h.st === 'lip' && h.to && alpha > h.thrIn) h.st = 'in';
      // (an excavator's floor never tilts in as far as that: it goes in because the bucket goes on under it — as much as the teeth are drawn, and as the
      // bucket is curled round it, 1,2 m from its pin — ≤ 2 m/s; curled up, the rest of the way down to its hollow. Every one of them had stayed on the lip through the swing — 437)
      if (h.st === 'lip' && h.to && by === 'exc') { const far = h.L2 ? Math.min(1, 0.65 * h.len / h.L2) : 1, left = (h.len - h.s) / far;
        // (it slides as stone on steel does: gathering speed at 2,5 m/s², ≤ 1,2 m/s, slowing over the last 100 mm)
        h.g = !scoop && alpha > -0.35 ? Math.min((h.g || 0) + R(2.5) * dt, R(1.2), Math.sqrt(2 * R(3) * Math.max(0, left)) + R(0.04)) : 0;
        h.s = Math.min(h.len, h.s + far * Math.max(Math.min(R(2) * dt, drawn), h.g * dt)); if (h.s >= h.len) { h.st = 'in'; h.v = 0; app.sfx?.play?.('stone', { at: m.position, vol: (h.goal || 0) > R(0.01) ? 0.15 : 0.3 }); } }
      if ((h.st === 'lip' || h.st === 'tip') && alpha < -0.35 && !scoop) h.st = 'out';   // (still going over the lip when the bucket is tipped: off it too)   // (only on its teeth: lifted and tipped down, it is off at once — not while the teeth still scoop under it)
      if (h.st === 'in') {
        // (down the floor by its slope; friction holds it till the slope passes its own angle (30–40°: the floor's dirt, its shape),
        // and brakes it while it slides)
        // (on an excavator's steel — by the slope of the steel under it, not of the line from the teeth to the mouth: that is some 50° off it; on the soil — it goes with it)
        let al = alpha; if (by === 'exc' && h.tL && !((h.goal || 0) > R(0.01)) && alpha > -1.25) al = Math.asin(Math.max(-1, Math.min(1, -h.tL.clone().transformDirection(node.matrixWorld).y)));
        const drive = G * Math.sin(al), fr = MU * G * Math.cos(al);
        if (h.v === 0) { if ((al > h.thrIn || al < -h.thrOut) && Math.abs(drive) > fr) h.v = (drive - Math.sign(drive) * fr) * dt; }
        else { const v1 = h.v + (drive - Math.sign(h.v) * fr) * dt; h.v = Math.sign(v1) !== Math.sign(h.v) ? 0 : v1; }
        h.s = Math.max(0, Math.min(h.len, h.s + h.v * dt)); if (h.s >= h.len && h.v > 0) h.v = 0;
        if (by === 'exc' && scoop && h.v < 0) { h.v = 0; h.s = Math.max(h.s, h.s0 ?? h.s); }   // (the teeth down and drawn on: what is before them keeps it in)
        h.s0 = h.s; if (h.s <= 0 && h.v < 0) h.st = 'out';
      }
      if (h.st === 'tip') { h.tip += dt; const T1 = h.push ? 0.6 : 0.3; h.s = h.len * (h.push ? 1 : 0.35) * Math.min(1, h.tip / T1); if (h.tip >= T1) { h.st = h.push ? 'in' : 'lip'; h.v = 0; app.sfx?.play?.('stone', { at: m.position, vol: 0.35 }); } }   // (over the lip, flat on the floor by it: then in as the floor tilts)
      const M = h.local.clone(), p0 = new THREE.Vector3().setFromMatrixPosition(h.local), u = h.len ? h.s / h.len : 0;
      let p = p0; if (h.to) p = h.lipL ? (u < 0.35 ? p0.clone().lerp(h.lipL, u / 0.35) : h.lipL.clone().lerp(h.to, (u - 0.35) / 0.65)) : p0.clone().lerp(h.to, u);
      if (h.qT) { const sc = new THREE.Vector3(); h.local.decompose(new THREE.Vector3(), new THREE.Quaternion(), sc); M.compose(p, h.q0.clone().slerp(h.qL ? new THREE.Quaternion().slerp(h.qL, by === 'exc' && h.lipL ? Math.max(0, Math.min(1, (u - 0.35) / 0.65)) : 1).multiply(h.qT) : h.qT, Math.min(1, u / 0.35)), sc); }
      M.setPosition(p);
      new THREE.Matrix4().multiplyMatrices(node.matrixWorld, M).decompose(m.position, m.quaternion, m.scale);
      // (on its way down the bent floor of an excavator's bucket: over the steel, not through its bend by the straight line — 96 mm of an edge went into it, 437)
      if (by === 'exc' && h.pts && h.st !== 'tip' && h.st !== 'out') { let pen = 0;
        if (u < 0.999) { const n = h.nL.clone().transformDirection(node.matrixWorld), dn = n.clone().negate(), F = R(0.3), rc = (this._floorRc ||= new THREE.Raycaster()), q = new THREE.Vector3(); const c0 = h.pts[0][4]; h.und ??= h.pts.flatMap((c, i) => (i ? [c[4], c0.clone().lerp(c[4], 0.75), c0.clone().lerp(c[4], 0.4)] : [c[4]]));   /* (between the cells too: the lip is a narrow edge) */ for (const c of h.und) { q.copy(c).multiply(m.scale).applyQuaternion(m.quaternion).add(m.position); rc.set(q.addScaledVector(n, F), dn); rc.far = F; const e = rc.intersectObject(node, true).find((k) => { if (k.object === E.soil || !k.object.isMesh) return false; for (let g = k.object; g && g !== node; g = g.parent) if (!g.visible) return false; return true; }); if (e) pen = Math.max(pen, F - e.distance); } }
        h.up = Math.max(pen, (h.up || 0) - R(0.5) * dt); if (h.up > 0) m.position.addScaledVector(h.nL.clone().transformDirection(node.matrixWorld), h.up); }
      if (h.st === 'tip') m.position.y += R(0.06) * Math.sin(Math.PI * Math.min(1, h.tip / (h.push ? 0.6 : 0.3)));   // (over the lip in an arc, not through it)
      // (one by one: one off the lip, the next no sooner than 0,15–0,3 s after — it comes down behind it)
      if (h.st === 'out' && this._lumpT - (this._lumpOut ?? -9) < (h.gapOut ??= 0.15 + Math.random() * 0.15)) { h.st = 'in'; h.s = 0; h.v = -1e-6; continue; }
      if (h.st !== 'out') continue;
      this._lumpOut = this._lumpT;
      // (off the lip: falling with its speed along the floor — into the truck's body when it is over it, else onto the ground)
      LV.holds.splice(LV.holds.indexOf(h), 1);
      const sp = Math.max(R(0.3), Math.abs(h.v || 0)), vx = fd.x / fl * sp, vz = fd.z / fl * sp;
      const q = T?.bed && T.root.visible && T.tip < 0.05 ? T.bed.worldToLocal(m.position.clone()) : null;
      if (q && q.x > T.x0 && q.x < T.x0 + T.hx && Math.abs(q.z) < T.hz / 2 && q.y > T.floor - R(0.3)) {
        const sz = lumpSize(r);
        O.update(h.id, { at: 'truck', tx: +q.x.toFixed(6), ty: +(T.floor + Math.max(0, (T._hAt?.(q.x, q.z) || 0) - sz.h * 0.35)).toFixed(6), tz: +q.z.toFixed(6), yaw: 0 });   // (a little sunk into what is in it; what is tipped on after covers it)
        app.sfx?.play?.('stone', { at: m.position, vol: 0.5 });
        T.load = (T.load || 0) + sz.vol / MODEL_SCALE ** 3 / (T.cap || 1);   // (it fills the body as much as it is: ~90 kg a 0,6 × 0,6 × 0,1 m dab)
      } else { const e = new THREE.Euler().setFromQuaternion(m.quaternion, 'YXZ'); O.update(h.id, { at: 'ground', x: +m.position.x.toFixed(6), z: +m.position.z.toFixed(6), yaw: +e.y.toFixed(4) }); LV.drop(h.id, vx, vz); }
    }
    if (!scoop || LV.holds.length >= 14) { if (this._bearLip && performance.now() / 1000 - this._bearLip.t > 0.5) this._bearLip = null; return; }
    // (the teeth under an edge, scooping)
    const t = app.terrain, cap = by === 'exc' ? R(1) ** 3 * 0.4 / t.cellArea : (this.cap || R(1) ** 3 * BUCKET / t.cellArea), gl = by === 'exc' ? (this.digG?.load || 0) : (this.grader?.load || 0);
    for (const r of O.all('lump')) {
      if (r.at !== 'ground' || LV.isHeld(r.id)) continue;
      const m = LV.meshes.get(r.id); if (!m) continue;
      // (anywhere along the edge — not only by its middle: a 2 m bucket went over what lay 0,5 m aside of it, 427)
      const sz = lumpSize(r), dx0 = m.position.x - edge.x, dz0 = m.position.z - edge.z, off = dx0 * cx + dz0 * cz, d = Math.hypot(dx0 - off * cx, dz0 - off * cz);
      if (Math.abs(off) > w / 2 + sz.r || d > sz.r + R(0.1) || edge.y > m.position.y + sz.h * 0.4 + R(0.05) || edge.y < m.position.y - R(0.4)) continue;   // (cut deeper under it: it comes in with the soil it lies on)
      // (does it pass the mouth — across it, along it)
      const across = lumpExtent(r, cx, cz), along = lumpExtent(r, -cz, cx);
      { let lo = Infinity, hi = -Infinity; const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0); for (const c of r.cells) { const a = off + (R(c[0] / 1000) * cs + R(c[1] / 1000) * sn) * cx + (-R(c[0] / 1000) * sn + R(c[1] / 1000) * cs) * cz; lo = Math.min(lo, a); hi = Math.max(hi, a); }
        if (lo > w / 2 || hi < -w / 2) continue;   // (past its side)
        const out = Math.max(hi - w / 2, -w / 2 - lo);
        if (across > w * (by === 'exc' ? 0.85 : 0.9) || along > deep + R(0.25) || (out > R(0.12) && across > R(0.3))) { this._pry(dt, r, edge, inside, [cx, cz], w, deep); continue; }
        if (out > R(0.12)) continue; }
      // (taken only when the teeth are under at least half of it — its weight behind the lip; less, it stays on the ground, the bucket
      // scrapes under its edge: the realist, 386 — it was lifted whole by its edge, most of it hanging outside)
      { const ix = inside.x - edge.x, iz = inside.z - edge.z, il = Math.hypot(ix, iz) || 1, cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0); let inn = 0;
        for (const c of r.cells) { const wx = m.position.x + R(c[0] / 1000) * cs + R(c[1] / 1000) * sn, wz = m.position.z - R(c[0] / 1000) * sn + R(c[1] / 1000) * cs; if ((wx - edge.x) * ix / il + (wz - edge.z) * iz / il > 0) inn++; }
        if (inn < r.cells.length * 0.5) continue; }
      // (room in it: the soil in it and the lumps — the bucket's load)
      const vol = sz.vol * R(1) ** 3 / t.cellArea; if (gl + this._lumpL(by) + vol > cap * (by === 'exc' ? 1.1 : 1.3)) continue;   // (the loader's: they ride on its heap)
      m.updateMatrixWorld(true);
      const local = inv.clone().multiply(m.matrixWorld);
      // (its place in it: on the soil there, side by side with the others — none through another)
      // (its underside on what is under it there — the steel, the soil in the bucket: found by a ray, not guessed; it hung 50–100 mm over the floor)
      const lx = new THREE.Vector3(cx, 0, cz), half = across / 2;
      let to = null; for (const h of LV.holds) if (h.to) h.wp = node.localToWorld(h.to.clone());   // (where they are now: the bucket has gone on since)
      const dp = new THREE.Vector3(inside.x - edge.x, inside.y - edge.y, inside.z - edge.z).normalize(), o0 = Math.max(-(w - across) / 2 / w, Math.min((w - across) / 2 / w, off / w));
      // (all of it inside: 10 mm clear of the back and the sides, no more than a third of it over the lip — the realist, 427: they stood
      // through its back wall)
      // (its reach each way from its middle, across the mouth and along it; laid clear of the others, else on the lowest of them)
      let aL = Infinity, aH = -Infinity, sL = Infinity, sH = -Infinity; const mine = [], bs = lumpBase(r), G3 = R(0.03), ok = (a, s) => Math.round(a / G3) * 4096 + Math.round(s / G3); { const l = Math.hypot(dp.x, dp.z) || 1, cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), C = R((r.cell || 30) / 2000); for (const c of r.cells) { const x = R(c[0] / 1000) * cs + R(c[1] / 1000) * sn, z = -R(c[0] / 1000) * sn + R(c[1] / 1000) * cs, a = x * cx + z * cz, s = (x * dp.x + z * dp.z) / l; mine.push([a, s, R((c[2] + (c[3] || 0)) / 1000) - bs]); aL = Math.min(aL, a - C); aH = Math.max(aH, a + C); sL = Math.min(sL, s - C); sH = Math.max(sH, s + C); } }
      const E1 = R(0.01), qMax = this._bucketBack(node, inside, dp) - sH - R(0.035), qMin = Math.max(-fl - along / 3 - sL, by === 'exc' ? Math.min(-fl + R(0.04), qMax) : -Infinity); if (qMax < qMin) continue;   // (one longer than the bucket: up to its back, the rest over the lip — refused, it lay on the ground for ever, 437)
      const lo = -w / 2 - aL + E1, hi = w / 2 - aH - E1; if (lo > hi) continue;
      { let best = null; const near = Math.max(lo, Math.min(hi, off)), os = [near]; for (let k = 1; k < 30; k++) for (const g of [near - k * R(0.08), near + k * R(0.08)]) if (g >= lo && g <= hi) os.push(g);
        for (let q = Math.min(qMax, R(0.45)); q >= qMin && !(best && !best.on.length); q -= R(0.08)) for (const o of os) {
          // (cell by cell: over which of them it lies there, and how thick they are under it; its middle on the highest of them)
          const on = []; let top = 0, mid = 0; for (const h of LV.holds) { if (!h.box || o + aL >= h.box[1] || o + aH <= h.box[0] || q + sL >= h.box[3] || q + sH <= h.box[2]) continue; let th = 0; for (const c of mine) { const v = h.occ.get(ok(c[0] + o, c[1] + q)); if (v > th) th = v; } if (th) { on.push([h.id, th]); top = Math.max(top, h.lift + th); } const v = [[0, 0], [G3, 0], [-G3, 0], [0, G3], [0, -G3]].reduce((a, d) => Math.min(a, h.occ.get(ok(o + d[0], q + d[1])) || 0), Infinity); if (v) mid = Math.max(mid, h.lift + v); }
          if (top < R(0.3) && (!on.length || (on.length === 1 && top - mid < R(0.006))) && (!best || top < best.top - 1e-6)) best = { o, q, on, top }; if (!on.length) break; }
        if (best) { const at = inside.clone().addScaledVector(lx, best.o).addScaledVector(dp, best.q), nF = by === 'exc' ? new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(fd, new THREE.Vector3(0, 1, 0)), fd).normalize() : null; if (nF?.y < 0) nF.negate(); to = this._bucketFloor(node, at, nF); if (to.norm) { const f = new THREE.Vector3(fd.x, fd.y, fd.z).normalize().negate(); to.tan = (f.dot(dp) < 0 ? f.negate() : f).addScaledVector(to.norm, -f.dot(to.norm)).normalize(); } to.base = to.steel || to.clone().setY(to.steelY); to.on = best.on; to.occ = new Map(mine.map((c) => [ok(c[0] + best.o, c[1] + best.q), c[2]])); to.oq = [best.o, best.q]; to.box = [best.o + aL, best.o + aH, best.q + sL, best.q + sH]; if (to.steel) { const h = Math.max(to.clone().sub(to.steel).dot(nF), best.top); to.copy(to.steel).addScaledVector(nF, h); } else to.y = Math.max(to.y, to.steelY + best.top); } }
      if (!to || (by === 'exc' && !to.steel)) continue;   // (no room for it as it lies: it stays on the ground for the next pass)
      const thrIn = 0.52 + Math.random() * 0.1, thrOut = 0.61 + Math.random() * 0.1, len = to ? Math.max(R(0.05), to.clone().sub(new THREE.Vector3().setFromMatrixPosition(m.matrixWorld)).length()) : 1;
      // (taken: over the lip and down flat on the floor in 0,3 s — turned about the lip, its face to the floor (±5°), not through the steel:
      // it went in a straight line from under the lip to its place, as it had lain on the ground — the realist, 386)
      const upB = new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(fd, new THREE.Vector3(0, 1, 0)), fd).normalize(); if (upB.y < 0) upB.negate(); const lift0 = Math.max(0, to.clone().sub(to.base).dot(upB)); to.addScaledVector(upB, -bs);
      const toL = to ? to.clone().applyMatrix4(inv) : null, lipL = (by === 'exc' ? edge.clone().addScaledVector(lx, o0 * w).add(new THREE.Vector3(0, R(0.012), 0)) : this._bucketFloor(node, edge.clone().addScaledVector(lx, o0 * w).addScaledVector(dp, along / 2))).addScaledVector(upB, -bs).applyMatrix4(inv);
      // (its rotation in the bucket's frame without the frame's scale; the floor's normal taken into that frame through the inverse of its matrix)
      const q0 = new THREE.Quaternion(); local.decompose(new THREE.Vector3(), q0, new THREE.Vector3()); const upW = new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(fd, new THREE.Vector3(0, 1, 0)), fd).normalize(); if (upW.y < 0) upW.negate();
      const upL = upW.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(node.matrixWorld).invert()).normalize(), myUp = new THREE.Vector3(0, 1, 0).applyQuaternion(q0), qT = new THREE.Quaternion().setFromUnitVectors(myUp, upL).multiply(q0);
      // (nine of its cells to stand it by: the nearest its middle, the farthest each of eight ways — [across, along, its underside there])
      const pts = (() => { const C = mine.map((c, i) => [c[0], c[1], Math.max(0, R((r.cells[i][3] || 0) / 1000) - bs), 0, new THREE.Vector3(R(r.cells[i][0] / 1000), R((r.cells[i][3] || 0) / 1000), R(r.cells[i][1] / 1000))]), out = new Set([C.reduce((a, c) => (Math.hypot(c[0], c[1]) < Math.hypot(a[0], a[1]) ? c : a))]); for (let k = 0; k < 8; k++) { const u = Math.cos(k * Math.PI / 4), v = Math.sin(k * Math.PI / 4); out.add(C.reduce((a, c) => (c[0] * u + c[1] * v > a[0] * u + a[1] * v ? c : a))); } return [...out]; })();
      // (the steel under them: an excavator's floor is bent — 30 mm of a piece went through it)
      if (to?.norm) { const up = new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(fd, new THREE.Vector3(0, 1, 0)), fd).normalize(); if (up.y < 0) up.negate(); for (const c of pts) { const q = this._bucketFloor(node, to.base.clone().addScaledVector(lx, c[0]).addScaledVector(dp, c[1]), up, 0.32).steel; if (q) { const v = q.sub(to.base).dot(up); if (Math.abs(v) < R(0.4)) c[3] = v; } } }
      LV.holds.push({ L2: to && by === 'exc' ? to.distanceTo(lipL.clone().applyMatrix4(node.matrixWorld)) : 0, id: r.id, by, on: to.on, box: to.box, occ: to.occ, ok, o: to.oq[0], q: to.oq[1], pts, aL: lx.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv)).normalize(), dL: dp.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv)).normalize(), tL: to.tan ? to.tan.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv)).normalize() : null, local, to: toL, base: to.base.clone().applyMatrix4(inv), nL: upL.clone(), lift: lift0, bs, along, lipL, q0, qT, wp: to, half, hh: sz.h / 2, st: toL ? 'tip' : 'lip', push: by === 'loader', tip: 0, s: 0, v: 0, len, thrIn, thrOut, t0: performance.now() / 1000 });
      LV.stain(r);
      app.sfx?.play?.('stone', { at: m.position, vol: 0.5 });
      break;
    }
  }
  // the floor of a bucket under p (world): its steel, or the top of the soil in it
  // (n: looked for square to the floor, not straight down — an excavator's bucket is drawn with its floor at 50°, curved: straight up from the line of its
  // floor there is steel within the 120 mm, and the ray began under it — 437)
  _bucketFloor(node, p, n = null, from = 0.12) {   // (from: how high over it — by the bend up to the back more than 120 mm)
    const rc = (this._floorRc ||= new THREE.Raycaster()), dn = n ? n.clone().negate() : new THREE.Vector3(0, -1, 0), so = (node === this.loader?.bucketP ? this.loader : this.exc)?.soil;
    const at = (up, what) => { rc.set(n ? p.clone().addScaledVector(n, up) : p.clone().setY(p.y + up), dn); rc.far = R(1.2); return what ? rc.intersectObject(what, false)[0] : rc.intersectObject(node, true).find((q) => { if (q.object === so) return false; for (let m = q.object; m && m !== node; m = m.parent) if (!m.visible) return false; return q.object.isMesh; }); };
    const steel = at(R(from)), soil = so?.visible ? at(R(0.6), so) : null, y = Math.max(steel?.point.y ?? -Infinity, soil?.point.y ?? -Infinity);   // (from 120 mm over the floor: from higher the ray met the top of its back)
    if (n && steel) { const o = steel.point.clone(), up = soil ? soil.point.clone().sub(steel.point).dot(n) : 0; o.steelY = o.y; o.steel = steel.point.clone(); if (steel.face) { const f = steel.face.normal.clone().transformDirection(steel.object.matrixWorld); if (f.dot(n) < 0) f.negate(); o.norm = f; } o.addScaledVector(n, Math.max(0, up) + R(0.003)); return o; }
    const o = Number.isFinite(y) ? p.clone().setY(y + R(0.003)) : p.clone(); o.steelY = steel ? steel.point.y : o.y; return o;
  }
  // how far the back of a bucket is from the point `inside` over its floor, along the floor inward (model units; its steel is rigid: once)
  _bucketBack(node, inside, dp) {
    if (node.userData.back != null) return node.userData.back;
    const rc = (this._floorRc ||= new THREE.Raycaster()), so = (node === this.loader?.bucketP ? this.loader : this.exc)?.soil; let d = R(0.9);
    for (const up of [0.05, 0.12, 0.2]) { rc.set(inside.clone().add(new THREE.Vector3(0, R(up), 0)), dp); rc.far = R(0.9); const q = rc.intersectObject(node, true).find((k) => { if (k.object === so) return false; for (let m = k.object; m && m !== node; m = m.parent) if (!m.visible) return false; return k.object.isMesh; }); if (q) d = Math.min(d, q.distance); }
    return (node.userData.back = d);
  }
  // the held lumps' share of the bucket's load (the grader's units: volume over a cell's area)
  _lumpL(by = 'exc') {
    const LV = this.app.lumpView, t = this.app.terrain; if (!LV?.holds.length) return 0;
    let v = 0; for (const h of LV.holds) if (h.by === by) { const r = this.app.objects.get(h.id); if (r) v += lumpSize(r).vol; }
    return v * R(1) ** 3 / t.cellArea;
  }
  // the bucket's edge under one too big for its mouth: lifted at its edge it cracks once, straight across — the piece that lies over the mouth
  // (0,8 of its width, its depth long) comes off, the rest stays flat where it lay (the owner, 2026-12-22: it was broken into two dozen
  // pieces that stayed on the ground); half a second at least from crack to crack
  _pry(dt, r, edge, inside, c, w, deep) {
    const app = this.app, now = app.clock || 0, il = Math.hypot(inside.x - edge.x, inside.z - edge.z) || 1, ix = (inside.x - edge.x) / il, iz = (inside.z - edge.z) / il;
    const S = R(0.001), cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), at = (q) => [r.x + q[0] * S * cs + q[1] * S * sn - edge.x, r.z - q[0] * S * sn + q[1] * S * cs - edge.z];
    // (its near end over the mouth: the edge 100 mm under it at least)
    // (a slab past both sides of the bucket: 0,72–0,84 of its width comes off; past one side only — up to that side)
    let aLo = Infinity, aHi = -Infinity; for (const q of r.cells) { const [x, z] = at(q), a = x * c[0] + z * c[1]; aLo = Math.min(aLo, a); aHi = Math.max(aHi, a); }
    const both = aLo < -w * 0.42 && aHi > w * 0.42, B = w * (both ? 0.36 : 0.44), Bw = w * (both ? 0.06 : 0.04);
    let near = -Infinity, end = Infinity; for (const q of r.cells) { const [x, z] = at(q); if (Math.abs(x * c[0] + z * c[1]) < B - w * 0.02) { const s = x * ix + z * iz; near = Math.max(near, s); end = Math.min(end, s); } }
    if (near < R(0.05)) return;
    const LV = app.lumpView, m = LV.meshes.get(r.id), pr = (this._prying ||= new Map()); let b = pr.get(r.id); if (!b || now - b.last > 1.5) pr.set(r.id, b = { t: 0, last: now - dt });   // (each its own: two under the edge at once reset one another)
    b.t += Math.min(0.15, Math.max(dt, now - b.last)); b.last = now;
    app.sfx?.play?.('chisel', { gap: 0.35, at: edge, vol: 0.45 });
    if (inside && this.drv === 'loader' && this.v > 0) this.v = Math.max(this.v * 0.6, Math.min(this.v, R(0.35)));   // (it drives on against the weight and the bond of it: slowly, not through it)
    // (it lies on the edge that has gone under it and comes up with it, turned on its far end: 1–5° — not the steel through it — the realist, 427)
    const reach = Math.max(R(0.2), -end), ang = Math.max(0.018, Math.min(0.087, Math.atan2(Math.max(0, edge.y + R(0.012) - (m?.position.y ?? edge.y)), reach)));
    LV.tips.set(r.id, { ax: new THREE.Vector3(-iz, 0, ix), p: [edge.x + ix * end, edge.z + iz * end], goal: ang, a: LV.tips.get(r.id)?.a || 0, v: ang / 0.35, hold: 0.3 });
    const h = lumpThick(r) * MODEL_SCALE * 1000, l = h <= 100 ? Math.max(0.22, 0.35 + (h - 60) * 0.00375) : 0.5 + (h - 100) * 0.003, a0 = LV.tips.get(r.id)?.a || 0;
    if (near < R(l * 0.5) || b.t < Math.max(0.35, 0.5 * pressNeed(r, app.clock)) || now - (this._priedT ?? -9) < 0.25) return;
    // (across, as far from its end as its thickness lets it: 60 mm — 0,35 m, 100 — 0,5, 150 — 0,65, ± a fifth; the sides, when it is wider than
    // the bucket, aslant 10–20° and ragged)
    pr.delete(r.id); this._priedT = now; const far = near - Math.min(deep * 0.95, R(l * (0.85 + Math.random() * 0.3))), wob = Math.random() * 9, s1 = Math.tan(0.18 + Math.random() * 0.16), s2 = Math.tan(0.18 + Math.random() * 0.16), jag = (s, k) => Math.sin(s / R(0.05) + wob + k * 2) * Math.min(R(0.02), w * 0.02);   // (wider away from the near end: no slivers left by it)
    const ids = leverOff(app, r.id, edge, Math.random, { flat: true, pick: (x, z) => { const X = x - edge.x, Z = z - edge.z, a = X * c[0] + Z * c[1], s = X * ix + Z * iz, d = Math.max(0, near - s); return a < B + Math.min(Bw, d * s1) + jag(s, 0) && a > -B - Math.min(Bw, d * s2) + jag(s, 2) && s > far + Math.sin(a / R(0.12) + wob) * R(0.02); } });
    LV.tips.delete(r.id); for (const id of ids) LV.tips.set(id, { ax: new THREE.Vector3(-iz, 0, ix), p: [edge.x + ix * end, edge.z + iz * end], goal: leverOff.off.includes(id) ? a0 : 0, a: a0, v: Math.max(a0, 0.02) / 0.15, hold: leverOff.off.includes(id) ? 0.6 : 0 });   // (the rest down flat in 0,15 s)
    app.sfx?.play?.('stone', { at: edge, vol: 0.8 }); app.sfx?.play?.('debris', { at: edge, vol: 0.4 }); LV.lid();
  }
  // a bucket bearing on a lump — pressed down on it, into its edge, under it when it does not pass the mouth: after a while (its
  // thickness's: `pressNeed`; k less for one lifted at its edge) it cracks where it is borne on (the realist: no instant break);
  // the teeth scraping on it, the engine under load; cracked — the front comes down with a jolt (`_bounce`)
  _bear(dt, r, at, w, k = 1) {
    const app = this.app, now = app.clock || 0, B = this._bearing;
    if (!B || B.id !== r.id) this._bearing = { id: r.id, t: 0, at: at.clone(), last: now - dt };
    const b = this._bearing; if (now - b.last > 1.5) b.t *= 0.7;   // (let off a while: the cracks begun stay, a little)
    b.t += Math.min(0.15, Math.max(dt, now - b.last)); b.last = now; b.at.copy(at); this._bearNow = performance.now() / 1000;   // (borne on through the frames the front rose between: the whole time)
    app.sfx?.play?.('chisel', { gap: 0.35, at, vol: 0.45 });   // (steel teeth on concrete)
    if (b.t < pressNeed(r, app.clock) * k) return false;
    this._bearing = null;
    breakLump(app, r.id, chipR(r, w, app.clock), Math.random, at);
    const E = this.exc; if (E && E.heave > 0.005) this._bounce = { t: 0, h: E.heave };
    return true;
  }
  // the excavator's bucket — its back, its bottom, its sides as the house slews — shoves what is LOOSE in its way (a heap, spoil,
  // sand tipped there) on ahead of it, the way that part moves; pressed straight down into it, out to the sides. Firm ground still
  // holds it (the check after). Only the loose above the part's point moves: its own ground stays.
  // the excavator's bucket shoving what is loose (not cutting) — as the loader's does (the owner, 2026-11-19: slewed into a heap of sand and
  // one of crushed stone, the bucket raked thin furrows through them and the heaps stayed, through its walls; the realist: its leading wall
  // cuts one band the bucket's length, what stood over its underside goes ahead of it as one windrow at the material's angle).
  // The band: every point of its shell drawn along its whole way this step, the lowest of them over each cell (a cell round) — all
  // that is loose over that is cut (its layers kept: sand, stone, topsoil) and laid as a windrow just ahead of its leading wall,
  // along that wall; it slumps there to its angle (afterRelax, as the loader's), and once it has, the band is cleared again
  _excShove(P0, P1, teeth, noSpill = false) {
    const t = this.app.terrain, g = this.grader, c1 = t.cell, low = new Map(), foot = new Set(), footY = new Map();
    let sx = 0, sz = 0, n = 0;
    const surf = (x, z) => { const i = t.index(x, z); return t.nat[i] + t.loose[i]; };
    const mark = (x, z, y, into) => { if (!t.inside(x, z)) return; const i = t.index(x, z), ix = i % t.nx, iz = (i / t.nx) | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx > t.rx || jz > t.rz) continue; const k = jz * t.nx + jx; if (into) { into.add(k); if (y < (footY.get(k) ?? Infinity)) footY.set(k, y); } else if (y < (low.get(k) ?? Infinity)) low.set(k, y); } };
    for (let k = 0; k < P1.length; k++) {
      const a = P0[k], b = P1[k]; if (!a || !b || !t.inside(b.x, b.z) || !t.inside(a.x, a.z)) continue;
      const under = b.y <= surf(b.x, b.z) + c1 * 0.5, was = a.y <= surf(a.x, a.z) + c1 * 0.5; if (!under && !was) continue;
      if (under) mark(b.x, b.z, b.y, foot);
      sx += b.x - a.x; sz += b.z - a.z; n++;
      const L = Math.hypot(b.x - a.x, b.z - a.z), y = Math.min(a.y, b.y), steps = Math.min(40, Math.ceil(L / (c1 * 0.7)));
      for (let s2 = 0; s2 <= steps; s2++) { const f = steps ? s2 / steps : 1; mark(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, y); }
    }
    const sl = Math.hypot(sx, sz), av = sl / Math.max(1, n);
    // (its footprint a wall to the slumping soil while it is in the ground, going or standing (the realist, build 319); lifted clear or
    // put elsewhere (a jump) — none)
    const going = n > 0 && av > c1 * 0.02 && av < R(0.5);
    if (foot.size && av < R(0.5)) { let key = foot.size; for (const q of foot) key = (key * 31 + q) % 1e9; if (sl > 1e-12) this._footDir = [sx / sl, sz / sl]; const fd = this._footDir || [0, 0]; if (key !== this._footKey || !this._footSet) t.setStopCells?.('excBucket', [...foot], fd[0], fd[1], footY); this._footKey = key; this._footSet = this._footNow = true; }
    else if (this._footSet) { t.setStopCells?.('excBucket', null); this._footSet = false; }
    if (!going || !low.size) { this._excPush(P0, P1, teeth, true); return 0; }
    const ux = sx / sl, uz = sz / sl;
    // (its leading wall: the frontmost of its points in the ground along the way it goes, and how far they reach across it)
    let fr = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const b of P1) { if (!b || !t.inside(b.x, b.z) || b.y > surf(b.x, b.z) + c1 * 0.5) continue; const a2 = b.x * ux + b.z * uz, v = -b.x * uz + b.z * ux; fr = Math.max(fr, a2); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if (!(fr > -Infinity)) { for (const b of P1) { if (!b) continue; const a2 = b.x * ux + b.z * uz, v = -b.x * uz + b.z * ux; fr = Math.max(fr, a2); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } }
    const acc = (this._shoveAcc ||= new Float64Array(5));
    const clear = () => {
      let got = 0, x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
      for (const [i, y] of low) {
        const x = t.toWorldX(i % t.nx), z = t.toWorldZ((i / t.nx) | 0); if (!g.free(i, x, z) || t.comp[i] >= 0.9) continue;   // (a pressed base is not shoved)
        const over = Math.min(t.nat[i] + t.loose[i] - y, t.loose[i]); if (!(over > 1e-7)) continue;
        g.cut(i, over, acc); got += over; const ix = i % t.nx, iz = (i / t.nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz);
      }
      if (!(got > 0)) return 0;
      t._touch(Math.max(0, x0 - 2), Math.max(0, z0 - 2), Math.min(t.rx, x1 + 2), Math.min(t.rz, z1 + 2));
      // (laid against its leading wall, along it — close to it, no gap (the realist): a windrow there; it slumps to its angle ahead and to the sides)
      const ahead = fr + R(0.08), span = Math.max(R(0.2), v1 - v0), K = Math.max(2, Math.ceil(span / R(0.25)));
      for (let q = 0; q < K; q++) { const v = v0 + span * (q + 0.5) / K, ax = ux * ahead - uz * v, az = uz * ahead + ux * v; if (!t.inside(ax, az)) continue; for (let m = 0; m < 5; m++) if (acc[m] > 0) t.deposit(ax, az, acc[m] * t.cellArea / K, R(0.18), 0, m); }
      acc.fill(0);
      return got;
    };
    // (its mouth under the heap's top as it goes: what lies over the mouth falls in by its own weight (the realist — a spoon drawn through
    // sugar): the share of the column over the mouth that the mouth passes under this step, up to what the bucket holds; its mouth over
    // the heap — nothing. Taken before the room is cleared: what is over its mouth goes in, not into the windrow)
    { const E = this.exc, dg = this.digG, mp = E?.mouthPoints?.();
      if (!noSpill && dg && mp?.length && E.mouthUp?.() > 0.3) {
        // (the realist's measure: the mouth's width × its way this step × the mean height of soil over it — gathered from the cells over it,
        // each its share of what lies there)
        const cap = R(1) ** 3 * 0.4 / t.cellArea, room = cap * E.holdShare() - dg.load - this._lumpL(), cells = new Map(); let took = 0, sumO = 0, nO = 0;
        for (const m of mp) { if (!t.inside(m.x, m.z)) continue; const i = t.index(m.x, m.z); nO++; if (cells.has(i) || !dg.free(i, m.x, m.z)) continue; const over = Math.min(t.nat[i] + t.loose[i] - m.y, t.loose[i]); if (over > 1e-7) { cells.set(i, over); sumO += over; } }
        let sumP = 0; for (const m of mp) { if (!t.inside(m.x, m.z)) continue; const i = t.index(m.x, m.z); sumP += Math.max(0, Math.min(t.nat[i] + t.loose[i] - m.y, t.loose[i])); }
        const meanO = nO ? sumP / nO : 0;   // (the mean height of soil over the mouth's points, those clear of it counted as none)
        const want = Math.min(room, (E.secW || R(0.9)) * av * meanO / t.cellArea, R(1) ** 3 * 0.55 / 30 / t.cellArea);   // (in cell heights × cellArea = volume; no faster than ~0,5 m³/s)
        if (want > 0 && sumO > 0) for (const [i, over] of cells) { const tk = Math.min(over, want * over / sumO); dg.cut(i, tk); took += tk; }
        if (took > 0) { E.load = Math.min(1, dg.load / cap); this.app.sfx.play('soil_dump', { gap: 0.5, at: mp[0], vol: 0.25 }); }
      } }
    const moved = clear();
    this._slumpAt = [ux * (fr + R(0.08)) - uz * (v0 + v1) / 2, uz * (fr + R(0.08)) + ux * (v0 + v1) / 2];   // (afterRelax: the windrow slumps to its angle)
    this._wallPass = clear;   // (and what slumped back into its band since: out again)
    this._pushStat = (this._pushStat || 0) + moved;   // (for the tests)
    this._pushLoad = (this._pushLoad || 0) + moved * t.cellArea * MODEL_SCALE ** 3;   // (m³ shoved lately: the slew slows under it)
    if (moved > 0) this.app.sfx.play('soil_dump', { gap: 0.6, at: P1[0], vol: 0.35 });
    this._excPush(P0, P1, teeth, true);   // (a lump of concrete in its way: shoved on with it)
    return moved;
  }
  _excPush(P0, P1, teeth, lumpsOnly = false) {
    const t = this.app.terrain, g = this.grader; let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1, moved = 0;
    const touch = (c) => { const ix = c % t.nx, iz = (c / t.nx) | 0; x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz); };
    if (!lumpsOnly) {
    // (the owner, 2026-11-19: «it does not push anything with its back, bottom or sides» — a heap went 2 cm: what it shoved went
    // 5 cm on from each point, inside the bucket's own outline still, and slumped back through it — the bucket was no wall to
    // the soil. Now: the cells the bucket stands in (its points under the surface, the 3 × 3 round each) are its footprint — the
    // soil lies against it, not through it (terrain stops, as a truck's tyres) — and what it shoves goes out past its face)
    const foot = new Set(), sum = [0, 0, 0], lowY = new Map();
    for (let k = 0; k < P1.length; k++) {
      const b = P1[k]; if (!b || !t.inside(b.x, b.z)) continue; const i = t.index(b.x, b.z); if (b.y > t.nat[i] + t.loose[i] + t.cell * 0.5) continue;
      const ix = i % t.nx, iz = (i / t.nx) | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const jx = ix + dx, jz = iz + dz; if (jx >= 0 && jz >= 0 && jx <= t.rx && jz <= t.rz) { const c = jz * t.nx + jx; foot.add(c); lowY.set(c, Math.min(lowY.get(c) ?? Infinity, b.y)); } }
      const a = P0[k]; if (a) { sum[0] += b.x - a.x; sum[1] += b.z - a.z; sum[2]++; }
    }
    const past = (x, z, ux, uz) => {   // (from a point of the bucket, the way it goes: the first free cell out of its footprint, and 1,5 cells on)
      for (let d = t.cell * 1.6; d < R(1.4); d += t.cell * 0.7) { const qx = x + ux * d, qz = z + uz * d; if (!t.inside(qx, qz)) return -1; const j = t.index(qx, qz); if (foot.has(j)) continue; const ex = qx + ux * t.cell * 1.5, ez = qz + uz * t.cell * 1.5; if (!t.inside(ex, ez)) return -1; const e = t.index(ex, ez); return g.free(e, ex, ez) && !foot.has(e) ? e : g.free(j, qx, qz) ? j : -1; }
      return -1;
    };
    // (each part's whole way this frame swept — a fast slew goes 0,2 m a frame — a band ±1,5 cells about it; what is loose over the
    // part's height there is carried on ahead of where the part is now)
    for (let k = 0; k < P1.length; k++) {
      const a = P0[k], b = P1[k]; if (!a || !b || !t.inside(b.x, b.z)) continue;
      let dx = b.x - a.x, dz = b.z - a.z, h = Math.hypot(dx, dz), y = Math.min(a.y, b.y);
      if (h < t.cell * 0.02) { dx = b.x - teeth.x; dz = b.z - teeth.z; h = Math.hypot(dx, dz); if (h < 1e-9) continue; }   // (pressed down: squeezed out sideways)
      const ux = dx / h, uz = dz / h, n = Math.max(1, Math.ceil(Math.min(h, R(0.5)) / (t.cell * 0.7)));
      const j = past(b.x, b.z, ux, uz); if (j < 0) continue; const jx = t.toWorldX(j % t.nx), jz = t.toWorldZ((j / t.nx) | 0);
      for (let s = 0; s <= n; s++) for (let q = -1.5; q <= 1.5; q += 1) {
        const f = s / n, px = a.x + (b.x - a.x) * f - uz * q * t.cell, pz = a.z + (b.z - a.z) * f + ux * q * t.cell; if (!t.inside(px, pz)) continue;
        const i = t.index(px, pz); if (i === j || !g.free(i, px, pz) || t.comp[i] >= 0.9) continue;   // (a pressed base is not shoved)
        const over = Math.min(t.nat[i] + t.loose[i] - y, t.loose[i]); if (!(over > 1e-7)) continue;
        // (the windrow before it loses some to the sides as it goes — two low ridges along its way: ~20 % a metre of the way, not a
        // quarter each step — at tens of steps a second that left nothing before it within half a metre)
        const sx = -uz * t.cell * 2.5, sz = ux * t.cell * 2.5, kL = t.inside(jx + sx, jz + sz) ? t.index(jx + sx, jz + sz) : j, kR = t.inside(jx - sx, jz - sz) ? t.index(jx - sx, jz - sz) : j;
        const side = Math.min(0.25, 0.2 * h / R(1));
        t._move(i, j, over * (1 - side)); if (t.loose[i] > 0) { const rest = Math.min(t.loose[i], over * side); t._move(i, kL, rest / 2); t._move(i, kR, rest / 2); touch(kL); touch(kR); }
        moved += over; touch(i); touch(j);
      }
    }
    // (and all its footprint as it goes: what is loose there over the bucket's underside — between its points too, under its round
    // bottom — goes out past its face the way it goes: the windrow before it; ~40 % of its way was left standing by the points)
    { const sl = Math.hypot(sum[0], sum[1]), av = sl / Math.max(1, sum[2]);   // (the mean way its points went)
      if (av > t.cell * 0.02 && av < R(0.5) && lowY.size) { const ux = sum[0] / sl, uz = sum[1] / sl;
        for (const [i, y] of lowY) { if (!g.free(i, t.toWorldX(i % t.nx), t.toWorldZ((i / t.nx) | 0)) || t.comp[i] >= 0.9) continue;
          const over = Math.min(t.nat[i] + t.loose[i] - y, t.loose[i]); if (!(over > 1e-7)) continue;
          const x = t.toWorldX(i % t.nx), z = t.toWorldZ((i / t.nx) | 0), j = past(x, z, ux, uz); if (j < 0) continue;
          t._move(i, j, over); moved += over; touch(i); touch(j); } } }
    // (its footprint a wall to the slumping soil while it is in the ground, going or standing (the realist: the cut's sides do not
    // run in through it) — out of it the way it last went; what is tipped there lands as it falls (terrain: stops of kind 2);
    // lifted clear, or the machine put elsewhere (a jump), nothing: the soil is free again)
    { const sl = Math.hypot(sum[0], sum[1]), av = sl / Math.max(1, sum[2]);
      if (foot.size && av < R(0.5)) { if (av > t.cell * 0.02) this._footDir = [sum[0] / sl, sum[1] / sl]; const fd = this._footDir || [0, 0]; let key = foot.size; for (const c of foot) key = (key * 31 + c) % 1e9; if (key !== this._footKey || !this._footSet) t.setStopCells?.('excBucket', [...foot], fd[0], fd[1], lowY); this._footKey = key; this._footSet = this._footNow = true; } else if (this._footSet) { t.setStopCells?.('excBucket', null); this._footSet = false; } }   // (a jump — the machine put elsewhere — is no going; the same footprint as last frame — a bucket standing — is not set again: the soil round it is not woken every frame)
    this._pushStat = (this._pushStat || 0) + moved;   // (for the tests)
    this._pushLoad = (this._pushLoad || 0) + moved * t.cellArea * MODEL_SCALE ** 3;   // (m³ shoved lately: the windrow it is driving — the slew slows under it)
    if (moved > 0) { t._touch(Math.max(0, x0 - 2), Math.max(0, z0 - 2), Math.min(t.rx, x1 + 2), Math.min(t.rz, z1 + 2)); this.app.sfx.play('soil_dump', { gap: 0.6, at: P1[0], vol: 0.35 }); }
    }
    // (a lump of concrete in the way of its back or side — on the ground or in a heap: shoved on with it, the way the bucket goes)
    const LV = this.app.lumpView, O = this.app.objects;
    if (LV) for (const r of O.all('lump')) {
      if (r.at === 'truck' || LV.isHeld(r.id)) continue;
      const m = LV.meshes.get(r.id); if (!m) continue;
      const sz = lumpSize(r);
      for (let k = 0; k < P1.length; k++) {
        const a = P0[k], b = P1[k]; if (!a || !b) continue;
        if (Math.hypot(b.x - m.position.x, b.z - m.position.z) > sz.r || b.y > m.position.y + sz.h || b.y < m.position.y - R(0.05)) continue;
        const dx = b.x - a.x, dz = b.z - a.z, dl = Math.hypot(dx, dz); if (dl < R(0.001)) continue;
        // (shoved at the bucket's own pace, turning about where it is pushed — pushed by a corner it swings round toward the line of the
        // push; the ground before its leading edge heaped into a windrow — the realist)
        const rx = b.x - m.position.x, rz = b.z - m.position.z, dyaw = Math.max(-0.2, Math.min(0.2, (rz * dx - rx * dz) / Math.max(sz.r * sz.r, R(0.05) ** 2) * 0.6));
        O.update(r.id, { x: +(r.x + dx).toFixed(6), z: +(r.z + dz).toFixed(6), yaw: +((r.yaw || 0) + dyaw).toFixed(4) }); LV.shoved.add(r.id); this.app.sfx.play('stone', { gap: 0.5, at: m.position, vol: 0.3 });
        { const f = [dx / dl, dz / dl], half = lumpExtent(r, f[0], f[1]) / 2, wid = lumpExtent(r, -f[1], f[0]) / 2; this._bulldoze(m.position.x + f[0] * (half + R(0.03)), m.position.z + f[1] * (half + R(0.03)), f, wid, m.position.y - R(0.02), -R(0.3), false); }
        break;
      }
    }
    return moved;
  }
  _bulldoze(x, z, f, hw, y, back = 0, looseOnly = false) {
    this._slumpAt = [x + f[0] * (R(0.35) + back), z + f[1] * (R(0.35) + back)];
    const t = this.app.terrain, g = this.grader, push = (this._pushC ||= new Float64Array(4));
    let any = false;
    for (let q = -hw; q <= hw; q += t.cell * 0.7) {
      const px = x - f[1] * q, pz = z + f[0] * q;
      if (!t.inside(px, pz)) continue;
      const i = t.index(px, pz);
      if (!g.free(i, px, pz)) continue;
      const over = Math.min(t.nat[i] + t.loose[i] - y, looseOnly ? t.loose[i] : Infinity);
      if (over > 1e-7) { g.cut(i, over, push); any = true; }
    }
    if (!any) return;
    const ix = Math.round(t.toCellX(x)), iz = Math.round(t.toCellZ(z)), n = Math.ceil(hw / t.cell) + 1;
    t._touch(Math.max(0, ix - n), Math.max(0, iz - n), Math.min(t.rx, ix + n), Math.min(t.rz, iz + n));
    // (right against the bucket's face, the width of it: a windrow growing there — it slumps out ahead and to the sides from there, not appearing far off)
    // (gathered: the passes of a frame push it to the same place — it is laid there once)
    const ax = x + f[0] * (R(0.35) + back), az = z + f[1] * (R(0.35) + back), P = this._pend;
    if (P && (Math.hypot(P.x - ax, P.z - az) > R(0.06) || P.hw !== hw)) this._flushPush();
    const Q = (this._pend ||= { x: ax, z: az, f: [f[0], f[1]], hw, v: new Float64Array(4) });
    for (const m of [0, 1, 2, 3]) { Q.v[m] += push[m]; push[m] = 0; }
  }
  // the windrow gathered this frame, laid against the bucket's face across its width
  _flushPush() {
    const P = this._pend; if (!P) return;
    this._pend = null;
    const t = this.app.terrain, { x, z, f, hw } = P;
    for (const m of [0, 1, 2, 3]) if (P.v[m] > 0) for (const q of [-0.6, -0.2, 0.2, 0.6]) { const ax = x - f[1] * hw * q, az = z + f[0] * hw * q; if (t.inside(ax, az)) t.deposit(ax, az, P.v[m] * t.cellArea / 4, R(0.18), 0, m); }
  }
  // what ran out of the tipped body this frame: a stream of it off the tailgate's lip down to the
  // ground, and there a heap — each material as it is mixed in the body — that grows up to the
  // tail and slumps to its angle (a cone, not a smear: it lands in one place)
  _tipOut(dt) {
    const app = this.app, t = app.terrain, T = this.truck, v = T.outflow || 0;
    T.outflow = 0;
    this.app.sfx.engine('tip', v > 0 || T.tipGoal > T.tip + 0.01 ? 0.6 : 0);
    if (!(v > 0)) return;
    const lip = T.tailLip(new THREE.Vector3()), fx = Math.cos(T.yaw), fz = -Math.sin(T.yaw), r = Math.random;
    const gx = lip.x - fx * R(0.25), gz = lip.z - fz * R(0.25);
    // (the stream off the tailgate's lip, as wide as the gate opens, down onto the heap)
    { const col = new THREE.Color(0, 0, 0), mx = T.mix, tot = mx.reduce((a, v) => a + v, 0) || 1; for (let m = 0; m < 5; m++) { const c = BUCKET_COL[m]; col.r += c.r * mx[m] / tot; col.g += c.g * mx[m] / tot; col.b += c.b * mx[m] / tot; }
      (this.streams ||= new Streams(this.app.scene)).set(2, lip, new THREE.Vector3(gx, t.heightAt(gx, gz), gz), T.hz * 0.8, col, Math.min(1, v / (R(0.02) ** 3)), new THREE.Vector3(-fz, 0, fx)); }
    const mix = T.mix, tot = mix.reduce((a, v) => a + v, 0) || 1;
    for (const m of [0, 1, 2, 3, 4]) {
      const a = v * mix[m] / tot; if (!(a > 0)) continue;
      // (the stream wanders across the gate's width as it runs: the heap grows round, not cut by the grid)
      const w = (r() * 2 - 1) * R(0.45), u = (r() - 0.3) * R(0.3), dx = gx - fz * w - fx * u, dz = gz + fx * w - fz * u;
      if (t.inside(dx, dz)) t.deposit(dx, dz, a, R(0.3), 0, m);
      // (the stream: crumbs off the lip, across the tailgate's width, falling)
      const n = Math.min(10 * CRUMB_N[m], (2 + Math.round(a / (R(0.01) ** 3))) * CRUMB_N[m]);
      for (let j = 0; j < n; j++) {
        const w = (r() * 2 - 1) * T.hz * 0.45, pos = new THREE.Vector3(lip.x - fz * w, lip.y, lip.z + fx * w);
        app.particles.emit(pos, new THREE.Vector3(-fx * R(0.5) * (0.4 + r()), -R(0.4) * r(), -fz * R(0.5) * (0.4 + r())), 0, crumbR(m), m === 1 ? 0 : 0.05, 0, m);
      }
    }
    this._slumpAt = [gx, gz]; this._roundHeap = true;
    if (T.load < 0.003) { T.load = 0; T.hf.fill(0); }
  }
  // a frame of pouring: a share of each material out over the lip, as falling crumbs (they land
  // where they fall: the volume goes down there), or into the truck's body under it
  _pour(dt, e, f, hw) {
    const app = this.app, t = app.terrain, g = this.grader, T = this.truck, L = this.loader;
    const rate = Math.min(1, (-L.tilt - 0.45) / 0.45) * this.cap * 1.3 * dt, k = Math.min(1, rate / g.load);
    const q = T?.root.visible && T.loaded ? T.root.worldToLocal(e.clone()) : null, b = T?.bodyBox;
    const truck = q && q.x > b.min.x - R(0.1) && q.x < b.max.x + R(0.1) && q.z > b.min.z - R(0.25) && q.z < b.max.z + R(0.25);
    const r = Math.random, N = 10;
    // (the stream off the lip, down to where it lands — the load in the body, the ground)
    {
      const land = e.clone().add(new THREE.Vector3(f[0] * R(0.3), 0, f[1] * R(0.3)));
      land.y = truck ? Math.max(T.surfaceAt(land), T.root.localToWorld(new THREE.Vector3(0, b.min.y, 0)).y) : app.terrain.heightAt(land.x, land.z);
      if (g.load > 1e-9) (this.streams ||= new Streams(app.scene)).set(0, e.clone().add(new THREE.Vector3(f[0] * R(0.04), 0, f[1] * R(0.04))), land, hw * 1.7, this._mix(), Math.min(1, (-L.tilt - 0.45) / 0.45), new THREE.Vector3(-f[1], 0, f[0]));
    }
    for (const m of [0, 1, 2, 3, 4]) {
      const a = g.carry[m] * k; if (a <= 0) continue;
      g.carry[m] -= a;
      const vol = a * t.cellArea;
      // (into the body as much as it takes; what it does not, runs over its side onto the ground)
      // (into the body all of it, a heap where it lands: what it does not hold at its angle runs over its sides)
      if (truck) { T.addMix(m, vol / T.cap); T.pourAt(e.clone().add(new THREE.Vector3(f[0] * R(0.3), 0, f[1] * R(0.3))), vol / T.cap); this._intoTruck = true; }
      const Nm = N * CRUMB_N[m];
      for (let j = 0; j < Nm; j++) {
        const w = (r() * 2 - 1) * hw * 0.9, pos = new THREE.Vector3(e.x - f[1] * w + f[0] * R(0.05), e.y + R(0.05), e.z + f[0] * w + f[1] * R(0.05));
        const vel = new THREE.Vector3(f[0] * R(0.4) * (0.5 + r()), -R(0.3) * r(), f[1] * R(0.4) * (0.5 + r()));
        app.particles.emit(pos, vel, truck ? 0 : vol / Nm, crumbR(m), m === 1 ? 0 : 0.05, 0, m);   // (a lump here and there; it rolls down)
      }
    }
    if (g.load < 1e-7) g.carry.fill(0);
  }
  // the shares of the materials in the bucket (soil, sand, g5, g20)
  _mixW() {
    const c = this.grader.carry, tot = c[0] + c[1] + c[2] + c[3] + c[4], w = (this._mw ||= [1, 0, 0, 0, 0]);
    if (tot > 0) for (let k = 0; k < 5; k++) w[k] = c[k] / tot;
    return w;
  }
  // the finger on the truck's body (the ray from the camera): the point over it at the top of its sides, where a shovel
  // is held to throw its load in (→ a world point, or null)
  truckAim(ray) {
    const T = this.truck; if (!ray || !T?.loaded || !T.root.visible || T.tip > 0.05) return null;
    T.root.updateMatrixWorld(true);
    const top = T.bed.localToWorld(new THREE.Vector3(T.x0 + T.hx / 2, T.rim, 0)).y, p = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -top), p)) return null;
    const q = T.bed.worldToLocal(p.clone());
    if (q.x < T.x0 || q.x > T.x0 + T.hx || Math.abs(q.z) > T.hz / 2) return null;
    // (a little in from the sides: what leaves the blade falls inside them)
    q.x = Math.max(T.x0 + R(0.25), Math.min(T.x0 + T.hx - R(0.25), q.x)); q.z = Math.max(-T.hz / 2 + R(0.25), Math.min(T.hz / 2 - R(0.25), q.z)); q.y = T.rim;
    return T.bed.localToWorld(q);
  }
  // what has run over the top of the truck's sides: it falls off them to the ground as crumbs, each with its share — the
  // heap grows by the wheels where they land (the load's materials as they are mixed in it)
  _overTop() {
    const T = this.truck; if (!T?.spills.length) return;
    const app = this.app, P = app.particles, w = T.mixW(), r = Math.random, sp = T.takeSpills();
    let tot = 0; for (const s of sp) tot += s.v;
    if (!(tot > 0)) return;
    // (a few crumbs a frame however much: each spill a crumb or two, a big one more — fine sand as a curtain of many grains;
    // no more than ~160 bits a frame)
    const per = Math.max(tot / 40, R(0.025) ** 3), many = 1 + 5 * w[1];
    let want = 0; for (const s of sp) want += Math.max(1, Math.min(4, Math.round(s.v / per))) * many;
    const k = Math.min(1, 160 / Math.max(1, want));
    for (const s of sp) {
      const n = Math.max(1, Math.round(Math.max(1, Math.min(4, Math.round(s.v / per))) * many * k));
      for (let j = 0; j < n; j++) {
        let m = 0, u = r(); for (let q = 0; q < 5; q++) { u -= w[q]; if (u <= 0) { m = q; break; } }
        const vel = s.n.clone().multiplyScalar(R(0.05 + r() * 0.2)).add(new THREE.Vector3((r() - 0.5) * R(0.15), -R(0.05), (r() - 0.5) * R(0.15)));
        // (along the side ±0,15 m from the edge's cell it came over: a ridge along the side, not a cone in one place)
        const a = (r() * 2 - 1) * R(0.15), p = s.p.clone().add(new THREE.Vector3(-s.n.z * a, 0, s.n.x * a));
        P.emit(p, vel, s.v / n, crumbR(m), m === 1 ? 0 : 0.08, 0, m, true);
      }
    }
  }
  // where what runs over the truck's side lands: just outside the side nearest to p, level with it
  _overSide(p) {
    const T = this.truck, q = T.root.worldToLocal(p.clone()), bb = T.bodyBox;
    const out = q.z > (bb.min.z + bb.max.z) / 2 ? bb.max.z + R(0.35) : bb.min.z - R(0.35);
    return T.root.localToWorld(new THREE.Vector3(Math.max(bb.min.x, Math.min(bb.max.x, q.x)), bb.max.y, out));
  }
  // the colour of what is in the bucket (the materials mixed as they are in it)
  _mix() {
    const c = this.grader.carry, tot = c[0] + c[1] + c[2] + c[3] + c[4], out = (this._mixC ||= new THREE.Color());
    out.setRGB(0, 0, 0);
    if (tot <= 0) return out.set(BUCKET_COL[0]);
    for (const m of [0, 1, 2, 3, 4]) if (c[m] > 0) { const k = c[m] / tot, col = BUCKET_COL[m] || BUCKET_COL[0]; out.r += col.r * k; out.g += col.g * k; out.b += col.b * k; }
    return out;
  }

  // undo while it works: what it did since the last commit is taken back
  abort() {
    const app = this.app, L = this.loader;
    if (this.state === 'drive') {
      if (app.journal.pending?.type !== 'drive') return false;
      app.journal.cancel(); this.grader.carry.fill(0); L.load = 0; this.v = 0;
      const r = this.rec; if (r) L.place(app.terrain, r.x, r.z, r.yaw);
      const T = this.truck, q = this.recOf('truck'); if (T && q) { T.place(app.terrain, q.x, q.z, q.yaw); T.load = q.load || 0; T.setMix(q.mix); }
      const E = this.exc, qe = this.recOf('excavator'); if (E && qe) { E.place(app.terrain, qe.x, qe.z, qe.yaw); for (const k of ['swing', 'boom', 'stick', 'curl']) E[k] = E[k + 'Goal'] = qe[k] || 0; E.load = qe.load || 0; this.digG?.carry.fill(0); }
      return true;
    }
    if (this.state === 'work') {
      this.state = 'idle'; this.path = []; this.finger = false;
      app.sfx.scrapeStop();
      this.grader.carry.fill(0); L.load = 0;
      app.journal.cancel();
      L.place(app.terrain, this.start.x, this.start.z, this.start.yaw);
      this.area = null; this._rectDraw();
      app.ui?.refresh();
      return true;
    }
    if (this.state === 'haul') {
      if (app.journal.pending?.type === 'haul') app.journal.cancel();
      this.grader.carry.fill(0); L.load = 0; this.heap = null;
      const T = this.truck, r = this.recOf('truck');
      if (T && r) { T.place(app.terrain, r.x, r.z, r.yaw); T.load = r.load || 0; T.setMix(r.mix); T.root.visible = !r.away; }
      this.state = 'idle'; this.phase = null; this.area = null; this._rectDraw();
      app.sfx.scrapeStop();
      app.ui?.refresh();
      return true;
    }
    return false;
  }
  sync() {}
  // where the camera's focus goes while it works
  focus(out) { const L = this.state === 'drive' && this.drv === 'truck' ? this.truck : this.loader; return L?.loaded ? out.set(L.x, L.y + R(1), L.z) : null; }
}
