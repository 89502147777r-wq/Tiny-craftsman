import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { CELL, OFF, cellsOf, ck, recOf } from './facade.js';
import { projectOf, secOf } from '../core/projects.js';
import { isDoor, DOORS } from './doors.js';

// What hangs on the outside of a wall by a door (447, the owner: each section of the row its own colour, a canopy and a number at its door):
//   number { door (id), o: [x, z] on the masonry, y (its middle), nrm: out of the wall, n: '12' }
// and how thick the facade is under it: a canopy, a number are screwed on over the plaster, on spacers through the insulation — they were
// left inside the 108 mm of it. The record keeps the masonry's face; the thickness is asked for when it is drawn, so a facade made after comes under it.
const S = MODEL_SCALE, MM = (v) => v / 1000 / S;
export const NUMBER = { w: 320, h: 220, t: 4, gap: 12, up: 1650, off: 330, usd: 45 };

const holds = (s, a, y) => { const q = typeof s[4] === 'number' && s.length !== 5 ? [s[4], s[1], s[5], s[3]] : s, e = MM(60); return a > q[0] - e && a < q[2] + e && y > q[1] - e && y < q[3] + e; };
export function skinAt(app, o, nrm, y, done = false) {   // (done: only a finished one — the plaster, the panels)
  const recs = app.objects.all('facade'); if (!recs.length) return 0; let best = 0;
  for (const F of app.wallView.facadeFaces()) {
    if (F.isRev || F.ceil || F.M || F.sg * (F.nx * nrm[0] + F.nz * nrm[1]) < 0.99) continue; const a = o[0] * F.ux + o[1] * F.uz, p = o[0] * F.nx + o[1] * F.nz;
    if (Math.abs(p - F.P) > MM(60) || a < F.a0 || a > F.a1 || y < F.y0 || y > F.y1) continue; const r = recOf(recs, F); if (!r) continue;
    const k = ck(Math.floor(a / CELL), Math.floor(y / CELL)), at = (L) => (L || []).some((s) => holds(s, a, y)), coat = Object.values(r.pl || {}).some((c) => cellsOf(c).has(k)) || (!done && cellsOf(r.glue).has(k)), board = !done && at(r.eps);
    const d = at(r.vp) ? OFF.vent : at(r.pan) ? OFF.pan : coat ? (r.bare ? OFF.fin - OFF.eps : OFF.fin) : board || (!done && at(r.mw)) ? OFF.eps : 0; if (d) best = Math.max(best, d + (F.P - p) * F.sg);
  }
  return best;
}

// the numbers along the street: a plot has three of its own (even ones, a row of three takes them all) — from the left as one looks at it from the street
export function numberOf(app, door) {
  const p = projectOf(app), n0 = 10 + 6 * (app.levels?.lot ?? 0); if (!p?.secs) return String(n0);
  const i = Math.max(0, secOf(p, door.x)); return String(n0 + 2 * (p.secs.length - 1 - i));
}
export const frontDoors = (app) => app.objects.all('window').filter((w) => isDoor(w.key) && !DOORS[w.key].garage);
// its place: beside the door at the height of the eyes, on the side with more bare wall (away from the windows); null — no room on either
// at: { o, u, nrm } — the wall by the door (porch.js canopyFor)
export function numberFor(app, door, at) {
  const { o, u, nrm } = at, faces = app.wallView.facadeFaces().filter((F) => !F.isRev && !F.ceil && !F.M && F.sg * (F.nx * nrm[0] + F.nz * nrm[1]) > 0.99 && Math.abs(o[0] * F.nx + o[1] * F.nz - F.P) < MM(60)), y = door.y + MM(NUMBER.up);
  const near = app.objects.all('window').filter((w) => w !== door && w.y < y + MM(200) && w.y + MM(w.h) > y - MM(200) && Math.abs((w.x - o[0]) * nrm[0] + (w.z - o[1]) * nrm[1]) < MM(500)).map((w) => [(w.x - o[0]) * u[0] + (w.z - o[1]) * u[1], MM(w.w / 2)]);
  const side = (s) => { const d = s * MM(door.w / 2 + NUMBER.off), x = o[0] + u[0] * d, z = o[1] + u[1] * d, half = MM(NUMBER.w / 2); let free = MM(3000);
    for (const [q, h] of near) free = Math.min(free, (q - d) * s > 0 ? (q - d) * s - h - half : free); if (faces.length) { const F = faces.find((f) => { const a = x * f.ux + z * f.uz; return a > f.a0 + half + MM(40) && a < f.a1 - half - MM(40) && y > f.y0 && y < f.y1; }); if (!F) return null; }
    return free > MM(60) ? { d, x, z, free } : null; };
  const best = [side(1), side(-1)].filter(Boolean).sort((a, b) => b.free - a.free)[0]; if (!best) return null;
  return { o: [+best.x.toFixed(6), +best.z.toFixed(6)], y: +y.toFixed(6), nrm };
}

const _tex = new Map();
function digits(n) {
  if (_tex.has(n)) return _tex.get(n); const c = document.createElement('canvas'); c.width = 640; c.height = 440; const g = c.getContext('2d');
  g.fillStyle = '#2b2e31'; g.fillRect(0, 0, 640, 440); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.035)`; g.fillRect(Math.random() * 640, Math.random() * 440, 2, 2); }   // (the powder coat's grain)
  g.fillStyle = '#f1f0ea'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; let px = 330; do { g.font = `600 ${px}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`; px -= 10; } while (g.measureText(n).width > 480);
  const m = g.measureText(n); g.fillText(n, 320, 220 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; _tex.set(n, t); return t;
}
// the plate: folded aluminium, powder-coated, on four spacers with cap screws; the figures 140 high. In its frame: x along the wall, z out of it
export function numberMesh(r) {
  const G = new THREE.Group(), { w, h, t, gap } = NUMBER; G.position.set(r.o[0], r.y, r.o[1]); G.rotation.y = Math.atan2(r.nrm[0], r.nrm[1]);
  const steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.25, metalness: 0.95 }), edge = new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.55, metalness: 0.1 }), face = new THREE.MeshStandardMaterial({ map: digits(String(r.n)), roughness: 0.55, metalness: 0.1 });
  const four = (geo, z) => { const m = new THREE.InstancedMesh(geo, steel, 4), at = new THREE.Matrix4(); geo.rotateX(Math.PI / 2); [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([x, y], i) => m.setMatrixAt(i, at.makeTranslation(MM(x * (w / 2 - 20)), MM(y * (h / 2 - 20)), MM(z)))); return m; };
  const plate = new THREE.Mesh(new THREE.BoxGeometry(MM(w), MM(h), MM(t)), [edge, edge, edge, edge, face, edge]); plate.position.z = MM(gap + t / 2); const parts = { posts: four(new THREE.CylinderGeometry(MM(7), MM(7), MM(gap), 12), gap / 2), plate: new THREE.Group() }; parts.plate.add(plate, four(new THREE.CylinderGeometry(MM(7), MM(7), MM(4), 14), gap + t + 2)); G.add(parts.posts);
  G.add(parts.plate); G.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); G.userData.parts = parts; return G;
}
