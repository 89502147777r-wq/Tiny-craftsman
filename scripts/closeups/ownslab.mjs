// The owner's project 2026-12-12 (tests/fixtures/owner-slab.json.gz): a slab «Прямоугольником» 250 over block walls, its
// free edge — the props along it, the cleat on the plywood, the H20 beams
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S;
  const bl = await (await fetch('/tests/fixtures/owner-slab.json.gz')).blob(); await tc.importProject(new File([bl], 'own.json.gz'));
  for (let k = 0; k < 8; k++) tc.simulate(0.05);
  return { corner: [MM(-3336), MM(4000), MM(-5299)], mid: [MM(-1190), MM(3600), MM(-1825)], edge: [MM(-3336), MM(3200), MM(-1825)] };
}
export const views = [
  { name: 'the owner\'s view', at: 'mid', yaw: -2.363, pitch: 0.47, dist: 15 },
  { name: 'the corner at the walls\' ends', at: 'corner', yaw: -2.363, pitch: 0.35, dist: 4 },
  { name: 'the corner from the other way', at: 'corner', yaw: -0.8, pitch: 0.35, dist: 4 },
  { name: 'under the free edge (H20)', at: 'edge', yaw: -2.6, pitch: 0.05, dist: 4, noShadow: true },
];
