// FILM=motion node scripts/shorts/check.mjs scripts/shorts/motion-solve-dig.js — finds the body for a job (the bend, the turn, where the tool is) so that the hands reach,
// no arm goes through him, the wrists stay straight and the camera sees the tool. Prints the numbers for FIX2 in src/shorts/motion/film.js.
(()=>{ const z=window.__rz,B=z.B,W=z.W,h=x=>Math.max(0,x);W.fast=true;
const look=t=>{W.world1(t);const e=W.camAt(t),dp=s=>Math.max(...B.arm(s).map(p=>B.depth(p)));return{mL:z.MISS.L,mR:z.MISS.R,dL:dp('L'),dR:dp('R'),tool:Math.max(...W.pts.map(p=>B.depth(p))),wL:B.wrist('L'),wR:B.wrist('R'),rL:B.reach.L,rR:B.reach.R,gap:z.shot(t)===2?Math.min(...B.arm('L').slice(3).map(p=>p.distanceTo(W.head)),B.b.f_index02L.getWorldPosition(new (W.head.constructor)()).distanceTo(W.head)):1,cR:B.covered(B.arm('R')[4],e),cT:Math.max(...W.show.map(p=>B.covered(p,e)))}};
const bad=o=>4*(o.mL+o.mR)+3*(o.dL+o.dR+o.tool)+.004*(h(o.wL-38)+h(o.wR-38))+.3*o.cR+.3*o.cT+.6*(h(o.rL-.95)+h(o.rR-.95))+(o.gap<1?0:.5*(h(.6-o.rL)+h(.66-o.rR)))+2*h(.055-o.gap);
const f=o=>`miss ${(o.mL*1e3)|0}/${(o.mR*1e3)|0} in ${(o.dL*1e3)|0}/${(o.dR*1e3)|0} tool ${(o.tool*1e3)|0} wrist ${o.wL|0}/${o.wR|0} reach ${o.rL.toFixed(2)}/${o.rR.toFixed(2)} gap ${(o.gap*1e3)|0} hid ${o.cR.toFixed(2)}/${o.cT.toFixed(2)}`;
z.FIX2.length=0;z.FIX2.m=()=>({});

const K=[0,.3,.62,.9,1.08,1.24,1.44,1.62,1.86,2.04,2.33],st={x:.02,y:.02,z:.02,bend:.1,twist:.1,turn:.1,xt:.03,sw:.1,el:.06,r:.03,oR:.3,oL:.3,Y:.03,sR:.15,sL:.15,hL:.03},ks=Object.keys(st);let pv=Object.fromEntries(ks.map(k=>[k,0])),V=null;const R=[];
let sd=7;const rn=()=>{sd=(sd*16807)%2147483647;return sd/2147483647},ga=()=>Math.sqrt(-2*Math.log(rn()+1e-9))*Math.cos(6.283*rn());
const lim={bend:.45,twist:.55,turn:.45,x:.08,y:.06,z:.08,Y:.06,r:.10,xt:.16,sw:.45,el:.22,sR:.35,sL:.5,oR:.6,oL:.6,hL:.07};
const solve=(k,near,n=1500)=>{const cost=v=>{Object.assign(z.OV,v);return bad(look(z.T2+k))+ks.reduce((a,p)=>a+(.004*Math.abs(v[p]-near[p])+.0012*Math.abs(v[p]))/st[p]+.5*h(Math.abs(v[p])-lim[p]),0)};let v={...near},c=cost(v),g=1.6;for(let i=0;i<n;i++){const w={...v},m=rn()<.5?.25:.7;for(const p of ks)if(rn()<m)w[p]+=ga()*st[p]*g;const q=cost(w);if(q<c){c=q;v=w;g=Math.min(2.5,g*1.25)}else g=Math.max(.12,g*.985)}
Object.assign(z.OV,v);return v};
let a=solve(0,pv,4000);for(let r=0;r<2;r++){pv=a;R.length=0;for(const k of K){pv=k?solve(k,pv):a;R.push([k,pv])}a=solve(0,Object.fromEntries(ks.map(p=>[p,(pv[p]+a[p])/2])));}
R[0]=[0,a];R.push([z.LOOP,a]);for(const k in z.OV)delete z.OV[k];z.FIX2.push(...R);z.FIX2.m=null;
const o=[];let w=0;for(let k=0;k<z.LOOP;k+=1/15)o.push(k.toFixed(2)+' '+bad(look(z.T2+k)).toFixed(3)+' '+f(look(z.T2+k)));return '\n'+JSON.stringify(R,(k,x)=>typeof x==='number'?+x.toFixed(3):x)+'\n'+o.join('\n')})()
