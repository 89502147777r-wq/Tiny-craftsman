import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { pbr, metreUV, tex } from '../room.js';
import { stream, COLD } from '../air.js';
import { buildLabels } from '../labels.js';
import { stateAt, DUR, EXT } from './film.js';
import { PIPES_SOUND } from './sound.js';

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
  run: { y: -0.33, x0: -0.55, x1: 0.45 }, vent: { x0: -0.35, x1: -0.15, y0: -0.43, y1: -0.27, t: 0.4 },
  riser: { x: 0.45, top: 1.02 }, tap: { x: 0.25 }, gauge: { y: 0.6 }, burst: { y0: 0.2, y1: 0.4 }, plug: { x0: -0.4, x1: -0.1 },
  sink: { x: 0.13, top: 0.86 }, theta: 1.0,   // (the split faces the hook's camera)
};

const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);
const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const cl = (x) => Math.max(0, Math.min(1, x));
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
// a canvas texture (size w×h): draw(ctx)
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }

export async function buildScene(ctx) {
  const { scene, camera, renderer } = ctx;
  const R = rng(0x91e0a5);
  // ---- the shell's day lights off (its night lamp too): this series lights itself
  for (const o of ctx.outdoor) if (!o.isPoints) o.visible = false;
  ctx.shade.visible = false;
  const shellHemi = scene.children.filter((o) => o.isHemisphereLight);
  scene.background = new THREE.Color(0x05070b);

  // ---- the reflections for the metal: a small warm room (the lamp a bright panel, the plank walls dark brown, a cold blue patch — the vent)
  const envMap = (() => { const es = new THREE.Scene(), bm = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
    es.add(new THREE.Mesh(new THREE.BoxGeometry(6, 4, 6), bm(0x5a3a24)));
    { const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0x3a2414 })); f.rotation.x = -Math.PI / 2; f.position.y = -1.2; es.add(f); }
    const pan = (c, w, h, p, lookAt) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(...lookAt); es.add(m); };
    pan(new THREE.Color(0xffc690).multiplyScalar(14), 0.9, 0.6, [-0.6, 1.6, 1.6], [0, 0, 0]);
    // (two tall bright strips — a lamp's and a doorway's light — the copper's long highlight lines from the macro's side)
    pan(new THREE.Color(0xffd9b4).multiplyScalar(9), 0.35, 3.2, [1.8, 0.5, 2.2], [0, 0.5, 0]);
    pan(new THREE.Color(0xffe8d0).multiplyScalar(5), 0.25, 3.2, [2.85, 0.5, -0.3], [0, 0.5, 0]);
    pan(new THREE.Color(0xffe2c4).multiplyScalar(6), 0.6, 0.6, [0.4, 2.0, 0.4], [0, 0, 0]);
    pan(new THREE.Color(0x6f9cff).multiplyScalar(1.6), 0.8, 0.4, [-1.2, -0.8, -2.9], [0, 0, 0]);
    const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(es, 0.03).texture; pm.dispose(); return t; })();
  const env = (m, i) => { m.envMap = envMap; m.envMapIntensity = i; return m; };

  // ---- the lights. The room: a warm lamp (a bulb under a shade up and left, out of the frame) with its shadow; a warm fill. The crawlspace:
  // the moonlit snow's cold light through the vent (a blue spot from outside) and a faint blue fill. The exterior: the moon, the sky
  const room = new THREE.Group(), ext = new THREE.Group(); scene.add(room, ext);
  const lampS = new THREE.SpotLight(0xffb978, 9, 0, 1.0, 0.9, 2); lampS.position.set(-0.35, 1.65, 1.0); lampS.target.position.set(0.35, 0.45, 0);
  lampS.castShadow = true; lampS.shadow.mapSize.set(1024, 1024); lampS.shadow.bias = -0.0002; lampS.shadow.normalBias = 0.004; lampS.shadow.radius = 6; lampS.shadow.camera.near = 0.2; lampS.shadow.camera.far = 4;
  const lampFill = new THREE.PointLight(0xffa766, 0.7, 1.35, 2); lampFill.position.set(0.95, 0.75, 0.75);   // (a second, lower warm source on the right: the copper's lit side toward the macro's camera; no shadow — so it ends at 1,35 m, short of the crawlspace and the snow outside)
  const ventS = new THREE.SpotLight(0x8fb4ff, 2.6, 0, 0.42, 0.6, 2); ventS.position.set(-0.26, -0.18, -1.1); ventS.target.position.set(-0.22, -0.5, 0.55);
  ventS.castShadow = true; ventS.shadow.mapSize.set(1024, 1024); ventS.shadow.bias = -0.0002; ventS.shadow.normalBias = 0.003; ventS.shadow.camera.near = 0.3; ventS.shadow.camera.far = 3;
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
    conc: (() => { const r = [1 / 0.8, 1 / 0.8]; return new THREE.MeshStandardMaterial({ map: tex('assets/textures/rough_concrete/diff.jpg', r, true), normalMap: tex('assets/textures/rough_concrete/nor_gl.jpg', r), color: 0xb9b4aa, roughness: 0.92 }); })(),   // (no arm map in this set)
    planks: pbr('assets/textures/raw_plank_wall', 1.0, { color: 0xd8b48a }),
    floor: pbr('assets/textures/hinoki_planks', 0.9, { color: 0xc89c6c }),
    soil: pbr('assets/textures/excavated_soil_wall', 0.9, { color: 0x8a7a68 }),
    cut: new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.95 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xeef3ff, roughness: 0.8, emissive: 0x2a3f66, emissiveIntensity: 0.35 }),
  };
  const box = (x0, x1, y0, y1, z0, z1, mat, uv = 'xy', grp = room) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (uv) metreUV(g, uv[0], uv[1]); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; grp.add(m); return m; };
  const { x0, x1, depth: D, vent: vt } = V;
  // the foundation (its inner face z = 0, 400 thick) round its vent; the vent's tunnel (its sides concrete); the snow outside seen through it
  box(x0, x1, V.soil - 0.3, vt.y0, -vt.t, 0, M.conc); box(x0, x1, vt.y1, V.joist, -vt.t, 0, M.conc);
  box(x0, vt.x0, vt.y0, vt.y1, -vt.t, 0, M.conc); box(vt.x1, x1, vt.y0, vt.y1, -vt.t, 0, M.conc);
  { const g = new THREE.PlaneGeometry(1.4, 0.7), m = new THREE.Mesh(g, M.snow); m.position.set(-0.25, -0.45, -vt.t - 0.35); room.add(m);
    // (the snow drifted into the vent: a wedge on its floor, thicker outside)
    const w = new THREE.BufferGeometry(), a = vt.x0 + 0.003, b = vt.x1 - 0.003, y = vt.y0 + 0.001;
    w.setAttribute('position', new THREE.Float32BufferAttribute([a, y, -vt.t, b, y, -vt.t, b, y + 0.05, -vt.t, a, y, -vt.t, b, y + 0.05, -vt.t, a, y + 0.05, -vt.t,
      a, y + 0.05, -vt.t, b, y + 0.05, -vt.t, b, y, -0.12, a, y + 0.05, -vt.t, b, y, -0.12, a, y, -0.12], 3)); w.computeVertexNormals();
    const wm = new THREE.Mesh(w, M.snow); wm.material = M.snow.clone(); wm.material.side = THREE.DoubleSide; wm.receiveShadow = true; room.add(wm); }
  // the soil of the crawlspace, its cut along the front; the floor: boards 40 over joists 150, its cut along the front; the plank wall over it
  box(x0, x1, V.soil - 0.3, V.soil, 0, D, M.soil, 'xz');
  box(x0, x1, -0.04, 0, 0, D, M.floor, 'xz'); box(x0, x1, V.joist, -0.04, 0, D, M.cut, null);
  { const j = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.85 }); for (const jx of [-0.95, 0.2, 0.95]) box(jx - 0.025, jx + 0.025, V.joist, -0.04, 0, D - 0.002, j, null); }
  box(x0, x1, 0, V.roomTop, -0.15, 0, M.planks); box(x0, x1, V.roomTop, V.roomTop + 0.01, -0.15, 0, M.cut, null);
  // (the skirting along the wall)
  box(x0, x1, 0, 0.07, 0, 0.018, new THREE.MeshStandardMaterial({ color: 0x8c6342, roughness: 0.6 }), null);
  // the dark beyond the section's ends
  box(x0 - 0.02, x0, V.soil - 0.3, V.roomTop, -0.5, D, M.cut, null); box(x1, x1 + 0.02, V.soil - 0.3, V.roomTop, -0.5, D, M.cut, null);

  // ---- the pipe: copper Ø22 × 0,9, rounded elbows (r 35 mm); its two pieces round the burst's piece; clips on the wall
  const coppTex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#e8b49c'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const y = R() * h, a = 0.05 + 0.09 * R(); x.strokeStyle = R() < 0.5 ? `rgba(255,214,180,${a})` : `rgba(90,40,20,${a})`; x.lineWidth = 0.5 + R(); x.beginPath(); x.moveTo(R() * w, y); x.lineTo(R() * w + 200, y); x.stroke(); }
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(70,35,20,${0.06 + 0.1 * R()})`; x.beginPath(); x.ellipse(R() * w, R() * h, 6 + 20 * R(), 2 + 5 * R(), 0, 0, Math.PI * 2); x.fill(); } });
  const roughTex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#6a6a6a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { const v = 70 + 90 * R(); x.strokeStyle = `rgba(${v},${v},${v},0.35)`; x.beginPath(); const y = R() * h; x.moveTo(R() * w, y); x.lineTo(R() * w + 160, y); x.stroke(); } }, false);
  const copper = env(new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: coppTex, metalness: 1, roughness: 0.4, roughnessMap: roughTex, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide }), 1.35);
  const z = V.z, rr = 0.035, ry = V.run.y, rx = V.riser.x;
  const pathA = rounded([[V.run.x0, V.soil - 0.05, z], [V.run.x0, ry, z], [rx, ry, z], [rx, V.burst.y0, z]], rr);
  const pathB = rounded([[rx, V.burst.y1, z], [rx, V.riser.top, z], [V.tap.x, V.riser.top, z]], rr);
  const pathAll = rounded([[V.run.x0, V.soil - 0.05, z], [V.run.x0, ry, z], [rx, ry, z], [rx, V.riser.top, z], [V.tap.x, V.riser.top, z]], rr);
  const tube = (path, r, segs) => { const g = new THREE.TubeGeometry(path, segs, r, 28, false), len = path.getLength(), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 0.25, uv.getY(i)); return g; };
  const pipeA = new THREE.Mesh(tube(pathA, V.r, 300), copper), pipeB = new THREE.Mesh(tube(pathB, V.r, 160), copper);
  for (const p of [pipeA, pipeB]) { p.castShadow = p.receiveShadow = true; p.renderOrder = 3; room.add(p); }
  // the ends cut square (seen at the tap's side? no: the tap screws on); the soil hides the bottom end

  // ---- the burst piece (y 0,2…0,4 on the riser): a grid round the axis, rebuilt each frame — the bulge, then the fish-mouth split
  // facing the hook's camera, its lips curled out; drawn both sides (the inside seen through the split)
  const NA = 64, NL = 56, bG = new THREE.BufferGeometry(), bP = new Float32Array(NA * NL * 3), bUV = new Float32Array(NA * NL * 2), bI = [];
  for (let j = 0; j < NL; j++) for (let i = 0; i < NA; i++) { const k = j * NA + i; bUV[2 * k] = (V.burst.y0 + (V.burst.y1 - V.burst.y0) * j / (NL - 1)) / 0.25; bUV[2 * k + 1] = i / (NA - 1);
    if (i < NA - 1 && j < NL - 1) bI.push(k, k + NA, k + 1, k + 1, k + NA, k + NA + 1); }
  bG.setAttribute('position', new THREE.BufferAttribute(bP, 3)); bG.setAttribute('uv', new THREE.BufferAttribute(bUV, 2)); bG.setIndex(bI);
  const burstMesh = new THREE.Mesh(bG, copper); burstMesh.castShadow = burstMesh.receiveShadow = true; burstMesh.renderOrder = 3; burstMesh.frustumCulled = false; room.add(burstMesh);
  const BY = (V.burst.y0 + V.burst.y1) / 2, BL = V.burst.y1 - V.burst.y0;
  let lastB = '';
  function setBurst(bulge, split) {
    const key = bulge.toFixed(4) + split.toFixed(4); if (key === lastB) return; lastB = key;
    for (let j = 0; j < NL; j++) { const v = j / (NL - 1), y = V.burst.y0 + BL * v, b = Math.exp(-Math.pow((v - 0.5) / 0.17, 2));
      const o = split * Math.max(0, 1 - Math.pow((v - 0.5) / 0.15, 2)), gap = 0.3 * o;
      for (let i = 0; i < NA; i++) { const a = i / (NA - 1), th = V.theta + gap + a * (Math.PI * 2 - 2 * gap), edge = Math.max(sm((0.16 - a) / 0.16), sm((a - 0.84) / 0.16));
        const r = V.r * (1 + 0.26 * bulge * b) * (1 + 0.22 * o * edge), k = 3 * (j * NA + i);
        bP[k] = rx + r * Math.sin(th); bP[k + 1] = y; bP[k + 2] = z + r * Math.cos(th); } }
    bG.attributes.position.needsUpdate = true; bG.computeVertexNormals();
  }
  setBurst(0, 0);

  // ---- the water and the ice inside (the x-ray): a core along the whole pipe, coloured by where it is — the ice plug at the vent (white-blue,
  // ~9 % fatter than the water it was), the trapped water between it and the tap (its colour from blue to red with the pressure), the mains'
  // side calm blue; slow streaks while the water still moves
  const sPlug = (() => { const pts = pathAll.getSpacedPoints(2000), L = pathAll.getLength(), f = (x) => { let best = 0, d = 9; pts.forEach((p, i) => { const e = Math.hypot(p.x - x, p.y - ry); if (e < d) { d = e; best = i; } }); return best / 2000 * L; };
    return [f(V.plug.x0), f(V.plug.x1), L, f(-0.25)]; })();
  const coreU = { uLen: { value: sPlug[2] }, uC: { value: sPlug[3] }, uHalf: { value: 0 }, uIce: { value: 0 }, uP: { value: 0 }, uX: { value: 0 }, uT: { value: 0 }, uFlow: { value: 1 }, uR: { value: V.r - V.wall - 0.0004 } };
  const coreM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: coreU,
    vertexShader: `uniform float uLen, uC, uHalf, uR; varying float vS; varying vec3 vN, vV; varying vec2 vUv;
      void main() { vUv = uv; vS = uv.x * uLen; float ice = 1.0 - smoothstep(uHalf - 0.01, uHalf + 0.002, abs(vS - uC));
        vec3 p = position + normal * uR * 0.09 * ice * step(0.001, uHalf);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uC, uHalf, uIce, uP, uX, uT, uFlow; varying float vS; varying vec3 vN, vV; varying vec2 vUv;
      float h(float x) { return fract(sin(x * 91.7) * 43758.5); }
      void main() { float rim = pow(1.0 - abs(dot(vN, vV)), 1.5);
        float d = abs(vS - uC), inIce = 1.0 - smoothstep(uHalf - 0.004, uHalf + 0.002, d);
        vec3 blue = vec3(0.12, 0.45, 1.0), hot = vec3(1.0, 0.18, 0.08);
        float trapped = step(uC + uHalf, vS) * step(0.999, uIce);
        vec3 c = mix(blue, mix(vec3(1.0, 0.6, 0.15), hot, smoothstep(0.4, 1.0, uP)), trapped * smoothstep(0.0, 0.25, uP));
        float streak = 0.75 + 0.25 * sin((vS - uT * 0.08 * uFlow) * 140.0);
        // (pressure: the trapped water pulses faster as it climbs)
        float pulse = 1.0 + trapped * uP * 0.35 * sin(uT * (6.0 + 20.0 * uP) - vS * 30.0);
        vec3 ice = vec3(0.86, 0.95, 1.0) * (0.85 + 0.3 * h(floor(vS * 400.0) + floor(vUv.y * 9.0)));
        c = mix(c * streak * pulse, ice, inIce);
        float a = mix(0.55 + 0.35 * rim, 0.92, inIce);
        gl_FragColor = vec4(c * (0.75 + 0.6 * rim), a * uX); if (gl_FragColor.a < 0.004) discard; }` });
  const core = new THREE.Mesh(tube(pathAll, V.r - V.wall - 0.0004, 600), coreM); { const uv = core.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.25 / sPlug[2]); }
  core.renderOrder = 2; core.frustumCulled = false; room.add(core);
  // (a halo round it in the x-ray — the pipe read on the wide shot, where 22 mm is a few pixels)
  const haloM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uX: { value: 0 } }, vertexShader: 'varying vec3 vN, vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uX; varying vec3 vN, vV; void main() { float f = pow(abs(dot(vN, vV)), 2.0); gl_FragColor = vec4(vec3(0.35, 0.7, 1.0) * f * 0.35 * uX, 1.0); }' });
  const halo = new THREE.Mesh(tube(pathAll, V.r * 2.6, 300), haloM); halo.renderOrder = 9; halo.frustumCulled = false; room.add(halo);

  // ---- the frost on the pipe at the vent (outside the copper): white crystals in patches, thicker toward the vent
  const frostTex = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); for (let i = 0; i < 2200; i++) { const px = R() * w, d = Math.abs(px / w - 0.5) * 2, k = (1 - d) * (0.6 + 0.4 * R());
    x.fillStyle = `rgba(255,255,255,${0.35 * k})`; x.fillRect(px, R() * h, 1 + 2 * R(), 1 + 2 * R()); } }, false);
  const frostM = new THREE.MeshStandardMaterial({ color: 0xf2f8ff, roughness: 0.6, transparent: true, alphaMap: frostTex, depthWrite: false, emissive: 0x30466e, emissiveIntensity: 0.3 });
  const frostPath = new THREE.LineCurve3(new THREE.Vector3(V.plug.x0 - 0.06, ry, z), new THREE.Vector3(V.plug.x1 + 0.06, ry, z));
  const frost = new THREE.Mesh(new THREE.TubeGeometry(frostPath, 40, V.r + 0.0012, 28, false), frostM); frost.renderOrder = 4; room.add(frost);

  // ---- clips on the wall (steel saddles, a screw each) — along the run and up the riser
  { const st = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.4 }); env(st, 0.8);
    const clip = (x, y, alongY) => { const g = new THREE.Group(); const sad = new THREE.Mesh(new THREE.TorusGeometry(V.r + 0.0015, 0.0016, 6, 20, Math.PI), st); sad.rotation.z = Math.PI / 2;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.012), st); foot.position.set(0, 0, -V.z + 0.006);
      const legs = [-1, 1].map((s) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0032, V.z), st); l.position.set(0, s * (V.r + 0.0015), -V.z / 2); return l; });
      g.add(sad, foot, ...legs); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.position.set(x, y, z); if (alongY) g.rotation.z = Math.PI / 2; room.add(g); };
    for (const x of [-0.5, 0.05, 0.38]) clip(x, ry, false);   // (none at the vent: the run there free — the realist may ask)
    for (const y of [-0.1 - 0.1, 0.12, 0.5, 0.9]) clip(rx, y, true); }

  // ---- the models: the sink on the wall (its rim at 0,86), the garden tap at the pipe's end (shut), the gauge on its tee at 0,6
  const sink = await load('assets/models/razrez/pipes/sink.glb'); sink.position.set(V.sink.x, 0, 0.195); room.add(sink);
  sink.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material) env(o.material, 0.5); } });
  { const b = new THREE.Box3().setFromObject(sink); sink.position.y += V.sink.top - b.max.y; sink.position.z += 0.004 - b.min.z; }
  const tap = await load('assets/models/razrez/pipes/tap.glb'); room.add(tap); tap.traverse((o) => { if (o.isMesh) { o.castShadow = true; env(o.material, 1.0); } });
  const gauge = await load('assets/models/razrez/pipes/gauge.glb'); room.add(gauge); gauge.traverse((o) => { if (o.isMesh) { o.castShadow = true; env(o.material, 1.1); } });
  const tee = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.05, 20), copper); tee.rotation.x = Math.PI / 2; tee.position.set(rx, V.gauge.y, z + 0.025); room.add(tee);
  // (the gauge's own dial is a texture: our needle over it, pointing by the pressure — 0 at the lower left, 300 at the lower right, 270°)
  const needle = new THREE.Group(); { const m = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.024, 0.0006), new THREE.MeshBasicMaterial({ color: 0xd8261c })); m.position.y = 0.009;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.001, 16), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6, roughness: 0.4 })); hub.rotation.x = Math.PI / 2;
    needle.add(m, hub); room.add(needle); }
  // (our dial face over the model's: 0–300 atm over 270°, a red band over 250 — its own face says another scale)
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.0262, 64), new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 512, (x, w) => { const c = w / 2;
    x.fillStyle = '#f3efe6'; x.fillRect(0, 0, w, w); x.lineCap = 'butt';
    const ang = (p) => (225 - 270 * p / 300) * Math.PI / 180;   // (canvas: y down — the angle from +x, counter-clockwise on the dial)
    x.strokeStyle = '#d23a2a'; x.lineWidth = 26; x.beginPath(); x.arc(c, c, 196, -ang(250), -ang(300)); x.stroke();
    for (let p = 0; p <= 300; p += 10) { const a = ang(p), big = p % 50 === 0, r0 = big ? 168 : 182; x.strokeStyle = '#1b1b1b'; x.lineWidth = big ? 7 : 3; x.beginPath(); x.moveTo(c + Math.cos(a) * r0, c - Math.sin(a) * r0); x.lineTo(c + Math.cos(a) * 208, c - Math.sin(a) * 208); x.stroke();
      if (big) { x.fillStyle = '#1b1b1b'; x.font = 'bold 46px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(p), c + Math.cos(a) * 128, c - Math.sin(a) * 128); } }
    x.font = 'bold 50px Arial'; x.fillText('atm', c, c + 120); }) }));
  room.add(face);
  const dial = { at: new THREE.Vector3() };
  function placeModels() {
    // the tap: its inlet onto the pipe's end, its spout down over the sink
    { tap.rotation.set(0, Math.PI, 0); tap.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(tap); tap.position.x += (V.tap.x + 0.004) - b.max.x; tap.position.y += V.riser.top - (b.min.y + b.max.y) / 2 + 0.012; tap.position.z += z - (b.min.z + b.max.z) / 2; }
    // the gauge: its stem into the tee, its dial facing the room
    { gauge.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(gauge); gauge.position.set(rx - (b.min.x + b.max.x) / 2, V.gauge.y - (b.min.y + b.max.y) / 2, z + 0.05 - b.min.z);
      gauge.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(gauge); dial.at.set(rx, (b2.min.y + b2.max.y) / 2, b2.max.z - 0.012); needle.position.copy(dial.at); face.position.copy(dial.at); face.position.z -= 0.0015; }
  }
  placeModels();

  // ---- the jet: a spurt of fine spray as it splits (the trapped water's few millilitres let go at 275 atm), then the water in the riser
  // above running out of the split (gravity), thinning; the drops fall to the floor — a puddle spreading. Each drop's place is a function
  // of the time since the split (any frame drawn alone is right)
  const NJ = 700, jp = new Float32Array(NJ * 3), ja = new Float32Array(NJ), js = new Float32Array(NJ);
  const jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.BufferAttribute(jp, 3)); jg.setAttribute('a', new THREE.BufferAttribute(ja, 1)); jg.setAttribute('sz', new THREE.BufferAttribute(js, 1));
  const dropM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 1000 } },
    vertexShader: 'attribute float a; attribute float sz; varying float vA; uniform float uPx; void main() { vA = a; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.5, uPx * sz / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard; float hl = smoothstep(0.5, 0.0, length(d - vec2(-0.15, -0.15)) * 2.0); vec3 c = mix(vec3(0.62, 0.74, 0.86), vec3(1.0), hl); gl_FragColor = vec4(c * 1.2, vA * (0.32 + 0.3 * smoothstep(0.6, 1.0, r) + 0.5 * hl)); }' });
  const jet = new THREE.Points(jg, dropM); jet.frustumCulled = false; jet.renderOrder = 8; room.add(jet);
  const JR = rng(0x5eed); const jd = Array.from({ length: NJ }, (_, i) => { const spray = i < 260, r = [JR(), JR(), JR(), JR(), JR(), JR()];
    const th = V.theta + (r[0] - 0.5) * (spray ? 1.1 : 0.7), dy = (r[1] - 0.5) * (spray ? 0.05 : 0.04), sp = spray ? 2.2 + 3.5 * r[2] : 0.12 + 0.35 * r[2];
    return { spray, b: spray ? 0.2 * r[3] : 0.08 + 1.5 * Math.pow(r[3], 1.5), th, y0: BY + dy, v: [Math.sin(th) * sp, (spray ? (r[4] - 0.35) * 1.4 : -0.1 - 0.3 * r[4]), Math.cos(th) * sp], sz: spray ? 0.0005 + 0.0009 * r[5] : 0.0011 + 0.0016 * r[5] }; });
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 48), env(new THREE.MeshPhysicalMaterial({ color: 0x5c6a73, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false }), 1.4));
  puddle.rotation.x = -Math.PI / 2; puddle.position.set(rx + 0.03, 0.0015, z + 0.09); puddle.renderOrder = 1; room.add(puddle);
  // (the water running out of the split: three streams from its lips, falling — out fast at first, then weaker as the riser empties; each
  // stream only as long as the water has fallen since the split)
  const waterM = env(new THREE.MeshPhysicalMaterial({ color: 0x9fc0e0, roughness: 0.03, transparent: true, opacity: 0.3, depthWrite: false }), 0.8);
  const streams = [0, 1, 2].map((k) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), waterM); m.renderOrder = 7; m.frustumCulled = false; room.add(m); return { m, dth: (k - 1) * 0.22, dy: (k - 1) * 0.011, v: 0.6 - 0.15 * Math.abs(k - 1) }; });
  function setStreams(tj) { for (const st of streams) { const flow = Math.max(0, 1 - tj / 1.5); st.m.visible = tj > 0.04 && flow > 0.03; if (!st.m.visible) continue;
    const th = V.theta + st.dth, n = [Math.sin(th), Math.cos(th)], v0 = st.v * (0.25 + 0.75 * flow), r0 = V.r * 1.12, o = [rx + n[0] * r0, BY + st.dy, z + n[1] * r0];
    const T = Math.sqrt(2 * o[1] / 9.8), reach = Math.min(T, tj - 0.04), pts = [];
    for (let i = 0; i <= 24; i++) { const u = reach * i / 24; pts.push(new THREE.Vector3(o[0] + n[0] * v0 * u, o[1] - 4.9 * u * u, o[2] + n[1] * v0 * u)); }
    st.m.geometry.dispose(); st.m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0013 * (0.35 + 0.65 * flow), 10, false); } }
  function setJet(tj, t) {
    setStreams(tj);
    if (tj < 0) { jet.visible = false; puddle.visible = false; return; }
    jet.visible = true;
    jd.forEach((d, i) => { const age = tj - d.b, life = d.spray ? 0.5 : 1.2; let a = 0;
      if (age > 0 && age < life) { const c = d.spray ? 0 : Math.min(age, 0.06), r0 = V.r * 1.15;
        let x = rx + Math.sin(d.th) * r0 + d.v[0] * age, y = d.y0 + d.v[1] * age - 4.9 * age * age, zz = z + Math.cos(d.th) * r0 + d.v[2] * age;
        if (!d.spray) { const cling = Math.max(0, 0.06 - age) / 0.06; x = rx + Math.sin(d.th) * r0 * (1 + 0.3 * (1 - cling)) + d.v[0] * (age - c * cling); zz = z + Math.cos(d.th) * r0 * (1 + 0.3 * (1 - cling)) + d.v[2] * (age - c * cling); }
        if (y > 0.002 && zz < 1.4) { a = d.spray ? 0.75 * (1 - age / life) : 0.5 * (1 - sm((d.b - 0.9) / 0.8)); }
        jp[3 * i] = x; jp[3 * i + 1] = Math.max(0.002, y); jp[3 * i + 2] = zz; }
      ja[i] = a; js[i] = d.sz; });
    jg.attributes.position.needsUpdate = jg.attributes.a.needsUpdate = jg.attributes.sz.needsUpdate = true;
    dropM.uniforms.uPx.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    const pr = 0.02 + 0.13 * Math.sqrt(cl((tj - 0.25) / 1.4)); puddle.visible = tj > 0.25; puddle.scale.setScalar(pr);
  }

  // ---- the fix: the drops from the tap's spout (one every 0,55 s: it swells 0,35 s, falls into the sink), the insulation (grey PE foam
  // Ø 22 × 9 mm slid along the run), the vent's plug (a block of foam board pushed into it)
  const spout = new THREE.Vector3(); { const b = new THREE.Box3().setFromObject(tap); spout.set(b.min.x + 0.012, b.min.y + 0.002, (b.min.z + b.max.z) / 2); }
  const dropMat = env(new THREE.MeshPhysicalMaterial({ color: 0xcfe2ff, roughness: 0.02, transmission: 0, transparent: true, opacity: 0.8, metalness: 0.2 }), 2.0);
  const drops = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 16, 12), dropMat); m.visible = false; room.add(m); return m; });
  const basin = (() => { const b = new THREE.Box3().setFromObject(sink); return b.min.y + 0.36; })();
  function setDrips(td) { drops.forEach((m, i) => { m.visible = false; if (td < 0) return; const k = Math.floor(td / 0.55) - i; if (k < 0) return; const age = td - k * 0.55 - i * 0;
    const a = td - (Math.floor(td / 0.55) - i) * 0.55; if (a > 0.9 || i > 1) return;   // (two at a time at most: one swelling, one falling)
    m.visible = true; if (a < 0.35) { const s = 0.4 + 0.6 * a / 0.35; m.scale.set(s, s * 1.25, s); m.position.copy(spout); m.position.y -= 0.003 * s; }
    else { const f = a - 0.35, y = spout.y - 0.004 - 4.9 * f * f; m.scale.set(0.9, 1.3, 0.9); m.position.set(spout.x, y, spout.z); if (y < basin) m.visible = false; } }); }
  const insul = new THREE.Mesh(new THREE.CylinderGeometry(V.r + 0.009, V.r + 0.009, 1, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 1, side: THREE.DoubleSide, map: canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#7a7f84'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 90 + 70 * R(); x.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; x.fillRect(R() * w, R() * h, 1.5, 1.5); }
    x.fillStyle = '#2b2e31'; x.fillRect(0, h * 0.24, w, 2); }) }));
  insul.rotation.z = Math.PI / 2; insul.castShadow = insul.receiveShadow = true; room.add(insul);
  const RUN0 = V.run.x0 + rr + 0.005, RUN1 = rx - rr - 0.005;
  function setInsul(k) { insul.visible = k > 0.002; const L = (RUN1 - RUN0) * k; insul.scale.y = Math.max(0.001, L); insul.position.set(RUN0 + L / 2, ry, z); }
  // (the vent's cover: a galvanised plate sliding across its outer mouth — vents are shut from outside for the winter)
  const ventPlug = new THREE.Mesh(new THREE.BoxGeometry(vt.x1 - vt.x0 + 0.06, vt.y1 - vt.y0 + 0.06, 0.012), env(new THREE.MeshStandardMaterial({ color: 0x7d8388, roughness: 0.5, metalness: 0.7 }), 0.12));
  ventPlug.castShadow = true; room.add(ventPlug);
  function setVent(k) { ventPlug.visible = k > 0.002; ventPlug.position.set((vt.x0 + vt.x1) / 2 - 0.26 * (1 - k), (vt.y0 + vt.y1) / 2, -vt.t - 0.008); ventS.intensity = 2.6 * (1 - k); }

  // ---- the cold air through the vent: blue arrows in, onto the pipe, sinking to the soil (the realist series 2: cold air sinks)
  const vc = (vt.x0 + vt.x1) / 2, vy = (vt.y0 + vt.y1) / 2;
  const coldS = [-0.06, 0, 0.06].map((dx, i) => stream(0, [[vc + dx, vy + 0.03 - 0.02 * i, -0.75], [vc + dx, vy + 0.02 - 0.02 * i, -0.2], [vc + dx * 1.4, vy - 0.01, 0.06], [vc + dx * 2.2, vy - 0.12, 0.28], [vc + dx * 3, V.soil + 0.06, 0.5]],
    { v: 0.35, ramp: COLD, stops: [0, 0.4, 0.75, 1], half: 0.007, sp: 0.08, L: 0.04, phase: i * 0.3 }));
  for (const s of coldS) room.add(s.mesh);

  // ================= the exterior =================
  const cabin = await load('assets/models/razrez/pipes/cabin.glb'); cabin.position.set(...EXT); ext.add(cabin);
  const winMats = [];
  cabin.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
    // (the window glass — the faint white blend material — and the curtains glow warm from the lamp inside)
    const m = o.material; if (m && ((m.transparent && m.opacity < 0.3) || /Curtn/i.test(o.name))) winMats.push(o); });
  { const g = new THREE.PlaneGeometry(400, 400); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe9f0ff, roughness: 0.75 })); m.position.set(EXT[0], 0.002, EXT[2]); m.receiveShadow = true; ext.add(m); }
  // (the pack's own snow ground — a dune 1,5 m high — off: our flat snow; the trees stood on it, sunk 0,3 into ours)
  const trees = await load('assets/models/razrez/pipes/trees.glb'); { trees.traverse((o) => { if (o.isMesh && /^Snow/.test(o.name)) o.visible = false; if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    const b = new THREE.Box3(); trees.updateMatrixWorld(true); trees.traverse((o) => { if (o.isMesh && o.visible) b.expandByObject(o); }); const c = b.getCenter(new THREE.Vector3());
    trees.position.set(EXT[0] - c.x + 2, -b.min.y - 0.3, EXT[2] - c.z - 30); ext.add(trees); }
  // (the patches of old snow: behind the cabin, by the forest — near the camera their dark spots read as dirt on the new snow)
  const patch = await load('assets/models/razrez/pipes/snow.glb');
  for (const [px, pz, sc] of [[-6, -9, 6], [5, -12, 7], [-1, -15, 8]]) { const p = patch.clone(); p.scale.set(sc, 2, sc); p.position.set(EXT[0] + px, 0.0, EXT[2] + pz); p.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); ext.add(p); }
  const icicle = await load('assets/models/razrez/pipes/icicle.glb');
  // (the warm window: a light inside the cabin, its glass and curtains glowing)
  const winL = new THREE.PointLight(0xffa255, 24, 0, 2); winL.position.set(EXT[0] + 0.4, 2.4, EXT[2] + 1.6); ext.add(winL);
  for (const o of winMats) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xff9a48); o.material.emissiveIntensity = 0.9; }
  const cb = new THREE.Box3().setFromObject(cabin);
  for (let i = 0; i < 7; i++) { const ic = icicle.clone(); ic.scale.setScalar(0.9 + 0.4 * R()); ic.rotation.set(Math.PI, R() * 6, 0); ic.position.set(cb.min.x + 1 + i * 1.4, 2.9, cb.max.z - 0.3); ext.add(ic); }
  ext.userData.box = cb;

  // ---- the captions
  const labels = buildLabels(camera);
  labels.add('ask', { at: [0, 0, 0], top: 0.13, title: 'Why did the pipe burst\n*where it wasn\'t frozen?*', hl: '#62b0ff' });
  labels.add('temp', { at: [EXT[0] + 0.2, 1.2, cb.max.z - 1.0], x: 0.06, dy: -0.2, title: '−20 °C outside', sub: '+8 °C inside, the heating on low', color: 'cold' });
  labels.add('ice', { at: [(V.plug.x0 + V.plug.x1) / 2, ry + 0.012, z + 0.01], x: 0.06, dy: -0.2, title: 'Ice plug', sub: 'ice takes 9 % more room than water', color: 'cold' });
  labels.add('trapped', { at: [rx, V.gauge.y - 0.12, z + 0.01], x: 0.06, dy: 0.12, title: 'Trapped water', sub: 'ice on one side, a shut tap on the other', color: 'hot' });
  labels.add('burst', { at: [rx + 0.004, BY, z + V.r], x: 0.94, right: true, dy: -0.2, title: 'Burst here', sub: 'no ice — the warm part', color: 'bad' });
  labels.add('drip', { at: [spout.x, spout.y - 0.02, spout.z], x: 0.06, dy: 0.14, title: 'Let it drip', sub: '3 atm — the pressure has a way out', color: 'good' });
  labels.add('insul', { at: [V.plug.x1 + 0.05, ry, z + V.r + 0.009], x: 0.06, dy: -0.22, title: 'Insulate it', sub: 'shut the vents — or drain the pipes', color: 'good' });
  labels.add('ask2', { at: [0, 0, 0], top: 0.13, title: 'Did you drain\n*your pipes?*', hl: '#62b0ff' });

  // ---- the depth of field (the macro look): the scene into a target with its depth, then a gather blur by each pixel's circle of confusion
  const post = (() => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); rt.depthTexture = new THREE.DepthTexture(4, 4); rt.depthTexture.type = THREE.UnsignedIntType;
    const mat = new THREE.ShaderMaterial({ uniforms: { tCol: { value: rt.texture }, tDep: { value: rt.depthTexture }, uNear: { value: 0.02 }, uFar: { value: 200 }, uFocus: { value: 1 }, uAp: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `#include <packing>
        uniform sampler2D tCol, tDep; uniform float uNear, uFar, uFocus, uAp; uniform vec2 uRes; varying vec2 vUv;
        float coc(vec2 uv) { float zv = -perspectiveDepthToViewZ(texture2D(tDep, uv).x, uNear, uFar); return min(1.0, uAp * 0.11 * abs(zv - uFocus) / (zv * uFocus)); }
        void main() { float maxR = 22.0 * uRes.x / 1080.0; float c0 = coc(vUv); vec3 acc = texture2D(tCol, vUv).rgb; float ws = 1.0;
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
    const sn = ctx.outdoor.find((o) => o.isPoints); if (sn) { sn.position.set(outside ? EXT[0] - 3 : 0, outside ? 0.5 : -1.5, outside ? EXT[2] + 13 : 0.4); sn.material.color.set(0xdfe8ff); sn.material.size = outside ? 0.05 : 0.006; }
    const b = S2.burst; setBurst(b.bulge, b.split); setJet(b.jet, t);
    burstMesh.visible = true;
    // the x-ray: the copper see-through, the core and the ice seen
    const x = S2.xray; copper.transparent = x > 0.01; copper.opacity = 1 - 0.78 * x; copper.depthWrite = x < 0.5;
    coreU.uX.value = x; core.visible = halo.visible = x > 0.01; haloM.uniforms.uX.value = x * cl((Math.hypot(...S2.cam.pos) - 0.9) / 1.2);   // (by this frame's camera — apply runs before it is set) coreU.uT.value = t;
    const plugHalf = (sPlug[1] - sPlug[0]) / 2; coreU.uHalf.value = plugHalf * sm(S2.ice) * (S2.ice > 0 ? 1 : 0); coreU.uIce.value = S2.ice; coreU.uP.value = Math.min(1, S2.p / 275);
    coreU.uFlow.value = S2.ice >= 1 ? 0 : 1;
    // (the frost thinner in the x-ray: the ice inside is the point)
    frostM.opacity = 0.95 * S2.frost * (1 - S2.insul) * (1 - 0.55 * x); frost.visible = frostM.opacity > 0.01;
    for (const s of coldS) { s.u.uT.value = t + s.phase; s.u.uAlpha.value = S2.cold * 0.7; s.mesh.visible = S2.cold > 0.01; }
    // the gauge: 0…300 over 270° (0 at the lower left), a tremor near the top
    const p = S2.p + (S2.p > 200 ? Math.sin(t * 61) * 1.5 : 0); needle.rotation.z = (135 - 270 * Math.min(300, p) / 300) * Math.PI / 180;
    setDrips(S2.drip); setInsul(S2.insul); setVent(S2.ventShut);
    live.p = S2.p; live.split = b.split;
  }
  return { apply, render, labels, envMats: [], expose: { V, copper, burstMesh, core, coreU, needle, gauge, tap, sink, jet, puddle, insul, ventPlug, cabin, frost, live, sPlug, coldS } };
}
