import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { frameOf, stapleSpots, stapleMesh, rollOff, membSheet, membMat, MEMB } from '../world/pitched.js';
import { staple, stapled } from './fitJob.js';

// A roll of the roof's membrane laid (the owner, 444: «сделай анимацию раскатывание рулоном, но быстро, 1–3 сек на полосу»): the roll runs
// along the rafters, turning and getting thinner, the strip left behind it, the staple gun a rafter or two after it. One strip — one step of a
// FitJob (1–3 s by its length); the roof itself is not built anew while it goes: the strip is a mesh of its own, its far edge led by the roll.
// o: { roof, wi, f, P, span: [x0, x1, t0, t1], wins, back (from x1 to x0), under (what the last call gave: its staples go under), done }
const MM = 1 / 1000 / MODEL_SCALE, R0 = 80, R1 = 50, CORE = 38;
export const rollTime = (len, n) => Math.min(3, Math.max(1, 0.9 + 0.13 * len * MODEL_SCALE, n * 0.115));   // (len: model units; n staples)
let _card = null, _end = null;
export function membRoll(app, { roof, wi, f, P, span, wins = [], back = false, under = null, done = null }) {
  const [x0, x1, t0, t1] = span, F = frameOf(f, P), sg = back ? -1 : 1, spots = stapleSpots(roof, wi, f, P, span, wins), pins = stapleMesh(F, spots, t0), S = pins && stapled(pins, spots), parts = pins ? [pins] : [];
  const a0 = Math.max(x0, P.xa(t0)), a1 = Math.min(x1, P.xb(t0)), from = back ? a1 : a0, len = Math.max(0, a1 - a0), D = rollTime(len, spots.length), top = Math.min(t1, P.L);
  // the strip: every point of it kept, those the roll has not come to drawn up to its line
  const sheet = membSheet(roof, wi, f, P, span, wins), rd = F.ex.clone().cross(F.et).dot(F.n) > 0 ? 1 : -1, V = [];
  if (sheet) { const uv = sheet.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) V.push([rd * uv.getX(i) * MEMB.roll * MM, t0 + uv.getY(i) * MEMB.roll * MM]); sheet.frustumCulled = false; sheet.castShadow = sheet.receiveShadow = true; parts.push(sheet); }
  const lead = (x) => { if (!sheet) return; const g = sheet.geometry.attributes; V.forEach(([vx, t], i) => { const q = back ? Math.min(P.xb(t), Math.max(vx, x)) : Math.max(P.xa(t), Math.min(vx, x)), p = F.pt(q, t, rollOff(t0, t)); g.position.setXYZ(i, p.x, p.y, p.z); g.uv.setX(i, rd * q / (MEMB.roll * MM)); }); g.position.needsUpdate = g.uv.needsUpdate = true; };
  // the roll: the membrane wound on a cardboard tube, its axis up the slope, as long as the roof goes there (a hip's edge cuts it)
  const roll = new THREE.Group(), geo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true), cap = new THREE.CylinderGeometry(1, 1, 1, 28), tube = new THREE.CylinderGeometry(1, 1, 1, 18); roll.name = 'memb-roll';
  { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.33); }
  const skin = new THREE.Mesh(geo, membMat()), ends = new THREE.Mesh(cap, _end ||= new THREE.MeshStandardMaterial({ color: 0xaeb4ba, roughness: 0.9 })), core = new THREE.Mesh(tube, _card ||= new THREE.MeshStandardMaterial({ color: 0x9a7650, roughness: 0.95 }));
  for (const m of [skin, ends, core]) { m.castShadow = m.receiveShadow = true; roll.add(m); } parts.push(roll);
  const basis = new THREE.Matrix4().makeBasis(F.ex.clone().multiplyScalar(rd), F.et, F.n), q0 = new THREE.Quaternion().setFromRotationMatrix(basis), qs = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), st = roll.userData; Object.assign(st, { x: from, lead: Infinity, time: D });
  let turn = 0, last = from;
  const move = (k) => {
    const x = from + sg * len * k, R = Math.sqrt(R0 * R0 + (R1 * R1 - R0 * R0) * k) * MM; let lo = t0, hi = top; const inn = (t) => x > P.xa(t) - 1e-6 && x < P.xb(t) + 1e-6; while (hi - lo > 50 * MM && !inn(hi)) hi -= 25 * MM;
    turn += Math.abs(x - last) / R; last = st.x = x; st.R = R / MM; roll.quaternion.copy(q0).multiply(qs.setFromAxisAngle(Y, turn * sg * rd)); roll.position.copy(F.pt(x, (lo + hi) / 2, rollOff(t0, hi) + R));
    const l = hi - lo; skin.scale.set(R, l, R); ends.scale.set(R * 0.97, l * 0.999, R * 0.97); core.scale.set(CORE * MM, l + 16 * MM, CORE * MM); lead(x);
    if (under) back ? under.covered(x, Infinity) : under.covered(-Infinity, x);
  };
  // the staple gun after it: evenly over the time that is left
  const order = back ? spots.map((_, i) => spots.length - 1 - i) : spots.map((_, i) => i), T0 = 0.16, w = (1 - T0) / Math.max(1, spots.length); let was = null, at = 0;
  const shots = order.map((n) => { const p = F.pt(...spots[n], rollOff(t0, spots[n][1]) + 0.5 * MM), s = staple(app, p, F.n, 1, was, F.et, () => { S.shoot(n); st.lead = Math.min(st.lead, sg * (st.x - spots[n][0]) / MM); })[1]; was = p; return s; });
  let heard = 0;
  const step = [D, (u) => {
    if (u > 0 && heard < 1 + (u > 0.42)) { heard++; app.sfx?.play?.('fabric', { vol: 0.7, gap: 0.08 }); }
    const v = Math.min(1, u / 0.86); move(0.6 * v + 0.4 * v * v * (3 - 2 * v));
    while (at < shots.length && u >= T0 + at * w) { const k = u >= 1 ? 1 : Math.min(1, (u - T0 - at * w) / w); shots[at](k); if (k < 1) break; at++; }
    if (u >= 1) { roll.visible = false; if (sheet) sheet.visible = false; done?.(); }
  }];
  if (sheet) { sheet.visible = true; } move(0);
  return { parts, step, covered: S ? S.covered : () => {} };
}
