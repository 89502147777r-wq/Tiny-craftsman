// The edge of set concrete (438): the owner's spills by the boards, whole; one broken by a blow — its outline a line, not the cells' stairs
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, m = 1 / SC, L = await import('/src/world/lumps.js'), draw = tc.renderer.render; tc.renderer.render = () => {};
  await tc.importProject(new File([await (await fetch('/tests/fixtures/owner-bricks.json.gz')).blob()], 'o.json.gz')); tc.settings.weather = 'clear'; for (let i = 0; i < 20; i++) tc.simulate(1 / 30);
  const all = () => tc.objects.all('lump').slice().sort((a, b) => b.cells.length - a.cells.length), at = (r) => [r.x, tc.terrain.heightAt(r.x, r.z), r.z], [a, b, c] = all(), out = { big: at(a), second: at(b), third: at(c) };
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; window.__brk = () => { const r = tc.objects.get(a.id); if (r) { L.breakLump(tc, r.id, 0.2 * m, rnd, { x: r.x, z: r.z }); for (let i = 0; i < 40; i++) tc.simulate(1 / 30); } };
  window.__ubox = all().slice(0, 5).map((r) => [r.cells.length, +(r.x / m).toFixed(2), +(r.z / m).toFixed(2)]); tc.renderer.render = draw; return out;
}
export const views = [
  { name: 'the largest spill, from above', at: 'big', yaw: 1.2, pitch: 1.25, dist: 1.9 },
  { name: 'the largest spill, low', at: 'big', yaw: 1.2, pitch: 0.45, dist: 1.3 },
  { name: 'the second one', at: 'second', yaw: 1.2, pitch: 0.8, dist: 1.3 },
  { name: 'the largest, broken', at: 'big', before: 'brk', yaw: 1.2, pitch: 1.0, dist: 1.6 },
  { name: 'the broken faces, close', at: 'big', yaw: 1.2, pitch: 0.5, dist: 0.9 },
];
