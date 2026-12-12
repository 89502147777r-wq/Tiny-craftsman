// The owner's screenshot 2026-12-12: walls back, left, right and a middle wall, the front open; «Перекрытие» → «Прямоугольником», 250 mm —
// the formwork along the open front (the edge beam, the props, a long timber, the plywood past the wall's end)
export const size = [640, 480];
export async function setup() {
  const SEGS = [[-4150, -3000, 4150, -3000], [-4000, -2850, -4000, 3000], [4000, -2850, 4000, 3000], [0, -2850, 0, 3000]];
  const tc = window.__tc, THREE = await import('three'), S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S;
  for (const r of tc.objects.all().filter((q) => ['unit', 'belt', 'siteprop'].includes(q.type))) tc.objects.remove(r.id);
  const L = 600, H = 250, W = 300, g = tc.terrain.heightAt(0, 0) / S;
  for (const [x0, z0, x1, z1] of SEGS) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.max(1, Math.round(len / L)), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
    for (let r = 0; r < 11; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; tc.objects.add({ type: 'unit', kind: 'block', free: true, row: r, i: k, p: [MM(x0 + ux * s), MM(g + H / 2 + r * H), MM(z0 + uz * s)], s: [MM(len / n - 2), MM(H - 2), MM(W)], q: [q.x, q.y, q.z, q.w] }); }
  }
  const top = MM(g + 11 * H);
  tc.simulate(0.05);
  const st = tc.settings; Object.assign(st, { slabShape: 'solid', slabSides: 'one', slabCant: 0, slabH: 250 });
  const B = tc.wallTool._slabAt(new THREE.Vector3(MM(-4000), top, MM(-1000)), null, null);
  if (B) tc.objects.add(B.rec);
  for (let k = 0; k < 4; k++) tc.simulate(0.05);
  window.__ubox = { area: B?.area, cants: B?.rec.cants, clip: B?.rec.clip, why: B?.why };
  return { all: [0, top - MM(800), MM(1500)], front: [MM(2000), top - MM(400), MM(3000)], left: [MM(-4000), top - MM(300), MM(3000)] };
}
export const views = [
  { name: 'like the owner: from the front, above', at: 'all', yaw: 0.25, pitch: 0.5, dist: 13 },
  { name: 'the open front, right bay', at: 'front', yaw: 0.3, pitch: 0.15, dist: 5 },
  { name: 'the left front corner', at: 'left', yaw: -0.4, pitch: 0.2, dist: 3.5 },
  { name: 'under it, along the front', at: 'front', yaw: 1.5, pitch: 0.05, dist: 4, noShadow: true },
];
