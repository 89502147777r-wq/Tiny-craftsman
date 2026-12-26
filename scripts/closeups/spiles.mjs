// Screw piles (454): the whole field, a pile being screwed in, cut, filled, its head welded and finished.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects, T = await import('three'), K = (await import('/src/config.js')).MODEL_SCALE;
  for (const r of O.all()) O.remove(r.id);
  // (the job's steps not drawn: a frame of swiftshader is seconds)
  const sim0 = tc.simulate, R = tc.renderer, quiet = (n) => { const r = R.render; R.render = () => {}; for (let i = 0; i < n; i++) sim0(1 / 30); R.render = r; };
  tc.setTool('spile'); const S = tc.spileTool, v = (x, z) => new T.Vector3(x / K, tc.terrain.heightAt(x / K, z / K), z / K), st = (s) => { tc.settings.spStage = s; tc.applySettings(); };
  S.setOut(S.plan(v(-4, -3), v(4, 3))); const L = S.all().sort((a, b) => b.z - a.z || a.x - b.x), q = L[1];
  const go = (s, t, fresh = {}) => { tc.physJob?.abort(); for (const r of L) O.update(r.id, { stage: { screw: 0, cut: 1, fill: 2, head: 3 }[s], ...fresh }); st(s); S.work([O.get(q.id)]); quiet(Math.round(t * 30)); tc.physJob.update = () => {}; };
  window.__pegs = () => { quiet(2); };
  window.__stand = () => { for (const r of L.slice(5)) O.update(r.id, { stage: 1 }); st('screw'); S.work([O.get(q.id)]); quiet(84); tc.physJob.update = () => {}; };
  window.__cut = () => go('cut', 2.2); window.__fill = () => go('fill', 2); window.__head = () => go('head', 2.9);
  window.__done = () => { tc.physJob?.abort(); for (const r of L) O.update(r.id, { stage: 4 }); st('mark'); quiet(2); };
  window.__drop = () => go('cut', 4.2);
  window.__start = () => { tc.physJob?.abort(); for (const r of L) O.update(r.id, { stage: 0 }); st('screw'); S.work([O.get(q.id)]); quiet(40); tc.physJob.update = () => {}; };
  const a = (y, r = q) => [r.x, r.g + y / K, r.z];
  return { all: [0, q.g, 0], pile: a(1.1), top: a(0.4), foot: a(0.2) };
}
export const views = [
  { name: 'pegs and cord', at: 'all', yaw: 0.6, pitch: 0.55, dist: 15, before: 'pegs' },
  { name: 'screwed in', at: 'pile', yaw: 0.5, pitch: 0.25, dist: 7, before: 'stand' },
  { name: 'cut', at: 'top', yaw: 0.5, pitch: 0.4, dist: 1.6, before: 'cut' },
  { name: 'fill', at: 'top', yaw: 0.2, pitch: 0.4, dist: 2, before: 'fill' },
  { name: 'weld', at: 'top', yaw: 0.6, pitch: 0.15, dist: 1.4, before: 'head' },
  { name: 'head', at: 'top', yaw: 0.6, pitch: 0.35, dist: 1.2, before: 'done' },
  { name: 'field done', at: 'all', yaw: 0.6, pitch: 0.35, dist: 13, before: 'done' },
  { name: 'starter hole', at: 'foot', yaw: 0.5, pitch: 0.5, dist: 3, before: 'start' },
  { name: 'offcut', at: 'foot', yaw: 0.5, pitch: 0.5, dist: 2.2, before: 'drop' },
];
