// A spill over the boards into ground the excavator dug by the formwork (the owner, 2026-12-08: no crowbar, loader or excavator could
// clear it — it was taken for a blinding cast there): poured over, set — a lump on the ground by the boards, the slab inside whole
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, t = tc.terrain, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S, L = await import('/src/world/lumps.js');
  for (const r of tc.objects.all().filter((q) => ['outline', 'form', 'unit', 'belt', 'siteprop', 'lump'].includes(q.type))) tc.objects.remove(r.id);
  tc.settings.slab = 200;
  const o = tc.objects.add({ type: 'outline', kind: 'rect', x0: MM(-1500), z0: MM(-1000), x1: MM(1500), z1: MM(1000), depth: 0 });
  // the ground dug 100 mm by the long side, 0,6 m out
  const kz0 = Math.round(t.toCellZ(MM(1000))) + 2, kz1 = Math.round(t.toCellZ(MM(1600))), kx0 = Math.round(t.toCellX(MM(-1700))), kx1 = Math.round(t.toCellX(MM(1700)));
  for (let iz = kz0; iz <= kz1; iz++) for (let ix = kx0; ix <= kx1; ix++) { const k = iz * t.nx + ix; t.nat[k] = t.orig[k] - MM(100); }
  t._touch(kx0, kz0, kx1, kz1);
  tc.setTool('form'); tc.formTool.setMode('outline'); tc.formTool.formAround(tc.objects.get(o.id));
  for (let i = 0; i < 900 && (tc.physJob || tc.formTool.busy || i < 60); i++) tc.simulate(1 / 30);
  // full, and some over the long side
  const g = t.heightAt(0, 0); t.depositConc(0, 0, MM(3000) * MM(2000) * MM(200), MM(900), 0); for (let i = 0; i < 400 && t.cActive; i++) t.concStep(1 / 30, 2);
  const kb = Math.round(t.toCellZ(MM(1000))) + 1; for (let ix = Math.round(t.toCellX(MM(-600))); ix <= Math.round(t.toCellX(MM(500))); ix += 3) t._spread(ix, kb, 0, 1, MM(150) * MM(150) * MM(40));
  for (let i = 0; i < 200 && t.cActive; i++) t.concStep(1 / 30, 2);
  for (let i = 0; i < t.conc.length; i++) if (t.conc[i] > 0) t.cTime[i] = (tc.clock || 0) - 900;
  t._concTouch(0, 0, t.rx, t.rz); L.scanLumps(tc); for (let i = 0; i < 30; i++) tc.simulate(1 / 30);
  tc.setTool('camera');
  window.__ubox = { lumps: tc.objects.all('lump').map((r) => [r.cells.length, Math.max(...r.cells.map((c) => c[2]))]) };
  return { edge: [0, g, MM(1200)] };
}
export const views = [
  { name: 'by the boards, low', at: 'edge', yaw: 0.3, pitch: 0.3, dist: 1.6 },
  { name: 'from above', at: 'edge', yaw: 0.3, pitch: 1.1, dist: 2.2 },
];
