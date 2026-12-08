// Formwork by a dug pit's outline (the owner, 2026-12-06): on the crest — the boards on the bank, stakes and braces outside; one outline
// well inside the pit — down on its floor against nothing (a cushion's level)
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S, PJ = await import('/src/tools/pitJob.js');
  for (const r of tc.objects.all().filter((q) => ['outline', 'form', 'unit', 'belt', 'siteprop'].includes(q.type))) tc.objects.remove(r.id);
  await (await import('/src/world/physics.js')).loadPhysics();
  const pit = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500), z0: MM(-1000), x1: MM(1500), z1: MM(1000), depth: 400 / 10.4651 });
  PJ.digPit(tc, pit);
  for (let i = 0; i < 900 && (tc.physJob || i < 30); i++) tc.simulate(1 / 30);
  tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.formAround(tc.objects.get(pit.id));
  for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30);
  const g = tc.terrain.heightAt(MM(-2500), 0);
  window.__ubox = { forms: tc.objects.all('form').map((r) => [Math.round((r.y0 - g) / S), Math.round((r.y1 - g) / S)]) };
  return { all: [0, g, 0], edge: [MM(1500), g, MM(-1000)] };
}
export const views = [
  { name: 'the pit and its formwork', at: 'all', yaw: 0.6, pitch: 0.6, dist: 6 },
  { name: 'a corner on the crest, low', at: 'edge', yaw: 0.8, pitch: 0.15, dist: 1.6 },
  { name: 'from inside the pit', at: 'edge', yaw: 3.6, pitch: 0.1, dist: 1.4 },
];
