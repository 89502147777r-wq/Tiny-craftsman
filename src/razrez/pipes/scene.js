import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, metreUV, tex } from '../room.js';
import { stream, COLD } from '../air.js';
import { buildLabels } from '../labels.js';
import { stateAt, DUR, EXT, PL } from './film.js';
import { PIPES_SOUND, gurgle } from './sound.js';
import { buildIce } from './ice.js';
import { buildPlinth } from './plinth.js';

// Series 3 «Разрез: почему лопаются трубы» (docs/ideas/razrez.md «Серия 3»). Two sets:
//  · the section (at the origin): a dacha's wall cut open — the warm room over the floor (plank wall, the sink, the tap, the gauge) and the
//    crawlspace under it (the concrete foundation with its vent open to the frost, the soil); the copper water pipe comes up out of the
//    ground, runs along the foundation past the vent, rises through the floor to the tap. The hero: the copper close, a shallow focus.
//  · the exterior (at EXT): the dacha in the snow at night, the forest, icicles, one warm window.
// The models — Sketchfab CC BY (assets/models/razrez/pipes/, CREDITS.md); drawn here only what no model gives: the pipe itself (its
// bulge and its split), the ice and the water inside it (the x-ray), the jet, the drops, the insulation.
export const series = { id: 'pipes', DUR, stateAt, sound: PIPES_SOUND, file: 'tiny-craftsman-razrez-pipes.mp4' };

// the plan (m): the wall's room face z = 0 (the foundation's inner face too), the room's floor y = 0, the crawlspace's soil −0,75; the pipe
// Ø22 copper 15 mm off the wall (its axis z = 0,026); the vent 200 × 160 in the foundation; the run along the foundation at y −0,33; the
// riser at x 0,45 to the tap at 1,02; the gauge on a tee at 0,6; the burst between 0,2 and 0,4 (the warm part, by the sink)
export const V = {
  r: 0.011, wall: 0.0009, z: 0.026, floor: 0, joist: -0.19, soil: -0.75, depth: 0.9, x0: -1.3, x1: 1.1, roomTop: 1.75,
  run: { y: -0.33, x0: -0.55, x1: 0.45 }, vent: { x0: -0.345, x1: -0.155, y0: -0.46, y1: -0.23, t: 0.35 },   // (0,19 × 0,23 through a 0,35 stone plinth — the realist)
  riser: { x: 0.45, top: 1.02 }, tap: { x: 0.25 }, gauge: { y: 0.6 }, burst: { y0: 0.2, y1: 0.4 }, plug: { x0: -0.4, x1: -0.1 },
  sink: { x: 0.13, top: 0.86 }, theta: 1.0,   // (the split faces the hook's camera)
};

const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);
const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const cl = (x) => Math.max(0, Math.min(1, x));
// (a box's uv in metres, each face by its own plane — no streaks on the faces across the cut)
function boxUV(g) { const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); const [a, b] = ay > 0.5 ? [p.getX(i), p.getZ(i)] : ax > 0.5 ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[2 * i] = a; uv[2 * i + 1] = b; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(uv.slice(), 2)); return g; }
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

// a polyline with its corners rounded (radius r: a copper elbow's bend) → a curve
function rounded(pts, r) {
  const P = pts.map((p) => new THREE.Vector3(...p)), C = new THREE.CurvePath(); let from = P[0];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i].clone().sub(P[i - 1].clone().sub(P[i]).normalize().multiplyScalar(-r)), b = P[i].clone().add(P[i + 1].clone().sub(P[i]).normalize().multiplyScalar(r));
    C.add(new THREE.LineCurve3(from, a)); C.add(new THREE.QuadraticBezierCurve3(a, P[i], b)); from = b;
  }
  C.add(new THREE.LineCurve3(from, P[P.length - 1])); return C;
}
// a mesh's triangles kept only where keep(centroid in world) — to cut a model's part out
function cutTris(o, keep) { o.updateMatrixWorld(true); const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), P = g.attributes.position, ks = [], c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let t = 0; t < P.count; t += 3) { c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(P, t + k)); c.multiplyScalar(1 / 3).applyMatrix4(o.matrixWorld); if (keep(c)) ks.push(t); }
  const ng = new THREE.BufferGeometry(); for (const [n, at] of Object.entries(g.attributes)) { const A = new at.array.constructor(ks.length * 3 * at.itemSize); ks.forEach((t, q) => { for (let k = 0; k < 3; k++) for (let i = 0; i < at.itemSize; i++) A[(q * 3 + k) * at.itemSize + i] = at.array[(t + k) * at.itemSize + i]; }); ng.setAttribute(n, new THREE.BufferAttribute(A, at.itemSize, at.normalized)); }   // (meshopt's quantised attributes: their type and normalisation kept)
  o.geometry = ng; return P.count / 3 - ks.length; }
// a canvas texture (size w×h): draw(ctx)
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }

export async function buildScene(ctx) {
  const { scene, camera, renderer } = ctx;
  renderer.localClippingEnabled = true;   // (the pipe cut open at the vent: ice.js)
  const R = rng(0x91e0a5);
  // ---- the shell's day lights off (its night lamp too): this series lights itself
  for (const o of ctx.outdoor) if (!o.isPoints) o.visible = false;
  ctx.shade.visible = false;
  const shellHemi = scene.children.filter((o) => o.isHemisphereLight);
  scene.background = new THREE.Color(0x05070b);

  // ---- the reflections for the metal: a small warm room (the lamp a bright panel, the plank walls dark brown, a cold blue patch — the vent)
  const envMap = (() => { const es = new THREE.Scene(), bm = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
    es.add(new THREE.Mesh(new THREE.BoxGeometry(6, 4, 6), bm(0x7a5638)));
    { const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0x3a2414 })); f.rotation.x = -Math.PI / 2; f.position.y = -1.2; es.add(f); }
    const pan = (c, w, h, p, lookAt) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(...lookAt); es.add(m); };
    pan(new THREE.Color(0xffc690).multiplyScalar(14), 0.9, 0.6, [-0.6, 1.6, 1.6], [0, 0, 0]);
    // (one tall bright strip — a doorway's light — the copper's long highlight line from the macro's side; the realist: ≤ 2 highlights)
    pan(new THREE.Color(0xffd9b4).multiplyScalar(3.2), 1.1, 3.2, [1.8, 0.5, 2.2], [0, 0.5, 0]);   // (wide and soft: a broad metal sheen, not a glass tube's hard line — the owner 2026-12-18)
    pan(new THREE.Color(0xffe2c4).multiplyScalar(6), 0.6, 0.6, [0.4, 2.0, 0.4], [0, 0, 0]);
    pan(new THREE.Color(0x6f9cff).multiplyScalar(1.6), 0.8, 0.4, [-1.2, -0.8, -2.9], [0, 0, 0]);
    const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(es, 0.03).texture; pm.dispose(); return t; })();
  const env = (m, i) => { m.envMap = envMap; m.envMapIntensity = i; return m; };

  // ---- the lights. The room: a warm lamp (a bulb under a shade up and left, out of the frame) with its shadow; a warm fill. The crawlspace:
  // the moonlit snow's cold light through the vent (a blue spot from outside) and a faint blue fill. The exterior: the moon, the sky
  const room = new THREE.Group(), ext = new THREE.Group(); scene.add(room, ext);
  const lampS = new THREE.SpotLight(0xffb978, 9, 0, 1.0, 0.9, 2); lampS.position.set(-0.35, 1.65, 1.0); lampS.target.position.set(0.35, 0.45, 0);
  lampS.castShadow = true; lampS.shadow.mapSize.set(1024, 1024); lampS.shadow.bias = -0.0002; lampS.shadow.normalBias = 0.004; lampS.shadow.radius = 6; lampS.shadow.camera.near = 0.2; lampS.shadow.camera.far = 4;
  const lampFill = new THREE.PointLight(0xffa766, 0.5, 1.35, 2); lampFill.position.set(0.95, 0.75, 0.75);   // (a second, lower warm source on the right: the copper's lit side toward the macro's camera; no shadow — so it ends at 1,35 m, short of the crawlspace and the snow outside)
  const ventS = new THREE.SpotLight(0x8fb4ff, 2.6, 0, 0.42, 0.6, 2); ventS.position.set(-0.26, -0.18, -1.1); ventS.target.position.set(-0.22, -0.5, 0.55);
  ventS.castShadow = true; ventS.shadow.mapSize.set(1024, 1024); ventS.shadow.bias = -0.0015; ventS.shadow.normalBias = 0.012; ventS.shadow.radius = 8; ventS.shadow.camera.near = 0.3; ventS.shadow.camera.far = 3;
  const crawlFill = new THREE.HemisphereLight(0x3d5a88, 0x0b0c10, 0.25);
  // (the crawlspace's own dim cold light — the night's glow through the other vents, off the snow)
  const crawlKey = new THREE.PointLight(0x8ea6d2, 1.1, 0, 2); crawlKey.position.set(0.15, -0.4, 0.8); room.add(crawlKey);
  room.add(lampS, lampS.target, lampFill, ventS, ventS.target, crawlFill);
  const moon = new THREE.DirectionalLight(0xa9c2ff, 1.25); moon.position.set(EXT[0] - 14, 18, EXT[2] + 10); moon.target.position.set(EXT[0], 0, EXT[2]);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 }); moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.02;
  const sky = new THREE.HemisphereLight(0x3a5788, 0x101420, 0.55);
  ext.add(moon, moon.target, sky);

  // ================= the section =================
  const M = {
    // (monolithic concrete, light grey: the formwork's board lines every 0,12 m and its tie holes Ø22 every 0,8 m — an ao map in metres)
    conc: (() => { const r = [1 / 0.8, 1 / 0.8], ao = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) { const y = i * h / 8; x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, y, w, 1.5); x.fillStyle = `rgba(0,0,0,${0.03 + 0.05 * R()})`; x.fillRect(0, y + 2, w, h / 8 - 3); }
      x.fillStyle = 'rgba(20,20,20,0.85)'; for (const [a, b] of [[0.25, 0.31], [0.75, 0.81]]) { x.beginPath(); x.arc(a * w, b * h, 3.0, 0, 7); x.fill(); } }, false); ao.repeat.set(1 / 0.8, 1 / 0.8);
      return new THREE.MeshStandardMaterial({ map: tex('assets/textures/rough_concrete/diff.jpg', r, true), normalMap: tex('assets/textures/rough_concrete/nor_gl.jpg', r), aoMap: ao, color: 0xf2eee6, roughness: 0.92 }); })(),   // (no arm map in this set)
    planks: pbr('assets/textures/raw_plank_wall', 1.0, { color: 0x8c8e8a }),   // (the boards grey with age — the copper and the water read on them, not lost in one orange; the owner 2026-12-18)
    floor: pbr('assets/textures/hinoki_planks', 0.9, { color: 0xc89c6c }),
    soil: pbr('assets/textures/excavated_soil_wall', 0.9, { color: 0xd6bf9f, emissive: 0x1c1610 }),
    cut: new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.95 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xeef3ff, roughness: 0.8, emissive: 0x2a3f66, emissiveIntensity: 0.35 }),
    // (the moonlit snow at the vent's end: the brightest thing in the crawlspace, cold — it lights itself)
    ventSnow: new THREE.MeshBasicMaterial({ color: 0x3a4a70 }),
  };
  const box = (x0, x1, y0, y1, z0, z1, mat, uv = 'xy', grp = room) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (uv === 'auto') boxUV(g); else if (uv) metreUV(g, uv[0], uv[1]); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; grp.add(m); return m; };
  const { x0, x1, depth: D, vent: vt } = V;
  // the foundation (its inner face z = 0, 400 thick) round its vent; the vent's tunnel (its sides concrete); the snow outside seen through it
  // (the plinth is split stone, as seen outside — its channel's sides the same stones, cut through)
  M.stoneF = pbr('assets/textures/rustic_stone_wall_02', 1.25, { color: 0x8c939c });
  box(x0, x1, V.soil - 0.3, vt.y0, -vt.t, 0, M.stoneF, 'auto'); box(x0, x1, vt.y1, V.joist, -vt.t, 0, M.stoneF, 'auto');
  box(x0, vt.x0, vt.y0, vt.y1, -vt.t, 0, M.stoneF, 'auto'); box(vt.x1, x1, vt.y0, vt.y1, -vt.t, 0, M.stoneF, 'auto');
  { const g = new THREE.PlaneGeometry(1.4, 0.7), m = new THREE.Mesh(g, M.ventSnow); m.position.set(-0.25, -0.45, -vt.t - 0.35); room.add(m);
    // (the snow drifted into the vent: a wedge on its floor, thicker outside)
    const w = new THREE.BufferGeometry(), a = vt.x0 + 0.003, b = vt.x1 - 0.003, y = vt.y0 + 0.001;
    w.setAttribute('position', new THREE.Float32BufferAttribute([a, y, -vt.t, b, y, -vt.t, b, y + 0.022, -vt.t, a, y, -vt.t, b, y + 0.022, -vt.t, a, y + 0.022, -vt.t,
      a, y + 0.022, -vt.t, b, y + 0.022, -vt.t, b, y, -0.12, a, y + 0.022, -vt.t, b, y, -0.12, a, y, -0.12], 3)); w.computeVertexNormals();
    const wm = new THREE.Mesh(w, M.snow); wm.material = M.snow.clone(); M.wedge = wm.material; M.ventSnowMesh = m; wm.material.side = THREE.DoubleSide; wm.receiveShadow = true; room.add(wm);
    // (the grille at its outer mouth — the same rusty louvered steel grille seen outside (grille.glb): 8 louvers 45°, the outer edge
    // down; the moonlight through them in bands on the pipe and the soil)
    const lv = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.8, metalness: 0.4, side: THREE.DoubleSide });   // (backlit: their inner faces in the dark, their lips catching the snow's light)
    const rimeM = new THREE.MeshStandardMaterial({ color: 0x7d8aa3, roughness: 0.9 }); M.rime = rimeM;   // (backlit: grey on the slits' blue, not white stripes)
    for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(vt.x1 - vt.x0, 0.022, 0.0012), lv); m.rotation.x = -0.6;
      m.position.set((vt.x0 + vt.x1) / 2, vt.y0 + (k + 0.5) * (vt.y1 - vt.y0) / 7, -vt.t + 0.012); m.castShadow = true; room.add(m);
      // (the rime and blown snow on each louver's upper lip)
      const r = new THREE.Mesh(new THREE.BoxGeometry(vt.x1 - vt.x0 - 0.004, 0.0025, 0.004), rimeM); r.position.set(0, 0.011, 0.0012); m.add(r); }
    // (the snow blown in and fallen off the channel's lip: a fan on the soil under the vent, 0,3 m out, thin at its edge)
    const fg = new THREE.CircleGeometry(1, 40, 0, Math.PI); fg.rotateX(-Math.PI / 2); fg.scale(0.28, 1, -0.3); const fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) { const r = Math.hypot(fp.getX(i) / 0.28, fp.getZ(i) / 0.3); fp.setY(i, 0.025 * Math.max(0, 1 - r) ** 1.5); } fg.computeVertexNormals();
    const fan = new THREE.Mesh(fg, M.snow.clone()); fan.material.color.set(0xb8c4dc); fan.material.emissiveIntensity = 0.12; fan.material.side = THREE.DoubleSide;
    fan.position.set((vt.x0 + vt.x1) / 2, V.soil + 0.002, 0.004); fan.receiveShadow = true; room.add(fan); M.fan = fan; }
  // the soil of the crawlspace, its cut along the front; the floor: boards 40 over joists 150, its cut along the front; the plank wall over it
  box(x0, x1, V.soil - 0.3, V.soil, 0, D, M.soil, 'auto');
  box(x0, x1, -0.04, 0, 0, D, M.floor, 'xz');
  // (the boards' sawn ends along the cut: wood, darker; the bay between the joists filled with mineral wool, yellow-grey)
  box(x0, x1, -0.04, 0, D, D + 0.001, new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9, emissive: 0x3a2412, map: canvasTex(256, 32, (x, w, h) => { x.fillStyle = '#b08a62'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 18 + 10 * R()) { x.fillStyle = 'rgba(60,35,15,0.6)'; x.fillRect(i, 0, 1.5, h); } for (let i = 0; i < 60; i++) { x.strokeStyle = 'rgba(90,60,30,0.35)'; x.beginPath(); x.arc(R() * w, h * (0.5 + R()), 6 + 14 * R(), 0, 7); x.stroke(); } }) }), 'xy');
  box(x0, x1, V.joist, -0.04, 0, D, new THREE.MeshStandardMaterial({ color: 0xc9b98a, roughness: 1, emissive: 0x2e2818, map: canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#c7b688'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { const v = 150 + 80 * R(); x.strokeStyle = `rgba(${v},${v * 0.9 | 0},${v * 0.6 | 0},0.5)`; x.beginPath(); const a = R() * w, b = R() * h; x.moveTo(a, b); x.quadraticCurveTo(a + 6 * R(), b - 4, a + 10 * R() - 5, b + 3 * R()); x.stroke(); } }) }), 'auto');
  { const j = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.85 }); for (const jx of [-0.95, 0.2, 0.95]) box(jx - 0.025, jx + 0.025, V.joist, -0.04, 0, D - 0.002, j, null); }
  box(x0, x1, 0, V.roomTop, -0.15, 0, M.planks); box(x0, x1, V.roomTop, V.roomTop + 0.01, -0.15, 0, M.cut, null);
  // (the skirting along the wall)
  box(x0, x1, 0, 0.07, 0, 0.018, new THREE.MeshStandardMaterial({ color: 0x8c6342, roughness: 0.6 }), null);
  // the dark beyond the section's ends
  box(x0 - 0.02, x0, V.soil - 0.3, V.roomTop, -0.5, D, M.cut, null); box(x1, x1 + 0.02, V.soil - 0.3, V.roomTop, -0.5, D, M.cut, null);

  // ---- the pipe: copper Ø22 × 0,9, rounded elbows (r 35 mm); its two pieces round the burst's piece; clips on the wall
  // (half a year at a dacha: dull brownish copper, darker patches 10–30 mm (the realist), drawing lines faint)
  const coppTex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#c98f70'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { const y = R() * h, a = 0.04 + 0.06 * R(); x.strokeStyle = R() < 0.5 ? `rgba(240,190,160,${a})` : `rgba(80,40,20,${a})`; x.lineWidth = 0.5 + R(); x.beginPath(); x.moveTo(R() * w, y); x.lineTo(R() * w + 200, y); x.stroke(); }
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${70 + 30 * R() | 0},${38 + 10 * R() | 0},22,${0.05 + 0.08 * R()})`; x.beginPath(); x.ellipse(R() * w, R() * h, 6 + 14 * R(), 4 + 8 * R(), R() * 3, 0, Math.PI * 2); x.fill(); } });
  const roughTex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#6a6a6a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { const v = 70 + 90 * R(); x.strokeStyle = `rgba(${v},${v},${v},0.35)`; x.beginPath(); const y = R() * h; x.moveTo(R() * w, y); x.lineTo(R() * w + 160, y); x.stroke(); } }, false);
  const copper = env(new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: coppTex, metalness: 1, roughness: 0.5, roughnessMap: roughTex, side: THREE.DoubleSide }), 0.85);
  // (the pipe's inside, seen through the split: dark — full of water, no light gets in; lit like the outside it read as a see-through tube)
  const inDark = { value: 1 };   // (off in the x-ray: there the far wall is seen through the near one)
  copper.onBeforeCompile = (sh) => { sh.uniforms.uInDark = inDark; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uInDark;')
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (gl_FrontFacing) gl_FragColor.rgb *= mix(1.0, 0.12, uInDark);   // (these tubes wind inward: their outside is the back face)'); };
  const z = V.z, rr = 0.035, ry = V.run.y, rx = V.riser.x;
  const pathA = rounded([[V.run.x0, V.soil - 0.05, z], [V.run.x0, ry, z], [rx, ry, z], [rx, V.burst.y0, z]], rr);
  const pathB = rounded([[rx, V.burst.y1, z], [rx, V.riser.top, z], [V.tap.x, V.riser.top, z]], rr);
  const pathAll = rounded([[V.run.x0, V.soil - 0.05, z], [V.run.x0, ry, z], [rx, ry, z], [rx, V.riser.top, z], [V.tap.x, V.riser.top, z]], rr);
  const tube = (path, r, segs, s0 = 0, v0 = 0) => { const g = new THREE.TubeGeometry(path, segs, r, 28, false), len = path.getLength(), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (s0 + uv.getX(i) * len) / 0.25, uv.getY(i) + v0); return g; };
  // (the around-coordinate v of a direction (sx, sz) off the riser's axis, in a tube's frame at its end u: so the pieces' patina lines up)
  const vOf = (path, u, sx, sz) => { const F = path.computeFrenetFrames(200, false), k = Math.round(u * 200), N = F.normals[k], B = F.binormals[k];
    const phi = Math.atan2(sx * B.x + sz * B.z, -(sx * N.x + sz * N.z)); return ((phi / (Math.PI * 2)) % 1 + 1) % 1; };
  const LA = pathA.getLength(), vA = (th) => vOf(pathA, 1, Math.sin(th), Math.cos(th)), vB0 = vOf(pathB, 0, Math.sin(V.theta), Math.cos(V.theta));
  const pipeA = new THREE.Mesh(tube(pathA, V.r, 300), copper), pipeB = new THREE.Mesh(tube(pathB, V.r, 160, LA + V.burst.y1 - V.burst.y0, vA(V.theta) - vB0), copper);
  for (const p of [pipeA, pipeB]) { p.castShadow = p.receiveShadow = true; p.renderOrder = 3; room.add(p); }
  // the ends cut square (seen at the tap's side? no: the tap screws on); the soil hides the bottom end

  // ---- the burst piece (y 0,2…0,4 on the riser): a grid round the axis, rebuilt each frame — the bulge, then the fish-mouth split
  // facing the hook's camera, its lips curled out; drawn both sides (the inside seen through the split)
  const NA = 64, NL = 56, bG = new THREE.BufferGeometry(), bP = new Float32Array(NA * NL * 3), bUV = new Float32Array(NA * NL * 2), bI = [];
  // (round the riser the angle th and the tube's v run the same way or the other: the sign from a small step)
  const vT = vA(V.theta), dv = ((vA(V.theta + 0.01) - vT + 1.5) % 1) - 0.5 > 0 ? 1 : -1;
  for (let j = 0; j < NL; j++) for (let i = 0; i < NA; i++) { const k = j * NA + i; bUV[2 * k] = (LA + (V.burst.y1 - V.burst.y0) * j / (NL - 1)) / 0.25; bUV[2 * k + 1] = vT + dv * i / (NA - 1);
    if (i < NA - 1 && j < NL - 1) bI.push(k, k + NA, k + 1, k + 1, k + NA, k + NA + 1); }
  bG.setAttribute('position', new THREE.BufferAttribute(bP, 3)); bG.setAttribute('uv', new THREE.BufferAttribute(bUV, 2)); bG.setIndex(bI);
  const burstMesh = new THREE.Mesh(bG, copper); burstMesh.castShadow = burstMesh.receiveShadow = true; burstMesh.renderOrder = 3; burstMesh.frustumCulled = false; room.add(burstMesh);
  const BY = (V.burst.y0 + V.burst.y1) / 2, BL = V.burst.y1 - V.burst.y0;
  // (the lips' torn edge: a strip with the wall's 0,9 mm between the outer and the inner face, fresh pink copper — lighter on the break)
  const lipM = env(new THREE.MeshStandardMaterial({ color: 0xf0a888, metalness: 0.9, roughness: 0.35, side: THREE.DoubleSide }), 1.4);
  const lG = new THREE.BufferGeometry(), lP = new Float32Array(2 * NL * 2 * 3), lI = [];
  for (const s2 of [0, 1]) for (let j = 0; j < NL - 1; j++) { const k = s2 * NL * 2 + j * 2; lI.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  lG.setAttribute('position', new THREE.BufferAttribute(lP, 3)); lG.setIndex(lI);
  const lips = new THREE.Mesh(lG, lipM); lips.frustumCulled = false; lips.renderOrder = 3; room.add(lips);
  const tear = Array.from({ length: NL }, () => R() - 0.5);   // (each row's tear: the edge ragged ±12 %)
  let lastB = '';
  function setBurst(bulge, split) {
    const key = bulge.toFixed(4) + split.toFixed(4); if (key === lastB) return; lastB = key;
    // the realist: bulge 8–15 % before it gives (here 13 %), over ~70 mm; the fish-mouth ~48 mm long, open 5 mm at its middle, its lips
    // curled out 1–2 mm
    for (let j = 0; j < NL; j++) { const v = j / (NL - 1), y = V.burst.y0 + BL * v, b = Math.exp(-Math.pow((v - 0.5) / 0.17, 2));
      const o = split * Math.max(0, 1 - Math.pow((v - 0.5) / 0.12, 2)), gap = 0.165 * o * (1 + 0.24 * tear[j]);
      for (let i = 0; i < NA; i++) { const a = i / (NA - 1), th = V.theta + gap + a * (Math.PI * 2 - 2 * gap), edge = Math.max(sm((0.12 - a) / 0.12), sm((a - 0.88) / 0.12));
        const r = V.r * (1 + 0.13 * bulge * b) * (1 + 0.12 * o * edge), k = 3 * (j * NA + i);
        bP[k] = rx + r * Math.sin(th); bP[k + 1] = y; bP[k + 2] = z + r * Math.cos(th); }
      for (const [s2, i] of [[0, 0], [1, NA - 1]]) { const k = 3 * (j * NA + i), dx = bP[k] - rx, dz = bP[k + 2] - z, d = Math.hypot(dx, dz) || 1, w = V.wall * (o > 0.02 ? 1 : 0), q = 3 * (s2 * NL * 2 + j * 2);
        lP[q] = bP[k]; lP[q + 1] = y; lP[q + 2] = bP[k + 2]; lP[q + 3] = bP[k] - dx / d * w; lP[q + 4] = y; lP[q + 5] = bP[k + 2] - dz / d * w; } }
    bG.attributes.position.needsUpdate = true; bG.computeVertexNormals(); lG.attributes.position.needsUpdate = true; lG.computeVertexNormals(); lips.visible = split > 0.01;
  }
  setBurst(0, 0);

  // ---- the water and the ice inside (the x-ray): a core along the whole pipe, coloured by where it is — the ice plug at the vent (as thick
  // as the water: the 9 % go along the pipe — the realist; clear blue at the wall, milky in the middle, where the air was pushed as it froze
  // from the wall in), the trapped water between it and the tap (its colour from blue to red with the pressure; light bands running from the
  // plug's end toward the tap while the ice pushes), the mains' side calm blue; slow streaks while the water still moves
  const sAt = (() => { const pts = pathAll.getSpacedPoints(2000), L = pathAll.getLength(); return (x) => { let best = 0, d = 9; pts.forEach((p, i) => { const e = Math.hypot(p.x - x, p.y - ry); if (e < d) { d = e; best = i; } }); return best / 2000 * L; }; })();
  const sPlug = [sAt(V.plug.x0), sAt(V.plug.x1), pathAll.getLength(), sAt(-0.25)];
  const coreU = { uLen: { value: sPlug[2] }, uA: { value: 1 }, uB: { value: 0 }, uIce: { value: 0 }, uP: { value: 0 }, uX: { value: 0 }, uT: { value: 0 }, uFlow: { value: 1 }, uPush: { value: 0 } };
  const coreM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: coreU,
    vertexShader: `uniform float uLen; varying float vS; varying vec3 vN, vV; varying vec2 vUv;
      void main() { vUv = uv; vS = uv.x * uLen;
        vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uA, uB, uIce, uP, uX, uT, uFlow, uPush; varying float vS; varying vec3 vN, vV; varying vec2 vUv;
      float h(float x) { return fract(sin(x * 91.7) * 43758.5); }
      void main() { float rim = pow(1.0 - abs(dot(vN, vV)), 1.5);
        float inIce = smoothstep(uA - 0.004, uA + 0.002, vS) * (1.0 - smoothstep(uB - 0.002, uB + 0.004, vS)) * step(0.001, uB - uA);
        vec3 blue = vec3(0.12, 0.45, 1.0), hot = vec3(1.0, 0.18, 0.08);
        float trapped = step(uB, vS) * step(0.999, uIce) * step(0.001, uB - uA);
        vec3 c = mix(blue, mix(vec3(1.0, 0.6, 0.15), hot, smoothstep(0.4, 1.0, uP)), trapped * smoothstep(0.0, 0.25, uP));
        float streak = 0.75 + 0.25 * sin((vS - uT * 0.08 * uFlow) * 140.0);
        // (the ice's push: light bands leaving the plug's end toward the tap, fading with the distance)
        float push = trapped * uPush * smoothstep(0.55, 1.0, sin((vS - uB - uT * 0.22) * 70.0)) * exp(-(vS - uB) * 1.6);
        vec3 ice = mix(vec3(0.95, 0.97, 1.0) * (0.88 + 0.22 * h(floor(vS * 400.0) + floor(vUv.y * 9.0))), vec3(0.5, 0.75, 1.0), rim);
        c = mix(c * streak + vec3(0.7, 0.85, 1.0) * push * 0.8, ice, inIce);
        float a = mix(0.55 + 0.35 * rim, mix(0.92, 0.42, rim), inIce);
        gl_FragColor = vec4(c * (0.75 + 0.6 * rim), a * uX); if (gl_FragColor.a < 0.004) discard; }` });
  const core = new THREE.Mesh(tube(pathAll, V.r - V.wall - 0.0004, 600), coreM); { const uv = core.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.25 / sPlug[2]); }
  core.renderOrder = 2; core.frustumCulled = false; room.add(core);
  // (a halo round it in the x-ray — the pipe read on the wide shot, where 22 mm is a few pixels)
  const haloM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uX: { value: 0 } }, vertexShader: 'varying vec3 vN, vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uX; varying vec3 vN, vV; void main() { float f = pow(abs(dot(vN, vV)), 2.0); gl_FragColor = vec4(vec3(0.35, 0.7, 1.0) * f * 0.35 * uX, 1.0); }' });
  const halo = new THREE.Mesh(tube(pathAll, V.r * 2.6, 300), haloM); halo.renderOrder = 9; halo.frustumCulled = false; room.add(halo);

  // ---- the frost on the pipe at the vent (outside the copper): white crystals in patches, thicker toward the vent
  // (needles 0,5–2 mm in clusters, the copper showing between: ~55 % covered in the middle, thinning to the ends — the realist 40–70 %)
  const frostTex = canvasTex(512, 64, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.lineCap = 'round';
    for (let c = 0; c < 260; c++) { const cx = R() * w, cy = R() * h, d = Math.abs(cx / w - 0.5) * 2; if (R() > 1.05 - d * d) continue; const n = 6 + 14 * R();
      for (let i = 0; i < n; i++) { const a = R() * 6.28, l = 1.5 + 5 * R(); x.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * R()})`; x.lineWidth = 0.7 + 0.8 * R(); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.6); x.stroke(); } } }, false);
  const frostM = new THREE.MeshStandardMaterial({ color: 0xf2f8ff, roughness: 0.6, transparent: true, alphaMap: frostTex, depthWrite: false, emissive: 0x30466e, emissiveIntensity: 0.25 });
  const frostPath = new THREE.LineCurve3(new THREE.Vector3(V.plug.x0 - 0.06, ry, z), new THREE.Vector3(V.plug.x1 + 0.06, ry, z));
  const frost = new THREE.Mesh(new THREE.TubeGeometry(frostPath, 40, V.r + 0.0008, 28, false), frostM); frost.renderOrder = 4; room.add(frost);
  const iceC = buildIce({ V, ry, z, room, R });

  // ---- clips on the wall (steel saddles, a screw each) — along the run and up the riser
  { const st = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.4 }); env(st, 0.8); M.clipSt = st;
    const clip = (x, y, alongY) => { const g = new THREE.Group(); const sad = new THREE.Mesh(new THREE.TorusGeometry(V.r + 0.0015, 0.0016, 6, 20, Math.PI), st); sad.rotation.z = Math.PI / 2;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.012), st); foot.position.set(0, 0, -V.z + 0.006);
      const legs = [-1, 1].map((s) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0032, V.z), st); l.position.set(0, s * (V.r + 0.0015), -V.z / 2); return l; });
      g.add(sad, foot, ...legs); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.position.set(x, y, z); if (alongY) g.rotation.z = Math.PI / 2; room.add(g); };
    // (on the run between the insulation's pieces; the run's first clip on the inlet's rise, over the drain tee)
    for (const x of [0.0, 0.32]) clip(x, ry, false); clip(V.run.x0, -0.47, true);
    for (const y of [-0.1 - 0.1, 0.12, 0.5, 0.9]) clip(rx, y, true); }

  // ---- the models: the sink on the wall (its rim at 0,86), the garden tap at the pipe's end (shut), the gauge on its tee at 0,6
  const sink = await load('assets/models/razrez/pipes/sink.glb'); sink.position.set(V.sink.x, 0, 0.195); room.add(sink);
  // (the model's own angle valves and their hoses — under the bowl, either side of the trap — connected to nothing here: our water comes by
  // the garden tap. Cut out: the triangles below the bowl off the trap's line; the realist)
  { const sb = new THREE.Box3().setFromObject(sink), cx = (sb.min.x + sb.max.x) / 2; sink.traverse((o) => { if (o.isMesh) cutTris(o, (c) => !(c.y < sb.min.y + 0.3 && Math.abs(c.x - cx) > 0.05)); }); }
  sink.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material) env(o.material, 0.5); } });
  { const b = new THREE.Box3().setFromObject(sink); sink.position.y += V.sink.top - b.max.y; sink.position.z += 0.004 - b.min.z; }
  const tap = await load('assets/models/razrez/pipes/tap.glb'); room.add(tap); tap.traverse((o) => { if (o.isMesh) { o.castShadow = true; env(o.material, 1.0); } });
  const gauge = await load('assets/models/razrez/pipes/gauge.glb'); room.add(gauge); gauge.traverse((o) => { if (o.isMesh) { o.castShadow = true; env(o.material, 1.1); } });
  // (a soldered tee 22 × 15 × 22: its body Ø25 × 45 on the riser, its branch Ø17 × 20 toward the room, a brass adapter with a 14 mm hex on it)
  const brass = env(new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.38 }), 1.1);
  const tee = new THREE.Group(); { const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.045, 28), copper); const br = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.02, 24), copper); br.rotation.x = Math.PI / 2; br.position.z = 0.0125 + 0.008;
    const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.0081, 0.0081, 0.01, 6), brass); hex.rotation.x = Math.PI / 2; hex.position.z = 0.0125 + 0.02 + 0.004;
    // (the flux's brown traces at the soldered joints)
    const fl = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.8 }); for (const y of [-0.0225, 0.0225]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.0118, 0.0012, 6, 28), fl); r.rotation.x = Math.PI / 2; r.position.y = y; tee.add(r); }
    tee.add(body, br, hex); tee.traverse((o) => { if (o.isMesh) o.castShadow = true; }); tee.position.set(rx, V.gauge.y, z); room.add(tee); }
  // (the floor's hole round the riser Ø34 under a chrome rosette Ø55 × 3)
  { const ro = new THREE.Mesh(new THREE.CylinderGeometry(0.0275, 0.0285, 0.003, 40), env(new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.25 }), 1.0)); ro.position.set(rx, 0.0015, z); ro.receiveShadow = true; room.add(ro); }
  // ---- the mains' inlet out of the ground (x −0,55): a ball valve DN20 (red lever 90 mm) 0,13 over the soil, and right over it a tee with a
  // drain cock Ø15 — to drain the house's pipes for the winter (the realist: «drain the pipes» needs something to drain them with)
  const inlet = new THREE.Group(); { const bv = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.05, 6), brass), ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), brass);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.018, 10), brass); stem.rotation.x = Math.PI / 2; stem.position.z = 0.024;
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.004), new THREE.MeshStandardMaterial({ color: 0xc0281c, roughness: 0.5 })); lever.position.set(0.035, 0, 0.034);
    const v = new THREE.Group(); v.add(bv, ball, stem, lever); v.position.y = V.soil + 0.13;
    const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.04, 24), copper); t2.position.y = V.soil + 0.2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 20), brass); arm.rotation.x = Math.PI / 2; arm.position.set(0, V.soil + 0.2, 0.026);
    const cock = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.022, 6), brass); cock.position.set(0, V.soil + 0.2, 0.046); cock.rotation.x = Math.PI / 2;
    const spout2 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.022, 12), brass); spout2.position.set(0, V.soil + 0.186, 0.05);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 16), new THREE.MeshStandardMaterial({ color: 0x1d5bb8, roughness: 0.5 })); knob.position.set(0, V.soil + 0.217, 0.05);
    inlet.add(v, t2, arm, cock, spout2, knob); inlet.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); inlet.position.set(V.run.x0, 0, z); room.add(inlet); }
  // (the sink's waste: a grey PP pipe Ø40 from the trap's foot back into the wall, 2–3 % down)
  { const b = new THREE.Box3().setFromObject(sink), y = b.min.y + 0.02, g = new THREE.CylinderGeometry(0.02, 0.02, 1, 24); const w = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8e9398, roughness: 0.55 }));
    const L = (b.min.z + b.max.z) / 2; w.scale.y = L; w.rotation.x = Math.PI / 2 + 0.025; w.position.set((b.min.x + b.max.x) / 2, y - 0.004, L / 2); w.castShadow = true; room.add(w); }
  // (the gauge's own dial is a texture: our needle over it, pointing by the pressure — 0 at the lower left, 300 at the lower right, 270°)
  const needle = new THREE.Group(); { const m = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.024, 0.0006), new THREE.MeshBasicMaterial({ color: 0xd8261c })); m.position.y = 0.009;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.001, 16), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6, roughness: 0.4 })); hub.rotation.x = Math.PI / 2;
    needle.add(m, hub); }
  // (our dial face over the model's: 0–300 atm over 270°, a red band over 250 — its own face says another scale)
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.0262, 64), new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 512, (x, w) => { const c = w / 2;
    x.fillStyle = '#f3efe6'; x.fillRect(0, 0, w, w); x.lineCap = 'butt';
    const ang = (p) => (225 - 270 * p / 300) * Math.PI / 180;   // (canvas: y down — the angle from +x, counter-clockwise on the dial)
    x.strokeStyle = '#d23a2a'; x.lineWidth = 26; x.beginPath(); x.arc(c, c, 196, -ang(250), -ang(300)); x.stroke();
    for (let p = 0; p <= 300; p += 10) { const a = ang(p), big = p % 50 === 0, r0 = big ? 168 : 182; x.strokeStyle = '#1b1b1b'; x.lineWidth = big ? 7 : 3; x.beginPath(); x.moveTo(c + Math.cos(a) * r0, c - Math.sin(a) * r0); x.lineTo(c + Math.cos(a) * 208, c - Math.sin(a) * 208); x.stroke();
      if (big) { x.fillStyle = '#1b1b1b'; x.font = 'bold 46px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(p), c + Math.cos(a) * 128, c - Math.sin(a) * 128); } }
    x.font = 'bold 50px Arial'; x.fillText('atm', c, c + 120); }) }));
  // (the face and the needle in one group: set on the model's tilted dial)
  const dialG = new THREE.Group(); needle.position.z = 0.0012; dialG.add(face, needle); room.add(dialG);
  const dial = { at: new THREE.Vector3() };
  function placeModels() {
    // the tap: its inlet onto the pipe's end, its spout down over the sink
    { tap.rotation.set(0, Math.PI, 0); tap.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(tap); tap.position.x += (V.tap.x + 0.004) - b.max.x; tap.position.y += V.riser.top - (b.min.y + b.max.y) / 2 + 0.012; tap.position.z += z - (b.min.z + b.max.z) / 2; }
    // the gauge: its stem into the tee, its dial facing the room
    { gauge.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(gauge); gauge.position.set(rx - (b.min.x + b.max.x) / 2, V.gauge.y - (b.min.y + b.max.y) / 2, z + 0.05 - b.min.z);
      gauge.updateMatrixWorld(true);
      // (our dial in the model's dial plane, on its case's axis — the realist: it stood proud and off-axis, the model's dial seen behind it.
      // The model's dial is tilted: its axis n — the glass's front faces' mean normal (area-weighted), its centre c — their centroid; the
      // dial's plane where rays along −n at 60 % of the radius first meet the body (the median of 12); our face 0,8 mm over it)
      let glass = null, body = null; gauge.traverse((o) => { if (o.isMesh) { if (/glass/i.test(o.material.name)) glass = o; else body = o; } });
      const n = new THREE.Vector3(), c = new THREE.Vector3(); let area = 0;
      { const g = glass.geometry, P = g.attributes.position, I = g.index, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cnt = I ? I.count : P.count;
        for (let t = 0; t < cnt; t += 3) { const ia = I ? I.getX(t) : t, ib = I ? I.getX(t + 1) : t + 1, ic = I ? I.getX(t + 2) : t + 2;
          A.fromBufferAttribute(P, ia).applyMatrix4(glass.matrixWorld); B.fromBufferAttribute(P, ib).applyMatrix4(glass.matrixWorld); C.fromBufferAttribute(P, ic).applyMatrix4(glass.matrixWorld);
          const fn = e1.subVectors(B, A).cross(e2.subVectors(C, A)); if (fn.z <= 0) continue; const ar = fn.length() / 2; n.add(fn.multiplyScalar(0.5)); c.addScaledVector(A.add(B).add(C), ar / 3); area += ar; } }
      n.normalize(); c.multiplyScalar(1 / area);
      const t1 = new THREE.Vector3(0, 1, 0).cross(n).normalize(), t2 = n.clone().cross(t1), gb = new THREE.Box3().setFromObject(glass), rad = Math.max(gb.max.x - gb.min.x, gb.max.y - gb.min.y) / 2 * 0.95, ray = new THREE.Raycaster(), hits = [];
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, o = c.clone().addScaledVector(t1, Math.cos(a) * rad * 0.6).addScaledVector(t2, Math.sin(a) * rad * 0.6).addScaledVector(n, 0.03); ray.set(o, n.clone().negate()); const h = ray.intersectObject(body, true)[0]; if (h) hits.push(h.distance - 0.03); }
      hits.sort((p, q) => p - q); const d = hits.length ? hits[hits.length >> 1] : 0.01;
      dial.at.copy(c).addScaledVector(n, -d + 0.0008); dial.n = n; dial.r = rad * 0.92; dial.hits = hits.map((x) => +(x * 1000).toFixed(1));
      dialG.position.copy(dial.at); dialG.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); dialG.scale.setScalar(dial.r / 0.0262);
      // (the model's own needle, hub and print standing over its dial: cut out — inside our face's circle, in front of its plane)
      const q = new THREE.Vector3(); dial.cut = cutTris(body, (p) => { q.subVectors(p, dial.at); const h = q.dot(n), rr2 = q.lengthSq() - h * h; return !(h > -0.0006 && h < 0.004 && rr2 < (dial.r * 0.85) ** 2); }); }
  }
  placeModels();

  // ---- the water out of the split (the realist 2026-12-18): a puff of fine mist as it splits (the few millilitres the 275 atm held — ≤ 0,15 s);
  // then the water in the riser over the split runs out — only through the split, the air getting in by it too, so it gurgles: 4,5 pulses
  // a second (gurgle(), the sound's too), ~0,25 l over ~3 s. Most of it (≥ 60 %) runs down the riser's face in shining rivulets 1–3 mm;
  // the rest leaves the lips as short streams that break into drops after 50–100 mm; a drop falling is a streak v/30 long (a 30 fps frame),
  // clear, no white rim. The puddle at the riser's foot, ragged, longer along the boards. Each piece's place is a function of the time since
  // the split (any frame drawn alone is right)
  const flowAt = (tj) => tj < 0 ? 0 : Math.max(0, 1 - tj / 3) * gurgle(tj);
  const NM = 140, mp = new Float32Array(NM * 3), ma = new Float32Array(NM), ms = new Float32Array(NM);
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('a', new THREE.BufferAttribute(ma, 1)); mg.setAttribute('sz', new THREE.BufferAttribute(ms, 1));
  const mistM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 1000 } },
    vertexShader: 'attribute float a; attribute float sz; varying float vA; uniform float uPx; void main() { vA = a; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.2, uPx * sz / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vec3(0.82, 0.9, 1.0), vA * (1.0 - r * r)); }' });
  const mist = new THREE.Points(mg, mistM); mist.frustumCulled = false; mist.renderOrder = 8; room.add(mist);
  const JR = rng(0x5eed);
  const md = Array.from({ length: NM }, () => { const th = V.theta + (JR() - 0.5) * 1.2, sp = 1.5 + 3.5 * JR(); return { b: 0.04 * JR(), th, y0: BY + (JR() - 0.5) * 0.04, v: [Math.sin(th) * sp, (JR() - 0.3) * 1.5, Math.cos(th) * sp], sz: 0.0002 + 0.0003 * JR(), life: 0.08 + 0.07 * JR() }; });
  // (the drops: streaks along their speed — cylinders, one instance each)
  const waterM = env(new THREE.MeshPhysicalMaterial({ color: 0xa9c6e2, roughness: 0.04, transparent: true, opacity: 0.3, depthWrite: false }), 1.1);
  // (water is clear: it shows by bending what is behind it and by the lamp's sharp glints on it — transmission with water's ior, not a grey tint)
  const streamM = env(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transmission: 1, ior: 1.33, thickness: 0.002, specularIntensity: 1, attenuationColor: 0xd6ecff, attenuationDistance: 0.05 }), 2.2);
  // (a falling drop's streak: the light of a 2 mm drop spread over its 30–50 mm — faint)
  const streakM = env(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, transmission: 1, ior: 1.33, thickness: 0.0015, specularIntensity: 1, transparent: true, opacity: 0.38, depthWrite: false }), 2.0);
  const ND = 60, dropsI = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.45, 1, 8, 1, true), streakM, ND);   // (+y along its speed: the drop's head thick, its blur thinning behind)
  // (each drop's head: a clear bead catching the lamp — water reads by its glint)
  const beadM = env(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.0, transmission: 1, ior: 1.33, thickness: 0.002, specularIntensity: 1 }), 2.6);
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), beadM, ND); beads.frustumCulled = false; beads.renderOrder = 7; room.add(beads); dropsI.frustumCulled = false; dropsI.renderOrder = 7; room.add(dropsI);
  const dd = []; while (dd.length < ND) { const b = 3 * Math.pow(JR(), 1.25); if (JR() > flowAt(b) / 1.0) continue; const th = V.theta + (JR() - 0.5) * 0.5;
    dd.push({ b, th, y0: BY + (JR() - 0.5) * 0.03, v0: (0.18 + 0.4 * JR()) * (0.4 + 0.6 * Math.max(0, 1 - b / 3)), r: 0.0005 + 0.0005 * JR() }); }
  const mtx = new THREE.Matrix4(), qd = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), vd = new THREE.Vector3(), pd = new THREE.Vector3(), sd = new THREE.Vector3();
  // (the streams from the lips, whole for their first 50–100 mm, then drops)
  const streams = [0, 1].map((k) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), streamM); m.renderOrder = 7; m.frustumCulled = false; room.add(m); return { m, dth: (k - 0.5) * 0.3, dy: (k - 0.5) * 0.012, v: 0.45, len: 0.06 + 0.035 * k }; });
  function setStreams(tj) { for (const st of streams) { const flow = flowAt(tj); st.m.visible = tj > 0.03 && flow > 0.06; if (!st.m.visible) continue;
    const th = V.theta + st.dth, n = [Math.sin(th), Math.cos(th)], v0 = st.v * (0.3 + 0.7 * Math.max(0, 1 - tj / 3)), r0 = V.r * 1.1, o = [rx + n[0] * r0, BY + st.dy, z + n[1] * r0];
    const pts = []; let u = 0, L = 0, prev = null; const du = 0.004;
    while (L < st.len * (0.6 + 0.4 * flow) && u < 0.5) { const p = new THREE.Vector3(o[0] + n[0] * v0 * u, o[1] - 4.9 * u * u, o[2] + n[1] * v0 * u); if (prev) L += p.distanceTo(prev); pts.push(p); prev = p; u += du; }
    if (pts.length < 3) { st.m.visible = false; continue; }
    const cv = new THREE.CatmullRomCurve3(pts), TS = 40, RS = 8, g = new THREE.TubeGeometry(cv, TS, 0.0008 * (0.4 + 0.6 * flow), RS, false), gp = g.attributes.position, c = new THREE.Vector3(), q2 = new THREE.Vector3();
    // (a thin stream is never a smooth rod: it necks and swells (Rayleigh–Plateau), more and more along it, till it breaks into the drops)
    for (let i = 0; i <= TS; i++) { const u = i / TS; cv.getPointAt(u, c); const k = 1 + (0.15 + 0.55 * u) * Math.sin(u * 38 - tj * 40 + st.dth * 20);
      for (let j = 0; j <= RS; j++) { const vi = i * (RS + 1) + j; q2.fromBufferAttribute(gp, vi).sub(c).multiplyScalar(k).add(c); gp.setXYZ(vi, q2.x, q2.y, q2.z); } }
    g.computeVertexNormals(); st.m.geometry.dispose(); st.m.geometry = g; } }
  // (the rivulets down the riser's face from the split's lower lip to the floor: grow at 0,35 m/s, 1–3 mm wide, slightly flattened)
  // (water on copper reads by its gloss: a dark film with a sharp highlight, not a grey tint)
  const rivM = env(new THREE.MeshPhysicalMaterial({ color: 0x2a3a4a, roughness: 0.0, clearcoat: 1, clearcoatRoughness: 0, transparent: true, opacity: 0.4, depthWrite: false }), 3.2);
  const rivs = [-0.32, 0.05, 0.38].map((dth, k) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), rivM); m.renderOrder = 6; m.frustumCulled = false; room.add(m); return { m, dth, w: 0.0005 + 0.0003 * k, key: '' }; });
  function setRivs(tj) { for (const rv of rivs) { const reach = tj < 0 ? 0 : Math.min(BY - 0.008, 0.35 * Math.max(0, tj - 0.05)); rv.m.visible = reach > 0.004; if (!rv.m.visible) continue;
    const key = reach.toFixed(3) + (flowAt(tj) > 0.3 ? 1 : 0); if (key === rv.key) continue; rv.key = key; const th = V.theta + rv.dth, pts = [];
    for (let i = 0; i <= 20; i++) { const y = BY - 0.012 - reach * i / 20, wob = 0.04 * Math.sin(y * 90 + rv.dth * 9), r = V.r * (1 + 0.13 * Math.exp(-Math.pow((y - BY) / (0.17 * BL), 2))) + rv.w * 0.35;
      pts.push(new THREE.Vector3(rx + Math.sin(th + wob) * r, y, z + Math.cos(th + wob) * r)); }
    rv.m.geometry.dispose(); const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, rv.w * (0.8 + 0.4 * Math.min(1, flowAt(tj) + 0.3)), 6, false); rv.m.geometry = g; } }
  const puddle = (() => { const sh = new THREE.Shape(), n = 40, PR = rng(0xbadd); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, r = 1 + 0.18 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 7) + 0.06 * (PR() - 0.5); const p = [Math.cos(a) * r * 1.9, Math.sin(a) * r];
      if (i === 0) sh.moveTo(...p); else sh.lineTo(...p); }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), env(new THREE.MeshPhysicalMaterial({ color: 0x5c6a73, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false }), 1.4)); return m; })();
  // (at the riser's foot — ≤ 2 cm off its axis — longer along the boards, 1,9 : 1)
  puddle.rotation.x = -Math.PI / 2; puddle.position.set(rx, 0.0035, z + 0.012); puddle.renderOrder = 1; room.add(puddle);
  function setJet(tj, t) {
    setStreams(tj); setRivs(tj);
    if (tj < 0) { mist.visible = false; dropsI.visible = beads.visible = false; puddle.visible = false; return; }
    mist.visible = tj < 0.2; md.forEach((d, i) => { const age = tj - d.b; let a = 0; if (age > 0 && age < d.life) { a = 0.7 * (1 - age / d.life); const r0 = V.r * 1.1;
      mp[3 * i] = rx + Math.sin(d.th) * r0 + d.v[0] * age; mp[3 * i + 1] = d.y0 + d.v[1] * age - 4.9 * age * age; mp[3 * i + 2] = z + Math.cos(d.th) * r0 + d.v[2] * age; } ma[i] = a; ms[i] = d.sz; });
    mg.attributes.position.needsUpdate = mg.attributes.a.needsUpdate = mg.attributes.sz.needsUpdate = true;
    mistM.uniforms.uPx.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    dropsI.visible = beads.visible = true; let n = 0;
    for (const d of dd) { const age = tj - d.b; if (age <= 0) continue; const n2 = [Math.sin(d.th), Math.cos(d.th)], r0 = V.r * 1.1;
      // (it leaves the stream's end: placed by its fall from the lip, its first ~60 mm hidden in the stream)
      const y = d.y0 - 4.9 * age * age; if (y < 0.004) continue; const dist = Math.hypot(d.v0 * age, d.y0 - y); if (dist < 0.05) continue;
      pd.set(rx + n2[0] * (r0 + d.v0 * age), y, z + n2[1] * (r0 + d.v0 * age)); vd.set(n2[0] * d.v0, -9.8 * age, n2[1] * d.v0); const sp = vd.length(), len = Math.min(0.014, Math.max(d.r * 2.2, sp / 30));   // (≥ 3 : 1 once it falls; capped — a faint streak)
      vd.normalize(); qd.setFromUnitVectors(up, vd); pd.addScaledVector(vd, -len / 2); sd.set(d.r, len, d.r); mtx.compose(pd, qd, sd); dropsI.setMatrixAt(n, mtx);
      pd.addScaledVector(vd, len / 2); sd.setScalar(d.r * 1.15); mtx.compose(pd, qd, sd); beads.setMatrixAt(n++, mtx); if (n >= ND) break; }
    dropsI.count = beads.count = n; dropsI.instanceMatrix.needsUpdate = beads.instanceMatrix.needsUpdate = true;
    const pr = 0.012 + 0.05 * Math.sqrt(cl((tj - 0.6) / 2.5)); puddle.visible = tj > 0.6; puddle.scale.set(pr, pr, 1);
  }

  // ---- the fix: the drops from the tap's spout (one every 0,55 s: it swells 0,35 s, falls into the sink; a drop Ø4,6 — the realist), the
  // vent's cover slid shut, then the insulation (grey PE foam, 13 mm thick, slit along its length) snapped on in pieces between the clips
  const spout = new THREE.Vector3(); { const b = new THREE.Box3().setFromObject(tap); spout.set(b.min.x + 0.012, b.min.y + 0.002, (b.min.z + b.max.z) / 2); }
  const dropMat = env(new THREE.MeshPhysicalMaterial({ color: 0xcfe2ff, roughness: 0.02, transmission: 0, transparent: true, opacity: 0.7, metalness: 0.2 }), 2.0);
  const drops = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0023, 16, 12), dropMat); m.visible = false; room.add(m); return m; });
  const basin = (() => { const b = new THREE.Box3().setFromObject(sink); return b.min.y + 0.36; })();
  function setDrips(td) { drops.forEach((m, i) => { m.visible = false; if (td < 0) return; const k = Math.floor(td / 0.55) - i; if (k < 0) return;
    const a = td - (Math.floor(td / 0.55) - i) * 0.55; if (a > 0.9 || i > 1) return;   // (two at a time at most: one swelling, one falling)
    m.visible = true; if (a < 0.35) { const s = 0.4 + 0.6 * a / 0.35; m.scale.set(s, s * 1.25, s); m.position.copy(spout); m.position.y -= 0.0022 * s; }
    else { const f = a - 0.35, y = spout.y - 0.003 - 4.9 * f * f, sp = 9.8 * f, st = Math.max(1.3, Math.min(5, sp / 30 / 0.0046)); m.scale.set(0.9, st, 0.9); m.position.set(spout.x, y, spout.z); if (y < basin) m.visible = false; } }); }
  const IR = V.r + 0.013, insM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide, map: canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#c8ccd0'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 175 + 55 * R(); x.fillStyle = `rgba(${v},${v},${v + 3},0.5)`; x.fillRect(R() * w, R() * h, 1.5, 1.5); }
    // (the slit's two edges: the seam when it shuts — the realist)
    x.fillStyle = 'rgba(70,74,80,0.85)'; x.fillRect(0, 0, 3, h); x.fillRect(w - 3, 0, 3, h); }) });
  const RUN0 = V.run.x0 + rr + 0.005, RUN1 = rx - rr - 0.005, CLIPS = [0.0, 0.32];
  const pieces = [[RUN0, CLIPS[0] - 0.007], [CLIPS[0] + 0.007, CLIPS[1] - 0.007], [CLIPS[1] + 0.007, RUN1]].map(([a, b]) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), insM); m.castShadow = m.receiveShadow = true; m.rotation.z = Math.PI / 2; room.add(m); return { m, a, b, key: '' }; });
  // (each piece: in from the front 0,1 s with its slit open toward the wall, round the pipe, then shut — 0,15 s; one every 0,1 s)
  function setInsul(k) { const t = k * 0.4; pieces.forEach((pc, i) => { const u = t - i * 0.1; pc.m.visible = k > 0 && u > 0; if (!pc.m.visible) return;
    const near = sm(u / 0.1), shut = sm((u - 0.1) / 0.15), gap = 0.05 + 1.4 * (1 - shut), key = gap.toFixed(3);
    if (key !== pc.key) { pc.key = key; pc.m.geometry.dispose(); pc.m.geometry = new THREE.CylinderGeometry(IR, IR, pc.b - pc.a, 32, 1, true, Math.PI + gap / 2, Math.PI * 2 - gap); }
    pc.m.position.set((pc.a + pc.b) / 2, ry, z + 0.07 * (1 - near)); }); }
  // (the vent's cover: a galvanised plate sliding across its outer mouth — vents are shut from outside for the winter)
  const ventPlug = new THREE.Mesh(new THREE.BoxGeometry(vt.x1 - vt.x0 + 0.06, vt.y1 - vt.y0 + 0.06, 0.012), env(new THREE.MeshStandardMaterial({ color: 0x5d6266, roughness: 0.5, metalness: 0.7 }), 0.1));
  ventPlug.castShadow = true; room.add(ventPlug);
  function setVent(k) { ventPlug.visible = k > 0.002; ventPlug.position.set((vt.x0 + vt.x1) / 2 - 0.26 * (1 - k), (vt.y0 + vt.y1) / 2, -vt.t - 0.008); ventS.intensity = 2.6 * (1 - k); M.wedge.emissiveIntensity = 0.35 * (1 - k); M.rime.emissiveIntensity = 0.6 * (1 - k); M.ventSnowMesh.visible = k < 0.99; }

  // ---- the cold air through the vent: blue arrows in, onto the pipe, sinking to the soil (the realist series 2: cold air sinks)
  const vc = (vt.x0 + vt.x1) / 2, vy = (vt.y0 + vt.y1) / 2;
  const coldS = [-0.06, 0, 0.06].map((dx, i) => stream(0, [[vc + dx, vy + 0.03 - 0.02 * i, -0.75], [vc + dx, vy + 0.02 - 0.02 * i, -0.2], [vc + dx * 1.4, vy - 0.01, 0.06], [vc + dx * 2, vy - 0.14, 0.17], [vc + dx * 2.8, V.soil + 0.04, 0.3]],
    { v: 0.35, ramp: COLD, stops: [0, 0.4, 0.75, 1], half: 0.007, sp: 0.08, L: 0.04, phase: i * 0.3 }));
  for (const s of coldS) room.add(s.mesh);
  // (the owner 2026-12-18: the arrows — out. The cold seen as it is: the snow dust blown in through the louvers, lit by the moon in the
  // shaft — drifting in, slowing, sinking onto the soil and the pipe; ~2,5 s each, 320 at a time)
  const DN = 320, dP = new Float32Array(DN * 3), dS = new Float32Array(DN), dGeo = new THREE.BufferGeometry(), dust = [];
  for (let i = 0; i < DN; i++) dust.push({ x: vt.x0 + 0.01 + (vt.x1 - vt.x0 - 0.02) * R(), y: vt.y0 + 0.01 + (vt.y1 - vt.y0 - 0.02) * R(), ph: R() * 2.6, sp: 0.16 + 0.12 * R(), sw: R() * 6.28, sz: 0.0006 + 0.0012 * R() });
  dGeo.setAttribute('position', new THREE.BufferAttribute(dP, 3)); dGeo.setAttribute('size', new THREE.BufferAttribute(dS, 1));
  const dustM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uH: { value: 1000 } },
    vertexShader: 'attribute float size; varying float vA; uniform float uH; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = step(0.0001, size); gl_PointSize = max(1.5, size * uH / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uA; varying float vA; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.78, 0.86, 1.0) * smoothstep(0.5, 0.1, d) * uA * vA, 1.0); }' });
  const dustP = new THREE.Points(dGeo, dustM); dustP.frustumCulled = false; dustP.renderOrder = 6; room.add(dustP);
  function setDust(a, t) { dustP.visible = a > 0.01; if (!dustP.visible) return; dustM.uniforms.uA.value = a; dustM.uniforms.uH.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    dust.forEach((d, i) => { const u = (t + d.ph) % 2.6, zz = -vt.t + d.sp * u * (1 - 0.18 * u), fall = Math.max(0, zz) * 0.9 + 0.025 * u * u;
      // (through the tunnel straight, swirling once out of it, sinking; gone on the soil)
      const sw = Math.max(0, zz) * 0.6; let y = d.y - fall + 0.008 * Math.sin(d.sw + u * 5) * sw * 8, x = d.x + 0.02 * Math.sin(d.sw * 2 + u * 3.1) * sw * 6 + (d.x - vc) * zz * 0.8;
      const on = y > V.soil + 0.003 && zz < 0.55; dP[3 * i] = x; dP[3 * i + 1] = Math.max(y, V.soil + 0.003); dP[3 * i + 2] = zz; dS[i] = on ? d.sz : 0; });
    dGeo.attributes.position.needsUpdate = true; dGeo.attributes.size.needsUpdate = true; }

  // ================= the exterior =================
  const cabin = await load('assets/models/razrez/pipes/cabin.glb'); cabin.position.set(...EXT); ext.add(cabin);
  const winMats = [];
  cabin.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
    // (the window glass — the faint white blend material — and the curtains: the warm room's glow, in ONE room — the heating on low)
    const m = o.material; if (m && ((m.transparent && m.opacity < 0.3) || /Curtn/i.test(o.name))) winMats.push(o); });
  // (the moonlit snow: cold — blue over red everywhere but by the lit window; the realist (130–160, 145–175, 190–220))
  const snowM = new THREE.MeshStandardMaterial({ color: 0xc6d3f2, roughness: 0.8 });
  { const g = new THREE.PlaneGeometry(400, 400); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, snowM); m.position.set(EXT[0], 0.002, EXT[2]); m.receiveShadow = true; ext.add(m); }
  // (the pack's own snow ground — a dune 1,5 m high — off: our flat snow; the trees stood on it, sunk 0,3 into ours)
  const trees = await load('assets/models/razrez/pipes/trees.glb'); { trees.traverse((o) => { if (o.isMesh && /^Snow/.test(o.name)) o.visible = false; if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    const b = new THREE.Box3(); trees.updateMatrixWorld(true); trees.traverse((o) => { if (o.isMesh && o.visible) b.expandByObject(o); }); const c = b.getCenter(new THREE.Vector3());
    trees.position.set(EXT[0] - c.x + 2, -b.min.y - 0.3, EXT[2] - c.z - 30); ext.add(trees); }
  // (the patches of old snow: behind the cabin, by the forest — near the camera their dark spots read as dirt on the new snow)
  const patch = await load('assets/models/razrez/pipes/snow.glb');
  for (const [px, pz, sc] of [[-6, -9, 6], [5, -12, 7], [-1, -15, 8]]) { const p = patch.clone(); p.scale.set(sc, 2, sc); p.position.set(EXT[0] + px, 0.0, EXT[2] + pz); p.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); ext.add(p); }
  const icicle = await load('assets/models/razrez/pipes/icicle.glb');
  // (the warm window: a light inside the cabin, its glass and curtains glowing)
  const cb = new THREE.Box3().setFromObject(cabin), ray = new THREE.Raycaster(); cabin.updateMatrixWorld(true);
  // (one warm room — the heating on low: the window right of the door glowing (a warm panel behind its glass — the model's glass is one mesh
  // for all its windows), the light from it reaching ~6 m — a warm patch on the snow, no further; the other windows dark)
  const WX = EXT[0] + 0.95, wz = (() => { ray.set(new THREE.Vector3(WX, 2.0, cb.max.z + 3), new THREE.Vector3(0, 0, -1)); const h = ray.intersectObject(cabin, true)[0]; return h ? h.point.z : cb.max.z - 2.5; })();
  const winL = new THREE.PointLight(0xffa255, 10, 6, 2); winL.position.set(WX, 2.0, wz + 0.8); ext.add(winL);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa860).multiplyScalar(1.1) })); glow.position.set(WX, 2.05, wz - 0.04); ext.add(glow);
  const lit = [glow];
  // (the icicles only over the warm room — the roof's snow melts over it, refreezes at the eave — in a clump, 5–60 cm, unevenly spaced)
  for (let i = 0; i < 6; i++) { const ic = icicle.clone(); const L = 0.35 + 1.3 * Math.pow(R(), 1.6); ic.scale.set(0.8 + 0.3 * R(), L, 0.8 + 0.3 * R()); ic.rotation.set(Math.PI, R() * 6, 0);
    ic.position.set(WX - 0.9 + 1.8 * (i / 5) + 0.25 * (R() - 0.5), 2.9, cb.max.z - 0.3); ext.add(ic); }
  // ---- the plinth (the cabin's base, 0,45 over the snow) with its vent 200 × 160 to the crawlspace — the same vent seen inside: dark, a
  // rodent mesh, rimed round its edge, the snow drifted against the plinth (the realist: the exterior must show where the cold gets in)
  cabin.updateMatrixWorld(true);
  const frontAt = (x, y) => { ray.set(new THREE.Vector3(x, y, cb.max.z + 3), new THREE.Vector3(0, 0, -1)); const h = ray.intersectObject(cabin, true)[0]; return h ? h.point.z : cb.max.z - 1; };
  // (the stone plinth left of the porch, its face at z ≈ 1,6)
  const PV = [EXT[0] - 3.05, 0.32], pz = frontAt(PV[0], 0.32) - 0.12;
  const plinth = await buildPlinth({ ext, load, R, P0: PL });
  // (the drifts along the walls, 0,3–0,5 m — half-buried ellipsoids — and a softer one against the plinth under the vent)
  { const sg = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    for (const [x, w, h, d] of [[-3.75, 0.35, 0.4, 0.45], [-2.9, 0.25, 0.1, 0.25], [3.3, 0.9, 0.42, 0.6]]) { const m = new THREE.Mesh(sg, snowM); m.scale.set(w, h, d); m.position.set(EXT[0] + x, 0, pz + 0.12); m.receiveShadow = m.castShadow = true; ext.add(m); } }
  // the stone skirt (the realist: the wide shot showed the cabin on open posts under its wings — the close-up's stone plinth must be
  // there too): along the front and the sides, wherever the wall at 1,2 m has nothing under it at 0,3 m, stone 0,62 high, 0,3 deep, a
  // vent 0,2 × 0,16 in two of its bays
  { const pts = [], st = 0.1, dirs = [[0, 0, -1, 'x', cb.min.x, cb.max.x, cb.max.z + 3], [1, 0, 0, 'z', cb.min.z, cb.max.z, cb.min.x - 3], [-1, 0, 0, 'z', cb.min.z, cb.max.z, cb.max.x + 3]];
    const hit = (o, d) => { ray.set(o, d); ray.far = 8; return ray.intersectObject(cabin, true)[0]; };
    for (const [dx, , dz, ax, a0, a1, c] of dirs) { const d = new THREE.Vector3(dx, 0, dz);
      for (let u = a0 + st / 2; u < a1; u += st) { const o = (y) => ax === 'x' ? new THREE.Vector3(u, y, c) : new THREE.Vector3(c, y, u);
        const w = hit(o(1.2), d); if (!w) continue; const lo = hit(o(0.3), d), wd = ax === 'x' ? w.point.z : w.point.x;
        const lw = lo ? (ax === 'x' ? lo.point.z : lo.point.x) : null; if (lw !== null && Math.abs(lw - wd) < 0.35) continue;
        pts.push({ ax, u, f: wd, s: ax === 'x' ? -dz : dx }); } }
    ext.updateMatrixWorld(true); const L = (v) => ext.worldToLocal(v.clone()), gs = [];
    pts.forEach((p) => { const off = p.f - p.s * 0.13;   // (its face 2 cm proud of the wall)
      const g = p.ax === 'x' ? new THREE.BoxGeometry(st + 0.002, 0.62, 0.3) : new THREE.BoxGeometry(0.3, 0.62, st + 0.002);
      const c = L(p.ax === 'x' ? new THREE.Vector3(p.u, 0.21, off) : new THREE.Vector3(off, 0.21, p.u)); g.translate(c.x, c.y, c.z);
      metreUV(g, p.ax === 'x' ? 'x' : 'z', 'y'); gs.push(g); });
    const sk = new THREE.Mesh(gs.length ? mergeGeometries(gs) : new THREE.BufferGeometry(), pbr('assets/textures/rustic_stone_wall_02', 1.25, { color: 0x8c939c })); sk.castShadow = sk.receiveShadow = true;
    ext.add(sk); ext.userData.skirt = pts.length;
    const fr = pts.filter((p) => p.ax === 'x'); for (const k of [0.2, 0.8]) { const p = fr[Math.floor(fr.length * k)]; if (!p) continue;
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.02), new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.9 })); v.position.copy(L(new THREE.Vector3(p.u, 0.3, p.f + 0.025))); ext.add(v); } }
  ext.userData.box = cb;

  // ---- the captions
  const labels = buildLabels(camera);
  labels.add('ask', { at: [0, 0, 0], top: 0.13, title: 'Why did the pipe burst\n*where it wasn\'t frozen?*', hl: '#62b0ff' });
  labels.add('temp', { at: plinth.top.toArray(), x: 0.06, dy: -0.14, title: '−20°C outside', sub: '+8°C inside, the heating on low', color: 'cold' });
  labels.add('ice', { at: [(V.plug.x0 + V.plug.x1) / 2, ry + 0.012, z + 0.01], x: 0.06, dy: -0.14, title: 'Ice plug', sub: 'ice takes 9% more room than water', color: 'cold' });
  labels.add('trapped', { at: [rx, V.gauge.y - 0.12, z + 0.01], x: 0.06, dy: 0.12, title: 'Trapped water', sub: 'ice on one side, a shut tap on the other', color: 'hot' });
  labels.add('burst', { at: [rx + 0.004, BY, z + V.r], x: 0.94, right: true, dy: -0.2, title: 'Burst here', sub: 'no ice — the warm part', color: 'bad' });
  labels.add('drip', { at: [spout.x, spout.y - 0.02, spout.z], x: 0.06, dy: 0.14, title: 'Let it drip', sub: 'the pressure has a way out', color: 'good' });
  labels.add('insul', { at: [V.plug.x1 + 0.05, ry, z + IR], x: 0.06, dy: 0.16, title: 'Keep it warm', sub: 'shut the vents, insulate — or drain the pipes', color: 'good' });
  labels.add('ask2', { at: [0, 0, 0], top: 0.13, title: 'Did you drain\n*your pipes?*', hl: '#62b0ff' });

  // ---- the depth of field (the macro look): the scene into a target with its depth, then a gather blur by each pixel's circle of confusion
  const post = (() => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); rt.depthTexture = new THREE.DepthTexture(4, 4); rt.depthTexture.type = THREE.UnsignedIntType;
    const mat = new THREE.ShaderMaterial({ uniforms: { tCol: { value: rt.texture }, tDep: { value: rt.depthTexture }, uNear: { value: 0.02 }, uFar: { value: 200 }, uFocus: { value: 1 }, uAp: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `#include <packing>
        uniform sampler2D tCol, tDep; uniform float uNear, uFar, uFocus, uAp; uniform vec2 uRes; varying vec2 vUv;
        float coc(vec2 uv) { float zv = -perspectiveDepthToViewZ(texture2D(tDep, uv).x, uNear, uFar); return min(1.0, uAp * 0.11 * abs(zv - uFocus) / (zv * uFocus)); }
        void main() { float maxR = 22.0 * max(1.0, uAp / 1.5) * uRes.x / 1080.0;   // (a wider lens than 1,5 — a bigger circle too: the vent's louvers behind the pipe a soft glow)
         float c0 = coc(vUv); vec3 acc = texture2D(tCol, vUv).rgb; float ws = 1.0;
          if (c0 * maxR > 0.6) { for (int i = 0; i < 28; i++) { float r = sqrt((float(i) + 0.5) / 28.0), a = float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * r * c0 * maxR / uRes;
            float cs = coc(vUv + o); float w = clamp((cs - r * c0) * maxR + 1.0, 0.0, 1.0); acc += texture2D(tCol, vUv + o).rgb * w; ws += w; } }
          gl_FragColor = vec4(acc / ws, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qs.add(quad); quad.frustumCulled = false;
    const sz = new THREE.Vector2();
    return (cam) => { renderer.getDrawingBufferSize(sz); if (rt.width !== sz.x || rt.height !== sz.y) { rt.setSize(sz.x, sz.y); }
      renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null);
      Object.assign(mat.uniforms, {}); mat.uniforms.uNear.value = camera.near; mat.uniforms.uFar.value = camera.far; mat.uniforms.uFocus.value = cam.focus; mat.uniforms.uAp.value = cam.blur; mat.uniforms.uRes.value.copy(sz);
      renderer.render(qs, qc); };
  })();
  let curCam = null;
  function render() { if (curCam && curCam.blur > 0.01) post(curCam); else renderer.render(scene, camera); }

  const live = {};
  function apply(S2, t) {
    curCam = S2.cam;
    const outside = S2.shot === 'ext';
    // (the shell's lights: off — the sky, the bounce, its lamp, the window's glow; its hemispheres)
    for (const l of [ctx.sky, ctx.bounce, ctx.lamp, ctx.winGlow, ctx.snowUp]) l.intensity = 0; ctx.sky.castShadow = false;
    for (const h of shellHemi) h.intensity = 0;
    room.visible = !outside; ext.visible = outside;
    lampS.castShadow = ventS.castShadow = !outside; moon.castShadow = outside;
    scene.background.set(outside ? 0x0a1322 : 0x05070b); scene.fog = outside ? new THREE.FogExp2(0x0d1828, 0.012) : null;
    camera.near = outside ? 0.1 : 0.01; camera.far = outside ? 400 : 20;
    // (the snowfall: in front of the cabin outside; behind the vent in the section, its flakes small at this scale)
    const near = outside && t >= 2.9, sn = ctx.outdoor.find((o) => o.isPoints); if (sn) { sn.position.set(near ? PL[0] : outside ? EXT[0] - 3 : 0, near ? -0.6 : outside ? 0.5 : -1.5, near ? PL[2] + 0.2 : outside ? EXT[2] + 13 : 0.4); sn.material.color.set(0xdfe8ff); sn.material.size = near ? 0.0035 : outside ? 0.05 : 0.006; }
    // (the moon's shadow over the close set there — the louvers' and the frost's shadows; over the cabin otherwise)
    { const c = near ? PL : EXT, w = near ? 1.2 : 12; moon.position.set(c[0] - 14, 18, c[2] + 10); moon.target.position.set(c[0], 0, c[2]); moon.target.updateMatrixWorld();
      if (moon.shadow.camera.right !== w) { Object.assign(moon.shadow.camera, { left: -w, right: w, top: w, bottom: -w }); moon.shadow.camera.updateProjectionMatrix(); } moon.shadow.normalBias = near ? 0.002 : 0.02; moon.shadow.bias = near ? -0.0002 : -0.0005; }
    plinth.set.visible = near; if (near) { plinth.setHoar(cl((t - 2.9) / 1.3)); plinth.setDust(t); }
    const b = S2.burst; setBurst(b.bulge, b.split); setJet(b.jet, t);
    burstMesh.visible = true;
    // the x-ray: the copper see-through, the core and the ice seen
    const x = S2.xray; inDark.value = x > 0.01 ? 0 : 1; copper.transparent = x > 0.01; copper.opacity = 1 - 0.78 * x; copper.depthWrite = x < 0.5;
    // (the halo by this frame's camera — apply runs before it is set)
    coreU.uX.value = x; core.visible = halo.visible = x > 0.01; haloM.uniforms.uX.value = x * cl((Math.hypot(...S2.cam.pos) - 0.9) / 1.2);
    coreU.uT.value = t;
    // the plug: its ends from the film (it closes from the wall in about its middle — 4,4–5,7 — then lengthens toward the tap)
    const pl = S2.plug; if (pl && S2.ice > 0) { const c = (pl[0] + pl[1]) / 2, h = (pl[1] - pl[0]) / 2 * sm(S2.ice); coreU.uA.value = sAt(c - h); coreU.uB.value = sAt(c + h); live.plug = [c - h, c + h]; }
    else { coreU.uA.value = 1; coreU.uB.value = 0; live.plug = null; }
    coreU.uIce.value = S2.ice; coreU.uP.value = Math.min(1, S2.p / 275); coreU.uPush.value = t > 5.7 && t < 10.1 ? 1 : 0;
    coreU.uFlow.value = S2.ice >= 1 ? 0 : 1;
    // (the frost thinner in the x-ray: the ice inside is the point)
    frostM.opacity = 0.95 * S2.frost * (S2.insul > 0 ? 0 : 1) * (1 - 0.6 * x) * (S2.plug || t < 11.2 ? 1 : 0); frost.visible = frostM.opacity > 0.01;
    // the cut open pipe at the vent (4,2–6,8): the copper's and the frost's front half clipped, the cut's face with the water and the ice
    const cut = S2.cut > 0; if (cut) iceC.setWipe(S2.cutW); iceC.clipOn(copper, cut); iceC.clipOn(frostM, cut); iceC.clipOn(M.clipSt, cut); iceC.face.visible = cut;
    if (cut) { const q = S2.sec, U = iceC.U; U.uT.value = t; U.uA.value = q.A; U.uB.value = q.B; U.uAnn.value = q.ann; U.uNucW.value = q.nucW; U.uTaper.value = q.taper;
      U.uP.value = Math.min(1, S2.p / 275); U.uPush.value = t > 5.7 ? 1 : 0; U.uFlow.value = 1 - cl((t - 4.75) / 0.5);
      const f = q.front ?? -0.25; labels.labels.get('ice').at.set(Math.max(f, -0.14) - 0.004, ry + V.r + 0.002, z); live.sec = q; }
    else labels.labels.get('ice').at.set((V.plug.x0 + V.plug.x1) / 2, ry + 0.012, z + 0.01);
    crawlKey.intensity = cut ? 0.4 : 1.1;
    iceC.setNeedles(cut ? S2.sec.hoar : frostM.opacity > 0.01 ? 1 : 0);
    for (const s of coldS) s.mesh.visible = false;
    setDust(S2.cold * (1 - S2.ventShut), t);
    // the gauge: 0…300 over 270° (0 at the lower left), a tremor near the top
    const p = S2.p + (S2.p > 200 ? Math.sin(t * 61) * 1.5 : 0); needle.rotation.z = (135 - 270 * Math.min(300, p) / 300) * Math.PI / 180;
    setDrips(S2.drip); setInsul(S2.insul); setVent(S2.ventShut);
    live.p = S2.p; live.split = b.split; live.cling = 0.65;
  }
  return { apply, render, labels, envMats: [], expose: { plinth, iceC, V, copper, burstMesh, lips, core, coreU, needle, gauge, face, dial, tee, tap, sink, dropsI, mist, puddle, pieces, ventPlug, cabin, frost, live, sPlug, sAt, coldS, drops, inlet, IR, lit, PV, pz, frontAt } };
}
