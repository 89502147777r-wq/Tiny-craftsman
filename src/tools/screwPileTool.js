import * as THREE from 'three';
import { wallUnits } from '../world/timberWalls.js';
import { FitJob, ease, wait } from './fitJob.js';
import { tameGlass } from '../world/machines/models.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LANG } from '../i18n/i18n.js';
import { MODEL_SCALE } from '../config.js';
import { PILE, DEP, mats, pileGroup, headGroup, leverGroup, groundPatch, heapMesh, spotsOf, beamsOf, tubeTop, topMax } from '../world/screwPiles.js';

// «Фундамент → Винтовые сваи»: the finger sets out the house from corner to corner (a peg at every pile); then each stage by a touch on
// a pile, or the whole field one after another («Всё поле»). Each pile is an entry of its own in the journal: undo takes the last one.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const T = (ru, en) => (LANG === 'en' ? en : ru), dec = (v, n = 1) => { const s = (v / 1000).toFixed(n); return LANG === 'en' ? s : s.replace('.', ','); };
const UP = new THREE.Vector3(0, 1, 0), _ray = new THREE.Raycaster();
export const STAGES = [['mark', 'Разметка', 'Set out'], ['screw', 'Завинтить', 'Screw in'], ['cut', 'Срезать в уровень', 'Cut to level'], ['fill', 'Заполнить', 'Fill'], ['head', 'Оголовки', 'Heads']];
const NEED = { screw: 0, cut: 1, fill: 2, head: 3 };

export class ScrewPileTool {
  constructor(app) { this.app = app; this.drag = null; this.queue = []; }
  get busy() { return !!this.drag; }
  get stage() { const s = this.app.settings.spStage; return s === 'del' || STAGES.some(([k]) => k === s) ? s : 'mark'; }
  get step() { return Math.max(PILE.steps[0], Math.min(PILE.steps[1], +this.app.settings.spStep || PILE.step)); }
  get up0() { return Math.max(PILE.ups[0], Math.min(PILE.ups[1], +this.app.settings.spUp || PILE.up)); }
  get V() { return this.app.spileView; }
  all() { return this.app.objects.all('spile'); }
  toast(m) { this.app.ui?.toast(m); }
  _act(k, fn) { return this.app.journal.act(k, {}, this.app.clock, fn); }
  blocksOrbit() { return this.stage === 'mark'; }

  // ---- the setting-out ----
  // a corner under the finger: on a pile standing there, in line with one, else as it is
  _snap(p) {
    let x = p.x, z = p.z, dx = MM(350), dz = MM(350);
    const L = this.all(), on = L.map((r) => [Math.hypot(r.x - p.x, r.z - p.z), r]).sort((a, b) => a[0] - b[0])[0];
    if (on && on[0] < MM(600)) return { x: on[1].x, z: on[1].z };
    for (const r of L) { if (Math.abs(r.x - p.x) < dx) { dx = Math.abs(r.x - p.x); x = r.x; } if (Math.abs(r.z - p.z) < dz) { dz = Math.abs(r.z - p.z); z = r.z; } }
    return { x, z };
  }
  // what a field between two corners is: its piles, or why it can't be
  plan(a, b0) {
    const app = this.app, t = app.terrain, O = app.objects, all = this.all(), R = MM(100), b = { ...b0 };
    // (the sides in whole 100 mm, unless the corner is held by a pile)
    if (!all.some((r) => Math.abs(r.x - b.x) < 1e-6)) b.x = a.x + Math.round((b.x - a.x) / R) * R;
    if (!all.some((r) => Math.abs(r.z - b.z) < 1e-6)) b.z = a.z + Math.round((b.z - a.z) / R) * R;
    const f = { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }, w = (f.x1 - f.x0) / S, d = (f.z1 - f.z0) / S;
    if (w < 1500 || d < 1500) return { f, w, d, list: [], why: T('Меньше 1,5 м — ведите дальше', 'Under 1.5 m — drag further') };
    let why = null; const near = MM(3 * PILE.blade), out = [];
    // (a pile shared with the field beside it stands already; between its piles on the same beam no other goes)
    const beams = O.all('spfield').flatMap(beamsOf), onBeam = (x, z) => beams.some(([p, q, u, v]) => { const L = Math.hypot(u - p, v - q), k = ((x - p) * (u - p) + (z - q) * (v - q)) / L; return k > -MM(20) && k < L + MM(20) && Math.abs((x - p) * (v - q) - (z - q) * (u - p)) / L < MM(50); });
    for (const [x, z, corner] of spotsOf(f, this.step)) {
      const q = all.map((r) => Math.hypot(r.x - x, r.z - z)).sort((m, n) => m - n)[0] ?? Infinity;
      if (q < MM(60)) continue;
      if (!corner && onBeam(x, z)) continue;
      if (q < near) { if (!corner) continue; why ||= T('Угол ближе 0,9 м к другой свае — лопасти разрыхлят грунт друг другу. Ведите угол на неё', 'A corner within 0.9 m of another pile — the blades would loosen each other’s soil. Bring it onto that pile'); }
      if (!t.inside(x, z) || Math.abs(x) > t.halfX - MM(400) || Math.abs(z) > t.halfZ - MM(400)) { why ||= T('За краем участка', 'Off the plot'); out.push({ x, z, g: t.heightAt(Math.max(-t.halfX, Math.min(t.halfX, x)), Math.max(-t.halfZ, Math.min(t.halfZ, z))) }); continue; }
      const g = t.heightAt(x, z), c = t.conc[t.index(x, z)] > 1e-6; if (c) why ||= T('Там бетон — свая в него не ввинтится', 'There is concrete — a pile won’t screw into it');
      out.push({ x, z, g });
    }
    const box = (r, x = r.x, z = r.z) => x > f.x0 - MM(500) && x < f.x1 + MM(500) && z > f.z0 - MM(500) && z < f.z1 + MM(500);
    if (!why && (wallUnits(O).some((u) => u.p && box(u, u.p[0], u.p[2])) || ['column', 'siteprop', 'vehicle', 'stock', 'lift', 'pool'].some((k) => O.all(k).some((r) => r.x != null && box(r))))) why = T('Место занято — уберите оттуда материалы и постройки', 'The place is taken — clear the materials and buildings off it');
    if (!why && !out.length) why = T('Сваи здесь уже размечены', 'The piles are set out here already');
    // one level for the whole house: the field beside it gives its own; else over the highest ground
    const gs = out.map((q) => q.g), hi = Math.max(...gs), lo = Math.min(...gs), by = O.all('spfield').find((o) => f.x0 < o.x1 + MM(60) && f.x1 > o.x0 - MM(60) && f.z0 < o.z1 + MM(60) && f.z1 > o.z0 - MM(60));
    const top = by ? by.top : hi + MM(this.up0);
    if (!why && by && (top - hi) / S < PILE.ups[0] - 5) why = T('Земля здесь выше: до соседней обвязки меньше 300 мм — сначала срежьте её', 'The ground is higher here: under 300 mm to the level next door — cut it down first');
    if (!why && by && O.all('sill').some((q) => { const x = q.d === 'x', s = Math.max(q.s0, Math.min(q.s1, x ? by.x0 : by.z0)); return (x ? q.c : s) > by.z0 - MM(300) && (x ? q.c : s) < by.z1 + MM(300) && (x ? s : q.c) > by.x0 - MM(300) && (x ? s : q.c) < by.x1 + MM(300); })) why = T('Здесь уже лежит обвязка: сначала снимите её («Обвязка → Удалить») — углы и стыки разметят заново', 'The bottom beams lie here already: take them off first (“Bottom beams → Delete”) — the corners and joints will be set out anew');
    const L = PILE.lens.find((v) => v >= DEP + (top - lo) / S + PILE.over); if (!why && !L) why = T('Слишком большой перепад земли — выровняйте участок', 'The ground falls too much — level the plot');
    return { f: { ...f, top }, w, d, list: out, L: L || PILE.lens.at(-1), why, by };
  }
  down(p, e) {
    const app = this.app;
    if (app.physJob?.fit) app.physJob.finish();
    if (app.physJob) return true;
    if (this.stage === 'mark') { if (!p) return true; this.drag = { a: this._snap(p) }; this._show(p); return true; }
    const r = this.pick(p, e); if (!r) return false;   // (no pile there: the finger turns the camera)
    if (this.stage === 'del') this.remove(r.id); else this.work([r]);
    return true;
  }
  _show(p) {
    const D = this.drag, P = (D.P = this.plan(D.a, this._snap(p)));
    this.V.setGhost(P.list.length ? P.list : [{ x: D.a.x, z: D.a.z, g: this.app.terrain.heightAt(D.a.x, D.a.z) }], !P.why);
    this.app.ui?.showMeasure?.(P.why || T(`${dec(P.w)} × ${dec(P.d)} м · свай: ${P.list.length}`, `${dec(P.w)} × ${dec(P.d)} m · piles: ${P.list.length}`));
  }
  move(p) { if (this.drag && p) this._show(p); }
  up() {
    const P = this.drag?.P; this.interrupt(); if (!P) return;
    if (P.why) { this.toast(P.why); return; }
    this.setOut(P);
    this.toast(T(`${dec(P.w)} × ${dec(P.d)} м: ${P.list.length} свай Ø108, лопасть Ø300, длина ${dec(P.L)} м, шаг до ${dec(this.step)} м; срез — ${Math.round((P.f.top - Math.max(...P.list.map((q) => q.g))) / S)} мм над землёй. Г-образный дом — второй прямоугольник от любой сваи. Дальше «Завинтить»`,
      `${dec(P.w)} × ${dec(P.d)} m: ${P.list.length} piles Ø108, blade Ø300, ${dec(P.L)} m long, up to ${dec(this.step)} m apart; cut ${Math.round((P.f.top - Math.max(...P.list.map((q) => q.g))) / S)} mm over the ground. An L-shaped house — a second rectangle from any pile. Next “Screw in”`));
  }
  setOut(P) {
    const n = (v) => +v.toFixed(6);
    this.app.sfx?.seq?.(['hammer_nail', 'hammer_nail', 'cord'], 0.2);
    this._act('spile-mark', () => { const f = this.app.objects.add({ type: 'spfield', x0: n(P.f.x0), z0: n(P.f.z0), x1: n(P.f.x1), z1: n(P.f.z1), top: n(P.f.top) }); for (const q of P.list) this.app.objects.add({ type: 'spile', x: n(q.x), z: n(q.z), g: n(q.g), dep: DEP, L: P.L, top: n(P.f.top), stage: 0, f: f.id }); });
  }
  interrupt() { this.drag = null; this.V?.setGhost(null); this.app.ui?.hideMeasure?.(); }
  abort() { const d = !!this.drag; this.interrupt(); return d; }
  update() {}

  // the pile nearest the finger's ray
  pick(p, e) {
    const app = this.app; if (e?.clientX !== undefined) _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    const q = new THREE.Vector3(), k = new THREE.Vector3(); let best = null, bd = MM(450);
    for (const r of this.all()) {
      const y1 = r.stage ? tubeTop(r) : r.g + MM(220); let d;
      if (e?.clientX !== undefined) d = Math.sqrt(_ray.ray.distanceSqToSegment(q.set(r.x, r.g, r.z), k.set(r.x, y1, r.z))); else d = p ? Math.hypot(p.x - r.x, p.z - r.z) : Infinity;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  remove(id) {
    const r = this.app.objects.get(id); if (!r) return;
    if (r.stage >= 3) { this.toast(T('Свая заполнена — её уже не выкрутить', 'The pile is filled — it can’t be screwed out')); return; }
    this._act('spile-remove', () => { this.app.objects.remove(id); if (!this.all().some((q) => q.f === r.f)) this.app.objects.remove(r.f); });
    this.app.sfx?.play?.('metal_hit');
    this.toast(r.stage ? T('Сваю выкрутили: грунт там разрыхлён — новую ставьте в стороне', 'The pile is out: the soil there is loosened — put a new one aside') : T('Колышек убрали', 'The peg is out'));
  }

  // ---- the work ----
  // the piles a stage waits for, from one end of the field to the other
  waiting(L = this.stage) { const n = NEED[L]; if (n == null) return []; const o = [], rest = this.all().filter((r) => (r.stage || 0) === n); let c = rest[0]; while (c) { o.push(c); rest.splice(rest.indexOf(c), 1); const a = c; c = rest.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0]; } return o; }
  field() { const L = this.waiting(); if (!L.length) { this.toast(this.all().length ? T('Здесь всё сделано или ещё не готов прошлый шаг', 'All done here, or the step before is not finished') : T('Сначала «Разметка»', '“Set out” first')); return; } if (this.app.physJob?.fit) this.app.physJob.finish(); if (!this.app.physJob) this.work(L, true); }
  work(list, fast = false) {
    const L = this.stage, r = this.app.objects.get(list[0].id), s = r?.stage || 0; if (!r) return;
    if (s !== NEED[L]) { this.toast(s > NEED[L] ? T('На этой свае это уже сделано', 'Done on this pile already') : [T('Сначала завинтите сваю', 'Screw the pile in first'), T('Сначала срежьте в уровень', 'Cut it to the level first'), T('Сначала заполните сваю', 'Fill the pile first')][s]); return; }
    if (L === 'cut' && this.all().some((q) => q.f === r.f && !q.stage)) { this.toast(T('Срезают, когда завинчены все сваи: лазер даёт одну отметку на всё поле', 'They are cut once all are in: the laser gives one level for the whole field')); return; }
    this.queue = list.slice(1).map((q) => q.id);
    const J = { parts: [], steps: [] }; this['_' + L](r, J, fast ? 0.45 : 1);
    this.V.hide.add(r.id); this.V.dirty = true;
    const show = () => { this.V.hide.delete(r.id); this.V.dirty = true; for (const k of ['grinder', 'welder', 'col-bore']) this.app.sfx?.engine?.(k, 0); if (this._fastSaid) { this._fastSaid = false; this.app.ui?.hideMeasure?.(); } };
    const job = new FitJob(this.app, { ...J, cleanup: show, onAbort: () => { this.queue = []; }, commit: () => {
      const patch = { stage: s + 1 }; this._act('spile-' + L, () => this.app.objects.update(r.id, patch));
      const next = this.queue.map((id) => this.app.objects.get(id)).filter(Boolean); this.queue = [];
      if (next.length && !job.cut) { this.work(next, fast); return; }
      const left = this.waiting(L).length; if (!left || !fast) this.toast(this._said(L, left));
    } });
    // (another action finishes this pile at once — and the rest of the field waits)
    const fin = job.finish; job.finish = () => { job.cut = true; fin.call(job); };
  }
  _said(L, left) {
    const rest = left ? T(` Осталось: ${left}`, ` Left: ${left}`) : '';
    return { screw: T('Свая ввинчена по уровню, лопасть на 2,0 м — ниже промерзания.', 'The pile is in, plumb, its blade 2.0 m down — below the frost.') + (rest || T(' Все на месте — дальше «Срезать в уровень»', ' All in — next “Cut to level”')),
      cut: T('Срезана по лазеру.', 'Cut to the laser.') + (rest || T(' Все верхи на одной отметке — дальше «Заполнить»', ' All tops at one level — next “Fill”')),
      fill: T('Ствол заполнен: внутри нет воздуха и воды — нет ржавчины.', 'The tube is full: no air or water inside — no rust.') + (rest || T(' Дальше «Оголовки»', ' Next “Heads”')),
      head: T('Оголовок приварен сплошным швом, шов под цинковой грунтовкой.', 'The head is welded all round, the seam under a zinc primer.') + (rest || T(' Свайный фундамент готов — под нижний брус', ' The pile foundation is ready for the bottom beams')) }[L];
  }
  _in(J, o, x, y, z) { o.position.set(x, y, z); o.traverse((q) => { if (q.isMesh && !q.userData.shared) q.userData.keepGeo = false; }); J.parts.push(o); return o; }
  // the tube standing (stages 1…): from the tip up to y1
  _tube(J, r, y1) { const h = y1 - (r.g - MM(50)), g = new THREE.Group(), o = new THREE.Mesh(new THREE.CylinderGeometry(MM(PILE.d / 2), MM(PILE.d / 2), h, 24, 1, true), mats().tube); o.position.y = h / 2; o.castShadow = o.receiveShadow = true; g.add(o); return this._in(J, g, r.x, r.g - MM(50), r.z); }
  _level(r, y, dur) { return [dur, (u) => { const s = u > 0.5 ? 1 : 0, n = new THREE.Vector3(s ? 1 : 0, 0, s ? 0 : 1); if (u >= 1) this.app.handTools.hide(); else this.app.handTools.set('level', new THREE.Vector3(r.x, y, r.z).addScaledVector(n, MM(PILE.d / 2 + 1)), n, new THREE.Vector3(s ? 0 : 1, 0, s ? -1 : 0)); }]; }

  // screwed in by hand: stood in its starter hole; a split clamp on the tube at the men's hands (1,3 m), moved up as it comes down, then a
  // bar through the holes; the level on two sides. It always goes down its 75 mm a turn: the turns walked are shown at the men's pace, those
  // between — sped up, the pipes off. In a whole field fewer turns are shown, none of them faster.
  _screw(r, J, k) {
    const app = this.app, short = k < 1, G = pileGroup(r.L), y0 = r.g - MM(PILE.dig), y1 = r.g - MM(r.dep), D = (y0 - y1) / S, soil = heapSoil(app);
    // (the pipes as long as the piles standing round leave them)
    const reach = Math.max(600, Math.min(...this.all().filter((q) => q.id !== r.id && q.stage).map((q) => Math.hypot(q.x - r.x, q.z - r.z) / S - 200), PILE.lever));
    const grips = [leverGroup(reach, true), leverGroup(reach)]; for (const l of grips) { l.visible = false; G.add(l); } grips[1].position.y = MM(r.L - PILE.holeAt);
    this._in(J, G, r.x, y0, r.z); const pit = groundPatch(app.terrain, [r], true), done = groundPatch(app.terrain, [r]), heap = this._in(J, heapMesh(soil), r.x + MM(480), app.terrain.heightAt(r.x + MM(480), r.z + MM(330)), r.z + MM(330)); J.parts.push(pit, done); done.visible = false; done.userData.keepGeo = pit.userData.keepGeo = false;
    const go = (d) => { G.position.set(r.x, y0 - MM(d), r.z); G.rotation.set(0, (D - d) / PILE.pitch * 2 * Math.PI, 0); };
    const crumb = () => { if (Math.random() < 0.3) { const a = Math.random() * 6.3; app.particles?.emit(new THREE.Vector3(r.x + Math.cos(a) * MM(75), r.g + MM(15), r.z + Math.sin(a) * MM(75)), new THREE.Vector3(Math.cos(a) * 0.015, 0.02, Math.sin(a) * 0.015), 0, MM(5 + Math.random() * 9), 0.3, 0, 0); } };
    const said = (on) => { if (on === !!this._fastSaid || !app.ui?.showMeasure) return; this._fastSaid = on; if (on) { app.ui.showMeasure(T('ускорено', 'sped up')); app.ui.moveMeasure(innerWidth / 2, 150); } else app.ui.hideMeasure(); };
    // (a turn walked: 0,6 of a turn at 0,4 a second; the depth from a to b)
    const W = 0.6 * PILE.pitch, walk = (q, a) => [1.5, (u) => { said(false); for (const l of grips) l.visible = l === q; q.userData.pipes.visible = true; go(a + W * u); app.sfx?.engine?.('col-bore', u < 0.98 ? 0.28 : 0); if (u < 1) crumb(); }];
    const quick = (q, a, b) => [Math.max(0.3, (b - a) / (short ? 1400 : 700)), (u) => { said(u < 1); q.userData.pipes.visible = false; go(a + (b - a) * u); app.sfx?.engine?.('col-bore', u < 0.98 ? 0.35 : 0); if (u < 1) crumb(); }];
    // (the clamp bolted at 1,3 m over the ground, the depth being d)
    const bolt = (d) => [0.45, (u) => { said(false); const c = grips[0]; c.visible = true; c.userData.pipes.visible = u > 0.6; c.position.y = r.g + MM(1300) - (y0 - MM(d)); if (u >= 1) app.sfx?.play?.('metal_hit', { vol: 0.5 }); }];
    const bar = (d) => [0.4, (u) => { said(false); grips[0].visible = false; const c = grips[1]; c.visible = true; c.position.x = MM(1200) * (1 - ease(u)); c.userData.pipes.visible = u >= 1; if (u >= 1) app.sfx?.play?.('metal_hit', { vol: 0.5 }); }];
    const H1 = 650, d2 = 2 * H1;
    J.steps.push([0.8 * (short ? 0.6 : 1), (u) => { const q = 1 - ease(u); go(0); G.position.y += MM(900) * q; G.rotation.z = 0.5 * q; if (u >= 1) app.sfx?.play?.('soil_pour', { vol: 0.4 }); }], this._level(r, r.g + MM(1400), short ? 0.4 : 0.8),
      [0.6, (u) => { pit.visible = u < 0.5; done.visible = u >= 0.5; heap.scale.set(1 - 0.4 * u, Math.max(0.02, 1 - u), 1 - 0.4 * u); if (u >= 1) { heap.visible = false; app.sfx?.play?.('soil_pour', { vol: 0.5 }); } }], bolt(0), walk(grips[0], 0));
    if (short) J.steps.push(quick(grips[0], W, H1), bolt(H1), quick(grips[0], H1, d2)); else J.steps.push(quick(grips[0], W, H1), bolt(H1), walk(grips[0], H1), quick(grips[0], H1 + W, d2), this._level(r, r.g + MM(900), 0.6));
    J.steps.push(bar(d2)); if (!short) J.steps.push(walk(grips[1], d2)); J.steps.push(quick(grips[1], short ? d2 : d2 + W, D - W), walk(grips[1], D - W), this._level(r, r.g + MM(500), short ? 0.3 : 0.7),
      [0.3, (u) => { const c = grips[1]; c.userData.pipes.visible = false; c.position.x = MM(1200) * ease(u); if (u >= 1) c.visible = false; }]);
  }
  // cut by the laser's line (on the side it shines from): the grinder goes round, its cut behind it; the ring drops, rolls and lies there; the
  // bare edge of the wall 4 mm thick, blued by the heat
  _cut(r, J, k) {
    const app = this.app, m = mats(), R = MM(PILE.d / 2), y1 = topMax(r); this._tube(J, r, r.top);
    const h = y1 - r.top, off = this._in(J, new THREE.Group(), r.x, r.top, r.z), o = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 24, 1, true), m.tube); o.position.y = h / 2; o.castShadow = true; off.add(o);
    const rim = () => { const q = new THREE.Mesh(new THREE.RingGeometry(R - MM(PILE.wall), R, 32), m.bare); q.rotation.x = -Math.PI / 2; return q; }, r2 = rim(), r3 = rim(); r2.position.y = h + MM(0.4); r3.position.y = -MM(0.4); r3.rotation.x = Math.PI / 2; off.add(r2, r3);
    for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.CircleGeometry(MM(PILE.hole / 2), 14), m.dark); c.position.set(s * (R + MM(0.8)), h - MM(PILE.holeAt), 0); c.rotation.y = s * Math.PI / 2; off.add(c); }
    const line = this._in(J, new THREE.Mesh(new THREE.TorusGeometry(R + MM(1), MM(1.4), 5, 24, Math.PI), new THREE.MeshBasicMaterial({ color: 0xff2a1e })), r.x, r.top, r.z); line.rotation.x = Math.PI / 2;
    const kerf = this._in(J, new THREE.Mesh(new THREE.CylinderGeometry(R + MM(1.8), R + MM(1.8), MM(2.6), 48, 1, true, Math.PI / 2, -2 * Math.PI), new THREE.MeshBasicMaterial({ color: 0x0a0a0a, side: THREE.DoubleSide })), r.x, r.top, r.z); kerf.geometry.setDrawRange(0, 0);
    const edge = this._in(J, rim(), r.x, r.top + MM(0.4), r.z), blue = this._in(J, new THREE.Mesh(new THREE.CylinderGeometry(R + MM(0.4), R + MM(0.4), MM(4), 28, 1, true), m.blued), r.x, r.top - MM(2), r.z), dark = this._in(J, new THREE.Mesh(new THREE.CircleGeometry(R * 0.94, 20), m.dark), r.x, r.top - MM(70), r.z); dark.rotation.x = -Math.PI / 2; edge.visible = blue.visible = false;
    const gr = this._in(J, grinder(), r.x, r.top, r.z), sp = new Sparks(260); J.parts.push(sp.mesh); gr.visible = false; const drop = Math.sqrt(2 * ((r.top - r.g) / MM(1000)) / 9.81), low = r.g + R - r.top;
    J.steps.push([0.6 * k, () => {}],
      // (brought up turning, into the wall, round — its far end no faster than 1,5 m/s — and away)
      [0.4, (u) => { gr.visible = true; gr.rotation.y = 0; gr.children[0].position.x = MM(150 - 140 * ease(u)); gr.userData.disc.rotation.y += 1.7; app.sfx?.engine?.('grinder', 0.25); }], [0.2, (u) => { gr.children[0].position.x = MM(10 * (1 - u)); gr.userData.disc.rotation.y += 1.7; sp.step(u > 0.7 ? new THREE.Vector3(r.x + R, r.top, r.z) : null, new THREE.Vector3(0, 0.05, 1), 6, 12000); }],
      [Math.max(1.95, 2.6 * k), (u) => { const a = u * 2 * Math.PI, go = u > 0.01 && u < 0.99; gr.rotation.y = -a; gr.userData.disc.rotation.y += 1.7; app.sfx?.engine?.('grinder', go ? 0.4 : 0); kerf.geometry.setDrawRange(0, Math.floor(u * 48) * 6);
        sp.step(go ? new THREE.Vector3(r.x + Math.cos(a) * R, r.top, r.z + Math.sin(a) * R) : null, new THREE.Vector3(-Math.sin(a), 0.05, Math.cos(a)), 16, 12000); }],
      [0.3, (u) => { gr.children[0].position.x = MM(150 * ease(u)); gr.userData.disc.rotation.y += 1.7; gr.visible = u < 1; sp.step(null); }],
      [drop, (u) => { edge.visible = blue.visible = true; line.visible = kerf.visible = false; sp.step(null); off.position.set(r.x + MM(130) * u, r.top + low * u * u, r.z); off.rotation.z = -Math.PI / 2 * u; if (u >= 1) app.sfx?.play?.('metal_hit'); }],
      [0.5, (u) => { const s = MM(150) * (1 - (1 - u) ** 2); off.position.z = r.z + s; off.rotation.set(0, 0, -Math.PI / 2); o.rotation.y = s / R; }], wait(k < 1 ? 0.3 : 1));
  }
  // a sand-cement mix poured through a funnel, up to the brim: 18 l go in — the last bucket is shown
  _fill(r, J, k) {
    const app = this.app, m = mats(), R = MM(PILE.d / 2 - PILE.wall); this._tube(J, r, r.top);
    const lv = this._in(J, new THREE.Mesh(new THREE.CylinderGeometry(R, R, MM(4), 20), m.mix), r.x, r.top - MM(380), r.z), fun = this._in(J, new THREE.Group(), r.x, r.top, r.z), tin = m.tin || (m.tin = new THREE.MeshStandardMaterial({ color: 0xa9aeb1, roughness: 0.45, metalness: 0.7, side: THREE.DoubleSide }));
    for (const [a, b, h, y] of [[125, 40, 130, 65], [40, 38, 90, -45]]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(MM(a), MM(b), MM(h), 28, 1, true), tin); q.position.y = MM(y + 6); q.castShadow = true; fun.add(q); }
    const pool = new THREE.Mesh(new THREE.CircleGeometry(MM(78), 24), m.mix); pool.rotation.x = -Math.PI / 2; pool.position.y = MM(62); pool.visible = false; fun.add(pool);
    // the bucket, its lip at the origin (it tilts about it): the wall, the rolled rim, the bail; the mix in it stays level
    const b = this._in(J, new THREE.Group(), r.x, r.top, r.z), can = new THREE.Mesh(new THREE.CylinderGeometry(MM(145), MM(110), MM(270), 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x232426, roughness: 0.6, side: THREE.DoubleSide })), bot = new THREE.Mesh(new THREE.CircleGeometry(MM(110), 24), can.material), rim = new THREE.Mesh(new THREE.TorusGeometry(MM(146), MM(4), 6, 32), can.material), bail = new THREE.Mesh(new THREE.TorusGeometry(MM(146), MM(2.5), 6, 24, Math.PI), m.steel), mix = new THREE.Mesh(new THREE.CircleGeometry(MM(128), 24).rotateX(-Math.PI / 2), m.mix);
    can.castShadow = true; can.position.set(-MM(145), -MM(135), 0); bot.rotation.x = Math.PI / 2; bot.position.set(-MM(145), -MM(270), 0); rim.rotation.x = Math.PI / 2; rim.position.x = -MM(145); const hang = new THREE.Group(); hang.position.x = -MM(145); bail.rotation.y = Math.PI / 2; hang.add(bail); b.add(can, bot, rim, hang, mix);
    // the stream from the lip: a sheet 70 wide drawing in to 35, bending over, its edge ragged
    const lip = new THREE.Vector3(r.x - MM(75), r.top + MM(300), r.z), st = this._in(J, new THREE.Mesh(streamGeo(MM(75), MM(235)), m.mix), lip.x, lip.y, lip.z); st.visible = false; st.castShadow = true;
    J.steps.push([0.4 * k, (u) => { fun.position.y = r.top + MM(300) * (1 - ease(u)); }], [0.5 * k, (u) => { b.position.copy(lip).add(new THREE.Vector3(-MM(500) * (1 - ease(u)), 0, 0)); mix.position.set(-MM(145), -MM(40), 0); }],
      [2.1 * k, (u) => { const t = u < 0.22 ? u / 0.22 : u > 0.85 ? (1 - u) / 0.15 : 1, a = (0.5 + 0.95 * u) * ease(Math.max(0, t)) * 1.15, on = u > 0.17 && u < 0.88; b.position.copy(lip); b.rotation.z = -a; hang.rotation.z = a;
        // (level, in the lower side of the bucket: from its lip back into it, less and less)
        const w = 1 - 0.55 * u; mix.rotation.z = a; mix.scale.set(w, 1, w); const c = new THREE.Vector3(-MM(128 * w + 10), -MM(6 + 34 * (1 - Math.min(1, u / 0.17))), 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), a); mix.position.copy(u > 0.88 ? c.set(-MM(145), -MM(255), 0) : c); mix.visible = u < 0.88;
        st.visible = on; pool.visible = on || (u >= 0.88 && u < 0.97); if (on) { st.scale.z = 0.85 + 0.3 * Math.random(); app.sfx?.play?.('soil_pour', { vol: 0.35, gap: 0.4 }); } lv.position.y = r.top - MM(380) * (1 - Math.min(1, Math.max(0, (u - 0.17) / 0.75))) - MM(7); }],
      [0.5 * k, (u) => { b.position.copy(lip).x -= MM(500) * ease(u); fun.position.y = r.top + MM(320) * ease(u); if (u >= 1) b.visible = fun.visible = false; }], wait(0.05));
  }
  // the head set on the tube, levelled, welded all round under its sleeve with a stick electrode; the seam brushed over with zinc
  _head(r, J, k) {
    const app = this.app, m = mats(); this._tube(J, r, r.top);
    const g = this._in(J, headGroup(), r.x, r.top, r.z), w = g.children.find((o) => o.userData.weld), yS = -MM(PILE.sleeveH), RS = MM(PILE.d / 2 + 4), n = w.geometry.index.count; g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); w.visible = false;
    // the bead: overlapping scales, the last 20 mm still glowing, the slag dark behind
    const N = 96, bead = new THREE.InstancedMesh(new THREE.SphereGeometry(MM(5), 8, 6), new THREE.MeshBasicMaterial(), 6), slag = new THREE.InstancedMesh(new THREE.SphereGeometry(MM(5), 8, 6), m.slag, N), M = new THREE.Matrix4(), hot = new THREE.Color(); bead.count = slag.count = 0; bead.frustumCulled = slag.frustumCulled = false; for (let i = 0; i < 6; i++) bead.setColorAt(i, hot.setRGB(1, 0.2 + 0.12 * i, 0.04 + 0.08 * i)); g.add(bead, slag);
    const put = (im, i, j) => { const a = j / N * 2 * Math.PI; im.setMatrixAt(i, M.makeRotationY(-a).setPosition(Math.cos(a) * RS, yS - MM(1), Math.sin(a) * RS)); };
    const weld = (u) => { const j = Math.floor(u * N), h = u < 1 ? Math.min(6, j) : 0; slag.count = j - h; for (let i = 0; i < j - h; i++) put(slag, i, i); bead.count = h; for (let i = 0; i < h; i++) put(bead, i, j - h + i); slag.instanceMatrix.needsUpdate = bead.instanceMatrix.needsUpdate = true; };
    const glow = (c, d, o) => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); q.scale.setScalar(MM(d)); return q; }, arc = new THREE.Mesh(new THREE.SphereGeometry(MM(3.5), 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })), h1 = glow(0xbfe0ff, 150, 1), h2 = glow(0x7fb0ff, 380, 0.3); arc.add(h1, h2); arc.visible = false; g.add(arc);
    const smoke = [0, 1, 2, 3, 4, 5].map(() => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0xb8bcc0, transparent: true, opacity: 0, depthWrite: false })); g.add(q); return q; });
    const rod = electrode(), sp = new Sparks(90); rod.visible = false; g.add(rod); J.parts.push(sp.mesh);
    // (a cable from its end e, at the angle a round the pile: down to the ground, round and away to the welder's machine, always on the ground)
    const lay = (o, e, a, d) => { const at = (R, q) => { const x = r.x + Math.cos(q) * MM(R), z = r.z + Math.sin(q) * MM(R); return new THREE.Vector3(x, app.terrain.heightAt(x, z) + MM(12), z); }, F = Math.PI + 0.4, p = [e, at(d, a)]; p.splice(1, 0, new THREE.Vector3((e.x * 1 + p[1].x * 2) / 3, e.y * 0.55 + p[1].y * 0.45, (e.z * 1 + p[1].z * 2) / 3));
      for (let i = 1; i <= 6; i++) p.push(at(d + (900 - d) * i / 6, a + (F - a) * i / 6)); for (let i = 1; i <= 8; i++) p.push(at(900 + 350 * i, F)); o.geometry.dispose(); o.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 90, MM(6), 7); };
    const ec = new THREE.Group(), jaw = new THREE.Mesh(new THREE.BoxGeometry(MM(70), MM(26), MM(30)), m.steel), hd = new THREE.Mesh(new THREE.BoxGeometry(MM(110), MM(22), MM(22)), m.black), cb = cable(), cb2 = cable(); cb2.frustumCulled = false; J.parts.push(cb, cb2); lay(cb, new THREE.Vector3(r.x + Math.cos(-2.4) * MM(200), r.g + MM(120), r.z + Math.sin(-2.4) * MM(200)), -2.4 + 2 * Math.PI, 330); jaw.position.set(MM(75), MM(120), 0); hd.position.set(MM(150), MM(120), 0); ec.add(jaw, hd); this._in(J, ec, r.x, r.g, r.z); ec.rotation.y = 2.4;
    J.steps.push([0.6 * k, (u) => { g.position.y = r.top + MM(450) * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('metal_hit'); }],
      [0.6 * k, (u) => { if (u >= 1) app.handTools.hide(); else app.handTools.set('level', new THREE.Vector3(r.x, r.top + MM(PILE.plateT + 1), r.z), UP, new THREE.Vector3(u > 0.5 ? 1 : 0, 0, u > 0.5 ? 0 : 1)); }],
      [3.2 * k, (u) => { const a = u * 2 * Math.PI, on = u > 0.01 && u < 0.99, x = Math.cos(a) * (RS + MM(4)), z = Math.sin(a) * (RS + MM(4)), f = 0.7 + Math.random() * 0.6; arc.visible = on; rod.visible = u < 1; arc.position.set(x, yS, z); h1.scale.setScalar(MM(150) * f); h2.material.opacity = 0.3 * f; rod.position.set(x, yS, z); rod.rotation.y = -a; lay(cb2, rod.userData.burn(1 - 0.6 * u), a, 680); cb2.visible = u < 1; weld(u);
        smoke.forEach((q, i) => { const v = (u * 5 + i / 6) % 1; q.position.set(x + MM(60) * v, yS + MM(20 + 480 * v), z); q.scale.setScalar(MM(40 + 150 * v)); q.material.opacity = on ? 0.22 * (1 - v) * Math.min(1, v * 6) : 0; });
        app.sfx?.engine?.('welder', on ? 0.4 : 0); sp.step(on ? new THREE.Vector3(r.x + x, r.top + yS, r.z + z) : null, new THREE.Vector3(Math.cos(a) * 0.4, -0.1, Math.sin(a) * 0.4), 2); }],
      [0.4 * k, () => sp.step(null)], [1.2 * k, (u) => { w.visible = true; w.geometry.setDrawRange(0, Math.floor(n * u / 24) * 24); }], [0.15, () => { w.geometry.setDrawRange(0, Infinity); ec.visible = cb.visible = false; }]);
  }

  status() {
    loadGrinder();
    const L = this.stage, n = this.waiting(L).length, H = { mark: T('Проведите от угла до угла дома — сваи встанут по осям стен. Г-образный дом — второй прямоугольник от любой сваи', 'Drag from corner to corner of the house — the piles go along the walls’ axes. An L-shaped house — a second rectangle from any pile'),
      screw: T('Коснитесь колышка — сваю завинтят вдвоём рычагами по уровню. «Всё поле» — одну за другой', 'Tap a peg — the pile is screwed in by two with levers, plumb. “Whole field” — one after another'), cut: T('Коснитесь сваи — болгарка срежет её по лазеру', 'Tap a pile — the grinder cuts it to the laser'),
      fill: T('Коснитесь сваи — через воронку войдёт 18 л цементно-песчаной смеси (показано последнее ведро)', 'Tap a pile — 18 l of a sand-cement mix go in through a funnel (the last bucket is shown)'), head: T('Коснитесь сваи — оголовок поставят, выверят и приварят', 'Tap a pile — the head is set, levelled and welded'), del: T('Коснитесь колышка или сваи — уберут', 'Tap a peg or a pile — it is taken away') };
    return H[L] + (NEED[L] != null && this.all().length ? T(` · ждут: ${n}`, ` · waiting: ${n}`) : '');
  }
}

// an angle grinder with a 125 mm disc: the disc's edge at the tube (its centre out along +x), the body on outwards
// (its model — CREDITS.md; the drawn one till it has come)
let _gr = null;
export function loadGrinder() {
  if (_gr) return; _gr = 1; const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
  L.load('assets/models/tools/angle_grinder/angle_grinder.glb', (g) => { _gr = tameGlass(g.scene); _gr.traverse((q) => { if (q.isMesh) { q.castShadow = true; q.userData.shared = q.userData.keepGeo = true; } }); }, undefined, () => {});
}
function grinder() {
  loadGrinder(); const m = mats(), g = new THREE.Group(), h = new THREE.Group(), R = PILE.d / 2 + 56;
  if (_gr?.isObject3D) { const o = _gr.clone(); o.scale.setScalar(MM(1000)); o.position.x = MM(R); h.add(o); g.add(h); g.userData.disc = o.getObjectByName('disc'); g.userData.model = true; return g; }
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(MM(x), MM(y), MM(z)); o.castShadow = true; h.add(o); return o; }, C = (a, b, l) => new THREE.CylinderGeometry(MM(a), MM(b), MM(l), 20);
  const disc = add(C(62, 62, 2), m.dark, R, 0, 0); g.userData.disc = disc; add(new THREE.CylinderGeometry(MM(68), MM(68), MM(24), 20, 1, false, 0.2, Math.PI - 0.4), m.steel, R, 12, 0);
  add(C(24, 28, 46), m.steel, R, 34, 0); for (const [a, b, l, x, mt] of [[30, 34, 130, R + 90, m.body], [27, 30, 120, R + 215, m.black]]) add(C(a, b, l), mt, x, 45, 0).rotation.z = Math.PI / 2;
  const hd = add(C(15, 15, 120), m.black, R + 5, 45, 85); hd.rotation.x = Math.PI / 2; g.add(h); return g;
}
// the soil out of the hole: the game's dug soil, darker by the ground it lies on
let _heap = null;
function heapSoil(app) { if (!app.particles) return mats().peg; if (!_heap) { _heap = app.particles.mesh.material.clone(); _heap.color.setRGB(0.65, 0.79, 1.6); } return _heap; }
// a stick electrode in its holder, aslant to the seam (its tip at the origin): burnt down as it goes, its cable laid by the job
function electrode() {
  const m = mats(), g = new THREE.Group(), t = new THREE.Group(), hold = new THREE.Group(), al = 0.35; t.rotation.z = al;
  const st = new THREE.Mesh(new THREE.CylinderGeometry(MM(2.4), MM(2.4), MM(300), 8).rotateZ(Math.PI / 2).translate(MM(150), 0, 0), m.slag), b = new THREE.Mesh(new THREE.CylinderGeometry(MM(16), MM(14), MM(210), 14).rotateZ(Math.PI / 2).translate(MM(85), 0, 0), m.black), c = new THREE.Mesh(new THREE.BoxGeometry(MM(60), MM(30), MM(26)), m.body); hold.add(b, c); t.add(st, hold); g.add(t);
  // (burnt down to q of its length; where the cable leaves the holder, in the world)
  g.userData.burn = (q) => { st.scale.x = q; hold.position.x = MM(300 * q); g.updateWorldMatrix(true, false); return g.localToWorld(new THREE.Vector3(Math.cos(al), Math.sin(al), 0).multiplyScalar(MM(300 * q + 190))); }; g.userData.burn(1); return g;
}
function cable() { const o = new THREE.Mesh(new THREE.BufferGeometry(), mats().rope); o.castShadow = true; return o; }
let _soft = null;
function softTex() { if (_soft) return _soft; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.18, 'rgba(255,255,255,.55)'); q.addColorStop(0.5, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return (_soft = new THREE.CanvasTexture(c)); }
// the stream off the bucket's lip: a flat jet bending over (dx on, dy down), 70 × 18 drawing in to 35 across
function streamGeo(dx, dy) {
  const n = 14, m = 10, pos = [], idx = []; for (let i = 0; i <= n; i++) { const u = i / n, x = dx * Math.sqrt(u), y = -dy * u, w = MM(35 - 17 * u), t = MM(9 + 3 * u); for (let j = 0; j < m; j++) { const a = j / m * 2 * Math.PI, q = 1 + 0.16 * Math.sin(i * 2.3 + j * 4.1); pos.push(x + Math.cos(a) * t * q, y, Math.sin(a) * w * q); if (i < n) { const p = i * m + j, r = i * m + (j + 1) % m; idx.push(p, r, p + m, r, r + m, p + m); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// sparks: short bright streaks thrown from a point, falling
class Sparks {
  constructor(n = 70) { this.p = []; this.n = n; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.mesh.frustumCulled = false; }
  step(at, dir, k = 5, v0 = 4500) {
    const A = this.mesh.geometry.attributes.position, dt = 1 / 45; this.p = this.p.filter((q) => (q.t -= dt) > 0);
    if (at) for (let i = 0; i < k && this.p.length < this.n; i++) { const R = () => (Math.random() - 0.5) * (v0 > 9000 ? 0.3 : 0.7); const q = { o: at.clone(), x: at.clone(), v: dir.clone().add(new THREE.Vector3(R(), R() * 0.6, R())).multiplyScalar(MM(v0 * (0.8 + Math.random() * 0.45))), t: v0 > 9000 ? 0.04 + Math.random() * 0.05 : 0.12 + Math.random() * 0.25 }; q.x.addScaledVector(q.v, (i ? Math.random() : 0.15) * dt - dt); this.p.push(q); }
    A.array.fill(0); this.p.forEach((q, i) => { q.v.y -= MM(9810) * dt; q.x.addScaledVector(q.v, dt); A.setXYZ(i * 2, q.x.x, q.x.y, q.x.z); const e = q.x.clone().addScaledVector(q.v, -Math.min(0.008, q.x.distanceTo(q.o) / q.v.length())); A.setXYZ(i * 2 + 1, e.x, e.y, e.z); });
    this.mesh.geometry.setDrawRange(0, this.p.length * 2); A.needsUpdate = true;
  }
}
