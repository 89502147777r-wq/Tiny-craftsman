// The facade on a gable over a ring beam (the owner, 444: «на фронтоны не ложится ни клей, ни утеплитель»): bare blocks — the glue half way up, the plaster over
// the rest; the truck beside it (its textures repacked in 444: 274 → 55 MB).
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects, C = await import('/src/core/clientHouse.js'), FA = await import('/src/world/facade.js');
  for (const r of [...O.all('unit'), ...O.all('window'), ...O.all('proof'), ...O.all('belt'), ...O.all('outline')]) O.remove(r.id);
  C.clientHouse(tc, { cx: 0, cz: 0, a: 8, b: 6, courses: 6, ops: [], belt: true, roof: { style: 'gable' } });
  const wv = tc.wallView, T = tc.wallTool.facade; wv.dirty = true; wv._faces = null; for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  const F = wv.facadeFaces().find((f) => f.topAt), peak = Math.max(...F.top.map((q) => q[1])), base = Math.max(...F.region.map((q) => q[3])), am = (F.a0 + F.a1) / 2, ok = T._under(F, { bare: true }, 'glue'), all = [], pl = [];
  for (let i = Math.floor(F.a0 / FA.CELL); i <= F.a1 / FA.CELL; i++) for (let j = Math.floor(F.y0 / FA.CELL); j <= peak / FA.CELL; j++) { const k = FA.ck(i, j); if (!ok(k)) continue; all.push(k); if (i * FA.CELL < am) pl.push(k); }
  T._save(F, { bare: true, glue: FA.runsOf(new Set(all)), mesh: [[F.a0, F.y0, am + 0.06, peak]], emb: FA.runsOf(new Set(pl)), pl: { 'bark:white': FA.runsOf(new Set(pl)) }, fl: { v: FA.runsOf(new Set(pl)), h: [] } }, 'x');
  const n = [F.sg * F.nx, F.sg * F.nz], at = [F.ux * am + F.nx * F.P, (base + peak) / 2, F.uz * am + F.nz * F.P], top = [at[0], peak - 0.05, at[2]]; window.__yawF = Math.atan2(n[0], n[1]); window.__yawO = window.__yawF + 0.5; tc.setTool('orbit');
  const { loadModel } = await import('/src/world/machines/models.js'), tr = { root: (await loadModel('canter')).scene };
  { const THREE = await import('three'), b = new THREE.Box3().setFromObject(tr.root), s = b.getSize(new THREE.Vector3()), g = new THREE.Group(), k = 0.6 / Math.max(s.x, s.y, s.z); tr.root.scale.multiplyScalar(k); tr.root.position.multiplyScalar(k); g.add(tr.root); g.position.set(at[0] + n[0] * 1.1, F.y0 - b.min.y * k, at[2] + n[1] * 1.1); tc.scene.add(g); g.updateMatrixWorld(true); }
  return { at, top, truck: [at[0] + n[0] * 1.1, F.y0 + 0.12, at[2] + n[1] * 1.1] };
}
export const views = [
  { name: 'the gable', at: 'at', yaw: 'F', pitch: 0.12, dist: 7 },
  { name: 'the ridge', at: 'top', yaw: 'O', pitch: 0.05, dist: 1.6 },
  { name: 'the truck', at: 'truck', yaw: 'O', pitch: 0.3, dist: 7 },
];
