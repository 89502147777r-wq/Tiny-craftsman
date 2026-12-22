// node scripts/hero/demo.mjs <out.mp4> [faces] : renders scripts/hero/demo.html frame by frame (24 fps) in 4 pages at once
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'), [out, faces = ''] = process.argv.slice(2), root = process.cwd();
const T = { '.html': 'text/html', '.js': 'text/javascript' }, dir = fs.mkdtempSync(path.join(path.dirname(path.resolve(out)), 'fr-'));
const srv = http.createServer((q, a) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { a.statusCode = 404; return a.end(); }
  a.setHeader('content-type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(a); }).listen(0);
const W = 4; await Promise.all([...Array(W).keys()].map(async w => {
  const b = await chromium.launch(), p = await b.newPage(); await p.goto(`http://localhost:${srv.address().port}/scripts/hero/demo.html?${faces}`);
  await p.waitForFunction(() => window.ready, null, { timeout: 240000 }); if (await p.evaluate(() => window.ready) !== true) throw Error('page failed');
  // state (mixer, camera) runs on from frame 0, so a page plays through to its part and keeps only that
  const N = await p.evaluate(() => window.N), a = Math.floor(N * w / W), z = Math.floor(N * (w + 1) / W); await p.evaluate(a => { for (let i = 0; i < a; i++) window.frame(i, true); }, a);
  for (let i = a; i < z; i++) fs.writeFileSync(path.join(dir, String(i).padStart(5, '0') + '.jpg'), Buffer.from((await p.evaluate(i => window.frame(i), i)).split(',')[1], 'base64'));
  await b.close(); }));
srv.close();
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '24', '-i', path.join(dir, '%05d.jpg'), '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
if (r.status === 0) fs.rmSync(dir, { recursive: true }); console.log(r.status === 0 ? 'OK ' + out : 'ffmpeg failed');
