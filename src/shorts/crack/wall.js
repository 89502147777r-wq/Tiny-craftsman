// A painted wall with a crack that has depth, and all that is done to it: filler, mesh tape, a second coat, paint, pencil marks.
// wall coordinates (a, y) in metres; the crack runs along a chord A → B, s = 0…1. Everything is a uniform the film sets.
import * as THREE from 'three';
import { NOISE } from '../damp.js';
const PI = Math.PI, rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
export function crackWall(mat, { A, B, axis = 'x', seed = 3, hop = [0.56, 0.60], sign = 1 }) {
  const R = rng(seed), ch = [B[0] - A[0], B[1] - A[1]], L = Math.hypot(...ch), e = [ch[0] / L, ch[1] / L], n = [e[1], -e[0]], P = (s, v) => [A[0] + e[0] * s * L + n[0] * v, A[1] + e[1] * s * L + n[1] * v];
  const jag = (N, a) => { const r = Array.from({ length: N + 1 }, () => R() * 2 - 1); return (s) => { const k = s * N, i = Math.min(N - 1, Math.floor(k)); return a * (r[i] + (r[i + 1] - r[i]) * (k - i)); }; }, j1 = jag(9, 0.017), j2 = jag(26, 0.008), j3 = jag(80, 0.0042), k2 = jag(40, 0.0034), k3 = jag(110, 0.0022), zz = jag(6, 0.16);
  const v1 = (s) => j1(s) + j2(s) + j3(s), v2 = (s) => { const h = Math.min(1, Math.max(0, (s - hop[0]) / (hop[1] - hop[0]))); const g = h > 0 && h < 1 ? Math.min(1, Math.max(0, h + zz(h) * Math.sin(h * PI))) : h; return (0.0285 - 0.057 * g) + k2(s) + k3(s); };
  const pts = (f) => Array.from({ length: 481 }, (_, i) => P(i / 480, f(i / 480))), P1 = pts(v1), P2 = pts(v2);
  const m0 = 0.22, x0 = Math.min(A[0], B[0]) - m0, y0 = Math.min(A[1], B[1]) - m0, W = Math.abs(ch[0]) + 2 * m0, H = Math.abs(ch[1]) + 2 * m0, N = 1024, D = new Uint16Array(N * N * 4), hf = THREE.DataUtils.toHalfFloat;
  const dist = (Q, x, y, s0) => { let b = 1e9, bs = 0; const i0 = Math.max(0, Math.floor(s0 * 480) - 30), i1 = Math.min(479, i0 + 60); for (let i = i0; i <= i1; i++) { const [ax, ay] = Q[i], [bx, by] = Q[i + 1], dx = bx - ax, dy = by - ay, u = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))), px = x - ax - dx * u, py = y - ay - dy * u, d = Math.hypot(px, py); if (d < Math.abs(b)) { b = (px * dy - py * dx > 0 ? 1 : -1) * d; bs = (i + u) / 480; } } return [b, bs]; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + W * (i + 0.5) / N, y = y0 + H * (j + 0.5) / N, s = Math.min(1, Math.max(0, ((x - A[0]) * e[0] + (y - A[1]) * e[1]) / L)), v = (x - A[0]) * n[0] + (y - A[1]) * n[1], o = (j * N + i) * 4; if (Math.abs(v) > 0.13) { D[o] = D[o + 2] = hf(Math.sign(v) * 1.3); D[o + 1] = D[o + 3] = hf(s); continue; } const a = dist(P1, x, y, s), b = dist(P2, x, y, s); D[o] = hf(a[0] * 10); D[o + 1] = hf(a[1]); D[o + 2] = hf(b[0] * 10); D[o + 3] = hf(b[1]); }
  const T = new THREE.DataTexture(D, N, N, THREE.RGBAFormat, THREE.HalfFloatType); T.magFilter = T.minFilter = THREE.LinearFilter; T.needsUpdate = true;
  const v2u = (x = 0, y = 0, z = 0, w = 0) => ({ value: new THREE.Vector4(x, y, z, w) }), U = { cT: { value: T }, cB: v2u(x0, y0, W, H), cC: v2u(A[0], A[1], e[0], e[1]), cL: { value: L },
    c1: v2u(0.36, 0.66, 0.0011), c2: v2u(0.3, 0.3, 0.0011),   // a crack: from s, to s, half width (m), hidden 0…1 by what is laid on it
    cP1: v2u(-1, 0.05, -0.06), cTp: v2u(-1, 0.025, -0.04), cP2: v2u(-1, 0.09, -0.1), cPt: v2u(0, 0, 0, 0), cWet: { value: 0 }, cLift: { value: 0 }, cLen: { value: sign } };   // first filler (to s, half width), tape (to s), second filler, paint (from s, to s by the roller; covered k)
  // hairs that leave the crack: five on each line, 15–50 mm, 25–45° off it
  const BR = [v1, v2].map((f, c) => Array.from({ length: 5 }, (_, i) => { const s = 0.30 + 0.085 * i + 0.03 * R(), a = P(s, f(s)), t = (R() < 0.5 ? 1 : -1) * (0.45 + 0.33 * R()), l = 0.016 + 0.032 * R(), d = [e[0] * Math.cos(t) + n[0] * Math.sin(t), e[1] * Math.cos(t) + n[1] * Math.sin(t)], F = (x) => x.toFixed(5); return `{ vec2 o=q-vec2(${F(a[0])},${F(a[1])}), D=vec2(${F(d[0])},${F(d[1])}); float u=dot(o,D)/${F(l)}, h=abs(dot(o,vec2(D.y,-D.x))+(dn(vec3(q*330.,6.))-.5)*.0042), W_=.00042*(1.-u)*step(0.,u)*step(u,1.)*smoothstep(.0002,.0008,cw(c${c + 1},${F(s)})), A_=max(fwidth(h)*.8,1e-5); float m=step(1e-6,W_)*(1.-smoothstep(W_-A_*.5,W_+A_,h))*min(1.,W_/A_+.25)*(1.-${c ? 'p2*c2.w' : 'max(p1,p2)*c1.w'}); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05),m*.85); }`; }).join('\n')).join('\n');
  const ax = axis === 'x' ? 'vCw.xy' : 'vCw.zy', was = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => { was?.call(mat, s, r); Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw;').replace('#include <project_vertex>', '#include <project_vertex>\nvCw=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCw; uniform sampler2D cT; uniform vec4 cB,cC,c1,c2,cP1,cTp,cP2,cPt; uniform float cL,cWet,cLift,cLen; float cSh=0., cH0=0.; vec2 cN=vec2(0.);\n${NOISE}
      float cw(vec4 c,float s){ return c.z*smoothstep(c.x,c.x+.07,s)*(1.-smoothstep(c.y-.13,c.y,s))*(.62+.7*s); }
      vec4 ct(vec2 q){ return texture2D(cT,(q-cB.xy)/cB.zw)*vec4(.1,1.,.1,1.); }
      float jg(vec2 q){ return (dn(vec3(q*900.,1.))-.5)*.0011+(dn(vec3(q*230.,4.))-.5)*.0016; }
      float trow(vec2 c){ return dn(vec3(c.x*5.,c.y*130.,2.))*.6+dn(vec3(c.x*9.,c.y*330.,7.))*.4; }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 q=${ax}, r=q-cC.xy, c=vec2(dot(r,cC.zw)/cL,dot(r,vec2(cC.w,-cC.z))); vec2 tu=(q-cB.xy)/cB.zw; if(tu.x>0.&&tu.y>0.&&tu.x<1.&&tu.y<1.){
        vec3 paint=diffuseColor.rgb; float ed=(dn(vec3(q*26.,3.))-.5)*.022+(dn(vec3(q*110.,5.))-.5)*.006;
        float p1=(1.-smoothstep(cP1.y-.003,cP1.y+.002,abs(c.y)+ed))*step(.0,cP1.x)*smoothstep(cP1.z,cP1.z+.03,c.x+ed)*(1.-smoothstep(cP1.x-.004,cP1.x+.004,c.x+ed*.4));
        float tp=(1.-smoothstep(.0247,.0252,abs(c.y)))*step(cTp.z,c.x)*step(c.x,cTp.x)*step(0.,cTp.x);
        float p2=(1.-smoothstep(cP2.y-.003,cP2.y+.002,abs(c.y)+ed*1.3))*step(.0,cP2.x)*smoothstep(cP2.z,cP2.z+.03,c.x+ed)*(1.-smoothstep(cP2.x-.004,cP2.x+.004,c.x+ed*.4));
        float tw=trow(c); vec3 fil=vec3(.83,.82,.79)*(.9+.16*tw); diffuseColor.rgb=mix(diffuseColor.rgb,fil,p1);
        vec2 g=abs(fract(vec2(c.x*cL,c.y)/.0031)-.5); float fw=fwidth(c.y)/.0031, th=max(smoothstep(.36-fw,.36+fw,g.x),smoothstep(.36-fw,.36+fw,g.y)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.80,.74),tp*mix(th,.6,smoothstep(.3,1.2,fw)));
        diffuseColor.rgb=mix(diffuseColor.rgb,fil*.985,p2);
        float pk=cPt.w; pk=max(pk,step(1e-4,cPt.y)*smoothstep(-.004,.004,cPt.y-c.x+ed*.5)*(1.-smoothstep(cPt.z-.02,cPt.z,abs(c.y)+ed)));
        diffuseColor.rgb=mix(diffuseColor.rgb,paint*mix(1.,.90,cWet*(1.-cPt.w)),pk); float cov=(1.-pk);
        cH0=(p1*tw*.35+tp*th*.5+p2*tw*.4)*cov;
        vec4 f=ct(q); float j=jg(q); vec3 vd=normalize(cameraPosition-vCw); vec2 vt=${axis === 'x' ? 'vd.xy/max(.15,abs(vd.z))' : 'vd.zy/max(.15,abs(vd.x))'}; vt*=min(1.,1./max(1e-3,length(vt)));
        for(int k=0;k<2;k++){ vec4 cc=k==0?c1:c2; float d=k==0?f.x:f.z, s=k==0?f.y:f.w, hide=k==0?max(p1,p2)*cc.w:p2*cc.w; float w=cw(cc,s)*(.72+.56*dn(vec3(q*55.,9.+float(k)))), aa=max(fwidth(d)*.8,1e-5), x=abs(d+j)-w; if(w<2e-5) continue;
          float chip=(1.-smoothstep(0.,aa+.0016*smoothstep(.45,.8,dn(vec3(q*150.,2.))),x))*(1.-hide), m=(1.-smoothstep(-aa,aa,x))*(1.-hide)*min(1.,w/aa*1.6+.15);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.78,.73),chip*.7); cN+=sign(d)*chip*(1.-m)*vec2(cC.w,-cC.z)*.25;
          float dk=0.; for(int i=1;i<=5;i++){ vec4 f2=ct(q-vt*.0032*float(i)); float d2=abs((k==0?f2.x:f2.z)+jg(q-vt*.0032*float(i)))-w; if(d2>0.) break; dk+=.2; } dk=max(dk,.78*smoothstep(0.,.5,-x/w));
          vec3 inn=mix(vec3(.36,.33,.29)*(.7+.6*dn(vec3(q*400.,8.))),vec3(.008),smoothstep(.15,.85,dk)); diffuseColor.rgb=mix(diffuseColor.rgb,inn,m); cSh=max(cSh,m*dk); }
        ${BR}
        // the edge of the tape lifts where the crack jumps over it
        float lf=cLift*exp(-pow((c.x-.58)/.022,2.))*smoothstep(.034,.022,abs(c.y)); cH0+=lf*(1.-abs(c.y)/.03)*3.; cN+=vec2(cC.w,-cC.z)*lf*sign(c.y)*.16;
        float rdg=exp(-pow((abs(c.y)-.0255)/.0016,2.))*step(0.,cTp.x)*step(cTp.z,c.x)*step(c.x,cTp.x)*.10; cN+=vec2(cC.w,-cC.z)*sign(c.y)*rdg*1.3; } }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 a=${axis === 'x' ? 'vec3(cN,0.)' : 'vec3(0.,cN.y,cN.x)'}; vec3 dp1=dFdx(-vViewPosition), dp2=dFdy(-vViewPosition); vec2 dh=vec2(dFdx(cH0),dFdy(cH0))*.0011; vec3 r1=cross(dp2,normal), r2=cross(normal,dp1); float dt=dot(dp1,r1); normal=normalize(normal+(viewMatrix*vec4(a,0.)).xyz-clamp(1.,0.,1.)*sign(dt)*(dh.x*r1+dh.y*r2)/max(abs(dt),1e-9)); }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,1.,cSh);')
    .replace('#include <opaque_fragment>', 'outgoingLight*=1.-cSh*.94;\n#include <opaque_fragment>'); };
  const key = mat.customProgramCacheKey?.bind(mat); mat.customProgramCacheKey = () => (key ? key() : '') + 'crackwall' + axis; mat.needsUpdate = true;
  return { U, P, n, e, L, v1, v2, at1: (s) => P(s, v1(s)), at2: (s) => P(s, v2(s)) };
}
// Writing by hand: digits, a slash and ticks as strokes, graphite on paint. H = handwriting(px): .write(text, x, y, h, {slant, seed, k}) draws the first k (0…1) of it and returns where the point is
const GLY = { 0: [[[.5, 0], [.15, .2], [.08, .6], [.3, .97], [.62, .9], [.8, .5], [.68, .1], [.45, 0]]], 1: [[[.25, .22], [.5, 0], [.45, 1]]], 2: [[[.12, .22], [.35, 0], [.68, .12], [.62, .42], [.1, .98], [.45, .9], [.82, .97]]], 3: [[[.12, .1], [.5, 0], [.68, .22], [.35, .45], [.72, .66], [.5, .97], [.08, .9]]], 4: [[[.5, 0], [.08, .62], [.82, .58]], [[.62, .3], [.55, 1]]], 5: [[[.72, .02], [.25, .04], [.18, .42], [.58, .42], [.72, .72], [.4, 1], [.08, .9]]], 6: [[[.65, 0], [.2, .4], [.12, .82], [.42, 1], [.7, .78], [.5, .55], [.16, .72]]], 7: [[[.1, .05], [.75, .02], [.35, 1]]], 8: [[[.6, .1], [.25, .05], [.25, .35], [.62, .62], [.5, .98], [.15, .88], [.3, .5], [.66, .25], [.6, .08]]], 9: [[[.68, .2], [.38, .02], [.15, .25], [.35, .48], [.68, .22], [.6, .6], [.45, 1]]], '/': [[[.75, -.08], [.1, 1.08]]] };
export function paper(w = 2048, h = 2048) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), T = new THREE.CanvasTexture(c); T.anisotropy = 8; T.colorSpace = THREE.SRGBColorSpace;
  const line = (Q, lw, al, r, k) => { const S = []; for (let i = 0; i < Q.length - 1; i++) { const a = Q[Math.max(0, i - 1)], b = Q[i], c2 = Q[i + 1], d = Q[Math.min(Q.length - 1, i + 2)], m = Math.max(4, Math.ceil(Math.hypot(c2[0] - b[0], c2[1] - b[1]) / 2)); for (let j = 0; j < m; j++) { const u = j / m, f = (p) => 0.5 * (2 * b[p] + (c2[p] - a[p]) * u + (2 * a[p] - 5 * b[p] + 4 * c2[p] - d[p]) * u * u + (3 * b[p] - a[p] - 3 * c2[p] + d[p]) * u ** 3); S.push([f(0), f(1)]); } } S.push(Q[Q.length - 1]); const e = Math.floor(S.length * k); for (let i = 0; i < e; i++) { const p = 0.75 + 0.35 * Math.sin(i * 0.07 + r() * 0.3); for (let z = 0; z < 5; z++) { x.fillStyle = `rgba(38,38,42,${al * (0.25 + 0.5 * r())})`; const a = r() * 6.3, o = lw * 0.5 * Math.sqrt(r()) * p; x.beginPath(); x.arc(S[i][0] + Math.cos(a) * o, S[i][1] + Math.sin(a) * o, lw * (0.10 + 0.13 * r()), 0, 7); x.fill(); } } return S[Math.max(0, e - 1)] ?? Q[0]; };
  return { c, x, T, clear() { x.clearRect(0, 0, w, h); T.needsUpdate = true; },
    tick(a, b, lw = 7, k = 1, al = 0.5, seed = 5) { T.needsUpdate = true; const r = rng(seed), m = [(a[0] + b[0]) / 2 + 3, (a[1] + b[1]) / 2 - 2]; return line([a, m, b], lw, al, r, k); },
    write(s, px, py, hh, o = {}) { const r = rng(o.seed ?? 11), sl = o.slant ?? 0.12, k = (o.k ?? 1), al = o.al ?? 0.5, lw = o.lw ?? hh * 0.085, all = []; let cx = px; for (const g of s) { for (const st of GLY[g]) all.push(st.map(([a, b]) => { const u = (a + (r() - 0.5) * 0.07) * hh * 0.62, v = (b + (r() - 0.5) * 0.06) * hh, t = o.rot ?? 0, X = cx - px + u + (1 - b) * hh * sl, Y = v; return [px + X * Math.cos(t) - Y * Math.sin(t), py + X * Math.sin(t) + Y * Math.cos(t)]; })); cx += hh * (g === '1' ? 0.5 : g === '/' ? 0.56 : 0.66); } let pt = all[0][0]; all.forEach((st, i) => { const u = Math.min(1, Math.max(0, k * all.length - i)); if (u > 0) pt = line(st, lw, al, r, u); }); T.needsUpdate = true; return pt; } };
}
