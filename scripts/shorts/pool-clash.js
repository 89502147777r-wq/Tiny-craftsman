// The film of the locked pool: is anyone in the ground or in a wall, is the camera in a body, does the camera keep a view longer than 5 s, does it jump.
(() => { const z = window.__rz, W = z.W, V = W.scene.position.constructor, r = window.__range || [0, 1e9], N = Math.min(Math.round(z.DUR * 30), r[1]), out = [], vw = []; let last = null;
  const add = (n, i, d) => { const l = out.findLast((o) => o.n === n); if (l && i - l.b <= 30) { l.b = i; l.m = Math.max(l.m, d); } else out.push({ n, a: i, b: i, m: d }); };
  const body = (root) => { const P = []; if (!root.visible) return P; root.updateMatrixWorld(true); root.traverse((m) => { if (!m.isMesh || !m.visible) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += Math.max(1, a.count / 220 | 0)) { const q = new V(); m.getVertexPosition(i, q); P.push(q.applyMatrix4(m.matrixWorld)); } }); return P; };
  const A = z.G, gy = (x, w) => z.api.top(x, w);
  for (let i = r[0]; i < N; i += 1) { const t = i / 30; z.film(t, false); const c = z.camera.position; const d = new V(); z.camera.getWorldDirection(d); vw.push([i, Math.atan2(d.x, d.z) * 57.3, Math.asin(d.y) * 57.3, c.x, c.y, c.z]);
    if (last && c.distanceTo(last) > 1.6) add('camera jumps', i, c.distanceTo(last)); last = c.clone(); if (i % 5) continue;
    if (z.G && !z.cutAt(t) && c.y < gy(c.x, c.z) + 0.05) add('camera in the ground', i, gy(c.x, c.z) - c.y);
    for (const [n, o] of [['tiny', z.tiny], ['neighbour', z.nb]]) { const P = body(o.root); if (!P.length) continue; let lo = 0; for (const q of P) lo = Math.max(lo, gy(q.x, q.z) - q.y); if (lo > 0.07) add(n + ' in the ground', i, lo); const m = Math.min(...P.map((q) => q.distanceTo(c))); if (m < 0.35) add('camera at ' + n, i, m); }
  }
  // views: side angle 20°, height 15°, moved less than a third
  let L = 0, at = 0; for (let i = 0; i < vw.length;) { let j = i, a = [1e9, -1e9], b = [1e9, -1e9]; while (j < vw.length) { const q = vw[j]; const A = [Math.min(a[0], q[1]), Math.max(a[1], q[1])], B = [Math.min(b[0], q[2]), Math.max(b[1], q[2])]; if (A[1] - A[0] > 20 || B[1] - B[0] > 15 || Math.hypot(q[3] - vw[i][3], q[4] - vw[i][4], q[5] - vw[i][5]) > 2) break; a = A; b = B; j++; } if (j - i > L) { L = j - i; at = vw[i][0]; } i = Math.max(j, i + 1); }
  return `longest view ${(L / 30).toFixed(1)} s from ${(at / 30).toFixed(1)}\n` + (out.map((o) => `${o.n} ${(o.a / 30).toFixed(1)}–${(o.b / 30).toFixed(1)} s, ${o.m.toFixed(2)}`).join('\n') || 'clean'); })()
