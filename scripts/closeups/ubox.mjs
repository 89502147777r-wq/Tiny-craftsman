// A box of aerated blocks open on one side (the owner, 2026-12-04: «как ложится утеплитель на углы, почему так? там потом дыры») — a
// floor slab on short piles, a U of walls 600 × 250 × 300 on it, the slab over the U (378), glazing across the open side between the
// walls' ends (windowFit.recessAt); every face insulated with EPS sheets over its whole area as «Фасад» does it, nothing else.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, V = tc.camera.position.constructor, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE;
  const SL = await import('/src/tools/slab.js'), WF = await import('/src/tools/windowFit.js');
  const X = [-2000, 2000], Z = [-4000, 0], g = tc.terrain.heightAt(0, 0), q = [0, 0, 0, 1], qz = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
  const col = (x, z, y0, h) => ({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: x * S, z: z * S, y0, h: h * S, dep: 0, stage: 4, cage: true, fill: 1, on: 'concrete' });
  const castRec = (rec) => { const sl = tc.objects.add(rec); tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(sl.H / S)), fill: 1, stripped: true, castT: tc.clock - 1e6 }); tc.simulate(0.05); return tc.objects.get(sl.id); };
  for (const x of X) for (const z of Z) tc.objects.add(col(x, z, g, 500));
  tc.simulate(0.05);
  const f = castRec(SL.findPileSlab(tc, new V(X[0] * S, g + 500 * S, Z[0] * S), null, null, undefined, 600).rec), fy = f.top + f.H;
  // (the U: the back wall along x at Z[0], the side walls along z at X, open at the front Z[1]; blocks 600 × 250 × 300, bond by halves)
  const blk = (x, z, r, qq, L = 600) => ({ type: 'unit', free: true, kind: 'block', p: [x * S, fy + (10 + r * 250 + 125) * S, z * S], q: qq, s: [L * S, 248 * S, 300 * S], bedT: 10 * S });
  for (let r = 0; r < 11; r++) {
    const o = (r % 2) * 300;
    for (let a = X[0] - 150 + o; a < X[1] + 150; a += 600) { const a1 = Math.min(a + 600, X[1] + 150), a0 = Math.max(a, X[0] - 150); if (a1 - a0 > 50) tc.objects.add(blk((a0 + a1) / 2, Z[0], r, q, a1 - a0 - 2)); }
    for (const x of X) for (let a = Z[0] + 150 + o; a < Z[1]; a += 600) { const a1 = Math.min(a + 600, Z[1]), a0 = Math.max(a, Z[0] + 150); if (a1 - a0 > 50) tc.objects.add(blk(x, (a0 + a1) / 2, r, qz, a1 - a0 - 2)); }
  }
  for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  const top = fy + (10 + 11 * 250) * S, F2 = SL.findSlab(tc, new V(X[0] * S, top, (Z[0] + 600) * S), null, null, 0);
  if (F2) castRec(F2.rec);
  for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  const o = WF.recessAt(tc, new V(0, fy, (Z[1] - 200) * S));
  if (o) tc.objects.add({ type: 'window', key: 'floor', col: 'anth', recess: true, w: o.w, h: o.h, t: o.t, x: o.x, y: o.y0, z: o.z, yaw: o.yaw });
  tc.wallView.dirty = true; tc.wallView._faces = null; for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  const FC = await import('/src/world/facade.js'), { ext } = FC, FT = tc.wallTool.facade, st = tc.settings;
  const faces = FT.faces();
  window.__ubox = { slab: !!F2, win: !!o, why: o ? null : 'no recess', faces: faces.map((F) => ({ cheek: F.cheek || null, frame: !!F.frame, ux: +F.ux.toFixed(2), uz: +F.uz.toFixed(2), nx: +F.nx.toFixed(2), nz: +F.nz.toFixed(2), a: [F.a0, F.a1].map((v) => Math.round(v / S)), y: [F.y0, F.y1].map((v) => Math.round((v - fy) / S)), holes: (F.holes || []).length, wrap: [F.wrap0, F.wrap1] })) };
  for (const F of faces) { st.facLayer = 'eps'; const sl = FT._areaSlots(F, ext(F, 0)).slots; FT._save(F, { eps: [...(FT._rec(F)?.eps || []), ...sl] }, 'cu');   /* (two ends of walls in one plane share a record: added to, as the game does) */ }
  tc.wallView.dirty = true; for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  return { all: [0, fy + 1400 * S, -2000 * S], fl: [X[0] * S, fy + 1400 * S, Z[1] * S], fr: [X[1] * S, fy + 1400 * S, Z[1] * S], bl: [X[0] * S, fy + 1400 * S, Z[0] * S], lob: [X[1] * S, fy, Z[0] * S] };
}
export const views = [
  { name: 'all', at: 'all', yaw: 0.6, pitch: 0.25, dist: 11 },
  { name: 'front left corner', at: 'fl', yaw: 0.6, pitch: 0.15, dist: 2.2 },
  { name: 'front left from the side', at: 'fl', yaw: -0.9, pitch: 0.15, dist: 2.2 },
  { name: 'front right corner', at: 'fr', yaw: -0.6, pitch: 0.15, dist: 2.2 },
  { name: 'back left corner', at: 'bl', yaw: 2.3, pitch: 0.15, dist: 2.5 },
  { name: 'front left top', at: 'fl', yaw: 0.6, pitch: 0.5, dist: 1.6 },
  { name: 'plinth back right (low)', at: 'lob', yaw: -2.3, pitch: 0.25, dist: 3 },
];
