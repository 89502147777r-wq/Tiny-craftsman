// The machines' glass (367): the skid steer's and the truck's windows plain see-through glass (no transmission — it drew the
// whole scene a second time each frame), seen from outside.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, mt = tc.machineTool, t = tc.terrain, g = t.heightAt(0, 0);
  tc.setTool('machine'); await mt.ensure();
  mt.enter('loader'); for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
  mt.loader.place(t, 0, 0, 0); mt.exit?.();
  mt.enter('truck'); for (let i = 0; i < 200 && !mt.driving; i++) await new Promise((r) => setTimeout(r, 50));
  mt.truck.place?.(t, 6 / SC, 3 / SC, 0); mt.exit?.();
  tc.simulate(0.2);
  return { loader: [0, g + 1.3 / SC, 0], truck: [6 / SC, g + 2 / SC, 3 / SC] };
}
export const views = [
  { name: 'loader back', at: 'loader', yaw: 4.74, pitch: 0.12, dist: 3 },
  { name: 'loader back 60', at: 'loader', yaw: 3.7, pitch: 0.2, dist: 3 },
  { name: 'loader front', at: 'loader', yaw: 1.6, pitch: 0.12, dist: 4 },
  { name: 'truck cab', at: 'truck', yaw: 0.5, pitch: 0.1, dist: 6 },
];
