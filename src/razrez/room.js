import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// «Разрез: потеют окна» — the room's corner with the window (docs/ideas/razrez.md). Metres, real sizes; the wall's room face at z = 0,
// the room toward +z, x along the wall. A two-sash PVC window 1400 × 1400 (a mullion between the sashes, the right one tilt-turn), the
// glass unit 4-10-4-10-4 (32 mm), in the wall 500 mm thick (block 400 + insulation 100), the frame 70 mm deep at the insulation's line;
// plastered reveals 260 mm from the frame to the room, splayed 30 mm a side; the PVC sill 20 mm, its nose R10, 250 mm out over the wall;
// a steel panel radiator type 22 600 × 1200 under it, 90 mm below the sill and 40 mm off the wall (the realist: the sill covers it).
export const W = {
  win: { x0: -0.70, x1: 0.70, y0: 0.88, y1: 2.28 },   // the frame's outer edge
  frame: { w: 0.062, z0: -0.33, z1: -0.26 },           // the frame's visible width, its depth (outside → room face)
  mull: 0.084,                                        // the mullion's width
  sash: { lap: 0.008, w: 0.074, z0: -0.325, z1: -0.248 },
  bead: { w: 0.02, z0: -0.272, z1: -0.249 },
  glass: [-0.2735, -0.2875, -0.3015],                 // the panes: the room's (its room face — where the dew is), the middle, the street's
  wall: { z0: -0.5, x0: -1.9, x1: 2.6, h: 2.7 },
  reveal: { splay: 0.03 },
  sill: { top: 0.88, t: 0.02, z0: -0.27, z1: 0.25, x0: -0.80, x1: 0.80, r: 0.01 },
  niche: { x: 0.70, z: -0.14 },                      // the radiator's niche under the window: 1400 wide, 140 deep, floor to the sill
  rad: { y0: 0.17, z: -0.10 },
  grille: { z: -0.03, w: 0.08, len: 0.9 },            // the sill's grille: white, 80 × 900, right over the radiator (the owner 2026-12-16: over it, not by the window)
};

// (a try of sizes from the address: ?sillZ= — the sill's nose, m from the wall)
{ const q = new URLSearchParams(location.search); if (q.get('sillZ')) W.sill.z1 = +q.get('sillZ'); }

// a box with rounded edges (PVC profiles, the sill): a rounded rectangle in x-y pushed along z, the edges along z bevelled
export function rbox(w, h, d, r = 0.003) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const b = Math.min(r, d / 3);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.6, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return g;
}
// a rectangular ring of profile (outer x0..x1, y0..y1; width w; z0..z1), four bars meeting in mitres (the PVC's welded corners)
export function ring(x0, y0, x1, y1, w, z0, z1, mat, r = 0.003) {
  const g = new THREE.Group(), d = z1 - z0, zc = (z0 + z1) / 2;
  const bar = (cx, cy, bw, bh) => { const m = new THREE.Mesh(rbox(bw, bh, d, r), mat); m.position.set(cx, cy, zc); m.castShadow = m.receiveShadow = true; g.add(m); };
  bar((x0 + x1) / 2, y0 + w / 2, x1 - x0, w); bar((x0 + x1) / 2, y1 - w / 2, x1 - x0, w);
  bar(x0 + w / 2, (y0 + y1) / 2, w, y1 - y0 - 2 * w + 0.002); bar(x1 - w / 2, (y0 + y1) / 2, w, y1 - y0 - 2 * w + 0.002);
  return g;
}
export function tex(url, rep, srgb) {
  const t = new THREE.TextureLoader().load(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// a PBR set (diff / nor_gl / arm) at a tile size in metres — the UVs below are in metres
export function pbr(dir, tile, extra = {}) {
  const rep = [1 / tile, 1 / tile];
  const arm = tex(dir + '/arm.jpg', rep);
  const { noMap, ...rest } = extra;
  return new THREE.MeshStandardMaterial({ map: noMap ? null : tex(dir + '/diff.jpg', rep, true), normalMap: tex(dir + '/nor_gl.jpg', rep), normalScale: new THREE.Vector2(noMap ? 0.35 : 1, noMap ? 0.35 : 1), roughnessMap: arm, aoMap: noMap ? null : arm, ...rest });
}
// UVs in metres for a flat geometry, from two of its axes
export function metreUV(g, a = 'x', b = 'y') {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[2 * i] = p['get' + a.toUpperCase()](i); uv[2 * i + 1] = p['get' + b.toUpperCase()](i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(uv.slice(), 2)); return g;
}

// opts (series 2 «Не тянет вытяжка» — a dolls' house cut: no ceiling, the room 3 m deep, its right wall a partition built by the series):
// depth (m), ceiling, rightWall, backWall
export async function buildRoom(scene, opts = {}) {
  const O = { depth: 6.5, ceiling: true, rightWall: true, backWall: true, ...opts };
  const root = new THREE.Group(); scene.add(root);
  const M = {
    pvc: new THREE.MeshStandardMaterial({ color: 0xf3f3ef, roughness: 0.32 }),
    gasket: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.7 }),
    spacer: new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.35, metalness: 0.8 }),
    sill: new THREE.MeshPhysicalMaterial({ color: 0xf4f4f1, roughness: 0.4, clearcoat: 0.15, clearcoatRoughness: 0.3 }),   // (semi-matt PVC: the water on it shows by its sparks and dark rim — the realist)
    plaster: pbr('assets/textures/painted_plaster_wall', 1.2, { color: 0xe9e6df, noMap: true }),   // (painted white: the texture's relief only)
    reveal: pbr('assets/textures/painted_plaster_wall', 1.2, { color: 0xeeece6, side: THREE.DoubleSide, noMap: true }),
    ceil: new THREE.MeshStandardMaterial({ color: 0xf4f3f0, roughness: 0.95 }),
    floor: pbr('assets/textures/laminate_floor_02', 1.6),
    skirt: new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.45 }),
    outer: new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.9, side: THREE.DoubleSide }),
    tin: new THREE.MeshStandardMaterial({ color: 0x5b4a3c, roughness: 0.45, metalness: 0.6 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xf6f8fc, roughness: 0.85 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xe3efe8, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.055, depthWrite: false, envMapIntensity: 1.2 }),
  };
  // (the outdoor HDRI is for what shines — glass, PVC, the sill's gloss; the matt surfaces take the room's light only)
  // (three takes scene.environment for every material at the scene's intensity — so it is not set: the shiny ones get it as their own map)
  const env = scene.userData.env;
  for (const [k, i] of [['pvc', 0.25], ['sill', 0.35], ['glass', 1.2], ['spacer', 0.8], ['tin', 0.6]]) { M[k].envMap = env; M[k].envMapIntensity = i; M[k].userData.env = i; }
  const { win, frame, sash, bead, reveal, sill, rad } = W, wall = O.x1 ? { ...W.wall, x1: O.x1 } : W.wall;   // (?x1: a narrower room)

  // ---- the walls, the floor, the ceiling (the room's corner: the window wall and the left wall at x0)
  const ox = win.x1 + reveal.splay, oy0 = sill.top - sill.t, oy1 = win.y1 + 0.01 + reveal.splay, nx = W.niche.x, nz = W.niche.z;
  { // (the wall's face: round the window's opening and the niche under it, one notch from the floor)
    const s = new THREE.Shape(); s.moveTo(wall.x0, 0); s.lineTo(-nx, 0); s.lineTo(-nx, oy0); s.lineTo(-ox, oy0); s.lineTo(-ox, oy1); s.lineTo(ox, oy1); s.lineTo(ox, oy0);
    s.lineTo(nx, oy0); s.lineTo(nx, 0); s.lineTo(wall.x1, 0); s.lineTo(wall.x1, wall.h); s.lineTo(wall.x0, wall.h); s.lineTo(wall.x0, 0);
    const g = metreUV(new THREE.ShapeGeometry(s)); const m = new THREE.Mesh(g, M.plaster); m.receiveShadow = true; root.add(m);
    // the niche: its back wall and its sides (the sill is its top)
    const nb = metreUV(new THREE.PlaneGeometry(2 * nx, oy0)); const nm = new THREE.Mesh(nb, M.plaster); nm.position.set(0, oy0 / 2, nz); nm.receiveShadow = true; root.add(nm);
    for (const sx of [-1, 1]) { const g2 = metreUV(new THREE.PlaneGeometry(-nz, oy0), 'x', 'y'); const m2 = new THREE.Mesh(g2, M.reveal); m2.rotation.y = -sx * Math.PI / 2; m2.position.set(sx * nx, oy0 / 2, nz / 2); m2.receiveShadow = true; root.add(m2); }
    const sk0 = new THREE.Mesh(rbox(2 * nx, 0.06, 0.016, 0.003), M.skirt); sk0.position.set(0, 0.03, nz + 0.008); root.add(sk0);
    // the reveals: from the frame (its room face, 10 mm over its edge) out to the wall's face, splayed
    const fx = win.x1 - 0.01, fy = win.y1 - 0.01, fz = frame.z1;
    const quad = (a, b, c, d) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals();
      // (UVs in metres: along the reveal and across it)
      const p = g.attributes.position, uv = []; for (let i = 0; i < p.count; i++) { const along = Math.abs(p.getX(i)) > fx - 0.02 && Math.abs(p.getY(i) - 1.5) < 1 && Math.abs(p.getX(i)) > 0.5 ? p.getY(i) : p.getX(i); uv.push(along, p.getZ(i)); }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
      const m = new THREE.Mesh(g, M.reveal); m.receiveShadow = true; m.castShadow = true; root.add(m); return m; };
    const L = [-fx, sill.top, fz], Lt = [-fx, fy, fz], Lw = [-ox, sill.top, 0], Ltw = [-ox, oy1, 0];
    const R = [fx, sill.top, fz], Rt = [fx, fy, fz], Rw = [ox, sill.top, 0], Rtw = [ox, oy1, 0];
    root.userData.revealL = quad(L, Lw, Ltw, Lt);      // (faces +x: wound so)
    root.userData.revealR = quad(R, Rt, Rtw, Rw);
    quad(Lt, Ltw, Rtw, Rt);                            // the top one
    // the wall's thickness below the sill (hidden by it) and outside the frame (seen through the glass): the outer reveals
    const oz = wall.z0, ex = win.x1 + 0.02;
    const outerQ = (a, b, c, d) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); root.add(new THREE.Mesh(g, M.outer)); };
    outerQ([-ex, win.y0 - 0.02, oz], [-ex, win.y0 - 0.02, frame.z0], [-ex, win.y1 + 0.02, frame.z0], [-ex, win.y1 + 0.02, oz]);
    outerQ([ex, win.y0 - 0.02, oz], [ex, win.y1 + 0.02, oz], [ex, win.y1 + 0.02, frame.z0], [ex, win.y0 - 0.02, frame.z0]);
    outerQ([-ex, win.y1 + 0.02, oz], [-ex, win.y1 + 0.02, frame.z0], [ex, win.y1 + 0.02, frame.z0], [ex, win.y1 + 0.02, oz]);
    // the outer wall's face round the opening (seen past the reveals' edge, a little)
    { const s2 = new THREE.Shape(); const top2 = O.ceiling ? 3.5 : wall.h; s2.moveTo(-3, -0.5); s2.lineTo(3, -0.5); s2.lineTo(3, top2); s2.lineTo(-3, top2); s2.lineTo(-3, -0.5);   // (cut: no higher than the walls)
      const h2 = new THREE.Path(); h2.moveTo(-ex, win.y0 - 0.02); h2.lineTo(-ex, win.y1 + 0.02); h2.lineTo(ex, win.y1 + 0.02); h2.lineTo(ex, win.y0 - 0.02); h2.lineTo(-ex, win.y0 - 0.02); s2.holes.push(h2);
      const m2 = new THREE.Mesh(new THREE.ShapeGeometry(s2), M.outer); m2.position.z = oz; m2.rotation.y = Math.PI; m2.scale.x = -1; root.add(m2); }
    // the left wall (the room's corner), the floor, the ceiling
    const D = O.depth;   // (the room's depth: the far shot stands inside it — a closed room, no street seen past a missing wall)
    const lw = metreUV(new THREE.PlaneGeometry(D, wall.h), 'z', 'y'); const lm = new THREE.Mesh(lw, M.plaster); lm.rotation.y = Math.PI / 2; lm.position.set(wall.x0, wall.h / 2, D / 2); lm.receiveShadow = true; root.add(lm);
    const rw = metreUV(new THREE.PlaneGeometry(D, wall.h), 'z', 'y'); const rm = new THREE.Mesh(rw, M.plaster); rm.rotation.y = -Math.PI / 2; rm.position.set(wall.x1, wall.h / 2, D / 2); rm.receiveShadow = true; rm.visible = O.rightWall; root.add(rm);
    const bw = metreUV(new THREE.PlaneGeometry(wall.x1 - wall.x0, wall.h)); const bm = new THREE.Mesh(bw, M.plaster); bm.rotation.y = Math.PI; bm.position.set((wall.x0 + wall.x1) / 2, wall.h / 2, D); bm.visible = O.backWall; root.add(bm);
    const fg = new THREE.PlaneGeometry(wall.x1 - wall.x0, D); fg.rotateX(-Math.PI / 2); fg.translate((wall.x0 + wall.x1) / 2, 0, D / 2); metreUV(fg, 'x', 'z');
    const fm = new THREE.Mesh(fg, M.floor); fm.receiveShadow = true; root.add(fm);
    const cg = new THREE.PlaneGeometry(wall.x1 - wall.x0, D); cg.rotateX(Math.PI / 2); cg.translate((wall.x0 + wall.x1) / 2, wall.h, D / 2); if (O.ceiling) root.add(new THREE.Mesh(cg, M.ceil));
    // the skirting: 60 × 16 mm along both walls
    for (const [a, b] of [[wall.x0, -nx], [nx, wall.x1]]) { const sk1 = new THREE.Mesh(rbox(b - a, 0.06, 0.016, 0.003), M.skirt); sk1.position.set((a + b) / 2, 0.03, 0.008); root.add(sk1); }
    for (const [x, sx] of O.rightWall ? [[wall.x0 + 0.008, 1], [wall.x1 - 0.008, -1]] : [[wall.x0 + 0.008, 1]]) { const sk2 = new THREE.Mesh(rbox(D, 0.06, 0.016, 0.003), M.skirt); sk2.rotation.y = Math.PI / 2; sk2.position.set(x, 0.03, D / 2); root.add(sk2); }
  }

  // ---- the window
  const winG = new THREE.Group(); root.add(winG);
  winG.add(ring(win.x0, win.y0, win.x1, win.y1, frame.w, frame.z0, frame.z1, M.pvc, 0.004));
  const iy0 = win.y0 + frame.w, iy1 = win.y1 - frame.w, ix0 = win.x0 + frame.w, ix1 = win.x1 - frame.w, mh = W.mull / 2;
  { const m = new THREE.Mesh(rbox(W.mull, iy1 - iy0 + 0.002, frame.z1 - frame.z0, 0.004), M.pvc); m.position.set(0, (iy0 + iy1) / 2, (frame.z0 + frame.z1) / 2); m.castShadow = m.receiveShadow = true; winG.add(m); }
  // the sashes: each laps the frame / mullion by 8 mm; in each the bead, its gasket, the glass unit (three panes, the spacers)
  const glassRects = [];
  for (const [a, b] of [[ix0, -mh], [mh, ix1]]) {
    const sx0 = a - sash.lap, sx1 = b + sash.lap, sy0 = iy0 - sash.lap, sy1 = iy1 + sash.lap;
    winG.add(ring(sx0, sy0, sx1, sy1, sash.w, sash.z0, sash.z1, M.pvc, 0.004));
    // (the gasket between the sash and the frame: a dark line round the sash, just behind its face)
    winG.add(ring(sx0 - 0.002, sy0 - 0.002, sx1 + 0.002, sy1 + 0.002, 0.004, sash.z1 - 0.02, sash.z1 - 0.008, M.gasket, 0.001));
    const bx0 = sx0 + sash.w, bx1 = sx1 - sash.w, by0 = sy0 + sash.w, by1 = sy1 - sash.w;
    winG.add(ring(bx0, by0, bx1, by1, bead.w, bead.z0, bead.z1, M.pvc, 0.005));
    const gx0 = bx0 + bead.w, gx1 = bx1 - bead.w, gy0 = by0 + bead.w, gy1 = by1 - bead.w;
    winG.add(ring(gx0 - 0.001, gy0 - 0.001, gx1 + 0.001, gy1 + 0.001, 0.004, W.glass[0] + 0.0005, bead.z0 + 0.004, M.gasket, 0.0015));
    // the spacers in the unit: 6 mm of the aluminium frame seen past the bead, in both gaps
    for (const z of [(W.glass[0] + W.glass[1]) / 2, (W.glass[1] + W.glass[2]) / 2]) winG.add(ring(gx0 - 0.004, gy0 - 0.004, gx1 + 0.004, gy1 + 0.004, 0.01, z - 0.005, z + 0.005, M.spacer, 0.001));
    for (const z of W.glass) { const g = new THREE.PlaneGeometry(gx1 - gx0 + 0.03, gy1 - gy0 + 0.03); const m = new THREE.Mesh(g, M.glass); m.position.set((gx0 + gx1) / 2, (gy0 + gy1) / 2, z); m.renderOrder = 2; winG.add(m); }
    glassRects.push({ x0: gx0, x1: gx1, y0: gy0, y1: gy1, z: W.glass[0] });
  }
  // the handles: both sashes open (tilt-turn, each on its mullion side, a little under the middle), levers down (the realist: a sash
  // without a handle doesn't exist)
  for (const hx of [mh + 0.035, -mh - 0.035]) { const hy = iy0 + (iy1 - iy0) * 0.45, z = sash.z1;
    const base = new THREE.Mesh(rbox(0.03, 0.075, 0.012, 0.006), M.pvc); base.position.set(hx, hy, z + 0.006); base.castShadow = true; winG.add(base);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.022, 16), M.pvc); neck.rotation.x = Math.PI / 2; neck.position.set(hx, hy + 0.012, z + 0.022); winG.add(neck);
    const lever = new THREE.Mesh(rbox(0.018, 0.12, 0.011, 0.005), M.pvc); lever.position.set(hx, hy + 0.012 - 0.055, z + 0.033); lever.castShadow = true; winG.add(lever); }

  // ---- the sill: PVC 20 mm, the nose R10, into the frame's groove behind, 250 mm out over the wall, 80 mm past the reveals a side
  { const s = new THREE.Shape(), d = sill.z1 - sill.z0, t = sill.t, r = sill.r;
    // (its section in z-y: the nose rounded on the room's side)
    s.moveTo(0, 0); s.lineTo(d - r, 0); s.quadraticCurveTo(d, 0, d, r); s.lineTo(d, t - r); s.quadraticCurveTo(d, t, d - r, t); s.lineTo(0, t); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: sill.x1 - sill.x0, bevelEnabled: false, curveSegments: 6 });
    g.rotateY(-Math.PI / 2); g.translate(sill.x1, sill.top - t, sill.z0);   // (shape x → z, extrude z → −x)
    // (UVs in metres along x and z, for its faint grain and later the decals)
    const m = new THREE.Mesh(g, M.sill); m.castShadow = m.receiveShadow = true; root.add(m);
    // the end caps: the same white, 3 mm proud
    for (const x of [sill.x0 - 0.003, sill.x1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.003, t + 0.002, d + 0.002), M.pvc); c.position.set(x + 0.0015, sill.top - t / 2, sill.z0 + d / 2); root.add(c); }
  }
  // ---- outside: the steel flashing (отлив) sloped 10° outward, 40 mm over the wall, its snow cap 30–80 mm (the realist)
  const outside = new THREE.Group(); root.add(outside);
  { const len = 0.25, x = win.x1 + 0.03, slope = 0.17;
    const g = new THREE.BoxGeometry(2 * x, 0.0008, len); const m = new THREE.Mesh(g, M.tin); m.rotation.x = slope; m.position.set(0, win.y0 - 0.012 - Math.sin(slope) * len / 2, frame.z0 - len / 2 + 0.01); m.receiveShadow = true; outside.add(m);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(2 * x, 0.025, 0.001), M.tin); lip.position.set(0, win.y0 - 0.012 - Math.sin(slope) * len - 0.012, frame.z0 - len + 0.01); outside.add(lip);
    // the snow on it: a heaped strip, thicker in the middle of its run, rounded, drifted against the frame
    const n = 64, pos = [], idx = [];
    const H = (u) => 0.03 + 0.045 * Math.pow(Math.sin(Math.PI * u), 0.6);
    for (let i = 0; i <= n; i++) { const u = i / n, xx = -x + 2 * x * u, h = H(u) * (0.92 + 0.08 * Math.sin(u * 37.1) * Math.sin(u * 11.3));
      for (let j = 0; j <= 8; j++) { const v = j / 8, zz = frame.z0 - 0.005 - v * (len - 0.02), base = win.y0 - 0.012 - Math.sin(slope) * (v * len) + 0.001;
        const top = base + h * Math.sqrt(Math.max(0, 1 - Math.pow(v * 1.05 - 0.02, 4))) * (1 - 0.25 * v) + (j === 0 ? 0.01 : 0);
        pos.push(xx, top, zz); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j, b = a + 9; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, M.snow); sm.receiveShadow = true; outside.add(sm); }

  // ---- the radiator (steel panel type 22, 600 × 1200; model CC BY, CREDITS.md)
  const gl = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('assets/models/razrez/radiator.glb');
  const radG = gl.scene; radG.position.set(0, rad.y0, rad.z);
  radG.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material) { o.material.roughness = 0.38; o.material.color?.setHex(0xfffbf4); o.material.envMap = env; o.material.envMapIntensity = 0.15; o.material.userData.env = 0.15; M.radiator = o.material; } } });
  root.add(radG);
  // ---- the sill's brackets (the realist: a hollow PVC sill over a niche and its overhang is held — white steel angles 20 × 2,5 mm
  // every 500–600 mm, screwed to the niche's back wall, out to 50 mm short of the nose)
  { const bm = new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.45, metalness: 0.2 }), y = sill.top - sill.t, nz = W.niche.z, z1 = sill.z1 - 0.05;
    for (const x of [-0.55, 0, 0.55]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.02, z1 - nz), bm); arm.position.set(x, y - 0.01, (nz + z1) / 2); arm.castShadow = true; root.add(arm);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.0025, z1 - nz), bm); top.position.set(x, y - 0.00125, (nz + z1) / 2); root.add(top);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.0025), bm); leg.position.set(x, y - 0.04, nz + 0.00125); root.add(leg); } }
  // ---- the sill's grille (white plastic, 80 × 900, transverse ribs 3 mm every 9 mm — 55–65 % open, the realist), over a slot cut
  // through the sill: the slot's dark depth seen between its ribs
  const grille = new THREE.Group(); grille.visible = false; root.add(grille);
  { const g = W.grille, y = sill.top, gm = new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.4 });
    gm.envMap = scene.userData.env; gm.envMapIntensity = 0.25;
    const rim = ring(-g.len / 2, -g.w / 2, g.len / 2, g.w / 2, 0.008, 0, 0.004, gm, 0.002); rim.rotation.x = -Math.PI / 2; rim.position.set(0, y, g.z); grille.add(rim);
    const inner = g.len - 0.016, n = Math.floor(inner / 0.009);
    const rib = new THREE.InstancedMesh(new THREE.BoxGeometry(0.003, 0.006, g.w - 0.014), gm, n);
    const mx = new THREE.Matrix4(); for (let i = 0; i < n; i++) { mx.makeTranslation(-inner / 2 + (i + 0.5) * inner / n, y + 0.001, g.z); rib.setMatrixAt(i, mx); }
    rib.castShadow = true; grille.add(rib);
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 16; const sx = sc.getContext('2d'); sx.fillStyle = '#3a3936'; sx.fillRect(0, 0, 256, 16);
    // (through the slot: the radiator's top and its convector fins, grey-white in shade; the sill's own hollow ribs ~50 mm apart)
    sx.fillStyle = '#4a4946'; for (let i = 0; i < 256; i += 3) sx.fillRect(i, 0, 1, 16); sx.fillStyle = '#5c5a56'; for (let i = 0; i < 256; i += 14) sx.fillRect(i, 0, 2, 16);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(inner, g.w - 0.016), new THREE.MeshBasicMaterial({ map: st })); slot.rotation.x = -Math.PI / 2; slot.position.set(0, y + 0.0004, g.z); slot.visible = false; root.add(slot); grille.userData.slot = slot; }
  return { root, M, glassRects, radiator: radG, outside, grille };
}
