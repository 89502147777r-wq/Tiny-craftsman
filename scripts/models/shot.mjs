import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); const root = '/home/user/Tiny-craftsman', here = path.dirname(new URL(import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };
const server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]), f = u === '/viewer.html' ? path.join(here, 'viewer.html') : path.join(root, u); fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d); }); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await b.newPage({ viewport: { width: 400, height: 400 } });
pg.on('console', (m) => console.log('C:', m.text())); pg.on('pageerror', (e) => console.log('E:', e.message)); await pg.goto(`http://127.0.0.1:${server.address().port}/viewer.html`); await pg.waitForFunction(() => window.ready, null, { timeout: 120000 });
for (const m of process.argv.slice(3)) { await pg.evaluate((u) => window.show(u), `/assets/models/razrez/pipes/${m}.glb`); await pg.locator('#c').screenshot({ path: `${process.argv[2]}/${m}.png` }); }
await b.close(); server.close();
