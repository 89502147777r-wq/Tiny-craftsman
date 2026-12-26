// the walls of squared timber (456): a course on its jute, a corner, the pegs, an opening, its casing, the house
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, R0 = tc.renderer, draw = R0.render; R0.render = () => {};   // (nothing drawn while the scene is built: a frame takes half a minute here)
  const O = tc.objects, T = await import('three'), K = (await import('/src/config.js')).MODEL_SCALE, MM = 1 / 1000 / K, SX = await import('/src/world/sills.js'), WF = await import('/src/tools/windowFit.js'), PT = await import('/src/tools/pitchedTool.js'), WM = await import('/src/world/openingKits.js');
  for (const r of O.all()) O.remove(r.id);
  const sim0 = tc.simulate, R = tc.renderer, quiet = (n) => { const r = R.render; R.render = () => {}; for (let i = 0; i < n; i++) sim0(1 / 30); R.render = r; }, L = tc.logTool, P = tc.spileTool, v = (x, z) => new T.Vector3(x / K, tc.terrain.heightAt(x / K, z / K), z / K), st = (s, o) => { tc.settings.lgStage = s; if (o) tc.settings.lgOp = o; tc.applySettings(); }, hold = () => { tc.physJob.update = () => {}; };
  tc.settings.slW = 150; tc.settings.lgN = 20; P.setOut(P.plan(v(-4, -3), v(4, 3))); for (const r of O.all('spile')) O.update(r.id, { stage: 4, pad: true, lag: true });
  for (const g of SX.layout(O, 150)) { for (const { type, d, c, s0, s1, y, w, low, cuts } of g.pieces) O.add({ type, d, c, s0, s1, y, w, low, cuts }); for (const { type, d, c, s0, s1, y, h } of g.joists) O.add({ type, d, c, s0, s1, y, h }); }
  tc.setTool('logs'); for (const [k, x, z] of [['w1500', -1.6, 3], ['d1000', 1.8, 3], ['w1200', 4, 0.2]]) { st('plan', k); L.down(v(x, z), null); }
  const y0 = O.all('lhouse')[0].y, to = (k) => { tc.physJob?.abort(); for (const r of O.all('log')) if (r.r >= k) O.remove(r.id); st('lay'); while (L.plan()[0].k < k) { L.field(); tc.physJob.finish(); } }, clear = () => { tc.physJob?.abort(); for (const k of ['window', 'proof', 'interior']) for (const r of O.all(k)) O.remove(r.id); const h = O.all('lhouse')[0]; if (h.ops.some((o) => o.cased)) O.update(h.id, { ops: h.ops.map((o) => ({ ...o, cased: false })) }); };
  const row = (k, t) => { clear(); to(k); L.field(); quiet(Math.round(t * 30)); hold(); };
  window.__jute = () => row(2, 0.8); window.__lift = () => row(4, 3.5); window.__peg = () => row(3, 8.1); window.__down = () => row(3, 5.3);
  window.__roll = () => row(15, 5.6); window.__tilt = () => row(15, 4.4); window.__over = () => row(15, 7.3); window.__deck = () => { clear(); to(14); st('del'); quiet(100); };
  window.__corner = () => { clear(); to(5); st('del'); quiet(3); }; window.__open = () => { clear(); to(20); st('del'); quiet(3); };
  window.__case = () => { clear(); to(20); st('case'); L.casing([[L.plan()[0], L.plan()[0].h.ops[0]]]); quiet(100); hold(); };
  const cased = () => { clear(); to(20); st('case'); L.field(); tc.physJob.finish(); st('del'); };
  window.__cased = () => { cased(); quiet(3); };
  const house = async (night) => { cased(); await WM.loadKits(); for (const q of WF.findOpenings(tc)) { const door = (q.y1 - q.y0) / MM > 1900; O.add({ type: 'window', key: door ? 'door1' : 'pvc2', x: q.x, z: q.z, y: q.y0, w: Math.round(q.w > 50 ? q.w : q.w / MM), h: Math.round((q.y1 - q.y0) / MM), t: 145, yaw: q.yaw }); } const H = PT.findHouse(tc); O.add({ type: 'proof', ...H, y0: H.y0 - MM * 150, timber: true, style: 'gable', pitch: 35, eave: 500, cover: { kind: 'metal' }, po: 0, wings: H.wings.map((w) => ({ ...w })), done: { plate: true, joists: true, ridge: true, frame: true, memb: true, battens: true, cover: true, trim: true, gutter: true } }); if (night) { for (const r of O.all('proof')) O.remove(r.id); O.add({ type: 'interior', seed: 3 }); } quiet(night ? 60 : 10); };
  let up = false; window.__house = async () => { if (!up) { up = true; await house(false); } }; window.__in = async () => { await house(true); await new Promise((q) => setTimeout(q, 6000)); quiet(20); };
  tc.simulate = (t) => { const r = R.render; R.render = () => {}; sim0(t); R.render = r; };   // (moved on without a picture: one frame a view, not seven)
  const a = (x, dy, z) => [x / K, y0 + dy / K, z / K]; { const r = R.render; R.render = () => {}; await new Promise((q) => setTimeout(q, 4000)); R.render = r; }
  // (one frame a view, by the game's own pipeline: asked for by the close-up's own render, all the others left out)
  const loop = tc.pipeline.render; let ask = 0, on = false; tc.pipeline.render = function () { if (!ask) return; ask--; on = true; try { return loop.apply(this, arguments); } finally { on = false; } }; R0.render = function (sc) { if (sc === tc.scene && !on) { ask = 1; return; } return draw.apply(this, arguments); };
  return { c: a(4, 0.4, 3), side: a(0, 0.5, 3), w: a(-1.6, 1.6, 3), all: a(0, 1.2, 0), in: a(-1, 1.3, 0), wl: a(-1.6, 2.1, 3), dr: a(1.8, 1.9, 3), gb: a(4, 2.9, 1) };
}
export const views = [
  { name: 'jute rolled out', at: 'side', yaw: 0.5, pitch: 0.45, dist: 5, before: 'jute' },
  { name: 'a course carried', at: 'side', yaw: 0.6, pitch: 0.3, dist: 11, before: 'lift' },
  { name: 'pegs', at: 'c', yaw: 0.7, pitch: 0.4, dist: 2.4, before: 'peg' },
  { name: 'corner', at: 'c', yaw: 0.7, pitch: 0.45, dist: 1.8, before: 'corner' },
  { name: 'openings', at: 'all', yaw: 0.5, pitch: 0.25, dist: 12, before: 'open' },
  { name: 'casing going in', at: 'w', yaw: 0.4, pitch: 0.1, dist: 4.5, before: 'case' },
  { name: 'head and the gap', at: 'wl', yaw: 0.4, pitch: 0.05, dist: 1.6, before: 'cased' },
  { name: 'the house', at: 'all', yaw: 0.6, pitch: 0.25, dist: 15, before: 'house' },
  { name: 'the door and its boards', at: 'dr', yaw: 0.5, pitch: 0.05, dist: 2.6, before: 'house' },
  { name: 'the gable\'s foot', at: 'gb', yaw: 1.3, pitch: 0.05, dist: 2.6, before: 'house' },
  { name: 'up the skids', at: 'all', yaw: 0.6, pitch: 0.3, dist: 13, before: 'roll' },
  { name: 'the platforms', at: 'all', yaw: 0.5, pitch: 0.85, dist: 11, before: 'deck' },
  { name: 'the skids near', at: 'side', yaw: 1.1, pitch: 0.2, dist: 7, before: 'roll' },
  { name: 'one end ahead', at: 'side', yaw: 0.35, pitch: 0.25, dist: 9, before: 'tilt' },
  { name: 'over the edge', at: 'side', yaw: 0.6, pitch: 0.35, dist: 8, before: 'over' },
  { name: 'inside', at: 'in', yaw: 0.6, pitch: 0.9, dist: 9, before: 'in' },
];
