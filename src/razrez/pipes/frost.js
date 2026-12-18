// Series 3 — hoarfrost as it grows (the realist 2026-12-18): not straight hairs (they read as fur or mould) but tufts of 2–4 flat feathery
// plates 0,5–6 mm — a stem with side branches at ±35°, white, matte, no glow; in patches, bare metal between.
import * as THREE from 'three';

let tex = null;
// the feather's alpha: a stem bottom to top, side branches shorter toward the tip
export function featherTex() {
  if (tex) return tex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 64, 128); x.strokeStyle = '#fff'; x.lineCap = 'round';
  x.lineWidth = 9; x.beginPath(); x.moveTo(32, 128); x.lineTo(32, 4); x.stroke();
  for (let y = 116; y > 10; y -= 14) { const L = 26 * (y / 128) + 3; x.lineWidth = 6;
    for (const s of [-1, 1]) { x.beginPath(); x.moveTo(32, y); x.lineTo(32 + s * L * 0.82, y - L * 0.57); x.stroke(); } }
  tex = new THREE.CanvasTexture(c); return tex;
}
// spots: [{ p: Vector3 (world or the parent's), n: the direction out, L: the length (m) }]; each spot a tuft of `per` feathers
export function frostTufts(spots, { per = 3, R = Math.random, parent, color = 0xf4f8ff } = {}) {
  const g = new THREE.PlaneGeometry(0.5, 1); g.translate(0, 0.5, 0);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, alphaMap: featherTex(), alphaTest: 0.2, side: THREE.DoubleSide });
  const N = spots.length * per, mesh = new THREE.InstancedMesh(g, m, N); mesh.frustumCulled = false; parent.add(mesh);
  const up = new THREE.Vector3(0, 1, 0), list = [];
  spots.forEach((s) => { const base = new THREE.Quaternion().setFromUnitVectors(up, s.n.clone().normalize()), d0 = R() * 0.5;
    for (let k = 0; k < per; k++) { const tilt = (0.45 + 0.25 * R()) * (k % 2 ? 1 : -1) * (k === 0 ? 0.3 : 1), spin = R() * Math.PI;
      const q = base.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spin, tilt)));
      list.push({ p: s.p, q, L: s.L * (0.6 + 0.4 * R()), d0: d0 + 0.08 * k }); } });
  const mm = new THREE.Matrix4(), sc = new THREE.Vector3(); let last = -1;
  function set(k) { if (Math.abs(k - last) < 0.003) return; last = k; mesh.visible = k > 0.01;
    list.forEach((f, i) => { const u = Math.max(0, Math.min(1, (k - f.d0) / 0.5)), L = f.L * u * u * (3 - 2 * u) + 1e-6; sc.set(L, L, L); mm.compose(f.p, f.q, sc); mesh.setMatrixAt(i, mm); });
    mesh.instanceMatrix.needsUpdate = true; }
  set(0);
  return { mesh, set, count: N };
}
