// Series 3 — the plinth's vent close (the owner 2026-12-18: «не понравилось, как изобразил продух — сделай реалистично и залипательно»).
// A set of its own beside the cabin (the cabin model has no closed plinth — it stands on posts): the stone plinth 0,62 high with the
// vent's real grille (a scan: a rusty louvered steel grille in split stone — grille.glb, CC BY), the log wall over its snowy cap, the snow
// drifted against it. Alive: the hoarfrost needles growing on the louvers' edges and the frame (the crawlspace's damp air freezing as it
// meets the frost — a time-lapse: it takes hours), the snow dust skating over the drift and sucked into the louvers, the snow falling.
import * as THREE from 'three';
import { pbr, metreUV } from '../room.js';
// (value noise and a bump from a height in the fragment shader: the rime's and the snow's grain)
const NOISE = `float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fb(vec3 p){ return 0.5 * vn(p) + 0.25 * vn(p * 2.03) + 0.125 * vn(p * 4.11) + 0.0625 * vn(p * 8.3); }
vec3 bumpN(vec3 n, float h){ vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx); float det = dot(dpdx, r1); vec3 g = sign(det) * (hx * r1 + hy * r2); return normalize(abs(det) * n - g); }
`;

export async function buildPlinth({ ext, load, R, P0 }) {
  const set = new THREE.Group(); set.position.set(...P0); ext.add(set);
  // ---- the grille in its stones (0,41 × 0,38; its face along the model's −x) — the vent's middle at y 0,30
  // the rime on the grille (the realist): the crawlspace's damp air out of the upper slits freezes on the upper louvers' lips and the frame
  // over them — a white crystalline coat, thick on what faces up and out, in patches; none low down (the cold air goes in there)
  const hoarU = { uK: { value: 0 }, uY0: { value: 0 }, uY1: { value: 1 }, uCx: { value: 0 } };
  const rimeMat = (map) => { const m = new THREE.MeshStandardMaterial({ map, roughness: 0.85, metalness: 0 });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, hoarU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uK, uY0, uY1, uCx; varying vec3 vW; varying vec3 vWN; float rimeA;\n' + NOISE)
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float hgt = clamp((vW.y - uY0) / (uY1 - uY0), 0.0, 1.0), up = clamp(vWN.y * 1.0 + vWN.z * 0.25 + 0.1, 0.0, 1.0);
            float pat = fb(vW * 160.0), fine = vn(vW * 1400.0);
            float want = smoothstep(0.35, 0.95, hgt) * up * uK * 1.0;
            want *= 1.0 - smoothstep(1.0, 1.03, (vW.y - uY0) / (uY1 - uY0));
            want *= 1.0 - smoothstep(0.112, 0.122, abs(vW.x - uCx));
            rimeA = smoothstep(1.0 - want, 1.0 - want + 0.18, pat * 0.75 + fine * 0.35);
            // (the snow sucked into the lower slits: packed on the lower louvers' lips — what faces up)
            float lo = (1.0 - smoothstep(0.25, 0.45, hgt)) * step(0.04, hgt) * smoothstep(0.25, 0.6, vWN.y) * (1.0 - smoothstep(0.1, 0.115, abs(vW.x - uCx)));
            rimeA = max(rimeA, lo * smoothstep(0.35, 0.6, pat + 0.25 * fine) * clamp(uK * 1.5, 0.0, 1.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97) * (0.8 + 0.3 * fine), rimeA); }`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, rimeA * 0.0006 * vn(vW * 900.0));')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, rimeA);'); };
    return m; };
  const gr = await load('assets/models/razrez/pipes/grille.glb'); gr.rotation.y = -Math.PI / 2; gr.position.set(0, 0.11, 0); set.add(gr);
  // (the scan is unlit (a photo's light baked in): lit here by the night — its colour map on a rough stone material)
  gr.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material = rimeMat(o.material.map); if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); } });
  set.updateMatrixWorld(true); const gb = new THREE.Box3().setFromObject(gr), gc = gb.getCenter(new THREE.Vector3()).sub(set.position);
  const front = gb.max.z - P0[2];   // (the stones' front, local)
  // ---- the plinth round it: split stone, cold grey (the scan's stone), 0,62 high; its cap (concrete, 0,1 deep) with its snow; the logs over
  // (the realist: its stones 0,15–0,30 like the scan's, its grey the scan's — the seam not seen)
  const stone = pbr('assets/textures/rustic_stone_wall_02', 1.25, { color: 0xb4bcc4 });
  { const g = new THREE.PlaneGeometry(3.2, 0.66, 1, 1); g.translate(0, 0.33, 0); metreUV(g, 'x', 'y'); const m = new THREE.Mesh(g, stone); m.position.z = front - 0.03; m.receiveShadow = true; set.add(m); }
  const cap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.045, 0.12), new THREE.MeshStandardMaterial({ color: 0x7c7f82, roughness: 0.9 })); cap.position.set(0, 0.66 + 0.022, front + 0.02); cap.castShadow = cap.receiveShadow = true; set.add(cap);
  // (moonlit snow, blue-grey — the realist sRGB ≈ (150, 165, 190) lit, (70, 80, 105) in the plinth's shade; no glow of its own)
  const snowM = new THREE.MeshStandardMaterial({ color: 0xd0d6e0, roughness: 0.92 });
  { const g = new THREE.CapsuleGeometry(0.03, 3.1, 4, 12); g.rotateZ(Math.PI / 2); g.scale(1, 0.75, 1.5); const m = new THREE.Mesh(g, snowM); m.position.set(0, 0.705 + 0.012, front + 0.03); m.castShadow = true; set.add(m); }
  const logs = pbr('assets/textures/raw_plank_wall', 1.0, { color: 0x6e5034 }); { const g = new THREE.BoxGeometry(3.2, 1.6, 0.2); g.translate(0, 0.705 + 0.8, front - 0.12); metreUV(g, 'x', 'y'); const m = new THREE.Mesh(g, logs); m.receiveShadow = true; set.add(m); }
  // ---- the snow: a drift against the plinth (0,17 at the wall, falling off over ~0,35 m), curling up 3 cm at the wall, cm ripples; a scoured
  // hollow under the vent (5 cm deep, 0,25 wide — the air sucked in); rare glints (≤ 0,3 % of it), changing as the camera moves
  const snowH = (x, dz) => { const n = Math.sin(x * 23.1 + Math.sin(dz * 7.3)) * 0.5 + Math.sin(x * 9.7 - dz * 13.9) * 0.5;
    let h = 0.17 * Math.exp(-dz / 0.32) * (0.88 + 0.1 * Math.sin(x * 3.1) + 0.08 * Math.sin(x * 11.3 + 1.7)) + 0.03 * Math.exp(-dz / 0.03) + (0.009 * n + 0.003 * Math.sin(x * 61 + dz * 37) * Math.sin(x * 17 - dz * 71)) * Math.min(1, dz / 0.2);
    h -= 0.05 * Math.exp(-Math.pow((x - gc.x) / 0.125, 2)) * Math.exp(-dz / 0.14); return Math.max(0, h); };
  { const g = new THREE.PlaneGeometry(5, 3, 220, 130); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), dz = Math.max(0, p.getZ(i) + 1.5); p.setY(i, snowH(x, dz)); p.setZ(i, p.getZ(i) + 1.5 + front); }
    const col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const dz = p.getZ(i) - front, k = 0.55 + 0.45 * Math.min(1, dz / 0.5); col[3 * i] = col[3 * i + 1] = col[3 * i + 2] = k; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals(); const m = new THREE.Mesh(g, snowM.clone()); m.material.vertexColors = true; m.receiveShadow = true; set.add(m);
    m.material.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n' + NOISE)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, 0.005 * fb(vec3(vW.x * 8.0, 0.0, vW.z * 11.0)) + 0.0008 * fb(vW * 45.0));')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.9 + 0.18 * fb(vW * 30.0);')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
      { vec3 q = floor(vViewPosition * 250.0); float g = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); gl_FragColor.rgb += vec3(0.8, 0.9, 1.0) * pow(g, 1500.0) * 5.0; }`); }; }
  // ---- the vent breathes both ways at night (the realist): the crawlspace's damp warm air out of its upper slits — the hoarfrost grows on
  // the upper louvers' lips and the frame over them (feathers 2–6 mm, against the air coming out), none low down; the cold and the snow in
  // through the lower slits — packed snow wedges on the lower louvers' lips; the louvers' edges and the screws' heads rimed
  const pts = []; { const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
    gr.traverse((o) => { if (!o.isMesh) return; const G = o.geometry, P = G.attributes.position, I = G.index; const tri = I ? I.count / 3 : P.count / 3;
      for (let t = 0; t < tri; t++) { const ia = I ? I.getX(3 * t) : 3 * t, ib = I ? I.getX(3 * t + 1) : 3 * t + 1, ic = I ? I.getX(3 * t + 2) : 3 * t + 2;
        a.fromBufferAttribute(P, ia).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, ib).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, ic).applyMatrix4(o.matrixWorld);
        nn.subVectors(c, b).cross(v.subVectors(a, b)).normalize(); const ctr = a.clone().add(b).add(c).multiplyScalar(1 / 3).sub(set.position);
        if (Math.abs(ctr.x - gc.x) > 0.115 || Math.abs(ctr.y - gc.y) > 0.13 || nn.y < 0.35 || ctr.z < front - 0.025) continue;
        pts.push({ p: ctr, n: nn.clone(), h: (ctr.y - (gc.y - 0.115)) / 0.23 }); } }); }
  const hiPts = pts.filter((q) => q.h > 0.45), loPts = pts.filter((q) => q.h < 0.4);
  { const w = gb.getCenter(new THREE.Vector3()); hoarU.uY0.value = w.y - 0.085; hoarU.uY1.value = w.y + 0.138; hoarU.uCx.value = w.x; }
  function setHoar(k) { hoarU.uK.value = k; }
  setHoar(0);
  // ---- the snow dust (the realist: drifting snow — grains 0,5–2 mm, ≤ 5 cm over the snow, 0,3–1 m/s, up the plinth and gone in the lower
  // slits): 240 at a time, each a short streak along its way
  const DN = 240, dP = new Float32Array(DN * 3), dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dP, 3));
  const dTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const dm = new THREE.PointsMaterial({ color: 0xe6eeff, size: 0.0028, map: dTex, transparent: true, opacity: 0.8, depthWrite: false });
  const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; set.add(dust);
  const dd = Array.from({ length: DN }, () => ({ x: gc.x + (R() - 0.5) * 0.8, z: front + 0.12 + 0.45 * R(), ph: R() * 2, life: 0.6 + 0.6 * R(), sw: R() * 6.28, lift: 0.01 + 0.04 * R(), slit: gc.y - 0.1 + 0.13 * R() }));
  const pos = (d, u, out) => { const e = u * u * (3 - 2 * u), x = d.x + (gc.x + (d.x - gc.x) * 0.3 - d.x) * e + 0.006 * Math.sin(d.sw + u * 9), zz = d.z + (front + 0.004 - d.z) * e, dz = Math.max(0, zz - front);
    const ground = snowH(x, dz) + d.lift * (1 - e), y = ground + Math.max(0, d.slit - ground) * Math.pow(Math.max(0, (e - 0.55) / 0.45), 1.5); out[0] = x; out[1] = y; out[2] = zz; };
  const A = [0, 0, 0];
  function setDust(t) { dd.forEach((d, i) => { const u = ((t + d.ph) % d.life) / d.life; pos(d, u, A); if (u > 0.97) A[1] = -1; for (let k = 0; k < 3; k++) dP[3 * i + k] = A[k]; });
    dg.attributes.position.needsUpdate = true; }
  // ---- the warm window's light from above right (≈ 2700 K): on the cap's snow and the frame's top; the moon low across the snow (10–20°:
  // the ripples seen); a faint cold fill
  const warm = new THREE.SpotLight(0xffb070, 3.5, 3, 0.35, 0.6, 2); warm.position.set(0.7, 1.7, front + 0.75); warm.target.position.set(gc.x, 0.55, front); set.add(warm, warm.target);
  const low = new THREE.DirectionalLight(0xc4d2ff, 1.3); low.position.set(-3, 0.8, front + 2); low.target.position.set(0, 0, front + 0.3); set.add(low, low.target);
  const fill = new THREE.PointLight(0x7f9cd0, 0.35, 3, 2); fill.position.set(-0.6, 0.6, front + 1.2); set.add(fill);
  const vent = new THREE.Vector3().copy(gc).add(set.position);
  return { set, vent, front, setHoar, setDust, gr, hoarU, top: new THREE.Vector3(gc.x, gc.y + 0.125, front).add(set.position), dbg: { hi: hiPts.length, lo: loPts.length } };
}
