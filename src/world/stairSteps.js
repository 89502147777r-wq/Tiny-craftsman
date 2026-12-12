import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// A ready stair re-stepped to another count of risers (the owner, 2026-12-12: «готовые — по числу ступеней», not stretched): the
// model is cut into step slots by the planes between its steps (a straight one: u = x / going; a spiral one: u = the angle round
// its post in treads, the post itself by its height) — every triangle clipped at the slot boundaries — and the middle slots are
// repeated (or dropped) to the new count, each copy moved by whole steps of its own screw (a straight one: + going along, + rise
// up; a spiral one: turned round the post by its tread angle, + rise up). The stringers, the rails, the balusters are the same
// at every step, so the copies join; its foot and its top stay as made. Model metres, its first riser at the origin up +x
// (a spiral: its post on the origin); a spiral turned back so its top still arrives toward +x.
const R_POST = 0.12;   // (inside this radius a spiral's post: lifted, not turned)

function floatGeo(geo, m) {
  // (positions / normals / uv as plain floats in the stair's frame — meshopt keeps them quantized)
  const g = geo.index ? geo.toNonIndexed() : geo, nm = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  const n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = U ? new Float32Array(n * 2) : null, v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(m); pos.set([v.x, v.y, v.z], i * 3);
    if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], i * 3); } else nor.set([0, 1, 0], i * 3);
    if (uv) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); }
  }
  return { pos, nor, uv, n };
}

// a spiral's screw from its treads: the angle of each tread (the flat tops 0,25–0,6 m from the post) against its height
function spiralScrew(parts, h0, N) {
  const by = new Map();
  for (const { pos, nor, n } of parts) for (let t = 0; t < n; t += 3) {
    let ny = 0, cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { ny += nor[(t + k) * 3 + 1] / 3; cx += pos[(t + k) * 3] / 3; cy += pos[(t + k) * 3 + 1] / 3; cz += pos[(t + k) * 3 + 2] / 3; }
    const r = Math.hypot(cx, cz);
    if (ny < 0.85 || r < 0.25 || r > 0.6 || cy < 0.05) continue;
    const j = Math.round(cy / h0); if (j < 1 || j > N - 1) continue;   // (the treads only — not the landing on top: the realist)
    const e = by.get(j) || by.set(j, [0, 0]).get(j); e[0] += cx / r; e[1] += cz / r;
  }
  const js = [...by.keys()].sort((a, b) => a - b), ph = [];
  for (const j of js) { const [c, s] = by.get(j); let a = Math.atan2(s, c); if (ph.length) { const p = ph.at(-1)[1]; while (a - p > Math.PI) a -= 2 * Math.PI; while (a - p < -Math.PI) a += 2 * Math.PI; } ph.push([j, a]); }
  if (ph.length < 3) return null;
  // (least squares: φ = φ0 + θ j)
  const m = ph.length, sj = ph.reduce((s, q) => s + q[0], 0), sa = ph.reduce((s, q) => s + q[1], 0), sjj = ph.reduce((s, q) => s + q[0] * q[0], 0), sja = ph.reduce((s, q) => s + q[0] * q[1], 0);
  const th = (m * sja - sj * sa) / (m * sjj - sj * sj), p0 = (sa - th * sj) / m;
  return { th, p0 };
}

// (also its spiral's angle of a tread — for the hints: the going on the walking line, the headroom under the turn over)
export function spiralTheta(src, M) {
  if (!M.spiral || !src) return null;
  if (src.userData.theta !== undefined) return src.userData.theta;
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), parts = [];
  src.traverse((o) => { if (o.isMesh) parts.push(floatGeo(o.geometry, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))); });
  const S = spiralScrew(parts, M.H / M.risers, M.risers);
  return (src.userData.theta = S ? Math.abs(S.th) : null);
}

// n — its risers; D (mm, a spiral) — its new diameter: laid out again by the radius (its post, its rail, its balusters keep their
// sections — the band within 80 mm of its edge moved in whole, the treads shortened between: the realist 2026-12-12, not a scale
// that flattens the rail into an oval)
export function restep(src, M, n, D = null) {
  const N = M.risers, DN = n - N, h0 = M.H / N, g0 = M.going || 0.25, spiral = !!M.spiral;
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), parts = [];
  src.traverse((o) => { if (o.isMesh) { const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); parts.push({ ...floatGeo(o.geometry, m), mat: o.material }); } });
  const S = spiral ? spiralScrew(parts, h0, N) : null;
  if (spiral && !S) return null;
  // the steps that may be repeated: not its first two nor its last two (its newels, its landing — the realist); the copies in one
  // block from the middle, by its period (a model of pairs — one step of two kinds — copied by pairs)
  const a = spiral ? 1 : 0, b = spiral ? N - 1 : N - 2, lo = a + 2, hi = b - 2, P = spiral ? 2 * Math.PI / Math.abs(S.th) : 0;
  // the radial layout of a smaller spiral (model metres)
  const R0 = spiral ? M.D / 2 : 0, dR = spiral && D ? R0 - D / 2000 : 0, rIn = R_POST, rBand = R0 - 0.08;
  const radial = (r) => (r <= rIn ? r : r >= rBand ? r - dR : r - dR * (r - rIn) / (rBand - rIn));
  const uOf = (x, y, z, post) => {
    if (!spiral) return x / g0;
    const uy = y / h0 + 0.5;
    if (post) return uy;
    const u = (Math.atan2(z, x) - S.p0) / S.th + 0.5;
    return u + Math.round((uy - u) / P) * P;
  };
  // a point moved by d steps of its screw (a spiral's post: only lifted)
  const moveP = (x, y, z, d, turn) => {
    y += d * h0;
    if (!spiral) return [x + d * g0, y, z];
    if (!turn || !d) return [x, y, z];
    const c = Math.cos(-d * S.th), s = Math.sin(-d * S.th);   // (three.js: +angle about y turns +x toward −z; atan2(z, x) grows toward +z)
    return [x * c + z * s, y, -x * s + z * c];
  };
  const out = new THREE.Group();
  for (const pt of parts) {
    const { pos, nor, uv, n: nv } = pt, slots = new Map(), map = pt.mat?.map, rep = !!uv && !!map && map.wrapS === THREE.RepeatWrapping && map.wrapT === THREE.RepeatWrapping;
    // every triangle clipped into its slots (a polygon of vertices [x, y, z, nx, ny, nz, s, t, u, post, du, dv]); a spiral's post (a
    // triangle all within 0,12 m of its axis) by its height, lifted; all the rest — a tread with its hub too — by its angle, turned
    // whole (the realist: decided for the triangle, not for each corner)
    for (let t = 0; t < nv; t += 3) {
      let post = spiral;
      if (spiral) for (let k = 0; k < 3; k++) if (Math.hypot(pos[(t + k) * 3], pos[(t + k) * 3 + 2]) >= R_POST) post = false;
      // (the UV a step of its screw moves on, if its texture repeats: the triangle's UV gradient on the move — the grain of a stringer,
      // a rail runs on through the copies: the realist)
      let du = 0, dv = 0;
      if (rep) {
        const A = new THREE.Vector3(pos[t * 3], pos[t * 3 + 1], pos[t * 3 + 2]), B = new THREE.Vector3(pos[t * 3 + 3], pos[t * 3 + 4], pos[t * 3 + 5]), C = new THREE.Vector3(pos[t * 3 + 6], pos[t * 3 + 7], pos[t * 3 + 8]);
        const e1 = B.clone().sub(A), e2 = C.clone().sub(A), s1 = uv[t * 2 + 2] - uv[t * 2], t1 = uv[t * 2 + 3] - uv[t * 2 + 1], s2 = uv[t * 2 + 4] - uv[t * 2], t2 = uv[t * 2 + 5] - uv[t * 2 + 1];
        const m = A.clone().add(B).add(C).multiplyScalar(1 / 3), mv = new THREE.Vector3(...moveP(m.x, m.y, m.z, 1, !post)).sub(m);
        // (the move in the triangle's own coordinates e1, e2 — by least squares on its plane)
        const a11 = e1.dot(e1), a12 = e1.dot(e2), a22 = e2.dot(e2), b1 = mv.dot(e1), b2 = mv.dot(e2), det = a11 * a22 - a12 * a12;
        if (Math.abs(det) > 1e-12) { const x1 = (b1 * a22 - b2 * a12) / det, x2 = (a11 * b2 - a12 * b1) / det; du = x1 * s1 + x2 * s2; dv = x1 * t1 + x2 * t2; }
      }
      const poly = [];
      for (let k = 0; k < 3; k++) { const i = t + k, x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; poly.push([x, y, z, nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0, uOf(x, y, z, post), post ? 1 : 0, du, dv]); }
      // (one triangle, one branch of the spiral's turns: its other corners taken near the first)
      if (spiral && !post) {
        // (a corner near the axis has no angle of its own: a triangle reaching in there (a tread's hub) goes whole into the step of its
        // outermost corner, not clipped — the realist)
        const rs = poly.map((q) => Math.hypot(q[0], q[2])), far = rs.indexOf(Math.max(...rs));
        if (Math.min(...rs) < R_POST) for (const q of poly) q[8] = poly[far][8];
        else for (let k = 0; k < 3; k++) if (k !== far) poly[k][8] += Math.round((poly[far][8] - poly[k][8]) / P) * P;
      }
      const us = poly.map((q) => q[8]), k0 = Math.floor(Math.min(...us)), k1 = Math.floor(Math.max(...us) - 1e-9);
      for (let k = k0; k <= k1; k++) {
        let p = poly;
        if (k0 !== k1) for (const [lim, sg] of [[k, 1], [k + 1, -1]]) {
          const q = [];
          for (let e = 0; e < p.length; e++) {
            const A = p[e], B = p[(e + 1) % p.length], da = (A[8] - lim) * sg, db = (B[8] - lim) * sg;
            if (da >= 0) q.push(A);
            if ((da >= 0) !== (db >= 0)) { const f = da / (da - db); q.push(A.map((v, j) => v + (B[j] - v) * f)); }
          }
          p = q; if (p.length < 3) break;
        }
        if (p.length < 3) continue;
        const L = slots.get(k) || slots.set(k, []).get(k);
        for (let e = 1; e < p.length - 1; e++) L.push(p[0], p[e], p[e + 1]);
      }
    }
    // its period: a model whose steps come in two kinds (their triangles alternate) is copied by pairs
    let per = 1;
    if (hi - lo >= 3) { const c = (k) => (slots.get(k) || []).length; let alt = 0, same = 0; for (let k = lo; k + 2 <= hi; k++) { if (c(k) !== c(k + 1)) alt++; if (c(k) === c(k + 2)) same++; } if (alt > (hi - lo) / 2 && same >= hi - lo - 2) per = 2; }
    const m = Math.max(lo, Math.min(hi, Math.floor((lo + hi) / 2)));
    const P3 = [], N3 = [], UV = [];
    const emit = (list, d) => {
      for (const v of list) {
        const turn = spiral && !v[9];
        let [x, y, z] = moveP(v[0], v[1], v[2], d, turn);
        if (dR) { const r = Math.hypot(x, z); if (r > 1e-6) { const k = radial(r) / r; x *= k; z *= k; } }
        P3.push(x, y, z);
        let nx = v[3], nz = v[5];
        if (turn && d) { const c = Math.cos(-d * S.th), s = Math.sin(-d * S.th); [nx, nz] = [nx * c + nz * s, -nx * s + nz * c]; }
        N3.push(nx, v[4], nz); UV.push(v[6] + d * v[10], v[7] + d * v[11]);
      }
    };
    for (const [k, list] of slots) {
      if (k <= m) emit(list, 0);
      else if (DN >= 0 || k > m - DN) emit(list, DN);   // (fewer: the block just after the middle dropped)
      // (more: the module ending at the middle copied after it, in one block)
      if (DN > 0 && k <= m && k > m - per) for (let i = m + 1; i <= m + DN; i++) { const s0 = m - per + 1 + ((i - m - 1) % per); if (s0 === k) emit(list, i - k); }
    }
    if (!P3.length) continue;
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N3, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g = mergeVertices(g, 1e-5);   // (shared corners: a third of the memory — the realist)
    g.computeBoundingBox(); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, pt.mat); mesh.castShadow = true; mesh.receiveShadow = true; out.add(mesh);
  }
  // (a spiral: turned back by the steps added, its top arriving where it did)
  if (spiral) out.rotation.y = DN * S.th;
  return out;
}
