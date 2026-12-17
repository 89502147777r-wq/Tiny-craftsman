import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildRoom, W, rbox, metreUV, pbr } from '../room.js';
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
  fridge: { x: 2.0 }, cab: { x0: 2.37, x1: 2.97 }, stove: { x: 3.34 },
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
  { const m = new THREE.Mesh(new THREE.BoxGeometry(V.kit.x1 - V.kit.x0, H, -oz), [cut, cut, cut, cut, plaster, cut]); metreUV(m.geometry, 'x', 'y'); m.position.set((V.kit.x0 + V.kit.x1) / 2, H / 2, oz / 2); m.receiveShadow = true; root.add(m); }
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

  // ---- the kitchen's furniture along the back wall: the fridge, a base cabinet with its worktop, the stove with its hood
  const fridge = await load('assets/models/interior/fridge_steel.glb');
  fridge.position.set(V.fridge.x, 0, 0.47); fridge.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(fridge);
  { const c = V.cab, fm = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.45 }), top = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.5 });
    const b = new THREE.Mesh(rbox(c.x1 - c.x0 - 0.004, 0.72, 0.56, 0.004), fm); b.position.set((c.x0 + c.x1) / 2, 0.1 + 0.36, 0.28); b.castShadow = b.receiveShadow = true; root.add(b);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0 - 0.02, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x3a3936, roughness: 0.7 })); plinth.position.set((c.x0 + c.x1) / 2, 0.05, 0.25); root.add(plinth);
    const wt = new THREE.Mesh(rbox(c.x1 - c.x0, 0.038, 0.6, 0.004), top); wt.position.set((c.x0 + c.x1) / 2, 0.82 + 0.019, 0.3); wt.castShadow = wt.receiveShadow = true; root.add(wt);
    for (const y of [0.3, 0.62]) { const h = new THREE.Mesh(rbox(0.16, 0.012, 0.02, 0.005), new THREE.MeshStandardMaterial({ color: 0x9a9a98, metalness: 0.8, roughness: 0.3 })); h.position.set((c.x0 + c.x1) / 2, y + 0.1, 0.57); root.add(h); } }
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

  const labels = buildLabels(camera);
  function apply(S) {
    door.position.y = S.doorGap ?? 0.003;
  }
  return { apply, labels, envMats: Object.values(M), expose: { room, V, W, door, grille, pot, stove } };
}
