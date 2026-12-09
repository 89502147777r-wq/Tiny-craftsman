import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { FitJob, wait, hammer, ease } from './fitJob.js';
import { uStrength } from './lintels.js';
import { isSlab } from './slab.js';
import { plan as beltPlan, cellAt, toWorld, beltContains } from './belt.js';
import { LANG } from '../i18n/i18n.js';
import { STAIR, stairNums, stairPoint, stairMatrix, castDone } from '../world/stair.js';
import { STAIR_MODELS } from '../world/stairModels.js';

// «Стены → Лестница» (the owner, 2026-12-09): «Бетонная» — the cast flight, as the foreman told it (stair.js): «Размеры»
// (the sliders: the rise, the going, the width, the waist), «Опалубка» (a touch in the stair well — or where it goes: the
// flight stands under the well along its long side, its top step at the well's edge; «↻» the other way), «Каркас» (a touch
// on its formwork), the concrete — «Бетон», the hose, from the bottom step up — and «Распалубка»; «Готовая» — a ready
// stair (a model, stairModels.js) put in the same place.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const EN = () => LANG === 'en';
export const STAIR_TABS = [['form', 'Опалубка'], ['cage', 'Каркас'], ['strip', 'Распалубка']];
const T = (ru, en) => (EN() ? en : ru);
const dec = (v, k = 1) => (EN() ? v.toFixed(k) : v.toFixed(k).replace('.', ','));

export class StairWork {
  constructor(app) { this.app = app; this.drag = null; this.sel = null; }
  get s() { return this.app.settings; }
  get kind() { return this.s.stairKind === 'ready' ? 'ready' : 'conc'; }
  get stage() { const v = this.s.stairStage; return ['size', 'form', 'cage', 'strip', 'del'].includes(v) ? v : 'form'; }
  get model() { return STAIR_MODELS[this.s.stairModel] ? this.s.stairModel : Object.keys(STAIR_MODELS)[0]; }
  get rise() { return clamp(this.s.stairRise || 175, ...STAIR.rise); }
  get going() { return clamp(this.s.stairGoing || 280, ...STAIR.going); }
  get width() { return clamp(this.s.stairW || 1000, ...STAIR.width); }
  get waist() { return clamp(this.s.stairT || 150, ...STAIR.waist); }
  get height() { return clamp(this.s.stairH || 2900, ...STAIR.H); }
  get V() { return this.app.wallView?.stairs; }
  toast(m) { this.app.ui?.toast(m); }
  _save(label, fn) { return this.app.journal.act(label, {}, this.app.clock, fn); }

  // ---- where it goes --------------------------------------------------------------------------------
  // the stair well in a slab over p (its rectangle in the world, its slab), or null
  well(p) {
    let best = null;
    for (const b of this.app.objects.all('belt')) {
      if (!isSlab(b) || !b.holes?.length || b.top + b.H < p.y - MM(50)) continue;   // (the finger on the floor under the well, or on the slab by it)
      for (const [a0, b0, a1, b1] of b.holes) {
        const c = b.c, [sp, tp] = toFrameW(b, p.x, p.z), pad = MM(600);
        if (sp < a0 * c - pad || sp > a1 * c + pad || tp < b0 * c - pad || tp > b1 * c + pad) continue;
        if (!best || b.top < best.b.top) best = { b, rect: [a0 * c, b0 * c, a1 * c, b1 * c], sp, tp };
      }
    }
    return best;
  }
  // the floor's cast concrete under (x, z), below y (its top), or null
  floorAt(x, z, below) {
    let top = null;
    for (const b of this.app.objects.all('belt')) {
      if (!(b.fill > 0.3) || b.top > below - MM(500)) continue;
      const k = cellAt(b, x, z), i = k < 0 ? -1 : beltPlan(b).index[k];
      if (i >= 0) { const y = b.top + (b.lv?.[i] || 0) * S; if (top == null || y > top) top = y; }
    }
    const t = this.app.terrain;
    if (t?.inside?.(x, z)) { const i = t.index(x, z); if (t.conc[i] > MM(20)) { const y = t.heightAt(x, z); if (y < below - MM(500) && (top == null || y > top)) top = y; } }
    return top;
  }
  // the flight for a finger at p: { rec, why, note }
  plan(p) {
    if (!p) return null;
    const app = this.app, W = this.well(p), flip = !!this.s.stairFlip;
    let rec, why = null, note = '';
    const base = { type: 'stair', kind: this.kind, g: this.going, t: this.waist, ...(this.kind === 'ready' ? { model: this.model } : {}) };
    if (W) {
      const { b, rect } = W, [s0, t0, s1, t1] = rect, alongS = s1 - s0 >= t1 - t0;
      // the long side of the well: the run; the top step at the short edge nearer the finger (↻ — the other one)
      const mid = [(s0 + s1) / 2, (t0 + t1) / 2], near = alongS ? (W.sp < mid[0] ? s0 : s1) : (W.tp < mid[1] ? t0 : t1), far = alongS ? (near === s0 ? s1 : s0) : (near === t0 ? t1 : t0);
      // (the foot must land on the floor: the edge nearer the finger first (↻ — the other one); if the flight's foot there is off the
      // floor (through a wall, past the slab under it), the other edge)
      const at0 = (E) => {
        const up = Math.sign(E - (alongS ? mid[0] : mid[1])) || 1, [ex, ez] = alongS ? toWorld(b, E, mid[1]) : toWorld(b, mid[0], E);
        return { ex, ez, ux0: alongS ? b.u[0] * up : -b.u[1] * up, uz0: alongS ? b.u[1] * up : b.u[0] * up };
      };
      const across = (alongS ? t1 - t0 : s1 - s0) / S, w = Math.min(this.width, Math.round((across - 60) / 10) * 10);
      const y1 = b.top + b.H;
      const cand = (flip ? [far, near] : [near, far]).map((E) => {
        const c = at0(E), y0 = this.floorAt(c.ex - c.ux0 * MM(1500), c.ez - c.uz0 * MM(1500), b.top), H = y0 == null ? this.height : (y1 - y0) / S, F = this._fit(H, w), L = (F.n - 1) * F.g;
        // (every 250 mm from 0,4 of the run to past its foot: one floor, no gap — the pavilion and the ridge stand 0,7 m apart)
        const footOn = F.spiral || (y0 != null && Array.from({ length: Math.ceil((L * 0.6 + 300) / 250) + 1 }, (_, k) => Math.min(L + 150, L * 0.4 + k * 250)).every((d) => { const y = this.floorAt(c.ex - c.ux0 * MM(d), c.ez - c.uz0 * MM(d), b.top); return y != null && Math.abs(y - y0) < MM(30); }));
        return { ...c, y0, H, F, L, footOn };
      });
      const C = cand.find((c) => c.footOn) || cand[0], { ex, ez, ux0, uz0, y0, H, F, L } = C;
      // (a spiral: its post in the well's middle, arriving toward the edge)
      const [cx, cz] = toWorld(b, mid[0], mid[1]), at = F.spiral ? [cx, cz] : [ex - ux0 * MM(L), ez - uz0 * MM(L)];
      if (F.spiral && Math.min(s1 - s0, t1 - t0) / S < F.D + 50) why = T(`Проём мал для винтовой Ø${dec(F.D / 1000, 1)} м — нужен ${F.D + 100} × ${F.D + 100} мм`, `The well is small for a Ø${dec(F.D / 1000, 1)} m spiral — ${F.D + 100} × ${F.D + 100} mm needed`);
      rec = { ...base, x: +at[0].toFixed(6), z: +at[1].toFixed(6), dir: [+ux0.toFixed(6), +uz0.toFixed(6)], y0: y0 ?? y1 - MM(H), y1, n: F.n, g: F.g, w: F.w, slabT: Math.round(b.H / S), slab: b.id };
      why = why || F.why || null;
      if (why) { /* (said) */ } else if (y0 == null) why = T('Под лестницей нет залитого пола — сначала бетон внизу (плита, перекрытие)', 'No cast floor under the stair — the concrete below first (a slab, a floor)');
      else if (!C.footOn) why = T(`Марш ${dec(L / 1000, 1)} м не помещается: его низ — за полом (стена, край плиты) с обеих сторон проёма. Проём длиннее, ступени круче или Г-образная`, `The ${dec(L / 1000, 1)} m flight does not fit: its foot is off the floor (a wall, the slab's edge) on both sides of the well. A longer well, steeper steps or an L-stair`);
      else if (!F.spiral && rec.w < STAIR.width[0] - 0.5 && this.kind !== 'ready') why = T(`Проём узкий: марш ${w} мм — нужно не меньше ${STAIR.width[0]}; расширьте проём`, `The well is narrow: the flight ${w} mm — at least ${STAIR.width[0]}; widen the well`);
      else {
        // the headroom: from each nosing to the slab's soffit over it (outside the well), at least 2,0 m
        const N = stairNums(rec), wellLen = (alongS ? s1 - s0 : t1 - t0) / S;
        let head = Infinity; if (!F.spiral) for (let k = 0; k < N.n - 1; k++) { const a = k * N.g; if (N.L - a > wellLen) head = Math.min(head, N.H - (rec.slabT || 200) - (k + 1) * N.h); }
        if (head < 2000) note = T(` Просвет над головой ${dec(head / 1000, 2)} м < 2,0 м — проём длиннее на ${dec((2000 - head) / (N.h / N.g) / 1000, 1)} м или ступени круче`, ` Headroom ${dec(head / 1000, 2)} m < 2.0 m — the well ${dec((2000 - head) / (N.h / N.g) / 1000, 1)} m longer or steeper steps`);
        if (!(b.fill > 0.3)) note += T(' Плита ещё не залита — марш зальют вместе с ней.', ' The slab is not cast yet — the flight goes in with it.');
      }
    } else {
      // no well over it: a stair to nowhere — allowed, its height from the slider; said (the foreman: it hangs as a cantilever)
      const y0 = this.floorAt(p.x, p.z, p.y + MM(800));
      const H = this.height, F = this._fit(H, this.width), L = 0;
      const cam = app.camera.position, ax = p.x - cam.x, az = p.z - cam.z, al = Math.hypot(ax, az) || 1;
      let ux = ax / al, uz = az / al; if (Math.abs(ux) > Math.abs(uz)) { ux = Math.sign(ux); uz = 0; } else { uz = Math.sign(uz); ux = 0; }
      if (flip) { ux = -ux; uz = -uz; }
      rec = { ...base, x: +p.x.toFixed(6), z: +p.z.toFixed(6), dir: [ux, uz], y0: y0 ?? p.y, y1: (y0 ?? p.y) + MM(H), n: F.n, g: F.g, w: F.w, slabT: 200 };
      if (y0 == null) why = T('Лестница — на залитый пол: сначала бетон', 'A stair goes on a cast floor: the concrete first');
      else if (F.why) why = F.why;
      else note = T(' Над ней нет перекрытия с проёмом — марш повиснет консолью: сначала перекрытие и проём («Монолит → Перекрытие», «Проём»).', ' No slab with a well over it — the flight would hang as a cantilever: the slab and its well first.');
      void L;
    }
    // (on the plot, not through another stair)
    for (const o of app.objects.all('stair')) if (Math.hypot(o.x - rec.x, o.z - rec.z) < MM(300) && Math.abs(o.y0 - rec.y0) < MM(300)) why = why || T('Здесь уже стоит лестница', 'A stair stands here already');
    return { rec, why, note };
  }
  // the steps for a storey H (mm): the sliders' rise and going — or a ready model's own count, scaled to the storey
  _fit(H, w) {
    if (this.kind !== 'ready') return { n: Math.max(3, Math.round(H / this.rise)), g: this.going, w };
    // a ready stair is made to the storey: its rise = H / its risers, its going by the step rule 2h + b ≈ 630 (the run
    // stretched, not the slope steepened — the oak at 3 m scaled whole gave 223 / 256, 2h + b = 702); too few risers — said
    const M = STAIR_MODELS[this.model], n = M.risers, h = H / n, lim = M.spiral ? 230 : 210;
    const g = M.spiral ? 0 : Math.round(Math.min(300, Math.max(220, 630 - 2 * h)) / 5) * 5;
    const why = h > lim ? T(`«${M.name}» — ${n} подъёмов: на этаж ${dec(H / 1000, 2)} м подъём ${Math.round(h)} мм > ${lim}; она — для этажа до ${dec(n * lim / 1000, 2)} м. Возьмите другую или бетонную`,
      `«${M.en}» has ${n} risers: for a ${dec(H / 1000, 2)} m storey the rise is ${Math.round(h)} mm > ${lim}; it suits a storey up to ${dec(n * lim / 1000, 2)} m. Pick another or a cast one`) : null;
    return { n, g, w: Math.round((M.width || 1) * 1000), spiral: !!M.spiral, D: Math.round((M.D || 0) * 1000), why };
  }
  // what the numbers are: «17 × 171, проступь 280, 2h + b = 622»
  words(r) {
    const M = r.kind === 'ready' ? STAIR_MODELS[r.model] : null;
    if (M?.spiral) { const N = stairNums(r); return T(`винтовая Ø${dec(M.D, 2)} м, ${N.n} × ${Math.round(N.h)} мм`, `spiral Ø${dec(M.D, 2)} m, ${N.n} × ${Math.round(N.h)} mm`); }
    const N = stairNums(r), k = 2 * N.h + N.g, ok = k >= 600 && k <= 640 ? '' : T(' (удобно 600–640)', ' (comfortable 600–640)');
    return T(`${N.n} × ${Math.round(N.h)} мм, проступь ${N.g}, 2h + b = ${Math.round(k)}${ok}, ширина ${r.w}, марш ${dec(N.L / 1000, 2)} м`, `${N.n} × ${Math.round(N.h)} mm, going ${N.g}, 2h + b = ${Math.round(k)}${ok}, width ${r.w}, run ${dec(N.L / 1000, 2)} m`);
  }

  // ---- the finger ---------------------------------------------------------------------------------
  pick(e) { const app = this.app; if (!e || e.clientX === undefined) return null; const id = app.pickObject(e.clientX, e.clientY, 'wall'), r = id && app.objects.get(id); return r?.type === 'stair' ? r : null; }
  down(p, e) {
    const app = this.app;
    if (app.physJob?.fit) app.physJob.finish();
    if (app.physJob) return true;
    const L = this.kind === 'ready' ? 'place' : this.stage, hit = this.pick(e);
    if (L === 'form' || L === 'place' || L === 'size') {
      if (hit && L !== 'place') { this.sel = hit.id; this.toast(this.words(hit)); return true; }
      this.drag = { e0: e && e.clientX !== undefined ? [e.clientX, e.clientY] : null }; this._carry(p); return true;
    }
    if (!hit) return false;
    this.sel = hit.id;
    if (L === 'cage') this._cage(hit);
    else if (L === 'strip') this._strip(hit);
    else if (L === 'del') this.remove(hit.id);
    return true;
  }
  move(p) { if (this.drag && p) this._carry(p); }
  _carry(p) {
    const d = this.drag, P = this.plan(p); d.P = P;
    if (!P) { this.V?.setGhost(null); return; }
    const k = JSON.stringify([P.rec.x, P.rec.z, P.rec.dir, P.rec.n, P.rec.w, !P.why]);
    if (k !== this._gk) { this._gk = k; this.V?.setGhost(P.rec, !P.why); }
    this.app.ui?.showMeasure?.(P.why || this.words(P.rec));
  }
  up() {
    const d = this.drag; this.drag = null; this._gk = null; this.V?.setGhost(null); this.app.ui?.hideMeasure?.();
    if (!d?.P) return;
    if (d.P.why) { this.toast(d.P.why); return; }
    if (this.kind !== 'ready' && this.stage === 'size') { this.toast(this.words(d.P.rec) + '.' + d.P.note + T(' Дальше «Опалубка».', ' Next “Formwork”.')); return; }
    if (this.kind === 'ready') this._ready(d.P); else this._form(d.P);
  }
  interrupt() { this.drag = null; this._gk = null; this.V?.setGhost(null); this.app.ui?.hideMeasure?.(); }
  update() {}

  // ---- the stages -------------------------------------------------------------------------------------
  // the formwork goes up piece by piece: the props on their sole boards, the ledgers, the joists, the deck, the side
  // boards cut to the steps, the riser boards one by one, the end board — then the record
  _form(P) {
    const app = this.app, rec = { ...P.rec, form: true }, G = this.V.formGroup(rec), steps = [], M = stairMatrix(rec), basis = new THREE.Matrix3().setFromMatrix4(M);
    const off = (f) => new THREE.Vector3(...f).applyMatrix3(basis);
    const N = stairNums(rec);
    for (const g of G.children) {
      g.visible = false;
      const kind = g.userData.kind, o = off(g.userData.from), dur = kind === 'riser' ? 0.25 : kind === 'props' ? 0.3 : 0.4;
      const sound = kind === 'props' ? 'metal_hit' : 'plank';
      if (kind === 'riser') {
        // (the riser boards one at a time: split the group's boards into their own pieces)
        const meshes = g.children.slice(); g.visible = true; for (const m of meshes) m.visible = false;
        steps.push([0.05, () => { for (const m of meshes) m.visible = true; g.position.copy(o); }]);
        steps.push([Math.min(2.2, 0.12 * N.n), (u) => { g.position.copy(o).multiplyScalar(1 - ease(u)); if (u >= 1) app.sfx?.play?.('plank', { gap: 0.1 }); }]);
        continue;
      }
      steps.push([dur, (u) => { g.visible = true; g.position.copy(o).multiplyScalar(1 - ease(u)); if (u >= 1) app.sfx?.play?.(sound, { gap: 0.08 }); }]);
      if (kind === 'side') steps.push(hammer(app, stairPoint(rec, N.L * 0.4, N.H * 0.4, rec.w / 2 + 60), new THREE.Vector3(...[rec.dir[1] * -1, 0, rec.dir[0]]), 2, 0.15));
    }
    steps.push(wait(0.1));
    new FitJob(app, { parts: [G], steps, commit: () => {
      this._save('stair-form', () => { this.sel = app.objects.add(rec).id; });
      this.toast(T(`Опалубка марша: стойки на лежнях, ригели, балки, ламинированная фанера 21, боковые щиты по профилю ступеней, подступенки 40 со скосом. ${this.words(rec)}.${P.note} Дальше «Каркас».`,
        `Stair formwork: props on sole boards, ledgers, joists, 21 film-faced plywood, side boards cut to the steps, riser boards 40 bevelled. ${this.words(rec)}.${P.note} Next “Cage”.`));
    } });
  }
  // the cage: the bottom bars, the distribution bars, the step bars — lowered in
  _cage(r) {
    const app = this.app;
    if (!r.form || r.stripped) { this.toast(T('Сначала опалубка («Опалубка»)', 'The formwork first')); return; }
    if (r.cage) { this.toast(T('Каркас уже стоит — дальше «Бетон», шланг: снизу вверх по ступеням', 'The cage is in — next “Concrete”, the hose: from the bottom step up')); return; }
    if ((r.fill || 0) > 0) { this.toast(T('Бетон уже льют', 'Concrete is being poured')); return; }
    const g = this.V.cageGroup(r), lift = MM(600);
    const steps = [[0.05, () => { g.position.y = lift; }], [1.1, (u) => { g.position.y = lift * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('rebar'); }]];
    const N = stairNums(r);
    for (const k of [0.25, 0.6]) steps.push(hammer(app, stairPoint(r, N.L * k, N.H * k + 60, 0), new THREE.Vector3(0, 1, 0), 2, 0.14, null, null, 'hook'));
    new FitJob(app, { parts: [g], steps, commit: () => {
      this._save('stair-cage', () => app.objects.update(r.id, { cage: true }));
      this.toast(T('Каркас: рабочие Ø12 через 150 снизу (защитный слой 25 на стульчиках), распределительные Ø8 через 200, в каждой ступени Г-стержень Ø8 и Ø10 вдоль носика; вверху — внахлёст с выпусками плиты. Дальше «Бетон» — шланг, снизу вверх.',
        'Cage: bottom bars Ø12 every 150 (25 cover on chairs), distribution Ø8 every 200, an L bar Ø8 in each step and Ø10 along the nosing; at the top lapped with the slab’s starter bars. Next “Concrete” — the hose, bottom up.'));
    } });
  }
  _strip(r) {
    const app = this.app;
    if (r.kind === 'ready') { this.toast(T('Это готовая лестница — снимать нечего', 'A ready stair — nothing to strike')); return; }
    if (!castDone(r)) { this.toast((r.fill || 0) > 0 ? T('Марш залит не доверху — долейте шлангом', 'The flight is not full — pour on') : T('Сначала бетон («Бетон» → шланг)', 'The concrete first')); return; }
    if (r.stripped) { this.toast(T('Опалубку уже сняли', 'Struck already')); return; }
    const k = uStrength({ pourT: r.pourT }, app.clock);
    if (k < 1) { this.toast(T(`Бетон набирает прочность: ${Math.round(k * 100)} % — днище и стойки снимают при 70–80 %`, `The concrete gains strength: ${Math.round(k * 100)} % — the deck and props come off at 70–80 %`)); return; }
    const G = this.V.formGroup(r), M = stairMatrix(r), basis = new THREE.Matrix3().setFromMatrix4(M), steps = [];
    this._save('stair-strip', () => app.objects.update(r.id, { stripped: true }));
    // (the riser boards first, then the side boards, the end, the deck with its joists and ledgers, the props last)
    const order = ['riser', 'side', 'end', 'deck', 'joist', 'ledger', 'props'];
    for (const kind of order) for (const g of G.children.filter((q) => q.userData.kind === kind)) {
      const o = new THREE.Vector3(...g.userData.from).applyMatrix3(basis);
      steps.push([kind === 'props' ? 0.3 : 0.35, (u, job) => { if (!job['_s' + g.id]) { job['_s' + g.id] = 1; app.sfx?.play?.(kind === 'props' ? 'metal_hit' : 'crowbar', { vol: 0.6, gap: 0.12 }); } g.position.copy(o).multiplyScalar(u * u); if (u >= 1) g.visible = false; }]);
    }
    new FitJob(app, { parts: [G], steps, commit: () => this.toast(T('Распалубили: подступенки, боковые щиты, днище со стойками. Носики острые, ступени по шнуру — дальше отделка ступеней', 'Struck: the riser boards, the side boards, the deck and props. Sharp nosings — the treads’ finish next')) });
  }
  // a ready stair: brought in and set down where it goes
  _ready(P) {
    const app = this.app, rec = { ...P.rec, kind: 'ready', model: this.model }, g = this.V.models?.mesh(rec);
    if (!g) { this.toast(T('Модель лестницы ещё грузится — секунду', 'The stair model is loading — a second')); this.V.models?.load(rec.model).then(() => app.ui?.refresh?.()); return; }
    const lift = MM(900), steps = [[0.05, () => { g.position.y = lift; }], [0.9, (u) => { g.position.y = lift * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('thud', { vol: 0.6 }); }], [0.4, () => {}]];
    for (const k of [0.1, 0.9]) { const N = stairNums(rec); steps.push(hammer(app, stairPoint(rec, N.L * k, N.H * k + 40, 0), new THREE.Vector3(0, 1, 0), 2, 0.14, null, null, 'drill')); }
    new FitJob(app, { parts: [g], steps, commit: () => {
      this._save('stair-ready', () => { this.sel = app.objects.add(rec).id; });
      const M = STAIR_MODELS[rec.model];
      this.toast(T(`${M.name}: ${this.words(rec)}. ${M.fix}${P.note}`, `${M.en}: ${this.words(rec)}. ${M.fixEn}${P.note}`));
    } });
  }
  remove(id) {
    const app = this.app, r = app.objects.get(id);
    if (!r) return;
    if (r.kind !== 'ready' && (r.fill || 0) > 0) { this.toast(T('Залитый марш не снять', 'A cast flight stays')); return; }
    this._save('stair-remove', () => app.objects.remove(id));
    app.sfx?.seq?.(['plank', 'plank', 'metal_hit']);
    this.toast(T('Лестницу убрали', 'The stair is taken away'));
  }
  status() {
    if (this.kind === 'ready') return T(`${STAIR_MODELS[this.model].name}: коснитесь проёма в перекрытии — лестница встанет вдоль его длинной стороны (↻ — в другую сторону)`, `${STAIR_MODELS[this.model].en}: touch the stair well — it stands along its long side (↻ — the other way)`);
    const L = this.stage;
    if (L === 'cage') return T('Коснитесь опалубки марша — уложат каркас', 'Touch the stair formwork — the cage goes in');
    if (L === 'strip') return T('Коснитесь залитого марша — опалубку снимут, когда бетон наберёт прочность', 'Touch the cast flight — struck once the concrete has the strength');
    if (L === 'del') return T('Коснитесь лестницы без бетона — её уберут', 'Touch a stair with no concrete — it is taken away');
    return T('Коснитесь проёма в перекрытии — марш встанет под ним вдоль длинной стороны, верхняя ступень у края (↻ — в другую сторону). Ползунки в «Размерах»', 'Touch the stair well in the slab — the flight stands under it along its long side, its top step at the edge (↻ — the other way). Sliders in “Sizes”');
  }
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || lo));
const toFrameW = (b, x, z) => { const dx = x - b.o[0], dz = z - b.o[1]; return [dx * b.u[0] + dz * b.u[1], -dx * b.u[1] + dz * b.u[0]]; };
void beltContains;
