// The film of the horse: is Tiny, the horse or the goat in the ground, in the air, in a wall, a bale or in each other; is the camera inside a thing.
(() => { const z = window.__rz, W = z.W, V = W.scene.position.constructor, r = window.__range || [0, 1e9], N = Math.min(Math.round(z.DUR * 30), r[1]), out = [], T = z.T, S = z.S;
  const add = (n, i, d) => { const l = out.findLast((o) => o.n === n); if (l && i - l.b <= 4) { l.b = i; l.m = Math.max(l.m, d); } else out.push({ n, a: i, b: i, m: d }); };
  const body = (root, n) => { const P = []; if (!root.visible || root.position.y < -5) return P; root.updateMatrixWorld(true); root.traverse((m) => { if (!m.isMesh || !m.visible) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += Math.max(1, a.count / n | 0)) { const q = new V(); m.getVertexPosition(i, q); P.push(q.applyMatrix4(m.matrixWorld)); } }); return P; };
  const B = { x0: -2.7, x1: 0.9, z0: -5.2, z1: -1.7 }, near = (A, C) => { let n = 0; for (const q of A) for (const e of C) if (q.distanceToSquared(e) < 0.0016) { n++; break; } return n; };
  for (let i = r[0]; i < N; i += 4) { z.film(i / 30, true); const t = i / 30, c = z.camera.position, H = body(z.horse.root, 420), G = body(z.goat.root, 320), P = body(z.tiny.root, 260), mud = t > T.rains - 0.3 && t < S[6];
    const bl = W.bales.filter((b) => b.visible && b.position.y < 0.6).map((b) => b.position), jump = t > T.climbs - 0.3 && t < T.fence + 0.4;
    for (const [n, Q] of [['horse', H], ['goat', G], ['tiny', P]]) { if (!Q.length) continue; const lo = Math.min(...Q.map((q) => q.y)); if (lo < (mud ? -0.34 : n === 'tiny' && t > S[6] - 0.15 && t < T.packs ? -0.27 : -0.06)) add(n + ' in the ground', i, -lo); if (lo > 0.09 && !(jump && n === 'goat')) add(n + ' in the air', i, lo);
      if (W.bp.right.visible && t > T.barn6 + 0.4) { let w = 0; for (const q of Q) if (q.z < B.z1 && q.z > B.z0 && q.y < 2.2 && (Math.abs(q.x - B.x0) < 0.05 || Math.abs(q.x - B.x1) < 0.05)) w++; if (w > 2) add(n + ' in the side wall', i, w); }
      let k = 0; for (const b of bl) for (const q of Q) if (Math.abs(q.x - b.x) < 0.40 && Math.abs(q.z - b.z) < 0.19 && q.y > b.y + 0.03 && q.y < b.y + 0.33) k++; if (k > 5) add(n + ' in a bale', i, k);
      let f = 0; for (const q of Q) if (q.y < 0.9 && q.z < 5.5 && Math.abs(q.x - 3.2) < 0.03) f++; if (f > 3 && !(jump && n === 'goat')) add(n + ' in the fence', i, f);
      const m = Math.min(...Q.map((q) => q.distanceTo(c))); if (m < 0.5) add('camera at the ' + n, i, m); }
    for (const [n, A, C] of [['tiny and the horse', P, H], ['tiny and the goat', P, G], ['the goat and the horse', G, H]]) { const k = near(A, C); if (k > (t > 4 && t < 8.7 ? 90 : 4)) add(n, i, k); }
    if (c.y < 0.05) add('camera in the ground', i, -c.y); }
  return out.map((o) => `${o.n} ${(o.a / 30).toFixed(1)}–${(o.b / 30).toFixed(1)} s, ${o.m.toFixed(2)}`).join('\n') || 'clean'; })()
