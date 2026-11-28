import * as THREE from 'three';
import { MAT, MODEL_SCALE, TRAY } from '../config.js';
import { contains, bbox, gradeY, offsetPolyline } from './outlines.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MM = (v) => v / 1000 / MODEL_SCALE; // real millimetres → model metres
const CHAIR_R = MM(25) / 0.81;            // plastic chair: Ø50 mm footprint (geometry base radius 0.81)
const chairH = (h) => Math.min(MM(120), Math.max(MM(15), h));

// Records:
//   bar  { a: [x,y,z], b: [x,y,z], d }                     – a single bar
//   cage { outlineId, bars: [[ax,ay,az,bx,by,bz,d]…], chairs: [[x,y,z,h]…],
//          frogs: [[x,y,z,yaw,h]…], ties: [[x,y,z]…], tied }   – auto layout
//   mesh { x0, z0, x1, z1, y, cell, d }                     – welded mesh panel
export class RebarView {
  constructor(objects) {
    this.objects = objects;
    this.group = new THREE.Group();
    this.group.name = 'rebar';
    this.max = { rods: 6000, chairs: 6000, frogs: 1200, ties: 6000, stars: 600, ubars: 2000 };
    const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    rodGeo.translate(0, 0.5, 0);
    rodGeo.setAttribute('aRib', new THREE.InstancedBufferAttribute(new Float32Array(this.max.rods), 1));
    this.rods = new THREE.InstancedMesh(rodGeo, makeRebarMaterial(), this.max.rods);
    // (the bars' cut ends: flat discs, no ribs, rusty like the bar)
    this.caps = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10), new THREE.MeshStandardMaterial({ color: 0x6a4a37, roughness: 0.85, metalness: 0.1 }), this.max.rods * 2);
    // (plastic chairs: dusty grey, matte)
    this.chairs = new THREE.InstancedMesh(makeChairGeometry(), new THREE.MeshStandardMaterial({ color: 0x8a8d86, roughness: 0.7 }), this.max.chairs);
    // frogs: bent bars of the cage's own size (one instanced mesh per height and diameter), the rebar's material
    this.frogs = new THREE.Group(); this.frogs.name = 'frogs';
    this._frogMat = makeRebarMaterial(); this._frogSets = new Map();
    // (each frog's wire: one on each foot, one where the bridge crosses the top bar — seen as far as the frogs themselves)
    // (tie wire: annealed, black with scale — not shiny metal; every tie with its twisted tail)
    this.wireMat = new THREE.MeshStandardMaterial({ color: 0x323232, roughness: 0.65, metalness: 0.15 });
    // The tie wire (every wire one gauge, Ø 1,6 mm, baked at its real size, one instanced mesh per shape): the cage's ties at the
    // crossings, the frogs' foot loops and bridge ties — a list of every one (`_wires`), drawn by the camera (`_wirePass`): within 3 m
    // the fine loop (32 × 6) and its twisted tail, 3–4 m the plain one (12 × 3), farther none (Ø 1,6 is under a pixel there)
    this.ties = new THREE.Group(); this.ties.name = 'ties';           // (the plain loops, 3–4 m)
    this.tieNear = new THREE.Group(); this.tieNear.name = 'tie-near';  // (the fine loops, within 3 m)
    this.tieTails = new THREE.Group(); this.tieTails.name = 'tie-tails';
    this.frogTies = this.tieNear; this.frogLoops = this.tieNear;      // (old names: the frogs' wire is in the same groups)
    this._wires = []; this._geo = new Map(); this._camAt = null; this.wireAll = false;
    // U-bars at the slabs' free edges: one instanced mesh per (height, d, leg), the rebar's material
    this.ubars = new THREE.Group(); this.ubars.name = 'ubars'; this._uSets = new Map(); this._tieMemo = new WeakMap();
    // plastic wheel spacers («звёздочки») clipped on the bars: dark grey plastic
    this.stars = new THREE.InstancedMesh(makeStarGeometry(), new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.5 }), this.max.stars);
    // (the bars' own shadows: thin lines nobody sees — and the whole cage drawn again into the sun's
    // map for them; the small things — wire ties, chairs, spacers — only near the camera: lod())
    this.group.add(this.frogs);
    this.group.add(this.ties, this.tieNear, this.tieTails, this.ubars);
    for (const m of [this.rods, this.caps, this.chairs, this.stars]) {
      m.castShadow = false; m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
    }
    this.owner = { rods: [], chairs: [], frogs: [], ties: [], stars: [] };
    this.dirty = true;
    this._types = new Set(['bar', 'cage', 'mesh']);
    objects.on((id, rec) => { if (this._types.has(rec?.type) || this._known?.has(id)) this.dirty = true; });
  }

  // one instanced mesh of a wire group for a shape — made, or remade bigger (the old one disposed), to hold `need`
  _wire(g, key, make, need) {
    let im = g.children.find((c) => c.userData.key === key);
    if (im && im.instanceMatrix.count >= need) return im;
    const cap = Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, need))));
    if (im) { g.remove(im); im.dispose(); }
    im = new THREE.InstancedMesh(make(), this.wireMat, cap);
    im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.userData = { key, owner: [] };
    g.add(im);
    return im;
  }
  _put(im, mat, id) { if (im.count < im.instanceMatrix.count) { im.setMatrixAt(im.count, mat); im.userData.owner[im.count++] = id; } }
  // a shape's geometry, made once ('ring' / 'near' / 'tail' of a key)
  _shape(key, make) { let g = this._geo.get(key); if (!g) this._geo.set(key, (g = make())); return g; }
  // Fill the wire groups for the camera at `cam` (model units): moved > 0,25 m or the list changed — again
  _wirePass(cam, force) {
    if (!force && this._camAt && cam && this._camAt.distanceToSquared(cam) < MM(250) ** 2) return;
    this._camAt = cam ? cam.clone() : null;
    const fine = MM(1500), near = MM(3000), mid = MM(4000), all = this.wireAll || !cam;
    const pick = { ring: new Map(), near: new Map(), tail: new Map() };
    for (const w of this._wires) {
      const dd = all ? 0 : cam.distanceTo(w.at);
      const put = (kind, key) => { if (!key) return; let a = pick[kind].get(key); if (!a) pick[kind].set(key, (a = [])); a.push(w); };
      // (within 1,5 m the fine loop, to 3 m the plain one — both with their tails; to 4 m the plain one alone; farther nothing)
      if (dd < fine) { put('near', w.near); put('tail', w.tail); } else if (dd < near) { put('ring', w.ring); put('tail', w.tail); } else if (dd < mid) put('ring', w.ring);
    }
    for (const [kind, g] of [['ring', this.ties], ['near', this.tieNear], ['tail', this.tieTails]]) {
      for (const im of g.children) im.count = 0;
      for (const [key, list] of pick[kind]) {
        const im = this._wire(g, key, () => this._shape(key, list[0].make[kind]), list.length);
        for (const w of list) this._put(im, w.m, w.id);
      }
      for (const im of [...g.children]) {
        if (!pick[kind].has(im.userData.key)) { g.remove(im); im.dispose(); continue; }
        im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      }
    }
  }
  // (the camera's distance to its target and the camera itself: the small parts by it, the wire by each tie's own distance)
  lod(dist, camera) {
    this.stars.visible = dist < 0.9; this.chairs.visible = dist < MM(40000); this.frogs.visible = dist < 1.6;
    if (camera) this._wirePass(camera.position);
  }
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const recs = this.objects.all().filter((r) => this._types.has(r.type));
    this._known = new Set(recs.map((r) => r.id));
    // (the ground under the cages, with 0,2 m round: no weeds there — the grass asks inCage; boxRev when it changes)
    const boxes = recs.filter((r) => r.type === 'cage' && r.bars?.length).map((r) => { const xs = r.bars.flatMap((b) => [b[0], b[3]]), zs = r.bars.flatMap((b) => [b[2], b[5]]); return [Math.min(...xs) - MM(200), Math.min(...zs) - MM(200), Math.max(...xs) + MM(200), Math.max(...zs) + MM(200)]; });
    const bk = boxes.map((b) => b.map((v) => v.toFixed(4)).join(',')).join(';');
    if (bk !== this._boxKey) { this._boxKey = bk; this._boxes = boxes; this.boxRev = (this.boxRev || 0) + 1; }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    const aRib = this.rods.geometry.attributes.aRib;
    const o = (this.owner = { rods: [], chairs: [], frogs: [], ties: [], stars: [] });
    let nr = 0, nc = 0, nf = 0, nt = 0, ns = 0, ncap = 0;
    const W = (this._wires = []), keep = new Set();
    // (one tie of the list: where it is, its matrix, its shapes' keys and how to make them)
    const wire = (at, mat, id, keys, make) => { W.push({ at: at.clone(), m: mat.clone(), id, ring: keys.ring, near: keys.near, tail: keys.tail, make }); for (const k of Object.values(keys)) if (k) keep.add(k); };
    // (a ring round a crossing of a cage without levels — a strip's or a belt's: flat, as before)
    const ringTie = (R, mat, id, at) => { const k = 'r' + Math.round(R * MODEL_SCALE * 1e4); wire(at, mat, id, { ring: k, near: k + 'n', tail: k + 't' }, { ring: () => tieGeometry(R, 'ring'), near: () => tieGeometry(R, 'near'), tail: () => tieGeometry(R, 'tail') }); };
    // (a tie at a crossing as tied on site: the wire in the upright plane along a diagonal of the crossing, under the lower bar and over
    // the upper, hugging both — and a frog's foot lying there; its frame and shape from the bars round it: one mesh per shape)
    const crossTie = (X, C, obs, id, top, bars) => {
      const Y = _up, Z = _v3.crossVectors(X, Y).normalize(), loc = (v, pt) => { const w = pt ? _v4.copy(v).sub(C) : v; return [w.dot(X), w.y, w.dot(Z)]; };
      const canon = (d) => (d[0] < -1e-6 || (Math.abs(d[0]) <= 1e-6 && d[2] < 0) ? d.map((x) => -x) : d);
      const lo = obs.map((o) => ({ p: loc(o.p, true), q: o.q ? loc(o.q, true) : null, dir: o.dir ? canon(loc(o.dir)) : null, r: o.r }));
      const key = (top ? 'T' : '') + lo.map((o) => [...o.p, ...(o.q || []), ...(o.dir || []).map((x) => x * 1e3 * MM(1)), o.r].map((x) => Math.round(x / MM(0.1))).join(',')).join(';');
      m.makeBasis(X, Y, Z).setPosition(C);
      // (the tail: one of 6 ways, by the crossing — not a forest of the same antennae; the first from there that runs into no bar)
      const f = Math.sin(C.x * 9137.1 + C.z * 7331.7) * 43758.5453, v0 = Math.floor((f - Math.floor(f)) * 6);
      let v = v0;
      // (the bars within 60 mm of the crossing in plan — by the distance to the bar itself, not to its middle: a 10 m bar's middle is
      // «near» everything, and every tie tried all the cage's bars at 36 points)
      const near = (bars || []).filter((q) => {
        const dx = q[2] - q[0], dz = q[3] - q[1], L2 = dx * dx + dz * dz, u = L2 > 0 ? Math.max(0, Math.min(1, ((C.x - q[0]) * dx + (C.z - q[1]) * dz) / L2)) : 0;
        return Math.hypot(q[0] + dx * u - C.x, q[1] + dz * u - C.z) < MM(60) + q[6];
      });
      for (let k = 0; k < TAILS.length; k++) {
        const vv = (v0 + k) % TAILS.length, T = tailOf(key, lo, top, vv);
        let ok = true;
        for (let j = 1; j <= 6 && ok; j++) {
          const lp = T.at.clone().addScaledVector(T.dir, T.len * j / 6), wp = new THREE.Vector3().addScaledVector(X, lp.x).addScaledVector(Y, lp.y).addScaledVector(Z, lp.z).add(C);
          for (const q of near) {
            if (wp.y < q[4] - MM(3) || wp.y > q[5] + MM(3)) continue;
            const S = new THREE.Line3(new THREE.Vector3(q[0], (q[4] + q[5]) / 2, q[1]), new THREE.Vector3(q[2], (q[4] + q[5]) / 2, q[3])), cp = S.closestPointToPoint(new THREE.Vector3(wp.x, (q[4] + q[5]) / 2, wp.z), true, new THREE.Vector3());
            const dy = Math.abs(q[5] - q[4] - q[6]) < MM(1) ? wp.y - (q[4] + q[5]) / 2 : 0;
            if (Math.hypot(cp.x - wp.x, cp.z - wp.z, dy) < q[6] / 2 + MM(WIRE.r) + MM(0.3)) { ok = false; break; }
          }
        }
        if (ok) { v = vv; break; }
      }
      wire(C, m, id, { ring: 'c' + key, near: 'C' + key, tail: 't' + v + key }, { ring: () => crossLoopGeometry(lo, 'ring', top), near: () => crossLoopGeometry(lo, 'near', top), tail: () => crossLoopGeometry(lo, 'tail', top, v) });
    };
    const fl = [], ul = [];   // (frogs: their poses, drawn at the end by size; U-bars)
    const frog = (cage, f, id, tied, dy = 0) => { if (nf++ < this.max.frogs) { const P = frogPose(cage, f); if (P) fl.push([dy && !P.chair ? { ...P, y: P.y + dy } : P, id, tied]); } };
    const rod = (ax, ay, az, bx, by, bz, d, id) => {
      if (nr >= this.max.rods) return;
      A.set(ax, ay, az); B.set(bx, by, bz);
      const D = B.clone().sub(A), L = D.length();
      if (L < 1e-5) return;
      q.setFromUnitVectors(_up, D.divideScalar(L));
      s.set(d / 2, L, d / 2);
      this.rods.setMatrixAt(nr, m.compose(A, q, s));
      aRib.setX(nr, L / (d * REBAR_TILE)); // (tiles along the bar: one tile REBAR_TILE diameters — 12 ribs a side at ~0,79 d, as the model's)
      o.rods[nr++] = id;
      // (its two cut ends, flat)
      for (const [P, sg] of [[A, -1], [B, 1]]) { _q2.setFromUnitVectors(_zAx, _v4.copy(D).multiplyScalar(sg)); s.set(d / 2, d / 2, 1); this.caps.setMatrixAt(ncap++, m.compose(P, _q2, s)); }
    };
    // (a cage's ties: the wire at each crossing in `list` — the record's when tied, or those whose bars already lie while it goes in)
    const tiesFor = (r, list, nT, f0, id) => {
      let kt = 0;
      // (the top mesh's tie right by a frog's bridge — the bridge's own tie is there: one, not a clump of two)
      const bridges = fl.slice(f0).map(([P]) => P).filter((P) => !P.chair);
      for (const t of list) {
        if (kt++ >= nT) break;
        // (a tie's wire worked out once — its crossing, frame, shapes and tail — and kept by the tie itself: a cage going in is drawn
        // again every frame, 2–3 thousand ties of 64 rays and a tail search each were seconds a frame)
        let Mo = this._tieMemo.get(t);
        if (!Mo) { Mo = { X: crossOf(r, t) }; this._tieMemo.set(t, Mo); }
        const X = Mo.X;
        if (X && X.top && bridges.some((P) => Math.hypot(P.x - t[0], P.z - t[2]) < MM(30))) continue;
        if (Mo.w) { for (const w of Mo.w) { W.push({ ...w, id }); for (const k of [w.ring, w.near, w.tail]) if (k) keep.add(k); } nt++; continue; }
        const w0 = W.length, save = () => { Mo.w = W.slice(w0).map(({ id: _i, ...w }) => (void _i, w)); };
        if (X) {
          const C = new THREE.Vector3(t[0], t[1], t[2]), obs = [
            { p: new THREE.Vector3(t[0], t[1] - X.rl, t[2]), dir: new THREE.Vector3(X.l[0], 0, X.l[1]), r: X.rl },
            { p: new THREE.Vector3(t[0], t[1] + X.ru, t[2]), dir: new THREE.Vector3(X.u[0], 0, X.u[1]), r: X.ru }];
          // (an upright bar by the crossing — a wall's starter: tied on the other diagonal, the one whose plane passes farthest from it;
          // it stays an obstacle the wire must clear)
          const ups = (cageLevels(r)?.all || []).filter((q) => Math.hypot(q[2] - q[0], q[3] - q[1]) <= MM(1) && q[4] <= t[1] && q[5] >= t[1] && Math.hypot(q[0] - t[0], q[1] - t[2]) < MM(40));
          const diag = (sg) => new THREE.Vector3(X.l[0] * sg + X.u[0], 0, X.l[1] * sg + X.u[1]).normalize();
          let sg = (t[4] || 0.785) > 0 ? 1 : -1;
          if (ups.length) {
            const clear = (g) => { const Dv = diag(g); return Math.min(...ups.map((q) => Math.abs(-(q[0] - t[0]) * Dv.z + (q[1] - t[2]) * Dv.x))); };
            if (clear(-sg) > clear(sg)) sg = -sg;
            for (const q of ups) obs.push({ p: new THREE.Vector3(q[0], t[1], q[1]), dir: new THREE.Vector3(0, 1, 0), r: q[6] / 2 });
          }
          const Xd = diag(sg);
          crossTie(Xd, C, obs, id, X.top, cageLevels(r)?.all); nt++; save();
          continue;
        }
        const R = Math.round((t[3] || MM(7)) / MM(0.5)) * MM(0.5);
        p.set(t[0], t[1], t[2]);
        q.setFromEuler(e.set(Math.PI / 2, 0, t[4] || 0.785)); s.setScalar(1);
        ringTie(R, m.compose(p, q, s), id, p); nt++; save();
      }
    };
    for (const r of recs) {
      if (r.type === 'bar') rod(...r.a, ...r.b, r.d, r.id);
      else if (r.type === 'mesh') { for (const b of rodsOf(r)) rod(...b, r.id); }
      else if (r.type === 'cage') {
        // (a cage going in: its chairs first, then bar after bar, the ties last — this.reveal = { id, u })
        const rv = this.reveal && r.id != null && this.reveal.id === r.id ? this.reveal.u : 1, part = (a, b) => Math.max(0, Math.min(1, (rv - a) / (b - a)));
        const nB = Math.ceil(r.bars.length * part(0.12, 0.8)), nC = Math.ceil(r.chairs.length * part(0, 0.15)), nT = Math.ceil((r.ties?.length || 0) * part(0.72, 1));
        const nF = Math.ceil(r.frogs.length * part(0.35, 0.55)), nS = Math.ceil((r.stars?.length || 0) * part(0.3, 0.8));
        let kb = 0;
        // (the bar going on now — the last shown: let down onto the ones under it over its share of u; the film's hook and camera go
        // to it: this.revealTip; reveal.lower — so in the films after stage 2, whose cages went in without it)
        const fB = r.bars.length * part(0.12, 0.8), down = rv < 1 && nB > 0 && this.reveal?.lower ? Math.max(0, Math.min(1, fB - (nB - 1))) : 1, lift = (1 - down) * MM(180);
        for (const b of r.bars) {
          if (kb++ >= nB) break;
          const up = kb === nB ? lift : 0;
          rod(b[0], b[1] + up, b[2], b[3], b[4] + up, b[5], b[6], r.id);
        }
        if (rv < 1) { const b = nB ? r.bars[nB - 1] : null; this.revealTip = b ? { at: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], a: b.slice(0, 3), b: b.slice(3, 6), frac: down, n: nB } : null; }
        let kc = 0;
        for (const c of r.chairs) {
          if (kc++ >= nC) break;
          if (nc >= this.max.chairs) break;
          p.set(c[0], c[1], c[2]); s.set(CHAIR_R, c[3], CHAIR_R); // fixed Ø50 mm base, height to the bars
          this.chairs.setMatrixAt(nc, m.compose(p, q.identity(), s));
          o.chairs[nc++] = r.id;
        }
        let kf = 0; const f0 = fl.length;
        for (const f of r.frogs) {
          if (nf >= this.max.frogs || kf++ >= nF) break;
          frog(r, f, r.id, !!r.tied);
        }
        let ks = 0;
        for (const st of r.stars || []) {
          // [x, y, z, yaw of the bar, radius]: the wheel stands across the bar
          if (ns >= this.max.stars || ks++ >= nS) break;
          p.set(st[0], st[1], st[2]); q.setFromEuler(e.set(0, st[3] + Math.PI / 2, 0)); s.set(st[4], st[4], st[4]);
          this.stars.setMatrixAt(ns, m.compose(p, q, s));
          o.stars[ns++] = r.id;
        }
        if (r.tied) tiesFor(r, r.ties, nT, f0, r.id);
        // U-bars at the free edges
        for (const u of r.ubars || []) ul.push([u, r.id]);
      }
    }
    // pieces in flight (physics, see rebarJob.js)
    if (this.live) {
      for (const b of this.live.rods || []) rod(...b, null);
      for (const c of this.live.chairs || []) {
        if (nc >= this.max.chairs) break;
        p.set(c[0], c[1], c[2]); s.set(CHAIR_R, c[3], CHAIR_R);
        this.chairs.setMatrixAt(nc, m.compose(p, q.identity(), s)); o.chairs[nc++] = null;
      }
      const f0 = fl.length, L = this.live;
      // (each frog set down from above — frogLift; its feet tied as it stands ('feet'), the bridge once the top bar lies on it)
      (L.frogs || []).forEach((f, i) => { if (nf < this.max.frogs) frog(L.frogCage, f, null, L.frogTie ? L.frogTie[i] : !!L.frogsTied, L.frogLift ? L.frogLift[i] : 0); });
      for (const u of L.ubars || []) ul.push([u, null]);
      if (this.live.ties?.length) tiesFor(this.live.frogCage, this.live.ties, Infinity, f0, null);
    }
    for (const im of this._frogSets.values()) im.count = 0;
    for (const [P, id, tied] of fl) {
      // (between mats too close for a bent frog: a tall plastic support under the top mesh instead, on what the cage stands on)
      if (P.chair) {
        if (nc < this.max.chairs) { p.set(P.chair[0], P.chair[1], P.chair[2]); s.set(CHAIR_R, P.chair[3], CHAIR_R); this.chairs.setMatrixAt(nc, m.compose(p, q.identity(), s)); o.chairs[nc++] = id; }
        continue;
      }
      if (tied) for (const t of P.ties) {
        if (tied === 'feet' && t[4] !== 'loop') continue;
        p.set(t[0], t[1], t[2]);
        s.setScalar(1);
        if (t[4] === 'loop') {
          // [x, y, z, (x, z) across from the bar to the foot, 'loop', circles [[across, up, r]…] in that frame]
          const X = new THREE.Vector3(t[3][0], 0, t[3][1]), Z = _v3.crossVectors(X, _up).normalize(), circles = t[5];
          const key = circles.map((c) => c.map((x) => Math.round(x / MM(0.1))).join(',')).join(';');
          m.makeBasis(X, _up, Z).setPosition(p);
          wire(p, m, id, { ring: 'l' + key, near: 'L' + key }, { ring: () => frogLoopGeometry(circles, 'ring'), near: () => frogLoopGeometry(circles, 'near') });
          continue;
        }
        if (t[4] === 'cross') {
          // the bridge's tie: the bridge (lower) crossing the top bar (upper) — tied as the top mesh's, its tail down into the cell
          const C = p.clone(), [l, u, rl, ru] = [t[5], t[6], t[7], t[8]], obs = [
            { p: new THREE.Vector3(C.x, C.y - rl, C.z), dir: new THREE.Vector3(l[0], 0, l[1]), r: rl },
            { p: new THREE.Vector3(C.x, C.y + ru, C.z), dir: new THREE.Vector3(u[0], 0, u[1]), r: ru }];
          crossTie(new THREE.Vector3(l[0] + u[0], 0, l[1] + u[1]).normalize(), C, obs, id, true);
          continue;
        }
        q.setFromEuler(e.set(Math.PI / 2, 0, t[3]));
        ringTie(Math.round(P.d * 0.9 / MM(0.5)) * MM(0.5), m.compose(p, q, s), id, p);
      }
      const key = Math.round(P.H * MODEL_SCALE * 1e4) + '|' + Math.round(P.d * MODEL_SCALE * 1e4);
      let im = this._frogSets.get(key);
      if (!im) {
        im = new THREE.InstancedMesh(frogGeometry(P.H, P.d), this._frogMat, this.max.frogs);
        im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.userData.owner = [];
        this._frogSets.set(key, im); this.frogs.add(im);
      }
      p.set(P.x, P.y, P.z); q.setFromEuler(e.set(0, P.yaw, 0)); s.set(1, 1, 1);
      im.setMatrixAt(im.count, m.compose(p, q, s)); im.userData.owner[im.count++] = id;
    }
    for (const im of this._frogSets.values()) { im.instanceMatrix.needsUpdate = true; if (im.count) im.computeBoundingSphere(); }
    // U-bars
    for (const im of this._uSets.values()) im.count = 0;
    for (const [u, id] of ul) {
      const [x, y, z, ix, iz, H, d, leg] = u, key = [H, d, leg].map((v) => Math.round(v / MM(0.5))).join('|');
      let im = this._uSets.get(key);
      if (!im) {
        im = new THREE.InstancedMesh(uBarGeometry(H, d, leg), this._frogMat, this.max.ubars);
        im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.userData.owner = [];
        this._uSets.set(key, im); this.ubars.add(im);
      }
      if (im.count >= this.max.ubars) continue;
      const X = new THREE.Vector3(ix, 0, iz), Z = _v3.crossVectors(X, _up).normalize();
      m.makeBasis(X, _up, Z).setPosition(x, y, z);
      im.setMatrixAt(im.count, m); im.userData.owner[im.count++] = id;
    }
    for (const im of this._uSets.values()) { im.instanceMatrix.needsUpdate = true; if (im.count) im.computeBoundingSphere(); }
    // the wire: its shapes no longer used let go, the groups filled for where the camera is
    for (const [k, g] of this._geo) if (!keep.has(k)) { g.dispose(); this._geo.delete(k); }
    this._wirePass(this._camAt, true);
    this.ties.count = nt; this.caps.count = ncap; this.caps.instanceMatrix.needsUpdate = true;
    this.rods.count = nr; this.chairs.count = nc; this.stars.count = ns;
    for (const im of [this.rods, this.chairs, this.stars]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    aRib.needsUpdate = true;
  }

  inCage(x, z) { for (const b of this._boxes || []) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) return true; return false; }

  ownerOf(hit) {
    for (const k of ['rods', 'chairs', 'stars']) if (hit.object === this[k]) return this.owner[k][hit.instanceId];
    if ([this.ties, this.tieNear, this.tieTails, this.ubars].includes(hit.object?.parent)) return hit.object.userData.owner[hit.instanceId] ?? null;
    if (hit.object?.parent === this.frogs) return hit.object.userData.owner[hit.instanceId] ?? null;
    return null;
  }
}

const _up = new THREE.Vector3(0, 1, 0);

// The bars of a record as [ax,ay,az, bx,by,bz, d] in the plot (a mesh that physics
// dropped carries its pose: p / q of its centre).
export function rodsOf(r) {
  if (r.type === 'bar') return [[...r.a, ...r.b, r.d]];
  if (r.type === 'cage') return r.bars;
  if (r.type !== 'mesh') return [];
  const out = meshLocal(r);
  if (!r.q) {
    const c = meshCentre(r);
    return out.map((b) => [b[0] + c[0], b[1] + c[1], b[2] + c[2], b[3] + c[0], b[4] + c[1], b[5] + c[2], b[6]]);
  }
  const q = new THREE.Quaternion().fromArray(r.q), P = new THREE.Vector3().fromArray(r.p), A = new THREE.Vector3(), B = new THREE.Vector3();
  return out.map((b) => { A.set(b[0], b[1], b[2]).applyQuaternion(q).add(P); B.set(b[3], b[4], b[5]).applyQuaternion(q).add(P); return [A.x, A.y, A.z, B.x, B.y, B.z, b[6]]; });
}
// a welded mesh in its own frame (centre of the sheet, at the bottom of the lower bars)
export function meshCentre(r) { return [(r.x0 + r.x1) / 2, r.y, (r.z0 + r.z1) / 2]; }
export function meshLocal(r) {
  const d = r.d, [cx, , cz] = meshCentre(r), out = [];
  for (let z = r.z0; z <= r.z1 + 1e-6; z += r.cell) out.push([r.x0 - cx, d * 0.5, z - cz, r.x1 - cx, d * 0.5, z - cz, d]);
  for (let x = r.x0; x <= r.x1 + 1e-6; x += r.cell) out.push([x - cx, d * 1.4, r.z0 - cz, x - cx, d * 1.4, r.z1 - cz, d]);
  return out;
}

// ---- builders --------------------------------------------------------------------------
// Level the bottom bars are laid from: the pit floor under the cage. A high
// quantile, not the maximum — a lump or a spoil heap must not lift the cage.
function groundMax(terrain, bb, inside) {
  const hs = [];
  const step = 0.004;
  for (let z = bb.z0; z <= bb.z1; z += step) for (let x = bb.x0; x <= bb.x1; x += step) {
    if (inside && !inside(x, z)) continue;
    if (!terrain.inside(x, z)) continue;
    hs.push(terrain.heightAt(x, z));
  }
  if (!hs.length) return TRAY.soil;
  hs.sort((a, b) => a - b);
  return hs[Math.floor((hs.length - 1) * 0.7)];
}

// Two-layer slab cage inside a rectangular outline.
export function cageForRect(o, terrain, st) {
  const d = MM(st.rebarD), step = MM(st.rebarStep), cover = MM(st.cover);
  const x0 = o.x0 + cover, x1 = o.x1 - cover, z0 = o.z0 + cover, z1 = o.z1 - cover;
  const floor = groundMax(terrain, { x0, z0, x1, z1 });
  // the slab stands on what is in the pit (the cushion may be above the design level):
  // its top is a slab's thickness above that, or the design top if higher
  const top = Math.max(gradeY(o), floor) + MM(st.slab);
  const yb = floor + cover + d / 2;         // centre line of the lowest bars (the cover — to their underside)
  // always two layers (bottom and top mesh), held apart by the frogs
  const yt = Math.max(yb + 5 * d, top - cover - d / 2);   // (the top bars' centre: the cover over their top)
  const twoLayers = true;
  const bars = [], chairs = [], frogs = [], ties = [], ubars = [];
  // (the realist, 2026-11-28: as on site — the U-bars' upright in the cover at each free edge, the mesh bars end just inside it; the
  // last cross bar 50 mm in from a bar's end; the bars ±5 mm off their nominal places, as laid by hand)
  const ex0 = x0 + d + MM(5), ex1 = x1 - d - MM(5), ez0 = z0 + d + MM(5), ez1 = z1 - d - MM(5);
  const jit = (i, k) => { const f = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return MM(5) * (2 * (f - Math.floor(f)) - 1); };
  const xs = spread(ex0 + MM(50), ex1 - MM(50), step).map((x, i, a) => (i && i < a.length - 1 ? x + jit(i, 1) : x));
  const zs = spread(ez0 + MM(50), ez1 - MM(50), step).map((z, j, a) => (j && j < a.length - 1 ? z + jit(j, 2) : z));
  const n = xs.length, nz = zs.length;
  const layer = (y) => {
    for (const z of zs) bars.push([ex0, y, z, ex1, y, z, d]);            // lower bars run along X
    for (const x of xs) bars.push([x, y + d, ez0, x, y + d, ez1, d]);    // upper bars along Z, resting on them
    // (tied as on site: the two outer rows round the edge at every crossing, the rest every other one, chequered)
    xs.forEach((x, i) => zs.forEach((z, j) => {
      if (i < 2 || i > n - 3 || j < 2 || j > nz - 3 || (i + j) % 2 === 0) ties.push([x, y + d * 0.5, z, d * 0.9, (i + j) % 2 ? 0.785 : -0.785]);
    }));
  };
  layer(yb);
  if (twoLayers) layer(yt - d);
  // plastic chairs under the bottom layer: clipped on its lower bars between the crossings, every 3rd span on every other bar (~4,2 a m²)
  zs.forEach((z, j) => {
    if (j % 2) return;
    for (let i = 0; i < n - 1; i++) {
      if ((i + j / 2) % 3) continue;
      const x = (xs[i] + xs[i + 1]) / 2, g = terrain.inside(x, z) ? terrain.heightAt(x, z) : floor;
      chairs.push([x, g, z, chairH(yb - d / 2 - g)]);
    }
  });
  // frogs («лягушки»), each tied to both layers: every 5th line one way, every 4th the other, chequered (~1,25 a m²;
  // the realist: 1–1,5); none whose feet would reach the bars' ends — frogPose
  xs.forEach((x, i) => zs.forEach((z, j) => {
    if (twoLayers && i % 5 === 2 && (j + (Math.floor(i / 5) % 2) * 2) % 4 === 1) frogs.push([x + step * 0.25, yb + d * 1.5, z, (i % 2) * Math.PI / 2, yt - yb - 3 * d]);
  }));
  // U-bars («П-образные») at the free edges (EC2 9.3.1.4): Ø as the mesh, one beside each bar ending there, the upright in the cover
  // (axis cover + d/2 from the face), the legs ≥ 2 h along the meshes' outer rows: [x, y, z (the lower leg's axis at the upright),
  // inward (x, z), height between the legs' axes, d, leg]
  if (twoLayers) {
    const leg = MM(450), side = d + MM(1.5);
    for (const [ux, nx] of [[x0 + d / 2, 1], [x1 - d / 2, -1]]) for (const z of zs) ubars.push([ux, yb, z + side, nx, 0, yt - d - yb, d, leg]);
    for (const [uz, nzz] of [[z0 + d / 2, 1], [z1 - d / 2, -1]]) for (const x of xs) ubars.push([x + side, yb + d, uz, 0, nzz, yt - yb - d, d, leg]);
  }
  return { type: 'cage', outlineId: o.id, bars, chairs, frogs, ties, ubars, tied: true, d, step };
}

// Strip-foundation cage along a trench: 2 + 2 longitudinal bars and stirrups.
export function cageForTrench(o, terrain, st) {
  const d = MM(st.rebarD), ds = MM(8), step = MM(st.rebarStep * 1.5), cover = MM(st.cover);
  const half = o.width / 2 - cover;
  const bb = bbox(o);
  const floor = groundMax(terrain, bb, (x, z) => contains(o, x, z));
  const top = TRAY.soil + MM(st.slab) * 0.5;  // a low plinth above ground
  const yb = floor + cover, yt = Math.max(yb + 4 * d, top - cover);
  // (a long bar inside a stirrup touches both its legs: (d + ds) / 2 off the stirrup's axis each way — not ds; the realist)
  const k = (d + ds) / 2;
  const bars = [], chairs = [], frogs = [], ties = [];
  const L = offsetPolyline(o.pts, half - k), R = offsetPolyline(o.pts, -(half - k));
  for (const side of [L, R]) for (const y of [yb + k, yt - k]) {
    for (let i = 0; i < side.length - 1; i++) bars.push([side[i][0], y, side[i][1], side[i + 1][0], y, side[i + 1][1], d]);
  }
  // stirrups (хомуты) along each segment — their four bars together (bottom, the two legs, the closing top bar); the first and the last
  // ≥ half + d + 25 mm off a corner (not into the next segment's bars — the realist)
  const end = half + d + MM(25);
  for (let i = 0; i < o.pts.length - 1; i++) {
    const [ax, az] = o.pts[i], [bx, bz] = o.pts[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    const t0 = i > 0 ? end : step / 2, t1 = i < o.pts.length - 2 ? len - end : len - step / 2;
    if (t1 < t0) continue;
    const n = Math.max(1, Math.round((t1 - t0) / step)), dt = n > 0 ? (t1 - t0) / n : 0;
    for (let j = 0; j <= n; j++) {
      const t = t0 + dt * j, cx = ax + dx / len * t, cz = az + dz / len * t;
      const p1 = [cx + nx * half, cz + nz * half], p2 = [cx - nx * half, cz - nz * half];
      bars.push([p1[0], yb, p1[1], p2[0], yb, p2[1], ds]);
      bars.push([p1[0], yt, p1[1], p2[0], yt, p2[1], ds]);
      bars.push([p1[0], yb, p1[1], p1[0], yt, p1[1], ds]);
      bars.push([p2[0], yb, p2[1], p2[0], yt, p2[1], ds]);
      for (const pp of [p1, p2]) for (const y of [yb + k, yt - k]) ties.push([pp[0] - nx * k * (pp === p1 ? 1 : -1), y, pp[1] - nz * k * (pp === p1 ? 1 : -1), d * 0.9, 0.785]);
      const g = terrain.inside(cx, cz) ? terrain.heightAt(cx, cz) : floor;
      // (the cradle's top under the stirrup's bottom bar — its underside, not its axis)
      chairs.push([cx + nx * half * 0.6, g, cz + nz * half * 0.6, chairH(yb - ds / 2 - g)]);
      chairs.push([cx - nx * half * 0.6, g, cz - nz * half * 0.6, chairH(yb - ds / 2 - g)]);
    }
  }
  return { type: 'cage', outlineId: o.id, bars, chairs, frogs, ties, tied: true, d, step };
}

export function meshPanel(x0, z0, x1, z1, terrain, st) {
  const cell = MAT.meshCell, d = MAT.meshD, cover = MM(st.cover);
  [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)];
  [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
  // whole cells only, like a real cut sheet
  x1 = x0 + Math.max(1, Math.round((x1 - x0) / cell)) * cell;
  z1 = z0 + Math.max(1, Math.round((z1 - z0) / cell)) * cell;
  const y = groundMax(terrain, { x0, z0, x1, z1 }) + cover;
  return { type: 'mesh', x0, z0, x1, z1, y, cell, d };
}

export function singleBar(a, b, terrain, st, snap = true) {
  const d = MM(st.rebarD), cover = MM(st.cover);
  let [ax, az] = a, [bx, bz] = b;
  if (snap) {
    // snap to the X / Z axis within 6°
    const ang = Math.atan2(bz - az, bx - ax), k = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - k) < 0.105) {
      const L = Math.hypot(bx - ax, bz - az);
      bx = ax + Math.cos(k) * L; bz = az + Math.sin(k) * L;
    }
  }
  const y = Math.max(terrain.minAlong(ax, az, bx, bz), maxAlong(terrain, ax, az, bx, bz)) + cover + d / 2;
  return { type: 'bar', a: [ax, y, az], b: [bx, y, bz], d };
}

function maxAlong(t, x0, z0, x1, z1) {
  const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / t.cell));
  let m = -1e9;
  for (let k = 0; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n;
    if (t.inside(x, z)) m = Math.max(m, t.heightAt(x, z));
  }
  return m > -1e8 ? m : TRAY.soil;
}

function spread(a, b, step) {
  const n = Math.max(1, Math.round((b - a) / step));
  const out = [];
  for (let i = 0; i <= n; i++) out.push(a + (b - a) * i / n);
  return out;
}

// ---- materials & small parts -------------------------------------------------------------
export const REBAR_TILE = 9.4966;   // (the baked tile: 4 × 2,374 d)
export function makeRebarMaterial() {
  // periodic-profile rebar: two longitudinal ribs + crescent cross ribs, as a normal map
  const W = 64, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const hgt = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    let h = 0;
    const lon = Math.min(Math.abs(u - 0.25), Math.abs(u - 0.75));
    if (lon < 0.025) h = 1;
    const side = u < 0.5 ? 0 : 0.5;            // ribs on the two halves are offset
    const ph = ((v * 4 + side + (u % 0.5) * 0.35) % 1);
    const rib = Math.exp(-Math.pow((ph - 0.5) / 0.07, 2));
    const crescent = Math.sin(((u % 0.5) / 0.5) * Math.PI);
    h = Math.max(h, rib * crescent);
    hgt[y * W + x] = h;
  }
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hx = hgt[y * W + ((x + 1) % W)] - hgt[y * W + ((x - 1 + W) % W)];
    const hy = hgt[((y + 1) % H) * W + x] - hgt[((y - 1 + H) % H) * W + x];
    const nx = -hx * 2.2, ny = -hy * 2.2, nz = 1, l = Math.hypot(nx, ny, nz);
    const i = (y * W + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const nor = new THREE.CanvasTexture(c);
  nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
  nor.colorSpace = THREE.NoColorSpace;
  // mill-scale steel with patches of light rust
  const c2 = document.createElement('canvas'); c2.width = 64; c2.height = 256;
  const g2 = c2.getContext('2d');
  g2.fillStyle = '#4a4440'; g2.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 260; i++) {
    g2.fillStyle = Math.random() < 0.6 ? 'rgba(140,72,34,0.35)' : 'rgba(30,28,27,0.35)';
    g2.beginPath(); g2.ellipse(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 8, 2 + Math.random() * 14, 0, 0, 6.3); g2.fill();
  }
  const map = new THREE.CanvasTexture(c2);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: nor, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.62, metalness: 0.55 });
  // the real bar (the owner, 2026-11-28: «а арматуры нет разве качественной 3D-модели?»): its ribs, colour and roughness baked from the
  // CC BY model «REBAR reinforced concrete» (sinnervoncrawsz) onto the cylinder's grid — 4 periods of 3 ribs a tile (REBAR_TILE d long);
  // until it is in, the drawn one
  const tl = new THREE.TextureLoader(), T = (f, srgb) => new Promise((res) => tl.load(`assets/textures/rebar/${f}`, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; res(t); }, undefined, () => res(null)));
  Promise.all([T('col.jpg', true), T('nor.png'), T('rm.jpg'), T('h.png')]).then(([c, n, r, h]) => {
    if (!c || !n || !r || !h) return;
    m.userData.ribH = h;   // (the ribs' height, 0…1: the rust on the crests, the scale in the hollows, the jagged outline close up)
    // (mill scale and rust are not bright metal: the model's colour as it is (its own factor 0,59 made the bar near black, the ribs seen
    // only in the glints), metalness ×0,45 of its map, its roughness; the ribs a little deeper than the baked height — they read at a
    // distance as the bar's own)
    // (the realist, round 2: a bar on site is rusty brown in 1–3 weeks — patches 50–200 mm, more on its top, the dark scale left in the
    // hollows; rust and scale are not metal: metalness ×0,15, the rust ones 0 and rough 0,9 — the sky no longer glints lilac in it)
    m.map = c; m.normalMap = n; m.roughnessMap = r; m.metalnessMap = r; m.normalScale.set(2, 2); m.roughness = 1.15; m.metalness = 0.15;
    m.color.setRGB(1.3, 1.1, 0.88);
    m.userData.real = true; m.needsUpdate = true;
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRib;\nvarying vec3 vRW;\nvarying float vRUp;')
      .replace('#include <uv_vertex>', m.userData.real
        ? '#include <uv_vertex>\nvec2 ru = vec2(uv.x, uv.y * aRib);\nvMapUv = ru; vNormalMapUv = ru; vRoughnessMapUv = ru; vMetalnessMapUv = ru;\nvec4 rwp = vec4(position, 1.0); vec3 rwn = normal;\n#ifdef USE_INSTANCING\nrwp = instanceMatrix * rwp; rwn = mat3(instanceMatrix) * rwn;\n#endif\nvRW = (modelMatrix * rwp).xyz; vRUp = normalize(mat3(modelMatrix) * rwn).y;'
        : '#include <uv_vertex>\nvec2 ru = vec2(uv.x, uv.y * aRib * REBAR_K);\nvMapUv = vec2(uv.x, uv.y * aRib * REBAR_K * 0.05);\nvNormalMapUv = ru;')
      .replace('#include <common>', `#include <common>\n#define REBAR_K ${(REBAR_TILE / (0.75 * 4)).toFixed(4)}`);
  };
  // the rust: patches in world space (two octaves of value noise, ~0,1 and ~0,03 m), thicker on the bar's top; the hollows between the
  // ribs (dark in the baked colour) keep the scale
  const prevFS = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prevFS(sh, r);
    if (!m.userData.real) return;
    sh.uniforms.tRibH = { value: m.userData.ribH };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRW;
varying float vRUp;
float rHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rHash(i), rHash(i + vec3(1,0,0)), f.x), mix(rHash(i + vec3(0,1,0)), rHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rHash(i + vec3(0,0,1)), rHash(i + vec3(1,0,1)), f.x), mix(rHash(i + vec3(0,1,1)), rHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float rRust = 0.0;
uniform sampler2D tRibH;
float rH = 0.5;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 q = vRW * ${(MODEL_SCALE / 0.1).toFixed(3)};   // (a patch ~0,1 m)
    rH = texture2D(tRibH, vNormalMapUv).r;
    // (how far: the tile's length per pixel — far off the noise and the ribs blur into one light tone: the bar kept dark there)
    float far = smoothstep(0.15, 1.2, fwidth(vNormalMapUv.y));
    float n = 0.65 * rNoise(q) + 0.35 * rNoise(q * 3.3 + 7.1);
    float dark = 1.0 - smoothstep(0.08, 0.2, dot(diffuseColor.rgb, vec3(0.33)));
    // (patches sharper; more on the top and on the ribs' crests, the dark scale left in the hollows between them — the realist)
    rRust = smoothstep(0.44, 0.56, n + 0.18 * vRUp + 0.22 * smoothstep(0.55, 0.9, rH) - 0.15 * (1.0 - smoothstep(0.1, 0.3, rH))) * (1.0 - 0.6 * dark);
    rRust *= mix(1.0, 0.6, far);
    vec3 rustC = mix(vec3(0.20, 0.075, 0.035), vec3(0.30, 0.12, 0.045), rNoise(q * 9.0) * (1.0 - far));
    diffuseColor.rgb = mix(diffuseColor.rgb, rustC, rRust * 0.85) * mix(1.0, 0.72, far); }`)
      // (close up the outline jagged by the ribs: where the bar is seen edge-on, the hollows between the ribs are not there)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  { float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    if (rim > 0.86 && rH < 0.3 && fwidth(vNormalMapUv.y) < 0.025) discard; }`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - rRust;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(clamp(roughnessFactor, 0.6, 0.75), 0.9, rRust);');
  };
  m.customProgramCacheKey = () => 'tc-rebar' + (m.userData.real ? '-real3' : '');
  return m;
}

export function makeChairGeometry() {
  // plastic rebar chair «40», unit height (to the bar's underside), base radius ~0,81 (scaled to Ø 50 mm): a ring on the ground, four
  // tapering legs, a saddle with two lips across the bar (the bar along x, the lips at ±z) — the ground seen through it; ≤ 80 triangles
  const parts = [];
  const ring = new THREE.CylinderGeometry(0.8, 0.82, 0.08, 8, 1, true); ring.translate(0, 0.04, 0); parts.push(ring);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2, leg = new THREE.CylinderGeometry(0.1, 0.16, 0.9, 4, 1, true);
    const top = new THREE.Vector3(Math.cos(a) * 0.3, 0.9, Math.sin(a) * 0.3), bot = new THREE.Vector3(Math.cos(a) * 0.72, 0.05, Math.sin(a) * 0.72);
    const D = top.clone().sub(bot), L = D.length();
    leg.scale(1, L / 0.9, 1); leg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()));
    leg.translate((top.x + bot.x) / 2, (top.y + bot.y) / 2, (top.z + bot.z) / 2);
    parts.push(leg);
  }
  const seat = new THREE.BoxGeometry(0.9, 0.12, 0.7); seat.translate(0, 0.94, 0); parts.push(seat);
  for (const sz of [-1, 1]) { const lip = new THREE.BoxGeometry(0.5, 0.35, 0.1); lip.translate(0, 1.1, sz * 0.32); parts.push(lip); }
  const g = mergeGeometries(parts.map((q) => { q.deleteAttribute('uv'); return q.toNonIndexed(); }));
  g.scale(0.9, 1, 0.9);
  return g;
}

// A frog («лягушка»): a bar of the cage's diameter bent like a table — two feet lying along a bar of the bottom mesh,
// two legs, a bridge across the top mesh's lower bars, bends of ~2 d. In mm: feet 120, bridge 250, the legs splay
// 0,12 of the height. Its origin: the feet's underside (the top of the bottom mesh), x along the feet; H — from there
// to the bridge's top (the underside of the top mesh). uv: x around, y along (the rebar's ribs), aRib — tiles along.
export const FROG = { foot: 120, bridge: 250, splay: 0.12, bend: 2.5, inside: 50, minGap: 50 };
export const frogSpan = (H, d) => { const h = Math.max(d * 1.2, H - d); return MM(FROG.bridge) / 2 + h * FROG.splay + MM(FROG.foot) + d / 2; };
export function frogGeometry(H, d) {
  const r = d / 2, h = Math.max(d * 1.2, H - d), y0 = r, y1 = r + h;   // (centre line: the feet on, the bridge under)
  const w = MM(FROG.bridge) / 2, b = w + h * FROG.splay, f = b + MM(FROG.foot);
  const g = bentBar([[-f, y0], [-b, y0], [-w, y1], [w, y1], [b, y0], [f, y0]], d, d * FROG.bend);
  g.userData.span = f + r;
  return g;
}
// A U-bar («П-образный»): legs along x (inward), the upright at x = 0; its lower leg's axis at the origin, the upper `H` above
export function uBarGeometry(H, d, leg) {
  return bentBar([[leg, 0], [0, 0], [0, H], [leg, H]], d, d * FROG.bend);
}
// A bar bent through points (x, y) in its plane (z = 0), arcs of radius R on the centre line at the bends (2 d inside at 2,5 d — a
// mandrel of 4 d); rings only where they shape it: 8 on each arc, one at each end of a straight (≤ ~800 triangles for a frog); the
// ends cut flat (closed); uv: x round, y along by length (the ribs), aRib — tiles along (0 on the cut ends: no ribs there)
function bentBar(pts2, d, R) {
  const r = d / 2, pts = pts2.map(([x, y]) => new THREE.Vector2(x, y)), line = [pts[0]], ks = [];
  let leg = Infinity;
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1], P = pts[i], C = pts[i + 1];
    const u = A.clone().sub(P).normalize(), v = C.clone().sub(P).normalize(), th = Math.acos(Math.max(-1, Math.min(1, u.dot(v))));
    ks.push({ P, u, v, phi: Math.PI - th, k: R * Math.tan((Math.PI - th) / 2) });
  }
  for (let i = 0; i < ks.length - 1; i++) leg = Math.min(leg, pts[i + 1].distanceTo(pts[i + 2]) - ks[i].k - ks[i + 1].k);
  for (const { P, u, v, phi, k } of ks) {
    const p0 = P.clone().addScaledVector(u, k), p1 = P.clone().addScaledVector(v, k);
    const bis = u.clone().add(v).normalize(), c = P.clone().addScaledVector(bis, R / Math.cos(phi / 2));
    const a0 = Math.atan2(p0.y - c.y, p0.x - c.x), a1 = Math.atan2(p1.y - c.y, p1.x - c.x);
    let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    for (let j = 0; j <= 8; j++) { const t = a0 + da * j / 8; line.push(new THREE.Vector2(c.x + R * Math.cos(t), c.y + R * Math.sin(t))); }
  }
  line.push(pts[pts.length - 1]);
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + line[i].distanceTo(line[i - 1]));
  const L = cum[cum.length - 1], N = line.length - 1, curve = new THREE.Curve();
  // (t → the polyline's own vertices: the tube's rings fall on them)
  curve.getPoint = (t, out = new THREE.Vector3()) => {
    const x = Math.max(0, Math.min(N, t * N)), i = Math.min(N - 1, Math.floor(x)), k = x - i;
    return out.set(line[i].x + (line[i + 1].x - line[i].x) * k, line[i].y + (line[i + 1].y - line[i].y) * k, 0);
  };
  curve.getPointAt = curve.getPoint;
  const tube = new THREE.TubeGeometry(curve, N, r, 8, false);
  const uv = tube.attributes.uv, nu = uv.count, rib = new Float32Array(nu);
  for (let i = 0; i < nu; i++) { const a = uv.getX(i), c = uv.getY(i); uv.setXY(i, c, cum[Math.round(a * N)] / L); rib[i] = L / (d * REBAR_TILE); }
  tube.setAttribute('aRib', new THREE.Float32BufferAttribute(rib, 1));
  const cap = (P, T) => {
    const c = new THREE.CircleGeometry(r, 8);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(T.x, T.y, 0).normalize()));
    c.translate(P.x, P.y, 0);
    c.setAttribute('aRib', new THREE.Float32BufferAttribute(new Float32Array(c.attributes.position.count), 1));
    return c.toNonIndexed();
  };
  const g = mergeGeometries([tube.toNonIndexed(), cap(line[0], line[0].clone().sub(line[1])), cap(line[N], line[N].clone().sub(line[N - 1]))]);
  g.userData = { leg, R, span: 0, r, line: line.map((q) => [q.x, q.y]) };   // (its centre line, for tests)
  return g;
}

// Where a frog of a cage really stands: on the top of the bottom mesh, its feet along one of that mesh's upper bars,
// its bridge across one of the top mesh's lower bars and just under them — read from the cage's own bars (records
// of any generator and age agree with what is drawn). f = [x, y, z, yaw, h] as stored; falls back to it.
const _levels = new WeakMap();
function cageLevels(cage) {
  const bars = cage?.bars;
  if (!bars?.length) return null;
  let L = _levels.get(bars);
  if (L) return L;
  const map = new Map(), all = [];
  for (const b of bars) {
    const [ax, ay, az, bx, by, bz, d] = b;
    all.push([ax, az, bx, bz, Math.min(ay, by) - d / 2, Math.max(ay, by) + d / 2, d]);   // (in plan, its height span: what a frog must miss)
    if (Math.abs(ay - by) > MM(1)) continue;
    let dx = bx - ax, dz = bz - az; const len = Math.hypot(dx, dz);
    if (len < MM(150)) continue;
    dx /= len; dz /= len;
    if (dx < -1e-6 || (Math.abs(dx) < 1e-6 && dz < 0)) { dx = -dx; dz = -dz; }
    const k = Math.round(ay / MM(1)) + '|' + Math.round(Math.atan2(dz, dx) * 180 / Math.PI);
    let g = map.get(k);
    if (!g) map.set(k, (g = { y: ay, d: 0, dx, dz, off: [], runs: [] }));
    const of = -dz * ax + dx * az, s0 = dx * ax + dz * az, s1 = dx * bx + dz * bz;
    g.d = Math.max(g.d, d); g.off.push(of); g.runs.push([of, Math.min(s0, s1), Math.max(s0, s1)]);
  }
  L = [...map.values()];
  for (const g of L) { g.off.sort((a, b) => a - b); g.top = g.y + g.d / 2; g.bot = g.y - g.d / 2; }
  L.all = all;
  _levels.set(bars, L);
  return L;
}
// Tie wire — one gauge for all the tying: Ø 1,6 mm, annealed black. Geometry baked at its real size (model units, scale 1).
export const WIRE = { r: 0.8, tail: 20, pitch: 5 };   // mm: radius, tail length, one turn of the twist
// the tail of a hook-twisted tie: the two ends twisted round each other (half a pitch apart, axes 2 r apart) over 70 % of it, then
// two loose ends parting by 1–2 r; from `at` along `dir`
function wireTail(at, dir, len = MM(WIRE.tail), lean) {
  const r = MM(WIRE.r), D = dir.clone().normalize(), U = Math.abs(D.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const A = U.clone().cross(D).normalize(), Bv = D.clone().cross(A), turns = (0.7 * len) / MM(WIRE.pitch);
  const strand = (ph) => {
    const c = new THREE.Curve();
    c.getPoint = (t, out = new THREE.Vector3()) => {
      const tw = Math.min(t, 0.7), w = (tw / 0.7) * turns * 2 * Math.PI + ph, k = r * (1 + (t > 0.7 ? 1.5 * (t - 0.7) / 0.3 : 0));
      return out.copy(at).addScaledVector(D, len * t).addScaledVector(A, Math.cos(w) * k).addScaledVector(Bv, Math.sin(w) * k);
    };
    const g = new THREE.TubeGeometry(c, lean ? 12 : 24, r, lean ? 3 : 5, false);
    g.deleteAttribute('uv');
    return g.toNonIndexed();
  };
  return [strand(0), strand(Math.PI)];
}
// a foot tied to the bar beside it: the wire pulled tight round both — arcs round each, straight across over and under them (a
// «stadium»); circles [[across, up, r]…] in its own frame (x across from the bar to the foot, y up); its tail from the top, up
export function frogLoopGeometry(circles, part = 'near') {
  const obs = circles.map(([x, y, r]) => ({ p: [x, y, 0], dir: [0, 0, 1], r }));
  const pts = wirePath(obs, true), tp = topOf(pts);
  // ('near' — fine, with its tail; 'ring' — the plain loop for 1,5–4 m)
  const g = part === 'ring' ? pathTube(pts, 12, 3) : mergeGeometries([pathTube(pts, 32, 6), ...wireTail(new THREE.Vector3(tp[0], tp[1], 0), new THREE.Vector3(0.15, 1, 0))]);
  g.userData.wire = MM(WIRE.r);
  return g;
}
// the cage's tie at a crossing: a ring of radius R round it (in XY — laid flat by its matrix), its tail out between the bars and up
export function tieGeometry(R, part) {
  const ring = new THREE.TorusGeometry(R, MM(WIRE.r), part === 'ring' ? 3 : 6, part === 'ring' ? 8 : 24);
  ring.deleteAttribute('uv');
  const parts = part === 'tail' ? wireTail(new THREE.Vector3(R, 0, 0), new THREE.Vector3(0.45, 0, -0.9), undefined, true) : [ring.toNonIndexed()];
  const g = parts.length > 1 ? mergeGeometries(parts) : parts[0];
  g.userData.wire = MM(WIRE.r);
  return g;
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _zAx = new THREE.Vector3(0, 0, 1);
// the two bars a tie of a cage sits between (its y is where they touch): their directions in plan and radii — or null (not a mesh crossing)
const _cross = new WeakMap();
function crossOf(cage, t) {
  const L = cageLevels(cage);
  if (!L) return null;
  let M = _cross.get(L);
  if (!M) _cross.set(L, (M = new Map()));
  const k = Math.round(t[1] / MM(0.5));
  if (M.has(k)) return M.get(k);
  let out = null;
  for (const lo of L) {
    if (Math.abs(lo.top - t[1]) > MM(1.5)) continue;
    // (top: a mesh under this one — its ties' tails are laid along the bar, not up into the cover)
    for (const up of L) if (Math.abs(up.bot - t[1]) <= MM(1.5) && Math.abs(lo.dx * up.dx + lo.dz * up.dz) < 0.2) { out = { l: [lo.dx, lo.dz], u: [up.dx, up.dz], rl: lo.d / 2, ru: up.d / 2, top: L.some((g) => g.top < lo.bot - 2 * lo.d) }; break; }
    if (out) break;
  }
  M.set(k, out);
  return out;
}
// (a tail way of a loop's shape: worked out once a shape — the loop's path is 64 rays; every tie of that shape has the same ways)
const _tails = new Map();
function tailOf(key, lo, top, v) {
  const k = key + '|' + v;
  let T = _tails.get(k);
  if (!T) { if (_tails.size > 4000) _tails.clear(); T = tailLine(lo, top, v); _tails.set(k, T); }
  return T;
}
// The wire round bars in its own frame (x across in its plane, y up, the plane z = 0): obs — bars {p, dir, r} (lines) or feet {p, q, r}
// (segments), local. Each ray from the origin in the plane comes in from outside to where the wire would touch one (its centre line the
// wire's radius + 0,5 mm off); 'hull' — then pulled tight over the hollows (a loop round two parallel bars); else smoothed and pushed out.
function wirePath(obs, hull) {
  const c = MM(WIRE.r) + MM(0.5), P = new THREE.Vector3(), A = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Vector3();
  const clear = (x, y) => {
    P.set(x, y, 0);
    let w = 1e9;
    for (const o of obs) {
      A.set(...o.p);
      if (o.q) { Q.set(...o.q); const S = new THREE.Line3(A, Q), cp = S.closestPointToPoint(P, true, D); w = Math.min(w, P.distanceTo(cp) - o.r); }
      else { D.set(...o.dir); const v = P.clone().sub(A), tt = v.dot(D); w = Math.min(w, v.addScaledVector(D, -tt).length() - o.r); }
    }
    return w;
  };
  const N = 64, far = Math.max(...obs.map((o) => Math.hypot(o.p[0], o.p[1]) + o.r)) * 2 + 4 * c, st = MM(0.1);
  let pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    let r = far;
    while (r > 0 && clear(r * ca, r * sa) >= c) r -= st;
    pts.push([(r + st) * ca, (r + st) * sa]);
  }
  if (hull) {
    // (the convex hull, monotone chain; then back to N points evenly along it)
    const sp = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], hi = [];
    for (const q of sp) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of sp.reverse()) { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
    pts = lo.slice(0, -1).concat(hi.slice(0, -1));
  }
  return pts;
}
// a closed path → a tube of `seg` segments evenly along it; and its top (where the twist and tail are)
function pathTube(pts, seg, radial) {
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], b = pts[i % pts.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[cum.length - 1], c = new THREE.Curve();
  c.getPoint = (t, out = new THREE.Vector3()) => {
    const sL = (t % 1) * L; let i = 1; while (i < cum.length - 1 && cum[i] < sL) i++;
    const a = pts[i - 1], b = pts[i % pts.length], k = (sL - cum[i - 1]) / Math.max(1e-12, cum[i] - cum[i - 1]);
    return out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, 0);
  };
  c.getPointAt = c.getPoint;
  const g = new THREE.TubeGeometry(c, seg, MM(WIRE.r), radial, true);
  g.deleteAttribute('uv');
  return g.toNonIndexed();
}
const topOf = (pts) => pts.reduce((a, q) => (q[1] > a[1] ? q : a), pts[0]);
// a crossing's tie (obs[0] the lower bar, obs[1] the upper): 'ring' — the plain loop (12 × 3: 72 triangles, 1,5–4 m), 'near' — the fine
// one (32 × 6, within 1,5 m), 'tail' — the twist (one of 6 ways `v`: in a bottom mesh up from the top, 25–70° off upright, every way round,
// 15–25 mm; in a top mesh bent down from a leg into the cell, 30–60° below level — not up into the cover)
export const TAILS = [[10, 25, 15], [70, 40, 20], [130, 55, 25], [190, 70, 20], [250, 35, 15], [310, 60, 25]];
// a tail's start, direction and length in the tie's own frame (way v)
export function tailLine(obs, top, v, pts = wirePath(obs, true)) {
  const [az, tilt, len] = TAILS[v % TAILS.length];
  if (top) {
    const sg = v % 2 ? 1 : -1, leg = pts.reduce((a, q) => (sg * q[0] - Math.abs(q[1]) > sg * a[0] - Math.abs(a[1]) ? q : a), pts[0]), fi = (30 + v * 6) * Math.PI / 180;
    return { at: new THREE.Vector3(leg[0], leg[1], 0), dir: new THREE.Vector3(sg * Math.cos(fi), -Math.sin(fi), 0.25 * (v / 2.5 - 1)).normalize(), len: MM(len) };
  }
  const tp = topOf(pts), a = az * Math.PI / 180, t = tilt * Math.PI / 180;
  return { at: new THREE.Vector3(tp[0], tp[1], 0), dir: new THREE.Vector3(Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)), len: MM(len) };
}
export function crossLoopGeometry(obs, part, top, v = 0) {
  // (pulled tight: straight legs past the waist where the bars meet, arcs over the upper and under the lower — a «stadium»)
  const pts = wirePath(obs, true);
  let g;
  if (part === 'tail') { const T = tailLine(obs, top, v, pts); g = mergeGeometries(wireTail(T.at, T.dir, T.len, true)); }
  else g = part === 'near' ? pathTube(pts, 32, 6) : pathTube(pts, 12, 3);
  g.userData.wire = MM(WIRE.r);
  return g;
}
export function frogPose(cage, f) {
  const d = cage?.d || MM(12);
  const P = { x: f[0], y: f[1], z: f[2], yaw: f[3], H: f[4], d, ties: [] };
  const L = cageLevels(cage);
  if (!L) return P;
  let B = null;
  for (const g of L) if (Math.abs(g.top - f[1]) < 1.5 * d && (!B || Math.abs(g.top - f[1]) < Math.abs(B.top - f[1]))) B = g;
  if (!B) return P;
  let T = null;
  for (const g of L) {
    if (g.bot < B.top + 2 * d) continue;
    const perp = Math.abs(g.dx * B.dx + g.dz * B.dz) < 0.2;
    if (!T || g.bot < T.bot - MM(1) || (Math.abs(g.bot - T.bot) <= MM(1) && perp)) T = g;
  }
  // the row under B (the bottom mesh's lower bars, across it): the feet lie on it, beside a bar of B
  let U = null;
  for (const g of L) if (Math.abs(g.top - B.bot) < MM(1.5) && Math.abs(g.dx * B.dx + g.dz * B.dz) < 0.2) U = g;
  const near = (arr, v) => { let best = null; for (const a of arr) if (best == null || Math.abs(a - v) < Math.abs(best - v)) best = a; return best; };
  const gap = (arr) => (arr.length > 1 ? (arr[arr.length - 1] - arr[0]) / (arr.length - 1) : MM(200));
  const nx = -B.dz, nz = B.dx;
  let o = nx * P.x + nz * P.z, sAlong = B.dx * P.x + B.dz * P.z;
  const ob = near(B.off, o);
  if (ob == null || Math.abs(ob - o) > 0.6 * gap(B.off)) return P;
  // (beside the bar, touching it: the side the frog was put on)
  const omin = Math.min(...B.off), omax = Math.max(...B.off);
  const side = ob <= omin + MM(1) ? 1 : ob >= omax - MM(1) ? -1 : o >= ob ? 1 : -1, base = U ? U.top : B.top, top = T ? T.bot : f[1] + f[4];
  P.H = top - base; P.y = base; P.yaw = Math.atan2(-B.dz, B.dx);
  // (the bottom mesh is tied before the frogs: the foot lies beside the bar with the crossing's wire between — 1,6 + 0,5 mm off it)
  const FOOT_GAP = MM(2.1), cat = U ? ob + side * (B.d / 2 + d / 2 + FOOT_GAP) : ob;   // (no row under: on top of the bar, as before)
  // too close for a frog (< 50 mm between the mats): a tall plastic support standing on the base, under a top bar
  const thin = P.H < MM(FROG.minGap);
  // along the bar: the bridge under a top bar, the feet ≥ 50 mm inside the bar's ends (the bar's run there)
  const E = frogSpan(P.H, d) + MM(FROG.inside);
  const run = B.runs.filter((q) => Math.abs(q[0] - ob) < MM(1) && q[1] <= sAlong + MM(1) && q[2] >= sAlong - MM(1))[0] || B.runs.filter((q) => Math.abs(q[0] - ob) < MM(1)).sort((a, b) => Math.min(Math.abs(a[1] - sAlong), Math.abs(a[2] - sAlong)) - Math.min(Math.abs(b[1] - sAlong), Math.abs(b[2] - sAlong)))[0];
  if (!run) return null;
  const lo = run[1] + (thin ? MM(FROG.inside) : E), hi = run[2] - (thin ? MM(FROG.inside) : E);
  if (lo > hi) return null;
  let cand = [Math.max(lo, Math.min(hi, sAlong))];
  if (T && Math.abs(T.dx * B.dx + T.dz * B.dz) < 0.2) {
    // (T's offsets measure along B's direction, with a sign)
    const sg = -T.dz * B.dx + T.dx * B.dz;
    cand = [...new Set(T.off.map((t) => t * sg))].filter((t) => t >= lo - 1e-9 && t <= hi + 1e-9);
  }
  // (nothing else in its way: the walls' starters and their feet, other bars between the mats — the next top bar along if so)
  const half = thin ? 0 : frogSpan(P.H, d), y0w = base + MM(1), y1w = top - MM(1), clash = (sc) => {
    for (const q of L.all) {
      if (q[5] <= y0w || q[4] >= y1w) continue;
      const lv = Math.abs(q[4] + q[6] / 2 - B.y) < MM(1) || (U && Math.abs(q[4] + q[6] / 2 - U.y) < MM(1)) || (T && Math.abs(q[4] + q[6] / 2 - T.y) < MM(1));
      if (lv && Math.abs(q[5] - q[4] - q[6]) < MM(1)) continue;   // (the mats' own bars: B, the row under, the top one)
      for (let k = 0; k <= 16; k++) {
        const t = sc - half + 2 * half * k / 16, px = nx * cat + B.dx * t, pz = nz * cat + B.dz * t;
        const ex = q[2] - q[0], ez = q[3] - q[1], l2 = ex * ex + ez * ez, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - q[0]) * ex + (pz - q[1]) * ez) / l2)) : 0;
        if (Math.hypot(px - q[0] - ex * u, pz - q[1] - ez * u) < (d + q[6]) / 2 + MM(2)) return true;
      }
    }
    return false;
  };
  cand = cand.filter((c) => !clash(c));
  if (!cand.length) return null;
  const sNew = near(cand, sAlong);
  P.x = nx * cat + B.dx * sNew; P.z = nz * cat + B.dz * sNew;
  if (thin) {
    // (between two bars of the bottom mesh's top row, on its row under, up to the top bar)
    const g = base, cx = nx * (ob + side * gap(B.off) / 2) + B.dx * sNew, cz = nz * (ob + side * gap(B.off) / 2) + B.dz * sNew;
    P.chair = [cx, g, cz, top - g];
    return P;
  }
  // the wire: the middle of each foot to its bar, the bridge to the top bar
  const sp = frogSpan(P.H, d) - d / 2, fm = (sp + MM(FROG.bridge) / 2 + (P.H - d) * FROG.splay) / 2, yF = base + d / 2, ox = nx * (ob + side * (B.d + d) / 4), oz = nz * (ob + side * (B.d + d) / 4);
  // (the feet's centre lines in plan, for the cage's own wire under them)
  const fa = MM(FROG.bridge) / 2 + (P.H - d) * FROG.splay, fx = nx * cat, fz = nz * cat;
  // (each foot's loop: where along the foot it is farthest from the cross bars it lies on — not round one of them)
  const uAt = U ? U.off.map((t) => t * (-U.dz * B.dx + U.dx * B.dz)) : [];
  for (const k of [-1, 1]) {
    let best = fm, bd = -1;
    for (let j = 0; j <= 12; j++) {
      const t = fa + d * (FROG.bend + 1) + (sp - fa - d * (FROG.bend + 2.5)) * j / 12,   // (on the foot's straight: past the bend's arc)
            at = sNew + k * t, dd = uAt.length ? Math.min(...uAt.map((u) => Math.abs(u - at))) : 1;
      if (dd > bd + 1e-9) { bd = dd; best = t; }
    }
    // (round both bars, whatever their sizes: in the frame of the bar — across to the foot, up — the wire pulled tight round both)
    const lx = nx * ob + B.dx * (sNew + k * best), lz = nz * ob + B.dz * (sNew + k * best);
    P.ties.push([lx, B.y, lz, [nx * side, nz * side], 'loop', [[0, 0, B.d / 2], [(B.d + d) / 2 + FOOT_GAP, yF - B.y, d / 2]]]);
  }
  P.feet = [-1, 1].map((k) => [fx + B.dx * (sNew + k * fa), fz + B.dz * (sNew + k * fa), fx + B.dx * (sNew + k * sp), fz + B.dz * (sNew + k * sp), yF, d]);
  // (the bridge's tie: the bridge crossing the top bar — under it — tied round both)
  P.ties.push(T ? [P.x, top, P.z, P.yaw, 'cross', [B.dx, B.dz], [T.dx, T.dz], d / 2, T.d / 2] : [P.x, top, P.z, P.yaw]);
  return P;
}

function makeStarGeometry() {
  // wheel spacer, unit outer radius, in the XY plane (the bar runs along Z through its
  // hub): a toothed rim, spokes, a hub with the clip slot; 4 % thick
  const sh = new THREE.Shape(), teeth = 14;
  for (let i = 0; i < teeth * 2; i++) {
    const a = i / (teeth * 2) * Math.PI * 2, r = i % 2 ? 0.86 : 1.0;
    if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  sh.closePath();
  // windows between the spokes, and the hole for the bar
  const win = 6;
  for (let i = 0; i < win; i++) {
    const a0 = (i + 0.12) / win * Math.PI * 2, a1 = (i + 0.88) / win * Math.PI * 2, h = new THREE.Path();
    h.absarc(0, 0, 0.74, a0, a1, false);
    h.absarc(0, 0, 0.36, a1, a0, true);
    h.closePath();
    sh.holes.push(h);
  }
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.19, 0, Math.PI * 2, true); sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -0.04);
  return g;
}
