import * as THREE from 'three';
import { FitJob, ease } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { MODEL_SCALE } from '../config.js';
import { xz } from '../world/sills.js';
import { TW, OPS, houses, logKey, fitOp, longest, rowY, needs, pegsOf, pegLen, logGroup, juteGeo, juteRoll, rollR, JUTE, PEG_SUNK, caseGeos, keyGeos, caseScrews, towGeos, pegGeo, augerGeo, wallMats } from '../world/timberWalls.js';

// «Стены → Брус»: first where the doors, the windows and the inner walls are (a course laid is not cut afterwards), then course by course — a timber by a touch,
// a whole course, or all of the walls — and the casing in the openings. What a course is made of is worked out by world/timberWalls.js.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S, UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z), _ray = new THREE.Raycaster(), E = MM(20);
const T = (ru, en) => (LANG === 'en' ? en : ru);
export const LOG_STAGES = [['plan', 'Проёмы и перегородки', 'Openings and inner walls'], ['lay', 'Венцы', 'Courses'], ['case', 'Обсада', 'Casing']];
const onRun = (l, o) => l.d === o.d && Math.abs(l.c - o.c) < E;

export class LogTool {
  constructor(app) { this.app = app; this.auto = false; this.gone = new Set(); }   // (gone: what already lies while the job goes on — its line is off)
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
  _taps(J, k, p, up, n, u, on, rise = 0) { const t = u * n, f = t - Math.floor(t), sw = f < 0.7 ? Math.sin(f / 0.7 * Math.PI / 2) : Math.cos((f - 0.7) / 0.3 * Math.PI / 2); this._hand(J, k, 'mallet', p, UP, up, u >= 1 ? 0 : sw * 0.6); const c = Math.min(n, Math.floor(t + 0.3)); while (on.n < c) { on.n++; this.app.sfx?.play?.('mallet', { at: p, gap: 0.05, rate: 1 + rise * on.n }); } }
  _quiet() { this.gone.clear(); for (const k of this._loops || []) this.app.sfx?.loop?.(k, 'drill', 0); this._loops = new Set(); }
  _bore(k, vol, at) { (this._loops ||= new Set()).add(k); this.app.sfx?.loop?.(k, 'drill', vol, vol ? 0.6 : 0.66, at, true); }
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
    const job = new FitJob(app, { ...J, onAbort: () => { this.auto = false; }, cleanup: () => this._quiet(), commit: () => {
      this._act('timber-lay', () => { const id = base ?? this._house(H).id; for (const p of ord) { const { type, d, c, s0, s1, y, w, cuts, ten, sl, gr } = p; app.objects.add({ type, h: id, r, d, c, s0, s1, y, w, cuts, ten, sl, gr }); } });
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
    // the jute: the roll goes along (Ø 240, thinner as it goes), the strip 7 thick is left behind it; two men after it with a stapler, every 500 and 50 from its ends
    const ns = Math.max(2, Math.ceil((L - MM(100)) / MM(500)) + 1), jt = Math.max(0.7, Math.ceil(ns / 2) * (k < 1 ? 0.27 : 0.33)), jg = juteGeo(p), jx = this._mesh(J, jg, m.jute), n0 = jg.attributes.position, X0 = Float32Array.from({ length: n0.count }, (_, q) => (px ? n0.getX(q) : n0.getZ(q))), hiJ = Float32Array.from({ length: n0.count }, (_, q) => +(n0.getY(q) > p.y - MM(1))), mid = (p.s0 + p.s1) / 2, rl = juteRoll(p, this.V.tex); J.parts.push(rl); rl.castShadow = rl.receiveShadow = true; rl.visible = false; jx.castShadow = false;
    const thick = (a, b) => { for (let q = 0; q < n0.count; q++) if (hiJ[q]) n0.setY(q, p.y + MM((X0[q] < mid ? a : b) - TW.jute)); n0.needsUpdate = true; }; thick(JUTE, JUTE);
    acts.push([t0, jt, (u) => { const s = p.s0 + L * u, r = rollR(L * u / S); jx.visible = true; for (let q = 0; q < n0.count; q++) { const v = Math.min(X0[q], s); if (px) n0.setX(q, v); else n0.setZ(q, v); } n0.needsUpdate = true; rl.visible = u < 1; rl.userData.roll(r); rl.position.copy(P(s, 0, p.y - MM(TW.jute) + MM(r))); rl.rotation.set(px ? 0 : s / MM(r), 0, px ? -s / MM(r) : 0); }]);
    const stS = (q) => p.s0 + MM(50) + (L - MM(100)) * q / (ns - 1), yS = p.y + MM(JUTE - TW.jute), pins = new THREE.InstancedMesh(new THREE.BoxGeometry(px ? MM(10) : MM(1), MM(1), px ? MM(1) : MM(10)), m.steel, ns), Mx = new THREE.Matrix4(); pins.count = 0; pins.frustumCulled = false; J.parts.push(pins);
    for (let q = 0; q < ns; q++) { const w = P(stS(q), 0, yS + MM(0.4)); pins.setMatrixAt(q, Mx.makeTranslation(w.x, w.y, w.z)); }
    for (const man of [0, 1]) { const mine = Array.from({ length: ns }, (_, q) => q).filter((q) => q % 2 === man), id = i + (man ? 'b' : ''); let last = -1; if (!mine.length) continue;
      acts.push([t0 + 0.3 + man * 0.12, jt, (u) => { const n = mine.length, q = Math.min(n - 1, Math.floor(u * n)), f = u * n - q, pt = P(stS(mine[q]), 0, yS), pr = f < 0.35 ? 0 : f < 0.5 ? (f - 0.35) / 0.15 : f < 0.8 ? 1 : (1 - f) / 0.2; if (u >= 1) this._off(J, id, 'stapler'); else this._hand(J, id, 'stapler', q ? P(stS(mine[q - 1]), 0, yS).lerp(pt, ease(Math.min(1, f / 0.35))).addScaledVector(UP, MM(40) * Math.sin(Math.min(1, f / 0.35) * Math.PI)) : pt, UP, along, pr); if (f > 0.5 && last < q) { last = q; pins.count = Math.max(pins.count, Math.min(ns, mine[q] + 1)); app.sfx?.play?.('staple', { at: pt, gap: 0.05 }); } }]); }
    // where it lies before: on the ground outside, clear of the walls that turn there; an inner one — on the joists beside its wall, one that goes through others — across them
    const gc = px ? (g.big.z0 + g.big.z1) / 2 : (g.big.x0 + g.big.x1) / 2, over = run.X.some((q) => q.t > p.s0 + MM(200) && q.t < p.s1 - MM(200)), side = outer ? run.segs[0].out : p.c > gc ? -1 : 1, off = MM(outer ? 950 : over ? 450 : 700) * side;
    const turn = (q) => outer && (side > 0 ? q.m.b > p.c + E : q.m.a < p.c - E), a0 = run.X.some((q) => turn(q) && q.t < p.s0 + W) ? 1 : 0, b0 = run.X.some((q) => turn(q) && q.t > p.s1 - W) ? 1 : 0, dx = MM(320) * (a0 - b0);
    // (outside — level on bearers 50 × 100 × 400 across it, 500 from its ends and ≤ 2,5 m apart; its underside 50 over the highest of the ground there)
    const land = (s, v = 0) => { let y = -Infinity; for (const o of [-0.5, 0, 0.5]) { const q = P(s + dx, off + v + W * o, 0); if (t.inside(q.x, q.z)) y = Math.max(y, t.heightAt(q.x, q.z)); } return y; };
    let g0 = H.h.y + MM(1), g1; if (!outer) { if (over) g0 = p.y + MM(4); g1 = g0; } else {
      const m0 = Math.min(MM(500), L * 0.2), nb = L > MM(3000) ? 3 : 2, at = Array.from({ length: nb }, (_, q) => p.s0 + m0 + (L - 2 * m0) * q / (nb - 1)); let y = -Infinity; for (let q = 0; q <= 12; q++) y = Math.max(y, land(p.s0 + L * q / 12)); for (const s of at) for (const v of [-150, 150]) y = Math.max(y, land(s, MM(v))); if (!Number.isFinite(y)) y = H.h.y - MM(400); g0 = g1 = y + MM(50);
      for (const s of at) { const c = P(s + dx, off, 0), lo = Math.min(land(s, -MM(120)), land(s), land(s, MM(120))), h = Math.max(MM(50), Math.min(MM(150), g0 - (Number.isFinite(lo) ? lo : g0 - MM(50)))), b = new THREE.BoxGeometry(px ? MM(100) : MM(400), h, px ? MM(400) : MM(100)).toNonIndexed(), U = b.attributes.uv; for (let q = 0; q < U.count; q++) U.setXY(q, U.getX(q) * 0.2 + s, U.getY(q) * 0.05 + 0.02); b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(U.count * 3).fill(0.7), 3)); const o = this._mesh(J, b, m.wood, c.x, g0 - h / 2, c.z); o.visible = true; o.userData.bearer = p; }
    }
    const pegs = pegsOf(p, H.h.ops), G = logGroup(p, this.V.tex, pegs); J.parts.push(G); G.userData.ends = [V(0, 0, 0), V(0, 0, 0)]; G.userData.log = p; const hi = top + MM(60), squash = JUTE - TW.jute, set = p.y + MM(squash), rise = hi - Math.min(g0, g1), ahead = Math.min(MM(300), L * 0.1, rise * 0.25);
    const put = (sh, v, ya, yb) => this.app.sillTool._hold(G, p, P(p.s0 + sh, v, ya), P(p.s1 + sh, v, yb)); put(dx, off, g0, g1);
    // (≤ 1,5 m/s at any pace: an eased way goes half as fast again in its middle)
    const Tu = Math.max(1.4, rise / S / 1000 * 1.5 / 1.15), Ta = Math.max(0.9, Math.hypot(off, dx) / S / 1000 * 1.5 / 1.25), Td = 0.55 + 0.25 * k, tl = Math.max(t0 + jt * 0.45 + 0.3, jt + 0.45 - Tu - Ta, aft - Tu - Ta - Td);
    acts.push([tl, Tu, (u) => { const w = ease(u), lag = ahead * Math.min(1, u / 0.35) * (1 - ease(Math.max(0, (u - 0.55) / 0.45))), y = Math.min(g0, g1) + rise * w; put(dx, off, Math.max(g0, y), Math.max(g1, y - lag)); }]);
    acts.push([tl + Tu, Ta, (u) => { const w = 1 - ease(u); put(dx * w, off * w, hi, hi); }]);
    acts.push([tl + Tu + Ta, Td, (u) => { const y = hi + (set - hi) * ease(u); put(0, 0, y, y); if (u >= 1) { pins.visible = false; this.gone.add(logKey(p)); app.sfx?.play?.('plank', { at: P((p.s0 + p.s1) / 2, 0, top), rate: 0.65, gap: 0.05 }); } }]);
    let c = tl + Tu + Ta + Td; const down = c;
    // driven down onto the jute, at both ends; a level laid on it when there is time for it
    const nb = k < 1 ? 2 : 3, e0 = Math.min(MM(350), L / 4), tap = [{ n: 0 }, { n: 0 }]; [p.s0 + e0, p.s1 - e0].forEach((s, q) => { acts.push([c, nb * 0.24, (u) => { { const a = q ? 0 : 1 - u, b = q ? 1 - u : 1; put(0, 0, p.y + MM(squash) * a, p.y + MM(squash) * b); thick(TW.jute + squash * a, TW.jute + squash * b); } this._taps(J, i, P(s, 0, top), px ? V(-1, 0, 0) : V(0, 0, -1), nb, u, tap[q]); if (u >= 1) this._off(J, i, 'mallet'); }]); c += nb * 0.24; });
    if (k >= 1) { acts.push([c, 0.9, (u) => { if (u >= 1) this._off(J, i, 'level'); else this._hand(J, i, 'level', P((p.s0 + p.s1) / 2, 0, top + MM(6)), UP, along); }]); c += 0.9; }
    // the pegs: a hole by the auger — it goes in by its own spiral, 31,5 a turn, and out turning; the peg set in by hand, driven by blows shorter and shorter till it is 10 under
    // the top. The next hole is bored while the last peg is driven; on a long timber — two pairs, from its ends to the middle
    const dep = pegLen(p.r) + 30, len = pegLen(p.r), dn = k < 1 ? 0.72 : 1.15, up = k < 1 ? 0.25 : 0.35, td = 0.08 + dn + up, set0 = k < 1 ? 0.16 : 0.3, bl = k < 1 ? 5 : 6, per = k < 1 ? 0.22 : 0.24, tp = set0 + bl * per, BL = bl === 5 ? [75, 65, 55, 40, 25] : [70, 60, 50, 40, 25, 15], out0 = len - 90 + PEG_SUNK, left = [out0]; for (const b of BL) left.push(left.at(-1) - b / 260 * out0);
    const two = pegs.length >= 4 || L > MM(4000), half = Math.ceil(pegs.length / 2), crews = two && pegs.length > 1 ? [pegs.slice(0, half), pegs.slice(half).reverse()] : [pegs], turnV = px ? V(0, 0, 1) : V(1, 0, 0), arm = px ? V(-1, 0, 0) : V(0, 0, -1);
    crews.forEach((list, w) => {
      const id = i + (w ? 'c' : ''), bore = this._mesh(J, augerGeo(), wallMats().steel); let t1 = c, free = c;
      for (const s of list) {
        const at = P(s, 0, top), peg = this._mesh(J, pegGeo(len), m.peg), plug = G.userData.plugs[pegs.indexOf(s)], b = { n: 0 }; let ang = 0;
        acts.push([t1, td, (u) => { const v = u * td, q = v < 0.08 ? 0 : v < 0.08 + dn ? (v - 0.08) / dn : 1 - (v - 0.08 - dn) / up, y = top - MM(dep) * Math.max(0, q); ang = (v < 0.08 + dn ? dep * Math.max(0, q) : dep + (v - 0.08 - dn) * dep / dn) / 31.5 * 2 * Math.PI; bore.visible = u < 1; bore.position.set(at.x, y, at.z); bore.rotation.y = -ang; bore.userData.d = [q * dep, ang]; if (q > 0.01 || u >= 1) plug.visible = false; if (u >= 1) { this._off(J, id, 'driver'); this._bore('timber-bore' + id, 0); } else { this._hand(J, id, 'driver', V(at.x, y + MM(425), at.z), UP, turnV, ang); this._bore('timber-bore' + id, 0.5, at); }
          if (u > 0.1 && u < 0.75 && Math.random() < 0.5) app.particles?.emit(V(at.x, top + MM(8), at.z), V((Math.random() - 0.5) * 0.04, 0.025, (Math.random() - 0.5) * 0.04), 0, MM(3 + Math.random() * 4), 0, 0, 0, false, [2.2, 1.75, 1.1]); }]);
        const t2 = Math.max(t1 + td, free);
        acts.push([t2, tp, (u) => { const v = u * tp, i0 = ease(Math.min(1, v / set0)), h = Math.max(0, (v - set0) / (tp - set0)), n = u >= 1 ? bl : Math.min(bl, Math.floor(h * bl + 0.3)), y = top + MM(left[n] - PEG_SUNK + (1 - i0) * 160); peg.visible = true; peg.position.set(at.x, y, at.z); peg.userData.hits = b.n; if (u >= 1) this._off(J, id, 'mallet'); else if (h > 0) this._taps(J, id, V(at.x, Math.max(top, y), at.z), arm, bl, h, b, 0.04); }]);
        free = t2 + tp; t1 += td;
      }
    });
    return down;
  }
  // the casing: a key 50 × 50 into the grooves of the timbers' ends, the jamb onto it, screwed; the other side the same; the head over them; the gap stuffed with tow, wad by wad from one end
  casing(list) {
    const app = this.app, J = { parts: [], steps: [] }, acts = [], m = wallMats(this.V.tex), k = list.length > 1 ? 0.6 : 1;
    list.forEach(([H, o], i) => {
      const run = H.runs.find((l) => onRun(l, o)), gc = o.d === 'x' ? H.h.z : H.h.x, side = run?.segs[0].outer ? -run.segs[0].out : o.c > gc ? -1 : 1, dir = o.d === 'x' ? V(0, 0, side) : V(side, 0, 0), al = o.d === 'x' ? V(1, 0, 0) : V(0, 0, 1), P = (s, y) => { const [x, z] = xz(o, s); return V(x, y, z); }, [jl, jr, hd] = caseGeos(H.h, o).map((g) => this._mesh(J, g, m.wood)), keys = keyGeos(H.h, o).map((g) => this._mesh(J, g, m.wood)), scr = caseScrews(H.h, o), step = (n) => { (J.order ||= []).push([i, n]); }; let t = 0;
      const come = (b, inn, back) => (u) => { b.visible = true; b.position.copy(dir).multiplyScalar(MM(700) * (1 - ease(Math.min(1, u / 0.7)))).addScaledVector(inn, MM(back) * (1 - ease(Math.max(0, (u - 0.7) / 0.3)))); };
      [jl, jr].forEach((b, q) => {
        const inn = al.clone().multiplyScalar(q ? -1 : 1), Tk = 1.05, T1 = Math.max(1.4 * k, 1.05), Ts = 0.75, a = come(keys[q], inn, 58), c = come(b, inn, 60), L = scr[q];
        acts.push([t, Tk, (u) => { a(u); if (u >= 1) { step('key'); app.sfx?.play?.('plank', { at: P(L[0][0], L[0][1]), rate: 1.05, gap: 0.05 }); } }]); t += Tk;
        acts.push([t, T1, (u) => { c(u); if (u >= 1) { step('jamb'); this.gone.add('o' + o.d + o.c + o.s0); app.sfx?.play?.('plank', { at: P(L[0][0], L[0][1]), rate: 0.95, gap: 0.05 }); } }]); t += T1;
        const heads = L.map(([s, y]) => { const g = new THREE.CircleGeometry(MM(5), 10), h = this._mesh(J, g, m.dark), w = P(s, y).addScaledVector(inn, MM(0.3)); h.position.copy(w); h.quaternion.setFromUnitVectors(V(0, 0, 1), inn); h.castShadow = false; return h; });
        acts.push([t, Ts, (u) => { const n = Math.min(L.length - 1, Math.floor(u * L.length)), f = u * L.length - n; heads.forEach((h, z) => { if (z < n || u >= 1 || (z === n && f > 0.8)) h.visible = true; }); if (u >= 1) { this._off(J, i, 'driver'); app.sfx?.engine?.('fit-driver', 0); step('screws'); return; } this._hand(J, i, 'driver', P(...L[n]).addScaledVector(inn, MM(14) * (1 - f)), inn, UP, u * 60); app.sfx?.engine?.('fit-driver', 0.12, 6); }]); t += Ts;
      });
      const T2 = Math.max(1.4 * k, 1.05); acts.push([t, T2, (u) => { hd.visible = true; hd.position.copy(dir).multiplyScalar(MM(700) * (1 - ease(Math.min(1, u / 0.8)))).addScaledVector(UP, MM(50) * (1 - ease(Math.max(0, (u - 0.8) / 0.2)))); if (u >= 1) { step('head'); app.sfx?.play?.('plank', { at: P((o.s0 + o.s1) / 2, rowY(H.h, o.k1 - 1)), rate: 0.9, gap: 0.05 }); } }]); t += T2;
      // (a wad: pushed in a quarter longer than it ends, against the last one)
      const tow = towGeos(H.h, o), Tw = Math.max(1.5, 1.9 * k) / tow.length; tow.forEach((g, q) => { const s0 = o.s0 + MM(1) + (o.s1 - o.s0 - MM(2)) * q / tow.length, w = P(s0, 0); g.translate(-w.x, 0, -w.z); const b = this._mesh(J, g, m.jute); b.userData.tow = [i, q]; b.castShadow = false; acts.push([t, Tw, (u) => { b.visible = true; const v = ease(u), z = 1 + 0.25 * (1 - ease(Math.max(0, (u - 0.5) / 0.5))); if (o.d === 'x') b.scale.x = z; else b.scale.z = z; b.position.copy(w).addScaledVector(dir, MM(170) * (1 - v)); if (u >= 1) { step('tow'); app.sfx?.play?.('tap', { vol: 0.4 }); } }]); t += Tw; });
    });
    this._run(J, acts);
    this.order = J.order ||= []; new FitJob(app, { ...J, cleanup: () => this._quiet(), commit: () => {
      this._act('timber-case', () => { for (const [H, o] of list) { const r = app.objects.get(H.id); app.objects.update(r.id, { ops: r.ops.map((v) => (onRun(v, o) && Math.abs(v.s0 - o.s0) < E ? { ...v, cased: true } : v)) }); } });
      const left = this.waiting('case').length; this.toast(T('Обсада стоит на шипах, над ней зазор с джутом. ', 'The casing stands on its keys, over it a gap filled with jute. ') + (left ? T(`Осталось проёмов: ${left}`, `Openings left: ${left}`) : T('Окна и двери — во вкладке «Стена», как в любой дом', 'The windows and doors are in the “Wall” tab, as for any house')));
    } });
  }

  // ---- each frame: the lines of the plan (off what lies already) ----
  update() {
    const on = this.app.tool === 'logs', O = this.app.objects, st = this.stage, k = `${O.ver}:${on}:${st}:${this.op}:${this.n}:${this.gone.size}`; if (k === this._uk) return; this._uk = k; if (!on && !O.all('log').length) { this.V.setPlan([]); return; }
    const G = this.plan(), L = [];
    for (const H of G) {
      const w = H.h.w, y = H.h.y, H1 = MM(H.rows.length * TW.pitch); if (on && st === 'plan') { for (const q of H.segs) if (q.outer || q.on || this.op === 'inner') L.push({ d: q.d, c: q.c, s0: q.s0, s1: q.s1, y0: y, y1: y + (q.outer || q.on ? H1 : MM(20)), w: q.outer || q.on ? w : 60 }); }
      if (on && (st === 'plan' || st === 'case')) for (const o of H.h.ops) if (!o.cased && !this.gone.has('o' + o.d + o.c + o.s0)) L.push({ d: o.d, c: o.c, s0: o.s0 + MM(TW.jamb), s1: o.s1 - MM(TW.jamb), y0: rowY(H.h, o.k0), y1: rowY(H.h, o.k1 - 1), w: w + 6 });
      if (on && st === 'lay' && H.k < H.rows.length) for (const p of H.rows[H.k]) if (!this.laid(H, p) && !this.gone.has(logKey(p))) L.push({ d: p.d, c: p.c, s0: p.s0, s1: p.s1, y0: p.y, y1: p.y + MM(TW.h), w: p.w });
    }
    this.V.setPlan(L);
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
