import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { buildRoom, W } from './room.js';
import { buildAir } from './air.js';
import { buildGlass } from './glass.js';
import { buildStains } from './stains.js';
import { buildLabels } from './labels.js';
import { stateAt, DUR } from './film.js';
import { buildSound } from './sound.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// «Разрез: потеют окна» (docs/ideas/razrez.md, docs/films.md «Формат «Разрез»») — a scene of its own, not the building site: the room's
// corner with the window, winter outside (Poly Haven snowy_park_01, CC0; at night a street lamp's light), one film (film.js) recorded
// by its button into an mp4 (record.js). window.__rz — for the tests and the offline frames: set the film's time, read the state.
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(+(q.get('dpr') || devicePixelRatio), 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.02, 200);

// ---- the light: the sky through the window (overcast winter — a cool, soft key from outside, its shadow of the frame on the sill),
// the room's bounce, the lamp in the room at night (warm, 800 lm ≈ 65 cd); the panorama outside and its HDRI for the reflections
const sky = new THREE.DirectionalLight(0xeef1f6, 2.4); sky.position.set(-1.2, 4.2, -5.5); sky.target.position.set(0.1, 0.9, 0.4);
sky.castShadow = true; sky.shadow.mapSize.set(2048, 2048); Object.assign(sky.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 16 }); sky.shadow.bias = -0.0004; sky.shadow.normalBias = 0.01; sky.shadow.radius = 14;   // (the whole room in its shadow box)
scene.add(sky, sky.target);
const bounce = new THREE.HemisphereLight(0xf3f1ec, 0xa49482, 0.9); scene.add(bounce);
const lamp = new THREE.PointLight(0xffe1c2, 0, 0, 2); lamp.position.set(0.4, 2.6, 2.2); scene.add(lamp);
const lampFill = new THREE.HemisphereLight(0xffe0bd, 0x6d5a48, 0); scene.add(lampFill);
// (the window as a broad source: its glow just inside the glass lights the reveals, the sill, the room — overcast white, a touch cool)
const winGlow = new THREE.PointLight(0xf2f4f7, 0, 0, 2); winGlow.position.set(0, 1.62, 0.32); scene.add(winGlow);
// (the snow outside throws the day up — the top reveal and the ceiling by the window lit from below: ~0,3 of the window's glow)
const snowUp = new THREE.PointLight(0xf4f6fa, 0, 0, 2); snowUp.position.set(0, 0.95, -0.15); scene.add(snowUp);
// the ceiling lamp: an opal globe Ø 250 (seen in the glass at night)
// (a flush ceiling light: an opal dome Ø 350, 90 mm deep, on the ceiling over the room)
const shade = new THREE.Mesh(new THREE.SphereGeometry(0.175, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf6f3ee, emissive: 0xffd9b0, emissiveIntensity: 0, roughness: 0.5 }));
shade.scale.y = 0.52; shade.position.set(lamp.position.x, 2.7, lamp.position.z); scene.add(shade); lamp.position.y = 2.55;

const pano = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false }));
pano.rotation.y = +(q.get('panoYaw') || 1.9); pano.position.set(0, 1.6 - 1.7, -1);   // (its camera 1,7 m up — ours on the first floor stands about so)
scene.add(pano);
// (the night outside, the owner 2026-12-16: «ночью свет от фонаря» — the photo dark blue, and round the street lamp its warm light on
// the snow: a pool under it and a glow round its head. The lamp itself — a 3D model in front of the photo, its bulb lit at night)
const GROUND = pano.position.y - 1.7, LAMP_AT = new THREE.Vector3(-1.7, GROUND, -8.5), LAMP_HEAD = LAMP_AT.clone().add(new THREE.Vector3(0, 3.85, 0));
const panoU = { uDay: { value: 1 }, uHead: { value: new THREE.Vector3() }, uFoot: { value: new THREE.Vector3() } };
pano.material.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, panoU);
  sh.vertexShader = 'varying vec3 vDirL;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDirL = normalize(position);');
  sh.fragmentShader = 'uniform float uDay; uniform vec3 uHead, uFoot; varying vec3 vDirL;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 tex = diffuseColor.rgb; float lum = dot(tex, vec3(0.3, 0.55, 0.15));
      float head = pow(max(dot(vDirL, uHead), 0.0), 900.0) * 6.0 + pow(max(dot(vDirL, uHead), 0.0), 60.0) * 0.35;
      float pool = pow(max(dot(vDirL, uFoot), 0.0), 140.0) * 1.4;
      vec3 night = tex * vec3(0.03, 0.04, 0.075) + vec3(1.0, 0.72, 0.42) * (head + pool * lum);
      diffuseColor.rgb = mix(night, tex, uDay); }`); };
const streetLamp = new THREE.Group(); scene.add(streetLamp);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffc58a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
{ const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); halo.material.map = new THREE.CanvasTexture(c); }
halo.scale.set(1.6, 1.6, 1); halo.position.copy(LAMP_HEAD); scene.add(halo);

// ---- the snow outside: slow small flakes in a deep box behind the glass, drifting with a light wind
const SNOW_N = 2400;
const snow = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  const g = new THREE.BufferGeometry(), p = new Float32Array(SNOW_N * 3), seed = new Float32Array(SNOW_N);
  let s = 0x2468ace1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < SNOW_N; i++) { p[3 * i] = -4 + 8 * rnd(); p[3 * i + 1] = -1 + 6 * rnd(); p[3 * i + 2] = -0.6 - 9 * Math.pow(rnd(), 1.6); seed[i] = rnd(); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.PointsMaterial({ size: 0.012, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.9 });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  const base = p.slice();
  // (looped with the film: each flake falls a whole number of its 6 m boxes in the loop; its sway a whole number of waves)
  const L = DUR, vs = new Float32Array(SNOW_N), ws = new Float32Array(SNOW_N);
  for (let i = 0; i < SNOW_N; i++) { vs[i] = Math.max(1, Math.round(L * (0.35 + 0.45 * seed[i]) / 6)) * 6 / L; ws[i] = 2 * Math.PI * (2 + Math.floor(seed[i] * 6)) / L; }
  return { pts, m, step(t) { for (let i = 0; i < SNOW_N; i++) { const k = seed[i];
    let y = base[3 * i + 1] - t * vs[i]; y = -1 + ((((y + 1) % 6) + 6) % 6);
    p[3 * i] = base[3 * i] + Math.sin(t * ws[i] + k * 40) * 0.08;
    p[3 * i + 1] = y; } g.attributes.position.needsUpdate = true; } };
})();

let room, air, glass, stains, labels;
const state = { t: 0 };

// the light by the film's day (0 night … 1 day; film.js changes it gently, ≥ 1,2 s): the sky through the window, the room's bounce,
// the lamp in the room at night (800 lm ≈ 64 cd), the panorama outside and the street lamp
const fogCol = new THREE.Color(), LD = new THREE.Vector3(); let nightGlass = null;
function setLight(day) {
  const lampOn = Math.min(1, (1 - day) * 1.3);
  state.day = day; state.lamp = lampOn;
  // (overcast: no sun — its patch through the window lay white on the floor; the window's glow lights the room)
  sky.intensity = 0.25 * day; sky.castShadow = day > 0.05;
  bounce.intensity = 0.06 + 1.05 * day; winGlow.intensity = 3.6 * day; snowUp.intensity = 1.2 * day;
  if (room) for (const m of [...Object.values(room.M)]) if (m.userData?.env != null) m.envMapIntensity = m.userData.env * (0.06 + 0.94 * day);
  lamp.intensity = 64 * lampOn; lampFill.intensity = 0.12 * lampOn; shade.material.emissiveIntensity = 2.2 * lampOn;
  panoU.uDay.value = day;
  halo.material.opacity = 0.9 * (1 - day); if (streetLamp.userData.bulb) streetLamp.userData.bulb.emissiveIntensity = 6 * (1 - day);
  snow.m.color.set(day > 0.4 ? 0xffffff : 0xe2d2bc); snow.m.opacity = 0.4 + 0.5 * Math.max(day, 0.6 * lampOn);
}
// the haze's colour: lit from behind by the day (a bright, slightly cool grey), at night by the room's lamp (neutral-warm, dimmer)
function dew(t) { const d = state.dew || {}, day = state.day ?? 1;
  fogCol.setRGB(0.93, 0.95, 0.97).multiplyScalar(0.12 + 0.88 * day).add(new THREE.Color(0.42, 0.40, 0.36).multiplyScalar((state.lamp ?? 0) * (1 - day)));
  LD.set(-0.35 + 0.64 * (1 - day), 0.55 - 0.06 * (1 - day), 0.75 + 0.07 * (1 - day)).normalize();
  glass.set({ ...d, t, fog: fogCol, fogA: 0.86, light: LD }); stains.set(state.stain || {});
  if (nightGlass) for (const m of nightGlass) m.material.reflectivity = 0.09 * (1 - day); }
function setCam(c, aspect) {
  camera.position.fromArray(c.pos); camera.lookAt(new THREE.Vector3().fromArray(c.at));
  // (framed for 9:16: a wider screen keeps the same width of view, a narrower one the same height)
  camera.aspect = aspect; const v = c.fov * Math.PI / 180, ref = 9 / 16;
  camera.fov = aspect > ref ? 2 * Math.atan(Math.tan(v / 2) * ref / aspect) * 180 / Math.PI : c.fov;
  camera.updateProjectionMatrix();
}
const hud = document.getElementById('rz-hud'), hctx = hud.getContext('2d');
let view = { w: 1, h: 1, dpr: 1 };
function resize() {
  const dpr = renderer.getPixelRatio(), w = innerWidth, h = innerHeight; renderer.setSize(w, h, false);
  hud.width = Math.round(w * dpr); hud.height = Math.round(h * dpr); view = { w, h, dpr };
}
addEventListener('resize', () => { if (!recording) resize(); });
let recording = false;

async function boot() {
  const hdr = await new HDRLoader().loadAsync('assets/hdri/snowy_park_01_1k.hdr');
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer); scene.userData.env = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  const pt = await new THREE.TextureLoader().loadAsync('assets/backdrops/360/snowy_park_01_4k.jpg'); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8;
  pano.material.map = pt; pano.material.needsUpdate = true;
  // (the street lamp's directions in the panorama's own frame: its head, the pool of light on the snow under it)
  pano.updateMatrixWorld(); const inv = new THREE.Matrix4().copy(pano.matrixWorld).invert();
  panoU.uHead.value.copy(LAMP_HEAD).applyMatrix4(inv).normalize(); panoU.uFoot.value.copy(LAMP_AT).add(new THREE.Vector3(0.6, 0, 0.8)).applyMatrix4(inv).normalize();
  { const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('assets/models/razrez/streetlamp.glb'); const m = g.scene; m.position.copy(LAMP_AT); m.rotation.y = 0.6;
    m.traverse((o) => { if (o.isMesh && /light/i.test(o.material?.name || o.name)) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xffc890); o.material.emissiveIntensity = 0; streetLamp.userData.bulb = o.material; } });
    streetLamp.add(m); }
  room = await buildRoom(scene); air = buildAir(scene, W); glass = buildGlass(scene, room.glassRects); stains = buildStains(scene, W, room.glassRects, scene.userData.env);
  // the glass at night is a dark mirror of the room (the realist: 8–12 %, the lamp a spot in it): the room as seen from the window, taken
  // once with the lamp on; laid on the panes as an added reflection, strong only at night; the dew's haze drawn over it hides it where wet
  { const rt = new THREE.WebGLCubeRenderTarget(256), cc = new THREE.CubeCamera(0.05, 20, rt); cc.position.set(0, 1.5, 0.6); scene.add(cc);
    setLight(0); const hid = [air.group, ...glass.panes.map((p) => p.mesh), stains.group, pano, snow.pts, streetLamp, halo]; hid.forEach((o) => (o.visible = false));
    room.root.traverse((o) => { if (o.material === room.M.glass) { o.userData.v = o.visible; o.visible = false; } });
    cc.update(renderer, scene);
    hid.forEach((o) => (o.visible = true)); room.root.traverse((o) => { if (o.material === room.M.glass) o.visible = o.userData.v; });
    nightGlass = room.glassRects.map((r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), new THREE.MeshBasicMaterial({ color: 0x000000, envMap: rt.texture, combine: THREE.AddOperation, reflectivity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z + 0.0003); m.renderOrder = 2; scene.add(m); return m; }); }
  labels = buildLabels(camera);
  { const g0 = room.glassRects[0], top = W.sill.top;
    labels.add('dew', { at: [g0.x0 + 0.2, g0.y0 + 0.3, g0.z], x: 0.94, right: true, dy: -0.1, title: 'Condensation', sub: '60 % of the glass', color: 'cooled' });
    labels.add('mold', { at: [W.win.x0 + 0.01, top + 0.04, W.frame.z1 + 0.03], x: 0.06, dy: 0.12, title: 'Mold', color: 'bad' }); }
  resize();
  document.getElementById('rz-load').remove();
  // the film at t: the light, the camera, the dew, the stains, the arrows, the grille, the captions and the sun / moon over it
  const film = (t, ctx, w, h) => { const S = stateAt(t); state.t = t; state.film = S; setLight(S.day);
    Object.assign(state, { dew: S.dew, stain: S.stain });
    room.grille.visible = S.grille > 0; room.grille.userData.slot.visible = S.slot > 0; room.grille.position.y = 0.14 * (S.grilleDrop || 0);
    snow.step(t); air.set(t, S.mix, S.airA); dew(t);
    if (ctx) { setCam(S.cam, w / h); renderer.render(scene, camera); ctx.drawImage(renderer.domElement, 0, 0, w, h); labels.draw(ctx, w, h, S.labels, S.day); return; }
    setCam(S.cam, view.w / view.h); renderer.render(scene, camera);
    hctx.setTransform(1, 0, 0, 1, 0, 0); hctx.clearRect(0, 0, hud.width, hud.height); labels.draw(hctx, hud.width, hud.height, S.labels, S.day); };
  window.__rz = { film, ready: true, state, setLight, snow, get air() { return air; }, get glass() { return glass; }, get labels() { return labels; }, room, camera, scene, renderer, W, DUR };
  if (q.get('offline')) { document.getElementById('rz-ui').hidden = true; return; }
  // ---- live: the film plays round (a second's hold on its last frame); the first tap starts the sound and the film from its start
  const ui = document.getElementById('rz-ui'), sound = buildSound(); ui.hidden = false;   // (the buttons stay: the video is drawn frame by frame, they are not in it)
  if (!ru) for (const b of ui.querySelectorAll('button')) b.textContent = b.dataset.act === 'record' ? '🎥 Record the video' : 'Back to the game';
  let t0 = performance.now(), started = false;
  const loop = (now) => { if (!recording) { const t = ((now - t0) / 1000) % (DUR + 1); film(Math.min(t, DUR));
    try { sound.step(Math.min(t, DUR)); if (t < 0.05) sound.reset(); } catch (e) { console.warn('sound', e); } }
    requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  addEventListener('pointerdown', (e) => { if (e.target.closest('#rz-ui, .rec-ui')) return; if (!started) { started = true; sound.start(); t0 = performance.now(); sound.reset(); } });
  ui.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'back') { location.href = './'; return; }
    if (b.dataset.act === 'record') await doRecord(film); });
}

// ---- «Записать видео»: the film shot frame by frame into an mp4 (record.js), its screens round it (as the game's films)
const ru = /^(ru|be|uk|kk)\b/i.test(navigator.language || ''), L = (r, e) => (ru ? r : e);
async function doRecord(film) {
  const { record, canRecord } = await import('./record.js');
  const box = document.createElement('div'); box.className = 'rec-ui';
  box.innerHTML = `<div class="rec-card"><b>${L('Снимаю ролик…', 'Shooting the film…')}</b><div class="rec-bar"><i></i></div><span class="rec-n"></span><small>${L('Каждый кадр — ровно 1/60 секунды: видео выйдет идеально плавным. Не блокируйте телефон и не уходите со страницы.', 'Each frame is exactly 1/60 s: the video comes out perfectly smooth. Keep the phone unlocked and stay on the page.')}</small></div>`;
  document.body.appendChild(box); document.getElementById('rz-ui').hidden = true;
  if (!canRecord()) { box.querySelector('.rec-n').textContent = L('Этот браузер не умеет записывать видео.', 'This browser can not record video.'); return; }
  recording = true;
  const W = +(q.get('recw') || 1080), H = Math.round(W * 16 / 9), fps = +(q.get('recfps') || 60); renderer.setPixelRatio(1); renderer.setSize(W, H, false);   // (?recw / ?recfps: a small, quick run for the tests)
  try {
    const r = await record({ W, H, fps, frame: (t, ctx, w, h) => film(t, ctx, w, h), onProgress: (u, sec, phase) => { box.querySelector('.rec-bar i').style.width = `${(u * 100).toFixed(1)}%`;
      box.querySelector('.rec-n').textContent = phase === 'sound' ? L('Свожу звук…', 'Mixing the sound…') : L(`Снято ${(u * DUR).toFixed(1)} из ${DUR} с · ${Math.round(sec)} с`, `${(u * DUR).toFixed(1)} of ${DUR} s shot · ${Math.round(sec)} s`); } });
    const url = URL.createObjectURL(r.blob), file = new File([r.blob], 'tiny-craftsman-razrez-windows.mp4', { type: 'video/mp4' });
    box.innerHTML = `<div class="rec-card done"><b>${L('Ролик готов', 'The film is ready')}</b><video src="${url}" controls playsinline loop></video><span>${(r.blob.size / 1048576).toFixed(1)} ${L('МБ', 'MB')} · ${r.w}×${r.h}, ${r.fps} ${L('кадров/с', 'fps')}</span><div class="rec-btns"><button class="rec-save">💾 ${L('Сохранить видео', 'Save the video')}</button><button class="rec-again">🔁 ${L('Снять заново', 'Shoot again')}</button><button class="rec-back">← ${L('В игру', 'Back to the game')}</button></div></div>`;
    box.querySelector('.rec-save').onclick = async () => { try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
      const a = Object.assign(document.createElement('a'), { href: url, download: file.name }); document.body.appendChild(a); a.click(); a.remove(); };
    box.querySelector('.rec-again').onclick = () => location.reload();
    box.querySelector('.rec-back').onclick = () => { location.href = './'; };
    window.__rz.recorded = r;
  } catch (e) { console.error(e); box.innerHTML = `<div class="rec-card"><b>${L('Не получилось снять', 'Could not shoot it')}</b><small>${String(e?.message || e)}</small><div class="rec-btns"><button class="rec-back">← ${L('Назад', 'Back')}</button></div></div>`;
    box.querySelector('.rec-back').onclick = () => location.reload(); window.__rz.recorded = { error: String(e?.message || e) }; }
}
boot().catch((e) => { document.getElementById('rz-load').textContent = 'Ошибка: ' + e.message; console.error(e); });
