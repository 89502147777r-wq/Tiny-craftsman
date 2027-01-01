// A four-legged animal moved by numbers, not clips: the feet stand where they are put (two-bone IK), the body, neck, head, ears and tail follow. Bones: scripts/shorts/quad-rig.py. Faces +z of its root.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), PI = Math.PI, X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), sm = (u) => { u = cl(u); return u * u * (3 - 2 * u); };
const LEGS = [['thiL', 'shiL', 'fooL', 0, 1], ['uppL', 'lowL', 'pawL', 0.25, -1], ['thiR', 'shiR', 'fooR', 0.5, 1], ['uppR', 'lowR', 'pawR', 0.75, -1]];   // the order of a walk: hind, then the fore of the same side; which way the joint bends
const clone = (src) => { const map = new Map(), dst = src.clone(), walk = (a, b) => { map.set(a, b); a.children.forEach((c, i) => walk(c, b.children[i])); }; walk(src, dst); src.traverse((o) => { if (o.isSkinnedMesh) { const c = map.get(o); c.skeleton = o.skeleton.clone(); c.skeleton.bones = o.skeleton.bones.map((b) => map.get(b)); c.bind(c.skeleton, o.bindMatrix.clone()); } }); return dst; };
export class Quad {
  constructor(gltf, { k = 1, tint, head = 1, ears = 1, tail = 1, body = 1, legs = 1, stride = 0.42, lift = 0.05, stand, amble = 0.25, sway = 1 } = {}) {
    this.root = new THREE.Group(); this.m = clone(gltf.scene); this.root.add(this.m); this.k = k; this.root.scale.setScalar(k); this.stride = stride; this.lift = lift; this.amble = amble; this.sway = sway; this.B = {}; this.R = {};
    this.m.traverse((o) => { if (o.isBone) this.B[o.name] = o; if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.material = o.material.clone(); o.material.metalness = 0; o.material.roughness = 0.85; if (tint) tint(o.material); this.mesh = o; } });
    const s0 = this.root.scale.x; this.root.scale.setScalar(1); this.root.updateMatrixWorld(true);
    if (body !== 1 || legs !== 1) { const B = this.B, y0 = B.hips.getWorldPosition(V()).y, f0 = B.fooL.getWorldPosition(V()).y; for (const n of ['spine1', 'spine2', 'chest', 'neck']) B[n].position.multiplyScalar(n === 'neck' ? 0.8 : body); for (const n of ['lowL', 'lowR', 'pawL', 'pawR', 'shiL', 'shiR', 'fooL', 'fooR']) B[n].position.multiplyScalar(legs); this.root.updateMatrixWorld(true); const d = B.fooL.getWorldPosition(V()).y - f0, h = B.hips.getWorldPosition(V()); h.y -= d; B.hips.position.copy(B.hips.parent.worldToLocal(h)); this.root.updateMatrixWorld(true); } for (const n in this.B) { const b = this.B[n]; this.R[n] = { p: b.position.clone(), q: b.quaternion.clone(), wp: b.getWorldPosition(V()), wq: b.getWorldQuaternion(Q()) }; } this.root.scale.setScalar(s0);
    this.B.head.scale.setScalar(head); for (const s of 'LR') this.B['ear' + s].scale.setScalar(ears); this.B.tail1.scale.setScalar(tail); this.headK = head;
    this.L = LEGS.map(([a, b, c, ph, bend]) => { const A = this.R[a].wp, B = this.R[b].wp, C = this.R[c].wp, la = A.distanceTo(B), lb = B.distanceTo(C); return { a, b, c, ph: ph === 0.25 ? amble : ph === 0.75 ? 0.5 + amble : ph, bend, la, lb, side: a.endsWith('L') ? 1 : -1, fore: bend < 0, A, C, lx: stand ?? (Math.abs(A.x) * 0.92), foot: C.y }; });
    const H = this.R.hips.wp, Cn = this.R.chest.wp; this.len = Cn.z - H.z; for (const l of this.L) { l.z0 = l.fore ? l.A.z + 0.01 : l.A.z - 0.02; l.la *= 1; }
  }
  setW(b, w) { b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(w)); b.updateMatrixWorld(true); }
  // rotate a bone about axes of the root
  turn(n, ax, a) { if (Math.abs(a) < 1e-4) return; const b = this.B[n], w = Q().setFromAxisAngle(ax.clone().applyQuaternion(this.rq), a); this.setW(b, w.multiply(b.getWorldQuaternion(Q()))); }
  aim(b, n, from, to) { this.setW(b, Q().setFromUnitVectors(from, to).multiply(this.rq.clone().multiply(this.R[n].wq))); }
  // o: s way gone (m), w how much of a walk 0…1, drop the body lower (m), pitch + the chest up, bend sideways, neck / head pitch (+ up), yaw / roll of the head, tail [up, side], ears, sit 0…1, lie 0…1, run, breath t, feet: { FL|FR|HL|HR: { p: world point, dir, k, mx } }, shift [x,y,z] of the body
  pose(o = {}) {
    const { s = 0, w = 0, drop = 0, pitch = 0, bend = 0, neck = 0, head = 0, yaw = 0, roll = 0, tail = [0, 0], ears = 0, sit = 0, lie = 0, t = 0, feet = {}, arch = 0, shift = [0, 0, 0], lap = 0.62, broll = 0, noleg = false, lx = 1, tuck = 0 } = o, K = this.k, B = this.B, R = this.R;
    for (const n in B) { B[n].quaternion.copy(R[n].q); B[n].position.copy(R[n].p); } this.root.updateMatrixWorld(true); this.rq = this.root.getWorldQuaternion(Q());
    const ph = s / (this.stride * K), hh = R.hips.wp.y, bob = w * 0.012 * Math.sin(ph * 4 * PI), br = 0.004 * Math.sin(t * 2.4), dy = -(drop / K) - sit * hh * 0.52 - lie * hh * 0.56 + bob, P = pitch + sit * 0.72 + 0.02 * w * Math.sin(ph * 4 * PI + 1);
    { const h = B.hips, p = R.hips.wp.clone().add(V(shift[0] / K + w * 0.010 * (this.sway - 1) * Math.sin(ph * 2 * PI), dy + shift[1] / K, shift[2] / K - sit * 0.0)); h.position.copy(h.parent.worldToLocal(this.root.localToWorld(p.clone()))); h.updateMatrixWorld(true); }
    this.turn('hips', X, -P); this.turn('hips', Z, broll + w * 0.03 * this.sway * Math.sin(ph * 2 * PI)); this.turn('hips', Y, -bend * 0.5 + w * 0.05 * Math.sin(ph * 2 * PI));
    for (const n of ['spine1', 'spine2', 'chest']) { this.turn(n, Y, bend / 3 - w * 0.033 * Math.sin(ph * 2 * PI)); this.turn(n, X, (n === 'chest' ? 1 : 0.5) * (arch * 0.5) + sit * 0.10 - br); }
    this.turn('neck', X, -neck + sit * 0.15); this.turn('neck', Y, yaw * 0.45); this.turn('head', X, -head + P * 0.55 + neck * 0.35); this.turn('head', Y, yaw * 0.55); this.turn('head', V(0, 0, 1), roll);
    for (const [n, q] of [['earL', 1], ['earR', -1]]) { this.turn(n, X, -ears * 0.5); this.turn(n, Z, -q * Math.max(0, -ears) * 0.6); }
    for (let i = 1; i < 5; i++) { this.turn('tail' + i, X, tail[0] / 4 + (i === 1 ? 0.72 * sit + P * 0.6 * (1 - sit) : 0)); this.turn('tail' + i, Y, tail[1] / 4 + 0.05 * Math.sin(t * 1.9 - i * 0.8)); }
    if (noleg) return;
    const up = Y.clone().applyQuaternion(this.rq), fw = Z.clone().applyQuaternion(this.rq);
    for (const l of this.L) {
      const key = (l.fore ? 'F' : 'H') + (l.a.endsWith('L') ? 'L' : 'R'), f = feet[key], u = (((ph + l.ph) % 1) + 1) % 1, st = this.stride, d = lap; let z = 0, y = 0, tip = 0;
      if (u < d) z = st * (d / 2 - u); else { const v = (u - d) / (1 - d); z = st * (-d / 2 + d * sm(v)); y = this.lift * Math.sin(v * PI) ** 1.2 / K * 1; tip = 0.9 * Math.sin(v * PI); }
      const p = V(l.side * l.lx * lx, l.foot + y * w, l.z0 + z * w); if (sit) p.z += sit * (l.fore ? -0.18 * this.len * 1.2 : 0.10); if (lie) { p.z += lie * (l.fore ? 0.09 : 0.06); p.x *= 1 + 0.12 * lie; if (tuck) { p.z += tuck * lie * (l.fore ? -0.13 : 0.17) * this.len / 0.25; p.x *= 1 - 0.1 * tuck; } }
      let T = this.root.localToWorld(p), foot = R[l.c].wq; let pd = 0; if (f && f.k !== 0) { T.lerp(f.p, f.k ?? 1); }
      const A = B[l.a].getWorldPosition(V()), D = T.clone().sub(A); let la = l.la * K, lb = l.lb * K, mx = f?.mx ?? 1.12, L = D.length(), full = (la + lb) * 0.995, e = 1; if (L > full) { e = Math.min(mx, L / full); la *= e; lb *= e; L = Math.min(L, (la + lb) * 0.995); } B[l.b].position.copy(R[l.b].p).multiplyScalar(e); B[l.c].position.copy(R[l.c].p).multiplyScalar(e);
      D.normalize(); const pole = (f?.pole ? f.pole.clone() : fw.clone().multiplyScalar(l.bend).addScaledVector(up, 0.12)), q = pole.addScaledVector(D, -pole.dot(D)).normalize(), ca = cl((la * la + L * L - lb * lb) / (2 * la * L), -1, 1), E = A.clone().addScaledVector(D, la * ca).addScaledVector(q, la * Math.sqrt(1 - ca * ca)), W = A.clone().addScaledVector(D, L);
      const d0 = R[l.b].wp.clone().sub(R[l.a].wp).normalize().applyQuaternion(this.rq), d1 = R[l.c].wp.clone().sub(R[l.b].wp).normalize().applyQuaternion(this.rq); this.aim(B[l.a], l.a, d0, E.clone().sub(A).normalize()); this.aim(B[l.b], l.b, d1, W.clone().sub(E).normalize());
      const Fq = this.rq.clone().multiply(foot); if (f?.dir) { const d2 = this.toe(l).applyQuaternion(this.rq), h = f.dir.clone().normalize(); Fq.premultiply(Q().slerp(Q().setFromUnitVectors(d2, h), f.k ?? 1)); } else if (tip * w > 0.01) Fq.premultiply(Q().setFromAxisAngle(X.clone().applyQuaternion(this.rq), tip * w * (l.fore ? 1.1 : 0.8))); else if (!l.fore && (sit || lie)) Fq.premultiply(Q().setFromAxisAngle(X.clone().applyQuaternion(this.rq), -0.25 * Math.max(sit, lie))); this.setW(B[l.c], Fq);
    }
  }
  toe(l) { return l.fore ? V(0, -0.35, 1).normalize() : V(0, -0.45, 1).normalize(); }
  at(n, x = 0, y = 0, z = 0) { this.root.updateMatrixWorld(true); return this.B[n].getWorldPosition(V()).add(V(x, y, z).multiplyScalar(this.k).applyQuaternion(this.root.getWorldQuaternion(Q()))); }
}
