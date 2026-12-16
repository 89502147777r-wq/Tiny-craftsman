import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { buildRoom, W } from './room.js';
import { buildAir, LOOP } from './air.js';
import { buildGlass } from './glass.js';
import { buildStains } from './stains.js';
import { buildLabels } from './labels.js';
import { stateAt } from './film.js';
import { buildSound } from './sound.js';

// «Разрез: потеют окна» (docs/ideas/razrez.md, docs/films.md «Формат «Разрез»») — a scene of its own, not the building site: the room's
// corner with the window, winter outside (Poly Haven snowy_park_01, CC0), one camera plan. Two takes with the same camera and clock:
// ?take=wrong — the sill shuts the radiator's warm air off the glass; ?take=right — a grille is cut into the sill. The owner films the
// phone's screen himself. window.__rz — for the tests and the offline frames: set the film's time, read the state.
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
sky.castShadow = true; sky.shadow.mapSize.set(2048, 2048); Object.assign(sky.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.8, near: 1, far: 12 }); sky.shadow.bias = -0.0004; sky.shadow.normalBias = 0.01; sky.shadow.radius = 6;
scene.add(sky, sky.target);
const bounce = new THREE.HemisphereLight(0xf3f1ec, 0xa49482, 0.9); scene.add(bounce);
const lamp = new THREE.PointLight(0xffe1c2, 0, 0, 2); lamp.position.set(0.4, 2.6, 2.2); scene.add(lamp);
const lampFill = new THREE.HemisphereLight(0xffe0bd, 0x6d5a48, 0); scene.add(lampFill);
// (the window as a broad source: its glow just inside the glass lights the reveals, the sill, the room — overcast white, a touch cool)
const winGlow = new THREE.PointLight(0xf2f4f7, 0, 0, 2); winGlow.position.set(0, 1.62, 0.32); scene.add(winGlow);
// (the snow outside throws the day up — the top reveal and the ceiling by the window lit from below: ~0,3 of the window's glow)
const snowUp = new THREE.PointLight(0xf4f6fa, 0, 0, 2); snowUp.position.set(0, 0.95, -0.15); scene.add(snowUp);
// the ceiling lamp: an opal globe Ø 250 (seen in the glass at night)
const shade = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 16), new THREE.MeshStandardMaterial({ color: 0xf4efe6, emissive: 0xffd9b0, emissiveIntensity: 0, roughness: 0.6 }));
shade.position.copy(lamp.position).add(new THREE.Vector3(0, -0.02, 0)); scene.add(shade);

const pano = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false }));
pano.rotation.y = +(q.get('panoYaw') || 1.9); pano.position.set(0, 1.6 - 1.7, -1);   // (its camera 1,7 m up — ours on the first floor stands about so)
scene.add(pano);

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
  const L = LOOP, vs = new Float32Array(SNOW_N), ws = new Float32Array(SNOW_N);
  for (let i = 0; i < SNOW_N; i++) { vs[i] = Math.max(1, Math.round(L * (0.35 + 0.45 * seed[i]) / 6)) * 6 / L; ws[i] = 2 * Math.PI * (2 + Math.floor(seed[i] * 6)) / L; }
  return { pts, m, step(t) { for (let i = 0; i < SNOW_N; i++) { const k = seed[i];
    let y = base[3 * i + 1] - t * vs[i]; y = -1 + ((((y + 1) % 6) + 6) % 6);
    p[3 * i] = base[3 * i] + Math.sin(t * ws[i] + k * 40) * 0.08;
    p[3 * i + 1] = y; } g.attributes.position.needsUpdate = true; } };
})();

let room, air, glass, stains, labels;
const state = { take: q.get('take') === 'right' ? 'right' : 'wrong', t: 0, hour: 12 };

// the hour → the light. December at ~55° N: light from ~8:30 to ~16:30, dusk ~40 min. day ∈ [0,1].
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the haze's colour: lit from behind by the day (a bright, slightly cool grey), at night by the room's lamp (warm, dimmer)
const fogCol = new THREE.Color();
function dew(t) { const d = state.dew || {}; fogCol.setRGB(0.93, 0.95, 0.97).multiplyScalar(0.12 + 0.88 * (state.day ?? 1)).add(new THREE.Color(0.42, 0.40, 0.36).multiplyScalar((state.lamp ?? 0) * (1 - (state.day ?? 1))));
  // (the drops' spark: by day from the window and the room, at night from the lamp — up and to the right of the close-up)
  const day = state.day ?? 1; LD.set(-0.35 + 0.64 * (1 - day), 0.55 - 0.06 * (1 - day), 0.75 + 0.07 * (1 - day)).normalize();
  glass.set({ ...d, t, fog: fogCol, fogA: 0.86, light: LD }); stains.set(state.stain || {});
  if (nightGlass) for (const m of nightGlass) m.material.reflectivity = 0.11 * (1 - day); }
const LD = new THREE.Vector3(); let nightGlass = null;
function setHour(h) {
  state.hour = h = ((h % 24) + 24) % 24;
  const day = smooth(8.0, 9.4, h) * (1 - smooth(15.6, 17.0, h));
  const lampOn = 1 - smooth(8.6, 9.4, h) * (1 - smooth(15.4, 16.2, h));   // (on before the light goes, off once the day's up)
  state.day = day; state.lamp = lampOn;
  sky.intensity = 3.0 * day; sky.castShadow = day > 0.05;
  bounce.intensity = 0.05 + 1.1 * day; winGlow.intensity = 5.5 * day; snowUp.intensity = 1.6 * day;
  if (room) for (const m of [...Object.values(room.M)]) if (m.userData?.env != null) m.envMapIntensity = m.userData.env * (0.06 + 0.94 * day);
  lamp.intensity = 64 * lampOn; lampFill.intensity = 0.12 * lampOn; shade.material.emissiveIntensity = 2.2 * lampOn;   // (800 lm ≈ 64 cd, 2700–3000 K)
  // (the panorama: at night a deep blue, the snow still faintly lit — a street lamp's spill, the sky's glow over a town)
  const c = new THREE.Color(0x0b1322).lerp(new THREE.Color(0xffffff), day); pano.material.color.copy(c).multiplyScalar(0.92);
  snow.m.color.set(day > 0.3 ? 0xffffff : 0xbfc9d8); snow.m.opacity = 0.35 + 0.55 * Math.max(day, 0.4 * lampOn);
  renderer.toneMappingExposure = 1.0;
}

// ---- the camera: the one plan (docs/films.md §9). The wide shot: the whole window, the sill, the radiator, a bit of the floor,
// from a little to the right and below the glass's middle (the sill's depth and its overhang seen)
const SHOTS = {
  wide: { pos: [1.95, 1.22, 2.62], at: [-0.06, 1.3, -0.1], fov: 46 },   // (three-quarters from the right: the air's paths seen in their section)
  close: { pos: [-0.1, 1.28, 0.42], at: [-0.47, 1.13, -0.27], fov: 40 },   // (the left sash's bottom-left corner, the reveal's corner, the sill below)
  sill: { pos: [0.62, 1.42, 1.05], at: [0.0, 0.9, -0.08], fov: 42 },
  under: { pos: [1.25, 0.98, 1.2], at: [0.05, 0.82, 0.05], fov: 40 },   // (low, from the front: the sill's underside, where the air is stopped)   // (the work: the sill from above and the front, its whole length)
};
function setShot(a, b = a, k = 0) {
  const A = SHOTS[a], B = SHOTS[b], e = k * k * (3 - 2 * k);
  camera.position.fromArray(A.pos).lerp(new THREE.Vector3().fromArray(B.pos), e);
  camera.fov = A.fov + (B.fov - A.fov) * e;
  camera.lookAt(new THREE.Vector3().fromArray(A.at).lerp(new THREE.Vector3().fromArray(B.at), e));
  camera.updateProjectionMatrix();
}
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  // (a wider screen than 9:16: keep the same horizontal view as the 9:16 frame — the film is framed for the phone)
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

async function boot() {
  const hdr = await new HDRLoader().loadAsync('assets/hdri/snowy_park_01_1k.hdr');
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer); scene.userData.env = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  const pt = await new THREE.TextureLoader().loadAsync('assets/backdrops/360/snowy_park_01_4k.jpg'); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8;
  pano.material.map = pt; pano.material.needsUpdate = true;
  room = await buildRoom(scene); air = buildAir(scene, W); glass = buildGlass(scene, room.glassRects); stains = buildStains(scene, W, room.glassRects, scene.userData.env);
  // the glass at night is a dark mirror of the room (the realist: 8–12 %, the lamp a spot in it): the room as seen from the window, taken
  // once with the lamp on; laid on the panes as an added reflection, strong only at night; the dew's haze drawn over it hides it where wet
  { const rt = new THREE.WebGLCubeRenderTarget(256), cc = new THREE.CubeCamera(0.05, 20, rt); cc.position.set(0, 1.5, -0.2); scene.add(cc);
    setHour(22); const hid = [air.group, ...glass.panes.map((p) => p.mesh), stains.group, pano, snow.pts]; hid.forEach((o) => (o.visible = false));
    room.root.traverse((o) => { if (o.material === room.M.glass) { o.userData.v = o.visible; o.visible = false; } });
    cc.update(renderer, scene);
    hid.forEach((o) => (o.visible = true)); room.root.traverse((o) => { if (o.material === room.M.glass) o.visible = o.userData.v; });
    nightGlass = room.glassRects.map((r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), new THREE.MeshBasicMaterial({ color: 0x000000, envMap: rt.texture, combine: THREE.AddOperation, reflectivity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z + 0.0003); m.renderOrder = 2; scene.add(m); return m; }); }
  labels = buildLabels(camera, canvas);
  { const top = W.sill.top, nose = W.sill.z1;
    labels.add('hot', { at: [0.3, W.rad.y0 + 0.5, 0.04], x: 0.06, dy: 0.0, title: 'Hot air', sub: '~40 °C', color: 'hot' });
    labels.add('sill', { at: [-0.5, top - 0.01, nose], x: 0.06, dy: -0.06, title: 'Blocked', sub: 'by a wide windowsill', color: 'white' });
    labels.add('room', { at: [0.02, top + 0.4, nose + 0.2], x: 0.06, dy: -0.12, title: 'Warm air', sub: 'goes to the room, not the glass', color: 'warm' });
    labels.add('cold', { at: [0.4, 1.55, W.glass[0]], x: 0.95, right: true, dy: -0.2, title: 'Cold glass', sub: '+3 °C at the bottom', color: 'cold' });
    labels.add('grille', { at: [0.2, top + 0.002, W.grille.z], x: 0.06, dy: 0.04, title: 'Grille', sub: '80 × 900 mm', color: 'white' });
    labels.add('onglass', { at: [-0.45, top + 0.5, W.glass[0] + 0.03], x: 0.06, dy: -0.1, title: 'Warm air on glass', sub: 'glass +17…+20 °C', color: 'warm' });
    labels.add('onglass2', { at: [-0.45, top + 0.5, W.glass[0] + 0.03], x: 0.06, dy: -0.1, title: 'Warm air on glass', sub: 'glass +17…+20 °C', color: 'warm' });
    labels.add('grille2', { at: [0.25, top + 0.004, W.grille.z], x: 0.06, dy: 0.12, title: 'A grille in the sill', sub: '80 × 900 mm', color: 'white' });
    labels.add('dry', { at: [0.3, 1.3, W.glass[0]], x: 0.95, right: true, dy: -0.22, title: 'Dry glass', sub: 'mold gone in 2 weeks', color: 'good' });
    // (the close-up: the left sash's bottom corner)
    const g0 = room.glassRects[0];
    labels.add('dew', { at: [g0.x0 + 0.16, g0.y0 + 0.24, g0.z], x: 0.94, right: true, dy: -0.12, title: 'Condensation', sub: '60 % of the glass', color: 'cooled' });
    labels.add('ice', { at: [g0.x0 + 0.012, g0.y0 + 0.012, g0.z], x: 0.94, right: true, dy: 0.1, title: 'Ice', sub: '−1 °C in the corner', color: 'cold' });
    labels.add('mold', { at: [W.win.x0 + 0.005, top + 0.05, W.frame.z1 + 0.05], x: 0.06, dy: 0.2, title: 'Mold', color: 'bad' }); }
  resize(); setShot('wide'); setHour(+(q.get('hour') || 12));
  document.getElementById('rz-load').remove();
  // (its buttons in English on a device not in Russian — the game's own dictionary)
  if (!/^(ru|be|uk|kk)\b/i.test(navigator.language || '')) { const EN = (await import('../i18n/en.js')).default; for (const b of document.querySelectorAll('#rz-ui button')) b.textContent = EN[b.textContent] || b.textContent; document.documentElement.lang = 'en'; }
  const ui = document.getElementById('rz-ui'); ui.hidden = !!q.get('offline');
  ui.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'back') { location.href = './'; return; }
    location.href = `?take=${b.dataset.take}`; });
  // the film at t: the clock, the camera, the dew, the stains, the arrows, the captions, the grille
  const film = (t) => { const S = stateAt(t, state.take); state.t = t; setHour(S.hour); setShot(...S.shot);
    Object.assign(state, { dew: S.dew, stain: S.stain, mix: S.mix, airA: S.airA, labels: S.labels, film: S }); room.grille.visible = S.grille > 0; room.grille.userData.slot.visible = S.grille > 0 || (S.slot ?? 0) > 0; room.grille.position.y = 0.14 * (S.grilleDrop || 0);
    snow.step(t); air.set(t, S.mix, S.airA); dew(t); renderer.render(scene, camera); labels.update(S.labels); };
  window.__rz = { film, SHOTS, ready: true, state, setHour, setShot, snow, get air() { return air; }, get glass() { return glass; }, get labels() { return labels; }, render: () => renderer.render(scene, camera), room, camera, scene, renderer, W,
    // (offline: the film's clock set by hand, one frame drawn)
    frame(t) { state.t = t; snow.step(t); air.set(t, state.mix ?? (state.take === 'right' ? 1 : 0), state.airA ?? 1); dew(t); renderer.render(scene, camera); labels.update(state.labels || {}); } };
  if (!q.get('offline')) { let t0 = performance.now(), started = false; const sound = buildSound();
    const loop = (now) => { const t = ((now - t0) / 1000) % LOOP; film(t); try { sound.step(t, state.take); } catch (e) { console.warn('sound', e); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    // (the buttons out of the picture while it plays — the owner films the screen; a tap brings them back for 3 s. The first tap also
    // starts the sound — a browser plays none before a touch — and the film again from its first frame, for a clean recording)
    let hide = setTimeout(() => (ui.hidden = true), 2500);
    addEventListener('pointerdown', (e) => { if (e.target.closest('#rz-ui')) return;
      if (!started) { started = true; sound.start(); t0 = performance.now(); ui.hidden = true; return; }
      ui.hidden = false; clearTimeout(hide); hide = setTimeout(() => (ui.hidden = true), 3000); }); }
}
boot().catch((e) => { document.getElementById('rz-load').textContent = 'Ошибка: ' + e.message; console.error(e); });
