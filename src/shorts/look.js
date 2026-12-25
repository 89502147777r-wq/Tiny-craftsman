// The picture of the shorts from 2026-12-25 (the owner: soft shadows where things meet, no black holes, haze and calm far away).
// const L = look(renderer, scene, camera); L.draw() instead of renderer.render. Pass 1: the scene, HDR, 4× MSAA, with its depth; 2: occlusion from the depth; 3: its blur; 4: occlusion, haze, a softer far field, tone.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const POS = `uniform sampler2D tD; uniform mat4 uPi; uniform vec2 px; varying vec2 vUv;
vec3 vp(vec2 u){ float d=texture2D(tD,u).x; vec4 p=uPi*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }`;
export function look(renderer, scene, camera, o = {}) {
  const S = renderer.getDrawingBufferSize(new THREE.Vector2()), w = S.x, h = S.y, dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  const A = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: dt }), B = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }), C = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
  const U = { tD: { value: dt }, tC: { value: A.texture }, tA: { value: C.texture }, uPi: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2(1 / w, 1 / h) }, uR: { value: o.radius ?? 0.55 }, uAo: { value: o.ao ?? 1 }, uHaze: { value: new THREE.Color(o.haze ?? 0xb9cfe0) }, uHz: { value: new THREE.Vector2(o.near ?? 9, o.far ?? 75) }, uHm: { value: o.max ?? 0.62 }, uFoc: { value: 5 }, uBl: { value: o.blur ?? 1 }, uTint: { value: new THREE.Color(o.tint ?? 0x3a2c30) } };
  const mk = (fs, tm) => { const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: !!tm }), s = new THREE.Scene(); s.add(Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), { frustumCulled: false })); return s; }, cam = new THREE.Camera();
  const ao = mk(`${POS} uniform mat4 uP; uniform float uR; void main(){ float d0=texture2D(tD,vUv).x; if(d0>=.99999){ gl_FragColor=vec4(1.); return; } vec3 p=vp(vUv);
    vec3 l=vp(vUv-vec2(px.x,0.)), r=vp(vUv+vec2(px.x,0.)), b=vp(vUv-vec2(0.,px.y)), t=vp(vUv+vec2(0.,px.y)); vec3 dx=abs(l.z-p.z)<abs(r.z-p.z)?p-l:r-p, dy=abs(b.z-p.z)<abs(t.z-p.z)?p-b:t-p; vec3 n=normalize(cross(dx,dy));
    float ph=6.2831*fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))), s=0.; float R=uR*clamp(-p.z/5.,.45,3.);
    for(int i=0;i<22;i++){ float k=(float(i)+.5)/22., a=ph+float(i)*2.39996; float c=1.-k*.92, q=sqrt(1.-c*c); vec3 v=vec3(cos(a)*q,sin(a)*q,c), up=abs(n.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.), T=normalize(cross(up,n)), Bt=cross(n,T); vec3 e=p+n*.012*max(1.,-p.z*.15)+(T*v.x+Bt*v.y+n*v.z)*R*mix(.12,1.,fract(float(i)*.618+.31)); vec4 g=uP*vec4(e,1.); vec2 u=g.xy/g.w*.5+.5; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) continue; float z=vp(u).z, dz=z-e.z; s+=step(.004*max(1.,-p.z*.2),dz)*smoothstep(1.,.0,dz/(R*1.6)-.35); }
    gl_FragColor=vec4(vec3(clamp(1.-s/22.*1.25,0.,1.)),1.); }`);
  const bl = mk(`${POS} uniform sampler2D tB; void main(){ float z=vp(vUv).z, s=0., k=0.; for(int i=-3;i<=3;i++) for(int j=-3;j<=3;j++){ vec2 u=vUv+vec2(float(i),float(j))*px; float w=exp(-abs(vp(u).z-z)*14./max(1.,-z*.25)); s+=texture2D(tB,u).x*w; k+=w; } gl_FragColor=vec4(vec3(s/k),1.); }`);
  bl.children[0].material.uniforms = { ...U, tB: { value: B.texture } };
  const fin = mk(`${POS} uniform sampler2D tC,tA; uniform vec3 uHaze,uTint; uniform vec2 uHz; uniform float uHm,uAo,uFoc,uBl; void main(){ float d=texture2D(tD,vUv).x; float z=d>=.99999?1e4:-vp(vUv).z; vec3 c=texture2D(tC,vUv).rgb; float a=texture2D(tA,vUv).x;
    float coc=uBl*smoothstep(uFoc*2.2,uFoc*9.,z)*2.6; if(coc>.25){ vec3 s=min(c,vec3(6.)); float k=1.; for(int i=0;i<16;i++){ float r=sqrt((float(i)+.5)/16.)*coc*px.y*1920./1920.*1.35, an=float(i)*2.39996; vec2 u=vUv+vec2(cos(an)*px.x/px.y,sin(an))*r; float zz=texture2D(tD,u).x>=.99999?1e4:-vp(u).z, w=step(z*.6,zz); s+=min(texture2D(tC,u).rgb,vec3(6.))*w; k+=w; } c=s/k; }
    c*=mix(vec3(1.),mix(uTint,vec3(1.),a),uAo); if(z<9e3){ float f=1.-exp(-max(0.,z-uHz.x)/uHz.y*1.6); c=mix(c,uHaze,f*uHm); }
    gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`, true);
  const pass = (s, t) => { renderer.setRenderTarget(t); renderer.render(s, cam); };
  return { U, draw() { renderer.setRenderTarget(A); renderer.render(scene, camera); U.uPi.value.copy(camera.projectionMatrixInverse); U.uP.value.copy(camera.projectionMatrix); const cp = renderer.clippingPlanes, sh = renderer.shadowMap.autoUpdate; renderer.clippingPlanes = []; renderer.shadowMap.autoUpdate = false; pass(ao, B); pass(bl, C); pass(fin, null); renderer.clippingPlanes = cp; renderer.shadowMap.autoUpdate = sh; } };
}
