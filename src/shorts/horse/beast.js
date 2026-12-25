// The horse (MAXDESIGN-3D, CC BY) and the goat (GerardoA400, CC BY) of «Horse instead of a mower». The horse has one long clip: it is cut into gallop, walk, stand, neigh.
// What the clips lack (grazing, gnawing, a neck over a fence, all the goat's steps) is done with the bones. Metres, facing +z of its own root.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), PI = Math.PI;
export class Beast {
  constructor(gltf, k, neck, head, nose, floor = 0) {
    this.root = new THREE.Group(); const m = this.m = gltf.scene; this.root.add(m); m.scale.multiplyScalar(k); m.position.y = this.y0 = floor; this.B = {};
    m.traverse((o) => { if (o.isBone) this.B[o.name.replace(/_\d+$/, '')] = o; if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); this.bones = Object.values(this.B);
    this.mixer = new THREE.AnimationMixer(m); this.A = {}; this.clip = gltf.animations[0]; this.neck = neck.map((n) => this.B[n]); this.head = this.B[head]; this.noseW = nose; this.share = []; this.dip = 0.3; this.keep = []; this.pre = []; this.flat = [];
  }
  cut(name, a, b) { const c = THREE.AnimationUtils.subclip(this.clip, name, Math.round(a * 30), Math.round(b * 30), 30), x = this.A[name] = this.mixer.clipAction(c); x.play(); x.setEffectiveWeight(0); x.paused = true; return this; }
  // after the cuts: where the muzzle is in the head's own axes, taken from the clip `name`
  ready(name) { this.clips({ [name]: [1, 0] }); this.root.updateMatrixWorld(true); this.noseL = this.head.worldToLocal(this.noseW.clone().add(V(0, this.y0, 0))); this.HL = this.head.getWorldPosition(V()).distanceTo(this.muzzle()); return this; }
  muzzle() { return this.head.localToWorld(this.noseL.clone()); }
  clips(w) { if (this.was) this.bones.forEach((b, i) => { b.quaternion.copy(this.was[i][0]); b.position.copy(this.was[i][1]); });
    for (const n in this.A) { const a = this.A[n], x = w[n]; a.setEffectiveWeight(x ? x[0] : 0); if (x) { const d = a.getClip().duration, u = ((x[1] % d) + d) % d; a.time = x[2] ? (Math.floor(x[1] / d) % 2 ? d - u : u) * 0.98 + 0.01 : u; } } this.mixer.update(0); this.was = this.bones.map((b) => [b.quaternion.clone(), b.position.clone()]); }
  setW(b, w) { b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(w)); b.updateMatrixWorld(true); }
  // turn a bone about an axis of the root
  turn(n, x, y, z, a) { const b = this.B[n]; if (!b || Math.abs(a) < 1e-4) return; this.setW(b, Q().setFromAxisAngle(V(x, y, z).applyQuaternion(this.root.getWorldQuaternion(Q())), a).multiply(b.getWorldQuaternion(Q()))); }
  // The muzzle to a point of the world, the face looking along dir; k 0…1. A real neck is nearly straight: it tips as a whole from its root and a little at the withers (`share`, the withers first), it
  // never arches bone by bone (the owner, 2026-12-24: «шея выгибается не в ту сторону»). The front legs stay where they stand. Too near or too far: the neck is a little shorter or longer (sq, max).
  reach(target, dir, k = 1, max = 1.15, sq = 0.9) {
    if (k < 0.002) return; this.root.updateMatrixWorld(true); const pre = this.pre.map((n) => this.B[n]), np = pre.length, C = [...pre, ...this.neck, this.head], q0 = C.map((b) => b.quaternion.clone()), goal = target.clone().addScaledVector(dir, -this.HL * this.root.scale.x), N = this.neck[0], sum = this.share.reduce((a, b) => a + b, 0), left = this.share.map((w, i) => (i < np ? this.dip : 9));
    const keep = this.keep.map((n) => this.B[n]), kq = keep.map((b) => b.getWorldQuaternion(Q())), kp = keep.map((b) => b.getWorldPosition(V()));
    for (let it = 0; it < 24; it++) {
      // the bend of the neck of a standing animal opens when the head goes down: every bone turns its next one towards the goal (`flat`, how much)
      if (it === 4) for (let i = np; i < C.length - 1; i++) { const f = this.flat[i - np] ?? 0, o = C[i].getWorldPosition(V()); if (f) this.setW(C[i], Q().slerp(Q().setFromUnitVectors(C[i + 1].getWorldPosition(V()).sub(o).normalize(), goal.clone().sub(o).normalize()), f).multiply(C[i].getWorldQuaternion(Q()))); }
      const n = N.getWorldPosition(V()), h = this.head.getWorldPosition(V()).sub(n), g = goal.clone().sub(n);
      const q = Q().setFromUnitVectors(h.clone().normalize(), g.clone().normalize()), an = 2 * Math.acos(Math.min(1, Math.abs(q.w))); if (an > 1e-3) this.share.forEach((w, i) => { let a = an * w / sum * 0.8; if (a > left[i]) a = left[i]; left[i] -= a; if (a > 1e-5) this.setW(C[i], Q().slerp(q, a / an).multiply(C[i].getWorldQuaternion(Q()))); });
      if (it > 5) { const n1 = N.getWorldPosition(V()), f = goal.distanceTo(n1) / this.head.getWorldPosition(V()).distanceTo(n1), st = Math.min(max, Math.max(sq, (this.st ?? 1) * f)) / (this.st ?? 1); if (Math.abs(st - 1) > 1e-3) { for (let i = np + 1; i < C.length; i++) C[i].position.multiplyScalar(st); this.st = (this.st ?? 1) * st; N.updateMatrixWorld(true); } }
    }
    this.st = 1; { const h = this.head.getWorldPosition(V()), a = this.muzzle().sub(h).normalize(); this.setW(this.head, Q().setFromUnitVectors(a, dir).multiply(this.head.getWorldQuaternion(Q()))); }
    if (k < 1) { C.forEach((b, i) => b.quaternion.copy(q0[i].slerp(b.quaternion, k))); this.root.updateMatrixWorld(true); }
    keep.forEach((b, i) => { b.position.copy(b.parent.worldToLocal(kp[i].clone())); this.setW(b, kq[i]); });
  }
}
export function horse(gltf) {
  const h = new Beast(gltf, 0.01, ['Neck', 'Neck1', 'Neck2', 'Neck3'], 'Head', V(-0.055, 1.40, 1.84));
  gltf.scene.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (/Hair/.test(m.name)) { m.transparent = false; m.alphaTest = 0.35; m.side = THREE.DoubleSide; m.roughness = 1; m.color.set(0x5a4636); m.envMapIntensity = 0.2; } else { m.color.setRGB(1.5, 1.4, 1.3); m.roughness = Math.max(0.6, m.roughness); } m.metalness = 0; });
  h.cut('gallop', 0, 0.6667).cut('walk', 9.6, 10.9333).cut('stand', 29, 31.1).cut('look', 21.7, 26.3).cut('neigh', 15.6, 17.6); h.ready('stand'); h.STRIDE = 0.82; h.keep = ['LeftScapula', 'RightScapula']; h.pre = ['Spine2', 'Spine3']; h.share = [0.3, 0.3, 0.3, 0.1]; h.dip = 0.3; h.GAL = 4.0; return h;
}
export function goat(gltf) {
  const g = new Beast(gltf, 0.3, ['c_subneck_1x', 'neckx'], 'headx', V(0, 0.60, 0.90), 0.033); gltf.scene.traverse((o) => { if (o.isMesh) o.material.metalness = 0; });
  g.cut('stand', 0, 6.6); g.ready('stand');
  // legs: ph, the phase of a step; a, how far they swing; tuck: folded in a jump
  g.legs = (ph, a, tuck = 0, reach = 0) => { [['002l', 0], ['002r', 0.5], ['001l', 0.75], ['001r', 0.25]].forEach(([n, o]) => { const front = n[2] === '2', u = (ph + o) % 1 * 2 * PI, s = Math.sin(u), up = Math.max(0, Math.cos(u)), id = (p) => Object.keys(g.B).find((k) => k.startsWith(p + '_dupli_' + n)); const sg = front ? 1 : 1;
    g.turn(id('thigh_stretch'), 1, 0, 0, -a * s * sg - (front ? 0.9 * tuck : -0.55 * tuck) - (front ? 0.5 : -0.6) * reach); g.turn(id('leg_stretch'), 1, 0, 0, a * 0.9 * up * (front ? 1 : 1) + (front ? 1.7 : -0.2) * tuck); g.turn(id('foot'), 1, 0, 0, a * 0.5 * up + (front ? 0.6 : 0.5) * tuck); }); };
  g.STRIDE = 0.62; g.pre = ['spine_02x', 'spine_03x']; g.share = [0.3, 0.4, 0.25, 0.05]; g.dip = 0.35; return g;
}
