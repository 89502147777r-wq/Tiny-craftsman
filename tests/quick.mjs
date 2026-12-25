// Quick check before publishing (a few minutes, no screenshots):
//   the game starts without errors, the soil shaders build (full and light),
//   the shader sources pass glslangValidator (if installed), the shovel digs
//   and conserves soil, undo/redo is exact, the rake flattens the spoil heap,
//   outline + formwork + cage + ties can be placed, the project survives a reload,
//   and the quiet mode works (with the tools' modes).
// Starts its own static web server. Usage: node tests/quick.mjs
// Optional: WEBKIT=/path/to/playwright-browsers → also starts the game in WebKit.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const t0 = Date.now();

// ---- static server ------------------------------------------------------------------------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
const hits = [];   // (every path the server was asked for — the game's cache test, 2sw)
const server = http.createServer((req, res) => {
  hits.push(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root)) { res.writeHead(403); res.end(); return; }
  const file = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const results = [];
// (the owner, 2026-11-17: a failure found — fixed and taken up from there, not the whole half hour again). The sections are
// independent (each opens its own page): TEST_ONLY=2i,2l² runs those; TEST_FROM=2i runs from that one on; TEST_BAIL=1 stops at
// the first FAIL (its section named: fix it, then TEST_FROM=<it>). A release still needs one whole run.
const ONLY = (process.env.TEST_ONLY || '').split(',').filter(Boolean), FROM = process.env.TEST_FROM || '', BAIL = !!process.env.TEST_BAIL;
let reached = !FROM, current = '';
const want = (id) => { if (FROM && id === FROM) reached = true; const go = ONLY.length ? ONLY.includes(id) : reached; if (go) { current = id; console.log(`---- ${id}`); } return go; };
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); if (!ok && BAIL) { console.log(`\nstopped at the first FAIL — section ${current}: after the fix, TEST_FROM=${current}`); process.exit(1); } };
const sec = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;

async function open(browserType, query, opts = {}, locale = 'ru-RU') {
  const browser = await browserType.launch(opts);
  const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, locale })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); if (process.env.TEST_SAY) page.on('console', (m) => { if (/^LV /.test(m.text())) console.log('     ' + m.text()); });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
  await page.goto(`${base}?dpr=1&quality=low${query}`);
  await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 120000 });
  // (TEST_NODRAW=1: the frames not drawn — many times faster for the sections that check numbers, not pixels; a FAIL there is run again drawn)
  if (process.env.TEST_NODRAW) await page.evaluate(() => { const r = window.__tc.renderer; window._render0 = r.render; r.render = () => {}; });
  return { browser, page, errors };
}

// what a terrain program looks like on this browser
const shaderState = () => {
  const tc = window.__tc, gl = tc.renderer.getContext();
  tc.simulate(0.05);
  tc.renderer.render(tc.scene, tc.camera);
  const prog = tc.renderer.properties.get(tc.terrain.mesh.material).currentProgram;
  const src = prog ? gl.getAttachedShaders(prog.program).map((s) => ({ vert: gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER, src: gl.getShaderSource(s) })) : [];
  return { runnable: prog?.diagnostics ? prog.diagnostics.runnable : true, errors: tc.shaderErrors, fallback: !!tc.fallbackMat, light: !!tc.lightMat && tc.terrain.mesh.material === tc.lightMat, src };
};

let glslang = null;
try { execFileSync('glslangValidator', ['--version'], { stdio: 'ignore' }); glslang = 'glslangValidator'; } catch { /* not installed */ }
function validate(src, name) {
  if (!glslang) return 'skipped';
  const f = path.join(os.tmpdir(), `tc-${name}.${src.vert ? 'vert' : 'frag'}`);
  // three.js has a function called "average", which newer GLSL reserves: rename for the validator only
  fs.writeFileSync(f, src.src.replace(/\baverage\b/g, 'tcAverage'));
  try { execFileSync(glslang, [f], { stdio: 'pipe' }); return 'ok'; } catch (e) { return String(e.stdout || e.message).slice(-400); }
}

// ---- 0. The frames' cadence (core/pace.js): while something moves, drawn evenly — at 60 Hz every frame, at
// 120 Hz every other one — even when the display's frames come with a little jitter; still: twice a second ----
if (want("0")) {
  const { Pace } = await import('../src/core/pace.js');
  const run = (hz, live, secs = 6) => { const P = new Pace(), f = 1000 / hz, gaps = []; let x = 0x1234567, last = null;
    const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
    for (let k = 0; k < secs * hz; k++) { const now = 1000 + k * f + (rnd() - 0.5) * 3; if (P.due(now, live)) { if (last != null && k > hz) gaps.push(Math.round((now - last) / f)); last = now; } }
    return [...new Set(gaps)].sort().join(','); };
  const r = { hz60: run(60, true), hz120: run(120, true), hz90: run(90, true), still: run(60, false) };
  { const rain = { hz60: run(60, 2), hz120: run(120, 2), hz90: run(90, 2) };
    { const { shadowDue } = await import('../src/core/pace.js');
    const ok = !shadowDue(0.05, { recent: true }) && shadowDue(0.11, { recent: true }) && shadowDue(0.01, { work: true }) && shadowDue(0, { box: true }) && !shadowDue(1.5, {}) && shadowDue(2.1, {});
    check('shadows: drawn again for a cause — work each frame, the box moved now, a finger 10 a second, still every 2 s', ok, ''); }
  check('frames: only the rain moving — half the rate (60 Hz: every other frame, 120 Hz: every 4th)', rain.hz60 === '2' && rain.hz120 === '4' && rain.hz90 === '2', JSON.stringify(rain)); }
  check('frames: drawn evenly while things move (60 Hz: every frame, 120 Hz: every other), twice a second when still', r.hz60 === '1' && r.hz120 === '2' && r.hz90 === '1' && r.still.split(',').every((g) => g >= 28 && g <= 31), JSON.stringify(r));
}

// ---- 1. Chromium: start, shaders --------------------------------------------------------------
for (const variant of process.env.TEST_NOSTART ? [] : ['full', 'light']) {   // (TEST_NOSTART=1: sections run side by side, the start checked in a run of its own — ~50 s of each saved)
  const { browser, page, errors } = await open(pw.chromium, variant === 'light' ? '&soil=light' : '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const st = await page.evaluate(shaderState);
  check(`${variant} soil shader builds`, st.runnable && !st.fallback && (variant === 'light') === st.light, JSON.stringify({ runnable: st.runnable, errors: st.errors }));
  const v = st.src.map((s) => validate(s, variant));
  check(`${variant} soil shader is valid GLSL ES`, v.every((r) => r === 'ok' || r === 'skipped'), v.join(' / '));
  if (variant === 'full') {
    // quiet mode: one round button; a tool with modes keeps the fan open and shows them
    const q = await page.evaluate(() => {
      const tc = window.__tc, ui = tc.ui, vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';
      ui.setQuiet(true);
      const quiet = !vis('.tools') && !document.getElementById('fan').hidden;
      ui.fan(true);
      [...document.querySelectorAll('.fan-item')].find((e) => e.textContent.includes('Фундамент')).click();
      // (a tile pressed: the grid folds away, the group's tabs stay at the top — the owner, 2026-11-28)
      const toolrow = vis('#toolrow') && !ui.fanOpen;
      document.querySelector('#toolrow [data-tool="rebar"]').click();
      const modes = [...document.querySelectorAll('#subbar .chip-btn')].map((b) => b.textContent);
      const shown = vis('#subbar') && !ui.fanOpen;
      [...document.querySelectorAll('#subbar .chip-btn')].find((b) => b.textContent === 'Сетка').click();
      const picked = tc.rebarTool.mode === 'mesh' && !ui.fanOpen && vis('#subbar');   // (its modes — with «‹» back to the tools — stay at the top)
      ui.setQuiet(false);
      const normal = vis('.tools') && document.getElementById('fan').hidden;
      return { quiet, toolrow, modes, shown, picked, normal };
    });
    check('quiet mode: panels hidden; a tile folds the fan, the group\'s tabs and modes stay at the top; panels come back', q.quiet && q.toolrow && q.shown && q.picked && q.normal, JSON.stringify(q));
  }
  check(`${variant}: no console errors on start`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
console.log('—', sec());

// ---- 0p. Chromium: speed while a machine works (360) -----------------------------------------
if (want("0p")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, t = tc.terrain, out = {};
    // the ground's shadow from its coarse copies (a quarter of the triangles, the same vertices), only the shadow cameras see them
    const tiles = t.tiles, sh = tiles.map((T) => T.shadow).filter(Boolean);
    out.shadow = { tiles: tiles.length, copies: sh.length, fullCasts: tiles.filter((T) => T.mesh.castShadow).length, sameVerts: sh.every((m) => m.geometry.attributes.position === t.aPos),
      layer1: sh.every((m) => m.layers.mask === 2 && m.castShadow), sunSees: tc.workshop.sun.shadow.camera.layers.isEnabled(1), mainSees: tc.camera.layers.isEnabled(1),
      share: +(sh.reduce((a, m) => a + m.geometry.drawRange.count, 0) / tiles.reduce((a, T) => a + T.mesh.geometry.drawRange.count, 0)).toFixed(3) };
    // the store's lists by type: right after a change, copies (a caller may sort them)
    { const n0 = tc.objects.all('unit').length, r = tc.objects.add({ type: 'unit', kind: 'brick', free: true, p: [5, 0.1, 5], s: [0.02, 0.01, 0.01], q: [0, 0, 0, 1] }), n1 = tc.objects.all('unit').length;
      const a = tc.objects.all('unit'); a.length = 0; const n2 = tc.objects.all('unit').length; tc.objects.remove(r.id); const n3 = tc.objects.all('unit').length;
      out.store = { added: n1 - n0, copy: n2 === n1, removed: n1 - n3 }; }
    // digging: how many times a step goes through the whole store (it went through every record for every point of the bucket)
    tc.setTool('machine'); tc.machineTool.enter('excavator');
    for (let i = 0; i < 400 && !tc.machineTool.exc?.loaded; i++) await new Promise((r) => setTimeout(r, 50));
    const M = tc.machineTool, map = tc.objects.map, vals = map.values.bind(map); let scans = 0; map.values = () => { scans++; return vals(); };
    const N = 120;
    for (let i = 0; i < N; i++) { const u = i / 60; M.stick = { l: [Math.sin(u * 1.3) * 0.8, Math.cos(u * 0.9) * 0.8], r: [Math.sin(u * 0.7) * 0.9, Math.cos(u * 1.1) * 0.9] }; tc.simulate(1 / 60, 1 / 60); }
    map.values = vals;
    out.scansPerStep = +(scans / N).toFixed(2);
    // a machine driven by hand: the frames and the shadows follow it while it moves (they were 10 a second behind it), not while it stands
    out.drive = { held: M.driveActive() && tc.moving() };
    M.stick = { l: [0, 0], r: [0, 0] }; tc.simulate(1.2, 1 / 60);
    out.drive.idle = !M.driveActive() && !tc.moving();
    return out;
  });
  check('shadows of the ground from coarse copies: a quarter of the triangles (≤ 0,27), the same vertices, seen only by the shadow cameras; the full pieces cast none', o.shadow.copies === o.shadow.tiles && o.shadow.fullCasts === 0 && o.shadow.sameVerts && o.shadow.layer1 && o.shadow.sunSees && !o.shadow.mainSees && o.shadow.share <= 0.27, JSON.stringify(o.shadow));
  check('the store\'s lists by type: right after an add and a remove, a copy each time', o.store.added === 1 && o.store.removed === 1 && o.store.copy, JSON.stringify(o.store));
  check('digging: the whole store gone through ≤ 3 times a step (it was for every point of the bucket)', o.scansPerStep <= 3, JSON.stringify({ scansPerStep: o.scansPerStep }));
  check('a machine driven by hand: drawn and its shadows each frame while it moves, not while it stands', o.drive.held && o.drive.idle, JSON.stringify(o.drive));
  check('speed: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 0c. Chromium: flowing concrete — only what changed sent to the GPU, the GPU's copy the same as the game's (377) ---------
if (want("0c")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, T = tc.terrain, THREE = tc.THREE || (await import('three')), S = (await import('/src/config.js')).MODEL_SCALE, out = {};
    const R = tc.renderer, gl = R.getContext();
    // the GL buffer of each of the ground's arrays: caught when three sends it (its source is the array itself)
    const arrays = { pos: T.aPos, nor: T.aNor, soil: T.aSoil, mat: T.aMat, conc: T.aConc, extra: T.aExtra }, glBuf = new Map(), sent = {};
    let bound = null; const ob = gl.bindBuffer.bind(gl), os = gl.bufferSubData.bind(gl), od = gl.bufferData.bind(gl);
    const seen = (src) => { for (const [k, a] of Object.entries(arrays)) if (src && src.buffer === a.array.buffer) { glBuf.set(k, bound); sent[k] = (sent[k] || 0) + 1; } };
    gl.bindBuffer = (t, b) => { if (t === gl.ARRAY_BUFFER) bound = b; return ob(t, b); };
    gl.bufferSubData = (...a) => { seen(a[2]); return os(...a); };
    gl.bufferData = (...a) => { seen(a[1]); return od(...a); };
    // a small target and one piece of the ground: enough for three to send its arrays (all pieces share them)
    const rt = new THREE.WebGLRenderTarget(8, 8), cam = tc.camera, piece = T.tiles[0].mesh;
    const draw = () => { R.setRenderTarget(rt); R.render(piece, cam); R.setRenderTarget(null); };
    const back = (k) => { const a = arrays[k].array, b = new Float32Array(a.length); ob(gl.ARRAY_BUFFER, glBuf.get(k)); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, b); ob(gl.ARRAY_BUFFER, null); let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };
    // everything once (the buffers found)
    T._sendMat = T._sendEx = true; T.meshDirty = { x0: 0, z0: 0, x1: T.rx, z1: T.rz }; T.updateMesh(); draw();
    out.found = [...glBuf.keys()].sort().join(',');
    // a 9 × 9 m slab: boards round the outline, the hose over it for 20 s, then the poker in the middle — each concrete step drawn
    const r = tc.objects.all('outline').find((x) => x.kind === 'rect'), cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.down(new V(cx, 0.1, r.z0), { clientX: 0, clientY: 0 }); for (let i = 0; i < 200 && tc.busy(); i++) tc.simulate(1 / 15);
    tc.setTool('hose'); tc.settings.pump = 0; let tool = tc.activeTool(); tool.down(new V(cx, 0.1, r.z0 + 0.1));
    for (let k = 0; k < 100; k++) { tool.move(new V(cx + (k % 10 - 4.5) * 0.08, 0.1, r.z0 + 0.1 + ((k / 10 | 0) % 8) * 0.08)); tc.simulate(0.2); draw(); }
    tool.up(); tc.setTool('vibro'); tool = tc.activeTool(); tool.down(new V(cx, 0.1, cz));
    const counts = []; let ticks = 0;
    for (let i = 0; i < 60; i++) { tool.move(new V(cx, 0.1, cz)); const a = T.cStat; tc.simulate(1 / 60, 1 / 60); if (T.cStat && T.cStat !== a) { ticks++; counts.push(T.cStat.sent); } draw(); }
    tool.up();
    out.flow = { ticks, sent: [...new Set(counts)], active: T._tList.length, differ: Object.fromEntries(Object.keys(arrays).map((k) => [k, back(k)])) };
    // sand poured by it: the layers' materials change — sent too, the GPU's copy the same
    T.deposit(cx + 0.3, cz, 0.0004, 0.05, 0, (await import('/src/config.js')).M_SAND); T.updateMesh(); const sand = T.cStat?.sent; draw();
    out.sand = { sent: sand, differ: Object.fromEntries(Object.keys(arrays).map((k) => [k, back(k)])) };
    gl.bindBuffer = ob; gl.bufferSubData = os; gl.bufferData = od; rt.dispose();
    return out;
  });
  const zero = (d) => Object.values(d).every((v) => v === 0);
  check('the ground\'s 6 arrays found in the GPU', o.found === 'conc,extra,mat,nor,pos,soil', JSON.stringify(o.found));
  check('concrete flowing under the poker: 4 of the 6 arrays sent a step (the layers\' materials and the coats do not change), the GPU\'s copy the same as the game\'s', o.flow.ticks > 20 && o.flow.active > 100 && o.flow.sent.length === 1 && o.flow.sent[0] === 4 && zero(o.flow.differ), JSON.stringify(o.flow));
  check('sand poured on it: the materials sent too, the GPU\'s copy the same', o.sand.sent >= 5 && zero(o.sand.differ), JSON.stringify(o.sand));
  check('concrete sending: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 0w. Chromium: the concrete's fine flow in WebAssembly — bit for bit the JS loop, and faster (380) ---------------------------
if (want("0w")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, T = tc.terrain, out = { wasm: !!T._cw };
    // a 9 × 9 m slab in its boards, the hose over it for 20 s, the poker in the middle — then the flow alone, from one state twice
    const r = tc.objects.all('outline').find((x) => x.kind === 'rect'), cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.down(new V(cx, 0.1, r.z0), { clientX: 0, clientY: 0 }); for (let i = 0; i < 200 && tc.busy(); i++) tc.simulate(1 / 15);
    tc.setTool('hose'); tc.settings.pump = 0; let tool = tc.activeTool(); tool.down(new V(cx, 0.1, r.z0 + 0.1));
    for (let k = 0; k < 100; k++) { tool.move(new V(cx + (k % 10 - 4.5) * 0.08, 0.1, r.z0 + 0.1 + ((k / 10 | 0) % 8) * 0.08)); tc.simulate(0.2); }
    tool.up(); tc.setTool('vibro'); tool = tc.activeTool(); tool.down(new V(cx, 0.1, cz)); for (let i = 0; i < 10; i++) { tool.move(new V(cx, 0.1, cz)); tc.simulate(1 / 60, 1 / 60); } tool.up();
    const arrs = Object.entries(T).filter(([, v]) => ArrayBuffer.isView(v) && !(v instanceof DataView));
    const snap = () => ({ a: arrs.map(([, v]) => v.slice()), list: T._tList.slice(), sweep: T._csweep, tiles: new Set(T.meshTiles) });
    const back = (s) => { arrs.forEach(([, v], q) => v.set(s.a[q])); T._tList.length = 0; T._tList.push(...s.list); T._csweep = s.sweep; T.meshTiles = new Set(s.tiles); };
    const run = (w) => { T.useWasm = w; const t0 = performance.now(); let n = 0; for (let k = 0; k < 90 && T._tList.length; k++) { T.concStep(1 / 30); n++; } return { ms: (performance.now() - t0) / Math.max(1, n), n, tiles: T._tList.length };   };
    const hash = () => arrs.map(([k, v]) => { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return k + ':' + (h >>> 0).toString(16); }).join(' ');
    const s0 = snap();
    out.js = run(false); const hJ = hash(), lJ = T._tList.slice().sort().join(), oJ = T.overBoards; back(s0);
    out.ws = run(true); const hW = hash(), lW = T._tList.slice().sort().join(), oW = T.overBoards; back(s0);
    // (once more each way: the timings warm)
    out.js2 = run(false); back(s0); out.ws2 = run(true);
    out.same = hJ === hW && lJ === lW && oJ === oW; out.diff = hJ.split(' ').filter((x, q) => x !== hW.split(' ')[q]).map((x) => x.split(':')[0]);
    out.active = s0.list.length;
    return out;
  });
  check('the concrete\'s fine flow in WebAssembly: 90 steps of a 9 × 9 m slab flowing under the poker, from one state — every array, the active tiles the same bit for bit as the JS loop', o.wasm && o.active > 50 && o.js.n > 20 && o.same, JSON.stringify(o));
  check('…and faster than the JS loop', o.ws2.ms < o.js2.ms, JSON.stringify({ js: o.js2, wasm: o.ws2 }));
  check('concrete flow in WebAssembly: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2fp. Chromium: formwork by a dug pit's outline (the owner, 2026-12-06: «опалубка встаёт в котлован, а должна вставать по краю грунта
// сверху») — on the crest: on the bank, its top the slab's thickness over it; an outline well inside the pit: down on the floor, as before
if (want("2fp")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, S = 1 / 1000 / 10.4651, MM = (v) => v * S, PJ = await import('/src/tools/pitJob.js'), out = {}, MAT_S = (await import('/src/config.js')).MAT.stake.s;
    for (const r of tc.objects.all().filter((q) => ['outline', 'form', 'unit', 'belt'].includes(q.type))) tc.objects.remove(r.id);
    await (await import('/src/world/physics.js')).loadPhysics();
    const pit = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500), z0: MM(-1000), x1: MM(1500), z1: MM(1000), depth: 400 / 10.4651 });   // (depth: model mm — 0,4 m)
    const g0 = tc.terrain.heightAt(MM(-2500), 0);
    PJ.digPit(tc, pit);
    for (let i = 0; i < 900 && (tc.physJob || i < 30); i++) tc.simulate(1 / 30);
    const floor = tc.terrain.heightAt(0, 0);
    const form = (o2) => { tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.formAround(o2); for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30); return tc.objects.all('form').filter((f) => f.outlineId === o2.id); };
    const mm = (v) => Math.round(v / S);
    // on the crest (the pit's own outline)
    // (the owner, 2026-12-08: the boards flicker from every side — two boards in one place draw their faces in turns): no two boards of the view
    // overlap (boxes, 0,05 mm), and every corner of every course is closed by exactly one board
    const clash = () => { const B = tc.formView.boards, M4 = new tc.camera.matrix.constructor(), P = new tc.camera.position.constructor(), Q = new tc.camera.quaternion.constructor(), SC = new tc.camera.position.constructor(), bx = [];
      tc.formView.update();
      for (let k = 0; k < B.count; k++) { B.getMatrixAt(k, M4); M4.decompose(P, Q, SC); const ux = new tc.camera.position.constructor(1, 0, 0).applyQuaternion(Q), uz = new tc.camera.position.constructor(0, 0, 1).applyQuaternion(Q); bx.push({ c: [P.x, P.z], y: [P.y - SC.y / 2, P.y + SC.y / 2], ax: [[ux.x, ux.z], [uz.x, uz.z]], h: [SC.x / 2, SC.z / 2], tilt: Math.abs(ux.y) }); }
      const proj = (b, d) => Math.abs(b.ax[0][0] * d[0] + b.ax[0][1] * d[1]) * b.h[0] + Math.abs(b.ax[1][0] * d[0] + b.ax[1][1] * d[1]) * b.h[1];
      let pairs = 0, max = 0, tilt = 0; const eps = MM(0.05);
      for (const b of bx) tilt = Math.max(tilt, b.tilt);
      for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) { const A1 = bx[i], B1 = bx[j], oy = Math.min(A1.y[1], B1.y[1]) - Math.max(A1.y[0], B1.y[0]); if (oy <= eps) continue;
        let dep = oy; const d = [B1.c[0] - A1.c[0], B1.c[1] - A1.c[1]];
        for (const ax of [...A1.ax, ...B1.ax]) { const o2 = proj(A1, ax) + proj(B1, ax) - Math.abs(d[0] * ax[0] + d[1] * ax[1]); dep = Math.min(dep, o2); }
        if (dep > eps) { pairs++; max = Math.max(max, dep); } }
      const inBox = (b, x, y, z) => { if (y < b.y[0] || y > b.y[1]) return false; const d = [x - b.c[0], z - b.c[1]]; return Math.abs(d[0] * b.ax[0][0] + d[1] * b.ax[0][1]) <= b.h[0] && Math.abs(d[0] * b.ax[1][0] + d[1] * b.ax[1][1]) <= b.h[1]; };
      const runs = tc.objects.all('form'), T = bx.length ? Math.min(...bx.map((b) => b.h[1] * 2)) : 0, corners = [];
      for (const r of runs) for (const o2 of runs) { if (o2 === r || !(Math.abs(r.b[0] - o2.a[0]) < 1e-4 && Math.abs(r.b[1] - o2.a[1]) < 1e-4)) continue;
        const sd = r.inside ? -1 : 1, cx = r.b[0] + sd * (r.n[0] + o2.n[0]) * T / 2, cz = r.b[1] + sd * (r.n[1] + o2.n[1]) * T / 2;
        for (let y = r.y0 + MM(40); y < r.y1 - MM(20); y += MM(150)) corners.push(bx.filter((b) => inBox(b, cx, y, cz)).length); }
      return { boards: bx.length, pairs, maxMm: +(max / S).toFixed(2), tiltDeg: +(Math.asin(Math.min(1, tilt)) * 180 / Math.PI).toFixed(3), corners: corners.length, notOne: corners.filter((n) => n !== 1).length }; };
    // on the crest: the pit's outline moved out to where its batter meets the ground (the owner moved his setting-out «по верхней границе»)
    let cr = 0; for (let d = 0; d < MM(1500); d += MM(10)) if (tc.terrain.heightAt(MM(-1500) - d, 0) >= g0 - MM(10)) { cr = d + MM(20); break; }
    const crest = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500) - cr, z0: MM(-1000) - cr, x1: MM(1500) + cr, z1: MM(1000) + cr, depth: 0 });
    out.crestMm = Math.round(cr / S);
    const A = form(tc.objects.get(crest.id));
    out.clashCrest = clash();
    out.crest = { n: A.length, y0: A.map((r) => mm(r.y0 - g0)), y1: A.map((r) => mm(r.y1 - g0)), inside: A.filter((r) => r.inside).length, floor: mm(floor - g0), slab: tc.settings.slab };
    // (the owner, 2026-12-08: «между землёй котлована и опалубкой бетон не просочится?») — poured in 25 lifts to 20 mm under the boards' top: none of it
    // outside the boards (nothing under them, nothing at the corners)
    const leak = () => { const t = tc.terrain, F2 = tc.objects.all('form'), top = Math.min(...F2.map((r) => r.y1)); tc.formView.update(); t._outside = null; t._enc = null; const enc = t._enclosed(), cells = [];
      let need = 0; for (let i = 0; i < t.conc.length; i++) if (enc[i] && !t.wall[i]) { need += Math.max(0, top - MM(20) - t.hAt(i)); cells.push(i); }
      for (let pass = 0; pass < 25; pass++) { const per = need / 25 / cells.length; for (const i of cells) t._concAdd(i, per, 0, 0); t._concTouch(0, 0, t.rx, t.rz); for (let k = 0; k < 40 && t.cActive; k++) t.concStep(1 / 30, 2); }
      for (let k = 0; k < 900 && t.cActive; k++) t.concStep(1 / 30, 2);
      let inV = 0, outV = 0, outC = 0; for (let i = 0; i < t.conc.length; i++) { if (t.conc[i] <= 1e-6) continue; if (enc[i]) inV += t.conc[i]; else { outV += t.conc[i]; outC++; } }
      const L = (v) => +(v * t.cellArea * 10.4651 ** 3 * 1000).toFixed(2); for (const i of cells) t.conc[i] = 0; for (let i = 0; i < t.conc.length; i++) if (!enc[i]) t.conc[i] = 0; t._concTouch(0, 0, t.rx, t.rz); t.cActive = null;
      return { inL: L(inV), outL: L(outV), outCells: outC }; };
    out.leakCrest = leak();
    for (const r of A) tc.objects.remove(r.id); tc.objects.remove(crest.id);
    // well inside it (300 in from its walls): on the floor, as before
    const inn = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1200), z0: MM(-700), x1: MM(1200), z1: MM(700), depth: 400 / 10.4651 });
    const B = form(inn);
    out.inner = { n: B.length, y0: B.map((r) => mm(r.y0 - g0)), y1: B.map((r) => mm(r.y1 - g0)) };
    out.clashInner = clash();
    out.leakFloor = leak();
    // a pit's own formwork cut to its line (inside: true)
    for (const r of B) tc.objects.remove(r.id);
    const ins = [[[MM(-1200), MM(-700)], [MM(-1200), MM(700)], [-1, 0]], [[MM(-1200), MM(700)], [MM(1200), MM(700)], [0, 1]], [[MM(1200), MM(700)], [MM(1200), MM(-700)], [1, 0]], [[MM(1200), MM(-700)], [MM(-1200), MM(-700)], [0, -1]]]
      .map(([a2, b2, n]) => tc.objects.add({ type: 'form', a: a2, b: b2, n, y0: floor, y1: floor + MM(350), inside: true, outlineId: inn.id, seed: 7 }));
    out.clashIn = clash();
    // (the realist, 386) lines 0–300 mm inside the pit's wall and 50 / 150 mm outside it: on the bank only with the ground under the board (both
    // faces, every 0,1 m) within 15 mm of its bottom on ≥ 80 % of it, else down on the floor ± 40 mm; no stake's point in the air of the pit
    for (const r of tc.objects.all('form')) tc.objects.remove(r.id);
    const FW = await import('/src/world/formwork.js'), t = tc.terrain, T = 0.025 / 10.4651;
    const under = (r) => { let n = 0, ok = 0; const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]); for (let s2 = MM(50); s2 < L - MM(50); s2 += MM(100)) { n++; let lo = Infinity; for (const d of [T * 0.5, T - MM(2)]) { const sd = r.inside ? -1 : 1, x = r.a[0] + (r.b[0] - r.a[0]) * s2 / L + r.n[0] * d * sd, z = r.a[1] + (r.b[1] - r.a[1]) * s2 / L + r.n[1] * d * sd; lo = Math.min(lo, t.heightAt(x, z)); } if (lo >= r.y0 - MM(15)) ok++; } return ok / Math.max(1, n); };
    out.lines = [];
    for (const off of [0, 30, 60, 100, 140, 300, -50, -150]) {
      const o2 = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500 + off), z0: MM(-1000 + off), x1: MM(1500 - off), z1: MM(1000 - off), depth: 400 / 10.4651 });
      const F = form(o2), runs = tc.objects.all('form');
      let air = 0, stakes = 0;
      for (const r of F) for (const pc of FW.runPieces(r, t, runs)) if (pc.k === 'stake' && !pc.peg) { stakes++; const dn = r.n, x = pc.p.x - dn[0] * (MAT_S / 2 + MM(30)), z = pc.p.z - dn[1] * (MAT_S / 2 + MM(30)); if (t.heightAt(x, z) < pc.p.y + MM(20)) air++; }
      out.lines.push({ off, bank: F.map((r) => +under(r).toFixed(2)), y0: F.map((r) => mm(r.y0 - floor)), ins: F.map((r) => (r.inside ? 1 : 0)), dir: F.map((r) => r.n.join(",")), mixed: F.some((r) => r.inside) && F.some((r) => !r.inside), air, stakes });
      tc.undo(); tc.objects.remove(o2.id);   // (undone: the soil packed under the boards back where it was taken)
    }
    // a rectangle on a 10 % slope (0,4 m over 4 m): no two boards in one place, each corner of each course closed by one board; boards ≤ 6 m,
    // the joints of courses next to each other ≥ 1 m apart, a stake ≤ 0,1 m from each joint; the end stakes 100–150 mm from the corners; a peg
    // at each brace's heel
    { const S2 = MM(4000); for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (Math.abs(x - MM(3000)) < S2 && Math.abs(z) < S2) { const i = iz * t.nx + ix; t.nat[i] = g0 + (x - MM(3000)) * 0.1; t.orig[i] = t.nat[i]; t.loose[i] = 0; } } t.markAll?.(); t.active = null;
      const ol = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(1000), z0: MM(-1500), x1: MM(8500), z1: MM(1500), depth: 0 });
      const F = form(ol), runs = tc.objects.all('form'); out.slope = clash();
      let maxLen = 0, jointGap = Infinity, jointStake = 0, joints = 0, endSt = [], pegs = 0, braces = 0;
      for (const r of F) { const P = FW.runPieces(r, t, runs), L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), ux = (r.b[0] - r.a[0]) / L, uz = (r.b[1] - r.a[1]) / L, along = (v) => (v.x - r.a[0]) * ux + (v.z - r.a[1]) * uz;
        const bs = P.filter((q) => q.k === 'board'), st = P.filter((q) => q.k === 'stake' && !q.peg), byY = new Map();
        for (const b2 of bs) { maxLen = Math.max(maxLen, b2.s.x / S); const key = Math.round(b2.p.y / MM(10)); (byY.get(key) || byY.set(key, []).get(key)).push(b2); }
        const ys = [...byY.keys()].sort((p, q) => p - q), jAt = (k) => (byY.get(k) || []).map((b2) => along(b2.p) + b2.s.x / 2).sort((p, q) => p - q).slice(0, -1);
        for (let q = 0; q < ys.length; q++) { const J = jAt(ys[q]); for (const j of J) { joints++; if (st.some((s3) => Math.abs(along(s3.p) - j) <= MM(100))) jointStake++; if (q > 0) for (const j2 of jAt(ys[q - 1])) jointGap = Math.min(jointGap, Math.abs(j - j2) / S); } }
        const sa = st.map((s3) => along(s3.p)).sort((p, q) => p - q); if (sa.length) endSt.push(Math.round(sa[0] / S), Math.round((L - sa.at(-1)) / S));
        braces += P.filter((q) => q.k === 'brace' && !q.block).length; pegs += P.filter((q) => q.peg).length; }
      out.slopeRuns = { maxLen: Math.round(maxLen), joints, jointStake, jointGap: Math.round(jointGap), endSt, braces, pegs };
      for (const r of F) tc.objects.remove(r.id); tc.objects.remove(ol.id); }
    return out;
  });
  const c = o.crest, i = o.inner;
  check('a dug pit, the formwork by its outline moved out to the crest of the batter: the boards on the bank (bottom at the ground ± 30 mm, not down in the pit), outside, the top the slab\'s thickness over the ground', c.n === 4 && c.y0.every((v) => Math.abs(v) <= 30) && !c.inside && c.y1.every((v) => Math.abs(v - c.slab) <= 35), JSON.stringify(o));
  check('…an outline well inside the pit: down on its floor as before', i.n === 4 && i.y0.every((v) => Math.abs(v - c.floor) <= 40), JSON.stringify(o));
  for (const [k, v] of [['crest', o.clashCrest], ['floor', o.clashInner], ['cut to a pit\'s line', o.clashIn]]) check(`formwork boards (${k}): no two in one place (overlap ≤ 0,05 mm), upright, every corner of every course closed by exactly one board (the owner: the boards flicker)`, v.boards >= 8 && v.pairs === 0 && v.tiltDeg < 0.01 && v.corners >= 4 && v.notOne === 0, JSON.stringify(v));
  for (const [k, v] of [['on the crest', o.leakCrest], ['down in the pit', o.leakFloor]]) check(`formwork ${k}: concrete poured in lifts to 20 mm under the top — none of it outside the boards (the owner: «не просочится?»)`, v.inL > 100 && v.outL === 0 && v.outCells === 0, JSON.stringify(v));
  check('every setting-out: all its sides on one side of its line (on the bank or down against the wall) — no corner left open between the two', o.lines.every((L2) => !L2.mixed), JSON.stringify(o.lines.map((L2) => [L2.off, L2.ins.join('')])));
  for (const L2 of o.lines) check(`a setting-out ${L2.off} mm ${L2.off >= 0 ? 'inside' : 'outside'} the pit's wall: each side on the bank only with the ground under its board within 15 mm on ≥ 80 % of it, else on the floor ± 40 mm; no stake's point in the pit's air (the realist)`, L2.bank.every((b2, k) => b2 >= 0.8 || Math.abs(L2.y0[k]) <= 40) && L2.air === 0, JSON.stringify(L2));
  check('formwork on a 10 % slope: no two boards in one place, each corner of each course closed by one board (the realist)', o.slope.pairs === 0 && o.slope.notOne === 0 && o.slope.corners >= 4, JSON.stringify(o.slope));
  { const q = o.slopeRuns; check('…boards ≤ 6 m, the joints of courses next to each other ≥ 1 m apart, a stake ≤ 0,1 m from each joint, the end stakes 100–150 mm from the corners, a peg at each brace\'s heel', q.maxLen <= 6000 && q.joints > 0 && q.jointStake === q.joints && q.jointGap >= 1000 && q.endSt.every((v) => v >= 100 && v <= 150) && q.pegs === q.braces && q.braces > 0, JSON.stringify(q)); }
  check('formwork by a pit: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2mk. Chromium: setting-out — a trench closed round, joined, continued (361) -----------------
if (want("2mk")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, M = tc.markTool, OL = await import('/src/world/outlines.js'), out = {};
    tc.setTool('mark'); M.setMode('trench');
    const R = M.reach(), tr = () => tc.objects.all('outline').filter((q) => q.kind === 'trench'), at = (x, z) => new V(x, 0.1, z);
    const tap = (x, z) => { M.down(at(x, z)); M.up(); };
    // 1. round: drag the first side, tap the corners, tap by its start (a little off)
    M.down(at(-0.6, 0.3)); M.move(at(-0.3, 0.3)); M.up(); tap(-0.3, 0.55); tap(-0.6, 0.55); tap(-0.6 + R * 0.4, 0.3 + R * 0.3);
    { const r = tr().at(-1), L = OL.polygon(r, 0); tc.outlineView.update?.(); const it = tc.outlineView.items?.get(r.id); out.ring = { strings: it ? it.lines.filter((l) => l.visible).length : -1, loopN: L.length, closed: OL.isClosed(r), pts: r.pts.length, open: !!M.trench, slits: L.slit?.size ?? 0, edges: OL.edges(r).length, inside: OL.contains(r, -0.45, 0.3), hole: OL.contains(r, -0.45, 0.42) };
      // its formwork: boards along the 8 edges, none across the ring where its loop is cut; its cage closed (L-bars at all 4 corners, no U-bars)
      const RB = await import('/src/world/rebar.js'), c = RB.cageForTrench(r, tc.terrain, tc.settings); out.ring.Ls = c.bents.filter((b) => b.kind === 'L').length; out.ring.Us = c.bents.filter((b) => b.kind === 'U').length;
      await (await import('/src/world/physics.js')).loadPhysics();
      const toasts = [], t0 = tc.ui.toast.bind(tc.ui); tc.ui.toast = (m, ...a) => { toasts.push(String(m)); return t0(m, ...a); };
      tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.formAround(r);   /* (the ring itself — other markings of the start project lie under these points) */
      for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30);
      const fs = tc.objects.all('form').filter((f) => f.outlineId === r.id);
      out.ring.forms = fs.length; tc.ui.toast = t0; out.ring.toasts = toasts.slice(-3);
      tc.setTool('mark'); M.setMode('trench'); }
    // 2. going on from an end: a new trench started at an end of an open one is that one, longer
    M.down(at(0.1, 0.3)); M.move(at(0.3, 0.3)); M.up(); M.finishTrench();
    const n0 = tr().length, id0 = tr().at(-1).id;
    M.down(at(0.3 + R * 0.3, 0.3)); M.move(at(0.3, 0.5)); M.up(); M.finishTrench();
    { const r = tc.objects.get(id0); out.cont = { same: tr().length === n0, pts: r?.pts.length, end: r ? [r.pts.at(-1)[0], r.pts.at(-1)[1]].map((x) => +x.toFixed(3)) : null }; }
    // 3. joined: a trench drawn up to the end of another one (by a tap) — one trench, the other gone; undo brings both back
    M.down(at(0.1, 0.7)); M.move(at(0.3, 0.7)); M.up(); M.finishTrench();
    const n1 = tr().length, other = tr().at(-1).id;
    M.down(at(0.1, 0.55)); M.move(at(0.0, 0.55)); M.up(); tap(0.0, 0.7); tap(0.1 + R * 0.3, 0.7 - R * 0.2);
    { const ids = tr().map((q) => q.id), r = tr().at(-1); out.join = { fewer: n1 + 1 - tr().length, gone: !ids.includes(other), open: !!M.trench, pts: r.pts.length, last: r.pts.at(-1).map((x) => +x.toFixed(3)) };
      tc.undo(); out.join.undo = tr().length === n1 && tr().some((q) => q.id === other); tc.redo(); }
    // 4. by a corner of another: the new one starts on it exactly
    M.down(at(0.3 + R * 0.2, 0.3 - R * 0.2)); M.up(); M.finishTrench();
    { const r = tc.objects.get(id0), c = r.pts[1]; M.down(at(c[0] + R * 0.3, c[1] - R * 0.3)); M.move(at(c[0] + 0.2, c[1])); M.up(); M.finishTrench();
      const h = tc.objects.get(id0), one = !!h.more?.length, l = one ? h.more.at(-1) : tr().at(-1).pts;   // (one that starts on another trench is part of it — 440)
      out.corner = { on: tr().at(-1).id !== id0 || one, one, off: Math.hypot(l[0][0] - c[0], l[0][1] - c[1]) }; out.corner.on &&= out.corner.off < 1e-9; }
    return out;
  });
  check('setting-out: a tap by the trench\'s start closes it round — one ring (its cut across not an edge: 8 edges), the trench finished', o.ring.closed && o.ring.pts === 5 && !o.ring.open && o.ring.slits === 2 && o.ring.edges === 8 && o.ring.inside && !o.ring.hole && o.ring.Ls === 16 && o.ring.Us === 0 && o.ring.forms === 8 && o.ring.strings === o.ring.loopN - 2, JSON.stringify(o.ring));
  check('setting-out: a trench started at an end of another goes on with it (one trench, longer)', o.cont.same && o.cont.pts === 3 && Math.abs(o.cont.end[1] - 0.5) < 0.002, JSON.stringify(o.cont));
  check('setting-out: drawn up to another trench\'s end — the two are one, the other gone; undo brings it back', o.join.fewer === 1 && o.join.gone && !o.join.open && o.join.pts === 5 && Math.abs(o.join.last[0] - 0.3) < 1e-3 && o.join.undo, JSON.stringify(o.join));
  check('setting-out: a trench started by a corner of another starts on it, one foundation with it', o.corner.on && o.corner.one, JSON.stringify(o.corner));
  check('setting-out: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2mc. Chromium: a machine stops at formwork, rebar, a column (362) ---------------------------
if (want("2mc")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, M = 1 / SC, t = tc.terrain, mt = tc.machineTool, RB = await import('/src/world/rebar.js'), out = {}, V = tc.camera.position.constructor;
    const frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30, 1 / 30); };
    for (const r of tc.objects.all().filter((q) => ['form', 'cage', 'column', 'siteprop', 'unit', 'wall', 'bar'].includes(q.type))) tc.objects.remove(r.id);
    const sounds = []; const p0 = tc.sfx.play.bind(tc.sfx); tc.sfx.play = (n, ...a) => { sounds.push(n); return p0(n, ...a); };
    const st = { ...tc.settings, rebarD: 12, rebarStep: 200, cover: 40, slab: 250 };
    tc.setTool('machine'); mt.enter('loader');
    for (let i = 0; i < 400 && !mt.loader?.loaded; i++) await new Promise((r) => setTimeout(r, 50));
    const L = mt.loader, LD = mt._loaderDims();
    out.LD = LD && { a0: +LD.a0.toFixed(2), a1: +LD.a1.toFixed(2), hb: +LD.hb.toFixed(2), bucketA: +LD.bucketA.toFixed(2) };
    // the loader driven 10 m towards a thing whose near face is at x = `face` (m): the gap left (mm), the nod, the knocks
    const drive = (make, face, front0 = null) => {
      L.place(t, -4 * M, 0, 0); frames(2);
      const g = t.heightAt(1 * M, 0), rec = make ? tc.objects.add(make(g)) : null; frames(1);
      const x0 = L.x, n0 = sounds.length; let nod = 0; mt.joystick('l', 0, -1);
      for (let i = 0; i < 150; i++) { tc.simulate(1 / 30, 1 / 30); if (mt._bump?.M === L) nod = Math.max(nod, Math.abs(mt._bump.ang || 0)); }
      mt.joystick('l', 0, 0); for (let i = 0; i < 15; i++) { tc.simulate(1 / 30, 1 / 30); if (mt._bump?.M === L) nod = Math.max(nod, Math.abs(mt._bump.ang || 0)); }
      const knocks = sounds.slice(n0).filter((n) => ['plank', 'thud', 'metal_hit'].includes(n)).length;
      const D = mt._loaderDims(), front = front0 === 'bucket' ? D.bucketA : front0 ?? D.a1;   // (its reach in the pose it ended in)
      const res = { moved: +((L.x - x0) * SC).toFixed(2), gapMm: face != null ? Math.round((face - (L.x * SC + front)) * 1000) : null, nodDeg: +(nod * 180 / Math.PI).toFixed(2), knocks, settled: !mt._bump };
      if (rec) tc.objects.remove(rec.id);
      return res;
    };
    out.free = drive(null, null);
    out.form = drive((g) => ({ type: 'form', a: [1 * M, -2 * M], b: [1 * M, 2 * M], n: [-1, 0], y0: g, y1: g + 0.3 * M }), 1 - 0.0125);
    out.column = drive((g) => ({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: 1.15 * M, z: 0.3 * M, y0: g, h: 2.5 * M, dep: 0, stage: 0, cage: true, fill: 0 }), 1.0);
    out.bar = drive((g) => ({ type: 'bar', a: [1 * M, g + 0.5 * M, -2 * M], b: [1 * M, g + 0.5 * M, 2 * M], d: 0.012 * M }), 1 - 0.006);
    // (a low cage: the lifted bucket over it, the body up to it — its front metre is the bucket)
    out.cage = drive(() => RB.cageForRect({ id: 777, kind: 'rect', x0: 1 * M, x1: 3 * M, z0: -1.5 * M, z1: 1.5 * M, depth: 0 }, t, st), 1 + 0.04 + 0.006 - 0.011, 'bucket');   /* (its U-bars: the cage 40 mm in from the outline, Ø12 + 5 mm) */
    out.buried = drive((g) => { const c = RB.cageForRect({ id: 778, kind: 'rect', x0: 1 * M, x1: 3 * M, z0: -1.5 * M, z1: 1.5 * M, depth: 0 }, t, st); c.bars = c.bars.map((b) => [b[0], g - 0.3 * M, b[2], b[3], g - 0.3 * M, b[5], b[6]]); c.chairs = []; c.frogs = []; c.ubars = []; c.ties = []; return c; }, null);
    // (the owner, 2026-12-04: «не может проехать даже один ряд, останавливается сильно заранее и ковшом, и колёсами; ковш опускается сквозь
    // них»): a row of cinder blocks lying on the ground across its way, 390 × 190 × 188 — the bucket on the ground comes up to it
    const row = (g, x) => [-0.8, -0.4, 0, 0.4, 0.8].map((z) => ({ type: 'unit', kind: 'block', free: true, p: [x * M, g + 0.094 * M, z * M], s: [0.39 * M, 0.188 * M, 0.19 * M], q: [0, Math.SQRT1_2, 0, Math.SQRT1_2], bedT: 0.01 * M, t: -1e6 }));   // (on mortar that has set: they hold — 380)
    { L.place(t, -4 * M, 0, 0); frames(2); mt.joystick('r', 0, 1); frames(90); mt.joystick('r', 0, 0); frames(10);   /* (the bucket down on the ground first, as in the owner's picture) */
      const g = t.heightAt(1 * M, 0), recs = row(g, 1 + 0.095).map((q) => tc.objects.add(q)); frames(1); const x0 = L.x, by = L.lowWorld(new V()).y - g;
      mt.joystick('l', 0, -1); frames(150); mt.joystick('l', 0, 0); frames(5);
      out.blocks = { moved: +((L.x - x0) * SC).toFixed(2), gapMm: Math.round((1 - (L.x * SC + LD.a1)) * 1000), bucketMm: Math.round(by * SC * 1000) }; for (const q of recs) tc.objects.remove(q.id); }
    // backing into it: its back end (the rear wheels' tyres) up to it
    { L.place(t, 4 * M, 0, 0); frames(2); const g = t.heightAt(1 * M, 0), recs = row(g, 1 - 0.095).map((q) => tc.objects.add(q)); frames(1); const x0 = L.x;
      mt.joystick('l', 0, 1); frames(150); mt.joystick('l', 0, 0); frames(5);
      out.blocksBack = { moved: +((L.x - x0) * SC).toFixed(2), gapMm: Math.round(((L.x * SC + LD.a0) - 1) * 1000) }; for (const q of recs) tc.objects.remove(q.id); }
    // the bucket lowered onto the row: it rests on the blocks' tops, nothing of it goes into them
    { L.place(t, (1.0 - 1.27) * M, 0, 0); frames(2); const g = t.heightAt(1 * M, 0), recs = row(g, 1.0).map((q) => tc.objects.add(q)); frames(1);
      mt.joystick('r', 0, -1); frames(30); mt.joystick('r', 0, 1); frames(90); mt.joystick('r', 0, 0); frames(10);
      L.root.updateMatrixWorld(true);
      const T3 = await import('three'), v = new T3.Vector3(), bk = []; L.bucketP.traverse((o) => { if (!o.isMesh || o === L.soil) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); bk.push(v.clone()); } });
      const top = g + 0.188 * M; let into = 0; for (const p of bk) if (Math.abs(p.x - 1.0 * M) < 0.09 * M && Math.abs(p.z) < 0.98 * M) into = Math.max(into, top - p.y);
      out.blocksLower = { intoMm: Math.round(into * SC * 1000), lowAboveTopMm: Math.round((L.lowWorld(v).y - top) * SC * 1000), lift: +(L.lift || 0).toFixed(3) }; for (const q of recs) tc.objects.remove(q.id); }
    // (the realist on 379, one pack): a single block and a half block met at 0 / 30 / 45 / 60°, the bucket in three poses, a row under
    // the bucket's very cheek, curling and tipping at a row — nothing of the loader in a block, stopped ≤ 30 mm short
    { const T3 = await import('three'), vv = new T3.Vector3();
      // (the bucket's own box at its pose now (its 8 corners from the model, low-poly faces have no vertices mid-edge) and the body's
      // outline, in plan, against each block's box: the separation along the best axis — > 0 a gap, < 0 into it, mm)
      const meet = (boxes) => {
        const D = mt._loaderDims(), fx = Math.cos(L.yaw), fz = -Math.sin(L.yaw); L.root.updateMatrixWorld(true);
        const cs = D.corners.map((c) => c.clone().applyMatrix4(L.bucketP.matrixWorld)), low = Math.min(...cs.map((c) => c.y));
        const rect = (a0, a1, hb) => { const ca = (a0 + a1) / 2; return { x: L.x + fx * ca * M, z: L.z + fz * ca * M, ux: fx, uz: fz, hl: (a1 - a0) / 2 * M, hw: hb * M }; };
        const parts = [{ r: rect(D.a0, D.bucketA, D.hb), y: L.y }, { r: rect(D.bucketA, D.a1, D.hbB), y: low }];
        let sep = Infinity;
        for (const b of boxes) for (const { r, y } of parts) {
          if (y > b.top) continue;
          let s1 = -Infinity; const dx = b.x - r.x, dz = b.z - r.z;
          for (const [ax, az] of [[r.ux, r.uz], [-r.uz, r.ux], [b.ux, b.uz], [-b.uz, b.ux]]) {
            const ra = r.hl * Math.abs(r.ux * ax + r.uz * az) + r.hw * Math.abs(-r.uz * ax + r.ux * az), rb = b.hl * Math.abs(b.ux * ax + b.uz * az) + b.hw * Math.abs(-b.uz * ax + b.ux * az);
            s1 = Math.max(s1, Math.abs(dx * ax + dz * az) - ra - rb); }
          sep = Math.min(sep, s1); }
        const mm = Math.round(sep * SC * 1000); return { into: Math.max(0, -mm), gap: Math.max(0, mm) }; };
      const FB = await import('/src/tools/freeBrick.js'), boxesOf = (recs) => recs.map((r) => FB.boxOf(r));
      const lower = () => { mt.joystick('r', 0, 1); frames(90); mt.joystick('r', 0, 0); frames(10); };
      out.angled = [];
      for (const [deg, len] of [[0, 390], [30, 390], [45, 390], [60, 190], [45, 190]]) {
        const a = deg * Math.PI / 180, bx = 1, bz = 0, d = 3.2; L.place(t, (bx - Math.cos(a) * d) * M, (bz + Math.sin(a) * d) * M, a); frames(2); lower();
        const g = t.heightAt(bx * M, bz * M), rec = tc.objects.add({ type: 'unit', kind: 'block', free: true, p: [bx * M, g + 0.094 * M, bz * M], s: [len / 1000 * M, 0.188 * M, 0.19 * M], q: [0, 0, 0, 1], bedT: 0.01 * M, t: -1e6 }); frames(1);
        mt.joystick('l', 0, -1); frames(120); mt.joystick('l', 0, 0); frames(5);
        out.angled.push({ deg, len, ...meet(boxesOf([rec])), ex: +(L.edgeWorld(vv).x * SC).toFixed(3), lx: +(L.x * SC).toFixed(3), low: Math.round((L.lowWorld(vv).y - g) * SC * 1000), lift: +(L.lift || 0).toFixed(3), arm: +L.arm.toFixed(2) }); tc.objects.remove(rec.id); }
      out.poses = [];
      for (const tilt of [-0.5, 0, 0.6]) {
        L.place(t, -4 * M, 0, 0); frames(2); lower(); L.tiltGoal = tilt; L.tilt = tilt; frames(15); lower();
        const g = t.heightAt(1 * M, 0), recs = row(g, 1 + 0.095).map((q) => tc.objects.add(q)); frames(1);
        mt.joystick('l', 0, -1); frames(150); mt.joystick('l', 0, 0); frames(5);
        out.poses.push({ tilt, ...meet(boxesOf(recs)) });
        // (at the row: the bucket curled back and tipped forward all the way)
        if (tilt === 0) { mt.joystick('r', 1, 0); frames(45); const c1 = meet(boxesOf(recs)); mt.joystick('r', -1, 0); frames(60); const c2 = meet(boxesOf(recs)); mt.joystick('r', 0, 0); frames(5); out.curl = { a: c1.into, b: c2.into, lift: +(L.lift || 0).toFixed(3) }; }
        for (const q of recs) tc.objects.remove(q.id); }
      // (a row under the bucket's very cheek, 0–40 mm in from it: lowered onto it, the cheek on top)
      out.cheek = [];
      for (const off of [0, 20, 40]) {
        L.place(t, (1.0 - 1.27) * M, 0, 0); frames(2); mt.joystick('r', 0, -1); frames(30); mt.joystick('r', 0, 0); frames(3);
        const g = t.heightAt(1 * M, 0), hw = L.bucketW / 2 * SC, z = hw - off / 1000 - 0.195, rec = tc.objects.add({ type: 'unit', kind: 'block', free: true, p: [1.0 * M, g + 0.094 * M, z * M], s: [0.19 * M, 0.188 * M, 0.39 * M], q: [0, 0, 0, 1], bedT: 0.01 * M, t: -1e6 }); frames(1);
        mt.joystick('r', 0, 1); frames(70); mt.joystick('r', 0, 0); frames(5);
        out.cheek.push({ off, ...meet(boxesOf([rec])) }); tc.objects.remove(rec.id); }
      out.liftOnRow = out.blocksLower?.lift; }
    { const c = tc.objects.add(RB.cageForRect({ id: 779, kind: 'rect', x0: 1 * M, x1: 3 * M, z0: -1.5 * M, z1: 1.5 * M, depth: 0 }, t, st)); frames(1);
      const b = c.bars[Math.floor(c.bars.length / 2)]; out.bucketIn = +(mt._inObst(new V((b[0] + b[3]) / 2, b[1] + 0.002 * M, (b[2] + b[5]) / 2)) * SC).toFixed(3); tc.objects.remove(c.id); }
    mt.exit?.(); frames(2);
    // the truck backing onto a board: its back end up to it
    mt.enter('truck'); for (let i = 0; i < 200 && !(mt.driving && mt.drv === 'truck'); i++) await new Promise((r) => setTimeout(r, 50));
    { const T = mt.truck; L.place(t, -12 * M, 6 * M, 0); T.place(t, 5 * M, 0, 0); frames(2); const g = t.heightAt(1 * M, 0), f = tc.objects.add({ type: 'form', a: [1 * M, -2 * M], b: [1 * M, 2 * M], n: [1, 0], y0: g, y1: g + 0.3 * M }); frames(1);
      mt.joystick('l', 0, 1); frames(150); mt.joystick('l', 0, 0); frames(3);
      out.truck = { gapMm: Math.round(((T.x * SC - 2.35) - (1 + 0.0125)) * 1000) }; tc.objects.remove(f.id); mt.exit?.(); frames(2); }
    // the excavator: on its tracks onto a board; its house slewed round into a column — its tail stops at it
    mt.enter('excavator'); for (let i = 0; i < 200 && !(mt.driving && mt.drv === 'excavator'); i++) await new Promise((r) => setTimeout(r, 50));
    { const E = mt.exc, T = mt.truck; T.place(t, 12 * M, 8 * M, 0); E.place(t, -4 * M, -6 * M, 0); frames(2);
      const x1 = E.track.x1 * SC, g = t.heightAt(1 * M, -6 * M), f = tc.objects.add({ type: 'form', a: [1 * M, -8 * M], b: [1 * M, -4 * M], n: [-1, 0], y0: g, y1: g + 0.3 * M }); frames(1);
      mt.setExcMode('drive'); mt.joystick('l', 0, -1); frames(200); mt.joystick('l', 0, 0); frames(3);
      out.tracks = { gapMm: Math.round(((1 - 0.0125) - (E.x * SC + x1)) * 1000), moved: +((E.x * SC) + 4).toFixed(2) }; tc.objects.remove(f.id); frames(1);
      E.place(t, -4 * M, -6 * M, 0); mt.setExcMode('dig'); frames(2);
      mt._tailHit(E, E.swing); const T2 = mt._tail; E.root.updateMatrixWorld(true);
      const pb = E.house.localToWorld(T2.axX ? new V(T2.back, T2.y0, (T2.w0 + T2.w1) / 2) : new V((T2.w0 + T2.w1) / 2, T2.y0, T2.back)), rx = pb.x - E.x, rz = pb.z - E.z, back = Math.hypot(rx, rz) * SC;
      // a column on the tail's way round (the house swung −60° from here), 0,2 m inside its reach
      const D = -Math.PI / 3, k = (back - 0.2) / back, cx = E.x + (rx * Math.cos(D) + rz * Math.sin(D)) * k, cz = E.z + (-rx * Math.sin(D) + rz * Math.cos(D)) * k;
      const c = tc.objects.add({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: cx, z: cz, y0: t.heightAt(cx, cz), h: 3 * M, dep: 0, stage: 0, cage: true, fill: 0 }); frames(1);
      const s0 = E.swing; mt.joystick('l', 1, 0); frames(240); mt.joystick('l', -0, 0); frames(5);
      out.tail = { turned: +((E.swing - s0) * 180 / Math.PI).toFixed(1), clear: !mt._tailHit(E, E.swing), back: +back.toFixed(2) };
      mt.joystick('l', -1, 0); frames(30); mt.joystick('l', 0, 0); frames(3); out.tail.back2 = +((E.swing - s0) * 180 / Math.PI).toFixed(1);
      tc.objects.remove(c.id); }
    return out;
  });
  const gap = (q) => q && q.gapMm >= -3 && q.gapMm <= 30;   // (−3: the bucket's reach read again in the pose it settled in after the nod)
  check('a machine comes up to formwork, a column, a single Ø12 bar, a cage — 0–30 mm short, not through, not a stop in the air (the loader; free it drives on)', o.free.moved > 8 && gap(o.form) && gap(o.column) && gap(o.bar) && gap(o.cage), JSON.stringify({ free: o.free, form: o.form, column: o.column, bar: o.bar, cage: o.cage }));
  check('hit on the way: the body nods 0,5–1,5° and settles in ≤ 0,4 s, one knock a touch', o.form.nodDeg >= 0.5 && o.form.nodDeg <= 1.6 && o.form.settled && o.form.knocks === 1 && o.column.knocks === 1, JSON.stringify({ form: o.form, column: o.column }));
  check('the loader\'s outline from its model (bucket front ≈ 1,75 m, half width ≈ 0,84): a row of blocks on the ground — the lowered bucket up to it and backing the rear up to it, 0–30 mm short', o.LD && Math.abs(o.LD.a1 - 1.75) < 0.1 && Math.abs(o.LD.hb - 0.84) < 0.06 && gap(o.blocks) && o.blocks.bucketMm < 100 && o.blocksBack.gapMm >= 0 && o.blocksBack.gapMm <= 30, JSON.stringify({ LD: o.LD, blocks: o.blocks, back: o.blocksBack }));
  check('a single block and a half block met at 0–60°: nothing of the loader in them, stopped ≤ 30 mm short', o.angled.length === 5 && o.angled.every((q) => q.into <= 3 && q.gap <= 30), JSON.stringify(o.angled));
  check('the bucket in three poses (tipped forward, level, curled back) up to a row: nothing in it, ≤ 30 mm short; curled and tipped at the row — ≤ 3 mm in', o.poses.every((q) => q.into <= 3 && q.gap <= 30) && o.curl.a <= 3 && o.curl.b <= 3, JSON.stringify({ poses: o.poses, curl: o.curl }));
  check('a row under the bucket\'s very cheek (0–40 mm in): lowered, the cheek on it — ≤ 3 mm in', o.cheek.every((q) => q.into <= 3), JSON.stringify(o.cheek));
  check('the bucket lowered over a row of blocks: rests on their tops — nothing of it ≥ 5 mm into them', o.blocksLower.intoMm <= 5 && o.blocksLower.lowAboveTopMm > -200, JSON.stringify(o.blocksLower));
  check('the truck backing onto a board and the excavator on its tracks: up to it, 0–30 mm short', gap(o.truck) && gap(o.tracks), JSON.stringify({ truck: o.truck, tracks: o.tracks }));
  check('the excavator slewed into a column: its tail stops at it (not through), turns back free', Math.abs(o.tail.turned) < 300 && Math.abs(o.tail.turned) > 5 && o.tail.clear && Math.sign(o.tail.back2 - o.tail.turned) === -Math.sign(o.tail.turned), JSON.stringify(o.tail));
  check('a cage under the ground (concrete over it) is not in a machine\'s way; the bucket is held in a standing cage', o.buried.moved > 8 && o.bucketIn > 0, JSON.stringify({ buried: o.buried, bucketIn: o.bucketIn }));
  check('machines and things: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2. Chromium: play ------------------------------------------------------------------------
if (want("2")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('tiny-craftsman'); });
  await page.reload({ timeout: 120000 });
  await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 120000 });
  const play = await page.evaluate(async () => {
    const SC = (await import('/src/config.js')).MODEL_SCALE;   // real = model × SC
    const tc = window.__tc, V = tc.camera.position.constructor, t = tc.terrain;
    const out = { build: tc.BUILD };
    const tot0 = t.totalVolume();
    tc.setTool('shovel');
    const wait = () => { for (let i = 0; i < 400 && tc.shovelTool.state !== 'idle'; i++) tc.simulate(0.05); };
    // three passes along one strip inside the pit outline, dumping beside it
    for (let pass = 0; pass < 3; pass++) {
      let s = 0;
      while (s < 1) {
        const s0 = s;
        tc.shovelTool.down(new V(-0.25 + 0.2 * s, 0.1, -0.1));
        while (tc.shovelTool.state === 'dig' && s < 1) { s += 0.02; tc.shovelTool.move(new V(-0.25 + 0.2 * s, 0.1, -0.1)); }
        tc.shovelTool.up();
        if (tc.shovelTool.state === 'loaded') { tc.shovelTool.down(new V(0.55, 0.1, 0.55)); tc.shovelTool.up(); }
        wait();
        if (s === s0) s += 0.05;
      }
    }
    tc.particles.flush();
    for (let i = 0; i < 4000 && t.active; i++) t.relax(1);
    out.depth = t.orig[t.index(-0.15, -0.1)] - t.heightAt(-0.15, -0.1);
    out.drift = (t.totalVolume() - tot0) * 1e9;
    out.spoilDepth = t.ldep[t.index(0.55, 0.55)];
    out.scoops = tc.journal.done.length;
    const snap = t.nat.slice();
    tc.undo(); const undone = tc.journal.done.length === out.scoops - 1; tc.redo();
    let err = 0; for (let i = 0; i < snap.length; i++) err = Math.max(err, Math.abs(snap[i] - t.nat[i]));
    out.undo = undone && err < 1e-9;
    // rake the spoil heap: four strokes across it towards the camera side
    const peak = () => { let m = -1; for (let z = 0.4; z <= 0.7; z += 0.003) for (let x = 0.4; x <= 0.7; x += 0.003) m = Math.max(m, t.heightAt(x, z)); return m; };
    const h0 = peak(), v0 = t.totalVolume(), n0 = tc.journal.done.length;
    tc.setTool('rake');
    for (const x of [0.55, 0.52, 0.58, 0.55]) {
      tc.rakeTool.down(new V(x, 0.1, 0.45));
      for (let s = 0; s <= 1.0001; s += 0.05) { tc.rakeTool.move(new V(x, 0.1, 0.45 + 0.2 * s)); tc.simulate(1 / 30); }
      tc.rakeTool.up();
    }
    out.rake = { h0: (h0 - 0.1) * 1000, h1: (peak() - 0.1) * 1000, drift: (t.totalVolume() - v0) * 1e9, strokes: tc.journal.done.length - n0 };
    const rs = t.loose.slice();
    tc.undo(); tc.redo();
    let rerr = 0; for (let i = 0; i < rs.length; i++) rerr = Math.max(rerr, Math.abs(rs[i] - t.loose[i]));
    out.rake.undo = rerr < 1e-9;
    // sand and crushed stone: a delivered heap has exactly its volume (a little sand may
    // mix into old spoil where layers merge); the shovel carries
    // sand as sand; undo restores the layers exactly
    tc.ui.openGroup('materials');
    const mats = { group: tc.tool };
    tc.settings.matMode = 'deliver'; tc.settings.delivery = 5;
    const vm0 = t.totalVolume();
    tc.activeTool().down(new V(0.2, 0.1, -0.1));
    for (let i = 0; i < 600 && tc.busy(); i++) tc.simulate(1 / 30);
    mats.heap = (t.totalVolume() - vm0) / (5 / SC ** 3);
    mats.sand = t.materialVolumes()[1] / (5 / SC ** 3);
    tc.setTool('shovel');
    tc.shovelTool.down(new V(0.12, 0.1, -0.1)); for (let s = 0; s < 1 && tc.shovelTool.state === 'dig'; s += 0.04) tc.shovelTool.move(new V(0.12 + 0.12 * s, 0.1, -0.1)); tc.shovelTool.up();
    mats.loadSand = tc.shovelTool.mat === 1;
    if (tc.shovelTool.state === 'loaded') { tc.shovelTool.down(new V(-0.2, 0.1, 0.25)); tc.shovelTool.up(); }
    // (till the sand has landed and lain still: crumbs fall at the real g now — a snapshot taken with some still in the air,
    // or the heap still slumping, differed from what redo brings back: the test «blinked»)
    for (let i = 0; i < 800 && (tc.shovelTool.state !== 'idle' || tc.particles.busy || t.active || tc.busy()); i++) tc.simulate(0.05);
    mats.dumpedSand = t.topMat(t.index(-0.2, 0.25)) === 1;
    // (what the journal holds is the ground as it was when the dump was committed; the heap may creep a hair after that —
    // by how much depends on the machine's load (the settling has a time budget a frame): the layers are compared with
    // the journal's own state — brought to it by one undo / redo — not with the creep. That was the «blinking».)
    tc.undo(); tc.redo();
    const lH = t.lH.slice();
    tc.undo(); tc.undo(); tc.redo(); tc.redo();
    let le = 0, nle = 0; for (let i = 0; i < lH.length; i++) { const dv = Math.abs(lH[i] - t.lH[i]); if (dv > 1e-9) nle++; le = Math.max(le, dv); }
    mats.undo = le < 1e-9;
    // (when it fails: by how much, in how many cells, and what was still going on — it has blinked for reasons not yet pinned down)
    if (!mats.undo) mats.why = { le, cells: nle, of: lH.length, active: !!t.active, cActive: !!t.cActive, crumbs: tc.particles.items.length, busy: tc.busy(), done: tc.journal.done.length, undone: tc.journal.undone?.length };
    mats.drift = (t.totalVolume() - vm0) / (5 / SC ** 3) - 1;
    out.mats = mats;
    // setting-out, formwork, cage, ties
    const e = { clientX: 0, clientY: 0 };
    tc.setTool('mark'); tc.markTool.setMode('trench');
    tc.markTool.down(new V(0.55, 0.1, 0.1)); tc.markTool.move(new V(0.8, 0.1, 0.1)); tc.markTool.up();
    tc.markTool.down(new V(0.8, 0.1, 0.3)); tc.markTool.up(); tc.markTool.finishTrench();
    tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.down(new V(0.68, 0.09, 0.1), e);
    await (await import('/src/world/physics.js')).loadPhysics();
    for (let i = 0; i < 900 && tc.physJob; i++) tc.simulate(1 / 30);   // (the formwork going up first — one job at a time)
    tc.setTool('rebar'); tc.rebarTool.setMode('cage'); tc.rebarTool.down(new V(0.68, 0.09, 0.1), e);
    // (the strip cage goes in stirrup by stirrup, its long bars let down into them, tied as it goes: ≤ 1,5 s; on the plan; nothing at once)
    { const job = tc.physJob?.pieces ? tc.physJob : null, n0 = tc.objects.all('cage').length; let s = 0, jump = 0, last = 0;
      for (; s < 200 && tc.physJob; s++) { tc.simulate(1 / 60, 1 / 60); const L = tc.rebarView.live; if (L) { jump = Math.max(jump, (L.rods.length - last) / Math.max(1, job?.rec.bars.length)); last = L.rods.length; } }
      const r = tc.objects.all('cage').at(-1), off = job && r ? Math.max(...r.bars.flatMap((b, k) => b.slice(0, 6).map((x, i) => Math.abs(x - job.rec.bars[k][i])))) * SC * 1000 : -1;
      out.stripCage = { job: !!job, secs: +(s / 60).toFixed(2), added: tc.objects.all('cage').length - n0, tied: !!r?.tied, offMm: +off.toFixed(2), jump: +jump.toFixed(3), stirrups: job ? (job.rec.bents || []).filter((b) => b.zr).length : 0, secShare: job ? +(Math.max(...[...new Set(job.rec.grp.bars)].map((k) => job.rec.grp.bars.filter((g) => g === k).length)) / job.rec.bars.length).toFixed(3) : 1 }; }
    // concrete: formwork round the pit holds it; the pumped volume is exact; undo exact
    {
      const o = tc.objects.all('outline').find((x) => x.kind === 'rect');
      tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.down(new V((o.x0 + o.x1) / 2, 0.1, o.z0), e);
      tc.simulate(0.1);
      tc.setTool('hose'); tc.settings.pump = 0.1;
      const h = tc.activeTool(), c0 = t.concVolume();
      h.down(new V((o.x0 + o.x1) / 2, 0.1, (o.z0 + o.z1) / 2)); tc.simulate(3); h.up();
      for (let i = 0; i < 300 && tc.busy(); i++) tc.simulate(1 / 15);
      let leak = 0, all = 0;
      for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const c = t.conc[iz * t.nx + ix]; if (!c) continue; all += c; const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (x < o.x0 - 0.02 || x > o.x1 + 0.02 || z < o.z0 - 0.02 || z > o.z1 + 0.02) leak += c; }
      const cs = t.conc.slice();
      tc.undo(); const gone = t.concVolume() < 1e-12; tc.redo();
      let ce = 0; for (let i = 0; i < cs.length; i++) ce = Math.max(ce, Math.abs(cs[i] - t.conc[i]));
      out.conc = { vol: (t.concVolume() - c0) / h.poured, leak: leak / all, undo: gone && ce < 1e-9, m3: +(h.poured * SC ** 3).toFixed(3) };
    }
    // sand poured onto concrete lies on it (the concrete does not rise); undo exact
    {
      const o = tc.objects.all('outline').find((x) => x.kind === 'rect');
      const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, i = t.index(cx, cz);
      const c0 = t.conc.slice(), v0 = t.totalVolume();
      tc.journal.act('test-sand', {}, tc.clock, () => { t.deposit(cx, cz, 2e-5, 0.01, 0, 1); for (let k = 0; k < 4000 && t.active; k++) t.relax(1); });
      let dc = 0; for (let k = 0; k < c0.length; k++) dc = Math.max(dc, Math.abs(c0[k] - t.conc[k]));
      const onTop = t.top[i] > 0 && t.topM[i] === 1, vol = Math.abs(t.totalVolume() - v0 - 2e-5) / 2e-5;
      tc.undo(); const back = t.top.every((x) => x === 0);
      out.sandOnConc = { onTop, concMoved: dc, vol, back };
    }
    // backfill: the plate compactor settles loose soil (and only loose); undo exact
    {
      const x = 0.55, z = -0.3;
      tc.journal.act('test-soil', {}, tc.clock, () => { t.deposit(x, z, 4e-5, 0.03, 0, 0); for (let k = 0; k < 6000 && t.active; k++) t.relax(1); });
      const l0 = t.loose[t.index(x, z)], n0 = t.nat[t.index(x, z)];
      tc.setTool('plate'); const pl = tc.activeTool();
      pl.down(new V(x - 0.06, 0.1, z)); for (let s = 0; s <= 1; s += 0.05) { pl.move(new V(x - 0.06 + 0.12 * s, 0.1, z)); tc.simulate(1 / 30); } pl.up();
      for (let i = 0; i < 100 && tc.busy(); i++) tc.simulate(1 / 15);
      const l1 = t.loose[t.index(x, z)], c1 = t.comp[t.index(x, z)];
      tc.undo(); const back = t.loose[t.index(x, z)] === l0 && t.comp[t.index(x, z)] === 0;
      tc.redo();
      out.plate = { settledMm: +((l0 - l1) * SC * 1000).toFixed(1), comp: +c1.toFixed(2), nativeKept: t.nat[t.index(x, z)] === n0, back };
    }
    // walls: a line, mortar on the first course, a block laid (physics + mallet) at its place, undo
    {
      const W = await import('/src/world/walls.js');
      tc.setTool('wall'); const wt = tc.wallTool; tc.settings.wallKind = 'block'; tc.settings.wallHeight = 1000;
      wt.setMode('line'); wt.down(new V(-0.5, 0.1, -0.6), e); wt.move(new V(-0.2, 0.1, -0.6)); wt.up();
      const w = tc.objects.all('wall').at(-1);
      // carry a block from the pallet: let go off the plot → back on the pallet; at the wall → laid
      wt.setMode('lay');
      const pal = () => new V(w.pallet[0], 0.1, w.pallet[1]);
      wt.down(pal(), e); wt.move(new V(1.9, 0.1, 0), e); wt.up();
      const refused = !tc.objects.all('unit').length;
      wt.down(pal(), e); wt.move(new V(-0.45, 0.1, -0.6), e); wt.up();
      for (let i = 0; i < 400 && (tc.physJob || tc.physLoading); i++) { if (tc.physLoading) await new Promise((r) => setTimeout(r, 50)); else tc.simulate(1 / 30); }
      const u = tc.objects.all('unit')[0];
      const sl = u && W.course(w, 0, tc.objects.all('wall')).find((x) => Math.abs(x.s0 - u.s0) < 1), tgt = sl && W.slotPose(w, 0, sl);
      const err = u ? tgt.p.distanceTo(new V().fromArray(u.p)) * SC * 1000 : 99;
      tc.undo(); const back = !tc.objects.all('unit').length; tc.redo();
      out.walls = { rows: W.rows(w), refused, laid: !!u, bed: tc.objects.all('bed').length > 0, errMm: +err.toFixed(2), back };
      // free brickwork: a brick on the slab edge (flush, along it), the next continues the
      // course (head joint 10 mm, same height), one on top of them (bed 12 mm), a brick into
      // nothing under it is refused (red), a brick on the blockwork; undo
      {
        const o = tc.objects.all('outline').find((x) => x.kind === 'rect'), settle = async () => { for (let i = 0; i < 400 && (tc.physJob || tc.physLoading); i++) { if (tc.physLoading) await new Promise((r) => setTimeout(r, 50)); else tc.simulate(1 / 30); } };
        const mm = (v) => v / 1000 / SC;
        const put = async (p, drop = true) => { tc.settings.wallKind = 'brick'; wt.carry = { kind: 'brick', pallet: null, snap: null }; wt._carryMove(p, null); const f = wt.carry.free; if (drop) { wt._carryDrop(); await settle(); } else wt._carryCancel(); return f; };
        const n0 = tc.objects.all('unit').length, top = t.heightAt((o.x0 + o.x1) / 2, o.z0 + 0.02);
        const f1 = await put(new V((o.x0 + o.x1) / 2, top, o.z0 + mm(80)));
        const u1 = tc.objects.all('unit').at(-1);
        const f2 = await put(new V(u1.p[0] + mm(260), top, u1.p[2]));
        const u2 = tc.objects.all('unit').at(-1);
        const f3 = await put(new V(u1.p[0] + mm(130), u1.p[1] + mm(77), u1.p[2]));
        const u3 = tc.objects.all('unit').at(-1);
        const red = await put(new V(1.9, 0.1, 0), false);   // off the plot: nothing to set it on
        const yaw = (u) => Math.abs(Math.sin(2 * Math.atan2(u.q[1], u.q[3])));
        // on the block wall laid above (its top course)
        const blk = tc.objects.all('unit').filter((u) => u.kind === 'block').sort((a, b) => b.p[1] - a.p[1])[0];
        const f4 = blk && await put(new V(blk.p[0], blk.p[1] + blk.s[1] / 2 + mm(40), blk.p[2]));
        const u4 = tc.objects.all('unit').at(-1);
        out.tiers = {
          laid: tc.objects.all('unit').length - n0, okAll: !!(f1?.ok && f2?.ok && f3?.ok && f4?.ok), red: red ? !red.ok : true,
          flushMm: +((u1.p[2] - u1.s[2] / 2 - o.z0) * SC * 1000).toFixed(1), along: yaw(u1) < 0.01,
          stepMm: +(Math.hypot(u2.p[0] - u1.p[0], u2.p[2] - u1.p[2]) * SC * 1000).toFixed(1), level: Math.abs(u2.p[1] - u1.p[1]) * SC * 1000 < 0.5,
          upMm: +((u3.p[1] - u1.p[1]) * SC * 1000).toFixed(1), onBlockMm: blk ? +((u4.p[1] - u4.s[1] / 2 - blk.p[1] - blk.s[1] / 2) * SC * 1000).toFixed(1) : null,
        };
        tc.undo(); out.tiers.undo = tc.objects.all('unit').length === n0 + 3; tc.redo();
        // a block on the free brickwork: a block wall along it, on its top
        for (let k = 2; k <= 6; k++) await put(new V(u1.p[0] + mm(260 * k), top, u1.p[2]));   // (the finger on the slab: the course goes on)
        const last = tc.objects.all('unit').at(-1), wn = tc.objects.all('wall').length;
        tc.settings.wallKind = 'block'; tc.settings.wallHeight = 1000;
        wt.carry = { kind: 'block', pallet: null, snap: null }; wt._carryMove(new V(last.p[0], last.p[1] + last.s[1] / 2, last.p[2]), null); wt._carryDrop(); await settle();
        const nb = tc.objects.all('unit').at(-1);
        out.tiers.blockOnBricks = nb && nb.kind === 'block' && nb.free ? { glueMm: +((nb.p[1] - nb.s[1] / 2 - (last.p[1] + last.s[1] / 2)) * SC * 1000).toFixed(1), noWall: tc.objects.all('wall').length === wn } : null;
        // a second block beside it: the same course, a 3 mm joint
        wt.carry = { kind: 'block', pallet: null, snap: null }; wt._carryMove(new V(nb.p[0] - mm(620), nb.p[1], nb.p[2]), null); wt._carryDrop(); await settle();
        const nb2 = tc.objects.all('unit').at(-1);
        if (out.tiers.blockOnBricks) { out.tiers.blockOnBricks.besideLevel = nb2 !== nb && Math.abs(nb2.p[1] - nb.p[1]) * SC * 1000 < 0.5; out.tiers.blockOnBricks.stepMm = +(Math.hypot(nb2.p[0] - nb.p[0], nb2.p[2] - nb.p[2]) * SC * 1000).toFixed(1); }
        tc.settings.wallHeight = 1000; tc.settings.wallKind = 'block';
      }
      tc.setTool('camera');
    }
    // spilled concrete outside: the shovel takes it (only it, not the soil) and tips it into the form
    {
      const o = tc.objects.all('outline').find((x) => x.kind === 'rect');
      tc.setTool('hose'); const h = tc.activeTool();
      h.down(new V(0.3, 0.1, 0.75)); tc.simulate(4); h.up();
      for (let i = 0; i < 300 && tc.busy(); i++) tc.simulate(1 / 15);
      const near = () => { let v = 0; for (let z = 0.55; z <= 0.95; z += t.cell) for (let x = 0.1; x <= 0.5; x += t.cell) v += t.conc[t.index(x, z)]; return v * t.cellArea; };
      const c0 = t.concVolume(), s0 = t.totalVolume(), at0 = t.conc[t.index(0.3, 0.75)], n0 = near();
      tc.setTool('shovel'); const sh = tc.shovelTool;
      sh.down(new V(0.28, 0.1, 0.75)); for (let s = 0; s < 1 && sh.state === 'dig'; s += 0.04) sh.move(new V(0.28 + 0.06 * s, 0.1, 0.75)); sh.up();
      const loaded = sh.mat === 9 && sh.load > 0, took = n0 - near() > sh.load * 0.9;
      if (sh.state === 'loaded') { sh.down(new V((o.x0 + o.x1) / 2, 0.1, (o.z0 + o.z1) / 2)); sh.up(); }
      for (let i = 0; i < 400 && sh.state !== 'idle'; i++) tc.simulate(0.05);
      const c1 = t.concVolume(), cs = t.conc.slice();
      tc.undo(); const back = Math.abs(t.conc[t.index(0.3, 0.75)] - at0) < 1e-9; tc.redo();
      let ce = 0; for (let i = 0; i < cs.length; i++) ce = Math.max(ce, Math.abs(cs[i] - t.conc[i]));
      out.shovelConc = { loaded, took, vol: Math.abs(c1 / c0 - 1), soil: Math.abs(t.totalVolume() - s0) * 1e9, undo: back && ce < 1e-9 };
    }
    out.objects = { outlines: tc.objects.all('outline').length, forms: tc.objects.all('form').length, cages: tc.objects.all('cage').length, tied: tc.objects.all('cage').some((c) => c.tied) };
    // stripping: soft concrete only warns; once it has set the boards come off into a stack; undo
    {
      const o = tc.objects.all('outline').find((x) => x.kind === 'rect');
      const mine = () => tc.objects.all('form').filter((f) => f.outlineId === o.id).length;
      const lumpV = () => tc.objects.all('lump').reduce((a, r) => a + r.cells.reduce((b, c) => b + c[2] / 1000, 0) * Math.pow((r.cell || 30) / 1000, 2), 0) / Math.pow(10.4651, 3), concAll = () => t.concVolume() + lumpV();   // (what ran over the boards becomes lumps as it sets: still concrete)
      const n0 = mine(), cv = concAll();
      tc.setTool('form'); tc.formTool.setMode('strip');
      tc.formTool.down(new V((o.x0 + o.x1) / 2, 0.1, (o.z0 + o.z1) / 2), e);
      const warned = mine() === n0;
      tc.formTool._force = null;
      tc.clock += 200; tc.simulate(0.1);
      tc.formTool.down(new V((o.x0 + o.x1) / 2, 0.1, (o.z0 + o.z1) / 2), e);
      for (let i = 0; i < 200 && tc.physLoading; i++) await new Promise((r) => setTimeout(r, 50));
      const running = !!tc.physJob;
      // (the realist, 302: two men, one trip each at a time — never a swarm in the air; a stake turned only once its point is out)
      let trips = 0, tilt = 0; const job = tc.physJob, up = new V(0, 1, 0), q0 = new tc.camera.quaternion.constructor();
      let stripF = 0, maxStep = 0, early = 0; const prevP = new Map(), downSet = new Set();
      for (let i = 0; i < 3600 && tc.physJob; i++) { tc.simulate(1 / 30); stripF = i + 1;
        if (job?.pieces && tc.physJob === job && !job.done) for (const p of job.pieces) { const tr = p.body.translation(), cur = [tr.x / 10.4651, tr.y / 10.4651, tr.z / 10.4651], pr = prevP.get(p); if (pr) { const st = Math.hypot(cur[0] - pr[0], cur[1] - pr[1], cur[2] - pr[2]) * 10.4651; if (st > maxStep) maxStep = st; } prevP.set(p, cur);
          if (p.dropped && !downSet.has(p)) { downSet.add(p); if (job.pieces.some((o) => o !== p && o.carry !== p.carry && !o.dropped && o.target && o.target.y < p.target.y - 1e-4 && Math.hypot(o.target.x - p.target.x, o.target.z - p.target.z) < 0.3 / 10.4651)) early++; } }
        if (job?.pieces && tc.physJob === job && !job.done) { const fly = new Set(job.pieces.filter((p) => p.from && !p.dropped).map((p) => p.carry)); trips = Math.max(trips, fly.size);
          for (const p of job.pieces) if (p.k === 'stake' && p.from && !p.dropped && p.body && Math.hypot(p.body.translation().x / 10.4651 - p.p.x, p.body.translation().z / 10.4651 - p.p.z) < 0.01) { const tr = p.body.translation(), r = p.body.rotation(); q0.set(r.x, r.y, r.z, r.w); const ax = up.clone().applyQuaternion(q0), tipY = tr.y / 10.4651 - Math.abs(ax.y) * p.s.y / 2; if (tipY < t.heightAt(tr.x / 10.4651, tr.z / 10.4651) - 1e-4) tilt = Math.max(tilt, Math.acos(Math.min(1, Math.abs(ax.y))) * 180 / Math.PI); } } }
      const pile = tc.objects.all('formpile')[0];
      const stripped = mine() === 0 && !!pile && pile.boards.length >= n0;
      tc.undo(); const back = mine() === n0 && !tc.objects.all('formpile').length; tc.redo();
      const bl = (pile?.items || []).filter((it) => it.k === 'board').sort((a, b) => a.p[1] - b.p[1]), layered = bl.every((it, k) => !k || it.s[0] <= bl[k - 1].s[0] + 1e-4 || it.p[1] - bl[k - 1].p[1] < 1e-4);
      out.strip = { secs: +(stripF / 30).toFixed(2), maxStep: +maxStep.toFixed(2), early, trips, tilt: +tilt.toFixed(1), layered, bearers: (pile?.items || []).filter((it) => it.bear).length, n0, warned, running, stripped, items: pile?.items?.length, still: !!pile?.items?.every((it) => it.p.every(Number.isFinite)), boards: pile?.boards.length, stakes: pile?.stakes, back, conc: Math.abs(concAll() - cv) < Math.max(1e-12, cv * 0.03) };
    }
    tc.setTool('camera');
    await tc.saveNow();
    out.saved = { n: tc.journal.done.length, o: tc.objects.all().length, exc: +(t.excavatedVolume() * 1e6).toFixed(3), sand: +(t.materialVolumes()[1] * 1e6).toFixed(2), conc: +(t.concVolume() * 1e6).toFixed(2) };
    return out;
  });
  check('shovel digs (3 passes ≥ 25 mm)', play.depth > 0.025, `${(play.depth * 1000).toFixed(1)} mm, ${play.scoops} scoops`);
  check('soil volume conserved', Math.abs(play.drift) < 50, `${play.drift.toFixed(2)} mm3`);
  check('spoil remembers the layer it came from', play.spoilDepth > 0.003, `${(play.spoilDepth * 1000).toFixed(1)} mm`);
  check('undo / redo exact', play.undo);
  check('rake lowers the heap, keeps the soil, undoes', play.rake.h1 < play.rake.h0 - 5 && Math.abs(play.rake.drift) < 50 && play.rake.strokes === 4 && play.rake.undo,
    `${play.rake.h0.toFixed(1)} → ${play.rake.h1.toFixed(1)} mm, ${play.rake.drift.toFixed(2)} mm3, ${play.rake.strokes} strokes`);
  check('sand: heap of the ordered volume, shovel carries sand, layers undo exactly', play.mats.group === 'sand' && Math.abs(play.mats.heap - 1) < 1e-4 && play.mats.sand > 0.98 && play.mats.sand < 1.0001 && play.mats.loadSand && play.mats.dumpedSand && play.mats.undo && Math.abs(play.mats.drift) < 1e-4, JSON.stringify(play.mats));
  check('concrete: pumped volume exact, held by the formwork, undo exact', Math.abs(play.conc.vol - 1) < 1e-4 && play.conc.leak < 0.001 && play.conc.undo, JSON.stringify(play.conc));
  check('sand on concrete lies on top (concrete unchanged), volume exact, undo', play.sandOnConc.onTop && play.sandOnConc.concMoved === 0 && play.sandOnConc.vol < 1e-4 && play.sandOnConc.back, JSON.stringify(play.sandOnConc));
  check('plate compactor: loose soil settles and gets compacted, native ground kept, undo exact', play.plate.settledMm > 0.1 && play.plate.comp > 0.1 && play.plate.nativeKept && play.plate.back, JSON.stringify(play.plate));
  check('free brickwork: along the slab edge, continues the course (260 mm, level), next course 77 mm up, red with nothing under, on blockwork, undo; blocks on the free bricks, side by side', play.tiers?.laid === 4 && play.tiers.okAll && play.tiers.red && play.tiers.along && Math.abs(play.tiers.stepMm - 260) < 1 && play.tiers.level && Math.abs(play.tiers.upMm - 77) < 1 && Math.abs(play.tiers.onBlockMm - 12) < 2 && play.tiers.undo && Math.abs(play.tiers.blockOnBricks?.glueMm - 3) < 1 && play.tiers.blockOnBricks.noWall && play.tiers.blockOnBricks.besideLevel && Math.abs(play.tiers.blockOnBricks.stepMm - 603) < 2, JSON.stringify(play.tiers));
  check('walls: a block carried from the pallet (let go in the open → back), laid at its place with mortar, undo', play.walls.refused && play.walls.laid && play.walls.bed && play.walls.errMm < 2 && play.walls.back && play.walls.rows === 3, JSON.stringify(play.walls));
  check('shovel takes spilled fresh concrete and tips it into the form, volume exact, undo', play.shovelConc.loaded && play.shovelConc.took && play.shovelConc.vol < 1e-6 && play.shovelConc.undo, JSON.stringify(play.shovelConc));
  check('strip cage: laid in the game in ≤ 1,5 s — its sections whole, the laps, the spares slid, tied as it goes; saved on the plan (≤ 0,5 mm), no more than one section’s bars come into view a frame', play.stripCage.job && play.stripCage.secs <= 1.5 && play.stripCage.added === 1 && play.stripCage.tied && play.stripCage.offMm <= 0.5 && play.stripCage.jump <= play.stripCage.secShare + 1e-6 && play.stripCage.stirrups >= 5, JSON.stringify(play.stripCage));
  check('trench, formwork, cage and ties placed', play.objects.outlines === 2 && play.objects.forms >= 8 && play.objects.cages === 1 && play.objects.tied, JSON.stringify(play.objects));
  await page.reload({ timeout: 120000 });   // (a loaded container: the load event can take more than 30 s)
  await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 120000 });
  const after = await page.evaluate(() => { const tc = window.__tc; return { n: tc.journal.done.length, o: tc.objects.all().length, exc: +(tc.terrain.excavatedVolume() * 1e6).toFixed(3), sand: +(tc.terrain.materialVolumes()[1] * 1e6).toFixed(2), conc: +(tc.terrain.concVolume() * 1e6).toFixed(2) }; });
  check('stripping as a crew does it, quick (the realist): ≤ 20 trips in the air at once, no piece jumping > 0,25 m a screen frame (1/60 s), nothing put down before what lies under it, a stake not turned while its point is in the ground (< 5°), the longest boards lowest, on 3 bearers', play.strip.trips <= 20 && play.strip.maxStep / 2 <= 0.25 && play.strip.early === 0 && play.strip.tilt < 5 && play.strip.layered && play.strip.bearers === 3, JSON.stringify(play.strip));
  check('stripping: all of it in ≤ 3 s in the game (the owner: «2–3 сек максимум»)', play.strip.secs > 0 && play.strip.secs <= 3, JSON.stringify({ secs: play.strip.secs}));
  check('stripping: warns while soft, then boards come off into a stack, concrete stays, undo', play.strip.warned && play.strip.running && play.strip.still && play.strip.stripped && play.strip.back && play.strip.conc && play.strip.n0 > 0, JSON.stringify(play.strip));
  check('project restored after reload', JSON.stringify(after) === JSON.stringify(play.saved), `${JSON.stringify(play.saved)} → ${JSON.stringify(after)}`);
  check('no console errors while playing', errors.length === 0, errors.slice(0, 3).join(' | '));
  const build = fs.readFileSync(path.join(root, 'src/config.js'), 'utf8').match(/BUILD = (\d+)/)[1];
  check('BUILD number in the game matches config', String(play.build) === build, `BUILD ${play.build}`);
  await browser.close();
}
console.log('—', sec());

// ---- 2p. Concrete over the boards (the owner, 2026-11-20, a strip foundation: «почему такой большой зазор между бетоном и
// опалубкой (его вообще быть не должно) и почему бетон набирается ровным слоем выше опалубки (после верхней точки доски он
// должен переливаться)»; the realist: over a board's top only a 3–10 mm meniscus, the rest runs over; tau stays 250): the pit in
// its formwork poured to 107 % of what it holds — by every board the concrete ≤ 10 mm over its top (median ≤ 5), what ran over
// is outside (volume kept), and the surface shown reaches the board (no dark gap: the board's cell by the concrete at its level) ----
if (want('2p')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, t = tc.terrain, M = 1 / 10.4651, e = { clientX: 0, clientY: 0 }, o = {};
    const r = tc.objects.all('outline').find((x) => x.kind === 'rect');
    tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.down(new V((r.x0 + r.x1) / 2, 0.1, r.z0), e); tc.simulate(0.1);
    tc.setTool('hose'); tc.settings.pump = 0;
    const h = tc.activeTool(), cx = (r.x0 + r.x1) / 2, H = (i) => t.nat[i] + t.loose[i] + t.conc[i] + t.top[i];
    h.down(new V(cx, 0.1, r.z0 + 0.1)); tc.simulate(0.05);
    let wT = 0; for (let i = 0; i < t.wall.length; i++) wT = Math.max(wT, t.wall[i]);
    let cap = 0; for (let i = 0; i < t.wall.length; i++) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ((i / t.nx) | 0); if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && !t.wall[i]) cap += Math.max(0, wT - t.nat[i] - t.loose[i]) * t.cellArea; }
    for (let k = 0; k < 800 && t.concVolume() < cap * 1.07; k++) { h.move(new V(cx + (k % 10 - 4.5) * 0.08, 0.1, r.z0 + 0.1 + ((k / 10 | 0) % 8) * 0.08)); tc.simulate(0.5); }
    const poured = t.concVolume(); h.up();
    for (let i = 0; i < 600 && tc.busy(); i++) tc.simulate(1 / 15);
    tc.simulate(0.5);
    const enc = t._enclosed(), ex = []; let inV = 0, gap = 0;
    for (let i = t.nx; i < t.conc.length - t.nx; i++) {
      if (t.conc[i] > 1e-6 && enc[i]) inV += t.conc[i] * t.cellArea;
      if (t.conc[i] <= 1e-6 || t.wall[i] || !enc[i]) continue;
      let w = 0, wk = -1; for (const k of [i - 1, i + 1, i - t.nx, i + t.nx]) if (t.wall[k] > w) { w = t.wall[k]; wk = k; }
      if (!w) continue;
      ex.push((H(i) - w) / M * 1000);
      // (the shown surface: the board's cell by it not lower than the concrete — up to the board's top)
      gap = Math.max(gap, (Math.min(H(i), w) - t.aPos.array[wk * 3 + 1]) / M * 1000);
    }
    // (no step where the cut by the boards ends: the 4th cell in from a board no more than 5 mm over the 3rd — the realist)
    let step = 0; const steps = [];
    for (let i = 4 * t.nx; i < t.conc.length - 4 * t.nx; i++) {
      if (!t.wall[i]) continue;
      for (const d of [1, -1, t.nx, -t.nx]) { const a = i + d * 3, b = i + d * 4; if (t.wall[i + d] || t.wall[a] || t.wall[b] || !enc[a] || !enc[b] || t.conc[a] <= 1e-6 || t.conc[b] <= 1e-6) continue; const v = (H(b) - H(a)) / M * 1000; steps.push(v); step = Math.max(step, v); }
    }
    steps.sort((a, b) => a - b);
    // (outside the boards it never stands over the board it ran over: the realist)
    let outOver = -1e9; for (let i = t.nx; i < t.conc.length - t.nx; i++) { if (enc[i] || t.wall[i] || t.conc[i] <= 1e-6) continue; for (const k of [i - 1, i + 1, i - t.nx, i + t.nx]) if (t.wall[k]) outOver = Math.max(outOver, (H(i) - t.wall[k]) / M * 1000); }
    o.outOverMm = +outOver.toFixed(1);
    // (the boards' outside: just past each board's outer face the surface drawn is the ground's (or what ran over) — not a concrete
    // wedge up the board from the step inside it: the owner, «доски снаружи меняют цвет по мере наполнения»)
    { const T3 = await import('three'), rc = new T3.Raycaster(); t.mesh.updateMatrixWorld(true); let wedge = 0, nW = 0;
      for (let i = 0; i < t.wall.length; i += 7) { if (!t.wall[i] || t.wfOk?.[i] !== 2) continue;
        const px = t.wfx[i] + t.wnx[i] * (t.wft[i] + 0.004 / 10.4651), pz = t.wfz[i] + t.wnz[i] * (t.wft[i] + 0.004 / 10.4651);
        const ix = Math.round(t.toCellX(px)), iz = Math.round(t.toCellZ(pz)), j = iz * t.nx + ix; if (t.wall[j]) { /* (still under the band's far part: its own ground) */ }
        rc.set(new T3.Vector3(px, 5, pz), new T3.Vector3(0, -1, 0)); const hit = rc.intersectObject(t.mesh, true)[0]; if (!hit) continue; nW++;
        // (what is there: the ground or the concrete that ran over round that point, the highest of the cells about it)
        let exp = -1e9; for (const k of [j, j - 1, j + 1, j - t.nx, j + t.nx]) if (!t.wall[k]) exp = Math.max(exp, H(k));
        if (exp > -1e8) wedge = Math.max(wedge, (hit.point.y - exp) / M * 1000); }
      o.wedgeMm = +wedge.toFixed(1); o.wedgeN = nW; }
    ex.sort((a, b) => a - b);
    Object.assign(o, { stepMaxMm: +step.toFixed(1), stepP95Mm: +(steps[Math.floor(steps.length * 0.95)] || 0).toFixed(1), capM3: +(cap / M ** 3).toFixed(2), pouredM3: +(poured / M ** 3).toFixed(2), n: ex.length, maxMm: +ex.at(-1).toFixed(1), medMm: +ex[ex.length >> 1].toFixed(1), gapMm: +gap.toFixed(1),
      outM3: +((t.concVolume() - inV) / M ** 3).toFixed(2), keptPct: +((t.concVolume() / poured - 1) * 100).toFixed(2) });
    return o;
  });
  check('concrete over the boards: by every board ≤ 10 mm over its top (median ≤ 5), no step where the cut ends (95 % ≤ 10 mm), what ran over is outside and not over the boards (≤ 3 mm), no concrete wedge up the boards’ outside (≤ 5 mm), the volume kept (the owner, the realist)', o.n > 100 && o.maxMm <= 10 && o.medMm <= 5 && o.outM3 > 0.2 && Math.abs(o.keptPct) <= 1 && o.stepP95Mm <= 10 && o.outOverMm <= 3 && o.wedgeN > 30 && o.wedgeMm <= 5, JSON.stringify(o));
  check('concrete against the boards: no gap — the surface shown reaches the board (≤ 3 mm below the concrete by it)', o.gapMm <= 3, JSON.stringify(o));
  check('concrete over the boards: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2a. The garden: a path, a lawn and a fence through all their stages -------------------------
if (want("2a")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const land = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, out = {};
    tc.setTool('wall'); wt.setMode('lay');
    const e = (p) => { const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };
    const drag = (pts) => { wt.down(pts[0], e(pts[0])); for (const p of pts) wt.move(p, e(p)); wt.up(); };
    const tap = (p) => { wt.down(p, e(p)); wt.up(); for (let i = 0; i < 4000 && tc.physJob; i++) tc.simulate(1 / 30); tc.simulate(0.05); };
    tc.rig.setState({ target: [0, 0.1, 0], yaw: 0.5, pitch: 0.9, dist: 1.6 }); tc.simulate(0.05);
    // (the path by hand: its own section, 2f)
    tc.settings.wallKind = 'land';
    // a lawn (by hand: the string, the black topsoil, the turf, the water)
    Object.assign(tc.settings, { landWhat: 'lawn', lawnLayer: 'area', lawnHow: 'turf' }); tc.wallTool.land.lw.cord = true;
    drag([new V(-0.55, 0.1, -0.05), new V(0.15, 0.1, 0.45)]); tc.wallTool.land.lw.cord = false;
    for (const k of ['soil', 'grass', 'water']) { tc.settings.lawnLayer = k; tap(new V(0.05, 0.1, 0.0)); }
    const lawn = tc.objects.all('lawn')[0];
    out.lawn = { done: Object.keys(lawn?.done || {}).join(), cells: tc.gardenView.parts.get('L' + lawn?.id)?.sub.body?.children.length };
    // a fence of the old kind (put up at once, before BUILD 245) read from a project: a fence by the post —
    // its holes, posts, rails and slats done, its wicket hung; undone and redone it stays the new kind
    { const g = tc.terrain.heightAt(-0.2, 0.55), old = { type: 'fence', pts: [[-0.6, 0.55], [0.2, 0.55]], H: 1800, kind: 'slat', col: 'graphite', g, done: { holes: 1, posts: 1, fill: 1 }, gates: [{ s: 2000, w: 1000, type: 'wicket', open: true, hung: 1 }] };
      tc.journal.act('fence-old', {}, tc.clock, () => tc.objects.add(old)); tc.simulate(0.05);
      const f1 = tc.objects.all('fence')[0]; tc.undo(); tc.redo(); tc.simulate(0.05); const f = tc.objects.all('fence')[0], B = (await import('/src/world/fence2.js')).bays2(f);
      out.fence = { v: f1?.v === 2 && f?.v === 2 && !f.done, posts: f.pegs.filter((q) => q.post && q.fill >= 1).length, railed: B.filter((b) => b.railed && b.filled).length, gate: f.gates.map((q) => q.type + (q.hung ? ':hung' : '') + (q.open ? ':open' : '')).join() + (B.some((b) => b.gate === 0) ? ':bay' : ''), drawn: !!tc.gardenView.parts.get('F' + f.id)?.sub.fill }; }
    // a path and a lawn of the old kind (before BUILD 253 / 254), finished: read as laid by hand — every kerb,
    // the fabric, every paver; the lawn with its turf — and drawn
    { const G = await import('/src/world/garden.js'), g = tc.terrain.heightAt(-0.2, -0.62);
      tc.journal.act('path-old', {}, tc.clock, () => tc.objects.add({ type: 'path', pts: [[-0.5, -0.62], [0.1, -0.62]], W: 1200, g, paver: 'brick', col: 'grey', done: { dig: 1, kerb: 1, geo: 1, grav: 1, sand: 1, pave: 1, joint: 1 } }));
      tc.undo(); tc.redo();
      const lo = tc.objects.add({ type: 'lawn', poly: [[0.3, -0.25], [0.5, -0.25], [0.5, -0.05], [0.3, -0.05]], g: tc.terrain.heightAt(0.4, -0.15), u: [1, 0], how: 'turf', done: { soil: 1, rake: 1, roll: 1, grass: 1, water: 1 } });
      tc.simulate(0.05);
      const p = tc.objects.all('path').at(-1), pe = tc.gardenView.parts.get(p.id), l = tc.objects.get(lo.id);
      out.old = { path: p.v === 2 && p.laid.length === G.paversOf(p).length && p.kerbs.length === G.kerbsOf(p).length && p.geo.length === 1 && !!pe?.sub.pave && !!pe?.sub.kerb, lawn: l.v === 2 && !!tc.gardenView.parts.get('L' + l.id)?.sub.body };
      tc.objects.remove(p.id); tc.objects.remove(l.id); }
    // plants and a light
    Object.assign(tc.settings, { landWhat: 'plant' });
    for (const [k, x] of [['tree', 0.3], ['ball', 0.35], ['thuja', 0.4], ['bollard', 0.45]]) { tc.settings.plantKind = k; tap(new V(x, 0.1, -0.3)); }
    tc.settings.plantKind = 'hedge'; const Hg = []; for (let i = 0; i <= 10; i++) Hg.push(new V(0.3 + 0.2 * i / 10, 0.1, -0.4)); drag(Hg); for (let i = 0; i < 4000 && tc.physJob; i++) tc.simulate(1 / 30);
    out.plants = tc.objects.all('plant').map((q) => q.kind).join();
    // a porch to a door with its sill 700 over the ground, and a canopy over it
    const S = 1 / 1000 / (9000 / 860);
    tc.journal.act('door', {}, tc.clock, () => tc.objects.add({ type: 'window', key: 'door1', w: 1000, h: 2100, t: 300, x: -0.9, y: 0.1 + 700 * S, z: -0.6, yaw: 0 }));
    Object.assign(tc.settings, { wallKind: 'ext', extWhat: 'porch' });
    const D = new V(-0.9, 0.1, -0.5);
    for (const k of ['dig', 'grav', 'form', 'conc', 'strip', 'tile']) { tc.settings.porchLayer = k; tap(D); }
    tc.settings.extWhat = 'canopy'; tap(D);
    Object.assign(tc.settings, { extWhat: 'light', flKind: 'steps' }); tap(D);
    const po = tc.objects.all('porch')[0];
    out.porch = { steps: po?.n, rise: po?.rise, done: Object.keys(po?.done || {}).join(), canopy: tc.objects.all('canopy').length, lights: tc.objects.all('flight').map((q) => q.kind).join() };
    // «Готово»: a window, the rooms behind it furnished; again: gone; undo brings them back
    tc.journal.act('win', {}, tc.clock, () => tc.objects.add({ type: 'window', key: 'pano', w: 2400, h: 2100, t: 300, x: 0.2, y: 0.1, z: -0.6, yaw: 0 }));
    const on = tc.wallTool.ext.ready(); for (let i = 0; i < 30; i++) tc.simulate(1 / 30);
    const rooms = tc.gardenView.interior?.userData.rooms;
    const s0 = tc.objects.all('interior')[0]?.seed; tc.wallTool.ext.reroll(); for (let i = 0; i < 30; i++) tc.simulate(1 / 30);
    const rerolled = tc.objects.all('interior')[0]?.seed !== s0 && !!tc.gardenView.interior;
    tc.wallTool.ext.ready(); for (let i = 0; i < 30; i++) tc.simulate(1 / 30);
    const off = !tc.gardenView.interior; tc.undo(); for (let i = 0; i < 30; i++) tc.simulate(1 / 30);
    out.interior = { on, rooms, rerolled, off, back: !!tc.gardenView.interior };
    // openings: a doorway in a block wall from the floor, a brick pier on the same line laid
    // to other heights (its courses neither split nor shorten it)
    { const { findOpenings } = await import('/src/tools/windowFit.js');
      const S = 1 / 1000 / (9000 / 860), X0 = 1.2, Z0 = 1.2, y0 = tc.terrain.heightAt(X0, Z0), q = [0, 0, 0, 1], recs = [];
      for (let r = 0; r < 10; r++) for (let k = 0; k < 10; k++) { const a = k * 603 + 300 + (r % 2) * 300; if (a > 6000 - 300 || (r < 8 && a > 1500 && a < 4500)) continue; recs.push({ type: 'unit', free: true, kind: 'block', p: [X0 + a * S, y0 + (3 + r * 253 + 125) * S, Z0], q, s: [600 * S, 250 * S, 300 * S], bedT: 3 * S }); }
      for (let r = 0; r < 30; r++) for (const a of [-1100, -850]) recs.push({ type: 'unit', free: true, kind: 'brick', p: [X0 + a * S, y0 + (19 + r * 77 + 32.5) * S, Z0], q, s: [250 * S, 65 * S, 120 * S], bedT: 12 * S });
      tc.journal.act('pier', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); });
      const o = findOpenings(tc).find((v) => Math.abs(v.x - (X0 + 3000 * S)) < 0.02 && Math.abs(v.z - Z0) < 0.02);
      out.pier = o && { ok: o.ok, w: o.w, h: o.h, floor: Math.round((o.y0 - y0) / S) };
      tc.undo();
      // a ring beam over two hollow piers (two rows of bricks, 140 mm between) 3 m apart: one beam
      // as wide as the piers over the span, not a strip over each row
      const { findBelt } = await import('/src/tools/belt.js'), P = [];
      for (let r = 0; r < 12; r++) for (const a of [0, 3380]) for (const t of [-130, 130]) P.push({ type: 'unit', free: true, kind: 'brick', p: [X0 + a * S, y0 + (12 + r * 77 + 32.5) * S, Z0 + t * S], q, s: [380 * S, 65 * S, 120 * S], bedT: 12 * S });
      tc.journal.act('piers', {}, tc.clock, () => { for (const r of P) tc.objects.add(r); });
      const top = P.at(-1), B = findBelt(tc, new V(top.p[0], top.p[1] + 32.5 * S, top.p[2]), null, null), sp = B?.rec.spans || [];
      out.span = { spans: sp.length, wide: sp.map(([i0, j0, i1, j1]) => Math.min(i1 - i0, j1 - j0) * 50), long: sp.map(([, , , , , , L]) => L) };
      // cast, it ties the piers into one building: one wall plate, one roof over both
      { const { buildings } = await import('/src/tools/pitchedTool.js'), at = (a) => (g) => g.some((b) => Math.abs(b.x - (X0 + a * S)) < 0.01 && Math.abs(b.z - Z0) < 0.03);
        const apart = !buildings(tc).some((g) => at(0)(g) && at(3380)(g));
        tc.journal.act('ring', {}, tc.clock, () => tc.objects.add({ ...B.rec, fill: 1, castT: -1e6, set: true, stripped: true }));
        out.span.tied = apart && buildings(tc).some((g) => at(0)(g) && at(3380)(g)); tc.undo(); }
      // the wall plate on a block house 6 × 6 m with a brick pier standing 150 mm out of a wall:
      // the walls' face and thickness (300) from the walls, not the pier; moved by the finger across
      { const { findHouse } = await import('/src/tools/pitchedTool.js'), U = [], qz = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
        for (let r = 0; r < 4; r++) for (let k = 0; k < 10; k++) {
          const a = -2700 + k * 600 + 300, y = y0 + (3 + r * 253 + 125) * S;
          if (a < 2700) { U.push({ type: 'unit', free: true, kind: 'block', p: [X0 + a * S, y, Z0 - 2850 * S], q, s: [600 * S, 250 * S, 300 * S], bedT: 3 * S }, { type: 'unit', free: true, kind: 'block', p: [X0 + a * S, y, Z0 + 2850 * S], q, s: [600 * S, 250 * S, 300 * S], bedT: 3 * S }); }
          const b = -3000 + k * 600 + 300;
          if (b < 3000) U.push({ type: 'unit', free: true, kind: 'block', p: [X0 - 2850 * S, y, Z0 + b * S], q: qz, s: [600 * S, 250 * S, 300 * S], bedT: 3 * S }, { type: 'unit', free: true, kind: 'block', p: [X0 + 2850 * S, y, Z0 + b * S], q: qz, s: [600 * S, 250 * S, 300 * S], bedT: 3 * S });
        }
        for (let r = 0; r < 13; r++) for (const t of [-65, 65]) U.push({ type: 'unit', free: true, kind: 'brick', p: [X0 + 3025 * S, y0 + (12 + r * 77 + 32.5) * S, Z0 + (500 + t) * S], q, s: [250 * S, 65 * S, 120 * S], bedT: 12 * S });
        tc.journal.act('house', {}, tc.clock, () => { for (const r of U) tc.objects.add(r); });
        const P0 = new V(X0 + 2850 * S, y0 + 1015 * S, Z0), H = findHouse(tc, P0), w = H?.wings[0];
        const pt = tc.wallTool.proof; tc.settings.proofStage = 'plate'; pt.carryMove(new V(X0 + 2910 * S, y0 + 1015 * S, Z0), null); const po = pt.place?.rec.po;
        pt.carryMove(new V(X0 + 2700 * S, y0 + 1015 * S, Z0), null); const po2 = pt.place?.rec.po; pt.place = null; pt.carryDrop();
        out.plate = H && { T: Math.round(H.T / S), A: Math.round(w.A / S), B: Math.round(w.B / S), po, po2 };
        // the facade at a corner: boards on one wall run on round it over the other's end — that end
        // is insulation of the other face: glued over, a panel goes on it (cut to it)
        { const FM = await import('/src/world/facade.js'), ft = tc.wallTool.facade, fs = ft.faces(), MM = (v) => v * S;
          const F = fs.find((q) => q.cn1 && q.a1 - q.a0 > MM(1000)), G = F?.cn1.G, ge = G && (Math.abs(G.a0 - F.cn1.aF) < Math.abs(G.a1 - F.cn1.aF) ? 0 : 1);
          const r0 = { type: 'facade', ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, eps: [] }, rg = { type: 'facade', ux: G.ux, uz: G.uz, sg: G.sg, P: G.P, y0: G.y0, eps: [] };
          // F's boards at its corner end running on over G's end (G has a board there flush)
          for (let k = 0; k < 2; k++) { const y = F.y0 + MM(500) * k; r0.eps.push([F.a1 - MM(900), y, F.a1 + MM(100), y + MM(500), F.a1 - MM(900), F.a1 + MM(100)]); }
          for (let k = 0; k < 2; k++) { const y = G.y0 + MM(500) * k, e = ge ? G.a1 : G.a0; rg.eps.push(ge ? [e - MM(1000), y, e, y + MM(500)] : [e, y, e + MM(1000), y + MM(500)]); }
          tc.journal.act('fac', {}, tc.clock, () => { tc.objects.add(r0); tc.objects.add(rg); });
          const ends = FM.cornerEnds(G, (X) => ft._rec(X)), eA = ends[0] ? (ends[0][0] + ends[0][2]) / 2 : null, eY = G.y0 + MM(250);
          const glueOk = eA != null && ft._under(G, ft._rec(G), 'glue')(FM.ck(Math.floor(eA / FM.CELL), Math.floor(eY / FM.CELL)));
          const sl = FM.slotAt(G, eA ?? 0, eY, 'pan', [600, 300]), tr = eA != null ? ft._panTrim(G, ft._rec(G), sl, eA) : null;
          out.corner = { ends: ends.length, glueOk, pan: tr && Math.round((tr[2] - tr[0]) / S) };
          // a stroke at a wall with only the sky behind the finger (looking up under the eaves): the
          // facade still gets it — the camera does not take it; the shovel still leaves the sky to the camera
          { const st0 = tc.rig.state(); tc.rig.setState({ target: [X0, y0 + MM(2500), Z0], yaw: 0, pitch: -0.35, dist: 0.25 }); tc.simulate(1 / 30);
            const W = innerWidth / 2, H = innerHeight * 0.12, k0 = tc.settings.wallKind, t0 = tc.tool;
            tc.setTool('wall'); tc.settings.wallKind = 'facade'; tc.wallTool.setMode('lay'); const onFac = !!tc.gestures.point(W, H);
            tc.setTool('shovel'); const onShovel = !!tc.gestures.point(W, H);
            tc.settings.wallKind = k0; tc.setTool(t0); tc.rig.setState(st0);
            out.corner.sky = { onFac, onShovel }; }
          tc.undo(); }
        tc.undo(); }
      tc.undo(); }
    return out;
  });
  check('«Готово»: rooms furnished behind the windows, another interior, off again, undo', land.interior.on && land.interior.rooms >= 1 && land.interior.rerolled && land.interior.off && land.interior.back, JSON.stringify(land.interior));
  check('garden: a lawn (topsoil, turf, water), old fence / path / lawn read as today\'s (posts, rails, slats, wicket; kerbs, pavers; turf), plants and a light', land.lawn.done === 'soil,grass,water' && land.lawn.cells >= 2 && land.fence.v && land.fence.posts >= 5 && land.fence.railed >= 3 && land.fence.gate === 'wicket:hung:open:bay' && land.fence.drawn && land.old.path && land.old.lawn && land.plants === 'tree,ball,thuja,bollard,hedge', JSON.stringify({ lawn: land.lawn, fence: land.fence, plants: land.plants }));
  check('exterior: a porch cast to a door (pit, stone, forms, concrete, stripped, tiled) and a canopy over it', land.porch.steps === 3 && land.porch.done === 'dig,grav,form,conc,strip,tile' && land.porch.canopy === 1 && land.porch.lights === 'steps', JSON.stringify(land.porch));
  check('openings: a doorway from the floor beside a brick pier on the same line', land.pier?.ok && land.pier.floor <= 5 && land.pier.h >= 8 * 253 - 10 && land.pier.w > 2300, JSON.stringify(land.pier));
  check('ring beam over hollow piers: one beam as wide as the piers; cast, one building (one wall plate)', land.span?.spans === 1 && land.span.wide[0] >= 350 && land.span.tied,JSON.stringify(land.span));
  check('wall plate: on the walls\' face and middle (a pier standing out ignored), moved across by the finger', land.plate && Math.abs(land.plate.T - 300) <= 10 && Math.abs(land.plate.A - 3000) <= 10 && Math.abs(land.plate.B - 3000) <= 10 && land.plate.po === 60 && land.plate.po2 === -75, JSON.stringify(land.plate));
  check('facade corner: the board ends round a corner are glued and take a panel (cut to them); a stroke with the sky behind it reaches the facade', land.corner?.ends >= 2 && land.corner.glueOk && land.corner.pan >= 60 && land.corner.sky?.onFac && !land.corner.sky.onShovel, JSON.stringify(land.corner));
  check('garden: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2b. English: a device in English gets the whole game in English ------------------------------
if (want("2b")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }, 'en-US');
  const en = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const ui = window.__tc.ui, left = new Set();
    const scan = () => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/[А-яЁё]/.test(n.nodeValue) && !n.parentElement.closest('[data-notr]')) left.add(n.nodeValue.trim()); };
    for (const g of ui.groups) { ui.openGroup(g.id); await sleep(40); scan(); for (const b of ui.groupTools(g.id)) { ui.openGroup(g.id); b.click(); await sleep(40); scan(); } }
    ui.toast('Ряд ${3} готов — дальше ряд ${4}'.replace('${3}', 2).replace('${4}', 3)); await sleep(20);
    const toast = document.getElementById('toast').textContent;
    // (the outline's sliders — «Разметка» with a pit / a trench picked: the owner's screenshot 2026-12-05 «Глубина» in English)
    { const tc = window.__tc, o = tc.objects.all('outline'); tc.setTool('mark'); for (const r of o.slice(0, 2)) { tc.markTool.select(r.id); ui.renderParams(); await sleep(60); scan(); left.depth = document.getElementById('p-depth')?.textContent; } left.outlines = o.length; }
    ui.openMenu(true); await sleep(60); scan();
    return { lang: document.documentElement.lang, left: [...left].slice(0, 5), outlines: left.outlines, depth: left.depth, toast, menu: document.querySelector('#menu h4').textContent };
  });
  check('English: the page, the tools and the toasts are in English (an outline\'s depth — real cm only)', en.lang === 'en' && !en.left.length && /^\d+ cm$/.test(en.depth || '') && en.toast === 'Course 2 done — next course 3' && en.menu === 'Tool', JSON.stringify(en));
  check('English: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2c. the modelled doors, gates and windows: all come, each fits any opening ------------------
if (want("2c")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const op = await page.evaluate(async () => {
    const K = await import('/src/world/openingKits.js'), Wn = await import('/src/world/windows.js'), Dr = await import('/src/world/doors.js');
    await K.loadKits();
    const out = { kits: K.kitsLoaded(), want: Object.keys(K.KITS).length, bad: [], band: 0, hold: null, built: 0 };
    // every window / door / gate at a small and a big opening: inside the opening (its sill, casings,
    // guides a little past it), nothing NaN, of the model when it has one
    const T = await import('three'), b = new T.Box3();
    const sizes = (k) => (k.startsWith('gar') ? [[2400, 2000], [5500, 2600]] : k === 'door6' ? [[1400, 2050], [2200, 2500]] : k === 'portal' ? [[1800, 2100], [4200, 2600]] : [[900, 1200], [2400, 2400]]);
    for (const key of [...Object.keys(Wn.WINDOWS).filter((k) => k !== 'corner'), ...Object.keys(Dr.DOORS)]) for (const [w, h] of sizes(key)) {
      const door = Dr.isDoor(key), g = (door ? Dr.buildDoor : Wn.buildWindow)(key, w, h, 300, 'brown');
      g.scale.setScalar(1); g.updateMatrixWorld(true); b.setFromObject(g); out.built++;
      const pad = key.startsWith('gar') ? 400 : 150, ok = [b.min.x, b.max.x, b.min.y, b.max.y].every(Number.isFinite) && b.min.x > -w / 2 - pad && b.max.x < w / 2 + pad && b.min.y > -120 && (key.startsWith('gar') || b.max.y < h + pad);
      const model = door ? !!(Dr.doorKit?.(key) || ['gar3', 'gar4'].includes(key)) : !!Wn.windowKit(key);
      if (!ok || !model) out.bad.push(`${key} ${w}x${h} ${ok ? '' : 'box ' + [b.min.x, b.max.x, b.min.y, b.max.y].map(Math.round)} ${model ? '' : 'drawn'}`);
    }
    // the frame keeps its width: the band along the left edge of a 1000 and a 2000 window only moves
    const a1 = K.fitKit('w_tilt', -500, 500, 0, 1400, 0), a2 = K.fitKit('w_tilt', -1000, 1000, 0, 1400, 0);
    for (let p = 0; p < a1.length; p++) { const x1 = a1[p].geo.attributes.position, x2 = a2[p].geo.attributes.position; for (let i = 0; i < x1.count; i++) if (x1.getX(i) < -500 + 100 && Math.abs(x2.getX(i) - x1.getX(i) + 500) > 0.01) out.band++; }
    // a door's handle stays at the height of a hand on a taller door
    const hy = (h) => { const q = K.fitKit('d_steel_grey', -500, 500, 0, h, 0).filter((x) => x.role === 'metal'); const bb = new T.Box3(); for (const x of q) { x.geo.computeBoundingBox(); bb.union(x.geo.boundingBox); } return Math.round((bb.min.y + bb.max.y) / 2); };
    out.hold = [hy(2050), hy(2600)];
    return out;
  });
  check('openings: the door, gate and window models all load; every kind is made of them and fits small and big openings', op.kits === op.want && !op.bad.length && op.built > 40, JSON.stringify({ ...op, bad: op.bad.slice(0, 6) }));
  check('openings: a model\'s frame keeps its width when stretched (9-slice), a door\'s handle stays at hand height', op.band === 0 && Math.abs(op.hold[0] - op.hold[1]) < 5, JSON.stringify({ band: op.band, hold: op.hold }));
  // «Готово» on a house of blocks 8 × 7 m (walls 3 m), an inner wall with a doorway under its lintel,
  // windows and a door round it: two rooms, parted by that wall, its doorway open, the ceiling at the
  // top of the walls (not up under the roof), clear of the walls
  const plan = await page.evaluate(async () => {
    const tc = window.__tc, S = 1 / 1000 / (9000 / 860), M = (v) => v * S, g0 = tc.terrain.heightAt(0, 0);
    const blocks = [];
    const wall = (x0, z0, x1, z1, skip = () => false) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 600), yaw = Math.atan2(-(z1 - z0), x1 - x0);
      for (let r = 0; r < 12; r++) for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f;
        if (skip(x, z, r)) continue;
        blocks.push({ type: 'unit', kind: 'block', free: true, s: [M(L / n - 10), M(240), M(300)], p: [M(x), g0 + M(125 + r * 250), M(z)], q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] });
      }
    };
    wall(-4000, 3350, 4000, 3350); wall(-4000, -3350, 4000, -3350); wall(-3850, -3200, -3850, 3200); wall(3850, -3200, 3850, 3200);
    wall(300, -3200, 300, 3200, (x, z, r) => Math.abs(z) < 600 && r < 9);   // (the inner wall: its doorway 1,7 m wide, the lintel over 2,25 m)
    tc.journal.act('house', {}, tc.clock, () => {
      for (const b of blocks) tc.objects.add(b);
      for (const [key, x, z, yaw, w, h, y] of [['pvc2', -2000, 3350, 0, 1200, 1400, 900], ['pvc2', 2000, 3350, 0, 1200, 1400, 900], ['pano', -2000, -3350, Math.PI, 2400, 2100, 0], ['gar1', 2075, -3350, Math.PI, 2500, 2100, 0], ['pvc1', -3850, 0, -Math.PI / 2, 900, 1400, 900]])
        tc.objects.add({ type: 'window', key, w, h, t: 300, x: M(x), y: g0 + M(y), z: M(z), yaw });
    });
    for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
    const I = await import('/src/world/interior.js'), rooms = I.roomsOf(tc).filter((r) => Math.abs(r.o.x) < M(5000) && Math.abs(r.o.z) < M(5000));
    const G = I.buildInterior(tc, 1), pieces = []; G.traverse((o) => { if (o.name?.startsWith('F:')) pieces.push(o.name.slice(2)); });
    const out = rooms.map((r) => {
      const c = r.o.clone().addScaledVector(r.u, (r.a0 + r.a1) / 2).addScaledVector(r.n, -r.D / 2);
      return { kind: r.kind, car: r.kind === 'garage' ? pieces.filter((k) => k.startsWith('g_car')).length : undefined, gar: r.kind === 'garage' ? pieces.filter((k) => k.startsWith('g_')).length : undefined, H: Math.round((r.ceil - r.floor) / S), W: Math.round((r.a1 - r.a0) / S), D: Math.round(r.D / S), cx: Math.round(c.x / S), doors: Object.values(r.walls).flatMap((w) => w.open.filter((q) => q[4]).map((q) => Math.round(q[1] - q[0]))) };
    });
    tc.undo(); for (let i = 0; i < 4; i++) tc.simulate(1 / 30);
    return out;
  });
  const west = plan.find((r) => r.cx < 300), east = plan.find((r) => r.cx > 300);
  const gar = plan.find((r) => r.kind === 'garage');
  check('«Готово»: a room with a garage door is the garage — a car in it, the bench, the racks, the tyres…', gar && gar.cx > 300 && gar.car === 1 && gar.gar >= 8, JSON.stringify(gar));
  check('«Готово»: the rooms of a house of blocks — parted by its inner wall (its doorway open), the ceiling at the top of the walls', plan.length === 2 && west && east && plan.every((r) => r.H >= 2800 && r.H <= 3100 && r.D < 7000 && r.W < 7000) && west.W + east.W < 7800 && plan.every((r) => r.doors.some((d) => d > 1400 && d < 2000)), JSON.stringify(plan));
  check('openings: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2d. Columns and piles («Фундамент»): the formwork by the finger on what is under it, the cage
// carried into it, the concrete by the bucket and the hose, the stripping; a slab and a brick on them;
// the black topsoil delivered -----------------------------------------------------------------------
if (want("2d")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, col = wt.col, o = {};
    const e = (p) => { tc.camera.updateMatrixWorld(); tc.camera.matrixWorldInverse.copy(tc.camera.matrixWorld).invert(); tc.camera.updateProjectionMatrix(); wt._rc = null; const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };   // (the camera's matrices as a drawn frame has them)
    const run = () => { for (let i = 0; i < 4000 && tc.physJob; i++) tc.simulate(1 / 30); tc.simulate(0.05); };
    const G = (x, z) => new V(x, tc.terrain.heightAt(x, z), z), cols = () => tc.objects.all('column');
    tc.rig.setState({ target: [0, 0.05, 0], yaw: 0.5, pitch: 0.7, dist: 1.4 }); tc.simulate(0.05);
    tc.ui.openGroup('found'); tc.setTool('column'); tc.ui.refresh();
    o.chips = tc.ui.chips().map((q) => q.label).join('|');
    o.tray = document.getElementById('wall-tray').hidden ? '' : document.getElementById('wall-tray-label').textContent;
    o.wallCols = JSON.stringify((() => { tc.setTool('wall'); const x = JSON.stringify(tc.ui.chips()); tc.setTool('column'); return x; })()).includes('Колонны');
    Object.assign(tc.settings, { colSec: 'p300', colStage: 'form', colTilt: 0, colCourse: 'block', colN: 1 });
    for (const [x, z] of [[-0.1, -0.1], [0.1, -0.1], [0, 0.1]]) { const p = G(x, z); col.down(p, e(p)); col.move(p, e(p)); col.up(); run(); }
    o.formed = cols().map((r) => `${r.stage}${r.cage}`).join();
    tc.settings.colSec = 'sq250'; { const p = G(0.3, 0.3); col.down(p, e(p)); o.sqOnSoil = !!col.drag?.P?.why; col.interrupt(); }
    tc.settings.colStage = 'cage';
    for (const r of cols()) { const far = G(r.x + 0.2, r.z + 0.2), mid = new V(r.x, r.y0 + r.h / 2, r.z); col.down(far, e(far)); col.move(G(r.x, r.z), e(mid)); col.up(); run(); }
    o.caged = cols().every((r) => r.cage);
    tc.setTool('pail'); const pail = tc.concreteTools.pail, r0 = cols()[0], top0 = new V(r0.x, r0.y0 + r0.h, r0.z);
    pail.down(top0, e(top0)); tc.simulate(8); pail.up(); tc.simulate(2);
    o.pail = tc.objects.get(r0.id).fill;
    tc.setTool('hose'); const hose = tc.concreteTools.hose;
    for (const r of cols()) { const top = new V(r.x, r.y0 + r.h, r.z); hose.down(top, e(top)); for (let i = 0; i < 80 && !hose.ch?.full; i++) { hose.move(top, e(top)); tc.simulate(0.25); } hose.up(); for (let k = 0; k < 40 && hose.state !== 'idle'; k++) tc.simulate(0.25); tc.simulate(0.1); }   // (the pour done before the next post is touched)
    o.cast = cols().map((r) => r.stage).join();
    tc.setTool('column'); tc.settings.colStage = 'strip'; tc.clock += 1e6; tc.simulate(0.05);
    for (const r of cols()) { const m = new V(r.x, r.y0 + r.h / 2, r.z); col.down(G(r.x, r.z), e(m)); col.up(); run(); }
    o.stripped = cols().map((r) => r.stage).join();
    const FB = await import('/src/tools/freeBrick.js'), r1 = cols()[1], tp = new V(r1.x, r1.y0 + r1.h, r1.z);
    tc.setTool('wall'); wt.setMode('lay');
    const pt = wt._pt(G(r1.x, r1.z), e(tp)), pu = FB.placeUnit(tc, 'brick', pt, (v) => wt._screen(v), null, false, {});
    o.brick = pu?.ok ? +((pu.p.y - pu.s.y / 2 - (r1.y0 + r1.h)) * 10465).toFixed(1) : null;   // (its bed over the top, mm)
    Object.assign(tc.settings, { wallKind: 'slab', slabCant: 0 });
    wt.carry = { kind: 'slab', tray: true, snap: null }; wt._carryMove(tp, e(tp)); wt._carryDrop(); run();
    o.slab = tc.objects.all('belt').filter((b) => b.kind === 'slab').map((b) => b.piles).join();
    // (and with a cantilever 1,5 m: the same slab set out reaches 1,5 m past the piles' edge — on its own props)
    { const SL = await import('/src/tools/slab.js'), P0 = SL.findPileSlab(tc, tp, (v) => wt._screen(v), null, undefined, 0), P1 = SL.findPileSlab(tc, tp, (v) => wt._screen(v), null, undefined, 1500);
      o.cant = P0 && P1 ? { cant: P1.rec.cant?.[2], grow: Math.round(((P1.rec.ni - P0.rec.ni) + (P1.rec.nj - P0.rec.nj)) * 100) } : null; }
    // (the slab cast: a column set on it over a pile — its continuation, as a frame building goes up; beside — allowed, said)
    { const sl = tc.objects.all('belt').find((b) => b.kind === 'slab'), Hm = sl.H / (1 / 1000 / 10.4651);
      tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(Hm)), fill: 1, castT: tc.clock - 1e6, pourT: tc.clock - 1e6, wetT: tc.clock - 1e6 }); tc.simulate(0.05);
      const kt = tc.settings.colType; tc.settings.colType = 'sq'; const top = sl.top + sl.H, over = col.plan(new V(r1.x, top, r1.z), null), off = col.plan(new V(r1.x + (cols()[0].x - r1.x) / 2, top, r1.z + (cols()[0].z - r1.z) / 2), null);
      o.up = { over: over && !over.why && over.snap, off: off && !off.why ? off.snap || 'ok' : off?.why }; tc.settings.colType = kt; }
    // (its formwork stripped in the game: all of it in ≤ 3 s, piece by piece let down where it stood, onto the stack — the owner)
    { const sl = tc.objects.all('belt').find((b) => b.kind === 'slab'), WV = tc.wallView, c0 = WV.clock ?? tc.clock;
      tc.objects.update(sl.id, { stripAt: +c0.toFixed(3) }); WV.dirty = true; let f = 0; tc.simulate(1 / 30);
      for (; f < 600 && !tc.objects.get(sl.id).stripped; f++) tc.simulate(1 / 30);
      o.slabStrip = { secs: +(((WV.clock ?? tc.clock) - c0)).toFixed(2), frames: f, done: !!tc.objects.get(sl.id).stripped };
      tc.objects.update(sl.id, { stripAt: null, stripped: false }); WV.dirty = true; tc.simulate(0.05); }
    // the piles' starter bars end inside the slab cast on them (200 thick, 40 cover over them)
    { const CM = await import('/src/world/columns.js'), T3 = await import('three'), sl = tc.objects.all('belt').find((b) => b.kind === 'slab'), bb = new T3.Box3();
      o.starter = Math.max(...cols().slice(0, 3).map((r) => { const g = CM.cageParts({ ...r, starter: CM.STARTER }).rebar; g.computeBoundingBox(); return Math.round((g.boundingBox.max.y - (sl.top + sl.H)) * 10465); })); void bb; }
    // either order: a pile's cage first (bored, lowered in), the formwork round it after
    tc.setTool('column'); Object.assign(tc.settings, { colType: 'pile', colA: 300, colStage: 'cage', colN: 2 });
    const p4 = G(0.3, -0.25); col.down(p4, e(p4)); col.move(p4, e(p4)); col.up(); run();
    const r4 = cols().at(-1); o.cageFirst = `${r4.stage}${r4.cage}`;
    tc.settings.colStage = 'form'; { const m = new V(r4.x, r4.y0 + r4.h / 2, r4.z); col.down(G(r4.x, r4.z), e(m)); col.move(G(r4.x, r4.z), e(m)); col.up(); run(); }
    o.formAfter = tc.objects.get(r4.id).stage;
    // the sliders: the picked column (no concrete) takes the size and the height
    col.select(tc.objects.get(r4.id), false); Object.assign(tc.settings, { colA: 400, colN: 4 }); col.preview(); o.preview = wt.col.V.patch.get(r4.id)?.a; col.restyle();
    o.resized = `${tc.objects.get(r4.id).a},${tc.objects.get(r4.id).n}`;
    // a cage tied into the cage of a foundation not cast yet (its feet down to the bottom bars)
    const g5 = tc.terrain.heightAt(-0.3, -0.3), M5 = 1 / 1000 / 10.4651;
    tc.objects.add({ type: 'cage', outlineId: 999, bars: [[-0.4, g5 - 200 * M5, -0.3, -0.2, g5 - 200 * M5, -0.3, 12 * M5], [-0.4, g5 + 100 * M5, -0.3, -0.2, g5 + 100 * M5, -0.3, 12 * M5]], chairs: [], frogs: [], ties: [] });
    Object.assign(tc.settings, { colType: 'sq', colA: 250, colStage: 'cage', colN: 4 }); { const p = G(-0.3, -0.3); col.down(p, e(p)); col.move(p, e(p)); col.up(); run(); }
    const r5 = cols().at(-1); o.tied = r5.anc; o.tiedStage = `${r5.stage}${r5.cage}`;
    tc.settings.colStage = 'form'; { const m = new V(r5.x, r5.y0 + r5.h / 2, r5.z); col.down(G(r5.x, r5.z), e(m)); col.move(G(r5.x, r5.z), e(m)); col.up(); run(); }
    o.tiedNoForm = tc.objects.get(r5.id).stage === 0;
    // a square column's cage on the bare soil: its hole bored first (1,2 m), the cage lowered into it
    Object.assign(tc.settings, { colType: 'sq', colA: 250, colStage: 'cage', colN: 4 }); { const p = G(0.35, 0.3); col.down(p, e(p)); col.move(p, e(p)); col.up(); run(); }
    const r6 = cols().at(-1); o.boredCage = `${r6.bored}|${Math.round(r6.dep * 10465)}|${r6.cage}`;
    // a leaning pile: the stream lands straight under the opening at the top (on the inner face of its low side)
    { const CT = await import('/src/tools/concreteTools.js'), M7 = 1 / 1000 / 10.4651, r7 = { x: 0, z: 0, y0: 0, h: 2800 * M7, dep: 2000 * M7, tilt: [0.27, 0], sec: 'pile', a: 300 }, q = CT.columnLanding(r7, -2000 * M7);
      o.landing = Math.abs(q.x - 0.27 * r7.h) < 1e-9 && Math.abs(q.z) < 1e-9 && q.y > 0 && q.y < r7.h; }
    tc.setTool('black'); Object.assign(tc.settings, { matMode: 'deliver', delivery: 1 }); const bl = tc.materialTools.black;
    bl.down(G(0.35, -0.3)); for (let i = 0; i < 400 && bl.busy; i++) tc.simulate(0.1);
    o.black = +(tc.terrain.materialVolumes()[4] * 10.47 ** 3).toFixed(2);
    tc.renderer.render(tc.scene, tc.camera); o.shader = tc.shaderErrors.length;
    return o;
  });
  check('columns: in «Фундамент» (sizes, formwork, cage, stripping), not under the walls; the tray holds the formwork', c.chips === 'Размеры|1 · Опалубка|2 · Каркас|3 · Распалубка|4 · Лифт-шахта|Удалить' && c.tray === 'Опалубка' && !c.wallCols, JSON.stringify(c));
  check('columns: three piles bored, their two-half formwork set; a column not on the bare soil; the cages carried in', c.formed === '2false,2false,2false' && c.sqOnSoil && c.caged, JSON.stringify(c));
  check('slab on piles: its formwork stripped in ≤ 3 s in the game (the owner: «2–3 сек максимум»)', c.slabStrip?.done && c.slabStrip.secs <= 3, JSON.stringify(c.slabStrip));
  check('columns: the bucket and the hose fill them, stripped once strong; a brick and a slab on the piles (and with a cantilever); a column on the slab over a pile (its continuation)', c.pail > 0.03 && c.pail < 0.5 && c.cast === '3,3,3' && c.stripped === '4,4,4' && c.brick !== null && c.brick > 0 && c.brick < 25 && c.slab === '3' && c.starter < -30 && c.cant?.cant === 1500 && c.cant.grow >= 1400 && c.cant.grow <= 1600 && c.up?.over === 'over' && c.up.off && !/колонна/.test(c.up.off), JSON.stringify(c));
  check('columns: either order (a cage first, the formwork round it), tied into a foundation cage (no formwork till it is cast), the sliders resize the picked one', c.cageFirst === '0true' && c.formAfter === 2 && c.preview === 400 && c.resized === '400,4' && c.tied > 250 && c.tied < 450 && c.tiedStage === '0true' && c.tiedNoForm && c.boredCage === 'true|1200|true' && c.landing, JSON.stringify(c));
  check('black topsoil: delivered (1 m³), the soil shader builds', Math.abs(c.black - 1) < 0.05 && c.shader === 0, JSON.stringify(c));
  check('columns: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2d'. A tree column (a house on one support): a trunk Ø1200 with its bars round the edge, two branches
// out of its top leaning apart (30°), a slab on them with its cantilevers all round, 350 thick ----
if (want("2d'")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, col = wt.col, o = {}, MM = (v) => v / 1000 / 10.4651;
    const e = (p) => { tc.camera.updateMatrixWorld(); tc.camera.matrixWorldInverse.copy(tc.camera.matrixWorld).invert(); tc.camera.updateProjectionMatrix(); wt._rc = null; const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };
    const SL = await import('/src/tools/slab.js'), CM = await import('/src/world/columns.js');
    const g = tc.terrain.heightAt(0, 0);
    tc.objects.add({ type: 'column', sec: 'rd', a: 1200, h: +MM(3000).toFixed(6), n: 10, course: 'block', tilt: [0, 0], x: 0, z: 0, y0: g, dep: 0, stage: 3, cage: true, fill: 1, on: 'concrete' });
    const tr = CM.secOf({ sec: 'rd', a: 1200 }); o.trunk = { bars: tr.bars, d: tr.d };
    tc.simulate(0.1);
    tc.rig.setState({ target: [0, g + MM(3000), 0], yaw: 0.3, pitch: 0.6, dist: 1.2 }); tc.simulate(0.05);
    tc.setTool('column');
    Object.assign(tc.settings, { colType: 'rd', colA: 700, colTilt: 30, colDir: 0, colN: 6, colCourse: 'block', colStage: 'form' });
    const top = new V(0, g + MM(3000), 0), behind = () => { const c = tc.camera.position, d = top.clone().sub(c); return c.clone().add(d.multiplyScalar((c.y - g) / (c.y - top.y))); };
    o.tilt = col.tiltDeg;
    const P1 = col.plan(behind(), e(top)); o.b1 = P1 && { why: P1.why, on: P1.rec.on, foot: Math.round((P1.rec.y0 - g) / MM(1)) };
    if (P1 && !P1.why) tc.objects.add({ ...P1.rec, stage: 3, fill: 1, cage: true });
    tc.settings.colDir = 180; const P2 = col.plan(behind(), e(top)); o.b2 = P2?.why ?? 'ok';
    if (P2 && !P2.why) tc.objects.add({ ...P2.rec, stage: 3, fill: 1, cage: true });
    tc.settings.colDir = 0; o.b3 = col.plan(behind(), e(top))?.why;   // (the same way again: in the way)
    tc.simulate(0.1);
    const br = tc.objects.all('column').filter((r) => r.tilt[0] || r.tilt[1]), t0 = br[0] && CM.axisAt(br[0], CM.colTop(br[0]));
    const S1 = t0 && SL.findPileSlab(tc, new V(t0[0], CM.colTop(br[0]), t0[1]), (v) => wt._screen(v), null, undefined, 3000);
    o.slab = S1 && { piles: S1.rec.piles, cants: S1.rec.cants?.length, H: Math.round(S1.rec.H / MM(1)), w: S1.rec.ni * 100, l: S1.rec.nj * 100, text: SL.cantText(S1.rec) };
    o.noCant = !!(t0 && SL.findPileSlab(tc, new V(t0[0], CM.colTop(br[0]), t0[1]), (v) => wt._screen(v), null, undefined, 0));
    return o;
  });
  check('tree column: a trunk Ø1200 has Ø32 bars every ~150 mm; two branches out of its top lean apart, the same way again is in the way', o.trunk.bars >= 20 && o.trunk.d === 32 && o.tilt === 30 && o.b1?.why == null && o.b1?.on === 'column' && Math.abs(o.b1.foot - 3000) < 5 && o.b2 === 'ok' && !!o.b3, JSON.stringify(o));
  check('tree column: a slab on its two branches — cantilevers all round (3 m), 350 thick; without a cantilever none', o.slab?.piles === 2 && o.slab.cants === 4 && o.slab.H === 350 && o.slab.w > 7500 && o.slab.l > 6500 && /кругом/.test(o.slab.text) && !o.noCant, JSON.stringify(o));
  check('tree column: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2d''. The villa's parts (the owner: no leg — the house stands on a glass lift shaft): the shaft on the
// ground by the column tool, a slab laid on its top (cantilevered all round, its opening over the shaft), the
// cabin riding up into the floor; the fascia on the slab's outer edges (not round the opening); a green roof —
// sedum in the field, gravel 500 mm along the parapet ----
if (want("2d''")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, o = {}, MM = (v) => v / 1000 / 10.4651;
    const e = (p) => { tc.camera.updateMatrixWorld(); tc.camera.matrixWorldInverse.copy(tc.camera.matrixWorld).invert(); tc.camera.updateProjectionMatrix(); wt._rc = null; const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };
    const SL = await import('/src/tools/slab.js'), LF = await import('/src/world/lift.js'), RL = await import('/src/world/railing.js');
    const g = tc.terrain.heightAt(0, 0);
    // the shaft: as tall as the column in «Размеры» (26 courses of blocks ≈ 6,5 m) — not on the bare ground;
    // on a cast pad 3 × 3 m
    tc.rig.setState({ target: [0, g, 0], yaw: 0, pitch: 0.6, dist: 1.6 }); tc.simulate(0.05);
    tc.setTool('column'); Object.assign(tc.settings, { colStage: 'lift', colCourse: 'block', colN: 26 });
    const gp = new V(0, g, 0); tc.columnTool.down(gp, e(gp)); tc.columnTool.up(); o.onSoil = tc.objects.all('lift').length;
    const T = tc.terrain; for (let i = 0; i < T.conc.length; i++) { const x = T.toWorldX(i % T.nx), z = T.toWorldZ(Math.floor(i / T.nx)); if (Math.abs(x) < MM(1500) && Math.abs(z) < MM(1500)) T.conc[i] = MM(250); }
    T.updateMesh?.(); const g2 = T.heightAt(0, 0);
    { const gq = new V(0, g2, 0); tc.columnTool.down(gq, e(gq)); tc.columnTool.up(); tc.simulate(0.1); }
    const lf = tc.objects.all('lift')[0];
    o.shaft = lf && { h: Math.round((lf.top - lf.y0) / MM(1)), u: lf.u };
    o.again = (() => { tc.columnTool.down(new V(MM(1500), g, 0), e(new V(MM(1500), g, 0))); tc.columnTool.up(); return tc.objects.all('lift').length; })();
    // the slab on its top: cantilevered 3,5 m all round, the opening over the shaft
    const P = SL.findPileSlab(tc, new V(lf.x, lf.top, lf.z), (v) => wt._screen(v), null, undefined, 3500);
    o.slab = P && { piles: P.rec.piles, cants: P.rec.cants?.length, holes: (P.rec.holes || []).length, liftHole: P.rec.holes?.[0]?.[4], w: P.rec.ni * 100 };
    const sl = tc.objects.add(P.rec), s2 = tc.objects.get(sl.id);
    tc.simulate(0.1); { const F = tc.wallView.slabForm; o.props = F.tubeLo.count; o.soles = F.soles.count; }   // (each prop on its timber sole)
    tc.objects.update(sl.id, { lv: s2.lv.map(() => Math.round(s2.H / MM(1))), fill: 1, castT: tc.clock - 1e6, pourT: tc.clock - 1e6, wetT: tc.clock - 1e6, stripped: true });
    tc.simulate(0.1);
    o.stops = LF.liftStops(tc.objects, tc.objects.get(lf.id)).length;
    o.liftMesh = !!tc.wallView._liftG?.get(lf.id);
    // a tap on the lift: the cabin rides up into the floor
    const lp = new V(lf.x, g, lf.z); tc.columnTool.down(lp, e(lp)); tc.columnTool.up(); o.busy = tc.wallView.liftBusy;
    tc.simulate(LF.rideTime(tc.objects, tc.objects.get(lf.id), 0, 1) + 0.5); o.at = tc.objects.get(lf.id).at;
    o.cabY = Math.round(tc.wallView._liftG.get(lf.id).userData.cab.position.y); o.floor = Math.round((s2.top + s2.H - lf.y0) / MM(1));
    // the fascia: four outer edges, none round the lift's opening
    const s3 = tc.objects.get(sl.id);
    for (const run of RL.slabRuns(s3)) { const m = new V((run.a[0] + run.b[0]) / 2, run.y, (run.a[1] + run.b[1]) / 2); const F = RL.findRail(tc, m, 'ral7016'); if (F && !F.why) tc.objects.add(F.rec); }
    o.fascias = tc.objects.all('rail').filter((q) => q.fascia).length;
    o.again2 = RL.findRail(tc, new V(...[s3.o[0] + s3.ni * s3.c / 2, 0, s3.o[1]].map((v, i) => (i === 1 ? s3.top + s3.H : v))), 'ral7016')?.why;
    // the green roof (the membrane done): painted over the whole slab
    tc.objects.add({ type: 'roof', slab: sl.id, stage: 4, look: 'grey' }); tc.simulate(0.05);
    tc.setTool('wall'); Object.assign(tc.settings, { wallKind: 'roof', roofLayer: 'green' });
    tc.rig.setState({ target: [0, s3.top + s3.H, 0], yaw: 0, pitch: 1.45, dist: 2.2 }); tc.simulate(0.05);
    const rw = wt.roof, c0 = new V(s3.o[0] + MM(300), s3.top + s3.H, s3.o[1] + MM(300));
    rw.down(c0, e(c0));
    for (let i = 0; i <= 40; i++) for (const zz of [0.1, 0.3, 0.5, 0.7, 0.9]) { const q = new V(s3.o[0] + s3.ni * s3.c * i / 40, s3.top + s3.H, s3.o[1] + s3.nj * s3.c * zz); rw.move(q, e(q)); }
    rw.up(); tc.simulate(0.05);
    const rf = tc.objects.all('roof')[0];
    o.green = (rf.green || []).length; o.grav = (rf.grav || []).length;
    // (no green cell within 500 mm of the slab's edge)
    o.greenEdge = Math.min(...(rf.green || [0]).map((k) => { const i = k % s3.ni, j = (k - i) / s3.ni; return Math.min(i, j, s3.ni - 1 - i, s3.nj - 1 - j); }));
    return o;
  });
  check('villa: a lift shaft not on the bare ground, on a cast pad (≈ 6.5 m, one only there); a slab on its top cantilevered all round with the opening over it; the cabin rides up to the floor', o.onSoil === 0 && o.shaft?.h > 6000 && o.again === 1 && o.slab?.piles === 1 && o.slab.cants === 4 && o.slab.holes === 1 && o.slab.liftHole === 1 && o.stops === 1 && o.liftMesh && o.busy && o.at === 1 && Math.abs(o.cabY - o.floor) < 5, JSON.stringify(o));
  check('villa: the slab\'s props each on a timber sole (not on the bare ground)', o.props > 20 && o.soles === o.props, JSON.stringify({ props: o.props, soles: o.soles }));
  check('villa: the fascia on the four outer edges (not round the opening), not twice', o.fascias === 4 && /уже/.test(o.again2 || ''), JSON.stringify(o));
  check('villa: a green roof — sedum in the field, gravel 500 mm at the edge', o.green > 500 && o.grav > 100 && o.greenEdge >= 5, JSON.stringify(o));
  check('villa: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2e. The fence by the post («Забор»): the string with its pegs, a peg moved for a wicket, the holes
// one by one, the posts, the concrete by the bucket and the hose, the rails welded, the fill, the wicket
if (want("2e")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const f = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, fw = wt.fence, o = {}, F2 = await import('/src/world/fence2.js');
    const e = (p) => { tc.camera.updateMatrixWorld(); tc.camera.matrixWorldInverse.copy(tc.camera.matrixWorld).invert(); tc.camera.updateProjectionMatrix(); wt._rc = null; const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };   // (the camera's matrices as a drawn frame has them)
    const run = () => { for (let i = 0; i < 4000 && tc.physJob; i++) tc.simulate(1 / 30); tc.simulate(0.05); };
    const G = (x, z) => new V(x, tc.terrain.heightAt(x, z), z), sAt = (s) => { const [x, z] = F2.pegXZ(fw.rec, s); return new V(x, fw.rec.g, z); }, at = (i) => sAt(fw.rec.pegs[i].s);
    tc.rig.setState({ target: [0, 0.05, 0.1], yaw: 0.2, pitch: 0.75, dist: 1.5 }); tc.simulate(0.05);
    tc.ui.openGroup('fenceG'); tc.ui.refresh();
    o.chips = tc.ui.navNodes().list.map((c) => c.label).join('|');
    o.inLand = JSON.stringify((() => { tc.ui.openGroup('landG'); const x = tc.ui.navNodes().list.map((c) => c.label); tc.ui.openGroup('fenceG'); return x; })()).includes('Забор');
    Object.assign(tc.settings, { f2Layer: 'line', fenceStep: 2000 }); fw.cord = true; tc.ui.refresh();
    o.ui = !document.getElementById('fence-cord').hidden && !document.getElementById('params').hidden;
    const pts = []; for (let k = 0; k <= 20; k++) pts.push(G(-0.38 + 0.76 * k / 20, 0.15));
    fw.down(pts[0], e(pts[0])); for (const p of pts) fw.move(p, e(p)); fw.up();
    o.pegs = fw.rec.pegs.map((q) => q.s).join();
    fw.cord = false; { const p = at(3); fw.down(p, e(p)); const q = sAt(5000); fw.move(q, e(q)); fw.up(); }
    o.moved = fw.rec.pegs[3].s;
    tc.settings.f2Layer = 'holes'; for (let i = 0; i < fw.rec.pegs.length; i++) { const p = at(i); fw.down(p, e(new V(p.x, p.y + 0.02, p.z))); fw.up(); run(); }
    o.holes = fw.rec.pegs.map((q) => (q.hole ? 1 : 0)).join('');
    Object.assign(tc.settings, { f2Layer: 'posts', postSh: 'rd', postA: 80, fenceH: 1800 });
    for (let i = 0; i < fw.rec.pegs.length; i++) { const p = at(i); fw.down(p, e(p)); fw.up(); run(); }
    o.posts = fw.rec.pegs.map((q) => (q.post ? q.post.sh + q.post.a : '-')).join();
    // (the camera back: all the posts on the phone's screen — a hose aimed off its edge floods the plot)
    tc.rig.setState({ target: [0, 0.05, 0.15], yaw: 0, pitch: 0.95, dist: 2.3 }); for (let k = 0; k < 12; k++) tc.simulate(0.25);   // (and settled there)
    o.onScreen = fw.rec.pegs.every((q) => { const [x, z] = F2.pegXZ(fw.rec, q.s), sp = e(new V(x, fw.rec.g, z)); return sp.clientX > 10 && sp.clientX < innerWidth - 10; });
    tc.setTool('pail'); { const pail = tc.concreteTools.pail, p = at(2), top = new V(p.x, p.y + 0.05, p.z); pail.down(top, e(top)); tc.simulate(8); pail.up(); tc.simulate(2); o.pail = fw.rec.pegs[2].fill; }
    tc.setTool('hose'); tc.settings.pump = 1; const hose = tc.concreteTools.hose;
    // (a drawn frame between one press and the next, as between a real finger's touches)
    for (let i = 0; i < fw.rec.pegs.length; i++) { const p = at(i), top = new V(p.x, p.y + 0.06, p.z); await new Promise((r) => requestAnimationFrame(() => r())); hose.down(top, e(top)); for (let k = 0; k < 40 && !hose.ch?.full; k++) { hose.move(top, e(top)); tc.simulate(0.25); } hose.up(); for (let k = 0; k < 40 && hose.state !== 'idle'; k++) tc.simulate(0.25); tc.simulate(0.1); }   // (the pour done before the next post is touched)
    o.conc = fw.rec.pegs.every((q) => q.fill === 1);
    tc.ui.openGroup('fenceG'); Object.assign(tc.settings, { f2Layer: 'rails', railSec: 'r4020', railL: 4000 }); tc.ui.refresh();
    o.tray = document.getElementById('wall-tray').hidden ? '' : document.getElementById('wall-tray-label').textContent;
    for (const s of [2000, 2000, 7000, 7000]) { const p = sAt(s); fw.trayDown(p, e(p)); fw.move(p, e(p)); fw.up(); run(); }
    o.rails = fw.rec.rails.map((q) => `${q.a}-${q.b}@${q.y}`).join();
    // a rail put against the other side of the string goes on that side; the posts' ground is their own
    { const [x, z, ux, uz] = F2.pegXZ(fw.rec, 3000), q = fw.plan(new V(x + uz * 0.05, fw.rec.g, z - ux * 0.05)); o.otherSide = q?.q?.side; }
    o.postG = fw.rec.pegs.every((q) => q.g != null);
    // the fill: the materials, each with its colours inside it
    tc.ui.navPath = ['fence', 'f2fill']; o.fillTabs = tc.ui.navNodes().list.every((c) => c.kids && c.kids.length && c.kids.every((k) => k.label.startsWith('◼')));
    Object.assign(tc.settings, { f2Layer: 'fill', fenceKind: 'slat' }); { const p = sAt(1000); fw.down(p, e(p)); fw.up(); run(); }
    o.filled = fw.rec.filled.length;
    Object.assign(tc.settings, { f2Layer: 'gate', gateType: 'swing' }); { const p = sAt(4500); fw.down(p, e(p)); fw.up(); run(); }
    o.swingRefused = fw.rec.gates.length === 0;
    tc.settings.gateType = 'wicket'; { const p = sAt(4500); fw.down(p, e(p)); fw.up(); run(); }
    o.gates = fw.rec.gates.map((q) => `${q.type}:${q.w}`).join();
    tc.renderer.render(tc.scene, tc.camera);
    tc.undo(); o.undo = fw.rec.gates.length === 0;
    // «Удалить» a part at a time: the wicket, a section, a rail (refused while a section hangs on it), a post (refused while rails are welded to it), its hole
    // the wicket's way: its hinges on the other post, opening to the back — the record and the leaf's turn follow
    { tc.redo(); fw.lastGate = [fw.rec.id, 0]; const FG = (await import('/src/world/fence.js')).fenceGates, rot = () => FG(fw.rec, { side: 1, z: 65 })[0].leaves[0].rot, pos = () => FG(fw.rec, { side: 1, z: 65 })[0].group.position.clone();
      const r0 = rot(), p0 = pos(); fw.setGateWay({ gateHinge: 'R' }); const p1 = pos(); fw.setGateWay({ gateSwing: 'back' }); const r1 = rot();
      o.way = `${fw.rec.gates[0].hinge}:${fw.rec.gates[0].swing}:${p0.distanceTo(p1) > 0.05}:${r0 === -1 && r1 === -1}`; fw.setGateWay({ gateHinge: 'L', gateSwing: 'front' }); tc.undo(); }
    { const Mm = 1 / 1000 / 10.4651, at2 = (s, y) => { const q = sAt(s); q.y = fw.rec.g + y * Mm; return q; }, R = () => fw.rec, log = [];
      const del = (s, y) => { fw.removePart(R(), at2(s, y)); log.push(`${R().gates.length}/${R().filled.length}/${R().rails.length}/${R().pegs.filter((q) => q.post).length}/${R().pegs.filter((q) => q.hole).length}`); };
      del(4500, 1000); del(1000, 1000); del(1000, 1500); del(3000, 1000); del(1000, 1500); del(1000, 300); del(2000, 900); del(2000, 900);
      o.del = log.join(' '); o.delFence = !!R(); }
    // a fence on brick pillars laid on a strip: the pegs set on the pillars, no holes; the rails between them on
    // the embedded plates; corrugated sheet (its colour) in the bay
    { const M = 1 / 1000 / 10.4651, zP = -0.25, g2 = tc.terrain.heightAt(-0.1, zP);
      for (const x of [-0.2, -0.2 + 2000 * M]) for (let k = 0; k < 16; k++) for (const dz of [-62, 62]) tc.objects.add({ type: 'unit', kind: 'brick', free: true, p: [x, g2 + (12 + 77 * k + 32) * M, zP + dz * M], s: [250 * M, 65 * M, 120 * M], q: [0, 0, 0, 1] });
      tc.ui.openGroup('fenceG'); Object.assign(tc.settings, { f2Layer: 'line', fenceStep: 2000 }); fw.cord = true;
      const L2 = []; for (let k = 0; k <= 10; k++) L2.push(G(-0.2 - 300 * M + (2600 * M) * k / 10, zP));
      fw.down(L2[0], e(L2[0])); for (const p of L2) fw.move(p, e(p)); fw.up(); fw.cord = false;
      const r2 = fw.rec; o.pillarPegs = r2.pegs.filter((q) => q.pillar).length;
      tc.settings.f2Layer = 'holes'; { const q = r2.pegs.find((x) => x.pillar), [x, z] = F2.pegXZ(r2, q.s), p = new V(x, r2.g, z); fw.down(p, e(new V(x, r2.g + 0.02, z))); fw.up(); run(); o.noHole = !fw.rec.pegs.find((x) => x.pillar).hole; }
      Object.assign(tc.settings, { f2Layer: 'rails', railSec: 'r4020', railL: 6000 });
      { const pa = r2.pegs.filter((q) => q.pillar), mid = (pa[0].s + pa[1].s) / 2; for (let k = 0; k < 2; k++) { const p = sAt(mid); fw.trayDown(p, e(p)); fw.move(p, e(p)); fw.up(); run(); } }
      o.inline = fw.rec.rails.map((q) => `${q.inline ? 'in' : 'face'}:${q.ea}-${q.eb}@${q.y}`).join();
      Object.assign(tc.settings, { f2Layer: 'fill', fenceKind: 'prof', fenceCol: 'wine' });
      { const pa = fw.rec.pegs.filter((q) => q.pillar), p = sAt((pa[0].s + pa[1].s) / 2); fw.down(p, e(p)); fw.up(); run(); }
      o.prof = `${fw.rec.kind}:${fw.rec.col}:${(fw.rec.filled || []).length}`;
      tc.renderer.render(tc.scene, tc.camera);
      // a post on the strip's concrete: four anchor holes, the post on its plate — standing, no concrete
      const xc = 0.25, zc = -0.3; tc.terrain.depositConc(xc, zc, 0.00004, 0.02); for (let k = 0; k < 20; k++) tc.simulate(0.1); tc.terrain.flushOverflow?.();
      tc.settings.f2Layer = 'line'; fw.cord = true; const L3 = [G(xc, zc), G(xc + 0.1, zc), G(xc + 0.2, zc)]; fw.down(L3[0], e(L3[0])); for (const p of L3) fw.move(p, e(p)); fw.up(); fw.cord = false;
      const r3 = fw.rec; tc.settings.f2Layer = 'holes'; { const [x, z] = F2.pegXZ(r3, 0), p = new V(x, r3.g, z); fw.down(p, e(new V(x, r3.g + 0.02, z))); fw.up(); run(); }
      tc.settings.f2Layer = 'posts'; { const [x, z] = F2.pegXZ(fw.rec, 0), p = new V(x, fw.rec.g, z); fw.down(p, e(p)); fw.up(); run(); }
      o.anchor = `${fw.rec.pegs[0].hole}:${!!fw.rec.pegs[0].post}:${fw.fixed(fw.rec, fw.rec.pegs[0])}`; }
    return o;
  });
  check('fence: its own group (6 stages), not under «Благоустройство»; the string with pegs every 2 m, a peg moved for a wicket', f.chips === '1 · Разметка|2 · Ямы|3 · Столбы|4 · Прожилины|5 · Наполнение|6 · Ворота и калитки|Удалить' && !f.inLand && f.ui && f.pegs === '0,2000,4000,6000,7953' && f.moved === 5000, JSON.stringify(f));
  check('fence: holes one by one, round posts Ø80 in each, concrete by the bucket and the hose', f.holes === '11111' && f.posts === 'rd80,rd80,rd80,rd80,rd80' && f.pail > 0.3 && f.pail < 1 && f.conc, JSON.stringify(f));
  check('fence: rails welded post to post (two rows), the railed bays filled, a wicket in the bay left (a gate too wide refused), undo', f.tray === 'Прожилина' && f.rails === '0-4000@300,0-4000@1500,5000-7953@300,5000-7953@1500' && f.otherSide === -1 && f.postG && f.fillTabs && f.filled === 3 && f.swingRefused && f.gates === 'wicket:1000' && f.undo, JSON.stringify(f));
  check('fence: a wicket hung on either post (left / right), opening to the front or the back', f.way?.startsWith('R:back:true'), JSON.stringify(f.way));
  check('fence: «Удалить» takes a part at a time — the wicket, a section, a rail, a post, its hole (not the whole fence)', f.del === '0/3/4/5/5 0/2/4/5/5 0/2/4/5/5 0/1/4/5/5 0/1/3/5/5 0/1/2/5/5 0/1/2/4/5 0/1/2/4/4' && f.delFence, JSON.stringify(f));
  check('fence: on brick pillars (the pegs set on them, no holes, the rails between them on the plates), corrugated sheet in its colour; a post anchored on the strip\'s concrete', f.pillarPegs === 2 && f.noHole && /^in:pillar-pillar@300,in:pillar-pillar@\d+$/.test(f.inline) && f.prof === 'prof:wine:1' && f.anchor === 'anchor:true:true', JSON.stringify(f));
  check('fence: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2f. The garden path by hand: the string, the trough, the kerbs, the geotextile, the stone, the sand, the pavers ----
if (want("2f")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, pw = wt.land.pw, o = {}, toasts = [];
    const t0 = tc.ui.toast.bind(tc.ui); tc.ui.toast = (m) => { toasts.push(m); t0(m); };
    const e = (p) => { tc.camera.updateMatrixWorld(); tc.camera.matrixWorldInverse.copy(tc.camera.matrixWorld).invert(); tc.camera.updateProjectionMatrix(); wt._rc = null; const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };
    const run = () => { for (let i = 0; i < 6000 && tc.physJob; i++) tc.simulate(1 / 30); tc.simulate(0.05); };
    const G = (x, z) => new V(x, tc.terrain.heightAt(x, z), z);
    tc.rig.setState({ target: [0, 0.05, 0.1], yaw: 0.2, pitch: 0.9, dist: 1.6 }); for (let k = 0; k < 8; k++) tc.simulate(0.25);
    tc.ui.openGroup('landG'); Object.assign(tc.settings, { wallKind: 'land', landWhat: 'path', pathLayer: 'set', pathW: 1200, pathCorner: 'round', pathR: 1500 }); tc.ui.refresh();
    o.chips = tc.ui.navNodes().list.map((c) => c.label).join('|');
    tc.ui.navPath = ['land', 'path']; o.pathChips = tc.ui.navNodes().list.map((c) => c.label).join('|');
    o.cord = !document.getElementById('fence-cord').hidden; o.sliders = document.getElementById('params').textContent;
    pw.cord = true;
    const pts = []; for (let k = 0; k <= 12; k++) pts.push(G(-0.3 + 0.3 * k / 12, 0.0)); for (let k = 1; k <= 12; k++) pts.push(G(0.0, 0.0 + 0.25 * k / 12));
    wt.down(pts[0], e(pts[0])); for (const p of pts) wt.move(p, e(p)); wt.up(); pw.cord = false;
    const r = () => pw.rec; o.base = r()?.base?.length; o.ptsN = r()?.pts?.length; o.round = r()?.round;
    // a corner moved
    { const q = r().base[1], p = new V(q[0], r().g, q[1]); wt.down(p, e(p)); const p2 = new V(q[0] + 0.02, r().g, q[1]); wt.move(p2, e(p2)); wt.up(); o.moved = +(r().base[1][0] - q[0]).toFixed(3); }
    tc.settings.pathLayer = 'dig'; { const P = r().pts[3], p = G(P[0], P[1]); wt.down(p, e(p)); wt.up(); run(); } o.dug = pw.troughOK(r());
    tc.settings.pathLayer = 'kerb'; tc.ui.refresh(); o.tray = document.getElementById('wall-tray').hidden ? '' : document.getElementById('wall-tray-label').textContent;
    const K = (await import('/src/world/garden.js')).kerbsOf(r()), cen = (k) => new V(k.p.reduce((s, q) => s + q[0], 0) / k.p.length, r().g, k.p.reduce((s, q) => s + q[1], 0) / k.p.length);
    o.K = K.length;
    // one by one from the tray, then rows for the rest
    { const p = cen(K[0]); pw.trayDown(p, e(p)); pw.move(p, e(p)); pw.up(); run(); } o.one = r().kerbs.length;
    pw.row = true; for (let guard = 0; guard < 30 && r().kerbs.length < K.length; guard++) { const left = K.map((k, i) => i).filter((i) => !r().kerbs.includes(i)); const a = cen(K[left[0]]), b = cen(K[left.at(-1)]); wt.down(a, e(a)); wt.move(b, e(b)); wt.up(); run(); } pw.row = false;
    o.kerbs = `${r().kerbs.length}/${K.length}:${!!r().done.kerb}`;
    tc.settings.pathLayer = 'geo'; { const L = (await import('/src/world/garden.js')).lengthOf(r()) * 10465; const GV = await import('/src/world/gardenView.js'); const P0 = GV.pointAt(r(), 0), P1 = GV.pointAt(r(), L); const a = new V(P0[0], r().g, P0[1]); wt.down(a, e(a)); for (let k = 1; k <= 20; k++) { const P = GV.pointAt(r(), L * k / 20), p = new V(P[0], r().g, P[1]); wt.move(p, e(p)); } wt.up(); void P1; }
    o.geo = +pw.geoCover(r()).toFixed(2);
    tc.settings.pathLayer = 'grav'; { const P = r().pts[3], p = G(P[0], P[1]); wt.down(p, e(p)); wt.up(); run(); } o.grav = pw.stageDone(r(), 'grav');
    tc.settings.pathLayer = 'sand'; { const P = r().pts[3], p = G(P[0], P[1]); wt.down(p, e(p)); wt.up(); run(); } o.sand = pw.stageDone(r(), 'sand');
    Object.assign(tc.settings, { pathLayer: 'pave', pathPaver: 'cobble', pathCol: 'trio' });
    { const GA = await import('/src/world/garden.js'), GV = await import('/src/world/gardenView.js'), L = GA.lengthOf(r()) * 10465; for (const c of [-0.3, 0, 0.3]) { const P0 = GV.pointAt(r(), 0); const a = new V(P0[0] - P0[3] * c * 0.057, r().g, P0[1] + P0[2] * c * 0.057); wt.down(a, e(a)); for (let k = 0; k <= 60; k++) { const P = GV.pointAt(r(), L * k / 60), p = new V(P[0] - P[3] * c * 0.057, r().g, P[1] + P[2] * c * 0.057); wt.move(p, e(p)); } wt.up(); } }
    o.laid = `${r().laid.length}/${(await import('/src/world/garden.js')).paversOf(r()).length}:${r().paver}:${r().col}`;
    tc.renderer.render(tc.scene, tc.camera);
    o.toasts = toasts.slice(-6); o.missed = [...(window.__i18nMissed || [])].slice(0, 5);
    return o;
  });
  check('path: «Благоустройство» opens on «Дорожка», 7 stages (no joints); the string with the width and the corners\' radius', o.chips.startsWith('Дорожка|') && o.pathChips === '1 · Разметка|2 · Корыто|3 · Бордюр|4 · Геотекстиль|5 · Щебень|6 · Песок|7 · Плитка' && o.cord && o.sliders.includes('Радиус') && o.round === 1500 && o.ptsN > o.base && o.moved === 0.02, JSON.stringify(o));
  check('path: the trough, the kerbs one from the tray then in rows (all in), the geotextile rolled by the finger, the stone and the sand', o.dug && o.one === 1 && /^(\d+)\/\1:true$/.test(o.kerbs) && o.geo > 0.95 && o.grav && o.sand, JSON.stringify(o));
  check('path: the pavers laid by the finger (a three-size cobble in a three-colour blend), the area counted', /^\d+\/\d+:cobble:trio$/.test(o.laid) && +o.laid.split('/')[0] > 150 && o.toasts.some((t) => /Уложено \d+,\d из \d+,\d м²/.test(t)), JSON.stringify(o));
  check('path: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2g. The lawn by hand ----
if (want("2g")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, lw = wt.land.lw, o = {};
    const e = (p) => { tc.camera.updateMatrixWorld(); tc.camera.matrixWorldInverse.copy(tc.camera.matrixWorld).invert(); tc.camera.updateProjectionMatrix(); wt._rc = null; const sp = wt._screen(p); return { clientX: sp.x, clientY: sp.y }; };
    const run = () => { for (let i = 0; i < 8000 && tc.physJob; i++) tc.simulate(1 / 30); tc.simulate(0.05); };
    const G = (x, z) => new V(x, tc.terrain.heightAt(x, z), z);
    tc.rig.setState({ target: [0, 0.05, 0.1], yaw: 0.2, pitch: 0.9, dist: 1.6 }); for (let k = 0; k < 8; k++) tc.simulate(0.25);
    tc.ui.openGroup('landG'); Object.assign(tc.settings, { wallKind: 'land', landWhat: 'lawn', lawnLayer: 'area', lawnHow: 'turf' }); tc.ui.refresh();
    tc.ui.navPath = ['land', 'lawn']; o.chips = tc.ui.navNodes().list.map((c) => c.label).join('|');
    o.cord = !document.getElementById('fence-cord').hidden;
    // a pit dug in it and a heap left on it (the rake must make them good)
    tc.terrain.scoop(-0.1, 0.05, 0.02, tc.terrain.heightAt(-0.1, 0.05) - 0.01, tc.terrain.heightAt(-0.1, 0.05), () => true, 1);
    lw.cord = true; { const a = G(-0.25, -0.05), b = G(0.1, 0.2); wt.down(a, e(a)); wt.move(b, e(b)); wt.up(); } lw.cord = false;
    const r = () => lw.rec; o.poly = r()?.poly.length;
    // a corner peg dragged out, a touch on a string: a new peg, dragged
    { const q = r().poly[2], p = new V(q[0], r().g, q[1]); wt.down(p, e(p)); const p2 = new V(q[0] + 0.03, r().g, q[1] + 0.02); wt.move(p2, e(p2)); wt.up(); }
    { const [a, b] = [r().poly[0], r().poly[1]], m = G((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); wt.down(m, e(m)); const m2 = new V(m.x, m.y, m.z - 0.04); wt.move(m2, e(m2)); wt.up(); }
    o.poly2 = r().poly.length; o.firstId = r().id;
    const pitY = tc.terrain.heightAt(-0.1, 0.05);
    tc.settings.lawnLayer = 'soil'; { const p = G(-0.05, 0.07); wt.down(p, e(p)); wt.up(); run(); }
    o.soil = lw.soilOn(r()); o.pitFilled = tc.terrain.heightAt(-0.1, 0.05) > pitY + 0.005; o.top = tc.terrain.topMat(tc.terrain.index(-0.05, 0.07));
    tc.settings.lawnLayer = 'grass'; { const p = G(-0.05, 0.07); wt.down(p, e(p)); wt.up(); run(); } o.grass = !!r().done.grass;
    tc.settings.lawnLayer = 'water'; { const p = G(-0.05, 0.07); wt.down(p, e(p)); wt.up(); run(); } o.water = !!r().done.water;
    // a second lawn: the black topsoil tipped by hand in a heap (as from «Материалы»), then «Газон»: raked level first, the turf on it, the sprinkler
    tc.settings.lawnLayer = 'area'; lw.cord = true; { const a = G(0.2, -0.05), b = G(0.42, 0.15); wt.down(a, e(a)); wt.move(b, e(b)); wt.up(); } lw.cord = false;
    { const t = tc.terrain, M = 1 / 1000 / 10.4651, r2 = r(); o.second = r2 && r2.id !== o.firstId;
      for (let dx = -0.06; dx <= 0.06; dx += 0.005) for (let dz = -0.06; dz <= 0.06; dz += 0.005) { const d = Math.hypot(dx, dz); if (d > 0.06) continue; const i = t.index(0.31 + dx, 0.05 + dz); t._push(i, 600 * M * (1 - (d / 0.06) ** 2), 4); }
      t._touch(0, 0, t.rx, t.rz);
      tc.settings.lawnLayer = 'grass'; { const p = G(0.25, 0.0); wt.down(p, e(p)); wt.up(); run(); run(); }
      const hs = []; for (let x = 0.24; x <= 0.38; x += 0.02) for (let z = 0.0; z <= 0.1; z += 0.02) hs.push(t.heightAt(x, z));
      o.byHand = { grass: !!r().done.grass, bump: Math.round((Math.max(...hs) - Math.min(...hs)) / M), black: lw.soilOn(r()) };
      tc.settings.lawnLayer = 'water'; { const p = G(0.25, 0.0); wt.down(p, e(p)); wt.up(); run(); } o.byHand.water = !!r().done.water; }
    // a triangle: its slanted sides cut along the string (no steps of whole 100 mm squares) — the cells' area is the triangle's
    { const L = await import('/src/world/lawn.js'), poly = [[-0.4, -0.35], [-0.1, -0.35], [-0.4, -0.12]], r3 = { poly, g: tc.terrain.heightAt(-0.3, -0.3), u: [1, 0] };
      const c = L.cellsOf(tc, r3), C = 100 / 1000 / 10.4651, ar = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
      const got = c.reduce((s2, q) => s2 + (q.clip ? ar(q.clip) : C * C), 0), want = L.areaOf(poly);
      o.tri = { ratio: +(got / want).toFixed(3), clipped: c.filter((q) => q.clip).length, outside: c.filter((q) => q.clip && q.clip.some(([a, b]) => b > -0.35 - 1e-6 && a > -0.4 - 1e-6 && (a + 0.4) / 0.3 + (b + 0.35) / 0.23 > 1 + 1e-3)).length }; }
    tc.renderer.render(tc.scene, tc.camera);
    return o;
  });
  check('lawn: 4 stages (no rake, no roller); a rectangle by the string, a corner peg dragged, a new peg put in a string', o.chips === '1 · Разметка|2 · Чернозём|3 · Газон|4 · Полив' && o.cord && o.poly === 4 && o.poly2 === 5, JSON.stringify(o));
  check('lawn: the black topsoil tipped in heaps and raked level (a pit filled), the turf, the sprinkler', o.soil && o.pitFilled && o.top === 4 && o.grass && o.water, JSON.stringify(o));
  check('lawn: black topsoil tipped by hand in a heap — «Газон» rakes it level first, the turf and the sprinkler go on it', o.second && o.byHand?.grass && o.byHand.bump < 60 && o.byHand.water, JSON.stringify(o.byHand));
  check('lawn: a triangle — the slanted side cut along the string, not in steps of squares', o.tri && Math.abs(o.tri.ratio - 1) < 0.01 && o.tri.clipped > 10 && o.tri.outside === 0, JSON.stringify(o.tri));
  check('lawn: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2h. Plants and garden lights: every kind goes in (a pot set down, no hole), its model comes, a lamp glows ----
if (want("2h")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, land = wt.land, o = {};
    const { PLANTS } = await import('/src/world/plants.js');
    const run = () => { for (let i = 0; i < 8000 && tc.physJob; i++) tc.simulate(1 / 30); tc.simulate(0.05); };
    tc.ui.openGroup('landG'); Object.assign(tc.settings, { wallKind: 'land', landWhat: 'plant', plantKind: 'tree' }); tc.ui.refresh();
    tc.ui.navPath = ['land', 'plants']; o.groups = tc.ui.navNodes().list.map((c) => c.label).join('|');
    tc.ui.navPath = ['land', 'lights']; o.lgroups = tc.ui.navNodes().list.map((c) => c.label).join('|');
    const kinds = Object.keys(PLANTS).filter((k) => k !== 'hedge');
    o.plants = kinds.filter((k) => !PLANTS[k].light).length + 1; o.lights = kinds.filter((k) => PLANTS[k].light).length;
    kinds.forEach((k, i) => { tc.settings.plantKind = k; const x = -0.45 + (i % 7) * 0.15, z = -0.4 + Math.floor(i / 7) * 0.16; land._plantDown(new V(x, tc.terrain.heightAt(x, z), z)); run(); });
    o.n = tc.objects.all('plant').length; o.want = kinds.length;
    // a pot: no hole under it
    const pot = tc.objects.all('plant').find((q) => q.kind === 'aloe'); o.potLevel = Math.abs(tc.terrain.heightAt(pot.x, pot.z) - pot.g) < 1e-4;
    tc.renderer.render(tc.scene, tc.camera);
    // every model comes (meshes in it); a photographed lamp has its glass to glow
    const M = await import('/src/world/machines/models.js');
    o.bad = [];
    for (const k of kinds) {
      const P = PLANTS[k]; if (!P.model) continue;
      try { const { scene } = await M.loadModel(P.model); let n = 0; scene.traverse((q) => { if (q.isMesh) n++; }); if (!n) o.bad.push(k + ':empty'); if (P.light === 'model') { let g = 0; scene.traverse((q) => { if (q.isMesh && /glass|bulb/i.test(q.material?.name || '')) g++; }); if (!g) o.bad.push(k + ':noglass'); } } catch (err) { o.bad.push(k + ':' + err); }
    }
    // the exterior: every canopy built whole (nothing NaN, over the door, out of the wall), the photographed wall lights load
    { const Pm = await import('/src/world/porch.js'), T = await import('three'), Fl = await import('/src/world/facadeLights.js'); o.canopies = [];
      for (const k of Object.keys(Pm.CANOPIES)) { const c = Pm.canopyMesh({ style: k, o: [0, 0], nrm: [0, 1], u: [1, 0], y: 0.1, W: 1600, P: Pm.CANOPIES[k].P }); c.updateMatrixWorld(true); const b = new T.Box3().setFromObject(c); o.canopies.push(`${k}:${[b.min.z, b.max.z, b.min.y].every(Number.isFinite) && b.min.z > -0.01 && b.max.z > 0.09 && c.userData.parts.anchors.length >= 4 ? 'ok' : 'bad'}`); }
      o.wallModels = []; for (const [k, F] of Object.entries(Fl.FLIGHTS)) if (F.model) { try { const { scene } = await M.loadModel(F.model); let g = 0; scene.traverse((q) => { if (q.isMesh && /glass|bulb/i.test(q.material?.name || '')) g++; }); o.wallModels.push(k + (g ? '' : ':noglass')); } catch (err) { o.wallModels.push(k + ':' + err); } } }
    // night: the lamps' lenses glow
    const B = await import('/src/world/plants.js'); const g = B.plantBody('globe5'); let lens = null; g.traverse((q) => { if (q.userData.lens) lens = q; }); o.lens = !!lens;
    return o;
  });
  check('plants: 4 groups, ≥ 15 kinds; lights: 4 groups, ≥ 15 kinds', o.groups === 'Деревья|Кустарники|Цветы и клумбы|В кашпо' && o.lgroups === 'У дорожки|Подсветка|Декоративные|Фонарные столбы' && o.plants >= 15 && o.lights >= 15, JSON.stringify(o));
  check('plants: every kind planted or set (a pot with no hole), every model loads, a lamp has its lens', o.n === o.want && o.potLevel && !o.bad.length && o.lens, JSON.stringify(o));
  check('exterior: 5 canopies built whole, 4 photographed wall lights with glass that glows', o.canopies?.length === 5 && o.canopies.every((q) => q.endsWith(':ok')) && o.wallModels?.length === 4 && o.wallModels.every((q) => !q.includes(':')), JSON.stringify([o.canopies, o.wallModels]));
  check('plants: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2i. Machines («Техника»): the loader in an area into the truck; the excavator digs and tips; the truck out to the tip ----
if (want("2i")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, mt = tc.machineTool, t = tc.terrain, o = {}, M = 1 / 10.4651;
    const G = (x, z) => new V(x, t.heightAt(x, z), z), frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); };
    tc.setTool('machine'); tc.ui.navPath = ['machines']; tc.ui.refresh();
    o.chips = tc.ui.navNodes().list.map((c) => c.label).join('|');
    await mt.ensure(); frames(5);
    // a heap and a pit in the area
    const g0 = t.heightAt(0.0, 0.15);
    t.deposit(-0.05, 0.12, 1.2 / 1146, 0.8 * M, 0, 0); for (let i = 0; i < 40000 && t.active; i++) t.relax(1);
    t.scoop(0.12, 0.22, 0.25 * M, g0 - 0.15 * M, g0 + 1, () => true, 3); t._touch(0, 0, t.rx, t.rz);
    o.bumpBefore = Math.round((t.heightAt(-0.05, 0.12) - g0) / M * 1000);
    mt.down(G(-0.25, -0.05)); mt.move(G(0.25, 0.35)); mt.up();
    o.area = !!mt.area; o.state = mt.state;
    let k = 0; for (; k < 90000 && (mt.state !== 'idle' || mt.area); k++) { tc.simulate(1 / 30); if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    o.steps = k; o.hauled = +((mt.recOf('truck')?.hauled || 0) + (mt.recOf('truck')?.load || 0) * 3).toFixed(2);
    const hs = []; for (let x = -0.2; x <= 0.2; x += 0.02) for (let z = 0.0; z <= 0.3; z += 0.02) hs.push(t.heightAt(x, z)); hs.sort((a, b) => a - b);
    o.spread = Math.round((hs[Math.floor(hs.length * 0.95)] - hs[Math.floor(hs.length * 0.05)]) / M * 1000);
    o.pit = Math.round((t.heightAt(0.12, 0.22) - g0) / M * 1000);
    // the excavator: in, the boom down into the ground, the bucket curled in — it fills; up, opened — empty
    mt.enter('excavator'); for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
    o.exc = mt.driving && mt.drv === 'excavator'; const E = mt.exc;
    // (the owner, 2026-11-19: «the bucket opens too far and does not close all the way» — a 20 t machine's (the realist): open
    // 40–50° past the stick's line, closed 115–125° to the cab, through a four-bar linkage: the links' lengths fixed, the rod in its
    // barrel, no two links near a straight line, the common pin never jumping)
    { const W = (n) => new V().setFromMatrixPosition(n.matrixWorld), cb = E.cyl.find((c) => c.b.name === 'cyl_bucket_b'), keep = [E.curl, E.curlGoal], sc = E.stickP.getWorldScale(new V()).x;
      const ang = () => { E.root.updateMatrixWorld(true); const a = W(E.bucketP).sub(W(E.stickP)).normalize(), c = E.teethWorld(new V()).sub(W(E.bucketP)).normalize(), side = new V().setFromMatrixColumn(E.house.matrixWorld, 0); return Math.sign(side.dot(a.clone().cross(c))) * Math.acos(Math.max(-1, Math.min(1, a.dot(c)))) * 180 / Math.PI; };
      const k = E._lk, rows = []; let prevC = null, jump = 0, mono = true, prevL = -1, lk = 180, rodA = 180;
      for (let i = 0; i <= 160; i++) { E.curl = E.curlGoal = E.lim.curl[0] + (E.lim.curl[1] - E.lim.curl[0]) * i / 160; E._apply(); E.root.updateMatrixWorld(true);
        const L = W(cb.b).distanceTo(W(cb.r)) / sc; if (L <= prevL) mono = false; prevL = L;
        if (k) { const C = W(k.pinC), I = W(k.pinI), P = W(k.pinP); if (prevC) jump = Math.max(jump, C.distanceTo(prevC) / sc); prevC = C; rows.push([I.distanceTo(C) / sc, C.distanceTo(P) / sc, W(E.bucketP).distanceTo(P) / sc, W(cb.r).distanceTo(C) / sc]);
          const a1 = I.clone().sub(C), a2 = P.clone().sub(C), g = a1.angleTo(a2) * 180 / Math.PI; lk = Math.min(lk, g, 180 - g);
          const rd = W(cb.b).sub(C), g1 = rd.angleTo(a1) * 180 / Math.PI, g2 = rd.angleTo(a2) * 180 / Math.PI; rodA = Math.min(rodA, g1, 180 - g1, g2, 180 - g2); }   // (the realist: the rod not along either link — it would hold the bucket on nothing)
        if (i === 0) o.curlOpen = +(-ang()).toFixed(1); if (i === 160) o.curlShut = +ang().toFixed(1); if (i === 0) o.rodMin = +L.toFixed(3); if (i === 160) o.rodMax = +L.toFixed(3); }
      const spread = (j) => rows.length ? Math.max(...rows.map((r) => r[j])) - Math.min(...rows.map((r) => r[j])) : 1;
      o.linkage = { linked: !!k, mono, jump: +jump.toFixed(3), lk: +lk.toFixed(1), rodA: +rodA.toFixed(1), idler: +spread(0).toFixed(4), hlink: +spread(1).toFixed(4), arm: +spread(2).toFixed(4), rodOnPin: +(rows.length ? Math.max(...rows.map((r) => r[3])) : 1).toFixed(4), barrel: [+Math.max(cb.Lb, cb.Lr).toFixed(3), +(cb.Lb + cb.Lr - 0.12 * cb.Lb).toFixed(3)] };
      E.curl = keep[0]; E.curlGoal = keep[1]; E._apply(); }
    o.btns = [...document.querySelectorAll('#mbtns button')].map((b) => b.textContent).join('|');
    // a dig as a driver does it: the stick out, the bucket's teeth turned down, the boom down into the ground
    // (the teeth lead: it cuts), the bucket curled in — full, as much as came out of the ground; up, opened —
    // empty; then pressed down on the ground with the bucket open (nothing cuts): it does not go in, the
    // machine's front comes up on its tracks instead
    const soilV = () => { let v = 0; for (let i = 0; i < t.nat.length; i++) v += t.nat[i] + t.loose[i]; return v * t.cellArea; }, dug0 = soilV();
    const go = (n, l, r) => { mt.joystick('l', ...l); mt.joystick('r', ...r); frames(n); mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); frames(3); };
    // (the realist: a push measured in the band the bucket went through, over its own underside there — not over the whole heap.
    // Each cell its points passed over: the lowest of them; what stood over that before, what stands over it after)
    const band = { start() { this.h0 = new Float32Array(t.nat.length); for (let i = 0; i < t.nat.length; i++) this.h0[i] = t.nat[i] + t.loose[i]; this.u = new Map(); },
      see() { for (const q of [...(E.pushPoints ? E.pushPoints() : []), ...E.hardPoints(), E.teethWorld(new V())]) { if (!t.inside(q.x, q.z)) continue; const i = t.index(q.x, q.z); if (q.y < (this.u.get(i) ?? Infinity)) this.u.set(i, q.y); } },
      left() { let a = 0, b = 0; for (const [i, y] of this.u) { a += Math.max(0, this.h0[i] - y); b += Math.max(0, t.nat[i] + t.loose[i] - y); } return { before: +(a * t.cellArea / (M * M * M)).toFixed(3), share: +(b / Math.max(1e-12, a)).toFixed(2) }; } };
    const goB = (n, l, r) => { mt.joystick('l', ...l); mt.joystick('r', ...r); for (let i = 0; i < n; i++) { tc.simulate(1 / 30); band.see(); } mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); frames(3); };
    go(60, [0, -1], [0, 0]); go(12, [0, 0], [-1, 0]); go(40, [0, 0], [0, 1]);
    const teeth = E.teethWorld(new V()); o.teethLow = teeth.y < t.heightAt(teeth.x, teeth.z) + 0.3 * M;
    go(40, [0, 1], [0, 0]); go(40, [0, 1], [-1, 0]); go(30, [0, 0], [-1, 0]);
    o.full = +E.load.toFixed(2);
    { const inB = mt.digG.load * t.cellArea, out = dug0 - soilV(); o.inBucket = +(inB / Math.max(1e-12, out)).toFixed(2); }
    // (lifted curled in, it keeps what it holds — nothing runs out till it is tipped; the soil in it crowned and lumpy,
    // not a level plane)
    { const l0 = E.load; go(60, [0, 0], [0, -1]); o.carried = +(E.load / Math.max(1e-9, l0)).toFixed(2);
      E._fill(E.load); const gp = E.soil.geometry.attributes.position, up = E._upLocal(), hs = []; for (let i = 0; i < gp.count; i++) hs.push(gp.getY(i) * up[0] + gp.getZ(i) * up[1]); hs.sort((a, b) => a - b);
      const top = hs.slice(Math.floor(hs.length * 0.7)); o.crown = +((top[top.length - 1] - top[0]) / E.chord).toFixed(2); }
    go(70, [0, 0], [1, 0]); frames(30);
    o.after = +E.load.toFixed(2);
    // (a crumb off the lip falls as things fall: 2 m in ~0,65 s — not in a frame or two, seen hanging still)
    { const P = tc.particles; P.emit(new V(0, t.heightAt(0, 0) + 2 * M, 0), new V(0, 0, 0), 0, 0.003, 0, 0, 0, true); const it = P.items[P.items.length - 1];
      for (let i = 0; i < 12; i++) tc.simulate(1 / 30); o.fallAt04 = P.items.includes(it); for (let i = 0; i < 24; i++) tc.simulate(1 / 30); o.fallAt12 = !P.items.includes(it); }
    { let deepest = 0; mt.joystick('r', 0, 1); for (let i = 0; i < 60; i++) { tc.simulate(1 / 30); for (const q of E.hardPoints()) if (t.inside(q.x, q.z)) deepest = Math.max(deepest, t.firmAt(q.x, q.z) - q.y); }   /* (into the firm ground: a loose layer on it is pushed aside) */
      o.heave = +E.heave.toFixed(3); mt.joystick('r', 0, 0); frames(5); o.deepest = +(deepest / M * 1000).toFixed(0); }
    // (the owner, 2026-11-16: the bucket's back, bottom and sides shove loose heaps — slewed into one each way, it moves it)
    go(8, [0, 0], [0, -1]);   // (the bucket lifted off the ground a little: pressed down on it, it would not slew — it bears on the firm ground)
    { // (lifted just clear of the firm ground along its way — in a dug hole its sides would hold it, as they should)
      const low = () => Math.min(E.teethWorld(new V()).y, ...E.hardPoints().map((q) => q.y));
      const lowest = () => { let m = E.teethWorld(new V()); for (const q of E.hardPoints()) if (q.y < m.y) m = q; return m; };   // (the heaps on the arc its lowest point goes — not the teeth's: curled, its bottom goes nearer in)
      const ring = () => { const b = lowest(), c = E.root.position, rx = b.x - c.x, rz = b.z - c.z, rl = Math.hypot(rx, rz) || 1; return [b, -rz / rl, rx / rl]; };
      const rim = () => { const [b, tx, tz] = ring(); let m = -Infinity; for (let s = -1.4; s <= 1.4; s += 0.2) m = Math.max(m, t.firmAt(b.x + tx * s * M, b.z + tz * s * M)); return m; };
      for (let k = 0; k < 120 && low() < rim() + 0.04 * M; k++) { mt.joystick("r", 0, -0.3); frames(1); } mt.joystick("r", 0, 0); frames(3);
      const [b, tx, tz] = ring(), hp = (s) => ({ x: b.x + tx * s * 1.1 * M, z: b.z + tz * s * 1.1 * M });
      const near = (q) => { let v = 0; for (let iz = 0; iz < t.nz; iz++) for (let ix = 0; ix < t.nx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (Math.hypot(x - q.x, z - q.z) < 0.35 * M) v += t.loose[iz * t.nx + ix]; } return v; };
      const A = hp(1), B = hp(-1);
      for (const H of [A, B]) { const r = 0.4 * M, ht = low() - t.firmAt(H.x, H.z) + 0.35 * M; t.deposit(H.x, H.z, ht * 2 * Math.PI * r * r, r, 0); }   // (each heap well over the bucket's bottom — its round underside passes a heap's middle ~0,25 m over its lowest point: it goes through them)
      frames(5);
      o.pushLift = +((low() - rim()) / M).toFixed(2);
      mt._pushStat = 0; o.heapTop = +((t.heightAt(A.x, A.z) - t.firmAt(A.x, A.z)) / M).toFixed(2); o.lowRel = +((low() - t.firmAt(A.x, A.z)) / M).toFixed(2);
      const top = (H) => (t.heightAt(H.x, H.z) - t.firmAt(H.x, H.z)) / M, lowA = (low() - t.firmAt(A.x, A.z)) / M, lowB = (low() - t.firmAt(B.x, B.z)) / M, tA0 = top(A), tB0 = top(B);
      const a0 = near(A), b0 = near(B), s0 = E.swing;
      // (the bucket's underside where it went over each heap's middle: slewed sideways, its round bottom passes there, not its lowest point)
      const pass = { A: Infinity, B: Infinity }, seen = () => { for (const q of [...(E.pushPoints ? E.pushPoints() : []), ...E.hardPoints()]) for (const [k, H] of [['A', A], ['B', B]]) if (Math.hypot(q.x - H.x, q.z - H.z) < 0.12 * M) pass[k] = Math.min(pass[k], q.y); };
      const goS = (n, lx) => { mt.joystick('l', lx, 0); for (let i = 0; i < n; i++) { tc.simulate(1 / 30); seen(); band.see(); } mt.joystick('l', 0, 0); frames(3); };
      band.start(); goS(45, 1); const s1 = E.swing; goS(90, -1); const s2 = E.swing; o.slewBand = band.left();
      o.passOver = [+((pass.A - t.firmAt(A.x, A.z)) / M).toFixed(2), +((pass.B - t.firmAt(B.x, B.z)) / M).toFixed(2)];
      o.push = { tA: [+tA0.toFixed(2), +top(A).toFixed(2), +lowA.toFixed(2)], tB: [+tB0.toFixed(2), +top(B).toFixed(2), +lowB.toFixed(2)], pushed: +((mt._pushStat || 0) * t.cellArea / (M * M * M)).toFixed(3), low: +((low() - t.firmAt(A.x, A.z)) / M).toFixed(2), top: +((t.heightAt(A.x, A.z) - t.firmAt(A.x, A.z)) / M).toFixed(2), bad: mt._bad, a: +(near(A) / Math.max(1e-12, a0)).toFixed(2), b: +(near(B) / Math.max(1e-12, b0)).toFixed(2), sw1: +(s1 - s0).toFixed(2), sw2: +(s2 - s1).toFixed(2) };
      // (the owner, 2026-11-17: its back went through a heap — the stick out, the bucket's back first, shoves it on)
      { const [bb] = ring(), cc = E.root.position, rx = bb.x - cc.x, rz = bb.z - cc.z, rl = Math.hypot(rx, rz) || 1, H = { x: bb.x + rx / rl * 0.9 * M, z: bb.z + rz / rl * 0.9 * M };
        const r = 0.45 * M, ht = low() - t.firmAt(H.x, H.z) + 0.6 * M; t.deposit(H.x, H.z, ht * 2 * Math.PI * r * r, r, 0); frames(3);   // (its top well over the bucket's bottom all the way: the stick's arc lifts it)
        // (where the heap's mass is along the way out, within 1,5 m of it — shoved on, it moves out; gone through, it stays)
        const ux = rx / rl, uz = rz / rl, mid = () => { let m = 0, w = 0; for (let iz = 0; iz < t.nz; iz++) for (let ix = 0; ix < t.nx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (Math.hypot(x - H.x, z - H.z) > 1.5 * M) continue; const l = t.loose[iz * t.nx + ix]; m += l; w += l * ((x - H.x) * ux + (z - H.z) * uz); } return w / Math.max(1e-12, m) / M; };
        const h0 = top(H), n0 = near(H), c0 = mid(), tp0 = E.teethWorld(new V()); mt._pushStat = 0; band.start(); goB(30, [0, -1], [0, 0]); o.backBand = band.left(); const tp1 = E.teethWorld(new V()), trav = ((tp1.x - tp0.x) * ux + (tp1.z - tp0.z) * uz) / M;
        o.back = { band: o.backBand, travel: +trav.toFixed(2), shift: +(mid() - c0).toFixed(2), h0: +h0.toFixed(2), h1: +top(H).toFixed(2), kept: +(near(H) / Math.max(1e-12, n0)).toFixed(2), pushed: +((mt._pushStat || 0) * t.cellArea / (M * M * M)).toFixed(3), low: +((low() - t.firmAt(H.x, H.z)) / M).toFixed(2) }; }
        { frames(30);   // (still first: let go, its joints ease on to their goal for a while)
          const ft = t._stops.get('excBucket') || [], lv = () => { let v = 0; for (const c of ft) v += t.loose[c]; return v; }, v0 = lv(); frames(60); o.stand = { cells: ft.length, grew: +((lv() - v0) / Math.max(1e-12, v0)).toFixed(3), still: t._stops.has('excBucket') }; }
        // (and driven into a heap, the bucket low before it: its back shoves it on — the owner's case)
        { E.swing = E.swingGoal = 0; E.update(0); frames(2);   // (the arm straight ahead of the tracks)
          const tp = E.teethWorld(new V()), sg = Math.sign((tp.x - E.x) * Math.cos(E.yaw) - (tp.z - E.z) * Math.sin(E.yaw)) || 1, fx = Math.cos(E.yaw) * sg, fz = -Math.sin(E.yaw) * sg, lo = low(), D = { x: tp.x + fx * 0.8 * M, z: tp.z + fz * 0.8 * M }, r2 = 0.8 * M, h2 = lo - t.firmAt(D.x, D.z) + 0.8 * M;
          const looseKeep = t.loose.slice(), eKeep = [E.x, E.z, E.yaw];   // (put back after: the tests that follow dig here)
          t.deposit(D.x, D.z, h2 * 2 * Math.PI * r2 * r2, r2, 0); frames(3);
          const mid2 = () => { let m = 0, w = 0; for (let iz = 0; iz < t.nz; iz++) for (let ix = 0; ix < t.nx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (Math.hypot(x - D.x, z - D.z) > 1.8 * M) continue; const l = t.loose[iz * t.nx + ix]; m += l; w += l * ((x - D.x) * fx + (z - D.z) * fz); } return w / Math.max(1e-12, m) / M; };
          const zone = (lo2, hi2, side = 1.5) => { let v = 0; for (let iz = 0; iz < t.nz; iz++) for (let ix = 0; ix < t.nx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz), a = ((x - D.x) * fx + (z - D.z) * fz) / M, c = Math.abs((x - D.x) * -fz + (z - D.z) * fx) / M; if (a >= lo2 && a < hi2 && c < side) v += t.loose[iz * t.nx + ix]; } return v * t.cellArea / (M * M * M); };
          const zb0 = zone(-3, -0.3), zm0 = zone(-0.3, 0.3), zf0 = zone(0.3, 5), zs0 = zone(-3, 5, 3) - zone(-3, 5);
          const abv = () => { let v = 0; const hw = (E.bucketW || 0.1) / 2 / M; for (let iz = 0; iz < t.nz; iz++) for (let ix = 0; ix < t.nx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz), a = ((x - D.x) * fx + (z - D.z) * fz) / M, c = Math.abs((x - D.x) * -fz + (z - D.z) * fx) / M; if (a >= -0.8 && a < 0.2 && c < hw) v += Math.max(0, t.heightAt(x, z) - lo); } return +(v * t.cellArea / (M * M * M)).toFixed(3); }; const ab0 = abv();
          const d0 = mid2(), e0 = [E.x, E.z]; mt._pushStat = 0; mt.setExcMode('drive'); band.start(); mt.joystick('l', 0, -sg); for (let i = 0; i < 30; i++) { tc.simulate(1 / 30); band.see(); } mt.joystick('l', 0, 0); frames(3); mt.setExcMode('dig'); o.driveBand = band.left();
          o.drivePush = { band: o.driveBand, above: [ab0, abv()], gain: +(zone(0.3, 5) - zf0).toFixed(3), lost: +(zm0 - zone(-0.3, 0.3)).toFixed(3), zones: [zb0, zm0, zf0, zs0].map((v) => +v.toFixed(3)).join('/') + ' → ' + [zone(-3, -0.3), zone(-0.3, 0.3), zone(0.3, 5), zone(-3, 5, 3) - zone(-3, 5)].map((v) => +v.toFixed(3)).join('/'), sg, ahead: +(Math.hypot(tp.x - E.x, tp.z - E.z) / M).toFixed(2), low: +((lo - t.firmAt(D.x, D.z)) / M).toFixed(2), shift: +(mid2() - d0).toFixed(2), drove: +(Math.hypot(E.x - e0[0], E.z - e0[1]) / M).toFixed(2), pushed: +((mt._pushStat || 0) * t.cellArea / (M * M * M)).toFixed(3) };  t.loose.set(looseKeep); t._touch(0, 0, t.rx, t.rz); E.place(t, ...eKeep); frames(3); }
        // (the owner, 2026-11-19: the bucket curled, lowered, the house slewed so its SIDE shoves a heap — it «levels, the soil goes
        // somewhere, and comes in through its walls». In the plot's middle (by its edge the shoved soil has nowhere to go), each way:
        // no more than 0,3 m of loose soil over any point of its shell while it shoves (build 319: 0,57–1,48), none lost, none taken in)
        { const keepE = [E.x, E.z, E.yaw], keepJ = ['swing', 'boom', 'stick', 'curl'].map((k) => [E[k], E[k + 'Goal']]), looseKeep = t.loose.slice(), g = mt.digG;
          const vol = () => { let v = 0; for (let i = 0; i < t.loose.length; i++) v += t.loose[i]; return v * t.cellArea / (M * M * M); };
          const poke = () => { let w = 0; for (const q of [...(E.pushPoints ? E.pushPoints() : []), ...E.hardPoints()]) if (t.inside(q.x, q.z)) { const i = t.index(q.x, q.z); w = Math.max(w, Math.min(t.heightAt(q.x, q.z) - q.y, t.loose[i])); } return w / M; };
          // (the owner, 2026-11-19, step by step: the closed bucket down on the ground, 3 m³ of sand beside it one side, 3 m³ of crushed
          // stone the other, slewed into each: build 320 raked thin furrows, the heaps' middles went 0,24 / 0,09 m, 0,5–0,7 m of soil over
          // its shell. The realist: one band, 45–60 % of a heap ahead as a windrow, nothing through its steel, none lost)
          o.slewSide = [];
          { t.loose.set(looseKeep); t._touch(0, 0, t.rx, t.rz); E.place(t, -8 * M, -6 * M, 0); E.swing = E.swingGoal = 0; E.curl = E.curlGoal = E.lim.curl[1]; E.stick = E.stickGoal = 0; frames(2);   // (on ground not dug by the tests before — inside the plot all round)
            { let lo2 = E.lim.boom[0], hi2 = E.lim.boom[1]; for (let k = 0; k < 30; k++) { const b2 = (lo2 + hi2) / 2; E.boom = E.boomGoal = b2; E._apply(); const q = E.teethWorld(new V()); if (low() - t.firmAt(q.x, q.z) > 0.01 * M) hi2 = b2; else lo2 = b2; } }   // (down on the ground)
            frames(5); g.carry?.fill?.(0); g.load = 0;
            const m0 = E.mouthWorld(new V()), c = E.root.position, rx = m0.x - c.x, rz = m0.z - c.z, rl = Math.hypot(rx, rz) || 1, tx = -rz / rl, tz = rx / rl;
            const s0 = E.swing; E.swing = s0 - 0.05; E._apply(); const m1 = E.mouthWorld(new V()); E.swing = s0; E._apply(); const sgn = Math.sign((m1.x - m0.x) * tx + (m1.z - m0.z) * tz) || 1;   // (lx = +1 slews toward +t when sgn = 1)
            const v3 = 3 * M * M * M; t.deposit(m0.x + tx * 1.4 * M, m0.z + tz * 1.4 * M, v3, 0.9 * M, 0, 1); t.deposit(m0.x - tx * 1.4 * M, m0.z - tz * 1.4 * M, v3, 0.9 * M, 0, 3);   // (sand at +t, crushed stone at −t)
            for (let i = 0; i < 40000 && t.active; i++) t.relax(1); t._touch(0, 0, t.rx, t.rz); frames(5);
            const side = (sd) => { let v = 0, w = 0; for (let iz = 0; iz < t.nz; iz++) for (let ix = 0; ix < t.nx; ix++) { const l = t.loose[iz * t.nx + ix]; if (l <= 0 || Math.hypot(t.toWorldX(ix) - m0.x, t.toWorldZ(iz) - m0.z) > 4 * M) continue; const d = (t.toWorldX(ix) - m0.x) * tx + (t.toWorldZ(iz) - m0.z) * tz;   /* (only these two heaps: within 4 m — the tests before left spoil about the plot) */ if (d * sd > 0) { v += l; w += l * d * sd; } } return { v: v * t.cellArea / (M * M * M), mid: w / Math.max(1e-12, v) / M }; };
            // (the bucket's room sampled here, from its section — not by the code under test)
            const roomL = []; { const sec = E.sec || []; if (sec.length) { let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [y, z] of sec) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
              const inP = (y, z) => { let c = false; for (let i = 0, j = sec.length - 1; i < sec.length; j = i++) { const [yi, zi] = sec[i], [yj, zj] = sec[j]; if ((zi > z) !== (zj > z) && y < (yj - yi) * (z - zi) / (zj - zi) + yi) c = !c; } return c; };
              for (let a2 = 1; a2 < 8; a2++) for (let b2 = 1; b2 < 8; b2++) { const y = y0 + (y1 - y0) * a2 / 8, z = z0 + (z1 - z0) * b2 / 8; if (inP(y, z)) for (let k = -2; k <= 2; k++) roomL.push(new V((E.secX || 0) + (E.secW || 0) * 0.4 * k / 2, y, z)); } } }
            const roomPts = () => { E.root.updateMatrixWorld(true); return roomL.map((q) => q.clone().applyMatrix4(E.bucketP.matrixWorld)); };
            for (const [sd, n2, name] of [[1, 75, 'sand'], [-1, 150, 'stone']]) {
              const b0 = side(sd), v0 = vol(), L0 = g.load, sw0 = E.swing; let pk = 0;
              // (the bucket's own room: how much of it is under the ground's surface — the owner: «the sand shows inside the shut bucket»)
              const room = () => { const P = roomPts(); let n = 0, m = 0; for (const q of P) { if (!t.inside(q.x, q.z)) continue; n++; if (t.heightAt(q.x, q.z) > q.y + 0.02 * M) m++; } return n ? m / n : 0; };
              // (the windrow against its leading wall no higher than its rim + 0,15 m; the band it went through cleared — the realist)
              const rimY = () => { let m = -Infinity; for (const q of (E.pushPoints ? E.pushPoints() : E.hardPoints())) m = Math.max(m, q.y); return m; };
              const nearTop = () => { let m = -Infinity; for (const q of (E.pushPoints ? E.pushPoints() : [])) { for (const [dx, dz] of [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) { const x = q.x + dx * M, z = q.z + dz * M; if (t.inside(x, z)) m = Math.max(m, t.heightAt(x, z)); } } return m; };
              let inR = 0, wr = -Infinity; band.start(); mt.joystick('l', sd * sgn, 0); for (let i = 0; i < n2; i++) { tc.simulate(1 / 30); band.see(); pk = Math.max(pk, poke()); if (i > 10) { inR = Math.max(inR, room()); wr = Math.max(wr, nearTop() - rimY()); } } mt.joystick('l', 0, 0); frames(10); const bandL = band.left();
              o.slewSide.push({ name, band: bandL, windrow: +(wr / M).toFixed(2), swung: +(E.swing - sw0).toFixed(2), moved: +(side(sd).mid - b0.mid).toFixed(2), over: +pk.toFixed(2), room: +inR.toFixed(2), lost: +((v0 - vol()) / Math.max(1e-9, v0)).toFixed(3), took: +((g.load - L0) * t.cellArea / (M * M * M)).toFixed(3) });
            }
            // (a bucket half full, shoving: what it carries stays — the room's clearing works on the ground, not on its load — the realist)
            { const hold = (R1) => R1; const cap0 = 0.4 / (t.cellArea / (M * M * M)); g.carry?.fill?.(0); g.carry[1] = cap0 * 0.5 * E.holdShare(); const H0 = g.load; mt.joystick('l', -sgn, 0); for (let i = 0; i < 40; i++) tc.simulate(1 / 30); mt.joystick('l', 0, 0); frames(5); o.halfLoad = { before: +(H0 * t.cellArea / (M * M * M)).toFixed(3), after: +(g.load * t.cellArea / (M * M * M)).toFixed(3) }; void hold; g.carry.fill(0); }
            // (the owner, 2026-11-19: shut, in the heap, drawn toward the cab — «it fills at once though it is shut»: a heap between the
            // bucket and the machine, the bucket drawn into it)
            { E.swing = E.swingGoal = 0; E.stick = E.stickGoal = -0.3; E.curl = E.curlGoal = E.lim.curl[1];
              { let lo2 = E.lim.boom[0], hi2 = E.lim.boom[1]; for (let k = 0; k < 30; k++) { const b2 = (lo2 + hi2) / 2; E.boom = E.boomGoal = b2; E._apply(); const q = E.teethWorld(new V()); if (low() - t.firmAt(q.x, q.z) > 0.02 * M) hi2 = b2; else lo2 = b2; } }
              frames(5); g.carry?.fill?.(0); g.load = 0;
              const mb = E.mouthWorld(new V()), cb = E.root.position, rb = Math.hypot(mb.x - cb.x, mb.z - cb.z) || 1, Hc = { x: mb.x - (mb.x - cb.x) / rb * 0.9 * M, z: mb.z - (mb.z - cb.z) / rb * 0.9 * M };
              // (a low heap — its top under the bucket's rim: drawn through it, shut, nothing goes in; a heap over its rim lifted through mouth
              // up carries out what is over its mouth — the column, gradually: that is how it is (the realist))
              t.deposit(Hc.x, Hc.z, 0.5 * M * M * M, 0.6 * M, 0, 1); for (let i = 0; i < 40000 && t.active; i++) t.relax(1); t._touch(0, 0, t.rx, t.rz); frames(3);
              let rimOver = -Infinity; for (const q of (E.mouthPoints ? E.mouthPoints() : [])) if (t.inside(q.x, q.z)) rimOver = Math.max(rimOver, t.heightAt(q.x, q.z) - q.y);
              const L1 = g.load, s1 = E.stick, mUp = E.mouthUp?.() ?? null; let inR = 0, stepMax = 0, lp = g.load; let cutF = 0; mt.joystick('l', 0, 1); for (let i = 0; i < 45; i++) { tc.simulate(1 / 30); if (mt._excCut) cutF++; stepMax = Math.max(stepMax, g.load - lp); lp = g.load; const P = roomPts(); let n = 0, m = 0; for (const q of P) { if (!t.inside(q.x, q.z)) continue; n++; if (t.heightAt(q.x, q.z) > q.y + 0.02 * M) m++; } inR = Math.max(inR, n ? m / n : 0); } mt.joystick('l', 0, 0); frames(5);
              o.shutPull = { rimOver: +(rimOver / M).toFixed(2), cutF, took: +((g.load - L1) * t.cellArea / (M * M * M)).toFixed(3), stepMax: +(stepMax * t.cellArea / (M * M * M)).toFixed(4), drawn: +(E.stick - s1).toFixed(2), room: +inR.toFixed(2), mUp: mUp == null ? null : +mUp.toFixed(2) };
              // (buried: a fresh heap over its mouth, its rim well under the heap's top — drawn toward the cab, it carries out what is over its
              // mouth, gradually)
              { t.loose.set(looseKeep); t._touch(0, 0, t.rx, t.rz); E.place(t, -8 * M, -6 * M, 0); E.swing = E.swingGoal = 0; E.stick = E.stickGoal = -0.3; E.curl = E.curlGoal = E.lim.curl[1];
                { let lo2 = E.lim.boom[0], hi2 = E.lim.boom[1]; for (let k = 0; k < 30; k++) { const b2 = (lo2 + hi2) / 2; E.boom = E.boomGoal = b2; E._apply(); const q = E.teethWorld(new V()); if (low() - t.firmAt(q.x, q.z) > 0.02 * M) hi2 = b2; else lo2 = b2; } }
                frames(5); g.carry?.fill?.(0); const mc = E.mouthWorld(new V()); t.deposit(mc.x, mc.z, 2.5 * M * M * M, 0.8 * M, 0, 1); for (let i = 0; i < 40000 && t.active; i++) t.relax(1); t._touch(0, 0, t.rx, t.rz); frames(3);
                let over = -Infinity; for (const q of (E.mouthPoints ? E.mouthPoints() : [])) if (t.inside(q.x, q.z)) over = Math.max(over, t.heightAt(q.x, q.z) - q.y);
                let st2 = 0, lp2 = g.load, L3 = g.load, cf2 = 0; mt.joystick('l', 0, 1); for (let i = 0; i < 45; i++) { tc.simulate(1 / 30); if (mt._excCut) cf2++; st2 = Math.max(st2, g.load - lp2); lp2 = g.load; } mt.joystick('l', 0, 0); frames(5);
                o.buriedPull = { over: +(over / M).toFixed(2), cutF: cf2, took: +((g.load - L3) * t.cellArea / (M * M * M)).toFixed(3), stepMax: +(st2 * t.cellArea / (M * M * M)).toFixed(4) }; g.carry?.fill?.(0); }
            } }
          g.load = 0; g.carry?.fill?.(0); t.loose.set(looseKeep); t._touch(0, 0, t.rx, t.rz); E.place(t, ...keepE); ['swing', 'boom', 'stick', 'curl'].forEach((k, n) => { E[k] = keepJ[n][0]; E[k + 'Goal'] = keepJ[n][1]; }); frames(3); } }
    // (the owner: a drop of concrete on the ground stays a dab — not a pillar down when dug round; a bucket takes it whole)
    { const LV = tc.lumpView, mod = await import('./src/world/lumps.js'), b = E.teethWorld(new V()), i0 = t.index(b.x + 1.2 * M, b.z), nx = t.nx, ids = [];
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const i = i0 + dz * nx + dx; t.orig[i] = t.nat[i]; t.cSpill[i] = 1; t.conc[i] = 0.05 * M; t.cTime[i] = (tc.clock || 0) - 400; ids.push(i); }   /* (a spill on the ground's own level) */
      t._concTouch(0, 0, t.rx, t.rz);
      const made = mod.scanLumps(tc), r = made.length && tc.objects.get(made[0]);
      o.lump = { made: made.length, concLeft: ids.filter((i) => t.conc[i] > 1e-6).length };
      if (r) { LV.update(1 / 30); const y0 = LV.meshes.get(r.id).position.y;
        for (const i of ids) t.nat[i] -= 0.5 * M; t._touch(0, 0, t.rx, t.rz); for (let k = 0; k < 40; k++) LV.update(1 / 30);
        o.lump.fell = +((y0 - LV.meshes.get(r.id).position.y) / M).toFixed(2);
        // (the bucket's lip at it, scooping: taken; opened: let go, it falls)
        // (its middle 0,15 m behind the lip — the teeth under more than half of it: the realist, 386 — taken only so)
        // (the bucket really curled under it: with the teeth straight down, as the test left it, there is no floor for a piece to lie on — 437)
        const kc = E.curl; E.curl = E.curlGoal = 0.3; E._apply(); b.copy(E.teethWorld(new V()));
        const mo = E.mouthWorld(new V()), dl = Math.hypot(mo.x - b.x, mo.z - b.z) || 1, bx2 = b.x + (mo.x - b.x) / dl * 0.15 * M, bz2 = b.z + (mo.z - b.z) / dl * 0.15 * M;
        tc.objects.update(r.id, { x: bx2, z: bz2 }); for (let k = 0; k < 40; k++) LV.update(1 / 30); const m = LV.meshes.get(r.id); m.position.y = b.y - 0.05 * M;
        mt._excCut = true; mt._lumps(); o.lump.held = LV.held?.id === r.id;
        mt._excCut = false; E.curl = E.curlGoal = -1.0; E._apply(); for (let k = 0; k < 90 && LV.held; k++) mt._lumps(1 / 30); o.lump.dropped = !LV.held && tc.objects.get(r.id)?.at === 'ground'; E.curl = E.curlGoal = kc; mt._excCut = false;
        // (sand tipped over it: it stays under it, unseen — not floated up onto the heap's top)
        for (let k = 0; k < 90; k++) LV.update(1 / 30); const q = tc.objects.get(r.id), ly = LV.meshes.get(r.id).position.y, h = mod.lumpSize(q).h;
        frames(2);   // (a frame of the game first; the bucket standing in the ground keeps its footprint — what is tipped there lands all the same)
        t.deposit(q.x, q.z, 0.4 * M * M * M, 0.5 * M, 0, 1); for (let k = 0; k < 20; k++) LV.update(1 / 30);
        o.lump.buried = LV.meshes.get(r.id).position.y <= ly + 0.002 * M && ly + h < t.heightAt(q.x, q.z);
        tc.objects.remove(r.id); }
      // (a big dab — 1 × 1 m: one piece till it is broken; how it breaks — section 2q)
      { const ids2 = []; for (let dz = -16; dz <= 16; dz++) for (let dx = -16; dx <= 16; dx++) { const i = i0 + 40 + dz * nx + dx; t.orig[i] = t.nat[i]; t.cSpill[i] = 1; t.conc[i] = 0.06 * M; t.cTime[i] = (tc.clock || 0) - 400; ids2.push(i); }
        const big = mod.scanLumps(tc); o.lump.big = big.length;
        if (big.length === 1) { const ps = mod.breakLump(tc, big[0], 0.35 * M), sz = ps.map((id) => mod.lumpSize(tc.objects.get(id)));
          o.lump.pieces = ps.length; o.lump.maxR = +(Math.max(...sz.map((q) => q.r)) / M).toFixed(2); o.lump.spread = +(Math.max(...sz.map((q) => q.area)) / Math.min(...sz.map((q) => q.area))).toFixed(1); for (const id of ps) tc.objects.remove(id); } } }

    mt.setExcMode('drive'); const x0 = E.x, z0 = E.z; mt.joystick('l', 0, -1); frames(45); mt.joystick('l', 0, 0); frames(5); o.drove = Math.hypot(E.x - x0, E.z - z0) > 0.3 * M;
    // (the owner: it drove through the loader with the truck about — every other machine stops it)
    if (mt.loader?.loaded) { const dx = (E.x - x0), dz = (E.z - z0), l = Math.hypot(dx, dz) || 1, L = mt.loader; L.root.visible = true;
      L.place(t, E.x + dx / l * 4.6 * M, E.z + dz / l * 4.6 * M, E.yaw); const e0 = [E.x, E.z]; mt.joystick('l', 0, -1); frames(150); mt.joystick('l', 0, 0); frames(3);
      o.block = { moved: +(Math.hypot(E.x - e0[0], E.z - e0[1]) / M).toFixed(2), clear: mt._fits('excavator', E.x, E.z, E.yaw), truckOn: !!mt.truck?.root.visible }; }
    // (a site thing in its way — a pallet of blocks: it stops at it too, the owner)
    { const dx = Math.cos(E.yaw), dz = -Math.sin(E.yaw), sg = o.block ? 1 : 1; if (mt.loader?.loaded) mt.loader.place(t, E.x - dx * 9 * M, E.z - dz * 9 * M, E.yaw);
      mt.joystick('l', 0, -1); frames(4); mt.joystick('l', 0, 0); frames(2); const d0 = [E.x, E.z]; frames(1);
      const fx = E.x - x0, fz = E.z - z0, fl = Math.hypot(fx, fz) || 1;
      const pr = tc.objects.add({ type: 'siteprop', kind: 'pallet', x: +(E.x + fx / fl * 4.2 * M).toFixed(5), z: +(E.z + fz / fl * 4.2 * M).toFixed(5), yaw: 0 }); tc.siteProps?.update?.(0); frames(2);
      const e1 = [E.x, E.z]; mt.joystick('l', 0, -1); frames(150); mt.joystick('l', 0, 0); frames(3);
      o.prop = { moved: +(Math.hypot(E.x - e1[0], E.z - e1[1]) / M).toFixed(2), clear: mt._fits('excavator', E.x, E.z, E.yaw) }; tc.objects.remove(pr.id); }
    // (the owner: the loader and the truck drove through its boom and bucket — the arm stops them where it is low; swung away, the
    // same spot is free)
    { const set = (sw, bm) => { for (const [k, v] of [['swing', sw], ['boom', bm], ['stick', 0.3], ['curl', 0]]) E[k] = E[k + 'Goal'] = v; E.update(0); E.root.updateMatrixWorld(true); };
      let bm = 0, lowY = Infinity; for (const b of [-0.4, -0.2, 0, 0.2, 0.4]) { set(0, b); const y = E.teethWorld(new V()).y; if (y < lowY) { lowY = y; bm = b; } }
      set(0, bm); const p = E.teethWorld(new V()), c = new V().setFromMatrixPosition(E.bucketP.matrixWorld), q = { x: (p.x + c.x) / 2, z: (p.z + c.z) / 2 };
      // (the arm itself, not the ground there — that spot may be in a hole the dig test left: _fits would refuse it anyway)
      const low = mt._armOver('loader', q.x, q.z), lowT = mt._armOver('truck', q.x, q.z), inFits = mt._fits('loader', q.x, q.z, 0) === false;
      set(Math.PI, bm); const away = mt._armOver('loader', q.x, q.z);
      for (const b of [0.9, 1.1, 1.3]) set(0, b); const lifted = Math.min(...mt._armSegs().map(([a, c]) => Math.min(a.y, c.y))) - t.heightAt(q.x, q.z) > 3.6 * M ? mt._armOver('loader', q.x, q.z) : null;
      set(0, 0); o.arm = { low, lowT, inFits, away, lifted, h: +((lowY - t.heightAt(q.x, q.z)) / M).toFixed(2) }; }
    // (the realist: the excavator's own arm swung into a standing truck — its bucket stops at the cab and the body's side; a tipped body
    // stands higher than a level one)
    if (mt.truck?.loaded) { mt.setExcMode('dig'); const T = mt.truck, keepT = [T.x, T.z, T.yaw, T.root.visible]; T.root.visible = true;   // (the slew: in «Копание», not «Ход»)
      const pen = () => { let w = 0; mt._mbT = null; for (const q of [...E.hardPoints(), E.teethWorld(new V())]) for (const b of mt._machBoxes()) { const dx = q.x - b.x, dz = q.z - b.z; if (Math.abs(dx * b.ux + dz * b.uz) < b.hl && Math.abs(-dx * b.uz + dz * b.ux) < b.hw && q.y < b.top && q.y > b.bot) w = Math.max(w, Math.min(b.top - q.y, b.hw - Math.abs(-dx * b.uz + dz * b.ux))); } return w / M; };
      for (const [k, v] of [['swing', 0], ['boom', 0.1], ['stick', 0.3], ['curl', 0]]) E[k] = E[k + 'Goal'] = v; E.update(0); frames(2);
      const tp = E.teethWorld(new V()), r = Math.hypot(tp.x - E.x, tp.z - E.z), a0 = Math.atan2(tp.z - E.z, tp.x - E.x), res = {};
      for (const sg of [1, -1]) { const a = a0 + sg * 0.9;   // (the truck 50° round the way the bucket swings, side on to it)
        T.place(t, E.x + Math.cos(a) * r, E.z + Math.sin(a) * r, -a); mt._mbT = null; frames(2);
        for (const [k, v] of [['swing', 0], ['boom', 0.1], ['stick', 0.3], ['curl', 0]]) E[k] = E[k + 'Goal'] = v; E.update(0); frames(2);
        const p0 = pen(); let pm = 0, sw0 = E.swing; for (const lx of [1, -1]) { for (let i = 0; i < 70; i++) { mt.joystick('l', lx, 0); frames(1); pm = Math.max(pm, pen()); } mt.joystick('l', 0, 0); frames(2); }
        res[sg > 0 ? 'a' : 'b'] = { p0: +p0.toFixed(3), max: +pm.toFixed(3), swung: +(E.swing - sw0).toFixed(2) }; }
      T.tip = 0; mt._mbT = null; const tall0 = mt._tallOf('truck') / M; T.tip = T.tipGoal = 0.9; T.update?.(0); mt._mbT = null; const tall1 = mt._tallOf('truck') / M; T.tip = T.tipGoal = 0; T.update?.(0); mt._mbT = null;
      T.place(t, keepT[0], keepT[1], keepT[2]); T.root.visible = keepT[3]; for (const [k, v] of [['swing', 0], ['boom', 0], ['stick', 0], ['curl', 0]]) E[k] = E[k + 'Goal'] = v; E.update(0); frames(2);
      o.armTruck = { ...res, tall0: +tall0.toFixed(2), tall1: +tall1.toFixed(2) }; }
    // (the realist: driven the way its mouth faces — backwards, the bucket open toward the machine — what it meets goes into the bucket)
    { for (const [k, v] of [['swing', 0], ['boom', 0], ['stick', 0.3], ['curl', 0]]) E[k] = E[k + 'Goal'] = v; E.update(0); frames(2);
      // (which way its mouth faces, from the bucket's own points — the machine driven that way, the heap just before the mouth)
      const g = mt.digG, tp = E.teethWorld(new V()), mo = E.mouthWorld(new V()), fx = Math.cos(E.yaw), fz = -Math.sin(E.yaw), PP = E.pushPoints(), cc = PP.reduce((a, q) => a.add(q), new V()).multiplyScalar(1 / PP.length);
      const out = -Math.sign((mo.x - cc.x) * fx + (mo.z - cc.z) * fz) || 1;   // (the joystick's y: −1 drives along +f)
      const low = Math.min(tp.y, ...E.hardPoints().map((q) => q.y)), D = { x: mo.x - fx * out * 0.5 * M, z: mo.z - fz * out * 0.5 * M }, r = 0.5 * M, h = low - t.firmAt(D.x, D.z) + 0.5 * M;
      const keep = t.loose.slice(), eK = [E.x, E.z, E.yaw], l0 = g ? g.load : 0; t.deposit(D.x, D.z, h * 2 * Math.PI * r * r, r, 0); frames(3);
      mt.setExcMode('drive'); mt.joystick('l', 0, out); frames(25); mt.joystick('l', 0, 0); frames(3); mt.setExcMode('dig');
      o.mouth = { gain: +(((mt.digG?.load || 0) - l0) * t.cellArea / (M * M * M)).toFixed(3), drove: +(Math.hypot(E.x - eK[0], E.z - eK[1]) / M).toFixed(2), facing: +(((mo.x - cc.x) * fx + (mo.z - cc.z) * fz) * -out / M).toFixed(2) };
      t.loose.set(keep); t._touch(0, 0, t.rx, t.rz); E.place(t, ...eK); if (mt.digG) mt.digG.load = l0; frames(3); }
    E.place(t, 2 * M, -t.halfZ + 3 * M, 0);   // (parked out of the truck's way: the machines stop at one another now)
    for (const r of tc.objects.all('siteprop')) tc.objects.remove(r.id); tc.siteProps?.update?.(0);   // (the site's things off its way out too: this is the drive off the plot, not a detour)
    mt.exit(); frames(5);
    // the truck: loaded, driven out past the plot's edge — to the tip, back empty
    mt.enter('truck'); for (let i = 0; i < 200 && !(mt.driving && mt.drv === 'truck'); i++) await new Promise((r) => setTimeout(r, 50));
    const T = mt.truck, h0 = mt.recOf('truck')?.hauled || 0;
    // (tipped in from 2 m over the body: counted at once, the heap grows when it has fallen — not before)
    { T.load = 0; T.update(0.01); const p = T.bedCentre(new V()); p.y += 2 * M; const v0 = T._hfVol(); T.pourAt(p, 0.1); for (let i = 0; i < 6; i++) T.update(1 / 30);
      o.inAir = T._hfVol() - v0 < 1e-12 && T.load > 0.09; for (let i = 0; i < 30; i++) T.update(1 / 30); o.landed = Math.abs(T._hfVol() / T.cap - T.load) < 0.01 && !T.falling.length; }
    T.load = 0.6; o.signs = !!mt._signs?.visible;
    mt.joystick('l', 0, -1); for (let i = 0; i < 2400 && T.load > 0.01; i++) tc.simulate(1 / 30); mt.joystick('l', 0, 0);
    o.tip = T.load < 0.01 && (mt.recOf('truck')?.hauled || 0) > h0 + 0.5;
    mt.exit();
    return o;
  });
  check('machines: «Техника» — the loader into the truck (an area), the loader, the truck, the excavator; nothing else', o.chips === 'Погрузчик в самосвал|Сесть в погрузчик|Сесть в самосвал|Сесть в экскаватор', JSON.stringify(o));
  check('machines: the excavator\'s boom and bucket stop the loader and the truck where the arm is low; swung away, the spot is free (the owner)', o.arm && o.arm.low === true && o.arm.lowT === true && o.arm.inFits && o.arm.away === false && o.arm.lifted !== true, JSON.stringify(o.arm));
  check('machines: the excavator\'s bucket opens 40–50° past the stick\'s line and closes 115–125° to the cab, through its linkage (links fixed, the rod in its barrel and on the common pin, the rod lengthening as it closes, no link near straight, no jump) — the owner', o.curlOpen >= 40 && o.curlOpen <= 50 && o.curlShut >= 115 && o.curlShut <= 125 && o.linkage.linked && o.linkage.mono && o.linkage.jump < 0.012 && o.linkage.lk >= 20 && o.linkage.rodA >= 15 && o.linkage.idler < 0.002 && o.linkage.hlink < 0.002 && o.linkage.arm < 0.002 && o.linkage.rodOnPin < 0.002 && o.rodMin >= o.linkage.barrel[0] * 0.98 && o.rodMax <= o.linkage.barrel[1], JSON.stringify({ open: o.curlOpen, shut: o.curlShut, rod: [o.rodMin, o.rodMax], ...o.linkage }));
  check('machines: the bucket shut, buried in a heap over its rim, drawn toward the cab — it carries out what is over its mouth, gradually (≤ 0,03 m³ a 1/30 s step — the realist)', o.buriedPull && o.buriedPull.took > 0.05 && o.buriedPull.stepMax <= 0.03, JSON.stringify(o.buriedPull));
  check('machines: the bucket half full, shoving — what it carries stays (±1 %, past what spills over its rim — the realist)', o.halfLoad && o.halfLoad.before > 0.05 && o.halfLoad.after >= o.halfLoad.before * 0.99, JSON.stringify(o.halfLoad));
  check('machines: the bucket shut, in a heap, drawn toward the cab through a heap under its rim — nothing goes in (≤ 0,01 m³; the owner: «it fills at once»)', o.shutPull && o.shutPull.drawn > 0.2 && o.shutPull.rimOver < 0 && o.shutPull.took <= 0.01 && o.shutPull.room <= 0.05, JSON.stringify(o.shutPull));
  check('machines: the bucket curled, low, the house slewed into 3 m³ of sand and 3 m³ of crushed stone: each heap shoved on ≥ 0,25 m (the windrow now against its wall, not 0,3 m ahead — the realist), ≤ 5 % of its room under the ground (not through its walls; the windrow against its leading wall may stand to its rim and spill over it, ≤ 0,25 m³ a pass — the realist), none lost (the owner)', o.slewSide?.length === 2 && o.slewSide.every((r) => Math.abs(r.swung) > 0.4 && r.moved >= 0.25 && r.room <= 0.05 && r.band.share <= 0.2 && r.windrow <= 0.15 && Math.abs(r.lost) <= 0.02 && r.took <= 0.25), JSON.stringify(o.slewSide));
  check('machines: the excavator\'s bucket standing in a heap 2 s keeps its footprint — the cut\'s sides do not run in through it (≤ 5 % more loose in it; the realist)', o.stand && o.stand.cells > 0 && o.stand.still && o.stand.grew <= 0.05, JSON.stringify(o.stand));
  check('machines: pushed, what stood over the bucket\'s underside in its band is gone — driven into a heap ≤ 20 % left, slewed through ≤ 20 % (the realist)', o.drivePush?.band?.share <= 0.2 && o.slewBand?.share <= 0.2 && o.drivePush.band.before > 0.01 && o.slewBand.before > 0.01, JSON.stringify({ drive: o.drivePush?.band, slew: o.slewBand, back: o.back?.band }));
  check('machines: the excavator\'s bucket, its back first (the stick out), shoves on what of a heap is over its way — its top down to it, not through it (the owner, 2026-11-19: it went 2 cm)', o.back && o.back.pushed > 0.1 && o.back.h1 < o.back.h0 - 0.35 && o.back.kept <= 0.65, JSON.stringify(o.back));
  check('machines: the excavator driven into a heap, the bucket low before it, shoves it on — what of it stood over the bucket\'s bottom in its way, half gone at least (the owner)', o.drivePush && o.drivePush.gain > 0.1 && o.drivePush.lost > 0.1 && o.drivePush.above[1] <= o.drivePush.above[0] * 0.5, JSON.stringify(o.drivePush));
  check('machines: the excavator\'s own bucket swung at a standing truck stops at it — never in its cab or body\'s side; a tipped body counts higher (the realist)', o.armTruck && o.armTruck.a.max < 0.08 && o.armTruck.b.max < 0.08 && o.armTruck.tall1 > o.armTruck.tall0 + 0.1, JSON.stringify(o.armTruck));
  check('machines: the excavator driven the way its bucket\'s mouth faces takes what it meets into the bucket (the realist)', o.mouth && o.mouth.gain > 0.03 && o.mouth.drove > 0.2, JSON.stringify(o.mouth));
  check('machines: an area set out — the heap cut and loaded into the truck, the pit filled, the area level', o.area && o.state === 'work' && o.steps < 90000 && o.hauled > 0 && o.spread < 90 && o.pit > -60, JSON.stringify(o));
  check('machines: the excavator\'s bucket, slewed each way through a heap, shoves what is over its bottom on (the heap\'s top down to it; below it stays) — the owner', o.push && o.push.tA[0] > o.push.tA[2] + 0.12 && o.push.tA[1] < o.push.tA[0] - 0.06 && o.push.tA[1] < o.passOver[0] + 0.05 && o.push.tB[0] > o.push.tB[2] + 0.12 && o.push.tB[1] < o.push.tB[0] - 0.06 && o.push.tB[1] < o.passOver[1] + 0.05 && Math.abs(o.push.sw1) > 0.3 && Math.abs(o.push.sw2) > 0.3, JSON.stringify({ ...o.push, passOver: o.passOver, band: o.slewBand }));
  check('machines: a firm drop of concrete on the ground is a lump — out of the ground, down when dug under, the bucket takes it whole and lets it go (the owner)', o.lump?.made >= 1 && o.lump.concLeft === 0 && o.lump.fell > 0.3 && o.lump.held && o.lump.dropped && o.lump.buried && o.lump.big === 1 && o.lump.pieces >= 2, JSON.stringify(o.lump));
  check('machines: the excavator stops at a site thing (a pallet) in its way, not through it (the owner)', o.prop && o.prop.clear && o.prop.moved < 2.6, JSON.stringify(o.prop));
  check('machines: the excavator stops at the loader in its way, not through it (the owner)', !o.block || (o.block.clear && o.block.moved < 2.2), JSON.stringify(o.block));
  check('machines: the excavator — the boom down, the bucket curled in fills it (as much as came out of the ground), not through the ground (held down: its front lifts), lifted it keeps it (crowned, lumpy), opened it is empty, the crumbs fall at g; it drives on its tracks', o.exc && o.btns.includes('Ход') && o.teethLow && o.full > 0.2 && o.deepest <= 40 && o.heave > 0.01 && o.inBucket > 0.9 && o.inBucket < 1.1 && o.after < 0.05 && o.drove && o.carried >= 0.95 && o.crown > 0.15 && o.fallAt04 && o.fallAt12, JSON.stringify(o));
  check('machines: the truck driven out past the plot\'s edge with a load — to the tip, back empty; what is tipped into it heaps when it lands', o.signs && o.tip && o.inAir && o.landed, JSON.stringify(o));
  check('machines: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2lc. The owner's spilt concrete cleared (2026-12-22: «лом не убирает бетон, лопата тоже, думаю и техника тоже»): his own project, 26 lumps,
// 67 l — the crowbar takes it to the waste, the shovel carries the small pieces away (the soil under a big one not cut), the loader takes it
// into its bucket on what is in it, side by side ----
if (want('2lc')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, t = tc.terrain, M = 1 / 10.4651, V = tc.camera.position.constructor, mod = await import('./src/world/lumps.js'), LV = tc.lumpView, o = {}, fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); }; tc.renderer.render = () => {}; if (tc.warming) await tc.warming; tc.frame = () => {};
    const load = async () => { tc.setTool('camera'); LV.holds = []; await tc.importProject(new File([await (await fetch('tests/fixtures/owner-bricks.json.gz')).blob()], 'o.json.gz')); fr(8); }, all = () => tc.objects.all('lump'), L = (rs = all()) => +rs.reduce((a, r) => a + mod.lumpSize(r).vol * 1000, 0).toFixed(1);
    const g = (x, z) => new V(x, t.heightAt(x, z), z), mid = (r) => { const c = r.cells.reduce((a, q) => (Math.hypot(q[0], q[1]) < Math.hypot(a[0], a[1]) ? q : a)), cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0); return [r.x + c[0] / 1000 * M * cs + c[1] / 1000 * M * sn, r.z - c[0] / 1000 * M * sn + c[1] / 1000 * M * cs]; };
    await load(); o.start = [all().length, L()];
    // the crowbar: all of it, one press after another, over each lump; undone — back
    { const T = tc.concreteTools.breaker; let s = 0; tc.setTool('breaker'); while (all().length && s < 90) { const q = mid(all()[0]); T.down(g(...q)); for (let k = 0; k < 60; k++) { T.move(g(...q)); fr(1); } T.up(); fr(1); s++; } o.bar = { time: s * 2, presses: s, left: [all().length, L()] }; fr(40); o.bar.flying = LV.gone?.length; for (let k = 0; k < s; k++) tc.undo(); o.bar.undone = L(); }
    // (how it moves: the edge at the bar up 60–120 mm in 0,35 s, the other stays; then carried ≤ 2 m/s, its size kept; the bar's blows ≤ 4 a second, it
    // leans back ≥ 20° levering; undone while one is in the air — no twin)
    await load(); { const T = tc.concreteTools.breaker, G = tc.concreteGear, big = all().sort((a, b) => mod.lumpSize(b).vol - mod.lumpSize(a).vol)[0], q = mid(big), m = o.motion = { up: 0, far: 0, v: 0, scale: 1, lean: 0, twin: 0, gone: 0 }; tc.setTool('breaker'); T.down(g(...q)); T.blows = 0; let n = 0, g0 = null, last = null, W0 = null;
      const ends = (G0) => { const M0 = G0.ms.map((k) => k).sort((a, b) => b.m.geometry.attributes.position.count - a.m.geometry.attributes.position.count)[0].m; M0.updateMatrixWorld(true); const P = M0.geometry.attributes.position, a = new V(G0.ax.z, 0, -G0.ax.x), out = []; for (let i = 0; i < P.count; i++) { const v = new V().fromBufferAttribute(P, i); out.push([v, v.clone().applyMatrix4(M0.matrixWorld)]); } return { M0, a, out }; };
      while (n++ < 400 && !(g0 && g0.t > 1.1)) { T.move(g(...q)); fr(1); if (n === 30) m.blows = T.blows; m.lean = Math.max(m.lean, G._lean || 0); m.gone = Math.max(m.gone, LV.gone.length);
        if (!g0 && LV.gone.length) { g0 = LV.gone[0]; const E0 = ends(g0), s = E0.out.map((k) => k[1].clone().sub(g0.piv).dot(E0.a) * -1), lo = s.indexOf(Math.min(...s)), hi = s.indexOf(Math.max(...s)); W0 = { lo, hi, y: [E0.out[lo][1].y, E0.out[hi][1].y] }; }
        if (g0 && LV.gone.includes(g0)) { const E1 = ends(g0), p = E1.M0.position.clone(); if (last) m.v = Math.max(m.v, p.distanceTo(last) * 30 / M); last = p; m.scale = Math.min(m.scale, E1.M0.scale.x); const d = [0, 1].map((k) => (E1.out[k ? W0.hi : W0.lo][1].y - W0.y[k]) / M * 1000); if (g0.t <= 0.36) { m.up = Math.round(Math.max(...d)); m.far = Math.round(Math.min(...d)); } } }
      T.up(); m.lean = Math.round(m.lean * 57.3); m.v = +m.v.toFixed(2); tc.undo(); m.twin = LV.gone.length; m.back = L(); }
    // the shovel: across each small piece, tipped 2 m off; over a big thick one — it stays, and the soil under it
    await load(); { const T = tc.shovelTool; tc.setTool('shovel'); const small = all().filter((r) => r.x > 0.6 * M && mod.lumpSize(r).r < 0.2 * M && mod.lumpSize(r).vol > 2e-4).map((r) => r.id); o.shovel = { of: small.length, moved: 0, floating: 0 };
      const dig = (x, z) => { T.down(g(x + 0.25 * M, z)); for (let u = 0; u <= 1 && T.state === 'dig'; u += 0.05) { T.move(g(x + (0.25 - 0.5 * u) * M, z)); tc.simulate(1 / 60); } T.up(); for (let i = 0; i < 90 && T.state === 'dig'; i++) fr(1); fr(8); };
      const T3s = await import('three'), onBlade = () => { fr(6); tc.scene.updateMatrixWorld(true); const n = T.imp.bladeNormal(new V()); for (const b of T.bits) { const m = LV.meshes.get(b.id), r = tc.objects.get(b.id), bs = Math.min(...r.cells.map((c) => c[3] || 0)) / 1000 * M, rc = new T3s.Raycaster(m.position.clone().addScaledVector(n, bs + 0.03 * M), n.clone().negate()), q = rc.intersectObjects([T.imp.root, ...T.bits.filter((k) => k !== b && !k.on.includes(b.id)).map((k) => LV.meshes.get(k.id))], true).find((k) => k.object.visible); (o.shovel.gaps ??= []).push(q ? Math.round((q.distance - 0.03 * M) / M * 1000) : null); if (!q || q.distance > 0.055 * M) (o.shovel.far ??= []).push({ lv: b.lv, on: b.on.length, r: Math.round(b.r / M * 1000), kg: +b.kg.toFixed(1), h: Math.round(mod.lumpThick(r) / M * 1000), base: Math.round(bs / M * 1000), n: T.bits.length, hit: q ? (q.object.userData.lumpId ? 'lump' : q.object === T.imp.load ? 'soil' : 'steel') : null, load: +(T.load / T.capacity).toFixed(2), top: T.imp.load?.visible }); } };
      for (const id of small) { const r = tc.objects.get(id); if (!r || r.x > 2.6 * M) continue; dig(...mid(r)); if (T.state === 'loaded') onBlade(); if (T.state === 'loaded') { T.down(g(3.6 * M, r.z)); T.up(); let p = null, q0 = null; for (let i = 0; i < 60; i++) { tc.simulate(1 / 60); const m = LV.meshes.get(id); if (!m) break; const c = LV.chute.get(id); if (!c || c.t < 0) { p = c ? null : p; if (!c && p) break; continue; } o.shovel.slid = 1; if (p) { const dj = Math.round(m.position.distanceTo(p) / M * 1000); if (c.f == null) o.shovel.jump = Math.max(o.shovel.jump || 0, dj); else o.shovel.fall = Math.max(o.shovel.fall || 0, dj); } p = m.position.clone(); } } fr(30); }
      fr(30); for (const id of small) { const r = tc.objects.get(id), m = LV.meshes.get(id); if (!r) continue; if (r.x > 3 * M) o.shovel.moved++; if (m && m.position.y - LV.pose(r).y > 0.01 * M) o.shovel.floating++; }
      // (into a truck's body: as many in it as were thrown, inside its sides)
      { const mt = tc.machineTool; await mt.ensureTruck?.(); const T2 = mt.truck; if (T2?.bed) { T2.root.visible = true; T2.place(t, 5 * M, -4 * M, Math.PI / 2); fr(2); const r = all().filter((q) => q.x < 2.6 * M && mod.lumpSize(q).r < 0.2 * M && mod.lumpSize(q).vol < 5e-3 && mod.lumpSize(q).vol > 2e-4 && q.x > 0.6 * M)[0]; if (r) { dig(...mid(r)); const n = T.bits?.length || 0, c = T2.bedCentre(new V()); if (T.state === 'loaded') { T.down(c.clone()); T.up(); fr(60); } const q = all().filter((k) => k.at === 'truck'); o.shovel.truck = [n, q.length, q.every((k) => k.tx > T2.x0 && k.tx < T2.x0 + T2.hx && Math.abs(k.tz) < T2.hz / 2) ? 1 : 0]; T.finish?.(); fr(10); } } }
      const big = all().sort((a, b) => mod.lumpSize(b).vol - mod.lumpSize(a).vol)[0], [bx, bz] = mid(big), v0 = L(); dig(bx, bz); T.finish?.(); if (T.state !== 'idle') { T.down(g(3.6 * M, bz)); T.up(); fr(60); } T.finish?.(); fr(10); { const r = mod.lumpAt(tc, bx, bz), m = r && LV.meshes.get(r.id); let low = 0; if (r) { const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), G = r.cells.map((q) => { const k = t.index(m.position.x + q[0] / 1000 * M * cs + q[1] / 1000 * M * sn, m.position.z - q[0] / 1000 * M * sn + q[1] / 1000 * M * cs); return (m.position.y - t.nat[k] - t.loose[k]) / M * 1000 + (q[3] || 0); }).sort((p, q) => p - q); low = G.filter((v) => v > 30).length / G.length; } o.shovel.under = +low.toFixed(2); } /* (the share of what still lies there with the soil cut from under it: what covers it is taken off, a piece knocked off it leaves the ground free — 441) */ o.shovel.kept = Math.abs(L() - v0) < 1; }
    // (cell by cell — the share of a piece ≤ 30 mm over what is under it: by its middle alone a shelf passed, 437)
    const cellGaps = (B, soil, root, to) => { const T3 = window.__T3, rc = new T3.Raycaster(); root.updateMatrixWorld(true); LV.group.updateMatrixWorld(true); for (const h of LV.holds) { const r = tc.objects.get(h.id), m = LV.meshes.get(h.id), n = h.nL.clone().transformDirection(B.matrixWorld), out = []; for (const c of r.cells) { const p = new V(c[0] / 1000 * M, (c[3] || 0) / 1000 * M, c[1] / 1000 * M).applyMatrix4(m.matrixWorld); rc.set(p.clone().addScaledVector(n, 0.06 * M), n.clone().negate()); const e = rc.intersectObjects([B, ...LV.holds.filter((k) => k !== h && !k.on?.some(([id]) => id === h.id)).map((k) => LV.meshes.get(k.id))], true).find((k) => k.object.visible); out.push([e ? Math.round((e.distance - 0.06 * M) / M * 1000) : 999, e?.object === soil ? 's' : e?.object.userData.lumpId ? 'l' : 'b']); }  const g = out.map((e) => e[0]).sort((a, b) => a - b); (to.cells ??= []).push([+(out.filter((e) => e[0] <= 30).length / out.length).toFixed(2), g.at(-1), Math.min(0, ...out.filter((e) => e[1] !== 's').map((e) => e[0])), Math.min(0, ...out.filter((e) => e[1] === 's').map((e) => e[0])), out.length]); } };
    // the loader along the boards: what it takes lies in its bucket — nothing in the air, none in another
    await load(); { const mt = tc.machineTool, T3 = window.__T3 = await import('three'), rc = new T3.Raycaster(); tc.setTool('machine'); await mt.ensure(); mt.enter('loader'); for (let i = 0; i < 400 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
      const D = mt.loader, B = D.bucketP, low = () => { const e = D.edgeWorld(new V()); return e.y <= t.heightAt(e.x, e.z) + 0.01 * M; }; o.loader = { took: 0, most: 0, gaps: [], in: 0 };
      for (let ps = 0; ps < 2; ps++) {
        { let by = 0, bz = 1e9; for (const y of [0, 1, 2, 3]) { D.place(t, 2.15 * M, 0.8 * M, y * Math.PI / 2); fr(1); const e = D.edgeWorld(new V()); if (e.z < bz) bz = e.z, by = y; } D.place(t, 2.15 * M, 0.8 * M, by * Math.PI / 2); } fr(2);   /* (facing −z, along the boards) */
        if (ps) { for (let i = 0; i < 40 && D.tiltGoal > -0.2; i++) { mt.joystick('r', 1, 0); fr(1); } mt.joystick('r', 0, 0); } for (let i = 0; i < 120 && !low(); i++) { mt.joystick('r', 0, 1); fr(1); } if (ps) { mt.joystick('l', 0, -1); fr(14); } mt.joystick('r', 0, 0); fr(3);
        mt.joystick('l', 0, -1); for (let i = 0; i < 800 && D.z / M > -6.2; i++) { fr(1); o.loader.most = Math.max(o.loader.most, LV.holds.length); } mt.joystick('l', 0, 0); fr(25);
        const H = LV.holds.filter((h) => h.st === 'in'); D.root.updateMatrixWorld(true); LV.group.updateMatrixWorld(true);
        for (const h of H) { const r1 = tc.objects.get(h.id), n = h.nL.clone().transformDirection(B.matrixWorld), p = B.localToWorld(h.to.clone()).addScaledVector(n, Math.min(...r1.cells.map((c) => c[3] || 0)) / 1000 * M);   /* (its underside, not its origin; square to the floor) */ rc.set(p.clone().addScaledVector(n, 0.04 * M), n.clone().negate()); const q = rc.intersectObjects([B, ...H.filter((k) => k !== h && !k.on?.some(([id]) => id === h.id)).map((k) => LV.meshes.get(k.id))], true).find((k) => k.object.visible); o.loader.gaps.push(q ? Math.round((q.distance - 0.04 * M) / M * 1000) : null); if (!q || q.distance > 0.055 * M) (o.loader.bad ??= []).push({ lift: +(h.lift / M).toFixed(3), goal: +((h.goal || 0) / M).toFixed(3), bs: +(h.bs / M).toFixed(3), hh: +(h.hh / M).toFixed(3), st: h.st, u: +(h.s / h.len).toFixed(2), on: (h.on || []).map(([id, th]) => { const k = LV.holds.find((x) => x.id === id); return [+(th / M).toFixed(3), k ? +(k.lift / M).toFixed(3) : null, k?.st, k ? +(k.goal / M).toFixed(3) : 0, k ? +(k.hh / M).toFixed(3) : 0, k?.qS ? +(2 * Math.acos(Math.min(1, Math.abs(k.qS.w))) * 57.3).toFixed(0) : 0]; }), hit: q?.object === D.soil ? 'soil' : q?.object.userData.lumpId ? 'lump' : 'steel' }); }
        window.__T3 = T3; cellGaps(B, D.soil, D.root, o.loader);
        { const nd = B, e = D.edgeWorld(new V()), i0 = nd.localToWorld(nd.userData.inL.clone()), dp = i0.clone().sub(e).normalize(), lx = new V(-Math.sin(D.yaw), 0, -Math.cos(D.yaw)), W = D.bucketW, bk = nd.userData.back; o.loader.back = +(bk / M).toFixed(2); o.loader.w = +(W / M).toFixed(2); o.loader.floor = +(i0.distanceTo(e) / M).toFixed(2); o.loader.out ??= []; o.loader.at ??= [];
          for (const h of H) { const r = tc.objects.get(h.id), m = LV.meshes.get(h.id); let s1 = -1e9, a1 = 0; for (const c of r.cells) { const p = new V(c[0] / 1000 * M, 0, c[1] / 1000 * M).applyMatrix4(m.matrixWorld).sub(i0); s1 = Math.max(s1, p.dot(dp)); a1 = Math.max(a1, Math.abs(p.dot(lx))); } o.loader.out.push(Math.round(Math.max(s1 - bk, a1 - W / 2) / M * 1000)); o.loader.at.push([+(h.half / M).toFixed(2), +(h.along / M).toFixed(2), +(h.lift / M).toFixed(3), h.on?.length || 0]); } }
        for (const h of H) for (const k of H) if (h.id < k.id && h.wp && k.wp && Math.hypot(h.to.x - k.to.x, h.to.z - k.to.z) * B.matrixWorld.getMaxScaleOnAxis() < 0.5 * (h.half + k.half) && Math.abs(h.to.y - k.to.y) * B.matrixWorld.getMaxScaleOnAxis() < 0.5 * Math.min(h.hh, k.hh)) o.loader.in++;
        o.loader.took += L(LV.holds.map((h) => tc.objects.get(h.id)).filter(Boolean)); const ids = LV.holds.map((h) => h.id); LV.holds = []; for (const id of ids) tc.objects.remove(id); mt.grader.carry.fill(0); } }
    // the excavator: three scoops across the same strip; what stays lies on its ground
    await load(); { const mt = tc.machineTool; tc.setTool('machine'); await mt.ensure(); mt.enter('excavator'); for (let i = 0; i < 400 && !(mt.driving && mt.drv === 'excavator'); i++) await new Promise((r) => setTimeout(r, 50));
      const E = mt.exc; o.exc = { took: 0, most: 0, at: [], gaps: [] }; mt.excMode = 'dig';
      const gap = () => cellGaps(E.bucketP, E.soil, E.root, o.exc);
      // (the film's driver on the sticks, standing in line with the strip: the teeth put down, drawn along the boards, curled, lifted; looked at as it swings)
      for (const z of [-4.6, -6.6, -3.2]) {
        E.x = 1.75 * M; E.z = (z + 7) * M; E.yaw = Math.PI / 2; E.swing = E.swingGoal = 0; E._apply(); fr(1); mt._ad = null; let done = false;
        mt.autoExc = { swing: Math.PI / 2, dig: 0, dump: -Math.PI / 2, lift: 3000, dumpH: 1900, reach: 3500, drag: 1, onPhase: (p) => { if (p === 'lower') { const e = E.teethWorld(new V()); E.x += 1.75 * M - e.x; E.z += z * M - e.z; E._apply(); } if (p === 'drag') { const e = E.teethWorld(new V()); o.exc.at.push([+(e.x / M).toFixed(2), +(e.z / M).toFixed(2)]); } if (p === 'swing') done = true; } };
        for (let i = 0; i < 900 && !done; i++) { fr(1); o.exc.most = Math.max(o.exc.most, LV.holds.length); } mt.autoExc = null; mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); fr(24); { let still = 0, k = 0; for (; k < 90 && still < 8; k++) { fr(1); still = LV.holds.every((h) => h.on?.length || Math.abs(h.lift - h.goal) < 0.002 * M) ? still + 1 : 0; } (o.exc.settle ??= []).push(k); }   /* (what runs out over the lip done: they have come down with it — within 3 s, or they never lie still) */ gap(); (o.exc.inside ??= []).push([LV.holds.filter((h) => h.s / h.len > 0.9).length, LV.holds.length]);
        o.exc.took += L(LV.holds.map((h) => tc.objects.get(h.id)).filter(Boolean)); const ids = LV.holds.map((h) => h.id); LV.holds = []; for (const id of ids) tc.objects.remove(id); if (mt.digG) mt.digG.carry.fill(0); } }
    // (the bucket's soil tipped on the ground from 1,5 m: at once in 1,5 s; half, a pause of 2 s, the rest)
    { const mt = tc.machineTool, E = mt.exc, play = tc.sfx.play, cap = M ** 3 * 0.4 / t.cellArea; let n = 0; await new Promise((r) => setTimeout(r, 1500)); /* (the scoops' before it still to sound) */ tc.sfx.play = function (k, q) { if (k === 'soil_dump' && q?.gap === 0) n++; return play.call(this, k, q); }; o.blow = [];
      for (const stop of [0, 1]) { n = 0; for (let i = 0; i < 200 && E.teethWorld(new V()).y - t.heightAt(E.teethWorld(new V()).x, E.teethWorld(new V()).z) < 1.5 * M; i++) { mt.joystick('r', 0, -1); fr(1); } mt.joystick('r', 0, 0); const [c0, c1] = (() => { let a = E.curl, best = [a, E.holdShare()], low = [a, best[1]]; for (let d = -2.6; d <= 2.6; d += 0.05) { E.curl = E.curlGoal = a + d; E._apply(); const v = E.holdShare(); if (v > best[1]) best = [E.curl, v]; if (v < low[1]) low = [E.curl, v]; } return [best[0], low[0]]; })();
        E.curl = E.curlGoal = c0; E._apply(); mt.digG.carry.fill(0); fr(5); mt.digG.carry[0] = cap * 0.8 * E.holdShare(); fr(5); const id = mt._spillId || 0, load = () => mt.digG.load, l0 = load(); let held = 0; for (let i = 0; i <= 90; i++) { const c = c0 + (c1 - c0) * i / 90; E.curl = E.curlGoal = c; E._apply(); fr(1); if (stop && !held && load() < l0 * 0.5) { held = 1; E.curl = E.curlGoal = c0 + (c1 - c0) * Math.max(0, i - 25) / 90; E._apply(); fr(60); } } fr(60); await new Promise((r) => setTimeout(r, 1200)); /* (the blow when it has fallen: by the clock on the wall) */ o.blow.push(n); (o.spill ||= []).push([l0, load(), (mt._spillId || 0) - id, held]); } tc.sfx.play = play; }
    return o;
  });
  const J = (x) => JSON.stringify(x), lies = (C) => C.length >= 6 && C.reduce((a, c) => a + c[0] * c[4], 0) >= 0.5 * C.reduce((a, c) => a + c[4], 0) && C.map((c) => c[0]).sort((a, b) => a - b)[C.length >> 1] >= 0.72;
  check('spilt concrete: the crowbar clears all of it to the waste (67 l, ≤ 150 s of pressing: a hand bar), undone it is back (the owner)', o.start[1] > 60 && o.bar.left[0] === 0 && o.bar.time <= 150 && o.bar.flying === 0 && Math.abs(o.bar.undone - o.start[1]) < 1, J([o.start, o.bar]));
  check('spilt concrete: a piece levered off — its edge at the bar 60–130 mm up in 0,35 s, the other where it was (± 12 mm), carried ≤ 2 m/s, its size kept, two in the air at the most; the bar ≤ 4 blows a second, leaning back ≥ 20°; undone in the air — no twin (the realist)', o.motion.up >= 50 && o.motion.up <= 130 && Math.abs(o.motion.far) <= 12 && o.motion.v <= 2 && o.motion.scale > 0.999 && o.motion.gone <= 2 && o.motion.blows <= 4 && o.motion.lean >= 20 && o.motion.twin === 0 && Math.abs(o.motion.back - o.start[1]) < 1, J(o.motion));
  check('spilt concrete: the shovel carries the small pieces off (≥ 60 % in one swipe each), they lie on it or on what is on it (≤ 20 mm), slide off the blade (≤ 40 mm a 1/60 s, falling ≤ 150: a drop of 0,4 m, no jump) and lie where tipped; a big one stays, no soil cut from under it; into a truck — in its body (the owner)', o.shovel.of >= 5 && o.shovel.moved >= o.shovel.of * 0.6 && o.shovel.gaps?.length && o.shovel.gaps.every((v) => v != null && Math.abs(v) <= 20) && o.shovel.slid && o.shovel.jump <= 40 && !(o.shovel.fall > 150) && o.shovel.floating === 0 && o.shovel.under <= 0.2 && (o.shovel.truck?.[0] || 0) >= 1 && o.shovel.truck[1] === o.shovel.truck[0] && o.shovel.truck[2] === 1 && o.shovel.kept, J(o.shovel));
  check('spilt concrete: the loader takes ≥ 20 l in two passes, ≥ 8 pieces at once, each lying along what is under it (≥ 50 % of their undersides within 30 mm of it, of half the pieces ≥ 72 %), none in another (the owner, the realist)', o.loader.took >= 20 && o.loader.most >= 8 && lies(o.loader.cells) && Math.max(...o.loader.out) <= 3 && o.loader.in === 0, J(o.loader));
  check('spilt concrete: the excavator takes ≥ 10 l in three scoops, each in the bucket, not left on its lip, lying along what is under it (≥ 50 % of their undersides within 30 mm of it, of half the pieces ≥ 72 %) (the owner, the realist)', o.exc.took >= 10 && o.exc.inside.reduce((a, q) => a + q[0], 0) >= 0.8 * o.exc.inside.reduce((a, q) => a + q[1], 0) && o.exc.settle.every((k) => k < 90) && lies(o.exc.cells), J(o.exc));
  check('spilt concrete: one tipping on the ground — one blow, however slowly; half of it, 2 s, the rest — two (the realist)', o.blow[0] === 1 && o.blow[1] === 2, J([o.blow, o.spill]));
  check('spilt concrete: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2sc. The shovel alone clears spilt concrete (the owner, 2026-12-24: «Почему снова не убирается лопатой лишний бетон, ты же правил?» — what was left stood in
// scraps on pillars of soil): his own 67 l, and a dab 40–110 mm thick over a step in the ground, the shovel drawn over what is left again and again ----
if (want('2sc')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  if (process.env.LOG) page.on('console', (m) => m.text().startsWith('#') && console.log(m.text()));
  const o = await page.evaluate(async () => {
    const tc = window.__tc, t = tc.terrain, M = 1 / 10.4651, mm = M / 1000, V = tc.camera.position.constructor, mod = await import('./src/world/lumps.js'), LV = tc.lumpView, T = tc.shovelTool, O = tc.objects, fr = (n, d = 1 / 30) => { for (let i = 0; i < n; i++) tc.simulate(d); }, o = {}; tc.renderer.render = () => {}; if (tc.warming) await tc.warming; tc.frame = () => {};
    const L = (rs) => +rs.reduce((a, r) => a + mod.lumpSize(r).vol * 1000, 0).toFixed(1), g = (x, z) => new V(x, t.heightAt(x, z), z), cellsOf = (r) => { const cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0); return r.cells.map((c) => [r.x + c[0] * mm * cs + c[1] * mm * sn, r.z - c[0] * mm * sn + c[1] * mm * cs, c]); };
    // (as he does it: across the edge of the nearest piece and on, 0,5 m; tipped 3 m off; what is there already is cleared)
    const clear = (inside, to, max) => { const here = () => O.all('lump').filter((r) => (r.at || 'ground') === 'ground' && inside(r)), out = { was: L(here()), soil: 0, n: 0, none: 0 }; let k = 0;
      while (here().length && out.n < max) { const r = here()[k % here().length], C = cellsOf(r), a = (out.n * 2.4) % 6.283, u = [Math.cos(a), Math.sin(a)], e = C.reduce((p, q) => (q[0] * u[0] + q[1] * u[1] < p[0] * u[0] + p[1] * u[1] ? q : p)); const v0 = L(here()); out.n++;
        T.down(g(e[0] - u[0] * 60 * mm, e[1] - u[1] * 60 * mm)); for (let i = 1; i <= 20 && T.state === 'dig'; i++) { T.move(g(e[0] + u[0] * (i * 25 - 60) * mm, e[1] + u[1] * (i * 25 - 60) * mm)); fr(1); } T.up(); for (let i = 0; i < 90 && T.state === 'dig'; i++) fr(1); fr(6); if (T.state === 'loaded') { out.soil = +((out.soil || 0) + T.load / M ** 3 * 1000).toFixed(1); T.down(g(...to)); T.up(); fr(30); } T.finish?.(); fr(4); if (v0 - L(here()) < 0.05) { out.none++; k++; } if (out.n % 10 === 0) console.log('# shovel', out.n, L(here())); }
      out.left = L(here()); out.pieces = here().length; const P = here().map((r) => { const m = LV.meshes.get(r.id), z = mod.lumpSize(r); return [Math.round(z.r / mm), Math.round(mod.lumpThick(r) / mm), +(z.vol * 2300).toFixed(1), Math.round((m.position.y + z.h - t.heightAt(...cellsOf(r)[r.cells.length >> 1])) / mm), Math.round(mod.lumpBase(r) / mm)]; }); out.why = P.slice(0, 8); return out; };
    // (the stroke itself: its blade by the ground, its blows, its answer in the middle of a dab, a rim under the soil — the realist, 441)
    { tc.setTool('shovel'); const c = t.cell / mm, dab = (x, h, h2 = h) => { const C = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 24; j++) C.push([Math.round(i * c), Math.round(j * c), j < 6 ? h2 : h, 0]); const id = O.add({ type: 'lump', x: x * M, z: -3 * M, y: 0.1, yaw: 0, cells: C, cell: +c.toFixed(3), at: 'ground' }).id; fr(10); return id; }, said = [], toast = tc.ui.toast.bind(tc.ui); tc.ui.toast = (q) => { said.push(q); toast(q); };
      const run = (x, z0, z1) => { let rings = 0; const R = T._ring; T._ring = function (p) { rings++; return R.call(this, p); }; const w = { lo: 0, hi: 0, blows: [], back: 0 }; let now = 0, k0 = 0, b0 = null; said.length = 0; T.down(g(x, z0));
        const see = () => { now += 1 / 30; /* (a step of the game: simulate makes no shorter) */ const pz = T.imp.target.pos, y = (pz.y - t.heightAt(pz.x, pz.z)) / mm; if (T.state === 'dig' && !T._far) { w.lo = Math.min(w.lo, y); w.hi = Math.max(w.hi, y); } if (T.blow) { if (T.blow !== b0) { b0 = T.blow; k0 = 0; w.n = b0.n; } w.back = Math.max(w.back, Math.hypot(pz.x - b0.e.x, pz.z - b0.e.z) / mm); } if (b0 && b0.k !== k0) { k0 = b0.k; w.blows.push(+now.toFixed(2)); } };
        for (let i = 1; i <= 6; i++) { T.move(g(x, z0 + (z1 - z0) * i / 6)); tc.simulate(1 / 60); see(); } T.up(); for (let i = 0; i < 400 && T.state === 'dig'; i++) { tc.simulate(1 / 60); see(); } T._ring = R; const bits = T.bits.length; w.st = T.state; const s0 = T.load / M ** 3 * 1000; if (T.state === 'loaded') { T.down(g(6 * M, z0)); T.up(); fr(30); } T.finish?.(); fr(6); return { ...w, lo: Math.round(w.lo), hi: Math.round(w.hi), back: Math.round(w.back), rings, bits, said: said.slice(), soil: +s0.toFixed(1) }; };
      const x = -3, wipe = () => { for (const r of O.all('lump')) O.remove(r.id); fr(3); }; dab(x, 120); o.edge = run((x + 0.6) * M, -3.08 * M, -2.9 * M); wipe(); dab(x, 120); o.short = run((x + 0.6) * M, -3.25 * M, -2.9 * M); o.away = run((x + 0.6) * M, -3.2 * M, -3.7 * M); wipe(); dab(x, 80); o.mid = run((x + 0.6) * M, -2.72 * M, -2.5 * M); wipe(); dab(x, 200); o.thick = run((x + 0.6) * M, -3.05 * M, -2.9 * M); wipe();
      { const x = -5, id = dab(x, 120, 40); /* (ground not dug by the strokes before) */ for (let i = 0; i < 16; i++) t.deposit((x + 0.1 + i * 0.075) * M, -3.02 * M, 0.007 * M ** 3, 0.1 * M, 0, 0); fr(60); { const m = LV.meshes.get(id); o.over = [-3.05, -2.97, -2.9, -2.8].map((z) => Math.round((t.heightAt((x + 0.6) * M, z * M) - m.position.y) / mm)); } o.cover = run((x + 0.6) * M, -3.05 * M, -2.9 * M); } wipe(); tc.ui.toast = toast; }
    // a dab over a step in the ground, by a slab's side
    { tc.setTool('shovel'); const C = [], c = t.cell / mm; const ids = []; for (let i = 0; i < 24; i++) for (let j = 0; j < 12; j++) { const x = i * c, z = j * c, b = i > 11 ? 0 : 140; C.push([Math.round(x), Math.round(z), Math.round(40 + 70 * Math.sin(Math.PI * (j + 0.5) / 12)), b]); const k = t.index(2 * M + x * mm, 2 * M + z * mm); if (!b) t.nat[k] -= 140 * mm; } t.markAll?.(); t.version++; const y = t.nat[t.index(2 * M + 16 * c * mm, 2 * M + 6 * c * mm)];
      O.add({ type: 'lump', x: 2 * M, z: 2 * M, y, yaw: 0, cells: C, cell: +c.toFixed(3), at: 'ground' }); fr(10); const F = C.map((q) => t.index(2 * M + q[0] * mm, 2 * M + q[1] * mm)), h0 = F.map((q) => t.nat[q] + t.loose[q]); o.step = clear((r) => r.x < 4 * M && r.z > 0, [6 * M, 2 * M], 70); { const D = F.map((q, n) => (h0[n] - t.nat[q] - t.loose[q]) / mm).sort((a, b) => a - b); o.step.pit = [0.5, 0.9, 1].map((q) => Math.round(D[Math.floor((D.length - 1) * q)])); }   /* (how much lower the ground is where it lay; the step's own edge slumps) */ }
    await tc.importProject(new File([await (await fetch('tests/fixtures/owner-bricks.json.gz')).blob()], 'o.json.gz')); fr(8); tc.setTool('shovel'); o.own = clear((r) => r.x < 2.6 * M && mod.lumpSize(r).vol > 1e-4, [4.6 * M, -4 * M], 45);
    return o; });
  console.log('   shovel clears', JSON.stringify(o));
  check('spilt concrete: the shovel alone clears a dab 40–110 mm thick over a step in the ground, nothing left on a pillar, no pit dug where it lay (the owner)', o.step.left < 0.03 * o.step.was && o.step.none < 0.35 * o.step.n && o.step.pit[1] <= 60, JSON.stringify(o.step));
  check('spilt concrete: … and his own 67 l — a quarter of it and more in 45 strokes', o.own.was - o.own.left > 0.25 * o.own.was && o.own.none < 0.35 * o.own.n, JSON.stringify(o.own));
  check('spilt concrete: the blade at a thick edge — flat on the ground (−15…+15 mm), a quick swipe of 0,1 s plays out ceil(h / 40) − 1 blows, ≥ 0,28 s apart, back ≥ 50 mm for each, a piece comes off (the realist)', o.edge.lo >= -15 && o.edge.hi <= 15 && o.edge.n === 2 && o.edge.blows.length === 2 && o.edge.blows[1] - o.edge.blows[0] >= 0.28 && o.edge.back >= 90 && o.edge.bits >= 1 && o.edge.soil < 2, JSON.stringify(o.edge));
  check('spilt concrete: a stroke in the middle of a dab rings and is told of the edge; over 160 mm — of the crowbar; the soil over a buried rim is dug first, no soil is where it is open — put down 0,24 m short of it too; drawn away from it — it digs (the realist)', o.mid.rings >= 1 && /с края/.test(o.mid.said.join()) && /16 см/.test(o.thick.said.join()) && !/16 см/.test(o.edge.said.join()) && o.over[0] > 60 && o.cover.soil > 5 && !o.mid.soil && !o.edge.soil && !o.short.soil && o.short.bits >= 1 && o.away.soil > 3, JSON.stringify([o.short, o.away, o.mid, o.thick, o.cover]));
  check('spilt concrete: by the shovel — no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2q. Set concrete spilt on the ground and the buckets (the owner, 2026-11-24: «пробую разбить и захватить ковшом — очень слабо
// и нереалистично»; the realist's list of 14): the bucket bears on it before it cracks, the front lifting; it cracks where it is hit —
// wedges 3–6 thicknesses, the rest one slab; broken faces full height; crumbs stay (the volume kept); one that passes the mouth is
// taken whole, rides on the teeth till the floor is steep, slides in, out one by one; its room counted in the load; shoved — turned,
// a windrow before it; lifted — its imprint ----
if (want('2q')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, mt = tc.machineTool, t = tc.terrain, o = {};
    const { MODEL_SCALE } = await import('./src/config.js'), M = 1 / MODEL_SCALE, mod = await import('./src/world/lumps.js'), LV = tc.lumpView;
    const frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); };
    tc.setTool('machine'); await mt.ensure(); mt.enter('excavator');
    for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
    const E = mt.exc; E.place(t, 0, 0, 0); frames(3);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // (a spill lx × lz m, h m thick, centred at x, z: set — a lump)
    const plate = (x, z, lx, lz, h) => { const ids = []; const nx = Math.round(lx * M / t.cell / 2), nz = Math.round(lz * M / t.cell / 2), i0 = t.index(x, z);
      for (let dz = -nz; dz < nz; dz++) for (let dx = -nx; dx < nx; dx++) { const i = i0 + dz * t.nx + dx; t.orig[i] = t.nat[i]; t.cSpill[i] = 1; t.conc[i] = h * M; t.cTime[i] = (tc.clock || 0) - 900; ids.push(i); }
      t._concTouch(0, 0, t.rx, t.rz); const made = mod.scanLumps(tc); for (let k = 0; k < 3; k++) LV.update(1 / 30); return made; };
    const area = (r) => mod.lumpSize(r).area, vol = (id) => mod.lumpSize(tc.objects.get(id)).vol;
    const clear = () => { for (const r of tc.objects.all('lump')) tc.objects.remove(r.id); LV.update(1 / 30); };
    // (a) a 2 × 1 × 0,15 slab struck 0,3 m in from its end
    { const [id] = plate(-6 * M, 3 * M, 2, 1, 0.15), r = tc.objects.get(id), v0 = mod.lumpSize(r).vol, n0 = tc.particles.items.length;
      const at = new V(r.x - 0.7 * M, r.y, r.z), ps = mod.breakLump(tc, id, mod.chipR(r, 0.9 * M), rnd, at), L = mod.breakLump.last;
      const recs = ps.map((i) => tc.objects.get(i)), ar = recs.map(area), tot = ar.reduce((a, b) => a + b, 0), big = Math.max(...ar);
      const chips = recs.filter((q) => area(q) < big);
      o.a = { pieces: ps.length, bigShare: +(big / tot).toFixed(2), far: +Math.max(0, ...chips.map((q) => Math.hypot(q.x - at.x, q.z - at.z) / M)).toFixed(2),
        volErr: +(Math.abs(L.after + L.crumbs - v0) / v0 * 100).toFixed(2), crumbPct: +(L.crumbs / v0 * 100).toFixed(1), crumbs: tc.particles.items.length - n0,
        broken: recs.every((q) => q.cells.some((c) => c[4])), tilted: chips.filter((q) => q.tilt).length,
        toBlow: chips.filter((q) => q.tilt && (-q.tilt[1] * (at.x - q.x) + q.tilt[0] * (at.z - q.z)) > 0).length,
        toEdge: chips.filter((q) => { const cs = Math.cos(q.yaw || 0), sn = Math.sin(q.yaw || 0); return q.cells.some((c) => { const X = q.x + c[0] / 1000 * M * cs + c[1] / 1000 * M * sn - r.x, Z = q.z - c[0] / 1000 * M * sn + c[1] / 1000 * M * cs - r.z; return Math.abs(Math.abs(X) - 1 * M) < 0.06 * M || Math.abs(Math.abs(Z) - 0.5 * M) < 0.06 * M; }); }).length };
      // (broken faces stand full height: a broken cell's thickness ≥ 0,9 of its piece's mean)
      o.a.faceH = +Math.min(...recs.map((q) => { const br = q.cells.filter((c) => c[4]), m = q.cells.reduce((a, c) => a + c[2], 0) / q.cells.length; return br.length ? br.reduce((a, c) => a + c[2], 0) / br.length / m : 1; })).toFixed(2);
      frames(45); o.a.landed = tc.particles.clodList.filter((c) => Math.hypot(c.p ? c.p.x - at.x : (c.x ?? 1e9) - at.x, c.p ? c.p.z - at.z : (c.z ?? 1e9) - at.z) < 1.2 * M).length; o.a.chipCrumbPct = +(L.crumbs / Math.max(1e-9, v0 - recs.filter((q) => area(q) >= big).reduce((a, q) => a + mod.lumpSize(q).vol, 0) - 0) * 100).toFixed(1); clear(); }
    // (b) the pieces 3–6 of its thicknesses: 30 mm and 150 mm
    o.b = {};
    for (const h of [0.03, 0.15]) { const [id] = plate(-6 * M, 3 * M, 2.4, 2.4, h), r = tc.objects.get(id), ps = mod.breakLump(tc, id, mod.chipR(r, 0.9 * M), rnd, new V(r.x, r.y, r.z));
      const recs = ps.map((i) => tc.objects.get(i)), big = Math.max(...recs.map(area)), ex = recs.filter((q) => q.tilt).map((q) => Math.max(mod.lumpExtent(q, 1, 0), mod.lumpExtent(q, 0, 1)) / M / h).sort((a, b) => a - b);
      o.b[h] = +(ex[Math.floor(ex.length / 2)] || 0).toFixed(1); clear(); }
    // (c) the boom pressed down on a 2 × 1 × 0,15 slab under the teeth: it bears, the front lifting, then cracks; the front comes down
    { E.place(t, 0, 0, 0); mt.setExcMode?.('dig'); E.boom = E.boomGoal = 0.25; E.stick = E.stickGoal = 0.2; E.curl = E.curlGoal = 0.3; frames(3);
      const b = E.teethWorld(new V()); plate(b.x, b.z, 2, 1, 0.15); frames(1);
      let first = -1, broke = -1, hMax = 0, hAt = null, yAt = null; const n0 = tc.objects.all('lump').length;
      mt.joystick('r', 0, 1);
      for (let f = 0; f < 150; f++) { frames(1); const now = f / 30;
        if (first < 0 && mt._bearing) first = now; if (broke < 0) hMax = Math.max(hMax, E.heave);
        if (broke < 0 && tc.objects.all('lump').length !== n0) { broke = now; yAt = E.teethWorld(new V()).y; }
        if (broke >= 0 && now - broke >= 0.12) mt.joystick('r', 0, 0);   /* (cracked and gone down: the driver lets go — the front back on its tracks) */
        if (broke >= 0 && hAt == null && now - broke >= 0.5) hAt = E.heave;
        if (broke >= 0 && now - broke >= 0.12 && o.cDrop == null) o.cDrop = +((yAt - E.teethWorld(new V()).y) / M * 1000).toFixed(0); }
      mt.joystick('r', 0, 0); frames(2);
      o.c = { first: +first.toFixed(2), broke: +broke.toFixed(2), wait: +(broke - first).toFixed(2), hMax: +hMax.toFixed(3), hAfter: hAt == null ? null : +hAt.toFixed(3), drop: o.cDrop }; clear(); }
    // (d) a 0,6 × 0,6 × 0,1 dab at the teeth, scooped: taken whole (one record); its imprint left
    { E.place(t, 0, 0, 0); E.boom = E.boomGoal = 0.1; E.stick = E.stickGoal = 0.1; E.curl = E.curlGoal = 0.3; frames(3);
      const b = E.teethWorld(new V()), [id] = plate(b.x, b.z, 0.6, 0.6, 0.1); const m = LV.meshes.get(id); m.position.y = b.y - 0.02 * M;
      const i = t.index(b.x, b.z), h0 = t.heightAt(b.x, b.z), v0 = vol(id) / Math.pow(M, -3) * 0 + mod.lumpSize(tc.objects.get(id)).vol; mt._excCut = true; mt._lumps(1 / 30); mt._excCut = false; const film = (t.heightAt(b.x, b.z) - h0);
      o.d = { held: LV.isHeld(id), n: tc.objects.all('lump').length, w: +(E.bucketW / M).toFixed(2), imprintMm: +((t.heightAt(b.x, b.z) - h0) / M * 1000).toFixed(1), lumpVolPct: +(mod.lumpSize(tc.objects.get(id)).vol / v0 * 100).toFixed(1), lumpL: +(mt._lumpL() / (M ** 3 * 0.4 / t.cellArea)).toFixed(2) };
      // (e) riding on the teeth while the floor is flat (< 25°), in past ~35°, out one by one tipped
      const alpha = () => { const a = E.teethWorld(new V()), c = E.mouthWorld(new V()), d = a.clone().sub(c); return Math.asin(d.y / d.length()); };
      const curlFor = (want) => { let best = E.curl, bd = 9; for (let c = -1.28; c <= 1.59; c += 0.01) { E.curl = c; E._apply(); const d = Math.abs(alpha() - want); if (d < bd) bd = d, best = c; } E.curl = E.curlGoal = best; E._apply(); return +alpha().toFixed(2); };
      const rel = () => m.position.distanceTo(E.teethWorld(new V()));
      o.e = { aLow: curlFor(0.35) };
      // (the realist, 386: taken — over the lip and flat on the floor: no vertex of it deeper than 5 mm under the floor's plane, no jump > 30 mm a
      // 1/60 s, flat to the floor within 5° at rest)
      { const P = new V(), prev = new V(), ed = E.teethWorld(new V()), md = E.mouthWorld(new V()), fd = ed.clone().sub(md), nF = new V().crossVectors(new V().crossVectors(fd, new V(0, 1, 0)), fd).normalize(); if (nF.y < 0) nF.negate();
        const rcB = new (await import('three')).Raycaster(); let deep = 0, jump = 0, first = true; const pos = m.geometry.attributes.position, dk = [];
        for (let k = 0; k < 30; k++) { mt._lumps(1 / 60); m.updateMatrixWorld(true); if (!first) jump = Math.max(jump, m.position.distanceTo(prev)); prev.copy(m.position); first = false;
          if (LV.holds.length) for (let i = 0; i < pos.count; i += 3) { P.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); rcB.set(P.clone().addScaledVector(nF, 0.12 * M), nF.clone().negate()); const hit = rcB.intersectObject(E.bucketP, true).find((q) => q.object !== E.soil && q.object.visible); if (!hit) continue; const d = hit.distance - 0.12 * M;   /* (over the steel itself, by a ray: an excavator's floor is bent, some 30–50° off the line from the teeth to the mouth — 437) */ const back = -P.clone().sub(ed).dot(fd.clone().normalize()); if (back > 0 && back < fd.length() * 2.5) { deep = Math.max(deep, -d); dk[k] = Math.max(dk[k] || 0, -d); } }   /* (behind the lip, over the floor: in the bucket — what still hangs outside, under the lip's level, is not in the steel) */ }
        o.e.deepBy = [...dk].map((v) => Math.round((v || 0) / M * 1000)); const up = new V(0, 1, 0).applyQuaternion(m.quaternion); o.e.deepMm = +(deep / M * 1000).toFixed(1); o.e.jumpMm = +(jump / M * 1000).toFixed(1); o.e.flatDeg = +(Math.acos(Math.min(1, Math.abs(up.dot(nF)))) * 180 / Math.PI).toFixed(1); o.e.held = LV.holds.length; }
      const q0 = rel();   /* (taken: over the lip and flat by it in 0,3 s — then in, for the steel under it slopes in far more than the line of the teeth — gathering speed: the realist, 437) */ { const v = [], a = new V().copy(m.position); for (let k = 0; k < 45; k++) { mt._lumps(1 / 30); v.push(m.position.distanceTo(a) / M * 30); a.copy(m.position); } o.e.vMax = +Math.max(...v).toFixed(2); o.e.acc = +Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i]))).toFixed(2); o.e.lowMoveMm = +(Math.abs(rel() - q0) / M * 1000).toFixed(1); }
      o.e.aHigh = curlFor(1.0); for (let k = 0; k < 60; k++) mt._lumps(1 / 30); const h = LV.holds[0]; o.e.in = h ? +(h.s / h.len).toFixed(2) : null;
      // (a second one taken, then both tipped out)
      E.curl = E.curlGoal = 0.3; E._apply(); const b2 = E.teethWorld(new V()), [id2] = plate(b2.x + 1.2 * M, b2.z, 0.4, 0.4, 0.08); const m2 = LV.meshes.get(id2); m2.position.copy(b2).y -= 0.02 * M; mt._excCut = true; mt._lumps(1 / 30); mt._excCut = false;
      curlFor(1.0); for (let k = 0; k < 60; k++) mt._lumps(1 / 30);
      o.e.two = LV.holds.length; const out = {}; const sg = (() => { const a0 = alpha(); E.curl += 0.01; E._apply(); const d = alpha() - a0; E.curl -= 0.01; E._apply(); return Math.sign(d) || 1; })();
      for (let k = 0; k < 400 && LV.holds.length; k++) { E.curl = E.curlGoal = E.curl - sg * 0.1745 / 30; E._apply(); mt._lumps(1 / 30); for (const x of [id, id2]) if (!LV.isHeld(x) && out[x] == null) out[x] = k / 30; }   /* (opened slowly — 10°/s) */ o.e.aOut = +alpha().toFixed(2);
      o.e.outT = Object.values(out).map((x) => +x.toFixed(2)); o.e.gap = o.e.outT.length === 2 ? +Math.abs(o.e.outT[0] - o.e.outT[1]).toFixed(2) : null; frames(30); clear(); }
    // (f) no room: a full bucket of soil takes no lump
    { E.curl = E.curlGoal = 0.3; E._apply(); const g = mt.digG, cap = M ** 3 * 0.4 / t.cellArea; const keep = g ? [...g.carry] : null; if (g) { g.carry.fill(0); g.carry[0] = cap * 1.08; } const b = E.teethWorld(new V()), [id] = plate(b.x, b.z, 0.5, 0.5, 0.08); LV.meshes.get(id).position.y = b.y - 0.02 * M;
      mt._excCut = true; mt._lumps(1 / 30); mt._excCut = false; o.f = { taken: LV.isHeld(id), soil: g ? +(g.load / cap).toFixed(2) : null }; if (g) keep.forEach((v, k) => { g.carry[k] = v; }); clear(); }
    // (g) shoved by a corner 1 m: turned 15–45°, a windrow before it
    { const [id] = plate(-6 * M, -4 * M, 1, 0.5, 0.1), r0 = tc.objects.get(id), m = LV.meshes.get(id), y0 = r0.yaw || 0, gx = r0.x + 0.75 * M, h0 = t.heightAt(gx, r0.z - 0.1 * M);
      for (let k = 0; k < 50; k++) { const r = tc.objects.get(id), mm = LV.meshes.get(id), c = new V(r.x - 0.45 * M, mm.position.y + 0.03 * M, r.z - 0.22 * M); const ax = new V(-0.02 * M, 0, 0); mt._excPush([c.clone().sub(ax)], [c], c, true); mt._flushPush?.(); LV.update(1 / 30); }
      const r = tc.objects.get(id); o.g = { moved: +((r.x - r0.x) / M).toFixed(2), turn: +(Math.abs((r.yaw || 0) - y0) * 180 / Math.PI).toFixed(0) };
      let hi = 0; for (let d = 0.3; d < 1.2; d += 0.05) for (let q = -0.4; q <= 0.4; q += 0.1) { const x = r.x - d * M, z = r.z + q * M; hi = Math.max(hi, (t.heightAt(x, z) - t.nat[t.index(x, z)]) / M * 1000); } o.g.windrowMm = +hi.toFixed(0); clear(); }
    // (n) the excavator's teeth under the edge of one too wide for the mouth: one straight crack, the piece over the mouth taken, the rest flat where it lay
    { clear(); E.curl = E.curlGoal = 0.3; E._apply(); const b = E.teethWorld(new V()), c = E.mouthWorld(new V()), l = Math.hypot(c.x - b.x, c.z - b.z), ix = (c.x - b.x) / l, iz = (c.z - b.z) / l, wide = Math.abs(ix) > Math.abs(iz) ? [1.0, 2.2] : [2.2, 1.0];
      const [id] = plate(b.x - ix * 0.3 * M, b.z - iz * 0.3 * M, wide[0], wide[1], 0.06), v0 = vol(id), m = LV.meshes.get(id); m.position.y = b.y - 0.02 * M; const cnt = []; let held = 0;
      for (let k = 0; k < 90; k++) { tc.clock += 1 / 30; for (const r of tc.objects.all('lump')) if (!LV.isHeld(r.id)) { LV.update(1e-6); r.x += ix * 0.012 * M; r.z += iz * 0.012 * M; const q = LV.meshes.get(r.id); if (q) { q.position.set(r.x, b.y - 0.02 * M, r.z); } } mt._excCut = true; mt._lumps(1 / 30); mt._excCut = false; cnt.push(tc.objects.all('lump').length); held = Math.max(held, LV.holds.length); }
      o.n = { vols: tc.objects.all('lump').map((r) => +(mod.lumpSize(r).vol * 1000).toFixed(1)), first: cnt.findIndex((v) => v > 1), n: cnt.at(-1), held, kept: +(tc.objects.all('lump').reduce((a, r) => a + mod.lumpSize(r).vol, 0) / v0).toFixed(2) }; clear(); }
    // (h) a spill 0,3 m thick is a lump too
    { const made = plate(-2 * M, 6 * M, 0.8, 0.8, 0.3); o.h = { made: made.length, thick: made.length ? +(mod.lumpThick(tc.objects.get(made[0])) / M).toFixed(2) : 0, need: made.length ? +mod.pressNeed(tc.objects.get(made[0])).toFixed(2) : 0 }; clear(); }
    // (i) the owner, 2026-11-24: a heap of concrete poured on the open ground (not spilt off a formwork), a thin rim round it, a pit
    // dug round it — no spikes left: the heap with its rim one lump, the soil under it slumps; a crust alone crumbles with the soil
    { const x = 6 * M, z = 6 * M, i0 = t.index(x, z), ids = [], rim = [];
      for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) { const r = Math.hypot(dx, dz); if (r > 12) continue; const i = i0 + dz * t.nx + dx;
        t.orig[i] = t.nat[i]; t.cSpill[i] = 0; t.conc[i] = (r < 8 ? 0.12 * (1 - r / 10) : 0.012) * M; t.cTime[i] = (tc.clock || 0) - 900; (r < 8 ? ids : rim).push(i); }
      for (let dz = -20; dz <= 20; dz++) for (let dx = -20; dx <= 20; dx++) if (Math.hypot(dx, dz) > 12.5) t.nat[i0 + dz * t.nx + dx] -= 1.0 * M;   /* (the pit dug round it) */
      t._concTouch(0, 0, t.rx, t.rz); t._touch(0, 0, t.rx, t.rz);
      const made = mod.scanLumps(tc), left = [...ids, ...rim].filter((i) => t.conc[i] > 1e-6).length;
      let spike = 0; for (const i of [...ids, ...rim]) { const me = t.nat[i] + t.loose[i]; let low = 0; for (const d of [-1, 1, -t.nx, t.nx, -t.nx - 1, -t.nx + 1, t.nx - 1, t.nx + 1]) if (t.nat[i + d] + t.loose[i + d] < me - 0.15 * M) low++; if (low >= 5) spike++; }   /* (a narrow column or corner of soil standing out: 5 of 8 round it lower) */
      // (a crust alone: crumbles under a bucket)
      const j0 = t.index(-8 * M, 6 * M); t.orig[j0] = t.nat[j0]; t.cSpill[j0] = 0; t.conc[j0] = 0.01 * M; const crust = t.thinStain(j0); t.conc[j0] = 0;
      // (a base poured on the ground for what stands on it — a block on it: no lump, it stays cast — the realist)
      const k0 = t.index(-6 * M, -8 * M), ks = []; for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) { const k = k0 + dz * t.nx + dx; t.orig[k] = t.nat[k]; t.cSpill[k] = 0; t.conc[k] = 0.1 * M; t.cTime[k] = (tc.clock || 0) - 900; ks.push(k); }
      t._concTouch(0, 0, t.rx, t.rz); const bx = t.toWorldX(k0 % t.nx), bz = t.toWorldZ((k0 / t.nx) | 0), bu = tc.objects.add({ type: 'unit', free: true, kind: 'block', p: [bx, t.heightAt(bx, bz) + 0.125 * M, bz], q: [0, 0, 0, 1], s: [0.6 * M, 0.25 * M, 0.3 * M], bedT: 0.003 * M });
      const madeB = mod.scanLumps(tc); o.i = { made: made.length, left, spikeM: spike, crust, base: madeB.length === 0 && ks.every((k) => t.conc[k] > 1e-6) }; tc.objects.remove(bu.id); for (const k of ks) t.conc[k] = 0; t._concTouch(0, 0, t.rx, t.rz); clear(); }
    // (j) the owner's slab, 2026-12-08: a slab cast in boards, some of its cells marked a spill (whatever marked them) — set, it stays the slab:
    // no lump cut out of it; and a spill outside its boards, on the open ground by them, is still a lump
    { clear(); const S = M / 1000, x0 = 4 * M, z0 = -9 * M, x1 = 6 * M, z1 = -7.5 * M, g = t.heightAt(5 * M, -8.2 * M);
      const ol = tc.objects.add({ type: 'outline', kind: 'rect', x0, z0, x1, z1, depth: 0 }), fs = [];
      for (const [a, b2, n] of [[[x0, z0], [x0, z1], [-1, 0]], [[x0, z1], [x1, z1], [0, 1]], [[x1, z1], [x1, z0], [1, 0]], [[x1, z0], [x0, z0], [0, -1]]]) fs.push(tc.objects.add({ type: 'form', a, b: b2, n, y0: g, y1: g + 300 * S, outlineId: ol.id }).id);
      frames(2); t._outside = null; t._enc = null;
      const inside = [], marked = [];
      for (let iz = Math.ceil(t.toCellZ(z0)) + 3; iz < t.toCellZ(z1) - 3; iz++) for (let ix = Math.ceil(t.toCellX(x0)) + 3; ix < t.toCellX(x1) - 3; ix++) { const i = iz * t.nx + ix; t.conc[i] = 0.25 * M; t.cBase[i] = 0; t.cTime[i] = (tc.clock || 0) - 900; t.cSpill[i] = 0; inside.push(i); }
      for (const i of inside) { const ix = i % t.nx, iz = (i / t.nx) | 0; if ((ix % 40 < 8 && iz % 30 < 6) || (ix % 55 > 40 && iz % 23 > 15)) { t.cSpill[i] = 1; marked.push(i); } }
      const out = []; { const k0 = t.index(5 * M, z1 + 0.5 * M); for (let dz = -4; dz <= 4; dz++) for (let dx = -10; dx <= 10; dx++) { const k = k0 + dz * t.nx + dx; t.orig[k] = t.nat[k]; t.cSpill[k] = 1; t.conc[k] = 0.06 * M; t.cBase[k] = 0; t.cTime[k] = (tc.clock || 0) - 900; out.push(k); } }
      t._concTouch(0, 0, t.rx, t.rz);
      const made = mod.scanLumps(tc), lumps = made.map((id) => tc.objects.get(id));
      const inLumps = lumps.filter((r) => r.x > x0 && r.x < x1 && r.z > z0 && r.z < z1).length, outLumps = lumps.filter((r) => r.z > z1).length;
      o.j = { marked: marked.length, inLumps, outLumps, slabKept: inside.filter((i) => t.conc[i] > 1e-6).length / inside.length, spillAtIn: inside.filter((i) => t._spillAt(i)).length };
      // (k) over the boards into ground the machine dug by them (80 mm down): a spill there too — set, a lump; the crowbar takes its crust
      { const kx = Math.round(t.toCellX(5 * M)), kz = Math.round(t.toCellZ(z1)) + 3, dug = [];
        for (let dz = 0; dz < 40; dz++) for (let dx = -40; dx <= 40; dx++) { const k = (kz + dz) * t.nx + kx + dx; t.nat[k] = t.orig[k] - 0.08 * M; dug.push(k); }
        t._touch(kx - 41, kz, kx + 41, kz + 41); t._outside = null; t._enc = null;
        const back = t._spread(kx, kz, 0, 1, 0.04 * M * M * M); for (let i = 0; i < 60 && t.cActive; i++) t.concStep(1 / 30, 2);
        const wet = dug.filter((k) => t.conc[k] > 1e-6), marked = wet.filter((k) => t.cSpill[k] === 1).length;
        for (let k = 0; k < t.conc.length; k++) if (t.conc[k] > 0 && t.cTime[k] > (tc.clock || 0) - 100) t.cTime[k] = (tc.clock || 0) - 900;
        const dbgB = { lone: wet.filter((k) => t.loneConc(k)).length, cast: wet.filter((k) => t._castCell(k)).length, setOut: wet.filter((k) => t._inSetOut(k)).length, zone: wet.filter((k) => t.zone[k] === 1).length, thickMm: Math.round(Math.max(...wet.map((k) => t.conc[k])) / M * 1000), cured: wet.filter((k) => t.curedAt(k) >= 0.37).length }, made2 = mod.scanLumps(tc), left = dug.filter((k) => t.conc[k] > 0.025 * M).length;
        o.k = { wet: wet.length, marked, lumps: made2.length, left, back: +(back / (M * M * M)).toFixed(4), dbg: dbgB };
        for (const k of dug) { t.nat[k] = t.orig[k]; t.conc[k] = 0; t.cSpill[k] = 0; } t._touch(kx - 41, kz, kx + 41, kz + 41); }
      for (const i of [...inside, ...out]) { t.conc[i] = 0; t.cSpill[i] = 0; } for (const id of [...fs, ol.id]) tc.objects.remove(id); clear(); t._concTouch(0, 0, t.rx, t.rz); }
    // (l) the realist, 386: a wet spill (not set) is mud a bucket takes with the soil; a set spill 60 mm — the crowbar levers a piece 0,15–0,4 m
    // off it in 2–3 jabs, the piece a lump; green concrete breaks with ≤ 0,2 of the bearing; a lump cut out of a slab by an older build goes
    // back into it when the project is loaded (no lumps inside the boards, the slab level ± 8 mm)
    { clear(); const G = (await import('./src/tools/grade.js')).Grader, g = new G(tc), k0 = t.index(-3 * M, 6 * M), ks = [];
      for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) { const k = k0 + dz * t.nx + dx; t.conc[k] = 0.05 * M; t.cSpill[k] = 1; t.cBase[k] = 0; t.cTime[k] = tc.clock || 0; ks.push(k); }
      const wet = ks.filter((k) => t.wetSpill(k)).length, freeB = ks.filter((k) => g.free(k)).length; let took = 0; for (const k of ks) { const c0 = t.conc[k]; g.cut(k, 0.06 * M); took += c0 - t.conc[k]; }
      o.l = { wet, of: ks.length, free: freeB, taken: +(took / (ks.length * 0.05 * M)).toFixed(2) };
      for (const k of ks) { t.conc[k] = 0; t.cSpill[k] = 0; } g.carry.fill(0); t._concTouch(0, 0, t.rx, t.rz);
      // the crowbar on a set 60 mm spill
      const [id] = plate(-3 * M, 6 * M, 1.0, 0.8, 0.06), r0 = tc.objects.get(id); tc.setTool('breaker'); const bt = tc.activeTool(), edge = new V(r0.x - 0.48 * M, r0.y, r0.z);
      bt.down(edge); bt.move(edge); bt.blows = 0; for (let k = 0; k < 200 && tc.objects.get(id); k++) bt.work(1 / 30); const jabs = bt.blows; bt.up(); tc.setTool('camera'); const L0 = r0.cells.reduce((a, c) => a + c[2], 0) * r0.cell * r0.cell / 1e6, flying = LV.gone.length; frames(130);
      const after = tc.objects.all('lump'), piece = after.map((r) => Math.max(mod.lumpExtent(r, 1, 0), mod.lumpExtent(r, 0, 1)) / M).sort((p, q) => p - q);
      o.l.bar = { flying, still: LV.gone.length, off: +(L0 - after.reduce((a, r) => a + mod.lumpSize(r).vol * 1000, 0)).toFixed(1), broken: !tc.objects.get(id), jabs, pieces: after.length, smallest: +(piece[0] || 0).toFixed(2), near: +(Math.min(...after.map((r) => Math.hypot(r.x - edge.x, r.z - edge.z))) / M).toFixed(2) };
      clear();
      const [gid] = plate(-3 * M, 6 * M, 0.6, 0.6, 0.15), gr = tc.objects.get(gid); o.l.green = +(mod.pressNeed({ ...gr, poured: tc.clock || 0 }, tc.clock || 0) / mod.pressNeed({ ...gr, poured: (tc.clock || 0) - 9000 }, tc.clock || 0)).toFixed(2); clear(); }
    { const x0 = 4 * M, z0 = -9 * M, x1 = 6 * M, z1 = -7.5 * M, S2 = M / 1000, g2 = t.heightAt(5 * M, -8.2 * M);
      const ol = tc.objects.add({ type: 'outline', kind: 'rect', x0, z0, x1, z1, depth: 0 }), fs = [];
      for (const [a2, b2, n] of [[[x0, z0], [x0, z1], [-1, 0]], [[x0, z1], [x1, z1], [0, 1]], [[x1, z1], [x1, z0], [1, 0]], [[x1, z0], [x0, z0], [0, -1]]]) fs.push(tc.objects.add({ type: 'form', a: a2, b: b2, n, y0: g2, y1: g2 + 300 * S2, outlineId: ol.id }).id);
      frames(2); t._outside = null; t._enc = null; const inside = [];
      for (let iz = Math.ceil(t.toCellZ(z0)) + 3; iz < t.toCellZ(z1) - 3; iz++) for (let ix = Math.ceil(t.toCellX(x0)) + 3; ix < t.toCellX(x1) - 3; ix++) { const i = iz * t.nx + ix; t.conc[i] = 0.25 * M; t.cBase[i] = 0; t.cTime[i] = (tc.clock || 0) - 900; t.cSpill[i] = 0; inside.push(i); }
      // an older build's lump: 0,4 × 0,4 m of the slab cut out to its full depth, lying there
      const cx = 5 * M, cz = -8.2 * M, cells = []; for (const i of inside) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ((i / t.nx) | 0); if (Math.abs(x - cx) < 0.2 * M && Math.abs(z - cz) < 0.2 * M) { cells.push([Math.round((x - cx) / S2), Math.round((z - cz) / S2), 250, 0]); t.conc[i] = 0; } }
      tc.objects.add({ type: 'lump', x: cx, z: cz, y: g2, yaw: 0, cells, cell: +(t.cell / S2).toFixed(3), at: 'ground' }); t._concTouch(0, 0, t.rx, t.rz);
      tc._mendLumps = true; mod.scanLumps(tc);
      const hh = (i) => t.nat[i] + t.loose[i] + t.conc[i], med = inside.map(hh).sort((p, q) => p - q)[inside.length >> 1], cutI = inside.filter((i) => { const x = t.toWorldX(i % t.nx), z = t.toWorldZ((i / t.nx) | 0); return Math.abs(x - cx) < 0.2 * M && Math.abs(z - cz) < 0.2 * M; }); o.m = { lumps: tc.objects.all('lump').length, cut: cells.length, spreadMm: Math.round(Math.max(...cutI.map((i) => Math.abs(hh(i) - med))) / M * 1000) };   /* (the cut-out cells against the slab's surface round them) */
      for (const i of inside) { t.conc[i] = 0; t.cSpill[i] = 0; } for (const id of [...fs, ol.id]) tc.objects.remove(id); clear(); t._concTouch(0, 0, t.rx, t.rz); }
    o.loaderW = mt.loader?.bucketW ? +(mt.loader.bucketW / M).toFixed(2) : null;
    return o;
  });
  const J = (x) => JSON.stringify(x);
  check('lumps: a slab cracks where it is struck — 3–20 pieces, the biggest ≥ 30 %, the wedges within 2 l (1,3 m) of the blow, ≥ 2 run out to its edges, broken faces full height, the wedges tilted toward the blow (the realist)', o.a.pieces >= 3 && o.a.pieces <= 20 && o.a.bigShare >= 0.3 && o.a.far <= 1.3 && o.a.toEdge >= 2 && o.a.broken && o.a.faceH >= 0.9 && o.a.tilted >= 1 && o.a.toBlow === o.a.tilted, J(o.a));
  check('lumps: the volume kept — pieces + crumbs = the slab ± 3 %; crumbs 4–16 % of what came off, ≥ 15 of them left on the ground', o.a.volErr <= 3 && o.a.chipCrumbPct >= 4 && o.a.chipCrumbPct <= 16 && o.a.landed >= 15, J(o.a));
  check('lumps: the pieces 3–6 of its thicknesses (30 mm; 150 mm — 2,5–6: no wider than the bucket takes)', o.b[0.03] >= 3 && o.b[0.03] <= 6 && o.b[0.15] >= 2.5 && o.b[0.15] <= 6, J(o.b));
  check('lumps: the boom pressed on a 150 mm slab — it bears ≥ 0,3 s (≤ 1,2) with the front up, cracks, the bucket goes down 30–80 mm, the front back down in 0,5 s', o.c.wait >= 0.3 && o.c.wait <= 1.2 && o.c.hMax > 0.005 && o.c.drop >= 30 && o.c.drop <= 80 && o.c.hAfter != null && o.c.hAfter <= 0.005, J(o.c));
  check('lumps: a 0,6 × 0,6 dab that passes the mouth is taken whole (one record), its room in the load; where it lay — a dent 0–8 mm with a grey film off its own volume (≥ 95 % of it left)', o.d.held && o.d.n === 1 && o.d.lumpL > 0.05 && o.d.imprintMm <= 0 && o.d.imprintMm >= -8 && o.d.lumpVolPct >= 95 && o.d.lumpVolPct < 100, J(o.d));
  { const D = o.e.deepBy; check('lumps: taken over the lip and laid flat on the floor — over the steel of the bent floor all the way: an edge ≤ 20 mm into it half the time, ≤ 60 for a moment over the lip, no jump > 30 mm a 1/60 s, within 10° of the line of the teeth (the realist, 386; the floor by a ray — 437)', o.e.held >= 1 && D.every((v) => v <= 60) && [...D].sort((a, b) => a - b)[D.length >> 1] <= 20 && o.e.jumpMm <= 30 && o.e.flatDeg <= 10, J(o.e)); }
  check('lumps: off the teeth in along the steel (≤ 1,2 m/s, with its rise over the bend ≤ 1,6, no more than 0,45 m/s a frame gained or lost), at the bottom curled up, two taken, tipped slowly they come out one by one (≥ 0,15 s apart)', o.e.lowMoveMm > 200 && o.e.vMax <= 1.6 && o.e.acc <= 0.45 && o.e.in >= 0.95 && o.e.two === 2 && o.e.outT.length === 2 && o.e.gap >= 0.15, J(o.e));
  check('lumps: a bucket full of soil takes no more (soil + lumps ≤ 1,1 of it)', !o.f.taken, J(o.f));
  check('lumps: shoved by a corner 1 m — turned 15–45°, a windrow ≥ 20 mm before it', Math.abs(o.g.moved) >= 0.8 && o.g.turn >= 15 && o.g.turn <= 45 && o.g.windrowMm >= 20, J(o.g));
  check('lumps: a 0,3 m spill is a lump too, borne on longer (≥ 1,5 s)', o.h.made === 1 && o.h.need >= 1.5, J(o.h));
  check('lumps: the loader takes a 2 × 1 m slab whole (its bucket ≥ 1,1 m: across ≤ 0,9 of it)', o.loaderW == null || o.loaderW * 0.9 >= 1.0, J({ w: o.loaderW }));
  check('lumps: a heap poured on the open ground with a thin rim, a pit dug round it — one lump, no concrete left in the ground, no narrow spike of soil (5 of 8 round it lower by 0,15 m); a crust alone crumbles; a base with a block on it stays cast (the owner, the realist)', o.i?.made === 1 && o.i.left === 0 && o.i.spikeM === 0 && o.i.crust && o.i.base, J(o.i));
  check('lumps: a slab cast in its boards with cells marked a spill stays the slab when set (no lump cut out of it, all of it kept, no cell inside a spill when concrete comes); a spill by the boards outside is still one lump (the owner: spikes in a slab)', o.j.marked > 50 && o.j.inLumps === 0 && o.j.slabKept === 1 && o.j.spillAtIn === 0 && o.j.outLumps === 1, J(o.j));
  check('lumps: run over the boards into ground the machine dug by them — a spill there too (marked as it runs — the rest joined to it on the scan), set: a lump, none of it left in the ground (the owner: no crowbar, loader or excavator could clear it)', o.k.wet > 50 && o.k.marked > o.k.wet * 0.5 && o.k.lumps >= 1 && o.k.left === 0, J(o.k));
  check('lumps: a wet spill (not set) is mud — the bucket takes it with the soil (all of it a free cell to the blade, ≥ 90 % taken); green concrete breaks with ≤ 0,2 of the bearing (the realist)', o.l.wet === o.l.of && o.l.free === o.l.of && o.l.taken >= 0.9 && o.l.green <= 0.2, J(o.l));
  check('lumps: the crowbar under a set 60 mm spill\'s edge — a piece off in 2–3 jabs (0,5–11 l: one man lifts it), prised up and carried off, the rest lies as it lay', o.l.bar.broken && o.l.bar.jabs <= 3 && o.l.bar.pieces >= 1 && o.l.bar.off >= 0.5 && o.l.bar.off <= 11 && o.l.bar.flying >= 1 && o.l.bar.still === 0, J(o.l.bar));
  check('lumps: the teeth under one wider than the mouth — it cracks straight across, ≤ 14 pieces in 3 s (not two dozen; 7–12 in 12 runs, old code and new), what is over the mouth is taken, none lost', o.n.first >= 3 && o.n.n >= 2 && o.n.n <= 14 && o.n.held >= 1 && o.n.kept >= 0.97, J(o.n));
  check('lumps: a lump an older build cut out of a slab in its boards goes back into it on loading — no lumps there, the slab level (≤ 8 mm)', o.m.cut > 50 && o.m.lumps === 0 && o.m.spreadMm <= 8, J(o.m));
  check('lumps: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2r. A lintel's formwork finds its height (the owner, 2026-11-24, screenshot: «шланг не видит опалубку … опалубка автоматически
// вставала на шлакоблок, кирпич и газоблок и автоматически определяла высоту»): dragged to an opening at any course, it goes on top of
// the jambs; the hose finds it from any side (through its open top too) and fills it ----
if (want('2r')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, o = { kinds: {} };
    const { MODEL_SCALE } = await import('./src/config.js'), S = 1 / 1000 / MODEL_SCALE, L = await import('./src/tools/lintels.js');
    const H = tc.concreteTools.hose, q = [0, 0, 0, 1];
    // (cinder, aerated block, brick: two jambs of 6 courses an opening apart, the wall on the right stepped up 3 courses more)
    const kinds = { cinder: { L: 400, h: 198, s: [390, 188, 190], bed: 10, z: 1.0 }, block: { L: 603, h: 253, s: [600, 250, 300], bed: 3, z: 2.2 }, brick: { L: 260, h: 77, s: [250, 65, 120], bed: 12, z: 3.4 } };
    for (const [kind, K] of Object.entries(kinds)) {
      const X0 = 1.0, Z0 = K.z, y0 = tc.terrain.heightAt(X0, Z0), rows = kind === 'brick' ? 15 : 6, recs = [];
      for (let r = 0; r < rows + 3; r++) for (let k = 0; k < 20; k++) { const a = k * K.L + K.L / 2 + (r % 2) * K.L / 2; if (a > 4400) continue; if (a > 1500 - K.L / 2 && a < 2700 + K.L / 2) continue; if (r >= rows && a < 3500) continue;
        recs.push({ type: 'unit', free: true, kind, p: [X0 + a * S, y0 + (12 + r * K.h + K.s[1] / 2) * S, Z0], q, s: K.s.map((v) => v * S), bedT: K.bed * S }); }
      tc.journal.act('w', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
      const jamb = Math.max(...tc.objects.all('unit').filter((u) => u.kind === kind && Math.abs(u.p[2] - Z0) < 0.001 && u.p[0] < X0 + 1500 * S).map((u) => u.p[1] + u.s[1] / 2));
      // (the finger at the opening at the 3rd course)
      const F = L.placeLintelForm(tc, new V(X0 + 2100 * S, y0 + (12 + 3 * K.h) * S, Z0), null, null);
      o.kinds[kind] = { ok: !!F?.ok, why: F?.why, offMm: F?.rec ? Math.round((F.rec.top - jamb) / S) : null, hMm: F?.hMm };
      if (F?.ok) tc.journal.act('lf', {}, tc.clock, () => tc.objects.add(F.rec));
    }
    // (a slot left up to a wall's top, 20 courses — 3,96 m: the formwork not over 3,3 m from the ground)
    { const X0 = 6.0, Z0 = 1.0, y0 = tc.terrain.heightAt(X0, Z0), recs = [];
      for (let r = 0; r < 20; r++) for (let k = 0; k < 12; k++) { const a = k * 400 + 200 + (r % 2) * 200; if (a > 4200 || (a > 1500 && a < 2700)) continue; recs.push({ type: 'unit', free: true, kind: 'cinder', p: [X0 + a * S, y0 + (12 + r * 198 + 94) * S, Z0], q, s: [390 * S, 188 * S, 190 * S], bedT: 10 * S }); }
      tc.journal.act('w2', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
      const F = L.placeLintelForm(tc, new V(X0 + 2100 * S, y0 + (12 + 3 * 198) * S, Z0), null, null); o.slot = F?.rec ? Math.round((F.rec.top - y0) / S) : null; }
    // (a precast lintel: the course at its level laid either side — the left unit 300 mm off the jamb, the right one 480: it reaches
    // both, a head joint short — no slot left; one side bare: 250 mm on it; a unit 900 mm off: 250 too — a cut block fills the rest)
    o.pre = {};
    for (const [kind, K] of Object.entries(kinds)) for (const [tag, gl, gr] of [['both', 300, 480], ['bare', null, null], ['far', 900, 300]]) {
      const X0 = 10.0 + Object.keys(o.pre).length * 5.2, Z0 = 6.0, y0 = tc.terrain.heightAt(X0, Z0), rows = kind === 'brick' ? 15 : 6, recs = [], c0 = 1500, c1 = 2700, hl = K.s[0] / 2;
      for (let r = 0; r < rows; r++) for (let k = 0; k < 20; k++) { const a = k * K.L + K.L / 2 + (r % 2) * K.L / 2; if (a > 4400 || (a > c0 - hl && a < c1 + hl)) continue; if (a + hl > c0 && a - hl < c0) continue; if (a - hl < c1 && a + hl > c1) continue;
        recs.push({ type: 'unit', free: true, kind, p: [X0 + a * S, y0 + (12 + r * K.h + K.s[1] / 2) * S, Z0], q, s: K.s.map((v) => v * S), bedT: K.bed * S }); }
      tc.journal.act('pj', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 3; i++) tc.simulate(1 / 30);
      const pt = new V(X0 + 2100 * S, y0 + (12 + rows * K.h) * S, Z0), op = L.findOpening(tc, pt, null, null);
      if (!op) { o.pre[kind + ':' + tag] = null; continue; }
      const jx0 = op.o[0] + op.ux * op.c0, jx1 = op.o[0] + op.ux * op.c1, sg = Math.sign(op.ux), side = [];   // (the jambs' faces, world x; the wall runs along x)
      for (let hh = 0; hh < (kind === 'brick' ? 2 : 1); hh++) { const yy = op.top + (K.bed + hh * K.h + K.s[1] / 2) * S;
        if (gl != null) side.push({ type: 'unit', free: true, kind, p: [jx0 - sg * (gl + hl) * S, yy, Z0], q, s: K.s.map((v) => v * S), bedT: K.bed * S });
        if (gr != null) side.push({ type: 'unit', free: true, kind, p: [jx1 + sg * (gr + hl) * S, yy, Z0], q, s: K.s.map((v) => v * S), bedT: K.bed * S }); }
      if (side.length) tc.journal.act('ps', {}, tc.clock, () => { for (const r of side) tc.objects.add(r); }); for (let i = 0; i < 3; i++) tc.simulate(1 / 30);
      const P = L.placeLintel(tc, pt, null, null), a0 = P ? Math.min(P.p.x - P.s.x / 2 * sg, P.p.x + P.s.x / 2 * sg) : 0, a1 = P ? Math.max(P.p.x - P.s.x / 2 * sg, P.p.x + P.s.x / 2 * sg) : 0, j0 = Math.min(jx0, jx1), j1 = Math.max(jx0, jx1);
      const fL = sg > 0 ? gl : gr, fR = sg > 0 ? gr : gl;
      o.pre[kind + ':' + tag] = P ? { ok: P.ok, why: P.why, len: P.lenMm, cut: P.cut, bL: Math.round((j0 - a0) / S), bR: Math.round((a1 - j1) / S), gapL: fL != null ? Math.round((a0 - (j0 - fL * S)) / S) : null, gapR: fR != null ? Math.round(((j1 + fR * S) - a1) / S) : null } : null;
      if (sg < 0) { const x = o.pre[kind + ':' + tag]; if (x) [x.bL, x.bR, x.gapL, x.gapR] = [x.bR, x.bL, x.gapR, x.gapL]; }
    }
    for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
    // (the hose over the cinder one, from four sides — its open top seen down into, the side, high over it)
    const b = tc.objects.all('belt').find((x) => x.lform && Math.abs(x.o[1] - 1.0) < 0.05);
    if (b) { const c = new V(b.o[0] + b.u[0] * b.ni * b.c / 2, b.top, b.o[1] + b.u[1] * b.ni * b.c / 2 + b.nj * b.c / 2), cam = tc.camera; let hits = 0, n = 0;
      for (const [dx, dy, dz] of [[0.3, 3, 2.5], [-1.5, 2.5, 2.5], [0, 4, 0.5], [0.2, 0.6, 3]]) { cam.position.set(c.x + dx * 1000 * S, c.y + dy * 1000 * S, c.z + dz * 1000 * S); cam.lookAt(c); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
        for (const [ox, oz] of [[0, 0], [300, 0], [-300, 0], [0, 40]]) { const pt = new V(c.x + ox * S, c.y + 100 * S, c.z + oz * S).project(cam), rect = tc.renderer.domElement.getBoundingClientRect();
          // (a real pointer event, as a finger's — with its target, an element of the page: the owner's phone found nothing, a bare {clientX, clientY} did)
          const ev = new PointerEvent('pointerdown', { clientX: rect.left + (pt.x + 1) / 2 * rect.width, clientY: rect.top + (1 - pt.y) / 2 * rect.height, pointerId: 7, pointerType: 'touch' }); document.body.dispatchEvent(ev);
          const got = H._uAt(ev); n++; if (got?.id === b.id) hits++; } }
      { const P = tc.concreteTools.pail, c2 = c.clone(); c2.y += b.H; const pt = c2.clone().project(cam), rect = tc.renderer.domElement.getBoundingClientRect(), ev = new PointerEvent('pointerdown', { clientX: rect.left + (pt.x + 1) / 2 * rect.width, clientY: rect.top + (1 - pt.y) / 2 * rect.height }); document.body.dispatchEvent(ev); o.pailSees = P._uAt(ev, true)?.id === b.id; }
      o.hose = { hits, n };
      const pt = (k) => new V(b.o[0] + b.u[0] * (b.ni * b.c) * k - b.u[1] * b.nj * b.c / 2, b.top + b.H, b.o[1] + b.u[1] * (b.ni * b.c) * k + b.u[0] * b.nj * b.c / 2);
      H.down(pt(0.5), { target: b.id, hit: pt(0.5) }); for (let f = 0; f < 240; f++) { const k = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(f / 20)); H.move(pt(k), { target: b.id, hit: pt(k) }); H.work(1 / 30); tc.simulate(1 / 30); } H.finish();
      o.fill = +(tc.objects.get(b.id).fill || 0).toFixed(2); }
    return o;
  });
  const J = (x) => JSON.stringify(x);
  check('lintel formwork: dragged to the 3rd course of an opening it goes on top of the jambs (cinder, aerated block, brick), a course high (the owner)', Object.values(o.kinds).every((k) => k.ok && Math.abs(k.offMm) <= 15), J(o.kinds));
  check('lintel formwork: a slot left to the top of a 3,96 m wall — the formwork no higher than 3,3 m from the ground (the realist)', o.slot != null && o.slot <= 3300 && o.slot >= 594, J({ slot: o.slot }));
  check('lintel formwork: the hose (a real touch: its pointer event) finds it from every side (16 of 16 rays) and fills it; the bucket finds it too (the owner)', o.hose?.hits === o.hose?.n && o.hose?.n === 16 && o.fill >= 0.95 && o.pailSees, J({ hose: o.hose, fill: o.fill, pail: o.pailSees }));
  { const P = o.pre || {}, hd = { cinder: 10, block: 3, brick: 10 }, okB = (k, x) => x && x.ok && x.gapL != null && x.gapR != null && Math.abs(x.gapL - hd[k]) <= 6 && Math.abs(x.gapR - hd[k]) <= 6, J2 = JSON.stringify;
    check('precast lintel: the course laid either side (300 / 480 mm off) — it reaches both units, a head joint short, no slot left (cinder, aerated block, brick; the owner)', ['cinder', 'block', 'brick'].every((k) => okB(k, P[k + ':both'])), J2(P));
    const U = { cinder: [390, 190, 10], block: [600, 298.5, 3], brick: [250, 120, 10] }, whole = (k, R) => { const [u, h, j] = U[k]; for (let n = 0; n <= 12; n++) for (let m = 0; m <= 1; m++) if (Math.abs(R - (n * u + m * h + (n + m + 1) * j)) <= 6) return true; return false; };
    check('precast lintel: nothing laid beside — a catalogue length in the middle, uncut, ≥ 250 mm each side; a unit 900 mm off — 250 mm or a little more there, what is left to it whole units and a half with joints (free masonry has no other cut), to the unit on the other side', ['cinder', 'block', 'brick'].every((k) => { const b = P[k + ':bare'], f = P[k + ':far']; return b?.ok && b.cut === false && [1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750, 3000, 3600, 3900].includes(b.len) && b.bL >= 244 && b.bR >= 244 && Math.abs(b.bL - b.bR) <= 10 && f?.ok && f.bL >= 244 && f.bL <= 900 && whole(k, f.gapL) && Math.abs(f.gapR - hd[k]) <= 6; }), J2(P)); }
  check('lintel formwork: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2cw. A window between two columns under a slab (the owner, 2026-12-01: «окна не встают в проём между плитой, двумя колоннами и
// перекрытием — пишет, что обязательно нужна перемычка»): the columns are the jambs, the slab cast on them is the head — no lintel;
// masonry laid up to the columns a little short of the soffit, the bay between them left open — the same; a bare frame bay too ----
if (want('2cw')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, o = {};
    const { MODEL_SCALE } = await import('./src/config.js'), S = 1 / 1000 / MODEL_SCALE, WF = await import('./src/tools/windowFit.js'), SL = await import('./src/tools/slab.js'), WN = await import('./src/world/windows.js');
    const q = [0, 0, 0, 1], col = (x, z, y0, h) => ({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: x * S, z: z * S, y0, h: h * S, dep: 0, stage: 4, cage: true, fill: 1, on: 'concrete' });
    const cast = (at, stripped) => { const P = SL.findPileSlab(tc, at, null, null, undefined, 0); if (!P?.rec) return null; const sl = tc.objects.add(P.rec), Hm = sl.H / S;
      tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(Hm)), fill: 1, castT: tc.clock - 1e6, pourT: tc.clock - 1e6, wetT: tc.clock - 1e6, ...(stripped ? { stripped: true } : {}) }); tc.simulate(0.05); return tc.objects.get(sl.id); };
    const cinder = (x, z, y, r) => ({ type: 'unit', free: true, kind: 'cinder', p: [x * S, y + (12 + r * 198 + 94) * S, z * S], q, s: [390 * S, 188 * S, 190 * S], bedT: 10 * S });
    const ops = () => WF.findOpenings(tc), near = (L, x, z) => L.find((op) => Math.abs(op.x / S - x) < 150 && Math.abs(op.z / S - z) < 150);
    // ---- A: a frame 3 × 3 columns (3,6 m) on a slab on short piles — the floor; the slab on the columns; in the bay x 1,0–4,6 at
    // z 8,2 m cinder blocks from the column 1,2 m, 14 courses (0,2 m short of the soffit), the rest of the bay open
    const X = [1000, 4600, 8200], g = tc.terrain.heightAt(4600 * S, 4600 * S);
    tc.journal.act('p', {}, tc.clock, () => { for (const x of X) for (const z of X) tc.objects.add(col(x, z, g, 500)); }); tc.simulate(0.05);
    const f1 = cast(new V(X[0] * S, g + 500 * S, X[0] * S), true), fl = f1 ? f1.top + f1.H : g;
    tc.journal.act('c', {}, tc.clock, () => { for (const x of X) for (const z of X) tc.objects.add(col(x, z, fl, 3000)); }); tc.simulate(0.05);
    const s2 = cast(new V(X[0] * S, fl + 3000 * S, X[0] * S), false);
    o.slabs = !!(f1 && s2);
    { const recs = []; for (let r = 0; r < 14; r++) for (let k = 0; k < 3; k++) { const a = 160 + 195 + k * 400 - (r % 2) * 0; recs.push(cinder(X[0] + a, X[2], fl, r)); }
      tc.journal.act('w', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30); }
    const inA = (op) => op.y0 > fl - 50 * S && op.x / S > 500 && op.x / S < 8700 && op.z / S > 500 && op.z / S < 8700;
    { const L = ops().filter(inA), b = near(L, 2800, X[0]); o.propped = b && { ok: b.ok, why: b.why }; }
    tc.objects.update(s2.id, { stripped: true }); tc.simulate(0.05);
    { const L = ops().filter(inA), c = 4600 * S;
      o.gridN = L.length; o.gridOk = L.filter((op) => op.ok).length;
      o.inner = L.filter((op) => Math.abs(op.x / S - 4600) < 200 || Math.abs(op.z / S - 4600) < 200).length;   // (the middle axes: x = 4,6 or z = 4,6 m at a bay's middle)
      o.out = L.filter((op) => (op.x - c) * Math.sin(op.yaw) + (op.z - c) * Math.cos(op.yaw) > 0).length;
      const bare = near(L, 2800, X[0]); o.bare = bare && { ok: bare.ok, w: bare.w, h: bare.h, y0: Math.round((bare.y0 - fl) / S), head: Math.round((bare.y1 - s2.top) / S), t: bare.t, fits: !WN.windowFits('floor', bare.w, bare.h) };
      const half = L.find((op) => Math.abs(op.z / S - X[2]) < 150 && op.x / S > 2300 && op.x / S < 4500);
      o.half = half && { ok: half.ok, why: half.why, w: half.w, head: Math.round((half.y1 - s2.top) / S) }; }
    // ---- B: two columns on the ground (no floor slab), the slab on them; cinder blocks outside each up to it, 14 courses — the bay
    // between: the owner's case, an opening with the columns for jambs, the window in the plane of their axes; the bare bays — no floor
    { const XB = [-9000, -5400], ZB = [1000, 4600], gb = tc.terrain.heightAt(-7200 * S, 2800 * S);
      tc.journal.act('cb', {}, tc.clock, () => { for (const x of XB) for (const z of ZB) tc.objects.add(col(x, z, gb, 3000)); }); tc.simulate(0.05);
      const sb = cast(new V(XB[0] * S, gb + 3000 * S, ZB[0] * S), true);
      const recs = []; for (let r = 0; r < 14; r++) for (let k = 0; k < 6; k++) for (const sd of [-1, 1]) { const a = 160 + 195 + k * 400 + (r % 2) * 200; recs.push(cinder(sd < 0 ? XB[0] - a : XB[1] + a, ZB[1] + 40, gb, r)); }   // (the wall 40 mm off the columns' axis: the window goes on theirs)
      tc.journal.act('wb', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
      const L = ops(), w = near(L, -7200, ZB[1]), bare = near(L, -7200, ZB[0]);
      o.walled = w && { ok: w.ok, why: w.why, w: w.w, head: Math.round((w.y1 - sb.top) / S), plane: Math.round(w.z / S - ZB[1]), t: w.t };
      o.noFloor = bare && { ok: bare.ok, why: bare.why };
      // (the window carried to it: it goes in — the live window shown, nothing red)
      const wt = tc.wallTool; tc.setTool('wall'); tc.settings.wallKind = 'window'; tc.settings.windowKey = 'floor';
      const cam = tc.camera, c = new V(-7200 * S, gb + 1500 * S, ZB[1] * S); cam.position.set(c.x, c.y + 0.1, c.z + 8000 * S); cam.lookAt(c); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      const pt = c.clone().project(cam), rect = tc.renderer.domElement.getBoundingClientRect(), ev = { clientX: rect.left + (pt.x + 1) / 2 * rect.width, clientY: rect.top + (1 - pt.y) / 2 * rect.height };
      wt.carry = { kind: 'window', tray: true, snap: null }; wt._carryMove(c, ev);
      o.live = !!tc.wallView.liveWin; o.why2 = wt.carry?.win?.why2 || null; wt.carry = null; tc.wallView.liveWin = null; }
    // ---- C: two columns alone, the slab on them shifted 1 m toward +z (the house that way): the window faces −z (the realist)
    { const XC = [9000, 12600], zc = -6000, gc = tc.terrain.heightAt(10800 * S, zc * S);
      tc.journal.act('cc', {}, tc.clock, () => { for (const x of XC) tc.objects.add(col(x, zc, gc, 3000)); }); tc.simulate(0.05);
      const P = SL.findPileSlab(tc, new V(XC[0] * S, gc + 3000 * S, zc * S), null, null, undefined, 1000);
      if (P?.rec) { P.rec.o = [P.rec.o[0], P.rec.o[1] + 1000 * S]; const sl = tc.objects.add(P.rec); tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(sl.H / S)), fill: 1, stripped: true }); tc.simulate(0.05); }
      const c = near(ops(), 10800, zc); o.pair = c && { cos: +Math.cos(c.yaw).toFixed(2), why: c.why }; }
    // ---- D: a recess (the owner's pictures, 2026-12-01: panoramic glazing set back in the wall): a floor slab on piles, columns on it,
    // the slab on them projecting 1,5 m to +z; side walls along z and a back wall, 14 courses; the finger on the floor 1 m in from
    // the front columns — the glass across between the side walls at that depth, floor to soffit, facing +z
    { const XD = [-11400, -6000], ZD = [-13400, -8000], gd = tc.terrain.heightAt(-9000 * S, -11000 * S), qz = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
      tc.journal.act('pd', {}, tc.clock, () => { for (const x of XD) for (const z of ZD) tc.objects.add(col(x, z, gd, 500)); }); tc.simulate(0.05);
      const fd = cast(new V(XD[0] * S, gd + 500 * S, ZD[0] * S), true), fy = fd ? fd.top + fd.H : gd;
      tc.journal.act('cd', {}, tc.clock, () => { for (const x of XD) for (const z of ZD) tc.objects.add(col(x, z, fy, 3000)); }); tc.simulate(0.05);
      const P = SL.findPileSlab(tc, new V(XD[0] * S, fy + 3000 * S, ZD[0] * S), null, null, undefined, 1500);
      let hd = null; if (P?.rec) { hd = tc.objects.add(P.rec); tc.objects.update(hd.id, { lv: hd.lv.map(() => Math.round(hd.H / S)), fill: 1, stripped: true }); tc.simulate(0.05); hd = tc.objects.get(hd.id); }
      const recs = [];
      for (let r = 0; r < 14; r++) {
        for (let k = 0; k < 14; k++) { const a = ZD[0] + 150 + 10 + 195 + k * 400 + (r % 2) * 200; if (a + 195 > ZD[1] - 150) continue; for (const x of XD) recs.push({ ...cinder(x, a, fy, r), q: qz }); }
        for (let k = 0; k < 14; k++) { const a = XD[0] + 150 + 10 + 195 + k * 400 + (r % 2) * 200; if (a + 195 > XD[1] - 150) continue; recs.push(cinder(a, ZD[0], fy, r)); } }
      tc.journal.act('wd', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
      const pf = new V(-8700 * S, fy, -9020 * S), R = WF.recessAt?.(tc, pf);
       o.recess = R ? { ok: R.ok, why: R.why, w: R.w, h: R.h, x: Math.round(R.x / S), z: Math.round(R.z / S), cos: +Math.cos(R.yaw).toFixed(2), y0: Math.round((R.y0 - fy) / S), head: hd ? Math.round((R.y1 - hd.top) / S) : null } : null;
      // (carried there: the recess, not the bay of the front columns 1 m off)
      const wt = tc.wallTool, cam = tc.camera; cam.position.set(pf.x, pf.y + 1600 * S, pf.z + 9000 * S); cam.lookAt(pf); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      const pt = pf.clone().project(cam), rect = tc.renderer.domElement.getBoundingClientRect(), ev = { clientX: rect.left + (pt.x + 1) / 2 * rect.width, clientY: rect.top + (1 - pt.y) / 2 * rect.height };
      wt.carry = { kind: 'window', tray: true, snap: null }; wt._carryMove(pf, ev);
      const W = wt.carry?.win; o.recessLive = { live: !!tc.wallView.liveWin, recess: !!W?.recess, why2: W?.why2 || null, z: W ? Math.round(W.z / S) : null }; wt.carry = null; tc.wallView.liveWin = null;
      // (the window in; the facade sees the cheeks — their faces toward the glass from the frame out to the walls' front; the slab's
      // edge fascia over it gets the soffit back to the frame — the owner: «делай» on the recess's finish)
      if (R) { tc.journal.act('wr', {}, tc.clock, () => tc.objects.add({ type: 'window', key: 'floor', col: 'anth', recess: true, w: R.w, h: R.h, t: R.t, x: R.x, y: R.y0, z: R.z, yaw: R.yaw })); tc.simulate(0.05);
        const FC = await import('/src/world/facade.js'), RL = await import('/src/world/railing.js');
        const all = FC.facadeFaces(tc.objects), ch = all.filter((F) => F.cheek === true); o.ends = all.filter((F) => F.cheek === 'end').map((F) => ({ P: Math.round(F.P / S), sg: F.sg, a0: Math.round(F.a0 / S), a1: Math.round(F.a1 / S) }));
        o.cheeks = ch.map((F) => ({ P: Math.round(F.P / S), sg: F.sg, a0: Math.round(F.a0 / S), a1: Math.round(F.a1 / S), y0: Math.round((F.y0 - fy) / S), y1: Math.round((F.y1 - fy) / S) }));
        // (the insulation's boards over each cheek and end face: solid — the whole face, no gaps (the realist: the right end was in pieces))
        { const FT = tc.wallTool.facade; tc.settings.facLayer = 'eps'; o.cover = FT.faces().filter((F) => F.cheek).map((F) => { const e = FC.ext(F, 0), sl = FT._areaSlots(F, e).slots; return { k: F.cheek, n: sl.length, rows: FC.epsRows(F).length, low: Math.round(Math.min(...sl.map((q) => q[3] - q[1])) / S), share: +(FC.area(sl) / ((e[2] - e[0]) * (e[3] - e[1]))).toFixed(3), sl: sl.map((q) => q.slice(0, 4).map((v, i) => Math.round(((i % 2 ? v - fy : v)) / S))) }; }); }
        const fr = RL.findRail(tc, new V(-8700 * S, hd.top + hd.H, -6250 * S), 'ral7016');
        o.soffit = fr?.rec?.soffit || null; o.soffitLen = fr ? Math.round(Math.hypot(fr.rec.b[0] - fr.rec.a[0], fr.rec.b[1] - fr.rec.a[1]) / S) : null;
        if (fr?.rec) { const g = RL.buildRail(fr.rec); g.updateMatrixWorld(true); const bb = new (await import('three')).Box3().setFromObject(g); o.soffitLow = Math.round((hd.top - bb.min.y) / S); } }
      // (the slab still on its props: «strip first»)
      tc.objects.update(hd.id, { stripped: false }); tc.simulate(0.05); const R2 = WF.recessAt?.(tc, pf); o.recessProp = R2?.why || null; tc.objects.update(hd.id, { stripped: true }); }
    // ---- E: corner glazing in a recess (the owner's first picture): both slabs projecting 1,5 m to +z, a side wall along z at the
    // left and a back wall; open to +x and +z — the two glass lines meet at the finger's point; the finger 80 mm from the slab's front
    // edge — the corner pulled in to 200 mm from it
    { const XE = [6000, 11400], ZE = [-17000, -11600], ge = tc.terrain.heightAt(8700 * S, -14300 * S), qz = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
      tc.journal.act('pe', {}, tc.clock, () => { for (const x of XE) for (const z of ZE) tc.objects.add(col(x, z, ge, 500)); }); tc.simulate(0.05);
      const castC = (at) => { const P = SL.findPileSlab(tc, at, null, null, undefined, 1500); if (!P?.rec) return null; const sl = tc.objects.add(P.rec); tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(sl.H / S)), fill: 1, stripped: true }); tc.simulate(0.05); return tc.objects.get(sl.id); };
      const fe = castC(new V(XE[0] * S, ge + 500 * S, ZE[0] * S)), fy = fe ? fe.top + fe.H : ge;
      tc.journal.act('ce', {}, tc.clock, () => { for (const x of XE) for (const z of ZE) tc.objects.add(col(x, z, fy, 3000)); }); tc.simulate(0.05);
      const he = castC(new V(XE[0] * S, fy + 3000 * S, ZE[0] * S));
      const recs = [];
      for (let r = 0; r < 14; r++) {
        for (let k = 0; k < 20; k++) { const a = ZE[0] + 150 + 10 + 195 + 100 + k * 400 + (r % 2) * 200; if (a + 195 > ZE[1] + 1750 - 50) continue; recs.push({ ...cinder(XE[0], a, fy, r), q: qz }); }
        for (let k = 0; k < 14; k++) { const a = XE[0] + 150 + 10 + 195 + k * 400 + (r % 2) * 200; if (a + 195 > XE[1] - 150) continue; recs.push(cinder(a, ZE[0], fy, r)); } }
      tc.journal.act('we', {}, tc.clock, () => { for (const r of recs) tc.objects.add(r); }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
      const edgeZ = ZE[1] + 150 + 100 + 1500, C = WF.recessAt?.(tc, new V(10400 * S, fy, (edgeZ - 80) * S));
      const cz = C?.corner ? Math.round((C.O[1] + (C.dA[1] + C.dB[1]) * 105 * S) / S) : null;
      o.corner = C ? { corner: !!C.corner, ok: C.ok, why: C.why, wA: C.wA, wB: C.wB, h: C.h, fromEdge: cz != null ? edgeZ - cz : null, dA: C.dA?.map((v) => Math.round(v)), dB: C.dB?.map((v) => Math.round(v)) } : null; }
    // ---- F: the owner's frame (2026-12-03 screenshot: «игра не видит это как проём»): the floor a slab cast in boards on the ground (its
    // concrete in the terrain, no record), four columns set by a finger — 200–250 mm off square — the slab on them: four bays, each a window's
    { const t = tc.terrain, XF = [-15500, -12000], ZF = [8000, 11600], d0 = 200 * S;
      for (let z = ZF[0] - 700; z <= ZF[1] + 700; z += 20) for (let x = XF[0] - 700; x <= XF[1] + 900; x += 20) { const i = t.index(x * S, z * S); if (!(t.conc[i] > 0)) { t._concAdd(i, d0, 1, 1); t.cTime[i] = -1e9; } }
      // (poured by hand, not ruled: bumps of up to ±50 mm, the columns' feet each on its own — the owner's second screenshot)
      for (let z = ZF[0] - 700; z <= ZF[1] + 700; z += 20) for (let x = XF[0] - 700; x <= XF[1] + 900; x += 20) { const i = t.index(x * S, z * S); t.conc[i] = d0 + 25 * S * Math.sin(x / 300) * Math.cos(z / 400); }
      t._concTouch(0, 0, t.rx, t.rz); for (let i = 0; i < 3; i++) tc.simulate(1 / 30);
      const pts = [[XF[0], ZF[0]], [XF[1], ZF[0] + 250], [XF[0], ZF[1]], [XF[1] + 200, ZF[1]]];
      // (set as a finger sets them: «Колонны» plans each on the concrete — the later ones take the first's top)
      { const CW = tc.wallTool.col; for (const [x, z] of pts) { const P = CW.plan(new V(x * S, t.heightAt(x * S, z * S) + 0.001, z * S), null, 'form'); if (P?.rec && !P.why) tc.journal.act('cf', {}, tc.clock, () => tc.objects.add({ ...P.rec, sec: 'sq', a: 300, stage: 4, cage: true, fill: 1 })); } }
      tc.simulate(0.05);
      { WF.findOpenings(tc); o.rejNoSlab = WF.bayRejects.filter((q) => q.x / S < -11000 && q.z / S > 7000).map((q) => q.why); o.tops = pts.map(([x, z]) => Math.round(t.heightAt(x * S, z * S) / S)); o.colTops = tc.objects.all('column').filter((r) => r.x / S < -11000 && r.z / S > 7000).map((r) => Math.round((r.y0 + r.h) / S)); }
      const sf = cast(new V(XF[0] * S, t.heightAt(XF[0] * S, ZF[0] * S) + 3000 * S, ZF[0] * S), true);
      const L = WF.findOpenings(tc).filter((op) => op.x / S < -11000 && op.x / S > -16500 && op.z / S > 7000 && op.z / S < 12700);
      o.frameF = { slab: !!sf, n: L.length, ok: L.filter((op) => op.ok).length, why: [...new Set(L.map((op) => op.why).filter(Boolean))], w: L.map((op) => op.w) };
      // (the second storey — the owner's next screenshot: four columns on that slab over the ones below, a slab on them: the columns
      // under them, on the same axes, are not «between» the upper ones — four bays upstairs too)
      if (sf) { const CW = tc.wallTool.col, lo = tc.objects.all('column').filter((r) => r.x / S < -11000 && r.z / S > 7000);
        // (a cage carried onto the slab over a cast column below — not «that column is cast»: a new one over it, its continuation)
        { const c = lo[0], at = new V(c.x, sf.top + sf.H, c.z); Object.assign(tc.settings, { colStage: 'cage' }); const T = CW.target(at, null, 'cage'), P = T ? null : CW.plan(at, null, 'cage'); o.cageOver = { target: T ? T.why || 'target' : null, why: P?.why ?? null, snap: P?.snap ?? null }; }
        for (const c of lo) { const P = CW.plan(new V(c.x, sf.top + 0.001, c.z), null, 'form'); if (P?.rec && !P.why) tc.objects.add({ ...P.rec, sec: 'sq', a: 300, stage: 4, cage: true, fill: 1 }); }
        tc.simulate(0.05); const up = tc.objects.all('column').filter((r) => r.x / S < -11000 && r.z / S > 7000 && r.y0 > sf.top - 0.002);
        const s2 = up.length ? cast(new V(up[0].x, up[0].y0 + up[0].h, up[0].z), true) : null;
        const L2 = WF.findOpenings(tc).filter((op) => op.x / S < -11000 && op.x / S > -16500 && op.z / S > 7000 && op.z / S < 12700 && op.y0 > sf.top - 0.002);
        o.frameF2 = { cols: up.length, slab: !!s2, n: L2.length, ok: L2.filter((op) => op.ok).length, h: L2.map((op) => op.h), lowerStill: WF.findOpenings(tc).filter((op) => op.x / S < -11000 && op.x / S > -16500 && op.z / S > 7000 && op.z / S < 12700 && op.y0 < sf.top - 0.002).length, rejTops: WF.bayRejects.filter((q) => q.x / S < -11000 && q.z / S > 7000 && /tops|верх колонн/.test(q.why)).map((q) => q.why) };
        // (the owner's next screenshot: the corner over the open corner of the frame has no column upstairs — the slab over three carries it:
        // corner glazing there, glass to glass, from the corner to the face of the next column of each row)
        if (s2) { const gone = up.find((r) => Math.abs(r.x / S - pts[3][0]) < 400 && Math.abs(r.z / S - pts[3][1]) < 400);
          tc.objects.remove(s2.id); if (gone) tc.objects.remove(gone.id); tc.simulate(0.05);
          const rest = tc.objects.all('column').filter((r) => r.x / S < -11000 && r.z / S > 7000 && r.y0 > sf.top - 0.002);
          const s3 = rest.length ? cast(new V(rest[0].x, rest[0].y0 + rest[0].h, rest[0].z), true) : null;
          const KA = WF.findCorners(tc).filter((c) => c.frame), K = KA.filter((c) => c.O[0] / S < -11000 && c.O[1] / S > 7000), k = K[0];
          o.frameCorner = { elsewhere: KA.filter((c) => !K.includes(c)).map((c) => [Math.round(c.O[0] / S), Math.round(c.O[1] / S), c.wA, c.wB, c.dA, c.dB, tc.objects.all("column").filter((r) => Math.hypot(r.x - c.O[0], r.z - c.O[1]) < 9000 * S).map((r) => [Math.round(r.x / S), Math.round(r.z / S), Math.round(r.y0 / S), Math.round((r.y0 + r.h) / S), r.fill])]), cols: rest.length, slab: !!s3, n: K.length, ok: k?.ok, why: k?.why, wA: k?.wA, wB: k?.wB, h: k?.h, fromGone: k && gone ? Math.round(Math.hypot(k.O[0] - gone.x, k.O[1] - gone.z) / S) : null,
            built: k ? WN.buildCorner({ O: k.O, dA: k.dA, dB: k.dB, wA: k.wA, wB: k.wB, floor: k.floor }, k.h, 'anth').children.length : 0,
            info: k ? WN.buildCorner({ O: k.O, dA: k.dA, dB: k.dB, wA: k.wA, wB: k.wB, floor: k.floor }, k.h, 'anth').userData.cornerInfo : null,
            tall: WN.buildCorner({ O: [0, 0], dA: [1, 0], dB: [0, 1], wA: 6800, wB: 900, floor: true }, 3600, 'anth').userData.cornerInfo };
          // (376, the owner: «чтобы столбы облицовывались так же как стены»: the frame's faces in «Фасад» — the slab's sides, the glazing their
          // holes, the columns back from the plane get the insulation twice; one plane for all: the edge + 108; the reveals from it to the frames)
          if (s3) { const FC = await import('./src/world/facade.js'), FT = tc.wallTool.facade, { ext, OFF, CELL, cutPiece, ck, runsOf } = FC;
            const Fs = FC.facadeFaces(tc.objects).filter((F) => F.frame && Math.abs(F.y1 - (s3.top + s3.H)) < 0.002);
            const allCells = (F) => { const e = ext(F, OFF.fin), set = new Set(); for (let j = Math.floor(e[1] / CELL); j * CELL < e[3]; j++) for (let i = Math.floor(e[0] / CELL); i * CELL < e[2]; i++) { const a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; if (a > e[0] && a < e[2] && y > e[1] && y < e[3] && cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) set.add(ck(i, j)); } return runsOf(set); };
            const MM1 = 1 * S, offs = (m, F) => { const p = m.geometry.attributes.position.array; let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.length; i += 3) { const v = new V(p[i], p[i + 1], p[i + 2]).applyMatrix4(m.matrixWorld), o = ((v.x * F.nx + v.z * F.nz) - F.P) * F.sg; lo = Math.min(lo, o); hi = Math.max(hi, o); } return [Math.round(lo / S), Math.round(hi / S)]; };
            o.crawl = FC.facadeFaces(tc.objects).filter((F) => F.frame && F.ledge).map((F) => ({ deep: F.deep.length, h: Math.round((F.y1 - F.y0) / S), holes: F.holes.length }));
            o.frameFac = Fs.map((F) => { tc.settings.facLayer = 'eps'; const sl = FT._areaSlots(F, ext(F, 0)).slots, cells = allCells(F);
              const rec = { eps: sl, glue: cells, mesh: [ext(F, OFF.loose)], emb: cells, pl: { 'bark:white': cells }, fl: { v: cells, h: [] } }, g = FC.buildFacade(F, rec, null); g.updateMatrixWorld(true);
              const eps = g.children.find((m) => m.isMesh && m.material?.name === '' && m.material?.map && m.material.map === FC.epsTex().map), all = g.children.filter((m) => m.isMesh);
              const e = ext(F, OFF.fin), inSolid = (a, y) => (((F.cn0 && a < F.a0 && a >= F.a0 - OFF.eps - 1e-7) || (F.cn1 && a > F.a1 && a <= F.a1 + OFF.eps + 1e-7)) && F.solid.some((q) => y >= q[1] - 1e-7 && y <= q[3] + 1e-7)) || F.deep.some((q) => a >= q[0] - 10 * S && a <= q[2] + 10 * S && y >= q[1] - 1e-7 && y <= q[3] + 1e-7) || F.solid.some((q, k) => a >= q[0] - (k ? 10 * S : OFF.eps + 1e-7) && a <= q[2] + (k ? 10 * S : OFF.eps + 1e-7) && y >= q[1] - 1e-7 && y <= q[3] + 1e-7);   // (the slab's strip: its boards wrap the corner by their thickness; at a corner every board runs on past it in turn by the row — 379)
              const pieces = sl.flatMap((q) => cutPiece(F, q, OFF.eps)).filter((r) => r[2] - r[0] > S && r[3] - r[1] > S), air = pieces.filter((r) => { for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!inSolid(r[0] + (r[2] - r[0]) * i / 4, r[1] + (r[3] - r[1]) * j / 4)) return true; return false; }).length;
              let out = 0; for (const m of all) { const p = m.geometry.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const v = new V(p[i], p[i + 1], p[i + 2]).applyMatrix4(m.matrixWorld), a = v.x * F.ux + v.z * F.uz; if (a < e[0] - MM1 || a > e[2] + MM1) out++; } }
              const br = FC.railCols(F).flatMap((a) => FC.bracketRows(F).map((y) => [a, y])).filter(([a, y]) => FC.onSolid(F, a, y) && !F.holes.some((q) => a > q[0] - 60 * S && a < q[2] + 60 * S && y > q[1] - 80 * S && y < q[3] + 80 * S));
              const brBad = br.filter(([a, y]) => !F.solid.some((q) => a > q[0] + 49 * S && a < q[2] - 49 * S && y > q[1] + 49 * S && y < q[3] - 49 * S)).length;
              return { air, airAt: pieces.filter((r) => { for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!inSolid(r[0] + (r[2] - r[0]) * i / 4, r[1] + (r[3] - r[1]) * j / 4)) return true; return false; }).slice(0, 3).map((r) => r.map((v) => Math.round(v / S))), solid: F.solid.map((q) => q.map((v) => Math.round(v / S))), outEnd: out, br: br.length, brBad, headAt: F.holes.every((h) => Math.abs(h[3] - s3.top) < 150 * S), cornerOut: F.holes.filter((h) => h[5] && !(h[5].lo && h[5].hi)).every((h) => h[0] <= e[0] + 1e-7 || h[2] >= e[2] - 1e-7), deep: (F.deep || []).map((d) => Math.round(d[4] / S)), holes: F.holes.length, rev: Math.round(F.rev / S), slots: sl.length, eps: eps ? offs(eps, F) : null, any: all.map((m) => offs(m, F)) }; }); }
          // (a bay's window in the frame: on the support 60, the head tight, the joints 12; no sill (the owner: «отливы не нужно делать»)
          { const b = WF.findOpenings(tc).find((op) => op.x / S < -11000 && op.z / S > 7000 && op.y0 > sf.top - 0.002 && op.cols);
            o.frameBay = b ? (() => { const g = WN.buildWindow('pano', b.w, b.h, b.t, 'anth', { frame: true }); return { ...g.userData.window, meshes: g.children.length }; })() : null; } } } }
    // ---- a column not lower than 2,5 m (the owner, 370: his frame's 1,28 m columns — 5 courses — gave no storey); a pile is not held to it
    { const CW = tc.wallTool.col, sv = { ...tc.settings }, m = {};
      for (const [k, c, n] of [['block', 'sq', 5], ['brick', 'sq', 20], ['cinder', 'rd', 3], ['pile', 'pile', 2]]) { Object.assign(tc.settings, { colType: c, colCourse: k === 'pile' ? 'block' : k, colN: n }); m[k] = { n: CW.n, h: Math.round(CW.sizes().h / S) }; }
      for (const k of ['colType', 'colCourse', 'colN']) tc.settings[k] = sv[k];
      o.minH = m; }
    // ---- the frame of a recess's glazing: on a warm profile 60 over the slab, its top 25 under the soffit (a sliding joint), the
    // drain grate outside along it; 10 m — two frames on a coupling mullion; 4 m high — a transom, two rows
    { const g1 = WN.buildWindow('floor', 5210, 3000, 200, 'anth', { recess: true }).userData.window, g2 = WN.buildWindow('floor', 10000, 4000, 200, 'anth', { recess: true }).userData.window, g0 = WN.buildWindow('floor', 3000, 2700, 300, 'anth').userData.window;
      o.frame = { y0: g1.Y0, top: 3000 - g1.Y1, x0: g1.X0, grateL: Math.round(g1.grateL), grate: g1.grate, grateTop: g1.grateTop, rows1: g1.rows, frames: g2.frames, rows: g2.rows, plain: { y0: g0.Y0, top: 2700 - g0.Y1, grate: g0.grate } }; }
    return o;
  });
  const J = (x) => JSON.stringify(x);
  check('window between columns: the owner\'s case — a masonry wall up to two columns 0,2 m short of the slab cast on them: an opening, no lintel; the columns its jambs (3300 mm), the slab its head, the window in the plane of the columns\' axes as deep as they are; a floor-to-ceiling window goes in (the owner)', o.walled?.ok && Math.abs(o.walled.w - 3300) <= 15 && Math.abs(o.walled.head) <= 5 && Math.abs(o.walled.plane) <= 5 && o.walled.t === 300 && o.live && !o.why2, J(o));
  check('window between columns: a frame 3 × 3 on a floor slab — 8 bays of the outline (one half laid: masonry and a column its jambs, the slab its head), none on the inner axes, each facing out; a bare bay 3300 × 3000 from the floor to the soffit (the realist)', o.slabs && o.gridN === 8 && o.gridOk === 8 && o.inner === 0 && o.out === 8 && o.bare?.ok && Math.abs(o.bare.w - 3300) <= 15 && Math.abs(o.bare.h - 3000) <= 15 && Math.abs(o.bare.y0) <= 5 && Math.abs(o.bare.head) <= 5 && o.bare.fits && o.half?.ok && Math.abs(o.half.head) <= 5, J(o));
  check('window between columns: the slab still on its props — «strip it first»; columns on the bare ground — «no floor» (the realist)', o.propped && !o.propped.ok && /распалуб/.test(o.propped.why) && o.noFloor && !o.noFloor.ok && /нет пола/.test(o.noFloor.why), J(o));
  check('window between columns: two columns alone — the window faces away from the slab\'s middle (the house), not by chance (the realist)', o.pair && o.pair.cos < -0.9, J(o.pair));
  check('recessed glazing: the finger on the floor of a recess under a slab projecting 1,5 m, between side walls — the glass across between their faces (5210 mm) at the finger\'s depth (to 50 mm), floor to soffit (3000), facing out (+z, away from the back wall); carried there — the recess, not the front columns\' bay; under props — «strip first» (the owner\'s pictures)', o.recess?.ok && Math.abs(o.recess.w - 5210) <= 15 && o.recess.h === 3000 && o.recess.z === -9000 && Math.abs(o.recess.x + 8700) <= 5 && o.recess.cos > 0.99 && o.recess.y0 === 0 && o.recess.head === 0 && o.recessLive.live && o.recessLive.recess && !o.recessLive.why2 && o.recessLive.z === -9000 && /распалуб/.test(o.recessProp || ''), J({ recess: o.recess, live: o.recessLive, prop: o.recessProp }));
  check('a column is not lower than 2,5 m — 5 courses of block are 10 (2547), brick 33, cinder 13; a pile stays as set (the owner, 370)', o.minH && o.minH.block.n === 10 && o.minH.brick.n === 33 && o.minH.cinder.n === 13 && o.minH.pile.n === 2 && ['block', 'brick', 'cinder'].every((k) => o.minH[k].h >= 2500), J(o.minH));
  check('corner glazing in a frame (the owner, 2026-12-03: «нету в углу колонны»): three columns upstairs, the slab over them carries the open corner — one corner opening there, glass to glass, legs from the corner to the next columns\' faces, floor to soffit; the glazing builds', o.frameCorner && !o.frameCorner.elsewhere.length && o.frameCorner.cols === 3 && o.frameCorner.slab && o.frameCorner.n === 1 && o.frameCorner.ok && o.frameCorner.wA > 2500 && o.frameCorner.wB > 2500 && o.frameCorner.h === 2800 && o.frameCorner.fromGone < 250 && o.frameCorner.built > 0, J(o.frameCorner));
  check('frame cladding in «Фасад» (the owner, 376: «столбы облицовывались так же как стены»): the slab\'s 4 sides are faces; a column back from the plane by the overhang (~100) gets the insulation from its concrete (−100) to the plane + 100 — one plane with the slab\'s edge; the glazing — holes (this storey\'s only: head at this slab; at the open corner — out past the face\'s wrapped end, no strip in front of the glass), the reveals from the plane in to the frames (~170); no coats over air (between columns, under a slab on piles — its edge only, on a track), nothing past the face\'s wrapped ends; the brackets on the concrete 50 off its edges (the realist, 376)', (() => { const L = o.frameFac || []; const withDeep = L.filter((f) => f.deep.length); return L.length === 4 && L.every((f) => f.headAt && f.cornerOut && f.air === 0 && f.outEnd === 0 && f.br > 0 && f.brBad === 0) && (o.crawl || []).length > 0 && o.crawl.every((c) => !c.deep && !c.holes && c.h <= 600) && withDeep.length >= 2 && withDeep.filter((f) => f.deep.every((d) => Math.abs(d - 100) <= 20)).length >= 2 && withDeep.every((f) => f.eps && Math.abs(f.eps[0] + Math.max(...f.deep)) <= 3 && Math.abs(f.eps[1] - 100) <= 3) && L.some((f) => f.holes > 0) && L.filter((f) => f.holes && f.deep.every((d) => Math.abs(d - 100) <= 20)).every((f) => Math.abs(f.rev - 170) <= 25) && L.filter((f) => f.holes).every((f) => f.any.some((q) => Math.abs(q[0] + f.rev) <= 3)); })(), J({ fac: o.frameFac, crawl: o.crawl }));
  check('a bay\'s window in a frame (the realist, 373+): on the support 60 over the bare slab, its head at the slab, joints 12 closed; no sill flashing (the owner)', o.frameBay && o.frameBay.frm && o.frameBay.Y0 === 60 && o.frameBay.Y1 === o.frameBay.h && o.frameBay.gap === 12, J(o.frameBay));
  check('corner glazing in a frame — the realist\'s nodes: on a support 60 over the bare floor, 12 mm to the column (the joint closed), the head tight under the slab with the glass 25 into it; panes ≤ 3 m between mullions (6,8 m — three), a transom over 3,2 m', (() => { const I = o.frameCorner?.info, T = o.frameCorner?.tall; return I && T && I.low === 60 && I.gap === 12 && I.glassTop === I.head - 25 && I.fields.flat().every((v) => v <= 3000 && v >= 600) && I.fields.every((f) => f.length === 2) && T.fields[0].length === 3 && T.fields[1].length === 1 && T.transom === 2700; })(), J({ info: o.frameCorner?.info, tall: o.frameCorner?.tall }));
  check('a column\'s cage carried onto the slab right over a cast column below: not taken for that column («уже залита») — a new column over it, its continuation (the owner, 2026-12-03)', o.cageOver && !o.cageOver.target && !o.cageOver.why && o.cageOver.snap === 'over', J(o.cageOver));
  check('window between columns: a second storey on the frame (the owner\'s screenshot, build 370) — four columns on the slab over the lower ones, a slab on them: four bays upstairs, four still below, no «tops differ» said of a lower and an upper column', o.frameF2 && o.frameF2.cols === 4 && o.frameF2.slab && o.frameF2.n === 4 && o.frameF2.ok === 4 && o.frameF2.lowerStill === 4 && !o.frameF2.rejTops.length, J(o.frameF2));
  check('window between columns: the owner\'s frame — four columns set by a finger (200–250 mm off square) on a slab cast in boards on the ground and not ruled (±25 mm between) — set by «Колонны» their tops one level, the slab on them: four bays; before the slab — the toast says why (no slab on the columns), every one a window\'s opening (the owner\'s screenshot)', o.colTops?.length === 4 && Math.max(...o.colTops) - Math.min(...o.colTops) <= 2 && o.frameF?.slab && o.frameF.n === 4 && o.frameF.ok === 4 && o.rejNoSlab?.length >= 4 && o.rejNoSlab.every((w) => /перекрыти/.test(w)), J({ f: o.frameF, tops: o.tops, colTops: o.colTops, rej: o.rejNoSlab }));
  check('recess finish: the insulation\'s boards cover each cheek and each end face whole, every row of the bond (the end 300 wide was in pieces — the realist)', o.cover?.length === 4 && o.cover.every((c) => c.n > 0 && c.share >= 1) && o.cover.filter((c) => c.k === 'end').every((c) => c.n === c.rows && c.n <= 7 && c.low >= 199), J(o.cover?.map((c) => ({ k: c.k, n: c.n, rows: c.rows, low: c.low, share: c.share }))));   // (434: a row — one board; 6 of them till the rows went on the next wall's line, the realist 2026-12-15)
  check('recess finish: the facade sees both cheeks — their faces toward the glass, from the frame (glass + 35) on over the column at the front to its corner (its boards and those of the end face run round it in turn, 379), 25 over the floor (the plinth profile) up to the recess\'s ceiling package (soffit − 108: its boards over the cheeks\' tops, 380); their end faces too (the realist); the edge fascia over it gets the soffit (the window\'s width, back to the frame: 2750 − 35), 150 under the concrete with the drip (the owner: «делай»)', o.cheeks?.length === 2 && o.cheeks.every((c) => Math.abs(c.a0 + 8965) <= 5 && Math.abs(c.a1 + 7850) <= 5 && c.y0 === 25 && Math.abs(c.y1 - (3000 - 108)) <= 5) && o.ends?.length === 2 && o.ends.every((e) => e.P === -7850 && e.sg === 1 && e.a1 - e.a0 === 300) && Math.abs(Math.abs(o.cheeks[0].P - o.cheeks[1].P) - 5210) <= 5 && o.cheeks[0].sg !== o.cheeks[1].sg && o.soffit?.length === 1 && Math.abs(o.soffit[0][1] - o.soffit[0][0] - 5210) <= 20 && Math.abs(o.soffit[0][2] - 2715) <= 30 && o.soffitLow >= 140 && o.soffitLow <= 160, J({ cover: o.cover, cheeks: o.cheeks, ends: o.ends, soffit: o.soffit, len: o.soffitLen, low: o.soffitLow }));
  check('recessed glazing: a corner in a recess under a slab open on two sides — corner glazing, its legs to the side wall and the back wall, ≥ 200 mm in from the slab\'s edge (the finger 80 mm from it); the frame on a warm profile 60 over the slab, narrower by the finish lapping 25 on it (75 each side, 109 at the top: extension profiles, the sliding joint 25 under the soffit), a drain grate outside between the cheeks\' finish (w − 236); 10 m — two frames on a coupling mullion, 4 m high — a transom (the realist)', o.corner?.corner && o.corner.ok && o.corner.fromEdge >= 200 && o.corner.fromEdge <= 250 && o.corner.wA > 3000 && o.corner.wB > 3000 && o.frame.y0 === 60 && o.frame.top === 109 && o.frame.x0 === -2530 && Math.abs(o.frame.grateL - 4974) <= 2 && o.frame.grate && o.frame.grateTop > 0 && o.frame.grateTop <= 3 && o.frame.rows1 === 1 && o.frame.frames === 2 && o.frame.rows === 2 && o.frame.plain.y0 === -40 && o.frame.plain.top === 18 && !o.frame.plain.grate, J({ corner: o.corner, frame: o.frame }));
  check('window between columns: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2us. A slab over three walls (the owner, 2026-12-04: «почему перекрытие не перекрывает?» — a box of walls on three sides, the slab
// lay on their tops only): a U closed over up to SLAB.open; an L (walls at one end of a side) and a courtyard wider than that — not -----
// 2sb — the owner 2026-12-15 (his screenshot): a box of three walls built against the house, its top at the height of a course of the house's
// walls (which go on up to the slab over the house) — «сюда не встаёт опалубка для перекрытия, она встаёт на весь дом»: the course of the
// house's walls at that height was taken for tops of the masonry. Now a top is a unit with nothing on it
if (want('2sb')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), SL = await import('/src/tools/slab.js'), B = await import('/src/tools/belt.js'), S = 1 / 1000 / 10.4651, MM = (v) => v * S;
    for (const u of tc.objects.all('unit')) tc.objects.remove(u.id);
    for (const b of tc.objects.all('belt')) tc.objects.remove(b.id);
    const L = 600, H = 250, W = 300;
    const wall = (x0, z0, x1, z1, rows) => { const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.round(len / L), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
      for (let r = 0; r < rows; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; tc.objects.add({ type: 'unit', kind: 'block', free: true, p: [MM(x0 + ux * s), MM(2000 + H / 2 + r * H), MM(z0 + uz * s)], s: [MM(len / n - 2), MM(H - 2), MM(W)], q: q.toArray(), bedT: MM(2) }); } };
    // the house: 8 × 6 m, 8 courses; the box against its front (z = 3000): 3,3 × 2,4 m, 4 courses
    for (const sg of [-1, 1]) { wall(-4150, sg * 3000, 4150, sg * 3000, 8); wall(sg * 4000, -2850, sg * 4000, 2850, 8); }
    wall(-1500, 3150, -1500, 5400, 4); wall(1500, 3150, 1500, 5400, 4); wall(-1650, 5550, 1650, 5550, 4);
    // (the realist 406: a window in the house's side wall, its sill at the box's top — the courses under it free on top, not part of the box)
    const MMi = MM; for (const u of tc.objects.all('unit')) { const x = u.p[0] / S, y = u.p[1] / S, z = u.p[2] / S; if (Math.abs(x - 4000) < 10 && Math.abs(z - 2200) < 400 && y > 2000 + 4 * H) tc.objects.remove(u.id); } void MMi;
    tc.wallView.dirty = true; for (let k = 0; k < 3; k++) tc.simulate(0.05);
    const top = MM(2000 + 4 * H), F = SL.findSlab(tc, new THREE.Vector3(MM(0), top, MM(5550)), null, null, 0);
    const r = F?.rec, has = (x, z) => !!r && B.beltContains(r, MM(x), MM(z));
    return { area: F ? +F.area.toFixed(2) : null, box: has(0, 4300), house: has(0, 0), houseFront: has(0, 2000), sill: has(4000, 2200) };
  });
  check('a box of walls against a taller house: its slab over the box only (≈ 3,3 × 2,6 m), not the whole house (a course of its walls is not a top)', o.area > 6 && o.area < 12 && o.box && !o.house && !o.houseFront && !o.sill, JSON.stringify(o));
  check('…a window in the house beside it, its sill at the box\'s top: the free courses under it not taken (the realist 406)', !o.sill, JSON.stringify(o));
  check('box slab: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
if (want('2us')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), SL = await import('/src/tools/slab.js'), S = 1 / 1000 / 10.4651, MM = (v) => v * S;
    const lay = (segs) => {
      for (const u of tc.objects.all('unit')) tc.objects.remove(u.id);
      for (const b of tc.objects.all('belt')) tc.objects.remove(b.id);
      const L = 600, H = 250, W = 300;
      for (const [x0, z0, x1, z1] of segs) {
        const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.round(len / L), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
        for (let r = 0; r < 4; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; tc.objects.add({ type: 'unit', kind: 'block', free: true, p: [MM(x0 + ux * s), MM(2000 + H / 2 + r * H), MM(z0 + uz * s)], s: [MM(len / n - 2), MM(H - 2), MM(W)], q: q.toArray() }); }
      }
      return MM(3000);
    };
    const shapes = {
      box: [[-2150, -2000, 2150, -2000], [2000, -1850, 2000, 1850], [2150, 2000, -2150, 2000], [-2000, 1850, -2000, -1850]],
      U: [[-2150, -2000, 2150, -2000], [2000, -1850, 2000, 2000], [-2000, -1850, -2000, 2000]],
      Uuneven: [[-2150, -2000, 2150, -2000], [2000, -1850, 2000, 2600], [-2000, -1850, -2000, 1400]],
      L: [[-2150, -2000, 2150, -2000], [-2000, -1850, -2000, 2000]],
      Lhouse: [[-4150, -4000, 4150, -4000], [4000, -3850, 4000, 150], [3850, 0, -150, 0], [0, 150, 0, 4150], [-150, 4000, -3850, 4000], [-4000, 4150, -4000, -3850]],
      Uwide: [[-3650, -2000, 3650, -2000], [3500, -1850, 3500, 2000], [-3500, -1850, -3500, 2000]],
      // (the owner's screenshots, 2026-12-04: an L-corner, a wall with a short return, a pier, a short wall — separate pieces)
      pieces: [[-2150, -2000, -950, -2000], [-2000, -1850, -2000, -650], [2150, -2000, 1250, -2000], [2000, -1850, 2000, -150], [-650, 2000, 50, 2000], [2000, 750, 2000, 2150]],
      // (two walls far apart, 8 m: no slab between — over 6 m of span)
      far: [[-4150, -4000, 4150, -4000], [-4150, 4000, 4150, 4000]],
      // (the owner's picture, 2026-12-05: a house with its front part standing out — the roof's edge going round the step)
      step: [[-4150, -3000, 4150, -3000], [4000, -2850, 4000, 2850], [4150, 3000, 1350, 3000], [1500, 3150, 1500, 3850], [1650, 4000, -1650, 4000], [-1500, 3850, -1500, 3150], [-1350, 3000, -4150, 3000], [-4000, 2850, -4000, -2850]],
    };
    const out = {};
    for (const [k, segs] of Object.entries(shapes)) {
      const top = lay(segs), [x0, z0] = segs[0], F = SL.findSlab(tc, new THREE.Vector3(MM(x0 + 300), top, MM(z0)), null, null, k === 'U' ? 0 : 0);
      out[k] = F ? +F.area.toFixed(1) : null;
      if (k === 'U') { const C = SL.findSlab(tc, new THREE.Vector3(MM(x0 + 300), top, MM(z0)), null, null, 1500); out.Ucant = C ? +C.area.toFixed(1) : null;
        // (the middle of the U under the slab)
        const b = F.rec, B = await import('/src/tools/belt.js'); out.Umiddle = B.beltContains(b, 0, MM(1500)); }
      if (k === 'step') {
        // by the walls / as a rectangle, flush; by the walls with 300 all round — round the step (over the recessed front walls, not in the air
        // before them); the overhang on the front only — the projection's front and the recessed fronts both get it
        const P0 = new THREE.Vector3(MM(-3800), top, MM(-3000)), B = await import('/src/tools/belt.js'), A = (o) => { const G = SL.findSlab(tc, P0, null, null, 0, o); return G ? { a: +G.area.toFixed(2), r: G.rec } : null; };
        const W = A({ follow: true, shape: 'walls' }), R = A({ follow: true, shape: 'solid' }), four = [[1, 0, 300], [-1, 0, 300], [0, 1, 300], [0, -1, 300]], W3 = A({ follow: true, shape: 'walls', fcants: four }), O3 = A({ fcants: four });
        const F1 = A({ follow: true, shape: 'walls', fcants: [[0, 1, 300]] });
        const inS = (G, x, z) => !!G && B.beltContains(G.r, MM(x), MM(z));
        out.step = { walls: W?.a, solid: R?.a, walls300: W3?.a, old300: O3?.a, front: F1?.a,
          overRecess: inS(W3, 3000, 3300), airBefore: inS(W3, 3000, 4300), oldAir: inS(O3, 3000, 4300), frontProj: inS(F1, 0, 4300), frontRecess: inS(F1, 3000, 3300), frontBack: inS(F1, 0, -3300) };
        // (the realist 384, in numbers — 300 and 1500 all round): every edge = the wall's outer face + the overhang (±5, both sides of it);
        // the overhang's formwork: primaries parallel to the face they are by, each on ≥ 2 supports ≤ 1,2 m apart and ≤ 300 past the last;
        // every secondary on ≥ 2 primaries; no yellow H20 under 1 m; no two beams of a level crossing; props ≥ 130 off any face of the
        // masonry, their soles along their beam; brackets with the bolt through the wall; the cantilever bars ≥ max(1,5 × overhang, 560) past
        // the wall's inner face
        const FB = await import('/src/tools/freeBrick.js'), ub = FB.unitBoxes(tc).filter((q) => q.u.kind !== 'prop');
        const dBox = (x, z, q) => { const dx = x - q.x, dz = z - q.z, a = Math.abs(dx * q.ux + dz * q.uz) - q.hl, c2 = Math.abs(-dx * q.uz + dz * q.ux) - q.hw; return Math.hypot(Math.max(a, 0), Math.max(c2, 0)) + Math.min(Math.max(a, c2), 0); };
        // (the outer faces: [x or z, along x?, from, to] — the main house's back and sides, its recessed front, the projection's front and sides)
        const faces = [[-3150, true, -4150, 4150], [-4150, false, -3150, 3150], [4150, false, -3150, 3150], [3150, true, -4150, -1650], [3150, true, 1650, 4150], [4150, true, -1650, 1650], [-1650, false, 3150, 4150], [1650, false, 3150, 4150]];
        out.form384 = {};
        for (const cm of [300, 1500]) {
          const G = A({ follow: true, shape: 'walls', fcants: [[1, 0, cm], [-1, 0, cm], [0, 1, cm], [0, -1, cm]] }), b = G.r, r = { edgeBad: [], primBad: 0, supBad: [], secBad: 0, holes: 0, deckInWall: 0, near150: 0, props600: 0, lipBad: 0, yellowShort: 0, cross: 0, propIn: 0, soleBad: 0, brBolt: 0, brackets: 0, barsBad: [] };
          // the edges: the face's middle third, out by the overhang ∓ 6 — in / out (not where another face's overhang reaches)
          for (const [f, alX, f0, f1] of faces) {
            const sg = alX ? Math.sign(f) : Math.sign(f), mid = (f0 + f1) / 2, w = (f1 - f0) / 6;
            for (const v of [mid - w, mid, mid + w]) { const P = (o) => (alX ? [v, f + sg * o] : [f + sg * o, v]), i1 = B.beltContains(b, ...P(cm - 6).map(MM)), o1 = B.beltContains(b, ...P(cm + 6).map(MM));
              // (an outer point inside another face's overhang — the step: the recessed front's edge runs into the projection's side overhang)
              const other = faces.some(([g, alX2, g0, g1]) => (g !== f || alX2 !== alX) && (alX2 ? Math.abs(P(cm + 6)[1] - g) <= cm + 1 && P(cm + 6)[0] >= g0 - cm && P(cm + 6)[0] <= g1 + cm && Math.sign(P(cm + 6)[1] - g) === Math.sign(g) : Math.abs(P(cm + 6)[0] - g) <= cm + 1 && P(cm + 6)[1] >= g0 - cm && P(cm + 6)[1] <= g1 + cm && Math.sign(P(cm + 6)[0] - g) === Math.sign(g)));
              if (!i1 || (o1 && !other)) r.edgeBad.push([f, alX, v, i1, o1]); }
          }
          const F = SL.slabForm(b, (x, z) => tc.terrain.heightAt(x, z), null, ub.filter((q) => Math.abs(q.top - b.top) < 60 * S)), W = (s, t) => B.toWorld(b, s, t);
          const segW = (q) => { const [x0, z0] = W(q[0], q[1]), [x1, z1] = W(q[2], q[3]); return [x0 / S, z0 / S, x1 / S, z1 / S]; };
          const inCore = (x, z) => x > -4150 && x < 4150 && z > -3150 && (z < 3150 || (x > -1650 && x < 1650 && z < 4150));
          const P = F.prim.map(segW), Sc = F.sec.map(segW), sup = [...F.props.map(([x, z]) => [x / S, z / S]), ...F.brackets.map(([x, z, , dx, dz]) => [(x + dx) / S, (z + dz) / S])];
          r.brackets = F.brackets.length; r.brBolt = F.brackets.filter((q) => q[5] > 50 * S).length;
          for (const [k, q] of P.entries()) {
            const [x0, z0, x1, z1] = q, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
            if (!F.prim[k][4] && L < 999) r.yellowShort++;
            if (!inCore(mx, mz)) {
              // (by the nearest face: parallel to it)
              let best = null, bd = Infinity; for (const fc of faces) { const [f, alX, f0, f1] = fc, d = alX ? Math.hypot(Math.max(0, f0 - mx, mx - f1), mz - f) : Math.hypot(Math.max(0, f0 - mz, mz - f1), mx - f); if (d < bd) { bd = d; best = fc; } }   // (to the face itself — at a corner the nearer one)
              if (best && Math.abs(best[1] ? uz : ux) > 0.02) { r.primBad++; (r.primAt ||= []).push(q.map(Math.round)); }
              // (Б5: no other overhang primary parallel within 150 over a common length)
              for (const q2 of P) { if (q2 === q) continue; const L2 = Math.hypot(q2[2] - q2[0], q2[3] - q2[1]), par = Math.abs(((q2[2] - q2[0]) * uz - (q2[3] - q2[1]) * ux) / L2) < 0.02; if (!par || inCore((q2[0] + q2[2]) / 2, (q2[1] + q2[3]) / 2)) continue; const d = Math.abs(-(q2[0] - x0) * uz + (q2[1] - z0) * ux), a0q = (q2[0] - x0) * ux + (q2[1] - z0) * uz, a1q = (q2[2] - x0) * ux + (q2[3] - z0) * uz; if (d < 150 && Math.max(a0q, a1q) > 30 && Math.min(a0q, a1q) < L - 30) r.near150++; }
              const on = sup.map(([x, z]) => [(x - x0) * ux + (z - z0) * uz, Math.abs(-(x - x0) * uz + (z - z0) * ux)]).filter(([a, d]) => d < 30 && a > -30 && a < L + 30).map(([a]) => a).sort((p2, q2) => p2 - q2);
              const gaps = on.slice(1).map((v, i) => v - on[i]);
              if (gaps.some((g) => g < 590) && F.props.length) { const onP = F.props.filter(([x, z]) => { const a = (x / S - x0) * ux + (z / S - z0) * uz, d = Math.abs(-(x / S - x0) * uz + (z / S - z0) * ux); return d < 30 && a > -30 && a < L + 30; }).map(([x, z]) => (x / S - x0) * ux + (z / S - z0) * uz).sort((p2, q2) => p2 - q2); if (onP.slice(1).some((v, i) => v - onP[i] < 590)) r.props600++; }
              if (on.length < (L < 600 ? 1 : 2) || on[0] > 300 || L - on[on.length - 1] > 300 || gaps.some((g) => g > 1210)) r.supBad.push([Math.round(mx), Math.round(mz), Math.round(L), on.map(Math.round)]);
            }
          }
          for (const [k, q] of Sc.entries()) {
            const [x0, z0, x1, z1] = q, L = Math.hypot(x1 - x0, z1 - z0); if (!F.sec[k][4] && L < 999) r.yellowShort++;
            if (inCore((x0 + x1) / 2, (z0 + z1) / 2)) continue;
            const n = P.filter((p2) => { const d1 = (p2[2] - p2[0]) * (z1 - z0) - (p2[3] - p2[1]) * (x1 - x0); if (Math.abs(d1) < 1e-6) return false; const t = ((x0 - p2[0]) * (z1 - z0) - (z0 - p2[1]) * (x1 - x0)) / d1, u = ((x0 - p2[0]) * (p2[3] - p2[1]) - (z0 - p2[1]) * (p2[2] - p2[0])) / d1; return t >= -0.001 && t <= 1.001 && u >= 0.01 && u <= 0.99; }).length;
            if (n < (cm <= 400 ? 1 : 2)) r.secBad++;   // (≤ 400: one primary a strip — the realist 384-2)
          }
          const crosses = (L) => { let n = 0; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const p2 = L[i], q = L[j], d1 = (p2[2] - p2[0]) * (q[3] - q[1]) - (p2[3] - p2[1]) * (q[2] - q[0]); if (Math.abs(d1) < 1e-6) continue; const t = ((q[0] - p2[0]) * (q[3] - q[1]) - (q[1] - p2[1]) * (q[2] - q[0])) / d1, u = ((q[0] - p2[0]) * (p2[3] - p2[1]) - (q[1] - p2[1]) * (p2[2] - p2[0])) / d1; if (t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999) n++; } return n; };
          r.cross = crosses(P) + crosses(Sc);
          // the deck: under every cell of the slab with no masonry under it (the hole over the projection's opening — 384-2), none over masonry
          // (А3: up to the wall's face); the plywood ≥ 280 past every free edge (Б7: the braces' cleat on it)
          { const DK = SL.deckOf(b), MKc = B.plan(b).mask; for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) { if (!MKc[j * b.ni + i]) continue; const [x, z] = W((i + 0.5) * b.c, (j + 0.5) * b.c), wl = ub.some((q) => dBox(x, z, q) < 20 * S); if (!wl && !DK[j * b.ni + i]) r.holes++; if (wl && DK[j * b.ni + i]) r.deckInWall++; } }
          for (const [f, alX, f0, f1] of faces) { const sg = Math.sign(f), mid = (f0 + f1) / 2; const [ps, pt] = B.toFrame(b, ...(alX ? [mid, f + sg * (cm + 280)] : [f + sg * (cm + 280), mid]).map(MM)); if (!F.deck.some(([a0, b0, a1, b1]) => ps >= a0 - 1e-9 && ps <= a1 + 1e-9 && pt >= b0 - 1e-9 && pt <= b1 + 1e-9)) r.lipBad++; }
          for (const [x, z, , , alongT] of F.props) {
            if (Math.min(...ub.map((q) => dBox(x, z, q))) < 129 * S) r.propIn++;
            // (its sole along the primary over it)
            const q = P.find((p2) => { const L = Math.hypot(p2[2] - p2[0], p2[3] - p2[1]), ux = (p2[2] - p2[0]) / L, uz = (p2[3] - p2[1]) / L, a = (x / S - p2[0]) * ux + (z / S - p2[1]) * uz; return Math.abs(-(x / S - p2[0]) * uz + (z / S - p2[1]) * ux) < 30 && a > -30 && a < L + 30; });
            if (q) { const [sx, sz] = W(alongT ? 0 : 1, alongT ? 1 : 0), [ox, oz] = W(0, 0), sl = Math.hypot(sx - ox, sz - oz); if (Math.abs(((q[2] - q[0]) * (sz - oz) - (q[3] - q[1]) * (sx - ox)) / Math.hypot(q[2] - q[0], q[3] - q[1]) / sl) > 0.02) r.soleBad++; }
          }
          // the cantilever bars over the fronts: their inner end ≥ max(1,5 × overhang, 560) past the inner face (the projection's 3850, the recess' 2850)
          const cg = SL.slabCage(b, tc.objects), dc = 14 * S;
          for (const q of cg.bars) { if (Math.abs(q[6] - dc) > 1e-7) continue; const x0 = q[0] / S, z0 = q[2] / S, x1 = q[3] / S, z1 = q[5] / S; if (Math.abs(x0 - x1) > 1 || Math.max(z0, z1) < 3150) continue;
            const x = x0, zi = Math.min(z0, z1), here = Math.max(z0, z1) + 40 + 12 + 8 - (Math.abs(x) < 1650 ? 4150 : 3150), lim = (Math.abs(x) < 1350 ? 3850 : Math.abs(x) > 1650 && Math.abs(x) < 4150 ? 2850 : null);
            if (lim != null && zi > lim - Math.max(1.5 * here, 560) + 10) r.barsBad.push([Math.round(x), Math.round(zi), Math.round(here)]); }
          r.edgeBad = r.edgeBad.slice(0, 6); r.supBad = r.supBad.slice(0, 6); r.barsBad = r.barsBad.slice(0, 6); r.prims = P.length; r.props = F.props.length;
          out.form384[cm] = r;
        }
        // rounded corners (the owner, 2026-12-06): R 2000 asked on 1500 all round — 6 convex corners on it (the arc in the overhang), the
        // edge on the arc (± 30 mm in/out at 10…80°), every core cell still in the slab, the area less by (1 − π/4)·R² a corner; the outline's
        // boards' ends on the arc (≤ 1 mm); the plywood to the arc + 280; the bars' ends ≥ 25 inside the arc; on 300 all round — R cut to ≤ 1,03 m
        // (the arc would cut the walls); without a radius — no record of it (the old slabs as they were)
        out.round = {};
        for (const [cm, Rw] of [[1500, 2000], [300, 2000], [1500, 0]]) {
          const G = A({ follow: true, shape: 'walls', fcants: [[1, 0, cm], [-1, 0, cm], [0, 1, cm], [0, -1, cm]], round: Rw }), b = G.r, G0 = A({ follow: true, shape: 'walls', fcants: [[1, 0, cm], [-1, 0, cm], [0, 1, cm], [0, -1, cm]] });
          const r = { n: (b.round || []).length, R: (b.round || []).map((q) => Math.round(q[2] / S)), roundR: b.roundR ?? null, arcBad: 0, coreOut: 0, area: G.a, area0: G0.a, boardOff: 0, deckBad: 0, barOut: 0 };
          for (const [cs, ct, R, qs, qt] of b.round || []) for (let k = 1; k <= 8; k++) { const ang = k / 9 * Math.PI / 2, P = (rr) => B.toWorld(b, cs + qs * Math.cos(ang) * rr, ct + qt * Math.sin(ang) * rr); if (!B.beltContains(b, ...P(R - 60 * S)) || B.beltContains(b, ...P(R + 60 * S))) r.arcBad++; }
          { const CO = SL.deckOf ? null : null, core = (await import('/src/tools/belt.js')).unrle(b.core, b.ni * b.nj), MK = B.plan(b).mask; for (let k = 0; k < core.length; k++) if (core[k] && !MK[k]) r.coreOut++; }
          for (const q of B.boardsOf(b)) for (const [ps, pt] of [[q[0], q[1]], [q[2], q[3]]]) for (const [cs, ct, R, qs, qt] of b.round || []) if ((ps - cs) * qs > 1e-9 && (pt - ct) * qt > 1e-9 && Math.abs(Math.hypot(ps - cs, pt - ct) - R) > 1 * S) r.boardOff++;
          const F = SL.slabForm(b, (x, z) => tc.terrain.heightAt(x, z), null, ub.filter((q) => Math.abs(q.top - b.top) < 60 * S));
          for (const [cs, ct, R, qs, qt] of b.round || []) { const d = (R + 280 * S) / Math.SQRT2, ps = cs + qs * d, pt = ct + qt * d; if (!(F.deckPolys || []).some((P) => P.every((A, i) => { const C = P[(i + 1) % P.length]; return (C[0] - A[0]) * (pt - A[1]) - (C[1] - A[1]) * (ps - A[0]) >= -1e-12; }))) r.deckBad++; }
          for (const q of SL.slabCage(b, tc.objects).bars) for (const [x, z] of [[q[0], q[2]], [q[3], q[5]]]) { const [ps, pt] = B.toFrame(b, x, z); for (const [cs, ct, R, qs, qt] of b.round || []) if ((ps - cs) * qs > 0 && (pt - ct) * qt > 0 && Math.hypot(ps - cs, pt - ct) > R - 25 * S) r.barOut++; }
          r.cut = +((r.area0 - r.area) - (b.round || []).reduce((a, q) => a + (1 - Math.PI / 4) * (q[2] / S / 1000) ** 2, 0)).toFixed(2);
          // the realist 385, in numbers — at every arc: the steel's surface ≥ 25 inside the face (by the radius); the mesh bars' ends 25…60;
          // U-bars radial (≤ 5°), 200 ± 20 apart, ≈ πR/2 / 200 of them, none of the straight edge's within 150; the edge bars bent on
          // R − 25 − 1,5 d ± 3 with tails ≥ 600; the plywood's edge on every 1° ray R + 300 ± 25; every secondary out there ends R + 100 …
          // R + 300, every point of the plywood ≤ 250 from one, each on ≥ 2 primaries, ≤ 400 past the outer one; props ≥ 100 off the face,
          // 4–5 an arc past R − 250 (the chords'), a prop at each chord's ends
          if (b.round) {
            const cg = SL.slabCage(b, tc.objects), d = 12 * S, Z = (ps, pt) => B.roundAt(b, ps, pt),  rOf = (Zz, ps, pt) => Math.hypot(ps - Zz[0], pt - Zz[1]);
            Object.assign(r, { steelOut: -1e9, endBad: 0, ubAng: 0, ubGap: [1e9, 0], ubN: [], ubNear: 0, bentOff: 0, tails: 1e9, lipBad: [], secEnd: 0, plyFar: 0, secSup: 0, secCant: 0, propNear: 0, ringProps: [], chordEnd: 0 });
            const fr = (x, z) => B.toFrame(b, x, z);
            for (const q of cg.bars) for (const [x, z] of [[q[0], q[2]], [q[3], q[5]]]) { const [ps, pt] = fr(x, z), Zz = Z(ps, pt); if (!Zz) continue; const gap = (Zz[2] - rOf(Zz, ps, pt) - q[6] / 2) / S; r.steelOut = Math.max(r.steelOut, -gap); if (Math.abs(q[6] - d) < 1e-7 && (gap < 24.5 || gap > 60.5)) r.endBad++; }
            const arcU = [], strU = [];
            for (const u of cg.ubars) { const [ps, pt] = fr(u[0], u[2]), Zz = Z(ps, pt); (Zz ? arcU : strU).push([u, ps, pt, Zz]); if (Zz) r.steelOut = Math.max(r.steelOut, -((Zz[2] - rOf(Zz, ps, pt) - u[6] / 2) / S)); }
            for (const Zz of b.round) {
              const L = arcU.filter((q) => q[3] === Zz).map(([u, ps, pt]) => { const [ix, iz] = B.toWorld(b, Zz[0], Zz[1]), l = Math.hypot(ix - u[0], iz - u[2]); r.ubAng = Math.max(r.ubAng, Math.acos(Math.min(1, (u[3] * (ix - u[0]) + u[4] * (iz - u[2])) / l)) * 180 / Math.PI); return Math.atan2((pt - Zz[1]) * Zz[4], (ps - Zz[0]) * Zz[3]) * (Zz[2] - 31 * S); }).sort((p, q) => p - q);
              r.ubN.push([Math.round(Zz[2] / S), L.length, Math.round(Zz[2] / S * Math.PI / 2 / 200)]);
              for (let k = 1; k < L.length; k++) { const g = (L[k] - L[k - 1]) / S; r.ubGap[0] = Math.min(r.ubGap[0], g); r.ubGap[1] = Math.max(r.ubGap[1], g); }
              for (const [u] of strU) for (const [a2] of arcU.filter((q) => q[3] === Zz)) if (Math.hypot(u[0] - a2[0], u[2] - a2[2]) < 150 * S) r.ubNear++;
            }
            for (const bt of cg.bents || []) {
              let tl = 0;
              for (const [k, [u, v]] of bt.pts.entries()) { const Zz = Z(u, v); if (Zz) { if (Math.abs(rOf(Zz, u, v) - (Zz[2] - 25 * S - 1.5 * d)) > 3 * S) r.bentOff++; const gap = (Zz[2] - rOf(Zz, u, v) - d / 2) / S; r.steelOut = Math.max(r.steelOut, -gap); } }
              const p0 = bt.pts[0], p1 = bt.pts[1], pn = bt.pts.at(-1), pm = bt.pts.at(-2); tl = Math.min(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), Math.hypot(pn[0] - pm[0], pn[1] - pm[1])) / S; r.tails = Math.min(r.tails, tl);
            }
            const F2 = SL.slabForm(b, (x, z) => tc.terrain.heightAt(x, z), null, ub.filter((q) => Math.abs(q.top - b.top) < 60 * S)), polys = F2.deckPolys || [];
            const inPoly = (P, x, y) => { let sg = 0; for (let i = 0; i < P.length; i++) { const A = P[i], C = P[(i + 1) % P.length], c2 = (C[0] - A[0]) * (y - A[1]) - (C[1] - A[1]) * (x - A[0]); if (Math.abs(c2) < 1e-12) continue; if (!sg) sg = Math.sign(c2); else if (Math.sign(c2) !== sg) return false; } return true; };
            const onPly = (x, y) => polys.some((P) => inPoly(P, x, y));
            for (const [cs, ct, R, qs, qt] of b.round) for (let deg = 0; deg <= 90; deg++) { const a = deg * Math.PI / 180; let e = R; const inRect = (x, y) => F2.deck.some(([a0, b0, a1, b1]) => x >= a0 && x <= a1 && y >= b0 && y <= b1); if (inRect(cs + qs * Math.cos(a) * (R + 420 * S), ct + qt * Math.sin(a) * (R + 420 * S))) continue; for (let rr = R; rr <= R + 450 * S; rr += 5 * S) { if (onPly(cs + qs * Math.cos(a) * rr, ct + qt * Math.sin(a) * rr)) e = rr; else break; } const dd = (e - R) / S - 300; if (Math.abs(dd) > 25) r.lipBad.push([Math.round(R / S), deg, Math.round(dd)]); }
            const P = F2.prim, Sc = F2.sec;
            const cross = (q, p2) => { const d1 = (p2[2] - p2[0]) * (q[3] - q[1]) - (p2[3] - p2[1]) * (q[2] - q[0]); if (Math.abs(d1) < 1e-12) return null; const t = ((q[0] - p2[0]) * (q[3] - q[1]) - (q[1] - p2[1]) * (q[2] - q[0])) / d1, u = ((q[0] - p2[0]) * (p2[3] - p2[1]) - (q[1] - p2[1]) * (p2[2] - p2[0])) / d1; return t >= -0.001 && t <= 1.001 && u >= -0.001 && u <= 1.001 ? u : null; };
            for (const q of Sc) {
              // (an end out past the arc, at this corner: that end's secondary)
              const e0 = Z(q[0], q[1]), e1 = Z(q[2], q[3]), r0 = e0 ? rOf(e0, q[0], q[1]) : -1, r1 = e1 ? rOf(e1, q[2], q[3]) : -1, out = r1 > r0 ? 1 : 0, Zz = out ? e1 : e0, ro = Math.max(r0, r1); if (!Zz || ro < Zz[2]) continue;
              if (ro < Zz[2] + 100 * S - 1e-6 || ro > Zz[2] + 300 * S + 1e-6) { r.secEnd++; (r.secEndAt ||= []).length < 4 && r.secEndAt.push([...q.slice(0, 4).map((v) => Math.round(v / S)), Math.round((ro - Zz[2]) / S)]); }
              const us = P.map((p2) => cross(q, p2)).filter((u) => u != null); if (!us.length) r.secSup0 = (r.secSup0 || 0) + 1; if (us.length < 2) { r.secSup++; (r.secSupAt ||= []).length < 4 && r.secSupAt.push([...q.slice(0, 4).map((v) => Math.round(v / S)), Math.round(Zz[2] / S), Math.round(r0 / S), Math.round(r1 / S), P.filter((p2) => Z((p2[0] + p2[2]) / 2, (p2[1] + p2[3]) / 2) === Zz).map((p2) => [Math.round(rOf(Zz, p2[0], p2[1]) / S), Math.round(rOf(Zz, p2[2], p2[3]) / S)]).slice(0, 12)]); }
              const L = Math.hypot(q[2] - q[0], q[3] - q[1]), farU = out ? Math.max(...us) : Math.min(...us); if (us.length && (out ? 1 - farU : farU) * L > 400 * S + 1e-6) r.secCant++;
            }
            for (const [cs, ct, R, qs, qt] of b.round) for (let x = 0; x <= R + 300 * S; x += 50 * S) for (let y = 0; y <= R + 300 * S; y += 50 * S) {
              const ps = cs + qs * x, pt = ct + qt * y, rr = Math.hypot(x, y); if (rr < R - 400 * S || !onPly(ps, pt)) continue;
              const dmin = Math.min(...Sc.map((q) => { const L2 = (q[2] - q[0]) ** 2 + (q[3] - q[1]) ** 2, u = Math.max(0, Math.min(1, ((ps - q[0]) * (q[2] - q[0]) + (pt - q[1]) * (q[3] - q[1])) / L2)); return Math.hypot(ps - q[0] - u * (q[2] - q[0]), pt - q[1] - u * (q[3] - q[1])); }));
              if (dmin > 250 * S + 1e-6) r.plyFar++;
            }
            for (const Zz of b.round) { let nR = 0; for (const p2 of F2.props) { const [ps, pt] = fr(p2[0], p2[1]); if (B.roundAt(b, ps, pt, 400 * S, 150 * S) !== Zz) continue;   /* (the props on the square's edge — shared with the strips — too) */ const rr = rOf(Zz, ps, pt); if (Z(ps, pt) === Zz && rr > Zz[2] - 100 * S + 1e-6) { r.propNear++; (r.propAt ||= []).length < 4 && r.propAt.push([Math.round(ps / S), Math.round(pt / S), Math.round((rr - Zz[2]) / S)]); } if (rr > Zz[2] - 250 * S) nR++; } r.ringProps.push(nR); }
            for (const q of P) { const Zz = Z((q[0] + q[2]) / 2, (q[1] + q[3]) / 2); if (!Zz || Math.abs(rOf(Zz, q[0], q[1]) - (Zz[2] - 125 * S)) > 1 * S) continue; for (const [ex, ey] of [[q[0], q[1]], [q[2], q[3]]]) if (!F2.props.some((p2) => { const [ps, pt] = fr(p2[0], p2[1]); return Math.hypot(ps - ex, pt - ey) < 50 * S; })) r.chordEnd++; }
            // (385-2: no two beams of a level into each other at a corner — a chord's ends butt over the prop: the boxes in plan, 80 / 100 wide)
            r.overlap = 0;
            const box = (q, w) => { const L = Math.hypot(q[2] - q[0], q[3] - q[1]), ux = (q[2] - q[0]) / L, uy = (q[3] - q[1]) / L; return { c: [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2], u: [ux, uy], h: [L / 2, w / 2] }; };
            const sep = (A, Bx) => { for (const ax of [A.u, [-A.u[1], A.u[0]], Bx.u, [-Bx.u[1], Bx.u[0]]]) { const pr = (X) => Math.abs(X.u[0] * ax[0] + X.u[1] * ax[1]) * X.h[0] + Math.abs(-X.u[1] * ax[0] + X.u[0] * ax[1]) * X.h[1], d0 = Math.abs((Bx.c[0] - A.c[0]) * ax[0] + (Bx.c[1] - A.c[1]) * ax[1]); if (d0 >= pr(A) + pr(Bx) - 1 * S) return true; } return false; };
            for (const L of [P, Sc]) { const qz = L.filter((q) => Z((q[0] + q[2]) / 2, (q[1] + q[3]) / 2)), inZ = qz.map((q) => box(q, (q[4] ? 100 : 80) * S)); for (let i = 0; i < inZ.length; i++) for (let j = i + 1; j < inZ.length; j++) if (!sep(inZ[i], inZ[j])) { r.overlap++; (r.ovAt ||= []).length < 3 && r.ovAt.push([qz[i], qz[j]].map((q) => q.slice(0, 4).map((v) => Math.round(v / S)))); } }
            r.steelOut = Math.round(r.steelOut * 10) / 10; r.ubAng = +r.ubAng.toFixed(1); r.ubGap = r.ubGap.map(Math.round); r.tails = Math.round(r.tails); r.lipBad = r.lipBad.slice(0, 6);
          }
          out.round[`${cm}/${Rw}`] = r;
        }
        // some corners only (the owner: «а если нужно скруглить не все углы?»): the back-right corner R 2000 on 1500 — that one; the overhang
        // then 1200 with the same list — still that corner (it follows); the projection's front-left R 800 added — two; all from a slab
        // «all corners» (_roundKeep) — six
        { const four = (cm) => [[1, 0, cm], [-1, 0, cm], [0, 1, cm], [0, -1, cm]], G0 = A({ follow: true, shape: 'walls', fcants: four(1500) }).r;
          const near = (b, x, z) => (b.corners || []).map((q) => [q, Math.hypot(q[0] / S - x, q[1] / S - z)]).sort((p, q) => p[1] - q[1])[0][0];
          const c1 = near(G0, 5650, -4650), l1 = [[c1[0], c1[1], 2000, c1[2], c1[3]]];
          const g1 = A({ follow: true, shape: 'walls', fcants: four(1500), roundAt: l1 }).r, g2 = A({ follow: true, shape: 'walls', fcants: four(1200), roundAt: l1 }).r;
          const c2 = near(G0, -3150, 5650), g3 = A({ follow: true, shape: 'walls', fcants: four(1500), roundAt: [...l1, [c2[0], c2[1], 800, c2[2], c2[3]]] }).r;
          const at = (b) => (b.round || []).map((q) => { const [x, z] = B.toWorld(b, q[0] + q[3] * q[2], q[1] + q[4] * q[2]); return [Math.round(x / S), Math.round(z / S), Math.round(q[2] / S)]; });
          const all = A({ follow: true, shape: 'walls', fcants: four(1500), round: 2000 }).r, keep = tc.wallTool._roundKeep(all), g4 = A({ follow: true, shape: 'walls', fcants: four(1500), roundAt: keep }).r;
          out.roundOne = { corners: (G0.corners || []).length, one: at(g1), moved: at(g2), two: at(g3), keep: (g4.round || []).length, keepR: at(g4).map((q) => q[2]).sort((p, q) => p - q) }; }
      }
      if (k === 'pieces') {
        // from every piece the same slab; the three ways of the owner: flush, an overhang on the side touched (then another), all round
        out.fromEach = [[-1500, -2000], [2000, -1000], [-300, 2000], [2000, 1500]].map(([x, z]) => { const G = SL.findSlab(tc, new THREE.Vector3(MM(x), top, MM(z)), null, null, 0); return G ? +G.area.toFixed(2) : null; });
        out.clip = F && F.rec.clip.map((v) => Math.round(v / S));
        const wt = tc.wallTool, st = tc.settings, at = (x, z) => new THREE.Vector3(MM(x), top, MM(z)), put = (G) => { if (G?.replace) tc.objects.remove(G.replace); if (G) tc.objects.add(G.rec); };
        st.slabSides = 'one'; st.slabCant = 0; const F0 = wt._slabAt(at(-1500, -2000), null, null); put(F0);
        st.slabCant = 300; const F1 = wt._slabAt(at(2000, 1500), null, null); put(F1);
        const F2 = wt._slabAt(at(-1500, -2000), null, null); put(F2);
        st.slabCant = 0; const F3 = wt._slabAt(at(2000, 1500), null, null); put(F3);
        st.slabSides = 'all'; st.slabCant = 300; const F4 = wt._slabAt(at(-300, 2000), null, null); put(F4);
        st.slabSides = 'one'; st.slabCant = 0;
        // the formwork under it (the realist 380): props and primaries off the masonry's faces (sole Ø/2 100, beam 40 + 20), each piece of
        // a secondary on two primaries at least
        const FB = await import('/src/tools/freeBrick.js'), BL = await import('/src/tools/belt.js'), ub = FB.unitBoxes(tc).filter((q) => q.u.kind !== 'prop');
        const dBox = (x, z, q) => { const dx = x - q.x, dz = z - q.z, a = Math.abs(dx * q.ux + dz * q.uz) - q.hl, c2 = Math.abs(-dx * q.uz + dz * q.ux) - q.hw; return Math.hypot(Math.max(a, 0), Math.max(c2, 0)) + Math.min(Math.max(a, c2), 0); };
        out.form = [F0, F1, F4].map((G) => {
          const b = G.rec; out.lines ||= []; const f = SL.slabForm(b, (x, z) => tc.terrain.heightAt(x, z), null, ub.filter((q) => Math.abs(q.top - b.top) < 60 * S)), r = { props: f.props.length, propIn: 0, primIn: 0, secOne: 0, sec: f.sec.length };
          for (const [x, z] of f.props) if (Math.min(...ub.map((q) => dBox(x, z, q))) < 100 * S - 1e-9) r.propIn++;
          for (const [s0, t0, s1, t1] of f.prim) for (let k = 0; k <= 20; k++) { const [x, z] = BL.toWorld(b, s0 + (s1 - s0) * k / 20, t0 + (t1 - t0) * k / 20); const dd = Math.min(...ub.map((q) => dBox(x, z, q))); if (dd < 60 * S - 1e-9) { r.primIn++; (r.primAt ||= []).push([Math.round(s0 / S), Math.round(t0 / S), Math.round(t1 / S), Math.round(dd / S)]); break; } }
          // (any way the beams run — a strip of an overhang has its secondaries across it: on ≥ 2 primaries crossing it)
          for (const q of f.sec) { const [a, t, e, t1q] = q, n = f.prim.filter((p2) => { const d1 = (p2[2] - p2[0]) * (t1q - t) - (p2[3] - p2[1]) * (e - a); if (Math.abs(d1) < 1e-12) return false; const u = ((a - p2[0]) * (t1q - t) - (t - p2[1]) * (e - a)) / d1, v = ((a - p2[0]) * (p2[3] - p2[1]) - (t - p2[1]) * (p2[2] - p2[0])) / d1; return u >= -0.001 && u <= 1.001 && v >= 0.01 && v <= 0.99; }).length; if (n < (Math.hypot(e - a, t1q - t) < 1000 * S ? 1 : 2)) { r.secOne++; if ((r.secAt ||= []).length < 4) r.secAt.push([a, t, e, t1q].map((v) => Math.round(v / S))); } }
          // (every beam on brackets has them: ≥ max(2, ⌈L / 1,2 m⌉ + 1), each its web on the masonry's face (≤ 2 mm off))
          r.brackets = f.brackets.length; r.brOff = f.brackets.length ? Math.max(...f.brackets.map(([x, z]) => Math.round(Math.min(...ub.map((q) => Math.abs(dBox(x, z, q)))) / S))) : 0;
          r.prims = [...new Set(f.prim.map((q) => Math.round(q[0] / S)))]; r.clip = b.clip.map((v) => Math.round(v / S));
          return r;
        });
        // a touch, not the tray (the owner, 2026-12-05: «нужно просто касаться или каждый раз переносить заново?»): on the flush slab's
        // formwork, the slider at 400, a finger down and up by the pier at the front — the overhang there
        { for (const q of tc.objects.all('belt')) tc.objects.remove(q.id); st.slabSides = 'one'; st.slabCant = 0; put(wt._slabAt(at(-1500, -2000), null, null));
          st.slabCant = 400; tc.setTool('wall'); Object.assign(tc.settings, { wallKind: 'slab' }); tc.applySettings?.(); wt.mode = 'lay';
          const P = at(-300, 2000); tc.rig.goal.target.copy(P); tc.rig.target.copy(P); tc.rig.goal.dist = tc.rig.dist = 6 / 10.4651; for (let k = 0; k < 4; k++) tc.simulate(0.05); tc.camera.updateMatrixWorld(); tc.camera.updateProjectionMatrix?.();
          const v = P.clone().project(tc.camera), R = tc.renderer.domElement.getBoundingClientRect(), cx = R.left + (v.x + 1) / 2 * R.width, cy = R.top + (1 - v.y) / 2 * R.height;
          const ev = (type) => new PointerEvent(type, { clientX: cx, clientY: cy, bubbles: true }), e1 = ev('pointerdown'); document.dispatchEvent(e1);
          const n0 = tc.objects.all('belt').length, pp = wt._pt(P.clone(), e1); wt.down(P.clone(), e1); const T = wt._slabT && { ...wt._slabT, p: [Math.round(wt._slabT.p.x * 10465), Math.round(wt._slabT.p.y * 10465), Math.round(wt._slabT.p.z * 10465)] }; wt.up(); const b = tc.objects.all('belt'); st.slabCant = 0; out.tapDbg = { n0, T, pp: [Math.round(pp.x * 10465), Math.round(pp.y * 10465), Math.round(pp.z * 10465)], top: Math.round(b[0].top * 10465), kind: wt.kind, mode: wt.mode, toasts: [...document.querySelectorAll('.toast')].map((q) => q.textContent).slice(-2) };
          out.tap = { slabs: b.length, area: b[0] ? +(SL.plan ? 0 : 0) + +(b[0].lv.length * 0.01).toFixed(2) : null, cants: b[0]?.cants || null }; }
        // the slab's thickness from the menu (the owner, 2026-12-12: «как регулировать толщину перекрытия?»): 250 on a new formwork; 180 on it
        // (no cage, no concrete) — replaced; its cage's bars inside the slab, the top ones under its top by the cover
        { for (const q of tc.objects.all('belt')) tc.objects.remove(q.id); st.slabSides = 'one'; st.slabCant = 0; st.slabH = 250;
          const T1 = wt._slabAt(at(-1500, -2000), null, null); put(T1); st.slabH = 180; const T2 = wt._slabAt(at(-1500, -2000), null, null); put(T2);
          const b2 = tc.objects.all('belt')[0], cg = SL.slabCage(b2, tc.objects), ys = cg.bars.flatMap((r) => [r.a?.[1] ?? r[1], r.b?.[1] ?? r[4]]).filter((v) => typeof v === 'number');
          out.thick = { h1: T1 && Math.round(T1.rec.H / S), h2: T2 && Math.round(T2.rec.H / S), replace: !!T2?.replace, n: tc.objects.all('belt').length, h: Math.round(b2.H / S),
            low: Math.round((Math.min(...ys) - b2.top) / S), high: Math.round((b2.top + b2.H - Math.max(...ys)) / S), bars: cg.bars.length, bar0: JSON.stringify(cg.bars[0]).slice(0, 120) };
          delete st.slabH; }
        out.ways = { flush: F0 && +F0.area.toFixed(2), side: F1 && [F1.replace != null, +F1.area.toFixed(2), F1.rec.cants, F1.why || null, F1.side, F1.exists], two: F2 && [F2.replace != null, +F2.area.toFixed(2), (F2.rec.cants || []).length], back: F3 && [F3.replace != null, +F3.area.toFixed(2), (F3.rec.cants || []).length], all: F4 && [+F4.area.toFixed(2), (F4.rec.cants || []).length], slabs: tc.objects.all('belt').length };
      }
    }
    return out;
  });
  check('a U of walls 4 × 4 m (open on one side): the slab over all of it — within 1 m² of the closed box, its middle under the slab; with a 1,5 m cantilever + 6,4 m²', o.U >= o.box - 1 && o.Umiddle && Math.abs(o.Ucant - o.U - 6.45) < 0.6, JSON.stringify(o));
  check('side walls of unequal length: closed at the shorter one\'s end (> 14 m²)', o.Uuneven > 14, JSON.stringify(o));
  check('an L (walls at one end of the open sides), an L-shaped house, a U wider than 6 m: not closed over (as before: 2,4 / 52,9 / 4,5 m²)', o.L < 3 && Math.abs(o.Lhouse - 52.9) < 1 && o.Uwide < 6, JSON.stringify(o));
  // (the owner, 2026-12-04: «хотел сделать перекрытие, но не смог» — separate pieces: 1 flush, 2 an overhang on some sides, 3 all round)
  check('separate pieces of masonry (an L, a wall, a pier, a short wall): from any of them one slab over all, flush with their outer faces (4,3 × 4,3 m = 18,5 m²)', o.fromEach.every((a) => a != null && Math.abs(a - 18.49) < 0.5) && Math.abs(o.clip[0] - o.clip[2]) > 0, JSON.stringify({ fromEach: o.fromEach, clip: o.clip }));
  check('…an overhang of 300 on the side touched — then on another, then taken off the first; 300 all round = 4,9 × 4,9 m (one formwork, replaced)', o.ways.flush && Math.abs(o.ways.side[1] - 18.49 - 1.29) < 0.3 && o.ways.side[0] && o.ways.two[0] && o.ways.two[2] === 2 && o.ways.back[2] === 1 && Math.abs(o.ways.all[0] - 24.01) < 0.6 && o.ways.all[1] === 4 && o.ways.slabs === 1, JSON.stringify(o.ways));
  check('…its formwork (flush, a side, all round): no prop (its sole) or primary beam in the masonry, every piece of a secondary on two primaries, a beam by a wall on brackets on its face (≤ 2 mm)', o.form.every((r) => r.props > 0 && r.propIn === 0 && r.primIn === 0 && r.secOne === 0 && r.brOff <= 2) && o.form.slice(1).every((r) => r.brackets >= 2), JSON.stringify(o.form));
  check('…a touch on the formwork by a side (not the tray): the overhang there — 400 on the front, one formwork (18,5 + 1,7 m²)', o.tap.slabs === 1 && JSON.stringify(o.tap.cants) === '[[0,1,400]]' && Math.abs(o.tap.area - 20.21) < 0.3, JSON.stringify({ ...o.tap, dbg: o.tapDbg }));
  check('the slab\'s thickness slider: a new formwork 250 mm; 180 on it (nothing in it yet) — replaced, one formwork; its bars inside, the top ones ≥ 25 mm under the top', o.thick && o.thick.h1 === 250 && o.thick.h2 === 180 && o.thick.replace && o.thick.n === 1 && o.thick.h === 180 && o.thick.low >= 20 && o.thick.high >= 25, JSON.stringify(o.thick));
  check('a house with a part standing out (the owner\'s picture): the slab by the walls 55,6 m² (steps kept), as a rectangle 60,6 m²; 300 all round goes round the step — 65,3 m², over the recessed front walls, not in the air before them (the old way put it there)', Math.abs(o.step.walls - 55.59) < 1.5 && Math.abs(o.step.solid - 60.59) < 1.5 && Math.abs(o.step.walls300 - 65.31) < 1.8 && o.step.overRecess && !o.step.airBefore && o.step.oldAir, JSON.stringify(o.step));
  { const R = o.round || {}, a = R['1500/2000'], b = R['300/2000'], z = R['1500/0'];
    check('rounded corners R 2000 on 1500 all round: 6 corners on it (two of the projection R 1000 — its side 1 m to the step), the edge on the arc, the walls untouched, area less by (1 − π/4)·R² a corner (± 0,2 m²), boards on the arc, plywood to the arc + 280, bars ≥ 25 inside it; the realist 385: steel ≥ 25 in by the radius, bar ends 25–60, U-bars radial every 200, edge bars bent with 600 tails, plywood R + 300 ± 25 on every ray (not over another edge), secondaries radial to R + 200 on ≥ 2 rings, props ≥ 100 off the face, chords on props, no two beams of a level into each other (385-2); a thin overhang (300, R 1 m) — one ring 100 in (the 384-2 rule), every secondary on it, ≤ 400 past it, props ≥ 100 off the face; on 300 — R ≤ 1030 (the arc would cut the walls); no radius — no record',
      a && a.n === 6 && JSON.stringify(a.R.slice().sort((p, q) => p - q)) === '[1000,1000,2000,2000,2000,2000]' && a.steelOut <= -25 && !a.endBad && a.ubAng <= 5 && a.ubGap[0] >= 180 && a.ubGap[1] <= 220 && a.ubN.every(([, n, w]) => Math.abs(n - w) <= 1) && !a.ubNear && !a.bentOff && a.tails >= 600 && !a.lipBad.length && !a.secEnd && !a.plyFar && !a.secSup && !a.secCant && !a.propNear && a.ringProps.every((v) => v >= 4 && v <= 5) && !a.chordEnd && !a.overlap && b.steelOut <= -25 && !b.endBad && !b.overlap && !b.propNear && !b.secCant && !b.secSup0 && !b.secEnd && !b.lipBad.length && !a.arcBad && !a.coreOut && Math.abs(a.cut) <= 0.2 && !a.boardOff && !a.deckBad && !a.barOut && b && b.n === 6 && b.R.every((v) => v <= 1030 && v >= 200) && !b.coreOut && !b.arcBad && z && !z.n && z.roundR == null && z.area === z.area0, JSON.stringify(R)); }
  { const q = o.roundOne || {};
    check('…some corners only: the corner touched (5650, −4650) R 2000 — only it; the overhang 1200 — still that corner (4350 … −4350 out); a second R 800; «all» kept as a list — the same six', q.corners === 6 && q.one?.length === 1 && q.one[0][0] === 5650 && q.one[0][1] === -4650 && q.one[0][2] === 2000 && q.moved?.length === 1 && q.moved[0][0] === 5350 && q.moved[0][1] === -4350 && q.two?.length === 2 && q.two.some((v) => v[2] === 800) && q.keep === 6 && JSON.stringify(q.keepR) === '[1000,1000,2000,2000,2000,2000]', JSON.stringify(q)); }
  for (const cm of [300, 1500]) { const r = o.form384?.[cm];
    check(`…${cm} all round (the realist 384, 2 rounds): no hole in the deck, none over the masonry, the plywood ≥ 280 past the edge; one primary a strip ≤ 400 (none within 150), props on a line ≥ 600; every edge = the wall's outer face + ${cm} ± 6; the overhang's primaries parallel to their face, each on ≥ 2 supports ≤ 1,2 m apart, ≤ 300 past them; every secondary on ≥ 2 primaries; no H20 under 1 m; no beams of a level crossing; props ≥ 130 off the masonry, soles along their beam; brackets bolted through the wall; cantilever bars ≥ max(1,5 × ${cm}, 560) past the inner face`,
      r && !r.edgeBad.length && !r.primBad && !r.holes && !r.deckInWall && !r.near150 && !r.props600 && !r.lipBad && (cm <= 400 || r.brackets > 0) && !r.supBad.length && !r.secBad && !r.yellowShort && !r.cross && !r.propIn && !r.soleBad && r.brBolt === r.brackets && !r.barsBad.length, JSON.stringify(r)); }
  check('…300 on the front only: the projection\'s front and the recessed fronts get it, the back not', o.step.frontProj && o.step.frontRecess && !o.step.frontBack, JSON.stringify(o.step));
  check('…two walls 8 m apart: no slab between them (a span over 6 m)', (o.far || 0) < 8, JSON.stringify({ far: o.far }));
  check('slab over three walls: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2fc. EPS sheets at the corners of a box of walls (the owner, 2026-12-04: «посмотри как ложится утеплитель на углы, почему так?
// там потом дыры — клей и всё остальное не ложится»; the realist's list, one pack): every face filled by «Фасад» (an area over the whole
// face) — the faces covered, the corner columns 100 × 100 filled, the corners in turn by the row, no piece under 200, the rows one line at
// a corner, the dowels off the cuts and the masonry's ends, the glue on everywhere, the end's boards on the masonry ------------------
// ---- 2ub. Chromium: U-bars at a slab's free edges (380, the realist) — a slab on piles (all edges free) and a slab over a «П» (its open side) --
if (want('2ub')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, U = await import('/scripts/closeups/ubox.mjs'); await U.setup();
    const SL = await import('/src/tools/slab.js'), RB = await import('/src/world/rebar.js'), B = await import('/src/tools/belt.js'), S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, mm = (v) => Math.round(v / S * 10) / 10;
    const out = [];
    for (const b of tc.objects.all('belt').filter(SL.isSlab)) {
      const r = SL.slabCage(b, tc.objects), D = SL.deckOf(b), P = B.plan(b), F = SL.SLAB;
      // (free: in the slab, no masonry under it with its top at the soffit, no column's top — what carries the slab)
      const FB = await import('/src/tools/freeBrick.js'), boxes = tc.objects.all('unit').filter((u) => u.p && u.s && u.q).map(FB.boxOf).filter((q) => Math.abs(q.top - b.top) < 60 * S);
      const freeAt = (x, z) => inS(x, z) && !boxes.some((q) => Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) <= q.hl && Math.abs(-(x - q.x) * q.uz + (z - q.z) * q.ux) <= q.hw);
      // (how far to the slab's face from a point, along a way)
      // (the slab's concrete: its cells, out to its true outline (b.clip — the walls' faces) where that lies past the cells' edge)
      const inS = (x, z) => { let [s0, t0] = B.toFrame(b, x, z); const C = b.clip; if (C && (s0 < C[0] || s0 > C[2] || t0 < C[1] || t0 > C[3])) return false;
        const i = Math.min(b.ni - 1, Math.max(0, Math.floor(s0 / b.c))), j = Math.min(b.nj - 1, Math.max(0, Math.floor(t0 / b.c))); return !!P.mask[j * b.ni + i]; };
      const toFace = (x, z, ux, uz) => { let k = 0; while (k < 3000 && inS(x + ux * (k + 1) * S, z + uz * (k + 1) * S)) k++; return k; };
      let inner = 0; for (let j = 1; j < b.nj; j++) for (let i = 1; i < b.ni; i++) if ([[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(([a, q]) => P.mask[q * b.ni + a]).length === 3) inner++;
      const o1 = { inner, piles: b.piles || 0, ub: r.ubars.length, upright: [], legsY: new Set(), Hs: new Set(), legShort: 0, legOut: 0, ends: { free: 0, near: [], unmatched: 0 }, clash: [], diag: 0 };
      for (const [x, y, z, ix, iz, Hh, d, leg] of r.ubars) {
        o1.upright.push(toFace(x, z, -ix, -iz)); o1.legsY.add(mm(y - b.top)); o1.legsY.add(mm(y + Hh - b.top)); o1.Hs.add(mm(Hh));
        if (leg < 2 * b.H - 1e-6 && leg < 0.9 * toFace(x, z, ix, iz) * S) o1.legShort++;
        const ex = x + ix * leg, ez = z + iz * leg; if (!inS(ex, ez) || toFace(ex, ez, ix, iz) < 25 - 1) o1.legOut++;
      }
      // the mesh's bars that end at a free face: ≥ 45 off it, a U-bar beside each (its upright on the same line, within 15 of the bar's axis + d + 1,5)
      const yb1 = b.top + (F.cover + F.bar / 2) * S;
      for (const q of r.bars) {
        const dx = q[3] - q[0], dz = q[5] - q[2], L = Math.hypot(dx, dz); if (L < 1e-9 || Math.abs(q[1] - q[4]) > 1e-6) continue;
        const ux = dx / L, uz = dz / L;
        for (const [x, z, sx] of [[q[3], q[5], 1], [q[0], q[2], -1]]) {
          const f = toFace(x, z, ux * sx, uz * sx), fx = x + ux * sx * (f + 3) * S, fz = z + uz * sx * (f + 3) * S;
          if (f > 120 || !freeAt(x + ux * sx * (f - 3) * S, z + uz * sx * (f - 3) * S)) continue;
          o1.ends.free++; if (f < 44.5) o1.ends.near.push(f);
          if (Math.abs(q[1] - yb1) > 1e-6 && Math.abs(q[1] - (yb1 + F.bar * S)) > 1e-6) continue;   // (the bottom mat's: one U a line)
          const m = r.ubars.some(([X, Y, Z, ix, iz]) => ix * -sx * ux + iz * -sx * uz > 0.99 && Math.abs((X - x) * -uz + (Z - z) * ux) < (F.bar + 1.5 + 15) * S && Math.abs(Y - q[1]) < 1e-6 && Math.hypot(X - x, Z - z) < 80 * S);
          if (!m) o1.ends.unmatched++;
        }
        if (Math.abs(Math.abs(ux) - Math.SQRT1_2) < 0.02 && L > 700 * S) o1.diag++;
      }
      // every pair of the steel: axes ≥ (d1 + d2)/2 − 0,5 mm apart (a U's own legs and upright share their bends)
      const segs = RB.rodsOf(r).map((q, i) => [...q, i < r.bars.length ? -1 : Math.floor((i - r.bars.length) / 3)]);
      const V = (a) => ({ x: a[0], y: a[1], z: a[2] }), sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
      const segD = (p1, q1, p2, q2) => { const d1 = sub(q1, p1), d2 = sub(q2, p2), r0 = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r0); let s0, t0; const c0 = dot(d1, r0), bb = dot(d1, d2), den = a * e - bb * bb;
        s0 = den > 1e-18 ? Math.min(1, Math.max(0, (bb * f - c0 * e) / den)) : 0; t0 = (bb * s0 + f) / e; if (t0 < 0) { t0 = 0; s0 = Math.min(1, Math.max(0, -c0 / a)); } else if (t0 > 1) { t0 = 1; s0 = Math.min(1, Math.max(0, (bb - c0) / a)); }
        const c1 = [p1[0] + d1[0] * s0, p1[1] + d1[1] * s0, p1[2] + d1[2] * s0], c2 = [p2[0] + d2[0] * t0, p2[1] + d2[1] * t0, p2[2] + d2[2] * t0]; return Math.hypot(...sub(c1, c2)); };
      for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
        const A = segs[i], C = segs[j]; if (A[7] >= 0 && A[7] === C[7]) continue;
        const need = (A[6] + C[6]) / 2 - 0.5 * S, dd = segD(A.slice(0, 3), A.slice(3, 6), C.slice(0, 3), C.slice(3, 6));
        if (dd < need && o1.clash.length < 8) o1.clash.push([i, j, mm(dd), mm(need)]);
      }
      // (the ties on the U-bars' legs: each where the leg crosses a bar — the bar across it, its axis d/2 over or under the tie (the realist 380-2:
      // the ties hung in the air as flat rings))
      o1.legTies = 0; o1.legTiesBad = [];
      for (const [x, y, z, ix, iz, Hh, d, leg] of r.ubars) for (const tt of r.ties) {
        const dx = tt[0] - x, dz = tt[2] - z, al = dx * ix + dz * iz, ac = -dx * iz + dz * ix;
        if (Math.abs(ac) > 3 * S || al < 0 || al > leg || !(Math.abs(tt[1] - y) < d || Math.abs(tt[1] - (y + Hh)) < d)) continue;
        o1.legTies++;
        const ok = r.bars.some((q) => { const bx = q[3] - q[0], bz = q[5] - q[2], L = Math.hypot(bx, bz); if (L < 1e-9 || Math.abs((bx * ix + bz * iz) / L) > 0.2) return false;
          const t0 = ((tt[0] - q[0]) * bx + (tt[2] - q[2]) * bz) / (L * L), px = q[0] + bx * t0, pz = q[2] + bz * t0; return t0 >= -0.01 && t0 <= 1.01 && Math.hypot(px - tt[0], pz - tt[2]) < 1 * S && Math.abs(Math.abs(q[1] - tt[1]) - d / 2) < 0.6 * S; });
        if (!ok && o1.legTiesBad.length < 4) o1.legTiesBad.push([mm(tt[0]), mm(tt[1] - b.top), mm(tt[2])]); else if (!ok) o1.legTiesBad.push(1);
      }
      o1.upright = [Math.min(...o1.upright), Math.max(...o1.upright)]; o1.legsY = [...o1.legsY].sort((p, q) => p - q); o1.Hs = [...o1.Hs];
      out.push(o1);
    }
    return out;
  });
  check('U-bars at a slab\'s free edges (380, the realist): the slab on piles and the slab over the «П» — U-bars there, none where a wall is under the edge; their uprights 31 ± 2 off the face; legs on the mats\' layers (31/157, 43/169), H 126; a leg ≥ 2H or cut to the slab, inside it by the cover', o.length === 2 && o.every((q) => q.ub > 10 && Math.abs(q.upright[0] - 31) <= 2 && Math.abs(q.upright[1] - 31) <= 2 && q.Hs.length === 1 && Math.abs(q.Hs[0] - 126) <= 1 && q.legShort === 0 && q.legOut === 0), JSON.stringify(o.map((q) => ({ ...q, clash: undefined, ends: undefined }))));
  check('…the mesh\'s bars end ≥ 45 off a free face, a U-bar beside each line of them', o.every((q) => q.ends.free > 10 && q.ends.near.length === 0 && q.ends.unmatched === 0), JSON.stringify(o.map((q) => q.ends)));
  check('…every pair of the steel apart by their radii (− 0,5 mm): no bar\'s end in a U\'s upright, none through another at a corner', o.every((q) => q.clash.length === 0), JSON.stringify(o.map((q) => q.clash)));
  check('…an inside corner of a slab\'s outline: two diagonal bars at it', o.every((q) => q.diag >= 2 * q.inner), JSON.stringify(o.map((q) => [q.diag, q.inner])));
  check('…the U-bars\' legs tied where they cross bars — the bar across each tie, d/2 over or under it, within 1 mm (no ring in the air)', o.every((q) => q.legTies >= 2 * q.ub && q.legTiesBad.length === 0), JSON.stringify(o.map((q) => ({ n: q.legTies, ub: q.ub, bad: q.legTiesBad.slice(0, 4) }))));
  check('U-bars: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2bk. Chromium: machines and loose units (380, the realist): a block shoved by the loader's bucket, a held one stops it, a fresh bed
// gives, a brick flat run over by a wheel, a pinned block crushed by a wheel, a block crushed under the excavator's track --------------
if (want('2bk')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const out = {};
    try {
    const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, M = 1 / SC, t = tc.terrain, mt = tc.machineTool;
    const frames = (n, f) => { for (let i = 0; i < n; i++) { tc.simulate(1 / 30, 1 / 30); f?.(); } };
    for (const r of tc.objects.all().filter((q) => ['form', 'cage', 'column', 'siteprop', 'unit', 'wall', 'bar'].includes(q.type))) tc.objects.remove(r.id);
    tc.setTool('machine'); mt.enter('loader');
    for (let i = 0; i < 400 && !mt.loader?.loaded; i++) await new Promise((r) => setTimeout(r, 50));
    const L = mt.loader, LD = mt._loaderDims(), g = (x, z = 0) => t.heightAt(x * M, z * M);
    const unit = (x, z, s, extra = {}, kind = 'block') => tc.objects.add({ type: 'unit', free: true, kind, p: [x * M, g(x, z) + s[1] / 2 * M, z * M], s: s.map((v) => v * M), q: [0, 0, 0, 1], row: 0, i: 0, ...extra });
    const GB = [0.6, 0.25, 0.3], pose = (bucket) => { L.place(t, -4 * M, 0, 0); frames(2); mt.joystick('r', 0, bucket); frames(bucket ? 70 : 2); mt.joystick('r', 0, 0); frames(5); };
    const run = (n = 150) => { const x0 = L.x; let nod = 0; mt._rollPeak = 0; mt.joystick('l', 0, -1); frames(n, () => { if (mt._bump?.M === L) nod = Math.max(nod, Math.abs(mt._bump.ang || 0)); }); mt.joystick('l', 0, 0); frames(90); return { trav: (L.x - x0) * SC, nod: nod * 180 / Math.PI, roll: (mt._rollPeak || 0) * 180 / Math.PI }; };
    const clear = () => { for (const r of tc.objects.all('unit')) tc.objects.remove(r.id); frames(1); };
    // A: the bucket on the ground, a block lying 1 m ahead of where it starts — shoved along; the drive as fast as with nothing there
    pose(1); const free = run(); clear();
    pose(1); { const u = unit(-1.4, 0, GB), r = run(), v = tc.objects.get(u.id), bx = L.x * SC + mt._loaderDims().a1;
      out.shove = { trav: +r.trav.toFixed(2), free: +free.trav.toFixed(2), moved: +((v.p[0] * SC) + 1.4).toFixed(2), side: +Math.abs(v.p[2] * SC).toFixed(3), sinkMm: Math.round((v.p[1] * SC - GB[1] / 2 - g(v.p[0] * SC, v.p[2] * SC) * SC) * 1000),
        intoMm: Math.round((bx - (v.p[0] * SC - GB[0] / 2)) * 1000), nod: +r.nod.toFixed(2), size: v.s.map((q) => Math.round(q * SC * 1000)), recs: tc.objects.all('unit').length }; clear(); }
    // B: a block on a bed of mortar that has set — it holds: the loader up to it (0–30 mm), it does not move
    pose(1); { const u = unit(-1.4, 0, GB, { bedT: 0.01 * M, t: tc.clock - 1e4 }), r = run(), v = tc.objects.get(u.id), bx = L.x * SC + mt._loaderDims().a1;
      out.held = { moved: +((v.p[0] * SC) + 1.4).toFixed(3), gapMm: Math.round(((v.p[0] * SC - GB[0] / 2) - bx) * 1000) }; clear(); }
    // C: the same on fresh mortar — it goes
    pose(1); { const u = unit(-1.4, 0, GB, { bedT: 0.01 * M, t: tc.clock }), r = run(), v = tc.objects.get(u.id); out.fresh = { moved: +((v.p[0] * SC) + 1.4).toFixed(2) }; clear(); }
    // D: the bucket lifted, a brick lying flat under the left wheels — run over whole, pressed in, the machine rocking 1,5–3°
    const wz = (mt._loaderDims().hb - 0.2);
    pose(-1); { const u = unit(-1.4, wz, [0.25, 0.065, 0.12], {}, 'brick'), r = run(), v = tc.objects.get(u.id);
      out.brick = v ? { whole: true, moved: +Math.hypot(v.p[0] * SC + 1.4, v.p[2] * SC - wz).toFixed(3), topMm: Math.round((v.p[1] * SC + 0.0325 - g(v.p[0] * SC + 0.4, v.p[2] * SC) * SC) * 1000), roll: +r.roll.toFixed(2) } : { whole: false }; clear(); }
    // the rubble of a crush (world/rubble.js, as drawn): its pieces — count, volume with the crumbs, shares, tops over the ground before,
    // the break faces' share of their area, right-angled or not, where they lie in the strip, the ground pressed under them
    const rubble = (C) => {
      frames(2); const r = tc.objects.all('rubble').find((q) => q.seed === C.rec.seed), L = r && tc.rubbleView.lays.get(r.id); if (!L) return null;
      const CL = await0.cl(r.kind), cl = CL.material, own = tc.rubbleView._own?.get(CL), V = L.pieces.map((q) => q.vol), sum = V.reduce((x, y) => x + y, 0);
      let brk = 0, all = 0, square = 0;
      for (const pc of L.pieces) {
        let b1 = 0, a1 = 0;
        pc.g.traverse((o) => { if (!o.isMesh) return; const P = o.geometry.attributes.position, A = new (o.geometry.attributes.position.array.constructor)(0); void A; for (let i = 0; i < P.count; i += 3) { const v0 = [P.getX(i), P.getY(i), P.getZ(i)], v1 = [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)], v2 = [P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2)], e1 = v1.map((x, k) => x - v0[k]), e2 = v2.map((x, k) => x - v0[k]), c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], ar = Math.hypot(...c) / 2; a1 += ar; if (o.material !== cl && o.material !== own) b1 += ar; } });
        brk += b1; all += a1;
        // (all its faces the unit's own, none broken: a box — right-angled)
        if (b1 < a1 * 0.02) square++;
      }
      const tops = L.pieces.map((q) => (q.top - C.g) / C.h), inStrip = L.pieces.every((q) => q.box[0] >= -L.la - 0.05 * M - 1e-6 && q.box[2] <= L.la + 0.25 * M + 1e-6 && q.box[1] >= -L.wc - 0.05 * M - 1e-6 && q.box[3] <= L.wc + 0.05 * M + 1e-6);
      const dents = L.pieces.map((q) => { const [x, z] = q.c, here = t.heightAt(x, z), around = t.heightAt(x + 0.6 * M * r.dir[1], z - 0.6 * M * r.dir[0]); return Math.round((around - here) * SC * 1000); });
      const bottoms = L.pieces.map((q) => Math.round((q.bot - t.heightAt(...q.c)) * SC * 1000));
      const over = L.pieces.map((q) => Math.round(Math.max(-L.la - q.box[0], q.box[2] - L.la - 0.2 * M, -L.wc - q.box[1], q.box[3] - L.wc) * SC * 1000));
      return { over, grown: L.grown, needM2: +(L.need * SC * SC).toFixed(3), ry: Math.round((r.y - r.g) * SC * 1000), atC: Math.round((t.heightAt(r.p[0], r.p[2]) - r.g) * SC * 1000), dims: L.pieces.map((q) => [Math.round((q.box[2] - q.box[0]) * SC * 1000), Math.round((q.box[3] - q.box[1]) * SC * 1000), Math.round(q.h * SC * 1000)]), la: Math.round(L.la * SC * 1000), wc: Math.round(L.wc * SC * 1000), n: L.pieces.length, vol: +(sum + r.crumb).toFixed(3), crumb: r.crumb, maxShare: +Math.max(...V).toFixed(2), spread: +(Math.max(...V) / Math.min(...V)).toFixed(1), topH: +Math.max(...tops).toFixed(2), breakShare: +(brk / all).toFixed(2), square, inStrip, dents, bottoms, grains: L.grains.length, units: tc.objects.all('unit').length };
    };
    const await0 = { cl: (k) => (/^brick/.test(k) ? tc.wallView.bricks : k === 'cinder' ? tc.wallView.cinders : tc.wallView.blocks) };
    // E: the bucket lifted, a block under the wheels pinned against a block on set mortar: crushed — 2…5 pieces, the volume kept (± 3 %)
    pose(-1); { const a = unit(-1.4, wz, GB), b2 = unit(-1.4 + 0.6 + 0.005, wz, GB, { bedT: 0.01 * M, t: tc.clock - 1e4 }); const r = run(), C = (mt.shove?.log || []).find((c) => c.id === a.id);
      out.crushW = C ? { gone: !tc.objects.get(a.id), ...rubble(C) } : null;
      clear(); for (const q of tc.objects.all('rubble')) tc.objects.remove(q.id); }
    // F: the excavator driving over a block with its track: crushed — 4…10 pieces, 10–20 % crumbs, pressed in (tops ≤ 0,4 of it)
    mt.exit?.(); frames(2);
    mt.enter('excavator'); for (let i = 0; i < 400 && !(mt.driving && mt.drv === 'excavator'); i++) await new Promise((r) => setTimeout(r, 50));
    mt.loader?.place?.(t, 12 * M, 9 * M, 0);
    { const E = mt.exc, ET = E.track; E.place(t, -4 * M, 0, 0); mt.setExcMode('drive'); frames(3); const tz = (ET ? ET.w * SC / 2 : 1.2) - 0.3;
      const u = unit(-4 + (ET ? ET.x1 * SC : 0.5) + 1.0, tz, GB), mid = unit(-4 + (ET ? ET.x1 * SC : 0.5) + 1.0, 0, GB); frames(1); mt.joystick('l', 0, -1); frames(220); mt.joystick('l', 0, 0); frames(10);
      const C = (mt.shove?.log || []).find((c) => c.id === u.id), m2 = tc.objects.get(mid.id);
      out.crushT = C ? rubble(C) : { crushed: false, drove: +((E.x * SC) + 4).toFixed(2) };
      // G: a block on the excavator's axis, between its tracks — under its frame: whole, where it was
      out.between = { whole: !!m2, movedMm: m2 ? Math.round(Math.hypot(m2.p[0] * SC - mid.p[0] * SC, m2.p[2] * SC - mid.p[2] * SC) * 1000) : null, drove: +((E.x * SC) + 4).toFixed(2) }; }
    return out;
    } catch (e) { return { ...out, err: e.stack }; }
  });
  if (o.err) console.log('ERR', o.err);
  check('a block lying loose before the loader\'s bucket (380, the realist): shoved along all the way — on ≥ 90 % of the drive after it is met, ≤ 0,3 m aside, in the ground ≤ 15 mm, the bucket against it (0–5 mm of air, ≤ 5 mm into it); no nod, the drive ≥ 95 % of the free one; its size kept', o.shove.moved >= 0.9 * (o.shove.trav - 2.0) && o.shove.side <= 0.3 && o.shove.sinkMm >= -15 && o.shove.intoMm <= 5 && o.shove.intoMm >= -5 && o.shove.nod === 0 && o.shove.trav >= 0.95 * o.shove.free && o.shove.size.join() === '600,250,300', JSON.stringify(o.shove));
  check('…a block on mortar that has set holds: the loader up to it (0–30 mm), it does not move; on fresh mortar it goes', Math.abs(o.held.moved) < 0.002 && o.held.gapMm >= 0 && o.held.gapMm <= 30 && o.fresh.moved > 0.5, JSON.stringify({ held: o.held, fresh: o.fresh }));
  check('…a brick lying flat under a wheel: run over whole, ≤ 0,2 m off, pressed in 10–40 mm (its top 25–55 of its 65 over the ground), the machine rocking 1,5–3°', o.brick.whole && o.brick.moved <= 0.2 && o.brick.topMm >= 65 - 40 && o.brick.topMm <= 65 - 10 && o.brick.roll >= 1.5 && o.brick.roll <= 3, JSON.stringify(o.brick));
  check('…a block pinned under a wheel: crushed into 2–5 pieces, none over 0,65 of it, their tops ≤ 0,6 of it, the volume kept with the crumbs (± 3 %)', !!o.crushW && o.crushW.gone && o.crushW.n >= 2 && o.crushW.n <= 5 && o.crushW.maxShare <= 0.65 && o.crushW.topH <= 0.6 && Math.abs(o.crushW.vol - 1) <= 0.03, JSON.stringify(o.crushW));
  check('…a block under the excavator\'s track: crushed into 4–10 pieces, 10–20 % crumbs, pressed in (tops ≤ 0,4 of it), the volume kept', !!o.crushT?.n && o.crushT.n >= 4 && o.crushT.n <= 10 && o.crushT.crumb >= 0.1 && o.crushT.crumb <= 0.2 && o.crushT.topH <= 0.4 && Math.abs(o.crushT.vol - 1) <= 0.03, JSON.stringify(o.crushT));
  // (the realist, 380-3: rubble, not Lego — broken faces, pieces of unequal size, in the track's strip, the ground pressed under them, the crumbs grains)
  check('…the pieces broken, not boxes: break faces ≥ 30 % of their area, none a right-angled box, sizes ×3 and more apart', [o.crushW, o.crushT].every((q) => q && q.breakShare >= 0.3 && q.square === 0 && q.spread >= 3), JSON.stringify([o.crushW, o.crushT].map((q) => q && { breakShare: q.breakShare, square: q.square, spread: q.spread })));
  check('…packed where they were pressed: within the unit + 50 mm across (the strip) and + 0,25 m on along the way; the ground under it pressed 10–40 mm (under the middle, before and after), their bottoms on it (± 6 mm)', [o.crushW, o.crushT].every((q) => q && q.inStrip && q.ry <= -8 && q.ry >= -45 && q.bottoms.every((d) => Math.abs(d) <= 6)), JSON.stringify([o.crushW, o.crushT].map((q) => q && { inStrip: q.inStrip, pressed: q.ry, bottoms: q.bottoms })));
  check('…the crumbs as grains of the material (≥ 100), not heaps of soil; a block between the excavator\'s tracks (under its frame): whole, not moved', o.crushT?.grains >= 100 && o.between.whole && o.between.movedMm === 0 && o.between.drove > 2, JSON.stringify({ grains: o.crushT?.grains, between: o.between }));
  check('machines and loose units: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

if (want('2fc')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, U = await import('/scripts/closeups/ubox.mjs'); await U.setup();
    const S = 1 / 1000 / 10.4651, mm = (v) => Math.round(v / S), FT = tc.wallTool.facade, FC = await import('/src/world/facade.js'), { ext, OFF, CELL, cutPiece, ck, epsDowels, epsOn } = FC;
    const faces = FT.faces(), out = { faces: [], corners: [], small: [], dowels: 0, dowelsBad: [], glue: 0, ends: [], dField: { n: 0, a: 0 }, dNear: { n: 0, a: 0 }, seams: [], model: null, plinth: [] }, recFor = (G) => FT._rec(G);
    const boxes = (await import('/src/tools/freeBrick.js')).unitBoxes(tc), inWall = (F, a, y) => { const d = (F.P0 ?? F.P) + F.sg * 10 * S, x = F.ux * a + F.nx * d, z = F.uz * a + F.nz * d; return F.coatOnly && boxes.some((b) => y > b.bot - 12 * S && y < b.top + 1 * S && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) < b.hw); };
    for (const F of faces) {
      const rec = FT._rec(F), rects = epsOn(F, rec, recFor), e = ext(F, 0), st = 25 * S;
      let n = 0, miss = 0;
      for (let y = e[1] + st / 2; y < e[3]; y += st) for (let a = e[0] + st / 2; a < e[2]; a += st) {
        if (!cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], 0).length || (F.epsY && (y < F.epsY[0] || y > F.epsY[1]))) continue;   // (a recess's ceiling: its boards to the front's plane — the front's over the rest)
        n++; if (!rects.some((r) => a >= r[0] - 1e-7 && a <= r[2] + 1e-7 && y >= r[1] - 1e-7 && y <= r[3] + 1e-7)) miss++;
      }
      out.faces.push({ cheek: F.cheek || null, n, miss });
      // (its own pieces: none under 200 mm either way — but a face narrower than that)
      const w = F.a1 - F.a0;
      for (const sl of rec?.eps || []) {
        const parts = cutPiece(F, sl, OFF.eps); if (!parts.length) continue;
        // (only this face's own boards: two ends of walls in one plane share a record)
        const bx0 = Math.min(...parts.map((q) => q[0])), bx1 = Math.max(...parts.map((q) => q[2])), by0 = Math.min(...parts.map((q) => q[1])), by1 = Math.max(...parts.map((q) => q[3]));
        if (bx1 < F.a0 - OFF.eps - 1e-6 || bx0 > F.a1 + OFF.eps + 1e-6) continue;
        // (a board as cut — a corner's notch in it is one board)
        if ((bx1 - bx0 < 199 * S && w > 210 * S) || by1 - by0 < 199 * S) out.small.push([mm(bx1 - bx0), mm(by1 - by0), F.cheek || 'wall']);
        for (const q of parts) {
          const cx = (q[0] + q[2]) / 2, near = (F.cn0 && cx <= F.a0 + 1000 * S) || (F.cn1 && cx >= F.a1 - 1000 * S), ar = (q[2] - q[0]) * (q[3] - q[1]) / (1000 * S) ** 2;
          if (q[2] - q[0] >= 600 * S && q[3] - q[1] >= 400 * S) { const D = near ? out.dNear : out.dField; D.a += ar; }
          for (const [da, dy, joint] of epsDowels(F, sl)) { if (da < q[0] - 1e-7 || da > q[2] + 1e-7 || dy < q[1] - 1e-7 || dy > q[3] + 1e-7) continue; out.dowels++;
            if (q[2] - q[0] >= 600 * S && q[3] - q[1] >= 400 * S) (near ? out.dNear : out.dField).n++;
            // (a joint's plate: on this piece's start, on its row line — it holds the boards round it)
            const dE = joint ? (Math.abs(da - q[0]) < 1e-7 && (Math.abs(dy - q[1]) < 1e-7 || Math.abs(dy - q[3]) < 1e-7) ? 1e9 : 0) : Math.min(da - q[0], q[2] - da, dy - q[1], q[3] - dy), dM = Math.min(da - F.a0, F.a1 - da);
            if (dE < 49 * S || dM < 99 * S) out.dowelsBad.push([mm(Math.min(dE, 1e6 * S)), mm(dM)]); } }
      }
      // the glue: every cell of the face that is on the wall takes it
      const ok = FT._under(F, rec, 'glue'), eg = ext(F, OFF.fin);
      for (let j = Math.floor(eg[1] / CELL); j * CELL < eg[3]; j++) for (let i = Math.floor(eg[0] / CELL); i * CELL < eg[2]; i++) {
        const a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; if (a < eg[0] || a > eg[2] || y < eg[1] || y > eg[3]) continue;
        if (!cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) continue;
        if (inWall(F, a, y)) continue;   // (434: a room's corner — the coat's run-on past it is inside the next wall)
        if (!ok(ck(i, j))) { out.glue++; if ((out.glueAt ||= []).length < 6) out.glueAt.push([F.cheek || (F.ceil ? 'ceil' : F.overOpen != null ? 'over' : F.ledge ? 'ledge' : 'wall'), mm(a), mm(y)]); } }
      if (F.cheek === 'end') out.ends.push(mm(Math.abs(F.P)));   // (the walls' ends at z = 0: its plane on them)
    }
    // (434, the realist: what the numbers above did not see) every whole board's dowels a m², the low rows too; the boards on end of a slim face
    // two; the notched ones; the corner column's pieces by height; the flashing over every free top; the track to the boards' outer corner
    out.r434 = { dense: [], end: [], notch: 0, col: [], flash: [], track: [], shelf: faces.filter((F) => F.shelf?.length).length };
    for (const F of faces) for (const sl of FT._rec(F)?.eps || []) {
      const P = cutPiece(F, sl, OFF.eps); if (!P.length) continue; const b = [0, 1].map((i) => Math.min(...P.map((q) => q[i]))).concat([2, 3].map((i) => Math.max(...P.map((q) => q[i])))), w = b[2] - b[0], h = b[3] - b[1];
      if (b[2] < F.a0 - OFF.eps - 1e-6 || b[0] > F.a1 + OFF.eps + 1e-6) continue;
      if (typeof sl[6] === 'number') out.r434.notch++;
      const D = epsDowels(F, sl), ar = P.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / (1000 * S) ** 2;
      if (!F.coatOnly && !F.ceil && !FC.isXps(F, sl) && h > 300 * S && w >= 600 * S) out.r434.dense.push(+(D.length / ar).toFixed(1));
      if (F.cheek === 'end' && h > 550 * S) out.r434.end.push(D.map(([a, y]) => [mm(Math.min(y - b[1], b[3] - y)), mm(Math.min(a - F.a0, F.a1 - a))]));
    }
    // (435, the owner's yes to the realist's list B) the walls of the room inside the U — no green foot, out of doors — one; no print on a strip on the
    // slab's edge; the beads small and even (no lumps of 16 mm); the dowel's plate with a nail and holes
    { const R = out.r435 = { room: [], wall: [], print: [] };
      const inU = (x, z) => Math.abs(x) < 1800 * S && z > -3800 * S && z < -300 * S;
      for (const F of faces) { if (F.ledge || F.ceil || F.cheek || F.overOpen != null || F.a1 - F.a0 < 1500 * S || F.y1 - F.y0 < 600 * S) continue; const a = (F.a0 + F.a1) / 2, c = F.P + F.sg * 600 * S; (inU(F.ux * a + F.nx * c, F.uz * a + F.nz * c) ? R.room : R.wall).push(F.xps == null ? 0 : mm(F.xps - F.y0)); }
      for (const F of faces.filter((q) => q.ledge)) { const g = FC.buildFacade(F, { eps: FT._rec(F)?.eps || [] }, null), m = g.children.find((q) => q.material?.map === FC.xpsTex().map); if (!m) continue;
        const u = m.geometry.attributes.uv, n = m.geometry.attributes.normal, w = [F.sg * F.nx, F.sg * F.nz]; let lo = 9, hi = -9; for (let i = 0; i < u.count; i++) if (n.getX(i) * w[0] + n.getZ(i) * w[1] > 0.9) { lo = Math.min(lo, u.getY(i)); hi = Math.max(hi, u.getY(i)); } R.print.push([+lo.toFixed(3), +hi.toFixed(3)]); }
      const im = FC.epsTex().map.image, px = im.getContext('2d').getImageData(0, 0, im.width, im.height).data, mmp = 1000 / im.width, B = Math.round(16 / mmp), av = []; let s1 = 0, s2 = 0, nn = 0;
      for (let y = im.height >> 1; y + B < im.height - 8; y += B) for (let x = im.width >> 1; x + B < im.width - 8; x += B) { let t = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const v = px[((y + j) * im.width + x + i) * 4]; t += v; s1 += v; s2 += v * v; nn++; } av.push(t / B / B); }
      const m0 = av.reduce((t, v) => t + v, 0) / av.length; R.lump = +Math.sqrt(av.reduce((t, v) => t + (v - m0) ** 2, 0) / av.length).toFixed(2); R.grain = +Math.sqrt(s2 / nn - (s1 / nn) ** 2).toFixed(2);
      if (FC.dowelTex) { const d = FC.dowelTex().map.image, q = d.getContext('2d'), P = (r, a) => q.getImageData(Math.round(d.width / 2 + Math.cos(a) * r * d.width / 60), Math.round(d.width / 2 + Math.sin(a) * r * d.width / 60), 1, 1).data[0]; R.dowel = [P(0, 0), P(21.5, 0), P(21.5, Math.PI / 8), P(17, 0)]; } }
    // (the front corner's column 100 × 100: which piece of which face is in it, up its height)
    { const f = (F, e) => (FT._rec(F)?.eps || []).flatMap((sl) => cutPiece(F, sl, OFF.eps)).filter((q) => (e ? q[2] > F.a1 + 50 * S : q[0] < F.a0 - 50 * S)).map((q) => [mm(q[1]), mm(q[3])]);
      for (const E of faces.filter((F) => F.cheek === 'end')) for (const e of [0, 1]) { const cn = e ? E.cn1 : E.cn0; if (!cn || cn.G.cheek) continue; const O = faces.find((F) => F.overOpen != null), W = cn.G, we = Math.abs(W.a0 - cn.aF) < Math.abs(W.a1 - cn.aF) ? 0 : 1;
        out.r434.col.push([...f(E, e), ...f(O, e), ...f(W, we)].filter((q) => q[1] > mm(E.y0) + 330).sort((p, q) => p[0] - q[0])); } }
    for (const F of faces) if (F.overOpen != null || (F.conc && F.coatOnly) || F.ledge) out.r434.flash.push([F.overOpen != null ? 'over' : F.ledge ? 'ledge' : 'top', mm((F.flash || []).reduce((t, [p, q]) => t + q - p, 0) + (F.shelf || []).reduce((t, [p, q]) => t + q - p, 0)), mm(F.a1 - F.a0 + (F.cn0 ? OFF.fin : 0) + (F.cn1 ? OFF.fin : 0))]);
    for (const F of faces) if (F.ledge) { const g = FC.buildFacade(F, FT._rec(F)); g.traverse((o) => { if (!o.userData.track) return; const p = o.geometry.attributes.position; let a0 = 1e9, a1 = -1e9; for (let i = 0; i < p.count; i++) { const a = p.getX(i) * F.ux + p.getZ(i) * F.uz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); } out.r434.track.push([mm(F.a0 - OFF.eps - a0), mm(a1 - F.a1 - OFF.eps)]); }); }
    // the corners: the column 100 × 100 round each filled (by this face's boards running on, or the other's), the turn by the row, the rows
    // one line
    const seen = new Set();
    for (const F of faces) for (const e of [0, 1]) {
      const cn = e ? F.cn1 : F.cn0; if (!cn) continue; const G = cn.G, key = [F.key, G.key].sort().join('|'); if (seen.has(key + e)) continue; seen.add(key + e);
      const ge = Math.abs(G.a0 - cn.aF) < Math.abs(G.a1 - cn.aF) ? 0 : 1, end = e ? F.a1 : F.a0, gEnd = ge ? G.a1 : G.a0;
      const runs = (H, h, endH, y) => (FT._rec(H)?.eps || []).some((sl) => cutPiece(H, sl, OFF.eps).some((q) => y >= q[1] && y <= q[3] && (h ? q[2] >= endH + OFF.eps - 1e-6 : q[0] <= endH - OFF.eps + 1e-6)));
      const y0 = Math.max(F.y0, G.y0), y1 = Math.min(F.y1, G.y1);
      let n = 0, fill = 0, both = 0, turns = new Set(), rowsF = new Set(), rowsG = new Set();
      for (let y = y0 + 12 * S; y < y1; y += 25 * S) { n++; const f = runs(F, e, end, y), g = runs(G, ge, gEnd, y); if (f || g) fill++; if (f && g) both++; turns.add(f ? 'F' : g ? 'G' : '-'); }
      for (const [H, set] of [[F, rowsF], [G, rowsG]]) for (const sl of FT._rec(H)?.eps || []) if (sl[1] > y0 + 1e-6 && sl[1] < y1 - 1e-6) set.add(mm(sl[1]));
      // (a step on the edge: a joint of one wall near one of the other's, not on it — 1…250 mm off)
      const diff = [...rowsF].filter((v) => [...rowsG].some((w) => Math.abs(w - v) > 1 && Math.abs(w - v) < 250));
      out.corners.push({ F: F.cheek || 'wall', G: G.cheek || 'wall', h: mm(y1 - y0), fill: +(fill / Math.max(1, n)).toFixed(3), both, turns: [...turns].join(''), rowsOff: diff.length });
    }
    // the joints of rows next to each other ≥ 200 mm apart (the realist, 379): in the scene, and over faces 2…8 m every 10 mm, both corners'
    // ways round (a model face: corners at both ends)
    const joints = (F) => FC.epsRows(F).map((r) => FC.epsRow(F, r).slice(1).map((p) => p[0]));
    const worst = (F) => { const J = joints(F); let w = Infinity; for (let i = 0; i + 1 < J.length; i++) for (const a of J[i]) for (const b of J[i + 1]) w = Math.min(w, Math.abs(a - b)); return w; };
    for (const F of faces) out.seams.push(mm(Math.min(worst(F), 1e6 * S)));
    let bad = 0, n = 0, wmin = Infinity;
    for (const Hf of [3000, 2870, 2640]) for (const ax of [[1, 0], [0, 1]]) for (const ru of [1, -1]) for (let L = 2000; L <= 8000; L += 10) {
      const G = { ux: ax[1], uz: ax[0] }, F = { a0: 0, a1: L * S, y0: 0, y1: Hf * S, base: 0, ux: ax[0], uz: ax[1], ru, holes: [], cn0: { G, run: OFF.eps }, cn1: { G, run: OFF.eps } };
      const w = worst(F); n++; wmin = Math.min(wmin, w); if (w < 199 * S) { bad++; if (!out.ex) out.ex = { L, Hf, ru, ax, J: joints(F).map((r) => r.map(mm)) }; }
    }
    out.model = { n, bad, min: mm(wmin) };
    // (a slab's edge out of the walls by the boards' thickness: its boards' face in front of the concrete, not in it — the concrete flickered
    // through, the realist)
    for (const F of faces) if (F.frame && F.ledge) {   // (the concrete's face: the wall's plane + the edge's stand-out)
      const W = faces.find((G) => !G.frame && G.sg === F.sg && G.ux * F.ux + G.uz * F.uz > 0.999 && Math.abs(G.y0 - F.y1) < 60 * S);
      out.plinth.push({ flush: F.flush == null ? null : mm(F.flush), front: F.flush == null || !W ? 100 : mm((F.P - W.P) * F.sg + OFF.eps - F.flush) }); }
    // (380) over the recess: the face over it (the slab's edge and the ends' tops) from where the ends stop to the slab's top, in their plane,
    // as wide as both ends; the recess's ceiling from the frame to the front, its dowels ≥ 6 a m²; no edge fascia with the facade on it
    { const ov = faces.find((F) => F.overOpen != null), ends = faces.filter((F) => F.cheek === 'end'), ce = faces.find((F) => F.ceil), sl = tc.objects.get(ov?.overOpen);
      const T3 = await import('three'), dw = ce ? (FT._rec(ce)?.eps || []).flatMap((q) => epsDowels(ce, q)).length : 0, ar = ce ? (ce.a1 - ce.a0) * (ce.epsY[1] - ce.epsY[0]) / (1000 * S) ** 2 : 0;
      // (the ceiling in the world: its two far corners under the soffit — from the frame (glass + 13) to the front's plane)
      const w = tc.objects.all('window').find((q) => q.recess), out3 = [Math.sin(w.yaw), Math.cos(w.yaw)], q = (p) => p[0] * out3[0] + p[2] * out3[1], gq = w.x * out3[0] + w.z * out3[1];
      const cw = ce ? [FC.W(ce, ce.a0, ce.epsY[0], 0), FC.W(ce, ce.a1, ce.epsY[1], 0)] : [];
      out.over = ov && { y0: mm(ov.y0), y1: mm(ov.y1), endsY1: ends.map((F) => mm(F.y1)), slabBot: mm(sl.top), slabTop: mm(sl.top + sl.H), a: [mm(ov.a0), mm(ov.a1)], endsA: [mm(Math.min(...ends.map((F) => F.a0))), mm(Math.max(...ends.map((F) => F.a1)))],
        plane: Math.max(...ends.map((F) => mm(Math.abs(F.P - ov.P)))), ceil: ce && { y: cw.map((p) => mm(p[1])), q: cw.map((p) => mm(q(p) - gq)).sort((x, y) => x - y), front: mm(ov.P * ov.sg - gq), dowels: +(dw / ar).toFixed(2) } };
      // (the edge fascia over the recess refused while the facade is on its edge)
      const RL = await import('/src/world/railing.js'), V = tc.camera.position.constructor, sl2 = sl;
      const ed = FC.W(ov, (ov.a0 + ov.a1) / 2, (sl2.top + sl2.top + sl2.H) / 2, 0), fr = RL.findRail(tc, new V(ed[0] + out3[0] * 0.01, ed[1], ed[2] + out3[1] * 0.01), 'ral9003');
      out.kant = { why: fr?.why || null };
      // the XPS: a slab's edge on piles all of it; a recess's cheeks to the floor + 325; no EPS under the zone; its joints ≥ 200 off the EPS's over it
      out.xps = faces.filter((F) => F.xps != null).map((F) => { const sl0 = FT._rec(F)?.eps || [], under = sl0.filter((q) => q[1] < F.xps - 1 * S && !FC.isXps(F, q)).length;
        const rows = FC.epsRows(F), xr = rows.filter((r) => r[3] === 'x'), up = rows.find((r) => r[3] !== 'x'), J = (r) => FC.epsRow(F, r).slice(1).map((p) => p[0]);
        let gap = Infinity; if (xr.length && up) for (const a0 of J(xr.at(-1))) for (const b0 of J(up)) gap = Math.min(gap, Math.abs(a0 - b0));
        const glue = sl0.filter((q) => FC.isXps(F, q)).map((q) => { const A = FC.cutPiece(F, q, OFF.eps).reduce((t, r) => t + (r[2] - r[0]) * (r[3] - r[1]), 0), G = FC.glueBack(F, q).reduce((t, r) => t + (r[2] - r[0]) * (r[3] - r[1]), 0); return A > 0 ? G / A : null; }).filter((v) => v != null);
        return { kind: F.ledge ? 'ledge' : F.cheek ? 'cheek' : 'wall', top: mm(F.xps - F.y0), whole: Math.abs(F.xps - F.y1) < 1 * S, under, gap: Number.isFinite(gap) ? mm(gap) : null, glue: glue.length ? +Math.min(...glue).toFixed(3) : null }; });
      // (380-2) the plaster to the very edges of a finished face (the cells' last half cell was bare — a strip of insulation at every edge),
      // no loose (orange) mesh left on a face pressed in all over
      out.edges = faces.filter((F) => { const e = ext(F, OFF.fin); return [...new Set(Object.values(FT._rec(F)?.pl || {}).flatMap((r) => [...FC.cellsOf(r)]))].filter((k) => { const [i, j] = FC.cij(k), a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; return a > e[0] && a < e[2] && y > e[1] && y < e[3]; }).length > 20; }).map((F) => {   // (its own cells: two ends in one plane share a record)
 const rec = FT._rec(F), set = new Set(Object.values(rec.pl).flatMap((r) => [...FC.cellsOf(r)])), R0 = FC.cellsCut(F, set, OFF.fin), e = ext(F, OFF.fin);
        let n = 0, miss = 0; const st = 10 * S;
        for (let y = e[1] + st / 2; y < e[3]; y += st) for (const a of [e[0] + 2 * S, e[0] + 12 * S, e[2] - 12 * S, e[2] - 2 * S]) { if (!FC.cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) continue; if (F.ceil && y > e[3] - 26 * S && (a < F.a0 + OFF.fin || a > F.a1 - OFF.fin)) continue;   /* (over the cheeks' boards: hidden, 434) */ n++; if (!R0.some((r) => a >= r[0] - 1e-7 && a <= r[2] + 1e-7 && y >= r[1] - 1e-7 && y <= r[3] + 1e-7)) miss++; }
        for (let a = e[0] + st / 2; a < e[2]; a += st) for (const y of [e[1] + 2 * S, e[3] - 2 * S]) { if (!FC.cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) continue; if (F.ceil && y > e[3] - 26 * S && (a < F.a0 + OFF.fin || a > F.a1 - OFF.fin)) continue;   /* (over the cheeks' boards: hidden, 434) */ n++; if (!R0.some((r) => a >= r[0] - 1e-7 && a <= r[2] + 1e-7 && y >= r[1] - 1e-7 && y <= r[3] + 1e-7)) miss++; }
        const g = FC.buildFacade(F, rec, null), loose = g.children.filter((m) => m.isMesh && m.material?.alphaTest > 0.1 && m.material?.side === 2).reduce((t, m) => t + (m.geometry.attributes.position?.count || 0), 0);
        return { k: F.ceil ? 'ceil' : F.overOpen != null ? 'over' : F.cheek || 'wall', n, miss, loose }; });
      // the flashing on a terrace's free edge: over the strip [P − 120, P + 118] from above every 100 mm its top hit first; none where walls stand on it
      out.flash = faces.filter((F) => F.ledge).map((F) => { const g = FC.buildFacade(F, FT._rec(F) || {}, null); g.updateMatrixWorld(true); const fm = g.children.filter((m) => m.userData.flash), ray = new T3.Raycaster();
        let n = 0, hit = 0, lenF = (F.flash || []).reduce((t, q) => t + q[1] - q[0], 0), nose = [], lo = Infinity;
        for (const [p0, p1, c0, c1] of F.flash || []) for (let a = p0 + 50 * S; a < p1 - 50 * S; a += 100 * S) for (const off of [0, 50, 100]) {
          if ((c0 && a < p0 + (108 - off) * S) || (c1 && a > p1 - (108 - off) * S)) continue;   // (past the mitre: the other face's flashing)
          const p = FC.W(F, a, F.y1 + 0.5, off * S); ray.set(new T3.Vector3(...p), new T3.Vector3(0, -1, 0)); const h = ray.intersectObjects(g.children, true)[0]; n++; if (h && h.object.userData.flash) hit++; }
        for (const m of fm) { const pa = m.geometry.attributes.position.array; for (let i = 0; i < pa.length; i += 3) { const o2 = ((pa[i] * F.nx + pa[i + 2] * F.nz) - F.P) * F.sg; nose.push(o2); lo = Math.min(lo, pa[i + 1]); } }
        return { n, hit, len: mm(lenF), noseMax: nose.length ? mm(Math.max(...nose)) : null, drop: Number.isFinite(lo) ? mm(F.y1 - lo) : null }; });
    }
    return out;
  });
  check('over a recessed window (380, the realist): the face over it from where the walls\' ends stop (under the ceiling\'s package, the soffit − 108) to the slab\'s top, as wide as both ends, in their plane (≤ 2 mm)', !!o.over && o.over.endsY1.every((v) => Math.abs(v - o.over.y0) <= 1) && Math.abs(o.over.y0 - (o.over.slabBot - 108)) <= 2 && Math.abs(o.over.y1 - o.over.slabTop) <= 5 && o.over.a[0] <= o.over.endsA[0] + 1 && o.over.a[1] >= o.over.endsA[1] - 1 && o.over.plane <= 2, JSON.stringify(o.over));
  check('…the recess\'s ceiling: under the soffit, from the frame (glass + 13: on over its trim) to the front\'s plane; dowels ≥ 6 a m²', !!o.over?.ceil && o.over.ceil.y.every((v) => Math.abs(v - o.over.slabBot) <= 1) && Math.abs(o.over.ceil.q[0] - 13) <= 2 && Math.abs(o.over.ceil.q[1] - o.over.ceil.front) <= 2 && o.over.ceil.dowels >= 6, JSON.stringify(o.over?.ceil));
  check('…the edge fascia («Кант») refused on the edge with the facade on it — one package', /фасад/.test(o.kant.why || ''), JSON.stringify(o.kant));
  check('XPS in the splash zone: a slab\'s edge on piles all of it, a recess\'s cheeks to its floor + 325 (± 10); no EPS under the zone; the XPS\'s joints ≥ 200 off the EPS row over it; its glue ≥ 90 % of the board', o.xps.some((q) => q.kind === 'ledge') && o.xps.filter((q) => q.kind === 'ledge').every((q) => q.whole) && o.xps.filter((q) => q.kind === 'cheek').length >= 4 && o.xps.filter((q) => q.kind === 'cheek').every((q) => Math.abs(q.top - 300) <= 10 || Math.abs(q.top - 325) <= 10) && o.xps.every((q) => q.under === 0 && (q.gap == null || q.gap >= 199) && (q.glue == null || q.glue >= 0.9)), JSON.stringify(o.xps));
  check('a finished face plastered to its very edges (sampled 2 and 12 mm in from each), no loose mesh left showing on it (380-2: bare strips and orange mesh on the edges)', o.edges.length >= 4 && o.edges.every((q) => q.n > 20 && q.miss === 0 && q.loose === 0), JSON.stringify(o.edges));
  check('the flashing on a terrace\'s free edge: every point of its insulation\'s top under it from above; its nose 118…128 out of the plane, 40+ below the slab\'s top; none where the walls stand on the edge', o.flash.some((q) => q.n > 20) && o.flash.every((q) => q.hit === q.n && (q.n === 0 || (q.noseMax >= 118 && q.noseMax <= 128 && q.drop >= 40))) && o.flash.some((q) => q.n === 0), JSON.stringify(o.flash));
  check('a box of walls insulated with EPS over every face: each face covered — none left at its ends', o.faces.length >= 8 && o.faces.every((f) => f.n > 20 && f.miss === 0), JSON.stringify(o.faces));
  check('the corners: the column 100 × 100 round each ≥ 99 % filled, the two walls\' boards round it in turn by the row (a corner one row high — one), never both at once, the rows one line', o.corners.length >= 6 && o.corners.every((c) => c.fill >= 0.99 && c.both === 0 && ((c.turns.includes('F') && c.turns.includes('G')) || c.h <= 500) && c.rowsOff === 0), JSON.stringify(o.corners));
  check('no piece of insulation under 200 mm either way (a face narrower than that — cut to it)', o.small.length === 0, JSON.stringify(o.small.slice(0, 8)));
  check('the dowels: ≥ 50 mm from the piece\'s edges or on a joint (the «T»), ≥ 100 mm from the masonry\'s end; ~6 a m² on the field, 8…10 within a metre of a corner (the realist, 379)', o.dowels > 100 && o.dowelsBad.length === 0 && o.dField.a > 2 && o.dNear.a > 2 && o.dField.n / o.dField.a >= 5 && o.dField.n / o.dField.a <= 7 && o.dNear.n / o.dNear.a >= 7.5 && o.dNear.n / o.dNear.a <= 10, JSON.stringify({ n: o.dowels, bad: o.dowelsBad.slice(0, 6), field: +(o.dField.n / o.dField.a).toFixed(2), near: +(o.dNear.n / o.dNear.a).toFixed(2) }));
  check('a slab\'s edge under the walls (its boards in their plane when it stands out less than the boards): the boards\' face ≥ 25 mm in front of its concrete — not in it (the realist, 379: the concrete flickered through the plinth)', o.plinth.length > 0 && o.plinth.every((q) => q.front >= 25), JSON.stringify(o.plinth));
  check('the joints of rows next to each other ≥ 200 mm apart — in the box and on model faces 2…8 m every 10 mm, 3 heights (the realist, 379: the ends cut row by row put them 5 mm apart)', o.seams.every((v) => v >= 199) && o.model.bad === 0, JSON.stringify({ seams: o.seams, model: o.model, ex: o.ex }));
  { const q = o.r434, col = q.col.every((c) => c.length > 3 && c.every((v, i) => v[1] - v[0] >= 199 && (!i || Math.abs(v[0] - c[i - 1][1]) <= 3)));
    check('a board is one board (434, the realist): no notches where the rows of two walls are one, ≤ 12,1 dowels a m² in every row, a board on end on a wall\'s end — two, ¼ and ¾ up; the front corner\'s column of whole pieces ≥ 200, none over another', q.notch === 0 && q.dense.length > 20 && Math.max(...q.dense) <= 12.1 && q.end.length >= 2 && q.end.every((d) => d.length === 2 && d.every(([y, a]) => y >= 150 && a >= 100)) && q.col.length === 2 && col, JSON.stringify({ notch: q.notch, dense: [Math.min(...q.dense), Math.max(...q.dense)], end: q.end, col: q.col }));
    check('every free top under a flashing — the front over a recess too, a strip over the shelf on a slab\'s edge; the starter track to the boards\' outer corner', q.flash.length >= 7 && q.flash.every(([, a, b]) => Math.abs(a - b) <= 20) && q.shelf >= 1 && q.track.length >= 4 && q.track.flat().every((v) => v >= -1 && v <= 8), JSON.stringify({ flash: q.flash, shelf: q.shelf, track: q.track })); }
  { const q = o.r435; check('435: no green foot on the walls of the room, on those out of doors — one; no print on the strip on a slab\'s edge; the beads small, no lumps; the dowel\'s plate has its nail and holes', q.room.length >= 1 && q.room.every((v) => v === 0) && q.wall.length >= 3 && q.wall.every((v) => v >= 300) && q.print.length >= 1 && q.print.every(([a, b]) => (a % 1) > 0.31 && (b % 1) < 0.78 && b - a < 0.44) && q.lump < 1 && q.grain > 1 && q.dowel[1] < q.dowel[2] - 40 && q.dowel[0] > q.dowel[1] + 40, JSON.stringify(q)); }
  check('the glue goes on every cell of every face — the corners too; a wall\'s end insulated on the masonry (its plane at the end ± 2 mm)', o.glue === 0 && o.ends.length === 2 && o.ends.every((v) => v <= 2), JSON.stringify({ glue: o.glue, at: o.glueAt, ends: o.ends }));
  // (the owner: «сделай возможность наносить штукатурку без утеплителя»): the back wall's insulation taken off; the glue (the base coat)
  // drawn over it with the finger — on the masonry itself, then no board of insulation over the coats
  const b = await page.evaluate(async () => {
    const tc = window.__tc, S = 1 / 1000 / 10.4651, FT = tc.wallTool.facade, FC = await import('/src/world/facade.js'), T3 = await import('three');
    const F = FT.faces().find((q) => !q.cheek && !q.frame && Math.abs(q.ux) > 0.9 && q.y1 - q.y0 > 2000 * S);
    FT._save(F, { eps: [] }, 'test'); tc.settings.facLayer = 'glue'; tc.settings.wallKind = 'facade';
    const am = (F.a0 + F.a1) / 2, ym = (F.y0 + F.y1) / 2, P = new T3.Vector3(...FC.W(F, am, ym, FC.OFF.eps)), n = new T3.Vector3(F.nx * F.sg, 0, F.nz * F.sg);
    const cam = tc.camera, rect = tc.renderer.domElement.getBoundingClientRect();
    cam.position.copy(P).addScaledVector(n, 6 * 0.0955); cam.lookAt(P); cam.updateMatrixWorld(true);
    const scr = (a, y) => { const v = new T3.Vector3(...FC.W(F, a, y, FC.OFF.eps)).project(cam); return { clientX: rect.left + (v.x + 1) / 2 * rect.width, clientY: rect.top + (1 - v.y) / 2 * rect.height }; };
    FT.down(null, scr(am - 300 * S, ym)); for (let k = 1; k <= 12; k++) FT.move(null, scr(am - 300 * S + k * 50 * S, ym)); FT.up?.(null, scr(am + 300 * S, ym));
    const rec = FT._rec(F), cells = [...FC.cellsOf(rec?.glue || [])].length;
    const g = FC.buildFacade(F, rec, null), box = new T3.Box3(); let plane = null;
    g.traverse((o) => { if (!o.isMesh) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const v = new T3.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); const d = (v.x * F.nx + v.z * F.nz - F.P) * F.sg; plane = plane == null ? d : Math.max(plane, d); } });
    const why = FT._why(F, rec, 'eps', FC.slotAt(F, am, ym, 'eps'), FC.cutPiece(F, FC.slotAt(F, am, ym, 'eps'), FC.OFF.eps));
    return { bare: !!rec?.bare, cells, coatMm: plane == null ? null : +(plane / S).toFixed(1), why };
  });
  check('plaster with no insulation: the base coat drawn on a bare wall goes on the masonry (its coats within 10 mm of it), no board of insulation over it after', b.bare && b.cells > 10 && b.coatMm != null && b.coatMm <= 10 && /без утеплителя/.test(b.why || ''), JSON.stringify(b));
  check('EPS at corners: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2gl. Glass with transmission (the owner, 2026-12-02: «игра виснет и перезагружается, особенно при смене вида в технике»): the
// skid steer's windows were MeshPhysicalMaterial with transmission — while on the screen three.js drew the whole scene again each frame
// into a mipmapped buffer (5× the frame, 227 draws against 120); its view from behind hung the phone. No model keeps it ----
if (want('2gl')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, mt = tc.machineTool, R = tc.renderer, o = { views: {} }, raf = () => new Promise((r) => requestAnimationFrame(r));
    const glassy = () => { let n = 0; tc.scene.traverse((q) => { for (const m of q.material ? [q.material].flat() : []) if (m?.transmission > 0) n++; }); return n; };
    tc.setTool('machine'); await mt.ensure();
    for (const kind of ['loader', 'truck', 'excavator']) {
      mt.enter(kind); for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
      mt.setView('back'); await raf(); await raf();
      o[kind] = glassy();
      R.info.autoReset = false; R.info.reset(); await raf(); o.views[kind] = R.info.render.calls; R.info.autoReset = true;
      mt.exit?.(); await raf();
    }
    // (the loader's own model, as loaded: its windows plain see-through glass)
    const MM = await import('./src/world/machines/models.js'), { scene } = await MM.loadModel('loader'); let wins = 0, tr = 0, cover = null;
    scene.traverse((q) => { for (const m of q.material ? [q.material].flat() : []) { if (m.transmission > 0) tr++; if (m.userData.fresnelGlass) wins++; if (/roof_light_cover/.test(m.name)) cover = { op: m.opacity, tr: m.transparent }; } });
    o.loaderModel = { tr, wins, cover };
    // (the same mark on what is not glass — the realist: w_tilt's PVC frame, the lantern's brass — solid; satin door glass milky)
    { const T = (await import('three')), mk = (name) => { const m = new T.MeshPhysicalMaterial({ name, transmission: 1, transparent: true, opacity: 1 }); const g = new T.Group(); g.add(new T.Mesh(new T.BufferGeometry(), m)); MM.tameGlass(g); return { tr: m.transparent, op: +m.opacity.toFixed(2), fr: !!m.userData.fresnelGlass, t: m.transmission }; };
      o.kinds = { frame: mk('frame:WIN0003_Textures'), brass: mk('Lantern_01_brass'), frosted: mk('frosted:doorFront_glass'), lamp: mk('industrial_wall_lamp_glass'), glass: mk('back_window') }; }
    await new Promise((r) => setTimeout(r, 3500)); o.guard = tc.glassTamed;
    return o;
  });
  const J = (x) => JSON.stringify(x);
  check('glass: no material with transmission in the scene with each machine seen from behind (it doubles the frame — the owner\'s phone hung and reloaded); the loader\'s windows plain see-through glass; the guard found nothing to mend (every load path is clean)', o.loader === 0 && o.truck === 0 && o.excavator === 0 && o.loaderModel.tr === 0 && o.loaderModel.wins >= 1 && o.guard === 0, J(o));
  { const K = o.kinds || {}; check('glass: only glass is made see-through — a PVC frame and brass with the same mark solid, satin door glass milky (0,8), a beacon\'s cap / a lamp\'s shade dense (≥ 0,6), the windows Fresnel glass (the realist)', K.frame && !K.frame.tr && K.frame.op === 1 && !K.brass.tr && K.brass.op === 1 && K.frosted.op === 0.8 && K.lamp.op >= 0.6 && !K.lamp.fr && K.glass.fr && Object.values(K).every((k) => k.t === 0) && o.loaderModel.cover?.op >= 0.6, J({ kinds: K, cover: o.loaderModel.cover })); }
  check('glass: the skid steer from behind — no second pass of the scene (draws ≤ 160; with the transmission pass 227)', o.views.loader > 0 && o.views.loader <= 160, J(o.views));
  check('glass: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2i⁰. The excavator's cab from inside (the owner, 2026-11-19: «реалистичный вид с кабины … руки на настоящих джойстиках, чтобы
// двигались за моим пальцем … ботинки на педалях, мониторы с логотипом … при повороте камеры руки не обрывались … большие пальцы не
// вверх»): the driver seated, his head hidden, each hand on its grip as the sticks lean, the boots on the pedals, the thumbs not up;
// the look turned by the finger keeps the eye where it is; out of the cab — the model's own cab back, nothing cut away ----
if (want('2sp')) {
  // (the owner, 2026-11-28: «во время копки или толкания грунт кольями идёт вверх» — fins of ground 1–2 cells thick (3–6 cm) standing
  // 6–30 cm over both sides, left by the bucket's cut and in its footprint's gaps: they crumble now (terrain._despike), for every machine)
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, mt = tc.machineTool, t = tc.terrain, M = 1 / 10.4651, o = {}, n = t.nx, SC3 = 10.4651 ** 3;
    const frames = (k, f) => { for (let i = 0; i < k; i++) { tc.simulate(1 / 30); f?.(); } };
    const H = (i) => t.nat[i] + t.loose[i];
    const h0 = new Float32Array(t.nat.length); const base = () => { for (let i = 0; i < h0.length; i++) h0[i] = H(i); };
    // fins over 6 cm among the cells that changed — not soil leaning on the bucket that stands there (a footprint cell on its low side)
    const fins = (x, z, R = 140) => { let cnt = 0, mx = 0; const cx = Math.round(t.toCellX(x)), cz = Math.round(t.toCellZ(z));
      for (let iz = Math.max(2, cz - R); iz < Math.min(t.rz - 2, cz + R); iz++) for (let ix = Math.max(2, cx - R); ix < Math.min(t.rx - 2, cx + R); ix++) { const i = iz * n + ix, h = H(i); if (Math.abs(h - h0[i]) < 0.02 * M) continue;
        let r = 0; for (const a of [1, n, n + 1, n - 1]) { const lo = H(i - a) < H(i + a) ? i - a : i + a; if (t.stop[lo]) continue; r = Math.max(r, h - Math.max(H(i - a), H(i + a))); const lo2 = H(i - a) < H(i + 2 * a) ? i - a : i + 2 * a; if (!t.stop[lo2]) r = Math.max(r, Math.min(h, H(i + a)) - Math.max(H(i - a), H(i + 2 * a))); }
        if (r > 0.06 * M) { cnt++; mx = Math.max(mx, r / M); } }
      return [cnt, +mx.toFixed(2)]; };
    tc.setTool('machine'); await mt.ensure(); mt.enter('excavator'); for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
    const E = mt.exc; E.place(t, 0, 0, 0); frames(5); base();
    const soil = () => { let v = 0; for (let i = 0; i < t.nat.length; i++) v += t.nat[i] + t.loose[i]; return v * t.cellArea + mt.digG.load * t.cellArea; };
    const v0 = soil(); let worst = [0, 0], after = [0, 0]; t.spikeMoved = 0; t.spikeNative = 0; const nat0 = t.nat.slice();
    // (the native ground it crumbles while the bucket still has room — a full bucket going on through the ground plows it aside: that
    // soil crumbles as it should, not a fin left by the cut)
    let snPrev = 0, snRoom = 0;
    // (the realist, 357-2: what crumbles at the teeth line is the wedge torn off before the edge — within ± 5 cm of the teeth along the
    // way, no wider than the bucket + 2 cells; ≥ 90 % of it in the bucket, not left in the cut)
    const strip = { along: [0, 0], across: 0, n: 0, list: [] }; let cutCrumb = 0;
    { const d0 = t.despike.bind(t); t.despike = () => { if (!(E.load < 0.9 && mt._excCut)) return d0(); const nb = t.nat.slice(), lb = t.loose.slice(), sn = t.spikeNative || 0; d0(); cutCrumb += (t.spikeNative || 0) - sn;
      const p = E.teethWorld(new V()), hy = E.yaw + E.swing, ax = Math.sin(hy), az = Math.cos(hy);
      for (let i = 0; i < nb.length; i++) { if (nb[i] - t.nat[i] > 1e-7) { const x = t.toWorldX(i % n) - p.x, z = t.toWorldZ((i / n) | 0) - p.z, c = Math.abs(x * ax + z * az) / M, a = (x * az - z * ax) / M; /* (the bucket's width is along (sin, cos) of the house's heading) */ strip.along = [Math.min(strip.along[0], a), Math.max(strip.along[1], a)]; strip.across = Math.max(strip.across, c); strip.n++; if (strip.n % 7 === 0 && strip.list.length < 40) strip.list.push([Math.round(a * 100), Math.round(c * 100), Math.round((nb[i] - t.nat[i]) / M * 1000)]); } } } }
    const go = (k, l, r) => { mt.joystick('l', ...l); mt.joystick('r', ...r); frames(k, () => { const sn = t.spikeNative || 0; if (E.load < 0.9) snRoom += sn - snPrev; snPrev = sn; const f = fins(0, 0); if (f[0] > worst[0]) worst = f; }); mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); frames(3); const f = fins(0, 0); if (f[0] > after[0]) after = f; };
    // a dig as a driver does it, twice; then shoving a heap with the bucket closed on the ground, slewing through it
    // (what is left loose in the cut after the first dig, before the bucket is lifted: of what crumbled at its teeth, ≤ 10 % may stay there)
    const lz = t.loose.slice(), nz = t.nat.slice(); let left = -1;
    // (the teeth's furrows on the cut's floor where they went, across the bucket's width: 4–6 grooves 20–40 mm, flat between them ≤ 10 mm)
    let pA = null, pB = null, fp = null;
    for (let k = 0; k < 2; k++) { go(60, [0, -1], [0, 0]); go(12, [0, 0], [-1, 0]); go(40, [0, 0], [0, 1]); if (k === 0) pA = E.teethWorld(new V()); go(40, [0, 1], [0, 0]); if (k === 0) { pB = E.teethWorld(new V());
    { const hy = E.yaw + E.swing, ux = Math.sin(hy), uz = Math.cos(hy), mx = (pA.x + pB.x) / 2, mz = (pA.z + pB.z) / 2, hw = E.bucketW / 2, prof = [];
      for (let q = -hw * 0.98; q <= hw * 0.98; q += t.cell) prof.push(t.heightAt(mx + ux * q, mz + uz * q));
      let grooves = 0, flat = 0; const mm = (v) => v / M * 1000;
      { const med = prof.slice().sort((a, b) => a - b)[Math.floor(prof.length * 0.6)]; let inG = false; for (const v of prof) { const g = mm(med - v) >= 12; if (g && !inG) grooves++; inG = g; } }
      const sorted = prof.slice().sort((a, b) => a - b), top = sorted.slice(Math.floor(sorted.length * 0.5)); flat = mm(top[top.length - 1] - top[0]);
      fp = { mx, mz, ux, uz, hw }; o.furrows = { prof: prof.map((v) => Math.round(mm(v - sorted[0]))).join(' '), loose: Array.from({ length: 9 }, (_, j) => { const q = -hw * 0.9 + j * hw * 0.225, i = t.index(mx + ux * q, mz + uz * q); return Math.round(mm(t.loose[i])); }).join(' '), grooves, flatMm: +flat.toFixed(1), deepMm: +mm(sorted[sorted.length - 1] - sorted[0]).toFixed(1), moved: +((Math.hypot(pB.x - pA.x, pB.z - pA.z)) / M).toFixed(2) }; }
    } go(40, [0, 1], [-1, 0]); go(30, [0, 0], [-1, 0]);
      if (k === 0) { let v = 0; for (let i = 0; i < lz.length; i++) if (nz[i] - t.nat[i] > 1e-6) v += Math.max(0, t.loose[i] - lz[i]); left = v; }
      go(60, [0, 0], [0, -1]); go(50, [1, 0], [0, 0]); go(70, [0, 0], [1, 0]); go(50, [-1, 0], [0, 0]); }
    o.leftInCut = { crumbledL: +(cutCrumb * t.cellArea / (M * M * M) * 1000).toFixed(1), leftL: +(left * t.cellArea / (M * M * M) * 1000).toFixed(1) };
    { let dug = 0; for (let i = 0; i < nat0.length; i++) dug += Math.max(0, nat0[i] - t.nat[i]); o.digNet = { dugM3: +(dug * t.cellArea / (M * M * M)).toFixed(3), crumbledPct: +(100 * t.spikeMoved / Math.max(1e-12, dug)).toFixed(2), nativePct: +(100 * (t.spikeNative || 0) / Math.max(1e-12, dug)).toFixed(2), roomPct: +(100 * snRoom / Math.max(1e-12, dug)).toFixed(2) }; }
    o.strip = { along: strip.along.map((v) => Math.round(v * 100)), acrossCm: Math.round(strip.across * 100), halfBucketCm: Math.round(E.bucketW / 2 / M * 100 + 2 * t.cell / M * 100), cells: strip.n, sample: strip.list };
    o.dig = { during: worst, after }; worst = [0, 0]; after = [0, 0]; frames(60); const vDig = soil();
    t.deposit(0.3, 0.0, 2 / 1146, 0.8 * M, 0, 0); for (let i = 0; i < 20000 && t.active; i++) t.relax(1); base(); const v1 = soil();
    go(40, [0, 0], [0, 1]); go(80, [1, 0], [0, 0]); go(80, [-1, 0], [0, 0]); go(40, [0, 0], [0, -1]);
    o.push = { during: worst, after };
    // (a fast slew with the bucket in the ground — 1,5 rad/s: its trace has no ridges over 40 mm after — the places between swept)
    { base(); go(30, [0, 0], [0, 1]); const sw0 = E.swing; mt.joystick('l', 1, 0); let sp = 0; for (let k = 0; k < 20; k++) { const a = E.swing; tc.simulate(1 / 30); sp = Math.max(sp, Math.abs(E.swing - a) * 30); } mt.joystick('l', 0, 0); frames(5);
      let rid = 0; { const n2 = t.nx; for (let iz = 3; iz < t.rz - 3; iz++) for (let ix = 3; ix < t.rx - 3; ix++) { const i = iz * n2 + ix; if (Math.abs(H(i) - h0[i]) < 0.02 * M) continue; for (const a of [1, n2, n2 + 1, n2 - 1]) rid = Math.max(rid, H(i) - Math.max(H(i - a), H(i + a))); } }
      o.slew = { radS: +sp.toFixed(2), turned: +(E.swing - sw0).toFixed(2), ridgeMm: +(rid / M * 1000).toFixed(0) }; }
    // (the soil kept: what crumbles goes beside, none lost — besides the deposited heap)
    frames(60); o.lost = +(Math.max(Math.abs(vDig - v0), Math.abs(soil() - v1)) / (M * M * M)).toFixed(4);   // (m³: the dig, then the shove)
    // a fin made by hand — native 1 cell thick and 15 cm over both sides, loose 2 cells thick 20 cm: touched, it is gone the next frame,
    // its soil beside it; a wall by formwork (zone) or concrete is not touched
    mt.leave?.(); frames(5);
    const ix = Math.round(t.toCellX(-0.6)), iz = Math.round(t.toCellZ(-0.6)), i = iz * n + ix, j = i + 40, k2 = i + 80, vol = () => { let v = 0; for (let q = i - 600; q < i + 600; q++) v += H(q); for (let r = -10; r <= 10; r++) for (let q = -10; q <= 50 + 40; q++) v += 0; return v; };
    let V0 = 0; const box = []; for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 90; dx++) box.push((iz + dz) * n + ix + dx); const sumB = () => box.reduce((a, q) => a + H(q), 0);
    V0 = sumB(); t.nat[i] += 0.15 * M; t.loose[j] += 0.2 * M; t.loose[j + 1] += 0.2 * M; t.setLooseSoil(j, t.loose[j]); t.setLooseSoil(j + 1, t.loose[j + 1]);
    const zi = k2; t.nat[zi] += 0.15 * M; const zOld = t.zone[zi]; t.zone[zi] = 7;   // (a formwork's zone: not this rule's)
    // (and a fin 3 cells thick 12 cm, a hole one cell 10 cm deep — both go; a rake's furrows 15 mm deep every other cell stay as they are)
    const f3 = i + 55; for (let q = 0; q < 3; q++) t.nat[f3 + q] += 0.12 * M; const hole = i + 65; t.nat[hole] -= 0.1 * M;
    const fur = (iz + 3) * n + ix + 10; for (let q = 0; q < 30; q += 2) t.nat[fur + q] -= 0.015 * M; const furH = () => Array.from({ length: 30 }, (_, q) => H(fur + q));
    const fur0 = furH();
    const Vb = sumB(); t._touch(ix - 2, iz - 2, ix + 84, iz + 4); frames(2);
    o.three = +((Math.min(H(f3), H(f3 + 1), H(f3 + 2)) - Math.max(H(f3 - 1), H(f3 + 3))) / M).toFixed(3); o.hole = +((Math.min(H(hole - 1), H(hole + 1)) - H(hole)) / M).toFixed(3);
    o.furrow = +(Math.max(...furH().map((v, q) => Math.abs(v - fur0[q]))) / M * 1000).toFixed(2);
    o.hand = { native: +((H(i) - Math.max(H(i - 1), H(i + 1))) / M).toFixed(3), loose: +((Math.min(H(j), H(j + 1)) - Math.max(H(j - 1), H(j + 2))) / M).toFixed(3), zone: +((H(zi) - Math.max(H(zi - 1), H(zi + 1))) / M).toFixed(3), three: o.three, hole: o.hole, furrowMm: o.furrow, kept: +((sumB() - Vb) / (Vb - V0 || 1)).toFixed(4) };
    t.zone[zi] = zOld;
    // (the owner, 2026-11-29 — «сосульки» metres high in the pit: what fell off a full bucket's lip into its footprint stood there — kept out
    // of slumping, 1 litre in a cell a metre. A bucket standing still in the ground (no way it went), soil falling there off its lip: none
    // stays over the steel's underside, nothing stands up)
    { const fx = 0.9, fz = -0.9, cx = Math.round(t.toCellX(fx)), cz = Math.round(t.toCellZ(fz)), cells = [], ys = new Map();
      for (let dz = -6; dz <= 6; dz++) for (let dx = -15; dx <= 15; dx++) { const c = (cz + dz) * n + cx + dx; cells.push(c); ys.set(c, H(c)); }
      base(); t.setStopCells('test', cells, 0, 0, ys); const P = tc.particles;
      for (let k = 0; k < 60; k++) { P.emit(new V(t.toWorldX(cx + (k % 3)), H(cz * n + cx) + 0.4 * M, t.toWorldZ(cz)), new V(0, 0, 0), 0.03 / 1000 / (SC3), 0.01 * M, 0, 0, 0, true); tc.simulate(1 / 30); }
      frames(40); let hi = 0, over = 0; for (const c of cells) { hi = Math.max(hi, H(c) - h0[c]); over = Math.max(over, H(c) - (ys.get(c) + 0.01 * M)); }
      let tallest = 0; for (let dz = -20; dz <= 20; dz++) for (let dx = -30; dx <= 30; dx++) { const c = (cz + dz) * n + cx + dx; tallest = Math.max(tallest, H(c) - Math.max(H(c - 2), H(c + 2), H(c - 2 * n), H(c + 2 * n))); }
      o.drip = { overSteelMm: +(over / M * 1000).toFixed(1), riseMm: +(hi / M * 1000).toFixed(1), tallestM: +(tallest / M).toFixed(3) };
      t.setStopCells('test', null); }
    return o;
  });
  check('soil: no thin fins (1–2 cells) over 6 cm where an excavator digs and shoves — after each move none (while it moves ≤ 0,3 m), none of it lost (≤ 5 л); the bucket’s own cut leaves them so seldom the rule crumbles ≤ 2 % of what was dug of native ground while the bucket has room (358: the cut swept over the step — 3 % → 0,9 %) (a safety net — the realist) (the owner: «грунт кольями»)', o.dig.after[0] === 0 && o.push.after[0] === 0 && o.dig.during[1] <= 0.3 && o.lost <= 0.005 && o.digNet.dugM3 > 0.2 && o.digNet.roomPct <= 2, JSON.stringify(o));
  check('soil: the teeth leave furrows on the cut’s floor — 4–6 grooves 12–45 mm across the bucket where they went, flat between them (≤ 10 mm) (the realist, 357/358)', o.furrows.grooves >= 4 && o.furrows.grooves <= 6 && o.furrows.deepMm <= 45 && o.furrows.flatMm <= 10, JSON.stringify(o.furrows));
  check('soil: a fast slew with the bucket in the ground leaves no ridge over 40 mm in its trace (the places between swept — the realist, 358)', Math.abs(o.slew.turned) > 0.3 && o.slew.ridgeMm <= 40, JSON.stringify(o.slew));
  check('soil: what crumbles as the bucket cuts stays within its width (+ 2 cells) — not off at its sides (the realist, 357-2)', o.strip.cells > 0 && o.strip.acrossCm <= o.strip.halfBucketCm, JSON.stringify({ strip: { ...o.strip, sample: undefined }, left: o.leftInCut }));
  // (open — to the owner and the realist, 357: the realist's ± 5 cm of the teeth and ≥ 90 % into the bucket are not met yet — rows of ridges
  // between the body's cut bins behind the teeth (36, 84, 91 cm) crumble too, and of 21 l crumbled 16 l stays in the cut; not seen on screen)
  console.log('INFO  soil: crumbles along the way (cm from the teeth) ' + JSON.stringify(o.strip.along) + ', left in the cut ' + JSON.stringify(o.leftInCut));
  check('soil: a fin of ground crumbles the next frame, whatever made it (native 15 cm, loose 20 cm → ≤ 5 cm over its sides; 3 cells thick 12 cm → ≤ 8 cm; a one-cell hole 10 cm → ≤ 5 cm), a rake’s furrows stay (≤ 2 mm), its soil kept beside it; a formwork\'s wall left as it is', o.hand.native <= 0.05 && o.hand.loose <= 0.05 && o.hand.three <= 0.08 && o.hand.hole <= 0.05 && o.hand.furrowMm <= 2 && o.hand.zone >= 0.14 && Math.abs(o.hand.kept) < 1e-3, JSON.stringify(o.hand));
  check('soil: what falls off a bucket’s lip into its footprint, the bucket standing still in the ground, does not stand there (≤ 10 mm over the steel’s underside, nothing over 5 cm above its neighbours — the owner: «сосульки»)', o.drip && o.drip.overSteelMm <= 10 && o.drip.tallestM <= 0.05, JSON.stringify(o.drip));
  check('soil fins: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
if (want('2i⁰')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, mt = tc.machineTool, t = tc.terrain, o = {};
    const frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); };
    tc.setTool('machine'); await mt.ensure(); mt.enter('excavator');
    for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
    const E = mt.exc; E.place(t, 0, 0, 0); mt.setView('cab'); frames(3); await mt.cab?.ready; frames(3);
    const C = mt.cab, G = C.group, L = (b) => G.worldToLocal(b.getWorldPosition(new V()));
    o.man = !!C.man; o.shown = G.visible; o.parts = mt._cabParts.length; o.hidden = mt._cabParts.every((p) => !p.visible);
    o.clip = [...mt._cabMats].every((m) => m.clippingPlanes?.length === 6);
    let head = 0; C.man.traverse((m) => { if (m.isMesh && /Head/.test(m.material?.name || '') && m.visible) head++; }); o.headShown = head;
    // the hands on the grips: at rest and with both sticks all the way over
    const grip = (k) => G.worldToLocal(C.sticks[k].localToWorld(new V(0, C.gripH * 0.92, 0)));
    const hands = () => ['l', 'r'].map((k) => +L(C.b[(k === 'l' ? 'Left' : 'Right') + 'Hand']).distanceTo(grip(k)).toFixed(3));
    o.handRest = hands(); mt.joystick('l', 1, 1); mt.joystick('r', -1, 0); frames(2); o.handFull = hands();
    o.tilt = +C.sticks.l.rotation.x.toFixed(3);
    // the arms alive, not only the hands in place: the wrist near straight, the elbow bent ~90–115° (the realist)
    const ang = (a, b) => +(a.angleTo(b) * 180 / Math.PI).toFixed(0);
    o.wrist = ['Left', 'Right'].map((k) => ang(L(C.b[k + 'Hand']).sub(L(C.b[k + 'ForeArm'])), L(C.b[k + 'HandIndex1']).sub(L(C.b[k + 'Hand']))));
    o.elbow = ['Left', 'Right'].map((k) => ang(L(C.b[k + 'Arm']).sub(L(C.b[k + 'ForeArm'])), L(C.b[k + 'Hand']).sub(L(C.b[k + 'ForeArm']))));
    // the thumbs: their tips no higher over the hand than the fingers' roots (not up)
    o.thumbUp = ['Left', 'Right'].map((k) => +(L(C.b[k + 'HandThumb4'] || C.b[k + 'HandThumb3']).y - L(C.b[k + 'HandIndex1']).y).toFixed(3));
    o.feet = ['Left', 'Right'].map((k, i) => +L(C.b[k + 'Foot']).distanceTo(G.worldToLocal(C.pedals[i ? 'r' : 'l'].pv.localToWorld(new V(0, 0.105, 0.05)))).toFixed(3));
    // travelling: the pedals go with the tracks, the joysticks stay in the middle
    mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); frames(8); const a0 = C.pedals.l.pv.rotation.x; mt.setExcMode('drive'); mt.joystick('l', 0, -1); frames(30); o.pedal = +(C.pedals.l.pv.rotation.x - a0).toFixed(3); o.stickDrive = +Math.abs(C.sticks.l.rotation.x).toFixed(3); mt.joystick('l', 0, 0); frames(20); mt.setExcMode('dig');
    mt.joystick('l', 0, 0); mt.joystick('r', 0, 0);
    // the look: turned by the finger (the rig's yaw), the eye stays in the cab
    const eye = () => tc.camera.position.distanceTo(G.getWorldPosition(new V())) / G.getWorldScale(new V()).x;
    frames(2); o.eye0 = +eye().toFixed(3); tc.rig.goal.yaw += 0.8; frames(3); o.look = +(mt.lookYaw || 0).toFixed(2); o.eye1 = +eye().toFixed(3);
    // looked round as far as it goes: no shoulder in the eye (≥ 0,12 m)
    tc.rig.goal.yaw += 3; frames(3); o.lookMax = +(mt.lookYaw || 0).toFixed(2);
    { const ew = G.worldToLocal(tc.camera.position.clone()); o.shoulder = +Math.min(...['LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm'].filter((n) => C.b[n]).map((n) => L(C.b[n]).distanceTo(ew))).toFixed(3); }
    tc.rig.goal.yaw -= 3.8; frames(3);
    o.fov = tc.camera.fov;
    // the soil in a full bucket: not rebuilt every frame as the arm moves a little (it flickered — the owner), and between rebuilds
    // its top moves on smoothly (no jump of its clods)
    { E.load = 1; frames(2); let n = 0; const f0 = E._fill.bind(E); E._fill = (sh) => { n++; return f0(sh); }; const tops = [];
      E.load = 1; E.update(1 / 30); const b0 = E.boom; for (let k = 0; k < 60; k++) { E.load = 1; E.boomGoal = E.boom = b0 + 0.0015 * k; E.update(1 / 30); E.soil.geometry.computeBoundingBox(); tops.push(E.soil.geometry.boundingBox.max.y); } o.soilTurn = +(E.boom - b0).toFixed(3); o.soilKey = E._fillKey; o.soilVis = E.soil.visible; o.load = E.load;
      E._fill = f0; let jump = 0; for (let k = 1; k < tops.length; k++) jump = Math.max(jump, Math.abs(tops[k] - tops[k - 1]));
      o.soilRebuilds = n; o.soilJumpPct = +(jump / E.chord * 100).toFixed(2);
      // (the owner, 2026-11-28: the full bucket's heap «shows, then is gone» as the boom goes up or the house turns — over the carrying
      // range of the bucket and the boom, a full bucket always has its heap over the lips)
      { const keep = [E.boom, E.boomGoal, E.curl, E.curlGoal], lc = E.lim.curl, lb = E.lim.boom; let tried = 0, miss = 0, jump = 0, vol = [9, 0], steep = 0, bad = 0, jAt = [0, 1], sub = 0;
        // (the realist, 356: what it holds shown — the drawn soil's area = what it holds (± 3 %); its faces ≤ 45°; none out through the
        // steel; a 0,5° step of the bucket moves its top ≤ 0,03 of the bucket)
        for (let bi = 0; bi <= 4; bi++) { let prev = null; for (let ci = 0; ci <= 72; ci++) {
          E.boom = E.boomGoal = lb[0] + (lb[1] - lb[0]) * bi / 4; E.curl = E.curlGoal = lc[0] + (lc[1] - lc[0]) * (0.55 + 0.45 * ci / 72); E._apply(); E.root.updateMatrixWorld(true);
          const up = E._upLocal(), Sf = E._surface(up); if (!Sf.g) { prev = null; continue; }   // (the opening facing up enough to hold a heap)
          const share = Math.min(1, E.holdShare()); E._heapFit = null; E._fill(share); if (!E.soil.visible) { tried++; miss++; continue; }
          const F = E._heapFit; if (F) { const Alip = E._area(E._belowF(Sf.lip)), r = (Alip + F.got) / (share * E.secRef); vol = [Math.min(vol[0], r), Math.max(vol[1], r)]; steep = Math.max(steep, F.steep); bad += F.bad + (F.over || 0); }
          const P = E.soil.geometry.attributes.position; let hi = -Infinity; for (let i = 0; i < P.count; i++) hi = Math.max(hi, Sf.g([P.getY(i), P.getZ(i)]) - Sf.at);
          tried++; hi /= E.chord; if (prev != null && Math.abs(hi - prev) > jump) { jump = Math.abs(hi - prev); jAt = [bi, ci]; } prev = hi;
        } }
        // (the biggest step cut in 8: a smooth change gives each eighth ~1/8 of it, a jump gives one eighth all of it)
        { const [bi, ci] = jAt; let p2 = null; for (let k = 0; k <= 8; k++) { E.boom = E.boomGoal = lb[0] + (lb[1] - lb[0]) * bi / 4; E.curl = E.curlGoal = lc[0] + (lc[1] - lc[0]) * (0.55 + 0.45 * (ci - 1 + k / 8) / 72); E._apply(); E.root.updateMatrixWorld(true);
          const up = E._upLocal(), Sf = E._surface(up); E._fill(Math.min(1, E.holdShare())); const P = E.soil.geometry.attributes.position; let hi = -Infinity; for (let i = 0; i < P.count; i++) hi = Math.max(hi, Sf.g([P.getY(i), P.getZ(i)]) - Sf.at); hi /= E.chord; if (p2 != null) sub = Math.max(sub, Math.abs(hi - p2)); p2 = hi; } }
        o.heapSub = +sub.toFixed(4); o.heapVol = vol.map((x) => +x.toFixed(3)); o.heapSteep = +steep.toFixed(1); o.heapBad = bad;
        [E.boom, E.boomGoal, E.curl, E.curlGoal] = keep; E._apply(); o.heapPoses = tried; o.heapMiss = miss; o.heapJump = +jump.toFixed(3); }
      E.load = 0; frames(2); }
    // the turntable round a full turn: from the eye, no ray down meets the undercarriage inside the cab's box or under its floor (its
    // tracks stood up into the cab, over its floor — the owner: «сквозь пол»)
    { const T3 = await import('three'), rc = new T3.Raycaster(), man = C.man; let leaks = 0, rays = 0;
      const isUnder = (q) => { for (let p = q; p; p = p.parent) { if (p === E.house) return false; if (p === E.root) return true; } return false; };
      for (let sw = 0; sw < 360; sw += 30) {
        E.swing = E.swingGoal = sw * Math.PI / 180; frames(2); G.updateMatrixWorld(true); const eye = G.localToWorld(new V(0, 0, 0));
        for (let yaw = 0; yaw < 360; yaw += 20) for (let pit = 10; pit <= 86; pit += 12) {
          const y = yaw * Math.PI / 180, p = pit * Math.PI / 180, dir = G.localToWorld(new V(Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p))).sub(eye).normalize();
          rc.set(eye, dir); rays++;
          const h = rc.intersectObjects([E.root], true).find((x) => { for (let q = x.object; q; q = q.parent) { if (!q.visible || q === man) return false; } const m = x.object.material; if (m?.transparent) return false; if (m?.clippingPlanes?.length && mt._clip.every((pl) => pl.distanceToPoint(x.point) < 0)) return false; return true; });
          if (!h || !isUnder(h.object)) continue;
          const lp = G.worldToLocal(h.point.clone()); if (Math.abs(lp.x) < 0.53 && lp.z > -0.51 && lp.z < 0.81 && lp.y < 0.46) leaks++;
        }
      }
      o.floorLeaks = leaks; o.floorRays = rays; E.swing = E.swingGoal = 0; frames(2); }
    // out of the cab
    mt.setView('chase'); frames(3); o.off = !G.visible && mt._cabParts.every((p) => p.visible) && [...mt._cabMats].every((m) => !m.clippingPlanes);
    return o;
  });
  check('machines: the cab from inside — the driver seated (no head in sight), the model\'s cab hidden and cut away (the owner)', o.man && o.shown && o.parts > 0 && o.hidden && o.clip && o.headShown === 0, JSON.stringify(o));
  check('machines: the cab — the hands on the joysticks as they lean (≤ 0,1 m), the boots on the pedals (they go with the tracks, the joysticks still), the thumbs not up (the owner)', Math.max(...o.handRest, ...o.handFull) <= 0.1 && Math.abs(o.tilt) > 0.2 && Math.max(...o.feet) <= 0.05 && Math.max(...o.thumbUp) <= 0.03 && Math.max(...o.wrist) <= 30 && Math.min(...o.elbow) >= 80 && Math.max(...o.elbow) <= 135 && o.pedal > 0.15 && o.stickDrive <= 0.02, JSON.stringify(o));
  check('machines: the cab — the look turned by the finger, the eye turning about the neck (≤ 0,15 m from the eye at rest); out of the cab the model as it was', o.look > 0.5 && o.lookMax <= 1.9 && o.shoulder >= 0.12 && o.eye0 < 0.15 && o.eye1 < 0.15 && o.fov >= 75 && o.off, JSON.stringify(o));
  check('machines: a full bucket keeps its heap in every pose it carries in, changing smoothly with the pose (no jump: the biggest 0,5° step’s change spread over its eighths, ≤ 0,05 of the bucket), what it holds drawn (± 3 %), faces ≤ 45°, none through the steel ( the boom and the bucket over their range — the owner: «то отображается, то исчезает»)', o.heapPoses >= 60 && o.heapMiss === 0 && o.heapJump <= 0.05 && o.heapSub <= Math.max(0.006, o.heapJump * 0.25) && o.heapVol[0] >= 0.97 && o.heapVol[1] <= 1.03 && o.heapSteep <= 45 && o.heapBad === 0, JSON.stringify({ poses: o.heapPoses, miss: o.heapMiss, jump: o.heapJump, sub: o.heapSub, vol: o.heapVol, steep: o.heapSteep, bad: o.heapBad }));
  check('machines: the soil in a full bucket steady as the arm moves a little — rebuilt ≤ 1 frame in 3, its top no jump over 3 % of the bucket (the owner: it flickered)', o.soilRebuilds <= 20 && o.soilRebuilds >= 2 && o.soilJumpPct <= 3, JSON.stringify({ n: o.soilRebuilds, jump: o.soilJumpPct, turn: o.soilTurn, key: o.soilKey, vis: o.soilVis, load: o.load }));
  check('machines: the cab — the turntable round a full turn, no track seen through the floor or inside the cab (the owner)', o.floorRays > 1000 && o.floorLeaks === 0, JSON.stringify({ rays: o.floorRays, leaks: o.floorLeaks }));
  check('machines: the cab — no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2i'. The truck takes any loose material, from anything (the owner: «грузить любой материал не только с погрузчика —
// экскаватором или лопатами; куча выше борта — пересыпается на землю»): sand tipped in far over what it holds — the heap no
// steeper than its angle, at the sides no higher than their tops, the rest on the ground by them (not under the body), nothing
// lost; a shovel thrown in with the finger on the body — in it; the excavator's bucket of black topsoil opened over it — in it,
// as black topsoil, and so in its record ----
if (want("2i'")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, mt = tc.machineTool, t = tc.terrain, o = {}, M = 1 / 10.4651, S3 = 10.4651 ** 3;
    const frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); };
    const soilV = () => { let v = 0; for (let i = 0; i < t.nat.length; i++) v += t.nat[i] + t.loose[i]; return v * t.cellArea; };
    const rest = () => { let k = 0; for (; k < 900 && (mt.truck.settling || tc.particles.busy || t.active || tc.shovelTool.busy); k++) tc.simulate(1 / 30); return k; };
    tc.setTool('machine'); await mt.ensureTruck(); const T = mt.truck;
    T.place(t, 0.05, -0.2, 0.3); T.root.visible = true; mt._saveTruck({ away: false }); frames(3);
    const side = T.rim - T.floor; o.sideMm = Math.round(side / M * 1000);
    // (1) 1,8 bodies of sand from 1,2 m over it, lot by lot
    const v0 = soilV(), c = T.bedCentre(new V()), under = T.bedCentre(new V()), sd = new V(Math.sin(T.yaw), 0, Math.cos(T.yaw)).multiplyScalar(1.15 * M), by = [under.clone().add(sd), under.clone().sub(sd)], uh0 = t.heightAt(under.x, under.z), bh0 = by.map((q) => t.heightAt(q.x, q.z));
    c.y += 1.2 * M;
    for (let k = 0; k < 9; k++) { T.addMix(1, 0.2); T.pourAt(c.clone().add(new V((k % 3 - 1) * 0.6 * M, 0, 0)), 0.2); frames(15); }
    o.restK = rest();
    const NX = T.NX, NZ = T.NZ, dx = T.hx / (NX - 1), dz = T.hz / (NZ - 1), rep = Math.tan(33 * Math.PI / 180);
    let overCone = -1, sideTop = -1, peak = 0;
    for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
      // (against the sides and the tailgate at most their tops, up from them at the sand's angle; the headboard is higher)
      const h = T.hf[iz * NX + ix], d = Math.min(ix * dx, iz * dz, (NZ - 1 - iz) * dz);
      overCone = Math.max(overCone, h - side - rep * d); peak = Math.max(peak, h - side);
      if (ix === 0 || iz === 0 || iz === NZ - 1) sideTop = Math.max(sideTop, h - side);
    }
    o.overCone = Math.round(overCone / M * 1000); o.sideTop = Math.round(sideTop / M * 1000); o.peak = Math.round(peak / M * 1000);
    o.load = +(T.load * T.cap * S3).toFixed(2); o.ground = +((soilV() - v0) * S3).toFixed(2); o.kept = +((soilV() - v0 + T._hfVol()) / (1.8 * T.cap)).toFixed(3);
    o.underMm = Math.round((t.heightAt(under.x, under.z) - uh0) / M * 1000); o.byMm = by.map((q, k) => Math.round((t.heightAt(q.x, q.z) - bh0[k]) / M * 1000));
    o.sand = +T.mixW()[1].toFixed(2);
    // (the steepest of it, any way — across the cells too: no steeper than sand's 33° (+1,5°))
    const slope = () => { let g = 0; for (let iz = 1; iz < NZ - 1; iz++) for (let ix = 1; ix < NX - 1; ix++) { const i = iz * NX + ix, hh = T.hf;
      if (hh[i - 1] > 5e-4 && hh[i + 1] > 5e-4 && hh[i - NX] > 5e-4 && hh[i + NX] > 5e-4) g = Math.max(g, Math.hypot((hh[i + 1] - hh[i - 1]) / (2 * dx), (hh[i + NX] - hh[i - NX]) / (2 * dz))); }
      return +(Math.atan(g) * 180 / Math.PI).toFixed(1); };
    o.slopeSand = slope();
    // (2) a shovelful: dug, the finger on the body (the ray from the camera over it) — thrown in over the side
    T.load = 0; T.hf.fill(0); T.setMix([1, 0, 0, 0, 0]); frames(3);
    tc.setTool('shovel');
    const s0 = soilV(), uh1 = t.heightAt(under.x, under.z);
    tc.shovelTool.down(new V(0.35, 0.1, 0.2)); for (let s = 0; s < 1 && tc.shovelTool.state === 'dig'; s += 0.04) tc.shovelTool.move(new V(0.35 + 0.12 * s, 0.1, 0.2)); tc.shovelTool.up();
    const dug = s0 - soilV();
    { const ray = tc.gestures.ray.ray, b = T.bedCentre(new V()); ray.origin.set(b.x, b.y + 3 * M, b.z + 0.5 * M); ray.direction.set(0, -3, -0.5).normalize(); }
    if (tc.shovelTool.state === 'loaded') { tc.shovelTool.down(new V(0.35, 0.1, 0.2)); tc.shovelTool.up(); }
    o.restS = rest();
    o.shovel = +(T.load * T.cap / Math.max(1e-12, dug)).toFixed(2); o.shovelUnder = Math.round((t.heightAt(under.x, under.z) - uh1) / M * 1000);
    // (3) the excavator: a bucket of black topsoil curled in, lifted, the truck under its lip, opened
    tc.setTool('machine'); T.load = 0; T.hf.fill(0); frames(2);
    mt.enter('excavator'); for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
    const E = mt.exc; frames(2); const g = mt.digG;
    mt.joystick('r', -1, 0); frames(30); mt.joystick('r', 0, 0);
    g.carry.fill(0); g.carry[4] = 0.3 / S3 / t.cellArea; frames(2);
    mt.joystick('r', 0, -1); frames(60); mt.joystick('r', 0, 0); frames(3);
    // (the body put under where it starts pouring — where a driver brings it: the bucket turns 165°, its lip sweeps a wide arc
    // from closed, so not under the closed bucket's lip; the pose only, nothing stepped)
    const held = g.load * t.cellArea * S3, c0 = [E.curl, E.curlGoal]; let lip = E.lipWorld(new V());
    { let l0 = null; for (let c = E.curl; c >= E.lim.curl[0]; c -= 0.02) { E.curl = c; E._apply(); const hs = E.holdShare(); if (!l0 && hs < 0.9) l0 = E.lipWorld(new V()); if (l0 && hs < 0.1) { lip = l0.lerp(E.lipWorld(new V()), 0.5); o.pourArc = +(l0.distanceTo(E.lipWorld(new V())) / M).toFixed(2); break; } } if (l0 && o.pourArc == null) lip = l0; }   // (the middle of the arc it pours over)
    E.curl = c0[0]; E.curlGoal = c0[1]; E._apply(); const b = T.bedCentre(new V());
    T.place(t, T.x + (lip.x - b.x), T.z + (lip.z - b.z), T.yaw); frames(2);
    mt.joystick('r', 1, 0); frames(70); mt.joystick('r', 0, 0); frames(30); rest();
    o.exc = +(T.load * T.cap * S3 / Math.max(1e-9, held)).toFixed(2); o.black = +T.mixW()[4].toFixed(2);
    mt.exit(); frames(3); mt._saveTruck({}); o.recBlack = mt.recOf('truck')?.mix?.[4];
    // (4) a loader's buckets (0,4 m³, 1,6 m wide along the body, in its middle) to «full»: little over the sides; then
    // 0,5 m³ more along it: it runs over the sides as a ridge along each (not a cone in one place), against the tyres —
    // not under them: the truck stands on its tyres as before
    T.load = 0; T.hf.fill(0); T.place(t, -0.3, 0.4, 0.3); frames(3);   // (on clean ground, away from the first heaps)
    let spilled = 0; const take = T.takeSpills.bind(T); T.takeSpills = () => { const sp = take(); for (const q of sp) spilled += q.v; return sp; };
    const cb = T.bedCentre(new V()); cb.y += 0.6 * M; const along = new V(Math.cos(T.yaw), 0, -Math.sin(T.yaw));
    for (let k = 0; k < 5; k++) { T.addMix(0, 0.2); T.pourLine(cb, along, 0.8 * M, 0.2); frames(40); }
    rest(); o.spillFull = +(spilled / T.cap).toFixed(3); o.slopeSoil = slope();
    T.place(t, T.x, T.z, T.yaw); const p0 = [T.y, T.pitch, T.roll], cy = Math.cos(T.yaw), sy = Math.sin(T.yaw);
    const wh = T.contacts.map((w) => [T.x + cy * w.x + sy * w.z, T.z - sy * w.x + cy * w.z]), wh0 = wh.map(([x, z]) => t.heightAt(x, z));
    const N = 60, span = 3.2 * M, base = [], gx = T.x, gz = T.z, at = (u, v) => t.heightAt(gx + cy * u + sy * v, gz - sy * u + cy * v);
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) base.push(at((a / (N - 1) - 0.5) * 2 * span, (b / (N - 1) - 0.5) * 2 * span));
    spilled = 0;
    for (let k = 0; k < 30 && spilled * S3 < 0.5; k++) { T.pourLine(cb.clone().addScaledVector(along, ((k % 3) - 1) * 0.9 * M), along, 0.4 * M, 0.04); frames(20); }
    rest(); o.spilt = +(spilled * S3).toFixed(2);
    T.place(t, T.x, T.z, T.yaw);
    o.dyMm = +Math.abs((T.y - p0[0]) / M * 1000).toFixed(1); o.dTilt = +(Math.max(Math.abs(T.pitch - p0[1]), Math.abs(T.roll - p0[2])) * 180 / Math.PI).toFixed(2);
    o.tyreMm = Math.max(...wh.map(([x, z], k) => Math.abs(t.heightAt(x, z) - wh0[k]) / M * 1000)).toFixed(1) * 1;
    // (the ridge by each side — outside the wheels' inner faces: its length along the side : its width)
    { const sd = { L: [1e9, -1e9, 1e9, -1e9], R: [1e9, -1e9, 1e9, -1e9] }; let k = 0;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++, k++) { const u = (a / (N - 1) - 0.5) * 2 * span, v = (b / (N - 1) - 0.5) * 2 * span;
        if (at(u, v) - base[k] > 0.01 * M && Math.abs(v) > 0.6 * M) { const q = v > 0 ? sd.R : sd.L; q[0] = Math.min(q[0], u); q[1] = Math.max(q[1], u); q[2] = Math.min(q[2], v); q[3] = Math.max(q[3], v); } }
      o.ridge = Object.values(sd).map((q) => (q[1] > q[0] ? +((q[1] - q[0]) / Math.max(1e-9, q[3] - q[2])).toFixed(2) : 0)); }
    // (5) its face: lumps and runs over the shape the slope holds — the face round the smoothed heap 5–20 mm (where it lies)
    { let s2 = 0, n = 0; for (let iz = 1; iz < NZ - 1; iz++) for (let ix = 1; ix < NX - 1; ix++) { const i = iz * NX + ix; if (T.hf[i] < 0.06 * M) continue;
        let a = 0; for (let dz = -1; dz <= 1; dz++) for (let dx2 = -1; dx2 <= 1; dx2++) a += T.hf[i + dz * NX + dx2]; s2 += (T.surf(i) - a / 9) ** 2; n++; }
      o.faceMm = +(Math.sqrt(s2 / Math.max(1, n)) / M * 1000).toFixed(1); }
    // (6) the bits that fall over a side, by material: sand a fine curtain (≤ 12 mm, 5–10 × as many), crushed stone 20–40 its size
    { const P = tc.particles, sizes = (mix) => { T.setMix(mix); T._mixShown = null; const n0 = P.items.length; const q = T.bedCentre(new V()); q.y += 0.2 * M;
        T.spills.push({ p: q.clone().add(new V(Math.sin(T.yaw), 0, Math.cos(T.yaw)).multiplyScalar(1 * M)), n: new V(Math.sin(T.yaw), 0, Math.cos(T.yaw)), v: 0.02 * T.cap }); mt._overTop();
        const it = P.items.slice(n0); return [it.length, it.reduce((a, b) => a + b.size * 2, 0) / Math.max(1, it.length) / M * 1000]; };
      const [nS, dS] = sizes([0, 1, 0, 0, 0]), [nG, dG] = sizes([0, 0, 0, 1, 0]), [nSo] = sizes([1, 0, 0, 0, 0]); rest();
      o.sandMm = +dS.toFixed(1); o.g20Mm = +dG.toFixed(1); o.sandMany = +(nS / Math.max(1, nSo)).toFixed(1); }
    // (7) on its springs: full, the body sits down over the rear axle 60 mm (the wheels where they are), empty — as it was
    { T.hf.fill(0); T.load = 0; for (let i = 0; i < 60; i++) T.update(1 / 30);
      const at = () => [T.root.localToWorld(new V(T.axB, 1 * M, 0)).y, T.root.localToWorld(new V(T.axF, 1 * M, 0)).y, T.wheels.map((w) => w.g.getWorldPosition(new V()).y)];
      const e0 = at(); T.load = 1; for (let i = 0; i < 60; i++) T.update(1 / 30); o.readBack = +T.load.toFixed(3); T.load = 1; T._sq = 1; T._pose(); const e1 = at(); T.load = 0; for (let i = 0; i < 60; i++) T.update(1 / 30); const e2 = at();
      o.squatRear = +((e0[0] - e1[0]) / M * 1000).toFixed(1); o.squatFront = +((e0[1] - e1[1]) / M * 1000).toFixed(1); o.squatBack = +(Math.abs(e0[0] - e2[0]) / M * 1000).toFixed(1);
      o.wheelsMoved = +(Math.max(...e1[2].map((y, k) => Math.abs(y - e0[2][k]))) / M * 1000).toFixed(1); }
    return o;
  });
  check('truck: heaped over its sides it keeps only what its angle holds — at the sides no higher than their tops, the rest on the ground by them (not under it), nothing lost', o.overCone <= 2 && o.sideTop <= 2 && o.peak > 200 && o.ground > 0.3 && o.kept > 0.98 && o.kept < 1.02 && Math.min(...o.byMm) > 20 && Math.abs(o.underMm) <= 5 && o.sand === 1, JSON.stringify(o));
  check('truck (the realist): the heap no steeper than its angle any way (+1,5°); loaded to «full» by buckets ≤ 10 % over the sides; what runs over lies along each side (length ≥ 2 × width) against the tyres, not under them — the truck stands as it stood (≤ 5 mm, ≤ 0,2°)', o.slopeSand <= 34.5 && o.slopeSoil <= 38.5 && o.spillFull <= 0.1 && o.spilt >= 0.45 && o.dyMm <= 5 && o.dTilt <= 0.2 && o.tyreMm <= 10 && Math.min(...o.ridge) >= 2, JSON.stringify(o));
  check('truck (the realist, 2): the bits by material (sand ≤ 12 mm and 5–10 × as many, crushed stone 20–40 at 20–45 mm); full, it sits down 50–80 mm over the rear axle, the wheels where they are, empty as it was; a full one read back (a record) keeps its load; the face of the heap lumpy 5–20 mm round its shape', o.readBack >= 0.98 && o.sandMm <= 12 && o.g20Mm >= 20 && o.g20Mm <= 45 && o.sandMany >= 5 && o.sandMany <= 10.5 && o.squatRear >= 50 && o.squatRear <= 80 && o.squatFront < o.squatRear && o.squatBack <= 1 && o.wheelsMoved <= 1 && o.faceMm >= 5 && o.faceMm <= 20, JSON.stringify(o));
  check('truck: loaded by a shovel (the finger on its body) and by the excavator (black topsoil — in its record too)', o.shovel > 0.85 && Math.abs(o.shovelUnder) <= 5 && o.exc > 0.95 && o.exc < 1.05 && o.black > 0.99 && o.recBlack > 0.99, JSON.stringify(o));
  check('truck: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2j. Sounds: every sound the code asks for is in the library, every file of it is there and decodes ----
if (want("2j")) {
  const fs = await import('fs'), path = await import('path');
  const lib = await import(path.resolve('src/audio/sounds.js')), names = new Set(Object.keys(lib.SOUNDS));
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
  const asked = new Set(), missing = new Set();
  for (const f of walk('src')) { const t = fs.readFileSync(f, 'utf8'); for (const m of t.matchAll(/sfx\??\.(?:play\??\.?\(|pour\??\.?\([^,)]*,\s*|scrapeStart\??\.?\()\s*'([a-z_]+)'/g)) asked.add(m[1]); for (const m of t.matchAll(/\?\s*'([a-z_]+)'\s*:\s*'([a-z_]+)'/g)) if (/sfx/.test(t.slice(Math.max(0, m.index - 120), m.index))) { asked.add(m[1]); asked.add(m[2]); } }
  const eng = fs.readFileSync('src/audio/sfx.js', 'utf8').match(/const ENGINES = \{([^}]*)\}/)[1]; for (const m of eng.matchAll(/:\s*'([a-z_]+)'/g)) asked.add(m[1]);
  for (const n of ['tap', 'cash', 'block', 'rain', 'thunder', 'birds', 'crickets', 'wind', 'soil_pour', 'drill', 'screwdriver', 'engine']) asked.add(n);
  asked.delete('engine');
  for (const n of asked) if (!names.has(n)) missing.add(n);
  const files = Object.values(lib.SOUNDS).flatMap((S) => S.f), absent = files.filter((f) => !fs.existsSync(`assets/sounds/${f}.mp3`));
  // (the owner, 363: «звука дизеля в экскаваторе почти не слышно» — its recording was nearly all under 300 Hz, what a phone's speaker
  // does not play: the machines' engines heard there — above 300 Hz — within 3 dB of one another, none under −30 dB)
  const { spawnSync } = await import('node:child_process'), hp = (f) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-i', `assets/sounds/${f}.mp3`, '-af', 'highpass=f=300,highpass=f=300,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }); const m = String(r.stderr || '').match(/mean_volume: (-?[0-9.]+)/); return m ? +m[1] : NaN; };
  const engHp = Object.fromEntries(['loader', 'truck', 'excavator'].map((k) => [k, lib.SOUNDS[k].f.map(hp)]));
  { const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, all = Object.values(engHp).flat();
    check('the machines\' engines heard on a phone: above 300 Hz none under −30 dB, the excavator not more than 3 dB under the loader (it was 5–12 dB under)', all.every((v) => v > -30) && avg(engHp.excavator) >= avg(engHp.loader) - 3, JSON.stringify(engHp)); }
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const o = await page.evaluate(async () => {
    const s = window.__tc.sfx; s.unlock(); const L = (await import('/src/audio/sounds.js')).SOUNDS;
    const got = await Promise.all(Object.keys(L).map(async (n) => [n, (await s._load(n))?.length || 0, L[n].f.length]));
    const bad = got.filter(([, a, b]) => a !== b).map(([n, a, b]) => `${n}:${a}/${b}`);
    const src = s.play('brick'); s.loop('t', 'loader', 0.5); const looping = s.loops.has('t'); s.loop('t', 'loader', 0);
    // (a loop kept at 0 every frame — the sky's crickets by day — is stopped, not put off for ever)
    for (let i = 0; i < 90; i++) { s.loop('t', 'loader', 0); await new Promise((r) => setTimeout(r, 16)); }
    // (the status line: the whole ground counted only when it changed — not 3 times a second at rest)
    const T = window.__tc.terrain, ev = T.excavatedVolume; let calls = 0; T.excavatedVolume = function () { calls++; return ev.call(this); };
    await new Promise((r) => setTimeout(r, 3000)); T.excavatedVolume = ev;
    return { n: got.length, bad, played: !!src, looping, stopped: !s.loops.has('t'), statCalls: calls };
  });
  check('sounds: every sound asked for is in the library (no synthesised buzz left), its files there', !missing.size && !absent.length && asked.size > 50, JSON.stringify({ asked: asked.size, missing: [...missing], absent: absent.slice(0, 5) }));
  check('sounds: every file decodes in the browser; a one-shot plays, a loop runs', o.n >= 85 && !o.bad.length && o.played && o.looping && o.stopped, JSON.stringify(o));
  check('status line: the ground not counted again while nothing changes', o.statCalls <= 1, JSON.stringify({ statCalls: o.statCalls }));
  check('sounds: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2k. Catastrophes: a house of blocks; a weak quake leaves it, a strong one brings it down; every kind runs; all back as it was ----
if (want("2k")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, t = tc.terrain, M = 1 / 1000 / 10.4651, o = {};
    // a box of aerated blocks 6 × 5 m, 9 courses (2,25 m), on the ground
    const g = t.heightAt(0, 0), add = (x, y, z, ax) => tc.objects.add({ type: 'unit', kind: 'block', free: true, p: [x, y, z], s: ax ? [600 * M, 250 * M, 300 * M] : [300 * M, 250 * M, 600 * M], q: [0, 0, 0, 1] });
    for (let k = 0; k < 9; k++) { const y = g + (125 + 250 * k) * M, sh = (k % 2) * 300 * M;
      for (let a = -3000 * M + 300 * M + sh; a < 3000 * M - 299 * M; a += 600 * M) { add(a, y, -2500 * M, true); add(a, y, 2500 * M, true); }
      for (let b = -2500 * M + 450 * M + sh; b < 2500 * M - 449 * M; b += 600 * M) { add(-2850 * M, y, b, false); add(2850 * M, y, b, false); } }
    for (let i = 0; i < 6; i++) tc.simulate(0.1);
    // (free blocks are tinted like the others — a NaN tint drew them black)
    { const ic = tc.wallView.blocks.instanceColor?.array; o.tint = !!ic && Array.from(ic.slice(0, tc.wallView.blocks.count * 3)).every(Number.isFinite); }
    tc.setTool('disaster'); tc.ui.navLevel = 'chips'; tc.ui.navPath = []; tc.ui.refresh();
    o.chips = tc.ui.navNodes().list.map((c) => c.label).join('|'); o.slider = !!document.getElementById('p-cat-r');
    const D = tc.disasterTool, run = async (kind, power, secs) => { Object.assign(tc.settings, { catKind: kind, catPower: power }); const st = await D.run(); const t0 = performance.now(); for (let i = 0; i < secs * 30; i++) tc.simulate(1 / 30); const ms = (performance.now() - t0) / (secs * 30); const s = D.sim.stats(); D.reset(); return { pieces: st.pieces, share: +s.share.toFixed(2), ms: Math.round(ms) }; };
    o.weak = await run('quake', 1, 18);
    o.strong = await run('quake', 10, 18);
    // (the ruins at rest cost nothing: after the show the physics is no longer stepped; while it goes, it is drawn)
    { Object.assign(tc.settings, { catKind: 'quake', catPower: 10 }); await D.run(); o.live = tc.moving(); while (!D.sim.done) tc.simulate(1 / 30); for (let i = 0; i < 40; i++) tc.simulate(1 / 30);
      let t0 = performance.now(); for (let i = 0; i < 60; i++) tc.simulate(1 / 30); const ms = (performance.now() - t0) / 60; o.restFlag = D.sim.resting; D.reset(); tc.simulate(0.1);
      t0 = performance.now(); for (let i = 0; i < 60; i++) tc.simulate(1 / 30); const base = (performance.now() - t0) / 60;
      o.rest = { resting: o.restFlag, ms: +ms.toFixed(2), base: +base.toFixed(2) }; }
    o.back = tc.wallView.blocks.visible && !tc.scene.getObjectByName('disaster') && !tc.wallView.frozen;
    o.kinds = {};
    for (const k of ['hurricane', 'tornado', 'tsunami', 'flood', 'fire', 'meteor']) o.kinds[k] = (await run(k, 10, 14)).share;
    // a mistake: a wall 4,2 m with an opening 1,5 m, a lintel 2,0 m over it (cast without bars), 4 courses on it
    { const mm = (v) => v * M, z0 = mm(5500), add = (x, y, w, lintel = false) => tc.objects.add({ type: 'unit', kind: 'block', free: true, ...(lintel ? { lintel: true } : {}), p: [mm(x), y, z0], s: [mm(w), mm(lintel ? 250 : 240), mm(300)], q: [0, 0, 0, 1] });
      tc.journal.act('wall-m', {}, tc.clock, () => {
        for (let r = 0; r < 12; r++) { const y = g + (125 + 250 * r) * M; if (r === 7) { add(0, y, 2000, true); for (const x of [-1800, 1800]) add(x, y, 590); continue; }
          for (let x = -1800 + (r % 2) * 300; x <= 1800; x += 600) { if (r < 7 && Math.abs(x) < 900) continue; if (Math.abs(x) <= 2100) add(Math.max(-1800, Math.min(1800, x)), y, 590); } }
        // (a window in the opening, up under the lintel: it takes the load when the lintel gives)
        tc.objects.add({ type: 'window', key: 'pvc2', w: 1400, h: 1380, t: 300, x: 0, y: g + mm(360), z: z0, yaw: 0 }); });
      for (let i = 0; i < 4; i++) tc.simulate(0.1);
      Object.assign(tc.settings, { catKind: 'lintel', misYears: 10, mXray: true }); tc.ui.refresh();
      o.misChip = tc.ui.navNodes().list.map((c) => c.label).join('|').includes('Перемычка без арматуры') && !!document.getElementById('p-cat-r');
      const st = await D.run(), X = D.mis, red = () => { const c = X.units.filter((u) => u.inA && u.col); return c.length ? Math.max(...c.map((u) => u.col[2] - u.im.instanceColor.getZ(u.i))) : 0; };   // (red-yellow: the blue gone)
      for (let i = 0; i < 30 * 3 * X.secPerYear; i++) tc.simulate(1 / 30);
      o.mis = { ok: st.ok, arch: st.arch, xray: +red().toFixed(2), early: +X.stats().sag.toFixed(3) };
      for (let i = 0; i < 30 * 9 * X.secPerYear; i++) tc.simulate(1 / 30);
      const f = X.stats(); Object.assign(o.mis, { sag: +f.sag.toFixed(3), cracks: f.cracks, chips: f.chips, fell: f.fell, jam: f.jam, done: f.done, glass: f.glass, bill: !!document.querySelector('.mistake-hud .m-bill')?.textContent,
        // (the realist's checks on the cracks: not a straight cut — a bolt of lightning; through the blocks mostly)
        rough: Math.min(...f.paths.filter((q) => q.kind === 'arch').map((q) => +(q.L / q.chord).toFixed(3))), roughMax: Math.max(...f.paths.filter((q) => q.kind === 'arch').map((q) => +(q.L / q.chord).toFixed(3))), joint: Math.max(...f.paths.filter((q) => q.kind === 'arch').map((q) => +(q.joint / q.L).toFixed(2))),
        // (the two arch cracks meet at the crown; the halves touch at their top)
        meet: +(Math.hypot(X.paths[1].p.at(-1)[0] - X.paths[2].p.at(-1)[0], X.paths[1].p.at(-1)[1] - X.paths[2].p.at(-1)[1]) / M).toFixed(0) });
      D.reset(); const lm = new tc.camera.matrix.constructor(); tc.wallView.lintels.getMatrixAt(0, lm);
      o.mis.back = !tc.wallView.frozen && !document.querySelector('.mistake-hud') && Math.abs(lm.determinant()) > 1e-15; }
    return o;
  });
  check('catastrophes: 8 kinds, the power slider, run and back as it was; free blocks tinted (not black)', o.chips.split('|').length === 11 && o.slider && o.back && o.tint, JSON.stringify(o));
  check('catastrophes: drawn while one goes on; the ruins at rest cost nothing (no physics stepped after the end)', o.live && o.rest.resting && o.rest.ms < o.rest.base + 1.5, JSON.stringify([o.live, o.rest]));
  check('catastrophes: a M 4 quake leaves the house standing, a M 9 one brings it down', o.weak.pieces > 250 && o.weak.share < 0.05 && o.strong.share > 0.4, JSON.stringify([o.weak, o.strong]));
  check('catastrophes: the tornado, the tsunami and the meteor at full power break the house', o.kinds.tornado > 0.1 && o.kinds.tsunami > 0.1 && o.kinds.meteor > 0.1, JSON.stringify(o.kinds));
  check('mistakes: a lintel without bars — the x-ray reddens, it breaks in weeks and creeps (to ≈24 mm over a window), three hinges, the arch of collapse cracks meet at the crown, nearly straight and ragged in the small, the sash jams then the glass cracks, the blocks stay in (chips fall), the bill; back as it was', o.misChip && o.mis?.ok && o.mis.arch >= 4 && o.mis.xray > 0.2 && o.mis.early > 0.012 && o.mis.sag > 0.018 && o.mis.sag <= 0.027 && o.mis.cracks >= 3 && o.mis.rough >= 1.02 && o.mis.roughMax <= 1.2 && o.mis.joint < 0.2 && o.mis.meet < 60 && o.mis.jam && o.mis.glass && o.mis.fell === 0 && o.mis.chips >= 1 && o.mis.done && o.mis.bill && o.mis.back, JSON.stringify(o.mis));
  check('catastrophes: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2k'. «Обрушение опоры»: a house on its glass lift shaft — the posts bow, the panes crack and whiten, the
// house sinks and leans, then falls as one body (≈ g), strikes and breaks into pieces; the slabs fall too (not
// lost); a fascia does not hold it up; all back as it was ----
if (want("2k'")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, wt = tc.wallTool, o = {}, MM = (v) => v / 1000 / 10.4651, M = 1 / 1000 / 10.4651;
    const SL = await import('/src/tools/slab.js'), LF = await import('/src/world/lift.js'), RL = await import('/src/world/railing.js'), CL = await import('/src/world/collapse.js'), THREE = await import('three');
    const T = tc.terrain; for (let i = 0; i < T.conc.length; i++) { const x = T.toWorldX(i % T.nx), z = T.toWorldZ(Math.floor(i / T.nx)); if (Math.abs(x) < MM(1500) && Math.abs(z) < MM(1500)) T.conc[i] = MM(250); }
    const g = T.heightAt(0, 0);
    const lf = tc.objects.add(LF.planLift(tc, new V(0, g, 0), MM(6500), new V(1, 0, 3)).rec);
    const sl = tc.objects.add(SL.findPileSlab(tc, new V(0, lf.top, 0), (v) => wt._screen(v), null, undefined, 3500).rec), s2 = tc.objects.get(sl.id);
    tc.objects.update(sl.id, { lv: s2.lv.map(() => Math.round(s2.H / MM(1))), fill: 1, castT: tc.clock - 1e6, pourT: tc.clock - 1e6, wetT: tc.clock - 1e6, stripped: true });
    tc.simulate(0.1);
    const s3 = tc.objects.get(sl.id), ytop = s3.top + s3.H;
    for (const run of RL.slabRuns(s3)) { const F = RL.findRail(tc, new V((run.a[0] + run.b[0]) / 2, run.y, (run.a[1] + run.b[1]) / 2), 'ral7016'); if (F && !F.why) tc.objects.add(F.rec); }
    const add = (x, y, z, ax) => tc.objects.add({ type: 'unit', kind: 'block', free: true, p: [x, y, z], s: ax ? [600 * M, 250 * M, 300 * M] : [300 * M, 250 * M, 600 * M], q: [0, 0, 0, 1] });
    for (let k = 0; k < 6; k++) { const y = ytop + (125 + 250 * k) * M, sh = (k % 2) * 300 * M;
      for (let a = -3500 * M + 300 * M + sh; a < 3500 * M - 299 * M; a += 600 * M) { add(a, y, -3000 * M, true); add(a, y, 3000 * M, true); }
      for (let b = -3000 * M + 450 * M + sh; b < 3000 * M - 449 * M; b += 600 * M) { add(-3350 * M, y, b, false); add(3350 * M, y, b, false); } }
    for (let i = 0; i < 6; i++) tc.simulate(0.1);
    tc.setTool('disaster'); Object.assign(tc.settings, { catKind: 'shaft', catPower: 5 });
    o.chip = tc.ui.chips().some((c) => /Обрушение опоры/.test(c.label));
    tc.objects.add(SL.slabCage(tc.objects.get(sl.id))); tc.simulate(0.05);
    // (a green roof on it: torn with the slab's pieces, not falling whole)
    { const b = tc.objects.get(sl.id), green = []; for (let j = 6; j < b.nj - 6; j++) for (let i = 6; i < b.ni - 6; i++) green.push(j * b.ni + i); tc.objects.add({ type: 'roof', slab: sl.id, stage: 4, look: 'grey', green }); tc.simulate(0.1); }   // (its bars: they go with its pieces, not left hanging)
    const sc0 = tc.wallView._liftG.get(lf.id).children.map((ch) => [ch.scale.y, ch.position.y]);
    const tr0 = performance.now(); await tc.disasterTool.run(); o.runMs = Math.round(performance.now() - tr0);
    const D = tc.disasterTool.sim, C = D.collapse, ST = CL.SHAFT_T;
    o.barsHidden = !tc.rebarView.group.visible;
    o.roofTorn = { roofPanels: C.panels.filter((p) => p.sort === 'roof').length, hidden: tc.wallView.roofs.children.length > 0 && tc.wallView.roofs.children.every((ch) => !ch.visible), onPieces: C.panels.filter((p) => p.sort === 'slab' && p.o.children.length >= 2).length };
    // (the cast concrete is not hidden as a whole — only the slabs shown in pieces leave it; hiding it all left a slab's bars alone)
    { const wv = tc.wallView, ix = wv.fill.geometry.index.array, own = wv.owner.fill, cut = new Set(C.panels.filter((p) => p.sort === 'slab').map((p) => p.o.userData.slab));
      o.fill = { shown: wv.fill.visible, tris: ix.length / 3, want: own.filter((id) => !cut.has(id)).length, total: own.length, cut: cut.size }; }
    o.carried = C && [C.chunks.length, C.panels.filter((p) => p.sort === 'slab').length, C.panels.filter((p) => p.sort === 'skin').length];
    const run = (t1) => { while (D.t < t1) tc.simulate(1 / 30); };
    const y0 = C.body.translation().y;
    run(ST.white - 0.1); o.cracked = C.panes.filter((p) => p.crack.alphaTest < 0.9).length; o.panes = C.panes.length; o.bowSink = +((y0 - C.body.translation().y) * 1000).toFixed(1); o.lean = +(C.tilt * 180 / Math.PI).toFixed(2);
    run(ST.fail - 0.05); o.white = C.panes.filter((p) => p.whited).length;
    // (from the failure: the house's fall — its drop by ~0.6 s after it is free, against a free fall's ½gt²)
    run(ST.fail + 0.1); const yA = C.body?.translation().y, tA = D.t; run(ST.fail + 0.35); o.headGap = C.struck ? 0 : Math.round(C._shortLast >= C.Hpost - 351 ? 0 : Math.abs(C._shortLast - C._shortTo)); run(ST.fail + 0.6); const yB = C.body ? C.body.translation().y : null, tB = D.t;
    o.fall = yA != null && yB != null ? { drop: +(yA - yB).toFixed(2), free: +(0.5 * 9.81 * ((tB - ST.fail) ** 2 - (tA - ST.fail) ** 2)).toFixed(2) } : null;
    run(ST.fail + 4); o.struck = C.struck; o.free = C.chunks.filter((c) => c.free).length; o.slabMaxY = +Math.max(...C.panels.filter((p) => p.sort === 'slab').map((p) => p.body.translation().y - g * 10.4651)).toFixed(2); o.slabsDown = o.slabMaxY < 3;
    o.maxUp = Math.max(...C.chunks.map((c) => c.body.linvel().y));
    // (not a Lego set: the slab's pieces all different, the wall's chunks of every size; a corner first; nothing on edge)
    { const areas = C.panels.filter((p) => p.sort === 'slab').map((p) => { const b = new THREE.Box3().setFromObject(p.o); return Math.round((b.max.x - b.min.x) * (b.max.z - b.min.z) * 1e5); });
      o.slabDistinct = new Set(areas).size / areas.length; const sz = C.chunks.map((c) => c.vol); o.chunkSizes = [+Math.min(...sz).toFixed(2), +Math.max(...sz).toFixed(1), sz.length];
      o.strikeAngle = +C.strikeAngle.toFixed(1);
      o.slabTilt = Math.max(...C.panels.filter((p) => p.sort === 'slab').map((p) => { const r = p.body.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q); return Math.acos(Math.min(1, Math.abs(up.y))) * 180 / Math.PI; }));
      o.tilts = C.panels.filter((p) => p.sort === 'slab').map((p) => { const r = p.body.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), b = new THREE.Box3().setFromObject(p.o); return [Math.round(Math.acos(Math.min(1, Math.abs(up.y))) * 57.3), +((b.max.x - b.min.x) * (b.max.z - b.min.z) * 100).toFixed(1)]; }).filter((t) => t[0] > 30);
      o.overTop = C.chunks.some((c) => c.body.translation().y > C.top0 * 10.4651 + 0.3); }
    // (the crushed shaft's own parts — the sheave, the ram, the ropes — come down with it, none left hanging in the air)
    { const L = [...tc.wallView._liftG.get(lf.id).children].filter((ch) => ch.visible && ch.userData.y0 != null && ch.userData.y0 > 0.01);
      o.liftParts = L.length; o.hanging = L.filter((ch) => ch.scale.y < 0.99 * (ch.userData.sy0 ?? 1) && ch.position.y > ch.userData.y0 * 0.99).length; }
    tc.disasterTool.stop?.(); D.stop(); tc.simulate(0.1);
    o.barsBack = tc.rebarView.group.visible;
    o.back = !tc.scene.getObjectByName('disaster') && !tc.wallView.frozen && tc.wallView._liftG.get(lf.id).children.every((ch, i) => ch.visible && ch.scale.y === sc0[i][0] && ch.position.y === sc0[i][1]);
    return o;
  });
  check('support collapse: the chip; the house carried whole (its chunks, the slab in pieces, the fascias)', o.chip && o.carried?.[0] > 40 && o.carried[1] >= 18 && o.carried[2] === 4, JSON.stringify(o));
  check('support collapse: the posts bow first — the house sinks a few mm and leans ≤ 3°; the panes crack bottom-up, then whiten', o.bowSink > 0.2 && o.bowSink < 60 && o.lean > 0 && o.lean <= 3 && o.cracked > 0 && o.white === o.panes, JSON.stringify(o));
  check('support collapse: the house falls as a body would (its drop ≥ 60 % of a free fall\'s), strikes, breaks; the slabs come down; nothing bounces up', o.fall && o.fall.drop > 0.6 * o.fall.free && o.struck && o.free > 0 && o.slabsDown && o.maxUp < 1.5, JSON.stringify(o));
  check('support collapse: not a Lego set — the slab in pieces all different, the walls split through their blocks — hundreds of pieces from a tenth of a block to many; a corner first (≥ 8°); no slab piece on edge (≤ 40° — lying on the heap), nothing over the walls', o.slabDistinct > 0.9 && o.chunkSizes[0] < 0.3 && o.chunkSizes[1] > 4 && o.chunkSizes[2] >= 150 && o.strikeAngle >= 8 && o.slabTilt <= 40 && !o.overTop, JSON.stringify(o));
  check('support collapse: the falling house stays on the shaft\'s head (≤ 20 mm) — not in the air over it', o.headGap <= 20, JSON.stringify({ headGap: o.headGap }));
  check('support collapse: the green roof torn with the slab (on its pieces), not one whole sheet', o.roofTorn.roofPanels === 0 && o.roofTorn.hidden && o.roofTorn.onPieces >= 10, JSON.stringify(o.roofTorn));
  check('support collapse: nothing left hanging in the air — the shaft\'s parts come down as it is crushed', o.liftParts > 0 && o.hanging === 0, JSON.stringify(o));
  check('catastrophe: the cast concrete stays shown — only the slabs in pieces leave it (their bars with them, back after)', o.barsHidden && o.barsBack && o.fill.shown && o.fill.tris === o.fill.want && o.fill.cut === 1 && o.fill.total > 0, JSON.stringify(o.fill));
  check('support collapse: all back as it was; no console errors', o.back && errors.length === 0, errors.slice(0, 3).join(' | ') + JSON.stringify(o));
  await browser.close();
}

// ---- 2l. The film director's grammar (director.js): the beat's three angles, the longest shot, hard cuts within a stage, the hand-held sway ----
if (want("2l")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, { Director } = await import('./src/film/director.js'), THREE = await import('three'), o = {};
    const P = new THREE.Vector3(0, tc.terrain.heightAt(0, 0), 0);
    let busyUntil = 0; const busy0 = tc.busy; tc.busy = () => d.t < busyUntil;
    function* script(d) {
      d.bar(3);
      d.cut({ target: P, yaw: 0, pitch: 0.5, dist: 1 }, { fx: 'flash' }); d.title('ONE', '', 1);
      o.fx0 = d.fx.filter((e) => e.kind === 'flash').length;
      yield d.sec(0.5);
      d.cut({ target: P, yaw: 1, pitch: 0.5, dist: 1 }, { fx: 'whip' });   // (the same stage: a hard cut)
      o.fxIn = d.fx.filter((e) => e.kind === 'whip').length;
      yield d.sec(7);                                                          // (held too long: cut by itself)
      busyUntil = d.t + 5;
      yield* d.beat(P, 'detail', { yaw: 0.3 });
      d.kick('7 DAYS LATER'); d.cut({ target: P, yaw: 2, pitch: 0.6, dist: 1 }, { fx: 'flash' });
      o.fxJump = d.fx.some((e) => e.kind === 'flash' && e.t0 === d.t);
      yield d.sec(0.4);
    }
    const d = new Director(tc, script, true);
    let maxYaw = 0;
    for (let i = 0; i < 30 * 25 && !d.done; i++) { d.update(1 / 30); if (d.shot && !d.shot.f && !d.fx.length) { const dy = tc.rig.state().yaw - d._eval(d.shot).yaw; maxYaw = Math.max(maxYaw, Math.abs(Math.atan2(Math.sin(dy), Math.cos(dy)))); } }
    tc.busy = busy0;
    o.done = d.done; o.log = d.log.map((s) => [s.kind, +s.t0.toFixed(1), s.pitch == null ? null : +s.pitch.toFixed(2), s.auto ? 1 : 0]);
    // (the shots: none held longer than the cap; the beat: above, low, above)
    o.longest = Math.max(...d.log.map((s, i) => (d.log[i + 1]?.t0 ?? d.t) - s.t0));
    const b = d.log.filter((s) => s.kind === 'follow').map((s) => s.pitch);
    o.beat = b.length >= 3 && b[0] > 1.2 && b[1] < 0.5 && b.at(-1) > 1.2;
    o.sway = +maxYaw.toFixed(4);
    d.el.remove(); document.body.classList.remove('filming');
    return o;
  });
  check('film director: the beat is setup from above → action low → payoff from above; no shot over 6 s', o.done && o.beat && o.longest <= 6.05 && o.log.some((s) => s[3]), JSON.stringify(o));
  check('film director: within a stage a hard cut (no transition), over a jump in time one; the hand-held sway is small', o.fx0 === 1 && o.fxIn === 0 && o.fxJump && o.sway > 0.0005 && o.sway < 0.02, JSON.stringify({ fx0: o.fx0, fxIn: o.fxIn, fxJump: o.fxJump, sway: o.sway }));
  check('film director: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2rs. A film's sound when it is shot (the owner, 2026-12-09: «пытаюсь включить запись ролика, игра постоянно перезапускается» —
// the shooting decoded every sound of the game, ~90 MB, on top of a live context that had done the same): only the film's own sounds
// loaded; a sound asked for that is not loaded comes then, at the moment it was asked for; the live context closed ----
if (want("2rs")) {
  const { browser, page, errors } = await open(pw.chromium, '');
  const o = await page.evaluate(async () => {
    const s = window.__tc.sfx; s.unlock(); const live = s.ctx;
    let t = 0; await s.offline(3, () => t, 48000, ['tap']);
    const first = s.buf.size;
    t = 1; s.play('thud', { vol: 1 }); const w = s.settle?.(); if (w) await w;
    t = 2; const buf = await s.ctx.startRendering(), d = buf.getChannelData(0), at = (a, b) => { let m = 0; for (let i = Math.round(a * 48000); i < Math.round(b * 48000); i++) m = Math.max(m, Math.abs(d[i])); return m; };
    const r = { first, after: s.buf.size, before1: +at(0, 0.98).toFixed(4), at1: +at(0.99, 1.6).toFixed(3), liveClosed: live.state === 'closed' };
    s.offlineDone?.(); r.freed = s.buf.size; return r;
  });
  check('film sound shot: only the film\'s sounds decoded (not the whole catalogue — the day loops may come along); one asked for later loads then and sounds at the moment asked (not before); the live context closed; let go at the end', o.first < 8 && o.after === o.first + 1 && o.before1 < 1e-3 && o.at1 > 0.02 && o.liveClosed && o.freed === 0, JSON.stringify(o));
  check('film sound shot: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2ex. The excavator film's bucket and truck (the owner, 2026-12-09: «отрегулируй как ковш заходит в землю … песок в кузове пиксельно …
// пыль, грузовик приседает и встаёт обратно, звуки сразу и постепенно»; the realist's numbers): the bucket touches at 25–40°, its heel up;
// tipped into the body — no small crumbs, 5–15 clods, over the sides ≤ 2 %; the springs dip ~2× the new static sag and settle in 1,5 s,
// let out slowly no bounce; the blow's sound when it lands (steel first, then sand), the slow one a stream ----
if (want("2ex")) {
  const { browser, page, errors } = await open(pw.chromium, '&film=exc&offline=1', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.waitForFunction(() => window.__tc?.film, null, { timeout: 600000 });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, f = tc.film, mt = tc.machineTool, E = mt.exc, TR = mt.truck, T = tc.terrain, MS = 10.4651, mm = (v) => Math.round(v * MS * 1000), P = tc.particles;
    const ph = () => mt._ad?.ph; let dep0 = null, heave = 0, spilled = 0; const touch = {}, spr = [], lands = [], per = {};
    // (by tipping — the machine's own count: the film runs parts of its cycles unseen, a phase may pass between two of these steps)
    const cur = () => (per[mt._spillId] ||= { small: 0, clods: 0, fast: null });
    const inBody = (p) => { const q = TR.root.worldToLocal(p.clone()), b = TR.bodyBox; return q.x > b.min.x && q.x < b.max.x && q.z > b.min.z && q.z < b.max.z && q.y > b.min.y; };
    const e0 = P.emit.bind(P); P.emit = (pos, vel, vol, size, ...a) => { if (mt._excRun && inBody(pos)) { if (size * MS < 0.03) cur().small++; else cur().clods++; } return e0(pos, vel, vol, size, ...a); };
    const ts = TR.takeSpills.bind(TR); TR.takeSpills = () => { const r = ts(); for (const q of r) spilled += q.v / TR.cap; return r; };
    const ol = TR.onLand; TR.onLand = (e) => { lands.push([tc.clock, e.src?.id, e.src?.fast]); if (e.src?.id != null) { const q = (per[e.src.id] ||= { small: 0, clods: 0, fast: null }); if (q.fast == null) q.fast = e.src.fast; } ol(e); };
    let n = 0, armed = true, lastId = 0;
    for (; !f.done && n < 2400; n++) {
      tc.filmStep(1 / 30, f.t, false);
      const p = ph(), tt = E.teethWorld(), d = T.heightAt(tt.x, tt.z) - tt.y; heave = Math.max(heave, E.heave || 0);
      // (the touch: the teeth's first going in after the bucket was set — 'reach' — each cycle; going in again later in a stroke is not it)
      if (p === 'reach' || p === 'back' || (mt._spillId || 0) !== lastId) { armed = armed || p !== 'drag'; lastId = mt._spillId || 0; }   // (the film runs some phases unseen: a new cycle known by its tipping too)
      if (armed && (p === 'lower' || p === 'drag') && dep0 != null && dep0 <= 0 && d > 0) { armed = false; const b = E.bottomWorld(); touch[n] = { ang: +(b.ang * 180 / Math.PI).toFixed(1), heel: mm(b.h.y - T.heightAt(b.h.x, b.h.z)) }; }
      dep0 = (p === 'lower' || p === 'drag') ? d : null;
      if (TR._spr) spr.push([tc.clock, TR._spr.r * MS * 1000, 0.06 * Math.min(1.25, TR.load - (TR.air || 0)) * 1000]);
    }
    // the springs round each tipping's first landing (seen on frames this loop stepped)
    const firsts = {}; for (const l of lands) if (l[1] != null && firsts[l[1]] == null) firsts[l[1]] = { t: l[0], fast: l[2] !== false };
    const springs = Object.values(firsts).map(({ t, fast }) => { const pre = spr.filter((r) => r[0] < t), seg = spr.filter((r) => r[0] >= t && r[0] <= t + 3); if (!pre.length || seg.length < 30) return null;
      const base = pre.at(-1)[1], inc = seg.at(-1)[2] - pre.at(-1)[2], pk = Math.max(...seg.map((r) => r[1])), later = seg.filter((r) => r[0] >= t + 1.5);
      return { fast, inc: +inc.toFixed(1), ratio: +((pk - base) / Math.max(1, inc)).toFixed(2), over: +Math.max(...seg.map((r) => r[1] - r[2])).toFixed(1), settled: later.length ? +Math.max(...later.map((r) => Math.abs(r[1] - r[2]))).toFixed(1) : null }; }).filter(Boolean);
    return { touch: Object.values(touch), heave: +heave.toFixed(3), per: Object.values(per), spilled: +spilled.toFixed(4), load: +TR.load.toFixed(3), springs, kinds: (mt.landLog || []).map((q) => q.kind), done: f.done };
  });
  const J = (v) => JSON.stringify(v);
  check('excavator film: the bucket goes in at its angle of attack — the bottom by the teeth 25–40° to the ground at the touch, the heel ≥ 120 mm up; the machine\'s front never lifted (sand)', o.touch.length >= 1 && o.touch.every((q) => q.ang >= 25 && q.ang <= 40 && q.heel >= 120) && o.heave < 0.02, J({ touch: o.touch, heave: o.heave }));
  check('excavator film: tipped into the body — no small crumbs (≤ 2 strays; ~60 a frame read as pixels), 5–15 clods a bucketful tipped at once; over the sides ≤ 2 % of a body in all; the body ≥ 70 % full', o.per.filter((q) => q.fast != null).length >= 5 && o.per.every((q) => q.small <= 2 && (q.fast !== true || (q.clods >= 5 && q.clods <= 15))) && o.spilled <= 0.02 && o.load >= 0.7, J({ per: o.per, spilled: o.spilled, load: o.load }));
  const fastS = o.springs.filter((q) => q.fast && q.inc >= 5), slowS = o.springs.filter((q) => !q.fast);
  // (the first bucketful falls the farthest — onto the bare floor: there the dip is ~2× the sag; onto a heap the fall is shorter, the blow smaller)
  check('excavator film: the truck\'s springs — the first bucketful (on the floor) dips the rear 1,5–2,5× its new static sag, each one at once still (≤ 1 mm) 1,5 s on and never less than its sag; let out slowly, no bounce (≤ 2 mm past the sag)', fastS.length >= 1 && fastS[0].ratio >= 1.5 && fastS[0].ratio <= 2.5 && fastS.every((q) => q.ratio >= 1 && (q.settled ?? 0) <= 1) && slowS.every((q) => q.over <= 2), J(o.springs));
  check('excavator film: the landing\'s sound — one per bucketful (5): the first on the bare steel, later ones on sand, the slow one a stream', o.kinds.length === 5 && o.kinds[0] === 'steel' && o.kinds.includes('sand') && o.kinds.filter((k) => k === 'pour').length === 1, J(o.kinds));
  check('excavator film: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2st. Stairs (the owner, 2026-12-09: «лестницу — отдельной вкладкой во вкладке стены: заливка или готовые; у бетонной — размеры,
// опалубка, каркас; у готовой — несколько готовых 3D-моделей»; the foreman's order and numbers): a slab with a stair well over the
// pavilion's floor — a touch in the well: the flight stands under it along its long side, the top riser at the well's edge, on the floor;
// 2h + b in 600–640; formwork → cage → the hose's channel fills it bottom up by volume → struck once it has the strength; a ready model
// fitted to the storey ----
// 2fw — the owner's screenshot 2026-12-12 (his project, tests/fixtures/owner-slab.json.gz): a slab «Прямоугольником» 250 over block walls, one
// side open — three rows of props by its free edge (a 300 mm stub of a secondary by a wall's end made two primaries down all 7 m), a cleat
// 7 m long across the edge (scaled on the wrong axis), the plywood past the edge on nothing, its boards off the walls' faces (the realist, 2 rounds)
if (want("2fw")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-slab.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 8; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, SL = await import('/src/tools/slab.js'), B = await import('/src/tools/belt.js'), FB = await import('/src/tools/freeBrick.js'), S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, THREE = await import('three');
    const b = tc.objects.all('belt').find((q) => q.kind === 'slab'), ub = FB.unitBoxes(tc).filter((q) => q.u.kind !== 'prop' && Math.abs(q.top - b.top) < 60 * S);
    const f = SL.slabForm(b, (x, z) => tc.terrain.heightAt(x, z), null, ub), mm = (v) => Math.round(v / S);
    const ps = [...new Set(f.prim.filter((q) => q[0] === q[2]).map((q) => mm(q[0])))].sort((p, q) => p - q), gaps = ps.slice(1).map((v, k) => v - ps[k]);
    // (every piece of a secondary on two primaries; none in the masonry (its box, 80 wide))
    const B2 = ub.map((q) => { const a = B.toFrame(b, q.x - q.ux * q.hl + q.uz * q.hw, q.z - q.uz * q.hl - q.ux * q.hw), c2 = B.toFrame(b, q.x + q.ux * q.hl - q.uz * q.hw, q.z + q.uz * q.hl + q.ux * q.hw); return [Math.min(a[0], c2[0]), Math.min(a[1], c2[1]), Math.max(a[0], c2[0]), Math.max(a[1], c2[1])]; });
    let secOne = 0, secIn = 0, secAt = null;
    for (const [a, t, e] of f.sec) { const n = f.prim.filter((p2) => p2[0] === p2[2] && p2[0] > Math.min(a, e) + 20 * S && p2[0] < Math.max(a, e) - 20 * S && t >= Math.min(p2[1], p2[3]) - 1e-9 && t <= Math.max(p2[1], p2[3]) + 1e-9).length; if (n < 2) secOne++;
      { const hit = B2.find((q) => t + 40 * S > q[1] + 5 * S && t - 40 * S < q[3] - 5 * S && Math.max(a, e) > q[0] + 5 * S && Math.min(a, e) < q[2] - 5 * S); if (hit) { secIn++; (secAt ||= []).push([a, t, e].map(mm).concat(hit.map(mm))); } } }
    // (the plywood past the edge: its ends on the walls' ends; the corner's square)
    const lips = f.deck.filter((r) => r[3] > b.nj * b.c + 1e-6 || r[2] > b.ni * b.c + 1e-6).map((r) => r.map(mm));
    // (the cleats on the deck — the wood of the walls' view: none longer than the slab's side)
    const wv = tc.wallView, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), Sc = new THREE.Vector3(); let longWood = 0;
    for (let k = 0; k < wv.wood.count; k++) { wv.wood.getMatrixAt(k, M); M.decompose(P, Q, Sc); if (Math.max(Sc.x, Sc.z) > 7200 * S && P.y > b.top - 100 * S) longWood++; }
    const bd = B.boardsOf(b).map((q) => q.slice(0, 4).map(mm));
    return { ps, gaps, props: f.props.length, secOne, secIn, secAt: secAt && secAt.slice(0, 6), lips, longWood, clip: b.clip.map(mm), boards: bd };
  });
  check('the owner\'s slab: one line of props by the free edge (150 in), no two lines of primaries within 600, ≤ 1,5 m apart; ≤ 30 props', o.ps.includes(4050) && o.gaps.every((g) => g >= 600 && g <= 1500) && o.props <= 30, JSON.stringify(o));
  check('…every piece of a secondary on two primaries, none in the masonry', o.secOne === 0 && o.secIn === 0, JSON.stringify(o));
  check('…the plywood past the free edges from the walls\' ends (± 5 mm: 2712, 903) and the corner\'s square; the cleat no longer than the edge', o.lips.some((r) => Math.abs(r[0] - 2712) <= 5) && o.lips.some((r) => Math.abs(r[1] - 903) <= 5) && o.lips.some((r) => r[0] >= 4200 && r[1] >= 7000) && o.longWood === 0, JSON.stringify(o));
  check('…its edge boards on the masonry\'s faces (the clip: 4218, 6933), not on the 100 mm cells', o.boards.every((q) => [q[0], q[2]].every((v) => v === 0 || v === o.clip[2]) && [q[1], q[3]].every((v) => v === 0 || v === o.clip[3])), JSON.stringify(o.boards));
  check('the owner\'s slab: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2wm — the walls' menu (the owner, 2026-12-12: «где поле для лестницы? … вынеси кнопку каркас из перемычек во вкладку стены»): the well in
// the slab is the first thing of «Лестница» (the opening mode had no button since 259); «Каркас» a tab of the walls, not of the lintels
if (want("2wm")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc; tc.setTool('wall'); const top = tc.ui.chips(), lab = (L) => (L || []).map((q) => q.label);
    const st = top.find((q) => q.id === 'stair'), li = top.find((q) => q.id === 'lintel'), well = st?.kids?.[0];
    well?.fn?.(); const mode = tc.wallTool.mode, kind = tc.settings.wallKind, hint = document.querySelector('#hint')?.textContent || '';
    const back = st?.kids?.[1]?.kids?.[0]; back?.fn?.();
    return { top: lab(top), stair: lab(st?.kids), lintel: lab(li?.kids), mode, kind, modeAfter: tc.wallTool.mode, hint: hint.slice(0, 60) };
  });
  check('walls: «Лестница» begins with «Проём в перекрытии» — the walls\' opening mode on the slab\'s plywood, the stair kind; a stair chip after it — back to laying', o.stair[0] === 'Проём в перекрытии' && o.mode === 'opening' && o.kind === 'stair' && o.modeAfter === 'lay', JSON.stringify(o));
  check('walls: «Каркас» a tab of the walls, not in «Перемычки»', o.top.includes('Каркас') && !o.lintel.includes('Каркас'), JSON.stringify(o));
  check('walls menu: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2br — the owner's project 2026-12-12 (tests/fixtures/owner-bricks.json.gz): a closer at the end of a facing row 22 mm off the wall behind
// it had no collar joint (the three bricks 12–18 mm off had); a block butted to the wall under the cast slab went red — the slab's last
// 100 mm cell 82 mm past the wall's face counted as concrete in the block's way
if (want("2br")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-bricks.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 6; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, FB = await import('/src/tools/freeBrick.js'), K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, MM = (v) => v * K, O = tc.objects, THREE = await import('three');
    const js = FB.mortarOf(O.all('unit')).filter((j) => Math.abs(j.x / K + 3276) < 30 && j.y / K < 1350 && j.y / K > 1200).map((j) => [Math.round(j.z / K), Math.round(j.l / K), Math.round(j.w / K)]);
    // (the block: by the extension's side wall, its top course, against the house's back wall under the slab)
    const tops = O.all('unit').map(FB.boxOf).filter((b) => Math.abs(b.x / K - 705) < 60 && Math.abs(b.z / K + 5586) < 120);
    const top = Math.max(...tops.map((b) => b.top)), r = FB.placeUnit(tc, 'block', new THREE.Vector3(MM(705), top, MM(-5586)), null, null, false);
    const slabTop = FB.beltTopAt(tc, MM(712), MM(-5320)), inSlab = FB.beltTopAt(tc, MM(712), MM(-5200));
    // (bricks under the cast slab — a roof over them — and against the walls inside and out: the owner, 2026-12-12 «кладку и под уже готовой
    // крышей, и вплотную к стене и снаружи и внутри со всех сторон» — on the floor (they went onto the slab, 3 m up), set one joint off the wall)
    const put = (x, z, turn) => { const g = tc.terrain.heightAt(MM(x), MM(z)), q = FB.placeUnit(tc, 'brick', new THREE.Vector3(MM(x), g, MM(z)), null, null, turn); return q && { ok: q.ok, y: Math.round(q.p.y / K), x: Math.round(q.p.x / K), z: Math.round(q.p.z / K), g: Math.round(g / K) }; };
    const lay = { inFront: put(-1000, 1280, false), inBack: put(-1000, -4950, false), inSide: put(600, -1000, false), outFacing: put(-3346, 1181, true) };
    return { lay, joints: js, closer: js.some((q) => Math.abs(q[0] - 1636) < 70), block: r && { ok: r.ok, how: r.how, p: [Math.round(r.p.x / K), Math.round(r.p.y / K), Math.round(r.p.z / K)] }, top: Math.round(top / K), pastFace: slabTop > -1e9, under: Math.round(inSlab / K) };
  });
  check('bricks: the closer at the facing row\'s end has its collar joint to the wall (22 mm), as the three bricks', o.closer, JSON.stringify(o));
  check('a block on the top course butted to the wall under the slab — green; the slab\'s edge at the wall\'s face (not 82 mm past it)', o.block?.ok && !o.pastFace && o.under > 3000, JSON.stringify(o));
  { const L = o.lay || {}, low = (q) => q && q.ok && q.y - q.g < 200;
    check('bricks under the cast slab, inside, on the floor (not onto the slab): by the front wall, by the back wall set out of it one joint off its face (z ≥ −4900), by the side wall; the facing one outside', low(L.inFront) && low(L.inBack) && L.inBack.z >= -4905 && low(L.inSide) && low(L.outFacing), JSON.stringify(L)); }
  check('bricks and blocks: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2oc — the owner's house 2026-12-13 (tests/fixtures/owner-house.json.gz): «почему слева сверху не встаёт окно» — an open corner on the upper
// storey (the walls stop 2,0 / 1,2 m short of it, a pier at each wall's end 2,15 m in): the roof slab «по контуру стен» went round the corner
// (the ring bridged the piers and the bridge read as a wall along the notch), the corner glass had nothing over it. Now: the notch counted on
// the masonry itself; the cast slab of an older build filled on loading
if (want("2oc")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 6; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, B = await import('/src/tools/belt.js'), W = await import('/src/tools/windowFit.js'), SL = await import('/src/tools/slab.js'), THREE = await import('three');
    const O = [-2469, -7052], b = tc.objects.get(1139);
    let cov = 0, n = 0; for (let dx = 100; dx < 1250; dx += 100) for (let dz = 100; dz < 1950; dz += 100) { n++; if (B.beltContains(b, (O[0] + dx) * K, (O[1] + dz) * K)) cov++; }
    const cs = W.findCorners(tc).filter((q) => Math.hypot(q.O[0] / K - O[0], q.O[1] / K - O[1]) < 300).map((q) => ({ ok: q.ok, why: q.why, wA: q.wA, wB: q.wB }));
    // (and a slab found now over the same walls: the corner in it)
    tc.objects.remove(1139);
    const F = SL.findSlab(tc, new THREE.Vector3((O[0] + 1400) * K, 6830 * K, (O[1] + 100) * K), null, null, 0, { follow: true, H: 250 });
    let cov2 = 0; if (F?.rec) for (let dx = 100; dx < 1250; dx += 100) for (let dz = 100; dz < 1950; dz += 100) if (B.beltContains(F.rec, (O[0] + dx) * K, (O[1] + dz) * K)) cov2++;
    return { cov, cov2, n, cs };
  });
  check('the owner\'s open corner: the cast roof slab of an older build filled over it on loading (the notch 1,2 × 1,9 m)', o.cov === o.n, JSON.stringify(o));
  check('…the corner glass goes in there (a slab over it)', o.cs.length === 1 && o.cs[0].ok, JSON.stringify(o.cs));
  check('…a slab «по контуру стен» found now over these walls covers the corner (the ring\'s bridge between the piers is not a wall)', o.cov2 === o.n, JSON.stringify(o));
  // (the owner on 403: «теперь встаёт угловое, но другие не встают» — a straight window / a floor-to-ceiling one into each side of the corner,
  // the frames meeting on a corner connector; the corner opening from the floor of THIS storey — the wall's line runs down to the ground floor)
  const g = await page.evaluate(async () => {
    const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, W = await import('/src/tools/windowFit.js'), WI = await import('/src/world/windows.js'), THREE = await import('three');
    const c = W.findCorners(tc).find((q) => Math.hypot(q.O[0] / K + 2469, q.O[1] / K + 7052) < 300);
    const at = (s, d) => new THREE.Vector3(c.O[0] + d[0] * s * K, c.y0 + 0.1, c.O[1] + d[1] * s * K);
    const L = [W.cornerLeg(c, at(c.wA * 0.6, c.dA)), W.cornerLeg(c, at(c.wB * 0.6, c.dB))];
    // (A's frame from B's frame's outside plane; B's from A's frame's inside face — one in the other's line, touching)
    const ends = L.map((l) => { const ux = Math.cos(l.yaw), uz = -Math.sin(l.yaw), e = l.joint * l.w / 2 * K; return [l.x + ux * e, l.z + uz * e]; });
    const nAt = (l, P) => Math.round(((P[0] - l.x) * Math.sin(l.yaw) + (P[1] - l.z) * Math.cos(l.yaw)) / K);
    // (the connector: drawn by the window that carries it, 70 × 70 in the corner square; a PVC window in an opening from the floor — no board)
    const conn = WI.buildWindow('pvc2', L[0].w, L[0].h, L[0].t, 'white', { joint: L[0].joint, conn: true, floor: true }), bare = WI.buildWindow('pvc2', L[0].w, L[0].h, L[0].t, 'white', { joint: L[0].joint, floor: true });
    const tris = (g) => { let n = 0; g.traverse((m) => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }); return n; };
    const box3 = new THREE.Box3().setFromObject(conn), box0 = new THREE.Box3().setFromObject(bare);
    const sill = WI.buildWindow('pvc2', L[0].w, L[0].h, L[0].t, 'white', {}), boxS = new THREE.Box3().setFromObject(sill);
    // (the one-system rule: the second side refused if its system differs — through the tool)
    tc.objects.add({ type: 'window', key: 'pvc2', col: 'white', w: L[0].w, h: L[0].h, t: L[0].t, x: L[0].x, y: L[0].y0, z: L[0].z, yaw: L[0].yaw, joint: L[0].joint, cO: L[0].cO, conn: true, low: true });
    tc.setTool('wall'); Object.assign(tc.settings, { wallKind: 'window', windowKey: 'floor' }); tc.applySettings();
    const wt = tc.wallTool; wt.carry = { kind: 'window' };
    let why = null; try { wt._carryMove(new THREE.Vector3(c.O[0] + (c.dA[0] * 500 + c.dB[0] * 700) * K, c.y0 + 0.1, c.O[1] + (c.dA[1] * 500 + c.dB[1] * 700) * K), null);   /* (side B, within the corner opening's pick radius) */ const W0 = wt.carry.win; why = W0?.why2 ?? JSON.stringify(W0 && { leg: W0.leg, corner: W0.corner, recess: W0.recess, x: W0.x }); } catch (e) { why = 'ERR ' + e.message; }
    wt.carry = null;
    return { floor: c.floor, legs: L.map((l) => [l.leg, l.w, l.h, l.joint, WI.windowFits('floor', l.w, l.h), WI.windowFits('pvc2', l.w, l.h)]), endBonA: nAt(L[0], ends[1]), endAonB: nAt(L[1], ends[0]),
      connW: Math.round(Math.max(box3.max.x, -box3.min.x) / K - L[0].w / 2), connTris: tris(conn) - tris(bare), lowDepth: Math.round((box0.max.z - box0.min.z) / K), sillDepth: Math.round((boxS.max.z - boxS.min.z) / K), why };
  });
  check('…a straight window into each side of the open corner (floor-to-ceiling and PVC fit), the corner opening from this storey\'s floor', g.floor && g.legs.length === 2 && g.legs.every((l) => l[1] > 900 && !l[4] && !l[5] && Math.abs(l[3]) === 1), JSON.stringify(g));
  // (both frames end on the connector's faces 140 from the corner: from the middle of a 300 wall, the other frame's inside face at +10)
  check('…both frames end on the corner connector\'s faces (140 from the corner: +10 from the middle of the other wall, ±2 mm)', Math.abs(g.endBonA - 10) <= 2 && Math.abs(g.endAonB - 10) <= 2, JSON.stringify(g));
  check('…the connector 70 × 70 past the joint end; a PVC window from the floor without a board and a flashing (shallower than with a sill)', Math.abs(g.connW - 70) <= 2 && g.connTris > 0 && g.lowDepth < g.sillDepth - 100, JSON.stringify(g));
  check('…one system in a corner: an aluminium window refused on the other side of a PVC one', /одна система|One system/.test(g.why || ''), JSON.stringify(g.why));
  // (the owner on 403: «окно вставало в зелёный проём» — the room's open side between the back wall's end and the pier, set back from the
  // corner, under the roof slab 1788 over the floor; the finger looks through it at the wall behind)
  const P2 = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await P2.page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 6; k++) window.__tc.simulate(0.05); });
  const gr = await P2.page.evaluate(async () => {
    const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, W = await import('/src/tools/windowFit.js'), THREE = await import('three');
    for (const w of tc.objects.all('window')) if (w.cO) tc.objects.remove(w.id);
    const eye = new THREE.Vector3(-2300 * K, 5900 * K, -5900 * K), far = new THREE.Vector3(50 * K, 5900 * K, -5900 * K), floor = new THREE.Vector3(-1100 * K, 5046 * K, -5900 * K);
    const thru = W.recessThrough(tc, far, eye), onFloor = W.recessAt(tc, floor);
    // (from other directions too: ±40° and from above — the glass always in the wall's thickness, not across the room where the ray went)
    const more = [[-2600, 5900, -5300], [-2600, 5900, -6500], [-2300, 7400, -5900]].map(([x, y, z]) => W.recessThrough(tc, new THREE.Vector3(50 * K, 5700 * K, -5900 * K), new THREE.Vector3(x * K, y * K, z * K)));
    tc.camera.position.copy(eye); tc.camera.updateMatrixWorld();
    tc.setTool('wall'); Object.assign(tc.settings, { wallKind: 'window', windowKey: 'floor' }); tc.applySettings();
    const wt = tc.wallTool; wt.carry = { kind: 'window' }; wt._thru = null; wt._carryMove(far, null); const o = wt.carry.win; wt.carry = null;
    const f = (R) => R && { ok: R.ok, w: R.w, h: R.h, t: R.t, x: Math.round(R.x / K), z: Math.round(R.z / K), jamb: !!R.jamb, recess: !!R.recess, corner: !!R.corner };
    return { thru: f(thru), onFloor: f(onFloor), tool: o && { ...f(o), why2: o.why2 }, more: more.map(f) };
  });
  check('…the window in the room\'s open side (wall end to pier, 1,79 m storey): in the wall\'s thickness, by the floor in it, through it from four sides, by the window tool', [gr.thru, gr.onFloor, gr.tool, ...gr.more].every((R) => R?.ok && !R.corner && R.jamb && !R.recess && Math.abs(R.w - 1705) < 20 && R.h === 1788 && Math.abs(R.x + 1108) < 30 && Math.abs(R.t - 300) < 20) && !gr.tool.why2, JSON.stringify(gr));
  errors.push(...P2.errors); await P2.browser.close();
  check('open corner: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2gc — the glue (base coat) on the bare walls of the owner's house (his screenshot 2026-12-12, «я наносил клей на стены и получался ужас —
// где-то он наносился на воздух (в основном возле углов), где-то вообще не наносился»): a face of «Фасад» is a rectangle per wall side,
// wider than the masonry over an open corner and narrower at a slab's edge or a step; the coats of a bare wall lie on its masonry region
// (coatRegion.js): glued all over — the region covered to its edges, nothing past it, every piece of it on masonry or a slab's edge
if (want("2gc")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 4; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FA = await import('/src/world/facade.js'), FB = await import('/src/tools/freeBrick.js'), B = await import('/src/tools/belt.js'), C = FA.CELL;
    const boxes = FB.unitBoxes(tc).filter((b) => b.u.kind !== 'prop');
    const inUnit = (x, y, z) => boxes.some((q) => y > q.bot - (q.u.bedT ?? 0) - 2 * K && y < q.top + 2 * K && Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) < q.hl + 2 * K && Math.abs(-(x - q.x) * q.uz + (z - q.z) * q.ux) < q.hw + 2 * K);
    const inSlab = (x, y, z) => tc.objects.all('belt').some((b) => b.fill > 0.3 && y >= b.top - 2 * K && y <= b.top + 400 * K && B.beltContains(b, x, z));
    const area = (L) => L.reduce((u, r) => u + (r[2] - r[0]) * (r[3] - r[1]), 0), ov = (r, q) => Math.max(0, Math.min(r[2], q[2]) - Math.max(r[0], q[0])) * Math.max(0, Math.min(r[3], q[3]) - Math.max(r[1], q[1]));
    let reg = 0, inside = 0, drawn = 0, n = 0, onWall = 0, faces = 0, wide = 0; const air = [];
    for (const F of tc.wallView.facadeFaces()) {
      const R = F.region; if (!R?.length) continue; faces++;
      const set = new Set();
      for (const q of R) for (let i = Math.floor(q[0] / C); i * C < q[2]; i++) for (let j = Math.floor(q[1] / C); j * C < q[3]; j++) if (FA.inRegion(F, i * C, j * C, (i + 1) * C, (j + 1) * C)) set.add(FA.ck(i, j));
      const bf = FA.bareFace(F), e3 = 0.3 * K, rects = FA.cellsCut(bf, set, FA.OFF.glue).map((r) => [r[0] + e3, r[1] + e3, r[2] - e3, r[3] - e3]);   /* (each piece drawn 0,3 mm over its neighbours) */
      reg += area(R); drawn += area(rects); for (const r of rects) for (const q of R) inside += ov(r, q);
      // (the region past the face's rectangle: a slab's edge, a step — the old faces could not take it)
      for (const q of R) wide += Math.max(0, area([q]) - ov(q, [F.a0, F.y0, F.a1, F.y1]));
      // (every 100 mm of the region: masonry or a slab's edge right behind its plane — not air)
      for (const q of R) for (let a = q[0] + 50 * K; a < q[2]; a += 100 * K) for (let y = q[1] + 50 * K; y < q[3]; y += 100 * K) {
        // (15 mm behind the plane in a unit; a slab's edge — 60 mm in: its cells end on the walls' faces by snapS, not by the 100 mm grid)
        // (each piece drawn in its own plane (q.d): the masonry within 3–20 mm behind it (a thin coat follows its base), a slab's edge 60 in)
        n++; const P0 = F.P + F.sg * (q.d || 0), at = (dd) => [F.ux * a + F.nx * P0 - F.sg * F.nx * dd * K, F.uz * a + F.nz * P0 - F.sg * F.nz * dd * K];
        if ([3, 10, 20].some((dd) => { const [x, z] = at(dd); return inUnit(x, y, z); }) || inSlab(...[at(60)].map(([x, z]) => [x, y, z])[0])) onWall++; else if (air.length < 4) { const [px, pz] = at(3); air.push([Math.round(px / K), Math.round(y / K), Math.round(pz / K)]); }
      }
    }
    // (the tool: a cell of the old face's rectangle over the open corner's air (upper storey, 1 m past the masonry's end) — refused)
    const F = tc.wallView.facadeFaces().find((G) => Math.abs(G.P / K + 937) < 5), rec = tc.wallTool.facade ? null : null;
    const ft = tc.wallTool.works.facade, und = ft._under(F, { bare: true }, 'glue'), ix = Math.floor(-7400 * K / C), jy = Math.floor(6000 * K / C);
    // (the realist: coverage from ALL the open outside masonry — the planes no face of «Фасад» had (piers, wall ends) dropped out silently)
    const CR = await import('/src/world/coatRegion.js'), PH = await import('/src/tools/pitchedTool.js'), isOut = PH.houseOutside(tc);
    // (all of it — outside, the rooms' side (the owner: «и на стенах комнат»), the ends of walls and piers: «чтобы торцы тоже промазывались»)
    let all = 0, given = 0, ends = 0, endsGiven = 0; void isOut;
    for (const P of CR.wallPlanes(tc)) { const A = P.bands.reduce((u, b) => u + b.iv.reduce((v, [t0, t1]) => v + (t1 - t0) * (b.y1 - b.y0), 0), 0); all += A; if (P.a1 - P.a0 <= 460 * K) ends += A; }
    for (const F of tc.wallView.facadeFaces()) if (F.coatOnly && F.a1 - F.a0 <= 460 * K) endsGiven += area(F.region || []);
    for (const F of tc.wallView.facadeFaces()) given += area(F.region || []);
    const virt = tc.wallView.facadeFaces().filter((F) => F.coatOnly).length;
    return { all: +(all / K / K / 1e6).toFixed(2), given: +(given / K / K / 1e6).toFixed(2), ends: +(ends / K / K / 1e6).toFixed(2), endsGiven: +(endsGiven / K / K / 1e6).toFixed(2), virt, faces, cover: +(inside / reg * 100).toFixed(2), outside: +((drawn - inside) / reg * 100).toFixed(3), wideM2: +(wide / K / K / 1e6).toFixed(2), onWall: +(onWall / n * 100).toFixed(2), n, air, airCell: und(FA.ck(ix, jy)) };
  });
  check('glue on the bare walls: the masonry\'s region covered to its edges (≥ 99,5 %), nothing past it (but the coat\'s own thickness run on at the masonry ends: the corners closed)', o.faces > 5 && o.cover >= 99.5 && o.cover <= 100.05 && o.outside <= 0.3, JSON.stringify(o));
  check('…every 100 mm of it on masonry or a slab\'s edge (≥ 99,5 %), the strips past the old faces taken (slab edges, steps)', o.onWall >= 99.5 && o.wideM2 > 0.5, JSON.stringify(o));
  check('…the brush refuses the open corner\'s air (a cell of the old face over nothing)', o.airCell === false, JSON.stringify(o));
  check('…every open plane of the masonry taken — outside, the rooms\' side, the ends of walls and piers (faces of their own): given ≥ all − 0,5 %', o.virt > 0 && o.given >= o.all * 0.995 && o.ends > 0, JSON.stringify({ all: o.all, given: o.given, ends: o.ends, endsGiven: o.endsGiven, virt: o.virt }));
  check('glue on bare walls: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2gm — the owner 2026-12-15 (after 404): «сетка ложится на любую поверхность, где есть клей» — the mesh rolled out on the glue of a bare
// wall, a pier's / a wall end's own face, a slab's edge (it was drawn «only over the boards»: on a bare wall — nowhere); and «все торцы плит
// мажутся клеем»: a slab with no masonry at its level (on columns, a cantilever) — its edges in the coat's region too (were left out)
if (want("2gm")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 4; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FA = await import('/src/world/facade.js'), CR = await import('/src/world/coatRegion.js'), C = FA.CELL;
    const looseMap = FA.looseMeshTex().map, triA = (m) => { const p = m.geometry.attributes.position, ix = m.geometry.index; let A = 0; const v = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
      const n = ix ? ix.count : p.count; for (let k = 0; k < n; k += 3) { const [a, b, c] = [0, 1, 2].map((d) => v(ix ? ix.getX(k + d) : k + d)), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; A += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return A; };
    // (every bare face: its glue over the whole region, one mesh rect over it all) → the loose mesh's area against the glue's
    const kinds = { wall: [0, 0], own: [0, 0], slab: [0, 0] }, pts = [], gaps = []; let off = 0, n = 0, tris = 0;
    for (const F of tc.wallView.facadeFaces()) {
      const R = F.region; if (!R?.length) continue;
      const set = new Set(); for (const q of R) for (let i = Math.floor(q[0] / C); i * C < q[2]; i++) for (let j = Math.floor(q[1] / C); j * C < q[3]; j++) if (FA.inRegion(F, i * C, j * C, (i + 1) * C, (j + 1) * C)) set.add(FA.ck(i, j));
      const bb = [Math.min(...R.map((q) => q[0])), Math.min(...R.map((q) => q[1])), Math.max(...R.map((q) => q[2])), Math.max(...R.map((q) => q[3]))].map((v) => +v.toFixed(6));
      const g = FA.buildFacade(F, { bare: true, glue: FA.runsOf(set), mesh: [bb] }, null, () => null);
      // (the glue's pieces as drawn: the region cut, run on by its thickness at the masonry's ends — the mesh lies on them)
      const gp = FA.cellsCut(FA.bareFace(F), set, FA.OFF.glue);
      let lA = 0; g.updateMatrixWorld(true);
      g.traverse((m) => { if (!m.isMesh || m.material?.map !== looseMap) return; lA += triA(m); tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
        // (each loose patch's corner: in front of the glue, 2–8 mm off it (its sag), never in the air past the region)
        const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 7) { n++; const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = x * F.ux + z * F.uz, dn = F.sg * (x * F.nx + z * F.nz) - F.sg * F.P;
          const qs = gp.filter((r) => a >= r[0] - 0.5 * K && a <= r[2] + 0.5 * K && y >= r[1] - 0.5 * K && y <= r[3] + 0.5 * K), gap = qs.length ? qs.map((q) => (dn - (q.d || 0)) / K).sort((u, v) => Math.abs(u - 8) - Math.abs(v - 8))[0] : NaN;   /* (a vertex on the line between two pieces: the one it lies on) */   /* (F.P: the face's masonry plane, bare) */
          if (gap >= 3 && gap <= 14) gaps.push(gap - 3); if (!(gap >= 3.3 && gap <= 13.5)) { off++; if (pts.length < 4) pts.push([Math.round(x / K), Math.round(y / K), Math.round(z / K), Math.round(gap)]); } } });
      const gA = R.reduce((u, r) => u + (r[2] - r[0]) * (r[3] - r[1]), 0), k = F.coatOnly ? (F.y1 - F.y0 < 400 * K ? 'slab' : 'own') : 'wall';
      kinds[k][0] += gA / K / K / 1e6; kinds[k][1] += lA / K / K / 1e6;
    }
    for (const k in kinds) kinds[k] = kinds[k].map((v) => +v.toFixed(2));
    // (the owner's own glue (7 runs) on a face of «Фасад» 114 mm off the slab's edge, no masonry of its own: drawn over its rectangle — in the
    // air in front of the edge, a dark band; now nothing, and the brush does not take it)
    const recs = tc.objects.all('facade'), Fe = tc.wallView.facadeFaces().find((G) => G.region && !G.region.length && FA.recOf(recs, G)?.bare && FA.recOf(recs, G)?.glue?.length);
    let airA = -1, airBrush = null;
    if (Fe) { const g = FA.buildFacade(Fe, FA.recOf(recs, Fe), null, () => null); airA = 0; g.traverse((m) => { if (m.isMesh && m.geometry?.attributes?.position) airA += triA(m); }); airA = +(airA / K / K / 1e6).toFixed(3);
      const und = tc.wallTool.works.facade._under(Fe, FA.recOf(recs, Fe), 'glue'); airBrush = [...FA.cellsOf(FA.recOf(recs, Fe).glue)].some((k) => und(k)); }
    // (the house's slab edges — square to the axes under walls turned 0,73°: the coat of each point of an edge in front of it by 0–20 mm, not
    // inside the concrete (was: one flat piece in the masonry's plane, up to 23 mm into the edge at one end — the edge under the open corner bare))
    let tN = 0, tIn = 0, tMin = 99, tMax = -99; const tEx = [];
    for (const f of CR.rawFaces(tc).faces.filter((e) => e.slab)) { const tx = -f.n[1], tz = f.n[0]; for (let a = f.a0 + 30 * K; a < f.a1 - 29 * K; a += 100 * K) { const y = (f.y0 + f.y1) / 2, x = f.n[0] * f.d + tx * a, z = f.n[1] * f.d + tz * a;
      // (the piece over it: the face of its direction whose region holds it, nearest in depth)
      let best = null; for (const F of tc.wallView.facadeFaces()) { if (!F.region?.length || F.sg * F.nx * f.n[0] + F.sg * F.nz * f.n[1] < 0.999) continue; const fa = x * F.ux + z * F.uz;
        for (const q of F.region) if (fa >= q[0] - 1e-6 && fa <= q[2] + 1e-6 && y >= q[1] && y <= q[3]) { const g = (F.sg * F.P + (q.d || 0) - F.sg * (x * F.nx + z * F.nz)) / K; if (Math.abs(g) < 60 && (!best || Math.abs(g) < Math.abs(best))) best = g; } }
      if (best == null) continue; tN++; tMin = Math.min(tMin, best); tMax = Math.max(tMax, best); if (best < -1 || best > 20) { tIn++; if (tEx.length < 4) tEx.push([Math.round(x / K), Math.round(y / K), Math.round(z / K), +best.toFixed(1)]); } } }
    // (a slab with no masonry at its level: 859 lifted 3 m — on nothing but its props; its edges in the region)
    const s0 = tc.objects.all('belt').find((b) => b.id === 859), { id, ...cp } = JSON.parse(JSON.stringify(s0)); void id; cp.top = s0.top + 3000 * K;
    const nb = tc.objects.add({ ...cp, lv: s0.lv ? [...s0.lv] : undefined }); tc.wallView.dirty = true; for (let k = 0; k < 3; k++) tc.simulate(0.05);
    const edges = (CR.rawFaces ? CR.rawFaces(tc).faces : []).filter((f) => f.slab === nb.id), eLen = edges.reduce((u, f) => u + f.a1 - f.a0, 0) / K;
    let eN = 0, eCov = 0;
    for (const f of edges) { const tx = -f.n[1], tz = f.n[0]; for (let a = f.a0 + 50 * K; a < f.a1; a += 100 * K) { const y = (f.y0 + f.y1) / 2, x = f.n[0] * f.d + tx * a, z = f.n[1] * f.d + tz * a; eN++;
      if (tc.wallView.facadeFaces().some((F) => F.region?.length && Math.abs(F.sg * F.nx - f.n[0]) < 0.03 && Math.abs(F.sg * F.nz - f.n[1]) < 0.03 && F.region.some((q) => { const fa = x * F.ux + z * F.uz; return Math.abs(x * F.nx + z * F.nz - (F.P + F.sg * (q.d || 0))) < 45 * K && fa >= q[0] - 1e-6 && fa <= q[2] + 1e-6 && y >= q[1] && y <= q[3]; }))) eCov++; } }
    const im = looseMap.image, cx = im.getContext ? im.getContext('2d') : null, px = cx ? cx.getImageData(0, 0, im.width, im.height).data : null; let opq = 0; if (px) for (let i = 3; i < px.length; i += 4) if (px[i] > 127) opq++; const cover = px ? +(opq / (px.length / 4)).toFixed(3) : -1;
    gaps.sort((p, q) => p - q); const touch = +(gaps.filter((v) => v <= 1).length / Math.max(1, gaps.length) * 100).toFixed(1), med = +(gaps[gaps.length >> 1] ?? -1).toFixed(2);
    return { kinds, off, n, pts, cover, touch, med, max: +(gaps.at(-1) ?? -1).toFixed(2), tris, eLen: Math.round(eLen), eN, eCov, airA, airBrush, tilt: { n: tN, bad: tIn, min: +tMin.toFixed(1), max: +tMax.toFixed(1), ex: tEx } };
  });
  check('mesh on the glue of the bare walls (masonry, piers and wall ends, slab edges): rolled out over ≥ 95 % of the glue of each', ['wall', 'own', 'slab'].every((k) => o.kinds[k][0] > 0.1 && o.kinds[k][1] >= o.kinds[k][0] * 0.95), JSON.stringify(o.kinds));
  check('…loose on the glue of its own plane (0,3–10,5 mm off it), only on the glue, never in the air', o.n > 100 && o.off === 0, JSON.stringify({ n: o.n, off: o.off, pts: o.pts }));
  check('…laid on the fresh glue (the realist 405): ≥ 15 % of it touching (≤ 1 mm), the median 2–5 mm, none over 10,5; one strip a row — ≤ 25 thousand triangles on the whole house', o.touch >= 15 && o.med >= 2 && o.med <= 5 && o.max <= 10.5 && o.tris <= 25000, JSON.stringify({ touch: o.touch, med: o.med, max: o.max, tris: o.tris }));
  check('…the strands (the realist 405: 1–1,2 mm on a 5 mm mesh): 35–45 % of the texture, the rest open — the glue through it', o.cover >= 0.35 && o.cover <= 0.45, JSON.stringify({ cover: o.cover }));
  check('every slab edge glued: a slab with no masonry at its level (lifted 3 m) — its edges in the region (≥ 99 %)', o.eLen > 10000 && o.eCov >= o.eN * 0.99, JSON.stringify({ eLen: o.eLen, eN: o.eN, eCov: o.eCov }));
  check('…the slab edges\' coat on them: in front of each point by 0–20 mm (a slab square to the axes, the walls turned 0,73°), not inside the concrete', o.tilt.n > 300 && o.tilt.bad === 0, JSON.stringify(o.tilt));
  check('…a bare face with no masonry of its own (the owner\'s glue 114 mm off the slab\'s edge): nothing drawn in the air, the brush refuses it', o.airA === 0 && o.airBrush === false, JSON.stringify({ airA: o.airA, airBrush: o.airBrush }));
  check('mesh on bare walls: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2gh — the owner 2026-12-15 (his project tests/fixtures/owner-annex.json.gz, 3 screenshots: the house's wall over the annex, the annex's
// inner sides, the niche of the roller shutter, the pier by the window — «в этих местах и не только не наносится клей»): a face of «Фасад»
// is one rectangle a wall side, and the finger took the nearest one whose rectangle it fell in — over a niche, an annex, an open corner the
// one in front, with no masonry of its own there: the glue refused. 251 of 640 open faces of units seen by a player. Now on a wall with no
// insulation the ray meets the masonry's region piece by piece
if (want("2gh")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-annex.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 4; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
  const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FB = await import('/src/tools/freeBrick.js'), THREE = await import('three'), B = await import('/src/tools/belt.js');
  const boxes = FB.unitBoxes(tc).filter((b) => b.u.kind !== 'prop');
  const inUnit = (x, y, z, skip) => boxes.some((q) => q !== skip && y > q.bot - (q.u.bedT ?? 0) && y < q.top && Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) < q.hl && Math.abs(-(x - q.x) * q.uz + (z - q.z) * q.ux) < q.hw);
  const ft = tc.wallTool.works.facade; ft.layer = 'glue';
  const cam = tc.camera, cv = tc.renderer.domElement, rect = cv.getBoundingClientRect();
  const inReg = (F, x, y, z) => F.region?.some((q) => { const fa = x * F.ux + z * F.uz; return fa >= q[0] - 30 * K && fa <= q[2] + 30 * K && y >= q[1] - 30 * K && y <= q[3] + 30 * K && Math.abs(F.sg * (x * F.nx + z * F.nz) - (F.sg * F.P + (q.d || 0))) < 30 * K; });
  window.__FA = await import('/src/world/facade.js'); let n = 0, bad = 0, none = 0, refused = 0; const ex = [];
  for (const b of boxes) for (const [ux, uz, h] of [[b.ux, b.uz, b.hl], [-b.ux, -b.uz, b.hl], [-b.uz, b.ux, b.hw], [b.uz, -b.ux, b.hw]]) {
    const x = b.x + ux * h, z = b.z + uz * h, y = (b.bot + b.top) / 2;
    if (inUnit(x + ux * 5 * K, y, z + uz * 5 * K, b)) continue;
    // camera 2,5 m out along the normal, a little up and aside (as a player looks), at the point
    const P = new THREE.Vector3(x, y, z), C = P.clone().add(new THREE.Vector3(ux * 2.5 / 10.4651 + uz * 0.6 / 10.4651, 0.8 / 10.4651, uz * 2.5 / 10.4651 - ux * 0.6 / 10.4651));
    // (the camera must not be inside masonry: skip those spots)
    if (inUnit(C.x, C.y, C.z)) continue;
    { let occ = false; for (let k = 1; k < 60 && !occ; k++) { const Q = C.clone().lerp(P, k / 60); if (Q.distanceTo(P) < 25 * K) break; occ = inUnit(Q.x, Q.y, Q.z) || tc.objects.all('belt').some((bb) => bb.fill > 0.3 && Q.y >= bb.top && Q.y <= bb.top + bb.H && B.beltContains(bb, Q.x, Q.z)); } if (occ) continue; }
    cam.position.copy(C); cam.lookAt(P); cam.updateMatrixWorld(true);
    const s = P.clone().project(cam), e = { clientX: rect.left + (s.x + 1) / 2 * rect.width, clientY: rect.top + (1 - s.y) / 2 * rect.height };
    n++;
    const hh = ft._hit(e, 100 * K);   /* OFF.eps — as down() for glue */
    if (!hh) { none++; if (ex.length < 12) ex.push(['none', Math.round(x / K), Math.round(y / K), Math.round(z / K), Math.round(Math.atan2(uz, ux) * 57.3)]); continue; }
    const und = ft._under(hh.F, { bare: true }, 'glue'), FA = window.__FA; if (inReg(hh.F, x, y, z) && !und(FA.ck(Math.floor(hh.a / FA.CELL), Math.floor(hh.y / FA.CELL)))) { refused++; continue; }
    if (!inReg(hh.F, x, y, z)) { bad++; if (ex.length < 12) ex.push(['wrong', Math.round(x / K), Math.round(y / K), Math.round(z / K), Math.round(Math.atan2(uz, ux) * 57.3), Math.round(hh.F.P / K), !!hh.F.coatOnly]); }
  }
  return { n, bad, none, refused, ex };
});
  check('glue: the finger over every open face of a unit the player sees (2,5 m out, not through other masonry) takes the face whose masonry it is (≥ 99 %), the brush lays glue there', o.n > 500 && o.bad + o.none <= o.n * 0.01 && o.refused === 0, JSON.stringify(o));
  check('glue finger: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2gb — the owner 2026-12-15 («а если вместо клея буду наносить утеплитель или кронштейны, игра даст?» — «делай, и по торцам и
// перекрытиям, но отдельными листами»): the faces of their own (piers, wall ends, the niche, the annex's sides, the slab's edges — 286 of
// the 640 open faces of units on his house) took only the coats. Now boards and brackets too: the finger takes the face whose masonry it is,
// the boards are cut to its masonry (run on by their thickness at its ends), a slab's edge a face of its own (boards cut to its depth)
if (want("2gb")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-annex.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 4; k++) window.__tc.simulate(0.05); });
  const h = await page.evaluate(async () => {
  const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FB = await import('/src/tools/freeBrick.js'), THREE = await import('three'), B = await import('/src/tools/belt.js');
  const boxes = FB.unitBoxes(tc).filter((b) => b.u.kind !== 'prop');
  const inUnit = (x, y, z, skip) => boxes.some((q) => q !== skip && y > q.bot - (q.u.bedT ?? 0) && y < q.top && Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) < q.hl && Math.abs(-(x - q.x) * q.uz + (z - q.z) * q.ux) < q.hw);
  const ft = tc.wallTool.works.facade; const out = {}; for (const [L, off] of [['eps', 0], ['br', 0]]) { ft.layer = L;
  const cam = tc.camera, cv = tc.renderer.domElement, rect = cv.getBoundingClientRect();
  const inReg = (F, x, y, z) => F.region?.some((q) => { const fa = x * F.ux + z * F.uz; return fa >= q[0] - 30 * K && fa <= q[2] + 30 * K && y >= q[1] - 30 * K && y <= q[3] + 30 * K && Math.abs(F.sg * (x * F.nx + z * F.nz) - (F.sg * F.P + (q.d || 0))) < 30 * K; });
  let n = 0, bad = 0, none = 0, coatOnly = 0; const ex = [];
  for (const b of boxes) for (const [ux, uz, h] of [[b.ux, b.uz, b.hl], [-b.ux, -b.uz, b.hl], [-b.uz, b.ux, b.hw], [b.uz, -b.ux, b.hw]]) {
    const x = b.x + ux * h, z = b.z + uz * h, y = (b.bot + b.top) / 2;
    if (inUnit(x + ux * 5 * K, y, z + uz * 5 * K, b)) continue;
    // camera 2,5 m out along the normal, a little up and aside (as a player looks), at the point
    const P = new THREE.Vector3(x, y, z), C = P.clone().add(new THREE.Vector3(ux * 2.5 / 10.4651 + uz * 0.6 / 10.4651, 0.8 / 10.4651, uz * 2.5 / 10.4651 - ux * 0.6 / 10.4651));
    // (the camera must not be inside masonry: skip those spots)
    if (inUnit(C.x, C.y, C.z)) continue;
    { let occ = false; for (let k = 1; k < 60 && !occ; k++) { const Q = C.clone().lerp(P, k / 60); if (Q.distanceTo(P) < 25 * K) break; occ = inUnit(Q.x, Q.y, Q.z) || tc.objects.all('belt').some((bb) => bb.fill > 0.3 && Q.y >= bb.top && Q.y <= bb.top + bb.H && B.beltContains(bb, Q.x, Q.z)); } if (occ) continue; }
    cam.position.copy(C); cam.lookAt(P); cam.updateMatrixWorld(true);
    const s = P.clone().project(cam), e = { clientX: rect.left + (s.x + 1) / 2 * rect.width, clientY: rect.top + (1 - s.y) / 2 * rect.height };
    n++;
    const own = tc.wallView.facadeFaces().find((F) => inReg(F, x, y, z)); if (own?.coatOnly) coatOnly++;
    const hh = ft._hit(e, off);   /* OFF.eps — as down() for glue */
    if (!hh) { none++; if (ex.length < 12) ex.push(['none', Math.round(x / K), Math.round(y / K), Math.round(z / K), Math.round(Math.atan2(uz, ux) * 57.3)]); continue; }
    if (!inReg(hh.F, x, y, z)) { bad++; if (ex.length < 12) ex.push(['wrong', Math.round(x / K), Math.round(y / K), Math.round(z / K), Math.round(Math.atan2(uz, ux) * 57.3), Math.round(hh.F.P / K), !!hh.F.coatOnly]); }
  }
  out[L] = { n, bad, none, coatOnly, ex: ex.slice(0, 4) }; }
  return out;
});
  for (const L of ['eps', 'br']) check(`${L === 'eps' ? 'boards' : 'brackets'}: the finger over every open face of a unit the player sees takes its own face (≥ 99 %), the faces of their own too (piers, ends, the niche, the slab's edges)`, h[L].n > 500 && h[L].coatOnly > 200 && h[L].bad + h[L].none <= h[L].n * 0.01, JSON.stringify(h[L]));
  const o = await page.evaluate(async () => {
  const tc = window.__tc, O = tc.objects, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FA = await import('/src/world/facade.js');
  const area = (L) => L.reduce((u, r) => u + Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]), 0) / K / K / 1e6;
  const res = { faces: 0, own: 0, reg: 0, cov: 0, out: 0, ex: [] };
  for (const F of tc.wallView.facadeFaces()) {
    if (!F.region?.length || F.y1 - F.y0 < 50 * K || F.a1 - F.a0 < 50 * K) continue;
    const slots = []; for (const r of FA.epsRows(F)) for (const p of FA.epsRow(F, r)) { const n = p[2]; slots.push([p[0], r[0], p[1], r[1], p[0], p[1], ...(n ? [n.g, n.x0, n.x1, n.lowMain ? 1 : 0] : [])].map((v) => +v.toFixed(6))); }
    const pcs = slots.flatMap((s) => FA.cutPiece(F, s, FA.OFF.eps));
    if (!F.coatOnly) { const r = O.all('facade').find((q) => FA.recOf([q], F)); if (r) O.update(r.id, { eps: [...(r.eps || []), ...slots] }); else O.add({ type: 'facade', ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, eps: slots, bare: false }); continue; }
    res.own++;
    // (pieces past the region + its run-on, and the region left bare)
    const R = F.region.map((g) => [g[0] - (g.e0 ? FA.OFF.eps : 0), g[1], g[2] + (g.e1 ? FA.OFF.eps : 0), g[3]]);
    const ov = (p, q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])) / K / K / 1e6;
    // (a reveal: no board from the frame in, nor past the wall's plane — its region there not counted)
    let RG = F.region.map((g) => [g[0], g[1], g[2], g[3]]); for (const h of F.revCut || []) RG = FA.minus(RG, h);
    const pa = area(pcs), inR = pcs.reduce((u, p) => u + R.reduce((v, g) => v + ov(p, g), 0), 0), ra = area(RG), rc = RG.reduce((u, g) => u + pcs.reduce((v, p) => v + ov(p, g), 0), 0);
    res.reg += ra; res.cov += rc; res.out += pa - inR;
    if (rc < ra * 0.95 && res.ex.length < 6) res.ex.push({ P: Math.round(F.P / K), w: Math.round((F.a1 - F.a0) / K), h: Math.round((F.y1 - F.y0) / K), conc: F.conc, reg: +ra.toFixed(2), cov: +rc.toFixed(2), slots: slots.length });
    // save as a record so a render shows it
    const r = O.all('facade').find((q) => FA.recOf([q], F));
    const rec = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, eps: slots, bare: false };
    if (r) O.update(r.id, { eps: [...(r.eps || []), ...slots] }); else O.add({ type: 'facade', ...rec });   // (faces in one plane share one record)
  }
  for (const k of ['reg', 'cov', 'out']) res[k] = +res[k].toFixed(2);
  return res;
});
  check('boards on the faces of their own: their masonry covered (≥ 99 %), nothing past it but the run-on round its ends', o.own > 15 && o.cov >= o.reg * 0.99 && o.out <= 0.01, JSON.stringify(o));
  const sl = await page.evaluate(async () => { const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000; return tc.wallView.facadeFaces().filter((F) => F.coatOnly && F.conc).map((F) => [Math.round((F.y1 - F.y0) / K), +(F.region.reduce((u, q) => u + (q[2] - q[0]) * (q[3] - q[1]), 0) / ((F.a1 - F.a0) * (F.y1 - F.y0))).toFixed(2)]); });
  check('…a slab\'s edge a face of its own, its depth (≈ 250), its masonry region the whole edge (≥ 95 %) — boards and coats go on it', sl.length >= 3 && sl.every(([v, c]) => v >= 200 && v <= 320 && c >= 0.95), JSON.stringify(sl));
  // (the realist's list, 2026-12-15 — the own faces among the faces before the corners and the splash zone, all of the house boarded above)
  const q = await page.evaluate(async () => {
    const tc = window.__tc, O = tc.objects, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FA = await import('/src/world/facade.js'), FB = await import('/src/tools/freeBrick.js');
    const r = (v) => Math.round(v / K), EPS = FA.OFF.eps;
    tc.wallView.facadeDirty = true; for (let i = 0; i < 3; i++) tc.simulate(1 / 30);
    const Fs = tc.wallView.facadeFaces(), recs = O.all('facade'), recFor = (G) => FA.recOf(recs, G);
    const pcs = new Map(); for (const F of Fs) pcs.set(F, (recFor(F)?.eps || []).flatMap((s) => FA.cutPiece(F, s, EPS)));
    const inPiece = (F, x, y, z, tol = 0) => { const a = x * F.ux + z * F.uz, c = F.sg * (x * F.nx + z * F.nz) - F.sg * F.P; return c > -1e-6 && c < EPS + 1e-6 && pcs.get(F).some((p) => a > p[0] - tol && a < p[2] + tol && y > p[1] && y < p[3]); };
    // 2: a prism 100 × 100 outside each corner of an own face — one board holds it in every row (in turn), never two, never none
    const cor = { n: 0, bad: 0, ex: [] };
    for (const F of Fs) for (const e of [0, 1]) {
      const cn = e ? F.cn1 : F.cn0; if (!cn || (!F.coatOnly && !cn.G.coatOnly) || F.revCut || cn.G.revCut) continue;
      const G = cn.G, end = e ? F.a1 : F.a0, sa = e ? 1 : -1;
      for (let y = Math.max(F.y0, G.y0) + 50 * K; y < Math.min(F.y1, G.y1) - 20 * K; y += 100 * K) {
        const a = end + sa * EPS / 2, c = F.P + F.sg * EPS / 2, x = F.ux * a + F.nx * c, z = F.uz * a + F.nz * c, k = [F, G].filter((H) => inPiece(H, x, y, z)).length;
        cor.n++; if (k !== 1) { cor.bad++; if (cor.ex.length < 6) cor.ex.push([r(x), r(y), r(z), k]); }
      }
    }
    // 1: the visible masonry (the faces of the units open to the air) under boards, but the reveals' inside of the frame
    const boxes = FB.unitBoxes(tc).filter((b) => b.u.kind !== 'prop'), solid = boxes.filter((b) => Math.min(b.hl, b.hw) > 20 * K);   // (not a plate 8 mm thick standing on its edge)
    const inUnit = (x, y, z, skip) => boxes.some((b) => b !== skip && y > b.bot - (b.u.bedT ?? 0) && y < b.top && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) < b.hw);
    let tot = 0, bare = 0; const bx = [];
    for (const b of solid) for (const [ux, uz, h, w] of [[b.ux, b.uz, b.hl, b.hw], [-b.ux, -b.uz, b.hl, b.hw], [-b.uz, b.ux, b.hw, b.hl], [b.uz, -b.ux, b.hw, b.hl]]) {
      const tx = -uz, tz = ux, cell = (2 * w / 4) * ((b.top - b.bot) / 3) / K / K / 1e6;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const t = -w + (i + 0.5) * w / 2, y = b.bot + (j + 0.5) * (b.top - b.bot) / 3, x = b.x + ux * h + tx * t, z = b.z + uz * h + tz * t;
        if ([5, 15, 30, 50].some((d) => inUnit(x + ux * d * K, y, z + uz * d * K, b))) continue;   // (a slot of 8 mm between two units: not open to the air)
        if (Fs.some((F) => F.revCut && F.sg * F.nx * ux + F.sg * F.nz * uz > 0.99 && Math.abs(F.sg * (x * F.nx + z * F.nz) - F.sg * (F.P0 ?? F.P)) < 60 * K && F.revCut.some((hh) => { const a = x * F.ux + z * F.uz; return a > hh[0] && a < hh[2] && y > hh[1] && y < hh[3]; }))) continue;
        tot += cell; let ok = false;
        for (const F of Fs) { if (F.sg * F.nx * ux + F.sg * F.nz * uz < 0.99) continue; for (let d = 2; d <= 62 && !ok; d += 10) ok = inPiece(F, x + ux * d * K, y, z + uz * d * K, 0.5 * K); if (ok) break; }
        if (!ok) { bare += cell; if (bx.length < 6) bx.push([r(x), r(y), r(z)]); }
      }
    }
    // 6, 7, 8: the slabs' edges — a strip of their own, their face in the walls' (±2), joints ≥ 200 off the walls' rows, pieces ≥ 300, ~2 dowels a metre
    const edges = Fs.filter((F) => F.coatOnly && F.conc).map((F) => {
      const nbj = []; for (const { G, up } of F.edgeNb || []) { const rg = FA.epsRows(G), rw = up ? rg[0] : rg.at(-1); if (rw) for (const p of FA.epsRow(G, rw).slice(1)) nbj.push((G.ux * F.ux + G.uz * F.uz > 0 ? 1 : -1) * p[0]); }
      const own = FA.epsRow(F, FA.epsRows(F)[0]), js = own.slice(1).map((p) => p[0]);
      const wall = (F.edgeNb || []).map(({ G }) => r(Math.abs(G.sg * G.P - F.sg * F.P)));
      return { minPiece: r(Math.min(...own.map((p) => p[1] - p[0]))), minJ: js.length && nbj.length ? r(Math.min(...js.flatMap((x) => nbj.map((o) => Math.abs(o - x))))) : 9999, flush: F.P0 != null ? r(Math.abs(F.P - F.P0)) : 0, wall,
        perM: +(own.reduce((u, p) => u + FA.epsDowels(F, [p[0], F.y0, p[1], F.y1, p[0], p[1]]).length, 0) / ((F.a1 - F.a0) / K / 1000)).toFixed(2) };
    });
    // 5: the reveals — 30 thick, no dowels, nothing from the frame in nor past the wall's plane; the wall's boards over their ends
    const rev = Fs.filter((F) => F.revCut).map((F) => ({ thick: F.isRev ? r(EPS - F.sg * (F.P0 - F.P)) : null, dow: (recFor(F)?.eps || []).reduce((u, s2) => u + FA.epsDowels(F, s2).length, 0),
      inCut: pcs.get(F).reduce((u, p) => u + F.revCut.reduce((v, hh) => v + Math.max(0, Math.min(p[2], hh[2]) - Math.max(p[0], hh[0])) * Math.max(0, Math.min(p[3], hh[3]) - Math.max(p[1], hh[1])), 0), 0) / K / K }));
    // 3, 4: the own faces round a corner or by a wall: rows from its line, XPS to its top (±2)
    const lines = Fs.filter((F) => F.coatOnly && F.y1 - F.y0 > 50 * K && (F.cn0 || F.cn1 || F.nb)).map((F) => { const G = F.cn0?.G || F.cn1?.G || F.nb; return [r(Math.abs((F.base ?? 0) - (G.base ?? 0))), F.xps != null && G.xps != null && G.y1 - G.y0 > 50 * K ? r(Math.abs(F.xps - G.xps)) : 0]; });
    // 11: the cost — triangles a m² of the own faces' boards against the walls'
    const tri = (o) => { const g = o.geometry, c = g.index ? g.index.count : g.attributes.position.count; return c / 3 * (o.isInstancedMesh ? o.count : 1); };
    let tm = 0, to = 0, am = 0, ao = 0;
    for (const F of Fs) { const rc = recFor(F); if (!rc?.eps?.length) continue; let t = 0; FA.buildFacade(F, { ...rc, eps: rc.eps.filter((s2) => FA.cutPiece(F, s2, EPS).length) }, null, recFor).traverse((o) => { if (o.isMesh && o.geometry) t += tri(o); });
      const A = pcs.get(F).reduce((u, p) => u + (p[2] - p[0]) * (p[3] - p[1]), 0); if (F.coatOnly) { to += t; ao += A; } else { tm += t; am += A; } }
    // (2026-12-16) no board in the air: behind every point of a board (200 mm) masonry or a slab — but the run-on round a masonry's end (≤ 100)
    // and over an opening's reveal board (30); the house's wall over the lower annex had its rectangle's boards up in the air there
    const belts = O.all('belt').filter((b) => b.fill > 0.3), BT = await import('/src/tools/belt.js');
    const solidAt = (x, y, z) => boxes.some((b) => y > b.bot - (b.u.bedT ?? 0) - 2 * K && y < b.top + 2 * K && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl + 2 * K && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) < b.hw + 2 * K) || belts.some((b) => y >= b.top - 2 * K && y <= b.top + b.H + 2 * K && BT.beltContains(b, x, z));
    let airN = 0; const airEx = [];
    for (const F of Fs) { if (F.ceil || F.M || F.gable || F.frame || F.cheek) continue;
      const nearEnd = (a, y) => a < F.a0 + K || a > F.a1 - K || F.holes.some((h) => a > h[0] - 40 * K && a < h[2] + 40 * K && y > h[1] - 40 * K && y < h[3] + 40 * K) || F.region.some((g) => y >= g[1] - K && y <= g[3] + K && ((g.e0 && a < g[0] + K && a > g[0] - 101 * K) || (g.e1 && a > g[2] - K && a < g[2] + 101 * K)));
      for (const p of pcs.get(F)) for (let a = p[0] + 25 * K; a < p[2]; a += 50 * K) for (let y = p[1] + 25 * K; y < p[3]; y += 50 * K) {
        if (nearEnd(a, y)) continue; let ok = false;
        for (let d = 5; d <= 200 && !ok; d += 15) { const c = (F.P0 ?? F.P) - F.sg * d * K; ok = solidAt(F.ux * a + F.nx * c, y, F.uz * a + F.nz * c); }
        if (!ok) { airN++; if (airEx.length < 6) airEx.push([Fs.indexOf(F), r(a), r(y)]); }
      } }
    const air = { m2: +(airN * 0.0025).toFixed(2), ex: airEx };
    const flashOn = Fs.filter((F) => F.coatOnly && F.flash?.length).length;
    return { cor, cover: { tot: +tot.toFixed(1), bare: +bare.toFixed(3), bx }, edges, rev, lines: lines.filter(([b, x]) => b > 2 || x > 2), cost: am && ao ? +((to / ao) / (tm / am)).toFixed(2) : null, flashOn, air };
  });
  check('own faces round the corners in turn with the walls (a prism 100 × 100 at each corner: one board a row, never two or none)', q.cor.n > 200 && q.cor.bad === 0, JSON.stringify(q.cor));
  check('the visible masonry all under boards (bare ≤ 0,05 m², the reveals inside the frame aside)', q.cover.tot > 80 && q.cover.bare <= 0.05, JSON.stringify(q.cover));
  check('own faces: rows from the neighbour\'s line, XPS to its top (±2 mm)', q.lines.length === 0, JSON.stringify(q.lines));
  check('slabs\' edges: a strip of their own, pieces ≥ 300, joints ≥ 200 off the walls\' rows, the face in the walls\' plane, ~2 dowels a metre', q.edges.length >= 4 && q.edges.every((e) => e.minPiece >= 300 && e.minJ >= 200 && e.flush <= 40 && e.wall.every((d) => d <= (e.flush ? 2 : 150)) && e.perM >= 1.7 && e.perM <= 2.3), JSON.stringify(q.edges));
  check('reveals at the windows: boards 30 thick, glued only, none from the frame in nor past the wall\'s plane', q.rev.length >= 3 && q.rev.every((v) => (v.thick == null || Math.abs(v.thick - 30) <= 1) && v.dow === 0 && v.inCut < 1), JSON.stringify(q.rev));
  check('no board in the air (a wall stepping down — the house over the annex): ≤ 0,05 m² with nothing behind it but the run-on round the masonry\'s ends', q.air.m2 <= 0.05, JSON.stringify(q.air));
  check('the own faces\' boards cost as the walls\' (triangles a m² ≤ +15 %)', q.cost != null && q.cost <= 1.15, JSON.stringify({ cost: q.cost, flash: q.flashOn }));
  check('boards on own faces: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// (2026-12-16, the owner's screenshots of 410: the boards in notches into the foundation — «сделай по внешнему периметру фундамента,
// по кладке не нужно, кладка не всегда по краю фундамента»: the outline is the foundation's concrete now)
// 2bf — the blind area's boards (the owner's queue 2026-12-15, tests/fixtures/owner-annex.json.gz: «как встаёт опалубка отмостки и почему
// так»): his house is cut by a window from the floor (2,4 m) and a corner of glass — its masonry two «buildings», the outline flooded in
// through the glazing, the plan's parts under 2 m dropped: the area went round one room 3 × 2,7 m, over the rest of the house. Now walls
// under one slab are one building, the glazing and doors close the outline, the foot's plan is taken down to a cell (100 mm). On every house of
// the fixtures: no cell of the area on the masonry of its foot, no board through it, the whole foot inside the house's outline
if (want("2bf")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const res = {};
  for (const fx of ['owner-annex', 'owner-house', 'owner-gap', 'owner-slab']) {
    console.log('  ' + fx, sec());
    res[fx] = await page.evaluate(async (fx) => {
      const tc = window.__tc, b = await (await fetch(`tests/fixtures/${fx}.json.gz`)).blob(); await tc.importProject(new File([b], 'p.json.gz')); for (let k = 0; k < 4; k++) tc.simulate(0.05);
      const K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, BL = await import('/src/world/blind.js'), PT = await import('/src/tools/pitchedTool.js');
      const H = tc.wallTool.blind._house(null); if (!H) return { none: true };
      const rec = BL.newBlind(H, 1000), P = BL.planOf(rec), B = PT.buildingAt(tc, null), y0 = Math.min(...B.map((q) => q.bot)), foot = B.filter((q) => q.bot < y0 + 300 * K);
      const inU = (x, z, m = 0) => foot.some((q) => Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) < q.hl - m && Math.abs(-(x - q.x) * q.uz + (z - q.z) * q.ux) < q.hw - m);
      let onMas = 0; for (const c of P.cells.values()) { const [x, z] = P.W2(c.a, c.d); if (inU(x, z, 20 * K)) onMas++; }
      let thru = 0; for (const sg of P.segs) for (let q = sg.s0; q <= sg.s1; q += 50 * K) { const [x, z] = sg.axis === 'a' ? P.W2(q, sg.at) : P.W2(sg.at, q); if (inU(x, z, 5 * K)) thru++; }
      const inR = (x, z) => { const a = x * rec.ux + z * rec.uz, d = -x * rec.uz + z * rec.ux; return rec.rects.some((R) => a > R[0] - 60 * K && a < R[2] + 60 * K && d > R[1] - 60 * K && d < R[3] + 60 * K); };
      const outFoot = foot.filter((q) => !inR(q.x, q.z)).length, t = tc.terrain;
      // (the owner 2026-12-16: by the outer edge of the foundation — no cell of the area on its concrete, the boards in straight lines)
      let onF = 0; for (const c of P.cells.values()) { const [x, z] = P.W2(c.a, c.d); if (t.conc[t.index(x, z)] > 50 * K) onF++; }
      return { units: foot.length, wings: H.wings.length, found: !!H.rects, cells: P.cells.size, onMas, thru, outFoot, onF, segs: P.segs.length };
    }, fx);
  }
  check('blind area: by the foundation\'s outer edge (his house: one rectangle, 4 lines of boards), on every house of the fixtures no cell on the foundation\'s concrete nor on the masonry of its foot, no board through it, the whole foot in the outline (the owner\'s house with the annex too)', Object.values(res).every((o) => o.none || (o.onMas === 0 && o.thru === 0 && o.outFoot === 0 && o.cells > 0 && o.onF === 0)) && res['owner-annex'].found && res['owner-annex'].segs === 4, JSON.stringify(res));
  check('blind area: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}

// 2xp — export (the owner, 2026-12-13: «не могу выгрузить проект, игра вылетает и перезапускается»): the project as one string was 64,5 M
// characters (~130 MB in the page) plus its copies for packing; now built piece by piece into a Blob (`toBlob`) — the same bytes, the page's
// heap barely grows; the «buildings» file opens back with every record
if (want("2xp")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-gap.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, out = {}, sha = async (buf) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
    // (the heap while the new one is built: only its frame and a chunk — the old way held the whole text)
    await new Promise((r) => setTimeout(r, 300));
    // (both made at once, the same instant — savedAt and the clock in them; then hashed one after the other)
    const iso = Date.prototype.toISOString; Date.prototype.toISOString = () => '2026-12-13T00:00:00.000Z';
    const h0 = performance.memory?.usedJSHeapSize, b = tc.projectBlob(), h1 = performance.memory?.usedJSHeapSize;
    let ref = tc.projectText(); Date.prototype.toISOString = iso;
    out.heapMB = h0 ? Math.round((h1 - h0) / 1e6) : null; out.blobMB = Math.round(b.size / 1e6); out.len = ref.length;
    { const u = new TextEncoder().encode(ref); ref = null; out.h1 = await sha(u); }
    out.h2 = await sha(await b.arrayBuffer());
    out.same = out.h1 === out.h2;
    // (packing as a stream and opening back — on a small project: a 64 MB stream is slow in this browser without a GPU)
    { const S = await import('/src/core/storage.js'), small = { a: new Float32Array([1, 2.5, -3]), b: 'x'.repeat(5e6), c: new Uint8Array(200001).fill(7) };
      const z = await S.gzipBlob(S.toBlob(small)), back = S.fromJSON(await new Response(z.stream().pipeThrough(new DecompressionStream('gzip'))).text());
      out.gzOk = back.a[1] === 2.5 && back.b.length === 5e6 && back.c.length === 200001 && back.c[200000] === 7 && z.size < 1e5; }
    return out;
  });
  check('export: the project built piece by piece — the same bytes as the one-string way (64 M characters)', o.same && o.len > 1e7, JSON.stringify(o));   // (savedAt: the same minute)
  check('…the page\'s heap grows ≤ 30 MB while it is built (the whole text was ~130 MB)', o.heapMB == null || o.heapMB <= 30, JSON.stringify(o));
  check('…packed as a stream and opens back (typed arrays, long strings)', o.gzOk, JSON.stringify(o));
  check('export: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2ml — the mallet and the spirit level (the owner 2026-12-19: «физика укладки не плоская и топорная»; approved: taps of their own pace and
// force with a bounce and a shiver — item 2; the level — a 3D model, his pick №11 — on single blocks only — item 5)
if (want('2fl')) {
  // the first course on one level (the owner, 2026-12-23: «почему блоки встают не вровень»): a hand-poured slab, uneven ± and rising to one end, with
  // spilt concrete beside it higher than its top; a course begun from each end, for a block, a cinder block and a brick
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(() => { window.__tc.renderer.render = () => {}; });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), SC = (await import('/src/config.js')).MODEL_SCALE, K = 1 / SC / 1000, t = tc.terrain;
    const FB = await import('/src/tools/freeBrick.js'), out = {};
    const y0 = t.heightAt(0, 0), at = (x, z, h, spill) => { const i = t.index(x, z); t.conc[i] = Math.max(0, y0 + h * K - (t.hAt(i) - t.conc[i])); if (t.cSpill) t.cSpill[i] = spill ? 1 : 0; };
    // rise: over the 7 m of it (mm); bump: one knob of that height; spill: a patch beside it that high
    const slab = (rise, bump, spill) => {
      t.conc.fill(0); t.cSpill?.fill(0);
      for (let x = -3500 * K; x <= 3500 * K; x += t.cell * 0.5) for (let z = -500 * K; z <= 500 * K; z += t.cell * 0.5) at(x, z, 200 + rise * (x / K + 3500) / 7000 + 4 * Math.sin(x / K / 300) + (bump && Math.hypot(x / K - 900, z / K) < 130 ? bump : 0));
      if (spill) for (let x = -900 * K; x <= -300 * K; x += t.cell * 0.5) for (let z = 520 * K; z <= 900 * K; z += t.cell * 0.5) at(x, z, spill, true);
      t.version = (t.version || 0) + 1;
    };
    const wipe = () => { for (const u of [...tc.objects.all('unit')]) tc.objects.remove(u.id); };
    const add = (r, kind) => tc.objects.add({ type: 'unit', free: true, kind, row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT: r.bedT, s: r.s.toArray(), p: r.p.toArray(), q: r.q.toArray() });
    const lay = (kind, x, from) => { const y = t.heightAt(x, 0), r = FB.placeUnit(tc, kind, new THREE.Vector3(x, from ?? y, 0), null, null, false, { yaw: 0 }); if (r?.ok) add(r, kind); return r; };
    for (const kind of ['block', 'cinder', 'brick']) for (const [name, rise, bump, spill, first] of [['even', 0, 0, 0], ['rise', 45, 0, 0], ['bump', 10, 60, 0], ['spill', 45, 0, 520], ['old', 45, 0, 0, -3000]]) {
      wipe(); slab(rise, bump, spill); const D = FB.dims(kind), st = (D.L + D.J), n = Math.floor(2700 * K / st);
      // («old»: a course begun in an earlier build at the level of its own spot — the rest goes on at it)
      if (first) { const g = t.heightAt(first * K, 0); add({ bedT: D.B0, s: new THREE.Vector3(D.L, D.H, D.W), p: new THREE.Vector3(first * K, g + D.B0 + 8 * K + D.H / 2, 0), q: new THREE.Quaternion() }, kind); }
      let bad = 0; const run = (x0, dir, m) => { let x = x0; for (let k = 0; k < m; k++) { const r = lay(kind, x); if (!r?.ok) { bad++; x += dir * st; } else x = r.p.x + dir * st; } };
      if (first) run(first * K + st, 1, Math.floor(6000 * K / st)); else { run(-3000 * K, 1, n); run(3000 * K, -1, n); }
      const bs = tc.objects.all('unit').map(FB.boxOf), low = Math.min(...bs.map((b) => b.bot)), hi = Math.max(...bs.map((b) => b.bot)), beds = bs.map((b) => b.u.bedT / K);
      (out[kind] ||= {})[name] = { n: bs.length, bad, step: +((hi - low) / K).toFixed(1), bed: [Math.round(Math.min(...beds)), Math.round(Math.max(...beds))], over: Math.round(Math.max(...bs.map((b) => (t.heightAt(b.x, b.z) - b.bot) / K))) };
    }
    wipe(); return out;
  });
  for (const [k, ru] of [['block', 'aerated blocks'], ['cinder', 'cinder blocks'], ['brick', 'bricks']]) check(`the first course on one level: ${ru} on an uneven slab, from both ends, with a knob, with spilt concrete beside it, going on an old course (≤ 0,5 mm)`, Object.values(o[k]).every((q) => q.n >= 8 && q.bad === 0 && q.step <= 0.5), JSON.stringify(o[k]));
  await browser.close();
}
if (want('2ml')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(() => { const r = window.__tc.renderer; window._render0 = r.render; r.render = () => {}; });   // (nothing here is looked at: numbers only)
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), SC = (await import('/src/config.js')).MODEL_SCALE, K = 1 / SC / 1000;
    const WT = await import('/src/tools/wallTool.js'), PH = await import('/src/world/physics.js'); await PH.loadPhysics();
    const g = tc.concreteGear; for (let i = 0; i < 100 && (!g.levelBubble || g.malletL < 0.3 / SC * 0.8); i++) await new Promise((r) => setTimeout(r, 100));
    const Lm = g.malletL * SC, dt = 1 / 60, mm = (v) => +(v / K).toFixed(2), r2 = (v) => +v.toFixed(2);
    // the level's own box (its local frame), for the mallet's handle kept off it
    g.level.updateMatrixWorld(true); const lvInv = g.level.matrixWorld.clone().invert(), lvBox = new THREE.Box3();
    g.level.traverse((m) => { if (m.isMesh) { m.geometry.computeBoundingBox(); lvBox.union(m.geometry.boundingBox.clone().applyMatrix4(lvInv.clone().multiply(m.matrixWorld))); } });
    const run = (kind, fast, x) => {
      const S = { brick: [250, 65, 120, 12], cinder: [390, 188, 190, 10], block: [600, 250, 300, 3] }[kind];
      const s = new THREE.Vector3(S[0] * K, S[1] * K, S[2] * K), bedT = S[3] * K;
      const y = tc.terrain.heightAt(x, 0) + bedT + s.y / 2, p = new THREE.Vector3(x, y, 0), q = new THREE.Quaternion();
      const u = { type: 'unit', free: true, kind, row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT, s: s.toArray() };
      const J = new WT.LayJob(tc, null, u, { p, q, s, bedY: y - s.y / 2 - bedT / 2, bedT }, null, [], null, null, fast, false);
      const R = { kind, fast, hits: [], set: { peak: 0, flips: 0, at04: null, rise: 0 }, wob: [], bub: [], malletSeen: 0, buttSeen: 0, clear: 999, trim: false, sinkMm: 0 };
      let lastLean = 0, touch = null, low0 = null, wobPk = 0, wobMin = 0, prevHit = null, t = 0, workT = null;
      const corner = () => { const { p: pp, q: qq } = J._pose(); let m = Infinity; for (const sx of [-1, 1]) for (const sz of [-1, 1]) m = Math.min(m, new THREE.Vector3(sx * s.x / 2, -s.y / 2, sz * s.z / 2).applyQuaternion(qq).add(pp).y); return m; };
      for (let n = 0; n < 1200 && J.busy; n++) {
        const pre = J.phase === 'work' ? J.steps[J.si] : null, e0 = J.err && { ...J.err };
        J.update(dt); t += dt; g.update(1e-6, tc.camera.position);
        if (!J.busy) break;
        if (J.phase === 'set' || (J.phase === 'work' && workT === null && J.set)) {
          const L = J.set.lean, f = J._leanNow ?? 0; R.set.peak = Math.max(R.set.peak, Math.abs(f));
          if (Math.sign(f) !== Math.sign(lastLean) && Math.abs(f) > 1e-5 && Math.abs(lastLean) > 1e-5) R.set.flips++;
          if (Math.abs(f) > 1e-5) lastLean = f;
          if (J.set.touched && touch === null) { touch = t; low0 = corner(); }
          if (touch !== null) { R.set.rise = Math.max(R.set.rise, (corner() - low0) / K); if (t - touch >= 0.4 && R.set.at04 === null) R.set.at04 = Math.abs(f) * 1000; }
        }
        if (J.phase === 'work' && workT === null) workT = t;
        if (J.phase === 'trim' && !R.trim) { R.trim = true; R.tapSec = r2(t - workT); }
        if (g.show === 'mallet') R.malletSeen++; if (g.show === 'kbutt') R.buttSeen++;
        if (pre && pre.k === 'tap' && pre.hit && !pre._seen) {
          pre._seen = true;
          const e1 = J.err, d = (c) => Math.abs(e1[c] - e0[c]) / K;
          R.hits.push({ t: r2(t), at: pre.at, tool: pre.tool, amp: +pre.amp.toFixed(3), v: pre.tool === 'mallet' ? r2(2 * pre.amp / pre.down * Lm) : null, liftMm: pre.tool === 'mallet' ? Math.round(Lm * 1000 * Math.sin(pre.amp)) : Math.round(pre.amp / K),
            xFrac: r2(pre.pt[0] / s.x), side: Math.sign(new THREE.Vector3(pre.pt[0], 0, 0).applyQuaternion(q).dot(new THREE.Vector3(1, 0, 0).applyQuaternion(tc.camera.quaternion))), dH: +Math.max(d('x'), d('z')).toFixed(3), dY: +d('y').toFixed(3), tilt0: r2(e0.tilt * 1000), tilt1: r2(e1.tilt * 1000), read: !!prevHit && J.steps.slice(prevHit, J.si).some((x) => x.k === 'read') });
          prevHit = J.si + 1;
          R.sinkMm += Math.max(0, e0.y - e1.y) / K;
          if (J.lvOn) {
            // (the strike point to the level's near face, across the block)
            const side = J.lvSide0(), face = s.z / 2 - 16 * K - (lvBox.max.z - lvBox.min.z) / 2;
            R.hits.at(-1).toLevelMm = Math.round(Math.abs(side * face - pre.pt[2]) / K);
          }
        }
        if (J.wob) { const a = J._wobNow ?? 0; wobPk = Math.max(wobPk, a); wobMin = Math.min(wobMin, a); } else if (wobPk) { R.wob.push({ pk: r2(wobPk * 1000), under: r2(-wobMin / wobPk) }); wobPk = 0; wobMin = 0; }
        if (g.level.visible) {
          const b = (g.levelBubble.position.x - g.levelBubble0) * 1000;
          R.bub.push([r2(t), r2(b), J.phase === 'work' ? J.steps[J.si].k : J.phase]);
          if (g.show === 'mallet') {
            g.mallet.updateMatrixWorld(true); g.level.updateMatrixWorld(true); const inv = g.level.matrixWorld.clone().invert();
            for (let i = 0; i <= 10; i++) { const w = g.mallet.localToWorld(new THREE.Vector3(0, 0, -g.malletL * 0.75 * i / 10)).applyMatrix4(inv); R.clear = Math.min(R.clear, lvBox.distanceToPoint(w) * SC * 1000); }
          }
        }
      }
      const laid = tc.objects.all('unit').at(-1);
      R.errMm = laid ? +(new THREE.Vector3().fromArray(laid.p).distanceTo(p) / K).toFixed(3) : 99;
      R.workSec = R.tapSec ?? (workT === null ? null : r2(t - workT)); R.lvAfter = g.level.visible; R.sinkMm = r2(R.sinkMm); R.clear = Math.round(R.clear); R.set.peak = r2(R.set.peak * 1000); R.set.at04 = R.set.at04 == null ? null : r2(R.set.at04); R.set.rise = r2(R.set.rise);
      const B = R.bub; R.sec = r2(t);
      R.bubble = B.length ? { peak: r2(Math.max(...B.map((b) => Math.abs(b[1])))), end: r2(Math.abs(B.filter((b) => b[2] === 'read').at(-1)?.[1] ?? 99)) } : null;
      delete R.bub;
      return R;
    };
    return { block: [run('block', false, 0.1), run('block', false, 0.25), run('block', false, 0.4), run('block', false, 0.55)], cinder: run('cinder', false, 0.7), brick: run('brick', false, 0.85), course: run('block', true, 1.0) };
  });
  // (the owner 2026-12-22, over 416's 5,1 s a block — «намного медленнее, сделай быстрее … ставим блок на клей, прикладываем уровень, и по 1
  // удару киянкой сверху по левой и по правой части»)
  const B = o.block, BC = [...B, o.cinder];
  check('masonry — single blocks (417, the owner): set on the glue, the level put on, one tap over the left part, one over the right (the camera\'s left and right), the level off; ≤ 1,4 s in all (a cinder block with its mortar cut off ≤ 2), home exactly',
    BC.every((b) => b.hits.map((h) => h.at).join() === 'left,right' && b.hits[0].side < 0 && b.hits[1].side > 0 && b.sec <= (b.kind === 'cinder' ? 2 : 1.4) && b.bubble && !b.lvAfter && b.errMm < 0.01), JSON.stringify(BC.map((b) => ({ sec: b.sec, hits: b.hits.map((h) => [h.at, h.side]), err: b.errMm }))));
  check('…each tap ¼ of the length in, ≥ 30 mm off the level, the head at 2–4 m/s, lifted ≤ 160 mm; the handle ≥ 15 mm off the level; the bubble moves, ≤ 7 mm, and is back in its mark (≤ 1 mm) when the level is lifted',
    BC.every((b) => b.hits.every((h) => Math.abs(h.xFrac) >= 0.2 && Math.abs(h.xFrac) <= 0.3 && (h.toLevelMm ?? 0) >= 30 && h.v >= 2 && h.v <= 4 && h.liftMm <= 160) && b.clear >= 15 && b.bubble.peak >= 0.8 && b.bubble.peak <= 7 && b.bubble.end <= 1), JSON.stringify(BC.map((b) => ({ hits: b.hits, clear: b.clear, bubble: b.bubble }))));
  check('…set down with a list and rolled onto its bed once: peak 9–17 mrad, one change of side, its low edge never up off the bed (≤ 0,5 mm); a blow presses it in without ringing (no swing back over 10 %, peak ≤ 2,4 mrad)',
    BC.every((b) => b.set.peak >= 8.5 && b.set.peak <= 17 && b.set.flips === 1 && b.set.rise <= 0.5 && b.wob.length && b.wob.every((w) => w.under <= 0.1 && w.pk <= 2.4)), JSON.stringify(BC.map((b) => ({ set: b.set, wob: b.wob }))));
  check('…a brick: two taps of the trowel\'s butt (left, right), no mallet, no level, its mortar cut off, ≤ 1,5 s in all; a cinder block sinks 2–4 mm into its mortar and it is cut off; an aerated block ≤ 1,5 mm',
    o.brick.malletSeen === 0 && o.brick.buttSeen > 10 && o.brick.hits.map((h) => h.at).join() === 'left,right' && !o.brick.bubble && o.brick.trim && o.brick.sec <= 1.5 && o.brick.errMm < 0.01 && o.cinder.sinkMm >= 2 && o.cinder.sinkMm <= 4 && o.cinder.trim && B.every((b) => b.sinkMm <= 1.5),
    JSON.stringify({ brick: { ...o.brick, set: undefined, wob: undefined }, cinder: o.cinder.sinkMm, block: B.map((b) => b.sinkMm) }));
  check('…in a course: one quick tap, no level, home', o.course.hits.length === 1 && !o.course.bubble && o.course.errMm < 0.01, JSON.stringify(o.course));
  check('mallet and level: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2pv — the concrete is seen while it is poured (the owner 2026-12-22: «при заливке перекрытия … бетон не отображается»): right after a change of
// the masonry what follows from it waited for the hand to rest — the concrete too, all the time the finger held the hose. And a unit
// being set does not build the roofs, the facade and the fill again every frame (72 ms a frame in a big house)
if (want('2pv')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(() => { const r = window.__tc.renderer; window._render0 = r.render; r.render = () => {}; });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), SL = await import('/src/tools/slab.js'), LN = await import('/src/tools/lintels.js'), S = 1 / 1000 / 10.4651, MM = (v) => v * S, wv = tc.wallView, out = {};
    const gy = tc.terrain.heightAt(0, 0) / S, V = (x, y, z) => new THREE.Vector3(MM(x), MM(gy + y), MM(z));
    const wall = (x0, z0, x1, z1, rows, r0 = 0, kind = 'block') => { const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.round(len / 600), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux)), L = [];
      for (let r = r0; r < r0 + rows; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; L.push(tc.objects.add({ type: 'unit', kind, free: true, p: V(x0 + ux * s, 125 + r * 250, z0 + uz * s).toArray(), s: [MM(len / n - 2), MM(248), MM(300)], q: q.toArray(), bedT: MM(2) })); } return L; };
    const idOf = (r) => (typeof r === 'object' ? r.id : r);
    // a slab's formwork on four walls; a lintel's over an opening 1200; a run of U-blocks on a wall
    for (const sg of [-1, 1]) { wall(-1650, sg * 1500, 1650, sg * 1500, 6); wall(sg * 1500, -1350, sg * 1500, 1350, 6); }
    wall(2400, 0, 3600, 0, 5); wall(4800, 0, 6000, 0, 5); wall(-6000, 0, -4200, 0, 4); const U = wall(-6000, 0, -4200, 0, 1, 4, 'ublock');
    const spare = idOf(wall(-6000, 3000, -5400, 3000, 1)[0]);
    for (let k = 0; k < 3; k++) tc.simulate(0.05);
    const F = SL.findSlab(tc, V(0, 1500, 1500), null, null, 0), R = LN.placeLintelForm(tc, V(4200, 1250, 0), null, null);
    const slab = F?.rec && idOf(tc.objects.add({ ...F.rec, cage: true })), lint = R?.rec && idOf(tc.objects.add({ ...R.rec }));
    out.why = [!!F, R?.why]; for (let k = 0; k < 30; k++) tc.simulate(0.05);
    await new Promise((r) => setTimeout(r, 1000)); for (let k = 0; k < 4; k++) tc.simulate(0.05);
    tc.setTool('hose'); const h = tc.concreteTools.hose;
    const pour = (id, at) => {
      tc.poke(); const u = tc.objects.get(spare); tc.objects.remove(spare); tc.objects.add(u);   // (the masonry just changed, the hand at work)
      const v = at.clone(); tc.rig.goal.target.copy(v); tc.rig.goal.dist = 0.5; tc.rig.goal.pitch = 1.1; for (let k = 0; k < 120; k++) { tc.poke(); tc.simulate(1 / 30); }
      const n = v.clone().project(tc.camera), e = { clientX: (n.x + 1) / 2 * innerWidth, clientY: (1 - n.y) / 2 * innerHeight };
      h.down(at.clone(), e); const late = !!wv._late; let first = null;
      for (let k = 0; k < 60; k++) { tc.poke(); tc.simulate(1 / 60, 1 / 60); const own = wv.owner.fill; if (first === null && h.ch && Math.max(...h.ch.h) > 5 && wv.fill.visible && own.includes(id)) first = k; }
      const r = { late, held: h.state === 'work', got: h.uT?.id === id, mm: h.ch ? Math.round(Math.max(...h.ch.h)) : 0, firstFrame: first };
      h.up(); for (let k = 0; k < 600 && h.busy; k++) { tc.poke(); tc.simulate(1 / 30); } r.after = wv.owner.fill.includes(id); r.fill = +(tc.objects.get(id).fill || 0).toFixed(3); return r;
    };
    out.slab = pour(slab, V(0, 1500 + 100, 0)); out.lintel = pour(lint, V(4200, 1250 + 60, 0)); const u1 = tc.objects.get(idOf(U[1])); out.ublock = pour(u1.id, new THREE.Vector3(u1.p[0], u1.p[1] + MM(100), u1.p[2]));
    // a unit being set in the hand: the fill, the roofs and the facade are not built again with every frame of it
    let n = 0; for (const k of ['_buildFill', '_buildRoofs', '_buildFacades']) { const f = wv[k].bind(wv); wv[k] = (...a) => { n++; return f(...a); }; }
    tc.lastInput = -1e9; wv.live = { ...tc.objects.get(spare), id: undefined }; for (let k = 0; k < 20; k++) { wv.dirty = true; wv.update(); } out.heavy = n; wv.live = null; wv.dirty = true; wv.update(); wv.update(); out.heavyAfter = n;
    return out;
  });
  for (const k of ['slab', 'lintel', 'ublock']) check(`concrete seen while poured (${k}): the masonry just changed, the finger on the hose — on the picture as it comes in, and after`,
    o[k].late && o[k].held && o[k].got && o[k].mm > 5 && o[k].firstFrame !== null && o[k].firstFrame <= 10 && o[k].after, JSON.stringify([o[k], o.why]));
  check('a unit being set: 20 frames of it build the fill, the roofs, the facade 0 times; once it is laid — built', o.heavy === 0 && o.heavyAfter >= 3, JSON.stringify([o.heavy, o.heavyAfter]));
  check('concrete seen: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2gp — the owner's project 2026-12-12 (tests/fixtures/owner-gap.json.gz): the end of a block wall's two top courses by the cross wall under
// the upper slab — «в нижний ряд ровно заходит половинка, а в верхнем целый не влезет — должна вставать половинка, а по краям равномерно
// заполняться раствором»: the lower gap 304 mm (its course 14 mm higher than the slab's underside — went red), the upper ~406 mm to the slab's edge
if (want("2gp")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/owner-gap.json.gz')).blob(); await window.__tc.importProject(new File([b], 'owner.json.gz')); for (let k = 0; k < 6; k++) window.__tc.simulate(0.05); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, FB = await import('/src/tools/freeBrick.js'), K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, O = tc.objects, THREE = await import('three');
    const yaw = FB.boxOf(O.get(899)).yaw, at = (y, z) => { const r = FB.placeUnit(tc, 'block', new THREE.Vector3(740 * K, y * K, z * K), null, null, false, { yaw }); return r && { ok: r.ok, how: r.how, jt: r.jt, L: Math.round(r.s.x / K), H: Math.round(r.s.y / K), z: Math.round(r.p.z / K), top: Math.round((r.p.y + r.s.y / 2) / K), r }; };
    const low = at(4556, -4832), up = at(4809, -4580);
    // laid: their end joints and the gap under the slab drawn with mortar
    const lay = (q) => O.add({ type: 'unit', free: true, kind: 'block', row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT: q.r.bedT, s: q.r.s.toArray(), p: q.r.p.toArray(), q: q.r.q.toArray(), cut: true, jt: q.r.jt });
    // (laid by the hand under the slab: slid in from the side, its top never in the slab, the mallet not over it)
    const WT = await import('/src/tools/wallTool.js'), PH = await import('/src/world/physics.js'); await PH.loadPhysics();
    let slide = null;
    if (low?.ok) {
      const r = low.r, u = { type: 'unit', free: true, kind: 'block', row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT: r.bedT, s: r.s.toArray(), cut: true, jt: r.jt };
      const J = new WT.LayJob(tc, null, u, { p: r.p, q: r.q, s: r.s, bedY: r.bedY, bedT: r.bedT }, null, []);
      const slabLo = 4792, pts = [];
      for (let k = 0; k < 120 && J.busy; k++) { J.update(1 / 60); if (J.busy) { const { p } = J._pose(); pts.push([Math.hypot(p.x - r.p.x, p.z - r.p.z) / K, (p.y + r.s.y / 2) / K]); } }
      slide = { slid: !!J.slide, off0: Math.round(pts[0]?.[0] ?? 0), maxTop: Math.round(Math.max(...pts.map((q) => q[1]))), n: pts.length, laid: O.all('unit').some((q) => q.jt && Math.abs(q.p[2] / K + 4832) < 5), slabLo };
    }
    if (up?.ok) lay(up);
    const M = FB.mortarOf(O.all('unit'), (x, z) => FB.castSpansAt(tc, x, z)), near = (z0, z1, y0, y1) => M.filter((j) => Math.abs(j.x / K - 730) < 40 && j.z / K > z0 && j.z / K < z1 && j.y / K > y0 && j.y / K < y1);
    const ends = near(-5000, -4350, 4560, 5100).filter((j) => j.l / K < 80 && j.w / K > 250).map((j) => [Math.round(j.z / K), Math.round(j.l / K)]);
    const under = near(-4990, -4780, 4770, 4800).map((j) => [Math.round(j.h / K), Math.round(j.l / K)]);
    for (const q of [low, up]) if (q) delete q.r;
    return { low, up, ends, under, slide };
  });
  check('a gap a whole block does not go into, under the slab: cut to it (304 − 2 × 3 = 298 mm), cut down to 20 mm under the slab (packed: the realist)', o.low?.ok && o.low.how === 'fit' && Math.abs(o.low.L - 298) <= 1 && Math.abs(o.low.jt - 3) < 1 && o.low.top <= 4772 && o.low.top >= 4769, JSON.stringify(o.low));
  check('…the upper gap (~406 mm to the slab\'s edge): cut to it (~404 mm), glue joints 3 mm (always cut: the owner)', o.up?.ok && o.up.how === 'fit' && o.up.L >= 395 && o.up.L <= 410 && Math.abs(o.up.jt - 3) < 1, JSON.stringify(o.up));
  check('…their end joints drawn (4 × 3 mm), the 20 mm under the slab packed', o.ends.length >= 4 && o.ends.every((e) => e[1] <= 5) && o.under.some((u) => u[0] >= 18 && u[0] <= 22), JSON.stringify({ ends: o.ends, under: o.under }));
  check('…laid under the slab: slid in from the side (starts ≥ 300 mm off across the wall), its top never in the slab (≤ 2 mm under it … 20 mm gap), laid', o.slide?.slid && o.slide.off0 >= 300 && o.slide.maxTop <= o.slide.slabLo - 2 && o.slide.laid, JSON.stringify(o.slide));
  check('gap fill: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
// 2sw — the game's own cache (the owner, 2026-12-12: «почему всё загружается каждый раз? можно, чтобы загружались только изменения?»):
// sw.js keeps every file of files.json under its fingerprint; once kept, a load asks the server only for the page and the list; a file
// whose fingerprint changes is the only one fetched again
if (want("2sw")) {
  const { execSync } = await import('node:child_process'); execSync('node scripts/files-manifest.mjs .', { cwd: root });
  const { browser, page, errors } = await open(pw.chromium, '&sw=1', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page.on('console', (m) => { if (/^LV /.test(m.text())) console.log('     ' + m.text()); });
  const ready = async () => { await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 300000 }); await page.waitForTimeout(4000); };
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 60000 }).catch(() => {});
  const ctl = await page.evaluate(() => !!navigator.serviceWorker?.controller);
  await page.reload(); await ready();   // (this load goes through it: kept)
  const n0 = hits.length; await page.reload(); await ready();
  const third = hits.slice(n0).filter((p) => !/\/(index\.html)?$|files\.json$/.test(p));
  // (one file's fingerprint changed: only it again)
  const man = JSON.parse(fs.readFileSync(path.join(root, 'files.json'), 'utf8')); man.files['styles.css'] = 'changed00000'; fs.writeFileSync(path.join(root, 'files.json'), JSON.stringify(man));
  const n1 = hits.length; await page.reload(); await ready();
  const fourth = hits.slice(n1).filter((p) => !/\/(index\.html)?$|files\.json$/.test(p));
  const kept = await page.evaluate(async () => (await (await caches.open('tc-files')).keys()).length);
  execSync('node scripts/files-manifest.mjs .', { cwd: root });
  check('the game\'s cache: controlled; a load with everything kept asks the server only for the page and the list (0 other files)', ctl && third.length === 0, JSON.stringify({ ctl, third: third.slice(0, 10), n: third.length, kept }));
  check('…one file\'s fingerprint changed: only that file fetched again', fourth.length === 1 && fourth[0].endsWith('/styles.css'), JSON.stringify(fourth.slice(0, 10)));
  check('the game\'s cache: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}
if (want("2st")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/ibiza-2.json.gz')).blob(); await window.__tc.importProject(new File([b], 'ibiza-2.json.gz')); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, O = tc.objects, T = tc.terrain, MM = (v) => v / 1000 / 10.4651, THREE = await import('three');
    const SL = await import('/src/tools/slab.js'), B = await import('/src/tools/belt.js'), ST = await import('/src/world/stair.js'), CT = await import('/src/tools/concreteTools.js');
    const g = T.heightAt(MM(-9000), MM(9000));
    const ring = O.all('belt').find((b) => b.kind !== 'pool' && b.kind !== 'slab' && b.top - g > MM(3000) && B.beltContains(b, MM(0), MM(4171 - 150)));
    const F = SL.findSlab(tc, new THREE.Vector3(0, ring.top + ring.H - MM(20), MM(4021)), null, null, 0, { H: 300, bridge: 6000, cants: [[0, -1, 3000], [-1, 0, 2400]], within: [MM(-5000), MM(-2378), MM(4717), MM(4231)] });
    const fill = (r) => ({ ...r, lv: r.lv.map(() => r.H / MM(1)), sm: r.lv.map(() => 0.9), fill: 1 });
    const sl = O.add(fill(F.rec)); const Hh = SL.slabHole(O.get(sl.id), MM(-200), MM(2600), MM(3800), MM(3800), false); if (Hh.patch) O.update(sl.id, Hh.patch);
    O.update(sl.id, fill(O.get(sl.id)));
    tc.setTool('wall'); Object.assign(tc.settings, { wallKind: 'stair', stairKind: 'conc', stairStage: 'form', stairFlip: false }); tc.applySettings();
    const sw = tc.wallTool.stair, cx = MM(1800), cz = MM(3200), p = new THREE.Vector3(cx, T.heightAt(cx, cz), cz);
    const P = sw.plan(p), r = P.rec, N = ST.stairNums(r), b = O.get(sl.id), out = { why: P.why, note: P.note, n: N.n, h: +N.h.toFixed(1), g: N.g, w: r.w, k2: +(2 * N.h + N.g).toFixed(0) };
    // the top riser at the well's edge (one of its short sides), the foot on the floor's concrete
    const top = ST.stairPoint(r, N.L, N.H, 0), [s0, t0, s1, t1] = b.holes.at(-1).map((v) => v * b.c), [ts, tt] = [(top.x - b.o[0]) * b.u[0] + (top.z - b.o[1]) * b.u[1], -(top.x - b.o[0]) * b.u[1] + (top.z - b.o[1]) * b.u[0]];
    out.edge = Math.round(Math.min(Math.abs(ts - s0), Math.abs(ts - s1), Math.abs(tt - t0), Math.abs(tt - t1)) / MM(1));
    out.topY = Math.round((top.y - (b.top + b.H)) / MM(1)); out.floor = sw.floorAt(r.x + r.dir[0] * MM(300), r.z + r.dir[1] * MM(300), b.top) != null;
    out.dbg = { x: Math.round(r.x / MM(1)), z: Math.round(r.z / MM(1)), dir: r.dir, y0: Math.round((r.y0 - g) / MM(1)), fs: [0, 500, 1000, 2000, 3000, 4000, 5000].map((d) => { const y = sw.floorAt(r.x + r.dir[0] * MM(d), r.z + r.dir[1] * MM(d), b.top); return y == null ? null : Math.round((y - g) / MM(1)); }) };
    // the stages, as the finger would
    sw._form(P); tc.physJob?.finish(); const st = O.all('stair')[0]; out.form = !!st?.form;
    // (the slab over it still on its props: none of them through the flight)
    tc.wallView.dirty = true; for (let i = 0; i < 3; i++) tc.simulate(1 / 30);
    { const tl = tc.wallView.slabForm.tubeLo, m = new THREE.Matrix4(), q = new THREE.Vector3(); let on = 0, all = 0;
      for (let i = 0; i < tl.count; i++) { tl.getMatrixAt(i, m); q.setFromMatrixPosition(m); all++; const dx = q.x - r.x, dz = q.z - r.z, a = (dx * r.dir[0] + dz * r.dir[1]) / MM(1), bb = (dz * r.dir[0] - dx * r.dir[1]) / MM(1); if (a > -100 && a < N.L + 100 && Math.abs(bb) < r.w / 2 + 100) on++; }
      out.props = { all, on }; }
    tc.settings.stairStage = 'cage'; sw._cage(O.get(st.id)); tc.physJob?.finish(); out.cage = !!O.get(st.id).cage;
    out.bars = ST.stairBars(O.get(st.id)).length;
    // the hose's channel: by volume, bottom up — half the volume is below half the height (the waist and the lower steps)
    const ch = new CT.StairChannel(tc, O.get(st.id)); out.cap = +(ch.cap / 1000).toFixed(2);
    ch.pour(0, ch.cap / 2); out.halfFill = +ch.fillOf(ch.v).toFixed(2); const lp = ch.point(); out.landY = Math.round((lp.y - r.y0) / MM(1));
    ch.pour(0, ch.cap); ch.write(tc); out.fill = O.get(st.id).fill;
    // struck too early: refused; later: struck
    sw._strip(O.get(st.id)); out.early = !O.get(st.id).stripped;
    O.update(st.id, { pourT: tc.clock - 1e6 }); sw._strip(O.get(st.id)); tc.physJob?.finish(); out.stripped = !!O.get(st.id).stripped;
    // (the cage's numbers — the realist 391: chairs ≥ 4 per m², starters at both ends, the heel ≥ 80 mm, no feather edge)
    { const rr0 = O.get(st.id), N0 = ST.stairNums(rr0), ch = ST.stairChairs(rr0).length, area = N0.w / 1000 * (N0.L - N0.aF) / N0.cs / 1000, bars = ST.stairBars(rr0);
      out.chairs = +(ch / area).toFixed(1); out.starts = bars.filter((q) => q[3] === 'start').length; out.heel = Math.round(Math.max(0, ...ST.stairProfile(rr0).filter((q) => Math.abs(q[0] - N0.aF) < 1).map((q) => q[1])));
      // (the side boards 30 over each nosing; every telescopic prop 1,6–3,6 m)
      const F0 = ST.stairForm(rr0); out.sides = F0.filter((q) => q.kind === 'side').length; out.risersAfter = F0.filter((q) => q.kind === 'riser').length >= N0.n - 1; }
    // (the oak has 13 risers: on this 3,66 m storey — refused, said for what storey it is made; a ready one goes in only under a struck
    // slab; on a 3,0 m storey the timber one (18) fits, scaled ≤ ±10 %)
    O.remove(st.id); Object.assign(tc.settings, { stairKind: 'ready', stairModel: 'oak' }); out.oakWhy = sw.plan(p).why || null;
    Object.assign(tc.settings, { stairModel: 'wood', stairH: 3000 }); await sw.V.models.load('wood');
    const p2 = new THREE.Vector3(MM(-3500), T.heightAt(MM(-3500), MM(1000)), MM(1000));
    const R = sw.plan(p2), RN = ST.stairNums(R.rec); out.ready = { why: R.why, n: R.rec.n, h: Math.round(RN.h), g: RN.g, k2: Math.round(2 * RN.h + RN.g), kx: +(RN.g / 257).toFixed(3), ky: +(RN.H / 3000).toFixed(3) };
    sw._ready(R); tc.physJob?.finish(); const rr = O.all('stair')[0]; out.readyRec = rr?.kind === 'ready' && rr.model === 'wood';
    tc.wallView.stairs.update(O); const it = tc.wallView.stairs.items.get(rr.id); let bb = new THREE.Box3(); if (it) bb.setFromObject(it.g);
    out.readyTop = Math.round((bb.max.y - rr.y1) / MM(1)); out.readyBot = Math.round((bb.min.y - rr.y0) / MM(1));
    // (by its steps — the owner, 2026-12-12: the oak (13 risers, 207 mm, made for 2,69 m) on a 3,07 m storey: re-stepped to 16 × 192, not
    // stretched — its own height of a step ≤ 8 % off; the mesh from the floor to the storey; a steel spiral 15 → 17)
    { O.remove(rr.id); const ox = MM(-3500), oz = MM(-2500), po = new THREE.Vector3(ox, T.heightAt(ox, oz), oz);
      Object.assign(tc.settings, { stairModel: 'oak', stairH: 3070 }); await sw.V.models.load('oak');
      const Po = sw.plan(po); out.oak = { why: Po.why, n: Po.rec.n, h: Math.round(3070 / Po.rec.n) }; sw._ready(Po); tc.physJob?.finish();
      const ro = O.all('stair').at(-1); tc.wallView.stairs.update(O); const io = tc.wallView.stairs.items.get(ro.id); const bo = new THREE.Box3(); if (io) bo.setFromObject(io.g);
      let tris = 0; io?.g.traverse((m) => { if (m.isMesh && !m.material?.isMeshStandardMaterial === false) tris += m.geometry.attributes.position.count / 3; });
      out.oak.bot = Math.round((bo.min.y - ro.y0) / MM(1)); out.oak.top = Math.round((bo.max.y - ro.y1) / MM(1)); out.oak.tris = Math.round(tris); }
    // (a compact spiral in a 1,2 m wide well: its diameter to the well (≥ Ø1,0 m), not refused; said it is tight)
    { O.update(sl.id, { stripped: true }); Object.assign(tc.settings, { stairModel: 'spiral_steel' }); await sw.V.models.load('spiral_steel');
      const Ps = sw.plan(new THREE.Vector3(MM(1800), T.heightAt(MM(1800), MM(3200)), MM(3200))); out.spiral = { why: Ps.why, note: Ps.note, D: Ps.rec.D, n: Ps.rec.n }; }
    // (laid out by the radius, not scaled: its post as made (±1 mm), its outer edge moved in by exactly (Ø0 − Ø) / 2 (±5 mm) — the rail keeps its
    // section; the screw of its treads fitted within 1°)
    { const SS = await import('/src/world/stairSteps.js'), SM = await import('/src/world/stairModels.js'), M = SM.STAIR_MODELS.spiral_steel, src = sw.V.models.got.get('spiral_steel');
      const g2 = SS.restep(src, M, 17, 1000), rs = (root) => { let mn = Infinity, mx = 0; root.updateMatrixWorld(true); const v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); root.traverse((m) => { if (!m.isMesh) return; const P = m.geometry.attributes.position, mw = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mw); if (v.y < 0.3 || v.y > 2.3) continue; const r = Math.hypot(v.x, v.z); if (r < 0.1) mn = Math.max(mn === Infinity ? 0 : mn, r); mx = Math.max(mx, r); } }); return [mn, mx]; };   // (the post: its outer radius — a cut point on a facet lies on its chord)
      const [a0, b0] = rs(src), [a1, b1] = rs(g2); out.compact = { post: Math.round((a1 - a0) * 1000 * 10) / 10, edge: Math.round((b0 - b1) * 1000), want: Math.round((M.D * 1000 - 1000) / 2), theta: +(SS.spiralTheta(src, M) * 180 / Math.PI).toFixed(1) }; }
    return out;
  });
  const J = (v) => JSON.stringify(v);
  check('stairs: a touch in the well — the flight under it along its long side, the top riser at its edge (≤ 60 mm), level with the slab\'s top, on the floor; 2h + b 600–640, width to the well (auto)', !o.why && o.edge <= 60 && Math.abs(o.topY) <= 2 && o.floor && o.k2 >= 600 && o.k2 <= 640 && o.w >= 800 && o.w <= 1400 && o.n >= 15 && o.n <= 22, J(o));
  check('stairs: the slab over the flight still on its props — none of them through the flight', o.props.all > 20 && o.props.on === 0, J(o.props));
  check('stairs: formwork, then the cage (bars ≥ 100); the hose fills it by volume from the bottom up (half the volume — under half the height), full; struck only once it has the strength', o.form && o.cage && o.bars >= 100 && o.halfFill < 0.5 && o.halfFill > 0.25 && o.fill === 1 && o.early && o.stripped, J(o));
  check('stairs: the cage — chairs ≥ 4 per m², starters at both ends (2 bars × 2 legs × each bottom bar), the heel ≥ 80 mm; the side boards; the riser boards — a piece each', o.chairs >= 4 && o.starts >= 20 && o.heel >= 80 && o.sides === 2 && o.risersAfter, J({ chairs: o.chairs, starts: o.starts, heel: o.heel, sides: o.sides }));
  check('stairs: a ready one — its own count of steps, made to the storey (scaled ≤ ±10 %, rise ≤ 200, 2h + b 600–650): its bottom on the floor (±10 mm), its top step reaching the upper floor (the newel over it ≤ 1,6 m); ', o.ready && !o.ready.why && o.ready.h <= 200 && o.ready.k2 >= 600 && o.ready.k2 <= 650 && o.ready.kx >= 0.9 && o.ready.kx <= 1.12 && o.readyRec && Math.abs(o.readyBot) <= 10 && o.readyTop >= -20 && o.readyTop <= 1600, J(o));
  check('stairs: a ready one by its steps — the oak (13 × 207, made for 2,69 m) on 3,07 m: 16 × 192 (rise ≤ 200, its own ±8 %), not refused; re-stepped mesh from the floor (±10 mm) to the storey', o.oak && !o.oak.why && o.oak.n === 16 && Math.abs(o.oak.bot) <= 10 && o.oak.top >= -20 && o.oak.top <= 1600, J(o.oak));
  check('stairs: a compact spiral laid out by the radius — its post as made (±1 mm), its outer edge in by (Ø0 − Ø) / 2 (±5 mm)', o.compact && Math.abs(o.compact.post) <= 1 && Math.abs(o.compact.edge - o.compact.want) <= 5, J(o.compact));
  check('stairs: a compact spiral in a 1,2 m well — its diameter to the well (1,0–1,15 m), not refused, said tight', o.spiral && !o.spiral.why && o.spiral.D >= 1000 && o.spiral.D <= 1150 && /tight|тесно|sideways|боком/.test(o.spiral.note), J(o.spiral));
  check('stairs: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 2tr. A roof terrace on the «sail» (the owner, 2026-11-18: «максимально реалистично»): on stage 2's plot the sail cast — its
// concrete upstand on the free edges (200 wide, on the slab's own grid, never under a wall); the roof sees it as its parapet (the
// membrane turned up its face 400); the stone deck on pedestals level, under the upstand's top; the glass railing on its top; and
// a slab over a still-propped slab gets its props over the lower one's, line over line ----
if (want("2tr")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // (the plot where the «Ibiza» stage 2 film ended — the films are gone (build 389), the plot kept as this test's start)
  await page.evaluate(async () => { const b = await (await fetch('tests/fixtures/ibiza-2.json.gz')).blob(); await window.__tc.importProject(new File([b], 'ibiza-2.json.gz')); });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, O = tc.objects, T = tc.terrain, MM = (v) => v / 1000 / 10.4651, THREE = await import('three');
    const SL = await import('/src/tools/slab.js'), U = await import('/src/tools/upstand.js'), R = await import('/src/world/roof.js'), RL = await import('/src/world/railing.js'), B = await import('/src/tools/belt.js');
    const g = T.heightAt(MM(-9000), MM(9000));
    const ring = O.all('belt').find((b) => b.kind !== 'pool' && b.kind !== 'slab' && b.top - g > MM(3000) && B.beltContains(b, MM(0), MM(4171 - 150)));
    const F = SL.findSlab(tc, new THREE.Vector3(0, ring.top + ring.H - MM(20), MM(4021)), null, null, 0, { H: 300, bridge: 6000, cants: [[0, -1, 3000], [-1, 0, 2400]], within: [MM(-5000), MM(-2378), MM(4717), MM(4231)] });
    const fill = (r) => ({ ...r, lv: r.lv.map(() => r.H / MM(1)), sm: r.lv.map(() => 0.9), fill: 1 });
    const sail = O.add(fill(F.rec)); const Hh = SL.slabHole(O.get(sail.id), MM(-7100), MM(-1750), MM(-5300), MM(50), false); if (Hh.patch) O.update(sail.id, Hh.patch);
    const b = O.get(sail.id); O.update(b.id, fill(b));
    // a wall on the slab (the box's first course): no upstand under it
    const top = b.top + b.H, wall = O.add({ type: 'unit', kind: 'block', free: true, p: [MM(2000), top + MM(128), MM(-2168)], s: [MM(3000), MM(250), MM(300)], q: [0, 0, 0, 1] });
    // (walls still to come — a film's box: its footprint given, the upstand stops at it — the realist: it was cast through the box's
    // first courses)
    const skipR = [MM(-1000), MM(2600), MM(1000), MM(4300)], Us = U.findUpstand(tc, O.get(b.id), { skip: [skipR] });
    let inSkip = 0; { const ms = B.plan(Us.rec).mask; for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) { if (!ms[j * b.ni + i]) continue; const [x, z] = B.toWorld(b, (i + 0.5) * b.c, (j + 0.5) * b.c); if (x > skipR[0] && x < skipR[2] && z > skipR[1] && z < skipR[3]) inSkip++; } }
    const Up = U.findUpstand(tc, O.get(b.id), { spoutNear: [MM(-6640), MM(-3500)], spoutY: 190 }), m = B.plan(Up.rec).mask, P = B.plan(O.get(b.id));
    // (the overflow by the drain: square to the free face, 30–50 over the membrane there; the starters' legs at the faces (cover 40), none doubled)
    const sp = Up.rec.spout, spOk = !!sp && Math.abs(Math.hypot(sp.nx, sp.nz) - 1) < 1e-3 && Math.abs(sp.y / MM(1) - 55 - 190 - 40) < 2;
    let minSt = Infinity; { const legs = Up.rec.starters.filter((q) => Math.abs(q[0] - q[3]) < 1e-9 && Math.abs(q[2] - q[5]) < 1e-9); for (let i = 0; i < legs.length; i++) for (let k = i + 1; k < legs.length; k++) minSt = Math.min(minSt, Math.hypot(legs[i][0] - legs[k][0], legs[i][2] - legs[k][2])); }
    const starters = Up.rec.starters.length, spout = spOk, minStarter = Math.round(minSt / MM(1)), chOver = new B.BeltChannel(tc, { ...Up.rec, id: -5 }).over;
    // (each upstand cell within 2 cells (200) of a cell that is not the slab; none under the wall)
    let far = 0, underWall = 0; const ni = b.ni, nj = b.nj;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { if (!m[j * ni + i]) continue; let near = false; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, e = j + dj; if (a < 0 || e < 0 || a >= ni || e >= nj || !P.mask[e * ni + a]) near = true; } if (!near) far++;
      const [x, z] = B.toWorld(b, (i + 0.5) * b.c, (j + 0.5) * b.c); if (Math.abs(x - MM(2000)) < MM(1500) && Math.abs(z - MM(-2168)) < MM(150)) underWall++; }
    const up = O.add(fill(Up.rec));
    const area = R.roofArea(O.get(b.id), O.all('unit'));
    const [i0, j0, i1, j1] = area.bbox, c = b.c, all = [[i0 * c, j0 * c, i1 * c, j1 * c]], cells = [];
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (area.on(i, j)) cells.push(j * ni + i);
    O.add({ type: 'roof', slab: b.id, mem: 'graphite', cop: 'ral9003', vap: all, xps: all, wedge: all, memS: all, copS: [], grav: [], deck: cells });
    const grp = R.buildRoof(O.get(b.id), O.all('unit'), O.all('roof').find((r) => r.slab === b.id), null);
    // the membrane's turn-up: its highest point over the slab's top
    let upMax = 0; grp.traverse((q) => { if (q.isMesh && q.material?.color && !q.material.map) { const a = q.geometry.attributes.position; for (let k = 0; k < a.count; k++) upMax = Math.max(upMax, a.getY(k) - top); } });
    // the railings on the upstand
    let rails = 0, onUp = 0; for (const r of RL.slabRuns(O.get(b.id))) { const G = RL.findRail(tc, new THREE.Vector3((r.a[0] + r.b[0]) / 2, r.y, (r.a[1] + r.b[1]) / 2)); if (G && !G.why) { rails++; if (Math.abs((G.rec.up || 0) - Up.rec.H) < MM(1)) onUp++; } }
    // props over props: a slab 3 m over this one, propped while this one is still propped
    const floor = (x, z) => top;
    const lowF = SL.slabForm(O.get(b.id), (x, z) => T.heightAt(x, z));
    const hi = { ...O.get(b.id), id: 999999, top: b.top + MM(3300) };
    const hiF = SL.slabForm(hi, floor, lowF.props);
    let off = 0, bad = []; for (const p of hiF.props) { let d = Infinity; for (const q of lowF.props) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); off = Math.max(off, d); if (d > MM(5)) bad.push(B.toFrame(b, p[0], p[1]).map((v) => Math.round(v / MM(1)))); }
    return { inSkip, starters, spout, minStarter, chOver, n: Up.n, far, underWall, terrace: area.terrace, upMax: Math.round(upMax / MM(1)), deckY: Math.round(grp.userData.deckY ?? -1), upH: Math.round(Up.rec.H / MM(1)), rails, onUp, props: hiF.props.length, low: lowF.props.length, off: Math.round(off / MM(1)), bad: bad.slice(0, 6), lowS: [...new Set(lowF.props.map((q) => Math.round(B.toFrame(b, q[0], q[1])[0] / MM(1))))] };
  });
  check('terrace: the upstand on the slab\'s free edges only (within 200 of its edge, none under a wall on it or one still to come); the roof sees it', o.n > 200 && o.far === 0 && o.underWall === 0 && o.inSkip === 0 && o.terrace, JSON.stringify(o));
  check('terrace: the upstand on starter bars (U-bars every ≤ 250, never two closer than 100), an overflow spout by the drain square to its face 40 over the membrane; its concrete never stands over its boards', o.starters > o.n / 10 && o.minStarter >= 100 && o.spout && o.chOver === 0, JSON.stringify(o));
  check('terrace: the membrane turned up the upstand 400; the deck on pedestals level, ≥ 50 under the upstand\'s top; the glass railing on its top', o.upMax >= 390 && o.upMax <= 460 && o.deckY > 250 && o.deckY <= o.upH - 50 && o.rails > 0 && o.onUp === o.rails, JSON.stringify(o));
  check('slab over a propped slab: its props over the lower ones, line over line (≤ 5 mm)', o.props > 20 && o.off <= 5, JSON.stringify(o));
  check('terrace: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2lv. The first level (the owner, 2026-12-22: «открыта сначала только 1 локация, строить там нужно небольшой дом, на определённый
// бюджет»): a plot of its own (the free building untouched), bought; a whole house built by the game's records, stage by stage — each stage
// turns «done» only when it is, the money goes down as the foreman reckoned, a mistake costs the star; saved, opened again; handed over ----
if (want("2lv")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ready = async () => { await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 }).catch(async (e) => { console.log('   not ready:', JSON.stringify(await page.evaluate(() => [document.querySelector('#loading .sub')?.textContent, localStorage.getItem('tc-boot') || Object.entries(localStorage).filter(([k]) => k.length < 20).map(([k, v]) => k + '=' + v.slice(0, 120)).join(' ')])), errors.slice(0, 3)); throw e; }); await page.evaluate(() => { window.__tc.renderer.render = () => {}; }); };
  await page.evaluate(async () => { const tc = window.__tc; tc.renderer.render = () => {}; tc.objects.add({ type: 'siteprop', kind: 'cones', x: 0.5, z: 0.5, yaw: 0, mine: 1 }); await tc.saveNow(true); tc.levels.choose(); });
  const cards = await page.evaluate(() => [document.querySelectorAll('.lv-card').length, document.querySelectorAll('.lv-card.soon').length, document.querySelectorAll('.lv-screen [data-go]').length]);
  await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.click('.lv-screen [data-go=career]')]); await ready();
  const sale = await page.evaluate(() => { const tc = window.__tc; return { mine: tc.objects.all().some((o) => o.mine), sign: !!tc.scene.getObjectByName('for-sale'), sheet: !!document.querySelector('.lv-buy'), place: tc.backdrop.mode, outline: tc.objects.all('outline').length }; });
  await page.click('.lv-buy .lv-main');
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), C = await import('/src/core/levelChecks.js'), CF = await import('/src/config.js'), BT = await import('/src/tools/belt.js'), V = THREE.Vector3, M = 1 / CF.MODEL_SCALE, MM = M / 1000, t = tc.terrain, O = tc.objects, need = tc.levels.def.need, out = { start: tc.budget.money, steps: [], cost: [] };
    const act = (n, f) => tc.journal.act(n, {}, tc.clock, f), money = () => Math.round(tc.budget.money); let m0 = money();
    const step = (n) => { const r = C.check(tc, need), m = money(); out.steps.push([n, ['mark', 'earth', 'found', 'walls', 'roof', 'open'].map((k) => (r[k].ok ? 1 : 0)).join('')]); out.cost.push([n, m0 - m]); m0 = m; out.last = r; console.log('LV ' + n + ' ' + Math.round(performance.now() / 1000)); return r; };
    step('bare');
    const x0 = -4.1 * M, x1 = 4.1 * M, z0 = -3.1 * M, z1 = 3.1 * M; let oid; act('mark', () => { oid = O.add({ type: 'outline', kind: 'rect', x0, z0, x1, z1, depth: 350 / CF.MODEL_SCALE }).id; }); step('mark');
    const each = (f) => { for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (x >= x0 && x <= x1 && z >= z0 && z <= z1) f(iz * t.nx + ix); } t.markAll(); };
    const L = t.lH.length / t.nat.length;
    act('dig', () => each((i) => { t.nat[i] = t.orig[i] - 350 * MM; t.loose[i] = 0; t.lN[i] = 0; })); step('dig');
    act('bed', () => each((i) => { t.lN[i] = 2; t.lM[i * L] = CF.M_SAND; t.lH[i * L] = 150 * MM; t.lM[i * L + 1] = CF.M_G5; t.lH[i * L + 1] = 100 * MM; t.loose[i] = 250 * MM; })); act('plate', () => { each((i) => { t.comp[i] = 1; }); }); step('bed');
    tc.formTool.setMode('outline'); tc.formTool.formAround(O.get(oid)); for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30); step('boards');
    const e = { clientX: 0, clientY: 0 }; tc.setTool('rebar'); tc.rebarTool.setMode('cage'); await (await import('/src/world/physics.js')).loadPhysics(); tc.rebarTool.down(new V(0, t.heightAt(0, 0), 0), e); for (let i = 0; i < 900 && (tc.physJob || i < 30); i++) tc.simulate(1 / 30); out.cages = O.all('cage').map((c) => c.outlineId === oid); step('cage');
    act('pour', () => each((i) => { t.conc[i] = 250 * MM; t.cTime[i] = tc.clock; })); step('slab');
    const top = t.heightAt(0, 0), hx = 4 * M - 150 * MM, hz = 3 * M - 150 * MM, y0 = top + 20 * MM;
    act('dpc', () => { for (const [a, b] of [[[-4 * M, hz], [4 * M, hz]], [[-4 * M, -hz], [4 * M, -hz]], [[hx, -3 * M], [hx, 3 * M]], [[-hx, -3 * M], [-hx, 3 * M]]]) O.add({ type: 'dpc', a, b, y: top, w: 400 }); });
    // the walls: 11 courses of blocks bonded at the corners, the openings left (a door, three windows), the lintels over them
    const ops = [['door1', 0, 1, 1000, 2100, 0], ['pvc2', -2.2, -1, 1500, 1400, 900], ['pvc2', 2.2, -1, 1500, 1400, 900], ['pvc2', 0, 0, 1500, 1400, 900]], q90 = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
    const place = (kind, w, hh, sill) => (kind[1] === 0 && kind[2] === 0 ? { x: hx, z: 0, yaw: Math.PI / 2, side: 'e' } : { x: kind[1] * M, z: kind[2] * hz, yaw: 0, side: kind[2] > 0 ? 's' : 'n' });
    const holes = ops.map((o1) => ({ ...place(o1), key: o1[0], w: o1[3], h: o1[4], sill: o1[5] })); let blocks = 0; const units = [];
    for (let r = 0; r < 11; r++) { const y = y0 + (r * 253 + 125) * MM, odd = r % 2;
      for (const [side, sg] of [['s', 1], ['n', -1], ['e', 1], ['w', -1]]) { const alongX = side === 's' || side === 'n', full = alongX ? !odd : odd, half = ((alongX ? 4000 : 3000) - (full ? 0 : 300)) * MM; let s = -half, len = 600 * MM;
        while (s < half - 40 * MM) { let l = Math.min(len, half - s); len = 600 * MM; const c = s + l / 2; let a = s, b = s + l; for (const h of holes) if (h.side === side) { const at = alongX ? h.x : h.z, h0 = at - h.w / 2 * MM, h1 = at + h.w / 2 * MM, yb = y0 + h.sill * MM, yt = yb + h.h * MM; if (y + 100 * MM > yb && y - 100 * MM < yt) { if (a >= h0 - 1e-6 && b <= h1 + 1e-6) { a = b = 0; break; } if (a < h0 && b > h0) b = h0; else if (a < h1 && b > h1) a = h1; } }
          if (b - a > 60 * MM) { const k = (a + b) / 2; units.push({ type: 'unit', kind: 'block', free: true, row: r, i: 0, p: alongX ? [k, y, sg * hz] : [sg * hx, y, k], s: [b - a - 3 * MM, 250 * MM, 300 * MM], q: alongX ? [0, 0, 0, 1] : q90, bedT: 3 * MM }); blocks++; } s += l; void c; } } }
    for (let i = 0; i < Math.ceil(blocks / 36); i++) tc.budget.buy('block'); out.pallets = O.all('stock').length; out.blocks = blocks;
    const half = units.slice(0, units.length / 2); act('lay', () => { for (const u of half) O.add(u); }); step('half the walls'); act('lay', () => { for (const u of units.slice(units.length / 2)) O.add(u); });
    act('lintels', () => { for (const h of holes) O.add({ type: 'unit', kind: 'lintel', lintel: true, free: true, p: [h.x, y0 + (h.sill + h.h + 60) * MM, h.z], s: [(h.w + 500) * MM, 120 * MM, 300 * MM], q: h.yaw ? q90 : [0, 0, 0, 1] }); }); step('walls');
    const wt = y0 + 11 * 253 * MM, ring = BT.findBelt(tc, new V(-2 * M, wt, hz), null, null), br = ring?.rec || ring?.belt || ring; out.belt = br && Object.keys(br).join().slice(0, 120);
    let bid; if (br?.mask) { act('belt', () => { bid = O.add({ ...br, id: undefined }).id; }); act('beltcage', () => { const c = BT.beltCage(O.get(bid)); O.add({ type: 'cage', beltId: bid, ...c }); }); act('beltpour', () => { const b = O.get(bid); O.update(bid, { lv: b.lv.map(() => b.H / MM), fill: 1, pourT: tc.clock, stripped: true }); }); } step('ring beam');
    const PT = await import('/src/tools/pitchedTool.js'), H = PT.findHouse(tc, new V(0, wt, hz)); out.house = !!H; let rid; if (H) { act('plate', () => { rid = O.add({ type: 'proof', ...H, ...tc.wallTool.proof.opts(null), po: 0, done: { plate: true } }).id; }); let d = { plate: true }; for (const k of ['joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim']) { d = { ...d, [k]: true }; act('proof-' + k, () => O.update(rid, { done: d })); if (k === 'frame') step('rafters'); } } step('roof');
    act('win', () => { for (const h of holes) O.add({ type: 'window', key: h.key, col: 'white', w: h.w, h: h.h, t: 300, x: h.x, y: y0 + h.sill * MM, z: h.z, yaw: h.yaw }); }); step('windows');
    tc.levels.refresh(true); out.stars = tc.levels.stars(); out.q = out.last.q; out.money = money(); out.ready = document.getElementById('task').classList.contains('ready');
    const t0 = performance.now(); C.check(tc, need); out.ms = Math.round(performance.now() - t0);
    // (the mistakes: the damp course taken out, the lintels, the ring beam's cage, the slab's, the joints one over another)
    const without = (f) => { const snap = O.toJSON(); f(); const r = C.check(tc, need); O.load(snap); return r; };
    out.wrong = { dpc: without(() => O.all('dpc').forEach((r) => O.remove(r.id))).q.dpc, lintel: without(() => { O.all('unit').filter((u) => u.lintel).forEach((r) => O.remove(r.id)); }).q.lintel, belt: without(() => O.all('cage').filter((c) => c.beltId === bid).forEach((c) => O.remove(c.id))).q.belt, rebar: without(() => O.all('cage').filter((c) => c.outlineId === oid).forEach((c) => O.remove(c.id))).q.rebar,
      bond: without(() => { const T = 600 * MM; for (const u of O.all('unit')) if (!u.lintel && Math.abs(u.q[1]) < 0.1) O.update(u.id, { p: [Math.round((u.p[0]) / T) * T, u.p[1], u.p[2]] }); }).q.bond };
    await tc.saveNow(true); return out;
  });
  if (process.env.LV_LOG) console.log('   built', JSON.stringify({ ...o, last: undefined }));
  // opened again: the level as it was (the compaction too); then back to the free building — as it was left
  await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.evaluate(() => { setTimeout(() => location.reload(), 50); })]); await ready();
  const again = await page.evaluate(() => { const tc = window.__tc; tc.levels.refresh(true); return { ready: document.getElementById('task').classList.contains('ready'), q: tc.levels.st?.q, money: Math.round(tc.budget.money), name: document.getElementById('task').textContent }; });
  // sold: a mistake takes its share off the price; the money in the account; the next plot — a bigger house, on its own site
  const sold = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, LV = await import('/src/core/levels.js'), q = {}, P = LV.priceOf(l.def, l.st), bad = LV.priceOf(l.def, { ...l.st, q: { ...l.st.q, dpc: false, belt: false } });
    q.price = P.total; q.less = P.total - bad.total; q.money = Math.round(tc.budget.money); l.finish(); q.sheet = document.querySelector('.lv-screen h2')?.textContent; document.querySelector('.lv-screen [data-a=sell]').click(); q.c = LV.career(); q.card = document.getElementById('task').textContent; q.sign = !!tc.scene.getObjectByName('for-sale');
    l.sell(P, [true, true, true]); q.twice = LV.career().cash; await tc.saveNow(true); return q; });
  await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.click('.lv-buy [data-a=next]')]); await ready();
  const next = await page.evaluate(() => { const tc = window.__tc, l = tc.levels, d = l.def, q = { slot: localStorage.getItem('tc-slot'), size: d.size.join('x'), units: tc.objects.all('unit').length, sheet: document.querySelector('.lv-buy .lv-left')?.textContent }; document.querySelector('.lv-buy .lv-main').click(); q.budget = tc.budget.money; q.cash = JSON.parse(localStorage.getItem('tc-career')).cash; return q; });
  await page.evaluate(() => window.__tc.levels.choose()); await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.click('.lv-screen [data-go=free]')]); await ready();
  const free = await page.evaluate(() => { const tc = window.__tc; const r = { mine: tc.objects.all().some((q) => q.mine), units: tc.objects.all('unit').length, level: tc.objects.all('level').length, card: document.getElementById('task').hidden, money: tc.budget.on }; tc.levels.choose(); r.menu = document.querySelector('.lv-screen .lv-left')?.textContent; return r; });
  console.log('   level', JSON.stringify({ cards, sale, ...o, last: undefined, again, sold, next, free }));
  check('two modes: the career and the free building; the plot for sale: bare, on the street, a board; the free building not in it', cards.join() === '7,2,2' && !sale.mine && sale.sign && sale.sheet && sale.place === 'street' && sale.outline === 0 && o.start === 20000, JSON.stringify([cards, sale, o.start]));
  const at = Object.fromEntries(o.steps); check('level 1: each stage done when it is done, not before; the rafters are no roof, half the walls no walls', at.bare === '000000' && at.mark === '100000' && at.dig === '100000' && at.bed === '110000' && at.cage === '110000' && at.slab === '111000' && at['half the walls'] === '111000' && at.walls === '111100' && at.rafters === '111100' && at.roof === '111110' && at.windows === '111111', JSON.stringify(o.steps));
  check('level 1: a house built right — three stars; the foreman\'s estimate holds: $11 000–16 500 of the 18 000', o.stars.every(Boolean) && o.ready && Object.values(o.q).every((v) => v === true) && 18000 - o.money > 11000 && 18000 - o.money < 16500, JSON.stringify([o.stars, o.q, o.money, o.cost]));
  check('level 1: a mistake is found: no damp course, no lintels, no rebar in the ring beam, none in the slab, joint over joint', Object.values(o.wrong).every((v) => v === false), JSON.stringify(o.wrong));
  check('level 1: opened again as it was (the compaction too)', again.ready && Object.values(again.q).every((v) => v === true) && again.money === o.money, JSON.stringify(again));
  check('career: the house sold — at a profit, two mistakes take 8 % off it, once only; the money in the account', sold.price > 30000 && Math.abs(sold.less - (sold.price - 10000) * 0.08) < 11 && sold.c.cash === sold.money + sold.price && sold.twice === sold.c.cash && sold.c.sold[0].profit === sold.c.cash - 30000 && sold.c.sold[0].profit > 4000 && sold.sign && sold.c.n === 2 && !sold.c.site, JSON.stringify(sold));
  check('career: the next plot — a bigger house, bare, bought from the account', next.slot === 'c2' && next.size === '7x10' && next.units === 0 && next.budget === sold.c.cash - 14000 && next.cash === 0, JSON.stringify(next));
  check('the free building — as it was left; its menu tells the money of the site', free.mine && free.units === 0 && !free.level && free.card && !free.money && free.menu === `$${next.budget.toLocaleString('en-US')}`, JSON.stringify(free));
  check('level 1: the plot looked over in ≤ 60 ms', o.ms <= 60, String(o.ms));
  check('levels: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  // in English (the owner, 2026-12-22: «сразу делай на 2 языках»): every screen of it — no Russian letter left (its own texts are not in the dictionary)
  const E = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }, 'en-US');
  await E.page.evaluate(() => { localStorage.setItem('tc-slot', 'l1'); setTimeout(() => location.reload(), 50); }); await E.page.waitForNavigation({ timeout: 90000 }); await E.page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 });
  const en = await E.page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, left = [], seen = [], ok = { ok: true, k: 1 }, no = { ok: false, k: 0.4 }, keys = ['mark', 'earth', 'found', 'walls', 'roof', 'open'], rules = ['compact', 'rebar', 'dpc', 'bond', 'lintel', 'belt'];
    tc.renderer.render = () => {}; const scan = (n, el) => { const t = el ? el.outerHTML : ''; seen.push([n, (el?.textContent || '').length]); const m = t.match(/[А-Яа-яЁё][^<"]*/); if (m) left.push([n, m[0].slice(0, 60)]); };
    scan('sale', document.querySelector('.lv-buy')); document.querySelector('.lv-buy .lv-main').click(); clearTimeout(l._t); l.refresh = () => {};
    for (let i = 0; i <= 6; i++) { l.st = { plan: 48, q: Object.fromEntries(rules.map((r, k) => [r, k % 2 ? false : true])) }; keys.forEach((k, n) => { l.st[k] = n < i ? ok : no; }); if (i > 5) { l.st.facade = no; l.show(true); scan('panel facade', document.getElementById('task-panel')); l.st.facade = ok; l.st.q.fmesh = false; } l.show(true); scan('panel ' + i, document.getElementById('task-panel')); scan('card ' + i, document.getElementById('task')); }
    l.st.q = Object.fromEntries(rules.map((r) => [r, false])); l.show(false); l.inspect(); scan('walk', document.querySelector('.lv-walk')); await new Promise((r) => setTimeout(r, 1200)); scan('walk found', document.querySelector('.lv-walk')); document.querySelector('.lv-walk .lv-ghost').click(); scan('over', document.querySelector('.lv-screen')); l.choose(); for (const b of document.querySelectorAll('.lv-screen [data-again]')) b.click(); scan('choice', document.querySelector('.lv-screen')); document.querySelector('.lv-screen .icon').click(); l.finish(); document.querySelector('.lv-screen [data-a=sell]').click(); scan('sold', document.querySelector('.lv-buy')); l._draw(); scan('sold card', document.getElementById('task')); scan('menu', document.getElementById('open-levels'));
    l.refuse('budget'); scan('toast', document.getElementById('toast')); l.refuse('import'); scan('toast 2', document.getElementById('toast')); return { left, empty: seen.filter((q) => !q[1]).map((q) => q[0]), n: seen.length };
  });
  check('levels in English: the plot for sale, the task at every stage, the sale, the choice, the notes — no Russian left', en.left.length === 0 && en.empty.length === 0 && en.n >= 21, JSON.stringify(en));
  // (a site begun in 421, before there was an account: taken in; then this plot over again — bare, for sale, the money back)
  const old = await E.page.evaluate(() => { localStorage.removeItem('tc-career'); document.querySelector('.lv-screen, .lv-buy')?.remove(); window.__tc.levels.mount(); return JSON.parse(localStorage.getItem('tc-career')); });
  await Promise.all([E.page.waitForNavigation({ timeout: 90000 }), E.page.evaluate(() => { setTimeout(() => window.__tc.levels.siteOver(), 50); })]); await E.page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 });
  const over = await E.page.evaluate(() => ({ c: JSON.parse(localStorage.getItem('tc-career')), slot: localStorage.getItem('tc-slot'), sale: !!document.querySelector('.lv-buy .lv-main'), level: window.__tc.objects.all('level').length }));
  check('career: a site begun in 421 taken in; the plot over again — for sale, the money back', old.site?.before === 30000 && old.n === 1 && over.c.cash === 30000 && !over.c.site && over.slot === 'l1' && over.sale && over.level === 0, JSON.stringify([old, over]));
  await E.browser.close();
}
// ---- 2jb, 2jc. Short jobs beside the career (the owner, 2026-12-22: «параллельно гаражи, ещё что-то»): a neighbour's plot ready for the work,
// the work done by the game's own tools and records, each stage done when it is; the mistakes; the pay — to the account, or to the
// house being built, where an undo never takes it back; both languages ----
const JOB_ARGS = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
const jobRun = async (kind, site, lv = 1) => {
    const { browser, page, errors } = await open(pw.chromium, '', JOB_ARGS);
    const ready = async () => { await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 }); await page.evaluate(() => { window.__tc.renderer.render = () => {}; }); };
    const go = async (f, a) => { await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.evaluate(f, a)]); await ready(); };
    if (site) { await go(() => { localStorage.setItem('tc-slot', 'l1'); setTimeout(() => location.reload(), 30); }); await page.evaluate(() => { document.querySelector('.lv-buy .lv-main').click(); }); }
    await page.evaluate(() => window.__tc.levels.choose()); const cards = await page.evaluate(() => document.querySelectorAll('.lv-card.job [data-take]').length);
    if (lv > 1) await page.evaluate(([k, n]) => { const l = window.__tc.levels, c = JSON.parse(localStorage.getItem('tc-career')) || { cash: 30000, n: 1, site: null, sold: [] }; localStorage.setItem('tc-career', JSON.stringify({ ...c, jobs: { [k]: n - 1 } })); l.choose(); }, [kind, lv]);
    await go((k) => { setTimeout(() => document.querySelector(`[data-take=${k}]`).click(), 30); }, kind);
    const o = await page.evaluate(async (kind) => {
      const tc = window.__tc, J = await import('/src/core/jobs.js'), THREE = await import('three'), CF = await import('/src/config.js'), BT = await import('/src/tools/belt.js'), BL = await import('/src/world/blind.js'), F2 = await import('/src/world/fence2.js'), M = 1 / CF.MODEL_SCALE, MM = M / 1000, O = tc.objects, d = tc.levels.def, t = tc.terrain, out = { adv: tc.budget.money, plan: d.plan, steps: [], slot: localStorage.getItem('tc-slot') };
      if (kind === 'garage') {   // (the client's masonry, every size: whole at the openings, no scraps, bonded; the ramp to the garage)
        const CH = await import('/src/core/clientHouse.js'), bad = []; for (const job of ['blind', 'garage']) for (const lv of [1, 2, 3]) { const c = CH.courses(J.siteOf(J.jobOf({ kind: job, lv }))); for (const b of c) { const n = [job + lv, b.side, b.r, Math.round(b.a), Math.round(b.b)].join(), L = b.b - b.a; if (L < 149.9 || L > 600.1) bad.push('len ' + n); for (const u of c) if (u.side === b.side && u.r === b.r - 1) for (const x of [b.a, b.b]) if (c.some((q) => q.side === b.side && q.r === b.r && (x === b.a ? Math.abs(q.b - x) < 1 : Math.abs(q.a - x) < 1)) && Math.min(Math.abs(u.a - x), Math.abs(u.b - x)) < 99) bad.push('bond ' + n); } } out.bad = bad.slice(0, 9);
        const h = []; for (let k = 0; k < 160; k++) h.push(t.heightAt(1 * M, (-(d.q.size[1] / 2) + 0.2 - k * 0.012) * M) / MM); out.stepMax = +Math.max(...h.map((v, i) => (i ? Math.abs(v - h[i - 1]) : 0))).toFixed(1); out.rise = Math.round(h[0] - h.at(-1)); }
      const act = (n, f) => tc.journal.act(n, {}, tc.clock, f), chk = () => J.checkJob(tc, d), step = (n) => { const r = chk(); out.steps.push([n, d.stages.map(([k]) => (r[k].ok ? 1 : 0)).join('')]); return (out.last = r); }, sim = () => { for (let i = 0; i < 3000 && (tc.physJob || i < 4); i++) tc.simulate(1 / 20); };
      const without = (f) => { const snap = O.toJSON(); f(); const r = chk(); O.load(snap); return r; }; out.wrong = {}; step('bare');
      if (kind === 'fence') {
        const FT = tc.wallTool.fence, e = { clientX: 0, clientY: 0 }, h = d.q.len / 2 * M, cx = d.q.cx * M, p = (x) => new THREE.Vector3(cx + x, t.heightAt(0, J.FRONT), J.FRONT + 0.2 * M);
        tc.levels.refresh(true); tc.levels.show(true); out.marks = !!tc.scene.getObjectByName('line-ends'); document.querySelector('#task-panel .lv-go[data-go]').click(); out.cord = FT.cord && FT.L === 'line'; out.camp = O.all('siteprop').length;
        FT.drag = { L: 'cord', trail: [[cx - h - 0.5 * M, J.FRONT + 0.3 * M]] }; for (let k = -9; k <= 10; k++) FT.move(p(k / 10 * (h + 0.4 * M)), e); FT.up(); const id = O.all('fence')[0].id, R = () => O.get(id); if (d.q.drive) { step('no gate bay'); act('peg', () => O.update(id, { pegs: R().pegs.map((q) => (q.s === 17500 ? { ...q, s: 16500 } : q)) })); tc.settings.postA = 80; } out.len = R().pegs.map((q) => q.s); step('line');
        FT._drill(R(), 0); sim(); out.hole = R().pegs[0].hole; out.after = [!FT.cord, !tc.levels.marks || (tc.levels.refresh(true), !tc.levels.marks)]; act('holes', () => O.update(id, { pegs: R().pegs.map((q) => ({ ...q, hole: 1, g: R().g })) })); FT._post(R(), 0); sim(); out.post = R().pegs[0].post; act('posts', () => O.update(id, { pegs: R().pegs.map((q) => ({ ...q, post: out.post })) })); step('posts');
        act('conc', () => O.update(id, { pegs: R().pegs.map((q) => ({ ...q, fill: 1, pourT: tc.clock })) })); step('conc'); const P = R().pegs, n = P.length;
        act('rails', () => O.update(id, { rails: P.slice(1, n - 1).flatMap((q, i) => (q.s - P[i].s > 3000 ? [] : F2.railRows(1800).map((y) => ({ a: P[i].s, b: q.s, y, sec: 'r4020', side: 1 })))) })); FT._fill(R()); sim(); step('fill');
        tc.settings.gateType = 'wicket'; out.gt = FT.gateType; FT._gate(R(), (P[n - 2].s + P[n - 1].s) / 2); sim(); step('wicket');
        if (d.q.drive) { const k = P.findIndex((q, i) => i && q.s - P[i - 1].s > 3000); tc.settings.gateType = 'swing'; FT._gate(R(), (P[k].s + P[k - 1].s) / 2); sim(); step('gate'); }
        out.wrong = { span: without(() => O.update(id, { pegs: R().pegs.filter((_, i) => i !== 2) })).q.span, thin: without(() => O.update(id, { pegs: R().pegs.map((q) => ({ ...q, post: { ...q.post, a: 40 } })) })).q.thin };
      } else if (kind === 'blind') {
        const B = tc.wallTool.blind, H = B._house(new THREE.Vector3(0, 0, 0)), nb = BL.newBlind(H, 1000), g = B._ground(H, { ...nb, g: H.g }); let id; act('form', () => { id = O.add({ type: 'blind', ...nb, g: +g.toFixed(6), form: true, based: true }).id; }); const R = () => O.get(id), P = BL.planOf(R()), all = BL.runsOf(new Set(P.cells.keys())), n = BL.cellList(P).n;
        out.over = Math.round((t.heightAt(0, 0) - (g + BL.BLIND.top * MM)) / MM); out.cells = n; step('form'); act('geo', () => O.update(id, { geo: all })); step('geo');
        act('bed', () => { const L = t.lH.length / t.nat.length; for (let i = 0; i < t.nat.length; i++) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ(Math.floor(i / t.nx)), [a, dd] = P.frame(x, z); if (!P.cells.has(P.cellAt(a, dd)) || t.conc[i] > 0) continue; t.lN[i] = 2; t.lM[i * L] = CF.M_SAND; t.lH[i * L] = 60 * MM; t.lM[i * L + 1] = CF.M_G5; t.lH[i * L + 1] = 60 * MM; t.loose[i] = 120 * MM; } t.version++; t.markAll(); }); step('bed');
        act('mesh', () => O.update(id, { mesh: all })); act('pour', () => O.update(id, { fin: all, finKind: 'conc', fill: 1, lv: Array(n).fill(80), sm: Array(n).fill(0.6), pourT: tc.clock })); step('pour'); tc.levels.show(true); tc.levels.refresh(true); const w = document.querySelector('#task-panel [data-wait]'); out.wait = !!w; w?.click(); out.waited = !chk().wait; B._strip(R()); sim(); step('strip');
        out.wrong = { mesh: without(() => O.update(id, { mesh: [] })).q.mesh, level: without(() => O.update(id, { sm: Array(n).fill(0.3) })).q.level, wide: without(() => O.update(id, { Wmm: 600 })).q.wide };
      } else {
        const wt = Math.max(...O.all('unit').map((u) => u.p[1] + u.s[1] / 2)), at = new THREE.Vector3(0, wt, (d.q.size[1] / 2 - 0.15) * M), f = BT.findBelt(tc, at, null, null), br = f?.rec || f?.belt || f; let bid;
        act('belt', () => { bid = O.add({ ...br, id: undefined }).id; }); act('cage', () => O.add({ type: 'cage', beltId: bid, ...BT.beltCage(O.get(bid)) })); act('pour', () => { const b = O.get(bid); O.update(bid, { lv: b.lv.map(() => b.H / MM), fill: 1, pourT: tc.clock, stripped: true }); }); step('belt');
        const PT = await import('/src/tools/pitchedTool.js'), H = PT.findHouse(tc, new THREE.Vector3(0, wt, 0)); let rid, dn = { plate: true }; act('plate', () => { rid = O.add({ type: 'proof', ...H, ...tc.wallTool.proof.opts(null), po: 0, done: dn }).id; }); for (const k of ['joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim']) { dn = { ...dn, [k]: true }; act(k, () => O.update(rid, { done: dn })); if (k === 'frame' || k === 'cover' || k === 'trim') step(k); }
        const y = Math.min(...O.all('unit').map((u) => u.p[1] - u.s[1] / 2)); act('gate', () => O.add({ type: 'window', key: 'gar1', col: 'white', w: d.q.gate, h: 2277, t: 300, x: M, y, z: -(d.q.size[1] / 2 - 0.15) * M, yaw: Math.PI })); step('gate');
        out.wrong = { belt: without(() => O.all('belt').forEach((b) => O.remove(b.id))).q.belt };
      }
      tc.levels.refresh(true); out.stars = tc.levels.stars(); out.q = out.last.q; out.left = tc.budget.money; out.pay = d.pay; const P = J.payOf(d, out.last, out.left), bad = J.payOf(d, { ...out.last, q: { a: false } }, out.left); out.fifth = P.total - bad.total; out.total = P.total;
      tc.levels.finish(); document.querySelector('.lv-screen [data-a=paid]').click(); out.c = JSON.parse(localStorage.getItem('tc-career')); tc.levels.paid(P, out.stars); out.twice = JSON.parse(localStorage.getItem('tc-career')); out.card = document.getElementById('task').textContent; delete out.last; return out;
    }, kind);
    let home = null;
    await go(() => { setTimeout(() => document.querySelector('.lv-buy [data-a=home]').click(), 30); });
    home = await page.evaluate(async (site) => { const tc = window.__tc, q = { slot: localStorage.getItem('tc-slot'), units: tc.objects.all('unit').length, money: tc.budget.money, c: JSON.parse(localStorage.getItem('tc-career')) };
      if (site) { tc.budget.buy('block'); q.bought = tc.budget.money; tc.journal.undo(); q.undone = tc.budget.money; q.spent = tc.levels.spent; await tc.saveNow(true); } return q; }, site);
    if (site) { await go(() => { setTimeout(() => location.reload(), 30); }); home.again = await page.evaluate(() => window.__tc.budget.money); await go(() => { setTimeout(() => window.__tc.levels.siteOver(), 30); }); home.over = await page.evaluate(() => JSON.parse(localStorage.getItem('tc-career')).cash); }
    await browser.close(); return { cards, ...o, home, errors };
  };
const jobGood = (q) => q.cards === 3 && q.slot === 'j1' && q.stars.every(Boolean) && Object.values(q.q).every((v) => v === true) && q.left > 0 && q.adv - q.left > q.adv * 0.5 && q.adv - q.left < q.plan && q.fifth === q.pay * 0.2 && q.total === Math.round(q.pay + q.left) && Object.values(q.wrong).every((v) => v === false) && JSON.stringify(q.c) === JSON.stringify(q.twice);
const jobSt = (q) => q.steps.map((s) => s[1]).join();
if (want("2jb")) {
  const [B, G] = await Promise.all([jobRun('blind', false), jobRun('garage', false)]);
  for (const q of [B, G]) console.log('   job', JSON.stringify(q));
  check('job: a blind area round the client\'s house — under the damp course; three days waited; three stars, its mistakes', jobGood(B) && jobSt(B) === '0000,1000,1000,1100,1110,1111' && B.over >= 30 && B.wait && B.waited, JSON.stringify([jobSt(B), B.stars, B.q, B.adv, B.left, B.plan, B.wrong, B.over, B.wait, B.waited]));
  check('job: a garage — the ring beam, the roof, the gate on the client\'s walls; three stars, its mistake', jobGood(G) && jobSt(G) === '000,000,100,100,110,111', JSON.stringify([jobSt(G), G.stars, G.q, G.adv, G.left, G.plan, G.wrong]));
  check('jobs: the client\'s walls — no scrap under 150 mm, joints ≥ 100 mm apart, whole jambs, all six sizes; a ramp up to the garage', G.bad.length === 0 && G.stepMax <= 15 && G.rise > 80, JSON.stringify([G.bad, G.stepMax, G.rise]));
  check('jobs: paid once, to the account; then the player\'s own plot — nothing of the client\'s on it', [B, G].every((q) => q.c.cash === 30000 + q.total && q.home.slot === 'l1' && q.home.units === 0 && !q.errors.length), JSON.stringify([B.c, B.home, G.c, G.home, B.errors, G.errors]));
}
if (want("2jc")) {
  const [F, F3] = await Promise.all([jobRun('fence', true), jobRun('fence', false, 3)]); console.log('   job', JSON.stringify(F));
  check('job: a fence — the string snapped to the marks, the wicket\'s bay 1 m; bored, stood, filled, hung by the tools; three stars, its mistakes', jobGood(F) && jobSt(F) === '00000,10000,11000,11100,11110,11111' && F.len.at(-1) - F.len.at(-2) === 1000 && F.hole === 1 && F.marks && F.cord && F.camp === 0 && F.after.every(Boolean), JSON.stringify([jobSt(F), F.stars, F.q, F.adv, F.left, F.plan, F.wrong, F.len, F.marks, F.cord, F.camp, F.after]));
  check('job: a long fence across the drive — a 3.5 m bay with a gate asked for, hung; posts of 80 at the gates', jobGood(F3) && jobSt(F3) === '00000,00000,10000,11000,11100,11110,11110,11111', JSON.stringify([jobSt(F3), F3.stars, F3.q, F3.adv, F3.left, F3.plan, F3.wrong, F3.len, F3.post, F3.errors]));
  check('jobs: a house being built meanwhile gets the pay: not its profit, not undone, saved, kept when the plot is begun again', F.c.pending === F.total && F.c.cash === 0 && F.home.money === 20000 + F.total && F.home.c.site.before === 30000 + F.total && !F.home.c.pending && F.home.bought === F.home.money - 140 && F.home.undone === F.home.money && F.home.spent === 0 && F.home.again === F.home.money && F.home.over === 30000 + F.total && !F.errors.length, JSON.stringify([F.c, F.home, F.errors]));
  // (in English, every stage and sheet of each kind and size; the bigger orders' plots; given up)
  const E = await open(pw.chromium, '', JOB_ARGS, 'en-US'), nav = async (f, a) => { await Promise.all([E.page.waitForNavigation({ timeout: 90000 }), E.page.evaluate(f, a)]); await E.page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 }); await E.page.evaluate(() => { window.__tc.renderer.render = () => {}; }); };
  await nav(() => { localStorage.setItem('tc-career', JSON.stringify({ cash: 30000, n: 1, site: null, sold: [], jobs: { fence: 2 } })); window.__tc.levels.choose(); setTimeout(() => document.querySelector('[data-take=fence]').click(), 30); });
  const en = await E.page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, J = await import('/src/core/jobs.js'), left = [], seen = [], scan = (n, el) => { const t = el ? el.outerHTML : ''; seen.push([n, (el?.textContent || '').length]); const m = t.match(/[А-Яа-яЁё][^<"]*/); if (m) left.push([n, m[0].slice(0, 60)]); }, r0 = J.checkJob(tc, l.def), out = { len: l.def.q.len, cones: [] }, key = () => JSON.parse(localStorage.getItem('tc-career'));
    { const T = await import('three'), M = 1 / 10.4651; for (const [q, cx] of [[13.5, -10.85], [21, -7.1], [26, -4.6]]) { l._jobMount.call({ __proto__: l, fresh: true, sold: null, refresh() {}, show() {}, app: tc, job: true, def: { job: 'fence', q: { len: q, cx } } }); tc.rig.shake = false; for (let i = 0; i < 120; i++) tc.rig.update(0.05); tc.camera.updateMatrixWorld(); out.cones.push(...[-1, 1].map((s) => { const v = new T.Vector3((cx + s * (q / 2 + 0.3)) * M, 0, J.FRONT).project(tc.camera); return [+v.x.toFixed(2), +v.y.toFixed(2)]; })); } }
    clearTimeout(l._t); l.refresh = () => l._draw(); l.goTo = async () => true;
    for (const job of J.JOB_KINDS) for (const lv of [1, 2, 3]) { localStorage.setItem('tc-career', JSON.stringify({ ...key(), job: { kind: job, lv } })); const S = l.stages; for (let i = 0; i <= S.length; i++) { l.st = { wait: i === 3, q: Object.fromEntries(l.def.rules.map((r) => [r, false])) }; S.forEach(([k], n) => { l.st[k] = { ok: n < i, k: n < i ? 1 : 0.4 }; }); l.show(true); scan(job + lv + i, document.getElementById('task-panel')); scan('card', document.getElementById('task')); } l.inspect(); scan('walk', document.querySelector('.lv-walk')); document.querySelector('.lv-walk .lv-ghost').click(); scan('over', document.querySelector('.lv-screen')); }
    l.choose('jobs'); for (const b of document.querySelectorAll('[data-job=off]')) b.click(); scan('choice', document.querySelector('.lv-screen')); l.finish(); document.querySelector('[data-a=paid]').click(); scan('paid', document.querySelector('.lv-buy')); scan('paid card', document.getElementById('task')); l.choose('jobs'); scan('jobs', document.querySelector('.lv-screen')); l._wait(); scan('toast', document.getElementById('toast'));
    localStorage.setItem('tc-career', JSON.stringify({ ...key(), pending: 50, site: { before: 1 } })); l._wages(); scan('toast 2', document.getElementById('toast')); l._soldSheet(); return { left, empty: seen.filter((q) => !q[1]).map((q) => q[0]), n: seen.length, ...out };
  });
  check('jobs in English: every stage, the hand-over, the pay, the menu — no Russian left; a fence\'s both marks on the screen: 13.5, 21, 26 m', !en.left.length && !en.empty.length && en.n > 80 && en.len === 26 && en.cones.length === 6 && en.cones.every(([x, y]) => Math.abs(x) < 0.95 && y < 0.75 && y > -0.75), JSON.stringify(en));
  await E.browser.close();
}
// ---- 2cr, 2cs, 2ct. The crews for hire (the owner, 2026-12-22: «превращается в симуляцию менеджера: инвестировал деньги, а получил больше»): a project
// chosen, a whole house built by the good crews — three stars, sold at a profit; an undo, a reload in the middle — they go on; what a careless
// crew forgets is found; the clients' jobs done by crews; a machine hired by the shift; both languages ----
const crewOpen = async (lang) => { const B = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }, lang), { page } = B; B.ready = async () => { await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 }); await page.evaluate(async () => { const tc = window.__tc; window.__draw = tc.renderer.render; tc.renderer.render = () => {}; if (tc.warming) await tc.warming; tc.settings.weather = 'clear'; window.crewRun = async (kind, tier, bad = null, stop = null, opt = undefined) => { const C = tc.crews, l = tc.levels; l.refresh(true); const q = C.quote(kind, opt), m0 = tc.budget.money; if (!C.hire(kind, tier, opt)) return { no: q }; if (bad) tc.objects.update(C.rec.id, { bad }); const log = []; let t = 0, k = 0; while (C.rec && t < 700 && !(stop && stop())) { if (tc.physLoading || /Едет|Везут|on its way/.test(C.now || '')) { await new Promise((r) => setTimeout(r, 40)); if (!tc.physLoading) tc.simulate(1 / 30); if (tc.physJob) C.now = null; continue; } tc.simulate(1 / 30); t += 1 / 30; if (C.now && C.now !== log.at(-1)) log.push(C.now); if (++k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } l.refresh(true); return { t: Math.round(t), wage: q.usd[tier], paid: m0 - tc.budget.money, log, err: C.err, on: !!C.rec }; }; }); };
  B.go = async (f, a) => { await Promise.all([page.waitForNavigation({ timeout: 90000 }), page.evaluate(f, a)]); await B.ready(); }; return B; };
const crewSite = async (B, key, slab = false, n = 1) => { await B.go((n) => { localStorage.setItem('tc-slot', n > 1 ? 'c' + n : 'l1'); if (n > 1) localStorage.setItem('tc-career', JSON.stringify({ cash: 300000, n, site: null, sold: [] })); setTimeout(() => location.reload(), 30); }, n); await B.page.evaluate(async ([key, slab]) => { const tc = window.__tc; document.querySelector('.lv-buy .lv-main').click(); tc.levels.projects(); document.querySelector(`[data-p=${key}]`).click(); if (slab) { const C = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), O = tc.objects; C.clientHouse(tc, { ...P.projectOf(tc), courses: 1, ops: [], belt: false, roof: null, storeys: 1, floors: null, inner: null, well: null }); for (const u of [...O.all('unit'), ...O.all('dpc')]) O.remove(u.id); tc.wallView.dirty = true; } }, [key, slab]); };
// ---- 2rd. «Готово» (449): the rooms seen through the windows of a small two-storey house with a cantilever (scripts/closeups/ready.mjs) — each its purpose, its pieces all there whatever
// the dice, none in another, in the stairs or in a doorway; the floor and the ceiling open over the flight; every reveal, doorway and hall finished ----
if (want("2rd")) {
  const S = await import('../scripts/closeups/ready.mjs'), B = await crewOpen(), { page, errors } = B;
  await B.go(() => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); localStorage.setItem('tc-levels-seen', '1'); setTimeout(() => location.reload(), 30); });
  await page.evaluate(S.setup);
  const o = await page.evaluate(async () => {
    const tc = window.__tc, K = 10465.1, I = await import('/src/world/interior.js'), F = (await import('/src/world/furniture.js')).FURN, V = tc.camera.position.constructor, P = await import('/src/world/stair.js'), out = { miss: {}, hits: {}, ms: 0 };
    document.getElementById('btn-ready').click(); for (let i = 0; i < 60; i++) tc.simulate(1 / 30); out.on = !!tc.gardenView.interior;
    const st = tc.objects.all('stair')[0], N = P.stairNums(st), run = [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => P.stairPoint(st, N.L * k, 0)), is = (p, c) => [].concat(F[p]?.c || []).includes(c), add = (m, k) => { m[k] = (m[k] || 0) + 1; };
    const small = ['dchair', 'barstool', 'ochair', 'kidchair', 'vase', 'pend', 'plantS', 'mirror'];
    const need = { living: ['sofa', 'ctable', 'tvunit', 'dtable', 'dchair', 'fridge'], bed: ['bed', 'nightstand', 'wardrobe'], kids: ['wardrobe', 'desk', 'ochair'], study: ['desk', 'ochair'], hall: ['pend'] };
    for (let s = 1; s <= 24; s++) {
      const t0 = performance.now(), G = I.buildInterior(tc, s * 7919); out.ms = Math.max(out.ms, Math.round(performance.now() - t0)); G.updateMatrixWorld(true); if (I.interiorOff) I.interiorOff(G); out.kinds = G.userData.list.map((q) => q.split(':')[0]).sort().join();
      for (const R of G.children) {
        const u = R.userData; if (!u.mats) continue; const f = R.children.filter((q) => q.name.startsWith('F:')).map((q) => ({ k: q.name.slice(2), x: q.position.x * K, z: q.position.z * K, y: q.position.y * K, r: q.rotation.y, p: q.getWorldPosition(new V()) }));
        if (!u.arts) add(out.miss, u.kind + ' no picture'); if (u.kind === 'living' && f.filter((q) => is(q.k, 'dchair')).length < 4) add(out.miss, 'fewer than 4 chairs');
        for (const c of need[u.kind] || []) if (!f.some((q) => is(q.k, c))) add(out.miss, u.kind + '-' + c);
        const B2 = f.filter((q) => q.y < 60 && !small.some((c) => is(q.k, c))).map((q) => { const [w, , d] = F[q.k].s.map((v) => v * 1000), t = Math.abs(Math.sin(q.r)) > 0.5; return { ...q, w: t ? d : w, d: t ? w : d }; });
        for (let i = 0; i < B2.length; i++) for (let j = i + 1; j < B2.length; j++) { const a = B2[i], b = B2[j]; if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 60 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 60) add(out.hits, a.k + '×' + b.k); }
        for (const a of f) for (const q of (a.p.y - st.y0) * K < 1000 ? run : run.slice(2)) if (a.y < 60 && Math.hypot(a.p.x - q.x, a.p.z - q.z) * K < 450) add(out.hits, a.k + ' in the stairs');
      }
      if (s > 1) { G.traverse((q) => { if (q.isMesh && !q.userData.shared) q.geometry.dispose(); }); continue; }
      // the surfaces: over the flight nothing of the rooms' floor; the ceiling clear of the slab; the reveals, the doorway in the inner wall lined
      const all = []; G.traverse((q) => { if (q.isMesh && !q.name.startsWith('F:') && !q.userData.shared) all.push(q); }); const rc = new (tc.wallTool._rc?.constructor || (await import('three')).Raycaster)(), ray = (p, d, far, L = all) => { rc.set(p, d); rc.far = far / K; return rc.intersectObjects(L, false)[0]; }, DN = new V(0, -1, 0), UP = new V(0, 1, 0), rooms = I.roomsOf(tc);
      out.well = [0.45, 0.6, 0.75].filter((k) => { const p = P.stairPoint(st, N.L * k, 0).setY(st.y1 + 300 / K), h = ray(p, DN, 700); return h; }).length;
      out.floors = rooms.map((r) => { const p = r.o.clone().addScaledVector(r.u, r.a0 + 0.12 * (r.a1 - r.a0)).addScaledVector(r.n, -r.D * 0.1).setY(r.floor + 1 / K * 900), h = ray(p, DN, 1200), c = ray(p, UP, 3500), w = tc.wallView.group.children.length; void w; return [r.kind, h ? 1 : 0, c ? Math.round((r.ceil - c.point.y) * K) : null]; });
      out.rev = rooms.flatMap((r) => r.wins.map((w) => { const n = new V(Math.sin(w.yaw), 0, Math.cos(w.yaw)), t = new V(n.z, 0, -n.x), p = new V(w.x, w.y + w.h / K * 0.5, w.z).addScaledVector(n, -(w.t / 2 - 40) / K); return [1, -1].every((s2) => { const h = ray(p, t.clone().multiplyScalar(s2), w.w); return h && Math.abs(h.distance * K - w.w / 2) < 20; }) ? 1 : 0; })).join('');
      G.traverse((q) => { if (q.isMesh && !q.userData.shared) q.geometry.dispose(); });
    }
    // the lamps' models in: what shines against the wall behind; the tops of the lamps against the ceiling; the shades on the floor
    const G = tc.gardenView.interior; for (let i = 0; i < 100 && !G.children.some((R) => R.userData.shine?.length); i++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 1500)); I.interiorLight(G, 1, 0); G.updateMatrixWorld(true);
    const Box = (await import('three')).Box3, rs = I.roomsOf(tc), lum = (m) => (m.emissive.r * 0.21 + m.emissive.g * 0.72 + m.emissive.b * 0.07) * m.emissiveIntensity, N2 = { lit: 0, shine: 9, feet: true, top: -1e4 };
    G.children.filter((R) => R.userData.mats).forEach((R, i) => { const u = R.userData, sh = R.children.find((q) => q.userData.contact); if (!sh || sh.userData.contact < 1) N2.feet = false; if (u.lit) { N2.lit++; const wall = Math.max(...u.mats.filter((m) => m.color.r > 0.55 && m.emissiveIntensity >= 0.3).map(lum)); for (const m of u.shine || []) N2.shine = Math.min(N2.shine, lum(m) / wall); } for (const q of R.children) if (q.name.startsWith('F:pend')) N2.top = Math.max(N2.top, Math.round((new Box().setFromObject(q).max.y - rs[i].ceil) * K)); });
    N2.shine = +N2.shine.toFixed(2); out.night = N2;
    // the big project (h1): no bedroom without a bed, the room walked through from the street a hall
    const PR = await import('/src/core/projects.js'), CH = await import('/src/core/clientHouse.js'), hp = Object.values(PR.PROJECTS).flat().find((q) => (q.key || q.id) === 'h1'); out.big = { found: !!hp, beds: 0, bare: 0, street: 0 };
    if (hp) { for (const c of ['unit', 'window', 'belt', 'stair', 'roof', 'dpc', 'cage', 'interior']) for (const r of tc.objects.all(c).slice()) tc.objects.remove(r.id); CH.clientHouse(tc, { cx: 0, cz: 0, ...hp, belt: false, roof: null }); tc.wallView.dirty = true; for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
      const doors = I.roomsOf(tc).filter((r) => r.kind === 'bed' && r.door && Object.values(r.walls).flatMap((w) => w.open).filter((q) => q[4]).length >= 3); out.big.street = doors.length;
      // (450: a bathroom on each floor of it — a shower, a basin, a toilet, a bath; the toilet 380 mm and more from what stands beside it, none over another)
      const wet = out.wet = { n: 0, floors: 0, miss: {}, hits: {} }; { const rs2 = I.roomsOf(tc); wet.floors = new Set(rs2.map((r) => r.lv)).size; wet.n = rs2.filter((r) => r.kind === 'bath').length; }
      for (let s = 1; s <= 6; s++) { const H3 = I.buildInterior(tc, s * 104729); for (const R of H3.children) if (R.userData.kind === 'bath') {
        const f = R.children.filter((q) => q.name.startsWith('F:')).map((q) => { const k = q.name.slice(2), E = F[k], x = Math.abs(Math.sin(q.rotation.y)) > 0.5; return { k, c: [].concat(E.c)[0], a: q.position.x * K, d: -q.position.z * K, w: (x ? E.s[2] : E.s[0]) * 500, z: (x ? E.s[0] : E.s[2]) * 500 }; });
        for (const c of ['wc', 'vanity', 'shower', 'tub', 'washer', 'towelrail']) if (!f.some((q) => q.c === c)) add(wet.miss, c);
        if (!R.userData.ways?.length) add(wet.miss, 'floor kept free'); if (!R.userData.feature || R.userData.feature[2]) add(wet.miss, 'the coloured wall is the window\'s');
        for (const c of R.userData.ways || []) for (const q of f) if (['wc', 'vanity', 'shower', 'tub', 'washer', 'tubtap'].includes(q.c) && Math.min(q.a + q.w, c[1]) - Math.max(q.a - q.w, c[0]) > 8 && Math.min(q.d + q.z, c[3]) - Math.max(q.d - q.z, c[2]) > 8) add(wet.hits, q.k + ' in the way');
        const big = f.filter((q) => ['wc', 'vanity', 'shower', 'tub', 'washer'].includes(q.c)); for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) { const p = big[i], q = big[j], gap = Math.max(Math.abs(p.a - q.a) - p.w - q.w, Math.abs(p.d - q.d) - p.z - q.z); if (gap < (p.c === 'wc' || q.c === 'wc' ? 190 : 0)) add(wet.hits, p.k + '+' + q.k); }
      } if (I.interiorOff) I.interiorOff(H3); }
      for (let s = 1; s <= 3; s++) { const H2 = I.buildInterior(tc, s * 7919); for (const R of H2.children) if (R.userData.kind === 'bed') { out.big.beds++; if (!R.children.some((q) => /^F:(bed|kidbed|bunk)/.test(q.name))) out.big.bare++; } if (I.interiorOff) I.interiorOff(H2); } }
    return out;
  });
  console.log('   the finished rooms', JSON.stringify(o));
  check('«Готово»: a small house of two floors — a hall with the stairs on each, one living room with its kitchen, a bedroom and a child\'s room; whatever the dice every room has all it needs', o.on && o.kinds === 'bed,hall,hall,kids,living' && !Object.keys(o.miss).length, JSON.stringify([o.kinds, o.miss]));
  check('«Готово»: at night the lamps are the brightest thing in a lit room, a shade under each piece on the floor, the lamps cut at the ceiling', o.night.lit > 2 && o.night.shine >= 1.3 && o.night.feet && o.night.top <= 5, JSON.stringify(o.night));
  check('«Готово»: a big project — a bed in every bedroom, a room walked through from the street is the hall', o.big.found && o.big.beds >= 3 && !o.big.bare && !o.big.street, JSON.stringify(o.big));
  check('«Готово»: a bathroom on each floor of a big project — a shower, a basin, a toilet, a bath, a washing machine, clear of one another', !!o.wet && o.wet.n === o.wet.floors && o.wet.n >= 2 && !Object.keys(o.wet.miss).length && !Object.keys(o.wet.hits).length, JSON.stringify(o.wet));
  check('«Готово»: no piece stands in another nor in the stairs', !Object.keys(o.hits).length, JSON.stringify(o.hits));
  check('«Готово»: the floor and the ceiling open over the flight, every room and hall floored and ceiled — the ceiling below the slab, not in its plane —, the reveals plastered', o.well === 0 && o.floors.length === 5 && o.floors.every((q) => q[1] && q[2] >= 8 && q[2] < 40) && /^1+$/.test(o.rev), JSON.stringify([o.well, o.floors, o.rev]));
  check('«Готово»: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
}

// ---- 2th. the row of town houses (446): locked till five houses are sold; one foundation of strips under three sections; the first section's ground floor laid by the
// player, the rest by the crews — the same walls, no block twice, a stair to each; sold section by section, the last with the plot. TH=f: the foundation alone, TH=w: the walls ----
if (want("2th")) {
  const seed = (B, sold) => B.go((sold) => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 6, k: 5, top: 5, site: null, sold: Array.from({ length: 5 }, (_, i) => ({ n: i + 1, k: 1, price: 1, profit: 1, stars: 3, ...(i < sold ? {} : { raw: true }) })) })); localStorage.setItem('tc-slot', 'c6'); setTimeout(() => location.reload(), 30); }, sold), only = process.env.TH || '';
  const buy = (page) => page.evaluate(() => { const tc = window.__tc, l = tc.levels, $ = (q) => document.querySelector(q), O = tc.objects; $('.lv-pick [data-k="6"]').click(); const pick = $('.lv-pick').textContent.slice(0, 120); $('.lv-pick .lv-main').click(); l.projects(); const card = $('.lv-screen').textContent.includes('Таунхаусы'); $('.lv-screen [data-p=r1]').click(); return { pick, card, set: O.all('outline').map((q) => [q.kind, (q.more || []).length]) }; });
  const found = async () => {
    const B = await crewOpen(), { page, errors } = B; await seed(B, 4); const lock = await page.evaluate(() => { const q = document.querySelector('.lv-pick [data-k="6"]'); return [q.disabled, q.textContent]; }); await seed(B, 5); const o = await buy(page);
    Object.assign(o, await page.evaluate(async () => { const tc = window.__tc, l = tc.levels; tc.crews.fast = true; const f = await window.crewRun('concrete', 1); return { f, st: l.stages.map(([k]) => (l.st[k].ok ? 1 : 0)).join('').slice(0, 3), q: [l.st.q.rebar, l.st.q.compact], left: tc.crews.quote('concrete')?.left, mason: tc.crews.quote('mason')?.why || null }; }));
    console.log('   row, the foundation', JSON.stringify({ lock, o }));
    check('town houses: locked till five houses are sold, then chosen as any plot; one foundation of strips — two across under the walls between; the masons may begin on it', lock[0] && /5 домов/.test(lock[1]) && o.card && JSON.stringify(o.set) === '[["trench",2]]' && o.st === '111' && o.q.every((v) => v === true) && o.left < 0.001 && !o.mason && !o.f.err, JSON.stringify([lock, o]));
    check('town houses: no console errors (the foundation)', !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
  };
  const walls = async () => {
    const B = await crewOpen(), { page, errors } = B; await seed(B, 5); await buy(page);
    const o = await page.evaluate(async () => {
      const tc = window.__tc, l = tc.levels, O = tc.objects, C = tc.crews, out = {}, M = 1 / 10.4651, P = await import('/src/core/projects.js'), CH = await import('/src/core/clientHouse.js'), p = P.projectOf(tc);
      CH.clientHouse(tc, { ...p, courses: 1, ops: [], belt: false, roof: null, storeys: 1, floors: null, inner: null, wells: null }); for (const u of [...O.all('unit'), ...O.all('dpc')]) O.remove(u.id);
      // (the player's: the first section's walls of the ground floor, its damp course, the wall to the neighbour)
      const Q = C.pieces(p, []), x1 = (p.cx - 3.05 + 0.16) * M, mine = [...Q.units, ...Q.lintels].filter((u) => u.row < 100 && u.p[0] < x1); for (const u of mine) O.add({ ...u });
      for (const d of Q.dpc) { const b = [Math.min(d.b[0], (p.cx - 2.9) * M), d.b[1]]; if (d.a[0] < b[0] + 1e-6) O.add({ ...d, b }); } tc.wallView.dirty = true; out.mine = mine.length; out.all = Q.units.length + Q.lintels.length; C.fast = true;
      for (const k of ['mason', 'roof', 'window']) { const r = await window.crewRun(k, 1); console.log('#', k); out[k] = { err: r.err || C.err || null, on: r.on, no: r.no, wage: r.wage, t: r.t, dpc: r.log.filter((s) => /Гидро/.test(s)).length }; if (k === 'roof') { l.show(true); out.sec0 = [...document.querySelectorAll('[data-sec]')].map((e) => e.textContent); C.fast = true; } }
      l.refresh(true); out.stages = l.stages.map(([k]) => (l.st[k].ok ? 1 : 0)).join('').slice(3); out.q = Object.entries(l.st.q).filter(([k, v]) => v === false && k !== 'rebar').map(([k]) => k); const us = O.all('unit').filter((u) => u.p); out.units = us.length; let twice = 0; for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) { const a = us[i], b = us[j]; if (Math.abs(a.p[1] - b.p[1]) > 0.05 * M) continue; const X = (u) => Math.abs(u.q[1]) < 0.3, w = (u, k) => ((k ? !X(u) : X(u)) ? u.s[0] : u.s[2]) / 2; if (Math.abs(a.p[0] - b.p[0]) < w(a, 0) + w(b, 0) - 0.03 * M && Math.abs(a.p[2] - b.p[2]) < w(a, 1) + w(b, 1) - 0.03 * M) twice++; } out.twice = twice;
      out.stairs = O.all('stair').map((s) => P.secOf(p, s.x)).sort().join(''); out.slabs = O.all('belt').filter((b) => b.kind === 'slab').map((b) => [(b.holes || []).length, b.stripped]); out.wins = [O.all('window').length, p.ops.filter((w) => w.key).length]; out.dpc = O.all('dpc').length; out.spent = l.spent; out.est = P.materials(p);
      { const LV = await import('/src/core/levels.js'), CR = await import('/src/core/crews.js'); out.eco = [P.materials(p), CR.wagesOf(p), LV.saleOf(l.def, p), P.facadeOf(p).mat + CR.facadeWage(p), LV.saleOf(l.def, p, true), LV.costOf(l.def, p), LV.costOf(l.def, p, true)].map(Math.round); }
      // (what a frame of it costs: calls and triangles)
      { const R = tc.renderer; R.render = window.__draw; tc.rig.setState({ target: [p.cx * M, 0.3, p.cz * M], yaw: Math.PI - 0.5, pitch: 0.35, dist: 30 * M }); for (let i = 0; i < 5; i++) tc.simulate(1 / 30); const t0 = performance.now(); R.info.autoReset = false; R.info.reset(); R.render(tc.scene, tc.camera); out.frame = [R.info.render.calls, R.info.render.triangles, Math.round(performance.now() - t0), R.info.memory.geometries]; R.info.autoReset = true; R.render = () => {}; }
      { const I = await import('/src/world/interior.js'), R = I.roomsOf(tc); out.rooms = [0, 1, 2].map((k) => [0, 1].map((lv) => R.filter((r) => r.lv === lv && P.secOf(p, r.o.x + r.u.x * (r.a0 + r.a1) / 2 - r.n.x * r.D / 2) === k).map((r) => r.kind + (r.open ? '+kitchen' : '')).sort().join('+'))); }
      // the sale: one section, then another; the last — with the plot, for what is left of the whole
      { const S = l.stages.slice(0, 3).map(([k]) => k), ck = l.refresh.bind(l); l.refresh = (n) => { ck(n); for (const k of S) l.st[k].ok = true; }; l.refresh(true); const $ = (q) => document.querySelector(q), m0 = tc.budget.money, LV = await import('/src/core/levels.js'); const whole = LV.priceOf(l.def, l.st, p).total; out.sale = { whole, got: [] }; l.show(true); out.sale.rows = [...document.querySelectorAll('[data-sec]')].map((e) => e.textContent);
        for (const i of [1, 0]) { $(`[data-sell="${i}"]`).click(); out.sale.sheet = $('.lv-buy').textContent; $('.lv-buy .lv-main').click(); out.sale.got.push(tc.budget.money - m0); } out.sale.none = document.querySelectorAll('[data-sell]').length; l.secSheet(2); out.sale.no = !!$('.lv-buy'); const u0 = tc.budget.money; tc.undo(); out.sale.undo = tc.budget.money >= u0; tc.redo(); l.finish(); out.sale.last = $('.lv-screen .lv-sum .lv-left').textContent; out.sale.text = $('.lv-screen').textContent.slice(0, 500); const C0 = LV.career().site.before; $('.lv-screen [data-a=sell]').click(); const c = LV.career(), q = c.sold.at(-1); out.sale.end = [q.price, q.profit, c.cash - C0, c.cash]; }
      for (let i = 0; i < 300 && !LV2().sold.at(-1).home; i++) await new Promise((r) => setTimeout(r, 200)); out.home = LV2().sold.at(-1).home; return out; function LV2() { return JSON.parse(localStorage.getItem('tc-career')); } });
    console.log('   row, the walls', JSON.stringify(o)); const S = o.sale, third = S.whole / 3;
    check('town houses: the first section laid by the player, the crews go on from it — every block once, the damp course under all the walls, three stairs, every window, no mistake', o.stages === '111' && o.units === o.all && !o.twice && o.stairs === '012' && o.wins[0] === o.wins[1] && !o.q.length && ['mason', 'roof', 'window'].every((k) => !o[k].err && !o[k].on && !o[k].no), JSON.stringify([o.stages, o.units, o.all, o.twice, o.stairs, o.wins, o.q, o.mason, o.roof, o.window]));
    check('town houses: each section a home of its own — one living room and a kitchen below, a bedroom above', o.rooms.every(([a, b]) => a.split('living').length === 2 && a.includes('kitchen') && /bed/.test(b)), JSON.stringify(o.rooms));
    check('town houses: sold section by section — a third of the whole each, the money on the site at once; the last with the plot; all together what the whole is worth', S.got.length === 2 && Math.abs(S.got[0] - third) < 10 && Math.abs(S.got[1] - 2 * third) < 20 && S.none === 0 && !S.no && S.undo && Math.abs(+S.last.replace(/\D/g, '') - third) < 20 && Math.abs(S.end[0] - S.whole) < 40 && S.end[1] === S.end[2], JSON.stringify(S));
    check('town houses: the row sold stands on the street whole', !!o.home && Math.abs(o.home.w - 18.3) < 0.6, JSON.stringify(o.home)); check('town houses: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
  };
  // (the player's own floor over his section, cast before the neighbours' walls are up: it ends on the middle of the shared wall, theirs comes up to it — 150 each on the
  // wall; a: a floor with its opening; b: his second storey on it, no opening left — the crew cuts it; c: his roof slab, parapet and roof too; m: he began with the one in the middle — the realist, 446)
  const floor = async (st) => {
    const B = await crewOpen(), { page, errors } = B; await seed(B, 5); await buy(page);
    const o = await page.evaluate(async (st) => { const tc = window.__tc, l = tc.levels, O = tc.objects, C = tc.crews, M = 1 / 10.4651, P = await import('/src/core/projects.js'), CH = await import('/src/core/clientHouse.js'), SL = await import('/src/tools/slab.js'), BL = await import('/src/tools/belt.js'), RF = await import('/src/world/roof.js'), out = {}; const p = P.projectOf(tc);
      CH.clientHouse(tc, { ...p, courses: 1, ops: [], belt: false, roof: null, storeys: 1, floors: null, inner: null, wells: null }); for (const u of [...O.all('unit'), ...O.all('dpc')]) O.remove(u.id);
      const Q = C.pieces(p, []), x1 = (p.cx + (st === 'm' ? 3.05 : -3.05) + 0.16) * M, x0 = (p.cx + (st === 'm' ? -3.21 : -99)) * M, all = [...Q.units, ...Q.lintels], V = tc.rig.target.constructor, lay = (k) => { for (const u of all) if (Math.floor(u.row / 100) === k && u.p[0] < x1 && u.p[0] > x0) O.add({ ...u }); }; out.all = all.length;
      const cast = (k, hole) => { const F = tc.wallTool._slabAt(new V((p.cx - (st === 'm' ? 0 : 6)) * M, Q.floors[k].wt, (p.cz + 4.35) * M), null, null); if (!F?.rec) { out.no = [k, F?.why]; return; } let r = F.rec; if (hole) { const [a, b, c, d] = p.wells[st === 'm' ? 1 : 0], H = SL.slabHole(r, (p.cx + a) * M, (p.cz + b) * M, (p.cx + c) * M, (p.cz + d) * M); r = { ...r, ...H.patch }; } const id = O.add({ ...r, id: undefined }).id, s = O.get(id); O.update(id, { lv: s.lv.map(() => s.H / M * 1000), fill: 1, pourT: -5000, castT: -5000, stripped: true, set: true }); O.add({ type: 'cage', beltId: id, ...SL.slabCage(O.get(id), O) }); return id; };
      if (st !== 'm') for (const d of Q.dpc) { const b = [Math.min(d.b[0], (p.cx - 2.9) * M), d.b[1]]; if (d.a[0] < b[0] + 1e-6) O.add({ ...d, b }); }
      lay(0); cast(0, st !== 'b'); if (st === 'b' || st === 'c') lay(1); if (st === 'c') { const id = cast(1), b = O.get(id); lay(2); const all1 = [[0, 0, b.ni * b.c, b.nj * b.c]]; O.add({ type: 'roof', slab: id, vap: all1, xps: all1, wedge: all1, memS: all1, copS: 'all', grav: [], mem: 'graphite', cop: 'ral7016', ...RF.drainsOf(b, RF.roofArea(b, O.all('unit'))) }); }
      tc.wallView.dirty = true; C.fast = true; const log = []; for (const k of st === 'c' ? ['mason', 'roof'] : ['mason']) { const r = await window.crewRun(k, 1, null, st === 'a' || st === 'm' ? () => O.all('unit').some((u) => u.row >= 101) : null); (out.r ||= []).push(r.err || C.err || r.no || null); log.push(...r.log); C.fast = true; } out.cut = log.filter((s) => /Вырезают/.test(s)).length; out.log = log.slice(0, 9);
      out.sl = O.all('belt').map((q) => [q.kind, (q.holes || []).length, q.stripped]); out.st = O.all('stair').map((q) => P.secOf(p, q.x)).sort().join(''); out.units = O.all('unit').filter((u) => u.p).length;
      const levels = [...new Set(O.all('belt').map((q) => Math.round(q.top / M * 100)))]; out.over = levels.map((y, k) => { let two = 0, none = 0; const S = O.all('belt').filter((q) => Math.abs(q.top / M * 100 - y) < 3); for (let x = -9.1; x < 9.1; x += 0.05) for (let z = -4.45; z < 4.45; z += 0.05) { const X = (p.cx + x + 0.011) * M, Z = (p.cz + z + 0.011) * M, n = S.filter((q) => BL.beltContains(q, X, Z)).length; if (n > 1) two++; if (!n && !p.wells.some(([a, b, c, d]) => x > a - 0.12 && x < c + 0.12 && z > b - 0.12 && z < d + 0.12)) none++; } return [two, none]; });
      // (the slabs' edges on the shared wall, m from the house's middle — the first's right one, the next one's left one)
      out.edge = O.all('belt').map((q) => { const X = BL.plan(q).cells.map(([i, j]) => BL.toWorld(q, ...BL.snapS(q, (i) * q.c, (j) * q.c))[0] / M - p.cx).concat(BL.plan(q).cells.map(([i, j]) => BL.toWorld(q, ...BL.snapS(q, (i + 1) * q.c, (j + 1) * q.c))[0] / M - p.cx)); return [Math.min(...X), Math.max(...X)].map((v) => +v.toFixed(3)); });
      if (st === 'c') { l.refresh(true); out.roof = l.st.roof.ok; const R = O.all('roof').map((r) => { const b = O.get(r.slab), ar = RF.roofArea(b, O.all('unit')); let mx = 0; for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) if (ar.on(i, j)) mx = Math.max(mx, RF.wedgeAt(r, (i + 0.5) * b.c, (j + 0.5) * b.c)); return { at: (r.drains || [r.drain]).map(([s, t]) => +(BL.toWorld(b, s, t)[0] / M - p.cx).toFixed(1)), wedge: Math.round(mx), lines: RF.parapetLines(b, O.all('unit')).length, mem: RF.done(b, ar, r.memS).left }; }); out.roofs = R; }
      return out; }, st);
    console.log('   row, his own floor', st, JSON.stringify(o)); const one = o.sl.filter((q) => q[0] === 'slab');
    check(`town houses (${st}): what the player has built of his section, the crew's comes up to it — no two floors over one another, no gap, the joint on the middle of the shared wall; three openings, three stairs${st === 'b' ? ', his cut out' : ''}`, !o.no && o.r.every((e) => !e) && one.slice(0, 2).reduce((s, q) => s + q[1], 0) + (st === 'c' ? one[2]?.[1] || 0 : 0) === 3 && one.every((q) => q[2]) && o.st === '012' && o.over.every(([a, b]) => !a && !b) && (st === 'm' ? Math.abs(o.edge[0][0] + 3.05) < 0.011 && Math.abs(o.edge[0][1] - 3.05) < 0.011 : Math.abs(o.edge[0][1] + 3.05) < 0.011) && (st === 'm' || o.edge.some((e) => Math.abs(e[0] + 3.05) < 0.011)) && o.cut === (st === 'b' ? 1 : 0) && (st === 'a' || st === 'm' || o.units === o.all), JSON.stringify(o));
    if (st === 'c') check('town houses (c): the roof — a drain in each section, the fall no thicker than 110 there, the membrane all over', o.roof && o.roofs.flatMap((r) => r.at).sort((a, b) => a - b).every((x, i) => Math.abs(x - [-6, 0, 6][i]) < 0.2) && o.roofs.flatMap((r) => r.at).length === 3 && o.roofs.every((r) => r.wedge <= 112 && !r.mem), JSON.stringify(o.roofs));
    check(`town houses: no console errors (his own floor, ${st})`, !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
  };
  // (the words in English: the project, the sections, the buyer's sheet, the plot locked)
  const english = async () => {
    const B = await crewOpen('en-US'), { page, errors } = B; await seed(B, 4); const lock = await page.evaluate(() => document.querySelector('.lv-plots').outerHTML); await seed(B, 5);
    const o = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, $ = (q) => document.querySelector(q), T = []; T.push($('.lv-buy').outerHTML); $('.lv-pick [data-k="6"]').click(); T.push($('.lv-pick').outerHTML); $('.lv-pick .lv-main').click(); l.projects(); T.push($('.lv-screen').outerHTML); $('.lv-screen [data-p=r1]').click(); const ck = l.refresh.bind(l); l.refresh = (n) => { ck(n); for (const k in l.st) if (l.st[k] && 'ok' in l.st[k]) l.st[k].ok = true; }; l.refresh(true); tc.crews.missingWins = (p) => [{ key: 'w1200', x: p.cx / 10.4651 }]; T.push(l._secRow()); const n0 = l.secLeft(1); tc.crews.missingWins = () => []; l.show(true); T.push($('#task-panel').outerHTML); $('[data-sell="1"]').click(); T.push($('.lv-buy').outerHTML); $('.lv-buy .lv-main').click(); T.push($('#task-panel').outerHTML, $('#toast')?.outerHTML || ''); l.finish(); T.push($('.lv-screen').outerHTML); return { T, n0, sold: l.parts.length }; });
    const ru = [lock, ...o.T].map((t, i) => [i, t.match(/[А-Яа-яЁё][^<"]*/)?.[0]]).filter((q) => q[1]); check('town houses in English: the plot, the project, the sections, the buyer — no Russian left', !ru.length && /5 houses/.test(lock) && /Town houses/.test(o.T[2]) && o.n0 === 1 && /to go: 1/.test(o.T[3]) && /ready/.test(o.T[4]) && /Section 2/.test(o.T[5]) && o.sold === 1 && /Sections sold before: 1/.test(o.T[8]), JSON.stringify([ru, o.n0, o.sold, lock.slice(-300)]));
    check('town houses in English: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
  };
  // (447: each section its own colour, a canopy and a number at its door — by the facade crew, in English; the number by the player's hand too) TH=v
  const looks = async () => {
    const B = await crewOpen('en-US'), { page, errors } = B; await seed(B, 5); await buy(page); const o = await page.evaluate(async () => {
      const tc = window.__tc, l = tc.levels, O = tc.objects, M = 1 / 10.4651, out = {}, P = await import('/src/core/projects.js'), CH = await import('/src/core/clientHouse.js'), F = await import('/src/world/facade.js'), CF = await import('/src/core/crewFacade.js'), p = P.projectOf(tc); O.update(tc.budget.rec.id, { money: 900000 });
      CH.clientHouse(tc, { ...p, roof: null }); tc.wallView.dirty = true; tc.wallView._faces = null; for (let i = 0; i < 20; i++) tc.simulate(1 / 30); tc.crews.fast = true; for (const k of ['mason', 'roof', 'window']) if (tc.crews.quote(k)?.left > 0.001) { const r = await window.crewRun(k, 1); (out.pre ||= []).push([k, r.err || null, r.on, r.no || null]); tc.crews.fast = true; }
      tc.crews.fast = true; const says = [], toast0 = tc.ui.toast; let tape = 0; tc.ui.toast = (m) => { says.push(m); }; const r = await window.crewRun('facade', 1, null, () => { tape = Math.max(tape, [...(tc.crews._tapes?.values() || [])].reduce((s, g) => s + g.children.length, 0)); return false; }); tc.ui.toast = toast0; out.day = says.filter((q) => /beside it/.test(q)).length; out.says = says; out.tape = [tape, tc.crews._tapes?.size || 0]; out.run = { t: r.t, err: r.err || null, on: r.on, no: r.no || null }; out.log = [...new Set((r.log || []).map((q) => q.replace(/: .*/, '')))]; out.fac = l.st.facade; out.left = tc.crews.quote('facade')?.left;
      // (every 50 mm of the plaster: the colour of the section it is in; the reveals too)
      const recs = O.all('facade'), near = (x) => (x / M - p.cx < -3.05 ? 0 : x / M - p.cx < 3.05 ? 1 : 2), cnt = [{}, {}, {}]; out.off = 0;
      for (const f of tc.wallView.facadeFaces()) { const q = F.recOf(recs, f); for (const [v, runs] of Object.entries(q?.pl || {})) for (const k of F.cellsOf(runs)) { const a0 = ((k % 60000) - 30000 + 0.5) * F.CELL, x = (f.isRev ? (f.ux * (f.a0 + f.a1) / 2 + f.nx * f.P) : f.ux * a0 + f.nx * f.P), i = near(x); cnt[i][v] = (cnt[i][v] || 0) + 1; if (v !== 'bark:' + P.SEC_COLS[i] && Math.abs(Math.abs(x / M - p.cx) - 3.05) > 0.03) out.off++; } } out.cnt = cnt.map((c) => Object.keys(c).join());
      const doors = O.all('window').filter((w) => w.key.startsWith('door')).sort((a, b) => b.x - a.x), see = (type, key) => doors.map((d) => { const q = O.all(type).filter((e) => e.door === d.id); if (q.length !== 1) return null; const g = tc.gardenView.parts.get(key + q[0].id).g; tc.scene.updateMatrixWorld(true); let z = -1e9; const W = p.cz * M - 4.5 * M; g.traverse((e) => { if (e.isMesh) { const G = e.isInstancedMesh ? e : e.geometry; G.computeBoundingBox(); z = Math.max(z, G.boundingBox.clone().applyMatrix4(e.matrixWorld).max.z); } }); return { n: q[0].n, x: +((q[0].o[0] - d.x) / M).toFixed(2), sec: near(q[0].o[0]) === near(d.x), y: +((q[0].y - d.y) / M).toFixed(2), off: Math.round((W - z) / M * 1000) }; });
      for (let i = 0; i < 4; i++) tc.simulate(1 / 30); out.can = see('canopy', 'C'); out.num = see('number', 'N'); out.free = O.all('number').map((q) => Math.min(...O.all('window').filter((w) => Math.abs(w.z - q.o[1]) < 0.5 * M && Math.abs(w.y - doors[0].y) < 1.6 * M).map((w) => +(Math.abs(w.x - q.o[0]) / M - w.w / 2000 - 0.16).toFixed(2))));
      // (the parapet's cap: how far past the masonry on each side, how low its fold, its fall in; seen from above over the insulation all round, the corners too)
      { const T3 = await import('three'), W = tc.wallView; for (let i = 0; i < 6; i++) tc.simulate(1 / 30); W.roofs.updateMatrixWorld(true); const caps = W.roofs.children.map((g) => g.children.find((e) => e.userData.cap)).filter(Boolean), box = new T3.Box3(); for (const c of caps) { c.geometry.computeBoundingBox(); box.union(c.geometry.boundingBox); } const y = caps[0].userData.cap.pieces[0][4], mm = (v) => Math.round(v / M * 1000), R = new T3.Raycaster(), hit = (x, z) => { R.set(new T3.Vector3((p.cx + x) * M, y + M, (p.cz + z) * M), new T3.Vector3(0, -1, 0)); const h = R.intersectObjects(caps, false)[0]; return h ? mm(h.point.y - y) : null; };
        out.cap = { out: [p.cx * M - box.min.x, box.max.x - p.cx * M].map((v) => mm(v) - 9150).concat([p.cz * M - box.min.z, box.max.z - p.cz * M].map((v) => mm(v) - 4500)), low: mm(box.min.y - y), miss: 0, n: 0, fall: [hit(5, 4.63) - hit(5, 4.16), hit(-9.28, 1) - hit(-8.81, 1)] };
        for (const d of [0.055, 0.08, 0.104, 0.13]) { const a = 9.15 + d, b = 4.5 + d, ring = []; for (let x = -a; x <= a; x += 0.05) ring.push([x, -b], [x, b]); for (let z = -b; z <= b; z += 0.05) ring.push([-a, z], [a, z]); ring.push([a, b], [-a, b], [a, -b], [-a, -b]); for (const [x, z] of ring) { out.cap.n++; const h = hit(x, z); if (h == null || h < 15 || h > 35) out.cap.miss++; } } }
      // (448: the street side in the shade — both jambs of each door against the wall by them, by the light alone (linear, no tone curve): a jamb that
      // looks to the bright side of the sky shone 5 times the wall)
      { const T3 = await import('three'), R = tc.renderer, RT = new T3.WebGLRenderTarget(128, 128, { type: T3.FloatType }), cam = new T3.PerspectiveCamera(24, 1, 0.005, 60), draw = window.__draw, zF = (p.cz - 4.5) * M; cam.layers.mask = tc.camera.layers.mask; tc.scene.updateMatrixWorld(true);
        const lum = (at, from) => { cam.position.set(...from); cam.lookAt(...at); cam.updateMatrixWorld(true); R.shadowMap.needsUpdate = true; R.setRenderTarget(RT); draw.call(R, tc.scene, cam); const b = new Float32Array(9 * 9 * 4); R.readRenderTargetPixels(RT, 60, 60, 9, 9, b); R.setRenderTarget(null); let q = 0; for (let i = 0; i < 81; i++) q += 0.2126 * b[i * 4] + 0.7152 * b[i * 4 + 1] + 0.0722 * b[i * 4 + 2]; return q / 81; };
        out.sun = +tc.workshop.sun.userData.dir.z.toFixed(2); out.jamb = [];
        for (const d of doors) for (const s of [-1, 1]) { const y = d.y + 0.6 * M, from = [d.x - s * 1.4 * M, y, zF - 2.2 * M], h = d.w / 2000 * M; const j = lum([d.x + s * (h - 0.033 * M), y, zF - 0.02 * M], from), w = lum([d.x + s * (h + 0.2 * M), y, zF - 0.108 * M], from); out.jamb.push([+(j / w).toFixed(2), +w.toFixed(4)]); } RT.dispose(); }
      l.refresh(true); out.hang = P.hangOf(p); out.yard = l.st.yard?.items.find((q) => q.k === 'porch');
      // (by hand: the plate taken off, the next door's touch says it has one, a touch at this one puts the same number up; undone)
      const X = tc.wallTool.ext, id = O.all('number').find((q) => q.door === doors[0].id); X.remove(id.id); Object.assign(tc.settings, { extWhat: 'number' }); const V = tc.camera.position.constructor, at = new V(doors[0].x, doors[0].y, doors[0].z), T = []; const toast = tc.ui.toast; tc.ui.toast = (m) => { T.push(m); }; X.down(at); for (let i = 0; i < 400 && tc.physJob; i++) tc.simulate(1 / 30); X.down(at); T.push(X.status()); tc.ui.toast = toast;
      const mine = O.all('number').find((q) => q.door === doors[0].id); out.hand = [mine?.n === id.n, O.all('number').length]; tc.undo(); out.hand.push(O.all('number').length); out.T = T; tc.setTool('wall'); out.ui = JSON.stringify(tc.ui.chips()).includes('Номер дома') && (await import('/src/i18n/en.js')).default?.['Номер дома'] === 'House number'; return out; });
    console.log('   row, its looks', JSON.stringify(o));
    check('town houses: each section plastered in its own colour, parted on the middle of the shared wall, its reveals with it; nothing left', !o.run.err && !o.run.on && o.fac.ok && !(o.left > 0) && !o.off && new Set(o.cnt).size === 3 && o.cnt.every((c) => c && !c.includes(',')), JSON.stringify([o.run, o.cnt, o.off, o.left]));
    check('town houses: every other section first, a day, then the one between; masking tape on the line, off after; the cap over the whole facade — 30 past the plaster, 60 below its top, falling in, no hole at the corners', o.day === 1 && o.tape[0] > 0 && !o.tape[1] && o.cap.out.every((v) => Math.abs(v - 138) <= 3) && Math.abs(o.cap.low + 60) <= 5 && o.cap.fall.every((v) => v >= 20 && v <= 30) && !o.cap.miss, JSON.stringify([o.day, o.tape, o.cap, o.says]));
    check('town houses: over each door a canopy, beside it its number — on the plaster, not in it; the numbers go up from the left; clear of the windows', o.can.every((q) => q && Math.abs(q.off - 108) < 3) && o.num.every((q) => q && q.sec && Math.abs(q.off - 108) < 3 && q.y > 1.4 && q.y < 1.9) && o.num.every((q, i, A) => !i || +q.n === +A[i - 1].n + 2) && o.free.every((v) => v > 0.1) && Math.abs(o.yard?.mat - o.hang) < 100, JSON.stringify([o.can, o.num, o.free, o.yard]));
    check('town houses: the jambs on the shaded side no brighter than the wall by them (1,3 at most), not black', o.sun > 0.2 && o.jamb.length === 6 && o.jamb.every(([k, w]) => w > 0.001 && k > 0.35 && k <= 1.3), JSON.stringify([o.sun, o.jamb]));
    check('a house number by hand: in the menu, a touch at the door, once; undone; all in English', o.ui && o.hand[0] && o.hand[1] === 3 && o.hand[2] === 2 && !/[А-Яа-яЁё]/.test([...o.T, ...o.log].join()) && o.T.length >= 3, JSON.stringify([o.hand, o.T, o.log, o.ui]));
    check('town houses: no console errors (the looks)', !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
  };
  await Promise.all([['e', english], ['v', looks], ['m', () => floor('m')], ['f', found], ['w', walls], ['a', () => floor('a')], ['b', () => floor('b')], ['c', () => floor('c')]].filter(([k]) => !only || only.includes(k)).map(([, f]) => f()));
}
// ---- 2hp. a tipped heap is no cone (the owner, 445: «сейчас они выглядят как конусы»): longer than wide, its top blunt, its sides uneven, its foot flatter than
// its flank; its volume to the litre; nothing steeper than the stuff lies ----
if (want("2hp")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, t = tc.terrain, CF = await import('/src/config.js'), S = CF.MODEL_SCALE, m = 1 / S, out = []; tc.renderer.render = () => {}; tc.settings.matMode = 'deliver'; let seed = 5; const rnd = Math.random; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [mat, key, m3, x, z] of [[1, 'sand', 5, -9, 5], [2, 'g5', 5, -3, 5], [3, 'g20', 10, 4, 5], [4, 'black', 3, 11, 5], [1, 'sand', 1, -9, 10]]) {
      const T = tc.materialTools[key], was = t.loose.slice(), p = tc.rig.target.clone().set(x * m, 0, z * m); tc.settings.delivery = m3; T.down(p); for (let i = 0; i < 900 && T.state !== 'idle'; i++) tc.simulate(1 / 30);
      const C = [], c = t.cell; let top = 0, V = 0, sx = 0, sz = 0; for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const i = iz * t.nx + ix, h = t.loose[i] - was[i]; if (h < 1e-5) continue; const X = t.toWorldX(ix), Z = t.toWorldZ(iz); C.push([X, Z, h, i]); top = Math.max(top, h); V += h; sx += X * h; sz += Z * h; }
      sx /= V; sz /= V; let a = 0, b = 0, q = 0; for (const [X, Z, h] of C) { a += h * (X - sx) ** 2; b += h * (Z - sz) ** 2; q += h * (X - sx) * (Z - sz); } a /= V; b /= V; q /= V; const D = Math.sqrt((a - b) ** 2 / 4 + q * q), long = Math.sqrt(((a + b) / 2 + D) / ((a + b) / 2 - D));
      // (how far it is from any body of revolution: what is left of its height once each ring round the middle has its mean taken off)
      const ring = new Map(); for (const [X, Z, h] of C) { const k = Math.round(Math.hypot(X - sx, Z - sz) / c / 2), e = ring.get(k) || [0, 0]; e[0] += h; e[1]++; ring.set(k, e); } let off = 0; for (const [X, Z, h] of C) { const e = ring.get(Math.round(Math.hypot(X - sx, Z - sz) / c / 2)); off += (h - e[0] / e[1]) ** 2; }
      const slope = (u, v) => { const s = []; for (const [, , h, i] of C) { if (h < u * top || h > v * top) continue; s.push(Math.atan(Math.hypot(t.loose[i + 1] - t.loose[i - 1], t.loose[i + t.nx] - t.loose[i - t.nx]) / (2 * c)) * 180 / Math.PI); } s.sort((e, f) => e - f); return [s[s.length >> 1], s[Math.floor(s.length * 0.98)]].map((e) => +e.toFixed(1)); };
      out.push({ key, m3: +(V * t.cellArea * S ** 3).toFixed(3), want: m3, top: +(top * S).toFixed(2), base: +(2 * Math.sqrt(C.length * t.cellArea / Math.PI) * S).toFixed(2), long: +long.toFixed(2), off: +(Math.sqrt(off / C.length) / top * 100).toFixed(1), blunt: +(C.filter((e) => e[2] > 0.9 * top).length / C.length * 100).toFixed(1), foot: slope(0.04, 0.15), flank: slope(0.35, 0.75), lies: +(Math.atan(CF.MATERIALS[mat].repose) * 180 / Math.PI).toFixed(0) });
    }
    // (what rolled off: beside the heap, none of it far; undone with it, back with it, the same; the heap raked away — none left)
    const strew = tc.objects.all('strew'), P = tc.particles, see = () => { P.update(0.01); return P.strewn; }, far = strew.map((r) => Math.max(...r.pts.filter((q) => !q[3]).map(([x, z]) => { let d = 1e9; for (let a = 0; a < 6.28; a += 0.2) for (let q = 0; q < 0.9; q += 0.05) { const X = x + Math.cos(a) * q * m, Z = z + Math.sin(a) * q * m; if (t.inside(X, Z) && t.topMat(t.index(X, Z)) === r.mat && t.loose[t.index(X, Z)] > 0.004 * m) { d = Math.min(d, q); break; } } return +d.toFixed(2); })));
    const s0 = see(), n = strew.map((r) => [r.mat, r.pts.length]), last = JSON.stringify(strew.at(-1).pts); tc.journal.undo(); const un1 = tc.objects.all('strew').length; tc.journal.undo(); const un2 = tc.objects.all('strew').length, s2 = see(); tc.journal.redo(); const back = JSON.stringify(tc.objects.all('strew').at(-1).pts) === last, s3 = see();
    const g5 = strew[0], L = t.loose; for (let i = 0; i < L.length; i++) if (L[i] > 0) t._pop(i, L[i]); t.version++; const gone = see();
    // (the barrow held on one spot: no cone either)
    tc.settings.matMode = 'bucket'; const T = tc.materialTools.sand, p = tc.rig.target.clone().set(-9 * m, 0, 0), was = t.loose.slice(); T.down(p); for (let i = 0; i < 1800 && T.poured * S ** 3 < 2; i++) tc.simulate(1 / 30); T.up(); for (let i = 0; i < 300 && T.state !== 'idle'; i++) tc.simulate(1 / 30);
    let V = 0, sx = 0, sz = 0, top = 0; const C = []; for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const i = iz * t.nx + ix, h = t.loose[i] - was[i]; if (h < 1e-5) continue; const X = t.toWorldX(ix), Z = t.toWorldZ(iz); C.push([X, Z, h]); V += h; sx += X * h; sz += Z * h; top = Math.max(top, h); } sx /= V; sz /= V; const ring = new Map(); for (const [X, Z, h] of C) { const k = Math.round(Math.hypot(X - sx, Z - sz) / t.cell / 2), e = ring.get(k) || [0, 0]; e[0] += h; e[1]++; ring.set(k, e); } let off = 0; for (const [X, Z, h] of C) { const e = ring.get(Math.round(Math.hypot(X - sx, Z - sz) / t.cell / 2)); off += (h - e[0] / e[1]) ** 2; }
    out.strew = { n, far, s0, un1, un2, s2, back, s3, gone, barrow: +(Math.sqrt(off / C.length) / top * 100).toFixed(1) };
    Math.random = rnd; return Object.assign([...out], { }).concat([{ strew: out.strew }]); });
  const st = o.pop().strew; console.log('   heaps', JSON.stringify(o), JSON.stringify(st));
  check('heaps: stones rolled off round the gravel and the topsoil, none off the sand, all within 0.65 m; undone and redone with the heap, gone with it; the barrow makes no cone', st.n.map((q) => q[0]).join() === '2,3,4' && st.n.every((q) => q[1] > 40 && q[1] < 110) && st.far.every((q) => q <= 0.65) && st.s0 > 150 && st.un1 === 3 && st.un2 === 2 && st.s2 < st.s0 && st.back && st.s3 === st.s0 && st.gone === 0 && st.barrow > 4, JSON.stringify(st));
  check('heaps: the volume to 1 %', o.every((q) => Math.abs(q.m3 - q.want) < 0.01 * q.want), JSON.stringify(o.map((q) => q.m3)));
  check('heaps: no cones — longer than wide, off any body of revolution by 5 % of its height or more, a blunt top (a cone: 1 % of its base over 0.9 of its height)', o.every((q) => q.long > 1.12 && q.long < 1.6 && q.off > 5 && q.blunt > 1.6), JSON.stringify(o.map((q) => [q.key, q.long, q.off, q.blunt])));
  check('heaps: the foot flatter than the flank, nothing steeper than the stuff lies (+ 3°)', o.every((q) => q.foot[0] < q.flank[0] - 3 && q.flank[1] < q.lies + 3 && q.flank[0] > q.lies - 6.5), JSON.stringify(o.map((q) => [q.key, q.foot, q.flank, q.lies])));
  check('heaps: no console errors', errors.length === 0, errors.slice(0, 3).join(' | ')); await browser.close();
}
// ---- 2pk. the choice of a plot (the owner, 445: «сделай их пустыми и чтобы во время выбора камера переносилась, или стрелками, и чтобы камеру можно было двигать
// и отдалять вручную»): every lot of the street empty at first, a board on each; the camera to the one chosen; fingers move it; the house sold stands on the
// lot bought, no neighbour's house goes ----
for (const LG of ['ru', 'en']) if (want("2pk")) {
  const B = await crewOpen(LG === 'en' ? 'en-US' : undefined), { page } = B, seed = (c, slot) => B.go(([c, slot]) => { localStorage.setItem('tc-career', JSON.stringify(c)); localStorage.setItem('tc-slot', slot); setTimeout(() => location.reload(), 30); }, [c, slot]);
  await seed({ cash: 200000, n: 1, k: 1, top: 3, site: null, sold: [] }, 'l1');
  await page.evaluate(() => { window.__cam = () => { const r = window.__tc.rig, S = 10.4651; for (let i = 0; i < 60; i++) window.__tc.simulate(1 / 30); return { x: +(r.target.x * S).toFixed(1), z: +(r.target.z * S).toFixed(1), d: +(r.dist * S).toFixed(1), yaw: +r.yaw.toFixed(2), k: window.__tc.levels.def.k }; }; });
  const o = await page.evaluate(async () => { const tc = window.__tc, W = await import('/src/world/street.js'), LV = await import('/src/core/levels.js'), out = {}; await tc.backdrop.street.load(); const q = (s) => document.querySelector(s);
    out.names = W.HOUSES.map((h) => h[0]); out.on = W.HOME_LOTS.map(([i]) => W.HOUSES[i][0]); out.boards = tc.scene.getObjectByName('for-sale-lots').children.length; out.sale = tc.backdrop.street.sale.map((m) => [m.count, m.visible]);
    // (nothing of the street's on an empty lot: no tree, no hedge, no car, no driveway on it)
    out.over = []; for (let k = 0; k < W.HOME_LOTS.length; k++) { const L = W.lotPlace(k); for (const t of tc.backdrop.street.plan.near) if (t[2] !== 5 && t[0] > L.x0 + 1 && t[0] < L.x1 - 1 && (L.own ? t[1] > -13 && t[1] < 13 : t[1] < -27 && t[1] > -54)) out.over.push(['tree', k, t[0], t[1]]); for (const d of W.drives()) if (!d.site && d.a[0] > L.x0 && d.a[0] < L.x1 && (L.own ? d.a[1] > -20 && d.a[1] < 13 : d.a[1] < -24 && d.a[1] > -55)) out.over.push(['drive', k]); for (const c of W.cars()) if (c[0] > L.x0 && c[0] < L.x1 && (L.own ? c[1] > -15 && c[1] < 13 : c[1] < -25 && c[1] > -55)) out.over.push(['car', k]); if (W.toRoad(L.board[0], L.board[1]) < 3) out.over.push(['board on the road', k]); }
    const see = () => { const c = window.__cam(), lot = LV.lotFor(LV.career(), c.k), L = W.lotPlace(lot), V = tc.camera.position.constructor, v = new V(L.board[0] / 10.4651, 0.12, L.board[1] / 10.4651).project(tc.camera); return { ...c, lot, off: +Math.hypot(c.x - L.x, c.z - L.board[1]).toFixed(1), sx: +v.x.toFixed(2), sy: +v.y.toFixed(2), sheet: +(1 - 2 * q('.lv-buy').getBoundingClientRect().top / innerHeight).toFixed(2) }; };
    out.see = [see()]; for (const k of [2, 3, 4, 5]) { q(`.lv-plots [data-k="${k}"]`).click(); out.see.push(see()); } q('.lv-buy [data-go="1"]').click(); out.next = see().k; q('.lv-buy [data-go="-1"]').click(); out.prev = see().k;
    out.text = q('.lv-buy').textContent; out.wide = [...document.querySelectorAll('.lv-plots b')].filter((b) => b.scrollWidth > b.parentElement.clientWidth || b.offsetWidth > b.parentElement.clientWidth - 2).length; out.low = [...document.querySelectorAll('.lv-buy button')].filter((b) => b.getBoundingClientRect().height < 40).length; out.at = window.__cam(); return out; });
  // (a finger turns it, two move it and spread it; whatever tool is in hand)
  const cdp = await page.context().newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await page.evaluate(() => { window.__tc.setTool('shovel'); }); await touch('touchStart', [[200, 250]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[200 + i * 10, 250]]); await touch('touchEnd', []); const turned = await page.evaluate(() => window.__cam());
  await touch('touchStart', [[150, 220], [250, 220]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[150 + i * 12, 220 + i * 6], [250 + i * 12, 220 + i * 6]]); await touch('touchEnd', []); const moved = await page.evaluate(() => window.__cam());
  await touch('touchStart', [[110, 220], [290, 220]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[110 + i * 8, 220], [290 - i * 8, 220]]); await touch('touchEnd', []); const out = await page.evaluate(() => window.__cam());
  console.log('   pick', LG, JSON.stringify({ ...o, text: undefined, turned, moved, out }));
  check(`plots (${LG}): every lot a house of the player's may take is empty from the first day, a board on each, nothing of the street's on it`, o.on.every((n) => n === 'none') && o.boards === 5 && o.sale.every(([n, v]) => n === 8 && !v) && !o.over.length, JSON.stringify([o.on, o.boards, o.sale, o.over]));
  check(`plots (${LG}): the camera goes to the lot chosen — its board in the picture, over the sheet; five lots, five places; the arrows go round`, new Set(o.see.map((q) => q.lot)).size === 5 && o.see.every((q) => Math.abs(q.sx) < 0.7 && q.sy < 0.92 && q.sy > q.sheet + 0.05) && o.next === 1 && o.prev === 5, JSON.stringify(o.see));
  check(`plots (${LG}): one finger turns the view, two move it and take it off, with a tool in hand too`, Math.abs(turned.yaw - o.at.yaw) > 0.2 && Math.hypot(moved.x - turned.x, moved.z - turned.z) > 2 && out.d > moved.d * 1.4, JSON.stringify([o.at, turned, moved, out]));
  check(`plots (${LG}): the sheet in its language, its buttons a finger high`, (LG === 'ru' ? /Участок 5/ : /Plot 5/).test(o.text) && (LG === 'ru' || !/[А-Яа-яЁё]/.test(o.text)) && !o.low && !o.wide, `${o.low} ${o.wide} ${o.text}`);
  // (bought: the site in the middle of the street, that lot no longer for sale; sold: the house of this build stands there, no other house gone)
  const bought = await page.evaluate(async () => { const LV = await import('/src/core/levels.js'); document.querySelector('.lv-plots [data-k="2"]').click(); const lot = LV.lotFor(LV.career(), 2); document.querySelector('.lv-buy .lv-main').click(); const l = window.__tc.levels, c = window.__cam(); const site = LV.career().site; l._keepHome = () => {}; l.sell({ total: 57000 }, [true, true, true]); const e = LV.career(); return { lot, site, c, sold: e.sold[0].lot, free: LV.freeLots(e).length, box: +(window.__tc.rig.limits.boxX * 10.4651).toFixed(0) }; });
  const W1 = await page.evaluate(async () => { const H = await import('/src/world/homes.js'), LV = await import('/src/core/levels.js'), W = await import('/src/world/street.js'), home = { w: 10, d: 8, h: 5, out: [11, 9], door: 0 }, before = W.HOUSES.map((h) => h[0]), sold = [{ n: 1, k: 2, lot: 4, price: 1, home }], st = H.standing(sold); W.setHomes(st, true); const after = W.HOUSES.map((h) => h[0]); W.setHomes([], true);
    const many = Array.from({ length: 12 }, (_, i) => ({ n: i + 1, lot: i % 8, price: 1, home })), all = H.standing(many); return { gone: before.filter((n, i) => n !== 'none' && after[i] !== n), at: after.indexOf('home1') === W.HOME_LOTS[4][0], old: H.standing([{ n: 3, price: 1, home }])[0].lot, all: all.length, newest: all.every((q) => q.n > 6), free: LV.freeLots({ sold: many }).length }; });
  console.log('   bought', JSON.stringify([bought, W1]));
  check(`plots (${LG}): the lot bought is where the house will stand; no neighbour's house goes; six houses at most, two lots always free`, bought.site.lot === bought.lot && bought.sold === bought.lot && bought.box === 24 && Math.abs(bought.c.x) < 1 && !W1.gone.length && W1.at && W1.old === 2 && W1.all === 6 && W1.newest && W1.free === 2, JSON.stringify([bought, W1]));
  check(`plots (${LG}): no console errors`, B.errors.length === 0, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// ---- 2yc. the plot by hired hands (the owner, 2026-12-23: «Пункт 3 делай»): a fence, a pool, a garden to the end on plots of every size, nothing through anything
// else; what a careless crew leaves out is found and taken off the plot's money; the materials as said when they were hired ----
// (the house by its three courses and its door — the crews ask for the slab, the outline, the way in; its price is the test 2yd's)
const yardSite = async (key, n, lang) => { const B = await crewOpen(lang); await crewSite(B, key, false, n); await B.page.evaluate(async () => { const tc = window.__tc, C = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), O = tc.objects, m = 1 / 10.4651, p = P.projectOf(tc), l = tc.levels, rf = l.refresh.bind(l); O.update(tc.budget.rec.id, { money: 300000 });
  C.clientHouse(tc, { ...p, courses: 3, ops: p.ops.map((q) => ({ ...q, noLintel: true })), belt: false, roof: null }); O.add({ type: 'window', key: 'door1', x: 0, z: (p.cz - p.b / 2) * m, w: 1000, h: 2277, y: 0.1 }); tc.wallView.dirty = true; tc.wallView._faces = null; for (let i = 0; i < 20; i++) tc.simulate(1 / 30);
  window.lightHouse = () => { l.refresh = (x) => { rf(x); if (l.st) { l.st.poured = true; l.st.open.ok = l.st.roof.ok = true; } }; l.refresh(true); }; window.lightHouse(); }); return B; };
// 2yc — a small plot, good crews; 2yl — the largest house, the largest pool, the whole garden; 2yb — careless crews; 2yr — the choice, the money, a reload half-way, in English
if (["2yc", "2yl", "2yb"].some((k) => want(k))) {
  const run = async (key, n, opts, tier = 1, bad = {}) => { const B = await yardSite(key, n), o = { key }; for (const k of ['fence', 'pool', 'garden']) o[k] = await B.page.evaluate(async ([k, opt, tier, bad]) => { const tc = window.__tc, Y = await import('/src/core/crewYard.js'), y0 = tc.levels.st.yard.mat, est = Y.yardMat(tc, k, opt), r = await window.crewRun(k, tier, bad, null, opt), q = tc.crews.quote(k, opt); return { opt, est: Math.round(est), mat: tc.levels.st.yard.mat - y0, till: r.paid - r.wage, wage: r.wage, left: q?.left, t: r.t, log: r.log, no: r.no, err: r.err, on: r.on }; }, [k, opts[k], tier, bad[k] || null]);
    Object.assign(o, await B.page.evaluate(async () => { const tc = window.__tc, l = tc.levels, O = tc.objects, M = 1 / 10.4651, Y = await import('/src/core/crewYard.js'), PO = await import('/src/world/pool.js'), G = await import('/src/world/garden.js'), LV = await import('/src/core/levels.js'), P = await import('/src/core/projects.js'), H = Y.houseBox(tc), out = { hit: [] }; l.refresh(true); const r = O.all('pool')[0];
      if (r) { const b = PO.pitBox(r).map((v) => v / M), gap = Math.hypot(Math.max(0, H[0] - b[2], b[0] - H[2]), Math.max(0, H[1] - b[3], b[1] - H[3])); out.pit = +gap.toFixed(2); }
      for (const p of O.all('path')) for (const q of G.kerbOuter(p)) for (const [x, z] of q) if (x / M > H[0] && x / M < H[2] && z / M > H[1] && z / M < H[3]) out.hit.push('path in the house');
      for (const p of O.all('plant')) { const x = p.x / M, z = p.z / M; if (x > H[0] - 0.2 && x < H[2] + 0.2 && z > H[1] - 0.2 && z < H[3] + 0.2) out.hit.push(p.kind + ' in the house'); if (O.all('path').some((q) => G.inQuads(G.kerbOuter(q), p.x, p.z))) out.hit.push(p.kind + ' on a path'); if (r) { const b = PO.pitBox(r); if (p.x > b[0] && p.x < b[2] && p.z > b[1] && p.z < b[3]) out.hit.push(p.kind + ' in the pool'); } }
      out.n = Object.fromEntries(['fence', 'pool', 'path', 'lawn', 'plant', 'siteprop'].map((k) => [k, O.all(k).length])); { // (the realist's numbers, 431; mm)
        const LN = await import('/src/world/lawn.js'), F = O.all('fence')[0], t = tc.terrain, mm = (v) => Math.round(v / M * 1000), P = O.all('path'), quant = (a, q) => a.sort((x, y) => x - y)[Math.floor(a.length * q)], q = (out.real = {}), kerbs = P.flatMap((p) => G.kerbsOf(p).map((k) => k.p)), g0 = P[0].g;
        const all = P.flatMap((p) => G.kerbOuter(p)), near = (x, z, d) => G.inQuads(all, x + d * M, z) || G.inQuads(all, x - d * M, z) || G.inQuads(all, x, z + d * M) || G.inQuads(all, x, z - d * M);
        const turf = [], bare = [], spill = []; for (const w of O.all('lawn')) { const c = LN.cellsOf(tc, w); for (const e of c) if (near(e.x, e.z, 0.3)) turf.push(mm(t.heightAt(e.x, e.z) - g0) + 15 - 50); const xs = w.poly.map((e) => e[0]), zs = w.poly.map((e) => e[1]); q.under = (q.under || 0) + (r ? c.filter((e) => { const b = PO.worldBox(r, (() => { const R = PO.deckRing(r, r.base.w); return [R[0][0], R[0][1], R[1][2], R[1][3]]; })()); return e.x > b[0] && e.x < b[2] && e.z > b[1] && e.z < b[3]; }).length : 0); void xs; void zs; }
        q.turf = [quant(turf, 0.05), quant(turf, 0.95)];
        for (let x = -17.5; x < 17.5; x += 0.1) for (let z = -13; z < 0; z += 0.1) if (!G.inQuads(all, x * M, z * M) && near(x * M, z * M, 0.2)) bare.push(mm(t.heightAt(x * M, z * M) - g0)); q.trench = quant(bare, 0.03);
        const N = kerbs.length, own = P.flatMap((p, i) => G.kerbsOf(p).map(() => i)), bb = kerbs.map((k) => [Math.min(...k.map((e) => e[0])), Math.min(...k.map((e) => e[1])), Math.max(...k.map((e) => e[0])), Math.max(...k.map((e) => e[1]))]); q.kerbHit = 0; for (let i = 0; i < N; i++) { for (let j = 0; j < i; j++) if (own[i] !== own[j] && Math.min(bb[i][2], bb[j][2]) - Math.max(bb[i][0], bb[j][0]) > 0.004 * M && Math.min(bb[i][3], bb[j][3]) - Math.max(bb[i][1], bb[j][1]) > 0.004 * M) q.kerbHit++; const c = [(bb[i][0] + bb[i][2]) / 2, (bb[i][1] + bb[i][3]) / 2]; if (P.some((p) => G.inQuads(G.paveQuads(p), ...c))) q.kerbHit++; }
        const st = P.find((p) => p.W > 2000); q.stand = st ? +(G.lengthOf(st) / M).toFixed(2) : 0; q.gate = F.gates.map((e) => [e.type, e.swing]); q.side = [...new Set(F.rails.map((e) => e.side))]; q.lamps = O.all('plant').filter((p) => ['bollard'].includes(p.kind)).length; q.ext = r?.base.ext; q.str = 0; tc.gardenView.parts.get('F' + F.id).sub.string?.traverse((e) => { if (e.isLine) q.str++; }); q.days = +((tc.clock) / 220 * 3).toFixed(1); }
      out.gates = O.all('fence')[0]?.gates.map((g) => g.type); out.q = l.st.yard.q; const p = P.projectOf(tc), A = LV.priceOf(l.def, l.st, p); out.pay = { house: A.house, ...A.Y }; out.yard = [l.st.yard.mat, l.st.yard.work]; return out; })); o.errors = B.errors.slice(0, 3); await B.browser.close(); return o; };
  const BAD = { fence: ['thin', 'hinge'], pool: ['coat'], garden: ['geo'] };
  for (const [sec, ...c] of [['2yc', 'a2', 1, { fence: 'picket', pool: 's', garden: 'front' }], ['2yl', 'm3', 4, { fence: 'slat', pool: 'l', garden: 'all' }], ['2yb', 'a2', 1, { fence: 'prof', pool: 's', garden: 'front' }, 0, BAD]]) if (want(sec)) {
    const r = await run(...c), K = ['fence', 'pool', 'garden'], low = sec === '2yb'; console.log('   yard crews', sec, JSON.stringify(r));
    check(`hired for the plot, ${sec}: the fence, the pool, the garden — each to its end, no trouble on the way`, K.every((k) => !r[k].no && !r[k].on && !r[k].err && r[k].left <= 0.02) && r.n.fence === 1 && r.n.pool === 1 && r.n.path === 2 && r.n.lawn >= 1 && r.n.plant >= 4 && r.gates.includes('wicket') && r.gates.length === 2, JSON.stringify([K.map((k) => [r[k].left, r[k].on, r[k].err, r[k].log.at(-1)]), r.n, r.gates]));
    check(`hired for the plot, ${sec}: nothing through the house, the pool, a path; the pit 2 m from the foundation`, !r.hit.length && r.pit >= 2 - 0.01, JSON.stringify([r.hit, r.pit]));
    const Q = r.real; check(`hired for the plot, ${sec}: the turf 0 … 40 mm under the kerbs' tops, no trench beside them, no kerb across the paving, no turf under the terrace`, Q.turf[0] >= -40 && Q.turf[1] <= 0 && Q.trench >= -40 && Q.kerbHit === 0 && Q.under === 0, JSON.stringify(Q));
    check(`hired for the plot, ${sec}: the fence's face to the street, no string left, the gate opens inward or slides where a car would stand in its way; a lamp every 3 m; the days between`, Q.side.join() === '-1' && Q.str === 0 && Q.gate.every(([k, w]) => w === 'back' || k === 'slide') && (Q.stand >= 6.7 || Q.gate.some(([k]) => k === 'slide')) && Q.lamps >= 4 && Q.ext.length >= 1 && Q.days >= 20, JSON.stringify(Q));
    check(`hired for the plot, ${sec}: ${low ? 'what they left out is found, all of it' : 'no mistakes'}`, Object.keys(r.q).length === 4 && Object.values(r.q).every((v) => v === !low), JSON.stringify(r.q));
    check(`hired for the plot, ${sec}: the materials as said at hiring, ± 15 %`, low || K.every((k) => Math.abs(r[k].till / r[k].est - 1) < 0.15), JSON.stringify(K.map((k) => [r[k].est, r[k].till])));
  }
}
// 2yp — the pool's own machines and kit (the owner, 2026-12-23: «Делай» — the realist's list 431): the excavator and the truck at the pit, the ladder, the pump and the filter
for (const [key, n, opt] of [['a2', 1, 's'], ['m3', 4, 'l']]) if (want('2yp')) {
  const B = await yardSite(key, n), o = await B.page.evaluate(async (opt) => {
    const tc = window.__tc, M = 1 / 10.4651, O = tc.objects, mt = tc.machineTool, T3 = await import('three'), PO = await import('/src/world/pool.js'), K = await import('/src/world/poolKit.js'), Y = await import('/src/core/crewYard.js'), H = Y.houseBox(tc), out = { dig: 0, seen: 0, edge: 9, wall: 9, gap: 9, low: 9, full: 0 }, v = new T3.Vector3(), t = tc.terrain;
    // (every frame of the dig: the ground under the tracks and the wheels, how near the house they come, how deep the teeth go, the soil in the truck's body)
    const sim = tc.simulate.bind(tc), foot = (m, l, w) => [-1, -0.5, 0, 0.5, 1].flatMap((a) => [-1, 1].map((b) => { const c = Math.cos(m.yaw), s = Math.sin(m.yaw); return [m.x + (a * l * c + b * w * s) * M, m.z + (-a * l * s + b * w * c) * M]; }));
    tc.simulate = (d) => { sim(d); const j = tc.physJob, r = O.all('pool')[0]; if (!r || !j || j.done || !(j.steps.length > 20) || r.floor != null || j.k >= j.steps.length - 1) return; out.dig++; const E = mt.exc, T = mt.truck; if (!E?.root.visible || !T?.root.visible) return; out.seen++;
      for (const [x, z] of [...foot(E, 1.25, 1.1), ...foot(T, 2.2, 0.8)]) { out.edge = Math.min(out.edge, (t.heightAt(x, z) - r.g) / M); out.wall = Math.min(out.wall, Math.max(H[0] - x / M, x / M - H[2], H[1] - z / M, z / M - H[3])); }
      out.gap = Math.min(out.gap, Math.hypot(E.x - T.x, E.z - T.z) / M); E.teethWorld(v); out.low = Math.min(out.low, (v.y - r.g) / M); out.full = Math.max(out.full, T.load); };
    const r = await window.crewRun('pool', 1, null, null, opt); tc.simulate = sim; const q = O.all('pool')[0], D = PO.deckRing(q, 1500), e = K.eqRect(q.eq), b = K.toM(K.eqBox(q)), over = (a, c) => a[0] < c[2] && a[2] > c[0] && a[1] < c[3] && a[3] > c[1];
    out.end = { err: r.err, on: r.on, t: r.t, ladder: q.ladder, eq: q.eq, exc: mt.exc.root.visible, truck: mt.truck.root.visible, deck: [...D, ...(q.base.ext || [])].some((c) => over(e, c)), house: over(b, H), next: tc.wallTool.pool.next(q)[0], log: r.log };
    // (by the player's finger: the ladder where a light is — beside it; by a corner — half a metre in; a wider terrace — the pad farther out)
    const E = PO.embeds(q), at = (s) => K.ladderNear(q, s, 20); out.shy = [at(E.light[0].a), at(60)].map((l) => l && [l.side, l.a, Math.min(...[...E.inlet, ...E.light].map((x) => Math.abs(x.a - l.a)))]); const far = K.eqPlace(tc, { ...q, eq: null, base: null }, 2000); out.far = far && !PO.deckRing(q, 2000).some((c) => over(K.eqRect(far), c));
    const g = tc.poolView.parts.get(q.id); for (let i = 0; i < 100 && !g.sub.ladder.userData.ready; i++) await new Promise((z) => setTimeout(z, 50)); g.g.updateMatrixWorld(true); const bx = new T3.Box3().setFromObject(g.sub.ladder); out.lad = [(bx.min.y - PO.floorTopY(q)) / M, (bx.max.y - PO.rimY(q)) / M].map((x) => +x.toFixed(2)); return out;
  }, opt);
  console.log('   pool kit', key, JSON.stringify(o));
  check(`the pool ${key}: dug by the excavator into the truck — on firm ground, clear of the house, down to the bottom`, o.dig > 300 && o.seen === o.dig && o.edge > -0.05 && o.wall > 0.3 && o.gap > 2.3 && o.low < -1.7 && o.low > -2.1 && o.full > 0.5 && !o.end.exc && !o.end.truck, JSON.stringify([o.dig, o.seen, o.edge, o.wall, o.gap, o.low, o.full, o.end.exc]));
  check(`the pool ${key}: the ladder, the pump and the filter by the crew, nothing through anything, nothing left to do`, !o.end.err && !o.end.on && !!o.end.ladder && !!o.end.eq && !o.end.deck && !o.end.house && o.end.next === null && o.lad[0] > 0.3 && o.lad[0] < 0.7 && o.lad[1] > 0.55 && o.lad[1] < 0.75, JSON.stringify([o.end, o.lad]));
  check(`the pool ${key}: the ladder keeps off the lights and the corners, the pad off a wider terrace`, o.shy.every((l) => l && l[1] >= 500 && l[2] >= 400) && o.far === true, JSON.stringify([o.shy, o.far]));
  check(`the pool ${key}: no console errors`, !B.errors.length, JSON.stringify(B.errors.slice(0, 3))); await B.browser.close();
}
// 2yq — the same by the player's own finger, in free building: the pit marked, dug by the machines (the site's things about), undone whole; the ladder, the pump on a pool that has its coping
if (want('2yq')) {
  const B = await crewOpen(); await B.ready(); const o = await B.page.evaluate(async () => {
    const tc = window.__tc, M = 1 / 10.4651, O = tc.objects, F = tc.wallTool.pool, s = tc.settings, PO = await import('/src/world/pool.js'), D = await import('/src/core/poolDig.js'), V = (await import('three')).Vector3, out = { said: [] }, t = tc.terrain, ui = tc.ui.toast.bind(tc.ui); tc.ui.toast = (m) => { out.said.push(String(m).slice(0, 60)); ui(m); };
    const run = async (n = 9000) => { for (let i = 0; i < n && (tc.physJob || tc.physLoading); i++) { tc.simulate(1 / 30); if (i % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } }, tap = (L, x, z) => { s.poolLayer = L; F.down(new V(x, 0.05, z)); };
    const rec = PO.newPool(tc, new V(0, 0, 0)).rec, id = O.add({ ...rec, L: 6000, W: 3000 }).id, q = () => O.get(id), mid = () => PO.PW(q(), 3000, 1500), deep = () => +((t.heightAt(...mid()) - rec.g) / M).toFixed(2); out.place = !!D.digPlace(tc, q()); const d0 = deep(), u0 = tc.budget?.money;
    tap('dig', ...mid()); for (let i = 0; i < 400 && !tc.physJob; i++) await new Promise((r) => setTimeout(r, 50)); out.steps = tc.physJob?.steps.length; for (let i = 0; i < 300; i++) tc.simulate(1 / 30); out.half = tc.machineTool.exc.root.visible; tc.physJob.abort(); out.back = [deep() - d0, tc.machineTool.exc.root.visible, tc.machineTool.truck.root.visible]; tap('dig', ...mid()); await run(); out.deep = deep(); out.off = [tc.machineTool.exc.root.visible, tc.machineTool.truck.root.visible]; tc.journal.undo?.(); await run(); for (let i = 0; i < 10; i++) tc.simulate(1 / 30); out.undone = deep();
    // (a bowl with its coping: the tap by a light, then beyond the terrace)
    const b = { stripped: true, fill: 1, kind: 'pool', type: 'belt' }, get = F._belts.bind(F); F._belts = () => ({ fb: b, wb: b }); O.update(id, { cope: PO.copeLayout(q()).map((sd) => '1'.repeat(sd.n)) });
    tap('ladder', ...PO.PW(q(), 2000, 30)); await run(); out.ladder = q().ladder; tap('eq', ...PO.PW(q(), 3000, 5200)); await run(); out.eq = q().eq; tap('eq', ...PO.PW(q(), 3000, -2300)); await run(); out.eq2 = q().eq; F._belts = get; return out;
  }); console.log('   pool by hand', JSON.stringify(o));
  check('the pool by the finger: the machines dig it, a stopped dig and an undo leave the ground as it was', o.place && o.steps > 20 && o.half && Math.abs(o.back[0]) < 0.02 && !o.back[1] && !o.back[2] && Math.abs(o.deep + 1.85) < 0.05 && !o.off[0] && !o.off[1] && Math.abs(o.undone) < 0.05, JSON.stringify(o));
  check('the pool by the finger: the ladder beside the light, the pump where it is tapped, moved by the next tap', o.ladder?.side === 0 && Math.abs(o.ladder.a - 2000) >= 400 && o.eq?.t > 4000 && o.eq2?.t < -1500, JSON.stringify([o.ladder, o.eq, o.eq2]));
  check('the pool by the finger: no console errors', !B.errors.length, JSON.stringify(B.errors.slice(0, 3))); await B.browser.close();
}
// 2yw — the crews and the rain (the owner, 2026-12-23: «Делай» — the realist's list 431): what the rain does not spoil goes on, the rest is waited out; no rain on a fresh pour; the wait skipped by a button
for (const LG of ['ru', 'en']) if (want('2yw')) {
  const B = await crewOpen(LG); await crewSite(B, 'a2'); const o = await B.page.evaluate(async () => {
    const tc = window.__tc, C = tc.crews, sky = tc.sky, O = tc.objects, t = tc.terrain, st = tc.settings, l = tc.levels, out = {}, bar = () => document.getElementById('crew-bar'), conc = () => { let n = 0; for (let i = 0; i < t.conc.length; i++) if (t.conc[i] > 0.001) n++; return n; };
    const pourOn = () => /Льют бетон|Pouring the concrete/.test(C.now || '') && !!tc.physJob, go = async (stop, max = 400) => { let s = 0, k = 0; const log = []; while (C.rec && s < max && !stop()) { if (tc.physLoading || /Едет|on its way/.test(C.now || '')) { await new Promise((r) => setTimeout(r, 40)); if (tc.physJob) C.now = null; } tc.simulate(1 / 30); s += 1 / 30; if (C.now && C.now !== log.at(-1)) log.push(C.now); if (++k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } return [Math.round(s), log]; };
    const pours = (on) => { st.weather = 'auto'; sky.raining = on; sky.rain = sky.over = sky.wet = on ? 1 : 0; sky.weatherT = 1e5; };
    // (in the pouring rain: the pit, the bed, the boards, the bars — then they stand)
    pours(true); l.refresh(true); out.hired = C.hire('concrete', 1); O.update(C.rec.id, { bad: [] }); out.wet = await go(() => C.waits); out.cage = O.all('cage').length; const c0 = conc(), h0 = tc.clock; await go(() => false, 40); out.stood = [conc() - c0, C.waits, tc.physJob ? 1 : 0, Math.round(tc.clock - h0)]; out.bar = bar().innerText.replace(/\n/g, ' '); const b = bar().getBoundingClientRect(), q = bar().querySelector('button'), r = q.getBoundingClientRect(); out.fits = [r.right <= b.right, b.right <= innerWidth, bar().querySelector('small').getBoundingClientRect().right <= r.left + 1, Math.round(b.height)];
    // (the weather set to rain for good by the player: the button turns it to its own course)
    st.weather = 'rain'; tc.simulate(1 / 30); const h1 = tc.clock; q.click(); out.skip = [st.weather, sky.raining, sky.rain, Math.round(tc.clock - h1), C.waits]; await go(pourOn, 30); out.poured = pourOn();
    // (the time of the next weather is up while they pour: no rain till it has set — then it may come)
    sky.weatherT = 0; const rnd = Math.random; Math.random = () => 0.1; let during = 0, after = null; for (let k = 0; k < 6000 && after === null; k++) { const on = pourOn(); tc.simulate(1 / 30); if (on && sky.raining) during++; if (sky.raining) after = +(tc.clock - (C.freshUntil - 25)).toFixed(1); if (k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } Math.random = rnd; out.hold = [during, after];
    pours(false); out.end = [(await go(() => false))[1], !!C.rec, C.err || null];
    // (the masons: the rain begins — the course begun is finished, the next waits; it stops by itself — they go on; the damp course waits for a dry base)
    l.refresh(true); out.mason = C.hire('mason', 1); O.update(C.rec.id, { bad: [] }); pours(false); sky.wet = 0.9; await go(() => C.waits, 20); out.damp = C.now; sky.wet = 0.5; await go(() => O.all('unit').length > 20, 200); sky.wet = 0; pours(true); await go(() => C.waits, 60); const n0 = O.all('unit').length; await go(() => false, 20); out.course = [n0, O.all('unit').length - n0, C.now]; pours(false); await go(() => O.all('unit').length > n0, 60); out.on = O.all('unit').length - n0;
    C.fast = true; pours(true); sky.weatherT = 60; await go(() => C.waits, 60); const w0 = sky.weatherT; await go(() => false, 10); out.fast = +(w0 - sky.weatherT).toFixed(1);
    // (every kind has its words; indoors — no weather)
    const RN = (await import('/src/core/crews.js')).RAIN, K = Object.keys(RN); out.words = K.map((k) => C.rain(k)[0]); sky.rain = 0; out.near = K.map((k) => C.rain(k)[0]); pours(false); C.freshUntil = -1e9; out.dry = K.filter((k) => C.rain(k));
    // (how wet the base may be, either side of the limit; the forecast: nothing new on what has not set, what is fresh is finished even in the rain)
    out.lim = K.filter((k) => { const d = RN[k].dry; sky.wet = d ? d + 0.03 : 1; const a = !!C.rain(k); sky.wet = d ? d - 0.03 : 1; return a !== !!d || C.rain(k); }); sky.wet = 0; C.freshUntil = tc.clock + 20; sky.weatherT = 0; out.due = C.rain('pour')?.[0]; out.due2 = [C.holdsRain, C.rain('glue', true)]; pours(true); out.go = [C.rain('glue', true), !!C.rain('glue')]; C.freshUntil = -1e9; out.go.push(!!C.rain('glue', true));
    // (days gone by dry it; a rain that lasts longer than they goes on; one set by the player stays)
    C.wetK = null; pours(false); sky.wet = 1; C.days(); out.pass = [sky.wet]; pours(true); sky.weatherT = 100; C.days(); out.pass.push(sky.raining, sky.rain); pours(true); sky.weatherT = 1000; C.days(); out.pass.push(sky.raining); pours(true); st.weather = 'rain'; C.days(); out.pass.push(sky.raining); 
    // (a puddle where the ground is dug or filled: gone from there; none on sand)
    pours(true); sky.pool = 1; tc.simulate(1 / 30); const G = sky.puddles.children, off = () => Math.max(...G.map((m) => Math.abs(m.userData.p.h - t.heightAt(m.userData.p.x, m.userData.p.z)) * 10465.1)), P0 = G[0].userData.p; out.pud = [G.length]; const R = 0.12; for (let i = 0; i < t.nat.length; i++) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ(Math.floor(i / t.nx)); if (Math.hypot(x - P0.x, z - P0.z) < R) { t.lH[i * (t.lH.length / t.nat.length)] -= 0.03; t.nat[i] -= 0.03; } } t._touch?.(0, 0, t.rx, t.rz); out.pud.push(Math.round(off())); for (let i = 0; i < 70; i++) tc.simulate(1 / 30); out.pud.push(+off().toFixed(1), G.length); pours(false); return out;
  }); console.log('   crews and the rain', LG, JSON.stringify(o)); const ru = LG === 'ru';
  check(`crews and the rain, ${LG}: the pit, the boards and the bars are done in the rain, the pour waits`, o.hired && o.wet[1].length >= 5 && o.cage === 1 && o.stood[0] === 0 && o.stood[1] && !o.stood[2] && (ru ? /Дождь: бетон не льют.*Переждать/ : /Rain: no pouring.*Skip a day/).test(o.bar) && o.fits.slice(0, 3).every(Boolean), JSON.stringify([o.wet, o.cage, o.stood, o.bar, o.fits]));
  check(`crews and the rain, ${LG}: the wait skipped — a day gone, the sky clear, the concrete poured; no rain on it till it sets`, o.skip[0] === 'auto' && !o.skip[1] && o.skip[2] === 0 && Math.abs(o.skip[3] - 73) < 2 && !o.skip[4] && o.poured && o.hold[0] === 0 && o.hold[1] >= 25 && !o.end[1] && !o.end[2], JSON.stringify([o.skip, o.poured, o.hold, o.end]));
  check(`crews and the rain, ${LG}: the masons stop between courses and go on after it; a wet base dries first`, o.mason && (ru ? /Сохнет/ : /drying/).test(o.damp) && o.course[1] === 0 && o.on > 0 && o.fast > 25, JSON.stringify([o.damp, o.course, o.on, o.fast]));
  check(`crews and the rain, ${LG}: each kind of work has its reason, its dry base, its time to set; the forecast; what is fresh is finished`, o.words.length === 11 && o.words.every((w) => (ru ? /^Дождь: / : /^Rain: /).test(w)) && o.near.every((w) => (ru ? /^Скоро дождь: / : /^Rain is coming: /).test(w)) && !o.dry.length && !o.lim.length && (ru ? /Обещают/ : /forecast/).test(o.due) && o.due2[0] && o.due2[1] === null && o.go[0] === null && o.go[1] && o.go[2], JSON.stringify([o.words, o.near, o.dry, o.lim, o.due, o.due2, o.go]));
  check(`crews and the rain, ${LG}: days gone by dry the site; a puddle does not hang over what is dug`, o.pass[0] < 0.1 && !o.pass[1] && o.pass[2] === 0 && o.pass[3] && o.pass[4] && o.pud[0] > 3 && o.pud[1] > 100 && o.pud[2] < 10 && o.pud[3] > 3, JSON.stringify([o.pass, o.pud]));
  if (process.env.SHOT && ru) { await B.page.evaluate(() => { const tc = window.__tc; tc.sky.raining = true; tc.sky.rain = tc.sky.over = 1; tc.settings.weather = 'rain'; }); await B.page.waitForTimeout(3000); await B.page.screenshot({ path: process.env.SHOT }); }
  check(`crews and the rain, ${LG}: no console errors`, !B.errors.length, JSON.stringify(B.errors.slice(0, 3))); await B.browser.close();
}
// 2yx — a facade in the rain (the realist, 433): the mesh goes into the fresh glue, the plaster of a side is floated — then they stand
if (want('2yx')) {
  const B = await crewOpen(); await crewSite(B, 'a1'); const o = await B.page.evaluate(async () => {
    const tc = window.__tc, C = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), O = tc.objects, W = tc.crews, sky = tc.sky, l = tc.levels, out = {}, p = P.projectOf(tc); O.update(tc.budget.rec.id, { money: 200000 }); C.clientHouse(tc, { ...p }); tc.wallView.dirty = true; tc.wallView._faces = null; for (let i = 0; i < 20; i++) tc.simulate(1 / 30); if (W.quote('mason')?.left > 0.001) await window.crewRun('mason', 1); l.refresh(true);
    const set = (on) => { tc.settings.weather = 'auto'; sky.raining = on; sky.rain = sky.over = sky.wet = on ? 1 : 0; sky.weatherT = 1e5; }, run = async (stop, max) => { const log = []; let s = 0, k = 0; while (W.rec && s < max && !stop()) { tc.simulate(1 / 30); s += 1 / 30; if (W.now && W.now !== log.at(-1)) log.push(W.now); if (++k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } return log; }, after = async (re) => { await run(() => re.test(W.now || '') && tc.physJob, 500); const j = tc.physJob; await run(() => tc.physJob !== j, 100); };
    set(false); out.hired = W.hire('facade', 1); O.update(W.rec.id, { bad: [] }); W.fast = true; await after(/Базовый слой/); set(true); out.glue = await run(() => W.waits, 200); out.w1 = W.waits; set(false); await after(/Наносят/); set(true); out.pl = await run(() => W.waits, 300); out.w2 = W.waits; out.left = O.all('facade').filter((q) => Object.keys(q.pl || {}).length && !q.fl?.v?.length).length; set(false); out.end = (await run(() => false, 900)).length; out.on = !!W.rec; out.err = W.err || null; { const F = (await import('/src/world/facade.js')).facadeFaces(O), g = F.filter((f) => f.topAt); out.gable = [g.length, g.filter((f) => f.flash?.length).length]; } return out;
  }); console.log('   a facade in the rain', JSON.stringify(o)); const tail = (a) => a.filter((x) => !/Базовый слой|Наносят/.test(x));
  check('a facade in the rain: the mesh into the fresh glue, then they stand; no new wall begun', o.hired && o.w1 && /Раскатывают/.test(tail(o.glue)[0]) && /Вдавливают/.test(tail(o.glue)[1]) && /^Дождь/.test(o.glue.at(-1)) && tail(o.glue).length === 3, JSON.stringify(o.glue));
  check('a facade in the rain: the side plastered is floated, then they stand; finished when it is dry', o.w2 && o.pl.some((x) => /Затирают/.test(x)) && /^Дождь/.test(o.pl.at(-1)) && o.left === 0 && !o.on && !o.err, JSON.stringify([o.pl, o.left, o.on, o.err]));
  check('a gable has no drip flashing by the ridge: the roof is over it', o.gable[0] === 2 && o.gable[1] === 0, JSON.stringify(o.gable));
  check('a facade in the rain: no console errors', !B.errors.length, JSON.stringify(B.errors.slice(0, 3))); await B.browser.close();
}
for (const LG of ['ru', 'en']) if (want("2yr")) {
  const B = await yardSite('a2', 1, LG), { page } = B, o = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, out = {}; l.show(true); const row = document.querySelector('#task-panel [data-yard]'); out.row = row?.textContent; out.btn = [...row.querySelectorAll('[data-crew]')].map((b) => b.dataset.crew); row.querySelector('[data-crew=pool]').click(); const sh = () => document.querySelector('.lv-screen'); out.a = sh().textContent; sh().querySelector('[data-opt=l]')?.click(); out.b = sh().textContent; sh().querySelector('.icon').click();
    l.hireSheet('fence'); out.f = sh().textContent; sh().querySelector('[data-opt=mesh]').click(); const m0 = tc.budget.money, b = sh().querySelector('[data-t="1"]'); out.said = +b.textContent.replace(/\D/g, ''); b.click(); out.paid = m0 - tc.budget.money; out.rec = { ...tc.crews.rec }; for (let t = 0; t < 40; t += 1 / 30) tc.simulate(1 / 30); out.half = tc.objects.all('fence')[0]?.pegs.filter((q) => q.hole || q.post).length; await tc.saveNow?.(); return out; });
  Object.assign(o, await page.evaluate(async () => { const tc = window.__tc; const at = tc.crews.rec && { ...tc.crews.rec }; return { at }; }));
  console.log('   hiring for the plot', LG, JSON.stringify(o));
  check(`hiring for the plot, ${LG}: three crews offered, the size chosen changes the price, what is said is what is paid`, o.btn.join() === 'fence,garden,pool' && o.a !== o.b && o.said === o.paid && o.rec.opt === 'mesh' && o.half > 2, JSON.stringify([o.btn, o.said, o.paid, o.rec, o.half]));
  check(`hiring for the plot, ${LG}: the words`, LG === 'ru' ? /бассейн/i.test(o.a) && /столбы/i.test(o.row) : ![o.row, o.a, o.b, o.f].some((t) => /[а-яё]/i.test(t)), JSON.stringify([o.row, o.a, o.f])); check(`hiring for the plot, ${LG}: no errors`, !B.errors.filter((e) => !/404/.test(e)).length, JSON.stringify(B.errors.slice(0, 3))); await B.browser.close();
}
// 2sl — the owner, 444: «торчит арматура», «игра сильно глючит, телефон греется, вылетает», «бригада не заложила шпильки под мауэрлат»: with the player's own slab
// set to 300 the crew's cage is in its concrete; an old cage standing out let down; the ground reckoned only where it changes; the machines' textures; the pace; the studs
if (want("2sl")) {
  const B = await crewOpen(), { page, errors } = B; await crewSite(B, 'a1');
  const o = await page.evaluate(async () => { const tc = window.__tc, O = tc.objects, t = tc.terrain, MM = 1 / 10465.1, out = {}, SS = await import('/src/world/slabSide.js'), PC = await import('/src/core/pace.js'); tc.settings.slab = 300;
    // (cells of the ground's mesh reckoned anew, a frame, by the crew's step)
    const W = {}, um = t._updateRect.bind(t); let n = 0; t._updateRect = (b) => { n += (b.x1 - b.x0 + 11) * (b.z1 - b.z0 + 11); return um(b); }; const sim = tc.simulate; tc.simulate = (s, d) => { const k = tc.crews.now || '-'; n = 0; const a = performance.now(); sim(s, d); const q = (W[k] ||= [0, 0, 0]); q[0]++; q[1] += n; q[2] += performance.now() - a; };
    const r = await window.crewRun('concrete', 1); tc.simulate = sim; t._updateRect = um; const ol = O.all('outline')[0]; let cells = 0; for (let i = 0; i < t.conc.length; i++) if (t.conc[i] > 1e-6) cells++; out.err = r.err; out.log = r.log; out.work = Object.fromEntries(Object.entries(W).map(([k, q]) => [k, [q[0], +(q[1] / q[0] / cells).toFixed(2), +(q[2] / q[0]).toFixed(1)]]));
    const cover = () => { const c = O.all('cage').find((q) => q.outlineId === ol.id); let up = -1e9; for (const b of c.bars) for (const x of [0.02, 0.5, 0.98]) { const X = b[0] + (b[3] - b[0]) * x, Z = b[2] + (b[5] - b[2]) * x, i = t.index(X, Z); up = Math.max(up, (b[1] + b[6] / 2 - t.nat[i] - t.loose[i] - t.conc[i]) / MM); } for (const u of c.ubars) { const i = t.index(u[0] + u[3] * 100 * MM, u[2] + u[4] * 100 * MM); up = Math.max(up, (u[1] + u[5] + u[6] / 2 - t.nat[i] - t.loose[i] - t.conc[i]) / MM); } return Math.round(up); };
    out.cover = cover(); { let lo = 1e9, hi = 0; const S = []; for (let i = 0; i < t.conc.length; i++) if (t.conc[i] > 100 * MM) S.push(t.nat[i] + t.loose[i] + t.conc[i]); S.sort((a, b) => a - b); lo = S[S.length * 0.01 | 0]; hi = S[S.length * 0.99 | 0]; out.flat = Math.round((hi - lo) / MM); let comp = 0, m = 0; for (let i = 0; i < t.conc.length; i++) if (t.conc[i] > 100 * MM) { m++; if (t.comp[i] > 0.8) comp++; } out.comp = +(comp / m).toFixed(3); }
    // (as it was cast till 443: the cage of a 300 slab)
    { const c = O.all('cage').find((q) => q.outlineId === ol.id), ys = c.bars.map((b) => b[1]), mid = (Math.min(...ys) + Math.max(...ys)) / 2, e = 50 * MM, up = (b, I) => b.map((q, k) => (I.includes(k) ? q + e : q)); O.update(c.id, { bars: c.bars.map((b) => (b[1] > mid ? up(b, [1, 4]) : b)), ties: c.ties.map((b) => (b[1] > mid ? up(b, [1]) : b)), frogs: c.frogs.map((b) => up(b, [4])), ubars: c.ubars.map((b) => up(b, [5])) }); out.old = cover(); out.mended = SS.mendCages(tc); out.now = cover(); out.again = SS.mendCages(tc); }
    out.pace = PC.crewPace ? [PC.crewPace({ crew: true, recent: false, glide: false }), PC.crewPace({ crew: true, recent: true, glide: false }), PC.crewPace({ crew: true, recent: false, glide: true }), PC.crewPace({ crew: false })] : null;
    // (the machines: their textures' memory, MB)
    out.tex = {}; for (const k of ['exc', 'truck']) { const S = new Set(); let mb = 0; tc.machineTool[k].root.traverse((q) => { for (const m of [].concat(q.material || []).filter((x) => x?.isMaterial)) for (const v of Object.values(m)) if (v?.isTexture && !S.has(v.source)) { S.add(v.source); mb += (v.image?.width || 0) * (v.image?.height || 0) * 5.33e-6; } }); out.tex[k] = Math.round(mb); }
    // the walls, the belt: its studs in before the pour, the plate's nuts on them
    const m = await window.crewRun('mason', 1); out.masons = [m.err, m.log.slice(-6)]; const b = O.all('belt').find((q) => !q.kind); out.studs = [b?.studs?.length || 0, +(b?.fill || 0).toFixed(2), tc.wallView.studs.count]; const f = await window.crewRun('roof', 1, null, () => O.all('proof')[0]?.done?.plate); for (let i = 0; i < 5; i++) sim(1 / 30); out.nuts = tc.wallView.studs.count; out.rerr = f.err; return out; });
  console.log('   slab', JSON.stringify(o));
  check('crew: the slab\'s cage in the concrete it casts whatever slab the player has set (cover ≥ 25 mm); one standing out in an old project let down once', o.cover <= -25 && o.old > 0 && o.mended === 1 && o.now <= -25 && !o.again, JSON.stringify([o.cover, o.old, o.mended, o.now, o.again]));
  check('crew: the bed rammed all over, the slab level to 4 mm — with the ground reckoned only where it changes', o.comp > 0.97 && o.flat <= 4, JSON.stringify([o.comp, o.flat]));
  check('heat: a frame of the crew\'s bed and pour reckons no more than half the slab\'s ground on the average', ['Песчаная подушка 15 см', 'Щебень 10 см', 'Льют бетон'].every((k) => o.work[k]?.[1] < 0.5), JSON.stringify(o.work));
  check('heat: a crew alone is drawn 30 times a second, a finger or the camera\'s glide — 60', o.pace?.join() === '2,1,1,1', JSON.stringify(o.pace));
  check('memory: the truck\'s and the excavator\'s textures ≤ 60 MB each (the truck took 274)', o.tex.exc > 0 && o.tex.truck > 0 && o.tex.exc <= 60 && o.tex.truck <= 60, JSON.stringify(o.tex));
  check('crew: the studs for the wall plate in the ring beam before it is cast, a washer and a nut on each with the plate on', o.studs[0] >= 8 && o.studs[1] >= 0.95 && o.studs[2] === o.studs[0] * 2 && o.nuts === o.studs[0] * 4, JSON.stringify([o.studs, o.nuts, o.masons, o.rerr]));
  check('crew\'s slab: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// 2gf — the owner, 444: «на фронтоны не ложится ни клей, ни утеплитель, никакой фасад» — a house with a gable roof, over a ring beam and straight on the
// blocks: by the finger on the gable itself — a board of insulation, the glue, the mesh, the base coat, the plaster, the float, the brackets; nothing over its slopes
if (want("2gf")) {
  const run = async (belt) => { const B = await crewOpen(); await crewSite(B, 'a1'); const o = await B.page.evaluate(async (belt) => { const tc = window.__tc, C = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), FA = await import('/src/world/facade.js'), O = tc.objects, S = 10465.1, MM = 1 / S, T = tc.wallTool.facade, s = tc.settings, out = {};
      O.update(tc.budget.rec.id, { money: 200000 }); C.clientHouse(tc, { ...P.projectOf(tc), belt }); const wv = tc.wallView, fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); }; wv.dirty = true; wv._faces = null; fr(20);
      const gab = () => wv.facadeFaces().filter((f) => f.topAt), snap = O.toJSON(); out.n = gab().length; let F = gab()[0]; out.own = !!F.coatOnly;
      const peak = Math.max(...F.top.map((q) => q[1])), ap = F.top.find((q) => q[1] === peak)[0], base = Math.max(...F.region.map((q) => q[3])), cam = tc.camera, n = [F.sg * F.nx, F.sg * F.nz];
      const W = (a, y, off = 0) => { const c = F.P + F.sg * off; return [F.ux * a + F.nx * c, y, F.uz * a + F.nz * c]; }, look = () => { const c = W(ap, (peak + base) / 2); cam.position.set(c[0] + n[0] * 0.75, c[1] + 0.05, c[2] + n[1] * 0.75); cam.lookAt(...c); cam.updateMatrixWorld(true); }, R0 = tc.renderer.domElement.getBoundingClientRect();
      // (a touch on the gable's point: where it is on the screen)
      const V = cam.position.constructor, ev = (a, y, off) => { look(); const q = new V(...W(a, y, off)).project(cam); return { clientX: R0.left + (q.x + 1) / 2 * R0.width, clientY: R0.top + (1 - q.y) / 2 * R0.height }; };
      const rec = () => T._rec(F), H = peak - base, wide = (y) => { const L = []; for (let a = F.a0; a <= F.a1; a += 20 * MM) if (F.topAt(a) > y) L.push(a); return [L[0], L.at(-1)]; };
      // (strokes all over it, row by row / the mesh in strips from the slope down)
      const paint = (L, off) => { s.facLayer = L; for (let y = base + 120 * MM; y < peak - 40 * MM; y += 140 * MM) { const [a0, a1] = wide(y); if (a0 == null) continue; T.down({}, ev(a0, y, off)); const F1 = T.drag?.F; if (F1?.key !== F.key) (out.miss ||= []).push([L, Math.round((y - base) * S)]); for (let k = 1; k <= 16; k++) T.move({}, ev(a0 + (a1 - a0) * k / 16, y, off)); T.up(); fr(1); } };
      const mesh = (off) => { s.facLayer = 'mesh'; for (let y = base + 300 * MM; y < peak - 60 * MM; y += 800 * MM) { const [a0, a1] = wide(y); T.down({}, ev(a0 + 60 * MM, y, off)); for (let k = 1; k <= 8; k++) T.move({}, ev(a0 + 60 * MM + (a1 - a0 - 120 * MM) * k / 8, y, off)); T.up(); fr(1); } };
      const share = (set) => { let a = 0, h = 0, over = 0; for (let x = F.a0 + FA.CELL; x < F.a1; x += FA.CELL) for (let y = base + FA.CELL; y < peak + 0.02; y += FA.CELL) { const has = set.has(FA.ck(Math.floor(x / FA.CELL), Math.floor(y / FA.CELL))); if (y < F.topAt(x) - 80 * MM) { a++; if (has) h++; } else if (y > F.topAt(x) + 60 * MM && has) over++; } return [+(h / a).toFixed(2), over]; };
      const coats = () => { const r = rec() || {}; return { glue: share(FA.cellsOf(r.glue)), emb: share(FA.cellsOf(r.emb)), pl: share(new Set(Object.values(r.pl || {}).flatMap((q) => [...FA.cellsOf(q)]))), fl: share(new Set([...FA.cellsOf(r.fl?.v), ...FA.cellsOf(r.fl?.h)])) }; };
      // (what is drawn: the highest point over the slope, mm; how much of the drawn is on the gable)
      const drawn = () => { wv._late = false; wv.facadeDirty = true; fr(2);   /* (right after the masonry the heavy things wait for the hand's pause, by the clock: not here) */ let up = -1e9, k = 0; const v = new V(); wv.facades.updateMatrixWorld(true); wv.facades.traverse((m) => { if (!m.isMesh || m.isInstancedMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const a = v.x * F.ux + v.z * F.uz, c = (v.x * F.nx + v.z * F.nz - F.P) * F.sg; if (c < -0.002 || c > 0.03 || v.y < base + 50 * MM || a < F.a0 - 0.02 || a > F.a1 + 0.02) continue; k++; up = Math.max(up, v.y - F.topAt(Math.max(F.a0, Math.min(F.a1, a)))); } }); return [Math.round(up * S), k]; };
      const all = (off) => { paint('glue', off); mesh(off + 0.0004); paint('emb', off + 0.0003); paint('pl', off + 0.0003); paint('fl', off + 0.0003); };
      all(0); out.bare = coats(); out.bareUp = drawn(); out.bareRec = !!rec()?.bare;
      O.load(snap); wv.dirty = true; wv._faces = null; fr(5); F = gab()[0]; s.facArea = false; s.facLayer = 'eps';
      // (a board carried to the gable, then all of it by areas)
      { const e = ev(ap, base + H * 0.45), q = T.carryMove({}, e); out.board = [q?.ok || false, q?.why || null, T.place?.F === F]; T.carryDrop(); for (let i = 0; i < 400 && tc.physJob; i++) fr(1); out.boards = rec()?.eps?.length || 0; }
      s.facArea = true; { const y = Math.max(F.y0 + 30 * MM, base - 700 * MM); T.down({}, ev(F.a0 + 60 * MM, y)); } T.move({}, ev(F.a1 - 60 * MM, peak - 40 * MM)); T.up(); for (let i = 0; i < 1500 && tc.physJob; i++) fr(1); s.facArea = false; { const st = new Set(); for (const q of T._eps(F)) for (let a = q[0] + FA.CELL / 2; a < q[2]; a += FA.CELL) for (let y = q[1] + FA.CELL / 2; y < q[3]; y += FA.CELL) if (y < F.topAt(a)) st.add(FA.ck(Math.floor(a / FA.CELL), Math.floor(y / FA.CELL))); out.eps = share(st); }
      all(100 * MM); out.wet = coats(); out.wetUp = drawn();
      O.load(snap); wv.dirty = true; wv._faces = null; fr(5); F = gab()[0]; paint('br', 0); for (let i = 0; i < 3000 && tc.physJob; i++) fr(1); out.br = (rec()?.br || []).filter((q) => q[1] > base + 100 * MM).length; return out; }, belt); const e = B.errors.slice(0, 3); await B.browser.close(); return { ...o, e }; };
  const got = await Promise.all([run(true), run(false)]); for (const belt of [true, false]) { const o = got[belt ? 0 : 1], nm = belt ? 'over a ring beam' : 'on the blocks'; console.log('   gable', nm, JSON.stringify(o)); const ok = (c) => Object.values(c).every(([v, over]) => v >= 0.9 && !over);
    check(`gable ${nm}: the finger on it — the glue, the mesh, the base coat, the plaster, the float straight on the blocks; none over its slopes`, o.n === 2 && !o.miss && ok(o.bare) && o.bareUp[1] > 100 && o.bareUp[0] <= 5, JSON.stringify([o.n, o.miss, o.bare, o.bareUp]));
    check(`gable ${nm}: a board of insulation carried to it goes on, an area of them, the coats over them; brackets too`, o.board[0] && o.boards === 1 && o.eps[0] >= 0.95 && ok(o.wet) && o.wetUp[0] <= 5 && o.br >= 4, JSON.stringify([o.board, o.boards, o.eps, o.wet, o.wetUp, o.br])); check('gable: no console errors', !o.e.length, o.e.join(' | ')); }
}
if (want("2cr")) {
  const B = await crewOpen(), { page, errors } = B; await crewSite(B, 'a1');
  const o = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, out = {}; out.none = tc.crews.hire('mason', 1); out.f = await window.crewRun('concrete', 1); out.st = [l.st.found.ok, l.st.q.compact, l.st.q.rebar]; { const t = tc.terrain, ol = tc.objects.all('outline')[0], P = 0.03; let v = 0; for (let i = 0; i < t.nat.length; i++) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ(Math.floor(i / t.nx)); if (x < ol.x0 - P || x > ol.x1 + P || z < ol.z0 - P || z > ol.z1 + P) v += t.loose[i]; } out.spilt = +(v * (t.cell * 10.4651) ** 2 * 10.4651).toFixed(2); out.machines = tc.machineTool.truck?.root.visible || tc.machineTool.exc?.root.visible; }
    const C = tc.crews; out.half = await window.crewRun('mason', 1, null, () => (C.now || '').includes('ряд 5')); const n = tc.objects.all('unit').length; out.jr = tc.journal.done.slice(-7).map((e) => e.type || e.label || e.kind); let un = 0; while (un < 7 && tc.objects.all('unit').length === n) { tc.undo(); un++; } tc.undo(); out.undone = [n, tc.objects.all('unit').length, un]; await tc.saveNow(true); return out; });
  await B.go(() => { setTimeout(() => location.reload(), 30); });
  const q = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, C = tc.crews, out = { on: !!C.rec }; let t = 0, k = 0; while (C.rec && t < 400) { tc.simulate(1 / 30); t += 1 / 30; if (++k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } l.refresh(true); out.walls = [l.st.walls.ok, l.st.q.dpc, l.st.q.bond, l.st.q.belt]; out.units = tc.objects.all('unit').length;
    const P = await import('/src/core/projects.js'); out.r = await window.crewRun('roof', 1); tc.objects.update(tc.budget.rec.id, { money: tc.budget.rec.money + 1000 }); out.w = await window.crewRun('window', 1); out.stars = l.stars(); out.q = l.st.q; out.spent = l.spent + 1000; out.est = P.materials(P.projectOf(tc)); out.wages = tc.budget.wages; l.finish(); out.sale = document.querySelector('.lv-screen .lv-sum .lv-left').textContent; out.err = C.err; return out; });
  console.log('   crew', JSON.stringify({ o, q }));
  check('crews: the foundation from the dig to the boards off — compacted, with its cage; no masons before there is a slab', o.none === false && o.spilt < 0.5 && !o.machines && o.st.every(Boolean) && o.f.log.length >= 6 && !o.f.on && !o.f.err, JSON.stringify([o.st, o.f, o.spilt, o.machines]));
  check('crews: undone, opened again in the middle of the walls — they go on and finish: every block once', o.undone[1] < o.undone[0] && q.on && q.walls.every(Boolean) && q.units >= 440 && q.units <= 470, JSON.stringify([o.undone, q.on, q.walls, q.units]));
  check('crews: the whole house by hired hands — three stars, the project\'s estimate holds (±10 %), the wages paid once, a profit left', q.stars.every(Boolean) && Object.values(q.q).every((v) => v === true) && Math.abs(q.spent - q.est) < q.est * 0.1 && q.wages === -(o.f.wage + o.half.wage + q.r.wage + q.w.wage) && ((x) => x >= 1.4 && x <= 1.6)(+q.sale.replace(/\D/g, '') / (10000 + q.spent - q.wages)), JSON.stringify([q.stars, q.q, q.spent, q.est, q.wages, q.sale]));
  check('crews: no console errors', !errors.length && !q.err, errors.slice(0, 3).join(' | ') + (q.err || '')); await B.browser.close();
}
// the houses of storeys (the owner, 2026-12-22: «делай двух и трёхэтажные дома, с разными крышами и разными планировками»): built from the slab up by crews —
// every floor, a stair to each, the windows of one storey over another's; the flights clear of the walls; the empty pallets piled up
if (want("2ch")) {
  const tall = async (key, n) => { const B = await crewOpen(), { page, errors } = B; await crewSite(B, key, true, n); const o = { key };
    for (const k of ['mason', 'roof', 'window']) o[k] = await page.evaluate(async (k) => { const r = await window.crewRun(k, 1); return { err: r.err || window.__tc.crews.err || null, on: r.on, no: r.no }; }, k);
    Object.assign(o, await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, O = tc.objects, P = await import('/src/core/projects.js'), p = P.projectOf(tc), M = 1 / 10.4651, out = {}; l.refresh(true); out.st = l.stages.map(([k]) => (l.st[k].ok ? 1 : 0)).join(''); out.q = l.st.q; out.want = p.storeys - 1; out.stairs = O.all('stair').map((s) => [+(s.y0 / M).toFixed(2), +(s.y1 / M).toFixed(2)]).sort((a, b) => a[0] - b[0]);
      out.wins = [O.all('window').length, p.ops.filter((w) => w.key).length]; const A = (p.a + 0.1) * (p.b + 0.1); out.cost = l.spent + 0; out.est = P.materials(p); out.slab = Math.round(A * 65);
      // (a flight's strip against the blocks at its height: nothing in it)
      out.hit = []; for (const s of O.all('stair')) { const L = (s.n - 1) * s.g / 1000 * M, w = s.w / 2000 * M - 0.02 * M; for (const u of O.all('unit')) { if (!u.p || u.p[1] < s.y0 + 0.05 * M || u.p[1] > s.y1 - 0.25 * M) continue; const dx = u.p[0] - s.x, dz = u.p[2] - s.z, a = dx * s.dir[0] + dz * s.dir[1], c = Math.abs(dx * -s.dir[1] + dz * s.dir[0]), X = Math.abs(u.q[1]) < 0.3, hx = (X ? u.s[0] : u.s[2]) / 2, hz = (X ? u.s[2] : u.s[0]) / 2, ha = Math.abs(s.dir[0]) > 0.5 ? hx : hz, hc = Math.abs(s.dir[0]) > 0.5 ? hz : hx; if (a > -ha + 0.02 * M && a < L + ha - 0.02 * M && c < w + hc) out.hit.push([+(a / M).toFixed(2), +(c / M).toFixed(2), +((u.p[1] - s.y0) / M).toFixed(2)]); } }
      // (the realist, 425: ≥ 900 clear before the first step and after the last, ≥ 2,0 m of headroom under the well's edge)
      out.land = O.all('stair').map((s) => { const b = O.get(s.slab), L = (s.n - 1) * s.g / 1000 * M, at = (d, y) => O.all('unit').some((u) => { if (!u.p || Math.abs(u.p[1] - y) > 0.4 * M) return false; const X = Math.abs(u.q[1]) < 0.3, x = s.x + s.dir[0] * d, z = s.z + s.dir[1] * d; return Math.abs(u.p[0] - x) < (X ? u.s[0] : u.s[2]) / 2 && Math.abs(u.p[2] - z) < (X ? u.s[2] : u.s[0]) / 2; }), run = (d0, sg, y) => { let k = 0; while (k < 30 && !at(d0 + sg * k * 0.05 * M, y)) k++; return +(k * 0.05).toFixed(2); };
        const h = b.holes[0], len = Math.max(h[2] - h[0], h[3] - h[1]) * b.c / M, rise = 3000 / s.n, k = Math.floor((L / M - len) * 1000 / s.g); return [run(L, 1, s.y1 + 0.6 * M), run(0, -1, s.y0 + 0.6 * M), +(((s.y1 - s.y0) / M * 1000 - 200 - (k + 1) * rise) / 1000).toFixed(2), s.dir[0] + s.dir[1] > 0]; });
      if (p.roof.style === 'flat') { const R = await import('/src/world/roof.js'), rr = O.all('roof')[0], b = O.get(rr.slab), ls = R.parapetLines(b, O.all('unit')); out.par = [...new Set(ls.map((l) => Math.round((l.y - b.top - b.H) / M * 1000)))]; const st = (rows) => { const m = new Map(); for (const q of rows) { const k = q[1].toFixed(4); (m.get(k) || m.set(k, new Set()).get(k)).add(Math.round(q[2] / M * 1000)); } return [...m.values()]; }, J = st(rr.xps), end = Math.max(...J.flatMap((s) => [...s])); out.seam = J.slice(1).reduce((q, s, i) => { for (const v of s) if (v !== end) for (const w of J[i]) if (w !== end) q = Math.min(q, Math.abs(v - w)); return q; }, 9999); }
      out.empties = O.all('stock').filter((s) => !s.n).map((s) => s.e || 1);
      // (436: the same house with no project, read off the plot — the same storeys, metres and price)
      { const V = await import('/src/core/homeValue.js'), L = await import('/src/core/levels.js'), m = M, F = P.facadeOf(p).area; O.add({ type: 'outline', kind: 'rect', x0: (p.cx - p.a / 2 - 0.05) * m, x1: (p.cx + p.a / 2 + 0.05) * m, z0: (p.cz - p.b / 2 - 0.05) * m, z1: (p.cz + p.b / 2 + 0.05) * m, depth: 33 }); const v = V.buildingsOf(tc), b = v.items[0], st = { ...l.st, q: {}, own: null, yard: null, area: P.areaOf(p) }, pr = (f) => [L.priceOf(l.def, { ...st, facade: { ok: f, area: F } }, p, f).total, L.ownPrice(l.def, { ...st, own: v, facade: { ok: f, area: F } }, f)];
        out.own = [v.items.length, b.ok, b.storeys, !!b.villa === !!p.villa, +(b.area / P.areaOf(p)).toFixed(3), ...[false, true].map((f) => { const [x, y] = pr(f); return +(y.total / x).toFixed(3); }), pr(true)[1].list.some((q) => q.over), b.lack.join()]; }
      return out; })); o.errors = errors.slice(0, 3); await B.browser.close(); return o; };
  const PICK = (process.env.TEST_TALL || 'k2,m2,h2,h3,m3').split(','), N0 = { k2: 2, m2: 3, h2: 4, h3: 5, m3: 4, k1: 2, k3: 3, m1: 3, h1: 4 }, H = []; for (let i = 0; i < PICK.length; i += 3) H.push(...await Promise.all(PICK.slice(i, i + 3).map((k) => tall(k, N0[k]))));   /* (TEST_TALL=k1,m1: only these) */ for (const h of H) console.log('   tall', JSON.stringify(h));
  for (const h of H) check(`the same house with no project, ${h.key}: read off the plot — its storeys, its metres, its price (±6 %), not over the ceiling`, h.own[0] === 1 && h.own[1] && h.own[2] === h.want + 1 && h.own[3] && Math.abs(h.own[4] - 1) < 0.06 && Math.abs(h.own[5] - 1) < 0.06 && Math.abs(h.own[6] - 1) < 0.06 && !h.own[7], JSON.stringify(h.own));
  for (const h of H) check(`crews: ${h.key}, ${h.want + 1} storeys — walls, floors, stairs, roof, every window; no flight through a wall`, h.st === '111111' && h.stairs.length === h.want && h.stairs.every(([a, b], i) => b - a > 2.8 && b - a < 3.2 && (!i || Math.abs(a - h.stairs[i - 1][1]) < 0.1)) && h.land.every(([a, b, c, d]) => a >= 0.9 && b >= 0.9 && c >= 2 && d) && (!h.par || (h.par.length === 1 && h.par[0] > 480 && h.seam >= 199)) && h.wins[0] === h.wins[1] && !h.hit.length && Object.entries(h.q).every(([k, v]) => v !== false || k === 'rebar') && Math.abs(h.cost + h.slab - h.est) < h.est * 0.12 && h.empties.filter((e) => e < 5).length <= 2 && !h.errors.length && !h.mason.err && !h.roof.err, JSON.stringify(h));
}
if (want("2cs")) {
  const bads = async () => { const B = await crewOpen(), { page, errors } = B, out = {}; await crewSite(B, 'a2', true);
    out.a = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, O = tc.objects, out = {}, snap = O.toJSON(); O.update(tc.budget.rec.id, { money: 90000 }); const base = O.toJSON(); for (const b of ['dpc', 'bond', 'lintel', 'belt']) { O.load(base); tc.wallView.dirty = true; tc.crews._pk = null; const r = await window.crewRun('mason', 0, [b]); if (b === 'lintel') await window.crewRun('window', 1); if (b === 'belt') await window.crewRun('roof', 1); out[b] = [l.st.q[b], Object.entries(l.st.q).filter(([k, v]) => v === false && !['rebar', 'compact', b].includes(k)).map(([k]) => k).join(), r.err || 0]; } O.load(base); tc.wallView.dirty = true; tc.crews._pk = null; await window.crewRun('mason', 1); const m = await window.crewRun('roof', 0, ['memb']); out.memb = [l.st.q.memb, l.st.roof.ok ? '' : 'roof', m.err || 0]; const f = await window.crewRun('window', 0, ['foam']); out.foam = [l.st.q.foam, l.st.open.ok ? '' : 'open', f.err || 0]; void snap; return out; }); out.errors = errors.slice(0, 3); await B.browser.close(); return out; };
  const job = async (kind, crews) => { const B = await crewOpen(), { page, errors } = B; await page.evaluate(() => window.__tc.levels.choose()); await B.go((k) => { setTimeout(() => document.querySelector(`[data-take=${k}]`).click(), 30); }, kind); const o = await page.evaluate(async (crews) => { const tc = window.__tc, l = tc.levels, J = await import('/src/core/jobs.js'), out = { runs: [] }; for (const k of crews) out.runs.push(await window.crewRun(k, 1)); out.stars = l.stars(); out.q = l.st.q; out.pay = J.payOf(l.def, l.st, tc.budget.money).total; out.st = l.stages.map(([k]) => (l.st[k].ok ? 1 : 0)).join(''); return out; }, crews); await B.browser.close(); return { ...o, errors: errors.slice(0, 3) }; };
  const [b, f, w, g] = [...await Promise.all([bads(), job('fence', ['fence'])]), ...await Promise.all([job('blind', ['concrete']), job('garage', ['mason', 'roof', 'window'])])]; console.log('   careless', JSON.stringify(b)); for (const q of [f, w, g]) console.log('   job', JSON.stringify(q));
  check('crews: what a careless one forgets is found — that and nothing else', Object.values(b.a).every(([v, other, err]) => v === false && !other && !err) && !b.errors.length, JSON.stringify(b));
  for (const [n, q] of [['a fence', f], ['a blind area', w], ['a garage', g]]) check(`crews: ${n} for a client done whole, no mistakes, something left for the player`, /^1+$/.test(q.st) && q.stars[0] && q.stars[1] && q.pay > 100 && !q.errors.length && q.runs.every((r) => !r.err && !r.no), JSON.stringify(q));
}
// ---- 2cf. The facade by a crew and the two prices (the owner, 2026-12-22: «проверим наши расчеты уже с фасадом или за голую коробку» → «Давай»): done
// to the last wall — the gable over a ring beam, the slabs' edges, the corners, the reveals; in the middle — opened again, it goes on; a careless crew's
// missing mesh found, and nothing else; the money as in the project; only what is worked at is drawn anew, and it is the same picture ----
if (want("2cf")) {
  const site = async (key, n) => { const B = await crewOpen(); await crewSite(B, key, false, n); await B.page.evaluate(async () => { const tc = window.__tc, C = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), p = P.projectOf(tc), O = tc.objects, T = await import('/src/tools/belt.js'), M = 1 / 10.4651; O.update(tc.budget.rec.id, { money: 200000 });
    C.clientHouse(tc, { ...p, roof: p.roof.style === 'flat' ? null : p.roof }); if (p.notch) for (const b of O.all('belt')) if (b.kind === 'slab' && !b.lines) { const q = p.notch, [s1, t1] = T.toFrame(b, (p.cx + q.sx * (p.a / 2 - q.w)) * M, (p.cz + q.sz * (p.b / 2 - q.d)) * M); O.update(b.id, { lines: [[s1], [t1]] }); }
    tc.wallView.dirty = true; tc.wallView._faces = null; for (let i = 0; i < 20; i++) tc.simulate(1 / 30); if (tc.crews.quote('mason')?.left > 0.001) await window.crewRun('mason', 1); tc.levels.refresh(true); }); return B; };
  // what of the outside is left bare: each face's boards and the ends of its neighbours' round its corners, 50 mm by 50 — no plaster over them; the slits between the faces
  const look = (page) => page.evaluate(async () => { const tc = window.__tc, l = tc.levels, CF = await import('/src/core/crewFacade.js'), F = await import('/src/world/facade.js'), P = await import('/src/core/projects.js'), LV = await import('/src/core/levels.js'), O = tc.objects, recs = O.all('facade'), Q = CF.outsideFaces(tc), S = 10465.1, mm = (v) => Math.round(v * S), of = (G) => F.recOf(recs, G), T = tc.wallTool.facade, out = { bare: [], slit: [] }; l.refresh(true);
    for (const { F: f, lo, hi } of Q) { const r = of(f), pl = new Set(Object.values(r?.pl || {}).flatMap((s) => [...F.cellsOf(s)])); let n = 0; for (const b of T._eps(f, r)) for (let a = b[0] + F.CELL / 2; a < b[2]; a += F.CELL) for (let y = b[1] + F.CELL / 2; y < b[3]; y += F.CELL) if (a > lo - 0.0096 && a < hi + 0.0096 && y > f.y0 && y < f.y1 && (!f.topAt || y < f.topAt(a) - F.CELL) && !f.holes.some((h) => a > h[0] - 0.0045 && a < h[2] + 0.0045 && y > h[1] - 0.0045 && y < h[3] + 0.0045) && (!f.coatOnly || f.region.some((g) => y > g[1] && y < g[3]) || (f.topAt && y > Math.max(...f.region.map((g) => g[3])))) && !pl.has(F.ck(Math.floor(a / F.CELL), Math.floor(y / F.CELL)))) n++; if (n > 6) out.bare.push([mm(f.y0), mm(f.P), n]);
      // (the corner itself: the coat out to the very end of it at every height — asked of the face, not of the boards)
      const at = F.cutPiece(f, [f.a0 - 0.02, f.y0, f.a1 + 0.02, f.y1], F.OFF.fin); for (const e of [0, 1]) if ((e ? f.cn1 : f.cn0) && Math.abs(e ? hi - f.a1 : lo - f.a0) < 0.001) { let m = 0; for (let y = f.y0 + 0.0024; y < f.y1; y += F.CELL) { const row = at.filter((q) => q[1] <= y && q[3] >= y); if (!row.length) continue; const A = (e ? Math.max(...row.map((q) => q[2])) - 0.0024 : Math.min(...row.map((q) => q[0])) + 0.0024); if (f.topAt && y > f.topAt(A) - F.CELL) continue; if (!pl.has(F.ck(Math.floor(A / F.CELL), Math.floor(y / F.CELL)))) m++; } if (m > 5) out.bare.push(['corner', mm(f.y0), mm(f.P), e, m]); } }
    for (const p of Q) for (const q of Q) if (p.F.nx * p.F.sg * q.F.nx * q.F.sg + p.F.nz * p.F.sg * q.F.nz * q.F.sg > 0.99 && Math.abs(p.F.P * p.F.sg * Math.sign(p.F.nx + p.F.nz) - q.F.P * q.F.sg * Math.sign(q.F.nx + q.F.nz)) < 0.002) for (const g of q.F.coatOnly ? q.F.region : []) { const gap = p.F.y0 - g[3]; if (!p.F.coatOnly && gap > 0.0001 && gap < 0.004) out.slit.push(mm(gap)); }
    const W = Q.filter((q) => !q.F.coatOnly), g = Q.find((q) => q.F.topAt), p = P.projectOf(tc), peak = g && Math.max(...g.F.top.map((t) => t[1])); out.gable = g ? +((Math.max(...(of(g.F)?.eps || []).map((s) => Math.min(s[3], peak))) - g.F.y0) / (peak - g.F.y0)).toFixed(2) : null;
    out.holes = W.reduce((n, q) => n + q.F.holes.filter((h) => h[4] && (h[0] + h[2]) / 2 > q.lo && (h[0] + h[2]) / 2 < q.hi).length, 0); out.wins = O.all('window').length; out.revs = recs.filter((r) => r.rev && r.eps?.length && Object.keys(r.pl || {}).length && r.fl?.v?.length).length; out.in = recs.length - out.revs - Q.length;
    out.xps = Q.filter(({ F: f }) => f.xps != null && !f.coatOnly).map(({ F: f }) => mm(f.xps - f.y0)).filter((v) => v > 350); { const T2 = await import('/src/tools/pitchedTool.js'), isO = T2.houseOutside(tc), all = tc.wallView.facadeFaces().filter((f) => !f.isRev && !f.ledge && !f.ceil && !f.cheek && f.a1 - f.a0 > 0.12 && f.y1 - f.y0 > 0.12), inn = all.filter((f) => [0.15, 0.5, 0.85].every((k) => { const a = f.a0 + (f.a1 - f.a0) * k, c = f.P + f.sg * 0.057; return isO(f.ux * a + f.nx * c, f.uz * a + f.nz * c) === false; })); out.rooms = [inn.length, inn.filter((f) => f.xps != null).length, Q.filter(({ F: f }) => f.room).length]; }   /* (435: the walls of the rooms, those of them with a green foot, those outside taken for a room's) */ out.st = l.st.facade; out.q = l.st.q.fmesh; out.other = Object.entries(l.st.q).filter(([k, v]) => v === false && k !== 'fmesh' && k !== 'rebar').map(([k]) => k).join(); out.est = P.facadeOf(p); const pr = (f) => LV.priceOf(l.def, { ...l.st, q: {} }, p, f).total; out.price = [pr(false), pr(true), LV.priceOf(l.def, l.st, p).fac]; return out; });
  const B1 = await site('a1', 1), a1 = await B1.page.evaluate(async () => { const tc = window.__tc, l = tc.levels, C = tc.crews, wv = tc.wallView, out = {}; out.before = [l.st.facade.ok, l.st.facade.k]; l.show(true); out.row = !!document.querySelector('#task-panel [data-fac] [data-crew=facade]'); const snap = tc.objects.toJSON(), m0 = tc.budget.rec.money;
    out.seen = 0; wv._late = true; let n = 0; out.bad = await window.crewRun('facade', 0, ['fmesh'], () => { if (++n === 1) wv._late = true; if (n === 400) out.seen = wv.facades.children.length; return false; }); out.badQ = [l.st.facade.ok, l.st.q.fmesh, Object.entries(l.st.q).filter(([k, v]) => v === false && k !== 'fmesh' && k !== 'rebar').length]; out.cheap = m0 - tc.budget.rec.money;
    tc.objects.load(snap); wv.dirty = true; wv._faces = null; for (let i = 0; i < 5; i++) tc.simulate(1 / 30); out.m0 = tc.budget.rec.money; out.half = await window.crewRun('facade', 1, [], () => /3 из/.test(C.now || '') && /клея/.test(C.now)); const k = tc.objects.all('facade').length; for (let i = 0; i < 9; i++) tc.undo(); out.undone = [k, tc.objects.all('facade').length]; await tc.saveNow(true); return out; });
  await B1.go(() => { setTimeout(() => location.reload(), 30); });
  const go = await B1.page.evaluate(async () => { const tc = window.__tc, C = tc.crews; let t = 0, k = 0; const on = !!C.rec; while (C.rec && t < 300) { tc.simulate(1 / 30); t += 1 / 30; if (++k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } return { on, t: Math.round(t), err: C.err || null, money: tc.budget.rec.money }; }), v1 = await look(B1.page); v1.mat = a1.m0 - go.money; const e1 = B1.errors.slice(0, 3); await B1.browser.close();
  const B2 = await site('k2', 2), k2 = await B2.page.evaluate(async () => { const tc = window.__tc, wv = tc.wallView, m0 = tc.budget.rec.money, sig = () => wv.facades.children.map((g) => { let v = 0; g.traverse((o) => { if (o.isMesh) { const p = o.geometry.attributes.position.array; for (let i = 0; i < p.length; i += 7) v += p[i] * (1 + i % 5); v += o.count || 0; } }); return g.userData.fac.F.key + v.toFixed(2); }).sort().join('|'); const o = { n: 0, chk: 0, off: 0, kept: 0 }, f0 = wv._buildFacades;
    wv._buildFacades = function () { const part = this.facadeDirty === 'part', was = new Set(this.facades.children); f0.call(this); if (!part) return; o.n++; for (const g of this.facades.children) if (was.has(g)) o.kept++; if (o.n % 60 === 0) { const a = sig(); this.facadeDirty = true; f0.call(this); o.chk++; if (a !== sig()) o.off++; } };
    // (the order and the pace, the realist's: the boards up, three days, the dowels, then each side's coats from its top storey down; the tool ≤ 10 m a second, the mesh let down, not whole lengths)
    const F = await import('/src/world/facade.js'), S = 10.4651, seq = [], J = { tool: 0, net: 0, boards: 0 }; let last = null, tp = null, lk = null, n0 = 0, b0 = 0;
    const spy = () => { const l = wv.liveFacade; if (!l) { lk = null; tp = null; return false; } const key = l.layer + l.key; if (key !== last) { last = key; const f = wv.facadeFaces().find((q) => q.key === l.key); if (f) seq.push([l.layer, Math.round(Math.atan2(f.sg * f.nx, f.sg * f.nz) * 10), Math.round(f.y0 * S * 10) / 10]); }
      const same = lk === key; lk = key; const g = wv.facades.children.find((c) => c.userData.fac?.live); let h = null; g?.traverse((c) => { if (c.userData.hand) h = c; }); if (h) { const e = h.matrix.elements, q = [e[12] * S, e[13] * S, e[14] * S]; q[3] = tc.physJob?.t; if (same && tp && q[3] > tp[3]) J.tool = Math.max(J.tool, Math.hypot(q[0] - tp[0], q[1] - tp[1], q[2] - tp[2]) / (q[3] - tp[3])); tp = q;   /* (m a second of the work) */ } else tp = null;
      if (l.layer === 'mesh') { const v = [...l.extra, ...l.rolls.map((q) => q.rect)].reduce((x, q) => x + (q[2] - q[0]) * (q[3] - q[1]) * S * S, 0); if (same) J.net = Math.max(J.net, v - n0); n0 = v; } if (l.layer === 'eps') { const v = l.extra.length + l.come.length; if (same) J.boards = Math.max(J.boards, v - b0); b0 = v; } return false; };
    const r = await window.crewRun('facade', 1, [], spy); delete wv._buildFacades;
    { const lay = seq.map((q) => q[0]), wet = ['glue', 'mesh', 'emb', 'pl', 'fl']; o.order = [Math.max(...lay.map((l, i) => (l === 'eps' ? i : -1))) < lay.indexOf('dow'), lay.lastIndexOf('dow') < lay.indexOf('glue')]; o.up = 0; for (const w of wet) for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) if (seq[i][0] === w && seq[j][0] === w && seq[i][1] === seq[j][1] && seq[j][2] > seq[i][2] + 0.01) o.up++; }
    { const CF = await import('/src/core/crewFacade.js'), recs = tc.objects.all('facade'); o.dow = []; for (const { F: f, want } of CF.outsideFaces(tc)) { if (f.coatOnly && !f.topAt) continue; const d = [], all = (F.recOf(recs, f)?.eps || []).flatMap((q) => F.epsDowels(f, q)); for (const p of all) if (!d.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) * S < 0.15)) d.push(p); o.dow.push(+(d.length / (want.size * (F.CELL * S) ** 2)).toFixed(1)); if (f.topAt) { const top = Math.max(...f.region.map((g) => g[3])); (o.gd ||= []).push(d.filter((p) => p[1] > top).length); } } }
    o.J = Object.fromEntries(Object.entries(J).map(([k, v]) => [k, +v.toFixed(2)])); return { ...o, run: { t: r.t, err: r.err, on: r.on, no: r.no, wage: r.wage }, mat: m0 - tc.budget.rec.money }; }), v2 = await look(B2.page), e2 = B2.errors.slice(0, 3); await B2.browser.close();
  console.log('   facade a1', JSON.stringify({ a1: { ...a1, bad: { ...a1.bad, log: 0 }, half: { ...a1.half, log: 0 } }, go, v1 })); console.log('   facade k2', JSON.stringify({ k2, v2 }));
  check('facade crew: opened again in the middle, an undo — it goes on and finishes: every outside wall, the gable to the ridge, the reveals; none indoors', !a1.before[0] && a1.row && a1.undone[1] <= a1.undone[0] && go.on && !go.err && v1.st.ok && v1.q === true && !v1.other && v1.gable > 0.95 && !v1.bare.length && v1.revs === 8 && v1.in === 0, JSON.stringify([a1.before, a1.undone, go, v1]));
  check('facade crew: an L-shaped house of two storeys — no bare corner, no slit at the floors, the windows of its inner wall too; no green foot in its rooms (435)', !k2.run.err && !k2.run.on && v2.st.ok && v2.q === true && !v2.bare.length && !v2.slit.length && !v2.xps.length && [v1, v2].every((v) => v.rooms[0] > 3 && !v.rooms[1] && !v.rooms[2]) && v2.holes === v2.wins && v2.revs >= v2.wins && v2.in === 0, JSON.stringify([k2, v2]));
  check('facade crew: as on a site — the boards up, three days, the dowels (5–11 a m², on the gable too), the coats from the top storey down; the tool, the mesh, the boards go on, none jumps', k2.order.every(Boolean) && k2.up === 0 && k2.dow.every((v) => v >= 4 && v <= 11) && k2.gd.every((v) => v >= 8) && k2.J.tool > 0 && k2.J.tool <= 10.5 && k2.J.net <= 2 && k2.J.boards <= 3, JSON.stringify([k2.order, k2.up, k2.dow, k2.gd, k2.J]));
  check('facade crew: a careless one leaves the mesh out — found, and nothing else; drawn while it works, even right after the masonry', a1.badQ[0] === true && a1.badQ[1] === false && a1.badQ[2] === 0 && a1.seen > 0, JSON.stringify([a1.badQ, a1.seen]));
  check('facade: the glue, the mesh, the plaster paid for (the estimate ±12 %); a house with it sells for more than it cost', [v1, { ...v2, mat: k2.mat }].every((v) => Math.abs(v.mat - v.est.mat) < v.est.mat * 0.12 && Math.abs(v.st.area - v.est.area) < v.est.area * 0.08 && v.price[2] === true && v.price[1] - v.price[0] > v.est.mat * 2) && a1.cheap < v1.mat, JSON.stringify([v1.mat, v1.est, v1.price, k2.mat, v2.est, v2.price]));
  check('facade: only the face worked at is drawn anew, and the picture is the same as all of it drawn', k2.chk >= 5 && k2.off === 0 && k2.kept > k2.n * 5, JSON.stringify([k2.n, k2.kept, k2.chk, k2.off])); check('facade crew: no console errors', !e1.length && !e2.length, [...e1, ...e2].join(' | '));
}
// ---- 2by. The mistakes are the buyer's to find (the owner, 2026-12-23: «подсказки лучше убрать и показать ошибки в момент продажи, когда покупатель будет
// осматривать дом — так будет интрига, особенно при найме бригад»): nothing of them on the card or in the panel; the walk tells them one by one ----
if (want("2by")) {
  const B = await crewOpen(); await crewSite(B, 'a2', true);
  const o = await B.page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, out = {}, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), txt = () => document.getElementById('task').textContent + document.getElementById('task-panel').innerHTML;
    tc.objects.update(tc.budget.rec.id, { money: 90000 }); const r = await window.crewRun('mason', 0, ['lintel']); out.err = r.err || 0; l.refresh(true); l.show(true); out.stage = l.next; out.btn = document.querySelector('#task-panel [data-crew]')?.dataset.crew;
    const keys = ['mark', 'earth', 'found', 'walls', 'roof', 'open'], q = { compact: false, rebar: true, dpc: true, bond: true, lintel: false, belt: true, memb: true, foam: true }, st = (k, v = q) => { l.st = { plan: 48, facade: { ok: false, k: 0, area: 90 }, q: { ...v } }; keys.forEach((s, n) => { l.st[s] = { ok: n < k, k: n < k ? 1 : 0.4 }; }); };
    clearTimeout(l._t); l.refresh = () => {}; const good = Object.fromEntries(Object.keys(q).map((k) => [k, true])); out.same = []; for (let i = 0; i <= 6; i++) { st(i); l.show(true); const a = txt(); st(i, good); l.show(true); out.same.push(a === txt()); }
    st(5); l.inspect(); out.early = !!document.querySelector('.lv-walk'); st(6); l.show(true); const y0 = tc.rig.goal.yaw; document.querySelector('#task-panel .lv-main').click(); out.open = !!document.querySelector('.lv-walk') && !document.querySelector('.lv-screen');
    const seen = []; let last = ''; const t0 = performance.now(); while (document.querySelector('.lv-walk') && performance.now() - t0 < 40000) { const p = document.querySelector('.lv-look p'), s = p ? p.className + '|' + p.textContent + '|' + document.querySelector('.lv-walk .lv-left').textContent : ''; if (s !== last) { seen.push(s); last = s; } if (seen.length === 3 && !out.once) { out.once = 1; l.inspect(); } await wait(0.05); }
    out.secs = +((performance.now() - t0) / 1000).toFixed(1); out.turn = +(tc.rig.goal.yaw - y0).toFixed(2); out.seen = seen; out.sheet = document.querySelector('.lv-screen .lv-bad')?.textContent; out.total = [...document.querySelectorAll('.lv-screen .lv-sum .lv-left')].pop()?.textContent; document.querySelector('.lv-screen [data-a=on]').click(); out.sold = !!l.sold;
    l.inspect(); document.querySelector('.lv-walk .lv-ghost').click(); await wait(2.2); out.skip = [!!document.querySelector('.lv-walk'), document.querySelectorAll('.lv-screen').length]; return out; });
  console.log('   buyer', JSON.stringify(o)); const told = o.seen.filter((s) => !s.startsWith('on')), bad = told.filter((s) => s.startsWith('bad')), usd = (s) => +s.split('$').pop().replace(/\D/g, ''), first = usd(o.seen[0] || '$0');
  check('the mistakes are not told before the sale: the card and the panel the same with them and without, at every stage; a lintel forgotten — the roofers\' button, not the masons\' again', o.same.length === 7 && o.same.every(Boolean) && !o.err && o.stage === 4 && o.btn === 'roof', JSON.stringify([o.same, o.stage, o.btn, o.err]));
  check('the buyer walks round the house: eight things one by one, the two mistakes told, the same share off for each, the same price at the end; once round; ≤ 25 s; skipped at a tap; not before the house is ready', !o.early && o.open && told.length === 8 && bad.length === 2 && usd(told.at(-1)) < first && Math.abs((first - usd(told[0])) - (usd(told[3]) - usd(told[4]))) <= 10 && usd(o.total || '$0') === usd(told.at(-1)) && Math.abs(o.turn - 6.28) < 0.02 && o.secs <= 25 && /Подушка/.test(o.sheet) && /Перемычки/.test(o.sheet) && !o.sold && !o.skip[0] && o.skip[1] === 1, JSON.stringify(o));
  check('the buyer: no console errors', !B.errors.length, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// 2pl — the plots (the owner, 434; 436: «почему обязательно идти по цепочке?» — any there is the money for);
// a cheap crew a fair risk: cheaper on the average on a small house, no longer on a villa
for (const LG of ['ru', 'en']) if (want("2pl")) {
  const B = await crewOpen(LG === 'en' ? 'en-US' : undefined), seed = (c, slot) => B.go(([c, slot]) => { localStorage.setItem('tc-career', JSON.stringify(c)); localStorage.setItem('tc-slot', slot); setTimeout(() => location.reload(), 30); }, [c, slot]), S1 = { price: 1, profit: 1, stars: 3 };
  const plots = () => B.page.evaluate(() => { const l = window.__tc.levels; return { k: l.def.k, n: l.def.n, lot: l.def.lot, rows: [...document.querySelectorAll('.lv-plots [data-k]')].map((b) => b.dataset.k + (b.disabled ? '-' : '') + (b.classList.contains('on') ? '*' : '')).join(), lack: document.querySelector('.lv-buy .lv-lack')?.textContent || '', ru: /[А-Яа-яЁё]/.test(document.querySelector('.lv-buy').innerHTML) }; }), o = {};
  await seed({ cash: 26000, n: 3, k: 2, top: 2, site: null, sold: [{ n: 1, k: 1, ...S1 }, { n: 2, k: 1, ...S1, raw: true }] }, 'c3'); o.two = await plots();
  await B.page.evaluate(() => { document.querySelector('.lv-plots [data-k="3"]').click(); }); o.shut = await plots(); await B.page.evaluate(() => { document.querySelector('.lv-plots [data-k="1"]').click(); }); o.one = await plots();
  Object.assign(o, await B.page.evaluate(async () => { const tc = window.__tc, l = tc.levels, LV = await import('/src/core/levels.js'), P = await import('/src/core/projects.js'), C = await import('/src/core/crews.js'), out = {}; document.querySelector('.lv-buy .lv-main').click(); out.money = tc.budget.money; l.projects(); out.keys = [...document.querySelectorAll('.lv-screen [data-p]')].map((b) => b.dataset.p); out.lack = document.querySelectorAll('.lv-screen .lv-lack').length; document.querySelector('.lv-screen [data-p=a1]').click();
    l.hireSheet('concrete'); out.hire = document.querySelector('.lv-screen .lv-lack')?.textContent || ''; document.querySelector('.lv-screen .icon').click(); tc.objects.update(tc.budget.rec.id, { money: 60000, start: 60000 }); l.hireSheet('concrete'); out.rich = document.querySelectorAll('.lv-screen .lv-lack').length; document.querySelector('.lv-screen .icon').click(); tc.objects.update(tc.budget.rec.id, { money: out.money, start: out.money });
    // (sold unfinished, then finished — from the same plot)
    const c0 = localStorage.getItem('tc-career'), P0 = { raw: true, total: 15000 }; l._keepHome = () => {}; l.sell(P0, [false, false, false]); out.raw = LV.career(); localStorage.setItem('tc-career', c0); l.sell({ total: 57000 }, [true, true, true]); out.done = LV.career(); out.sheet = document.querySelector('.lv-buy p').textContent;
    { const c = JSON.parse(c0); localStorage.setItem('tc-career', JSON.stringify({ ...c, k: 2 })); const c2 = localStorage.getItem('tc-career'); l.sell({ total: 40000 }, [true, true, true]); out.poorK = LV.career().k; out.poor = document.querySelector('.lv-buy p').textContent; localStorage.setItem('tc-career', c2); l.sell({ total: 90000 }, [true, true, true]); out.up = LV.career(); out.opened = document.querySelector('.lv-buy p').textContent; }
    // (the cheap crews against the good: what is saved on the wages, what the mistakes take on the average)
    out.eco = P.PROJECTS.flat().map((p) => { const d = LV.orderOf(1, P.PROJECTS.findIndex((q) => q.includes(p)) + 1), f = P.facadeOf(p), saved = C.wagesOf(p) - C.wagesOf(p, 0) + C.facadeWage(p) - C.facadeWage(p, 0), lost = (LV.saleOf(d, p, true) - d.lot) * LV.FAULT * 5 / 3; void f; return [p.key, p.storeys, !!p.villa, Math.round(saved - lost)]; }); return out; }));
  await seed({ cash: 200000, n: 7, site: null, sold: [{ n: 6, ...S1 }] }, 'c7'); o.old = await plots(); console.log('   plots', LG, JSON.stringify(o));
  check(`plots (${LG}): any there is the money for (436), a dearer or a cheaper one taken; a career from before has all it had`, o.two.rows === '1,2*,3,4,5-,6-' && o.shut.rows === '1,2,3*,4,5-,6-' && o.shut.k === 3 && o.one.rows === '1*,2,3,4,5-,6-' && o.one.k === 1 && o.one.n === 3 && o.one.lot === 10000 && o.money === 16000 && o.keys.join() === 'a1,a2,a3' && o.old.rows === '1,2,3,4,5*,6-' && (LG === 'ru' || !o.two.ru), JSON.stringify(o));
  check(`plots (${LG}): an unfinished house sold — the same step advised, a finished one — the next`, o.raw.top === 2 && o.raw.n === 4 && o.raw.k === 1 && o.done.top === 2 && o.done.sold.at(-1).k === 1 && o.up.top === 3 && o.up.sold.at(-1).open === 3 && (LG === 'ru' ? /Следующая ступень/ : /next step/).test(o.opened) && !(LG === 'ru' ? /Следующая ступень/ : /next step/).test(o.sheet) && o.poorK === 2 && !(LG === 'ru' ? /Следующая ступень/ : /next step/).test(o.poor), JSON.stringify([o.raw, o.done, o.up, o.sheet, o.opened]));
  check('money that will not reach: nothing said of it — not before the plot, in the projects, at the hire (the owner, 434: «лучше убери, лучше потом продать как недострой»)', !o.two.lack && !o.one.lack && o.lack === 0 && !o.hire && !/не хватит|short/.test(o.sheet), JSON.stringify([o.two.lack, o.one.lack, o.lack, o.hire]));
  check('a cheap crew is a fair risk: near nothing either way on one storey, a loss on the average on a villa', o.eco.filter((e) => e[1] === 1).every((e) => Math.abs(e[3]) < 1500) && o.eco.filter((e) => e[2]).every((e) => e[3] < 0), JSON.stringify(o.eco));
  check(`plots (${LG}): no console errors`, !B.errors.length, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// 2le — the edge of set concrete (the owner, 438: «край ступенчатый, пиксельный»): every lump of the owner's spills, whole and broken, by what is drawn —
// no right-angled steps along its outline, its area that of its cells, no triangle turned over; its record, volume and size as they were
if (want('2le')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, SC = (await import('./src/config.js')).MODEL_SCALE, mod = await import('./src/world/lumps.js'), LV = tc.lumpView; tc.renderer.render = () => {}; if (tc.warming) await tc.warming; tc.frame = () => {};
    await tc.importProject(new File([await (await fetch('tests/fixtures/owner-bricks.json.gz')).blob()], 'o.json.gz')); for (let i = 0; i < 8; i++) tc.simulate(1 / 30);
    const look = (rs) => { const q = { n: rs.length, rim: 0, steps: 0, area: [9, 0], sum: [0, 0], fold: 0, off: 0, open: 0, ms: 0 };
      for (const r of rs) { const t0 = performance.now(), g = LV._geo(r); q.ms = Math.max(q.ms, performance.now() - t0); const P = g.attributes.position, I = g.index.array, mm = 1000 * SC, X = (i) => P.getX(i) * mm, Z = (i) => P.getZ(i) * mm, id = new Map(), k = (i) => { const s = X(i).toFixed(2) + ',' + Z(i).toFixed(2); if (!id.has(s)) id.set(s, [X(i), Z(i)]); return s; };
        // (its top: the triangles that look up; an edge of one of them only — its outline)
        const E = new Map(); let A = 0, D = 0; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]], s = -((X(b) - X(a)) * (Z(c) - Z(a)) - (Z(b) - Z(a)) * (X(c) - X(a))) / 2; if (Math.abs(s) < 0.05) continue; D += s; if (s < 0) continue; A += s; for (const [u, v] of [[a, b], [b, c], [c, a]]) { const e = k(u) + '|' + k(v), f = k(v) + '|' + k(u); if (E.has(f)) E.delete(f); else E.set(e, [k(u), k(v)]); } }
        const nx = new Map(); let sh = 0; for (const [u, v] of E.values()) { nx.set(u, v); const p = id.get(u), n = id.get(v); sh -= (p[0] * n[1] - n[0] * p[1]) / 2; q.rim += Math.hypot(n[0] - p[0], n[1] - p[1]) / 1000; }
        // (the outline by points 5 mm apart: a turn of over 50° between two chords of 25 mm — a corner; its underside against that 31 mm off each way)
        const low = new Map(), high = new Map(); for (let i = 0; i < P.count; i++) { const n = X(i).toFixed(2) + ',' + Z(i).toFixed(2), y = P.getY(i) * mm; low.set(n, Math.min(low.get(n) ?? 1e9, y)); high.set(n, Math.max(high.get(n) ?? -1e9, y)); }
        const done = new Set(); for (const s0 of nx.keys()) { if (done.has(s0)) continue; const l = []; let s1 = s0; while (s1 && !done.has(s1)) { done.add(s1); l.push([...id.get(s1), low.get(s1), high.get(s1) - low.get(s1)]); s1 = nx.get(s1); } if (s1 !== s0) { q.open++; continue; }
          const R = []; let c = 0; for (let i = 0; i < l.length; i++) { const p = l[i], n = l[(i + 1) % l.length], d = Math.hypot(n[0] - p[0], n[1] - p[1]); while (c < d) { R.push(p.map((v, e) => v + (n[e] - v) * c / d)); c += 5; } c -= d; } const N = R.length; if (N < 30) continue; const at = (i) => R[(i + N) % N], peak = (f, lim) => { const A = R.map((_, i) => f(i)); return A.filter((x, i) => x > lim && [-3, -2, -1, 1, 2, 3].every((d) => x > A[(i + d + N) % N] || (x === A[(i + d + N) % N] && d > 0))); };
          q.steps += peak((i) => { const p = at(i), a = at(i - 5), b = at(i + 5); return Math.abs(Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]))) * 57.3; }, 50).length;
          const T = peak((i) => Math.abs(at(i)[2] - (at(i - 6)[2] + at(i + 6)[2]) / 2), 5); q.teeth = (q.teeth || 0) + T.length; q.tooth = Math.max(q.tooth || 0, ...T);
          // (its thickness along the edge: a lone point standing over both sides 31 mm off — a spike)
          const H = peak((i) => at(i)[3] - Math.max(at(i - 6)[3], at(i + 6)[3]), 12); q.spikes = (q.spikes || 0) + H.length; q.spike = Math.max(q.spike || 0, ...H); }
        // (the stones on its breaks by the length along them: over any side as long as the side is)
        const F = g.attributes.aFace, K = g.attributes.color; if (F) for (let i = 0; i < I.length; i += 3) { const w = [I[i], I[i + 1], I[i + 2]]; if (w.some((e) => K.getX(e) < 1.1)) continue; for (const [e, f] of [[0, 1], [1, 2], [2, 0]]) { const d = Math.hypot(X(w[e]) - X(w[f]), Z(w[e]) - Z(w[f])); if (d > 2) q.along = Math.max(q.along || 0, Math.abs(Math.abs(F.getX(w[e]) - F.getX(w[f])) * mm / d - 1)); } } else q.along = 9;
        const cells = r.cells.length * r.cell ** 2, f = A / cells; if (r.cells.length >= 10) q.area = [Math.min(q.area[0], f), Math.max(q.area[1], f)]; q.sum[0] += A; q.sum[1] += cells; q.fold = Math.max(q.fold, Math.abs(A - sh) / A); q.off = Math.max(q.off, Math.abs(D) / A);
        let y = 0; for (let i = 0; i < P.count; i++) if (!Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i))) y++; q.nan = (q.nan || 0) + y; g.dispose(); }
      q.perM = +(q.steps / q.rim).toFixed(2); q.teeth = +(q.teeth / q.rim).toFixed(2); q.tooth = +q.tooth.toFixed(1); q.spikes = +(q.spikes / q.rim).toFixed(2); q.spike = +q.spike.toFixed(1); q.along = +(q.along || 0).toFixed(3); q.rim = +q.rim.toFixed(1); q.area = q.area.map((v) => +v.toFixed(3)); q.sum = +(q.sum[0] / q.sum[1]).toFixed(3); q.fold = +q.fold.toFixed(4); q.off = +q.off.toFixed(4); q.ms = +q.ms.toFixed(1); return q; };
    const all = () => tc.objects.all('lump'), vol = () => all().reduce((a, r) => a + mod.lumpSize(r).vol * 1000, 0), key = JSON.stringify(all()), out = { whole: look(all()), same: 0 }; out.same = key === JSON.stringify(all());
    let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, v0 = vol(); let crumbs = 0; for (const r of all().slice()) if (mod.lumpSize(r).area > 0.05) { mod.breakLump(tc, r.id, 0.2 / SC, rnd); crumbs += mod.breakLump.last.crumbs * 1000; } out.vol = [+v0.toFixed(1), +(vol() + crumbs).toFixed(1)]; out.broken = look(all()); return out;
  });
  console.log('    ', JSON.stringify(o));
  for (const [k, q] of [['whole', o.whole], ['broken', o.broken]]) check(`set concrete, ${k}: its edge is a line, not the cells' stairs — corners over 50° ≤ 2 a metre of the edge (broken: 4), its underside with no saw (teeth over 5 mm ≤ 0.5 a metre, none over 12), no lone spike on it (12 mm over both its sides, ≤ 0.1 a metre); a break's stones by its own length; no triangle turned over, its outline closed`, q.n > 5 && q.perM <= (k === 'whole' ? 2 : 4) && q.teeth <= 0.5 && q.tooth <= 12 && q.spikes <= 0.1 && q.along < 0.05 && q.fold < 0.002 && q.open === 0 && q.nan === 0, JSON.stringify(q));
  check('set concrete: its area drawn is its cells\' — all of it ± 4 %, each of 10 cells and more ± 15 %; its record not touched, broken — no concrete lost', [o.whole, o.broken].every((q) => Math.abs(q.sum - 1) < 0.04 && q.area[0] > 0.85 && q.area[1] < 1.15) && o.same && Math.abs(o.vol[0] - o.vol[1]) < 0.5, JSON.stringify([o.whole.area, o.broken.area, o.whole.sum, o.broken.sum, o.vol]));
  check('the edge of set concrete: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await browser.close();
}
// 2ss — the soil by a slab (the owner, 438: «ямки у углов плиты»): a garage's by a crew, one cast by hand, one of an old save — level with the ground round it at every
// corner and along every side; undone — the boards back; a trench the player dug beside it stays his
if (want('2ss')) {
  const B = await crewOpen(), { page } = B; await B.go(() => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); setTimeout(() => location.reload(), 30); });
  const lib = () => { window.sideOf = (o) => { const t = window.__tc.terrain, SC = 10.4651, m = 1 / SC, mm = 1000 * SC, h = (i) => (t.nat[i] + t.loose[i]) * mm, X0 = Math.min(o.x0, o.x1), X1 = Math.max(o.x0, o.x1), Z0 = Math.min(o.z0, o.z1), Z1 = Math.max(o.z0, o.z1), P = [], out = { n: 0, low: 0, deep: 0, over: 0, loose: 0, trough: 0 };
    // (every cell within 130 mm of the slab against the ground 0,3–0,45 m out from it)
    for (let iz = Math.floor(t.toCellZ(Z0)) - 5; iz <= t.toCellZ(Z1) + 5; iz++) for (let ix = Math.floor(t.toCellX(X0)) - 5; ix <= t.toCellX(X1) + 5; ix++) { const i = iz * t.nx + ix; if (t.conc[i] > 1e-6) continue; const x = t.toWorldX(ix), z = t.toWorldZ(iz), cx = Math.max(X0, Math.min(X1, x)), cz = Math.max(Z0, Math.min(Z1, z)), d = Math.hypot(x - cx, z - cz); if (d > 0.13 * m || d < 1e-6) continue; const at = (r) => h(t.index(cx + (x - cx) / d * r * m, cz + (z - cz) / d * r * m)), g = [0.3, 0.35, 0.4, 0.45].map(at).sort((a, b) => a - b)[1], e = h(i) - g; out.n++; if (e < -8) out.low++; out.deep = Math.min(out.deep, Math.round(e)); out.over = Math.max(out.over, Math.round(e)); if (d < 0.07 * m && (x < X0 || x > X1 || z < Z0 || z > Z1)) { if (t.loose[i] * mm > 1 || t.comp[i] > 0.3) out.loose++; if (d > t.cell && (cx === x || cz === z)) { const s = cx === x ? Math.sign(z - cz) * t.nx : Math.sign(x - cx), tr = (h(i - s) + h(i + s)) / 2 - h(i); if (!(t.conc[i - s] > 1e-6) && tr > 5) out.trough++; } } } return out; }; };
  await page.evaluate(lib);
  const o = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, t = tc.terrain, m = 1 / 10.4651, out = {}, fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); }; document.querySelector('.lv-buy .lv-main').click(); l.setPlan({ kind: 'garage', a: 4, b: 6, roof: 'gable' });
    const o = O.all('outline')[0]; out.crew = await window.crewRun('concrete', 1, null, () => { const C = tc.crews; if (/Пандус|ramp/.test(C.now || '') && !out.side) out.side = window.sideOf(o); return false; }); fr(30); const s = window.sideOf(o); out.end = s; out.side ||= s;
    // by hand: a pit marked, dug, its boards, the concrete, the boards off
    const { digPit } = await import('/src/tools/pitJob.js'), rest = async () => { for (let i = 0; i < 4000 && (tc.physJob || tc.physLoading); i++) { if (tc.physLoading) await new Promise((r) => setTimeout(r, 20)); fr(1); } fr(10); };
    const h = O.add({ type: 'outline', kind: 'rect', x0: 6 * m, z0: -1 * m, x1: 9 * m, z1: 1.4 * m, depth: 200 / 10.4651 / 1 }); h.depth = O.get(h.id).depth; digPit(tc, h); await rest(); tc.settings.slab = 250; tc.formTool.formAround(O.get(h.id)); await rest(); out.boards = O.all('form').length;
    tc.crews.pour(O.get(h.id)); await rest(); tc.clock += 1e4; t.clock = tc.clock; out.bare = window.sideOf(h); const S0 = Float32Array.from(t.nat, (v, i) => v + t.loose[i]);
    // (a trench 0,6 m wide dug by him along one side: his)
    const zT = 1.4 * m, own = []; for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz), i = iz * t.nx + ix; if (x > 6.5 * m && x < 8.5 * m && z > zT + 0.002 * m && z < zT + 0.6 * m && !(t.conc[i] > 1e-6)) { t.loose[i] = 0; t.lN[i] = 0; t.nat[i] = 0.1 - 0.4 * m; if (x > 6.9 * m && x < 8.1 * m && z < zT + 0.3 * m) own.push(i); } } t._touch(0, 0, t.rx, t.rz); fr(20); const w0 = own.reduce((a, i) => a + t.nat[i] + t.loose[i], 0) / own.length;
    tc.formTool.strip(new tc.camera.position.constructor(7.5 * m, 0, 0.2 * m), {}); const T0 = tc.clock; let k = 0; for (; k < 4000 && (tc.physJob || tc.physLoading || k < 2); k++) { if (tc.physLoading) await new Promise((r) => setTimeout(r, 20)); fr(1); if (tc.physJob && !out.t0) out.t0 = k; } out.secs = +((k - (out.t0 || 0)) / 30).toFixed(1); fr(30); void T0;
    out.hand = window.sideOf({ ...h, z1: 1.4 * m }); out.trench = Math.round((own.reduce((a, i) => a + t.nat[i] + t.loose[i], 0) / own.length - w0) / m * 1000);
    // (without the trench's side: the three others and their corners)
    out.hand3 = window.sideOf({ x0: h.x0, x1: h.x1, z0: h.z0, z1: 1.0 * m }); void S0; out.off = O.all('form').length; tc.undo(); fr(5); out.undone = [O.all('form').length, window.sideOf({ x0: h.x0, x1: h.x1, z0: h.z0, z1: 1.0 * m }).low];
    // an old save: the slot open by the garage's slab as 437 left it
    let n = 0; for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz), i = iz * t.nx + ix; if (t.conc[i] > 1e-6 || z < o.z0) continue; const d = Math.hypot(x - Math.max(o.x0, Math.min(o.x1, x)), z - Math.max(o.z0, Math.min(o.z1, z))); if (d > 0 && d < 0.05 * m) { t.nat[i] = 0.1 - 0.133 * m; t.loose[i] = 0; t.lN[i] = 0; n++; } } t._touch(0, 0, t.rx, t.rz); out.old = window.sideOf(o); await tc.saveNow?.(); return out; });
  await B.go(() => { setTimeout(() => location.reload(), 1200); }); await page.evaluate(lib);
  o.mend = await page.evaluate(() => { const tc = window.__tc; for (let i = 0; i < 20; i++) tc.simulate(1 / 30); return window.sideOf(tc.objects.all('outline')[0]); });
  // (the garage slab's four sides as drawn at noon, at their middles by height: the ones in the shade grey, not black-blue — 439)
  o.px = await page.evaluate(() => { const tc = window.__tc, R = tc.renderer, gl = R.getContext(), m = 1 / 10.4651, q = tc.objects.all('outline')[0], t = tc.terrain, cam = tc.camera, V = cam.position.constructor, X = [q.x0, q.x1].sort((a, b) => a - b), Z = [q.z0, q.z1].sort((a, b) => a - b), cx = (X[0] + X[1]) / 2, cz = (Z[0] + Z[1]) / 2, out = []; tc.sky.hour = 12; tc.settings.weather = 'clear'; for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
    for (const [x, z, nx, nz] of [[X[0], cz, -1, 0], [X[1], cz, 1, 0], [cx, Z[1], 0, 1]]) { const top = t.heightAt(x - nx * 0.1 * m, z - nz * 0.1 * m), low = t.heightAt(x + nx * 0.1 * m, z + nz * 0.1 * m), y = (top + low) / 2; cam.position.set(x + nx * 0.9 * m, y + 0.35 * m, z + nz * 0.9 * m); cam.near = 0.005; cam.updateProjectionMatrix(); cam.lookAt(x, y, z); cam.updateMatrixWorld(true); R.setRenderTarget(null); window.__draw.call(R, tc.scene, cam); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, S = [0, 0, 0], b = new Uint8Array(4); let n = 0;
      for (let k = -8; k <= 8; k++) { const p = new V(x + nz * k * 0.02 * m, y, z + nx * k * 0.02 * m).project(cam); gl.readPixels(Math.round((p.x + 1) / 2 * w), Math.round((p.y + 1) / 2 * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); for (let e = 0; e < 3; e++) S[e] += b[e]; n++; } out.push([...S.map((v) => Math.round(v / n)), Math.round((top - low) / m * 1000)]); } return out; });
  console.log('    ', JSON.stringify(o)); const ok = (q) => q && q.n > 200 && q.low === 0 && q.over < 20 && q.loose === 0 && q.trough <= q.n / 100;
  check('a garage\'s slab by a crew: the soil up to the concrete at every corner and side — no cell within 130 mm of it over 8 mm under the ground round it, no trough along it, packed to the ground\'s own look', o.side && o.side.low <= 2 && o.side.deep >= -12 && o.side.over < 30 && o.side.loose <= 2 && o.side.trough <= 28 && o.end.n > 200, JSON.stringify([o.side, o.end]));
  check('a slab by hand: the slot along it there before the boards come off, packed as they do (≤ 3.5 s); undone — the boards and the slot back', o.boards === 4 && o.bare.low > 50 && ok(o.hand3) && o.off === 0 && o.undone[0] === 4 && o.undone[1] > 50 && o.secs <= 3.5, JSON.stringify([o.boards, o.bare, o.hand3, o.undone, o.secs]));
  check('a trench of the player\'s own beside the slab is not filled', Math.abs(o.trench) < 15, JSON.stringify(o.trench));
  check('an old save: the slot by a project\'s slab packed when it is opened', o.old.low > 50 && o.mend.low === 0, JSON.stringify([o.old, o.mend]));
  { const s = o.px.slice().sort((a, b) => a[1] - b[1])[0]; check('a slab\'s side in the shade: grey (sRGB 85–130, red and blue within 14), not black-blue', s[3] > 40 && s[1] >= 85 && s[1] <= 130 && Math.abs(s[0] - s[2]) <= 14, JSON.stringify(o.px)); }
  check('the soil by a slab: no console errors', !B.errors.length, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// 2cb — the crumbs off broken concrete (the owner, 439: «делай 1, 2, 4»; the realist: round heaps with a white stone on top): strewn along the cracks in grains 5–25 mm of
// the concrete's grey, lying on what is under them; their volume thin on the ground under the slab, nowhere through it; a slab's side in the shade — grey
if (want('2cb')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, SC = (await import('./src/config.js')).MODEL_SCALE, m = 1 / SC, mm = 1000 * SC, L = await import('./src/world/lumps.js'), THREE = await import('three'), LV = tc.lumpView, t = tc.terrain, P = tc.particles; const draw = tc.renderer.render.bind(tc.renderer); tc.renderer.render = () => {}; if (tc.warming) await tc.warming; tc.frame = () => {};
    await tc.importProject(new File([await (await fetch('tests/fixtures/owner-bricks.json.gz')).blob()], 'o.json.gz')); tc.settings.weather = 'clear'; const fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); }; fr(20);
    const top = (x, z) => { let b = null; const R = new THREE.Raycaster(new THREE.Vector3(x, 1, z), new THREE.Vector3(0, -1, 0)); for (const [id, q] of LV.meshes) { q.updateMatrixWorld(); const h = R.intersectObject(q, false)[0]; if (h && (!b || h.point.y > b.p.y)) b = { id, p: h.point }; } return b; };
    const a = tc.objects.all('lump').slice().sort((p, q) => q.cells.length - p.cells.length)[0], C = a.cells.map((c) => [a.x + c[0] / mm, a.z + c[1] / mm]), out = {};
    // (the ground over the slab's top, by its cells: how many, how high)
    const poke = () => { const q = { n: 0, max: 0 }; for (const [x, z] of C) { const h = top(x, z), g = t.heightAt(x, z), d = h ? (g - h.p.y) * mm : 0; if (d > 5) { q.n++; q.max = Math.max(q.max, Math.round(d)); } } return q; }, loose = () => t.loose.reduce((s, v) => s + v, 0) * t.cellArea * SC ** 3 * 1000;
    const tops = C.map(([x, z]) => top(x, z)?.p.y); out.before = poke(); const l0 = loose(), c0 = P.clodList.length; let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    tc.journal.begin?.('break'); const ids = L.breakLump(tc, a.id, 0.2 * m, rnd, { x: a.x, z: a.z }); tc.journal.commit?.(); const last = L.breakLump.last; out.ms = [0, 0]; { let T = performance.now(); for (let i = 0; i < 60; i++) { const t0 = performance.now(); P.update(1 / 30); out.ms[0] = Math.max(out.ms[0], +(performance.now() - t0).toFixed(1)); tc.simulate(1 / 30); } } out.crumbs = +(last.crumbs * 1000).toFixed(2); out.laid = +(loose() - l0).toFixed(2); out.after = poke(); out.flying = P.items.length; { const d = C.map(([x, z], k) => { const h = top(x, z); return h && tops[k] != null ? (h.p.y - tops[k]) * mm : 0; }).sort((p, q) => p - q); out.rise = [0.05, 0.5, 0.95].map((e) => Math.round(d[Math.floor(e * (d.length - 1))])); }
    // (the cracks: the broken sides of its pieces)
    const K = []; for (const id of ids) { const r = tc.objects.get(id); const h = r.cell / 2; for (const c of r.cells) [[1, -h, -h, h, -h], [2, h, -h, h, h], [4, -h, h, h, h], [8, -h, -h, -h, h]].forEach(([b, x0, z0, x1, z1]) => { if (c[4] & b) K.push([r.x + (c[0] + x0) / mm, r.z + (c[1] + z0) / mm, r.x + (c[0] + x1) / mm, r.z + (c[1] + z1) / mm]); }); } const segs = K.length, off = (x, z) => Math.min(...K.map(([a, b, c, d]) => { const u = c - a, v = d - b, q = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); return Math.hypot(x - a - u * q, z - b - v * q); })) * mm;
    const gone = []; { const kept = new Set(); for (const id of ids) { const r = tc.objects.get(id); for (const c of r.cells) kept.add(t.index(r.x + c[0] / mm, r.z + c[1] / mm)); } for (const [x, z] of C) if (!kept.has(t.index(x, z))) gone.push([x, z]); }   // (and where a sliver crumbled whole)
    const G = P.clodList.slice(c0), q = { n: G.length, small: 0, big: 0, off: 0, far: 0, hang: 0, len: +(segs * 0.0314 / 2).toFixed(2), gone: gone.length, near: 0, mid: 0, band: [0, 0, 0] }, lum = []; const M = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const c of G) { const d = 2 * c.size * mm; if (d >= 4 && d <= 16) q.small++; q.big = Math.max(q.big, Math.round(d)); const inG = gone.some(([x, z]) => Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) * mm < 40), near = inG ? 0 : off(c.x, c.z); if (near < 100) q.off++; if (!inG) q.band[near < 25 ? 0 : near < 50 ? 1 : 2]++; q.far = Math.max(q.far, Math.round(near)); if (c.col) lum.push(c.col[0]); }
    P._refreshClods?.(); const n = Math.min(P.grit.count, G.length); for (let i = P.grit.count - n; i < P.grit.count; i++) { P.grit.getMatrixAt(i, M); v.setFromMatrixPosition(M); const h = top(v.x, v.z), g = Math.max(h?.p.y ?? -1, t.heightAt(v.x, v.z)); const c = G[i - (P.grit.count - n)], R = c.size * mm, e = (v.y - g) * mm; q.hang = Math.max(q.hang, Math.round(e - R)); (q.see ||= []).push((e + R) / (2 * R)); } q.see = q.see.sort((x, y) => x - y)[Math.floor(q.see.length / 10)].toFixed(2); q.lum = [Math.min(...lum), Math.max(...lum)].map((e) => +e.toFixed(3)); out.g = q; const on = G.filter((c) => c.on != null).length; out.on = on;
    // (a piece with grains on it taken away: they lie on the ground, none in the air; undone — none left in the air either)
    const cnt = new Map(); for (const c of G) if (c.on != null) cnt.set(c.on, (cnt.get(c.on) || 0) + 1); const top1 = [...cnt].sort((p, q) => q[1] - p[1])[0]?.[0]; const air = () => { fr(3); let k = 0; for (let i = 0; i < P.grit.count; i++) { P.grit.getMatrixAt(i, M); v.setFromMatrixPosition(M); const h = top(v.x, v.z), g = Math.max(h?.p.y ?? -1, t.heightAt(v.x, v.z)); if ((v.y - g) * mm > 20) k++; } return [P.grit.count, k]; };
    if (top1) { tc.objects.remove(top1); out.gone = [cnt.get(top1), ...air()]; } tc.undo(); fr(5); out.undone = [tc.objects.get(a.id) ? 1 : 0, P.clodList.filter((c) => c.grain).length]; return out; });
  // (a slab's side turned from the sun, as drawn: its colour against the lit top)
  const c = await page.evaluate(async () => { const tc = window.__tc, U = tc.terrainMat.userData.uniforms.uBounce?.value; return U ? [U.r, U.g, U.b].map((v) => +v.toFixed(3)) : null; });
  console.log('    ', JSON.stringify({ o, c }));
  check('broken concrete: its crumbs nowhere heaped through it (the ground over its top by > 5 mm — ≤ 1 % of its cells more than before, ≤ 15 mm), their volume kept ± 3 %', o.after.n - o.before.n <= 8 && o.after.max <= Math.max(15, o.before.max) && Math.abs(o.laid - o.crumbs) <= 0.03 * o.crumbs, JSON.stringify([o.before, o.after, o.crumbs, o.laid]));
  check('broken concrete: grains strewn along the cracks — ≥ 25 a metre, 85 % of them 4–16 mm, none over 27, 9 of 10 within 100 mm of a crack, 3 times as thick within 25 mm of it as past 50, lying on what is under them, not sunk in it; concrete\'s grey, not white; no stop of the frame as they land (< 25 ms)', o.g.n >= 25 * o.g.len && o.g.small >= 0.85 * o.g.n && o.g.big <= 27 && o.g.off >= 0.9 * o.g.n && o.g.band[0] >= 3 * o.g.band[2] / 2 && o.g.band[0] >= o.g.band[1] && o.g.see >= 0.55 && o.g.hang <= 2 && o.g.lum[1] <= 0.32 && o.g.lum[0] < 0.24 && o.g.lum[0] >= 0.13 && o.flying === 0 && o.ms[0] < 25, JSON.stringify([o.g, o.flying, o.ms]));
  check('broken concrete: a piece taken away — its grains on the ground, none left in the air; the slab whole again — none of them left', o.gone && o.gone[0] > 3 && o.gone[2] === 0 && o.undone[0] === 1 && o.undone[1] === 0, JSON.stringify([o.on, o.gone, o.undone]));
  check('a slab\'s side in the shade is lit by the sunlit ground: warm grey, by day only', !!c && c[0] > 0.2 && c[0] < 0.8 && c[2] < c[0] && c[2] > 0.6 * c[0], JSON.stringify(c));
  check('the crumbs of concrete: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await browser.close();
}
// 2sf — a strip foundation (the owner, 2026-12-24: «сможем ли мы сделать ленточный фундамент, или только плиту»): a ring, a bearing strip drawn up to its sides — one
// foundation; dug by itself, its boards on the bank and none across the concrete, the cage of both, the hose's concrete running from one strip to the other, the
// boards off; the house on it is handed over; undone — each step back
if (want('2sf')) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); await page.waitForFunction(() => window.__tc?.ready, null, { timeout: 90000 });
  const o = await page.evaluate(async () => {
    const tc = window.__tc; tc.renderer.render = () => {}; if (tc.warming) await tc.warming; const SC = 10.4651, m = 1 / SC, mm = m / 1000, O = tc.objects, t = tc.terrain, V = tc.camera.position.constructor, out = {};
    await (await import('/src/world/physics.js')).loadPhysics(); const OL = await import('/src/world/outlines.js'), { digPit } = await import('/src/tools/pitJob.js'), rest = async (n = 6000) => { for (let k = 0; k < n && (tc.physJob || tc.physLoading || tc.busy()); k++) { if (tc.physLoading) await new Promise((r) => setTimeout(r, 20)); tc.simulate(1 / 30); if (k % 60 === 0) await new Promise((r) => setTimeout(r, 0)); } };
    for (const q of O.all('outline')) O.remove(q.id); const X = 3.85 * m, Z = 2.85 * m, at = (x, z) => new V(x, 0.1, z), M = tc.markTool; tc.setTool('mark'); M.setMode('trench'); tc.settings.trenchWidth = 400; tc.settings.trenchDepth = 600;
    // (the ring by taps, closed; the strip across from short of one side to short of the other)
    M.down(at(-X, -Z)); M.move(at(X, -Z)); M.up(); for (const [x, z] of [[X, Z], [-X, Z], [-X, -Z]]) { M.down(at(x, z)); M.up(); } const ring = O.all('outline')[0]; out.ring = [O.all('outline').length, OL.isClosed(O.get(ring.id))];
    M.down(at(0.6 * m, -Z + 0.15 * m)); M.move(at(0.6 * m, Z - 0.15 * m)); M.up(); M.finishTrench(); const o1 = () => O.get(ring.id); out.join = [O.all('outline').length, o1().more?.length || 0, (o1().more?.[0] || []).map((q) => Math.round(Math.abs(q[1]) / mm))];
    tc.undo(); out.undo = [O.all('outline').length, o1().more?.length || 0]; tc.redo(); const E = OL.edges(o1()), on = (x, z, d) => [o1().pts, ...(o1().more || [])].some((L) => OL.distToPolyline(L, x, z) < o1().width / 2 - d);
    out.len = +(E.reduce((s, e) => s + Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), 0) / m).toFixed(2); M.setMode('edit');
    // (a corner of the ring moved: the strip still ends on it)
    { const q = OL.moveHandle(o1(), 1, X + 0.5 * m, -Z - 0.4 * m); out.moved = Math.round(Math.min(...(q.more?.[0] || [[9, 9]]).map((p) => OL.distToPolyline(q.pts, ...p))) / mm); }
    const ok = digPit(tc, o1()); await rest(); let n = 0, bad = 0, spill = 0; for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz), i = iz * t.nx + ix, d = (t.orig[i] - t.nat[i] - t.loose[i]) / mm; if (OL.contains(o1(), x, z)) { n++; if (Math.abs(d - 600) > 30) bad++; } else if (d > 60 && !on(x, z, -45 * mm)) spill++; } out.dig = [ok, n, bad, spill];
    tc.settings.slab = 400; tc.formTool.formAround(o1()); await rest(); const F = O.all('form'); out.boards = [F.length, Math.round(Math.min(...F.map((f) => (f.y0 - 0.1) / mm))), Math.round(Math.max(...F.map((f) => (f.y0 - 0.1) / mm))), ...new Set(F.map((f) => Math.round((f.y1 - 0.1) / mm)))];
    out.across = F.filter((f) => Array.from({ length: 41 }, (_, k) => k / 40).some((u) => on(f.a[0] + (f.b[0] - f.a[0]) * u, f.a[1] + (f.b[1] - f.a[1]) * u, 20 * mm))).length;
    tc.rebarTool.cageIn(o1()); await rest(); const C = O.all('cage'), c = C[0]; out.cages = C.length;
    // (its long bars reach into the ring's cage: how far past the ring's near side; and no bar out of the concrete)
    if (c) { const mid = c.bars.filter((b) => Math.abs(b[0] - 0.6 * m) < 0.2 * m && Math.abs(b[3] - 0.6 * m) < 0.2 * m && Math.abs(b[5] - b[2]) > m); out.mid = [mid.length, mid.length ? Math.round((Math.max(...mid.flatMap((b) => [Math.abs(b[2]), Math.abs(b[5])])) - (Z - 0.2 * m)) / mm) : 0]; const line = (b) => [[b[0], b[2]], [b[3], b[5]]]; const inC = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([p, q]) => OL.contains(o1(), x + p * 25 * mm, z + q * 25 * mm)); out.barOut = c.bars.flatMap(line).filter(([x, z]) => !inC(x, z)).length + (c.bents || []).filter((b) => !inC(b.o[0], b.o[2])).length; }
    // (what stands and what is tied, by numbers — the ring with its one strip; then a row of three houses: 18 × 9 m, two strips across)
    { const RB = await import('/src/world/rebar.js'), FW = await import('/src/world/formwork.js'), D = (v) => Math.round(v / mm);
      const seg = (p, q, a, b) => { let best = 1e9; const f = (u) => { const x = p.map((v, k) => v + (q[k] - v) * u), ab = b.map((v, k) => v - a[k]), L2 = ab.reduce((e, v) => e + v * v, 0) || 1e-18, w = Math.max(0, Math.min(1, ab.reduce((e, v, k) => e + v * (x[k] - a[k]), 0) / L2)); return Math.hypot(...x.map((v, k) => v - a[k] - ab[k] * w)); }; let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (f(m1) < f(m2)) hi = m2; else lo = m1; } best = Math.min(f(lo), f(0), f(1)); return best; };
      const look = (o, F, c) => { const q = {}, hw = o.width / 2, L = [o.pts, ...(o.more || [])], P = F.flatMap((f) => FW.runPieces(f, t, F).map((e) => ({ ...e, f }))), ax = (e) => { const u = new V(1, 0, 0).applyQuaternion(e.q).multiplyScalar(e.s.x / 2); return [e.p.clone().sub(u), e.p.clone().add(u)]; };
        // the boards: none in the concrete, no two in one place
        const B = P.filter((e) => e.k === 'board'), deep = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => OL.contains(o, x + a * 2 * mm, z + b * 2 * mm)); q.boardIn = B.filter((e) => ax(e).some((v) => [-0.45, 0, 0.45].some((k) => { const n = new V(0, 0, 1).applyQuaternion(e.q).multiplyScalar(e.s.z * k); return deep(v.x + n.x, v.z + n.z); }))).length;
        const box = B.map((e) => { const [a, b] = ax(e), n = new V(0, 0, 1).applyQuaternion(e.q).multiplyScalar(e.s.z / 2); return [Math.min(a.x, b.x) - Math.abs(n.x), Math.max(a.x, b.x) + Math.abs(n.x), e.p.y - e.s.y / 2, e.p.y + e.s.y / 2, Math.min(a.z, b.z) - Math.abs(n.z), Math.max(a.z, b.z) + Math.abs(n.z)]; }); q.boardTwice = 0; box.forEach((a, i) => box.forEach((b, j) => { if (j > i && [0, 2, 4].every((k) => Math.min(a[k + 1], b[k + 1]) - Math.max(a[k], b[k]) > 2 * mm)) q.boardTwice++; }));
        const R = P.filter((e) => e.k === 'brace').map((e) => ax(e).map((v) => v.toArray())); let near = 1e9; R.forEach((a, i) => R.forEach((b, j) => { if (j > i && Math.hypot(a[0][0] - b[0][0], a[0][2] - b[0][2]) < 0.3) near = Math.min(near, seg(a[0], a[1], b[0], b[1])); })); q.braces = [R.length, D(near)];
        // the cage: the joining strips' own bars short of the ring, the U-bars into it and lapped; the stirrups' greatest gap; the wheels against a wall
        const up = (o.more || []).map((l) => l[0][0]), own = c.bars.filter((b) => Math.abs(b[5] - b[2]) > 0.5 * m && up.some((x) => Math.abs((b[0] + b[3]) / 2 - x) < hw)), Zr = Math.max(...o.pts.map((p) => Math.abs(p[1]))) - hw; q.short = D(Zr - Math.max(...own.flatMap((b) => [Math.abs(b[2]), Math.abs(b[5])])));
        const U = c.bents.filter((b) => b.kind === 'U'), zU = U.map((b) => Math.abs(b.o[2])), leg = U.map((b) => Math.max(...b.pts.map((p) => p[0]))); q.U = [U.length, D(Math.min(...zU) - Zr), D(Math.min(...U.map((b, i) => leg[i] - (Math.abs(b.o[2]) - Zr) - 50 * mm)))];
        const S = c.bents.filter((b) => !b.kind || (b.kind !== 'U' && b.kind !== 'L')), gaps = []; const sides = L.flatMap((l) => l.slice(1).map((b, k) => [l[k], b])); for (const [A, B2] of sides) { const len = Math.hypot(B2[0] - A[0], B2[1] - A[1]), u = [(B2[0] - A[0]) / len, (B2[1] - A[1]) / len], ts = S.filter((b) => Math.abs(b.X[0] * u[0] + b.X[2] * u[1]) < 0.01).map((b) => [(b.o[0] - A[0]) * u[0] + (b.o[2] - A[1]) * u[1], Math.abs((b.o[0] - A[0]) * -u[1] + (b.o[2] - A[1]) * u[0])]).filter((e) => e[1] < hw && e[0] > -hw && e[0] < len + hw).map((e) => e[0]).sort((a, b) => a - b); for (let k = 1; k < ts.length; k++) gaps.push(ts[k] - ts[k - 1]); gaps.push(ts[0] - hw, len - hw - ts.at(-1)); if (A === o.pts[0] || l0(A, B2, o)) for (const x of up) { const at = ts.filter((v) => Math.abs(A[0] + u[0] * v - x) < hw + 80 * mm); if (Math.abs(u[0]) > 0.9) { (q.node ||= []).push(at.length, D(Math.max(...at.slice(1).map((v, k) => v - at[k])))); if (at.some((v) => { const e = Math.abs(A[0] + u[0] * v - x); return e > 100 * mm && e < 180 * mm; })) q.inWay = (q.inWay || 0) + 1; } } } q.gap = D(Math.max(...gaps)); q.gaps = gaps.map(D).filter((v) => v > 310);
        function l0(A, B2) { return o.pts.includes(A) && o.pts.includes(B2); }
        const W = c.stars.map((s) => { let k = 0; for (; k < 200; k += 2) if (!OL.contains(o, s[0] - Math.cos(s[3]) * k * mm, s[2] + Math.sin(s[3]) * k * mm)) break; return k; }); q.wheels = [W.length, W.filter((k) => k > 60).length];
        // the U-bars slid on: nothing already there in their way
        let hit = 1e9; const still = [...c.bars.map((b) => [[b[0], b[1], b[2]], [b[3], b[4], b[5]], b[6]]), ...c.bents.filter((b) => !b.sl).flatMap((b) => { const l = RB.bentLine(b); return l.slice(1).map((p, k) => [l[k], p, b.d]); })]; q.slid = 0; for (const b of U) { if (!b.sl) continue; q.slid++; const l = RB.bentLine(b); for (let f = 0; f <= 20; f++) { const k = f / 20 - 1, mv = l.map((p) => [p[0] + b.sl[0] * k, p[1], p[2] + b.sl[1] * k]); for (const [a, e, d] of still) { if (Math.abs((a[0] + e[0]) / 2 - b.o[0]) > 0.3 * m && Math.min(Math.abs(a[0] - b.o[0]), Math.abs(e[0] - b.o[0])) > 0.3 * m && Math.sign(a[0] - b.o[0]) === Math.sign(e[0] - b.o[0])) continue; for (let n = 1; n < mv.length; n++) hit = Math.min(hit, seg(mv[n - 1], mv[n], a, e) - (d + b.d) / 2); } } } q.hit = +(hit / mm).toFixed(1); q.tris = [c.bents.length, c.stars.length]; return q; };
      out.one = c && look(o1(), F, c);
      // (a copy of the page's ground is not needed: a row's outline on the bare ground, its boards as the tool sets them, its cage as the tool draws it)
      const r = (x, z) => [x * m, z * m], row = { ...o1(), id: 999001, pts: [r(-8.8, -4.3), r(8.8, -4.3), r(8.8, 4.3), r(-8.8, 4.3), r(-8.8, -4.3)], more: [[r(-2.95, -4.3), r(-2.95, 4.3)], [r(2.95, -4.3), r(2.95, 4.3)]] }, ER = OL.edges(row); out.rowEdges = [ER.length, +(ER.reduce((e, f) => e + Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), 0) / m).toFixed(1)];
      const FR = ER.map((e, k) => ({ id: 999100 + k, a: e.a, b: e.b, n: e.n, y0: 0.1, y1: 0.1 + 200 * mm, seed: k })); out.row = look(row, FR, RB.cageForTrench(row, t, tc.settings)); }
    // the hose at the ring's far side only: the strip across fills from it
    tc.setTool('hose'); tc.settings.pump = 0.3125; const h = tc.activeTool(), lv = (x, z) => Math.round((t.heightAt(x, z) - 0.1) / mm), v0 = lv(0.6 * m, -Z + 0.6 * m); h.down(at(0.6 * m, -Z)); for (let k = 0; k < 160; k++) tc.simulate(1 / 30); h.up(); out.flow = lv(0.6 * m, -Z + 0.6 * m) - v0;
    // (no cell of the strips behind a board: it kept the concrete off the corners going in)
    { let k = 0; for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) if (t.wall[iz * t.nx + ix] > 0 && on(t.toWorldX(ix), t.toWorldZ(iz), 12 * mm)) k++; out.faces = [k]; }
    // (the rest of it as the crew casts, straight in its cells; two weeks later the boards off)
    for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const i = iz * t.nx + ix; if (OL.contains(o1(), t.toWorldX(ix), t.toWorldZ(iz))) { t.conc[i] = 0.1 + 200 * mm - t.nat[i] - t.loose[i]; t.cTime[i] = tc.clock; t.cSm[i] = 1; t.cBase[i] = 0; t.cY[i] = 0; } } t.cActive = null; t.markAll(); tc.clock += 5000; t.clock = tc.clock;
    tc.formTool.strip(at(0, -Z), {}); await rest(); out.left = O.all('form').length;
    { const ov = tc.outlineView; for (let k = 0; k < 5; k++) tc.simulate(1 / 30); ov.update(); const d = ov.ctx.getImageData(0, 0, ov.canvas.width, ov.canvas.height).data; let c = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 60) c++; out.marks = [ov.items.get(ring.id).group.visible, c]; }
    // (the sides as drawn: the points at the concrete's top off its own cells — each on a side's line; one at each corner)
    { for (let k = 0; k < 6; k++) tc.simulate(1 / 30); const P = t.aPos.array, EE = OL.edges(o1()), dE = (x, z) => Math.min(...EE.map((e) => OL.distToPolyline([e.a, e.b], x, z))); let n = 0, far = 0; const pt = []; for (let iz = 1; iz < t.rz; iz++) for (let ix = 1; ix < t.rx; ix++) { const i = iz * t.nx + ix; if (t.conc[i] > 1e-6 || P[i * 3 + 1] < 0.1 + 150 * mm || [i - 1, i + 1, i - t.nx, i + t.nx].some((k) => t.cSpill[k] === 1)) continue;   // (not the hose's own spill over the boards)
        n++; { const d = dE(P[i * 3], P[i * 3 + 2]); if (d > 5 * mm) (out.offs ||= []).push([ix, iz, Math.round(P[i * 3] / mm), Math.round(P[i * 3 + 2] / mm), Math.round(d / mm)]); far = Math.max(far, d); } pt.push([P[i * 3], P[i * 3 + 2]]); }
      const cs = EE.map((e) => Math.min(...pt.map((p) => Math.hypot(p[0] - e.a[0], p[1] - e.a[1])))); out.faces.push(n, Math.round(far / mm), cs.length, Math.round(Math.max(...cs) / mm)); }
    // the house on it, read as the career reads it
    const CH = await import('/src/core/clientHouse.js'), LC = await import('/src/core/levelChecks.js'), P = CH.housePieces({ cx: 0, cz: 0, a: 8, b: 6, courses: 11, inner: [{ id: 'i1', x: 0.6, from: -2.7, to: 2.7 }], ops: [{ side: 'n', at: 2, w: 1000, h: 2277, sill: 0, key: 'door1' }] }, t.heightAt(-X, 0)); for (const q of [...P.dpc, ...P.units, ...P.lintels, ...P.wins]) O.add(q); tc.wallView.dirty = true; tc.wallView._faces = null; for (let i = 0; i < 30; i++) tc.simulate(1 / 30);
    const st = LC.check(tc, { area: [40, 62], high: 2.4, masonry: 18, windows: 0 }); out.house = ['mark', 'earth', 'found', 'walls'].map((k) => st[k].ok); out.rebar = st.q.rebar; return out;
  });
  console.log('    ', JSON.stringify(o));
  check('strip foundation: a strip drawn up to the sides of a ring joins it — one outline, its ends on the ring\'s middle; undo parts them; a corner moved, it still ends on the ring', o.ring[0] === 1 && o.ring[1] && o.join[0] === 1 && o.join[1] === 1 && o.join[2].every((v) => Math.abs(v - 2850) < 8) && o.undo[0] === 1 && o.undo[1] === 0 && o.moved < 5, JSON.stringify([o.ring, o.join, o.undo, o.moved]));
  check('strip foundation: dug by itself to 600 ± 30 mm, nothing taken beside it', o.dig[0] && o.dig[2] < o.dig[1] * 0.01 && o.dig[3] === 0, JSON.stringify(o.dig));
  check('strip foundation: the boards on the bank (≤ 40 mm into it), one top, none across the concrete', o.boards[0] === 12 && o.boards[1] >= -40 && o.boards[2] <= 10 && o.boards.length === 4 && o.across === 0 && Math.abs(o.len - 63.4) < 0.3, JSON.stringify([o.boards, o.across, o.len]));
  check('strip foundation: one cage — the joining strip\'s own bars end 50 mm short of the ring, U-bars slid on into it (≥ 320 of its 400 mm, lapped 600) past nothing in their way; no steel out of the concrete', o.cages === 1 && o.barOut === 0 && [o.one, o.row].every((q) => q.short >= 45 && q.U[1] >= 320 && q.U[2] >= 598 && q.slid === q.U[0] && q.hit > -1) && o.row.U[0] === 8, JSON.stringify([o.cages, o.barOut, o.one, o.row]));
  check('strip foundation: at each place the strips meet three stirrups ≤ 250 mm apart, none in the U-bars\' way; no gap over 370 (a lap\'s crank); no wheel without a wall by it — a ring with one strip and a row of three houses with two', [o.one, o.row].every((q) => q.node.every((v, k) => (k % 2 ? v <= 250 : v >= 3)) && !q.inWay && q.gap <= 370 && q.wheels[1] === 0) && o.row.node.length === 8, JSON.stringify([o.one.node, o.one.gap, o.row.node, o.row.gap]));
  check('strip foundation: at its corners no board in the concrete, no two boards in one place, the braces ≥ 40 mm apart; the row: 16 sides, 136 m', [o.one, o.row].every((q) => q.boardIn === 0 && q.boardTwice === 0 && q.braces[1] >= 40) && o.rowEdges[0] === 16 && Math.abs(o.rowEdges[1] - 136) < 0.3, JSON.stringify([o.one.boardIn, o.one.boardTwice, o.one.braces, o.row.braces, o.rowEdges]));
  check('strip foundation: cast up to its very corners inside the boards; the boards off, its sides on the lines (≤ 5 mm), square at every corner', o.faces[0] === 0 && o.faces[1] > 300 && o.faces[2] <= 5 && o.faces[3] === 12 && o.faces[4] <= 5, JSON.stringify(o.faces));
  check('strip foundation: concrete poured into the ring runs on into the strip that joins it; the boards come off, no string and no chalk left; the house on it is handed over', o.flow > 60 && o.left === 0 && !o.marks[0] && o.marks[1] === 0 && o.house.every(Boolean) && o.rebar === true, JSON.stringify([o.flow, o.left, o.marks, o.house, o.rebar]));
  check('strip foundation: no console errors', !errors.length, errors.slice(0, 3).join(' | ')); await browser.close();
}
// 2sg — a strip foundation and the floor on the ground between its strips by the concrete crew (the owner, 2026-12-24: «Давай пока без техники делай 441»): chosen on the
// sheet, dug by hand, the gravel rammed, the boards, the cage, the concrete, then the floor's layers — each measured; opened again in the middle; the walls on it, no
// mistake found; a careless crew's is; strips marked out by the player himself; a garage with its ramp
if (want('2sg')) {
  const seed = (B) => B.go(() => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); setTimeout(() => location.reload(), 30); });
  const B = await crewOpen(), { page } = B; await seed(B);
  const o = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, out = {}, $ = (q) => document.querySelector(q); $('.lv-buy .lv-main').click();
    l.projects(); $('.lv-screen .proj.own [data-plan]').click(); const tap = (q, n = 1) => { for (let i = 0; i < n; i++) $('.lv-screen ' + q).click(); }, sum = () => $('.lv-screen .lv-sum').textContent;
    tap('[data-s=a][data-d="-0.5"]', 3); tap('[data-k=roof][data-v=flat]'); out.s0 = sum(); tap('[data-k=base][data-v=strip]'); out.s1 = sum(); tap('[data-go]');
    const q = O.all('outline'); out.put = [q.length, q[0].kind, (q[0].more || []).length, O.all('project')[0].own.base]; const m0 = tc.budget.money, came = []; const mt = tc.machineTool, ex = mt.ensureExc.bind(mt); mt.ensureExc = () => { came.push('exc'); return ex(); };
    /* (how it is done, step by step: the realist's numbers, 442) */
    { const G = tc.concreteGear, S0 = G.update.bind(G), T = tc.terrain, m1 = 1 / 10.4651, OL = await import('/src/world/outlines.js'), ring = q[0], w = window.__how = { off: 0, far: [], side: 0, deep: [], v: {}, gap: 1e9, sole: 0, film: 0, hang: 0, bed: [], vibFloor: 0, spade: [0, 0] }; let was = null, conc = null, n = 0, dip = null, way = [];   /* (way: where the stream has come down since the last look) */
      G.update = (dt, cam) => { S0(dt, cam); const C = tc.crews,   /* (in the game's own step: its frames between the test's count too) */
          now = C.now || '', k = G.show, p = G.pos, strip = /two layers/.test(now) || /в два слоя/.test(now), P = G.pump, L = k === 'hose' && P.stream.visible ? P.landing : null; n++; if (!tc.physJob) { was = null; dip = null; return; }
        if (strip && L) { if (!OL.contains(ring, L.x, L.z)) w.off++; way.push([L.x, L.z]); if (n % 5 === 0) { if (conc) { let d = 0; for (let i = 0; i < T.conc.length; i++) if (T.conc[i] - conc[i] > 4e-3 * m1) d = Math.max(d, Math.min(...way.map(([x, z]) => Math.hypot(T.toWorldX(i % T.nx) - x, T.toWorldZ((i / T.nx) | 0) - z)))); w.far.push(d / m1); } conc = T.conc.slice(); way = [[L.x, L.z]]; } } else { conc = null; way = []; }
        if (k === 'vibro') { if (!strip) w.vibFloor++; const nose = p.y - 0.24 * m1, at = T.heightAt(p.x, p.z); if (nose < at) { if (dip) { w.side = Math.max(w.side, Math.hypot(p.x - dip.x, p.z - dip.z) / m1 * 1000); dip.d = Math.max(dip.d, (at - nose) / m1 * 1000); } else dip = { x: p.x, z: p.z, d: 0 }; } else if (dip) { w.deep.push(Math.round(dip.d)); dip = null; } } else dip = null;
        if (['plate', 'rammer', 'trowel', 'screed'].includes(k)) { const g = G.goal; if (was && was.k === k) { const v = Math.hypot(g.x - was.x, g.z - was.z) / m1 / Math.max(dt, 1e-3) / (tc.physJob?.rate || 1); if (g.y <= was.y + 1e-6) (w.v[k] ||= []).push(v); } was = { k, x: g.x, y: g.y, z: g.z }; if (k === 'plate') { let d = 1e9; for (const e of OL.edges(ring)) { const l = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), u = ((g.x - e.a[0]) * (e.b[0] - e.a[0]) + (g.z - e.a[1]) * (e.b[1] - e.a[1])) / l; if (u > 0 && u < l) { const n0 = Math.abs((g.x - e.a[0]) * e.n[0] + (g.z - e.a[1]) * e.n[1]), al = Math.abs(Math.sin(G.yawGoal) * e.n[0] + Math.cos(G.yawGoal) * e.n[1]); d = Math.min(d, n0 / m1 * 1000 - (al > 0.7 ? 275 : 250)); } } w.gap = Math.min(w.gap, d); } } else was = null;
        if (/под пол, 20|of soil for the floor/.test(now)) { w.spade[1]++; if (tc.shovel.root.visible) w.spade[0]++; }
        const lv = tc.floorView.live; if (lv?.layer === 'film' && tc.floorView.lm) { const g = tc.floorView.lm.geometry; g.computeBoundingBox(); } }; }
    out.half = await window.crewRun('concrete', 1, null, () => O.all('floor')[0]?.film); out.came = came; out.spent = m0 - tc.budget.money; const t = tc.terrain, SC = 10.4651, mm = 1 / SC / 1000, OL = await import('/src/world/outlines.js'), GF = await import('/src/world/groundFloor.js'), r = O.get(q[0].id), K = t.lH.length / t.nat.length;
    window.stripLook = (r) => { const b = OL.bbox(r), F = GF.fieldsOf(r), S = { bed: [], conc: [], top: [], comp: [], low: [] }, D = { sand: [], grav: [], conc: [], top: [], comp: [] }, L = (i, ms) => { let h = 0; for (let k = 0; k < t.lN[i]; k++) if (ms.includes(t.lM[i * K + k])) h += t.lH[i * K + k]; return h / mm; };
      for (let z = b.z0; z < b.z1; z += 90 * mm) for (let x = b.x0; x < b.x1; x += 90 * mm) { const i = t.index(x, z), top = (t.nat[i] + t.loose[i] + t.conc[i] - 0.1) / mm; if (OL.contains({ ...r, width: r.width - 80 * mm }, x, z)) { S.bed.push(L(i, [2, 3])); S.conc.push(t.conc[i] / mm); S.top.push(top); S.low.push((t.nat[i] + t.loose[i] - 0.1) / mm); S.comp.push(t.comp[i]); } else if (F.some((f) => f.rects.some(([a, c, d, e]) => x > a + 50 * mm && x < d - 50 * mm && z > c + 50 * mm && z < e - 50 * mm))) { D.sand.push(L(i, [1])); D.grav.push(L(i, [2, 3])); D.conc.push(t.conc[i] / mm); D.top.push(top); D.comp.push(t.comp[i]); } }
      const q3 = (A) => { const v = A.slice().sort((p, q) => p - q); return [v[Math.floor(v.length * 0.02)], v[v.length >> 1], v[Math.floor(v.length * 0.98)]].map((e) => +e.toFixed(1)); }; return { fields: F.length, S: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, q3(v)])), D: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, q3(v)])) }; };
    { const w = window.__how, q9 = (A, k) => A.slice().sort((a, b) => a - b)[Math.floor((A.length - 1) * k)]; out.how = { off: w.off, far95: +q9(w.far, 0.95).toFixed(2), n: w.far.length, side: +w.side.toFixed(1), dips: w.deep.length, deep: [q9(w.deep, 0.02), q9(w.deep, 0.98)], v: Object.fromEntries(Object.entries(w.v).map(([k, A]) => [k, +q9(A, 0.97).toFixed(2)])), gap: Math.round(w.gap), spade: +(w.spade[0] / Math.max(1, w.spade[1])).toFixed(2) }; }
    out.look = window.stripLook(r); out.forms = O.all('form').length; out.cage = O.all('cage').length; await tc.saveNow?.(); return out; });
  await B.go(() => { setTimeout(() => location.reload(), 1200); });
  const q = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, C = tc.crews, out = { on: C.rec?.kind || null, now: null }; const SC = 10.4651, mm = 1 / SC / 1000, t = tc.terrain, OL = await import('/src/world/outlines.js'), GF = await import('/src/world/groundFloor.js'), r = O.all('outline')[0], K = t.lH.length / t.nat.length;
    const drive = async () => { const log = []; for (let i = 0, k = 0; C.rec && i < 40000; i++) { if (tc.physLoading) { await new Promise((r) => setTimeout(r, 30)); continue; } tc.simulate(1 / 30); if (tc.concreteGear.show === 'vibro') out.vib = (out.vib || 0) + 1; if (C.now && C.now !== log.at(-1)) log.push(C.now); if (++k % 60 === 0) await new Promise((r) => setTimeout(r)); } return log; }; out.log = await drive();
    const F = GF.fieldsOf(r), D = { top: [], conc: [] }, S = [], spill = []; const b = OL.bbox(r); for (let z = b.z0 + 40 * mm; z < b.z1 - 40 * mm; z += 60 * mm) for (let x = b.x0 + 40 * mm; x < b.x1 - 40 * mm; x += 60 * mm) { const i = t.index(x, z), h = (t.nat[i] + t.loose[i] + t.conc[i] - 0.1) / mm; (OL.contains(r, x, z) ? S : D.top).push(h); } for (let i = 0; i < t.conc.length; i++) if (t.loneConc(i)) spill.push(i);
    const lim = (A) => [Math.min(...A), Math.max(...A)].map((v) => +v.toFixed(1)); out.S = lim(S); out.D = lim(D.top); out.spill = spill.length; out.rec = (({ xps, film, cast, rects }) => ({ xps, film, cast, n: rects.length }))(O.all('floor')[0]); out.mesh = O.all('mesh').length; out.left = C.quote('concrete').left;
    { const f = O.all('floor')[0], v = (x) => x / mm; out.boards = f.rects.map((q) => { const A = [0, 1].map((e) => GF.boardsIn(q, e)), ar = A.map((L) => L.reduce((s, b) => s + (b.a1 - b.a0) * (b.c1 - b.c0), 0) / ((q[2] - q[0]) * (q[3] - q[1]))), J = (L) => L.map((b) => [Math.round(v(b.a0)), Math.round(v(b.c0))]), one = new Set(J(A[0]).map(String)); return [ar.map((e) => +e.toFixed(3)), J(A[1]).filter((e) => one.has(String(e))).length - 1]; }); }
    { const P = await import('/src/core/projects.js'), OP = await import('/src/core/ownPlan.js'), p = OP.plansOf(tc)[0]; l.refresh(true); const it = l.st.own.items[0]; P.materials(p); out.price = [Math.round(p._parts.earth), Math.round(p._parts.found), Math.round(it?.mat?.earth ?? -1), Math.round(it?.mat?.found ?? -1)]; }
    { const RB = await import('/src/world/rebar.js'), ms = O.all('mesh'), f = O.all('floor')[0], near = []; let hit = 0, four = 0, float = 0; const A = f.rects.reduce((s, q) => s + (q[2] - q[0]) * (q[3] - q[1]), 0) * SC * SC, ch = ms.flatMap((m) => m.chairs || []), in4 = (x, z) => ms.filter((m) => x >= m.x0 - 1e-6 && x <= m.x1 + 1e-6 && z >= m.z0 - 1e-6 && z <= m.z1 + 1e-6);
      for (const m of ms) { for (const z of [m.z0, m.z1]) for (const x of [m.x0, m.x1]) four = Math.max(four, in4(x, z).length); for (const c of m.chairs || []) { const low = Math.min(...RB.rodsOf(m).filter((b) => Math.abs(b[0] - b[3]) < 1e-9 ? Math.abs(b[0] - c[0]) < 1e-6 : Math.abs(b[2] - c[2]) < 1e-6).map((b) => b[1] - b[6] / 2)); float = Math.max(float, Math.abs(low - c[1] - c[3]) / mm); } }
      const R = ms.map((m) => RB.rodsOf(m)); for (let a = 0; a < ms.length; a++) for (let b = a + 1; b < ms.length; b++) for (const p of R[a]) for (const q of R[b]) { const px = Math.abs(p[0] - p[3]) < 1e-9, qx = Math.abs(q[0] - q[3]) < 1e-9; if (Math.abs(p[1] - q[1]) > 4.9 * mm) continue; const o1 = Math.min(Math.max(p[0], p[3]), Math.max(q[0], q[3])) - Math.max(Math.min(p[0], p[3]), Math.min(q[0], q[3])), o2 = Math.min(Math.max(p[2], p[5]), Math.max(q[2], q[5])) - Math.max(Math.min(p[2], p[5]), Math.min(q[2], q[5])); if (o1 > -2 * mm && o2 > -2 * mm) hit++; }
      const small = []; for (let L = 1980; L <= 7980; L += 50) for (const e of [0, 1]) small.push(Math.min(...GF.boardsIn([0, 0, (L + 20) * mm, 3320 * mm], e).map((b) => Math.min(b.a1 - b.a0, b.c1 - b.c0) / mm))); out.net = { m2: +(ch.length / A).toFixed(2), float: +float.toFixed(1), hit, four, small: Math.round(Math.min(...small)), vib: out.vib || 0 }; }
    out.m = await window.crewRun('mason', 1, null, () => O.all('unit').length > 30); C.dismiss(); l.refresh(true); out.st = l.stages.map(([k]) => (l.st[k].ok ? 1 : 0)).join('').slice(0, 3); out.q = Object.entries(l.st.q).filter(([, v]) => v === false).map(([k]) => k); out.n = O.all('unit').length;
    // (undone to the bare trench: each entry given back)
    return out; });
  console.log('   strip crew', JSON.stringify({ o, q }));
  const near = (v, w, e) => Math.abs(v[0] - w) <= e && Math.abs(v[2] - w) <= e;
  check('strip crew: chosen on the sheet, priced otherwise than a slab; the strips under the walls and the bearing wall set out, no pit', o.s0 !== o.s1 && o.put[0] === 1 && o.put[1] === 'trench' && o.put[2] === 1 && o.put[3] === 'strip', JSON.stringify([o.s0, o.s1, o.put]));
  check('strip crew: by hand, no machine; gravel 100 ± 10 rammed, the concrete from −600 ± 15 to +200 ± 5, a cage, the boards off', !o.half.err && !o.came.length && near(o.look.S.bed, 100, 12) && near(o.look.S.low, -600, 15) && near(o.look.S.top, 200, 5) && o.forms === 0 && o.cage === 1, JSON.stringify([o.half, o.came, o.look, o.forms, o.cage]));
  { const h = o.how; check('strip crew: the concrete comes from the hose — none lands off the strips, none rises farther than 1,6 m from it; the poker goes aside only out of the concrete, 50–100 mm into the layer under; no tool faster than 2,6 m/s, the plate 40 mm and more off the strip, the spade seen (the realist)', h.off === 0 && h.far95 <= 1.65 && h.n > 30 && h.side <= 20 && h.dips >= 45 && h.deep[1] >= 440 && h.deep[1] <= 510 && Object.values(h.v).every((v) => v <= 2.7) && h.gap >= 40 && h.spade >= 0.8, JSON.stringify(h)); }
  check('strip crew: the mesh on chairs 2,5–5 a m², each under a bar; no bar of one sheet through another\'s, never four sheets in a corner; no board narrower than 150 mm (the realist)', q.net.m2 >= 2.5 && q.net.m2 <= 5 && q.net.float <= 2 && !q.net.hit && q.net.four < 4 && !q.net.vib && q.net.small >= 149, JSON.stringify(q.net));
  check('strip crew: in each field sand 100 ± 10 and gravel 100 ± 10, both rammed, then the film', o.look.fields === 2 && near(o.look.D.sand, 100, 12) && near(o.look.D.grav, 100, 12) && o.look.D.comp[0] > 0.9, JSON.stringify(o.look));
  check('strip crew: opened again in the middle it goes on; the floor level with the strips ± 5 mm, nothing spilt, nothing left to do', q.on === 'concrete' && Math.abs(q.S[0] - 200) < 6 && Math.abs(q.S[1] - 200) < 6 && Math.abs(q.D[0] - 200) < 6 && Math.abs(q.D[1] - 200) < 6 && q.spill === 0 && q.left < 0.001 && q.rec.cast === 2 && q.rec.xps === 2 && q.mesh > 1, JSON.stringify([q.on, q.log, q.S, q.D, q.spill, q.left, q.rec, q.mesh]));
  /* (− 1: the field's own corner, where both begin) */ check('strip crew: the boards of both layers cover the field to its tape, no joint of one over a corner of the other', q.boards.every(([a, n]) => a.every((e) => e > 0.985) && n === 0), JSON.stringify(q.boards));
  check('strip crew: what was said it costs is what it costs, ± 12 %', Math.abs(q.price[0] / q.price[2] - 1) < 0.25 && Math.abs((q.price[0] + q.price[1]) / (q.price[2] + q.price[3]) - 1) < 0.12, JSON.stringify([q.price, o.spent]));
  check('strip crew: the masons lay on it; the foundation is accepted, no mistake', !q.m.no && q.n > 30 && q.st === '111' && !q.q.length, JSON.stringify([q.m, q.n, q.st, q.q]));
  // (by careless hands, on strips the player marked himself — a corner cut out of the ring; then a garage)
  const w = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, O = tc.objects, t = tc.terrain, m = 1 / 10.4651, mm = m / 1000, out = {}, OP = await import('/src/core/ownPlan.js'), GF = await import('/src/world/groundFloor.js');
    const clean = () => { for (const k of ['project', 'outline', 'unit', 'dpc', 'belt', 'floor', 'window', 'cage', 'mesh', 'form', 'stock']) for (const r of O.all(k)) O.remove(r.id); for (let i = 0; i < t.nat.length; i++) { t.nat[i] = t.orig[i]; t.conc[i] = t.loose[i] = t.lN[i] = t.comp[i] = t.top[i] = 0; } t.markAll?.(); t.version++; l.refresh(true); }; clean();
    const Q = [[-3, -3], [3, -3], [3, 0], [0, 0], [0, 3], [-3, 3], [-3, -3]].map(([x, z]) => [x * m, z * m]); O.add({ type: 'outline', kind: 'trench', pts: Q, width: 400 * mm, depth: 600 / 10.4651 }); l.refresh(true); out.bare = OP.bareStrips(tc).length; out.r = await window.crewRun('concrete', 0, ['compact']); l.refresh(true);
    const r = O.all('outline')[0]; out.F = GF.fieldsOf(r).map((f) => f.rects.length); out.look = window.stripLook ? 1 : 0; let n = 0, bad = 0; for (const f of GF.fieldsOf(r)) for (const [a, b, c, d] of f.rects) for (let x = a + 60 * mm; x < c - 60 * mm; x += 100 * mm) for (let z = b + 60 * mm; z < d - 60 * mm; z += 100 * mm) { n++; if (Math.abs(t.heightAt(x, z) - 0.1 - 200 * mm) > 6 * mm) bad++; } out.flat = [n, bad]; out.compact = l.st.q.compact; out.found = l.st.found.ok;
    clean(); out.set = l.setPlan({ kind: 'garage', a: 4, b: 6, base: 'strip' }); out.g = await window.crewRun('concrete', 1); const p = OP.plansOf(tc)[0], ol = O.all('outline')[0], C = tc.crews, OL = await import('/src/world/outlines.js'); out.ramp = C.rampAt(p, OL.bbox(ol), p.ops[0]).done; out.left = C.quote('concrete').left;
    clean(); O.add({ type: 'outline', kind: 'trench', pts: [[-3, -3], [3, -3], [2, 3], [-3, 3], [-3, -3]].map(([x, z]) => [x * m, z * m]), width: 400 * mm, depth: 600 / 10.4651 }); l.refresh(true); out.skew = C.quote('concrete')?.why; return out; });
  console.log('   strip crew 2', JSON.stringify(w));
  check('strip crew: strips marked by the player, a corner cut out — the floor flat in both its parts; not rammed by a careless crew — found', w.bare === 1 && !w.r.err && w.F.join() === '2' && w.flat[1] === 0 && w.flat[0] > 500 && w.compact === false && w.found, JSON.stringify([w.bare, w.F, w.flat, w.compact, w.r.log]));
  check('strip crew: a garage on strips with its ramp to the gate; a skew strip — told it is not theirs', w.set && !w.g.err && w.ramp && w.left < 0.001 && w.skew === 'rect', JSON.stringify([w.set, w.g, w.ramp, w.left, w.skew]));
  check('strip crew: no page errors', B.errors.length === 0, B.errors.slice(0, 3).join(' | '));
  await B.browser.close();
}

// 2op — a house of the player's own by hired crews (the owner, 2026-12-24: «давай делай и бригады»): its size, storeys, roof and windows chosen on the sheet — drawn,
// priced; built by the crews from the pit to the windows, a garage put up beside it, the page opened again in the middle; walls laid by hand — the rest by crews
if (want('2op')) {
  const seed = (B, n) => B.go((n) => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c' + n); setTimeout(() => location.reload(), 30); }, n);
  const B = await crewOpen(), { page } = B; await seed(B, 5);
  const g = await page.evaluate(async () => {
const {ownPlan,limitsOf}=await import('/src/core/ownPlan.js'),C=await import('/src/core/clientHouse.js'),P=await import('/src/core/projects.js'),K=await import('/src/core/crews.js');
const bad=[];let n=0;
for(const kind of['house','garage'])for(const s of kind==="house"?[1,2]:[1]){const l=limitsOf({kind,n:s});for(let a=l.a[0];a<=l.a[1]+.01;a+=.4)for(let b=l.b[0];b<=l.b[1]+.01;b+=1.3)for(const roof of['gable','flat'])for(const glass of kind==='house'?[false,true]:[false]){
 const p=ownPlan({kind,a:+a.toFixed(1),b:+b.toFixed(1),n:s,roof,glass}),tag=p.key;n++;const e=[];
 for(const f of C.floorsOf(p))for(const L of C.wallLines(p,f.inner)){const ops=f.ops.filter(o=>o.side===L.id).sort((x,y)=>x.at-y.at);let last=L.lo;ops.forEach((o,i)=>{const x0=o.at-o.w/2000,x1=o.at+o.w/2000;if(x0-last<(i?.45:.45))e.push([L.id,'pier',+(x0-last).toFixed(2)]);last=x1;});if(ops.length&&L.hi-last<.45)e.push([L.id,'end',+(L.hi-last).toFixed(2)]);
  if(L.X)for(const v of f.inner||[])for(const o of ops)if(Math.abs(o.at-v.x)<o.w/2000+.15+.1)e.push([L.id,'inner',o.at,v.x]);}
 if(p.well){const[x0,z0,x1,z1]=p.well;if(z0<-p.b/2+.3+.75)e.push(['well z',z0]);if((p.inner||[]).some(v=>x0<v.x+.15+.2&&x1>v.x))e.push(['well x']);}
 for(const q of C.courses(p)){const w=q.b-q.a;if(w<149||w>601)e.push(['piece',q.side,q.r,w]);}
 const m=P.materials(p),w=K.wagesOf(p);if(!(m>0&&w>0))e.push(['nan',m,w]);
 if(e.length)bad.push([tag,JSON.stringify(e.slice(0,4))]);}}
return { n, bad: bad.length, some: bad.slice(0, 5) };
  });
  check('own project: every size of house and garage — piers and corners ≥ 450 mm, no cut block under 150, no inner wall in a window, the stairs clear of the door; priced', g.n > 60 && g.bad === 0, JSON.stringify(g));
  // (a place beside what stands: every size, a garage after a house and a house after a garage — the realist: it stood behind the house, its gate 1.5 m from the wall)
  const pl = await page.evaluate(async () => { const OP = await import('/src/core/ownPlan.js'), m = 1 / 10.4651, bad = []; let n = 0, no = 0; const H = [[4, 4], [7, 6], [8, 6], [9, 7], [10, 8], [12, 7], [12, 10]], G = [[3.5, 5.5], [4, 6], [6, 6], [7, 6], [7.5, 7]];
    for (const [a, b] of H) for (const [c, d] of G) for (const first of [0, 1]) { const Q = [{ kind: 'house', a, b, n: 1, roof: 'gable' }, { kind: 'garage', a: c, b: d, n: 1, roof: 'gable' }]; if (first) Q.reverse(); const recs = [], app = { objects: { all: (t) => recs.filter((r) => r.type === t), get: () => null } }, at = []; n++;
      for (const q of Q) { const p = OP.ownPlan(q), s = OP.siteForOwn(app, p); if (s.why) { no++; if (!first || a < 12) bad.push([a, b, c, d, first, s.why]); break; } recs.push({ id: recs.length + 1, type: 'project', key: 'own', own: p.own, x: s.x, z: s.z }); at.push([s.x / m, s.z / m, p]); recs.push({ id: recs.length + 1, type: 'outline', kind: 'rect', x0: s.x - (p.a / 2 + 0.05) * m, x1: s.x + (p.a / 2 + 0.05) * m, z0: s.z - (p.b / 2 + 0.05) * m, z1: s.z + (p.b / 2 + 0.05) * m }); /* (walls stand on it: no bare outline of the same size taken twice) */ }
      if (at.length < 2) continue; const g = at.find((e) => e[2].own.kind === 'garage'), h = at.find((e) => e !== g); for (const o of g[2].ops.filter((e) => /^gar/.test(e.key))) if (Math.abs(g[0] + o.at - h[0]) < o.w / 2000 + h[2].a / 2 && h[1] - h[2].b / 2 < g[1] - g[2].b / 2) bad.push([a, b, c, d, first]); if (g[1] - g[2].b / 2 + 13.33 < 6 || Math.max(Math.abs(g[0] - h[0]) - (g[2].a + h[2].a) / 2, Math.abs(g[1] - h[1]) - (g[2].b + h[2].b) / 2) < 1.5) bad.push([a, b, c, d, first, 'near']); }
    return { n, no, bad: bad.length, some: bad.slice(0, 5) }; });
  check('own project: a garage by a house, a house by a garage, every size — ≥ 6 m clear before its gate and the way to the street, ≥ 1.5 m between; no room only for a house 12 m long by a wide garage put up first', pl.n === 70 && pl.no <= 3 && pl.bad === 0, JSON.stringify(pl));
  const o = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, out = {}, $ = (q) => document.querySelector(q); $('.lv-buy .lv-main').click();
    l.projects(); $('.lv-screen .proj.own [data-plan]').click(); const sum = () => $('.lv-screen .lv-sum').textContent; out.s0 = sum(); const tap = (q, n = 1) => { for (let i = 0; i < n; i++) $('.lv-screen ' + q).click(); };
    tap('[data-k=n][data-v="2"]'); out.s2 = sum(); tap('[data-k=n][data-v="1"]'); tap('[data-s=a][data-d="-0.5"]', 6); tap('[data-s=b][data-d="-0.5"]', 4); tap('[data-k=roof][data-v=mono]'); out.s1 = sum(); tap('[data-go]');
    out.put = [O.all('project').map((q) => [q.key, q.own?.a, q.own?.b, q.own?.roof]), O.all('outline').length, !!$('.lv-screen')];
    // (changed while nothing is dug: the same one, not a second)
    l.projects(); $('.lv-screen .proj.own [data-plan]').click(); tap('[data-s=a][data-d="0.5"]'); tap('[data-go]'); out.re = [O.all('project').map((q) => q.own?.a), O.all('outline').length];
    const LV = await import('/src/core/levels.js'), m0 = tc.budget.money; void LV; out.c = await window.crewRun('concrete', 1); const M = tc.objects.all('unit').length; out.half = await window.crewRun('mason', 1, null, () => O.all('unit').length > M + 60); out.spent = m0 - tc.budget.money; out.n0 = O.all('unit').length; await tc.saveNow?.(); return out; });
  await B.go(() => { setTimeout(() => location.reload(), 1200); });
  const q = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, C = tc.crews, out = { on: C.rec?.kind || null, n: O.all('unit').length }, $ = (q) => document.querySelector(q), see = () => { l.refresh(true); return { st: l.stages.map(([k]) => (l.st[k].ok ? 1 : 0)).join(''), q: Object.entries(l.st.q).filter(([, v]) => v === false).map(([k]) => k), items: l.st.own.items.map((b) => [b.kind, b.ok, Math.round(b.area)]), units: O.all('unit').length }; };
    for (let i = 0, k = 0; C.rec && i < 40000; i++) { if (tc.physLoading) { await new Promise((r) => setTimeout(r, 30)); continue; } tc.simulate(1 / 30); if (++k % 60 === 0) await new Promise((r) => setTimeout(r)); }
    out.r = await window.crewRun('roof', 1); out.w = await window.crewRun('window', 1); out.house = see(); { const S = new Set(O.all('unit').map((u) => (u.p.x != null ? [u.p.x, u.p.y, u.p.z] : u.p).map((v) => v.toFixed(3)).join())); out.twin = O.all('unit').length - S.size; }
    l.show(true); $('#task-panel [data-more]').click(); document.querySelector('.lv-screen [data-go]').click(); for (const k of ['concrete', 'mason', 'roof', 'window']) (out.g ||= []).push([k, (await window.crewRun(k, 1)).no?.why || 0]); out.two = see();
    { const P = O.all('project').map((q) => [q.x * 10.4651, q.own.a, q.z * 10.4651, q.own.b]); out.gap = +Math.max(Math.abs(P[0][0] - P[1][0]) - (P[0][1] + P[1][1]) / 2, Math.abs(P[0][2] - P[1][2]) - (P[0][3] + P[1][3]) / 2).toFixed(2); out.at = P;
      const OP = await import('/src/core/ownPlan.js'), p = OP.plansOf(tc).find((e) => e.gate), t = tc.terrain, m = 1 / 10.4651, ol = O.all('outline').find((e) => Math.abs((e.x0 + e.x1) / 2 - p.cx * m) < 0.1 * m), R = C.rampAt(p, ol, p.ops[0]), top = R.top + 0.008 * m; out.ramp = [-1, -0.5, 0, 0.5, 1].flatMap((f) => [30, 60, 100].map((d) => Math.round((top - t.heightAt(R.X + f * (R.half - 0.3 * m), ol.z0 - d / 1000 * m)) / m * 1000))); }
    out.err = C.err; return out; });
  console.log('   own project', JSON.stringify({ o, q }));
  check('own project: chosen on the sheet, priced as it grows; put on the plot once, changed while nothing is dug', o.s0 !== o.s1 && o.s0 !== o.s2 && o.put[0].length === 1 && o.put[0][0][0] === 'own' && o.put[0][0][1] === 6 && o.put[0][0][2] === 5 && o.put[0][0][3] === 'mono' && o.put[1] === 1 && !o.put[2] && o.re[0].length === 1 && o.re[0][0] === 6.5 && o.re[1] === 1, JSON.stringify([o.s0, o.s1, o.s2, o.put, o.re]));
  check('own project: built by the crews, the page opened again in the middle of the walls — every stage done, no mistake, no block twice', q.on === 'mason' && q.n > 0 && q.house.st === '111111' && !q.house.q.length && q.twin === 0 && q.house.items.length === 1 && q.house.items[0][1], JSON.stringify([q.on, o.n0, q.n, q.house, q.twin]));
  check('own project: another building beside it by the same button — a garage, both ready to sell, ≥ 1.5 m between them', q.g.every((e) => !e[1]) && q.two.items.length === 2 && q.two.items.every((e) => e[1]) && q.two.items.some((e) => e[0] === 'garage') && q.gap >= 1.5, JSON.stringify([q.g, q.two, q.gap]));
  // (walls longer than a roll of the damp course: they rolled it out for ever — a house 12 m wide never got a block, 437)
  const w = await page.evaluate(async () => { const tc = window.__tc, l = tc.levels, O = tc.objects, C = await import('/src/core/clientHouse.js'), OP = await import('/src/core/ownPlan.js'); for (const k of ['project', 'outline', 'unit', 'dpc', 'belt', 'proof', 'window', 'cage', 'mesh']) for (const r of O.all(k)) O.remove(r.id);
    l.setPlan({ kind: 'house', a: 12, b: 10, n: 1, roof: 'flat' }); const p = OP.plansOf(tc).at(-1); C.clientHouse(tc, { ...p, courses: 1, ops: [], belt: false, roof: null, storeys: 1, floors: null, inner: null, well: null }); for (const u of [...O.all('unit'), ...O.all('dpc')]) O.remove(u.id); tc.wallView.dirty = true; O.update(tc.budget.rec.id, { money: 400000 }); l.refresh(true);
    const r = await window.crewRun('mason', 1, null, () => O.all('unit').length > 30 || O.all('dpc').length > 40); return { dpc: O.all('dpc').length, units: O.all('unit').length, no: r.no?.why, log: r.log }; });
  check('own project: 12 × 10 m, walls longer than a roll — the damp course laid once (≤ 12 strips), then the blocks', w.dpc >= 5 && w.dpc <= 12 && w.units > 30, JSON.stringify(w));
  check('own project: the gravel ramp to the gate — hard by the slab, 0–25 mm under it across the gate at 30, 60, 100 mm (no groove)', q.ramp.length === 15 && q.ramp.every((v) => v >= 0 && v <= 25), JSON.stringify(q.ramp));
  check('own project: no console errors', !B.errors.length && !q.err, B.errors.slice(0, 3).join(' | ') + (q.err || '')); await B.browser.close();
}
// 2ow — whatever is built, sold with no project (the owner, 2026-12-23: «разве я не могу строить произвольные строения сам и продавать их?»): the plot
// parted into its buildings, each at what it has cost × its class; unfinished — only for want of walls, a roof, a door, windows; no gain by tricks
for (const LG of (process.env.TEST_LG || 'ru,en').split(',')) if (want("2ow")) {
  const B = await crewOpen(LG === 'en' ? 'en-US' : undefined), seed = (k, n) => B.go(([k, n]) => { localStorage.setItem('tc-career', JSON.stringify({ cash: 200000, n, k, top: 1, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c' + n); setTimeout(() => location.reload(), 30); }, [k, n]);
  await seed(2, 3); const o = await B.page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, LV = await import('/src/core/levels.js'), CH = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), out = {}, m = 1 / 10.4651, t = tc.terrain;
    document.querySelector('.lv-buy .lv-main').click(); const zero = O.toJSON(), T = ['nat', 'lN', 'lM', 'lH', 'loose', 'comp', 'conc', 'cTime', 'cSm'].map((k) => [k, t[k].slice()]), clear = () => { O.load(zero); for (const [k, a] of T) t[k].set(a); tc.wallView.dirty = true; };
    const D = { side: 'n', at: 0, w: 1000, h: 2277, sill: 0, key: 'door1' }, G = { side: 'n', at: 0, w: 2500, h: 2277, sill: 0, key: 'gar1' }, W = (side, at, key = 'pvc2') => ({ side, at, w: 1500, h: 1265, sill: 1012, key });
    const line = (cx, cz, a, b) => O.add({ type: 'outline', kind: 'rect', x0: (cx - a / 2 - 0.05) * m, x1: (cx + a / 2 + 0.05) * m, z0: (cz - b / 2 - 0.05) * m, z1: (cz + b / 2 + 0.05) * m, depth: 33 });
    const put = (cx, cz, a, b, ops, roof = { style: 'gable' }) => { line(cx, cz, a, b); CH.clientHouse(tc, { cx, cz, a, b, courses: 11, ops, belt: true, roof }); };
    const see = () => { l.refresh(true); const S = l.st, V = S.own.items, R = LV.ownPrice(l.def, S); return { st: l.stages.map(([k]) => (S[k].ok ? 1 : 0)).join(''), star: l.stars()[0], raw: l.canRaw, list: R.list.map((q) => [q.b.kind, q.b.ok ? 1 : q.b.lack.join('+'), Math.round(q.b.area), q.b.storeys, Math.round(q.b.cost), q.usd, q.over ? 1 : 0]), total: R.total, gain: Math.round(R.total - l.def.lot - V.reduce((s, b) => s + b.matSum, 0)), bad: R.bad }; };
    const panel = () => { l.show(true); return document.getElementById('task-panel').textContent; };
    out.none = l.stars()[0]; put(-1, 1, 9, 7, [D, W('s', -2), W('s', 2), W('e', 0)]); out.house = see(); out.panel = panel();
    out.html = document.getElementById('task-panel').innerHTML; l._keepHome = () => {};
    put(8, 1, 4, 6, [G]); out.two = see();
    { const w = O.all('window').find((q) => q.key === 'pvc2' && Math.abs(q.z - 4.35 * m) < m); O.remove(w.id); out.hole = see(); out.panel2 = panel(); }
    // (a pool's pit, its bottom cast: the plot's money, no building of its own)
    { const n0 = see().list.length, x0 = -9 * m, x1 = -4 * m, z0 = 6 * m, z1 = 10 * m; O.add({ type: 'outline', kind: 'rect', x0, x1, z0, z1, depth: 177, pool: true }); for (let i = 0; i < t.conc.length; i++) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ(Math.floor(i / t.nx)); if (x > x0 && x < x1 && z > z0 && z < z1) t.conc[i] = 0.3 * m; } out.pool = [n0, see().list.length]; }
    clear(); put(0, 1, 4, 6, [G], { style: 'mono' }); out.garage = see();
    clear(); put(0, 1, 5, 4, [D, W('s', 0)]); out.bath = see();
    clear(); for (const x of [-9, -3, 3, 9]) put(x, 1, 5, 7, [D, W('s', 0)]); out.row = see();
    clear(); line(0, 1, 9, 7); CH.clientHouse(tc, { cx: 0, cz: 1, a: 9, b: 7, courses: 11, ops: [D, W('s', 0)], belt: true, roof: null }); out.roofless = see();
    // (the loader's label: under the task's card, never over it; the panel open — none)
    { const N = (await import('/src/ui/netLoad.js')).netLoad, u = location.origin + '/assets/models/x.glb', f = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), box = () => document.querySelector('#netload span').getBoundingClientRect(); l.show(false); N.start(u); await f(); const c = document.getElementById('task').getBoundingClientRect(), b = box(); l.show(true); N.start(u + '2'); await f(); { const s = document.getElementById('stats'), h = s.classList.contains('collapsed'); s.classList.remove('collapsed'); const q = s.getBoundingClientRect(); out.stats = [innerWidth, Math.round(q.top), Math.round(q.right), Math.round(c.left), Math.round(c.bottom)]; s.classList.toggle('collapsed', h); } out.label = [Math.round(c.bottom), Math.round(b.top), Math.round(b.width), Math.round(box().width)]; N.finish(u); N.finish(u + '2'); }
    // tricks: concrete over the whole plot; a box with neither a door nor a window; a hut on the dearest plot; the concrete three times as deep
    clear(); line(0, 1, 24, 13); CH.clientHouse(tc, { cx: 0, cz: 1, a: 24, b: 13, courses: 1, ops: [], belt: false, roof: null }); for (const u of [...O.all('unit'), ...O.all('dpc')]) O.remove(u.id); out.slab = see();
    clear(); put(0, 1, 9, 7, []); out.box = see();
    clear(); put(0, 1, 9, 7, [D, W('s', 0)]); const a = see(); for (let i = 0; i < t.conc.length; i++) if (t.conc[i] > 0) t.conc[i] *= 4; const b = see(); out.deep = [a.total, b.total];
    // (blocks heaped on the walls beside: every unit twice — the ceiling holds)
    for (const u of O.all('unit').filter((q) => !q.lintel)) for (let i = 1; i < 12; i++) O.add({ ...u, id: undefined }); out.heap = see();
    // the choice of a house of one's own, and back
    clear(); l.projects(); out.card = document.querySelector('.lv-screen .proj.own').textContent; document.querySelector('.lv-screen [data-p=b1]').click(); out.p1 = O.all('project').length; l.projects(); document.querySelector('.lv-screen .proj.own [data-own]').click(); out.p2 = [O.all('project').length, !!document.querySelector('.lv-screen')];
    // sold: the sheet names what is sold
    put(-1, 1, 9, 7, [D, W('s', 0)]); put(8, 1, 4, 6, [G]); l.refresh(true); l.show(true); l.finish(); const s = document.querySelector('.lv-screen'); out.sheet = s?.textContent || ''; out.pay = LV.priceOf(l.def, l.st, null).total; return out; });
  // a hut on the dearest plot: the plot is not marked up for it
  console.log('   own', LG, JSON.stringify({ ...o, html: 0 })); await seed(5, 4); o.hut = await B.page.evaluate(async () => { const tc = window.__tc, l = tc.levels, LV = await import('/src/core/levels.js'), CH = await import('/src/core/clientHouse.js'); document.querySelector('.lv-buy .lv-main').click(); CH.clientHouse(tc, { cx: 0, cz: 1, a: 3, b: 3, courses: 11, ops: [{ side: 'n', at: 0, w: 1000, h: 2277, sill: 0, key: 'door1' }], belt: true, roof: { style: 'mono' } }); l.refresh(true); const R = LV.ownPrice(l.def, l.st), b = l.st.own.items[0]; return [b.ok, b.kind, l.def.lot, Math.round(b.cost), R.total - l.def.lot]; });
  const { html, ...show } = o; console.log('   own', LG, JSON.stringify(show)); const ru = LG === 'ru', L1 = (x) => x.list[0], ms = (q, k) => q[5] / q[4] >= k - 0.02 && q[5] / q[4] <= k + 0.6;
  check(`own building (${LG}): a house of any size — every stage done, ready to sell at its cost ×1.5 and the plot's`, !o.none && o.house.st === '111111' && o.house.star && L1(o.house)[0] === 'house' && L1(o.house)[1] === 1 && ms(L1(o.house), 1.5) && o.house.gain > 10000, JSON.stringify(o.house));
  check(`own building (${LG}): a garage beside it is a second building, paid for; a window short — unfinished for that alone, the garage is what is sold`, o.two.list.length === 2 && o.two.list[1][0] === 'garage' && o.two.list[1][1] === 1 && o.two.total > o.house.total + 8000 && o.hole.list.some((q) => q[1] === 'open') && o.hole.star, JSON.stringify([o.two, o.hole]));
  check(`own building (${LG}): a garage alone, a bath-house, four houses in a row — each finished and sold`, o.garage.star && L1(o.garage)[0] === 'garage' && o.bath.star && o.row.star && o.row.list.length === 4 && o.row.list.every((q) => q[1] === 1 && q[5] >= q[4] * 1.48 && Math.abs(q[4] / L1(o.row)[4] - 1) < 0.05), JSON.stringify([o.garage, o.bath, o.row]));
  check(`own building (${LG}): with no roof, with no door — unfinished, sold as such at 1.5 of the cost at most`, !o.roofless.star && o.roofless.raw && L1(o.roofless)[1] === 'roof' && L1(o.roofless)[0] === 'house' && L1(o.roofless)[5] <= L1(o.roofless)[4] * 1.501 && !o.box.star && /door/.test(L1(o.box)[1]), JSON.stringify([o.roofless, o.box]));
  check(`own building (${LG}): a pool's pit is no foundation of a house`, o.pool[0] === o.pool[1], JSON.stringify(o.pool));
  check(`own building (${LG}): the loading label under the task's card, none over an open panel`, o.label[0] > 0 && o.label[1] >= o.label[0] && o.label[2] > 20 && o.label[3] === 0, JSON.stringify(o.label));
  check(`own building (${LG}): the numbers on the left clear of the task's card`, o.stats[1] >= o.stats[4] || o.stats[2] <= o.stats[3], JSON.stringify(o.stats));
  check(`own building (${LG}): no gain by tricks — a plot under concrete, concrete four times as deep, blocks heaped up, a hut on the dearest plot`, !o.slab.star && o.slab.gain < o.house.gain * 0.5 && o.deep[1] - o.deep[0] < 6000 && L1(o.heap)[6] === 1 && o.heap.gain < o.house.gain * 1.3 && o.hut[0] && o.hut[4] < o.hut[3] * 1.5 + 4000, JSON.stringify([o.slab, o.deep, o.heap, o.hut]));
  check(`own building (${LG}): the card, the panel, the sheet name it; the project put away and taken again`, o.p1 === 1 && o.p2[0] === 0 && !o.p2[1] && (ru ? /Своя постройка/ : /Your own building/).test(o.panel) && (ru ? /Дом, \d+ м².*\$/ : /House, \d+ m².*\$/).test(o.panel) && (ru ? /Не достроено: окна в проёмах/ : /Not finished: windows in the openings/).test(o.panel2) && (ru ? /Гараж, \d+/ : /Garage, \d+/).test(o.sheet) && (ru || ![html, o.card, o.sheet, o.panel2].some((x) => /[А-Яа-яЁё]/.test(x))), JSON.stringify([o.p1, o.p2, o.panel, o.panel2, o.card, o.sheet]));
  check(`own building (${LG}): no console errors`, !B.errors.length, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// 2te — a terrace under the house's own roof (the owner, 443: «сделал такой дом с террасой под одной крышей, а игра не пропускает, требует
// поставить окна и дверь»): the gaps between its posts are no windows to be put in; an empty opening of the house is still one, onto the terrace too
if (want("2te")) {
  const B = await crewOpen(); await B.go(() => { localStorage.setItem('tc-career', JSON.stringify({ cash: 200000, n: 3, k: 2, top: 1, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c3'); setTimeout(() => location.reload(), 30); });
  const o = await B.page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, CH = await import('/src/core/clientHouse.js'), out = {}, m = 1 / 10.4651; document.querySelector('.lv-buy .lv-main').click(); const zero = O.toJSON(), t = tc.terrain, T = ['nat', 'lN', 'lM', 'lH', 'loose', 'comp', 'conc', 'cTime', 'cSm'].map((k) => [k, t[k].slice()]);
    const see = (name, { a = 10, b = 8, inner, ops, more = null }) => { O.load(zero); for (const [k, v] of T) t[k].set(v); O.add({ type: 'outline', kind: 'rect', x0: (-a / 2 - 0.05) * m, x1: (a / 2 + 0.05) * m, z0: (1 - b / 2 - 0.05) * m, z1: (1 + b / 2 + 0.05) * m, depth: 33 });
      CH.clientHouse(tc, { cx: 0, cz: 1, a, b, courses: 11, inner, ops, belt: true, roof: { style: 'hip' } }); more?.(); tc.wallView.dirty = true; for (let i = 0; i < 3; i++) tc.simulate(1 / 30); l.refresh(true); const S = l.st, q = S.own.items[0]; let crew = null; try { const r = tc.crews.quote('window'); crew = r && !r.why ? r.left : null; } catch (e) { crew = String(e); }
      out[name] = { ok: q.ok, open: S.open.ok, lack: q.lack.join('+'), holes: q.holes, area: Math.round(q.area), star: l.stars()[0], crew }; };
    const D = (side, at) => ({ side, at, w: 1000, h: 2277, sill: 0, key: 'door1' }), W = (side, at) => ({ side, at, w: 1500, h: 1265, sill: 1012, key: 'pvc2' }), gap = (side, at, w) => ({ side, at, w, h: 2800, sill: 0, noLintel: true }), empty = (side, at, w = 1000) => ({ side, at, w, h: 2277, sill: 0 });
    // a corner of the house on posts, its two walls behind with a door and a window onto the terrace
    const corner = { inner: [{ id: 'i1', x: 1.5, from: -3.7, to: 0.3 }, { id: 'i2', z: 0.5, from: 1.65, to: 4.7 }], ops: [gap('n', 2.4, 1300), gap('n', 3.95, 1300), gap('e', -2.85, 1500), gap('e', -0.95, 1500), W('s', -2), W('w', 0), D('i1', -2.6), W('i2', 3.2)] };
    see('corner', corner);
    see('corner, a window short', { ...corner, ops: corner.ops.map((q) => (q.side === 'i2' ? { ...q, key: undefined } : q)) });
    see('corner, no door', { ...corner, ops: corner.ops.map((q) => (q.side === 'i1' ? { ...q, key: undefined } : q)) });
    see('corner, a window short at the back', { ...corner, ops: corner.ops.map((q) => (q.side === 'w' ? { ...q, key: undefined } : q)) });
    // the whole width of the house, open on three sides; a loggia, open on one, a window looks into it
    see('front', { inner: [{ id: 'i1', x: 2, from: -3.7, to: 3.7 }], ops: [gap('n', 3.4, 2300), gap('s', 3.4, 2300), gap('e', -2.45, 2300), gap('e', 0, 2000), gap('e', 2.45, 2300), D('i1', 0), W('i1', 2.2), W('w', 0)] });
    see('loggia', { inner: [{ id: 'i1', x: 2.8, from: -3.7, to: 3.7 }], ops: [gap('e', -2.4, 2000), gap('e', 0, 2000), gap('e', 2.4, 2000), D('i1', 0), W('i1', 2.2), W('w', 0)] });
    // the player glazes the gaps by the game's own fitting (any opening takes a window — the owner: «код установки окон не трогай»): one, three, all four
    { const WF = await import('/src/tools/windowFit.js'), n0 = O.all('window').length; see('corner', corner); const gaps = WF.findOpenings(tc).filter((q) => (q.w > 50 ? q.w : q.w * 10465.1) > 1150 && (Math.abs(q.z - (-3) * m) < 0.4 * m || Math.abs(q.x - 5 * m) < 0.4 * m) && Math.abs(q.z) < 3.4 * m && q.x > 1.6 * m), glaze = (n) => () => { for (const q of gaps.slice(0, n)) O.add({ type: 'window', key: 'pano', x: q.x, y: q.y0, z: q.z, yaw: q.yaw || 0, w: Math.round(q.w > 50 ? q.w : q.w * 10465.1), h: 2700 }); };
      out.gaps = gaps.length; for (const n of [1, 3, 4]) see(`glazed ${n}`, { ...corner, more: glaze(n) }); }
    // no terrace: a garage with no gate, a hall with an empty front door and a door inside, a room with an empty wide opening
    see('garage, no gate', { a: 4, b: 6, ops: [empty('n', 0, 2500), D('s', 0)] });
    see('hall, no front door', { inner: [{ id: 'i1', x: 2, from: -3.7, to: 3.7 }], ops: [empty('e', 0, 1000), D('i1', 0), W('w', 0), W('s', -2)] });
    see('room, a wide empty opening', { ops: [D('n', 0), W('w', 0), empty('s', 0, 3000)] });
    return out; });
  for (const [k, v] of Object.entries(o)) console.log('   terrace', k, JSON.stringify(v)); const good = (q) => q.ok && q.open && q.star && !q.lack && !q.holes && !q.crew, one = (q) => !q.ok && !q.open && q.holes === 1;
  check('terrace: a house with a corner on posts, with a front on posts, with a loggia — finished, not a window asked for between the posts, none for the crew', ['corner', 'front', 'loggia'].every((k) => good(o[k])), JSON.stringify([o.corner, o.front, o.loggia]));
  check('terrace: the window tool still finds every gap between the posts; one, three or all of them glazed — finished all the same', o.gaps === 4 && [1, 3, 4].every((n) => good(o[`glazed ${n}`])), JSON.stringify([o.gaps, o['glazed 1'], o['glazed 3'], o['glazed 4']]));
  check('terrace: an empty opening of the house itself is still to be done — onto the terrace too, a door too', one(o['corner, a window short']) && one(o['corner, a window short at the back']) && one(o['corner, no door']) && /door/.test(o['corner, no door'].lack), JSON.stringify(o));
  check('terrace: a garage with no gate, a hall with no front door, a wide empty opening — no terraces', ['garage, no gate', 'hall, no front door', 'room, a wide empty opening'].every((k) => one(o[k])), JSON.stringify(o));
  check('terrace: no console errors', !B.errors.length, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
// 2mt — the roof's membrane is stapled (the owner, 443: «почему кровельная мембрана прибивается молотком?»): the hand staple gun, by the crew and
// by the player's finger; its nose on the membrane over a rafter, no hammer, no blow; the staples left in it; the battens are still nailed
if (want("2mt")) {
  const B = await crewOpen(); await crewSite(B, 'a3', true);
  const o = await B.page.evaluate(async () => {
    const tc = window.__tc, O = tc.objects, HT = tc.handTools, C = await import('/src/core/clientHouse.js'), P = await import('/src/core/projects.js'), PT = await import('/src/world/pitched.js'), THREE = await import('three'), CF = await import('/src/config.js'), MM = 1 / CF.MODEL_SCALE / 1000, out = {};
    const p = P.projectOf(tc), house = () => { for (const u of ['unit', 'dpc', 'belt', 'cage', 'proof']) for (const r of O.all(u)) O.remove(r.id); C.clientHouse(tc, { ...p, ops: [], belt: true, roof: null }); tc.wallView.dirty = true; O.update(tc.budget.rec.id, { money: 400000 }); for (let i = 0; i < 3; i++) tc.simulate(1 / 30); };
    let held = 0, most = 0; const shots = [], sync = []; const tools = new Map(), pts = [], play = tc.sfx.play.bind(tc.sfx), snd = {}; let stage = null; tc.sfx.play = (n, q) => { const k = `${stage}:${n}`; snd[k] = (snd[k] || 0) + 1; if (n === 'staple') { shots.push(q.at.clone()); seen(); } return play(n, q); };
    // the staples to be seen: those of the job (shown one by one) and those drawn with the roof
    const M4 = new THREE.Matrix4(), list = () => { const L = []; tc.scene.traverse((q) => { if (q.name !== 'staples') return; for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, M4); if (Math.abs(M4.determinant()) > 1e-18) L.push(new THREE.Vector3().setFromMatrixPosition(M4)); } }); return L; };
    // (at a shot, before its staple is in: every staple there is has been shot before, within 5 mm)
    const rolls = new Map(), seen = () => { tc.scene.traverse((q) => { if (q.name === 'memb-roll' && q.visible) rolls.set(q.id, q.userData); }); const L = list(), bad = L.filter((p) => !shots.slice(0, -1).some((q) => q.distanceTo(p) < 5 * MM)).length; sync.push([L.length, bad]); };
    const set = HT.set.bind(HT); HT.set = (w, at, n, up, a) => { if (w === 'stapler' && stage === 'frame') stage = 'memb'; const k = `${stage}:${w}`; tools.set(k, (tools.get(k) || 0) + 1); if (w === 'stapler' && a > 0.99) { pts.push(at.clone()); held++; } if (w === 'stapler' && a < 0.01) held = 0; most = Math.max(most, held); set(w, at, n, up, a); };
    // how far the nose is from the membrane, from the nearest rafter's middle
    const off = (list) => { const r = O.all('proof')[0]; let up = 0, side = 0; for (const q of list) { let b = null; r.wings.forEach((w) => { const f = PT.wingShape(r, w); for (const Q of PT.planes(r, w, f)) { const F = PT.frameOf(f, Q), o0 = F.pt(0, 0), x = q.clone().sub(o0).dot(F.pt(1, 0).sub(o0)), t = q.clone().sub(o0).dot(F.et), h = q.clone().sub(o0).dot(F.n); if (t < 0 || t > Q.L || x < Q.xa(t) - 0.01 || x > Q.xb(t) + 0.01) continue; const G = PT.rafterGrid(w, Q), d = Math.min(...[...Array(G.n + 1).keys()].map((k) => Math.abs(G.x0 + k * G.step - x))); if (!b || Math.abs(h) < Math.abs(b[0])) b = [h, d]; } }); if (!b) { up = 1e9; continue; } up = Math.max(up, Math.abs(b[0]) / MM); side = Math.max(side, b[1] / MM); } return [Math.round(up), Math.round(side)]; };
    const staples = () => list().length;
    // the crew
    house(); const watch = setInterval(() => {}, 1e9); const live = tc.crews.live.bind(tc.crews); tc.crews.live = (f, q) => { if (q?.done) stage = Object.keys(q.done).at(-1); return live(f, q); };
    const r = await window.crewRun('roof', 1, null, () => { const d = O.all('proof')[0]?.done; if (d?.memb === true && !out.left) out.left = staples(); if (!out.planRows) { const q = O.all('proof')[0]; if (q) out.planRows = q.wings.reduce((s, w) => s + PT.planes(q, w, PT.wingShape(q, w)).reduce((a, P) => a + PT.membRows(P).length, 0), 0); } return d?.battens === true; }); clearInterval(watch); tc.crews.live = live; const sum = () => { const L = shots.slice(), tw = L.filter((p, i) => L.some((q, k) => k > i && q.distanceTo(p) < 50 * MM)).length; let hop = 0; for (let i = 1; i < L.length; i++) { const d = L[i].distanceTo(L[i - 1]) / MM; if (d < 1300) hop = Math.max(hop, d); } const o1 = { shots: L.length, twice: tw, off: off(L), hop: Math.round(hop), early: sync.reduce((s, q) => s + q[1], 0), max: Math.max(...sync.map((q) => q[0])) }; shots.length = sync.length = pts.length = 0; o1.rolls = [...rolls.values()].map((q) => [+q.time.toFixed(2), Math.round(q.lead), +q.R.toFixed(1), Math.round(q.len), Math.round(q.lift)]); rolls.clear(); return o1; };
    // (every rafter of every row, counted from the plan of the roof: rows of 1350, a last one only if more than the lap is left)
    { const q = O.all('proof')[0]; let n = 0, tops = 0; q.wings.forEach((w, wi) => { const f = PT.wingShape(q, w); for (const P of PT.planes(q, w, f)) for (let t0 = 0; t0 === 0 || t0 < P.L - 150 * MM - 1e-6; t0 += 1350 * MM) { const k = PT.stapleSpots(q, wi, f, P, [-1e6, 1e6, t0, Math.min(P.L, t0 + 1500 * MM)]).length; n += k; if (t0 + 1350 * MM >= P.L - 150 * MM - 1e-6) tops += k; } }); out.plan = [n, tops]; }
    out.rows = [100, 140, 160, 200].map((q) => PT.membRows({ L: (2700 + q) * MM }).length);
    out.crew = { no: r.no?.why, done: Object.keys(O.all('proof')[0]?.done || {}).join(), ...sum() };
    // by the finger: the first roll on the first plane, as the player's tool lays it
    if (tc.crews.rec) O.remove(tc.crews.rec.id); for (let i = 0; i < 200 && tc.physJob; i++) tc.simulate(0.5);
    const f = O.all('proof')[0], T = tc.wallTool.proof, D = { ...f.done }; for (const k of ['memb', 'battens', 'cover', 'trim', 'gutter']) delete D[k]; O.update(f.id, { done: D }); stage = 'hand';
    const w = f.wings[0], F = PT.wingShape(O.get(f.id), w), Q = PT.planes(O.get(f.id), w, F)[0]; T.id = f.id; try { T.rec; } catch { /* its own */ }
    const d = { wi: 0, f: F, P: Q, key: Q.key }, sp = [Q.xa(0), Q.xb(0), Q.key, 0, PT.MEMB.roll * MM], self = Object.create(T); Object.defineProperty(self, 'rec', { get: () => O.get(f.id) }); Object.defineProperty(self, 'stage', { get: () => 'memb' }); let saved = false; most = 0;
    
    { self._fitSpan(d, sp, 'memb', () => { saved = true; }); for (let i = 0; i < 900 && !saved; i++) tc.simulate(1 / 30); } out.hand = { saved, ...sum(), want: PT.stapleSpots(O.get(f.id), 0, F, Q, [Q.xa(0), Q.xb(0), 0, PT.MEMB.roll * MM]).length, held: most };
    out.model = !!HT.tools.stapler.lever.children.length && !!HT.tools.stapler.g.getObjectByName('body'); { const b = new THREE.Box3(), g = HT.tools.stapler.g; HT.set('stapler', new THREE.Vector3(), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), 0); g.updateMatrixWorld(true); b.setFromObject(g); out.size = [b.min, b.max].map((v) => v.toArray().map((q) => Math.round(q / MM))); const L = HT.tools.stapler.lever, tip = () => { L.updateWorldMatrix(true, true); let far = 0, z = 0; const v = new THREE.Vector3(), pin = new THREE.Vector3().setFromMatrixPosition(L.matrixWorld); L.traverse((q) => { const g = q.geometry?.attributes.position; if (g) for (let i = 0; i < g.count; i++) { v.fromBufferAttribute(g, i).applyMatrix4(q.matrixWorld); const d = v.distanceTo(pin); if (d > far) { far = d; z = v.z; } } }); return Math.round(z / MM); }; const z0 = tip(); HT.set('stapler', new THREE.Vector3(), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), 1); g.updateMatrixWorld(true); out.press = [z0, tip()]; HT.hide(); }
    // the print on the membrane read from outside on every plane: u grows to the right of one standing before it, v up
    { const r = O.all('proof')[0]; O.update(r.id, { done: { plate: true, joists: true, ridge: true, frame: true, memb: true } }); tc.wallView.proofDirty = true; for (let i = 0; i < 3; i++) tc.simulate(1 / 30); out.print = []; tc.scene.updateMatrixWorld(true);
      tc.scene.traverse((q) => { if (!q.isMesh || q.isInstancedMesh || q.material?.map == null || q.material !== PT.membMat?.()) return; const g = q.geometry, p = g.attributes.position, uv = g.attributes.uv, I = g.index, v = (i) => new THREE.Vector3().fromBufferAttribute(p, i), i = I ? [0, 1, 2].map((k) => I.getX(k)) : [0, 1, 2], [a, b, c] = i.map(v), e1 = b.sub(a), e2 = c.sub(a), n = e1.clone().cross(e2), s = (uv.getX(i[1]) - uv.getX(i[0])) * (uv.getY(i[2]) - uv.getY(i[0])) - (uv.getX(i[2]) - uv.getX(i[0])) * (uv.getY(i[1]) - uv.getY(i[0])); out.print.push(Math.sign(s) * Math.sign(n.y)); }); }
    // the rolls (444): each one's lower edge on the one under it; the covering's edge closed by the drip edge — no batten, no membrane seen between it
    // and the gutter, looked at level and from a little above, on a gable roof and a hip one
    { const RC = new THREE.Raycaster(), one = (r) => { const W = []; tc.wallView.group.traverse((q) => { if (q.isMesh && !q.userData.glass) W.push(q); }); return W; }; out.lap = []; out.eave = [];
      out.over = []; const pit0 = O.all('proof')[0].pitch; for (const [style, pitch] of [['gable', 30], ['hip', 30], ['gable', 10], ['gable', 20], ['hip', 20], ['gable', 45]]) {
        const id = O.all('proof')[0].id, set = (done) => { O.update(id, { style, pitch, wings: O.get(id).wings.map((w) => ({ ...w, style, ...(w.pitch != null ? { pitch } : {}) })), done }); tc.wallView.proofDirty = true; for (let i = 0; i < 3; i++) tc.simulate(1 / 30); tc.scene.updateMatrixWorld(true); }, base = { plate: true, joists: true, ridge: true, hips: true, frame: true, memb: true };
        const PS = () => { const r = O.get(id); return r.wings.flatMap((w, wi) => { const f = PT.wingShape(r, w); return PT.planes(r, w, f).map((P) => [f, P, PT.frameOf(f, P)]); }); }, all = () => { const L = []; tc.scene.traverse((q) => { if (q.isMesh && q.visible) L.push(q); }); return L; };
        set(base); let n = 0, bad = 0; const mb = all().filter((q) => q.material === PT.membMat()); for (const [, P, F] of PS()) PT.membRows(P).slice(1).forEach(([t0, t1]) => { if (t1 - t0 < 160 * MM) return; for (const k of [0.4, 0.6]) { const x = P.xa(t0) + (P.xb(t0) - P.xa(t0)) * k; RC.set(F.pt(x, t0 + 75 * MM, 30 * MM), F.n.clone().negate()); RC.near = 0; RC.far = 0.05; const h = RC.intersectObjects(mb, false); n++; if (h.length < 2 || h[0].uv.y > 0.11 || h[1].uv.y < 0.85 || h[1].distance - h[0].distance > 1.2 * MM) bad++; } }); out.lap.push([n, bad]);
        set({ ...base, battens: true, cover: true, trim: true, gutter: true }); let m = 0; const seen = {}, L = all(); for (const [, P, F] of PS()) { const out1 = F.et.clone().setY(0).normalize().negate(); for (const k of [0.03, 0.31, 0.52, 0.74, 0.97]) for (const y of [24, 34, 44, 54, 62]) for (const dn of [0, 0.15]) { const x = P.xa(0) + (P.xb(0) - P.xa(0)) * k, at = F.pt(x, 0).add(new THREE.Vector3(0, y * MM, 0)).addScaledVector(out1, 40 * MM), dir = out1.clone().negate().add(new THREE.Vector3(0, -dn, 0)).normalize(); RC.set(at.clone().addScaledVector(dir, -100 * MM), dir); RC.far = 1; const h = RC.intersectObjects(L, false)[0], nm = h ? h.object.name || (h.object.material === PT.membMat() ? 'membrane' : h.object.isInstancedMesh ? 'beams' : 'sheet') : 'nothing'; m++; const wood = h?.object.material?.map && h.object.isInstancedMesh ? 'WOOD' : nm; seen[wood] = (seen[wood] || 0) + 1; if (wood !== 'drip-edge') (out.not ||= []).push([style, P.key, k, y, dn, wood, Math.round(h?.distance / MM), h ? Math.round(h.point.clone().sub(F.pt(x, 0)).dot(out1) / MM) : 0, h ? Math.round((h.point.y - F.pt(x, 0).y) / MM) : 0, h?.object.count]); } } if (pitch <= 30) out.eave.push([m, seen]); { const [f, P, F] = PS()[0], o1 = F.et.clone().setY(0).normalize().negate(), O0 = F.pt(0, 0), v = new THREE.Vector3(), reach = (q) => { let b = -1e9; const g = q.geometry.attributes.position; for (let i = 0; i < g.count; i++) b = Math.max(b, v.fromBufferAttribute(g, i).sub(O0).dot(o1) / MM); return b; }; const D = L.filter((q) => q.name === 'drip-edge').map(reach), C = L.filter((q) => q.userData.sheet).map(reach), al = f.al * 180 / Math.PI, cov = Math.max(...C); out.over.push([Math.round(al), Math.round(cov - Math.max(...D) + 8), Math.round(77 * Math.sin(f.al) + 50 - cov)]); }
      } }
    // (a roll on a hip plane; the rows drawn; when the drip edge comes; the edge of the covering, the drip edge and the gutter at each pitch)
    { const { membRoll } = await import('/src/tools/membRoll.js'), id = O.all('proof')[0].id, B0 = { plate: true, joists: true, ridge: true, hips: true, frame: true };
      const set = (q) => { O.update(id, q); tc.wallView.proofDirty = true; for (let i = 0; i < 3; i++) tc.simulate(1 / 30); tc.scene.updateMatrixWorld(true); }, named = (n) => { const L = []; tc.scene.traverse((q) => { if (q.name === n && q.visible) L.push(q); }); return L; };
      out.hipRoll = []; { const r = O.get(id), w = r.wings[0], f = PT.wingShape(r, w); for (const P of PT.planes(r, w, f).slice(0, 4)) { const xs = [P.xa(0), P.xa(P.L), P.xb(0), P.xb(P.L)], [t0, t1] = PT.membRows(P)[0], R = membRoll(tc, { roof: r, wi: 0, f, P, span: [Math.min(...xs), Math.max(...xs), t0, t1] }); for (let u = 0; u <= 1; u += 0.02) R.step[1](u); const g = R.parts.find((q) => q.name === 'memb-roll'); let print = 0; g.traverse((q) => { if (q.material === PT.membMat()) print++; }); out.hipRoll.push([...g.userData.wide, g.userData.full, print].map((q) => Math.round(q))); } tc.handTools.hide(); }
      const one = O.get(id).wings.map((w) => ({ ...w, style: 'gable' })); out.drip = []; for (const d of [{ memb: true, battens: [[0, -1e6, 0]] }, { memb: true, battens: true }, { memb: true, battens: true, cover: [[0, -1e6, 0]] }, { memb: true, battens: true, cover: true, trim: true, gutter: true }]) { set({ style: 'gable', wings: one, done: { ...B0, ...d } }); out.drip.push(named('drip-edge').length); }
      out.drawn = []; set({ done: { ...B0, memb: true } }); { const r = O.get(id); let want = 0; for (const w of r.wings) { const f = PT.wingShape(r, w); for (const P of PT.planes(r, w, f)) want += PT.membRows(P).length; } let n = 0; tc.scene.traverse((q) => { if (q.isMesh && q.visible && q.material === PT.membMat()) n++; }); out.drawn.push([n, want]); }
    }
    // every sound of the game is heard: its own file read (443: four recordings cut wrong were silence, and no test knew), the staple's takes all different
    { const LB = (await import('/src/audio/sounds.js')).SOUNDS, AC = new OfflineAudioContext(1, 44100, 44100); out.quiet = []; out.st = []; const all = Object.entries(LB).flatMap(([k, q]) => q.f.map((f) => [k, f])); await Promise.all(all.map(async ([k, f]) => { const b = await AC.decodeAudioData(await (await fetch(`/assets/sounds/${f}.mp3`)).arrayBuffer()), d = b.getChannelData(0); let pk = 0, on = -1; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; if (on < 0 && v > 0.032) on = i / 44.1; } if (pk < 0.03) out.quiet.push(f); if (k === 'staple') out.st.push([+pk.toFixed(3), Math.round(on)]); })); }
    out.tools = Object.fromEntries(tools); out.snd = snd; return out; });
  console.log('   stapled', JSON.stringify(o)); const T = o.tools, S = o.snd;
  check('membrane: the crew staples it — every rafter of every row once, 650 mm from one to the next at most; the staple gun, never a hammer', o.crew.shots === o.plan[0] && !o.crew.twice && o.crew.hop <= 650 && T['memb:stapler'] > 50 && !T['memb:hammer'] && S['memb:staple'] === o.plan[0] && !S['memb:hammer_nail'], JSON.stringify([o.plan, o.crew, T]));
  check('membrane: by the player\'s finger too', o.hand.saved && o.hand.shots === o.hand.want && o.hand.want >= 5 && !o.hand.twice && o.hand.hop <= 650 && !T['hand:hammer'] && !S['hand:hammer_nail'], JSON.stringify(o.hand));
  check('membrane: a staple is there after its shot, never before; the next roll covers it — the whole of it laid, the top row alone is seen', !o.crew.early && !o.hand.early && o.hand.max === o.hand.want - 1 && o.left === o.plan[1], JSON.stringify([o.crew, o.hand, o.left, o.plan]));
  check('membrane: the nose on the membrane (≤ 3 mm over the roof\'s plane, the rolls 1–1,8) over a rafter\'s middle (≤ 5 mm); the lever held home a frame at 30 a second', [o.crew.off, o.hand.off].every(([u, s]) => u <= 3 && s <= 5) && o.hand.held >= 1, JSON.stringify([o.crew.off, o.hand.off, o.hand.held]));
  const RL = [...o.crew.rolls, ...o.hand.rolls];
  check('membrane: rolled out by a roll running before the staple gun — 1–3 s a strip, never stapled before the roll has passed (≥ 90 mm), as much thinner as the strip took off it (0,5 mm a turn, ± 5 %), carried off at the end (≥ 150 mm up)', RL.every(([s, l, R, len, up]) => s >= 1 && s <= 3 && l >= 90 && Math.abs(Math.PI * (6400 - R * R) / 0.5 / len - 1) < 0.05 && up >= 150) && o.crew.rolls.length === o.planRows && o.hand.rolls.length === 1, JSON.stringify([RL, o.planRows]));
  check('membrane: the roll as wide all the way along a hip (± 1 %), the print inside it — outside its plain back; short of another wing\'s roof', o.hipRoll.every(([a, b, full, print]) => Math.abs(a / full - 1) < 0.01 && Math.abs(b / full - 1) < 0.01 && !print) && o.hipRoll.length >= 2, JSON.stringify(o.hipRoll));
  check('membrane: the rows by one count for the player, the crew and the roof drawn — a rest of the lap or less is no row', o.rows.join() === '2,2,3,3' && o.drawn.every(([a, b]) => a === b), JSON.stringify([o.rows, o.drawn]));
  check('roof: the drip edge is there with the battens done, before the first sheet; not before; one alone with the trims on', o.drip.join() === '0,1,1,1', JSON.stringify(o.drip));
  check('roof: the covering goes 20 mm and more past the drip edge, not past the gutter\'s middle — at 10 to 45°', o.over.length >= 5 && o.over.every(([, g, ax]) => g >= 20 && ax >= 0), JSON.stringify(o.over));
  check('membrane: every roll lies over the one under it in the lap (the water runs off), 0,8 mm over it — a gable roof, a hip one', o.lap.every(([n, b]) => n >= 4 && !b), JSON.stringify(o.lap));
  check('roof: between the covering and the gutter — the drip edge (and the covering\'s own edge), no batten, no membrane; at 10, 20 and 30° too', o.eave.length >= 4 && o.eave.every(([n, q]) => q['drip-edge'] >= n * 0.4 && !q.WOOD && !q.membrane && !q.nothing), JSON.stringify(o.eave));
  check('sounds: none of the game\'s files is silence; the staple gun\'s four shots — peak ≥ 0,4, begun within 40 ms, no two alike', !o.quiet.length && o.st.length === 4 && o.st.every(([p, a]) => p >= 0.4 && a >= 0 && a <= 40) && new Set(o.st.map((q) => q[0])).size === 4, JSON.stringify([o.quiet, o.st]));
  check('membrane: the battens over it are nailed with a hammer as before', T['battens:hammer'] > 20 && !T['battens:stapler'], JSON.stringify(T));
  check('membrane: the staple gun\'s model has come, 170–190 mm long, its lever pressed home 38–60 mm', o.model && o.size[1][1] - o.size[0][1] >= 165 && o.size[1][1] - o.size[0][1] <= 195 && o.press[0] - o.press[1] >= 38 && o.press[0] - o.press[1] <= 60 && o.press[1] > 50, JSON.stringify([o.size, o.press]));
  check('membrane: the maker\'s print is not mirrored on any plane of the roof', o.print.length >= 2 && o.print.every((q) => q === 1), JSON.stringify(o.print));
  check('membrane: no console errors', !B.errors.length, B.errors.slice(0, 3).join(' | ')); await B.browser.close();
}
if (want("2ct")) {
  const E = await crewOpen('en-US'); await crewSite(E, 'a3', true);
  const en = await E.page.evaluate(async () => { const tc = window.__tc, l = tc.levels, left = [], seen = [], scan = (n, el) => { const t = el ? el.outerHTML : ''; seen.push([n, (el?.textContent || '').length]); const m = t.match(/[А-Яа-яЁё][^<"]*/); if (m) left.push([n, m[0].slice(0, 60)]); }; const CR = await import('/src/core/crews.js'), P = await import('/src/core/projects.js'), out = {};
    l.projects(); scan('projects', document.querySelector('.lv-screen')); document.querySelector('.lv-screen .icon').click(); l.refresh(true); l.show(true); scan('panel', document.getElementById('task-panel')); out.btn = document.querySelector('[data-crew]')?.dataset.crew; const q0 = tc.crews.quote; tc.crews.quote = function (k) { const q = q0.call(this, k) || { usd: [100, 200], left: 1 }; return { ...q, why: undefined }; }; for (const k of Object.keys(CR.CREWS)) { l.hireSheet(k); scan('hire ' + k, document.querySelector('.lv-screen')); document.querySelector('.lv-screen .icon').click(); } tc.crews.quote = q0;
    const r = await window.crewRun('mason', 1, null, () => (tc.crews.now || '').includes('course 2')); scan('bar', document.getElementById('crew-bar')); out.said = r.log; tc.crews.dismiss(); if (tc.physJob) tc.physJob.finish();
    const m0 = tc.budget.money, mt = tc.machineTool; mt.enter('excavator'); scan('rent', document.querySelector('.lv-buy')); out.idle = mt.state; document.querySelector('.lv-buy .lv-main').click(); out.rent = m0 - tc.budget.money; out.again = tc.crews.rent('excavator', () => {}); tc.clock += 700; out.over = tc.crews.rent('excavator', () => {}); document.querySelector('.lv-buy')?.remove();
    out.pics = []; for (const k of Object.keys(CR.CREWS)) for (const t of [0, 1]) if (t || CR.CREWS[k].rate[0]) { const f = await fetch(CR.pic(k, t)); if (!f.ok) out.pics.push(k + t); }
    out.bad = []; const CH = await import('/src/core/clientHouse.js'); for (const p of P.PROJECTS.flat()) { const c = CH.courses(p); for (const b of c) if (b.b - b.a < 149.9 || b.b - b.a > 600.1) { out.bad.push(p.key + ' ' + Math.round(b.b - b.a)); break; } for (const f of CH.floorsOf(p)) for (const o of f.ops) for (const u of f.ops) if (o !== u && o.side === u.side && Math.abs(o.at - u.at) * 1000 < (o.w + u.w) / 2 + 650) out.bad.push(p.key + ' piers'); } // (the owner, 2026-12-22: «чем дом больше, тем больше с него заработок»: one storey 27 → 45 thousand, two 32 → 55–60, a villa 37 → 80–100; the good crew 50–70 % dearer; storeys, roofs, plans of all kinds)
    const LV = await import('/src/core/levels.js'); out.eco = []; for (let n = 1; n <= P.PROJECTS.length; n++) for (const p of P.projectsOf(n)) { const d = LV.orderOf(n), all = d.lot + P.materials(p), s = LV.saleOf(d, p), w = CR.wagesOf(p), w0 = CR.wagesOf(p, 0); const x = s / (all + w), [lo, hi] = p.villa ? [1.98, 2.02] : p.secs ? [1.78, 1.82] : [[1.48, 1.52], [1.58, 1.62], [1.78, 1.82]][p.storeys - 1]; if (!(x >= lo && x <= hi)) out.eco.push([p.key, 'sale', +x.toFixed(2)]); (out.gain ||= []).push([p.key, p.storeys, !!p.villa, Math.round(s - all - w)]);
      // (426: with its facade — the owner's first numbers; the facade always worth doing: more left than it cost)
      { const f = P.facadeOf(p).mat + CR.facadeWage(p), s2 = LV.saleOf(d, p, true), x2 = s2 / (all + w + f), want = p.villa ? 2.4 : p.secs ? 2.05 : [1.67, 1.8, 2.05][p.storeys - 1]; if (Math.abs(x2 - want) > 0.02 || s2 - s < f * 2) out.eco.push([p.key, 'facade', +x2.toFixed(2), Math.round(s2 - s), Math.round(f)]); }
      if (!(w / w0 >= 1.5 && w / w0 <= 1.7)) out.eco.push([p.key, 'crew', +(w / w0).toFixed(2)]); }
    for (const [k, c] of Object.entries(CR.CREWS)) if (!(c.rate[1] / c.rate[0] >= 1.5 && c.rate[1] / c.rate[0] <= 1.7)) out.eco.push([k, c.rate]);
    { const A = P.PROJECTS.flat(); { const G = (f) => out.gain.filter(f).map((g) => g[3]), a = G((g) => g[1] === 1), b = G((g) => g[1] === 2 && !g[2] && g[0] !== 'r1'), c = G((g) => g[2]), e = G((g) => g[1] === 3); if (!(Math.max(...a) < Math.min(...b) && Math.max(...b) < Math.min(...c) && Math.max(...b) < Math.min(...e))) out.eco.push(['gain', out.gain]); } out.kinds = [new Set(A.map((p) => p.roof.style)).size, new Set(A.map((p) => p.storeys)).size, new Set(A.map((p) => JSON.stringify([p.a, p.b, p.inner, p.notch, p.ops]))).size, new Set(A).size]; }
    return { left, empty: seen.filter((q) => !q[1]).map((q) => q[0]), n: seen.length, ...out }; });
  check('projects: the bigger and finer the house, the more it brings (a bare shell ×1.5, 1.6, 1.8, a villa ×2; with its facade ×1.67, 1.8, 2.05, 2.4), the good crews 50–70 % dearer; four kinds of roof, one to three storeys, no two plans alike', !en.eco.length && en.kinds[0] === 4 && en.kinds[1] === 3 && en.kinds[2] === en.kinds[3], JSON.stringify([en.eco, en.kinds]));
  check('crews in English: the projects, the crews, the bar, the hire of a machine — no Russian left; the pictures there; every project\'s masonry whole', !en.left.length && !en.empty.length && en.n >= 9 && en.btn === 'mason' && !en.pics.length && !en.bad.length && !en.said.some((s) => /[А-Яа-я]/.test(s)), JSON.stringify(en));
  check('a machine by the shift: asked first, paid once, again when the shift is over', en.idle === 'idle' && en.rent === 190 && en.again === false && en.over === true, JSON.stringify([en.idle, en.rent, en.again, en.over]));
  check('crews in English: no console errors', !E.errors.length, E.errors.slice(0, 3).join(' | ')); await E.browser.close();
}
// ---- 2aac. The aerated-block masonry's look (the owner, 2026-12-22, a reference film: «каждый блок совсем немного отличается, и эти реалистичные
// мазки клея»): the blocks' shades spread, no two groups; the glue only where there is a joint — not on a free top, a free end, the
// blocks on a pallet; drawn: glue on the wall's face, none on a lone block ----
if (want("2aac")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), A = await import('/src/world/aacLook.js'), out = {}, K = 1 / 10.4651 / 1000, raw = window._render0 || tc.renderer.render; tc.renderer.render = () => {};   // (the scene itself not drawn: only the block looked at)
    const b = await (await fetch('tests/fixtures/owner-slab.json.gz')).blob(); await tc.importProject(new File([b], 'owner-slab.json.gz')); for (let k = 0; k < 4; k++) tc.simulate(0.05);
    const V = tc.wallView, us = tc.objects.all('unit').filter((u) => u.kind === 'block'), n = V.blocks.count, c = new THREE.Color(), L = [];
    for (let i = 0; i < n; i++) { V.blocks.getColorAt(i, c); L.push(c.g); } L.sort((x, y) => x - y); out.tone = { lo: +L[0].toFixed(3), hi: +L[n - 1].toFixed(3), sd: +Math.sqrt(L.reduce((q, v) => q + (v / (L.reduce((x, y) => x + y) / n) - 1) ** 2, 0) / n).toFixed(3), hole: +Math.max(...L.slice(Math.floor(n * 0.05) + 1, Math.floor(n * 0.95)).map((v, i, m) => (i ? v - m[i - 1] : 0))).toFixed(3), kinds: new Set(L.map((v) => v.toFixed(3))).size };
    const G = V.blocks.geometry.attributes.aGlue.array, own = V.owner.blocks, bad = []; const t0 = performance.now(); A.glueOf(us); out.ms = +(performance.now() - t0).toFixed(1); out.n = n;
    // (a wall's courses: two under, one across them; what is worked out is what the picture has)
    { const w = [[0, 0, 600], [0, 603, 1203], [1, 300, 900]].map(([row, s0, s1]) => ({ type: 'unit', kind: 'block', wall: 7, row, s0, s1 })), g = A.glueOf(w); out.wall = w.map((u) => g.get(u).map((v) => +v.toFixed(2))); }
    { const g = A.glueOf(tc.objects.all('unit')); own.forEach((id, i) => { const u = id && tc.objects.get(id), q = u && g.get(u); if (q && q.some((v, k) => Math.abs(v - G[i * 4 + k]) > 1e-4)) bad.push(id); }); out.bad = bad.length; out.jointed = [...g.values()].filter((q) => q[0] || q[1] || q[3] > 1).length; }
    // three blocks laid by hand: two side by side, one across them; and a lone one
    for (const u of tc.objects.all().filter((q) => ['unit', 'wall', 'bed', 'belt', 'opening'].includes(q.type))) tc.objects.remove(u.id);
    const s = [600 * K, 250 * K, 300 * K], y = tc.terrain.heightAt(0, 0) + 125 * K, put = (x, yy, q = [0, 0, 0, 1]) => tc.objects.add({ type: 'unit', free: true, kind: 'block', p: [x * K, y + yy * K, 0], s, q, row: 0, i: 0 });
    const a = put(0, 0), d = put(603, 0, [0, 1, 0, 0]), e = put(300, 253), f = put(3000, 0), g = A.glueOf(tc.objects.all('unit')), at = (r) => (g.get(tc.objects.get(r.id ?? r)) || []).map((v) => +v.toFixed(2));
    out.free = [a, d, e, f].map(at);
    // drawn: the share of dark grey on the wall's face, on a block alone
    { const R = tc.renderer, sc = new THREE.Scene(), rt = new THREE.WebGLRenderTarget(600, 250), px = new Uint8Array(600 * 250 * 4); sc.add(new THREE.AmbientLight(0xffffff, 3));
      const geo = V.blocks.geometry.clone(), one = (gl, bk = 0, dx = 0) => { const m = new THREE.InstancedMesh(geo, V.blocks.material, 1); geo.attributes.aGlue.array.set(gl, 0); geo.attributes.aGlue.needsUpdate = true; A.homeOf(new THREE.Vector3(0.3 + bk * 603 * K, 0.2 + (bk % 4) * 253 * K, 0), new THREE.Quaternion(), 0.3, geo.attributes.aHome.array, 0); geo.attributes.aHome.needsUpdate = true; m.setMatrixAt(0, new THREE.Matrix4().makeScale(...s).setPosition(0.3 + bk * 603 * K + dx, 0.2 + (bk % 4) * 253 * K, 0)); m.setColorAt(0, new THREE.Color(0.85, 0.85, 0.85)); m.frustumCulled = false; sc.add(m);
        const cam = new THREE.OrthographicCamera(-s[0] / 2, s[0] / 2, s[1] / 2, -s[1] / 2, 0.001, 2); cam.position.set(0.3 + bk * 603 * K + dx, 0.2 + (bk % 4) * 253 * K, 1); const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(rt); raw.call(R, sc, cam); R.readRenderTargetPixels(rt, 0, 0, 600, 250, px); R.setRenderTarget(null); R.toneMapping = tm; sc.remove(m); let k = 0, sum = 0; for (let i = 0; i < 150000; i++) sum += px[i * 4]; const mean = sum / 150000; for (let i = 0; i < 150000; i++) if (px[i * 4] < mean * 0.62) k++; return +(k / 1500).toFixed(1); };
      const many = (gl) => { let q = 0; for (let k = 0; k < 16; k++) q += one(gl, k) / 16; return +q.toFixed(1); }; out.glue = many([3, 1, 1.5, 2.5]); out.none = many([0, 0, 0, 0]);
      // (the block carried off, fallen: its smears and pores with it — the same picture)
      one([3, 1, 1.5, 2.5], 2); const p0 = px.slice(); one([3, 1, 1.5, 2.5], 2, 0.37); let df = 0; for (let i = 0; i < 150000; i++) df = Math.max(df, Math.abs(px[i * 4] - p0[i * 4])); out.carried = df;
      // (its top, a block having stood on it: dark while it is in the joint, not once it is torn off)
      { const cam = new THREE.OrthographicCamera(-s[0] / 2, s[0] / 2, s[2] / 2, -s[2] / 2, 0.001, 2), top = (dx) => { const m = new THREE.InstancedMesh(geo, V.blocks.material, 1); geo.attributes.aGlue.array.set([3, 1, 1.5, 2.5], 0); geo.attributes.aGlue.needsUpdate = true; A.homeOf(new THREE.Vector3(0.3, 0.2, 0), new THREE.Quaternion(), 0.3, geo.attributes.aHome.array, 0); geo.attributes.aHome.needsUpdate = true; m.setMatrixAt(0, new THREE.Matrix4().makeScale(...s).setPosition(0.3 + dx, 0.2, 0)); m.setColorAt(0, new THREE.Color(0.85, 0.85, 0.85)); m.frustumCulled = false; sc.add(m); cam.position.set(0.3 + dx, 1, 0); cam.rotation.set(-Math.PI / 2, 0, 0); R.setRenderTarget(rt); raw.call(R, sc, cam); R.readRenderTargetPixels(rt, 0, 0, 600, 250, px); R.setRenderTarget(null); sc.remove(m); let q = 0; for (let i = 0; i < 150000; i++) q += px[i * 4] / 150000; return Math.round(q); }; out.torn = [top(0), top(0.05)]; } }
    // (a block in the hand and the same one laid: one shade)
    { const b0 = V.blocks.count, u = { type: 'unit', kind: 'block', row: 0, i: 0, s, q: [0, 0, 0, 1] }, WT = await import('/src/tools/wallTool.js'), PH = await import('/src/world/physics.js'), P = new THREE.Vector3(2 * 0.4, y, 0.3); await PH.loadPhysics(); V.live = { ...u, p: P.toArray() }; V.dirty = true; V.update(); V.blocks.getColorAt(V.blocks.count - 1, c); const inHand = c.g;
      const J = new WT.LayJob(tc, null, { ...u, free: true, s0: 0, s1: 0, off: 0, bedT: 3 * K }, { p: P, q: new THREE.Quaternion(), s: new THREE.Vector3(...s), bedY: P.y - 126 * K, bedT: 3 * K }, null, [], null, null, true, false); for (let i = 0; i < 300 && J.busy; i++) J.update(1 / 30); if (J.busy) J.finish(); V.live = null; V.dirty = true; V.update();
      const id = Math.max(...tc.objects.all('unit').map((q) => q.id)), at = V.owner.blocks.indexOf(id); V.blocks.getColorAt(at, c); out.hand = [+inHand.toFixed(4), +c.g.toFixed(4)]; void b0; }
    // (a gable in one piece and a broken wall's pieces: the same look, their shaders built)
    { const { aacLook } = A, gl = tc.renderer.getContext(), P = await import('/src/world/walls.js'), ok = []; for (const defines of [{ STANDARD: '' }, { STANDARD: '', AAC_SHEET: 1 }]) { const m = aacLook(new THREE.MeshStandardMaterial({ map: P.aeratedTexture(false), defines })), q = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), m); tc.renderer.compile(q, tc.camera, tc.scene); const pr = tc.renderer.properties.get(m).currentProgram?.program; ok.push(!!pr && !!gl.getProgramParameter(pr, gl.LINK_STATUS)); } out.others = ok; }
    return out;
  });
  console.log('   aac', JSON.stringify(o));
  check('aerated blocks: every one its own shade, all the way from the darkest to the palest (no two groups)', o.tone.kinds > 30 && o.tone.sd > 0.04 && o.tone.sd < 0.11 && o.tone.hole < 0.02, JSON.stringify(o.tone));
  check('aerated blocks: the glue only at the joints there are (a free top, a free end — none); found in ≤ 15 ms', o.n > 300 && o.bad === 0 && o.jointed >= o.n * 0.98 && o.ms <= 15 && JSON.stringify(o.wall) === '[[2,0,2,2.5],[1,0,1.5,2],[0,1,0,0]]', JSON.stringify([o.n, o.bad, o.jointed, o.ms, o.wall]));
  check('aerated blocks laid by hand: the joints between them, whichever way each is turned; none on a lone one', JSON.stringify(o.free) === JSON.stringify([[2, 0, 2, 2.5], [2, 0, 2, 2.5], [0, 1, 0, 0], [0, 0, 0, 0]]), JSON.stringify(o.free));
  if (o.glue !== undefined) check('aerated blocks: glue drawn on a block in a wall (2–12 % of its face on the average), none on a lone one', o.glue >= 2 && o.glue <= 12 && o.none < 0.6, JSON.stringify([o.glue, o.none]));
  check('aerated blocks: a block carried or fallen keeps its smears and pores; its shade in the hand is its shade laid; the faces of a joint torn open are not black', o.carried <= 3 && o.hand[0] === o.hand[1] && o.torn[0] < 60 && o.torn[1] > 90, JSON.stringify([o.carried, o.hand, o.torn]));
  check('aerated blocks: a gable, the pieces of a broken wall — the same look, their shaders built', o.others.length === 2 && o.others.every(Boolean), JSON.stringify(o.others));
  check('aerated blocks: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2rw. a house sold unfinished (the owner, 2026-12-23): what is not done yet apart from what was done wrong ----
// (a page whose renderer draws only small scenes of its own: homeBake.js needs it, the game's frames do not)
const bakeDraw = (page) => page.evaluate(() => { const r = window.__tc.renderer; r.render = function (s, c) { if (s !== window.__tc.scene && s.children.length < 9) return window._draw0.call(this, s, c); }; });
const keepDraw = (page) => page.addInitScript(() => { const f = () => { const r = window.__tc?.renderer; if (r) window._draw0 = r.render; else setTimeout(f, 5); }; f(); });
if (want("2rw")) {
  const B = await crewOpen(), { page } = B; await keepDraw(page); await crewSite(B, 'a2', true); await bakeDraw(page);
  const o = await page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, C = tc.crews, CK = await import('/src/core/levelChecks.js'), LV = await import('/src/core/levels.js'), P = await import('/src/core/projects.js'), out = {}, p = P.projectOf(tc), sim = async (stop) => { let k = 0; while (C.rec && k < 20000 && !stop?.()) { tc.simulate(1 / 30); if (++k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } };
    const see = (n) => { const r = CK.check(tc, l.need, true); out[n] = { todo: r.todo.join(), bad: Object.keys(r.q).filter((k) => r.q[k] === false).join(), usd: LV.rawPriceOf(l.def, r, p).total }; };
    tc.objects.update(tc.budget.rec.id, { money: 90000 });
    for (const o of tc.objects.all('outline')) tc.objects.add({ type: 'cage', outlineId: o.id, bars: [], chairs: [], frogs: [], ties: [], tied: true }); l.st = null; l.refresh(true); see('good');   // (a sound slab: nothing wrong, the rest not built)
    tc.terrain.lN.fill(0); l.refresh(true); see('slab');   // (no bed at all under it)
    out.r = await window.crewRun('mason', 0, ['dpc'], () => tc.objects.all('unit').length > 40); see('rows'); await sim(); l.refresh(true); see('walls'); l.show(true); out.btn = document.querySelector('#task-panel [data-raw]')?.textContent; out.card = document.getElementById('task').textContent;
    document.querySelector('#task-panel [data-raw]').click(); out.walk = document.querySelector('.lv-walk b')?.textContent; document.querySelector('.lv-walk .lv-ghost').click();
    const s = document.querySelector('.lv-screen'); out.sheet = [s.querySelector('h2').textContent, s.querySelector('.lv-todo').textContent, s.querySelector('.lv-bad').textContent, s.querySelector('[data-a=sell]').textContent]; out.full = LV.priceOf(l.def, l.st, p, false).total;
    s.querySelector('[data-a=sell]').click(); await l._baking; const c = LV.career(); out.sold = c.sold[0]; out.n = c.n; out.done = document.querySelector('.lv-buy b')?.textContent; return out; });
  await B.go(() => { document.querySelector('.lv-buy [data-a=next]').click(); });
  const q = await page.evaluate(async () => { const W = await import('/src/world/street.js'), tc = window.__tc; await tc.backdrop.street?.load(); return { on: W.HOUSES.filter((h) => h[0] === 'home1').length, parts: tc.backdrop.street.group.children.filter((m) => m.name === 'street-home' || m.name === 'street-home-board').length }; });
  // (the ground gone from under the walls: a mistake too — walls on bare soil)
  console.log('   unfinished', JSON.stringify({ o, q }));
  check('unfinished: a sound slab — nothing wrong, the walls, the roof, the windows still to do', o.good.bad === '' && o.good.todo === 'walls,roof,open', JSON.stringify(o.good));
  check('unfinished: no bed under the slab, no damp course under the walls — mistakes, never «not done yet»; the walls three rows high — not done yet', o.slab.bad === 'compact' && o.slab.todo === 'walls,roof,open' && o.rows.todo === 'walls,roof,open' && o.rows.bad.split(',').sort().join() === 'compact,dpc' && o.walls.todo === 'roof,open' && o.walls.bad.split(',').sort().join() === 'compact,dpc', JSON.stringify([o.slab, o.rows, o.walls]));
  check('unfinished: offered in the panel, the buyer walks round, two lists apart; dearer the more is done, cheaper than finished; the mistakes take theirs off', /недостро/.test(o.btn || '') && !/Подушка|изоляц/.test(o.card) && /недострой/.test(o.walk || '') && /Крыша/.test(o.sheet[1]) && /Окна/.test(o.sheet[1]) && !/Котлован|Гидро|Подушка/.test(o.sheet[1]) && /Подушка/.test(o.sheet[2]) && /Гидроизоляция/.test(o.sheet[2]) && o.good.usd > o.slab.usd && o.walls.usd > o.rows.usd + 1000 && o.walls.usd < o.full, JSON.stringify([o.sheet, o.good.usd, o.slab.usd, o.rows.usd, o.walls.usd, o.full]));
  check('unfinished: sold, no stars, it stands on the street from the next plot on', o.sold.raw && o.sold.stars === 0 && !!o.sold.home && o.n === 2 && /Недострой/.test(o.done || '') && q.on === 1 && q.parts >= 2 && !B.errors.length, JSON.stringify([o.sold, q, B.errors.slice(0, 3)])); await B.browser.close();
}
if (want("2re")) {   // (the same screens in English)
  const B = await crewOpen('en'); await crewSite(B, 'a2', true); const o = await B.page.evaluate(async () => { const tc = window.__tc, l = tc.levels, H = await import('/src/world/homes.js'); tc.terrain.lN.fill(0); l.refresh(true); l.show(true); const b = document.querySelector('#task-panel [data-raw]'), out = [b?.textContent]; b.click(); out.push(document.querySelector('.lv-walk').textContent); document.querySelector('.lv-walk .lv-ghost').click(); out.push(document.querySelector('.lv-screen').textContent); void H; return out; });
  check('unfinished, in English: the button, the round, the sheet — not a word of Russian', /unfinished/i.test(o[0]) && /Not finished yet/.test(o[2]) && /Mistakes/.test(o[2]) && !o.some((t) => /[а-яё]/i.test(t)) && !B.errors.length, JSON.stringify(o)); await B.browser.close();
}
// ---- 2yd. the plot in the price (the owner, 2026-12-23): the materials + a good crew's work, × 1.5; built by hand the work is the player's ----
for (const LG of ['ru', 'en']) if (want("2yd")) {
  const B = await crewOpen(LG); await crewSite(B, 'a2', true); const o = await B.page.evaluate(async () => {
    const tc = window.__tc, l = tc.levels, O = tc.objects, m = 1 / 10.4651, g = 0.1, out = {}, F = await import('/src/world/fence2.js'), GA = await import('/src/world/garden.js'), PO = await import('/src/world/pool.js'), LV = await import('/src/core/levels.js'), P = await import('/src/core/projects.js'), p = P.projectOf(tc), V = (x, z) => ({ x: x * m, y: g, z: z * m });
    O.update(tc.budget.rec.id, { money: 90000 }); l.refresh(true); const Yv = await import('/src/core/yardValue.js'); out.none = [l.st.yard.mat, l.plan]; const raw0 = LV.rawPriceOf(l.def, l.st, p), box0 = LV.priceOf(l.def, l.st, p, false).total;
    // (put in through the journal: the till takes its money; the plot is worth the same materials)
    const put = (k, f) => { const was = tc.budget.money, y0 = l.st.yard, u = {}; let id; tc.journal.act('test', {}, tc.clock, () => { id = f(); }); l.st = null; l.refresh(true); const y = l.st.yard, q = y.items.find((e) => e.k === k); out[k] = { paid: was - tc.budget.money, mat: y.mat - y0.mat, work: y.work - y0.work, id }; void u; void q; };
    const X = 16.4 * m, Z = 12 * m; put('fence', () => O.add(F.fromV1({ type: 'fence', pts: [[-X, -Z], [X, -Z], [X, Z], [-X, Z], [-X, -Z]], H: 1800, kind: 'slat', col: 'graphite', g, done: { holes: 1, posts: 1, fill: 1 }, gates: [{ s: 19900, w: 4000, type: 'slide', hung: 1 }, { s: 15600, w: 1000, type: 'wicket', hung: 1 }] })).id);
    put('lawn', () => O.add({ type: 'lawn', v: 2, poly: [[-15 * m, 6 * m], [15 * m, 6 * m], [15 * m, 11 * m], [-15 * m, 11 * m]], g, u: [1, 0], how: 'turf', done: { soil: 1, grass: 1, water: 1 } }).id);
    put('plants', () => { O.add({ type: 'plant', kind: 'ball', x: 0, z: -9 * m, g, rot: 0, s: 1 }); return O.add({ type: 'plant', kind: 'tree', x: -11 * m, z: -7 * m, g, rot: 0, s: 1 }).id; });
    put('lights', () => O.add({ type: 'plant', kind: 'garden', x: -8 * m, z: -9 * m, g, rot: 0, s: 1 }).id);
    put('path', () => O.add(GA.pathFromV1({ type: 'path', pts: [[0, -Z], [0, -4.8 * m]], W: 1400, g, paver: 'brick', col: 'grey', done: { dig: 1, kerb: 1, geo: 1, grav: 1, sand: 1, pave: 1, joint: 1 } })).id);
    put('pool', () => { const r = O.add({ ...PO.newPool(tc, V(11, 2)).rec, L: 7000, W: 3500, water: 1400, base: { key: 'wpc:teak', w: 1500 }, deck: true, proof: Array(5).fill('2'.repeat(800)), tile: Array(5).fill('t'.repeat(110)), cope: Array(4).fill('1'.repeat(11)) }), f = PO.floorBelt(r, PO.floorTopY(r)), fl = O.add({ ...f, lv: f.lv.map(() => 250), fill: 1, set: true, stripped: true }); O.update(r.id, { floor: fl.id }); const w = PO.wallBelt(O.get(r.id)), wl = O.add({ ...w, lv: w.lv.map(() => 1550), fill: 1, set: true, stripped: true }); O.update(r.id, { wall: wl.id }); return r.id; });
    const y = l.st.yard; out.y = y; out.plan = l.plan; const rp = LV.rawPriceOf(l.def, l.st, p), bp = LV.priceOf(l.def, l.st, p, false); out.pay = [rp.Y, rp.house, bp.Y, bp.house]; out.fn = [1e6, 40000, 0].map((h) => Yv.yardPay(y, h, {})); out.bad = Yv.yardPay(y, 1e6, { coat: false, thin: false, hinge: false, geo: true }); out.raw = [raw0.total, LV.rawPriceOf(l.def, l.st, p).total]; out.box = [box0, LV.priceOf(l.def, l.st, p, false).total]; out.k = LV.RAW; out.house = raw0.house; const PR = P.materialParts(p), W = (await import('/src/core/crews.js')).wageOf(p); out.cost = PR.earth + PR.found + W.earth + W.found;
    l.show(true); out.row = document.querySelector('#task-panel [data-yard]')?.textContent; document.querySelector('#task-panel [data-raw]').click(); document.querySelector('.lv-walk .lv-ghost')?.click(); out.sheet = document.querySelector('.lv-screen').textContent; document.querySelector('.lv-screen [data-a=on]').click();
    // (taken away again: not paid for)
    tc.journal.act('test', {}, tc.clock, () => O.remove(out.fence.id)); l.st = null; l.refresh(true); out.gone = l.st.yard.items.some((q) => q.k === 'fence'); return out; });
  console.log('   the plot', LG, JSON.stringify(o)); const kinds = ['fence', 'pool', 'path', 'lawn', 'plants', 'lights'], sum = o.y.items.reduce((s, q) => s + 1.5 * (q.mat + q.work), 0), near = (a, b, d = 40) => Math.abs(a - b) <= d, [rY, rH, bY, bH] = o.pay;
  if (LG === 'ru') {
    check('the plot: nothing on it — nothing added; the materials as the till took them, a crew\'s work on top, × 1.5', o.none[0] === 0 && kinds.filter((k) => !['pool', 'path', 'lawn'].includes(k)).every((k) => Math.abs(o[k].paid - o[k].mat) <= 3) && kinds.every((k) => o[k].paid > 0 && o[k].work > 0) && o.pool.mat >= o.pool.paid * 0.98 && o.path.mat >= o.path.paid - 3 && o.lawn.mat > o.lawn.paid, JSON.stringify(kinds.map((k) => [k, o[k]])));
    check('the plot: in the price of a house and of an unfinished one, in the plan of the costs; taken away — not paid for', o.raw[1] - o.raw[0] === rY.usd && o.box[1] - o.box[0] === bY.usd && Math.abs(o.plan - o.none[1] - o.y.mat * 1.12) <= 100 && !o.gone, JSON.stringify([sum, o.raw, o.box, o.none, o.plan, o.gone]));
    // (the owner, 2026-12-23: a pool is not to cost what a house does; the plot is paid for, but it does not earn more than the house)
    const [big, mid, no] = o.fn, F = sum, L = 20000; check('the plot\'s pay: × 1.5 up to half the house, over it × 1.15 (the owner, 435); a mistake takes a quarter off its thing', near(big.usd, F) && F > L && near(mid.usd, L + (F - L) * 1.15 / 1.5) && near(no.usd, F * 1.15 / 1.5) && mid.usd > F / 1.5 && near(big.off - o.bad.off, -(o.bad.items.find((q) => q.k === 'pool').usd * 0.25 + o.bad.items.find((q) => q.k === 'fence').usd * 0.5)) && [[rY, rH], [bY, bH]].every(([y, h]) => near(y.limit, h / 2)), JSON.stringify([F, o.y.mat, o.fn.map((q) => q.usd), o.bad.off, o.pay]));
    const pool = 1.5 * (o.pool.mat + o.pool.work); check('the pool with its terrace: under half of the small finished house (it was $30,000 against $35,000)', pool < 0.5 * bH && pool > 8000, JSON.stringify([pool, bH, o.pool]));
    check('unfinished: the slab with its bed — its materials and a good crew\'s work × 1.5', o.k === 1.5 && Math.abs(o.house - 1.5 * o.cost) <= 10, JSON.stringify([o.house, o.cost]));
  }
  check(`the plot in the panel and on the buyer's sheet, ${LG}`, (LG === 'ru' ? /доплатит.*забор.*бассейн/ : /will add.*fence.*pool/).test(o.row) && (LG === 'ru' ? /Забор.*Бассейн.*Газон.*Светильники/s : /Fence.*Pool.*Lawn.*Lamps/s).test(o.sheet) && (LG === 'ru' || !/[а-яё]/i.test(o.row + o.sheet)) && !B.errors.length, JSON.stringify([o.row, o.sheet, B.errors.slice(0, 3)])); await B.browser.close();
}
// ---- 2sh. the sold houses stand on the street, with their plots (2sh — the lots 3, 4, what the years bring; 2sk — the lots 5, 6, the career over) ----
for (const [sec, LOTS] of [["2sh", [3, 4]], ["2sk", [5, 6]]]) if (want(sec)) {
  const B = await crewOpen(), { page } = B; await keepDraw(page); await B.go(() => { localStorage.setItem('tc-slot', 'l1'); setTimeout(() => location.reload(), 30); }); await bakeDraw(page);
  const o = await page.evaluate(async (LOTS) => {
    const tc = window.__tc, l = tc.levels, m = 1 / 10.4651, g = 0.1, O = tc.objects, F = await import('/src/world/fence2.js'), GA = await import('/src/world/garden.js'), D = await import('/src/world/homeBake.js'), ST = await import('/src/core/storage.js'), P = await import('/src/core/projects.js'), CH = await import('/src/core/clientHouse.js'), out = { homes: [] };
    document.querySelector('.lv-buy .lv-main').click(); l.projects(); document.querySelector('[data-p=a2]').click(); CH.clientHouse(tc, P.projectOf(tc)); tc.wallView.dirty = true; for (let i = 0; i < 30; i++) { tc.simulate(1 / 30); if (i % 5 === 0) await new Promise((r) => setTimeout(r, 10)); }
    const T0 = performance.now(), sold = [], put = async (n) => { const b = await D.bakeHome(tc, n); console.log('LV SH', n, Math.round((performance.now() - T0) / 100) / 10, JSON.stringify(b.info), JSON.stringify(b.yard?.info)); await ST.saveHome(n, b); out.homes.push({ n, tri: b.info.tri + (b.yard?.info?.tri || 0), from: b.info.from, kb: b.info.kb + (b.yard?.info?.kb || 0), ways: b.yard?.meta.ways, grow: b.yard?.grow.length, cuts: b.yard?.cuts, yard: !!b.yard }); sold.push({ n, price: 45000, profit: 1, stars: 2, bad: n === 1 ? ['fmesh', 'dpc', 'compact'] : [], home: { w: b.w, d: b.d, h: b.h, out: b.out, door: b.door, yard: b.yard?.meta } }); return b; };
    const plain = await put(1); for (const n of [2, 3, 4, 5, 6]) if (!LOTS.includes(n)) { await ST.saveHome(n, plain); sold.push({ ...sold[0], n, bad: [] }); }
    const X = 16.4 * m, Z = 12 * m; O.add(F.fromV1({ type: 'fence', pts: [[-X, -Z], [X, -Z], [X, Z], [-X, Z], [-X, -Z]], H: 1800, kind: 'slat', col: 'graphite', g, done: { holes: 1, posts: 1, fill: 1 }, gates: [{ s: 19900, w: 4000, type: 'slide', hung: 1 }, { s: 15600, w: 1000, type: 'wicket', hung: 1 }] }));
    O.add(GA.pathFromV1({ type: 'path', pts: [[0, -Z], [0, -3.6 * m]], W: 1400, g, paver: 'brick', col: 'grey', done: { dig: 1, kerb: 1, geo: 1, grav: 1, sand: 1, pave: 1, joint: 1 } }));
    for (const [k, x, z] of [['tree', -11, -7], ['fir', -12, 8], ['ball', 2, -9], ['modern', -1.4, -8], ['garden', -8, -9]]) O.add({ type: 'plant', kind: k, x: x * m, z: z * m, g, rot: 0, s: 1 });
    for (let i = 0; i < 10; i++) { tc.simulate(1 / 30); await new Promise((r) => setTimeout(r, 5)); } const full = []; for (const n of LOTS) full.push(await put(n));
    // the plot fits the lot it goes to: every corner of the fence inside it, the house as big as it was
    const W = await import('/src/world/street.js'); out.fit = full.map((b, i) => { const L = W.homePlace(LOTS[i], b.out), Y = b.yard.pos; let a = 0, f = 0, k = 0; for (let j = 0; j < Y.length; j += 3) { a = Math.max(a, Math.abs(Y[j]) / 1000 - L.hw); f = Math.max(f, Y[j + 2] / 1000 - L.front); k = Math.max(k, -Y[j + 2] / 1000 - L.back); } return [a, f, k, b.out[0] - plain.out[0]].map((v) => +v.toFixed(2)); });
    // what was saved on: nothing on a house just sold; later — on the walls, not on the windows
    const H = await import('/src/world/homes.js'), A = D.ATLAS, cv = document.createElement('canvas'); cv.width = cv.height = A; const c = cv.getContext('2d', { willReadFrequently: true }), d = (k, bad) => { c.fillStyle = '#888'; c.fillRect(0, 0, A, A); H.years(c, { ...plain, fac: true }, bad, k, 1); const p = c.getImageData(0, 0, A, A).data, s = plain.sides[0]; let n = 0, w = 0; for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) if (Math.abs(p[(y * A + x) * 4] - 136) > 6) { n++; for (const q of plain.wins) if (q.s === 0) { const X0 = s.x + ((q.x - plain.mid[0]) / s.a + 0.5) * s.w, Y0 = A - (s.y + ((q.y + q.h / 2 - plain.mid[1]) / s.b + 0.5) * s.h); if (Math.abs(x - X0) < q.w / 2 * s.w / s.a - 2 && Math.abs(y - Y0) < q.h / 2 * s.h / s.b - 2) w++; } } return [n, w]; }, sides = (bad) => { c.fillStyle = '#888'; c.fillRect(0, 0, A, A); H.years(c, { ...plain, fac: true }, bad, 1, 1); return plain.sides.slice(0, 4).map((q) => { const p = c.getImageData(q.x, A - q.y - q.h, q.w, q.h).data; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - 136) > 6) n++; return n > 0 ? 1 : 0; }).join(''); }; if (LOTS[0] === 3) out.corner = [sides(['compact']), sides(['rebar']), sides(['dpc'])];
    if (LOTS[0] === 3) out.years = Object.fromEntries(['compact', 'rebar', 'dpc', 'bond', 'lintel', 'belt', 'foam', 'memb', 'fmesh'].map((k) => [k, [d(0.5, [k]), d(1, [k])]]));
    tc.ready = false; localStorage.setItem('tc-career', JSON.stringify({ cash: 90000, n: 7, site: null, sold: sold.sort((a, b) => a.n - b.n) })); return out; }, LOTS);
  await B.go(() => { localStorage.setItem('tc-slot', 'c7'); setTimeout(() => location.reload(), 30); });
  const q = await page.evaluate(async () => { const W = await import('/src/world/street.js'), tc = window.__tc, st = tc.backdrop.street, out = {}; await st.load(); const homes = W.HOUSES.filter((h) => h[0].startsWith('home')); out.homes = homes.map((h) => h[0]).sort().join(); let hit = [];
    const box = (h) => { const [w, d] = W.SIZE[h[0]], s = Math.abs(Math.sin(h[3])) > 0.7; return [h[1] - (s ? d : w) / 2, h[2] - (s ? w : d) / 2, h[1] + (s ? d : w) / 2, h[2] + (s ? w : d) / 2]; }, over = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
    for (const h of homes) { for (const e of W.HOUSES) if (e !== h && over(box(h), box(e), 1)) hit.push([h[0], e[0]]); const b = box(h); for (const f of W.FENCES) if (over(b, [Math.min(f[0], f[2]), Math.min(f[1], f[3]), Math.max(f[0], f[2]), Math.max(f[1], f[3])], 0.3)) hit.push([h[0], 'fence', f]); const at = W.boardAt(h); if (over([at[0] - 0.8, at[1] - 0.1, at[0] + 0.8, at[1] + 0.1], b, 0.3)) hit.push([h[0], 'board']); for (const r of W.drives()) { const l = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), ux = (r.b[0] - r.a[0]) / l, uz = (r.b[1] - r.a[1]) / l, dx = at[0] - r.a[0], dz = at[1] - r.a[1], t = dx * ux + dz * uz; if (t > -0.5 && t < l && Math.abs(dx * uz - dz * ux) < r.w / 2 + 0.8) hit.push([h[0], 'board on a drive']); } for (const k of W.cars()) if (Math.hypot(k[0] - at[0], k[1] - at[1]) < 2) hit.push([h[0], 'board at a car']); }
    out.hit = hit; out.calls = st.group.children.length; out.tri = Math.round(st.group.children.reduce((s, m) => s + (m.geometry.index?.count || m.geometry.attributes.position.count) / 3 * (m.count || 1), 0)); out.lamps = st.group.children.filter((m) => m.name === 'street-home-lamp').length; out.lit = st.group.children.filter((m) => m.name === 'street-home-lit').length; out.pane = st.group.children.filter((m) => m.name === 'street-home-pane').length; out.boards = st.group.children.filter((m) => m.name === 'street-home-board').length;
    const L = await import('/src/core/storage.js'); out.kept = []; for (let n = 1; n < 7; n++) out.kept.push(!!(await L.loadHome(n))); return out; });
  let z = null, old = null; if (sec === '2sk') {
  // (the career over: they go with it; a career of before, its houses not taken — the street as it was)
  await B.go(() => { window.__tc.levels.restart(); }); z = await page.evaluate(async () => { const L = await import('/src/core/storage.js'), W = await import('/src/world/street.js'); await window.__tc.backdrop.street?.load(); const k = []; for (let n = 1; n < 7; n++) k.push(!!(await L.loadHome(n))); return [k.some(Boolean), W.HOUSES.some((h) => h[0].startsWith('home'))]; });
  await B.go(() => { localStorage.setItem('tc-career', JSON.stringify({ cash: 90000, n: 3, site: null, sold: [{ n: 1, price: 1, profit: 1, stars: 1 }, { n: 2, price: 1, profit: 1, stars: 1 }] })); localStorage.setItem('tc-slot', 'c3'); setTimeout(() => location.reload(), 30); }); old = await page.evaluate(async () => { const W = await import('/src/world/street.js'); await window.__tc.backdrop.street.load(); const st = window.__tc.backdrop.street; window._plain = [st.group.children.length, Math.round(st.group.children.reduce((s, m) => s + (m.geometry.index?.count || m.geometry.attributes.position.count) / 3 * (m.count || 1), 0))]; console.log('LV plain street ' + window._plain); return W.HOUSES[5][0]; });
  }
  console.log('   sold houses', JSON.stringify({ o, q, z, old }));
  check('a sold house made light: ≤ 30 000 triangles with its plot (≥ 5 times fewer than built), ≤ 400 KB', o.homes.length === 3 && o.homes.every((h) => h.tri <= 30000 && h.kb <= 400) && o.homes[0].tri * 5 < o.homes[0].from, JSON.stringify(o.homes));
  check('its plot goes with it: the fence and the path inside the lot, the gate and the wicket side by side paved as one, the lamps, the trees; the house itself no smaller', o.homes.slice(1).every((h) => h.yard && h.ways.length === 1 && h.ways[0][2] > 5 && h.grow === 3 && h.cuts[2] > 0) && !o.homes[0].yard && o.fit.every(([a, f, k, w]) => a < 0.35 && f < 0.5 && k < 0.4 && Math.abs(w) < 0.02), JSON.stringify([o.homes.slice(1), o.fit]));
  if (o.years) check('what was saved on comes out with the years: each mistake its own marks, more of them later, none on the windows; a corner that settles — its two walls only, the damp — all four', Object.values(o.years).every(([a, b]) => b[0] > 20 && b[0] >= a[0] && b[1] === 0) && o.corner.join() === '1010,1001,1111', JSON.stringify([o.corner, o.years]));
  check('six sold houses on the street: each on its lot, in nobody\'s wall, fence or drive; a board and lamps; some of its windows lit at night', q.homes === 'home1,home2,home3,home4,home5,home6' && !q.hit.length && q.boards === 6 && q.lamps === 2 && q.lit === 6 && q.pane === 6 && q.kept.every(Boolean), JSON.stringify(q));
  if (z) check('the career over — they are gone; a career of before the build — its lots empty', !z[0] && !z[1] && old === 'none' && !B.errors.length, JSON.stringify([z, old, B.errors.slice(0, 3)]));
  check('sold houses: no console errors', !B.errors.length, JSON.stringify(B.errors.slice(0, 3))); await B.browser.close();
}
// ---- 2str. The street round the plot (the owner, 2026-12-22: «чтобы фон сзади, через дорогу и везде не обрывался и имел визуально
// законченный вид»): the wood hides the joint of the ground and the photo from everywhere the camera goes; the road's ends are in the
// wood; nothing stands in anything else; what is between the camera and what it looks at melts away; the truck comes in off the road only ----
if (want("2str")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, W = await import('/src/world/street.js'), S = 9000 / 860;
    await tc.setBackdrop('street'); const st = tc.backdrop.street, { near, far, low } = st.plan, out = { near: near.length, far: far.length, low: low.length, hedges: st.hedges.length };
    // the joint (138 m out) from the camera's farthest places, 24 round × 4 heights, every 3° in front of it: a tree over the line
    const l = tc.rig.limits; let open = 0, lines = 0; const holes = [];
    for (let k = 0; k < 24; k++) for (const pitch of [0.1, 0.3, 0.55, 0.8]) {
      const a = k / 24 * 2 * Math.PI, d = l.maxDist * S, cx = Math.sin(a) * Math.cos(pitch) * d, cz = Math.cos(a) * Math.cos(pitch) * d, cy = 1 + Math.sin(pitch) * d;
      for (let q = -30; q <= 30; q += 3) {
        const t = a + Math.PI + q * Math.PI / 180, ux = Math.sin(t), uz = Math.cos(t), b = cx * ux + cz * uz, R = -b + Math.sqrt(b * b - cx * cx - cz * cz + 138 * 138); lines++;
        const hid = far.some(([x, z, , h]) => { const px = x - cx, pz = z - cz, s = px * ux + pz * uz; if (s < 1 || s > R) return false; return Math.abs(px * uz - pz * ux) < h * 0.36 && cy * (1 - s / R) < h * 0.85; });
        if (!hid) { open++; if (holes.length < 4) holes.push([k, pitch, q]); }
      }
    }
    out.joint = { open, lines, holes };
    // the road's ends: past the wood's inner edge, trees on them
    const P = W.roadPath(); out.ends = [P[0], P[P.length - 1]].map(([x, z]) => ({ r: +Math.hypot(x, z).toFixed(0), trees: far.filter((t) => Math.hypot(t[0] - x, t[1] - z) < 14).length }));
    // houses: off the plot, the road, one another; no tree in a house or on the road
    const box = ([k, x, z, a]) => { const [w, d] = W.SIZE[k], c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [x, z, (w * c + d * s) / 2, (w * s + d * c) / 2]; }, B = W.HOUSES.map(box); out.clash = [];
    B.forEach(([x, z, w, d], i) => { if (Math.abs(x) < W.HX + w && Math.abs(z) < W.HZ + d) out.clash.push(['plot', i]);
      for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) if (W.toRoad(x + u * w, z + v * d) < 4.4) { out.clash.push(['road', i]); u = v = 2; }
      B.forEach(([X, Z, w2, d2], j) => { if (j > i && Math.abs(X - x) < w + w2 && Math.abs(Z - z) < d + d2) out.clash.push(['house', i, j]); });
      for (const t of near) if (Math.abs(t[0] - x) < w + 0.5 && Math.abs(t[1] - z) < d + 0.5) out.clash.push(['tree', i, t[0], t[1]]);
      for (const f of W.FENCES) for (let q = 0; q <= 1; q += 0.02) { const X = f[0] + (f[2] - f[0]) * q, Z = f[1] + (f[3] - f[1]) * q; if (Math.abs(X - x) < w && Math.abs(Z - z) < d) { out.clash.push(['fence', i]); break; } }
      });
    // a driveway to every house, down to the carriageway, across no fence and no other house; the trees off the fences;
    // the owner's way in clear of what stands on the plot at the start; one post where lines meet, one at every end
    { const D = W.drives(), bad = []; W.HOUSES.forEach((h, i) => { for (const path of [false, true]) if (!D.some((d) => d.house === i && !!d.path === path)) bad.push(['none', i, path]); });
      for (const d of D) for (let q = 0; q <= 1; q += 0.02) { const x = d.a[0] + (d.b[0] - d.a[0]) * q, z = d.a[1] + (d.b[1] - d.a[1]) * q; if (!d.site && W.toFence(x, z) < d.w / 2 + 0.05) { bad.push(['fence', d.house, +x.toFixed(1), +z.toFixed(1)]); break; } const hit = B.findIndex(([X, Z, w, e], i) => i !== d.house && Math.abs(X - x) < w && Math.abs(Z - z) < e); if (hit >= 0) { bad.push(['house', d.house, hit]); break; } }
      const { PROP_SEED, PROPS } = await import('/src/world/siteProps.js'); for (const [k, x, z, a] of PROP_SEED) { const [fw, fd] = (PROPS[k].foot || [800, 800]).map((v) => v / 2000 + 0.2), hw = Math.abs(fw * Math.cos(a)) + Math.abs(fd * Math.sin(a)); if (z < -3 && Math.abs(x - W.GATE) < 2.25 + hw) bad.push(['gate', k]); }
      out.drives = { n: D.length, bad }; out.toFence = +Math.min(...near.map(([x, z]) => W.toFence(x, z))).toFixed(2);
      const p = st.posts; let close = 9; p.forEach((a, i) => p.forEach((b, j) => { if (j > i) close = Math.min(close, Math.hypot(a[0] - b[0], a[2] - b[2])); })); const loose = W.FENCES.flatMap(([a, b, c, d]) => [[a, b], [c, d]]).filter(([x, z]) => !p.some((q) => Math.hypot(q[0] - x, q[2] - z) < 0.6)).length; out.posts = { close: +close.toFixed(2), loose }; }
    // the undergrowth closes the ring: no gap wider than its bushes, seen from the plot
    { const a = low.filter((t) => Math.hypot(t[0], t[1]) > 124).map((t) => [Math.atan2(t[1], t[0]), 0.4 * t[3] / Math.hypot(t[0], t[1])]).sort((x, y) => x[0] - y[0]); let m = -9; a.forEach((x, i) => { const y = a[i + 1] || [a[0][0] + 2 * Math.PI, a[0][1]]; m = Math.max(m, y[0] - x[0] - x[1] - y[1]); }); out.gap = +m.toFixed(4); }
    out.onRoad = near.filter(([x, z]) => W.toRoad(x, z) < 5).length;
    // nothing left standing over the line from the camera to what it looks at; and nothing gone that is off it
    let block = 0, most = 0; for (let k = 0; k < 24; k++) for (const [d, p] of [[60, 0.15], [35, 0.3], [20, 0.1], [60, 0.7]]) {
      tc.rig.setState({ target: [0, 0.12, 0], yaw: k / 24 * 6.283, pitch: p, dist: d / S }); tc.rig.shake = false; tc.rig.update(0.01); for (let i = 0; i < 5; i++) st.update(0.1);
      const c = tc.camera.position, cx = c.x * S, cy = (c.y - 0.0988) * S, cz = c.z * S, L = Math.hypot(cx, cz); most = Math.max(most, st.items.filter((i) => i.f === 1).length);
      for (const i of st.items) { const s = -(i.x * cx + i.z * cz) / L + L; if (s < 0 || s > L || i.f === 1) continue; const side = Math.abs(i.x * cz - i.z * cx) / L; if (side < i.r * 0.7 && cy * (1 - s / L) + 0.2 * s / L < i.h * 0.8 && s < L - i.r) block++; } }
    out.block = block; out.most = most; out.items = st.items.length;
    // the truck: its places and its ways in and out — over the front only, never through a fence, a mast, a house
    await tc.machineTool.ensureTruck(); const M = tc.machineTool, bad = []; let n = 0; tc.machineTool.out = null;
    for (const p of [[-1, 0.8], [1, 0.9], [0, -1], [1.4, -0.2], [-1.4, 0.4], [0, 1.1]]) { const pk = M._parkFor({ x: p[0], z: p[1] }); if (!pk) { bad.push(['no place', p]); continue; }
      for (const come of [true, false]) { const D = M._route(pk, come); for (let e = 0; e <= 1.0001; e += 0.05) { const [x, z, yaw] = M._along(D, e); n++; for (const a of [-3.4, 0, 3.4]) for (const b of [-1.2, 1.2]) { const X = (x + (Math.cos(yaw) * a + Math.sin(yaw) * b) / S) * S, Z = (z + (-Math.sin(yaw) * a + Math.cos(yaw) * b) / S) * S;
        if (Z > -W.HZ ? Math.abs(X) > W.HX + 0.2 || Z > W.HZ + 0.2 : Z < -23.4) bad.push([come, +e.toFixed(2), +X.toFixed(1), +Z.toFixed(1)]); for (const L of tc.sky.lamps) if (Math.hypot(L.spot.position.x * S - X, L.spot.position.z * S - Z) < 0.35) bad.push('mast'); } } } }
    out.truck = { n, bad: bad.length, first: bad.slice(0, 4) };
    // its shadows' picture is drawn; the glass, the lamps at night; another place: the street gone, the masts back
    { const px = new Uint8Array(2048 * 4), g = tc.renderer, stub = g.render; if (window._render0) g.render = window._render0; tc.sky.setHour(13); st.sunKey = ''; st.update(0.1); g.render = stub; let dark = 0; for (let y = 200; y < 2000; y += 300) { g.readRenderTargetPixels(st.target, 0, y, 2048, 1, px); for (let i = 0; i < 2048; i++) if (px[i * 4] > 100) dark++; } out.dark = dark; }
    { const c = new Set(); let tris = 0; st.group.traverse((q) => { if (q.isMesh && q.name !== 'street-shadow') { c.add(q.uuid); tris += q.geometry.index.count / 3 * (q.isInstancedMesh ? q.count : Number.isFinite(q.geometry.instanceCount) ? q.geometry.instanceCount : 1); } }); out.calls = c.size; out.tris = tris; }
    const mz = tc.sky.lamps[1].spot.position.z; await tc.setBackdrop('meadow'); out.back = { gone: !st.group.visible, mast: mz < 0 && tc.sky.lamps[1].spot.position.z > 0 };
    // (and back to it: its shadows drawn again)
    { const m0 = tc.renderer.info.memory.textures; await tc.setBackdrop('street'); st.update(0.1); out.back.again = st.group.visible && st.sunKey !== ''; out.back.tex = m0; }
    return out;
  });
  console.log('   street', JSON.stringify(o));
  check('street: the joint of the ground and the photo behind the wood from everywhere the camera goes; the road\'s ends in the wood', o.joint.open === 0 && o.ends.every((e) => e.r > 125 && e.trees >= 3), JSON.stringify([o.joint, o.ends]));
  check('street: houses, trees, fences, driveways, the road, the plot — nothing in anything else', o.clash.length === 0 && o.onRoad === 0 && o.toFence >= 1.5, JSON.stringify([o.clash.slice(0, 8), o.onRoad, o.toFence]));
  check('street: a driveway and a path from every house to a road, across no fence; the owner\'s way in clear; posts at every end, never in pairs; the undergrowth closed', o.drives.bad.length === 0 && o.posts.loose === 0 && o.posts.close >= 0.6 && o.gap <= 0, JSON.stringify([o.drives, o.posts, o.gap]));
  check('street: nothing left standing between the camera and what it looks at', o.block === 0 && o.most < o.items * 0.35, JSON.stringify([o.block, o.most, o.items]));
  check('street: the truck in and out over the front only, clear of the fences and the masts', o.truck.n > 100 && o.truck.bad === 0, JSON.stringify(o.truck));
  check('street: its shadows drawn; ≤ 70 draw calls, ≤ 450 thousand triangles', o.dark > 200 && o.calls <= 70 && o.tris < 450e3, JSON.stringify([o.dark, o.calls, o.tris]));
  check('street: another place chosen — the street gone, the masts back in their corners', o.back.gone && o.back.mast && o.back.again, JSON.stringify(o.back));
  check('street: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2s. The 360° places round the plot (the owner, 2026-11-25, screenshot: from up high the site's fence lay on the ground in long
// smeared streaks — «чтобы было со всех ракурсов красиво и не размыто, переход незаметный»): the photo's ground laid flat only out
// to where things stand on it (PANOS[k].foot); there it stands upright, a wall all round, past the plot's edge + PANO_MARGIN; the
// ground meets the wall's foot; every place builds and draws without errors ----
if (want("2s")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, B = await import('/src/world/backdrop.js'), { TRAY, MODEL_SCALE: S } = await import('/src/config.js');
    const out = {};
    for (const [k, cfg] of Object.entries(B.PANOS)) {
      const g = B.panoShape(cfg), P = g.attributes.position, D = g.attributes.aDir, G = g.attributes.aGr, N = g.userData.N;
      const rows = P.count / (N + 1), E = 1.7 / S, R0 = Math.max(cfg.R, cfg.far || 0) / S;
      let inPlot = 0, gap = 0, flat = 0, upright = 0, far = 0, standsAt = 0, kMax = 0, missed = [];
      for (let i = 0; i <= N; i++) {
        const b = i * rows; let j = 0; while (G.getX(b + j) > 0.5) j++;
        const foot = b + j - 1, w0 = b + j;   // (the ground's last vertex, the wall's first above it)
        const th = Math.atan2(P.getZ(foot), P.getX(foot)), hx = Math.hypot(P.getX(foot), P.getZ(foot));
        const c = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th));
        const plot = Math.min(c > 1e-6 ? TRAY.innerX / 2 / c : 1e9, sn > 1e-6 ? TRAY.innerZ / 2 / sn : 1e9);
        if (hx < Math.min(plot + B.PANO_MARGIN / S, R0 * 0.9) - 0.1 / S) inPlot++;
        if (hx > 32) inPlot++;   // (inside the camera's far plane, 40, from anywhere it can go)
        // (the wall starts where the ground ends: the photo's foot direction on the ground, the wall up from there)
        if (Math.abs(Math.hypot(P.getX(w0), P.getZ(w0)) - hx) * S > 0.05 || P.getY(w0) <= P.getY(foot)) gap++;
        for (let q = b; q <= foot; q++) if (Math.abs(P.getY(q) + E) * S > 0.001) flat++;
        // (upright from the foot to the horizon: the same distance out)
        for (let q = w0; q < b + rows && D.getY(q) <= 0; q++) if (Math.abs(Math.hypot(P.getX(q), P.getZ(q)) - hx) * S > 0.05) upright++;
        for (let q = b; q < b + rows; q++) if (Math.hypot(P.getX(q), P.getY(q), P.getZ(q)) > R0 * 1.001) far++;
        kMax = Math.max(kMax, hx / Math.hypot(D.getX(foot), D.getZ(foot)));
        // (what the photo shows standing — past its foot as read off it — is on the wall, not laid on the ground)
        // (the foot read off the photo — its knots, linear in log distance as the code reads them; smoothed only nearer)
        const deg = th * 180 / Math.PI, kn = cfg.foot; let ft = kn[0][1];
        if (kn.length > 1) for (let n = 0; n < kn.length; n++) {
          const [t0, d0] = kn[n], [t1r, d1] = kn[(n + 1) % kn.length], t1 = n + 1 < kn.length ? t1r : t1r + 360; let x = deg; if (x < t0) x += 360;
          if (x >= t0 && x <= t1) { ft = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * (x - t0) / Math.max(1e-6, t1 - t0)); break; }
        }
        const photoFoot = Math.hypot(D.getX(foot), D.getZ(foot)) * S;
        if (photoFoot > Math.min(ft, R0 * S * 0.9) * 1.02 + 0.1) { standsAt++; if (missed.length < 3) missed.push([+deg.toFixed(0), +photoFoot.toFixed(1), ft]); }
      }
      out[k] = { inPlot, gap, flat, upright, far, standsAt, missed, kMax: +kMax.toFixed(2) };
    }
    // every place loads and draws: its shader builds
    out.places = {};
    for (const k of Object.keys(B.PANOS)) {
      await tc.setBackdrop(k);
      const sky = tc.backdrop.panos[k]?.sky; tc.renderer.render(tc.scene, tc.camera);
      const prog = sky && tc.renderer.properties.get(sky.material).currentProgram;
      out.places[k] = !!sky && !!sky.geometry.attributes.aGr && (!prog?.diagnostics || prog.diagnostics.runnable);
    }
    // (no global variable handed to a function's «out» parameter: on an iPhone (Metal) such a program does not build — the panorama
    // went black, build 339's note on the owner's screen)
    { const { STOCHASTIC_GLSL } = await import('/src/render/stochastic.js'); out.outGlobal = /tcTriGrid\([^)]*\btcW\b/.test(STOCHASTIC_GLSL); }
    // (the camera drawn back as far as it goes, low, from the plot's edge, every way round: never out past the wall the photo
    // stands on — outside it the plot was a mound and the photo blocks of colour, the owner's screenshots on 340)
    { await tc.setBackdrop('site'); const rig = tc.rig, l = rig.limits, wall = tc.backdrop.panos.site.sky.geometry.userData, S = 9000 / 860; let out1 = 0, worst = -1e9;
      const upd = rig.update.bind(rig);
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2;
        rig.goal.target.set(Math.sign(Math.cos(a)) * l.boxX, 0.1, Math.sign(Math.sin(a)) * l.boxZ); rig.goal.yaw = a; rig.goal.pitch = 0.1; rig.goal.dist = l.maxDist;
        for (let i = 0; i < 30; i++) upd(0.2);
        const c = tc.camera.position, h = Math.hypot(c.x, c.z), th = Math.atan2(c.z, c.x);
        const f = (th + Math.PI) / (2 * Math.PI) * wall.N, w = wall.wall[Math.floor(f) % wall.N];
        worst = Math.max(worst, (h - w) * S); if (h > w - 1.5 / S) out1++; }
      out.cam = { out: out1, worst: +worst.toFixed(2) }; }
    // (the simple program — the fallback where the full one does not build, as on the owner's phone — builds too; no note shown here)
    { const sky = tc.backdrop.panos.site.sky, m = sky.material, gl = tc.renderer.getContext();
      m.defines = { ...(m.defines || {}), PANO_SIMPLE: 1 }; m.needsUpdate = true; tc.renderer.compile(sky, tc.camera, tc.scene);
      const prog = tc.renderer.properties.get(m).currentProgram?.program;
      out.simple = !!prog && !!gl.getProgramParameter(prog, gl.LINK_STATUS); out.note = !!document.getElementById('pano-note'); out.err = tc.panoError || null; }
    return out;
  });
  for (const k of ['site', 'beach', 'lake', 'forest', 'meadow', 'alps']) {
    const r = o[k];
    check(`surroundings «${k}»: the photo's ground flat out to its wall; the wall past the plot's edge + margin, up from the ground's end, upright to the horizon; what stands in the photo on the wall`,
      r && r.inPlot === 0 && r.gap === 0 && r.flat === 0 && r.upright === 0 && r.far === 0 && r.standsAt === 0 && o.places[k], JSON.stringify(r));
  }
  check('surroundings: the camera drawn back as far as it goes never leaves the wall round the plot (≥ 1,5 m inside)', o.cam && o.cam.out === 0, JSON.stringify(o.cam));
  check('surroundings: every place\'s program builds (no note on the screen); the simple fallback builds too; no global as an out argument (Metal)', o.simple && !o.note && !o.err && !o.outGlobal, JSON.stringify({ simple: o.simple, note: o.note, err: o.err, outGlobal: o.outGlobal }));
  check('surroundings: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2t. What is loading (the owner, 2026-11-25: «неброская шкала с процентами загрузки … чтобы видел, когда что и как грузит, а после
// загрузки чтобы она убиралась»): every file the game loads is counted (textures, the panorama, models, sounds); while a panorama
// loads the label names it with its count and percent; when all is in it goes ----
if (want("2t")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, N = (await import('/src/ui/netLoad.js')).netLoad, o = {};
    const kinds = (re) => N.log.filter((l) => l[0] === '+' && re.test(l[2])).length;
    o.boot = { textures: kinds(/\/textures\//), hdri: kinds(/\/hdri\//), models: kinds(/\/models\//) };
    const seen = new Set(); let label = '';
    const watch = setInterval(() => { const t = document.querySelector('#netload span')?.textContent || ''; if (/\//.test(t)) { seen.add(t.split(' ')[0]); if (/Панорама|Panorama/.test(t)) label = t; } }, 10);
    await tc.setBackdrop('beach');
    await new Promise((r) => setTimeout(r, 300)); clearInterval(watch);
    o.label = label; o.kinds = [...seen];
    for (let i = 0; i < 100 && N.pending.length; i++) await new Promise((r) => setTimeout(r, 100));
    o.left = N.pending.length;
    await new Promise((r) => setTimeout(r, 2200));
    o.shown = N.shown; o.opacity = getComputedStyle(document.querySelector('#netload')).opacity;
    return o;
  });
  check('loading: every file counted from the start (the textures, the light, the tool models)', o.boot.textures >= 20 && o.boot.hdri >= 1 && o.boot.models >= 3, JSON.stringify(o.boot));
  check('loading: a panorama on its way — the label names it, how many of how many, percent', /^(Панорама|Panorama) \d+\/\d+ · \d+ %/.test(o.label), JSON.stringify(o));
  check('loading: all in — nothing left, the bar gone', o.left === 0 && !o.shown /* (fades by CSS: headless draws no frames to fade in) */, JSON.stringify(o));
  check('loading: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2u. The skid steer's cab from inside (the owner, 2026-11-27, a photo from one: «вид из кабины погрузчика по методам экскаватора»): its
// own cab (one mesh with the body) cut away inside the cab's box, the real-size cab on the seat: a door pane in a frame, mesh sides, the
// lap bar, the driver's hands on the grips (at rest and pushed), his boots on the pedals; through the door the ground ahead ----
if (want("2u")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, V = tc.camera.position.constructor, mt = tc.machineTool, t = tc.terrain, o = {};
    const frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); };
    tc.setTool('machine'); await mt.ensure(); mt.enter('loader');
    for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
    mt.loader.place(t, 0, 0, 0); o.goal = [mt.loader.armGoal, mt.loader.tiltGoal]; mt.setView('cab'); frames(3); await mt.lcab?.ready; frames(3);
    const C = mt.lcab, G = C.group, L = (b) => G.worldToLocal(b.getWorldPosition(new V()));
    o.man = !!C.man; o.shown = G.visible; o.mats = [...mt._lcabMats].map((m) => m.name).sort().join(',');
    o.clip = [...mt._lcabMats].every((m) => m.clippingPlanes?.length === 6);
    const names = new Set(); G.traverse((m) => { if (m.isMesh && m.name) names.add(m.name.replace(/-[lr]$/, '')); });
    o.parts = ['door-glass', 'side-mesh', 'roof-mesh', 'console', 'armrest', 'panel', 'pedal', 'latch', 'hinge'].filter((n) => !names.has(n));
    // (the owner, 2026-11-28: the front — glass only: no frame, no seal, no wiper, no lap bar)
    o.gone = ['door', 'seal', 'wiper', 'blade', 'lapbar', 'lapbar-pivot'].filter((n) => names.has(n));
    // the eye: inside the model's cab (the cab's box between the model's side covers, under its roof)
    const e = mt.loader.root.worldToLocal(tc.camera.position.clone()), S = 9000 / 860; o.eye = [e.x * S, e.y * S, e.z * S].map((v) => +v.toFixed(2));
    const grip = (k) => G.worldToLocal(C.sticks[k].localToWorld(new V(0, C.gripH * C.gripAt, 0)));
    const hands = () => ['l', 'r'].map((k) => +L(C.b[(k === 'l' ? 'Left' : 'Right') + 'Hand']).distanceTo(grip(k)).toFixed(3));
    o.handRest = hands(); mt.joystick('l', 0, -1); mt.joystick('r', 1, 0); frames(3); o.handFull = hands(); o.tilt = +Math.abs(C.sticks.l.rotation.x).toFixed(3);
    // (the arms alive: the wrist near straight, the elbow bent ~90–115°, as in the excavator's cab — the realist)
    const ang = (a, b) => +(a.angleTo(b) * 180 / Math.PI).toFixed(0);
    o.wrist = ['Left', 'Right'].map((k) => ang(L(C.b[k + 'Hand']).sub(L(C.b[k + 'ForeArm'])), L(C.b[k + 'HandIndex1']).sub(L(C.b[k + 'Hand']))));
    o.elbow = ['Left', 'Right'].map((k) => ang(L(C.b[k + 'Arm']).sub(L(C.b[k + 'ForeArm'])), L(C.b[k + 'Hand']).sub(L(C.b[k + 'ForeArm']))));
    mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); frames(6);
    // (the boots on the floor beside the pedals — the left stick drives: the pedals free, ≥ 30 mm off a sole — the realist)
    o.feet = ['Left', 'Right'].map((k, i) => +L(C.b[k + 'Foot']).distanceTo(C.feetAt[i ? 'r' : 'l']).toFixed(3));
    o.pedalGap = Math.min(...['Left', 'Right'].flatMap((k) => ['l', 'r'].map((p) => { const f = L(C.b[k + 'Foot']), q = G.worldToLocal(C.pedals[p].pv.localToWorld(new V(0, 0.01, 0.1))); return Math.abs(f.x - q.x) - 0.045 - 0.05; }))) * 1000 | 0;
    // (the knees under the lap bar by ≥ 12 cm; the panels standing on the armrests; the grip's top over the fist by 40–60 mm)
    o.panelLow = Math.min(...['l', 'r'].map((k) => { const pn = G.getObjectByName('panel-' + k); const b = new (tc.camera.position.constructor === V ? (pn.geometry.boundingBox?.constructor || Object) : Object)(); void b; pn.parent.updateMatrixWorld(true); return G.worldToLocal(pn.parent.localToWorld(new V(0, -0.085, 0))).y; }));
    o.gripOver = ['l', 'r'].map((k) => +(G.worldToLocal(C.sticks[k].localToWorld(new V(0, C.gripH, 0))).y - Math.max(...['Index1', 'Index2', 'Index3'].map((j) => L(C.b[(k === 'l' ? 'Left' : 'Right') + 'Hand' + j]).y))).toFixed(3));
    // (the door — one pane over the whole front)
    { const gl = G.getObjectByName('door-glass'); gl.geometry.computeBoundingBox(); const bb = gl.geometry.boundingBox; o.pane = +((bb.max.x - bb.min.x) / 0.94).toFixed(2); o.paneH = +((bb.max.y - bb.min.y) / 1.5).toFixed(2); }
    // (gloves: the hands' skin grey)
    { let g = 0; C.man.traverse((m) => { const a = m.isSkinnedMesh && m.geometry.attributes.aGlove; if (a) for (let i = 0; i < a.count; i++) if (a.getX(i) > 0.5) g++; }); o.glove = g; }
    // (the bucket let down: on the ground, its bottom level, after the entry settles)
    for (let i = 0; i < 90; i++) tc.simulate(1 / 30); o.arm = +mt.loader.arm.toFixed(3); o.tiltB = +mt.loader.tilt.toFixed(3);
    // (round 2 of the realist: the sky through the roof's window — the model's own roof cut over it, a light pane not shaded with the cab;
    // the shirt darker and matt with folds, its long sleeves down to the gloves — no bare forearm)
    { const sk = G.getObjectByName('skylight'), p = G.localToWorld(new V(0, sk.position.y + 0.25, sk.position.z)); o.roofCut = mt._lclip.every((pl) => pl.distanceToPoint(p) < 0); o.sky = [sk.material.type, sk.material.opacity]; }
    { let sh = null, arm = null; C.man.traverse((m) => { if (m.isMesh && m.material?.name === 'shirt') sh = m.material; if (m.isSkinnedMesh && /Skin_Arm/.test(m.material?.name || '')) arm = m.material; }); o.shirt = [+sh.color.r.toFixed(2), sh.roughness, !!sh.userData.folds]; o.sleeve = !!arm?.userData.glove && C._shirtAlb > 0; }
    let head = 0; C.man.traverse((m) => { if (m.isMesh && /Head/.test(m.material?.name || '') && m.visible) head++; }); o.headShown = head;
    // out of the cab: the model's own cab drawn again, the inside hidden
    mt.setView('chase'); frames(3); o.offShown = G.visible; o.offClip = [...mt._lcabMats].some((m) => m.clippingPlanes?.length);
    return o;
  });
  check('loader cab: the model\'s own cab cut away (body, its side covers, back glass), the real-size cab shown with every part', o.man && o.shown && o.clip && /body/.test(o.mats) && /window_cover/.test(o.mats) && /back_window/.test(o.mats) && o.parts.length === 0, JSON.stringify(o));
  check('loader cab: the eye inside its cab (between the side covers, under the roof, behind the door)', o.eye[0] > -0.85 && o.eye[0] < 0.4 && o.eye[1] > 1.6 && o.eye[1] < 2.2 && Math.abs(o.eye[2]) < 0.4, JSON.stringify(o.eye));
  check('loader cab: the hands round the grips (the wrist ≤ 0,1 m), the wrist near straight, the elbow bent, the grip leans; the grip\'s top 40–60 mm over the fist; grey gloves; the boots on the floor beside the free pedals (≥ 30 mm); the panels on the armrests; the front glass only (the whole width and height, no frame, seal, wiper or lap bar); no head; the bucket let down; the sky through the roof\'s window; the shirt dark, matt, with folds, long sleeves', Math.max(...o.handRest, ...o.handFull) <= 0.1 && Math.max(...o.wrist) <= 30 && Math.min(...o.elbow) >= 80 && Math.max(...o.elbow) <= 135 && o.tilt > 0.2 && Math.min(...o.gripOver) >= 0.035 && Math.max(...o.gripOver) <= 0.062 && o.glove > 50 && Math.max(...o.feet) <= 0.05 && o.pedalGap >= 30 &&  o.panelLow >= -0.645 && o.pane >= 0.95 && o.paneH >= 0.95 && o.gone.length === 0 && o.headShown === 0 && o.goal[0] === 0 && o.goal[1] === 0 && Math.abs(o.arm) < 0.03 && o.roofCut && o.sky[0] === 'MeshBasicMaterial' && o.sky[1] <= 0.35 && o.shirt[0] <= 0.32 && o.shirt[1] >= 0.9 && o.shirt[2] && o.sleeve, JSON.stringify(o));
  check('loader cab: off — the model\'s cab back, the inside hidden', !o.offShown && !o.offClip, JSON.stringify({ offShown: o.offShown, offClip: o.offClip }));
  check('loader cab: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2v. Quiet mode's fan readable (the owner, 2026-11-27, screenshot: «кнопки одна на одной в куче … читабельными, не в каше, но так же
// мало места»): the groups on two arcs, undo and «all panels» by the button; no button or label over another, all on the screen — in
// Russian and in English ----
if (want("2v")) {
  // (2026-11-28, the owner: «растянуты по всему экрану — нужно компактнее»: the groups as tiles in a grid over the button, the name
  // inside its tile; no tile over another, all on the screen, the whole fan ≤ 25 % of the screen; undo and «all panels» in the
  // button's row, next to it; every group with its own icon)
  for (const loc of ['ru-RU', 'en-US']) {
    const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }, loc);
    const o = await page.evaluate(async () => {
      const ui = window.__tc.ui; ui.setQuiet(true, false); ui.fan(true);
      await new Promise((r) => setTimeout(r, 600));
      const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const fab = document.getElementById('fab'), boxes = ui.fanItems.map(({ el, group, act }) => ({ n: group || act, el, ...R(el) })), fb = R(fab);
      const hit = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5) hit.push(a.n + '×' + b.n); }
      for (const a of boxes) if (Math.min(a.r, fb.r) - Math.max(a.l, fb.l) > 0.5 && Math.min(a.b, fb.b) - Math.max(a.t, fb.t) > 0.5) hit.push(a.n + '×fab');
      // (a name cut off or out of its tile)
      const cut = boxes.filter((q) => { const sp = q.el.querySelector('span'); if (!sp) return false; const s = R(sp); return sp.scrollHeight > sp.clientHeight + 1 || s.l < q.l - 0.5 || s.r > q.r + 0.5; }).map((q) => q.n);
      const W = innerWidth, H = innerHeight, out = boxes.filter((q) => q.l < 0 || q.t < 0 || q.r > W || q.b > H).map((q) => q.n);
      const all = [...boxes, fb], area = (Math.max(...all.map((q) => q.r)) - Math.min(...all.map((q) => q.l))) * (Math.max(...all.map((q) => q.b)) - Math.min(...all.map((q) => q.t)));
      const acts = boxes.filter((q) => ui.fanItems.find((x) => x.el === q.el).act).map((q) => [Math.round(fb.l - q.r), Math.round(Math.abs((q.t + q.b) / 2 - (fb.t + fb.b) / 2))]);
      const svgs = ui.fanItems.filter((x) => x.group).map((x) => x.el.querySelector('svg')?.innerHTML || ''), same = svgs.length - new Set(svgs).size;
      return { n: ui.fanItems.length, hit: hit.slice(0, 8), hits: hit.length, out, cut, area: Math.round(area / (W * H) * 100), acts, same };
    });
    check(`quiet mode fan (${loc}): tiles in a grid over the button — none over another, names inside them, all on the screen, ≤ 25 % of the screen; undo and all panels next to the button in its row; every group its own icon`, o.n >= 10 && o.hits === 0 && o.out.length === 0 && o.cut.length === 0 && o.area <= 25 && o.acts.every(([gap, dy]) => gap >= 0 && gap <= 160 && dy <= 6) && o.same === 0, JSON.stringify(o));
    check(`quiet mode fan (${loc}): no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await browser.close();
  }
}
if (want("2z")) {
  // The slab cage of «Арматура» as on site — the realist's full spec (2026-11-28; the owner: «чтобы он сразу всё посмотрел и сказал как
  // должно быть»): frogs (real bar, on the bottom mesh, under the top one, inside the bars' ends, 1–1,5 a m², the foot 2,1 mm off its bar
  // with the crossing's wire between, a tall support where the mats are < 50 mm apart); the wire (one gauge Ø 1,6; a crossing's tie pulled
  // tight round its two bars; tails every way in the bottom mesh, down into the cell in the top one; the outer two rows tied at every
  // crossing, the middle every other; by the camera: fine ≤ 1,5 m, plain ≤ 4 m, none farther); the bars' ends 25–60 mm past the last cross
  // bar, cut flat; U-bars at the free edges; chairs between the crossings, 4–5,5 a m²; no weeds under the cage; the top mat laid bar by bar.
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, THREE = await import('three'), RB = await import('/src/world/rebar.js'), PL = await import('/src/world/pool.js');
    const SC = (await import('/src/config.js')).MODEL_SCALE, mm = (v) => v * SC * 1000, MMm = (v) => v / 1000 / SC;
    const v = tc.rebarView, m = new THREE.Matrix4(), P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Vector3();
    const rect = (slab, half = 0.3) => { const c = RB.cageForRect({ id: 999, kind: 'rect', x0: -half, x1: half, z0: -half, z1: half, depth: 0 }, tc.terrain, { ...tc.settings, rebarD: 12, rebarStep: 200, cover: 40, slab }); c.tied = true; return c; };
    const show = (c) => { for (const r of tc.objects.all().filter((q) => q.type === 'cage')) tc.objects.remove(r.id); if (c) tc.objects.add(c); v.dirty = true; v.update(); };
    const kids = (G) => (G ? (G.isInstancedMesh ? [G] : G.children) : []);
    const segDist = (q, b) => { A.set(b[0], b[1], b[2]); B.set(b[3], b[4], b[5]); new THREE.Line3(A, B).closestPointToPoint(q, true, Q); return q.distanceTo(Q) - b[6] / 2; };
    // (closest distance between two segments; a bent bar's centre line in the world)
    const segSeg = (p1, q1, p2, q2) => { const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r); let s1, t1; if (a < 1e-18 && e < 1e-18) return p1.distanceTo(p2); if (a < 1e-18) { s1 = 0; t1 = Math.min(1, Math.max(0, f / e)); } else { const c2 = d1.dot(r); if (e < 1e-18) { t1 = 0; s1 = Math.min(1, Math.max(0, -c2 / a)); } else { const b2 = d1.dot(d2), den = a * e - b2 * b2; s1 = den > 1e-24 ? Math.min(1, Math.max(0, (b2 * f - c2 * e) / den)) : 0; t1 = (b2 * s1 + f) / e; if (t1 < 0) { t1 = 0; s1 = Math.min(1, Math.max(0, -c2 / a)); } else if (t1 > 1) { t1 = 1; s1 = Math.min(1, Math.max(0, (b2 - c2) / a)); } } } return p1.clone().addScaledVector(d1, s1).distanceTo(p2.clone().addScaledVector(d2, t1)); };
    const lineOf = (im, k) => { im.getMatrixAt(k, m); return im.geometry.userData.line.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(m)); };
    const segsOf = (L) => L.slice(1).map((q, i) => [L[i], q]);
    const out = {};
    const mixed = rect(250); { const zb = mixed.bars.filter((b) => b[0] === b[3]), y0 = Math.min(...zb.map((b) => b[1])); for (const b of zb) if (Math.abs(b[1] - y0) < 1e-9) { b[6] = MMm(16); b[1] += MMm(2); b[4] += MMm(2); } }
    const cages = [['rebar slab', rect(250)], ['pool floor', Object.assign(PL.floorCage({ id: 998, o: [-0.9, -0.9], u: [1, 0], L: 3000, W: 2000 }, 0.02), { tied: true })], ['thin slab 160', rect(160)], ['bars Ø16 + Ø12', mixed]];
    for (const [name, c] of cages) {
      v.wireAll = true; show(c);
      const q = (out[name] = {});
      const hz = c.bars.filter((b) => Math.abs(b[1] - b[4]) < 1e-6), poses = c.frogs.map((f) => RB.frogPose(c, f)).filter((p) => p && !p.chair);
      const feet = poses.flatMap((p) => p.feet || []);
      const footD = (pt, F) => { const [ax, az, bx, bz, y] = F, ex = bx - ax, ez = bz - az, u = Math.max(0, Math.min(1, ((pt.x - ax) * ex + (pt.z - az) * ez) / (ex * ex + ez * ez))); return Math.hypot(pt.x - ax - ex * u, pt.y - y, pt.z - az - ez * u) - F[5] / 2; };
      const frogMeshes = v.frogs.children.filter((x) => x.isInstancedMesh);
      // frogs
      let worst = 1e9, nf = 0, fe = [], br = [], thick = [], edge = 1e9, leg = 1e9, tris = 0;
      const bx0 = Math.min(...hz.map((b) => Math.min(b[0], b[3]))), bx1 = Math.max(...hz.map((b) => Math.max(b[0], b[3]))), bz0 = Math.min(...hz.map((b) => Math.min(b[2], b[5]))), bz1 = Math.max(...hz.map((b) => Math.max(b[2], b[5])));
      const frogSegs = [];
      for (const im of frogMeshes) {
        tris = Math.max(tris, im.geometry.attributes.position.count / 3);
        const rF = im.geometry.userData.r; thick.push(+mm(2 * rF).toFixed(2));
        for (let k = 0; k < im.count; k++) {
          const L = lineOf(im, k), sg = segsOf(L); nf++;
          for (const [a, b] of sg) frogSegs.push([a, b, rF]);
          const ax = Math.abs(m.elements[0]) > 0.7;
          for (const p of L) edge = Math.min(edge, (ax ? Math.min(p.x - bx0, bx1 - p.x) : Math.min(p.z - bz0, bz1 - p.z)) - rF);
          leg = Math.min(leg, im.geometry.userData.leg);
          if (nf > 30) continue;
          const y0 = Math.min(...L.map((p) => p.y)), y1 = Math.max(...L.map((p) => p.y));
          let lo = 1e9, hi = 1e9;
          for (const b of c.bars) {
            A.set(b[0], b[1], b[2]); B.set(b[3], b[4], b[5]);
            let dmin = 1e9; for (const [p1, q1] of sg) dmin = Math.min(dmin, segSeg(p1, q1, A, B) - rF - b[6] / 2);
            worst = Math.min(worst, dmin);
            if (Math.abs(b[1] - b[4]) < 1e-6 && dmin < 0.0005 / SC) { if (b[1] < (y0 + y1) / 2) lo = 0; else hi = 0; }
          }
          fe.push(lo); br.push(hi);
        }
      }
      const area = (bx1 - bx0) * (bz1 - bz0) * SC * SC;
      Object.assign(q, { nf, thick: Math.min(...thick, 1e9), inside: +mm(-worst).toFixed(2), feet: +mm(Math.max(0, ...fe)).toFixed(1), bridge: +mm(Math.max(0, ...br)).toFixed(1), edge: +mm(edge).toFixed(0), perM2: +(nf / area).toFixed(2), leg: +mm(leg).toFixed(1), frogTri: tris, d: +mm(c.d).toFixed(1) });
      // the foot's gap to its bar
      const B0 = hz.filter((b) => poses[0] && Math.abs(b[1] + b[6] / 2 - poses[0].y - (b[6])) < MMm(20));
      q.footGap = poses.length ? +Math.max(...poses.slice(0, 20).map((p) => { const F = p.feet[0], mid = new THREE.Vector3((F[0] + F[2]) / 2, F[4], (F[1] + F[3]) / 2); return Math.abs(mm(Math.min(...hz.filter((b) => Math.abs(b[1] - F[4]) < MMm(3)).map((b) => segDist(mid, b))) - F[5] / 2) - 2.1); })).toFixed(2) : 0;
      // the wire's items by kind
      const W = v._wires || [], loops = W.filter((w) => w.near?.[0] === 'L').length, cross = W.filter((w) => w.near?.[0] === 'C');
      const bridges = cross.filter((w) => poses.some((p) => Math.hypot(p.x - w.at.x, p.z - w.at.z) < MMm(1) && Math.abs(p.y + p.H - w.at.y) < MMm(1))).length;
      Object.assign(q, { loops, bridges, ties: cross.length - bridges });
      // every wire vertex: into no bar, foot (or chair) by > 0,5 mm; a crossing's fine loop's surface ≤ 3,5 mm off the bars' segments
      let wIn = -1e9, wOff = 0, tailUp = -1e9, gauges = new Set();
      const yMid = (Math.min(...hz.map((b) => b[1])) + Math.max(...hz.map((b) => b[1]))) / 2;
      for (const [G, kind] of [[v.tieNear, 'near'], [v.tieTails, 'tail']]) for (const im of kids(G)) {
        gauges.add(+mm(2 * (im.geometry.userData.wire || 0)).toFixed(2));
        const pos = im.geometry.attributes.position, isCross = im.userData.key[0] === 'C' && im.userData.key.split(';').length === 2;   // (round two bars: a third — a starter — makes it wider, rightly)
        for (let k = 0; k < im.count; k++) {
          im.getMatrixAt(k, m); const cx = m.elements[12], cy = m.elements[13], cz = m.elements[14];
          P.set(cx, cy, cz); const nb = c.bars.filter((b) => segDist(P, b) < 0.004), nfeet = feet.filter((F) => footD(P, F) < 0.004), nfs = frogSegs.filter(([a1, b1]) => new THREE.Line3(a1, b1).closestPointToPoint(P, true, Q).distanceTo(P) < 0.004);
          for (let i = 0; i < pos.count; i += kind === 'tail' ? 1 : 2) {
            const p = P.fromBufferAttribute(pos, i).applyMatrix4(m);
            let w = 1e9; for (const b of nb) w = Math.min(w, segDist(p, b)); let wf = 1e9; for (const F of nfeet) wf = Math.min(wf, footD(p, F));
            for (const [a1, b1, rF] of nfs) { A.copy(p); w = Math.min(w, new THREE.Line3(a1, b1).closestPointToPoint(p, true, Q).distanceTo(p) - rF); }
            wIn = Math.max(wIn, -Math.min(w, wf));
            if (kind === 'near' && isCross) wOff = Math.max(wOff, w);
            if (kind === 'tail' && cy > yMid) tailUp = Math.max(tailUp, p.y - (cy + c.d));
          }
        }
      }
      Object.assign(q, { wireIn: +mm(wIn).toFixed(2), wireOff: +mm(wOff).toFixed(2), tailUp: +mm(tailUp).toFixed(2), gauges: [...gauges] });
      // tails every way in the bottom mesh; shapes of the crossing loops
      q.tailWays = new Set(W.filter((w) => w.near?.[0] === 'C' && w.at.y < yMid).map((w) => w.tail.slice(0, 2))).size;
      q.loopShapes = new Set(cross.map((w) => w.near)).size;
      if (name === 'rebar slab') {
        // the ties' pattern: the outer two rows all, the middle every other
        const xs = [...new Set(c.bars.filter((b) => b[0] === b[3]).map((b) => +b[0].toFixed(5)))].sort((a, b) => a - b), zs = [...new Set(c.bars.filter((b) => b[2] === b[5]).map((b) => +b[2].toFixed(5)))].sort((a, b) => a - b);
        const yb = Math.min(...hz.map((b) => b[1])), tied = new Set(c.ties.filter((t) => t[1] < yMid).map((t) => xs.findIndex((x) => Math.abs(x - t[0]) < 1e-5) + ',' + zs.findIndex((z) => Math.abs(z - t[2]) < 1e-5)));
        let outer = 0, outerT = 0, mid = 0, midT = 0, adj = 0;
        xs.forEach((x, i) => zs.forEach((z, j) => { const t = tied.has(i + ',' + j), edgeRow = i < 2 || i > xs.length - 3 || j < 2 || j > zs.length - 3; if (edgeRow) { outer++; outerT += t; } else { mid++; midT += t; if (t && tied.has(i + 1 + ',' + j) && i + 1 < xs.length - 2) adj++; } }));
        Object.assign(q, { outerTied: +(outerT / outer).toFixed(3), midTied: +(midT / mid).toFixed(3), adjacent: adj });
        // the bars' ends: 25–60 mm past the last cross bar's axis
        let eMin = 1e9, eMax = 0;
        for (const b of hz) { const alongX = b[2] === b[5], cr = alongX ? xs : zs, a = alongX ? Math.min(b[0], b[3]) : Math.min(b[2], b[5]), e2 = alongX ? Math.max(b[0], b[3]) : Math.max(b[2], b[5]); const d1 = mm(cr[0] - a), d2 = mm(e2 - cr[cr.length - 1]); eMin = Math.min(eMin, d1, d2); eMax = Math.max(eMax, d1, d2); }
        Object.assign(q, { endMin: +eMin.toFixed(1), endMax: +eMax.toFixed(1), caps: v.caps.count, rods: v.rods.count });
        // chairs: a m², off the crossings, the saddle under the bar
        const offX = Math.min(...c.chairs.map((ch) => Math.min(...xs.map((x) => Math.hypot(x - ch[0], 0))))), saddle = Math.max(...c.chairs.map((ch) => Math.abs(mm(ch[1] + ch[3] - (yb - c.d / 2)))));
        Object.assign(q, { chairsM2: +(c.chairs.length / area).toFixed(2), chairOff: +mm(offX).toFixed(0), saddle: +saddle.toFixed(2) });
        // wire not in a chair (a chair as a Ø50 post to the bar's underside)
        let inChair = 0; for (const im of kids(v.tieNear)) { const pos = im.geometry.attributes.position; for (let k = 0; k < im.count; k++) { im.getMatrixAt(k, m); for (let i = 0; i < pos.count; i += 3) { const p = P.fromBufferAttribute(pos, i).applyMatrix4(m); for (const ch of c.chairs) if (Math.hypot(p.x - ch[0], p.z - ch[2]) < MMm(20) && p.y > ch[1] && p.y < ch[1] + ch[3] - MMm(1)) inChair++; } } }
        q.wireInChair = inChair;
        // U-bars: one by each bar ending at a free edge; legs ≥ 400; the upright in the cover; into no bar
        const ub = c.ubars || [], ends = hz.length / 2;
        let uIn = 0; for (const im of v.ubars.children) { const rU = im.geometry.userData.r; for (let k = 0; k < Math.min(im.count, 16); k++) { for (const [p1, q1] of segsOf(lineOf(im, k))) for (const b of c.bars) { A.set(b[0], b[1], b[2]); B.set(b[3], b[4], b[5]); uIn = Math.max(uIn, -(segSeg(p1, q1, A, B) - rU - b[6] / 2)); } } }
        // (their cover under and over, each other at the corners)
        let uLo = 1e9, uHi = -1e9, uX = 0; const ul = [];
        for (const im of v.ubars.children) { const rU = im.geometry.userData.r; for (let k = 0; k < im.count; k++) { const L = lineOf(im, k); ul.push(segsOf(L).map(([a, b]) => [a, b, rU])); for (const p of L) { uLo = Math.min(uLo, p.y - rU); uHi = Math.max(uHi, p.y + rU); } } }
        for (let i = 0; i < ul.length; i++) for (let j = i + 1; j < ul.length; j++) for (const [a1, b1, r1] of ul[i]) for (const [a2, b2, r2] of ul[j]) uX = Math.max(uX, -(segSeg(a1, b1, a2, b2) - r1 - r2));
        const gB = Math.min(...c.chairs.map((ch) => ch[1])), slabTop = Math.max(...hz.map((b) => b[1] + b[6] / 2)) + MMm(40);
        Object.assign(q, { uCoverLo: +mm(uLo - (yb - c.d / 2 - MMm(40))).toFixed(1), uOverTop: +mm(uHi - (slabTop - MMm(40))).toFixed(1), uCross: +mm(uX).toFixed(2) });
        // (the top mesh's tails: their slope down into the cell)
        let tMin = 90, tMax = 0;
        for (const im of kids(v.tieTails)) { const pos = im.geometry.attributes.position; for (let k = 0; k < im.count; k++) { im.getMatrixAt(k, m); if (m.elements[13] < yMid) continue; const a = P.fromBufferAttribute(pos, 0).applyMatrix4(m).clone(); let far = a, fd = 0; for (let i = 0; i < pos.count; i += 5) { const b = P.fromBufferAttribute(pos, i).applyMatrix4(m); const dd = b.distanceTo(a); if (dd > fd) { fd = dd; far = b.clone(); } } const D = far.sub(a), ang = Math.atan2(Math.abs(D.y), Math.hypot(D.x, D.z)) * 180 / Math.PI; tMin = Math.min(tMin, ang); tMax = Math.max(tMax, ang); } }
        Object.assign(q, { topTailMin: +tMin.toFixed(0), topTailMax: +tMax.toFixed(0) });
        Object.assign(q, { ubars: ub.length, barEnds: hz.length, uLeg: ub.length ? +mm(ub[0][7]).toFixed(0) : 0, uCover: ub.length ? +mm(ub[0][0] - c.d / 2 - (-0.3)).toFixed(1) : 0, uIn: +mm(uIn).toFixed(2) });
        // no weeds under the cage
        for (let i = 0; i < 8; i++) tc.grass.update();
        const gm = new THREE.Matrix4(); let weeds = 0; tc.grass.tufts.forEach((g, i) => { tc.grass.mesh.getMatrixAt(i, gm); const sc = new THREE.Vector3().setFromMatrixScale(gm).x; if (sc > 0 && g.x > bx0 && g.x < bx1 && g.z > bz0 && g.z < bz1) weeds++; });
        q.weeds = weeds;
      }
    }
    // the wire by the camera: a 10 × 10 slab; from 1 m over its middle — ≤ 250 000 triangles of wire, ≤ 900 tails; from 6 m — none
    { const c = rect(250, 0.48); v.wireAll = false; show(c);
      const tri = (G) => kids(G).reduce((x, im) => x + im.count * im.geometry.attributes.position.count / 3, 0), cnt = (G) => kids(G).reduce((x, im) => x + im.count, 0);
      const ys = c.bars.map((b) => b[1]);
      v._wirePass(new THREE.Vector3(0, Math.max(...ys) + MMm(1000), 0), true);
      out.lod = { near1m: tri(v.ties) + tri(v.tieNear) + tri(v.tieTails), tails1m: cnt(v.tieTails), wires: v._wires.length };
      v._wirePass(new THREE.Vector3(0, Math.max(...ys) + MMm(6000), 0), true);
      out.lod.far6m = tri(v.ties) + tri(v.tieNear) + tri(v.tieTails);
      out.lod.ringTri = RB.crossLoopGeometry([{ p: [0, -MMm(6), 0], dir: [Math.SQRT1_2, 0, Math.SQRT1_2], r: MMm(6) }, { p: [0, MMm(6), 0], dir: [Math.SQRT1_2, 0, -Math.SQRT1_2], r: MMm(6) }], 'ring').attributes.position.count / 3;
      // the shapes and meshes let go with the cage
      show(null); v._wirePass(new THREE.Vector3(0, 0.1, 0), true);
      out.lod.leftShapes = v._geo.size; out.lod.leftMeshes = kids(v.ties).length + kids(v.tieNear).length + kids(v.tieTails).length;
    }
    // (the realist, 359: a strip cage as tied on site — sections of closed bent stirrups let down whole, laps 50 d side by side, L-bars at
    // the corners, U-bars at the ends, spares slid over the laps, wheels on the legs; every point of his list a number)
    { await (await import('/src/world/physics.js')).loadPhysics(); const J = await import('/src/tools/rebarJob.js'); const st = { ...tc.settings, rebarD: 12, rebarStep: 200, cover: 40, slab: 900 };   /* (a strip ~0,45 m high on the flat ground) */
      const P3 = (a) => new THREE.Vector3(a[0], a[1], a[2]), res = [], W1 = new THREE.Vector3(), W2 = new THREE.Vector3(), W3 = new THREE.Vector3(), W4 = new THREE.Vector3();
      const segPt = (p, a, b) => { const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / Math.max(1e-18, ab.dot(ab)))); return a.clone().addScaledVector(ab, t).distanceTo(p); };
      for (const [name, w, pts] of [['straight 14 m', 0.4, [[-7, 0], [7, 0]]], ['L', 0.4, [[-3, 0], [2, 0], [2, 3]]], ['closed 6 × 4', 0.6, [[-3, -2], [3, -2], [3, 2], [-3, 2], [-3, -2]]], ['narrow 4 m', 0.3, [[-2, 0], [2, 0]]], ['wide 4 m', 1.5, [[-2, 0], [2, 0]]]]) {
        const o = tc.objects.add({ type: 'outline', kind: 'trench', pts: pts.map(([x, z]) => [x / SC, z / SC]), width: w / SC, depth: 0 }), c = RB.cageForTrench(o, tc.terrain, st);
        const d = c.d, ds = MMm(8), cover = MMm(40), q = { name, w };
        const stirs = c.bents.filter((b) => b.zr), Ls = c.bents.filter((b) => b.kind === 'L'), Us = c.bents.filter((b) => b.kind === 'U');
        // the long pieces as segments: the straight bars and the L- / U-bars' legs (their polylines between bends)
        const longSeg = [...c.bars.map((b, i) => ({ a: P3(b), b: P3(b.slice(3)), d: b[6], id: 'b' + i })), ...[...Ls, ...Us].flatMap((b, j) => { const L = b.pts.map(([u, v]) => P3([b.o[0] + b.X[0] * u + b.Y[0] * v, b.o[1] + b.X[1] * u + b.Y[1] * v, b.o[2] + b.X[2] * u + b.Y[2] * v])); return L.slice(1).map((p, i) => ({ a: L[i], b: p, d, id: 'k' + j })); })];
        // 1. each stirrup round its bars: none into it (≤ 0,3 mm), at each of its 4 corners the nearest bar in the bend (gap ≤ 0,5 mm)
        let pen = 0, gapMax = 0, tail = [Infinity, 0], tailOut = 0;
        const lines = stirs.map((b) => RB.bentLine(b).map(P3));
        stirs.forEach((b, i) => {
          const bf = b, L = RB.bentLine(bf).map(P3), o3 = P3(bf.o), X = P3(b.X), Y = P3(b.Y), Z = X.clone().cross(Y);
          const W = b.pts[2][0] > b.pts[4][0] ? b.pts[2][0] : b.pts[4][0], H = b.pts[2][1];
          const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(() => Infinity), at = [[0, 0], [W, 0], [0, H], [W, H]];
          for (const s of longSeg) {
            // (where the bar's axis crosses the stirrup's plane)
            const da = s.a.clone().sub(o3).dot(Z), db = s.b.clone().sub(o3).dot(Z); if (da * db > 0 && Math.min(Math.abs(da), Math.abs(db)) > MMm(1)) continue;
            const x = s.a.clone().lerp(s.b, Math.abs(da - db) < 1e-12 ? 0 : da / (da - db)), u = x.clone().sub(o3).dot(X), v = x.clone().sub(o3).dot(Y);
            if (u < -MMm(30) || u > W + MMm(30) || v < -MMm(30) || v > H + MMm(30)) continue;
            let dm = Infinity; for (let k = 0; k < L.length - 1; k++) dm = Math.min(dm, segSeg(s.a, s.b, L[k], L[k + 1]));
            pen = Math.max(pen, (s.d + ds) / 2 - dm);
            at.forEach(([cu, cv], k) => { if (Math.hypot(u - cu, v - cv) < MMm(25)) corners[k] = Math.min(corners[k], dm - (s.d + ds) / 2); });
          }
          for (const g of corners) if (Number.isFinite(g)) gapMax = Math.max(gapMax, g); else gapMax = Math.max(gapMax, 99);
          // 2. the hook's tail: 80 ± 2 mm straight, its end in the core (≥ the cover off every face)
          for (const [p, p2] of [[L[0], L[1]], [L.at(-1), L.at(-2)]]) {
            tail = [Math.min(tail[0], mm(p.distanceTo(p2))), Math.max(tail[1], mm(p.distanceTo(p2)))];
            const u = p.clone().sub(o3).dot(X), v = p.clone().sub(o3).dot(Y), out1 = mm(Math.max(-u - ds / 2, u - W - ds / 2, -v - ds / 2, v - H - ds / 2));
            if (out1 > tailOut) { tailOut = out1; q.tailAt = [mm(u), mm(v), mm(W), mm(H)].map((x) => +x.toFixed(1)); }
          }
        });
        q.penMm = +mm(pen).toFixed(2); q.cornerGapMm = +mm(gapMax).toFixed(2); q.tailMm = tail.map((x) => +x.toFixed(1)); q.tailOutMm = +tailOut.toFixed(2);
        // 3. the hooked corner alternating along each run; ≤ 2 stirrup shapes
        const runs = new Map(); for (const b of stirs) { const k = b.X.map((x) => x.toFixed(3)).join(','); if (!runs.has(k)) runs.set(k, []); runs.get(k).push(b); }
        const fin = (b) => P3(b.o), left = (b) => b.pts[0][0] < Math.max(b.pts[3][0], b.pts[4][0]) / 2;
        let pairs = 0, same = 0; for (const list of runs.values()) { const D = new THREE.Vector3(...list[0].X).cross(new THREE.Vector3(0, 1, 0)); list.sort((a, b) => fin(a).dot(D) - fin(b).dot(D)); for (let i = 1; i < list.length; i++) { pairs++; if (left(list[i]) === left(list[i - 1])) same++; } }
        q.altSame = same; q.altPairs = pairs; q.shapes = new Set(stirs.map((b) => RB.bentKey(b))).size;
        // 5. laps: two pieces side by side (parallel, d apart ± 0,5 mm, one level) — their overlap; 9. nothing through anything else
        const laps = []; let through = 0, worst = null;
        for (let i = 0; i < longSeg.length; i++) for (let j = i + 1; j < longSeg.length; j++) {
          const A = longSeg[i], B = longSeg[j]; if (A.id === B.id) continue;
          if ([A.a, A.b].some((p) => [B.a, B.b].some((r) => p.distanceTo(r) < MMm(1)))) continue;   // (a cranked bar's pieces, end to end)
          const dA = A.b.clone().sub(A.a), dB = B.b.clone().sub(B.a), lA = dA.length(), lB = dB.length(); dA.normalize(); dB.normalize();
          const dd = segSeg(A.a, A.b, B.a, B.b), ov = (A.d + B.d) / 2 - dd;
          if (ov > through) { through = ov; worst = [A.id, B.id]; }
          if (Math.abs(dA.dot(dB)) > 0.9999 && Math.abs(A.a.y - B.a.y) < MMm(0.5) && Math.abs(dd - d) < MMm(0.6)) {
            const s0 = Math.max(0, Math.min(lA, B.a.clone().sub(A.a).dot(dA))), s1 = Math.max(0, Math.min(lA, B.b.clone().sub(A.a).dot(dA)));
            const ovl = Math.abs(s1 - s0); if (ovl > MMm(50)) laps.push({ len: mm(ovl), gap: mm(dd - d), y: A.a.y, mid: A.a.clone().addScaledVector(dA, (s0 + s1) / 2), lam: A.id[0] + B.id[0] });
          }
        }
        q.throughMm = +mm(through).toFixed(2); q.worst = through > MMm(0.3) ? worst : undefined;
        q.lapMin = Math.round(Math.min(...laps.map((l) => l.len))); q.lapGap = +Math.max(...laps.map((l) => Math.abs(l.gap))).toFixed(2); q.laps = laps.length;
        // 6. the section laps' stagger: the top lap's centre ≥ 780 mm off the bottom one's
        const yMid = (Math.min(...c.bars.map((b) => b[1])) + Math.max(...c.bars.map((b) => b[1]))) / 2, bb = laps.filter((l) => l.lam === 'bb');
        let stag = Infinity; for (const a of bb.filter((l) => l.y < yMid)) for (const b of bb.filter((l) => l.y > yMid)) stag = Math.min(stag, mm(Math.hypot(a.mid.x - b.mid.x, a.mid.z - b.mid.z)));
        q.staggerMm = Number.isFinite(stag) ? Math.round(stag) : null; q.secLaps = bb.length;
        // 7. no section longer than 6,0 m (its bars' extent along the run)
        const G = c.grp; let secMax = 0; for (let k = 0; k <= Math.max(...G.bars); k++) { const bs = c.bars.filter((_, i) => G.bars[i] === k); const xs = bs.flatMap((b) => [b[0], b[3]]), zs = bs.flatMap((b) => [b[2], b[5]]); secMax = Math.max(secMax, mm(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) - (w / SC - 2 * cover))); }
        q.secMaxMm = Math.round(secMax);
        // 8. four L-bars a corner; 10. a free end: the bars 40 ± 2 mm off its face, two U-bars
        const corners = o.pts.length - 2 + (name.startsWith('closed') ? 1 : 0); q.Ls = Ls.length; q.needLs = 4 * corners; q.Us = Us.length; q.needUs = name.startsWith('closed') ? 0 : 4;
        if (!name.startsWith('closed')) { const e0 = o.pts[0]; let endC = Infinity; for (const b of c.bars) for (const p of [[b[0], b[2]], [b[3], b[5]]]) { const dir = [o.pts[1][0] - e0[0], o.pts[1][1] - e0[1]], l = Math.hypot(...dir); const along = ((p[0] - e0[0]) * dir[0] + (p[1] - e0[1]) * dir[1]) / l; if (along < MMm(500)) endC = Math.min(endC, mm(along)); } q.endMm = +endC.toFixed(1); }
        // 11. wheels: the rim at the trench's wall (0…2 mm), the hub on the leg's axis (± 0,5 mm), 3,0–3,6 legs a metre a side with one; chairs ~3,3 a metre
        const halfW = w / SC / 2; let rim = [Infinity, -Infinity], hub = 0;
        const finLines = stirs.map((b) => RB.bentLine(b).map(P3));
        const runLen = (() => { let L = 0; for (let i = 1; i < o.pts.length; i++) L += Math.hypot(o.pts[i][0] - o.pts[i - 1][0], o.pts[i][1] - o.pts[i - 1][1]); return mm(L) / 1000; })();
        for (const s of c.stars) {
          let off = Infinity; for (let i = 1; i < o.pts.length; i++) off = Math.min(off, segPt(new THREE.Vector3(s[0], 0, s[2]), new THREE.Vector3(o.pts[i - 1][0], 0, o.pts[i - 1][1]), new THREE.Vector3(o.pts[i][0], 0, o.pts[i][1])));
          const g = mm(halfW - off - s[4]); rim = [Math.min(rim[0], g), Math.max(rim[1], g)];
          // (its slot inward: the slot's axis against the wall's outward normal ≥ 90°)
          { let bp = null, bd = Infinity; for (let i = 1; i < o.pts.length; i++) { const A = new THREE.Vector3(o.pts[i - 1][0], 0, o.pts[i - 1][1]), B = new THREE.Vector3(o.pts[i][0], 0, o.pts[i][1]), P = new THREE.Vector3(s[0], 0, s[2]), ab = B.clone().sub(A), t = Math.max(0, Math.min(1, P.clone().sub(A).dot(ab) / ab.dot(ab))), Q = A.clone().addScaledVector(ab, t); if (Q.distanceTo(P) < bd) { bd = Q.distanceTo(P); bp = Q; } }
            const outw = new THREE.Vector3(s[0], 0, s[2]).sub(bp).normalize(), sd = new THREE.Vector3(Math.cos(s[3]), 0, -Math.sin(s[3])); q.slotOut = Math.max(q.slotOut ?? -1, +sd.dot(outw).toFixed(3)); }
          let dm = Infinity; for (const L of finLines) { if (L[0].distanceTo(new THREE.Vector3(s[0], s[1], s[2])) > MMm(2000)) continue; for (let k = 0; k < L.length - 1; k++) dm = Math.min(dm, segPt(new THREE.Vector3(s[0], s[1], s[2]), L[k], L[k + 1])); }
          hub = Math.max(hub, mm(dm));
        }
        // (wheels side by side not into each other: their tips ≥ 2 mm apart where their rims overlap in height; the steel's underside over the
        // ground = the chairs' height: 40 ± 5 mm)
        let wg = Infinity; for (let i = 0; i < c.stars.length; i++) for (let j = i + 1; j < c.stars.length; j++) { const A = c.stars[i], B = c.stars[j]; if (Math.abs(A[1] - B[1]) >= MMm(7)) continue; wg = Math.min(wg, mm(Math.hypot(A[0] - B[0], A[2] - B[2]) - A[4] - B[4])); }
        q.wheelGapMm = Number.isFinite(wg) ? +wg.toFixed(1) : null; q.chairMm = [Math.min(...c.chairs.map((ch) => mm(ch[3]))), Math.max(...c.chairs.map((ch) => mm(ch[3])))].map((x) => +x.toFixed(1));
        const perLeg = c.stars.length / (stirs.length * 2);
        q.rimMm = rim.map((x) => +x.toFixed(2)); q.hubMm = +hub.toFixed(2); q.wheelLegsPerM = +((c.stars.length / perLeg) / 2 / runLen).toFixed(2); q.chairsPerM = +(c.chairs.length / (stirs.filter((b) => !b.sl).length * c.step * SC)).toFixed(2);   /* (a metre of the sections' own stirrups) */
        // 12. ties: 3 on each lap, 4 on each stirrup
        const loops = c.ties.filter((t) => t[4] === 'loop').length, rings = c.ties.length - loops;
        q.lapTies = loops; q.needLapTies = 3 * laps.length; q.rings = rings; q.needRings = 4 * stirs.length;
        // 13. laid by the job: no two pieces into each other in any frame (≤ 0,3 mm), each comes over ≥ 3 frames, ≤ 1,5 s, saved as planned
        const job = new J.RebarJob(tc, c, 'rebar-cage', { outlineId: o.id }); tc.physJob = job;
        let fpen = 0, f = 0, fworst = null;
        for (; f < 200 && tc.physJob; f++) {
          tc.simulate(1 / 60, 1 / 60); const Lv = tc.rebarView.live; if (!Lv || f % 2) continue;
          const segs = Lv.rods.map((b, i) => ({ a: P3(b), b: P3(b.slice(3)), d: b[6], tag: 'rod' + i + '/' + mm(b[1] - c.bars[i][1]).toFixed(1) }));
          for (const [b, off] of Lv.bents) { if (b.zr) continue; const L = b.pts.map(([u, v]) => P3([b.o[0] + b.X[0] * u + b.Y[0] * v + off[0], b.o[1] + b.X[1] * u + b.Y[1] * v + off[1], b.o[2] + b.X[2] * u + b.Y[2] * v + off[2]])); for (let i = 1; i < L.length; i++) segs.push({ a: L[i - 1], b: L[i], d, tag: b.kind + b.g }); }
          for (const [b, off] of Lv.bents) {
            if (!b.zr) continue;
            const L = RB.bentLine({ ...b, o: [b.o[0] + off[0], b.o[1] + off[1], b.o[2] + off[2]] }).map(P3), o3 = L[0];
            for (const s of segs) { if (segPt(o3, s.a, s.b) > MMm(600)) continue; for (let k = 0; k < L.length - 1; k++) { const dd = segSeg(s.a, s.b, L[k], L[k + 1]), ov = (s.d + ds) / 2 - dd; if (ov > fpen) { fpen = ov; fworst = [f, mm(off[1]).toFixed(1), 'g' + b.g + (b.sl ? 'sp' : ''), s.tag, k, L.length]; } } }
          }
        }
        const r = tc.objects.all('cage').at(-1);
        let saved = -1; if (r) { saved = 0; r.bars.forEach((b, k) => b.slice(0, 6).forEach((x, i) => { saved = Math.max(saved, Math.abs(mm(x - c.bars[k][i]))); })); r.bents.forEach((b, k) => b.o.forEach((x, i) => { saved = Math.max(saved, Math.abs(mm(x - c.bents[k].o[i]))); })); }
        q.framePenMm = +mm(fpen).toFixed(2); q.fworst = fpen > MMm(0.3) ? fworst : undefined; q.secs = +(f / 60).toFixed(2); q.done = !tc.physJob; q.savedMm = +saved.toFixed(3);
        q.minFrames = Math.min(job.fall2, job.lapFall, J.STRIP_T.slide) * 60;
        // (the trench's floor trimmed before it: each chair on the ground under it (± 1 mm), the steel's underside 40 ± 5 mm over it)
        q.chairGroundMm = +Math.max(...c.chairs.map((ch) => Math.abs(mm(tc.terrain.heightAt(ch[0], ch[2]) - ch[1])))).toFixed(2);
        if (r) tc.undo();
        tc.objects.remove(o.id);
        res.push(q);
      }
      // 15. the wheel itself: thin plastic, pointed teeth, a side slot as wide as the bar (the realist, 359)
      { const g = RB.makeStarGeometry(), P = g.attributes.position, W = RB.WHEEL; let rMax = 0, inSlot = 0;
        for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), r = Math.hypot(x, y); rMax = Math.max(rMax, r); if (x > (W.hub + 0.5) / W.R && Math.abs(y) < (W.slot / 2 - 0.3) / W.R) inSlot++; }
        out.wheel = { tipMm: +(rMax * W.R).toFixed(2), inSlot, flatMm: +Math.max(0, 2 * Math.PI * W.R / W.teeth - W.base).toFixed(2), spokeOfD: +(W.spoke / (2 * W.R)).toFixed(3), rimOfD: +(W.rim / (2 * W.R)).toFixed(3), tooth: W.tooth, slot: W.slot }; }
      // 14. an old strip cage (four straight bars a stirrup) read as today's: bent stirrups, the long bars in their bends
      { const d = MMm(12), ds = MMm(8), k = (d + ds) / 2, hw = MMm(160), yb = MMm(100), yt = MMm(500), bars = [];
        for (const sg of [1, -1]) for (const y of [yb + k, yt - k]) bars.push([-2 / SC, y, sg * (hw - k), 2 / SC, y, sg * (hw - k), d]);
        for (let i = 0; i < 13; i++) { const x = -1.8 + 0.3 * i, p1 = [x / SC, hw], p2 = [x / SC, -hw]; bars.push([p1[0], yb, p1[1], p2[0], yb, p2[1], ds], [p1[0], yt, p1[1], p2[0], yt, p2[1], ds], [p1[0], yb, p1[1], p1[0], yt, p1[1], ds], [p2[0], yb, p2[1], p2[0], yt, p2[1], ds]); }
        const U = (await import('/src/core/upgrade.js')).upgrade({ id: 1, type: 'cage', outlineId: 5, bars, chairs: [[0, 0, 0, MMm(96)]], frogs: [], ties: [], tied: true, d });
        let pen = 0, gap = 0; for (const b of U.bents || []) { const L = RB.bentLine(b).map(P3); for (const lb of U.bars) { let dm = Infinity; for (let i = 0; i < L.length - 1; i++) dm = Math.min(dm, segSeg(P3(lb), P3(lb.slice(3)), L[i], L[i + 1])); pen = Math.max(pen, (d + ds) / 2 - dm); gap = Math.max(gap, dm - (d + ds) / 2); } }
        out.stripOld = { v: U.v, bents: U.bents?.length, bars: U.bars.length, penMm: +mm(pen).toFixed(2), gapMm: +mm(gap).toFixed(2) }; }
      out.strip = res; }
    // the top mat laid bar by bar by the job (its bars where the record has them)
    { await (await import('/src/world/physics.js')).loadPhysics(); const J = await import('/src/tools/rebarJob.js');
      const c = rect(250, 0.07); show(null); v.wireAll = false;
      const job = new J.RebarJob(tc, c, 'rebar-cage', { outlineId: null }); tc.physJob = job;
      const yMid = (Math.min(...c.bars.map((b) => b[1])) + Math.max(...c.bars.map((b) => b[1]))) / 2, tops = job.pieces.filter((pc) => pc.bar !== undefined && c.bars[pc.bar][1] > yMid);
      const starts = tops.map((pc) => pc.at).sort((a, b) => a - b); let together = 0; for (const t of starts) together = Math.max(together, starts.filter((s) => s >= t && s < t + 0.2).length);
      for (let i = 0; i < 4000 && tc.physJob; i++) tc.simulate(1 / 30);
      const r = tc.objects.all('cage').at(-1); let off = 0; if (r) r.bars.forEach((b, k) => { if (c.bars[k][1] > yMid) off = Math.max(off, Math.abs(mm(b[1] - c.bars[k][1]))); });
      out.job = { topPieces: tops.length, topBars: c.bars.filter((b) => b[1] > yMid).length, together, topOffMm: +off.toFixed(2), done: !tc.physJob };
    }
    // (the owner: tied as it is laid — no button of its own; the whole cage, 10 × 10 m, in 2–3 s of the game's time)
    { const J = await import('/src/tools/rebarJob.js'), h5 = 5 / SC, c = RB.cageForRect({ id: 997, kind: 'rect', x0: -h5, x1: h5, z0: -h5, z1: h5, depth: 0 }, tc.terrain, { ...tc.settings, rebarD: 12, rebarStep: 200, cover: 40, slab: 250 }); show(null);
      let job = null; const snd = [], sfx = tc.sfx, play0 = sfx?.play; if (sfx) sfx.play = function (n, op) { snd.push([job ? +job.t.toFixed(3) : 0, n]); return play0.call(this, n, op); };
      job = new J.RebarJob(tc, c, 'rebar-cage', { outlineId: null }); tc.physJob = job;
      let t = 0, uLive = 0; const seen = [], ms = []; let early = 0, jump = 0, down = 0, air = 0;
      for (let i = 0; i < 600 && tc.physJob; i++) {
        const w0 = performance.now(); tc.simulate(1 / 60, 1 / 60); t += 1 / 60; ms.push(performance.now() - w0);
        const L = tc.rebarView.live; if (!L) continue;
        // (a tie shown only where its bars already lie: both bars' pieces released by then)
        const n = L.ties?.length || 0, last = seen.at(-1)?.[1] ?? 0; seen.push([+t.toFixed(2), n]);
        if (n && L.rods.length < c.bars.length * 0.4 && n > c.ties.length * 0.6) early++;
        jump = Math.max(jump, (n - last) / c.ties.length); if (n < last) down++;
        air = Math.max(air, job.pieces.filter((pc) => pc.kin && !pc.kt && job.t >= pc.at && job.t < pc.at + job.kinT).length);
        uLive = L.ubars?.length ?? uLive;
      }
      if (sfx) sfx.play = play0;
      const r = tc.objects.all('cage').at(-1);
      // the waves all from the corner by the camera: the first 10 % of each mat's ties and of the frogs and U-bars in its near quarter
      const F = job.from, dd = (x, z) => F.sx * (x - F.cx) + F.sz * (z - F.cz), first = (items, tOf, xz) => { const o2 = items.map((it, i) => [tOf(i), dd(...xz(it))]).filter(([a]) => Number.isFinite(a)).sort((a, b) => a[0] - b[0]).slice(0, Math.max(1, Math.round(items.length * 0.1))); return +(o2.filter(([, d]) => d < -job._half / 2).length / o2.length).toFixed(2); };
      const yM = job._yMid, bt = c.ties.map((tt, i) => [tt, i]);
      const wave = { botTies: first(bt.filter(([tt]) => tt[1] < yM), (i) => job.tieAt[bt.filter(([tt]) => tt[1] < yM)[i][1]], ([tt]) => [tt[0], tt[2]]),
        topTies: first(bt.filter(([tt]) => tt[1] >= yM), (i) => job.tieAt[bt.filter(([tt]) => tt[1] >= yM)[i][1]], ([tt]) => [tt[0], tt[2]]),
        frogs: first(c.frogs, (i) => job.frogT[i], (f) => [f[0], f[2]]), ubars: first(c.ubars, (i) => job.uT[i], (u) => [u[0], u[2]]) };
      let botOff = 0; if (r) r.bars.forEach((b, k) => { if (c.bars[k][1] < yM) botOff = Math.max(botOff, ...b.slice(0, 6).map((x, i) => Math.abs(mm(x - c.bars[k][i])))); });
      out.wave = { ...wave, botOffMm: +botOff.toFixed(2) };
      // the sound: no silence over 0,25 s while it goes, the clink ≤ 9 a second
      const ts = snd.map(([s]) => s).sort((a, b) => a - b), gaps = ts.slice(1).map((x, k) => (x > 0.1 && ts[k] < 2.1 ? x - ts[k] : 0));
      const clinks = snd.filter(([, n]) => n === 'rebar').map(([s]) => s); let perS = 0; for (const a of clinks) perS = Math.max(perS, clinks.filter((b) => b >= a && b < a + 1).length);
      const bot = job.pieces.filter((pc) => pc.kt), top = job.pieces.filter((pc) => pc.kin && !pc.kt);
      out.moves = { dropMm: +Math.min(...bot.map((pc) => mm(pc.lift))).toFixed(0), touch: +(2 * mm(top[0].lift) / 1000 / job.kinT).toFixed(2), air, jump: +jump.toFixed(3), down,
        silence: +Math.max(0, ...gaps).toFixed(2), perS, uLive, uRec: r?.ubars?.length ?? -1, p95ms: +ms.sort((a, b) => a - b)[Math.floor(ms.length * 0.95)]?.toFixed(1) };
      out.quick = { n: c.bars.length, ties: c.ties.length, end: +job.end.toFixed(2), wall: +t.toFixed(2), done: !tc.physJob, tied: !!r?.tied,
        midTies: seen.find(([s]) => s >= job.end * 0.5)?.[1] ?? -1, lastLive: seen.at(-1)?.[1] ?? -1, early, mode: tc.rebarTool.constructor.name };
      out.quick.noTieMode = !/['"]tie['"]/.test(String(tc.rebarTool.down));
      if (r) tc.objects.remove(r.id);
    }
    return out;
  });
  const S = o['rebar slab'], Pf = o['pool floor'], T = o['thin slab 160'], X = o['bars Ø16 + Ø12'];
  for (const [n, q] of [['rebar slab', S], ['pool floor', Pf]]) {
    check(`frogs (${n}): a real bar (Ø as the cage, ≤ 800 triangles), into no bar (≤ 0,5 mm), on the bottom mesh and under the top one (≤ 1 mm), ≥ 50 mm inside the bars' ends, legs' straight ≥ 2 d, 0,9–1,6 a m²`,
      q.nf > 0 && Math.abs(q.thick - q.d) < 0.5 && q.frogTri <= 800 && q.inside <= 0.5 && q.feet <= 1 && q.bridge <= 1 && q.edge >= 49 && q.leg >= 2 * q.d && q.perM2 >= 0.9 && q.perM2 <= 1.6, JSON.stringify(q));
    check(`frogs (${n}): the foot 2,1 ± 0,3 mm off its bar (the crossing's wire between); tied 2 loops + the bridge's tie each`, q.footGap <= 0.3 && q.loops === 2 * q.nf && q.bridges === q.nf, JSON.stringify({ footGap: q.footGap, loops: q.loops, bridges: q.bridges, nf: q.nf }));
    check(`tie wire (${n}): one gauge Ø 1,6; into no bar, foot by > 0,5 mm; a crossing's loop pulled tight — its surface ≤ 4 mm off the bars (the axis on the tangent 2,65 + the wire); the top mesh's tails ≤ 1,6 mm over its top (down into the cell); bottom tails ≥ 4 ways`,
      q.gauges.length === 1 && q.gauges[0] === 1.6 && q.wireIn <= 0.5 && q.wireOff <= 4 && q.tailUp <= 1.6 && q.tailWays >= 4, JSON.stringify({ gauges: q.gauges, wireIn: q.wireIn, wireOff: q.wireOff, tailUp: q.tailUp, tailWays: q.tailWays, loopShapes: q.loopShapes }));
  }
  check('rebar slab: tied as on site — the outer two rows every crossing, the middle every other (50 ± 3 %), no two side by side', S.outerTied === 1 && Math.abs(S.midTied - 0.5) <= 0.03 && S.adjacent === 0, JSON.stringify({ outer: S.outerTied, mid: S.midTied, adj: S.adjacent }));
  check('rebar slab: the bars end 25–60 mm past the last cross bar, cut flat (2 caps a bar)', S.endMin >= 25 && S.endMax <= 60 && S.caps === 2 * S.rods, JSON.stringify({ endMin: S.endMin, endMax: S.endMax, caps: S.caps, rods: S.rods }));
  check('rebar slab: chairs 4,0–5,5 a m², ≥ 60 mm off the crossings, the saddle at the bar\'s underside (± 0,5 mm), no wire in them', S.chairsM2 >= 4 && S.chairsM2 <= 5.5 && S.chairOff >= 60 && S.saddle <= 0.5 && S.wireInChair === 0, JSON.stringify({ m2: S.chairsM2, off: S.chairOff, saddle: S.saddle, wireIn: S.wireInChair }));
  check('rebar slab: U-bars at the free edges — one by each bar ending there, legs ≥ 400 mm, the upright 40 ± 2 mm in from the face, into no bar (≤ 0,5 mm)', S.ubars === S.barEnds && S.uLeg >= 400 && Math.abs(S.uCover - 40) <= 2 && S.uIn <= 0.5, JSON.stringify({ ubars: S.ubars, ends: S.barEnds, leg: S.uLeg, cover: S.uCover, uIn: S.uIn }));
  check('rebar slab: the U-bars in the cover (≥ 39 mm over the base, under the top − 40 + 1), none through another at the corners (≤ 0,5 mm)', S.uCoverLo >= -1 && S.uOverTop <= 1 && S.uCross <= 0.5, JSON.stringify({ lo: S.uCoverLo, overTop: S.uOverTop, cross: S.uCross }));
  check('rebar slab: the top mesh\'s tails slope 25–65° down into the cell', S.topTailMin >= 25 && S.topTailMax <= 65, JSON.stringify({ min: S.topTailMin, max: S.topTailMax }));
  check('rebar slab: no weeds under the cage', S.weeds === 0, JSON.stringify({ weeds: S.weeds }));
  check('thin slab (mats < 50 mm apart): no bent frogs', T.nf === 0, JSON.stringify({ nf: T.nf }));
  check('bars of two sizes (Ø16 beside a Ø12 foot): the foot loop round both, into neither by > 0,5 mm', X.loops === 2 * X.nf && X.nf > 0 && X.wireIn <= 0.5, JSON.stringify({ loops: X.loops, nf: X.nf, wireIn: X.wireIn }));
  check('tie wire by the camera (slab 10 × 10): from 1 m ≤ 250 000 triangles and ≤ 900 tails; from 6 m none; the plain loop ≤ 80 triangles; the shapes let go with the cage', o.lod.near1m <= 250000 && o.lod.tails1m <= 900 && o.lod.far6m === 0 && o.lod.ringTri <= 80 && o.lod.leftShapes === 0 && o.lod.leftMeshes === 0, JSON.stringify(o.lod));
  { const S = o.strip, all = (f) => S.every(f), J = (keys) => JSON.stringify(S.map((q) => Object.fromEntries([['name', q.name], ...keys.map((k) => [k, q[k]])])));
    check('strip cage (359): each stirrup one closed bent bar round its bars — none into it (≤ 0,3 mm), the bar in each bend (gap ≤ 0,5 mm)', all((q) => q.penMm <= 0.3 && q.cornerGapMm <= 0.5), J(['penMm', 'cornerGapMm']));
    check('strip cage: the hooks 135°, tails 80 ± 2 mm into the core; the hooked corner alternating (100 % of pairs); ≤ 2 stirrup shapes', all((q) => q.tailMm[0] >= 78 && q.tailMm[1] <= 82 && q.tailOutMm <= 0 && q.altSame === 0 && q.altPairs > 0 && q.shapes <= 2), J(['tailMm', 'tailOutMm', 'tailAt', 'altSame', 'altPairs', 'shapes']));
    check('strip cage: laps 600 ± 5 mm side by side (gap ≤ 0,5 mm); the top section laps ≥ 780 mm off the bottom ones; no section over 6,0 m', all((q) => q.lapMin >= 595 && q.lapGap <= 0.5 && (q.staggerMm == null || q.staggerMm >= 780) && q.secMaxMm <= 6000) && S[0].secLaps >= 4, J(['lapMin', 'lapGap', 'laps', 'staggerMm', 'secLaps', 'secMaxMm']));
    check('strip cage: 4 L-bars a corner, 2 U-bars at a free end; the bars 40 ± 2 mm off the end face; nothing through anything (≤ 0,3 mm)', all((q) => q.Ls === q.needLs && q.Us === q.needUs && (q.endMm == null || Math.abs(q.endMm - 40) <= 2) && q.throughMm <= 0.3), J(['Ls', 'needLs', 'Us', 'needUs', 'endMm', 'throughMm', 'worst']));
    check('strip cage: wheels on the legs — rim at the wall (0…2 mm), hub on the leg (≤ 0,5 mm), 2,9–3,8 legs a metre a side (a short strip the denser: no gap left at a lap, 440), none into another (≥ 2 mm); chairs 2,8–3,8 a metre, the steel 40 ± 5 mm over the ground', all((q) => q.rimMm[0] >= 0 && q.rimMm[1] <= 2 && q.hubMm <= 0.5 && q.wheelLegsPerM >= 2.9 && q.wheelLegsPerM <= 3.8 && q.chairsPerM >= 2.8 && q.chairsPerM <= 3.8 && (q.wheelGapMm == null || q.wheelGapMm >= 2) && Math.abs(q.chairMm[0] - 40) <= 5 && Math.abs(q.chairMm[1] - 40) <= 5 && q.chairGroundMm <= 1), J(['rimMm', 'hubMm', 'wheelLegsPerM', 'chairsPerM', 'slotOut', 'wheelGapMm', 'chairMm', 'chairGroundMm']));
    check('strip cage: the wheel a thin «star» — a saw of teeth, no flats between, tips at c + ds/2 (44 ± 0,5 mm), teeth 4–5 mm, spoke ≤ 0,05 Ø, rim ≤ 0,035 Ø; a side slot 8 mm, empty, facing into the cage (≥ 90° off the wall)', Math.abs(o.wheel.tipMm - 44) <= 0.5 && o.wheel.inSlot === 0 && o.wheel.flatMm === 0 && o.wheel.tooth >= 4 && o.wheel.tooth <= 5 && o.wheel.spokeOfD <= 0.05 && o.wheel.rimOfD <= 0.035 && Math.abs(o.wheel.slot - 8) <= 0.5 && all((q) => q.slotOut <= 0), JSON.stringify({ ...o.wheel, slotOut: S.map((q) => q.slotOut) }));
    check('strip cage: tied — 3 ties on every lap, 4 on every stirrup', all((q) => q.lapTies === q.needLapTies && q.rings === q.needRings), J(['lapTies', 'needLapTies', 'rings', 'needRings']));
    check('strip cage laid: sections whole, then the L- / U-bars, the spares slid — nothing into anything in any frame (≤ 0,3 mm), each piece over ≥ 3 frames, ≤ 1,5 s, saved as planned (≤ 0,05 mm)', all((q) => q.done && q.framePenMm <= 0.3 && q.minFrames >= 3 && q.secs <= 1.5 && q.savedMm >= 0 && q.savedMm <= 0.05), J(['done', 'framePenMm', 'fworst', 'minFrames', 'secs', 'savedMm']));
    check('an old strip cage (straight stirrups) read as bent ones, its long bars in their bends (≤ 0,3 into, ≤ 0,5 off)', o.stripOld.v === 2 && o.stripOld.bents === 13 && o.stripOld.bars === 4 && o.stripOld.penMm <= 0.3 && o.stripOld.gapMm <= 0.5, JSON.stringify(o.stripOld)); }
  check('the top mat laid bar by bar  onto the frogs, where the record has it (± 1 mm)', o.job.done && o.job.topPieces === o.job.topBars && o.job.topOffMm <= 1, JSON.stringify(o.job));
  check('the quick cage comes moving: bottom bars dropped ≥ 60 mm, the top ones lowered meeting the frogs at > 0,5 m/s, ≤ 20 in the air; the ties a front (≤ 6 % of all a frame, never fewer); the U-bars there before it is saved; the clink ≤ 9 a second, no silence over 0,25 s; a step ≤ 300 ms here (the ties worked out once: was 4 s)', o.moves.dropMm >= 60 && o.moves.touch > 0.5 && o.moves.air <= 20 && o.moves.jump <= 0.06 && o.moves.down === 0 && o.moves.uLive === o.moves.uRec && o.moves.uRec > 0 && o.moves.perS <= 9 && o.moves.silence <= 0.25 && o.moves.p95ms <= 300, JSON.stringify(o.moves));
  check('the quick cage goes as one wave from the corner by the camera: of the first 10 % of each mat\'s ties, of the frogs and of the U-bars ≥ 80 % in its near quarter; the bottom bars saved where the plan has them (≤ 1 mm)', o.wave.botTies >= 0.8 && o.wave.topTies >= 0.8 && o.wave.frogs >= 0.8 && o.wave.ubars >= 0.8 && o.wave.botOffMm <= 1, JSON.stringify(o.wave));
  check('a slab cage 10 × 10 laid and tied in ≤ 2,5 s (the ties appear as its bars lie; no «Tie» of its own)', o.quick.done && o.quick.tied && o.quick.end <= 2.5 && o.quick.wall <= 2.6 && o.quick.midTies > 0 && o.quick.midTies < o.quick.ties && o.quick.lastLive > o.quick.midTies && o.quick.noTieMode, JSON.stringify(o.quick));
  check('frogs: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
// ---- 2rz. «Разрез: потеют окна» (docs/ideas/razrez.md): its own page, one film (the owner 2026-12-16 after build 412: «очень плохо —
// ракурсы, смена суток, анимация»): the camera and the light change smoothly (every frame checked — no jump, no flicker of day and
// night); the story's states (fogged and mouldy before the grille, still fogged while it goes in, dry and clean after); the grille
// comes down; drying in hours; no rising arrow blue; the record button; no errors; its sounds; the page deployed ----
if (want("2rz")) {
  const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}razrez.html?offline=1&dpr=1`);
  await page.waitForFunction(() => window.__rz?.ready, null, { timeout: 240000 });
  const W = await page.evaluate(async () => { const z = window.__rz, r = (v) => +v.toFixed(4), D = z.DUR, { stateAt } = await import('/src/razrez/film.js');
    const o = { D };
    // (every 1/30 s: the camera's step and its change, the light's step)
    let prev = null, prevStep = 0; o.maxStep = 0; o.maxJerk = 0; o.maxDay = 0;
    for (let i = 0; i <= D * 30; i++) { const S = stateAt(i / 30), p = S.cam.pos, at = S.cam.at;
      if (prev) { const st = Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1], p[2] - prev.p[2]) + Math.hypot(at[0] - prev.at[0], at[1] - prev.at[1], at[2] - prev.at[2]);
        o.maxStep = Math.max(o.maxStep, st); o.maxJerk = Math.max(o.maxJerk, Math.abs(st - prevStep)); prevStep = st; o.maxDay = Math.max(o.maxDay, Math.abs(S.day - prev.day)); }
      prev = { p, at, day: S.day }; }
    const at = (t) => { z.film(t); const S = z.state.film; return { t, wet: r(S.dew.wetness * (1 - (S.dew.dry || 0))), mould: r(S.stain.mould || 0), grille: S.grille, mix: r(S.mix), dry: S.dew.dry, roll: S.stain.roll, puddle: S.stain.puddle, ice: S.dew.ice, gy: r(z.room.grille.position.y) }; };
    o.s = [12.0, 16.7, 16.55, 17.2, 20.7, 21.1, 21.6, 22.3, 23.8].map(at);
    o.blueUp = [...z.air.streams.wrong, ...z.air.streams.right].filter((st) => [st.u.uC0, st.u.uC1, st.u.uC2, st.u.uC3].some((c) => c.value.b > c.value.r)).length;
    o.programs = z.renderer.info.programs.filter((p) => p.diagnostics && !p.diagnostics.runnable).length;
    return o; });
  await page.close();
  const L = await (await (await browser.newContext({ viewport: { width: 393, height: 852 } })).newPage());
  await L.goto(`${base}razrez.html`); await L.waitForFunction(() => window.__rz?.ready, null, { timeout: 240000 });
  const btn = await L.evaluate(() => [...document.querySelectorAll('#rz-ui button')].filter((b) => b.offsetParent).map((b) => b.dataset.act));   // (shown — build 413's buttons never were)
  check('razrez: one film with a «record the video» button (no wrong / right takes)', btn.includes('record') && btn.length === 2, JSON.stringify(btn));
  const [b4, mid, drop, seat, d1, d2, d3, d4, end] = W.s;
  check('razrez: the camera moves smoothly — ≤ 6 cm a frame at 30 fps, no jerk (its step changes ≤ 1 cm a frame)', W.maxStep < 0.06 && W.maxJerk < 0.01, `${W.maxStep.toFixed(4)} ${W.maxJerk.toFixed(4)}`);
  check('razrez: day and night change gently — ≤ 5 % a frame (≥ 1,2 s a change), no flicker', W.maxDay <= 0.05, W.maxDay.toFixed(4));
  check('razrez: the story — fogged and mouldy before the grille, still fogged while it goes in; dry, clean, the air through the grille at the end',
    b4.wet > 0.95 && b4.mould > 0.9 && b4.grille === 0 && mid.wet > 0.95 && end.wet < 0.02 && end.mould < 0.02 && end.grille === 1 && end.mix === 1, JSON.stringify(W.s));
  check('razrez: the grille comes down into the sill (16,55 s > 100 mm up) and seats (17,2 s: 0)', drop.gy > 0.1 && Math.abs(seat.gy) < 0.0005, `${drop.gy} ${seat.gy}`);
  check('razrez: drying — the haze first, then the ice, the bead\'s water, the puddles (the realist)', d1.dry > 0.9 && d2.ice < 0.05 && d3.roll < 0.05 && d4.puddle < 0.05 && d1.roll > 0.5, JSON.stringify([d1, d2, d3, d4]));
  check('razrez: no rising arrow is blue (warm air is warmer than the room)', W.blueUp === 0, W.blueUp);
  check('razrez: no shader failed, no errors', W.programs === 0 && errors.length === 0, errors.slice(0, 3).join(' | '));
  // (twice code fell into a line's end comment — `… // (why) S.grilleDrop = …`, `… // (why) sky.shadow.bias = …` — and silently did
  // nothing: no statement may follow a comment's closing parenthesis in the scene's code)
  // (build 416: `// (on the front left burner) pot.traverse(…); root.add(pot);` in src/razrez/vent/ — the series' folders are read too)
  { const bad = []; for (const f of fs.readdirSync(path.join(root, 'src/razrez'), { recursive: true }).filter((f) => f.endsWith('.js'))) fs.readFileSync(path.join(root, 'src/razrez', f), 'utf8').split('\n').forEach((l, i) => { if (/\/\/[^'"`]*\) *[A-Za-z_][A-Za-z_.]* *(=|\(|\.)/.test(l) && !/^\s*\/\//.test(l)) bad.push(`${f}:${i + 1}`); });
    check('razrez: no code swallowed by an end-of-line comment', bad.length === 0, bad.join(' ')); }
  // (the owner 2026-12-16, build 412: the page 404 on the site — Pages copies only the listed root files; every page at the root must be in it)
  { const yml = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8'), cp = (yml.match(/cp -r ([^\n]+) _site\//) || [])[1] || '';
    const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html')), miss = pages.filter((f) => !cp.split(/\s+/).includes(f));
    check('razrez: every page at the root is deployed to the site (pages.yml copies it)', miss.length === 0, `missing: ${miss.join(',')} — cp: ${cp}`); }
  // series 2 «Не тянет вытяжка» (?film=vent, src/razrez/vent/): its page loads its own scene, the same rules of the camera and the light
  { const P = await (await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 })).newPage(), er = [];
    P.on('pageerror', (e) => er.push(e.message)); P.on('console', (m) => { if (m.type() === 'error') er.push(m.text()); });
    await P.goto(`${base}razrez.html?film=vent&offline=1&dpr=1`); await P.waitForFunction(() => window.__rz?.ready, null, { timeout: 240000 });
    const v = await P.evaluate(async () => { const z = window.__rz, { stateAt, DUR } = await import('/src/razrez/vent/film.js'); let prev = null, prevStep = 0, maxStep = 0, maxJerk = 0, maxDay = 0;
      for (let i = 0; i <= DUR * 30; i++) { const S = stateAt(i / 30), p = S.cam.pos, at = S.cam.at;
        if (prev) { const st = Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1], p[2] - prev.p[2]) + Math.hypot(at[0] - prev.at[0], at[1] - prev.at[1], at[2] - prev.at[2]); maxStep = Math.max(maxStep, st); maxJerk = Math.max(maxJerk, Math.abs(st - prevStep)); prevStep = st; maxDay = Math.max(maxDay, Math.abs(S.day - prev.day)); }
        prev = { p, at, day: S.day }; }
      z.film(1); let inScene = 0; for (const k of ['pot', 'stove', 'door', 'grille']) if (z[k] && z.scene.getObjectById(z[k].id)) inScene++;
      // the story (the realist's round 2026-12-17): before — the paper hangs straight 10 mm off the louvres, the steam stays up in the
      // kitchen, no valves, the door's gap 3 mm, the glass wet; after — the valves seated, the gap 20 mm, the paper on the louvres (≤ 2 mm
      // more than its resting 8,5), the steam gone into the grille, the glass dry
      const at = (t) => { z.film(t); const a = z.steam.geometry.attributes, p = a.position.array, al = a.a.array; let top = 0;
        for (let i = 0; i < al.length; i++) { if (al[i] > 0.01 && p[3 * i + 1] > 2.2 && p[3 * i] < 2.8) top++; }   // (the layer staying by the partition — not the puffs on their way along the ceiling to the grille)
        const db = new z.camera.position.constructor(); return { t, paper: +(z.live.paperGap * 1000).toFixed(1), gap: +((z.door.position.y - z.V.door.sill) * 1000).toFixed(1), top: +((z.door.position.y + z.door.scale.y * 1.999) * 1000).toFixed(1), valves: z.valves.map((v) => v.visible ? +((v.position.z - v.userData.z) * 1000).toFixed(1) : -1), steam: top, wet: +(z.state.film.dew.wetness * (1 - z.state.film.dew.dry)).toFixed(2) }; };
      // the chain: the air can't pass the door before its gap is ≥ 15 mm (no kitchen flow, no draft); the colours going down never warm; every
      // stream starts at a face (a valve's head, a seal), not inside the wall; the low valve's head clear of the radiator and the niche
      const { stateAt: st } = await import('/src/razrez/vent/film.js'); let early = 0; for (let i = 0; i <= DUR * 30; i++) { const s2 = st(i / 30); if (s2.doorGap < 0.015 && (s2.draft > 0 || s2.kflow > 0)) early++; }
      const warmDown = []; for (const [k, list] of Object.entries(z.air)) for (const s2 of list) { const P = s2.mesh.geometry.attributes.position.array, Sx = s2.mesh.geometry.attributes.s.array, u = s2.u;
        for (let i = 4; i < P.length / 3; i += 4) { const dy = P[3 * i + 1] - P[3 * (i - 4) + 1]; if (dy >= -0.01) continue; /* (a real descent: > 1 cm over 4 samples, not the spline's sag) */ const kk = Math.min(1, Sx[i] / u.uLen.value), st4 = u.uStops.value;
          const c = kk < st4.y ? u.uC0.value.clone().lerp(u.uC1.value, Math.min(1, Math.max(0, (kk - st4.x) / (st4.y - st4.x || 1)))) : kk < st4.z ? u.uC1.value.clone().lerp(u.uC2.value, (kk - st4.y) / (st4.z - st4.y)) : u.uC2.value.clone().lerp(u.uC3.value, Math.min(1, (kk - st4.z) / (st4.w - st4.z || 1)));
          if (c.r > 0.99 && c.g < 0.8) { warmDown.push(k); break; } } }
      const inWall = []; for (const [k, list] of Object.entries(z.air)) if (k !== 'sleeve') for (const s2 of list) {   /* (the sleeves: drawn inside the wall on purpose, with the sleeve «x-ray» — the owner 2026-12-17) */ const z0 = s2.mesh.geometry.attributes.position.array[2]; if (z0 < -0.26) inWall.push(k); }
      const v1 = z.V.valve1, radHalf = 0.6 * z.room.radiator.scale.x, clear = Math.min((v1.x - 0.08) - radHalf, 0.7 - (v1.x + 0.08));
      return { id: z.series, maxStep, maxJerk, maxDay, inScene, story: [at(8), at(24.9)], early, warmDown: [...new Set(warmDown)], inWall: [...new Set(inWall)], clear: +(clear * 1000).toFixed(0), programs: z.renderer.info.programs.filter((p) => p.diagnostics && !p.diagnostics.runnable).length }; });
    check('razrez vent: its page (?film=vent) — its scene (the pot, the stove, the door, the grille in it), the camera ≤ 6 cm a frame, no jerk, the light ≤ 5 % a frame, no errors',
      v.id === 'vent' && v.inScene === 4 && v.maxStep < 0.06 && v.maxJerk < 0.01 && v.maxDay <= 0.05 && !v.programs && !er.length, JSON.stringify(v) + ' ' + er.slice(0, 3).join(' | '));
    const [b0, b1] = v.story;
    check('razrez vent: the story — before: the paper straight 10 mm off the louvres, the steam staying up in the kitchen, no valves, the door\'s gap 3 mm; after: the valves seated, a 20 mm gap (the leaf\'s top never moved), the paper on the louvres, the steam gone, the glass dry',
      Math.abs(b0.paper - 11) < 3 && b0.steam > 40 && b0.valves.every((x) => x === -1) && Math.abs(b0.gap - 3) < 0.5 && b0.wet > 0.95 && b1.paper <= 10.5 && b1.steam < 5 && b1.valves.every((x) => x === 0) && Math.abs(b1.gap - 20) < 0.5 && Math.abs(b1.top - b0.top) < 0.5 && b1.wet < 0.02, JSON.stringify(v.story));
    check('razrez vent: the chain — no air past the door before its gap is ≥ 15 mm; going down the air is never warm-coloured; every stream starts at a face, not in the wall; the low valve\'s head ≥ 20 mm off the radiator and the niche (the realist)',
      v.early === 0 && !v.warmDown.length && !v.inWall.length && v.clear >= 20, JSON.stringify({ early: v.early, warmDown: v.warmDown, inWall: v.inWall, clear: v.clear }));
    await P.close(); }
  const snd = ['wind-0', 'snap-0', 'drip-0', 'drip-1', 'radtick-0', 'radtick-1', 'radtick-2'].filter((n) => !fs.existsSync(path.join(root, 'assets/sounds', n + '.mp3')));
  check('razrez: its sounds are in assets/sounds (recordings, credited)', snd.length === 0 && ['drip-0', 'radtick-0', 'snap-0'].every((n) => fs.readFileSync(path.join(root, 'CREDITS.md'), 'utf8').includes(n)), snd.join(','));
  await browser.close();
}
// ---- 2m. The realist (.claude/agents/realist.md): checks of what the game shows against how it really is ----
if (want("2m")) {
  const { browser, page, errors } = await open(pw.chromium, '', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const o = await page.evaluate(async () => {
    const tc = window.__tc, t = tc.terrain, M = 1 / 1000 / 10.4651, o = {};
    // a heap of sand tipped in one place: it slides until it lies at its angle of repose (dry sand 30–34°)
    const x = -0.3, z = -0.3; for (let k = 0; k < 40; k++) t.deposit(x, z, 6.5e-6, 0.02, 0, 1);   // (≈ 0,3 m³)
    for (let i = 0; i < 4000 && t.active; i++) t.relax(1);
    let worst = 0; const c = t.cell;
    for (let a = -0.25; a <= 0.25; a += c) for (let b = -0.25; b <= 0.25; b += c) { const h0 = t.heightAt(x + a, z + b), h1 = t.heightAt(x + a + c, z + b), h2 = t.heightAt(x + a, z + b + c); worst = Math.max(worst, Math.abs(h1 - h0) / c, Math.abs(h2 - h0) / c); }
    o.heap = +((t.heightAt(x, z) - t.orig[t.index(x, z)]) / M).toFixed(0); o.slope = +(Math.atan(worst) * 180 / Math.PI).toFixed(1);
    // the pump's end hose: the hand walks it (≤ 1,2 m/s), the stream starts at the spout, thinner below, lags when swept
    { const { PumpHose } = await import('/src/world/pumpHose.js'), V = tc.camera.position.constructor, H = new PumpHose(), m = 1 / 10.4651;
      H.group.visible = true; H.aim(new V(0, 0.6 * m, 0), new V(0, 1, 5), true); const gy = () => 0; let vmax = 0, top = 0, lag = 0, last = H.hand.clone();
      H.target.set(2 * m, 0.6 * m, 0);
      for (let i = 0; i < 150; i++) { H.update(1 / 30); const ln = H.setStream(true, gy, i / 30, 1 / 30); vmax = Math.max(vmax, H.hand.distanceTo(last) * 30 / m); last.copy(H.hand);
        const sp = H.spout(), p0 = H.stream.geometry.attributes.position; if (p0) { let cx = 0, cy = 0, cz = 0; for (let k = 0; k < 10; k++) { cx += p0.getX(k); cy += p0.getY(k); cz += p0.getZ(k); } top = Math.max(top, Math.hypot(cx / 10 - sp.x, cy / 10 - sp.y, cz / 10 - sp.z) / m); } }
      // (swept at 0,6 m/s: the foot of the stream behind the spout)
      for (let i = 0; i < 60; i++) { H.target.x += 0.02 * m; H.update(1 / 30); const ln = H.setStream(true, gy, 5 + i / 30, 1 / 30); if (i > 40) lag = Math.max(lag, (H.spout().x - ln.x) / m); }
      // (full of concrete it is stiff: straight down out of the clamp — its first half metre no more than a few degrees off plumb, even swept)
      let root = 0; for (let i = 0; i < 40; i++) { H.target.x += 0.03 * m; H.update(1 / 30); root = Math.max(root, Math.atan2(Math.hypot(H.p[3].x - H.p[0].x, H.p[3].z - H.p[0].z), H.p[0].y - H.p[3].y) * 180 / Math.PI); }
      // (the stream never runs off sideways: brought to a new place 6 m away, and stepped many times to one move of the
      // hose (a film sped up), its pieces stay under the spout — within a metre of it; over a column: straight down)
      let side = 0; { H.setStream(false); H.aim(new V(6 * m, 3.4 * m, 2 * m), new V(0, 1, 5), true); for (let i = 0; i < 30; i++) { H.target.x += 0.004 * m; H.update(1 / 30); for (let k = 0; k < 8; k++) { H.setStream(true, gy, 9 + i / 30, 1 / 240, i >= 15); const sp = H.spout(); for (const q of H.drops) side = Math.max(side, Math.hypot(q.p.x - sp.x, q.p.z - sp.z) / m); } } }
      o.hose = { side: +side.toFixed(2), root: +root.toFixed(1), vmax: +vmax.toFixed(2), top: +(top * 1000).toFixed(1), lag: +(lag * 1000).toFixed(0), thin: H.stream.userData.bottomR <= H.stream.userData.topR }; }
    return o;
  });
  check('realist: a heap of sand lies at its angle of repose (≤ 36°), not as a column', o.heap > 40 && o.slope <= 36, JSON.stringify(o));
  check('realist: the pump hose — led by hand (≤ 2,7 m/s — between a walk and the finger), the stream from the spout, thinner below, lagging when swept', o.hose.vmax <= 2.7 && o.hose.vmax > 1.5 && o.hose.root < 12 && o.hose.side < 1 && o.hose.top < 6 && o.hose.thin && o.hose.lag >= 0 /* (never ahead of the spout; the stiff hose sways little, so the stream lags by a millimetre or two) */ && o.hose.lag < 250, JSON.stringify(o.hose));
  check('realist: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// ---- 3. WebKit (Safari's engine), if installed ------------------------------------------------------
if (process.env.WEBKIT) {
  try {
    const dir = fs.readdirSync(process.env.WEBKIT).find((d) => d.startsWith('webkit-'));
    const { browser, page, errors } = await open(pw.webkit, '', { executablePath: path.join(process.env.WEBKIT, dir, 'pw_run.sh') });
    const st = await page.evaluate(shaderState);
    check('WebKit: soil shader builds', st.runnable && !st.fallback && !st.light, JSON.stringify(st.errors));
    check('WebKit: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) { check('WebKit run', false, e.message.slice(0, 200)); }
}

server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${failed ? 'FAILED' : 'OK'}: ${results.length - failed}/${results.length} in ${sec()}`);
process.exit(failed ? 1 : 0);
