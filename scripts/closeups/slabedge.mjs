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
  for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  // (the formwork of both off: the steel seen)
  tc.wallView.slabForm && (tc.wallView.slabForm.group.visible = false);
  const fT = f0.top + f0.H * 0.5;
  const r = tc.objects.all('cage').at(-1); window.__ubox = { ubars: r?.ubars?.length ?? 0, bars: r?.bars?.length ?? 0, top: Math.round((f0.top - g) / S) };
  const ex = (X[1] + 600) * S, ez = (Z[1] + 600) * S;
  return { pc: [ex, fT, ez], pe: [0, fT, ez], ps: [ex, fT, -2000 * S], all: [0, fT, -2000 * S] };
}
export const views = [
  { name: 'all', at: 'all', yaw: 0.5, pitch: 0.45, dist: 9 },
  { name: 'the corner from above', at: 'pc', yaw: -0.7, pitch: 0.6, dist: 0.9 },
  { name: 'the corner low', at: 'pc', yaw: -0.8, pitch: 0.12, dist: 0.7 },
  { name: 'an edge, along it', at: 'pe', yaw: 1.35, pitch: 0.1, dist: 0.9 },
  { name: 'an edge, across it', at: 'ps', yaw: -1.5, pitch: 0.08, dist: 0.6 },
];
