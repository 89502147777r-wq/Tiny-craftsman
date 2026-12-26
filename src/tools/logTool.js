import * as THREE from 'three';
import { FitJob, ease } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { MODEL_SCALE } from '../config.js';
import { xz } from '../world/sills.js';
import { TW, OPS, houses, logKey, fitOp, longest, rowY, needs, pegsOf, pegLen, logGroup, juteGeo, caseGeos, pegGeo, augerGeo, wallMats, grooves } from '../world/timberWalls.js';

// «Стены → Брус»: first where the doors, the windows and the inner walls are (a course laid is not cut afterwards), then course by course — a timber by a touch,
// a whole course, or all of the walls — and the casing in the openings. What a course is made of is worked out by world/timberWalls.js.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S, UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z), _ray = new THREE.Raycaster(), E = MM(20);
const T = (ru, en) => (LANG === 'en' ? en : ru);
export const LOG_STAGES = [['plan', 'Проёмы и перегородки', 'Openings and inner walls'], ['lay', 'Венцы', 'Courses'], ['case', 'Обсада', 'Casing']];
const onRun = (l, o) => l.d === o.d && Math.abs(l.c - o.c) < E;

export class LogTool {
  constructor(app) { this.app = app; this.auto = false; }
  get busy() { return false; }
  get stage() { const s = this.app.settings.lgStage; return s === 'del' || LOG_STAGES.some(([k]) => k === s) ? s : 'plan'; }
  get op() { const s = this.app.settings.lgOp; return s === 'inner' || OPS[s] ? s : 'w1200'; }
  get n() { const v = +this.app.settings.lgN; return TW.courses.includes(v) ? v : 20; }
  get V() { return this.app.timberView; }
  toast(m) { this.app.ui?.toast(m); }
  _act(k, fn) { return this.app.journal.act(k, {}, this.app.clock, fn); }
  blocksOrbit() { return false; }
  move() {} up() {} interrupt() {} abort() { return false; }
  plan() {
    const O = this.app.objects; if (this._ver === O.ver && this._n === this.n) return this._plan; this._ver = O.ver; this._n = this.n; this._plan = houses(O, this.n);
    for (const H of this._plan) { const L = H.id == null ? [] : O.all('log').filter((r) => r.h === H.id); H.have = new Set(L.map(logKey)); H.logs = L; H.k = H.rows.findIndex((row) => row.some((p) => !this.laid(H, p))); if (H.k < 0) H.k = H.rows.length; }
    return this._plan;
  }
  laid(H, p) { return H.have.has(logKey(p)); }
  _why(H) { return !H ? T('Стены из бруса ставят на обвязку: «Фундамент → Винтовые сваи», потом «Обвязка»', 'Timber walls stand on the bottom beams: “Foundation → Screw piles”, then “Bottom beams”') : H.ready ? null : T('Сначала закончите обвязку: брус, крепление на всех сваях и лаги', 'Finish the bottom beams first: the timbers, their fixing on every pile and the joists'); }
  waiting(L = this.stage) {
    if (L === 'lay') return this.plan().filter((H) => H.ready).flatMap((H) => (H.rows[H.k] || []).filter((p) => !this.laid(H, p)));
    if (L === 'case') return this.plan().filter((H) => H.ready && H.k >= H.rows.length).flatMap((H) => H.h.ops.filter((o) => !o.cased)); return [];
  }
  // where the finger is on the walls' lines: { H, l (its run), s, q (its stretch, an inner one not chosen too) }
  _at(p, e, any = false) {
    const ray = e?.clientX !== undefined, app = this.app; if (ray) _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera); let best = null;
    for (const H of this.plan()) for (const q of H.segs) {
      if (!any && !q.outer && !q.on) continue; const top = H.h.y + MM(H.k * TW.pitch), [a, b] = [xz(q, q.s0), xz(q, q.s1)], hit = V(0, 0, 0); let d = Infinity;
      for (const y of H.k ? [H.h.y, (H.h.y + top) / 2, top] : [H.h.y]) { const A = V(a[0], y, a[1]), B = V(b[0], y, b[1]), on = V(0, 0, 0); let r; if (ray) r = Math.sqrt(_ray.ray.distanceSqToSegment(A, B, null, on)); else if (p) { const k = Math.max(0, Math.min(1, V(p.x - a[0], 0, p.z - a[1]).dot(V(b[0] - a[0], 0, b[1] - a[1])) / V(b[0] - a[0], 0, b[1] - a[1]).lengthSq())); on.copy(A).lerp(B, k); r = Math.hypot(p.x - on.x, p.z - on.z); } else r = Infinity; if (r < d) { d = r; hit.copy(on); } }
      if (d < MM(450) && (!best || d < best.d - 1e-6)) best = { d, H, q, s: q.d === 'x' ? hit.x : hit.z, l: H.runs.find((r) => r.segs.includes(q)) || null };
    }
    return best;
  }
  _house(H) { const O = this.app.objects; if (H.id != null) return O.get(H.id); const r = O.add({ ...H.h, n: this.n, on: [], ops: [] }); return O.get(r?.id ?? r); }
  down(p, e) {
    const app = this.app; if (app.physJob?.fit) { this.auto = false; app.physJob.finish(); return true; } if (app.physJob) return true;
    const G = this.plan(), L = this.stage; if (!G.length) { this.toast(this._why(null)); return true; }
    const at = this._at(p, e, L === 'plan' && this.op === 'inner'); if (!at) return false; const w = this._why(at.H); if (w) { this.toast(w); return true; }
    if (L === 'plan') this._plan1(at); else if (L === 'del') this.remove(at);
    else if (L === 'case') { const o = at.l && at.H.h.ops.find((v) => onRun(at.l, v) && at.s > v.s0 - MM(200) && at.s < v.s1 + MM(200)); if (!o) this.toast(T('Обсада ставится в проёмы: коснитесь проёма', 'The casing goes into the openings: tap one')); else if (o.cased) this.toast(T('Здесь это уже сделано', 'Done here already')); else if (at.H.k < at.H.rows.length) this.toast(T('Сначала сложите стены до верха', 'Lay the walls to the top first')); else this.casing([[at.H, o]]); }
    else {
      const H = at.H, W = (H.rows[H.k] || []).filter((v) => !this.laid(H, v)); if (!W.length) { this.toast(T('Стены сложены до верха', 'The walls are laid to the top')); return true; }
      const far = (v) => (v.d === at.q.d && Math.abs(v.c - at.q.c) < E ? Math.max(0, v.s0 - at.s, at.s - v.s1) : MM(3000) + Math.abs(v.c - at.q.c)), ok = W.filter((v) => needs(v, H.rows[H.k]).every((q) => this.laid(H, q)));
      this.lay(H, [ok.sort((a, b) => far(a) - far(b))[0] || W[0]]);
    }
    return true;
  }
  _plan1({ H, l, s, q }) {
    const O = this.app.objects, n = +H.k;
    if (this.op === 'inner') {
      if (q.outer) { this.toast(T('Это наружная стена — она будет в любом случае. Перегородки — по внутренним линиям', 'That is an outer wall — it is there anyway. Inner walls go on the inner lines')); return; }
      if (H.logs.length) { this.toast(T('Венцы уже связаны в углах: перегородку врезают только до первого венца', 'The courses are already tied at the corners: an inner wall is set out before the first one')); return; }
      if (q.on) { const ops = H.h.ops.filter((o) => !(onRun(q, o) && o.s1 > q.s0 && o.s0 < q.s1)); this._act('timber-plan', () => { const r = this._house(H); O.update(r.id, { on: r.on.filter(([d, c, a, b]) => !(d === q.d && Math.abs(c - q.c) < E && a < (q.s0 + q.s1) / 2 && b > (q.s0 + q.s1) / 2)), ops }); }); this.toast(T('Перегородку убрали', 'The inner wall is off')); return; }
      // (one that would run into an opening)
      if (H.h.ops.some((o) => o.d !== q.d && o.s0 - MM(TW.inner) < q.c && o.s1 + MM(TW.inner) > q.c && (Math.abs(o.c - q.s0) < E || Math.abs(o.c - q.s1) < E))) { this.toast(T('Она упрётся в проём — сдвиньте его', 'It would run into an opening — move that first')); return; }
      this._act('timber-plan', () => { const r = this._house(H); O.update(r.id, { on: [...r.on, [q.d, q.c, q.s0, q.s1]] }); }); this.toast(T('Перегородка из бруса — врубается в наружную стену через венец', 'An inner timber wall — it is notched into the outer one course by course')); return;
    }
    const old = l && H.h.ops.find((o) => onRun(l, o) && s > o.s0 - MM(100) && s < o.s1 + MM(100));
    if (old) { if (n > Math.max(0, old.k0 - 1) || old.cased) { this.toast(T('Венцы у этого проёма уже лежат', 'The courses by this opening are laid already')); return; } this._act('timber-plan', () => O.update(H.id, { ops: H.h.ops.filter((o) => o !== old) })); this.toast(T('Проём убрали', 'The opening is off')); return; }
    const [w, door] = OPS[this.op], k0 = door ? 0 : TW.sill; if (H.logs.length && (door || H.logs.some((r) => r.r >= k0 - 1))) { this.toast(T('Венцы здесь уже лежат: проёмы размечают до них', 'The courses are laid here already: openings are set out before them')); return; }
    const f = fitOp(H, l, s, w);
    if (f.why) { this.toast(T('Здесь такой проём не встаёт: от угла — не меньше 900 мм стены, от перегородки — 400', 'No room for it here: at least 900 mm of wall from a corner, 400 from an inner wall')); return; }
    this._act('timber-plan', () => { const r = this._house(H); O.update(r.id, { ops: [...r.ops, { d: l.d, c: l.c, ...f, k0, k1: TW.top, door }] }); });
    this.toast(door ? T(`Дверь ${w} × 2145 мм в чистоте`, `A door ${w} × 2145 mm clear`) : T(`Окно ${w} × ${CLEAR} мм в чистоте, низ на ${SILLH} мм`, `A window ${w} × ${CLEAR} mm clear, its sill at ${SILLH} mm`));
  }
  remove({ H, l, s }) {
    const O = this.app.objects, o = l && H.h.ops.find((v) => v.cased && onRun(l, v) && s > v.s0 && s < v.s1);
    if (O.all('proof').some((r) => r.timber && r.wings.some((w) => Math.hypot(w.cx - H.h.x, w.cz - H.h.z) < Math.max(w.A, w.B) + MM(500)))) { this.toast(T('На стенах крыша — сначала снимите её', 'The roof stands on the walls — take it off first')); return; }
    const inOp = (v) => [...O.all('window'), ...O.all('door')].some((w) => { const a = v.d === 'x' ? w.x : w.z, c = v.d === 'x' ? w.z : w.x; return Math.abs(c - v.c) < MM(300) && a > v.s0 && a < v.s1; });
    if (o) { if (inOp(o)) { this.toast(T('В обсаде стоит окно или дверь — сначала снимите', 'A window or a door stands in it — take that off first')); return; } this._act('timber-remove', () => O.update(H.id, { ops: H.h.ops.map((v) => (v === o ? { ...v, cased: false } : v)) })); this.toast(T('Обсаду сняли', 'The casing is off')); return; }
    if (H.h.ops.some((v) => v.cased)) { this.toast(T('Проёмы уже обсажены — сначала снимите обсаду', 'The openings are cased — take the casing off first')); return; }
    if (!H.logs.length) { this.toast(T('Здесь ещё нет бруса', 'No timber here yet')); return; }
    const r = Math.max(...H.logs.map((v) => v.r)), row = H.logs.filter((v) => v.r === r); this._act('timber-remove', () => row.forEach((v) => O.remove(v.id))); this.app.sfx?.play?.('mallet'); this.toast(T(`Сняли верхний венец — осталось ${r}`, `The top course is off — ${r} left`));
  }

  // ---- the work ----
  field(all = false) {
    const L = this.stage, G = this.plan(); if (!G.length || G.every((H) => this._why(H))) { this.toast(this._why(G[0])); return; } if (this.app.physJob?.fit) this.app.physJob.finish(); if (this.app.physJob) return;
    if (L === 'case') { const W = this.plan().filter((H) => H.ready && H.k >= H.rows.length).flatMap((H) => H.h.ops.filter((o) => !o.cased).map((o) => [H, o])); if (W.length) this.casing(W); else this.toast(G.some((H) => H.k < H.rows.length) ? T('Сначала сложите стены до верха', 'Lay the walls to the top first') : T('Все проёмы обсажены', 'All the openings are cased')); return; }
    const H = this.plan().find((q) => q.ready && q.k < q.rows.length); if (!H) { this.toast(T('Стены сложены до верха', 'The walls are laid to the top')); return; } this.auto = all; this.lay(H, H.rows[H.k].filter((p) => !this.laid(H, p)), true);
  }
  // the hand tools for several men at once: a copy of the tool for each, posed as the tool itself is
  _hand(J, k, which, ...a) {
    const H = this.app.handTools, src = H.tools[which]?.g; if (!src) return; const M = (J.men ||= new Map()), id = which + k; let c = M.get(id);
    if (!c) { c = src.clone(true); c.traverse((o) => { if (o.isMesh) o.userData.keepGeo = true; }); M.set(id, c); J.parts.push(c); if (!c.parent) this.app.scene.add(c); }
    H.set(which, ...a); const go = (p, q) => { q.position.copy(p.position); q.quaternion.copy(p.quaternion); q.scale.copy(p.scale); q.matrixAutoUpdate = p.matrixAutoUpdate; if (!p.matrixAutoUpdate) q.matrix.copy(p.matrix); p.children.forEach((v, i) => q.children[i] && go(v, q.children[i])); }; go(src, c); c.visible = true; H.hide(); return c;
  }
  _off(J, k, which) { const c = J.men?.get(which + k); if (c) c.visible = false; }
  _taps(J, k, p, up, n, u, on) { const t = u * n, f = t - Math.floor(t), sw = f < 0.7 ? Math.sin(f / 0.7 * Math.PI / 2) : Math.cos((f - 0.7) / 0.3 * Math.PI / 2); this._hand(J, k, 'mallet', p, UP, up, u >= 1 ? 0 : sw * 0.6); const c = Math.min(n, Math.floor(t + 0.3)); while (on.n < c) { on.n++; this.app.sfx?.play?.('mallet', { at: p, gap: 0.05 }); } }
  _mesh(J, geo, mat, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.visible = false; J.parts.push(o); return o; }
  // acts at their own times → one step of a job
  _run(J, acts) { const D = Math.max(...acts.map((a) => a[0] + a[1])); J.steps.push([D, (u) => { const t = u >= 1 ? Infinity : u * D; for (const a of acts) if (!a[3] && t >= a[0]) { const q = Math.min(1, (t - a[0]) / Math.max(1e-6, a[1])); a[2](q); if (q >= 1) a[3] = 1; } }]); return D; }

  lay(H, list, fast = false) {
    const app = this.app, J = { parts: [], steps: [] }, row = H.rows[H.k], acts = [], at = new Map(), k = fast ? 0.5 : 1; if (!list?.length) return;
    // (who waits for whom in the course)
    const lev = new Map(), level = (p) => { if (!lev.has(p)) { lev.set(p, 0); lev.set(p, Math.max(0, ...needs(p, row).filter((q) => list.includes(q)).map((q) => level(q) + 1))); } return lev.get(p); };
    const ord = [...list].sort((a, b) => level(a) - level(b));
    ord.forEach((p, i) => { const aft = Math.max(0, ...needs(p, row).filter((q) => list.includes(q)).map((q) => at.get(q) + 0.5)); at.set(p, this._log(H, p, J, acts, i, aft, k)); });
    this._run(J, acts); const h = H.h, r = H.k, base = H.id;
    const job = new FitJob(app, { ...J, onAbort: () => { this.auto = false; }, commit: () => {
      this._act('timber-lay', () => { const id = base ?? this._house(H).id; for (const p of ord) { const { type, d, c, s0, s1, y, w, cuts, ten } = p; app.objects.add({ type, h: id, r, d, c, s0, s1, y, w, cuts, ten }); } });
      const N = this.plan().find((q) => Math.hypot(q.h.x - h.x, q.h.z - h.z) < E), full = N.k > r;
      if (this.auto && !job.cut && N.k < N.rows.length) { this.lay(N, N.rows[N.k].filter((p) => !this.laid(N, p)), true); return; }
      this.auto = false; this.toast(N.k >= N.rows.length ? T('Последний венец — он же мауэрлат: крыша встанет прямо на него. ', 'The last course is the wall plate too: the roof stands right on it. ') + (N.h.ops.length ? T('Дальше «Обсада»', 'Next “Casing”') : T('Дальше «Стена → Крыша скатная»', 'Next “Wall → Pitched roof”')) : full ? T(`Венец ${r + 1} из ${N.rows.length} лежит на джуте и сбит нагелями`, `Course ${r + 1} of ${N.rows.length} lies on its jute, pegged down`) : T('Брус лёг на джут, шип — в паз соседнего. Осталось в венце: ', 'The timber lies on its jute, its tongue in the groove beside. Left in the course: ') + N.rows[r].filter((p) => !this.laid(N, p)).length);
    } });
    job.kind = 'timber'; const fin = job.finish; job.finish = () => { job.cut = true; fin.call(job); };
  }
  // one timber of a course, by two men and a third with the auger: the jute rolled out along the course below and stapled · the timber from the ground beside
  // the wall up over it, one end a little ahead, across, let down plumb into its place · driven down · holes through two courses and more, the pegs · → when it lies
  _log(H, p, J, acts, i, aft, k) {
    const t0 = 0;
    const app = this.app, t = app.terrain, g = H.g, L = p.s1 - p.s0, px = p.d === 'x', m = wallMats(this.V.tex), W = MM(p.w), run = p.run, top = p.y + MM(TW.h), outer = run.segs[0].outer, along = px ? V(1, 0, 0) : V(0, 0, 1);
    const P = (s, v, y) => { const [x, z] = xz(p, s, v); return V(x, y, z); };
    // the jute: the roll goes along, the strip is left behind it
    const jt = Math.max(0.7, Math.min(2.6, L / S / 1000 / (k < 1 ? 3 : 2.2))), jg = juteGeo(p), jx = this._mesh(J, jg, m.jute), n0 = jg.attributes.position, X0 = Float32Array.from({ length: n0.count }, (_, q) => (px ? n0.getX(q) : n0.getZ(q))), roll = this._mesh(J, new THREE.CylinderGeometry(1, 1, MM(p.w - 9), 20).rotateX(Math.PI / 2), m.jute); if (!px) roll.geometry.rotateY(-Math.PI / 2); jx.castShadow = false;
    acts.push([t0, jt, (u) => { const s = p.s0 + L * u, r = MM(30 + 55 * Math.sqrt(1 - u * 0.8)); jx.visible = true; for (let q = 0; q < n0.count; q++) { const v = Math.min(X0[q], s); if (px) n0.setX(q, v); else n0.setZ(q, v); } n0.needsUpdate = true; roll.visible = u < 1; roll.scale.set(px ? r : 1, r, px ? 1 : r); roll.position.copy(P(s, 0, p.y + r)); roll.rotation.set(px ? 0 : s / r, 0, px ? -s / r : 0); }]);
    const ns = Math.max(2, Math.round(L / MM(k < 1 ? 1500 : 900))); let last = -1;
    acts.push([t0 + 0.25, jt, (u) => { const q = Math.min(ns - 1, Math.floor(u * ns)), f = u * ns - q, pt = P(p.s0 + L * (q + 0.5) / ns, 0, p.y + MM(1)), pr = f < 0.35 ? 0 : f < 0.5 ? (f - 0.35) / 0.15 : f < 0.8 ? 1 : (1 - f) / 0.2; if (u >= 1) this._off(J, i, 'stapler'); else this._hand(J, i, 'stapler', q ? P(p.s0 + L * (q - 0.5) / ns, 0, p.y + MM(1)).lerp(pt, ease(Math.min(1, f / 0.35))).addScaledVector(UP, MM(40) * Math.sin(Math.min(1, f / 0.35) * Math.PI)) : pt, UP, along, pr); if (f > 0.5 && last < q) { last = q; app.sfx?.play?.('staple', { at: pt, gap: 0.05 }); } }]);
    // where it lies before: on the ground outside, clear of the walls that turn there; an inner one — on the joists beside its wall, one that goes through others — across them
    const gc = px ? (g.big.z0 + g.big.z1) / 2 : (g.big.x0 + g.big.x1) / 2, over = run.X.some((q) => q.t > p.s0 + MM(200) && q.t < p.s1 - MM(200)), side = outer ? run.segs[0].out : p.c > gc ? -1 : 1, off = MM(outer ? 950 : over ? 450 : 700) * side;
    const turn = (q) => outer && (side > 0 ? q.m.b > p.c + E : q.m.a < p.c - E), a0 = run.X.some((q) => turn(q) && q.t < p.s0 + W) ? 1 : 0, b0 = run.X.some((q) => turn(q) && q.t > p.s1 - W) ? 1 : 0, dx = MM(320) * (a0 - b0);
    const gr = (s) => { if (!outer) return over ? p.y + MM(4) : H.h.y + MM(4); let y = -Infinity; for (const v of [-0.5, 0, 0.5]) { const q = P(s + dx, off + W * v, 0); y = Math.max(y, t.inside(q.x, q.z) ? t.heightAt(q.x, q.z) : -Infinity); } return y + MM(5); };
    const G = logGroup(p, this.V.tex); J.parts.push(G); G.userData.ends = [V(0, 0, 0), V(0, 0, 0)]; G.userData.log = p; const g0 = gr(p.s0), g1 = gr(p.s1), hi = top + MM(60), set = p.y + MM(5), rise = hi - Math.min(g0, g1), ahead = Math.min(MM(300), L * 0.1, rise * 0.25);
    const put = (sh, v, ya, yb) => this.app.sillTool._hold(G, p, P(p.s0 + sh, v, ya), P(p.s1 + sh, v, yb)); put(dx, off, g0, g1);
    // (≤ 1,5 m/s at any pace: an eased way goes half as fast again in its middle)
    const Tu = Math.max(1.4, rise / S / 1000 * 1.5 / 1.15), Ta = Math.max(0.9, Math.hypot(off, dx) / S / 1000 * 1.5 / 1.25), Td = 0.55 + 0.25 * k, tl = Math.max(t0 + jt * 0.45 + 0.3, aft - Tu - Ta - Td), thud = { n: 0 };
    acts.push([tl, Tu, (u) => { const w = ease(u), lag = ahead * Math.min(1, u / 0.35) * (1 - ease(Math.max(0, (u - 0.55) / 0.45))), y = Math.min(g0, g1) + rise * w; put(dx, off, Math.max(g0, y), Math.max(g1, y - lag)); }]);
    acts.push([tl + Tu, Ta, (u) => { const w = 1 - ease(u); put(dx * w, off * w, hi, hi); }]);
    acts.push([tl + Tu + Ta, Td, (u) => { const y = hi + (set - hi) * ease(u); put(0, 0, y, y); if (u >= 1) app.sfx?.play?.('mallet', { at: P((p.s0 + p.s1) / 2, 0, top), vol: 0.6, gap: 0.05 }); }]);
    let c = tl + Tu + Ta + Td; const down = c;
    // driven down onto the jute, at both ends; a level laid on it when there is time for it
    const nb = k < 1 ? 2 : 3, e0 = Math.min(MM(350), L / 4), tap = [{ n: 0 }, { n: 0 }]; [p.s0 + e0, p.s1 - e0].forEach((s, q) => { acts.push([c, nb * 0.24, (u) => { put(0, 0, q ? p.y : set - MM(5) * u, q ? set - MM(5) * u : set); this._taps(J, i, P(s, 0, top), px ? V(-1, 0, 0) : V(0, 0, -1), nb, u, tap[q]); if (u >= 1) this._off(J, i, 'mallet'); }]); c += nb * 0.24; });
    if (k >= 1) { acts.push([c, 0.9, (u) => { if (u >= 1) this._off(J, i, 'level'); else this._hand(J, i, 'level', P((p.s0 + p.s1) / 2, 0, top + MM(6)), UP, along); }]); c += 0.9; }
    // the pegs: a hole by the auger, the peg set in it, driven till it is flush
    const dep = pegLen(p.r) + 30, len = pegLen(p.r), pegs = pegsOf(p, H.h.ops), bore = this._mesh(J, augerGeo(), wallMats().steel), td = k < 1 ? 0.45 : 0.9, tp = k < 1 ? 0.5 : 0.8, bl = k < 1 ? 3 : 4;
    for (const s of pegs) {
      const at = P(s, 0, top), peg = this._mesh(J, pegGeo(len), m.peg), hole = this._mesh(J, new THREE.CircleGeometry(MM(12.5), 16).rotateX(-Math.PI / 2), m.dark), b = { n: 0 }; hole.castShadow = false;
      acts.push([c, td, (u) => { const q = u < 0.08 ? 0 : u > 0.8 ? (1 - u) / 0.2 : ease((u - 0.08) / 0.72), y = top - MM(dep) * q, a = u * td * 9 * 2 * Math.PI; bore.visible = u < 1; bore.position.set(at.x, y, at.z); bore.rotation.y = -a; if (u >= 1) { this._off(J, i, 'driver'); app.sfx?.engine?.('fit-driver', 0); } else { this._hand(J, i, 'driver', V(at.x, y + MM(425), at.z), UP, px ? V(0, 0, 1) : V(1, 0, 0), a); app.sfx?.engine?.('fit-driver', 0.16, 5); } hole.visible = u > 0.1; hole.position.set(at.x, top + MM(0.6), at.z);
        if (u > 0.1 && u < 0.85 && Math.random() < 0.5) app.particles?.emit(V(at.x, top + MM(8), at.z), V((Math.random() - 0.5) * 0.04, 0.025, (Math.random() - 0.5) * 0.04), 0, MM(3 + Math.random() * 4), 0, 0, 0, false, [2.2, 1.75, 1.1]); }]);
      acts.push([c + td, tp, (u) => { const i0 = Math.min(1, u / 0.3), hit = Math.max(0, (u - 0.3) / 0.7), n = Math.min(bl, Math.floor(hit * bl + 0.3)), out = u >= 1 ? 0 : (len - 90) * (1 - n / bl); peg.visible = true; hole.visible = u < 0.3; peg.position.set(at.x, top + MM(out + (1 - ease(i0)) * 160), at.z); if (u >= 1) this._off(J, i, 'mallet'); else if (hit > 0) this._taps(J, i, V(at.x, top + MM((len - 90) * (1 - Math.min(bl, Math.floor(hit * bl)) / bl)), at.z), px ? V(-1, 0, 0) : V(0, 0, -1), bl, hit, b); }]);
      c += td + tp;
    }
    return down;
  }
  // the casing: two jambs into the opening on the ends of the timbers, the head over them through the gap, the gap filled with jute
  casing(list) {
    const app = this.app, J = { parts: [], steps: [] }, acts = [], m = wallMats(this.V.tex), k = list.length > 1 ? 0.6 : 1;
    list.forEach(([H, o], i) => {
      const run = H.runs.find((l) => onRun(l, o)), gc = o.d === 'x' ? H.h.z : H.h.x, side = run?.segs[0].outer ? -run.segs[0].out : o.c > gc ? -1 : 1, dir = o.d === 'x' ? V(0, 0, side) : V(side, 0, 0), al = o.d === 'x' ? V(1, 0, 0) : V(0, 0, 1), y0 = rowY(H.h, o.k0), y1 = rowY(H.h, o.k1 - 1), P = (s, y) => { const [x, z] = xz(o, s); return V(x, y, z); }, geo = caseGeos(H.h, o), O4 = geo.map((g, q) => this._mesh(J, g, q < 3 ? m.wood : m.jute)); let t = 0;
      O4.slice(0, 2).forEach((b, q) => { const s = q ? o.s1 - MM(25) : o.s0 + MM(25), on = { n: 0 }, inn = al.clone().multiplyScalar(q ? -1 : 1), T1 = Math.max(1.5 * k, 1.05);
        // (brought from the room, past the groove, then pressed onto its tongue)
        acts.push([t, T1, (u) => { b.visible = true; b.position.copy(dir).multiplyScalar(MM(700) * (1 - ease(Math.min(1, u / 0.75)))).addScaledVector(inn, MM(60) * (1 - ease(Math.max(0, (u - 0.75) / 0.25)))); }], [t + T1, 0.75, (u) => { const p = P(s + (q ? -1 : 1) * MM(25), y0 + (y1 - y0) * (0.25 + 0.5 * u)); this._mal(J, i, p, inn, 3, u, on); if (u >= 1) this._off(J, i, 'mallet'); }]); t += T1 + 0.75; });
      const hd = O4[2], on = { n: 0 }, T2 = Math.max(1.4 * k, 1.05); acts.push([t, T2, (u) => { hd.visible = true; hd.position.copy(dir).multiplyScalar(MM(700) * (1 - ease(Math.min(1, u / 0.8)))).addScaledVector(UP, MM(50) * (1 - ease(Math.max(0, (u - 0.8) / 0.2)))); }]); t += T2;
      acts.push([t, 1.6 * k, (u) => { const j = O4[3]; j.visible = true; j.position.copy(dir).multiplyScalar(MM(170) * (1 - ease(u))); if (u >= 1) app.sfx?.play?.('tap', { vol: 0.4 }); }]); void on;
    });
    this._run(J, acts);
    new FitJob(app, { ...J, commit: () => {
      this._act('timber-case', () => { for (const [H, o] of list) { const r = app.objects.get(H.id); app.objects.update(r.id, { ops: r.ops.map((v) => (onRun(v, o) && Math.abs(v.s0 - o.s0) < E ? { ...v, cased: true } : v)) }); } });
      const left = this.waiting('case').length; this.toast(T('Обсада стоит на шипах, над ней зазор с джутом. ', 'The casing stands on its tongues, over it a gap filled with jute. ') + (left ? T(`Осталось проёмов: ${left}`, `Openings left: ${left}`) : T('Окна и двери — во вкладке «Стена», как в любой дом', 'The windows and doors are in the “Wall” tab, as for any house')));
    } });
  }
  _mal(J, i, p, n, c, u, on) { const t = u * c, f = t - Math.floor(t), sw = f < 0.7 ? Math.sin(f / 0.7 * Math.PI / 2) : Math.cos((f - 0.7) / 0.3 * Math.PI / 2); this._hand(J, i, 'mallet', p, n, UP, u >= 1 ? 0 : sw * 0.6); const q = Math.min(c, Math.floor(t + 0.3)); while (on.n < q) { on.n++; this.app.sfx?.play?.('mallet', { at: p, gap: 0.05 }); } }

  // ---- each frame: the lines of the plan, the grooves that wait for a tongue ----
  update() {
    const on = this.app.tool === 'logs', O = this.app.objects, st = this.stage, k = `${O.ver}:${on}:${st}:${this.op}:${this.n}`; if (k === this._uk) return; this._uk = k; if (!on && !O.all('log').length) { this.V.setPlan([]); this.V.setGrooves([]); return; }
    const G = this.plan(), L = [], D = [];
    for (const H of G) {
      const w = H.h.w, y = H.h.y, H1 = MM(H.rows.length * TW.pitch); if (on && st === 'plan') { for (const q of H.segs) if (q.outer || q.on || this.op === 'inner') L.push({ d: q.d, c: q.c, s0: q.s0, s1: q.s1, y0: y, y1: y + (q.outer || q.on ? H1 : MM(20)), w: q.outer || q.on ? w : 60 }); }
      if (on && (st === 'plan' || st === 'case')) for (const o of H.h.ops) if (!o.cased) L.push({ d: o.d, c: o.c, s0: o.s0 + MM(TW.jamb), s1: o.s1 - MM(TW.jamb), y0: rowY(H.h, o.k0), y1: rowY(H.h, o.k1 - 1), w: w + 6 });
      if (on && st === 'lay' && H.k < H.rows.length) for (const p of H.rows[H.k]) if (!this.laid(H, p)) L.push({ d: p.d, c: p.c, s0: p.s0, s1: p.s1, y0: p.y, y1: p.y + MM(TW.h), w: p.w });
      for (const r of [H.k - 1, H.k]) for (const p of H.rows[r] || []) if (r < H.k || needs(p, H.rows[r]).some((q) => this.laid(H, q))) D.push(...grooves(p).map((v) => ({ ...v, full: this.laid(H, p) })));
      // (in the ends of the timbers by an opening — for the tongue of its casing)
      for (const o of H.h.ops) if (!o.cased) for (const p of H.logs) if (onRun(p, o) && p.r >= o.k0 && p.r < o.k1) { if (Math.abs(p.s1 - o.s0) < E) D.push({ d: p.d, c: p.c, s: p.s1, o: -1, y: p.y }); if (Math.abs(p.s0 - o.s1) < E) D.push({ d: p.d, c: p.c, s: p.s0, o: 1, y: p.y }); }
    }
    this.V.setPlan(L); this.V.setGrooves(D);
  }
  status() {
    const G = this.plan(), L = this.stage, H = G.find((q) => q.ready); if (!H) return this._why(G[0]);
    if (L === 'plan') { const long = longest(H), more = long > TW.long + 1 && H.segs.some((q) => !q.outer && !q.on); return this.op === 'inner' ? T('Коснитесь внутренней линии — там встанет перегородка из бруса; ещё раз — уберётся', 'Tap an inner line — a timber wall goes there; again — it is off') : T('Коснитесь стены — разметится проём; ещё раз — уберётся. Потом «Венцы»', 'Tap a wall to set out an opening, again to take it off. Then “Courses”') + (more ? T(`. Стена ${(long / 1000).toFixed(1).replace('.', ',')} м без поперечной — длиннее 6 м её выгибает`, `. A wall of ${(long / 1000).toFixed(1)} m with none across it — over 6 m it bows`) : ''); }
    if (L === 'lay') return H.k >= H.rows.length ? T('Стены сложены до верха — дальше «Обсада» и крыша', 'The walls are up — next “Casing” and the roof') : T(`Венец ${H.k + 1} из ${H.rows.length}: коснитесь стены — ляжет один брус, или весь венец кнопкой`, `Course ${H.k + 1} of ${H.rows.length}: tap a wall to lay one timber, or a whole course by the button`);
    if (L === 'case') return T('Коснитесь проёма: стойки обсады, верхняк и джут над ним', 'Tap an opening: the jambs of its casing, the head and the jute over it');
    return T('Коснитесь стены — снимется верхний венец; обсаженного проёма — снимется обсада', 'Tap a wall — its top course comes off; a cased opening — its casing');
  }
}
const CLEAR = (TW.top - 1 - TW.sill) * TW.pitch + TW.jute, SILLH = TW.sill * TW.pitch;
