// Plaster on the owner's house (tests/fixtures/owner-house.json.gz): one wall being plastered (the strips rising, the trowel on the fresh
// layer, the level drawn across), then «Вся кладка» — every open face outside and inside, ends, the slabs' edges.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects;
  const b0 = await (await fetch('tests/fixtures/owner-house.json.gz')).blob(); await tc.importProject(new File([b0], 'owner.json.gz'));
  const PL = await import('/src/world/plaster.js'), K = 1 / (tc.MODEL_SCALE || 10.4651) / 1000;
  for (const r of O.all('plaster')) O.remove(r.id);
  const planes = PL.plasterPlanes(tc), area = (P) => P.bands.reduce((s, b) => s + b.iv.reduce((u, [a0, a1]) => u + (a1 - a0), 0) * (b.y1 - b.y0), 0);
  const mid = (P) => { const am = (P.a0 + P.a1) / 2, ym = (P.y0 + P.y1) / 2; return [P.n[0] * P.d + P.t[0] * am, ym, P.n[1] * P.d + P.t[1] * am]; };
  const outs = planes.filter((P) => P.out).sort((p, q) => area(q) - area(p)), ins = planes.filter((P) => !P.out).sort((p, q) => area(q) - area(p));
  const o0 = outs[0], i0 = ins[0];
  // (one wall being laid now: its record a moment ago — the view steps 0,3 s)
  O.add({ type: 'plaster', nx: o0.n[0], nz: o0.n[1], d: o0.d, a: (o0.a0 + o0.a1) / 2, t: (tc.clock || 0) + 0.05 });
  tc.wallView.dirty = true; for (let i = 0; i < 2; i++) tc.simulate(1 / 30);
  window.__now = () => { const r = O.all('plaster')[0]; if (r) O.update(r.id, { t: (tc.clock || 0) - 0.55 }); };
  window.__later = () => { for (const r of O.all('plaster')) O.remove(r.id); O.add({ type: 'plaster', all: true, t: (tc.clock || 0) - 5000 }); };
  const xs = planes.map(mid), C = [xs.reduce((s, p) => s + p[0], 0) / xs.length, 3000 * K, xs.reduce((s, p) => s + p[2], 0) / xs.length];
  window.__yawI = Math.atan2(i0.n[0], i0.n[1]); window.__yawO = Math.atan2(o0.n[0], o0.n[1]);
  const sl0 = planes.find((P) => P.out && P.y1 > 6900 * K && P.y0 < 6000 * K) || o0; window.__yawS = Math.atan2(sl0.n[0], sl0.n[1]);
  const lay = [o0.n[0] * o0.d + o0.t[0] * (o0.a0 + o0.a1) / 2, o0.y0 + 900 * K, o0.n[1] * o0.d + o0.t[1] * (o0.a0 + o0.a1) / 2];
  const cor = [o0.n[0] * o0.d + o0.t[0] * o0.a1, (o0.y0 + o0.y1) / 2, o0.n[1] * o0.d + o0.t[1] * o0.a1];
  const im = mid(i0), inEye = [im[0] + i0.n[0] * 1200 * K, 1700 * K + 0 * im[1], im[2] + i0.n[1] * 1200 * K];
  const sl = sl0;
  return { C, lay, cor, i0: [im[0], im[1], im[2]], slab: sl ? [sl.n[0] * sl.d + sl.t[0] * (sl.a0 + sl.a1) / 2, sl.y1 - 120 * K, sl.n[1] * sl.d + sl.t[1] * (sl.a0 + sl.a1) / 2] : im, open: [-2469 * K + 600 * K, 6000 * K, -7052 * K + 600 * K], inEye };
}
export const views = [
  { name: 'laying a wall (strips, trowel, level)', at: 'lay', yaw: 'O', pitch: 0.15, dist: 3.5, before: 'now' },
  { name: 'from +x (all)', at: 'C', yaw: Math.PI / 2, pitch: 0.15, dist: 16, before: 'later' },
  { name: 'from -x (all)', at: 'C', yaw: -Math.PI / 2, pitch: 0.15, dist: 16 },
  { name: 'outside corner', at: 'cor', yaw: 'O+0.7', pitch: 0.1, dist: 1.4 },
  { name: 'slab edge in the wall', at: 'slab', yaw: 'S', pitch: 0.05, dist: 1.6 },
  { name: 'open corner (inside faces)', at: 'open', yaw: -2.4, pitch: 0.1, dist: 2.5 },
];
