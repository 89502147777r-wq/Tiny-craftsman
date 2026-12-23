// «A flat yard becomes a swamp»: every event hangs on a word of the voice (voice.json).
import * as THREE from 'three';
{ let s = 11; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
import { V, PI, cl, ss, lin, mix, pulse, back, voice, stage, cameraPath, arms, captioner, run } from '../kit.js';
import { buildScene, H, XC, XW, HOLES, HY, TS, U, G, R, noise, hill } from './scene.js';
const q = new URLSearchParams(location.search), { L, words, at } = await voice('src/shorts/wall/voice.json'), DUR = L[15][1] + 0.6, S = L.map((l) => l?.[0]);
const T = { stack: at(1, 'stack'), fill: at(1, 'fill'), flat: at(1, 'flat'), rains: at(2, 'rains'), pushes: at(2, 'pushes'), slide: at(2, 'slide'), lands: at(2, 'lands'), patio: at(2, 'patio'), thick: at(3, 'thicker'), mortar: at(3, 'mortar'), solid: at(3, 'solid'),
  week: at(4, 'week'), cant: at(4, "can't"), piles: at(4, 'piles'), tips: at(4, 'tips'), one: at(4, 'one'), harder: at(5, 'harder'), dirt5: at(5, 'dirt'), car: at(5, 'car'), wall5: at(5, 'wall'), conc: at(6, 'concrete'), steel: at(6, 'steel'), foot: at(6, 'foot'), bur: at(6, 'buried'), tip: at(6, 'tip'), move: at(7, 'move'), inch: at(7, 'inch'), win: at(7, 'win'),
  out: at(8, 'out'), swamp: at(8, 'swamp'), knees: at(8, 'knees'), drill: at(9, 'drill'), holes: at(9, 'holes'), your9: at(9, 'your') - 0.05, shoots: at(9, 'shoots'), gone: at(9, 'gone'), takes: at(10, 'takes'), clog: at(10, 'clog'), sinks: at(10, 'sinks'), swal: at(10, 'swallows'), withyou: at(10, 'with', 1), dig: at(11, 'dig'), cloth: at(11, 'cloth'), pipe: at(11, 'pipe'), gravel: at(11, 'gravel'), up: at(11, 'up'),
  falls: at(12, 'falls'), into: at(12, 'into'), away: at(12, 'away'), stays: at(12, 'stays'), little: at(13, 'little'), mistake: at(13, 'mistake'), keep: at(13, 'keep'), congr: at(14, 'congratulations'), dry: at(14, 'dry'), nb: at(15, 'neighbor'), pool: at(15, 'pool') };
const { renderer, cap, camera } = stage(q); await document.fonts.load('40px Cap');
const W = await buildScene(renderer), { tiny, scene } = W, TR = tiny.root, A = arms(tiny, TS), rn = Array.from({ length: 9000 }, R), rr = (i, k) => rn[(i * 5 + k) % rn.length];

// ==== when things happen
const FALL1 = T.slide + 0.05, FALL2 = T.tips + 0.12, F2 = 0.95, REW = S[5] - 0.12, NEW2 = S[3] + 0.05, NEW3 = S[6] - 0.05;
const cutIn = [[T.week + 0.15, S[7] - 0.1], [S[11] + 0.2, S[13] - 0.15]];   // the section is open
const cutK = (t) => cutIn.reduce((m, [a, b]) => Math.max(m, ss(a, a + 0.55, t) * (1 - ss(b - 0.35, b, t))), 0);
const storm = (t) => Math.max(ss(S[2] - 0.1, T.rains + 0.3, t) * (1 - ss(S[3], S[3] + 0.6, t)), ss(S[4], T.week, t) * (1 - ss(S[6] - 0.2, S[6] + 0.4, t)), ss(S[7] - 0.1, S[7] + 0.4, t) * (1 - ss(S[9] - 0.1, S[9] + 0.5, t)), 0.85 * ss(S[12] - 0.3, S[12] + 0.2, t) * (1 - ss(S[13] - 0.1, S[13] + 0.6, t)));
const slump = (t) => Math.max(ss(FALL1, FALL1 + 1.0, t) * (1 - ss(NEW2, NEW2 + 0.75, t)), ss(FALL2 + 0.35, FALL2 + 1.2, t) * (1 - ss(REW, REW + 0.3, t)));
const lvl = (t) => (t < NEW2 ? mix(0.35, H, ss(T.stack + 0.2, T.flat - 0.05, t)) : t < NEW3 ? mix(0.2, H, ss(NEW2 + 0.35, T.solid, t)) : mix(-0.34, H, ss(T.bur - 0.25, T.tip + 0.1, t)));
const grass = (t) => (t < NEW2 ? ss(T.flat - 0.25, T.flat + 0.25, t) : t < NEW3 ? ss(T.solid - 0.1, T.solid + 0.4, t) : t < S[11] ? ss(S[7] - 0.35, S[7] - 0.05, t) : t < S[14] - 0.5 ? 1 : 1);
const sinkB = (t) => 0.95 * ss(T.sinks - 0.15, T.withyou + 0.2, t) * (1 - ss(S[11] - 0.1, S[11] + 0.5, t)), SX = 0.4, SZ = -2.0;
const trench = (t) => ss(S[11] + 0.15, T.cloth - 0.1, t), gravY = (t) => (t < S[11] ? -9 : mix(-0.36, H - 0.24, ss(T.gravel - 0.15, T.up + 0.15, t))), topS = (t) => ss(T.up + 0.1, S[12] + 0.15, t);
const swampK = (t) => ss(T.out + 0.1, T.swamp + 0.1, t) * (1 - ss(T.shoots + 0.1, T.gone + 0.25, t));
const thickNow = (t) => t >= NEW2 && t < NEW3, stemNow = (t) => t >= NEW3;
const tilt2 = (t) => { if (t >= REW) return (1 - ss(REW, REW + 0.3, t)) * 1.52; const u = t - FALL2; if (u < 0) return 0.05 * ss(T.piles + 0.3, FALL2, t); return Math.min(1.52, 0.05 + 1.47 * (cl(u / F2)) ** 2.6) - (u > F2 ? 0.03 * Math.exp(-(u - F2) * 9) * Math.abs(Math.sin((u - F2) * 17)) : 0); };
const wlev = (t) => { let k = -0.5; if (t > T.week && t < NEW3) k = mix(-0.3, H - 0.12, ss(T.cant - 0.1, T.tips - 0.1, t)); return k; }, wam = (t) => (t > T.cant - 0.2 && t < NEW3 ? ss(T.cant - 0.2, T.cant + 0.2, t) * (t > FALL2 + 0.3 && t < REW ? 0.3 : 1) : 0) + (t > S[12] && t < S[13] ? 0 : 0);

// the ground at (x, z)
const wb = (t) => (thickNow(t) ? 0.4 : t < NEW2 ? 0.2 : 0.26);
function groundF(t) {
  const lv = lvl(t), sl = slump(t), gr = grass(t), sb = sinkB(t), tr = trench(t), gy = gravY(t), top = topS(t), sw = swampK(t), b = wb(t), foot = stemNow(t) ? 1 - ss(T.bur - 0.25, T.bur + 0.1, t) : 0, mudf = ss(T.takes, T.clog + 0.2, t) * (1 - ss(S[11], S[11] + 0.6, t)), pd = t < S[11] ? 0 : 1;
  return (x, z) => { const ax = Math.abs(x), n = noise(x, z), side = 1 - ss(XW - 0.2, XW + 1.2, ax), hl = hill(z) + 0.05 * (n - 0.5); let y, g = 0, gv = 0, wt = 0;
    if (z > -0.03) { y = -0.02 + 0.03 * (n - 0.5); g = 1; if (z < 0.4 + 0.25 * n && ax < XW) g = 0.2; }
    else { const flat = Math.max(hl, Math.min(H, lv) + 0.03 * (n - 0.5)); y = mix(hl, flat, side); if (z > -b && ax < XW + 0.1) y = -0.1; const nat = hl >= lv - 0.02 ? 1 : 0; g = z < -6.2 || side < 0.4 ? 1 : gr >= 1 ? 1 : gr > 0 ? cl(ss(0, 1, gr * 2.4 - (x + 7) / 14 * 1.4)) : nat; }
    if (foot > 0 && z > -1.75 && z < 0.7 && ax < XW) { y = mix(y, -0.6, foot); g *= 1 - foot; }
    // the slide: from a scarp behind to a heap on the patio
    if (sl > 0) { const w = sl * (1 - ss(5.2, 7.2, ax + 0.8 * (n - 0.5))), end = 3.4 + 1.3 * (n - 0.5) + 0.5 * Math.sin(x * 1.3), sc = -2.6 + 0.7 * Math.sin(x * 0.9 + 1) + 0.5 * (n - 0.5); if (z > sc - 0.15 && z < end) { const u = (z - sc) / (end - sc), h2 = H * (0.78 * (1 - cl(u)) ** 1.25) + 0.34 * (n - 0.35) * (1 - u ** 4) - (u < 0.06 ? 0 : 0.08); y = z > -0.03 ? Math.max(y, mix(y, h2 * Math.sqrt(cl((end - z) / 0.5)), w)) : mix(y, h2, w); g = mix(g, u < 0.55 && n > 0.60 ? 1 : 0, w); wt = 0.35 * w; } }
    if (sb > 0) { const d = Math.hypot((x - SX) / 1.5, (z - SZ) / 1.15) + 0.18 * (n - 0.5); y -= sb * (1 - ss(0.45, 1.0, d)); if (d > 0.55 && d < 1.0) g *= 1 - 0.95 * cl(sb * 1.4); if (d <= 0.55) g *= 1 - 0.55 * cl(sb); wt += 0.4 * sb * (1 - ss(0.7, 1.2, d)); }
    if (sw > 0 && z < -b && z > -6.4 && ax < 6.6) { y -= sw * (0.10 + 0.16 * (1 - n)) * ss(-6.4, -5.6, z); g = mix(g, n > 0.56 ? 1 : 0.1, 0.9 * sw); wt += sw; }
    if (tr > 0 && z < -b && z > -1.62 && ax < XW) { const w = ss(-1.62, -1.36, z), f = Math.max(-0.36, gy), yy = top > 0 ? mix(f, H, top) : f; if (top < 1) { y = mix(y, Math.min(y, mix(y, yy, tr)), w); if (w > 0.5) { g = top > 0.5 ? 1 : 0; gv = gy > -0.3 && top < 0.5 ? 1 : 0; } } }
    if (tr > 0 && top < 0.5 && z <= -1.62 && z > -3.3 && ax < 6) { const m = 0.5 * Math.max(0, 1 - Math.abs(z + 2.5) / 0.75) * (0.7 + 0.6 * n) * tr * (1 - top * 2); y += m; if (m > 0.03) g = 0; }
    // mud from the holes
    if (mudf > 0 && z > 0 && z < 2) { let m = 0; for (const h of HOLES) { const d = Math.hypot((x - h) / 0.42, (z - 0.75) / 0.8); m = Math.max(m, 1 - d); } if (m > 0) { y += mudf * 0.17 * m * (0.6 + 0.8 * n); g *= 1 - mudf; wt = 1; } }
    return [y, g, gv, cl(wt)]; };
}
let gF = groundF(0), gKey = '';
const gy = (x, z) => gF(x, z)[0];

// ==== the dry blocks: laid one by one, then thrown by the dirt
const NB0 = 150, nLaid = (t) => Math.floor(mix(NB0, W.dryB.length, lin(0, T.fill + 0.1, t) ** 0.9));
const Mx = new THREE.Matrix4(), Qx = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), ONE = V(1, 1, 1), hid = new THREE.Matrix4().makeScale(0, 0, 0), E = new THREE.Euler();
W.dryB.forEach((b) => { const h = b.y / H, w = 1 - ss(4.6, 6.4, Math.abs(b.x)); b.w = w; b.stay = b.c === 0 || w < 0.25; b.t = FALL1 + 0.10 * b.r[0] + 0.25 * (1 - h) + 0.05 * Math.abs(b.x); b.vz = 0.7 + 2.4 * h * (0.7 + 0.6 * b.r[1]); b.vx = (b.r[2] - 0.5) * 0.9; b.rx = (0.8 + 2.2 * h) * (0.5 + b.r[3]); b.ry = (b.r[4] - 0.5) * 2.2; b.zf = 0; });
function dry(t) {
  const im = W.dry, on = t < NEW2 + 0.25, n = nLaid(t), bul = ss(T.rains + 0.2, FALL1 + 0.1, t), gone = ss(NEW2 - 0.05, NEW2 + 0.25, t); im.visible = on; if (!on) return;
  W.dryB.forEach((b, i) => { if (i >= n) { im.setMatrixAt(i, hid); return; } let x = b.x, y = b.y, z = b.z + bul * 0.20 * Math.sin(Math.min(1, b.y / H) * 1.9) * b.w * (0.8 + 0.5 * b.r[1]) * (b.c ? 1 : 0), rx = bul * 0.10 * b.w * (b.c ? 1 : 0), ry = 0;
    if (i === n - 1 && t < T.fill) { W.lastB = b; } const u = t - b.t; if (!b.stay && u > 0) { const y0 = y, z0 = z, g = 7.5; const te = (0.6 + Math.sqrt(0.36 + 2 * g * Math.max(0.02, y0 - 0.12))) / g, v = Math.min(u, te), sl = u > te ? (1 - Math.exp(-(u - te) * 4)) * 0.28 : 0; z = z0 + b.vz * (v + sl); x += b.vx * (v + sl); const fl = Math.max(0.07, gy(x, z) + 0.03 + 0.07 * b.r[2]); y = Math.max(fl, y0 + 0.6 * v - 0.5 * g * v * v); if (u >= te) y = fl; const k = 1 - Math.exp(-v * 2.2); rx += b.rx * (v + sl * 0.6); ry = b.ry * k; }
    y -= gone * 0.6; const s = 1 - gone; E.set(rx, ry, 0); Qx.setFromEuler(E); im.setMatrixAt(i, Mx.compose(V(x, y, z), Qx, V(s, s, s))); }); im.instanceMatrix.needsUpdate = true; }

// ==== the camera
const K = [
  [0, [0.1, 1.55, 3.7], [1.15, 0.92, 0.1], 46], [T.stack + 0.15, [0.6, 2.1, 5.0], [0.9, 0.95, -0.2], 48], [T.fill + 0.15, [-3.6, 4.4, 5.4], [0.2, 1.0, -1.4], 52], [T.flat + 0.2, [-2.6, 4.9, 6.4], [0.2, 1.1, -2.2], 54],
  [T.rains + 0.15, [2.9, 2.0, 6.6], [0.0, 1.0, 0], 52], [T.slide - 0.05, [2.3, 1.15, 4.7], [-0.2, 1.0, 0.1], 52], [T.lands, [1.6, 2.2, 7.8], [-0.5, 0.75, 0.8], 54], [T.patio + 0.35, [-2.2, 2.0, 7.6], [-0.5, 0.6, 1.3], 50],
  [T.thick + 0.25, [-3.3, 1.7, 5.4], [0.2, 0.85, 0], 50], [T.mortar + 0.1, [-0.9, 1.5, 3.6], [0.9, 1.0, -0.1], 46], [T.solid + 0.25, [3.4, 2.4, 6.4], [0.2, 1.1, -0.4], 52],
  [T.week, [6.8, 2.6, 5.6], [0.6, 0.9, -0.9], 52], [T.cant + 0.2, [8.6, 1.7, 0.6], [XC, 0.75, -1.4], 48], [T.piles + 0.15, [8.1, 1.4, -0.2], [XC, 0.85, -1.1], 46], [FALL2 + 0.1, [8.9, 1.9, 1.9], [XC - 0.6, 0.8, -0.2], 50], [FALL2 + F2 + 0.05, [8.3, 2.6, 4.6], [0.9, 0.5, 0.7], 52], [S[5] - 0.2, [8.9, 2.3, 3.0], [1.4, 0.6, 0.2], 50],
  [T.harder, [8.4, 1.25, -0.3], [XC, 0.8, -1.0], 46], [T.dirt5 + 0.1, [8.0, 1.0, -0.8], [XC, 0.8, -1.1], 46], [T.car + 0.2, [8.9, 1.9, 0.9], [XC + 0.6, 0.75, -1.5], 48], [T.wall5 + 0.1, [8.6, 1.5, 1.8], [XC + 0.4, 0.8, -1.2], 48],
  [T.conc + 0.1, [7.6, 2.2, 4.2], [1.4, 0.7, -0.3], 50], [T.steel + 0.15, [6.2, 1.1, 1.9], [XC - 0.2, 0.7, -0.3], 46], [T.foot + 0.1, [7.3, 0.6, 0.2], [XC, 0.0, -0.6], 46], [T.tip, [8.8, 1.7, 1.4], [XC - 0.2, 0.6, -0.8], 50],
  [S[7] + 0.35, [3.9, 1.5, 6.6], [0.8, 0.95, 0.2], 50], [T.inch, [2.5, 1.25, 4.4], [1.25, 0.85, 0.4], 44], [T.win + 0.25, [2.1, 1.7, 5.4], [1.1, 1.05, 0.5], 46],
  [at(8, 'still') + 0.1, [2.3, 3.5, 2.5], [0.7, 1.75, -2.0], 52], [T.swamp, [2.3, 3.6, 1.7], [0.3, 1.75, -2.7], 50], [T.knees - 0.1, [1.7, 2.75, 0.9], [0.1, 2.05, -2.5], 46], [S[9] - 0.05, [1.3, 2.5, 0.5], [0.1, 2.1, -2.5], 44],
  [T.drill + 0.15, [0.25, 0.95, 1.65], [1.35, 0.68, 0.25], 48], [T.shoots - 0.1, [0.55, 1.2, 3.2], [1.45, 0.62, 0.3], 50], [T.shoots + 0.6, [-3.4, 1.3, 4.6], [0.6, 0.6, 0.2], 52], [T.gone + 0.2, [-2.4, 3.8, 4.8], [0.2, 1.2, -1.2], 54],
  [T.takes + 0.1, [0.85, 1.0, 2.3], [0.05, 0.36, 0.3], 46], [T.clog + 0.1, [0.75, 0.75, 1.75], [0.05, 0.42, 0], 40], [T.sinks, [2.6, 3.3, 1.9], [0.4, 1.9, -1.9], 48], [T.swal + 0.2, [1.9, 2.9, 0.9], [0.4, 1.7, -2.0], 48], [T.withyou + 0.3, [1.5, 3.1, 0.3], [0.4, 1.55, -2.0], 44],
  [T.dig + 0.1, [5.6, 3.6, 4.0], [1.4, 1.0, -0.8], 52], [T.cloth, [8.0, 1.9, 0.9], [XC, 0.75, -0.9], 48], [T.pipe + 0.1, [6.6, 0.75, 0.2], [XC, 0.25, -0.8], 44], [T.gravel + 0.2, [7.6, 1.5, 0.4], [XC, 0.8, -0.8], 46], [T.up + 0.2, [8.0, 2.2, 1.2], [XC, 1.0, -0.9], 48],
  [T.falls + 0.1, [7.4, 1.5, -0.1], [XC, 1.05, -0.9], 46], [T.into, [6.2, 0.45, 0.3], [XC, 0.05, -0.75], 42], [T.away + 0.1, [7.2, 0.6, 1.6], [XC - 0.4, 0.3, -0.6], 48], [S[13] - 0.25, [6.4, 1.6, 4.6], [1.6, 0.8, -0.2], 50],
  [T.little, [1.7, 0.75, 2.3], [0.2, 0.5, 0], 44], [T.mistake + 0.1, [0.5, 0.62, 1.55], [0.05, 0.45, 0], 42], [T.keep + 0.3, [1.9, 1.3, 4.3], [0.4, 0.85, 0], 50],
  [T.congr + 0.5, [-3.6, 4.6, 6.6], [0.4, 1.4, -2.0], 54], [T.dry, [-0.6, 3.6, 5.2], [0.6, 1.9, -2.2], 50], [S[15] - 0.1, [3.9, 1.5, 3.2], [4.4, 0.35, 0.5], 50],
  [T.nb, [5.6, 1.35, 1.8], [6.9, 0.2, 0.9], 50], [T.pool - 0.1, [6.75, 1.55, 0.3], [8.5, 0.3, 1.9], 52], [T.pool + 0.6, [8.0, 1.6, 1.7], [10.1, 0.72, 4.7], 46], [DUR - 0.7, [8.3, 1.55, 2.1], [10.1, 0.75, 4.7], 44], [DUR, [6.7, 2.5, 0.2], [9.5, 0.7, 4.3], 54],
];
const HITS = [[FALL1 + 0.35, 0.03, 0.7], [FALL2 + F2, 0.10, 0.6], [T.withyou, 0.02, 0.4]];
const cam = cameraPath(camera, K, (t) => HITS.reduce((k, [a, m, d]) => k + (t > a && t < a + d ? m * Math.exp(-(t - a) * 7) : 0), 0));

// ==== Tiny: [t, clip, face, x, y (null: on the ground), z, turn, head down, move time, smooth]
const P = [
  [0, 'Interact', 'happy', 1.35, 0, 0.62, PI + 0.25, 0.1], [T.fill - 0.05, 'HandsOnHips', 'proud', 0.75, 0, 1.0, -0.3, 0, 0.4, 1], [T.flat - 0.1, 'Cheer', 'happy', 0.75, 0, 1.0, -0.45, 0, 0.3, 1],
  [T.rains - 0.2, 'Idle_Loop', 'surprised', 1.3, 0, 1.9, 0.5, -0.3, 0.4, 1], [T.pushes + 0.1, 'Idle_Loop', 'suspicious', 1.3, 0, 1.9, 2.4, 0, 0.35, 1], [T.slide - 0.05, 'Sprint_Loop', 'scared', 1.9, 0, 4.7, 0.1, 0, 0.7, 1], [T.slide + 0.68, 'Scared', 'scared', 1.9, 0, 4.7, 2.7, 0, 0.3, 1], [T.patio, 'Shrug', 'sad', 1.9, 0, 4.7, -0.2, 0.05, 0.4, 1],
  [T.thick - 0.2, 'Interact', 'angry', 1.35, 0, 0.62, PI + 0.25, 0.1], [T.solid - 0.1, 'HandsOnHips', 'proud', 1.9, 0, 1.6, 0.6, 0, 0.4, 1], [S[4] + 0.1, 'Idle_Loop', 'suspicious', 0.6, 0, 1.5, 2.6, -0.1, 0.5, 1], [FALL2 - 0.05, 'Sprint_Loop', 'scared', 2.0, 0, 5.4, 0.12, 0, 0.85, 1], [FALL2 + F2 - 0.02, 'Scared', 'scared', 2.0, 0, 5.4, 2.9, 0, 0.2, 1],
  [S[5], 'Think', 'thinking', 1.2, 0, 1.9, 2.0, 0], [T.conc - 0.3, 'Interact', 'neutral', 1.7, 0, 1.0, PI, 0.15], [T.tip - 0.1, 'Push_Loop', 'angry', 1.5, 0, 0.72, PI, 0.1, 0.3, 1], [S[7] + 0.1, 'Push_Loop', 'angry', 1.35, 0, 0.72, PI, 0.1], [T.inch + 0.05, 'HandsOnHips', 'proud', 1.35, 0, 0.95, 0.25, 0, 0.35, 1], [T.win - 0.1, 'Cheer', 'happy', 1.35, 0, 0.95, 0.25, 0, 0.3, 1],
  [T.out - 0.2, 'Walk_Loop', 'happy', 0.1, 9, -3.4, 0.3, 0], [T.swamp - 0.1, 'Idle_Loop', 'surprised', 0.1, 9, -2.55, 0.35, 0.3, 0.3, 1], [T.knees + 0.1, 'Shrug', 'sad', 0.1, 9, -2.5, 0.4, 0.05, 0.3, 1],
  [T.drill - 0.45, 'Idle_Loop', 'angry', 1.34, 0, 0.74, PI + 0.15, 0.12], [T.your9 + 0.02, 'Idle_Loop', 'surprised', 2.15, 0, 1.05, -1.2, 0.1, 0.25, 1], [T.shoots + 0.1, 'Cheer', 'happy', 2.15, 0, 1.05, -0.4, 0, 0.3, 1], [T.gone + 0.15, 'Sitting_Idle_Loop', 'happy', SX, 8, SZ + 0.03, 0.15, 0], [T.sinks + 0.1, 'Sitting_Idle_Loop', 'scared', SX, 8, SZ + 0.03, 0.15, 0.0, 0.2, 2],
  [S[11] - 0.02, 'Interact', 'angry', 1.2, 7, -2.35, 0.2, 0.2], [T.cloth - 0.1, 'Interact', 'neutral', 1.4, 7, -2.2, 0.5, 0.25, 0.4, 1], [T.up, 'HandsOnHips', 'proud', 1.4, 7, -2.2, 0.8, 0, 0.3, 1], [S[13] - 0.1, 'HandsOnHips', 'proud', 1.5, 0, 0.9, 0.35, 0], [T.little - 0.1, 'Point', 'happy', 1.3, 0, 0.7, -0.6, 0.05, 0.3, 1],
  [T.congr - 0.15, 'Cheer', 'happy', 0.9, 9, -1.4, 0.0, 0], [T.dry + 0.4, 'Wave', 'happy', 0.9, 9, -1.4, 0.3, 0, 0.2, 1],
];
let pi = -1, mv = null, brow = 0;
const seatY = () => gy(SX, SZ) - H, swS = (t) => 0.42 * ss(T.swamp - 0.15, T.knees, t);
function hero(t, dt) {
  while (pi < P.length - 1 && t >= P[pi + 1][0]) { pi++; const [t0, c, f, x, , z, r, , d, sm] = P[pi]; mv = sm ? { x: TR.position.x, z: TR.position.z, r: TR.rotation.y, bx: x, bz: z, br: r, t0, d: d || 0.35 } : null; if (!sm) { TR.position.x = x; TR.position.z = z; TR.rotation.y = r; } if (sm !== 2) tiny.play(c, { fade: sm ? 0.22 : 0, then: /Loop|HandsOnHips|Scared/.test(c) ? null : c === 'Cheer' ? 'HandsOnHips' : 'Idle_Loop' }); tiny.face(f); if (!sm) { tiny.f = tiny._face(f); tiny.mixer.update(0.001); } }
  const p = P[pi]; if (mv) { const u = lin(mv.t0, mv.t0 + mv.d, t), e = ss(0, 1, u); TR.position.x = mix(mv.x, mv.bx, e); TR.position.z = mix(mv.z, mv.bz, e); TR.rotation.y = mix(mv.r, mv.br, e); if (u >= 1) mv = null; }
  const m = p[4]; TR.position.y = m === 0 ? Math.max(0.02, TR.position.z > 0.35 && TR.position.z < 3.85 && Math.abs(TR.position.x) < 3.6 ? 0.045 : 0.0) : m === 9 ? mix(gy(TR.position.x, TR.position.z), H - 0.42, t < T.drill - 0.3 ? swS(t) / 0.42 : 0) : m === 8 ? H + seatY() + 0.20 : gy(TR.position.x, TR.position.z);
  if (p[1] === 'Walk_Loop') { TR.position.z = mix(-3.6, -2.6, lin(p[0], P[pi + 1][0], t)); }
  A.stretch('L', 1); A.stretch('R', 1); tiny.update(dt); TR.updateMatrixWorld(true); brow += (p[7] - brow) * Math.min(1, dt * 9); A.nod(brow);
  // a block in both hands on its way to the wall
  const lay = p === P[0] || p[0] === T.thick - 0.2; W.gh.visible = lay; if (lay) { const c = (t - p[0] + (pi ? 0 : 0.25)) * 1.9 % 1, u = ss(0.05, 0.75, c), y = pi ? 0.3 + 0.2 * Math.floor(cl(growH(t), 0.2, 1.5) / 0.2) : 0.2 * (3 + Math.floor((nLaid(t) - NB0) / 28)) + 0.1, b = V(mix(1.65, 1.0, u), mix(0.75, Math.min(1.35, y), u) + 0.16 * Math.sin(u * PI), mix(0.55, -0.08, u)); W.gh.position.copy(b); W.gh.rotation.set(0, mix(0.4, 0, u), 0); A.hold(b, 0.2); }
  // the drill at a hole
  const dr = p[0] === T.drill - 0.45; W.drill.visible = dr || (t > T.your9 && t < S[10]); W.drill.rotation.set(0, DR, 0); if (!dr && W.drill.visible) { const u = ss(T.your9, T.your9 + 0.25, t); W.drill.position.set(mix(HOLES[5], 1.95, u), mix(HY - 0.25, 0.07, u), 0.42); W.drill.rotation.set(-PI / 2 * u, DR, 0); } if (dr) { const b = V(HOLES[5], HY, 0.34 - 0.20 * ss(p[0] + 0.25, T.holes, t) + 0.34 * ss(T.your9 - 0.12, T.your9 + 0.15, t) + 0.004 * Math.sin(t * 90)); b.z += 0.16; W.drill.position.set(b.x, b.y - 0.25, b.z); W.drill.rotation.y = DR; for (const x of ['L', 'R']) A.stretch(x, 1.9); A.reach('R', V(b.x + 0.03, b.y - 0.10, b.z + 0.13), V(-0.35, 0.1, -1).normalize(), V(1, 0.2, -0.2).normalize(), 0.9); A.reach('L', V(b.x - 0.03, b.y + 0.02, b.z + 0.10), V(0.5, -0.1, -1).normalize(), V(-0.8, 0.6, 0).normalize(), 0.7); }
  // the spade
  const sp = p[0] === S[11] - 0.02; W.spade.visible = sp; if (sp) { const a = Math.sin((t - p[0]) * 9), o = V(TR.position.x - 0.05, TR.position.y + 0.02 + 0.22 * (a * 0.5 + 0.5), TR.position.z + 0.62); W.spade.position.copy(o); W.spade.rotation.set(-0.45 - 0.25 * a, 0, 0); W.spade.updateMatrixWorld(true); for (const [s, h] of [['L', 0.55], ['R', 0.95]]) { A.stretch(s, 1.45); const w = W.spade.localToWorld(V(0, h, 0)); A.reach(s, w, V(s === 'L' ? -0.6 : 0.6, -0.4, 0.5).normalize(), V(0, 0.3, 1).normalize(), 1); } }
  TR.visible = !(t > T.week + 0.4 && t < REW && TR.position.x > 99);
}
const DR = -PI / 2;
const growH = (t) => mix(0.2, H + 0.2, ss(NEW2 + 0.1, T.solid - 0.05, t));
{ const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.394, 0.196, 0.2), W.dry.material, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 0.95, 0.88)); m.castShadow = true; m.frustumCulled = false; scene.add(m); W.gh = m; }

// ==== everything else
const DUST = [[FALL1 + 0.35, 0, 0.3, 1.2, 26, 4.5], [FALL2 + F2, 0, 0.2, 1.6, 34, 6], [T.fill + 0.3, 0, 1.0, -1.2, 12, 4], [T.gravel + 0.1, 1.5, 0.6, -0.9, 8, 2]];
function puffs(t) { let n = 0; for (const [a, x, y, z, c, w] of DUST) { const u = t - a; if (u < 0 || u > 1.4) continue; for (let i = 0; i < c && n < W.puffs.length; i++, n++) { const s = W.puffs[n], e = 1 - Math.exp(-u * 3); s.visible = true; s.position.set(x + (rr(i, 0) - 0.5) * 2 * w, y + (0.1 + 0.8 * rr(i, 3)) * e, z + (rr(i, 1) - 0.3) * 2.2 * e); s.scale.setScalar((0.4 + 0.8 * rr(i, 2)) * (0.5 + 1.3 * e)); s.material.opacity = 0.5 * (1 - u / 1.4) ** 1.5; } } for (; n < W.puffs.length; n++) W.puffs[n].visible = false; }
const flow = (t, x) => { const i = HOLES.indexOf(x), a = i === 5 ? T.your9 : T.shoots - 0.25 + 0.05 * Math.abs(i - 5); return ss(a, a + 0.12, t) * mix(1, 0.62, ss(T.gone, T.takes, t)) * (1 - ss(T.clog - 0.35 + 0.04 * i, T.clog + 0.15 + 0.04 * i, t)); };
const holesOn = (t, x) => { const i = HOLES.indexOf(x); return t > (i === 5 ? T.drill : T.holes - 0.15 + 0.05 * Math.abs(i - 5)); };
const hatA = [];
function world(t, dt, last) {
  G.time.value = U.time.value = t; const st = storm(t), ck = cutK(t);
  // ---- light
  W.sky.uniforms.st.value = st; W.sky.uniforms.tm.value = t; const sec = ck > 0.5 ? 1 : 0; W.sun.intensity = 2.7 * (1 - 0.72 * st) + 1.1 * ck; W.sun.color.setHex(0xffe0b0).lerp(new THREE.Color(0xc8d6ea), 0.75 * st); W.sun.position.set(mix(-13, 16, ck), mix(24, 17, ck), mix(17, 12, ck)); W.sun.target.position.set(0, 0.5, 0); W.sun.target.updateMatrixWorld(); scene.environmentIntensity = mix(0.72, 0.68, st); W.hemi.intensity = mix(0.85, 1.05, st); scene.fog.color.setHex(0xa9c4dc).lerp(new THREE.Color(0x59616b), st); scene.fog.near = mix(70, 26, st); scene.fog.far = mix(230, 130, st);
  { let f = 0; for (const a of [T.rains - 0.05, T.week - 0.1, S[7] + 0.05]) if (t > a && t < a + 0.35) f = Math.max(f, (Math.sin((t - a) * 60) > -0.2 ? 1 : 0.35) * (1 - (t - a) / 0.35)); W.flash.intensity = 3.2 * f; }
  G.wet.value = Math.max(st, 0.55 * swampK(t), t > T.lands && t < NEW2 + 0.5 ? 0.8 : 0);
  // ---- the cut
  const cx = ck > 0.985 ? XC : ck > 0 ? mix(10, XC, ck) : 99; G.cut.value = cx; W.clip.constant = cx + 0.005; W.face.visible = cx < 50; for (const o of [W.thick, W.foot, W.stem]) { o.userData.sec.visible = cx < XW; o.userData.sec.position.x = cx; } W.fence.visible = cx > 50; W.nbHouse.visible = cx > 50; W.barrow.visible = cx > 50 && t > S[14] - 1;
  // ---- the ground
  gF = groundF(t); const key = [lvl(t), slump(t), grass(t), sinkB(t), trench(t), gravY(t), topS(t), swampK(t), wb(t), stemNow(t) ? 1 - ss(T.bur - 0.25, T.bur + 0.1, t) : 0, ss(T.takes, T.clog + 0.2, t) * (1 - ss(S[11], S[11] + 0.6, t))].map((v) => v.toFixed(3)).join(); if (key !== gKey && last) { gKey = key; W.setGround(gF); W.setBlades(gF); } if (cx < 50 && last) W.setFace(cx, gF); W.blades.visible = true;
  G.wl.value = wlev(t); G.wa.value = wam(t); if (t > S[8] && t < S[9]) { G.wa.value = 1; G.wl.value = H; } G.grav.value = gravY(t); G.cloth.value = t < S[11] ? -9 : mix(-0.34, H - 0.1, ss(T.cloth - 0.05, T.cloth + 0.5, t));
  // ---- the walls
  dry(t); { const o = W.thick, h = growH(t), on = thickNow(t); o.visible = on; o.rotation.x = tilt2(t); GR.constant = h < H + 0.15 ? 0.2 * Math.floor(h / 0.2) + 0.002 : 99; }
  { const on = stemNow(t), h = ss(T.conc - 0.25, T.steel - 0.05, t); W.stem.visible = W.foot.visible = on; W.stem.scale.y = 1; GS.constant = h < 1 ? mix(-0.35, H + 0.2, h) : 99; W.form.visible = on && t < T.steel + 0.1; W.form.position.z = 1.2 * ss(T.steel - 0.15, T.steel + 0.1, t) ** 2; W.form.position.y = -0.5 * ss(T.steel - 0.15, T.steel + 0.1, t); const xr = pulse(t, T.steel - 0.1, T.foot - T.steel + 0.05); if (W.concM.transparent !== xr > 0.01) { W.concM.transparent = xr > 0.01; W.concM.needsUpdate = true; } W.concM.opacity = 1 - 0.72 * xr; W.concM.depthWrite = xr < 0.01; W.rebar.visible = on && (h < 1 || xr > 0.01) ; W.rebar.material.emissiveIntensity = 0.7 * xr; W.concF.emissiveIntensity = 0.5 * pulse(t, T.foot - 0.1, 1.0); }
  // ---- holes, jets
  const br = ss(T.takes - 0.05, T.takes + 0.35, t) * (t < S[11] ? 1 : 0), fin = t > S[12] + 0.2 ? 1 : 0; W.jetM.color.setRGB(mix(0.40, 0.085, br), mix(0.68, 0.040, br), mix(0.84, 0.016, br)); W.jetM.opacity = mix(0.60, 0.97, br); W.jetM.roughness = mix(0.05, 0.28, br);
  W.holes.forEach(({ h, set, x }, i) => { h.visible = holesOn(t, x) && !(cx < 50 && x > XC); let f = flow(t, x), l = f * 1.35 * (0.9 + 0.2 * rr(i, 2)), r = 0.022 * f; if (fin) { l = 0.16; r = 0.007; } set(h.visible ? l : 0, r, t, i); h.children[0].material.color.setHex(0x0b0a09); });
  W.pour.set(t > S[14] - 0.4 && cx > 50 ? 0.55 : 0, 0.072, t, 3); { let n = 0; const D = W.drops; W.holes.forEach(({ x }, i) => { const f = flow(t, x); if (f < 0.05) return; const l = f * 1.35 * (0.9 + 0.2 * rr(i, 2)); for (let j = 0; j < 40 && n < D.count; j++, n++) { const u = (t * 2.6 + rr(n, 0)) % 1, a = rr(n, 1) * 6.28, v = 0.35 + 0.5 * rr(n, 2); D.setMatrixAt(n, Mx.compose(V(x + Math.cos(a) * v * u * 0.6, 0.05 + v * u * 1.3 - 1.7 * u * u * 0.7, l + Math.sin(a) * v * u * 0.6), Q2, ONE.clone().multiplyScalar(0.006 + 0.012 * rr(n, 3)))); } });
    // the rain on its way down through the gravel, into the pipe
    if (t > S[12] - 0.1 && t < S[13] && cx === XC) for (let i = 0; i < 260 && n < D.count; i++, n++) { const u = (t * 0.55 + rr(i, 0)) % 1, z0 = mix(-1.28, -0.34, rr(i, 1)), y = mix(H + 0.05, -0.2, u), k = ss(0.55, 1, u), z = mix(z0 + 0.04 * Math.sin(y * 14 + i), -0.75, k); D.setMatrixAt(n, Mx.compose(V(XC + 0.02, y, z), Q2, V(0.017, 0.034, 0.017))); }
    // out of the pipe at the neighbour's
    if (t > S[14] - 0.4) for (let i = 0; i < 120 && n < D.count; i++, n++) { const u = (t * 1.7 + rr(i, 0)) % 1; D.setMatrixAt(n, Mx.compose(V(8.45 + 0.35 * u * (rr(i, 1) - 0.2), 0.30 + 0.35 * u - 0.42 * u * u, 1.47 + 0.4 * u * (rr(i, 2) - 0.5)), Q2, ONE.clone().multiplyScalar(0.007 + 0.012 * rr(i, 3)))); }
    for (; n < D.count; n++) D.setMatrixAt(n, hid); D.instanceMatrix.needsUpdate = true; if (t > S[12] - 0.2 && t < S[13]) D.material.color.setRGB(0.05, 0.42, 0.95); else D.material.color.setRGB(mix(0.36, 0.09, br * (t < S[12] ? 1 : 0)), mix(0.72, 0.045, br * (t < S[12] ? 1 : 0)), mix(0.9, 0.02, br * (t < S[12] ? 1 : 0))); }
  // stones falling in
  { const M = W.stones, on = t > T.gravel - 0.35 && t < T.up + 0.4; M.visible = on; if (on) for (let i = 0; i < M.count; i++) { const a = mix(T.gravel - 0.3, T.up + 0.1, rr(i, 0)), u = t - a; if (u < 0 || u > 0.5) { M.setMatrixAt(i, hid); continue; } const y = 2.7 - 5.5 * u * u * 1.6; if (y < gravY(t)) { M.setMatrixAt(i, hid); continue; } E.set(u * 9 + i, i, u * 6); M.setMatrixAt(i, Mx.compose(V(mix(-3, XC - 0.05, rr(i, 1)), y, mix(-1.2, -0.4, rr(i, 2))), Qx.setFromEuler(E), ONE.clone().multiplyScalar(0.03 + 0.03 * rr(i, 3)))); } M.instanceMatrix.needsUpdate = true; }
  W.sheet.visible = t > T.cloth - 0.25 && topS(t) < 0.02; W.sheet.geometry.setDrawRange(0, 6 * W.sheetX * Math.round(W.sheetR * ss(T.cloth - 0.25, T.cloth + 0.45, t)));
  // ---- the drain
  W.pipe.visible = t > T.pipe - 0.3; W.pipe.position.y = 1.6 * (1 - back(lin(T.pipe - 0.3, T.pipe + 0.05, t))) * (t < T.pipe + 0.05 ? 1 : 0); W.out.visible = t > S[13] - 0.3 && cx > 50;
  // ---- the patio, the furniture
  { const crush = t > FALL2 + F2 * 0.86 && t < NEW3 ? 0.12 : 1, s1 = ss(FALL1 + 0.25, FALL1 + 1.0, t) * (1 - (t > NEW2 + 0.3 ? 1 : 0)), rew = t > REW ? 1 : crush; const set = (o, x, z, r, k, y = 0) => { o.position.set(x + 0.4 * k * s1, 0.045 + s1 * 0.22 + y, z + 1.5 * s1 * k); o.rotation.set(0.5 * s1 * k, r + 0.8 * s1 * k, 0.35 * s1); o.scale.y = rew; o.visible = !(t > NEW3 && t < S[7]); }; set(W.table, -1.5, 1.9, 0.2, 1); set(W.ch1, -2.75, 1.8, 1.4, 1.2); set(W.ch2, -1.4, 2.95, PI + 0.25, 0.9); }
  { const o = W.lounge, on = (t > T.gone - 0.15 && t < S[11] + 0.15) || t > S[14] - 0.6; o.visible = on; if (on) { const far = t > S[14] - 0.6; o.position.set(far ? -0.7 : SX, far ? H : gy(SX, SZ), far ? -1.9 : SZ); const s = sinkB(t); o.rotation.set(-0.28 * s, 0.15, 0.16 * s); } }
  { const c = W.car, k = back(lin(T.car - 0.3, T.car + 0.12, t)); c.visible = t > T.car - 0.3 && t < S[6] + 0.05; c.position.set(XC + 0.1, 0.1, -0.44 - W.carL / 2 - 2.6 * (1 - k)); c.rotation.y = CARR; }
  // ---- arrows on the section: the water (blue) and the dirt (brown)
  W.arrows.forEach((m, i) => { const w = i < 4, on = (t > S[5] + 0.1 && t < S[6] - 0.05), a = w ? ss(S[5] + 0.1, S[5] + 0.45, t) : ss(T.harder + 0.1, T.dirt5, t), y = w ? 0.22 + 0.42 * i : 0.35 + 0.5 * (i - 4), len = w ? 1.35 - 0.26 * i : 0.6 - 0.1 * (i - 4); m.visible = on && a > 0.02 && !(t > T.car - 0.2 && !w); m.quaternion.copy(AQ); m.position.set(XC + 0.06 + (w ? 0 : 0.10), y, -0.50 - len * 1.05 + 0.06 * Math.sin(t * 8 + i)); m.scale.set(w ? 0.75 : 0.42, a * len, 1); m.material.color.setHex(w ? 0x2fa8ff : 0xc98a4a); });
  // ---- water on the yard, at the neighbour's
  { const s = swampK(t); W.swamp.visible = s > 0.02; W.swamp.position.y = H - 0.30 + 0.17 * s; W.swamp.material.opacity = 0.9 * ss(0, 0.4, s); W.pool.visible = cx > 50 && t > S[13]; W.nb.root.visible = W.ring.visible = W.pool.visible && t > S[14]; if (W.nb.root.visible) { if (!W.nbOn) { W.nbOn = 1; W.nb.play('Sitting_Idle_Loop', { fade: 0 }); W.nb.face('suspicious'); } W.nb.update(dt); const b = 0.03 * Math.sin(t * 2.2), x = 10.1 + 0.12 * Math.sin(t * 0.7), z = 4.7; W.ring.position.set(x, 0.36 + b, z); W.ring.rotation.set(0.05 * Math.sin(t * 1.9), 0.3 * Math.sin(t * 0.5), 0.05 * Math.cos(t * 1.6)); W.nb.root.position.set(x, 0.36 + b - 0.46, z - 0.05); W.nb.root.rotation.y = -2.5; } }
  // ---- rain
  { const im = W.rain, c0 = camera.position; im.visible = st > 0.02; if (im.visible && last) { for (let i = 0; i < im.count; i++) { if (i > im.count * st) { im.setMatrixAt(i, hid); continue; } const x = ((rr(i, 0) * 22 - c0.x) % 22 + 22) % 22 - 11 + c0.x, z = ((rr(i, 1) * 22 - c0.z) % 22 + 22) % 22 - 11 + c0.z, HH = 16, y = (((rr(i, 2) * HH - 15 * t * (0.9 + 0.2 * rr(i, 3))) - c0.y) % HH + HH) % HH - HH / 2 + c0.y; if (y < (z < 0 ? H : 0.03) || (cx < 50 && x > cx - 0.1) || Math.hypot(x - c0.x, z - c0.z) < 1.8) { im.setMatrixAt(i, hid); continue; } im.setMatrixAt(i, Mx.makeTranslation(x, y, z)); } im.instanceMatrix.needsUpdate = true; } }
  puffs(t); hero(t, dt); if (cx < 50 && TR.position.x > cx - 0.25) TR.visible = false; cam(t); caps(t);
}
const AQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, -1), V(1, 0, 0))); const GR = new THREE.Plane(V(0, -1, 0), 99), GS = new THREE.Plane(V(0, -1, 0), 99), CARR = 0; for (const k of ['full', 'sec']) { const m = W.thick.userData[k].material; m.clippingPlanes = [W.clip, GR]; }
{ const src = W.stem.userData.full.material, a = src.clone(), b = src.clone(); a.clippingPlanes = [W.clip, GS]; b.clippingPlanes = [W.clip]; b.emissive = new THREE.Color(0x35e4ff); b.emissiveIntensity = 0; W.stem.userData.full.material = W.stem.userData.sec.material = a; W.foot.userData.full.material = W.foot.userData.sec.material = b; W.concM = a; W.concF = b; }
const caps = captioner(cap, words, DUR, /^(hill|stack|flat|rains|pushes|slide|patio|thicker|mortar|solid|week|tips|piece|water|harder|car|concrete|steel|foot|tip|inch|win|out|swamp|knees|drill|holes|shoots|gone|clog|sinks|swallows|cloth|pipe|gravel|away|stays|leaves|standing|mistake|dry|pool)$/i);
W.selT.visible = W.sel.visible = false; W.nums.forEach((m) => { m.visible = false; }); for (const o of [W.bulbR, W.bulbG, W.wide, W.gap, W.ptr, W.sheetF, W.sheetH]) o.visible = false; W.puds.forEach((m) => { m.visible = false; }); W.press(1); W.hel.visible = true;
run(q, DUR, world, () => renderer.render(scene, camera), { T, L, W, camera, renderer });
