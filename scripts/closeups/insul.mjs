// Boards of insulation on the faces of their own of the owner's house with an annex (tests/fixtures/owner-annex.json.gz; the owner 2026-12-15:
// «делай, и по торцам и перекрытиям наверно тоже, но отдельными листами»): every face of «Фасад» boarded with EPS — the walls, and the piers,
// wall ends, the niche of the roller shutter, the annex's sides and the slab's edges (faces of their own: boards cut to their masonry, run on
// by their thickness at its ends).
export const size = [640, 640];
export async function setup() {
  const b0 = await (await fetch('tests/fixtures/owner-annex.json.gz')).blob(); await window.__tc.importProject(new File([b0], 'owner.json.gz'));
  for (let i = 0; i < 4; i++) window.__tc.simulate(1 / 30);

  const tc = window.__tc, O = tc.objects, K = 1 / ((await import('/src/config.js')).MODEL_SCALE) / 1000, FA = await import('/src/world/facade.js');
  const area = (L) => L.reduce((u, r) => u + Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]), 0) / K / K / 1e6;
  const res = { faces: 0, own: 0, reg: 0, cov: 0, out: 0, ex: [] };
  for (const F of tc.wallView.facadeFaces()) {
    if (!F.region?.length || F.y1 - F.y0 < 50 * K || F.a1 - F.a0 < 50 * K) continue;
    const slots = []; for (const r of FA.epsRows(F)) for (const p of FA.epsRow(F, r)) { const n = p[2]; slots.push([p[0], r[0], p[1], r[1], p[0], p[1], ...(n ? [n.g, n.x0, n.x1, n.lowMain ? 1 : 0] : [])].map((v) => +v.toFixed(6))); }
    const pcs = slots.flatMap((s) => FA.cutPiece(F, s, FA.OFF.eps));
    if (!F.coatOnly) { const r = O.all('facade').find((q) => FA.recOf([q], F)); if (r) O.update(r.id, { eps: [...(r.eps || []), ...slots] }); else O.add({ type: 'facade', ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, eps: slots, bare: false }); continue; }
    res.own++;
    // (pieces past the region + its run-on, and the region left bare)
    const R = F.region.map((g) => [g[0] - (g.e0 ? FA.OFF.eps : 0), g[1], g[2] + (g.e1 ? FA.OFF.eps : 0), g[3]]);
    const ov = (p, q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])) / K / K / 1e6;
    const pa = area(pcs), inR = pcs.reduce((u, p) => u + R.reduce((v, g) => v + ov(p, g), 0), 0), ra = area(F.region), rc = F.region.reduce((u, g) => u + pcs.reduce((v, p) => v + ov(p, g), 0), 0);
    res.reg += ra; res.cov += rc; res.out += pa - inR;
    if (rc < ra * 0.95 && res.ex.length < 6) res.ex.push({ P: Math.round(F.P / K), w: Math.round((F.a1 - F.a0) / K), h: Math.round((F.y1 - F.y0) / K), conc: F.conc, reg: +ra.toFixed(2), cov: +rc.toFixed(2), slots: slots.length });
    // save as a record so a render shows it
    const r = O.all('facade').find((q) => FA.recOf([q], F));
    const rec = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, eps: slots, bare: false };
    if (r) O.update(r.id, { eps: [...(r.eps || []), ...slots] }); else O.add({ type: 'facade', ...rec });   // (faces in one plane share one record)
  }
  for (const k of ['reg', 'cov', 'out']) res[k] = +res[k].toFixed(2);
    tc.wallView.dirty = true; tc.wallView.facadeDirty = true; for (let i = 0; i < 6; i++) tc.simulate(1 / 30);
  window.__ubox = res;
  return { annex: [2600 * K, 2300 * K, 4400 * K], niche: [-3358 * K, 2300 * K, 3489 * K], pier: [-1474 * K, 2900 * K, 5426 * K], edge: [0 * K, 4660 * K, 5450 * K], end: [536 * K, 2900 * K, 5398 * K] };
}
export const views = [
  { name: 'annex and the house: all boarded', at: 'annex', yaw: 2.6, pitch: 0.35, dist: 7 },
  { name: 'the niche of the roller shutter', at: 'niche', yaw: -1.2, pitch: 0.1, dist: 4 },
  { name: 'a pier, close', at: 'pier', yaw: 0.5, pitch: 0.1, dist: 1.5 },
  { name: 'slab edge: boards cut to its depth', at: 'edge', yaw: 0.3, pitch: -0.15, dist: 2 },
  { name: 'a wall end, close', at: 'end', yaw: -0.6, pitch: 0.1, dist: 1.2 },
];
