import { stairNums, stairProfile, stairPoint, stairClip } from '../world/stair.js';
import * as THREE from 'three';
import { lumpAt, lumpThick, leverOff, edgeNear } from '../world/lumps.js';
import { PUMP, MODEL_SCALE, CONCRETE } from '../config.js';
import { Channel } from './uPour.js';
import { BeltChannel, beltContains } from './belt.js';
import { isSlab } from './slab.js';
import { houseOutside } from './pitchedTool.js';
import { boxOf } from './freeBrick.js';
import { BlindChannel } from './blindPour.js';
import { BLIND, layerSet } from '../world/blind.js';
import { BIT, dab } from '../world/bitumen.js';
import { LANG } from '../i18n/i18n.js';
import { isV2, pegXZ, HOLE, HOLE_R, gOf, pourSpot } from '../world/fence2.js';
import { COL_SECS, secOf, colTop, colBot, axisAt, fillOf, formOn, cageOn, castDone } from '../world/columns.js';

// the concrete cast in place on the walls: a run of U-blocks or a ring beam (or a column's formwork)
const makeChannel = (app, t) => (t.type === 'fpost' ? new PostChannel(app, t) : t.type === 'column' ? new ColumnChannel(app, t) : t.type === 'stair' ? new StairChannel(app, t) : t.type === 'belt' ? new BeltChannel(app, t) : t.type === 'blind' ? new BlindChannel(app, t) : new Channel(app, t));
const topOf = (t) => (t.type === 'fpost' ? t.g + MM_(150) : t.type === 'column' ? colTop(t) : t.type === 'belt' ? t.top + t.H : t.type === 'blind' ? t.g + BLIND.top / 1000 / MODEL_SCALE : t.p[1] + t.s[1] / 2);

const MM_ = (v) => v / 1000 / MODEL_SCALE;
// The hole round a fence post (fence2.js) as a channel: one sample, the level of the concrete in it
// (mm from its bottom) rising by the litres poured (the hole Ø 200 less the post); full — level with
// the ground, a collar sloped off round the post. The target: { type: 'fpost', id (the fence), i (its
// peg), g (the ground) }.
class PostChannel {
  constructor(app, t) {
    const r = app.objects.get(t.id), q = r.pegs[t.i], a = (q.post?.a || 60) / 1000;
    this.app = app; this.t = t;
    this.area = Math.PI * (HOLE_R / 1000) ** 2 - (q.post?.sh === 'rd' ? Math.PI * a * a / 4 : a * a);   // m² (the hole as bored, less the post)
    this.cap = HOLE.depth;
    this.h = [(q.fill || 0) * this.cap]; this.h0 = this.h[0];
  }
  has(t) { return t?.type === 'fpost' && t.id === this.t.id && t.i === this.t.i; }
  at() { return 0; }
  get full() { return this.h[0] >= this.cap - 2.5; }
  pour(i, l) { this.h[0] = Math.min(this.cap, this.h[0] + l / this.area); }
  step() { return 0; }
  show() { this.app.gardenView.setAnim('F' + this.t.id, { pour: { i: this.t.i, f: this.h[0] / this.cap } }); }
  // (into the gap between the post and the hole's wall, on the side the camera looks from)
  point() { const r = this.app.objects.get(this.t.id), q = r.pegs[this.t.i], [x, z] = pourSpot(r, q, this.app.camera.position); return new THREE.Vector3(x, this.t.g - MM_(HOLE.depth - this.h[0]), z); }
  write(app) {
    app.gardenView.setAnim('F' + this.t.id, null);
    const hose = app.concreteTools?.hose; if (hose && hose.ch === this) hose._colPour = true;
    if (this.h[0] <= this.h0 + 0.5) return;
    const r = app.objects.get(this.t.id), q = r.pegs[this.t.i], full = this.full, f = full ? 1 : +(this.h[0] / this.cap).toFixed(4);
    app.objects.update(r.id, { pegs: r.pegs.map((p, k) => (k === this.t.i ? { ...p, fill: f, ...(p.pourT == null ? { pourT: +app.clock.toFixed(3) } : {}) } : p)) });
    if (full) {
      // (the hole closed: the ground round the collar made good)
      const [x, z] = pegXZ(r, q.s), R = MM_(HOLE_R + 60);
      app.terrain.levelTo((wx, wz) => Math.hypot(wx - x, wz - z) < R, gOf(r, q), [x - R, z - R, x + R, z + R]);
      const left = r.pegs.filter((p, k) => p.post && !(p.fill >= 1) && k !== this.t.i).length;
      app.ui?.toast(LANG === 'en' ? `The post is concreted${left ? ` — ${left} more to do` : ' — all of them. Next «4 · Rails» (Fence)'}` : `Столб забетонирован${left ? ` — осталось ещё ${left}` : ' — все. Дальше «4 · Прожилины» (Забор)'}`);
    } else app.ui?.toast(LANG === 'en' ? `The hole is ${Math.round(f * 100)} % full — pour on` : `Яма залита на ${Math.round(f * 100)} % — лейте дальше`);
  }
}

// The formwork of a column / a pile (columns.js) as a channel: one sample, the level of the
// concrete in it (mm from the bottom of the hole / the foot) rising by the litres poured in; it
// keeps level whatever comes in (no flow along it). Written into the record: fill (0…1), the time
// of the first concrete; full — cast (stage 3).
export function columnLanding(r, level) {
  const top = colTop(r), [x, z] = axisAt(r, top), t = Math.hypot(r.tilt[0], r.tilt[1]), R = secOf(r).a / 2 / 1000 / MODEL_SCALE * 0.9;
  const yHit = t > 1e-6 ? top - R / t : -Infinity;
  return new THREE.Vector3(x, Math.min(top, Math.max(level, yHit)), z);
}
class ColumnChannel {
  constructor(app, r) {
    const sec = secOf(r), a = sec.a / 1000;
    this.r = r; this.app = app;
    this.area = sec.round ? Math.PI * a * a / 4 : a * a;   // m²
    this.cap = (colTop(r) - colBot(r)) * MODEL_SCALE * 1000;   // mm
    this.h = [fillOf(r) * this.cap];
    this.h0 = this.h[0];
  }
  has(t) { return t?.id === this.r.id; }
  at() { return 0; }
  get full() { return this.h[0] >= this.cap - 2.5; }
  pour(i, l) { this.h[0] = Math.min(this.cap, this.h[0] + l / this.area); }
  step() { return 0; }
  show(view) { view.columns.live.set(this.r.id, { fill: this.h[0] / this.cap, t: this.r.pourT ?? this.t0 ?? (this.t0 = this.app.clock) }); }
  // where the stream lands: straight down from the middle of the opening at the top — on the concrete,
  // or (a leaning column, its level far down) on the inner face of its low side, where the vertical
  // from the opening leaves the section; from there the concrete runs down inside
  point() { return columnLanding(this.r, colBot(this.r) + this.h[0] / 1000 / MODEL_SCALE); }
  write(app) {
    app.wallView.columns.live.delete(this.r.id);
    const hose = app.concreteTools?.hose; if (hose && hose.ch === this) hose._colPour = true;
    if (this.h[0] <= this.h0 + 0.5) return;
    const full = this.full, f = full ? 1 : this.h[0] / this.cap;
    app.objects.update(this.r.id, { fill: +Math.min(1, f).toFixed(4), ...(this.r.pourT == null ? { pourT: +app.clock.toFixed(3) } : {}), ...(full ? { stage: 3, fill: 1 } : {}) });
    if (!full) app.ui?.toast(LANG === 'en' ? `In the column: ${Math.round(f * 100)} % — pour on` : `В колонне ${Math.round(f * 100)} % — лейте дальше`);
    if (full) app.ui?.toast(secOf(this.r).pile ? 'Свая залита до отметки — верх по уровню, выпуски по оси. Бетон набирает прочность, потом «Распалубка» (Фундамент → Колонны и сваи)' : 'Колонна залита до отметки среза — верх ровный, выпуски по оси. Бетон набирает прочность, потом «Распалубка» (Фундамент → Колонны и сваи)');
  }
}
// a cast stair's formwork (stair.js): filled from the bottom step up — its level found from the volume poured
export class StairChannel {
  constructor(app, r) {
    this.r = r; this.app = app;
    const N = stairNums(r), P = stairProfile(r), area = (Q) => { let a = 0; for (let i = 0; i < Q.length; i++) { const p = Q[i], q = Q[(i + 1) % Q.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
    // (the volume (litres) under each level, 60 levels: the level from the volume by interpolation)
    this.H = N.H; this.tab = []; for (let k = 0; k <= 60; k++) { const y = N.H * k / 60; this.tab.push(area(k === 60 ? P : stairClip(P, y, N)) * N.w / 1e6); }
    this.cap = this.tab[60]; this.v = this.volAt(r.fill || 0); this.v0 = this.v;
  }
  volAt(f) { const x = Math.max(0, Math.min(60, f * 60)), i = Math.min(59, Math.floor(x)); return this.tab[i] + (this.tab[i + 1] - this.tab[i]) * (x - i); }
  fillOf(v) { let i = 0; while (i < 59 && this.tab[i + 1] < v) i++; const d = this.tab[i + 1] - this.tab[i]; return (i + (d > 0 ? (v - this.tab[i]) / d : 0)) / 60; }
  has(t) { return t?.id === this.r.id; }
  at() { return 0; }
  get full() { return this.v >= this.cap - 1; }
  room() { return !this.full; }
  pour(i, l) { this.v = Math.min(this.cap, this.v + l); }
  step() { return 0; }
  show(view) { view.stairs?.live.set(this.r.id, { fill: this.full ? 1 : this.fillOf(this.v), t: this.r.pourT ?? this.t0 ?? (this.t0 = this.app.clock) }); }
  // where the stream lands: on the step the concrete has reached, at its middle
  point() { const N = stairNums(this.r), f = this.fillOf(this.v), y = N.H * f, k = Math.min(N.n - 2, Math.floor(y / N.h)); return stairPoint(this.r, k * N.g + N.g * 0.5, Math.max(y, k * N.h + 5), 0); }
  write(app) {
    app.wallView.stairs?.live.delete(this.r.id);
    if (this.v <= this.v0 + 0.5) return;
    const full = this.full, f = full ? 1 : this.fillOf(this.v);
    app.objects.update(this.r.id, { fill: +Math.min(1, f).toFixed(4), ...(this.r.pourT == null ? { pourT: +app.clock.toFixed(3) } : {}) });
    app.ui?.toast(full ? (LANG === 'en' ? 'The flight is cast to the top: vibrated step by step, the treads trowelled. It cures 7 days under film; the riser boards come off in 1–2 days, the deck at 70–80 % — «Strike»' : 'Марш залит доверху: провибрирован по ступеням, проступи затёрты. Уход 7 суток под плёнкой; подступенки — через 1–2 суток, днище — при 70–80 % прочности: «Распалубка»')
      : (LANG === 'en' ? `In the flight: ${Math.round(f * 100)} % — pour on, from the bottom up` : `В марше ${Math.round(f * 100)} % — лейте дальше, снизу вверх`));
  }
}
const _ray = new THREE.Raycaster();

// Concrete work, as on a real slab:
//   hose     – hold a finger: the pump hose pours where the finger is
//   screed   – drag the rule over the concrete: it rides on the formwork tops
//              and pushes the excess ahead
//   vibro    – hold the poker in the concrete: it settles flat around it
//   trowel   – drag over fresh concrete: a closed, smooth surface
// Each press / stroke is one journal entry; the concrete is let to come to rest
// before it is committed (it keeps creeping while fresh).
const real = (m3) => m3 / MODEL_SCALE ** 3;

class ConcreteTool {
  constructor(app, kind) {
    this.app = app;
    this.kind = kind;
    this.state = 'idle';
    this.p = new THREE.Vector3();
    this.dir = new THREE.Vector2(0, 1);
  }

  get busy() { return this.state !== 'idle'; }
  get gear() { return this.app.concreteGear; }

  begin(type, meta, p) {
    const app = this.app;
    app.journal.begin(type, meta, app.clock);
    this.p.copy(p);
    this.last = p.clone();
    this.started = false; this._drainT = null;
    this.state = 'work';
  }

  // the stroke direction (smoothed), from the finger's motion
  steer(p) {
    const d = new THREE.Vector2(p.x - this.last.x, p.z - this.last.z), len = d.length();
    if (len < this.app.terrain.cell * 0.6) return 0;
    d.divideScalar(len);
    this.dir.copy(this.started ? this.dir.clone().lerp(d, 0.35).normalize() : d);
    this.started = true;
    return len;
  }

  // the concrete in the channel of U-blocks (uPour.js) instead of the ground: when the
  // finger is on a U-block the vibrator, the rule and the trowel work it there
  _uAt(e, cols = false) {
    const app = this.app, v = app.wallView;
    // (a film names it by its record's id; a finger's pointer event has a target too — the canvas: that one is no record — the owner,
    // 2026-11-24: the hose and the bucket found no formwork on the phone, a test's bare {clientX, clientY} did)
    const film = e && e.hit && (typeof e.target === 'number' || typeof e.target === 'string');
    if (film) { const r = app.objects.get(e.target); if (r) { this._uHit = e.hit.clone(); return r; } return null; }   // (a film names what is under the hose: its screen is not the phone's)
    if (!e || !v || e.clientX === undefined) return null;
    _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    if (cols) { const f = this._postAt(); if (f) return f; }
    const hit = _ray.intersectObjects([...(v.stairs ? [v.stairs.group] : []), v.ublocks, ...v.ucut.children, v.fill, v.wood, v.beltBoards, ...v.slabForm.decks.children, v.blocks, v.bricks, v.cinders, v.lintels, v.blinds, ...(cols && v.columns ? [v.columns.group] : [])], true)[0];
    // (a ring beam's / a lintel's formwork by its open top: the ray through it, between its boards and clamps, met the deck, the floor
    // under it or nothing it knows — the owner, 2026-11-24: «шланг не видит опалубку»; the first formwork top it crosses on its way)
    { let best = null, bt = hit ? hit.distance + 0.002 : Infinity;
      for (const b of app.objects.all('belt')) {
        if (b.stripped || b.kind || isSlab(b) || !(b.H > 0)) continue;   // (ring beams and lintels: a pool's, a slab's — their own ways)
        const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(b.top + b.H)), q = _ray.ray.intersectPlane(pl, new THREE.Vector3()); if (!q) continue;
        const d = q.distanceTo(_ray.ray.origin); if (d < bt && beltContains(b, q.x, q.z)) { bt = d; best = [b, q]; }
      }
      if (best && (!hit || (() => { const id = v.ownerOf(hit), r = id && app.objects.get(id); return r?.type !== 'belt' && r?.type !== 'column'; })())) { this._uHit = best[1]; return best[0]; } }
    if (!hit) {
      // (a pool's bottom slab: nothing but the bars over its lean concrete — its plane)
      for (const b of app.objects.all('belt')) {
        if (b.kind !== 'pool' || b.part !== 'floor' || b.stripped) continue;
        const q = _ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(b.top + b.H * 0.5)), new THREE.Vector3());
        if (q && beltContains(b, q.x, q.z)) { this._uHit = q; return b; }
      }
      return null;
    }
    this._uHit = hit.point;
    const id = v.ownerOf(hit), r = id && app.objects.get(id);
    if (r?.type === 'column') {
      // the formwork of a column: once its cage is in, until it is full
      const why = castDone(r) ? ((r.stage ?? 0) >= 4 ? 'Колонна уже готова' : 'Колонна уже залита доверху') : !formOn(r) ? 'Сначала опалубка (Фундамент → Колонны и сваи)' : !cageOn(r) ? 'Сначала каркас в опалубку (Фундамент → Колонны и сваи → Каркас)' : null;
      if (why) { if (!this._bSaid) { this._bSaid = true; app.ui?.toast(why); } return null; }
      const [x, z] = axisAt(r, colTop(r)); this._uHit = new THREE.Vector3(x, colTop(r), z);
      return r;
    }
    if (r?.type === 'belt') return r;
    // a cast stair's formwork: once its cage is in, until it is full; the stream on the step the concrete has reached
    if (r?.type === 'stair') {
      const why = r.kind === 'ready' ? 'Готовую лестницу не заливают' : (r.fill || 0) >= 0.999 ? 'Марш уже залит' : !r.form || r.stripped ? 'Сначала опалубка марша' : !r.cage ? 'Сначала каркас марша («Лестница → Каркас»)' : null;
      if (why) { if (!this._bSaid) { this._bSaid = true; app.ui?.toast(why); } return null; }
      return r;
    }
    // the blind area: once its gravel is down (under the mesh) and it is not paved
    if (r?.type === 'blind') {
      if (!layerSet(r, 'grav').size) { if (!this._bSaid) { this._bSaid = true; app.ui?.toast('Отмостка: бетон — по щебню и сетке, сначала их'); } return null; }
      if (r.finKind === 'tile') { if (!this._bSaid) { this._bSaid = true; app.ui?.toast('Здесь отмостка из плитки — бетон не нужен'); } return null; }
      return r;
    }
    if (r?.kind === 'ublock') return r;
    // (between the boards of a ring beam: on the masonry under it)
    return app.objects.all('belt').find((b) => beltContains(b, hit.point.x, hit.point.z) && hit.point.y > b.top - 0.002 && hit.point.y < b.top + b.H + 0.004) || null;
  }
  // a fence post's hole under the ray (the post itself: its axis within reach of the ray), for the hose
  // and the bucket: { type: 'fpost', id, i, g }
  _postAt() {
    const app = this.app, ray = _ray.ray, a = new THREE.Vector3(), b = new THREE.Vector3(), pr = new THREE.Vector3(), ps = new THREE.Vector3();
    let best = null, bd = Infinity;
    for (const r of app.objects.all('fence')) {
      if (!isV2(r)) continue;
      r.pegs.forEach((q, i) => {
        if (!q.hole || q.hole === 'anchor') return;   // (a post on anchors: no concrete)
        const [x, z] = pegXZ(r, q.s), g = gOf(r, q), top = g + (q.post ? MM_(q.post.h) : MM_(100));
        a.set(x, g - MM_(200), z); b.set(x, top, z);
        const d2 = ray.distanceSqToSegment(a, b, pr, ps), d = Math.sqrt(Math.max(0, d2)),   // (dead on: a rounding below 0 — its root NaN missed the post)
          reach = MM_(Math.max(160, (q.post?.a || 60)));
        if (d < reach && pr.distanceTo(ray.origin) < bd) { bd = pr.distanceTo(ray.origin); best = { r, q, i, x, z }; }
      });
    }
    if (!best) return null;
    const { r, q, i, x, z } = best;
    const tc = app.terrain, cast = tc.inside(x, z) && tc.conc[tc.index(x, z)] > 1e-6;   // (the strip foundation poured round it)
    const why = !q.post ? 'Сначала столб в яму («Забор» → «3 · Столбы»)' : q.fill >= 1 || cast ? 'Этот столб уже забетонирован' : null;
    if (why) { if (!this._bSaid) { this._bSaid = true; app.ui?.toast(why); } return null; }
    const [px, pz] = pourSpot(r, q, app.camera.position);   // (the hose / the bucket over the gap, not over the post)
    this._uHit = new THREE.Vector3(px, gOf(r, q), pz);
    return { type: 'fpost', id: r.id, i, g: gOf(r, q) };
  }
  _uBegin(e, type) {
    const u = this._uAt(e);
    if (!u) return false;
    if (!(u.fill > 0.05)) { this.app.ui?.toast(u.type === 'blind' ? 'В отмостке ещё нет бетона — сначала залейте (ведро или шланг)' : u.type === 'belt' ? 'В опалубке пояса ещё нет бетона — сначала залейте (ведро или шланг)' : 'В лотке U-блоков ещё нет бетона — сначала залейте (Бетон → Ведро)'); return true; }
    const t0 = u.wetT ?? u.pourT ?? u.castT;   // (from the last fresh concrete)
    if (u.set || (t0 != null && this.app.clock - t0 > 0.75 * CONCRETE.cure)) { this.app.ui?.toast(u.type === 'blind' ? 'Бетон отмостки уже схватился — его не провибрировать и не загладить' : u.type === 'belt' ? 'Бетон пояса уже схватился — его не провибрировать и не загладить' : 'Бетон в лотке уже схватился — его не провибрировать и не загладить'); return true; }
    this.begin(type, { u: u.id }, this._uHit.clone());
    const ch = makeChannel(this.app, u);
    this.uw = { ch, top: topOf(u), i: ch.at(this._uHit.x, this._uHit.z) };
    this.uw.last = this.uw.i;
    this.app.sfx.scrapeStart(type === 'vibrate' ? 'vibrator' : type === 'trowel' ? 'trowel' : type === 'screed' ? 'screed' : 'concrete');
    return true;
  }
  // the sample under the finger (on this run), or null
  _uSample(e) {
    const u = this._uAt(e);
    return u && this.uw.ch.has(u) ? this.uw.ch.at(this._uHit.x, this._uHit.z) : null;
  }

  up() { this._bSaid = false; if (this.state === 'work') { this.state = 'settle'; this.settleT = 0; this.app.sfx.scrapeStop(); this.gear.pump.setStream(false); } }
  interrupt() { this.up(); }

  update(dt) {
    if (this.state === 'settle') {
      this.settleT += dt;
      // concrete in a channel (U-blocks, the ring beam, a slab, the blind area) flows on frame
      // by frame until it holds (not all at once on the finger's release)
      const ch = this.uw?.ch || this.ch;
      if (ch) { const m = ch.step(dt); ch.show(this.app.wallView); if ((this.settleT > 0.3 && m < dt) || this.settleT > 12) this.finish(); }
      // (while it still runs over a board's top it goes on, up to 10 s — cut at 2,5 s it stood as a layer over the boards, the owner)
      else if (!this.app.terrain.cActive || (this.settleT > 2.5 && !this.app.terrain.overBoards) || this.settleT > 10) {
        // (first what still stands over the boards' tops goes over them — then 1,5 s more for it to settle on the ground
        // outside, frame by frame: dropped at the very end it stood there as a tower)
        const t = this.app.terrain;
        if (this._drainT == null) { this._drainT = this.settleT; this._drainK = 0; if (t.drainOverBoards() + (t.flushOverflow() || 0) === 0) this.finish(); }
        else if (this.settleT - this._drainT > 2 || !t.cActive) this.finish(true);
        else if (this._drainK < 2 && this.settleT - this._drainT > 0.4 * (this._drainK + 1)) { this._drainK++; t.drainOverBoards(); }   // (what the flow brings to the edge goes over too, then 1,2 s for it to spread outside)
      }
    }
    if (this.state === 'work') this.work(dt);
  }

  work() {}

  // let the concrete come to rest and commit
  finish(drained) {
    const app = this.app, t = app.terrain;
    if (this.state === 'idle') return;
    if (this.uw) {
      // (the channel: into its records; the ground is not touched)
      app.sfx.scrapeStop();
      this.uw.ch.write(app); this.uw = null;
      app.wallView.fillLive = app.wallView.fillLiveSm = app.wallView.beltLive = app.wallView.blindLive = null; app.wallView.fillDirty = true; app.wallView.columns?.live.clear();
      app.journal.commit(app.clock);
      this.state = 'idle';
      app.ui?.refresh();
      return;
    }
    app.sfx.scrapeStop();
    this.gear.pump.setStream(false);
    // (the concrete was let to settle frame by frame; whatever creep is left stops here —
    // a long settling loop at this point froze the game for seconds)
    if (!drained) t.drainOverBoards();   // (the edge over a board's top rolls over it — not a layer standing on the boards: the owner; after the settling it has, frame by frame)
    t.flushOverflow();
    t.cActive = null;   // whatever creep is left stops here (it is recorded as it is)
    app.journal.commit(app.clock);
    this.state = 'idle';
    this.done?.();
    app.ui?.refresh();
  }

  abort() {
    if (this.state === 'idle') return false;
    if (this.uw) { this.uw = null; this.app.wallView.fillLive = this.app.wallView.fillLiveSm = this.app.wallView.beltLive = this.app.wallView.blindLive = null; this.app.wallView.fillDirty = true; this.app.wallView.columns?.live.clear(); this.app.wallView.stairs?.live.clear(); }
    this.app.sfx.scrapeStop();
    this.app.particles.flush();
    this.app.journal.cancel();
    this.state = 'idle';
    this.app.ui?.refresh();
    return true;
  }

  rest() {}
}

export class HoseTool extends ConcreteTool {
  constructor(app) { super(app, 'hose'); }


  down(p, e) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    this.uT = this._uAt(e, true);
    if (this.uT) p = new THREE.Vector3(this._uHit.x, 0, this._uHit.z);
    if (!this.uT && !this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('concrete-pour', { rate: this.app.settings.pump }, p);
    this.poured = 0; this.ch = null; this.brimSaid = false;
    this.warned = false;
    this.app.sfx.scrapeStart('concrete'); this.app.sfx.engine('pump', 0.5);
    this.app.sfx.scrapeLevel(0.25);
    this.gear.set('hose', this._tip(p), 0, true);
    return true;
  }

  move(p, e) {
    if (this.state !== 'work') return;
    // (what is under the hose looked for again at most every 50 ms: a ray through all the
    // masonry of a house at each move of the finger held the stream back)
    const now = performance.now();
    if (now - (this._uAtT || 0) > 50) {
      this._uAtT = now;
      // (pouring into a column / a post's hole: a finger that slips a little off it keeps the hose on it —
      // the stream does not jump onto the ground beside it; only well away, or onto another, it moves)
      const keep = this.uT && (this.uT.type === 'column' || this.uT.type === 'fpost') ? { t: this.uT, h: this._uHit.clone() } : null;
      const nu = this._uAt(e, true);
      if (!nu && keep) { const sp = this.app.wallTool._screen(keep.h); if (sp.front && Math.hypot(sp.x - e.clientX, sp.y - e.clientY) < 80) { this._uHit = keep.h; } else this.uT = null; } else this.uT = nu;
      this._uLast = this.uT ? this._uHit.clone() : null;
    }
    else if (e?.hit && (typeof e.target === 'number' || typeof e.target === 'string')) { if (this.uT) this._uHit = e.hit.clone(); }
    else if (this.uT && this._uLast && this.uT.type !== 'column' && this.uT.type !== 'fpost') {
      // (in between: the same thing, the point on its top plane under the finger; a column / a post's
      // hole: the hose stays over its opening)
      _ray.setFromCamera(this.app.gestures.ndc(e.clientX, e.clientY), this.app.camera);
      const q = _ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this._uLast.y), new THREE.Vector3());
      if (q) this._uHit = q;
    }
    if (this.uT || this.app.terrain.inside(p.x, p.z)) { if (this.uT) p = new THREE.Vector3(this._uHit.x, 0, this._uHit.z); this.p.copy(p); this.gear.set('hose', this._tip(p)); }
  }

  _tip(p) {
    if (this.uT) return new THREE.Vector3(p.x, topOf(this.uT), p.z);   // over the U-block / the ring beam
    return new THREE.Vector3(p.x, this.app.terrain.heightAt(p.x, p.z), p.z);
  }

  // concrete into the channel of the U-blocks (uPour.js): it lands under the hose and
  // flows along the run (or round the ring beam)
  // the concrete into the channel (the U-blocks, a ring beam, a slab, a column…) where the stream lands
  // (not under the finger: the spout lags behind it); null — full there: the operator stops the pump
  _fillU(dt) {
    const app = this.app, pump = this.gear.pump;
    if (!this.ch?.has(this.uT)) { if (this.ch) this.ch.write(app); this.ch = makeChannel(app, this.uT); }
    const ch = this.ch, sp = pump.ready ? pump.spout() : this.p, si = ch.at(sp.x, sp.z), open = this.uT.type === 'column' || this.uT.type === 'fpost';
    const fullHere = !open && (ch.full || (ch.room ? !ch.room(si) : ch.h[si] >= (ch.brim ? ch.brim(si) : ch.cap) - 2));   // (a wall's gap: room a metre along it — the stream goes on)
    let i = si;
    if (!fullHere) { const land = pump.setStream(true, (x, z) => ch.point(ch.at(x, z)).y, app.clock, dt, open); if (land) i = ch.at(land.x, land.z); }
    else pump.setStream(false);
    // (a ring beam takes the hose near its pump rate: 37 … 60 l/s; the narrow channel of the
    // U-blocks 8 l/s)
    const lps = this.uT.type === 'fpost' ? Math.min(8, (app.settings.pump || PUMP[1]) * 300) : this.uT.type === 'stair' ? Math.min(30, (app.settings.pump || PUMP[1]) * 300) : this.uT.type === 'column' ? Math.min(20, (app.settings.pump || PUMP[1]) * 300) : isSlab(this.uT) || this.uT.kind === 'pool' || this.uT.type === 'blind' ? (app.settings.pump || PUMP[1]) * (this.uT.type === 'blind' ? 300 : 1000) : this.uT.type === 'belt' ? Math.min(60, (app.settings.pump || PUMP[1]) * 300) : 8;   // (a slab: the pump's whole rate)
    const pu = pump.ready ? pump.pulse() : 1;   // (the pump's strokes: a lull, a surge)
    if (!fullHere && !ch.full && (ch.room ? ch.room(i) : ch.h[i] < (ch.brim ? ch.brim(i) : ch.cap) - 2)) { ch.pour(i, lps * dt * pu); this.poured += lps * pu / 1000 * dt / MODEL_SCALE ** 3; }
    else if (this.uT.type === 'column' || this.uT.type === 'fpost') { /* (full: the channel says so when it is written) */ }
    else if (!ch.full && !this.brimSaid) { this.brimSaid = true; app.ui?.toast(this.uT.type === 'blind' ? 'Здесь отмостка полна — ведите шланг дальше вдоль дома' : isSlab(this.uT) ? 'Здесь уже 200 мм — ведите шланг дальше по перекрытию' : this.uT.kind === 'pool' ? (this.uT.part === 'floor' ? 'Здесь днище полно — ведите шланг дальше' : 'Здесь стена полна — ведите шланг дальше по периметру') : this.uT.type === 'belt' ? 'Здесь опалубка полна — ведите шланг дальше по поясу' : 'Здесь лоток полон — ведите шланг дальше вдоль ряда'); }
    else if (ch.full && !this.warned) { this.warned = true; app.ui?.toast(this.uT.type === 'blind' ? 'Отмостка залита — отпустите; потом вибратор, правило по доскам (уклон от стен) и кельма' : isSlab(this.uT) ? 'Перекрытие залито — отпустите; потом вибратор и правило по доскам' : this.uT.kind === 'pool' ? (this.uT.part === 'floor' ? 'Днище залито — отпустите; потом вибратор и правило по доскам' : 'Стены чаши залиты доверху — отпустите, провибрируйте') : this.uT.type === 'belt' ? 'Пояс залит доверху — отпустите' : 'U-блоки залиты доверху — отпустите'); }
    ch.step(dt);
    ch.show(app.wallView);
    return fullHere ? null : ch.point(i);
  }
  abort() { this.ch = null; this.app.wallView.fillLive = this.app.wallView.fillLiveSm = this.app.wallView.beltLive = this.app.wallView.blindLive = null; this.app.wallView.fillDirty = true; this.app.wallView.columns?.live.clear(); this.app.wallView.stairs?.live.clear(); return super.abort(); }
  finish() {
    if (this.state !== 'idle' && this.ch) { this.ch.write(this.app); this.ch = null; this.app.wallView.fillLive = this.app.wallView.fillLiveSm = this.app.wallView.beltLive = this.app.wallView.blindLive = null; this.app.wallView.fillDirty = true; this.app.wallView.columns?.live.clear(); this.app.wallView.stairs?.live.clear(); }
    super.finish();
  }

  work(dt) {
    const app = this.app, t = app.terrain;
    app.sfx?.engine?.('pump', 0.5); app.sfx?.loop?.('hose-flow', 'concrete', 0.55, 1, null, true);   // (the pump labouring, the concrete slopping out of the hose)
    const vol = real(app.settings.pump || PUMP[1]) * dt;
    // the stream lands under the hose and spreads from there: the mound under the
    // hose flows out fast (it is pushed by the stream), the rest creeps
    // it lands under the spout (which swings a little behind the finger)
    const at = this.gear.pump.ready ? this.gear.pump.spout() : this.p;
    if (this.uT) {
      this._fillU(dt);
      this.gear.set('hose', this._tip(this.p));
      return;
    }
    // the stream: where it lands (it lags behind the spout when swept), the concrete goes — a splat ~5 cm
    // (real) across, as much as the pump's stroke gives just now; the flow spreads it
    const pump0 = this.gear.pump, land = pump0.ready ? pump0.setStream(true, (x, z) => t.heightAt(t.clampX(x), t.clampZ(z)), app.clock, dt) : null, lp = land || at;
    const vNow = vol * (pump0.ready ? pump0.pulse() : 1);   // (the pump's stroke: a lull, a surge — the same on the average)
    t.depositConc(t.clampX(lp.x), t.clampZ(lp.z), vNow, 0.014);
    t.joltAt(t.clampX(lp.x), t.clampZ(lp.z), 0.6 / MODEL_SCALE);   // (the stroke and the fall shake it there — the realist)
    // full to the top of the formwork here? say so once per pour
    if (!this.warned) {
      const i = t.index(at.x, at.z), b = t.cellBox(at.x, at.z, 0.12);
      let top = 0;
      for (let iz = b.z0; iz <= b.z1; iz += 2) for (let ix = b.x0; ix <= b.x1; ix += 2) top = Math.max(top, t.wall[iz * t.nx + ix]);
      if (top && t.hAt(i) >= top - 0.0008) { this.warned = true; app.ui?.toast('Здесь опалубка заполнена до верха — ведите шланг дальше или отпустите'); }
    }
    this.poured += vNow;
    // the stream out of the spout (looks only: the volume is poured above), and a few
    // splashes where it lands
    const r = Math.random;
    if (r() < 0.5) {
      const pos = new THREE.Vector3(lp.x, t.heightAt(t.clampX(lp.x), t.clampZ(lp.z)) + 0.002, lp.z);
      const a = r() * Math.PI * 2;
      app.particles.emit(pos, new THREE.Vector3(Math.cos(a) * 0.12, 0.25 + r() * 0.2, Math.sin(a) * 0.12), 0, 0.0012 + r() * 0.0012, 0, 0, 9);
    }
    this.gear.set('hose', this._tip(this.p));
  }

  done() {
    const app = this.app, m = app.journal.done[app.journal.done.length - 1];
    if (m?.type === 'concrete-pour') m.meta.volume = this.poured;
    const all = app.terrain.concVolume() * MODEL_SCALE ** 3;
    // (into a column: its own toast says how full it is; the ground's total is not about it)
    if (this._colPour) { this._colPour = false; return; }
    app.ui?.toast(`Бетон: ${(this.poured * MODEL_SCALE ** 3).toFixed(2).replace('.', ',')} м³ · всего ${all.toFixed(2).replace('.', ',')} м³`);
  }
}

// A bucket of concrete (24 l) poured by hand into the channel of the U-blocks: hold the
// finger over the U-blocks — the bucket tips over the channel and the concrete runs out
// of its lip, heaps up and flows along the run (uPour.js); the more it empties, the more
// it is tipped. Each press is a fresh bucket from the mixer and one journal entry.
export const PAIL_L = 24;
export class PailTool extends ConcreteTool {
  constructor(app) { super(app, 'pail'); }


  down(p, e) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    const u = this._uAt(e, true);
    if (!u) { if (!this._bSaid) this.app.ui?.toast('Ведро — для U-блоков, пояса, отмостки и колонн: коснитесь лотка, опалубки пояса или колонны, щебня отмостки'); return true; }
    this.uT = u;
    this.begin('u-pour', {}, p);
    this.ch = makeChannel(this.app, u);
    this.left = PAIL_L; this.tilt = 0; this.poured = 0; this.warned = false; this.flow = 0; this.brimSaid = false;
    this.i = this.ch.at(this._uHit.x, this._uHit.z);
    this._pose(true);
    return true;
  }

  move(p, e) {
    if (this.state !== 'work') return;
    const u = this._uAt(e, true);
    if (!u) return;
    if (!this.ch.has(u)) { this.ch.write(this.app); this.ch = makeChannel(this.app, u); }
    this.uT = u;
    // the sample under the finger
    this.i = this.ch.at(this._uHit.x, this._uHit.z);
  }

  _hitP(e) {
    const app = this.app, v = app.wallView;
    _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    return _ray.intersectObjects([v.ublocks, ...v.ucut.children, v.fill], false)[0]?.point || null;
  }

  // the bucket held with its lip over the sample, tipped towards the wall from the
  // camera's side
  _pose(snap = false) {
    const at = this.ch.point(this.i), u = this.uT, top = topOf(u);
    const lip = new THREE.Vector3(at.x, top, at.z);   // (the gear holds the lip above it, clear of the blocks)
    const g = this.gear;
    g.pailTilt = this.tilt; g.pailLeft = this.left / PAIL_L;
    g.pailStream = this.flow > 0.05 ? at.y : null;
    g.set('pail', lip, g.yawGoal, snap);
  }

  work(dt) {
    const app = this.app, ch = this.ch;
    app.sfx?.loop?.('pail-flow', 'concrete', 0.45, 1.1, null, true);
    // tipping: on until it runs, then further as it empties
    // (where the channel is full already it is held back: lead it on along the run)
    const brim = ch.h[this.i] >= (ch.brim ? ch.brim(this.i) : ch.cap) - 2;
    if (brim && !ch.full && !this.brimSaid && this.uT?.type !== 'column' && this.uT?.type !== 'fpost') { this.brimSaid = true; app.ui?.toast(this.uT?.type === 'blind' ? 'Здесь отмостка полна — ведите ведро дальше' : 'Здесь лоток полон — ведите ведро дальше вдоль ряда'); }
    const want = this.left > 0 && !brim ? 1.25 + 0.75 * (1 - this.left / PAIL_L) : 0.6;
    this.tilt += (want - this.tilt) * (1 - Math.exp(-dt * 4));
    const run = this.left > 0 && this.tilt > 1.1 ? Math.min(1, (this.tilt - 1.1) / 0.15) : 0;
    this.flow = run;
    if (run > 0 && !ch.full) {
      const l = Math.min(this.left, 3.5 * run * dt);
      ch.pour(this.i, l); this.left -= l; this.poured += l / 1000 / MODEL_SCALE ** 3;
      if (this.left <= 0) app.ui?.toast('Ведро пустое — отпустите и наберите ещё');
    } else if (ch.full && !this.warned) { this.warned = true; app.ui?.toast(this.uT?.type === 'fpost' ? 'Яма залита — отпустите' : this.uT?.type === 'column' ? 'Колонна залита доверху — отпустите' : this.uT?.type === 'blind' ? 'Отмостка залита — отпустите' : 'U-блоки залиты доверху — отпустите'); }
    ch.step(dt);
    if (run > 0 && Math.random() < 0.3) {
      const p = ch.point(this.i), a = Math.random() * Math.PI * 2;
      app.particles?.emit(p, new THREE.Vector3(Math.cos(a) * 0.05, 0.12, Math.sin(a) * 0.05), 0, 0.0008, 0, 0, 9);
    }
    ch.show(app.wallView);
    this._pose();
  }

  up() { this._bSaid = false; if (this.state === 'work') { this.state = 'settle'; this.settleT = 0; } }

  update(dt) {
    if (this.state === 'work') this.work(dt);
    else if (this.state === 'settle') {
      // the bucket is lifted back, the concrete flows on a little
      this.settleT += dt; this.flow = 0;
      this.tilt += (0 - this.tilt) * (1 - Math.exp(-dt * 6));
      const moved = this.ch.step(dt);
      this.ch.show(this.app.wallView);
      this._pose();
      if (this.settleT > 0.6 && (moved < dt || this.settleT > 12)) this.finish();
    }
  }

  finish() {
    const app = this.app;
    if (this.state === 'idle') return;
    this.ch.write(app);
    app.wallView.fillLive = app.wallView.fillLiveSm = app.wallView.beltLive = app.wallView.blindLive = null; app.wallView.fillDirty = true; app.wallView.columns?.live.clear();
    const m = app.journal.pending;
    if (m) m.meta.litres = +((PAIL_L - this.left)).toFixed(1);
    app.journal.commit(app.clock);
    this.state = 'idle'; this.ch = null;
    this.gear.pailStream = null;
    app.ui?.refresh();
    const R = app.objects.all('unit').filter((u) => u.kind === 'ublock');
    if (R.length && R.every((u) => (u.fill || 0) >= 0.95)) app.ui?.toast('Лотки залиты — бетон набирает прочность, потом можно снять подпорку');
  }

  abort() {
    if (this.state === 'idle') return false;
    this.ch = null; this.app.wallView.fillLive = this.app.wallView.fillLiveSm = this.app.wallView.beltLive = this.app.wallView.blindLive = null; this.app.wallView.fillDirty = true; this.app.wallView.columns?.live.clear(); this.app.wallView.stairs?.live.clear();
    this.gear.pailStream = null;
    this.app.journal.cancel();
    this.state = 'idle';
    this.app.ui?.refresh();
    return true;
  }
}

export class ScreedTool extends ConcreteTool {
  constructor(app) { super(app, 'screed'); }

  // the rule rides on the formwork of the outline it is in (or on the boards nearby,
  // or — with no formwork — at the level the concrete has where it starts)
  levelAt(p) {
    const app = this.app, t = app.terrain;
    const o = app.objects.all('outline').find((ol) => app.outlineContains(ol, p.x, p.z));
    const forms = o ? app.objects.all('form').filter((f) => f.outlineId === o.id) : [];
    if (forms.length) return Math.max(...forms.map((f) => f.y1));
    let top = 0;
    const b = t.cellBox(p.x, p.z, 0.15);
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) top = Math.max(top, t.wall[iz * t.nx + ix]);
    return top || t.heightAt(p.x, p.z);
  }

  down(p, e) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    if (this._uBegin(e, 'u-screed')) { if (this.uw) this._uRule(this.uw.i, [1, 0], true); return true; }
    if (!this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('screed', {}, p);
    this.stroke = { width: 2.0 / MODEL_SCALE, band: this.app.terrain.cell * 2.5, L: this.levelAt(p), moved: 0 };
    this.app.sfx.scrapeStart('screed');
    this.gear.set('screed', new THREE.Vector3(p.x, this.stroke.L, p.z), Math.atan2(this.dir.x, this.dir.y), true);
    return true;
  }

  // in the channel: the rule lies across it on the two rims and is drawn along it,
  // pushing what stands above the rims on ahead
  _uRule(i, sg, snap = false) {   // (sg: the direction it is drawn in)
    const ch = this.uw.ch, at = ch.point(i), [dx, dz] = sg;
    this.gear.set('screed', new THREE.Vector3(at.x, this.uw.top, at.z), Math.atan2(dx, dz), snap);
  }

  move(p, e) {
    if (this.state !== 'work') return;
    if (this.uw) {
      const i = this._uSample(e);
      if (i == null || i === this.uw.last) return;
      const d = this.uw.ch.dir(this.uw.last, i);
      this.uw.ch.rule(this.uw.last, i);
      this.uw.last = i;
      this.uw.ch.show(this.app.wallView);
      this.app.sfx.scrapeLevel(0.4);
      this._uRule(i, d);
      return;
    }
    const t = this.app.terrain, len = this.steer(p);
    if (!len) return;
    const n = Math.ceil(len / (t.cell * 0.6)), q = new THREE.Vector3();
    let moved = 0;
    for (let k = 1; k <= n; k++) {
      q.lerpVectors(this.last, p, k / n);
      if (t.inside(q.x, q.z)) moved += t.screedStep(this.stroke, q.x, q.z, this.dir.x, this.dir.y);
    }
    this.stroke.moved += moved;
    this.app.sfx.scrapeLevel(Math.min(0.7, 0.1 + moved * 3e5));
    this.last.copy(p);
    // the rule lies across the stroke
    this.gear.set('screed', new THREE.Vector3(p.x, this.stroke.L, p.z), Math.atan2(this.dir.x, this.dir.y));
  }

  up() {
    if (this.state === 'work' && !this.uw) this.app.terrain.flushSpill(this.stroke, this.dir.x, this.dir.y);
    super.up();
  }
}

export class VibratorTool extends ConcreteTool {
  constructor(app) { super(app, 'vibro'); }

  down(p, e) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    if (this._uBegin(e, 'u-vibrate')) { if (this.uw) this.gear.set('vibro', this.uw.ch.point(this.uw.i), 0, true); return true; }
    if (!this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('vibrate', {}, p);
    this.app.sfx.scrapeStart('vibrator');
    this.gear.set('vibro', this._at(p), 0, true);
    return true;
  }

  move(p, e) {
    if (this.state !== 'work') return;
    if (this.uw) { const i = this._uSample(e); if (i != null) this.uw.i = i; return; }
    if (this.app.terrain.inside(p.x, p.z)) this.p.copy(p);
  }
  _at(p) { return new THREE.Vector3(p.x, this.app.terrain.heightAt(p.x, p.z), p.z); }

  work(dt) {
    if (this.uw) {
      // in the channel: ~0,8 m of it either way runs level, the paste comes up
      const ch = this.uw.ch;
      ch.vibrate(this.uw.i, 16, dt);
      ch.show(this.app.wallView);
      this.app.sfx.scrapeLevel(0.35 + Math.random() * 0.1);
      const j = 0.0006;
      this.gear.set('vibro', ch.point(this.uw.i).add(new THREE.Vector3((Math.random() - 0.5) * j, 0, (Math.random() - 0.5) * j)));
      return;
    }
    const t = this.app.terrain;
    t.vibrate(this.p.x, this.p.z, 0.8 / MODEL_SCALE);   // acts ~0.8 m around the poker (a strong one)
    this.app.sfx.scrapeLevel(0.35 + Math.random() * 0.1);
    // the poker shivers
    const j = 0.0006;
    this.gear.set('vibro', this._at(this.p).add(new THREE.Vector3((Math.random() - 0.5) * j, 0, (Math.random() - 0.5) * j)));
  }
}

export class TrowelTool extends ConcreteTool {
  constructor(app) { super(app, 'trowel'); }

  down(p, e) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    if (this._uBegin(e, 'u-trowel')) {
      if (this.uw) { const ch = this.uw.ch; this.gear.set('trowel', ch.point(this.uw.i), Math.PI / 2, true); this.touched = true; }
      return true;
    }
    if (!this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('trowel', {}, p);
    this.app.sfx.scrapeStart('trowel');
    this.gear.set('trowel', this._at(p), Math.atan2(this.dir.x, this.dir.y), true);
    this.touched = false;
    return true;
  }

  _at(p) { return new THREE.Vector3(p.x, this.app.terrain.heightAt(p.x, p.z), p.z); }

  move(p, e) {
    if (this.state !== 'work') return;
    if (this.uw) {
      // in the channel: the float (450 mm) along it closes and smooths the surface
      const i = this._uSample(e), ch = this.uw.ch;
      if (i == null || i === this.uw.last) return;
      const [dx, dz] = ch.dir(this.uw.last, i);
      ch.float(this.uw.last, i);
      this.uw.last = i;
      ch.show(this.app.wallView);
      this.app.sfx.scrapeLevel(0.2);
      this.gear.set('trowel', ch.point(i), Math.atan2(dx, dz) + Math.PI / 2);
      return;
    }
    const t = this.app.terrain, len = this.steer(p);
    if (!len) return;
    const n = Math.ceil(len / (t.cell * 1.5)), q = new THREE.Vector3();
    for (let k = 1; k <= n; k++) {
      q.lerpVectors(this.last, p, k / n);
      // the float is pushed along its long side
      if (t.trowelStep(q.x, q.z, this.dir.x, this.dir.y, 0.12 / MODEL_SCALE, 0.45 / MODEL_SCALE)) this.touched = true;
    }
    this.app.sfx.scrapeLevel(0.2);
    this.last.copy(p);
    this.gear.set('trowel', this._at(p), Math.atan2(this.dir.x, this.dir.y) + Math.PI / 2);
  }

  done() { if (!this.touched) this.app.ui?.toast(`Кельмой — только по свежему бетону (до ${Math.round(0.75 * CONCRETE.cure)} с после заливки)`); }
}

// Waterproofing: bitumen mastic brushed onto the faces of the concrete (only where
// there is a face — the top of a slab stays clean)
export class BitumenTool extends ConcreteTool {
  constructor(app) { super(app, 'bitumen'); }

  // what the brush is on: the masonry, a lintel, a ring beam / a slab, a column (the coats in
  // bitumen.js) — nearer than the ground under the finger — or the concrete of the ground
  _wall(e, p) {
    if (!e || e.clientX === undefined) return null;
    const app = this.app, v = app.wallView;
    _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    const list = [v.blocks, v.bricks, v.cinders, v.lintels, v.ublocks, v.fill, ...v.slabForm.decks.children, v.columns?.group].filter(Boolean);
    const h = _ray.intersectObjects(list, true).find((q) => q.object !== v.mortar && q.object !== v.glue && !(q.object.material?.transparent));
    if (!h || (p && h.distance > p.distanceTo(_ray.ray.origin) - 1e-4)) return null;
    // (the slab's deck is the formwork, not the concrete: only the concrete takes it)
    if (v.slabForm.decks.children.includes(h.object)) return null;
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    if (h.object.isInstancedMesh && h.instanceId != null) { const m = new THREE.Matrix4(); h.object.getMatrixAt(h.instanceId, m); n.copy(h.face.normal).transformDirection(m).transformDirection(h.object.matrixWorld); }
    return { p: h.point.clone(), n: n.normalize() };
  }
  _rec() {
    const app = this.app;
    let r = app.objects.all('bitumen')[0];
    if (!r) r = app.objects.add({ type: 'bitumen', d: [] });
    return r;
  }
  _dabs(a, b) {
    const r = this._rec(), d = r.d.slice(), rec = { d }, step = MM(BIT.r) * 0.75, n = Math.max(1, Math.ceil(a.distanceTo(b) / step)), q = new THREE.Vector3();
    let any = false;
    for (let k = a === b ? 0 : 1; k <= n; k++) { q.lerpVectors(a, b, k / n); any = dab(rec, q, this.touched) || any; }
    this.app.objects.update(r.id, { d: rec.d });
    if (any) this.coated += 1;
  }

  down(p, e) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    const W = this._wall(e, p);
    if (!W && !this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('bitumen', {}, W ? W.p : p);
    this.coated = 0; this.touched = new Set(); this.wallAt = W ? W.p : null;
    this.app.sfx.scrapeStart('paint');
    if (W) { this.gear.set('brush', W.p, 0, true); this._dabs(W.p, W.p); return true; }
    this.gear.set('brush', this._at(p), 0, true);
    this._paint(p);
    return true;
  }

  _at(p) { return new THREE.Vector3(p.x, this.app.terrain.heightAt(p.x, p.z), p.z); }

  _paint(p) {
    this.coated += this.app.terrain.paintBitumen(p.x, p.z, 0.09 / MODEL_SCALE, 0.3);
  }

  move(p, e) {
    if (this.state !== 'work') return;
    // on a wall: along its face (up and down too)
    if (this.wallAt) {
      const W = this._wall(e, p);
      if (!W) return;
      if (W.p.distanceTo(this.wallAt) < MM(BIT.r) * 0.4) return;
      this._dabs(this.wallAt, W.p);
      this.app.sfx.scrapeLevel(0.15);
      this.gear.set('brush', W.p, Math.atan2(W.p.x - this.wallAt.x, W.p.z - this.wallAt.z));
      this.wallAt = W.p;
      return;
    }
    const t = this.app.terrain, len = this.steer(p);
    if (!len) return;
    const n = Math.ceil(len / (t.cell * 2)), q = new THREE.Vector3();
    for (let k = 1; k <= n; k++) { q.lerpVectors(this.last, p, k / n); this._paint(q); }
    this.app.sfx.scrapeLevel(0.15);
    this.last.copy(p);
    this.gear.set('brush', this._at(p), Math.atan2(this.dir.x, this.dir.y));
  }

  done() { if (!this.coated) this.app.ui?.toast('Битумом мажут бетон, кладку, перемычки, пояса и перекрытия — ведите кистью по поверхности'); else if (this.wallAt && !this.hinted) this.hinted = true, this.app.ui?.toast('Слой мастики: первый проход тонкий — фактура видна; ещё 2–3 прохода по тому же месту — сплошной чёрный слой'); }
}

// Plate compactor: drag it over loose soil / sand / crushed stone — it shakes along and
// the material settles (each pass about a third of the way to fully compacted)
export class PlateTool extends ConcreteTool {
  constructor(app) { super(app, 'plate'); }

  down(p) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    if (!this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('compact', {}, p);
    this.app.sfx.scrapeStart('compactor');
    this.app.sfx.scrapeLevel(0.5);
    this.gear.set('plate', this._at(p), Math.atan2(this.dir.x, this.dir.y), true);
    return true;
  }

  _at(p) { return new THREE.Vector3(p.x, this.app.terrain.heightAt(p.x, p.z), p.z); }

  move(p) {
    if (this.state !== 'work') return;
    const t = this.app.terrain, len = this.steer(p);
    if (!len) return;
    const W = 0.5 / MODEL_SCALE, L = 0.6 / MODEL_SCALE, step = t.cell * 1.5;
    const gain = 0.12 * step / L;   // one pass over a spot: about a quarter of the way (3–4 passes)
    const n = Math.ceil(len / step), q = new THREE.Vector3();
    for (let k = 1; k <= n; k++) {
      q.lerpVectors(this.last, p, k / n);
      t.compactStep(q.x, q.z, this.dir.x, this.dir.y, W, L, gain);
    }
    this.last.copy(p);
  }

  work() {
    // the engine thumps; the model shakes itself (plate hard, engine less, handle hardly)
    this.app.sfx.scrapeLevel(0.45 + Math.random() * 0.15);
    this.gear.plateOn = true;
    this.gear.set('plate', this._at(this.last), Math.atan2(this.dir.x, this.dir.y));
  }

  // the edges of the settled strip crumble in before the pass is recorded
  finish() {
    this.gear.plateOn = false;
    const t = this.app.terrain;
    if (this.state !== 'idle') for (let i = 0; i < 40000 && t.active; i++) t.relax(1);
    super.finish();
  }

  done() {
    // settlement of this pass: how much thinner the loose material got (deepest spot)
    const snap = this.app.journal.done.at(-1)?.diff;
    let most = 0;
    if (snap) for (let k = 0; k < snap.idx.length; k++) most = Math.max(most, snap.bl[k] - snap.al[k]);
    const mm = Math.round(most * MODEL_SCALE * 1000);
    this.app.ui?.toast(mm > 0 ? `Уплотнено: осадка до ${mm} мм за проход` : 'Виброплита уплотняет насыпанный грунт, песок или щебень (не нетронутую землю)');
  }
}

const MM = (v) => v / 1000 / MODEL_SCALE;
// Crowbar (лом): hold the finger on the concrete that ran out of the forms and set — the bar
// jabs, it breaks off in chips under it and is carried off (what lay on it falls on the ground).
// What ran out lies on the ground, outside the house: the concrete in a dug trench or pit (a
// footing), inside the walls (a floor slab) or under them is not touched; up to 400 mm thick.
export class BreakerTool extends ConcreteTool {
  constructor(app) { super(app, 'breaker'); }
  _at(p) { return new THREE.Vector3(p.x, this.app.terrain.heightAt(p.x, p.z), p.z); }
  _yaw(p) { const c = this.app.camera.position; return Math.atan2(c.x - p.x, c.z - p.z); }
  down(p) {
    if (this.state === 'settle') this.finish();   // (a new press: what still flows is taken as it is)
    if (this.state !== 'idle') return true;
    if (!this.app.terrain.inside(p.x, p.z)) return false;
    this.begin('break', {}, p);
    this.got = 0; this.thick = 0; this.jab = 0; this.lev = null; this.prise = 0; this.tip = null; this.gear.barPose = null;
    // (what is a spill: on the ground as it was dug (not down in a trench), outside the house —
    // right up to the face of the wall, but not under its masonry)
    const t = this.app.terrain, out = houseOutside(this.app), e = MM(5);
    const feet = this.app.objects.all('unit').filter((u) => u.p && u.s && u.q && u.kind !== 'prop').map(boxOf).filter((b) => Math.abs(b.bot - t.heightAt(b.x, b.z)) < MM(400));
    const under = (x, z) => feet.some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.ux + dz * b.uz) < b.hl + e && Math.abs(-dx * b.uz + dz * b.ux) < b.hw + e; });
    this.ok = (i, x, z) => !t._castCell(i) && (t.cSpill[i] === 1 || (t.nat[i] + t.loose[i] > t.orig[i] - MM(50) && (!out || out(x, z) !== false))) && !under(x, z);   // (a spill — run over the boards — wherever it lies, in ground dug by them too: the owner, 2026-12-08)
    this.gear.set('breaker', this._at(p), this._yaw(p), true);
    return true;
  }
  // (is a point open ground to put the bar in: no concrete, no other lump, no board)
  _open(x, z, lump) {
    const t = this.app.terrain; if (!t.inside(x, z) || t.conc[t.index(x, z)] > MM(5) || lumpAt(this.app, x, z, MM(20))) return false;
    for (const f of this.app.objects.all('form')) { const dx = f.b[0] - f.a[0], dz = f.b[1] - f.a[1], l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - f.a[0]) * dx + (z - f.a[1]) * dz) / l2)); if (Math.hypot(f.a[0] + dx * u - x, f.a[1] + dz * u - z) < MM(80)) return false; }
    return true;
  }
  // (the bar leans out from the piece — so its top goes down and back as it levers — and toward the person)
  _out(r, e) { const y = this._yaw(e), ox = e.x - r.x, oz = e.z - r.z, l = Math.hypot(ox, oz) || 1; return Math.atan2(ox / l * 0.6 + Math.sin(y), oz / l * 0.6 + Math.cos(y)); }
  move(p) { if (this.state === 'work') { this.p.copy(p); this.last.copy(p); } }
  work(dt) {
    const app = this.app, t = app.terrain, p = this.p;
    // (a hand bar: a blow every 0,28 s — lifted 160 mm, driven down; its sound at the moment it lands. The realist, 427: seven a second with
    // a jackhammer's motor was a machine, not a crowbar)
    let lump = this.lev && app.objects.get(this.lev.id) ? app.objects.get(this.lev.id) : null;
    if (this.prise > 0) {   // (levering: the bar's top goes back 30°, the piece's edge up with it — then the next blow)
      this.prise = Math.max(0, this.prise - dt); this.gear.barPose = { lift: 0, lean: 0.55 * Math.min(1, (0.35 - this.prise) / 0.3) }; return;
    }
    // (the same edge till it breaks, while the finger stays by it)
    if (!lump || Math.hypot(this.lev.x - p.x, this.lev.z - p.z) > MM(200)) { const l = lumpAt(app, p.x, p.z, MM(60)); if (l !== lump) this.lev = null; lump = l; }
    if (lump && (!this.lev || Math.hypot(this.lev.x - p.x, this.lev.z - p.z) > MM(200))) {
      const e = edgeNear(lump, p.x, p.z, (x, z) => this._open(x, z, lump)), d = this.tip ? Math.hypot(e.x - this.tip.x, e.z - this.tip.z) : 0;
      this.lev = { id: lump.id, x: p.x, z: p.z, e, n: this.lev?.n || 0 }; this.jab = -Math.min(0.15, d / MM(3500)); this.tip = e; this.edges = (this.edges || 0) + 1; this.freeN = (this.freeN || 0) + (e.free ? 1 : 0);
    }
    this.jab += dt;
    this.gear.barOn = true;
    { const at = lump ? this.lev.e : p, u = Math.max(0, this.jab) / 0.28; this.gear.set('breaker', this._at(at), lump ? this._out(lump, at) : this._yaw(p)); this.gear.barPose = { lift: MM(160) * (u < 0.65 ? Math.sin(u / 0.65 * Math.PI / 2) : Math.max(0, 1 - ((u - 0.65) / 0.35) ** 2)), lean: 0 }; }
    if (this.jab < 0.28) return;
    this.jab = 0; this.blows = (this.blows || 0) + 1;
    app.sfx.play('chisel', { vol: 0.6, at: this._at(lump ? this.lev.e : p) });
    // (a set spill lying as a lump: the bar under its free edge nearest the finger, two or three blows (more on a thick one) — a piece 0,2–0,36 m
    // breaks off, is levered up and carried off to the waste; a small lump — whole (the owner, 2026-12-22: «лом не убирает бетон»: the
    // pieces were left lying, a small one was not touched at all, one over 150 mm refused))
    if (lump) {
      const e = this.lev.e, h = lumpThick(lump) / MM(1); this.lev.n++;
      if (this.lev.n >= 2 + (lump.id % 2) + Math.min(6, Math.round(Math.max(0, h - 80) / 30))) {
        this.lev = null; leverOff(app, lump.id, e); const off = [...leverOff.off];
        this.got += (app.lumpView?.takeOff(off, app.camera.position, e) || 0) / MODEL_SCALE ** 3;
        if (off.length) {
          this.prise = 0.35; app.sfx.play('stone', { vol: 0.5, at: this._at(e) }); app.sfx.play('debris', { vol: 0.35, gap: 0.3 });
          const q = this._at(e), V = THREE.Vector3, R = Math.random;
          for (let k = 0, n = 6 + Math.floor(R() * 7); k < n; k++) app.particles.emit(q.clone().add(new V((R() - 0.5) * MM(160), MM(15), (R() - 0.5) * MM(160))), new V((R() - 0.5) * 0.3, 0.12 + R() * 0.18, (R() - 0.5) * 0.3), 0, MM(4 + R() * 9), 0, 0, 3);   // (crumbs 5–20 mm: they stay no record)
        }
      }
      return;
    }
    const r = t.chipConc(p.x, p.z, MM(170), MM(50), MM(400), this.ok);   // (a cast-on spill: 50 mm a blow — as much a second as before)
    this.got += r.got; this.thick += r.thick; this.tip = { x: p.x, z: p.z };
    if (r.got > 0) {
      if (Math.random() < 0.3) app.sfx.play('debris', { vol: 0.25, gap: 0.8 });
      const q = this._at(p), V = THREE.Vector3;
      for (let k = 0; k < 3; k++) app.particles.emit(q.clone().add(new V(0, MM(10), 0)), new V((Math.random() - 0.5) * 0.25, 0.25 + Math.random() * 0.2, (Math.random() - 0.5) * 0.25), 0, MM(14), 0, 0, 3);   // (chips fly up; they are carried off — nothing left on the ground)
    }
  }
  up() {
    if (this.state !== 'work') return;
    this.gear.barOn = false; this.gear.barPose = null;
    const app = this.app, got = this.got, thick = this.thick;
    this.finish();
    if (got > 0) app.ui?.toast(`Наплыв бетона отбили ломом (${(got * MODEL_SCALE ** 3 * 1000).toFixed(0)} л в мусор) — ведите по нему дальше, пока не откроется земля`);
    else app.ui?.toast(thick ? 'Это фундамент или плита (бетон в траншее, внутри дома или под кладкой) — ломом их не отбивают' : 'Здесь нет застывшего бетона — ведите лом по наплывам у фундамента и опалубок');
  }
}
