import { plateOver } from '../core/pourWay.js';
import * as THREE from 'three';
import { MODEL_SCALE, M_G20 } from '../config.js';
import { FitJob, drill } from './fitJob.js';
import { isDoor, DOORS } from '../world/doors.js';
import { PORCH, PORCH_LAYERS, PORCH_TILES, porchFor, blocksOf, footprint, inPorch, PW, canopyFor, canopyMesh, CANOPIES } from '../world/porch.js';
import { houseOutside } from './pitchedTool.js';
import { FLIGHTS, FLIGHT_TEMPS } from '../world/facadeLights.js';
import { LANG } from '../i18n/i18n.js';
import { NUMBER, numberFor, numberMesh, numberOf, skinAt } from '../world/houseNumber.js';
const _ray = new THREE.Raycaster(), L = (ru, en) => (LANG === 'en' ? en : ru);

// The house's outside (porch.js): «Экстерьер» → the porch at a door, stage by stage, and the canopy over
// it. A touch near a door starts its porch (the pit dug); each next stage — a touch on the porch.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const NAME = Object.fromEntries(PORCH_LAYERS), ORDER = PORCH_LAYERS.map(([k]) => k);

export class ExtWork {
  constructor(app) { this.app = app; this.drag = null; }
  get what() { const w = this.app.settings.extWhat; return w === 'canopy' || w === 'number' || w === 'porch' ? w : 'light'; }   // (the porch: off the menu for now)
  get lightKind() { return FLIGHTS[this.app.settings.flKind] ? this.app.settings.flKind : 'sconce'; }
  get lightTemp() { return FLIGHT_TEMPS[this.app.settings.flTemp] ? this.app.settings.flTemp : 'warm'; }
  // the house's surface under the finger: the point and its normal (the walls, the facades, the slabs, the roofs)
  _hit(e) {
    if (!e || e.clientX === undefined) return null;
    const app = this.app; _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const h = _ray.intersectObject(app.wallView.group, true).find((q) => shown(q.object) && !q.object.userData.noPick && !q.object.userData.glow && q.face);
    if (!h) return null;
    const n = h.face.normal.clone();
    if (h.instanceId != null && h.object.isInstancedMesh) { const m = new THREE.Matrix4(); h.object.getMatrixAt(h.instanceId, m); n.transformDirection(m); }
    n.transformDirection(h.object.matrixWorld);
    if (n.dot(_ray.ray.direction) > 0) n.negate();
    return { p: h.point.clone(), n: n.normalize() };
  }
  get layer() { return NAME[this.app.settings.porchLayer] ? this.app.settings.porchLayer : 'dig'; }
  get tile() { return PORCH_TILES[this.app.settings.porchTile] ? this.app.settings.porchTile : 'porc_anthracite'; }
  get view() { return this.app.gardenView; }
  toast(m) { this.app.ui?.toast(m); }
  // the outside door nearest the touch (not a garage's), within 2.5 m
  _door(p) {
    let best = null, bd = MM(2500);
    for (const w of this.app.objects.all('window')) {
      if (!isDoor(w.key) || DOORS[w.key].garage) continue;
      const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < bd) bd = d, best = w;
    }
    return best;
  }
  _porch(p) { return this.app.objects.all('porch').find((r) => inPorch(r, p.x, p.z, 400)) || null; }
  down(p, e) {
    if (this.app.physJob) return true;
    if (this.what === 'canopy') { this._canopy(p); return true; }
    if (this.what === 'number') { this._number(p); return true; }
    if (this.what === 'light') return this._lightDown(p, e);
    const L = this.layer;
    let r = this._porch(p);
    if (!r) {
      const door = this._door(p);
      if (!door) { this.toast('Коснитесь у входной двери — крыльцо строят к ней'); return true; }
      if (this.app.objects.all('porch').some((q) => q.door === door.id)) { this.toast('У этой двери крыльцо уже есть'); return true; }
      if (L !== 'dig') { this.toast('Сначала «1 · Котлован»: коснитесь у входной двери'); return true; }
      this._dig(door);
      return true;
    }
    const d = r.done || {}, i = ORDER.indexOf(L);
    if (d[L]) { this.toast(`${NAME[L]} — уже сделано${this.next(r)[0] ? `. Дальше «${ORDER.indexOf(this.next(r)[0]) + 1} · ${this.next(r)[1]}»` : ''}`); return true; }
    for (let k = 0; k < i; k++) if (!d[ORDER[k]]) { this.toast(`Сначала «${k + 1} · ${NAME[ORDER[k]]}»`); return true; }
    ({ grav: () => this._grav(r), form: () => this._form(r), conc: () => this._conc(r), strip: () => this._strip(r), tile: () => this._tile(r) })[L]?.();
    return true;
  }
  move(p, e) {
    const d = this.drag; if (!d) return;
    const h = this._hit(e); if (!h) return;
    const last = d.pts.at(-1);
    if (Math.hypot(h.p.x - last[0], h.p.y - last[1], h.p.z - last[2]) < MM(120)) return;
    d.pts.push([h.p.x, h.p.y, h.p.z, h.n.x, h.n.y, h.n.z].map((v) => +v.toFixed(6)));
    this.app.ui?.showMeasure?.(`Светодиодная лента: ${(this._len(d.pts) / S / 1000).toFixed(1).replace('.', ',')} м — отпустите`);
  }
  up() {
    const d = this.drag; this.drag = null;
    if (!d) return;
    this.app.ui?.hideMeasure?.();
    if (d.pts.length < 2 || this._len(d.pts) < MM(300)) { this.toast('Ведите пальцем по фасаду, под свесом или по краю плиты — там ляжет лента'); return; }
    this._install({ kind: 'led', pts: d.pts, temp: this.lightTemp });
  }
  interrupt() { if (this.drag) this.app.ui?.hideMeasure?.(); this.drag = null; }
  _len(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return s; }
  // a light: where the finger is on the house (a wall for a fixture on it, a soffit's underside for a
  // downlight), a strip drawn along, the step lights into a porch
  _lightDown(p, e) {
    const app = this.app, kind = this.lightKind, temp = this.lightTemp, K = FLIGHTS[kind];
    if (app.physJob) return true;
    if (kind === 'steps') {
      const r = app.objects.all('porch').find((q) => inPorch(q, p.x, p.z, 400));
      if (!r) { this.toast('Коснитесь крыльца — свет встроят в подступенки'); return true; }
      if (!(r.done || {}).tile) { this.toast('Подсветку ступеней ставят в облицовку: сначала крыльцо до «6 · Облицовка»'); return true; }
      if (app.objects.all('flight').some((q) => q.porch === r.id)) { this.toast('У этого крыльца подсветка уже есть'); return true; }
      this._install({ kind, porch: r.id, temp, p: [r.o[0], r.g, r.o[1]], n: [r.nrm[0], 0, r.nrm[1]] });
      return true;
    }
    const h = this._hit(e);
    if (kind === 'led') {
      if (!h) { this.toast('Ведите пальцем по стене, свесу или краю плиты'); return true; }
      this.drag = { pts: [[h.p.x, h.p.y, h.p.z, h.n.x, h.n.y, h.n.z].map((v) => +v.toFixed(6))] };
      return true;
    }
    if (!h) { this.toast(K.on === 'ceiling' ? 'Коснитесь низа свеса кровли или плиты — туда врежут светильник' : 'Коснитесь стены дома — туда повесят светильник'); return true; }
    if (K.on === 'wall' && Math.abs(h.n.y) > 0.4) { this.toast('Этот светильник — на стену: коснитесь стены'); return true; }
    if (K.on === 'ceiling' && h.n.y > -0.6) { this.toast('Точечный светильник врезают в софит: коснитесь низа свеса или плиты снизу'); return true; }
    // (an uplight: at the wall's foot, under where the finger touched)
    const at = kind === 'uplight' ? new THREE.Vector3(h.p.x, h.p.y, h.p.z) : h.p;
    this._install({ kind, p: [at.x, at.y, at.z].map((v) => +v.toFixed(6)), n: [h.n.x, h.n.y, h.n.z].map((v) => +v.toFixed(5)), temp });
    return true;
  }
  _install(rec) {
    const app = this.app, K = FLIGHTS[rec.kind];
    app.journal.begin('flight', {}, app.clock);
    const r = app.objects.add({ type: 'flight', ...rec }), key = 'X' + r.id, steps = [];
    this.view.setAnim(key, { appear: 0, len: 0 });
    if (rec.kind === 'led') {
      const L = this._len(rec.pts);
      steps.push([Math.max(1, L / MM(1000) * 0.35), (u) => this.view.setAnim(key, { len: L * u, appear: 1 })]);
    } else {
      const p = new THREE.Vector3(...rec.p), n = new THREE.Vector3(...rec.n);
      if (rec.kind !== 'steps' && rec.kind !== 'uplight') steps.push(drill(app, p, n, 0.4, 60), drill(app, p.clone().add(new THREE.Vector3(0, rec.kind === 'downlight' ? 0 : MM(60), 0)), n, 0.3, 60));
      steps.push([0.6, (u) => this.view.setAnim(key, { appear: u * u * (3 - 2 * u), len: 1e9 })]);
    }
    new FitJob(app, { steps, parts: [], onAbort: () => { app.journal.cancel(); this.view.setAnim(key, null); }, commit: () => {
      app.journal.commit(app.clock); this.view.setAnim(key, null);
      this.toast(rec.kind === 'led' ? `Светодиодная лента ${(this._len(rec.pts) / S / 1000).toFixed(1).replace('.', ',')} м в алюминиевом профиле с рассеивателем — включится в сумерках` : `${K.name}: ${FLIGHT_TEMPS[rec.temp][0].toLowerCase()} — кабель в гофре, включится в сумерках`);
    } });
  }
  _cells(r, pad) {
    const t = this.app.terrain, [a0, a1, d0, d1] = footprint(r), cs = [PW(r, a0 - pad, d0), PW(r, a1 + pad, d0), PW(r, a0 - pad, d1 + pad), PW(r, a1 + pad, d1 + pad)];
    const box = [Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[1])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1]))];
    const out = [], ix0 = Math.max(0, Math.floor(t.toCellX(box[0]))), ix1 = Math.min(t.rx, Math.ceil(t.toCellX(box[2]))), iz0 = Math.max(0, Math.floor(t.toCellZ(box[1]))), iz1 = Math.min(t.rz, Math.ceil(t.toCellZ(box[3])));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (inPorch(r, x, z, pad)) out.push([iz * t.nx + ix, x, z, ((x - r.o[0]) * r.nrm[0] + (z - r.o[1]) * r.nrm[1]) / S]); }
    out.box = box; out.ib = [ix0, iz0, ix1, iz1];
    return out;
  }
  _done(r, k) { this.app.objects.update(r.id, { done: { ...(this.app.objects.get(r.id).done || {}), [k]: 1 } }); }
  _job(steps, r, msg, abort = null) {
    const app = this.app;
    new FitJob(app, { steps, parts: [], onAbort: () => { app.journal.cancel(); this.view.setAnim('R' + r.id, null); abort?.(); }, commit: () => { app.journal.commit(app.clock); this.view.setAnim('R' + r.id, null); this.toast(msg); } });
  }
  // 1 · the pit under the porch: 300 deep, dug from the wall out
  _dig(door) {
    const app = this.app, t = app.terrain, g0 = (() => { const out = [Math.sin(door.yaw), Math.cos(door.yaw)], x = door.x + out[0] * MM(1200), z = door.z + out[1] * MM(1200); return t.inside(x, z) ? t.heightAt(x, z) : 0.1; })();
    const base = porchFor(door, g0);
    if (base.H > 2200) { this.toast('Порог выше 2,2 м над землёй — для такого крыльца нужен проект с лестничным маршем'); return; }
    app.journal.begin('porch-dig', {}, app.clock);
    const r = app.objects.add({ type: 'porch', door: door.id, ...base, tile: this.tile, done: {} });
    const cells = this._cells(r, 150), y = r.g - MM(PORCH.dig), D1 = footprint(r)[3] + 150, rr = Math.random;
    const steps = [[Math.max(1.5, D1 / 1000 * 0.9), (u) => {
      const front = -200 + (D1 + 400) * u;
      for (const c of cells) if (c[3] < front) { const want = Math.max(y, r.g - MM(PORCH.dig) * Math.min(1, (front - c[3]) / 350)); t.scoop(c[1], c[2], MM(40), want, r.g, () => true, c[0]); }
      if (rr() < 0.4) { const [x, z] = PW(r, (rr() - 0.5) * r.W, Math.max(0, front - 200)); app.particles?.emit(new THREE.Vector3(x, r.g, z), new THREE.Vector3((rr() - 0.5) * 0.1, 0.18, (rr() - 0.5) * 0.1), 0, MM(30), 0, 0, 0); }
      if (rr() < 0.12) app.sfx?.play?.('shovel_dig');
      if (u >= 1) { t.levelTo((x, z) => inPorch(r, x, z, 150), y, cells.box); this._done(r, 'dig'); }
    }]];
    this._job(steps, r, `Крыльцо ${(r.W / 1000).toFixed(1)} × ${((r.D + r.n * r.run) / 1000).toFixed(1)} м: площадка и ${r.n} ступ. по ${r.rise} мм; котлован 300 мм вынут. Дальше «2 · Щебень»`.replace(/(\d)\.(\d)/g, '$1,$2'));
  }
  // 2 · crushed stone 150, rammed
  _grav(r) {
    const app = this.app, t = app.terrain, cells = this._cells(r, 150), y = r.g - MM(PORCH.grav), D1 = footprint(r)[3];
    app.journal.begin('porch-grav', {}, app.clock);
    const inn = new Set(Array.from(cells, (c) => c[0])), spot = (q) => { const k = Math.min(3, Math.floor(q)), f = q - k, s = k % 2 ? -1 : 1; return [...PW(r, s * r.W / 4, (k % 2 ? 1 - f : f) * (D1 - 200) + 100), Math.atan2(r.nrm[0] * s, r.nrm[1] * s)]; }; let was = 0;
    const steps = [[1.6, (u) => {
      const front = -200 + (D1 + 500) * u;
      for (const c of cells) if (c[3] < front) { const h = t.hAt(c[0]); if (h < y) t._push(c[0], y - h, M_G20); }
      t._touch(...cells.ib);
    }], [2, (u) => {
      const k = Math.floor(u * 4), [x, z] = spot(u * 4);
      app.concreteGear.plateOn = u < 1; app.concreteGear.set(u < 1 ? 'plate' : null, new THREE.Vector3(x, y, z), Math.atan2(r.nrm[0] * (k % 2 ? -1 : 1), r.nrm[1] * (k % 2 ? -1 : 1)), u === 0);
      plateOver(t, spot, was, Math.min(3.999, u * 4), MM(r.W / 4 + 150), (i) => { if (inn.has(i)) t.comp[i] = 1; }, MM(240), Math.ceil((u * 4 - was) * D1 / 100)); was = Math.min(3.999, u * 4);
      app.sfx?.engine?.('compactor', u < 1 ? 0.6 : 0);
    }]];
    steps.push([0, () => { this._done(r, 'grav'); }]);
    this._job(steps, r, 'Щебень 150 мм утрамбован виброплитой. Дальше «3 · Опалубка»', () => app.concreteGear.set(null));
  }
  // 3 · the formwork boards, nailed up one after another
  _form(r) {
    const app = this.app;
    app.journal.begin('porch-form', {}, app.clock);
    const steps = [[2.2, (u, job) => { this.view.setAnim('R' + r.id, { form: u }); const k = Math.floor(u * 10); if (k !== job._k) { job._k = k; app.sfx?.play?.('hammer_nail'); } }], [0, () => this._done(r, 'form')]];
    this._job(steps, r, 'Опалубка: боковые щиты по профилю ступеней, доска на каждый подступенок, колья и распорки. Дальше «4 · Бетон»');
  }
  // 4 · the concrete: from the bottom up, the hose moving over the forms
  _conc(r) {
    const app = this.app, gear = app.concreteGear, B = blocksOf(r);
    app.journal.begin('porch-conc', {}, app.clock);
    const steps = [[Math.max(2.5, r.H / 1000 * 4), (u) => {
      const fill = -PORCH.grav + (r.H + PORCH.grav) * u;
      this.view.setAnim('R' + r.id, { fill, form: 1 });
      // (the hose over the block being filled: the highest still open)
      const open = B.filter((b) => b[4] > fill - 1), b = open.at(-1) || B[0], [x, z] = PW(r, Math.sin(u * 30) * r.W * 0.35, (b[2] + b[3]) / 2);
      gear.set(u < 1 ? 'hose' : null, new THREE.Vector3(x, r.g + MM(Math.min(fill, b[4])), z), 0, u === 0);
      if (Math.random() < 0.25) app.sfx?.pour?.(0.4, 'concrete_splat');
    }], [0, () => this._done(r, 'conc')]];
    this._job(steps, r, `Бетон В25 залит: ${this._vol(r).toFixed(2).replace('.', ',')} м³, ступени выровнены кельмой. Дальше «5 · Распалубка» (когда бетон наберёт прочность)`, () => gear.set(null));
  }
  _vol(r) { return blocksOf(r).reduce((s, [a0, a1, d0, d1, top]) => s + (a1 - a0) * (d1 - d0) * ((top + PORCH.grav) / 1e9), 0); }
  // 5 · the boards off
  _strip(r) {
    const app = this.app;
    app.journal.begin('porch-strip', {}, app.clock);
    const steps = [[1.6, (u, job) => { this.view.setAnim('R' + r.id, { form: 1 - u, strip: true }); const k = Math.floor(u * 8); if (k !== job._k) { job._k = k; app.sfx?.play?.(k % 3 ? 'plank' : 'crowbar'); } }], [0, () => this._done(r, 'strip')]];
    this._job(steps, r, 'Опалубку сняли. Дальше «6 · Облицовка»');
  }
  // 6 · the tiles, from the bottom step up to the landing
  _tile(r) {
    const app = this.app, n = blocksOf(r).length, tile = this.tile;
    app.journal.begin('porch-tile', {}, app.clock);
    if (r.tile !== tile) app.objects.update(r.id, { tile });
    const steps = [[Math.max(2, n * 0.7), (u, job) => { this.view.setAnim('R' + r.id, { tile: u * (n + 0.999) }); const k = Math.floor(u * n * 4); if (k !== job._k) { job._k = k; app.sfx?.play?.('tile'); } }], [0, () => this._done(r, 'tile')]];
    this._job(steps, r, `Облицовка «${PORCH_TILES[tile][0]}» на клею, на ступенях — противоскользящая полоса${r.n > 3 ? '; поручни из нержавейки с двух сторон' : ''}. Крыльцо готово`);
  }
  // the wall by a door: { o, u, nrm, … } (porch.js canopyFor), its out side away from the house — a door's turn may look in
  _wall(door, style) {
    const rec = canopyFor(door, style), out = houseOutside(this.app), tx = rec.o[0] + rec.nrm[0] * MM(800), tz = rec.o[1] + rec.nrm[1] * MM(800);
    if (out && out(tx, tz) !== true && out(rec.o[0] - rec.nrm[0] * MM(1100), rec.o[1] - rec.nrm[1] * MM(1100)) === true) { const th = MM(door.t || 300); rec.nrm = rec.nrm.map((v) => -v); rec.u = rec.u.map((v) => -v); rec.o = [+(rec.o[0] + rec.nrm[0] * th).toFixed(6), +(rec.o[1] + rec.nrm[1] * th).toFixed(6)]; }
    return rec;
  }
  hung(type, door) { return this.app.objects.all(type).some((q) => q.door === door.id); }
  // the canopy over a door: the anchors drilled, the brackets bolted, the glass laid on
  _canopy(p) {
    const door = this._door(p);
    if (!door) { this.toast('Коснитесь у входной двери — козырёк вешают над ней'); return; }
    if (this.hung('canopy', door)) { this.toast('Над этой дверью козырёк уже есть'); return; }
    this.hangCanopy(door, CANOPIES[this.app.settings.canopyStyle] ? this.app.settings.canopyStyle : 'glass');
  }
  hangCanopy(door, style, quiet = false) {
    const app = this.app, rec = { type: 'canopy', door: door.id, ...this._wall(door, style) }, n = new THREE.Vector3(rec.nrm[0], 0, rec.nrm[1]), skin = skinAt(app, rec.o, rec.nrm, rec.y);
    app.journal.begin('canopy', {}, app.clock);
    const r = app.objects.add(rec), key = 'C' + r.id, steps = [];
    this.view.setAnim(key, { anchors: 0, brackets: 0, glass: 0, flash: 0 });
    // (the holes where its anchors go: drilled one by one, through the facade into the wall)
    const tmp = canopyMesh(rec); tmp.position.addScaledVector(n, skin); tmp.updateMatrixWorld(true);
    tmp.userData.parts.anchors.forEach((o, i) => { const p0 = o.getWorldPosition(new THREE.Vector3()); steps.push(drill(app, p0, n, 0.4, 90), [0, () => this.view.setAnim(key, { anchors: i + 1 })]); });
    const nA = tmp.userData.parts.anchors.length;
    steps.push([1, (u) => this.view.setAnim(key, { anchors: nA, brackets: u })]);
    steps.push([1.2, (u) => this.view.setAnim(key, { anchors: nA, brackets: 1, glass: u })]);
    if (tmp.userData.parts.flash) steps.push([0.4, (u) => this.view.setAnim(key, { anchors: nA, brackets: 1, glass: 1, flash: u })]);
    new FitJob(app, { steps, parts: [], onAbort: () => { app.journal.cancel(); this.view.setAnim(key, null); }, commit: () => {
      app.journal.commit(app.clock); this.view.setAnim(key, null);
      if (!quiet) this.toast(`${CANOPIES[style].name} ${(rec.W / 1000).toFixed(1)} × ${(rec.P / 1000).toFixed(1)} м: ${({ glass: 'кронштейны из нержавейки с тягами, триплекс 8+8 мм', arch: 'стальные арки, поликарбонат 8 мм', metal: 'каркас из трубы 40 × 40, металлочерепица', gable: 'брус, подкосы, гибкая черепица', slab: 'скрытый стальной каркас, композитные панели, подсветка' })[style]}; химические анкеры М12`.replace(/(\d)\.(\d)/g, '$1,$2'));
    } });
  }
  // the house's number by a door: four holes, the spacers in, the plate on them (houseNumber.js)
  _number(p) {
    const door = this._door(p);
    if (!door) { this.toast(L('Коснитесь у входной двери: номер вешают рядом с ней', 'Tap by the entrance door: the number goes beside it')); return; }
    if (this.hung('number', door)) { this.toast(L('У этой двери номер уже есть', 'This door has its number already')); return; }
    if (!this.hangNumber(door)) this.toast(L('Рядом с дверью нет свободной стены', 'There is no free wall beside the door'));
  }
  hangNumber(door, quiet = false) {
    const app = this.app, at = numberFor(app, door, this._wall(door)); if (!at) return false;
    const rec = { type: 'number', door: door.id, n: numberOf(app, door), ...at }, n = new THREE.Vector3(at.nrm[0], 0, at.nrm[1]), skin = skinAt(app, at.o, at.nrm, at.y), steps = [];
    app.journal.begin('number', {}, app.clock); const r = app.objects.add(rec), key = 'N' + r.id; this.view.setAnim(key, { posts: 0, plate: 0 });
    const tmp = numberMesh(rec); tmp.position.addScaledVector(n, skin); tmp.updateMatrixWorld(true);
    const pm = new THREE.Matrix4(); [0, 1, 2, 3].forEach((i) => { tmp.userData.parts.posts.getMatrixAt(i, pm); const p0 = new THREE.Vector3().setFromMatrixPosition(pm).applyMatrix4(tmp.matrixWorld).addScaledVector(n, -MM(NUMBER.gap / 2)); steps.push(drill(app, p0, n, 0.3, 60), [0, () => this.view.setAnim(key, { posts: i + 1, plate: 0 })]); });
    steps.push([0.6, (u) => this.view.setAnim(key, { posts: 4, plate: u * (2 - u) })]);
    new FitJob(app, { steps, parts: [], onAbort: () => { app.journal.cancel(); this.view.setAnim(key, null); }, commit: () => { app.journal.commit(app.clock); this.view.setAnim(key, null); if (!quiet) this.toast(L(`Номер ${rec.n}: табличка на четырёх стойках`, `Number ${rec.n}: a plate on four spacers`)); } });
    return true;
  }
  next(r = this.app.objects.all('porch').at(-1)) {
    if (this.what === 'number') return [null, this.status()];
    if (this.what === 'canopy') return [null, 'Коснитесь у двери — козырёк над входом'];
    if (this.what === 'light') return [null, this.status()];
    if (!r) return ['dig', 'Коснитесь у входной двери — начнём крыльцо'];
    const d = r.done || {};
    for (const k of ORDER) if (!d[k]) return [k, NAME[k]];
    return [null, 'Крыльцо готово'];
  }
  status() {
    if (this.what === 'number') return L('Коснитесь у входной двери: рядом повесят номер дома', 'Tap by the entrance door: the house number goes beside it');
    if (this.what === 'canopy') return `Коснитесь у входной двери — над ней повесят козырёк: ${(CANOPIES[this.app.settings.canopyStyle] || CANOPIES.glass).name.toLowerCase()}`;
    if (this.what === 'light') return { sconce: 'Коснитесь стены — бра светит вверх и вниз', cube: 'Коснитесь стены — настенный куб светит вниз', downlight: 'Коснитесь низа свеса или плиты — врежут точечный светильник', uplight: 'Коснитесь стены у земли — прожектор в землю подсветит фасад снизу', led: 'Ведите пальцем по фасаду, под свесом или по краю плиты — ляжет светодиодная лента', steps: 'Коснитесь крыльца — свет в каждый подступенок' }[this.lightKind] || 'Коснитесь стены дома — туда повесят светильник (дрель, анкеры, провод в стене)';
    return {
      dig: 'Коснитесь у входной двери — крыльцо по её порогу: площадка 1,2 м и ступени до земли; котлован 300 мм',
      grav: 'Коснитесь крыльца — щебень 150 мм с трамбовкой',
      form: 'Коснитесь крыльца — опалубка ступеней',
      conc: 'Коснитесь крыльца — бетон снизу вверх',
      strip: 'Коснитесь крыльца — снять опалубку',
      tile: `Коснитесь крыльца — облицовка «${PORCH_TILES[this.tile][0]}»`,
    }[this.layer];
  }
  // «Готово»: the house lived in — the rooms behind its windows furnished, the lamps lit at dusk; again: gone
  ready() {
    const app = this.app, r = app.objects.all('interior')[0];
    if (r) { app.journal.act('interior-off', {}, app.clock, () => app.objects.remove(r.id)); this.toast('Интерьер убрали — снова стройка'); return false; }
    if (!app.objects.all('window').length) { this.toast('Сначала поставьте окна — интерьер видно через них'); return false; }
    app.journal.act('interior', {}, app.clock, () => app.objects.add({ type: 'interior', seed: 1 + Math.floor(Math.random() * 1e6) }));
    this.toast('Готово! В доме живут: мебель, шторы, вечером горит свет');
    return true;
  }
  // another set of dice for the rooms: other styles, layouts, pieces, colours
  reroll() {
    const app = this.app, r = app.objects.all('interior')[0];
    if (!r) return this.ready();
    app.journal.act('interior-reroll', {}, app.clock, () => app.objects.update(r.id, { seed: 1 + Math.floor(Math.random() * 1e6) }));
    this.toast('Новый интерьер: другие стили, мебель и цвета');
    return true;
  }
  remove(id) {
    const app = this.app, r = app.objects.get(id); if (!r) return;
    app.journal.act(r.type + '-remove', {}, app.clock, () => app.objects.remove(id));
    this.toast(r.type === 'canopy' ? 'Козырёк сняли' : r.type === 'number' ? L('Номер сняли', 'The number is off') : r.type === 'flight' ? 'Светильник сняли' : 'Крыльцо убрали');
  }
}
