// The plot by hired hands (431): the crews' fence, pool and garden before a finished small house on its lot — what they lay out
// themselves (crewYard.js: where the pool goes, the path to the door, the car's stand behind the gate, the trees)
export const size = [640, 480];
export const init = () => { localStorage.setItem('tc-slot', 'l1'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, m = 1 / SC, O = tc.objects;
  const l = tc.levels, P = await import('/src/core/projects.js'), C = await import('/src/core/clientHouse.js'), draw = tc.renderer.render; tc.renderer.render = () => {};
  document.querySelector('.lv-buy .lv-main')?.click(); l.projects(); document.querySelector(`[data-p=${window.__proj || 'a2'}]`).click(); O.update(tc.budget.rec.id, { money: 300000 });
  const p = P.projectOf(tc); C.clientHouse(tc, p); O.add({ type: 'window', key: 'door1', x: 0, z: (p.cz - p.b / 2) * m, w: 1000, h: 2277, y: 0.1 }); tc.wallView.dirty = true;
  for (let i = 0; i < 30; i++) { tc.simulate(1 / 30); if (i % 5 === 0) await new Promise((r) => setTimeout(r, 10)); }
  const rf = l.refresh.bind(l); l.refresh = (x) => { rf(x); if (l.st) { l.st.poured = true; l.st.open.ok = l.st.roof.ok = true; } }; l.refresh(true);
  for (const k of ['fence', 'pool', 'garden']) { if (!tc.crews.hire(k, 1, k === 'fence' ? 'slat' : undefined)) continue; for (let i = 0; tc.crews.rec && i < 9000; i++) { tc.simulate(1 / 30); if (i % 40 === 0) await new Promise((r) => setTimeout(r, 0)); } }
  for (let i = 0; i < 60; i++) { tc.simulate(1 / 30); await new Promise((r) => setTimeout(r, 20)); } tc.renderer.render = draw;
  const r = O.all('pool')[0], c = r && (await import('/src/world/pool.js')).PW(r, r.L / 2, r.W / 2), g = 0.1; window.__ubox = { n: O.all('plant').map((q) => [q.kind, +(q.x * SC).toFixed(1), +(q.z * SC).toFixed(1)]), pool: c?.map((v) => +(v * SC).toFixed(1)), paths: O.all('path').map((q) => q.W) };
  return { all: [0, g, 0], pool: [c[0], g, c[1]], door: [1 * m, g, -7 * m], gate: [1 * m, g + 0.05, -12.1 * m], tree: [-9 * m, g, -8 * m] };
}
const ALL = [
  { name: 'from above, the street at the bottom', at: 'all', yaw: Math.PI, pitch: 1.35, dist: 38 },
  { name: 'from the street', at: 'gate', yaw: Math.PI - 0.5, pitch: 0.35, dist: 22 },
  { name: 'the pool', at: 'pool', yaw: 0.6, pitch: 0.6, dist: 13 },
  { name: 'the path to the door', at: 'door', yaw: Math.PI - 0.4, pitch: 0.55, dist: 10 },
  { name: 'the gate and the wicket from inside', at: 'gate', yaw: 0.3, pitch: 0.35, dist: 10 },
  { name: 'the planting', at: 'tree', yaw: Math.PI + 0.5, pitch: 0.4, dist: 11 },
];
// (VIEWS=0,2 — only these)
export const views = process.env.VIEWS ? process.env.VIEWS.split(',').map((i) => ALL[+i]) : ALL;
