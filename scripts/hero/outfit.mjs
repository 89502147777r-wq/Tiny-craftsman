// office Tiny dressed: node scripts/hero/outfit.mjs <out.jpg> "view:zoom:helmet:glasses:colour:clip:sec,..." [cell px]   view f l r q b t
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'), [out, list, px = '420'] = process.argv.slice(2), root = process.cwd();
const T = { '.html': 'text/html', '.js': 'text/javascript' };
const page0 = `<!doctype html><body style="margin:0"><canvas id=o></canvas><script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js","three/addons/":"/vendor/three/addons/"}}</script>
<script type="module">import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';import {Tiny} from '/src/hero/tiny.js';import {wear,pressHair,dye,GLASSES,HELMET} from '/src/hero/outfit.js';
try{const S=${+px},L=${JSON.stringify(list.split(','))},C=Math.min(5,L.length),R=Math.ceil(L.length/C);o.width=S*C;o.height=S*R;const x=o.getContext('2d');
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(S,S);const s=new T.Scene();s.background=new T.Color(0x8fa0b4);s.add(new T.HemisphereLight(0xdfe8ff,0x887766,1.7));const d=new T.DirectionalLight(0xffe2bd,2.6);d.position.set(-1.4,2,2);s.add(d);
const G=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),M='/assets/models/hero/',cam=new T.PerspectiveCamera(26,1,.02,20),V={f:[0,.05,1],l:[1,.05,0],r:[-1,.05,0],q:[.7,.12,.75],b:[0,.1,-1],t:[0,.9,.6]};
for(let i=0;i<L.length;i++){const [v,z,h,gl,col,clip,sec]=L[i].split(':'),g=await G.loadAsync(M+'tiny-office.glb');g.scene.traverse(m=>m.frustumCulled=false);const t=new Tiny(g);s.add(g.scene);
if(gl==='1')wear(t,(await G.loadAsync(M+'glasses.glb')).scene,GLASSES);if(h==='1'){wear(t,(await G.loadAsync(M+'helmet.glb')).scene,HELMET);pressHair(t,1);}if(col)dye(t,'#'+col);
if(clip&&t.clips[clip]){t.mixer.clipAction(t.clips[clip]).play();t.mixer.setTime(+sec||0);}t.nextBlink=99;t.update(0);g.scene.updateMatrixWorld(true);
const p=new T.Vector3(0,z==='head'?.86:.56,0),D=z==='head'?1.35:2.75;cam.position.copy(p).add(new T.Vector3(...V[v]).normalize().multiplyScalar(D));cam.lookAt(p);r.render(s,cam);x.drawImage(r.domElement,(i%C)*S,(i/C|0)*S);x.font='bold 15px sans-serif';x.fillText(L[i],(i%C)*S+6,(i/C|0)*S+18);s.remove(g.scene);}
window.ready=1}catch(e){window.ready=String(e.stack)}</script>`;
const srv = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') { a.setHeader('content-type', 'text/html'); return a.end(page0); }
  const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f)) { a.statusCode = 404; return a.end(); } a.setHeader('content-type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(a); }).listen(0);
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', e => console.log(String(e)));
await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
const st = await p.evaluate(() => window.ready); if (st !== 1) console.log(st);
else fs.writeFileSync(out, Buffer.from((await p.evaluate(() => o.toDataURL('image/jpeg', 0.9))).split(',')[1], 'base64'));
await b.close(); srv.close();
