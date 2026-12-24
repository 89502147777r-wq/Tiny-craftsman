// The ground by a crew's slab (438): the garage's and the house's corners and sides, and a slab cast by hand in its boards — no pits left between the concrete and the soil
export const size = [640, 480];
export const init = () => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, m = 1 / SC, O = tc.objects, t = tc.terrain, l = tc.levels, draw = tc.renderer.render; tc.renderer.render = () => {}; tc.settings.weather = 'clear';
  document.querySelector('.lv-buy .lv-main')?.click(); const out = {}, steps = [];
  // (the ground round the slab: by rings 1…8 cells off its concrete — how far under the ground 0,6 m out)
  const ring = (o) => { const mm = 1000 * SC, X0 = Math.min(o.x0, o.x1), X1 = Math.max(o.x0, o.x1), Z0 = Math.min(o.z0, o.z1), Z1 = Math.max(o.z0, o.z1), h = (x, z) => { const i = t.index(x, z); return (t.nat[i] + t.loose[i] + t.conc[i]) * mm; }, far = 0.8 * m, r = {};
    for (const [k, f] of Object.entries({ west: (d, s) => [X0 - d, Z0 + (Z1 - Z0) * s], east: (d, s) => [X1 + d, Z0 + (Z1 - Z0) * s], south: (d, s) => [X0 + (X1 - X0) * s, Z0 - d], north: (d, s) => [X0 + (X1 - X0) * s, Z1 + d], nw: (d) => [X0 - d * 0.71, Z0 - d * 0.71], ne: (d) => [X1 + d * 0.71, Z0 - d * 0.71], sw: (d) => [X0 - d * 0.71, Z1 + d * 0.71], se: (d) => [X1 + d * 0.71, Z1 + d * 0.71] }))
      r[k] = [-0.1, 0.01, 0.04, 0.07, 0.1, 0.13, 0.17, 0.21, 0.26, 0.32, 0.4, 0.5, 0.6].map((d) => { const S = k.length > 2 ? [0.1, 0.3, 0.5, 0.7, 0.9] : [0.5]; return Math.round(Math.min(...S.map((s) => h(...f(d * m, s)) - t.orig[t.index(...f(far, s))] * mm))); });
    return r; };
  const run = async (watch) => { let was = ''; for (let i = 0; tc.crews.rec && i < 40000; i++) { if (tc.physLoading || /Едет|Везут|on its way/.test(tc.crews.now || '')) { await new Promise((r) => setTimeout(r, 30)); if (!tc.physLoading) tc.simulate(1 / 30); if (tc.physJob) tc.crews.now = null; continue; } if (tc.crews.now !== was && !tc.physJob) { was = tc.crews.now; if (watch) steps.push([was, watch()]); } tc.simulate(1 / 30); if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  for (const q of [{ kind: 'garage', a: 4, b: 6, roof: 'gable' }, { kind: 'house', a: 7, b: 6, n: 1, roof: 'gable' }]) { l.setPlan(q); const o = O.all('outline').at(-1); l.refresh(true); if (tc.crews.hire('concrete', 1)) await run(q.kind === 'garage' ? () => { const r = ring(o); return [r.nw.join(' '), r.west.join(' ')]; } : null); out[q.kind] = ring(o); out[q.kind + 'O'] = [o.x0, o.z0, o.x1, o.z1].map((v) => +(v / m).toFixed(2)); }
  l.show(false); for (let i = 0; i < 30; i++) tc.simulate(1 / 30); tc.renderer.render = draw; window.__ubox = { steps, ...out };
  const o = O.all('outline').find((q) => Math.abs(Math.abs(q.x1 - q.x0) / m - 4.1) < 0.2) || O.all('outline')[0], hy = O.all('outline').find((q) => q !== o) || o;
  return { a: [o.x0, 0.1, o.z1], b: [o.x1, 0.1, o.z1], c: [o.x0, 0.1, o.z0], side: [o.x0, 0.1, (o.z0 + o.z1) / 2], h: [hy.x0, 0.1, hy.z1] };
}
export const views = [
  { name: 'garage, back-left corner', at: 'a', yaw: -0.8, pitch: 0.6, dist: 2.2 },
  { name: 'garage, back-right corner', at: 'b', yaw: 0.8, pitch: 0.6, dist: 2.2 },
  { name: 'garage, front-left corner, the ramp', at: 'c', yaw: -2.3, pitch: 0.6, dist: 2.6 },
  { name: 'garage, along the side', at: 'side', yaw: -1.2, pitch: 0.35, dist: 3 },
  { name: 'house, back-left corner', at: 'h', yaw: -0.8, pitch: 0.6, dist: 2.2 },
];
