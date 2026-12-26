import * as THREE from 'three';
import { wallUnits } from './timberWalls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { loadModel } from './machines/models.js';
import { POOL, PW, deckRing, embeds, floorTopY, rimY, worldBox, waterMax } from './pool.js';
import { PROPS } from './siteProps.js';
import { PLANTS } from './plants.js';
import { kerbOuter } from './garden.js';

// What a pool works with (the owner, 2026-12-23: «Делай» — the realist's list 431): the ladder over the coping, the pump and the sand filter on
// their own pad beyond the terrace, the PVC pipes from the skimmers and to the inlets round the bowl (in the gap, until it is filled back).
//   r.ladder = { side, a }   (the coping's side 0…3, along it, mm)
//   r.eq = { s, t, q }       (the pad's middle in the pool's frame, mm; q 1 — its long side across)
const M = 1 / MODEL_SCALE, V = THREE.Vector3;
export const EQ = { L: 1500, W: 800, H: 100 };

// ---- the ladder ----
const sideLen = (r, side) => (side % 2 ? r.W : r.L);
// where it may stand on a side: ≥ 500 from the corners, clear of the skimmers, the inlets, the lights
export function fitLadder(r, side, a) {
  const L = sideLen(r, side), E = embeds(r), no = [...E.skim, ...E.inlet, ...E.light].filter((e) => e.face === side + 1).map((e) => [e.a, (e.w || 290) / 2 + 330]), ok = (x) => x >= 500 && x <= L - 500 && !no.some(([c, h]) => Math.abs(x - c) < h);
  for (let d = 0; d < L; d += 50) for (const x of [a - d, a + d]) if (ok(x)) return { side, a: Math.round(x) };
  return null;
}
// the side under the finger, along it
export function ladderNear(r, s, t) { const [side, a] = [[0, s, Math.abs(t)], [1, t, Math.abs(r.L - s)], [2, r.L - s, Math.abs(r.W - t)], [3, r.W - t, Math.abs(s)]].sort((p, q) => p[2] - q[2])[0]; return fitLadder(r, side, a); }
const sideP = (r, side, a, c) => [[a, -c], [r.L + c, a], [r.L - a, r.W + c], [-c, r.W - a]][side];

// a group in the pool's frame: x along the bowl, z across, y over the slab, metres
function frame(r) { const g = new THREE.Group(), [x, z] = PW(r, 0, 0); g.position.set(x, floorTopY(r), z); g.rotation.y = Math.atan2(-r.u[1], r.u[0]); g.scale.setScalar(M); return g; }
const topOf = (r) => (rimY(r) - floorTopY(r)) / M, groundOf = (r) => (r.g - floorTopY(r)) / M;

// (the model: its bumpers at z = +0,030 against the wall, its flanges' underside at y = 1,105 on the coping, the flanges at ±0,27)
export function buildLadder(r, wet, done = null) {
  const g = frame(r), { side, a } = r.ladder, h = new THREE.Group(), [s0, t0] = sideP(r, side, a, 0), [s1, t1] = sideP(r, side, a, 1);
  h.position.set((s0 - (s1 - s0) * 38) / 1000, topOf(r) - 1.105, (t0 - (t1 - t0) * 38) / 1000); h.rotation.y = Math.atan2(s1 - s0, t1 - t0); g.add(h);
  loadModel('garden/pool_ladder').then(({ scene }) => { scene.traverse((o) => { if (o.isMesh) { o.material = wet(o.material.clone()); o.geometry = o.geometry.clone(); if (o.material.metalness > 0.8) { o.material.roughness = 0.24; o.material.color.setRGB(0.78, 0.79, 0.8); } } }); h.add(scene); g.userData.ready = true; done?.(); }).catch(() => {});
  return g;
}
export function ladderFeet(r) { const { side, a } = r.ladder, y = rimY(r); return [-270, 270].map((d) => { const [x, z] = PW(r, ...sideP(r, side, a + d, 85)); return new V(x, y, z); }); }

// ---- the pump and the filter ----
export const eqRect = (e) => { const [a, b] = e.q ? [EQ.W, EQ.L] : [EQ.L, EQ.W]; return [e.s - a / 2, e.t - b / 2, e.s + a / 2, e.t + b / 2]; };
export const eqBox = (r) => worldBox(r, eqRect(r.eq));
export const tankR = (r) => (r.L * r.W * waterMax(r) / 1e9 > 32 ? 0.3 : 0.25);   // (the water over it some 40 m an hour, the bowl through it in 4–5 hours)

const MAT = {}, mat = (k, o) => MAT[k] || (MAT[k] = new THREE.MeshStandardMaterial(o));
const pvc = () => mat('pvc', { color: 0x777b80, roughness: 0.45 }), black = () => mat('black', { color: 0x1c1d1f, roughness: 0.5 }), blue = () => mat('blue', { color: 0x24507f, roughness: 0.32 }), red = () => mat('red', { color: 0xb3261e, roughness: 0.45 });
const cyl = (R, h, x, y, z, R2 = R, n = 20) => new THREE.CylinderGeometry(R2, R, h, n).translate(x, y + h / 2, z);
// a pipe Ø50 through the points: straight runs, an elbow with its sockets at each turn
const RP = 0.025;
function run(P, list) {
  const p = P.map((q) => new V(...q)), up = new V(0, 1, 0), put = (R, l, at, d) => { const g = new THREE.CylinderGeometry(R, R, l, 14); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d)); list.push(g.translate(at.x, at.y, at.z)); };
  for (let i = 1; i < p.length; i++) { const d = p[i].clone().sub(p[i - 1]), l = d.length(); if (l < 1e-4) continue; d.divideScalar(l); put(RP, l, p[i - 1].clone().addScaledVector(d, l / 2), d); if (l > 0.12) { if (i > 1) put(RP * 1.28, 0.05, p[i - 1].clone().addScaledVector(d, 0.045), d); if (i < p.length - 1) put(RP * 1.28, 0.05, p[i].clone().addScaledVector(d, -0.045), d); } if (i < p.length - 1) list.push(new THREE.SphereGeometry(RP * 1.28, 12, 10).translate(p[i].x, p[i].y, p[i].z)); }
}
const mesh = (list, m) => { const o = new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), m); o.castShadow = o.receiveShadow = true; return o; };
// the parts come one after another: show(u) — the pipes, the pad, the filter, the pump, what joins them
export function buildEq(r, done = null) {
  const g = frame(r), gy = groundOf(r), e = r.eq, T = tankR(r), k = T / 0.25, h = new THREE.Group(), parts = {}; h.position.set(e.s / 1000, gy, e.t / 1000); h.rotation.y = e.q ? -Math.PI / 2 : 0; g.add(h);
  const y0 = EQ.H / 1000, tx = 0.72 - T - 0.03, add = (n, o, to = h) => { (parts[n] = parts[n] || []).push(o); to.add(o); };
  add('pad', mesh([new THREE.BoxGeometry(EQ.L / 1000, y0 + 0.12, EQ.W / 1000).translate(0, (y0 - 0.12) / 2, 0)], mat('pad', { color: 0xa3a19a, roughness: 0.92 })));
  // the filter: a wound polyester tank on its foot, the six-way valve on its neck, the gauge
  const prof = [[0.17, 0.05], [0.215, 0.09], [0.242, 0.15], [0.25, 0.22], [0.25, 0.5], [0.24, 0.57], [0.21, 0.635], [0.16, 0.685], [0.1, 0.71], [0.085, 0.72]].map(([x, y]) => new THREE.Vector2(x * k, y)), tank = new THREE.Group(); tank.position.set(tx, y0, 0);
  tank.add(mesh([new THREE.LatheGeometry(prof, 36), new THREE.TorusGeometry(0.2505 * k, 0.004, 6, 36).rotateX(Math.PI / 2).translate(0, 0.36, 0)], blue()));
  tank.add(mesh([cyl(0.2 * k, 0.07, 0, 0, 0, 0.18 * k, 32), cyl(0.11, 0.03, 0, 0.715, 0, 0.11, 28), cyl(0.085, 0.12, 0, 0.745, 0, 0.08, 28), cyl(0.09, 0.02, 0, 0.865, 0, 0.075, 28), new THREE.BoxGeometry(0.2, 0.022, 0.034).rotateY(0.7).translate(0.03, 0.9, 0.02), ...[[1, 0], [-1, 0], [0, 1]].map(([a, b]) => new THREE.CylinderGeometry(0.036, 0.036, 0.06, 14).rotateZ(a ? Math.PI / 2 : 0).rotateX(b ? Math.PI / 2 : 0).translate(a * 0.1, 0.8, b * 0.1))], black()));
  tank.add(mesh([new THREE.CylinderGeometry(0.028, 0.028, 0.02, 18).rotateX(Math.PI / 2).translate(0.045, 0.84, 0.095)], mat('dial', { color: 0xeceae2, roughness: 0.4 }))); add('tank', tank);
  // the pump: its strainer pot before it (a clear lid), the motor towards the filter
  const pump = new THREE.Group(), px = -0.18; pump.position.set(px, y0, 0); pump.add(mesh([cyl(0.075, 0.2, -0.345, 0.03, 0, 0.085, 24), cyl(0.098, 0.03, -0.345, 0.23, 0, 0.098, 24), cyl(0.09, 0.03, -0.345, 0, 0, 0.075, 24), new THREE.CylinderGeometry(0.036, 0.036, 0.07, 14).rotateZ(Math.PI / 2).translate(-0.255, 0.135, 0)], black()), mesh([cyl(0.078, 0.02, -0.345, 0.26, 0, 0.07, 24)], mat('lid', { color: 0x9fb4bd, roughness: 0.12, metalness: 0.1 })));
  loadModel('garden/pool_pump').then(({ scene }) => { scene.rotation.y = Math.PI / 2; scene.traverse((o) => { if (o.isMesh) { o.geometry = o.geometry.clone(); o.material = o.material.clone(); o.material.metalness = Math.min(o.material.metalness, 0.35); } }); pump.add(scene); done?.(); }).catch(() => {}); add('pump', pump);
  // the pipes over the pad: up from the ground to the strainer, from the pump to the valve, from the valve back to the ground; a ball valve on each
  const sx = -0.69, dx = px - 0.1, list = [], hand = [], valve = (x, y, z, flat = false) => { list.push(new THREE.SphereGeometry(0.043, 14, 12).translate(x, y, z)); hand.push(flat ? new THREE.BoxGeometry(0.022, 0.016, 0.11).translate(x, y + 0.055, z + 0.03) : new THREE.BoxGeometry(0.016, 0.022, 0.11).translate(x, y, z + 0.07)); };
  run([[sx, -0.1, 0.28], [sx, y0 + 0.135, 0.28], [px - 0.345, y0 + 0.135, 0.28], [px - 0.345, y0 + 0.135, 0.07]], list); valve(px - 0.345, y0 + 0.135, 0.17, true);
  run([[dx, y0 + 0.27, 0], [dx, y0 + 0.8, 0], [tx - 0.12, y0 + 0.8, 0]], list); run([[tx, y0 + 0.8, 0.12], [tx, y0 + 0.8, 0.33], [tx, -0.1, 0.33]], list); valve(tx, y0 + 0.45, 0.33);
  add('join', mesh(list, pvc())); add('join', mesh(hand, red()));
  // the pipes round the bowl (seen until the gap is filled): the skimmers' line, the inlets' line, both the short way to the pad
  if (!r.filled) { const l = ringPipes(r); if (l.length) add('ring', mesh(l, pvc()), g); }
  const lift = (n, u, d) => { for (const o of parts[n] || []) { o.visible = u > 0; o.position.y = (n === 'tank' || n === 'pump' ? y0 : 0) + d * (1 - Math.min(1, u)) ** 2; } };
  g.userData.show = (u) => { for (const o of parts.ring || []) { o.visible = u > 0; const n = o.geometry.attributes.position.count; o.geometry.setDrawRange(0, Math.floor(n / 3 * Math.min(1, u / 0.4)) * 3); } lift('pad', u >= 0.42 ? 1 : 0, 0); lift('tank', (u - 0.45) / 0.18, 0.7); lift('pump', (u - 0.63) / 0.14, 0.5); lift('join', u >= 0.8 ? 1 : 0, 0); for (const o of (parts.join || []).slice(0, 1)) o.geometry.setDrawRange(0, u >= 1 ? Infinity : Math.max(0, Math.floor(o.geometry.attributes.position.count / 3 * (u - 0.8) / 0.2) * 3)); };
  return g;
}
function ringPipes(r) {
  const list = [], E = embeds(r), H = groundOf(r), T = POOL.T / 1000, pad = [r.eq.s / 1000, r.eq.t / 1000];
  for (const [side, set, off, y, dz] of [[2, E.skim, 0.09, H - 0.42, -0.2], [0, E.inlet, 0.17, H - 0.56, 0.2]]) {
    const e = T + off, L = r.L / 1000 + 2 * e, W = r.W / 1000 + 2 * e, per = 2 * (L + W), at = (d) => { d = ((d % per) + per) % per; return d < L ? [d - e, -e] : d < L + W ? [L - e, d - L - e] : d < 2 * L + W ? [L - e - (d - L - W), W - e] : [-e, W - e - (d - 2 * L - W)]; };
    // (the ring round the bowl by its length: the corners at 0, L, L + W, 2L + W)
    const c = [0, L, L + W, 2 * L + W, per], base = side ? L + W : 0, ds = set.map((q) => base + e + q.a / 1000).sort((a, b) => a - b), [d0, d1] = [ds[0], ds.at(-1)], gx = [pad[0], pad[1] + dz], near = (() => { let b = [1e9, 0]; for (let d = 0; d < per; d += 0.05) { const [x, z] = at(d), q = Math.hypot(x - gx[0], z - gx[1]); if (q < b[0]) b = [q, d]; } return b[1]; })();
    const walk = (a, b) => { const pts = [at(a)], cs = [...c, ...c.map((v) => v + per), ...c.map((v) => v - per)].sort((p, q) => p - q); for (const v of b > a ? cs : cs.reverse()) if ((v - a) * (b - a) > 1e-6 && (b - v) * (b - a) > 1e-6) pts.push(at(v)); pts.push(at(b)); return pts; };
    const fwd = ((near - d1) % per + per) % per, back = ((d0 - near) % per + per) % per, inside = near >= d0 && near <= d1, line = inside ? [walk(d0, d1), [at(near)]] : fwd <= back ? [walk(d0, d1 + fwd)] : [walk(d1, d0 - back)], end = line.at(-1).at(-1);
    run(line[0].concat(inside ? [] : [gx]).map(([x, z]) => [x, y, z]), list); if (inside) run([[...end], gx].map(([x, z]) => [x, y, z]), list);
    // (a branch to each of them out of the wall)
    for (const q of set) { const [x, z] = at(base + e + q.a / 1000), w = side ? r.W / 1000 + T - 0.02 : -T + 0.02, b = q.b / 1000; run([[x, y, z], [x, b, z], [x, b, w]], list); }
  }
  return list;
}

// ---- is the ground free? (box [x0, z0, x1, z1] in metres; props: false — the site's own things do not count: they are moved aside) ----
const over = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m, toM = (b) => b.map((v) => v / M), dot = (x, z, r) => [x / M - r, z / M - r, x / M + r, z / M + r];
export function busy(app, b, { props = true, g = null, skip = null } = {}) {
  const t = app.terrain, O = app.objects; if (b[0] < -t.halfX / M + 0.1 || b[2] > t.halfX / M - 0.1 || b[1] < -t.halfZ / M + 0.1 || b[3] > t.halfZ / M - 0.1) return true;
  for (const u of wallUnits(O)) if (u.p && over(b, dot(u.p[0], u.p[2], 0.3))) return true;
  if (props) { for (const r of O.all('siteprop')) if (over(b, dot(r.x, r.z, Math.hypot(...(PROPS[r.kind]?.foot || [1000, 1000])) / 2000))) return true; for (const r of O.all('stock')) if (over(b, dot(r.x, r.z, 0.8))) return true; for (const r of O.all('formpile')) if (over(b, dot(r.x, r.z, 1.8))) return true; }
  for (const r of O.all('plant')) if (over(b, dot(r.x, r.z, PLANTS[r.kind]?.grp === 'tree' ? 0.6 : 0.25))) return true;
  for (const r of O.all('fence')) for (let i = 1; i < (r.pts?.length || 0); i++) { const [x0, z0] = r.pts[i - 1], [x1, z1] = r.pts[i], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / M / 0.3); for (let k = 0; k <= n; k++) if (over(b, dot(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, 0.05))) return true; }
  if (g != null) for (const r of O.all('path')) for (const q of kerbOuter(r)) { const P = q.p || q, xs = P.map((v) => v[0] / M), zs = P.map((v) => v[1] / M); if (props !== 'dig' && over(b, [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], 0.05)) return true; }
  const L = app.machineTool?.loader; if (L?.loaded && L.root?.visible && over(b, dot(L.x, L.z, 1.6))) return true;
  for (const r of O.all('pool')) if (r.id !== skip && over(b, toM(worldBox(r, [-900, -900, r.L + 900, r.W + 900])))) return true;
  if (g != null) for (let x = b[0]; x <= b[2] + 1e-6; x += (b[2] - b[0]) / Math.ceil((b[2] - b[0]) / 0.3)) for (let z = b[1]; z <= b[3] + 1e-6; z += (b[3] - b[1]) / Math.ceil((b[3] - b[1]) / 0.3)) { if (t.conc[t.index(x * M, z * M)] > 1e-6 || Math.abs(t.heightAt(x * M, z * M) - g) > 0.35 * M) return true; }
  return false;
}
// the pad for the pump and the filter: along the terrace's outer edge (W — its width), the nearest free place to `hint` (world), else the farthest
// from the house; null — nowhere
export function eqPlace(app, r, W = r.base?.w || 1500, hint = null, avoid = []) {
  const R = deckRing(r, W), D = [R[0][0], R[0][1], R[1][2], R[1][3]], gap = 150, U = wallUnits(app.objects).filter((u) => u.p), mid = U.length ? [U.reduce((s, u) => s + u.p[0], 0) / U.length, U.reduce((s, u) => s + u.p[2], 0) / U.length] : null, list = [], ext = [...(r.base?.ext || []), ...avoid];
  for (const q of [0, 1]) for (const sg of [0, 1]) { const [a, b] = q ? [D[1], D[3]] : [D[0], D[2]], c = q ? (sg ? D[2] + gap + EQ.W / 2 : D[0] - gap - EQ.W / 2) : sg ? D[3] + gap + EQ.W / 2 : D[1] - gap - EQ.W / 2; for (let v = a + EQ.L / 2; v <= b - EQ.L / 2 + 1; v += 250) { const e = q ? { s: c, t: v, q } : { s: v, t: c, q }, [x, z] = PW(r, e.s, e.t), d = hint ? Math.hypot(x - hint[0], z - hint[1]) : mid ? -Math.hypot(x - mid[0], z - mid[1]) : v; list.push([d, e]); } }
  for (const [, e] of list.sort((p, q) => p[0] - q[0])) { const k = eqRect(e); if (ext.some((x) => over(k, x, 100))) continue; if (busy(app, toM(worldBox(r, k)).map((v, i) => v + (i < 2 ? -0.05 : 0.05)), { g: r.g, skip: r.id })) continue; return { s: Math.round(e.s), t: Math.round(e.t), q: e.q }; }
  return null;
}
export { toM };
