// «Разрез» films rendered here, in the container (the owner 2026-12-17: «эти ролики в игре вообще не нужны, делай тут»):
//   node scripts/razrez-video.mjs <out.mp4> [fps=30] [film=vent]
// razrez.html?film=… drawn frame by frame at 1080×1920 (its own film clock — the same frames its «record» button gives), its sound
// rendered by the page itself (the same as in the button's mp4), joined by ffmpeg: H.264 + AAC, ready for Shorts / Reels / TikTok.
// The contact sheet (every 0,1 s — check it before sending): node scripts/razrez-video.mjs --sheet <from> <to> <dir> [film]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), os = await import('node:os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'razrez-'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };
const server = http.createServer((req, res) => { const f = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d); }); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const A = process.argv.slice(2), sheet = A[0] === '--sheet';
const [out = 'razrez.mp4', fps = '30', film = 'vent'] = sheet ? [A[3] || 'sheet', '10', A[4] || 'vent'] : A;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const pg = await (await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: sheet ? 1 : 3 })).newPage();
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.goto(`http://127.0.0.1:${server.address().port}/razrez.html?offline=1&dpr=${sheet ? 1 : 3}&film=${film}`);
await pg.waitForFunction(() => window.__rz?.ready, null, { timeout: 300000 });
const D = await pg.evaluate(() => window.__rz.DUR), n = Math.round(D * fps);
if (sheet) { // (frames every 0,1 s from A[1] to A[2], timestamped, 12 × 5 a sheet: <dir>/sheetN.png)
  const t0 = +A[1], t1 = +A[2]; fs.mkdirSync(out, { recursive: true }); let i = 0;
  for (let t = t0; t <= t1 + 1e-6; t += 0.1, i++) { await pg.evaluate((tt) => window.__rz.film(tt), t); const f = `${dir}/s${String(i).padStart(3, '0')}.png`; await pg.screenshot({ path: f });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-vf', `scale=180:320,drawtext=text='${t.toFixed(1)}':x=4:y=4:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.6`, `${dir}/t${String(i).padStart(3, '0')}.png`]); }
  for (let k = 0; k * 60 < i; k++) execFileSync('ffmpeg', ['-v', 'error', '-y', '-start_number', String(k * 60), '-i', `${dir}/t%03d.png`, '-frames:v', '1', '-vf', 'tile=12x5:color=black', `${out}/sheet${k}.png`]);
  console.log('sheets in', out); await b.close(); server.close(); process.exit(0); }
// the sound: the page renders it (as the record button does), sent back as 16-bit WAV
const wav = await pg.evaluate(async () => { const { renderSound } = await import('/src/razrez/sound.js'), f = new URLSearchParams(location.search).get('film'), { series } = await import(f === 'vent' || f === 'pipes' ? `/src/razrez/${f}/scene.js` : '/src/razrez/windowsScene.js');
  const buf = await renderSound(48000, series.sound), L = buf.getChannelData(0), R = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0), N = L.length;
  const ab = new ArrayBuffer(44 + N * 4), v = new DataView(ab), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + N * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 48000, true); v.setUint32(28, 192000, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, N * 4, true);
  for (let i = 0; i < N; i++) { v.setInt16(44 + 4 * i, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + 4 * i, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
  let s = ''; const u8 = new Uint8Array(ab); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); });
fs.writeFileSync(dir + '/sound.wav', Buffer.from(wav, 'base64'));
// the loudness of Shorts / Reels / TikTok: −14 LUFS, true peak ≤ −1 dB (loudnorm can't hold the peak when the mix is quiet — a limiter at −3 dB after it; AAC adds ≈ 1 dB → ≈ −2 dB; series 2 v2 had +0,3) (the first film went out at −32 LUFS — the owner 2026-12-17), two passes
{ const r = spawnSync('ffmpeg', ['-hide_banner', '-i', dir + '/sound.wav', '-af', 'loudnorm=I=-14:TP=-2:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = JSON.parse(r.stderr.slice(r.stderr.lastIndexOf('{'), r.stderr.lastIndexOf('}') + 1));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', dir + '/sound.wav', '-af', `loudnorm=I=-14:TP=-2:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,alimiter=limit=0.708:level=false:attack=1:release=50`, '-ar', '48000', dir + '/sound14.wav']);
  fs.renameSync(dir + '/sound14.wav', dir + '/sound.wav'); console.log('sound', m.input_i, 'LUFS →', -14); }
for (let i = 0; i < n; i++) { await pg.evaluate((t) => window.__rz.film(t), i / fps); await pg.screenshot({ path: `${dir}/f${String(i).padStart(4, '0')}.jpg`, quality: 92, type: 'jpeg' }); if (i % 60 === 0) console.log('frame', i, '/', n); }
await b.close(); server.close();
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', `${dir}/f%04d.jpg`, '-i', `${dir}/sound.wav`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]);
console.log('done', out, (fs.statSync(out).size / 1048576).toFixed(1), 'MB');
