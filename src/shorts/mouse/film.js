// The film on its own clock: the voice's lines and words (voice.json) set every event; the camera never stops.
// window.__rz: film(t) draws the frame at t (go forward only), DUR. Rendered by scripts/shorts/render.mjs.
import * as THREE from 'three';
import { buildScene, SLOTS, LED, FL, U, G, R } from './scene.js';
{ let s = 11; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const q = new URLSearchParams(location.search), V = (x, y, z) => new THREE.Vector3(x, y, z);
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ss = (a, b, t) => { const u = cl((t - a) / (b - a)); return u * u * (3 - 2 * u); }, lin = (a, b, t) => cl((t - a) / (b - a)), mix = (a, b, k) => a + (b - a) * k;
const { lines, words } = await (await fetch('src/shorts/mouse/voice.json')).json(), L = [null, ...lines], DUR = L[11][1] + 0.45;
// when a word of line n is said
const at = (n, w, k = 0) => { const x = words.filter((a) => a[0] >= L[n][0] - 0.12 && a[0] < L[n][1] && a[2].toLowerCase().replace(/[^a-z']/g, '') === w); return (x[k] || [L[n][0]])[0]; };
const T = { dawn: L[2][0], gnaw: at(2, 'mouse'), cat: L[3][0], second: at(3, 'mouse'), hide: at(3, 'hides'), out: L[4][0], slots: at(4, 'slots'), fin: L[5][0], rain: at(6, 'rains') - 0.35, brick: at(6, 'brick'), those: at(6, 'those'), rot: L[7][0], open: at(8, 'open'), mesh: at(8, 'push'), water: at(8, 'water'), mice: at(8, 'mice'), why: L[9][0], never: at(9, 'never'), con: L[10][0], bad: L[11][0] };
const SL = 1, SX = SLOTS[SL];   // the slot shown close

const canvas = document.getElementById('view'), cap = document.getElementById('cap'), cx = cap.getContext('2d'), dpr = +(q.get('dpr') || 1);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; cap.width = innerWidth * dpr; cap.height = innerHeight * dpr;
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.02, 160); await document.fonts.load('40px Cap');
const W = await buildScene(renderer), { tiny } = W, TR = tiny.root;

// ---- the camera: [t, position, target, fov]; a smooth curve through them (each key's speed from its neighbours), a slow drift on top
const K = [
  [0.0, [2.35, 0.78, -0.46], [0, 0.56, -0.60], 47], [1.7, [1.75, 0.62, -0.46], [0, 0.46, -0.52], 46], [L[1][1] - 0.6, [0.98, 0.36, -0.16], [0, 0.30, -0.30], 45],
  [T.dawn + 0.5, [0.80, 0.38, -0.20], [0, 0.27, -0.27], 45], [L[2][1] - 0.5, [0.70, 0.30, -0.46], [0, 0.26, -0.33], 45],
  [T.cat + 0.45, [2.25, 1.15, -1.0], [-0.9, 0.80, -1.15], 50], [T.second - 0.05, [1.85, 0.80, -1.05], [-0.60, 0.62, -1.02], 50], [T.hide + 0.35, [1.35, 0.48, -0.58], [-0.08, 0.34, -0.54], 48], [L[3][1] - 0.05, [1.00, 0.40, -0.46], [-0.03, 0.30, -0.40], 47],
  [T.out + 0.13, [0.55, 0.42, 0.02], [0, 0.40, -0.12], 46], [T.out + 0.72, [1.7, 0.62, 0.70], [-0.8, 0.38, 0.22], 47], [T.slots - 0.9, [0.70, 0.42, 0.72], [-1.5, 0.36, 0.42], 48], [T.slots + 0.5, [0.05, 0.28, 0.34], [-1.7, 0.25, 0.26], 47],
  [T.fin + 0.3, [3.2, 1.6, 4.2], [-1.6, 1.1, 0.0], 48], [L[5][1] + 0.1, [6.6, 2.6, 7.6], [-2.4, 1.75, -0.9], 50],
  [T.rain + 0.7, [5.0, 2.1, 5.8], [-1.9, 1.5, -0.6], 49], [T.brick + 0.5, [1.0, 0.72, 0.55], [0, 0.46, -0.04], 44], [T.those - 0.1, [0.70, 0.46, 0.22], [0, 0.32, -0.08], 44], [L[6][1] - 0.3, [0.50, 0.27, 0.10], [0, 0.18, -0.12], 44],
  [T.rot + 0.7, [0.92, 0.50, -0.30], [0, 0.42, -0.22], 44], [L[7][1], [1.25, 0.62, -0.72], [0, 0.48, -0.30], 44],
  [T.open + 0.3, [SX + 0.62, 0.30, 0.86], [SX, 0.17, 0.02], 42], [T.mesh + 0.45, [SX + 0.17, 0.19, 0.33], [SX, 0.138, 0.01], 40], [T.water + 0.15, [SX + 0.48, 0.15, 0.40], [SX - 0.02, 0.105, 0.06], 44], [T.mice - 0.35, [SX + 0.30, 0.30, 0.62], [SX - 0.06, 0.10, 0.10], 44], [T.mice + 0.7, [SX + 0.36, 0.17, 0.36], [SX - 0.01, 0.112, 0.07], 42],
  [T.why + 0.7, [0.22, 0.27, 0.52], [-1.5, 0.17, 0.03], 44], [T.never, [0.45, 0.36, 0.85], [-1.6, 0.24, 0.0], 44],
  [T.con + 0.4, [3.6, 1.6, 4.6], [-1.6, 1.25, -0.2], 48], [T.con + 1.8, [6.6, 2.4, 6.4], [-2.3, 1.7, -1.1], 50],
  [T.bad + 0.75, [0.2, 1.36, -2.15], [-1.9, 1.02, -2.72], 44], [DUR, [-0.80, 1.16, -2.62], [-1.98, 1.04, -2.76], 42],
];
const chan = (i, j) => (i === 3 ? K.map((k) => k[3]) : K.map((k) => k[i][j]));
function curve(ts, v) { const n = ts.length, m = v.map((_, i) => { if (i === 0 || i === n - 1) return 0; const a = (v[i] - v[i - 1]) / (ts[i] - ts[i - 1]), b = (v[i + 1] - v[i]) / (ts[i + 1] - ts[i]); if (a * b <= 0) return 0; const h0 = ts[i] - ts[i - 1], h1 = ts[i + 1] - ts[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; return (w1 + w2) / (w1 / a + w2 / b); });
  return (t) => { let i = 0; while (i < n - 2 && t > ts[i + 1]) i++; const h = ts[i + 1] - ts[i], u = cl((t - ts[i]) / h), a = u * u * (3 - 2 * u), b = u * (1 - u) * (1 - u), c = -u * u * (1 - u); return v[i] * (1 - a) + v[i + 1] * a + h * (b * m[i] + c * m[i + 1]); }; }
const tk = K.map((k) => k[0]); for (let i = 1; i < tk.length; i++) if (tk[i] <= tk[i - 1]) console.error('camera keys out of order', i, tk[i - 1], tk[i]);
const C = [[1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [3, 0]].map(([i, j]) => curve(tk, chan(i, j)));
function cam(t) { const v = C.map((f) => f(t)), s = 0.012 * Math.min(1, Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5])); camera.position.set(v[0] + s * Math.sin(t * 1.1), v[1] + s * Math.sin(t * 0.8 + 1), v[2] + s * Math.sin(t * 0.93 + 2)); camera.lookAt(v[3], v[4], v[5]); camera.fov = v[6]; camera.setViewOffset(900, 1600, 0, 105, 900, 1600); }

// ---- what Tiny does: [t, clip, face, x, y, z, turn, gun aims at | null, head up, speed]
// [t, clip, face, x, y, z, turn, what the hand works with | null, head up]. A job: { hand, tool, len: grip → tip, at(t): where the tip is }.
// His head is 70 cm wide and his arms are 24 cm: facing a wall he would push his face through it. So he works side-on to it, the arm out to
// the side, the face to the camera; seat() puts him where the arm just reaches, `far` keeps his middle off the wall.
const PI = Math.PI, SPRAY = L[1][1] - 0.55, S0 = -0.55;   // (he has been spraying for half a second when the film starts)
const FOAM = { hand: 'R', tool: 'foamGun', len: 0.335, dx: 0.25, at: (t) => { const u = lin(S0, SPRAY, t); return W.foamTip(u).add(V(0.03, 0.05, -0.10).multiplyScalar(ss(SPRAY + 0.05, SPRAY + 0.5, t))); } };
const s3 = (t) => V(SLOTS[3], LED + 0.012 + 0.055 * lin(T.slots - 0.9, T.slots, t), 0.004).add(V(-0.03, 0.05, 0.10).multiplyScalar(ss(T.slots + 0.1, T.slots + 0.6, t))), SEAL = { hand: 'L', tool: 'gun', len: 0.335, far: 0.50, at: s3 };
const PICK = { hand: 'L', tool: 'pick', len: 0.236, far: 0.50, at: (t) => V(SX - 0.002, LED + 0.035 + 0.02 * Math.sin(lin(T.open - 0.15, T.open + 0.12, t) * PI), 0.004 + (t < T.mesh ? 0.05 * ss(T.open + 0.12, T.open + 0.5, t) : 0.06 * (1 - ss(T.mesh + 0.1, T.mesh + 0.42, t)))).add(V(-0.12, 0.14, 0.16).multiplyScalar(ss(T.mesh + 0.75, T.mesh + 1.3, t))) };
const P = [
  [0, 'Fixing_Kneeling', 'proud', -0.45, FL + 0.045, -0.95, PI / 2, FOAM, 0.62], [T.dawn - 0.05, 'Fixing_Kneeling', 'surprised', -1.45, FL + 0.045, -0.90, 1.1, null, 0.35],
  [T.cat + 0.05, 'HandsOnHips', 'happy', -1.45, FL, -0.90, 1.45, null, 0], [T.hide + 0.05, 'Shrug', 'suspicious', -1.45, FL, -0.90, 1.35, null, 0],
  [T.out + 0.10, 'Fixing_Kneeling', 'angry', 0, 0.045, 0, PI / 2, SEAL, 0.58],
  [T.fin - 0.25, 'Jog_Fwd_Loop', 'happy', -0.75, 0, 1.35, 0.55, null, 0, 1.05], [T.fin + 0.82, 'Cheer', 'happy', -0.75, 0, 1.35, 0.55, null, 0], [T.rain + 0.2, 'Scared', 'sad', -0.75, 0, 1.35, 0.55, null, 0], [T.rot - 0.2, 'Idle_Loop', 'sad', -1.4, FL, -1.6, 1.1, null, 0],
  [T.open - 0.42, 'Fixing_Kneeling', 'thinking', 0, 0.045, 0, PI / 2, PICK, 0.58], [T.why + 0.3, 'HandsOnHips', 'proud', -0.75, 0, 1.35, 0.6, null, 0], [T.con - 0.1, 'Cheer', 'happy', -0.75, 0, 1.35, 0.6, null, 0], [T.bad - 0.1, 'HandsOnHips', 'proud', -0.75, 0, 1.35, 0.6, null, 0],
];
const CUTS = new Set([1, 4, 8, 9, 10]);   // (indices of P: into the dark, round the corner, off the picture)
W.MOUTH = [0.085, -0.075]; const BH2 = 0.0325; let pi = -1; const tmp = V(), hp = V(), Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), M4 = new THREE.Matrix4();
const BN = (n) => Object.values(tiny.B).find((b) => b.name.replace(/\./g, '') === 'DEF-' + n.replace(/\./g, '')), ARM = Object.fromEntries(['L', 'R'].map((s) => [s, { u: BN('upper_arm.' + s), f: BN('forearm.' + s), h: BN('hand.' + s), fing: ['index', 'middle', 'ring', 'pinky'].flatMap((n) => [1, 2, 3].map((i) => BN(`f_${n}.0${i}.${s}`))) }])), HEAD = BN('head'), LS = TR.scale.x;
const setW = (b, q) => { b.parent.getWorldQuaternion(Qa); b.quaternion.copy(Qa.invert().multiply(q)); b.updateMatrixWorld(true); };
const point = (b, child, dir) => { const a = b.getWorldPosition(V()), c = child.getWorldPosition(V()).sub(a).normalize(); b.getWorldQuaternion(Qb); setW(b, new THREE.Quaternion().setFromUnitVectors(c, dir).multiply(Qb)); };
const PALM = 0.107, HANDLE = 0.045;   // wrist → the fist's middle; the fist hangs under the barrel by this
// the arm carries the tool: the barrel runs from the shoulder's side to the tip, the elbow hangs down
function work(j, t) {
  const A = ARM[j.hand], tip = j.at(t), sh = A.u.getWorldPosition(V()), a = A.f.position.length() * LS, b = A.h.position.length() * LS, fwd = tip.clone().sub(sh).normalize(), up = V(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize(), rest = V(0, -0.75, 0).addScaledVector(V(-1, 0, 0), 0.5);
  const w = tip.clone().addScaledVector(fwd, -(j.len + PALM)).addScaledVector(up, j.tool === 'pick' ? 0 : -HANDLE), d0 = w.clone().sub(sh), D = Math.min(d0.length(), (a + b) * 0.995); W.miss = Math.max(0, d0.length() - (a + b) * 0.995); d0.normalize();
  const ca = Math.min(1, Math.max(-1, (a * a + D * D - b * b) / (2 * a * D))), pole = rest.addScaledVector(d0, -rest.dot(d0)).normalize(), el = sh.clone().addScaledVector(d0, a * ca).addScaledVector(pole, a * Math.sqrt(1 - ca * ca)), wr = sh.clone().addScaledVector(d0, D);
  point(A.u, A.f, el.clone().sub(sh).normalize()); point(A.f, A.h, wr.clone().sub(A.f.getWorldPosition(V())).normalize());
  const x = up.clone().multiplyScalar(j.hand === 'R' ? 1 : -1), z = x.clone().cross(fwd); setW(A.h, new THREE.Quaternion().setFromRotationMatrix(M4.makeBasis(x, fwd, z)));
  A.fing.forEach((b, i) => b.quaternion.setFromAxisAngle(tmp.set(1, 0, 0), [1.05, 1.25, 0.9][i % 3])); A.h.updateMatrixWorld(true);
  const o = W[j.tool]; o.up.set(0, 1, 0); if (j.tool === 'pick') o.position.copy(tip); else { o.position.copy(tip).addScaledVector(fwd, -0.33); } o.lookAt(o.position.clone().add(fwd)); if (j.tool === 'foamGun') o.rotateZ(-0.55); hp.copy(tip);
}
function seat(p) { const j = p[7], t = p[0], A = ARM[j.hand], tip = j.at(t); TR.updateMatrixWorld(true); const sh = A.u.getWorldPosition(V()), a = (A.f.position.length() + A.h.position.length()) * LS, dy = sh.y - tip.y, len = (a + PALM + j.len) * 0.965, hz = Math.sqrt(Math.max(0.01, len * len - dy * dy));
  let dx, dz; if (j.dx) { dx = j.dx; dz = -Math.sqrt(hz * hz - dx * dx); } else { dz = j.far + (sh.z - TR.position.z) - tip.z; dx = Math.sqrt(Math.max(0.0001, hz * hz - dz * dz)); } TR.position.x += tip.x - dx - sh.x; TR.position.z += tip.z + dz - sh.z; TR.updateMatrixWorld(true); }
let mv = null, kt = 0, lastMv = -9; const LEGV = []; TR.traverse((m) => { if (!m.isSkinnedMesh) return; const ids = [], a = m.geometry.attributes, bs = m.skeleton.bones; for (let i = 0; i < a.position.count; i += 7) { let b = 0; for (let k = 1; k < 4; k++) if (a.skinWeight.getComponent(i, k) > a.skinWeight.getComponent(i, b)) b = k; if (/shin|foot|toe/.test(bs[a.skinIndex.getComponent(i, b)].name)) ids.push(i); } if (ids.length) LEGV.push([m, ids]); });
function hero(t, dt) {
  // CUTS: he changes place only while the camera cannot see him; everywhere else he moves there (over p[9] s or the fade)
  while (pi < P.length - 1 && t >= P[pi + 1][0]) { pi++; const [t0, c, f, x, y, z, r, job, , go] = P[pi], cut = pi === 0 || CUTS.has(pi), fade = cut ? 0 : c === 'Scared' ? 0.4 : 0.3; mv = cut ? null : { a: TR.position.clone(), ra: TR.rotation.y, b: V(x, y, z), rb: r, t0, d: go || fade }; if (cut) { TR.position.set(x, y, z); TR.rotation.y = r; } if (tiny.curName !== c || cut) { tiny.play(c, { fade, then: /Kneel|Loop/.test(c) ? null : c === 'Cheer' ? 'HandsOnHips' : 'Idle_Loop' }); if (/Kneel/.test(c)) kt = t0; } if (cut) { tiny.mixer.update(0.001); if (/Kneel/.test(c)) tiny.cur.time = 1.0; tiny.mixer.update(0); if (job) seat(P[pi]); } tiny.face(f); }
  if (mv) { const u = lin(mv.t0, mv.t0 + mv.d, t), run = mv.d > 0.5, e = run ? u : ss(0, 1, u); TR.position.lerpVectors(mv.a, mv.b, e); const h = Math.atan2(mv.b.x - mv.a.x, mv.b.z - mv.a.z); TR.rotation.y = run ? mix(mix(mv.ra, h, ss(0, 0.2, u)), mv.rb, ss(0.72, 1, u)) : mix(mv.ra, mv.rb, e); if (u >= 1) mv = null; }
  if (tiny.curName === 'Fixing_Kneeling') { tiny.cur.time = 2.6 - 1.6 * Math.cos((t - kt) * 0.62) - dt; }   // (back and forth: its end does not meet its start)
  tiny.update(dt); const p = P[pi]; TR.updateMatrixWorld(true); if (p[8]) { HEAD.getWorldQuaternion(Qb); setW(HEAD, new THREE.Quaternion().setFromAxisAngle(V(Math.cos(TR.rotation.y), 0, -Math.sin(TR.rotation.y)), -p[8]).multiply(Qb)); }
  // moving or changing the pose: his lowest point stays on the floor
  if (mv || t < lastMv + 0.3) { if (mv) lastMv = t; const fl = p[4] > 0.1 ? FL : 0; let lo = 9; for (const [m, ids] of LEGV) for (const i of ids) { m.getVertexPosition(i, tmp); tmp.applyMatrix4(m.matrixWorld); if (tmp.y < lo) lo = tmp.y; } if (lo < fl - 0.012) { TR.position.y += fl - 0.012 - lo; TR.updateMatrixWorld(true); } }
  for (const k of ['gun', 'foamGun', 'pick']) W[k].visible = p[7]?.tool === k; W.miss = 0; if (p[7]) work(p[7], t);
}

// ---- the mice: [t, x, y, z, turn (0: nose to the garden, π: to the kitchen), running, nod, squeeze]
function mouse(m, keys, t) { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], u = cl((t - a[0]) / (b[0] - a[0])), e = b[5] ? u : u * u * (3 - 2 * u), d = m.userData, hop = b[8] || 0;
  m.visible = t >= keys[0][0]; m.position.set(mix(a[1], b[1], e), mix(a[2], b[2], e) + hop * 4 * u * (1 - u), mix(a[3], b[3], e)); let da = b[4] - a[4]; da = Math.atan2(Math.sin(da), Math.cos(da)); m.rotation.y = a[4] + da * cl(u * 4);
  d.run.value += ((u < 1 ? b[5] : 0) - d.run.value) * 0.35; d.nod.value = (b[6] || 0) * Math.sin(t * 34) + 0.1 * Math.sin(t * 5.3); d.sq.value = mix(a[7] ?? 1, b[7] ?? 1, u); d.ph.value = t * (b[5] ? 42 : 7); }
const NEST = [-0.052, FL + 0.028], N = [NEST[0], NEST[1]];
const M1 = [[0, ...N, -0.245, PI, 0, 0.6], [L[1][1] - 0.6, ...N, -0.237, PI, 0, 0.5], [T.gnaw - 0.3, ...N, -0.237, PI, 0, 0], [T.gnaw, -0.040, 0.214, -0.245, PI, 1, 0], [L[2][1] - 0.6, -0.040, 0.218, -0.325, PI, 0.3, 1.0], [L[2][1] - 0.3, -0.040, 0.218, -0.40, PI, 1, 0], [L[2][1] - 0.1, -0.060, FL, -0.52, PI, 1, 0, 1, 0.02], [T.cat + 0.5, -0.46, FL, -0.92, PI + 0.45, 1, 0], [T.second, -0.46, FL, -0.92, PI + 0.45, 0, 0.9],
  [T.second + 0.12, -0.46, FL, -0.92, -2.0, 0, 0], [T.hide - 0.32, -0.46, FL, -0.92, -2.0, 0, 0.2], [T.hide + 0.12, -0.060, FL, -0.50, 0.44, 1, 0], [T.hide + 0.26, -0.040, 0.218, -0.38, 0, 1, 0, 1, 0.02], [T.hide + 0.52, ...N, -0.235, 0, 1, 0], [T.hide + 0.75, ...N, -0.240, PI, 0.4, 0], [T.bad - 0.6, ...N, -0.240, PI, 0, 0.3], [T.bad - 0.5, W.TABLE.x + 0.13, W.TABLE.y, W.TABLE.z + 0.05, -2.2, 0, 0.8], [T.bad + 0.9, W.TABLE.x + 0.13, W.TABLE.y, W.TABLE.z + 0.05, -2.2, 0, 0.8], [T.bad + 1.2, W.TABLE.x + 0.13, W.TABLE.y, W.TABLE.z + 0.05, 1.35, 0, 0], [DUR, W.TABLE.x + 0.13, W.TABLE.y, W.TABLE.z + 0.05, 1.35, 0, 0.1]];
const M3 = [[T.mice - 0.75, SX - 0.45, 0.018, 0.50, PI + 0.5, 1, 0], [T.mice - 0.05, SX - 0.03, 0.018, 0.13, PI + 0.3, 1, 0], [T.mice + 0.2, SX, 0.018, 0.098, PI, 0.2, 0], [T.mice + 0.38, SX, 0.018, 0.082, PI, 0.2, 0], [T.mice + 0.52, SX, 0.018, 0.095, PI, 0.2, 0], [T.mice + 0.72, SX, 0.018, 0.082, PI, 0.2, 0], [T.mice + 0.9, SX, 0.018, 0.090, PI, 0.2, 0.3], [L[8][1] + 0.35, SX, 0.018, 0.090, PI, 0, 0.6], [L[8][1] + 1.0, SX + 0.4, 0.018, 0.8, 0.5, 1, 0], [DUR, SX + 0.5, 0.012, 1.5, 0.5, 1, 0]];

// the cat: walks in, sees the mouse, trots after it and sits down in front of the hole it does not fit
const CP = [[T.cat - 0.4, -2.6, -1.55], [T.second, -0.95, -1.55], [T.hide + 0.45, -0.24, -0.72]]; let cs = ''; function cat(t, dt) { const c = W.cat, end = t > T.bad - 0.6, b = CP[2][0], w = t < b && t >= CP[0][0] ? 'WalkClean' : 'SittingIdle', fast = t > CP[1][0]; c.g.visible = t >= CP[0][0] && (t < T.out + 1.2 || end);
  if (w !== cs) { const n = c.acts[w]; n.reset().play(); if (cs) n.crossFadeFrom(c.acts[cs], 0.3, false); cs = w; } c.mixer.update(dt * (w === 'WalkClean' ? (fast ? 2.8 : 1.6) : 1));
  if (end) { c.g.position.set(W.TABLE.x - 0.50, W.TABLE.y, W.TABLE.z - 0.02); c.g.rotation.y = PI / 2; } else { const i = fast ? 1 : 0, u = lin(CP[i][0], CP[i + 1][0], t), p = CP[i], q = CP[i + 1], h0 = PI / 2, h1 = Math.atan2(q[1] - p[1], q[2] - p[2]); c.g.position.set(mix(p[1], q[1], u), FL, mix(p[2], q[2], u)); c.g.rotation.y = i ? mix(h0, h1, cl(u * 3)) + (0.35 - h1) * ss(0.6, 1, u) : h0; } }

// ---- drops, crumbs, rain: each instance's place is a function of the time
const Q0 = new THREE.Quaternion(), MM = new THREE.Matrix4(), hid = new THREE.Matrix4().makeScale(0, 0, 0), rn = Array.from({ length: 2600 * 4 }, R), rr = (i, k) => rn[(i * 4 + k) % rn.length], rq = new THREE.Quaternion();
function particles(t, rain, lvl, jet) {
  const n = W.crumb.count, g0 = T.gnaw, g1 = L[2][1] - 0.2; for (let i = 0; i < n; i++) { const b = g0 + (g1 - g0) * rr(i, 0), u = t - b; if (u < 0 || t > T.cat + 6) { W.crumb.setMatrixAt(i, hid); continue; } const z0 = mix(-0.27, -0.35, rr(i, 0)), fl = z0 < -0.32 ? FL : FL + 0.02, y = Math.max(fl + 0.003, 0.26 + (0.5 + rr(i, 1)) * u - 4.9 * u * u), k = Math.min(u, 0.32); MM.compose(V(-0.05 + (rr(i, 2) - 0.35) * 0.35 * k, y, z0 - (rr(i, 3) - 0.1) * 0.6 * k), Q0.set(rr(i, 1), rr(i, 2), rr(i, 3), 1).normalize(), V(1, 1, 1).multiplyScalar(0.0025 + 0.004 * rr(i, 3))); W.crumb.setMatrixAt(i, MM); } W.crumb.instanceMatrix.needsUpdate = true;
  // rain: streaks round the camera's target, none under the roof
  const N = W.rain.count; W.rain.visible = rain > 0.01; if (W.rain.visible) { rq.setFromEuler(new THREE.Euler(0.10, 0, 0.06)); const c = V(C[3](t), 0, C[5](t)), near = Math.min(1, camera.position.distanceTo(c) / 5), S = mix(1.8, 11, near); for (let i = 0; i < N; i++) { if (rr(i, 3) > rain) { W.rain.setMatrixAt(i, hid); continue; } const x = c.x + (rr(i, 0) - 0.5) * S + 0.3 * S, z = c.z + (rr(i, 1) - 0.5) * S + 0.3 * S, h = mix(2.2, 6.5, near), y = h - ((t * (7 + 2 * rr(i, 2)) + rr(i, 2) * 50) % h); if ((z < 0.05 && x < 0.12) || Math.hypot(x - camera.position.x, z - camera.position.z) < 0.45) { W.rain.setMatrixAt(i, hid); continue; } const s = mix(0.0009, 0.0042, near); MM.compose(V(x, y, z), rq, V(s, mix(0.07, 0.30, near), s)); W.rain.setMatrixAt(i, MM); } W.rain.instanceMatrix.needsUpdate = true; }
  // drops: 0–169 run down the brick's back in the gap; 170–419 leap out of the open slots
  const wet = ss(T.brick + 0.9, T.those, t) * (1 - ss(T.con - 0.6, T.con, t)); for (let i = 0; i < 1000; i++) { let ok = false; if (i < 170) { if (rr(i, 3) < wet) { const p = 0.7 + rr(i, 0), h = 0.75, y = LED + h - ((t * (0.28 + 0.25 * rr(i, 1)) + rr(i, 2) * 9) % h); if (y > LED + lvl + 0.004) { ok = true; const s = 0.0012 + 0.0013 * p; MM.compose(V(-0.001 - (i % 3 ? 0.35 * rr(i, 0) ** 2 : 0), y, -0.1035 - 0.002 * rr(i, 1)), Q0.set(0, 0, 0, 1), V(s, s * 1.9, s)); } } }
    else if (jet > 0) { const j = (i - 170) % 5, sx = SLOTS[j], per = 0.30, u = ((t + rr(i, 0) * per) % per), v = 0.62 * jet * (0.7 + 0.5 * rr(i, 1)), y0 = LED + 0.006 + 0.03 * jet * rr(i, 2), z = -0.02 + v * u; let y = y0 - 4.9 * Math.max(0, u - 0.02 / v) ** 2; if (y > 0.008 && rr(i, 3) < jet * 1.1) { ok = true; const s = 0.0022 + 0.0034 * rr(i, 1); const vy = -9.8 * u, a = Math.atan2(-vy, v), l = 1.2 + 5 * Math.min(1, u * 4); MM.compose(V(sx + (rr(i, 3) - 0.5) * (0.006 + 0.05 * u), y, z), Q0.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)), V(s * 0.55, s * 0.55, s * l)); } }
    W.drop.setMatrixAt(i, ok ? MM : hid); } W.drop.instanceMatrix.needsUpdate = true;
}

// ---- the captions: 1–3 words by the voice, the key words in colour
const HOT = /^(foam|mouse-proof|chewed|cat|alive|slots|nothing|rains|sponge|only|rotting|steel|mesh|water|mice|holes|never|congratulations|inside|second)$/i, CH = []; { let c = []; words.forEach((w, i) => { c.push(w); const s = c.map((x) => x[2].trim()).join(' '), nx = words[i + 1]; const tail = nx && /[.,!?]$/.test(nx[2]) && nx[2].length <= 4; if (!nx || /[.,!?]$/.test(w[2].trim()) || (!tail && c.length >= 3) || (!tail && (s + ' ' + nx[2].trim()).length > 15) || nx[0] - w[1] > 0.35) { CH.push({ t0: c[0][0], t1: w[1], w: c.map((x) => x[2].trim().replace(/[.,!?]+$/, (m) => (/!|\?/.test(m) ? m : ''))) }); c = []; } }); CH.forEach((c, i) => { c.t1 = Math.min(c.t1 + 0.35, CH[i + 1]?.t0 ?? DUR); }); }
function captions(t) { const w = cap.width, h = cap.height; cx.clearRect(0, 0, w, h); const c = CH.find((x) => t >= x.t0 - 0.03 && t < x.t1 - 0.03); if (!c) return; let fs = w * 0.112; cx.font = `${fs}px Cap`; const W0 = c.w.map((s) => s.toUpperCase()), sp = fs * 0.26; let tw = W0.reduce((a, s) => a + cx.measureText(s).width, 0) + sp * (W0.length - 1); if (tw > w * 0.88) { fs *= w * 0.88 / tw; tw = w * 0.88; }
  const p = 0.86 + 0.14 * ss(0, 0.09, t - c.t0 + 0.03); cx.save(); cx.translate(w / 2, h * (c.t0 >= T.bad - 0.2 ? 0.775 : 0.70)); cx.scale(p, p); cx.font = `${fs}px Cap`; cx.textBaseline = 'middle'; cx.lineJoin = 'round'; cx.lineWidth = fs * 0.22; cx.strokeStyle = '#111'; cx.shadowColor = 'rgba(0,0,0,.45)'; cx.shadowBlur = fs * 0.15; cx.shadowOffsetY = fs * 0.05; let x = -tw / 2; const xs = W0.map((s) => { const k = x; x += cx.measureText(s).width + fs * 0.26; return k; }); W0.forEach((s, i) => cx.strokeText(s, xs[i], 0)); cx.shadowColor = 'transparent'; W0.forEach((s, i) => { cx.fillStyle = HOT.test(c.w[i].replace(/[!?]/g, '')) ? '#ffd21f' : '#fff'; cx.fillText(s, xs[i], 0); }); cx.restore(); }

// ---- the state at t
const SUN = new THREE.Color(0xfff0d6), DAWN = new THREE.Color(0xffb070);
function world(t, dt) {
  const night = ss(L[1][1] - 0.35, L[1][1] + 0.05, t) * (1 - ss(T.dawn + 0.25, T.dawn + 1.3, t)), rain = ss(T.rain, T.rain + 0.8, t) * (1 - ss(T.why - 0.3, T.why + 0.9, t)), dawn = night > 0 ? 1 : 1 - ss(T.dawn + 1.3, T.cat + 0.6, t) * 1; const lit = (1 - 0.93 * night) * (1 - 0.58 * rain);
  W.sun.intensity = 3.1 * lit; W.sun.color.copy(SUN).lerp(DAWN, t > L[1][1] - 0.3 && t < T.cat + 0.6 ? 0.55 * dawn : 0); const sw = t > L[1][1] - 0.4 && t < T.cat + 1 ? 1 - ss(T.dawn, T.cat + 0.6, t) : 0; W.sun.position.set(7 + 2 * sw, 9 - 5.5 * sw, 8.5 - 9 * sw);
  W.scene.environmentIntensity = 0.62 * (1 - 0.86 * night) * (1 - 0.18 * rain); W.hemi.intensity = 0.62 * (1 - 0.75 * night) * (1 - 0.1 * rain); W.lamp.intensity = 5 * night + 1.6 * rain; const pk = (1 - 0.9 * night) * (1 - 0.45 * rain); W.pano.material.color.setRGB(pk * (1 - 0.06 * rain), pk, pk * (1 + 0.10 * rain + 0.25 * night));
  U.uRain.value = ss(T.rain, T.rain + 1.4, t) * (1 - 0.75 * ss(T.why, L[10][1], t)); U.uSoak.value = ss(T.rain + 0.6, T.those + 0.3, t) * (1 - ss(T.water, L[10][0], t)) ; U.uRot.value = 0.12 * ss(T.those, T.rot, t) + 0.78 * ss(T.rot - 0.1, L[7][1] - 0.1, t); U.uRot.value *= 1 - 0.4 * ss(T.why, T.con, t); U.uWet.value = 1 - ss(T.water, T.con, t); U.uMold.value = ss(T.rot, L[7][1], t) * (1 - 0.4 * ss(T.why, T.con, t));
  W.foam(t - S0, SPRAY - S0, t < T.gnaw ? 0 : lin(T.gnaw, L[2][1] - 0.35, t)); W.can.position.set(0, 0.0, 0.137);
  const lvl = 0.112 * ss(T.brick + 1.2, L[6][1] - 0.1, t) * (1 - 0.93 * ss(T.open + 0.35, T.mice + 0.4, t)), rip = 0.0012 * Math.sin(t * 9); W.lvl.visible = lvl > 0.002; if (W.lvl.visible) { const h = lvl + rip; W.lvl.scale.set(6.2, h, 0.049); W.lvl.position.set(-3.1 - 0.0005, LED + 0.006 + h / 2, -0.1275); }
  const jet = ss(T.open + 0.32, T.open + 0.5, t) * (1 - 0.80 * ss(T.water + 0.7, T.mice + 0.3, t)) * (1 - ss(T.con - 0.5, T.con, t)); particles(t, rain, lvl, jet);
  // the slots: plugged one after another, opened, meshed
  W.slots.forEach((s, i) => { const a = i < 3 ? T.out - 1 : i === 3 ? T.slots - 0.9 : T.fin - 0.4, b = T.open + 0.12 + (i - SL ? 0.5 : 0), in1 = i === 3 ? lin(a, a + 0.9, t) : 1, o = Math.max(0, t - b); s.plug.visible = t > a && o < 6; s.plug.scale.set(1, Math.max(0.02, in1), 1);
    s.plug.position.set(s.x, s.y - BH2 * (1 - in1), -0.004); s.plug.rotation.set(0, 0, 0); if (o) { const f = Math.max(0, o - 0.12), y = s.y - 4.9 * f * f; s.plug.position.y = Math.max(0.026, y); s.plug.position.z = 0.004 + 0.25 * Math.min(o, 0.28); s.plug.rotation.x = 4.4 * Math.min(o, 0.36); s.plug.rotation.z = 1.2 * Math.min(o, 0.36); }
    const m = T.mesh + 0.1 + Math.abs(i - SL) * 0.12, k = ss(m, m + 0.32, t); s.mesh.visible = t > m; s.mesh.position.set(s.x, s.y, -0.008 + 0.07 * (1 - k));
    const g = Math.max(pulse(t, T.slots - 0.75 + (i < 4 ? i : 9) * 0.22, 1.0), pulse(t, T.open - 0.1, 0.45), pulse(t, m + 0.35, 0.4) * 0.45, pulse(t, T.why + 0.5 + i * 0.09, 1.5)); s.glow.material.opacity = g * 0.8; s.glow.visible = g > 0.01; const big = t > T.why ? 1.9 : t < T.fin ? 1.35 : 1; s.glow.scale.set(big, big > 1.5 ? 1.35 : 1, 1); });
  mouse(W.m1, M1, t); W.m2.visible = false; mouse(W.m3, M3, t); W.m3.userData.tip.rotation.x = -0.92 * ss(T.mice - 0.02, T.mice + 0.22, t) * (1 - ss(L[8][1] + 0.3, L[8][1] + 0.5, t)); W.cheese.position.copy(W.TABLE).add(V(-0.03, 0, 0.0)); W.cheese.rotation.y = 0.5; cat(t, dt); hero(t, dt); cam(t); captions(t);
}
const pulse = (t, a, d) => (t < a || t > a + d ? 0 : Math.sin(((t - a) / d) * PI) ** 0.6);
let cur = -1; const film = (t, draw = true) => { if (cur < 0) { world(0, 0); cur = 0; } while (cur < t - 1e-6) { const d = Math.min(1 / 30, t - cur); cur += d; world(cur, d); } if (draw) renderer.render(W.scene, camera); };
{ const o = V(W.TABLE.x - 0.5, 0, W.TABLE.z - 0.02); console.log('table top', W.TABLE.y, [[0.1, 0.09], [0.1, -0.09], [-0.12, 0.09], [-0.12, -0.09]].map(([a, b]) => W.tableHit(o.x + a, o.z + b))); }
window.__rz = { film, DUR, T, L, W, camera, renderer, ready: true };
if (!q.get('offline')) { const t0 = performance.now(); (function f() { const t = (performance.now() - t0) / 1000; if (t < DUR) { film(t); requestAnimationFrame(f); } })(); }
