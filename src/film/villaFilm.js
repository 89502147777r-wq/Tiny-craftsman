import * as THREE from 'three';
import { MODEL_SCALE, M_SAND } from '../config.js';
import { look } from './director.js';
import { loadPhysics, physicsReady } from '../world/physics.js';
import { digPit, bedPit } from '../tools/pitJob.js';
import { edges } from '../world/outlines.js';
import { SLOTS, VILLA, DAYS, LENGTH, SIZE } from './hvPlan.js';
import { Ledger } from './ledger.js';
import { findSlab, slabHole } from '../tools/slab.js';
import { roofArea } from '../world/roof.js';
import { slabRuns, findRail } from '../world/railing.js';
import { findOpenings } from '../tools/windowFit.js';
import { ext, OFF, CELL, cutPiece, runsOf, ck, railCols, bracketRows, VENT_SUB } from '../world/facade.js';

// «$10,000 vs $1,000,000» — the bottom half: the $1,000,000 villa (the owner's sheet «Современная вилла хай-тек / лофт», 22,4 × 14,8 m,
// two floors, +3,600 / +7,200; docs/ideas/house-vs-villa.md). The house's twin film on the shared timetable (hvPlan.js): the excavator,
// the sand and stone, the slab on its bed; the first floor's walls with the glass openings and the terrace's columns; the floor slab
// over it, 3 m out over the terrace, the stair's well; the upper floor set back over the inner walls; the roof slab; «+28 DAYS» —
// the props out; the stair; the flat roofs, the glass, the grey render, the wood, the white fascias, the glass railing. As the owner
// sees it: a slab — aerated block walls — a floor slab — and so on.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
// the plan (mm; the sea toward −z; the glass front with its terraces toward +z — the camera's side)
export const V_AT = {
  x0: -11200, x1: 11200, zb: -7400, zf: 4400, zt: 7400,   // (the back wall, the front wall's face, the terraces' edge)
  pit: { x0: -11600, x1: 11600, z0: -7800, z1: 7800, depth: 450, bed: 300, slab: 300 },
  wall: 300, F1: 13, F2: 12,                               // (courses: the first floor 13 × 253 = 3,3 m, the upper 12)
  up: { x0: -11200, x1: 5300, z0: -7400, z1: 1400 },      // (the upper floor: over the back, the left and the inner walls)
  well: [6100, -4300, 7300, 900],                         // (the stair's well in the floor slab, mm: x0, z0, x1, z1)
  cols: [-11050, -3700, 3700, 11050],                     // (the terrace's columns' x, at z = 7100)
};

export function* villaFilm(d, app) {
  const V = THREE.Vector3, O = app.objects, T = app.terrain, G = app.concreteGear, st = app.settings, A = V_AT, mt = app.machineTool;
  Object.assign(st, { dayHour: 10, pump: 1, rebarD: 12, rebarStep: 200, cover: 50 });
  app.sky.setHour(10);
  d.lock = true; d.hand = 0.25;
  st.propsSeeded = true; for (const r of O.all('siteprop')) O.remove(r.id);
  loadPhysics().catch(() => {});
  if (app.shovel) app.shovel.root.visible = false;
  const g = T.heightAt(0, 0), P = (x, y, z) => new V(MM(x), g + MM(y), MM(z)), idle = () => !app.busy();
  const say = (m) => { (d.notes = d.notes || []).push([+d.t.toFixed(1), m]); };
  const L = new Ledger(d, VILLA);
  const at = (k) => { L.setDay(DAYS.villa[k]); };
  const until = (k) => d.until(() => d.t >= SLOTS[k][1]);
  const finish = () => { if (app.physJob) app.physJob.finish?.(); d.jumpTo(idle, 600); };
  let shotN = 0;
  let excOn = null;
  const toolPt = () => {
    if (excOn != null && mt.exc) { const ph = mt._ad?.ph; if (!toolPt.e || ['reach', 'lower', 'drag', 'curl'].includes(ph)) toolPt.e = mt.exc.teethWorld(new V()); return toolPt.e.clone(); }
    if (G.show === 'hose' && G.pump?.ready) return G.pump.spout().clone().add(new V(0, -MM(400), 0)); if (G.show) return G.pos.clone(); return null; };
  const shots = (list) => { const id = ++shotN; let i = -1, t1 = -1; const f = () => { if (id !== shotN) return true; if (d.t >= t1) { i = Math.min(i + 1, list.length - 1); const [sec, e, a, v = d.speed] = list[i]; d.cut(look(P(...e), P(...a)), { drift: 0.004, push: 0.008, hand: 0.2 }); d.speed = v; if (excOn != null) excOn = v; t1 = i < list.length - 1 ? d.t + sec : 1e9; } return false; }; f(); d.each(f); };
  const follow = (list) => { const id = ++shotN; let k = -1, t1 = -1, eye = null, aim = null; const f = () => { if (id !== shotN) return true; const p = toolPt(); if (!p) return false; if (!eye || d.t >= t1) { k = Math.min(k + 1, list.length - 1); const [sec, [dx, dy, dz], v] = list[k]; eye = new V(p.x + MM(dx), g + MM(dy), p.z + MM(dz)); aim = p.clone(); d.cut(look(eye, aim), { drift: 0.004, push: 0.006, hand: 0.2 }); d.speed = v; if (excOn != null) excOn = v; t1 = k < list.length - 1 ? d.t + sec : 1e9; } else { aim.lerp(p, 1 - Math.exp(-d.dt * 2.5)); if (d.shot) d.shot.goal = d.shot.from = d._full(look(eye, aim), d.shot.goal); } return false; }; f(); d.each(f); };
  // the excavator of the game, driven by the game's driver (as in the excavator's film)
  d.each(() => { if (excOn == null || !mt.exc) return false; let dt = d.dt * excOn; app.sfx?.engine?.('excavator', 0.55); app.sfx?.engine?.('hydraulic', 0.4);
    while (dt > 1e-6) { const h = Math.min(dt, 1 / 30); mt.excDrive(h); dt -= h; } return false; });
  const Q = A.pit;

  // ---- 1 · setting out: the pit marked — the architect's and the surveyor's bills --------------------------------------
  at('mark');
  const pit = O.add({ type: 'outline', kind: 'rect', x0: MM(Q.x0), z0: MM(Q.z0), x1: MM(Q.x1), z1: MM(Q.z1), depth: Math.round((Q.depth) / MODEL_SCALE) });
  app.sfx?.play?.('cord');
  shots([[1.0, [-9800, 600, 10400], [-11600, 0, 7800]], [1.5, [6000, 3200, 18000], [0, 0, 0]]]);
  yield until('mark');

  // ---- 2 · the pit: the excavator's buckets close, then the clock --------------------------------------------------------
  at('dig');
  if (!mt.recOf?.('excavator')) O.add({ type: 'vehicle', kind: 'excavator', x: MM(14200), z: MM(2000), yaw: Math.PI / 2, swing: 0, boom: 0, stick: 0, curl: 0, load: 0 });
  { let ok = false; mt.ensureExc().then(() => { ok = true; }); yield d.until(() => ok); }
  { const E = mt.exc; E.place(T, MM(14200), MM(2000), Math.PI / 2); for (const k of ['swing', 'boom', 'stick', 'curl']) E[k] = E[k + 'Goal'] = 0; E.swing = E.swingGoal = Math.PI / 2; E.load = 0; E.update(0); mt.excMode = 'dig'; mt._ad = null; }
  excOn = 1;
  follow([[2.2, [-2600, 900, 3200], 1], [2.0, [2800, 700, -3000], 3]]);
  yield d.sec(3.4);
  excOn = null; app.sfx?.engine?.('excavator', 0); app.sfx?.engine?.('hydraulic', 0);
  shots([[9, [8000, 6500, 22000], [0, -300, 0], 1]]);
  digPit(app, O.get(pit.id));
  { const t0 = d.t, t1 = SLOTS.dig[1]; yield d.until(() => { if (app.physJob) app.physJob.update?.(d.dt * 6); return idle() || d.t >= t1; }); }
  if (!idle()) finish();
  if (mt.exc) { mt.exc.place(T, MM(16500), MM(9500), Math.PI); mt.exc.update(0); }
  yield until('dig');

  // ---- 3 · the bed: sand and stone in layers, the plate ----------------------------------------------------------------
  at('base');
  shots([[1.4, [-3000, 1200, 10600], [-4000, -300, 5000], 2], [9, [6000, 5200, 20000], [0, -300, 0], 8]]);
  bedPit(app, O.get(pit.id), Q.bed, 'sand');
  yield d.until(() => idle() || d.t >= SLOTS.base[1] - 0.2);
  if (!idle()) finish();
  yield until('base');

  // ---- 4–6 · the slab: its boards round the pit, the two meshes, the concrete by the pump ------------------------------
  at('form');
  yield d.until(() => physicsReady());
  app.setTool('form'); st.slab = Q.slab;
  const F = app.formTool, o = O.get(pit.id), y1 = F.topFor(o), runs = edges(o).map((e) => F.run(e.a, e.b, e.n, y1, { outlineId: o.id }));
  const save = () => app.journal.act('formwork', { outlineId: o.id }, app.clock, () => { for (const r of runs) O.add(r); });
  shots([[0.9, [-9600, 700, 9800], [-11600, 0, 7800], 1], [9, [9000, 4200, 20000], [0, 0, 0], 8]]);
  F._fitRuns(runs, false, save);
  yield d.until(() => idle() || d.t >= SLOTS.form[1] - 0.1);
  if (!idle()) finish();
  yield until('form');
  at('cage');
  app.setTool('rebar'); app.rebarTool.setMode('cage');
  shots([[0.8, [-7000, 900, 9600], [-8000, 0, 5000], 3], [9, [9000, 5200, 19000], [0, 0, 0], 8]]);
  app.rebarTool.cageIn(O.get(pit.id));
  yield d.until(() => idle() || d.t >= SLOTS.cage[1] - 0.1);
  if (!idle()) finish();
  yield until('cage');
  at('pour');
  const hose = app.concreteTools.hose, yTop = y1;
  app.setTool('hose');
  { const rows = 9, path = (u) => { const i = Math.min(rows - 1, Math.floor(u * rows)), f = u * rows - i, x = Q.x0 + 900 + (Q.x1 - Q.x0 - 1800) * (i + 0.5) / rows, z = Q.z0 + 900 + (Q.z1 - Q.z0 - 1800) * (i % 2 ? 1 - f : f); return P(x, 0, z); };
    follow([[1.0, [1800, 700, 1900], 1], [1.2, [-2600, 900, -2400], 3], [9, [3800, 2600, 4800], 8]]);
    st.pump = 6; hose.down(path(0)); let u = 0;
    yield d.until(() => { u += d.dt * d.speed / 60; hose.move(path(Math.min(1, u))); return d.t >= SLOTS.pour[1] - 0.4; });
    hose.up(); }
  ++shotN;
  // (the rest of the slab: the pump's three hours, at once — the slab level to its boards' top)
  fillTo(T, Q, yTop - MM(5));
  shots([[9, [9000, 4200, 20000], [0, 0, 0]]]);
  yield until('pour');
  if (!idle()) finish();
  at('cure1');
  yield* d.lapse(7, SLOTS.cure1[1] - SLOTS.cure1[0], () => { app.clock += 9000 * d.dt; });
  for (const r of O.all('form')) O.remove(r.id);
  for (const r of O.all('outline')) O.remove(r.id);
  const top = yTop;   // (the slab's top)

  // ---- 7 · the damp course under the walls ---------------------------------------------------------------------------
  at('dpc');
  const dpc = app.wallTool.dpc; st.wallKind = 'dpc'; app.setTool('wall');
  const ax0 = A.x0 + A.wall / 2, ax1 = A.x1 - A.wall / 2, zb = A.zb + A.wall / 2, zf = A.zf - A.wall / 2, yd = (top - g) / S;
  shots([[1.0, [-8600, 1300, 6800], [-ax0 - 9000 + ax0, 300, zf], 1], [9, [9000, 5200, 19000], [0, 0, 0], 6]]);
  for (const [a, b] of [[[ax0, zf], [ax1, zf]], [[ax1, zf], [ax1, zb]], [[ax1, zb], [ax0, zb]], [[ax0, zb], [ax0, zf]]]) { if (d.t >= SLOTS.dpc[1] - 0.4) break; dpc.line(P(a[0], yd, a[1]), P(b[0], yd, b[1])); yield d.until(() => (!dpc.busy && idle()) || d.t >= SLOTS.dpc[1] - 0.3); }
  if (!idle() || dpc.busy) finish();
  yield until('dpc');

  // ---- 8 · the first floor: the walls with their glass openings, the inner walls, the terrace's columns ------------------
  at('walls');
  st.wallKind = 'block'; app.setTool('wall'); app.wallTool.setMode('lay');
  const U1 = villaUnits(top + MM(6), 1);
  say('units 1 ' + U1.length);
  let k = 0;
  shots([[1.4, [-9400, 900, 6600], [-10900, 600, zf], 1], [1.4, [-3600, 1800, 9000], [-6000, 900, zf], 3], [9, [9000, 6200, 21000], [0, 1500, 0], 8]]);
  for (; k < 3 && d.t < SLOTS.walls[0] + 2.6; k++) { yield d.until(idle); app.wallTool.layUnit(U1[k], k > 0, 3); }
  yield d.until(idle);
  { const t0 = d.t, t1 = SLOTS.walls[1] - 0.6, n0 = k; yield d.until(() => { const want = Math.min(U1.length, n0 + Math.ceil((U1.length - n0) * Math.min(1, (d.t - t0) / (t1 - t0)))); if (want > k) { app.journal.act('units', {}, app.clock, () => { for (; k < want; k++) O.add({ ...U1[k], t: +(app.clock || 0).toFixed(2) }); }); app.sfx?.play?.('block', { vol: 0.5, gap: 0.09 }); } return k >= U1.length; }); }
  for (const l of villaLintels(top + MM(6))) O.add(l);
  const top1 = Math.max(...O.all('unit').map((u) => u.p[1] + u.s[1] / 2));
  for (const x of A.cols) O.add({ type: 'column', sec: 'sq', a: 300, n: 13, course: 'block', tilt: [0, 0], x: MM(x), z: MM(7100), y0: top, h: top1 - top, dep: 0, stage: 4, cage: true, fill: 1, on: 'concrete', stripped: true });
  yield until('walls');

  // ---- 9 · the floor slab: its props and plywood, out 3 m over the terraces, the well for the stair; a week ----------------
  at('belt');
  const slab1 = findSlab(app, new V(MM(A.x0 + 150), top1 - MM(20), MM(A.zb + 150)), null, null, 0, { H: 300, cants: [[0, 1, A.zt - A.zf]] });
  say('slab 1 ' + (slab1 ? `${slab1.rec.ni}×${slab1.rec.nj}` : 'none'));
  let s1 = null;
  if (slab1) {
    app.journal.act('slab', {}, app.clock, () => { s1 = O.add(slab1.rec).id; });
    const Hh = slabHole(O.get(s1), MM(A.well[0]), MM(A.well[1]), MM(A.well[2]), MM(A.well[3]), false); if (Hh.patch) O.update(s1, Hh.patch);
    say('well ' + (Hh.patch ? 'ok' : Hh.why));
    const WV = app.wallView; WV.reveal = { id: s1, u: 0, slab: true }; WV.dirty = true;
    shots([[1.3, [-2000, 900, 12000], [-3000, 1800, 6000], 2], [9, [9000, 6200, 21000], [0, 1800, 0], 6]]);
    { const t0 = d.t; yield d.until(() => { const u = Math.min(1, (d.t - t0) / 1.6); WV.reveal = { id: s1, u, slab: true }; WV.dirty = true; if (Math.random() < 0.08) app.sfx?.play?.('metal_hit', { vol: 0.4, gap: 0.1 }); if (u >= 1) { WV.reveal = null; return true; } return false; }); }
    const b = O.get(s1); O.update(s1, { lv: b.lv.map(() => Math.round(b.H / MM(1))), sm: b.lv.map(() => 0.9), fill: 1, pourT: app.clock });
    app.sfx?.play?.('concrete');
  }
  yield until('belt');
  at('cure2');
  shots([[9, [9000, 4800, 21000], [0, 1800, 0]]]);
  yield* d.lapse(7, SLOTS.cure2[1] - SLOTS.cure2[0], () => { app.clock += 9000 * d.dt; });
  const top1s = s1 ? O.get(s1).top + O.get(s1).H : top1 + MM(300);

  // ---- 10 · the upper floor's walls (over the walls under them); the stair in its well ----------------------------------------
  at('up');
  const U2 = villaUnits(top1s + MM(6), 2);
  say('units 2 ' + U2.length);
  shots([[1.4, [-9400, 4800, 4400], [-10900, 4300, 1250], 1], [9, [9000, 8200, 21000], [0, 4800, 0], 8]]);
  k = 0;
  { const t0 = d.t, t1 = SLOTS.up[1] - 1.2; yield d.until(() => { const want = Math.min(U2.length, Math.ceil(U2.length * Math.min(1, (d.t - t0) / (t1 - t0)))); if (want > k) { app.journal.act('units', {}, app.clock, () => { for (; k < want; k++) O.add({ ...U2[k], t: +(app.clock || 0).toFixed(2) }); }); app.sfx?.play?.('block', { vol: 0.5, gap: 0.09 }); } return k >= U2.length; }); }
  for (const l of villaLintels(top1s + MM(6), 2)) O.add(l);
  // the stair: cast in the well (the game's own stair — its formwork and concrete at once here)
  { st.stairKind = 'conc'; const sw = app.wallTool.stair, pw = sw?.plan?.(P((A.well[0] + A.well[2]) / 2, (top - g) / S, (A.well[1] + A.well[3]) / 2));
    if (pw && !pw.why) O.add({ ...pw.rec, form: true, cage: true, fill: 1, pourT: app.clock - 1e6, stripped: true, sidesOff: true });
    say('stair ' + (pw ? pw.why || 'ok' : 'none')); app.sfx?.play?.('concrete'); }
  yield until('up');

  // ---- 11 · the roof slab, «+28 DAYS» — the props out under both; the flat roofs ----------------------------------------------
  at('roof');
  const top2 = Math.max(...O.all('unit').map((u) => u.p[1] + u.s[1] / 2));
  const slab2 = findSlab(app, new V(MM(A.up.x0 + 150), top2 - MM(20), MM(A.up.z0 + 150)), null, null, 0, { H: 300, cants: [[0, 1, 1000], [0, -1, 1000], [1, 0, 1000], [-1, 0, 1000]] });
  say('slab 2 ' + (slab2 ? `${slab2.rec.ni}×${slab2.rec.nj}` : 'none'));
  let s2 = null;
  shots([[1.2, [-6000, 6200, 9000], [-6000, 6400, 2400], 3], [9, [9000, 8200, 21000], [0, 4800, 0], 6]]);
  if (slab2) {
    app.journal.act('slab', {}, app.clock, () => { s2 = O.add(slab2.rec).id; });
    const WV = app.wallView; { const t0 = d.t; yield d.until(() => { const u = Math.min(1, (d.t - t0) / 1.2); WV.reveal = { id: s2, u, slab: true }; WV.dirty = true; if (u >= 1) { WV.reveal = null; return true; } return false; }); }
    const b = O.get(s2); O.update(s2, { lv: b.lv.map(() => Math.round(b.H / MM(1))), sm: b.lv.map(() => 0.9), fill: 1, pourT: app.clock });
  }
  yield* d.lapse(28, 1.0, () => { app.clock += 30000 * d.dt; });
  for (const id of [s1, s2]) if (id) O.update(id, { stripped: true, sidesOff: true, pourT: app.clock - 1e7 });
  // the flat roofs' layers: the upper roof whole; the terrace over the first floor
  for (const id of [s2, s1]) if (id) { const b = O.get(id), area = roofArea(b, O.all('unit')), [i0, j0, i1, j1] = area.bbox, c = b.c, all = [[i0 * c, j0 * c, i1 * c, j1 * c]];
    O.add({ type: 'roof', slab: id, mem: 'graphite', cop: 'ral9003', vap: all, xps: all, wedge: all, memS: all, copS: [], grav: id === s2 ? all : [], cure: [] }); app.sfx?.play?.('fabric', { vol: 0.5 }); }
  yield until('roof');

  // ---- 12 · the glass: floor to ceiling in the front's openings, windows in the rest ----------------------------------------
  at('windows');
  const ops = findOpenings(app);
  say('openings ' + ops.length);
  shots([[1.2, [-5400, 1500, 8800], [-5400, 1500, A.zf], 1], [9, [9000, 3800, 21000], [0, 2600, 0], 6]]);
  { let i = 0; const t0 = d.t; yield d.until(() => { const want = Math.min(ops.length, 1 + Math.floor((d.t - t0) / 0.18)); for (; i < want; i++) { const q = ops[i], tall = q.h > MM(2300); O.add({ type: 'window', key: tall ? 'floor' : 'pano', col: 'anth', w: q.w, h: q.h, t: q.t, x: +q.x.toFixed(6), y: +q.y0.toFixed(6), z: +q.z.toFixed(6), yaw: +q.yaw.toFixed(5) }); app.sfx?.play?.('glass', { vol: 0.45, gap: 0.1 }); } return i >= ops.length; }); }
  yield until('windows');

  // ---- 13 · the grey render, the wood on the upper front, the white fascias, the glass railing ---------------------------------
  at('facade');
  const FT = app.wallTool.facade, faces = FT.faces().filter((Fc) => Fc.y1 - Fc.y0 > MM(1500));
  say('faces ' + faces.length);
  const fsave = (Fc, patch) => FT._save(Fc, patch, 'facade-film'), slots = (Fc, layer) => { st.facLayer = layer; return FT._areaSlots(Fc, ext(Fc, 0)).slots; };
  const allCells = (Fc) => { const e = ext(Fc, OFF.fin), set = new Set(); for (let j = Math.floor(e[1] / CELL); j * CELL < e[3]; j++) for (let i = Math.floor(e[0] / CELL); i * CELL < e[2]; i++) { const a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; if (a > e[0] && a < e[2] && y > e[1] && y < e[3] && cutPiece(Fc, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) set.add(ck(i, j)); } return runsOf(set); };
  const plaster = (Fc) => { const cells = allCells(Fc); fsave(Fc, { eps: slots(Fc, 'eps') }); fsave(Fc, { glue: cells, mesh: [ext(Fc, OFF.loose)], emb: cells, pl: { 'bark:grey': cells } }); };
  st.wallKind = 'facade';
  shots([[1.2, [-8800, 1800, 8800], [-10600, 1800, A.zf], 1], [9, [10000, 4200, 22000], [0, 3000, 0], 6]]);
  { let i = 0; const t0 = d.t, t1 = SLOTS.facade[1] - 1.2; yield d.until(() => { const want = Math.ceil(faces.length * Math.min(1, (d.t - t0) / (t1 - t0))); for (; i < want; i++) { try { plaster(faces[i]); } catch (e) { say('plaster ' + e.message); } app.sfx?.play?.('plaster', { vol: 0.45, gap: 0.1 }); } return i >= faces.length; }); }
  // the white fascias round both slabs; the glass railing round the terrace on the first floor's roof
  for (const id of [s1, s2]) if (id) for (const r of slabRuns(O.get(id))) { const Fr = findRail(app, new V((r.a[0] + r.b[0]) / 2, r.y, (r.a[1] + r.b[1]) / 2), 'ral9003'); if (Fr && !Fr.why) O.add(Fr.rec); }
  if (s1) for (const r of slabRuns(O.get(s1))) { const Gr = findRail(app, new V((r.a[0] + r.b[0]) / 2, r.y, (r.a[1] + r.b[1]) / 2)); if (Gr && !Gr.why) O.add(Gr.rec); }
  app.sfx?.play?.('metal_hit', { vol: 0.4 });
  yield until('facade');

  // ---- the bills: the crew, the finishing — and the plot; the villa in the evening light (the hook's shot) ---------------------
  at('bills');
  app.sky.setHour(18.6);
  shots([[9, [10500, 2400, 22500], [0, 3200, 0]]]);
  yield d.until(() => d.t >= LENGTH - 0.6);
  L.hide();
  yield d.until(() => d.t >= LENGTH);
  d.mark('hook'); yield d.sec(0.5); d.mark('hookEnd');
}
villaFilm.prepare = async (app) => { app.terrain.natMat = M_SAND; await app.machineTool.ensureExc?.().catch?.(() => {}); };
villaFilm.seconds = LENGTH + 0.5;
villaFilm.size = SIZE;
villaFilm.place = 'beach';
villaFilm.sounds = ['till', 'thud', 'cord', 'excavator', 'hydraulic', 'soil_dump', 'sand_pour', 'gravel_pour', 'compactor', 'plank', 'hammer_nail', 'rebar', 'wire', 'pump', 'concrete', 'tap', 'torch', 'block', 'mallet', 'metal_hit', 'glass', 'plaster', 'fabric'];

// the slab's concrete to a level over its pit (the pump's hours seen in part, the rest at once): mm rect, the level y
function fillTo(T, q, y) {
  let ix0 = Infinity, iz0 = Infinity, ix1 = -1, iz1 = -1;
  for (let i = 0; i < T.conc.length; i++) {
    const ix = i % T.nx, iz = Math.floor(i / T.nx), x = T.toWorldX(ix) / S, z = T.toWorldZ(iz) / S;
    if (x < q.x0 + 30 || x > q.x1 - 30 || z < q.z0 + 30 || z > q.z1 - 30) continue;
    const h = T.heightAt(T.toWorldX(ix), T.toWorldZ(iz)), add = y - h;
    if (add > 1e-6) { T._concAdd(i, add, 0.9, 0); ix0 = Math.min(ix0, ix); ix1 = Math.max(ix1, ix); iz0 = Math.min(iz0, iz); iz1 = Math.max(iz1, iz); }
  }
  if (ix1 >= 0) { T._concTouch(ix0, iz0, ix1, iz1); T._touch?.(ix0, iz0, ix1, iz1); }
}
// the walls course by course (mm → records), blocks 600 × 250 × 300, the corners bonded; floor 1 — the outer walls with the front's six
// glass openings 3000 wide, the windows of the sides and the back, the inner walls under the upper floor's walls (along z = 1250 and
// x = 5150, door openings in them); floor 2 — over them, set back
function villaUnits(base, floor) {
  const A = V_AT, T = A.wall, J = 3, LB = 600, HB = 250, out = [];
  const N = floor === 1 ? A.F1 : A.F2;
  const R = floor === 1 ? { x0: A.x0, x1: A.x1, z0: A.zb, z1: A.zf } : { x0: A.up.x0, x1: A.up.x1, z0: A.up.z0, z1: A.up.z1 };
  // the walls: [along, face, from, to, outward sign]; along x — runs from x0 to x1 at z = face; along z — from z0 to z1 at x = face
  const walls = [['x', R.z1, 1], ['x', R.z0, -1], ['z', R.x1, 1], ['z', R.x0, -1]];
  const inner = floor === 1 ? [['x', A.up.z1 - T / 2, A.x0 + T, A.up.x1 + T / 2], ['z', A.up.x1 - T / 2, A.zb + T, A.zf - T]] : [];
  // the openings: [along, face, a0, a1, course from, course to]
  const holes = floor === 1
    ? [...[-9000, -5400, -1800, 1800, 5400, 9000].map((c) => ['x', R.z1, c - 1500, c + 1500, 0, 10]), ['z', R.x0, -900, 900, 3, 10], ['z', R.x1, -900, 900, 3, 10],
      ...[-8000, -3000, 2000].map((c) => ['x', R.z0, c - 750, c + 750, 4, 10])]
    : [['x', R.z1, -9900, -6500, 0, 9], ['x', R.z1, -4900, -1500, 0, 9], ['x', R.z1, 800, 4200, 0, 9], ['z', R.x0, -4400, -2200, 3, 9], ['x', R.z0, -8000, -6500, 4, 9], ['x', R.z0, -2000, -500, 4, 9]];
  const ihole = floor === 1 ? [['x', A.up.z1 - T / 2, -3800, -2900, 0, 8], ['z', A.up.x1 - T / 2, -2000, -1100, 0, 8]] : [];
  const lay = (ax, face, sg, a0, a1, k, list, y, isInner) => {
    const off = ((k >> 1) % 2) * (LB / 2); let a = a0 - off;
    for (; a < a1 - 1; a += LB + J) {
      const lo = Math.max(a0, a), hi = Math.min(a + LB, a1); if (hi - lo <= 60) continue;
      let segs = [[lo, hi]];
      for (const [hax, hf, h0, h1, k0, k1] of list) { if (hax !== ax || Math.abs(hf - face) > 1) continue; const lint = k === k1 + 1, g0 = lint ? h0 - 250 : h0, g1 = lint ? h1 + 250 : h1; if (k < k0 || k > k1 + 1) continue; segs = segs.flatMap(([p, q]) => (q <= g0 || p >= g1 ? [[p, q]] : [[p, g0 - J], [g1 + J, q]].filter(([u, v]) => v - u > 60))); }
      for (const [p, q] of segs) {
        const m = (p + q) / 2, w = isInner ? face : face - sg * T / 2, front = ax === 'x';
        out.push({ type: 'unit', kind: 'block', free: true, p: front ? [MM(m), y, MM(w)] : [MM(w), y, MM(m)], s: (front ? [q - p, HB, T] : [T, HB, q - p]).map(MM), q: [0, 0, 0, 1], bedT: MM(3), k });
      }
    }
  };
  for (let k = 0; k < N; k++) {
    const y = base + MM(k * (HB + J) + HB / 2);
    for (const [ax, face, sg] of walls) {
      const front = ax === 'x', full = (k % 2 === 0) === front, lo = front ? R.x0 : R.z0, hi = front ? R.x1 : R.z1;
      lay(ax, face, sg, full ? lo : lo + T, full ? hi : hi - T, k, holes, y, false);
    }
    for (const [ax, face, a0, a1] of inner) lay(ax, face, 1, a0, a1, k, ihole, y, true);
  }
  return out.sort((a, b) => a.k - b.k || a.p[0] - b.p[0]).map(({ k, ...r }) => r);
}
// the lintels over the openings (3,0 m — a 3ПБ 36 each, 250 onto the masonry each side)
function villaLintels(base, floor = 1) {
  const A = V_AT, T = A.wall, out = [];
  const R = floor === 1 ? { x0: A.x0, x1: A.x1, z0: A.zb, z1: A.zf } : { x0: A.up.x0, x1: A.up.x1, z0: A.up.z0, z1: A.up.z1 };
  const list = floor === 1
    ? [...[-9000, -5400, -1800, 1800, 5400, 9000].map((c) => ['x', R.z1, 1, c - 1500, c + 1500, 10]), ['z', R.x0, -1, -900, 900, 10], ['z', R.x1, 1, -900, 900, 10], ...[-8000, -3000, 2000].map((c) => ['x', R.z0, -1, c - 750, c + 750, 10]),
      ['x', A.up.z1 - T / 2, 0, -3800, -2900, 8], ['z', A.up.x1 - T / 2, 0, -2000, -1100, 8]]
    : [['x', R.z1, 1, -9900, -6500, 9], ['x', R.z1, 1, -4900, -1500, 9], ['x', R.z1, 1, 800, 4200, 9], ['z', R.x0, -1, -4400, -2200, 9], ['x', R.z0, -1, -8000, -6500, 9], ['x', R.z0, -1, -2000, -500, 9]];
  for (const [ax, face, sg, h0, h1, k1] of list) {
    const y = base + MM((k1 + 1) * 253 + 125), m = (h0 + h1) / 2, len = h1 - h0 + 500, w = face - sg * T / 2, front = ax === 'x';
    out.push({ type: 'unit', kind: 'lintel', lintel: true, free: true, p: front ? [MM(m), y, MM(w)] : [MM(w), y, MM(m)], s: (front ? [len, 250, T] : [T, 250, len]).map(MM), q: [0, 0, 0, 1], bedT: MM(3) });
  }
  return out;
}
