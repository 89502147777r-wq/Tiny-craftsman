import * as THREE from 'three';
import { FitJob, ease, wait } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { MODEL_SCALE } from '../config.js';
import { PILE, DEP, mats, pileGroup, headGroup, leverGroup, spotsOf, beamsOf, tubeTop, topMax } from '../world/screwPiles.js';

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
    if (!why && (O.all('unit').some((u) => u.p && box(u, u.p[0], u.p[2])) || ['column', 'siteprop', 'vehicle', 'stock', 'lift', 'pool'].some((k) => O.all(k).some((r) => r.x != null && box(r))))) why = T('Место занято — уберите оттуда материалы и постройки', 'The place is taken — clear the materials and buildings off it');
    if (!why && !out.length) why = T('Сваи здесь уже размечены', 'The piles are set out here already');
    // one level for the whole house: the field beside it gives its own; else over the highest ground
    const gs = out.map((q) => q.g), hi = Math.max(...gs), lo = Math.min(...gs), by = O.all('spfield').find((o) => f.x0 < o.x1 + MM(60) && f.x1 > o.x0 - MM(60) && f.z0 < o.z1 + MM(60) && f.z1 > o.z0 - MM(60));
    const top = by ? by.top : hi + MM(this.up0);
    if (!why && by && (top - hi) / S < PILE.ups[0] - 5) why = T('Земля здесь выше: до соседней обвязки меньше 300 мм — сначала срежьте её', 'The ground is higher here: under 300 mm to the level next door — cut it down first');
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
    const show = () => { this.V.hide.delete(r.id); this.V.dirty = true; for (const k of ['grinder', 'welder', 'col-bore']) this.app.sfx?.engine?.(k, 0); };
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
  _in(J, o, x, y, z) { o.position.set(x, y, z); o.traverse((q) => { if (q.isMesh) q.userData.keepGeo = false; }); J.parts.push(o); return o; }
  // the tube standing (stages 1…): from the tip up to y1
  _tube(J, r, y1) { const h = y1 - (r.g - MM(50)), g = new THREE.Group(), o = new THREE.Mesh(new THREE.CylinderGeometry(MM(PILE.d / 2), MM(PILE.d / 2), h, 24, 1, true), mats().tube); o.position.y = h / 2; o.castShadow = o.receiveShadow = true; g.add(o); return this._in(J, g, r.x, r.g - MM(50), r.z); }
  _level(r, y, dur) { return [dur, (u) => { const s = u > 0.5 ? 1 : 0, n = new THREE.Vector3(s ? 1 : 0, 0, s ? 0 : 1); if (u >= 1) this.app.handTools.hide(); else this.app.handTools.set('level', new THREE.Vector3(r.x, y, r.z).addScaledVector(n, MM(PILE.d / 2 + 1)), n, new THREE.Vector3(s ? 0 : 1, 0, s ? -1 : 0)); }]; }

  // screwed in by hand: stood in its starter hole, a bar through the holes, a pipe on each end — walked round; the level on two sides at
  // the start, half way and at the end. (The last and first turns go down their real 75 mm; between them the time is shortened.)
  _screw(r, J, k) {
    const app = this.app, G = pileGroup(r.L), H = MM(r.L), y0 = r.g - MM(PILE.dig), y1 = r.g - MM(r.dep), D = (y0 - y1) / S;
    // (the pipes as long as the piles standing round leave them)
    const gap = Math.min(...this.all().filter((q) => q.id !== r.id && q.stage).map((q) => Math.hypot(q.x - r.x, q.z - r.z) / S - 200), PILE.lever), lev = leverGroup(Math.max(600, gap)); lev.position.y = H; lev.visible = false; G.add(lev);
    this._in(J, G, r.x, y0, r.z);
    const slow = 1.5 * PILE.pitch, turn = (d) => (d <= slow ? d / PILE.pitch : d >= D - slow ? 1.5 + mid + (d - D + slow) / PILE.pitch : 1.5 + mid * (d - slow) / (D - 2 * slow)), mid = 6;
    const go = (d) => { G.position.y = y0 - MM(d); G.rotation.y = -turn(d) * 2 * Math.PI; }, dust = () => { if (Math.random() < 0.35) { const a = Math.random() * 6.3; app.particles?.emit(new THREE.Vector3(r.x + Math.cos(a) * MM(70), r.g + MM(15), r.z + Math.sin(a) * MM(70)), new THREE.Vector3(Math.cos(a) * 0.02, 0.025, Math.sin(a) * 0.02), 0, MM(8 + Math.random() * 14), 0.6, 0, 2); } };
    const run = (a, b, dur) => [dur * k, (u) => { go(a + (b - a) * u); app.sfx?.engine?.('col-bore', u < 0.98 ? 0.28 : 0); if (u < 1) dust(); }];
    J.steps.push([0.7 * k, (u) => { const q = 1 - ease(u); G.position.set(r.x, y0 + MM(900) * q, r.z); G.rotation.z = 0.5 * q; if (u >= 1) app.sfx?.play?.('soil_pour', { vol: 0.4 }); }], this._level(r, r.g + MM(1400), 0.8 * k),
      [0.35 * k, (u) => { lev.visible = true; lev.position.x = MM(1500) * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('metal_hit', { vol: 0.5 }); }],
      run(0, slow, 2), this._level(r, r.g + MM(1300), 0.6 * k), run(slow, D - slow, 5), this._level(r, r.g + MM(600), 0.6 * k), run(D - slow, D, 2.4),
      [0.3 * k, (u) => { lev.position.x = MM(1500) * ease(u); if (u >= 1) lev.visible = false; }], wait(0.05));
  }
  // cut by the laser's line: the grinder goes round the tube, the ring falls off, the bare edge primed
  _cut(r, J, k) {
    const app = this.app, m = mats(), R = MM(PILE.d / 2), y1 = topMax(r); this._tube(J, r, r.top);
    const h = y1 - r.top, off = this._in(J, new THREE.Group(), r.x, r.top, r.z), o = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 24, 1, true), m.tube); o.position.y = h / 2; o.castShadow = true; off.add(o);
    for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.CircleGeometry(MM(PILE.hole / 2), 14), m.dark); c.position.set(s * (R + MM(0.8)), h - MM(PILE.holeAt), 0); c.rotation.y = s * Math.PI / 2; off.add(c); }
    const line = this._in(J, new THREE.Mesh(new THREE.TorusGeometry(R + MM(1), MM(1.6), 5, 40), new THREE.MeshBasicMaterial({ color: 0xff2a1e })), r.x, r.top, r.z); line.rotation.x = Math.PI / 2;
    const edge = this._in(J, new THREE.Mesh(new THREE.RingGeometry(R - MM(PILE.wall), R, 32), m.bare), r.x, r.top + MM(0.5), r.z); edge.rotation.x = -Math.PI / 2; edge.visible = false;
    const gr = this._in(J, grinder(), r.x, r.top, r.z), sp = new Sparks(); J.parts.push(sp.mesh); gr.visible = false;
    J.steps.push([0.6 * k, (u) => { line.material.color.setScalar(1).setRGB(1, 0.1, 0.06); line.scale.setScalar(1 + 0.02 * Math.sin(u * 20)); }],
      [2.6 * k, (u) => { const a = u * 2 * Math.PI, go = u > 0.01 && u < 0.99; gr.visible = u < 1; gr.rotation.y = -a; gr.userData.disc.rotation.y += 1.7; app.sfx?.engine?.('grinder', go ? 0.4 : 0);
        sp.step(go ? new THREE.Vector3(r.x + Math.cos(a) * R, r.top, r.z + Math.sin(a) * R) : null, new THREE.Vector3(-Math.sin(a), 0.1, Math.cos(a))); }],
      [0.7 * k, (u) => { edge.visible = true; line.visible = false; sp.step(null); const s = Math.max(0, u - 0.15) / 0.85; off.position.set(r.x + MM(420) * s, r.top + MM(60) * Math.min(1, u * 6) - (r.top - r.g - R + MM(60)) * s * s, r.z); off.rotation.z = -Math.PI / 2 * s; if (u >= 1) { off.visible = false; app.sfx?.play?.('metal_hit'); } }], wait(0.1));
  }
  // a sand-cement mix from a bucket, up to the brim
  _fill(r, J, k) {
    const app = this.app, m = mats(), R = MM(PILE.d / 2 - PILE.wall); this._tube(J, r, r.top);
    const lv = this._in(J, new THREE.Mesh(new THREE.CylinderGeometry(R, R, MM(4), 20), m.mix), r.x, r.top - MM(380), r.z), b = this._in(J, new THREE.Group(), r.x, r.top, r.z);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(MM(145), MM(110), MM(270), 24, 1, true), m.black.clone()); can.material.side = THREE.DoubleSide; can.castShadow = true; can.position.set(MM(-145), MM(-135), 0); const mix = new THREE.Mesh(new THREE.CylinderGeometry(MM(138), MM(132), MM(6), 24), m.mix); mix.position.set(MM(-145), MM(-45), 0); b.add(can, mix);   // (its lip at the origin: it tilts about it)
    const st = this._in(J, new THREE.Mesh(new THREE.CylinderGeometry(MM(24), MM(18), 1, 12), m.mix), r.x, r.top, r.z); st.visible = false;
    const lip = new THREE.Vector3(r.x - MM(45), r.top + MM(110), r.z);
    J.steps.push([0.5 * k, (u) => { b.position.copy(lip).add(new THREE.Vector3(-MM(500) * (1 - ease(u)), MM(200) * (1 - ease(u)), 0)); }],
      [1.9 * k, (u) => { const t = u < 0.2 ? u / 0.2 : u > 0.85 ? (1 - u) / 0.15 : 1; b.position.copy(lip); b.rotation.z = -1.75 * ease(Math.max(0, t)); mix.scale.setScalar(1 - 0.35 * u); mix.position.y = -MM(45 + 160 * u); const y = r.top - MM(380) * (1 - Math.min(1, Math.max(0, (u - 0.15) / 0.7))) - MM(3); lv.position.y = y; const on = u > 0.18 && u < 0.86; st.visible = on; if (on) { const a = lip.y - MM(8); st.scale.y = a - y; st.position.set(r.x - MM(25), (a + y) / 2, r.z); app.sfx?.play?.('soil_pour', { vol: 0.35, gap: 0.4 }); } }],
      [0.4 * k, (u) => { b.position.copy(lip).x -= MM(500) * ease(u); if (u >= 1) b.visible = false; }], wait(0.05));
  }
  // the head set on the tube, levelled, welded round under its sleeve; the seam painted with zinc
  _head(r, J, k) {
    const app = this.app, m = mats(); this._tube(J, r, r.top);
    const g = this._in(J, headGroup(), r.x, r.top, r.z), w = g.children.find((o) => o.userData.weld), yS = -MM(PILE.sleeveH), RS = MM(PILE.d / 2 + 6); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const beads = [], hot = new THREE.MeshBasicMaterial({ color: 0xffc27a }), N = 28; w.visible = false; for (let i = 0; i < N; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(MM(5), 6, 5), hot); const a = i / N * 2 * Math.PI; b.position.set(Math.cos(a) * MM(PILE.d / 2 + 3), yS, Math.sin(a) * MM(PILE.d / 2 + 3)); b.visible = false; g.add(b); beads.push(b); }
    const arc = new THREE.Mesh(new THREE.SphereGeometry(MM(11), 10, 8), new THREE.MeshBasicMaterial({ color: 0xeaf4ff })), glow = new THREE.Mesh(new THREE.SphereGeometry(MM(38), 12, 10), new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); arc.add(glow); arc.visible = false; g.add(arc);
    const rod = electrode(), sp = new Sparks(); rod.visible = false; g.add(rod); J.parts.push(sp.mesh);
    J.steps.push([0.6 * k, (u) => { g.position.y = r.top + MM(450) * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('metal_hit'); }],
      [0.6 * k, (u) => { if (u >= 1) app.handTools.hide(); else app.handTools.set('level', new THREE.Vector3(r.x, r.top + MM(PILE.plateT + 1), r.z), UP, new THREE.Vector3(u > 0.5 ? 1 : 0, 0, u > 0.5 ? 0 : 1)); }],
      [3 * k, (u) => { const a = u * 2 * Math.PI, on = u > 0.01 && u < 0.99; arc.visible = on; rod.visible = u < 1; const x = Math.cos(a) * RS, z = Math.sin(a) * RS; arc.position.set(x, yS, z); glow.scale.setScalar(0.6 + Math.random() * 0.9); rod.position.set(x, yS, z); rod.rotation.y = -a; rod.userData.stick.scale.x = 1 - 0.6 * u; rod.userData.stick.position.x = 0; rod.userData.hold.position.x = MM(300 * (1 - 0.6 * u));
        beads.forEach((b, i) => { b.visible = i / N < u; }); app.sfx?.engine?.('welder', on ? 0.4 : 0); sp.step(on ? new THREE.Vector3(r.x + x, r.top + yS, r.z + z) : null, new THREE.Vector3(Math.cos(a) * 0.4, -0.1, Math.sin(a) * 0.4), 2); }],
      [0.8 * k, (u) => { sp.step(null); hot.color.setRGB(1 - 0.75 * u, 0.55 * (1 - u) + 0.2, 0.2); if (u >= 1) { w.visible = true; for (const b of beads) b.visible = false; } }], wait(0.15));
  }

  status() {
    const L = this.stage, n = this.waiting(L).length, H = { mark: T('Проведите от угла до угла дома — сваи встанут по осям стен. Г-образный дом — второй прямоугольник от любой сваи', 'Drag from corner to corner of the house — the piles go along the walls’ axes. An L-shaped house — a second rectangle from any pile'),
      screw: T('Коснитесь колышка — сваю завинтят ломом и рычагами по уровню. «Всё поле» — одну за другой', 'Tap a peg — the pile is screwed in with a bar and levers, plumb. “Whole field” — one after another'), cut: T('Коснитесь сваи — болгарка срежет её по лазеру', 'Tap a pile — the grinder cuts it to the laser'),
      fill: T('Коснитесь сваи — ствол заполнят цементно-песчаной смесью', 'Tap a pile — the tube is filled with a sand-cement mix'), head: T('Коснитесь сваи — оголовок поставят, выверят и приварят', 'Tap a pile — the head is set, levelled and welded'), del: T('Коснитесь колышка или сваи — уберут', 'Tap a peg or a pile — it is taken away') };
    return H[L] + (NEED[L] != null && this.all().length ? T(` · ждут: ${n}`, ` · waiting: ${n}`) : '');
  }
}

// an angle grinder with a 125 mm disc: the disc's edge at the tube (its centre out along +x), the body on outwards
function grinder() {
  const m = mats(), g = new THREE.Group(), h = new THREE.Group(), R = PILE.d / 2 + 56, add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(MM(x), MM(y), MM(z)); o.castShadow = true; h.add(o); return o; }, C = (a, b, l) => new THREE.CylinderGeometry(MM(a), MM(b), MM(l), 20);
  const disc = add(C(62, 62, 2), m.dark, R, 0, 0); g.userData.disc = disc; add(new THREE.CylinderGeometry(MM(68), MM(68), MM(24), 20, 1, false, 0.2, Math.PI - 0.4), m.steel, R, 12, 0);
  add(C(24, 28, 46), m.steel, R, 34, 0); for (const [a, b, l, x, mt] of [[30, 34, 130, R + 90, m.body], [27, 30, 120, R + 215, m.black]]) add(C(a, b, l), mt, x, 45, 0).rotation.z = Math.PI / 2;
  const hd = add(C(15, 15, 120), m.black, R + 5, 45, 85); hd.rotation.x = Math.PI / 2; g.add(h); return g;
}
// a stick electrode in its holder, aslant to the seam: burnt down as it goes (its tip at the origin)
function electrode() {
  const m = mats(), g = new THREE.Group(), t = new THREE.Group(); t.rotation.z = -0.7; const st = new THREE.Mesh(new THREE.CylinderGeometry(MM(2.6), MM(2.6), MM(300), 8).rotateZ(Math.PI / 2).translate(MM(150), 0, 0), m.zinc), hold = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(MM(16), MM(14), MM(210), 14).rotateZ(Math.PI / 2).translate(MM(85), 0, 0), m.black), c = new THREE.Mesh(new THREE.BoxGeometry(MM(60), MM(30), MM(26)), m.body); hold.add(b, c); t.add(st, hold); g.add(t); g.userData = { stick: st, hold }; return g;
}
// sparks: short bright streaks thrown from a point, falling
class Sparks {
  constructor(n = 70) { this.p = []; this.n = n; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.mesh.frustumCulled = false; }
  step(at, dir, k = 5) {
    const A = this.mesh.geometry.attributes.position, dt = 1 / 45; this.p = this.p.filter((q) => (q.t -= dt) > 0);
    if (at) for (let i = 0; i < k && this.p.length < this.n; i++) { const R = () => (Math.random() - 0.5) * 0.7; this.p.push({ x: at.clone(), v: dir.clone().add(new THREE.Vector3(R(), R() * 0.6, R())).multiplyScalar(MM(3500 + Math.random() * 3000)), t: 0.12 + Math.random() * 0.25 }); }
    A.array.fill(0); this.p.forEach((q, i) => { q.v.y -= MM(9810) * dt; q.x.addScaledVector(q.v, dt); A.setXYZ(i * 2, q.x.x, q.x.y, q.x.z); const e = q.x.clone().addScaledVector(q.v, -0.012); A.setXYZ(i * 2 + 1, e.x, e.y, e.z); });
    this.mesh.geometry.setDrawRange(0, this.p.length * 2); A.needsUpdate = true;
  }
}
