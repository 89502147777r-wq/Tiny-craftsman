// A house and a garage of the player's own, by hired crews (437): the garage beside the house, the gravel ramp up to its gate, the gate in its masonry
export const size = [640, 480];
export const init = () => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, m = 1 / (await import('/src/config.js')).MODEL_SCALE, O = tc.objects, l = tc.levels, draw = tc.renderer.render; tc.renderer.render = () => {}; tc.settings.weather = 'clear';
  document.querySelector('.lv-buy .lv-main')?.click();
  for (const q of [{ kind: 'house', a: 7, b: 6, n: 1, roof: 'gable' }, { kind: 'garage', a: 4, b: 6, roof: 'gable' }]) { l.setPlan(q); for (const k of ['concrete', 'mason', 'roof', 'window']) { l.refresh(true); if (!tc.crews.hire(k, 1)) continue; for (let i = 0; tc.crews.rec && i < 60000; i++) { if (tc.physLoading || /Едет|Везут|on its way/.test(tc.crews.now || '')) { await new Promise((r) => setTimeout(r, 30)); if (!tc.physLoading) tc.simulate(1 / 30); if (tc.physJob) tc.crews.now = null; continue; } tc.simulate(1 / 30); if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0)); } } }
  l.show(false); for (let i = 0; i < 40; i++) { tc.simulate(1 / 30); await new Promise((r) => setTimeout(r, 20)); } tc.renderer.render = draw;
  const [H, G] = O.all('project'), B = G.own.b / 2; window.__ubox = O.all('project').map((p) => [p.own.kind, +(p.x / m).toFixed(2), +(p.z / m).toFixed(2)]);
  return { both: [(H.x + G.x) / 2, 0.1, G.z], gate: [G.x, 0.12, G.z - B * m], ramp: [G.x, 0.03, G.z - (B + 0.8) * m], front: [H.x, 0.15, H.z - 3 * m] };
}
export const views = [
  { name: 'both, from the street', at: 'both', yaw: Math.PI - 0.35, pitch: 0.35, dist: 21 },
  { name: 'both, from above', at: 'both', yaw: Math.PI, pitch: 1.2, dist: 26 },
  { name: 'the garage gate and the ramp', at: 'gate', yaw: Math.PI - 0.5, pitch: 0.3, dist: 9 },
  { name: 'the ramp close, from the side', at: 'ramp', yaw: Math.PI / 2 + 0.35, pitch: 0.18, dist: 4.5 },
  { name: 'the ramp from above', at: 'ramp', yaw: Math.PI, pitch: 0.95, dist: 6 },
  { name: 'the house front', at: 'front', yaw: Math.PI + 0.4, pitch: 0.25, dist: 12 },
];
