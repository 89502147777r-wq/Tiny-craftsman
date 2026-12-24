// The heaps tipped by the truck — sand, both gravels, black topsoil (the owner, 445: «сейчас они выглядят как конусы»): as the game itself tips them.
export const size = [760, 420];
export async function setup() {
  const tc = window.__tc, O = tc.objects, t = tc.terrain, m = 1 / (await import('/src/config.js')).MODEL_SCALE, KEY = ['soil', 'sand', 'g5', 'g20', 'black'], r0 = tc.renderer.render;
  for (const r of [...O.all('unit'), ...O.all('window'), ...O.all('proof'), ...O.all('belt'), ...O.all('outline')]) O.remove(r.id);
  tc.renderer.render = () => {}; let s = 11; const rnd = Math.random; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  tc.settings.matMode = 'deliver';
  const D = async (mat, x, z, v = 5) => { const T = tc.materialTools[KEY[mat]], p = tc.rig.target.clone().set(x * m, 0, z * m); tc.settings.delivery = v; T.down(p); for (let i = 0; i < 600 && T.state !== 'idle'; i++) tc.simulate(1 / 30); };
  await D(1, -9, -4); await D(3, -3, -4); await D(2, 3, -4); await D(4, 9, -4);
  Math.random = rnd; tc.renderer.render = r0; tc.setTool('orbit'); const g = t.firmAt ? t.firmAt(0, 0) : 0.1; console.log('# vol ' + t.materialVolumes().map((v) => (v / m ** 3).toFixed(2)));
  return { all: [0, g, -4 * m], left: [-6 * m, g + 0.05, -4 * m], right: [6 * m, g + 0.05, -4 * m] };
}
export const views = [
  { name: 'all', at: 'all', yaw: 0.0, pitch: 0.28, dist: 21 },
  { name: 'sand and gravel', at: 'left', yaw: 0.3, pitch: 0.22, dist: 9 },
  { name: 'gravel and topsoil', at: 'right', yaw: -0.3, pitch: 0.22, dist: 9 },
];
