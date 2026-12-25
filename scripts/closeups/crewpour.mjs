// The concrete crew on a slab (452): the plate's strips on the sand, the concrete where the stream falls, the poker, the rule; the crew at three times its pace too
export const size = [760, 520];
export const init = () => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, m = 1 / (await import('/src/config.js')).MODEL_SCALE, O = tc.objects, draw = tc.renderer.render; tc.renderer.render = () => {}; tc.settings.weather = 'clear'; if (tc.warming) await tc.warming; await (await import('/src/world/physics.js')).loadPhysics();
  document.querySelector('.lv-buy .lv-main')?.click(); tc.levels.setPlan({ kind: 'house', a: 10, b: 8, n: 1, roof: 'gable' }); tc.levels.show(false); tc.levels.refresh(true); const C = tc.crews; window.__hired = C.hire('concrete', 1);
  let said = null, n = 0, held = null; const run = async (stop) => { delete C.update; if (held) { delete held.update; held = null; } tc.renderer.render = () => {}; for (let i = 0; C.rec && i < 30000 && !stop(); i++) { tc.simulate(1 / 30); n++; if (i % 40 === 0) await new Promise((r) => setTimeout(r, 0)); if (C.now !== said) { console.log('#', said, n, C.err || ''); said = C.now; n = 0; } } tc.renderer.render = draw; C.update = () => {}; if (tc.physJob) { held = tc.physJob; held.update = () => {}; } };
  // (a step of the job, by its number from the end or the start, and how far it is)
  const at = (re, u) => () => re.test(C.now || '') && !!tc.physJob?.steps && (() => { const J = tc.physJob, T = J.steps.reduce((s, q) => s + q[0], 0), d = J.steps.slice(0, J.k).reduce((s, q) => s + q[0], 0) + J.t; return d / T >= u; })();
  const F = (u) => () => run(at(/^(Песчаная|A sand)/, u)), P = (u) => () => run(at(/^(Льют бетон|Pouring the concrete)/, u));
  const slow = F(0.45); window.__sand = async () => { await slow(); if (tc.physJob) tc.physJob.rate = 3; await F(0.75)(); }; window.__p1 = P(0.12); window.__p2 = P(0.3); window.__p3 = P(0.5); window.__vib = P(0.66); window.__rule = P(0.9);
  tc.setTool('orbit'); tc.renderer.render = draw; const o = O.all('outline')[0]; return { all: [(o.x0 + o.x1) / 2, 0.05, (o.z0 + o.z1) / 2] };
}
export const views = [
  { name: 'plate', at: 'all', yaw: 0.6, pitch: 0.75, dist: 17, before: 'sand' },
  { name: 'pour 1', at: 'all', yaw: 0.6, pitch: 0.75, dist: 8, before: 'p1' },
  { name: 'pour 2', at: 'all', yaw: 0.6, pitch: 0.75, dist: 17, before: 'p2' },
  { name: 'pour 3', at: 'all', yaw: 0.6, pitch: 0.75, dist: 17, before: 'p3' },
  { name: 'poker', at: 'all', yaw: 0.6, pitch: 0.75, dist: 17, before: 'vib' },
  { name: 'rule', at: 'all', yaw: 0.6, pitch: 0.75, dist: 17, before: 'rule' },
];
