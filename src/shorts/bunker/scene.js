// The yard with a hole in it: the set of both bunker films. Metres. The lawn is y = 0, the street is at +z, the hole lies behind the plane z = 0.
// The section is that plane: cut (G.cut) removes everything in front of it, W.face paints the earth there, with the buried thing's walls.
// The base (sky, sun, houses, Tiny) is the programmer's set.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildScene as base, boxG, R, tex, std, soft, mesh, NOISE, paper, GL } from '../coder/scene.js';
import { neighbour } from '../neighbour.js';
export { R, TS } from '../coder/scene.js';
const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z), mix = (a, b, k) => a + (b - a) * k, ss = (a, b, t) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const U = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
// the things in the ground: the steel box, the pipe
export const BW = 1.2, BY0 = -3.1, BH = 2.6, LEN = 6, RI = 1.25, RO = 1.45, CY = -1.65, SH = 0.42, SZ0 = -0.92;
// cut: what is nearer than this is gone; kind: 0 plain, 1 box, 2 pipe; crush: how far the box has given in; cy: the pipe's axis; shaft: the top of the hatch's shaft; wl, wa: water in the soil
export const G = U({ time: 0, cut: 99, kind: 0, crush: 0, cy: CY, shaft: -9, wl: -9, wa: 0, wet: 0, bot: -9 });
export const boxSide = (v, c) => BW * (1 - 0.46 * c * Math.sin(PI * Math.min(1, Math.max(0, v))) ** 0.8), boxTop = (u, c) => BY0 + BH - c * 0.95 * Math.max(0, 1 - Math.abs(u) ** 1.7);
const lat = Array.from({ length: 1024 }, R), vn = (x, z) => { const X = x + 512, Z = z + 512, i = Math.floor(X), j = Math.floor(Z), f = X - i, h = Z - j, a = (q, w) => lat[(((q * 37 + w * 101) % 1024) + 1024) % 1024], s = (u) => u * u * (3 - 2 * u); return mix(mix(a(i, j), a(i + 1, j), s(f)), mix(a(i, j + 1), a(i + 1, j + 1), s(f)), s(h)); };
export const noise = (x, z) => vn(x * 0.9, z * 0.9) * 0.55 + vn(x * 2.3 + 7, z * 2.3) * 0.3 + vn(x * 5.3, z * 5.3 + 3) * 0.15;

export async function buildScene(renderer, { people = 3 } = {}) {
  const W = await base(renderer), { scene, glb, put } = W, add = (...o) => scene.add(...o);
  for (const o of [W.lawn, W.dirt, W.face, W.blades, W.pallet, ...W.siteO, W.house, W.good, W.kb, W.office, W.roll, W.demo, W.bucket]) { o.visible = false; o.removeFromParent(); } glb.glasses.scene.visible = false; W.outfit(1);
  W.far.position.set(0, 0, -12.5); W.street.position.z = 3.0; { const h = W.far.children[1].clone(true); h.position.set(-0.6, 0, -1.6); h.rotation.y = 0; W.far.add(h); W.home = h; }
  const clip = new THREE.Plane(V(0, 0, -1), 99); W.clip = clip; renderer.localClippingEnabled = true; const cp = (m) => { m.clippingPlanes = [clip]; return m; }; W.cp = cp;
  // night: the sky's own factor
  W.sky.uniforms.nk = { value: V(1, 1, 1) }; W.sky.fragmentShader = W.sky.fragmentShader.replace('uniform float st,tm;', 'uniform float st,tm;uniform vec3 nk;').replace(/gl_FragColor=vec4\((.*)\);\}/, 'gl_FragColor=vec4($1);gl_FragColor.rgb*=nk;}'); W.sky.needsUpdate = true;
  const lawnT = await tex('textures/lawn/col.jpg', true), dirtT = await tex('textures/excavated_soil_wall/diff.jpg', true), gravT = await tex('textures/gravel_floor_02/diff.jpg', true), concT = await tex('textures/rough_concrete/diff.jpg', true, 0.5), concN = await tex('textures/rough_concrete/nor_gl.jpg', false, 0.5), smT = await tex('textures/painted_plaster_wall/diff.jpg', true, 0.4), plankT = await tex('textures/raw_plank_wall/diff.jpg', true, 0.6);
  Object.assign(W, { lawnT, dirtT, gravT, concT, concN, smT, plankT });
  const inject = (m, key, vert, frag, extra = {}) => { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uCut: G.cut, uK: G.kind, uC: G.crush, uCy: G.cy, uSh: G.shaft, uWl: G.wl, uWa: G.wa, uWet: G.wet, uT: G.time, uBot: G.bot, dMap: { value: dirtT }, gMap: { value: gravT } }, extra);
      s.vertexShader = 'attribute vec3 aG; varying vec3 vG; varying vec3 vW; varying vec3 vN2;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${vert}`);
      s.fragmentShader = `uniform float uCut,uK,uC,uCy,uSh,uWl,uWa,uWet,uT,uBot; uniform sampler2D dMap,gMap,hMap; varying vec3 vG; varying vec3 vW; varying vec3 vN2; float wR=0.;\n${NOISE}\n` + s.fragmentShader.replace('#include <map_fragment>', `{ ${frag} }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,wR);'); }; m.customProgramCacheKey = () => 'bk' + key; return m; }; W.inject = inject;

  // ---- the ground: one height field. aG: grass, gravel, wet
  const line = (parts) => { const o = []; for (const [a, b, n] of parts) for (let i = 0; i < n; i++) o.push(a + (b - a) * i / n); o.push(parts[parts.length - 1][1]); return o; };
  const xs = line([[-90, -20, 12], [-20, -8, 20], [-8, 8, 178], [8, 20, 20], [20, 90, 12]]), zs = line([[-90, -20, 12], [-20, -10, 16], [-10, 2.2, 134], [2.2, 9, 40], [9, 60, 14]]);
  { const nx = xs.length, nz = zs.length, P = new Float32Array(nx * nz * 3), A = new Float32Array(nx * nz * 3), I = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3; P[k] = xs[i]; P[k + 2] = zs[j]; if (i && j) { const a = (j - 1) * nx + i - 1, b = a + 1, c = a + nx, d = c + 1; I.push(a, c, b, b, c, d); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aG', new THREE.BufferAttribute(A, 3)); g.setIndex(I); g.computeVertexNormals();
    const m = inject(std({ map: lawnT, roughness: 0.95 }), 'ter', 'vG=aG; vW=(modelMatrix*vec4(position,1.)).xyz; vN2=normal;', `if(vW.z>uCut) discard; vec2 q=vW.xz; vec2 qs=abs(vN2.y)<.6?(abs(vN2.x)>abs(vN2.z)?vec2(vW.z,vW.y*1.1):vec2(vW.x,vW.y*1.1)):q; float n=fb(q*2.6), n4=fb(q*9.);
      vec3 g=texture2D(map,q*.42).rgb*texture2D(map,q*.093+.3).rgb*6.2; g*=vec3(1.,1.0,.60)*(.80+.45*fb(q*.45)); vec3 d=texture2D(dMap,qs*.45).rgb*vec3(.80,.68,.56)*(.75+.5*fb(qs*1.7)); d*=mix(1.,.80,smoothstep(-.4,-2.6,vW.y)); d=mix(d,vec3(.16,.10,.06)*(.7+.6*n4),smoothstep(-.20,-.10,vW.y)*(1.-smoothstep(-.02,.0,vW.y))*step(vN2.y,.7)*.8); vec3 s=texture2D(gMap,q*.6).rgb*vec3(1.05,1.05,1.08);
      float kg=smoothstep(.42,.58,vG.x+.30*(n-.5)+.12*(n4-.5))*smoothstep(.45,.72,vN2.y); vec3 c=mix(d,g,kg); c=mix(c,s,smoothstep(.4,.6,vG.y+.2*(n4-.5)));
      float w=clamp(uWet*(1.-.45*kg)+vG.z,0.,1.); c*=mix(vec3(1.),vec3(.52,.47,.44),w*(1.-.4*kg)); wR=w*(1.-kg)*(.25+.75*smoothstep(.4,.62,fb(q*1.3+3.))); diffuseColor.rgb*=c;`);
    const M = new THREE.Mesh(g, m); M.receiveShadow = true; M.castShadow = true; M.frustumCulled = false; add(M); W.ter = M;
    W.setGround = (f) => { const p = g.attributes.position.array, a = g.attributes.aG.array; for (let k = 0; k < p.length; k += 3) { const r = f(p[k], p[k + 2]); p[k + 1] = r[0]; a[k] = r[1]; a[k + 1] = r[2]; a[k + 2] = r[3]; } g.attributes.position.needsUpdate = g.attributes.aG.needsUpdate = true; g.computeVertexNormals(); }; }

  // ---- the section, z = 0: painted by depth; its top edge is the ground's profile; the buried thing is an opening with its walls cut
  { const N = 640, X0 = -16, X1 = 16, D = new Float32Array(N * 4), ht = new THREE.DataTexture(D, N, 1, THREE.RGBAFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; const g = new THREE.PlaneGeometry(32, 26); g.translate(0, -9.5, 0); g.setAttribute('aG', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    const m = inject(std({ map: dirtT, roughness: 0.97 }), 'face', 'vG=aG; vW=(modelMatrix*vec4(position,1.)).xyz; vN2=normal;', `float u=(vW.x+16.)/32.*640.-.5, i0=floor(u); float hh=mix(texture2D(hMap,vec2((i0+.5)/640.,.5)).r,texture2D(hMap,vec2((i0+1.5)/640.,.5)).r,u-i0); float y=vW.y,x=vW.x; float wall=0.,steel=0.;
      if(uK>.5&&uK<1.5){ float v=clamp((y-(${BY0.toFixed(2)}))/${BH.toFixed(2)},0.,1.); float s=${BW.toFixed(2)}*(1.-.46*uC*pow(sin(3.14159*v),.8)); float tp=${(BY0 + BH).toFixed(2)}-uC*.95*max(0.,1.-pow(min(1.,abs(x)/${BW.toFixed(2)}),1.7)); float t=.055; if(abs(x)<s-t&&y>${BY0.toFixed(2)}+t&&y<tp-t) discard; if(abs(x)<s&&y>${BY0.toFixed(2)}&&y<tp) steel=1.; }
      if(uK>2.5){ if(x<1.82&&x>-1.82+uC*max(0.,y+3.03)&&y>-3.25&&y<-.60) discard; }
      if(uK>1.5&&uK<2.5){ float r=length(vec2(x,y-uCy)); bool sh=uSh>-8.&&y>uCy&&y<uSh; if(r<${RI.toFixed(2)}||(sh&&abs(x)<${SH.toFixed(2)}-.03)) discard; if(r<${RO.toFixed(2)}) wall=1.; if(sh&&abs(x)<${SH.toFixed(2)}+.04&&wall<.5) steel=1.; }
      if(y>hh&&wall+steel<.5) discard;
      float n=fb(vec2(x,y)*vec2(1.1,3.)), n3=fb(vec2(x,y)*7.), w1=fb(vec2(x*.6,3.))-.5; float nat=min(hh,.0);
      vec3 loam=vec3(.45,.31,.20), clay=vec3(.61,.47,.31), deep=vec3(.38,.36,.35), fill=vec3(.42,.31,.21), top=vec3(.17,.10,.06);
      vec3 c=mix(loam,clay,1.-smoothstep(-1.75,-1.55,y+w1*.4)); c=mix(c,deep,1.-smoothstep(-4.3,-4.1,y+w1*.6)); float dug=smoothstep(.06,-.02,abs(x)-2.05-.12*(y+3.2)+.08*w1)*smoothstep(uBot-.02,uBot+.03,y); if(uK>2.5) dug=smoothstep(.06,-.04,abs(x)-2.5-(y+3.4)+.10*w1)*step(-3.41,y); float up=smoothstep(.0,.05,y); c=mix(c,fill*(.78+.5*n3),max(dug,up)); c=mix(c,top,smoothstep(-.17,-.12,y-hh+.05*w1)*(1.-up*.6)); c*=.76+.30*n+.24*n3;
      vec2 q=vec2(x,y)*1.7, ci=floor(q); if(h21(ci+9.)>.72){ vec2 o=vec2(h21(ci+1.),h21(ci+5.))*.5+.25, e=(fract(q)-o)*vec2(1.,1.35); float rd=.04+.12*h21(ci+3.); c=mix(c,vec3(.52,.48,.42)*(.7+.5*smoothstep(-rd,rd,e.y)),smoothstep(rd,rd-.02,length(e)+.03*n3)*(1.-max(dug,up)*.7)); }
      float wl=uWl+.012*sin(x*3.+uT*1.6); float side=1.-smoothstep(3.2,5.4,abs(x)+.5*w1); float k=uWa*smoothstep(wl+.02,wl-.05,y)*mix(.45,1.,max(dug,side)); float cau=.5+.5*sin(18.*fb(vec2(x*1.6,y*2.2+uT*.35))); c=mix(c,vec3(.06,.38,.80)*(.75+.5*n3)+vec3(.05,.16,.2)*cau*cau*1.6,k*(.42+.26*smoothstep(.5,.62,n3))); c*=1.-.22*k; if(abs(y-wl)<.016&&uWa>.4&&side>.2) c=vec3(.45,.85,1.);
      if(wall>.5) c=vec3(.66,.66,.63)*(.80+.25*n3+.12*n); if(steel>.5) c=vec3(.33,.36,.40)*(.85+.3*n3);
      diffuseColor.rgb=pow(c,vec3(1.75))*.62;`, { hMap: { value: ht } });
    const M = new THREE.Mesh(g, m); M.receiveShadow = true; M.visible = false; add(M); W.face = M; W.setFace = (f) => { for (let i = 0; i < N; i++) D[i * 4] = f(X0 + (X1 - X0) * (i + 0.5) / N, -0.004)[0]; ht.needsUpdate = true; }; }

  // ---- grass
  { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.12, 1, 0.25], 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0.3, 0, 1, 0.3, 0, 1, 0.3], 3)); const n = 46000, im = new THREE.InstancedMesh(bg, cp(std({ side: THREE.DoubleSide, roughness: 0.8 })), n), S = [], q = new THREE.Quaternion(), c = new THREE.Color(), hid = new THREE.Matrix4().makeScale(0, 0, 0), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const x = -8.5 + 17 * R(), z = -10 + 19 * R(), h = 0.05 + 0.06 * R(); q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.7, R() * 6.28, (R() - 0.5) * 0.7)); S.push([x, z, q.clone(), V(0.012, h, h)]); im.setColorAt(i, c.setHSL(0.21 + 0.07 * R(), 0.46 + 0.18 * R(), 0.25 + 0.17 * R())); } im.receiveShadow = true; im.frustumCulled = false; add(im); W.blades = im;
    W.setBlades = (f) => { S.forEach(([x, z, q, s], i) => { const r = f(x, z); if (r[1] < 0.55 + 0.3 * ((i * 7) % 10) / 10 || r[2] > 0.3 || r[4]) im.setMatrixAt(i, hid); else im.setMatrixAt(i, m.compose(V(x, r[0] - 0.005, z), q, s)); }); im.instanceMatrix.needsUpdate = true; }; }

  // ---- fences at the sides of the plot, bushes, trees
  { const wh = std({ color: 0xe8e4da, roughness: 0.6 }), g = []; for (const s of [-1, 1]) { for (let z = -11; z < 9; z += 0.17) g.push(boxG(s * 8.6 - 0.012, s * 8.6 + 0.012, 0.05, 0.95, z, z + 0.095)); for (const y of [0.3, 0.72]) g.push(boxG(s * 8.6 + 0.012, s * 8.6 + 0.05, y, y + 0.07, -11, 9)); } W.fence = mesh(mergeGeometries(g), cp(wh)); add(W.fence); }
  [[-7.6, -9.5, 1.5], [7.7, -9.2, 1.7], [7.9, -6.6, 1.1], [-7.9, -5.2, 1.0]].forEach(([x, z, h], i) => { const b = put(glb.bush.scene, { h }); b.position.set(x, 0, z); b.rotation.y = i * 2; add(b); });

  // ---- drops, dust, clods, blue arrows of the water
  W.hid = new THREE.Matrix4().makeScale(0, 0, 0);
  { const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0x8fd0f0, roughness: 0.05, transparent: true, opacity: 0.9, envMapIntensity: 1.6 }), 900); im.frustumCulled = false; add(im); W.drops = im; const g2 = new THREE.IcosahedronGeometry(1, 1), p = g2.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.4 * vn(p.getX(i) * 3 + 9, p.getY(i) * 3 + p.getZ(i) * 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g2.computeVertexNormals(); const cl = new THREE.InstancedMesh(g2, cp(std({ map: dirtT, color: 0x98806a, roughness: 1 })), 1200); cl.castShadow = cl.receiveShadow = true; cl.frustumCulled = false; add(cl); W.clods = cl; }

  // ---- people: three neighbours; the TV
  const tinyG = await GL.loadAsync('assets/models/hero/tiny-office.glb').catch(() => null);
  W.nbs = []; for (let i = 0; i < people; i++) { const g = i ? await GL.loadAsync('assets/models/hero/tiny-office.glb') : tinyG; soft(g.scene); const n = neighbour(g, ['#b5382c', '#2f6fb0', '#3f8f4a'][i]); if (i) n.root.scale.multiplyScalar([1, 0.72, 0.66][i]); n.root.visible = false; add(n.root); W.nbs.push(n); }
  { const g = await GL.loadAsync('assets/models/hero/tiny-office.glb'); soft(g.scene); W.anchor = neighbour(g, '#27407a'); }
  { const g = (await GL.loadAsync('assets/models/shorts/tv.glb')).scene; soft(g); const o = put(g, { h: 0.62 }); W.tv = o; add(o); o.updateMatrixWorld(true); W.tvBox = new THREE.Box3().setFromObject(o); }
  return W;
}
