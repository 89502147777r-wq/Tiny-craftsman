// Stairs (391), on the plot of test 2st (the «Ibiza» pavilion, its floor cast, the «sail» slab over it with wells; the walls taken
// away to see in): a cast flight in its formwork with its cage (not poured), a cast flight poured and struck, a ready timber stair
// with balusters, a ready steel spiral.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects, T = tc.terrain, THREE = await import('three'), MM = (v) => v / 1000 / (tc.MODEL_SCALE || 10.4651);
  const b0 = await (await fetch('tests/fixtures/ibiza-2.json.gz')).blob(); await tc.importProject(new File([b0], 'ibiza-2.json.gz'));
  const SL = await import('/src/tools/slab.js'), B = await import('/src/tools/belt.js'), ST = await import('/src/world/stair.js'), CT = await import('/src/tools/concreteTools.js');
  const g = T.heightAt(MM(-9000), MM(9000));
  const ring = O.all('belt').find((b) => b.kind !== 'pool' && b.kind !== 'slab' && b.top - g > MM(3000) && B.beltContains(b, MM(0), MM(4171 - 150)));
  const F = SL.findSlab(tc, new THREE.Vector3(0, ring.top + ring.H - MM(20), MM(4021)), null, null, 0, { H: 300, bridge: 6000, cants: [[0, -1, 3000], [-1, 0, 2400]], within: [MM(-5000), MM(-2378), MM(4717), MM(4231)] });
  const fill = (r) => ({ ...r, lv: r.lv.map(() => r.H / MM(1)), sm: r.lv.map(() => 0.9), fill: 1 });
  const sl = O.add(fill(F.rec)), hl = [];
  for (const [x0, z0, x1, z1] of [[-200, 2600, 3800, 3800], [-200, 900, 3800, 2100], [-200, -800, 3800, 400]]) { const H = SL.slabHole(O.get(sl.id), MM(x0), MM(z0), MM(x1), MM(z1), false); hl.push(H.why || 'ok'); if (H.patch) O.update(sl.id, H.patch); }
  O.update(sl.id, fill(O.get(sl.id)));
  // (the walls and openings away — the camera sees in)
  for (const r of [...O.all('unit'), ...O.all('window')]) O.remove(r.id);
  tc.setTool('wall'); Object.assign(tc.settings, { wallKind: 'stair', stairKind: 'conc', stairStage: 'form', stairFlip: false }); tc.applySettings();
  const sw = tc.wallTool.stair, at = (x, z) => new THREE.Vector3(MM(x), T.heightAt(MM(x), MM(z)), MM(z)), log = { hl };
  // A: formwork and cage, not poured
  { const P = sw.plan(at(1800, 3200)); log.A = { why: P.why, note: P.note, words: sw.words(P.rec) }; sw._form(P); tc.physJob?.finish(); const r = O.all('stair').at(-1); sw._cage(O.get(r.id)); tc.physJob?.finish(); }
  // B: poured by the hose's channel, struck
  { const P = sw.plan(at(1800, 1500)); log.B = { why: P.why, words: sw.words(P.rec) }; sw._form(P); tc.physJob?.finish(); const r = O.all('stair').at(-1); sw._cage(O.get(r.id)); tc.physJob?.finish();
    const ch = new CT.StairChannel(tc, O.get(r.id)); ch.pour(0, ch.cap * 1.05); ch.write(tc); O.update(r.id, { pourT: tc.clock - 1e6 }); sw._strip(O.get(r.id)); tc.physJob?.finish(); }
  // C, D: ready ones
  // (ready ones go in at the finishing, on a storey they are made for (this one is 3,66 m — too tall for them): on the floor, 2,9 m)
  for (const [k, x, z] of [['wood', -3500, -1500], ['spiral_steel', -3750, 2200]]) { Object.assign(tc.settings, { stairKind: 'ready', stairModel: k, stairH: 2900 }); await sw.V.models.load(k); const P = sw.plan(at(x, z)); log[k] = { why: P.why, words: sw.words(P.rec) }; if (!P.why) sw._ready(P); tc.physJob?.finish(); }
  tc.wallView.dirty = true; for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  window.__ubox = log;
  const rs = O.all('stair'), mid = (r) => { const N = ST.stairNums(r), p = ST.stairPoint(r, N.L / 2, N.H / 2, 0); return [p.x, p.y, p.z]; }, foot = (r) => [r.x, r.y0 + MM(300), r.z];
  const topE = (r) => { const N = ST.stairNums(r), p = ST.stairPoint(r, N.L - 200, N.H - 500, 0); return [p.x, p.y, p.z]; };
  return { formTop: topE(rs[0]), castTop: topE(rs[1]), formMid: mid(rs[0]), formFoot: foot(rs[0]), castMid: mid(rs[1]), castFoot: foot(rs[1]), wood: rs[2] ? mid(rs[2]) : mid(rs[1]), spiral: rs[3] ? [rs[3].x, rs[3].y0 + MM(1400), rs[3].z] : mid(rs[1]) };
}
// (the flights run along x, up toward +x; the camera from −z / +z sides; yaw 0 looks along −z)
export const views = [
  { name: 'formwork side', at: 'formMid', yaw: 0, pitch: 0.1, dist: 5.5 },
  { name: 'formwork top', at: 'formMid', yaw: 0.6, pitch: 0.7, dist: 2.2 },
  { name: 'formwork foot', at: 'formFoot', yaw: -0.9, pitch: 0.3, dist: 1.6 },
  { name: 'heel side', at: 'formFoot', yaw: 0, pitch: 0.05, dist: 1.6 },
  { name: 'top end + starters', at: 'formTop', yaw: 0.3, pitch: -0.1, dist: 1.8 },
  { name: 'cast top end', at: 'castTop', yaw: 3.0, pitch: -0.15, dist: 2.0 },
  { name: 'cast side', at: 'castMid', yaw: 3.14, pitch: 0.1, dist: 4 },
  { name: 'cast soffit', at: 'castMid', yaw: 2.8, pitch: -0.25, dist: 2.4 },
  { name: 'cast steps', at: 'castFoot', yaw: -2.2, pitch: 0.35, dist: 2.0 },
  { name: 'ready timber', at: 'wood', yaw: 3.14, pitch: 0.15, dist: 5 },
  { name: 'ready spiral', at: 'spiral', yaw: 1.0, pitch: 0.15, dist: 4.5 },
];
