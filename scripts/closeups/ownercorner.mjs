// The owner's upper storey (tests/fixtures/owner-house.json.gz) round the open corner — four sides, to find an opening on his screenshot.
export const size = [480, 640];
export async function setup() {
  const tc = window.__tc;
  const b0 = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await tc.importProject(new File([b0], 'owner.json.gz'));
  for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
  const K = 1 / (tc.MODEL_SCALE || 10.4651) / 1000;
  return { C: [-1500 * K, 5600 * K, -5900 * K], D: [-2000 * K, 5800 * K, -5900 * K] };
}
export const views = [
  { name: 'diag +x+z', at: 'D', yaw: Math.PI / 4, pitch: 0.2, dist: 6 },
  { name: 'diag +x-z', at: 'D', yaw: 3 * Math.PI / 4, pitch: 0.2, dist: 6 },
  { name: 'diag -x-z', at: 'D', yaw: -3 * Math.PI / 4, pitch: 0.2, dist: 6 },
  { name: 'diag -x+z', at: 'D', yaw: -Math.PI / 4, pitch: 0.2, dist: 6 },
];
