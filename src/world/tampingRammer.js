import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';

// A tamping rammer («нога») of the 60–70 kg class, 965 mm high, its shoe 280 × 330 — what a trench 400 mm wide is rammed with, a plate does not go in
// (441, the realist). No free model of one was found, so it is made here in real millimetres as the plate compactor is. Local frame: x across, y up,
// z forward (the way it goes); the origin under the middle of the shoe. lower – the shoe and its leg; bellows; upper – the engine, the tank, the handle
const S = 1 / 1000 / MODEL_SCALE, LEAN = 0.17;   // (the leg leans forward ~10°: so it walks)
export function makeTampingRammer() {
  const root = new THREE.Group(); root.name = 'tamping-rammer';
  const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const M = { steel: std(0x77797c, 0.4, 0.85), worn: std(0x9a9c9e, 0.32, 0.9), wood: std(0x8a6a45, 0.8), rubber: std(0x121212, 0.85), yellow: std(0xe8a90e, 0.45, 0.1), black: std(0x18191a, 0.6, 0.25), alu: std(0xa7abaf, 0.45, 0.8), tank: std(0xd8d4c8, 0.5) };
  const add = (g, geo, m, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const q = new THREE.Mesh(geo, m); q.scale.setScalar(S); q.position.set(x * S, y * S, z * S); q.rotation.set(rx, 0, rz); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (r, l, r2 = r, n = 22) => new THREE.CylinderGeometry(r2, r, l, n), tube = (p, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(...v)), false, 'catmullrom', 0.15), 40, r, 10);
  const lower = new THREE.Group(), leg = new THREE.Group(), upper = new THREE.Group(), bellows = new THREE.Group(); leg.rotation.x = LEAN; leg.position.y = 0;
  // the shoe: a steel sole turned up before and behind, a laminated wooden block on it
  { const p = new THREE.Shape(); p.moveTo(-150, 0); p.lineTo(120, 0); p.quadraticCurveTo(158, 2, 166, 42); p.lineTo(158, 44); p.quadraticCurveTo(148, 10, 118, 8); p.lineTo(-148, 8); p.quadraticCurveTo(-158, 12, -160, 28); p.lineTo(-168, 26); p.quadraticCurveTo(-166, 2, -150, 0);
    const g = new THREE.ExtrudeGeometry(p, { depth: 280, bevelEnabled: false, curveSegments: 8 }); g.translate(0, 0, -140); g.rotateY(-Math.PI / 2); add(lower, g, M.worn); add(lower, box(264, 34, 262), M.wood, 0, 25, -10); add(lower, box(190, 12, 200), M.steel, 0, 48, -8);
    for (const x of [-80, 80]) for (const z of [-80, 62]) add(lower, cyl(11, 14, 11, 6), M.steel, x, 58, z); }
  add(leg, cyl(62, 60, 54), M.steel, 0, 80, -8); lower.add(leg);
  // the bellows: folds of rubber between the leg and the case
  for (let k = 0; k < 9; k++) { add(bellows, cyl(74, 11, 58), M.rubber, 0, 118 + k * 22, 0); add(bellows, cyl(58, 11, 74), M.rubber, 0, 129 + k * 22, 0); }
  bellows.rotation.x = LEAN;
  // the case, the engine across it, the tank behind, the handle's hoop
  const u = new THREE.Group(); u.rotation.x = LEAN; upper.add(u);
  add(u, cyl(78, 40, 78), M.black, 0, 335, 0); add(u, cyl(70, 190, 80), M.alu, 0, 440, 0); add(u, box(150, 170, 150), M.alu, 0, 585, 5); add(u, cyl(74, 60, 74), M.black, -95, 590, 5, 0, Math.PI / 2);
  for (let k = 0; k < 6; k++) add(u, box(128, 5, 118), M.alu, 0, 520 + k * 17, 118); add(u, box(118, 92, 60), M.black, 0, 560, 190); add(u, box(120, 80, 90), M.black, 105, 600, 40);   // (the cylinder's fins, the silencer, the air cleaner)
  { const g = new THREE.CapsuleGeometry(78, 150, 6, 18); g.rotateZ(Math.PI / 2); add(u, g, M.tank, 0, 745, -30); add(u, cyl(24, 22, 24), M.black, 62, 830, -30); add(u, box(216, 26, 176), M.yellow, 0, 672, -10); }
  for (const x of [-1, 1]) { add(u, tube([[x * 62, 470, -60], [x * 150, 560, -170], [x * 185, 760, -300], [x * 185, 800, -80], [x * 165, 800, 130], [x * 60, 790, 190], [0, 790, 195]], 15), M.yellow); add(u, cyl(23, 40, 23), M.rubber, x * 84, 470, -58, 0, Math.PI / 2); }
  add(u, tube([[-185, 762, -300], [-120, 775, -345], [120, 775, -345], [185, 762, -300]], 15), M.yellow); add(u, tube([[-95, 775, -345], [95, 775, -345]], 21), M.rubber); add(u, box(16, 12, 74), M.black, 200, 790, -240);
  root.add(lower, bellows, upper); root.userData = { lower, bellows, upper }; return root;
}
// it jumps: the shoe up 55 mm and down hard some eleven times a second, the engine above it hardly moves, the bellows between them give
export function jumpRammer(root, on, t) {
  const { lower, bellows, upper } = root.userData, f = (t * 11) % 1, k = on ? Math.max(0, Math.sin(f * Math.PI * 1.25)) * (f < 0.8 ? 1 : 0) : 0, h = 55 * k;
  lower.position.set(0, h * S, h * 0.17 * S); upper.position.y = (on ? 26 + Math.sin(t * 69) * 7 : 0) * S; const gap = 198 + upper.position.y / S - h; bellows.scale.y = gap / 198; bellows.position.y = (h + 118 * (1 - gap / 198)) * S;
}
