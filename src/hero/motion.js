// Tiny's motion for the films: recorded clips (Quaternius UAL 1 in his model, UAL 2 carried over here, both CC0) for the body, and on top of
// them feet that stand where they were put and hands that stay on the tool. A pose is { hip: Vector3, q: { bone: Quaternion } } in the root's frame.
//   const B = new Body(tiny, scale); await B.library(gltf); const walk = planSteps(track, DUR, B);
//   every frame: B.pose = B.at('Walk_Loop', time); …; B.place(p, yaw, ctrl); B.feet(…); B.grip('R', …)
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), Y = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1);
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ss = (a, b, t) => { const u = cl((t - a) / (b - a)); return u * u * (3 - 2 * u); }, mix = (a, b, k) => a + (b - a) * k;
const UAL = { hips: 'pelvis', 'spine001': 'spine_01', 'spine002': 'spine_02', 'spine003': 'spine_03', neck: 'neck_01', head: 'Head' };
for (const s of ['L', 'R']) { const l = '_' + s.toLowerCase(); Object.assign(UAL, { ['shoulder' + s]: 'clavicle' + l, ['upper_arm' + s]: 'upperarm' + l, ['forearm' + s]: 'lowerarm' + l, ['hand' + s]: 'hand' + l, ['thigh' + s]: 'thigh' + l, ['shin' + s]: 'calf' + l, ['foot' + s]: 'foot' + l, ['toe' + s]: 'ball' + l }); }
const NEXT = { upper_arm: 'forearm', forearm: 'hand', thigh: 'shin', shin: 'foot' }, FPS = 30;
const frame = (y, x) => { const Yv = y.clone().normalize(), Zv = x.clone().cross(Yv).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Yv.clone().cross(Zv), Yv, Zv)); };

export class Body {
  constructor(tiny, scale, { arm = 1 } = {}) {
    this.t = tiny; this.k = scale; const R = this.root = tiny.root; R.scale.setScalar(1); R.position.set(0, 0, 0); R.rotation.set(0, 0, 0); R.updateMatrixWorld(true);
    this.b = {}; for (const [n, o] of Object.entries(tiny.B)) this.b[n.replace(/^DEF-/, '').replace(/\./g, '')] = o;
    for (const s of ['L', 'R']) { this.b['forearm' + s].position.multiplyScalar(arm); this.b['hand' + s].position.multiplyScalar(arm); }   // one length for the whole film: an arm never grows in the shot
    R.updateMatrixWorld(true); this.names = Object.keys(this.b).filter((n) => !/^(brow|lid|root)/.test(n)); this.rq = {}; this.rp = {};
    for (const n of this.names) { this.rq[n] = this.b[n].getWorldQuaternion(Q()); this.rp[n] = this.b[n].getWorldPosition(V()); }
    this.order = []; R.traverse((o) => { const n = this.names.find((m) => this.b[m] === o); if (n) this.order.push(n); });
    this.scaleOf = this.b.hips.parent.getWorldScale(V()).x; this.clips = {}; this.leg = [this.rp.thighL.distanceTo(this.rp.shinL), this.rp.shinL.distanceTo(this.rp.footL)]; this.ankle = this.rp.footL.y;
    this.ball = this.rp.toeL.z - this.rp.footL.z; this.armL = [this.rp.upper_armL.distanceTo(this.rp.forearmL), this.rp.forearmL.distanceTo(this.rp.handL)];
    for (const n of Object.keys(tiny.clips)) this.own(n); R.scale.setScalar(scale);
  }
  _read(map, parentInv) { const p = { hip: null, q: {} }; for (const [n, o] of map) p.q[n] = parentInv.clone().multiply(o.getWorldQuaternion(Q())); return p; }
  own(name) {   // a clip of his own model
    const c = this.t.clips[name], m = new THREE.AnimationMixer(this.root), a = m.clipAction(c), F = [], save = this.names.map((n) => [this.b[n], this.b[n].quaternion.clone(), this.b[n].position.clone()]); a.play();
    for (let i = 0; i <= Math.round(c.duration * FPS); i++) { m.setTime(Math.min(i / FPS, c.duration - 1e-4)); this.root.updateMatrixWorld(true); const p = this._read(this.names.map((n) => [n, this.b[n]]), Q()); p.hip = this.b.hips.getWorldPosition(V()); F.push(p); }
    a.stop(); m.uncacheClip(c); save.forEach(([o, q, p]) => { o.quaternion.copy(q); o.position.copy(p); }); this.root.updateMatrixWorld(true); this.clips[name] = F;
  }
  library(g, only, S = UAL, MD = (f, s) => `${f}_01_${s.toLowerCase()}`) {   // UAL 2: its bones' turns from its T-pose, put on his bones; the bones that point elsewhere at rest are lined up first
    const R = g.scene, B = {}; R.traverse((o) => { B[o.name] ??= o; }); const A = Object.fromEntries(g.animations.map((c) => [c.name, c])), m = new THREE.AnimationMixer(R), P = (n) => B[n].getWorldPosition(V());
    const T = m.clipAction(A.A_TPose); T.play(); m.setTime(0); R.updateMatrixWorld(true); const s0 = {}, al = {}, hip0 = P(S.hips), kh = this.rp.hips.y / hip0.y;
    for (const [n, s] of Object.entries(S)) { s0[n] = B[s].getWorldQuaternion(Q()).invert(); al[n] = Q(); const side = n.slice(-1), base = n.slice(0, -1);
      if (NEXT[base]) al[n].setFromUnitVectors(this.rp[NEXT[base] + side].clone().sub(this.rp[n]).normalize(), P(S[NEXT[base] + side]).sub(P(s)).normalize());
      if (base === 'hand') { al[n] = frame(P(MD('middle', side)).sub(P(s)), P(MD('index', side)).sub(P(MD('pinky', side)))).multiply(frame(this.rp['f_middle01' + side].clone().sub(this.rp[n]), this.rp['f_index01' + side].clone().sub(this.rp['f_pinky01' + side])).invert()); } }
    T.stop(); for (const name of only) { const c = A[name], a = m.clipAction(c), F = []; a.play();
      for (let i = 0; i <= Math.round(c.duration * FPS); i++) { m.setTime(Math.min(i / FPS, c.duration - 1e-4)); R.updateMatrixWorld(true); const p = { hip: P(S.hips).sub(hip0).multiplyScalar(kh).add(this.rp.hips), q: {} };
        for (const [n, s] of Object.entries(S)) p.q[n] = B[s].getWorldQuaternion(Q()).multiply(s0[n]).multiply(al[n]).multiply(this.rq[n]);
        for (const n of this.names) if (!p.q[n]) { const h = 'hand' + n.slice(-1); p.q[n] = p.q[h].clone().multiply(this.rq[h].clone().invert()).multiply(this.rq[n]); }   // fingers go with the hand; grip() bends them
        F.push(p); } a.stop(); this.clips[name] = F; }
  }
  at(name, t, loop = true) { const F = this.clips[name], n = F.length - 1, u = loop ? ((t * FPS) % n + n) % n : cl(t * FPS, 0, n - 1e-6), i = Math.floor(u); return this.blend(F[i], F[i + 1], u - i); }
  blend(a, b, k, only) { const q = {}; for (const n of this.names) { const w = only ? k * only(n) : k; q[n] = w <= 0 ? a.q[n] : w >= 1 ? b.q[n] : a.q[n].clone().slerp(b.q[n], w); } return { hip: a.hip.clone().lerp(b.hip, only ? k * only('hips') : k), q }; }
  // p, yaw: where he stands. c: { x, y, z: the hips moved in his frame (metres); turn, lean, tilt: hips; bend, twist, side: the back over its three bones; nod, look, cock: the head }
  place(pose, p, yaw, c = {}) {
    const R = this.root, k = this.k, L = this.order; R.position.copy(p); R.rotation.set(0, yaw, 0); this.yaw = yaw; this.up = p.y; this.c = c; this.last = pose;
    const g = (a) => a || 0, eul = (x, y, z) => Q().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), H = eul(g(c.lean), g(c.turn), g(c.tilt)), sp = (i) => H.clone().multiply(eul(g(c.bend) * i / 3, g(c.twist) * i / 3, g(c.side) * i / 3)), HD = eul(g(c.nod), g(c.look), g(c.cock));
    const add = (n) => (/^(thigh|shin|foot|toe)/.test(n) ? H : n === 'hips' ? H : n === 'spine001' ? sp(1) : n === 'spine002' ? sp(2) : n === 'head' ? (c.level ?? 1) >= 1 ? HD : sp(3).slerp(HD, c.level) : sp(3)), W = {};
    for (const n of L) W[n] = add(n).clone().multiply(pose.q[n]);
    this.W = W; this.hip = pose.hip.clone().add(V(g(c.x), g(c.y), g(c.z)).divideScalar(k)); this._write(L);
  }
  _write(L) { const rq = this.rootQ ??= Q(); this.b.hips.parent.getWorldQuaternion(rq); const RY = Q().setFromAxisAngle(Y, this.yaw); const par = (n) => { const o = this.b[n].parent, m = this.names.find((x) => this.b[x] === o); return m ? this.W[m] : RY.clone().invert().multiply(rq); }; this.par ??= {}; for (const n of L) this.b[n].quaternion.copy(par(n).clone().invert().multiply(this.W[n])); this._hips(); }
  _hips() { this.b.hips.position.copy(this.b.hips.parent.worldToLocal(this.root.localToWorld(this.hip.clone()))); this.root.updateMatrixWorld(true); }
  _turn(n, dirNow, dir, k = 1) { const o = this.b[n], w = o.getWorldQuaternion(Q()), g = Q().setFromUnitVectors(dirNow.normalize(), dir.normalize()).multiply(w); this._set(n, g, k); }
  _set(n, w, k = 1) { const o = this.b[n], l = o.parent.getWorldQuaternion(Q()).invert().multiply(w); if (k >= 1) o.quaternion.copy(l); else o.quaternion.slerp(l, k); o.updateMatrixWorld(true); }
  // F = { L: { p: the ball of the foot on the ground, yaw, pitch: heel up +, lift }, R: … } in the world; the hips come down as far as the legs need
  feet(F) {
    const k = this.k, an = {}, len = (this.leg[0] + this.leg[1]) * k * 0.992, set = (s, pitch) => { const f = F[s], q = Q().setFromEuler(new THREE.Euler(pitch, f.yaw, 0, 'YXZ')); an[s] = { q, pitch, p: V(0, (this.ankle - this.rp.toeL.y) * k, -this.ball * k).applyQuaternion(q).add(f.p) }; an[s].p.y += (f.lift || 0) + this.rp.toeL.y * k; };
    for (const s of ['L', 'R']) { let a = F[s].pitch || 0; set(s, a); const h = this.b['thigh' + s].getWorldPosition(V()); h.y -= 0.022; while (a < 0.95 && h.distanceTo(an[s].p) > len) set(s, a += 0.01); }   // a leg too far behind stands on its toes, the toes stay where they are
    for (let i = 0; i < 6; i++) { let d = 0; for (const s of ['L', 'R']) { const h = this.b['thigh' + s].getWorldPosition(V()), a = an[s].p, r = Math.hypot(h.x - a.x, h.z - a.z), top = Math.sqrt(Math.max(1e-6, len * len - Math.min(r, len * 0.97) ** 2)) + a.y; d = Math.max(d, h.y - top); } if (d < 1e-5) break; this.hip.y -= d / k; this._hips(); }
    for (const s of ['L', 'R']) { const T = 'thigh' + s, N = 'shin' + s, P = 'foot' + s, h = this.b[T].getWorldPosition(V()), a = an[s].p, d = a.clone().sub(h), D = cl(d.length(), 0.05 * k, len), la = this.leg[0] * k, lb = this.leg[1] * k; d.normalize(); const fw = V(Math.sin(F[s].yaw), 0.0, Math.cos(F[s].yaw)).addScaledVector(V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), s === 'L' ? 0.25 : -0.25), pl = fw.addScaledVector(d, -fw.dot(d)).normalize(), ca = cl((la * la + D * D - lb * lb) / (2 * la * D), -1, 1), kn = h.clone().addScaledVector(d, la * ca).addScaledVector(pl, la * Math.sqrt(1 - ca * ca));
      this._turn(T, this.b[N].getWorldPosition(V()).sub(h), kn.clone().sub(h)); this._turn(N, this.b[P].getWorldPosition(V()).sub(this.b[N].getWorldPosition(V())), h.clone().addScaledVector(d, D).sub(this.b[N].getWorldPosition(V())));
      this._set(P, an[s].q.clone().multiply(this.rq[P])); this._set('toe' + s, Q().setFromEuler(new THREE.Euler(an[s].pitch > 0 && F[s].lift > 0.01 ? an[s].pitch * 0.5 : 0, F[s].yaw, 0, 'YXZ')).multiply(this.rq['toe' + s])); }
    this.root.updateMatrixWorld(true);
  }
  // the palm on the point g; the handle runs along `thumb` (towards the thumb's side); w: how much of it (0…1, eased by the caller); curl: the fingers. Returns how far the hand misses (m).
  grip(s, g, thumb, { w = 1, curl = 1.05, fwd = null, out = 0.6, r = 0.016, slant = 0 } = {}) {   // slant: the handle lies across the palm at an angle (a hammer: ~0.6), so the wrist stays straight
    if (w <= 0) return 0; const k = this.k, U = 'upper_arm' + s, N = 'forearm' + s, P = 'hand' + s, sd = s === 'L' ? 1 : -1, sh = this.b[U].getWorldPosition(V()), T = thumb.clone().normalize(), F = (fwd ? fwd.clone() : g.clone().sub(sh)); F.addScaledVector(T, -F.dot(T)).normalize(); if (slant) { const f = F.clone(); F.multiplyScalar(Math.cos(slant)).addScaledVector(T, Math.sin(slant)); T.multiplyScalar(Math.cos(slant)).addScaledVector(f, -Math.sin(slant)); }
    const x = T.clone().multiplyScalar(-sd), z = x.clone().cross(F), hq = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, F, z)), pl = this.palm ??= this.rp.handL.distanceTo(this.rp.f_middle01L) * 0.86;
    const wr = g.clone().addScaledVector(F, -pl * k).addScaledVector(z, -(0.021 * k + r)), d = wr.clone().sub(sh), a = this.armL[0] * k, b = this.armL[1] * k, D0 = d.length(), D = cl(D0, Math.abs(a - b) + 0.01, (a + b) * 0.998); (this.reach ??= {})[s] = D0 / (a + b); d.normalize();
    const sideV = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(sd), pol = V(0, -0.8, 0).addScaledVector(sideV, out), pp = pol.addScaledVector(d, -pol.dot(d)).normalize(), ca = cl((a * a + D * D - b * b) / (2 * a * D), -1, 1), el = sh.clone().addScaledVector(d, a * ca).addScaledVector(pp, a * Math.sqrt(1 - ca * ca));
    this._turn(U, this.b[N].getWorldPosition(V()).sub(sh), el.sub(sh), w); this._turn(N, this.b[P].getWorldPosition(V()).sub(this.b[N].getWorldPosition(V())), sh.clone().addScaledVector(d, D).sub(this.b[N].getWorldPosition(V())), w); this._set(P, hq, w);
    this.fingers(s, curl, w); return Math.max(0, D0 - D); }
  // His own shape: for every bone of the back, the head and the thighs — how far the skin is from the bone, by height and by angle, read once from the mesh.
  // depth(p): how deep the world point p is in him (m; 0 outside); arm(s): points on the forearm, the wrist and the hand; covered(p, eye): how much of him is between
  solid() {
    if (this.shape) return this.shape; const NY = 20, NA = 28, T = {}, use = ['hips', 'spine001', 'spine002', 'spine003', 'head', 'thighL', 'thighR'], v = V(); this.root.traverse((m) => { if (!m.isSkinnedMesh || !/TinyBody/.test(m.name)) return; const g = m.geometry.attributes, sk = m.skeleton, idx = {}; use.forEach((n) => { idx[sk.bones.indexOf(this.b[n])] = n; }); const cb = sk.bones.indexOf(this.b.spine003), sho = [this.b.shoulderL, this.b.shoulderR].map((o) => sk.bones.indexOf(o)); sho.forEach((b) => { idx[b] = 'spine003'; });   // the shoulder blades belong to the chest
      const pts = {}; for (let i = 0; i < g.position.count; i++) { let j = 0, w = 0, tw = 0; for (let c = 0; c < 4; c++) { const a = g.skinWeight.getComponent(i, c), b = g.skinIndex.getComponent(i, c); if (idx[b]) tw += a; if (a > w) { w = a; j = b; } } if (!idx[j] || tw < 0.7) continue; if (sho.includes(j)) j = cb; v.fromBufferAttribute(g.position, i).applyMatrix4(m.bindMatrix).applyMatrix4(sk.boneInverses[j]); (pts[idx[j]] ??= []).push([v.x, v.y, v.z]); }
      for (const [n, P] of Object.entries(pts)) { let lo = 1e9, hi = -1e9; for (const q of P) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } const r = new Float32Array(NY * NA); for (const q of P) { const y = Math.min(NY - 1, Math.floor((q[1] - lo) / (hi - lo) * NY)), a = Math.floor((Math.atan2(q[0], q[2]) / (2 * Math.PI) + 1) * NA) % NA; r[y * NA + a] = Math.max(r[y * NA + a], Math.hypot(q[0], q[2])); } for (let y = 0; y < NY; y++) for (let k = 0; k < 3; k++) { const c = r.slice(y * NA, y * NA + NA); for (let a = 0; a < NA; a++) if (!c[a]) r[y * NA + a] = (c[(a + 1) % NA] + c[(a + NA - 1) % NA]) / (c[(a + 1) % NA] && c[(a + NA - 1) % NA] ? 2 : 1); } T[n] = { lo, hi, r }; } });
    return this.shape = { NY, NA, T, inv: {} }; }
  depth(p) { const { NY, NA, T } = this.solid(); let D = 0; for (const n in T) { const { lo, hi, r } = T[n], o = this.b[n], q = o.worldToLocal(p.clone()); if (q.y <= lo || q.y >= hi) continue; const y = Math.floor((q.y - lo) / (hi - lo) * NY), a = Math.floor((Math.atan2(q.x, q.z) / (2 * Math.PI) + 1) * NA) % NA, sc = this.sk ??= o.getWorldScale(V()).x, e = Math.min(q.y - lo, hi - q.y); D = Math.max(D, Math.min(r[y * NA + a] - Math.hypot(q.x, q.z), e) * sc); } return D; }
  arm(s) { const a = this.b['forearm' + s].getWorldPosition(V()), h = this.b['hand' + s].getWorldPosition(V()), m = this.b['f_middle01' + s].getWorldPosition(V()); return [a.clone().lerp(h, 0.25), a.clone().lerp(h, 0.5), a.clone().lerp(h, 0.75), h, h.clone().lerp(m, 0.6), m]; }
  covered(p, eye) { const d = eye.clone().sub(p), L = d.length(); d.normalize(); let c = 0; for (let x = 0.045; x < Math.min(L, 0.9); x += 0.03) if (this.depth(p.clone().addScaledVector(d, x)) > 0.004) c += 0.03; return c; }
  wrist(s) { const e = this.b['forearm' + s].getWorldPosition(V()), h = this.b['hand' + s].getWorldPosition(V()), m = this.b['f_middle01' + s].getWorldPosition(V()); return h.clone().sub(e).angleTo(m.sub(h)) * 180 / Math.PI; }   // degrees between the forearm and the hand
  fingers(s, c, w = 1) { for (const f of ['index', 'middle', 'ring', 'pinky']) [1, 1.15, 0.8].forEach((m, i) => this.b[`f_${f}0${i + 1}${s}`].quaternion.slerp(Q().setFromAxisAngle(X, c * m), w)); [0.2, 0.5, 0.5].forEach((m, i) => this.b[`thumb0${i + 1}${s}`].quaternion.slerp(this.thumb0(s, i).multiply(Q().setFromAxisAngle(X, c * m)), w)); this.b['hand' + s].updateMatrixWorld(true); }
  thumb0(s, i) { const n = `thumb0${i + 1}${s}`, p = i ? `thumb0${i}${s}` : 'hand' + s; return this.rq[p].clone().invert().multiply(this.rq[n]); }
}

// The steps for a whole path. track(t) → { p: Vector3, yaw }. Every step has its time and its place before the film begins, so a foot on the ground cannot slide.
export function planSteps(track, t0, t1, B, { step = 0.27, turn = 0.75, wide = 1.0, first = null, ground = () => 0, high = 0.055 } = {}) {
  const DT = 1 / 120, k = B.k, home = { L: V(B.rp.toeL.x * k * wide, 0, B.rp.toeL.z * k), R: V(B.rp.toeR.x * k * wide, 0, B.rp.toeR.z * k) }, spot = (s, t) => { const a = track(t), p = home[s].clone().applyAxisAngle(Y, a.yaw).add(a.p); p.y = ground(p.x, p.z); return { p, yaw: a.yaw + (s === 'L' ? 0.10 : -0.10) }; };
  const N = Math.ceil((t1 - t0) / DT), G = [0]; for (let i = 1; i <= N; i++) { const a = track(t0 + (i - 1) * DT), b = track(t0 + i * DT); G.push(G[i - 1] + Math.max(Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z) / step, Math.abs(b.yaw - a.yaw) / turn)); }
  const segs = []; let i0 = -1; for (let i = 1; i <= N; i++) { const mv = G[i] - G[i - 1] > 1e-5; if (mv && i0 < 0) i0 = i - 1; if ((!mv || i === N) && i0 >= 0) { segs.push([i0, i]); i0 = -1; } }
  const steps = { L: [], R: [] }, walks = []; let foot = first;
  for (const [a, b] of segs) { const tot = G[b] - G[a], n = Math.max(1, Math.round(tot)), M = n + 1, tOf = (u) => { const g = G[a] + cl(u) * tot; let i = a; while (i < b && G[i] < g) i++; return t0 + i * DT; }, d = track(t0 + b * DT).yaw - track(t0 + a * DT).yaw, f0 = foot || (d > 0.2 ? 'L' : 'R'), cuts = [];
    for (let i = 0; i <= M; i++) cuts.push(tOf(i / M)); { const pr = walks[walks.length - 1], h0 = f0 === 'L' ? -1 : -2; walks.push({ cuts, f0, off: pr ? pr.off + pr.h0 + pr.M - h0 : 0, h0, M }); }
    for (let i = 0; i < M; i++) { const s = (i % 2 === 0) === (f0 === 'L') ? 'L' : 'R'; steps[s].push({ a: cuts[i] + 0.06 * (cuts[i + 1] - cuts[i]), b: cuts[i + 1] + 0.02, to: spot(s, i === M - 1 ? cuts[M] : tOf(Math.min(1, (i + (i === n - 1 ? 1.72 : 1.5)) / M))) }); foot = s === 'L' ? 'R' : 'L'; } }
  const st = { L: spot('L', t0), R: spot('R', t0) };
  return { steps, walks,
    at(t) { const o = {}; for (const s of ['L', 'R']) { let from = st[s], r = null; const LST = steps[s]; for (let i = 0; i < LST.length; i++) { const q = LST[i]; if (t >= q.b) { from = q.to; continue; } const len = Math.hypot(q.to.p.x - from.p.x, q.to.p.z - from.p.z), run = cl(len / 0.3), pre = Math.min(0.13, (q.b - q.a) * 0.5);
          if (t >= q.a) { const u = (t - q.a) / (q.b - q.a), m = ss(0.0, 0.94, u), p = from.p.clone().lerp(q.to.p, m); r = { p, yaw: mix(from.yaw, q.to.yaw, m), lift: high * (0.55 + 0.45 * run) * Math.sin(Math.PI * Math.min(1, u * 1.03)) ** 1.0, pitch: run * (u < 0.45 ? 0.62 * (1 - ss(0, 0.45, u)) : -0.24 * ss(0.45, 0.8, u) * (1 - ss(0.88, 1, u))), down: false }; }
          else if (t > q.a - pre) r = { ...from, lift: 0, pitch: 0.62 * run * ss(q.a - pre, q.a, t), down: true }; break; } o[s] = r || { ...from, lift: 0, pitch: 0, down: true }; } return o; },
    // the walk clip's own clock: half a cycle for every step; strikeL = the clip's time when the left heel lands
    clock(t, strikeL, half) { const one = (x) => { let w = walks[0]; for (const v of walks) if (x > v.cuts[0]) w = v; const M = w.cuts.length - 1, y = cl(x, w.cuts[0], w.cuts[M]); let i = 0; while (i < M - 1 && y > w.cuts[i + 1]) i++; return strikeL + half * (i + (y - w.cuts[i]) / Math.max(1e-6, w.cuts[i + 1] - w.cuts[i]) + w.h0 + w.off); }; let a = 0; for (let i = -3; i <= 3; i++) a += one(t + i * 0.022); return a / 7; },
    weight(t) { let k = 0; for (const w of walks) k = Math.max(k, Math.min(ss(w.cuts[0] - 0.02, w.cuts[0] + 0.22, t), 1 - ss(w.cuts[w.cuts.length - 1] - 0.16, w.cuts[w.cuts.length - 1] + 0.16, t))); return k; } };
}
export function strike(B, clip) { const F = B.clips[clip]; let best = -1e9, at = 0; F.forEach((p, i) => { const q = V(0, 0, 0), T = p.q.thighL, N = p.q.shinL, a = B.rp.shinL.clone().sub(B.rp.thighL).applyQuaternion(T.clone().multiply(B.rq.thighL.clone().invert())), b = B.rp.footL.clone().sub(B.rp.shinL).applyQuaternion(N.clone().multiply(B.rq.shinL.clone().invert())); const z = q.add(a).add(b).z; if (z > best) { best = z; at = i; } }); return at / FPS; }
// keys: [[t, { name: value, … }], …] → t → values, smooth through every key with no overshoot; a name missing in a key keeps to the line between its neighbours
export function moves(K) { const names = [...new Set(K.flatMap((k) => Object.keys(k[1])))], C = names.map((n) => { const P = K.filter((k) => n in k[1]).map((k) => [k[0], k[1][n]]), N = P.length, m = P.map((_, i) => { if (!i || i === N - 1) return 0; const h0 = P[i][0] - P[i - 1][0], h1 = P[i + 1][0] - P[i][0], a = (P[i][1] - P[i - 1][1]) / h0, b = (P[i + 1][1] - P[i][1]) / h1; if (a * b <= 0) return 0; const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; return (w1 + w2) / (w1 / a + w2 / b); });
    return (t) => { if (t <= P[0][0]) return P[0][1]; if (t >= P[N - 1][0]) return P[N - 1][1]; let i = 0; while (i < N - 2 && t > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], u = (t - P[i][0]) / h, s = u * u * (3 - 2 * u); return P[i][1] * (1 - s) + P[i + 1][1] * s + h * (u * (1 - u) ** 2 * m[i] - u * u * (1 - u) * m[i + 1]); }; });
  return (t) => Object.fromEntries(names.map((n, i) => [n, C[i](t)])); }
