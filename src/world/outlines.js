import * as THREE from 'three';
import { TRAY, K, KT, MODEL_SCALE } from '../config.js';
// (the owner: on a site the corner is where two strings cross — the stakes stand on the lines' extensions, a metre or two
// beyond the corners, so digging does not take them and the string down with it)
const BEYOND = 1.5 / MODEL_SCALE;

// ---- geometry ------------------------------------------------------------------------
// Outline records (type 'outline'):
//   { kind: 'rect',   x0, z0, x1, z1, depth }            – a pit
//   { kind: 'trench', pts: [[x, z], …], width, depth, more: [pts, …] }   – a strip-foundation trench; more — the strips that
//     join it (under the bearing walls inside, 440): one foundation, no board and no cut where they meet
// depth is in model millimetres below natural ground.

export function gradeY(o) { return TRAY.soil - o.depth / 1000; }

// all the lines of a trench: its own and those that join it
export const linesOf = (o) => (o.more?.length ? [o.pts, ...o.more] : [o.pts]);
const loops = new WeakMap(), loopOf = (o, pts) => { const c = loops.get(pts); if (c?.w === o.width) return c.loop; const loop = polygon(alone(o, pts), 0); loops.set(pts, { w: o.width, loop }); return loop; };
const alone = (o, pts) => ({ kind: 'trench', pts, width: o.width, depth: o.depth });

export function contains(o, x, z) {
  if (o.kind === 'rect') return x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1;
  // (its outer corners square, as its strings, its boards and its concrete are — by the distance alone they were rounded off, 440)
  for (const pts of linesOf(o)) { const d = distToPolyline(pts, x, z); if (d <= o.width / 2 || (pts.length > 2 && d <= o.width * 0.75 && pointInPolygon(loopOf(o, pts), x, z))) return true; }
  return false;
}

export function bbox(o, pad = 0) {
  if (o.kind === 'rect') return { x0: o.x0 - pad, z0: o.z0 - pad, x1: o.x1 + pad, z1: o.z1 + pad };
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of linesOf(o).flat()) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const r = o.width / 2 + pad;
  return { x0: x0 - r, z0: z0 - r, x1: x1 + r, z1: z1 + r };
}

export function distToPolyline(pts, x, z) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

// Offset an open polyline sideways (+ = left of travel) with mitred joints.
// a trench drawn round back to its start (its last point on its first): a ring — its ends join as a corner (361)
export const isClosed = (o) => o?.kind === 'trench' && o.pts?.length > 3 && Math.hypot(o.pts[0][0] - o.pts.at(-1)[0], o.pts[0][1] - o.pts.at(-1)[1]) < 1e-6;
export function offsetPolyline(pts, d) {
  const out = [];
  const n = pts.length;
  const ring = n > 3 && Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) < 1e-6;
  const segN = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dx, dz) || 1e-9;
    segN.push([-dz / l, dx / l]);
  }
  for (let i = 0; i < n; i++) {
    let nx, nz, k = 1;
    if (i === 0 && !ring) [nx, nz] = segN[0];
    else if (i === n - 1 && !ring) [nx, nz] = segN[n - 2];
    else {
      const a = segN[i === 0 ? n - 2 : i - 1], b = segN[i === n - 1 ? 0 : i];
      nx = a[0] + b[0]; nz = a[1] + b[1];
      const l = Math.hypot(nx, nz) || 1e-9;
      nx /= l; nz /= l;
      k = 1 / Math.max(0.25, nx * a[0] + nz * a[1]);
    }
    out.push([pts[i][0] + nx * d * k, pts[i][1] + nz * d * k]);
  }
  return out;
}

// Closed boundary loop of an outline, pushed outwards by `off` (counter-clockwise
// when seen from above, i.e. outward normal is to the right of travel).
export function polygon(o, off = 0) {
  if (o.kind === 'rect') {
    return [[o.x0 - off, o.z0 - off], [o.x0 - off, o.z1 + off], [o.x1 + off, o.z1 + off], [o.x1 + off, o.z0 - off]];
  }
  const h = o.width / 2 + off;
  const left = offsetPolyline(o.pts, h), right = offsetPolyline(o.pts, -h);
  // extend the ends by `off` so stakes sit beyond the trench ends
  if (off > 0 && !isClosed(o)) {
    const ext = (p, q) => { const dx = p[0] - q[0], dz = p[1] - q[1], l = Math.hypot(dx, dz) || 1; return [p[0] + dx / l * off, p[1] + dz / l * off]; };
    const n = o.pts.length;
    left[0] = ext(left[0], left[1]); right[0] = ext(right[0], right[1]);
    left[n - 1] = ext(left[n - 1], left[n - 2]); right[n - 1] = ext(right[n - 1], right[n - 2]);
  }
  const loop = [...right, ...left.reverse()], out = signedArea(loop) < 0 ? loop.reverse() : loop;
  // (a ring: one loop round its outside and back round its inside — the two cuts across it where they meet are no edge of it: no
  // string, no board there)
  if (isClosed(o)) out.slit = slits(out);
  return out;
}
// the loop's segments that run back over another one (a ring's cut across)
function slits(loop) {
  const n = loop.length, same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6, out = new Set();
  for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n]; for (let j = 0; j < n; j++) if (j !== i && same(loop[j], b) && same(loop[(j + 1) % n], a)) { out.add(i); out.add(j); } }
  return out;
}

function signedArea(loop) {
  let a = 0;
  for (let i = 0; i < loop.length; i++) { const [x0, z0] = loop[i], [x1, z1] = loop[(i + 1) % loop.length]; a += x0 * z1 - x1 * z0; }
  return a / 2;
}

// Boundary edges with their outward normals (used by formwork).
export function edges(o, off = 0) {
  if (o.more?.length) {
    // (each line's own edges, less what lies in another one's strip)
    const L = linesOf(o).map((pts) => alone(o, pts)), P = L.map((q) => polygon(q, off)), out = [];
    L.forEach((q, i) => { for (const e of edges(q, off)) {
      const cut = [0, 1], dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz);
      P.forEach((loop, j) => { if (j !== i) loop.forEach(([ax, az], k) => { const [bx, bz] = loop[(k + 1) % loop.length], ex = bx - ax, ez = bz - az, D = dx * ez - dz * ex; if (Math.abs(D) < 1e-12) return; const u = ((ax - e.a[0]) * ez - (az - e.a[1]) * ex) / D, v = ((ax - e.a[0]) * dz - (az - e.a[1]) * dx) / D; if (u > 0 && u < 1 && v > -1e-6 && v < 1 + 1e-6) cut.push(u); }); });
      cut.sort((a, b) => a - b); let from = null; const at = (u) => [e.a[0] + dx * u, e.a[1] + dz * u];
      for (let k = 1; k < cut.length; k++) {
        const free = (cut[k] - cut[k - 1]) * l > 1e-5 && !P.some((loop, j) => j !== i && pointInPolygon(loop, ...at((cut[k] + cut[k - 1]) / 2)));
        if (free && from == null) from = cut[k - 1];
        if (from != null && (!free || k === cut.length - 1)) { const to = free ? cut[k] : cut[k - 1]; if ((to - from) * l > 1e-4) out.push({ a: at(from), b: at(to), n: e.n }); from = null; }
      }
    } });
    return out;
  }
  const loop = polygon(o, off);
  const out = [];
  for (let i = 0; i < loop.length; i++) {
    if (loop.slit?.has(i)) continue;
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 1e-4) continue;
    let n = [dz / l, -dx / l];
    const mx = (a[0] + b[0]) / 2 + n[0] * 0.0005, mz = (a[1] + b[1]) / 2 + n[1] * 0.0005;
    if (pointInPolygon(loop, mx, mz)) n = [-n[0], -n[1]];
    out.push({ a, b, n });
  }
  return out;
}

// a trench brought to another one's side (or across it): joined to it as one foundation → the host's new `more`, or null when they do not
// meet. An end within the host's strip (or `reach` short of it) goes on to the middle of it, straight on along itself
export function joinOn(host, pts, reach = 0) {
  if (host?.kind !== 'trench' || pts.length < 2) return null; let met = false; const P = pts.map((p) => p.slice()), L = linesOf(host), w = host.width / 2;
  for (const [i, j] of [[0, 1], [P.length - 1, P.length - 2]]) {
    const e = P[i], q = P[j], l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, ux = (e[0] - q[0]) / l, uz = (e[1] - q[1]) / l; let best = null, bd = Infinity;
    for (const line of L) for (let k = 1; k < line.length; k++) { const [ax, az] = line[k - 1], [bx, bz] = line[k], ex = bx - ax, ez = bz - az, D = ux * ez - uz * ex; if (Math.abs(D) < 0.3 * Math.hypot(ex, ez)) continue; const s = ((ax - e[0]) * ez - (az - e[1]) * ex) / D, v = ((ax - e[0]) * uz - (az - e[1]) * ux) / D; if (v < -1e-6 || v > 1 + 1e-6 || Math.abs(s) > w + reach || s < -l * 0.5) continue; if (Math.abs(s) < bd) { bd = Math.abs(s); best = s; } }
    if (best != null) { P[i] = [e[0] + ux * best, e[1] + uz * best]; met = true; }
  }
  // (right across it, its ends past both sides)
  if (!met) for (const line of L) for (let k = 1; k < line.length && !met; k++) for (let m = 1; m < P.length && !met; m++) { const [a, b, c, d] = [line[k - 1], line[k], P[m - 1], P[m]], o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); met = o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; }
  return met ? [...(host.more || []), P] : null;
}

export function pointInPolygon(loop, x, z) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, zi] = loop[i], [xj, zj] = loop[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Points the user can drag in the marking tool.
export function handles(o) {
  if (o.kind === 'rect') return [[o.x0, o.z0], [o.x1, o.z0], [o.x1, o.z1], [o.x0, o.z1]];
  return o.pts.map((p) => [p[0], p[1]]);
}

export function moveHandle(o, i, x, z, min = 0.02) {
  if (o.kind === 'rect') {
    const r = { x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1 };
    if (i === 0 || i === 3) r.x0 = Math.min(x, r.x1 - min); else r.x1 = Math.max(x, r.x0 + min);
    if (i === 0 || i === 1) r.z0 = Math.min(z, r.z1 - min); else r.z1 = Math.max(z, r.z0 + min);
    return r;
  }
  const pts = o.pts.map((p) => [p[0], p[1]]), ring = isClosed(o);
  pts[i] = [x, z];
  // (a ring's first and last point are one corner: they go together)
  if (ring && (i === 0 || i === pts.length - 1)) { pts[0] = [x, z]; pts[pts.length - 1] = [x, z]; }
  if (!o.more?.length) return { pts };
  // (the strips that join it: each end stays where it was along the side it ends on)
  const more = o.more.map((line) => line.map((p, k) => { if (k && k < line.length - 1) return p; for (let q = 1; q < o.pts.length; q++) { const [a, b] = [o.pts[q - 1], o.pts[q]], dx = b[0] - a[0], dz = b[1] - a[1], u = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1); if (u > -1e-6 && u < 1 + 1e-6 && Math.hypot(a[0] + dx * u - p[0], a[1] + dz * u - p[1]) < 1e-5) return [pts[q - 1][0] + (pts[q][0] - pts[q - 1][0]) * u, pts[q - 1][1] + (pts[q][1] - pts[q - 1][1]) * u]; } return p; }));
  return { pts, more };
}

export function sizeText(o, scale) {
  if (o.kind === 'rect') {
    const w = (o.x1 - o.x0) * 1000, d = (o.z1 - o.z0) * 1000;
    return `${w.toFixed(0)} × ${d.toFixed(0)} мм · ${(w * scale / 1000).toFixed(2)} × ${(d * scale / 1000).toFixed(2)} м`;
  }
  let L = 0;
  for (const pts of linesOf(o)) for (let i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return `траншея ${(L * scale).toFixed(2)} м × ${(o.width * scale * 100).toFixed(0)} см`;
}

// ---- view ------------------------------------------------------------------------------
// Stakes + string line around every outline, drag handles in the marking
// tool, and a mask texture the terrain shader reads: R = chalk line,
// G = inside an outline, B = design depth (0..250 mm).
export class OutlineView {
  constructor(terrain, objects) {
    this.terrain = terrain;
    this.objects = objects;
    this.group = new THREE.Group();
    this.group.name = 'outlines';
    this.items = new Map();
    this.offset = 0.007 * K;
    this.showHandles = false;
    this.selected = null;
    this.wood = new THREE.MeshStandardMaterial({ color: 0xcaa274, roughness: 0.8 });
    this.paint = new THREE.MeshStandardMaterial({ color: 0xd8401f, roughness: 0.6 });
    this.lineMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.55, emissive: 0x3a0e00 });
    this.handleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false });
    this.handleSelMat = new THREE.MeshBasicMaterial({ color: 0xf0a63a, transparent: true, opacity: 0.95, depthTest: false });
    this.stakeGeo = makeStakeGeometry();
    this.capGeo = new THREE.BoxGeometry(0.00205 * K, 0.0018 * K, 0.00205 * K);
    this.lineGeo = new THREE.CylinderGeometry(0.00022 * K, 0.00022 * K, 1, 6, 1);
    this.handleGeo = new THREE.RingGeometry(0.0035 * KT, 0.0052 * KT, 24).rotateX(-Math.PI / 2);

    const W = 2048, H = Math.round(W * terrain.sizeZ / terrain.sizeX);
    this.canvas = document.createElement('canvas');
    this.canvas.width = W; this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.mask = new THREE.CanvasTexture(this.canvas);
    this.mask.flipY = false;
    this.mask.colorSpace = THREE.NoColorSpace;
    this.mask.generateMipmaps = false;
    this.mask.minFilter = THREE.LinearFilter;
    this._maskDirty = true;
    this._seen = -1;
    objects.on((id, rec) => { if (rec?.type === 'form' || rec?.type === 'formpile' || (!rec && !this.items.has(id))) { for (const it of this.items.values()) this._place(it); return; } if (rec?.type === 'outline' || this.items.has(id)) { this._rebuild(id, rec); for (const it of this.items.values()) this._place(it); this._maskDirty = true; } });   // (all: a new marking moves the stakes of the others off it)
  }

  outlines() { return this.objects.all('outline'); }

  _rebuild(id, rec) {
    const old = this.items.get(id);
    if (old) { this.group.remove(old.group); this.items.delete(id); }
    if (!rec || rec.type !== 'outline') return;
    const g = new THREE.Group();
    const loop = polygon(rec, this.offset);
    const segs = rec.more?.length ? edges(rec, this.offset).map((e) => [e.a, e.b]) : loop.map((p, i) => [p, loop[(i + 1) % loop.length], !!loop.slit?.has(i)]);   // (its strings: from, to, none there)
    const stakes = segs.flatMap(() => [0, 1]).map(() => {
      const s = new THREE.Group();
      const body = new THREE.Mesh(this.stakeGeo, this.wood);
      const cap = new THREE.Mesh(this.capGeo, this.paint);
      cap.position.y = 0.0105 * K;
      body.castShadow = cap.castShadow = true;
      s.add(body, cap);
      g.add(s);
      return s;
    });
    const lines = segs.map(() => { const l = new THREE.Mesh(this.lineGeo, this.lineMat); l.castShadow = true; g.add(l); return l; });
    const hs = handles(rec).map(() => {
      const h = new THREE.Mesh(this.handleGeo, this.handleMat);
      h.renderOrder = 10;
      g.add(h);
      return h;
    });
    this.group.add(g);
    this.items.set(id, { group: g, loop, segs, stakes, lines, hs, rec });
    this._place(this.items.get(id));
  }

  _place(it) {
    const t = this.terrain;
    // (the owner: the marking goes once the formwork stands there — its strings come down; after the stripping the concrete is
    // the line)
    // (a strip: looked for on its lines — in the middle of a ring there is none. The chalk goes with the strings: it stayed as a white dotted line at the
    // concrete's foot — 440)
    { const o = it.rec, xs = it.loop.map((p) => p[0]), zs = it.loop.map((p) => p[1]), at = o.kind === 'rect' ? [[(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]] : o.pts.slice(1).map((p, k) => [(p[0] + o.pts[k][0]) / 2, (p[1] + o.pts[k][1]) / 2]);
      const gone = this.objects.all('form').some((f) => f.outlineId === o.id) || at.some(([x, z]) => t.inside(x, z) && t.conc[t.index(x, z)] > 1e-6); it.group.visible = !gone; if (gone !== !!it.gone) { it.gone = gone; this._maskDirty = true; } }
    // (each side's string between its own two stakes, BEYOND past both of its corners: the corners are the crossings)
    const top = (x, z, k) => { const y = (t.inside(x, z) ? t.heightAt(x, z) : TRAY.soil) - 0.002 * K; it.stakes[k].position.set(x, y, z); return new THREE.Vector3(x, y + 0.0085 * K, z); };
    const n = it.segs.length, E = it.rec.kind === 'rect' ? BEYOND : 0;   // (a trench's bends: the stakes at its turns, as before)
    for (let i = 0; i < n; i++) {
      const [[ax, az], [bx, bz], none] = it.segs[i], L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
      // (a stake that would stand on another marking — in its area or the metre round it, where its forms and boards go —
      // is set further out along the line, so the work on that marking does not knock it over: the owner's screenshot)
      const ea = E && this._clear(it, ax, az, -ux, -uz, E), eb = E && this._clear(it, bx, bz, ux, uz, E);
      const a = top(ax - ux * ea, az - uz * ea, 2 * i), b = top(bx + ux * eb, bz + uz * eb, 2 * i + 1), l = it.lines[i];
      l.visible = !none;
      const d = b.clone().sub(a);
      l.position.copy(a).add(b).multiplyScalar(0.5);
      l.scale.set(1, Math.max(1e-4, d.length()), 1);
      l.quaternion.setFromUnitVectors(_up, d.normalize());
    }
    const hp = handles(it.rec);
    const sel = this.selected === it.rec.id;
    it.hs.forEach((h, i) => {
      const [x, z] = hp[i];
      h.position.set(x, (t.inside(x, z) ? t.heightAt(x, z) : TRAY.soil) + 0.0006, z);
      h.visible = this.showHandles;
      h.material = sel ? this.handleSelMat : this.handleMat;
      h.scale.setScalar(sel ? 1.25 : 1);
    });
  }

  // how far past the corner (x, z) along (ux, uz) a stake of `it` stands clear of every other marking (from E on, to 8 m)
  _clear(it, x, z, ux, uz, E) {
    const pad = 1.0 / MODEL_SCALE, others = [...this.items.values()].filter((o) => o !== it).map((o) => {
      const xs = o.loop.map((p) => p[0]), zs = o.loop.map((p) => p[1]);
      return [Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad];
    });
    let e = E;
    for (; e < 8 / MODEL_SCALE; e += 0.25 / MODEL_SCALE) {
      const px = x + ux * e, pz = z + uz * e;
      if (!others.some((b) => px >= b[0] && px <= b[2] && pz >= b[1] && pz <= b[3])) break;
    }
    return e;
  }

  setHandles(on, selected = this.selected) {
    this.showHandles = on;
    this.selected = selected;
    for (const it of this.items.values()) this._place(it);
  }

  update() {
    if (this.terrain.version !== this._seen) {
      this._seen = this.terrain.version;
      for (const it of this.items.values()) this._place(it);
    }
    if (this._maskDirty) this._drawMask();
  }

  _drawMask() {
    this._maskDirty = false;
    const { ctx, canvas } = this, t = this.terrain;
    const sx = canvas.width / t.sizeX, sz = canvas.height / t.sizeZ;
    const P = ([x, z]) => [(x + t.halfX) * sx, (z + t.halfZ) * sz];
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // regions, shallow first so the deepest wins where outlines overlap
    const os = this.outlines().sort((a, b) => a.depth - b.depth);
    for (const o of os) {
      const b = Math.max(0, Math.min(255, Math.round(o.depth / 250 * 255)));
      ctx.fillStyle = `rgb(0,255,${b})`;
      for (const q of o.kind === 'rect' ? [o] : linesOf(o).map((pts) => alone(o, pts))) {
        ctx.beginPath();
        polygon(q, 0).forEach((p, i) => { const [x, y] = P(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath();
        ctx.fill();
      }
    }
    // chalk lines on top (additive into R)
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgb(255,0,0)';
    ctx.lineWidth = Math.max(1.6, 0.0011 * K * sx);
    ctx.lineJoin = 'miter';
    for (const o of os) {
      if (this.items.get(o.id)?.gone) continue;
      if (o.more?.length) { ctx.beginPath(); for (const e of edges(o)) { ctx.moveTo(...P(e.a)); ctx.lineTo(...P(e.b)); } ctx.stroke(); continue; }
      // (a ring: no chalk across it where its loop is cut)
      const L = polygon(o, 0), n = L.length;
      ctx.beginPath();
      L.forEach((p, i) => { const [x, y] = P(p); if (i && !L.slit?.has(i - 1)) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      if (!L.slit?.has(n - 1)) { const [x, y] = P(L[0]); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    this.mask.needsUpdate = true;
  }

  // nearest drag handle to a ground point → { id, i } or null
  pickHandle(x, z, reach = 0.012 * KT) {
    let best = null, bd = reach;
    for (const it of this.items.values()) {
      handles(it.rec).forEach(([hx, hz], i) => {
        const d = Math.hypot(hx - x, hz - z);
        if (d < bd || (d < reach && it.rec.id === this.selected && best?.id !== this.selected)) { bd = d; best = { id: it.rec.id, i }; }
      });
    }
    return best;
  }

  // outline under a ground point (deepest first)
  pickOutline(x, z) {
    const hits = this.outlines().filter((o) => contains(o, x, z) || distToEdge(o, x, z) < 0.006 * KT);
    hits.sort((a, b) => b.depth - a.depth);
    return hits[0] || null;
  }
}

function distToEdge(o, x, z) {
  if (o.more?.length) return Math.min(...edges(o).map((e) => distToPolyline([e.a, e.b], x, z)));
  const loop = polygon(o, 0);
  return distToPolyline([...loop, loop[0]], x, z);
}

const _up = new THREE.Vector3(0, 1, 0);

function makeStakeGeometry() {
  // square stake (2 × 12 mm at 1:12, scaled by K), sharpened point
  const g = new THREE.CylinderGeometry(0.00095 * K * Math.SQRT2, 0.00095 * K * Math.SQRT2, 0.012 * K, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, (0.006 - 0.001) * K, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * 0.15, p.getY(i) - 0.0025 * K, p.getZ(i) * 0.15);
  g.computeVertexNormals();
  return g;
}
