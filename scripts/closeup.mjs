// Close-ups of one thing for the realist (owner 2026-11-28: «чтобы он сразу всё посмотрел и сказал, как должно быть»):
//   node scripts/closeup.mjs <scene> <outDir>
// scene — scripts/closeups/<scene>.mjs: `setup` (a page function: builds the thing, returns named target points in model units)
// and `views` [{ name, at: <target name>, yaw, pitch, dist (m) }]. Writes <outDir>/<name>.png for each and <outDir>/sheet.png — all of
// them on one sheet with their names (one picture for the realist). Swiftshader is slow: generous timeouts, one view at a time.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const [scene, out = '.'] = process.argv.slice(2);
if (!scene) { console.error('usage: node scripts/closeup.mjs <scene> <outDir>'); process.exit(1); }
const S = await import(url.pathToFileURL(path.join(root, 'scripts/closeups', scene + '.mjs')).href);
fs.mkdirSync(out, { recursive: true });
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.css': 'text/css', '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.gz': 'application/gzip' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
const port = srv.address().port;
const W = S.size?.[0] || 640, H = S.size?.[1] || 480;
const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await br.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
page.setDefaultTimeout(600000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
if (process.env.LOG) page.on('console', (m) => { if (m.text().startsWith('#')) console.log(m.text()); });   // (a scene's own steps as it is built: console.log('# …'))
if (S.init) await page.addInitScript(S.init);   // (before the page: which save to open)
await page.goto(`http://127.0.0.1:${port}/?dpr=1`, { timeout: 600000, waitUntil: 'load' });
await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 600000 });
// (the game's panels out of the picture)
await page.addStyleTag({ content: '#ui, #hint, .toast, #netload { display: none !important; }' });
const targets = await page.evaluate(S.setup);
// (the tools lying about — the shovel stuck in the ground mid-screen, the rake — out of the shots: the realist 380 took the shovel through a
// slab's deck for a pipe of the formwork)
await page.evaluate(() => { const tc = window.__tc; for (const o of [tc.shovel?.root, tc.rakeTool?.root, tc.rakeTool?.rake?.root]) if (o) o.visible = false; });
console.log('targets', Object.keys(targets).join(', '));
console.log('scene', JSON.stringify(await page.evaluate(() => window.__ubox || null)));
const shots = [];
if (process.env.NOSHOT) { await br.close(); srv.close(); process.exit(0); }   // (the scene's log only: numbers before pictures)
const only = process.env.VIEWS?.split(',').map(Number);   // (VIEWS=4,5 — these of the scene's views only: a frame takes minutes)
for (const v of S.views.filter((_, i) => !only || only.includes(i))) {
  const t = targets[v.at];
  if (!t) { console.log('no target', v.at); continue; }
  await page.evaluate(async ({ t, v }) => {
    const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, d = v.dist / SC;
    tc.rig.limits.minDist = 0.001; tc.rig.goal.target.set(...t); tc.rig.target.set(...t);
    if (v.before && window['__' + v.before]) { await window['__' + v.before](); tc.wallView.dirty = true; }
    const yw = typeof v.yaw === 'string' ? (v.yaw[0] === 'I' ? window.__yawI : v.yaw[0] === 'S' ? window.__yawS : window.__yawO) + (parseFloat(v.yaw.slice(1)) || 0) : v.yaw;
    tc.rig.goal.yaw = tc.rig.yaw = yw; tc.rig.goal.pitch = tc.rig.pitch = v.pitch; tc.rig.goal.dist = tc.rig.dist = d;
    if (tc.camera.near > d * 0.2) { tc.camera.near = Math.max(1e-4, d * 0.05); tc.camera.updateProjectionMatrix(); }
    for (let k = 0; k < 6; k++) tc.simulate(0.05);
    tc.rebarView?.lod?.(d);
    if (v.noShadow) { tc.renderer.shadowMap.enabled = false; tc.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); }); }   // (to tell a shadow's fault from the geometry's)
    tc.renderer.render(tc.scene, tc.camera);
  }, { t, v });
  await page.waitForTimeout(800);
  const f = path.join(out, v.name + '.png');
  await page.screenshot({ path: f, timeout: 600000 });
  shots.push([v.name, f]); console.log('shot', v.name);
}
// one sheet: the shots in a grid with their names
const cols = Math.min(3, shots.length), rows = Math.ceil(shots.length / cols), sw = Math.round(W / 1.5), sh = Math.round(H / 1.5);
const sheet = await (await br.newContext({ viewport: { width: cols * sw, height: rows * (sh + 22) }, deviceScaleFactor: 1 })).newPage();
await sheet.setContent(`<body style="margin:0;background:#111;color:#eee;font:14px sans-serif;display:grid;grid-template-columns:repeat(${cols},${sw}px)">` +
  shots.map(([n, f]) => `<div><div style="height:22px;line-height:22px;padding-left:6px">${n}</div><img style="width:${sw}px;height:${sh}px;display:block" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"></div>`).join('') + '</body>');
await sheet.screenshot({ path: path.join(out, 'sheet.png') });
if (errors.length) console.log('page errors:', errors.slice(0, 3).join(' | '));
console.log('sheet', path.join(out, 'sheet.png'));
await br.close(); srv.close();
