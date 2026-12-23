// every 3rd frame: Tiny's skin, the tools, the cat and mice against the wall's solids (cm deep) and the arm's miss
(()=>{const {W,film,DUR,T}=__rz,TR=W.tiny.root,v=W.sun.position.clone(),out={};
const deep=(v)=>{ if(v.x>0||v.x<-6.2||v.y<.1||v.y>2.7) return 0; const win=v.x<-1.65&&v.x>-2.75&&v.y>1&&v.y<2.35; if(win) return 0; if(v.x<-4.075&&v.x>-5.125&&v.y<2.17) return v.y>.12&&v.z<-.079&&v.z>-.161?Math.min(-.079-v.z,v.z+.161):0; if(v.x>-.109&&v.y>.172&&v.y<.243&&v.z>-.105&&v.z<0) return 0; let d=0; if(v.z<0&&v.z>-.102&&v.y>.1) d=Math.min(-v.z,v.z+.102,-v.x); const hole=v.x>-.13&&v.y>.213&&v.y<.327; if(!hole&&v.y>.17){ if(v.z<-.152&&v.z>-.32) d=Math.max(d,Math.min(.32+v.z,-.0-v.x,.17)); } return d };
const cavity=(v)=>v.z<-.167&&v.z>-.307&&v.y<.35&&v.x>-.15;
const add=(n,t,d)=>{if(d>(n[0]==='t'&&n[5]?.02:.004)){const o=out[n]??={a:t,b:t,m:0,at:t};if(t-o.b>.35&&o.b!==t){(out[n+'@'+o.a.toFixed(1)]=o);out[n]={a:t,b:t,m:d,at:t}}else{o.b=t;if(d>o.m){o.m=d;o.at=t}}}};
for(let f=0;f<DUR*30;f+=5){const t=f/30;film(t,false);W.scene.updateMatrixWorld(true);
 TR.traverse(m=>{if(!m.isSkinnedMesh&&!m.isMesh)return;const p=m.geometry.attributes.position;for(let i=0;i<p.count;i+=5){if(m.isSkinnedMesh)m.getVertexPosition(i,v);else v.fromBufferAttribute(p,i);v.applyMatrix4(m.matrixWorld);add('tiny',t,deep(v));const fl=v.x<0&&v.z<-.32&&v.z>-3.9?.17:0;if(v.y<fl-.03)add('tiny under floor',t,fl-v.y)}});
 for(const n of ['gun','foamGun','pick','drill'])if(W[n].visible)W[n].traverse(m=>{if(!m.isMesh)return;const p=m.geometry.attributes.position;for(let i=0;i<p.count;i+=4){v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);add(n,t,deep(v))}});
 if(W.cat.g.visible)W.cat.g.traverse(m=>{if(!m.isSkinnedMesh||!m.visible)return;const p=m.geometry.attributes.position;for(let i=0;i<p.count;i+=9){m.getVertexPosition(i,v);v.applyMatrix4(m.matrixWorld);add('cat',t,deep(v))}});
 for(const n of ['m1','m3'])if(W[n].visible)W[n].traverse(m=>{if(!m.isMesh)return;const p=m.geometry.attributes.position;for(let i=0;i<p.count;i+=4){v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);if(v.z<-.307||(v.y>.35&&v.y<2.7)||v.x<-1)add(n,t,deep(v))}});
 add('arm misses',t,W.miss||0)}
return Object.entries(out).map(([k,o])=>`${k}: ${o.a.toFixed(1)}-${o.b.toFixed(1)} s, max ${(o.m*100).toFixed(1)} cm at ${o.at.toFixed(1)}`).join('\n')||'clean'})()
