// The wife of the snow film: the model's own skeleton moved by a hidden Tiny (his clips and gestures), her summer clothes turned into a parka, trousers and mittens in the shader.
// w = await makeWife(); w.src is a Tiny (play, face, root); after w.src.update(dt) call w.sync().
import * as THREE from 'three';
import { GL, TS } from '../coder/scene.js';
import { Tiny } from '../../hero/tiny.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
export async function makeWife({ h = 1.52, head = 1.42, coat = '#1f7f86', trousers = '#33405a', hair = null, skin = null } = {}) {
  const src = new Tiny(await GL.loadAsync('assets/models/hero/tiny-office.glb')); src.root.scale.setScalar(TS); src.root.updateMatrixWorld(true); src.root.traverse((o) => { if (o.isMesh) o.visible = false; });
  const g = (await GL.loadAsync('assets/models/shorts/wife.glb')).scene, root = new THREE.Group(), fit = new THREE.Group(); fit.add(g); root.add(fit); root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g), k = h / (b.max.y - b.min.y); fit.scale.setScalar(k); fit.position.set(-(b.min.x + b.max.x) / 2 * k, -b.min.y * k, -(b.min.z + b.max.z) / 2 * k); root.updateMatrixWorld(true);
  const bone = (re) => { let r; g.traverse((o) => { if (!r && o.isBone && re.test(o.name)) r = o; }); if (!r) console.error('wife: no bone', re); return r; }, sb = (n) => Object.values(src.B).find((o) => o.name.replace(/\./g, '') === 'DEF-' + n.replace(/\./g, ''));
  // clothes: which material is what; 'up' puffs the cloth along the normals (bind space, metres of the model)
  const cloth = (m, hex, puff, extra = '') => { const c = m.clone(); c.map = null; c.normalMap = null; c.color = new THREE.Color(hex); c.roughness = 0.95; c.metalness = 0; c.transparent = false; c.side = THREE.DoubleSide; c.onBeforeCompile = (s) => { s.vertexShader = 'varying vec3 vB;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvB=position; ${extra.v || ''} transformed+=normal*(${puff.toFixed(4)});`); s.fragmentShader = 'varying vec3 vB;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${extra.f || ''}`); }; c.customProgramCacheKey = () => 'wife' + hex + puff + (extra.k || ''); return c; };
  const info = []; g.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.geometry.computeBoundingBox(); const n = o.material.name; info.push(n + ' ' + o.geometry.boundingBox.min.toArray().map((v) => v.toFixed(2)) + ' / ' + o.geometry.boundingBox.max.toArray().map((v) => v.toFixed(2)));
    if (/Skin_Arm/.test(n)) o.material = cloth(o.material, coat, 0.020 / 1, { k: 'arm' }); else if (/Skin_Body/.test(n)) o.material = cloth(o.material, coat, 0.018); else if (/Skin_Leg/.test(n)) o.material = cloth(o.material, trousers, 0.024); else if (n === 'lambert7') o.material = cloth(o.material, coat, 0.026); else if (n === 'lambert12' || /Default_OBJ/.test(n)) o.material = cloth(o.material, coat, 0.018);
    else if (n === 'lambert10') { o.material = o.material.clone(); o.material.transparent = false; o.material.alphaTest = 0.45; o.material.side = THREE.DoubleSide; o.material.color.set(0xb0a8a0); if (hair) { const c = new THREE.Color(hair); o.material.color.set(0xffffff); o.material.onBeforeCompile = (z) => { z.fragmentShader = z.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n{ float l=dot(diffuseColor.rgb,vec3(.45,.40,.15)); diffuseColor.rgb=vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})*(.35+3.2*l); }`); }; o.material.customProgramCacheKey = () => 'hair' + hair; } } else if (skin && /Skin_Head/.test(n)) { o.material = o.material.clone(); o.material.color.set(skin); } else if (/Cornea/.test(n)) { o.material = o.material.clone(); o.material.transparent = false; o.material.roughness = 0.2; } });
  const H = bone(/Head_0?38$/) || bone(/_Head_/);
  // limbs follow the directions of his; the trunk follows the turn of his bones from their rest
  const L = [], pair = (s, w, cs, cw, wt = 1) => L.push({ s: sb(s), cs: sb(cs), w, cw });
  const trunk = [['hips', /_Hip_/], ['spine.002', /Spine01_034$/], ['spine.003', /Spine02_035$/], ['neck', /NeckTwist01_036$/], ['head', /Head_038$/]].map(([s, r]) => { const a = sb(s), c = bone(r); return { a, c, qa: a.getWorldQuaternion(Q()).invert(), qc: c.getWorldQuaternion(Q()) }; });
  for (const S of ['L', 'R']) { const f = (n) => bone(new RegExp(`_${S}_${n}_0?\\d+$`)); pair('shoulder.' + S, f('Clavicle'), 'upper_arm.' + S, f('Upperarm')); pair('upper_arm.' + S, f('Upperarm'), 'forearm.' + S, f('Forearm')); pair('forearm.' + S, f('Forearm'), 'hand.' + S, f('Hand')); pair('hand.' + S, f('Hand'), 'f_middle.01.' + S, f('Mid1')); pair('thigh.' + S, f('Thigh'), 'shin.' + S, f('Calf')); pair('shin.' + S, f('Calf'), 'foot.' + S, f('Foot')); }
  L.splice(0, 0); const feet = ['L', 'R'].map((S) => { const a = sb('foot.' + S), c = bone(new RegExp(`_${S}_Foot_0?\\d+$`)); return { a, c, qa: a.getWorldQuaternion(Q()).invert(), qc: c.getWorldQuaternion(Q()) }; });
  const hip = trunk[0], hipS = sb('hips'), hs0 = hipS.getWorldPosition(V()).y, hw0 = hip.c.getWorldPosition(V()).y; H.scale.setScalar(head);
  const inv = Q(), setW = (o, q) => { o.parent.getWorldQuaternion(inv); o.quaternion.copy(inv.invert().multiply(q)); o.updateMatrixWorld(true); }, rq = Q(), p = V(), d1 = V(), d2 = V(), q1 = Q();
  const turn = (t) => { const now = t.a.getWorldQuaternion(q1), dq = rq.clone().invert().multiply(now).multiply(t.qa); setW(t.c, rq.clone().multiply(dq).multiply(t.qc)); };
  const w = { src, root, info, H, neck: trunk[3].c, sync() { const R = src.root; R.updateMatrixWorld(true); root.position.copy(R.position); root.quaternion.copy(R.quaternion); root.visible = R.visible; rq.copy(R.quaternion); root.updateMatrixWorld(true);
    // the hips: his height above the floor, in her measure
    turn(hip); hipS.getWorldPosition(p).sub(R.position); const y = p.y / hs0 * hw0; const f = hw0 / hs0; const at = V(p.x * f, y, p.z * f).add(R.position); hip.c.parent.worldToLocal(at); hip.c.position.copy(at); hip.c.updateMatrixWorld(true);
    for (let i = 1; i < trunk.length; i++) turn(trunk[i]);
    for (const l of L) { l.s.getWorldPosition(d1); l.cs.getWorldPosition(d2).sub(d1).normalize(); l.w.getWorldPosition(d1); l.cw.getWorldPosition(p).sub(d1).normalize(); l.w.getWorldQuaternion(q1); setW(l.w, Q().setFromUnitVectors(p, d2).multiply(q1)); }
    feet.forEach(turn); } };
  return w;
}
