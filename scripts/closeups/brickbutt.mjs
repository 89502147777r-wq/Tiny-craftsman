// A single brick set with the trowel's butt (the realist 416: a brick is not set with the mallet): frozen at the top of its lift over the high end
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, THREE = await import('three'), SC = (await import('/src/config.js')).MODEL_SCALE, M = 1 / SC, K = M / 1000, t = tc.terrain;
  const WT = await import('/src/tools/wallTool.js'), PH = await import('/src/world/physics.js'); await PH.loadPhysics();
  for (const r of tc.objects.all().filter((q) => ['unit', 'siteprop', 'wall'].includes(q.type))) tc.objects.remove(r.id);
  const s = new THREE.Vector3(250 * K, 65 * K, 120 * K), bedT = 12 * K, x = 0.3 * M, y = t.heightAt(x, 0) + bedT + s.y / 2;
  const p = new THREE.Vector3(x, y, 0), u = { type: 'unit', free: true, kind: 'brick', row: 0, i: 0, s0: 0, s1: 0, off: 0, bedT, s: s.toArray() };
  const J = new WT.LayJob(tc, null, u, { p, q: new THREE.Quaternion(), s, bedY: y - s.y / 2 - bedT / 2, bedT }, null, [], null, null, false, false);
  tc.physJob = null;
  for (let i = 0; i < 600 && !(J.phase === 'work' && J.steps[J.si].k === 'tap' && J.st > J.steps[J.si].up * 0.95); i++) J.update(1 / 60);
  tc.concreteGear.update(1e-6, tc.camera.position);
  return { top: [x, y + s.y / 2, 0] };
}
export const views = [{ name: 'the trowel butt over the brick', at: 'top', yaw: 0.6, pitch: 0.35, dist: 0.9 }];
