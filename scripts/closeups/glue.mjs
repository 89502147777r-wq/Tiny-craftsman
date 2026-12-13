// The base coat (glue) on the owner's bare walls (tests/fixtures/owner-house.json.gz; his screenshot 2026-12-12: glue over the air at the
// open corner, missing by the step and the slab's edge): every face of «Фасад» without insulation glued all over — only its masonry region.
export const size = [640, 640];
export async function setup() {
  const tc = window.__tc, O = tc.objects;
  const b0 = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await tc.importProject(new File([b0], 'owner.json.gz'));
  for (let i = 0; i < 4; i++) tc.simulate(1 / 30);
  const FA = await import('/src/world/facade.js'), K = 1 / (tc.MODEL_SCALE || 10.4651) / 1000, C = FA.CELL;
  for (const F of tc.wallView.facadeFaces()) {
    const R = F.region; if (!R?.length) continue;
    const r = O.all('facade').find((q) => Math.abs(q.ux - F.ux) < 1e-3 && Math.abs(q.uz - F.uz) < 1e-3 && q.sg === F.sg && Math.abs(q.P - F.P) < 1e-4 && Math.abs(q.y0 - F.y0) < 1e-4);
    if (r?.eps?.length) continue;
    const set = new Set();
    for (const q of R) for (let i = Math.floor(q[0] / C); i * C < q[2]; i++) for (let j = Math.floor(q[1] / C); j * C < q[3]; j++) if (FA.inRegion(F, i * C, j * C, (i + 1) * C, (j + 1) * C)) set.add(FA.ck(i, j));
    const rec = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, bare: true, glue: FA.runsOf(set) };
    if (r) O.update(r.id, rec); else O.add({ type: 'facade', ...rec });
  }
  // (and the window in the room's open side — between the back wall's end and the pier, in the wall's thickness: the owner's «зелёный проём»)
  const W = await import('/src/tools/windowFit.js'), THREE = await import('three'), R = W.recessAt(tc, new THREE.Vector3(-1100 * K, 5046 * K, -5900 * K));
  if (R?.ok) O.add({ type: 'window', key: 'floor', col: 'anth', w: R.w, h: R.h, t: R.t, x: R.x, y: R.y0, z: R.z, yaw: R.yaw, frame: true, slide: true });
  tc.wallView.dirty = true; tc.wallView.facadeDirty = true; for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
  window.__yawO = R ? R.yaw : 0;
  const wc = R ? [R.x, R.y0 + R.h * K / 2, R.z] : [0, 0, 0], ux = R ? Math.cos(R.yaw) : 1, uz = R ? -Math.sin(R.yaw) : 0, hw = R ? R.w * K / 2 : 0;
  return { C: [-500 * K, 3500 * K, -3000 * K], oc: [-2469 * K, 5600 * K, -7052 * K], st: [700 * K, 4600 * K, -1000 * K], room: [-200 * K, 5800 * K, -5900 * K],
    win: wc, wtop: [wc[0] + ux * (hw - 100 * K), R ? R.y1 - 60 * K : 0, wc[2] + uz * (hw - 100 * K)], wbot: [wc[0] - ux * (hw - 100 * K), R ? R.y0 + 60 * K : 0, wc[2] - uz * (hw - 100 * K)] };
}
export const views = [
  { name: 'from +x (the owner\'s side)', at: 'C', yaw: Math.PI / 2 + 0.5, pitch: 0.15, dist: 15 },
  { name: 'open corner: piers, wall ends', at: 'oc', yaw: -2.4, pitch: 0.15, dist: 4 },
  { name: 'the room inside (back wall, pier sides)', at: 'room', yaw: 'O+3.14', pitch: 0.1, dist: 1.6 },
  { name: 'window: outside, square on', at: 'win', yaw: 'O', pitch: 0.05, dist: 2.5 },
  { name: 'window: outside, 45°', at: 'win', yaw: 'O+0.8', pitch: 0.1, dist: 2.5 },
  { name: 'window: top corner close', at: 'wtop', yaw: 'O+0.5', pitch: -0.2, dist: 0.7 },
  { name: 'window: bottom close', at: 'wbot', yaw: 'O-0.5', pitch: 0.4, dist: 0.7 },
];
