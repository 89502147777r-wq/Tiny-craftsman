// A strip foundation by the player's own tools (440, the owner: «сможем ли мы сделать ленточный фундамент»): a ring and a bearing strip that joins it — dug, its
// boards, its cage; then cast, the boards off; then the walls on it
export const size = [640, 480];
export const init = () => { localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, m = 1 / SC, mm = m / 1000, O = tc.objects, t = tc.terrain, draw = tc.renderer.render, V = tc.camera.position.constructor; tc.renderer.render = () => {}; tc.settings.weather = 'clear';
  await (await import('/src/world/physics.js')).loadPhysics(); const OL = await import('/src/world/outlines.js'), { digPit } = await import('/src/tools/pitJob.js');
  const rest = async () => { for (let k = 0; k < 6000 && (tc.physJob || tc.physLoading || tc.busy()); k++) { if (tc.physLoading) await new Promise((r) => setTimeout(r, 20)); tc.simulate(1 / 30); if (k % 60 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  for (const o of O.all('outline')) O.remove(o.id);
  const X = 3.85 * m, Z = 2.85 * m, w = 400 * mm, id = O.add({ type: 'outline', kind: 'trench', pts: [[-X, -Z], [X, -Z], [X, Z], [-X, Z], [-X, -Z]], width: w, depth: Math.round(600 / SC) }).id;
  tc.setTool('mark'); const MT = tc.markTool; MT.setMode('trench'); tc.settings.trenchWidth = 400; MT.down(new V(0.6 * m, 0.1, -Z + 150 * mm)); MT.move(new V(0.6 * m, 0.1, Z - 150 * mm)); MT.up(); MT.finishTrench(); MT.setMode('edit'); MT.select(null);
  digPit(tc, O.get(id)); await rest(); tc.settings.slab = 400; tc.formTool.formAround(O.get(id)); await rest(); tc.rebarTool.cageIn(O.get(id)); await rest();
  window.__bare = () => { for (const f of [...O.all('form'), ...O.all('cage')]) O.remove(f.id); };
  window.__cast = () => { const o = O.get(id); for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) { const i = iz * t.nx + ix; if (OL.contains(o, t.toWorldX(ix), t.toWorldZ(iz))) { t.conc[i] = 0.1 + 200 * mm - t.nat[i] - t.loose[i]; t.cTime[i] = tc.clock - 5000; t.cSm[i] = 1; t.cBase[i] = 0; t.cY[i] = 0; } } t.cActive = null; t.markAll(); for (const f of O.all('form')) O.remove(f.id); window.__cast = () => {}; };
  const CH = await import('/src/core/clientHouse.js'); window.__walls = () => { window.__cast(); const p = { cx: 0, cz: 0, a: 8, b: 6, courses: 5, inner: [{ id: 'i1', x: 0.6, from: -2.7, to: 2.7 }], ops: [{ side: 'n', at: 2, w: 1000, h: 2277, sill: 0 }] }, P = CH.housePieces(p, t.heightAt(-X, 0)); for (const q of [...P.dpc, ...P.units]) O.add(q); };
  tc.setTool('orbit'); tc.renderer.render = draw; for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  return { all: [0, 0.1, 0], side: [-1.6 * m, 0.1 - 150 * mm, -Z], tee: [0.6 * m, 0.1, -Z], corner: [-X, 0.1, Z] };
}
export const views = [
  { name: 'boards and cage, the whole', at: 'all', yaw: 0.6, pitch: 0.8, dist: 13 },
  { name: 'boards and cage, the strips meet', at: 'tee', yaw: 0.5, pitch: 0.9, dist: 2.6 },
  { name: 'boards and cage, a corner', at: 'corner', yaw: -0.7, pitch: 0.7, dist: 3 },
  { name: 'the trench wall', at: 'side', yaw: 0, pitch: 0.75, dist: 1.5, before: 'bare' },
  { name: 'cast, the whole', at: 'all', yaw: 0.6, pitch: 0.8, dist: 13, before: 'cast' },
  { name: 'cast, the strips meet', at: 'tee', yaw: 0.5, pitch: 0.7, dist: 3, before: 'cast' },
  { name: 'walls on it', at: 'all', yaw: 0.6, pitch: 0.6, dist: 13, before: 'walls' },
];
