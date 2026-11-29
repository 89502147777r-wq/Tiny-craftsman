// Shadows on the ground (360: the ground casts its shadow from a coarser copy): a dug pit's walls and the excavator by it, in the sun.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, t = tc.terrain, g0 = t.heightAt(0, 0);
  t.levelTo((x, z) => Math.abs(x) < 1.5 / SC && Math.abs(z) < 1 / SC, g0 - 1.2 / SC, [-2 / SC, -1.5 / SC, 2 / SC, 1.5 / SC]);
  tc.setTool('machine'); tc.machineTool.enter('excavator');
  for (let i = 0; i < 400 && !tc.machineTool.exc?.loaded; i++) await new Promise((r) => setTimeout(r, 50));
  const E = tc.machineTool.exc; E.place(t, -4 / SC, 0, 0); tc.machineTool.exit?.(); tc.simulate(0.2);
  tc.renderer.shadowMap.needsUpdate = true;
  return { pit: [0, g0 - 0.6 / SC, 0], exc: [-4 / SC, g0 + 1 / SC, 0], edge: [1.5 / SC, g0 - 0.6 / SC, 0] };
}
export const views = [
  { name: 'pit', at: 'pit', yaw: 0.6, pitch: 0.7, dist: 6 },
  { name: 'pit-edge', at: 'edge', yaw: 2.2, pitch: 0.45, dist: 2.5 },
  { name: 'excavator', at: 'exc', yaw: 0.9, pitch: 0.4, dist: 9 },
];
