// The strip cage of the rebar tool (359): an L-shaped trench, 8 m and 3 m — the sections' closed stirrups and their hooks, a lap between
// two sections, the corner's L-bars, the free end's U-bars, a wheel on a leg, the whole; in a dug trench 0,6 m deep (as in the game: the
// chairs on its floor, the wheels' teeth at its walls) — and a look along it from inside.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, RB = await import('/src/world/rebar.js'), SC = (await import('/src/config.js')).MODEL_SCALE;
  for (const r of tc.objects.all().filter((q) => q.type === 'cage')) tc.objects.remove(r.id);
  const o = { id: 998, type: 'outline', kind: 'trench', pts: [[-4.5 / SC, -1 / SC], [3.5 / SC, -1 / SC], [3.5 / SC, 2 / SC]], width: 0.4 / SC, depth: 0 };
  const OL = await import('/src/world/outlines.js'), t = tc.terrain, bb = OL.bbox(o), g0 = t.heightAt(0, -1 / SC);
  t.levelTo((x, z) => OL.contains(o, x, z), g0 - 0.6 / SC, [bb.x0 - 0.1 / SC, bb.z0 - 0.1 / SC, bb.x1 + 0.1 / SC, bb.z1 + 0.1 / SC]); tc.simulate(0.1);
  const c = RB.cageForTrench(o, tc.terrain, { ...tc.settings, rebarD: 12, rebarStep: 200, cover: 40, slab: 250 });
  tc.objects.add(c); tc.rebarView.dirty = true; tc.simulate(0.1);
  const own = c.bents.filter((b) => b.zr && !b.sl && b.g === 0), s = own[Math.floor(own.length / 2)], H = s.pts[2][1];
  const left = s.pts[0][0] < s.pts[3][0] / 2, W = Math.max(s.pts[3][0], s.pts[4][0]), u = left ? 0 : W;
  const hook = [s.o[0] + s.X[0] * u, s.o[1] + H, s.o[2] + s.X[2] * u];
  const lapT = c.ties.filter((t, i) => t[4] === 'loop' && c.grp.ties[i] === -4 && t[0] > -2.5 / SC && t[0] < 2.5 / SC && Math.abs(t[2] + 1 / SC) < 0.3 / SC);
  const lap = lapT.length ? lapT[Math.floor(lapT.length / 2)] : c.ties[0];
  const st = c.stars.find((q) => q[0] > -1 / SC) || c.stars[0];
  const yMid = (Math.min(...c.bars.map((b) => b[1])) + Math.max(...c.bars.map((b) => b[1]))) / 2;
  const inT = [-3 / SC, Math.min(...c.bars.map((b) => b[1])) + 0.15 / SC, -1 / SC];
  return { inTrench: inT, hook, lap: [lap[0], lap[1], lap[2]], corner: [3.5 / SC, yMid, -1 / SC], end: [-4.5 / SC, yMid, -1 / SC], wheel: [st[0], st[1], st[2]], all: [0, yMid, -1 / SC] };
}
export const views = [
  { name: 'hook', at: 'hook', yaw: 1.2, pitch: 0.35, dist: 0.25 },
  { name: 'lap', at: 'lap', yaw: 0.5, pitch: 0.7, dist: 0.9 },
  { name: 'corner', at: 'corner', yaw: 3.6, pitch: 0.8, dist: 1.4 },
  { name: 'end', at: 'end', yaw: 2.4, pitch: 0.55, dist: 0.8 },
  { name: 'wheel', at: 'wheel', yaw: 0.2, pitch: 0.3, dist: 0.2 },
  { name: 'in-trench', at: 'inTrench', yaw: 1.45, pitch: 0.05, dist: 0.55 },
  { name: 'all', at: 'all', yaw: 0.7, pitch: 0.6, dist: 7 },
];
