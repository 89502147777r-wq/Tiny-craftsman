// Machines and the units lying about (380, the owner: «делай все» on the realist's list): a block is nothing to a machine (27 kg
// against 3 t) — what is not held is shoved along by whatever of the machine meets it (the bucket's edge, the body, a wheel), turned
// its face to the edge as it goes, a few in a row shoved by each other; an excavator's track does not shove — it comes down on it and
// crushes it; a wheel shoves first, runs over what is low (≤ 0,3 of its radius: a brick flat) or pinned, crushing a block it climbs.
// Held — no shove: a unit with anything on it, one on a bed of mortar or glue that has set, a wall's unit; the machine stops at it as
// before (`machineTool._fits`). Moved units are drawn moved at once (`wallView.moveUnits`) and written to the store when the shoving
// has stopped for half a second — one step of the journal.
import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { boxOf } from './freeBrick.js';
import { mulberry, rubbleRect } from '../world/rubble.js';

const R = (m) => m / MODEL_SCALE, MM = (mm) => mm / 1000 / MODEL_SCALE;
// (the bed sets: mortar (≥ 6 mm) and thin-bed glue — seconds of the project clock, on the scale of the concrete's (its 28 days in 300 s))
export const SHOVE = { cureMortar: 120, cureGlue: 30, settle: 0.5, chain: 6, step: MM(5), turn: R(0.45), wheelR: { loader: R(0.4), truck: R(0.5) } };

// does a rectangle (centre, its long axis (fx, fz), half sizes ha × hb) overlap a box (b: x, z, ux, uz, hl, hw), grown by m?
export function overlapRB(cx, cz, fx, fz, ha, hb, b, m = 0) {
  const dx = b.x - cx, dz = b.z - cz;
  for (const [ax, az] of [[fx, fz], [-fz, fx], [b.ux, b.uz], [-b.uz, b.ux]]) {
    const d = Math.abs(dx * ax + dz * az);
    const ra = (ha + m) * Math.abs(fx * ax + fz * az) + (hb + m) * Math.abs(-fz * ax + fx * az);
    const rb = b.hl * Math.abs(b.ux * ax + b.uz * az) + b.hw * Math.abs(-b.uz * ax + b.ux * az);
    if (d >= ra + rb) return false;
  }
  return true;
}
const overlapBB = (a, b, shrink = 0) => overlapRB(a.x, a.z, a.ux, a.uz, a.hl - shrink, a.hw - shrink, b);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Shove {
  constructor(mt) { this.mt = mt; this.app = mt.app; this.moved = new Map(); this.idle = 0; this.n = 0; this.crushed = 0; this.ran = 0; }
  // (the grid of the masonry's boxes — made again from the store when it changes: what is shoved and not yet written put back where it is)
  get grid() {
    this.mt._obstTop(0, 0, false); const g = this.mt._wg;
    if (g && g !== this._g) { this._g = g; if (this.moved.size) for (const l of g.values()) for (const b of l) { const mv = b.u && this.moved.get(b.u.id); if (mv && !b._re) { b._re = true; const x0 = b.x, z0 = b.z, yaw = 2 * Math.atan2(mv.q[1], mv.q[3]); Object.assign(b, { x: mv.p[0], z: mv.p[2], yaw, ux: Math.cos(yaw), uz: -Math.sin(yaw) }); const h = (b.top - b.bot) / 2; b.bot = mv.p[1] - h; b.top = mv.p[1] + h; this._regrid(b, x0, z0); } } }
    return g;
  }
  _cells(x, z, r) { const C = R(2), out = []; for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) out.push(i * 65536 + j); return out; }
  _near(x, z, r) { const g = this.grid, s = new Set(); for (const k of this._cells(x, z, r)) for (const b of g?.get(k) || []) s.add(b); return s; }
  _regrid(b, x0, z0) {
    const g = this.grid, r = Math.hypot(b.hl, b.hw) + R(0.05);
    for (const k of this._cells(x0, z0, r)) { const l = g.get(k); if (l) { const i = l.indexOf(b); if (i >= 0) l.splice(i, 1); } }
    for (const k of this._cells(b.x, b.z, r)) { let l = g.get(k); if (!l) g.set(k, (l = [])); l.push(b); }
  }
  // is the unit free to go — not a wall's, nothing on it, its bed (if any) still fresh?
  loose(b) {
    const u = b.u;
    if (!u || u.wall != null || u.lintel || u.kind === 'prop' || !u.p) return false;
    const bed = u.bedT || 0;
    if (bed > MM(1) && this.app.clock - (u.t ?? -1e9) >= (bed >= MM(6) ? SHOVE.cureMortar : SHOVE.cureGlue)) return false;
    for (const o of this._near(b.x, b.z, Math.hypot(b.hl, b.hw) + R(0.1))) if (o !== b && Math.abs(o.bot - b.top) < MM(40) && overlapBB(o, b, MM(5))) return false;
    return true;
  }
  // the machine's outline at a pose: its parts as rectangles, `wheel` — a track or a tyre (what crushes and runs over), `clear` — how high
  // over the ground a part is (what is lower passes under it: a block between the excavator's tracks, under its frame); the loader's
  // front metre (its bucket) only meets what stands over the bucket's bottom (`over`, world). The realist (380-3): only the tracks and
  // the tyres crush — the track shoe 0,6 m, a tyre 0,3 (the truck's rear pairs 0,6); the loader's belly 0,2 m over the ground
  _rects(kind, x, z, yaw) {
    const mt = this.mt, fx = Math.cos(yaw), fz = -Math.sin(yaw), lx = fz, lz = -fx, LD = mt._loaderDims(), ET = mt.exc?.track;
    const [a0, a1, hb] = kind === 'truck' ? [-2.35, 2.35, 0.9] : kind === 'excavator' ? (ET ? [ET.x0 * MODEL_SCALE, ET.x1 * MODEL_SCALE, ET.w * MODEL_SCALE / 2] : [-2.3, 0.4, 0.8]) : LD ? [LD.a0, LD.a1, LD.hb] : [-1.5, 1.5, 0.9];
    const bA = LD?.bucketA ?? 0.95, bucketY = kind === 'loader' && mt.loader?.loaded ? mt.loader.lowWorld(new THREE.Vector3()).y : null;
    // [along from, to, across from, to, clear (m), wheel]
    const parts = [];
    const sides = (r0, r1, w, clearMid) => { parts.push([r0, r1, hb - w, hb, 0, true], [r0, r1, -hb, -hb + w, 0, true], [r0, r1, -hb + w, hb - w, clearMid, false]); };
    if (kind === 'excavator') sides(a0, a1, Math.min(0.6, hb * 0.5), 0.45);
    else if (kind === 'truck') { sides(1.25, 1.95, 0.3, 0.3); sides(-2.0, -0.6, 0.6, 0.3); parts.push([1.95, a1, -hb, hb, 0.3, false], [-0.6, 1.25, -hb, hb, 0.3, false], [a0, -2.0, -hb, hb, 0.3, false]); }
    else { const e = bucketY != null ? bA : a1; sides(a0, e, 0.3, 0.2); if (bucketY != null) parts.push([bA, a1, -hb, hb, null, false, bucketY]); }
    return parts.map(([r0, r1, c0, c1, clear, wheel, over = null]) => { const ca = (r0 + r1) / 2, cc = (c0 + c1) / 2; return { cx: x + fx * R(ca) + lx * R(cc), cz: z + fz * R(ca) + lz * R(cc), fx, fz, ha: R((r1 - r0) / 2), hb: R((c1 - c0) / 2), w: R(c1 - c0), over, clear: clear == null ? null : R(clear), wheel }; });
  }
  // before the machine's step to (nx, nz, yaw): what loose is in its way is shoved out of it (or crushed, run over); then `_fits` sees
  // only what holds. → true when anything went
  push(kind, M, nx, nz, yaw) {
    const t = this.app.terrain, rects = this._rects(kind, nx, nz, yaw), pid = (this.mt._pushId = (this.mt._pushId || 0) + 1);
    let any = false; this._kind = kind; this._M = M; this._yaw = yaw;
    for (const rc of rects) {
      const g0 = t.heightAt(rc.cx, rc.cz);
      for (const b of [...this._near(rc.cx, rc.cz, Math.hypot(rc.ha, rc.hb) + R(0.5))]) {
        if (b.flat || !(b.top > g0 - R(0.5)) || !(b.top > (t.inside(b.x, b.z) ? t.heightAt(b.x, b.z) : -Infinity) + MM(20))) continue;
        if (rc.over != null && !(b.top > rc.over)) continue;   // (under the lifted bucket)
        if (b._free === pid) continue;
        if (rc.clear && !(b.top > (t.inside(b.x, b.z) ? t.heightAt(b.x, b.z) : b.bot) + rc.clear)) { if (overlapRB(rc.cx, rc.cz, rc.fx, rc.fz, rc.ha, rc.hb, b, R(0.02)) && this.loose(b)) b._free = pid; continue; }   // (under the frame, the belly: it passes over it — `_fits` lets it)
        if (!overlapRB(rc.cx, rc.cz, rc.fx, rc.fz, rc.ha, rc.hb, b, R(0.02))) continue;
        if (!this.loose(b)) continue;
        b._free = pid;
        // (the track comes down on it: crushed, pressed in; a wheel over what is low (≤ 0,3 of its radius — a brick flat) runs over it)
        if (b.u.piece) { this.runOver(b, kind, M); any = true; continue; }   // (what is crushed already: run over, pressed in — not crushed again)
        if (kind === 'excavator' && rc.wheel) { this.crush(b, 'track', rc); any = true; continue; }
        if (rc.wheel && b.top - b.bot <= (SHOVE.wheelR[kind] || R(0.4)) * 0.3 + MM(1)) { this.runOver(b, kind, M); any = true; continue; }
        // (the motion of the point of the machine that meets it: its centre carried from the old pose to the new)
        const c0 = Math.cos(M.yaw), s0 = -Math.sin(M.yaw), lx = (b.x - M.x) * c0 + (b.z - M.z) * s0, lz = -(b.x - M.x) * s0 + (b.z - M.z) * c0;
        const c1 = Math.cos(yaw), s1 = -Math.sin(yaw), wx = nx + lx * c1 - lz * s1, wz = nz + lx * s1 + lz * c1;
        let d = [wx - b.x, wz - b.z];
        if (Math.hypot(...d) < 1e-9) d = [b.x - rc.cx, b.z - rc.cz];
        const tx = [];
        if (this._move(b, d, rc, yaw, 0, tx)) { any = true; continue; }
        this._undo(tx);
        // (pinned: a wheel runs over it — low: as it is, pressed in; a block: crushed under the wheel)
        if (rc.wheel) { this.crush(b, kind, rc); any = true; } else b._free = 0;
      }
    }
    if (any) { this.idle = 0; this.app.wallView?.moveUnits?.(this.moved); this.app.sfx?.loop?.('shove', 'screed', 0.25, 1, M.root?.position, true); }
    return any;
  }
  // a box shoved along d (out of the rectangle `rc` of the machine's new pose), turned toward lying square to its edge; what it meets in
  // turn shoved the same way (up to SHOVE.chain deep) — anything that holds stops the lot
  _move(b, d, rc, yawM, depth, tx) {
    const t = this.app.terrain, L = Math.hypot(d[0], d[1]), dir = [d[0] / L, d[1] / L], st = SHOVE.step, x0 = b.x, z0 = b.z;
    let s = 0; const at = (k) => ({ ...b, x: x0 + dir[0] * k, z: z0 + dir[1] * k });
    if (rc) while (s < L + R(0.8) && overlapRB(rc.cx, rc.cz, rc.fx, rc.fz, rc.ha, rc.hb, at(s), MM(2))) s += MM(1);   // (clear of it by 2 mm: the bucket against the block, not 24 mm of air — the realist)
    else s = L;
    if (rc && overlapRB(rc.cx, rc.cz, rc.fx, rc.fz, rc.ha, rc.hb, at(s), MM(2))) return false;
    // (turned: its nearest face square to the edge, by up to a quarter turn over ~0,45 m)
    const rel = wrapPi(b.yaw - yawM), q4 = Math.PI / 2, near = Math.round(rel / q4) * q4, need = wrapPi(near - rel), turn = Math.sign(need) * Math.min(Math.abs(need), s / SHOVE.turn * q4 * 0.5);
    const nyaw = b.yaw + turn, n = { ...b, x: x0 + dir[0] * s, z: z0 + dir[1] * s, yaw: nyaw, ux: Math.cos(nyaw), uz: -Math.sin(nyaw) };
    if (!t.inside(n.x, n.z)) return false;
    // (what it would be in: the masonry and the boxes lying about; formwork, rebar, posts; the site's things)
    for (const o of this._near(n.x, n.z, Math.hypot(b.hl, b.hw) + R(0.6))) {
      if (o === b || o.top < n.bot + MM(10) || o.bot > n.top - MM(10) || !overlapBB(o, n, MM(1))) continue;
      if (depth >= SHOVE.chain || !this.loose(o)) return false;
      const k = Math.max(st, s);
      if (!this._move(o, [dir[0] * k, dir[1] * k], { cx: n.x, cz: n.z, fx: n.ux, fz: n.uz, ha: n.hl, hb: n.hw }, yawM, depth + 1, tx)) return false;
    }
    const ck = this.mt._xBoxes?.().get(Math.floor(n.x / R(2)) * 65536 + Math.floor(n.z / R(2))) || [];
    for (const o of [...ck, ...(this.mt._propBoxes?.() || [])]) if (o.top > n.bot + MM(20) && o.bot < n.top && overlapBB(o.ux != null ? o : { ...o, ux: 1, uz: 0 }, n, 0)) return false;
    // (on the ground as it goes: its foot follows the ground's rise and fall)
    const dy = t.inside(x0, z0) ? t.heightAt(n.x, n.z) - t.heightAt(x0, z0) : 0;
    tx.push({ b, x: b.x, z: b.z, yaw: b.yaw, ux: b.ux, uz: b.uz, bot: b.bot, top: b.top, mv: this.moved.get(b.u.id) });
    Object.assign(b, { x: n.x, z: n.z, yaw: nyaw, ux: n.ux, uz: n.uz, bot: b.bot + dy, top: b.top + dy });
    this._regrid(b, x0, z0); b._free = this.mt._pushId;
    const u = b.u, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), nyaw), cy = (b.bot + b.top) / 2;
    this.moved.set(u.id, { p: [b.x, cy, b.z], q: q.toArray() });
    this.n++;
    return true;
  }
  _undo(tx) {
    for (let i = tx.length - 1; i >= 0; i--) { const o = tx[i], b = o.b, x1 = b.x, z1 = b.z; Object.assign(b, { x: o.x, z: o.z, yaw: o.yaw, ux: o.ux, uz: o.uz, bot: o.bot, top: o.top }); this._regrid(b, x1, z1); if (o.mv) this.moved.set(b.u.id, o.mv); else this.moved.delete(b.u.id); }
    tx.length = 0;
  }
  // a brick flat under a wheel: it stays whole, pressed in 10–20 mm (the truck 20–40) — a hollow of its shape in the ground under it —
  // the machine rocks over it (atan(h / its track: the loader 1,5 m, the truck 2 m)) — `flat` (passable)
  runOver(b, kind, M) {
    const h = b.top - b.bot, t = this.app.terrain, deep = MM(kind === 'truck' ? 30 : 15), x0 = b.x, z0 = b.z;
    if (t.inside(b.x, b.z)) t.pressRect(b.x, b.z, b.ux, b.uz, b.hl, b.hw, deep);
    Object.assign(b, { bot: b.bot - deep, top: b.top - deep, flat: true });
    this._regrid(b, x0, z0);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw);
    this.moved.set(b.u.id, { p: [b.x, (b.bot + b.top) / 2, b.z], q: q.toArray() });
    this.ran++;
    this.mt._roll = { M, t: 0, amp: Math.atan2(h, R(kind === 'truck' ? 2 : 1.5)) };   // (the rock over it — machineTool._rock)
  }
  // crushed (a track on it; a tyre climbing a pinned block): the unit gone, a `rubble` record in its place (world/rubble.js — broken as it
  // breaks, packed flat in the strip of the track / the tyre, the crumbs as grains of its colour); the ground under it pressed 10–40 mm;
  // a puff of dust of the material, 0,3–0,5 m, 1–2 s; the crack of it
  crush(b, by, rc = null) {
    this.commit();   // (what was shoved written first: the store changes now)
    const app = this.app, t = app.terrain, u = b.u, rnd = mulberry(u.id * 7919 + 13), track = by === 'track';
    const brick = /^brick/.test(u.kind || ''), n = brick ? 2 + Math.floor(rnd() * (track ? 3 : 2)) : track ? 4 + Math.floor(rnd() * 7) : 2 + Math.floor(rnd() * 4);
    const crumb = track ? 0.1 + rnd() * 0.1 : 0.03 + rnd() * 0.05, h = b.top - b.bot, g = t.inside(b.x, b.z) ? t.heightAt(b.x, b.z) : b.bot;
    // (the way the machine goes, the strip it presses: the part that met it)
    const M = this._M, yaw = this._yaw ?? M?.yaw ?? 0, fx = Math.cos(yaw), fz = -Math.sin(yaw), back = this.mt.v < 0 ? -1 : 1, w = rc?.w || R(track ? 0.6 : 0.3);
    const dent = MM(track ? 35 + rnd() * 5 : 10 + rnd() * 10), V = 2 * b.hl * 2 * b.hw * h;
    const rec0 = { p: u.p, s: u.s, q: u.q, dir: [fx * back, fz * back], w, kind: u.kind }, A = rubbleRect(rec0);
    if (t.inside(b.x, b.z)) t.pressRect(A.x, A.z, A.ux, A.uz, A.hl, A.hw, dent, g - dent);   // (the ground pressed under all the pieces will lie on)
    const y = t.inside(b.x, b.z) ? t.heightAt(b.x, b.z) : g - dent;
    const rec = { type: 'rubble', kind: u.kind, ...(u.face ? { face: u.face } : {}), p: u.p.slice(), s: u.s.slice(), q: u.q.slice(), seed: (u.id * 7919 + 101) >>> 0, n, crumb: +crumb.toFixed(3), by: track ? 'track' : 'wheel',
      dir: [+(fx * back).toFixed(5), +(fz * back).toFixed(5)], w: +w.toFixed(6), y: +y.toFixed(6), g: +g.toFixed(6) };
    this.moved.delete(u.id);
    app.journal.act('crush', {}, app.clock, () => { app.objects.remove(u.id); app.objects.add(rec); });
    // (the dust: of the material, 0,3–0,5 m round, gone in 1–2 s)
    const P = this.mt.puffs; if (P) for (let q = 0; q < 6; q++) P.emit('crush', new THREE.Vector3(b.x + (rnd() - 0.5) * 2 * b.hl, g + MM(60), b.z + (rnd() - 0.5) * 2 * b.hw), new THREE.Vector3((rnd() - 0.5) * MM(500), MM(100), (rnd() - 0.5) * MM(500)), 0.7);
    app.sfx?.play?.('debris', { at: new THREE.Vector3(b.x, g, b.z), vol: 0.55, gap: 0.15 });
    this.crushed++;
    this.lastCrush = { id: u.id, rec, n, crumb, h, V, g, dent };
    (this.log ||= []).push(this.lastCrush);
  }
  // the shoved ones written to the store when the shoving has stopped for a moment (one step of the journal)
  update(dt) {
    if (!this.moved.size) return;
    this.idle += dt;
    if (this.idle < SHOVE.settle) return;
    this.commit();
  }
  commit() {
    if (!this.moved.size) return;
    const app = this.app, mv = [...this.moved];
    this.moved.clear();
    app.journal.act('shove', {}, app.clock, () => { for (const [id, { p, q }] of mv) if (app.objects.get(id)) app.objects.update(id, { p: p.map((v) => +v.toFixed(6)), q: q.map((v) => +v.toFixed(6)) }); });
  }
}
export { boxOf };
