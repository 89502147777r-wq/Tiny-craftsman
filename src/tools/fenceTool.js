import { snapFence } from '../core/jobs.js';
import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { FitJob, ease } from './fitJob.js';
import { LANG } from '../i18n/i18n.js';
import { FENCE_KINDS, FENCE_HEIGHTS, FENCE_COLS, GATES, fenceLine, sOf, legs } from '../world/fence.js';
import { boxesNear } from './freeBrick.js';
import { HOLE, RAIL_SECS, gOf, isV2, railRows, pegsFor, legBounds, pegXZ, bays2, railMesh, railPlace, postMesh, earthAuger, welderKit, welderArc, hotBead, postA } from '../world/fence2.js';

// «Забор» (its own group on the top row; the fence by the post — fence2.js): the stages one after the
// other, each a touch where it is done:
//   line  – «Шнур» on: the finger pulls the string, the pegs on it every 1 … 5 m (the slider); off: a
//           peg dragged along the string (the distances to its neighbours shown) — the room for a
//           gate or a wicket left before a hole is dug;
//   holes – a touch on a peg: it is pulled out, the petrol auger bores its hole;
//   posts – the size (square / round, 40 … 100), then a touch on a hole: the post lowered into it and
//           plumbed; the concrete — «Бетон», the hose or the bucket, hole by hole;
//   rails – the section and the length (up to 6 m), carried from the tray onto the posts (from a post
//           to the farthest one it reaches), welded to each post and to the rail before it;
//   fill  – a touch: the bays with rails filled; gate – a touch on a bay left without rails.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const EN = () => LANG === 'en';
const m1 = (mm) => (mm / 1000).toFixed(2).replace(/\.?0+$/, '').replace('.', EN() ? '.' : ',');
export const F2_TABS = [['line', 'Разметка'], ['holes', 'Ямы'], ['posts', 'Столбы'], ['rails', 'Прожилины'], ['fill', 'Наполнение'], ['gate', 'Ворота и калитки']];
// the bay a gate / a wicket takes (mm): the narrowest and the widest
const GATE_W = { swing: [2500, 5000], swingArch: [2500, 5000], slide: [3000, 5000], wicket: [800, 1500], wicketArch: [800, 1500], wicketIntercom: [800, 1500] };

export class FenceWork {
  constructor(app) { this.app = app; this.drag = null; this.sel = null; this.cord = false; this.ghost = null; }
  get s() { return this.app.settings; }
  get L() { return F2_TABS.some(([k]) => k === this.s.f2Layer) ? this.s.f2Layer : 'line'; }
  get step() { return Math.max(1000, Math.min(5000, Math.round((this.s.fenceStep || 2500) / 100) * 100)); }
  // the post's height over the ground (the slider; 900 more of it go down the hole)
  get H() { return Math.max(1000, Math.min(3000, Math.round((this.s.postH || this.s.fenceH || 1800) / 100) * 100)); }
  get postSh() { return this.s.postSh === 'rd' ? 'rd' : 'sq'; }
  get postA() { return Math.max(40, Math.min(100, Math.round((this.s.postA || 60) / 10) * 10)); }
  get railSec() { return RAIL_SECS[this.s.railSec] ? this.s.railSec : 'r4020'; }
  get railL() { return Math.max(1000, Math.min(6000, Math.round((this.s.railL || 6000) / 500) * 500)); }
  get kind() { return FENCE_KINDS[this.s.fenceKind] ? this.s.fenceKind : 'slat'; }
  get col() { const c = this.s.fenceCol, K = FENCE_KINDS[this.kind]; return K.cols.includes(c) ? c : K.cols[0]; }
  get gateType() { return GATES[this.s.gateType] ? this.s.gateType : 'swing'; }
  get fences() { return this.app.objects.all('fence').filter(isV2); }
  get rec() { const all = this.fences; return all.find((r) => r.id === this.sel) || all.at(-1) || null; }
  get view() { return this.app.gardenView; }
  get busy() { return !!this.drag; }
  toast(m) { this.app.ui?.toast(m); }
  _save(label, fn) { const app = this.app; return app.journal.act(label, {}, app.clock, fn); }
  _scr(v) { return this.app.wallTool._screen(v); }
  _groundOf(pts) {
    const t = this.app.terrain, hs = [];
    for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 8; k++) { const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / 8, z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / 8; if (t.inside(x, z)) hs.push(t.heightAt(x, z)); }
    hs.sort((a, b) => a - b);
    return hs.length ? hs[Math.floor(hs.length / 2)] : 0.1;
  }

  // ---- what the fence stands in / on (the other work on the plot) ----
  // the cast concrete at a peg (a strip foundation poured: a post's hole filled with it, or a post to anchor)
  concAt(r, q) { const t = this.app.terrain, [x, z] = pegXZ(r, q.s); return t.inside(x, z) && t.conc[t.index(x, z)] > 1e-6; }
  // a post that stands: concreted in its hole (by the hose / the bucket, or with the strip poured round it),
  // or bolted to the concrete on its plate
  fixed(r, q) { return !!q.post && (q.fill >= 1 || q.hole === 'anchor' || this.concAt(r, q)); }
  // a brick (block) pillar laid at a point: the masonry within 380 mm of it, 600 mm tall at the least —
  // { x, z, top, w (mm across) }
  pillarAt(x, z) {
    const B = boxesNear(this.app, x, z, MM(600)).filter((b) => b.kind !== 'lintel' && Math.hypot(b.x - x, b.z - z) < MM(380));
    if (B.length < 4) return null;
    const top = Math.max(...B.map((b) => b.top)), bot = Math.min(...B.map((b) => b.bot));
    if (top - bot < MM(600)) return null;
    const cx = B.reduce((s, b) => s + b.x, 0) / B.length, cz = B.reduce((s, b) => s + b.z, 0) / B.length;
    const w = Math.max(...B.map((b) => (Math.hypot(b.x - cx, b.z - cz) + Math.max(b.hl, b.hw)) * 2)) / S;
    return { x: cx, z: cz, top, w: Math.round(Math.min(640, Math.max(250, w))) };
  }
  // the highest of what is under the fence between s0 and s1 (mm over its line's ground): the ground, a strip
  // foundation cast on it, masonry
  baseUnder(r, s0, s1) {
    // (the inner part of the bay — not the posts' collars; a bump of the ground under 60 mm does not count)
    const t = this.app.terrain; let top = r.g;
    for (let k = 2; k <= 8; k++) { const [x, z] = pegXZ(r, s0 + (s1 - s0) * k / 10); if (t.inside(x, z)) top = Math.max(top, t.heightAt(x, z)); }
    const mm = Math.round((top - r.g) / S);
    return mm > 60 ? mm : 0;
  }
  // the pegs with the pillars laid on them since (a peg on a pillar: no hole, no post — the pillar holds the rails)
  withPillars(r) {
    return r.pegs.map((q) => {
      if (q.hole || q.post) return q;
      const [x, z] = pegXZ(r, q.s), P = this.pillarAt(x, z);
      if (!P) { if (!q.pillar) return q; const { pillar, ...o } = q; void pillar; return o; }
      return { ...q, pillar: { w: P.w, h: Math.round((P.top - gOf(r, q)) / S) } };
    });
  }
  // the pegs of a new string set on the pillars along it (their middles; a pillar every so often: the step)
  _onPillars(pts, pegs) {
    const r = { pts };
    return pegs.map((q) => {
      const [x, z] = pegXZ(r, q.s), near = boxesNear(this.app, x, z, MM(800)).filter((b) => b.kind !== 'lintel' && Math.hypot(b.x - x, b.z - z) < MM(800));
      if (near.length < 4) return q;
      const cx = near.reduce((s, b) => s + b.x, 0) / near.length, cz = near.reduce((s, b) => s + b.z, 0) / near.length, P = this.pillarAt(cx, cz);
      if (!P) return q;
      const [s, off] = sOf(r, P.x, P.z);
      return off < MM(400) ? { ...q, s: Math.round(s) } : q;
    }).filter((q, i, a) => i === 0 || q.s - a[i - 1].s > 300);
  }

  // the peg / the hole / the post under the finger (on the screen, else on the plot) of those `ok` lets
  pick(p, e, ok, px = 70) {
    let best = null, bd = Infinity;
    for (const r of this.fences) (r.pegs || []).forEach((q, i) => {
      if (!ok(q, r, i)) return;
      const [x, z] = pegXZ(r, q.s);
      let d;
      if (e && e.clientX !== undefined) { const sp = this._scr(new THREE.Vector3(x, r.g + MM(250), z)); if (!sp.front) return; d = Math.hypot(sp.x - e.clientX, sp.y - e.clientY); if (d > px) return; }
      else { d = Math.hypot(p.x - x, p.z - z) / S; if (d > 500) return; }
      if (d < bd) { bd = d; best = { r, i, q }; }
    });
    if (best) this.sel = best.r.id;
    return best;
  }
  // the fence nearest a point (within 1,5 m of its line): { r, s, off }
  near(p) {
    let best = null;
    for (const r of this.fences) { const [s, off] = sOf(r, p.x, p.z); if (off < MM(1500) && (!best || off < best.off)) best = { r, s, off }; }
    if (best) this.sel = best.r.id;
    return best;
  }

  down(p, e) {
    const app = this.app, L = this.L;
    if (app.physJob?.fit) app.physJob.finish();
    if (app.physJob) return true;
    if (L === 'line') {
      if (this.cord) { app.sfx?.play?.('stake'); this.drag = { L: 'cord', trail: [[p.x, p.z]] }; app.ui?.showMeasure?.(EN() ? 'Pull the string with your finger' : 'Тяните шнур пальцем'); return true; }
      const P = this.pick(p, e, (q, r) => !q.hole && !!legBounds(r, q.s));
      if (!P) { this.toast(this.fences.length ? 'Колышек двигают пальцем вдоль шнура (кроме углов и концов); новая разметка — кнопка «Шнур» справа' : 'Включите «Шнур» справа и тяните разметку пальцем'); return true; }
      app.journal.begin('fence-peg', {}, app.clock);
      this.drag = { L: 'peg', id: P.r.id, i: P.i, s0: P.q.s };
      this._pegMove(p);
      return true;
    }
    if (L === 'holes') {
      const P = this.pick(p, e, (q) => !q.hole);
      if (!P) { this.toast(this.fences.length ? 'Коснитесь колышка — там пробурят яму' : 'Сначала «1 · Разметка»: натяните шнур'); return true; }
      if (this.withPillars(P.r)[P.i].pillar) { this.toast('Здесь кирпичный столб — яма и труба не нужны: прожилины крепят к закладным пластинам в кладке'); return true; }
      if (this.concAt(P.r, P.q)) { this._anchor(P.r, P.i); return true; }
      this._drill(P.r, P.i); return true;
    }
    if (L === 'posts') {
      const P = this.pick(p, e, (q) => q.hole && !q.post);
      if (!P) { this.toast(this.fences.some((r) => r.pegs.some((q) => q.hole && !q.post)) ? 'Коснитесь ямы — в неё опустят столб' : 'Сначала «2 · Ямы»: пробурите яму (на бетоне ленты — анкеры)'); return true; }
      this._post(P.r, P.i); return true;
    }
    if (L === 'rails') { this.drag = { L: 'rail' }; this._railMove(p, e); return true; }
    const N = this.near(p);
    if (!N) { this.toast('Коснитесь забора'); return true; }
    if (L === 'fill') this._fill(N.r);
    else if (L === 'gate') this._gate(N.r, N.s);
    return true;
  }
  trayDown(p, e) {
    if (this.L !== 'rails') { this.toast(this.status()); return false; }
    if (this.app.physJob?.fit) this.app.physJob.finish();
    if (this.app.physJob) return false;
    this.drag = { L: 'rail', tray: true };
    if (p) this._railMove(p, e);
    return true;
  }
  move(p, e) {
    const d = this.drag;
    if (!d) return;
    if (d.L === 'cord') {
      const last = d.trail.at(-1);
      if (Math.hypot(p.x - last[0], p.z - last[1]) < MM(80)) return;
      d.trail.push([p.x, p.z]);
      const pts = fenceLine(d.trail) || [d.trail[0], [p.x, p.z]], pegs = pegsFor(pts, this.step), len = legs({ pts }).reduce((a, g) => a + g.L, 0);
      this.view.setLiveFence({ v: 2, pts, g: this._groundOf(pts), pegs, H: this.H });
      this.app.ui?.showMeasure?.(EN() ? `String ${m1(len)} m, ${pegs.length} pegs every ${m1(this.step)} m — let go where it ends` : `Шнур ${m1(len)} м, ${pegs.length} колышков через ${m1(this.step)} м — отпустите, где он кончается`);
    } else if (d.L === 'peg') this._pegMove(p);
    else if (d.L === 'rail') this._railMove(p, e);
  }
  up() {
    const app = this.app, d = this.drag;
    if (this.drag && (this.drag.L === 'cord' || this.drag.L === 'rect')) this.app.sfx?.play?.('cord');
    this.drag = null;
    app.ui?.hideMeasure?.();
    if (!d) return;
    if (d.L === 'cord') {
      this.view.setLiveFence(null);
      const pts = snapFence(app.levels?.def, fenceLine(d.trail));
      if (!pts) { this.toast('Шнур короче метра — тяните длиннее'); return; }
      const rec = { type: 'fence', v: 2, pts, g: +this._groundOf(pts).toFixed(6), step: this.step, H: this.H, kind: this.kind, col: this.col, pegs: this._onPillars(pts, pegsFor(pts, this.step)), rails: [], filled: [], gates: [], done: {} };
      rec.pegs = this.withPillars(rec);
      this._save('fence-line', () => { this.sel = app.objects.add(rec).id; }); app.sfx?.play?.('stake'); if (app.levels?.job) this.cord = false;   // (a job's one line is pulled: next the finger moves its pegs)
      const len = legs({ pts }).reduce((a, g) => a + g.L, 0);
      this.toast(EN() ? `String ${m1(len)} m pulled, ${rec.pegs.length} pegs every ${m1(this.step)} m. Leave room for a gate: drag a peg along the string («Шнур» off). Next «2 · Holes»`
        : `Шнур ${m1(len)} м натянут, ${rec.pegs.length} колышков через ${m1(this.step)} м. Место под ворота — сдвиньте колышки вдоль шнура (выключите «Шнур»). Дальше «2 · Ямы»`);
      return;
    }
    if (d.L === 'peg') {
      const r = app.objects.get(d.id), q = r?.pegs[d.i];
      if (!q || Math.abs(q.s - d.s0) < 1) { app.journal.cancel(); return; }
      app.journal.commit(app.clock);
      const P = r.pegs, a = P[d.i - 1], b = P[d.i + 1];
      this.toast(EN() ? `Peg moved: bays ${m1(q.s - a.s)} m and ${m1(b.s - q.s)} m` : `Колышек сдвинут: пролёты ${m1(q.s - a.s)} м и ${m1(b.s - q.s)} м`);
      return;
    }
    if (d.L === 'rail') {
      if (d.lastP) d.P = this.plan(d.lastP);   // (the last move, skipped: where it was let go counts)
      this._ghost(null);
      if (!d.P) { if (!d.tray || d.moved) this.toast('Поднесите прожилину к столбам забора'); return; }
      if (d.P.why) { this.toast(d.P.why); return; }
      this._weld(d.P.r, d.P.q);
    }
  }
  interrupt() {
    const d = this.drag; this.drag = null;
    if (d?.L === 'cord') this.view.setLiveFence(null);
    if (d?.L === 'peg') this.app.journal.cancel();
    this._ghost(null); this.app.ui?.hideMeasure?.();
  }
  update() {}

  // ---- the pegs moved along the string; the spacing changed for a fence not dug yet ----
  _pegMove(p) {
    const app = this.app, d = this.drag, r = app.objects.get(d.id);
    if (!r) return;
    const P = r.pegs, [lb0, lb1] = legBounds(r, d.s0) || [0, 0], lo = Math.max(lb0, P[d.i - 1].s) + 300, hi = Math.min(lb1, P[d.i + 1].s) - 300;
    if (hi <= lo) return;
    const s = Math.round(Math.max(lo, Math.min(hi, sOf(r, p.x, p.z)[0])) / 10) * 10;
    if (s !== P[d.i].s) app.objects.update(r.id, { pegs: P.map((q, k) => (k === d.i ? { ...q, s } : q)) });
    const a = P[d.i - 1].s, b = P[d.i + 1].s;
    app.ui?.showMeasure?.(`← ${m1(s - a)} ${EN() ? 'm' : 'м'}  |  ${m1(b - s)} ${EN() ? 'm' : 'м'} →`);
  }
  setStep(v) {
    this.s.fenceStep = v;
    const r = this.rec;
    if (!r || r.pegs.some((q) => q.hole)) return;
    this._save('fence-step', () => this.app.objects.update(r.id, { step: this.step, pegs: pegsFor(r.pts, this.step) }));
  }

  // ---- a hole: the peg pulled out, the auger brought down, the hole bored (lifted twice to clear it),
  // the spoil thrown round, the auger lifted out ----
  _drill(r, i) {
    const app = this.app, t = app.terrain, q = r.pegs[i], [x, z, ux, uz] = pegXZ(r, q.s), G0 = t.inside(x, z) ? t.heightAt(x, z) : G0, R = MM(HOLE.r), deep = MM(HOLE.depth), key = 'F' + r.id;
    const A = earthAuger(); A.rotation.y = Math.atan2(-uz, ux) + Math.PI / 2; A.position.set(x, G0 + MM(700), z);
    const spoilV = Math.PI * (HOLE.r / 1000) ** 2 * HOLE.depth / 1000 / MODEL_SCALE ** 3;   // (model m³)
    app.journal.begin('fence-hole', {}, app.clock);
    let dug = 0, thrown = 0;
    const dig = (dep, seed) => { if (dep > dug + MM(20)) { dug = dep; t.scoop(x, z, R * 0.95, G0 - dug, G0, () => true, seed); } };
    const throwSpoil = (u) => {
      // (what the screw brings up is thrown round the hole, a ring of loose soil)
      const want = spoilV * u;
      while (thrown < want) {
        const v = spoilV / 60, a = Math.random() * Math.PI * 2, sp = 0.08 + Math.random() * 0.1;
        app.particles?.emit(new THREE.Vector3(x + Math.cos(a) * R, G0 + MM(60), z + Math.sin(a) * R), new THREE.Vector3(Math.cos(a) * sp, 0.12 + Math.random() * 0.1, Math.sin(a) * sp), v, MM(25 + Math.random() * 25), 0.3, 0, 0);
        thrown += v;
      }
    };
    const depthAt = (u) => { const base = deep * u, lift = (k) => Math.max(0, 1 - Math.abs(u - k) / 0.05) * deep * 0.6; return Math.max(0, base - lift(0.45) - lift(0.8)); };
    new FitJob(app, {
      parts: [A],
      steps: [
        [0.35, (u) => { if (u > 0.1) this.view.setAnim(key, { hidePeg: i }); }],   // (the peg pulled out)
        [0.7, (u) => { A.position.y = G0 + MM(700) * (1 - ease(u)); A.userData.screw.rotation.y = u * 4; app.sfx?.engine?.('fence-auger', 0.25); }],
        [2.6, (u) => {
          const dep = depthAt(u);
          A.position.y = G0 - dep; A.userData.screw.rotation.y += 0.55; A.position.x = x + (Math.random() - 0.5) * MM(4);
          dig(Math.max(dug, deep * u), i); throwSpoil(u);
          app.sfx?.engine?.('fence-auger', 0.7);
        }],
        [0.7, (u) => { A.position.y = G0 - deep * (1 - ease(u)) + MM(300) * ease(u); A.userData.screw.rotation.y += 0.2 * (1 - u); app.sfx?.engine?.('fence-auger', 0.3 * (1 - u)); }],
      ],
      onAbort: () => { app.journal.cancel(); this.view.setAnim(key, null); app.sfx?.engine?.('fence-auger', 0); },
      commit: () => {
        t.scoop(x, z, R * 0.95, G0 - deep, G0, () => true, i);
        app.particles?.flush?.();
        const cur = app.objects.get(r.id);
        app.objects.update(r.id, { pegs: cur.pegs.map((p, k) => (k === i ? { ...p, hole: 1, g: +G0.toFixed(6) } : p)) });
        app.journal.commit(app.clock);
        this.view.setAnim(key, null); app.sfx?.engine?.('fence-auger', 0);
        const left = cur.pegs.filter((p, k) => !p.hole && k !== i).length;
        this.toast(EN() ? `Hole Ø 200 bored 1 m deep${left ? ` — ${left} pegs left` : ' — all bored. Next «3 · Posts»'}` : `Яма Ø 200 глубиной 1 м пробурена${left ? ` — осталось колышков: ${left}` : ' — все ямы готовы. Дальше «3 · Столбы»'}`);
      },
    });
  }

  // ---- on concrete (the strip cast already): no hole — four holes for the anchors of the post's base plate ----
  _anchor(r, i) {
    const app = this.app, q = r.pegs[i], [x, z, ux, uz] = pegXZ(r, q.s), t = app.terrain, g = t.heightAt(x, z), yaw = Math.atan2(-uz, ux), key = 'F' + r.id, steps = [];
    for (const [ax, az] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const pt = new THREE.Vector3(x + (ax * Math.cos(yaw) + az * Math.sin(yaw)) * MM(70), g, z + (-ax * Math.sin(yaw) + az * Math.cos(yaw)) * MM(70));
      steps.push([0.4, (u) => { if (u > 0.05) this.view.setAnim(key, { hidePeg: i }); app.handTools.set('drill', pt.clone().add(new THREE.Vector3(0, MM(20) * (1 - Math.min(1, u * 4)) - MM(70) * Math.max(0, Math.min(1, (u - 0.25) / 0.6)), 0)), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), u * 90); app.sfx?.engine?.('fit-drill', u < 0.9 ? 0.18 : 0, 11); if (Math.random() < 0.3) app.particles?.emit(pt.clone().setY(g + MM(10)), new THREE.Vector3((Math.random() - 0.5) * 0.05, 0.05, (Math.random() - 0.5) * 0.05), 0, MM(4), 0, 0, 9); }]);
    }
    new FitJob(app, {
      parts: [], steps,
      onAbort: () => { this.view.setAnim(key, null); app.sfx?.engine?.('fit-drill', 0); },
      commit: () => {
        app.sfx?.engine?.('fit-drill', 0); this.view.setAnim(key, null);
        const cur = app.objects.get(r.id);
        this._save('fence-anchor', () => app.objects.update(r.id, { pegs: cur.pegs.map((p, k) => (k === i ? { ...p, hole: 'anchor', g: +g.toFixed(6) } : p)) }));
        this.toast(EN() ? 'Concrete here (the strip): four holes Ø 12 drilled for the anchors of the post\'s base plate. Next «3 · Posts»' : 'Здесь бетон ленты: под опорную пластину столба просверлены 4 отверстия Ø 12 под анкеры. Дальше «3 · Столбы»');
      },
    });
  }

  // ---- a post: carried over its hole, lowered in onto the gravel at the bottom, plumbed with the level ----
  _post(r, i) {
    // (a hole the strip's concrete has filled already: the post goes on top of it, on a plate with anchors)
    const app = this.app, t0 = app.terrain, q0 = r.pegs[i], [x0, z0] = pegXZ(r, q0.s), onConc = q0.hole !== 'anchor' && this.concAt(r, q0);
    const q = onConc ? { ...q0, hole: 'anchor', g: +t0.heightAt(x0, z0).toFixed(6) } : q0, post = { sh: this.postSh, a: this.postA, h: this.H }, G = postMesh(r, q, post), [x, z] = pegXZ(r, q.s);
    const lift = MM(post.h + 600);
    new FitJob(app, {
      parts: [G],
      steps: [
        [0.3, (u) => { G.position.y = lift; G.visible = u > 0; }],
        [1.0, (u) => { G.position.y = lift * (1 - ease(u)); G.rotation.z = 0.06 * (1 - u) * Math.sin(u * 9); }],
        [0.15, (u) => { G.position.y = MM(15) * Math.sin(u * Math.PI); G.rotation.z = 0; if (u >= 1) app.sfx?.play?.('pipe'); }],
        [0.6, (u) => app.handTools.set('level', new THREE.Vector3(x, gOf(r, q) + MM(900), z + MM(post.a / 2 + 4)), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), u)],
      ],
      commit: () => {
        const cur = app.objects.get(r.id);
        this._save('fence-post', () => app.objects.update(r.id, { pegs: cur.pegs.map((p, k) => (k === i ? { ...p, ...(onConc ? { hole: 'anchor', g: q.g } : {}), post } : p)) }));
        const name = post.sh === 'rd' ? `Ø ${post.a}` : `${post.a} × ${post.a}`, pipe = m1(post.h + HOLE.depth - 100);
        if (q.hole === 'anchor') this.toast(EN() ? `Post ${name}, ${m1(post.h)} m, on its base plate: the anchors driven and tightened, plumb — no concrete needed. Next «4 · Rails»` : `Столб ${name}, ${m1(post.h)} м, на опорной пластине: анкеры забиты и затянуты, по уровню — бетон не нужен. Дальше «4 · Прожилины»`);
        else this.toast(EN() ? `Post ${name}: ${m1(post.h)} m above the ground (a ${pipe} m pipe, ${m1(HOLE.depth - 100)} m of it in the hole), set plumb. Concrete it: «Concrete» → the hose or the bucket — or pour the strip foundation round it` : `Столб ${name}: ${m1(post.h)} м над землёй (труба ${pipe} м, ${m1(HOLE.depth - 100)} м в яме), выставлен по уровню. Забетонируйте: «Бетон» → шланг или ведро — или залейте ленту фундамента вокруг`);
      },
    });
  }

  // ---- a rail carried to the posts: from the post nearest its start to the farthest it reaches ----
  plan(p) {
    const N = this.near(p);
    if (!N) return null;
    const r = N.r, L = this.railL, sec = this.railSec, pegs = this.withPillars(r), sup = pegs.filter((q) => q.post || q.pillar);
    if (sup.length < 2) return { r, q: null, why: 'Нужны хотя бы два столба (стальных или кирпичных)' };
    // (the leg the finger is over: the rail stays in it — round a corner it is cut and welded again)
    const lb = legs(r).find((g) => N.s >= g.s0 - 1 && N.s <= g.s0 + g.L + 1) || legs(r)[0], inLeg = sup.filter((q) => q.s >= lb.s0 - 1 && q.s <= lb.s0 + lb.L + 1);
    if (inLeg.length < 2) return { r, q: null, why: 'На этой стороне забора меньше двух столбов' };
    const [lx, lz, ux, uz] = pegXZ(r, N.s), side0 = (r.rails || [])[0]?.side || 1, cr = (p.x - lx) * -uz + (p.z - lz) * ux;
    const side = Math.abs(cr) > MM(60) ? Math.sign(cr) : side0;
    let a, b, q;
    if (inLeg.some((x) => x.pillar)) {
      // brick pillars: a rail between two of them (or a pillar and a post) on the line, face to face, its ends
      // welded to the plates embedded in the masonry — the bay under the finger
      const A = [...inLeg].reverse().find((x) => x.s <= N.s + 1) || inLeg[0], B = inLeg.find((x) => x.s > A.s + 1) || null;
      if (!B) return { r, q: null, why: 'Нет второго столба по эту сторону' };
      a = A.s; b = B.s;
      const end = (x) => (x.pillar ? [x.pillar.w / 2, 'pillar'] : [x.post.a / 2, 'post']), [ha, ea] = end(A), [hb, eb] = end(B);
      q = { a, b, sec, side, inline: true, ha, hb, ea, eb };
    } else {
      // (from the post nearest the rail's start — the finger is at its middle — to the farthest post it
      // reaches; past the leg's last post: back from it)
      const want = N.s - L / 2, A = inLeg.reduce((x, y) => (Math.abs(y.s - want) < Math.abs(x.s - want) ? y : x));
      const fwd = inLeg.filter((x) => x.s > A.s + 1 && x.s <= A.s + L + 1), back = inLeg.filter((x) => x.s < A.s - 1 && x.s >= A.s - L - 1);
      a = fwd.length ? A.s : back.length ? back[0].s : A.s; b = fwd.length ? fwd.at(-1).s : A.s;
      if (b - a < 1) return { r, q: { a: A.s - 200, b: A.s + 200, y: 300, sec }, why: 'Прожилину кладут от столба к столбу — до соседнего столба дальше её длины' };
      q = { a, b, sec, side };
    }
    // (each peg in it: its post standing — concreted / anchored — or a pillar)
    const mid = pegs.filter((x) => x.s >= a - 1 && x.s <= b + 1);
    // (the rows over what is under the bay — the ground, or a strip foundation / masonry standing above it:
    // the lowest rail 250 over its top)
    const base = this.baseUnder(r, a, b), h = Math.min(...mid.map((x) => x.post?.h || x.pillar?.h || r.H)), rows = railRows(h - base).map((v) => Math.round(v + base)), taken = (y) => (r.rails || []).some((o) => Math.abs(o.y - y) < 5 && o.a < b - 1 && o.b > a + 1);
    const y = rows.find((v) => !taken(v));
    q.y = y ?? rows.at(-1);
    let why = null;
    if (mid.some((m) => !m.post && !m.pillar)) why = 'Между столбами пустая яма — сначала столб';
    else if (mid.some((m) => m.post && !this.fixed(r, m))) why = 'Столбы ещё не забетонированы — «Бетон» → шланг или ведро (или лента фундамента вокруг них)';
    else if (y == null) why = 'Здесь все ряды прожилин уже есть';
    else if (q.inline && (b - a) - q.ha - q.hb > L + 1) why = 'Между столбами шире длины прожилины';
    return { r, q, why, pegs };
  }
  _railMove(p, e) {
    const d = this.drag, now = performance.now();
    if (!p) return;
    d.moved = true;
    d.lastP = p;
    if (now - (d.t || 0) < 40) return;
    d.t = now;
    const P = this.plan(p);
    d.P = P;
    if (!P || !P.q) { this._ghost(null); this.app.ui?.showMeasure?.(P?.why || (EN() ? 'Bring the rail to the fence posts' : 'Поднесите прожилину к столбам забора')); return; }
    this._ghost(railMesh(P.r, P.q, !P.why));
    const len = P.q.b - P.q.a;
    this.app.ui?.showMeasure?.(P.why || (EN() ? `Rail ${RAIL_SECS[P.q.sec].name}, ${m1(len)} m at ${m1(P.q.y)} m — let go` : `Прожилина ${RAIL_SECS[P.q.sec].name}, ${m1(len)} м на высоте ${m1(P.q.y)} м — отпустите`));
    void e;
  }
  _ghost(o) {
    if (this.ghost) { this.app.scene.remove(this.ghost); this.ghost.geometry.dispose(); this.ghost = null; }
    if (o) { this.ghost = o; this.app.scene.add(o); }
  }
  // laid on the posts, then welded: at each post a bead along its top and its bottom edge, at the end of
  // the rail before it a bead round the butt — the arc, the sparks, the bead glowing orange and cooling
  _weld(r, q) {
    const app = this.app, R = railMesh(r, q, true, false), kit = welderKit(), beads = new THREE.Group(), sec = RAIL_SECS[q.sec], pa = postA(r);
    const y = r.g + MM(q.y), Y0 = R.position.y;
    const spots = [];
    let prev = null;
    if (q.inline) {
      // (between pillars: each end welded all round to its plate — a seam up each side of the pipe's butt)
      for (const [ex, ez] of railPlace(r, q).ends) for (const side of [1, -1]) {
        const [, , ux, uz] = pegXZ(r, q.a + 1), nx = -uz, nz = ux;
        spots.push({ pos: new THREE.Vector3(ex + nx * side * MM(sec.d / 2 + 2), y, ez + nz * side * MM(sec.d / 2 + 2)), len: sec.h, joint: true });
      }
    } else {
      for (const p of r.pegs) if (p.post && p.s >= q.a - 1 && p.s <= q.b + 1) for (const dy of [sec.h / 2, -sec.h / 2]) spots.push({ s: p.s, dy, len: Math.min(p.post.a, 60) * 0.8 });
      prev = (r.rails || []).find((o) => !o.inline && Math.abs(o.y - q.y) < 5 && (o.side || 1) === (q.side || 1) && (Math.abs(o.b - q.a) < 2 || Math.abs(o.a - q.b) < 2));
      if (prev) spots.push({ s: Math.abs(prev.b - q.a) < 2 ? q.a : q.b, dy: 0, len: sec.h, joint: true });
    }
    kit.visible = false;
    const hot = [], cool = (dt) => { for (const b of hot) b.material.emissiveIntensity = Math.max(0, b.material.emissiveIntensity - dt * 0.9); };
    let last = 0;
    const tick = (u, dur) => { const dt = Math.max(0, (u - last) * dur); last = u >= 1 ? 0 : u; return dt; };
    const steps = [[0.7, (u) => { R.position.y = Y0 + MM(400) * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('pipe'); }]];
    for (const sp of spots) {
      const [x, z, ux, uz] = pegXZ(r, sp.s ?? q.a + 1), nx = -uz * (q.side || 1), nz = ux * (q.side || 1), yaw = Math.atan2(-uz, ux);
      const pos = sp.pos || new THREE.Vector3(x + nx * MM(pa / 2 + (sp.joint ? sec.d : sec.d * 0.35)), y + MM(sp.dy), z + nz * MM(pa / 2 + (sp.joint ? sec.d : sec.d * 0.35)));
      const b = hotBead(MM(sp.len), 0); b.position.copy(pos); b.rotation.y = sp.joint ? yaw + Math.PI / 2 : yaw; if (sp.joint) b.rotation.z = Math.PI / 2; b.scale.set(0.001, 1, 1); beads.add(b);
      const dur = sp.joint ? 1.1 : 0.8;
      steps.push([dur, (u) => {
        const dt = tick(u, dur);
        kit.visible = u < 0.98;
        // (the electrode along the seam, held at 60° to it, the holder from outside and above)
        const along = sp.joint ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(ux, 0, uz), at = pos.clone().addScaledVector(along, MM(sp.len) * (u - 0.5));
        kit.position.copy(at); kit.rotation.set(0, yaw, 0); kit.userData.holder.rotation.set(-0.5, 0, 0.35);
        welderArc(kit, u < 0.95 ? 1 : 0, dt); app.sfx?.engine?.('welder', u < 0.95 ? 0.7 : 0);
        b.scale.x = Math.max(0.001, Math.min(1, u * 1.05)); b.visible = true;
        if (!hot.includes(b)) hot.push(b);
        cool(dt * 0.3);
        app.sfx?.engine?.('fit-drill', u < 0.95 ? 0.08 : 0, 2);
      }]);
    }
    steps.push([1.2, (u) => { const dt = tick(u, 1.2); kit.visible = false; welderArc(kit, 0, dt); cool(dt * 1.4); }]);
    new FitJob(app, {
      parts: [R, kit, beads], steps,
      onAbort: () => app.sfx?.engine?.('fit-drill', 0),
      commit: () => {
        app.sfx?.engine?.('fit-drill', 0);
        const cur = app.objects.get(r.id);
        this._save('fence-rail', () => app.objects.update(r.id, { rails: [...(cur.rails || []), q], pegs: this.withPillars(cur) }));
        this.toast(EN() ? `Rail ${sec.name}, ${m1(q.b - q.a)} m welded ${q.inline ? 'to the pillars\' embedded plates' : `to ${spots.filter((s) => !s.joint).length / 2} posts${prev ? ' and to the rail before it' : ''}`}` : `Прожилина ${sec.name}, ${m1(q.b - q.a)} м приварена ${q.inline ? 'к закладным пластинам столбов' : `к ${spots.filter((s) => !s.joint).length / 2} столбам${prev ? ' и к соседней прожилине' : ''}`}`);
      },
    });
  }

  // ---- the fill: the bays with rails on every row, not filled yet, bay by bay ----
  _fill(r) {
    const app = this.app, B = bays2(r).filter((b) => b.railed && !b.filled && b.gate < 0), kind = this.kind, col = this.col, key = 'F' + r.id;
    if (!B.length) { this.toast(bays2(r).some((b) => b.railed) ? 'Все пролёты с прожилинами уже заполнены' : 'Сначала «4 · Прожилины»: заполнение крепят к ним'); return; }
    if ((r.filled || []).length && (r.kind !== kind || r.col !== col)) { this.toast('У этого забора уже другое заполнение — выберите его в «5 · Наполнение»'); return; }
    const fresh = B.map((b) => b.mid), n = Math.max(1, B.reduce((a, b) => a + piecesIn(kind, r, b), 0));
    app.journal.begin('fence-fill', {}, app.clock);
    if (r.kind !== kind || r.col !== col) app.objects.update(r.id, { kind, col });
    this.view.setAnim(key, { fresh, fill: 0 });
    new FitJob(app, {
      parts: [],
      steps: [[Math.max(2.5, Math.min(14, n * (kind === 'mesh' || kind === 'chain' ? 0.45 : 0.06))), (u, job) => {
        const k = u * (n + 1);
        this.view.setAnim(key, { fresh, fill: u >= 1 ? 1e9 : k });
        if (Math.floor(k) !== job._k) { job._k = Math.floor(k); app.sfx?.play?.(kind === 'mesh' || kind === 'chain' ? 'wire' : kind === 'prof' ? 'sheet' : 'hammer_nail'); }
      }]],
      onAbort: () => { app.journal.cancel(); this.view.setAnim(key, null); },
      commit: () => {
        const cur = app.objects.get(r.id);
        app.objects.update(r.id, { filled: [...(cur.filled || []), ...fresh] });
        app.journal.commit(app.clock); this.view.setAnim(key, null);
        this.toast(EN() ? `${FENCE_KINDS[kind].name}: ${B.length} bays filled` : `${FENCE_KINDS[kind].name}: заполнено пролётов — ${B.length}`);
      },
    });
  }

  // ---- a gate / a wicket into a bay left without rails (its width: the bay's), or opened / closed ----
  // ---- «Удалить»: a part at a time, as it is taken down on a site — the gate / the wicket, then the
  // section (the fill of a bay), the rail, the post (with its concrete; the hole stays), the hole (the peg
  // back in); the string last, with the whole fence once nothing is left on it. `p` — the touched point
  removePart(r, p) {
    const app = this.app, [s] = sOf(r, p.x, p.z), y = Math.round((p.y - r.g) / S), pegs = r.pegs || [];
    const bay = bays2(r).find((q) => s >= q.a.s - 1 && s <= q.b.s + 1);
    const pi = pegs.findIndex((q) => Math.abs(q.s - s) < 180 && (q.post || q.hole) && !q.pillar);
    const railsAt = (a, b) => (r.rails || []).filter((q) => q.a < b - 1 && q.b > a + 1);
    const done = (label, patch, msg) => { this._save(label, () => app.objects.update(r.id, patch)); this.toast(msg); };
    // (a post or a hole touched)
    if (pi >= 0) {
      const q = pegs[pi], gate = (r.gates || []).some((g) => Math.abs(Math.abs(g.s - q.s) - g.w / 2) < 5), rails = railsAt(q.s - 1, q.s + 1).concat((r.rails || []).filter((o) => Math.abs(o.a - q.s) < 2 || Math.abs(o.b - q.s) < 2));
      if (q.post) {
        if (gate) { this.toast('На этом столбе висят ворота или калитка — сначала снимите их'); return; }
        if (rails.length) { this.toast('К столбу приварены прожилины — сначала срежьте их'); return; }
        done('fence-post-remove', { pegs: pegs.map((x, i) => (i === pi ? { s: x.s, hole: x.hole === 'anchor' ? undefined : x.hole } : x)) }, q.hole === 'anchor' ? 'Столб открутили с анкеров' : 'Столб выдернули вместе с бетоном — яма осталась');
        return;
      }
      done('fence-hole-remove', { pegs: pegs.map((x, i) => (i === pi ? { s: x.s } : x)) }, 'Яму засыпали — колышек снова на шнуре');
      return;
    }
    if (bay) {
      const gi = (r.gates || []).findIndex((g) => Math.abs(g.s - bay.mid) < 2);
      if (gi >= 0) { const T = GATES[r.gates[gi].type]; done('fence-gate-remove', { gates: r.gates.filter((_, i) => i !== gi) }, `${T.name}: ${T.gate ? 'сняты' : 'снята'} с петель`); return; }
      if (bay.filled) { done('fence-bay-remove', { filled: (r.filled || []).filter((m) => Math.abs(m - bay.mid) >= 2) }, 'Секцию сняли — прожилины остались'); return; }
      const rs = railsAt(bay.a.s, bay.b.s);
      if (rs.length) {
        const q = rs.reduce((b, o) => (Math.abs(o.y - y) < Math.abs(b.y - y) ? o : b));
        if ((r.filled || []).some((m) => m > q.a && m < q.b)) { this.toast('На этой прожилине держатся секции — сначала снимите их'); return; }
        app.sfx?.play?.('grinder', { vol: 0.7 });
        done('fence-rail-remove', { rails: r.rails.filter((o) => o !== q) }, `Прожилину срезали болгаркой (${m1(q.b - q.a)} м)`);
        return;
      }
    }
    // (only the string left — or a touch away from every part of it)
    if (pegs.some((q) => q.post || q.hole) || (r.rails || []).length || (r.gates || []).length) { this.toast('Коснитесь детали забора: калитки, ворот, секции, прожилины, столба или ямы'); return; }
    this._save('fence-remove', () => app.objects.remove(r.id)); this.toast('Шнур с колышками убрали — забора нет');
  }

  // the hinge side / the way it opens chosen: for the gates to come, and for the one last touched — it is
  // rehung so at once (its leaves taken off and hung on the other post / turned)
  setGateWay(patch) {
    const app = this.app; Object.assign(app.settings, patch); app.applySettings();
    const [id, gi] = this.lastGate || [], r = id != null ? app.objects.get(id) : null, q = r?.gates?.[gi];
    if (!q) { app.ui?.refresh(); return; }
    const next = { ...q, ...(patch.gateHinge ? { hinge: patch.gateHinge } : {}), ...(patch.gateSwing ? { swing: patch.gateSwing } : {}), open: false };
    this._save('gate-way', () => app.objects.update(r.id, { gates: r.gates.map((x, i) => (i === gi ? next : x)) }));
    this.toast(`${GATES[q.type].name}: ${next.hinge === 'R' ? 'петли справа' : 'петли слева'}, ${next.swing === 'back' ? 'открывается назад' : 'открывается вперёд'}`);
  }
  _gate(r, s) {
    const app = this.app, gates = r.gates || [], key = 'F' + r.id;
    const hit = gates.findIndex((q) => Math.abs(q.s - s) < q.w / 2);
    if (hit >= 0) {
      this.lastGate = [r.id, hit];
      const open = !gates[hit].open;
      this._save('gate-open', () => app.objects.update(r.id, { gates: gates.map((q, i) => (i === hit ? { ...q, open } : q)) }));
      app.sfx?.play?.(open ? 'gate_open' : 'gate_latch');
      this.toast(open ? `${GATES[gates[hit].type].name}: открыто` : `${GATES[gates[hit].type].name}: закрыто`);
      return;
    }
    const b = bays2(r).find((q) => s >= q.a.s && s <= q.b.s);
    if (!b) { this.toast('Коснитесь пролёта забора'); return; }
    const P2 = this.withPillars(r), A2 = P2[b.i - 1], B2 = P2[b.i], holds = (x) => x.pillar || this.fixed(r, x);
    if (!holds(A2) || !holds(B2)) { this.toast('Ворота вешают на стоящие столбы с обеих сторон пролёта: забетонированные, на анкерах или кирпичные'); return; }
    if (b.railed || (r.rails || []).some((q) => q.a < b.b.s - 1 && q.b > b.a.s + 1)) { this.toast('В этом пролёте прожилины — ворота и калитки ставят в пролёт без них (его оставляют при разметке)'); return; }
    const T = GATES[this.gateType], [lo, hi] = GATE_W[this.gateType];
    if (b.L < lo || b.L > hi) { this.toast(EN() ? `The bay is ${m1(b.L)} m: ${T.name} takes ${m1(lo)} … ${m1(hi)} m — move the pegs at the setting-out` : `Пролёт ${m1(b.L)} м: ${T.name.toLowerCase()} — от ${m1(lo)} до ${m1(hi)} м. Ширину задают колышками при разметке`); return; }
    const gi = gates.length, rec = { s: Math.round(b.mid), w: Math.round(b.L), type: this.gateType, open: false, hung: 1, hinge: this.app.settings.gateHinge === 'R' ? 'R' : 'L', swing: this.app.settings.gateSwing === 'back' ? 'back' : 'front' };
    this.lastGate = [r.id, gi];
    app.journal.begin('gate', {}, app.clock);
    app.objects.update(r.id, { gates: [...gates, rec] });
    new FitJob(app, {
      parts: [],
      steps: [[1.0, (u, job) => { this.view.setAnim(key, { gate: gi, gu: u, gopen: 0 }); if (u > 0.9 && !job._g) { job._g = 1; app.sfx?.play?.('gate_latch'); } }],
        [1.6, (u) => this.view.setAnim(key, { gate: gi, gu: 1, gopen: Math.sin(Math.PI * u) })]],
      onAbort: () => { app.journal.cancel(); this.view.setAnim(key, null); },
      commit: () => { app.journal.commit(app.clock); this.view.setAnim(key, null); this.toast(EN() ? `${T.name}, ${m1(b.L)} m: hung on the posts and tried. Tap it — open or close` : `${T.name}, ${m1(b.L)} м: ${T.gate ? 'навешены на столбы и опробованы' : 'навешена на столбы и опробована'}. Коснитесь — открыть или закрыть`); },
    });
  }

  status() {
    return {
      line: this.cord ? (EN() ? `Pull the string with your finger — a peg every ${m1(this.step)} m (the slider)` : `Тяните шнур пальцем — колышки через ${m1(this.step)} м (ползунок)`) : 'Двигайте колышки вдоль шнура — место под ворота и калитку; «Шнур» справа — новая разметка',
      holes: 'Коснитесь колышка — его вынут и пробурят яму',
      posts: 'Размер столба — в «Размерах», затем коснитесь ямы: столб опустят в неё. Бетон — «Бетон» → шланг или ведро',
      rails: 'Тяните прожилину из лотка справа к столбам — от столба до столба, её приварят',
      fill: `Коснитесь забора — «${FENCE_KINDS[this.kind].name}» в пролёты с прожилинами`,
      gate: `Коснитесь пролёта без прожилин — «${GATES[this.gateType].name}»; коснитесь ворот — открыть или закрыть`,
    }[this.L];
  }
}
// the pieces of the fill in a bay (for the length of the animation)
function piecesIn(kind, r, b) {
  const H = Math.min(b.a.post?.h || r.H, b.b.post?.h || r.H);
  return kind === 'slat' ? Math.floor((H - 50) / 150) : kind === 'louvre' ? Math.floor((H - 100) / 70) : kind === 'picket' ? Math.floor(b.L / 150) : kind === 'prof' ? Math.ceil(b.L / 1100) : 1;
}
void FENCE_COLS;
