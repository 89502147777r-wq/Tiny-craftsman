import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { Episode } from '../world/physics.js';
import { rodsOf, meshLocal, meshCentre, frogPose } from '../world/rebar.js';

// Laying reinforcement with real physics (steel, 7850 kg/m³), one journal entry:
//   bar   – one bar is let go a hand's height above where it should lie and comes to
//           rest on what is there: the ground, other bars, chairs
//   mesh  – a welded sheet, dropped as one piece
//   cage  – a slab cage is laid the way it is on site: chairs first, the bottom bars
//           one by one onto the chairs, the cross bars one by one onto them, frogs,
//           then the top mat bar by bar onto the frogs; tied as it goes
// Bars that are already there (other cages, bars, meshes), chairs and frogs are fixed
// supports. The final poses go into the record.
const S = MODEL_SCALE, M = (m) => m / S;
// (the owner: the whole cage in 2–3 s — every phase gets a fixed share of the time, the bars of a phase spread over it however many
// they are; films keep the old bar-by-bar tempo)
export const CAGE_T = { start: 0.1, mat: 0.4, gap: 0.1, frogs: 0.25, top: 0.25, kin: 0.25, settle: 0.15, cap: 0.15 };
const KIN_FILM = 0.35;
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _A = new THREE.Vector3(), _B = new THREE.Vector3();

export class RebarJob {
  constructor(app, rec, type, meta) {
    this.app = app;
    this.rec = rec;
    const t = app.terrain;
    this.pending = app.journal.begin(type, meta, app.clock);
    // the area: the new piece and a margin
    const mine = rodsOf(rec);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of mine) { x0 = Math.min(x0, b[0], b[3]); x1 = Math.max(x1, b[0], b[3]); z0 = Math.min(z0, b[2], b[5]); z1 = Math.max(z1, b[2], b[5]); }
    const pad = M(0.6);
    // a cage is laid bar by bar from a finger's height (60 Hz is enough); a bar or a sheet
    // is let go from higher: finer steps, or a thin fast bar would slip through
    this.ep = new Episode(t, x0 - pad, z0 - pad, x1 + pad, z1 + pad, 2, rec.type === 'cage' ? 60 : 120);
    this.ep.onLand = (b, v, at) => app.sfx?.play?.('rebar', { vol: Math.min(1, v / 2.5), at, gap: 0.09 });
    this.ep.maxV = 1;   // bars are lowered, not thrown
    // what is already there holds it up
    const near = (b) => Math.max(b[0], b[3]) > x0 - pad && Math.min(b[0], b[3]) < x1 + pad && Math.max(b[2], b[5]) > z0 - pad && Math.min(b[2], b[5]) < z1 + pad;
    for (const r of app.objects.all()) {
      if (!['bar', 'mesh', 'cage'].includes(r.type)) continue;
      for (const b of rodsOf(r)) if (near(b)) this.ep.staticCapsule(_A.set(b[0], b[1], b[2]), _B.set(b[3], b[4], b[5]), b[6] / 2);
      if (r.type === 'cage') this._supports(r.chairs, r.frogs, r);
    }
    this.pieces = [];   // { body, local: rods in the body frame, at: release time }
    this.quick = !app.filmMode && rec.type === 'cage';
    this.kinT = this.quick ? CAGE_T.kin : KIN_FILM;
    this.t = 0;
    this.done = false;
    if (rec.type === 'bar') this._bar();
    else if (rec.type === 'mesh') this._mesh();
    else this._cage();
    this.end = Math.max(...this.pieces.map((p) => p.at + (p.kin ? this.kinT : 0))) + (this.quick ? CAGE_T.settle : 0.6);
    app.sfx?.play?.('rebar');
    this._show();
  }

  get busy() { return !this.done; }

  // chairs (cylinders) and frogs (a block from the bottom mat up to the top mat)
  _supports(chairs, frogs, r) {
    const d = r.d || M(0.012);
    // a plastic chair: a post with a cradle on top — the bar lies in it between two lips
    // (across the bars along X, which are the ones laid on the chairs)
    for (const c of chairs) {
      this.ep.staticCylinder(_p.set(c[0], c[1], c[2]), M(0.02), c[3]);
      for (const sgn of [-1, 1]) this.ep.staticBox(_p.set(c[0], c[1] + c[3] + d * 0.3, c[2] + sgn * (d / 2 + M(0.01))), _q.identity(), M(0.015), d * 0.3, M(0.002));
    }
    for (const f of frogs || []) {
      // (where the frog really stands — its bridge's top exactly under the top mat's lower bars, so they lie where the record has them)
      const P = frogPose(r, f);
      if (!P || P.chair) continue;
      const y0 = P.y + d * 0.2, y1 = P.y + P.H;
      if (y1 <= y0) continue;
      this.ep.staticBox(_p.set(P.x, (y0 + y1) / 2, P.z), _q.setFromEuler(new THREE.Euler(0, P.yaw, 0)), M(0.125), (y1 - y0) / 2, d / 2);
    }
  }

  // one piece: rods in its own frame, centred at c (plot), released at time `at`
  // from `lift` above where it was meant to lie
  _piece(rods, c, at, lift) {
    // (the body appears when it is brought: nothing hangs in the air before)
    const pc = { body: null, rods, at, c, lift, extend: 0 };
    this.pieces.push(pc);
    return pc;
  }

  _bar() {
    const r = this.rec, c = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, (r.a[2] + r.b[2]) / 2];
    this._piece([[r.a[0] - c[0], r.a[1] - c[1], r.a[2] - c[2], r.b[0] - c[0], r.b[1] - c[1], r.b[2] - c[2], r.d]], c, 0.05, M(0.15));
  }

  _mesh() {
    this.meshPc = this._piece(meshLocal(this.rec), meshCentre(this.rec), 0.05, M(0.15));
  }

  _cage() {
    const r = this.rec;
    this.chairs = r.chairs; this.frogs = r.frogs; this.frogCage = r;
    this._supports(r.chairs, r.frogs, r);
    // the layers: lower bars (along X), cross bars on them; a second (top) mat if any
    const ys = [...new Set(r.bars.map((b) => +b[1].toFixed(6)))].sort((a, b) => a - b);
    const bottom = r.bars.filter((b) => b[1] <= ys[0] + r.d * 1.5);
    const top = r.bars.filter((b) => b[1] > ys[0] + r.d * 1.5);
    const Q = this.quick, C = CAGE_T;
    let at = Q ? C.start : 0.15;
    const single = (b, kin, step) => {
      const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
      const pc = this._piece([[b[0] - c[0], b[1] - c[1], b[2] - c[2], b[3] - c[0], b[4] - c[1], b[5] - c[2], b[6]]], c, at, kin ? M(0.15) : M(0.01));
      pc.bar = r.bars.indexOf(b);
      pc.extend = 1;   // the ends are tied in a real cage: the edge cross bar does not roll off a bar's end
      // (the top mat's bars: set down by hand where they go — on the frogs' bridges and each other, tied there; not dropped: a bar
      // between two frogs would sag through)
      if (kin) pc.kin = true;
      at += step ?? (kin ? 0.12 : 0.07);
    };
    // (a phase: its bars spread evenly over `dur` — in the game; one by one at the old tempo in films)
    const phase = (list, kin, dur) => { const st = Q ? dur / Math.max(1, list.length) : undefined; list.forEach((b) => single(b, kin, st)); };
    // along X first (they lie on the chairs), then the cross bars on them
    phase(bottom.filter((b) => Math.abs(b[3] - b[0]) >= Math.abs(b[5] - b[2])), false, C.mat);
    at += Q ? C.gap : 0.3;
    phase(bottom.filter((b) => Math.abs(b[3] - b[0]) < Math.abs(b[5] - b[2])), false, C.mat);
    if (top.length) {
      // (the owner: the frogs go in between the two mats — stood on the bottom one when it is laid, one after another;
      // they were there before the first bar. Shown from frogAt on, over frogDur; the top mat comes after the last)
      this.frogAt = at + (Q ? C.gap : 0.35); this.frogDur = Q ? C.frogs : Math.min(2.2, 0.25 + (r.frogs?.length || 0) * 0.03);
      at = this.frogAt + this.frogDur;
      // the top mat put together on the frogs bar by bar, as on site (a 10 × 10 mat of Ø12 is ~0,9 t — nobody lowers it whole):
      // its lower bars on the bridges, then the upper ones on them
      at += Q ? C.gap / 2 : 0.3;
      const tY = Math.min(...top.map((b) => b[1]));
      phase(top.filter((b) => Math.abs(b[1] - tY) < r.d * 0.5), true, C.top);
      at += Q ? C.gap / 2 : 0.3;
      phase(top.filter((b) => Math.abs(b[1] - tY) >= r.d * 0.5), true, C.top);
    }
    // (tied as it is laid: a crossing's wire appears once both its bars lie — bottom ones landed, top ones set down)
    this.tieAt = (r.ties || []).map((t) => {
      let a = 0, n = 0;
      for (const pc of this.pieces) {
        if (pc.bar === undefined) continue;
        const b = r.bars[pc.bar], dx = b[3] - b[0], dz = b[5] - b[2], L2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((t[0] - b[0]) * dx + (t[2] - b[2]) * dz) / L2));
        const ex = b[0] + dx * u - t[0], ez = b[2] + dz * u - t[2], ey = (b[1] + b[4]) / 2 - t[1];
        if (Math.hypot(ex, ez) < b[6] && Math.abs(ey) < b[6] * 1.6) { a = Math.max(a, pc.at + (pc.kin ? this.kinT : 0.08)); n++; }
      }
      return n ? a : Infinity;
    });
  }

  update(dt) {
    if (this.done) return;
    if (this.app.journal.pending !== this.pending) { this._dispose(); return; }
    this.ep.step(dt, (time) => {
      for (const pc of this.pieces) if (!pc.body && !pc.kin && time >= pc.at) pc.body = this.ep.rods(pc.rods, _p.set(pc.c[0], pc.c[1] + pc.lift, pc.c[2]), _q.identity(), { extend: pc.extend });
    });
    this.t = this.ep.time;
    this._show();
    if (this.t > this.end && this.pieces.every((pc) => pc.body || pc.kin) && (this.ep.still() || this.t > this.end + (this.quick ? CAGE_T.cap : 3))) this._commit();
  }

  // the rods of every piece where physics has it now
  _world(pc) {
    if (pc.kin) {
      // (set down by hand: from `lift` above to its place over kinT, eased; not there before `at`)
      if (this.t < pc.at) return [];
      const u = Math.min(1, (this.t - pc.at) / this.kinT), up = pc.lift * (1 - u * u * (3 - 2 * u));
      return pc.rods.map((b) => [b[0] + pc.c[0], b[1] + pc.c[1] + up, b[2] + pc.c[2], b[3] + pc.c[0], b[4] + pc.c[1] + up, b[5] + pc.c[2], b[6]].map((x, i) => (i < 6 ? +x.toFixed(5) : x)));
    }
    if (!pc.body) return [];
    this.ep.pose(pc.body, _p, _q);
    return pc.rods.map((b) => {
      _A.set(b[0], b[1], b[2]).applyQuaternion(_q).add(_p); _B.set(b[3], b[4], b[5]).applyQuaternion(_q).add(_p);
      return [+_A.x.toFixed(5), +_A.y.toFixed(5), +_A.z.toFixed(5), +_B.x.toFixed(5), +_B.y.toFixed(5), +_B.z.toFixed(5), b[6]];
    });
  }

  _show() {
    const v = this.app.rebarView;
    // (the frogs: none till the bottom mat lies, then one by one — each set down with a clink)
    const F = this.frogs || [], nF = this.frogAt == null ? F.length : Math.max(0, Math.min(F.length, Math.ceil(F.length * (this.t - this.frogAt) / this.frogDur)));
    if (nF > (this._nF || 0)) { this._nF = nF; this.app.sfx?.play?.('rebar', { vol: 0.35, gap: 0.08 }); }
    this.nFrogs = nF;
    const ties = this.tieAt ? this.rec.ties.filter((t, i) => this.t >= this.tieAt[i]) : null;
    if (ties && ties.length > (this._nT || 0) + 20) { this._nT = ties.length; this.app.sfx?.play?.('wire', { vol: 0.35, gap: 0.12 }); }
    v.live = { rods: this.pieces.flatMap((pc) => this._world(pc)), chairs: this.chairs || [], frogs: nF === F.length ? F : F.slice(0, nF), frogCage: this.frogCage, ties, frogsTied: this.t >= this.end - CAGE_T.settle };
    v.dirty = true;
  }

  _commit() {
    const app = this.app, r = { ...this.rec };
    if (r.type === 'bar') {
      const [b] = this._world(this.pieces[0]);
      r.a = b.slice(0, 3); r.b = b.slice(3, 6);
    } else if (r.type === 'mesh') {
      this.ep.pose(this.meshPc.body, _p, _q);
      r.p = _p.toArray().map((x) => +x.toFixed(5)); r.q = _q.toArray().map((x) => +x.toFixed(6));
    } else {
      r.bars = r.bars.map((b) => b.slice());
      for (const pc of this.pieces) {
        const w = this._world(pc);
        if (pc.bar !== undefined) r.bars[pc.bar] = w[0];
        if (pc.top) pc.top.forEach((k, j) => { r.bars[k] = w[j]; });
      }
    }
    app.objects.add(r);
    app.journal.commit(app.clock);
    this._dispose();
    app.ui?.refresh();
  }

  _dispose() {
    this.done = true;
    this.ep?.dispose(); this.ep = null;
    this.app.rebarView.live = null;
    this.app.rebarView.dirty = true;
    if (this.app.physJob === this) this.app.physJob = null;
  }

  finish() { for (let i = 0; i < 3600 && !this.done; i++) this.update(1 / 10); }

  // (how long it takes: from the first bar to the record — tests)
  get length() { return this.end; }

  abort() {
    if (this.done) return false;
    this.app.journal.cancel();
    this._dispose();
    return true;
  }
}
