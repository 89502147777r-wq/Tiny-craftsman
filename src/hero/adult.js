// A grown-up for the films (assets/models/shorts/man.glb): any humanoid skeleton under the names src/hero/motion.js works with.
//   const m = adult(gltf, 1.80), B = new Body(m, 1); B.library(ual, […]); B.library(tinyGltf, […], TINY, TINYF);   m.face({ lid, jaw, look, up })
import * as THREE from 'three';
const SIDE = { L: 'Left', R: 'Right' }, LIMB = { shoulder: 'Shoulder', upper_arm: 'Arm', forearm: 'ForeArm', hand: 'Hand', thigh: 'UpLeg', shin: 'Leg', foot: 'Foot', toe: 'ToeBase' }, FING = { f_index: 'HandIndex', f_middle: 'HandMiddle', f_ring: 'HandRing', f_pinky: 'HandPinky', thumb: 'HandThumb' };
const NAMES = { hips: 'Hips', spine001: 'Spine', spine002: 'Spine1', spine003: 'Spine2', neck: 'Neck', head: 'Head' };
for (const [s, S] of Object.entries(SIDE)) { for (const [a, b] of Object.entries(LIMB)) NAMES[a + s] = S + b; for (const [a, b] of Object.entries(FING)) for (const i of [1, 2, 3]) NAMES[`${a}0${i}${s}`] = S + b + i; }
export const TINY = Object.fromEntries(Object.keys(NAMES).filter((n) => !/^(f_|thumb)/.test(n)).map((n) => [n, 'DEF-' + n])), TINYF = (f, s) => `DEF-f_${f}01${s}`;   // the clips of tiny.glb (UAL 1)
// Fuse characters come with every material see-through, so the eyes and the teeth are drawn over the skin: only the hair and the lashes keep their holes
const solid = (o) => { const m = o.material, hair = /hair|lash/i.test(m.name + o.name) || o.geometry.attributes.position.count < 200; m.transparent = false; m.depthWrite = m.depthTest = true; m.opacity = 1; m.alphaTest = hair ? 0.35 : 0; m.side = hair ? THREE.DoubleSide : THREE.FrontSide; m.metalness = 0; m.ior = 1.45; m.specularIntensity = 0.5; m.alphaToCoverage = hair; if (o.geometry.attributes.position.count < 200) o.visible = false;   // the lashes: a black line round the eyes
  if (m.normalScale) m.normalScale.set(0.9, 0.9); m.needsUpdate = true; };
export function adult(gltf, height = 1.8) {
  const root = new THREE.Group(), inner = gltf.scene; root.add(inner); root.updateMatrixWorld(true); const B = {}, all = []; inner.traverse((o) => { if (o.isBone) all.push(o); if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; solid(o); } });
  for (const [n, a] of Object.entries(NAMES)) { const r = new RegExp(`(Character3_|mixamorig[:_]?)${a}(_0?\\d+)?$`); B[n] = all.find((o) => r.test(o.name)); if (!B[n]) throw Error('no bone ' + a); }
  const b = new THREE.Box3().setFromObject(inner, true), k = height / (b.max.y - b.min.y); inner.scale.multiplyScalar(k); inner.position.sub(new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2).multiplyScalar(k)); root.updateMatrixWorld(true);
  const F = {}; for (const o of all) if (/^(Mouth|mouth|eye_)/.test(o.name)) F[o.name] = { o, q: o.quaternion.clone(), p: o.position.clone() };
  return { root, B, clips: {}, F, all };
}
