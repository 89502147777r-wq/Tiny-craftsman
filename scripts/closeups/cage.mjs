// The slab cage of the rebar tool, tied, with frogs: its frogs, their wire, the cage's ties (plain, by a foot, top mesh), the edge.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, RB = await import('/src/world/rebar.js'), T = await import('three');
  for (const r of tc.objects.all().filter((q) => q.type === 'cage')) tc.objects.remove(r.id);
  const c = RB.cageForRect({ id: 999, kind: 'rect', x0: -0.12, x1: 0.12, z0: -0.12, z1: 0.12, depth: 0 }, tc.terrain, { ...tc.settings, rebarD: 12, rebarStep: 200, cover: 40, slab: 250 });
  c.tied = true;
  tc.objects.add(c); tc.rebarView.dirty = true; tc.simulate(0.1);
  const P = c.frogs.map((f) => RB.frogPose(c, f)).filter((p) => p && !p.chair);
  const f = P[Math.floor(P.length / 2)], foot = f.feet[0], mid = (a) => [(a[0] + a[2]) / 2, a[4], (a[1] + a[3]) / 2];
  const ys = c.bars.map((b) => b[1]), yLo = Math.min(...ys), yHi = Math.max(...ys);
  const tieLo = c.ties.find((t) => Math.abs(t[1] - yLo) < 0.003 && Math.abs(t[0]) < 0.05 && Math.abs(t[2]) < 0.05) || c.ties[0];
  const tieHi = c.ties.find((t) => t[1] > (yLo + yHi) / 2 && Math.abs(t[0]) < 0.05 && Math.abs(t[2]) < 0.05) || c.ties[c.ties.length - 1];
  const xs = c.bars.flatMap((b) => [b[0], b[3]]), x0 = Math.min(...xs), z0 = Math.min(...c.bars.flatMap((b) => [b[2], b[5]]));
  return { frog: [f.x, f.y + f.H / 2, f.z], foot: mid(foot), bridge: [f.x, f.y + f.H, f.z], tie: [tieLo[0], tieLo[1], tieLo[2]], tieTop: [tieHi[0], tieHi[1], tieHi[2]], edge: [x0, yLo, z0] };
}
// (dist in metres from the target)
export const views = [
  { name: 'frog-side', at: 'frog', yaw: 0.0, pitch: 0.15, dist: 0.45 },
  { name: 'frog-3q', at: 'frog', yaw: 0.8, pitch: 0.45, dist: 0.5 },
  { name: 'foot-loop', at: 'foot', yaw: 1.2, pitch: 0.5, dist: 0.12 },
  { name: 'cross-tie', at: 'tie', yaw: 0.6, pitch: 0.55, dist: 0.1 },
  { name: 'top-tie', at: 'tieTop', yaw: 2.2, pitch: 0.6, dist: 0.12 },
  { name: 'cage-edge', at: 'edge', yaw: 3.9, pitch: 0.5, dist: 0.35 },
];
