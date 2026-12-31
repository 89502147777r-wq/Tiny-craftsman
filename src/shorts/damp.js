// Damp, frost, drops, vapour and raised mould for the shorts (the owner 2026-12-31, after the log-house film: docs/formula-svodnaya.md, «Влага, иней, плесень, пар»).
// Every effect is a state 0…1 the film sets each frame — nothing keeps its own clock, so any second can be drawn on its own.
import * as THREE from 'three';
const cl = (v) => Math.min(1, Math.max(0, v)), ease = (u) => { u = cl(u); return u * u * (3 - 2 * u); };
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
export const NOISE = `float dh(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float dn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float df(vec3 p){ return dn(p)*.5+dn(p*2.03+7.1)*.27+dn(p*4.1+3.7)*.15+dn(p*8.3+1.9)*.08; }`;

// Water and ice INSIDE a material: a torn front that travels. const F = front(mat, { from, dir, tear }); F.wet.set(a, b) — wet between a and b metres along dir; F.ice.value = metres where the ice begins (or 99).
// at: a point + reach instead of a line: F.spot.set(x, y, z, radius) — a damp patch that spreads from a cold corner.
export function front(mat, o = {}) {
  const U = { dFrom: { value: o.from ?? new THREE.Vector3() }, dDir: { value: (o.dir ?? new THREE.Vector3(1, 0, 0)).clone().normalize() }, dWet: { value: new THREE.Vector2(9, 9) }, dIce: { value: 99 }, dSpot: { value: new THREE.Vector4(0, 0, 0, 0) }, dTear: { value: o.tear ?? 0.02 }, dDark: { value: new THREE.Color(o.dark ?? 0x8f7f72) }, dBlue: { value: new THREE.Color(o.blue ?? 0xb4d2ea) } };
  const was = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { was?.call(mat, s, r); Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 dw_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ndw_=instanceMatrix*dw_;\n#endif\nvDw=(modelMatrix*dw_).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vDw; uniform vec3 dFrom,dDir,dDark,dBlue; uniform vec2 dWet; uniform vec4 dSpot; uniform float dIce,dTear; float dW_=0., dI_=0.;\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float n=(df(vDw*22.)-.5)*2., g=(df(vDw*90.)-.5)*2., s=dot(vDw-dFrom,dDir)+dTear*(n*1.3+g*.5);
        dW_=smoothstep(dWet.x-.004,dWet.x+.005,s)*(1.-smoothstep(dWet.y-.005,dWet.y+.004,s));
        if(dSpot.w>0.){ float d=length(vDw-dSpot.xyz)+dSpot.w*(n*.42+g*.1); dW_=max(dW_,(1.-smoothstep(dSpot.w*.45,dSpot.w*1.05,d))); }
        dI_=smoothstep(dIce-.003,dIce+.006,s); dW_*=1.-dI_;
        diffuseColor.rgb*=mix(vec3(1.),dDark*(.92+.16*n),dW_);
        float rim=smoothstep(.02,.45,dW_)*(1.-smoothstep(.45,.98,dW_)); diffuseColor.rgb*=1.-.16*rim;            // the tide line: a little darker than the damp behind it
        vec3 wv=vDw*130.+3.*vec3(df(vDw*40.),df(vDw*40.+5.),0.); float vein=(1.-smoothstep(.0,.10,abs(dn(wv)-.5)))*.45+(1.-smoothstep(.0,.09,abs(dn(wv*2.3+4.)-.5)))*.3+smoothstep(.72,.9,dn(vDw*620.))*.5; vec3 ic=mix(dBlue,vec3(.96,.985,1.),clamp(vein+.25*n,0.,1.));
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(ic,diffuseColor.rgb*1.35*dBlue,.34),dI_); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.34,dW_*.85),.28,dI_*.8);'); };
  const key = mat.customProgramCacheKey?.bind(mat); mat.customProgramCacheKey = () => (key ? key() : '') + 'damp'; mat.needsUpdate = true;
  return { U, wet: U.dWet.value, ice: U.dIce, spot: U.dSpot.value };
}

// Mould you can touch: colonies of lumpy tufts, born from the cold point outwards, first along the seams. surf(u, v) → { p, n } on the wall; order(u, v) → 0…1 when that place is reached. M.grow(k)
export function mould({ surf, order, n = 5200, colonies = 150, size = 1, seed = 5, tint = [0x141a10, 0x26311b, 0x4a5633] }) {
  const R = rng(seed), g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, v = new THREE.Vector3(); { const q = {}; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const k = v.toArray().map((x) => x.toFixed(3)).join(); q[k] ??= 0.74 + R() * 0.5; v.multiplyScalar(q[k]); P.setXYZ(i, v.x, v.y, v.z); } } g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 }); mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float f=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.); totalEmissiveRadiance+=vec3(.15,.19,.12)*pow(f,3.)*.5; }'); };   // (a pale fuzz at the edge of a tuft)
  const mesh = new THREE.InstancedMesh(g, mat, n), T = [], C = tint.map((c) => new THREE.Color(c)), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), m = new THREE.Matrix4(), S = new THREE.Vector3(), Qr = new THREE.Quaternion(), col = new THREE.Color(); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const K = []; for (let tries = 0; K.length < colonies && tries < 60000; tries++) { const a = R(), b = R(), o = order(a, b); if (o <= 1 && R() < (1.02 - o) ** 2.6) K.push([a, b, o, (0.3 + R() * 0.7) * (1.25 - 0.95 * o)]); }
  for (let i = 0; i < n; i++) { const c = K[Math.min(K.length - 1, Math.floor(R() ** 1.15 * K.length))], loose = R() < 0.05 + 0.4 * c[2], a = R() * 6.283, r = (loose ? 0.9 + R() ** 2 * 3.4 : R() ** 0.7) * c[3], s = surf(c[0], c[1], Math.cos(a) * r, Math.sin(a) * r); if (!s) continue;
    const big = (loose ? 0.4 : 1) * (0.35 + R() ** 2 * 1.2) * (1.15 - 0.45 * Math.min(r, 1.6)) * (1.2 - 0.7 * c[2]); T.push({ i: T.length, p: s.p, q: new THREE.Quaternion().setFromUnitVectors(Z, s.n).multiply(Qr.setFromAxisAngle(Z, R() * 6.283)), n: s.n, s: 0.0046 * size * Math.max(0.16, big), t: cl(c[2] * 0.86 + Math.min(r, 2.4) * 0.07 + R() * 0.05), f: 0.55 + R() * 0.5 }); col.copy(C[0]).lerp(C[1], R()).lerp(C[2], R() ** 3 * (0.4 + 0.6 * c[2])); mesh.setColorAt(T.length - 1, col); }
  mesh.count = T.length; return { mesh, grow(k) { for (const c of T) { const u = ease((k * 1.12 - c.t) / 0.12), s = c.s * u; m.compose(v.copy(c.p).addScaledVector(c.n, s * 0.25), c.q, S.set(s, s * (0.8 + 0.4 * c.f), s * c.f * 0.8)); mesh.setMatrixAt(c.i, m); } mesh.instanceMatrix.needsUpdate = true; } };
}

// Drops of dew on a wall or in a cut: a lens — dark above, bright below (the picture turned over), a thin rim, a spark. L: [{ p, n, r, t }] with t 0…1 when it is born. D.set(k, slide) — slide(i) metres it has run down
export function drops(L, o = {}) {
  const g = new THREE.SphereGeometry(1, 20, 14), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); P.setX(i, P.getX(i) * (y > 0 ? 1 - 0.42 * y * y : 1)); P.setY(i, y > 0 ? y * 1.25 : y * 0.95); } g.computeVertexNormals();
  const U = { cBack: { value: new THREE.Color(o.back ?? 0xcfc6ba) }, cSky: { value: new THREE.Color(o.sky ?? 0xffffff) }, uL: { value: new THREE.Vector3(-0.42, 0.55, 0.72).normalize() }, uFr: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vN,vE; varying float vY; void main(){ vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(normalMatrix*mat3(instanceMatrix)*(normal/vec3(1.,1.,.3))); vE=normalize(-p.xyz); vY=position.y; gl_Position=projectionMatrix*p; }',
    fragmentShader: `varying vec3 vN,vE; varying float vY; uniform vec3 cBack,cSky,uL; uniform float uFr; void main(){ vec3 n=normalize(vN); float f=1.-clamp(dot(n,vE),0.,1.), y=clamp(vY*.5+.5,0.,1.); vec3 c=cBack*mix(1.35,.38,smoothstep(.05,.95,y)); c=mix(c,cBack*.16,smoothstep(.5,.95,f)*.8); c+=cSky*.5*smoothstep(.3,.05,abs(f-.62))*(1.-y)*.8; vec3 h=normalize(uL+vE); c+=cSky*3.*smoothstep(.972,.99,dot(n,h)); c=mix(c,vec3(.8,.9,1.)*(.55+.6*n.y*.5+.3),uFr); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const mesh = new THREE.InstancedMesh(g, mat, L.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), b = new THREE.Matrix4(), v = new THREE.Vector3(), S = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); mesh.frustumCulled = false;
  return { mesh, U, set(k, slide) { L.forEach((d, i) => { const s = d.r * ease((k - d.t) / 0.25); x.crossVectors(up, d.n).normalize(); y.crossVectors(d.n, x); q.setFromRotationMatrix(b.makeBasis(x, y, d.n)); m.compose(v.copy(d.p).addScaledVector(y, -(slide?.(i) || 0)), q, S.set(s, s, s * 0.5)); mesh.setMatrixAt(i, m); }); mesh.instanceMatrix.needsUpdate = true; } };
}

// Vapour: wisps along a path, torn by noise, thinning as they go — never a solid cloud. path(u, i) → point; X.set(camera, k, time): k 0…1 how much of the stream is out, dens its strength
export function vapour({ path, n = 26, size = 0.12, grow = 2.2, color = 0xf4f8ff, seed = 9, stretch = 1.25 }) {
  const R = rng(seed), g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)), A = new Float32Array(n * 4), B = new Float32Array(n * 4); g.instanceCount = n; g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  const U = { cV: { value: new THREE.Color(color) }, uT: { value: 0 }, uS: { value: stretch } }, mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aA,aB; varying vec2 vU; varying vec4 vB; uniform float uS; void main(){ vU=uv*2.-1.; vB=aB; vec4 c=modelViewMatrix*vec4(aA.xyz,1.); float a=aB.w, s=sin(a), k=cos(a); vec2 q=position.xy*vec2(uS,1.)*aA.w; c.xy+=vec2(q.x*k-q.y*s,q.x*s+q.y*k); gl_Position=projectionMatrix*c; }',
    fragmentShader: `varying vec2 vU; varying vec4 vB; uniform vec3 cV; uniform float uT; ${NOISE} void main(){ vec2 w=vU+.35*(vec2(dn(vec3(vU*2.2,vB.z+uT*.5)),dn(vec3(vU*2.2+9.,vB.z+uT*.5)))-.5); float f=df(vec3(w*vec2(1.25,1.9)+vB.z*3.1,vB.z+uT*.3)); float a=smoothstep(.36+.3*vB.y,.74+.2*vB.y,f)*pow(max(0.,1.-dot(vU,vU)),1.3)*vB.x; if(a<.004) discard; gl_FragColor=vec4(cV,a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; const J = Array.from({ length: n }, () => [R(), R() * 50, 0.7 + R() * 0.6]);
  return { mesh, U, set(k, time, dens = 0.5, speed = 0.45) { U.uT.value = time; J.forEach(([a, z, s], i) => { const u = (a + time * speed) % 1, p = path(u, i), q = path(Math.min(1, u + 0.03), i), on = ease((k * 1.1 - u) / 0.1); A.set([p.x, p.y, p.z, size * s * (0.6 + grow * u)], i * 4); B.set([dens * on * ease(u / 0.12) * (1 - ease((u - 0.45) / 0.55)), u, z, Math.atan2(q.y - p.y, q.x - p.x)], i * 4); }); g.attributes.aA.needsUpdate = g.attributes.aB.needsUpdate = true; } };
}

// A crust of frost: needles standing on an edge or on a freezing drop. L: [{ p, n, len, t }]; I.set(k)
export function frost(L, color = 0xe9f5ff) {
  const g = new THREE.OctahedronGeometry(1, 0); g.scale(0.2, 1, 0.2); g.translate(0, 0.8, 0); const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: 0x5f86a8, emissiveIntensity: 0.22, flatShading: true }), L.length), m = new THREE.Matrix4(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); mesh.frustumCulled = false; mesh.castShadow = true; for (const d of L) d.q = new THREE.Quaternion().setFromUnitVectors(up, d.n);
  return { mesh, set(k) { L.forEach((d, i) => { const s = d.len * ease((k - d.t) / 0.25); m.compose(d.p, d.q, S.set(s * 0.8, s, s * 0.8)); mesh.setMatrixAt(i, m); }); mesh.instanceMatrix.needsUpdate = true; } };
}
