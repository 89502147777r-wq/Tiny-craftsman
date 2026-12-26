// What every narrated short needs, apart from its story: easing, the voice's words, camera curves, Tiny's arms, captions, the frame loop.
import * as THREE from 'three';
export const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
export const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ss = (a, b, t) => { const u = cl((t - a) / (b - a)); return u * u * (3 - 2 * u); }, lin = (a, b, t) => cl((t - a) / (b - a)), mix = (a, b, k) => a + (b - a) * k, pulse = (t, a, d) => (t < a || t > a + d ? 0 : Math.sin(((t - a) / d) * PI) ** 0.6);
export const back = (u) => { u = cl(u); const c = 1.9; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; };
export async function voice(url) {
  await document.fonts.load('40px Cap');   // (or the first frame is lettered in another face)
  const { lines, words } = await (await fetch(url)).json(), L = [null, ...lines];
  const at = (n, w, k = 0) => { const x = words.filter((a) => a[0] >= L[n][0] - 0.12 && a[0] < L[n][1] && a[2].toLowerCase().replace(/[^a-z'-]/g, '') === w); if (!x[k]) console.error('no word', n, w, k); return (x[k] || [L[n][0]])[0]; };
  return { L, words, at };
}
export function stage(q) {
  const canvas = document.getElementById('view'), cap = document.getElementById('cap'), dpr = +(q.get('dpr') || 1), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.88; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; cap.width = innerWidth * dpr; cap.height = innerHeight * dpr;
  return { renderer, cap, camera: new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.03, 420) };
}
function curve(ts, v) { const n = ts.length, m = v.map((_, i) => { if (i === 0 || i === n - 1) return 0; const a = (v[i] - v[i - 1]) / (ts[i] - ts[i - 1]), b = (v[i + 1] - v[i]) / (ts[i + 1] - ts[i]); if (a * b <= 0) return 0; const h0 = ts[i] - ts[i - 1], h1 = ts[i + 1] - ts[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; return (w1 + w2) / (w1 / a + w2 / b); });
  return (t) => { let i = 0; while (i < n - 2 && t > ts[i + 1]) i++; const h = ts[i + 1] - ts[i], u = cl((t - ts[i]) / h), a = u * u * (3 - 2 * u), b = u * (1 - u) * (1 - u), c = -u * u * (1 - u); return v[i] * (1 - a) + v[i + 1] * a + h * (b * m[i] + c * m[i + 1]); }; }
// K: [t, position, target, fov]; shake(t) → metres
export function cameraPath(camera, K, shake) {
  const tk = K.map((k) => k[0]); for (let i = 1; i < tk.length; i++) if (tk[i] <= tk[i - 1]) console.error('camera keys out of order', i, tk[i - 1], tk[i]);
  const C = [[1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [3, 0]].map(([i, j]) => curve(tk, K.map((k) => (i === 3 ? k[3] : k[i][j]))));
  return (t) => { const v = C.map((f) => f(t)), dist = Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]), s = 0.012 * Math.min(1.5, dist), k = shake(t) * Math.min(1.6, dist / 9);
    camera.position.set(v[0] + s * Math.sin(t * 1.1) + k * Math.sin(t * 71), v[1] + s * Math.sin(t * 0.8 + 1) + k * Math.sin(t * 83), v[2] + s * Math.sin(t * 0.93 + 2)); camera.lookAt(v[3], v[4], v[5]); camera.fov = v[6]; camera.near = 0.06; camera.setViewOffset(900, 1600, 0, 90, 900, 1600); };
}
// Tiny's arms: reach(side, wrist, fingers' direction, back of the hand, curl)
export function arms(tiny, TS) {
  const TR = tiny.root, BN = (n) => Object.values(tiny.B).find((b) => b.name.replace(/\./g, '') === 'DEF-' + n.replace(/\./g, '')), HE = { head: BN('head'), spine: BN('spine.002'), ...Object.fromEntries(['L', 'R'].map((s) => [s, { u: BN('upper_arm.' + s), f: BN('forearm.' + s), h: BN('hand.' + s), fing: ['index', 'middle', 'ring', 'pinky'].flatMap((n) => [1, 2, 3].map((i) => BN(`f_${n}.0${i}.${s}`))) }])) };
  const Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), M4 = new THREE.Matrix4(), tmp = V();
  const setW = (b, w) => { b.parent.getWorldQuaternion(Qa); b.quaternion.copy(Qa.invert().multiply(w)); b.updateMatrixWorld(true); };
  const point = (b, child, dir) => { const a = b.getWorldPosition(V()), c = child.getWorldPosition(V()).sub(a).normalize(); b.getWorldQuaternion(Qb); setW(b, new THREE.Quaternion().setFromUnitVectors(c, dir).multiply(Qb)); };
  const stretch = (h, k) => { [[HE[h].f, 1.8], [HE[h].h, 0.2]].forEach(([b, m]) => { b.userData.p0 ??= b.position.clone(); b.position.copy(b.userData.p0).multiplyScalar(1 + (k - 1) * m); }); TR.updateMatrixWorld(true); };
  function reach(side, w, fwd, up, curl = 0.3) { const A = HE[side], sh = A.u.getWorldPosition(V()), a = A.f.position.length() * TS, b = A.h.position.length() * TS, d0 = w.clone().sub(sh), D = Math.min(d0.length(), (a + b) * 0.995); d0.normalize();
    const ry = TR.rotation.y, out = V(Math.cos(ry), 0, -Math.sin(ry)).multiplyScalar(side === 'L' ? 1 : -1), rest = V(0, -0.8, 0).addScaledVector(out, 0.7), ca = cl((a * a + D * D - b * b) / (2 * a * D), -1, 1), pl = rest.addScaledVector(d0, -rest.dot(d0)).normalize(), el = sh.clone().addScaledVector(d0, a * ca).addScaledVector(pl, a * Math.sqrt(1 - ca * ca));
    point(A.u, A.f, el.clone().sub(sh).normalize()); point(A.f, A.h, sh.clone().addScaledVector(d0, D).sub(A.f.getWorldPosition(V())).normalize());
    if (fwd) { const z = up.clone().addScaledVector(fwd, -up.dot(fwd)).normalize(), x = fwd.clone().cross(z); setW(A.h, new THREE.Quaternion().setFromRotationMatrix(M4.makeBasis(x, fwd, z))); }
    A.fing.forEach((g, i) => g.quaternion.setFromAxisAngle(tmp.set(1, 0, 0), curl * [1, 1.15, 0.8][i % 3])); A.u.updateMatrixWorld(true); }
  // both hands on a thing at b, half its width w apart
  const hold = (b, w, st = 1.55) => { for (const s of ['L', 'R']) { stretch(s, st); const g = s === 'L' ? 1 : -1, d = V(g * w, 0, 0).applyAxisAngle(V(0, 1, 0), TR.rotation.y).add(b), f = d.clone().sub(HE[s].u.getWorldPosition(V())).normalize(); reach(s, d.addScaledVector(f, -0.05), f, V(-g, 0, 0).applyAxisAngle(V(0, 1, 0), TR.rotation.y), 0.3); } };
  const nod = (a) => { if (Math.abs(a) < 0.005) return; HE.head.getWorldQuaternion(Qb); setW(HE.head, new THREE.Quaternion().setFromAxisAngle(V(Math.cos(TR.rotation.y), 0, -Math.sin(TR.rotation.y)), a).multiply(Qb)); };
  return { HE, reach, stretch, hold, nod };
}
export function captioner(cap, words, DUR, HOT) {
  const cx = cap.getContext('2d'), CH = []; { let c = []; words.forEach((w, i) => { c.push(w); const s = c.map((x) => x[2].trim()).join(' '), nx = words[i + 1]; const tail = nx && /[.,!?]$/.test(nx[2]) && nx[2].length <= 4; if (!nx || /[.,!?]$/.test(w[2].trim()) || (!tail && c.length >= 3) || (!tail && (s + ' ' + nx[2].trim()).length > 15) || nx[0] - w[1] > 0.35) { CH.push({ t0: c[0][0], t1: w[1], w: c.map((x) => x[2].trim().replace(/[.,!?]+$/, (m) => (/!|\?/.test(m) ? m : ''))) }); c = []; } }); CH.forEach((c, i) => { c.t1 = Math.min(c.t1 + 0.35, CH[i + 1]?.t0 ?? DUR); }); }
  return (t) => { const w = cap.width, h = cap.height; cx.clearRect(0, 0, w, h); { const g = cx.createRadialGradient(w / 2, h * 0.47, w * 0.55, w / 2, h * 0.5, h * 0.66); g.addColorStop(0, 'rgba(8,12,24,0)'); g.addColorStop(1, 'rgba(8,12,24,.34)'); cx.fillStyle = g; cx.fillRect(0, 0, w, h); } const c = CH.find((x) => t >= x.t0 - 0.03 && t < x.t1 - 0.03); if (!c) return; let fs = w * 0.112; cx.font = `${fs}px Cap`; const W0 = c.w.map((s) => s.toUpperCase()), sp = fs * 0.26; let tw = W0.reduce((a, s) => a + cx.measureText(s).width, 0) + sp * (W0.length - 1); if (tw > w * 0.88) { fs *= w * 0.88 / tw; tw = w * 0.88; }
    const p = 0.86 + 0.14 * ss(0, 0.09, t - c.t0 + 0.03); cx.save(); cx.translate(w / 2, h * 0.70); cx.scale(p, p); cx.font = `${fs}px Cap`; cx.textBaseline = 'middle'; cx.lineJoin = 'round'; cx.lineWidth = fs * 0.22; cx.strokeStyle = '#111'; cx.shadowColor = 'rgba(0,0,0,.45)'; cx.shadowBlur = fs * 0.15; cx.shadowOffsetY = fs * 0.05; let x = -tw / 2; const xs = W0.map((s) => { const k = x; x += cx.measureText(s).width + fs * 0.26; return k; }); W0.forEach((s, i) => cx.strokeText(s, xs[i], 0)); cx.shadowColor = 'transparent'; W0.forEach((s, i) => { cx.fillStyle = HOT.test(c.w[i].replace(/[!?]/g, '')) ? '#ffd21f' : '#fff'; cx.fillText(s, xs[i], 0); }); cx.restore(); };
}
// window.__rz for scripts/shorts/render.mjs; time only goes forward
export function run(q, DUR, world, draw, more) { let cur = -1; const film = (t, d = true) => { if (cur < 0) { world(0, 0, true); cur = 0; } while (cur < t - 1e-6) { const s = Math.min(1 / 30, t - cur); cur += s; world(cur, s, cur >= t - 1e-6); } if (d) draw(); };
  window.__rz = { film, DUR, ready: true, ...more }; if (!q.get('offline')) { const t0 = performance.now(); (function f() { const t = (performance.now() - t0) / 1000; if (t < DUR) { film(t); requestAnimationFrame(f); } })(); } }
