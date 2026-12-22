// contact sheet of Tiny's motions: node scripts/hero/sheet.mjs <model.glb inside the repo> <out.jpg> "Clip:sec[:view[:zoom]],..." [cell px]
// view: f front, l his left, r his right, q three-quarter, b back; zoom: body (default), L / R (close on that hand)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [glb, out, list, px = '300'] = process.argv.slice(2), root = process.cwd();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary' };
const page0 = `<!doctype html><body style="margin:0"><canvas id=o></canvas><script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js","three/addons/":"/vendor/three/addons/"}}</script>
<script type="module">import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';import {Tiny} from '/src/hero/tiny.js';
try{const S=${+px},L=${JSON.stringify(list.split(','))},C=Math.min(6,L.length),R=Math.ceil(L.length/C);o.width=S*C;o.height=S*R;const x=o.getContext('2d');
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(S,S);const s=new T.Scene();s.background=new T.Color(0x9fb0bd);s.add(new T.HemisphereLight(0xffffff,0x887766,2.2));const d=new T.DirectionalLight(0xffffff,2);d.position.set(1,2,3);s.add(d);
const g=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/${glb}');s.add(g.scene);g.scene.traverse(m=>m.frustumCulled=false);const t=new Tiny(g);const cam=new T.PerspectiveCamera(26,1,.02,20);
const V={f:[0,.1,1],l:[1,.1,0],r:[-1,.1,0],q:[.7,.15,.75],b:[0,.1,-1]};
L.forEach((e,i)=>{const [c,sec,v='f',z='body']=e.split(':');t.mixer.stopAllAction();const a=t.mixer.clipAction(t.clips[c]);a.reset().play();t.nextBlink=99;t.mixer.setTime(+sec);t.update(0);g.scene.updateMatrixWorld(true);
const p=new T.Vector3(0,.55,0);let D=2.9;if(z!=='body'){const k=Object.keys(t.B).find(n=>n.replace(/[^a-z_-]/gi,'')==='DEF-hand'+z);t.B[k].getWorldPosition(p);D=.85;}
cam.position.copy(p).add(new T.Vector3(...V[v]).normalize().multiplyScalar(D));cam.lookAt(p);r.render(s,cam);x.drawImage(r.domElement,(i%C)*S,(i/C|0)*S);x.font='bold 16px sans-serif';x.fillText(e,(i%C)*S+6,(i/C|0)*S+18);});
window.ready=1}catch(e){window.ready=String(e.stack)}</script>`;
const srv = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') { a.setHeader('content-type', 'text/html'); return a.end(page0); }
  const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f)) { a.statusCode = 404; return a.end(); } a.setHeader('content-type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(a); }).listen(0);
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', e => console.log(String(e)));
await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
const st = await p.evaluate(() => window.ready); if (st !== 1) console.log(st);
else fs.writeFileSync(out, Buffer.from((await p.evaluate(() => o.toDataURL('image/jpeg', 0.9))).split(',')[1], 'base64'));
await b.close(); srv.close();
