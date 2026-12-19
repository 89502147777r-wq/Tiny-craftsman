// Puzzle 1 «Which barrel fills first?» (docs/ideas/puzzles.md; the owner 2026-12-19) — the draft: plain shapes, our own water.
// A on a scaffold under the tap; a pipe from A's floor into L's floor (L on 5 pallets, its rim above A's side pipe); a pipe from 15 cm up
// A's side over the rim of R (on the ground). The water goes to L at once (L's floor is lower) — then A and L rise level (communicating
// vessels) till A reaches the side pipe: from then all of it goes to R; L stays at ~70 % for good, R fills — R first.
// The film: the tap opens, the water pours (real time), freeze with «?» over L and R, the walls go clear, time speeds up, ✓ R ✗ L.
export const DUR = 16;
const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };

// ---- the levels: a step-by-step simulation (real seconds), once, at load
export const P = { TB: 1.15, LB: 0.72, RB: 0.004, H: 0.88, ri: 0.2885, OUT: 0.15, LOW: 0.07, Q: 0.8e-3, tapOn: 0.62 };   // (LOW: the A→L pipe's axis over A's floor)
const AB = Math.PI * P.ri * P.ri;
const KL = 0.00166 * Math.sqrt(2 * 9.81 / 3);             // (50 mm pipe A→L, losses: entry 0,5 + exit 1 + friction 0,5)
const WEIR = 0.0815;                                       // (into the side pipe: Q = 0,6·⅔·√2g·b·h^1,5, b ≈ 46 mm)
const PEND = P.TB + P.LOW - (2 * 0.2925 - 1.25 + 0.02) * -Math.tan(Math.PI / 6);   // (its end in L: 30° down)
const DT = 0.01, STORE = 0.05, TMAX = 900;
const tab = [];
export let T_FULL = TMAX, T_STALL = TMAX;
{ let dA = 0, dL = 0, dR = 0, qR = 0, k = 0;
  for (let i = 0, t = 0; t <= TMAX; i++, t = i * DT) {
    if (i % (STORE / DT) === 0) tab.push([dA, dL, dR, qR]);
    const qin = t < P.tapOn ? 0 : P.Q * cl((t - P.tapOn) / 0.3);
    // A→L: nothing leaves A till its water is over the pipe's invert (the owner 2026-12-19: not before it reaches the pipe); the
    // pipe flows full from a 5 cm depth over the invert; into L freely while L is under its end, submerged after (both ways)
    const inv = P.LOW - 0.025, hA = P.TB + dA, hL = Math.max(P.LB + dL, PEND), d = hA - hL;
    let qL = Math.sign(d) * KL * Math.sqrt(Math.abs(d)) * cl((Math.max(dA, P.LB + dL - P.TB) - inv) / 0.05);
    if (qL > 0) qL = Math.min(qL, qin + (dA - inv) * AB / DT); else qL = Math.max(qL, -dL * AB / DT);
    qR = WEIR * Math.pow(Math.max(0, dA - P.OUT), 1.5);
    dA = Math.max(0, dA + (qin - qL - qR) * DT / AB);
    dL = Math.min(P.H, Math.max(0, dL + qL * DT / AB));
    dR = Math.min(P.H, dR + qR * DT / AB);
    if (T_STALL === TMAX && qR > 0.7 * P.Q) T_STALL = t;
    if (dR >= P.H - 1e-4 && T_FULL === TMAX) T_FULL = t; }
}
export function levelsAt(tr) {
  const f = cl(tr / TMAX) * (tab.length - 1), i = Math.min(tab.length - 2, Math.floor(f)), u = f - i;
  const a = tab[i], b = tab[i + 1]; return { dA: a[0] + (b[0] - a[0]) * u, dL: a[1] + (b[1] - a[1]) * u, dR: a[2] + (b[2] - a[2]) * u, qR: a[3] + (b[3] - a[3]) * u };
}

// ---- the film's clock → the real seconds: real time to 2 s, frozen 2–4,5 s, real again to 6 s, then sped up so R is full at 13 s
const F0 = 2.0, F1 = 4.5, F2 = 6.0, F3 = 13.0;
export const SPEED = Math.round((T_FULL - (F0 + F2 - F1)) / (F3 - F2));
export function realAt(t) {
  if (t < F0) return t; if (t < F1) return F0; if (t < F2) return F0 + (t - F1);
  const r0 = F0 + F2 - F1, u = cl((t - F2) / (F3 - F2)), g = u < 0.15 ? u * u / 0.3 : u - 0.075;   // (eases in)
  if (t <= F3) return r0 + (T_FULL - r0) * g / 0.925;
  return T_FULL + (t - F3);
}

// the camera: the whole scene for the question (9:16 — the barrels small), then in on A and L while L races ahead and stops (the level
// line), across to A and R while R fills, out again for the answer. Keys [t, pos, at]; eased between them.
const WIDE = [[-0.05, 2.1, 8.9], [-0.2, 1.2, 0]], WIDE2 = [[-0.12, 2.0, 8.4], [-0.2, 1.17, 0]];
const AL = [[-0.35, 1.75, 5.0], [-0.62, 1.22, 0]], AR = [[0.75, 1.6, 5.0], [0.45, 1.08, 0]];
const KEYS = [[0, WIDE], [6.0, WIDE2], [7.0, AL], [10.4, AL], [11.2, AR], [12.2, AR], [12.9, WIDE2], [16, WIDE2]];
function camAt(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const [t0, a] = KEYS[i], [t1, b] = KEYS[i + 1], k = ease((t - t0) / (t1 - t0)), lerp = (x, y) => x.map((v, j) => v + (y[j] - v) * k);
  return { pos: lerp(a[0], b[0]), at: lerp(a[1], b[1]), fov: 38 };
}
export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const tr = realAt(t);
  const frozen = t >= F0 && t < F1, win = ease((t - F3 - 0.1) / 0.35);
  return { day: 1, t, tr, frozen, cam: camAt(t),
    valve: ease((tr - 0.25) / 0.35), clear: ease((t - F1) / 1.3),
    labels: { q: frozen ? ease((t - F0) / 0.2) : t >= F1 ? 1 - ease((t - F1) / 0.4) : 0, blink: t, cap: frozen ? ease((t - F0 - 0.15) / 0.3) : t >= F1 ? 1 - ease((t - F1) / 0.4) : 0,
      fast: t > F2 + 0.2 && t < F3 + 0.3 ? ease((t - F2 - 0.2) / 0.3) * (1 - ease((t - F3) / 0.3)) : 0,
      line: ease((tr - T_STALL - 5) / 25) * (t > F2 ? 1 : 0), win } };
}
export const MARKS = { F0, F1, F2, F3 };
