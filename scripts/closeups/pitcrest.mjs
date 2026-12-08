// The owner's case (2026-12-06): a pit dug, the setting-out moved out to its crest (where the batter meets the ground) — the formwork on the
// bank: boards on the ground, the stakes on the bank 0,4 m in, the top the slab over the ground
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S, PJ = await import('/src/tools/pitJob.js'), t = tc.terrain;
  for (const r of tc.objects.all().filter((q) => ['outline', 'form', 'unit', 'belt', 'siteprop', 'lump'].includes(q.type))) tc.objects.remove(r.id);
  await (await import('/src/world/physics.js')).loadPhysics();
  const pit = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500), z0: MM(-1000), x1: MM(1500), z1: MM(1000), depth: 400 / 10.4651 });
  const g0 = t.heightAt(MM(-2500), 0);
  PJ.digPit(tc, pit);
  for (let i = 0; i < 900 && (tc.physJob || i < 30); i++) tc.simulate(1 / 30);
  let cr = 0; for (let d = 0; d < MM(1500); d += MM(10)) if (t.heightAt(MM(-1500) - d, 0) >= g0 - MM(10)) { cr = d + MM(20); break; }
  tc.objects.remove(pit.id);
  const o = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500) - cr, z0: MM(-1000) - cr, x1: MM(1500) + cr, z1: MM(1000) + cr, depth: 0 });
  tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.formAround(tc.objects.get(o.id));
  for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30);
  tc.setTool('camera');
  window.__ubox = { crestMm: Math.round(cr / S), forms: tc.objects.all('form').map((r) => [Math.round((r.y0 - g0) / S), Math.round((r.y1 - g0) / S)]) };
  return { all: [0, g0, 0], edge: [MM(1500) + cr, g0, MM(-1000) - cr], side: [0, g0 - MM(150), MM(1000) + cr] };
}
export const views = [
  { name: 'the pit and its formwork on the crest', at: 'all', yaw: 0.6, pitch: 0.6, dist: 6 },
  { name: 'a corner on the crest, low', at: 'edge', yaw: 0.8, pitch: 0.15, dist: 1.6 },
  { name: 'from inside the pit: the boards on the bank', at: 'side', yaw: 3.3, pitch: 0.05, dist: 1.2 },
];
