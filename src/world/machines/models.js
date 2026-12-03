import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Loads the CC-BY machine models (see CREDITS.md). Files were optimised with
// glTF-Transform (WebP textures ≤ 1024 px, meshopt geometry). Every machine
// gets its own copy of the scene graph so its parts can move independently.
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

// Glass that lets light through (KHR_materials_transmission, MeshPhysicalMaterial.transmission > 0) — the skid steer's windows:
// while one is on the screen three.js draws the whole scene a second time each frame into a mipmapped buffer the size of the
// screen to see through it (a 5× heavier frame and a big buffer: the owner's phone hung and reloaded the page on the machine's
// view from behind). Every model's glass is made plain see-through glass instead: no transmission, transparent, a little
// tinted, reflecting the sky — on every load path (models, openings, the cab and its driver, the hand tools).
export function tameGlass(root) {
  root.traverse((o) => {
    if (!o.material) return;
    for (const m of [o.material].flat()) {
      if (!m || !(m.transmission > 0)) continue;
      m.transmission = 0; m.thickness = 0;
      const name = (m.name || '') + ' ' + (o.name || ''), kind = glassKind(m, name);
      if (!kind) {
        // (the same mark on a frame (w_tilt's PVC), on brass (the lantern): not glass — solid)
        m.transparent = false; m.depthWrite = true; m.opacity = 1;
      } else if (kind === 'frosted') {
        // (satin glass of a door: milky, only shapes through it)
        m.transparent = true; m.depthWrite = false; m.opacity = 0.8; m.roughness = 0.6; m.metalness = 0;
        if (m.color && m.color.getHSL({}).l > 0.85) m.color.setRGB(0.79, 0.8, 0.79);
        o.renderOrder = 2;
      } else if (kind === 'cover') {
        // (a beacon's coloured polycarbonate, an opal lamp shade: dense, its own colour)
        m.transparent = true; m.depthWrite = false; m.opacity = Math.max(0.6, Math.min(m.opacity ?? 1, 0.8)); m.roughness = Math.min(m.roughness ?? 0.15, 0.2);
        o.renderOrder = 2;
      } else fresnelize(m, o);
      m.needsUpdate = true;
    }
  });
  return root;
}
// what a material with transmission is: 'glass', 'frosted', 'cover' (a beacon's cap, a lamp's shade) or null (a frame, brass…)
export function glassKind(m, name = m.name || '') {
  if (/frosted|satin|matt?e?_?glass/i.test(name)) return 'frosted';
  if (/beacon|roof_light|light_cover|lamp|shade|lens|opal|bulb/i.test(name)) return 'cover';
  if (/glass|glas|vidro|window|windscreen|windshield|cover|pane|visor/i.test(name)) return 'glass';
  return null;
}
// plain see-through glass of a machine (the realist): seen by its reflection — Fresnel (4 % head on, ~40 % at 80°), see-through
// 0,2 head on up to 0,9 grazing; the sky's reflection added on top, not dimmed with the glass's opacity; a faint green;
// no transmission (no second pass of the scene)
export function fresnelize(m, o) {
  m.transparent = true; m.depthWrite = false; m.opacity = 1; m.metalness = 0; m.roughness = Math.min(m.roughness ?? 0.08, 0.1); m.envMapIntensity = 1;
  if (m.color && m.color.getHSL({}).l > 0.85) m.color.setRGB(0.58, 0.7, 0.64);   // (sRGB ≈ 200/218/210)
  m.userData.fresnelGlass = true;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float cvG = abs(dot(normalize(normal), normalize(vViewPosition)));
      float frG = 0.04 + 0.96 * pow(1.0 - cvG, 5.0);
      float aG = clamp(0.20 + 0.70 * frG, 0.0, 0.9);
      vec3 specG = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
      vec3 difG = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
      gl_FragColor = vec4((difG * aG + specG) / aG, aG);`);
  };
  m.customProgramCacheKey = () => 'fresnelGlass';
  if (o) o.renderOrder = 2;
}

export function loadModel(name) {
  if (!cache.has(name)) {
    cache.set(name, new Promise((res, rej) => loader.load(`assets/models/${name}.glb`, (g) => {
      tameGlass(g.scene);
      g.scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) { if (m.map) m.map.anisotropy = 4; if (m.transparent && m.opacity > 0.9 && !/glass/i.test(m.name)) { m.transparent = false; m.depthWrite = true; if (m.map) m.alphaTest = 0.5; } }   // (an opaque part marked BLEND: the loader turned its depth writes off — what is drawn after it would cover it; a leaf card's cut-out kept by the alpha test, a glass left see-through)
        }
      });
      res(g);
    }, undefined, rej)));
  }
  return cache.get(name).then((g) => ({ scene: g.scene.clone(true), animations: g.animations }));
}

export function findNode(root, name) {
  let out = null;
  root.traverse((o) => { if (!out && o.name === name) out = o; });
  return out;
}

// Wrap a loaded scene so that: forward = +X, it stands on y = 0, its centre
// (or a chosen pivot) sits at the origin, and its size matches the real
// machine at 1:12. `forward` is the model's own forward axis.
export function normalise(scene, { forward = '+z', length, height, pivot }) {
  const holder = new THREE.Group();
  const turn = new THREE.Group();
  turn.add(scene);
  turn.rotation.y = { '+z': Math.PI / 2, '-z': -Math.PI / 2, '+x': 0, '-x': Math.PI }[forward];
  holder.add(turn);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(turn);
  const size = box.getSize(new THREE.Vector3());
  const k = length ? length / size.x : height / size.y;
  turn.scale.setScalar(k);
  holder.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(turn);
  const c = pivot ? pivot.getWorldPosition(new THREE.Vector3()) : b2.getCenter(new THREE.Vector3());
  turn.position.set(-c.x, -b2.min.y, -c.z);
  holder.updateMatrixWorld(true);
  return { holder, scale: k };
}
