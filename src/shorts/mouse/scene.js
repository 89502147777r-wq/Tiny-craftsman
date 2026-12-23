// «The mouse-proof house» — a voiced vertical short (docs/formula-svodnaya.md §5). The set: a brick-veneer house cut open at x = 0.
// Metres. The section looks at the camera (+x); outside is +z, the kitchen is −z. The front wall, from outside: brick 102 mm, an air
// gap 50 mm, sheathing 15 mm, studs with insulation 140 mm, drywall 13 mm. The slots (open head joints) are in the brick's bottom course.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Tiny } from '../../hero/tiny.js';

const PI = Math.PI; let seed = 7; export const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const TL = new THREE.TextureLoader(), GL = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), A = 'assets/';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// a box with rounded edges: a subdivided cube, its points pulled onto the radius
class RoundedBoxGeometry extends THREE.BoxGeometry { constructor(w, h, d, seg, r) { const n = seg * 2 + 1; super(1, 1, 1, n, n, n); const p = this.attributes.position, m = this.attributes.normal, H2 = [w / 2, h / 2, d / 2], v = V(), c = V();
  for (let i = 0; i < p.count; i++) { const a = [p.getX(i), p.getY(i), p.getZ(i)].map((q, k) => { const j = Math.round((q + 0.5) * n), f = j <= seg ? -1 + 0 * j : 1, t = j <= seg ? j / seg : (n - j) / seg; return [f * (H2[k] - r), f * (1 - t)]; }); c.set(a[0][0], a[1][0], a[2][0]); v.set(a[0][1], a[1][1], a[2][1]).normalize(); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); m.setXYZ(i, v.x, v.y, v.z); } } }
export const LED = 0.10, FL = 0.17, X0 = -6.2, D = -4.2, H = 2.72;   // brick ledge, floor, far end, back face, ceiling
export const G = { brick: [-0.102, 0], sheath: [-0.167, -0.152], stud: [-0.307, -0.167], dry: [-0.320, -0.307] };
const BL = 0.215, BH = 0.065, J = 0.010, PX = BL + J, PY = BH + J;
export const SLOTS = []; for (let i = 0; i < 9; i++) { const x = -(0.2225 + PX * 3 * i); if (x > X0 && !(x > -5.2 && x < -4.0)) SLOTS.push(x); }   // the centre of each open joint, x

// ---- weather and decay on the world's own coordinates: damp eats into the brick from its outer face, rot climbs from the wall's foot
export const U = { uSoak: { value: 0 }, uRain: { value: 0 }, uRot: { value: 0 }, uMold: { value: 0 }, uWet: { value: 0 } };
const NOISE = `float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return n3(p)*.5+n3(p*2.1)*.3+n3(p*4.3)*.2;}`;
export function weather(m, kind) {
  const old = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { old?.(sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 q = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q;
      #endif
        vW = (modelMatrix * q).xyz; }`);
    const C = { brick: `float d=-vW.z+ (fb(vW*vec3(22.,22.,30.))-.5)*.05; float w=(1.-smoothstep(uSoak*.15-.018,uSoak*.15,d))*step(.001,uSoak); w=max(w,uRain*.55*(1.-smoothstep(.0,.006,-vW.z))*smoothstep(.25,.6,fb(vW*7.)));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.40,.37,.40),w); wetR=w;`,
      wood: `float hgt=vW.y-.10; float w=1.-smoothstep(uRot*.95-.25,uRot*.95,hgt+(fb(vW*vec3(9.,5.,9.))-.5)*.45); w*=step(.001,uRot);
        float sp=smoothstep(.50,.62,fb(vW*48.))*w*smoothstep(.35,1.,uRot); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.33,.27,.22),w*.9); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.075,.05),sp); wetR=w*.6*uWet;`,
      wall: `float hgt=vW.y-.17; float w=(1.-smoothstep(uMold*.75-.3,uMold*.75,hgt+(fb(vW*6.)-.5)*.5))*step(.001,uMold); float sp=smoothstep(.52,.62,fb(vW*46.))*w*smoothstep(.35,.6,fb(vW*5.));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.55,.40),w*.8); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.12,.09),sp*.9);`,
      ground: `float w=uRain*(.55+.45*smoothstep(.4,.6,fb(vW*vec3(2.,1.,2.)))); diffuseColor.rgb*=mix(1.,.55,w); wetR=w;` }[kind];
    sh.fragmentShader = `uniform float uSoak,uRain,uRot,uMold,uWet; varying vec3 vW; float wetR=0.;\n${NOISE}\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>\n{ ${C} }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,wetR);'); };
  m.customProgramCacheKey = () => 'w' + kind + (old ? 'o' : ''); return m;
}
const tex = async (u, srgb, rx = 1, ry = rx) => { const t = await TL.loadAsync(A + u); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
// a box by its corners, its texture laid in metres (s = metres a tile)
function box(m, x0, x1, y0, y1, z0, z1, s = 1) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const a = [p.getX(i), p.getY(i), p.getZ(i)], nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)); u.setXY(i, (nx > 0.5 ? a[2] : a[0]) / s, (ny > 0.5 ? a[2] : a[1]) / s); }
  const k = new THREE.Mesh(g, m); k.castShadow = k.receiveShadow = true; return k;
}
const soft = (o) => { o.traverse((c) => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; c.frustumCulled = false; } }); return o; };

// ---- a mouse: the model stands still; it runs, breathes, chews and sniffs in the vertex shader (its legs swing by where they are)
function mouse(g, tint) {
  const root = new THREE.Group(), body = g.scene.clone(true), M = { run: { value: 0 }, ph: { value: 0 }, nod: { value: 0 }, sq: { value: 1 } };
  body.updateMatrixWorld(true);
  body.traverse((o) => { if (!o.isMesh) return; { const g = o.geometry.clone(); for (const n of ['position', 'normal']) { const a = g.attributes[n], f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[3 * i] = a.getX(i); f[3 * i + 1] = a.getY(i); f[3 * i + 2] = a.getZ(i); } g.setAttribute(n, new THREE.BufferAttribute(f, 3)); } o.geometry = g.applyMatrix4(o.matrixWorld); } o.material = o.material.clone();
    if (/skin/.test(o.material.name)) { o.material.color.set(tint); o.material.roughness = 0.8; }
    o.material.onBeforeCompile = (sh) => { sh.uniforms.mR = M.run; sh.uniforms.mP = M.ph; sh.uniforms.mN = M.nod; sh.uniforms.mS = M.sq;
      sh.vertexShader = 'uniform float mR,mP,mN,mS;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 q=transformed; float leg=1.-smoothstep(.12,.55,q.y), fr=step(q.x,-.1), sd=sign(q.z), tl=smoothstep(.55,1.1,q.x);
          float a=mP+fr*2.2+sd*.7; transformed.x+=sin(a)*.30*leg*mR*(1.-tl); transformed.y+=max(0.,cos(a))*.13*leg*mR*(1.-tl);
          transformed.y+=(sin(mP*2.)*.05*mR+sin(mP*.35)*.012*(1.-mR))*(1.-leg);
          transformed.z+=sin(q.x*2.6-mP*.8)*.16*tl*(.4+mR); transformed.y+=tl*mR*.16*(q.x-.55);
          float hd=1.-smoothstep(-1.05,-.45,q.x); transformed.y+=hd*mN*.16; transformed.x-=hd*abs(mN)*.03; transformed.z*=mS; }`); }; });
  const keep = []; body.traverse((o) => { if (o.isMesh) keep.push(o); }); const turn = new THREE.Group(); for (const o of keep) { const k = new THREE.Mesh(o.geometry, o.material); k.castShadow = k.receiveShadow = true; k.frustumCulled = false; turn.add(k); }
  turn.rotation.y = -Math.PI / 2;    // (its nose, −x in the model, to +z)
  turn.rotation.y = Math.PI / 2; turn.scale.setScalar(0.046); const tip = new THREE.Group(); tip.position.z = -0.022; turn.position.z = 0.022; tip.add(turn); root.add(tip); M.tip = tip; root.userData = M; return root;
}

export async function buildScene(renderer) {
  const scene = new THREE.Scene(), W = {};
  const hdr = await new HDRLoader().loadAsync(A + 'hdri/meadow_2_1k.hdr'); hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = 0.62;
  const pano = new THREE.Mesh(new THREE.SphereGeometry(70, 64, 32), new THREE.MeshBasicMaterial({ map: await tex('backdrops/360/meadow_2_4k.jpg', true), side: THREE.BackSide, fog: false, toneMapped: true }));
  pano.scale.x = -1; pano.position.set(-2, 1.5, -1); pano.rotation.y = 0.6; scene.add(pano); W.pano = pano;
  const sun = new THREE.DirectionalLight(0xfff0d6, 3.1); sun.position.set(7, 9, 8.5); sun.target.position.set(-2, 0.6, -1); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6, bottom: -6, near: 2, far: 26 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.012; sun.shadow.radius = 5; scene.add(sun, sun.target); W.sun = sun;
  const hemi = new THREE.HemisphereLight(0xdfeaff, 0xb8a98c, 0.62); scene.add(hemi); W.hemi = hemi;
  const lamp = new THREE.PointLight(0xffd9a6, 0, 7, 1.6); lamp.position.set(-1.6, 1.95, -2.2); scene.add(lamp); W.lamp = lamp;

  // ---- materials
  const lawnT = await tex('textures/lawn/col.jpg', true, 34), lawn = weather(std({ map: lawnT, normalMap: await tex('textures/lawn/nor.jpg', false, 34), roughness: 1, color: 0xc9d6a8 }), 'ground');
  const conc = weather(std({ map: await tex('textures/rough_concrete/diff.jpg', true).catch(() => null), color: 0xb9b5ad, roughness: 0.95 }), 'ground');
  const pine = weather(std({ map: await tex('textures/hinoki_planks/diff.jpg', true).catch(() => null), color: 0xf0cf9a }), 'wood');
  const ply = weather(std({ map: await tex('textures/plywood/diff.jpg', true), color: 0xffe2b4 }), 'wood');
  const pasteT = await tex('textures/painted_plaster_wall/nor_gl.jpg', false);
  const paint = weather(std({ color: 0xe9dcc2, normalMap: pasteT, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.9 }), 'wall');
  const gyps = std({ color: 0xf1efe9 }), white = std({ color: 0xf4f2ec, roughness: 0.5 }), wrap = std({ color: 0x2c3036, roughness: 0.55 });
  const floorM = std({ map: await tex('textures/laminate_floor_02/diff.jpg', true), normalMap: await tex('textures/laminate_floor_02/nor_gl.jpg', false), roughness: 0.42 });
  const S = new THREE.Group(); scene.add(S); const add = (...m) => { S.add(...m); return m[0]; };

  // ---- the ground, a strip of pebbles along the wall, the grass
  { const g = new THREE.Mesh(new THREE.CircleGeometry(60, 64), lawn); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; add(g);
    const n = 8200, pb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), weather(std({ roughness: 0.7 }), 'ground'), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const s = 0.007 + 0.012 * R() ** 2; q.set(R() - 0.5, R() - 0.5, R() - 0.5, R()).normalize(); m.compose(V(i < 5200 ? 0.25 - 6.6 * R() : 0.25 - 2.2 * R(), i < 5200 ? s * 0.2 + 0.006 * R() : 0.002, 0.045 + 0.36 * R()), q, V(s * (1 + R() * 0.7), s * (0.55 + 0.3 * R()), s)); pb.setMatrixAt(i, m);
      const v = 0.09 + 0.34 * R() ** 1.6, w = R(); pb.setColorAt(i, c.setRGB(v * (1 + 0.12 * w), v, v * (0.92 - 0.2 * w))); } pb.receiveShadow = pb.castShadow = true; add(pb);
    add(box(std({ color: 0x2a251f, roughness: 1 }), 0.25, -6.4, 0, 0.004, 0.03, 0.42)); add(box(std({ color: 0x5a4a38 }), 0.27, -6.4, 0, 0.045, 0.42, 0.445));
    const k = 46000, bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.12, 0.55, 0.12, -0.32, 0.55, 0.12, 0, 1, 0.42], 3)); bg.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]); bg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0.2, 0, 1, 0.2, 0, 1, 0.2, 0, 1, 0.2, 0, 1, 0.2], 3));
    const bl = new THREE.InstancedMesh(bg, std({ side: THREE.DoubleSide, roughness: 0.8 }), k); let j = 0;
    while (j < k) { const x = 3.2 - 11.5 * R(), z = 0.45 + 5.2 * R() ** 1.7; if (x > -0.1 && z < 0.5) continue; const h = 0.035 + 0.04 * R(); q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.5, R() * 6.28, (R() - 0.5) * 0.5)); m.compose(V(x, 0, z), q, V(0.0045 + 0.003 * R(), h, h)); bl.setMatrixAt(j, m); bl.setColorAt(j, c.setHSL(0.22 + 0.06 * R(), 0.42 + 0.2 * R(), 0.2 + 0.14 * R())); j++; }
    bl.receiveShadow = true; add(bl);
    // the lawn in front of the cut
    const k2 = 16000, b2 = new THREE.InstancedMesh(bg, bl.material, k2); for (let i = 0; i < k2; i++) { const x = 0.05 + 2.6 * R() ** 1.3, z = 0.0 - 3.6 * R() + (x > 0.3 ? 0.45 : 0), h = (0.02 + 0.03 * R()) * (0.6 + 0.4 * Math.min(1, x / 0.4)); q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.6, R() * 6.28, (R() - 0.5) * 0.6)); m.compose(V(x, 0, z), q, V(0.004 + 0.003 * R(), h, h)); b2.setMatrixAt(i, m); b2.setColorAt(i, c.setHSL(0.22 + 0.06 * R(), 0.42 + 0.2 * R(), 0.2 + 0.14 * R())); } b2.receiveShadow = true; add(b2); }

  // ---- the footing and the floor slab, cut
  add(box(conc, 0, X0, -0.3, LED, -0.40, 0.035), box(conc, 0, X0, -0.2, FL - 0.014, D, -0.152), box(floorM, 0, X0, FL - 0.014, FL, D + 0.3, G.dry[0], 1.6));

  // ---- the brick face: bricks one by one (openings cut out), mortar behind and between them
  const OP = [{ x0: -2.75, x1: -1.65, y0: 1.0, y1: 2.35 }, { x0: -5.15, x1: -4.05, y0: 0.1, y1: 2.19 }];   // the window, the door
  { const L = []; const cut = (a, b, y0, y1) => { let q = [[a, b]]; for (const o of OP) if (y1 > o.y0 + 0.02 && y0 < o.y1 - 0.02) q = q.flatMap(([s, e]) => [[s, Math.min(e, o.x0)], [Math.max(s, o.x1), e]].filter(([u, v]) => v - u > 0.02)); return q; };
    for (let r = 0; LED + r * PY < H + 0.22; r++) { const y0 = LED + r * PY, off = r % 2 ? 0 : PX / 2; for (let i = -1; ; i++) { const b = -(i * PX) - off + PX / 2 - 0.0025, a = b - BL; if (b < X0) break; if (a > 0) continue; for (const [s, e] of cut(Math.max(a, X0), Math.min(b, 0), y0, y0 + BH)) L.push([s, e, y0]); } }
    const geo = new RoundedBoxGeometry(1, 1, 1, 1, 0.03), bm = std({ map: await tex('textures/brick_atlas/col.jpg', true), normalMap: await tex('textures/brick_atlas/nor.jpg', false), roughness: 0.88 });
    { const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); u.setXY(i, (ax > 0.6 ? p.getZ(i) * 0.45 : p.getX(i)) + 0.5, (ay > 0.6 ? p.getZ(i) : p.getY(i)) + 0.5); } }
    bm.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute vec2 aS;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=vec2(vMapUv.x*.27+aS.x,(8.03+vMapUv.y*.94*.5+aS.y*.47)/10.); vNormalMapUv=vMapUv;'); };
    const im = new THREE.InstancedMesh(geo, weather(bm, 'brick'), L.length), aS = new Float32Array(L.length * 2), m = new THREE.Matrix4(), c = new THREE.Color();
    L.forEach(([s, e, y], i) => { m.compose(V((s + e) / 2, y + BH / 2, -0.051 + (R() - 0.5) * 0.003), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (R() - 0.5) * 0.008, (R() - 0.5) * 0.006)), V(e - s, BH, 0.102)); im.setMatrixAt(i, m); aS[2 * i] = R(); aS[2 * i + 1] = R() < 0.5 ? 0 : 1; const v = 0.82 + 0.3 * R(); im.setColorAt(i, c.setRGB(v * 1.02, v * (0.93 + 0.1 * R()), v * 0.95)); });
    geo.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 2)); im.castShadow = im.receiveShadow = true; add(im);
    // the mortar: above the first course one sheet; in the first course only the joints that are filled
    const mo = weather(std({ color: 0xc9c0b0, roughness: 0.97 }), 'brick'), z0 = -0.099, z1 = -0.006, y1 = LED + BH - 0.001;
    add(box(mo, -0.008, -1.65, y1, H + 0.25, z0, z1), box(mo, -2.75, -4.05, y1, H + 0.25, z0, z1), box(mo, -5.15, X0, y1, H + 0.25, z0, z1), box(mo, -1.65, -2.75, y1, 1.0, z0, z1), box(mo, -1.65, -2.75, 2.35, H + 0.25, z0, z1), box(mo, -4.05, -5.15, 2.19, H + 0.25, z0, z1));
    for (let i = 0; ; i++) { const jx = JOINT(i); if (jx < X0) break; if (OP[1].x0 < jx && jx < OP[1].x1) continue; if (!SLOTS.some((s) => Math.abs(s - jx) < 0.03)) add(box(mo, jx - J / 2 - 0.001, jx + J / 2 + 0.001, LED, y1 + 0.003, z0, z1)); }
    // lintels (steel angle painted white) and the frames
    add(box(white, OP[0].x0 - 0.08, OP[0].x1 + 0.08, 2.35, 2.36, -0.1, 0.004), box(conc, OP[0].x0 - 0.05, OP[0].x1 + 0.05, 0.955, 1.0, -0.1, 0.04), box(white, OP[1].x0, OP[1].x1, 2.19, 2.21, -0.1, 0.004));
    for (const o of OP) { const t = 0.03; add(box(white, o.x0, o.x0 + t, o.y0, o.y1, G.dry[0], -0.03), box(white, o.x1 - t, o.x1, o.y0, o.y1, G.dry[0], -0.03), box(white, o.x0, o.x1, o.y1 - t, o.y1, G.dry[0], -0.03), box(white, o.x0, o.x1, o.y0 - (o.y0 > 0.5 ? 0 : 0), o.y0 + t, G.dry[0], -0.03)); } }

  // ---- behind the brick: sheathing with its wrap, the frame, insulation, drywall. At the cut the hole round the pipe goes through all
  const HOLE = { x: -0.13, y0: 0.215, y1: 0.325 }; W.HOLE = HOLE;
  const parts = (m, z0, z1, s, yTop = H) => { add(box(m, HOLE.x, -1.65, FL - 0.02, yTop, z0, z1, s), box(m, 0, HOLE.x, HOLE.y1, yTop, z0, z1, s), box(m, 0, HOLE.x, FL - 0.02, HOLE.y0, z0, z1, s), box(m, -2.75, -4.05, FL - 0.02, yTop, z0, z1, s), box(m, -5.15, X0, FL - 0.02, yTop, z0, z1, s), box(m, -1.65, -2.75, FL - 0.02, 1.0, z0, z1, s), box(m, -1.65, -2.75, 2.35, yTop, z0, z1, s), box(m, -4.05, -5.15, 2.19, yTop, z0, z1, s)); };
  parts(ply, G.sheath[0], G.sheath[1], 0.9); parts(paint, G.dry[0], G.dry[1] - 0.004, 1.2); parts(gyps, G.dry[1] - 0.004, G.dry[1], 1);
  const hw = std({ color: 0xe9ecea, roughness: 0.6 }); for (const [a, b, c, d] of [[HOLE.x, -1.65, 0.24, H], [0, HOLE.x, HOLE.y1, H], [-2.75, -4.05, 0.24, H], [-5.15, X0, 0.24, H], [-1.65, -2.75, 0.24, 1.0], [-1.65, -2.75, 2.35, H]]) add(box(hw, a, b, c, d, -0.152, -0.1495));
  add(box(wrap, 0, X0, LED - 0.002, LED + 0.002, -0.155, 0.006), box(wrap, HOLE.x, X0, LED, 0.31, -0.1535, -0.1505), box(wrap, 0, HOLE.x, LED, HOLE.y0, -0.1535, -0.1505));     // the flashing: a tray under the gap
  add(box(pine, 0, X0, FL - 0.02, FL + 0.02, G.stud[0], G.stud[1], 0.7), box(pine, 0, X0, H - 0.08, H, G.stud[0], G.stud[1], 0.7)); for (let x = -0.40; x > X0; x -= 0.4) if (!OP.some((o) => x > o.x0 - 0.04 && x < o.x1)) add(box(pine, x - 0.038, x, FL, H, G.stud[0], G.stud[1], 0.7));
  const hs = (a, b) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return q - Math.floor(q); }, lump = (a, b) => { const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, e = (t) => t * t * (3 - 2 * t); return (hs(i, j) * (1 - e(u)) + hs(i + 1, j) * e(u)) * (1 - e(v)) + (hs(i, j + 1) * (1 - e(u)) + hs(i + 1, j + 1) * e(u)) * e(v) - 0.5; };
  const fib = (() => { const k = document.createElement('canvas'); k.width = k.height = 512; const x = k.getContext('2d'); x.fillStyle = '#f0c4c0'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { const g = R(); x.strokeStyle = g < 0.4 ? 'rgba(205,128,128,.35)' : 'rgba(255,238,234,.4)'; x.lineWidth = 0.6 + R(); const a = R() * 512, b = R() * 512, d = (R() - 0.5) * 0.9 + 1.57, l = 8 + 22 * R(); x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + Math.cos(d) * l * 0.5 + (R() - 0.5) * 8, b + Math.sin(d) * l * 0.5, a + Math.cos(d) * l, b + Math.sin(d) * l); x.stroke(); } const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 9); t.anisotropy = 8; return t; })();
  // insulation: a lumpy pink batt, its lower end torn into a nest
  { const g = new THREE.BoxGeometry(0.36, 2.2, 0.138, 24, 120, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 0.012; p.setXYZ(i, p.getX(i) + (lump(y * 9, p.getZ(i) * 14) + lump(y * 31, p.getZ(i) * 40) * 0.5 + (R() - 0.5) * 0.5) * k * 0.7 - 0.006, y + (y < -1.05 ? Math.sin(p.getZ(i) * 60) * 0.02 + (R() - 0.5) * 0.02 : 0), p.getZ(i) * 0.99); } g.computeVertexNormals();
    W.wool = weather(std({ map: fib, bumpMap: fib, bumpScale: 1.5, color: 0xffe4e0, roughness: 1 }), 'wood'); const b = new THREE.Mesh(g, W.wool); b.position.set(-0.188, 1.525, (G.stud[0] + G.stud[1]) / 2); b.castShadow = b.receiveShadow = true; add(b);
    const n = 160, t = new THREE.InstancedMesh(new THREE.TorusGeometry(0.02, 0.0035, 4, 8, 4), W.wool, n), m = new THREE.Matrix4(); for (let i = 0; i < n; i++) { const a = R() * 6.28, r = 0.03 + 0.03 * R(); m.compose(V(-0.09 + Math.cos(a) * r * 1.2, FL + 0.022 + 0.018 * R(), -0.237 + Math.sin(a) * r * 0.85), new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)), V(1, 1, 1)); t.setMatrixAt(i, m); } t.castShadow = t.receiveShadow = true; add(t); }
  // the pipe through the hole: copper, up in the stud bay and out into the kitchen to a white valve
  { const cu = std({ color: 0xc77b4a, metalness: 0.9, roughness: 0.32 }), P = new THREE.CatmullRomCurve3([V(-0.105, 2.6, -0.25), V(-0.105, 0.42, -0.25), V(-0.105, 0.325, -0.265), V(-0.105, 0.303, -0.32), V(-0.105, 0.30, -0.44)], false, 'catmullrom', 0.1), g = new THREE.Mesh(new THREE.TubeGeometry(P, 80, 0.0095, 12), cu); g.castShadow = true; add(g);
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 20), white); v.rotation.x = Math.PI / 2; v.position.set(-0.105, 0.30, -0.45); v.castShadow = true; add(v); }
  add(box(white, HOLE.x - 0.02, X0, FL, FL + 0.09, G.dry[0] - 0.014, G.dry[0]));    // the skirting board

  // ---- the kitchen: back wall, partition, ceiling
  const tile = std({ color: 0xffffff, roughness: 0.25 }); { const k = document.createElement('canvas'); k.width = k.height = 128; const x = k.getContext('2d'); x.fillStyle = '#d5d0c4'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#7fa79a'; x.fillRect(3, 3, 122, 58); x.fillRect(-61, 67, 122, 58); x.fillRect(67, 67, 122, 58); const t = new THREE.CanvasTexture(k); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; tile.map = t; }
  const PW = -3.45; add(box(paint, 0, X0, FL, H, D + 0.30, D + 0.315, 1.2), box(pine, 0, X0, FL, H, D + 0.10, D + 0.3, 0.7), box(paint, PW - 0.1, PW, FL, H, D + 0.3, G.dry[0], 1.2));
  { const im = add(box(std({ color: 0x9c4a35 }), 0, X0, LED, H + 0.2, D - 0.05, D + 0.10)); weather(im.material, 'brick'); }
  add(box(tile, PW, PW + 0.012, FL + 0.9, FL + 1.55, D + 0.32, -1.3, 0.2), box(white, PW, PW + 0.02, FL, FL + 0.09, D + 0.3, G.dry[0]));
  add(box(std({ color: 0xf4f1ea, emissive: 0x8a857a, emissiveIntensity: 0.35 }), 0, X0, H, H + 0.013, D + 0.1, G.stud[1]), box(pine, 0, -0.045, H + 0.013, H + 0.16, D, 0, 0.7)); { const w = box(std({ color: 0xf0b6b2, roughness: 1 }), -0.05, X0, H + 0.013, H + 0.2, D + 0.1, G.stud[1]); add(w); }
  const kit = std({ color: 0x2f5d62, roughness: 0.5 }), top = std({ map: await tex('textures/wood_table_worn/diff.jpg', true).catch(() => null), color: 0xe5c39a, roughness: 0.5 });
  const cab = (z0, z1) => { add(box(kit, PW + 0.02, PW + 0.6, FL + 0.08, FL + 0.86, z0, z1), box(top, PW + 0.012, PW + 0.63, FL + 0.86, FL + 0.9, z0, z1, 0.8), box(kit, PW + 0.02, PW + 0.35, FL + 1.55, FL + 2.2, z0, z1)); const n = Math.max(1, Math.round((z1 - z0) / 0.45)), w = (z1 - z0) / n;
    for (let i = 0; i < n; i++) for (const [x, a, b] of [[PW + 0.6, FL + 0.1, FL + 0.84], [PW + 0.35, FL + 1.57, FL + 2.18]]) { const z = z0 + i * w; const d = new THREE.Mesh(new RoundedBoxGeometry(0.018, b - a, w - 0.012, 2, 0.005), kit); d.position.set(x + 0.009, (a + b) / 2, z + w / 2); d.castShadow = d.receiveShadow = true; add(d); add(box(std({ color: 0xd9b36a, metalness: 0.9, roughness: 0.3 }), x + 0.02, x + 0.032, (a + b) / 2 - 0.06, (a + b) / 2 + 0.06, z + w - 0.06, z + w - 0.05)); } };
  cab(D + 0.33, -3.05); cab(-2.25, -1.32);
  const glb = {}; await Promise.all(Object.entries({ mouse: 'shorts/mouse', cat: 'shorts/cat', gun: 'shorts/gun', cheese: 'shorts/cheese', tiny: 'hero/tiny', stove: 'razrez/stove', fridge: 'interior/fridge_steel', table: 'interior/dining_set', door: 'openings/d_oak', win: 'openings/w_tilt', plant: 'interior/plant_leafy', pend: 'interior/pend_dome', tree: 'plants/tree', tree3: 'plants/tree3', bush: 'plants/searsia', fl: 'plants/gazania', pot: 'plants/pot', stool: 'interior/ottoman', clock: 'interior/monstera' }).map(async ([k, u]) => { glb[k] = await GL.loadAsync(A + `models/${u}.glb`); }));
  W.glb = glb; const put = (k, x, y, z, ry = 0, s = 1) => { const o = soft(glb[k].scene.clone(true)); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); add(o); return o; };
  put('stove', PW + 0.0, FL, -2.65, Math.PI / 2, 1); put('fridge', PW + 0.42, FL, -0.92, Math.PI / 2, 1.02); W.tableO = put('table', -1.9, FL, -2.75, 0.0, 1.0); W.TABLE = V(-1.9, FL + 0.745, -2.75); { S.updateMatrixWorld(true); const rc = new THREE.Raycaster(), hit = (x, z) => { rc.set(V(x, 1.6, z), V(0, -1, 0)); return rc.intersectObject(W.tableO, true)[0]?.point.y; }; W.TABLE.y = hit(-1.9, -2.75); W.tableHit = hit; }
  put('door', -4.6, 0.1, -0.12, 0, 1.0); const wn = put('win', -2.2, 1.02, -0.10, 0, 1.0); wn.scale.set(1.03, 0.92, 1); wn.traverse((o) => { if (o.isMesh && /glass/i.test(o.material.name)) { o.material = new THREE.MeshStandardMaterial({ color: 0x1c2a33, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.45, envMapIntensity: 1.8 }); o.castShadow = false; } }); put('plant', -0.75, FL, -3.55, 0.4, 0.95); put('pend', -1.9, H - 0.0, -2.6, 0, 1); W.stool = put('stool', -2.25, FL, -0.85, 0.1, 1);
  W.STOOL = () => new THREE.Box3().setFromObject(W.stool).max.y - FL;
  // outside: trees, bushes, flowers by the wall, a step at the door
  put('tree', -8.2, 0, 3.4, 1, 1.35); put('tree3', -9.5, 0, -4.5, 2, 1.3); put('tree', 2.6, 0, -9.5, 3, 1.5); put('tree3', -3, 0, -9.5, 0.3, 1.4); put('bush', -6.9, 0, 0.9, 0, 0.9);
  for (const [x, z, r] of [[-3.75, 0.78, 0], [-3.4, 0.9, 2], [-3.05, 0.76, 4], [-5.7, 0.8, 1], [-6.05, 0.9, 3]]) put('fl', x, 0, z, r, 0.8); add(box(conc, -5.3, -3.9, 0, 0.08, 0.036, 0.7));
  add(new THREE.Group());

  // ---- the roof: rafters at the cut, a deck, shingles one by one, gutters
  { const RZ = (D + 0) / 2, OH = 0.38, y0 = H + 0.16, rise = 1.45, run = -RZ + OH, ang = Math.atan2(rise, -RZ), len = run / Math.cos(ang) + 0.03, sh = std({ color: 0x4a4b50, roughness: 0.95 }), roof = new THREE.Group();
    for (const s of [1, -1]) { const g = new THREE.Group(); g.position.set(0, y0 + rise + 0.12, RZ); g.rotation.y = s > 0 ? 0 : Math.PI; const h = new THREE.Group(); h.rotation.x = ang; g.add(h); const sx = s > 0 ? 1 : -1, ax = (a) => a * sx;
      const bar = (m, a, b, y, yy, z, zz) => { const o = box(m, ax(a), ax(b), y, yy, z, zz, 0.7); h.add(o); };
      bar(pine, 0.0, -0.045, -0.15, 0, 0, len); for (let x = -0.6; x > X0; x -= 0.6) bar(pine, x, x - 0.045, -0.15, 0, 0.3, len); bar(ply, 0.12, X0 - 0.2, 0, 0.018, 0, len); bar(white, 0.13, X0 - 0.21, -0.16, 0.025, len, len + 0.022); bar(white, 0.12, 0.142, -0.13, 0.03, 0, len);
      const rows = Math.ceil(len / 0.14), per = Math.ceil((0.36 - X0) / 0.32) + 1, im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.315, 0.007, 0.2), sh, rows * per), m = new THREE.Matrix4(), c = new THREE.Color(); let i = 0;
      for (let r = 0; r < rows; r++) for (let k = 0; k < per; k++) { const x = 0.15 - 0.16 - k * 0.32 + (r % 2 ? 0.16 : 0); m.compose(V(ax(Math.max(X0 - 0.1, Math.min(x, -0.01))), 0.024 + 0.004 * R(), Math.min(len - 0.09, r * 0.14 + 0.1)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.035, 0, 0)), V(1, 1, 1)); im.setMatrixAt(i, m); const v = 0.75 + 0.5 * R(); im.setColorAt(i++, c.setRGB(v, v * 0.98, v * 0.95)); }
      im.castShadow = im.receiveShadow = true; h.add(im); roof.add(g); }
    add(roof); const tri = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(-D, 0), new THREE.Vector2(-D / 2, rise)]), gb = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false }), std({ color: 0xe8e2d4 })); gb.rotation.y = Math.PI / 2; gb.position.set(X0, y0, 0); gb.castShadow = gb.receiveShadow = true; add(gb); add(box(std({ color: 0x9c4a35 }), X0, X0 + 0.1, LED, H + 0.2, D, 0));
    // the gutter and its pipe
    const gu = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6.5, 20, 1, true, Math.PI, Math.PI), std({ color: 0xf2f0ea, side: THREE.DoubleSide, roughness: 0.4 })); gu.rotation.z = Math.PI / 2; gu.position.set(X0 / 2, y0 + 0.12 - OH * Math.tan(ang) - 0.02, OH + 0.09); gu.castShadow = true; add(gu); }

  // ---- the living
  const tiny = new Tiny(glb.tiny), TS = 1.42; soft(glb.tiny.scene).scale.setScalar(TS); scene.add(glb.tiny.scene); W.tiny = tiny;
  const gun = soft(glb.gun.scene); const gw = new THREE.Group(), gi = new THREE.Group(); gi.add(gun); gun.position.set(0, -0.035, 0.55); gi.rotation.z = -Math.PI / 2; gw.add(gi); gi.scale.setScalar(0.155); scene.add(gw); W.gun = gw;   // (the grip at the group's own point, the nozzle +z)
  { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.215, 28), std({ color: 0xf2a51e, roughness: 0.35 })); b.rotation.x = Math.PI / 2; gw.add(b); W.can = b; }
  { const fg = new THREE.Group(), st = std({ color: 0xc9ced3, metalness: 0.9, roughness: 0.3 }), dk = std({ color: 0x22262b, roughness: 0.5 }), or = std({ color: 0xf07f1a, roughness: 0.35 }), cy = (r1, r2, h, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 28), m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; fg.add(o); return o; };
    cy(0.004, 0.004, 0.24, st, 0, 0, 0.205, PI / 2); cy(0.0022, 0.0045, 0.02, dk, 0, 0, 0.325, PI / 2); cy(0.011, 0.011, 0.09, dk, 0, 0, 0.055, PI / 2); cy(0.017, 0.013, 0.03, dk, 0, 0.022, 0.05); cy(0.0325, 0.0325, 0.20, or, 0, 0.142, 0.05); cy(0.027, 0.0325, 0.016, st, 0, 0.250, 0.05); cy(0.0325, 0.018, 0.012, st, 0, 0.037, 0.05); cy(0.0327, 0.0327, 0.05, std({ color: 0xfdf6e6, roughness: 0.4 }), 0, 0.14, 0.05);
    const h = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.105, 0.03, 2, 0.008), or); h.position.set(0, -0.05, 0.0); h.rotation.x = -0.25; h.castShadow = true; fg.add(h); const tr = new THREE.Mesh(new RoundedBoxGeometry(0.008, 0.055, 0.01, 2, 0.003), dk); tr.position.set(0, -0.033, 0.042); tr.rotation.x = 0.25; fg.add(tr); scene.add(fg); W.foamGun = fg;
    const pk = new THREE.Group(), bl = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0022, 0.13), st), hd = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.02, 0.10, 3, 0.009), or); bl.position.z = -0.065; hd.position.z = -0.175; pk.add(bl, hd); soft(pk); pk.scale.z = 1.35; scene.add(pk); W.pick = pk; }   // (its tip at the group's own point, +z ahead)
  const catG = soft(glb.cat.scene); catG.traverse((o) => { if (/Cube_41/.test(o.name) || /Object_54/.test(o.name)) o.visible = false; }); const cat = new THREE.Group(), ci = new THREE.Group(); ci.rotation.y = Math.PI; ci.add(catG); ci.scale.setScalar(0.125); cat.add(ci); scene.add(cat);
  const cm = new THREE.AnimationMixer(catG), acts = {}; for (const c of glb.cat.animations) { acts[c.name] = cm.clipAction(c); } W.cat = { g: cat, inner: ci, mixer: cm, acts, head: null }; catG.traverse((o) => { if (/^Head_22/.test(o.name)) W.cat.head = o; });
  { acts.SittingIdle.play(); cm.setTime(0.01); catG.updateMatrixWorld(true); const b = new THREE.Box3(), v = V(); catG.traverse((o) => { if (o.isSkinnedMesh && o.visible) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 5) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); b.expandByPoint(v); } } }); W.catBox = [b.min.toArray(), b.max.toArray()]; ci.position.y = -b.min.y * 0.125; acts.SittingIdle.stop(); }
  W.m1 = mouse(glb.mouse, 0xd8c0a4); W.m2 = mouse(glb.mouse, 0xfffaf0); W.m2.traverse((o) => { if (o.isMesh && /skin/.test(o.material.name)) { o.material.color.setRGB(2.1, 2.0, 1.9); } }); W.m3 = mouse(glb.mouse, 0xb9a48c); scene.add(W.m1, W.m2, W.m3);
  const ch = soft(glb.cheese.scene), cb = new THREE.Box3().setFromObject(ch), cc = cb.getCenter(V()); ch.position.set(-cc.x, -cb.min.y, -cc.z); const chg = new THREE.Group(); chg.add(ch); chg.scale.setScalar(0.0042); scene.add(chg); W.cheese = chg;

  // ---- the foam: one mass. Beads leave the nozzle, fly to their place and swell into each other (a smooth union), the boards bound it;
  // drawn as one skin (surface nets on a 3.5 mm grid). The mouse's pocket and its tunnel are cut out of it, open towards the camera
  { const c = 0.0035, o = [-0.133, 0.186, -0.402], N = [46, 48, 89], sz = N[0] * N[1] * N[2], E = new Float32Array(sz), F = new Float32Array(sz), K = 0.0055, id = (i, j, k) => i + N[0] * (j + N[1] * k);
    const tipAt = (u) => V(-0.030 + 0.010 * Math.sin(u * 21), 0.262 + 0.016 * u + 0.008 * Math.sin(u * 26), -0.293 - 0.052 * u * u);
    W.foamTip = tipAt; const n = 150, B = []; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, z = -0.148 - 0.200 * u ** 0.85 + (R() - 0.5) * 0.02, out = z < -0.318, r = 0.019 + 0.009 * R(); B.push({ u, p: V(-0.016 - 0.105 * R(), out ? 0.232 + 0.085 * R() : 0.262 + 0.052 * R(), z), r }); }
    for (let i = 0; i < 26; i++) B.push({ u: 0.10 * R(), p: V(-0.016 - 0.105 * R(), 0.232 + 0.03 * R(), -0.150 - 0.012 * R()), r: 0.017 }, { u: 0.78 + 0.16 * R(), p: V(-0.016 - 0.105 * R(), 0.232 + 0.03 * R(), -0.312 - 0.02 * R()), r: 0.019 });
    const geo = new THREE.BufferGeometry(), MX = 60000, P = new Float32Array(MX * 3), NR = new Float32Array(MX * 3), CO = new Float32Array(MX * 3), IX = new Uint32Array(MX * 6); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(NR, 3)); geo.setAttribute('color', new THREE.BufferAttribute(CO, 3)); geo.setIndex(new THREE.BufferAttribute(IX, 1));
    const pore = (() => { const k = document.createElement('canvas'); k.width = k.height = 512; const x = k.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 2600; i++) { const a = R() * 512, b = R() * 512, r = 1.5 + 5 * R() ** 3; x.fillStyle = `rgba(${R() < 0.6 ? '30,30,30' : '210,210,210'},${0.10 + 0.25 * R()})`; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } const t = new THREE.CanvasTexture(k); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
    const UVs = new Float32Array(MX * 2); geo.setAttribute('uv', new THREE.BufferAttribute(UVs, 2)); const fm = new THREE.Mesh(geo, std({ color: 0xffffff, vertexColors: true, roughness: 0.62, bumpMap: pore, bumpScale: 1.2, side: THREE.DoubleSide })); fm.castShadow = fm.receiveShadow = true; fm.frustumCulled = false; scene.add(fm); W.foamO = fm; let key = '';
    const CELL = new Int32Array(sz);
    // T: seconds of spraying gone, D: how long it lasts; gnaw 0…1; duck: the mouse's pocket is always there
    W.foam = (T, D, gnaw) => { const kk = `${Math.min(T, D + 2.5).toFixed(3)} ${gnaw.toFixed(3)}`; if (kk === key) return; key = kk; E.fill(0); fm.visible = T > 0.02; if (!fm.visible) return;
      for (const b of B) { const t = T - b.u * D; if (t <= 0) continue; const fly = Math.min(1, t / 0.22), r = b.r * (0.26 + 0.74 * (1 - Math.exp(-2.6 * t))), q = tipAt(b.u).lerp(b.p, fly), R2 = r + 0.022; const lo = [0, 1, 2].map((a) => Math.max(0, Math.floor((q.getComponent(a) - R2 - o[a]) / c))), hi = [0, 1, 2].map((a) => Math.min(N[a] - 1, Math.ceil((q.getComponent(a) + R2 - o[a]) / c)));
        for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) { const d = Math.hypot(o[0] + i * c - q.x, o[1] + j * c - q.y, o[2] + k * c - q.z) - r; if (d < 0.022) E[id(i, j, k)] += Math.exp(-d / K); } }
      const ze = -0.262 - 0.150 * gnaw;
      for (let k = 0; k < N[2]; k++) { const z = o[2] + k * c, slab = Math.min(Math.abs(z - (G.dry[0] + G.dry[1]) / 2) - 0.0065, Math.abs(z - (G.sheath[0] + G.sheath[1]) / 2) - 0.0075); for (let j = 0; j < N[1]; j++) { const y = o[1] + j * c; for (let i = 0; i < N[0]; i++) { const x = o[0] + i * c, q = id(i, j, k); let d = E[q] > 1e-9 ? -K * Math.log(E[q]) : 0.05;
        d = Math.max(d, x - 0.007, HOLE.x - x); d = Math.max(d, z + 0.106, -Math.max(slab, -Math.max(HOLE.y0 - y, y - HOLE.y1)));
        const w = 0.0028 * Math.sin(x * 190 + z * 230) * Math.sin(y * 290 + z * 120), dx = Math.max(0, -0.048 - x);
        d = Math.max(d, 0.036 - Math.hypot(dx, (y - 0.214) * 0.95, Math.max(0, Math.abs(z + 0.237) - 0.026)) + w * 0.4);                                   // the pocket
        if (gnaw > 0) d = Math.max(d, 0.025 - Math.hypot(dx, y - 0.241, Math.max(0, z + 0.25, ze - z)) + w);              // the tunnel
        F[q] = i === 0 || j === 0 || k === 0 || i === N[0] - 1 || j === N[1] - 1 || k === N[2] - 1 ? 0.02 : d; } } }
      let nv = 0, ni = 0; CELL.fill(-1); const S = [1, N[0], N[0] * N[1]];
      for (let k = 0; k < N[2] - 1; k++) for (let j = 0; j < N[1] - 1; j++) for (let i = 0; i < N[0] - 1; i++) { const q = id(i, j, k); let m = 0, sx = 0, sy = 0, sz2 = 0, ct = 0; for (let e = 0; e < 8; e++) if (F[q + (e & 1) + (e & 2 ? S[1] : 0) + (e & 4 ? S[2] : 0)] < 0) m |= 1 << e; if (m === 0 || m === 255) continue;
        for (let e = 0; e < 8; e++) for (const f of [1, 2, 4]) if (!(e & f)) { const g = e | f; if (((m >> e) & 1) === ((m >> g) & 1)) continue; const a = F[q + (e & 1) + (e & 2 ? S[1] : 0) + (e & 4 ? S[2] : 0)], b = F[q + (g & 1) + (g & 2 ? S[1] : 0) + (g & 4 ? S[2] : 0)], t = a / (a - b); sx += (e & 1) + (f === 1 ? t : 0); sy += (e >> 1 & 1) + (f === 2 ? t : 0); sz2 += (e >> 2 & 1) + (f === 4 ? t : 0); ct++; }
        if (nv >= MX) break; CELL[q] = nv; const x = o[0] + (i + sx / ct) * c, y = o[1] + (j + sy / ct) * c, z = o[2] + (k + sz2 / ct) * c; P[3 * nv] = x; P[3 * nv + 1] = y; P[3 * nv + 2] = z;
        let gx = 0, gy = 0, gz = 0; for (let e = 0; e < 8; e++) { const f = F[q + (e & 1) + (e & 2 ? S[1] : 0) + (e & 4 ? S[2] : 0)]; gx += e & 1 ? f : -f; gy += e & 2 ? f : -f; gz += e & 4 ? f : -f; } const l = Math.hypot(gx, gy, gz) || 1; NR[3 * nv] = gx / l; NR[3 * nv + 1] = gy / l; NR[3 * nv + 2] = gz / l; UVs[2 * nv] = (z + x * 0.6) * 9; UVs[2 * nv + 1] = (y - x * 0.5) * 9;
        const raw = gnaw > 0 ? Math.max(0, 1 - Math.max(0, Math.hypot(Math.max(0, -0.048 - x), y - 0.241, Math.max(0, z + 0.25, ze - z)) - 0.026) / 0.006) : 0, v = 1 - 0.16 * Math.max(0, -NR[3 * nv + 1]); CO[3 * nv] = 0.88 * v + 0.03 * raw; CO[3 * nv + 1] = (0.68 + 0.06 * raw) * v; CO[3 * nv + 2] = (0.33 + 0.10 * raw) * v; nv++; }
      for (let k = 1; k < N[2] - 1; k++) for (let j = 1; j < N[1] - 1; j++) for (let i = 1; i < N[0] - 1; i++) { const q = id(i, j, k), a = F[q] < 0; for (let e = 0; e < 3; e++) { const b = F[q + S[e]] < 0; if (a === b) continue; const u = S[(e + 1) % 3], w = S[(e + 2) % 3], v = [CELL[q], CELL[q - u], CELL[q - u - w], CELL[q - w]]; if (v.some((x) => x < 0) || ni + 6 > IX.length) continue; const t = a ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const h of t) IX[ni++] = v[h]; } }
      geo.setDrawRange(0, ni); for (const h of ['position', 'normal', 'color', 'uv']) geo.attributes[h].needsUpdate = true; geo.index.needsUpdate = true; W.foamN = nv; }; }
  // crumbs, drops, rain — pools of instances set by the film's time
  const pool = (n, geo, mat) => { const p = new THREE.InstancedMesh(geo, mat, n); p.frustumCulled = false; p.castShadow = false; scene.add(p); p.count = n; return p; };
  W.crumb = pool(90, new THREE.IcosahedronGeometry(1, 0), std({ color: 0xf6dc8e })); W.water = new THREE.MeshPhysicalMaterial({ color: 0x86bfdc, roughness: 0.04, transparent: true, opacity: 0.6, envMapIntensity: 1.6, depthWrite: false });
  W.drop = pool(1000, new THREE.SphereGeometry(1, 8, 6), W.water); W.rain = pool(2600, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xdce8f2, transparent: true, opacity: 0.36, depthWrite: false }));
  W.lvl = box(W.water, 0, 1, 0, 1, 0, 1); W.lvl.geometry = new THREE.BoxGeometry(1, 1, 1); W.lvl.castShadow = false; W.lvl.renderOrder = 3; scene.add(W.lvl);
  // the slots: sealant plugs, steel mesh, a glow that marks them
  { const k = document.createElement('canvas'); k.width = 32; k.height = 160; const x = k.getContext('2d'); x.clearRect(0, 0, 32, 160); x.strokeStyle = '#fff'; x.lineWidth = 2.6; for (let i = -160; i < 200; i += 9) { x.beginPath(); x.moveTo(-4, i); x.lineTo(36, i + 40); x.moveTo(36, i); x.lineTo(-4, i + 40); x.stroke(); } x.strokeRect(1, 1, 30, 158); const t = new THREE.CanvasTexture(k), mm = std({ map: t, alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.85, roughness: 0.3, color: 0xe6ebf0, emissive: 0x59616a, emissiveIntensity: 0.6 });
    const fr = document.createElement('canvas'); fr.width = 64; fr.height = 128; { const y = fr.getContext('2d'); y.strokeStyle = '#fff'; y.lineWidth = 11; y.strokeRect(6, 6, 52, 116); y.fillStyle = 'rgba(255,255,255,.18)'; y.fillRect(0, 0, 64, 128); } const seal = std({ color: 0xf5f3ee, roughness: 0.45 }), glow = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fr), color: 0xffc21a, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }); W.glow = glow; const sg = new RoundedBoxGeometry(0.0135, BH + 0.006, 0.016, 3, 0.005);
    W.slots = SLOTS.map((sx) => { const p = new THREE.Mesh(sg, seal), g = new THREE.Group(), gl = new THREE.Mesh(new THREE.PlaneGeometry(0.042, BH + 0.034), glow.clone()); p.castShadow = p.receiveShadow = true; for (const z of [0, -0.02, -0.04]) { const a = new THREE.Mesh(new THREE.PlaneGeometry(J + 0.002, BH), mm); a.position.z = z; { const q = a.geometry = new THREE.PlaneGeometry(J + 0.002, BH, 3, 10), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, (R() - 0.5) * 0.004); q.computeVertexNormals(); } g.add(a); } gl.renderOrder = 9; scene.add(p, g, gl); gl.position.set(sx, LED + BH / 2, 0.006); return { x: sx, y: LED + BH / 2, plug: p, mesh: g, glow: gl }; }); }
  W.scene = scene; return W;
}
export function JOINT(i) { return -(0.2225 + PX * i); }
