// The mixer truck (Sketchfab 2e826230a59e4d6fb91fd98c39092a32, «2009 Volvo FM Hormigonera», tonielpro520, CC BY): the maker's badges cut out
// (the owner 2026-12-20: no Volvo logo; ours on the grille and the drum — decals in the scene). Usage: node scripts/mixer-debadge.mjs in.glb out.glb
// (needs @gltf-transform/core, /extensions). Badges: VOLVO + FM over the grille, the emblem's ring, the diagonal bar, VOLVO on the steps, the hub caps, VOLVO on the side tank cover.
// remove the maker's badges (VOLVO, FM, the emblem's ring, the diagonal bar) from the grille; keep the emblem's plate (our logo goes there)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]); const r = doc.getRoot();
const line=(x,y)=>{ const ax=-0.62,ay=1.49,bx=0.58,by=1.83, dx=bx-ax, dy=by-ay, t=((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy); return Math.hypot(ax+t*dx-x, ay+t*dy-y); };
const cut=(name,x,y,z)=>{ if (['Object_4','Object_5','Object_101','Object_102','Object_103'].includes(name)) return true; if (name==='Object_104' && Math.abs(x)>1.275) return true; if (name==='Object_8' && x<-1.1 && z>1.8 && z<2.45 && y>0.65 && y<0.8) return true; if (z<4.40) return false;
  if (['Object_3','Object_6','Object_7','Object_8'].includes(name) && y>1.84 && y<2.0 && Math.abs(x)<1.05) return true;           // VOLVO, FM
  if (name==='Object_6' && y<1.84 && Math.abs(x)<0.15) return true;                                                                 // the ring
  if (['Object_8','Object_10'].includes(name) && x>-0.75 && x<0.72 && y>1.40 && y<1.86 && line(x,y)<0.045) return true;             // the bar
  if (['Object_4','Object_5'].includes(name)) return true;                                                                    // VOLVO on the steps
  return false; };
let removed=0;
for (const n of r.listNodes()) { const me=n.getMesh(); if(!me) continue; const M=n.getWorldMatrix(), name=n.getName();
  for (const p of me.listPrimitives()) { const pos=p.getAttribute('POSITION'), idx=p.getIndices(), v=[0,0,0], keep=[];
    for (let i=0;i<idx.getCount();i+=3){ let c=[0,0,0]; for(let j=0;j<3;j++){pos.getElement(idx.getScalar(i+j),v); const [x,y,z]=v;
        c[0]+=(M[0]*x+M[4]*y+M[8]*z+M[12])/3; c[1]+=(M[1]*x+M[5]*y+M[9]*z+M[13])/3; c[2]+=(M[2]*x+M[6]*y+M[10]*z+M[14])/3; }
      if (cut(name,...c)) { removed++; continue; } keep.push(idx.getScalar(i),idx.getScalar(i+1),idx.getScalar(i+2)); }
    if (keep.length<idx.getCount()) idx.setArray(new Uint32Array(keep)); } }
console.log('removed', removed);
await io.write(process.argv[3], doc);
