import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { FitJob, wait, hammer, ease } from './fitJob.js';
import { uStrength } from './lintels.js';
import { isSlab } from './slab.js';
import { plan as beltPlan, cellAt, toWorld, beltContains } from './belt.js';
import { LANG } from '../i18n/i18n.js';
import { STAIR, stairNums, stairPoint, stairMatrix, castDone } from '../world/stair.js';
import { spiralTheta } from '../world/stairSteps.js';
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
        const taken = this.app.objects.all('stair').some((o) => o.slab === b.id);   // (wells one over another: the lowest with no stair in it yet)
        if (!best || (taken === best.taken ? b.top < best.b.top : best.taken)) best = { b, taken, rect: [a0 * c, b0 * c, a1 * c, b1 * c], sp, tp };
      }
    }
    return best;
  }
  // the floor's cast concrete under (x, z), below y (its top), or null; over: a well in a floor counts as that floor (wells one over
  // another: the upper flight passes over the lower well, its foot past it — not on the storey below)
  floorAt(x, z, below, over = false) {
    let top = null;
    for (const b of this.app.objects.all('belt')) {
      if (!(b.fill > 0.3) || b.top > below - MM(500)) continue;
      const k = cellAt(b, x, z), i = k < 0 ? -1 : beltPlan(b).index[k];
      if (i >= 0) { const y = b.top + (b.lv?.[i] || 0) * S; if (top == null || y > top) top = y; }
      else if (over && isSlab(b) && b.holes?.length) { const [q, w] = toFrameW(b, x, z); if (b.holes.some(([a0, b0, a1, b1]) => q >= a0 * b.c && q <= a1 * b.c && w >= b0 * b.c && w <= b1 * b.c) && (top == null || b.top + b.H > top)) top = b.top + b.H; }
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
      // (the width to the well: 30 mm off each side of it — the owner, 2026-12-12: «автоматически по высоте, по размеру проёма»)
      const across = (alongS ? t1 - t0 : s1 - s0) / S, w = Math.min(STAIR.width[1], Math.round((across - 60) / 10) * 10);
      const y1 = b.top + b.H;
      const cand = (flip ? [far, near] : [near, far]).map((E) => {
        const c = at0(E), y0 = this.floorAt(c.ex - c.ux0 * MM(1500), c.ez - c.uz0 * MM(1500), b.top, true), H = y0 == null ? this.height : (y1 - y0) / S;
        // (the steps to the storey and to the floor there: the comfortable one first, then a shorter run — a steeper rise, a narrower going —
        // till its foot is on the floor: auto, the owner 2026-12-12)
        const fits = this._fits(H, w);
        let F = fits[0], L = (F.n - 1) * F.g, footOn = false;
        for (const F1 of fits) { const L1 = (F1.n - 1) * F1.g;
        // (every 250 mm from 0,4 of the run to past its foot: one floor, no gap — the pavilion and the ridge stand 0,7 m apart)
        const on1 = F1.spiral || (y0 != null && Array.from({ length: Math.ceil((L1 * 0.6 + 300) / 250) + 1 }, (_, k) => Math.min(L1 + 150, L1 * 0.4 + k * 250)).every((d) => { const y = this.floorAt(c.ex - c.ux0 * MM(d), c.ez - c.uz0 * MM(d), b.top, d < L1 - 300); return y != null && Math.abs(y - y0) < MM(30); }));
          if (on1) { F = F1; L = L1; footOn = true; break; } }
        return { ...c, y0, H, F, L, footOn };
      });
      const C = cand.find((c) => c.footOn) || cand[0], { ex, ez, ux0, uz0, y0, H, F, L } = C;
      // (a spiral: its post in the well's middle, arriving toward the edge)
      const [cx, cz] = toWorld(b, mid[0], mid[1]), at = F.spiral ? [cx, cz] : [ex - ux0 * MM(L), ez - uz0 * MM(L)];
      if (F.spiral && Math.min(s1 - s0, t1 - t0) / S < F.D + 50 - 1) why = T(`Проём мал для винтовой Ø${dec(F.D / 1000, 1)} м — нужен ${F.D + 100} × ${F.D + 100} мм`, `The well is small for a Ø${dec(F.D / 1000, 1)} m spiral — ${F.D + 100} × ${F.D + 100} mm needed`);
      rec = { ...base, x: +at[0].toFixed(6), z: +at[1].toFixed(6), dir: [+ux0.toFixed(6), +uz0.toFixed(6)], y0: y0 ?? y1 - MM(H), y1, n: F.n, g: F.g, w: F.w, ...(F.spiral ? { D: F.D } : {}), slabT: Math.round(b.H / S), slab: b.id };
      why = why || F.why || null;
      if (!why && this.kind === 'ready' && b.fill > 0.3 && !b.stripped) why = T('Готовую лестницу ставят на отделке: сначала распалубка перекрытия над проёмом', 'A ready stair goes in at the finishing: strike the slab over the well first');
      if (why) { /* (said) */ } else if (y0 == null) why = T('Под лестницей нет залитого пола — сначала бетон внизу (плита, перекрытие)', 'No cast floor under the stair — the concrete below first (a slab, a floor)');
      else if (!C.footOn) why = T(`Марш ${dec(L / 1000, 1)} м не помещается: его низ — за полом (стена, край плиты) с обеих сторон проёма. Проём длиннее, ступени круче или Г-образная`, `The ${dec(L / 1000, 1)} m flight does not fit: its foot is off the floor (a wall, the slab's edge) on both sides of the well. A longer well, steeper steps or an L-stair`);
      else if (!F.spiral && rec.w < STAIR.width[0] - 0.5 && this.kind !== 'ready') why = T(`Проём узкий: марш ${w} мм — нужно не меньше ${STAIR.width[0]}; расширьте проём`, `The well is narrow: the flight ${w} mm — at least ${STAIR.width[0]}; widen the well`);
      else {
        // the headroom: from each nosing to the slab's soffit over it (outside the well), at least 2,0 m
        const N = stairNums(rec), wellLen = (alongS ? s1 - s0 : t1 - t0) / S;
        let head = Infinity; if (!F.spiral) for (let k = 0; k < N.n - 1; k++) { const a = k * N.g; if (N.L - a > wellLen) head = Math.min(head, N.H - (rec.slabT || 200) - (k + 1) * N.h); }
        if (F.spiral && F.D < 1200) note += F.sp ? T(` Компактная винтовая Ø${dec(F.D / 1000, 2)} м: ступень ${dec(F.sp.tread / 1000, 2)} м, проступь на линии хода ${dec(F.sp.walk / 1000, 2)} м — ходить боком (удобно от Ø1,4 м).`, ` A compact Ø${dec(F.D / 1000, 2)} m spiral: the tread ${dec(F.sp.tread / 1000, 2)} m, the going on the walking line ${dec(F.sp.walk / 1000, 2)} m — walked sideways (comfortable from Ø1.4 m).`)
          : T(` Компактная винтовая Ø${dec(F.D / 1000, 2)} м — ходить тесно (удобно от Ø1,4 м).`, ` A compact Ø${dec(F.D / 1000, 2)} m spiral — tight to walk (comfortable from Ø1.4 m).`);
        if (F.sp?.head != null && F.sp.head < 2000) note += T(` Над головой под верхним витком ${dec(F.sp.head / 1000, 2)} м < 2,0 м.`, ` Headroom under the turn above ${dec(F.sp.head / 1000, 2)} m < 2.0 m.`);
        if (head < 2000) note += T(` Просвет над головой ${dec(head / 1000, 2)} м < 2,0 м — проём длиннее на ${dec((2000 - head) / (N.h / N.g) / 1000, 1)} м или ступени круче`, ` Headroom ${dec(head / 1000, 2)} m < 2.0 m — the well ${dec((2000 - head) / (N.h / N.g) / 1000, 1)} m longer or steeper steps`);
        if (!(b.fill > 0.3)) note += T(' Плита ещё не залита — марш зальют вместе с ней.', ' The slab is not cast yet — the flight goes in with it.');
      }
    } else {
      // no well over it: a stair to nowhere — allowed, its height from the slider; said (the foreman: it hangs as a cantilever)
      const y0 = this.floorAt(p.x, p.z, p.y + MM(800));
      const H = this.height, F = this._fit(H, null), L = 0;   // (no well: a ready one as made across)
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
  // the steps for a storey H and a well's width w — auto (the owner, 2026-12-12: «все лестницы автоматически подбирались по высоте, по размеру
  // проёма»): a cast one — the rise nearest 170 within 150–200, the going by 2h + b = 630 (250–320); then shorter runs (a narrower going, a
  // steeper rise) for a well or a floor too short; a ready one — its own count, stretched to the storey and the well
  _fits(H, w) {
    if (this.kind === 'ready') return [this._fit(H, w)];
    const out = [], nHi = Math.max(3, Math.floor(H / STAIR.rise[0])), nLo = Math.max(3, Math.ceil(H / STAIR.rise[1])), n0 = Math.min(nHi, Math.max(nLo, Math.round(H / 170)));
    for (let n = n0; n >= nLo; n--) {
      const h = H / n, gc = Math.min(STAIR.going[1], Math.max(STAIR.going[0], Math.round((630 - 2 * h) / 5) * 5));
      for (const g of [gc, 280, 265, 250]) if (g <= gc && !out.some((f) => f.n === n && f.g === g)) out.push({ n, g, w });
    }
    return out.length ? out : [{ n: n0, g: 280, w }];
  }
  _fit(H, w) {
    if (this.kind !== 'ready') return this._fits(H, w)[0];
    // (by its steps — the owner, 2026-12-12 «готовые — по числу ступеней»: its own rise kept, the count of risers to the storey (the model
    // re-stepped, `restep`), the rest ≤ ±6 % in height; the going by 2h + b = 630 within ±12 % of its own)
    const M = STAIR_MODELS[this.model], h0 = M.H * 1000 / M.risers, lim = M.spiral ? 230 : 200;
    let n = Math.max(3, Math.round(H / h0)); while (H / n > lim && n < 40) n++; while (H / n < 140 && n > 3) n--;
    // (a spiral of more than one turn: the headroom under the tread a turn over ≥ 2,0 m — steeper (fewer risers) while the rise ≤ 230: the
    // realist; its tread's angle from the model itself)
    const th = M.spiral ? spiralTheta(this.V?.models.got.get(this.model), M) : null, perTurn = th ? 2 * Math.PI / th : 0, headOf = (k) => perTurn * H / k - 60;
    if (th) while (headOf(n) < 2000 && H / (n - 1) <= lim && n > 3) n--;
    const h = H / n;
    const gLo = Math.max(240, M.going * 900), gHi = Math.max(gLo, Math.min(300, M.going * 1120));
    const g = M.spiral ? 0 : Math.floor(Math.min(gHi, Math.max(gLo, Math.round((630 - 2 * h) / 5) * 5)));
    const why = h > lim || h < 140 ? T(`«${M.name}»: этаж ${dec(H / 1000, 2)} м — ступени не подобрать`, `«${M.en}»: a ${dec(H / 1000, 2)} m storey — no step count fits`) : null;
    const w0 = Math.round((M.width || 1) * 1000), ww = M.spiral ? w0 : Math.round(Math.min(w0 * 1.2, Math.max(w0 * 0.8, w || w0)) / 10) * 10;
    // (a spiral: its diameter to the well — 100 mm less than its short side, down to Ø1,0 m (a compact one, tight to walk: said), up to
    // 1,15 of its own — the owner, 2026-12-12)
    const D0 = Math.round((M.D || 0) * 1000), D = M.spiral && w ? Math.round(Math.min(D0 * 1.15, Math.max(1000, w + 60 - 100)) / 10) * 10 : D0;
    // (the numbers of a spiral for its hint: its tread from the post, its going on the walking line (2/3 out), its headroom)
    const sp = th ? { tread: Math.round(D / 2 - 50), walk: Math.round(th * D / 2 * 0.66), head: n * h > perTurn * h ? Math.round(headOf(n)) : null } : null;
    return { n, g, w: ww, spiral: !!M.spiral, D, why, sp };
  }
  // what the numbers are: «17 × 171, проступь 280, 2h + b = 622»
  words(r) {
    const M = r.kind === 'ready' ? STAIR_MODELS[r.model] : null;
    if (M?.spiral) { const N = stairNums(r); return T(`винтовая Ø${dec((r.D || M.D * 1000) / 1000, 2)} м, ${N.n} × ${Math.round(N.h)} мм`, `spiral Ø${dec((r.D || M.D * 1000) / 1000, 2)} m, ${N.n} × ${Math.round(N.h)} mm`); }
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
  // a fan of pieces over T seconds: each piece moves in d seconds from its own start (the realist 391: the whole ≤ 2,5 s, every piece in
  // motion ≥ 3 frames, ≤ 0,25 m a frame); fn(i, u) places piece i at u (0 → 1), land(i) when it lands
  _fan(n, T, d, fn, land) {
    const t0 = (i) => n > 1 ? (T - d) * i / (n - 1) : 0, done = new Set();
    return [T, (u) => { for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(1, (u * T - t0(i)) / d)); fn(i, v); if (v >= 1 && !done.has(i)) { done.add(i); land?.(i); } } }];
  }
  // the formwork goes up: the supports and ledgers from the bottom up, the joists, the deck, the heel board, the side boards
  // (the riser boards — after the cage), then the record
  _form(P) {
    const app = this.app, rec = { ...P.rec, form: true }, G = this.V.formGroup(rec, null, ['props', 'ledger', 'joist', 'deck', 'heel', 'side']), basis = new THREE.Matrix3().setFromMatrix4(stairMatrix(rec));
    const ps = G.children, off = ps.map((g) => new THREE.Vector3(...g.userData.from).applyMatrix3(basis));
    for (const g of ps) g.visible = false;
    const steps = [this._fan(ps.length, 2.3, 0.32, (i, u) => { const g = ps[i]; g.visible = u > 0; g.position.copy(off[i]).multiplyScalar(1 - ease(u)); },
      (i) => app.sfx?.play?.(ps[i].userData.kind === 'props' ? 'metal_hit' : 'plank', { gap: 0.09 }))];
    new FitJob(app, { parts: [G], steps, commit: () => {
      this._save('stair-form', () => { this.sel = app.objects.add(rec).id; });
      this.toast(T(`Опалубка марша: опоры по высоте (стойки, ниже 1,6 м — брус на клиньях), ригели, балки, фанера 21, пятка у пола, боковые щиты выше носиков на 30 с подкосами. ${this.words(rec)}.${P.note} Дальше «Каркас» (подступенки — после него).`,
        `Stair formwork: supports by height (props; under 1.6 m timber on wedges), ledgers, joists, 21 plywood, the heel board, side boards 30 over the nosings with braces. ${this.words(rec)}.${P.note} Next “Cage” (the riser boards after it).`));
    } });
  }
  // the cage: the chairs, the starters (in the floor, out of the slab's edge), the bottom bars one by one, the distribution bars,
  // the steps' bars from the bottom up — each dropped 70 mm; then the riser boards hung one by one from the bottom
  _cage(r) {
    const app = this.app;
    if (!r.form || r.stripped) { this.toast(T('Сначала опалубка («Опалубка»)', 'The formwork first')); return; }
    if (r.cage) { this.toast(T('Каркас уже стоит — дальше «Бетон», шланг: снизу вверх по ступеням', 'The cage is in — next “Concrete”, the hose: from the bottom step up')); return; }
    if ((r.fill || 0) > 0) { this.toast(T('Бетон уже льют', 'Concrete is being poured')); return; }
    const g = this.V.cageGroup(r), ps = g.children, drop = MM(70), R = this.V.formGroup({ ...r, cage: true }, null, ['riser']), rs = R.children;
    const basis = new THREE.Matrix3().setFromMatrix4(stairMatrix(r)), ro = rs.map((q) => new THREE.Vector3(...q.userData.from).applyMatrix3(basis));
    for (const q of [...ps, ...rs]) q.visible = false;
    const steps = [this._fan(ps.length, 1.45, 0.12, (i, u) => { const q = ps[i]; q.visible = u > 0; q.position.y = drop * (1 - u * u); },
      (i) => { if (i % 3 === 0) app.sfx?.play?.('rebar', { gap: 0.14 }); }),
    this._fan(rs.length, 0.95, 0.2, (i, u) => { const q = rs[i]; q.visible = u > 0; q.position.copy(ro[i]).multiplyScalar(1 - ease(u)); }, () => app.sfx?.play?.('plank', { gap: 0.1 }))];
    new FitJob(app, { parts: [g, R], steps, commit: () => {
      this._save('stair-cage', () => app.objects.update(r.id, { cage: true }));
      this.toast(T('Каркас: стульчики 25, выпуски из пола и из торца плиты (Ø12, внахлёст 480), рабочие Ø12 через 150, распределительные Ø8 через 200, в каждой ступени Г-стержень Ø8 и Ø10 у носика; подступенки навешены. Дальше «Бетон» — шланг, снизу вверх.',
        'Cage: chairs 25, starters from the floor and the slab’s edge (Ø12, lapped 480), bottom bars Ø12 every 150, distribution Ø8 every 200, an L bar Ø8 in each step and Ø10 at the nosing; riser boards hung. Next “Concrete” — the hose, bottom up.'));
    } });
  }
  // striking: at 20 % of the strength the riser and side boards (the treads trowelled), at 100 % the deck and its supports — each
  // piece down off the concrete first, then out sideways (the realist 391: not back up the way it came, through the concrete)
  _strip(r) {
    const app = this.app;
    if (r.kind === 'ready') { this.toast(T('Это готовая лестница — снимать нечего', 'A ready stair — nothing to strike')); return; }
    if (!castDone(r)) { this.toast((r.fill || 0) > 0 ? T('Марш залит не доверху — долейте шлангом', 'The flight is not full — pour on') : T('Сначала бетон («Бетон» → шланг)', 'The concrete first')); return; }
    if (r.stripped) { this.toast(T('Опалубку уже сняли', 'Struck already')); return; }
    const k = uStrength({ pourT: r.pourT }, app.clock);
    if (k < 0.2) { this.toast(T(`Бетон набирает прочность: ${Math.round(k * 100)} % — подступенки и щиты снимают через 1–2 суток, днище и стойки при 70–80 %`, `The concrete gains strength: ${Math.round(k * 100)} % — riser and side boards come off after 1–2 days, the deck and props at 70–80 %`)); return; }
    const all = k >= 1, first = !r.sidesOff;
    if (!all && !first) { this.toast(T(`Днище и стойки — при 70–80 % прочности, сейчас ${Math.round(k * 100)} %`, `The deck and props at 70–80 % of the strength — now ${Math.round(k * 100)} %`)); return; }
    const kinds = [...(first ? ['riser', 'side', 'heel'] : []), ...(all ? ['deck', 'joist', 'ledger', 'props'] : [])];
    const G = this.V.formGroup({ ...r, cage: true }, null, kinds), basis = new THREE.Matrix3().setFromMatrix4(stairMatrix(r));
    const ORD = { riser: 0, side: 1, heel: 2, deck: 3, joist: 4, ledger: 5, props: 6 };
    const ps = G.children.slice().sort((p, q) => ORD[p.userData.kind] - ORD[q.userData.kind]);
    const down = ps.map((g) => new THREE.Vector3(0, g.userData.out[1] < 0 ? g.userData.out[1] : 0, 0).applyMatrix3(basis)), side = ps.map((g) => new THREE.Vector3(...g.userData.out).setY(Math.max(0, g.userData.out[1])).applyMatrix3(basis));
    this._save('stair-strip', () => app.objects.update(r.id, all ? { stripped: true, sidesOff: true } : { sidesOff: true }));
    const steps = [this._fan(ps.length, 2.3, 0.4, (i, u) => { const g = ps[i], a = Math.min(1, u / 0.3), b2 = Math.max(0, (u - 0.3) / 0.7); g.position.copy(down[i]).multiplyScalar(a).addScaledVector(side[i], b2 * b2); g.visible = u < 1; },
      (i) => app.sfx?.play?.(ps[i].userData.kind === 'props' ? 'metal_hit' : 'crowbar', { vol: 0.6, gap: 0.12 }))];
    new FitJob(app, { parts: [G], steps, commit: () => this.toast(all
      ? T('Распалубили: днище, балки, ригели, стойки — марш стоит сам. Носики острые — дальше отделка ступеней', 'Struck: the deck, joists, ledgers, props — the flight stands by itself. Sharp nosings — the treads’ finish next')
      : T('Сняли подступенки и боковые щиты, проступи затёрли. Днище и стойки — при 70–80 % прочности', 'The riser and side boards off, the treads trowelled. The deck and props at 70–80 % of the strength')) });
  }
  // a ready stair: carried in along its run from below, under the well, its top brought to the well's edge, then set down
  _ready(P) {
    const app = this.app, rec = { ...P.rec, kind: 'ready', model: this.model }, g = this.V.models?.mesh(rec);
    if (!g) { this.toast(T('Модель лестницы ещё грузится — секунду', 'The stair model is loading — a second')); this.V.models?.load(rec.model).then(() => app.ui?.refresh?.()); return; }
    const M = STAIR_MODELS[rec.model], p0 = g.position.clone(), back = new THREE.Vector3(-rec.dir[0], 0, -rec.dir[1]).multiplyScalar(M.spiral ? 0 : MM(900)), up = MM(M.spiral ? 300 : 120);
    const steps = [[1.4, (u) => { const a = Math.min(1, u / 0.7), b2 = Math.max(0, (u - 0.7) / 0.3); g.position.copy(p0).addScaledVector(back, 1 - ease(a)); g.position.y += up * (1 - ease(b2)); if (u >= 1) app.sfx?.play?.('thud', { vol: 0.6 }); }]];
    const N = stairNums(rec); steps.push(hammer(app, stairPoint(rec, M.spiral ? 0 : 150, 40, 0), new THREE.Vector3(0, 1, 0), 2, 0.12, null, null, 'drill'));
    void N;
    new FitJob(app, { parts: [g], steps, commit: () => {
      this._save('stair-ready', () => { this.sel = app.objects.add(rec).id; });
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
