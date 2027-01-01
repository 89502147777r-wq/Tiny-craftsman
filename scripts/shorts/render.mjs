// A short from shorts.html drawn frame by frame (docs/formula-svodnaya.md):
//   node scripts/shorts/render.mjs frames <dir> [from frame] [to frame] [every nth]   1080×1920 jpg at 30 fps (run several ranges side by side)
//   node scripts/shorts/render.mjs sheet <out.jpg> <t,t,…> [w=360]                     a contact sheet
//   ffmpeg joins the frames and the sound (scripts/shorts/README.md)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright'), root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const ty = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
const srv = http.createServer((q, r) => fs.readFile(path.join(root, decodeURIComponent(q.url.split('?')[0])), (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': ty[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); r.end(d); })); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const [mode, out, a, b, c] = process.argv.slice(2), sheet = mode === 'sheet', w = sheet ? +(b || 360) : 360, dpr = sheet ? 1 : +(process.env.DPR || 3);   // (DPR=0.75: a quick draft)
let up = false; const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await br.newContext({ viewport: { width: w, height: Math.round(w * 16 / 9) }, deviceScaleFactor: dpr })).newPage();
p.on('pageerror', (e) => { console.log('ERR', e.stack?.slice(0, 600)); if (!up) process.exit(1); }); p.on('console', (m) => { if (m.type() === 'error' || /^table|^gap/.test(m.text())) console.log('ERR', m.text().slice(0, 900)); });
p.setDefaultTimeout(170000);   // motion blur draws a frame many times over
await p.goto(`http://127.0.0.1:${srv.address().port}/shorts.html?film=${process.env.FILM||"mouse"}&offline=1&dpr=${dpr}${process.env.Q || ""}`); await p.waitForFunction(() => window.__rz?.ready, null, { timeout: 100000 }); up = true;
if (sheet) { const ts = a.split(',').map(Number), d = fs.mkdtempSync('/tmp/sh-'); for (let i = 0; i < ts.length; i++) { await p.evaluate((t) => window.__rz.film(t), ts[i]); await p.screenshot({ path: `${d}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 90 }); }
  execFileSync('montage', [...ts.map((t, i) => ['-label', String(t), `${d}/${String(i).padStart(3, '0')}.jpg`]).flat(), '-tile', `${Math.min(6, ts.length)}x`, '-geometry', '+3+3', out]); fs.rmSync(d, { recursive: true }); }
else { fs.mkdirSync(out, { recursive: true }); const D = await p.evaluate(() => window.__rz.DUR), n = Math.min(+(b ?? 1e9), Math.round(D * 30)), k = +(c || 1); for (let i = +(a || 0); i < n; i += k) { const f = `${out}/f${String(i).padStart(4, '0')}.jpg`; if (fs.existsSync(f)) continue; await p.evaluate((t) => window.__rz.film(t), i / 30); await p.screenshot({ path: f, type: 'jpeg', quality: 93 }); } }
await br.close(); srv.close();
