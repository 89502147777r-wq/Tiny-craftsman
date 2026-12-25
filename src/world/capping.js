import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { skinAt } from './houseNumber.js';

// The metal cap of a parapet, piece by piece (447, the realist): over bare masonry — 50 past it each side, level; where the facade has come up under it —
// out over the whole of it, its drip 30 clear of the plaster, its outer fold 60 below the plaster's top, falling 3° in to the roof; two of these meet at a corner on a mitre.
// piece: [x0, z0, x1, z1, y (the masonry's top), w (its width)] in world units
const MM = (v) => v / 1000 / MODEL_SCALE, OVER = 50, DRIP = 30, FALL = Math.tan(3 * Math.PI / 180), SHEET = 3;
const frame = ([x0, z0, x1, z1, y, w]) => { const l = Math.hypot(x1 - x0, z1 - z0), ex = (x1 - x0) / l, ez = (z1 - z0) / l; return { x: x0, z: z0, l, ex, ez, nx: -ez, nz: ex, y, w }; };
// the facade under a piece, out of its one side (null: none there yet, or on both — a wall between two roofs)
export function skinOf(app, piece) {
  const f = frame(piece), at = (sg) => skinAt(app, [f.x + f.ex * f.l / 2 + sg * f.nx * f.w / 2, f.z + f.ez * f.l / 2 + sg * f.nz * f.w / 2], [sg * f.nx, sg * f.nz], f.y - MM(120), true), a = at(1), b = at(-1);
  return !!a === !!b ? null : { sg: a ? 1 : -1, d: a || b };
}
// skins: one a piece (skinOf), null — narrow as yet; only: these pieces; free(x, z): no masonry there
export function capGeo(pieces, skins, free, only = null) {
  const parts = [], F = pieces.map(frame), wide = F.map((f, i) => { const s = skins[i]; return s && { ...f, sg: s.sg, out: f.w / 2 + s.d + MM(DRIP), inn: f.w / 2 + MM(OVER) }; });
  // (where two lines cross, one in f's frame: along it)
  const cross = (f, df, g, dg) => { const px = g.x + g.nx * dg - f.x - f.nx * df, pz = g.z + g.nz * dg - f.z - f.nz * df, k = f.ex * g.nx + f.ez * g.nz; return (px * g.nx + pz * g.nz) / k; };
  const quads = (list) => { const p = []; for (const [a, b, c, d] of list) p.push(...a, ...b, ...c, ...a, ...c, ...d); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); parts.push(g); };
  pieces.forEach((piece, i) => {
    if (only && !only.has(i)) return; const f = wide[i];
    if (!f) { narrow(piece, free, parts); return; }
    const P = (a, d, h) => [f.x + f.ex * a + f.nx * d * f.sg, f.y + MM(SHEET) + h, f.z + f.ez * a + f.nz * d * f.sg], top = (d) => (d + f.inn) * FALL;   // (d: from the wall's middle, + out)
    // each end: [along the outer edge, along the inner edge, mitred]
    const ends = [0, 1].map((e) => {
      const at = e ? f.l : 0, ax = f.x + f.ex * at, az = f.z + f.ez * at, sgE = e ? 1 : -1;
      const j = wide.findIndex((g, k) => { if (!g || k === i || Math.abs(f.ex * g.ex + f.ez * g.ez) > 0.05 || Math.abs(g.y - f.y) > MM(40)) return false; const c = cross(f, 0, g, 0), cg = cross(g, 0, f, 0), near = f.w + MM(60); return Math.abs(c - at) < near && Math.min(Math.abs(cg), Math.abs(cg - g.l)) < near; });
      if (j >= 0) { const g = wide[j]; return [cross(f, f.out * f.sg, g, g.out * g.sg), cross(f, -f.inn * f.sg, g, -g.inn * g.sg), true]; }
      const o = MM(30), open = free(ax + f.ex * sgE * o, az + f.ez * sgE * o); return open ? [at + sgE * MM(OVER), at + sgE * MM(OVER), false, true] : [at, at, false];
    });
    const [[o0, i0, m0, f0], [o1, i1, m1, f1]] = ends, O = f.out, I = -f.inn, hO = top(O), low = -MM(60 + SHEET);
    const list = [[P(o0, O, hO), P(o1, O, hO), P(i1, I, 0), P(i0, I, 0)], [P(o0, O, hO), P(o0, O, low), P(o1, O, low), P(o1, O, hO)], [P(i0, I, 0), P(i1, I, 0), P(i1, I, -MM(45)), P(i0, I, -MM(45))],
      [P(o0, O, low), P(o0, O - MM(12), low + MM(4)), P(o1, O - MM(12), low + MM(4)), P(o1, O, low)]];
    for (const [on, a] of [[f0, o0], [f1, o1]]) if (on) list.push([P(a, O, hO), P(a, I, 0), P(a, I, -MM(45)), P(a, O, low)]);
    // (the joint strip at its end, over the whole width, down the outer fold)
    const s = m1 ? null : [f.l - MM(30), f.l], u = MM(2); if (s) list.push([P(s[0], O, hO + u), P(s[1], O, hO + u), P(s[1], I, u), P(s[0], I, u)], [P(s[0], O + u, hO + u), P(s[0], O + u, low), P(s[1], O + u, low), P(s[1], O + u, hO + u)]);
    void m0; quads(list);
  });
  return parts.length ? mergeGeometries(parts, false) : null;
}
function narrow([x0, z0, x1, z1, y, w], free, parts) {
  { const l = Math.hypot(x1 - x0, z1 - z0), ex = (x1 - x0) / l, ez = (z1 - z0) / l, o = MM(30), k = MM(50), e0 = free(x0 - ex * o, z0 - ez * o), e1 = free(x1 + ex * o, z1 + ez * o); if (e0) { x0 -= ex * k; z0 -= ez * k; } if (e1) { x1 += ex * k; z1 += ez * k; }
    for (const [on, x, z, sg] of [[e0, x0, z0, 1], [e1, x1, z1, -1]]) if (on) for (const [th, hh, dy, off] of [[2, 45, -20, 1], [12, 3, -42, 6]]) { const g = new THREE.BoxGeometry(MM(th), MM(hh), w + MM(100)); g.rotateY(Math.atan2(-ez, ex)); g.translate(x + ex * sg * MM(off), y + MM(dy), z + ez * sg * MM(off)); g.deleteAttribute('uv'); parts.push(g.toNonIndexed()); } }
  const L2 = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W2 = w + MM(100);
  const nx = -(z1 - z0) / L2, nz = (x1 - x0) / L2;
  const put = (geo, ox, oy, oz) => { geo.rotateY(yaw); geo.translate(cx + ox, y + oy, cz + oz); geo.deleteAttribute('uv'); parts.push(geo.toNonIndexed()); };
  // the cap, the drips both sides, the joint strip at its end
  put(new THREE.BoxGeometry(L2, MM(2), W2), 0, MM(3), 0);
  for (const sd of [-1, 1]) put(new THREE.BoxGeometry(L2, MM(45), MM(2)), nx * sd * W2 / 2, -MM(20), nz * sd * W2 / 2);
  for (const sd of [-1, 1]) put(new THREE.BoxGeometry(L2, MM(3), MM(12)), nx * sd * (W2 / 2 - MM(6)), MM(-42), nz * sd * (W2 / 2 - MM(6)));
  const ex = (x1 - x0) / L2, ez = (z1 - z0) / L2; put(new THREE.BoxGeometry(MM(30), MM(3), W2), ex * (L2 / 2 - MM(15)), MM(5), ez * (L2 / 2 - MM(15)));
}
