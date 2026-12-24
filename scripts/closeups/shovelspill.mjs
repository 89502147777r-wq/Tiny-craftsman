// Set concrete spilt on the ground cleared by the shovel alone (441; the owner: «Почему снова не убирается лопатой лишний бетон») — a dab 2,2 × 0,7 m, 40–90 mm thick,
// before, a piece on the blade, after some strokes, and all of it gone
export const size = [640, 480];
export async function setup() {
  const tc = window.__tc, SC = (await import('/src/config.js')).MODEL_SCALE, M = 1 / SC, mm = M / 1000, t = tc.terrain, O = tc.objects, V = tc.camera.position.constructor, T = tc.shovelTool, mod = await import('/src/world/lumps.js'), draw = tc.renderer.render, off = () => { tc.renderer.render = () => {}; }, on = () => { tc.renderer.render = draw; };
  const c = t.cell / mm, C = []; for (let i = 0; i < 70; i++) for (let j = 0; j < 22; j++) { const a = (i - 34.5) / 35, b = (j - 10.5) / 11, d = Math.hypot(a, b) + 0.12 * Math.sin(i * 0.5) * Math.cos(j * 0.7); if (d < 0.95) C.push([Math.round((i - 34.5) * c), Math.round((j - 10.5) * c), Math.round(40 + 50 * Math.sqrt(1 - d * d)), 0]); }
  O.add({ type: 'lump', x: 0, z: 0, y: 0.1, yaw: 0, cells: C, cell: +c.toFixed(3), at: 'ground' }); tc.setTool('shovel'); for (let i = 0; i < 10; i++) tc.simulate(1 / 30);
  const g = (x, z) => new V(x, t.heightAt(x, z), z), left = () => O.all('lump').filter((r) => Math.abs(r.z) < M);
  let n = 0; const stroke = (tip) => { const L = left(); if (!L.length) return; const r = L[0], cs = Math.cos(r.yaw || 0), sn = Math.sin(r.yaw || 0), P = r.cells.map((q) => [r.x + q[0] * mm * cs + q[1] * mm * sn, r.z - q[0] * mm * sn + q[1] * mm * cs]), e = P.reduce((p, q) => (q[1] - 0.6 * q[0] > p[1] - 0.6 * p[0] ? q : p)); n++;
    T.down(g(e[0], e[1] + 60 * mm)); for (let i = 1; i <= 20 && T.state === 'dig'; i++) { T.move(g(e[0], e[1] + (60 - i * 25) * mm)); tc.simulate(1 / 30); } T.up(); for (let i = 0; i < 90 && T.state === 'dig'; i++) tc.simulate(1 / 30); for (let i = 0; i < 10; i++) tc.simulate(1 / 30); if (tip && T.state === 'loaded') { T.down(g(e[0], 3 * M)); T.up(); for (let i = 0; i < 40; i++) tc.simulate(1 / 30); } if (tip) T.finish?.(); };
  const at = (p) => { const e = tc.shovel.root; e.visible = true; window.__seen = p; };
  window.__hit = () => { off(); at(); const z = 0.35 * M; T.down(g(0, z + 60 * mm)); for (let i = 1; i < 12 && !T.blow; i++) { T.move(g(0, z + (60 - i * 25) * mm)); tc.simulate(1 / 30); } for (let i = 0; i < 40 && T.blow && !(T.blow.k === 0 && T.blow.t > 0.27); i++) tc.simulate(1 / 60); T._knock = () => {}; on(); };
  window.__lift = () => { off(); delete T._knock; T.up(); for (let i = 0; i < 90 && T.state === 'dig'; i++) tc.simulate(1 / 30); for (let i = 0; i < 12; i++) tc.simulate(1 / 30); at(); on(); }; window.__some = () => { off(); if (T.state === 'loaded') { T.down(g(0, 3 * M)); T.up(); for (let i = 0; i < 40; i++) tc.simulate(1 / 30); } for (let i = 0; i < 7; i++) stroke(true); on(); }; window.__all = () => { off(); while (left().length && n < 60) stroke(true); console.log('# strokes', n, left().length); on(); };
  return { all: [0, 0.1, 0.3 * M], edge: [0.8 * M, 0.11, 0.2 * M] };
}
export const views = [
  { name: 'the spill', at: 'all', yaw: 0.4, pitch: 0.7, dist: 4 },
  { name: 'a blow under the edge', at: 'all', yaw: 1.1, pitch: 0.4, dist: 2.2, before: 'hit' },
  { name: 'a piece on the blade', at: 'all', yaw: 0.4, pitch: 0.6, dist: 2.4, before: 'lift' },
  { name: 'after nine strokes', at: 'all', yaw: 0.4, pitch: 0.7, dist: 4, before: 'some' },
  { name: 'cleared', at: 'all', yaw: 0.4, pitch: 0.7, dist: 4, before: 'all' },
];
