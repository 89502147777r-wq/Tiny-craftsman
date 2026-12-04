export const size = [320, 240];
export async function setup() {
  const U = await import('/scripts/closeups/ubox.mjs'); const t = await U.setup();
  const tc = window.__tc, S = 1 / 1000 / (await import('/src/config.js')).MODEL_SCALE, FC = await import('/src/world/facade.js'), FT = tc.wallTool.facade, mm = (v) => Math.round(v / S);
  const out = {};
  for (const F of FT.faces().filter((q) => q.cheek)) {
    const sl = (FT._rec(F)?.eps || []).filter((q) => q[1] < 1800 * S && q[3] > 1750 * S);
    out[(F.cheek === true ? 'cheek' : 'end') + ':' + mm(F.P) + ':' + mm(F.a0)] = { raw: sl.map((q) => q.map((v) => typeof v === 'number' ? +(v / S).toFixed(1) : v)), a: [mm(F.a0), mm(F.a1)], cn: [F.cn0?.run != null ? mm(F.cn0.run) : null, F.cn1?.run != null ? mm(F.cn1.run) : null], rows: FC.epsRows(F).map((r) => [mm(r[0]), mm(r[1]), r[2], r[3] || '']),
      sl: sl.map((q) => FC.cutPiece(F, q, FC.OFF.eps).map((r) => r.map(mm))), on: FC.epsOn(F, FT._rec(F), (G) => FT._rec(G)).filter((r) => r[1] < 1800 * S && r[3] > 1740 * S).map((r) => r.map((v) => +(v / S).toFixed(1))), y0: +(F.y0 / S).toFixed(1), Gy0: [F.cn0, F.cn1].map((c) => c ? +(c.G.y0 / S).toFixed(1) : null), CELL: FC.CELL / S };
  }
  window.__ubox = out;
  return t;
}
export const views = [];
