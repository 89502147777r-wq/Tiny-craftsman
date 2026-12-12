// Ready stairs re-stepped to a 3,07 m storey (the owner, 2026-12-12: «готовые — по числу ступеней»): each model with its own rise,
// risers added (oak 13 → 15, steel spiral 15 → 17, timber spiral 12 → 15; timber 18 as made), side by side on the plot of test 2st.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects, T = tc.terrain, THREE = await import('three'), MM = (v) => v / 1000 / (tc.MODEL_SCALE || 10.4651);
  const b0 = await (await fetch('tests/fixtures/ibiza-2.json.gz')).blob(); await tc.importProject(new File([b0], 'ibiza-2.json.gz'));
  for (const r of [...O.all('unit'), ...O.all('window')]) O.remove(r.id);
  tc.setTool('wall'); const sw = tc.wallTool.stair, at = (x, z) => new THREE.Vector3(MM(x), T.heightAt(MM(x), MM(z)), MM(z)), log = {}, out = {};
  for (const [k, x, z] of [['oak', -3500, -2500], ['wood', -3500, 0], ['spiral_steel', -3750, 3000], ['spiral_wood', 1000, 3000]]) {
    Object.assign(tc.settings, { wallKind: 'stair', stairKind: 'ready', stairModel: k, stairH: 3070, stairFlip: false }); tc.applySettings(); await sw.V.models.load(k);
    const P = sw.plan(at(x, z)); log[k] = { why: P.why, note: P.note, n: P.rec.n, g: P.rec.g, words: sw.words(P.rec) }; sw._ready(P); tc.physJob?.finish();
    const r = O.all('stair').at(-1); out[k] = [r.x, r.y0 + MM(1500), r.z];
    if (!k.startsWith('spiral')) { out[k + 'Mid'] = [r.x + r.dir[0] * MM(2000), r.y0 + MM(1300), r.z + r.dir[1] * MM(2000)]; }
  }
  // (a compact one: the steel spiral at Ø1,0 m — laid out by the radius)
  { const r0 = O.all('stair').find((q) => q.model === 'spiral_steel'), r = O.add({ ...r0, id: undefined, x: r0.x + MM(3500), D: 1000 }); out.compact = [r.x, r.y0 + MM(1500), r.z]; }
  tc.wallView.dirty = true; for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  window.__ubox = log;
  return out;
}
export const views = [
  { name: 'oak side', at: 'oakMid', yaw: 3.14, pitch: 0.1, dist: 4 },
  { name: 'oak middle', at: 'oakMid', yaw: 0.5, pitch: 0.3, dist: 1.8 },
  { name: 'timber side', at: 'wood', yaw: 0, pitch: 0.1, dist: 6 },
  { name: 'steel spiral', at: 'spiral_steel', yaw: 1.0, pitch: 0.15, dist: 4.5 },
  { name: 'steel spiral other side', at: 'spiral_steel', yaw: 3.6, pitch: 0.3, dist: 3.5 },
  { name: 'timber spiral', at: 'spiral_wood', yaw: 1.0, pitch: 0.15, dist: 4.5 },
  { name: 'timber spiral other side', at: 'spiral_wood', yaw: 3.6, pitch: 0.3, dist: 3.5 },
  { name: 'compact steel Ø1,0', at: 'compact', yaw: 1.0, pitch: 0.15, dist: 3.5 },
  { name: 'compact close', at: 'compact', yaw: 2.2, pitch: 0.4, dist: 1.6 },
];
