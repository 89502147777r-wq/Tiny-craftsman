// The dogs of «How six dogs become a heating system»: one model (Shiba Inu Doggy, aaadragon, CC BY), six coats, its own clips and a pose the model lacks: lying.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = new THREE.Quaternion(), P = new THREE.Quaternion();
export const DH = 0.62;   // how tall a standing dog is, m
// back, belly and legs, the shade between them, spots (0…1)
export const COATS = [['#c46a26', '#efe0c8'], ['#2c2724', '#b97a48'], ['#8a8f96', '#e8e8e6'], ['#5f3a24', '#d2a97e'], ['#dcae62', '#f6e6c4'], ['#e6ddcf', '#4a3a30']];
export class Dog {
  constructor(gltf, coat) {
    this.root = new THREE.Group(); const m = this.m = gltf.scene; this.root.add(m); m.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m), k = DH / (b.max.y - b.min.y); m.scale.multiplyScalar(k); m.position.y = -b.min.y * k; this.B = {};
    const c0 = new THREE.Color(coat[0]), c1 = new THREE.Color(coat[1]);
    m.traverse((o) => { if (o.isBone) this.B[o.name.replace(/^Dogger_|_j_\d+$/g, '')] = o; if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const n = o.material.name; o.material = new THREE.MeshStandardMaterial({ color: n === 'rusty' ? c0 : n === 'white' ? c1 : n === 'blend' ? c0.clone().lerp(c1, 0.5) : n === 'black' ? 0x14100d : 0xb8606a, roughness: n === 'black' ? 0.35 : 0.9 }); });
    this.mixer = new THREE.AnimationMixer(m); this.A = {}; for (const c of gltf.animations) { const a = this.A[c.name.split('|')[1]] = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); a.paused = true; }
  }
  // clips {name: weight}, each at its own time; lie: 0 standing … 1 on its belly; head, yaw: degrees; shiver: m; shake: the coat shaken, 0…1; curl: rolled up, 0…1
  pose(w, { lie = 0, head = 0, yaw = 0, t = 0, shiver = 0, wag = 0, shake = 0, curl = 0 } = {}) {
    // the mixer writes a bone only when its clip moves it: give every bone back first, or the turns below add up frame after frame
    this.bones ??= Object.values(this.B); if (this.was) this.bones.forEach((b, i) => b.quaternion.copy(this.was[i])); this.lying = lie;
    for (const n in this.A) { const a = this.A[n], x = w[n]; a.setEffectiveWeight(x ? x[0] : 0); if (x) { const d = a.getClip().duration; a.time = n === 'SitDown' || n === 'Jump' ? Math.min(x[1], d - 0.01) : ((x[1] % d) + d) % d; } } this.mixer.update(0); if (!this.was) this.was = this.bones.map((b) => b.quaternion.clone()); else this.bones.forEach((b, i) => this.was[i].copy(b.quaternion));
    const B = this.B; this.m.position.y = this.y00 ??= this.m.position.y; this.root.updateMatrixWorld(true); this.root.getWorldQuaternion(P);
    if (lie > 0) { const s = this.root.getWorldScale(V()).x, dir = (b, c, x, y, z) => { const a = B[b].getWorldPosition(V()), f = B[c].getWorldPosition(V()).sub(a).normalize(), g = V(x, y, z).normalize().applyQuaternion(P), q = Q.clone().setFromUnitVectors(f, g); const full = B[b].getWorldQuaternion(new THREE.Quaternion()).premultiply(q), par = B[b].parent.getWorldQuaternion(new THREE.Quaternion()).invert(); const to = par.multiply(full); B[b].quaternion.slerp(to, lie); B[b].updateMatrixWorld(true); };
      for (const [l, g] of [['l', 1], ['r', -1]]) { dir('shoulder_' + l, 'elbow_' + l, g * 0.14, -0.22, -0.85); dir('elbow_' + l, 'wrist_' + l, g * 0.05, -0.10, 1); dir('wrist_' + l, 'forefoot_' + l, 0, -0.04, 1); dir('hip_' + l, 'stifle_' + l, g * 0.35, -0.28, 0.9); dir('stifle_' + l, 'hock_' + l, g * 0.10, -0.42, -0.9); dir('hock_' + l, 'hindfoot_' + l, g * 0.05, -0.12, 1); dir('hindfoot_' + l, 'pads_b_' + l, 0, -0.05, 1); }
      const low = Math.min(...['wrist_l', 'forefoot_l', 'hock_l', 'hindfoot_l', 'elbow_l'].map((n) => B[n].getWorldPosition(V()).y)) - this.root.getWorldPosition(V()).y; this.m.position.y = this.y00 - Math.max(0, low - 0.028 * s) / s * lie; }
    const turn = (b, ax, a) => { if (!B[b] || Math.abs(a) < 1e-4) return; const q = Q.clone().setFromAxisAngle(ax.applyQuaternion(P), a), full = B[b].getWorldQuaternion(new THREE.Quaternion()).premultiply(q); B[b].quaternion.copy(B[b].parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(full)); B[b].updateMatrixWorld(true); };
    this.root.updateMatrixWorld(true); const Z = () => V(0, 0, 1), Y = () => V(0, 1, 0);
    if (shiver) { const d = shiver * Math.SQRT2 * Math.sin(t * 2 * Math.PI * 7.5 + Math.PI / 4); this.m.position.x = d; this.root.updateMatrixWorld(true); if (!lie) for (const b of ['shoulder_l', 'shoulder_r', 'hip_l', 'hip_r']) turn(b, Z(), -d / 0.30); turn('head', Z(), d * 9); } else this.m.position.x = 0;
    if (shake) { const a = shake * 0.42 * Math.sin(t * 36), b = shake * 0.30 * Math.sin((t + 0.05) * 36); turn('spine1', Z(), a); turn('shoulder_l', Z(), -a); turn('shoulder_r', Z(), -a); turn('neck1', Z(), b); turn('tail02', Z(), -a); }
    if (curl) { for (const b of ['spine1', 'spine2', 'spine3']) turn(b, Y(), curl * 0.42); for (const b of ['neck1', 'neck2', 'head']) turn(b, Y(), curl * 0.45); for (const b of ['tail01', 'tail02', 'tail03']) turn(b, Y(), -curl * 0.55); }
    turn('neck1', V(1, 0, 0), head * 0.5 * Math.PI / 180); turn('head', V(1, 0, 0), head * 0.5 * Math.PI / 180); turn('neck1', V(0, 1, 0), yaw * 0.5 * Math.PI / 180); turn('head', V(0, 1, 0), yaw * 0.5 * Math.PI / 180); turn('tail02', V(0, 1, 0), wag);
  }
  // the nose, in the world: where the breath comes from
  nose() { return this.B.jaw.getWorldPosition(V()).add(V(0, 0.02, 0.13).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()))); }
}
