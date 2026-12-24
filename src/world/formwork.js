import * as THREE from 'three';
import { MAT, MODEL_SCALE, K } from '../config.js';
import { variant } from './assets.js';
import { mulberry32 } from '../core/rand.js';

// Formwork run record (type 'form'):
//   { a: [x, z], b: [x, z], n: [nx, nz], y0, y1, inside? }
// Boards (25 × 150 mm) stand on edge along a → b, stacked from the ground y0 up
// to the top y1 (the top board ripped to fit). Normally their inner face is on
// the line and stakes are driven on the outer side (n) every 0.8 m, every second
// one braced. `inside`: the outer side is a pit wall — the boards stand inside
// the line against it, without stakes.
export class FormworkView {
  constructor(tex, objects, terrain) {
    this.objects = objects;
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.group.name = 'formwork';
    const board = makeBoardMaterial(tex), W = tex.board?.diff ? tex.board : tex.plank;
    const plain = new THREE.MeshStandardMaterial({
      map: variant(W.diff, 0.12, 0.6), normalMap: variant(W.nor, 0.12, 0.6),
      roughness: 0.85, color: W === tex.plank ? 0xd8c0a0 : 0xfff4e6,
    });
    this.max = { boards: 3000, stakes: 1200, braces: 600 };
    this.boards = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), board, this.max.boards);
    // (the stakes and braces sawn from the same boards: the same material, one plank of the photo along each — they were a photo tiled on a box,
    // a stake read as a stack of cubes: the realist, 386)
    this.stakes = new THREE.InstancedMesh(makeStakeGeometry(), board, this.max.stakes);
    this.braces = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), board, this.max.braces);
    for (const [im, n] of [[this.boards, this.max.boards], [this.stakes, this.max.stakes], [this.braces, this.max.braces]]) im.geometry.setAttribute('aBoard', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    this.plain = plain;
    for (const m of [this.boards, this.stakes, this.braces]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
    }
    this.owner = { boards: [], stakes: [], braces: [] };
    this.dirty = true;
    objects.on((id, rec) => { if (rec?.type === 'form' || rec?.type === 'formpile' || this._known?.has(id)) this.dirty = true; });
  }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const runs = this.objects.all('form');
    const piles = this.objects.all('formpile');
    this._known = new Set([...runs, ...piles].map((r) => r.id));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    let nb = 0, ns = 0, nr = 0;
    const aB = this.boards.geometry.attributes.aBoard, aS = this.stakes.geometry.attributes.aBoard, aR = this.braces.geometry.attributes.aBoard;
    const T = MAT.board.t, H = MAT.board.h;
    this.owner = { boards: [], stakes: [], braces: [] };
    // (one reckoning of the boards, stakes and braces with the one that puts them up and strips them — runPieces)
    for (const r of runs) {
      for (const pc of runPieces(r, this.terrain, runs)) {
        if (pc.k === 'board' && nb < this.max.boards) { this.boards.setMatrixAt(nb, m.compose(pc.p, pc.q, pc.s)); aB.setXYZW(nb, pc.u, pc.v, pc.rep, 1); this.owner.boards[nb] = r.id; nb++; }
        else if (pc.k === 'stake' && ns < this.max.stakes) { this.stakes.setMatrixAt(ns, m.compose(pc.p, pc.q, pc.s)); woodAttr(aS, ns, pc, 1); this.owner.stakes[ns] = r.id; ns++; }
        else if (pc.k === 'brace' && nr < this.max.braces) { this.braces.setMatrixAt(nr, m.compose(pc.p, pc.q, pc.s)); woodAttr(aR, nr, pc, 0); this.owner.braces[nr] = r.id; nr++; }
      }
    }
    // stripped formwork: boards flat in a stack on the ground, stakes and braces on top
    const pieces = (list, owner) => {
      for (const it of list) {
        p.fromArray(it.p); q.fromArray(it.q); s.fromArray(it.s);
        if (it.k === 'board' && nb < this.max.boards) {
          this.boards.setMatrixAt(nb, m.compose(p, q, s));
          aB.setXYZW(nb, it.u ?? 0.3, it.v ?? 0, (s.x * MODEL_SCALE) / 1.87, 1);
          this.owner.boards[nb++] = owner;
        } else if (it.k === 'stake' && ns < this.max.stakes) {
          this.stakes.setMatrixAt(ns, m.compose(p, q, s)); woodAttr(aS, ns, { u: it.u ?? (ns * 0.137) % 1, v: it.v ?? BOARD_IN, s }, 1);
          this.owner.stakes[ns++] = owner;
        } else if (it.k === 'brace' && nr < this.max.braces) {
          this.braces.setMatrixAt(nr, m.compose(p, q, s)); woodAttr(aR, nr, { u: it.u ?? (nr * 0.291) % 1, v: it.v ?? BOARD_IN, s }, 0);
          this.owner.braces[nr++] = owner;
        }
      }
    };
    // boards and stakes in flight (physics, see stripJob.js)
    if (this.live) pieces(this.live, null);
    for (const r of piles) {
      if (r.items) { pieces(r.items, r.id); continue; }   // a stack that physics built
      const rnd = mulberry32(r.id * 4447);
      const c = Math.cos(r.yaw), sn = Math.sin(r.yaw);   // along the stack: (c, -sn) in x,z
      const ux = c, uz = -sn, vx = sn, vz = c;
      const per = 4, list = r.boards.slice().sort((a, b) => b - a);
      const maxL = list[0] || 0.1, depth = per * H * 1.04;
      // it lies on the highest ground under it
      let g = -Infinity;
      for (const f of [-0.5, 0, 0.5]) for (const w of [-0.5, 0.5]) {
        const x = r.x + ux * maxL * f + vx * depth * w, z = r.z + uz * maxL * f + vz * depth * w;
        g = Math.max(g, this.terrain.inside(x, z) ? this.terrain.heightAt(x, z) : 0);
      }
      let y = g;
      for (let k = 0; k < list.length && nb < this.max.boards; k++) {
        const row = k % per, layer = (k / per) | 0;
        const off = (row - (per - 1) / 2) * H * 1.04 + (rnd() - 0.5) * 0.001, shift = (rnd() - 0.5) * 0.004;
        p.set(r.x + vx * off + ux * shift, g + layer * (T + 0.0002) + T / 2, r.z + vz * off + uz * shift);
        q.setFromEuler(e.set(0, r.yaw + (rnd() - 0.5) * 0.02, 0));
        s.set(list[k], T, H);
        this.boards.setMatrixAt(nb, m.compose(p, q, s));
        aB.setXYZW(nb, rnd(), Math.floor(rnd() * BOARD_ROWS) / BOARD_ROWS + BOARD_IN, (list[k] * MODEL_SCALE) / 1.87, 1);
        this.owner.boards[nb] = r.id;
        nb++;
        y = g + (layer + 1) * (T + 0.0002);
      }
      // stakes across the top, side by side
      const sl = r.stakeLen || 0.25, S2 = MAT.stake.s;
      for (let k = 0; k < r.stakes && ns < this.max.stakes; k++) {
        const along = (k - (r.stakes - 1) / 2) * S2 * 1.15 + (rnd() - 0.5) * 0.002;
        p.set(r.x + ux * along - vx * sl / 2, y + S2 / 2 + ((k % 3) === 1 ? S2 : 0), r.z + uz * along - vz * sl / 2);
        // lying across the stack: the stake's y axis turned onto v
        q.setFromUnitVectors(_y, _v.set(vx, 0, vz)).premultiply(_q.setFromAxisAngle(_v, (rnd() - 0.5) * 0.4));
        s.set(S2, sl, S2);
        this.stakes.setMatrixAt(ns, m.compose(p, q, s)); woodAttr(aS, ns, { u: rnd(), v: BOARD_IN, s }, 1);
        this.owner.stakes[ns] = r.id;
        ns++;
      }
    }
    this.boards.count = nb; this.stakes.count = ns; this.braces.count = nr;
    // the boards hold the concrete
    // (the top of the boards as drawn: the boards go up from the ground, a strip of less than 15 % of a board at the top is not
    // added — the form's top line can be ~2 cm over the last board; the concrete stood level with that line, over the boards: the owner)
    const drawnTop = (r) => { let t0 = r.y0; for (const pc of runPieces(r, this.terrain, runs)) if (pc.k === 'board') t0 = Math.max(t0, pc.p.y + pc.s.y / 2); return t0; };   // (as the boards are drawn — runPieces)
    this.terrain.setWalls(runs.map((r) => ({ a: r.a, b: r.b, n: r.inside ? [-r.n[0], -r.n[1]] : r.n, inside: !!r.inside, t: T, top: drawnTop(r) })));
    for (const im of [this.boards, this.stakes, this.braces]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    aB.needsUpdate = aS.needsUpdate = aR.needsUpdate = true;
  }

  // object id under a raycast hit
  ownerOf(hit) {
    if (hit.object === this.boards) return this.owner.boards[hit.instanceId];
    if (hit.object === this.stakes) return this.owner.stakes[hit.instanceId];
    if (hit.object === this.braces) return this.owner.braces[hit.instanceId];
    return null;
  }
}

const _y = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();

// The pieces of one formwork run as they stand (the same layout as the view draws):
// { k: 'board' | 'stake' | 'brace', p, q, s } — p/q/s as the instance matrices use them
// (a box centred at p scaled by s; a stake from its point at p up by s.y).
export function runPieces(r, terrain, all = null) {
  const out = [], T = MAT.board.t, H = MAT.board.h, e = new THREE.Euler(), mm = (v) => v / 1000 / MODEL_SCALE;
  const [ax, az] = r.a, [bx, bz] = r.b, [nx, nz] = r.n;
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
  if (L < 1e-4) return out;
  const ux = dx / L, uz = dz / L, yaw = Math.atan2(-dz, dx), side = r.inside ? -1 : 1;
  // (the courses of the runs joined at corners from one bottom — the lowest of them: on uneven ground a few mm apart, a course of one side ran
  // into the next course of the other at the corner; the boards a few mm into the ground instead)
  const y0 = chainBase(r, all), count = Math.max(1, Math.ceil((r.y1 - y0) / H - 0.2));
  // (the same draws, in the same order, as the view: the boards seen while the run goes up are the very boards it shows after —
  // each its own plank of the photo, not one picture stretched along a stick — the owner, 2026-11-27)
  const rnd = mulberry32(r.seed ?? (r.id || 0) * 7919);
  // (a corner: the run meeting this one there; course by course one of the two takes the corner, the other butts against it — lapped,
  // and never both in the same place: two boards in one place drew their faces in turns, a flicker from every side — the owner, 2026-12-08)
  const ends = cornerRuns(r, all), joints = [];
  // (a corner going in — the neighbour turns off to this run's outer side, as round the soil between two strips: the boards end at the corner and butt
  // there; run on by their thickness they stood 25 mm in the concrete, and two in one place — the realist, 440)
  const into = ends.map((o, q) => { if (!o || r.inside) return false; const P = q ? r.b : r.a, far = Math.hypot(o.a[0] - P[0], o.a[1] - P[1]) > Math.hypot(o.b[0] - P[0], o.b[1] - P[1]) ? o.a : o.b; return (far[0] - P[0]) * nx + (far[1] - P[1]) * nz > 0; });
  for (let k = 0; k < count; k++) {
    const jit = rnd() * 0.0006;
    const ext = (q) => { const o = ends[q]; if (!o) return r.inside ? 0 : T * 0.5 + jit;   // (a free end: as it was cut)
      const own = (k % 2 === 0) === (runKey(r) < runKey(o));
      return r.inside || into[q] ? (own ? 0 : -T) : (own ? T : 0); };
    const eA = ext(0), eB = ext(1), bottom = y0 + k * (H + BOARD_GAP), h = Math.min(H, r.y1 - bottom);
    if (h < H * 0.15) break;
    rnd();   // (was a tilt along the board: its ends rose 5 mm into the boards above and below — the flicker)
    // (boards of 6 m at most, the joints of the courses next to each other 3 m apart — a stake at each: the realist, 386)
    const s0 = -eA, s1 = L + eB, cuts = [];
    if (s1 - s0 > BOARD_MAX) { for (let c = s0 + (k % 2 ? BOARD_MAX / 2 : BOARD_MAX); c < s1 - mm(500); c += BOARD_MAX) cuts.push(c); }
    const segs = [s0, ...cuts, s1];
    for (let g = 0; g + 1 < segs.length; g++) {
      const a0 = segs[g], a1 = segs[g + 1], len = a1 - a0, mid = (a0 + a1) / 2;
      const cx = ax + ux * mid + side * nx * (T / 2), cz = az + uz * mid + side * nz * (T / 2);
      const q = new THREE.Quaternion().setFromEuler(e.set(0, yaw, 0)), u = rnd(), v = Math.floor(rnd() * BOARD_ROWS) / BOARD_ROWS + BOARD_IN;
      out.push({ k: 'board', p: new THREE.Vector3(cx, bottom + h / 2, cz), q, s: new THREE.Vector3(len, h, T), u, v, rep: (len * MODEL_SCALE) / BOARD_TILE });
    }
    for (const c of cuts) joints.push(c);
  }
  // stakes: 100–150 mm from each end, no further apart than 0,8 m, one at each joint of the boards (the realist, 386); against a pit's wall
  // (inside) none — unless the boards stand over the ground behind them by more than 50 mm: then on the bank, against the boards
  let face = r.inside ? 0 : T;
  if (r.inside) { let gb = -Infinity; for (const f of [0.25, 0.5, 0.75]) { const x = ax + dx * f + nx * mm(40), z = az + dz * f + nz * mm(40); if (terrain.inside(x, z)) gb = Math.max(gb, terrain.heightAt(x, z)); } if (!(r.y1 - gb > mm(50))) face = null; }
  if (face == null) return out;
  const pos = [], first = Math.min(mm(125), L / 2), span = L - 2 * first, nIn = Math.max(0, Math.ceil(span / MAT.stake.step) - 1);
  pos.push(first); for (let k = 1; k <= nIn; k++) pos.push(first + span * k / (nIn + 1)); if (span > mm(50)) pos.push(L - first);
  for (const c of joints) { if (c <= 0 || c >= L) continue; const near = pos.findIndex((q) => Math.abs(q - c) < mm(250)); if (near >= 0) pos[near] = c; else pos.push(c); }
  pos.sort((p0, p1) => p0 - p1);
  const S = MAT.stake.s;
  for (let k = 0; k < pos.length; k++) {
    const t = pos[k];
    // (driven 0,4 m into the ground; a pit's wall nearer than 30 mm to its inner face over that depth — the stake moved out, a block between it and
    // the boards: its point must not show in the wall of the pit — the realist, 386)
    let off = 0;
    const gAt = (o) => { const x = ax + ux * t + nx * (face + o), z = az + uz * t + nz * (face + o); return terrain.inside(x, z) ? terrain.heightAt(x, z) : r.y0; };
    for (; off < mm(300); off += mm(10)) { const bot = Math.min(gAt(off + S / 2), r.y0) - mm(400); if (gAt(off - mm(30)) >= bot + mm(20)) break; }
    const x = ax + ux * t + nx * (face + off + S / 2), z = az + uz * t + nz * (face + off + S / 2);
    const g = terrain.inside(x, z) ? terrain.heightAt(x, z) : r.y0;
    const top = r.y1 + 0.0015 * K, bottom = Math.min(g, r.y0) - mm(400);
    out.push({ k: 'stake', p: new THREE.Vector3(x, bottom, z), q: new THREE.Quaternion().setFromEuler(e.set(0, yaw + (rnd() - 0.5) * 0.05, 0)), s: new THREE.Vector3(S, top - bottom, S), ground: g, u: rnd(), v: Math.floor(rnd() * BOARD_ROWS) / BOARD_ROWS + BOARD_IN });
    if (off > mm(5)) { const bx3 = ax + ux * t + nx * (face + off / 2), bz3 = az + uz * t + nz * (face + off / 2); out.push({ k: 'brace', p: new THREE.Vector3(bx3, (Math.max(g, r.y0) + r.y1) / 2, bz3), q: new THREE.Quaternion().setFromEuler(e.set(0, yaw, 0)), s: new THREE.Vector3(S, Math.min(mm(300), r.y1 - Math.max(g, r.y0)), off), block: true }); }
    // (at a corner going in the first brace is at the next stake: two by the corner went through each other)
    if (into[0] || into[1] ? (k % 2 === (into[0] ? 1 : 0)) && !(into[1] && k === pos.length - 1) : k % 2 === 0) {
      const reach = (r.y1 - g) + 0.012 * K;
      const fx = x + nx * reach, fz = z + nz * reach;
      const fg = terrain.inside(fx, fz) ? terrain.heightAt(fx, fz) : g;
      const A = new THREE.Vector3(x + nx * S * 0.5, top - 0.002, z + nz * S * 0.5), B = new THREE.Vector3(fx, fg - 0.001, fz);
      const D = B.clone().sub(A);
      const bx2 = D.clone().normalize(), bz2 = new THREE.Vector3().crossVectors(bx2, _y).normalize(), by2 = new THREE.Vector3().crossVectors(bz2, bx2);
      out.push({ k: 'brace', p: A.clone().add(B).multiplyScalar(0.5), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx2, by2, bz2)), s: new THREE.Vector3(D.length(), 0.03 / MODEL_SCALE, 0.025 / MODEL_SCALE) });
      // (its heel nailed to a peg 350 mm driven in by it — the realist, 386)
      const px = fx + nx * mm(22), pz = fz + nz * mm(22), pg = terrain.inside(px, pz) ? terrain.heightAt(px, pz) : fg;
      out.push({ k: 'stake', p: new THREE.Vector3(px, pg - mm(270), pz), q: new THREE.Quaternion().setFromEuler(e.set(0, yaw, 0)), s: new THREE.Vector3(mm(40), mm(350), mm(40)), ground: pg, peg: true });
    }
  }
  return out;
}

// the runs meeting this one at its ends [at a, at b] (another run with an end there, the same side of the line)
const runKey = (r) => (r.a[0] + r.b[0]) * 1e3 + (r.a[1] + r.b[1]);
export function cornerRuns(r, all) {
  const out = [null, null]; if (!all) return out;
  const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-4 && Math.abs(p[1] - q[1]) < 1e-4;
  for (const o of all) { if (o === r || (o.id != null && o.id === r.id) || !!o.inside !== !!r.inside) continue;
    for (const [q, p] of [[0, r.a], [1, r.b]]) if (!out[q] && (near(o.a, p) || near(o.b, p))) { const d1 = [r.b[0] - r.a[0], r.b[1] - r.a[1]], d2 = [o.b[0] - o.a[0], o.b[1] - o.a[1]];
      if (Math.abs(d1[0] * d2[1] - d1[1] * d2[0]) > 1e-3 * Math.hypot(...d1) * Math.hypot(...d2)) out[q] = o; } }   // (not one going on straight)
  return out;
}

function chainBase(r, all) {
  if (!all) return r.y0;
  let lo = r.y0; const seen = new Set([r]), st = [r];
  while (st.length) { const q = st.pop(); lo = Math.min(lo, q.y0); for (const o of cornerRuns(q, all)) if (o && !seen.has(o) && ![...seen].some((w) => w.id != null && w.id === o.id)) { seen.add(o); st.push(o); } }
  return lo;
}

// Build formwork runs around an outline's boundary edges.
export function runsForEdges(edgeList, y0At, y1) {
  return edgeList.map((e) => ({ type: 'form', a: e.a, b: e.b, n: e.n, y0: y0At(e), y1 }));
}

// one board on its own (while a run is put up): the view's board material, its plank of the photo as an attribute of every vertex
export function boardMesh(material, pc, geo = null) {
  const g = geo ? geo.clone() : new THREE.BoxGeometry(1, 1, 1), n = g.attributes.position.count, a = new Float32Array(n * 4), st = pc.k === 'stake';
  const rep = pc.rep ?? ((st ? pc.s.y : pc.s.x) * MODEL_SCALE) / BOARD_TILE;
  for (let i = 0; i < n; i++) a.set([pc.u ?? 0.3, pc.v ?? BOARD_IN, rep, st ? 0 : 1], i * 4);
  g.setAttribute('aBoard', new THREE.BufferAttribute(a, 4));
  const m = new THREE.Mesh(g, material); m.position.copy(pc.p); m.quaternion.copy(pc.q); m.scale.copy(pc.s); m.castShadow = m.receiveShadow = true;
  return m;
}
// the boards' photo (Poly Haven CC0 «Hinoki Planks», 1,89 m: 13 sawn planks ~145 mm, light, with knots): one plank of it per board
const BOARD_ROWS = 13, BOARD_TILE = 1.89, BOARD_IN = 0.14 / 13, BOARD_H = 0.72 / 13;   // (14 % in from each edge of the plank's strip: what showed of the next plank at a distance — a dotted seam: the realist)
const BOARD_GAP = 0.001 / MODEL_SCALE, BOARD_MAX = 6 / MODEL_SCALE;   // (1 mm between the courses; boards of 6 m at most)
export function makeBoardMaterial(tex) {
  const W = tex.board?.diff ? tex.board : tex.plank;
  for (const tx of [W.diff, W.nor, W.arm]) if (tx && tx.anisotropy < 8) { tx.anisotropy = 8; if (tx.image) tx.needsUpdate = true; }   // (the grain at a glancing view: no shimmer — the realist, 386)
  const m = new THREE.MeshStandardMaterial({
    map: W.diff, normalMap: W.nor, roughnessMap: W.arm,
    roughness: 1, metalness: 0, color: W === tex.plank ? 0xf0dcc0 : 0xffffff,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aBoard;\nvarying float vBy;\nvarying float vTint;\nvarying float vEnd;\nvarying float vEdge;\nvarying vec2 vUv0;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        // a 150 mm tall strip of the plank photo, length-matched to the piece (aBoard.w: 1 — a board, a brace (its length along x; a 3-component attribute reads 1 here); 0 — a stake (along y))
        vec2 bu = vec2(uv.x * aBoard.z + aBoard.x, aBoard.y + uv.y * ${BOARD_H.toFixed(5)});
        vMapUv = bu; vNormalMapUv = bu; vRoughnessMapUv = bu; vUv0 = uv;
        vBy = aBoard.w < 0.5 ? 0.5 : uv.y; vTint = fract(sin(aBoard.x * 91.7 + aBoard.y * 13.1) * 437.5);
        vEnd = aBoard.w < 0.5 ? step(0.5, normal.y) : step(0.5, abs(normal.x)); vEdge = aBoard.w < 0.5 ? 0.0 : step(0.5, abs(normal.y));`);
    // every board its own shade (sawn from different logs), the seams between the boards dark
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBy;\nvarying float vTint;\nvarying float vEnd;\nvarying float vEdge;\nvarying vec2 vUv0;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(0.84, 1.1, vTint) * (1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.05, vBy)) - 0.45 * smoothstep(0.95, 1.0, vBy));
        // (the sawn end: darker, rough, its rings; the narrow edges darker — the seam between the courses a dark line, not light through it)
        if (vEnd > 0.5) { float rg = fract(length(vUv0 - vec2(-0.35, 1.3)) * 9.0); diffuseColor.rgb *= 0.55 * mix(0.85, 1.05, smoothstep(0.2, 0.5, rg) - smoothstep(0.6, 0.9, rg)); }
        else diffuseColor.rgb *= 1.0 - 0.4 * vEdge;`)
      // (sawn formwork board: matt — not under 0,8 (the plank photo's smooth spots glinted); the grain's relief fades to 0,3 by 10 m: it sparkled
      // as the view moved — the owner, 2026-12-08)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = max(roughnessFactor, 0.8);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * mix(1.0, 0.3, smoothstep(0.1, 0.96, length(vViewPosition)));'));
  };
  m.customProgramCacheKey = () => 'tc-board';
  return m;
}

// (a stake's or a brace's plank of the photo: along its length — y for a stake, x for a brace)
function woodAttr(attr, i, pc, axis) { const len = axis ? pc.s.y : pc.s.x; attr.setXYZW(i, pc.u ?? 0.3, pc.v ?? BOARD_IN, (len * MODEL_SCALE) / BOARD_TILE, axis ? 0 : 1); }

function makeStakeGeometry() {
  // unit-height square stake with its point at y = 0, sharpened over the bottom 15 %
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 4, 1);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.15) { const k = 0.2 + 0.8 * y / 0.15; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  }
  g.computeVertexNormals();
  // (the grain along the stake: u along its height on the sides)
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u0 = uv.getX(i), v0 = uv.getY(i); uv.setXY(i, v0, u0); }
  return g;
}
