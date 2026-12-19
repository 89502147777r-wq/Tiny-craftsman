import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { stateAt, DUR, P, levelsAt, realAt, SPEED, T_FULL } from './film.js';
import { PUZZLE1_SOUND } from './sound.js';
import { waterSurface, waterJet } from '../water.js';

// Puzzle 1 — the draft (plain shapes; the models after the owner picks them). The layout (m; x across the screen, y up):
// A at x 0 on a scaffold (floor 1,15), L at x −1,25 on 5 pallets (floor 0,72, rim 1,60), R at x 1,0 on the ground; the tap over A.
export const series = { id: 'puzzle1', DUR, stateAt, sound: PUZZLE1_SOUND, file: 'tiny-craftsman-puzzle1.mp4' };
const R = 0.2925, XA = 0, XL = -1.25, XR = 1.0;
const NOZ = { x: 0.06, z: 0, y: 2.38, r0: 0.01, v0: 2.55 };                  // (the tap: 20 mm bore, 0,8 l/s)
// (out of A's side just over its floor (the owner 2026-12-19: seen leaving A, clear of the deck) → into L near its floor, 30°)
const PL = [new THREE.Vector3(XA - R + 0.01, P.TB + P.LOW, 0), new THREE.Vector3(XL + R - 0.01, P.TB + P.LOW - (2 * R - (XA - XL) + 0.02) * -Math.tan(Math.PI / 6), 0)];
const OUTY = P.TB + P.OUT + 0.025, ENDX = 0.85, ENDY = OUTY - (ENDX - (XA + R)) * Math.tan(Math.PI / 6);
const PR = [new THREE.Vector3(XA + R - 0.01, OUTY, 0), new THREE.Vector3(ENDX, ENDY, 0)];                          // (A's side → over R, 30°)
const OUTLET = { x: ENDX, z: 0, y: ENDY - 0.06 };

export async function buildScene(ctx) {
  const { scene, sky } = ctx;
  for (const o of ctx.outdoor) o.visible = false;
  for (const l of [ctx.winGlow, ctx.snowUp, ctx.lamp, ctx.shade, sky]) l.visible = false;
  scene.environment = scene.userData.env;
  scene.background = new THREE.Color(0xcfdbe6); scene.fog = new THREE.Fog(0xcfdbe6, 14, 45);
  const sun = new THREE.DirectionalLight(0xfff1de, 2.6); sun.position.set(-3, 6, 5); sun.target.position.set(-0.2, 0.8, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3.5, bottom: -2, near: 1, far: 18 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
  const root = new THREE.Group(); scene.add(root);
  const sunDir = sun.position.clone().sub(sun.target.position).normalize();
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ---- the ground and the site behind
  { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#b39a78'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const v = 120 + 90 * rnd(); x.fillStyle = `rgba(${v + 30},${v + 12},${v - 18},${0.25 + 0.4 * rnd()})`; const s = 1 + 3 * rnd() * rnd(); x.fillRect(512 * rnd(), 512 * rnd(), s, s); }
    const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(30, 30); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const g = new THREE.PlaneGeometry(80, 80); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.95 })); m.receiveShadow = true; root.add(m); }
  const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);
  for (const [f, x, z, ry] of [['brickpallet', -2.6, -3.5, 0.4], ['mixer', 2.4, -4.5, -0.7], ['skip', -0.4, -9, 0.15], ['bags', 1.9, -3.0, 0.9]]) {
    try { const m = await load(`assets/models/site/${f}.glb`); const sz = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
      if (sz.y > 8) m.scale.setScalar(1 / 10.4651);
      m.position.set(x, 0, z); m.rotation.y = ry; m.updateMatrixWorld(true); m.position.y -= new THREE.Box3().setFromObject(m).min.y;
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); root.add(m); } catch (e) { console.warn(f, e); }
  }
  const box = (w, h, d, x, y, z, m, parent = root) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  // what a pipe must not pass through (the owner 2026-12-19: the pipe went through the deck) — checked once built: an error printed
  const solids = [], solid = (o) => { solids.push(o); return o; };
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.8, roughness: 0.35 });
  const deck = new THREE.MeshStandardMaterial({ color: 0x8a7458, roughness: 0.85 });

  // ---- 5 euro pallets under L (800 across the screen, 1200 deep)
  { const wood = new THREE.MeshStandardMaterial({ color: 0xc9a77a, roughness: 0.85 }), wood2 = new THREE.MeshStandardMaterial({ color: 0xb9956a, roughness: 0.9 });
    for (let p = 0; p < 5; p++) { const y = p * 0.144;
      for (const x of [-0.35, 0, 0.35]) box(0.1, 0.022, 1.2, XL + x, y + 0.011, 0, wood2);
      for (const x of [-0.35, 0, 0.35]) for (const z of [-0.55, 0, 0.55]) box(0.1, 0.078, 0.145, XL + x, y + 0.061, z, wood);
      for (const z of [-0.55, 0, 0.55]) solid(box(0.8, 0.022, 0.1, XL, y + 0.111, z, wood2));
      for (let i = 0; i < 5; i++) solid(box(i % 2 ? 0.1 : 0.145, 0.022, 1.2, XL - 0.33 + i * 0.165, y + 0.133, 0, i % 2 ? wood2 : wood)); } }
  // ---- the scaffold under A: 4 posts Ø48, ledgers, a brace, a deck of boards
  { const top = P.TB - 0.004;
    // (as wide as the barrel across the screen — the pipes leave A clear of it; 1 m deep)
    for (const x of [-0.29, 0.29]) for (const z of [-0.45, 0.45]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, top - 0.04, 12), steel); c.position.set(XA + x, (top - 0.04) / 2, z); c.castShadow = true; root.add(c); }
    for (const y of [0.25, top - 0.06]) for (const z of [-0.45, 0.45]) solid(box(0.63, 0.048, 0.048, XA, y, z, steel));
    { const len = Math.hypot(0.58, top - 0.31), b = box(len, 0.04, 0.04, XA, (top - 0.06 + 0.25) / 2, 0.45, steel); b.rotation.z = Math.atan2(top - 0.31, 0.58); }
    for (let i = 0; i < 3; i++) solid(box(0.2, 0.04, 1.0, XA - 0.205 + i * 0.205, top - 0.02, 0, deck)); }

  // ---- the barrels: blue HDPE, open top; the back half opaque (its inside lighter), the front half fading to clear; hoops
  const blue = new THREE.MeshStandardMaterial({ color: 0x1f5fb8, roughness: 0.45 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x9cc2ea, roughness: 0.6, side: THREE.BackSide });
  const front = new THREE.MeshPhysicalMaterial({ color: 0x1f5fb8, roughness: 0.25, transparent: true, side: THREE.DoubleSide, clearcoat: 0.6 });
  const water = new THREE.MeshPhysicalMaterial({ color: 0x2f7c8c, roughness: 0.1, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const barrels = {};
  for (const [id, x, y0] of [['A', XA, P.TB], ['L', XL, P.LB], ['R', XR, P.RB]]) {
    const half = (r, a0, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, P.H, 48, 1, true, a0, Math.PI), mat); m.position.set(x, y0 + P.H / 2, 0); root.add(m); return m; };
    half(R, Math.PI / 2, blue).castShadow = true; half(R - 0.0015, Math.PI / 2, inner); half(R, -Math.PI / 2, front).renderOrder = 5;
    for (const k of [0.33, 0.66, 1]) for (const back of [0, 1]) { const g = new THREE.TorusGeometry(R, 0.008, 8, 40, Math.PI); g.rotateX(Math.PI / 2); if (back) g.rotateY(Math.PI);
      const m = new THREE.Mesh(g, back ? blue : front); m.position.set(x, y0 + P.H * k, 0); if (!back) m.renderOrder = 5; root.add(m); }
    { const f = new THREE.Mesh(new THREE.CircleGeometry(R, 40), blue); f.rotation.x = -Math.PI / 2; f.position.set(x, y0 - 0.002, 0); f.receiveShadow = true; root.add(f); }
    const body = new THREE.Mesh(new THREE.CylinderGeometry(P.ri - 0.001, P.ri - 0.001, 1, 48, 1, true), water); body.renderOrder = 2; root.add(body);
    const s = waterSurface(sunDir, P.ri); root.add(s.mesh);
    barrels[id] = { x, y0, body, s };
  }
  barrels.A.s.U.uImp.value.set(NOZ.x, NOZ.z); barrels.R.s.U.uImp.value.set(OUTLET.x, OUTLET.z); barrels.L.s.U.uImp.value.set(XL - 1, 0);

  // ---- the pipes: 50 mm PVC (clear in the cut: the water in them seen); the tap's pipe over A with a ball valve
  const pvc = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.4, transparent: true });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc8a24a, metalness: 0.9, roughness: 0.3 }), red = new THREE.MeshStandardMaterial({ color: 0xd2232a, roughness: 0.45 });
  const tube = (a, b, r, mat, ro = 0) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 20), mat);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; m.renderOrder = ro; root.add(m); return m; };
  tube(PL[0], PL[1], 0.025, pvc, 6); tube(PR[0], PR[1], 0.025, pvc, 6);
  { root.updateMatrixWorld(true); const bx = solids.map((o) => new THREE.Box3().setFromObject(o)), q = new THREE.Vector3();
    for (const [n, [a, b]] of [['A→L', PL], ['A→R', PR]]) for (let i = 0; i <= 40; i++) { q.lerpVectors(a, b, i / 40);
      const hit = bx.findIndex((x) => x.clone().expandByScalar(0.025).containsPoint(q)); if (hit >= 0) { console.error(`clash: pipe ${n} through a solid at`, q.toArray().map((v) => v.toFixed(3)).join(' ')); break; } } }
  tube(PR[1], new THREE.Vector3(ENDX, OUTLET.y, 0), 0.025, pvc, 6);
  const wPipe = new THREE.MeshPhysicalMaterial({ color: 0x3f93ab, roughness: 0.1, transparent: true, opacity: 0, depthWrite: false });
  const inL = tube(PL[0], PL[1], 0.021, wPipe, 5); inL.castShadow = false;
  // (in the side pipe the water runs along its bottom: a thin stream)
  const inR = tube(PR[0].clone().add(new THREE.Vector3(0, -0.014, 0)), PR[1].clone().add(new THREE.Vector3(0, -0.014, 0)), 0.01, wPipe, 5); inR.castShadow = false;
  const PY = 2.62;
  tube(new THREE.Vector3(-2.4, PY, 0), new THREE.Vector3(NOZ.x, PY, 0), 0.025, pvc);
  tube(new THREE.Vector3(NOZ.x, PY + 0.025, 0), new THREE.Vector3(NOZ.x, NOZ.y, 0), 0.025, pvc);
  solid(box(0.05, PY + 0.05, 0.05, -0.7, (PY + 0.05) / 2, -0.3, steel));
  const valve = new THREE.Group(); valve.position.set(NOZ.x, 2.47, 0); root.add(valve);
  valve.add(new THREE.Mesh(new THREE.SphereGeometry(0.042, 20, 12), brass));
  const lever = new THREE.Group(); lever.position.z = 0.07; valve.add(lever);
  { const l = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.006), red); l.position.x = 0.07; lever.add(l); }

  // ---- the jets: from the tap into A, from the side pipe into R
  const jetA = waterJet(sunDir, NOZ), jetR = waterJet(sunDir, { x: OUTLET.x, z: 0, r0: 0.016, v0: 0.6 }); root.add(jetA.mesh, jetR.mesh);

  // ---- what is drawn over the picture: «?» over L and R, the question, the speed, the level line through A and L, ✓ and ✗
  const v3 = new THREE.Vector3(), scr = (x, y, z, W, H) => { v3.set(x, y, z).project(ctx.camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; };
  const FONT = '-apple-system, "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif';
  const labels = { draw(c, W, H, L = {}) {
    const u = W / 100; c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const txt = (s, x, y, size, fill, a) => { c.globalAlpha = a; c.font = `900 ${size}px ${FONT}`; c.lineWidth = size * 0.14; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); };
    if (L.q > 0.01) { const bl = 0.55 + 0.45 * Math.cos(L.blink * Math.PI * 2 * 1.6);
      for (const b of [barrels.L, barrels.R]) { const [x, y] = scr(b.x, b.y0 + P.H * 0.5, 0.3, W, H); txt('?', x, y, 22 * u, '#ffd23c', L.q * bl); } }
    if (L.cap > 0.01) { txt('КАКАЯ НАПОЛНИТСЯ', W / 2, H * 0.1, 7.4 * u, '#ffffff', L.cap); txt('ПЕРВОЙ?', W / 2, H * 0.1 + 9 * u, 7.4 * u, '#ffffff', L.cap); }
    if (L.fast > 0.01) { c.textAlign = 'left'; txt(`▶▶ ×${SPEED}`, 6 * u, H * 0.08, 7 * u, '#ffffff', L.fast * 0.9); c.textAlign = 'center'; }
    if (L.line > 0.01) { const lv = levelsAt(T_FULL), y = P.TB + lv.dA; const [x0, y0] = scr(XL - R - 0.12, y, 0.3, W, H), [x1] = scr(XA + R + 0.12, y, 0.3, W, H);
      c.globalAlpha = L.line; c.strokeStyle = '#ff3b30'; c.lineWidth = 0.7 * u; c.setLineDash([2.2 * u, 1.4 * u]); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y0); c.stroke(); c.setLineDash([]); }
    if (L.win > 0.01) { const pop = 0.6 + 0.4 * L.win + 0.12 * Math.sin(Math.min(1, L.win) * Math.PI);
      for (const [b, s, col] of [[barrels.R, '✓', '#2fd05a'], [barrels.L, '✗', '#ff3b30']]) { const [x, y] = scr(b.x, b.y0 + P.H + 0.28, 0, W, H);
        c.globalAlpha = L.win; c.fillStyle = col; c.beginPath(); c.arc(x, y, 7.5 * u * pop, 0, Math.PI * 2); c.fill(); txt(s, x, y + 0.3 * u, 10 * u * pop, '#ffffff', L.win); } }
    c.restore(); } };

  function apply(S, t) {
    const tr = S.tr, lv = levelsAt(tr), cam = ctx.camera.position, on = tr > P.tapOn;
    lever.rotation.z = (Math.PI / 2) * S.valve;
    front.opacity = 1 - 0.93 * S.clear; front.depthWrite = S.clear < 0.05; pvc.opacity = 1 - 0.65 * S.clear; pvc.depthWrite = S.clear < 0.05;
    wPipe.opacity = 0.75 * S.clear * (lv.dL > 0.001 ? 1 : 0); inR.visible = lv.qR > 1e-5;
    // (a thin layer stays in A while the water runs on into L)
    const depth = { A: on && tr > P.tapOn + 0.5 ? Math.max(0.006, lv.dA) : lv.dA, L: lv.dL, R: lv.dR };
    for (const id of ['A', 'L', 'R']) { const b = barrels[id], d = depth[id];
      b.body.visible = b.s.mesh.visible = d > 0.002; b.body.scale.y = Math.max(0.001, d); b.body.position.set(b.x, b.y0 + d / 2, 0);
      b.s.mesh.position.set(b.x, b.y0 + d, 0); b.s.U.uT.value = tr; b.s.U.uCam.value.copy(cam); }
    barrels.A.s.U.uOn.value = on ? 1 : 0; barrels.L.s.U.uOn.value = 0; barrels.R.s.U.uOn.value = lv.qR > 1e-4 && lv.dR < P.H - 0.01 ? Math.min(1, lv.qR / 4e-4) : 0;
    // the jets (their head falls from the nozzle when the tap opens; the stream into R grows with the flow over A's side pipe)
    const dt = tr - P.tapOn, head = dt <= 0 ? NOZ.y : NOZ.y - (NOZ.v0 * dt + 4.905 * dt * dt);
    jetA.set(tr, cam, NOZ.y, Math.max(P.TB + depth.A, head)); jetA.mesh.visible &&= on;
    const fR = Math.min(1, lv.qR / P.Q); jetR.mesh.visible = fR > 0.02;
    if (jetR.mesh.visible) { jetR.set(tr, cam, OUTLET.y, P.RB + depth.R); jetR.mesh.scale.set(0.35 + 0.65 * Math.sqrt(fR), 1, 0.35 + 0.65 * Math.sqrt(fR)); jetR.mesh.position.set(OUTLET.x * (1 - (0.35 + 0.65 * Math.sqrt(fR))), 0, 0); }
  }
  return { apply, labels, envMats: [], expose: { levelsAt, realAt } };
}
