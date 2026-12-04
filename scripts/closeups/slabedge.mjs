// U-bars at a slab's free edges (380, the realist): the floor slab on piles (all its edges free) and the slab over a «П» of walls (its
// open side free, the walls' sides carried) — the cages laid by slabCage, no concrete yet (the slabs' formwork hidden)
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, V = tc.camera.position.constructor, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE;
  const SL = await import('/src/tools/slab.js');
  const X = [-2000, 2000], Z = [-4000, 0], g = tc.terrain.heightAt(0, 0), q = [0, 0, 0, 1], qz = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
  const col = (x, z, y0, h) => ({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: x * S, z: z * S, y0, h: h * S, dep: 0, stage: 4, cage: true, fill: 1, on: 'concrete' });
  for (const x of X) for (const z of Z) tc.objects.add(col(x, z, g, 500));
  tc.simulate(0.05);
  // (the floor slab on piles: its cage only)
  const f0 = tc.objects.add(SL.findPileSlab(tc, new V(X[0] * S, g + 500 * S, Z[0] * S), null, null, undefined, 600).rec);
  tc.objects.add({ ...SL.slabCage(tc.objects.get(f0.id), tc.objects), tied: true });
  // (a second set: a «П» of walls on the ground beside it, the slab over it — its cage only)
  const OX = 7000, fy = g;
  const blk = (x, z, r, qq, L = 600) => ({ type: 'unit', free: true, kind: 'block', p: [(x + OX) * S, fy + (10 + r * 250 + 125) * S, z * S], q: qq, s: [L * S, 248 * S, 300 * S], bedT: 10 * S });
  for (let r = 0; r < 8; r++) {
    const o = (r % 2) * 300;
    for (let a = X[0] - 150 + o; a < X[1] + 150; a += 600) { const a1 = Math.min(a + 600, X[1] + 150), a0 = Math.max(a, X[0] - 150); if (a1 - a0 > 50) tc.objects.add(blk((a0 + a1) / 2, Z[0], r, q, a1 - a0 - 2)); }
    for (const x of X) for (let a = Z[0] + 150 + o; a < Z[1]; a += 600) { const a1 = Math.min(a + 600, Z[1]), a0 = Math.max(a, Z[0] + 150); if (a1 - a0 > 50) tc.objects.add(blk(x, (a0 + a1) / 2, r, qz, a1 - a0 - 2)); }
  }
  for (let i = 0; i < 5; i++) tc.simulate(1 / 30);
  const top = fy + (10 + 8 * 250) * S, F2 = SL.findSlab(tc, new V((X[0] + OX) * S, top, (Z[0] + 600) * S), null, null, 0);
  if (F2) { const b = tc.objects.add(F2.rec); tc.objects.add({ ...SL.slabCage(tc.objects.get(b.id), tc.objects), tied: true }); }
  for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  // (the formwork of both off: the steel seen)
  tc.wallView.slabForm && (tc.wallView.slabForm.group.visible = false);
  const fT = f0.top + f0.H * 0.5;
  window.__ubox = { pile: true, over: !!F2 };
  return { pc: [X[1] * S, fT, Z[1] * S], pe: [0, fT, Z[1] * S], ue: [OX * S, top + 0.01, Z[1] * S], uc: [(X[1] + OX) * S, top + 0.01, Z[1] * S], all: [OX * 0.5 * S, top, -2000 * S] };
}
export const views = [
  { name: 'all', at: 'all', yaw: 0.5, pitch: 0.5, dist: 14 },
  { name: 'piles: the corner', at: 'pc', yaw: -0.7, pitch: 0.5, dist: 0.9 },
  { name: 'piles: the edge from the side', at: 'pe', yaw: 0.15, pitch: 0.15, dist: 0.8 },
  { name: '«П»: the open edge', at: 'ue', yaw: 0.2, pitch: 0.35, dist: 1.0 },
  { name: '«П»: its corner at the wall', at: 'uc', yaw: -0.6, pitch: 0.55, dist: 1.0 },
];
