// Puzzle 1 «Which barrel fills first?» (docs/ideas/puzzles.md; the owner 2026-12-19). A on 9 pallets under the tap; a pipe out of A's
// side just over its floor, an elbow past the pallets, 30° down into L near its floor (L on 5 pallets, its rim above A's side pipe);
// a pipe from 15 cm up A's side, 30° down over the rim of R (on the ground). The water goes to L at once (its floor is lower) — then
// A and L rise level (communicating vessels) till A reaches the side pipe: from then all of it goes to R; L stays at ~3/4 for good,
// R fills — R first. The film: the tap opens, the water pours; freeze — «?», the water's way in arrows, L and R pulsing orange; the
// walls go clear; time speeds up — slowing down where the water reaches the side pipe (the owner: why L stops must be seen); ✓ R ✗ L.
export const DUR = 16.5;
const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };

// ---- the layout (m; x across the screen): the models' sizes (assets/models/puzzles: the pallet 0,129 high, the barrel Ø 0,58 × 0,93)
const PAL = 0.129, FL = 0.012;
// (the owner 2026-12-19: R on 2 pallets — the drop to it less plain; so A on 11 for the 30° pipe over R's rim, L on 7 to stay over the level)
export const P = { PAL, nA: 11, nL: 8, nR: 2, TB: 11 * PAL + FL, LB: 8 * PAL + FL, RB: 2 * PAL + FL, ENDX: 0.9, H: 0.91, ri: 0.27, OUT: 0.15, LOW: 0.09, Q: 12e-3, tapOn: 2.05, PR: 0.045,
  XA: 0, XL: -1.25, XR: 1.0, STUB: -0.52, WALL: 0.275 };
// (the owner 2026-12-19: thicker pipes, a stronger flow — all pipes 90 mm (2026-12-20: the same capacity everywhere), 12 l/s from the tap (its rating does not matter, the
// owner: it is there to be seen): more than the A→L pipe takes, so A rises to the side pipe while L is at ~1/5 — the freeze is there, the
// water already going into R and L «ahead»; L on 8 pallets so it still stops at ~3/4)
// (the A→L pipe: out of A, level to x STUB (clear of A's pallets), an elbow, 30° down to L's wall: its end)
export const PEND = P.TB + P.LOW - ((P.STUB) - (P.XL + P.WALL)) * Math.tan(Math.PI / 6);

// ---- the levels: a step-by-step simulation (real seconds), once, at load
const AB = Math.PI * P.ri * P.ri;
const KL = 0.00539 * Math.sqrt(2 * 9.81 / 3.6);            // (90 mm pipe A→L — the owner 2026-12-20: all pipes as the supply: entry 0,5 + 2 elbows… + exit 1 + friction)
const WEIR = 0.149;                                         // (into the side pipe: Q = 0,6·⅔·√2g·b·h^1,5, b ≈ 84 mm)
const DT = 0.01, STORE = 0.05, TMAX = 900, tab = [];
export let T_FULL = TMAX, T_STALL = TMAX, T_IN = TMAX;
{ let dA = 0, dL = 0, dR = 0, qR = 0, qL = 0;
  for (let i = 0, t = 0; t <= TMAX; i++, t = i * DT) {
    if (i % (STORE / DT) === 0) tab.push([dA, dL, dR, qR, qL]);
    const qin = t < P.tapOn ? 0 : P.Q * cl((t - P.tapOn) / 0.25);
    // A→L: nothing leaves A till its water is over the pipe's invert (the owner: not before it reaches the pipe); full from 5 cm over
    // it; into L freely while L is under the pipe's end, submerged after (both ways)
    const inv = P.LOW - P.PR, hA = P.TB + dA, hL = Math.max(P.LB + dL, PEND), d = hA - hL;
    qL = Math.sign(d) * KL * Math.sqrt(Math.abs(d)) * cl((Math.max(dA, P.LB + dL - P.TB) - inv) / 0.05);
    if (qL > 0) qL = Math.min(qL, qin + (dA - inv) * AB / DT); else qL = Math.max(qL, -dL * AB / DT);
    qR = WEIR * Math.pow(Math.max(0, dA - P.OUT), 1.5);
    dA = Math.max(0, dA + (qin - qL - qR) * DT / AB); dL = Math.min(P.H, Math.max(0, dL + qL * DT / AB)); dR = Math.min(P.H, dR + qR * DT / AB);
    if (T_IN === TMAX && qR > 0.02 * P.Q) T_IN = t;
    if (T_STALL === TMAX && qR > 0.7 * P.Q) T_STALL = t;
    if (dR >= P.H - 1e-4 && T_FULL === TMAX) T_FULL = t; }
}
export function levelsAt(tr) {
  const f = cl(tr / TMAX) * (tab.length - 1), i = Math.min(tab.length - 2, Math.floor(f)), u = f - i, a = tab[i], b = tab[i + 1], m = (k) => a[k] + (b[k] - a[k]) * u;
  return { dA: m(0), dL: m(1), dR: m(2), qR: m(3), qL: m(4) };
}

// ---- the film's clock → the real seconds: real to 2,4 s (the tap opens in a close-up); faster till the water has just begun to run
// into R (the owner 2026-12-19: freeze then — L already ~1/5 full, it seems to win); frozen; real for 1 s; fast till R is full, slow at
// both ends; monotone cubics (no jumps in the speed; no badge — the owner: speeding up is plain without it)
// (the owner 2026-12-19: open with the tap already running, the whole scene and the question — motion from the first frame; no close-up)
export const F = { T0: P.tapOn + 0.6, T1: 0.8, F0: 2.6, F1: 5.1, F2: 6.1, F6: 13.6 };
const RF = T_IN + 1.5;
const herm = (t, K) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const [t0, r0, m0] = K[i], [t1, r1, m1] = K[i + 1], h = t1 - t0, s = (t - t0) / h, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * r0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * r1 + (s3 - s2) * h * m1; };
export function realAt(t) {
  if (t < F.T1) return F.T0 + t; if (t < F.F0) return herm(t, [[F.T1, F.T0 + F.T1, 1], [F.F0, RF, 1]]);
  if (t < F.F1) return RF; if (t < F.F2) return RF + (t - F.F1);
  if (t >= F.F6) return T_FULL + (t - F.F6);
  return herm(t, [[F.F2, RF + F.F2 - F.F1, 1], [F.F6, T_FULL, 1]]);
}
export const speedAt = (t) => (realAt(t + 0.02) - realAt(t - 0.02)) / 0.04;

// ---- the camera: the whole scene for the question; in on L, A and the side pipe's start while L races and stops (and the water
// turns into the side pipe — slowed down); across to A and R while R fills; out for the answer. Keys [t, [pos, at]], eased.
const WIDE = [[-0.05, 2.25, 9.2], [-0.2, 1.38, 0]], WIDE2 = [[-0.12, 2.2, 8.7], [-0.2, 1.35, 0]];
const AL = [[-0.1, 2.1, 6.3], [-0.3, 1.48, 0]];
// (the owner: while R fills, half of L stays in the frame — L's and A's levels seen with R's)
const AR = [[0.2, 1.95, 7.1], [0.05, 1.42, 0]];
// (the start: the tap close — its lever turns, the water bursts out — then back to the whole scene before the freeze)
export const TAPY = P.TB + 0.93 + 0.33;
const TAP = [[0.32, TAPY + 0.12, 1.25], [0.02, TAPY - 0.13, 0]];
const KEYS = [[0, WIDE], [6.1, WIDE2], [7.0, AL], [10.0, AL], [10.8, AR], [12.9, AR], [13.7, WIDE2], [DUR, WIDE2]];
function camAt(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const [t0, a] = KEYS[i], [t1, b] = KEYS[i + 1], k = ease((t - t0) / (t1 - t0)), lerp = (x, y) => x.map((v, j) => v + (y[j] - v) * k);
  return { pos: lerp(a[0], b[0]), at: lerp(a[1], b[1]), fov: 38 };
}

export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const tr = realAt(t), lv = levelsAt(tr), frozen = t >= F.F0 && t < F.F1, out = t >= F.F1 ? 1 - ease((t - F.F1) / 0.4) : 0;
  const inQ = frozen ? 1 : out, hook = t < F.F0 ? 1 : 0;
  return { day: 1, t, tr, frozen, cam: camAt(t), valve: ease((tr - 1.5) / 0.65), clear: ease((t - 0.7) / 1.3),   // (walls clear before the freeze: L's ~1/5 and the water into R must be seen in it)
    labels: { q: Math.max(hook, frozen ? ease((t - F.F0) / 0.2) : out), blink: t, cap: Math.max(hook, frozen ? ease((t - F.F0 - 0.15) / 0.3) : out),
      // (the freeze: the water's way drawn from the tap on, 1,6 s; L and R pulsing orange)
      way: frozen ? cl((t - F.F0 - 0.1) / 1.6) : t >= F.F1 ? 1 : 0, wayA: inQ * 0.85, glow: inQ * (0.5 - 0.5 * Math.cos((t - F.F0) * Math.PI * 2 / 1.1)),
      // (no arrows while the water runs, no speed badge — the owner 2026-12-19: plain without them)
      tm: t,
      line: ease((tr - T_STALL + 2) / 6) * (t > F.F2 ? 1 : 0), win: ease((t - F.F6 - 0.2) / 0.35) } };
}
