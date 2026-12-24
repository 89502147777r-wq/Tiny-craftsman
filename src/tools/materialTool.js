import * as THREE from 'three';
import { mulberry32 } from '../core/rand.js';
import { MATERIALS, DELIVERY, BUCKET, MODEL_SCALE, K } from '../config.js';

// Sand / crushed stone, brought the way it is on a real site:
//   «Завезти» — tap the plot: a heap of the chosen size (0.25…2 m³ real) is
//              tipped there like from a dump truck; then shovel it into the pit
//              and level it with the rake
//   «Ведро»   — hold a finger down: a 10 l bucket pours where the finger is
//              (one bucket per 2 s), for exact work
// One delivery / one pour = one journal entry. Volumes are exact: every crumb
// carries its share to the heightfield.
const CRUMB = [1, 0.55, 0.8, 1.45, 0.9], KEEP = [0, 0, 0, 0, 0];   // stones show in the texture; crumbs only fly
const ROUGH = [1.3, 0.75, 0.9, 1.1, 1.4];   // (how lumpy a heap of it lies: sand runs smooth, damp soil comes out in lumps)
// ([stones round the foot of 5 m³, lumps on it, their size mm])
const STREW = { 0: [20, 25, 20, 60], 2: [90, 0, 10, 20], 3: [60, 0, 20, 40], 4: [25, 50, 20, 60] };
const real = (m3) => m3 / MODEL_SCALE ** 3;   // real m³ → model m³

export class MaterialTool {
  constructor(app, mat) {
    this.app = app;
    this.mat = mat;
    this.state = 'idle';
    this.p = new THREE.Vector3();
  }

  get busy() { return this.state !== 'idle'; }
  get mode() { return this.app.settings.matMode || 'deliver'; }
  get name() { return MATERIALS[this.mat].name; }

  down(p) {
    const app = this.app, t = app.terrain;
    if (this.state !== 'idle') return true;
    if (!t.inside(p.x, p.z)) return false;
    this.p.copy(p);
    const m3 = this.mode === 'deliver' ? app.settings.delivery : 0;
    app.journal.begin(this.mode === 'deliver' ? 'deliver' : 'bucket', { material: MATERIALS[this.mat].id, m3: m3 || undefined, at: [+p.x.toFixed(4), +p.z.toFixed(4)] }, app.clock);
    this.poured = 0;
    this.t = 0;
    this.heap = null; this._k = -1;
    if (this.mode === 'deliver') {
      // a heap: the bigger, the longer it takes to tip
      this.total = real(m3);
      this.duration = 1.4 + 1.2 * Math.sqrt(m3);
      this.crumbs = Math.round(260 + 260 * Math.sqrt(m3));
      this.drop = 0.16 + 0.06 * Math.sqrt(m3);   // height of the truck body above the ground
      this.spread = 0.012 + 0.02 * Math.sqrt(m3);
      this.state = 'pour';
    } else {
      this.total = Infinity;               // until the finger is lifted
      this.rate = real(BUCKET) / 3;        // one wheelbarrow per 3 s
      this.drop = 0.035 * K;
      this.spread = 0.004 * K;
      this.state = 'bucket';
    }
    app.sfx.pour(0.8, this.mat === 1 ? 'sand_pour' : this.mat === 2 || this.mat === 3 ? 'gravel_pour' : 'soil_pour');
    if (this.mode === 'deliver') app.sfx.play('truck_tip', { vol: 0.6, gap: 4 });
    return true;
  }

  move(p) { if (this.state === 'bucket' && this.app.terrain.inside(p.x, p.z)) this.p.copy(p); }

  up() {
    if (this.state === 'bucket') this._settle();
  }

  interrupt() { this.up(); }

  update(dt) {
    const app = this.app;
    if (this.state === 'pour' || this.state === 'bucket') {
      this.t += dt;
      // (the stream of it running out of the body / the barrow while it goes)
      app.sfx?.loop?.('mat-pour', this.mat === 1 ? 'sand_pour' : this.mat === 2 || this.mat === 3 ? 'gravel_pour' : 'soil_pour', 0.5, 1, this.p, true);
      let want;
      if (this.state === 'pour') want = Math.min(this.total, this.total * Math.min(1, this.t / this.duration));
      else want = this.poured + this.rate * dt;
      const vol = want - this.poured;
      if (vol > 0) {
        // the volume goes straight into the heightfield as a soft splat (a crumb
        // carrying a whole heap's share would make a needle); the crumbs are the look
        const t = app.terrain;
        // splat about a third of the final cone's radius: the heap needs little settling
        const cone = Math.cbrt(3 * Math.min(this.total, this.poured + this.rate * 4 || this.total) / (Math.PI * MATERIALS[this.mat].repose));
        // the truck body empties unevenly: the stream wanders a little
        const j = this.state === 'pour' ? cone * 0.25 : 0, ja = Math.random() * Math.PI * 2, jr = Math.random() * j, at = this.at ||= this.p.clone(); at.copy(this.p);
        // (each barrowful is tipped a little aside of the last, more along than across: no cone under one point)
        if (this.state === 'bucket') { const k = Math.floor(this.poured * MODEL_SCALE ** 3 / BUCKET); if (k !== this._k) { this._k = k; if (!k) this._ax = Math.random() * 6.28; const c = Math.cos(this._ax), s = Math.sin(this._ax), a = k ? (Math.random() - 0.5) * 1.5 * cone : 0, b = k ? (Math.random() - 0.5) * 0.5 * cone : 0; this._o = [c * a - s * b, s * a + c * b]; } at.x += this._o[0]; at.z += this._o[1]; }
        // (a delivery: the heap grows as the cone it will rest as; the barrow's stream: a soft splat)
        if (this.state === 'pour') t.heapTo(this.heap ||= t.heapStart(this.p.x, this.p.z, this.total, MATERIALS[this.mat].repose * 0.97, ROUGH[this.mat], 1), want, this.mat);
        else t.deposit(at.x + Math.cos(ja) * jr, at.z + Math.sin(ja) * jr, vol, Math.max(this.spread * 0.7 + t.cell, cone * 0.35), 0, this.mat);
        // (the stream goes with the truck: from the first tip to the last, as they grow)
        if (this.state === 'pour' && this.heap.tips) { const T = this.heap.tips, u = Math.min(1.999, 2 * this.poured / this.total), i = Math.floor(u), f = u - i; at.x = T[i][0] + (T[i + 1][0] - T[i][0]) * f; at.z = T[i][1] + (T[i + 1][1] - T[i][1]) * f; }
        const per = this.state === 'pour' ? this.total / this.crumbs : this.rate / 90;
        let n = Math.min(40, Math.max(1, Math.round(vol / per)));
        const r = Math.random;
        const ground = t.heightAt(at.x, at.z);
        while (n-- > 0) {
          const a = r() * Math.PI * 2, d = Math.sqrt(r()) * this.spread;
          const pos = new THREE.Vector3(at.x + Math.cos(a) * d, ground + this.drop * (0.8 + r() * 0.4), at.z + Math.sin(a) * d);
          const v = new THREE.Vector3((r() - 0.5) * 0.08, -0.3 - r() * 0.3, (r() - 0.5) * 0.08);
          const size = (0.0006 + Math.pow(r(), 3) * 0.0012) * K * CRUMB[this.mat];
          app.particles.emit(pos, v, 0, size, KEEP[this.mat], 0, this.mat);
        }
        this.poured = want;
      }
      if (this.state === 'pour' && this.poured >= this.total - 1e-12) this._settle();
    } else if (this.state === 'settle') {
      this.settleT += dt;
      if ((!app.particles.busy && !app.terrain.active) || this.settleT > 5) this.finish();
    }
  }

  _settle() {
    this.state = 'settle';
    this.settleT = 0;
    const m = this.app.journal.pending?.meta;
    if (m) m.volume = this.poured;
  }

  // what rolled off the heap: single stones round its foot (sand: none), the lumps lying on black topsoil — only seen, no volume; a record of
  // its own, so undo, redo and a saved project have the same ones (particles.js draws them while the heap is there and the ground under them)
  _strew() {
    const t = this.app.terrain, mat = this.mat, [rim, big, d0, d1] = STREW[mat] || []; if (!rim && !big) return;
    const R = mulberry32((Math.round(this.p.x * 1e4) * 73856093 ^ Math.round(this.p.z * 1e4) * 19349663) >>> 0), m = 1 / MODEL_SCALE, m3 = this.poured * MODEL_SCALE ** 3, k = Math.cbrt(m3 / 5), far = 2.4 * Math.cbrt(3 * this.poured / (Math.PI * MATERIALS[mat].repose)), pts = [];
    const edge = (c, s) => { for (let r = far; r > 0; r -= t.cell * 0.5) { const x = this.p.x + c * r, z = this.p.z + s * r; if (!t.inside(x, z)) continue; const i = t.index(x, z); if (t.loose[i] > 0.004 * m && t.topMat(i) === mat) return r; } return 0; };
    for (let n = Math.round((rim + big) * k); n > 0; n--) {
      const a = R() * 6.2832, c = Math.cos(a), s = Math.sin(a), e = edge(c, s), on = n <= Math.round(big * k); if (!e) continue;
      const r = on ? e * (R() < 0.67 ? 0.66 + 0.31 * R() : 0.1 + 0.56 * R()) : e + (R() < 0.6 ? 0.2 * R() : 0.2 + 0.4 * R()) * m, x = this.p.x + c * r, z = this.p.z + s * r; if (!t.inside(x, z)) continue; const i = t.index(x, z); if (t.conc[i] > 1e-6 || t.top[i] > 1e-6) continue;
      const d = on ? 30 + 90 * R() ** 2 : d0 + (d1 - d0) * R(); pts.push([+x.toFixed(5), +z.toFixed(5), Math.round(d), on ? 1 : 0, +t.heightAt(x, z).toFixed(5)]);
    }
    if (pts.length) this.app.objects.add({ type: 'strew', mat, pts });
  }

  // land everything, let the heap come to rest and commit
  finish() {
    const app = this.app;
    if (this.state === 'idle') return;
    if (this.state === 'pour') { this.state = 'settle'; }
    app.particles.flush();
    for (let i = 0; i < 60000 && app.terrain.active; i++) app.terrain.relax(1);
    const m = app.journal.pending?.meta;
    if (m) m.volume = this.poured;
    if (this.mode === 'deliver' && this.heap && this.poured > 0) this._strew();
    app.journal.commit(app.clock);
    this.state = 'idle';
    const v = app.terrain.materialVolumes()[this.mat] * MODEL_SCALE ** 3;
    if (this.poured > 0) app.ui?.toast(`${this.name}: ${(this.poured * MODEL_SCALE ** 3).toFixed(2).replace('.', ',')} м³ · на участке ${v.toFixed(2).replace('.', ',')} м³`);
    app.ui?.refresh();
  }

  // undo while pouring: nothing of it stays
  abort() {
    if (this.state === 'idle') return false;
    this.app.particles.flush();
    this.app.journal.cancel();
    this.state = 'idle';
    this.app.ui?.refresh();
    return true;
  }
}

export { DELIVERY };
