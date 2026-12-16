// The blind area's boards round the owner's house with the annex (tests/fixtures/owner-annex.json.gz; the owner's queue 2026-12-15: «как
// встаёт опалубка отмостки и почему так»): the boards carried to the house and dropped, seen from above and from two corners
export const size = [640, 640];
export async function setup() {
  const b0 = await (await fetch('tests/fixtures/owner-annex.json.gz')).blob(); await window.__tc.importProject(new File([b0], 'owner.json.gz'));
  const tc = window.__tc, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, bt = tc.wallTool.blind;
  for (let i = 0; i < 4; i++) tc.simulate(1 / 30);
  tc.settings.blindLayer = 'form'; tc.settings.blindW = 600;
  bt.carryMove({ x: -5200 * K, y: 1500 * K, z: 2000 * K }, {}); bt.carryDrop();
  for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
  return { mid: [0, 1500 * K, 2400 * K], c1: [-4800 * K, 1500 * K, -1500 * K], c2: [4800 * K, 1500 * K, 1000 * K] };
}
export const views = [
  { name: 'from above', at: 'mid', yaw: 0, pitch: 1.45, dist: 16 },
  { name: 'corner, south-west', at: 'c1', yaw: -2.4, pitch: 0.6, dist: 6 },
  { name: 'by the annex', at: 'c2', yaw: 2.2, pitch: 0.6, dist: 6 },
];
