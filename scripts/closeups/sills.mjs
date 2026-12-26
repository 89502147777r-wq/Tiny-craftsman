// the bottom beams on the screw piles (455): each stage caught in the middle, then the base done
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects, T = await import('three'), K = (await import('/src/config.js')).MODEL_SCALE;
  for (const r of O.all()) O.remove(r.id);
  const sim0 = tc.simulate, R = tc.renderer, quiet = (n) => { const r = R.render; R.render = () => {}; for (let i = 0; i < n; i++) sim0(1 / 30); R.render = r; };
  const S = tc.sillTool, P = tc.spileTool, v = (x, z) => new T.Vector3(x / K, tc.terrain.heightAt(x / K, z / K), z / K), st = (s) => { tc.settings.slStage = s; tc.applySettings(); };
  tc.settings.slW = 150; P.setOut(P.plan(v(-3, -2.5), v(3, 2.5))); for (const r of O.all('spile')) O.update(r.id, { stage: 4 }); tc.setTool('sill'); st('beam');
  const g = () => S.plan()[0], add = (p) => { const { type, d, c, s0, s1, y, w, h, low, cuts } = p; O.add(type === 'sill' ? { type, d, c, s0, s1, y, w, low, cuts } : { type, d, c, s0, s1, y, h }); }, hold = () => { tc.physJob.update = () => {}; };
  const front = O.all('spile').sort((a, b) => b.z - a.z || b.x - a.x)[0], clear = () => { tc.physJob?.abort(); tc.ui.hideMeasure?.(); for (const t of ['sill', 'joist']) for (const r of O.all(t)) O.remove(r.id); };
  const go = (s, it, t) => { st(s); S.work([it]); quiet(Math.round(t * 30)); hold(); };
  window.__pad = () => { clear(); for (const r of O.all('spile')) O.update(r.id, { pad: r !== front, lag: false }); go('pad', O.get(front.id), 1.15); };
  window.__lift = () => { clear(); for (const r of O.all('spile')) O.update(r.id, { pad: true, lag: false }); for (const p of g().pieces.filter((p) => p.low && p.c < 0)) add(p); go('beam', g().pieces.find((p) => p.low && p.c > 1 / K), 1.5); };
  window.__drop = () => { clear(); for (const r of O.all('spile')) O.update(r.id, { pad: true, lag: false }); for (const p of g().pieces.filter((p) => p.low)) add(p); go('beam', g().pieces.find((p) => !p.low && p.c > 0 && p.s1 > 2 / K), 2.9); };
  window.__fix = () => { clear(); for (const r of O.all('spile')) O.update(r.id, { pad: true, lag: false }); for (const p of g().pieces) add(p); O.update(O.all('spile')[0].id, { lag: true }); go('fix', O.get(front.id), 2 * 0.7 + 0.5 + 0.45); };
  window.__joist = () => { clear(); for (const p of g().pieces) add(p); for (const r of O.all('spile')) O.update(r.id, { pad: true, lag: true }); const J = g().joists.filter((j) => j.s0 > 0).sort((a, b) => b.c - a.c); for (const j of g().joists) if (!J.slice(0, 3).includes(j)) add(j); add(J[0]); go('joist', J[1], 4.1); };
  window.__done = () => { clear(); for (const p of g().pieces) add(p); for (const j of g().joists) add(j); for (const r of O.all('spile')) O.update(r.id, { pad: true, lag: true }); st('del'); quiet(3); };
  window.__cut = () => { clear(); for (const r of O.all('spile')) O.update(r.id, { stage: 1, pad: false, lag: false }); tc.setTool('spile'); tc.settings.spStage = 'cut'; tc.applySettings(); P.work([O.get(front.id)]); quiet(61); hold(); };
  const y = front.top, a = (dy, x = front.x, z = front.z) => [x, y + dy / K, z];
  // (the grinder's model on its way: nothing drawn meanwhile)
  P.status(); { const r = R.render; R.render = () => {}; await new Promise((q) => setTimeout(q, 4000)); R.render = r; }
  return { corner: a(0.05), under: a(-0.08), side: a(-0.1, 0, front.z), all: a(-0.2, 0, 0), joist: a(0.1, front.x - 1 / K, front.z - 1.2 / K) };
}
export const views = [
  { name: 'waterproofing', at: 'corner', yaw: 0.6, pitch: 0.4, dist: 1.3, before: 'pad' },
  { name: 'a timber lifted', at: 'side', yaw: 0.5, pitch: 0.3, dist: 6.5, before: 'lift' },
  { name: 'into the laps', at: 'corner', yaw: 0.7, pitch: 0.4, dist: 1.8, before: 'drop' },
  { name: 'lag screws from below', at: 'under', yaw: 0.6, pitch: -0.05, dist: 1.5, before: 'fix' },
  { name: 'a joist into its hangers', at: 'joist', yaw: 0.6, pitch: 0.45, dist: 3, before: 'joist' },
  { name: 'corner done', at: 'corner', yaw: 0.7, pitch: 0.35, dist: 1.5, before: 'done' },
  { name: 'the base done', at: 'all', yaw: 0.6, pitch: 0.45, dist: 11, before: 'done' },
  { name: 'the grinder', at: 'under', yaw: 0.9, pitch: 0.25, dist: 1.2, before: 'cut' },
];
