import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { frameOf, wingShape, roofTop, stapleSpots, stapleMesh, rollOff, membSheet, MEMB } from '../world/pitched.js';
import { staple, stapled } from './fitJob.js';

// A roll of the roof's membrane laid (the owner, 444: «сделай анимацию раскатывание рулоном, но быстро, 1–3 сек на полосу»): the roll runs
// along the rafters, turning and getting thinner, the strip left behind it, the staple gun a rafter or two after it. One strip — one step of a
// FitJob (1–3 s by its length); the roof itself is not built anew while it goes: the strip is a mesh of its own, its far edge led by the roll.
// o: { roof, wi, f, P, span: [x0, x1, t0, t1], wins, back (from x1 to x0), under (what the last call gave: its staples go under), done }
const MM = 1 / 1000 / MODEL_SCALE, R0 = 80, THICK = 0.5, CORE = 38;   // (mm: the roll's radius, the membrane's thickness as wound, the tube's)
export const rollTime = (len, n) => Math.min(3, Math.max(1, 0.9 + 0.13 * len * MODEL_SCALE, n * 0.115));   // (len: model units; n staples)
export const rollLeft = (len) => Math.max(CORE + 4, Math.sqrt(R0 * R0 - len * MODEL_SCALE * 1000 * THICK / Math.PI));   // (mm: its radius with len unrolled)
let KIT = null;
// the roll's looks: outside the membrane's back, plain (it runs out from under the roll, the print up — so in the roll the print is inside), a
// few faint creases along it that show it turning; its ends: the turns, the wall of the cardboard tube, the dark hole in it
function kit() {
  if (KIT) return KIT;
  const n = 128, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const k = [9, 10, 52, 95, 96].includes(i) ? 0.92 : 1; d.set([220 * k, 223 * k, 225 * k, 255], i * 4); }
  const map = new THREE.DataTexture(d, n, 1); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const M = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o }), flat = (g) => g.rotateX(-Math.PI / 2);
  return (KIT = { skin: M(0xffffff, { map, roughness: 0.85 }), end: M(0xd4d8db), line: M(0x9aa1a7, { side: THREE.DoubleSide }), card: M(0x9a7650, { roughness: 0.95 }), hole: M(0x2a2420),
    tube: new THREE.CylinderGeometry(1, 1, 1, 28, 1, true), cyl: new THREE.CylinderGeometry(1, 1, 1, 28), disc: flat(new THREE.CircleGeometry(33 / CORE, 24)), ring: [0.62, 0.72, 0.82, 0.92].map((q) => flat(new THREE.RingGeometry(q - 0.007, q + 0.007, 32))) });
}
export function membRoll(app, { roof, wi, f, P, span, wins = [], back = false, under = null, done = null }) {
  const [x0, x1, t0, t1] = span, F = frameOf(f, P), sg = back ? -1 : 1, spots = stapleSpots(roof, wi, f, P, span, wins), pins = stapleMesh(F, spots, t0), S = pins && stapled(pins, spots), parts = pins ? [pins] : [];
  const a0 = Math.max(x0, P.xa(t0)), a1 = Math.min(x1, P.xb(t0)), from = back ? a1 : a0, len = Math.max(0, a1 - a0), D = rollTime(len, spots.length), top = Math.min(t1, P.L);
  // the strip: every point of it kept, those the roll has not come to drawn up to its line
  const sheet = membSheet(roof, wi, f, P, span, wins), rd = F.ex.clone().cross(F.et).dot(F.n) > 0 ? 1 : -1, V = [];
  if (sheet) { const uv = sheet.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) V.push([rd * uv.getX(i) * MEMB.roll * MM, t0 + uv.getY(i) * MEMB.roll * MM]); sheet.frustumCulled = false; sheet.castShadow = sheet.receiveShadow = true; parts.push(sheet); }
  const lead = (x) => { if (!sheet) return; const g = sheet.geometry.attributes; V.forEach(([vx, t], i) => { const q = back ? Math.min(P.xb(t), Math.max(vx, x)) : Math.max(P.xa(t), Math.min(vx, x)), p = F.pt(q, t, rollOff(t0, t)); g.position.setXYZ(i, p.x, p.y, p.z); g.uv.setX(i, rd * q / (MEMB.roll * MM)); }); g.position.needsUpdate = g.uv.needsUpdate = true; };
  // the roll: the membrane wound on a cardboard tube, its axis up the slope — as wide all the way (at a hip it hangs out over the edge, the strip is
  // cut along it); where another wing's roof rises over this plane, only as far as that
  const roll = new THREE.Group(), K = kit(), part = (g, m, to = roll) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; to.add(q); return q; }; roll.name = 'memb-roll';
  const skin = part(K.tube, K.skin), ends = part(K.cyl, K.end), core = part(K.cyl, K.card), faces = [-1, 1].map((e) => { const g = new THREE.Group(), turns = new THREE.Group(); if (e < 0) g.rotation.x = Math.PI; roll.add(g); g.add(turns); K.ring.forEach((q) => part(q, K.line, turns)); return { e, g, turns, hole: part(K.disc, K.hole, g) }; }); parts.push(roll);
  const shapes = roof.wings.map((q) => wingShape(roof, q)), far = 100 * MM, clear = (x, t) => shapes.length < 2 || [-R0 * MM, 0, R0 * MM].every((dx) => { const [a, d] = P.at(x + dx, t), y = f.top(a, d), p = f.W(a, d, y); return roofTop(roof, shapes, p[0], p[2], wi) <= y + 2 * MM; });
  const basis = new THREE.Matrix4().makeBasis(F.ex.clone().multiplyScalar(rd), F.et, F.n), q0 = new THREE.Quaternion().setFromRotationMatrix(basis), qs = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), st = roll.userData; Object.assign(st, { x: from, lead: Infinity, time: D, len: len * MODEL_SCALE * 1000, wide: [Infinity, 0], full: (top - t0) / MM, lift: 0 });
  let turn = 0, last = from;
  // (k: how far along; up: lifted off the roof, mm; over: carried past the strip's end, mm)
  const move = (k, up = 0, over = 0) => {
    const x = from + sg * len * k, R = rollLeft(len * k) * MM; let lo = t0, hi = top;
    if (shapes.length > 1) { while (hi - lo > far && !clear(x, hi)) hi -= far / 2; while (hi - lo > far && !clear(x, lo)) lo += far / 2; }
    turn += Math.abs(x - last) / R; last = st.x = x; st.R = R / MM; st.lift = up; const l = hi - lo; st.wide = [Math.min(st.wide[0], l / MM), Math.max(st.wide[1], l / MM)]; roll.visible = l > far;
    roll.quaternion.copy(q0).multiply(qs.setFromAxisAngle(Y, turn * sg * rd)); roll.position.copy(F.pt(x, (lo + hi) / 2, rollOff(t0, hi) + R + up * MM)).addScaledVector(F.ex, sg * over * MM);
    skin.scale.set(R, l, R); ends.scale.set(R * 0.97, l * 0.999, R * 0.97); core.scale.set(CORE * MM, l + 16 * MM, CORE * MM); lead(x);
    for (const q of faces) { q.turns.scale.set(R, 1, R); q.turns.position.y = 0.5 * MM - 8 * MM; q.g.position.y = q.e * (l / 2 + 8 * MM); q.hole.scale.set(CORE * MM, 1, CORE * MM); q.hole.position.y = 0.6 * MM; }
    if (under) back ? under.covered(x, Infinity) : under.covered(-Infinity, x);
  };
  // the staple gun after it: evenly over the time that is left
  const order = back ? spots.map((_, i) => spots.length - 1 - i) : spots.map((_, i) => i), T0 = 0.16, w = (1 - T0) / Math.max(1, spots.length); let was = null, at = 0;
  const shots = order.map((n) => { const p = F.pt(...spots[n], rollOff(t0, spots[n][1]) + 0.5 * MM), s = staple(app, p, F.n, 1, was, F.et, () => { S.shoot(n); st.lead = Math.min(st.lead, sg * (st.x - spots[n][0]) / MM); })[1]; was = p; return s; });
  let heard = 0;
  const step = [D, (u) => {
    if (u > 0 && heard < 1 + (u > 0.42)) { heard++; app.sfx?.play?.('fabric', { vol: 0.7, gap: 0.08 }); }
    // (put down on the roof, rolled out, what is left of it cut off and carried away over the edge while the last staples go in)
    const v = Math.min(1, Math.max(0, (u - 0.05) / 0.8)), e = Math.min(1, Math.max(0, (u - 0.87) / 0.12)), o = e * e * (3 - 2 * e); move(0.6 * v + 0.4 * v * v * (3 - 2 * v), u < 0.05 ? 150 * (1 - u / 0.05) ** 2 : 180 * o, 300 * o);
    while (at < shots.length && u >= T0 + at * w) { const k = u >= 1 ? 1 : Math.min(1, (u - T0 - at * w) / w); shots[at](k); if (k < 1) break; at++; }
    if (u >= 1) { roll.visible = false; if (sheet) sheet.visible = false; done?.(); }
  }];
  move(0, 150);
  return { parts, step, covered: S ? S.covered : () => {} };
}
