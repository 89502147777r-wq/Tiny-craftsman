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
const T = { dawn: L[2][0], gnaw: at(2, 'mouse'), cat: L[3][0], second: at(3, 'second'), alive: at(3, 'alive'), out: L[4][0], slots: at(4, 'slots'), fin: L[5][0], rain: at(6, 'rains') - 0.35, brick: at(6, 'brick'), those: at(6, 'those'), rot: L[7][0], open: at(8, 'open'), mesh: at(8, 'push'), water: at(8, 'water'), mice: at(8, 'mice'), why: L[9][0], never: at(9, 'never'), con: L[10][0], bad: L[11][0] };
const SL = 1, SX = SLOTS[SL];   // the slot shown close

const canvas = document.getElementById('view'), cap = document.getElementById('cap'), cx = cap.getContext('2d'), dpr = +(q.get('dpr') || 1);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; cap.width = innerWidth * dpr; cap.height = innerHeight * dpr;
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.02, 160); await document.fonts.load('40px Cap');
const W = await buildScene(renderer), { tiny } = W, TR = tiny.root;

// ---- the camera: [t, position, target, fov]; a smooth curve through them (each key's speed from its neighbours), a slow drift on top
const K = [
  [0.0, [2.0, 0.66, -0.20], [0, 0.44, -0.40], 47], [1.7, [1.45, 0.56, -0.40], [0, 0.38, -0.40], 45], [L[1][1] - 0.6, [0.98, 0.36, -0.16], [0, 0.30, -0.30], 45],
  [T.dawn + 0.5, [0.80, 0.38, -0.20], [0, 0.27, -0.27], 45], [L[2][1] - 0.5, [0.70, 0.30, -0.46], [0, 0.26, -0.33], 45],
  [T.cat + 0.45, [2.25, 1.15, -1.0], [-0.9, 0.85, -1.22], 50], [T.second - 0.2, [1.75, 0.68, -1.70], [-0.6, 0.70, -1.18], 52], [T.alive + 0.3, [2.0, 0.60, -1.0], [-1.0, 0.98, -1.10], 54],
  [T.out + 0.55, [1.7, 0.62, 0.70], [-0.6, 0.35, 0.10], 46], [T.slots - 0.9, [0.70, 0.42, 0.72], [-1.2, 0.34, 0.28], 48], [T.slots + 0.5, [0.18, 0.24, 0.30], [-1.4, 0.17, 0.10], 46],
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
const PI = Math.PI, HK = V(-0.075, 0.268, -0.35);
const P = [
  [0, 'Fixing_Kneeling', 'proud', -0.16, FL, -1.0, 0.02, HK, 0.55], [T.dawn + 0.25, 'Fixing_Kneeling', 'surprised', -0.30, FL, -1.35, 0.3, null, 0.6],
  [T.cat + 0.05, 'HandsOnHips', 'happy', -0.75, FL, -0.80, 1.35, null, 0], [T.second + 0.25, 'Think', 'suspicious', -0.75, FL, -0.80, 1.75, null, 0], [T.alive - 0.05, 'Scared', 'scared', -1.42, FL + W.STOOL(), -0.80, 1.65, null, 0],
  [T.out + 0.35, 'Fixing_Kneeling', 'angry', SLOTS[3] + 0.12, 0, 0.80, PI, V(SLOTS[3], LED + 0.03, 0.03), 0.5],
  [T.fin - 0.05, 'Cheer', 'happy', -0.75, 0, 1.35, 0.55, null, 0], [T.rain + 0.2, 'Scared', 'sad', -0.75, 0, 1.35, 0.55, null, 0], [T.rot - 0.2, 'Idle_Loop', 'sad', -1.4, FL, -1.6, 1.1, null, 0],
  [T.open - 0.42, 'Fixing_Kneeling', 'thinking', SX - 0.10, 0, 0.80, PI - 0.1, HK, 0.45, 1, (t) => V(SX - 0.002, LED + 0.035 + 0.02 * Math.sin(Math.min(1, lin(T.open - 0.15, T.open + 0.12, t)) * PI), 0.004 + (t < T.mesh ? 0.05 * ss(T.open + 0.12, T.open + 0.5, t) : 0.06 * (1 - ss(T.mesh + 0.1, T.mesh + 0.42, t))) + 0.45 * ss(T.mesh + 0.8, T.mesh + 1.5, t)).add(V(0, 0.9 * ss(T.mesh + 0.8, T.mesh + 1.5, t), 0))], [T.why + 0.3, 'HandsOnHips', 'proud', -2.2, 0, 1.0, 0.75, null, 0], [T.con - 0.1, 'Cheer', 'happy', -0.75, 0, 1.35, 0.6, null, 0], [T.bad - 0.1, 'HandsOnHips', 'proud', -0.75, 0, 1.35, 0.6, null, 0],
];
W.MOUTH = [0.085, -0.075]; const BH2 = 0.0325; let pi = -1; const aim = new THREE.Quaternion(), hp = V(), tmp = V();
function hero(t, dt) {
  while (pi < P.length - 1 && t >= P[pi + 1][0]) { pi++; const [, c, f, x, y, z, r] = P[pi]; TR.position.set(x, y, z); TR.rotation.y = r; const jump = pi === 0 || P[pi - 1][5] !== z; tiny.play(c, { fade: jump ? 0 : 0.25, then: /Kneel|Loop/.test(c) ? null : c === 'Cheer' ? 'HandsOnHips' : 'Idle_Loop' }); if (jump) { tiny.mixer.update(0.001); if (/Kneel/.test(c)) tiny.cur.time = 1.0; tiny.mixer.update(0); if (P[pi][7]) seat(P[pi]); } tiny.face(f); }
  if (tiny.curName === 'Fixing_Kneeling' && tiny.cur.time > 4.4) tiny.cur.time = 1.0;
  tiny.update(dt); const p = P[pi]; if (p[8]) { const h = tiny.B['DEF-head'] || Object.values(tiny.B).find((b) => /head$/i.test(b.name)); h.rotateOnAxis(axis(h), -p[8]); }
  if (p[10]) { const u = ss(T.mesh + 0.8, T.mesh + 1.5, t); TR.position.y = 0.9 * u; TR.position.z = p.z0 + 0.45 * u; }
  TR.updateMatrixWorld(true); W.gun.visible = !!p[7] && t > T.out && !p[10]; W.foamGun.visible = !!p[7] && t < T.out; W.pick.visible = !!p[10]; if (p[7]) { const tool = p[10] ? W.pick : t < T.out ? W.foamGun : W.gun, tgt = p[10] ? p[10](t) : p[7]; grip(hp);
    // the tool lies in the fist and points at its target; its tip follows the fist's small movements
    tool.up.set(0, 1, 0); tool.position.copy(hp); tool.lookAt(tgt); if (p[10]) tool.position.copy(tgt); else tool.position.add(tmp.set(0, 0.052, t < T.out ? 0 : 0.045).applyQuaternion(tool.quaternion)); if (!p[10]) tool.lookAt(tgt); if (t < T.out) tool.rotateZ(-1.05); W.gap = p[10] ? Math.abs(hp.distanceTo(tgt) - 0.175) : 0; W.tipGap = tmp.set(0, 0, 0.33).applyQuaternion(tool.quaternion).add(tool.position).distanceTo(tgt); }
}
const FG = () => Object.values(tiny.B).filter((b) => /hand\.?R$|f_middle.*01.*R$|middle.*1.*R$/i.test(b.name)), grip = (o) => { const a = FG(); o.set(0, 0, 0); for (const b of a) o.add(b.getWorldPosition(V())); return o.divideScalar(a.length); };
// he sits where his fist is a tool's length from the target
function seat(p) { const len = p[10] ? 0.175 : 0.335; TR.updateMatrixWorld(true); grip(hp); const tg = p[10] ? p[10](p[0]) : p[7], dy = hp.y + (p[10] ? 0 : 0.052) - tg.y, hz = Math.sqrt(Math.max(0.0004, len * len - dy * dy)), bx = p[3] - tg.x, bz = p[5] - tg.z, l = Math.hypot(bx, bz); TR.position.x += tg.x + bx / l * hz - hp.x; TR.position.z += tg.z + bz / l * hz - hp.z; p.z0 = TR.position.z; }
const axis = (h) => { h.getWorldQuaternion(aim); TR.getWorldQuaternion(new THREE.Quaternion()); return V(1, 0, 0).applyAxisAngle(V(0, 1, 0), TR.rotation.y).applyQuaternion(aim.invert()); };

// ---- the mice: [t, x, y, z, turn (0: nose to the garden, π: to the kitchen), running, nod, squeeze]
function mouse(m, keys, t) { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], u = cl((t - a[0]) / (b[0] - a[0])), e = b[5] ? u : u * u * (3 - 2 * u), d = m.userData, hop = b[8] || 0;
  m.visible = t >= keys[0][0]; m.position.set(mix(a[1], b[1], e), mix(a[2], b[2], e) + hop * 4 * u * (1 - u), mix(a[3], b[3], e)); let da = b[4] - a[4]; da = Math.atan2(Math.sin(da), Math.cos(da)); m.rotation.y = a[4] + da * cl(u * 4);
  d.run.value += ((u < 1 ? b[5] : 0) - d.run.value) * 0.35; d.nod.value = (b[6] || 0) * Math.sin(t * 34) + 0.1 * Math.sin(t * 5.3); d.sq.value = mix(a[7] ?? 1, b[7] ?? 1, u); d.ph.value = t * (b[5] ? 42 : 7); }
const NEST = [-0.052, FL + 0.028], N = [NEST[0], NEST[1]];
const M1 = [[0, ...N, -0.245, PI, 0, 0], [0.9, ...N, -0.235, PI, 0, 0.4], [T.gnaw - 0.35, ...N, -0.235, PI, 0, 0], [T.gnaw, -0.046, 0.214, -0.225, PI, 1, 0], [L[2][1] - 0.6, -0.046, 0.222, -0.32, PI, 0.3, 1.0], [L[2][1] - 0.25, -0.046, 0.222, -0.40, PI, 1, 0], [T.cat + 0.9, -0.046, 0.222, -0.40, PI - 0.5, 0, 0.3], [T.cat + 1.2, -0.055, 0.224, -0.235, PI, 1, 0], [T.bad - 0.6, ...N, -0.235, PI, 0, 0.2], [T.bad - 0.5, W.TABLE.x + 0.16, W.TABLE.y, W.TABLE.z + 0.02, -2.0, 0, 0.8], [T.bad + 1.0, W.TABLE.x + 0.16, W.TABLE.y, W.TABLE.z + 0.02, -2.0, 0, 0.8], [T.bad + 1.35, W.TABLE.x + 0.16, W.TABLE.y, W.TABLE.z + 0.02, 1.35, 0, 0], [DUR, W.TABLE.x + 0.16, W.TABLE.y, W.TABLE.z + 0.02, 1.35, 0, 0.1]];
const CX = -0.62, CZ = -1.62;
const M2 = [[T.second + 0.55, CX + 0.30, FL + 0.10, CZ, PI / 2, 0, 0], [T.second + 0.72, CX + 0.34, FL, CZ, PI / 2, 0, 0], [T.alive - 0.1, CX + 0.34, FL, CZ, PI / 2, 0, 0.4], [T.alive + 0.45, -0.16, FL, -1.0, 0.7, 1, 0], [T.alive + 0.95, -0.06, FL, -0.50, 0.1, 1, 0], [T.alive + 1.1, -0.055, 0.224, -0.37, 0, 1, 0, 1, 0.02], [T.alive + 1.4, -0.12, 0.222, -0.24, 0, 1, 0], [T.bad - 0.6, -0.12, 0.222, -0.24, 0, 0, 0.2], [T.bad - 0.5, W.TABLE.x + 0.05, W.TABLE.y, W.TABLE.z - 0.17, 0.5, 0, 0], [DUR, W.TABLE.x + 0.05, W.TABLE.y, W.TABLE.z - 0.17, 0.5, 0, 0.7]];
const M3 = [[T.mice - 0.75, SX - 0.45, 0.018, 0.50, PI + 0.5, 1, 0], [T.mice - 0.05, SX - 0.03, 0.018, 0.13, PI + 0.3, 1, 0], [T.mice + 0.2, SX, 0.018, 0.098, PI, 0.2, 0], [T.mice + 0.38, SX, 0.018, 0.082, PI, 0.2, 0], [T.mice + 0.52, SX, 0.018, 0.095, PI, 0.2, 0], [T.mice + 0.72, SX, 0.018, 0.082, PI, 0.2, 0], [T.mice + 0.9, SX, 0.018, 0.090, PI, 0.2, 0.3], [L[8][1] + 0.35, SX, 0.018, 0.090, PI, 0, 0.6], [L[8][1] + 1.0, SX + 0.4, 0.018, 0.8, 0.5, 1, 0], [DUR, SX + 0.5, 0.012, 1.5, 0.5, 1, 0]];

let cs = ''; function cat(t, dt) { const c = W.cat, a = T.cat - 0.1, b = T.second + 0.45, end = t > T.bad - 0.6, w = t < b && t >= a ? 'WalkClean' : 'SittingIdle'; c.g.visible = t >= a - 0.3 && (t < T.out + 1.5 || end);
  if (w !== cs) { const n = c.acts[w]; n.reset().play(); if (cs) n.crossFadeFrom(c.acts[cs], 0.35, false); cs = w; } c.mixer.update(dt * (w === 'WalkClean' ? 1.5 : 1));
  if (end) { c.g.position.set(W.TABLE.x - 0.50, W.TABLE.y, W.TABLE.z - 0.02); c.g.rotation.y = PI / 2; } else { c.g.position.set(mix(-2.7, CX, lin(a, b, t)), FL, CZ); c.g.rotation.y = PI / 2; } }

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
  W.foam(lin(-1.6, L[1][1] - 0.9, t), t < T.gnaw ? 0 : lin(T.gnaw, L[2][1] - 0.3, t)); W.can.visible = true; if (W.gun.visible) W.can.position.set(0, 0.0, 0.137);
  const lvl = 0.112 * ss(T.brick + 1.2, L[6][1] - 0.1, t) * (1 - 0.93 * ss(T.open + 0.35, T.mice + 0.4, t)), rip = 0.0012 * Math.sin(t * 9); W.lvl.visible = lvl > 0.002; if (W.lvl.visible) { const h = lvl + rip; W.lvl.scale.set(6.2, h, 0.049); W.lvl.position.set(-3.1 - 0.0005, LED + 0.006 + h / 2, -0.1275); }
  const jet = ss(T.open + 0.32, T.open + 0.5, t) * (1 - 0.80 * ss(T.water + 0.7, T.mice + 0.3, t)) * (1 - ss(T.con - 0.5, T.con, t)); particles(t, rain, lvl, jet);
  // the slots: plugged one after another, opened, meshed
  W.slots.forEach((s, i) => { const a = i < 3 ? T.out - 1 : i === 3 ? T.slots - 0.9 : T.fin - 0.4, b = T.open + 0.12 + (i - SL ? 0.5 : 0), in1 = i === 3 ? lin(a, a + 0.9, t) : 1, o = Math.max(0, t - b); s.plug.visible = t > a && o < 6; s.plug.scale.set(1, Math.max(0.02, in1), 1);
    s.plug.position.set(s.x, s.y - BH2 * (1 - in1), -0.004); s.plug.rotation.set(0, 0, 0); if (o) { const f = Math.max(0, o - 0.12), y = s.y - 4.9 * f * f; s.plug.position.y = Math.max(0.026, y); s.plug.position.z = 0.004 + 0.25 * Math.min(o, 0.28); s.plug.rotation.x = 4.4 * Math.min(o, 0.36); s.plug.rotation.z = 1.2 * Math.min(o, 0.36); }
    const m = T.mesh + 0.1 + Math.abs(i - SL) * 0.12, k = ss(m, m + 0.32, t); s.mesh.visible = t > m; s.mesh.position.set(s.x, s.y, -0.008 + 0.07 * (1 - k));
    const g = Math.max(pulse(t, T.slots - 0.75 + (i < 4 ? i : 9) * 0.22, 1.0), pulse(t, T.open - 0.1, 0.45), pulse(t, m + 0.35, 0.4) * 0.45, pulse(t, T.why + 0.5 + i * 0.09, 1.5)); s.glow.material.opacity = g * 0.8; s.glow.visible = g > 0.01; const big = t > T.why ? 1.9 : t < T.fin ? 1.35 : 1; s.glow.scale.set(big, big > 1.5 ? 1.35 : 1, 1); });
  mouse(W.m1, M1, t); mouse(W.m2, M2, t); mouse(W.m3, M3, t); W.m3.userData.tip.rotation.x = -0.92 * ss(T.mice - 0.02, T.mice + 0.22, t) * (1 - ss(L[8][1] + 0.3, L[8][1] + 0.5, t)); if (t >= T.cat && t < T.second + 0.6 && W.cat.head) W.carry = true; else W.carry = false; W.cheese.position.copy(W.TABLE).add(V(-0.03, 0, 0.0)); W.cheese.rotation.y = 0.5; cat(t, dt); if (W.carry) { W.cat.g.updateMatrixWorld(true); W.cat.head.getWorldPosition(tmp); W.m2.visible = true; W.m2.position.set(tmp.x + W.MOUTH[0], tmp.y + W.MOUTH[1], tmp.z - 0.012); W.m2.rotation.y = 0.15 + 0.12 * Math.sin(t * 9); W.m2.userData.run.value = 0.45; W.m2.userData.ph.value = t * 22; W.m2.userData.sq.value = 1; } hero(t, dt); cam(t); captions(t);
}
const pulse = (t, a, d) => (t < a || t > a + d ? 0 : Math.sin(((t - a) / d) * PI) ** 0.6);
let cur = -1; const film = (t, draw = true) => { if (cur < 0) { world(0, 0); cur = 0; } while (cur < t - 1e-6) { const d = Math.min(1 / 30, t - cur); cur += d; world(cur, d); } if (draw) renderer.render(W.scene, camera); };
{ const o = V(W.TABLE.x - 0.5, 0, W.TABLE.z - 0.02); console.log('table top', W.TABLE.y, [[0.1, 0.09], [0.1, -0.09], [-0.12, 0.09], [-0.12, -0.09]].map(([a, b]) => W.tableHit(o.x + a, o.z + b))); }
window.__rz = { film, DUR, T, L, W, camera, renderer, ready: true };
if (!q.get('offline')) { const t0 = performance.now(); (function f() { const t = (performance.now() - t0) / 1000; if (t < DUR) { film(t); requestAnimationFrame(f); } })(); }
