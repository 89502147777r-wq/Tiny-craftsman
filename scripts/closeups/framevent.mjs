// The frame clad in «Фасад» as a ventilated facade (376, the realist's second sheet): the scene of framefacade.mjs, brackets on the
// concrete (extensions on the columns), wool two layers on the columns, the membrane, the rails, HPL walnut panels.
// Corner glazing in a frame of columns (372+: the owner — a storey of columns with no column in one corner, the slab over three
// carries it): a floor slab on short piles, three columns 3 m on it, the slab over them; the corner glazing glass to glass from
// the open corner to the faces of the next columns (windowFit.findCorners → columnCorners).
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, V = tc.camera.position.constructor, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE;
  const SL = await import('/src/tools/slab.js'), WF = await import('/src/tools/windowFit.js');
  const X = [-2000, 2000], Z = [-4000, 0], g = tc.terrain.heightAt(0, 0);
  const col = (x, z, y0, h) => ({ type: 'column', sec: 'sq', a: 300, n: 10, course: 'block', tilt: [0, 0], x: x * S, z: z * S, y0, h: h * S, dep: 0, stage: 4, cage: true, fill: 1, on: 'concrete' });
  const cast = (at, cant) => { const P = SL.findPileSlab(tc, at, null, null, undefined, cant); const sl = tc.objects.add(P.rec); tc.objects.update(sl.id, { lv: sl.lv.map(() => Math.round(sl.H / S)), fill: 1, stripped: true, set: true, castT: -1e6, pourT: -1e6, wetT: -1e6 }); tc.simulate(0.05); return tc.objects.get(sl.id); };
  for (const x of X) for (const z of Z) tc.objects.add(col(x, z, g, 500));
  tc.simulate(0.05);
  const f = cast(new V(X[0] * S, g + 500 * S, Z[0] * S), 0), fy = f.top + f.H;
  // (the front right corner left open)
  for (const x of X) for (const z of Z) if (!(x === X[1] && z === Z[1])) tc.objects.add(col(x, z, fy, 3000));
  tc.simulate(0.05);
  cast(new V(X[0] * S, fy + 3000 * S, Z[0] * S), 0);
  const o = WF.findCorners(tc).find((c) => c.frame);
  if (o) tc.objects.add({ type: 'window', key: 'corner', col: 'anth', w: o.w, h: o.h, t: o.t, x: o.x, y: o.y0, z: o.z, yaw: o.yaw, corner: { O: o.O, dA: o.dA, dB: o.dB, wA: o.wA, wB: o.wB, floor: o.floor, frame: true } });
  // (the bays between the other columns: panoramic windows)
  for (const b of WF.findOpenings(tc).filter((q) => q.cols && q.ok)) tc.objects.add({ type: 'window', key: 'pano', col: 'anth', frame: true, w: b.w, h: b.h, t: b.t, x: b.x, y: b.y0, z: b.z, yaw: b.yaw });
  tc.wallView.dirty = true; for (let i = 0; i < 8; i++) tc.simulate(1 / 30);
  { const FC = await import('/src/world/facade.js'), { ext, OFF, CELL, cutPiece, ck, runsOf } = FC, FT = tc.wallTool.facade, st = tc.settings;
    tc.wallView._faces = null;
    const allCells = (F) => { const e = ext(F, OFF.fin), set = new Set(); for (let j = Math.floor(e[1] / CELL); j * CELL < e[3]; j++) for (let i = Math.floor(e[0] / CELL); i * CELL < e[2]; i++) { const a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; if (a > e[0] && a < e[2] && y > e[1] && y < e[3] && cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) set.add(ck(i, j)); } return runsOf(set); };
    const { railCols, bracketRows, onSolid, VENT_SUB } = FC, MM = (v) => v * S, save = (F, patch) => FT._save(F, patch, 'cu'), slots = (F, layer) => { st.facLayer = layer; return FT._areaSlots(F, ext(F, 0)).slots; }, key = 'hpl:walnut';
    // (the same frame clad as a ventilated facade: brackets on the concrete, the wool (two layers on the columns), the membrane, the rails, the panels)
    for (const F of FT.faces().filter((F) => F.frame)) {
      const cols = railCols(F), rows = bracketRows(F), br = [], rl = [], mb = [];
      for (const a of cols) for (const y of rows) { if (!onSolid(F, a, y) || F.holes.some((q) => a > q[0] - MM(60) && a < q[2] + MM(60) && y > q[1] - MM(80) && y < q[3] + MM(80))) continue; br.push([a, y]); }
      const er = ext(F, OFF.rl);
      for (const a of cols) { let pieces = [[er[1] + MM(20), er[3] - MM(20)]]; for (const q of F.holes) if (a > q[0] - MM(40) && a < q[2] + MM(40)) pieces = pieces.flatMap(([p, r]) => (q[3] <= p || q[1] >= r ? [[p, r]] : [[p, q[1] - MM(20)], [q[3] + MM(20), r]])); for (const [p, r] of pieces) if (r - p > MM(140) && br.filter(([ba, by]) => Math.abs(ba - a) < MM(5) && by >= p - MM(60) && by <= r + MM(60)).length >= (r - p > MM(300) ? 2 : 1)) rl.push([a, p, r]); }
      const em = ext(F, OFF.mb); for (let a = em[0]; a < em[2] - MM(10); a += MM(VENT_SUB.mbW - VENT_SUB.mbLap)) mb.push([a, em[1], Math.min(em[2], a + MM(VENT_SUB.mbW)), em[3]]);
      st.facVent = key; save(F, { br }); save(F, { mw: slots(F, 'mw') }); save(F, { mb }); save(F, { rl }); save(F, { vp: slots(F, 'vp').map((q) => [...q, key]) });
    }
    tc.wallView.dirty = true; for (let i = 0; i < 10; i++) tc.simulate(1 / 30); }
  const O = o ? o.O : [X[1] * S, Z[1] * S];
  return { all: [0, fy + 1500 * S, -2000 * S], corner: [O[0], fy + 1500 * S, O[1]], foot: [O[0], fy, O[1]], end: [(X[0] + 200) * S, fy + 1200 * S, (Z[1] + 150) * S], cap: [(X[0] + 150) * S, fy + 60 * S, (Z[1] + 200) * S], back: [X[0] * S - 0.03, fy + 80 * S, (Z[0] + 2000) * S] };
}
export const views = [
  { name: 'frame', at: 'all', yaw: 0.6, pitch: 0.2, dist: 11 },
  { name: 'corner', at: 'corner', yaw: 0.7, pitch: 0.1, dist: 2.2 },
  { name: 'corner foot', at: 'foot', yaw: 0.6, pitch: 0.4, dist: 0.9 },
  { name: 'leg at column', at: 'end', yaw: 0.3, pitch: 0.1, dist: 1.2 },
  { name: 'column foot', at: 'cap', yaw: 0.9, pitch: 0.45, dist: 1.2 },
  { name: 'band over glass', at: 'corner', yaw: 0.4, pitch: -0.2, dist: 2.6 },
  { name: 'reveal (bay)', at: 'back', yaw: -1.2, pitch: 0.12, dist: 1.4 },
];
