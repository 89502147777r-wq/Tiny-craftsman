// Rounded corners (the owner's villas, 2026-12-06): the house with its front part standing out, the slab «По контуру стен» with 1500 all
// round and «Скругление углов» R 2000 — the formwork round the arcs, the cage; CAST=1 in the page: the slab cast, the formwork off
export const size = [640, 480];
export async function setup() {
  const SEGS = [[-4150, -3000, 4150, -3000], [4000, -2850, 4000, 2850], [4150, 3000, 1350, 3000], [1500, 3150, 1500, 3850], [1650, 4000, -1650, 4000], [-1500, 3850, -1500, 3150], [-1350, 3000, -4150, 3000], [-4000, 2850, -4000, -2850]];
  const tc = window.__tc, THREE = await import('three'), S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, MM = (v) => v * S;
  for (const r of tc.objects.all().filter((q) => ['unit', 'belt', 'siteprop'].includes(q.type))) tc.objects.remove(r.id);
  const L = 600, H = 250, W = 300, g = tc.terrain.heightAt(0, 0) / S;
  for (const [x0, z0, x1, z1] of SEGS) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = Math.max(1, Math.round(len / L)), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-uz, ux));
    for (let r = 0; r < 11; r++) for (let k = 0; k < n; k++) { const s = (k + 0.5) * len / n; tc.objects.add({ type: 'unit', kind: 'block', free: true, row: r, i: k, p: [MM(x0 + ux * s), MM(g + H / 2 + r * H), MM(z0 + uz * s)], s: [MM(len / n - 2), MM(H - 2), MM(W)], q: q.toArray() }); }
  }
  const top = MM(g + 11 * H);
  tc.simulate(0.05);
  const st = tc.settings; Object.assign(st, { slabShape: 'walls', slabSides: 'all', slabCant: 1500, slabRound: 2000 });
  const B = tc.wallTool._slabAt(new THREE.Vector3(MM(-3800), top, MM(-3000)), null, null);
  if (B) { tc.objects.add(B.rec); const SL = await import('/src/tools/slab.js'), cg = SL.slabCage(tc.objects.get(B.rec.id) || B.rec, tc.objects); cg.tied = true; tc.objects.add(cg);
    if (window.__cast) { const r = tc.objects.all('belt').find((q) => q.kind === 'slab'); tc.objects.update(r.id, { lv: r.lv.map(() => r.H / S), fill: 1, set: true, stripped: true, sidesOff: true }); } }
  Object.assign(st, { slabShape: 'walls', slabSides: 'one', slabCant: 0, slabRound: 0 });
  for (let k = 0; k < 4; k++) tc.simulate(0.05);
  window.__ubox = { area: B?.area, cants: B?.rec.cants };
{  const SL = await import('/src/tools/slab.js'), BL = await import('/src/tools/belt.js'), RB = await import('/src/world/rebar.js');
  const b = tc.objects.all('belt').find((q) => q.kind === 'slab'), cage = SL.slabCage(b, tc.objects);
  const mm = (v) => Math.round(v / S);
  const fl = () => tc.terrain.heightAt(0, 0);
  const F = SL.slabForm(b, () => fl(), null, null);
  const out = { round: b.round.map((r) => r.map((v, i) => i < 3 ? mm(v) : v)), H: mm(b.H), corners: [] };
  for (const [cs, ct, R, qs, qt] of b.round) {
    const inQ = (s, t) => (s - cs) * qs > 0 && (t - ct) * qt > 0, rad = (s, t) => Math.hypot(s - cs, t - ct);
    const o = { R: mm(R) };
    // deck rects in the quadrant: corners' radial distance beyond R
    let dmax = -1e9, dmin = 1e9, nd = 0;
    for (const [s0, t0, s1, t1] of F.deck) { for (const [s, t] of [[s0, t0], [s1, t0], [s0, t1], [s1, t1]]) if (inQ(s, t)) { const d = rad(s, t) - R; dmax = Math.max(dmax, d); } if (inQ((s0+s1)/2,(t0+t1)/2)) nd++; }
    // outermost deck boundary along rays: sample angles
    const deckAt = (s, t) => F.deck.some(([s0, t0, s1, t1]) => s >= Math.min(s0,s1) && s <= Math.max(s0,s1) && t >= Math.min(t0,t1) && t <= Math.max(t0,t1));
    const ray = [];
    for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI / 2; let r = R; while (deckAt(cs + qs * Math.cos(a) * r, ct + qt * Math.sin(a) * r) && r < R + S * 3000) r += S * 5; ray.push(mm(r - R)); }
    o.deckBeyondArcByRay = ray; o.nDeckRects = nd;
    // secondaries in quadrant: their end beyond arc, and the deck's free overhang beyond the last beam along rays
    const secs = F.sec.filter(([s0, t0, s1, t1]) => inQ((s0+s1)/2,(t0+t1)/2) || inQ(s0,t0) || inQ(s1,t1));
    o.nSec = secs.length;
    o.secEnds = secs.map(([s0, t0, s1, t1]) => { const a = rad(s0,t0)-R, e = rad(s1,t1)-R; return [inQ(s0,t0)?mm(a):null, inQ(s1,t1)?mm(e):null]; });
    const prims = F.prim.filter(([s0, t0, s1, t1]) => inQ((s0+s1)/2,(t0+t1)/2) || inQ(s0,t0) || inQ(s1,t1));
    o.prims = prims.map(([s0, t0, s1, t1, tim]) => [mm(rad(s0,t0)-R), mm(rad(s1,t1)-R), mm(Math.hypot(s1-s0,t1-t0)), tim ? 1 : 0]);
    // beam under deck point: any sec within 0? deck overhang past last sec at each ray
    const onSec = (s, t) => F.sec.some(([s0, t0, s1, t1]) => { const ax = Math.abs(s1-s0) > Math.abs(t1-t0); const w = S * 40; return ax ? (t >= t0 - w && t <= t0 + w && s >= Math.min(s0,s1) && s <= Math.max(s0,s1)) : (s >= s0 - w && s <= s0 + w && t >= Math.min(t0,t1) && t <= Math.max(t0,t1)); });
    // unsupported deck pieces: sample deck points in the quadrant beyond R-1000, distance to nearest sec
    let worst = 0;
    for (let a = 0; a <= 90; a += 3) for (let r = R - S*800; r < R + S * 600; r += S * 20) { const s = cs + qs * Math.cos(a*Math.PI/180) * r, tt = ct + qt * Math.sin(a*Math.PI/180) * r; if (!deckAt(s, tt)) continue; let dm = 1e9; for (const [s0, t0, s1, t1] of F.sec) { const ax = Math.abs(s1-s0) > Math.abs(t1-t0); if (ax) { if (s < Math.min(s0,s1) - S*1 || s > Math.max(s0,s1) + S*1) continue; dm = Math.min(dm, Math.abs(tt - t0)); } else { if (tt < Math.min(t0,t1) - S*1 || tt > Math.max(t0,t1)+S*1) continue; dm = Math.min(dm, Math.abs(s - s0)); } } worst = Math.max(worst, dm); }
    o.deckFarFromSecMax = mm(worst);
    // props near arc
    const props = F.props.map(([x, z]) => BL.toFrame(b, x, z)).filter(([s, t]) => inQ(s, t));
    o.propsInQuad = props.map(([s, t]) => mm(rad(s, t) - R));
    out.corners.push(o);
  }
  // rebar cover at arcs: every rod sampled, radial distance to arc (negative = inside)
  const rods = RB.rodsOf(cage); let worstR = -1e9, worstWhere = null, n = 0;
  for (const r of rods) for (let k = 0; k <= 20; k++) { const x = r[0] + (r[3]-r[0])*k/20, z = r[2] + (r[5]-r[2])*k/20; const [s, t] = BL.toFrame(b, x, z);
    for (const [cs, ct, R, qs, qt] of b.round) if ((s-cs)*qs > 0 && (t-ct)*qt > 0) { n++; const d = Math.hypot(s-cs,t-ct) - R + r[6]/2; if (d > worstR) { worstR = d; worstWhere = [mm(s), mm(t), mm(r[6])]; } } }
  out.rebarOuterSurfaceVsArc = { maxMm: mm(worstR), where: worstWhere, samples: n };
  // ubars: their uprights at arcs
  const ub = (cage.ubars||[]).map((u) => { const [s, t] = BL.toFrame(b, u[0], u[2]); for (const [cs, ct, R, qs, qt] of b.round) if ((s-cs)*qs > 0 && (t-ct)*qt > 0) return [mm(Math.hypot(s-cs,t-ct)-R), +(Math.atan2(u[4],u[3])*180/Math.PI).toFixed(0), mm(u[7])]; return null; }).filter(Boolean);
  out.ubarsAtArc = { n: ub.length, list: ub.slice(0, 40) };
  out.ubarsAll = (cage.ubars||[]).length;
  window.__ubox = out; }
  return { all: [0, top, MM(500)], arc: [MM(5064), top - MM(300), MM(-4064)], arcF: [MM(-5064), top - MM(300), MM(4064)], proj: [MM(2857), top - MM(200), MM(5357)] };
}
export const views = [];
