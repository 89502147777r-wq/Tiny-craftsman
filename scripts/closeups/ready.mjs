// «Готово» on a small two-storey house with a cantilever (449): the ground floor 8 × 7, the upper one 1,5 m out over the yard on its slab, a flat roof with eaves, an oak stair
export const size = [760, 460];
export const init = () => { localStorage.setItem('tc-career', JSON.stringify({ cash: 400000, n: 5, k: 5, top: 5, site: null, sold: [] })); localStorage.setItem('tc-slot', 'c5'); localStorage.setItem('tc-levels-seen', '1'); };
export async function setup() {
  const tc = window.__tc, O = tc.objects, M = 1 / 10.4651, MM = M / 1000, V = tc.camera.position.constructor, CH = await import('/src/core/clientHouse.js'), SL = await import('/src/tools/slab.js'), RF = await import('/src/world/roof.js');
  window.__draw = tc.renderer.render; tc.renderer.render = () => {}; console.log('# start'); tc.settings.weather = 'clear';
  document.querySelector('.lv-pick .lv-main').click(); tc.levels.show?.(false);
  const W = (side, at, w = 1500) => ({ side, at, w, h: 1265, sill: 1012, key: 'pvc2' }), F = (side, at, w) => ({ side, at, w, h: 2277, sill: 0, key: 'floor' }), D = (at) => ({ side: 'n', at, w: 1000, h: 2277, sill: 0, key: 'door1' }), N = (at) => ({ side: 'i1', at, w: 900, h: 2277, sill: 0 });
  const cx = 0, cz = 0, base = { belt: false, roof: null, col: 'anth', cx, cz }, g = { ...base, a: 8, b: 7, courses: 11, inner: [{ id: 'i1', x: 1.6, from: -3.2, to: 3.2 }], ops: [D(2.3), W('n', -1.6, 1800), F('s', -1.4, 2400), W('w', 0, 1800), N(-2.4)] };
  const u = { ...base, cz: cz + 0.75, a: 8, b: 8.5, courses: 11, inner: [{ id: 'i1', x: 1.6, from: -3.95, to: 3.95 }], ops: [W('n', -1.6, 1800), W('n', 2.7, 1200), F('s', -1.6, 2400), F('s', 2.6, 1200), W('w', -1.8), W('w', 1.8), N(-3), N(2.9)] };
  const log = (window.__log = []), { wt } = CH.clientHouse(tc, g), fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); }; tc.wallView.dirty = true; fr(6);
  const slab = (wt, z, cants, hole) => { const f = SL.findSlab(tc, new V((cx - 2) * M, wt, (z - 0.15) * M), null, null, 0, { follow: true, shape: 'walls', H: 200, fcants: cants }); if (!f?.rec) { log.push('no slab ' + f?.why); return null; } let r = f.rec; if (hole) { const h = SL.slabHole(r, ...hole.map((v) => v * M)); if (h.patch) r = { ...r, ...h.patch }; else log.push(h.why); } const id = O.add({ ...r, id: undefined }).id, b = O.get(id); O.add({ type: 'cage', beltId: id, ...SL.slabCage(b, O) }); O.update(id, { lv: b.lv.map(() => b.H / MM), fill: 1, pourT: -5000, castT: -5000, stripped: true, set: true }); return O.get(id); };
  const b1 = slab(wt, cz + 3.5, [[0, 1, 1500]], [2.6, -2, 3.65, 1.85]), top1 = b1.top + b1.H, P = CH.housePieces(u, top1 - 20 * MM + 0 * MM);
  for (const q of [...P.units, ...P.lintels, ...P.wins]) O.add(q); tc.wallView.dirty = true; fr(6);
  const b2 = slab(P.wt, cz + 5, [[0, 1, 600], [0, -1, 600], [1, 0, 600], [-1, 0, 600]]);
  const ar = RF.roofArea(b2, O.all('unit')), [i0, j0, i1, j1] = ar.bbox, c = b2.c, all = [[i0 * c, j0 * c, i1 * c, j1 * c]]; O.add({ type: 'roof', slab: b2.id, mem: 'graphite', cop: 'ral7016', vap: all, xps: all, wedge: all, memS: all, copS: 'all', grav: [] });
  const S1 = tc.wallTool.stair, s = tc.settings; await S1.V.models.load('oak').catch(() => {}); await S1.V.models.load('wood'); s.stairKind = 'ready'; s.stairModel = 'wood'; let Q = null; for (const f of [false, true]) { s.stairFlip = f; const q = S1.plan(new V(3.12 * M, wt - 2.7 * M, -0.1 * M)); if (q?.rec && !q.why && q.rec.dir[1] > 0) { Q = q; break; } Q ||= q; }
  if (Q?.rec) O.add({ ...Q.rec, kind: 'ready', model: 'wood' }); console.log('# stair'); log.push('stair ' + (Q?.why || 'ok'));
  const K = await import('/src/world/openingKits.js'); fr(20); await K.kitsPending(); fr(40); tc.setTool('orbit');
  console.log('# built');
  // the button itself
  window.__press = async () => { const t0 = performance.now(), n0 = tc.renderer.info.memory.textures; document.getElementById('btn-ready').click(); fr(60); const t1 = performance.now(); await new Promise((r) => setTimeout(r, 9000)); fr(10); return { build: Math.round(t1 - t0), n0, rec: O.all('interior') }; };
  return { all: [cx * M, 0.3, (cz + 0.7) * M], mid: [cx * M, wt, (cz + 0.7) * M] };
}
export const views = [{ name: 'the yard', at: 'all', yaw: 0.5, pitch: 0.2, dist: 19 }];
