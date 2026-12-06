// Rounded corners, a thin overhang (300 all round, R 1 m — the arc by the walls' corner): the house with its front part standing out, the slab «По контуру стен» with 1500 all
// round and «Скругление углов» R 2000 — the formwork round the arcs, the cage; CAST=1 in the page: the slab cast, the formwork off
export const size = [640, 480];
export async function setup() {
  const SEGS = [[-4150, -3000, 4150, -3000], [4000, -2850, 4000, 2850], [4150, 3000, 1350, 3000], [1500, 3150, 1500, 3850], [1650, 4000, -1650, 4000], [-1500, 3850, -1500, 3150], [-1350, 3000, -4150, 3000], [-4000, 2850, -4000, -2850]];
  const tc = window.__tc, THREE = await import('three'), S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S;
  for (const r of tc.objects.all().filter((q) => ['unit', 'belt', 'siteprop'].includes(q.type))) tc.objects.remove(r.id);
  const L = 600, H = 250, W = 300, g = tc.terrain.heightAt(0, 0) / S;
  for (const [x0, z0, x1, z1] of SEGS) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.max(1, Math.round(len / L)), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
    for (let r = 0; r < 11; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; tc.objects.add({ type: 'unit', kind: 'block', free: true, row: r, i: k, p: [MM(x0 + ux * s), MM(g + H / 2 + r * H), MM(z0 + uz * s)], s: [MM(len / n - 2), MM(H - 2), MM(W)], q: q.toArray() }); }
  }
  const top = MM(g + 11 * H);
  tc.simulate(0.05);
  const st = tc.settings; Object.assign(st, { slabShape: 'walls', slabSides: 'all', slabCant: 300, slabRound: 1000 });
  const B = tc.wallTool._slabAt(new THREE.Vector3(MM(-3800), top, MM(-3000)), null, null);
  if (B) { tc.objects.add(B.rec); const SL = await import('/src/tools/slab.js'), cg = SL.slabCage(tc.objects.get(B.rec.id) || B.rec, tc.objects); cg.tied = true; tc.objects.add(cg);
    if (window.__cast) { const r = tc.objects.all('belt').find((q) => q.kind === 'slab'); tc.objects.update(r.id, { lv: r.lv.map(() => r.H / S), fill: 1, set: true, stripped: true, sidesOff: true }); } }
  Object.assign(st, { slabShape: 'walls', slabSides: 'one', slabCant: 0, slabRound: 0 });
  for (let k = 0; k < 4; k++) tc.simulate(0.05);
  window.__ubox = { area: B?.area, cants: B?.rec.cants };
  return { all: [0, top, MM(500)], arc: [MM(3857), top - MM(300), MM(-2857)], arcF: [MM(-3857), top - MM(300), MM(2857)], proj: [MM(1657), top - MM(200), MM(3857)] };
}
export const views = [
  { name: 'all, from above a corner', at: 'all', yaw: 0.7, pitch: 0.75, dist: 17 },
  { name: 'the back corner arc', at: 'arc', yaw: 2.4, pitch: 0.3, dist: 4 },
  { name: 'under the arc', at: 'arc', yaw: 2.2, pitch: 0.02, dist: 3.2, noShadow: true },
  { name: 'the arc from above (cage, boards)', at: 'arc', yaw: 2.4, pitch: 1.2, dist: 3 },
  { name: 'the projection corner R 1 m', at: 'proj', yaw: 0.5, pitch: 0.35, dist: 3.5 },
  { name: 'the front corner arc', at: 'arcF', yaw: -0.8, pitch: 0.3, dist: 4 },
];
