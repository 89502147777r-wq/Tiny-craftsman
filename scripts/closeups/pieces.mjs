// A slab over separate pieces of masonry (the owner, 2026-12-04, screenshots: an L-corner, a wall with a short return, two piers — «хотел
// сделать перекрытие, но не смог»): flush with the walls' outer faces / with an overhang on some sides / on all sides
export const size = [640, 480];
export async function setup() {
  const PIECES = [
    // [x0, z0, x1, z1] mm — runs of gas block 600 × 250 × 300, 10 courses
    [-2150, -2000, -950, -2000], [-2000, -1850, -2000, -650],        // the L at the back-left corner
    [2150, -2000, 1250, -2000], [2000, -1850, 2000, -150],           // the wall with a short return, back-right
    [-650, 2000, 50, 2000],                                          // a pier at the front
    [2000, 750, 2000, 2150],                                         // a short wall front-right
  ];
  const tc = window.__tc, THREE = await import('three'), S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S;
  for (const r of tc.objects.all().filter((q) => ['unit', 'belt', 'siteprop'].includes(q.type))) tc.objects.remove(r.id);
  const L = 600, H = 250, W = 300, g = tc.terrain.heightAt(0, 0) / S;
  for (const [x0, z0, x1, z1] of PIECES) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.max(1, Math.round(len / L)), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
    for (let r = 0; r < 10; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; tc.objects.add({ type: 'unit', kind: 'block', free: true, row: r, i: k, p: [MM(x0 + ux * s), MM(g + H / 2 + r * H), MM(z0 + uz * s)], s: [MM(len / n - 2), MM(H - 2), MM(W)], q: q.toArray() }); }
  }
  const top = MM(g + 10 * H);
  tc.simulate(0.05);
  const SL = await import('/src/tools/slab.js'), out = {}, wt = tc.wallTool, st = tc.settings;
  for (const [k, [x, z]] of Object.entries({ L: [-1500, -2000], wall: [2000, -1000], pier: [-300, 2000], short: [2000, 1500] })) {
    const F = SL.findSlab(tc, new THREE.Vector3(MM(x), top, MM(z)), null, null, 0);
    out[k] = F ? +F.area.toFixed(2) : null;
  }
  // the three ways of the owner's screenshots: flush (placed), then 300 on the side touched, then 300 all round
  const at = (x, z) => new THREE.Vector3(MM(x), top, MM(z));
  st.slabSides = 'one'; st.slabCant = 0;
  const F0 = wt._slabAt(at(-1500, -2000), null, null); tc.objects.add(F0.rec);
  st.slabCant = 300; const F1 = wt._slabAt(at(2000, 1500), null, null); out.side = F1 && { replace: !!F1.replace, area: +F1.area.toFixed(2), clip: F1.rec.clip?.map((v) => Math.round(v / S)), cants: F1.rec.cants };
  if (F1?.replace) { tc.objects.remove(F1.replace); tc.objects.add(F1.rec); }
  const F2 = wt._slabAt(at(-1500, -2000), null, null); out.side2 = F2 && { replace: !!F2.replace, area: +F2.area.toFixed(2), cants: F2.rec.cants };
  if (F2?.replace) { tc.objects.remove(F2.replace); tc.objects.add(F2.rec); }
  st.slabSides = 'all'; const F3 = wt._slabAt(at(-300, 2000), null, null); out.all = F3 && { area: +F3.area.toFixed(2), cants: F3.rec.cants, text: SL.cantText(F3.rec) };
  if (F3?.replace) { tc.objects.remove(F3.replace); tc.objects.add(F3.rec); }
  st.slabSides = 'one'; st.slabCant = 0;
  window.__ubox = out;
  return { all: [0, top, 0], edge: [MM(2350), top - MM(600), MM(-1000)] };
}
export const views = [{ name: 'all', at: 'all', yaw: 0.7, pitch: 0.7, dist: 11 }, { name: 'under the overhang, along a wall', at: 'edge', yaw: 1.57, pitch: 0.12, dist: 2.2, noShadow: true }];
