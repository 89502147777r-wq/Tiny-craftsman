// Recessed glazing (364): a floor slab on piles, columns, the slab on them projecting 1,5 m; side walls and a back wall of cinder
// blocks; the glazing across the recess 1 m in from the front columns (windowFit.recessAt) — its frame on the warm profile, the
// drain grate, the sliding joint under the soffit.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, V = tc.camera.position.constructor, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE;
  const SL = await import('/src/tools/slab.js'), WF = await import('/src/tools/windowFit.js');
  const X = [-2700, 2700], Z = [-5400, 0], g = tc.terrain.heightAt(0, 0), q = [0, 0, 0, 1], qz = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
  const col = (x, z, y0, h) => ({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: x * S, z: z * S, y0, h: h * S, dep: 0, stage: 4, cage: true, fill: 1, on: 'concrete' });
  const cast = (at, cant) => { const P = SL.findPileSlab(tc, at, null, null, undefined, cant); const sl = tc.objects.add(P.rec); tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(sl.H / S)), fill: 1, stripped: true, castT: tc.clock - 1e6 }); tc.simulate(0.05); return tc.objects.get(sl.id); };
  for (const x of X) for (const z of Z) tc.objects.add(col(x, z, g, 500));
  tc.simulate(0.05);
  const f = cast(new V(X[0] * S, g + 500 * S, Z[0] * S), 1500), fy = f.top + f.H;
  for (const x of X) for (const z of Z) tc.objects.add(col(x, z, fy, 3000));
  tc.simulate(0.05);
  const h = cast(new V(X[0] * S, fy + 3000 * S, Z[0] * S), 1500);
  const cin = (x, z, r, qq) => ({ type: 'unit', free: true, kind: 'cinder', p: [x * S, fy + (12 + r * 198 + 94) * S, z * S], q: qq, s: [390 * S, 188 * S, 190 * S], bedT: 10 * S });
  for (let r = 0; r < 14; r++) {
    for (let k = 0; k < 20; k++) { const a = Z[0] + 355 + k * 400 + (r % 2) * 200; if (a + 195 > Z[1] - 150) continue; for (const x of X) tc.objects.add(cin(x, a, r, qz)); }
    for (let k = 0; k < 20; k++) { const a = X[0] + 355 + k * 400 + (r % 2) * 200; if (a + 195 > X[1] - 150) continue; tc.objects.add(cin(a, Z[0], r, q)); } }
  for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  const o = WF.recessAt(tc, new V(0, fy, -1000 * S));
  if (o) tc.objects.add({ type: 'window', key: 'floor', col: 'anth', recess: true, w: o.w, h: o.h, t: o.t, x: o.x, y: o.y0, z: o.z, yaw: o.yaw });
  tc.wallView.dirty = true; for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  const zg = o ? o.z / S : -1000;
  return { front: [0, fy + 1500 * S, zg * S], grate: [0, fy, (zg + 120) * S], top: [800 * S, h.top - 50 * S, zg * S], side: [X[1] * S - 0.02, fy + 300 * S, zg * S] };
}
export const views = [
  { name: 'front', at: 'front', yaw: 0.35, pitch: 0.12, dist: 8 },
  { name: 'grate', at: 'grate', yaw: 0.5, pitch: 0.6, dist: 0.9 },
  { name: 'top joint', at: 'top', yaw: 0.4, pitch: -0.35, dist: 1.0 },
  { name: 'cheek', at: 'side', yaw: -0.6, pitch: 0.25, dist: 1.2 },
];
