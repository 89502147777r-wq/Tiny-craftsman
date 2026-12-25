// «He flooded his own basement» — so far one still (t = 0), the owner's sample of the new picture.
import * as THREE from 'three';
{ let s = 11; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
import { V, PI, stage, arms, captioner, run } from '../kit.js';
import { buildScene, G, TS, HX, HW, BW } from './scene.js';
import { look } from '../look.js';
const q = new URLSearchParams(location.search), { renderer, cap, camera } = stage(q), W = await buildScene(renderer), { scene, tiny } = W, TR = tiny.root, A = arms(tiny, TS), LK = look(renderer, scene, camera, { ao: +(q.get('ao') ?? 1) }); W.press?.(1);
const X = HX + HW;
function world(t, dt, last) {
  G.time.value = t; W.sky.uniforms.tm.value = t; const pose = +(q.get('pose') || 2); if (!tiny.curName) { tiny.play(['Fixing_Kneeling', 'Crouch_Idle_Loop', 'Idle_Loop'][pose], { fade: 0 }); tiny.face('happy'); }
  TR.position.set(X + 0.92, 0, BW.z - 0.72); TR.rotation.set(0, -0.62, 0); tiny.update(dt || 0.4); TR.updateMatrixWorld(true);
  const n = V(X + 0.60, 0.80, BW.z - 0.33), d = V(X - 0.02, 0.44, BW.z + 0.08).sub(n).normalize(); A.hold(n, 0.035, +(q.get('st') || 1.35)); A.nod(+(q.get('nod') || 0));
  W.nozzle.position.copy(n); W.nozzle.quaternion.setFromUnitVectors(V(0, 1, 0), d); W.jetTo(n.clone().addScaledVector(d, 0.10), d.clone().multiplyScalar(4.4), 0.27);
  const bk = n.clone().addScaledVector(d, -0.07); W.hoseTo([bk, bk.clone().addScaledVector(d, -0.07), bk.clone().addScaledVector(d, -0.13).add(V(0.09, -0.10, 0.09)), V(X + 1.12, 0.30, BW.z + 0.35), V(X + 1.32, 0.05, BW.z + 0.95), V(X + 1.95, 0.05, BW.z + 0.75), V(X + 2.15, 0.05, BW.z - 0.4), V(X + 1.8, 0.05, -3.0), V(X + 0.95, 0.05, -3.6), V(X + 0.35, 0.10, -3.45), V(X + 0.13, 0.5, -3.16), V(X + 0.11, 0.84, -3.15)]);
  if (!last) return; const cp = V(X + 2.45, 1.38, 2.45), ct = V(X + 0.84, 0.97, -2.0); camera.position.copy(cp); camera.lookAt(ct); camera.fov = 47; camera.near = 0.06; camera.setViewOffset(900, 1600, 0, 90, 900, 1600); LK.U.uFoc.value = cp.distanceTo(ct);
  const S = W.sun; S.color.setHex(0xffdcae); S.intensity = 3.0; S.target.position.set(X + 0.6, 0.4, -1.8); S.position.set(X + 9.5, 12.5, 7.5); S.target.updateMatrixWorld(); Object.assign(S.shadow.camera, { left: -11, right: 11, top: 12, bottom: -11, near: 1, far: 45 }); S.shadow.camera.updateProjectionMatrix(); S.shadow.radius = 4; scene.environmentIntensity = 0.60; W.hemi.color.setHex(0xc9dcf5); W.hemi.groundColor.setHex(0x9a8a5e); W.hemi.intensity = 0.75;
}
const caps = captioner(cap, [[0, 0.3, 'The'], [0.3, 0.6, 'river'], [0.6, 1, 'is']], 1, /^river$/i);
run(q, 1, world, () => { LK.draw(); caps(0.2); }, { W, camera, tiny, LK });
