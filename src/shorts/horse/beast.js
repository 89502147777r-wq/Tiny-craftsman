// The horse (MAXDESIGN-3D, CC BY) and the goat (GerardoA400, CC BY) of «Horse instead of a mower». The horse has one long clip: it is cut into gallop, walk, stand, neigh.
// What the clips lack (grazing, gnawing, a neck over a fence, all the goat's steps) is done with the bones. Metres, facing +z of its own root.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), PI = Math.PI;
export class Beast {
  constructor(gltf, k, neck, head, nose, floor = 0) {
    this.root = new THREE.Group(); const m = this.m = gltf.scene; this.root.add(m); m.scale.multiplyScalar(k); m.position.y = this.y0 = floor; this.B = {};
    m.traverse((o) => { if (o.isBone) this.B[o.name.replace(/_\d+$/, '')] = o; if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); this.bones = Object.values(this.B);
    this.mixer = new THREE.AnimationMixer(m); this.A = {}; this.clip = gltf.animations[0]; this.neck = neck.map((n) => this.B[n]); this.head = this.B[head]; this.noseW = nose;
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
  // the muzzle to a point of the world, the face looking along dir; k 0…1
  reach(target, dir, k = 1, max = 1.22) {
    if (k < 0.002) return; const C = [...this.neck, this.head], q0 = C.map((b) => b.quaternion.clone()), hq = this.head.getWorldQuaternion(Q()); const goal = target.clone().addScaledVector(dir, -this.HL), base = this.neck[0].getWorldPosition(V()); let len = 0; for (let i = 1; i < C.length; i++) len += C[i].getWorldPosition(V()).distanceTo(C[i - 1].getWorldPosition(V()));
    const st = 1 + (Math.min(max, Math.max(1, goal.distanceTo(base) / (len * 0.97))) - 1) * k; if (st > 1.001) for (let i = 1; i < C.length; i++) C[i].position.multiplyScalar(st); this.root.updateMatrixWorld(true);
    for (let it = 0; it < 26; it++) for (let i = this.neck.length - 1; i >= 0; i--) { const b = this.neck[i], p = b.getWorldPosition(V()), a = this.head.getWorldPosition(V()).sub(p).normalize(), g = goal.clone().sub(p).normalize(), q = Q().setFromUnitVectors(a, g), an = 2 * Math.acos(Math.min(1, Math.abs(q.w))), lim = [0.16, 0.12, 0.10, 0.08][i] ?? 0.08; if (an > lim) q.slerp(Q(), 1 - lim / an); this.setW(b, q.multiply(b.getWorldQuaternion(Q()))); }
    { const h = this.head.getWorldPosition(V()), a = this.muzzle().sub(h).normalize(); this.setW(this.head, Q().setFromUnitVectors(a, dir).multiply(this.head.getWorldQuaternion(Q()))); }
    if (k < 1) { C.forEach((b, i) => { b.quaternion.copy(q0[i].slerp(b.quaternion, k)); }); this.root.updateMatrixWorld(true); }
  }
}
export function horse(gltf) {
  const h = new Beast(gltf, 0.01, ['Neck', 'Neck1', 'Neck2', 'Neck3'], 'Head', V(-0.055, 1.40, 1.84));
  gltf.scene.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (/Hair/.test(m.name)) { m.transparent = false; m.alphaTest = 0.35; m.side = THREE.DoubleSide; m.roughness = 1; m.color.set(0x5a4636); m.envMapIntensity = 0.2; } else { m.color.setRGB(1.5, 1.4, 1.3); m.roughness = Math.max(0.6, m.roughness); } m.metalness = 0; });
  h.cut('gallop', 0, 0.6667).cut('walk', 9.6, 10.9333).cut('stand', 29, 31.1).cut('look', 21.7, 26.3).cut('neigh', 15.6, 17.6); h.ready('stand'); h.STRIDE = 0.82; h.GAL = 4.0; return h;
}
export function goat(gltf) {
  const g = new Beast(gltf, 0.3, ['c_subneck_1x', 'neckx'], 'headx', V(0, 0.60, 0.90), 0.033); gltf.scene.traverse((o) => { if (o.isMesh) o.material.metalness = 0; });
  g.cut('stand', 0, 6.6); g.ready('stand');
  // legs: ph, the phase of a step; a, how far they swing; tuck: folded in a jump
  g.legs = (ph, a, tuck = 0, reach = 0) => { [['002l', 0], ['002r', 0.5], ['001l', 0.75], ['001r', 0.25]].forEach(([n, o]) => { const front = n[2] === '2', u = (ph + o) % 1 * 2 * PI, s = Math.sin(u), up = Math.max(0, Math.cos(u)), id = (p) => Object.keys(g.B).find((k) => k.startsWith(p + '_dupli_' + n)); const sg = front ? 1 : 1;
    g.turn(id('thigh_stretch'), 1, 0, 0, -a * s * sg - (front ? 0.9 * tuck : -0.55 * tuck) - (front ? 0.5 : -0.6) * reach); g.turn(id('leg_stretch'), 1, 0, 0, a * 0.9 * up * (front ? 1 : 1) + (front ? 1.7 : -0.2) * tuck); g.turn(id('foot'), 1, 0, 0, a * 0.5 * up + (front ? 0.6 : 0.5) * tuck); }); };
  g.STRIDE = 0.62; return g;
}
