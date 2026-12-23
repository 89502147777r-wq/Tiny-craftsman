// Runs a check inside shorts.html without drawing: node scripts/shorts/check.mjs [file.js] (by default mouse-clash.js: does Tiny, a tool,
// the cat or a mouse go into the wall or the floor, does the arm reach). About a minute. Run it before every final render.
// Every frame is checked; to be quick run ranges side by side: check.mjs scripts/shorts/mouse-clash.js 0 540 & … 540 1080 & …
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import{createRequire}from'node:module';
const{chromium}=createRequire(import.meta.url)('playwright'),root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../..');
const ty={'.html':'text/html','.js':'text/javascript','.json':'application/json','.glb':'model/gltf-binary'};
const srv=http.createServer((q,r)=>fs.readFile(path.join(root,decodeURIComponent(q.url.split('?')[0])),(e,d)=>{if(e){r.writeHead(404);r.end();return}r.writeHead(200,{'content-type':ty[path.extname(q.url.split('?')[0])]||'application/octet-stream'});r.end(d)}));await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const br=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}),p=await br.newPage({viewport:{width:90,height:160}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(m.type()==='error')console.log('ERR',m.text().slice(0,400))});
await p.goto(`http://127.0.0.1:${srv.address().port}/shorts.html?film=${process.env.FILM||"mouse"}&offline=1&dpr=1`);await p.waitForFunction(()=>window.__rz?.ready,null,{timeout:200000});
if (process.argv[3]) await p.evaluate((r) => { window.__range = r; }, process.argv.slice(3, 5).map(Number));
console.log(await p.evaluate(fs.readFileSync(process.argv[2] || path.join(root, 'scripts/shorts/mouse-clash.js'), 'utf8')));await br.close();srv.close();
