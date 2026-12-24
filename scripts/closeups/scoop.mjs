// Set concrete in the excavator's bucket (437): the owner's spilt pieces scooped off the ground — how they lie in it
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, m = 1 / (await import('/src/config.js')).MODEL_SCALE, LV = tc.lumpView, V = tc.camera.position.constructor, draw = tc.renderer.render, fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); }; tc.renderer.render = () => {};
  await tc.importProject(new File([await (await fetch('/tests/fixtures/owner-bricks.json.gz')).blob()], 'o.json.gz')); fr(8);
  const mt = tc.machineTool; tc.setTool('machine'); await mt.ensure(); mt.enter('excavator'); for (let i = 0; i < 400 && !(mt.driving && mt.drv === 'excavator'); i++) await new Promise((r) => setTimeout(r, 50));
  const E = mt.exc, z = -4.6; mt.excMode = 'dig'; E.x = 1.75 * m; E.z = (z + 7) * m; E.yaw = Math.PI / 2; E.swing = E.swingGoal = 0; E._apply(); fr(1); mt._ad = null; let done = false;
  mt.autoExc = { swing: Math.PI / 2, dig: 0, dump: -Math.PI / 2, lift: 3000, dumpH: 1900, reach: 3500, drag: 1, onPhase: (p) => { if (p === 'lower') { const e = E.teethWorld(new V()); E.x += 1.75 * m - e.x; E.z += z * m - e.z; E._apply(); } if (p === 'swing') done = true; } };
  for (let i = 0; i < 900 && !done; i++) fr(1); mt.autoExc = null; mt.joystick('l', 0, 0); mt.joystick('r', 0, 0); fr(60); tc.renderer.render = draw; window.__ubox = { held: LV.holds.map((h) => [h.st, +(h.s / h.len).toFixed(2)]) };
  const c = E.mouthWorld(new V()), t = E.teethWorld(new V()), y = Math.atan2(t.x - c.x, t.z - c.z); window.__yawO = y; return { b: c.toArray() };
}
export const views = [
  { name: 'into the bucket, over its teeth', at: 'b', yaw: 'O0', pitch: 0.7, dist: 2.6 },
  { name: 'from above', at: 'b', yaw: 'O0', pitch: 1.35, dist: 2.6 },
  { name: 'from the side', at: 'b', yaw: 'O1.4', pitch: 0.35, dist: 3.2 },
];
