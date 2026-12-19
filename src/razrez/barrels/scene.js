import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { stateAt, DUR } from './film.js';
import { BARRELS_SOUND } from './sound.js';

// The water test (docs/ideas/puzzles.md): a 200 l plastic barrel (Ø 585 × 880, open top — a stand-in until the owner picks its model) on
// two euro pallets on the site's ground; over it a 50 mm pipe with a ball valve and a nozzle. Everything the water does is a function of
// the film's time (the frames are drawn in any order): the jet falls from the nozzle (v0 2,5 m/s, thinning as it speeds up), splashes —
// a crown of drops where it hits, bubbles driven under, foam and rings on the surface — the level rising. The front half of the barrel's
// wall fades to clear.
export const series = { id: 'barrels', DUR, stateAt, sound: BARRELS_SOUND, file: 'tiny-craftsman-barrels.mp4' };

const G = 9.81;
export const B = { r: 0.2925, ri: 0.2885, h: 0.88, pal: 0.144, y0: 0.288 + 0.004 };   // (the barrel stands on 2 pallets; its floor 4 mm)
export const N = { x: 0.06, z: 0.0, y: 1.56, r: 0.021, v0: 2.5 };                     // (the nozzle: 42 mm bore, 2,5 m/s out of it)
const RATE = 0.085;                                                                      // (the level's rise, m/s — sped up for the film)
const cl = (x) => Math.max(0, Math.min(1, x));
let seed = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// the jet: its head leaves the nozzle at flowOn and falls; where it is at t, and when it first reaches the barrel's floor
const fallT = (d) => (-N.v0 + Math.sqrt(N.v0 * N.v0 + 2 * G * d)) / G;
export function waterAt(t, S) {
  const t0 = S.flowOn, floor = B.y0, tHit = t0 + fallT(N.y - floor);
  const level = t < tHit ? 0 : Math.min(B.h * 0.85, RATE * (t - tHit));
  const surf = floor + level, dt = t - t0, head = dt <= 0 ? N.y : N.y - (N.v0 * dt + 0.5 * G * dt * dt);
  return { t0, tHit, level, surf, end: Math.max(surf, head), on: dt > 0 };
}

export async function buildScene(ctx) {
  const { scene, sky } = ctx;
  for (const o of ctx.outdoor) o.visible = false;
  for (const l of [ctx.winGlow, ctx.snowUp, ctx.lamp, ctx.shade, sky]) l.visible = false;
  const env = scene.userData.env; scene.environment = env;
  scene.background = new THREE.Color(0xcfdbe6); scene.fog = new THREE.Fog(0xcfdbe6, 9, 40);
  // the sun: a clear afternoon, from behind the camera's left; the shadows soft
  const sun = new THREE.DirectionalLight(0xfff1de, 2.6); sun.position.set(-2.5, 5.5, 4); sun.target.position.set(0, 0.6, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 15 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 6; scene.add(sun, sun.target);
  const root = new THREE.Group(); scene.add(root);

  // ---- the ground: the site's compacted sand with gravel, a noise texture
  { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#b39a78'; x.fillRect(0, 0, 512, 512);
    seed = 7; for (let i = 0; i < 9000; i++) { const v = 120 + 90 * rnd(); x.fillStyle = `rgba(${v + 30},${v + 12},${v - 18},${0.25 + 0.4 * rnd()})`; const s = 1 + 3 * rnd() * rnd(); x.fillRect(512 * rnd(), 512 * rnd(), s, s); }
    const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(30, 30); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const g = new THREE.PlaneGeometry(80, 80); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.95 })); m.receiveShadow = true; root.add(m); }
  // ---- the site behind (the game's own props): a pallet of bricks, a mixer, a skip
  const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(f).then((g) => g.scene);
  for (const [f, x, z, ry] of [['brickpallet', -1.9, -2.3, 0.4], ['mixer', 2.1, -3.2, -0.7], ['skip', -0.6, -6.5, 0.15], ['bags', 1.4, -1.6, 0.9]]) {
    try { const m = await load(`assets/models/site/${f}.glb`); const bb = new THREE.Box3().setFromObject(m), sz = bb.getSize(new THREE.Vector3());
      if (sz.y > 8) m.scale.setScalar(1 / 10.4651);   // (if it is in the game's units)
      m.position.set(x, 0, z); m.rotation.y = ry; m.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(m); m.position.y -= b2.min.y;
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); root.add(m); } catch (e) { console.warn(f, e); }
  }

  // ---- two euro pallets 1200 × 800 × 144 (stand-ins): deck boards 22 mm, blocks 100 mm, bottom boards 22 mm
  { const wood = new THREE.MeshStandardMaterial({ color: 0xc9a77a, roughness: 0.85 }), wood2 = new THREE.MeshStandardMaterial({ color: 0xb9956a, roughness: 0.9 });
    const bx = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o); };
    for (let p = 0; p < 2; p++) { const y = p * B.pal;
      for (const z of [-0.36, 0, 0.36]) bx(1.2, 0.022, 0.1, 0, y + 0.011, z, wood2);
      for (const x of [-0.55, 0, 0.55]) for (const z of [-0.35, 0, 0.35]) bx(0.145, 0.078, 0.1, x, y + 0.061, z, wood);
      for (const x of [-0.55, 0, 0.55]) bx(0.1, 0.022, 0.8, x, y + 0.111, 0, wood2);
      for (let i = 0; i < 5; i++) bx(1.2, 0.022, i % 2 ? 0.1 : 0.145, 0, y + 0.133, -0.33 + i * 0.165, i % 2 ? wood2 : wood); } }

  // ---- the barrel (blue HDPE): the back half opaque, the front half fading to clear; two rolling hoops; the rolled lip
  const blue = new THREE.MeshStandardMaterial({ color: 0x1f5fb8, roughness: 0.45, side: THREE.DoubleSide });
  // (its inside lighter: HDPE lets the light through — the water's darker tint stands out against it)
  const inner = new THREE.MeshStandardMaterial({ color: 0x9cc2ea, roughness: 0.6, side: THREE.BackSide });
  blue.side = THREE.FrontSide;
  const front = new THREE.MeshPhysicalMaterial({ color: 0x1f5fb8, roughness: 0.25, transparent: true, side: THREE.DoubleSide, clearcoat: 0.6 });
  const half = (r, h, a0, mat) => { const g = new THREE.CylinderGeometry(r, r, h, 64, 1, true, a0, Math.PI); const m = new THREE.Mesh(g, mat); m.position.y = B.y0 + h / 2; m.castShadow = m.receiveShadow = mat === blue; root.add(m); return m; };
  half(B.r, B.h, Math.PI / 2, blue); half(B.r - 0.0015, B.h, Math.PI / 2, inner); const fw = half(B.r, B.h, -Math.PI / 2, front); fw.renderOrder = 5;
  const hoop = (y, rr, mat) => { for (const back of [0, 1]) { const g = new THREE.TorusGeometry(B.r, rr, 8, 48, Math.PI); g.rotateX(Math.PI / 2); if (back) g.rotateY(Math.PI);
    const m = new THREE.Mesh(g, back ? blue : front); m.position.y = y; if (!back) m.renderOrder = 5; else m.castShadow = true; root.add(m); } };
  hoop(B.y0 + B.h * 0.33, 0.008); hoop(B.y0 + B.h * 0.66, 0.008); hoop(B.y0 + B.h, 0.007);
  { const f = new THREE.Mesh(new THREE.CircleGeometry(B.r, 48), blue); f.rotation.x = -Math.PI / 2; f.position.y = B.y0 - 0.002; root.add(f); }

  // ---- the pipe: from the left along at 1,72 m, a 90° elbow down, the ball valve on the drop, the nozzle at N.y
  const pvc = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.4 }), brass = new THREE.MeshStandardMaterial({ color: 0xc8a24a, metalness: 0.9, roughness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd2232a, roughness: 0.45 }), steel = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.25 });
  const PR = 0.025, PY = 1.78;
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, 3, 24), pvc); p.rotation.z = Math.PI / 2; p.position.set(N.x - 1.5 - 0.04, PY, N.z); p.castShadow = true; root.add(p);
    const el = new THREE.Mesh(new THREE.TorusGeometry(0.04, PR, 16, 24, Math.PI / 2), pvc); el.position.set(N.x - 0.04, PY - 0.04, N.z); root.add(el);
    const d = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, PY - 0.04 - N.y, 24), pvc); d.position.set(N.x, (PY - 0.04 + N.y) / 2, N.z); d.castShadow = true; root.add(d);
    const nz = new THREE.Mesh(new THREE.CylinderGeometry(PR + 0.004, PR + 0.004, 0.03, 24), pvc); nz.position.set(N.x, N.y + 0.015, N.z); root.add(nz);
    // (the bracket holding it: a post beside the barrel)
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, PY + 0.05, 0.05), steel); post.position.set(N.x - 0.75, (PY + 0.05) / 2, N.z - 0.04); post.castShadow = true; root.add(post); }
  const valve = new THREE.Group(); valve.position.set(N.x, 1.64, N.z); root.add(valve);
  { const body = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.09, 6), brass); valve.add(body);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.042, 20, 12), brass); valve.add(ball);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10), steel); stem.rotation.x = Math.PI / 2; stem.position.z = 0.05; valve.add(stem); }
  // (the lever on the stem facing the camera: across the pipe (level) shut, along it (upright) open)
  const lever = new THREE.Group(); lever.position.set(0, 0, 0.075); valve.add(lever);
  { const l = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.006), red); l.position.x = 0.07; lever.add(l); const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 6), steel); nut.rotation.x = Math.PI / 2; lever.add(nut); }

  // ---- the water's surface: a shader — the deep colour, the sky's reflection by Fresnel, the sun's glint, rings running out from where
  // the jet hits, a churned patch round it and its foam
  const surfU = { uT: { value: 0 }, uImp: { value: new THREE.Vector2(N.x, N.z) }, uOn: { value: 0 }, uSun: { value: sun.position.clone().normalize() }, uCam: { value: new THREE.Vector3() }, uR: { value: B.ri } };
  const NOISE = `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fb(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }`;
  const surfMat = new THREE.ShaderMaterial({ uniforms: surfU, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT, uOn, uR; uniform vec2 uImp; uniform vec3 uSun, uCam; varying vec3 vW; ${NOISE}
      float hgt(vec2 p){ float r = length(p - uImp); float ring = sin(r * 70.0 - uT * 16.0) * exp(-r * 6.0) * 0.004;
        float churn = (fb(p * 22.0 + vec2(uT * 1.7, -uT * 1.3)) - 0.5) * 0.006 * exp(-r * 8.0) + (fb(p * 9.0 - uT * 0.4) - 0.5) * 0.002;
        return (ring + churn) * uOn; }
      void main(){ vec2 p = vW.xz; float e = 0.002; vec3 n = normalize(vec3(hgt(p - vec2(e, 0)) - hgt(p + vec2(e, 0)), 2.0 * e, hgt(p - vec2(0, e)) - hgt(p + vec2(0, e))));
        vec3 v = normalize(uCam - vW); float fr = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 deep = vec3(0.16, 0.34, 0.40), sky = vec3(0.80, 0.88, 0.95);
        vec3 col = mix(deep, sky, fr);
        col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(-uSun, n), v), 0.0), 220.0) * 3.0;
        float r = length(p - uImp), foam = smoothstep(0.55, 0.75, fb(p * 30.0 + vec2(uT * 2.3, uT * 1.1))) * exp(-r * 9.0) * 1.6 + smoothstep(0.62, 0.8, fb(p * 46.0 - uT * 0.9)) * exp(-r * 4.0) * 0.5;
        col = mix(col, vec3(0.97), clamp(foam * uOn, 0.0, 0.9));
        gl_FragColor = vec4(col, 0.92);
        #include <colorspace_fragment>
      }` });
  const surf = new THREE.Mesh(new THREE.CircleGeometry(B.ri, 64), surfMat); surf.rotation.x = -Math.PI / 2; surf.renderOrder = 3; root.add(surf);
  // the water's body, seen through the wall: tinted, more so deeper; its top edge brighter (the meniscus)
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0x2f7c8c, roughness: 0.1, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(B.ri - 0.001, B.ri - 0.001, 1, 64, 1, true), bodyMat); body.renderOrder = 2; root.add(body);

  // ---- the jet: a lathe round its axis, thinner as it falls faster (continuity: r = r0 √(v0 / v)); a shader — clear in its middle, bright
  // at its edges, streaks running down it, a little wobble growing as it falls
  const jetU = { uT: { value: 0 }, uTop: { value: N.y }, uCam: { value: new THREE.Vector3() }, uSun: { value: sun.position.clone().normalize() } };
  const jetMat = new THREE.ShaderMaterial({ uniforms: jetU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float uT, uTop; varying vec3 vW, vN; varying float vD;
      void main(){ vec3 p = position; float d = uTop - p.y; vD = d;
        p.x += sin(d * 9.0 - uT * 23.0) * 0.004 * d + sin(d * 17.0 - uT * 31.0) * 0.002 * d; p.z += cos(d * 11.0 - uT * 27.0) * 0.003 * d;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uT; uniform vec3 uCam, uSun; varying vec3 vW, vN; varying float vD; ${NOISE}
      void main(){ vec3 v = normalize(uCam - vW); float edge = 1.0 - abs(dot(normalize(vN), v));
        float a = atan(vW.z, vW.x); float st = fb(vec2(a * 3.0, vD * 9.0 + uT * 14.0));
        // (a column of water bends what is behind it: its edges dark, its core a lighter tint, streaks of light running down)
        vec3 col = mix(vec3(0.62, 0.78, 0.84), vec3(0.22, 0.34, 0.40), smoothstep(0.35, 0.95, edge));
        col = mix(col, vec3(1.0), smoothstep(0.55, 0.85, st) * 0.8);
        col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(-uSun, normalize(vN)), v), 0.0), 30.0) * 1.6;
        float al = 0.4 + 0.5 * pow(edge, 1.5) + 0.3 * smoothstep(0.5, 0.9, st);
        gl_FragColor = vec4(col, clamp(al, 0.0, 0.95));
        #include <colorspace_fragment>
      }` });
  const jet = new THREE.Mesh(new THREE.BufferGeometry(), jetMat); jet.renderOrder = 4; root.add(jet);
  function jetGeo(top, bot) {
    const pts = [], n = 40;
    for (let i = 0; i <= n; i++) { const y = top - (top - bot) * i / n, d = top - y, v = Math.sqrt(N.v0 * N.v0 + 2 * G * d); pts.push(new THREE.Vector2(N.r * Math.sqrt(N.v0 / v), y)); }
    pts.push(new THREE.Vector2(0.0001, bot)); pts.unshift(new THREE.Vector2(0.0001, top));
    const g = new THREE.LatheGeometry(pts, 20); g.translate(N.x, 0, N.z); return g;
  }

  // ---- the drops (a crown where the jet hits, the spurt as the air leaves the pipe) and the bubbles driven under: each a pure function
  // of t (its own seed: when it was thrown, where, how fast) — the frames can be drawn in any order
  const DROPS = 520, BUBS = 260;
  const dropMat = new THREE.MeshPhysicalMaterial({ color: 0xe9f6fb, roughness: 0.05, transparent: true, opacity: 0.85, depthWrite: false });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), dropMat, DROPS); drops.renderOrder = 4; drops.frustumCulled = false; root.add(drops);
  const bubMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.55, depthWrite: false });
  const bubs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), bubMat, BUBS); bubs.renderOrder = 2; bubs.frustumCulled = false; root.add(bubs);
  seed = 0x5eed; const D = Array.from({ length: DROPS }, () => ({ u: rnd(), a: rnd() * Math.PI * 2, s: rnd(), w: rnd(), l: rnd(), z: rnd() }));
  const Bb = Array.from({ length: BUBS }, () => ({ u: rnd(), a: rnd() * Math.PI * 2, s: rnd(), d: rnd(), z: rnd() }));
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const hide = (im, i) => { M4.makeScale(0, 0, 0); im.setMatrixAt(i, M4); };

  function apply(S, t) {
    const W = waterAt(t, S);
    // the lever turns about its stem: 0 across (level) … 90° along (upright)
    lever.rotation.z = (Math.PI / 2) * S.valve;
    // the front wall fades (a trace of its colour and its edges stay — clear plastic)
    front.opacity = 1 - 0.93 * S.clear; front.depthWrite = S.clear < 0.05; front.roughness = 0.25 - 0.2 * S.clear;
    jet.visible = W.on && W.end < N.y - 0.002;
    if (jet.visible) { jet.geometry.dispose(); jet.geometry = jetGeo(N.y, W.end); }
    const cam = ctx.camera.position; jetU.uT.value = t; jetU.uCam.value.copy(cam); surfU.uT.value = t; surfU.uCam.value.copy(cam);
    surf.visible = W.level > 0.002; surf.position.y = W.surf; surfU.uOn.value = cl((t - W.tHit) / 0.2) * (W.end <= W.surf + 1e-4 ? 1 : 0);
    body.visible = surf.visible; body.scale.y = Math.max(0.001, W.level); body.position.y = B.y0 + W.level / 2;
    // the drops: thrown where the jet meets the floor / the water (a crown: out and up 0,6–2 m/s), 300 a second; the spurt at the nozzle
    // as the flow starts (the air in the pipe: 0,15 s); each lives till it falls back into the water, onto the floor, or reaches the wall
    const rateD = 300, span = 0.7;
    for (let i = 0; i < DROPS; i++) {
      const d = D[i], spurt = i < 70; let born, x0, y0, z0, vx, vy, vz;
      if (spurt) { born = S.flowOn + d.u * 0.15; x0 = N.x; y0 = N.y; z0 = N.z; const sp = 0.5 + 1.4 * d.s; vx = Math.cos(d.a) * sp * 0.6; vz = Math.sin(d.a) * sp * 0.6; vy = -0.3 - 1.5 * d.w; }
      else { const k = i - 70, n = DROPS - 70, cyc = n / rateD; born = W.tHit + ((k / n) * cyc + Math.floor((t - W.tHit - (k / n) * cyc) / cyc) * cyc);
        if (born < W.tHit || t < W.tHit) { hide(drops, i); continue; }
        const Wb = waterAt(born, S), wet = Wb.level > 0.01, sp = (wet ? 0.35 : 0.6) + (wet ? 0.8 : 1.3) * d.s * d.s;
        x0 = N.x + Math.cos(d.a) * 0.02; z0 = N.z + Math.sin(d.a) * 0.02; y0 = Wb.surf + 0.005; vx = Math.cos(d.a) * sp * (0.5 + 0.5 * d.w); vz = Math.sin(d.a) * sp * (0.5 + 0.5 * d.w); vy = (wet ? 0.5 : 0.4) + (wet ? 1.3 : 1.0) * d.l; }
      const a = t - born; if (a < 0 || a > span) { hide(drops, i); continue; }
      const x = x0 + vx * a, z = z0 + vz * a, y = y0 + vy * a - 0.5 * G * a * a, vyy = vy - G * a, r = Math.hypot(x, z);
      if (r > B.ri - 0.004 || (a > 0.03 && y < (W.level > 0.002 ? W.surf : B.y0)) || y < 0) { hide(drops, i); continue; }
      const size = (spurt ? 0.003 : 0.0025) + 0.004 * d.z * d.z, sp2 = Math.hypot(vx, vyy, vz);
      V.set(vx, vyy, vz).normalize(); Q.setFromUnitVectors(UP, V); S3.set(size, size * (1 + Math.min(2.5, sp2 * 0.9)), size);
      M4.compose(new THREE.Vector3(x, y, z), Q, S3); drops.setMatrixAt(i, M4);
    }
    drops.instanceMatrix.needsUpdate = true;
    // the bubbles: driven 5–20 cm under where the jet plunges (less when the water is shallow), rising 0,2–0,35 m/s, wobbling, gone at the top
    const rateB = 160;
    for (let i = 0; i < BUBS; i++) {
      const b = Bb[i], cyc = BUBS / rateB, ph = (i / BUBS) * cyc, born = W.tHit + 0.15 + ph + Math.floor((t - W.tHit - 0.15 - ph) / cyc) * cyc, a = t - born;
      if (born < W.tHit + 0.15 || a < 0 || W.level < 0.03) { hide(bubs, i); continue; }
      const Wb = waterAt(born, S), dep = Math.min(Wb.level - 0.01, 0.05 + 0.15 * b.d), rr = 0.01 + 0.07 * b.s * b.s;
      const y = Wb.surf - dep + (0.2 + 0.15 * b.z) * a, x = N.x + Math.cos(b.a) * rr + Math.sin(a * 20 + i) * 0.004, z = N.z + Math.sin(b.a) * rr + Math.cos(a * 17 + i) * 0.004;
      if (y > W.surf - 0.003) { hide(bubs, i); continue; }
      const size = 0.0015 + 0.004 * b.d * b.d; M4.compose(new THREE.Vector3(x, y, z), Q.identity(), S3.set(size, size * 0.85, size)); bubs.setMatrixAt(i, M4);
    }
    bubs.instanceMatrix.needsUpdate = true;
  }
  return { apply, labels: { draw() {} }, envMats: [], expose: { waterAt } };
}
