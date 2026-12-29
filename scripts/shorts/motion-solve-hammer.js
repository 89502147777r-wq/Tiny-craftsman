// FILM=motion node scripts/shorts/check.mjs scripts/shorts/motion-solve-hammer.js — finds the body for a job (the bend, the turn, where the tool is) so that the hands reach,
// no arm goes through him, the wrists stay straight and the camera sees the tool. Prints the numbers for P3 in src/shorts/motion/film.js.
(()=>{ const z=window.__rz,B=z.B,W=z.W,h=x=>Math.max(0,x);W.fast=true;
const look=t=>{W.world1(t);const e=W.camAt(t),dp=s=>Math.max(...B.arm(s).map(p=>B.depth(p)));return{mL:z.MISS.L,mR:z.MISS.R,dL:dp('L'),dR:dp('R'),tool:Math.max(...W.pts.map(p=>B.depth(p))),wL:B.wrist('L'),wR:B.wrist('R'),rL:B.reach.L,rR:B.reach.R,gap:z.shot(t)===2?Math.min(...B.arm('L').slice(3).map(p=>p.distanceTo(W.head)),B.b.f_index02L.getWorldPosition(new (W.head.constructor)()).distanceTo(W.head)):1,cR:B.covered(B.arm('R')[4],e),cT:Math.max(...W.show.map(p=>B.covered(p,e)))}};
const bad=o=>4*(o.mL+o.mR)+3*(o.dL+o.dR+o.tool)+.004*(h(o.wL-38)+h(o.wR-38))+.3*o.cR+.3*o.cT+.6*(h(o.rL-.95)+h(o.rR-.95))+(o.gap<1?0:.5*(h(.6-o.rL)+h(.66-o.rR)))+2*h(.055-o.gap);
const f=o=>`miss ${(o.mL*1e3)|0}/${(o.mR*1e3)|0} in ${(o.dL*1e3)|0}/${(o.dR*1e3)|0} tool ${(o.tool*1e3)|0} wrist ${o.wL|0}/${o.wR|0} reach ${o.rL.toFixed(2)}/${o.rR.toFixed(2)} gap ${(o.gap*1e3)|0} hid ${o.cR.toFixed(2)}/${o.cT.toFixed(2)}`;

const P=z.P3,S0={...P},st=k=>/bend|twist|turn|side|sw|tilt|look|hd|oR/.test(k)?.1:.025,ks=Object.keys(P).concat(['h_x','d_x','u_x','u_y','u_z']).filter(k=>k!=='look');ks.forEach(k=>P[k]??=0);
const T=[];for(let u=0;u<3.7;u+=.075)T.push(z.T3+u);for(const [a] of z.HIT)T.push(z.T3+a);
const cost=()=>{let a=0,m=0;for(const t of T){const c=bad(look(t));a+=c;m=Math.max(m,c)}return a/T.length+.3*m+ks.reduce((q,k)=>q+.0006*Math.abs(P[k]-(S0[k]||0))/st(k),0)+.4*h(.14-P.sy)+.05*h(1.2-P.sw)};
let c=cost();const c0=c,t0=performance.now();for(let g=1.5;g>.12;g*=.62)for(let it=0;it<2;it++)for(const k of ks)for(const s of[1,-1]){if(performance.now()-t0>80000)break;const o=P[k];P[k]=o+s*st(k)*g;const n=cost();if(n<c-1e-6)c=n;else P[k]=o}
return '\n'+c0.toFixed(3)+' -> '+c.toFixed(3)+' '+JSON.stringify(P,(k,x)=>typeof x==='number'?+x.toFixed(3):x)+'\n'+[0,.45,.5,.55,.8,1,1.3,1.6,1.75,1.85,2.3,2.5,3,3.12,3.6].map(u=>u+' '+f(look(z.T3+u))).join('\n')})()
