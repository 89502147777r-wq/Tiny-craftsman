// The mesh on the glue of the owner's bare walls (tests/fixtures/owner-house.json.gz; the owner 2026-12-15: «сетка ложится на любую
// поверхность, где есть клей» — the masonry, piers, wall ends, slab edges, the rooms' side): glue over every bare face's region, the mesh
// rolled out in 1 m strips with 100 mm laps, all of it loose (window.__embHalf: the big walls facing −x pressed in below half).
export const size = [640, 640];
export async function setup() {
  const tc = window.__tc, O = tc.objects;
  const b0 = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await tc.importProject(new File([b0], 'owner.json.gz'));
  for (let i = 0; i < 4; i++) tc.simulate(1 / 30);
  const FA = await import('/src/world/facade.js'), K = 1 / (tc.MODEL_SCALE || 10.4651) / 1000, C = FA.CELL, W = 1000 * K, lap = 100 * K;
  for (const F of tc.wallView.facadeFaces()) {
    const R = F.region; if (!R?.length) continue;
    const r = O.all('facade').find((q) => Math.abs(q.ux - F.ux) < 1e-3 && Math.abs(q.uz - F.uz) < 1e-3 && q.sg === F.sg && Math.abs(q.P - F.P) < 1e-4 && Math.abs(q.y0 - F.y0) < 1e-4);
    if (r?.eps?.length) continue;
    const set = new Set();
    for (const q of R) for (let i = Math.floor(q[0] / C); i * C < q[2]; i++) for (let j = Math.floor(q[1] / C); j * C < q[3]; j++) if (FA.inRegion(F, i * C, j * C, (i + 1) * C, (j + 1) * C)) set.add(FA.ck(i, j));
    const a0 = Math.min(...R.map((q) => q[0])), a1 = Math.max(...R.map((q) => q[2])), y0 = Math.min(...R.map((q) => q[1])), y1 = Math.max(...R.map((q) => q[3]));
    const mesh = []; for (let a = a0; a < a1 - 1e-6; a += W - lap) mesh.push([a, y0, Math.min(a + W, a1), y1].map((v) => +v.toFixed(6)));
    const emb = new Set(); if (window.__embHalf && F.sg * F.nx < -0.9 && !F.coatOnly) for (const k of set) { const j = FA.cij(k)[1]; if ((j + 0.5) * C < (y0 + y1) / 2) emb.add(k); }
    const rec = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, bare: true, glue: FA.runsOf(set), mesh, emb: FA.runsOf(emb) };
    if (r) O.update(r.id, rec); else O.add({ type: 'facade', ...rec });
  }
  tc.wallView.dirty = true; tc.wallView.facadeDirty = true; for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
  return { C: [-500 * K, 3500 * K, -3000 * K], oc: [-2469 * K, 5600 * K, -7052 * K], edge: [-2526 * K, 4917 * K, -6200 * K], room: [-200 * K, 5800 * K, -5900 * K], pier: [-786 * K, 4400 * K, -4973 * K] };
}
const ALL = [
  { name: 'the house: mesh rolled out', at: 'C', yaw: -Math.PI / 2 - 0.5, pitch: 0.15, dist: 15 },
  { name: 'open corner: piers, wall ends, slab edge', at: 'oc', yaw: -2.4, pitch: 0.15, dist: 4 },
  { name: 'slab edge under the open corner, close', at: 'edge', yaw: -Math.PI / 2 - 0.3, pitch: 0.1, dist: 1.2 },
  { name: 'pier end, close', at: 'pier', yaw: 0.6, pitch: 0.1, dist: 1.2 },
  { name: 'the room inside', at: 'room', yaw: 0.5, pitch: 0.1, dist: 1.6 },
];
export const views = process.env.VIEWS ? ALL.filter((v, i) => process.env.VIEWS.split(',').includes(String(i))) : ALL;
