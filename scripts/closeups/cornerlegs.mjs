// The owner's open corner (tests/fixtures/owner-house.json.gz, upper storey) with two straight windows in its two sides, meeting
// in the corner on a corner connector (both PVC: one system in a corner) (the frame of side A runs to B's frame's outside plane, B's stops on A's inside face).
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects;
  const b0 = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await tc.importProject(new File([b0], 'owner.json.gz'));
  const W = await import('/src/tools/windowFit.js'), K = 1 / (tc.MODEL_SCALE || 10.4651) / 1000, THREE = await import('three');
  const c = W.findCorners(tc).find((q) => Math.hypot(q.O[0] / K + 2469, q.O[1] / K + 7052) < 300);
  const at = (s, d) => new THREE.Vector3(c.O[0] + d[0] * s * K, c.y0 + 0.1, c.O[1] + d[1] * s * K);
  for (const [l, key, conn] of [[W.cornerLeg(c, at(c.wA * 0.6, c.dA)), 'pvc2', 1], [W.cornerLeg(c, at(c.wB * 0.6, c.dB)), 'pvc1', 0]]) O.add({ type: 'window', key, col: 'anth', w: l.w, h: l.h, t: l.t, x: l.x, y: l.y0, z: l.z, yaw: l.yaw, joint: l.joint, cO: l.cO, ...(conn ? { conn: true } : {}), ...(c.floor ? { low: true } : {}) });
  for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
  // (the section: the roof slab hidden)
  window.__cut = () => { tc.renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), c.y1 - 100 * K)]; };
  const m = (k) => [c.O[0] + (c.dA[0] + c.dB[0]) * k * K, c.y0 + 900 * K, c.O[1] + (c.dA[1] + c.dB[1]) * k * K];
  window.__yawO = Math.atan2(-(c.dA[0] + c.dB[0]), -(c.dA[1] + c.dB[1]));
  return { C: m(600), top: [c.O[0] + (c.dA[0] + c.dB[0]) * 150 * K, c.y1 - 200 * K, c.O[1] + (c.dA[1] + c.dB[1]) * 150 * K], bot: [c.O[0] + (c.dA[0] + c.dB[0]) * 150 * K, c.y0 + 150 * K, c.O[1] + (c.dA[1] + c.dB[1]) * 150 * K] };
}
export const views = [
  { name: 'outside, the corner', at: 'C', yaw: 'O', pitch: 0.1, dist: 4 },
  { name: 'inside, the corner', at: 'C', yaw: 'O+3.14', pitch: 0.1, dist: 2.5 },
  { name: 'the join at the top, outside', at: 'top', yaw: 'O', pitch: -0.2, dist: 0.9 },
  { name: 'the join at the bottom, inside', at: 'bot', yaw: 'O+3.14', pitch: 0.4, dist: 0.9 },
  { name: 'the join at the bottom, outside', at: 'bot', yaw: 'O', pitch: 0.3, dist: 0.9 },
  { name: 'the corner from above (a section)', at: 'top', yaw: 'O+3.14', pitch: 1.35, dist: 0.7, before: 'cut' },
];
