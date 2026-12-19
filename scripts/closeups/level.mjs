// The spirit level on a single block (the owner 2026-12-19, his model №11) and the mallet held up while it is read: a block on its
// bed of glue on the ground, the level along its far edge, the middle vial's bubble off to the high end; a second block mid-tap
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, THREE = await import('three'), SC = (await import('/src/config.js')).MODEL_SCALE, M = 1 / SC, K = M / 1000, t = tc.terrain;
  const WT = await import('/src/tools/wallTool.js'), PH = await import('/src/world/physics.js'); await PH.loadPhysics();
  for (const r of tc.objects.all().filter((q) => ['unit', 'siteprop', 'wall'].includes(q.type))) tc.objects.remove(r.id);
  const g = tc.concreteGear; for (let i = 0; i < 100 && !g.levelBubble; i++) await new Promise((r) => setTimeout(r, 100));
  const s = new THREE.Vector3(600 * K, 250 * K, 300 * K), bedT = 3 * K, x = 0.3 * M, y = t.heightAt(x, 0) + bedT + s.y / 2 + 20 * K;
  // (on a block already there: the block being laid sits on one laid, as in a wall)
  tc.objects.add({ type: 'unit', free: true, kind: 'block', p: [x, y - s.y - bedT, 0], s: s.toArray(), q: [0, 0, 0, 1], row: 0, i: 0 });
  const p = new THREE.Vector3(x, y, 0), u = { type: 'unit', free: true, kind: 'block', row: 1, i: 0, s0: 0, s1: 0, off: 0, bedT, s: s.toArray() };
  const J = new WT.LayJob(tc, null, u, { p, q: new THREE.Quaternion(), s, bedY: y - s.y / 2 - bedT / 2, bedT }, null, [], null, null, false, false);
  tc.physJob = null;
  for (let i = 0; i < 600 && !(J.phase === 'level' && J.lvT > 0.45); i++) J.update(1 / 60);
  window.__lvl = { phase: J.phase, bubble: +(J.lvBubble ?? 0).toFixed(1), taps: J.taps, plan: J.plan.length };
  const top = [x, y + s.y / 2, 0];
  return { top, side: [x, y, 0] };
}
export const views = [
  { name: 'level on the block, mallet up', at: 'top', yaw: 0.5, pitch: 0.45, dist: 1.6 },
  { name: 'the vial: bubble off its mark', at: 'top', yaw: 0.15, pitch: 0.3, dist: 0.45 },
  { name: 'from the side', at: 'side', yaw: 1.4, pitch: 0.15, dist: 1.4 },
];
