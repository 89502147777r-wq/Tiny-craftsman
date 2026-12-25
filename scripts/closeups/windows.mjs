// The windows side by side in the walls of one house (453): how wide their frames are seen, every pane tinted alike, by day before and after «Готово» and at night (lit rooms, a dark one)
export const size = [900, 420];
export { init } from './ready.mjs';
export async function setup() {
  const tc = window.__tc, M = 1 / 10.4651, CH = await import('/src/core/clientHouse.js'), K = await import('/src/world/openingKits.js'); window.__draw = tc.renderer.render; tc.renderer.render = () => {}; tc.settings.weather = 'clear';
  document.querySelector('.lv-pick .lv-main').click(); tc.levels.show?.(false);
  const w = (side, at, w, key, h = 1265, sill = 1012) => ({ side, at, w, h, sill, key }), fr = (n) => { for (let i = 0; i < n; i++) tc.simulate(1 / 30); };
  CH.clientHouse(tc, { belt: false, roof: null, col: 'white', cx: 0, cz: 0, a: 10.6, b: 7, courses: 12, inner: [{ id: 'i1', x: 0.3, from: -3.2, to: 3.2 }], ops: [w('n', -4, 1000, 'pvc1'), w('n', -1.8, 1500, 'pvc2'), w('n', 1.6, 2100, 'pvc3'), w('n', 4, 1500, 'pano'), w('s', -3.4, 1500, 'portal', 2277, 0), w('s', -1, 1200, 'floor', 2277, 0), { side: 's', at: 1.5, w: 1000, h: 2277, sill: 0, key: 'door1' }, w('s', 3.7, 1500, 'pano')] });
  tc.wallView.dirty = true; fr(20); await K.kitsPending(); fr(40); tc.setTool('orbit');
  // (cx + the look on the wall: from the street side and from the yard)
  window.__press = async () => { if (window.__pressed) return; window.__pressed = 1; tc.renderer.render = () => {}; document.getElementById('btn-ready').click(); fr(60); await new Promise((r) => setTimeout(r, 9000)); fr(10); tc.renderer.render = window.__draw; };
  window.__dark = async () => { await window.__press(); tc.renderer.render = () => {}; tc.sky.hour = 22; fr(30); const I = tc.gardenView.interior; if (I) I.children.filter((R) => R.userData.winIds?.length).forEach((R, i) => { R.userData.lit = i !== 0; }); fr(5); console.log('# night ' + (tc.sky?.night ?? '?') + ' rooms ' + (I?.children.length)); tc.renderer.render = window.__draw; };
  tc.renderer.render = window.__draw; return { one: [-4 * M, 0.175, -0.35], n: [0, 0.17, -0.35], s: [0, 0.15, 0.35] };
}
export const views = [
  { name: 'being built, north', at: 'n', yaw: Math.PI, pitch: 0.05, dist: 11 }, { name: 'being built, south', at: 's', yaw: 0, pitch: 0.05, dist: 11 },
  { name: 'lived in, north', at: 'n', yaw: Math.PI, pitch: 0.05, dist: 11, before: 'press' }, { name: 'lived in, south', at: 's', yaw: 0, pitch: 0.05, dist: 11 },
  { name: 'lived in, aslant', at: 'n', yaw: Math.PI + 0.6, pitch: 0.12, dist: 9, before: 'press' }, { name: 'night, south aslant', at: 's', yaw: 0.5, pitch: 0.1, dist: 9, before: 'dark' },
  { name: 'from above, north', at: 'n', yaw: Math.PI - 0.5, pitch: 0.4, dist: 11, before: 'press' }, { name: 'from above, south', at: 's', yaw: 0.5, pitch: 0.4, dist: 11 },
  { name: 'one frame', at: 'one', yaw: Math.PI + 0.25, pitch: 0.05, dist: 3.4 },
  { name: 'night, north', at: 'n', yaw: Math.PI, pitch: 0.05, dist: 11, before: 'dark' }, { name: 'night, south', at: 's', yaw: 0, pitch: 0.05, dist: 11 },
];
