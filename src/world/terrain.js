import * as THREE from 'three';
import { TRAY, SOIL_TILE, TERRAIN_CELL, REPOSE_NATIVE, MATERIALS, M_SOIL, M_SAND, CONCRETE, MODEL_SCALE } from '../config.js';

// loose layers per cell (bottom → top), each of one material (config MATERIALS)
export const LAYERS = 3;
const REPOSE = MATERIALS.map((m) => m.repose);
const REPOSE_MIN = Math.min(...REPOSE);
// (a fin of ground 1–2 cells thick standing more than this over both its sides crumbles: 5 cm)
const SPIKE = 0.05 / MODEL_SCALE, SPIKE3 = 0.08 / MODEL_SCALE;   // (three cells thick: over 8 cm)
import { makeNoise2 } from '../core/rand.js';
import { CONCFLOW_WASM } from './concflow.wasm.js';

// Soil heightfield inside the tray:
//   nat   – top of undisturbed (cohesive) ground, absolute Y
//   loose – thickness of loose material lying on top of it: up to LAYERS layers
//           (lH heights, lM materials, lN count; bottom first) — dug-over soil,
//           sand, crushed stone. Shovel and rake take from the top; every material
//           slides at its own angle of repose.
// Loose soil slides at its angle of repose; native ground only collapses
// when a wall is cut steeper than ~78°. Volume is conserved exactly.
const MM_CHIP = 0.0005 / MODEL_SCALE;
const BOARD_SHOW = 0.002 / MODEL_SCALE;
const MM_FACE = 0.001 / MODEL_SCALE;   // (1 mm real)   // (a board's cell is shown 2 mm under the board's top: its top face stays clean, not in the concrete)
const WALL_BED = 150 * MM_FACE;
const OVER_BOARD = 0.005 / MODEL_SCALE;   // (concrete higher than a board's top by this — 5 mm real, a meniscus — runs over it: the realist)
const TAU_JOLT = 45;   // (Pa: the concrete round where the stream falls, shaken by the pump's strokes — П4 is 300–800 still, the realist)   // (a crust thinner than 0,5 mm: gone)
const TRENCH_HOLD = 1.25 / MODEL_SCALE;   // (firm native ground stands upright in a trench so deep with no shoring; deeper, it crumbles as any wall does — 440)
const TILE = 96;   // cells a side of a piece of the mesh (drawn or not as a whole)

// (where two of these lines meet at a corner going in: the other goes off to this one's outer side. { list: [{ p, w, o }], end(w, 0 | 1) })
function cornersIn(list) {
  const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-4 && Math.abs(p[1] - q[1]) < 1e-4, E = new Map(), out = [];
  for (const w of list) for (const o of w.inside ? [] : list) for (const e of [0, 1]) for (const f of [0, 1]) { const p = e ? w.b : w.a, q = f ? o.a : o.b; if (o === w || o.inside || !near(p, f ? o.b : o.a) || Math.abs(w.n[0] * o.n[1] - w.n[1] * o.n[0]) < 1e-3) continue;
    if ((q[0] - p[0]) * w.n[0] + (q[1] - p[1]) * w.n[1] > 0) { E.set(w, (E.get(w) || 0) | (1 << e)); if (list.indexOf(w) < list.indexOf(o)) out.push({ p, w, o }); } }
  return { list: out, end: (w, e) => ((E.get(w) || 0) >> e) & 1 };
}

export class Terrain {
  constructor() {
    // rectangular plot: rx × rz cells, (rx+1) × (rz+1) samples, row stride nx
    this.sizeX = TRAY.innerX; this.sizeZ = TRAY.innerZ;
    this.rx = Math.round(this.sizeX / TERRAIN_CELL); this.rz = Math.round(this.sizeZ / TERRAIN_CELL);
    this.cell = this.sizeX / this.rx;
    this.nx = this.rx + 1; this.nz = this.rz + 1;
    this.halfX = this.sizeX / 2; this.halfZ = this.sizeZ / 2;
    this.cellArea = this.cell * this.cell;
    this.floorY = TRAY.floor;
    const N = this.nx * this.nz;
    // (the arrays the concrete's flow reads and writes live in a WebAssembly memory: the fine pass runs there — scripts/wasm/concflow.c,
    // bit for bit the JS loop; no WebAssembly — plain arrays and the JS loop)
    const F32 = this._flowArrays(N);
    this.nat = F32('nat');
    this.loose = F32('loose');
    this.orig = new Float32Array(N);
    // for loose soil: the mean depth (m below the original surface) it was dug
    // from — the spoil heap shows the colour of the layer it came out of
    this.ldep = new Float32Array(N);
    this.lH = new Float32Array(N * LAYERS);
    this.lM = new Uint8Array(N * LAYERS);
    this.lN = new Uint8Array(N);
    // concrete on top of everything: thickness, pour time (project clock, s) and
    // how smooth its surface was finished (0 as poured … 1 trowelled)
    this.conc = F32('conc');
    this.cTime = F32('cTime');
    this.cSpill = F32('cSpill');   // (1: concrete that came off the formwork, onto the open ground — a spill: world/lumps.js)
    this.cSm = F32('cSm');
    // extra stiffness (slope) of concrete that fell off as a lump: it stays a lump
    // (only affects flow inside one action; not kept in the journal)
    this.cY = F32('cY');
    // formwork boards: top height of the board standing on a cell (0 = none);
    // concrete cannot flow into these cells
    this.wall = F32('wall');
    // zones the loose material keeps to: 0 the plot, 1 inside the boards of a blind area (what is
    // poured there does not run out under the boards, nor in from outside)
    this.zone = new Uint8Array(N);
    this.zTop = new Float32Array(N);   // (inside: the top of the board it is held by — over it, it runs over)
    // what stands on the ground and is not buried by what falls by it (a truck's tyres): no loose material comes onto these
    // cells — what lands there is moved out of them (`stopDir`: the way out, a unit vector ×127), a heap lies against them
    this.stop = new Uint8Array(N); this.stopDir = new Int8Array(2 * N); this._stops = new Map();
    // concrete is simulated tile by tile (16 × 16 cells): only tiles where it moves
    this.TS = 16; this.tnx = Math.ceil(this.nx / 16); this.tnz = Math.ceil(this.nz / 16);
    this._tAct = new Uint8Array(this.tnx * this.tnz); this._tList = [];
    this.meshTiles = new Set();
    this.vib = F32('vib');   // vibrated until (project clock)
    this.jolt = F32('jolt');  // shaken by the pump's strokes and the stream's fall until (project clock): a softer, local vibration
    this.cBase = F32('cBase');   // set concrete under a fresh layer (that part does not flow)
    // loose material lying ON the concrete (sand or stone poured onto a slab): thickness, material
    this.top = F32('top');
    this.topM = new Uint8Array(N);
    // bitumen coat on the faces of the concrete (0…1) and how well the loose material
    // on top is compacted (0 = as tipped … 1 = done with the plate compactor)
    this.bit = new Float32Array(N);
    this.comp = new Float32Array(N);
    // taken since the last reset: per material, and soil depth·volume
    this.take = { v: 0, dv: 0, m: new Float64Array(MATERIALS.length), c: 0 };
    this._seg = { m: new Uint8Array(LAYERS + 1), h: new Float64Array(LAYERS + 1) };
    this._occ = new Float32Array(N);
    this.active = null;        // bbox that still needs relaxation
    this.meshDirty = null;     // bbox whose mesh needs refreshing
    this.version = 0;          // bumps on every change (grass/clods listen)
    this.seed = 7;
    this.generate(this.seed);
  }

  generate(seed) {
    this.seed = seed;
    const noise = makeNoise2(seed);
    const { nx, nz } = this;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const x = ix * this.cell, z = iz * this.cell;
        let h = TRAY.soil
          + 0.0016 * noise.fbm(x / 0.07, z / 0.07, 4)
          + 0.0004 * noise.fbm(x / 0.011 + 31, z / 0.011 - 7, 3);
        // soil pressed up slightly against the tray walls, like a real filled box
        const ex = Math.min(ix, nx - 1 - ix), ez = Math.min(iz, nz - 1 - iz);
        const e = Math.min(ex, ez);
        h += 0.0012 * Math.exp(-e / 3);
        const i = iz * nx + ix;
        this.orig[i] = h; this.nat[i] = h; this.loose[i] = 0; this.ldep[i] = 0; this.lN[i] = 0; this.conc[i] = 0; this.cSm[i] = 0; this.top[i] = 0; this.bit[i] = 0; this.comp[i] = 0;
      }
    }
    this.markAll();
  }

  // What changed, by tiles of cells: for the journal (since its snapshot: only there is the
  // diff looked for) and for saving (since the last save: only those tiles are written).
  _chg(x0, z0, x1, z1) {
    const J = this.jDirty, D = this.sDirty;
    if (!J) return;
    x0 = Math.max(0, x0 | 0); z0 = Math.max(0, z0 | 0); x1 = Math.min(this.rx, x1 | 0); z1 = Math.min(this.rz, z1 | 0);
    for (let tz = z0 >> 5; tz <= z1 >> 5; tz++) for (let tx = x0 >> 5; tx <= x1 >> 5; tx++) J[tz * this.jtnx + tx] = 1;
    for (let tz = z0 >> 6; tz <= z1 >> 6; tz++) for (let tx = x0 >> 6; tx <= x1 >> 6; tx++) D[tz * this.stnx + tx] = 1;
  }
  _chgInit() {
    this.jtnx = Math.ceil(this.nx / 32); this.jtnz = Math.ceil(this.nz / 32); this.jDirty = new Uint8Array(this.jtnx * this.jtnz).fill(1);
    this.stnx = Math.ceil(this.nx / 64); this.stnz = Math.ceil(this.nz / 64); this.sDirty = new Uint8Array(this.stnx * this.stnz).fill(1);
  }

  markAll() {
    if (!this.jDirty) this._chgInit(); else { this.jDirty.fill(1); this.sDirty.fill(1); }
    this.meshDirty = { x0: 0, z0: 0, x1: this.rx, z1: this.rz };
    this.active = { x0: 0, z0: 0, x1: this.rx, z1: this.rz };
    this.version++;
  }

  // ---- coordinates ---------------------------------------------------------
  toCellX(v) { return (v + this.halfX) / this.cell; }
  toCellZ(v) { return (v + this.halfZ) / this.cell; }
  toWorldX(c) { return c * this.cell - this.halfX; }
  toWorldZ(c) { return c * this.cell - this.halfZ; }
  inside(x, z) { return Math.abs(x) <= this.halfX && Math.abs(z) <= this.halfZ; }
  clampX(x) { return Math.max(-this.halfX, Math.min(this.halfX, x)); }
  clampZ(z) { return Math.max(-this.halfZ, Math.min(this.halfZ, z)); }
  index(x, z) {
    const ix = Math.min(this.rx, Math.max(0, Math.round(this.toCellX(x))));
    const iz = Math.min(this.rz, Math.max(0, Math.round(this.toCellZ(z))));
    return iz * this.nx + ix;
  }
  hAt(i) { return this.nat[i] + this.loose[i] + this.conc[i] + this.top[i]; }
  base(i) { return this.nat[i] + this.loose[i]; }

  // the firm ground's height (its own soil and the concrete — not what is loose on it), as smooth as heightAt
  firmAt(x, z) {
    const n = this.nx; let cx = this.toCellX(x), cz = this.toCellZ(z);
    cx = Math.min(Math.max(cx, 0), this.rx - 1e-4); cz = Math.min(Math.max(cz, 0), this.rz - 1e-4);
    const ix = Math.floor(cx), iz = Math.floor(cz), fx = cx - ix, fz = cz - iz, i = iz * n + ix, f = (j) => this.nat[j] + this.conc[j] + (this.comp[j] >= 0.9 ? this.loose[j] : 0);   // (a base pressed by the plate holds as the native ground: only the teeth cut it)
    return (f(i) * (1 - fx) + f(i + 1) * fx) * (1 - fz) + (f(i + n) * (1 - fx) + f(i + n + 1) * fx) * fz;
  }
  heightAt(x, z) {
    const n = this.nx;
    let cx = this.toCellX(x), cz = this.toCellZ(z);
    cx = Math.min(Math.max(cx, 0), this.rx - 1e-4);
    cz = Math.min(Math.max(cz, 0), this.rz - 1e-4);
    const ix = Math.floor(cx), iz = Math.floor(cz), fx = cx - ix, fz = cz - iz;
    const i = iz * n + ix;
    const a = this.hAt(i), b = this.hAt(i + 1), c = this.hAt(i + n), d = this.hAt(i + n + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = this.cell;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  // Ray / heightfield intersection (cheap march, then bisection).
  raycast(ray) {
    const o = ray.origin, d = ray.direction;
    // clip ray to the tray volume
    let t0 = 0, t1 = 10;
    const bmin = [-this.halfX, this.floorY - 0.001, -this.halfZ], bmax = [this.halfX, 0.3, this.halfZ];
    const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < bmin[k] || oo[k] > bmax[k]) return null; continue; }
      let a = (bmin[k] - oo[k]) / dd[k], b = (bmax[k] - oo[k]) / dd[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    const step = this.cell * 0.5;
    let prevT = t0;
    const p = new THREE.Vector3();
    const above = (t) => { p.copy(d).multiplyScalar(t).add(o); return p.y - this.heightAt(p.x, p.z); };
    let prevV = above(t0);
    if (prevV < 0) return null;
    for (let t = t0 + step; t <= t1 + step; t += step) {
      const tt = Math.min(t, t1);
      const v = above(tt);
      if (v <= 0) {
        let lo = prevT, hi = tt;
        for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (above(m) > 0) lo = m; else hi = m; }
        p.copy(d).multiplyScalar(hi).add(o);
        return { point: p.clone(), distance: hi };
      }
      prevT = tt; prevV = v;
      if (tt >= t1) break;
    }
    return null;
  }

  // ---- editing ---------------------------------------------------------------
  _touch(ix0, iz0, ix1, iz1) {
    this._chg(ix0 - 1, iz0 - 1, ix1 + 1, iz1 + 1);
    this._spikeBox = grow(this._spikeBox, ix0 - 2, iz0 - 2, ix1 + 2, iz1 + 2, this.rx, this.rz);
    this.active = grow(this.active, ix0 - 1, iz0 - 1, ix1 + 1, iz1 + 1, this.rx, this.rz);
    // (the mesh: each place touched apart — the bucket here, the wheels' tracks there — not the box
    // round them all; one that overlaps another (or nearly) joins it)
    const r = { x0: Math.max(0, ix0 - 1), z0: Math.max(0, iz0 - 1), x1: Math.min(this.rx, ix1 + 1), z1: Math.min(this.rz, iz1 + 1) }, L = (this._mRects ||= []);
    let k = 0;
    for (; k < L.length; k++) { const q = L[k]; if (q.x0 <= r.x1 + 8 && q.x1 >= r.x0 - 8 && q.z0 <= r.z1 + 8 && q.z1 >= r.z0 - 8) { q.x0 = Math.min(q.x0, r.x0); q.z0 = Math.min(q.z0, r.z0); q.x1 = Math.max(q.x1, r.x1); q.z1 = Math.max(q.z1, r.z1); break; } }
    if (k === L.length) { if (L.length < 24) L.push(r); else this.meshDirty = grow(this.meshDirty, r.x0, r.z0, r.x1, r.z1, this.rx, this.rz); }
    this.version++;
  }

  // ---- loose layers ---------------------------------------------------------------------
  topMat(i) { const n = this.lN[i]; return n ? this.lM[i * LAYERS + n - 1] : M_SOIL; }

  _sumLoose(i) {
    const b = i * LAYERS, n = this.lN[i];
    let h = 0;
    for (let k = 0; k < n; k++) h += this.lH[b + k];
    this.loose[i] = h;
  }

  // put a layer of material on top (merges with a top layer of the same material;
  // when all layers are used, the two lowest merge into the thicker one's material)
  _push(i, add, mat = M_SOIL, depth = 0) {
    if (!(add > 0)) return;
    if (this.conc[i] > 1e-6) { this._pushTop(i, add, mat); return; }   // onto concrete: it lies on top of it
    if (this.comp[i] > 0) this.comp[i] *= Math.min(1, this.loose[i] / (this.loose[i] + add * 4));   // fresh material on top: loose again
    const b = i * LAYERS, lH = this.lH, lM = this.lM;
    let n = this.lN[i];
    if (mat === M_SOIL) {
      let soil = 0;
      for (let k = 0; k < n; k++) if (lM[b + k] === M_SOIL) soil += lH[b + k];
      this.ldep[i] = (this.ldep[i] * soil + depth * add) / (soil + add);
    }
    if (n && lM[b + n - 1] === mat) lH[b + n - 1] += add;
    else {
      if (n === LAYERS) {
        // full: first join neighbours of the same material, else the two lowest
        let j = 0;
        for (let k = 0; k < n - 1; k++) if (lM[b + k] === lM[b + k + 1]) { j = k; break; }
        if (lM[b + j] !== lM[b + j + 1] && lH[b + j + 1] > lH[b + j]) lM[b + j] = lM[b + j + 1];
        lH[b + j] += lH[b + j + 1];
        for (let k = j + 1; k < LAYERS - 1; k++) { lH[b + k] = lH[b + k + 1]; lM[b + k] = lM[b + k + 1]; }
        n--;
      }
      lM[b + n] = mat; lH[b + n] = add; n++;
      this.lN[i] = n;
    }
    this._sumLoose(i);
  }

  // loose material on concrete: one layer per cell; a different material poured on it
  // mixes in (the cell shows whichever there is more of)
  _pushTop(i, add, mat) {
    const t = this.top[i];
    if (t <= 0 || mat === this.topM[i] || add > t) this.topM[i] = mat;
    this.top[i] = t + add;
  }

  // take from the top layers; the pieces go to seg (top first) when given
  _pop(i, amount, seg = null) {
    const b = i * LAYERS, lH = this.lH, lM = this.lM;
    let n = this.lN[i], got = 0, s = 0;
    while (amount > 0 && n > 0) {
      const h = lH[b + n - 1], t = h < amount ? h : amount;
      if (seg) { seg.m[s] = lM[b + n - 1]; seg.h[s] = t; s++; }
      got += t; amount -= t;
      if (t >= h) { lH[b + n - 1] = 0; n--; } else lH[b + n - 1] = h - t;
    }
    if (seg) seg.n = s;
    this.lN[i] = n;
    this._sumLoose(i);
    return got;
  }

  // move loose material from the top of src onto dst (layer order is kept)
  _move(src, dst, amount) {
    const seg = this._seg, dep = this.ldep[src];
    const got = this._pop(src, amount, seg);
    for (let k = seg.n - 1; k >= 0; k--) this._push(dst, seg.h[k], seg.m[k], dep);
    return got;
  }

  // the loose cover of a cell is plain soil of the given thickness (old projects, migration)
  setLooseSoil(i, h) {
    this.lN[i] = h > 0 ? 1 : 0;
    this.lH[i * LAYERS] = h > 0 ? h : 0; this.lM[i * LAYERS] = M_SOIL;
    this.loose[i] = h > 0 ? h : 0;
  }
  layersFromLoose() { for (let i = 0; i < this.loose.length; i++) this.setLooseSoil(i, this.loose[i]); }

  // Remove material from one cell, loose layers first. Returns removed thickness.
  _take(i, amount) {
    let got = 0;
    if (this.loose[i] > 0) {
      const seg = this._seg, dep = this.ldep[i];
      got = this._pop(i, amount, seg);
      for (let k = 0; k < seg.n; k++) {
        this.take.m[seg.m[k]] += seg.h[k];
        if (seg.m[k] === M_SOIL) this.take.dv += seg.h[k] * dep;
      }
      this.take.v += got; amount -= got;
    }
    if (amount > 0) {
      const room = this.nat[i] - this.floorY;
      if (room > 0) {
        const t = Math.min(room, amount);
        this.take.v += t; this.take.m[M_SOIL] += t; this.take.dv += t * Math.max(0, this.orig[i] - this.nat[i] + t / 2);
        this.nat[i] -= t; got += t;
      }
    }
    return got;
  }

  // what was taken since resetTake(): mean source depth of the soil, share of each material
  resetTake() { this.take.v = 0; this.take.dv = 0; this.take.m.fill(0); this.take.c = 0; }
  takenConcrete() { return this.take.c; }
  takenDepth() { return this.take.m[M_SOIL] > 0 ? this.take.dv / this.take.m[M_SOIL] : 0; }
  takenMaterials() { return Array.from(this.take.m); }

  _addLoose(i, add, depth, mat = M_SOIL) { this._push(i, add, mat, depth); }

  // a lump of set concrete lying on cell i keeps a cut at height y off the soil under it (unless it goes well under it)
  lidded(i, y) { const l = this.lid?.get(i); return l !== undefined && y > l - 0.12 / MODEL_SCALE; }

  // One shovel bite. The blade (width w, length len, centred at cx,cz, facing
  // dirx,dirz) cuts everything above cutY. Returns removed volume (m³).
  carve(cx, cz, dirx, dirz, blade, cutY, maxVol, wet = false) {   // wet: this stroke already scoops fresh concrete
    if (maxVol <= 0) return 0;
    cutY = Math.max(cutY, this.floorY);
    const { nx: n, cell } = this;
    const hw = blade.width / 2, hl = blade.length / 2;
    const reach = Math.hypot(hw, hl) + cell * 2;
    const ix0 = Math.floor(this.toCellX(cx - reach)), ix1 = Math.ceil(this.toCellX(cx + reach));
    const iz0 = Math.floor(this.toCellZ(cz - reach)), iz1 = Math.ceil(this.toCellZ(cz + reach));
    const px = -dirz, pz = dirx; // blade sideways axis
    let removed = 0;
    let touched = false, conc = false;
    const soil = [];
    const setT = (this.clock || 0) - CONCRETE.stiff * CONCRETE.cure;
    // cut the cells nearest the blade tip first, so a full blade stops cleanly
    for (let iz = Math.max(0, iz0); iz <= Math.min(this.rz, iz1); iz++) {
      for (let ix = Math.max(0, ix0); ix <= Math.min(this.rx, ix1); ix++) {
        const x = this.toWorldX(ix) - cx, z = this.toWorldZ(iz) - cz;
        const u = x * dirx + z * dirz;           // along the blade
        const v = Math.abs(x * px + z * pz);     // across
        // a spade narrows towards its point
        let w = hw;
        if (blade.pointed && u > 0) w = hw * (1 - 0.5 * Math.pow(u / hl, 2));
        const outU = Math.max(0, Math.abs(u) - hl), outV = Math.max(0, v - w);
        const out = Math.hypot(outU, outV);
        if (out > cell * 1.6) continue;
        const i = iz * n + ix;
        const allowed = Math.max(cutY + out * 3.2, this.lidU?.get(i) ?? -Infinity); // steep but not perfectly vertical cut; down to a buried lump, not through it
        if (this.lid && this.lidded(i, cutY)) continue;   // (a lump of set concrete lies there: world/lumps.js)
        if (this.top[i] > 0) {
          // sand / stone lying on concrete: the blade takes it first
          const h = this.hAt(i);
          if (h > allowed) {
            const want = Math.min(h - allowed, this.top[i], (maxVol - removed) / this.cellArea);
            if (want > 0) {
              this.top[i] -= want; if (this.top[i] < 1e-9) this.top[i] = 0;
              this.take.m[this.topM[i]] += want; this.take.v += want; removed += want * this.cellArea; touched = true;
              if (removed >= maxVol) break;
            }
          }
          if (this.top[i] > 0) continue;
        }
        if (this.conc[i] > 1e-5) {
          // fresh concrete: the blade takes it (not the soil under it); set concrete it cannot cut
          const mob = this.conc[i] - this.cBase[i], h = this.nat[i] + this.loose[i] + this.conc[i];
          if (mob <= 1e-6 || this.cTime[i] < setT || h <= allowed) continue;
          const want = Math.min(h - allowed, mob, (maxVol - removed) / this.cellArea);
          if (want <= 0) continue;
          this.conc[i] -= want; this.take.c += want; removed += want * this.cellArea; touched = true; conc = true;
          if (removed >= maxVol) break;
          continue;
        }
        // soil: cut after the concrete, and not at all by a blade scooping a puddle
        if (this.nat[i] + this.loose[i] > allowed) soil.push(i, allowed);
      }
      if (removed >= maxVol) break;
    }
    if (!conc && !wet) {
      for (let k = 0; k < soil.length && removed < maxVol; k += 2) {
        const i = soil[k], want = Math.min(this.nat[i] + this.loose[i] - soil[k + 1], (maxVol - removed) / this.cellArea);
        if (want <= 0) continue;
        removed += this._take(i, want) * this.cellArea;
        touched = true;
      }
    }
    if (touched) this._touch(ix0, iz0, ix1, iz1);
    if (conc) { this._concTouch(Math.max(0, ix0), Math.max(0, iz0), Math.min(this.rx, ix1), Math.min(this.rz, iz1)); }   // the cut fills in a little: fresh concrete flows
    return removed;
  }

  // One step of the rake: head centred at cx,cz, pulled along the unit vector
  // dx,dz, the head lying across it. The rigid head rests on the ground — a
  // straight line fitted through the heights under it — but, held by the
  // hands, it cannot climb faster than s.climb per metre: it bites into a heap
  // instead of riding over it. A share of the loose soil above the line (less
  // the tine depth) goes ahead of the head into the windrow, which rolls along
  // and drops into hollows. Native ground is only scratched, never dug.
  // s carries the stroke: { width, band, bite, reach, climb, push, L, S, swept[], vAt }.
  // Returns the moved volume (m³). Volume is conserved exactly.
  rakeStep(s, cx, cz, dx, dz, dist) {
    const { nx: n, cell, nat, loose } = this;
    const ax = -dz, az = dx, hw = s.width / 2, band = s.band, ahead = band + cell * 2;
    const reach = hw + band + cell * 2;
    const ix0 = Math.max(0, Math.floor(this.toCellX(cx - reach))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(cx + reach)));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(cz - reach))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(cz + reach)));
    const cells = (this._rk ||= { i: new Int32Array(4096), v: new Float32Array(4096), x: new Float32Array(4096), z: new Float32Array(4096) });
    let m = 0, sw = 0, sv = 0, svv = 0, sh = 0, svh = 0, top = -1;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const x = this.toWorldX(ix), z = this.toWorldZ(iz), rx = x - cx, rz = z - cz;
      const u = rx * dx + rz * dz, v = rx * ax + rz * az;
      if (u < -band || u > 0 || v < -hw || v > hw || m >= 4096) continue;
      const i = iz * n + ix, h = nat[i] + loose[i];
      if (this.conc[i] > 1e-5) continue;   // the rake does not work concrete
      cells.i[m] = i; cells.v[m] = v; cells.x[m] = x; cells.z[m] = z; m++;
      sw++; sv += v; svv += v * v; sh += h; svh += v * h;
      if (h > top) top = h;
    }
    if (!m) return 0;
    const det = sw * svv - sv * sv;
    const b = det > 1e-12 ? (sw * svh - sv * sh) / det : 0, a = (sh - b * sv) / sw;
    s.L = s.L === null ? a : Math.min(a, s.L + s.climb * dist);
    // the tines are only so long: the head bar rides on top of a heap, the
    // soil above it is left behind (and the windrow cannot grow without end)
    s.L = Math.max(s.L, top - s.reach - Math.abs(b) * hw);
    s.S = b;
    let moved = 0;
    for (let k = 0; k < m; k++) {
      const i = cells.i[k], v = cells.v[k];
      if (Number.isNaN(s.vAt[i])) s.swept.push(i);
      s.vAt[i] = v;
      const lim = s.L + s.S * v - s.bite;
      const ex = Math.min(nat[i] + loose[i] - lim, loose[i]) * s.push;
      if (ex <= 1e-8) continue;
      const tx = cells.x[k] + dx * ahead, tz = cells.z[k] + dz * ahead;
      if (!this.inside(tx, tz)) continue;
      const ti = this.index(tx, tz);
      if (this.zone[ti] !== this.zone[i]) continue;   // (it stays inside the boards)
      loose[i] -= ex;
      this._move(i, ti, ex);
      moved += ex;
    }
    const e = Math.ceil(ahead / cell) + 1;
    this._touch(ix0 - e, iz0 - e, ix1 + e, iz1 + e);
    return moved * this.cellArea;
  }

  // the tines leave fine furrows along the stroke: loose soil moves from the
  // tine lines to between them (exactly as much as is taken)
  rakeGrooves(s, spacing, depth) {
    const { loose, vAt } = { loose: this.loose, vAt: s.vAt };
    const want = new Float32Array(s.swept.length);
    let take = 0, give = 0;
    for (let k = 0; k < s.swept.length; k++) {
      const i = s.swept[k];
      const c = Math.cos(2 * Math.PI * (vAt[i] + s.width / 2) / spacing);
      const d = -depth * c;
      want[k] = d < 0 ? -Math.min(-d, loose[i]) : d;
      if (want[k] < 0) take -= want[k]; else give += want[k];
    }
    if (take <= 0 || give <= 0) return;
    const kt = Math.min(1, give / take), kg = Math.min(1, take / give);
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    for (let k = 0; k < s.swept.length; k++) {
      const i = s.swept[k], d = want[k] * (want[k] < 0 ? kt : kg);
      if (d < 0) this._pop(i, -d); else this._push(i, d, this.topMat(i), this.ldep[i]);
      const ix = i % this.nx, iz = (i / this.nx) | 0;
      if (ix < x0) x0 = ix; if (ix > x1) x1 = ix; if (iz < z0) z0 = iz; if (iz > z1) z1 = iz;
    }
    this._touch(x0, z0, x1, z1);
  }

  // Drop a volume of loose material as a soft gaussian splat.
  // the cells of an obstacle `key` (a truck's tyres): `rects` [{ x, z, ax, az, hl, hw, ox, oz }] — a rectangle round
  // (x, z) with its half length hl along (ax, az), half width hw across, its way out (ox, oz); null takes it away (what
  // lies by it may run in again: it is woken)
  setStops(key, rects) {
    const old = this._stops.get(key);
    if (old) { for (const i of old) { this.stop[i] = 0; this.stopDir[2 * i] = this.stopDir[2 * i + 1] = 0; } if (old.length) { const b = old.box; this._touch(b[0], b[1], b[2], b[3]); } }
    if (!rects?.length) { this._stops.delete(key); return; }
    const cells = []; let bx0 = 1e9, bz0 = 1e9, bx1 = -1, bz1 = -1;
    for (const r of rects) {
      const ext = r.hl + r.hw, ix0 = Math.max(0, Math.floor(this.toCellX(r.x - ext))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(r.x + ext)));
      const iz0 = Math.max(0, Math.floor(this.toCellZ(r.z - ext))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(r.z + ext)));
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const dx = this.toWorldX(ix) - r.x, dz = this.toWorldZ(iz) - r.z, u = dx * r.ax + dz * r.az, v = -dx * r.az + dz * r.ax;
        if (Math.abs(u) > r.hl || Math.abs(v) > r.hw) continue;
        const i = iz * this.nx + ix; if (this.stop[i]) continue;
        this.stop[i] = 1; this.stopDir[2 * i] = Math.round(r.ox * 127); this.stopDir[2 * i + 1] = Math.round(r.oz * 127); cells.push(i);
        if (ix < bx0) bx0 = ix; if (ix > bx1) bx1 = ix; if (iz < bz0) bz0 = iz; if (iz > bz1) bz1 = iz;
      }
    }
    cells.box = [Math.max(0, bx0 - 2), Math.max(0, bz0 - 2), Math.min(this.rx, bx1 + 2), Math.min(this.rz, bz1 + 2)];
    this._stops.set(key, cells);
  }
  // the same by cells (an excavator's bucket in the ground: its footprint), one way out (ox, oz) for all; null takes them away.
  // These are marked 2: only the slumping soil keeps out of them (relax) — what is tipped or poured there lands as it would
  // (on the bucket's place: the bucket is not a tyre standing on the ground)
  setStopCells(key, list, ox = 0, oz = 0, ys = null) {
    const old = this._stops.get(key);
    if (old) { for (const i of old) { this.stop[i] = 0; this.stopDir[2 * i] = this.stopDir[2 * i + 1] = 0; } if (old.length) { const b = old.box; this._touch(b[0], b[1], b[2], b[3]); } }
    if (!list?.length) { this._stops.delete(key); return; }
    // (the bucket's footprint whole: its gaps between the shell's points closed — a cell with the footprint either side of it is under the
    // bucket too (loose stood there in columns, the owner's «колья»); each cell knows the steel's underside over it (ys) — the realist)
    const n = this.nx, set = new Set(list), Y = ys ? new Map(ys) : null;
    for (let pass = 0; pass < 2; pass++) {
      const add = [];
      for (const i of set) for (const a of [1, n, n + 1, n - 1]) for (const c of [i + a, i - a]) {
        if (set.has(c) || c < 0 || c >= this.stop.length) continue;
        for (const b of [1, n, n + 1, n - 1]) if (set.has(c - b) && set.has(c + b)) { add.push([c, Y ? ((Y.get(c - b) ?? Infinity) + (Y.get(c + b) ?? Infinity)) / 2 : 0]); break; }
      }
      for (const [c, y] of add) { set.add(c); if (Y && Number.isFinite(y)) Y.set(c, y); }
    }
    list = [...set];
    if (!this.stopY) this.stopY = new Float32Array(this.stop.length).fill(-Infinity);
    for (const i of list) this.stopY[i] = Y && Y.has(i) ? Y.get(i) : -Infinity;
    const cells = []; let bx0 = 1e9, bz0 = 1e9, bx1 = -1, bz1 = -1;
    for (const i of list) {
      if (this.stop[i]) continue; this.stop[i] = 2; this.stopDir[2 * i] = Math.round(ox * 127); this.stopDir[2 * i + 1] = Math.round(oz * 127); cells.push(i);
      const ix = i % this.nx, iz = (i / this.nx) | 0; if (ix < bx0) bx0 = ix; if (ix > bx1) bx1 = ix; if (iz < bz0) bz0 = iz; if (iz > bz1) bz1 = iz;
    }
    cells.box = [Math.max(0, bx0 - 2), Math.max(0, bz0 - 2), Math.min(this.rx, bx1 + 2), Math.min(this.rz, bz1 + 2)];
    this._stops.set(key, cells);
  }
  // (x, z) on an obstacle: moved out of it the way out → [x, z]
  _outOfStop(x, z) {
    for (let k = 0; k < 60 && this.inside(x, z); k++) {
      const i = this.index(x, z); if (this.stop[i] !== 1) break;
      x += this.stopDir[2 * i] / 127 * this.cell; z += this.stopDir[2 * i + 1] / 127 * this.cell;
    }
    return [x, z];
  }
  deposit(x, z, vol, radius, depth = 0, mat = M_SOIL) {
    if (vol <= 0) return;
    const { nx: n, cell } = this;
    const stops = this._stops.size > 0;
    if (stops && this.inside(x, z) && this.stop[this.index(x, z)] === 1) [x, z] = this._outOfStop(x, z);   // (a tyre — not a bucket's footprint (2): what is tipped there lands on it)
    const r = Math.max(radius, cell * 0.8);
    const reach = r * 2.2;
    const ix0 = Math.max(0, Math.floor(this.toCellX(x - reach))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(x + reach)));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(z - reach))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(z + reach)));
    let wsum = 0;
    const inv = 1 / (2 * r * r);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      if (stops && this.stop[iz * n + ix] === 1) continue;
      const dx = this.toWorldX(ix) - x, dz = this.toWorldZ(iz) - z;
      wsum += Math.exp(-(dx * dx + dz * dz) * inv);
    }
    if (wsum <= 0) {
      // landed outside the grid: clamp to nearest cell
      const ix = Math.min(this.rx, Math.max(0, Math.round(this.toCellX(x))));
      const iz = Math.min(this.rz, Math.max(0, Math.round(this.toCellZ(z))));
      this._push(iz * n + ix, vol / this.cellArea, mat, depth);
      this._touch(ix, iz, ix, iz);
      return;
    }
    const k = vol / (wsum * this.cellArea);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      if (stops && this.stop[iz * n + ix] === 1) continue;
      const dx = this.toWorldX(ix) - x, dz = this.toWorldZ(iz) - z;
      this._push(iz * n + ix, k * Math.exp(-(dx * dx + dz * dz) * inv), mat, depth);
    }
    this._touch(ix0, iz0, ix1, iz1);
  }

  // A heap poured from above onto (x, z), as it rests: its surface is the higher of the ground under
  // it and a heap at the material's slope s whose top rises as the volume grows — on any ground,
  // over another heap, against a wall — so there is (almost) nothing left to slump when it is done.
  // heapStart → a state for the place; heapTo(state, v) brings it to the volume v (model), the
  // material laid in the layers (what grows on a cell over the step is pushed on top of it).
  // (445, the owner: «они выглядят как конусы»: a tipped heap is no cone. The body empties while the truck creeps off: several tips in a row,
  // run into one another, one higher; its top blunt, not a point; its foot runs out flatter — what rolls down rolls on; the sides bulge and
  // sag where portions slid. rough: how lumpy the stuff is; long: how far the truck crept — a barrow hardly; yaw: the way the truck stood)
  heapStart(x, z, vMax, s, rough = 1, long = 0.35, yaw = Math.random() * 6.28) {
    const { nx: n, nat, loose, conc, top } = this, R1 = Math.cbrt(3 * vMax / (Math.PI * s)), R = R1 * 2, rnd = Math.random;
    const ix0 = Math.max(0, Math.floor(this.toCellX(x - R))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(x + R)));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(z - R))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(z + R)));
    // (each cell: the height the heap's surface reaches it at — its ground lifted by the fall from the top; in that order,
    // with the running sums, the top for a volume comes straight out)
    const c = Math.cos(yaw), q = Math.sin(yaw), H = s * R1 * 0.82, r0 = 0.15 * R1, side = rnd() < 0.5 ? 1 : -1, list = [];
    const tips = [-0.34, -0.02, 0.31].map((t, i) => { const a = (t + (rnd() - 0.5) * 0.12) * R1 * side * long, b = (rnd() - 0.5) * 0.3 * R1; return [x + a * c - b * q, z + a * q + b * c, H * [0.01, 0.05, 0.16][i] * (0.7 + 0.6 * rnd())]; });
    const sd = rnd() * 1000, h2 = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7 + sd) * 43758.5453; return v - Math.floor(v); };
    const nz = (u, v) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, F = f * f * (3 - 2 * f), G = g * g * (3 - 2 * g); return (h2(i, j) * (1 - F) + h2(i + 1, j) * F) * (1 - G) + (h2(i, j + 1) * (1 - F) + h2(i + 1, j + 1) * F) * G - 0.5; };
    // (tongues of what slid: 0.3–0.6 m wide, from 0.7 of the height down, fanning out at the foot; a barrowful too small for them)
    if (vMax * MODEL_SCALE ** 3 < 0.2) rough = Math.min(rough, 0.85);
    const l1 = 0.42 * R1, l2 = Math.max(0.15 * R1, 3 * this.cell), w = 0.045 * H, mt = 1 / MODEL_SCALE, slid = vMax * MODEL_SCALE ** 3 < 0.5 ? [] : Array.from({ length: 2 + Math.floor(rnd() * 3) }, (_, i) => { const a = i * 1.9 + rnd() * 1.2 + yaw; return [Math.cos(a), Math.sin(a), (0.13 + 0.12 * rnd()) * mt, (0.026 + 0.024 * rnd()) * mt * Math.min(1.25, rough)]; });
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const X = this.toWorldX(ix), Z = this.toWorldZ(iz); if (Math.hypot(X - x, Z - z) > R) continue;
      let e = 0; for (const [tx, tz, o] of tips) e += Math.exp(-(1.0 * s * (Math.hypot(X - tx, Z - tz, r0) - r0) + o) / w);
      let D = -w * Math.log(e + 1e-30); const v = D / H, u = v - 0.68, k = Math.max(0, Math.min(1, (v - 0.55) / 0.3)); if (u > 0) D -= H * (u < 0.2 ? 0.5 * u * u / 0.4 : 0.5 * (u - 0.1));
      for (const [sx, sz, sw, sh] of slid) { const al = (X - x) * sx + (Z - z) * sz; if (al < 0 || v < 0.3) continue; const b = ((X - x) * sz - (Z - z) * sx) / (sw * (1 + 0.5 * k)); D -= sh * Math.exp(-b * b) * Math.min(1, (v - 0.3) / 0.2); }
      D += H * rough * ((1 - 0.4 * k) * 0.12 * nz((X - x) / l1, (Z - z) / l1) + (1 - 0.7 * k) * 0.035 * nz((X - x) / l2 + 40, (Z - z) / l2));
      const i = iz * n + ix; list.push([nat[i] + loose[i] + conc[i] + top[i] + D, i]);
    }
    list.sort((a, b) => a[0] - b[0]);
    const key = Float64Array.from(list, (q) => q[0]), idx = Int32Array.from(list, (q) => q[1]), pre = new Float64Array(key.length + 1);
    for (let k = 0; k < key.length; k++) pre[k + 1] = pre[k] + key[k];
    return { key, idx, pre, cur: new Float64Array(key.length), n: 0, A: key[0] ?? 0, laid: 0, box: [ix0, iz0, ix1, iz1], tips };   // (tips: in the order they grow)
  }
  heapTo(H, v, mat = M_SOIL, depth = 0) {
    const { key, idx, pre, cur } = H, N = key.length, q = v / this.cellArea;
    if (!N || !(v > H.laid)) return;
    // (k cells under the cone: the top A = (q + Σkey) / k, the right k the one where it falls between
    // the k-th key and the next)
    let k = Math.max(1, H.n), A = (q + pre[k]) / k;
    while (k < N && A > key[k]) { k++; A = (q + pre[k]) / k; }
    H.n = k; H.A = A;
    // (and the mesh redone over what grew, not the whole place)
    let x0 = Infinity, z0 = Infinity, x1 = -1, z1 = -1;
    const nx = this.nx;
    for (let j = 0; j < k; j++) {
      const h = A - key[j], dh = h - cur[j];
      if (dh > 1e-9) { const i = idx[j], ix = i % nx, iz = (i / nx) | 0; this._push(i, dh, mat, depth); cur[j] = h; if (ix < x0) x0 = ix; if (ix > x1) x1 = ix; if (iz < z0) z0 = iz; if (iz > z1) z1 = iz; }
    }
    H.laid = v;
    if (x1 >= 0) this._touch(x0, z0, x1, z1);
  }

  // Granular relaxation (angle of repose). Returns true while still moving.
  relax(iterations = 4) {
    for (let it = 0; it < iterations && this.active; it++) this._relaxOnce();
    return !!this.active;
  }

  // what changed since the last call (edits, slumping): its thin fins crumble — once a frame (main.js)
  despike() { this._clearFoot(); if (this._spikeBox) { const b = this._spikeBox; this._spikeBox = null; this._despike(b); this._spikeBox = null; } }

  // a bucket's footprint (stops of kind 2 with the steel's underside known): what is loose there over the underside + 10 mm is in the
  // bucket's place — it goes out past its wall the way it last went (the realist: «всё, что в следе выше низа ковша, уходит за стенку»)
  _clearFoot() {
    if (!this._stops.size || !this.stopY) return;
    const n = this.nx, T = 0.01 / MODEL_SCALE;
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    for (const cells of this._stops.values()) for (const i of cells) {
      if (this.stop[i] !== 2) continue;
      const y = this.stopY[i]; if (!(y > -1e30)) continue;
      const ex = Math.min(this.loose[i], this.nat[i] + this.loose[i] - (y + T)); if (!(ex > 1e-7)) continue;
      const dx = this.stopDir[2 * i] / 127, dz = this.stopDir[2 * i + 1] / 127, dl = Math.hypot(dx, dz);
      let ix = i % n, iz = (i / n) | 0, j = -1;
      const free = (jx, jz) => jx >= 0 && jz >= 0 && jx <= this.rx && jz <= this.rz && !this.stop[jz * n + jx] && this.conc[jz * n + jx] <= 1e-6;
      if (dl >= 0.1) for (let k = 1; k <= 60; k++) { const jx = Math.round(ix + dx / dl * k), jz = Math.round(iz + dz / dl * k); if (free(jx, jz)) { j = jz * n + jx; break; } }
      // (no way it went — it stood since it came: the nearest cell out of the footprint, ring by ring; what fell there from its lip
      // stood a column metres high — 1 litre in a 31 mm cell is a metre: the owner's «сосульки»)
      for (let r = 1; j < 0 && r <= 40; r++) for (let q = -r; q <= r && j < 0; q++) for (const [jx, jz] of [[ix + q, iz - r], [ix + q, iz + r], [ix - r, iz + q], [ix + r, iz + q]]) if (free(jx, jz)) { j = jz * n + jx; break; }
      if (j < 0) continue;
      this._move(i, j, ex);
      for (const c of [i, j]) { const cx = c % n, cz = (c / n) | 0; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cz < z0) z0 = cz; if (cz > z1) z1 = cz; }
    }
    if (x1 >= 0) { this.active = grow(this.active, x0 - 1, z0 - 1, x1 + 1, z1 + 1, this.rx, this.rz); this._markMesh(x0 - 1, z0 - 1, x1 + 1, z1 + 1); }
  }

  // A fin of ground one or two cells thick (3–6 cm) standing over the ground on both its sides crumbles (the owner, 2026-11-28: «грунт
  // кольями идёт вверх» — the bucket's cut left thin native walls between its bands, up to 15 cm: native ground holds a steep face, not a
  // blade). Over SPIKE above the higher side it falls: its loose first, then its native ground as loose soil, onto its lower side (never
  // into a bucket's footprint while there is another) — then it slumps as loose does. Done once a frame over what was touched.
  _despike(b) {
    const { nx: n, nat, loose, conc, zone, rx, rz, stop } = this, tr = this._trenchMask(), T = SPIKE, T3 = SPIKE3, H = (i) => nat[i] + loose[i];
    const AX = [[1, 0], [0, 1], [1, 1], [1, -1]];
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    const ok = (i) => conc[i] <= 1e-6 && this.top[i] <= 1e-6;
    const drop = (i, to, amt) => {
      if (!(amt > 1e-7)) return;
      this.spikeMoved = (this.spikeMoved || 0) + amt;   // (for the tests: how much it has had to crumble — a safety net, not the cure)
      const mL = Math.min(loose[i], amt); if (mL > 0) this._move(i, to, mL);
      const mN = Math.min(amt - mL, nat[i] - this.floorY);
      if (mN > 0) { const dN = this.orig[i] - nat[i] + mN / 2; nat[i] -= mN; this._push(to, mN, M_SOIL, dN); this.spikeNative = (this.spikeNative || 0) + mN; }
      for (const c of [i, to]) { const cx = c % n, cz = (c / n) | 0; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cz < z0) z0 = cz; if (cz > z1) z1 = cz; }
    };
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      for (let iz = Math.max(3, b.z0); iz <= Math.min(rz - 3, b.z1); iz++) for (let ix = Math.max(3, b.x0); ix <= Math.min(rx - 3, b.x1); ix++) {
        const i = iz * n + ix; if (!ok(i)) continue;
        for (const [ax, az] of AX) {
          const a = az * n + ax, lo = i - a, hi = i + a;
          if (!ok(lo) || !ok(hi) || zone[lo] !== zone[i] || zone[hi] !== zone[i]) continue;
          if (tr && (tr[lo] !== tr[i] || tr[hi] !== tr[i])) continue;   // (a trench's own wall: upright, no fin — 440)
          // (one cell thick)
          let w = H(i) - Math.max(H(lo), H(hi));
          if (w > T) {
            const sideA = stop[lo] && !stop[hi] ? hi : stop[hi] && !stop[lo] ? lo : H(lo) < H(hi) ? lo : hi, other = sideA === lo ? hi : lo;
            const e = H(i) - (Math.max(H(lo), H(hi)) + T * 0.5);
            drop(i, sideA, e * 0.6); drop(i, other, e * 0.4); any = true; continue;
          }
          // (a hole one cell wide deeper than SPIKE under both sides: its edges crumble into it — the same fin the other way: a black pit
          // of a dot on the screen; a tooth's or a rake's furrow is shallower and stays; not under a bucket or a tyre standing there — the
          // steel holds it)
          w = Math.min(H(lo), H(hi)) - H(i);
          if (w > T && !stop[i]) { const e = w - T * 0.5; drop(lo, i, e * (H(lo) >= H(hi) ? 0.55 : 0.45)); drop(hi, i, e * (H(lo) >= H(hi) ? 0.45 : 0.55)); any = true; continue; }
          // (two cells thick: i and the next one along the axis)
          const lo2 = i - a, hi2 = i + 2 * a; if (hi2 < 0 || hi2 >= nat.length || !ok(hi) || !ok(hi2) || zone[hi2] !== zone[i] || (tr && tr[hi2] !== tr[i])) continue;
          w = Math.min(H(i), H(hi)) - Math.max(H(lo2), H(hi2));
          if (w > T) {
            const base = Math.max(H(lo2), H(hi2)) + T * 0.5;
            drop(i, lo2, H(i) - base); drop(hi, hi2, H(hi) - base); any = true; continue;
          }
          // (three cells thick — 9 cm: over 8 cm it is a blade too)
          const m3 = i + a, hi3 = i + 3 * a; if (hi3 < 0 || hi3 >= nat.length || !ok(hi3) || !ok(i + 2 * a) || zone[hi3] !== zone[i] || (tr && tr[hi3] !== tr[i])) continue;
          w = Math.min(H(i), H(m3), H(i + 2 * a)) - Math.max(H(lo2), H(hi3));
          if (w > T3) {
            const base = Math.max(H(lo2), H(hi3)) + T3 * 0.5;
            drop(i, lo2, H(i) - base); drop(i + 2 * a, hi3, H(i + 2 * a) - base); drop(m3, i, (H(m3) - base) * 0.5); drop(m3, i + 2 * a, Math.max(0, H(m3) - base)); any = true;
          }
        }
      }
      if (!any) break;
    }
    if (x1 >= 0) { this.active = grow(this.active, x0 - 1, z0 - 1, x1 + 1, z1 + 1, this.rx, this.rz); this._markMesh(x0 - 1, z0 - 1, x1 + 1, z1 + 1); }
  }

  // In-place (Gauss–Seidel) pass: each over-steep pair is relaxed straight to
  // its limit angle, alternating the sweep direction to avoid a bias.
  // Unconditionally stable, exactly volume-conserving.
  _relaxOnce() {
    const a = this.active;
    const { nx: n, cell, nat, loose, orig, rx, rz, conc, top, topM } = this;
    // (native ground holds a wall near upright; a beach's sand does not: it runs down to ~38° — the realist, 2026-12-09: no wall over
    // 150 mm steeper than 40° two seconds after the bucket; what runs down is the place's own material)
    const sandy = this.natMat === M_SAND, tN = sandy ? Math.tan(38 * Math.PI / 180) : REPOSE_NATIVE, natM = sandy ? M_SAND : M_SOIL;
    const fwd = (this._sweep = !this._sweep);
    const D1 = cell, D2 = cell * Math.SQRT2;
    const x0 = a.x0, z0 = a.z0, x1 = a.x1, z1 = a.z1;
    let mx0 = 1e9, mz0 = 1e9, mx1 = -1, mz1 = -1;
    const NB = fwd ? NB_FWD : NB_BWD, stop = this._stops.size ? this.stop : null, tr = this._trenchMask();
    for (let zz = z0; zz <= z1; zz++) {
      const iz = fwd ? zz : z1 - (zz - z0);
      for (let xx = x0; xx <= x1; xx++) {
        const ix = fwd ? xx : x1 - (xx - x0);
        const i = iz * n + ix;
        for (let k = 0; k < 4; k++) {
          const jx = ix + NB[k][0], jz = iz + NB[k][1];
          if (jx < 0 || jx > rx || jz < 0 || jz > rz) continue;
          const j = jz * n + jx;
          if (stop && (stop[i] || stop[j])) continue;   // (against a tyre: it lies against it, not under it)
          // (into or out of a blind area: only what is over the board's top, at the boards)
          let zCap = Infinity;
          if (this.zone[i] !== this.zone[j]) {
            const zt = Math.min(this.zTop[i] || Infinity, this.zTop[j] || Infinity), hi = Math.max(nat[i] + loose[i], nat[j] + loose[j]);
            if (!(hi > zt)) continue;
            zCap = hi - zt;
          }
          if (conc[i] > 1e-6 || conc[j] > 1e-6) {
            // concrete itself does not slide here, but what lies on it does (sand on a
            // slab, off its edge), and loose material next to a slab slides onto it
            const d = nat[i] + loose[i] + conc[i] + top[i] - nat[j] - loose[j] - conc[j] - top[j];
            const dist = NB[k][2] ? D2 : D1, ad = d < 0 ? -d : d;
            if (ad <= REPOSE_MIN * dist) continue;
            const src = d > 0 ? i : j, dst = d > 0 ? j : i, onC = conc[src] > 1e-6;
            const avail = onC ? top[src] : loose[src];
            if (avail <= 0) continue;
            const lim = REPOSE[onC ? topM[src] : this.topMat(src)] * dist;
            if (ad <= lim) continue;
            const m = Math.min((ad - lim) * 0.5, avail);
            if (onC) { top[src] -= m; this._push(dst, m, topM[src], this.ldep[src]); }
            else this._move(src, dst, m);
            if (m > 1e-7) {
              const ax = ix < jx ? ix : jx, bx = ix < jx ? jx : ix, az = iz < jz ? iz : jz, bz = iz < jz ? jz : iz;
              if (ax < mx0) mx0 = ax; if (bx > mx1) mx1 = bx;
              if (az < mz0) mz0 = az; if (bz > mz1) mz1 = bz;
            }
            continue;
          }
          const d = nat[i] + loose[i] - nat[j] - loose[j];
          const dist = NB[k][2] ? D2 : D1;
          const ad = d < 0 ? -d : d;
          if (ad <= REPOSE_MIN * dist) continue;
          const src = d > 0 ? i : j, dst = d > 0 ? j : i;
          // loose material slides until the pair is at the angle of repose of the
          // material on top (sand flatter than crushed stone)
          const lim = REPOSE[this.topMat(src)] * dist;
          let moved = 0, mL = 0;
          if (ad > lim && loose[src] > 0) {
            mL = this._move(src, dst, Math.min((ad - lim) * 0.5, loose[src], zCap));
            moved += mL;
          }
          if (zCap < Infinity) { if (mL > 1e-7) { const ax = ix < jx ? ix : jx, bx = ix < jx ? jx : ix, az = iz < jz ? iz : jz, bz = iz < jz ? jz : iz; if (ax < mx0) mx0 = ax; if (bx > mx1) mx1 = bx; if (az < mz0) mz0 = az; if (bz > mz1) mz1 = bz; } continue; }
          // an over-steep wall of native ground crumbles into loose soil
          const limN = tr && !sandy && tr[i] !== tr[j] ? Math.max(tN * dist, TRENCH_HOLD) : tN * dist, adN = ad - 2 * mL;
          if (adN > limN) {
            const mN = Math.min((adN - limN) * 0.5, nat[src] - this.floorY);
            if (mN > 0) {
              const dN = orig[src] - nat[src] + mN / 2;
              nat[src] -= mN; this._push(dst, mN, natM, dN); moved += mN;
            }
          }
          if (moved > 1e-7) {
            const ax = ix < jx ? ix : jx, bx = ix < jx ? jx : ix, az = iz < jz ? iz : jz, bz = iz < jz ? jz : iz;
            if (ax < mx0) mx0 = ax; if (bx > mx1) mx1 = bx;
            if (az < mz0) mz0 = az; if (bz > mz1) mz1 = bz;
          }
        }
      }
    }
    if (mx1 < 0) { this.active = null; return; }
    this.active = { x0: Math.max(0, mx0 - 2), z0: Math.max(0, mz0 - 2), x1: Math.min(rx, mx1 + 2), z1: Math.min(rz, mz1 + 2) };
    this._markMesh(mx0 - 1, mz0 - 1, mx1 + 1, mz1 + 1);
  }

  _markMesh(x0, z0, x1, z1) {
    this._chg(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
    this._spikeBox = grow(this._spikeBox, x0 - 2, z0 - 2, x1 + 2, z1 + 2, this.rx, this.rz);
    this.meshDirty = grow(this.meshDirty, x0, z0, x1, z1, this.rx, this.rz);
    this.version++;
  }

  // is concrete still moving somewhere (null = at rest); setting it to null stops it
  get cActive() { return this._tList && this._tList.length ? this._tList : null; }
  set cActive(v) { if (!v && this._tList) { for (const t of this._tList) this._tAct[t] = 0; this._tList.length = 0; } }

  _tileOn(t) { if (!this._tAct[t]) { this._tAct[t] = 1; this._tList.push(t); } }

  // Mean depth below natural ground over the cells for which inside(x, z) holds,
  // scanning only the given bounding box.
  regionDepth(bb, inside) {
    const n = this.nx;
    const ix0 = Math.max(0, Math.ceil(this.toCellX(bb.x0))), ix1 = Math.min(this.rx, Math.floor(this.toCellX(bb.x1)));
    const iz0 = Math.max(0, Math.ceil(this.toCellZ(bb.z0))), iz1 = Math.min(this.rz, Math.floor(this.toCellZ(bb.z1)));
    let depthSum = 0, cnt = 0;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const x = this.toWorldX(ix), z = this.toWorldZ(iz);
      if (inside && !inside(x, z)) continue;
      depthSum += Math.max(0, TRAY.soil - this.hAt(iz * n + ix));
      cnt++;
    }
    return { meanDepth: cnt ? depthSum / cnt : 0, cells: cnt };
  }

  // minimum ground height along a segment (formwork boards stand on the lowest point)
  minAlong(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(2, Math.ceil(len / this.cell));
    let m = 1e9;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      m = Math.min(m, this.heightAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t));
    }
    return m;
  }

  excavatedVolume() {
    // everything taken out of the native ground anywhere in the tray
    let v = 0;
    for (let i = 0; i < this.nat.length; i++) v += Math.max(0, this.orig[i] - this.nat[i]);
    return v * this.cellArea;
  }

  totalVolume() {
    let v = 0;
    for (let i = 0; i < this.nat.length; i++) v += this.nat[i] - this.floorY + this.loose[i] + this.top[i];   // soil and loose materials (not concrete)
    return v * this.cellArea;
  }

  // ---- mesh ------------------------------------------------------------------
  buildMesh(material) {
    const { nx: n, nz } = this;
    const N = n * nz;
    const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), uv = new Float32Array(N * 2), soil = new Float32Array(N * 4), mats = new Float32Array(N * 4), cc = new Float32Array(N * 4);
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < n; ix++) {
      const i = iz * n + ix;
      pos[i * 3] = this.toWorldX(ix); pos[i * 3 + 2] = this.toWorldZ(iz);
      uv[i * 2] = pos[i * 3] / SOIL_TILE; uv[i * 2 + 1] = -pos[i * 3 + 2] / SOIL_TILE;
      nor[i * 3 + 1] = 1;
    }
    // the triangles in blocks of MT × MT cells, each block's run of the index one after the other:
    // each block is drawn as its own piece — one the camera (or the sun's shadow) does not see is
    // not drawn at all; the vertices are the same for all of them (one buffer)
    const idx = new Uint32Array(this.rx * this.rz * 6), MT = TILE, tiles = [];
    let k = 0;
    for (let tz = 0; tz < this.rz; tz += MT) for (let tx = 0; tx < this.rx; tx += MT) {
      const start = k;
      for (let iz = tz; iz < Math.min(this.rz, tz + MT); iz++) for (let ix = tx; ix < Math.min(this.rx, tx + MT); ix++) {
        const a = iz * n + ix, b = a + 1, c = a + n, d = c + 1;
        // alternate the diagonal to avoid directional artefacts
        if ((ix + iz) & 1) { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
        else { idx[k++] = a; idx[k++] = c; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = b; }
      }
      tiles.push({ x0: tx, z0: tz, x1: Math.min(this.rx, tx + MT), z1: Math.min(this.rz, tz + MT), start, count: k - start });
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aNor = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSoil = new THREE.BufferAttribute(soil, 4).setUsage(THREE.DynamicDrawUsage);
    // share of sand / crushed stone 5–20 / 20–40 / black topsoil in the top 2 mm (the rest is soil)
    this.aMat = new THREE.BufferAttribute(mats, 4).setUsage(THREE.DynamicDrawUsage);
    // concrete: thickness, pour time, smoothness (the shader cures it with the clock)
    this.aConc = new THREE.BufferAttribute(cc, 4).setUsage(THREE.DynamicDrawUsage);   // (+ the height of its bottom: below it a face is the soil under it — the owner: no concrete down to the bottom)
    // bitumen coat, compaction
    this.aExtra = new THREE.BufferAttribute(new Float32Array(N * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('normal', this.aNor);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aSoil', this.aSoil);
    g.setAttribute('aMat', this.aMat);
    g.setAttribute('aConc', this.aConc);
    g.setAttribute('aExtra', this.aExtra);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TRAY.soil, 0), Math.hypot(this.halfX, this.halfZ) + 0.05);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-this.halfX, 0, -this.halfZ), new THREE.Vector3(this.halfX, 0.3, this.halfZ));
    // the pieces: a geometry each over the same attributes and index (its draw range), its bounds
    // (the heights in it, kept up to date) for the culling
    const group = new THREE.Group(); group.name = 'terrain';
    this.tiles = tiles.map((T) => {
      const tg = new THREE.BufferGeometry();
      tg.setIndex(g.index); for (const [name, a] of Object.entries(g.attributes)) tg.setAttribute(name, a);
      tg.setDrawRange(T.start, T.count);
      tg.boundingSphere = new THREE.Sphere(); tg.boundingBox = new THREE.Box3();
      const m = new THREE.Mesh(tg, material); m.castShadow = true; m.receiveShadow = true; m.name = 'terrain'; m.matrixAutoUpdate = false;
      group.add(m);
      T.mesh = m; T.ymin = this.floorY; T.ymax = TRAY.soil + 0.05;
      return T;
    });
    // the sun's shadow drawn from a coarser copy of each piece (every other vertex both ways — a quarter of the triangles, the same
    // vertex buffer: it moves with every dig): the full mesh into the shadow map was half of a frame's triangles while a machine works
    // (shadows each frame), a 5 cm texel shows no finer step anyway. The copies are on layer 1 — seen by the shadow cameras only.
    const n2 = this.nx, sIdx = [], sTiles = [];
    for (const T of tiles) {
      const start = sIdx.length;
      for (let iz = T.z0; iz < T.z1; iz += 2) for (let ix = T.x0; ix < T.x1; ix += 2) {
        const jx = Math.min(T.x1, ix + 2), jz = Math.min(T.z1, iz + 2), a = iz * n2 + ix, b = iz * n2 + jx, c = jz * n2 + ix, d = jz * n2 + jx;
        sIdx.push(a, c, d, a, d, b);
      }
      sTiles.push([start, sIdx.length - start]);
    }
    const sIndex = new THREE.BufferAttribute(new Uint32Array(sIdx), 1), shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.tiles.forEach((T, k) => {
      const sg = new THREE.BufferGeometry();
      sg.setIndex(sIndex); sg.setAttribute('position', this.aPos); sg.setDrawRange(sTiles[k][0], sTiles[k][1]);
      sg.boundingBox = T.mesh.geometry.boundingBox; sg.boundingSphere = T.mesh.geometry.boundingSphere;   // (the same bounds, kept by the piece)
      const sm = new THREE.Mesh(sg, shadowMat); sm.castShadow = true; sm.receiveShadow = false; sm.name = 'terrain-shadow'; sm.matrixAutoUpdate = false; sm.layers.set(1);
      T.mesh.castShadow = false; T.shadow = sm;
      group.add(sm);
    });
    this._fitTiles(this.tiles);
    // (the group stands for the one mesh it was: its material, its geometry's dispose)
    const tl = this.tiles;
    Object.defineProperty(group, 'material', { get: () => tl[0].mesh.material, set: (v) => { for (const T of tl) T.mesh.material = v; } });
    group.geometry = { dispose: () => { for (const T of tl) T.mesh.geometry.dispose(); } };
    this.mesh = group;
    this.markAll();
    this.updateMesh();
    return this.mesh;
  }

  // a piece's box and sphere from its height range
  _boundTiles(list) {
    const c = this.cell;
    for (const T of list) {
      const g = T.mesh.geometry;
      g.boundingBox.min.set(this.toWorldX(T.x0), T.ymin, this.toWorldZ(T.z0)); g.boundingBox.max.set(this.toWorldX(T.x1), T.ymax + c, this.toWorldZ(T.z1));
      g.boundingBox.getBoundingSphere(g.boundingSphere);
    }
  }
  // the bounds of pieces of the mesh from the heights in them (a sphere round the box)
  _fitTiles(list) {
    const { nx: n, nat, loose, conc, top } = this, c = this.cell;
    for (const T of list) {
      let lo = Infinity, hi = -Infinity;
      for (let iz = T.z0; iz <= T.z1; iz++) for (let ix = T.x0; ix <= T.x1; ix++) { const i = iz * n + ix, h = nat[i] + loose[i] + conc[i] + top[i]; if (h < lo) lo = h; if (h > hi) hi = h; }
      T.ymin = lo; T.ymax = hi;
      const g = T.mesh.geometry;
      g.boundingBox.min.set(this.toWorldX(T.x0), lo, this.toWorldZ(T.z0)); g.boundingBox.max.set(this.toWorldX(T.x1), hi + c, this.toWorldZ(T.z1));
      g.boundingBox.getBoundingSphere(g.boundingSphere);
    }
  }

  updateMesh() {
    if (!this.mesh) return false;
    const rects = [];
    if (this.meshDirty) { rects.push(this.meshDirty); this.meshDirty = null; }
    if (this._mRects?.length) { rects.push(...this._mRects); this._mRects.length = 0; }
    // concrete tiles that moved (each on its own: far apart they would make one huge box)
    for (const t of this.meshTiles) {
      const tx = t % this.tnx, tz = (t / this.tnx) | 0, TS = this.TS;
      rects.push({ x0: tx * TS, z0: tz * TS, x1: Math.min(this.rx, tx * TS + TS - 1), z1: Math.min(this.rz, tz * TS + TS - 1) });
    }
    this.meshTiles.clear();
    if (!rects.length) return false;
    this.rev = (this.rev || 0) + 1;   // (the ground changed: what is counted over it is counted again — ui.tick)
    // several updates before an upload add up: one span of cells per row
    const n = this.nx, attrs = [this.aPos, this.aNor, this.aSoil, this.aMat, this.aConc, this.aExtra];
    if (!this._rowLo) { this._rowLo = new Int32Array(this.nz).fill(1e9); this._rowHi = new Int32Array(this.nz).fill(-1); this._rowsUsed = false; }
    const lo = this._rowLo, hi = this._rowHi;
    if (this._rowsUsed && !this.aPos.updateRanges.length) { lo.fill(1e9); hi.fill(-1); this._sendMat = this._sendEx = false; }   // uploaded: start over
    this._rowsUsed = true;
    // (the tiles' margins overlap: a sample is computed once per update)
    this._pass = (this._pass + 1) >>> 0 || 1;
    if (!this._done) this._done = new Uint32Array(this.nat.length);
    for (const b of rects) {
      const r = this._updateRect(b);
      for (let z = r.z0; z <= r.z1; z++) { if (r.x0 < lo[z]) lo[z] = r.x0; if (r.x1 > hi[z]) hi[z] = r.x1; }
    }
    // (the pieces the new heights went out of: their bounds grown to them — heaped up, dug down)
    if (this._grown?.size) { const list = [...this._grown].map((k) => this.tiles[k]); this._grown.clear(); this._boundTiles(list); }
    // (the owner: the phone heats while concrete flows — 6 arrays sent a row at a time, ~1500 calls a step: those unchanged are not sent)
    const send = attrs.filter((a) => (a !== this.aMat || this._sendMat) && (a !== this.aExtra || this._sendEx));
    for (const a of send) { a.clearUpdateRanges(); a.needsUpdate = true; }
    this.cStat = { sent: send.length };   // (for the tests)
    // runs of rows: a full-width block when wide, else a range per row
    for (let z = 0; z < this.nz; z++) {
      if (hi[z] < 0) continue;
      if (hi[z] - lo[z] > n * 0.5) {
        let z1 = z; while (z1 + 1 < this.nz && hi[z1 + 1] >= 0 && hi[z1 + 1] - lo[z1 + 1] > n * 0.5) z1++;
        for (const a of send) a.addUpdateRange(z * n * a.itemSize, (z1 - z + 1) * n * a.itemSize);
        z = z1;
      } else for (const a of send) a.addUpdateRange((z * n + lo[z]) * a.itemSize, (hi[z] - lo[z] + 1) * a.itemSize);
    }
    return true;
  }

  // recompute the mesh data of a rectangle of cells (with a margin for normals and
  // the cavity term); returns the rectangle that changed
  _updateRect(b) {
    const { nx: n, cell, nat, loose, orig, rx, rz, conc, cTime, cSm, top, topM } = this;
    const pos = this.aPos.array, nor = this.aNor.array, soil = this.aSoil.array, mats = this.aMat.array, cc = this.aConc.array, ex = this.aExtra.array, { lH, lM, lN, bit, comp } = this;
    const occ = this._occ;
    const OR = 4; // occlusion probe radius (cells)
    const ox0 = Math.max(0, b.x0 - OR - 1), ox1 = Math.min(rx, b.x1 + OR + 1);
    const oz0 = Math.max(0, b.z0 - OR - 1), oz1 = Math.min(rz, b.z1 + OR + 1);
    // (a board's cell by the concrete is shown at the concrete's level, never over the board's top — see below; the normals
    // are taken from the same heights, or the concrete by the board was lit as a slope down into it)
    const wl = this.wall, lifted = (i) => {
      const h = nat[i] + loose[i] + conc[i] + top[i];
      if (!(wl[i] > 0)) return h;   // (a board's cell with concrete in it too — it got there before the board, or ran in: the same)
      let hj = h; for (const k of [i - 1, i + 1, i - n, i + n]) { if (k < 0 || k >= wl.length || wl[k] > 0 || conc[k] <= 1e-6) continue; const hk = nat[k] + loose[k] + conc[k] + top[k]; if (hk > hj) hj = hk; }
      return Math.max(h, Math.min(hj, wl[i] - BOARD_SHOW));
    };
    // (the heights of the rect and the probes' reach, once: each cell asked its neighbours 12 times — normals and cavity)
    const hx0 = Math.max(0, ox0 - OR), hx1 = Math.min(rx, ox1 + OR), hz0 = Math.max(0, oz0 - OR), hz1 = Math.min(rz, oz1 + OR), hw = hx1 - hx0 + 1;
    const need = hw * (hz1 - hz0 + 1);
    if (!this._hb || this._hb.length < need) this._hb = new Float64Array(Math.max(need, 4096));
    const hb = this._hb;
    for (let iz = hz0; iz <= hz1; iz++) { const r = (iz - hz0) * hw - hx0, o = iz * n; for (let ix = hx0; ix <= hx1; ix++) hb[r + ix] = lifted(o + ix); }
    const H = (ix, iz) => {
      ix = ix < 0 ? 0 : ix > rx ? rx : ix;
      iz = iz < 0 ? 0 : iz > rz ? rz : iz;
      return hb[(iz - hz0) * hw + ix - hx0];
    };
    const done = this._done, pass = this._pass, tiles = this.tiles, tnx = tiles ? Math.ceil(rx / TILE) : 0, tnz = tiles ? Math.ceil(rz / TILE) : 0;
    const c4 = 4 * cell * cell, CF = this._castFaces();
    for (let iz = oz0; iz <= oz1; iz++) for (let ix = ox0; ix <= ox1; ix++) {
      const i = iz * n + ix;
      if (done && done[i] === pass) continue;
      if (done) done[i] = pass;
      const m0 = mats[i * 4], m1 = mats[i * 4 + 1], m2 = mats[i * 4 + 2], m3 = mats[i * 4 + 3], e0 = ex[i * 2], e1 = ex[i * 2 + 1];
      let h = nat[i] + loose[i] + conc[i] + top[i];
      // (a board's cell by the concrete — the boards are walls with a margin of half a cell on its side, so the concrete stood
      // a cell short of the board and its surface fell into a dark gap there, the owner's photo: shown at the concrete's own
      // level up to the board, never over its top — inside the board it is hidden)
      let lift = -1, edge = 0;   // (edge: −1 the concrete is by the board's inner face, +1 by its outer one — what ran over)
      const onFace = this.wfOk && this.wall[i] > 0 && this.wfOk[i];
      if (this.wall[i] > 0 && ix > 0 && ix < rx && iz > 0 && iz < rz) {
        let hj = h;
        for (const k of [i - 1, i + 1, i - n, i + n]) {
          if (this.wall[k] > 0 || conc[k] <= 1e-6) continue;
          const side = onFace ? Math.sign((k === i - 1 ? -1 : k === i + 1 ? 1 : 0) * this.wnx[i] + (k === i - n ? -1 : k === i + n ? 1 : 0) * this.wnz[i]) || -1 : -1;
          if (edge === 0 || side < 0) edge = side;   // (inside wins)
          const hk = nat[k] + loose[k] + conc[k] + top[k]; if (side === edge && hk > hj) { hj = hk; lift = k; } }
        if (lift >= 0) { const hl = Math.min(hj, this.wall[i] - BOARD_SHOW); if (hl > h) h = hl; else lift = -1; }
      }
      // (under a board: the cell by the concrete on the board's inner face at the concrete's level, the rest just inside the face at
      // the ground's — the step from the one to the other is the board's face itself, never a slope out past the board)
      if (onFace && !edge) h = nat[i] + loose[i] + top[i];
      // (a strip with its boards off: the first bare cell at the concrete's level on its face, the one behind it at the face's foot on the ground)
      let side = -1, foot = -1;
      if (CF && CF.wfOk[i] && !(this.wall[i] > 0) && conc[i] <= 1e-6 && ix > 1 && ix < rx - 1 && iz > 1 && iz < rz - 1) {
        side = this._castBy(CF, i);
        if (side >= 0) h = nat[side] + loose[side] + conc[side] + top[side];
        else for (const k of [i - 1, i + 1, i - n, i + n, i - n - 1, i - n + 1, i + n - 1, i + n + 1]) { const j = this._castBy(CF, k); if (j >= 0) { foot = j; break; } }
      }
      pos[i * 3 + 1] = h;
      if (side >= 0 || foot >= 0) { const off = side >= 0 ? 0 : 0.6 * MM_FACE; pos[i * 3] = CF.wfx[i] + CF.wnx[i] * off; pos[i * 3 + 2] = CF.wfz[i] + CF.wnz[i] * off; }
      else if (onFace) { const off = edge < 0 ? -0.6 * MM_FACE : edge > 0 ? this.wft[i] + 0.6 * MM_FACE : 0.6 * MM_FACE; pos[i * 3] = this.wfx[i] + this.wnx[i] * off; pos[i * 3 + 2] = this.wfz[i] + this.wnz[i] * off; }
      else { pos[i * 3] = this.toWorldX(ix); pos[i * 3 + 2] = this.toWorldZ(iz); }
      if (tiles) {
        // (the height out of its piece's range: the range grows — the culling keeps seeing it)
        const tk = Math.min(tnx - 1, (ix / TILE) | 0) + Math.min(tnz - 1, (iz / TILE) | 0) * tnx, T = tiles[tk];
        if (h < T.ymin || h > T.ymax) { if (h < T.ymin) T.ymin = h; else T.ymax = h; (this._grown ||= new Set()).add(tk); }
      }
      const hx = H(ix + 1, iz) - H(ix - 1, iz), hz = H(ix, iz + 1) - H(ix, iz - 1);
      const inv = 1 / Math.sqrt(hx * hx + c4 + hz * hz);   // (not Math.hypot: slow in V8 — a third of a redraw of flowing concrete)
      nor[i * 3] = -hx * inv; nor[i * 3 + 1] = 2 * cell * inv; nor[i * 3 + 2] = -hz * inv;
      // cheap cavity term: how far this point sits below its surroundings
      let m = 0;
      m += H(ix + OR, iz) + H(ix - OR, iz) + H(ix, iz + OR) + H(ix, iz - OR);
      m += H(ix + 2, iz + 2) + H(ix - 2, iz - 2) + H(ix - 2, iz + 2) + H(ix + 2, iz - 2);
      const cav = (m / 8 - h) / 0.006;
      occ[i] = cav < 0 ? 0 : cav > 1 ? 1 : cav;
      soil[i * 4] = Math.max(0, orig[i] - nat[i]);
      // loose soil shows as loose soil: on a slab that is soil lying on it (what is under the slab is hidden)
      soil[i * 4 + 1] = conc[i] > 1e-6 ? (topM[i] === 0 ? top[i] : 0) : loose[i];
      soil[i * 4 + 2] = occ[i];
      soil[i * 4 + 3] = this.ldep[i];
      let f1 = 0, f2 = 0, f3 = 0, f4 = 0;
      for (let k = lN[i] - 1, rest = 0.002; k >= 0 && rest > 0; k--) {
        const h = Math.min(rest, lH[i * LAYERS + k]), m = lM[i * LAYERS + k];
        if (m === 1) f1 += h; else if (m === 2) f2 += h; else if (m === 3) f3 += h; else if (m === 4) f4 += h;
        rest -= h;
      }
      if (conc[i] > 1e-6) {
        // the slab covers the layers under it; what lies on it shows instead
        f1 = f2 = f3 = f4 = 0;
        const tm = topM[i], th = Math.min(top[i], 0.002);
        if (tm === 1) f1 = th; else if (tm === 2) f2 = th; else if (tm === 3) f3 = th; else if (tm === 4) f4 = th;
      }
      mats[i * 4] = f1 * 500; mats[i * 4 + 1] = f2 * 500; mats[i * 4 + 2] = f3 * 500; mats[i * 4 + 3] = f4 * 500;
      // under a cover of sand / stone the concrete fades out (gone at ~1.3 mm of the model)
      const cover = top[i] > 0 ? Math.pow(Math.max(0, 1 - top[i] / 0.0013), 3) : 1;
      cc[i * 4] = conc[i] * cover; cc[i * 4 + 1] = cTime[i]; cc[i * 4 + 2] = cSm[i]; cc[i * 4 + 3] = conc[i] > 1e-6 ? nat[i] + loose[i] : h + 0.0012;   // (bare ground: the concrete ends at it — −1000 let a face's colour run on over the soil a cell out, a pale toothed skirt round a slab, 438)
      ex[i * 2] = bit[i]; ex[i * 2 + 1] = conc[i] > 1e-6 ? 0 : comp[i];
      // the foot of a concrete face (e.g. after the boards are stripped): the face
      // belongs to the concrete, not to the soil below it
      // (under a board, off the concrete's edge: the ground's look — the board hides it, but its triangles reach out under the board's
      // lower edge: concrete-coloured there it read as a grey strip of concrete under the boards — the realist)
      if (onFace && !edge) { cc[i * 4] = 0; cc[i * 4 + 3] = -1000; }
      else if (side >= 0) { cc[i * 4] = conc[side]; cc[i * 4 + 1] = cTime[side]; cc[i * 4 + 2] = cSm[side]; cc[i * 4 + 3] = nat[side] + loose[side]; ex[i * 2] = bit[side]; soil[i * 4 + 1] = 0; mats[i * 4] = mats[i * 4 + 1] = mats[i * 4 + 2] = mats[i * 4 + 3] = 0; }
      else if (foot >= 0) { cc[i * 4] = conc[foot]; cc[i * 4 + 1] = cTime[foot]; cc[i * 4 + 2] = cSm[foot]; cc[i * 4 + 3] = Math.max(nat[foot] + loose[foot], h + 0.00005); ex[i * 2] = Math.max(bit[i], bit[foot]); }
      else if (lift >= 0) { cc[i * 4] = conc[lift]; cc[i * 4 + 1] = cTime[lift]; cc[i * 4 + 2] = cSm[lift]; cc[i * 4 + 3] = nat[i] + loose[i]; ex[i * 2] = bit[lift]; soil[i * 4 + 1] = 0; mats[i * 4] = mats[i * 4 + 1] = mats[i * 4 + 2] = mats[i * 4 + 3] = 0; }
      else if (conc[i] <= 1e-6 && ix > 0 && ix < rx && iz > 0 && iz < rz) {
        let j = -1, hj = h + 0.002;
        for (const k of [i - 1, i + 1, i - n, i + n]) { const hk = nat[k] + loose[k] + conc[k] + top[k]; if (conc[k] > 1e-5 && hk > hj) { hj = hk; j = k; } }
        if (j < 0) for (const k of [i - n - 1, i - n + 1, i + n - 1, i + n + 1]) { const hk = nat[k] + loose[k] + conc[k] + top[k]; if (conc[k] > 1e-5 && hk > hj) { hj = hk; j = k; } }   // (off a slab's corner: a pale wedge there else)
        if (j >= 0) { cc[i * 4] = conc[j]; cc[i * 4 + 1] = cTime[j]; cc[i * 4 + 2] = cSm[j]; cc[i * 4 + 3] = Math.max(nat[j] + loose[j], h + 0.00005); ex[i * 2] = Math.max(bit[i], bit[j]); }   // (down to the ground there, not over it)
      }
      // (over a trench's wall the bottom's sand or gravel does not climb: a cell of bare ground standing 150 mm and more over a bedded one takes minus what
      // lies there — between the two it is nothing but for the lowest twentieth of the wall; the realist, 442)
      if (conc[i] <= 1e-6 && loose[i] <= 1e-6 && side < 0 && foot < 0 && !onFace && ix > 0 && ix < rx && iz > 0 && iz < rz && (Math.abs(hx) > WALL_BED || Math.abs(hz) > WALL_BED)) {
        let j = -1, hj = h - WALL_BED; for (const k of [i - 1, i + 1, i - n, i + n, i - n - 1, i - n + 1, i + n - 1, i + n + 1]) { const hk = nat[k] + loose[k]; if (conc[k] <= 1e-6 && lN[k] && loose[k] > 1e-5 && hk < hj) { hj = hk; j = k; } }
        if (j >= 0) { const m = lM[j * LAYERS + lN[j] - 1], d = -Math.min(24, Math.max(3, (h - hj) / (25 * MM_FACE))); if (m >= 1 && m <= 4) mats[i * 4 + m - 1] = d; soil[i * 4 + 1] = d * loose[j]; }   // (nor its looseness: the wall is a cut)
      }
      // (what of the layers' materials and the coats changed: flowing concrete changes neither — they are not sent to the GPU then)
      if (m0 !== mats[i * 4] || m1 !== mats[i * 4 + 1] || m2 !== mats[i * 4 + 2] || m3 !== mats[i * 4 + 3]) this._sendMat = true;
      if (e0 !== ex[i * 2] || e1 !== ex[i * 2 + 1]) this._sendEx = true;
    }
    return { x0: ox0, z0: oz0, x1: ox1, z1: oz1 };
  }

  // ---- concrete --------------------------------------------------------------------------
  // Formwork boards become walls the concrete cannot flow into. Each entry: a, b (the
  // line), n (direction from the line into the board), t (board thickness), top.
  setWalls(list) {
    const { wall, nx: n, cell } = this, was = wall.slice();
    wall.fill(0);
    // (for each board's cell: the point on the board's inner face it is drawn at, and the way into the board — the mesh's vertices
    // under a board are moved onto its face, so the step from the concrete down to the ground is the board's face itself; at 31 mm
    // a cell, wider than a 25 mm board, the slope between them came out past the board's outer face as a concrete wedge up the
    // boards' outside, growing as the form filled: the owner)
    const N = wall.length; if (!this.wfx || this.wfx.length !== N) { this.wfx = new Float32Array(N); this.wfz = new Float32Array(N); this.wnx = new Float32Array(N); this.wnz = new Float32Array(N); this.wft = new Float32Array(N); this.wfOk = new Uint8Array(N); } else this.wfOk.fill(0);
    const pad = cell * 0.55, meet = cornersIn(list);
    for (const w of list) {
      const [ax, az] = w.a, [bx, bz] = w.b, [nx, nz] = w.n;
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 1e-6) continue;
      const ux = dx / L, uz = dz / L, over = w.t + cell * 1.7;
      const xs = [ax - ux * over, bx + ux * over, ax - ux * over + nx * w.t, bx + ux * over + nx * w.t];
      const zs = [az - uz * over, bz + uz * over, az - uz * over + nz * w.t, bz + uz * over + nz * w.t];
      const ix0 = Math.max(0, Math.floor(this.toCellX(Math.min(...xs) - pad))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(Math.max(...xs) + pad)));
      const iz0 = Math.max(0, Math.floor(this.toCellZ(Math.min(...zs) - pad))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(Math.max(...zs) + pad)));
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const rx = this.toWorldX(ix) - ax, rz = this.toWorldZ(iz) - az;
        const u = rx * ux + rz * uz, v = rx * nx + rz * nz;
        // (at a corner going in the wall ends there: run on past it, it kept the concrete 78 mm off the corner — cut across, the realist, 440)
        if (u >= (meet.end(w, 0) ? 0 : -over) && u <= L + (meet.end(w, 1) ? 0 : over) && v >= -cell * 0.1 && v <= w.t + cell * 1.7) { const i = iz * n + ix; wall[i] = Math.max(wall[i], w.top); const ok = u >= 0 && u <= L ? 2 : 1; if (ok > this.wfOk[i]) { const uu = Math.max(0, Math.min(L, u)); this.wfx[i] = ax + ux * uu; this.wfz[i] = az + uz * uu; this.wnx[i] = nx; this.wnz[i] = nz; this.wft[i] = w.t; this.wfOk[i] = ok; } }   // (the concrete side up to the board's face — half a cell of margin there kept the concrete off the board, a grey strip by it: the owner; the margin is on the far side, at least two rows of cells under every board: the step down at its face stays inside it, nothing leaks)
      }
    }
    this._cornerFaces(meet, this, (w) => w.t + cell * 1.7);
    // (what a board stood on or left is drawn anew: the last cells by a corner stayed as under the board, a corner of the cast strip cut off — 440)
    { let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1; for (let i = 0; i < wall.length; i++) if (wall[i] !== was[i]) { const x = i % n, z = (i / n) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      if (x1 >= 0) { const m = this.meshDirty; this.meshDirty = m ? { x0: Math.min(m.x0, x0), z0: Math.min(m.z0, z0), x1: Math.max(m.x1, x1), z1: Math.max(m.z1, z1) } : { x0, z0, x1, z1 }; } }
    { const ww = (this.wasWall ||= new Uint8Array(wall.length)); for (let i = 0; i < wall.length; i++) if (wall[i] > 0) ww[i] = 1; }   // (where a board has stood: a spill does not run on through it into the slab it held — spreadSpill)
    this._outside = null; this._enc = null;   // (what the boards enclose: worked out again when it is asked)
  }
  // (the cells in a corner going in: the two nearest the lines at the corner itself, the rest each on the line it is nearer to — the step down turns
  // there square; F: { wfx, wfz, wnx, wnz, wfOk })
  _cornerFaces(meet, F, band) {
    const { nx: n, cell } = this;
    for (const { p, w, o } of meet.list) { const bw = band(w), bo = band(o), ic = Math.round(this.toCellX(p[0])), kc = Math.round(this.toCellZ(p[1])), R = Math.ceil(Math.max(bw, bo) * 1.5 / cell) + 1;
      for (let iz = Math.max(0, kc - R); iz <= Math.min(this.rz, kc + R); iz++) for (let ix = Math.max(0, ic - R); ix <= Math.min(this.rx, ic + R); ix++) {
        const dx = this.toWorldX(ix) - p[0], dz = this.toWorldZ(iz) - p[1], v = dx * w.n[0] + dz * w.n[1], q = dx * o.n[0] + dz * o.n[1]; if (v < -cell * 0.1 || q < -cell * 0.1 || v > bw || q > bo) continue;
        const i = iz * n + ix; if (!F.wfOk[i]) continue; const a = Math.floor(v / cell + 0.1), b = Math.floor(q / cell + 0.1), at = a < 2 && b < 2, near = a <= b ? w : o, h = a <= b ? v : q;
        F.wfx[i] = at ? p[0] : p[0] + dx - near.n[0] * h; F.wfz[i] = at ? p[1] : p[1] + dz - near.n[1] * h; F.wnx[i] = at ? w.n[0] + o.n[0] : near.n[0]; F.wnz[i] = at ? w.n[1] + o.n[1] : near.n[1]; F.wfOk[i] = 2;
      } }
  }
  // (the boards off a strip: its sides where the boards stood — the lines it was set out by, not a cell's slope 31 mm wide off them: the realist, 440)
  _castFaces() {
    if (this._castF !== undefined) return this._castF; const L = (this.setOuts || []).flatMap((z) => (z.trench ? z.faces || [] : [])); if (!L.length) return (this._castF = null);
    const N = this.nat.length, { nx: n, cell } = this, F = { wfx: new Float32Array(N), wfz: new Float32Array(N), wnx: new Float32Array(N), wnz: new Float32Array(N), wfOk: new Uint8Array(N) }, band = cell * 2.1, meet = cornersIn(L);
    for (const w of L) { const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l = Math.hypot(dx, dz); if (l < 1e-6) continue; const ux = dx / l, uz = dz / l, X = [w.a[0], w.b[0]], Z = [w.a[1], w.b[1]], e = band * 1.5;
      for (let iz = Math.max(0, Math.floor(this.toCellZ(Math.min(...Z) - e))); iz <= Math.min(this.rz, Math.ceil(this.toCellZ(Math.max(...Z) + e))); iz++) for (let ix = Math.max(0, Math.floor(this.toCellX(Math.min(...X) - e))); ix <= Math.min(this.rx, Math.ceil(this.toCellX(Math.max(...X) + e))); ix++) {
        const rx = this.toWorldX(ix) - w.a[0], rz = this.toWorldZ(iz) - w.a[1], u = rx * ux + rz * uz, v = rx * w.n[0] + rz * w.n[1]; if (v < 0 || v > band || u < (meet.end(w, 0) ? 0 : -band) || u > l + (meet.end(w, 1) ? 0 : band)) continue;
        const i = iz * n + ix, ok = u >= 0 && u <= l ? 2 : 1, uu = Math.max(0, Math.min(l, u)); if (ok > F.wfOk[i]) { F.wfOk[i] = ok; F.wfx[i] = w.a[0] + ux * uu; F.wfz[i] = w.a[1] + uz * uu; F.wnx[i] = w.n[0]; F.wnz[i] = w.n[1]; }
      } }
    this._cornerFaces(meet, F, () => band); return (this._castF = F);
  }
  // (a bare cell by a cast side, on its face: the concrete's cell beside it that stands over it, or −1)
  _castBy(F, i) {
    if (!F.wfOk[i] || this.wall[i] > 0 || this.conc[i] > 1e-6) return -1; const { nx: n, nat, loose, conc, top } = this, tr = this._trenchMask(), h = nat[i] + loose[i] + top[i]; let j = -1, hj = h + 2 * MM_FACE;
    for (const k of [i - 1, i + 1, i - n, i + n]) { if (!(conc[k] > 60 * MM_FACE) || (this.cSpill?.[k] === 1 && !tr?.[k])) continue; const hk = nat[k] + loose[k] + conc[k] + top[k]; if (hk > hj) { hj = hk; j = k; } }
    // (off a corner standing out: the cell across it is the corner itself)
    if (j < 0 && F.wfOk[i] === 1) for (const k of [i - n - 1, i - n + 1, i + n - 1, i + n + 1]) { if (!(conc[k] > 60 * MM_FACE) || (this.cSpill?.[k] === 1 && !tr?.[k])) continue; const hk = nat[k] + loose[k] + conc[k] + top[k]; if (hk > hj) { hj = hk; j = k; } }
    return j;
  }
  // the cells not enclosed by formwork: reached from the plot's edge without crossing a board
  // (the cells of the strips' trenches set out; made anew when the settings-out change — main.js; null when there is none)
  _trenchMask() {
    if (this._trench !== undefined) return this._trench; const zs = (this.setOuts || []).filter((z) => z.trench); if (!zs.length) return (this._trench = null);
    const m = new Uint8Array(this.nat.length);
    for (const z of zs) { const ix0 = Math.max(0, Math.floor(this.toCellX(z.x0))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(z.x1))), iz0 = Math.max(0, Math.floor(this.toCellZ(z.z0))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(z.z1))); for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) if (z.in(this.toWorldX(ix), this.toWorldZ(iz))) m[iz * this.nx + ix] = 1; }
    return (this._trench = m);
  }
  _outsideMask() {
    if (this._outside) return this._outside;
    const { wall, nx: n, rx, rz } = this, N = wall.length, out = (this._outside = new Uint8Array(N)), st = [];
    for (let ix = 0; ix <= rx; ix++) for (const iz of [0, rz]) st.push(iz * n + ix);
    for (let iz = 0; iz <= rz; iz++) for (const ix of [0, rx]) st.push(iz * n + ix);
    while (st.length) { const i = st.pop(); if (out[i] || wall[i] > 0) continue; out[i] = 1; const ix = i % n, iz = (i / n) | 0; if (ix > 0) st.push(i - 1); if (ix < rx) st.push(i + 1); if (iz > 0) st.push(i - n); if (iz < rz) st.push(i + n); }
    // (and inside a setting-out with its formwork — even where its boards do not close at a corner: cast, never a spill)
    for (const z of this.castZones || []) {
      const ix0 = Math.max(0, Math.floor(this.toCellX(z.x0))), ix1 = Math.min(rx, Math.ceil(this.toCellX(z.x1))), iz0 = Math.max(0, Math.floor(this.toCellZ(z.z0))), iz1 = Math.min(rz, Math.ceil(this.toCellZ(z.z1)));
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) if (z.in(this.toWorldX(ix), this.toWorldZ(iz))) out[iz * n + ix] = 0;
    }
    return out;
  }
  // concrete arriving in an empty cell: a spill when it is off the formwork and on the open ground (not in a pit: a blinding)
  // concrete on the open ground, not in a formwork, not in a dug pit or trench (where it is cast on purpose): a heap or a spill
  // (inside the boards — a formwork that closes, or a setting-out with its formwork — never: the owner's slab, 2026-12-08, had 1123 cells of it
  // marked a spill and set into 77 «lumps» standing up as spikes; whatever marked them, the boards round it say it is cast)
  loneConc(i) { return this.conc[i] > 1e-6 && this.zone?.[i] !== 1 && !this._castCell(i) && (this.cSpill[i] === 1 || (this._outsideMask()[i] && this.nat[i] >= this.orig[i] - 0.03 / MODEL_SCALE)); }
  _castCell(i) {
    if (this._enclosed()[i]) return true;
    const zs = this.castZones; if (!zs || !zs.length) return false;
    const x = this.toWorldX(i % this.nx), z = this.toWorldZ((i / this.nx) | 0);
    for (const q of zs) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && q.in(x, z)) return true;
    return false;
  }
  // a thin crust of such (< 25 mm): it crumbles with the soil under a bucket or a blade — not a cast slab the bucket stops at (the owner,
  // 2026-11-24: a heap's thin rim stood as spikes all down a pit dug round it)
  // (a spill not set yet — heavy sticky mud: a bucket or a blade takes it with the soil under it (the owner, 2026-12-08: no loader or
  // excavator could clear it; the realist: before it sets it is mud)
  wetSpill(i) { return this.conc[i] > 1e-6 && this.cSpill[i] === 1 && this.zone?.[i] !== 1 && this.curedAt(i) < CONCRETE.stiff * 1.05 && !this._castCell(i); }
  thinStain(i) { return this.conc[i] > 1e-6 && this.conc[i] < 0.025 / MODEL_SCALE && this.loneConc(i); }
  // (concrete come into an empty cell from src: run on out of a spill it is a spill too, wherever it lies outside the boards — in ground the
  // machine had dug by the formwork as well: there it stood as «a blinding cast on purpose», the crowbar, the bucket, the loader left it — the owner, 2026-12-08)
  // (inside any setting-out: a footing or a slab cast in its trench or pit — never taken for a spill, whatever runs into it)
  _inSetOut(i) {
    const zs = this.setOuts; if (!zs || !zs.length) return false;
    const x = this.toWorldX(i % this.nx), z = this.toWorldZ((i / this.nx) | 0);
    for (const q of zs) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && q.in(x, z)) return true;
    return false;
  }
  spreadSpill() {
    const { conc, cSpill, nx: n, rx, rz } = this, st = [];
    for (let i = 0; i < conc.length; i++) if (cSpill[i] === 1 && conc[i] > 1e-6) st.push(i);
    if (!st.length) return 0;
    let k = 0;
    while (st.length) { const i = st.pop(), ix = i % n, iz = (i / n) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const jx = ix + dx, jz = iz + dz; if ((!dx && !dz) || jx < 0 || jz < 0 || jx > rx || jz > rz) continue;
        const j = jz * n + jx; if (cSpill[j] === 1 || conc[j] <= 1e-6 || this.zone?.[j] === 1 || this._castCell(j) || this._inSetOut(j) || this.wasWall?.[j] || Math.abs(conc[j] - conc[i]) > 0.05 / MODEL_SCALE) continue;   /* (not through where a board stood, not up a step of > 50 mm: the slab's face — the realist) */ cSpill[j] = 1; st.push(j); k++; } }
    return k;
  }
  _spillFrom(i, src) { return src >= 0 && this.cSpill[src] === 1 && !this._castCell(i) ? 1 : this._spillAt(i); }   // (run on from a spill — in a pit's setting-out too: what ran over the boards into the gap by the pit's wall is waste, not a blinding — the realist)
  _spillAt(i) { return this._outsideMask()[i] && !this._enclosed()[i] && this.nat[i] >= this.orig[i] - 0.03 / MODEL_SCALE && this.loose[i] < 0.02 / MODEL_SCALE ? 1 : 0; }   // (on a laid base — stone, sand: poured there on purpose, cast)

  // the zones: inside(x, z) → 1 over the box [x0, z0, x1, z1] (the rest of the plot 0)
  setZone(inside, box, topAt = null) {
    this.zone.fill(0); this.zTop.fill(0);
    if (!box) return;
    const ix0 = Math.max(0, Math.floor(this.toCellX(box[0]))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(box[2])));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(box[1]))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(box[3])));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const x = this.toWorldX(ix), z = this.toWorldZ(iz);
      if (!inside(x, z)) continue;
      const i = iz * this.nx + ix; this.zone[i] = 1; this.zTop[i] = topAt ? topAt(x, z) : 0;
    }
  }
  // the ground levelled to y under what is laid on it (the geotextile): the loose cover gone,
  // the native ground cut or filled to it — over the samples where at(x, z) is true
  // set concrete chipped off (a crowbar, a breaker): within r of (x, z), up to `amount` deep this
  // time; only up to maxH thick and where ok(i, x, z) (what ran out of the forms, not a footing or a slab);
  // the chips are carried off, what lay on it falls onto the ground → { got (m³), thick (samples) }
  chipConc(x, z, r, amount, maxH, ok = null) {
    const cx = this.toCellX(x), cz = this.toCellZ(z), n = Math.ceil(r / this.cell);
    const ix0 = Math.max(0, Math.floor(cx - n)), ix1 = Math.min(this.rx, Math.ceil(cx + n)), iz0 = Math.max(0, Math.floor(cz - n)), iz1 = Math.min(this.rz, Math.ceil(cz + n));
    let got = 0, thick = 0, any = false;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const i = iz * this.nx + ix, c = this.conc[i];
      if (c <= 1e-6) continue;
      const d = Math.hypot(ix - cx, iz - cz) * this.cell / r; if (d > 1) continue;
      if (c > maxH || (ok && !ok(i, this.toWorldX(ix), this.toWorldZ(iz)))) { thick++; continue; }
      const take = Math.min(c, amount * (1 - d * d * 0.6));
      this.conc[i] = c - take; got += take * this.cellArea; any = true;
      if (this.conc[i] < MM_CHIP) {
        got += this.conc[i] * this.cellArea; this.conc[i] = 0; this.cSm[i] = 0;
        const tp = this.top[i]; if (tp > 0) { this.top[i] = 0; this._push(i, tp, this.topM[i]); }
      }
    }
    if (any) this._touch(ix0, iz0, ix1, iz1);
    return { got, thick };
  }
  levelTo(at, y, box, chip = 0) {
    const ix0 = Math.max(0, Math.floor(this.toCellX(box[0]))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(box[2])));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(box[1]))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(box[3])));
    let any = false;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      if (!at(this.toWorldX(ix), this.toWorldZ(iz))) continue;
      const i = iz * this.nx + ix;
      // (a thin crust of concrete that ran out of the forms: broken off and carried away first)
      if (this.conc[i] > 1e-6 && this.conc[i] <= chip) { this.conc[i] = 0; this.cSm[i] = 0; }
      if (this.conc[i] > 1e-6) continue;
      this.nat[i] = y; this.loose[i] = 0; this.lN[i] = 0; this.ldep[i] = 0; this.top[i] = 0;
      for (let k = 0; k < LAYERS; k++) this.lH[i * LAYERS + k] = 0;
      any = true;
    }
    if (any) this._touch(ix0, iz0, ix1, iz1);
  }
  // a bite out of the ground (a spadeful at a time, fast): a rounded hollow at (x, z) of radius r,
  // flat at yLow in its middle and rising to yTop at its ragged rim — the ground only lowered,
  // only where at(x, z); what lay loose there goes with it
  scoop(x, z, r, yLow, yTop, at, seed = 0) {
    const ix0 = Math.max(0, Math.floor(this.toCellX(x - r))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(x + r)));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(z - r))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(z + r)));
    let any = false;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const wx = this.toWorldX(ix), wz = this.toWorldZ(iz), a = Math.atan2(wz - z, wx - x);
      // (the rim wobbles: no two bites the same round)
      const d = Math.hypot(wx - x, wz - z) / r * (1 + 0.16 * Math.sin(a * 5 + seed) + 0.09 * Math.sin(a * 9 + seed * 2.3));
      if (d >= 1 || !at(wx, wz)) continue;
      const i = iz * this.nx + ix;
      if (this.conc[i] > 1e-6) continue;
      const u = Math.max(0, (d - 0.35) / 0.65), want = yLow + (yTop - yLow) * u * u * (3 - 2 * u);
      if (this.nat[i] + this.loose[i] <= want) continue;
      if (this.nat[i] > want) this.nat[i] = want;
      this.loose[i] = 0; this.lN[i] = 0; this.ldep[i] = 0; this.top[i] = 0;
      for (let k = 0; k < LAYERS; k++) this.lH[i * LAYERS + k] = 0;
      any = true;
    }
    if (any) this._touch(ix0, iz0, ix1, iz1);
  }
  // the native ground set to y under what lies on it (its loose cover stays, moved with it)
  setBase(at, y, box) {
    const ix0 = Math.max(0, Math.floor(this.toCellX(box[0]))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(box[2])));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(box[1]))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(box[3])));
    let any = false;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      if (!at(this.toWorldX(ix), this.toWorldZ(iz))) continue;
      const i = iz * this.nx + ix;
      if (this.conc[i] > 1e-6 || this.nat[i] === y) continue;
      this.nat[i] = y; any = true;
    }
    if (any) this._touch(ix0, iz0, ix1, iz1);
  }
  // how thick each material lies loose at a sample (m): [soil, sand, 5–20, 20–40, black]
  looseOf(i, out = [0, 0, 0, 0, 0]) {
    out.fill(0);
    for (let k = 0; k < this.lN[i]; k++) out[this.lM[i * LAYERS + k]] += this.lH[i * LAYERS + k];
    return out;
  }

  // after loading: no pour time ahead of the clock, no broken values
  sanitizeConcrete(clock) {
    const { conc, cTime, cSm, cY, cBase } = this;
    for (let i = 0; i < conc.length; i++) {
      if (!Number.isFinite(conc[i]) || conc[i] < 0) conc[i] = 0;
      if (!Number.isFinite(cTime[i]) || cTime[i] > clock) cTime[i] = clock;
      if (!Number.isFinite(cSm[i])) cSm[i] = 0;
      cY[i] = 0; cBase[i] = 0;
    }
  }

  curedAt(i) { return Math.max(0, ((this.clock || 0) - this.cTime[i]) / CONCRETE.cure); }

  _concAdd(i, add, smooth = 0, stiff = 0) {
    const c = this.conc[i], t = c + add, now = this.clock || 0;
    if (c <= 0) { this.cBase[i] = 0; this.cSpill[i] = this._spillAt(i); }
    else if (this.cTime[i] < now - CONCRETE.stiff * CONCRETE.cure) {
      // fresh concrete on set concrete: a new layer on a firm base
      this.cBase[i] = c; this.cY[i] = stiff; this.cTime[i] = now; this.cSm[i] = smooth; this.conc[i] = t;
      return;
    }
    this.cY[i] = c > 0 ? (this.cY[i] * c + stiff * add) / t : stiff;
    this.cTime[i] = c > 0 ? (this.cTime[i] * c + (this.clock || 0) * add) / t : (this.clock || 0);
    this.cSm[i] = c > 0 ? (this.cSm[i] * c + smooth * add) / t : smooth;
    this.conc[i] = t;
  }

  // wake the concrete in a rectangle of cells (and redraw it)
  _concTouch(ix0, iz0, ix1, iz1) {
    const TS = this.TS;
    const tx0 = Math.max(0, Math.floor((ix0 - 1) / TS)), tx1 = Math.min(this.tnx - 1, Math.floor((ix1 + 1) / TS));
    const tz0 = Math.max(0, Math.floor((iz0 - 1) / TS)), tz1 = Math.min(this.tnz - 1, Math.floor((iz1 + 1) / TS));
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) { const t = tz * this.tnx + tx; this._tileOn(t); this.meshTiles.add(t); }
    this.version++;
  }

  // pour a volume of fresh concrete as a soft splat (never into a board)
  depositConc(x, z, vol, radius, stiff = 0, away = null, spill = !!away) {
    if (vol <= 0) return;
    const { nx: n, cell, wall } = this, enc = away ? this._enclosed() : null, back = (dx, dz) => away && dx * away[0] + dz * away[1] < -cell * 0.5;   // (away: [ox, oz] — what ran over a board falls on its outer side only, not back over it)
    const r = Math.max(radius, cell), reach = r * 2.2, inv = 1 / (2 * r * r);
    const ix0 = Math.max(0, Math.floor(this.toCellX(x - reach))), ix1 = Math.min(this.rx, Math.ceil(this.toCellX(x + reach)));
    const iz0 = Math.max(0, Math.floor(this.toCellZ(z - reach))), iz1 = Math.min(this.rz, Math.ceil(this.toCellZ(z + reach)));
    let wsum = 0;
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const dx = this.toWorldX(ix) - x, dz = this.toWorldZ(iz) - z;
      if (wall[iz * n + ix] || back(dx, dz) || (enc && enc[iz * n + ix])) continue;
      wsum += Math.exp(-(dx * dx + dz * dz) * inv);
    }
    if (wsum <= 0) return;
    const k = vol / (wsum * this.cellArea);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const i = iz * n + ix;
      const dx = this.toWorldX(ix) - x, dz = this.toWorldZ(iz) - z;
      if (wall[i] || back(dx, dz) || (enc && enc[i])) continue;
      this._concAdd(i, k * Math.exp(-(dx * dx + dz * dz) * inv), 0, stiff);
      if (spill && !this._castCell(i)) this.cSpill[i] = 1;   // (run over a board, fallen off the rule outside it: a spill where it lands)
    }
    this._concTouch(ix0, iz0, ix1, iz1);
    this.version++;
  }

  // The flow of fresh concrete: a Bingham fluid in the thin-layer (lubrication)
  // approximation. Between two cells the flux is that of a layer of thickness h under
  // the surface slope: no flow while the yield stress holds it (h ≤ h0 = tau / (rho g
  // slope)), above it q = rho g h³/(3 mu) (1 − 3/2 r + 1/2 r³) · slope, r = h0 / h.
  // It is applied pairwise and implicitly (stable for any step, exactly conserving).
  // Units: real ones (MODEL_SCALE). Only the tiles where something moves are
  // computed; a tile wakes its neighbours when concrete crosses into them.
  // the flow's arrays: views into one WebAssembly memory (from 1 MB on — under it the module's stack), or plain arrays
  _flowArrays(N) {
    const names = ['nat', 'loose', 'conc', 'cTime', 'cSm', 'cY', 'wall', 'vib', 'jolt', 'cBase', 'top'], at = {};
    let mem = null, inst = null;
    try {
      if (typeof WebAssembly === 'object' && !globalThis.__noConcWasm) {
        const bytes = Uint8Array.from(atob(CONCFLOW_WASM), (ch) => ch.charCodeAt(0)), base = 1 << 20, need = base + N * 4 * names.length + N + 64;
        mem = new WebAssembly.Memory({ initial: Math.ceil(need / 65536), maximum: Math.ceil(need / 65536) });
        inst = new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { memory: mem, over: (ix, iz, k) => this._wOver(ix, iz, k), spill: (i, src) => this._spillFrom(i, src), wake: (tj) => { this._tileOn(tj); this.meshTiles.add(tj); } } });
        names.forEach((nm, q) => { at[nm] = base + q * N * 4; }); at.cSpill = base + names.length * N * 4;
      }
    } catch (e) { console.warn('concrete flow: no WebAssembly', e); mem = inst = null; }
    this._cw = inst ? inst.exports : null;
    const made = {};
    const F = (nm) => (made[nm] = nm === 'cSpill' ? (mem ? new Uint8Array(mem.buffer, at[nm], N) : new Uint8Array(N)) : mem ? new Float32Array(mem.buffer, at[nm], N) : new Float32Array(N));
    if (this._cw) this._cwSetup = () => this._cw.setup(...['nat', 'loose', 'conc', 'wall', 'cTime', 'cSm', 'cY', 'vib', 'jolt', 'cBase', 'top', 'cSpill'].map((nm) => at[nm]), this.nx, this.rx, this.rz, this.TS, this.tnx);
    return F;
  }
  // (the module meets a board's cell with concrete over its top: the overflow, as the JS loop does it — bit 1 moved, bit 2 ran over)
  _wOver(ix, iz, k) {
    const { nx: n, nat, loose, conc, wall, top, rx, rz } = this, NB = this._nb, i = iz * n + ix, jx = ix + NB[k][0], jz = iz + NB[k][1], j = jz * n + jx;
    const si = nat[i] + loose[i] + conc[i] + top[i];
    let kx = jx, kz = jz;
    for (let q = 0; q < 8 && kx >= 0 && kx <= rx && kz >= 0 && kz <= rz && wall[kz * n + kx]; q++) { kx += NB[k][0]; kz += NB[k][1]; }
    if (kx < 0 || kx > rx || kz < 0 || kz > rz) return 0;
    const m = Math.min((si - wall[j] - OVER_BOARD * 0.6) * 0.3, conc[i] - this.cBase[i]);
    if (m > 1e-9) { const back = this._overflow(kx, kz, m * this.cellArea, NB[k][0], NB[k][1]) || 0; conc[i] -= m - back / this.cellArea; if (back < m * this.cellArea * 0.9) return 3; }
    return 0;
  }

  concStep(dt, substeps = 2) {
    if (!this._tList.length) return false;
    const { nx: n, cell, nat, loose, conc, wall, cTime, cSm, cY, vib, cBase, top, rx, rz, TS, tnx } = this;
    const S = MODEL_SCALE, G = 9.81, C = CONCRETE, clock = this.clock || 0;
    const setT = C.stiff * C.cure, stiffT = clock - setT;
    const h = dt / substeps;
    this.overBoards = false;   // (set when concrete ran over a board this step: the pour lets it run on — concreteTools)
    for (let sub = 0; sub < substeps; sub++) {
      const list = this._tList.slice();
      for (const t of list) { this._tAct[t] = 0; const tx = t % tnx, tz = (t / tnx) | 0; this._chg(tx * TS - 1, tz * TS - 1, tx * TS + TS, tz * TS + TS); }
      this._tList.length = 0;
      this._coarseFlow(list, h, clock, setT);
      const fwd = (this._csweep = !this._csweep), NB = fwd ? NB_FWD : NB_BWD;
      // (the owner: the phone heats while pouring and vibrating — a big slab of fresh concrete flows everywhere, ~360 thousand pairs
      // of cells a step: out of the loop what it read through objects, and the law written with 3 divisions a pair instead of 11 —
      // the same flow: kk = h·ρg·F / (μ·dx²) with its constant part per neighbour, the yield as the shear stress at the bottom)
      const jolt = this.jolt, cSpill = this.cSpill, rhoG = C.rho * G, tauVib = C.tauVib, tau0 = C.tau, rgS = rhoG * S, a3 = 3 / setT, third = 1 / 3;
      const nbx = [NB[0][0], NB[1][0], NB[2][0], NB[3][0]], nbz = [NB[0][1], NB[1][1], NB[2][1], NB[3][1]], nbd = [NB[0][2], NB[1][2], NB[2][2], NB[3][2]];
      const dxOf = (dg) => (dg ? 1.41421356 : 1) * cell, idx = nbd.map((dg) => 1 / dxOf(dg)), w = nbd.map((dg) => (dg ? 0.5 : 1));
      const kv = nbd.map((dg) => h * rhoG / (C.muVib * dxOf(dg) * S * dxOf(dg) * S)), k0 = nbd.map((dg) => h * rhoG / (C.mu * dxOf(dg) * S * dxOf(dg) * S));
      const W = this.useWasm !== false && this._cw;
      if (W) {
        if (this._cwSetup) { this._cwSetup(); this._cwSetup = null; }
        W.params(clock, stiffT, tauVib, TAU_JOLT, tau0, rgS, a3, third, OVER_BOARD, S);
        for (let k = 0; k < 4; k++) W.nb(k, nbx[k], nbz[k], kv[k], k0[k], idx[k], w[k]);
        this._nb = NB;
        for (const t of list) {
          const tx = t % tnx, tz = (t / tnx) | 0, x0 = tx * TS, z0 = tz * TS;
          const r = W.tile(t, x0, z0, Math.min(rx, x0 + TS - 1), Math.min(rz, z0 + TS - 1), fwd ? 1 : 0);
          if (r & 2) this.overBoards = true;
          if (r & 1) { this._tileOn(t); this.meshTiles.add(t); }
        }
        if (!this._tList.length) break;
        continue;
      }
      for (const t of list) {
        const tx = t % tnx, tz = (t / tnx) | 0;
        const x0 = tx * TS, z0 = tz * TS, x1 = Math.min(rx, x0 + TS - 1), z1 = Math.min(rz, z0 + TS - 1);
        let moved = false;
        for (let zz = z0; zz <= z1; zz++) {
          const iz = fwd ? zz : z1 - (zz - z0);
          for (let xx = x0; xx <= x1; xx++) {
            const ix = fwd ? xx : x1 - (xx - x0);
            const i = iz * n + ix;
            if (wall[i]) continue;
            for (let k = 0; k < 4; k++) {
              const jx = ix + nbx[k], jz = iz + nbz[k];
              if (jx < 0 || jx > rx || jz < 0 || jz > rz) continue;
              const j = jz * n + jx;
              if (wall[j]) {
                // over the top of a board (more than ~3 mm real above it — the owner: it runs over the board's top, it does not
                // stand on it as a layer; this was 0,003 of the model, 31 mm real): it slops over and falls down the outside in lumps
                const si = nat[i] + loose[i] + conc[i] + top[i];
                if (conc[i] > 0 && si > wall[j] + OVER_BOARD && cTime[i] >= stiffT) {
                  let kx = jx, kz = jz;
                  for (let q = 0; q < 8 && kx >= 0 && kx <= rx && kz >= 0 && kz <= rz && wall[kz * n + kx]; q++) { kx += NB[k][0]; kz += NB[k][1]; }
                  if (kx < 0 || kx > rx || kz < 0 || kz > rz) continue;
                  const m = Math.min((si - wall[j] - OVER_BOARD * 0.6) * 0.3, conc[i] - this.cBase[i]);
                  if (m > 1e-9) { const back = this._overflow(kx, kz, m * this.cellArea, NB[k][0], NB[k][1]) || 0; conc[i] -= m - back / this.cellArea; if (back < m * this.cellArea * 0.9) { moved = true; this.overBoards = true; } }
                }
                continue;
              }
              const ci = conc[i], cj = conc[j];
              if (ci <= 0 && cj <= 0) continue;
              const d = nat[i] + loose[i] + ci + top[i] - nat[j] - loose[j] - cj - top[j];
              const src = d > 0 ? i : j, dst = d > 0 ? j : i;
              const hs = conc[src] - cBase[src];                  // the fresh part flows, not its set base
              if (hs <= 1e-6 || cTime[src] < stiffT) continue;   // nothing to flow, or already set
              const ad = d < 0 ? -d : d;
              const vibr = vib[src] > clock || vib[dst] > clock;
              const base = vibr ? tauVib : jolt[src] > clock || jolt[dst] > clock ? TAU_JOLT : tau0;
              const tb = hs * rgS * ad * idx[k];   // the shear stress at the bottom: ρg·h·slope
              if (tb <= base) continue;            // (held even by fresh concrete's yield stress)
              // older concrete is stiffer (it starts to set); a fallen lump is stiffer too (never younger than poured: a clock behind
              // would turn the law round)
              const age = clock - cTime[src], tau = base * (age > 0 ? 1 + age * a3 : 1) * (1 + cY[src]);
              if (tb <= tau) continue;                             // the yield stress holds it
              const hr = hs * S, r = tau / tb, F = hr * hr * hr * third * (1 - 1.5 * r + 0.5 * r * r * r);
              const kk = F * (vibr ? kv[k] : k0[k]);               // h·D/dx², D = ρg·F/μ (m²/s)
              let m = ad * kk / (1 + 2 * kk) * w[k];
              if (m > hs) m = hs;
              if (m < 2e-7) continue;   // (under ~2 µm of the real concrete: it has come to rest — the tile may sleep)
              const ts = cTime[src], ss = cSm[src], ys = cY[src];
              conc[src] -= m;
              const c = conc[dst], tt = c + m;
              if (c > 0 && cTime[dst] < stiffT) {
                // onto set concrete: a fresh layer on it
                cBase[dst] = c; cTime[dst] = ts; cSm[dst] = ss * 0.8; cY[dst] = ys;
              } else {
                if (c <= 0) { cBase[dst] = 0; cSpill[dst] = this._spillFrom(dst, src); cTime[dst] = ts; cSm[dst] = ss * 0.8; cY[dst] = ys; }   // (run over the boards onto the ground: a spill)
                else { const it = 1 / tt; cTime[dst] = (cTime[dst] * c + ts * m) * it; cSm[dst] = (cSm[dst] * c + ss * 0.8 * m) * it; cY[dst] = (cY[dst] * c + ys * m) * it; }
              }
              conc[dst] = tt;
              moved = true;
              const tj = ((jz / TS) | 0) * tnx + ((jx / TS) | 0);
              if (tj !== t) { this._tileOn(tj); this.meshTiles.add(tj); }
            }
          }
        }
        if (moved) { this._tileOn(t); this.meshTiles.add(t); }
      }
      if (!this._tList.length) break;
    }
    this.version++;
    return this._tList.length > 0;
  }

  // The fine grid moves concrete only a cell or two per step, so a heap would spread
  // for minutes. A coarse pass first: blocks of 4 × 4 cells exchange concrete by the
  // same Bingham law on their mean surface (blocks with a board or set concrete in them
  // are left to the fine pass: nothing leaks through formwork, nothing piles on set concrete).
  _coarseFlow(list, h, clock, setT) {
    const B = 4, { nx: n, cell, nat, loose, conc, wall, cTime, cSm, cY, vib, rx, rz, TS, tnx } = this;
    const S = MODEL_SCALE, G = 9.81, C = CONCRETE, per = TS / B;
    const bw = Math.ceil(this.nx / B), info = (this._cInfo ||= new Map());
    info.clear();
    const blk = (bx, bz) => {
      const key = bz * bw + bx;
      let o = info.get(key);
      if (o !== undefined) return o;
      const x0 = bx * B, z0 = bz * B;
      o = null;
      if (x0 + B - 1 <= rx && z0 + B - 1 <= rz) {
        let sh = 0, sc = 0, sy = 0, st = 0, v = false, j = false, ok = true, sp = -1;
        for (let z = z0; z < z0 + B && ok; z++) for (let x = x0; x < x0 + B; x++) {
          const i = z * n + x;
          const c = conc[i];
          // a board, or concrete that has set: the fine pass only (it would pile up in it)
          if (wall[i] || (c > 1e-7 && (cTime[i] < clock - setT || this.cBase[i] > 0))) { ok = false; break; }
          sh += nat[i] + loose[i] + c + this.top[i]; sc += c; sy += cY[i] * c; st += cTime[i] * c; if (c > 1e-7 && this.cSpill[i] === 1) sp = i;
          if (vib[i] > clock) v = true; if (this.jolt[i] > clock) j = true;
        }
        if (ok) o = { x0, z0, s: sh / (B * B), c: sc, y: sc > 0 ? sy / sc : 0, t: sc > 0 ? st / sc : clock, v, j, sp };
      }
      info.set(key, o);
      return o;
    };
    const dx = B * cell * S, area = B * B, on = new Set(list);
    for (const t of list) {
      const tx = t % tnx, tz = (t / tnx) | 0;
      for (let bz = tz * per; bz < tz * per + per; bz++) for (let bx = tx * per; bx < tx * per + per; bx++) {
        for (let k = 0; k < 4; k++) {
          const ox = k === 0 ? 1 : k === 1 ? -1 : 0, oz = k === 2 ? 1 : k === 3 ? -1 : 0;
          // each pair once: right and down always, left and up only across the tile edge into a sleeping tile
          if (k === 1 && (bx % per !== 0 || tx === 0 || on.has(t - 1))) continue;
          if (k === 3 && (bz % per !== 0 || tz === 0 || on.has(t - tnx))) continue;
          const a = blk(bx, bz), b = blk(bx + ox, bz + oz);
          if (!a || !b || (a.c <= 0 && b.c <= 0)) continue;
          const d = a.s - b.s, src = d > 0 ? a : b, dst = d > 0 ? b : a;
          if (src.c <= 1e-6 * area || src.t < clock - setT) continue;
          const ad = Math.abs(d), slope = ad / dx, hs = src.c / area * S;
          const vibr = src.v || dst.v, jolt = src.j || dst.j, age = Math.max(0, clock - src.t);
          const tau = (vibr ? C.tauVib : jolt ? TAU_JOLT : C.tau) * (1 + 3 * age / setT) * (1 + src.y);
          const h0 = tau / (C.rho * G * slope);
          if (hs <= h0) continue;
          const r = Math.max(0, h0 / hs), F = hs * hs * hs / 3 * (1 - 1.5 * r + 0.5 * r * r * r);
          const kk = h * C.rho * G * F / (vibr ? C.muVib : C.mu) / (dx * dx);
          let m = ad * kk / (1 + 2 * kk) * area;               // volume (cell heights summed)
          if (m > src.c * 0.5) m = src.c * 0.5;
          if (m < 1e-7) continue;
          // out of the source in proportion to the thickness, into the destination evenly
          const f = m / src.c, add = m / area;
          for (let z = src.z0; z < src.z0 + B; z++) for (let x = src.x0; x < src.x0 + B; x++) conc[z * n + x] *= 1 - f;
          const ts = src.t, ys = src.y;
          for (let z = dst.z0; z < dst.z0 + B; z++) for (let x = dst.x0; x < dst.x0 + B; x++) {
            const i = z * n + x, c = conc[i], tt = c + add;
            if (c <= 0) { this.cBase[i] = 0; this.cSpill[i] = this._spillFrom(i, src.sp); }   // (an empty cell: a spill if it came out of one — as the fine pass marks it)
            cTime[i] = c > 0 ? (cTime[i] * c + ts * add) / tt : ts;
            cSm[i] = c > 0 ? (cSm[i] * c) / tt : 0;
            cY[i] = c > 0 ? (cY[i] * c + ys * add) / tt : ys;
            conc[i] = tt;
          }
          src.c -= m; dst.c += m; src.s -= m / area; dst.s += m / area;
          for (const q of [src, dst]) { const tq = ((q.z0 / TS) | 0) * tnx + ((q.x0 / TS) | 0); this._tileOn(tq); this.meshTiles.add(tq); }
        }
      }
    }
  }

  cellBox(x, z, r) {
    return { x0: Math.max(0, Math.floor(this.toCellX(x - r))), z0: Math.max(0, Math.floor(this.toCellZ(z - r))),
      x1: Math.min(this.rx, Math.ceil(this.toCellX(x + r))), z1: Math.min(this.rz, Math.ceil(this.toCellZ(z + r))) };
  }

  // The screed rule pulled over the concrete: everything above the level L (where it
  // rides on the formwork) rolls ahead of it as a bead; at a board the bead spills
  // over and falls outside in lumps (collected per piece of the rule and dropped as a
  // blob once there is enough for one). Swept concrete gets a flat, half-finished surface.
  screedStep(s, cx, cz, dx, dz) {
    const { nx: n, cell, conc, wall } = this;
    const ax = -dz, az = dx, hw = s.width / 2, band = s.band;
    const b = this.cellBox(cx, cz, hw + band + cell * 3);
    let moved = 0;
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix;
      if (conc[i] <= 0 || wall[i]) continue;
      const x = this.toWorldX(ix), z = this.toWorldZ(iz), rx = x - cx, rz = z - cz;
      const u = rx * dx + rz * dz, v = rx * ax + rz * az;
      if (u < -band || u > 0 || v < -hw || v > hw) continue;
      if (this.cTime[i] < (this.clock || 0) - CONCRETE.stiff * CONCRETE.cure) continue;
      this.cSm[i] = Math.max(this.cSm[i], 0.55);
      const ex = Math.min(this.hAt(i) - s.L, conc[i] - this.cBase[i]) * 0.9;
      if (ex <= 1e-8) continue;
      // ahead of the rule: a soft bead, a few cells wide
      let tx = x + dx * (band + cell * 2), tz = z + dz * (band + cell * 2);
      if (!this.inside(tx, tz)) continue;
      if (!wall[this.index(tx, tz)]) {
        conc[i] -= ex;
        const j0 = this.index(tx, tz), jl = this.index(tx + ax * cell, tz + az * cell), jr = this.index(tx - ax * cell, tz - az * cell);
        const j2 = this.index(tx + dx * cell, tz + dz * cell);
        const parts = [[j0, 0.4], [j2, 0.2], [jl, 0.2], [jr, 0.2]].filter(([j]) => !wall[j]);
        const wsum = parts.reduce((a, p) => a + p[1], 0);
        for (const [j, w] of parts) this._concAdd(j, ex * w / wsum, this.cSm[i] * 0.5);
        moved += ex;
        continue;
      }
      // at a board: over it and down the outside, in lumps
      for (let k = 0; k < 8 && this.inside(tx, tz) && wall[this.index(tx, tz)]; k++) { tx += dx * cell; tz += dz * cell; }
      if (!this.inside(tx, tz) || wall[this.index(tx, tz)]) continue;
      conc[i] -= ex;
      moved += ex;
      const key = Math.round(v / 0.02);   // a lump per ~7 cm (real) of the rule
      const bin = (s.spill ||= new Map()).get(key) || { vol: 0, x: 0, z: 0 };
      bin.vol += ex * this.cellArea; bin.x += tx * ex; bin.z += tz * ex; bin.w = (bin.w || 0) + ex;
      s.spill.set(key, bin);
      if (bin.vol > 1.2e-5) this._dropLump(s, key, dx, dz);   // ~0.5 l (real) per lump
    }
    this._concTouch(b.x0 - 4, b.z0 - 4, b.x1 + 4, b.z1 + 4);
    this.version++;
    return moved * this.cellArea;
  }

  // concrete going over a board, collected in bins along it (key: a 2 cm square)
  // what ran over a board at (kx, kz) — the first cell past it, (ox, oz) out — laid on the ground there as fresh concrete: a
  // pancake 5 cells along the board, 4 out from it (~0–12 cm, the most by the board; the realist), off the formwork only
  _spread(kx, kz, ox, oz, vol) {
    const { nx: n, rx, rz, wall, nat, loose, conc, top } = this, enc = this._enclosed(), ca = this.cellArea;
    // (never higher outside than the board it ran over, less 5 mm — the realist: it does not rise over where it ran from)
    const bx = kx - ox, bz = kz - oz, cap = (bx >= 0 && bx <= rx && bz >= 0 && bz <= rz && wall[bz * n + bx] > 0 ? wall[bz * n + bx] : nat[kz * n + kx] + 1) - OVER_BOARD;
    // (not into a pocket between the board and a stake or a brace — walled on two sides it cannot run out, it grew into a needle)
    const pocket = (j) => (wall[j - 1] ? 1 : 0) + (wall[j + 1] ? 1 : 0) + (wall[j - n] ? 1 : 0) + (wall[j + n] ? 1 : 0) >= 2;
    for (let q = 0; q < 6 && kx > 1 && kx < rx - 1 && kz > 1 && kz < rz - 1 && (wall[kz * n + kx] || pocket(kz * n + kx)); q++) { kx += ox; kz += oz; }
    const ok = (cx, cz) => { if (cx <= 1 || cx >= rx - 1 || cz <= 1 || cz >= rz - 1) return -1; const j = cz * n + cx; return wall[j] || enc[j] || pocket(j) ? -1 : j; };
    // a bead by the board: the most against it, thinning out over ~0,3–0,6 m (the realist: 40–60 mm by the board, coming to
    // nothing away from it); each cell only up to the cap — what does not fit goes further out, ring by ring
    const room = (j) => Math.max(0, cap - (nat[j] + loose[j] + conc[j] + top[j]));
    let left = vol / ca;   // (in model height × a cell)
    const put = (list) => {
      let ws = 0; for (const c of list) ws += c[1];
      for (let pass = 0; pass < 3 && left > 1e-9 && ws > 0; pass++) {
        let used = 0, ws2 = 0;
        for (const c of list) { const want = left * c[1] / ws, r = room(c[0]), m = Math.min(want, r); if (m > 0) { this._concAdd(c[0], m, 0, 0); if (!this._castCell(c[0])) this.cSpill[c[0]] = 1; used += m; } if (r - m > 1e-9) ws2 += c[1]; }
        left -= used; ws = ws2;
      }
    };
    const near = [];
    for (let a = -3; a <= 3; a++) for (let b = 0; b < 10; b++) { const j = ok(kx + (oz ? a : 0) + ox * b, kz + (ox ? a : 0) + oz * b); if (j >= 0) near.push([j, (4 - Math.abs(a)) * Math.exp(-b / 3)]); }
    put(near);
    if (left > 1e-9) {
      const ring = [];
      for (let a = -20; a <= 20; a++) for (let b = -20; b <= 20; b++) { const d = Math.hypot(a, b); if (d > 20) continue; const j = ok(kx + a, kz + b); if (j >= 0) ring.push([j, 1 / (1 + d)]); }
      put(ring);
    }
    this._concTouch(kx - 21, kz - 21, kx + 21, kz + 21);
    return Math.max(0, left) * ca;   // (what found no room: it stays where it was)
  }
  _overflow(kx, kz, vol, ox, oz) {
    // (over a board: down its outer face as fresh concrete on the ground by it, the flow spreads it there — dropped as stiff
    // lumps they stacked into a tower by the board, or their splat reached back over it into the form: the owner, the realist)
    if (this.OVER_DIRECT !== false) return this._spread(kx, kz, ox, oz, vol);   // (the volume that found no room outside)
    const key = `${Math.floor(kx / 18)},${Math.floor(kz / 18)}`;   // ~19 cm (real) of board
    const bins = (this._ovf ||= new Map());
    const b = bins.get(key) || { vol: 0, x: 0, z: 0, w: 0, need: 0.8e-5 + Math.random() * 2.2e-5, ox, oz };   // 0.3 … 1.3 l (real)
    const x = this.toWorldX(kx), z = this.toWorldZ(kz);
    b.vol += vol; b.x += x * vol; b.z += z * vol; b.w += vol;
    bins.set(key, b);
    if (b.vol >= b.need) this._dropOverflow(key);
  }

  _dropOverflow(key) {
    const b = this._ovf.get(key);
    if (!b || b.vol <= 0) return;
    const out = 0.003 + Math.random() * 0.008;
    this.depositConc(this.clampX(b.x / b.w + b.ox * out + (Math.random() - 0.5) * 0.012), this.clampZ(b.z / b.w + b.oz * out + (Math.random() - 0.5) * 0.012), b.vol, 0.012 + Math.random() * 0.008, 1, [b.ox, b.oz]);   // run over the board: fresh, a little stiffer for its fall (it was 4× — a lump; poured over, they stacked into a cone by the board), on the outside only (its splat reached back over the board into the form — a layer there: the owner)
    this._ovf.delete(key);
  }

  // end of a concrete action: what is still on its way over the boards falls now
  // what is still over the boards' top when the pour stops: by the board the fresh concrete goes over it down to a meniscus
  // (3 mm), up to 0,5 m in at a 3 % slope; further in it keeps its level (the realist: over the board's top it stands
  // only as a 3–10 mm meniscus — the edge has nothing to lean on, it rolls over; the slow flow could fall asleep first)
  // the cells inside boards: a board every way along their row and their column (the flood-fill «outside» counts the ground
  // just outside a setting-out's boards as inside it — that ground was drained back over the boards into the form)
  _enclosed() {
    if (this._enc) return this._enc;
    const { wall, nx: n, rx, rz } = this, enc = (this._enc = new Uint8Array(wall.length));
    for (let iz = 0; iz <= rz; iz++) { let a = 0; for (let ix = 0; ix <= rx; ix++) { const i = iz * n + ix; if (wall[i]) a = 1; else enc[i] = a; } a = 0; for (let ix = rx; ix >= 0; ix--) { const i = iz * n + ix; if (wall[i]) a = 1; else enc[i] &= a; } }
    for (let ix = 0; ix <= rx; ix++) { let a = 0; for (let iz = 0; iz <= rz; iz++) { const i = iz * n + ix; if (wall[i]) a = 1; else enc[i] &= a; } a = 0; for (let iz = rz; iz >= 0; iz--) { const i = iz * n + ix; if (wall[i]) a = 1; else enc[i] &= a; } }
    return enc;
  }
  drainOverBoards() {
    const { nx: n, rx, rz, wall, conc, cBase, cTime, nat, loose, top } = this, clock = this.clock || 0, stiffT = clock - CONCRETE.stiff * CONCRETE.cure;
    const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]], keep = -0.001 / MODEL_SCALE;   // (level with the board, 1 mm under its top: the owner «вровень с опалубкой — окей»; 3 mm over it hid the board's top edge in the concrete)
    const enc = this._enclosed();
    let moved = 0;
    for (let iz = 2; iz < rz - 1; iz++) for (let ix = 2; ix < rx - 1; ix++) {
      const i = iz * n + ix;
      if (wall[i] || !enc[i] || this.cSpill[i] || conc[i] <= cBase[i] || cTime[i] < stiffT) continue;   // (inside the boards only: what lies outside stays)
      // (the nearest board, any of the four ways, up to 16 cells — ~0,5 m: the edge that has nothing to lean on rolls over it, the
      // concrete behind eases down to it at ~3 %, the slope its yield stress holds at rest — no step where the cut ends: the realist)
      let best = null;
      for (const [dx, dz] of DIR) {
        let jx = ix, jz = iz, d = 0; do { jx += dx; jz += dz; d++; } while (d < 16 && jx > 0 && jx < rx && jz > 0 && jz < rz && !wall[jz * n + jx] && conc[jz * n + jx] > 0);
        if (!wall[jz * n + jx]) continue;
        const lim = wall[jz * n + jx] + keep + 0.03 * (d - 1) * this.cell;
        if (!best || lim < best.lim) best = { lim, dx, dz, jx, jz };
      }
      if (!best) continue;
      const ex = Math.min(nat[i] + loose[i] + conc[i] + top[i] - best.lim, conc[i] - cBase[i]);
      if (ex <= 1e-7) continue;
      let kx = best.jx, kz = best.jz; for (let q = 0; q < 8 && kx > 0 && kx < rx && kz > 0 && kz < rz && wall[kz * n + kx]; q++) { kx += best.dx; kz += best.dz; }
      if (kx <= 0 || kx >= rx || kz <= 0 || kz >= rz || wall[kz * n + kx]) continue;
      // (down the outer face onto the ground by it: a pancake 0–150 mm from the board, more nearest it — not a lump splat,
      // whose round spread reached back over the board into the form)
      conc[i] -= ex; moved++;
      // (down the outer face as fresh concrete on the ground by it — the flow spreads it there; as lumps it stacked into a tower)
      const back = this._spread(kx, kz, best.dx, best.dz, ex * this.cellArea); conc[i] += back / this.cellArea; if (back >= ex * this.cellArea * 0.9) moved--;
      this._chg(ix - 1, iz - 1, ix + 1, iz + 1);
    }
    if (moved) this.version++;
    return moved;
  }
  flushOverflow() {
    if (!this._ovf) return 0;
    const keys = [...this._ovf.keys()]; for (const key of keys) this._dropOverflow(key);
    return keys.length;
  }

  // a lump of concrete falls off the rule outside the board: a blob that slumps
  _dropLump(s, key, dx, dz) {
    const b = s.spill.get(key);
    if (!b || b.vol <= 0) return;
    const x = b.x / b.w + dx * (0.002 + Math.random() * 0.006) + (Math.random() - 0.5) * 0.006;
    const z = b.z / b.w + dz * (0.002 + Math.random() * 0.006) + (Math.random() - 0.5) * 0.006;
    this.depositConc(this.clampX(x), this.clampZ(z), b.vol, 0.009 + Math.random() * 0.004, 3, null, true);   // (off the rule outside the boards: a spill)
    s.spill.delete(key);
  }

  // end of a screed stroke: what is still on the rule's edge drops too
  flushSpill(s, dx, dz) {
    if (!s.spill) return;
    for (const key of [...s.spill.keys()]) this._dropLump(s, key, dx, dz);
  }

  // the pump's strokes and the stream's fall shake the fresh concrete round where it lands (r, ~0,6 m real): it
  // flows as a softer mix for a moment — the heap under the hose slumps to the boards and runs over them there, not
  // elsewhere along them (the realist, 2026-11-20)
  joltAt(x, z, r) {
    const b = this.cellBox(x, z, r), { nx: n, conc } = this, until = (this.clock || 0) + 0.4, r2 = r * r, enc = this._enclosed();
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix, dx = this.toWorldX(ix) - x, dz = this.toWorldZ(iz) - z;
      if (conc[i] > 0 && dx * dx + dz * dz < r2 && enc[i]) this.jolt[i] = until;   // (inside the boards only: what ran over them lies as the stiff mix it is — shaken there it spread into a thin sheet)
    }
    this._concTouch(b.x0, b.z0, b.x1, b.z1);
  }
  // immersion vibrator: the concrete around it flows almost flat for a moment, and
  // the cement paste comes up — the surface closes and gets wetter
  vibrate(x, z, r) {
    const b = this.cellBox(x, z, r), { nx: n, conc, cSm } = this;
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix;
      if (conc[i] <= 0) continue;
      const d = Math.hypot(this.toWorldX(ix) - x, this.toWorldZ(iz) - z) / r;
      if (d < 1) cSm[i] = Math.max(cSm[i], Math.min(0.5, cSm[i] + 0.05 * (1 - d)));
    }
    // fluidised for a moment: the flow (concStep) does the rest
    const until = (this.clock || 0) + 0.7;
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix;
      if (conc[i] > 0 && Math.hypot(this.toWorldX(ix) - x, this.toWorldZ(iz) - z) < r) this.vib[i] = until;
    }
    this._concTouch(b.x0, b.z0, b.x1, b.z1);
  }

  // Bitumen mastic brushed on. Returns how much was coated.
  paintBitumen(x, z, r, amount = 0.25) {
    // on concrete anywhere — the faces of a footing and the top of it (horizontal
    // waterproofing under the walls) — and on the foot just below a face
    const b = this.cellBox(x, z, r), { nx: n, conc, bit, rx, rz } = this;
    let any = 0;
    for (let iz = Math.max(1, b.z0); iz <= Math.min(rz - 1, b.z1); iz++) for (let ix = Math.max(1, b.x0); ix <= Math.min(rx - 1, b.x1); ix++) {
      const i = iz * n + ix;
      if (Math.hypot(this.toWorldX(ix) - x, this.toWorldZ(iz) - z) > r) continue;
      let on = conc[i] > 1e-5 && this.top[i] <= 0;
      if (!on) { const h = this.hAt(i); for (const j of [i - 1, i + 1, i - n, i + n]) if (conc[j] > 1e-5 && this.hAt(j) - h > 0.002) on = true; }
      if (!on || bit[i] >= 1) continue;
      const nb = Math.min(1, bit[i] + amount);
      any += nb - bit[i];
      bit[i] = nb;
    }
    if (any) this._markMesh(b.x0 - 1, b.z0 - 1, b.x1 + 1, b.z1 + 1);
    return any;
  }

  // One stamp of a plate compactor (plate w × len, centred at x,z, moving along dx,dz).
  // The loose material under it, to the depth the plate reaches (~0.3 m real), gets
  // denser: each pass brings it closer to fully compacted, and the layer shrinks by
  // what that material loses (soil ~17 %, sand ~12 %, crushed stone ~10 %).
  // Returns the settlement it caused (model m, the deepest cell).
  // pressed down under what was crushed or run over (shove.js: a block under a track, a brick under a wheel) — a rectangle (centre, its
  // long axis (ux, uz), half sizes) sunk by `depth` (world), its edge eased over 30 mm: the loose layers squeezed, firm ground pressed;
  // no concrete. → the deepest it went
  // level (world, optional): pressed down to it — a flat bed where the pieces lie (no more than depth + 30 mm anywhere)
  pressRect(x, z, ux, uz, hl, hw, depth, level = null) {
    const { nx: n, conc, lH, lN } = this, b = this.cellBox(x, z, Math.hypot(hl, hw) + 0.03 / MODEL_SCALE), ease = 0.03 / MODEL_SCALE;
    let most = 0;
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix;
      if (conc[i] > 1e-6) continue;
      const rx = this.toWorldX(ix) - x, rz = this.toWorldZ(iz) - z, out = Math.max(Math.abs(rx * ux + rz * uz) - hl, Math.abs(-rx * uz + rz * ux) - hw);
      if (out > ease) continue;
      const k = Math.min(1, Math.max(0, 1 - out / ease));
      let d = (level == null ? depth : Math.min(depth + 0.03 / MODEL_SCALE, Math.max(0, this.heightAt(this.toWorldX(ix), this.toWorldZ(iz)) - level))) * k;
      if (d <= 0) continue;
      // (the loose layers first, from the top)
      for (let k = lN[i] - 1, base = i * LAYERS; k >= 0 && d > 0; k--) { const take = Math.min(lH[base + k] * 0.5, d); lH[base + k] -= take; d -= take; if (take > most) most = take; }
      if (d > 0) { this.nat[i] -= d; most = Math.max(most, d); }
      this._sumLoose(i);
    }
    if (most > 0) this._touch(b.x0, b.z0, b.x1, b.z1);
    return most;
  }
  compactStep(x, z, dx, dz, w, len, gain = 0.06) {
    const { nx: n, conc, loose, comp, lH, lM, lN } = this;
    const ax = -dz, az = dx, b = this.cellBox(x, z, Math.hypot(w, len) / 2);
    const reach = 0.3 / MODEL_SCALE, SHRINK = [0.17, 0.12, 0.1, 0.1];
    let most = 0;
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix;
      if (conc[i] > 1e-6 || comp[i] >= 1) continue;
      const rx = this.toWorldX(ix) - x, rz = this.toWorldZ(iz) - z;
      if (Math.abs(rx * dx + rz * dz) > len / 2 || Math.abs(rx * ax + rz * az) > w / 2) continue;
      const nc = Math.min(1, comp[i] + gain), dc = nc - comp[i];
      comp[i] = nc;
      // (undisturbed ground: already dense — its top only pressed smooth and settling a little, ~3 % of 10 cm)
      if (loose[i] <= 1e-6) { const d = 0.1 / MODEL_SCALE * 0.03 * dc; this.nat[i] -= d; if (d > most) most = d; continue; }
      // shrink the layers from the top down to the plate's reach
      let rest = reach, lost = 0;
      for (let k = lN[i] - 1, base = i * LAYERS; k >= 0 && rest > 0; k--) {
        const h = lH[base + k], part = Math.min(h, rest);
        const d = part * SHRINK[lM[base + k]] * dc;
        lH[base + k] = h - d; lost += d; rest -= part;
      }
      this._sumLoose(i);
      if (lost > most) most = lost;
    }
    if (most > 0) this._touch(b.x0, b.z0, b.x1, b.z1);
    return most;
  }

  // steel trowel / float: closes the surface (smooth) and evens small lumps
  trowelStep(x, z, dx, dz, w, len) {
    const { nx: n, conc, cSm } = this;
    const ax = -dz, az = dx, b = this.cellBox(x, z, Math.max(w, len));
    const stiffT = (this.clock || 0) - 0.75 * CONCRETE.cure;
    let any = false;
    for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) {
      const i = iz * n + ix;
      if (conc[i] <= 0 || this.cTime[i] < stiffT) continue;
      const rx = this.toWorldX(ix) - x, rz = this.toWorldZ(iz) - z;
      if (Math.abs(rx * dx + rz * dz) > len / 2 || Math.abs(rx * ax + rz * az) > w / 2) continue;
      cSm[i] = Math.min(1, cSm[i] + 0.3);
      any = true;
    }
    if (any) {
      // the float presses the surface: it settles flat under it
      const until = (this.clock || 0) + 0.15;
      for (let iz = b.z0; iz <= b.z1; iz++) for (let ix = b.x0; ix <= b.x1; ix++) { const i = iz * n + ix; if (conc[i] > 0) this.vib[i] = Math.max(this.vib[i], until); }
      this._concTouch(b.x0, b.z0, b.x1, b.z1);
    }
    return any;
  }

  concVolume() {
    let v = 0;
    for (let i = 0; i < this.conc.length; i++) v += this.conc[i];
    return v * this.cellArea;
  }

  // ---- snapshots (undo, save, Blender export) -------------------------------
  // One snapshot buffer is reused (only one action is pending at a time).
  // (kept up to date by the tiles changed since the last one — the diff trusts the same marks —
  // not copied whole each time: 13 arrays of a million cells at every touch of every tool)
  snapshot() {
    const fresh = !this._snap;
    const s = (this._snap ||= { nat: new Float32Array(this.nat.length), loose: new Float32Array(this.nat.length), ldep: new Float32Array(this.nat.length),
      lH: new Float32Array(this.lH.length), lM: new Uint8Array(this.lM.length), lN: new Uint8Array(this.lN.length),
      conc: new Float32Array(this.nat.length), cTime: new Float32Array(this.nat.length), cSm: new Float32Array(this.nat.length), cSpill: new Uint8Array(this.nat.length),
      top: new Float32Array(this.nat.length), topM: new Uint8Array(this.nat.length), bit: new Float32Array(this.nat.length), comp: new Float32Array(this.nat.length) });
    const J = this.jDirty, one = ['nat', 'loose', 'ldep', 'lN', 'conc', 'cTime', 'cSm', 'cSpill', 'top', 'topM', 'bit', 'comp'], L = this.lH.length / this.nat.length;
    let k = 0; if (J) for (const v of J) k += v;
    if (fresh || !J || this._snapStale || k > J.length * 0.4) {
      for (const f of one) s[f].set(this[f]);
      s.lH.set(this.lH); s.lM.set(this.lM);
    } else if (k) {
      const n = this.nx;
      for (let tz = 0; tz < this.jtnz; tz++) for (let tx = 0; tx < this.jtnx; tx++) {
        if (!J[tz * this.jtnx + tx]) continue;
        const x0 = tx * 32, x1 = Math.min(n, x0 + 32);
        for (let iz = tz * 32, ze = Math.min(this.nz, tz * 32 + 32); iz < ze; iz++) {
          const a = iz * n + x0, b = iz * n + x1;
          for (const f of one) s[f].set(this[f].subarray(a, b), a);
          s.lH.set(this.lH.subarray(a * L, b * L), a * L); s.lM.set(this.lM.subarray(a * L, b * L), a * L);
        }
      }
    }
    this._snapStale = false;
    J?.fill(0);
    return s;
  }

  restore(s) {
    this.nat.set(s.nat); this.loose.set(s.loose);
    if (s.ldep) this.ldep.set(s.ldep);
    if (s.lH) { this.lH.set(s.lH); this.lM.set(s.lM); this.lN.set(s.lN); } else this.layersFromLoose();
    if (s.conc) { this.conc.set(s.conc); this.cTime.set(s.cTime); this.cSm.set(s.cSm); if (s.cSpill) this.cSpill.set(s.cSpill); } else this.conc.fill(0);
    if (s.top) { this.top.set(s.top); this.topM.set(s.topM); } else this.top.fill(0);
    if (s.bit) { this.bit.set(s.bit); this.comp.set(s.comp); } else { this.bit.fill(0); this.comp.fill(0); }
    this.cActive = null;
    this.active = null;
    this.markAll(); this.active = null;
  }

  // Sparse diff between a snapshot and the current state (heights, layers, soil colour).
  diffFrom(s) {
    const idx = [], L = LAYERS;
    const { nat, loose, lN, lH, lM, conc, cTime, cSm, top, topM, bit, comp } = this;
    // (only in the tiles where something was changed since the snapshot — in index order)
    const J = this.jDirty, n = this.nx;
    let many = !J;
    if (J) { let k = 0; for (const v of J) k += v; many = k > J.length * 0.4; }
    const look = (i) => {
      if (s.nat[i] !== nat[i] || s.loose[i] !== loose[i] || s.lN[i] !== lN[i] || s.conc[i] !== conc[i] || (s.cSpill && s.cSpill[i] !== this.cSpill[i]) || s.cSm[i] !== cSm[i] || s.cTime[i] !== cTime[i] || s.top[i] !== top[i] || s.topM[i] !== topM[i] || s.bit[i] !== bit[i] || s.comp[i] !== comp[i]) { idx.push(i); return; }
      const b = i * L;
      for (let k = 0; k < lN[i]; k++) if (s.lH[b + k] !== lH[b + k] || s.lM[b + k] !== lM[b + k]) { idx.push(i); break; }
    };
    if (many) for (let i = 0; i < nat.length; i++) look(i);
    else for (let tz = 0; tz < this.jtnz; tz++) for (let iz = tz * 32; iz < Math.min(this.nz, tz * 32 + 32); iz++) for (let tx = 0; tx < this.jtnx; tx++) if (J[tz * this.jtnx + tx]) for (let ix = tx * 32, e = Math.min(n, tx * 32 + 32); ix < e; ix++) look(iz * n + ix);
    const m = idx.length;
    const d = {
      idx: new Uint32Array(idx), bn: new Float32Array(m), bl: new Float32Array(m), an: new Float32Array(m), al: new Float32Array(m),
      bd: new Float32Array(m), ad: new Float32Array(m), bN: new Uint8Array(m), aN: new Uint8Array(m),
      bH: new Float32Array(m * L), aH: new Float32Array(m * L), bM: new Uint8Array(m * L), aM: new Uint8Array(m * L),
      bC: new Float32Array(m), aC: new Float32Array(m), bT: new Float32Array(m), aT: new Float32Array(m), bS: new Float32Array(m), aS: new Float32Array(m),
      bP: new Float32Array(m), aP: new Float32Array(m), bPM: new Uint8Array(m), aPM: new Uint8Array(m),
      bB: new Float32Array(m), aB: new Float32Array(m), bK: new Float32Array(m), aK: new Float32Array(m),
      bF: new Uint8Array(m), aF: new Uint8Array(m),   // (the spill mark: undo / redo took the concrete back, not its mark — a stale one marked a slab cast later)
    };
    for (let k = 0; k < m; k++) {
      const i = idx[k];
      d.bn[k] = s.nat[i]; d.bl[k] = s.loose[i]; d.an[k] = nat[i]; d.al[k] = loose[i];
      d.bd[k] = s.ldep[i]; d.ad[k] = this.ldep[i]; d.bN[k] = s.lN[i]; d.aN[k] = lN[i];
      d.bC[k] = s.conc[i]; d.aC[k] = conc[i]; d.bT[k] = s.cTime[i]; d.aT[k] = cTime[i]; d.bS[k] = s.cSm[i]; d.aS[k] = cSm[i];
      d.bP[k] = s.top[i]; d.aP[k] = top[i]; d.bPM[k] = s.topM[i]; d.aPM[k] = topM[i];
      d.bB[k] = s.bit[i]; d.aB[k] = bit[i]; d.bK[k] = s.comp[i]; d.aK[k] = comp[i]; d.bF[k] = s.cSpill ? s.cSpill[i] : this.cSpill[i]; d.aF[k] = this.cSpill[i];
      for (let q = 0; q < L; q++) {
        d.bH[k * L + q] = s.lH[i * L + q]; d.aH[k * L + q] = lH[i * L + q];
        d.bM[k * L + q] = s.lM[i * L + q]; d.aM[k * L + q] = lM[i * L + q];
      }
    }
    return d;
  }

  applyDiff(d, forward) {
    const N = forward ? d.an : d.bn, Lo = forward ? d.al : d.bl, L = LAYERS;
    const H = forward ? d.aH : d.bH, M = forward ? d.aM : d.bM, C = forward ? d.aN : d.bN, D = forward ? d.ad : d.bd;
    const CC = forward ? d.aC : d.bC, CT = forward ? d.aT : d.bT, CS = forward ? d.aS : d.bS;
    const P = forward ? d.aP : d.bP, PM = forward ? d.aPM : d.bPM, Bi = forward ? d.aB : d.bB, Ko = forward ? d.aK : d.bK;
    const SF = forward ? d.aF : d.bF;
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    for (let k = 0; k < d.idx.length; k++) {
      const i = d.idx[k];
      this.nat[i] = N[k];
      if (H) {   // BUILD 17+: the layers themselves
        this.lN[i] = C[k];
        for (let q = 0; q < L; q++) { this.lH[i * L + q] = H[k * L + q]; this.lM[i * L + q] = M[k * L + q]; }
        this.loose[i] = Lo[k];
        if (D) this.ldep[i] = D[k];
      } else this.setLooseSoil(i, Lo[k]);   // older journals: all loose material was soil
      if (CC) { this.conc[i] = CC[k]; this.cTime[i] = CT[k]; this.cSm[i] = CS[k]; if (SF) this.cSpill[i] = SF[k]; }   // BUILD 19+: concrete
      if (P) { this.top[i] = P[k]; this.topM[i] = PM[k]; } else this.top[i] = 0;   // BUILD 28+: material on concrete
      if (Bi) { this.bit[i] = Bi[k]; this.comp[i] = Ko[k]; }   // BUILD 30+: bitumen, compaction
      const ix = i % this.nx, iz = (i / this.nx) | 0;
      if (ix < x0) x0 = ix; if (ix > x1) x1 = ix; if (iz < z0) z0 = iz; if (iz > z1) z1 = iz;
    }
    if (x1 >= 0) { this._markMesh(x0 - 1, z0 - 1, x1 + 1, z1 + 1); }
    this.active = null; // journal states are already at rest
    this.cActive = null;
  }

  // volume of each material lying loose on the plot (m³ of the model)
  materialVolumes() {
    const v = new Array(MATERIALS.length).fill(0), { lN, lH, lM } = this;
    for (let i = 0; i < lN.length; i++) for (let k = 0, b = i * LAYERS; k < lN[i]; k++) v[lM[b + k]] += lH[b + k];
    for (let i = 0; i < lN.length; i++) if (this.top[i] > 0) v[this.topM[i]] += this.top[i];
    return v.map((x) => x * this.cellArea);
  }
}

const NB_FWD = [[1, 0, 0], [0, 1, 0], [1, 1, 1], [-1, 1, 1]];
const NB_BWD = [[-1, 0, 0], [0, -1, 0], [-1, -1, 1], [1, -1, 1]];

function grow(b, x0, z0, x1, z1, rx, rz) {
  x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(rx, x1); z1 = Math.min(rz, z1);
  if (!b) return { x0, z0, x1, z1 };
  return { x0: Math.min(b.x0, x0), z0: Math.min(b.z0, z0), x1: Math.max(b.x1, x1), z1: Math.max(b.z1, z1) };
}
