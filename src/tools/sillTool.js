import * as THREE from 'three';
import { FitJob, ease, wait, hammer } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { MODEL_SCALE } from '../config.js';
import { PILE } from '../world/screwPiles.js';
import { SILL, layout, same, xz, sillY, lagsAt, lapsAt, timberGroup, hangerGeo, hangersOf, lagGeo, lapGeo, woodMats } from '../world/sills.js';

// «Фундамент → Обвязка»: the waterproofing on the heads, the bottom beams, the lag screws, the joists — each by a touch, or the whole field.
// What goes where is worked out from the piles' fields (layout in world/sills.js); each head, timber and joist is an entry of the journal.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S, UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z), _ray = new THREE.Raycaster();
const T = (ru, en) => (LANG === 'en' ? en : ru), dec = (v, n = 1) => { const s = v.toFixed(n); return LANG === 'en' ? s : s.replace('.', ','); };
export const SILL_STAGES = [['pad', 'Гидроизоляция', 'Waterproofing'], ['beam', 'Брус', 'Beams'], ['fix', 'Проверить и закрепить', 'Check and fix'], ['joist', 'Лаги', 'Joists']];

export class SillTool {
  constructor(app) { this.app = app; this.queue = []; }
  get busy() { return false; }
  get stage() { const s = this.app.settings.slStage; return s === 'del' || SILL_STAGES.some(([k]) => k === s) ? s : 'pad'; }
  get w() { const w = +this.app.settings.slW; return SILL.sizes.includes(w) ? w : 150; }
  get V() { return this.app.sillView; }
  toast(m) { this.app.ui?.toast(m); }
  _act(k, fn) { return this.app.journal.act(k, {}, this.app.clock, fn); }
  blocksOrbit() { return false; }
  move() {} up() {} interrupt() {} abort() { return false; }
  // (worked out again only when the records change)
  plan() { const O = this.app.objects; if (this._ver !== O.ver || this._w !== this.w) { this._ver = O.ver; this._w = this.w; this._plan = layout(O, this.w); } return this._plan; }
  laid(p) { return this.app.objects.all(p.type).find((r) => same(r, p) && Math.abs(r.y - p.y) < MM(5)); }
  update() { const on = this.app.tool === 'sill' && !this.app.physJob && ['beam', 'joist'].includes(this.stage); this.V.setPlan(on ? this.waiting() : null); }

  // ---- what waits ----
  waiting(L = this.stage) {
    const G = this.plan();
    if (L === 'pad') return G.flatMap((g) => this._way(g.piles.filter((r) => r.stage >= 4 && !r.pad)));
    if (L === 'beam') return G.flatMap((g) => g.pieces.filter((p) => !this.laid(p)));
    if (L === 'fix') return G.flatMap((g) => this._way(g.piles.filter((r) => r.pad && !r.lag)));
    if (L === 'joist') return G.flatMap((g) => g.joists.filter((p) => !this.laid(p)));
    return [];
  }
  // (from pile to the nearest pile)
  _way(list) { const o = [], rest = [...list]; let c = rest[0]; while (c) { o.push(c); rest.splice(rest.indexOf(c), 1); const a = c; c = rest.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0]; } return o; }
  // why it can't be done yet, or null
  why(it, L = this.stage) {
    const g = this.plan().find((q) => q.piles.includes(it) || q.pieces.includes(it) || q.joists.includes(it)); if (!g) return T('Сначала винтовые сваи', 'The screw piles first');
    if (L === 'pad') return it.stage >= 4 ? null : T('Сначала приварите оголовок («Винтовые сваи»)', 'Weld the head on first (“Screw piles”)');
    if (L === 'beam') {
      if (it.miss) return T('Под этим брусом не хватает сваи: угол или пролёт висит. Поставьте её («Винтовые сваи → Разметка»)', 'A pile is missing under this beam: a corner or a span hangs. Put it in (“Screw piles → Set out”)');
      if (it.piles.some((r) => r.stage < 4)) return T('Под этим брусом есть свая без оголовка', 'A pile under this beam has no head yet');
      if (it.piles.some((r) => !r.pad)) return T('Сначала гидроизоляция на оголовки: сталь мокнет от росы и гноит брус', 'Waterproofing on the heads first: steel sweats and rots the timber');
      if (it.need.some((p) => !this.laid(p))) return T('Сначала нижние брусья: этот ложится в их врубки сверху', 'The lower timbers first: this one drops into their laps');
      return null;
    }
    if (g.pieces.some((p) => !this.laid(p))) return T('Крепят, когда лежит вся обвязка: сначала выводят диагонали', 'It is fixed when all the beams lie: the diagonals are trued first');
    if (L === 'fix') return it.pad ? null : T('Сначала гидроизоляция', 'Waterproofing first');
    return g.piles.some((r) => r.stage >= 4 && !r.lag) ? T('Сначала закрепите обвязку на всех сваях', 'Fix the beams to all the piles first') : null;
  }
  down(p, e) {
    const app = this.app; if (app.physJob?.fit) app.physJob.finish(); if (app.physJob) return true;
    const it = this.pick(p, e); if (!it) return false;
    if (this.stage === 'del') { this.remove(it); return true; }
    const L = this.stage, done = L === 'pad' ? it.pad : L === 'fix' ? it.lag : this.laid(it);
    if (done) this.toast(T('Здесь это уже сделано', 'Done here already')); else { const w = this.why(it); if (w) this.toast(w); else this.work([it]); }
    return true;
  }
  // what is under the finger for the stage: a head, a timber, a joist
  pick(p, e) {
    const L = this.stage, app = this.app, ray = e?.clientX !== undefined; if (ray) _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    const G = this.plan(), seg = (a, b) => { if (ray) return Math.sqrt(_ray.ray.distanceSqToSegment(a, b)); if (!p) return Infinity; const l = V(b.x - a.x, 0, b.z - a.z), k = l.lengthSq() ? Math.max(0, Math.min(1, ((p.x - a.x) * l.x + (p.z - a.z) * l.z) / l.lengthSq())) : 0; return Math.hypot(p.x - a.x - l.x * k, p.z - a.z - l.z * k); };
    const list = []; if (L === 'pad' || L === 'fix') for (const g of G) for (const r of g.piles) list.push([seg(V(r.x, r.g, r.z), V(r.x, r.top + MM(200), r.z)), r]);
    else { const O = app.objects, P = L === 'beam' ? G.flatMap((g) => g.pieces) : L === 'joist' ? G.flatMap((g) => g.joists) : [...O.all('sill'), ...O.all('joist')]; for (const q of P) { const y = q.y + MM((q.h || q.w) / 2), [a, b] = [xz(q, q.s0 + MM(80)), xz(q, q.s1 - MM(80))]; list.push([seg(V(a[0], y, a[1]), V(b[0], y, b[1])), q]); } if (L === 'del') for (const r of O.all('spile')) if (r.pad) list.push([seg(V(r.x, r.top, r.z), V(r.x, r.top, r.z)) + MM(60), r]); }
    // (of two under the finger: the one that can be done now)
    list.sort((a, b) => a[0] - b[0]); const best = list[0]; if (!best || best[0] > MM(350)) return null;
    if (L !== 'del') { const ok = list.find(([d, q]) => d < best[0] + MM(60) && !(L === 'pad' ? q.pad : L === 'fix' ? q.lag : this.laid(q)) && !this.why(q)); if (ok) return ok[1]; }
    return best[1];
  }
  remove(r) {
    const O = this.app.objects, J = O.all('joist'), near = (j, p) => j.d !== p.d && j.c > p.s0 && j.c < p.s1 && (Math.abs(j.s0 - p.c) < MM(p.w / 2 + 20) || Math.abs(j.s1 - p.c) < MM(p.w / 2 + 20));
    if (r.type === 'sill') {
      if (J.some((j) => near(j, r))) { this.toast(T('На нём держатся лаги — сначала снимите их', 'Joists hang on it — take them off first')); return; }
      if (O.all('sill').some((p) => p !== r && r.cuts.some(([a, b, k]) => { if (k !== 't') return false; const [x, z] = xz(r, (a + b) / 2), s = p.d === 'x' ? x : z, c = p.d === 'x' ? z : x; return Math.abs(c - p.c) < MM(60) && s > p.s0 - MM(10) && s < p.s1 + MM(10); }))) { this.toast(T('Сверху на него опирается другой брус — сначала снимите тот', 'Another timber lies on it — take that one off first')); return; }
    } else if (r.type === 'spile' && O.all('sill').some((p) => { const s = p.d === 'x' ? r.x : r.z, c = p.d === 'x' ? r.z : r.x; return Math.abs(c - p.c) < MM(60) && s > p.s0 - MM(60) && s < p.s1 + MM(60); })) { this.toast(T('На оголовке лежит брус', 'A timber lies on this head')); return; }
    this._act('sill-remove', () => {
      if (r.type === 'spile') { O.update(r.id, { pad: false }); return; }
      if (r.type === 'sill') for (const q of O.all('spile')) { const s = r.d === 'x' ? q.x : q.z, c = r.d === 'x' ? q.z : q.x; if (q.lag && Math.abs(c - r.c) < MM(60) && s > r.s0 - MM(60) && s < r.s1 + MM(60)) O.update(q.id, { lag: false }); }
      O.remove(r.id);
    });
    this.app.sfx?.play?.('mallet'); this.toast(T('Сняли', 'Taken off'));
  }

  // ---- the work ----
  field() {
    const W = this.waiting(), L = this.stage; if (!W.length) { this.toast(this.plan().length ? T('Здесь всё сделано или ещё не готов прошлый шаг', 'All done here, or the step before is not finished') : T('Сначала винтовые сваи', 'The screw piles first')); return; }
    if (this.app.physJob?.fit) this.app.physJob.finish(); if (this.app.physJob) return;
    // (a timber may wait for one that is laid before it in this same run)
    const ok = L === 'beam' ? W.filter((p) => !p.miss && p.piles.every((r) => r.pad)) : W.filter((q) => !this.why(q)); if (!ok.length) { this.toast(this.why(W[0])); return; }
    this.work(ok, true);
  }
  _find(it) { const O = this.app.objects; return it.type === 'spile' ? O.get(it.id) : this.plan().flatMap((g) => (it.type === 'sill' ? g.pieces : g.joists)).find((p) => same(p, it)); }
  work(list, fast = false) {
    const L = this.stage, it = this._find(list[0]); if (!it) return; const w = this.why(it, L); if (w) { this.toast(w); return; }
    this.queue = list.slice(1); const J = { parts: [], steps: [] }, g = this.plan().find((q) => q.piles.includes(it) || q.pieces.includes(it) || q.joists.includes(it));
    this['_' + L](it, J, fast ? 0.45 : 1, g);
    if (it.id != null && L === 'pad') { this.V.hide.add(it.id); this.V.dirty = true; }
    const show = () => { this.app.handTools.hide(); if (it.id != null) this.V.hide.delete(it.id); this.V.dirty = true; if (this._said1) { this._said1 = false; this.app.ui?.hideMeasure?.(); } };
    const job = new FitJob(this.app, { ...J, cleanup: show, onAbort: () => { this.queue = []; }, commit: () => {
      const n = (v) => +v.toFixed(6);
      this._act('sill-' + L, () => { const O = this.app.objects; if (L === 'pad') O.update(it.id, { pad: true }); else if (L === 'fix') O.update(it.id, { lag: true });
        else if (L === 'beam') O.add({ type: 'sill', d: it.d, c: n(it.c), s0: n(it.s0), s1: n(it.s1), y: n(it.y), w: it.w, low: it.low, cuts: it.cuts.map(([a, b, k]) => [n(a), n(b), k]) }); else O.add({ type: 'joist', d: it.d, c: n(it.c), s0: n(it.s0), s1: n(it.s1), y: n(it.y), h: it.h }); });
      const next = this.queue; this.queue = []; if (next.length && !job.cut) { this.work(next, fast); return; }
      const left = this.waiting(L).length; if (!left || !fast) this.toast(this._told(L, left, g));
    } });
    const fin = job.finish; job.finish = () => { job.cut = true; fin.call(job); };
  }
  _told(L, left, g) {
    const rest = left ? T(` Осталось: ${left}`, ` Left: ${left}`) : '';
    return { pad: T('Два слоя рулонной гидроизоляции: брус не касается стали.', 'Two layers of roll waterproofing: the timber does not touch the steel.') + (rest || T(' Дальше «Брус»', ' Next “Beams”')),
      beam: T('Брус лёг на оголовки, углы и стыки — в полдерева.', 'The timber lies on the heads, its corners and joints half-lapped.') + (rest || T(' Обвязка собрана — дальше «Проверить и закрепить»', ' The frame is together — next “Check and fix”')),
      fix: T('Глухари 10×100 снизу через пластину, врубки стянуты саморезами сверху.', 'Lag screws 10×100 from below through the plate, the laps drawn together from above.') + (rest || T(' Обвязка закреплена — дальше «Лаги»', ' The frame is fixed — next “Joists”')),
      joist: T(`Лага 50×${g.w} на стальных опорах, верх вровень с обвязкой.`, `A 50×${g.w} joist in steel hangers, its top flush with the beams.`) + (rest || T(' Основание готово — под стены из бруса', ' The base is ready for the timber walls')) }[L];
  }
  _in(J, o, x = 0, y = 0, z = 0) { o.position.set(x, y, z); o.traverse((q) => { if (q.isMesh) q.userData.keepGeo = false; }); J.parts.push(o); return o; }

  // two squares of the roll, the smooth side up, one over the other
  _pad(r, J, k) {
    const app = this.app, y = r.top + MM(PILE.plateT);
    for (const i of [0, 1]) {
      const gm = new THREE.BoxGeometry(MM(204 - i * 3), MM(SILL.pad), MM(203), 8, 1, 1), P = gm.attributes.position, X = Float32Array.from({ length: P.count }, (_, q) => P.getX(q)), Y = Float32Array.from({ length: P.count }, (_, q) => P.getY(q));
      const o = this._in(J, new THREE.Mesh(gm, woodMats(this.V.tex).pad), r.x, y, r.z); o.castShadow = o.receiveShadow = true; o.visible = false; o.rotation.y = i ? 0.018 : -0.012;
      // (still curled from the roll: it comes down edge first and is pressed flat)
      J.steps.push([0.75 * k, (u) => { o.visible = true; const a = ease(Math.min(1, u / 0.6)), c = 1 - ease(Math.max(0, (u - 0.45) / 0.55)); o.position.set(r.x + MM(220) * (1 - a), y + MM(SILL.pad * (i + 0.5)) + MM(180) * (1 - a), r.z); o.rotation.z = 0.35 * (1 - a); for (let q = 0; q < P.count; q++) { const t = X[q] / MM(102); P.setY(q, Y[q] + MM(26) * c * t * t); } P.needsUpdate = true; if (u >= 1) app.sfx?.play?.('tap', { vol: 0.4 }); }]);
    }
    J.steps.push(wait(0.12 * k));
  }
  // a timber laid: a lower one lifted from the ground beside it end by end onto the heads; an upper one from across the lower ones, slid
  // along them and let down into their laps; the level on it, a mallet at both ends
  _beam(p, J, k, g) {
    const app = this.app, t = app.terrain, L = p.s1 - p.s0, mid = (p.s0 + p.s1) / 2, H = MM(p.w), [cx, cz] = xz(p, mid), G = this._in(J, timberGroup(p, this.V.tex), cx, p.y, cz), px = p.d === 'x';
    const gc = px ? (g.big.z0 + g.big.z1) / 2 : (g.big.x0 + g.big.x1) / 2, out = p.c >= gc - MM(10) ? 1 : -1, side = p.low ? out : -out, off = MM(p.low ? 950 : 750) * side;
    const q = new THREE.Quaternion(), ax = px ? V(0, 0, 1) : V(-1, 0, 0);
    // (its underside at its ends, across from its place)
    const put = (y0, y1, v) => { const [x, z] = xz(p, mid, v); G.position.set(x, (y0 + y1) / 2, z); G.quaternion.copy(q.setFromAxisAngle(ax, Math.atan2(y1 - y0, L))); };
    const gr = (s) => { let y = -Infinity; for (const e of [-1, 0, 1]) { const [x, z] = xz(p, s, off + e * H / 2); y = Math.max(y, t.heightAt(x, z)); } return y; }, over = p.y + MM(110), thud = (vol = 0.7) => app.sfx?.play?.('mallet', { vol });
    if (p.low) {
      const a = gr(p.s0) + MM(8), b = gr(p.s1) + MM(8);
      J.steps.push([0.35 * k, () => put(a, b, off)], [1.1 * k, (u) => put(a + (over - a) * ease(u), b, off)], [1.1 * k, (u) => put(over, b + (over - b) * ease(u), off)], [1.2 * k, (u) => put(over, over, off * (1 - ease(u)))]);
    } else {
      const hi = p.y + H + MM(4), y1 = hi + MM(14);
      J.steps.push([0.7 * k, (u) => { put(hi + MM(260) * (1 - ease(u)), hi + MM(330) * (1 - ease(Math.max(0, u * 1.3 - 0.3))), off); if (u >= 1) thud(); }], [0.25 * k, (u) => put(hi + (y1 - hi) * u, hi + (y1 - hi) * u, off)], [1.2 * k, (u) => put(y1, y1, off * (1 - ease(u)))]);
    }
    const from = p.low ? over : p.y + H + MM(18);
    J.steps.push([0.7 * k, (u) => { const e = ease(u); put(from + (p.y + MM(5) - from) * e, from + (p.y + MM(8) - from) * e, 0); if (u >= 1) thud(); }]);
    const at = (s) => { const [x, z] = xz(p, s); return V(x, p.y + H, z); }, e0 = Math.min(MM(260), L / 4);
    J.steps.push([0.9 * k, (u) => { if (u >= 1) app.handTools.hide(); else app.handTools.set('level', at(mid).add(V(0, MM(7), 0)), UP, px ? V(1, 0, 0) : V(0, 0, 1)); }]);
    for (const [s, i] of [[p.s1 - e0, 1], [p.s0 + e0, 0]]) { const [d, f] = hammer(app, at(s), UP, 3, 0.26 * (0.4 + 0.6 * k), null, px ? V(-1, 0, 0) : V(0, 0, -1), 'mallet'); J.steps.push([d, (u) => { f(u); if (i) put(p.y + MM(5), p.y + MM(8) * (1 - u), 0); else put(p.y + MM(5) * (1 - u), p.y, 0); if (u >= 1) app.handTools.hide(); }]); }
  }
  // the first head: the diagonals and the level read out; then at each: pilot holes and lag screws from below through the plate, the laps
  // drawn together from above
  _fix(r, J, k, g) {
    const app = this.app, sills = app.objects.all('sill'), y0 = r.top, yT = sillY(r.top) + MM(g.w);
    if (!g.piles.some((q) => q.lag)) {
      const f = g.big, w = f.x1 - f.x0, d = f.z1 - f.z0, D = Math.hypot(w, d) / S / 1000, mm = 2 + Math.round((Math.abs(Math.sin(f.x0 * 41 + f.z1 * 17)) * 97) % 5), y = yT + MM(6);
      const tape = [[f.x0, f.z0, f.x1, f.z1], [f.x1, f.z0, f.x0, f.z1]].map(([a, b, c, e]) => { const l = Math.hypot(c - a, e - b), o = new THREE.Mesh(new THREE.BoxGeometry(1, MM(1.5), MM(19)).translate(0.5, 0, 0), new THREE.MeshStandardMaterial({ color: 0xf2c21b, roughness: 0.5 })); o.rotation.y = -Math.atan2(e - b, c - a); this._in(J, o, a, y, b); o.visible = false; return [o, l]; });
      const say = (m) => { this._said1 = true; app.ui?.showMeasure?.(m); app.ui?.moveMeasure?.(innerWidth / 2, 150); };
      tape.forEach(([o, l], i) => J.steps.push([1, (u) => { o.visible = true; o.scale.x = Math.max(1e-4, l * ease(Math.min(1, u * 1.4))); if (u > 0.7) say(T(`Диагональ ${i + 1}: ${dec(D + (i ? mm / 1000 : 0), 3)} м`, `Diagonal ${i + 1}: ${dec(D + (i ? mm / 1000 : 0), 3)} m`)); }]));
      J.steps.push([1.6, (u) => { for (const [o] of tape) o.visible = u < 0.75; say(T(`Диагонали: разница ${mm} мм (допуск 10) · уровень ±3 мм (допуск 5)`, `Diagonals: ${mm} mm apart (10 allowed) · level ±3 mm (5 allowed)`)); if (u >= 1) app.ui?.hideMeasure?.(); }]);
    }
    const drive = (p, n, obj, d, pilot) => {
      const H = app.handTools, a0 = MM(pilot ? 34 : 12);
      if (pilot) J.steps.push([0.4 * k, (u) => { const q = u < 0.2 ? 0 : u > 0.8 ? (1 - u) / 0.2 : (u - 0.2) / 0.6; H.set('driver', p.clone().addScaledVector(n, MM(20) * (1 - Math.min(1, u / 0.2)) - MM(30) * q), n, null, u * 70); app.sfx?.engine?.('fit-driver', u < 0.95 ? 0.14 : 0, 6);
        if (u > 0.3 && u < 0.8 && Math.random() < 0.5) app.particles?.emit(p.clone().addScaledVector(n, MM(6)), V((Math.random() - 0.5) * 0.03, -0.01, (Math.random() - 0.5) * 0.03), 0, MM(2 + Math.random() * 3), 0, 0, 0, false, [2.2, 1.75, 1.1]); }]);
      J.steps.push([d * k, (u) => { obj.visible = true; obj.position.copy(p).addScaledVector(n, a0 * (1 - u)); obj.rotation.y = -u * 30; H.set('driver', obj.position.clone().addScaledVector(n, MM(pilot ? 8 : 3)), n, null, u * 60); app.sfx?.engine?.('fit-driver', u < 0.95 ? 0.16 : 0, 6); if (u >= 1) app.sfx?.play?.('tap', { vol: 0.25 }); }]);
    };
    const m = woodMats(this.V.tex), mk = (geo) => { const o = this._in(J, new THREE.Mesh(geo, m.bolt)); o.visible = false; return o; };
    // (the driver aslant, away from the sleeve and the tube)
    for (const [a, b] of lagsAt(r, sills)) { const l = Math.hypot(a, b); drive(V(r.x + a, y0, r.z + b), V(a / l * 0.3, -1, b / l * 0.3).normalize(), mk(lagGeo()), 0.65, true); }
    for (const [x, z] of lapsAt(r, sills)) drive(V(x, yT, z), UP, mk(lapGeo()), 0.5, false);
    J.steps.push([0.01, () => { app.handTools.hide(); app.sfx?.engine?.('fit-driver', 0); }]);
  }
  // a joist: its two hangers nailed to the beams' faces, the joist let down into them, nailed through their cheeks
  _joist(p, J, k) {
    const app = this.app, m = woodMats(this.V.tex), M = hangersOf(p), H = MM(p.h), out = p.d === 'x' ? V(1, 0, 0) : V(0, 0, 1);
    M.forEach((mt, i) => {
      const o = this._in(J, new THREE.Mesh(hangerGeo(p.h), m.zinc)), n = out.clone().multiplyScalar(i ? -1 : 1), at = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); mt.decompose(at, q, s); o.quaternion.copy(q); o.position.copy(at); o.castShadow = true; o.visible = false;
      J.steps.push([0.35 * k, (u) => { o.visible = true; o.position.copy(at).addScaledVector(n, MM(160) * (1 - ease(u))); }]);
      const x = V(1, 0, 0).applyQuaternion(q); for (const e of [1, -1]) J.steps.push(hammer(app, at.clone().addScaledVector(x, e * MM(SILL.joistW / 2 + 21)).add(V(0, H * 0.55, 0)).addScaledVector(n, MM(4)), n, 2, 0.2 * (0.4 + 0.6 * k), null, UP));
    });
    const [cx, cz] = xz(p, (p.s0 + p.s1) / 2), G = this._in(J, timberGroup(p, this.V.tex), cx, p.y, cz), L = p.s1 - p.s0, ax = p.d === 'x' ? V(0, 0, 1) : V(-1, 0, 0), put = (a, b) => { G.position.set(cx, p.y + (a + b) / 2, cz); G.quaternion.setFromAxisAngle(ax, Math.atan2(b - a, L)); }; G.visible = false;
    J.steps.push([0.8 * k, (u) => { app.handTools.hide(); G.visible = true; put(MM(420) * (1 - ease(Math.min(1, u * 1.5))), MM(520) * (1 - ease(Math.max(0, u * 1.5 - 0.5)))); if (u >= 1) app.sfx?.play?.('mallet', { vol: 0.6 }); }]);
    const c = p.d === 'x' ? V(0, 0, 1) : V(1, 0, 0); for (const s of [p.s0 + MM(45), p.s1 - MM(45)]) { const [x, z] = xz(p, s); J.steps.push(hammer(app, V(x, p.y + H * 0.6, z).addScaledVector(c, MM(SILL.joistW / 2 + 4)), c, 2, 0.2 * (0.4 + 0.6 * k), null, UP)); }
    J.steps.push([0.01, () => app.handTools.hide()]);
  }

  status() {
    const L = this.stage, n = this.waiting(L).length, any = this.plan().length;
    if (!any) return T('Обвязка ложится на винтовые сваи — сначала сделайте их', 'The bottom beams lie on screw piles — make those first');
    const H = { pad: T('Коснитесь оголовка — на него лягут два слоя рулонной гидроизоляции', 'Tap a head — two layers of roll waterproofing go on it'), beam: T('Коснитесь контура — брус поднимут с земли на оголовки. Сначала длинные стороны, потом поперечные', 'Tap an outline — the timber is lifted from the ground onto the heads. The long sides first, then the cross ones'),
      fix: T('Коснитесь сваи: сверят диагонали и уровень, затем глухари снизу через пластину', 'Tap a pile: the diagonals and the level are checked, then lag screws from below through the plate'), joist: T('Коснитесь контура — лагу опустят в стальные опоры вровень с обвязкой', 'Tap an outline — the joist is let down into steel hangers flush with the beams'), del: T('Коснитесь лаги, бруса или подкладки — их снимут', 'Tap a joist, a timber or a pad to take it off') };
    return H[L] + (L !== 'del' ? T(` · ждут: ${n}`, ` · waiting: ${n}`) : '');
  }
}
