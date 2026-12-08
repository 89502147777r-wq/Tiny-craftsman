// Formwork corners (the owner, 2026-12-08: the boards flicker from every side — two boards were in one place at the corners and the boards
// tilted into the courses above): a rectangle on the ground, its corners near — course by course one side takes the corner, the other butts on it
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S;
  for (const r of tc.objects.all().filter((q) => ['outline', 'form', 'unit', 'belt', 'siteprop', 'lump'].includes(q.type))) tc.objects.remove(r.id);
  tc.settings.slab = 400;
  const o = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500), z0: MM(-1000), x1: MM(1500), z1: MM(1000), depth: 0 });
  tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.formAround(tc.objects.get(o.id));
  for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30);
  tc.setTool('camera');
  const y = tc.objects.all('form')[0].y1;
  return { c1: [MM(-1500), y - MM(150), MM(1000)], c2: [MM(1500), y - MM(150), MM(-1000)], all: [0, y, 0] };
}
export const views = [
  { name: 'corner outside', at: 'c1', yaw: -0.8, pitch: 0.25, dist: 1.0 },
  { name: 'corner from above', at: 'c1', yaw: -0.8, pitch: 1.0, dist: 0.9 },
  { name: 'corner inside', at: 'c2', yaw: 3.9, pitch: 0.5, dist: 1.0 },
  { name: 'the box', at: 'all', yaw: 0.6, pitch: 0.5, dist: 5 },
];
