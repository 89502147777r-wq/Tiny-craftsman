// The row of town houses (446): the player's first section with the crew going on from it, the walls up, the row under its roof with its windows — from the street and the yard
export const size = [760, 460];
export const init = () => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 6, k: 6, top: 6, site: null, sold: Array.from({ length: 5 }, (_, i) => ({ n: i + 1, k: 1, price: 1, profit: 1, stars: 3 })) })); localStorage.setItem('tc-slot', 'c6'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, l = tc.levels, O = tc.objects, C = tc.crews, M = 1 / 10.4651, $ = (q) => document.querySelector(q), P = await import('/src/core/projects.js'), CH = await import('/src/core/clientHouse.js'), draw = tc.renderer.render;
  tc.renderer.render = () => {}; tc.settings.weather = 'clear'; await (await import('/src/world/physics.js')).loadPhysics(); $('.lv-pick .lv-main').click(); l.projects(); $('[data-p=r1]').click(); l.show(false); const p = P.projectOf(tc);
  CH.clientHouse(tc, { ...p, courses: 1, ops: [], belt: false, roof: null, storeys: 1, floors: null, inner: null, wells: null }); for (const u of [...O.all('unit'), ...O.all('dpc')]) O.remove(u.id);
  const Q = C.pieces(p, []), x1 = (p.cx - 3.05 + 0.16) * M; for (const u of [...Q.units, ...Q.lintels].filter((u) => u.row < 100 && u.p[0] < x1)) O.add({ ...u }); tc.wallView.dirty = true;
  const run = async (kind, stop) => { if (!C.rec) C.hire(kind, 1); C.fast = true; for (let i = 0; C.rec && i < 60000 && !stop?.(); i++) { if (tc.physLoading || /Едет|Везут|on its way/.test(C.now || '')) { await new Promise((r) => setTimeout(r, 40)); } tc.simulate(1 / 30); if (i % 200 === 0) await new Promise((r) => setTimeout(r, 0)); } console.log('#', kind, C.now, C.err || ''); };
  if (window.__half) { await run('mason', () => O.all('unit').filter((u) => u.row === 5 && u.p[0] > x1).length > 5); C.update = () => {}; if (tc.physJob) tc.physJob.finish?.(); }
  else { await run('mason'); await run('roof'); await run('window'); await run('facade'); const K = await import('/src/world/openingKits.js'); await K.kitsPending(); for (let i = 0; i < 60; i++) tc.simulate(1 / 30); }
  tc.setTool('orbit'); tc.renderer.render = draw; return { all: [p.cx * M, 0.28, p.cz * M], door: [(p.cx + 1.75) * M, 0.15, (p.cz - 4.5) * M], near: [(p.cx + 1.95) * M, 0.27, (p.cz - 4.6) * M], joint: [(p.cx + 3.05) * M, 0.25, (p.cz - 4.6) * M], edge: [(p.cx + 9.2) * M, 0.75, (p.cz + 4.5) * M], canopy: [(p.cx + 1.75) * M, 0.37, (p.cz - 5) * M] };
}
export const views = [
  { name: 'from the street', at: 'all', yaw: Math.PI - 0.45, pitch: 0.28, dist: 27 },
  { name: 'from the yard', at: 'all', yaw: 0.5, pitch: 0.5, dist: 28 },
  { name: 'a section', at: 'door', yaw: Math.PI - 0.25, pitch: 0.12, dist: 10 },
  { name: 'the door, its canopy and number', at: 'near', yaw: Math.PI - 0.5, pitch: 0.02, dist: 4.5 },
  { name: 'the joint of two colours', at: 'joint', yaw: Math.PI - 0.3, pitch: 0.05, dist: 3 },
  { name: 'the edge of the roof over the plaster', at: 'edge', yaw: -0.6, pitch: 0.5, dist: 3 },
  { name: 'the canopy from the side', at: 'canopy', yaw: Math.PI + 1.1, pitch: -0.05, dist: 4 },
];
