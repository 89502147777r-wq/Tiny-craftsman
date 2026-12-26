import * as THREE from 'three';
import { FitJob, ease, wait, hammer } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { MODEL_SCALE } from '../config.js';
import { PILE } from '../world/screwPiles.js';
import { TW } from '../world/timberWalls.js';
import { SILL, layout, same, xz, sillY, lagsAt, lapsAt, timberGroup, hangerGeo, hangersOf, lagGeo, lapGeo, shankGeo, woodMats } from '../world/sills.js';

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
    // (walls on it: not a beam, not a joist, not a pad goes from under them)
    if (this.app.objects.all('log').some((q) => Math.abs(q.y - MM(TW.jute) - q.r * MM(TW.pitch) - (r.type === 'spile' ? sillY(r.top) + MM(150) : r.y + MM(r.h || r.w))) < MM(80))) { this.toast(T('На обвязке стоят стены — сначала разберите их («Стены → Брус → Удалить»)', 'Walls stand on the frame — take them down first (“Walls → Timber → Delete”)')); return; }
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
      joist: T(`Лага 50×${g.w} на стальных опорах, верх вровень с обвязкой.`, `A 50×${g.w} joist in steel hangers, its top flush with the beams.`) + (rest || T(' Основание готово — дальше «Стены → Брус»', ' The base is ready — next “Walls → Timber”')) }[L];
  }
  _in(J, o, x = 0, y = 0, z = 0) { o.position.set(x, y, z); o.traverse((q) => { if (q.isMesh) q.userData.keepGeo = false; }); J.parts.push(o); return o; }

  // a timber held by its two ends (their undersides, world): o turned to lie from a to b
  _hold(o, p, a, b) { const d = b.clone().sub(a).normalize(), m = new THREE.Matrix4(); if (p.d === 'x') { const z = d.clone().cross(UP).normalize(); m.makeBasis(d, z.clone().cross(d), z); } else { const x = UP.clone().cross(d).normalize(); m.makeBasis(x, d.clone().cross(x), d); } o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromRotationMatrix(m); (o.userData.ends ||= [V(0, 0, 0), V(0, 0, 0)])[0].copy(a); o.userData.ends[1].copy(b); }

  // two squares of the roll, the smooth side up, one over the other
  _pad(r, J, k) {
    const app = this.app, y = r.top + MM(PILE.plateT);
    for (const i of [0, 1]) {
      const gm = new THREE.BoxGeometry(MM(212 - i * 3), MM(SILL.pad), MM(211), 8, 1, 1), P = gm.attributes.position, X = Float32Array.from({ length: P.count }, (_, q) => P.getX(q)), Y = Float32Array.from({ length: P.count }, (_, q) => P.getY(q));
      const o = this._in(J, new THREE.Mesh(gm, woodMats(this.V.tex).pad), r.x, y, r.z); o.castShadow = o.receiveShadow = true; o.visible = false; o.rotation.y = i ? 0.018 : -0.012;
      // (still curled from the roll: it comes down edge first and is pressed flat)
      J.steps.push([0.75 * k, (u) => { o.visible = true; const a = ease(Math.min(1, u / 0.6)), c = 1 - ease(Math.max(0, (u - 0.45) / 0.55)); o.position.set(r.x + MM(220) * (1 - a), y + MM(SILL.pad * (i + 0.5)) + MM(180) * (1 - a), r.z); o.rotation.z = 0.35 * (1 - a); for (let q = 0; q < P.count; q++) { const t = X[q] / MM(106); P.setY(q, Y[q] + MM(26) * c * t * t); } P.needsUpdate = true; if (u >= 1) app.sfx?.play?.('tap', { vol: 0.4 }); }]);
    }
    J.steps.push(wait(0.12 * k));
  }
  // a timber laid by two men: from the ground outside, one end brought up onto its head, then the other (65 kg: ≤ 1,5 m/s at any pace); one
  // that crosses inside the house — from where it lies across the lower ones, along them and down into their laps; the level on it, a mallet at both ends
  _beam(p, J, k, g) {
    const app = this.app, t = app.terrain, L = p.s1 - p.s0, mid = (p.s0 + p.s1) / 2, H = MM(p.w), px = p.d === 'x', G = this._in(J, timberGroup(p, this.V.tex)), gc = px ? (g.big.z0 + g.big.z1) / 2 : (g.big.x0 + g.big.x1) / 2, out = p.c >= gc - MM(10) ? 1 : -1;
    // (a side where no lower timber runs over the ground)
    const free = (e) => !g.pieces.some((q) => q !== p && q.d !== p.d && q.low && q.c > p.s0 - MM(60) && q.c < p.s1 + MM(60) && q.s0 < p.c + Math.max(0, e) * MM(1050) - MM(200) * (e > 0) && q.s1 > p.c + Math.min(0, e) * MM(1050) + MM(200) * (e < 0) && (e > 0 ? q.s1 > p.c + MM(200) : q.s0 < p.c - MM(200))), side = p.low || free(out) ? out : free(-out) ? -out : 0, thud = (vol = 0.7) => app.sfx?.play?.('mallet', { vol });
    const at = (s, v, y) => { const [x, z] = xz(p, s, v); return V(x, y, z); }, put = (v0, y0, v1, y1) => this._hold(G, p, at(p.s0, v0, y0), at(p.s1, v1, y1)), set5 = p.y + MM(5);
    if (side) {
      const off = MM(950) * side, gr = (s) => { let y = -Infinity; for (const e of [-1, 0, 1]) { const q = at(s, off + e * H / 2, 0); y = Math.max(y, t.heightAt(q.x, q.z)); } return y + MM(6); }, a = gr(p.s0), b = gr(p.s1), Tm = Math.max(1.6 * k, 1.46), over = p.y + MM(70);
      // (up first, then across, let down on the roofing at the end)
      const way = (u, y) => { const up = ease(Math.min(1, u * 1.55)), ac = ease(Math.max(0, Math.min(1, (u - 0.16) / 0.72))), dn = ease(Math.max(0, (u - 0.84) / 0.16)); return [off * (1 - ac), y + (over - y) * up - (over - set5) * dn]; };
      J.steps.push([0.3 * k, () => put(off, a, off, b)], [Tm, (u) => { const [v, y] = way(u, a); put(v, y, off, b); if (u >= 1) thud(0.6); }], [Tm, (u) => { const [v, y] = way(u, b); put(0, set5, v, y); if (u >= 1) thud(); }]);
    } else {
      const s = p.c >= gc ? -1 : 1, off = MM(750) * s, hi = p.y + H + MM(1), y1 = hi + MM(14);
      J.steps.push([0.3 * k, () => put(off, hi, off, hi)], [0.25, (u) => put(off, hi + (y1 - hi) * u, off, hi + (y1 - hi) * u)], [Math.max(1.2 * k, 0.8), (u) => put(off * (1 - ease(u)), y1, off * (1 - ease(u)), y1)], [Math.max(0.7 * k, 0.4), (u) => { const y = y1 + (set5 - y1) * ease(u); put(0, y, 0, y); if (u >= 1) thud(); }]);
    }
    const e0 = Math.min(MM(260), L / 4), T1 = p.y + H;
    J.steps.push([0.9 * k, (u) => { if (u >= 1) app.handTools.hide(); else app.handTools.set('level', at(mid, 0, T1 + MM(6)), UP, px ? V(1, 0, 0) : V(0, 0, 1)); }]);
    for (const [s, i] of [[p.s1 - e0, 1], [p.s0 + e0, 0]]) { const [d, f] = hammer(app, at(s, 0, T1), UP, 3, 0.26 * (0.4 + 0.6 * k), null, px ? V(-1, 0, 0) : V(0, 0, -1), 'mallet'); J.steps.push([d, (u) => { f(u); if (i) put(0, set5, 0, p.y + MM(5) * (1 - u)); else put(0, p.y + MM(5) * (1 - u), 0, p.y); if (u >= 1) app.handTools.hide(); }]); }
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
    const fast = k < 1, H = app.handTools, m = woodMats(this.V.tex), buzz = (u) => app.sfx?.engine?.('fit-driver', u < 0.95 ? 0.15 : 0, 6), mk = (geo, mat) => { const o = this._in(J, new THREE.Mesh(geo, mat)); o.visible = false; return o; };
    // the laps first, drawn together by long screws from above: then the upper timber is held too when the lower one is pulled down
    const lap = (p0) => { const l = g.w >= 200 ? 160 : 120, o = this._in(J, new THREE.Group()); for (const q of [lapGeo(), shankGeo(8, l, false)]) o.add(new THREE.Mesh(q, m.bolt)); o.traverse((q) => { q.userData.keepGeo = false; }); o.visible = false; o.userData.lap = true;
      J.steps.push([fast ? 0.4 : 0.7, (u) => { const a = u * 100 / 4.6 * 2 * Math.PI; o.visible = true; o.position.copy(p0).y += MM(100) * (1 - u); o.rotation.y = -a; H.set('driver', o.position, UP, null, a); buzz(u); if (u >= 1) o.children[1].visible = false; }]); };
    for (const [x, z] of lapsAt(r, sills)) lap(V(x, yT, z));
    // the lag screws, plumb: a hole Ø7, then the screw by a socket on a joint — the driver aslant under it, 15° off the pile, its handle out
    const clear = (y0 - app.terrain.heightAt(r.x, r.z)) / S, a0 = Math.max(30, Math.min(90, clear - 321)), X = 60;
    const steel = new THREE.CylinderGeometry(MM(11), MM(11), MM(34), 18).translate(0, -MM(17), 0), sock = mk(steel, m.hot), ext = mk(new THREE.CylinderGeometry(MM(5), MM(5), MM(X), 10).translate(0, -MM(X / 2), 0), m.hot), bit = mk(new THREE.CylinderGeometry(MM(3.5), MM(3.5), MM(a0 + 14), 10).translate(0, MM((a0 + 14) / 2), 0), m.hot);
    const DN = V(0, -1, 0), under = (at, dir, a, s) => { sock.visible = s; ext.visible = true; sock.position.copy(at); sock.rotation.y = -a; ext.position.copy(at); ext.rotation.y = -a; H.set('driver', at.clone().addScaledVector(DN, MM(X)), dir.clone().multiplyScalar(Math.tan(0.262)).add(DN).normalize(), dir.clone().negate(), a); };
    for (const [a, b] of lagsAt(r, sills)) {
      const l = Math.hypot(a, b), dir = V(a / l, 0, b / l), p0 = V(r.x + a, y0, r.z + b), o = this._in(J, new THREE.Group()); for (const q of [lagGeo(), shankGeo(10, 100, true)]) o.add(new THREE.Mesh(q, m.hot)); o.traverse((q) => { q.userData.keepGeo = false; }); o.visible = false; o.userData.lag = true;
      J.steps.push([fast ? 0.3 : 0.5, (u) => { const q = u < 0.1 ? 0 : u > 0.8 ? (1 - u) / 0.2 : (u - 0.1) / 0.7, an = u * (fast ? 0.3 : 0.5) * 24 * 2 * Math.PI, at = p0.clone().addScaledVector(DN, MM(a0) * (1 - q)); bit.visible = u < 1; bit.position.copy(at); under(at, dir, an, false); buzz(u);
        if (u > 0.15 && u < 0.8 && Math.random() < 0.6) app.particles?.emit(p0.clone().addScaledVector(DN, MM(6)), V((Math.random() - 0.5) * 0.03, -0.01, (Math.random() - 0.5) * 0.03), 0, MM(2 + Math.random() * 3), 0, 0, 0, false, [2.2, 1.75, 1.1]); }]);
      J.steps.push([fast ? 0.45 : 0.9, (u) => { const an = u * a0 / 4.6 * 2 * Math.PI; o.visible = true; o.position.copy(p0).addScaledVector(DN, MM(a0) * (1 - u)); o.rotation.y = -an; under(o.position.clone().addScaledVector(DN, MM(2)), dir, an, true); buzz(u); if (u >= 1) { sock.visible = ext.visible = o.children[1].visible = false; app.sfx?.play?.('tap', { vol: 0.25 }); } }]);
    }
    J.steps.push([0.01, () => { app.handTools.hide(); app.sfx?.engine?.('fit-driver', 0); }]);
  }
  // a joist: its two hangers nailed to the beams' faces (the nails go in at the blows), the joist — one end on a beam, the other on the
  // ground — lifted, brought over and let down into them end by end, then nailed through both cheeks
  _joist(p, J, k) {
    const app = this.app, m = woodMats(this.V.tex), M = hangersOf(p), H = MM(p.h), fast = k < 1, per = fast ? 0.12 : 0.2, out = p.d === 'x' ? V(1, 0, 0) : V(0, 0, 1), P = [];
    M.forEach((mt, i) => {
      const n = out.clone().multiplyScalar(i ? -1 : 1), at = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); mt.decompose(at, q, s); const x = V(1, 0, 0).applyQuaternion(q);
      const mk = (...a) => { const o = this._in(J, new THREE.Mesh(hangerGeo(p.h, ...a), m.zinc)); o.quaternion.copy(q); o.position.copy(at); o.castShadow = a[0] === 'iron'; o.visible = false; if (a[0] !== 'iron') o.userData.nails = a[0]; return o; }, iron = mk('iron'); P.push({ n, at, x, mk });
      J.steps.push([Math.max(0.35 * k, 0.2), (u) => { iron.visible = true; iron.position.copy(at).addScaledVector(n, MM(160) * (1 - ease(u))); }]);
      for (const e of [1, -1]) { const N = [mk('face', e, 0), mk('face', e, 1)]; J.steps.push(hammer(app, at.clone().addScaledVector(x, e * MM(SILL.joistW / 2 + 21)).add(V(0, H * 0.45, 0)).addScaledVector(n, MM(4)), n, 2, per, (d) => { if (N[d - 1]) N[d - 1].visible = true; }, UP)); }
    });
    const G = this._in(J, timberGroup(p, this.V.tex)), L = p.s1 - p.s0 - MM(4), v = MM(180), y1 = p.y + H + MM(12), [gx, gz] = xz(p, p.s0 + L * 0.95, v), gy = app.terrain.heightAt(gx, gz) + MM(4), h0 = p.y + H + MM(2), dh = h0 - gy, in0 = MM(100); G.visible = false;
    const put = (s, w, a, b) => { const c = Math.sqrt(Math.max(L * L * 0.5, L * L - (a - b) ** 2)), [x0, z0] = xz(p, s, w), [x1, z1] = xz(p, s + c, w); this._hold(G, p, V(x0, a, z0), V(x1, b, z1)); };
    const lean = dh < L * 0.6 ? gy : h0 - L * 0.6;
    J.steps.push([Math.max(0.3 * k, 0.15), () => { app.handTools.hide(); G.visible = true; put(p.s0 - in0, v, h0, lean); }], [Math.max(1.1 * k, 1.2 * (h0 - lean) / MM(1000) + 0.15), (u) => put(p.s0 - in0, v * (1 - ease(u)), h0 + (y1 - h0) * ease(u), lean + (y1 - lean) * ease(u))],
      [Math.max(0.5 * k, 0.25), (u) => put(p.s0 - in0 + (in0 + MM(2)) * ease(u), 0, y1, y1)], [Math.max(0.5 * k, 0.3), (u) => put(p.s0 + MM(2), 0, y1 + (p.y - y1) * ease(u), y1)], [Math.max(0.5 * k, 0.3), (u) => { put(p.s0 + MM(2), 0, p.y, y1 + (p.y - y1) * ease(u)); if (u >= 1) app.sfx?.play?.('mallet', { vol: 0.6 }); }]);
    for (const { n, at, x, mk } of P) for (const e of [1, -1]) { const N = mk('cheek', e); J.steps.push(hammer(app, at.clone().addScaledVector(x, e * MM(SILL.joistW / 2 + 4)).addScaledVector(n, MM(45)).add(V(0, H * 0.45, 0)), x.clone().multiplyScalar(e), fast ? 1 : 2, per, () => { N.visible = true; }, UP)); }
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
