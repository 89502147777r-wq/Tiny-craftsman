import * as THREE from 'three';
import { MAT, MODEL_SCALE, TRAY } from '../config.js';
import { contains, bbox, gradeY, offsetPolyline } from './outlines.js';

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
    this.max = { rods: 6000, chairs: 1500, frogs: 600, ties: 6000, stars: 600 };
    const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    rodGeo.translate(0, 0.5, 0);
    rodGeo.setAttribute('aRib', new THREE.InstancedBufferAttribute(new Float32Array(this.max.rods), 1));
    this.rods = new THREE.InstancedMesh(rodGeo, makeRebarMaterial(), this.max.rods);
    this.chairs = new THREE.InstancedMesh(makeChairGeometry(), new THREE.MeshStandardMaterial({ color: 0x505457, roughness: 0.55 }), this.max.chairs);
    // frogs: bent bars of the cage's own size (one instanced mesh per height and diameter), the rebar's material
    this.frogs = new THREE.Group(); this.frogs.name = 'frogs';
    this._frogMat = makeRebarMaterial(); this._frogSets = new Map();
    this.ties = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.28, 3, 6), new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.45, metalness: 0.7 }), this.max.ties);
    // plastic wheel spacers («звёздочки») clipped on the bars: dark grey plastic
    this.stars = new THREE.InstancedMesh(makeStarGeometry(), new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.5 }), this.max.stars);
    // (the bars' own shadows: thin lines nobody sees — and the whole cage drawn again into the sun's
    // map for them; the small things — wire ties, chairs, spacers — only near the camera: lod())
    this.group.add(this.frogs);
    for (const m of [this.rods, this.chairs, this.ties, this.stars]) {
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

  lod(dist) { const near = dist < 0.9; this.ties.visible = near; this.stars.visible = near; this.chairs.visible = dist < 1.6; this.frogs.visible = dist < 1.6; }
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const recs = this.objects.all().filter((r) => this._types.has(r.type));
    this._known = new Set(recs.map((r) => r.id));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    const aRib = this.rods.geometry.attributes.aRib;
    const o = (this.owner = { rods: [], chairs: [], frogs: [], ties: [], stars: [] });
    let nr = 0, nc = 0, nf = 0, nt = 0, ns = 0;
    const fl = [];   // (frogs: their poses, drawn at the end by size)
    const frog = (cage, f, id) => { if (nf++ < this.max.frogs) fl.push([frogPose(cage, f), id]); };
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
        let kf = 0;
        for (const f of r.frogs) {
          if (nf >= this.max.frogs || kf++ >= nF) break;
          frog(r, f, r.id);
        }
        let ks = 0;
        for (const st of r.stars || []) {
          // [x, y, z, yaw of the bar, radius]: the wheel stands across the bar
          if (ns >= this.max.stars || ks++ >= nS) break;
          p.set(st[0], st[1], st[2]); q.setFromEuler(e.set(0, st[3] + Math.PI / 2, 0)); s.set(st[4], st[4], st[4]);
          this.stars.setMatrixAt(ns, m.compose(p, q, s));
          o.stars[ns++] = r.id;
        }
        if (r.tied) {
          let kt = 0;
          for (const t of r.ties) {
            if (nt >= this.max.ties || kt++ >= nT) break;
            p.set(t[0], t[1], t[2]); q.setFromEuler(e.set(Math.PI / 2, 0, t[4] || 0.785)); s.setScalar(t[3] || MM(7));
            this.ties.setMatrixAt(nt, m.compose(p, q, s));
            o.ties[nt++] = r.id;
          }
        }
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
      for (const f of this.live.frogs || []) {
        if (nf >= this.max.frogs) break;
        frog(this.live.frogCage, f, null);
      }
    }
    for (const im of this._frogSets.values()) im.count = 0;
    for (const [P, id] of fl) {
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
    this.rods.count = nr; this.chairs.count = nc; this.ties.count = nt; this.stars.count = ns;
    for (const im of [this.rods, this.chairs, this.ties, this.stars]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    aRib.needsUpdate = true;
  }

  ownerOf(hit) {
    for (const k of ['rods', 'chairs', 'ties', 'stars']) if (hit.object === this[k]) return this.owner[k][hit.instanceId];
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
  const yb = floor + cover;                 // centre line of the lowest bars
  // always two layers (bottom and top mesh), held apart by the frogs
  const yt = Math.max(yb + 5 * d, top - cover - d);
  const twoLayers = true;
  const bars = [], chairs = [], frogs = [], ties = [];
  const xs = spread(x0, x1, step), zs = spread(z0, z1, step);
  const layer = (y) => {
    for (const z of zs) bars.push([x0, y, z, x1, y, z, d]);            // lower bars run along X
    for (const x of xs) bars.push([x, y + d, z0, x, y + d, z1, d]);    // upper bars along Z, resting on them
    xs.forEach((x, i) => zs.forEach((z, j) => ties.push([x, y + d * 0.5, z, d * 0.9, (i + j) % 2 ? 0.785 : -0.785])));
  };
  layer(yb);
  if (twoLayers) layer(yt - d);
  // plastic chairs under the bottom layer (every second crossing), frogs between layers
  xs.forEach((x, i) => zs.forEach((z, j) => {
    if ((i + j) % 2 === 0) {
      const g = terrain.inside(x, z) ? terrain.heightAt(x, z) : floor;
      chairs.push([x, g, z, chairH(yb - d / 2 - g)]);
    }
    // frogs («лягушки»), each tied to both layers: every 3rd crossing, chequered (~0,6 m)
    if (twoLayers && i % 3 === 1 && (j + (Math.floor(i / 3) % 2) * 1) % 3 === 1) frogs.push([x + step * 0.25, yb + d * 1.5, z, (i % 2) * Math.PI / 2, yt - yb - 3 * d]);
  }));
  return { type: 'cage', outlineId: o.id, bars, chairs, frogs, ties, tied: false, d, step };
}

// Strip-foundation cage along a trench: 2 + 2 longitudinal bars and stirrups.
export function cageForTrench(o, terrain, st) {
  const d = MM(st.rebarD), ds = MM(8), step = MM(st.rebarStep * 1.5), cover = MM(st.cover);
  const half = o.width / 2 - cover;
  const bb = bbox(o);
  const floor = groundMax(terrain, bb, (x, z) => contains(o, x, z));
  const top = TRAY.soil + MM(st.slab) * 0.5;  // a low plinth above ground
  const yb = floor + cover, yt = Math.max(yb + 4 * d, top - cover);
  const bars = [], chairs = [], frogs = [], ties = [];
  const L = offsetPolyline(o.pts, half - ds), R = offsetPolyline(o.pts, -(half - ds));
  for (const side of [L, R]) for (const y of [yb + ds, yt - ds]) {
    for (let i = 0; i < side.length - 1; i++) bars.push([side[i][0], y, side[i][1], side[i + 1][0], y, side[i + 1][1], d]);
  }
  // stirrups (хомуты) along each segment
  for (let i = 0; i < o.pts.length - 1; i++) {
    const [ax, az] = o.pts[i], [bx, bz] = o.pts[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    for (let t = step / 2; t < len; t += step) {
      const cx = ax + dx / len * t, cz = az + dz / len * t;
      const p1 = [cx + nx * half, cz + nz * half], p2 = [cx - nx * half, cz - nz * half];
      bars.push([p1[0], yb, p1[1], p2[0], yb, p2[1], ds]);
      bars.push([p1[0], yt, p1[1], p2[0], yt, p2[1], ds]);
      bars.push([p1[0], yb, p1[1], p1[0], yt, p1[1], ds]);
      bars.push([p2[0], yb, p2[1], p2[0], yt, p2[1], ds]);
      for (const pp of [p1, p2]) for (const y of [yb + ds, yt - ds]) ties.push([pp[0] - nx * ds * (pp === p1 ? 1 : -1), y, pp[1] - nz * ds * (pp === p1 ? 1 : -1), d * 0.9, 0.785]);
      const g = terrain.inside(cx, cz) ? terrain.heightAt(cx, cz) : floor;
      chairs.push([cx + nx * half * 0.6, g, cz + nz * half * 0.6, chairH(yb - g)]);
      chairs.push([cx - nx * half * 0.6, g, cz - nz * half * 0.6, chairH(yb - g)]);
    }
  }
  return { type: 'cage', outlineId: o.id, bars, chairs, frogs, ties, tied: false, d, step };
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
  // plastic rebar chair, unit height: a ribbed frustum with a saddle on top
  const pts = [new THREE.Vector2(0.0, 0), new THREE.Vector2(0.9, 0), new THREE.Vector2(0.75, 0.08), new THREE.Vector2(0.45, 0.85), new THREE.Vector2(0.55, 1.0), new THREE.Vector2(0.0, 1.0)];
  const g = new THREE.LatheGeometry(pts, 8);
  g.scale(0.9, 1, 0.9);
  return g;
}

// A frog («лягушка»): a bar of the cage's diameter bent like a table — two feet lying along a bar of the bottom mesh,
// two legs, a bridge across the top mesh's lower bars, bends of ~2 d. In mm: feet 120, bridge 250, the legs splay
// 0,12 of the height. Its origin: the feet's underside (the top of the bottom mesh), x along the feet; H — from there
// to the bridge's top (the underside of the top mesh). uv: x around, y along (the rebar's ribs), aRib — tiles along.
export const FROG = { foot: 120, bridge: 250, splay: 0.12, bend: 2 };
export function frogGeometry(H, d) {
  const r = d / 2, h = Math.max(d * 1.2, H - d), y0 = r, y1 = r + h;   // (centre line: the feet on top, the bridge under)
  const w = MM(FROG.bridge) / 2, b = w + h * FROG.splay, f = b + MM(FROG.foot);
  const pts = [[-f, y0], [-b, y0], [-w, y1], [w, y1], [b, y0], [f, y0]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  const path = new THREE.CurvePath(), R = d * FROG.bend;
  let cur = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1], P = pts[i], C = pts[i + 1];
    const u = A.clone().sub(P), v = C.clone().sub(P), k = Math.min(R, u.length() * 0.45, v.length() * 0.45);
    const p0 = P.clone().add(u.normalize().multiplyScalar(k)), p1 = P.clone().add(v.normalize().multiplyScalar(k));
    path.add(new THREE.LineCurve3(cur, p0)); path.add(new THREE.QuadraticBezierCurve3(p0, P.clone(), p1)); cur = p1;
  }
  path.add(new THREE.LineCurve3(cur, pts[pts.length - 1]));
  const L = path.getLength(), g = new THREE.TubeGeometry(path, 96, r, 8, false);
  const uv = g.attributes.uv, n = uv.count, rib = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = uv.getX(i), c = uv.getY(i); uv.setXY(i, c, a); rib[i] = L / (d * REBAR_TILE); }
  g.setAttribute('aRib', new THREE.Float32BufferAttribute(rib, 1));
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
  const map = new Map();
  for (const b of bars) {
    const [ax, ay, az, bx, by, bz, d] = b;
    if (Math.abs(ay - by) > MM(1)) continue;
    let dx = bx - ax, dz = bz - az; const len = Math.hypot(dx, dz);
    if (len < MM(150)) continue;
    dx /= len; dz /= len;
    if (dx < -1e-6 || (Math.abs(dx) < 1e-6 && dz < 0)) { dx = -dx; dz = -dz; }
    const k = Math.round(ay / MM(1)) + '|' + Math.round(Math.atan2(dz, dx) * 180 / Math.PI);
    let g = map.get(k);
    if (!g) map.set(k, (g = { y: ay, d: 0, dx, dz, off: [] }));
    g.d = Math.max(g.d, d); g.off.push(-dz * ax + dx * az);
  }
  L = [...map.values()];
  for (const g of L) { g.off.sort((a, b) => a - b); g.top = g.y + g.d / 2; g.bot = g.y - g.d / 2; }
  _levels.set(bars, L);
  return L;
}
export function frogPose(cage, f) {
  const d = cage?.d || MM(12);
  const P = { x: f[0], y: f[1], z: f[2], yaw: f[3], H: f[4], d };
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
  const near = (arr, v) => { let best = null; for (const a of arr) if (best == null || Math.abs(a - v) < Math.abs(best - v)) best = a; return best; };
  const gap = (arr) => (arr.length > 1 ? (arr[arr.length - 1] - arr[0]) / (arr.length - 1) : MM(200));
  // across the feet: onto the nearest bar of the bottom mesh's top layer
  const nx = -B.dz, nz = B.dx, o = nx * P.x + nz * P.z, ob = near(B.off, o);
  if (ob != null && Math.abs(ob - o) <= 0.6 * gap(B.off)) { P.x += nx * (ob - o); P.z += nz * (ob - o); }
  P.yaw = Math.atan2(-B.dz, B.dx);   // (local x → along that bar)
  P.y = B.top;
  P.H = (T ? T.bot : f[1] + f[4]) - B.top;
  if (T && Math.abs(T.dx * B.dx + T.dz * B.dz) < 0.2) {   // along the feet: the bridge centred under a top bar
    const mx = -T.dz, mz = T.dx, t = mx * P.x + mz * P.z, tb = near(T.off, t);
    if (tb != null && Math.abs(tb - t) <= 0.6 * gap(T.off)) { P.x += mx * (tb - t); P.z += mz * (tb - t); }
  }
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
