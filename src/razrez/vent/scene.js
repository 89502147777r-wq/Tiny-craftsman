import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildRoom, W, rbox, ring, metreUV } from '../room.js';
import { stream, HOT, COLD } from '../air.js';
import { buildGlass } from '../glass.js';
import { buildLabels } from '../labels.js';
import { stateAt, DUR } from './film.js';
import { VENT_SOUND } from './sound.js';

// Series 2 «Разрез: не тянет вытяжка» (docs/ideas/razrez.md «Серия 2»): a flat cut like a dolls' house — the room with the window and
// the radiator (series 1's), the partition with its door, the kitchen with the stove, its exhaust grille under the ceiling and its
// channel (cut with the walls, its flue a dark hole). No ceiling, the walls cut at 2,7 m (their cut dark — the section), the slab's cut along the front.
export const series = { id: 'vent', DUR, stateAt, sound: VENT_SOUND, file: 'tiny-craftsman-razrez-vent.mp4' };

// the plan (m): the window wall's room face z = 0, the rooms toward +z, 3 m deep; the room x −1,9…1,5 (narrower than series 1's: both
// rooms in a 9:16 frame — the window 0,8 m from the partition); the partition 100 mm; the kitchen 2,4 m to 4,0. The door 910 × 2000 (its leaf, model) in an opening 930 wide; the channel's box 270 × 140 in the kitchen's back corner, the
// grille 200 × 150 on it under the ceiling.
export const V = {
  depth: 3.0, h: W.wall.h,
  part: { x0: 1.5, x1: 1.6 }, door: { z0: 1.0, z1: 1.93, h: 2.03 },
  kit: { x0: 1.6, x1: 4.0 },
  outer: { t: 0.5, side: 0.2 },             // (the outer wall's thickness — series 1's 500; the left wall 200)
  slab: 0.22,                               // (the floor slab's cut under the floor)
  chan: { x0: 3.73, x1: 4.0, z1: 0.14, flue: { x0: 3.79, x1: 3.95, z0: -0.07, z1: 0.08 } },
  grille: { x: 3.865, y: 2.5, w: 0.2, h: 0.15 },
  // (the kitchen's window over the worktop, 900 × 1300; the fridge by the partition, its front to the kitchen; two base cabinets under the
  // window, the stove by the channel)
  kwin: { x0: 1.85, x1: 2.75, y0: 0.92, y1: 2.22 },
  fridge: { x: 1.97, z: 2.47 }, cab: { x0: 1.62, x1: 2.94 }, stove: { x: 3.34 },
  // the supply valves (Ø125, a white round cap Ø150): low in the niche by the radiator's end (its cold air straight into the radiator's
  // warm rise), and the other place — high, 2,15 m, beside the window (mixing under the ceiling)
  valve1: { x: 0.635, y: 0.45, z: -0.14 }, valve2: { x: -1.2, y: 2.15, z: 0 },
};

const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);

export async function buildScene(ctx) {
  const { scene, camera, sky, shade } = ctx;
  const room = await buildRoom(scene, { x1: V.part.x0, depth: V.depth, ceiling: false, rightWall: false, backWall: false });
  const M = room.M, root = new THREE.Group(); scene.add(root);
  shade.visible = false;   // (no ceiling — no ceiling lamp)
  // (the light's shadow box over both rooms)
  sky.target.position.set(1.6, 0.9, 1.4); Object.assign(sky.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); sky.shadow.camera.updateProjectionMatrix();
  const cut = new THREE.MeshStandardMaterial({ color: 0x2e2c2a, roughness: 0.9 });   // (the section: the cut through the walls and the slab)
  const box = (x0, x1, y0, y1, z0, z1, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const plaster = M.plaster, H = V.h, D = V.depth, oz = -V.outer.t;

  // ---- the section: the slab under both rooms, the outer wall's cut top, the left wall
  box(W.wall.x0 - V.outer.side, V.kit.x1, -V.slab, -0.002, oz, D, cut);
  box(W.wall.x0 - V.outer.side, V.kit.x1, H, H + 0.01, oz, 0, cut);                     // (the window wall's cut, over the room and the kitchen)
  box(W.wall.x0 - V.outer.side, W.wall.x0 - 0.003, 0, H + 0.01, 0, D, cut);              // (the left wall: its face is the room's plaster)
  // ---- the partition with the door's opening (its faces plaster, its cut top and front dark)
  { const { x0, x1 } = V.part, d = V.door, mats = (front) => [plaster, plaster, cut, plaster, front ? cut : plaster, plaster];
    const seg = (z0, z1, y0, y1, front) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mats(front)); metreUV(m.geometry, 'z', 'y'); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m); };
    seg(0, d.z0, 0, H, false); seg(d.z1, D, 0, H, true); seg(d.z0, d.z1, d.h, H, false); }
  // ---- the kitchen: its back wall (the outer wall on, its room face plaster, its end cut), its floor (ceramic tiles 300 × 300)
  const kw = V.kwin;
  { const wall = (x0, x1, y0, y1, top) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, -oz), [plaster, plaster, top ? cut : plaster, plaster, plaster, cut]); metreUV(m.geometry, 'x', 'y'); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, oz / 2); m.receiveShadow = true; m.castShadow = true; root.add(m); };
    wall(V.kit.x0, kw.x0, 0, H, true); wall(kw.x1, V.kit.x1, 0, H, true); wall(kw.x0, kw.x1, 0, kw.y0, false); wall(kw.x0, kw.x1, kw.y1, H, true); }
  // the kitchen's window: a one-sash PVC window (tilt-turn) at series 1's depth, its glass unit, its sill over the worktop
  const kRect = { x0: 0, x1: 0, y0: 0, y1: 0, z: W.glass[0] };
  { const f = W.frame, sh = W.sash, fw = f.w, g = new THREE.Group(); root.add(g);
    g.add(ring(kw.x0, kw.y0, kw.x1, kw.y1, fw, f.z0, f.z1, M.pvc, 0.004));
    const sx0 = kw.x0 + fw - sh.lap, sx1 = kw.x1 - fw + sh.lap, sy0 = kw.y0 + fw - sh.lap, sy1 = kw.y1 - fw + sh.lap;
    g.add(ring(sx0, sy0, sx1, sy1, sh.w, sh.z0, sh.z1, M.pvc, 0.004));
    const gx0 = sx0 + sh.w + 0.02, gx1 = sx1 - sh.w - 0.02, gy0 = sy0 + sh.w + 0.02, gy1 = sy1 - sh.w - 0.02;
    g.add(ring(sx0 + sh.w, sy0 + sh.w, sx1 - sh.w, sy1 - sh.w, 0.02, W.bead.z0, W.bead.z1, M.pvc, 0.005));
    for (const z of W.glass) { const m = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0 + 0.03, gy1 - gy0 + 0.03), M.glass); m.position.set((gx0 + gx1) / 2, (gy0 + gy1) / 2, z); m.renderOrder = 2; g.add(m); }
    Object.assign(kRect, { x0: gx0, x1: gx1, y0: gy0, y1: gy1 });
    const hd = new THREE.Mesh(rbox(0.018, 0.12, 0.011, 0.005), M.pvc); hd.position.set(sx1 - 0.035, (gy0 + gy1) / 2 - 0.05, sh.z1 + 0.03); g.add(hd);
    const sill = new THREE.Mesh(rbox(kw.x1 - kw.x0 + 0.1, 0.02, 0.3, 0.006), M.sill); sill.position.set((kw.x0 + kw.x1) / 2, kw.y0 - 0.01, -0.12); sill.castShadow = sill.receiveShadow = true; root.add(sill); }
  { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#d9d6d0'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#b9b5ae'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 0, 3, 256);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 0.3, 1 / 0.3); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const g = new THREE.PlaneGeometry(V.kit.x1 - V.part.x0, D); g.rotateX(-Math.PI / 2); g.translate((V.part.x0 + V.kit.x1) / 2, 0, D / 2); metreUV(g, 'x', 'z');
    const f = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 })); f.receiveShadow = true; root.add(f);
    const sk = new THREE.Mesh(rbox(V.kit.x1 - V.kit.x0, 0.06, 0.016, 0.003), M.skirt); sk.position.set((V.kit.x0 + V.kit.x1) / 2, 0.03, 0.008); root.add(sk); }
  // the room's skirting along the partition (both sides of the door)
  for (const [a, b] of [[0, V.door.z0], [V.door.z1, D]]) { const sk = new THREE.Mesh(rbox(b - a, 0.06, 0.016, 0.003), M.skirt); sk.rotation.y = Math.PI / 2; sk.position.set(V.part.x0 - 0.008, 0.03, (a + b) / 2); root.add(sk); }

  // ---- the door: the leaf (model) shut in its opening, the casings round it on both faces (white, 70 × 10)
  const door = await load('assets/models/razrez/door.glb');
  door.rotation.y = Math.PI / 2; door.position.set((V.part.x0 + V.part.x1) / 2, 0.003, (V.door.z0 + V.door.z1) / 2);   // (its gap under — set by the film)
  door.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(door);
  { const cm = new THREE.MeshStandardMaterial({ color: 0xf1efea, roughness: 0.5 });
    for (const x of [V.part.x0 - 0.005, V.part.x1 + 0.005]) {
      for (const z of [V.door.z0 - 0.035, V.door.z1 + 0.035]) { const s = new THREE.Mesh(rbox(0.01, V.door.h + 0.07, 0.07, 0.003), cm); s.rotation.y = Math.PI / 2; s.position.set(x, (V.door.h + 0.07) / 2, z); s.castShadow = true; root.add(s); }
      const t = new THREE.Mesh(rbox(V.door.z1 - V.door.z0 + 0.14, 0.07, 0.01, 0.003), cm); t.rotation.y = Math.PI / 2; t.position.set(x, V.door.h + 0.035, (V.door.z0 + V.door.z1) / 2); t.castShadow = true; root.add(t); } }

  // ---- the kitchen's furniture: the fridge by the partition, base cabinets with their worktop under the window, the stove with its hood
  const fridge = await load('assets/models/interior/fridge_steel.glb');
  fridge.rotation.y = Math.PI; fridge.position.set(V.fridge.x, 0, V.fridge.z);   // (the model's front is its −x) fridge.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(fridge);
  { const c = V.cab, fm = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.45 }), top = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.5 });
    const n = 2, cw = (c.x1 - c.x0) / n;
    for (let i = 0; i < n; i++) { const b = new THREE.Mesh(rbox(cw - 0.004, 0.72, 0.56, 0.004), fm); b.position.set(c.x0 + cw * (i + 0.5), 0.1 + 0.36, 0.28); b.castShadow = b.receiveShadow = true; root.add(b); }
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0 - 0.02, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x3a3936, roughness: 0.7 })); plinth.position.set((c.x0 + c.x1) / 2, 0.05, 0.25); root.add(plinth);
    const wt = new THREE.Mesh(rbox(c.x1 - c.x0, 0.038, 0.6, 0.004), top); wt.position.set((c.x0 + c.x1) / 2, 0.82 + 0.019, 0.3); wt.castShadow = wt.receiveShadow = true; root.add(wt);
    const hm = new THREE.MeshStandardMaterial({ color: 0x9a9a98, metalness: 0.8, roughness: 0.3 });
    for (let i = 0; i < n; i++) for (const y of [0.3, 0.62]) { const h = new THREE.Mesh(rbox(0.16, 0.012, 0.02, 0.005), hm); h.position.set(c.x0 + cw * (i + 0.5), y + 0.1, 0.57); root.add(h); } }
  const stove = await load('assets/models/razrez/stove.glb');
  // (the model's front is its +x: turned to face the room, its back — the hood's too — to the wall)
  stove.rotation.y = -Math.PI / 2; stove.position.set(V.stove.x + 0.381, 0, 0.36); stove.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(stove);
  const pot = await load('assets/models/razrez/pot.glb');
  // (on the front left burner)
  pot.position.set(V.stove.x - 0.16, 0.92, 0.52); pot.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(pot);

  // ---- the exhaust: the channel's box in the corner, cut at 2,7 m as the walls are (the decision 2026-12-17 — no chimney hanging over a
  // cut without a roof): its flue 160 × 150 seen as a dark hole in the section, the air shown leaving up out of it; its side to the
  // missing right wall — the section too; the grille 200 × 150 on its kitchen face
  { const c = V.chan, f = c.flue, cm = [cut, plaster, cut, plaster, plaster, plaster];
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0, H, c.z1 - oz), cm); metreUV(m.geometry, 'x', 'y'); m.position.set((c.x0 + c.x1) / 2, H / 2, (oz + c.z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(f.x1 - f.x0, f.z1 - f.z0), new THREE.MeshBasicMaterial({ color: 0x0b0a0a })); hole.rotation.x = -Math.PI / 2; hole.position.set((f.x0 + f.x1) / 2, H + 0.012, (f.z0 + f.z1) / 2); root.add(hole); }
  const grille = new THREE.Group(); root.add(grille);
  { const g = V.grille, gm = new THREE.MeshStandardMaterial({ color: 0xf3f3f0, roughness: 0.45 }), z = V.chan.z1;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(g.w - 0.02, g.h - 0.02), new THREE.MeshBasicMaterial({ color: 0x1d1c1b })); back.position.set(g.x, g.y, z + 0.001); grille.add(back);
    const frame = new THREE.Mesh(rbox(g.w, g.h, 0.008, 0.003), gm); frame.scale.set(1, 1, 1); frame.position.set(g.x, g.y, z + 0.004);
    // (a frame: four bars; the louvres: 7 slats tilted down)
    for (const [w, h, x, y] of [[g.w, 0.012, 0, (g.h - 0.012) / 2], [g.w, 0.012, 0, -(g.h - 0.012) / 2], [0.012, g.h, (g.w - 0.012) / 2, 0], [0.012, g.h, -(g.w - 0.012) / 2, 0]]) { const b = new THREE.Mesh(rbox(w, h, 0.01, 0.002), gm); b.position.set(g.x + x, g.y + y, z + 0.005); grille.add(b); }
    for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(g.w - 0.02, 0.016, 0.0025), gm); s.rotation.x = -0.75; s.position.set(g.x, g.y - g.h / 2 + 0.022 + i * 0.0177, z + 0.007); grille.add(s); } }

  // ---- the supply valves: a white round cap Ø150 × 35 with its slots, on the wall (they come in during the film)
  const valves = [V.valve1, V.valve2].map((v) => { const g = new THREE.Group(), vm = new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.45 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.072, 0.03, 40), vm); cap.rotation.x = Math.PI / 2; cap.position.z = 0.015; cap.castShadow = true; g.add(cap);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.008, 40), vm); face.rotation.x = Math.PI / 2; face.position.z = 0.034; g.add(face);
    // (the slots round its rim: the air leaves sideways)
    const sm = new THREE.MeshBasicMaterial({ color: 0x3d3c3a });
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, sl = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, 0.012), sm); sl.position.set(Math.cos(a) * 0.0755, Math.sin(a) * 0.0755, 0.016); sl.rotation.z = a; g.add(sl); }
    // (seen through the radiator and the sill as the arrows are — faint, «x-ray»: the low one is behind them)
    const ghost = new THREE.Mesh(new THREE.CircleGeometry(0.075, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false })); ghost.position.z = 0.036; ghost.renderOrder = 8; g.add(ghost);
    g.position.set(v.x, v.y, v.z + 0.001); g.scale.setScalar(0.001); g.visible = false; root.add(g); return g; });

  // ---- the paper strip at the grille (the household test: 25 × 130 mm, taped to the wall over it): hangs off it — no draft; pulled flat
  // onto it — the draft
  const paper = new THREE.Group(); root.add(paper);
  { const g = new THREE.PlaneGeometry(0.025, 0.13, 1, 6); g.translate(0, -0.065, 0);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xfbfbf8, roughness: 0.85, side: THREE.DoubleSide })); m.castShadow = true; paper.add(m);
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.015), new THREE.MeshStandardMaterial({ color: 0xd8d2b8, roughness: 0.6, transparent: true, opacity: 0.85 })); tape.position.set(0, -0.004, 0.0008); paper.add(tape);
    paper.position.set(V.grille.x + 0.04, V.grille.y + V.grille.h / 2 + 0.03, V.chan.z1 + 0.012); }

  // ---- the dew on both windows (series 1's film of drops; here it comes with the steam and goes once the air moves)
  const glass = buildGlass(scene, [...room.glassRects, kRect]);
  const fog = new THREE.Color(0.93, 0.95, 0.97), LD = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();

  // ---- the air: arrows (series 1's): the colour its temperature — blue outside, orange over the radiator, pale as room air
  const A = new THREE.Group(); scene.add(A);
  const g = V.grille, gz = V.chan.z1, fx = (V.chan.flue.x0 + V.chan.flue.x1) / 2, fz = (V.chan.flue.z0 + V.chan.flue.z1) / 2;
  const up = [[g.x, g.y, gz + 0.02], [fx, g.y, fz], [fx, g.y + 0.25, fz], [fx, H + 0.2, fz], [fx, H + 0.7, fz]];   // (into the grille, up the flue, out of the cut)
  const PALE = [0xffe2a8, 0xffe9bd, 0xfff0d2, 0xfff4dc];
  const v1 = V.valve1, v2 = V.valve2, dz = (V.door.z0 + V.door.z1) / 2;
  // (out of the valve's rim, up along the radiator's end in its warm rise, past the sill's nose, into the room)
  const supply = (dx, dzz) => [[v1.x, v1.y, -0.75], [v1.x, v1.y, -0.11], [v1.x - 0.02, v1.y + 0.14, -0.05], [v1.x - 0.04, 0.8, -0.03], [v1.x - 0.08, 0.98, 0.3], [0.6 + dx, 1.35, 0.85 + dzz],
    [1.05, 0.9, 1.25 + dzz], [1.38, 0.15, dz + dzz], [V.part.x0 - 0.03, 0.012, dz + dzz], [V.part.x1 + 0.08, 0.02, dz + dzz], [2.2, 0.35, 1.2 + dzz], [2.9, 1.2, 0.95], [3.45, 2.0, 0.6], [3.78, 2.42, 0.3], ...up];
  const S = {
    // the wrong take: the channel draws a little (thin, slow); a few cold threads through the windows' seals
    weak: [stream(0, [[3.25, 1.9, 0.75], [3.6, 2.3, 0.45], ...up], { v: 0.12, ramp: PALE, half: 0.045, sp: 0.4, L: 0.16 })],
    leak: [-0.45, 0.45, (kw.x0 + kw.x1) / 2].map((x, i) => stream(0, [[x, (i < 2 ? W.win.y1 : kw.y1) - 0.02, -0.5], [x, (i < 2 ? W.win.y1 : kw.y1) - 0.03, -0.24], [x, (i < 2 ? W.win.y1 : kw.y1) - 0.12, 0.06], [x + 0.05, 1.5, 0.3], [x + 0.1, 1.05, 0.45]], { v: 0.18, ramp: COLD, half: 0.035, sp: 0.6, L: 0.14 })),
    // the right take: through the low valve into the radiator's rise, across the room, under the door, over the stove into the grille
    flow: [supply(0, -0.12), supply(0.1, 0.14)].map((p) => stream(0, p, { v: 0.45, ramp: [COLD[0], HOT[1], HOT[3], PALE[2]], stops: [0.06, 0.1, 0.22, 0.6], half: 0.1, sp: 0.5, L: 0.22 })),
    strong: [stream(0, [[3.1, 1.7, 0.7], [3.55, 2.25, 0.4], ...up], { v: 0.45, ramp: PALE, half: 0.1, sp: 0.42, L: 0.22 })],
    // the high valve: the cold in under the ceiling, mixing — blue to pale, never warm-coloured
    high: [stream(0, [[v2.x, v2.y, -0.7], [v2.x, v2.y, 0.02], [v2.x + 0.1, 2.32, 0.35], [v2.x + 0.4, 2.42, 0.85], [v2.x + 0.9, 2.2, 1.4], [v2.x + 1.4, 1.75, 1.8]], { v: 0.35, ramp: [COLD[0], COLD[2], PALE[2], PALE[3]], stops: [0.1, 0.3, 0.6, 1], half: 0.07, sp: 0.36, L: 0.2 })],
  };
  for (const k in S) for (const st of S[k]) A.add(st.mesh);
  const setA = (list, t, a, head = 99) => { for (const st of list) { st.u.uT.value = t; st.u.uAlpha.value = a; st.u.uHead.value = head >= 1 ? 99 : st.len * head; st.mesh.visible = a > 0.01; } };

  // ---- the steam off the pot: soft puffs carried by the air — rising, then (no draft) spreading under the ceiling and staying; (the
  // draft) drawn to the grille and gone. Each puff's place is a function of the film's time (any frame drawn alone is right)
  const N = 260, sp = new Float32Array(N * 3), sa = new Float32Array(N), ss = new Float32Array(N);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('a', new THREE.BufferAttribute(sa, 1)); sg.setAttribute('sz', new THREE.BufferAttribute(ss, 1));
  const steamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 1000 } },
    vertexShader: 'attribute float a; attribute float sz; varying float vA; uniform float uPx; void main() { vA = a; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * sz / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float k = exp(-r * r * 3.0) * (1.0 - smoothstep(0.85, 1.0, r)); gl_FragColor = vec4(vec3(0.97), k * vA); if (gl_FragColor.a < 0.003) discard; }' });
  const steam = new THREE.Points(sg, steamM); steam.frustumCulled = false; steam.renderOrder = 7; scene.add(steam);
  const R = (() => { let s7 = 0x7e57a11; return () => { s7 = (s7 * 1664525 + 1013904223) >>> 0; return s7 / 4294967296; }; })();
  const PT = { x: pot.position.x, y: pot.position.y + 0.17, z: pot.position.z }, LIFE = 10;
  const puffs = Array.from({ length: N }, (_, i) => ({ e: i / N * LIFE, r: [R(), R(), R(), R(), R(), R()],
    // (where it settles with no draft: the kitchen's top layer, more of it near the stove)
    to: [1.7 + 2.15 * Math.pow(R(), 0.7) * 1 + 0 * R(), 2.35 + 0.3 * R(), 0.1 + 2.7 * Math.pow(R(), 1.4)] }));
  for (const p of puffs) p.to[0] = Math.min(3.9, Math.max(1.7, 3.9 - (3.9 - 1.7) * Math.pow(p.r[5], 0.8)));
  const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function steamAt(t, S2) {
    const boil = S2.boil ?? 1, mix = S2.draft ?? 0;
    puffs.forEach((p, i) => { const a = (((t - p.e) % LIFE) + LIFE) % LIFE, born = t - a, r = p.r;
      if (born < (S2.boilFrom ?? -99)) { sa[i] = 0; return; }
      const tr = 1.3 + 0.8 * r[0], k = Math.min(1, a / tr), rise = 1 - Math.pow(1 - k, 2);   // (the rise: fast off the pot, slowing)
      const wob = 0.05 + 0.12 * k;
      const rx = PT.x + (r[1] - 0.5) * wob + 0.03 * Math.sin(a * 2.1 + r[2] * 9), rz = PT.z + 0.06 * k + (r[3] - 0.5) * wob, ry = PT.y + (1.85 - PT.y) * rise;
      // no draft: then out along the top layer to its place, slowly (3–5 s), and it stays
      const u = sm((a - tr) / (3 + 2 * r[4]));
      const wx = rx + (p.to[0] - rx) * u, wy = ry + (p.to[1] - ry) * Math.max(u, sm((a - tr * 0.6) / 1.2)), wz = rz + (p.to[2] - rz) * u;
      // the draft: from the rise straight on to the grille (1,2 s) and in
      const v2k = sm((a - tr * 0.7) / 1.2), gx = g.x + (r[1] - 0.5) * 0.12, gy = g.y + (r[2] - 0.5) * 0.08;
      const dx = rx + (gx - rx) * v2k, dy = ry + (gy - ry) * v2k, dzv = rz + (gz + 0.02 - rz) * v2k;
      sp[3 * i] = wx + (dx - wx) * mix; sp[3 * i + 1] = wy + (dy - wy) * mix; sp[3 * i + 2] = wz + (dzv - wz) * mix;
      const fadeIn = Math.min(1, a / 0.35), plume = 0.13 * (1 - 0.6 * k), aW = fadeIn * (1 - sm((a - LIFE + 1.2) / 1.2)) * (plume * (1 - u) + 0.035 * u), aD = plume * fadeIn * (1 - sm((v2k - 0.7) / 0.3));
      sa[i] = boil * (aW + (aD - aW) * mix);
      ss[i] = (0.08 + 0.25 * k + 0.3 * u) * (1 - 0.6 * mix * v2k); });
    sg.attributes.position.needsUpdate = sg.attributes.a.needsUpdate = sg.attributes.sz.needsUpdate = true;
  }

  const labels = buildLabels(camera);
  labels.add('nodraft', { at: [g.x - 0.02, g.y - 0.05, gz + 0.02], x: 0.06, dy: 0.1, title: 'No draft', sub: 'the paper just hangs', color: 'bad' });
  labels.add('outin', { at: [0.3, W.win.y0 + 0.5, -0.27], x: 0.06, dy: 0.3, title: 'Air out = air in', sub: 'but the windows are sealed', color: 'white' });
  labels.add('valve', { at: [v1.x, v1.y, v1.z + 0.04], x: 0.94, right: true, dy: 0.12, title: 'Supply valve', sub: 'Ø125 — by the radiator or 2 m up', color: 'cold' });
  labels.add('gap', { at: [V.part.x0, 0.01, dz], x: 0.06, dy: 0.12, title: 'Door gap', sub: '20 mm under the door', color: 'good' });
  function apply(S2, t) {
    // (the window's glow was made for series 1's closed room; the cut is lit from above as well — half of it, or the window burns out)
    ctx.winGlow.intensity *= 0.45; ctx.snowUp.intensity *= 0.5;
    door.position.y = S2.doorGap ?? 0.003;
    valves.forEach((m, i) => { const k = S2.valves?.[i] ?? 0; m.visible = k > 0.001; m.scale.setScalar(Math.max(0.001, k)); });
    paper.rotation.x = -(S2.paper ?? 0.3);
    setA(S.weak, t, (S2.airA ?? 1) * (1 - (S2.draft ?? 0)) * 0.7);
    setA(S.leak, t, S2.leak ?? 0);
    setA(S.flow, t, (S2.airA ?? 1) * Math.min(1, (S2.flow ?? 0) * 3), S2.flow ?? 0);
    setA(S.strong, t, (S2.airA ?? 1) * (S2.draft ?? 0));
    setA(S.high, t, Math.min(1, (S2.high ?? 0) * 3), S2.high ?? 0);
    steamAt(t, S2);
    steamM.uniforms.uPx.value = ctx.renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    glass.set({ ...(S2.dew || {}), t, fog, fogA: 0.86, light: LD });
  }
  return { apply, labels, envMats: Object.values(M), expose: { room, V, W, door, grille, pot, stove, paper, valves, steam, glass, air: S } };
}
