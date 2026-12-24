// The roof's membrane stapled to the rafters (the owner, 443: «почему мембрана прибивается молотком?»): the hand staple gun, its lever, the
// staples left in the lap. A free project, the client's house, the roof up to its rafters, a roll and a half of membrane on it.
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, O = tc.objects, THREE = await import('three'), C = await import('/src/core/clientHouse.js'), PT = await import('/src/world/pitched.js'), m = 1 / (await import('/src/config.js')).MODEL_SCALE, MM = m / 1000;
  for (const r of [...O.all('unit'), ...O.all('window'), ...O.all('proof'), ...O.all('belt'), ...O.all('outline')]) O.remove(r.id);
  C.clientHouse(tc, { cx: 0, cz: 0, a: 8, b: 6, courses: 11, ops: [], belt: true, roof: { style: 'gable' } });
  const r = O.all('proof')[0], w = r.wings[0], f = PT.wingShape(r, w), P = PT.planes(r, w, f)[0], F = PT.frameOf(f, P), x0 = P.xa(0), x1 = P.xb(0), xm = x0 + (x1 - x0) * 0.62;
  O.update(r.id, { done: { plate: true, joists: true, ridge: true, frame: true, memb: [[0, x0, x1, P.key, 0, PT.MEMB.roll * MM], [0, x0, xm, P.key, PT.MEMB.pitch * MM, (PT.MEMB.pitch + PT.MEMB.roll) * MM]] } });
  tc.wallView.dirty = true; tc.wallView.proofDirty = true; for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  const near = (x, t0) => PT.stapleSpots(r, 0, f, P, [x0, x1, t0, t0 + PT.MEMB.roll * MM]).sort((a, b) => Math.abs(a[0] - x) - Math.abs(b[0] - x))[0], p = F.pt(...near(xm - 400 * MM, PT.MEMB.pitch * MM), 2.3 * MM), low = F.pt(...near(xm + 900 * MM, 0), 0), HT = tc.handTools;
  for (let i = 0; i < 100 && !HT.tools.stapler.g.getObjectByName('body'); i++) await new Promise((q) => setTimeout(q, 200));
  window.__press = () => HT.set('stapler', p, F.n, F.et, 1); window.__up = () => HT.set('stapler', p.clone().addScaledVector(F.n, 45 * MM), F.n, F.et, 0); window.__off = () => HT.hide();
  // (444: the second roll half way, by the game's own job; the roof done — its eave from below and from the side)
  window.__roll = () => { O.update(r.id, { done: { plate: true, joists: true, ridge: true, frame: true, memb: [[0, x0, x1, P.key, 0, PT.MEMB.roll * MM]] } }); const T = tc.wallTool.proof, self = Object.create(T); Object.defineProperty(self, 'rec', { get: () => O.get(r.id) }); self._fitSpan({ wi: 0, f, P, key: P.key }, [x0, x1, P.key, PT.MEMB.pitch * MM, (PT.MEMB.pitch + PT.MEMB.roll) * MM], 'memb', () => {}); const J = tc.physJob; J.update(1.05); J.update = () => {}; };
  window.__rows = () => { tc.physJob?._clear(); tc.physJob = null; HT.hide(); O.update(r.id, { done: { plate: true, joists: true, ridge: true, frame: true, memb: true } }); };
  window.__eave = () => { O.update(r.id, { done: { plate: true, joists: true, ridge: true, frame: true, memb: true, battens: true, cover: true, trim: true, gutter: true } }); };
  const eave = F.pt(x0 + (x1 - x0) * 0.75, 0, 60 * MM), mid = F.pt(x0 + (x1 - x0) * 0.5, 1500 * MM);
  const yaw = Math.atan2(F.n.x, F.n.z); window.__yawI = yaw; window.__yawS = yaw + Math.PI / 2; window.__yawO = yaw + 0.7; tc.setTool('orbit');
  return { at: p.toArray(), low: low.toArray(), eave: eave.toArray(), mid: mid.toArray() };
}
export const views = [
  { name: 'on the roof', at: 'at', yaw: 'O', pitch: 0.6, dist: 5, before: 'press' },
  { name: 'pressed, from the side', at: 'at', yaw: 'S', pitch: 0.3, dist: 0.6, before: 'press' },
  { name: 'lifted', at: 'at', yaw: 'O', pitch: 0.5, dist: 0.7, before: 'up' },
  { name: 'staples in the lap', at: 'low', yaw: 'I', pitch: 0.9, dist: 1.1, before: 'off' },
  { name: 'the roll going', at: 'mid', yaw: 'O', pitch: 0.55, dist: 6.5, before: 'roll' },
  { name: 'the rolls laid', at: 'mid', yaw: 'I', pitch: 0.7, dist: 6, before: 'rows' },
  { name: 'the eave', at: 'eave', yaw: 'O', pitch: 0.12, dist: 1.6, before: 'eave' },
];
