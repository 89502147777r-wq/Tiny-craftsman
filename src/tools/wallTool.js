import { StairWork } from './stairTool.js';
import * as THREE from 'three';
import { MODEL_SCALE, K, KT } from '../config.js';
import { KINDS, OPENINGS, axis, rows, rowY, course, slotPose, wallState, taken, cutName, openingRows, beddable, layable, palletStock, level, topY } from '../world/walls.js';
import { Episode, loadPhysics, physicsReady } from '../world/physics.js';
import { placeUnit, freeTops, topAt, beltTopAt, boxOf, dims, castSpansAt } from './freeBrick.js';
import { DpcWork } from './dpcTool.js';
import { placeLintel, placeProp, placeLintelForm, uRun, cageRec, uStrength } from './lintels.js';
import { Squeeze, FAT } from './mortarSqueeze.js';
import { findBelt, beltContains, beltCage, beltsOverlap, toWorld, toFrame, beltStuds, rle } from './belt.js';
import { COL_SECS, secOf, castDone } from '../world/columns.js';
import { findSlab, slabCage, isSlab, cantText, roundText, cantsOf, SLAB, slabHole } from './slab.js';
import { findUpstand, UPSTAND } from './upstand.js';
import { PALLETS } from '../core/budget.js';
import { findOpenings, findCorners, openingAt, recessAt, recessThrough, bayRejects, cornerLeg } from './windowFit.js';
import { LANG } from '../i18n/i18n.js';
import { findRail, RAIL, FASCIA, FASCIA_COLOURS } from '../world/railing.js';
import { WINDOWS, windowFits, WIN_COLOURS, buildWindow, buildCorner } from '../world/windows.js';
import { FitJob, drill, part, at } from './fitJob.js';
import { DOORS, doorFits, isDoor, buildDoor } from '../world/doors.js';
import { RoofWork } from './roofTool.js';
import { FacadeWork } from './facadeTool.js';
import { BlindWork } from './blindTool.js';
import { PoolWork, isPoolBelt } from './poolTool.js';
import { LandWork } from './landTool.js';
import { FenceWork } from './fenceTool.js';
import { ExtWork } from './extTool.js';
import { PropWork } from './sitePropTool.js';
import { FACING } from '../world/walls.js';
import { ColumnWork } from './columnTool.js';
import { PitchedWork, RoofWindowWork } from './pitchedTool.js';
const winName = (k) => (WINDOWS[k] || DOORS[k]).name;

// Walls (aerated concrete blocks or bricks of ½ … 2½ bricks), as on site:
//   lay    – take a block (brick) from the tray or the pallet and carry it: onto a wall
//            it snaps to the nearest free place that has masonry under it; onto the edge
//            of the foundation (a slab or a strip) the first block starts a wall along that
//            edge, from corner to corner; onto the top of a wall of another material it
//            starts a tier on it (a brick plinth → the blockwork → …)
//   line   – (optional) drag the axis of a wall over the foundation (ends snap to other walls'
//            ends → a corner, and to the axes)
//   opening– drag along a wall: a window / door opening (a lintel goes over it)
//   lay    – take a block (brick, lintel) from the pallet beside the wall and carry it
//            to the wall: it snaps to the nearest free place of the course being laid
//            (found on the screen — no need to hit the wall exactly), the mortar under
//            it shows; let go — the mortar is spread, the block is set down, settles
//            (physics) and is tapped level with the mallet. Let go away from the wall —
//            it goes back on the pallet.
//   delete – tap a unit to take it off (if nothing lies on it); tap an empty wall line
//            to remove it
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const _ray = new THREE.Raycaster();

// why a precast lintel can't go over an opening
function lintelWhy(f) {
  return f.why === 'long' ? `проём ${f.gapMm} мм — шире, чем перекроет перемычка 3,9 м (с опорой по 250 мм): над таким проёмом — «Опалубка перемычки» (литая, до 6 м) или подпорка и U-блоки с каркасом`
    : f.why === 'above' ? `над опорой уже лежит следующий ряд — перемычку кладут раньше него: снимите блоки над опорой (${f.bL ?? Math.round((f.lenMm - f.gapMm) / 2)} / ${f.bR ?? Math.round((f.lenMm - f.gapMm) / 2)} мм)`
    : f.why === 'clash' ? `на месте перемычки уже что-то лежит — снимите это («Удалить»)`
    : `опоры меньше 250 мм: по бокам проёма (${f.gapMm} мм) нужно по ${Math.round((f.lenMm - f.gapMm) / 2)} мм кладки в том же ряду`;
}

function lformWhy(f) {
  return f.why === 'bear' ? 'по бокам проёма нужно по 250 мм кладки в том же ряду — опалубка ляжет на неё'
    : f.why === 'above' ? 'над опорой уже лежит следующий ряд — опалубку ставят до него: снимите блоки над опорой'
    : f.why === 'taken' ? 'здесь опалубка уже стоит'
    : f.why === 'low' ? 'под проёмом нет места для стоек'
    : 'на месте перемычки уже что-то лежит — снимите это («Удалить»)';
}

export class WallTool {
  constructor(app) {
    this.app = app;
    this.roof = new RoofWork(app);
    this.facade = new FacadeWork(app);
    this.blind = new BlindWork(app);
    this.pool = new PoolWork(app);
    this.land = new LandWork(app);
    this.fence = new FenceWork(app);
    // «Шнур» (the fence's setting-out): on — the finger pulls a new string; off — the pegs are moved
    this.cordBtn = typeof document !== 'undefined' ? document.getElementById('fence-cord') : null;
    this.cordBtn?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.kind === 'land') { const lawn = this.land.what === 'lawn', pw = lawn ? this.land.lw : this.land.pw; pw.cord = !pw.cord; app.ui.toast(pw.cord ? (lawn ? 'Шнур: растяните пальцем место под газон' : 'Шнур: тяните пальцем разметку дорожки') : (lawn ? 'Шнур убран: колышки двигают пальцем, тап по шнуру — новый колышек' : 'Шнур убран: угловые колышки двигают пальцем')); app.ui.refresh(); return; } this.fence.cord = !this.fence.cord; app.ui.toast(this.fence.cord ? 'Шнур: тяните пальцем разметку забора' : 'Шнур убран: колышки двигают пальцем вдоль шнура'); app.ui.refresh(); });
    this.ext = new ExtWork(app);
    this.prop = new PropWork(app);
    this.col = new ColumnWork(app);
    this.proof = new PitchedWork(app);
    this.rwin = new RoofWindowWork(app);
    this.dpc = new DpcWork(app);
    this.stair = new StairWork(app);   // (the stairs: cast or ready — stairTool.js)   // (the damp-proof course rolled out before the first course — dpcTool.js)
    // the works this tool does besides the masonry, by the menu's «wallKind»: each has down / move / up
    // (a finger on its own work), status, and some: carryMove / carryDrop (a piece from the tray),
    // interrupt, update, remove. The masonry itself (blocks, bricks, lintels…) is this file's.
    this.works = { roof: this.roof, facade: this.facade, blind: this.blind, pool: this.pool, land: this.land, fence: this.fence, ext: this.ext, column: this.col, proof: this.proof, rwin: this.rwin, siteprop: this.prop, dpc: this.dpc, stair: this.stair };
    this.mode = 'lay';
    this.drag = null;
    // the tray of blocks in the corner of the screen: drag a block out of it onto a wall
    // (the pallet by the wall may be out of the picture)
    this.tray = typeof document !== 'undefined' ? document.getElementById('wall-tray') : null;
    // under the tray: a course along a line
    this.rowBtn = typeof document !== 'undefined' ? document.getElementById('wall-row') : null;
    // «↻ Повернуть» (over «Ряд»): the next block / brick turned 90° — for a corner
    this.turnBtn = typeof document !== 'undefined' ? document.getElementById('wall-turn') : null;
    this.turnBtn?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); app.settings.wallTurn = !app.settings.wallTurn; app.applySettings(); app.ui.toast(app.settings.wallTurn ? 'Следующий ляжет повёрнутым на 90° — для угла' : 'Без поворота'); app.ui.refresh(); });
    this.rowBtn?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.kind === 'land') { this.land.pw.row = !this.land.pw.row; app.ui.toast(this.land.pw.row ? 'Ряд: ведите пальцем вдоль края дорожки — бордюры лягут один за другим' : 'По одному: бордюр из лотка к краю'); app.ui.refresh(); return; } this.toggleRow(); });
    // and the delete: straight from laying and back (no going back through the menu)
    this.delBtn = typeof document !== 'undefined' ? document.getElementById('wall-del') : null;
    this.delBtn?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.rowJob) this._rowStop(); this.setMode(this.mode === 'delete' ? 'lay' : 'delete'); app.ui.toast(this.mode === 'delete' ? 'Удаление: коснитесь того, что снять. Ещё раз «Удалить» — снова кладка' : 'Снова кладка'); });
    if (this.tray) {
      // the point under the finger: on the masonry when it is over it (else the ground behind it)
      const g = (e) => this._pt(app.gestures.ground(e.clientX, e.clientY) || this._lastP || new THREE.Vector3(), e);
      this.tray.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        // «Колонны и сваи»: the formwork / the cage taken from the tray and carried to its place
        if (app.tool === 'column') {
          if (this.col.trayDown(app.gestures.ground(e.clientX, e.clientY), e)) { try { this.tray.setPointerCapture(e.pointerId); } catch { /* old browsers */ } this.tray.classList.add('active'); this._colTray = this.col; }
          return;
        }
        // «Благоустройство → Дорожка → Бордюр»: a kerb taken from the tray
        if (app.tool === 'wall' && this.kind === 'land' && this.land.what === 'path') {
          if (this.land.pw.trayDown(app.gestures.ground(e.clientX, e.clientY), e)) { try { this.tray.setPointerCapture(e.pointerId); } catch { /* old browsers */ } this.tray.classList.add('active'); this._colTray = this.land.pw; }
          return;
        }
        // «Забор → Прожилины»: a rail taken from the tray and carried onto the posts
        if (app.tool === 'wall' && this.kind === 'fence') {
          if (this.fence.trayDown(app.gestures.ground(e.clientX, e.clientY), e)) { try { this.tray.setPointerCapture(e.pointerId); } catch { /* old browsers */ } this.tray.classList.add('active'); this._colTray = this.fence; }
          return;
        }
        if (app.physJob?.fit) app.physJob.finish();   // (the last piece's fitting: done at once)
        if (this.mode !== 'lay' || app.physJob || app.physLoading) return;
        // (a work done by the finger, not with a piece from the tray: the tray says what to do)
        { const W = this.work; if (W && W !== this.rwin && !W.isCarry) { app.ui.toast(W.status(false)); return; } }
        if (!app.budget.has(this.kind)) { app.budget.noStock(this.kind); return; }   // (the budget: off the pallets on the plot)
        const w = this._trayWall();
        try { this.tray.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
        this.carry = { kind: this.kind, pallet: w, snap: null, tray: true };
        this.tray.classList.add('active');
        loadPhysics().catch(() => {});
        this._carryMove(g(e), e);
      });
      this.tray.addEventListener('pointermove', (e) => {
        if (this._colTray) { e.preventDefault(); this._colTray.move(app.gestures.ground(e.clientX, e.clientY), e); app.ui?.moveMeasure?.(e.clientX, e.clientY); return; }
        if (this.carry?.tray) { e.preventDefault(); this._carryMove(g(e), e); }
      });
      this.tray.addEventListener('pointerup', (e) => {
        if (this._colTray) { e.preventDefault(); const t = this._colTray; this._colTray = null; this.tray.classList.remove('active'); t.up(); app.ui?.refresh(); return; }
        if (this.carry?.tray) { e.preventDefault(); this.tray.classList.remove('active'); this._carryDrop(); }
      });
      this.tray.addEventListener('pointercancel', () => {
        if (this._colTray) { const t = this._colTray; this._colTray = null; this.tray.classList.remove('active'); t.interrupt(); return; }
        if (this.carry?.tray) { this.tray.classList.remove('active'); this._carryCancel(); }
      });
    }
  }

  get busy() { return !!this.drag || !!this.carry || !!this.rowDrag || !!this.rowJob || [this.pool, this.land, this.ext, this.col, this.fence, this.dpc, this.stair].some((w) => this._held(w)) || this.dpc.busy; }
  // the work under the menu's choice (null: the masonry); a work a finger is on now
  get work() { return this.works[this.kind] || null; }
  // a brick laid now: the facing one's colour (the filler brick has none — «Кирпич» → «Забутовочный» / «Облицовочный»)
  _face(kind) { const f = this.app.settings.brickFace; return /^brick/.test(kind || '') && FACING[f] ? { face: f } : {}; }
  _held(w) { return w === this.land ? !!(w.drag || w.pw.drag || w.lw.drag) : !!w.drag; }
  // a slab's formwork (not cast, not on columns) under a point — its deck, or its edge boards round it (150 mm out, up to 150 mm over its top)
  _slabNear(p) {
    return this.app.objects.all('belt').find((b) => {
      if (!isSlab(b) || b.stripped || b.piles || p.y < b.top - MM(150) || p.y > b.top + MM(150)) return false;
      const [s, t] = toFrame(b, p.x, p.z), C = b.clip || [0, 0, b.ni * b.c, b.nj * b.c], m = MM(150);
      return s > C[0] - m && s < C[2] + m && t > C[1] - m && t < C[3] + m;
    }) || null;
  }
  // a touch with «Перекрытие» (see down): → true when it did something
  _slabTap(p) {
    const app = this.app, st = app.settings, mm = st.slabCant || 0, all = st.slabSides === 'all';
    const sl = this._slabNear(p);
    if (sl) {
      if (sl.fill > 0.05 || app.objects.all('cage').some((r) => r.beltId === sl.id)) { app.ui.toast('Свес меняется до каркаса и бетона'); return true; }
      // (the masonry it lies on: a point on its top to find the slab from — the same walls, the same frame)
      const u = app.objects.all('unit').filter((q) => q.p && q.s && q.q && q.kind !== 'prop').map(boxOf).find((q) => Math.abs(q.top - sl.top) < MM(15) && beltContains(sl, q.x, q.z));
      if (!u) return false;
      const p0 = new THREE.Vector3(u.x, u.top, u.z), [ps, pt] = toFrame(sl, p.x, p.z), C = sl.clip || [0, 0, sl.ni * sl.c, sl.nj * sl.c];
      const side = [[1, 0, C[2] - ps], [-1, 0, ps - C[0]], [0, 1, C[3] - pt], [0, -1, pt - C[1]]].reduce((a, b) => (b[2] < a[2] ? b : a));
      const had = (a, b) => (cantsOf(sl).find((q) => q[0] === a && q[1] === b) || [0, 0, 0])[2], G = this._slabOpts(sl), one = st.slabRoundSides === 'one';
      // (corners by a touch: a finger ≤ 1,2 m from a corner rounds that one at the slider's radius (0 — square again); its overhangs kept)
      if (one) {
        const cn = (sl.corners || []).map((q) => [q, Math.hypot(q[0] - p.x, q[1] - p.z)]).sort((a, b) => a[1] - b[1])[0];
        if (cn && cn[1] <= MM(1200)) {
          const Rw = Math.max(0, st.slabRound || 0), list = this._roundKeep(sl).filter((e) => !(e[3] === cn[0][2] && e[4] === cn[0][3] && Math.hypot(e[0] - cn[0][0], e[1] - cn[0][1]) < MM(1600)));
          if (Rw > 0) list.push([cn[0][0], cn[0][1], Rw, cn[0][2], cn[0][3]]);
          const B = findSlab(app, p0, null, null, 0, { ...G, roundAt: list, fcants: [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [a, b, had(a, b)]) });
          if (!B) return false;
          const got = (B.rec.round || []).find((q) => { const [cx, cz] = toWorld(B.rec, q[0] + q[3] * q[2], q[1] + q[4] * q[2]); return Math.hypot(cx - cn[0][0], cz - cn[0][1]) < MM(400); });
          app.sfx?.seq?.(['plank', 'plank', 'hammer_nail']); app.journal.act('slab-form', {}, app.clock, () => { app.objects.remove(sl.id); app.objects.add(B.rec); });
          const en = LANG === 'en', Rm = got ? (got[2] / MM(1000)).toFixed(1) : '';
          app.ui.toast(Rw > 0 ? (got ? (en ? `Corner rounded: R ${Rm} m${got[2] < MM(Rw) - MM(50) ? ' (less than asked: the arc would cut the walls — more overhang)' : ''}` : `Угол скруглён: R ${Rm.replace('.', ',')} м${got[2] < MM(Rw) - MM(50) ? ' (меньше заданного: дуга резала бы стены — нужен свес больше)' : ''}`) : (en ? 'This corner cannot be rounded: the arc would cut the walls — more overhang' : 'Угол не скруглить: дуга резала бы стены — нужен свес больше')) : (en ? 'The corner is square again' : 'Угол снова прямой'));
          return true;
        }
      }
      const reshape = (sl.shape || 'walls') !== G.shape || (!one && (sl.roundR || 0) !== G.round);
      const f = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [a, b, reshape ? had(a, b) : all ? mm : a === side[0] && b === side[1] ? mm : had(a, b)]);
      if (!reshape && f.every(([a, b, v]) => v === had(a, b))) { app.ui.toast(mm ? `Здесь уже ${cantText(sl)} — другая длина: ползунок «Свес»` : 'Здесь свеса нет — длина свеса: ползунок «Свес»'); return true; }
      const B = findSlab(app, p0, null, null, 0, { ...G, fcants: f });
      if (!B) return false;
      app.sfx?.seq?.(['plank', 'plank', 'hammer_nail']); app.journal.act('slab-form', {}, app.clock, () => { app.objects.remove(sl.id); app.objects.add(B.rec); });
      app.ui.toast(reshape ? `Перекрытие ${G.shape === 'solid' ? 'прямоугольником' : 'по контуру стен'}: ${B.area.toFixed(1).replace('.', ',')} м², ${cantText(B.rec)}${roundText(B.rec, G.round)}` : `Свес перекрытия изменён: ${B.area.toFixed(1).replace('.', ',')} м², ${cantText(B.rec)}${roundText(B.rec, G.round)}`);
      return true;
    }
    const B = this._slabAt(p, null, null);
    if (!B || B.exists || B.replace) return false;
    app.sfx?.seq?.(['pipe', 'pipe', 'plank', 'plank', 'hammer_nail']); app.journal.act('slab-form', {}, app.clock, () => app.objects.add(B.rec));
    app.ui.toast(`Опалубка перекрытия: ${B.area.toFixed(1).replace('.', ',')} м², ${cantText(B.rec)}${roundText(B.rec, app.settings.slabRoundSides === 'one' ? 0 : app.settings.slabRound || 0)}; фанера на балках и стойках, по краю доски, толщина плиты ${Math.round(B.rec.H / MM(1))} мм — теперь каркас («Каркас»), потом бетон шлангом`);
    return true;
  }

  // The slab under the finger with the overhang of the menu (the owner, 2026-12-04: «заподлицо к стенам / с небольшим регулируемым
  // выступом с некоторых сторон / со всех сторон»): settings.slabCant — the overhang (mm, 0 — flush with the walls' outer faces),
  // slabSides 'one' — on the side nearest the finger (a touch on a slab's formwork not yet with its cage or concrete changes that
  // side only: the others stay as they were), 'all' — all round, the corners filled
  _slabAt(p, scr, fing) {
    const app = this.app, mm = app.settings.slabCant || 0, all = app.settings.slabSides === 'all', G = this._slabOpts();
    const B0 = findSlab(app, p, scr, fing, 0, G);
    if (!B0 || B0.rec.piles) return B0 && mm > 0 ? findSlab(app, p, scr, fing, mm) : B0;   // (on columns: its cantilever as before)
    const four = (q) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [a, b, q(a, b)]);
    const old = B0.exists ? app.objects.all('belt').find((b) => isSlab(b) && !b.piles && Math.abs(b.top - B0.rec.top) < MM(30) && beltContains(b, p.x, p.z)) : null;
    if (old) {
      // (only a formwork with nothing in it yet; in the same frame — the same walls)
      if (old.fill > 0 || app.objects.all('cage').some((r) => r.beltId === old.id)) return B0;
      if (Math.abs(old.u[0] - B0.rec.u[0]) > 1e-6 || Math.abs(old.u[1] - B0.rec.u[1]) > 1e-6) return B0;
      const C = cantsOf(old), had = (a, b) => (C.find((q) => q[0] === a && q[1] === b) || [0, 0, 0])[2];
      Object.assign(G, this._slabOpts(old));
      // (another shape picked in the menu: the shape changes, its overhangs kept; all corners on another radius)
      if ((old.shape || 'walls') !== G.shape || Math.abs(old.H - MM(G.H)) > MM(1) || (app.settings.slabRoundSides !== 'one' && (old.roundR || 0) !== G.round)) { const B = findSlab(app, p, scr, fing, 0, { ...G, fcants: four(had) }); return B ? { ...B, exists: false, replace: old.id } : B0; }
      const f = all ? four(() => mm) : four((a, b) => (a === B0.side[0] && b === B0.side[1] ? mm : had(a, b)));
      if (f.every(([a, b, v]) => v === had(a, b))) return { ...B0, why: all ? (mm ? `Здесь опалубка перекрытия уже стоит, ${cantText(old)}` : 'Здесь опалубка перекрытия уже стоит, без свеса') : 'Здесь опалубка перекрытия уже стоит — свес меняется касанием у той стороны (ползунок «Свес»)' };
      const B = findSlab(app, p, scr, fing, 0, { ...G, fcants: f });
      return B ? { ...B, exists: false, replace: old.id } : B0;
    }
    if (!mm) return B0;
    return all ? findSlab(app, p, scr, fing, 0, { ...G, fcants: four(() => mm) }) : findSlab(app, p, scr, fing, mm, G);
  }
  // the slab's shape from the menu (the owner, 2026-12-05: «чтобы я мог сам выбрать — по контуру стен или сплошным»): 'walls' — the walls'
  // own outline, steps and all; 'solid' — the rectangle of their outer faces; the overhang follows the outline either way (`follow`)
  // (round — the corners' radius, mm (the owner, 2026-12-06: the curved villas); 0 — square)
  // (slabRoundSides 'one' — corners by a touch (the owner: «а если нужно скруглить не все углы?»): the slider's radius goes to the corner
  // touched; the others keep theirs — old: the slab whose corners to keep)
  _slabOpts(old = null) {
    const st = this.app.settings, one = st.slabRoundSides === 'one', G = { follow: true, shape: st.slabShape === 'solid' ? 'solid' : 'walls', round: one ? 0 : Math.max(0, st.slabRound || 0), H: Math.min(300, Math.max(160, st.slabH || SLAB.H)) };
    if (one && old) G.roundAt = this._roundKeep(old);
    return G;
  }
  // a slab's rounded corners as a list of corners (one by one): its own, or all its corners at the radius it had for all
  _roundKeep(old) { return old.roundAt ? old.roundAt.map((q) => q.slice()) : old.roundR ? (old.corners || []).map(([x, z, ox, oz]) => [x, z, old.roundR, ox, oz]) : []; }


  _holding() { for (const w of Object.values(this.works)) if (w !== this.rwin && this._held(w)) return w; return null; }
  // one finger works on the wall in every mode (the camera: two fingers)
  blocksOrbit() { return true; }

  setMode(m) {
    this.mode = m;
    if (m === 'lay') {
      loadPhysics().catch(() => {});
      // walls laid out before the pallets existed get theirs now
      const bare = this.app.objects.all('wall').filter((w) => !w.pallet && !w.palletOff);
      if (bare.length) this.app.sfx?.seq?.(['block','block','plank']);
      if (bare.length) this.app.journal.act('pallets', {}, this.app.clock, () => { for (const w of bare) this.app.objects.update(w.id, { pallet: this._palletSpot(w) }); });
    }
    this.app.ui.refresh();
    this._focus();
  }
  get kind() { return this.app.settings.wallKind || 'block'; }
  // (the work that aims by the ray from the finger, not by a point on the ground: a stroke over a wall
  // under the eaves, with only the sky behind it, still reaches it — gestures.point)
  aimsByRay() { return this.mode === 'lay' && (this.kind === 'facade' || this.kind === 'proof' || this.kind === 'roof'); }
  get openKind() { return this.app.settings.openKind || 'window'; }

  // the wall nearest to a point (within reach), with the position along it (real mm)
  nearest(p, reach = 0.035 * KT) {
    let best = null;
    for (const w of this.app.objects.all('wall')) {
      const ax = axis(w), dx = p.x - w.a[0], dz = p.z - w.a[1];
      const s = (dx * ax.ux + dz * ax.uz) / S, d = Math.abs(dx * ax.nx + dz * ax.nz);
      if (s < -200 || s > ax.L + 200) continue;
      // the wall being worked on wins at a corner (the finger is as near to the other one)
      const dd = (w.id === this.lastWall ? d - 0.012 : d) - level(w, this.app.objects.all('wall')) * 0.004;   // the upper tier first
      if (d < reach && (!best || dd < best.dd)) best = { w, s, d, dd };
    }
    return best;
  }

  // the next course (ghost places + cord) is shown while spreading mortar and laying
  _focus(w) {
    const v = this.app.wallView;
    v.marks = true;
    v.focus = this.mode === 'lay' ? (w ? w.id : this.lastWall ?? null) : null;
    v.dirty = true;
  }

  // the point under the finger: on the wall itself (blocks, mortar, the ghost places)
  // when the finger is on it — the ground point behind a wall would miss it
  _pt(p, e) {
    if (!e || e.clientX === undefined || (!e.clientX && !e.clientY)) return p;
    const app = this.app, v = app.wallView;
    _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    // laid masonry only (not the unit in the hand, not the stacks on the pallets); the top of a cast column
    const hit = _ray.intersectObjects([v.blocks, v.bricks, v.cinders, v.lintels, v.mortar, v.frames, v.ublocks, ...v.ucut.children, v.fill, v.wood, v.beltBoards, ...v.slabForm.decks.children, v.roofs, ...(v.columns ? [v.columns.group] : [])], true).find((h) => h.object === v.mortar || h.object === v.frames || (v.ownerOf(h) != null && (app.objects.get(v.ownerOf(h))?.type !== 'column' || (h.face?.normal.y > 0.5 && castDone(app.objects.get(v.ownerOf(h)))))));
    return hit ? hit.point.clone() : p;
  }

  down(p, e) {
    const app = this.app;
    p = this._pt(p, e);
    // «Перекрытие»: a touch (not only the tray) — on a slab's formwork with nothing in it yet: the overhang of the side touched set to the
    // slider's (or all round); on the top of the walls: the slab put there (the owner, 2026-12-05: «нужно просто касаться или каждый раз
    // переносить заново?»)
    if (this.kind === 'slab' && this.mode === 'lay' && !this.carry && p && e?.clientX !== undefined) {
      const onSlab = !!this._slabNear(p);
      if (onSlab || this._slabAt(p, null, null)) { this._slabT = { p: p.clone(), x: e.clientX, y: e.clientY }; return true; }   // (done on the lift, if the finger has not moved)
    }
    if (this.mode === 'line') {
      if (this.kind !== 'block') { app.ui.toast('Кирпич кладётся без линии — «Класть» и тяните из лотка'); return true; }
      this.drag = { a: this._snap([p.x, p.z]), b: [p.x, p.z] };
      return true;
    }
    if (this.mode === 'opening') {
      // on the deck of a slab's formwork: an opening in the slab (a stair well)
      const sl = app.objects.all('belt').find((b) => isSlab(b) && !b.stripped && beltContains(b, p.x, p.z) && Math.abs(p.y - b.top) < MM(40));
      if (sl) {
        if (sl.fill > 0.05) { app.ui.toast('Перекрытие уже залито — проём закладывают в опалубке до бетона'); return true; }
        this.drag = { slab: sl.id, a: [p.x, p.z], b: [p.x, p.z] };
        return true;
      }
      if (this.kind === 'stair') { app.ui.toast('Проём под лестницу — на фанере опалубки перекрытия, до бетона'); return true; }
      const n = this.nearest(p);
      if (!n) { app.ui.toast('Ведите вдоль стены — от одного края проёма до другого (или по фанере опалубки перекрытия — проём в плите)'); return true; }
      this.drag = { w: n.w, s0: n.s, s1: n.s, a: n.s };
      this.lastWall = n.w.id;
      return true;
    }
    // an empty pallet under the finger (the masonry tool): picked up, to be carried away and stacked
    if (this.mode === 'lay' && (!this.work || this.work === this.rwin) && this.kind !== 'window' && this.kind !== 'door') {
      const em = this._emptyPalletAt(e, p);
      if (em) { this._palletPick(em, p); return true; }
    }
    if (this.mode === 'lay' && this.rowMode && (this.kind === 'block' || this.kind === 'brick' || this.kind === 'cinder')) {
      if (this.rowJob) { this._rowStop('Ряд остановлен'); return true; }
      this._rowDown(p, e); return true;
    }
    // a window already in: a touch gives it the colour chosen
    if (this.mode === 'lay' && this.kind === 'window' && e?.clientX !== undefined) {
      const id = app.pickObject(e.clientX, e.clientY, 'wall'), r = id && app.objects.get(id);
      if (r?.type === 'window' && !isDoor(r.key)) {
        const col = app.settings.winCol || 'white';
        if ((r.col || 'white') !== col) { app.journal.act('window-colour', {}, app.clock, () => app.objects.update(id, { col })); app.ui.toast(`Окно перекрасили: ${WIN_COLOURS[col][0].toLowerCase()}`); }
        else app.ui.toast(`Окно уже ${WIN_COLOURS[col][0].toLowerCase()} — выберите другой цвет и коснитесь окна`);
        return true;
      }
    }
    if (this.mode === 'lay' && this.work && this.work !== this.rwin) return this.work.down(p, e);
    if (this.mode === 'lay') {
      if (app.physJob || app.physLoading) return true;   // the last one is still being set
      const w = this._palletAt(e, p);
      if (!w) { app.ui.toast('Тяните блок из лотка справа (или с поддона у стены) — на край фундамента или на стену'); return true; }
      this.carry = { kind: w.kind, pallet: w, p: p.clone(), snap: null };
      app.settings.wallKind = w.kind;
      this.lastWall = w.id; this._focus(w);
      loadPhysics().catch(() => {});
      app.sfx?.play?.(w.kind === 'brick' ? 'brick' : 'block', { vol: 0.45 });
      this._carryMove(p, e);
      return true;
    }
    if (this.mode === 'delete') { this._delete(p, e); return true; }
    return false;
  }

  move(p, e) {
    const app = this.app;
    if (this._slabT) { if (e && Math.hypot(e.clientX - this._slabT.x, e.clientY - this._slabT.y) > 12) this._slabT.moved = true; return; }
    p = this._pt(p, e);
    if (this.carry) { this._carryMove(p, e); return; }
    if (this.palletDrag) { this._palletMove(p); return; }
    if (this.rowDrag) { this._rowMove(p, e); return; }
    { const W = this._holding(); if (W) { W.move(p, e); return; } }
    if (!this.drag) return;
    if (this.mode === 'line') {
      this.drag.b = this._snap([p.x, p.z], this.drag.a);
      const L = Math.hypot(this.drag.b[0] - this.drag.a[0], this.drag.b[1] - this.drag.a[1]) * MODEL_SCALE;
      app.ui.showMeasure(`${L.toFixed(2)} м`);
      this._preview();
    } else if (this.mode === 'opening' && this.drag.slab) {
      const d = this.drag, b = app.objects.get(d.slab);
      if (!b) return;
      // the finger on the plane of the deck
      if (e && e.clientX !== undefined) {
        _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
        const q = _ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -b.top), new THREE.Vector3());
        if (q) d.b = [q.x, q.z];
      } else d.b = [p.x, p.z];
      const H = slabHole(b, d.a[0], d.a[1], d.b[0], d.b[1]);
      d.H = H;
      const v = app.wallView;
      if (H.rect) {
        const [a0, b0, a1, b1] = H.rect, [cx, cz] = toWorld(b, (a0 + a1) / 2 * b.c, (b0 + b1) / 2 * b.c);
        v.hl = { p: [cx, b.top + b.H / 2, cz], q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-b.u[1], b.u[0])).toArray(), s: [(a1 - a0) * b.c, b.H, (b1 - b0) * b.c], ok: true };
        app.ui.showMeasure(`Проём ${(H.w / 1000).toFixed(1)} × ${(H.l / 1000).toFixed(1)} м`.replace(/\./g, ','));
      } else { v.hl = null; app.ui.showMeasure('Проём: протяните шире'); }
      v.dirty = true;
    } else if (this.mode === 'opening') {
      const d = this.drag, ax = axis(d.w);
      const s = ((p.x - d.w.a[0]) * ax.ux + (p.z - d.w.a[1]) * ax.uz) / S;
      d.s0 = Math.round(Math.min(d.a, s) / 50) * 50; d.s1 = Math.round(Math.max(d.a, s) / 50) * 50;
      app.ui.showMeasure(`${OPENINGS[this.openKind].name}: ${(d.s1 - d.s0) / 1000} м`.replace('.', ','));
      this._showOpening();
    }
  }

  up() {
    const app = this.app, d = this.drag;
    if (this._slabT) { const T = this._slabT; this._slabT = null; if (!T.moved) this._slabTap(T.p); return; }
    if (this.carry) { this._carryDrop(); return; }
    if (this.palletDrag) { this._palletDrop(); return; }
    if (this.rowDrag) { const d = this.rowDrag; this.rowDrag = null; this._rowStart(d); return; }
    { const W = this._holding(); if (W) { W.up(); return; } }
    this.drag = null;
    app.ui.hideMeasure();
    this._preview(true);
    if (!d) return;
    if (this.mode === 'line') {
      const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
      if (L < 0.3 / MODEL_SCALE) { app.ui.toast('Стена короче 30 см — проведите длиннее'); return; }
      const rec = { type: 'wall', a: d.a.map((x) => +x.toFixed(5)), b: d.b.map((x) => +x.toFixed(5)), kind: this.kind, height: app.settings.wallHeight || 1500, v: 2 };
      rec.base = +this._baseOf(rec).toFixed(5);
      rec.pallet = this._palletSpot(rec);
      const w = app.journal.act('wall-line', { kind: rec.kind }, app.clock, () => app.objects.add(rec));
      const added = app.objects.all('wall').at(-1);
      this.lastWall = added?.id; this._focus(added);
      app.ui.toast(`${KINDS[rec.kind].name}: стена ${(L * MODEL_SCALE).toFixed(2).replace('.', ',')} м, ${rows(rec)} рядов. Рядом поддон — «Класть»: берите блок и несите к стене`);
      void w;
    } else if (this.mode === 'opening' && d.slab) {
      app.wallView.hl = null; app.wallView.dirty = true;
      const b = app.objects.get(d.slab), H = d.H;
      if (!b || !H) return;
      if (!H.patch) { app.ui.toast(H.why); return; }
      const cage = app.objects.all('cage').find((r) => r.beltId === b.id);
      app.sfx?.seq?.(['jackhammer','debris']); app.journal.act('slab-hole', {}, app.clock, () => {
        app.objects.update(b.id, H.patch);
        // the bars laid already: laid again round the opening
        if (cage) { app.objects.remove(cage.id); app.objects.add(slabCage(app.objects.get(b.id), app.objects)); }
      });
      app.ui.toast(`Проём в перекрытии ${(H.w / 1000).toFixed(1)} × ${(H.l / 1000).toFixed(1)} м: коробка из досок, фанера и стойки там убраны; арматура обойдёт его, по краям — по 2 прутка Ø${SLAB.bar} в каждой сетке, на углах — диагональные`.replace(/(\d)\.(\d)/g, '$1,$2'));
    } else if (this.mode === 'opening') {
      this._showOpening(true);
      this._addOpening(d);
    }
  }

  interrupt() { for (const w of [this.pool, this.land, this.fence, this.ext, this.col, this.dpc]) w.interrupt(); this.drag = null; if (this.carry) this._carryCancel(); this._preview(true); this.app.ui.hideMeasure(); }

  update(dt) { if (this.rowJob) this._rowStep(); this.blind.update(dt); this.pool.update(dt); this.dpc.update(dt); }

  // ---- a course along a line: the «Ряд» button under the tray, then a finger drawn along
  // where the course goes — the units go down one after another (each set as by hand:
  // lowered onto the mortar, three taps of the mallet), continuing the course begun there
  toggleRow() {
    const app = this.app;
    if (this.rowJob) { this._rowStop('Ряд остановлен'); }
    this.rowMode = !this.rowMode;
    this.syncTray();
    if (this.rowMode) { loadPhysics().catch(() => {}); app.ui.toast(`Ряд по линии: проведите пальцем, где пойдёт ряд — ${this.kind === 'block' ? 'блоки' : 'кирпичи'} лягут один за другим, продолжая начатый ряд`); }
  }
  // the finger on the plane of the course (its top), or on the masonry / the ground
  _rowPt(p, e, y) {
    if (y == null || !e || e.clientX === undefined) return p.clone();
    _ray.setFromCamera(this.app.gestures.ndc(e.clientX, e.clientY), this.app.camera);
    return _ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3()) || p.clone();
  }
  // the finger on a brick / a block: that one is the guide — the course goes on from it,
  // laid the way it lies (a header goes on in headers, a stretcher in stretchers)
  _rowDown(p, e) {
    const app = this.app, grp = this.kind === 'block' ? 'block' : this.kind === 'cinder' ? 'cinder' : 'brick';
    const id = e?.clientX !== undefined ? app.pickObject(e.clientX, e.clientY, 'wall') : null, u = id && app.objects.get(id);
    const ref = u?.type === 'unit' && u.p && u.s && u.q && !u.lintel && u.kind !== 'ublock' && (boxOf(u).kind === 'brick' || boxOf(u).kind === 'block' || boxOf(u).kind === 'cinder') ? boxOf(u) : null;
    const y = ref ? ref.top : null;
    this.rowDrag = { ref, y, touch: p.clone(), pts: [ref ? new THREE.Vector3(ref.x, ref.top, ref.z) : p.clone()] };
    if (!ref) app.ui.toast(`Ряд начнётся здесь — или коснитесь ${grp === 'block' ? 'блока' : grp === 'cinder' ? 'шлакоблока' : 'кирпича'}-ориентира, ряд пойдёт от него`);
    this._rowShow();
  }
  _rowMove(p, e) {
    const d = this.rowDrag, q = this._rowPt(p, e, d.y);
    // the line: straight from the last corner; a new corner where the finger turns away
    const pts = d.pts, last = pts.at(-1);
    if (pts.length < 2) { if (Math.hypot(q.x - last.x, q.z - last.z) > MM(100)) pts.push(q); }
    else {
      const a = pts.at(-2), b = pts.at(-1), L1 = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L1, uz = (b.z - a.z) / L1;
      const off = Math.abs(-(q.x - a.x) * uz + (q.z - a.z) * ux), al = (q.x - a.x) * ux + (q.z - a.z) * uz;
      if (off > MM(450) && al > 0 && L1 > MM(400)) { b.set(a.x + ux * Math.min(al, L1 + MM(300)), b.y, a.z + uz * Math.min(al, L1 + MM(300))); pts.push(q); }   // (the corner where it turned)
      else pts[pts.length - 1] = q;
    }
    this._rowShow();
  }
  // the places of the course along the line (no checks yet): from the guide, square to it
  _rowPlan(d, kind, half) {
    const D = dims(kind, half), { L, W, J } = D, out = [];
    let pts = d.pts, corner = false;
    if (pts.length < 2) return out;
    let cx, cz, bot, mode, dir, hl, hw;
    // the first stretch, snapped to an axis of the guide (or as drawn)
    const a = pts[0], b = pts[1], l0 = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let dx = (b.x - a.x) / l0, dz = (b.z - a.z) / l0;
    const r = d.ref;
    if (r) {
      const cu = r.ux * dx + r.uz * dz, cv = -r.uz * dx + r.ux * dz;
      // across the guide: a header course goes on in headers (a unit of it lies side by side
      // with the guide), else the course turns the corner at the guide's near end
      const header = Math.abs(cv) > Math.abs(cu) && this.app.objects.all('unit').filter((u) => u.p && u.s && u.q).map(boxOf).some((b) => b !== r && Math.abs(b.bot - r.bot) < D.H * 0.3 && Math.abs(Math.sin(b.yaw - r.yaw)) < 0.1 && Math.abs((b.x - r.x) * r.ux + (b.z - r.z) * r.uz) < r.hl * 0.5 && Math.abs(Math.abs(-(b.x - r.x) * r.uz + (b.z - r.z) * r.ux) - (r.hw + b.hw + J)) < J * 3 + MM(15));
      if (Math.abs(cu) >= Math.abs(cv)) { mode = 'along'; dir = [r.ux * Math.sign(cu), r.uz * Math.sign(cu)]; }
      else if (header) { mode = 'across'; dir = [-r.uz * Math.sign(cv), r.ux * Math.sign(cv)]; }
      else {
        // (the end: the one the finger touched nearer, or the way the line leans)
        const t = d.touch, s = Math.abs(cu) > 0.15 ? Math.sign(cu) : t ? Math.sign((t.x - r.x) * r.ux + (t.z - r.z) * r.uz) || 1 : 1;
        mode = 'along'; dir = [r.ux * s, r.uz * s]; corner = true;
        pts = [pts[0], new THREE.Vector3(r.x + r.ux * s * r.hl, pts[0].y, r.z + r.uz * s * r.hl), ...pts.slice(1)];
      }
      cx = r.x; cz = r.z; bot = r.bot; hl = mode === 'along' ? r.hl : r.hw; hw = mode === 'along' ? r.hw : r.hl;
    } else {
      mode = 'along'; dir = [dx, dz]; bot = null; hl = 0; hw = W / 2;
      cx = a.x - dx * (J + L / 2); cz = a.z - dz * (J + L / 2); hl = L / 2;
    }
    const nl = mode === 'along' ? L / 2 : W / 2, nw = mode === 'along' ? W / 2 : L / 2;   // (the new ones: half along / across the course)
    // along the line the course is laid already: the next course goes on top of it, the
    // joints staggered by half a unit (the bond) — from over the middle of the guide
    if (corner) d.up = false;
    if (r && !corner) {
      const fx = cx + dir[0] * (hl + J + nl), fz = cz + dir[1] * (hl + J + nl);
      const taken = this.app.objects.all('unit').filter((u) => u.p && u.s && u.q).map(boxOf).some((b) => Math.abs(b.bot - r.bot) < D.H * 0.4 && Math.abs((fx - b.x) * b.ux + (fz - b.z) * b.uz) < b.hl - J && Math.abs(-(fx - b.x) * b.uz + (fz - b.z) * b.ux) < b.hw - J);
      if (taken) {
        bot = r.top + D.B;
        const sx = cx + dir[0] * (nl + J / 2), sz = cz + dir[1] * (nl + J / 2);   // (the first one: over the guide's joint with the next)
        cx = sx - dir[0] * (nl + J + nl); cz = sz - dir[1] * (nl + J + nl); hl = nl; hw = nw;
        d.up = true;
      } else d.up = false;
    }
    let ox = a.x, oz = a.z;
    for (let k = 1; k < pts.length && out.length < 200; k++) {
      const P = pts[k], Q = pts[k - 1];
      if (k > 1) {
        // a corner: the course turns square to the way it went
        const ex = P.x - Q.x, ez = P.z - Q.z, el = Math.hypot(ex, ez) || 1, side = Math.sign(-dir[1] * ex + dir[0] * ez) || 1;
        const nd = [-dir[1] * side, dir[0] * side];
        // round the corner: the last one's end, flush with its far face
        const fx = cx + dir[0] * (hl - nw), fz = cz + dir[1] * (hl - nw);
        cx = fx + nd[0] * (hw + J + nl) - nd[0] * (nl + J + nl); cz = fz + nd[1] * (hw + J + nl) - nd[1] * (nl + J + nl);
        hl = nl; hw = nw; dir = nd; ox = Q.x; oz = Q.z;
        void el;
      }
      // along this stretch: one after another until past its end
      const segL = k === 1 ? Math.max(0, (P.x - ox) * dir[0] + (P.z - oz) * dir[1]) : Math.hypot(P.x - ox, P.z - oz);
      for (let g = 0; g < 200 && out.length < 200; g++) {
        const nx = cx + dir[0] * (hl + J + nl), nz = cz + dir[1] * (hl + J + nl);
        const t = (nx - ox) * dir[0] + (nz - oz) * dir[1];
        if (t > segL + nl * 0.6) break;
        const yaw = mode === 'along' ? Math.atan2(-dir[1], dir[0]) : Math.atan2(-dir[0], -dir[1]);
        out.push({ x: nx, z: nz, yaw, bot });
        cx = nx; cz = nz; hl = nl; hw = nw;
      }
    }
    return out;
  }
  // the line and the places on it (the ghosts), while drawing and while laying
  _rowShow(plan) {
    const app = this.app, d = this.rowDrag;   // (only while drawing: gone once the finger is up)
    if (!this._rowG) {
      this._rowG = new THREE.Group(); this._rowG.renderOrder = 10; app.scene.add(this._rowG);
      this._rowMat = new THREE.MeshBasicMaterial({ color: 0xf0a53a, depthTest: false, transparent: true, opacity: 0.95 });
      this._rowGhost = new THREE.MeshBasicMaterial({ color: 0x35d06a, transparent: true, opacity: 0.38, depthWrite: false });
    }
    const G = this._rowG;
    for (const c of [...G.children]) { G.remove(c); c.geometry.dispose(); }
    if (!d) { G.visible = false; return; }
    G.visible = true;
    const pts = d.pts, y = (d.y ?? pts[0].y) + MM(15), w = MM(45);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1e-6) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(L + w, MM(4), w), this._rowMat);
      m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x); m.renderOrder = 11; m.frustumCulled = false; G.add(m);
    }
    // the dot on the guide
    const dot = new THREE.Mesh(new THREE.CylinderGeometry(MM(70), MM(70), MM(6), 20), this._rowMat); dot.position.set(pts[0].x, y, pts[0].z); dot.renderOrder = 11; G.add(dot);
    const kind = this.rowJob?.kind || d.ref?.kind || this.kind, half = this.rowJob ? this.rowJob.half : d.ref ? !!d.ref.u.cut : !!app.settings.wallHalf, D = dims(kind, half);
    const list = plan || (this.rowJob ? this.rowJob.plan.slice(this.rowJob.n) : this._rowPlan(d, kind, half));
    const bot = d.ref ? d.ref.bot : (pts[0].y + D.B0);
    for (const q of list) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(D.L, D.H, D.W), this._rowGhost);
      m.position.set(q.x, (q.bot ?? bot) + D.H / 2, q.z); m.rotation.y = q.yaw; G.add(m);
    }
    if (this.rowDrag) app.ui.showMeasure(`Ряд: ${list.length} шт.`);
  }
  _rowStop(msg) {
    const J = this.rowJob;
    this.app.wallView.clearSpread();   // (the bed spread ahead and not laid on: scraped back)
    this.rowJob = null; this.rowDrag = null;
    this._rowShow();
    this.app.ui.hideMeasure();
    if (msg) this.app.ui.toast(J ? `${msg} — уложено ${J.n}` : msg);
    this.app.ui.refresh();
  }
  _rowStart(d) {
    // (the guide says what goes on: a brick or a block, whole or a half)
    const app = this.app, kind = d.ref ? d.ref.kind : this.kind, half = d.ref ? !!d.ref.u.cut : !!app.settings.wallHalf, plan = this._rowPlan(d, kind, half);
    if (!plan.length) { this._rowStop(d.ref ? 'Тяните линию от кирпича-ориентира вдоль будущего ряда' : 'Проведите линию длиннее — вдоль будущего ряда'); return; }
    this.rowJob = { kind, half, plan, n: 0, ref: d.ref, y: d.y, pts: d.pts };
    loadPhysics().catch(() => {});
    this._rowShow(); app.ui.hideMeasure();
    app.ui.toast(`Кладу ${d.up ? 'следующий ряд сверху' : 'ряд'}: ${plan.length} шт. — коснитесь, чтобы остановить`);
  }
  // a unit laid by itself, as the finger lays it — the same job: set down on the mortar, the mallet, a brick's mortar
  // pressed out and cut off with the trowel (fast: as in a course — set down, one tap). For the films (the owner: a
  // film shows the game's own work, never a thing appearing in its place). rec: { kind, p, q, s, face? }; bedT mm
  layUnit(rec, fast = false, bedT = 12, piece = null) {
    const app = this.app; if (app.physJob || app.physLoading || !physicsReady()) return false;
    const p = new THREE.Vector3().fromArray(rec.p), q = new THREE.Quaternion().fromArray(rec.q), s = new THREE.Vector3().fromArray(rec.s), b = bedT * S;
    const u = { type: 'unit', t: +(this.app.clock || 0).toFixed(2), free: true, kind: rec.kind, ...(rec.face ? { face: rec.face } : {}), row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT: +b.toFixed(6), s: rec.s };
    if (piece) app.wallView.takeSpread(piece);   // (its piece of the spread bed: the brick's own pressed bed now)
    app.physJob = new LayJob(app, null, u, { p, q, s, bedY: p.y - s.y / 2 - b / 2, bedT: b }, null, [], null, null, fast, piece || false);
    return true;
  }
  // the bed spread with the trowel for the next bricks of a course (recs as layUnit's) → its pieces, one a brick
  // (given to layUnit), or null while something else is going on
  spreadBed(recs, bedT = 12) {
    const app = this.app; if (app.physJob || app.physLoading || !recs.length) return null;
    const b = bedT * S, J = new SpreadJob(app, recs.map((r) => { const p = new THREE.Vector3().fromArray(r.p), s = new THREE.Vector3().fromArray(r.s); return { p, q: new THREE.Quaternion().fromArray(r.q), s, bedBot: p.y - s.y / 2 - b, bedT: b }; }));
    app.physJob = J; return J.items;
  }
  _rowStep() {
    const app = this.app, J = this.rowJob;
    if (app.physJob || app.physLoading || !physicsReady()) return;
    if (app.tool !== 'wall' || this.mode !== 'lay') { this._rowStop(); return; }
    const q = J.plan[J.n];
    if (!q) { this._rowStop('Ряд уложен по линии'); return; }
    const D = dims(J.kind, J.half), y = q.bot ?? (J.pts[0].y);
    // (bricks: the bed spread with the trowel first — for the next ten or so, not the whole course)
    // (the bed spread ahead for ten bricks first — build 288 — the owner 2026-11-14: «too long, put it back»: each brick on its own
    // bed again, one tap; the spread bed stays for the films — WallTool.spreadBed)
    if (false && D.kind === 'brick' && !(J.bed && J.n < J.bedTo)) {
      const next = J.plan.slice(J.n, J.n + 10), Y = new THREE.Vector3(0, 1, 0);
      const pl = next.map((e) => { const bot = (e.bot ?? J.pts[0].y); return { p: new THREE.Vector3(e.x, bot + D.B + D.H / 2, e.z), q: new THREE.Quaternion().setFromAxisAngle(Y, e.yaw || 0), s: new THREE.Vector3(D.L, D.H, D.W), bedBot: bot, bedT: D.B }; });
      app.wallView.clearSpread();
      const SJ = new SpreadJob(app, pl); app.physJob = SJ; J.bed = SJ.items; J.bedFrom = J.n; J.bedTo = J.n + next.length;
      return;
    }
    const r = placeUnit(app, J.kind, new THREE.Vector3(q.x, y, q.z), null, null, false, { yaw: q.yaw, half: J.half });
    if (!r || !r.ok || Math.hypot(r.p.x - q.x, r.p.z - q.z) > D.L * 0.3 || (q.bot != null && Math.abs(r.p.y - D.H / 2 - q.bot) > D.H * 0.4)) {
      this._rowStop(J.n ? 'Дальше по линии ряд не встаёт (мешает кладка, проём или нет опоры)' : 'Здесь ряд не встаёт: ведите линию от кирпича-ориентира по верху кладки или по плите');
      return;
    }
    if (!app.budget.has(r.kind)) { this._rowStop(); app.budget.noStock(r.kind); return; }
    const u = { type: 'unit', t: +(this.app.clock || 0).toFixed(2), free: true, kind: r.kind, ...this._face(r.kind), row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT: +r.bedT.toFixed(6), s: r.s.toArray().map((x) => +x.toFixed(6)), ...(r.half ? { cut: true } : {}), ...(r.jt ? { jt: r.jt } : {}) };
    const piece = D.kind === 'brick' ? J.bed?.[J.n - J.bedFrom] : null; if (piece) app.wallView.takeSpread(piece);
    app.physJob = new LayJob(app, null, u, { p: r.p, q: r.q, s: r.s, bedY: r.bedY, bedT: r.bedT }, null, [], null, null, true, piece || false);   // (a course: quick — one tap; a brick on its spread bed: the mortar pressed out, cut off)
    // the rest of the plan follows where this one really went (and at its height)
    const dx = r.p.x - q.x, dz = r.p.z - q.z, bot = r.p.y - r.s.y / 2;
    for (let k = J.n + 1; k < J.plan.length; k++) { J.plan[k].x += dx; J.plan[k].z += dz; if (J.plan[k].bot == null) J.plan[k].bot = bot; }
    J.n++;
    app.settings.freeYaw = { ...(app.settings.freeYaw || {}), [J.kind === 'brick' || J.kind === 'cinder' ? J.kind : 'block']: +q.yaw.toFixed(5) };
  }


  // ---- line ----------------------------------------------------------------------------
  _snap(q, from) {
    let [x, z] = q;
    // to another wall's end (a corner) …
    for (const w of this.app.objects.all('wall')) for (const e of [w.a, w.b]) if (Math.hypot(e[0] - x, e[1] - z) < 0.04) return [e[0], e[1]];
    // … else along the axes from the start
    if (from) {
      const dx = x - from[0], dz = z - from[1], ang = Math.atan2(dz, dx), k = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(ang - k) < 0.12) { const L = Math.hypot(dx, dz); x = from[0] + Math.cos(k) * L; z = from[1] + Math.sin(k) * L; }
    }
    return [x, z];
  }

  // the foundation under the wall: its highest point (the first bed evens out the rest)
  _baseOf(w) {
    const t = this.app.terrain, ax = axis(w), half = KINDS[w.kind].T / 2 * S, fb = freeTops(this.app);
    let m = -Infinity;
    for (let s = 0; s <= ax.L; s += 20) for (const o of [-half, 0, half]) {
      const x = w.a[0] + ax.ux * s * S + ax.nx * o, z = w.a[1] + ax.uz * s * S + ax.nz * o;
      if (t.inside(x, z)) m = Math.max(m, t.heightAt(x, z), topAt(fb, x, z), beltTopAt(this.app, x, z));   // the ground, a slab, the top of free brickwork, a ring beam
    }
    return Number.isFinite(m) ? m : 0.1;
  }

  _preview(off) {
    const v = this.app.wallView;
    if (off || !this.drag || this.mode !== 'line') { if (this._line) this._line.visible = false; return; }
    if (!this._line) {
      this._line = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x7fd18a, transparent: true, opacity: 0.35, depthWrite: false }));
      v.group.add(this._line);
    }
    const { a, b } = this.drag, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-4) return;
    const T = KINDS[this.kind].T * S, h = 0.01;
    const y = this.app.terrain.heightAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    this._line.visible = true;
    this._line.position.set((a[0] + b[0]) / 2, y + h / 2, (a[1] + b[1]) / 2);
    this._line.rotation.set(0, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), 0);
    this._line.scale.set(L, h, T);
  }

  // the mortar being spread (drawn as a bed record in the view)
  _showBed() {
    const v = this.app.wallView;
    v.liveBed = this._liveBed && this.drag ? { wall: this.drag.w.id, row: this.drag.row, ...this._liveBed } : null;
    v.dirty = true;
  }

  // ---- openings ------------------------------------------------------------------------
  // a door / window opening: its width is dragged along the wall, its height is the
  // standard one snapped to the courses; it needs room for the lintel's bearing each side
  _addOpening(d) {
    const app = this.app, w = d.w, k = KINDS[w.kind], o = OPENINGS[this.openKind], ax = axis(w);
    const width = d.s1 - d.s0;
    if (width < o.minW) { app.ui.toast(`${o.name}: проведите шире — не меньше ${o.minW} мм`); return; }
    if (d.s0 < 250 || d.s1 > ax.L - 250) { app.ui.toast('До угла нужно ≥ 250 мм — там опирается перемычка'); return; }
    const rec = { type: 'opening', wall: w.id, kind: this.openKind, s0: d.s0, s1: d.s1, y0: o.y0, y1: o.y1 };
    const { l1 } = openingRows(w, rec);
    if (l1 > rows(w)) { app.ui.toast(`Стена низкая для ${this.openKind === 'door' ? 'двери' : 'окна'} с перемычкой — нужна высота 2,7 м`); return; }
    const others = app.objects.all('opening').filter((x) => x.wall === w.id);
    if (others.some((x) => x.s0 < d.s1 + 500 && x.s1 > d.s0 - 500)) { app.ui.toast('Между проёмами нужен простенок ≥ 500 мм'); return; }
    // masonry already there?
    const { r0, r1 } = openingRows(w, rec);
    if (app.objects.all('unit').some((u) => u.wall === w.id && u.row >= r0 && u.row < l1 && u.s0 < d.s1 && u.s1 > d.s0)) {
      app.ui.toast('Здесь уже выложено — проём размечают до кладки этих рядов'); return;
    }
    app.sfx?.seq?.(['tap']); app.journal.act('opening', { wall: w.id, kind: rec.kind }, app.clock, () => app.objects.add(rec));
    app.ui.toast(`${o.name} ${width} мм: ряды ${r0 + 1}–${r1}, перемычка в ряду ${r1 + 1}`);
    void k;
  }

  _showOpening(off) {
    const v = this.app.wallView;
    v.liveOpening = off || !this.drag ? null : { wall: this.drag.w.id, kind: this.openKind, s0: this.drag.s0, s1: this.drag.s1, y0: OPENINGS[this.openKind].y0, y1: OPENINGS[this.openKind].y1 };
    v.dirty = true;
  }

  // ---- lay: carry from the pallet -------------------------------------------------------
  // the pallet of a new wall: beside its middle, on the side the camera sees (or, for a
  // building already started, outside it), on the plot
  _palletSpot(w) {
    // beyond an end of the wall and a little to the side the camera sees: within reach,
    // but it never stands between the camera and the wall
    const app = this.app, t = app.terrain, ax = axis(w), k = KINDS[w.kind];
    const cam = app.camera.position, side = (cam.x - w.a[0]) * ax.nx + (cam.z - w.a[1]) * ax.nz >= 0 ? 1 : -1;
    const along = 900 * S, aside = (k.T / 2 + 500) * S, yaw = +Math.atan2(-ax.uz, ax.ux).toFixed(4);
    const walls = app.objects.all('wall').filter((o) => o.id !== w.id);
    const clear = (x, z) => t.inside(x, z) && walls.every((o) => { const oa = axis(o), dx = x - o.a[0], dz = z - o.a[1], s = (dx * oa.ux + dz * oa.uz) / S; return s < -700 || s > oa.L + 700 || Math.abs(dx * oa.nx + dz * oa.nz) > 0.2; });
    const cands = [
      [w.a[0] - ax.ux * along + ax.nx * aside * side, w.a[1] - ax.uz * along + ax.nz * aside * side],
      [w.b[0] + ax.ux * along + ax.nx * aside * side, w.b[1] + ax.uz * along + ax.nz * aside * side],
      [w.a[0] - ax.ux * along - ax.nx * aside * side, w.a[1] - ax.uz * along - ax.nz * aside * side],
      [w.b[0] + ax.ux * along - ax.nx * aside * side, w.b[1] + ax.uz * along - ax.nz * aside * side],
      [(w.a[0] + w.b[0]) / 2 + ax.nx * (aside + 0.2) * side, (w.a[1] + w.b[1]) / 2 + ax.nz * (aside + 0.2) * side],
    ];
    const c = cands.find(([x, z]) => clear(x, z)) || cands.find(([x, z]) => t.inside(x, z)) || cands[4];
    return [+c[0].toFixed(5), +c[1].toFixed(5), yaw];
  }

  _screen(v) {
    // (the canvas's place on the page asked once a frame, not for each of hundreds of points — asking
    // makes the browser lay the page out again)
    const now = performance.now();
    if (!this._rc || now - this._rc.t > 50) this._rc = { t: now, r: this.app.renderer.domElement.getBoundingClientRect() };
    const r = this._rc.r, q = (this._sv || (this._sv = new THREE.Vector3())).copy(v).project(this.app.camera);
    return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height, front: q.z < 1 };
  }

  // the pallet under the finger (on the screen, generous)
  _palletAt(e, p) {
    let best = null, bd = Infinity;
    for (const w of this.app.objects.all('wall')) {
      if (!w.pallet) continue;
      const c = new THREE.Vector3(w.pallet[0], this.app.terrain.heightAt(w.pallet[0], w.pallet[1]) + 0.06, w.pallet[1]);
      let d;
      if (e && (e.clientX || e.clientY)) { const sp = this._screen(c); d = Math.hypot(sp.x - e.clientX, sp.y - e.clientY); if (d > 80) continue; }
      else { d = Math.hypot(p.x - c.x, p.z - c.z) * 1000; if (d > 0.09 * 1000) continue; }
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }

  // ---- the empty pallets: carried away, stacked ------------------------------------------
  // an empty pallet under the finger: a bought one with nothing left on it (or a stack of them), or the
  // pallet of a wall finished
  _emptyPalletAt(e, p) {
    const app = this.app, t = app.terrain; let best = null, bd = Infinity;
    const test = (x, z, h, ref) => {
      const c = new THREE.Vector3(x, t.heightAt(x, z) + h, z); let d;
      if (e && (e.clientX || e.clientY)) { const sp = this._screen(c); d = Math.hypot(sp.x - e.clientX, sp.y - e.clientY); if (d > 70) return; }
      else { d = Math.hypot(p.x - x, p.z - z) * 1000; if (d > 90) return; }
      if (d < bd) { bd = d; best = ref; }
    };
    for (const s of app.objects.all('stock')) if (!s.n) test(s.x, s.z, (s.e || 1) * 122 * S, { stock: s });
    for (const w of app.objects.all('wall')) if (w.pallet && KINDS[w.kind] && palletStock(w, wallState(w, app.objects)).on === 0) test(w.pallet[0], w.pallet[1], 122 * S, { wall: w });
    return best;
  }
  // picked up: the top one of a stack, a whole pallet; the finished wall's pallet becomes one of the
  // plot's (the wall keeps none)
  _palletPick(em, p) {
    const app = this.app, O = app.objects;
    app.journal.begin('pallet-move', {}, app.clock);
    let id;
    if (em.wall) {
      const w = em.wall, [x, z, yaw] = w.pallet;
      O.update(w.id, { pallet: null, palletOff: true });
      id = O.add({ type: 'stock', kind: w.kind === 'cinder' ? 'cinder' : w.kind === 'block' ? 'block' : 'brick', x, z, yaw, n: 0, e: 1 }).id;
    } else if ((em.stock.e || 1) > 1) {
      const s = em.stock; O.update(s.id, { e: s.e - 1 });
      id = O.add({ type: 'stock', kind: s.kind, x: s.x, z: s.z, yaw: s.yaw, n: 0, e: 1 }).id;
    } else id = em.stock.id;
    const r = O.get(id);
    this.palletDrag = { id, dx: r.x - p.x, dz: r.z - p.z, x0: r.x, z0: r.z, yaw0: r.yaw || 0 };
    O.update(id, { lift: 150 });
    app.sfx?.play?.('plank', { vol: 0.6 });
    app.ui.toast('Пустой поддон — несите его, вторым пальцем поворачивайте; отпустите на землю или на другой пустой поддон, в стопку');
  }
  // carried: held a little off the ground; over another empty pallet (a stack) it is lifted onto it
  // and squared up with it, over a loaded one held above its load — never through anything
  _palletMove(p) {
    const d = this.palletDrag, t = this.app.terrain, O = this.app.objects, x = p.x + d.dx, z = p.z + d.dz;
    if (!t.inside(x, z)) return;
    const r = O.get(d.id); if (!r) return;
    const under = this._palletUnder(r.id, x, z);
    let up = { x: +x.toFixed(6), z: +z.toFixed(6), lift: 150 };
    if (under?.empty) {
      const g0 = t.heightAt(under.s.x, under.s.z), g1 = t.heightAt(x, z);
      up = { x: under.s.x, z: under.s.z, yaw: under.s.yaw, lift: Math.max(0, (g0 - g1) / MM(1) + (under.s.e || 1) * 122 + 40) };
      up.x = under.s.x; up.z = under.s.z;
    } else if (under) up.lift = under.top + 60;
    d.over = under;
    O.update(d.id, up);
  }
  // what the pallet in the hand is over: another pallet whose footprint its own overlaps
  _palletUnder(id, x, z) {
    const O = this.app.objects, r = O.get(id), P = PALLETS[r?.kind] || PALLETS.block, R = (s2) => { const Q = PALLETS[s2.kind] || PALLETS.block; return (Q.na * (Q.L + 4) + 40) / 2; };
    let best = null, bd = Infinity;
    for (const s2 of O.all('stock')) {
      if (s2.id === id) continue;
      const dd = Math.hypot(s2.x - x, s2.z - z) / MM(1);
      if (dd > R(s2) + (P.na * (P.L + 4) + 40) / 2 * 0.6 || dd >= bd) continue;
      const Q = PALLETS[s2.kind] || PALLETS.block, layers = Math.ceil((s2.n || 0) / (Q.na * Q.nc));
      bd = dd; best = { s: s2, empty: !s2.n, top: (s2.e || 1) * 122 + layers * (Q.H + 2) };
    }
    return best;
  }
  // turned by the second finger, about its own middle
  palletTwist(da) {
    const d = this.palletDrag; if (!d || d.over?.empty) return;
    const r = this.app.objects.get(d.id); if (!r) return;
    this.app.objects.update(d.id, { yaw: +(((r.yaw || 0) + da) % (Math.PI * 2)).toFixed(4) });
  }
  twistable() { return !!this.palletDrag; }
  twist(da) { this.palletTwist(da); }
  _palletDrop() {
    const app = this.app, O = app.objects, d = this.palletDrag; this.palletDrag = null;
    const r = O.get(d.id); if (!r) { app.journal.cancel(); return; }
    O.update(r.id, { lift: 0 });
    // over a loaded pallet: an empty one is not put on the blocks
    if (d.over && !d.over.empty) { O.update(r.id, { x: d.x0, z: d.z0, yaw: d.yaw0 }); app.journal.commit(app.clock); app.ui.toast('На поддон с блоками пустой не кладут — на землю или на другой пустой'); return; }
    // onto another empty pallet (or stack): the pallets one on another, squared up
    const on = d.over?.empty ? O.get(d.over.s.id) : null;
    if (on) {
      const n = (on.e || 1) + (r.e || 1);
      if (n > 12) { O.update(r.id, { x: d.x0, z: d.z0, yaw: d.yaw0 }); app.journal.commit(app.clock); app.ui.toast('Стопка уже 12 поддонов — выше не складывают, начните новую'); return; }
      O.update(on.id, { e: n }); O.remove(r.id);
      app.journal.commit(app.clock); app.sfx?.play?.('plank');
      app.ui.toast(`Поддон в стопку — в ней ${n}`);
      return;
    }
    // on the ground: not into a pit, onto the concrete, onto a wall
    const t = app.terrain, i = t.index(r.x, r.z);
    if (t.conc[i] > 1e-6 || Math.abs(t.heightAt(r.x, r.z) - t.heightAt(d.x0, d.z0)) > MM(400) || O.all('unit').some((u) => u.p && Math.hypot(u.p[0] - r.x, u.p[2] - r.z) < MM(700))) {
      O.update(r.id, { x: d.x0, z: d.z0, yaw: d.yaw0 }); app.journal.commit(app.clock);
      app.ui.toast('Сюда поддон не поставить — на землю рядом, не на бетон, не в яму, не к стене'); return;
    }
    app.journal.commit(app.clock);
    app.ui.toast('Поддон перенесли');
  }

  // the free place of a course being laid nearest the finger on the screen (≤ 90 px)
  // (any course: a course may run ahead over the part of the one below already laid);
  // only walls of the material carried
  _snapTo(e, p) {
    const app = this.app, kind = this.carry?.kind;
    let best = null, bd = Infinity;
    for (const w of app.objects.all('wall')) {
      if (kind && w.kind !== kind) continue;
      const st = wallState(w, app.objects);
      if (st.cur >= st.n) continue;
      const k = KINDS[w.kind];
      for (const { r, sl } of layable(w, st)) {
        const pose = slotPose(w, r, sl), top = pose.p.clone(); top.y = rowY(w, r) + k.H * S;
        if (beltTopAt(app, pose.p.x, pose.p.z) > rowY(w, r) + 1e-5) continue;   // (a ring beam is cast there: the course goes on it, free)
        let d;
        if (e && (e.clientX || e.clientY)) { const sp = this._screen(top); if (!sp.front) continue; d = Math.hypot(sp.x - e.clientX, sp.y - e.clientY); if (d > 90) continue; }
        else { d = Math.hypot(p.x - top.x, p.z - top.z) * 3500; if (d > 400) continue; }
        if (w.id === this.lastWall) d -= 6;
        d += (r - st.cur) * 2;   // the lower course first, when two are as near
        if (d < bd) { bd = d; best = { w, r, sl, st, pose }; }
      }
    }
    return best;
  }

  // where a new wall would go. On the top of a wall of another material: a tier on it.
  // Else on the surface under the finger (a slab, a strip, the ground): near an edge of
  // it the wall runs along that edge, its outer face flush with it; further in it is a
  // partition, running across to the nearest edge or wall face (both ways, up to the
  // edges of the surface and the faces of the walls it meets). «Повернуть» turns it.
  // The first place of it nearest the finger. (A virtual wall record: added when the
  // block is let go.)
  _newWall(p, kind, e) {
    const app = this.app, walls = app.objects.all('wall'), k = KINDS[kind];
    const seg = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / l2)); return Math.hypot(a[0] + dx * t - p.x, a[1] + dz * t - p.z); };
    // tiers: on what is laid of a wall of another material (nothing on it yet): the
    // courses not laid yet are dropped from it — the new material goes on from here
    let tier = null, bd = Infinity, tierP = null, tp = null;
    for (const w0 of walls) {
      if (w0.kind === kind || walls.some((o) => o.on === w0.id)) continue;
      tp = null;
      const k0 = KINDS[w0.kind], laid = app.objects.all('unit').filter((u) => u.wall === w0.id);
      if (!laid.length) continue;
      const nl = Math.max(...laid.map((u) => u.row + (u.lintel ? k0.lintelRows : 1)));
      const cap = { ...w0, height: k0.bed0 + nl * (k0.H + k0.bed) };
      // near the top of what is laid: on the screen (the finger over its top edge), or in the plot
      const ty = topY(cap);
      let d = Infinity;
      if (e && (e.clientX || e.clientY)) {
        const A = this._screen(new THREE.Vector3(w0.a[0], ty, w0.a[1])), B = this._screen(new THREE.Vector3(w0.b[0], ty, w0.b[1]));
        const dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((e.clientX - A.x) * dx + (e.clientY - A.y) * dy) / l2));
        const ds = Math.hypot(A.x + dx * t - e.clientX, A.y + dy * t - e.clientY);
        if (A.front && B.front && ds < 45) { d = ds / 1e4; tp = [w0.a[0] + (w0.b[0] - w0.a[0]) * t, w0.a[1] + (w0.b[1] - w0.a[1]) * t]; }
      }
      if (d === Infinity) { const dw = seg(w0.a, w0.b); if (dw < k0.T / 2 * S + 0.01 && p.y > ty - 0.03) d = dw; }
      if (d < bd) { bd = d; tier = cap; tierP = tp; }
    }
    let rec;
    if (tier) rec = { a: tier.a, b: tier.b, on: tier.id, base: topY(tier) };
    else {
      const run = this._run(p, k);
      if (!run) return null;
      rec = { a: run.a, b: run.b };
    }
    rec = { type: 'wall', id: app.objects.nextId, a: rec.a.map((x) => +x.toFixed(5)), b: rec.b.map((x) => +x.toFixed(5)), kind, height: app.settings.wallHeight || 1500, v: 2, ...(rec.on ? { on: rec.on, base: +rec.base.toFixed(5) } : {}) };
    if (!rec.on) rec.base = +this._baseOf(rec).toFixed(5);
    const extra = tier ? [rec, tier] : [rec], st = wallState(rec, app.objects, extra), ax = axis(rec);
    const px = tierP ? tierP[0] : p.x, pz = tierP ? tierP[1] : p.z;
    const s = ((px - rec.a[0]) * ax.ux + (pz - rec.a[1]) * ax.uz) / S;
    let pick = null, pd = Infinity;
    for (const { r, sl } of layable(rec, st)) { if (r) continue; const d = Math.abs((sl.s0 + sl.s1) / 2 - s); if (d < pd) { pd = d; pick = sl; } }
    if (!pick) return null;
    return { w: rec, r: 0, sl: pick, st, pose: slotPose(rec, 0, pick), create: true, cap: tier && tier.height !== walls.find((o) => o.id === tier.id).height ? { id: tier.id, height: tier.height } : null };
  }

  // the run of a new wall through p on the surface there (see _newWall): { a, b } or null
  _run(p, k) {
    const app = this.app, t = app.terrain, walls = app.objects.all('wall').filter((w) => !w.on), T = k.T * S;
    if (!t.inside(p.x, p.z)) return null;
    const conc = (x, z) => t.conc[t.index(x, z)] > 1e-4;
    // the free brickwork is a surface too: a block wall can go on its top
    const fb = freeTops(app), top = (x, z) => topAt(fb, x, z);
    const onBricks = top(p.x, p.z) > t.heightAt(p.x, p.z);
    const onConc = !onBricks && conc(p.x, p.z), h0 = onBricks ? top(p.x, p.z) : t.heightAt(p.x, p.z);
    // the same surface: the top of the same course of bricks; concrete stays concrete;
    // any surface: no step up or down
    const same = (x, z) => t.inside(x, z) && (onBricks ? Math.abs(top(x, z) - h0) < 0.003
      : top(x, z) <= t.heightAt(x, z) && (!onConc || conc(x, z)) && Math.abs(t.heightAt(x, z) - h0) < (onConc ? 0.012 : 0.005));
    const far = (onConc || onBricks ? 15 : 1.5) / MODEL_SCALE, st = t.cell * 0.75;
    // how far the surface goes from q along (dx, dz), and where a wall face stops it
    const reach = (q, dx, dz) => {
      let d = 0;
      while (d < far && same(q.x + dx * (d + st), q.z + dz * (d + st))) d += st;
      let edge = d < far, wall = Infinity, hit = null;
      for (const w of walls) {
        const ax = axis(w), den = dx * ax.nx + dz * ax.nz;
        if (Math.abs(den) < 0.5) continue;   // parallel: does not stop it
        const dist = -((q.x - w.a[0]) * ax.nx + (q.z - w.a[1]) * ax.nz) / den;   // to its axis
        const face = dist - KINDS[w.kind].T / 2 * S / Math.abs(den);
        if (face < -1e-4 || face >= Math.min(d, wall)) continue;
        const x = q.x + dx * dist, z = q.z + dz * dist, along = ((x - w.a[0]) * ax.ux + (z - w.a[1]) * ax.uz) / S;
        if (along < -KINDS[w.kind].T / 2 - 50 || along > ax.L + KINDS[w.kind].T / 2 + 50) continue;
        wall = face;
        // at the end of that wall: a corner (the two meet on their axes and interlock)
        const tip = [w.a, w.b].find((c) => Math.hypot(c[0] - x, c[1] - z) < KINDS[w.kind].T * S);
        hit = tip ? dist : null;
      }
      if (wall < d) return { d: wall, wall: true, corner: hit };
      return { d, edge };
    };
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => ({ dx, dz, ...reach(p, dx, dz) }));
    const near = dirs.reduce((m, x) => (x.d < m.d ? x : m));
    const band = T + 0.4 / MODEL_SCALE;
    // along the nearest edge (flush with it), or a partition towards it; «Повернуть» swaps
    let along = near.d < band && near.edge && !near.wall;
    if (app.settings.wallTurn) along = !along;
    const ux = along ? -near.dz : near.dx, uz = along ? near.dx : near.dz;
    const q = p.clone();
    if (along && near.edge) { q.x += near.dx * (near.d - T / 2); q.z += near.dz * (near.d - T / 2); }
    else { // a partition: on a 50 mm grid across
      const g = 50 * S;
      if (ux) q.z = Math.round(q.z / g) * g; else q.x = Math.round(q.x / g) * g;
    }
    // how far it runs: measured from the finger (on the surface — the flush axis q may be
    // off a surface narrower than the wall, e.g. a block wall on a brick course)
    const pq = (q.x - p.x) * ux + (q.z - p.z) * uz;
    const end = (sg) => { const r = reach(p, ux * sg, uz * sg); return (r.wall ? (r.corner ?? r.d) : Math.max(0, r.d - (onBricks ? 0 : T / 2))) + pq * -sg; };   // on bricks: flush with their ends
    const e1 = end(1), e0 = end(-1);
    if (e0 + e1 < 0.3 / MODEL_SCALE) return null;
    const a = [q.x - ux * e0, q.z - uz * e0], b = [q.x + ux * e1, q.z + uz * e1];
    // the run of a wall already there belongs to it
    const ul = Math.hypot(ux, uz);
    if (walls.some((w) => { const ax = axis(w); return Math.abs(ax.ux * uz - ax.uz * ux) / ul < 0.1 && Math.abs((q.x - w.a[0]) * ax.nx + (q.z - w.a[1]) * ax.nz) < (KINDS[w.kind].T * S + T) / 2 && ((q.x - w.a[0]) * ax.ux + (q.z - w.a[1]) * ax.uz) / S > -100 && ((q.x - w.a[0]) * ax.ux + (q.z - w.a[1]) * ax.uz) / S < ax.L + 100; })) return null;
    // corners: an end near another wall's end takes it exactly
    for (const e of [a, b]) for (const w of walls) for (const c of [w.a, w.b]) if (Math.hypot(e[0] - c[0], e[1] - c[1]) < 0.012) { e[0] = c[0]; e[1] = c[1]; }
    return { a, b };
  }

  _unitFor(w, r, sl, pose) {
    const u = { type: 'unit', t: +(this.app.clock || 0).toFixed(2), wall: w.id, row: r, i: sl.i, s0: +sl.s0.toFixed(1), s1: +sl.s1.toFixed(1), off: sl.off, kind: w.kind, ...this._face(w.kind), s: pose.s.toArray().map((x) => +x.toFixed(6)) };
    if (sl.lintel) u.lintel = true;
    if (sl.cut) u.cut = true;
    return u;
  }

  _carryMove(p, e) {
    const app = this.app, c = this.carry, v = app.wallView;
    this._lastP = p;
    // where it goes: a brick — free masonry (freeBrick.js); a block — the next place of a
    // block wall if one is there, else beside / on other masonry (free), else a new block
    // wall on the bare slab, else a free block on the ground
    const fing = e && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : null, scr = (x) => this._screen(x), turn = !!app.settings.wallTurn;
    let free = null, snap = null;
    // the direction of the work: the last unit laid of this kind («Повернуть» turns it)
    const grp = c.kind === 'block' || c.kind === 'ublock' ? 'block' : c.kind === 'cinder' ? 'cinder' : 'brick';
    const ref = app.settings.freeYaw?.[grp];
    const half = !!app.settings.wallHalf && (c.kind === 'block' || c.kind === 'brick' || c.kind === 'cinder');
    c.cage = null;
    if (c.kind === 'lintel') free = placeLintel(app, p, scr, fing);
    else if (c.kind === 'prop') free = placeProp(app, p, scr, fing);
    else if (c.kind === 'ublock') free = placeUnit(app, 'ublock', p, scr, fing, turn, { yaw: ref });
    else if (c.kind === 'belt') {
      // the formwork of a ring beam: round the whole top course under the finger
      const B = findBelt(app, p, scr, fing);
      if (B) B.exists = app.objects.all('belt').some((b) => Math.abs(b.top - B.rec.top) < 0.002 && beltsOverlap(b, B.rec));
      c.belt = B; c.free = undefined; c.snap = null;
      { const sig = B ? JSON.stringify([B.exists, B.rec.o, B.rec.top, B.rec.ni, B.rec.nj]) : ''; if (sig === c.beltSig && !v.live && !v.liveBed) return; c.beltSig = sig; }
      v.live = null; v.hl = null; v.liveBed = null;
      v.liveBelt = B && !B.exists ? B.rec : null; v.dirty = true;
      if (B?.long) app.ui.showMeasure(`Пролёт ${(B.long / 1000).toFixed(1).replace('.', ',')} м — монолитный ригель перекрывает до 6 м: поставьте промежуточный столб (шаг ≤ 6 м)`); else app.ui.hideMeasure();
      app.ui.refresh();
      return;
    } else if (c.kind === 'studs') {
      // the anchor studs: into the ring beam under the finger (its formwork, before the
      // concrete or while it is fresh)
      const b = app.objects.all('belt').find((q) => !isSlab(q) && !q.lform && !isPoolBelt(q) && beltContains(q, p.x, p.z) && p.y > q.top - 0.003 && p.y < q.top + q.H + MM(80)) || null;
      c.studBelt = b; c.free = undefined; c.snap = null; v.live = null; v.liveBed = null;
      if (b) {
        const L = b.ni * b.c, W = b.nj * b.c, [cx, cz] = toWorld(b, L / 2, W / 2);
        v.hl = { p: [cx, b.top + b.H + MM(100), cz], q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-b.u[1], b.u[0])).toArray(), s: [L, MM(10), W], ok: !b.studs?.length && !(b.fill >= 0.95 && uStrength(b, app.clock) > 0.25) };
      } else v.hl = null;
      v.dirty = true; app.ui.refresh();
      return;
    } else if (c.kind === 'lform') {
      // the formwork of a lintel cast in place: over the opening under the finger
      // (looked for at most every 60 ms: a brick house has thousands of units to look through)
      const now = performance.now(); if (now - (c.lformT || 0) < 60) return; c.lformT = now;
      const F = placeLintelForm(app, p, scr, fing);
      c.lform = F; c.free = undefined; c.snap = null;
      // (the walls drawn again only when the formwork under the finger is another one)
      const sig = F ? JSON.stringify([F.ok, F.rec.o, F.rec.top, F.rec.ni]) : '';
      if (sig === c.lformSig && !v.live && !v.liveBed) return;
      c.lformSig = sig;
      v.live = null; v.liveBed = null;
      v.liveBelt = F?.ok ? F.rec : null;
      if (F && !F.ok) {
        const r = F.rec, L = r.ni * r.c, W = r.nj * r.c, cx = r.o[0] + r.u[0] * L / 2 - r.u[1] * W / 2, cz = r.o[1] + r.u[1] * L / 2 + r.u[0] * W / 2;
        v.hl = { p: [cx, r.top + r.H / 2, cz], q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-r.u[1], r.u[0])).toArray(), s: [L, r.H, W], ok: false };
      } else v.hl = null;
      v.dirty = true; app.ui.refresh();
      return;
    } else if (c.kind === 'blind') {
      c.free = undefined; c.snap = null; v.live = null; v.hl = null; v.liveBed = null;
      this.blind.carryMove(p, e); app.ui.refresh();
      return;
    } else if (['roof', 'facade', 'proof', 'rwin'].includes(c.kind)) {
      c.free = undefined; c.snap = null; v.live = null; v.hl = null; v.liveBed = null;
      this.works[c.kind].carryMove(p, e);
      app.ui.refresh();
      return;
    } else if (c.kind === 'rail' || c.kind === 'fascia') {
      // a glass railing: along the edge of a floor slab nearest the finger, its free stretch; a fascia: on its face
      const fc = c.kind === 'fascia' ? (FASCIA_COLOURS[app.settings.fasciaCol] ? app.settings.fasciaCol : 'ral7016') : null;
      const R = findRail(app, p, fc);
      c.rail = R; c.free = undefined; c.snap = null; v.live = null; v.hl = null; v.liveBed = null;
      v.liveRail = R ? { rec: R.rec, ok: !R.why } : null; v.dirty = true;
      if (R) app.ui.showMeasure(R.why ? R.why : fc ? `Кант ${(R.len / 1000).toFixed(2).replace('.', ',')} м` : `Ограждение ${(R.len / 1000).toFixed(2).replace('.', ',')} м, высота 1,1 м`); else app.ui.hideMeasure();
      app.ui.refresh();
      return;
    } else if (c.kind === 'window' || c.kind === 'door') {
      // a window / a door: into the opening under the finger, made to its size
      if (!c.openings) { c.openings = [...findOpenings(app), ...(c.kind === 'window' ? findCorners(app) : [])]; c.rejects = [...bayRejects]; }
      c.lastP = p ? [p.x, p.z] : c.lastP;
      // (the finger on the floor of a recess under a slab, away from an opening's plane: the glass across the recess at that depth)
      let o = openingAt(c.openings, p, scr, fing);
      // (or the glass across a recess the finger looks through — its point hit on the wall behind; a valid one before a refused corner)
      { let R = recessAt(app, p);
        if (!R?.ok && p) { const T = this._thru && this._thru.p.distanceTo(p) < MM(50) ? this._thru.R : recessThrough(app, p, app.camera.position); this._thru = { p: p.clone(), R: T }; if (T) R = T; }
        if (R && (!o || ((R.ok || !o.ok) && Math.abs((p.x - o.x) * Math.sin(o.yaw) + (p.z - o.z) * Math.cos(o.yaw)) > MM(300)))) o = R; }
      const door = c.kind === 'door', key = door ? app.settings.doorKey || 'door1' : app.settings.windowKey || 'pvc2';
      // (a straight window / a door into a corner opening: into one side of it — the side under the finger; not where the corner is glazed)
      if (o?.corner && (door || key !== 'corner') && !app.objects.all('window').some((w) => w.corner && Math.hypot(w.corner.O[0] - o.O[0], w.corner.O[1] - o.O[1]) < MM(300))) o = (p && cornerLeg(o, p)) || o;
      c.win = o; c.free = undefined; c.snap = null;
      v.live = null; v.liveBed = null; v.liveWin = null; v.hl = null;
      if (o) {
        const taken = app.objects.all('window').some((w) => Math.hypot(w.x - o.x, w.z - o.z) < MM(150) && Math.abs(w.y - o.y0) < MM(150))
          || (!!o.leg && app.objects.all('window').some((w) => w.corner && Math.hypot(w.corner.O[0] - o.of.O[0], w.corner.O[1] - o.of.O[1]) < MM(300)))
          || (!!o.leg && app.objects.all('window').some((w) => w.cO && Math.hypot(w.cO[0] - o.cO[0], w.cO[1] - o.cO[1]) < MM(50) && w.joint && Math.abs(Math.atan2(Math.sin(w.yaw - o.yaw), Math.cos(w.yaw - o.yaw))) < 0.3))
          || (o.corner && app.objects.all('window').some((w) => !w.corner && Math.abs(w.y - o.y0) < MM(150) && [[o.dA, o.wA], [o.dB, o.wB]].some(([d, wd]) => { const s = (w.x - o.O[0]) * d[0] + (w.z - o.O[1]) * d[1], q = Math.abs((w.x - o.O[0]) * d[1] - (w.z - o.O[1]) * d[0]); return s > 0 && s < MM(wd) && q < MM(400); })));
        // (the other side of the corner taken: one system in a corner — a common connector joins only frames of one system (the realist))
        const sysOf = (k) => isDoor(k) ? 'door' : WINDOWS[k]?.mat, mate = o.leg && app.objects.all('window').find((w) => w.cO && Math.hypot(w.cO[0] - o.cO[0], w.cO[1] - o.cO[1]) < MM(50));
        o.conn = !!o.leg && !mate;
        o.why2 = taken ? 'В этом проёме уже стоит окно или дверь' : mate && sysOf(mate.key) !== sysOf(key) ? 'В углу — одна система: с другой стороны угла уже стоит другое (обе стороны — ПВХ или обе — алюминий)' : !o.ok ? o.why
          : o.corner && key !== 'corner' && !door ? 'Это угловой проём (без стойки в углу) — для него «Угловое остекление»'
          : o.corner && door ? 'Это угловой проём — дверь ставят в обычный проём'
          : !o.corner && key === 'corner' ? 'Угловое остекление — в угловой проём: оставьте угол дома открытым до перекрытия (обе стены не доходят до угла)'
          : o.recess && !door && !['floor', 'portal', 'corner'].includes(key) ? 'Для ниши — витраж в пол или портал (створки ПВХ так велики не бывают)'
          : key === 'floor' && !o.floor ? 'Витраж в пол — в проём до пола; здесь снизу кладка (под обычное окно)'
          : door ? (o.floor ? doorFits(key, o.w, o.h) : 'Под дверь нужен проём до пола — здесь снизу кладка (это проём под окно)') : windowFits(key, o.w, o.h);
        const corner = o.corner ? { O: o.O, dA: o.dA, dB: o.dB, wA: o.wA, wB: o.wB, floor: o.floor, ...(o.frame ? { frame: true } : {}) } : undefined;
        if (!o.why2) v.liveWin = { key, w: o.w, h: o.h, t: o.t, x: o.x, y: o.y0, z: o.z, yaw: o.yaw, corner, ...(o.joint ? { joint: o.joint, conn: o.conn, low: !!(o.floor && WINDOWS[key]?.sill) } : {}), ...(o.jamb ? { slide: true, low: !!(o.floor && WINDOWS[key]?.sill) } : {}), ...(o.recess ? { recess: true } : {}), ...(o.cols && !o.corner ? { frame: true } : {}), ...(door ? {} : { col: app.settings.winCol || (key === 'corner' || key === 'floor' ? 'anth' : 'white') }) };
        else v.hl = { p: [o.x, (o.y0 + o.y1) / 2, o.z], q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw).toArray(), s: [o.w * S, o.y1 - o.y0, o.t * S], ok: false };
      }
      v.dirty = true;
      app.ui.refresh();
      return;
    } else if (c.kind === 'upstand') {
      // the formwork of a terrace's upstand: on the free edges of the cast slab under the finger
      const sl = app.objects.all('belt').filter((b) => isSlab(b) && b.fill > 0.9 && beltContains(b, p.x, p.z) && p.y > b.top + b.H - MM(300)).sort((a, b) => b.top - a.top)[0];
      const U = sl ? findUpstand(app, sl, { H: app.settings.upstandH || 600 }) : null, exists = !!sl && app.objects.all('belt').some((q) => q.kind === 'upstand' && q.slab === sl.id);
      c.belt = U?.rec ? { rec: U.rec, exists, n: U.n } : null; c.why = U?.why; c.free = undefined; c.snap = null;
      v.live = null; v.hl = null; v.liveBed = null;
      v.liveBelt = c.belt && !exists ? c.belt.rec : null; v.dirty = true;
      app.ui.refresh();
      return;
    } else if (c.kind === 'slab') {
      // the formwork of a floor slab: over the whole house under the finger
      const B = this._slabAt(p, scr, fing);
      c.belt = B; c.free = undefined; c.snap = null;
      v.live = null; v.hl = null; v.liveBed = null;
      v.liveBelt = B && !B.exists ? B.rec : null; v.dirty = true;
      app.ui.refresh();
      return;
    } else if (c.kind === 'ucage') {
      // the cage: over a run of U-blocks, shown as the run lit up — or into a ring beam's formwork
      // (a ring beam's formwork under the finger first: the U-blocks of a lintel courses
      // below may be near it on the screen)
      c.beltCage = app.objects.all('belt').find((b) => !b.stripped && !isPoolBelt(b) && beltContains(b, p.x, p.z) && p.y > b.top - 0.003 && p.y < b.top + b.H + MM(60)) || null;   // (in its formwork — not the walls standing on a slab)
      const R = c.beltCage ? null : uRun(app, p, scr, fing);
      c.cage = R; c.free = undefined; c.snap = null;
      v.live = null; v.hlMany = null;
      const bc = c.beltCage;
      if (R) {
        const b = R.pick, mid = (R.s0 + R.s1) / 2, L = R.s1 - R.s0;
        v.hl = { p: [b.x + b.ux * mid, (b.bot + b.top) / 2, b.z + b.uz * mid], q: b.u.q, s: [L, b.top - b.bot, b.hw * 2], ok: !R.has };
      } else if (bc) {
        // the formwork lit up, side by side (a ring beam: each of its runs), green — it goes in
        v.hl = null;
        const ok = !app.objects.all('cage').some((r) => r.beltId === bc.id), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-bc.u[1], bc.u[0])).toArray();
        const box = (s, t, ls, lt, H) => { const [x, z] = toWorld(bc, s, t); return { p: [x, bc.top + H / 2, z], q, s: [ls, H, lt], ok }; };
        v.hlMany = isSlab(bc) || !bc.segs?.length ? [box(bc.ni * bc.c / 2, bc.nj * bc.c / 2, bc.ni * bc.c, bc.nj * bc.c, isSlab(bc) ? MM(40) : bc.H)]
          : bc.segs.map(([a0, a1, l, h, par]) => (par ? box((a0 + a1) / 2, l, a1 - a0, h * 2, bc.H) : box(l, (a0 + a1) / 2, h * 2, a1 - a0, bc.H)));
      } else v.hl = null;
      // the cage itself, where it would lie (in the formwork / the U-blocks); none: under the finger
      const key = R ? 'u' + R.run.map((b) => b.u.id).join(',') : bc ? 'b' + bc.id : 'f' + p.x.toFixed(3) + ',' + p.z.toFixed(3);
      if (c.cageKey !== key) {
        c.cageKey = key;
        let bars = null;
        try { bars = R ? cageRec(R, app).bars : bc ? (isSlab(bc) ? slabCage(bc, app.objects).bars : beltCage(bc).bars) : null; } catch { bars = null; }
        if (!bars) {
          // a cage 1,2 m long in the hand, across the screen
          const cam = app.camera.position, dx = p.x - cam.x, dz = p.z - cam.z, l = Math.hypot(dx, dz) || 1, ux = -dz / l, uz = dx / l, L = MM(1200), W = MM(300), cc = MM(50);
          const fake = { o: [p.x - ux * L / 2 + uz * W / 2, p.z - uz * L / 2 - ux * W / 2], u: [ux, uz], c: cc, ni: Math.round(L / cc), nj: Math.round(W / cc), top: p.y + MM(60), H: MM(250), segs: [[0, L, W / 2, W / 2, 1]] };
          fake.mask = rle(new Uint8Array(fake.ni * fake.nj).fill(1));
          bars = beltCage(fake).bars;
        }
        app.rebarView.live = { rods: bars }; app.rebarView.dirty = true;
      }
      v.liveBed = null; v.dirty = true; app.ui.refresh();
      return;
    } else if (c.kind !== 'block') free = placeUnit(app, c.kind === 'cinder' ? 'cinder' : 'brick', p, scr, fing, turn, { yaw: ref, half });
    else {
      // the next place of a block wall drawn with «Линия», else free: beside / on / on the ground
      snap = half ? null : this._snapTo(e, p);   // (a half: not a place of a drawn wall)
      if (!snap) free = placeUnit(app, 'block', p, scr, fing, turn, { yaw: ref, half });
    }
    if (c.kind !== 'block' || free) {
      const f = free;
      if (f && f.post != null) c.post = f.post;
      c.free = f; c.snap = null;
      if (f) {
        const lift = f.p.clone(); lift.y += MM(25);
        v.live = { type: 'unit', kind: f.kind, ...this._face(f.kind), row: 0, i: 0, s: f.s.toArray(), p: lift.toArray(), q: f.q.toArray(), ...(f.kind === 'lintel' ? { lintel: true } : {}), ...(f.post != null ? { post: f.post } : {}) };
        v.hl = { p: f.p.toArray(), q: f.q.toArray(), s: f.s.toArray(), ok: f.ok };
      } else { v.live = null; v.hl = null; }
      v.liveBed = null; v.dirty = true;
      app.ui.refresh();
      return;
    }
    c.free = undefined;
    const was = c.snap && `${c.snap.w.id}:${c.snap.sl.s0}`;
    c.snap = snap;
    if (snap) {
      const { w, r, sl, pose } = snap, u = this._unitFor(w, r, sl, pose);
      const lift = pose.p.clone(); lift.y += MM(25);
      v.live = { ...u, p: lift.toArray(), q: pose.q.toArray() };
      v.hl = { p: pose.p.toArray(), q: pose.q.toArray(), s: pose.s.toArray(), ok: true };
      // the mortar it will be set in
      const parts = this._bedFor(w, r, sl);
      v.liveBed = parts.length ? { wall: w.id, row: r, s0: parts[0][0], s1: parts.at(-1)[1] } : null;
      if (was !== `${w.id}:${sl.s0}`) { this.lastWall = w.id; this._focus(w); }
    } else {
      // in the hand: under the finger, above the ground
      const k = KINDS[c.kind], yaw = c.pallet ? (() => { const ax = axis(c.pallet); return Math.atan2(-ax.uz, ax.ux); })() : app.rig?.yaw || 0;
      const s = new THREE.Vector3(k.L * S, k.H * S, (k.nb ? k.W : k.T) * S);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).toArray();
      v.live = { type: 'unit', kind: c.kind, ...this._face(c.kind), row: 0, i: 0, s: s.toArray(), p: [p.x, p.y + MM(350), p.z], q };
      // nothing to set it on here: the spot under the finger in red
      const g = app.terrain.inside(p.x, p.z) ? Math.max(p.y, app.terrain.heightAt(p.x, p.z)) : p.y;
      v.hl = { p: [p.x, g + s.y / 2, p.z], q, s: s.toArray(), ok: false };
      v.liveBed = null;
    }
    v.dirty = true;
    app.ui.refresh();
  }

  // the mortar under a place: on the masonry below it (a lintel: its two bearings)
  _bedFor(w, r, sl) {
    const app = this.app, opens = app.objects.all('opening').filter((o) => o.wall === w.id);
    return beddable(w, r, app.objects.all('wall'), opens).map(([a, b]) => [Math.max(a, sl.s0), Math.min(b, sl.s1)]).filter(([a, b]) => b - a > 10);
  }

  // the wall the tray serves: the one being worked on, else the first one not finished
  // (of the material chosen)
  _trayWall() {
    const walls = this.app.objects.all('wall').filter((w) => w.kind === this.kind);
    const open = walls.filter((w) => { const st = wallState(w, this.app.objects); return st.cur < st.n; });
    return open.find((w) => w.id === this.lastWall) || open[0] || null;
  }
  palletLeft(w) { return palletStock(w, wallState(w, this.app.objects)).on; }
  _noWall() {
    const n = KINDS[this.kind].name;
    return this.app.objects.all('wall').some((w) => w.kind === this.kind) ? `Стены «${n}» выложены до верха`
      : `Стены из материала «${n}» нет: «Линия» → «${n}» → проведите стену (или выберите материал своей стены)`;
  }

  // the tray: shown while laying, labelled with the material
  syncTray() {
    if (!this.tray) return;
    // «Колонны и сваи»: the tray holds the formwork / the cage of the section chosen
    if (this.app.tool === 'column') {
      const L = this.col.stage, round = this.col.spec.round;
      if (this.delBtn) this.delBtn.hidden = true;
      if (this.rowBtn) this.rowBtn.hidden = true;
      if (this.turnBtn) this.turnBtn.hidden = true;
      if (this.cordBtn) this.cordBtn.hidden = true;
      this.tray.hidden = L !== 'form' && L !== 'cage';
      this.tray.classList.remove('brick', 'cinder');
      this.tray.classList.toggle('col-form', L === 'form'); this.tray.classList.toggle('col-cage', L === 'cage'); this.tray.classList.toggle('col-round', !!round);
      const lab = document.getElementById('wall-tray-label'), sm = this.tray.querySelector('small');
      if (lab) lab.textContent = L === 'cage' ? 'Каркас' : 'Опалубка';
      if (sm) sm.textContent = L === 'cage' ? 'тяните в опалубку' : 'тяните на место';
      this.tray.title = '';
      return;
    }
    this.tray.classList.remove('col-form', 'col-cage', 'col-round', 'fence-rail');
    const pathOn = this.app.tool === 'wall' && this.mode === 'lay' && this.kind === 'land' && this.land.what === 'path', pw = this.land.pw;
    const lawnOn = this.app.tool === 'wall' && this.mode === 'lay' && this.kind === 'land' && this.land.what === 'lawn' && this.land.lw.L === 'area';
    if (this.cordBtn) { this.cordBtn.hidden = !((this.app.tool === 'wall' && this.mode === 'lay' && this.kind === 'fence' && this.fence.L === 'line') || (pathOn && pw.L === 'set') || lawnOn); this.cordBtn.classList.toggle('active', lawnOn ? !!this.land.lw.cord : pathOn ? !!pw.cord : !!this.fence.cord); }
    // «Дорожка → Бордюр»: the tray holds a kerb, «Ряд» lays them along a side
    if (pathOn) {
      this.tray.hidden = pw.L !== 'kerb';
      if (this.rowBtn) { this.rowBtn.hidden = pw.L !== 'kerb'; this.rowBtn.classList.toggle('active', !!pw.row); }
      if (this.turnBtn) this.turnBtn.hidden = true;
      this.tray.classList.remove('brick', 'cinder', 'fence-rail'); this.tray.classList.add('cinder');
      const lab = document.getElementById('wall-tray-label'), sm = this.tray.querySelector('small');
      if (lab) lab.textContent = 'Бордюр';
      if (sm) sm.textContent = 'тяните к краю';
      this.tray.title = '';
      return;
    }
    // «Забор → Прожилины»: the tray holds a rail (a profile pipe)
    if (this.app.tool === 'wall' && this.mode === 'lay' && this.kind === 'fence') {
      if (this.rowBtn) this.rowBtn.hidden = true;
      if (this.turnBtn) this.turnBtn.hidden = true;
      this.tray.hidden = this.fence.L !== 'rails';
      this.tray.classList.remove('brick', 'cinder'); this.tray.classList.add('fence-rail');
      const lab = document.getElementById('wall-tray-label'), sm = this.tray.querySelector('small');
      if (lab) lab.textContent = 'Прожилина';
      if (sm) sm.textContent = 'тяните на столбы';
      this.tray.title = '';
      if (this.delBtn) { this.delBtn.hidden = false; this.delBtn.classList.toggle('active', this.mode === 'delete'); }
      return;
    }
    { const sm = this.tray.querySelector('small'); if (sm && sm.textContent !== 'тяните на стену') sm.textContent = 'тяните на стену'; }
    const on = this.app.tool === 'wall' && this.mode === 'lay';
    if (this.delBtn) { this.delBtn.hidden = !(this.app.tool === 'wall' && (this.mode === 'lay' || this.mode === 'delete')); this.delBtn.classList.toggle('active', this.mode === 'delete'); }
    this.tray.hidden = !on || this.kind === 'pool' || this.kind === 'land' || this.kind === 'ext' || this.kind === 'column';
    if (this.rowBtn) { this.rowBtn.hidden = !(on && (this.kind === 'block' || this.kind === 'brick' || this.kind === 'cinder')); this.rowBtn.classList.toggle('active', !!this.rowMode); }
    if (this.turnBtn) { this.turnBtn.hidden = !(on && ['block', 'brick', 'cinder', 'ublock'].includes(this.kind)); this.turnBtn.classList.toggle('active', !!this.app.settings.wallTurn); }
    if (!on) return;
    const kind = this.kind;
    this.tray.classList.toggle('brick', kind !== 'block' && kind !== 'cinder');
    this.tray.classList.toggle('cinder', kind === 'cinder');
    const lab = document.getElementById('wall-tray-label');
    const NAMES = { dpc: 'Гидроизоляция', studs: 'Шпильки', lform: 'Опалубка перемычки', blind: 'Отмостка', block: 'Газоблок', brick: 'Кирпич', cinder: 'Шлакоблок', lintel: 'Перемычка', ublock: 'U-блок', prop: 'Подпорка', ucage: 'Каркас', belt: 'Опалубка пояса', slab: 'Перекрытие', upstand: 'Парапет', window: 'Окно', door: 'Дверь', rail: 'Ограждение', fascia: 'Кант', roof: 'Кровля', facade: 'Фасад', proof: 'Скатная крыша', rwin: 'Окно в крышу' };
    if (lab && kind === 'proof') { lab.textContent = { plate: 'Мауэрлат', joists: 'Лаги', ridge: 'Прогон', cover: { metal: 'Лист', seam: 'Панель', shingle: 'Черепица' }[this.app.settings.proofCover || 'metal'], trim: 'Конёк', gutter: 'Водосток' }[this.app.settings.proofStage || 'plate'] || 'Крыша'; return; }
    if (lab && kind === 'blind') { lab.textContent = this.app.settings.blindLayer === 'drain' ? 'Лоток' : 'Опалубка'; return; }
    if (lab && kind === 'facade') { lab.textContent = { eps: 'Лист ППС', glue: 'Клей', mesh: 'Рулон сетки', emb: 'Шпатель', pl: 'Штукатурка', fl: 'Тёрка', pan: 'Панель', br: 'Кронштейн', mw: 'Плита минваты', mb: 'Рулон мембраны', rl: 'Направляющая', vp: 'Панель НВФ' }[this.app.settings.facLayer || 'eps']; return; }
    if (lab && kind === 'roof') { lab.textContent = { vap: 'Рулон пароизоляции', xps: 'Лист XPS', wedge: 'Клиновидная плита', mem: 'Рулон мембраны', cop: 'Отлив 2 м', grav: 'Гравий' }[this.app.settings.roofLayer || 'vap']; return; }
    if (lab) lab.textContent = this.app.settings.wallHalf && (kind === 'block' || kind === 'brick' || kind === 'cinder') ? (kind === 'block' ? '½ блока' : kind === 'cinder' ? '½ шлакоблока' : '½ кирпича') : NAMES[kind] || 'Блок';
    const w = this._trayWall(), left = w ? this.palletLeft(w) : 0;
    this.tray.title = w ? `На поддоне: ${left}` : '';
  }

  // a window / a door set in (fitJob.js): on two wedges, brought in from outside, the level on
  // it, anchors drilled through the jambs into the wall, the gap foamed round it
  _fitWindow(r, save) {
    const app = this.app, steps = [], parts = [], S1 = 1 / 1000 / MODEL_SCALE;
    const g = r.corner ? buildCorner(r.corner, r.h, r.col || 'anth') : (isDoor(r.key) ? buildDoor(r.key, r.w, r.h, r.t, r.col || 'white') : buildWindow(r.key, r.w, r.h, r.t, r.col || 'white', { recess: r.recess, frame: r.frame, joint: r.joint, conn: r.conn, floor: r.low, slide: r.slide }));
    const holder = new THREE.Group(); holder.add(g); parts.push(holder);
    if (r.corner) {
      const c = r.corner; g.matrixAutoUpdate = false;
      g.matrix.makeBasis(new THREE.Vector3(c.dA[0] * S1, 0, c.dA[1] * S1), new THREE.Vector3(0, S1, 0), new THREE.Vector3(c.dB[0] * S1, 0, c.dB[1] * S1)).setPosition(c.O[0], r.y, c.O[1]);
      const out = new THREE.Vector3(-c.dB[0] - c.dA[0], 0, -c.dB[1] - c.dA[1]).normalize();
      steps.push([0.7, (u) => { holder.visible = true; holder.position.copy(out).multiplyScalar(MM(400) * (1 - u * u * (3 - 2 * u))); }]);
      new FitJob(app, { steps, parts, commit: save });
      return;
    }
    g.position.set(r.x, r.y, r.z); g.rotation.set(0, r.yaw, 0); g.updateMatrixWorld();
    const L = (x, y, z) => new THREE.Vector3(x * S1, y * S1, z * S1).applyMatrix4(g.matrixWorld);
    const ax = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), r.yaw), nz = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), r.yaw);
    // the wedges under the frame's bottom corners
    for (const x of [-r.w / 2 + 120, r.w / 2 - 120]) {
      const wd = new THREE.Mesh(new THREE.BoxGeometry(MM(80), MM(12), MM(r.t * 0.8)), new THREE.MeshStandardMaterial({ color: 0x3d6fb3, roughness: 0.6 }));
      wd.position.copy(L(x, -6, 0)); wd.rotation.y = r.yaw; wd.visible = false; parts.push(wd);
      steps.push([0.15, () => { wd.visible = true; }]);
    }
    steps.push([0.65, (u) => { holder.visible = true; holder.position.copy(nz).multiplyScalar(MM(450) * (1 - u * u * (3 - 2 * u))); if (u >= 1) app.sfx?.play?.(/door|gar|portal/.test(r.key || '') ? 'door' : 'glass'); }]);
    steps.push([0.45, () => app.handTools.set('level', L(0, r.h + 2, 0), new THREE.Vector3(0, 1, 0), nz, 0)]);
    // the anchors through the jambs: from inside the frame into the reveals
    for (const [sx, y] of [[-1, 0.25], [-1, 0.75], [1, 0.25], [1, 0.75]]) {
      const p = L(sx * (r.w / 2 - 35), r.h * y, 0), n = ax.clone().multiplyScalar(-sx), an = at(part('anchor'), p, n);
      parts.push(an);
      steps.push(drill(app, p, n, 0.3, 120, null, 'drill'), [0.08, () => { an.userData.obj.visible = true; }]);
    }
    // the foam round it (up one side, over the top, down the other): a bead growing out of the gun
    const pts = [L(-r.w / 2 - 8, 0, 0), L(-r.w / 2 - 8, r.h + 8, 0), L(r.w / 2 + 8, r.h + 8, 0), L(r.w / 2 + 8, 0, 0)];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.02), tube = new THREE.TubeGeometry(curve, 120, MM(14), 6, false);
    const foam = new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ color: 0xe3c56a, roughness: 0.9 })); foam.geometry.setDrawRange(0, 0); parts.push(foam);
    const total = tube.index ? tube.index.count : tube.attributes.position.count;
    steps.push([0, () => app.sfx?.play?.('foam')]);
    steps.push([1.3, (u) => { foam.geometry.setDrawRange(0, Math.floor(total * u / 6) * 6); app.handTools.set('foam', curve.getPoint(Math.min(1, u)).addScaledVector(nz, MM(30)), nz, ax, 0); }]);
    new FitJob(app, { steps, parts, commit: save });
  }

  _carryCancel() {
    const v = this.app.wallView;
    if (this.carry?.kind === 'ucage') { this.app.rebarView.live = null; this.app.rebarView.dirty = true; }
    this.carry = null; v.live = null; v.liveBed = null; v.hl = null; v.hlMany = null; v.liveBelt = null; v.liveWin = null; v.liveRail = null; v.dirty = true; this.roof._live(null); this.facade._live(null); this.proof._live(null); this.rwin._live(null); this.blind._live(null);
    this.app.ui.refresh();
  }

  _carryDrop() {
    const app = this.app, snap = this.carry.snap, free = this.carry.free, ck = this.carry.kind, cage = this.carry.cage, belt = this.carry.belt, bc = this.carry.beltCage, win = this.carry.win, lf = this.carry.lform, sb = this.carry.studBelt;
    const railR = this.carry.rail, rejects = this.carry.rejects, lastP = this.carry.lastP;
    this._carryCancel();
    if (ck === 'studs') {
      if (!sb) { app.ui.toast('Шпильки — в армопояс: поднесите их к опалубке пояса на верху стен'); return; }
      if (sb.studs?.length) { app.ui.toast('В этом поясе шпильки уже стоят'); return; }
      if (sb.fill >= 0.95 && uStrength(sb, app.clock) > 0.25) { app.ui.toast('Бетон уже схватился — шпильки ставят в каркас до заливки или в свежий бетон'); return; }
      const st = beltStuds(sb);
      app.sfx?.seq?.(['metal_hit','metal_hit','metal_hit']); app.journal.act('belt-studs', {}, app.clock, () => app.objects.update(sb.id, { studs: st }));
      app.ui.toast(`Шпильки М12 под мауэрлат: ${st.length} шт. по оси стен — через ≤ 1 м и по 300 мм от углов, загнутым концом в бетон, 200 мм над поясом (мауэрлат 150 + шайба и гайка)`);
      return;
    }
    if (ck === 'lform') {
      if (!lf) { app.ui.toast('Опалубку перемычки — к проёму: промежутку 300…6000 мм между блоками одного ряда'); return; }
      if (!lf.ok) { app.ui.toast(lformWhy(lf)); return; }
      app.sfx?.seq?.(['plank','hammer_nail','hammer_nail','hammer_nail']); app.journal.act('lintel-form', {}, app.clock, () => app.objects.add(lf.rec));
      app.ui.toast(`Опалубка перемычки над проёмом ${lf.gapMm} мм: днище на стойках, доски по бокам, длина ${lf.lenMm} мм (опора по 250 мм), высота ${lf.hMm} мм — теперь «Каркас», потом бетон`);
      return;
    }
    if (ck === 'belt') {
      if (!belt) { app.ui.toast('Опалубку пояса — на верх стены: коснитесь верхнего ряда кладки'); return; }
      if (belt.exists) { app.ui.toast('На этих стенах опалубка пояса уже стоит'); return; }
      app.sfx?.seq?.(['plank','hammer_nail','hammer_nail','plank','hammer_nail','hammer_nail']); app.journal.act('belt-form', {}, app.clock, () => app.objects.add(belt.rec));
      app.ui.hideMeasure();
      const sp = belt.rec.spans || [], deep = sp.filter((q) => q[4] > 0);
      app.ui.toast(`Опалубка пояса: доски по обе стороны стен, ${belt.lenM.toFixed(1).replace('.', ',')} м стен, высота пояса 250 мм${sp.length ? `; над пролётами (${sp.length}) — днище на стойках до плиты${deep.length ? `, ригель до ${Math.max(...deep.map((q) => q[4])) + 250} мм высотой` : ''}` : ''} — теперь каркас («Каркас»), потом бетон${belt.long ? `. Пролёт ${(belt.long / 1000).toFixed(1).replace('.', ',')} м не перекрыт — нужен промежуточный столб` : ''}`);
      return;
    }
    if (ck === 'fascia') {
      const R = railR; app.ui.hideMeasure();
      if (!R) { app.ui.toast('Кант — на торец залитого перекрытия: поднесите к его краю'); return; }
      if (R.why) { app.ui.toast(R.why); return; }
      app.sfx?.seq?.(['drill', 'screwdriver', 'sheet', 'screwdriver']); app.journal.act('fascia', {}, app.clock, () => app.objects.add(R.rec));
      const hh = Math.round(R.rec.h / MM(1)) + FASCIA.below + FASCIA.over;
      app.ui.toast(LANG === 'en' ? `Slab fascia ${(R.len / 1000).toFixed(2)} m: composite panels 4 mm, mineral core A2, over mineral wool ${FASCIA.wool} mm on an aluminium subframe (brackets every ${FASCIA.bracket} mm), ${hh} mm high, ${FASCIA.air} mm air gap, open joints ${FASCIA.joint} mm`
        : `Кант перекрытия ${(R.len / 1000).toFixed(2).replace('.', ',')} м: композитные кассеты 4 мм с минеральным сердечником A2 по минвате ${FASCIA.wool} мм на алюминиевой подсистеме (кронштейны через ${FASCIA.bracket} мм), высота ${hh} мм, зазор ${FASCIA.air} мм, открытые швы ${FASCIA.joint} мм`);
      return;
    }
    if (ck === 'rail') {
      const R = railR; app.ui.hideMeasure();
      if (!R) { app.ui.toast('Стеклянное ограждение — на край залитого перекрытия: балкон, консоль, проём лестницы или второго света'); return; }
      if (R.why) { app.ui.toast(R.why); return; }
      app.sfx?.seq?.(['glass','screwdriver']); app.journal.act('rail', {}, app.clock, () => app.objects.add(R.rec));
      app.ui.toast(`Стеклянное ограждение ${(R.len / 1000).toFixed(2).replace('.', ',')} м: профиль-основание на анкерах в 50 мм от края, триплекс 10+10 мм на клиньях, высота ${RAIL.H} мм, поручень из нержавейки`);
      return;
    }
    if (['roof', 'facade', 'blind', 'proof', 'rwin'].includes(ck)) { this.works[ck].carryDrop(); return; }
    if (ck === 'window' || ck === 'door') {
      const o = win, door = ck === 'door', key = door ? app.settings.doorKey || 'door1' : app.settings.windowKey || 'pvc2';
      // (columns near that were not taken: why — the nearest pair to where the finger was, within 6 m)
      if (!o && rejects?.length && lastP) { const [px, pz] = lastP, r = rejects.map((q) => [Math.hypot(q.x - px, q.z - pz), q]).sort((a, b) => a[0] - b[0])[0];
        if (r && r[0] < MM(6000)) { app.ui.toast((LANG === 'en' ? 'A window does not go between these columns: ' : 'Между колоннами окно не встаёт: ') + r[1].why); return; } }
      if (!o) { app.ui.toast(door ? 'Дверь — в проём до пола: оставьте его в кладке (перемычка или перекрытие сверху) и поднесите дверь к нему' : 'Окно — в проём: в кладке (перемычка или перекрытие сверху), между колоннами под плитой или в нишу под плитой — поднесите окно к нему'); return; }
      if (o.why2) { app.ui.toast(o.why2); return; }
      const corner = o.corner ? { O: o.O, dA: o.dA.map((v) => +v.toFixed(6)), dB: o.dB.map((v) => +v.toFixed(6)), wA: o.wA, wB: o.wB, floor: o.floor, ...(o.frame ? { frame: true } : {}) } : undefined;
      const wrec = { type: 'window', key, ...(door ? {} : { col: app.settings.winCol || (key === 'corner' || key === 'floor' ? 'anth' : 'white') }), ...(corner ? { corner } : {}), ...(o.recess ? { recess: true } : {}), ...(o.cols && !o.corner ? { frame: true } : {}), ...(o.joint ? { joint: o.joint, cO: o.cO.map((v) => +v.toFixed(6)), ...(o.conn ? { conn: true } : {}), ...(o.floor && WINDOWS[key]?.sill ? { low: true } : {}) } : {}), ...(o.jamb ? { slide: true, ...(o.floor && WINDOWS[key]?.sill ? { low: true } : {}) } : {}), w: o.w, h: o.h, t: o.t, x: +o.x.toFixed(6), y: +o.y0.toFixed(6), z: +o.z.toFixed(6), yaw: +o.yaw.toFixed(5) };
      this._fitWindow(wrec, () => app.journal.act(door ? 'door' : 'window', {}, app.clock, () => app.objects.add(wrec)));
      if (corner) { app.ui.toast(`Угловое остекление ${o.wA} + ${o.wB} × ${o.h} мм: рамы только у кладки, по полу и по плите; в углу стеклопакеты стык в стык на чёрном структурном силиконе, без стойки — угол держит плита`); return; }
      if (key === 'floor') { app.ui.toast(`Витраж в пол ${o.w} × ${o.h} мм: рама утоплена в пол на 40 мм под стяжку, порог с водоотводом, стекло — закалённый триплекс`); return; }
      app.ui.toast(door && DOORS[key].garage ? `${DOORS[key].name}: ${o.w} × ${o.h} мм — ${{ sectional: 'панели 40 мм на направляющих изнутри, торсионный вал с пружинами над проёмом, уплотнители', roller: 'короб над проёмом, шины по бокам, ламели 77 мм, нижняя планка с замком', swing: 'стальная рама в проёме, две створки из доски на ригелях с раскосами, полосовые петли, засов и проушины под замок' }[DOORS[key].garage]}` : door ? `${DOORS[key].name}: ${o.w} × ${o.h} мм — коробка на пене с зазором 15 мм, полотно на ${DOORS[key].entrance ? 'трёх петлях, порог' : 'двух петлях'}, наличники` : `${WINDOWS[key].name}: ${o.w} × ${o.h} мм — рама с зазором 18 мм на пене, снаружи лента и ${WINDOWS[key].sill ? 'отлив, внутри подоконник' : 'пароизоляция внутри'}`);
      return;
    }
    if (ck === 'upstand') {
      if (!belt) { app.ui.toast(this.carry?.why || 'Парапет — по краю залитого перекрытия: коснитесь плиты'); return; }
      if (belt.exists) { app.ui.toast('Здесь опалубка парапета уже стоит'); return; }
      app.sfx?.seq?.(['plank', 'plank', 'hammer_nail', 'hammer_nail']); app.journal.act('upstand-form', {}, app.clock, () => app.objects.add(belt.rec));
      app.ui.toast(`Опалубка парапета ${UPSTAND.w} × ${UPSTAND.H} мм по свободному краю плиты — на выпусках из плиты; дальше каркас и бетон`);
      return;
    }
    if (ck === 'slab') {
      if (!belt) { app.ui.toast('Перекрытие — на верх стен, армопояс или залитые колонны и сваи (от трёх, верх на одной отметке): коснитесь верха стены или колонны'); return; }
      if (belt.exists) { app.ui.toast(belt.why || 'Здесь опалубка перекрытия уже стоит'); return; }
      if (belt.replace) {
        // (the overhang of a slab's formwork changed — on the side touched, or all round: the record replaced in one step of the journal)
        const old = app.objects.get(belt.replace);
        app.sfx?.seq?.(['plank', 'plank', 'hammer_nail']); app.journal.act('slab-form', {}, app.clock, () => { if (old) app.objects.remove(old.id); app.objects.add(belt.rec); });
        app.ui.toast(`Свес перекрытия изменён: ${belt.area.toFixed(1).replace('.', ',')} м², ${cantText(belt.rec)}`);
        return;
      }
      app.sfx?.seq?.(['pipe','pipe','plank','plank','hammer_nail']); app.journal.act('slab-form', {}, app.clock, () => app.objects.add(belt.rec));
      app.ui.toast(`Опалубка перекрытия${belt.rec.piles ? ` на ${belt.rec.piles} колоннах/сваях` : ''}: ${belt.area.toFixed(1).replace('.', ',')} м², ${cantText(belt.rec)}; фанера на балках и стойках, по краю доски, толщина плиты ${Math.round(belt.rec.H / MM(1))} мм — теперь каркас («Каркас»), потом бетон шлангом`);
      return;
    }
    if (ck === 'ucage' && !cage && bc) {
      const sl = isSlab(bc);
      if (app.objects.all('cage').some((r) => r.beltId === bc.id)) { app.ui.toast('В этой опалубке каркас уже есть'); return; }
      if (bc.fill > 0.05) { app.ui.toast(sl ? 'Перекрытие уже залито — арматуру кладут до бетона' : 'Пояс уже залит — каркас кладут до бетона'); return; }
      if (sl) {
        const rec = slabCage(bc, app.objects);
        app.sfx?.seq?.(['rebar','rebar','wire','wire']); app.journal.act('slab-cage', {}, app.clock, () => app.objects.add(rec));
        app.ui.toast(`Арматура перекрытия: две сетки Ø${SLAB.bar} с шагом ${SLAB.step} мм в обе стороны, нижняя на стульчиках (защитный слой ${SLAB.cover} мм), верхняя на «лягушках»${bc.cant ? `; над консолью — дополнительные верхние прутки Ø${SLAB.cantBar}: консоль работает на растяжение по верху` : ''} — теперь бетон (шланг)`);
        return;
      }
      const rec = beltCage(bc);
      app.sfx?.seq?.(['rebar','wire','wire']); app.journal.act('belt-cage', {}, app.clock, () => app.objects.add(rec));
      if (bc.lform) { app.ui.toast('Каркас перемычки: 4 прутка Ø12 на всю длину с опорами, хомуты Ø6 через ≤ 350 мм, звёздочки 40 мм — теперь бетон (ведро или шланг), потом вибратор и правило'); return; }
      app.ui.toast(`Каркас пояса: 4 прутка Ø12 вдоль каждой стены, на углах — внахлёст до дальней стороны, хомуты Ø6 через ≤ 350 мм, звёздочки — теперь бетон (ведро или шланг)`);
      return;
    }
    if (ck === 'ucage') {
      if (!cage) { app.ui.toast('Каркас — в лоток U-блоков или в опалубку пояса: поднесите к ним'); return; }
      if (cage.has) { app.ui.toast('В этих U-блоках каркас уже есть'); return; }
      const rec = cageRec(cage, app);
      app.sfx?.seq?.(['rebar','wire']); app.journal.act('u-cage', {}, app.clock, () => app.objects.add(rec));
      app.ui.toast(`Каркас ${((cage.s1 - cage.s0) / S / 1000).toFixed(2).replace('.', ',')} м: 4 прутка Ø12, хомуты Ø6 через ≤ 350 мм, звёздочки 30 мм — теперь бетон в лоток: «Бетон → Ведро»`);
      return;
    }
    if (free !== undefined) {
      if (!free?.ok) {
        app.ui.toast(ck === 'lintel' ? (free ? lintelWhy(free) : 'Поднесите перемычку к проёму — промежутку 300…6000 мм между блоками одного ряда')
          : ck === 'prop' ? 'Подпорку — в проём: между блоками одного ряда, под их верх'
            : `Сюда ${ck === 'block' || ck === 'ublock' ? 'блок' : ck === 'cinder' ? 'шлакоблок' : 'кирпич'} не встанет (врезается в кладку или висит в воздухе) — вернули на поддон`);
        return;
      }
      if (!app.budget.has(free.kind)) { app.budget.noStock(free.kind); return; }
      const u = { type: 'unit', t: +(this.app.clock || 0).toFixed(2), free: true, kind: free.kind, ...this._face(free.kind), row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT: +free.bedT.toFixed(6), s: free.s.toArray().map((x) => +x.toFixed(6)), ...(free.half ? { cut: true } : {}), ...(free.jt ? { jt: free.jt } : {}),
        ...(free.kind === 'lintel' ? { lintel: true } : {}), ...(free.post != null ? { post: +free.post.toFixed(6) } : {}) };
      if (free.kind === 'lintel') app.ui.toast(free.cut ? `Перемычка ${free.lenMm} мм (обрезана по месту — до соседнего блока) над проёмом ${free.gapMm} мм — опора ${free.bL} / ${free.bR} мм` : `Перемычка ${free.lenMm} мм над проёмом ${free.gapMm} мм — опора ${free.bL} / ${free.bR} мм`);
      if (free.jt) app.ui.toast(LANG === 'en' ? `Fitted: ${free.lenMm} mm, joints ${Math.round(free.jt)} mm each side, ${free.jt <= 3.5 ? 'on glue' : 'filled with mortar'}` : `По месту: ${free.lenMm} мм, швы по ${Math.round(free.jt)} мм с обеих сторон, ${free.jt <= 3.5 ? 'на клею' : 'на растворе'}`);
      if (free.kind === 'prop') app.ui.toast('Подпорка стоит — кладите на неё U-блоки (стыкуются с кладкой по бокам)');
      const pose = { p: free.p, q: free.q, s: free.s, bedY: free.bedY, bedT: free.bedT };
      // the next one goes the same way; «Повернуть» was for this one
      if (free.kind === 'block' || free.kind === 'brick' || free.kind === 'ublock' || free.kind === 'cinder') app.settings.freeYaw = { ...(app.settings.freeYaw || {}), [free.kind === 'brick' || free.kind === 'cinder' ? free.kind : 'block']: +(2 * Math.atan2(free.q.y, free.q.w)).toFixed(5) };
      if (app.settings.wallTurn) { app.settings.wallTurn = false; app.applySettings(); }
      const go = () => { app.physLoading = false; app.physJob = new LayJob(app, null, u, pose, null, []); };
      if (physicsReady()) go();
      else { app.physLoading = true; loadPhysics().then(go, () => { app.physLoading = false; app.ui.toast('Физика не загрузилась'); }); }
      return;
    }
    if (!snap) { app.ui.toast('Блок вернули на поддон — поднесите его к ряду на стене, к краю фундамента или на верх стены из другого материала'); return; }
    const { w, r, sl, st, pose } = snap, u = this._unitFor(w, r, sl, pose);
    if (snap.create) {
      w.pallet = this._palletSpot(w);
      app.ui.toast(`${KINDS[w.kind].name}: новая ${w.on ? 'стена на ' + KINDS[app.objects.get(w.on).kind].name.toLowerCase() : 'стена'} — ${(axis(w).L / 1000).toFixed(2).replace('.', ',')} м, ${rows(w)} рядов`);
    }
    if (sl.cut) app.ui.toast(cutName(w, sl));
    if (sl.lintel) app.ui.toast(`Перемычка ${Math.round(sl.s1 - sl.s0)} мм — по 250 мм опоры с каждой стороны`);
    const beds = this._bedFor(w, r, sl);
    const go = () => { app.physLoading = false; app.physJob = new LayJob(app, w, u, pose, st, beds, snap.create ? w : null, snap.cap); this.lastWall = w.id; };
    if (physicsReady()) go();
    else { app.physLoading = true; loadPhysics().then(go, () => { app.physLoading = false; app.ui.toast('Физика не загрузилась'); }); }
  }

  // what is going on, for the hint line: wall · course · place
  status() {
    const app = this.app, walls = app.objects.all('wall');
    const c = this.carry;
    if (c?.kind === 'studs') return c.studBelt ? (c.studBelt.studs?.length ? 'Красный — шпильки здесь уже стоят' : (c.studBelt.fill >= 0.95 && uStrength(c.studBelt, this.app.clock) > 0.25) ? 'Красный — бетон уже схватился' : `Шпильки в пояс: ${beltStuds(c.studBelt).length} шт. — отпустите`) : 'Поднесите шпильки к армопоясу';
    if (c?.kind === 'lform') return c.lform ? (c.lform.ok ? `Опалубка перемычки над проёмом ${c.lform.gapMm} мм, длина ${c.lform.lenMm} мм — отпустите` : 'Красный — ' + lformWhy(c.lform)) : 'Поднесите опалубку к проёму в кладке';
    if (c?.kind === 'belt') return c.belt ? (c.belt.exists ? 'Здесь опалубка пояса уже стоит' : `Опалубка по верху стен: ${c.belt.lenM.toFixed(1).replace('.', ',')} м — отпустите`) : 'Поднесите к верхнему ряду кладки — опалубка встанет по всему его контуру';
    if (['roof', 'facade', 'blind', 'proof', 'rwin'].includes(c?.kind)) return this.works[c.kind].status(true);
    if (c?.kind === 'window' || c?.kind === 'door') { const door = c.kind === 'door', key = door ? this.app.settings.doorKey || 'door1' : this.app.settings.windowKey || 'pvc2'; return c.win ? (c.win.why2 ? 'Красный — ' + c.win.why2 : `${winName(key)}: ${c.win.w} × ${c.win.h} мм — отпустите${c.win.note ? (LANG === 'en' ? ' (narrow behind the glass: < 0.9 m)' : ' (за стеклом узко: < 0,9 м)') : ''}`) : door ? 'Поднесите дверь к проёму до пола — она встанет по его размеру' : key === 'corner' ? 'Угловое окно: 1) обе стены кладите, не доводя до угла (в каждую сторону проём от 350 мм, по всей высоте этажа); 2) над углом — монолитный пояс или перекрытие (его консоль держит угол без стойки); 3) поднесите окно к углу' : 'Поднесите окно к проёму в кладке — оно встанет по его размеру; утопленный витраж или портал — к полу ниши под плитой, между стенами или колоннами: встанет на этой глубине'; }
    if (c?.kind === 'upstand') return c.belt ? (c.belt.exists ? 'Здесь опалубка парапета уже стоит' : 'Парапет по свободному краю плиты — отпустите') : c.why || 'Поднесите к залитому перекрытию';
    if (c?.kind === 'slab') return c.belt ? (c.belt.exists ? (c.belt.why || 'Здесь опалубка перекрытия уже стоит') : c.belt.replace ? `Свес перекрытия: ${cantText(c.belt.rec)} — отпустите` : `Перекрытие ${c.belt.area.toFixed(1).replace('.', ',')} м², ${cantText(c.belt.rec)} — отпустите`) : 'Поднесите к верху стен, армопояса или залитых колонн — перекрытие встанет на весь дом' + ((this.app.settings.slabCant || 0) ? (this.app.settings.slabSides === 'all' ? ', свес — со всех сторон' : ', свес — с той стороны, где коснулись') : '');
    if (c?.kind === 'ucage') return c.cage ? (c.cage.has ? 'В этих U-блоках каркас уже есть' : `Каркас в ${c.cage.run.length} U-блок(а) — отпустите`) : c.beltCage ? (isSlab(c.beltCage) ? 'Арматура перекрытия — отпустите' : 'Каркас пояса — отпустите') : 'Поднесите каркас к ряду U-блоков, в опалубку пояса или перекрытия';
    if (c && (c.kind === 'lintel' || c.kind === 'prop') && !c.free) return c.kind === 'lintel' ? 'Поднесите перемычку к проёму в кладке' : 'Поднесите подпорку к проёму в кладке';
    if (c?.free && c.kind === 'lintel') return c.free.ok ? `Перемычка ${c.free.lenMm} мм над проёмом ${c.free.gapMm} мм. Отпустите` : 'Красный — ' + lintelWhy(c.free);
    if (c?.free && c.kind === 'prop') return c.free.ok ? `Подпорка в проём ${c.free.gapMm} мм. Отпустите` : 'Красный — сюда подпорку не поставить';
    if (c?.free) {
      const nm = c.kind === 'block' ? 'Блок' : c.kind === 'ublock' ? 'U-блок' : c.kind === 'cinder' ? 'Шлакоблок' : 'Кирпич';
      return c.free.ok ? `${nm} встанет на подсвеченное место${c.free.how === 'beside' ? ' — рядом' : c.free.how === 'top' ? ' — сверху' : ''}. Отпустите` : 'Красный — сюда не встанет. Поднесите к кладке, на неё или на плиту';
    }
    if (this.work) return this.work.status(false);
    if (['lintel', 'prop', 'ublock', 'ucage', 'belt', 'slab', 'upstand', 'window', 'door', 'lform', 'studs', 'rail', 'fascia'].includes(this.kind)) return {
      upstand: 'Парапет террасы: тяните из лотка к залитому перекрытию — по его свободному краю (не под стенами) встанет опалубка бетонного бортика 200 × 450 мм на выпусках из плиты; потом каркас («Каркас» из лотка) и бетон шлангом',
      fascia: 'Кант перекрытия: тяните из лотка к краю залитого перекрытия — тёмная металлическая кассета закроет торец плиты по всей длине края',
      rail: 'Стеклянное ограждение: тяните из лотка к краю залитого перекрытия (консоль, балкон, проём лестницы или второго света) — встанет вдоль свободного края, высота 1,1 м',
      studs: 'Шпильки под мауэрлат: тяните из лотка к опалубке армопояса — до заливки (или в свежий бетон) встанут шпильки М12 по оси стен через ≤ 1 м; на них потом ляжет мауэрлат на шайбах и гайках',
      lform: 'Монолитная перемычка: тяните опалубку из лотка к проёму — днище на стойках и доски по бокам встанут над ним с опорой по 250 мм; потом «Каркас», бетон (ведро / шланг), вибратор, правило; когда наберёт прочность — «Удалить» снимет опалубку',
      door: 'Дверь: выберите вид и тяните из лотка к проёму до пола, оставленному в кладке (сверху перемычка, U-блоки или перекрытие) — дверь подгонится по его размеру; снять — «Удалить»',
      window: 'Окно: выберите вид и цвет (по умолчанию белое) и тяните из лотка к проёму; коснитесь готового окна — оно перекрасится в выбранный цвет. Проём — в кладке (сверху перемычка, U-блоки или перекрытие) — окно подгонится по его размеру; снять — «Удалить»',
      slab: 'Перекрытие: коснитесь верха стен (или поднесите из лотка) — фанера на балках и стойках по всему дому, доски по краю; форма — «По контуру стен» (с уступами) или «Прямоугольником» (касание опалубки меняет); свес — ползунок «Свес»: коснитесь опалубки у стороны — свес там (0 — убрать), «Свес со всех сторон» — кругом; потом «Каркас», бетон шлангом, вибратор, правило; стойки и опалубку снимают («Удалить»), когда бетон наберёт прочность',
      belt: 'Армопояс в опалубке: поднесите к верхнему ряду стен — доски встанут по всему контуру; потом «Каркас», бетон (ведро / шланг), вибратор, правило; снять опалубку — «Удалить», когда бетон наберёт прочность',
      lintel: 'Перемычка: тяните из лотка к проёму — встанет над ним, опора ≥ 250 мм с каждой стороны, длина подберётся (1,0…3,0 м)',
      prop: 'Подпорка: поставьте в проём под монолитную перемычку, на неё — U-блоки',
      ublock: 'U-блок: кладите на подпорку над проёмом и рядом на кладку, как газоблок; потом каркас и бетон из ведра (Бетон → Ведро)',
      ucage: 'Каркас: поднесите к ряду U-блоков (в лоток), в опалубку перемычки или пояса — 4 прутка Ø12 в хомутах, со звёздочками',
    }[this.kind];
    if (this.kind !== 'block' || (c && c.kind !== 'block')) {
      if (c) return 'Несите к кирпичу (продолжит ряд, ляжет рядом или повернёт за угол), на кладку или на плиту';
      return 'Кирпич: тяните из лотка — к кирпичу, на кладку или на плиту. Поворот сам; «↻ Повернуть» — для первого кирпича';
    }
    if (!walls.length) return '';
    if (c?.snap) {
      if (c.snap.create) {
        const w = c.snap.w;
        return `Новая стена «${KINDS[w.kind].name}» ${w.on ? 'на стене ' + (walls.findIndex((x) => x.id === w.on) + 1) : 'от края до края'}: ${(axis(w).L / 1000).toFixed(2).replace('.', ',')} м, ${rows(w)} рядов. Отпустите — первый ${w.kind === 'block' ? 'блок' : 'кирпич'}`;
      }
      const { w, r, sl, st } = c.snap, cs = course(w, r, st.walls, st.opens);
      const what = sl.lintel ? 'перемычка' : sl.cut ? `добор ${Math.round(sl.s1 - sl.s0)} мм` : w.kind === 'block' ? 'блок' : 'кирпич';
      return `Стена ${walls.indexOf(w) + 1} · ряд ${r + 1} из ${st.n} · место ${cs.indexOf(cs.find((x) => x.s0 === sl.s0 && x.off === sl.off)) + 1} из ${cs.length} — ${what}. Отпустите`;
    }
    if (c) return 'Красный — сюда не встанет. Несите на плиту, фундамент или землю, к стене или на верх стены из другого материала';
    const w = this._trayWall();
    if (!w) return `${KINDS[this.kind].name}: тяните из лотка на край фундамента — начнётся стена вдоль него (или на верх стены из другого материала — ярус)`;
    const st = wallState(w, app.objects);
    if (st.cur >= st.n) return `Стена ${walls.indexOf(w) + 1} выложена до верха`;
    const cs = course(w, st.cur, st.walls, st.opens), left = cs.filter((sl) => !taken(st.units, st.cur, sl)).length, ps = palletStock(w, st);
    return `Стена ${walls.indexOf(w) + 1} · ряд ${st.cur + 1} из ${st.n}: осталось ${left} из ${cs.length} · на поддоне ${ps.on} из ${ps.cap}${ps.pallets > 1 ? ` (ещё поддонов: ${ps.pallets - 1})` : ''}. Тяните блок из лотка на стену`;
  }

  // ---- delete --------------------------------------------------------------------------
  // who takes a record away (null: the masonry's own — below)
  _remover(r) {
    const app = this.app;
    if (isPoolBelt(r)) return () => this.pool.belt(r);
    return {
      roof: () => this.roof.remove(r.id), facade: (_, e) => this.facade.remove(r.id, e), blind: () => this.blind.remove(r.id),
      pool: () => this.pool.remove(r.id), path: () => this.land.remove(r.id), lawn: () => this.land.removeLawn(r.id), plant: () => this.land.removePlant(r.id),
      fence: () => (r.v === 2 && app.lastPick?.point ? this.fence.removePart(r, app.lastPick.point) : this.land.removeFence(r.id)),
      porch: () => this.ext.remove(r.id), canopy: () => this.ext.remove(r.id), flight: () => this.ext.remove(r.id),
      column: () => this.col.remove(r.id), stair: () => this.stair.remove(r.id), stock: () => app.budget.remove(r.id), proof: () => this.proof.remove(r.id),
    }[r.type] || null;
  }
  _delete(p, e) {
    // («Площадка»: the bin takes away the site's things — the office, a pallet — not the masonry under the finger)
    if (this.kind === 'siteprop') { this.prop.remove(p, e); return; }
    if (this.kind === 'dpc') { this.dpc.remove(p); return; }
    const app = this.app, id = app.pickObject(e.clientX, e.clientY, 'wall');
    if (id && app.objects.get(id)?.type === 'opening') {
      const o = app.objects.get(id);
      if (app.objects.all('unit').some((u) => u.wall === o.wall && u.lintel && u.s0 < o.s1 && u.s1 > o.s0)) { app.ui.toast('Над проёмом уже перемычка — сначала снимите её'); return; }
      app.sfx?.seq?.(['tap']); app.journal.act('opening-remove', {}, app.clock, () => app.objects.remove(id));
      app.ui.toast('Проём убран — ряды будут сплошными');
      return;
    }
    // (a record of another work: that work takes it away, as it is done on site)
    const rec = id && app.objects.get(id), off = rec && this._remover(rec);
    if (off) { off(rec, e); return; }
    if (id && app.objects.get(id)?.type === 'rail') { const fa = !!app.objects.get(id).fascia; app.sfx?.seq?.(fa ? ['screwdriver', 'sheet'] : ['glass', 'screwdriver']); app.journal.act('rail-remove', {}, app.clock, () => app.objects.remove(id)); app.ui.toast(fa ? 'Кант сняли' : 'Ограждение сняли'); return; }
    if (id && app.objects.get(id)?.type === 'rwin') { app.sfx?.seq?.(['crowbar', 'glass']); app.journal.act('rwin-remove', {}, app.clock, () => app.objects.remove(id)); app.ui.toast('Окно сняли — кровля снова сплошная'); return; }
    if (id && app.objects.get(id)?.type === 'window') {
      app.sfx?.seq?.(['crowbar','glass']); app.journal.act('window-remove', {}, app.clock, () => app.objects.remove(id));
      app.ui.toast('Сняли — проём снова пустой');
      return;
    }
    if (id && app.objects.get(id)?.type === 'belt') {
      // a ring beam / a slab: the formwork comes off once the concrete has set; empty — it goes
      const b = app.objects.get(id), sl = isSlab(b);
      if (!(b.fill > 0.05)) {
        app.sfx?.seq?.(['crowbar','plank']); app.journal.act('belt-remove', {}, app.clock, () => { for (const c of app.objects.all('cage').filter((r) => r.beltId === b.id)) app.objects.remove(c.id); app.objects.remove(b.id); });
        app.ui.toast(sl ? 'Опалубку перекрытия разобрали' : b.lform ? 'Опалубку перемычки разобрали' : 'Опалубку пояса разобрали');
        return;
      }
      if (b.stripped) {
        // cast and stripped: it comes out only broken up (a breaker) — a second touch within 4 s
        const now = performance.now();
        if (this._breakAsk?.id === b.id && now - this._breakAsk.t < 4000) {
          this._breakAsk = null;
          app.sfx?.seq?.(['jackhammer','debris']); app.journal.act('belt-break', {}, app.clock, () => { for (const c of app.objects.all('cage').filter((r) => r.beltId === b.id)) app.objects.remove(c.id); app.objects.remove(b.id); });
          app.ui.toast(sl ? 'Перекрытие разбили отбойником и вывезли' : b.lform ? 'Перемычку разбили отбойником — проём снова открыт' : 'Пояс разбили отбойником и вывезли');
          return;
        }
        this._breakAsk = { id: b.id, t: now };
        app.ui.toast(sl ? 'Перекрытие уже готово — коснитесь ещё раз, чтобы разбить его отбойником' : b.lform ? 'Перемычка уже залита и готова — коснитесь ещё раз, чтобы разбить её отбойником' : 'Пояс уже готов — коснитесь ещё раз, чтобы разбить его отбойником');
        return;
      }
      const k = uStrength(b, app.clock);
      if (!(b.fill >= 0.95) || k < 1) { app.ui.toast(!(b.fill >= 0.95) ? (sl ? 'Перекрытие залито не доверху — долейте бетон' : 'Пояс залит не доверху — долейте бетон') : `Бетон набирает прочность: ${Math.round(k * 100)} % — ${sl ? (b.cant ? 'стойки рано убирать: консоль без них просядет' : 'стойки рано убирать: плита прогнётся') : 'опалубку рано снимать'}`); return; }
      if (sl && b.stripAt != null) { app.ui.toast('Опалубку уже снимают — от края консоли к стенам'); return; }
      app.sfx?.seq?.(['crowbar','plank','plank']); app.journal.act('belt-strip', {}, app.clock, () => app.objects.update(b.id, sl ? { stripAt: +app.clock.toFixed(3) } : { stripped: true, set: true }));   // (a slab's: piece by piece — slabForm.js)
      app.ui.toast(sl ? 'Снимают стойки, балки и фанеру — по одной, от края к стенам, в штабель' + (b.cant || b.cants ? '; консоль будет держаться сама' : '') : b.lform ? 'Стойки, днище и доски сняли — монолитная перемычка готова, на неё можно класть дальше' : 'Опалубку сняли — армопояс готов');
      return;
    }
    if (id) {
      const u = app.objects.get(id);
      if (!u || u.type !== 'unit') return;
      const rowsUp = u.lintel && KINDS[u.kind] ? KINDS[u.kind].lintelRows : 1;
      const w = app.objects.get(u.wall), tier = w && u.row + rowsUp >= rows(w) ? app.objects.all('wall').find((o) => o.on === w.id) : null;
      // a prop: comes out when the U-blocks on it are filled and the concrete has set
      if (u.kind === 'prop') {
        const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().fromArray(u.q));
        const onIt = app.objects.all('unit').filter((o) => {
          if (o.id === u.id || Math.abs(o.p[1] - o.s[1] / 2 - (u.p[1] + u.s[1] / 2)) > 0.002) return false;
          const dx = o.p[0] - u.p[0], dz = o.p[2] - u.p[2], al = Math.abs(dx * ax.x + dz * ax.z), ac = Math.abs(-dx * ax.z + dz * ax.x);
          return al < (u.s[0] + o.s[0]) / 2 && ac < (u.s[2] + o.s[2]) / 2;   // (its footprint over the board)
        });
        const weak = onIt.find((o) => o.kind !== 'ublock' || !(o.fill >= 0.95) || uStrength(o, app.clock) < 1);
        if (weak) {
          app.ui.toast(weak.kind !== 'ublock' ? 'На подпорке лежит не U-блок — сначала снимите его' : !(weak.fill >= 0.95) ? 'U-блоки на подпорке не залиты бетоном доверху' : `Бетон набирает прочность: ${Math.round(uStrength(weak, app.clock) * 100)} % — подпорку рано снимать`);
          return;
        }
        app.sfx?.seq?.(['pipe']); app.journal.act('prop-remove', {}, app.clock, () => { for (const o of onIt) app.objects.update(o.id, { set: true }); app.objects.remove(id); });
        app.ui.toast('Подпорку сняли — перемычка держит');
        return;
      }
      // anything lying on it (a course, a tier, a free brick on its top)
      const top = u.p[1] + u.s[1] / 2;
      const above = app.objects.all('unit').some((o) => o.id !== u.id && ((!u.free && ((o.wall === u.wall && !o.free && o.row === u.row + rowsUp) || (tier && o.wall === tier.id && o.row === 0)) && o.s0 < u.s1 && o.s1 > u.s0)
        || (o.p[1] - o.s[1] / 2 > top - 1e-4 && o.p[1] - o.s[1] / 2 - top < 0.003 && Math.hypot(o.p[0] - u.p[0], o.p[2] - u.p[2]) < (u.s[0] + o.s[0]) / 2 - 0.001)));
      if (above) { app.ui.toast('Сверху лежит следующий ряд — сначала снимите его'); return; }
      // the mortar spread for it goes with it (the bed of a wall course is a record of its own)
      app.sfx?.seq?.(['block']); app.journal.act('unit-remove', {}, app.clock, () => {
        if (!u.free) for (const b of app.objects.all('bed')) if (b.wall === u.wall && b.row === u.row && b.s0 >= u.s0 - 1 && b.s1 <= u.s1 + 1) app.objects.remove(b.id);
        app.objects.remove(id);
      });
      return;
    }
    const n = this.nearest(p);
    if (n && app.objects.all('wall').some((o) => o.on === n.w.id)) { app.ui.toast('На этой стене стоит следующий ярус — сначала уберите его'); return; }
    if (n && !app.objects.all('unit').some((u) => u.wall === n.w.id)) {
      app.sfx?.seq?.(['debris']); app.journal.act('wall-remove', {}, app.clock, () => { for (const b of [...app.objects.all('bed'), ...app.objects.all('opening')].filter((b) => b.wall === n.w.id)) app.objects.remove(b.id); app.objects.remove(n.w.id); });
      app.ui.toast('Линия стены убрана');
    } else app.ui.toast('Коснитесь блока / кирпича, чтобы снять его');
  }
}

// The bed spread before a course is laid (the owner: «сначала растирается кельмой раствор, затем ложится каждый
// кирпич» — about ten bricks at a time, not the whole wall): the trowel brings mortar and draws it out along the places
// of the next bricks — a rough thick bed with a furrow down its middle; each brick then goes onto its piece of it
// (the piece gives way to the brick's own pressed bed, mortarSqueeze.js). Only seen: no journal entry.
// places: [{ p (the brick's middle), q, s, bedBot, bedT }] → this.items (a piece each: wallView.takeSpread)
class SpreadJob {
  constructor(app, places) {
    this.app = app; this.done = false; this.t = 0; this.T = 0.26; this.LOAD = 3;   // (s a brick's length; a trowelful: three)
    const v = app.wallView, a = places[0], far = places.reduce((m, q) => (q.p.distanceToSquared(a.p) > m.p.distanceToSquared(a.p) ? q : m), a);
    // (the way the course goes: toward its far end, along the bricks' own axis — the long one)
    const ax = (pl) => { const x = new THREE.Vector3(1, 0, 0).applyQuaternion(pl.q), z = new THREE.Vector3(0, 0, 1).applyQuaternion(pl.q); return pl.s.x >= pl.s.z ? [x, pl.s.x, pl.s.z] : [z, pl.s.z, pl.s.x]; };
    const way = far.p.clone().sub(a.p).setY(0);
    this.items = []; this.spots = [];
    for (const pl of places) {
      const [d, len, wid] = ax(pl); d.setY(0).normalize(); if (way.lengthSq() > 1e-12 && d.dot(way) < 0) d.negate();
      const at = pl.p.clone().addScaledVector(d, -len / 2 - MM(5)); at.y = pl.bedBot;
      const it = v.addSpread(at, d, len + MM(10), wid, pl.bedT * FAT); it.dir = d.clone(); it.more = this.items.length < places.length - 1;
      this.items.push(it);
      this.spots.push({ at, d, len, wid, top: pl.bedBot + pl.bedT * FAT });
    }
    this.pos = this.spots[0].at.clone();
    app.sfx?.play?.('concrete_splat', { vol: 0.3, at: this.pos });
  }
  get busy() { return !this.done; }
  update(dt) {
    if (this.done) return;
    this.t += dt;
    const n = this.items.length, k = Math.min(n - 1, Math.floor(this.t / this.T)), u = Math.min(1, this.t / this.T - k), g = this.app.concreteGear, sp = this.spots[k];
    for (let i = 0; i < n; i++) this.items[i].grow(i < k ? 1 : i === k ? u : 0);
    // (the trowel: its blade across the bed, drawn along it with a little side-to-side — the mortar runs off it; a new
    // trowelful every third brick)
    const across = new THREE.Vector3(-sp.d.z, 0, sp.d.x), goal = sp.at.clone().addScaledVector(sp.d, u * sp.len).addScaledVector(across, Math.sin(this.t * 16) * sp.wid * 0.12 - sp.wid * 0.2); goal.y = sp.top + MM(4);
    this.pos.lerp(goal, Math.min(1, dt * 22));
    const left = 1 - ((k % this.LOAD) + u) / this.LOAD;
    g.ktrowelTilt = 0.22 + 0.08 * Math.sin(this.t * 16); g.ktrowelLump = MM(26) * Math.cbrt(Math.max(0, left));
    g.set('ktrowel', this.pos, Math.atan2(across.x, across.z), this.t <= dt * 1.5);
    if (this._k !== k) { this._k = k; this.app.sfx?.play?.(k % this.LOAD === 0 ? 'concrete_splat' : 'trowel_tap', { vol: 0.3, gap: 0.12, at: this.pos }); }
    if (this.t >= n * this.T) this.finish();
  }
  finish() {
    if (this.done) return;
    for (const it of this.items) it.grow(1);
    this.done = true; this.app.concreteGear.set(null);
    if (this.app.physJob === this) this.app.physJob = null;
  }
  abort() { if (this.done) return false; this.finish(); this.app.wallView.clearSpread(); return true; }
}

// One unit: lowered by hand onto the mortar a little off, it settles (physics: the
// units around, the bed, the foundation), then three taps of the rubber mallet bring it
// to the cord and the level; a brick's pressed-out mortar is cut off with the trowel. One
// journal entry. In a course laid along a line (`fast`) it goes quicker: set down, one tap,
// the joint left clean (the whole show is for the unit laid by hand).
export class LayJob {
  constructor(app, w, unit, target, st, beds = [], newWall = null, cap = null, fast = false, onBed = false) {
    this.app = app;
    this.fast = fast;
    this.unit = unit;
    this.target = target;
    this.pending = app.journal.begin('lay', w ? { wall: w.id, row: unit.row, i: unit.i } : { free: unit.kind }, app.clock);
    if (!unit.lintel) app.budget?.take(unit.kind, target.p);   // (one off the nearest pallet — the same entry: undo puts it back)
    if (cap) app.objects.update(cap.id, { height: cap.height });   // the wall below ends where it is laid to
    if (newWall) app.objects.add(newWall);   // the first block starts the wall (same journal entry)
    // the mortar is spread first (same journal entry)
    for (const [a, b] of beds) app.objects.add({ type: 'bed', wall: w.id, row: unit.row, s0: +a.toFixed(1), s1: +b.toFixed(1) });
    const p = target.p, s = target.s, pad = 0.12;
    this.ep = new Episode(app.terrain, p.x - pad, p.z - pad, p.x + pad, p.z + pad, 2, 120);
    this.ep.maxV = 0.6;
    // supports: units already laid near it, the mortar of this course
    for (const u of app.objects.all('unit')) {
      const q = new THREE.Vector3().fromArray(u.p);
      if (q.distanceTo(p) > 0.2) continue;
      this.ep.staticBox(q, new THREE.Quaternion().fromArray(u.q), u.s[0] / 2 * 0.999, u.s[1] / 2, u.s[2] / 2 * 0.999);
    }
    const k = KINDS[w ? w.kind : unit.kind], bedT = w ? (unit.row === 0 ? k.bed0 : k.bed) * S : target.bedT;
    const bedBot = (w ? rowY(w, unit.row) : target.bedY + bedT / 2) - bedT;
    // a brick goes onto mortar spread thicker than the joint: it is pressed down into it and
    // squeezes the rest out of the open sides (mortarSqueeze.js), then the trowel cuts it off
    const brick = !!k?.nb && !unit.lintel && bedT > 0 && (!fast || onBed);   // (in a course: only onto a bed spread for it)
    const bedH = brick ? bedT * FAT : bedT;
    this.ep.staticBox(new THREE.Vector3(p.x, bedBot + bedH / 2, p.z), target.q, s.x / 2, bedH / 2, s.z / 2);
    const way = onBed && onBed.dir ? onBed.dir : null;
    // (a single cinder block on its 10 mm of mortar too: sunk 2–4 mm by the taps, the mortar pressed out of the joint and cut off — the realist 416)
    const wet = brick || (!fast && !unit.lintel && bedT > 0 && (w ? w.kind : unit.kind) === 'cinder');
    this.sq = wet ? new Squeeze(app, null, target, bedT, bedBot, way && onBed.more ? [way.x, way.z] : null, !!fast) : null;
    // (a block, a cinder block: its bed of mortar seen under it while it is set down — the owner saw blocks laid «in the air»: the
    // mortar shows only once laid, a gap of 12–20 mm under the block meanwhile; a brick has its own pressed bed — Squeeze)
    if (!wet && bedT > 0 && !unit.lintel && unit.kind !== 'prop') {
      const wv = app.wallView, m = new THREE.Mesh(new THREE.BoxGeometry(s.x * 1.012, bedT, s.z * 1.012), wv.spreadMat);
      m.position.set(p.x, bedBot + bedT / 2, p.z); m.quaternion.copy(target.q); m.receiveShadow = true; wv.group.add(m); this.bedMesh = m;
    }
    // the hand puts it down a few mm off and slightly askew, 2 cm above
    const j = (m) => (Math.random() - 0.5) * m;
    const q0 = target.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(j(0.03), j(0.05), j(0.03))));
    const p0 = p.clone().add(new THREE.Vector3(j(MM(fast ? 4 : 8)), MM(fast ? 8 : 20), j(MM(fast ? 4 : 8))));
    // (in a course on its spread bed: set down 70 mm ahead and shoved back against the brick before it — its end takes a
    // roll of the bed's mortar along: that is what fills the upright joint; it is not let down from above)
    if (way) p0.addScaledVector(way, MM(70));
    // (something over it — a slab a few cm over its top, as under a roof: it is not let down from above, it is slid in from the side,
    // across the wall from the open face, on its bed; no mallet over it — the owner, 2026-12-12 «если сверху что-то мешает, блок должен
    // задвигаться сбоку»)
    if (!w && !unit.lintel && unit.kind !== 'prop') {
      const top = p.y + s.y / 2; let lo = Infinity;
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(target.q), nz = new THREE.Vector3(0, 0, 1).applyQuaternion(target.q);
      for (const a of [-0.45, 0, 0.45]) for (const [l] of castSpansAt(app, p.x + ax.x * s.x * a, p.z + ax.z * s.x * a)) if (l > top - MM(1)) lo = Math.min(lo, l);
      if (lo - top < MM(45)) {
        const cam = app.camera?.position; if (cam && (cam.x - p.x) * nz.x + (cam.z - p.z) * nz.z < 0) nz.negate();
        const from = p.clone().addScaledVector(nz, s.z + MM(30)); from.y += Math.max(0, Math.min(MM(3), lo - top - MM(2)));
        this.slide = { from, T: fast ? 0.3 : 0.6 }; p0.copy(from); q0.copy(target.q);
      }
    }
    // a single block, cinder block or brick (not in a course, not a lintel): set down by the hand, scripted — not dropped (the realist 416):
    // let down 20 mm with a list of 0,5–1° along it, its low end's edge touches the bed first, it rolls over onto it and rocks back once
    // (20–30 %), still in 0,4 s; it does not bounce off fresh mortar. What is left after it: off by a few mm, sunk less than it will be
    // (glue 0,5–1,2 mm; a cinder block's 10 mm of mortar 2–4 mm; a brick's bed as spread), tilted 1–1,7 mrad along it — what the taps put right
    this.hand = !fast && !unit.lintel && !this.slide && unit.kind !== 'prop';
    if (this.hand) {
      const r = Math.random, sg = () => (r() < 0.5 ? -1 : 1), cinder = unit.kind === 'cinder';
      const sink = brick ? bedT * (FAT - 1) : cinder ? MM(2 + 2 * r()) : MM(0.5 + 0.7 * r()), off = brick ? MM(3) : MM(6);
      this.err = { x: j(off), z: j(off), y: sink, tilt: sg() * (0.001 + 0.0007 * r()), roll: 0 };
      this.set = { T: 0.22, lean: sg() * (0.009 + 0.008 * r()), drop: MM(20), touched: false };
      this.pivot = true;
    }
    this.body = this.ep.box(s.x / 2, s.y / 2, s.z / 2, p0, q0, { density: unit.lintel ? 2400 : unit.kind === 'block' || unit.kind === 'ublock' || unit.kind === 'prop' ? 500 : unit.kind === 'cinder' ? 1300 : 1800, friction: 0.9, kinematic: !!this.slide || this.hand });
    // (the owner 2026-12-19: the spirit level on single blocks only — not in a course, not on bricks, not on a lintel or a block slid in)
    this.lvl = this.hand && (unit.kind === 'block' || unit.kind === 'cinder');
    this.t = 0;
    this.phase = this.hand ? 'set' : 'drop';
    this.done = false;
    this.from = new THREE.Vector3(); this.fromQ = new THREE.Quaternion();
    if (this.hand) this._apply(this.set.lean, this.set.drop);
    else app.sfx?.play?.(unit.lintel ? 'stone' : unit.kind === 'brick' ? 'brick' : unit.kind === 'prop' ? 'plank' : 'block', { at: p0 });
    this._show();
  }

  get busy() { return !this.done; }

  update(dt) {
    if (this.done) return;
    if (this.app.journal.pending !== this.pending) { this._dispose(); return; }
    const ep = this.ep;
    ep.step(dt);
    this.t += dt;
    if (this.slide) {
      // slid in across the wall, slowing down onto its place; done when home (a shove of the hand, no taps over it)
      const k = Math.min(1, this.t / this.slide.T), e = 1 - (1 - k) * (1 - k);
      ep.moveTo(this.body, this.slide.from.clone().lerp(this.target.p, e), this.target.q);
      if (k >= 1) { this.app.sfx?.play?.(this.unit.kind === 'brick' ? 'brick' : 'block', { at: this.target.p }); this._commit(); return; }
      this._show();
      return;
    }
    if (this.phase === 'set') {
      const S0 = this.set, t = this.t;
      if (t < S0.T) { const u = t / S0.T; this._apply(S0.lean, S0.drop * (1 - u * u * (3 - 2 * u))); }
      else {
        if (!S0.touched) { S0.touched = true; this.app.sfx?.play?.(this.unit.kind === 'brick' ? 'brick' : 'block', { at: this.target.p, vol: 0.7 }); }
        const v = t - S0.T, f = v < 0.18 ? Math.cos(v / 0.18 * Math.PI / 2) : v < 0.4 ? -0.25 * Math.sin((v - 0.18) / 0.22 * Math.PI) : 0;
        this._apply(S0.lean * f, 0);
        if (v >= 0.4) this._start();
      }
    }
    if (this.phase === 'drop' && (this.fast ? this.t > 0.18 && ep.still() || this.t > 0.35 : this.t > 0.35 && ep.still() || this.t > 0.9)) {
      // (dropped — a course, a lintel: what it lies like now is what the taps put right)
      const { p, q } = this._pose(), T = this.target, l = p.clone().sub(T.p).applyQuaternion(T.q.clone().invert());
      const d = T.q.clone().invert().multiply(q); if (d.w < 0) { d.x = -d.x; d.y = -d.y; d.z = -d.z; d.w = -d.w; }
      this.err = { x: l.x, y: l.y, z: l.z, tilt: 2 * d.z, roll: 2 * d.x };
      ep.kinematic(this.body);
      this._start();
    }
    if (this.phase === 'work') {
      const st = this.steps[this.si];
      this.st += dt;
      if (st.k === 'tap') this._tap(st, dt);
      else {
        // the level put down (0,28 s), read, lifted (0,22 s); the mallet held a little up over where it will hit next
        const u = st.k === 'lvDown' ? Math.max(0, 1 - this.st / st.T) : st.k === 'lvUp' ? Math.min(1, this.st / st.T) : 0;
        if (st.k === 'lvDown' && u === 0 && !this.lvTouch) { this.lvTouch = true; this.app.sfx?.play?.('tap', { vol: 0.2, at: this.target.p }); }
        this._wobble(dt); this._level(dt, u);
        const nx = this.steps.slice(this.si).find((x) => x.k === 'tap') || this.steps.slice(0, this.si).reverse().find((x) => x.k === 'tap');
        if (nx) this._hold(nx, nx.tool === 'kbutt' ? MM(20) : 0.12);
      }
      if (this.st >= st.T) {
        this.si++; this.st = 0;
        if (st.k === 'lvUp') { this.lvOn = false; this.app.concreteGear.setLevel(null); }
        if (this.si >= this.steps.length) {
          // a brick, a cinder block: the pressed-out mortar is cut off with the trowel, side by side
          if (this.sq && this.sq.order.length) { this.phase = 'trim'; this.trimT = 0; this.trimK = 0; this.app.concreteGear.ktrowelLump = 0; }
          else { this._commit(); return; }
        }
      }
    }
    if (this.phase === 'trim') {
      // the trowel: set against the face at the joint, slanted, drawn along it in 0,18 s
      const sq = this.sq, order = sq.order, g = this.app.concreteGear, T = this.fast ? 0.1 : 0.18, lead = this.fast ? 0.03 : 0.05;   // (one quick stroke a side)
      this.trimT += dt;
      const k = order[this.trimK];
      const t = Math.min(1, Math.max(0, (this.trimT - lead) / T));
      const at = sq.at(k, Math.max(0.02, t));
      sq.trim(k, t);
      g.ktrowelTilt = 1.0;
      g.ktrowelLump = Math.cbrt(sq.lump * 0.75 / Math.PI) * 1.4;
      // (its +z out of the face: yaw from the normal)
      g.set('ktrowel', at.p, Math.atan2(at.n[0], at.n[1]), this.trimT < dt * 1.5);
      if (this.trimT < dt * 1.5) this.app.sfx?.play?.('trowel_tap', { vol: 0.5, gap: 0.15, at: at.p });   // (the trowel's edge drawn along the joint)
      if (this.trimT > lead + T + 0.03) {
        this.trimK++; this.trimT = 0;
        if (this.trimK >= order.length) { this._commit(); return; }
      }
    }
    if (this.sq) {
      // the bed is pressed to where the brick is now
      const { p } = this._pose();
      this.sq.press(p.y - this.target.s.y / 2);
      const v = this.app.wallView;
      v.squeeze.geometry.dispose(); v.squeeze.geometry = this.sq.geometry(); v.squeeze.visible = true;
    }
    this._show();
  }

  _pose() { const p = new THREE.Vector3(), q = new THREE.Quaternion(); this.ep.pose(this.body, p, q); return { p, q }; }

  // where it is: the target's frame off by err (mm-sized: x along, z across, y up; tilt — about its z, along its length; roll — about its x),
  // plus `lean` (the list it is set down with) and `lift`; with pivot it stands on the bed by its low end's edge (lifted by its tilt);
  // the shiver after a tap on top of it
  _apply(lean = 0, lift = 0) {
    const e = this.err, T = this.target, s = T.s, th = e.tilt + lean; this._leanNow = lean;
    const y = e.y + lift + (this.pivot ? (s.y / 2) * (Math.cos(th) - 1) + (s.x / 2) * Math.abs(Math.sin(th)) : 0);
    const q = T.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(e.roll, 0, th, 'ZYX')));
    if (this.wob) {
      // (a blow on fresh glue / mortar: pressed in and still — no ringing; tilted to the side hit in 10–20 ms, back in ~0,1 s, no overshoot)
      const x = this.wob.t / 0.015, a = this.wob.a * x * Math.exp(1 - x); this._wobNow = a;
      q.multiply(new THREE.Quaternion().setFromAxisAngle(this.wob.ax, a));
    }
    this.from.set(e.x, y, e.z).applyQuaternion(T.q).add(T.p); this.fromQ.copy(q);
    this.ep.moveTo(this.body, this.from, q);
  }

  _wobble(dt) {
    if (this.wob && (this.wob.t += dt) > 0.25) this.wob = null;
    this._apply();
  }

  // the taps to come and the level between them, as steps: tap { at: top | high | end | side, fix: { what: k }, amp, up, down, back, rest, T,
  // tool: mallet | kbutt } · lvDown / read / lvUp { T }
  _start() {
    this.phase = 'work'; this.si = 0; this.st = 0;
    this.steps = this._plan();
  }

  _plan() {
    const r = Math.random, R = (a, b) => a + (b - a) * r(), u = this.unit, e = this.err;
    const tool = u.kind === 'brick' ? 'kbutt' : 'mallet', soft = u.kind === 'block' || u.kind === 'ublock' || u.kind === 'prop';
    // a tap: lifted (mallet: 0,2–0,35 s, the higher the longer; up to `amp` rad over its rest of 0,12; the trowel — `amp` mm), brought down in 0,06–0,09 s (faster
    // and faster: the head meets it at 2–4 m/s), one bounce off the rubber (aerated block 8–12 %, mortar 5–8 %, the trowel's butt none),
    // then a pause (`rest`: the bricklayer looks)
    let first = null;
    const tap = (at, fix, amp, rest, o = {}) => {
      if (first === null) first = amp; else amp = Math.min(amp, first * 0.95);   // (none harder than the first)
      const up = this.fast ? 0.1 : tool === 'kbutt' ? R(0.2, 0.3) : Math.min(0.35, 0.17 + 0.3 * amp + R(-0.02, 0.02)), down = this.fast ? 0.05 : tool === 'kbutt' ? R(0.05, 0.07) : Math.min(0.09, Math.max(0.05, 0.045 + amp * 0.08));
      const back = tool === 'kbutt' ? 0 : soft ? R(0.08, 0.12) : R(0.05, 0.08), bt = back ? 0.06 : 0.02;
      return { k: 'tap', at, fix, amp, up, down, back, bt, rest, tool, T: up + down + bt + rest, ...o };
    };
    const A = tool === 'kbutt' ? (a, b) => MM(R(a, b) * 60 / 0.5) : R;   // (the trowel: the swing's rad → its lift, 0,5 ↔ 60 mm)
    if (this.fast) return [tap('top', { x: 1, y: 1, z: 1, tilt: 1, roll: 1 }, tool === 'kbutt' ? MM(35) : 0.3, 0)];
    if (!this.hand) return [tap('top', { y: 0.6 }, A(0.3, 0.5), R(0.08, 0.2)), tap('high', { x: 1, y: 1, z: 1, tilt: 1, roll: 1 }, A(0.15, 0.3), 0.05)];
    if (tool === 'kbutt') {
      const n = 1 + (r() < 0.6) + (r() < 0.3), L = [];
      for (let i = 0; i < n - 1; i++) L.push(tap('top', { y: R(0.5, 0.65) }, A(0.35, 0.5), R(0.08, 0.2)));
      L.push(tap('high', { y: 1, tilt: 1, roll: 1 }, A(0.2, 0.3), 0.05));
      return L;
    }
    // a block (glue) or a cinder block (mortar): seated with 1–2 taps from above, an end or a side tapped if it is off along or across the
    // course, the level put down along its far edge and read; 1–2 taps on its high end beside the level (not on the level), then read again
    const cinder = u.kind === 'cinder', hz = Math.max(Math.abs(e.x), Math.abs(e.z)) > MM(1.5) ? 1 : 0;
    let seats = 1 + (r() < 0.5), highs = r() < 0.6 ? 2 : 1;
    while (seats + hz + highs > 4) { if (seats > 1) seats--; else highs--; }
    while (seats + hz + highs < 3) { if (seats < 2) seats++; else highs++; }
    const L = [];
    // (an uneven beat — «тук-тук … тук»: a short pause after a tap or a long one (the bricklayer looks))
    // (short and long pauses take turns — within a block and from one block to the next)
    const beat = LayJob.beat = (LayJob.beat | 0) + 1;
    for (let i = 0; i < seats; i++) {
      const last = i === seats - 1, k = cinder ? (last ? 0.7 : R(0.4, 0.6)) : last ? 0.9 : 0.6, long = (beat + i) % 2;
      L.push(tap('top', { y: k }, i ? R(0.3, 0.45) : R(0.35, 0.5), last && !hz ? 0.05 : long ? R(0.28, 0.38) : R(0.06, 0.14)));
    }
    if (hz) L.push(Math.abs(e.x) >= Math.abs(e.z) ? tap('end', { x: 1 }, R(0.25, 0.4), 0.05) : tap('side', { z: 1 }, R(0.25, 0.4), 0.05));
    if (this.lvl) L.push({ k: 'lvDown', T: 0.28 }, { k: 'read', T: 1.05 });
    if (highs === 2) L.push(tap('high', { y: 0.6, tilt: R(0.5, 0.7), roll: 0.6 }, R(0.2, 0.35), 0.05), { k: 'read', T: 0.65 });
    L.push(tap('high', { y: 1, tilt: 1, roll: 1 }, R(0.14, 0.2), 0.05));
    if (this.lvl) L.push({ k: 'read', T: 0.85 }, { k: 'lvUp', T: 0.22 });
    return L;
  }

  // where a tap hits (world point, the face's outward normal): top — the middle of its top; high — over its high end, ¼ of its length in,
  // on the near half when the level lies on it; end / side — the middle of the end / the side it is off to (pushed back from there)
  _aim(st) {
    const { p, q } = this._pose(), s = this.target.s, e = this.err;
    if (!st.pt) {
      const j = (m) => (Math.random() - 0.5) * m;
      st.pt = st.at === 'top' ? [j(MM(40)), s.y / 2, j(MM(30))]
        : st.at === 'high' ? [(e.tilt >= 0 ? 1 : -1) * s.x / 4, s.y / 2, this.lvl ? -this.lvSide0() * s.z / 4 : 0]
        : st.at === 'end' ? [(e.x >= 0 ? 1 : -1) * s.x / 2, 0, 0] : [0, 0, (e.z >= 0 ? 1 : -1) * s.z / 2];
      st.n = st.at === 'end' ? [Math.sign(st.pt[0]), 0, 0] : st.at === 'side' ? [0, 0, Math.sign(st.pt[2])] : [0, 1, 0];
    }
    return { at: new THREE.Vector3(...st.pt).applyQuaternion(q).add(p), n: new THREE.Vector3(...st.n).applyQuaternion(q) };
  }

  // the side the level lies on: the far edge from the camera (fixed once)
  lvSide0() {
    if (this.lvSide === undefined) {
      const T = this.target, nz = new THREE.Vector3(0, 0, 1).applyQuaternion(T.q), cam = this.app.camera?.position;
      this.lvSide = cam && (cam.x - T.p.x) * nz.x + (cam.z - T.p.z) * nz.z > 0 ? -1 : 1;
    }
    return this.lvSide;
  }

  // the tool held over where it hits next: the mallet up by its rest (0,12 rad), the trowel 20 mm
  _hold(st, swing) {
    const g = this.app.concreteGear, { at, n } = this._aim(st);
    if (st.tool === 'kbutt') { g.kbuttLift = swing; g.set('kbutt', at, 0); }
    else { g.malletSwing = swing; g.malletN = n.y > 0.7 ? null : n; g.set('mallet', at, 0); }
  }

  _tap(st, dt) {
    const t = this.st, rest = st.tool === 'kbutt' ? MM(20) : 0.12;
    let sw;
    if (t < st.up) sw = rest + (st.amp - rest) * Math.sin(t / st.up * Math.PI / 2);
    else if (t < st.up + st.down) { const v = (t - st.up) / st.down; sw = st.amp * (1 - v * v); }
    else {
      if (!st.hit) {
        st.hit = true;
        const e = this.err, f = st.fix;
        for (const c of Object.keys(f)) e[c] *= 1 - f[c];
        // (the sound by the force: 0,35 … 0,8; the trowel's butt — a dry knock)
        if (st.tool === 'kbutt') this.app.sfx?.play?.('trowel_tap', { vol: 0.3 + 0.5 * Math.min(1, st.amp / MM(60)), at: this.target.p });
        else this.app.sfx?.play?.('mallet', { vol: Math.min(0.8, Math.max(0.35, 0.35 + 0.45 * (st.amp - 0.1) / 0.4)) });
        // the blow: tilted to the side hit (1–2 mrad at a full swing; 0,5–1 in a course), none for a push on an end or a side
        if (st.at === 'top' || st.at === 'high') {
          const k = st.tool === 'kbutt' ? st.amp / MM(60) : st.amp / 0.5, r = new THREE.Vector3(st.pt[0], 0, st.pt[2]);
          if (r.lengthSq() < MM(5) ** 2) { const a = Math.random() * Math.PI * 2; r.set(Math.cos(a), 0, Math.sin(a)); }
          this.wob = { t: 0, a: (this.fast ? 0.0005 + 0.0005 * Math.random() : 0.001 + 0.001 * Math.random()) * Math.min(1.2, k) * (st.at === 'top' && r.length() < MM(30) ? 0.6 : 1), ax: new THREE.Vector3(0, 1, 0).cross(r).normalize() };
        }
      }
      const w = t - st.up - st.down;
      if (w < st.bt) sw = st.amp * st.back * Math.sin(Math.min(1, w / st.bt) * Math.PI);
      else { const v = Math.min(1, (w - st.bt) / Math.max(0.05, Math.min(0.12, st.rest))); sw = st.rest > 0.02 ? rest * v * v * (3 - 2 * v) : 0; }
    }
    this._wobble(dt);
    if (this.lvOn) this._level(dt, 0);
    this._hold(st, sw);
  }

  // the level on the block's top along its far edge, up — 0 on it … 1 lifted 90 mm. Its bubble: 4 mm a milliradian of tilt off the
  // target's, to the high end (the vial's window ±7 mm); viscous — second order, τ 0,13 s, ζ 0,8 (90 % of the way in ~0,4 s); in the
  // middle while it is not on the block
  _level(dt, up = 0) {
    const { p, q } = this._pose(), s = this.target.s, side = this.lvSide0();
    this.lvOn = true;
    const e = up * up * (3 - 2 * up), at = p.clone().add(new THREE.Vector3(0, s.y / 2 + MM(90) * e, side * (s.z / 2 - MM(16))).applyQuaternion(q));
    const ax = new THREE.Vector3(1, 0, 0), tilt = Math.asin(ax.clone().applyQuaternion(q).y) - Math.asin(ax.applyQuaternion(this.target.q).y);
    const want = up > 1e-3 ? 0 : tilt * 4000, w = 1 / 0.13, z = 0.8;
    if (up > 1e-3 && !this.lvTouch) { this.lvBubble = 0; this.lvV = 0; }
    this.lvBubble ??= 0; this.lvV ??= 0;
    for (let i = 0, n = Math.ceil(dt / (1 / 120)), h = dt / n; i < n; i++) {
      this.lvV += (w * w * (want - this.lvBubble) - 2 * z * w * this.lvV) * h; this.lvBubble += this.lvV * h;
    }
    this.app.concreteGear.setLevel(at, q, this.lvBubble);
  }

  _show() {
    const { p, q } = this._pose();
    this.app.wallView.live = { ...this.unit, p: p.toArray(), q: q.toArray() };
    this.app.wallView.dirty = true;
  }

  _commit() {
    const app = this.app;
    // the mallet brings it to the cord and the level: exactly where it goes (what was left
    // after the taps, a fraction of a millimetre, used to add up along a course)
    const p = this.target.p, q = this.target.q;
    app.objects.add({ ...this.unit, p: p.toArray().map((x) => +x.toFixed(6)), q: q.toArray().map((x) => +x.toFixed(6)) });
    app.journal.commit(app.clock);
    this._dispose();
    app.concreteGear.set(null);
    app.ui?.refresh();
    const w = app.objects.get(this.unit.wall), st = w && wallState(w, app.objects);
    if (st && st.cur > this.unit.row) app.ui?.toast(st.cur >= st.n ? 'Стена выложена до верха' : `Ряд ${this.unit.row + 1} готов — дальше ряд ${st.cur + 1}`);
  }

  _dispose() {
    this.done = true;
    if (this.sq) { const v = this.app.wallView; v.squeeze.visible = false; this.sq = null; }
    if (this.bedMesh) { this.bedMesh.removeFromParent(); this.bedMesh.geometry.dispose(); this.bedMesh = null; }
    this.app.concreteGear?.setLevel?.(null);
    this.ep?.dispose(); this.ep = null;
    this.app.wallView.live = null; this.app.wallView.dirty = true;
    if (this.app.physJob === this) this.app.physJob = null;
  }

  finish() { for (let i = 0; i < 600 && !this.done; i++) this.update(1 / 20); }

  abort() {
    if (this.done) return false;
    this.app.journal.cancel();
    this._dispose();
    this.app.concreteGear.set(null);
    return true;
  }
}
