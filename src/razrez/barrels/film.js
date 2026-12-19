// The water test (the owner 2026-12-19): a barrel on two pallets, a pipe over it with a ball valve; the valve opens, the water comes
// under pressure into the barrel; the barrel's front wall fades to clear so the water is seen inside. 5 s.
export const DUR = 5;
const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
export const SHOT0 = { pos: [1.0, 2.05, 3.4], at: [0, 1.0, 0], fov: 36 }, SHOT1 = { pos: [0.72, 1.9, 2.75], at: [0, 0.95, 0], fov: 36 };
export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  // (from above the rim: the jet is seen against the sand, not the pale sky)
  const k = ease(t / DUR), lerp = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
  return { day: 1, t, cam: { pos: lerp(SHOT0.pos, SHOT1.pos), at: lerp(SHOT0.at, SHOT1.at), fov: 36 },
    valve: ease((t - 0.25) / 0.35),              // (the lever: across the pipe → along it in 0,35 s)
    flowOn: 0.62,                                // (the water leaves the nozzle)
    clear: ease((t - 1.3) / 1.3), labels: {} };   // (the front wall: opaque → clear)
}
