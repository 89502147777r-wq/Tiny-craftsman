// A unit crushed by a machine (380, the realist's round 3): not boxes — the block broken as it breaks (fracture.js: cells of a power
// diagram, the break faces rough and darker than the sawn ones, a brick's fired red inside), the pieces laid flat where the track or the
// wheel pressed them — packed in its strip (the track's 0,6 m, a tyre's 0,3), up to 0,2 m on along the way it went, their bottoms on the
// ground pressed down under them, tilted ≤ 10°, leaning on each other; the crumbs — grains 5–30 mm of the material's colour in a thin
// scatter round them (not soil).
// The record: { type: 'rubble', kind, face?, p, s, q (the unit's box as it lay), seed, n (pieces), crumb (share), by ('track' | 'wheel'),
// dir: [x, z] (the way the machine went), w (its strip's width, world), y (the pressed ground under it, world) }. Drawn from it alone:
// the same pieces every time (the seeds and the breaks' roughness from `seed`).
import { aacLook } from './aacLook.js';
import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { fracture } from './fracture.js';

const MM = (v) => v / 1000 / MODEL_SCALE;
export const RUBBLE = { along: MM(240), gap: -MM(8), grains: 260 };   // (gap < 0: the pieces' boxes overlap 8 mm — pressed against each other, their broken edges interlocking)
const COL = { brick: 0xa5583f, cinder: 0x7d7a75, block: 0xd9d6cf };
const colOf = (kind) => COL[/^brick/.test(kind || '') ? 'brick' : kind === 'cinder' ? 'cinder' : 'block'];

// (2D: the convex hull of points; its area; do two convex polygons (each moved by its (a, c)) overlap by more than −G?)
function hull2(P) {
  const p = P.slice().sort((u, v) => u[0] - v[0] || u[1] - v[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const polyArea = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
function clash(A, ax, ac, B, bx, bc, G) {
  for (const [P, px, pc] of [[A, ax, ac], [B, bx, bc]]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], nx = q[1] - p[1], nz = -(q[0] - p[0]), L = Math.hypot(nx, nz) || 1, ux = nx / L, uz = nz / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of A) { const d = (v[0] + ax) * ux + (v[1] + ac) * uz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of B) { const d = (v[0] + bx) * ux + (v[1] + bc) * uz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 - G || b1 <= a0 - G) return false;
    void px; void pc;
  }
  return true;
}

export function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// the strip the pieces are packed in: along the way the unit's extent + RUBBLE.along on, across the wider of the unit + 0,1 m and the
// track / tyre (world): { x, z (its middle), ux, uz (along), hl, hw, la (the unit's half extent along), wc (half across) }
export function rubbleRect(r) {
  const Q = new THREE.Quaternion(...r.q), ax = r.dir[0], az = r.dir[1], cx = -az, cz = ax, X = new THREE.Vector3(1, 0, 0).applyQuaternion(Q), Z = new THREE.Vector3(0, 0, 1).applyQuaternion(Q);
  const ext = (ux, uz) => r.s[0] / 2 * Math.abs(X.x * ux + X.z * uz) + r.s[2] / 2 * Math.abs(Z.x * ux + Z.z * uz);
  const la = ext(ax, az), wc = Math.max(ext(cx, cz) + MM(r.by === 'track' ? 100 : 150), r.w / 2);
  return { x: r.p[0] + ax * RUBBLE.along / 2, z: r.p[2] + az * RUBBLE.along / 2, ux: ax, uz: az, hl: la + RUBBLE.along / 2, hw: wc, la, wc };
}

// the instanced mesh the unit is drawn with (its faces' uv and material for the pieces' own faces)
function clOf(app, kind) { const wv = app.wallView; return /^brick/.test(kind || '') ? wv.bricks : kind === 'cinder' ? wv.cinders : wv.blocks; }

// the pieces of a rubble record: [{ g (THREE.Group, its geometry round its middle), m (Matrix4 — where it lies), vol (share of the unit),
// h (its height lying), box: [x0, z0, x1, z1] in the strip's frame }] and the grains [[x, y, z, size]]
export function rubbleLay(app, r) {
  const rnd = mulberry(r.seed), cl = clOf(app, r.kind);
  const P = new THREE.Vector3(...r.p), Q = new THREE.Quaternion(...r.q), S = new THREE.Vector3(...r.s), m = new THREE.Matrix4().compose(P, Q, S);
  // (seeds in columns along the unit, two to a column one over the other (a brick of two pieces or fewer: one): under a track or a wheel
  // a block breaks across its height as well — no piece the whole height of it; the columns of unequal width — pieces ×3 and more apart)
  const seeds = [], n = r.n, brick = /^brick/.test(r.kind || ''), k3 = Math.cbrt(1 - (r.crumb || 0)), two = !(brick && n < 3);   // (k3: the pieces less the crumbs, the volume kept)
  const nc = two ? Math.max(1, r.by === 'track' ? Math.ceil(n / 2) : Math.floor(n / 2)) : n, wd = Array.from({ length: nc }, () => 0.15 + rnd() ** 2 * 2);
  if (nc > 1) { const mx = Math.max(...wd), k = wd.indexOf(Math.min(...wd)); wd[k] = Math.min(wd[k], mx / 3.5); }   // (the smallest ≤ the biggest / 3,5)
  const wsum = wd.reduce((a, b) => a + b, 0), bd = []; { let q = -0.5; for (let k = 0; k < nc - 1; k++) bd.push((q += wd[k] / wsum)); }
  // (the seeds along so the cells' borders fall at those widths: a border is midway between two seeds — x[k+1] = 2·border − x[k], each in
  // its own column; the first one tried across its column till all fit (else in the middles))
  let xs = null;
  for (let q = 1; q < 40 && !xs; q++) {
    const L = [-0.5 + (bd[0] ?? 0.5) * 0 + ((bd[0] ?? 0.5) + 0.5) * q / 40]; let ok = true;
    for (let k = 1; k < nc && ok; k++) { const x = 2 * bd[k - 1] - L[k - 1], lo = bd[k - 1], hi = k < nc - 1 ? bd[k] : 0.5; if (!(x > lo + 0.01 && x < hi - 0.01)) ok = false; L.push(x); }
    if (ok) xs = L;
  }
  let x0 = -0.5;
  for (let k = 0; k < nc; k++) {
    const xc = xs ? xs[k] : x0 + wd[k] / wsum / 2, zc = (rnd() - 0.5) * 0.5, split = r.by === 'track' ? 0 : (rnd() - 0.5) * 0.08; x0 += wd[k] / wsum;
    const both = two;
    for (const y of both ? [split - 0.2, split + 0.2] : [0]) seeds.push({ p: new THREE.Vector3(xc, y, zc).applyMatrix4(m), w: 0 });   // (one over the other exactly: the split level, not a slope through the block)
  }
  const frags = fracture([{ m, cl, kind: /^brick/.test(r.kind || '') ? 'brick' : 'block', dens: 1 }], P, { seeds, rnd });
  // the strip's frame: a along the way, c across
  const ax = r.dir[0], az = r.dir[1], cx = -az, cz = ax, { la, wc } = rubbleRect(r);
  // each piece lying on its widest face: of the turns that lay one of its faces down, the one it is lowest in; then tilted ≤ 10°
  const turns = [new THREE.Quaternion(), ...[[1, 0, 0], [0, 0, 1]].flatMap((v) => [1, -1].map((sg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...v), sg * Math.PI / 2)))];
  // (the pieces first turned square to the world (the unit's yaw undone), so a quarter turn about x or z lays a face of them down)
  const yawOf = (x, z) => Math.atan2(-z, x), Xb = new THREE.Vector3(1, 0, 0).applyQuaternion(Q), pre = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yawOf(Xb.x, Xb.z)), yawD = yawOf(ax, az);
  const out = [];
  for (const f of frags) {
    const pts = f.hull.map((h) => new THREE.Vector3((h[0] - f.c.x) * k3, (h[1] - f.c.y) * k3, (h[2] - f.c.z) * k3).applyQuaternion(pre));
    let best = null;
    for (const t of turns) { let y0 = Infinity, y1 = -Infinity; for (const p of pts) { const y = p.clone().applyQuaternion(t).y; y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (!best || y1 - y0 < best.h) best = { t, h: y1 - y0 }; }
    // (tilted ≤ 10° — and a long piece less: its edge up ≤ 8 mm)
    let hl = 0; for (const p of pts) { const v = p.clone().applyQuaternion(best.t); hl = Math.max(hl, Math.hypot(v.x, v.z)); }
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).normalize(), Math.min(0.015 + rnd() * 0.045, MM(8) / Math.max(hl, 1e-9))), spin = (rnd() - 0.5) * 0.06;
    // (two ways to lie in the strip: its length along the way or across — the packing takes the one that fits)
    const ways = [0, 1].map((k) => {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawD + k * Math.PI / 2 + spin).multiply(tilt).multiply(best.t).multiply(pre);
      let y0 = Infinity, y1 = -Infinity, a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity; const fp = [];
      for (const h of f.hull) { const v = new THREE.Vector3((h[0] - f.c.x) * k3, (h[1] - f.c.y) * k3, (h[2] - f.c.z) * k3).applyQuaternion(q); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); const a = v.x * ax + v.z * az, c = v.x * cx + v.z * cz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c); fp.push([a, c]); }
      return { q, h: y1 - y0, y0, a0, a1, c0, c1, fp: hull2(fp) };
    });
    const oa = (f.c.x - P.x) * ax + (f.c.z - P.z) * az, oc = (f.c.x - P.x) * cx + (f.c.z - P.z) * cz;
    out.push({ g: f.g, vol: f.vol * (1 - (r.crumb || 0)), ways, oa, oc, area: polyArea(ways[0].fp) });
  }
  // packed in the strip (the realist: in the track's / tyre's strip, ≤ 0,2 m on along the way, the pieces touching): biggest first, each
  // at the free place (a 10 mm grid) nearest to where it was in the unit — or, if that leaves one out, the lowest along, then the nearest
  // across; nothing fits — the strip grows 50 mm round
  out.sort((p, q) => q.area - p.area);
  const G = RUBBLE.gap, st = MM(15), A0 = -la, A1 = la + RUBBLE.along, C0 = -wc - MM(40), C1 = wc + MM(40);
  const pack = (mode, grow) => {
    const put = [], res = [];
    for (const pc of out) {
      let at = null, bd = Infinity;
      const g = grow * MM(50);
      for (const W of pc.ways) for (let a = A0 - g - W.a0; a + W.a1 <= A1 + g + 1e-9; a += st) for (let c = C0 - g - W.c0; c + W.c1 <= C1 + g + 1e-9; c += st) {
        const box = [a + W.a0, c + W.c0, a + W.a1, c + W.c1];
        if (put.some((b) => box[0] < b.box[2] + G && box[2] > b.box[0] - G && box[1] < b.box[3] + G && box[3] > b.box[1] - G && clash(W.fp, a, c, b.W.fp, b.a, b.c, G))) continue;
        const d = mode ? (box[0] - A0) * 1e3 + Math.abs(c - pc.oc) : (a - pc.oa) ** 2 + (c - pc.oc) ** 2;
        if (d < bd) { bd = d; at = [a, c, box, W]; }
      }
      if (!at) return null;
      put.push({ box: at[2], W: at[3], a: at[0], c: at[1] }); res.push(at);
    }
    return res;
  };
  let laid = null, grown = 0;
  for (let grow = 0; !laid && grow < 20; grow++) { laid = pack(0, grow) || pack(1, grow); grown = grow; }
  out.forEach((pc, i) => {
    const [a, c, box, W] = laid[i];
    Object.assign(pc, { q: W.q, h: W.h, y0: W.y0, box });
    // (on the ground under it: the mean of its middle and its footprint's corners — the ground is not flat (±20 mm))
    const x = P.x + ax * a + cx * c, z = P.z + az * a + cz * c, T = app.terrain, gAt = (u, v) => (T?.inside(u, v) ? T.heightAt(u, v) : r.y);
    const sm = [[0, 0], ...W.fp.filter((_, i) => i % Math.max(1, Math.floor(W.fp.length / 4)) === 0).map(([pa, pcc]) => [pa * 0.6, pcc * 0.6])];
    const gy = sm.reduce((acc, [pa, pcc]) => acc + gAt(x + ax * pa + cx * pcc, z + az * pa + cz * pcc), 0) / sm.length, y = gy - W.y0 - MM(1);
    pc.m = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(W.q)).multiply(new THREE.Matrix4().makeScale(k3, k3, k3)); pc.c = [x, z];
    pc.top = y + (W.h + W.y0); pc.bot = y + W.y0;
  });
  // the crumbs: grains 5–30 mm (most small) in a thin scatter over the strip and 0,1 m round it
  const grains = [];
  for (let i = 0; i < RUBBLE.grains; i++) {
    const a = -la - MM(100) + rnd() * (2 * la + RUBBLE.along + MM(200)), c = (rnd() - 0.5) * 2 * (wc + MM(100)), sz = MM(5 + 25 * rnd() ** 2.2);
    grains.push([P.x + ax * a + cx * c, r.y + sz * 0.3, P.z + az * a + cz * c, sz]);
  }
  return { pieces: out, grains, la, wc, grown, need: out.reduce((a, p) => a + p.area, 0) };
}

export class RubbleView {
  constructor(app) {
    this.app = app; this.group = new THREE.Group(); this.group.name = 'rubble'; app.scene.add(this.group);
    this.meshes = new Map(); this.dirty = true; this.lays = new Map();
    app.objects.on((id, rec) => { if (!rec || rec.type === 'rubble' || this.meshes.has(id)) this.dirty = true; });
  }
  update() {
    if (!this.dirty) return;
    const app = this.app, wv = app.wallView;
    if (!wv?.blocks) return;
    this.dirty = false;
    const live = new Set();
    for (const r of app.objects.all('rubble')) {
      live.add(r.id);
      if (this.meshes.has(r.id)) continue;
      const L = rubbleLay(app, r), g = new THREE.Group();
      // (the unit's own faces: its material without the relief — on a plain mesh the instanced block's bump read as a rainbow ripple — in its tint)
      const cl = clOf(app, r.kind), own = (this._own ||= new Map()).get(cl) || (() => { const m = cl.material.clone(); m.bumpMap = null; if (cl === app.wallView.blocks) aacLook(m);   // (the aerated block's own look: a clone does not take its shader along)
        m.color.setRGB(...(/^brick/.test(r.kind || '') ? [0.95, 0.9, 0.88] : r.kind === 'cinder' ? [0.92, 0.91, 0.9] : [0.85, 0.845, 0.82])); this._own.set(cl, m); return m; })();
      for (const pc of L.pieces) { const o = pc.g; o.traverse((q) => { if (q.isMesh && q.material === cl.material) q.material = own; }); o.matrix.copy(pc.m); o.matrixAutoUpdate = false; g.add(o); }
      const geo = new THREE.DodecahedronGeometry(0.5, 0), mat = new THREE.MeshStandardMaterial({ color: colOf(r.kind), roughness: 1 });
      const im = new THREE.InstancedMesh(geo, mat, L.grains.length), M = new THREE.Matrix4(), rq = mulberry(r.seed + 1);
      L.grains.forEach(([x, y, z, s], i) => im.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rq() * 6, rq() * 6, rq() * 6)), new THREE.Vector3(s, s * (0.5 + rq() * 0.4), s * (0.7 + rq() * 0.3)))));
      im.receiveShadow = true; g.add(im);
      this.group.add(g); this.meshes.set(r.id, g); this.lays.set(r.id, L);
    }
    for (const [id, g] of this.meshes) if (!live.has(id)) {
      this.group.remove(g); g.traverse((o) => { if (o.isInstancedMesh) { o.geometry.dispose(); o.material.dispose(); } else if (o.isMesh) o.geometry.dispose(); });
      this.meshes.delete(id); this.lays.delete(id);
    }
  }
}
