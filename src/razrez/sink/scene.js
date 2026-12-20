import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { stateAt, DUR, L, T as T0 } from './film.js';
import { SINK_SOUND } from './sound.js';

// «Разрез: воняет из раковины» — the bathroom's corner cut like a dolls' house: the tiled back wall and floor, the pedestal sink the owner
// picked (juang3d, CC BY — assets/models/razrez/sink.glb), the riser Ø110 by the wall, the branch Ø50 along the wall into its socket.
// Wrong: a corrugated hose from the sink's tail straight into the socket, falling all the way (no water seal). Right: a U-trap (PP, Ø40),
// its seal 70 mm. The sewer's gas: soft green puffs moving up the pipes (the pipes clear in the cut), out of the drain — or stopped at
// the trap's water. Visual as puzzle 1's (the owner 2026-12-20: «работает визуал»): real models, clean colours, motion from frame 0.
export const series = { id: 'sink', DUR, stateAt, sound: SINK_SOUND, file: 'tiny-craftsman-razrez-sink.mp4' };
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);

export async function buildScene(ctx) {
  const { scene, renderer } = ctx;
  for (const o of ctx.outdoor) o.visible = false;
  for (const l of [ctx.winGlow, ctx.snowUp, ctx.lamp, ctx.shade, ctx.sky]) l.visible = false;
  scene.environment = scene.userData.env; scene.environmentIntensity = 0.55;
  scene.background = new THREE.Color(0x2b2a28); scene.fog = null;
  ctx.bounce.intensity = 0.55; ctx.bounce.color.set(0xfff6ea); ctx.bounce.groundColor.set(0x6d655c);
  const key = new THREE.DirectionalLight(0xfff3e4, 2.3); key.position.set(-1.6, 3.2, 2.6); key.target.position.set(0.2, 0.5, -0.1);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -0.6, near: 0.5, far: 8 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.01; key.shadow.radius = 6; scene.add(key, key.target);
  const root = new THREE.Group(); scene.add(root);
  let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ---- the room: tiles 300 × 600 on the wall (white, grey grout), 600 × 600 on the floor (warm grey); the cut's edges dark
  const tiles = (w, h, tw, th, base, grout, vary) => { const c = document.createElement('canvas'), k = 512 / Math.max(w, h); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d');
    x.fillStyle = grout; x.fillRect(0, 0, c.width, c.height);
    for (let j = 0; j * th < h; j++) for (let i = 0; i * tw < w + tw; i++) { const off = (j % 2) * 0.5 * tw * (th < tw ? 1 : 0), x0 = (i * tw - off) * k, y0 = c.height - (j + 1) * th * k, g = 0.0013 * k;
      const l = vary * (rnd() - 0.5); x.fillStyle = `hsl(${base[0]},${base[1]}%,${base[2] + l}%)`; x.fillRect(x0 + g, y0 + g, tw * k - 2 * g, th * k - 2 * g); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const WALL = { x0: -1.0, x1: 1.0, h: 1.95 };
  { const w = WALL.x1 - WALL.x0, m = new THREE.Mesh(new THREE.BoxGeometry(w, WALL.h, 0.12), [0, 0, 0, 0, 0, 0].map((_, i) => i === 4
      ? new THREE.MeshStandardMaterial({ map: tiles(w, WALL.h, 0.3, 0.6, [34, 28, 78], '#a39887', 3), roughness: 0.22, envMapIntensity: 0.8 })
      : new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 })));
    m.position.set((WALL.x0 + WALL.x1) / 2, WALL.h / 2, L.wallZ - 0.06); m.receiveShadow = true; root.add(m);
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.12, WALL.h, 1.3), [0, 0, 0, 0, 0, 0].map((_, i) => i === 1
      ? new THREE.MeshStandardMaterial({ map: tiles(1.3, WALL.h, 0.3, 0.6, [34, 28, 75], '#a39887', 3), roughness: 0.22 })
      : new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 })));
    side.position.set(WALL.x1 + 0.06, WALL.h / 2, L.wallZ - 0.12 + 0.65); side.receiveShadow = true; root.add(side);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.2, 1.3), [0, 0, 0, 0, 0, 0].map((_, i) => i === 2
      ? new THREE.MeshStandardMaterial({ map: tiles(w + 0.12, 1.3, 0.6, 0.6, [25, 10, 42], '#6f675d', 5), roughness: 0.35 })
      : new THREE.MeshStandardMaterial({ color: 0x4a4540, roughness: 0.95 })));
    fl.geometry.attributes.uv.needsUpdate = true; fl.position.set((WALL.x0 + WALL.x1) / 2 + 0.06, -0.1, L.wallZ - 0.12 + 0.65); fl.receiveShadow = true; root.add(fl); }

  // ---- the sink: its ceramic white (the model's was cream). Its pedestal (the model: a closed shell) — open at the back as a real one
  // (a slot 140 mm, the trap's outlet goes through it); in the x-ray its front-right half cut away square to the trap's plane, the cut's
  // edge a white band (the earthenware 9 mm), the inside darker
  const P = L.ped, cut = { value: 0.4 };
  const sink = await load('assets/models/razrez/sink.glb');
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xf3f1ec, roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  ceramic.onBeforeCompile = (sh) => { sh.uniforms.uCut = cut;
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uCut; varying vec3 vW;\n' + sh.fragmentShader.replace('void main() {', `void main() {
      float dc = ((vW.x - ${P.x.toFixed(3)}) + (vW.z - (${P.z.toFixed(3)}))) * 0.7071 - uCut;
      if (vW.y < ${P.top.toFixed(3)} && (dc > 0.0 || (vW.z < ${P.slotZ.toFixed(3)} && abs(vW.x) < ${P.slotX.toFixed(3)}))) discard;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (!gl_FrontFacing) gl_FragColor.rgb *= (vW.y < ${P.top.toFixed(3)} && dc > -0.009) ? 0.95 : 0.42;`); };
  let spout = null;
  sink.traverse((m) => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true;
    if (/metal/i.test(m.material.name)) { m.material = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, metalness: 1, roughness: 0.12 }); } else m.material = ceramic; });
  root.add(sink); sink.updateMatrixWorld(true);
  // (the spout's mouth: the lowest points of the front of the metal part that stands highest — the mixer)
  { let best = null, top = -1; sink.traverse((m) => { if (m.isMesh && m.material !== ceramic) { const b = new THREE.Box3().setFromObject(m); if (b.max.y > top) { top = b.max.y; best = m; } } });
    const a = best.geometry.attributes.position, v = new THREE.Vector3(), pts = []; let lo = Infinity;
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(best.matrixWorld); pts.push(v.clone()); }
    const cz = new THREE.Box3().setFromObject(best).getCenter(V(0, 0)).z, front = pts.filter((q) => q.z > cz); for (const q of front) lo = Math.min(lo, q.y);
    const ring = front.filter((q) => q.y < lo + 0.004); spout = ring.reduce((s, q) => s.add(q), V(0, 0)).multiplyScalar(1 / ring.length); }

  // ---- the drain line (the realist 2026-12-20): the riser Ø110 with its tee 110×50 (body Ø114 × 0,2, socket Ø125 × 0,08 on top), the
  // branch Ø50 along the wall falling 3 % into the tee's side socket Ø58, at its far end an 87° elbow with its socket Ø58 to the room and
  // a black rubber cuff 50×40 in it; steel clamps (band 25 mm, rubber, an M8 stud into the wall). Clear in the x-ray.
  const pipeMats = [];
  // (the owner 2026-12-20: the pipes were see-through and ran into the wall — now solid; in the x-ray each is cut open: the half toward
  // the camera gone (its front faces), the inside of the far half seen, darker — the gas inside it)
  const xr = { value: 0 };
  const mark = (txt) => { const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '80,85,90'},${0.04 + 0.05 * rnd()})`; x.fillRect(0, 64 * rnd(), 1024, 1 + 2 * rnd()); }
    if (txt) { x.font = 'bold 26px Arial, sans-serif'; x.fillStyle = 'rgba(25,30,40,.85)'; x.textBaseline = 'middle'; x.fillText(txt, 20, 32); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const pvc = (col = 0x7d858c, txt = null, len = 1) => { const map = txt ? mark(txt) : null; if (map) { map.rotation = Math.PI / 2; map.repeat.set(1, Math.max(0.3, len / 0.9)); }
    const m = new THREE.MeshStandardMaterial({ color: col, map, roughness: 0.38, transparent: true, side: THREE.DoubleSide }); m.forceSinglePass = true;   // (transparent + double-sided draws in two passes, the back pass with its faces flipped — gl_FrontFacing would cut the far half too)
    m.onBeforeCompile = (sh) => { sh.uniforms.uX = xr; sh.fragmentShader = 'uniform float uX;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (uX > 0.5 && gl_FrontFacing) discard;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n if (!gl_FrontFacing) gl_FragColor.rgb *= 0.62;'); };
    pipeMats.push(m); return m; };
  const tube = (a, b, r, mat, open = true, parent = root) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 28, 1, open), mat);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1), d.normalize()); m.castShadow = true; m.renderOrder = 4; parent.add(m); return m; };
  const R = L.riser, S0 = L.sock, ty = L.tee.y, bz = L.br.z, ex = S0.x + 0.05;
  const sockY = (x) => S0.y - 0.03 * (x - ex);                                 // (the branch's axis: 3 % down toward the riser)
  tube(V(R.x, -0.2, R.z), V(R.x, WALL.h, R.z), R.r, pvc(0x7d858c, 'PVC-U  Ø110×3,2  EN 1329  ▸▸  12/2026  ▸▸', WALL.h + 0.2));
  tube(V(R.x, ty - 0.1, R.z), V(R.x, ty + 0.1, R.z), R.r + 0.002, pvc(0x7f878e), false);
  tube(V(R.x, ty + 0.1, R.z), V(R.x, ty + 0.18, R.z), 0.0625, pvc(0x7f878e));
  tube(V(R.x - 0.115, ty, bz), V(R.x - R.r + 0.004, ty, bz), 0.029, pvc(0x7f878e));                    // (the tee's side socket)
  { const rub = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.75 });
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.0262, 0.0028, 10, 32), rub); r1.rotation.y = Math.PI / 2; r1.position.set(R.x - 0.115, ty, bz); root.add(r1);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.0575, 0.004, 10, 40), rub); r2.rotation.x = Math.PI / 2; r2.position.set(R.x, ty + 0.18, R.z); root.add(r2); }
  tube(V(ex, S0.y, bz), V(R.x - 0.11, ty, bz), L.br.r, pvc(0x7d858c, 'PP  Ø50×1,8  EN 1451  ▸▸', R.x - 0.11 - ex));                                           // (the branch)
  const elbowPts = []; for (let k = 0; k <= 12; k++) { const a = Math.PI / 2 * k / 12; elbowPts.push(V(ex - 0.05 * Math.sin(a), S0.y, bz + 0.05 - 0.05 * Math.cos(a))); }
  const elbow = new THREE.CatmullRomCurve3(elbowPts);
  { const m = new THREE.Mesh(new THREE.TubeGeometry(elbow, 24, L.br.r, 24, false), pvc(0x7f878e)); m.renderOrder = 4; m.castShadow = true; root.add(m); }
  tube(V(S0.x, S0.y, bz + 0.05), V(S0.x, S0.y, S0.mouth), 0.029, pvc(0x7f878e));                         // (its socket, to the room)
  { const cuff = new THREE.Mesh(new THREE.RingGeometry(0.0205, 0.029, 32), new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.7, side: THREE.DoubleSide }));
    cuff.position.set(S0.x, S0.y, S0.mouth + 0.001); root.add(cuff); tube(V(S0.x, S0.y, S0.mouth - 0.002), V(S0.x, S0.y, S0.mouth + 0.006), 0.0292, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 }), false); }
  const steel = new THREE.MeshStandardMaterial({ color: 0xa8adb2, metalness: 0.8, roughness: 0.35 });
  for (const [c, r, y] of [[V(R.x, 0, R.z), R.r + 0.004, ty - 0.17], [V(0.2, 0, bz), L.br.r + 0.004, sockY(0.2)]]) {
    tube(V(c.x, y - 0.0125, c.z), V(c.x, y + 0.0125, c.z), r, steel, true); if (c.x === 0.2) root.children[root.children.length - 1].rotation.set(0, 0, Math.PI / 2);
    tube(V(c.x, y, c.z - r), V(c.x, y, L.wallZ), 0.004, steel, false); }
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe2e5, metalness: 1, roughness: 0.15 });
  tube(V(0, L.drain.y - 0.005, 0), V(0, L.tail, 0), 0.016, chrome, false);

  // ---- the corrugated hose (the wrong way): white PP Ø40, ribs every 8 mm (3 mm deep), its nut 1¼″ on the tail, its last 70 mm smooth
  // into the cuff; falling all the way from the tail to the socket — no loop, no seal; inside the pedestal, out through its slot
  const TR = L.trap;
  const hosePath = new THREE.CatmullRomCurve3([V(0, L.tail, 0), V(0, 0.52, 0), V(0.012, 0.495, -0.012), V(0.035, 0.476, -0.04), V(S0.x, 0.46, -0.07), V(S0.x, 0.452, -0.095), V(S0.x, S0.y + 0.0012, -0.13), V(S0.x, S0.y, S0.end)], false, 'centripetal', 0.4);
  const hose = new THREE.Group(); root.add(hose);
  { const g = new THREE.TubeGeometry(hosePath, 220, 0.02, 20, false), p = g.attributes.position, uv = g.attributes.uv, c = new THREE.Vector3(), q = new THREE.Vector3(), len = hosePath.getLength();
    for (let i = 0; i < p.count; i++) { const u = uv.getX(i), sm = (1 - u) * len > 0.07 ? 1 : 0; hosePath.getPointAt(u, c); q.fromBufferAttribute(p, i).sub(c); q.multiplyScalar(1 + 0.075 * sm * Math.sin(u * len * 2 * Math.PI / 0.008)); q.add(c); p.setXYZ(i, q.x, q.y, q.z); }
    g.computeVertexNormals(); const hm = pvc(0xc9cbc6), m = new THREE.Mesh(g, hm); m.castShadow = true; m.renderOrder = 4; hose.add(m);
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.0264, 0.0264, 0.022, 28), hm); nut.position.set(0, L.tail - 0.01, 0); hose.add(nut); }

  // ---- the U-trap (the right way): white PP Ø40 — down from the tail, the U (legs 64 mm apart, at 45° to the wall), up, an elbow, back
  // 2 % down through the slot into the cuff; its seal 70 mm (weir − dip)
  const D = V(...TR.d), UP = V(0, 1), C = D.clone().multiplyScalar(TR.UR).setY(TR.yu), OUT = V(TR.out[0], TR.yu, TR.out[1]);
  const uArc = []; for (let k = 0; k <= 16; k++) { const a = Math.PI + Math.PI * k / 16; uArc.push(C.clone().addScaledVector(D, TR.UR * Math.cos(a)).addScaledVector(UP, TR.UR * Math.sin(a))); }
  const legTop = V(OUT.x, TR.ya - 0.03, OUT.z), elb = []; for (let k = 1; k <= 6; k++) { const a = Math.PI / 2 * k / 6; elb.push(V(OUT.x, TR.ya - 0.03 + 0.03 * Math.sin(a), OUT.z - 0.03 + 0.03 * Math.cos(a))); }
  const trapPts = [V(0, L.tail, 0), V(0, TR.yu + 0.02, 0), ...uArc, V(OUT.x, TR.yu + 0.02, OUT.z), legTop, ...elb, V(S0.x, TR.ya - 0.001, -0.1), V(S0.x, TR.ya - 0.002, S0.end)];
  const trapPath = new THREE.CatmullRomCurve3(trapPts, false, 'centripetal', 0.2);
  const trapG = new THREE.Group(); root.add(trapG); const trapMat = pvc(0xe9e9e4);
  { const m = new THREE.Mesh(new THREE.TubeGeometry(trapPath, 260, TR.r, 24, false), trapMat); m.castShadow = true; m.renderOrder = 4; trapG.add(m);
    for (const p of [V(0, L.tail - 0.01, 0), V(0, TR.yu + 0.03, 0), V(OUT.x, TR.yu + 0.03, OUT.z)]) { const n = new THREE.Mesh(new THREE.CylinderGeometry(0.0264, 0.0264, 0.022, 28), trapMat); n.position.copy(p); trapG.add(n); } }
  // (its water: the U below the level — the legs and the bend, clipped at the level; flat tops in both legs)
  const level = { value: 0 };
  const water = new THREE.MeshPhysicalMaterial({ color: 0x2b8fe0, roughness: 0.08, transparent: true, opacity: 0.92 });
  water.onBeforeCompile = (sh) => { sh.uniforms.uLevel = level;
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uLevel; varying vec3 vW;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (vW.y > uLevel) discard;'); };
  const wPath = new THREE.CatmullRomCurve3([V(0, TR.weir + 0.01, 0), V(0, TR.yu + 0.02, 0), ...uArc, V(OUT.x, TR.yu + 0.02, OUT.z), V(OUT.x, TR.weir + 0.01, OUT.z)], false, 'centripetal', 0.2);
  const wMesh = new THREE.Mesh(new THREE.TubeGeometry(wPath, 120, TR.ri * 0.97, 20, false), water); wMesh.renderOrder = 3; trapG.add(wMesh);
  const tops = [V(0, 0, 0), OUT].map((p) => { const d = new THREE.Mesh(new THREE.CircleGeometry(TR.ri * 0.97, 24), new THREE.MeshPhysicalMaterial({ color: 0x5fb0ee, roughness: 0.05, transparent: true, opacity: 0.95 })); d.rotation.x = -Math.PI / 2; d.position.set(p.x, 0, p.z); d.renderOrder = 3; trapG.add(d); return d; });
  // (the mixer's stream Ø18 through its aerator — whitish; down the tail into the trap; once the U is full the overflow runs as a rill
  // along the outlet's invert, the branch's, and a film down the riser's wall 0,3 m)
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 16, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xe8f3fb, roughness: 0.2, transparent: true, opacity: 0.8 })); root.add(stream);
  const fall = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 14, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x3d9be6, transparent: true, opacity: 0.8 })); fall.renderOrder = 3; root.add(fall);
  const inv = (y, r) => y - r + 0.005;
  const rillPath = new THREE.CatmullRomCurve3([V(S0.x, inv(TR.ya, TR.ri), -0.08), V(S0.x, inv(S0.y, TR.ri), S0.end), ...elbowPts.slice().reverse().map((p) => V(p.x, inv(p.y, 0.023), p.z)),
    V(R.x - 0.11, inv(ty, 0.023), bz), V(R.x - R.r + 0.004, inv(ty, 0.023), bz), V(R.x - 0.045, ty - 0.03, bz), V(R.x - 0.047, ty - 0.33, bz)], false, 'centripetal', 0.3);
  const rill = new THREE.Mesh(new THREE.TubeGeometry(rillPath, 120, 0.005, 10, false), new THREE.MeshPhysicalMaterial({ color: 0x3d9be6, transparent: true, opacity: 0.85 })); rill.renderOrder = 3; root.add(rill);
  // (the ghost of the trap about to be put on: green, see-through — as the game shows a thing to be placed)
  const ghost = new THREE.Mesh(new THREE.TubeGeometry(trapPath, 200, TR.r * 1.04, 16, false), new THREE.MeshBasicMaterial({ color: 0x5fd37a, transparent: true, opacity: 0, depthWrite: false })); ghost.renderOrder = 8; root.add(ghost);

  // ---- the gas (the realist 2026-12-20): soft green puffs, never wider than the pipe they are in. In the riser all the film — most of it
  // on up to the roof vent, some into the branch, along it to the wall outlet; then up the hose and out of the drain (no seal); with the
  // hose off — a puff out of the open socket; with the trap on but dry — through it and out (thinner); once the water closes the dip —
  // stopped at the water in the outlet leg; what had passed thins out of the room in 0,8 s
  const N = 560, NR = Math.round(N * 0.4), gp = new Float32Array(N * 3), ga = new Float32Array(N), gs = new Float32Array(N), seeds = Array.from({ length: N }, () => [rnd(), rnd(), rnd(), rnd()]);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('alpha', new THREE.BufferAttribute(ga, 1)); gg.setAttribute('size', new THREE.BufferAttribute(gs, 1));
  const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const gasMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: puffTex }, uScale: { value: 1 }, uCol: { value: new THREE.Color(0x86c440) } },
    vertexShader: 'attribute float alpha; attribute float size; varying float vA; uniform float uScale; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; uniform vec3 uCol; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(uCol, t.a * vA); }' });
  const gas = new THREE.Points(gg, gasMat); gas.frustumCulled = false; gas.renderOrder = 6; root.add(gas);
  // (each way as points along it with the inner radius of the pipe there; walked by arc length)
  const mkWay = (parts) => { const pts = [], rad = []; for (const [ps, r] of parts) for (const p of ps) { if (pts.length && pts[pts.length - 1].distanceTo(p) < 1e-4) continue; pts.push(p); rad.push(r); }
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1])); return { pts, rad, cum, len: cum[cum.length - 1] }; };
  const at = (w, s, out) => { s = Math.max(0, Math.min(w.len - 1e-6, s)); let i = 1; while (w.cum[i] < s) i++; const k = (s - w.cum[i - 1]) / (w.cum[i] - w.cum[i - 1]);
    out.p.copy(w.pts[i - 1]).lerp(w.pts[i], k); out.d.copy(w.pts[i]).sub(w.pts[i - 1]).normalize(); out.r = w.rad[i - 1] + (w.rad[i] - w.rad[i - 1]) * k; return out; };
  const sub = (c, n) => c.getSpacedPoints(n);
  const RI = 0.051, BI = 0.023;
  const wayUp = mkWay([[[V(R.x, -0.25, R.z), V(R.x, 2.1, R.z)], RI]]);
  const common = mkWay([[[V(R.x, -0.25, R.z), V(R.x, ty, R.z)], RI], [[V(R.x - 0.06, ty, bz), V(R.x - 0.11, ty, bz), V(ex, S0.y, bz)], BI], [sub(elbow, 12), BI], [[V(S0.x, S0.y, S0.mouth), V(S0.x, S0.y, S0.end)], TR.ri]]);
    const outRoom = [V(0, L.drain.y + 0.01, 0), V(0, L.drain.y + 0.12, 0), V(0, 1.05, 0.05), V(0.05, 1.45, 0.1)];
  const contHose = mkWay([[sub(hosePath, 60).reverse(), TR.ri], [outRoom, TR.ri]]);
  const contTrap = mkWay([[sub(trapPath, 120).reverse(), TR.ri], [outRoom, TR.ri]]);
  const contOpen = mkWay([[[V(S0.x, S0.y, S0.end), V(S0.x, S0.y, S0.mouth), V(S0.x + 0.02, S0.y + 0.08, -0.06)], TR.ri]]);
  const endHose = contHose.cum[60], endTrap = contTrap.cum[120];   // (where each reaches the drain: beyond it — the room)
  const LT = common.len + Math.max(contHose.len, contTrap.len), vG = 0.16;
  const o = { p: new THREE.Vector3(), d: new THREE.Vector3(), r: 0 }, n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
  const place = (w, s, size, c, d) => { at(w, s, o); n1.set(0, 1, 0).cross(o.d); if (n1.lengthSq() < 0.01) n1.set(1, 0, 0); n1.normalize(); n2.copy(o.d).cross(n1).normalize();
    const r = Math.max(0, o.r - size / 2) * Math.sqrt(d), a = c * 40; return o.p.addScaledVector(n1, Math.cos(a) * r).addScaledVector(n2, Math.sin(a) * r); };
  const sizeIn = (r) => Math.min(0.85 * 2 * r, 0.06) * 0.8;
  let stopS = 0;
  function setGas(S, t) {
    gasMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(ctx.camera.fov * Math.PI / 360));
    // (the seal's stop: on way B, the first point down the outlet leg under the water's top + 12 mm)
    { const lv = S.level + 0.012; stopS = endTrap; for (let i = 1; i < contTrap.pts.length; i++) { const p = contTrap.pts[i]; if (Math.abs(p.x - TR.out[0]) < 0.004 && Math.abs(p.z - TR.out[1]) < 0.004 && p.y < lv) { stopS = contTrap.cum[i]; break; } } }
    for (let i = 0; i < N; i++) { const [a, b, c, d] = seeds[i]; let alpha = 0, size = 0.02, p;
      if (i < NR) { const s = ((a + t * vG * (0.8 + 0.4 * c) / wayUp.len) % 1) * wayUp.len; size = sizeIn(RI) * (0.7 + 0.3 * b); p = place(wayUp, s, size, c, d); alpha = 0.45 * Math.min(1, s / 0.1); }
      else { const v = vG * (0.85 + 0.3 * c), u = a * LT + v * t, s = u % LT;
        if (s <= common.len) { at(common, s, o); size = sizeIn(o.r) * (0.75 + 0.25 * b); p = place(common, s, size, c, d); alpha = 0.5 * Math.min(1, s / 0.1); }
        else { const e = s - common.len;
          if (S.hoseOn || (t < T0.hoseOut[0] + 0.8 && e > endHose)) { // the hose (or the room's cloud fading after it is off)
            const room = e > endHose ? Math.min(1, (e - endHose) / 0.45) : 0; size = room ? 0.024 + 0.05 * room : sizeIn(TR.ri); p = place(contHose, e, room ? 0.0 : size, c, d);
            if (room) { p.x += (b - 0.5) * 0.25 * room; p.z += (d - 0.5) * 0.18 * room; }
            alpha = (0.5 - 0.3 * room) * (room && i % 2 ? 0 : 1) * (e > contHose.len - 0.1 ? (contHose.len - e) / 0.1 : 1) * (S.hoseOn ? 1 : 1 - Math.min(1, (t - T0.hoseOut[0]) / 0.8)); }
          else if (!S.trapOn) { if (e < contOpen.len) { size = sizeIn(TR.ri) * (1 + 2 * e / contOpen.len); p = place(contOpen, e, size, c, d); alpha = 0.4 * (1 - e / contOpen.len); } }
          else { const sT = (u - v * (t - S.sealT)) % LT - common.len, sameCycle = Math.floor(u / LT) === Math.floor((u - v * (t - S.sealT)) / LT);
            const passed = S.sealed && sameCycle && sT > stopS, live = !S.sealed || passed || e < stopS, ee = S.sealed && !passed ? Math.min(e, stopS) : e;
            if (e < contTrap.len) { const room = ee > endTrap ? Math.min(1, (ee - endTrap) / 0.45) : 0; size = room ? 0.024 + 0.05 * room : sizeIn(TR.ri); p = place(contTrap, ee, room ? 0 : size, c, d);
              if (room) { p.x += (b - 0.5) * 0.25 * room; p.z += (d - 0.5) * 0.18 * room; }
              const pile = S.sealed && !passed && e >= stopS; if (pile) { p.y += Math.sin(t * 6 + d * 30) * 0.003; }
              alpha = 0.5 * (room && i % 2 ? 0 : 1) * (S.sealed ? (passed ? 0.5 * (1 - Math.min(1, (t - S.sealT) / 0.8)) : 1) : 0.5) * (live || pile ? 1 : 0) * (e > contTrap.len - 0.1 ? (contTrap.len - e) / 0.1 : 1); } } } }
      if (p) gp.set([p.x, p.y, p.z], 3 * i); ga[i] = alpha; gs[i] = size; }
    gg.attributes.position.needsUpdate = gg.attributes.alpha.needsUpdate = gg.attributes.size.needsUpdate = true;
  }

  // ---- over the picture (our font, English): the question, «?», NO WATER SEAL (red) / WATER SEAL 70 mm (green), ✓
  await Promise.all([['TC Caption Heavy', 'Heavy'], ['TC Caption Bold', 'Bold']].map(([fam, w]) => new FontFace(fam, `url(assets/fonts/TinyCraftsmanCaption-${w}.ttf)`).load().then((f) => document.fonts.add(f))));
  const v3 = new THREE.Vector3(), scr = (p, W, H) => { v3.copy(p).project(ctx.camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; };
  const FH = '"TC Caption Heavy"', FB = '"TC Caption Bold"';
  const tile = (c, s, col, x, y, fs) => { c.font = `${fs}px ${FH}`; const tw = c.measureText(s).width, px = 0.3 * fs, py = 0.2 * fs, w = tw + 2 * px, h = fs * 0.82 + 2 * py, x0 = x - w / 2, y0 = y - h / 2, k = 0.2 * h;
    c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = fs * 0.15; c.shadowOffsetY = fs * 0.04; c.fillStyle = col; c.beginPath();
    c.moveTo(x0 + k, y0); c.lineTo(x0 + w - k, y0); c.lineTo(x0 + w, y0 + k); c.lineTo(x0 + w, y0 + h - k); c.lineTo(x0 + w - k, y0 + h); c.lineTo(x0 + k, y0 + h); c.lineTo(x0, y0 + h - k); c.lineTo(x0, y0 + k); c.closePath(); c.fill(); c.restore();
    c.fillStyle = '#16161a'; c.fillText(s, x, y + fs * 0.04); };
  const callout = (c, W, H, u, at, title, sub, col, a, side = 1) => { const [px, py] = scr(at, W, H), tx = side > 0 ? W * 0.06 : W * 0.94, ty = Math.max(H * 0.2, py - H * 0.13);
    c.save(); c.globalAlpha = a; c.textAlign = side > 0 ? 'left' : 'right'; c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 1.2 * u;
    c.font = `${8.4 * u}px ${FH}`; c.lineWidth = 1.1 * u; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(title, tx, ty); c.fillStyle = col; c.fillText(title, tx, ty); const w1 = c.measureText(title).width;
    let w = w1; if (sub) { c.font = `${4.8 * u}px ${FB}`; c.fillStyle = '#fff'; c.fillText(sub, tx, ty + 7.0 * u); w = Math.max(w, c.measureText(sub).width); }
    const ex = side > 0 ? tx + Math.min(w, W * 0.6) * 0.5 : tx - Math.min(w, W * 0.6) * 0.5, ey = ty + (sub ? 8.6 : 3) * u;
    c.strokeStyle = '#fff'; c.lineWidth = 0.45 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(ex, ey); c.lineTo(px, py); c.stroke();
    c.fillStyle = col; c.beginPath(); c.arc(px, py, 1.3 * u, 0, Math.PI * 2); c.fill(); c.restore(); };
  const labels = { draw(c, W, H, Lb = {}) {
    const u = W / 100; c.save();
    { const g = c.createRadialGradient(W / 2, H * 0.48, H * 0.3, W / 2, H * 0.48, H * 0.72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,8,4,.4)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    if (Lb.cap > 0.01) { const fs = 9.0 * u; c.globalAlpha = Lb.cap; tile(c, 'WHY DOES', '#fafaf8', W / 2, H * 0.15, fs); tile(c, 'MY SINK SMELL?', '#ffb048', W / 2, H * 0.15 + fs * 1.32, fs); }
    if (Lb.q > 0.01) { const bl = 0.65 + 0.35 * Math.cos(Lb.blink * Math.PI * 2 * 1.1), [x, y] = [0.72 * W, 0.32 * H]; c.globalAlpha = Lb.q * bl;
      c.font = `${22 * u}px ${FH}`; c.lineWidth = 3.4 * u; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText('?', x, y); c.fillStyle = '#ffd23c'; c.fillText('?', x, y); }
    if (Lb.noseal > 0.01) callout(c, W, H, u, V(0.03, 0.478, -0.035), 'NO WATER SEAL', 'the sewer comes straight in', '#ff5a4a', Lb.noseal);
    if (Lb.seal > 0.01) callout(c, W, H, u, V(TR.out[0], curLevel, TR.out[1]), 'WATER SEAL', '70 mm of water stops the gas', '#5fd37a', Lb.seal, 1);
    if (Lb.win > 0.01) { const pop = 0.6 + 0.4 * Math.min(1, Lb.win) + 0.15 * Math.sin(Math.min(1, Lb.win) * Math.PI), [x, y] = [W * 0.5, H * 0.76], r = 8.5 * u * pop;
      c.globalAlpha = Math.min(1, Lb.win); c.fillStyle = '#2fc456'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1.8 * u * pop; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - r * 0.45, y + r * 0.02); c.lineTo(x - r * 0.1, y + r * 0.36); c.lineTo(x + r * 0.48, y - r * 0.32); c.stroke(); }
    c.restore(); } };

  // ---- clashes (the owner's rule; the realist 2026-12-20): the hose and the trap inside the pedestal's hollow (R 0,075 round its axis) or
  // in its back slot, off the wall; coaxial with the socket at their ends; printed as an error — seen in razrez-video.mjs's output
  for (const [n, path] of [['hose', hosePath], ['trap', trapPath]]) { for (let i = 0; i <= 60; i++) { const p = path.getPointAt(i / 60);
      const inPed = Math.hypot(p.x - P.x, p.z - P.z) + TR.r <= P.r + 0.001, inSlot = p.z < P.slotZ && Math.abs(p.x) + TR.r <= P.slotX + 0.001;
      if (p.y < P.top && !inPed && !inSlot) console.error(`clash: ${n} through the pedestal at`, p.toArray().map((v) => v.toFixed(3)).join(' '));
      if (p.z - TR.r < L.wallZ) console.error(`clash: ${n} into the wall at`, p.toArray().map((v) => v.toFixed(3)).join(' ')); }
    const e = path.getPointAt(1), tg = path.getTangentAt(1); if (Math.acos(Math.min(1, -tg.z)) > 3 * Math.PI / 180 || Math.hypot(e.x - S0.x, e.y - S0.y) > 0.002) console.error(`clash: ${n} not coaxial with the socket`, tg.toArray(), e.toArray());
    let prev = Infinity; for (let i = 30; i <= 60; i++) { const y = path.getPointAt(i / 60).y; if (n === 'hose' && y > prev + 1e-4) console.error('clash: the hose rises at', i); prev = y; } }

  let curLevel = 0;
  function apply(S, t) {
    cut.value = 0.33 - 0.36 * S.xray; curLevel = S.level;
    xr.value = S.xray; for (const m of pipeMats) m.opacity = 1;
    hose.visible = S.hose > 0.001; hose.position.set(0, S.hoseOff[1], S.hoseOff[0] + S.hoseOff[2]); hose.children.forEach((m) => { m.material.opacity = S.hose; m.material.depthWrite = S.hose > 0.99; });
    trapG.visible = S.trap > 0; trapG.position.set(...S.trapOff);
    ghost.material.opacity = 0.45 * S.ghost * (0.75 + 0.25 * Math.sin(t * 12));
    level.value = S.trapOn ? S.level : -1; for (const d of tops) { d.position.y = S.level; d.visible = S.trapOn && S.level > TR.yu + 0.005; }
    const on = S.tap > 0; stream.visible = fall.visible = on; rill.visible = S.full > 0;
    if (on && spout) { const y1 = L.drain.y + 0.01, h = spout.y - y1; stream.scale.set(1, h, 1); stream.position.set(spout.x, y1 + h / 2, spout.z);
      const h2 = L.tail - Math.max(S.level, TR.yu); fall.scale.set(1, Math.max(0.01, h2), 1); fall.position.set(0, L.tail - h2 / 2, 0); fall.visible = t > T0.fill0 - 0.1; }
    setGas(S, t);
  }
  return { apply, labels, envMats: [], expose: { L, levelNow: () => curLevel, gas } };
}
