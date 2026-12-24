import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { Episode } from '../world/physics.js';
import { rodsOf, meshLocal, meshCentre, frogPose, trimFloor } from '../world/rebar.js';

// Laying reinforcement with real physics (steel, 7850 kg/m³), one journal entry:
//   bar   – one bar is let go a hand's height above where it should lie and comes to
//           rest on what is there: the ground, other bars, chairs
//   mesh  – a welded sheet, dropped as one piece
//   cage  – a slab cage is laid the way it is on site: chairs first, the bottom bars
//           one by one onto the chairs, the cross bars one by one onto them, frogs,
//           then the top mat bar by bar onto the frogs; tied as it goes
// Bars that are already there (other cages, bars, meshes), chairs and frogs are fixed
// supports. The final poses go into the record.
const S = MODEL_SCALE, M = (m) => m / S, MM = (mm) => mm / 1000 / S;
// (the owner: the whole cage in 2–3 s — every phase gets a fixed share of the time, the bars of a phase spread over it however many
// they are; films keep the old bar-by-bar tempo)
// (the realist, 355: everything comes moving ≥ 3 frames — the bottom bars dropped 70 mm (0,12 s), the top ones lowered 70 mm with
// gravity's ease and a 1 mm bounce, ≤ 20 in the air; the ties go as a front from the corner by the camera; the frogs set down 45 mm,
// their feet tied as they stand, the bridge when the top bar lies on it; the U-bars slid on from outside last; the sound in bursts)
export const CAGE_T = { start: 0.1, mat: 0.38, gap: 0.1, frogs: 0.25, top: 0.27, kin: 0.1, drop: 0.07, settle: 0.06, cap: 0.15,
  strip: { u: 0.3, long: 0.15, close: 0.2, closeDrop: 0.035, front: 0.12 }, chairLead: 0.1, chairDrop: 0.04, chairFall: 0.09,
  front: [0.35, 0.25], frogDrop: 0.045, frogFall: 0.07, ubars: 0.2, ubarSlide: 0.08, ubarIn: 0.06, bounce: 0.04 };
const KIN_FILM = 0.35;
// a strip cage (the realist, 359): chairs 0,1 s before their section; the sections over 0,3 s, each let down 100 mm whole, its far end 0,03 s
// after its near one; a pause; the L- / U-bars 70 mm in 0,25 s (bottom, then top); the spares slid along in ≤ 0,15 s (one after another
// ≤ 0,03 s apart, all within 0,15 s); the laps' ties as a front over 0,15 s — ~1,4 s
export const STRIP_T = { lead: 0.1, sec: 0.3, drop: 0.1, tilt: 0.03, pause: 0.08, lapDrop: 0.07, lap: 0.25, slide: 0.15, slideAll: 0.15, front: 0.15 };
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _A = new THREE.Vector3(), _B = new THREE.Vector3();

export class RebarJob {
  constructor(app, rec, type, meta) {
    this.app = app;
    this.rec = rec;
    const t = app.terrain;
    this.pending = app.journal.begin(type, meta, app.clock);
    // (a strip cage: its trench's floor trimmed level first — the chairs all one height, the cover the same all along)
    trimFloor(app, rec, meta?.outlineId != null ? app.objects.get(meta.outlineId) : null);
    // the area: the new piece and a margin
    const mine = rodsOf(rec);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of mine) { x0 = Math.min(x0, b[0], b[3]); x1 = Math.max(x1, b[0], b[3]); z0 = Math.min(z0, b[2], b[5]); z1 = Math.max(z1, b[2], b[5]); }
    const pad = M(0.6);
    // a cage is laid bar by bar from a finger's height (60 Hz is enough); a bar or a sheet
    // is let go from higher: finer steps, or a thin fast bar would slip through
    this.ep = new Episode(t, x0 - pad, z0 - pad, x1 + pad, z1 + pad, 2, rec.type === 'cage' ? 60 : 120);
    this.quick = !app.filmMode && rec.type === 'cage';
    // (quick: the clink in bursts by the clock — _sound; a body's own landing is too slow to be heard at a 70 mm drop)
    if (!this.quick) this.ep.onLand = (b, v, at) => app.sfx?.play?.('rebar', { vol: Math.min(1, v / 2.5), at, gap: 0.09 });
    this.ep.maxV = 1;   // bars are lowered, not thrown
    // what is already there holds it up
    const near = (b) => Math.max(b[0], b[3]) > x0 - pad && Math.min(b[0], b[3]) < x1 + pad && Math.max(b[2], b[5]) > z0 - pad && Math.min(b[2], b[5]) < z1 + pad;
    for (const r of app.objects.all()) {
      if (!['bar', 'mesh', 'cage'].includes(r.type)) continue;
      for (const b of rodsOf(r)) if (near(b)) this.ep.staticCapsule(_A.set(b[0], b[1], b[2]), _B.set(b[3], b[4], b[5]), b[6] / 2);
      if (r.type === 'cage') this._supports(r.chairs, r.frogs, r);
    }
    this.pieces = [];   // { body, local: rods in the body frame, at: release time }
    this.kinT = this.quick ? CAGE_T.kin : KIN_FILM;
    this.t = 0;
    this.done = false;
    if (rec.type === 'bar') this._bar();
    else if (rec.type === 'mesh') this._mesh();
    else this._cage();
    this.end = Math.max(...this.pieces.map((p) => p.at + (p.kin ? p.kt ?? this.kinT : 0)), ...(this.tieAt || []).filter(Number.isFinite), this.uEnd || 0) + (this.quick ? CAGE_T.settle : 0.6);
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
    // (quick: every phase from the edge nearest the camera — the first move seen close)
    const cx = (r.bars.reduce((a, b) => a + b[0] + b[3], 0)) / (2 * r.bars.length), cz = (r.bars.reduce((a, b) => a + b[2] + b[5], 0)) / (2 * r.bars.length);
    const cam = this.app.camera?.position, sx = cam && cam.x < cx ? 1 : -1, sz = cam && cam.z < cz ? 1 : -1;
    this.from = { cx, cz, sx, sz };
    if (r.v === 2 && r.bents?.length) { this._strip2(r); return; }
    const near = (list, along) => (Q ? list.slice().sort((a, b) => (along ? sz * ((a[2] + a[5]) - (b[2] + b[5])) : sx * ((a[0] + a[3]) - (b[0] + b[3])))) : list);
    let at = Q ? C.start : 0.15;
    const single = (b, kin, step) => {
      const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
      const pc = this._piece([[b[0] - c[0], b[1] - c[1], b[2] - c[2], b[3] - c[0], b[4] - c[1], b[5] - c[2], b[6]]], c, at, Q ? M(C.drop) : kin ? M(0.15) : M(0.01));
      pc.bar = r.bars.indexOf(b);
      pc.extend = 1;   // the ends are tied in a real cage: the edge cross bar does not roll off a bar's end
      // (the top mat's bars: set down by hand where they go — on the frogs' bridges and each other, tied there; not dropped: a bar
      // between two frogs would sag through)
      if (kin) pc.kin = true;
      // (quick: the bottom bars too let fall by hand's drop, 70 mm in 0,12 s, onto the chairs and each other — physics dropped the bars that
      // have no chair under them off to the ground, up to 3 m off the plan)
      if (Q && !kin) { pc.kin = true; pc.kt = Math.sqrt(2 * C.drop / 9.81); }
      at += step ?? (kin ? 0.12 : 0.07);
    };
    // (a phase: its bars spread evenly over `dur` — in the game; one by one at the old tempo in films)
    const phase = (list, kin, dur) => { const st = Q ? dur / Math.max(1, list.length) : undefined; list.forEach((b) => single(b, kin, st)); };
    // along X first (they lie on the chairs), then the cross bars on them
    if (Q && r.bars.some((b) => Math.abs(b[4] - b[1]) > r.d)) { this._strip(r, near, at); this._ties(r); return; }
    const alongX = (b) => Math.abs(b[3] - b[0]) >= Math.abs(b[5] - b[2]);
    this.bursts = [];   // [t0, t1, vol] — the clink while a phase lands
    const burst = (t0, vol, tail = 0.12) => this.bursts.push([t0, at + tail, vol]);
    if (Q) at = 0.02 + C.chairLead;
    let t0 = at; phase(near(bottom.filter(alongX), true), false, C.mat); burst(t0 + 0.12, 0.62);
    if (Q) {
      // (the chairs under each bar along X let down just before it, from the edge by the camera)
      const xs = this.pieces.filter((pc) => alongX(r.bars[pc.bar]));
      this.chairT = r.chairs.map((ch) => { let best = Infinity, tt = C.start; for (const pc of xs) { const d2 = Math.abs(r.bars[pc.bar][2] - ch[2]); if (d2 < best) { best = d2; tt = pc.at; } } return Math.max(0.02, tt - C.chairLead); });
    }
    at += Q ? C.gap : 0.3;
    t0 = at; phase(near(bottom.filter((b) => !alongX(b)), false), false, C.mat); burst(t0 + 0.12, 0.48);
    if (top.length) {
      // (the owner: the frogs go in between the two mats — stood on the bottom one when it is laid, one after another;
      // they were there before the first bar. Shown from frogAt on, over frogDur; the top mat comes after the last)
      this.frogAt = at + (Q ? C.gap : 0.35); this.frogDur = Q ? C.frogs : Math.min(2.2, 0.25 + (r.frogs?.length || 0) * 0.03);
      at = this.frogAt + this.frogDur;
      // the top mat put together on the frogs bar by bar, as on site (a 10 × 10 mat of Ø12 is ~0,9 t — nobody lowers it whole):
      // its lower bars on the bridges, then the upper ones on them
      at += Q ? C.gap / 2 : 0.3;
      const tY = Math.min(...top.map((b) => b[1])), lowTop = top.filter((b) => Math.abs(b[1] - tY) < r.d * 0.5);
      this.bursts.push([this.frogAt, this.frogAt + this.frogDur + C.frogFall, 0.3]);
      t0 = at; phase(near(lowTop, alongX(lowTop[0])), true, C.top); burst(t0 + this.kinT, 0.4, this.kinT);
      at += Q ? 0.03 : 0.3;
      const hiTop = top.filter((b) => Math.abs(b[1] - tY) >= r.d * 0.5);
      t0 = at; phase(near(hiTop, alongX(hiTop[0] || lowTop[0])), true, C.top); burst(t0 + this.kinT, 0.4, this.kinT);
      if (Q) {
        // the frogs: in front order, each set down over frogFall; its feet tied as it stands, its bridge once the top bar over it lies
        const key = (x, z) => sx * (x - cx) + sz * (z - cz);   // (the corner by the camera first)
        const P = (r.frogs || []).map((f) => frogPose(r, f));
        const ord = P.map((p, i) => [p ? key(p.x, p.z) : 0, i]).sort((a, b) => a[0] - b[0]);
        this.frogT = new Array(P.length);
        ord.forEach(([, i], k) => { this.frogT[i] = this.frogAt + this.frogDur * k / Math.max(1, P.length); });
        const lowPcs = this.pieces.filter((pc) => pc.kin && !pc.kt && Math.abs(r.bars[pc.bar][1] - tY) < r.d * 0.5);
        this.bridgeT = P.map((p) => {
          if (!p || p.chair) return 0;
          let best = Infinity, tt = Infinity;
          for (const pc of lowPcs) { const b = r.bars[pc.bar], dx = b[3] - b[0], dz = b[5] - b[2], L = Math.hypot(dx, dz) || 1, dd = Math.abs((p.x - b[0]) * dz - (p.z - b[2]) * dx) / L; if (dd < best) { best = dd; tt = pc.at + this.kinT + C.bounce; } }
          return tt + 0.05;
        });
      }
    }
    // the U-bars at the free edges, last: slid on from outside, round the edges from the near corner
    if (Q && r.ubars?.length) {
      const key = (u) => sx * (u[0] - cx) + sz * (u[2] - cz);
      const ord = r.ubars.map((u, i) => [key(u), i]).sort((a, b) => a[0] - b[0]);
      const u0 = Math.max(at - C.top * 0.3, 0); this.uT = new Array(r.ubars.length);
      ord.forEach(([, i], k) => { this.uT[i] = u0 + C.ubars * k / ord.length; });
      this.uEnd = u0 + C.ubars + C.ubarSlide;
      this.bursts.push([u0, this.uEnd, 0.35]);
    }
    this._ties(r);
  }

  // (tied as it is laid: a crossing's wire appears once both its bars lie — bottom ones landed, top ones set down)
  _ties(r) {
    const Q = this.quick, C = CAGE_T, { cx, cz } = this.from;
    this._half = Math.max(...r.bars.map((b) => Math.max(Math.abs(b[0] - cx) + Math.abs(b[2] - cz), Math.abs(b[3] - cx) + Math.abs(b[5] - cz))), 1e-6);
    this._yMid = (Math.min(...r.bars.map((b) => b[1])) + Math.max(...r.bars.map((b) => b[1]))) / 2;
    this.tieAt = (r.ties || []).map((t) => {
      let a = 0, n = 0;
      for (const pc of this.pieces) {
        if (pc.bar === undefined) continue;
        const b = r.bars[pc.bar], dx = b[3] - b[0], dz = b[5] - b[2], L2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((t[0] - b[0]) * dx + (t[2] - b[2]) * dz) / L2));
        const ex = b[0] + dx * u - t[0], ez = b[2] + dz * u - t[2], ey = (b[1] + b[4]) / 2 - t[1];
        if (Math.hypot(ex, ez) < b[6] && Math.abs(ey) < b[6] * 1.6) { a = Math.max(a, pc.at + (pc.kin ? (pc.kt ?? this.kinT) + (Q ? C.bounce : 0) : 0.08)); n++; }
      }
      if (!n) return Infinity;
      if (!Q) return a;
      // (a front across the mesh from the near corner — the tiers go row after row; not a flash along a whole bar)
      const f = Math.max(0, Math.min(1, (this.from.sx * (t[0] - this.from.cx) + this.from.sz * (t[2] - this.from.cz) + this._half) / (2 * this._half)));
      return a + 0.05 + f * (this.stripFront ?? C.front[t[1] > this._yMid ? 1 : 0]);   // (f 0 by the camera: the tiers follow the layers from there)
    });
  }

  // a strip cage (quick), as tied in a trench (the realist): the chairs, then the stirrups open (U: the bottom bar and the two legs
  // together) one after another from the end by the camera, each let down 70 mm; the long bars into the U's corners, bottom then top;
  // the closing top bars one by one over them (35 mm); the ties after them
  _strip(r, near, t0) {
    const C = CAGE_T, S = C.strip; this.stripFront = S.front;
    const ds = Math.min(...r.bars.map((b) => b[6])), isS = (b) => Math.abs(b[6] - ds) < 1e-9 && r.d - ds > 1e-9, up = (b) => Math.abs(b[4] - b[1]) > ds;
    const sb = r.bars.filter(isS), yb = Math.min(...sb.map((b) => Math.min(b[1], b[4]))), tol = M(0.001);
    // (the stirrups by what they are: a bottom bar, its legs at its ends, its top bar over it — grouped by their centre, not by count)
    const groups = sb.filter((b) => !up(b) && Math.abs(b[1] - yb) < tol).map((b) => ({ bot: b, c: [(b[0] + b[3]) / 2, (b[2] + b[5]) / 2], legs: [], top: null }));
    const at2 = (b, x, z) => Math.hypot(b[0] - x, b[2] - z) < tol;
    for (const b of sb) {
      if (up(b)) { const g = groups.find((g) => at2(b, g.bot[0], g.bot[2]) || at2(b, g.bot[3], g.bot[5])); if (g) g.legs.push(b); }
      else if (Math.abs(b[1] - yb) >= tol) { const c = [(b[0] + b[3]) / 2, (b[2] + b[5]) / 2], g = groups.find((g) => Math.hypot(g.c[0] - c[0], g.c[1] - c[1]) < tol); if (g) g.top = b; }
    }
    const long = r.bars.filter((b) => !isS(b));
    const { cx, cz, sx, sz } = this.from, key = (g) => sx * (g.c[0] - cx) + sz * (g.c[1] - cz);
    groups.sort((a, b) => key(a) - key(b));
    const fall = (h) => Math.sqrt(2 * h / 9.81);
    const put = (b, when, h) => {
      const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
      const pc = this._piece([[b[0] - c[0], b[1] - c[1], b[2] - c[2], b[3] - c[0], b[4] - c[1], b[5] - c[2], b[6]]], c, when, M(h));
      pc.bar = r.bars.indexOf(b); pc.kin = true; pc.kt = fall(h); return pc;
    };
    let at = 0.02 + C.chairLead; void t0;
    const gT = groups.map((g, k) => at + S.u * k / Math.max(1, groups.length));
    groups.forEach((g, k) => { for (const b of [g.bot, ...g.legs]) put(b, gT[k], C.drop); });
    // (the chairs: each let down just before its stirrup)
    this.chairT = r.chairs.map((ch) => { let best = Infinity, tt = at; groups.forEach((g, k) => { const d2 = Math.hypot(g.c[0] - ch[0], g.c[1] - ch[2]); if (d2 < best) { best = d2; tt = gT[k]; } }); return Math.max(0.02, tt - C.chairLead); });
    this.bursts = [[at + 0.12, at + S.u + 0.12, 0.5]];
    at += S.u + C.gap;
    const lo = long.filter((b) => b[1] < (yb + Math.max(...long.map((q) => q[1]))) / 2), hi = long.filter((b) => !lo.includes(b));
    // (a long bar going round a corner is one bent bar — its pieces end to end let down together, not one through the other)
    const chains = (list) => { const out = [], left = new Set(list), end = (a, b) => [[0, 0], [0, 3], [3, 0], [3, 3]].some(([u, w]) => Math.hypot(a[u] - b[w], a[u + 1] - b[w + 1], a[u + 2] - b[w + 2]) < tol);
      for (const b of list) { if (!left.has(b)) continue; left.delete(b); const ch = [b]; for (let grew = true; grew;) { grew = false; for (const q of left) if (ch.some((c) => end(c, q))) { ch.push(q); left.delete(q); grew = true; } } out.push(ch); } return out; };
    const lay = (list) => { const ch = chains(list); ch.forEach((c, k) => { for (const b of c) put(b, at + S.long * k / Math.max(1, ch.length), C.drop); }); at += S.long; };
    lay(near(lo, true)); lay(near(hi, true)); this.bursts.push([at - 2 * S.long + 0.12, at + 0.12, 0.45]);
    const tops = groups.filter((g) => g.top);
    tops.forEach((g, k) => put(g.top, at + S.close * k / Math.max(1, tops.length), S.closeDrop)); this.bursts.push([at + 0.08, at + S.close + 0.08, 0.4]);
  }

  // A strip cage as tied on site (the realist, 359): its sections, tied on trestles, let down whole one after another from the end by the
  // camera (100 mm, by gravity, the near end first — held by hand), each just after its chairs; the L- and U-bars into the runs without
  // stirrups, bottom ones then top; the spare stirrups slid along over the laps (eased out); the laps' and spares' ties as a front.
  // Nothing in physics: every piece where the plan has it, offset while it comes. ~1,4 s in the game, films ×2,5.
  _strip2(r) {
    const C = STRIP_T, sc = this.quick ? 1 : 2.5, { cx, cz, sx, sz } = this.from, key = (x, z) => sx * (x - cx) + sz * (z - cz);
    const G = r.grp || {}, nSec = 1 + Math.max(-1, ...(G.bars || []));
    const cBar = (b) => [(b[0] + b[3]) / 2, (b[2] + b[5]) / 2], cBent = (b) => [b.o[0], b.o[2]];
    // the sections by their nearest end: from the camera's end
    const kOf = Array.from({ length: nSec }, () => [Infinity, -Infinity]);
    const grow = (k, x, z) => { if (k < 0 || k >= nSec) return; const v = key(x, z); kOf[k][0] = Math.min(kOf[k][0], v); kOf[k][1] = Math.max(kOf[k][1], v); };
    r.bars.forEach((b, i) => { grow(G.bars[i], b[0], b[2]); grow(G.bars[i], b[3], b[5]); });
    const ord = kOf.map((q, k) => [q[0], k]).sort((a, b) => a[0] - b[0]), rank = new Array(nSec);
    ord.forEach(([, k], i) => { rank[k] = i; });
    const t0 = 0.02 + C.lead * sc, fall = Math.sqrt(2 * C.drop / 9.81) * sc;
    this.secT = Array.from({ length: nSec }, (_, k) => t0 + C.sec * sc * rank[k] / Math.max(1, nSec));
    // (a section is one rigid thing, held by hand: its far end 0,03 s behind its near one — each point's height between the two ends'
    // by where it is along it, ≤ 1°; startOf — when the point first moves)
    // (along the section's own run — not the camera's diagonal: a stirrup's two legs at one height)
    const ax = Array.from({ length: nSec }, () => null);
    r.bars.forEach((b, i) => { const k = G.bars[i], L = Math.hypot(b[3] - b[0], b[5] - b[2]); if (k >= 0 && (!ax[k] || L > ax[k].L)) ax[k] = { L, D: [(b[3] - b[0]) / L, (b[5] - b[2]) / L] }; });
    r.bars.forEach((b, i) => { const A = ax[G.bars[i]]; if (!A) return; for (const [x, z] of [[b[0], b[2]], [b[3], b[5]]]) { const p = x * A.D[0] + z * A.D[1]; if (A.lo == null || p < A.lo) { A.lo = p; A.loK = key(x, z); } if (A.hi == null || p > A.hi) { A.hi = p; A.hiK = key(x, z); } } });
    this.fOf = (k, x, z) => { const A = ax[k]; if (!A || !(A.hi > A.lo)) return 0; const f = (x * A.D[0] + z * A.D[1] - A.lo) / (A.hi - A.lo); return Math.max(0, Math.min(1, A.loK <= A.hiK ? f : 1 - f)); };
    const startOf = (k) => this.secT[k];
    const tS = t0 + C.sec * sc + fall + C.tilt * sc + C.pause * sc, lapFall = Math.sqrt(2 * C.lapDrop / 9.81) * sc;
    // the L- and U-bars (bents -1 / -2) and nothing else lapping — the bottom ones, then the top ones, each from the camera's end
    const lapList = (g) => r.bents.map((b, i) => [b, i]).filter(([b]) => b.g === g).sort((a, b) => key(...cBent(a[0])) - key(...cBent(b[0])));
    this.bentT = r.bents.map((b) => (b.g >= 0 ? startOf(b.g) : 0));
    for (const [g, w0] of [[-1, 0], [-2, C.lap * sc / 2]]) { const L = lapList(g); L.forEach(([, i], j) => { this.bentT[i] = tS + w0 + (C.lap * sc / 2 - lapFall) * j / Math.max(1, L.length); }); }
    // the spares slid along once the L- and U-bars lie: one after another from the camera's end
    const tSp = tS + C.lap * sc, sp = r.bents.map((b, i) => [b, i]).filter(([b]) => b.sl).sort((a, b) => (a[0].kind === 'U' ? 0 : 1) - (b[0].kind === 'U' ? 0 : 1) || key(...cBent(a[0])) - key(...cBent(b[0])));   // (the U-bars first, under the other strip's bars; the stirrups over them after)
    const spStep = Math.min(0.03, C.slideAll / Math.max(1, sp.length)) * sc;
    this.slideT = new Array(r.bents.length).fill(0);
    sp.forEach(([, i], j) => { this.slideT[i] = tSp + spStep * j; });
    const tT = tSp + spStep * sp.length + C.slide * sc + 0.03 * sc;
    void cBar;
    this.chairT = r.chairs.map((c, i) => startOf(G.chairs[i]) - C.lead * sc);
    // (a spare's wheels clipped on once it is slid)
    this.starT = (r.stars || []).map((st, i) => (G.stars[i] >= 0 ? startOf(G.stars[i]) : tT - 0.03 * sc));
    // the ties: a section's with it, landed; the laps' and the spares' as a front across the cage from the camera's end
    const all = r.ties.map((t) => key(t[0], t[2])), lo = Math.min(...all), hi = Math.max(...all);
    this.tieAt2 = r.ties.map((t, i) => { const g = G.ties[i]; return g >= 0 ? startOf(g) + C.tilt * sc + fall : tT + C.front * sc * (hi > lo ? (all[i] - lo) / (hi - lo) : 0); });
    this.fall2 = fall; this.lapFall = lapFall; this.sc = sc; this.tilt2 = C.tilt * sc;
    this.bursts = [[t0 + fall * 0.8, t0 + C.sec * sc + fall, 0.5], [tS + lapFall, tSp + lapFall, 0.45], [tSp + C.slide * sc * 0.6, tT, 0.3]];
    this.uEnd = tT + C.front * sc + 0.02;
    this.s2 = true; this.frogs = []; this.chairs = r.chairs;
  }

  // (where a piece let down is now: `h` above its place, by gravity, a 1 mm bounce)
  _down(ts, h, kt) {
    const tt = this.t - ts;
    if (tt < 0) return null;
    const u = Math.min(1, tt / kt), tb = tt - kt;
    return u < 1 ? h * (1 - u * u) : tb < CAGE_T.bounce ? M(0.001) * Math.sin(Math.PI * tb / CAGE_T.bounce) : 0;
  }

  _show2() {
    const r = this.rec, C = STRIP_T, v = this.app.rebarView, sc = this.sc, drop = M(C.drop), lapDrop = M(C.lapDrop);
    const G = r.grp || {}, rods = [];
    // (a point of section k at (x, z): its height between its near end's and its far end's — the section rigid, tilted ≤ 1°)
    const secDy = (k, x, z) => {
      const t0 = this.secT[k], n = this._down(t0, drop, this.fall2);
      if (n == null) return null;
      const f = this._down(t0 + this.tilt2, drop, this.fall2) ?? drop;
      return n + (f - n) * this.fOf(k, x, z);
    };
    r.bars.forEach((b, i) => { const k = G.bars[i], ya = secDy(k, b[0], b[2]); if (ya == null) return; const yb = secDy(k, b[3], b[5]); rods.push([b[0], b[1] + ya, b[2], b[3], b[4] + yb, b[5], b[6]]); });
    const bents = [];
    r.bents.forEach((b, i) => {
      let ox = 0, oz = 0;
      if (b.sl) { const u = Math.max(0, Math.min(1, (this.t - this.slideT[i]) / (C.slide * sc))), k = 1 - (1 - u) * (1 - u); ox = -b.sl[0] * (1 - k); oz = -b.sl[1] * (1 - k); }
      // (a spare comes down with its section where it hangs: its height there)
      const lap = b.g < 0, dy = lap ? this._down(this.bentT[i], lapDrop, this.lapFall) : secDy(b.g, b.o[0] + ox, b.o[2] + oz);
      if (dy == null) return;
      bents.push([b, [ox, dy, oz]]);
    });
    const chairs = r.chairs.flatMap((ch, i) => { const tt = this.t - this.chairT[i]; if (tt < 0) return []; const u = Math.min(1, tt / (CAGE_T.chairFall * sc)); return [[ch[0], ch[1] + M(CAGE_T.chairDrop) * (1 - u * u), ch[2], ch[3]]]; });
    const stars = (r.stars || []).flatMap((st, i) => { const g = G.stars?.[i] ?? 0, dy = g >= 0 ? secDy(g, st[0], st[2]) : this.t >= this.starT[i] ? 0 : null; return dy == null ? [] : [[st[0], st[1] + dy, st[2], ...st.slice(3)]]; });
    const ties = [], gT = r.grp?.ties || [];
    let nLap = 0;
    r.ties.forEach((t, i) => { if (this.t >= this.tieAt2[i]) { ties.push(t); if ((gT[i] ?? 0) < 0) nLap++; } });
    if (this.quick) this._sound(nLap);
    else if (rods.length > (this._nR || 0)) this.app.sfx?.play?.('rebar', { vol: 0.4, gap: 0.12 });
    this._nR = rods.length;
    v.live = { rods, chairs, frogs: [], frogCage: r, ties, bents, stars };
    v.dirty = true;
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
      const kt = pc.kt ?? this.kinT, u = Math.min(1, (this.t - pc.at) / kt), tb = this.t - pc.at - kt;
      // (quick: let fall as by gravity — it meets the frogs at speed and bounces 1 mm; films: eased down)
      const up = this.quick ? (u < 1 ? pc.lift * (1 - u * u) : tb < CAGE_T.bounce ? M(0.001) * Math.sin(Math.PI * tb / CAGE_T.bounce) : 0) : pc.lift * (1 - u * u * (3 - 2 * u));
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
    if (this.s2) { this._show2(); return; }
    const v = this.app.rebarView, C = CAGE_T;
    // (the frogs: none till the bottom mat lies, then one by one — each set down with a clink)
    const F = this.frogs || [];
    let frogs = F, frogLift = null, frogTie = null;
    if (this.frogT) {
      frogs = []; frogLift = []; frogTie = [];
      F.forEach((f, i) => {
        const tt = this.t - this.frogT[i]; if (tt < 0) return;
        const u = Math.min(1, tt / C.frogFall);
        frogs.push(f); frogLift.push(M(C.frogDrop) * (1 - u * u)); frogTie.push(this.t >= this.bridgeT[i] ? true : tt >= C.frogFall + 0.05 ? 'feet' : false);
      });
    } else if (this.frogAt != null) frogs = F.slice(0, Math.max(0, Math.min(F.length, Math.ceil(F.length * (this.t - this.frogAt) / this.frogDur))));
    const nF = frogs.length;
    if (!this.quick && nF > (this._nF || 0)) this.app.sfx?.play?.('rebar', { vol: 0.35, gap: 0.08 });
    this._nF = nF; this.nFrogs = nF;
    const ties = this.tieAt ? this.rec.ties.filter((t, i) => this.t >= this.tieAt[i]) : null;
    // the U-bars: slid on from outside over ubarSlide
    let ubars = null;
    if (this.uT) {
      ubars = [];
      this.rec.ubars.forEach((b, i) => { const tt = this.t - this.uT[i]; if (tt < 0) return; const k = 1 - Math.min(1, tt / C.ubarSlide), o = M(C.ubarIn) * k * (2 - k); ubars.push([b[0] - b[3] * o, b[1], b[2] - b[4] * o, ...b.slice(3)]); });
    }
    if (this.quick) this._sound(ties ? ties.length : 0);
    // (the chairs: each let down 40 mm just before the bar over it — none there before; the realist)
    const chairs = this.chairT ? (this.chairs || []).flatMap((ch, i) => { const tt = this.t - this.chairT[i]; if (tt < 0) return []; const u = Math.min(1, tt / CAGE_T.chairFall); return [[ch[0], ch[1] + M(CAGE_T.chairDrop) * (1 - u * u), ch[2], ch[3]]]; }) : this.chairs || [];
    v.live = { rods: this.pieces.flatMap((pc) => this._world(pc)), chairs, frogs, frogLift, frogTie, frogCage: this.frogCage, ties, ubars,
      frogsTied: this.frogT ? undefined : this.t >= this.end - CAGE_T.settle };
    v.dirty = true;
  }

  // (quick: the clink in bursts by the clock — 7–9 a second, at the bar that has just come down; the wire's twist as the ties go)
  _sound(nT) {
    const sfx = this.app.sfx; if (!sfx?.play) return;
    const b = this.bursts?.find(([a, z]) => this.t >= a && this.t <= z);
    if (b && this.t >= (this._clink ?? 0)) {
      this._clink = this.t + 0.11 + Math.random() * 0.03;
      let pc = null; for (const q of this.pieces) if (q.at + (q.kin ? q.kt ?? this.kinT : 0.12) <= this.t && (!pc || q.at > pc.at)) pc = q;
      sfx.play('rebar', { vol: b[2], at: pc ? _p.set(pc.c[0], pc.c[1], pc.c[2]) : undefined, gap: 0.08 });
    }
    if (nT > (this._nT || 0) && this.t >= (this._twist ?? 0)) { this._twist = this.t + 0.17; this._nT = nT; sfx.play('wire', { vol: 0.3, gap: 0.12, rate: 0.85 + Math.random() * 0.3 }); }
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
        // (quick: a bottom bar dropped 70 mm lies where it was put — set straight by hand before it is tied, if physics left it within
        // 3 mm; the ties, frogs and chairs are where the plan has them)
        if (pc.bar !== undefined) r.bars[pc.bar] = this.quick && !pc.kin && Math.max(...w[0].slice(0, 6).map((x, i) => Math.abs(x - this.rec.bars[pc.bar][i]))) <= M(0.003) ? this.rec.bars[pc.bar].slice() : w[0];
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
