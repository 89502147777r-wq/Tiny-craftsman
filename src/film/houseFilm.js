import * as THREE from 'three';
import { MODEL_SCALE, M_SAND } from '../config.js';
import { look } from './director.js';
import { loadPhysics, physicsReady } from '../world/physics.js';
import { digPit, bedPit } from '../tools/pitJob.js';
import { SLOTS, HOUSE, DAYS, LENGTH, SIZE } from './hvPlan.js';
import { Ledger } from './ledger.js';
import { findBelt, beltCage } from '../tools/belt.js';
import { findOpenings } from '../tools/windowFit.js';
import { ext, OFF, cutPiece, railCols, bracketRows, VENT_SUB } from '../world/facade.js';

// «$10,000 vs $1,000,000» — the top half: the $10,000 house (docs/ideas/house-vs-villa.md; the owner's sketch house10k: 5000 × 3000,
// the plinth 600 on a strip 400, aerated block 300 to 2600, wood cladding, a gable roof 30°). Its own film of the shared timetable
// (hvPlan.js): each stage's work in its slot — the first piece close at its real pace, then faster (×3, ×8); done early — the shot
// holds; not done at the slot's end — finished at once (the halves must stay together in the owner's CapCut). The game's own work.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
// the house on the plot (mm; the sea toward −z, the front with the door toward +z — the camera's side, the sea behind)
export const HOUSE_AT = { w: 5000, d: 3000, strip: 400, trench: 800, deep: 500, plinth: 600, wall: 300 };

export function* houseFilm(d, app) {
  const V = THREE.Vector3, O = app.objects, T = app.terrain, G = app.concreteGear, st = app.settings, H = HOUSE_AT;
  Object.assign(st, { dayHour: 10, pump: 1, rebarD: 12, rebarStep: 400, cover: 50 });
  app.sky.setHour(10);
  d.lock = true; d.hand = 0.25;
  st.propsSeeded = true; for (const r of O.all('siteprop')) O.remove(r.id);
  loadPhysics().catch(() => {});
  if (app.shovel) app.shovel.root.visible = false;   // (the player's shovel stuck in the sand: not in the film)
  const g = T.heightAt(0, 0), P = (x, y, z) => new V(MM(x), g + MM(y), MM(z)), idle = () => !app.busy();
  const say = (m) => { (d.notes = d.notes || []).push([+d.t.toFixed(1), m]); };
  const L = new Ledger(d, HOUSE);
  // the stage's slot: its day on the clock; at its end whatever is still going is finished at once (the halves in step)
  const at = (k) => { L.setDay(DAYS.house[k]); };
  const until = (k) => d.until(() => d.t >= SLOTS[k][1]);
  const finish = () => { if (app.physJob) app.physJob.finish?.(); d.jumpTo(idle, 600); };
  // the shots: a tripod, the aim after the tool (or a point)
  let shotN = 0;
  const toolPt = () => { if (G.show === 'hose' && G.pump?.ready) return G.pump.spout().clone().add(new V(0, -MM(400), 0)); if (G.show) return G.pos.clone(); return null; };
  const shots = (list) => { const id = ++shotN; let i = -1, t1 = -1; const f = () => { if (id !== shotN) return true; if (d.t >= t1) { i = Math.min(i + 1, list.length - 1); const [sec, e, a, v = d.speed] = list[i]; d.cut(look(P(...e), P(...a)), { drift: 0.004, push: 0.008, hand: 0.2 }); d.speed = v; t1 = i < list.length - 1 ? d.t + sec : 1e9; } return false; }; f(); d.each(f); };
  const follow = (list) => { const id = ++shotN; let k = -1, t1 = -1, eye = null, aim = null; const f = () => { if (id !== shotN) return true; const p = toolPt(); if (!p) return false; if (!eye || d.t >= t1) { k = Math.min(k + 1, list.length - 1); const [sec, [dx, dy, dz], v] = list[k]; eye = new V(p.x + MM(dx), g + MM(dy), p.z + MM(dz)); aim = p.clone(); d.cut(look(eye, aim), { drift: 0.004, push: 0.006, hand: 0.2 }); d.speed = v; t1 = k < list.length - 1 ? d.t + sec : 1e9; } else { aim.lerp(p, 1 - Math.exp(-d.dt * 2.5)); if (d.shot) d.shot.goal = d.shot.from = d._full(look(eye, aim), d.shot.goal); } return false; }; f(); d.each(f); };
  const W2 = H.w / 2, D2 = H.d / 2, ax = W2 - H.wall / 2, az = D2 - H.wall / 2;   // (the strip's axis: under the walls' middle)

  // ---- 1 · setting out: the trench's line on pegs and a cord ------------------------------------------------------------
  at('mark');
  shots([[1.0, [-1200, 500, 2600], [-ax, 0, az]], [1.5, [3800, 1500, 5200], [0, 0, 0]]]);
  const ring = O.add({ type: 'outline', kind: 'trench', pts: [[-ax, -az], [ax, -az], [ax, az], [-ax, az], [-ax, -az]].map(([x, z]) => [MM(x), MM(z)]), width: MM(H.strip), depth: Math.round(H.deep / MODEL_SCALE) });
  app.sfx?.play?.('cord');
  yield until('mark');

  // ---- 2 · the trench: dug along the four sides (the rectangles of the strip's width + the forms' room) ------------------
  at('dig');
  const sides = [[-W2 - 200, -D2 - 200, W2 + 200, -D2 + H.trench - 200], [-W2 - 200, D2 + 200 - H.trench, W2 + 200, D2 + 200], [-W2 - 200, -D2 - 200, -W2 - 200 + H.trench, D2 + 200], [W2 + 200 - H.trench, -D2 - 200, W2 + 200, D2 + 200]];
  const pits = sides.map(([x0, z0, x1, z1]) => O.add({ type: 'outline', kind: 'rect', x0: MM(x0), z0: MM(z0), x1: MM(x1), z1: MM(z1), depth: Math.round(H.deep / MODEL_SCALE), hide: true }));
  shots([[1.6, [-3600, 700, 3800], [-1500, -200, 1300], 1], [1.6, [4200, 1400, -2600], [1500, -200, -1300], 3], [9, [0, 3800, 7200], [0, -200, 0], 8]]);
  for (const p of pits) { digPit(app, O.get(p.id)); yield d.until(idle); }
  yield until('dig');
  if (!idle()) finish();

  // ---- 3 · the base: gravel 150 in the trench, rammed -------------------------------------------------------------------
  at('base');
  shots([[1.4, [2400, 900, 3300], [800, -300, 1300], 2], [9, [-3800, 1800, -3200], [0, -300, 0], 8]]);
  for (const p of pits) { bedPit(app, O.get(p.id), 150, 'g20'); yield d.until(idle); }
  yield until('base');
  if (!idle()) finish();
  for (const p of pits) O.remove(p.id);   // (their cords: the trench's own line stays)

  // ---- 4 · the forms: boards round the strip, outside and inside, 600 over the ground ----------------------------------
  at('form');
  yield d.until(() => physicsReady());
  app.setTool('form');
  const F = app.formTool, y1 = g + MM(H.plinth), o = H.strip / 2;
  const runs = [];
  const rect = (x, z, out) => { const n = (nx, nz) => (out ? [nx, nz] : [-nx, -nz]);
    runs.push(F.run([MM(-x), MM(-z)], [MM(x), MM(-z)], n(0, -1), y1, { outlineId: ring.id }), F.run([MM(x), MM(-z)], [MM(x), MM(z)], n(1, 0), y1, { outlineId: ring.id }),
      F.run([MM(x), MM(z)], [MM(-x), MM(z)], n(0, 1), y1, { outlineId: ring.id }), F.run([MM(-x), MM(z)], [MM(-x), MM(-z)], n(-1, 0), y1, { outlineId: ring.id })); };
  rect(ax + o, az + o, true); rect(ax - o, az - o, false);
  const save = () => app.journal.act('formwork', { outlineId: ring.id }, app.clock, () => { for (const r of runs) O.add(r); });
  shots([[0.9, [1200, 700, 3400], [0, 300, az], 1], [9, [4600, 2600, 5600], [0, 200, 0], 6]]);
  F._fitRuns(runs, false, save);
  yield until('form');
  if (!idle()) finish();
  say('forms ' + O.all('form').length);

  // ---- 5 · the cage: the strip's sections lowered in ---------------------------------------------------------------------
  at('cage');
  app.setTool('rebar'); app.rebarTool.setMode('cage');
  st.slab = H.plinth * 2;   // (the trench cage's top: half of «slab» over the ground — the plinth's 600)
  shots([[0.8, [-2600, 900, 2600], [-1200, 0, az], 3], [9, [3800, 2400, -3800], [0, 0, 0], 8]]);
  app.rebarTool.cageIn(O.get(ring.id));
  yield until('cage');
  if (!idle()) finish();
  say('cages ' + O.all('cage').length);

  // ---- 6 · the concrete: round the strip, then a week -----------------------------------------------------------------
  at('pour');
  const hose = app.concreteTools.hose;
  app.setTool('hose');
  const perim = 4 * (ax + az), round = (u) => { const dd = ((u % 1) + 1) % 1 * perim * 2; let s = dd;
    if (s < 2 * ax) return P(-ax + s, 0, az); s -= 2 * ax; if (s < 2 * az) return P(ax, 0, az - s); s -= 2 * az; if (s < 2 * ax) return P(ax - s, 0, -az); s -= 2 * ax; return P(-ax, 0, -az + s); };
  follow([[1.0, [1600, 700, 1800], 1], [1.2, [-2400, 900, -2200], 3], [9, [3400, 1900, 3600], 6]]);
  st.pump = 1.2;
  { const p0 = round(0); hose.down(p0); let u = 0; const vol0 = T.concVolume(), want = MM(H.strip) * MM(H.plinth + H.deep - 150) * MM(perim * 2) * 0.92;
    yield d.until(() => { u += d.dt * d.speed / 22; hose.move(round(u)); return T.concVolume() - vol0 >= want || d.t >= SLOTS.pour[1] - 0.2; });
    hose.up(); say('strip poured ' + ((T.concVolume() - vol0) / want * 100).toFixed(0) + ' %'); }
  ++shotN;
  // (the strip to its boards' top: the hose's pass seen, the rest of the mixer at once — no bar standing out of it)
  { const ring = (x, z) => { const X = Math.abs(x / S), Z = Math.abs(z / S); return X <= ax + o + 2 && Z <= az + o + 2 && !(X < ax - o - 2 && Z < az - o - 2); };
    let n = 0; for (let i = 0; i < T.conc.length; i++) { const x = T.toWorldX(i % T.nx), z = T.toWorldZ(Math.floor(i / T.nx)); if (!ring(x, z)) continue; const add = y1 - MM(5) - T.heightAt(x, z); if (add > 1e-6) { T._concAdd(i, add, 0.9, 0); n++; } }
    if (n) { T._concTouch(0, 0, T.rx, T.rz); T._touch?.(0, 0, T.rx, T.rz); } }
  yield until('pour');
  if (!idle()) finish();
  // a week: the clock
  at('cure1');
  shots([[9, [4200, 1600, 5200], [0, 0, 0]]]);
  yield* d.lapse(7, SLOTS.cure1[1] - SLOTS.cure1[0], () => { app.clock += 9000 * d.dt; });
  // the strip struck: its boards to the side (the game's striking at once — seen in a cut)
  for (const r of O.all('form')) O.remove(r.id);
  // the trench beside the strip backfilled with the sand (the boards gone)
  T.levelTo((x, z) => Math.abs(x / S) <= W2 + 260 && Math.abs(z / S) <= D2 + 260, g, [MM(-W2 - 400), MM(-D2 - 400), MM(W2 + 400), MM(D2 + 400)]);   // (the concrete's cells are kept: only the trench's gaps and the bed in them)
  T._touch?.(0, 0, T.rx, T.rz);
  const top = g + MM(H.plinth);   // (the strip's top: the plinth)
  ++shotN;

  // ---- 7 · the damp course: rolls along the strip by the torch ------------------------------------------------------------
  at('dpc');
  const dpc = app.wallTool.dpc;
  shots([[1.0, [-900, 1200, 2700], [-ax, 600, az], 1], [9, [4300, 2400, 4600], [0, 400, 0], 6]]);
  st.wallKind = 'dpc'; app.setTool('wall');
  for (const [a, b] of [[[-ax, az], [ax, az]], [[ax, az], [ax, -az]], [[ax, -az], [-ax, -az]], [[-ax, -az], [-ax, az]]]) { dpc.line(P(a[0], H.plinth, a[1]), P(b[0], H.plinth, b[1])); yield d.until(() => !dpc.busy && idle()); if (d.t >= SLOTS.dpc[1] - 0.3) break; }
  yield until('dpc');
  if (!idle() || dpc.busy) finish();

  // ---- 8 · the walls: aerated blocks 600 × 250 × 300, the first close, then course by course ------------------------------
  at('walls');
  st.wallKind = 'block'; app.setTool('wall'); app.wallTool.setMode('lay');
  const U = houseUnits(top + MM(6));
  say('units ' + U.length);
  let k = 0;
  shots([[1.4, [-1000, 900, 2600], [-W2 + 300, 700, D2 - 150], 1], [1.4, [3600, 1600, 3800], [0, 700, D2], 3], [9, [5200, 3200, 6200], [0, 1200, 0], 8]]);
  // (the first at its real pace, laid as a mason does — glue, the mallet; a few more faster; then the courses come up)
  for (; k < 3 && d.t < SLOTS.walls[0] + 2.6; k++) { yield d.until(idle); app.wallTool.layUnit(U[k], k > 0, 3); }
  yield d.until(idle);
  { const t0 = d.t, t1 = SLOTS.walls[1] - 0.6, n0 = k; yield d.until(() => { const want = Math.min(U.length, n0 + Math.ceil((U.length - n0) * Math.min(1, (d.t - t0) / (t1 - t0)))); if (want > k) { app.journal.act('units', {}, app.clock, () => { for (; k < want; k++) O.add({ ...U[k], t: +(app.clock || 0).toFixed(2) }); }); app.sfx?.play?.('block', { vol: 0.5, gap: 0.09 }); } return k >= U.length; }); }
  // the lintels over the openings
  for (const l of houseLintels(top + MM(6))) O.add(l);
  yield until('walls');

  // ---- 9 · the ring beam: its boards round the top, its cage, the concrete; a week -----------------------------------------
  at('belt');
  const topW = Math.max(...O.all('unit').map((u) => u.p[1] + u.s[1] / 2));
  const B = findBelt(app, new V(MM(0), topW, MM(az)));
  say('belt ' + (B ? `${B.rec.ni}×${B.rec.nj}` : 'none'));
  shots([[1.2, [-1400, 3300, 3400], [-W2, 2500, D2], 1], [9, [4800, 4200, 5600], [0, 2200, 0], 4]]);
  let beltId = null;
  if (B) {
    B.rec.H = MM(250);
    app.journal.act('belt', {}, app.clock, () => { beltId = O.add(B.rec).id; });
    const WV = app.wallView, RV = app.rebarView; WV.reveal = { id: beltId, u: 0 }; WV.dirty = true;
    { const t0 = d.t; yield d.until(() => { const u = Math.min(1, (d.t - t0) / 1.2); WV.reveal = { id: beltId, u }; WV.dirty = true; if (Math.random() < 0.1) app.sfx?.play?.('plank', { vol: 0.5, gap: 0.12 }); if (u >= 1) { WV.reveal = null; return true; } return false; }); }
    let cageId = null; app.journal.act('belt-cage', {}, app.clock, () => { cageId = O.add(beltCage(O.get(beltId))).id; });
    { const t0 = d.t; yield d.until(() => { const u = Math.min(1, (d.t - t0) / 0.6); RV.reveal = { id: cageId, u }; RV.dirty = true; if (u >= 1) { RV.reveal = null; return true; } return false; }); }
    app.sfx?.play?.('rebar');
    // the concrete: the beam filled (the hose's pass round the ring, seen a moment; then full)
    const b = O.get(beltId);
    O.update(beltId, { lv: b.lv.map(() => Math.round(b.H / MM(1))), sm: b.lv.map(() => 0.9), fill: 1, pourT: app.clock });
    app.sfx?.play?.('concrete');
  }
  yield until('belt');
  at('cure2');
  shots([[9, [4800, 2600, 6200], [0, 1500, 0]]]);
  yield* d.lapse(7, SLOTS.cure2[1] - SLOTS.cure2[0], () => { app.clock += 9000 * d.dt; });
  if (beltId) O.update(beltId, { stripped: true, pourT: app.clock - 1e6 });

  // ---- 10–11 · the roof: the wall plate and the gables, the rafters, the membrane, the battens, the sheets -------------------
  at('up');
  const pt = app.wallTool.proof; st.proofStage = 'plate'; st.wallKind = 'proof'; app.setTool('wall');
  const plateAt = P(0, (topW - g) / S + 250, az);
  pt.carryMove(plateAt, null); pt.carryDrop();
  const roof = () => O.all('proof')[0];
  say('roof ' + (roof() ? 'plate' : 'none'));
  shots([[1.4, [-1600, 3600, 3600], [-W2, 3000, D2], 2], [9, [5400, 4200, 6400], [0, 2600, 0], 6]]);
  const stages = ['joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim', 'gutter'];
  const doStage = (L) => { const r = roof(); if (r) O.update(r.id, { done: { ...(r.done || {}), [L]: true } }); app.sfx?.play?.(L === 'cover' ? 'sheet' : 'plank', { vol: 0.6, gap: 0.1 }); };
  { let i = 0; const t0 = d.t, t1 = SLOTS.roof[1] - 0.5; yield d.until(() => { const want = Math.ceil(stages.length * Math.min(1, (d.t - t0) / (t1 - t0))); for (; i < want; i++) { if (stages[i] === 'frame') at('roof'); doStage(stages[i]); } return i >= stages.length; }); }
  yield until('roof');

  // ---- 12 · the windows and the door ------------------------------------------------------------------------------------
  at('windows');
  const ops = findOpenings(app).filter((q) => q.w < 1500);
  say('openings ' + ops.map((q) => `${Math.round(q.w / S)}×${Math.round(q.h / S)}`).join(' '));
  shots([[1.2, [-1500, 1200, 4200], [-1500, 1300, D2], 1], [9, [4200, 1900, 6800], [0, 1500, D2], 4]]);
  { let i = 0; const t0 = d.t; yield d.until(() => { const want = Math.min(ops.length, 1 + Math.floor((d.t - t0) / 0.5)); for (; i < want; i++) { const q = ops[i], door = q.h > MM(1900) && q.y0 < top + MM(100); O.add({ type: 'window', key: door ? 'door1' : 'pvc2', col: 'white', w: q.w, h: q.h, t: q.t, x: +q.x.toFixed(6), y: +q.y0.toFixed(6), z: +q.z.toFixed(6), yaw: +q.yaw.toFixed(5) }); app.sfx?.play?.(door ? 'door' : 'glass', { vol: 0.5, gap: 0.1 }); } return i >= ops.length; }); }
  yield until('windows');

  // ---- 13 · the wood cladding on battens: face after face ------------------------------------------------------------------
  at('facade');
  const FT = app.wallTool.facade, faces = FT.faces().filter((F) => F.y1 - F.y0 > MM(1500));
  say('faces ' + faces.length);
  const fsave = (F, patch) => FT._save(F, patch, 'facade-film'), slots = (F, layer) => { st.facLayer = layer; return FT._areaSlots(F, ext(F, 0)).slots; };
  const vent = (F, key) => {
    const cols = railCols(F), rows = bracketRows(F), br = [], rl = [], mb = [];
    for (const a of cols) for (const y of rows) { if (F.topAt && y > F.topAt(a) - MM(120)) continue; if (F.holes.some((q) => a > q[0] - MM(60) && a < q[2] + MM(60) && y > q[1] - MM(80) && y < q[3] + MM(80))) continue; if (!cutPiece(F, [a - MM(30), y - MM(60), a + MM(30), y + MM(60)], 0).length) continue; br.push([+a.toFixed(6), +y.toFixed(6)]); }
    const er = ext(F, OFF.rl);
    for (const a of cols) { let pieces = [[er[1] + MM(20), F.topAt ? Math.min(er[3] - MM(20), F.topAt(a) - MM(20)) : er[3] - MM(20)]]; for (const q of F.holes) if (a > q[0] - MM(40) && a < q[2] + MM(40)) pieces = pieces.flatMap(([p0, r0]) => (q[3] <= p0 || q[1] >= r0 ? [[p0, r0]] : [[p0, q[1] - MM(20)], [q[3] + MM(20), r0]])); for (const [p0, r0] of pieces) if (r0 - p0 > MM(300) && br.filter(([ba, by]) => Math.abs(ba - a) < MM(5) && by >= p0 - MM(60) && by <= r0 + MM(60)).length >= 2) rl.push([a, +p0.toFixed(6), +r0.toFixed(6)]); }
    const em = ext(F, OFF.mb);
    for (let a = em[0]; a < em[2] - MM(10); a += MM(VENT_SUB.mbW - VENT_SUB.mbLap)) mb.push([+a.toFixed(6), +em[1].toFixed(6), +Math.min(em[2], a + MM(VENT_SUB.mbW)).toFixed(6), +em[3].toFixed(6)]);
    st.facVent = key; fsave(F, { br }); fsave(F, { mb }); fsave(F, { rl }); fsave(F, { vp: slots(F, 'vp').map((q) => [...q, key]) });
  };
  st.wallKind = 'facade';
  shots([[1.2, [-1200, 1400, 3800], [-W2, 1400, D2], 1], [9, [5600, 2400, 7200], [0, 1600, 0], 4]]);
  { let i = 0; const t0 = d.t, t1 = SLOTS.facade[1] - 0.5; yield d.until(() => { const want = Math.ceil(faces.length * Math.min(1, (d.t - t0) / (t1 - t0))); for (; i < want; i++) { try { vent(faces[i], 'wood:oak'); } catch (e) { say('vent ' + e.message); } app.sfx?.play?.('nailgun', { vol: 0.5, gap: 0.1 }); } return i >= faces.length; }); }
  yield until('facade');

  // ---- the bills; the finished house in the evening — the shot the film opens on (the hook) -------------------------------
  at('bills');
  app.sky.setHour(18.6);
  shots([[9, [6200, 1800, 8200], [0, 1700, 0]]]);
  yield d.until(() => d.t >= LENGTH - 0.6);
  L.hide();   // (the totals off before the seam — the hook's frame has the start's words)
  yield d.until(() => d.t >= LENGTH);
  d.mark('hook'); yield d.sec(0.5); d.mark('hookEnd');
}

// the walls course by course (mm → records): blocks 600 × 250 × 300, the corners bonded — on even courses the front and the back run
// to the corners and the sides stop at them, on odd ones the other way; the openings left (the door 850 from the floor, the windows);
// base — the top of the strip (y, model units)
function houseUnits(base) {
  const H = HOUSE_AT, W2 = H.w / 2, D2 = H.d / 2, T = H.wall, J = 3, LB = 600, HB = 250, N = 9, out = [];
  // [along, the wall's outer face, from, to (at the corners), outwards sign]
  const walls = [['x', D2, 1], ['x', -D2, -1], ['z', W2, 1], ['z', -W2, -1]];
  // the openings [along-axis wall, face, a0, a1, course from, course to]
  const holes = [['x', D2, -425, 425, 0, 7], ['x', D2, -1900, -1100, 3, 7], ['x', D2, 1100, 1900, 3, 7], ['z', W2, -300, 300, 4, 7], ['x', -D2, -300, 300, 5, 7]];
  for (let k = 0; k < N; k++) {
    const y = base + MM(k * (HB + J) + HB / 2);
    for (const [ax, face, sg] of walls) {
      const front = ax === 'x', full = (k % 2 === 0) === front, ext = front ? W2 : D2, a0 = full ? -ext : -ext + T, a1 = full ? ext : ext - T;
      const off = ((k >> 1) % 2) * (LB / 2);   // (the joints moved half a block every other pair of courses)
      const cuts = []; let a = a0 - off;
      for (; a < a1 - 1; a += LB + J) { const lo = Math.max(a0, a), hi = Math.min(a + LB, a1); if (hi - lo > 60) cuts.push([lo, hi]); }
      for (const [lo, hi] of cuts) {
        // (an opening's gap: the pieces cut to its jambs; a lintel lies over it on the top course)
        let segs = [[lo, hi]];
        for (const [hax, hf, h0, h1, k0, k1] of holes) { if (hax !== ax || hf !== face) continue; const lint = k === k1 + 1; const g0 = lint ? h0 - 250 : h0, g1 = lint ? h1 + 250 : h1; if (k < k0 || k > k1 + 1) continue; segs = segs.flatMap(([p, q]) => (q <= g0 || p >= g1 ? [[p, q]] : [[p, g0 - J], [g1 + J, q]].filter(([u, v]) => v - u > 60))); }
        for (const [p, q] of segs) {
          const m = (p + q) / 2, w = face - sg * T / 2;
          out.push({ type: 'unit', kind: 'block', free: true, p: front ? [MM(m), y, MM(w)] : [MM(w), y, MM(m)], s: (front ? [q - p, HB, T] : [T, HB, q - p]).map(MM), q: [0, 0, 0, 1], bedT: MM(3), k });
        }
      }
    }
  }
  return out.sort((a, b) => a.k - b.k || a.p[0] - b.p[0]).map(({ k, ...r }) => r);
}
// the lintels over the openings: 250 onto the masonry each side, on the course over the opening's top
function houseLintels(base) {
  const H = HOUSE_AT, W2 = H.w / 2, D2 = H.d / 2, T = H.wall, out = [];
  for (const [ax, face, sg, h0, h1, k1] of [['x', D2, 1, -425, 425, 7], ['x', D2, 1, -1900, -1100, 7], ['x', D2, 1, 1100, 1900, 7], ['z', W2, 1, -300, 300, 7], ['x', -D2, -1, -300, 300, 7]]) {
    const y = base + MM((k1 + 1) * 253 + 125), m = (h0 + h1) / 2, len = h1 - h0 + 500, w = face - sg * T / 2, front = ax === 'x';
    out.push({ type: 'unit', kind: 'lintel', lintel: true, free: true, p: front ? [MM(m), y, MM(w)] : [MM(w), y, MM(m)], s: (front ? [len, 250, T] : [T, 250, len]).map(MM), q: [0, 0, 0, 1], bedT: MM(3) });
  }
  return out;
}
houseFilm.prepare = async (app) => { app.terrain.natMat = M_SAND; };
houseFilm.seconds = LENGTH + 0.5;
houseFilm.size = SIZE;
houseFilm.place = 'beach';
houseFilm.sounds = ['till', 'thud', 'cord', 'shovel_dig', 'gravel_pour', 'compactor', 'plank', 'hammer_nail', 'rebar', 'wire', 'pump', 'concrete', 'tap', 'torch', 'block', 'mallet', 'sheet', 'glass', 'door', 'nailgun'];
