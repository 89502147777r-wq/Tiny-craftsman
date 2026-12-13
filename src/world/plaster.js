import * as THREE from 'three';
import { MODEL_SCALE, CONCRETE } from '../config.js';
import { unitBoxes } from '../tools/freeBrick.js';
import { isSlab } from '../tools/slab.js';
import { plan, toWorld, snapS } from '../tools/belt.js';
import { houseOutside } from '../tools/pitchedTool.js';
import { loadModel } from './machines/models.js';

// Plaster on the masonry (the owner, 2026-12-13: «должна наноситься на каждое место — и внутри и снаружи, и с торца, и на блоки, и на кирпич,
// и на торец перекрытий, ровно до краёв без выступов»; the realist's full description): not cells of a brush — the whole face of a wall as one
// flat layer. A face is every open upright face of the masonry (blocks, bricks, cinder blocks; a lintel, U-blocks) and of the slabs' edges,
// gathered into planes (one direction, within 30 mm in depth: one plane — from its most protruding point, plus the layer's least thickness:
// no steps), the parts closed by masonry or concrete in front of them (a gap under 30 mm — no trowel gets in) taken off. Each plane's region:
// bands of height × intervals along it (the joints bridged), its edges straight. Corners: at an outside corner one layer runs on to the
// face of the other's layer, at an inside one it stops on it (the plane met first adjusts, the other keeps its edge — no gap, no overlap).
// Reveals of an opening only where its window / door stands (to the frame, 12 mm onto it); a free end of a wall — yes. Facing brick — never
// (made to be seen; the owner). Outside: not lower than 150 mm over the ground in front. Records `plaster` {nx, nz, d, t} (a plane: its
// outward normal, its offset — the face of the masonry, model units — and when it was put on) or {all: true, t}.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const PLASTER = {
  join: 30,          // (mm: faces within this in depth — one plane; a gap closer than this in front — closed)
  bridge: 25,        // (mm: joints bridged along a band and between bands)
  // the layer's least thickness at the most protruding point of the base (mm): inside gypsum, outside cement-lime (the realist)
  t: { block: [10, 15], brick: [15, 20], cinder: [15, 20], conc: [10, 15], lintel: [10, 15] },
  strip: 1300,       // (mm: a working strip — laid bottom up, one after another both ways from the touch)
  ground: 150,       // (mm over the ground outside)
  dry: CONCRETE.cure * 3,   // (s of game time: fresh → dry)
};
const DIRQ = 2000;   // (directions quantized: 1/2000 rad)

// every open face of the masonry and the slabs' edges, as faces {n: [nx, nz], d, a0, a1, y0, y1, kind, box}
function rawFaces(app) {
  const out = [], boxes = unitBoxes(app).filter((b) => b.u.kind !== 'prop');
  for (const b of boxes) {
    const kind = b.kind === 'lintel' ? 'lintel' : b.u.kind === 'cinder' ? 'cinder' : b.kind === 'brick' ? 'brick' : 'block', bed = b.u.bedT ?? 0, facing = !!b.u.face;
    for (const [ux, uz, h, w] of [[b.ux, b.uz, b.hl, b.hw], [-b.ux, -b.uz, b.hl, b.hw], [-b.uz, b.ux, b.hw, b.hl], [b.uz, -b.ux, b.hw, b.hl]]) {
      const d = b.x * ux + b.z * uz + h, tx = -uz, tz = ux, ac = b.x * tx + b.z * tz;
      out.push({ n: [ux, uz], d, a0: ac - w, a1: ac + w, y0: b.bot - bed, y1: b.top, kind, facing, box: b });
    }
  }
  // the slabs' edges (a cast slab, a ring beam): along the outline of its cells, the grid lines on the walls' faces (snapS)
  for (const b of app.objects.all('belt')) {
    if (!(b.fill > 0.3) || b.kind === 'pool' || b.kind === 'upstand') continue;
    // (a slab on the walls — not a foundation on the ground: masonry under its edge)
    if (!boxes.some((q) => Math.abs(q.top - b.top) < MM(60))) continue;
    const P = plan(b), y0 = b.top, y1 = b.top + Math.max(...(b.lv?.length ? b.lv : [b.H / S])) * S;
    for (const [i, j] of P.cells) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = i + di, r = j + dj;
      if (q >= 0 && r >= 0 && q < b.ni && r < b.nj && P.index[r * b.ni + q] >= 0) continue;
      // (the edge of the cell between it and the outside, in the slab's frame, snapped onto the walls' faces)
      const s0 = (di > 0 ? i + 1 : di < 0 ? i : i) * b.c, s1 = (di > 0 ? i + 1 : di < 0 ? i : i + 1) * b.c, t0 = (dj > 0 ? j + 1 : dj < 0 ? j : j) * b.c, t1 = (dj > 0 ? j + 1 : dj < 0 ? j : j + 1) * b.c;
      const [sa, ta] = snapS(b, s0, t0), [sb, tb] = snapS(b, s1, t1), [xa, za] = toWorld(b, sa, ta), [xb, zb] = toWorld(b, sb, tb);
      const ux = b.u[0] * di - b.u[1] * dj, uz = b.u[1] * di + b.u[0] * dj, tx = -uz, tz = ux;
      const ca = xa * tx + za * tz, cb = xb * tx + zb * tz;
      out.push({ n: [ux, uz], d: xa * ux + za * uz, a0: Math.min(ca, cb), a1: Math.max(ca, cb), y0, y1, kind: 'conc', slab: b.id });
    }
  }
  return { faces: out, boxes };
}

// intervals: union with gaps ≤ g bridged
function union(iv, g) {
  iv.sort((p, q) => p[0] - q[0]);
  const m = [];
  for (const v of iv) { if (m.length && v[0] <= m.at(-1)[1] + g) m.at(-1)[1] = Math.max(m.at(-1)[1], v[1]); else m.push([v[0], v[1]]); }
  return m;
}
function minus(iv, cut) {
  let out = iv;
  for (const [c0, c1] of cut) { const nx = []; for (const [a, b] of out) { if (c1 <= a || c0 >= b) { nx.push([a, b]); continue; } if (c0 > a) nx.push([a, c0]); if (c1 < b) nx.push([c1, b]); } out = nx; }
  return out;
}

// the planes: {n, d (the masonry's most protruding face), t (the layer), out, bands: [{y0, y1, iv: [[a0, a1]…]}], kind, narrow, id}
let _cache = null;
export function plasterPlanes(app) {
  const ver = app.objects.ver || 0;
  if (_cache && _cache.v === ver && _cache.o === app.objects) return _cache.planes;
  const { faces, boxes } = rawFaces(app), J = MM(PLASTER.join), G = MM(PLASTER.bridge);
  // group by direction, then by depth
  const byDir = new Map();
  for (const f of faces) { const k = Math.round(Math.atan2(f.n[1], f.n[0]) * DIRQ); (byDir.get(k) || byDir.set(k, []).get(k)).push(f); }
  // (a direction and its neighbour key are the same direction: merged)
  const keys = [...byDir.keys()].sort((p, q) => p - q);
  for (let i = 1; i < keys.length; i++) if (keys[i] - keys[i - 1] <= 20 && byDir.has(keys[i - 1])) { byDir.get(keys[i - 1]).push(...byDir.get(keys[i])); byDir.delete(keys[i]); keys[i] = keys[i - 1]; }
  const isOut = houseOutside(app), planes = [];
  for (const list of byDir.values()) {
    const [nx, nz] = list[0].n, tx = -nz, tz = nx;
    list.sort((p, q) => p.d - q.d);
    // (clusters in depth)
    const cl = [];
    for (const f of list) { const c = cl.at(-1); if (c && f.d - c.dmax <= J) { c.fs.push(f); c.dmax = Math.max(c.dmax, f.d); } else cl.push({ fs: [f], dmax: f.d, dmin: f.d }); }
    for (const c of cl) {
      // the open part of each face: what is in front of it within J (masonry, not this face's own unit) taken off
      const rects = [];
      for (const f of c.fs) {
        if (f.facing) continue;
        let iv = [[f.a0, f.a1]];
        const cuts = [];
        for (const B of boxes) {
          if (B === f.box || B.top <= f.y0 + MM(1) || B.bot >= f.y1 - MM(1)) continue;
          const hn = Math.abs(B.hl * (B.ux * nx + B.uz * nz)) + Math.abs(B.hw * (-B.uz * nx + B.ux * nz)), cn = B.x * nx + B.z * nz;
          if (cn + hn <= f.d + MM(1) || cn - hn >= c.dmax + J) continue;
          const ht = Math.abs(B.hl * (B.ux * tx + B.uz * tz)) + Math.abs(B.hw * (-B.uz * tx + B.ux * tz)), ct = B.x * tx + B.z * tz;
          if (ct + ht <= f.a0 || ct - ht >= f.a1) continue;
          // (one that covers this face over the full height of it: a cut along it; one over part of its height: the face split by heights)
          if (B.bot - (B.u.bedT ?? 0) <= f.y0 + MM(2) && B.top >= f.y1 - MM(2)) cuts.push([ct - ht, ct + ht]);
          else { const yb = Math.max(f.y0, B.bot - (B.u.bedT ?? 0)), yt = Math.min(f.y1, B.top); if (f.y0 < yb - MM(2)) rects.push({ a0: f.a0, a1: f.a1, y0: f.y0, y1: yb, kind: f.kind, f, part: [[ct - ht, ct + ht]] }); if (yt < f.y1 - MM(2)) rects.push({ a0: f.a0, a1: f.a1, y0: yt, y1: f.y1, kind: f.kind, f, part: [[ct - ht, ct + ht]] }); cuts.push([ct - ht, ct + ht]); }
        }
        iv = minus(iv, cuts);
        for (const [a0, a1] of iv) if (a1 - a0 > MM(5)) rects.push({ a0, a1, y0: f.y0, y1: f.y1, kind: f.kind, f });
      }
      // (the parts kept for the uncovered heights: their own cuts applied only where that unit was not)
      // (slivers of a course laid a little higher or lower than its neighbour are kept: they close the bands — only a plane of slivers alone
      // is dropped below)
      const R = rects;
      if (!R.length) continue;
      // outside / inside: a point 0,5 m in front of the plane's middle
      let am = 0, ym = 0, wsum = 0; for (const r of R) { const w = (r.a1 - r.a0) * (r.y1 - r.y0); am += (r.a0 + r.a1) / 2 * w; ym += (r.y0 + r.y1) / 2 * w; wsum += w; }
      am /= wsum; ym /= wsum;
      const px = nx * (c.dmax + MM(500)) + tx * am, pz = nz * (c.dmax + MM(500)) + tz * am, o = isOut ? isOut(px, pz) : null;
      const out = o === true || (o == null && false);
      const kinds = {}; for (const r of R) kinds[r.kind] = (kinds[r.kind] || 0) + (r.a1 - r.a0) * (r.y1 - r.y0);
      const kind = Object.entries(kinds).sort((p, q) => q[1] - p[1])[0][0], t = MM(PLASTER.t[kind][out ? 1 : 0]);
      // bands
      const ys = [...new Set(R.flatMap((r) => [r.y0, r.y1]).map((y) => Math.round(y / MM(0.5))))].sort((p, q) => p - q).map((k) => k * MM(0.5));
      let bands = [];
      for (let k = 0; k + 1 < ys.length; k++) {
        const y0 = ys[k], y1 = ys[k + 1], iv = union(R.filter((r) => r.y0 <= y0 + MM(0.3) && r.y1 >= y1 - MM(0.3)).map((r) => [r.a0, r.a1]), G);
        if (iv.length) bands.push({ y0, y1, iv });
      }
      // (thin gaps between bands — a bed joint left open: bridged with what both sides share)
      const nb = [];
      for (const b of bands) {
        const p = nb.at(-1);
        if (p && b.y0 > p.y1 && b.y0 - p.y1 <= G) { const sh = []; for (const [a, bb] of p.iv) for (const [c0, c1] of b.iv) { const lo = Math.max(a, c0), hi = Math.min(bb, c1); if (hi > lo) sh.push([lo, hi]); } if (sh.length) nb.push({ y0: p.y1, y1: b.y0, iv: sh }); }
        nb.push(b);
      }
      bands = [];
      for (const b of nb) { const p = bands.at(-1); if (p && Math.abs(p.y1 - b.y0) < MM(0.3) && p.iv.length === b.iv.length && p.iv.every((v, i) => Math.abs(v[0] - b.iv[i][0]) < MM(0.5) && Math.abs(v[1] - b.iv[i][1]) < MM(0.5))) p.y1 = b.y1; else bands.push({ y0: b.y0, y1: b.y1, iv: b.iv.map((v) => [...v]) }); }
      // outside: not lower than 150 mm over the ground in front
      if (out && app.terrain) {
        const g = (a) => app.terrain.heightAt(nx * (c.dmax + MM(200)) + tx * a, nz * (c.dmax + MM(200)) + tz * a) + MM(PLASTER.ground);
        bands = bands.flatMap((b) => { const lo = Math.max(...b.iv.map(([a0, a1]) => Math.max(g(a0), g(a1), g((a0 + a1) / 2)))); if (b.y1 <= lo) return []; return [{ ...b, y0: Math.max(b.y0, lo) }]; });
      }
      if (!bands.length || bands.reduce((u, b) => u + (b.y1 - b.y0), 0) < MM(120)) continue;
      const a0 = Math.min(...bands.flatMap((b) => b.iv.map((v) => v[0]))), a1 = Math.max(...bands.flatMap((b) => b.iv.map((v) => v[1])));
      planes.push({ n: [nx, nz], t: [tx, tz], d: c.dmax, th: t, out, kind, bands, a0, a1, y0: bands[0].y0, y1: bands.at(-1).y1, narrow: a1 - a0 <= MM(460), id: planes.length });
    }
  }
  _cache = { v: ver, o: app.objects, planes };
  return planes;
}

// a plane a record names
export const samePlane = (P, r) => P.n[0] * r.nx + P.n[1] * r.nz > 0.999 && Math.abs(P.d - r.d) < MM(40);

// the planes plastered now, with their corners and reveals settled: [{P, bands (adjusted), t0}]
export function plasteredPlanes(app) {
  const recs = app.objects.all('plaster');
  if (!recs.length) return [];
  const planes = plasterPlanes(app), all = recs.find((r) => r.all), wins = [...app.objects.all('window'), ...app.objects.all('door')];
  const on = [];
  for (const P of planes) {
    const r = recs.find((q) => !q.all && samePlane(P, q)) || all;
    if (!r) continue;
    // a reveal (a narrow plane facing another narrow one across up to 6 m — an opening): only with its window / door there
    if (P.narrow) {
      const opp = planes.find((Q) => Q !== P && Q.narrow && Q.n[0] * P.n[0] + Q.n[1] * P.n[1] < -0.999 && Q.d + P.d < 0 && -(Q.d + P.d) < MM(6000) && Math.min(Q.y1, P.y1) - Math.max(Q.y0, P.y0) > MM(300) && Math.min(Q.a1, -P.a0) - Math.max(Q.a0, -P.a1) > -MM(50));
      if (opp) {
        const cx = P.n[0] * P.d + P.t[0] * (P.a0 + P.a1) / 2, cz = P.n[1] * P.d + P.t[1] * (P.a0 + P.a1) / 2, gap = -(opp.d + P.d);
        const w = wins.find((q) => Math.hypot(q.x - (cx + P.n[0] * gap / 2), q.z - (cz + P.n[1] * gap / 2)) < gap / 2 + MM(300) && q.y < P.y1 && q.y + MM(q.h || 0) > P.y0);
        if (!w) continue;
        // (to the frame and 12 mm onto it: the reveal's band cut at the frame's plane — the window's own plane ± its depth / 2)
        const wt = MM((w.t || 70) / 2), fc = w.x * P.t[0] + w.z * P.t[1], side = Math.sign(((P.a0 + P.a1) / 2) - fc) || 1;
        const cut = side > 0 ? [fc + wt - MM(12), Infinity] : [-Infinity, fc - wt + MM(12)];
        const bands = P.bands.map((b) => ({ ...b, iv: b.iv.map(([a, bb]) => [Math.max(a, cut[0]), Math.min(bb, cut[1])]).filter(([a, bb]) => bb - a > MM(5)) })).filter((b) => b.iv.length);
        if (bands.length) on.push({ P, bands, t0: r.t ?? 0 });
        continue;
      }
    }
    on.push({ P, bands: P.bands.map((b) => ({ ...b, iv: b.iv.map((v) => [...v]) })), t0: r.t ?? 0 });
  }
  // corners: an end of a band's interval on another plastered plane's masonry face (perpendicular, within 40 mm), that plane's region there:
  // the plane met first in the list moves the end onto the other's layer face (outside — on past the corner, inside — back), the other keeps it
  const tol = MM(40);
  for (let i = 0; i < on.length; i++) {
    const A = on[i].P;
    for (const b of on[i].bands) for (const v of b.iv) for (const e of [0, 1]) {
      const a = v[e], x = A.n[0] * A.d + A.t[0] * a, z = A.n[1] * A.d + A.t[1] * a, ym = (b.y0 + b.y1) / 2;
      // (the partner: of all the plastered planes across this end, the one whose region it is really in, then the nearest — walls a fraction
      // of a degree out of square give two at one end, the face of the next wall and the end face of this one; the plane met first adjusts)
      let best = null, bs = Infinity;
      for (let j = 0; j < on.length; j++) {
        if (j === i) continue;
        const Q = on[j].P;
        if (Math.abs(Q.n[0] * A.n[0] + Q.n[1] * A.n[1]) > 0.05) continue;
        const nq = Q.n[0] * x + Q.n[1] * z;
        if (Math.abs(nq - Q.d) > tol) continue;
        const aq = Q.t[0] * x + Q.t[1] * z;
        let out = Infinity;
        for (const qb of on[j].bands) if (qb.y0 <= ym && qb.y1 >= ym) for (const [q0, q1] of qb.iv) out = Math.min(out, Math.max(0, q0 - aq, aq - q1));
        if (out > tol) continue;
        const sc = (out > MM(1) ? 1 : 0) * 1e3 + out / S + Math.abs(nq - Q.d) / S;
        if (sc < bs) { bs = sc; best = { j, Q, nq }; }
      }
      if (!best || best.j < i) continue;
      {
        const { Q, nq } = best, dq = Q.n[0] * A.t[0] + Q.n[1] * A.t[1];
        if (Math.abs(dq) < 0.9) continue;
        // (the end where Q's layer face is: n_Q·p = d_Q + t_Q, along A's tangent)
        v[e] = v[e] + (Q.d + Q.th - nq) / dq;
      }
    }
  }
  return on;
}

// ---- the view ----------------------------------------------------------------------------------------------------------------------------
// One mesh: a box per band × interval × working strip (front, the two ends, top and bottom; the back is on the masonry). Per vertex: when
// its strip is laid (aStart) and how long it rises (aRise), the strip's bottom and height (aYb, aYh) — laid bottom up, the strips one after
// another both ways from the touch; a ragged edge (30–60 mm) a moment, then the rule straightens it; fresh dark → dry light, by the game's
// clock (aT0), the dry pale gypsum inside, light cement-lime outside (aOut); sand grain by the world position, no seams of the blocks.
const FRESH = [[165, 160, 155], [122, 120, 116]], DRY = [[230, 226, 220], [200, 196, 188]];
export class PlasterView {
  constructor(group) {
    this.group = group; this.mesh = null; this._key = null;
    this.uClock = { value: 0 };
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uClock = this.uClock;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aLay; attribute vec3 aDry; varying vec4 vLay; varying vec3 vDry; varying vec3 vWp;`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vLay = aLay; vDry = aDry; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uClock; varying vec4 vLay; varying vec3 vDry; varying vec3 vWp;
float ph(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float S = ${(1 / MODEL_SCALE).toFixed(6)};
  vec3 wm = vWp / S;   // (metres)
  // laid: the strip rises bottom up from aStart over aRise; its front ragged 30–60 mm, straightened by the rule 0,25 s after
  float f = clamp((wm.y - vLay.z) / max(vLay.w, 0.01), 0.0, 1.0), tAt = vLay.x + f * vLay.y, age = uClock - tAt;
  float rag = (pn(wm.xz * 9.0 + wm.y * 7.0) * 0.06 + 0.03) * (1.0 - smoothstep(0.0, 0.35, age));
  if (uClock < vLay.x + clamp((wm.y - vLay.z - rag) / max(vLay.w, 0.01), 0.0, 1.0) * vLay.y) discard;
  // fresh → dry (from its time, a little patchy)
  float dry = smoothstep(0.0, 1.0, (uClock - vDry.x) / ${PLASTER.dry.toFixed(1)} + (pn(wm.xz * 1.3 + wm.y * 1.1) - 0.5) * 0.35);
  vec3 fr = mix(vec3(${FRESH[0].map((v) => (v / 255) ** 2.2).join(', ')}), vec3(${FRESH[1].map((v) => (v / 255) ** 2.2).join(', ')}), vDry.y);
  vec3 dr = mix(vec3(${DRY[0].map((v) => (v / 255) ** 2.2).join(', ')}), vec3(${DRY[1].map((v) => (v / 255) ** 2.2).join(', ')}), vDry.y);
  vec3 c = mix(fr, dr, dry);
  // sand 0,5–1 mm and the float's faint arcs (fresh only)
  float sand = pn(wm.xz * 900.0 + wm.y * 700.0) * 0.7 + pn(wm.xy * 600.0 + wm.z * 500.0) * 0.3;
  c *= 0.95 + sand * 0.1;
  c *= 1.0 - (1.0 - dry) * 0.02 * sin(length(fract(wm.xz * 3.5 + wm.y * 2.0) - 0.5) * 40.0);
  diffuseColor.rgb = c;
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(vDry.y > 0.5 ? 0.6 : 0.6, vDry.y > 0.5 ? 0.94 : 0.84, clamp((uClock - vDry.x) / ${PLASTER.dry.toFixed(1)}, 0.0, 1.0));`);
    };
    this.mat = m;
  }
  // rebuilt when the masonry, the slabs, the windows or the records change
  // the trowel on the strip being laid (its front rising), the rule (a 1 m level) drawn across it just after: real models (CC BY)
  _tools(clock) {
    if (!this.tools) {
      this.tools = { trowel: new THREE.Group(), level: new THREE.Group() };
      for (const [k, f] of [['trowel', 'plaster_trowel'], ['level', 'plaster_level']]) {
        const g = this.tools[k]; g.visible = false; g.scale.setScalar(1 / MODEL_SCALE); this.group.add(g);
        loadModel(f).then(({ scene }) => { const m = scene.clone(true); m.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(m); }).catch(() => {});
      }
    }
    const { trowel, level } = this.tools;
    trowel.visible = level.visible = false;
    if (!this.strips?.length || clock > this._end + 0.5 || clock < this._start - 0.1) return;
    let tr = null, lv = null;
    for (const s of this.strips) { if (clock >= s.st && clock <= s.st + s.rise) tr = s; if (clock > s.st + s.rise && clock <= s.st + s.rise + 0.3) lv = s; }
    const at = (s, a, y, off) => new THREE.Vector3(s.n[0] * (s.d1 + off) + s.t[0] * a, y, s.n[1] * (s.d1 + off) + s.t[1] * a);
    // (the trowel's model: blade along x, handle up +y — onto the wall: x along it, y out of it, z up; the level's: length x, height y — stood
    // on its edge: x up, y out of the wall, z along it)
    const N = (s) => new THREE.Vector3(s.n[0], 0, s.n[1]), Tg = (s) => new THREE.Vector3(s.t[0], 0, s.t[1]), UP = new THREE.Vector3(0, 1, 0);
    const face = (g, s) => g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Tg(s), N(s), UP));
    const upright = (g, s) => g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP, N(s), UP.clone().cross(N(s))));
    if (tr) {
      const f = (clock - tr.st) / tr.rise, y = tr.y0 + (tr.y1 - tr.y0) * f, a = tr.a + Math.sin(clock * 9) * (tr.w * 0.3);
      // (the blade flat on the fresh layer, its handle out of the wall; swept side to side as it goes up)
      trowel.position.copy(at(tr, a, y, MM(1))); face(trowel, tr); trowel.visible = true;
    }
    if (lv) {
      const f = (clock - lv.st - lv.rise) / 0.3, a = lv.a - lv.w / 2 + lv.w * f;
      // (the level stood on its edge, upright, drawn across the strip)
      level.position.copy(at(lv, a, Math.min(lv.y1 - MM(520), lv.y0 + MM(900)), MM(1))); upright(level, lv); level.visible = true;
    }
  }
  update(app) {
    this.uClock.value = app.clock || 0;
    this._tools(app.clock || 0);
    const key = (app.objects.ver || 0) + ':' + app.objects.all('plaster').length;
    if (key === this._key) return;
    this._key = key;
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    const on = plasteredPlanes(app);
    if (!on.length) return;
    const P3 = [], N3 = [], L4 = [], D3 = [], I = [];
    const strips = [];
    const recs = app.objects.all('plaster');
    for (const { P, bands, t0 } of on) {
      const r = recs.find((q) => !q.all && samePlane(P, q)) || recs.find((q) => q.all);
      const [nx, nz] = P.n, [tx, tz] = P.t, d0 = P.d, d1 = P.d + P.th, out = P.out ? 1 : 0;
      // the strips: from the touch (its a — or the middle) both ways, one after another; each rises in 0,35 s, a plane ≤ 2 s
      const at = r?.a ?? (P.a0 + P.a1) / 2, W = MM(PLASTER.strip), nS = Math.max(1, Math.ceil((P.a1 - P.a0) / W));
      const order = (a) => { const k = Math.floor((a - at) / W + 0.5); return k === 0 ? 0 : k > 0 ? 2 * k - 1 : -2 * k; };
      const step = Math.min(0.3, 1.6 / nS), rise = Math.min(0.35, step * 1.4);
      const H = P.y1 - P.y0;
      for (const b of bands) for (const [a0, a1] of b.iv) {
        // (split at the strips' edges: each piece its own start)
        const cuts = [a0];
        for (let k = Math.ceil((a0 - at) / W - 0.5); (k + 0.5) * W + at < a1; k++) { const e = (k + 0.5) * W + at; if (e > a0 + 1e-7) cuts.push(e); }
        cuts.push(a1);
        for (let q = 0; q + 1 < cuts.length; q++) {
          const c0 = cuts[q], c1 = cuts[q + 1], st = t0 + order((c0 + c1) / 2) * step;
          if (!strips.some((u) => u.P === P && Math.abs(u.st - st) < 1e-6)) strips.push({ P, st, rise, a: (c0 + c1) / 2, w: Math.min(W, c1 - c0), y0: P.y0, y1: P.y1, n: P.n, t: P.t, d1 });
          const V = (a, y, d) => [nx * d + tx * a, y, nz * d + tz * a];
          const quad = (p0, p1, p2, p3, n) => { const o = P3.length / 3, cr = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).cross(new THREE.Vector3(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])), fl = cr.x * n[0] + cr.y * n[1] + cr.z * n[2] < 0; for (const p of [p0, p1, p2, p3]) { P3.push(...p); N3.push(...n); L4.push(st, rise, P.y0 * MODEL_SCALE, H * MODEL_SCALE); D3.push(t0 + 1.5, out, 0); } if (fl) I.push(o, o + 2, o + 1, o, o + 3, o + 2); else I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
          // front
          // (0,3 mm over its neighbours each way: two coplanar faces meeting at a T leave a hairline the masonry shows through)
          { const e = MM(0.3); quad(V(c0 - e, b.y0 - e, d1), V(c1 + e, b.y0 - e, d1), V(c1 + e, b.y1 + e, d1), V(c0 - e, b.y1 + e, d1), [nx, 0, nz]); }
          // ends, top, bottom — only on the layer's real edges (inside it, back to back, they only cast shadow lines on the joints)
          if (q === 0) quad(V(c0, b.y0, d0), V(c0, b.y0, d1), V(c0, b.y1, d1), V(c0, b.y1, d0), [-tx, 0, -tz]);
          if (q === cuts.length - 2) quad(V(c1, b.y0, d1), V(c1, b.y0, d0), V(c1, b.y1, d0), V(c1, b.y1, d1), [tx, 0, tz]);
          for (const [yy, sg, nb] of [[b.y1, 1, bands.find((o) => Math.abs(o.y0 - b.y1) < MM(0.5))], [b.y0, -1, bands.find((o) => Math.abs(o.y1 - b.y0) < MM(0.5))]]) {
            // (the part of this piece's top / bottom not under / over the next band's layer)
            const free = nb ? minus([[c0, c1]], nb.iv) : [[c0, c1]];
            for (const [f0, f1] of free) if (f1 - f0 > MM(0.5)) { if (sg > 0) quad(V(f0, yy, d1), V(f1, yy, d1), V(f1, yy, d0), V(f0, yy, d0), [0, 1, 0]); else quad(V(f0, yy, d0), V(f1, yy, d0), V(f1, yy, d1), V(f0, yy, d1), [0, -1, 0]); }
          }
        }
      }
    }
    this.strips = strips; this._start = Math.min(...strips.map((u) => u.st)); this._end = Math.max(...strips.map((u) => u.st + u.rise + 0.3));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N3, 3));
    g.setAttribute('aLay', new THREE.Float32BufferAttribute(L4, 4)); g.setAttribute('aDry', new THREE.Float32BufferAttribute(D3, 3));
    g.setIndex(I); g.computeBoundingSphere();
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.userData.plaster = true;
    this.group.add(this.mesh);
  }
}

// the base coat a brush put on a bare wall by builds before 403 (cells — the owner's «как попало»): the plaster of that whole plane now
export function migrateBare(app) {
  const O = app.objects;
  for (const f of O.all('facade')) {
    if (!f.bare || f.eps?.length || f.mw?.length || f.mesh?.length || Object.keys(f.pl || {}).length || f.ceil) continue;
    const nx = f.sg * -f.uz, nz = f.sg * f.ux, d = f.sg * f.P;
    if (f.glue?.length && !O.all('plaster').some((r) => !r.all && r.nx * nx + r.nz * nz > 0.999 && Math.abs(r.d - d) < MM(40))) O.add({ type: 'plaster', nx: +nx.toFixed(6), nz: +nz.toFixed(6), d: +d.toFixed(6), t: (app.clock || 0) - PLASTER.dry * 2 });
    O.remove(f.id);
  }
}
