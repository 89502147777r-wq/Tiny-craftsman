import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildRoom, W, rbox, ring, metreUV, pbr } from '../room.js';
import { stream, HOT, COLD } from '../air.js';
import { buildGlass } from '../glass.js';
import { buildLabels } from '../labels.js';
import { stateAt, DUR } from './film.js';
import { VENT_SOUND } from './sound.js';

// Series 2 «Разрез: не тянет вытяжка» (docs/ideas/razrez.md «Серия 2»): a flat cut like a dolls' house — the room with the window and
// the radiator (series 1's), the partition with its door, the kitchen with the stove, its exhaust grille under the ceiling and its
// channel (cut with the walls, its flue a dark hole). No ceiling, the walls cut at 2,7 m (their cut dark — the section), the slab's cut
// along the front; the cut stands on its plinth in the snow (the realist 2026-12-17: not hanging over a panorama shot from below).
export const series = { id: 'vent', DUR, stateAt, sound: VENT_SOUND, file: 'tiny-craftsman-razrez-vent.mp4' };

// the plan (m): the window wall's room face z = 0, the rooms toward +z, 3 m deep; the room x −1,9…1,5 (narrower than series 1's: both
// rooms in a 9:16 frame — the window 0,8 m from the partition); the partition 100 mm; the kitchen 2,4 m to 4,0. The door: a leaf 910 in
// its frame (jambs 30 mm, 3 mm round the leaf), the opening 1000 × 2070; the channel's box 270 × 140 in the kitchen's back corner, the
// grille 200 × 150 on it, its top 125 mm under the ceiling.
export const V = {
  depth: 3.0, h: W.wall.h,
  part: { x0: 1.5, x1: 1.6 }, door: { z0: 0.98, z1: 1.98, h: 2.07, jz0: 1.025, jz1: 1.941, top: 2.022, sill: 0.003 },
  kit: { x0: 1.6, x1: 4.0 },
  outer: { t: 0.5, side: 0.2 },             // (the outer wall's thickness — series 1's 500; the left wall 200)
  slab: 0.22, ground: -0.5, plinth: -0.8,   // (the floor slab's cut; the snow 0,28 m under it; the plinth's cut down to 0,8)
  chan: { x0: 3.73, x1: 4.0, z1: 0.14, flue: { x0: 3.79, x1: 3.95, z0: -0.07, z1: 0.08 } },
  grille: { x: 3.865, y: 2.5, w: 0.2, h: 0.15 },
  // (the kitchen's window over the worktop, 900 × 1300; the fridge by the partition, its front to the kitchen; two base cabinets under the
  // window, the stove by the channel; the clock over the window)
  kwin: { x0: 1.85, x1: 2.75, y0: 0.92, y1: 2.22 },
  fridge: { x: 1.97, z: 2.47 }, cab: { x0: 1.62, x1: 2.94 }, stove: { x: 3.34 }, clock: { x: 2.3, y: 2.46, r: 0.14 },
  // the supply valves Ø125 (their heads Ø160 × 50): low in the niche between the radiator's end and the niche's cheek (25 mm to each —
  // the radiator 1000 wide here), and the other place — high, 2,15 m, beside the window
  valve1: { x: 0.6, y: 0.47, z: -0.14 }, valve2: { x: -1.2, y: 2.15, z: 0 },
};

const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);
const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export async function buildScene(ctx) {
  const { scene, camera, sky, shade } = ctx;
  const room = await buildRoom(scene, { x1: V.part.x0, depth: V.depth, ceiling: false, rightWall: false, backWall: false });
  const M = room.M, root = new THREE.Group(); scene.add(root);
  shade.visible = false;   // (no ceiling — no ceiling lamp)
  // (the radiator 600 × 1000 — 71 % of the window: room for the valve in the niche beside it)
  room.radiator.scale.x = 1000 / 1200;
  // the outside: the snow under the house to the horizon, a soft winter sky (the panorama, shot from 1,7 m up, doesn't fit a camera 7 m
  // up looking down — its branches seen from below; the street lamp is the panorama's); the falling snow kept
  for (const o of ctx.outdoor) if (!o.isPoints) o.visible = false;
  // (the snow lit by the overcast sky: near white, the house's soft shadow on it)
  scene.background = new THREE.Color(0xe9eef3); scene.fog = new THREE.Fog(0xe9eef3, 30, 110);
  { const g = new THREE.PlaneGeometry(400, 400); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xb4bcc6, roughness: 0.95 })); m.position.y = V.ground; m.receiveShadow = true; scene.add(m); }
  // (the light's shadow box over both rooms)
  sky.target.position.set(1.6, 0.9, 1.4); Object.assign(sky.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); sky.shadow.camera.updateProjectionMatrix();
  const cut = new THREE.MeshStandardMaterial({ color: 0x2e2c2a, roughness: 0.9 });   // (the section: the cut through the walls and the slab)
  const box = (x0, x1, y0, y1, z0, z1, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const plaster = M.plaster, H = V.h, D = V.depth, oz = -V.outer.t;

  // ---- the section: the slab under both rooms, the plinth under it into the ground, the outer wall's cut top, the left wall
  box(W.wall.x0 - V.outer.side, V.kit.x1, -V.slab, -0.002, oz, D, cut);
  box(W.wall.x0 - V.outer.side, V.kit.x1, V.plinth, -V.slab, oz, D, cut);
  box(W.wall.x0 - V.outer.side, V.kit.x1, H, H + 0.01, oz, 0, cut);                     // (the window wall's cut, over the room and the kitchen)
  box(W.wall.x0 - V.outer.side, W.wall.x0 - 0.003, 0, H + 0.01, 0, D, cut);              // (the left wall: its face is the room's plaster)
  // ---- the partition with the door's opening (its faces plaster, its cut top and front dark)
  { const { x0, x1 } = V.part, d = V.door, mats = (front) => [plaster, plaster, cut, plaster, front ? cut : plaster, plaster];
    const seg = (z0, z1, y0, y1, front) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mats(front)); metreUV(m.geometry, 'z', 'y'); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m); };
    seg(0, d.z0, 0, H, false); seg(d.z1, D, 0, H, true); seg(d.z0, d.z1, d.h, H, false); }
  // ---- the kitchen: its back wall round its window (the room face plaster, the cut dark), its floor (ceramic tiles 300 × 300)
  const kw = V.kwin;
  { const wall = (x0, x1, y0, y1, top) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, -oz), [plaster, plaster, top ? cut : plaster, plaster, plaster, cut]); metreUV(m.geometry, 'x', 'y'); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, oz / 2); m.receiveShadow = true; m.castShadow = true; root.add(m); };
    wall(V.kit.x0, kw.x0, 0, H, true); wall(kw.x1, V.kit.x1, 0, H, true); wall(kw.x0, kw.x1, 0, kw.y0, false); wall(kw.x0, kw.x1, kw.y1, H, true); }
  { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#d9d6d0'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#b9b5ae'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 0, 3, 256);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 0.3, 1 / 0.3); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const g = new THREE.PlaneGeometry(V.kit.x1 - V.part.x0, D); g.rotateX(-Math.PI / 2); g.translate((V.part.x0 + V.kit.x1) / 2, 0, D / 2); metreUV(g, 'x', 'z');
    const f = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 })); f.receiveShadow = true; root.add(f);
    for (const [a, b] of [[V.kit.x0, kw.x0], [kw.x1, V.chan.x0]]) { const sk = new THREE.Mesh(rbox(b - a, 0.06, 0.016, 0.003), M.skirt); sk.position.set((a + b) / 2, 0.03, 0.008); root.add(sk); } }
  // the room's skirting along the partition (both sides of the door)
  for (const [a, b] of [[0, V.door.z0], [V.door.z1, D]]) { const sk = new THREE.Mesh(rbox(b - a, 0.06, 0.016, 0.003), M.skirt); sk.rotation.y = Math.PI / 2; sk.position.set(V.part.x0 - 0.008, 0.03, (a + b) / 2); root.add(sk); }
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

  // ---- the door: its frame (jambs and head 30 mm on the face, the partition's depth), the leaf (model) in it 3 mm off the frame at the
  // top and sides; the gap under it from the threshold (laminate | tile, 35 × 3 mm) — set by the film: the leaf's bottom trimmed, its top
  // never moves (the realist 2026-12-17); the casings 70 × 10 on both faces over the frame's mounting seams
  const d = V.door, dz = (d.jz0 + d.jz1) / 2;
  const door = await load('assets/models/razrez/door.glb');
  door.rotation.y = Math.PI / 2; door.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(door);
  // (the sawn-off strip: 17 × 910, the leaf's 40 mm thick, its colour; it drops off the foot to the floor on the room's side and fades)
  const stripM = new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.6, transparent: true }), strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.017, 0.91), stripM);
  strip.castShadow = true; strip.visible = false; root.add(strip);
  const setStrip = (o) => { const a = o?.a ?? 0, k = o?.k ?? 0; strip.visible = a > 0.01; if (!strip.visible) return; stripM.opacity = a;
    const x0 = (V.part.x0 + V.part.x1) / 2, x1 = V.part.x0 - 0.16, y0 = d.sill + 0.003 + 0.0085, y1 = 0.0085;
    strip.position.set(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + 0.05 * Math.sin(Math.PI * k), dz); strip.rotation.z = 0.35 * Math.sin(Math.PI * k); };   // (it lies on its 40 mm face, as sawn; a tilt as it drops)
  const setGap = (gap) => { const h = d.top - d.sill - gap; door.scale.y = h / 1.999; door.position.set((V.part.x0 + V.part.x1) / 2, d.sill + gap, dz); };
  setGap(0.003);
  { const fm = new THREE.MeshStandardMaterial({ color: 0xf1efea, roughness: 0.5 }), px = (V.part.x0 + V.part.x1) / 2, pw = V.part.x1 - V.part.x0;
    const jamb = (z0, z1, y0, y1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(pw, y1 - y0, z1 - z0), fm); m.position.set(px, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m); };
    jamb(d.jz0 - 0.03, d.jz0, 0, d.top + 0.033); jamb(d.jz1, d.jz1 + 0.03, 0, d.top + 0.033); jamb(d.jz0 - 0.03, d.jz1 + 0.03, d.top + 0.003, d.top + 0.033);
    const th = new THREE.Mesh(rbox(0.035, d.sill, d.jz1 - d.jz0, 0.001), new THREE.MeshStandardMaterial({ color: 0xa8a49c, roughness: 0.4, metalness: 0.5 })); th.position.set(px, d.sill / 2, dz); root.add(th);
    for (const x of [V.part.x0 - 0.005, V.part.x1 + 0.005]) {
      for (const z of [d.jz0 - 0.045, d.jz1 + 0.045]) { const s = new THREE.Mesh(rbox(0.01, d.top + 0.1, 0.07, 0.003), fm); s.rotation.y = Math.PI / 2; s.position.set(x, (d.top + 0.1) / 2, z); s.castShadow = true; root.add(s); }
      const t = new THREE.Mesh(rbox(d.jz1 - d.jz0 + 0.16, 0.07, 0.01, 0.003), fm); t.rotation.y = Math.PI / 2; t.position.set(x, d.top + 0.068, dz); t.castShadow = true; root.add(t); } }

  // ---- the kitchen's furniture: the fridge by the partition, base cabinets with their worktop under the window (its top flush with the
  // stove's cooktop: plinth 100 + carcass 770 + worktop 38 = 908), the stove with its hood
  const fridge = await load('assets/models/interior/fridge_steel.glb');
  fridge.rotation.y = Math.PI; fridge.position.set(V.fridge.x, 0, V.fridge.z);   // (the model's front is its −x)
  // (its steel reflects the room and the day — without a map it rendered black)
  fridge.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.envMap = scene.userData.env; o.material.envMapIntensity = 0.35; o.material.userData.env = 0.35; M['fridge_' + o.material.name] = o.material; } }); root.add(fridge);
  { const c = V.cab, fm = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.45 }), top = pbr('assets/textures/wood_table_worn', 0.8, { color: 0xc9b89f });
    const n = 2, cw = (c.x1 - c.x0) / n;
    for (let i = 0; i < n; i++) { const b = new THREE.Mesh(rbox(cw - 0.004, 0.77, 0.56, 0.004), fm); b.position.set(c.x0 + cw * (i + 0.5), 0.1 + 0.385, 0.28); b.castShadow = b.receiveShadow = true; root.add(b); }
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0 - 0.02, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x3a3936, roughness: 0.7 })); plinth.position.set((c.x0 + c.x1) / 2, 0.05, 0.25); root.add(plinth);
    const wg = new THREE.BoxGeometry(c.x1 - c.x0, 0.038, 0.6); metreUV(wg, 'x', 'z');
    const wt = new THREE.Mesh(wg, top); wt.position.set((c.x0 + c.x1) / 2, 0.87 + 0.019, 0.3); wt.castShadow = wt.receiveShadow = true; root.add(wt);
    const hm = new THREE.MeshStandardMaterial({ color: 0x9a9a98, metalness: 0.8, roughness: 0.3 });
    for (let i = 0; i < n; i++) for (const y of [0.3, 0.64]) { const h = new THREE.Mesh(rbox(0.16, 0.012, 0.02, 0.005), hm); h.position.set(c.x0 + cw * (i + 0.5), y + 0.1, 0.57); root.add(h); } }
  const stove = await load('assets/models/razrez/stove.glb');
  // (the model's front is its +x: turned to face the room, its back — the hood's too — to the wall)
  stove.rotation.y = -Math.PI / 2; stove.position.set(V.stove.x + 0.381, 0, 0.36); stove.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(stove);
  // (the hood's box: the stove's vertices above 1,35 m — the hood is part of the stove's meshes)
  const hood = new THREE.Box3(); root.updateMatrixWorld(true);
  { const v = new THREE.Vector3(); stove.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y > 1.35) hood.expandByPoint(v); } }); }
  const pot = await load('assets/models/razrez/pot.glb');
  // (on the front left burner)
  pot.position.set(V.stove.x - 0.16, 0.92, 0.52); pot.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(pot);

  // ---- the exhaust: the channel's box in the corner, cut at 2,7 m as the walls are (no chimney hanging over a cut without a roof): its
  // flue 160 × 150 a dark hole in the section, the air shown leaving up out of it; its side to the missing right wall — the section too;
  // the grille 200 × 150 on its kitchen face
  { const c = V.chan, f = c.flue, cm = [cut, plaster, cut, plaster, plaster, plaster];
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0, H, c.z1 - oz), cm); metreUV(m.geometry, 'x', 'y'); m.position.set((c.x0 + c.x1) / 2, H / 2, (oz + c.z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(f.x1 - f.x0, f.z1 - f.z0), new THREE.MeshBasicMaterial({ color: 0x0b0a0a })); hole.rotation.x = -Math.PI / 2; hole.position.set((f.x0 + f.x1) / 2, H + 0.012, (f.z0 + f.z1) / 2); root.add(hole); }
  const grille = new THREE.Group(); root.add(grille);
  { const g = V.grille, gm = new THREE.MeshStandardMaterial({ color: 0xf3f3f0, roughness: 0.45 }), z = V.chan.z1;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(g.w - 0.02, g.h - 0.02), new THREE.MeshBasicMaterial({ color: 0x1d1c1b })); back.position.set(g.x, g.y, z + 0.001); grille.add(back);
    // (a frame: four bars 10 mm proud; the louvres: 7 slats tilted down)
    for (const [w, h, x, y] of [[g.w, 0.012, 0, (g.h - 0.012) / 2], [g.w, 0.012, 0, -(g.h - 0.012) / 2], [0.012, g.h, (g.w - 0.012) / 2, 0], [0.012, g.h, -(g.w - 0.012) / 2, 0]]) { const b = new THREE.Mesh(rbox(w, h, 0.01, 0.002), gm); b.position.set(g.x + x, g.y + y, z + 0.005); grille.add(b); }
    for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(g.w - 0.02, 0.016, 0.0025), gm); s.rotation.x = -0.75; s.position.set(g.x, g.y - g.h / 2 + 0.022 + i * 0.0177, z + 0.007); grille.add(s); } }

  // ---- the clock over the kitchen's window (Ø 280): the sign the film runs fast once the air moves — half an hour in seconds
  const clock = new THREE.Group(); root.add(clock);
  const hands = {};
  { const c = V.clock, face = new THREE.Mesh(new THREE.CircleGeometry(c.r - 0.008, 48), new THREE.MeshStandardMaterial({ color: 0xf7f6f2, roughness: 0.6 })); face.position.z = 0.022; clock.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(c.r - 0.004, 0.008, 8, 48), new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.4, metalness: 0.3 })); rim.position.z = 0.022; clock.add(rim);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, 0.02, 48), new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.5 })); body.rotation.x = Math.PI / 2; body.position.z = 0.011; clock.add(body);
    const km = new THREE.MeshBasicMaterial({ color: 0x222222 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, k = new THREE.Mesh(new THREE.PlaneGeometry(i % 3 ? 0.006 : 0.01, i % 3 ? 0.016 : 0.026), km); k.position.set(Math.sin(a) * (c.r - 0.03), Math.cos(a) * (c.r - 0.03), 0.023); k.rotation.z = -a; clock.add(k); }
    for (const [n, len, w] of [['h', 0.07, 0.009], ['m', 0.105, 0.006]]) { const g = new THREE.PlaneGeometry(w, len); g.translate(0, len / 2 - 0.012, 0); const m = new THREE.Mesh(g, km); m.position.z = n === 'h' ? 0.024 : 0.025; clock.add(m); hands[n] = m; }
    clock.position.set(c.x, c.y, 0); clock.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }

  // ---- the supply valves: a head Ø160 × 50 off its wall plate, the air leaving through the ring between them (8–12 mm), its slider
  // under; seated by sliding 40 mm along its axis onto its sleeve (a click) — the realist 2026-12-17
  // (white, as they are; before it goes in its green phantom on its place — the game's placing ghost, the owner 2026-12-17: «тогда станет
  // понятнее, что это установка»), its Ø125 sleeve through the wall shown «x-ray» with the cold air in it
  const ghostMats = [];
  const valves = [V.valve1, V.valve2].map((v) => { const g = new THREE.Group(), vm = new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.45 });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.006, 48), vm); plate.rotation.x = Math.PI / 2; plate.position.z = 0.003; plate.castShadow = true; g.add(plate);
    const ringGap = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.01, 48), new THREE.MeshBasicMaterial({ color: 0x2c2b29 })); ringGap.rotation.x = Math.PI / 2; ringGap.position.z = 0.011; g.add(ringGap);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.034, 48), vm); cap.rotation.x = Math.PI / 2; cap.position.z = 0.033; cap.castShadow = true; g.add(cap);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.08, 0.006, 48), vm); face.rotation.x = Math.PI / 2; face.position.z = 0.053; g.add(face);
    const slider = new THREE.Mesh(rbox(0.022, 0.012, 0.012, 0.003), new THREE.MeshStandardMaterial({ color: 0xdcdcd8, roughness: 0.4 })); slider.position.set(0, -0.068, 0.056); g.add(slider);
    const depth = v.z - oz, sl = new THREE.Mesh(new THREE.CylinderGeometry(0.0625, 0.0625, depth, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fc4e8, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    // (fading out toward the room's face: seen from above it lies over the head — the head stays clear)
    { const c = document.createElement('canvas'); c.width = 1; c.height = 64; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#000'); gr.addColorStop(0.35, '#000'); gr.addColorStop(0.6, '#fff'); gr.addColorStop(1, '#fff'); x.fillStyle = gr; x.fillRect(0, 0, 1, 64); sl.material.alphaMap = new THREE.CanvasTexture(c); }
    sl.rotation.x = Math.PI / 2; sl.position.z = -depth / 2; sl.renderOrder = 5; g.add(sl); g.userData.sleeve = sl;
    ringGap.material.color.set(0x0f0f10); ringGap.scale.set(1.03, 1, 1.03);
    // (its soft contact shadow on the wall round the plate — a white head on a pale wall reads by it, as in life)
    { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 18, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      const ao = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      ao.position.set(v.x, v.y - 0.008, v.z + 0.0015); ao.renderOrder = 1; ao.visible = false; root.add(ao); g.userData.ao = ao; }
    g.position.set(v.x, v.y, v.z); g.userData.z = v.z; g.visible = false; root.add(g);
    // (the phantom: the same shape, the game's green, see-through, on the seated place)
    const gm = new THREE.MeshBasicMaterial({ color: 0x35d06a, transparent: true, opacity: 0, depthWrite: false }); ghostMats.push(gm);
    const ghost = g.clone(true); ghost.traverse((o) => { if (o.isMesh) { o.material = gm; o.castShadow = false; o.renderOrder = 6; } }); ghost.visible = false; root.add(ghost); g.userData.ghost = ghost;
    return g; });

  // ---- the paper strip (the household test: thin paper 30 × 180 mm, taped to the wall 30 mm over the grille, over the frame's top bar,
  // hanging down over the louvres; pale yellow note paper — white on the white grille is lost): no draft — straight down, 10 mm off them (the bar), swaying slowly; the draft — drawn onto the
  // louvres, its tip trembling. Its shape set per frame (a strip of 12 rows)
  const PN = 12, pg = new THREE.PlaneGeometry(0.03, 0.18, 1, PN);
  const paper = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0xf3e6a0, roughness: 0.85, side: THREE.DoubleSide })); paper.castShadow = true; paper.frustumCulled = false; root.add(paper);   // (its shape is set per frame: its first bounds — at the origin — would cull it)
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.016), new THREE.MeshStandardMaterial({ color: 0xd8d2b8, roughness: 0.6, transparent: true, opacity: 0.85 })); root.add(tape);
  const PX = V.grille.x + 0.045, gTop = V.grille.y + V.grille.h / 2, gz = V.chan.z1;
  tape.position.set(PX, gTop + 0.03, gz + 0.0012);
  // (along the strip s 0…0.18 from its taped end: 0…0.03 on the wall down to the bar, 0.03…0.04 over the bar, then the hanging part);
  // returns its foot's distance from the wall (m)
  function setPaper(draft, t) {
    const p = pg.attributes.position, sway = 0.026 * Math.sin(t * 2 * Math.PI * 0.3), flut = Math.sin(t * 2 * Math.PI * 4.6) + 0.4 * Math.sin(t * 2 * Math.PI * 6.1 + 1);
    let bottom = 0;
    for (let i = 0; i < p.count; i++) { const row = Math.floor(i / 2), s = row * 0.18 / PN, xo = i % 2 ? 0.015 : -0.015;   // (the plane's vertices: two a row, top to foot — not read back: they hold last frame's)
      let y, z;
      if (s <= 0.03) { y = gTop + 0.03 - s; z = 0.001 + 0.003 * sm(s / 0.03); }
      else if (s <= 0.04) { y = gTop - (s - 0.03) * 0.3; z = 0.004 + (s - 0.03) * 0.7; }
      else { const h = s - 0.04; y = gTop - 0.003 - h;
        const free = 0.011 + h * sway;                                                            // (straight down off the bar, swaying ±1,5°)
        const tip = Math.max(0, (h - 0.1) / 0.04), on = 0.0085 - 0.0005 * sm(h / 0.03) + 0.004 * tip * flut;   // (on the louvres, the tip ±4 mm)
        z = free + (on - free) * draft; }
      p.setXYZ(i, PX + xo, y, gz + z); if (row === PN) bottom = z; }
    p.needsUpdate = true; pg.computeVertexNormals(); return bottom;
  }

  // ---- the dew on both windows (series 1's film of drops): the kitchen's dries later — no radiator under it
  const glass = buildGlass(scene, room.glassRects), kGlass = buildGlass(scene, [kRect]);
  const fog = new THREE.Color(0.93, 0.95, 0.97), LD = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();

  // ---- the air: arrows (series 1's): the colour its temperature — blue outside, warm over the radiator, pale as room air (never red;
  // pale or cold wherever it goes down); their speed the air's (the jet 0,3, under the door ≈ 0,9, the grille fast)
  const A = new THREE.Group(); scene.add(A);
  const g = V.grille, fx = (V.chan.flue.x0 + V.chan.flue.x1) / 2, fz = (V.chan.flue.z0 + V.chan.flue.z1) / 2;
  // (into the grille 75 mm left of the paper (taped at +45 mm) — the realist: the arrows don't lie over the payoff)
  const up = [[g.x - 0.03, g.y, gz + 0.02], [fx, g.y, fz], [fx, g.y + 0.25, fz], [fx, H + 0.2, fz], [fx, H + 0.7, fz]];   // (into the grille, up the flue, out of the cut)
  const PALE = [0xffe2a8, 0xffe9bd, 0xfff0d2, 0xfff4dc];
  const v1 = V.valve1, v2 = V.valve2, fy = d.sill + 0.01;
  const gl0 = room.glassRects[0], gl1 = room.glassRects[1];
  // the cold through the windows' seals (4–6 places round each sash): in at the seal, down the glass 50–100 mm off it, over the sill's nose
  const leakPath = (x, y, z0, sillTop, nose) => [[x, y, z0], [x, y - 0.06, z0 + 0.06], [x, Math.max(sillTop + 0.12, y - 0.5), z0 + 0.07], [x, sillTop + 0.02, z0 + 0.1], [x, sillTop + 0.02, nose - 0.04], [x, sillTop - 0.06, nose + 0.06], [x, sillTop - 0.35, nose + 0.12]];
  const sT = W.sill.top;
  const leaks = [[gl0.x0 + 0.15, gl0.y1 + 0.03], [gl1.x1 - 0.15, gl1.y1 + 0.03], [gl0.x0 - 0.03, 1.75], [gl1.x1 + 0.03, 1.75], [(gl0.x0 + gl0.x1) / 2, gl0.y0 - 0.03], [(gl1.x0 + gl1.x1) / 2, gl1.y0 - 0.03]]
    .map(([x, y]) => leakPath(x, y, -0.25, sT, W.sill.z1))
    .concat([[(kRect.x0 + kRect.x1) / 2, kRect.y1 + 0.03], [kRect.x1 + 0.03, 1.7]].map(([x, y]) => leakPath(x, y, -0.25, kw.y0, 0.03)));
  const S = {
    // the wrong take: the channel draws 2–5 m³/h — a trickle (thin, slow, faint); the cold threads through the seals
    // the cold in through each valve's sleeve, from the street (inside the wall — drawn with the sleeve «x-ray»)
    sleeve: [v1, v2].map((v) => stream(0, [[v.x, v.y, oz - 0.15], [v.x, v.y, (oz + v.z) / 2 - 0.05], [v.x, v.y, v.z - 0.12]], { v: 0.35, ramp: COLD, half: 0.045, sp: 0.22, L: 0.12 })),
    weak: [stream(0, [[3.3, 2.38, 0.6], [3.6, 2.5, 0.4], ...up], { v: 0.06, ramp: PALE, half: 0.035, sp: 0.5, L: 0.14 })],
    leak: leaks.map((p) => stream(0, p, { v: 0.15, ramp: COLD, half: 0.03, sp: 0.5, L: 0.12 })),
    // the right take, in three parts: the room (out of the low valve, up along the radiator's end, under the sill to its nose, up the
    // glass to 2,2, under the ceiling into the room, down by the partition to the door's foot); under the door (fast, 16 mm high); the
    // kitchen (low across, up past the stove, under the ceiling into the grille, up the flue)
    room: [stream(0, [[v1.x, v1.y, v1.z + 0.055], [v1.x - 0.02, 0.6, -0.07], [v1.x - 0.05, 0.7, -0.03], [v1.x - 0.1, 0.74, 0.1], [v1.x - 0.14, 0.75, W.sill.z1 + 0.03], [v1.x - 0.16, 1.0, W.sill.z1 + 0.06], [v1.x - 0.18, 1.7, 0.3], [v1.x - 0.2, 2.2, 0.28], [0.5, 2.44, 0.55], [0.85, 2.45, 0.95], [1.0, 2.1, 1.35], [0.95, 1.1, 1.6], [0.98, 0.2, 1.62], [1.15, 0.025, 1.55], [1.38, 0.012, dz]],
      { v: 0.3, ramp: [COLD[0], COLD[3], HOT[2], PALE[2]], stops: [0, 0.04, 0.1, 0.34], half: 0.09, sp: 0.45, L: 0.2 })],
    door: [stream(0, [[1.36, fy, dz], [1.55, fy, dz], [1.78, fy, dz]], { v: 0.5, ramp: PALE, half: 0.008, sp: 0.12, L: 0.07 })],
    kitchen: [stream(0, [[1.8, 0.03, dz], [2.3, 0.06, 1.3], [2.75, 0.1, 1.0], [3.1, 0.12, 0.8]], { v: 0.4, ramp: PALE, half: 0.08, sp: 0.42, L: 0.2 }),
      stream(0, [[3.18, 1.12, 0.52], [3.18, 1.4, 0.52], [3.18, 1.43, 0.6], [3.2, 1.75, 0.64], [3.3, 2.3, 0.6], [3.5, 2.47, 0.45], [3.7, 2.5, 0.3], ...up],
      { v: 0.45, ramp: [HOT[3], PALE[1], PALE[2], PALE[3]], stops: [0, 0.3, 0.6, 1], half: 0.08, sp: 0.42, L: 0.2 })],
    strong: [stream(0, [[3.45, 2.5, 0.45], [3.7, 2.5, 0.28], ...up], { v: 0.5, ramp: PALE, half: 0.08, sp: 0.36, L: 0.2 })],
    // the high valve: up 0,2–0,3 off its head, 0,5–1 m along the ceiling, then down — blue to pale, never warm-coloured
    high: [stream(0, [[v2.x, v2.y, v2.z + 0.06], [v2.x, 2.38, 0.12], [v2.x + 0.3, 2.47, 0.55], [v2.x + 0.6, 2.45, 1.0], [v2.x + 0.9, 2.0, 1.4], [v2.x + 1.2, 1.5, 1.7]],
      { v: 0.3, ramp: [COLD[0], COLD[2], PALE[2], PALE[3]], stops: [0.1, 0.3, 0.6, 1], half: 0.07, sp: 0.4, L: 0.2 })],
  };
  for (const k in S) for (const st of S[k]) A.add(st.mesh);
  const setA = (list, t, a, head = 1) => { for (const st of list) { st.u.uT.value = t; st.u.uAlpha.value = a; st.u.uHead.value = head >= 1 ? 99 : st.len * head; st.mesh.visible = a > 0.01 && head > 0; } };

  // ---- the steam off the pot (its lid shut: out round the rim): soft puffs carried by the air. The plume rises straight; under the
  // switched-off hood it spreads along the hood's underside and spills off its front edge; dense the first 0,4 m over the lid, then the
  // drops evaporate (≤ 30 % by 0,7 m). Up at the ceiling (no draft): the humid air spreads out under it and stays — shown faint (a
  // convention: the humid air itself isn't seen). The draft: the layer under the ceiling flows to the grille along the ceiling — the
  // grille draws nothing from afar (1/r²). Each puff's place is a function of the film's time (any frame drawn alone is right)
  const N = 260, sp = new Float32Array(N * 3), sa = new Float32Array(N), ss = new Float32Array(N);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('a', new THREE.BufferAttribute(sa, 1)); sg.setAttribute('sz', new THREE.BufferAttribute(ss, 1));
  const steamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 1000 } },
    vertexShader: 'attribute float a; attribute float sz; varying float vA; uniform float uPx; void main() { vA = a; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * sz / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float k = exp(-r * r * 3.0) * (1.0 - smoothstep(0.85, 1.0, r)); gl_FragColor = vec4(vec3(0.97), k * vA); if (gl_FragColor.a < 0.003) discard; }' });
  const steam = new THREE.Points(sg, steamM); steam.frustumCulled = false; steam.renderOrder = 7; scene.add(steam);
  const R = (() => { let s7 = 0x7e57a11; return () => { s7 = (s7 * 1664525 + 1013904223) >>> 0; return s7 / 4294967296; }; })();
  const lidY = pot.position.y + 0.165, LIFE = 10, hb = hood, under = (x, z) => !hb.isEmpty() && x > hb.min.x - 0.02 && x < hb.max.x + 0.02 && z < hb.max.z + 0.02;
  const puffs = Array.from({ length: N }, (_, i) => { const r = [R(), R(), R(), R(), R(), R()], a = r[0] * Math.PI * 2;
    const x0 = pot.position.x + Math.cos(a) * 0.12, z0 = pot.position.z + Math.sin(a) * 0.12;
    // (its way up: straight to the hood's underside, along it to its front edge and off it, on up to 2,35; or straight up to 2,35)
    const hu = under(x0, z0), yh = hb.min.y - 0.03, zf = hb.max.z + 0.05 + 0.04 * r[1];
    const way = hu ? [[x0, lidY, z0, 0], [x0, yh, z0, 0.55], [x0 + (r[2] - 0.5) * 0.15, yh + 0.02, zf, 1.0], [x0 + (r[2] - 0.5) * 0.3, 2.35, zf + 0.1 * r[3], 1.9]]
      : [[x0, lidY, z0, 0], [x0 + (r[2] - 0.5) * 0.25, 2.35, z0 + 0.1 * r[3], 1.6]];
    // (where it settles with no draft: the kitchen's layer under the ceiling, more of it near the stove; its visible edge inside the
    // kitchen and under the cut)
    const to = [3.6 - 1.75 * Math.pow(r[4], 0.8), 2.3 + 0.24 * r[5], 0.2 + 2.6 * Math.pow(R(), 1.3)];
    if (to[0] > V.chan.x0 - 0.15 && to[2] < 0.35) to[2] = 0.35;
    return { e: i / N * LIFE, r, way, to }; });
  const along = (way, a) => { for (let k = 1; k < way.length; k++) if (a <= way[k][3]) { const p = way[k - 1], q = way[k], u = sm((a - p[3]) / (q[3] - p[3])); return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; } const l = way[way.length - 1]; return [l[0], l[1], l[2]]; };
  function steamAt(t, S2) {
    const mix = S2.draft ?? 0;
    puffs.forEach((p, i) => { const a = (((t - p.e) % LIFE) + LIFE) % LIFE, r = p.r, top = p.way[p.way.length - 1];
      const P = along(p.way, a), tr = top[3], h = P[1] - lidY;
      // no draft: out along the layer to its place (3–5 s) and it stays
      const u = sm((a - tr) / (3 + 2 * r[4]));
      const W0 = [P[0] + (p.to[0] - P[0]) * u, P[1] + (p.to[1] - P[1]) * u, P[2] + (p.to[2] - P[2]) * u];
      // the draft: up to the ceiling's layer (2,5), then along it to the grille at 0,35 m/s, in
      const dist = Math.hypot(g.x - top[0], gz - top[2]), tg = tr + 0.4 + dist / 0.35, v2k = sm((a - tr) / 0.4), w2 = sm((a - tr - 0.4) / (tg - tr - 0.4));
      const D0 = [top[0] + (g.x + (r[1] - 0.5) * 0.12 - top[0]) * w2, P[1] + (g.y + (r[2] - 0.5) * 0.08 - P[1]) * v2k, top[2] + (gz + 0.02 - top[2]) * w2];
      if (a < tr) { D0[0] = P[0]; D0[2] = P[2]; }
      for (let k = 0; k < 3; k++) sp[3 * i + k] = W0[k] + (D0[k] - W0[k]) * mix;
      const fadeIn = Math.min(1, a / 0.3), plume = a < tr ? 0.15 * (1 - 0.75 * sm((h - 0.4) / 0.35)) : 0;
      const layer = 0.035 * sm((a - tr + 0.3) / 0.6), endW = 1 - sm((a - LIFE + 1.2) / 1.2), endD = 1 - sm((w2 - 0.75) / 0.25);
      sa[i] = fadeIn * (plume + layer * (endW + (endD - endW) * mix));
      ss[i] = Math.min(0.3, 0.06 + 0.14 * Math.min(1, h / 0.8) + 0.12 * u * (1 - mix)); });
    sg.attributes.position.needsUpdate = sg.attributes.a.needsUpdate = sg.attributes.sz.needsUpdate = true;
  }

  const labels = buildLabels(camera);
  labels.add('nodraft', { at: [g.x - 0.02, g.y - 0.05, gz + 0.02], x: 0.06, dy: 0.1, title: 'No draft', sub: 'the paper just hangs', color: 'bad' });
  labels.add('outin', { at: [0.3, W.win.y0 + 0.5, -0.27], x: 0.06, dy: 0.3, title: 'Air out = air in', sub: 'but the windows are sealed', color: 'white' });
  labels.add('valve', { at: [v1.x, v1.y, v1.z + 0.06], x: 0.94, right: true, dy: 0.12, title: 'Supply valve', sub: 'Ø125 — by the radiator or 2 m up', color: 'cold' });
  labels.add('gap', { at: [V.part.x0, 0.01, dz], x: 0.06, dy: 0.12, title: 'Door gap', sub: '15–20 mm under the door', color: 'good' });
  // (v2: the hook's question and the ending's, at the top of the frame; the payoff's caption at the grille)
  labels.add('ask', { at: [0, 0, 0], top: 0.13, title: "Why isn't your\n*kitchen vent*\npulling?", hl: '#ffd23f' });
  labels.add('draws', { at: [g.x - 0.02, g.y - 0.05, gz + 0.02], x: 0.06, dy: 0.1, title: 'It draws', sub: 'the paper sticks to the grille', color: 'good' });
  labels.add('ask2', { at: [0, 0, 0], top: 0.13, title: 'Is there a gap\nunder\n*your door?*', hl: '#5fd37a' });
  const live = { paperGap: 0 };
  function apply(S2, t) {
    // (the window's glow and the snow's light up were made for series 1's closed room; the cut is lit from above — off, or the sill burns out)
    ctx.winGlow.intensity = 0; ctx.snowUp.intensity = 0;
    setGap(S2.doorGap ?? 0.003);
    valves.forEach((m, i) => { const k = S2.valves?.[i] ?? 0; m.visible = k > 0; m.position.z = m.userData.z + 0.04 * (1 - k); m.userData.ao.visible = k >= 1;
      const a = S2.ghost?.[i] ?? 0, gh = m.userData.ghost; gh.visible = a > 0.01; ghostMats[i].opacity = 0.5 * a * (0.75 + 0.25 * Math.sin(t * Math.PI * 3)); });
    live.paperGap = setPaper(S2.paper ?? 0, t);
    const ck = S2.clock ?? 0;   // (minutes past 18:40)
    hands.m.rotation.z = -((40 + ck) / 60) * Math.PI * 2; hands.h.rotation.z = -((6 + (40 + ck) / 60) / 12) * Math.PI * 2;
    setA(S.weak, t, 0.3 * (1 - (S2.draft ?? 0)));
    setA(S.leak, t, S2.leak ?? 0);
    const chain = 0.35 + 0.65 * (S2.chain ?? 1), ft = S2.flowT ?? t, hide = 1 - 0.7 * (S2.paperHide ?? 0);   // (weak before the gap; faint at the grille while the paper goes on)
    setA(S.room, ft, Math.min(1, (S2.flow ?? 0) * 3) * chain, S2.flow ?? 0);
    setA(S.door, t, S2.kflow > 0 ? 1 : 0, S2.kflow > 0 ? 1 : 0);
    setA(S.kitchen, t, Math.min(1, (S2.kflow ?? 0) * 3) * hide, S2.kflow ?? 0);
    setA(S.strong, t, (S2.draft ?? 0) * hide);
    setA(S.high, ft, Math.min(1, (S2.high ?? 0) * 3) * chain, S2.high ?? 0);
    setStrip(S2.strip);
    S.sleeve.forEach((st, i) => setA([st], t, (S2.valves?.[i] ?? 0) >= 1 ? 1 : 0));
    steamAt(t, S2);
    steamM.uniforms.uPx.value = ctx.renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    glass.set({ ...(S2.dew || {}), t, fog, fogA: 0.86, light: LD }); kGlass.set({ ...(S2.kdew || S2.dew || {}), t, fog, fogA: 0.86, light: LD });
  }
  return { apply, labels, envMats: Object.values(M), expose: { room, V, W, door, strip, grille, pot, stove, paper, valves, steam, glass, kGlass, clock, hands, hood, live, air: S } };
}
