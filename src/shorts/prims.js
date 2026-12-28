// Shared by the films of the duck and of the mole: boxes by the thousand (with bevelled edges and a texture in metres), models by the hundred, vehicles set straight.
import * as THREE from 'three';
import { NOISE } from './coder/scene.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), P = V(), S = V(), HID = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -60, 0), C = new THREE.Color();
// boxes(scene, material, n, { bev, grain, tone, uniforms, frag, key }): set(i, x, y, z, sx, sy, sz, rx, ry, rz), hide(i), color(i, hex), done(). grain: the texture runs along the longest side (wood)
export function boxes(scene, mat, n, o = {}) {
  const m = mat.clone(), im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, n), b = (o.bev ?? 0.012).toFixed(4);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, o.uniforms || {}); const V3 = 'varying vec3 bP,bS,bN,bW; varying vec3 bX,bY,bZ; flat varying float bI;\n';
    s.vertexShader = V3 + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat3 I=mat3(instanceMatrix); bS=vec3(length(I[0]),length(I[1]),length(I[2])); bP=position*bS; bN=normal; bI=float(gl_InstanceID); bX=normalize(normalMatrix*(I[0]/max(bS.x,1e-5))); bY=normalize(normalMatrix*(I[1]/max(bS.y,1e-5))); bZ=normalize(normalMatrix*(I[2]/max(bS.z,1e-5))); bW=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; }`);
    s.fragmentShader = V3 + (o.decl || '') + NOISE + '\n' + s.fragmentShader.replace('#include <map_fragment>', `
      vec3 aN=abs(bN), hP=bS*.5-abs(bP); vec2 buv; float rn=h21(vec2(bI,3.7)); ${o.grain
        ? `vec3 L=bS; if(L.x>=L.y&&L.x>=L.z) buv=vec2(bP.x,aN.y>.5?bP.z:aN.z>.5?bP.y:bP.z+bP.y); else if(L.y>=L.z) buv=vec2(bP.y,aN.x>.5?bP.z:aN.z>.5?bP.x:bP.x+bP.z); else buv=vec2(bP.z,aN.y>.5?bP.x:aN.x>.5?bP.y:bP.x+bP.y); buv+=vec2(rn*7.3,floor(rn*9.)*.31);`
        : `buv=aN.y>.5?bP.xz:aN.x>.5?bP.zy:bP.xy; buv+=vec2(rn*5.1,rn*3.3);`}
      diffuseColor.rgb*=texture2D(map,buv*${(o.rep ?? 1).toFixed(3)}).rgb; diffuseColor.rgb*=${(1 - (o.tone ?? 0.16) / 2).toFixed(3)}+${(o.tone ?? 0.16).toFixed(3)}*h21(vec2(bI,9.1));
      float eD=9.; if(aN.x<.5) eD=min(eD,hP.x); if(aN.y<.5) eD=min(eD,hP.y); if(aN.z<.5) eD=min(eD,hP.z); diffuseColor.rgb*=mix(.62,1.,smoothstep(0.,.006,eD))*(1.+.12*smoothstep(${b}*1.5,${b}*.5,eD)); ${o.frag || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 k=vec3(aN.x<.5?1.-smoothstep(0.,${b},hP.x):0.,aN.y<.5?1.-smoothstep(0.,${b},hP.y):0.,aN.z<.5?1.-smoothstep(0.,${b},hP.z):0.)*sign(bP)*.9; normal=normalize(normal+bX*k.x+bY*k.y+bZ*k.z); }`); };
  m.customProgramCacheKey = () => 'boxes-' + b + (o.key || '') + (o.grain ? 'g' : ''); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; for (let i = 0; i < n; i++) im.setMatrixAt(i, HID); scene.add(im);
  return { im, m, n, set(i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) { im.setMatrixAt(i, M4.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz))); }, hide(i) { im.setMatrixAt(i, HID); }, color(i, c) { im.setColorAt(i, C.set(c)); if (im.instanceColor) im.instanceColor.needsUpdate = true; }, done() { im.instanceMatrix.needsUpdate = true; } };
}
// a model many times over: herd(scene, object, n) → set(i, x, y, z, ry, k, rx, rz)
export function herd(scene, src, n, shadow = true) {
  src.updateMatrixWorld(true); const inv = src.matrixWorld.clone().invert(), L = []; src.traverse((o) => { if (!o.isMesh) return; const im = new THREE.InstancedMesh(o.geometry, o.material, n); im.castShadow = im.receiveShadow = shadow; im.frustumCulled = false; for (let i = 0; i < n; i++) im.setMatrixAt(i, HID); scene.add(im); L.push([im, inv.clone().multiply(o.matrixWorld)]); });
  const A = new THREE.Matrix4(); return { L, n, set(i, x, y, z, ry = 0, k = 1, rx = 0, rz = 0) { A.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz, 'YXZ')), S.setScalar(k)); for (const [im, m] of L) im.setMatrixAt(i, M4.multiplyMatrices(A, m)); }, hide(i) { for (const [im] of L) im.setMatrixAt(i, HID); }, done() { for (const [im] of L) im.instanceMatrix.needsUpdate = true; } };
}
// a vehicle in a group: its nose at z = 0, driving to +z, on the ground, h metres high
export function vehicle(gltf, h, flip = false) {
  const g = new THREE.Group(), i = gltf.scene.clone(true); i.updateMatrixWorld(true); let n = 0, mx = 0, mz = 0; const q = V(), pts = []; i.traverse((o) => { if (!o.isMesh) return; const a = o.geometry.attributes.position; for (let k = 0; k < a.count; k += 7) { q.fromBufferAttribute(a, k).applyMatrix4(o.matrixWorld); pts.push(q.x, q.z); mx += q.x; mz += q.z; n++; } }); mx /= n; mz /= n;
  let xx = 0, zz = 0, xz = 0; for (let k = 0; k < pts.length; k += 2) { const a = pts[k] - mx, b = pts[k + 1] - mz; xx += a * a; zz += b * b; xz += a * b; } let best = [1e9, 0]; const a0 = 0.5 * Math.atan2(2 * xz, xx - zz);   // the long axis, then the tightest box near it
  for (let d = -0.12; d <= 0.12; d += 0.004) { const a = a0 + d, c = Math.cos(a), s = Math.sin(a); let lo = 1e9, hi = -1e9; for (let k = 0; k < pts.length; k += 2) { const w = -(pts[k] - mx) * s + (pts[k + 1] - mz) * c; lo = Math.min(lo, w); hi = Math.max(hi, w); } if (hi - lo < best[0]) best = [hi - lo, a]; }
  const r = new THREE.Group(); r.add(i); r.rotation.y = best[1] - Math.PI / 2 + (flip ? Math.PI : 0); g.add(r); g.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(g, true), z = bx.getSize(V()), k = h / z.y; r.position.set(-(bx.min.x + bx.max.x) / 2 * k, -bx.min.y * k, -bx.max.z * k); r.scale.setScalar(k); g.userData = { len: z.z * k, w: z.x * k }; g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); return g;
}
// Fresh sawn pine out of any wood texture: its grain is kept, its colour is not.
export function pine(t, tone = [214, 172, 118]) {
  const im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), a = d.data; let m = 0; for (let i = 0; i < a.length; i += 4) m += a[i] * 0.4 + a[i + 1] * 0.4 + a[i + 2] * 0.2; m /= a.length / 4;
  for (let i = 0; i < a.length; i += 4) { const k = Math.min(1.18, Math.max(0.45, 1 + 0.85 * ((a[i] * 0.4 + a[i + 1] * 0.4 + a[i + 2] * 0.2) / m - 1))); for (let j = 0; j < 3; j++) a[i + j] = Math.min(255, tone[j] * k); } x.putImageData(d, 0, 0);
  const o = new THREE.CanvasTexture(c); o.colorSpace = THREE.SRGBColorSpace; o.wrapS = o.wrapT = THREE.RepeatWrapping; o.anisotropy = 8; return o;
}
