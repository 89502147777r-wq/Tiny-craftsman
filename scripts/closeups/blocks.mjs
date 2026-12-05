// Machines and loose units (380, the realist): a block shoved by the loader's bucket (caught as it goes), one crushed under a wheel
// against a block on set mortar, one crushed under the excavator's track, a brick lying flat run over (pressed in)
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, M = 1 / SC, t = tc.terrain, mt = tc.machineTool;
  const frames = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30, 1 / 30); };
  for (const r of tc.objects.all().filter((q) => ['unit', 'siteprop', 'wall'].includes(q.type))) tc.objects.remove(r.id);
  const g = (x, z = 0) => t.heightAt(x * M, z * M), GB = [0.6, 0.25, 0.3];
  const unit = (x, z, s, extra = {}, kind = 'block') => tc.objects.add({ type: 'unit', free: true, kind, p: [x * M, g(x, z) + s[1] / 2 * M, z * M], s: s.map((v) => v * M), q: [0, 0, 0, 1], row: 0, i: 0, ...extra });
  tc.setTool('machine');
  // the excavator over a block at z = 6 (its track)
  mt.enter('excavator'); for (let i = 0; i < 1200 && !(mt.driving && mt.drv === 'excavator'); i++) await new Promise((r) => setTimeout(r, 50));
  const E = mt.exc, ET = E.track; E.place(t, -4 * M, 6 * M, 0); mt.setExcMode('drive'); frames(3);
  unit(-4 + ET.x1 * SC + 1.0, 6 + ET.w * SC / 2 - 0.35, GB); mt.joystick('l', 0, -1); frames(220); mt.joystick('l', 0, 0); frames(10);
  E.place(t, -9 * M, 6 * M, 0); frames(2); mt.exit?.(); frames(2);
  // the loader: a brick flat under its left wheels, a block pinned under its right ones, then a block shoved by the bucket
  mt.enter('loader'); for (let i = 0; i < 600 && !(mt.driving && mt.drv === 'loader' && mt.loader?.loaded); i++) await new Promise((r) => setTimeout(r, 50));
  const L = mt.loader, hb = mt._loaderDims().hb - 0.2;
  L.place(t, -4 * M, 0, 0); frames(2); mt.joystick('r', 0, -1); frames(70); mt.joystick('r', 0, 0);
  unit(-1.4, hb, [0.25, 0.065, 0.12], {}, 'brick'); unit(-1.4, -hb, GB); unit(-0.795, -hb, GB, { bedT: 0.01 * M, t: tc.clock - 1e4 });
  mt.joystick('l', 0, -1); frames(150); mt.joystick('l', 0, 0); frames(60);
  L.place(t, -4 * M, -5 * M, 0); frames(2); mt.joystick('r', 0, 1); frames(70); mt.joystick('r', 0, 0);
  unit(-1.4, -5, GB); mt.joystick('l', 0, -1); frames(40); mt.joystick('l', 0, 0); frames(3);
  const bx = (L.x * SC + mt._loaderDims().a1);
  mt.exit?.(); frames(3); tc.setTool('wall'); frames(2);
  window.__ubox = { log: (mt.shove?.log || []).map((c) => ({ n: c.n, crumb: +c.crumb.toFixed(2) })), n: mt.shove?.n, ran: mt.shove?.ran };
  return { exc: [(-4 + ET.x1 * SC + 1.0) * M, g(-3, 6), (6 + ET.w * SC / 2 - 0.35) * M], wheels: [-1.0 * M, g(-1), 0], push: [bx * M, g(bx, -5) + 0.15 * M, -5 * M], all: [-1 * M, g(-1), 0] };
}
export const views = [
  { name: 'all', at: 'all', yaw: 0.9, pitch: 0.45, dist: 9 },
  { name: 'crushed under the track', at: 'exc', yaw: 0.6, pitch: 0.55, dist: 1.4 },
  { name: 'wheels: brick run over, block crushed', at: 'wheels', yaw: -0.4, pitch: 0.5, dist: 2.2 },
  { name: 'a block shoved by the bucket', at: 'push', yaw: 2.4, pitch: 0.3, dist: 1.8 },
];
