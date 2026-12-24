import * as THREE from 'three';
import { KT as K, MODEL_SCALE } from '../config.js';
import { lumpAt, lumpSize, lumpBase, lumpThick, lumpExtent, leverOff, edgeNear } from '../world/lumps.js';
import { materialTint } from '../world/soilColor.js';

// crumb size and how many stay visible on top, per material (soil, sand, 5–20, 20–40)
const CRUMB = [1, 0.55, 0.8, 1.45], KEEP = [0.32, 0, 0, 0];   // only soil leaves clods on top
const CONC = 9;              // fresh concrete on the blade (material id of the tint)
CRUMB[CONC] = 1.3; KEEP[CONC] = 0;

// Scoop workflow, shared by the hand shovel and the excavator bucket:
//   swipe on the ground  → the blade cuts a layer (bite) along the swipe until
//                          it is full, then lifts with the soil on it
//   touch somewhere      → the loaded implement follows the finger
//   release              → it tips and the soil pours onto the ground
// One swipe + its dump = one "scoop" in the journal (undoable as a whole).
// The implement (shovel / excavator) supplies sizes, reach and poses:
//   spec, bite, name, clampReach(p), initialDir(p, camDir), digDir(p, dragDir),
//   poseDig(p, dir, cutY, first), poseAim(p, dir, groundY), poseDump(dir),
//   poseRest(p, dir), fill, bladePoint(u, v), bladeNormal(), visibleNow
export class ScoopTool {
  constructor(app, imp) {
    this.app = app;
    this.imp = imp;
    this.state = 'idle';
    this.load = 0;
    this.last = null;
    this.dir = new THREE.Vector2(0, -1);
    this.dumpT = 0;
    this.emitted = 0;
    this.settleT = 0;
    this.lastP = new THREE.Vector3(0, 0.05, 0);
    this.path = [];
  }

  get spec() { return this.imp.spec; }
  get capacity() { return this.spec.capacity; }
  get busy() { return this.state !== 'idle'; }

  // ---- input -------------------------------------------------------------------
  down(p) {
    const { app, imp } = this;
    p = imp.clampReach(p.clone());
    if (this.state === 'loaded') { this.state = 'aim'; this.aim(p, true); return true; }
    // (the last throw still landing: it lands at once — the next cut does not wait for it)
    if (this.state === 'dump' || this.state === 'settle') this.finish(true);
    if (this.state !== 'idle') return true;
    const camDir = new THREE.Vector3();
    app.camera.getWorldDirection(camDir);
    this.dir.copy(imp.initialDir(p, new THREE.Vector2(camDir.x, camDir.z).normalize()));
    app.journal.begin('scoop', { tool: imp.name, bite: imp.bite }, app.clock);
    app.terrain.resetTake(); this._loadShown = null;   // remember which layer the blade cuts (colour of the load)
    this.snap = app.journal.pending.snap;
    this.load = 0;
    this.path = []; this.bits = []; this.hard = 0; this._edgeN = null; app.lumpView?.lid(); this._broke = this._far = this._upWait = false; this.blow = null; this._near = this.imp.name === 'shovel' ? [80, 160, 250].find((d) => this._thin(this._openLump(p, d))) || 0 : 0; this._skim = this._near > 0; this._met = false; this._from = p.clone();
    this.state = 'dig';
    this.last = p.clone();
    // the blade scrapes level: one cut height for the whole stroke
    this.cutY = this._snapHeight(p.x, p.z) - imp.bite;
    app.sfx.play(this.imp?.kind === 'scoop' ? 'gravel_dig' : 'shovel_dig');
    app.sfx.scrapeStart('rake_loop');
    this._pose(p, true);
    this._stamp(p);
    return true;
  }

  move(p) {
    p = this.imp.clampReach(p.clone());
    if (this.state === 'aim') { this.aim(p, true); return; }
    if (this.state !== 'dig') return;
    if (this.blow) { this._go = p.clone(); return; }   // (knocking at an edge: on to the finger when it is off)
    const d = new THREE.Vector2(p.x - this.last.x, p.z - this.last.z);
    const len = d.length();
    const step = this.app.terrain.cell * 0.6;
    if (len < step) { this._pose(p); return; }
    d.divideScalar(len);
    this.dir.copy(this.imp.digDir(p, d, this.dir));
    const n = Math.ceil(len / step);
    const q = new THREE.Vector3();
    let speed = 0;
    for (let k = 1; k <= n && this.state === 'dig' && !this.blow; k++) {
      q.lerpVectors(this.last, p, k / n);
      speed += this._stamp(q);
    }
    this.app.sfx.scrapeLevel(Math.min(1, speed / this.capacity * 25 + 0.15));
    if (this.blow) { this._go = p.clone(); this.last.copy(q); return; }
    this.last.copy(p);
    if (this.state === 'dig') this._pose(p);
  }

  up() {
    if (this.state === 'dig') { if (this.blow) this._upWait = true; else this._lift(); }   // (a quick swipe: the blows are played out)
    else if (this.state === 'aim') this._startDump();
  }

  // a second finger arrived: stop cutting but keep what is on the blade
  interrupt() {
    if (this.state === 'dig') this._lift();
    else if (this.state === 'aim') this.state = 'loaded';
  }

  aim(p, finger = false) {
    const app = this.app;
    // (the finger on a truck's body: the load is thrown in over its side — held over the top of the sides there)
    const tr = finger && this.imp.name === 'shovel' ? app.machineTool?.truckAim?.(app.gestures?.ray?.ray) : null;
    if (tr) p = tr;
    this.lastP.copy(p);
    const h = tr ? tr.y : app.terrain.inside(p.x, p.z) ? app.terrain.heightAt(p.x, p.z) : 0;
    this.aimY = h;
    this.imp.poseAim(p, this.dir, h);
  }

  // ---- internals -------------------------------------------------------------------
  _snapHeight(x, z) {
    const t = this.app.terrain, s = this.snap;
    let cx = Math.min(Math.max(t.toCellX(x), 0), t.rx - 1e-4), cz = Math.min(Math.max(t.toCellZ(z), 0), t.rz - 1e-4);
    const ix = Math.floor(cx), iz = Math.floor(cz), fx = cx - ix, fz = cz - iz, n = t.nx, i = iz * n + ix;
    const H = (k) => s.nat[k] + s.loose[k];
    return (H(i) * (1 - fx) + H(i + 1) * fx) * (1 - fz) + (H(i + n) * (1 - fx) + H(i + n + 1) * fx) * fz;
  }

  // cut height at a point: the stroke's level, but inside the setting-out
  // never below the design grade (when "stop at design grade" is on)
  _cutAt(p) {
    const app = this.app;
    let y = Math.max(this.cutY, app.terrain.floorY);
    if (app.settings.stopAtGrade) { const g = app.gradeAt(p.x, p.z); if (g !== null) y = Math.max(y, g); }
    return y;
  }

  _stamp(p) {
    const app = this.app, t = app.terrain;
    if (!t.inside(p.x, p.z)) return 0;
    // (put down up to 250 mm short of it the blade slides up to it; drawn away from it — it digs as ever)
    if (this._skim && !this._met && Math.hypot(p.x - this._from.x, p.z - this._from.z) > 0.1 / MODEL_SCALE && !lumpAt(app, p.x, p.z, this._near / 1000 / MODEL_SCALE)) this._skim = false;
    this._bit(p); if (this._skim) return 0;
    const cutY = this._cutAt(p);
    const got = t.carve(p.x, p.z, this.dir.x, this.dir.y, this.spec, cutY, this.capacity - this.load, t.take.c > 0);
    if (got > 0) {
      this.load += got;
      // the heap on the blade is what it cut (sand / stone / soil) from the first bite
      const m = t.takenMaterials(), k = t.takenConcrete() > 0 ? 9 : m.indexOf(Math.max(...m));
      if (k !== this._loadShown && this.imp.setLoad) { this._loadShown = k; this.imp.setLoad(k, t.takenDepth()); }
      if (this.path.length === 0 || Math.hypot(p.x - this.path[this.path.length - 1][0], p.z - this.path[this.path.length - 1][1]) > 0.002) {
        this.path.push([+p.x.toFixed(5), +p.z.toFixed(5), +cutY.toFixed(5)]);
      }
      // a few crumbs kicked up by the blade (visual only, no volume)
      if (Math.random() < 0.5) {
        const v = new THREE.Vector3(this.dir.x * 0.12 + (Math.random() - 0.5) * 0.1, 0.25 + Math.random() * 0.2, this.dir.y * 0.12 + (Math.random() - 0.5) * 0.1);
        app.particles.emit(new THREE.Vector3(p.x, t.heightAt(p.x, p.z) + 0.001, p.z), v, 0, 0.0006 * K, 0);
      }
    }
    this.imp.fill = this.load / this.capacity;
    if (this.load >= this.capacity * 0.995) this._lift();
    return got;
  }

  // set concrete spilt on the ground (world/lumps.js; the owner, 2026-12-22: «лопата тоже не убирает»): a piece ≤ 300 mm across is slid onto
  // the blade — up to 12 kg, four of them; the edge of a bigger one is knocked off in
  // pieces 100–200 mm: a thin one (≤ 40 mm) at once, a thicker after 1–3 blows of the blade (one for every 40 mm; over 40 mm it only rang and stood in scraps on
  // pillars of soil — the owner, 2026-12-24: «снова не убирается лопатой»); over 160 mm — told of the crowbar as it is lifted (`hard`)
  // (a stroke at concrete lying open skims: it takes the concrete, not the soil — cleared, a dab left a pit half a metre deep where it had lain, 441)
  _thin(r) { return !!r && lumpThick(r) <= 0.16 / MODEL_SCALE; }   // (a thicker one is not for the shovel: the soil by it is dug as ever)
  _openLump(p, pad) {
    const app = this.app, mm = 1 / 1000 / MODEL_SCALE, r = app.lumpView && lumpAt(app, p.x, p.z, pad * mm); if (!r || app.lumpView.isHeld(r.id)) return null;
    return this._covered(r, p.x, p.z) ? null : r;
  }
  // (soil over it there — by its cell nearest the point, not by its highest: a dab open in its middle, its rim under the soil at the slab — that is dug off it first)
  _covered(r, x, z) {
    const m = this.app.lumpView.meshes.get(r.id), mm = 1 / 1000 / MODEL_SCALE; if (!m) return false;
    const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), at = (c) => [m.position.x + (c[0] * cs + c[1] * sn) * mm, m.position.z + (c[1] * cs - c[0] * sn) * mm]; let b = null, bd = Infinity;
    for (const c of r.cells) { const [cx, cz] = at(c), d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; b = c; } }
    const [cx, cz] = at(b); return m.position.y + (b[2] + (b[3] || 0)) * mm < this.app.terrain.heightAt(cx, cz) - 15 * mm;
  }
  _bit(p, knocked = false) {
    const app = this.app, LV = app.lumpView; if (!LV || this.imp.name !== 'shovel' || this.bits.length >= 4) return;
    const mm = 1 / 1000 / MODEL_SCALE, kg = (r) => lumpSize(r).vol * 2300, on = this.bits.reduce((a, b) => a + b.kg, 0), r = lumpAt(app, p.x, p.z, 40 * mm);
    if (!r || !this._openLump(p, 40)) return; this._met = true; this._skim ||= this._thin(r);
    const fits = (q) => Math.min(lumpExtent(q, this.dir.x, this.dir.y), lumpExtent(q, -this.dir.y, this.dir.x)) <= 300 * mm && lumpSize(q).r <= 230 * mm;
    let id = null;
    if (fits(r) && kg(r) <= 12) { if (on + kg(r) > 12) return; id = r.id; }
    else {
      const e = edgeNear(r, p.x, p.z); if (!e || e.d > 90 * mm) { this._far = true; this._ring(p); return; }   // (its middle: it rings there, it comes off from the edge)
      if (this._covered(r, e.x, e.z)) { this._skim = false; return; }
      if (e.h > 160) { this.hard++; this._ring(p); return; }
      // (one prising a hand's breadth on: the blade has gone 60 mm since the last)
      if (this._edgeN && Math.hypot(this._edgeN.x - p.x, this._edgeN.z - p.z) < 60 * mm) return; this._edgeN = { x: p.x, z: p.z };
      if (e.h > 40 && !knocked) { this.blow = { id: r.id, p: p.clone(), e, n: Math.ceil(e.h / 40) - 1, k: 0, t: 0 }; return; }
      leverOff(app, r.id, e, Math.random, { R: 60 + Math.random() * 50 }); this._broke = true; app.sfx.play('debris', { vol: 0.3, gap: 0.2 });
      const c = leverOff.off.map((k) => app.objects.get(k)).filter((q) => q && fits(q) && on + kg(q) <= 12).sort((a, b) => kg(b) - kg(a))[0]; if (!c) return; id = c.id;
      LV.update(1e-6);
    }
    const q = app.objects.get(id), m = LV.meshes.get(id); if (!m) return;
    // (its place: clear of the others — two of 200–300 mm, four small ones; else on one of them; no room — it is left lying)
    const wide = lumpSize(q).r, W = (u, v) => this.imp.bladePoint(u, v, new THREE.Vector3()), at = [[0, 0.45], [-0.5, 0.25], [0.5, 0.25], [0.5, 0.75], [-0.5, 0.75], [0, 0.9]], over = ([u, v]) => { const p = W(u, v); return this.bits.filter((b) => p.distanceTo(W(b.u, b.v)) < 0.8 * (b.r + wide)); };
    if (wide > 100 * mm && this.bits.filter((b) => b.r > 100 * mm).length >= 2) return;
    let k = 0, pl = at.find((a) => !over(a).length), under = []; if (!pl) { pl = at.map((a) => [a, over(a)]).sort((a, b) => a[1].length - b[1].length || a[1][0].lv - b[1][0].lv)[0]; under = pl[1]; pl = pl[0]; k = 1 + Math.max(...under.map((b) => b.lv)); if (k > 2) return; }
    this.bits.push({ id, kg: kg(q), u: pl[0], v: pl[1], r: wide, lv: k, on: under.map((b) => b.id), lean: k ? 0.09 + Math.random() * 0.05 : 0, t: 0, p: m.position.clone(), q: m.quaternion.clone() });
    LV.holds.push({ id, by: 'shovel', st: 'blade' }); LV.stain(q); LV.lid();
    app.sfx.play('stone', { at: m.position, vol: 0.4, gap: 0.1 });
  }
  // (the pan is dished: its steel is up to 120 mm under the flat of `bladePoint` — a piece on a clean blade hung over it. How far, once a piece: under its middle, and at its
  // rim, where it bears on the pan's sides — up to 14 mm over the middle)
  _steel(b, n) {
    const mm = 1 / 1000 / MODEL_SCALE, P = this.imp.bladePoint(b.u, b.v, new THREE.Vector3()); if (b.low === undefined) {
      const rc = (this._rc ||= new THREE.Raycaster()), root = this.imp.root, up = 250 * mm, w = this.imp.spec.width * 0.4, l = this.imp.spec.length * 0.35; root.updateMatrixWorld(true);
      const at = (u, v) => { const Q = this.imp.bladePoint(u, v, new THREE.Vector3()); rc.set(Q.addScaledVector(n, up), n.clone().negate()); const q = rc.intersectObject(root, true).find((k) => k.object.visible && k.object !== this.imp.load); return q ? up - q.distance : null; };
      const c = at(b.u, b.v), rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => at(b.u + x * 0.6 * b.r / w, b.v + y * 0.6 * b.r / l)).filter((h) => h != null);
      b.low = c == null ? 0 : Math.max(c, Math.min(c + 14 * mm, ...(rim.length ? [Math.max(...rim)] : [c])));
    }
    return P.addScaledVector(n, b.low);
  }
  // the blows at a thick edge: the blade back 100 mm and in under it in 0,13 s, a blow every 0,3 s, grey crumbs from under it; the last one — the piece comes off
  _knock(dt) {
    const b = this.blow, app = this.app, mm = 1 / 1000 / MODEL_SCALE; b.t += dt; const u = b.t / 0.3, back = (u < 0.57 ? u / 0.57 : Math.max(0, 1 - (u - 0.57) / 0.43)) * 100 * mm, L = this.imp.spec.length * 0.28;
    const q = new THREE.Vector3(b.e.x - this.dir.x * (L + back), 0, b.e.z - this.dir.y * (L + back)); this.imp.poseDig(q, this.dir, app.terrain.heightAt(b.e.x, b.e.z), false);
    if (u < 1) return; b.t = 0; b.k++; this._ring(b.p); const y = app.terrain.heightAt(b.e.x, b.e.z) + b.e.h * 0.5 * mm;
    for (let i = 0; i < 7; i++) app.particles.emit(new THREE.Vector3(b.e.x, y, b.e.z), new THREE.Vector3(-this.dir.x * 0.1 + (Math.random() - 0.5) * 0.16, 0.1 + Math.random() * 0.14, -this.dir.y * 0.1 + (Math.random() - 0.5) * 0.16), 0, (2 + Math.random() * 3) * mm, 0, 0, 0, false, [1.5, 1.46, 1.38]);
    if (b.k < b.n) return; this.blow = null; this._edgeN = null; if (app.objects.get(b.id)) this._bit(b.p, true);
    if (this.bits.length >= 4 || this.bits.reduce((a, c) => a + c.kg, 0) > 9) { this._lift(); return; }
    if (this._go) { const g = this._go; this._go = null; this.move(g); }
    if (this._upWait && !this.blow && this.state === 'dig') this._lift();
  }
  _ring(p) { this.app.sfx.play('metal_hit', { vol: 0.35, at: p, gap: 0.35 }); }
  // the pieces on the blade: slid on in 0,2 s, then with it
  _bitsPose(dt) {
    const LV = this.app.lumpView; if (!this.bits?.length || !LV) return;
    const n = this.imp.bladeNormal(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0);
    for (const b of this.bits) { const m = LV.meshes.get(b.id), r = this.app.objects.get(b.id); if (!m || !r) continue; b.t = Math.min(0.2, b.t + dt);
      const u = b.t / 0.2, P = this._steel(b, n), rc = (this._rc ||= new THREE.Raycaster());
      { const h = this.imp.load; if (h?.visible) { h.updateWorldMatrix(true, false); rc.set(P.clone().addScaledVector(n, 0.25 / MODEL_SCALE), n.clone().negate()); const q = rc.intersectObject(h, false)[0]; if (q && q.distance < 0.25 / MODEL_SCALE) P.copy(q.point); } }   // (on the soil on the blade)
      // (over what it lies on: its underside clear of their tops)
      for (const id of b.on) { const o = LV.meshes.get(id); if (!o) continue; o.updateMatrixWorld(true); rc.set(P.clone().addScaledVector(n, 0.3 / MODEL_SCALE), n.clone().negate()); const q = rc.intersectObject(o, false)[0]; if (q && q.distance < 0.3 / MODEL_SCALE) P.copy(q.point); }   // (on the highest of them)
      P.addScaledVector(n, (b.on.length ? 0.002 : -0.004) / MODEL_SCALE - lumpBase(r) + Math.sin(b.lean) * b.r * 0.15); m.position.lerpVectors(b.p, P, u);
      m.quaternion.copy(b.q).slerp(new THREE.Quaternion().setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, (r.yaw || 0) + b.id)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), b.lean)), u); }
  }
  // off the blade: into the truck's body under it, else onto the ground where it is tipped, side by side
  _dropBits(landed = false) {
    const app = this.app, LV = app.lumpView, T = app.machineTool?.truck, t = app.terrain; if (!this.bits?.length) return;
    for (const [k, b] of this.bits.entries()) {
      LV.holds = LV.holds.filter((h) => h.id !== b.id); const r = app.objects.get(b.id), m = LV.meshes.get(b.id); if (!r || !m) continue;
      const a = k * 2.4 + b.id, d = k ? 0.13 / MODEL_SCALE : 0, x = t.clampX(this.lastP.x + Math.cos(a) * d), z = t.clampZ(this.lastP.z + Math.sin(a) * d), sz = lumpSize(r);
      const q = T?.bed && T.root.visible && T.tip < 0.05 ? T.bed.worldToLocal(new THREE.Vector3(x, this.lastP.y, z)) : null;
      if (q && q.x > T.x0 && q.x < T.x0 + T.hx && Math.abs(q.z) < T.hz / 2) {
        app.objects.update(b.id, { at: 'truck', tx: +q.x.toFixed(6), ty: +(T.floor + Math.max(0, (T._hAt?.(q.x, q.z) || 0) - sz.h * 0.35)).toFixed(6), tz: +q.z.toFixed(6), yaw: 0, tilt: undefined });
        T.load = (T.load || 0) + sz.vol / MODEL_SCALE ** 3 / (T.cap || 1); app.sfx.play('stone', { at: m.position, vol: 0.5 });
      } else { const y = +t.heightAt(x, z).toFixed(6); app.objects.update(b.id, { at: 'ground', x: +x.toFixed(6), z: +z.toFixed(6), y, tilt: undefined }); if (landed) { m.position.set(x, y, z); LV.fall.delete(b.id); } }
      // (one by one down the blade and off its lip — not all at once, with no jump: the realist, 427)
      if (!landed) { const imp = this.imp, mw = m.position.clone().sub(imp.bladePoint(b.u, b.v, new THREE.Vector3())), q0 = m.quaternion.clone(), n0 = imp.bladeNormal(new THREE.Vector3());
        LV.slideOff(b.id, k * 0.11, () => { const dq = new THREE.Quaternion().setFromUnitVectors(n0, imp.bladeNormal(new THREE.Vector3())); return { p: imp.bladePoint(b.u, b.v, new THREE.Vector3()).add(mw.clone().applyQuaternion(dq)), q: dq.multiply(q0) }; },
          () => { const e = [-1.2, 1.2].map((u) => imp.bladePoint(u, b.v, new THREE.Vector3())).sort((p1, p2) => p1.y - p2.y)[0]; return e.addScaledVector(imp.bladeNormal(new THREE.Vector3()), mw.length()); }, (r1) => (r1.at === 'truck' && T?.bed ? { p: T.bed.localToWorld(new THREE.Vector3(r1.tx, r1.ty, r1.tz)), q: T.root.quaternion.clone() } : (() => { const P = LV.pose(r1); return { p: new THREE.Vector3(r1.x, P.y, r1.z), q: P.q }; })())); }
    }
    this.bits = []; LV.lid();
  }

  _pose(p, first = false) {
    const t = this.app.terrain;
    // (skimming: flat on the ground, or on the top of a dab over its middle — not at the depth of a cut)
    if (this._skim && t.inside(p.x, p.z)) { const mm = 1 / 1000 / MODEL_SCALE, x = p.x + this.dir.x * this.imp.spec.length * 0.28, z = p.z + this.dir.y * this.imp.spec.length * 0.28, on = this._far && this.app.lumpView.topAt(x, z); this.imp.poseDig(p, this.dir, (on ? on.p.y : t.heightAt(x, z)), first); return; }
    const cutY = t.inside(p.x, p.z) ? Math.min(this._cutAt(p), this._snapHeight(p.x, p.z)) : 0;
    this.imp.poseDig(p, this.dir, cutY, first);
  }

  _lift() {
    const app = this.app;
    app.sfx.scrapeStop();
    this.blow = null; this._go = null; this._upWait = false;
    if (this.hard && !this.bits.length) app.ui?.toast('Бетон толще 16 см лопатой не взять: его отбивают ломом или снимают ковшом');
    else if (this._far && !this.bits.length && !this._broke) app.ui?.toast('Застывший бетон откалывают с края: начните движение от кромки');
    if (this.load <= 1e-9 && !this.bits.length) {
      // nothing cut (e.g. touched the tray floor): drop the empty action
      // (a piece knocked off and not picked up: that is done)
      if (this._broke) app.journal.commit(app.clock); else app.journal.cancel();
      this.state = 'idle';
      this._rest(this.last || this.lastP);
      return;
    }
    this.state = 'loaded';
    this.depth = app.terrain.takenDepth();
    // what is on the blade: share of each material (cut top-down: sand, stone, soil…)
    const m = app.terrain.takenMaterials();
    while (m.length <= CONC) m.push(0);
    m[CONC] = app.terrain.takenConcrete();   // fresh concrete: poured back as concrete
    const sum = m.reduce((a, b) => a + b, 0) || 1;
    this.share = m.map((x) => x / sum);
    this.mat = this.share.indexOf(Math.max(...this.share));
    const soil = this.share.slice(0, CONC);
    this.soilMat = soil.indexOf(Math.max(...soil));
    this.concOut = 0;
    if (this.imp.setLoad) this.imp.setLoad(this.mat, this.depth); else if (this.imp.loadMat) materialTint(this.mat, this.depth, this.imp.loadMat.color);
    this._loadShown = null;
    this.lastP.copy(this.last);
    this.aim(this.last);
    app.onShovelState?.();
  }

  _startDump() {
    this.state = 'dump';
    this.dumpT = 0;
    this.emitted = 0;
    this.total = this.load <= 1e-9 ? 1 : Math.round(70 + 170 * Math.min(1, this.load / this.capacity));
    const app = this.app;
    this.imp.poseDump(this.dir, this.lastP);
    app.sfx.pour(Math.min(1, this.load / this.capacity), 'soil_dump');
    const m = app.journal.pending?.meta;
    if (m) { m.path = this.path; m.dump = [+this.lastP.x.toFixed(5), +this.lastP.z.toFixed(5)]; m.volume = this.load; }
    app.onShovelState?.();
  }

  _rest(p) { this.imp.poseRest(p, this.dir); }

  // the concrete on the blade slides off as a soft lump where it is tipped
  _dropConc() {
    if (!(this.concOut > 0)) return;
    const t = this.app.terrain;
    t.depositConc(t.clampX(this.lastP.x), t.clampZ(this.lastP.z), this.concOut, 0.0045 * K, 0);   // it slumps while the shovel settles
    this.concOut = 0;
  }

  // material of the crumb at fraction f of the load: the main material comes out
  // last, so a shovel of sand leaves sand on top even with some soil in it
  _matAt(f) {
    const sh = this.share || [1], main = this.mat || 0;
    let acc = 0;
    for (let k = 0; k < sh.length; k++) { if (k === main) continue; acc += sh[k]; if (f < acc) return k; }
    return main;
  }

  update(dt) {
    const app = this.app;
    this._bitsPose(dt); if (this.state === 'dig' && this.blow) this._knock(dt);
    if (this.state === 'dump') {
      this.dumpT += dt;
      const s = this.imp;
      // (pieces of concrete on it: held at ~50° till the last has slid off, then right over)
      if (s.name === 'shovel' && s.target) { const wait = this.bits.length || [...(app.lumpView?.chute.values() || [])].some((c) => c.t < 0); if (wait) { s.target.roll = 0.9; this._held = true; } else if (this._held) { s.target.roll = 1.75; this._held = false; } }
      if (this.dumpT > (s.dumpDelay ?? 0.12)) {
        const want = Math.min(this.total, Math.floor((this.dumpT - (s.dumpDelay ?? 0.12)) / (s.dumpTime ?? 0.38) * this.total));
        if (this.bits.length && (this.dumpT > 0.35 || Math.acos(Math.max(-1, Math.min(1, s.bladeNormal(new THREE.Vector3()).y))) > 0.55)) this._dropBits();   // (they go when it is tipped past 30°)
        const per = this.load / this.total;
        const n = new THREE.Vector3();
        s.bladeNormal(n);
        while (this.emitted < want) {
          const r = Math.random;
          const pos = s.bladePoint(r() * 2 - 1, r());
          const v = n.clone().multiplyScalar((0.05 + r() * 0.08) * Math.sqrt(K)).add(new THREE.Vector3((r() - 0.5) * 0.08, -0.05, (r() - 0.5) * 0.08));
          // the load is poured material by material in proportion
          const mat = this._matAt(this.emitted / this.total);
          if (mat === CONC) {
            // concrete falls as a lump (its volume goes in below); these are only splashes
            this.concOut += per;
            if (r() < 0.35) app.particles.emit(pos, v, 0, (0.0009 + Math.pow(r(), 2) * 0.0016) * K, 0, 0, CONC);
            this.emitted++;
            continue;
          }
          app.particles.emit(pos, v, per, (0.0007 + Math.pow(r(), 3) * 0.0014) * K * (s.crumbScale ?? 1) * CRUMB[mat], KEEP[mat], this.depth || 0, mat);
          this.emitted++;
        }
        s.fill = Math.max(0, 1 - this.emitted / this.total) * (this.load / this.capacity);
        this._dropConc();
      }
      if (this.emitted >= this.total && !this.bits.length && ![...(app.lumpView?.chute.values() || [])].some((c) => c.t < 0)) {
        this.state = 'settle';
        this.settleT = 0;
        s.fill = 0;
        this.load = 0;
        this._rest(new THREE.Vector3(this.lastP.x - this.dir.x * 0.025 * K, 0, this.lastP.z - this.dir.y * 0.025 * K));
        app.onShovelState?.();
      }
    } else if (this.state === 'settle') {
      this.settleT += dt;
      // (thrown into a truck: till what came over its sides has fallen too)
      if ((!app.particles.busy && !app.terrain.active && !app.machineTool?.truck?.settling) || this.settleT > 6) this.finish();
    }
  }

  // land everything, let the pile come to rest and commit the scoop
  finish(quick = false) {
    const app = this.app;
    if (this.state === 'dump') {
      this._dropBits(true);
      // emit what is left instantly
      // pour the rest straight onto the chosen spot (the model may still be on its way)
      const rest = this.load * (this.total - this.emitted) / this.total;
      const t = app.terrain;
      const x = t.clampX(this.lastP.x), z = t.clampZ(this.lastP.z);
      const rc = rest * (this.share?.[CONC] || 0);
      this.concOut = (this.concOut || 0) + rc;
      this._dropConc();
      if (rest - rc > 0 && !app.particles.tryCatch(new THREE.Vector3(this.lastP.x, (this.aimY ?? 0) + 1e-4, this.lastP.z), rest - rc, this.soilMat || 0, true)) t.deposit(x, z, rest - rc, 0.004 * K, this.depth || 0, this.soilMat || 0);
      this.emitted = this.total;
    }
    if (this.state === 'dump' || this.state === 'settle') {
      app.particles.flush();
      // (in a truck: it comes to rest in its body now, what runs over the sides lands now — all in this one action)
      const T = app.machineTool?.truck;
      for (let i = 0; i < 20 && T?.settling; i++) { T.update(1 / 30); app.machineTool._overTop(); app.particles.flush(); }
      // (the next cut started: what is still sliding goes on in the frames after — a long loop here froze the game)
      const t0 = performance.now();
      for (let i = 0; i < 40000 && app.terrain.active && (!quick || performance.now() - t0 < 4); i++) app.terrain.relax(1);
      // tipped concrete: let it slump, then it stays (undo stays exact)
      for (let i = 0; i < 60 && app.terrain.cActive; i++) app.terrain.concStep(1 / 30, 2);
      app.terrain.cActive = null;
      app.journal.commit(app.clock);
      this.state = 'idle';
      this.load = 0;
      this.imp.fill = 0;
      app.onShovelState?.();
    }
  }

  _letGo() { const LV = this.app.lumpView, ids = new Set((this.bits || []).map((b) => b.id)); if (ids.size) LV.holds = LV.holds.filter((h) => !ids.has(h.id)); this.bits = []; }

  // undo while the scoop is still in progress
  abort() {
    if (this.state === 'dump' || this.state === 'settle') { this.finish(); return false; }
    if (this.state === 'aim' && this.app.gestures?.mode === 'tool') { this.state = 'loaded'; this.aim(this.lastP); return true; }
    if (this.state !== 'idle') {
      this.app.sfx.scrapeStop();
      this._letGo(); this.app.journal.cancel();
      this.state = 'idle';
      this.load = 0;
      this.imp.fill = 0;
      this._rest(this.lastP);
      this.app.onShovelState?.();
      return true;
    }
    return false;
  }
}
