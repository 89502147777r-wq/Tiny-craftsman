// A house with its front part standing out (the owner's picture 2026-12-05): the slab «По контуру стен» with 300 all round — the overhang
// going round the step; its formwork (props, beams, brackets) and the edge boards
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
  const st = tc.settings; Object.assign(st, { slabShape: 'walls', slabSides: 'all', slabCant: 300 });
  const B = tc.wallTool._slabAt(new THREE.Vector3(MM(-3800), top, MM(-3000)), null, null);
  if (B) { tc.objects.add(B.rec); const SL = await import('/src/tools/slab.js'), cg = SL.slabCage(tc.objects.get(B.rec.id) || B.rec, tc.objects); cg.tied = true; tc.objects.add(cg); }
  Object.assign(st, { slabShape: 'walls', slabSides: 'one', slabCant: 0 });
  for (let k = 0; k < 4; k++) tc.simulate(0.05);
  window.__ubox = { area: B?.area, cants: B?.rec.cants };
  return { all: [0, top, MM(500)], step: [MM(1650), top - MM(400), MM(3150)], front: [MM(0), top - MM(300), MM(4150)], cage: [MM(1650), top + MM(200), MM(3500)], corner: [MM(-4150), top - MM(300), MM(-3150)] };
}
export const views = [
  { name: 'all, from the front corner', at: 'all', yaw: 0.6, pitch: 0.65, dist: 13 },
  { name: 'the step: overhang round it', at: 'step', yaw: 0.9, pitch: 0.35, dist: 4 },
  { name: 'under the overhang at the step', at: 'step', yaw: 0.6, pitch: 0.05, dist: 3, noShadow: true },
  { name: 'the front of the projection', at: 'front', yaw: 0.1, pitch: 0.2, dist: 4 },
  { name: 'the cage at the step, from above', at: 'cage', yaw: 0.5, pitch: 1.15, dist: 3.2 },
  { name: 'under the back corner', at: 'corner', yaw: 3.9, pitch: 0.05, dist: 2.6, noShadow: true },
];
