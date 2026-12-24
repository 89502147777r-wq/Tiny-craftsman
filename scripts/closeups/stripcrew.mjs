// The concrete crew on a strip foundation and the floor between its strips (441): the rammer in the trench, the concrete running, the floor's layers one after
// another, the finished floor and its joint by the strip
export const size = [640, 480];
export const init = () => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, m = 1 / SC, O = tc.objects, draw = tc.renderer.render; tc.renderer.render = () => {}; tc.settings.weather = 'clear'; await (await import('/src/world/physics.js')).loadPhysics();
  document.querySelector('.lv-buy .lv-main')?.click(); for (const o of O.all('outline')) O.remove(o.id); tc.levels.setPlan({ kind: 'house', a: 7.5, b: 6, n: 1, roof: 'flat', base: 'strip' }); tc.levels.show(false); const ol = O.all('outline')[0], C = tc.crews; C.hire('concrete', 1);
  let said = null, t0 = performance.now(), n = 0; const run = (stop) => { delete C.update; if (tc.physJob) delete tc.physJob.update; tc.renderer.render = () => {}; for (let i = 0; C.rec && i < 30000 && !stop(); i++) { tc.simulate(1 / 30); n++; if (C.now !== said) { console.log('#', said, n, Math.round(performance.now() - t0), C.err || ''); said = C.now; n = 0; t0 = performance.now(); } } tc.renderer.render = draw; C.update = () => {}; if (tc.physJob) tc.physJob.update = () => {}; }, job = (re, u) => () => re.test(C.now || '') && tc.physJob && tc.physJob.steps && (() => { const J = tc.physJob, T = J.steps.reduce((s, q) => s + q[0], 0), d = J.steps.slice(0, J.k).reduce((s, q) => s + q[0], 0) + J.t; return d / T >= u; })();
  window.__ram = () => run(job(/rammed down/, 0.62)); window.__pour = () => run(job(/Pouring the concrete/, 0.3)); window.__dug = () => run(() => /^Sand/.test(C.now || '')); window.__grav = () => run(job(/^Gravel under.*part 2/, 0.75)); window.__film = () => run(() => O.all('floor')[0]?.film); window.__xps = () => run(job(/second layer/, 0.5)); window.__mesh = () => run(() => /Pouring the floor/.test(C.now || '')); window.__floor = () => run(job(/Pouring the floor/, 0.3)); window.__done = () => run(() => false);
  const [X, Z] = [ol.more[0][0][0], ol.pts[0][1]]; tc.setTool('orbit'); tc.renderer.render = draw;
  return { all: [(ol.pts[0][0] + ol.pts[1][0]) / 2, 0.1, (ol.pts[0][1] + ol.pts[2][1]) / 2], side: [(ol.pts[0][0] + X) / 2, 0.1, Z], tee: [X, 0.115, Z], in: [(ol.pts[0][0] + X) / 2, 0.1, Z + 1.2 * m] };
}
export const views = [
  { name: 'rammer in the trench', at: 'side', yaw: 0.5, pitch: 0.6, dist: 6, before: 'ram' },
  { name: 'concrete into the trench', at: 'all', yaw: 0.6, pitch: 0.75, dist: 13, before: 'pour' },
  { name: 'soil taken off in the fields', at: 'all', yaw: 0.6, pitch: 0.75, dist: 12, before: 'dug' },
  { name: 'gravel rammed', at: 'all', yaw: 0.6, pitch: 0.75, dist: 12, before: 'grav' },
  { name: 'film up the strips', at: 'in', yaw: 0.6, pitch: 0.6, dist: 4.5, before: 'film' },
  { name: 'boards, the second layer', at: 'all', yaw: 0.6, pitch: 0.75, dist: 11, before: 'xps' },
  { name: 'mesh', at: 'in', yaw: 0.6, pitch: 0.6, dist: 4, before: 'mesh' },
  { name: 'pouring the floor', at: 'all', yaw: 0.6, pitch: 0.7, dist: 11, before: 'floor' },
  { name: 'done', at: 'all', yaw: 0.6, pitch: 0.75, dist: 12, before: 'done' },
  { name: 'done, the joint by the strips', at: 'tee', yaw: 0.6, pitch: 0.7, dist: 2.2 },
];
