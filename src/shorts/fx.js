// What makes a picture rich, for every new short (the owner 2027-01-01, «Да, добавь недостающие эффекты»; docs/formula-svodnaya.md, 1п). Shafts of light and motion blur are in look.js ({ air }, shutter()).
// Each effect has a strength U.…​.value 0…1, so a film can switch it on in the frame.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { NOISE } from './damp.js';
// several effects on one material: each adds its piece after the ones before it
function chain(mat, key, un, decl, edit) {
  const was = mat.onBeforeCompile, old = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (s, r) => { was?.call(mat, s, r); Object.assign(s.uniforms, un);
    if (!s.vertexShader.includes('vFx')) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFx,vFo;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 f_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nf_=instanceMatrix*f_;\n#endif\nvFo=transformed; vFx=(modelMatrix*f_).xyz; }'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vFx,vFo;${s.fragmentShader.includes('float dn(vec3') ? '' : '\n' + NOISE}`); }
    s.fragmentShader = s.fragmentShader.replace('void main() {', decl + '\nvoid main() {'); edit(s); };
  mat.customProgramCacheKey = () => (old ? old() : '') + key; mat.needsUpdate = true;
}
// A real sky: light and reflections from a photographed sky; show: the photo itself behind the scene. names: meadow_2, forest_slope, alps_field, lakeside, construction_yard, snowy_park_01, spiaggia_di_mondello
export async function sky(renderer, scene, name, o = {}) {
  const hdr = await new HDRLoader().loadAsync(`assets/hdri/${name}_1k.hdr`); hdr.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(hdr).texture; pm.dispose();
  let bg = null; if (o.show) { bg = await new THREE.TextureLoader().loadAsync(`assets/backdrops/360/${name}_4k.jpg`); bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace; }
  return { env, bg, on(k = 1, turn = o.turn ?? 0) { scene.environment = k > 0 ? env : null; scene.environmentIntensity = (o.k ?? 0.5) * k; scene.environmentRotation.set(0, turn, 0); if (bg) { scene.background = k > 0 ? bg : null; scene.backgroundRotation.set(0, turn, 0); scene.backgroundIntensity = o.bright ?? 1; scene.backgroundBlurriness = o.blur ?? 0; } } };
}
// Relief out of nothing: bumps in metres on any material, no texture needed. size: of a lump, depth: its height; tone: how much darker the hollows are; local: true for things that move
export function relief(mat, o = {}) {
  const U = { rK: { value: 1 }, rT: { value: o.tone ?? 0.5 }, rS: { value: new THREE.Vector2(1 / (o.size ?? 0.05), o.depth ?? 0.008) } }, P = o.local ? 'vFo' : 'vFx';
  chain(mat, 'relief' + P, U, 'uniform float rK,rT; uniform vec2 rS; float rH(vec3 p){ p*=rS.x; return dn(p)*.55+dn(p*2.7+3.)*.28+dn(p*6.1+9.)*.17; }', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ float e=.12/rS.x, h=rH(${P}); vec3 g=vec3(rH(${P}+vec3(e,0.,0.))-h,rH(${P}+vec3(0.,e,0.))-h,rH(${P}+vec3(0.,0.,e))-h)/e*rS.y*rK; g*=1.-smoothstep(6.,26.,length(vViewPosition)); g=(viewMatrix*vec4(g,0.)).xyz; normal=normalize(normal-(g-dot(g,normal)*normal)); }`).replace('#include <map_fragment>', `#include <map_fragment>\n{ float c=rH(${P}); diffuseColor.rgb*=1.+rT*(smoothstep(.25,.72,c)-.5)*rK; }`); }); return { U };
}
// Wet ground and puddles that mirror the world. M = mirror(renderer, scene, camera, () => level, [ground]) from look.js, or null (then they only shine). amount 0…1: how much of the ground is under water; rain: rings of drops
export function puddles(mat, M, o = {}) {
  const U = { pK: { value: 1 }, pA: { value: o.amount ?? 0.4 }, pS: { value: 1 / (o.size ?? 1.6) }, pT: { value: 0 }, pR: { value: o.rain ?? 0 }, pC: { value: new THREE.Color(o.color ?? 0x2b2018) }, ...(M ? { tMir: M.U.tMir, uMirM: M.U.uMirM } : {}) };
  chain(mat, 'puddle' + (M ? 'm' : ''), U, `uniform float pK,pA,pS,pT,pR; uniform vec3 pC; ${M ? 'uniform sampler2D tMir; uniform mat4 uMirM;' : ''} float pW=0., pD=0.; vec3 pN=vec3(0.,1.,0.);
    float pF(vec2 q){ return dn(vec3(q*pS,3.))*.62+dn(vec3(q*pS*2.6,7.))*.26+dn(vec3(q*pS*8.,1.))*.12; }
    vec2 pRing(vec2 q){ vec2 s=vec2(0.); for(int k=0;k<2;k++){ vec2 c=q*(5.+3.*float(k)), i=floor(c), f=fract(c)-.5; float h=dh(vec3(i,float(k)*3.)), t=fract(pT*1.3+h), d=length(f-(vec2(dh(vec3(i,5.)),dh(vec3(i,8.)))-.5)*.4); s+=normalize(f+1e-4)*sin((d-t*.5)*60.)*exp(-abs(d-t*.5)*22.)*(1.-t); } return s; }`, (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n{ float h=pF(vFx.xz), l=mix(.18,.72,pA); pW=smoothstep(-.012,.02,l-h)*pK; pD=smoothstep(-.16,.0,l-h)*pK; diffuseColor.rgb*=mix(1.,.42,pD); diffuseColor.rgb=mix(diffuseColor.rgb,pC,pW*.75);
        vec2 w=vec2(dn(vec3(vFx.xz*3.,pT*.8)),dn(vec3(vFx.xz*3.+9.,pT*.8)))-.5; pN=normalize(vec3(w.x*.035,1.,w.y*.035)+vec3(pRing(vFx.xz),0.).xzy*.25*pR); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.42,pD),.05,pW);')
      .replace('#include <lights_physical_fragment>', 'normal=normalize(mix(normal,(viewMatrix*vec4(pN,0.)).xyz,pW));\n#include <lights_physical_fragment>')
      .replace('#include <opaque_fragment>', `${M ? '{ vec4 mp=uMirM*vec4(vFx,1.); vec3 mc=min(texture2D(tMir,clamp(mp.xy/mp.w+(pN.xz)*.35,.002,.998)).rgb,vec3(4.)); float c=clamp(dot(normalize(cameraPosition-vFx),pN),0.,1.); outgoingLight=mix(outgoingLight,mc,pW*(.10+.90*pow(1.-c,2.6))); }' : ''}\n#include <opaque_fragment>`); }); return { U };
}
// Light that goes into a thing and comes out of it: snow, leaves, wax, skin. light: the directional light; wrap: how far it creeps round into the shade; through: how much shines through from behind
export function inner(mat, light, o = {}) {
  const U = { iK: { value: 1 }, iC: { value: new THREE.Color(o.color ?? 0x9fd0ff) }, iL: { value: new THREE.Vector3(0, 1, 0) }, iS: { value: new THREE.Color() }, iP: { value: new THREE.Vector4(o.wrap ?? 0.45, o.through ?? 0.9, o.sharp ?? 2.5, o.bend ?? 0.35) } }, a = new THREE.Vector3();
  chain(mat, 'inner' + (o.sparkle ? 's' : ''), U, 'uniform float iK; uniform vec3 iC,iL,iS; uniform vec4 iP;', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ vec3 n=normalize((vec4(normal,0.)*viewMatrix).xyz), v=normalize(cameraPosition-vFx); float d=dot(n,iL), w=max(0.,(d+iP.x)/(1.+iP.x))-max(0.,d); float t=pow(clamp(dot(v,-normalize(iL+n*iP.w)),0.,1.),iP.z)*iP.y*smoothstep(.75,-.35,d);
      outgoingLight+=diffuseColor.rgb*iS*iC*(w*.34+t*.55)*iK;${o.sparkle ? ` vec3 c=floor(vFx*${(1 / o.sparkle).toFixed(1)}); float r=dh(c), g=pow(max(0.,sin(r*40.+dot(v,vec3(23.,31.,17.))*6.)),40.)*step(.975,r); outgoingLight+=iS*g*1.4*iK*clamp(d+.3,0.,1.)*(1.-smoothstep(1.5,6.,length(vViewPosition)));` : ''} }\n#include <opaque_fragment>`); });
  return { U, sync() { light.updateMatrixWorld(); light.target.updateMatrixWorld(); U.iL.value.setFromMatrixPosition(light.matrixWorld).sub(a.setFromMatrixPosition(light.target.matrixWorld)).normalize(); U.iS.value.copy(light.color).multiplyScalar(light.intensity); } };
}
