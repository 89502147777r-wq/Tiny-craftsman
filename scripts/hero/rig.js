import * as T from 'three';
// joints in model space (Y up, face +Z, +X = character's left), model height 1.118
export const J={
 hips:[0,0.24,-0.02], spine:[0,0.34,-0.02], chest:[0,0.45,-0.02], neck:[0,0.555,-0.02], head:[0,0.605,-0.02], headTop:[0,1.11,-0.02],
};
for(const [s,k] of [['L',1],['R',-1]]){
 Object.assign(J,{
  ['shoulder'+s]:[0.09*k,0.50,-0.03], ['upperArm'+s]:[0.165*k,0.485,-0.03], ['foreArm'+s]:[0.225*k,0.415,-0.02], ['hand'+s]:[0.285*k,0.345,0.0], ['handEnd'+s]:[0.37*k,0.31,0.07],
  ['thigh'+s]:[0.08*k,0.235,-0.02], ['shin'+s]:[0.08*k,0.13,-0.02], ['foot'+s]:[0.09*k,0.06,-0.03], ['toe'+s]:[0.09*k,0.02,0.12]});
}
const PARENT={spine:'hips',chest:'spine',neck:'chest',head:'neck',headTop:'head'};
for(const s of ['L','R'])Object.assign(PARENT,{['shoulder'+s]:'chest',['upperArm'+s]:'shoulder'+s,['foreArm'+s]:'upperArm'+s,['hand'+s]:'foreArm'+s,['handEnd'+s]:'hand'+s,['thigh'+s]:'hips',['shin'+s]:'thigh'+s,['foot'+s]:'shin'+s,['toe'+s]:'foot'+s});
// deforming segments: bone -> [from,to]
const SEG={hips:['hips','spine'],spine:['spine','chest'],chest:['chest','neck'],neck:['neck','head'],head:['head','headTop']};
for(const s of ['L','R'])Object.assign(SEG,{['upperArm'+s]:['upperArm'+s,'foreArm'+s],['foreArm'+s]:['foreArm'+s,'hand'+s],['hand'+s]:['hand'+s,'handEnd'+s],['thigh'+s]:['thigh'+s,'shin'+s],['shin'+s]:['shin'+s,'foot'+s],['foot'+s]:['foot'+s,'toe'+s]});
const V=a=>new T.Vector3(...a);
function segDist(p,a,b){const ab=b.clone().sub(a),t=Math.max(0,Math.min(1,p.clone().sub(a).dot(ab)/ab.lengthSq()));return p.distanceTo(a.clone().addScaledVector(ab,t));}
export function rig(mesh){
 const names=Object.keys(J);const bones={};
 for(const n of names){const b=new T.Bone();b.name=n;bones[n]=b;}
 for(const n of names){const p=PARENT[n];const w=V(J[n]);if(p){bones[p].add(bones[n]);bones[n].position.copy(w.sub(V(J[p])));}else bones[n].position.copy(w);}
 const list=names.map(n=>bones[n]);const idx=Object.fromEntries(names.map((n,i)=>[n,i]));
 const g=mesh.geometry;g.applyMatrix4(mesh.matrixWorld);const P=g.attributes.position;const N=P.count;
 const si=new Uint16Array(N*4),sw=new Float32Array(N*4);const p=new T.Vector3();
 const sm1=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 for(let i=0;i<N;i++){p.fromBufferAttribute(P,i);const x=p.x,y=p.y,ax=Math.abs(x),side=x>=0?'L':'R';const W={};
  const add=(n,w)=>{if(w>1e-4)W[n]=(W[n]||0)+w;};
  // head: everything above the neck line, which dips at the front (the beard and chin)
  const hy=0.585-0.05*sm1(-0.02,0.08,p.z);const h=sm1(hy-0.025,hy+0.02,y);
  if(h>0){add('head',h);}
  const rest=1-h;
  if(rest>0){
   if(y<0.26&&ax<0.2){ // legs, blended into the hips at the crotch line
    const top=sm1(0.20,0.25,y);const leg=1-top;
    add('hips',rest*top*0.6);add('thigh'+side,rest*top*0.4);
    const kn=sm1(0.10,0.15,y),an=sm1(0.05,0.08,y);
    add('thigh'+side,rest*leg*kn);add('shin'+side,rest*leg*(1-kn)*an);add('foot'+side,rest*leg*(1-an));
   } else {
    // how much of the arm this vertex is: outside the torso (|x| > its half width) or near the shoulder
    const half=y<0.43?0.185:0.185-0.06*sm1(0.43,0.50,y);
    const arm=sm1(half-0.015,half+0.03,ax)*(y>0.24?1:0)*(1-sm1(0.55,0.58,y));
    const body=1-arm;
    if(body>0){const bs=[['hips',0.24,0.33],['spine',0.33,0.45],['chest',0.45,0.56],['neck',0.56,0.62]];
      let tot=0;const ws=bs.map(([n,a,b])=>{const c=(a+b)/2,w=Math.exp(-Math.pow((y-c)/0.07,2));tot+=w;return [n,w];});
      ws.forEach(([n,w])=>add(n,rest*body*w/tot));}
    if(arm>0){const ch=['upperArm','foreArm','hand'].map(b=>b+side);let tot=0;
      const ws=ch.map(n=>{const [a,b]=SEG[n];const d=segDist(p,V(J[a]),V(J[b]));const w=1/Math.pow(d+0.03,3);tot+=w;return [n,w];});
      // the shoulder ring blends into the chest
      const sh=1-sm1(0.0,0.05,p.distanceTo(V(J['upperArm'+side])));
      ws.forEach(([n,w])=>add(n,rest*arm*(1-sh*0.5)*w/tot));add('chest',rest*arm*sh*0.5);}
   }}
  let ws=Object.entries(W).sort((a,b)=>b[1]-a[1]).slice(0,4);const s=ws.reduce((a,b)=>a+b[1],0);
  ws.forEach(([n,w],k)=>{si[i*4+k]=idx[n];sw[i*4+k]=w/s;});}
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4));
 const sm=new T.SkinnedMesh(g,mesh.material);sm.name='Tiny';const root=bones.hips;sm.add(root);sm.bind(new T.Skeleton(list));
 return {sm,bones};
}
