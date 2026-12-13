// The base coat (glue) on the owner's bare walls (tests/fixtures/owner-house.json.gz; his screenshot 2026-12-12: glue over the air at the
// open corner, missing by the step and the slab's edge): every face of «Фасад» without insulation glued all over — only its masonry region.
export const size = [640, 640];
export async function setup() {
  const tc = window.__tc, O = tc.objects;
  const b0 = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await tc.importProject(new File([b0], 'owner.json.gz'));
  for (let i = 0; i < 4; i++) tc.simulate(1 / 30);
  const FA = await import('/src/world/facade.js'), K = 1 / (tc.MODEL_SCALE || 10.4651) / 1000, C = FA.CELL;
  for (const F of tc.wallView.facadeFaces()) {
    const R = F.region; if (!R?.length) continue;
    const r = O.all('facade').find((q) => Math.abs(q.ux - F.ux) < 1e-3 && Math.abs(q.uz - F.uz) < 1e-3 && q.sg === F.sg && Math.abs(q.P - F.P) < 1e-4 && Math.abs(q.y0 - F.y0) < 1e-4);
    if (r?.eps?.length) continue;
    const set = new Set();
    for (const q of R) for (let i = Math.floor(q[0] / C); i * C < q[2]; i++) for (let j = Math.floor(q[1] / C); j * C < q[3]; j++) if (FA.inRegion(F, i * C, j * C, (i + 1) * C, (j + 1) * C)) set.add(FA.ck(i, j));
    const rec = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, bare: true, glue: FA.runsOf(set) };
    if (r) O.update(r.id, rec); else O.add({ type: 'facade', ...rec });
  }
  tc.wallView.facadeDirty = true; for (let i = 0; i < 4; i++) tc.simulate(1 / 30);
  return { C: [-500 * K, 3500 * K, -3000 * K], oc: [-2469 * K, 5600 * K, -7052 * K], st: [700 * K, 4600 * K, -1000 * K] };
}
export const views = [
  { name: 'from +x (the owner\'s side)', at: 'C', yaw: Math.PI / 2 + 0.5, pitch: 0.15, dist: 15 },
  { name: 'from -z', at: 'C', yaw: Math.PI + 0.5, pitch: 0.15, dist: 15 },
  { name: 'the open corner', at: 'oc', yaw: -2.4, pitch: 0.15, dist: 4 },
  { name: 'the step by the slab\'s edge', at: 'st', yaw: Math.PI / 2 + 0.5, pitch: 0.1, dist: 4 },
];
