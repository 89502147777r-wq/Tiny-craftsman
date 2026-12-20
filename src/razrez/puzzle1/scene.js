import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { stateAt, DUR, P, PEND, levelsAt, realAt, T_FULL, TAPY as TAPY0 } from './film.js';
import { PUZZLE1_SOUND } from './sound.js';
import { waterSurface, waterJet } from '../water.js';

// Puzzle 1 with the models the owner picked (2026-12-19): the open barrel (BlackMike, lid removed), the bib cock (blenderboybd), the
// scanned euro pallet (spogna) — assets/models/puzzles, CREDITS.md. The pipes: grey PVC
// drawn here (a model gives nothing over a cylinder): printed marking, sockets at the joints, elbows. Captions — our font, English.
export const series = { id: 'puzzle1', DUR, stateAt, sound: PUZZLE1_SOUND, file: 'tiny-craftsman-puzzle1.mp4' };
const { XA, XL, XR } = P, RW = P.WALL, PR = P.PR;
const OUTY = P.TB + P.OUT + PR, ENDX = P.ENDX, ENDY = OUTY - (ENDX - (XA + RW)) * Math.tan(Math.PI / 6);
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const PIPE_L = [V(XA - RW + 0.01, P.TB + P.LOW), V(P.STUB, P.TB + P.LOW), V(XL + RW - 0.01, PEND)];       // (A → elbow → L, 30°)
const PIPE_R = [V(XA + RW - 0.01, OUTY), V(ENDX, ENDY), V(ENDX, ENDY - 0.05)];                             // (A → 30° → down into R)
const OUTLET = { x: ENDX, z: 0, y: ENDY - 0.05 };
const BGROT = 90 * Math.PI / 180;   // (the frame going up with its tower crane behind — found by a probe of 0/90/180°)

export async function buildScene(ctx) {
  const { scene, sky, renderer } = ctx;
  renderer.localClippingEnabled = true;
  for (const o of ctx.outdoor) o.visible = false;
  for (const l of [ctx.winGlow, ctx.snowUp, ctx.lamp, ctx.shade, sky]) l.visible = false;
  scene.environment = scene.userData.env;
  // (the background — the owner 2026-12-19: a building site going up (Portland, Poly Haven, CC0; not a yard in Russia), only softly out
  // of focus — the photo must read)
  { const bg = await new THREE.TextureLoader().loadAsync('assets/backdrops/360/portland_landing_pad_4k.jpg'); bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace;
    scene.background = bg; scene.backgroundBlurriness = 0.012; scene.backgroundIntensity = 0.95; scene.backgroundRotation.set(0, BGROT, 0); scene.fog = null; }
  const sun = new THREE.DirectionalLight(0xfff1de, 2.6); sun.position.set(-3, 6, 5); sun.target.position.set(-0.2, 0.8, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3.5, bottom: -2, near: 1, far: 18 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
  const root = new THREE.Group(); scene.add(root);
  const sunDir = sun.position.clone().sub(sun.target.position).normalize();
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);
  const shadows = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });

  // ---- the ground: the game's site sand (gravelly_sand, Poly Haven CC0 — CREDITS) — the owner 2026-12-19: the floor was a flat light
  // plane; a disc of 22 m, its edge fading into the photo's own ground at the horizon
  { const tl = new THREE.TextureLoader(), rep = (t, srgb) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 16); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const [dif, nor] = await Promise.all(['diff', 'nor_gl'].map((n) => tl.loadAsync(`assets/textures/gravelly_sand/${n}.jpg`)));
    const a = document.createElement('canvas'); a.width = a.height = 256; const ax = a.getContext('2d'), gr = ax.createRadialGradient(128, 128, 40, 128, 128, 128);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.6, '#fff'); gr.addColorStop(1, '#000'); ax.fillStyle = gr; ax.fillRect(0, 0, 256, 256);
    const g = new THREE.CircleGeometry(22, 72); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rep(dif, true), normalMap: rep(nor), normalScale: new THREE.Vector2(1.2, 1.2), color: 0xb4aa98,
      alphaMap: new THREE.CanvasTexture(a), transparent: true, depthWrite: false, roughness: 1 }));
    m.receiveShadow = true; m.renderOrder = -1; root.add(m); }
  for (const [f, x, z, ry] of [['brickpallet', -2.9, -3.8, 0.4], ['mixer', 2.6, -4.8, -0.7], ['bags', 2.0, -3.2, 0.9]]) {
    try { const m = await load(`assets/models/site/${f}.glb`); if (new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).y > 8) m.scale.setScalar(1 / 10.4651);
      m.position.set(x, 0, z); m.rotation.y = ry; m.updateMatrixWorld(true); m.position.y -= new THREE.Box3().setFromObject(m).min.y; shadows(m); root.add(m); } catch (e) { console.warn(f, e); }
  }

  // ---- the pallets (the scan: 1,2 × 0,8 × 0,129 m; 0,8 across the screen), stacked: 11 under A, 7 under L, 2 under R
  const solids = [];
  { const pal = await load('assets/models/puzzles/pallet.glb'), s = 1.2 / new THREE.Box3().setFromObject(pal).getSize(new THREE.Vector3()).x;
    pal.scale.setScalar(s); pal.rotation.y = Math.PI / 2; pal.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(pal), c = b.getCenter(new THREE.Vector3());
    for (const [x, n] of [[XA, P.nA], [XL, P.nL], [XR, P.nR]]) for (let i = 0; i < n; i++) { const p = pal.clone(); p.rotation.y = Math.PI / 2 + (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.04;
      p.position.set(x - c.x + (rnd() - 0.5) * 0.02, i * P.PAL - b.min.y, -c.z + (rnd() - 0.5) * 0.02); shadows(p); root.add(p);
      solids.push(new THREE.Box3(V(x - 0.41, i * P.PAL, -0.6), V(x + 0.41, (i + 1) * P.PAL, 0.6))); } }

  // ---- the barrels: Ø 0,58 × 0,93, open; the back half as it is, the front half (cut by a plane through the axis) fading to clear;
  // a copy glowing orange for the question; the water inside follows the wall's own profile
  const bar = await load('assets/models/puzzles/barrel.glb');
  { const sz = new THREE.Box3().setFromObject(bar).getSize(new THREE.Vector3()); bar.scale.setScalar(0.58 / Math.min(sz.x, sz.z)); bar.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(bar), c = b.getCenter(new THREE.Vector3()); bar.position.set(-c.x, -b.min.y, -c.z); }
  const wrap = new THREE.Group(); wrap.add(bar); wrap.updateMatrixWorld(true);
  // (the wall's profile: the body's outer radius by height, from its vertices — the widest mesh is the body, not the handles)
  const prof = new Float32Array(48); let BH = 0.93;
  { let body = null, wmax = 0; wrap.traverse((m) => { if (m.isMesh) { const s = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()); if (s.y > wmax) { wmax = s.y; body = m; } } });
    const bb = new THREE.Box3().setFromObject(body); BH = bb.max.y; const pos = body.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(body.matrixWorld); const k = Math.min(47, Math.max(0, Math.floor(v.y / BH * 48))); prof[k] = Math.max(prof[k], Math.hypot(v.x, v.z)); }
    for (let k = 1; k < 48; k++) if (!prof[k]) prof[k] = prof[k - 1]; }
  const rAt = (h) => { const f = Math.max(0, Math.min(47, h / BH * 48 - 0.5)), i = Math.floor(f), u = f - i; return (prof[i] + ((prof[Math.min(47, i + 1)] - prof[i]) * u)) - 0.007; };
  const cutBack = [new THREE.Plane(V(0, 0, -1), 0)], cutFront = [new THREE.Plane(V(0, 0, 1), 0)];
  const frontMats = [], glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a10, transparent: true, opacity: 0, depthWrite: false });
  const barrels = {};
  for (const [id, x, y0] of [['A', XA, P.TB - 0.012], ['L', XL, P.LB - 0.012], ['R', XR, P.RB - 0.012]]) {
    const back = wrap.clone(true), front = wrap.clone(true), glow = wrap.clone(true);
    back.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.clippingPlanes = cutBack; m.material.side = THREE.DoubleSide; m.castShadow = m.receiveShadow = true; } });
    front.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.clippingPlanes = cutFront; m.material.side = THREE.DoubleSide; m.material.transparent = true; m.renderOrder = 5; m.castShadow = true; frontMats.push(m.material); } });
    glow.traverse((m) => { if (m.isMesh) { m.material = glowMat; m.renderOrder = 7; } }); glow.scale.setScalar(1.015); glow.visible = id !== 'A';
    for (const o of [back, front, glow]) { o.position.set(x, y0, 0); root.add(o); }
    // the water: a body of revolution up to the level (rebuilt as it rises) and its surface
    const water = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ color: 0x2f7c8c, roughness: 0.1, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    water.renderOrder = 2; root.add(water); const s = waterSurface(sunDir, 1); root.add(s.mesh);
    barrels[id] = { x, y0: y0 + 0.012, water, s, glow, last: -1 };
    solids.push(new THREE.Box3(V(x - RW + 0.03, y0 + 0.02, -RW + 0.03), V(x + RW - 0.03, y0 + BH - 0.02, RW - 0.03)));   // (a pipe meets a barrel only at its ends)
  }
  const setWater = (b, d) => { b.water.visible = b.s.mesh.visible = d > 0.002; if (!b.water.visible) return;
    if (Math.abs(d - b.last) > 1e-4) { b.last = d; const pts = [V(0.0001, 0)], n = 16; for (let i = 0; i <= n; i++) { const h = d * i / n; pts.push(new THREE.Vector2(rAt(h + 0.012), h)); }
      b.water.geometry.dispose(); b.water.geometry = new THREE.LatheGeometry(pts, 40); }
    b.water.position.set(b.x, b.y0, 0); const r = rAt(d + 0.012); b.s.mesh.scale.set(r, r, 1); b.s.mesh.position.set(b.x, b.y0 + d, 0); };

  // ---- the pipes: grey PVC 90 mm, all as the supply (the owner 2026-12-20) — a printed line along them, faint lengthwise streaks; a socket at each joint, elbows rounded
  const pipeTex = (() => { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#9ea4a8'; x.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '60,65,70'},${0.03 + 0.05 * rnd()})`; x.fillRect(0, 128 * rnd(), 1024, 1 + 2 * rnd()); }
    x.font = 'bold 30px Arial, sans-serif'; x.fillStyle = 'rgba(25,30,40,.8)'; x.textBaseline = 'middle';
    x.fillText('PVC-U  Ø90×2,2  SN4  EN 1329  ▸▸  12/2026  ▸▸', 20, 64); return c; })();
  const pvcMats = [];
  const pvcMat = (len) => { const t = new THREE.CanvasTexture(pipeTex); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.rotation = Math.PI / 2;
    t.repeat.set(1, Math.max(0.3, len / 0.9)); t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0, transparent: true }); pvcMats.push(m); return m; };
  const plain = new THREE.MeshStandardMaterial({ color: 0x9ea4a8, roughness: 0.4, transparent: true }); pvcMats.push(plain);
  const tube = (a, b, r, mat, ro = 6) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 24, 1, true), mat);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); m.castShadow = true; m.renderOrder = ro; root.add(m); return m; };
  const wMat = new THREE.MeshPhysicalMaterial({ color: 0x1f7fc4, roughness: 0.1, transparent: true, opacity: 0, depthWrite: false });
  const inWater = [];
  function pipeline(pts, r) {
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
      tube(a, b, r, pvcMat(len)); const d = b.clone().sub(a).normalize();
      tube(a.clone().addScaledVector(d, i ? 0.035 : 0), a.clone().addScaledVector(d, (i ? 0.035 : 0) + 0.07), r * 1.17, plain);   // (the socket)
      inWater.push(tube(a, b, r * 0.8, wMat, 5)); }
    for (let i = 1; i < pts.length - 1; i++) { const e = new THREE.Mesh(new THREE.SphereGeometry(r * 1.18, 20, 12), plain); e.position.copy(pts[i]); e.renderOrder = 6; root.add(e); } }
  pipeline(PIPE_L, PR); pipeline(PIPE_R, PR);
  // (a pipe through a pallet or a barrel's wall — the owner 2026-12-19: a pipe went through the deck): checked here, printed as an error
  for (const [n, pts] of [['A→L', PIPE_L], ['A→R', PIPE_R]]) for (let s = 0; s < pts.length - 1; s++) for (let i = 0; i <= 30; i++) {
    const q = pts[s].clone().lerp(pts[s + 1], i / 30); if ((s === 0 && i < 3) || (s === pts.length - 2 && i > 27)) continue;
    if (solids.some((x) => x.clone().expandByScalar(PR).containsPoint(q))) { console.error(`clash: pipe ${n} through a solid at`, q.toArray().map((v) => v.toFixed(3)).join(' ')); break; } }

  // ---- the tap: the bib cock (3/4″, 0,14 m) on a 3/4″ line from the left; its lever across the body shut, along it open
  const TAPY = TAPY0 + (BH - 0.93);
  const tap = new THREE.Group(), tm = await load('assets/models/puzzles/bibcock.glb'); tap.add(tm); tap.scale.setScalar(1.0); tap.rotation.y = Math.PI; root.add(tap);
  let lever = null; tm.traverse((m) => { if (m.isMesh) { m.castShadow = true; if (/blue/i.test(m.material.name)) lever = m; } });
  const pivot = new THREE.Group(); pivot.position.set(0.135, 0, 0); tm.add(pivot); if (lever) { pivot.attach(lever); }
  tap.position.set(0, 0, 0); tap.updateMatrixWorld(true);
  // (the spout's mouth: the middle of the model's lowest ring of vertices — the owner: the jet ran a little left of the spout)
  const tip = (() => { const pts = [], v = new THREE.Vector3(); let lo = Infinity;
    tm.traverse((m) => { if (m.isMesh && m !== lever) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); pts.push(v.clone()); lo = Math.min(lo, v.y); } } });
    const ring = pts.filter((q) => q.y < lo + 0.006), c = ring.reduce((s, q) => s.add(q), V(0, 0, 0)).multiplyScalar(1 / ring.length);
    const box = new THREE.Box3().setFromPoints(ring); return V((box.min.x + box.max.x) / 2, c.y, (box.min.z + box.max.z) / 2); })(), thread = tm.localToWorld(V(0.335, 0.044, 0));
  const NOZ = { x: XA + 0.05, z: 0, y: TAPY, r0: 0.024, v0: P.Q / (Math.PI * 0.024 * 0.024) };
  tap.position.set(NOZ.x - tip.x, NOZ.y - tip.y, -tip.z); tap.updateMatrixWorld(true); thread.add(tap.position);
  // (the 90 mm supply, a reducer onto the tap's thread)
  { const red = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.045, 0.09, 24), plain); red.rotation.z = Math.PI / 2; red.position.set(thread.x - 0.045, thread.y, 0); red.castShadow = true; root.add(red); }
  tube(V(thread.x - 0.09, thread.y), V(-2.6, thread.y), 0.045, pvcMat(2.6), 0);
  { const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, thread.y + 0.03, 0.05), new THREE.MeshStandardMaterial({ color: 0x8d9298, metalness: 0.7, roughness: 0.4 }));
    post.position.set(-1.95, (thread.y + 0.03) / 2, -0.35); post.castShadow = true; root.add(post); }
  { const g = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.4), new THREE.MeshStandardMaterial({ color: 0x8d9298, metalness: 0.7, roughness: 0.4 })); g.position.set(-1.95, thread.y - 0.06, -0.17); root.add(g); }

  // ---- the jets: from the tap into A, from the side pipe into R
  const jetA = waterJet(sunDir, NOZ), jetR = waterJet(sunDir, { x: OUTLET.x, z: 0, r0: 0.036, v0: 2.5 }); root.add(jetA.mesh, jetR.mesh);
  barrels.A.s.U.uImp.value.set(NOZ.x, 0); barrels.R.s.U.uImp.value.set(OUTLET.x, 0); barrels.L.s.U.uImp.value.set(XL - 1, 0);

  // ---- over the picture (our font, English): «?», the question, the water's way in arrows, the speed, the level line, ✓ and ✗
  const fonts = Promise.all([['TC Caption Heavy', 'Heavy'], ['TC Caption Bold', 'Bold']].map(([fam, w]) =>
    new FontFace(fam, `url(assets/fonts/TinyCraftsmanCaption-${w}.ttf)`).load().then((f) => document.fonts.add(f))));
  await fonts;
  const v3 = new THREE.Vector3(), scr = (p, W, H) => { v3.copy(p).project(ctx.camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; };
  const FH = '"TC Caption Heavy"';
  // (the way: tap → A; A → L; A → R)
  const WAY = [[V(NOZ.x, NOZ.y - 0.03, 0.3), V(NOZ.x, P.TB + 0.35, 0.3)], [V(XA - 0.18, P.TB + 0.12, 0.3), V(P.STUB, P.TB + P.LOW, 0.3), V(XL + RW - 0.05, PEND, 0.3), V(XL - 0.05, PEND - 0.05, 0.3)],
    [V(XA + 0.18, OUTY + 0.02, 0.3), V(ENDX, ENDY, 0.3), V(ENDX, P.RB + 0.45, 0.3)]];
  // (the owner 2026-12-19: the arrows were heavy and jerky — now a thin line with a soft glow, its corners rounded (Chaikin), growing
  // with an ease, a small head; the tap's arrow first, then the two branches together)
  const smooth = (pts) => { let p = pts; for (let k = 0; k < 4; k++) { const q = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]];
    q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } q.push(p[p.length - 1]); p = q; } return p; };
  function arrowPath(c, pts, W, H, u, grow, a) {
    if (grow <= 0.001) return;
    const sp = smooth(pts.map((p) => scr(p, W, H))), cum = [0]; for (let i = 1; i < sp.length; i++) cum.push(cum[i - 1] + Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]));
    const upto = cum[cum.length - 1] * grow, line = []; for (let i = 0; i < sp.length; i++) { if (cum[i] <= upto) { line.push(sp[i]); continue; }
      const f = (upto - cum[i - 1]) / (cum[i] - cum[i - 1]); line.push([sp[i - 1][0] + (sp[i][0] - sp[i - 1][0]) * f, sp[i - 1][1] + (sp[i][1] - sp[i - 1][1]) * f]); break; }
    if (line.length < 2) return;
    const stroke = (w, col) => { c.beginPath(); c.moveTo(...line[0]); for (const q of line.slice(1)) c.lineTo(...q); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
    c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = a;
    // (the owner 2026-12-19: not the water's colour, dashed — our yellow, a dark soft edge)
    c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 1.2 * u; c.setLineDash([2.4 * u, 1.5 * u]); stroke(0.85 * u, '#ffd23f'); c.restore();
    c.globalAlpha = a; const e = line[line.length - 1], b = line[Math.max(0, line.length - 3)], ang = Math.atan2(e[1] - b[1], e[0] - b[0]);
    c.save(); c.translate(...e); c.rotate(ang); c.beginPath(); c.moveTo(1.5 * u, 0); c.lineTo(-1.1 * u, 1.25 * u); c.quadraticCurveTo(-0.5 * u, 0, -1.1 * u, -1.25 * u); c.closePath();
    c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 1.2 * u; c.fillStyle = '#ffd23f'; c.fill(); c.restore(); }
  const easeIO = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const labels = { draw(c, W, H, L = {}) {
    const u = W / 100; c.save();
    // (a soft vignette — the frame reads as a shot, not a viewport)
    { const g = c.createRadialGradient(W / 2, H * 0.48, H * 0.3, W / 2, H * 0.48, H * 0.72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,8,4,.42)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const txt = (s, x, y, size, fill, a) => { c.globalAlpha = a; c.font = `${size}px ${FH}`; c.lineWidth = size * 0.16; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); };
    if (L.way > 0.01 && L.wayA > 0.01) for (let k = 0; k < 3; k++) arrowPath(c, WAY[k], W, H, u, k ? easeIO((L.way - 0.3) / 0.7) : easeIO(L.way / 0.35), L.wayA * 0.85);
    if (L.q > 0.01) { const bl = 0.6 + 0.4 * Math.cos(L.blink * Math.PI * 2 * 1.1);
      for (const b of [barrels.L, barrels.R]) { const [x, y] = scr(V(b.x, b.y0 + 0.47, 0.3), W, H); txt('?', x, y, 20 * u, '#ffd23c', L.q * bl); } }
    // (the question in our brand: the caption font on chamfered tiles — white, then our warm orange; bigger and lower — the owner)
    if (L.cap > 0.01) { const fs = 9.6 * u; c.font = `${fs}px ${FH}`; c.globalAlpha = L.cap;
      [['WHICH ONE', '#fafaf8', H * 0.155], ['FILLS FIRST?', '#ffb048', H * 0.155 + fs * 1.32]].forEach(([s, col, y]) => {
        const tw = c.measureText(s).width, px = 0.3 * fs, py = 0.2 * fs, w = tw + 2 * px, h = fs * 0.82 + 2 * py, x0 = W / 2 - w / 2, y0 = y - h / 2, k = 0.2 * h;
        c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 1.5 * u; c.shadowOffsetY = 0.4 * u; c.fillStyle = col; c.beginPath();
        c.moveTo(x0 + k, y0); c.lineTo(x0 + w - k, y0); c.lineTo(x0 + w, y0 + k); c.lineTo(x0 + w, y0 + h - k); c.lineTo(x0 + w - k, y0 + h); c.lineTo(x0 + k, y0 + h); c.lineTo(x0, y0 + h - k); c.lineTo(x0, y0 + k); c.closePath(); c.fill(); c.restore();
        c.fillStyle = '#16161a'; c.fillText(s, W / 2, y + fs * 0.04); }); }
    // (the level the builders' way — the owner 2026-12-19: a green laser line, as a line laser from off the frame throws it: a faint beam
    // across, bright where it falls on L and A; the water in both stands on it)
    if (L.line > 0.01) { const y = P.TB + levelsAt(T_FULL).dA, [, yy] = scr(V(XA, y, RW), W, H), [, yl] = scr(V(XL, y, RW), W, H);
      const at = (x) => yl + (yy - yl) * (x - scr(V(XL, y, RW), W, H)[0]) / (scr(V(XA, y, RW), W, H)[0] - scr(V(XL, y, RW), W, H)[0] || 1);
      const seg = (xa, xb, w, col, blur, alpha) => { c.save(); c.globalAlpha = L.line * alpha; c.shadowColor = '#39ff6a'; c.shadowBlur = blur; c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
        c.beginPath(); c.moveTo(xa, at(xa)); c.lineTo(xb, at(xb)); c.stroke(); c.restore(); };
      const grow = Math.min(1, L.line * 1.6), xe = W * grow;
      seg(0, xe, 0.35 * u, 'rgba(90,255,120,.9)', 1.2 * u, 0.55);
      for (const bx of [XL, XA]) { const [xa] = scr(V(bx - RW, y, RW), W, H), [xb] = scr(V(bx + RW, y, RW), W, H); if (xa < xe) seg(xa, Math.min(xb, xe), 0.8 * u, '#d9ffe0', 2.6 * u, 1); } }
    if (L.win > 0.01) { const pop = 0.6 + 0.4 * L.win + 0.15 * Math.sin(Math.min(1, L.win) * Math.PI);
      for (const [b, ok] of [[barrels.R, true], [barrels.L, false]]) { const [x, y] = scr(V(b.x, b.y0 + BH + 0.3, 0), W, H), r = 7.5 * u * pop;
        c.globalAlpha = L.win; c.fillStyle = ok ? '#2fc456' : '#e3262c'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 1.6 * u * pop; c.lineCap = 'round'; c.beginPath();
        if (ok) { c.moveTo(x - r * 0.45, y + r * 0.02); c.lineTo(x - r * 0.1, y + r * 0.36); c.lineTo(x + r * 0.48, y - r * 0.32); } else { c.moveTo(x - r * 0.36, y - r * 0.36); c.lineTo(x + r * 0.36, y + r * 0.36); c.moveTo(x + r * 0.36, y - r * 0.36); c.lineTo(x - r * 0.36, y + r * 0.36); }
        c.stroke(); } }
    c.restore(); } };

  function apply(S, t) {
    const tr = S.tr, lv = levelsAt(tr), cam = ctx.camera.position, on = tr > P.tapOn;
    pivot.rotation.y = (Math.PI / 2) * (1 - S.valve);
    for (const m of frontMats) { m.opacity = 1 - 0.93 * S.clear; m.depthWrite = S.clear < 0.05; }
    for (const m of pvcMats) { m.opacity = 1 - 0.6 * S.clear; m.depthWrite = S.clear < 0.05; }
    glowMat.opacity = 0.5 * S.labels.glow;
    wMat.opacity = 0.9 * S.clear; inWater[0].visible = inWater[1].visible = lv.qL > 1e-5 || lv.dL > 0.005; inWater[2].visible = inWater[3].visible = lv.qR > 1e-5;
    const depth = { A: on && tr > P.tapOn + 0.5 ? Math.max(0.006, lv.dA) : lv.dA, L: lv.dL, R: lv.dR };
    for (const id of ['A', 'L', 'R']) { const b = barrels[id]; setWater(b, depth[id]); b.s.U.uT.value = tr; b.s.U.uCam.value.copy(cam); }
    barrels.A.s.U.uOn.value = on ? 1 : 0; barrels.L.s.U.uOn.value = lv.qL > 1e-4 && lv.dL < (PEND - P.LB) ? 0.6 : 0; barrels.L.s.U.uImp.value.set(XL + RW - 0.08, 0);
    barrels.R.s.U.uOn.value = lv.qR > 1e-4 && lv.dR < P.H - 0.01 ? Math.min(1, lv.qR / 4e-4) : 0;
    const dt = tr - P.tapOn, head = dt <= 0 ? NOZ.y : NOZ.y - (NOZ.v0 * dt + 4.905 * dt * dt);
    jetA.set(tr, cam, NOZ.y, Math.max(P.TB + depth.A, head)); jetA.mesh.visible &&= on;
    const fR = Math.min(1, lv.qR / P.Q), k = 0.35 + 0.65 * Math.sqrt(fR); jetR.mesh.visible = fR > 0.02;
    if (jetR.mesh.visible) { jetR.set(tr, cam, OUTLET.y, P.RB + depth.R); jetR.mesh.scale.set(k, 1, k); jetR.mesh.position.set(OUTLET.x * (1 - k), 0, 0); }
  }
  return { apply, labels, envMats: [], expose: { levelsAt, realAt } };
}
