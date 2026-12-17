import * as THREE from 'three';
import { buildRoom, W } from './room.js';
import { buildAir } from './air.js';
import { buildGlass } from './glass.js';
import { buildStains } from './stains.js';
import { buildLabels } from './labels.js';
import { stateAt, DUR } from './film.js';
import { WINDOWS_SOUND } from './sound.js';

// Series 1 «Разрез: потеют окна» (docs/ideas/razrez.md): the room's corner with the window, its dew, its mould, the grille in the sill.
// The shell (main.js) gives the renderer, the light, the panorama, the snow, the HUD, the record; this gives the scene and its film.
export const series = { id: 'windows', DUR, stateAt, sound: WINDOWS_SOUND, file: 'tiny-craftsman-razrez-windows.mp4' };

// ctx: { scene, renderer, camera, state, setLight, outdoor: [what the cube of the night glass leaves out] }
export async function buildScene(ctx) {
  const { scene, renderer, camera, state, setLight } = ctx;
  const room = await buildRoom(scene), air = buildAir(scene, W), glass = buildGlass(scene, room.glassRects), stains = buildStains(scene, W, room.glassRects, scene.userData.env);
  // the glass at night is a dark mirror of the room (the realist: 8–12 %, the lamp a spot in it): the room as seen from the window, taken
  // once with the lamp on; laid on the panes as an added reflection, strong only at night; the dew's haze drawn over it hides it where wet
  let nightGlass;
  { const rt = new THREE.WebGLCubeRenderTarget(256), cc = new THREE.CubeCamera(0.05, 20, rt); cc.position.set(0, 1.5, 0.6); scene.add(cc);
    setLight(0); const hid = [air.group, ...glass.panes.map((p) => p.mesh), stains.group, ...ctx.outdoor]; hid.forEach((o) => (o.visible = false));
    room.root.traverse((o) => { if (o.material === room.M.glass) { o.userData.v = o.visible; o.visible = false; } });
    cc.update(renderer, scene);
    hid.forEach((o) => (o.visible = true)); room.root.traverse((o) => { if (o.material === room.M.glass) o.visible = o.userData.v; });
    nightGlass = room.glassRects.map((r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), new THREE.MeshBasicMaterial({ color: 0x000000, envMap: rt.texture, combine: THREE.AddOperation, reflectivity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z + 0.0003); m.renderOrder = 2; scene.add(m); return m; }); }
  const labels = buildLabels(camera);
  { const g0 = room.glassRects[0], top = W.sill.top;
    labels.add('dew', { at: [g0.x0 + 0.2, g0.y0 + 0.3, g0.z], x: 0.94, right: true, dy: -0.1, title: 'Condensation', sub: '60 % of the glass', color: 'cooled' });
    labels.add('mold', { at: [W.win.x0 + 0.01, top + 0.04, W.frame.z1 + 0.03], x: 0.06, dy: 0.12, title: 'Mold', color: 'bad' }); }
  // the haze's colour: lit from behind by the day (a bright, slightly cool grey), at night by the room's lamp (neutral-warm, dimmer)
  const fogCol = new THREE.Color(), LD = new THREE.Vector3();
  function dew(t, S) { const d = S.dew || {}, day = state.day ?? 1;
    fogCol.setRGB(0.93, 0.95, 0.97).multiplyScalar(0.12 + 0.88 * day).add(new THREE.Color(0.42, 0.40, 0.36).multiplyScalar((state.lamp ?? 0) * (1 - day)));
    LD.set(-0.35 + 0.64 * (1 - day), 0.55 - 0.06 * (1 - day), 0.75 + 0.07 * (1 - day)).normalize();
    glass.set({ ...d, t, fog: fogCol, fogA: 0.86, light: LD }); stains.set(S.stain || {});
    for (const m of nightGlass) m.material.reflectivity = 0.09 * (1 - day); }
  // the film's state at t on the scene (after the light): the grille, the arrows, the dew, the stains
  function apply(S, t) {
    Object.assign(state, { dew: S.dew, stain: S.stain });
    room.grille.visible = S.grille > 0; room.grille.userData.slot.visible = S.slot > 0; room.grille.position.y = 0.14 * (S.grilleDrop || 0);
    air.set(t, S.mix, S.airA); dew(t, S);
  }
  return { apply, labels, envMats: Object.values(room.M), expose: { room, air, glass, stains, W } };
}
