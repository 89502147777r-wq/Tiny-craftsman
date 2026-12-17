import * as THREE from 'three';

// What grows and goes on the surfaces: the water from the glass (a roll on the bead, puddles on the sill) and the mould (exaggerated —
// the owner 2026-12-16: dark patches at once seen, in the reveal's corner and at the gasket; it grows and fades gradually). Each is a
// decal with a «field»: the order its pixels appear in (low first) — the threshold uGrow sweeps it: dots first, then they merge (the
// realist: points 0,5–2 mm → patches 5–30 mm, #1d1f1a…#3a3d33; it fades greying and shrinking from its edges).
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function noise2(seed) {
  const R = rng(seed), P = new Float32Array(256 * 256); for (let i = 0; i < P.length; i++) P[i] = R();
  const at = (x, y) => P[((y & 255) << 8) | (x & 255)];
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v; };
  return (x, y, oct = 4) => { let s = 0, a = 0.5, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += a * vn(x * f, y * f); n += a; a *= 0.5; f *= 2.03; } return s / n; };
}
// a decal's two textures: colour (RGB) and field (G: the order it appears in, 0 first … 1 last; 1 = never)
// order(u, v) → the base order at a place (0…1, its distance from where it starts); size — metres it spans (for the noise's scale)
export function makeDecal({ px = [256, 256], size, order, seed = 1, kind = 'mould' }) {
  const [w, h] = px, n = noise2(seed), n2 = noise2(seed * 7 + 3);
  const cc = document.createElement('canvas'), fc = document.createElement('canvas'); cc.width = fc.width = w; cc.height = fc.height = h;
  const cx = cc.getContext('2d'), fx = fc.getContext('2d'), ci = cx.createImageData(w, h), fi = fx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = 1 - (y + 0.5) / h, mx = u * size[0], my = v * size[1], i = 4 * (y * w + x);
    let f, r, g, b, dens = 1;
    if (kind === 'mould') {
      // colonies (the realist; the owner 2026-12-17 shows it close): densest in the very corner, its border torn by the colonies (no
      // circle, no straight edge), scattering into dots 0,5–2 mm toward it; greenish-black at heart, browner and paler in the dots
      const col = n(mx * 160, my * 160, 3), blob = n(mx * 45, my * 45, 4), speck = n2(mx * 900, my * 900, 2), fine = n2(mx * 300, my * 300, 3);
      const o = order(u, v) + (blob - 0.5) * 0.35 + (fine - 0.5) * 0.12;
      f = o * 0.85 + (1 - col) * 0.1 + Math.max(0, o - 0.72) * 3;
      const edge = Math.min(u, 1 - u, v, 1 - v); if (edge < 0.22 && order(u, v) > 0.3) f += (0.22 - edge) * 6;   // (the decal's far border never reached — not its corner, where it starts against the frame and the sill)
      const core = Math.max(0, Math.min(1, (0.5 - o) / 0.35)), dots = speck > 0.56 ? 1 : 0;
      dens = Math.min(0.95, core * 0.8 + dots * 0.9 * (1 - core) + 0.12 * blob * (1 - core));
      const k = 0.06 + 0.05 * (1 - core) + 0.05 * col;   // (#1d1f1a … #3a3d33)
      r = (k + 0.015 * (1 - core)) * 255; g = (k + 0.01) * 255; b = (k - 0.012) * 255;
    } else {   // water: puddles from where it drips, joining along the frame
      f = order(u, v) * 0.8 + (1 - n(mx * 18, my * 18, 4)) * 0.3;
      r = g = b = 255;
    }
    ci.data[i] = r; ci.data[i + 1] = g; ci.data[i + 2] = b; ci.data[i + 3] = Math.round(dens * 255);
    const fv = Math.max(0, Math.min(1, f)) * 255; fi.data[i] = fi.data[i + 1] = fi.data[i + 2] = fv; fi.data[i + 3] = 255; }
  cx.putImageData(ci, 0, 0); fx.putImageData(fi, 0, 0);
  const map = new THREE.CanvasTexture(cc); map.colorSpace = THREE.SRGBColorSpace; const field = new THREE.CanvasTexture(fc);
  return { map, field };
}
// a material that shows its pixels whose field is below uGrow; uGrey lightens it (dying mould)
export function growMaterial(base, field, soft = 0.04, band = 0) {
  const m = base; m.alphaMap = field; m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
  m.userData.grow = { value: 0 }; m.userData.grey = { value: 0 };
  m.onBeforeCompile = (sh) => { sh.uniforms.uGrow = m.userData.grow; sh.uniforms.uGrey = m.userData.grey;
    sh.fragmentShader = 'uniform float uGrow; uniform float uGrey;\n' + sh.fragmentShader
      .replace('#include <alphamap_fragment>', `float fld = texture2D( alphaMap, vAlphaMapUv ).g;
        float vis = 1.0 - smoothstep(uGrow - ${soft.toFixed(3)}, uGrow, fld);
        ${band ? `vis *= smoothstep(uGrow - ${(soft + band).toFixed(3)}, uGrow - ${soft.toFixed(3)}, fld);   // (only its edge: a band)` : ''}
        diffuseColor.a *= vis; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.56, 0.54), uGrey * (0.6 + 0.4 * smoothstep(uGrow - 0.2, uGrow, fld)));`); };
  return m;
}

// ---- the decals of the window (W — room.js's sizes; rects — the panes' glass, room.glassRects; env — the reflections' map)
export function buildStains(scene, W, rects, env) {
  const G = new THREE.Group(); scene.add(G);
  const mould = [], water = [];
  const dec = (w, h, order, seed, kind = 'mould', px) => makeDecal({ px: px || [Math.max(64, Math.round(w * 1400)), Math.max(64, Math.round(h * 1400))].map((v) => Math.min(1024, v)), size: [w, h], order, seed, kind });
  const mouldMat = (d) => growMaterial(new THREE.MeshStandardMaterial({ map: d.map, roughness: 1 }), d.field, 0.05);
  const plane = (w, h, mat, pos, rot) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(...pos); if (rot) m.rotation.set(...rot); m.renderOrder = 2; G.add(m); return m; };
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  let seed = 11;
  for (const r of rects) {
    // (the bead's L in each bottom corner: its 20 mm face; and on the glass its edge — the gasket's line, 12 mm up the glass)
    const bw = W.bead.w;
    for (const side of [-1, 1]) {
      const L = 0.16, x0 = side < 0 ? r.x0 - bw : r.x1 + bw - L, cx = x0 + L / 2;
      const ord = (u, v) => { const uu = side < 0 ? u : 1 - u, ax = uu * L, ay = v * L;
        const onBead = ax < bw || ay < bw ? 1 : 0; return onBead ? clamp01(Math.hypot(ax, ay) / L * 1.5) : 1; };
      const d = dec(L, L, ord, seed++);
      { const m = plane(L, L, mouldMat(d), [cx, r.y0 - bw + L / 2, W.bead.z1 + 0.0008]); m.userData.cap = 0.8; mould.push(m); }
      const og = (u, v) => { const uu = side < 0 ? u : 1 - u, ax = uu * L, ay = v * L; return ax < 0.012 || ay < 0.012 ? clamp01(Math.hypot(ax, ay) / L * 1.2 + 0.08) : 1; };
      const d2 = null; void og;
      void d2;   // (no mould on the glass itself: its corner is the ice's — the mould stays on the bead and the gasket)
    }
    // the water's roll along the bead's top edge: a glossy bead of water, growing; its drips at the runs' feet
    const len = r.x1 - r.x0, roll = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, len, 10, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.15, envMap: env, envMapIntensity: 2.8, clearcoat: 1, clearcoatRoughness: 0.01, specularIntensity: 1 }));
    roll.rotation.z = Math.PI / 2; roll.position.set((r.x0 + r.x1) / 2, r.y0, r.z + 0.0005); roll.renderOrder = 3; roll.visible = false; G.add(roll); water.push({ kind: 'roll', m: roll, y0: r.y0, z: r.z });
  }
  // ---- the reveals' corners: «reveal — frame — sill» (the realist: the second place it starts); the frame's own corner; the sill's strip
  const fz = W.frame.z1, top = W.sill.top, fx = W.win.x1 - 0.01, ox = W.win.x1 + W.reveal.splay;
  const splay = Math.atan2(ox - fx, -fz);
  for (const side of [-1, 1]) {
    const D = -fz, H = 0.34;   // (the reveal's depth, the patch's height)
    const ord = (u, v) => { const uu = side < 0 ? 1 - u : u; return clamp01(Math.hypot(uu * D * 0.9, v * H) / 0.24); };   // (u runs from the wall's face to the frame on the left reveal)   // (from the corner at the frame and the sill)
    const d = dec(D, H, (u, v) => ord(u, v) * (side < 0 ? 1 : 1.25), seed++);
    const m = plane(D, H, mouldMat(d), [side * ((fx + ox) / 2 - 0.0012), top + H / 2, fz / 2], [0, -side * Math.PI / 2 + side * splay * 0, 0]);
    m.rotation.y = side < 0 ? Math.PI / 2 - splay : -Math.PI / 2 + splay; mould.push(m);
    // (the frame's room face in its bottom corner by the reveal)
    const fw = W.frame.w + 0.01, fh = 0.16, fd = dec(fw, fh, (u, v) => clamp01(Math.hypot((side < 0 ? u : 1 - u) * fw, v * fh) / 0.16), seed++);
    mould.push(plane(fw, fh, mouldMat(fd), [side * (W.win.x1 - 0.01 - fw / 2), W.win.y0 + fh / 2, fz + 0.0008]));
    // (the sill along the frame from the corner: a strip 60–90 mm, longer along the frame)
    const sw = 0.3, sd = 0.04, sdd = dec(sw, sd, (u, v) => clamp01(Math.hypot((side < 0 ? u : 1 - u) * sw * 0.5, v * sd * 3.2) / 0.14), seed++);   // (the realist: a line on the joint with the frame 5–15 mm, scattered dots 20–40 mm — not a slab)
    const sm = plane(sw, sd, mouldMat(sdd), [side * (fx - sw / 2), top + 0.0007, fz + sd / 2], [-Math.PI / 2, 0, 0]);
    sm.rotation.set(-Math.PI / 2, 0, 0); sm.scale.y = -1; mould.push(sm);   // (v = 0 at the frame)
  }
  // ---- the puddles on the sill: a strip 20–60 mm along the frame, from where the water drips off the sashes' bottoms
  { const pw = 2 * fx, pd = 0.07, drips = [-0.56, -0.3, -0.08, 0.08, 0.3, 0.56];
    const ord = (u, v) => { const x = -fx + u * pw, z = v * pd; let dd = 9; for (const q of drips) dd = Math.min(dd, Math.hypot((x - q) * 0.35, z)); return clamp01(dd / 0.05 + z / pd * 0.35); };
    const d = dec(pw, pd, ord, 77, 'water', [1024, 64]);
    // (the realist: water on white PVC shows only by its sparks and its edge — a dark rim 1–2 mm at 0,75 of the sill's tone; the water
    // itself nearly clear, mirror-smooth)
    const mat = growMaterial(new THREE.MeshPhysicalMaterial({ color: 0xf6f9fb, roughness: 0.01, transparent: true, opacity: 0.12, envMap: env, envMapIntensity: 3, clearcoat: 1, clearcoatRoughness: 0.005, specularIntensity: 1 }), d.field, 0.012);
    const m = plane(pw, pd, mat, [0, top + 0.0009, fz + pd / 2], [-Math.PI / 2, 0, 0]); m.scale.y = -1; water.push({ kind: 'puddle', m });
    const rim = growMaterial(new THREE.MeshStandardMaterial({ color: 0xb7b6b2, roughness: 0.3, transparent: true, opacity: 0.7 }), d.field, 0.006, 0.012);
    const mr = plane(pw, pd, rim, [0, top + 0.0007, fz + pd / 2], [-Math.PI / 2, 0, 0]); mr.scale.y = -1; water.push({ kind: 'puddle', m: mr }); }
  // mould 0…1 (grows), grey 0…1 (dying: grey, shrinking from its edges — mould falls back), roll/puddle 0…1
  function set({ mould: mg = 0, grey = 0, roll = 0, puddle = 0 } = {}) {
    for (const m of mould) { m.material.userData.grow.value = mg * 0.86 * (m.userData.cap ?? 1); m.material.userData.grey.value = grey; m.visible = mg > 0.005; }
    for (const w of water) {
      if (w.kind === 'roll') { const r = 0.0004 + 0.0036 * roll;   // (the realist: 4–8 mm up the glass, 2–4 mm out of it, its axis in the corner)
        w.m.scale.set(r * 1.6, 1, r * 0.8); w.m.position.y = w.y0 + r * 0.4; w.m.position.z = w.z + r * 0.3; w.m.visible = roll > 0.02; }
      else { w.m.material.userData.grow.value = puddle; w.m.visible = puddle > 0.01; } }
  }
  set();
  return { group: G, set };
}
