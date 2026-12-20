// «Разрез: воняет из раковины» (docs/ideas/razrez-sink-radiator.md; the owner's plot 2026-12-20): a pedestal sink drained by a corrugated
// hose straight into the wall's outlet — no water seal: the sewer's gas comes up the riser (most of it on up to the roof vent, some into
// the branch), along the branch, up the hose and out of the drain into the room; the hose taken off, a U-trap put on — dry, the gas still
// goes through it — the tap run: once the water closes the U's dip the gas stops at the water ✓. The realist's round 2026-12-20 (all
// numbers below). Real sizes (m).
export const DUR = 16.5;
const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));

// the layout. The pedestal: its axis (0, −0,012), hollow R ≈ 0,075, open at the back (a slot 140 mm, z < −0,04) — the trap stands in it,
// its outlet goes back through the slot. The trap Ø40 (inner 36): the U's legs 64 mm apart (its radius 32) in a plane at 45° to the wall
// (inlet at (0; 0), outlet leg at (0,045; −0,045)); the outlet horizontal back along −z at x 0,045 into the wall outlet's socket (coaxial,
// 40 mm in, through a rubber cuff 50×40). The seal: weir (the outlet's invert, inner) − dip (the U bottom's inner top) = 70 mm.
// The wall outlet: an 87° elbow Ø50 at the branch's end, its socket to the room; the branch Ø50 along the wall falling 3 % to the tee
// 110×50 on the riser Ø110; their axes at z −0,235 (the riser 25 mm off the tiles).
const ri = 0.018, UR = 0.032, YA = 0.45, YU = YA - 0.074;
export const L = {
  wallZ: -0.31, ped: { x: 0, z: -0.012, r: 0.075, slotZ: -0.04, slotX: 0.07, top: 0.585 },
  riser: { x: 0.58, z: -0.235, r: 0.055 }, br: { r: 0.025, z: -0.235 },
  drain: { x: 0, y: 0.62, z: 0 }, tail: 0.555,
  trap: { r: 0.02, ri, UR, ya: YA, yu: YU, d: [Math.SQRT1_2, 0, -Math.SQRT1_2], out: [0.045, -0.045],
    weir: YA - ri, dip: YU - UR + ri, bottom: YU - UR - ri },
  sock: { x: 0.045, y: YA - 0.003, mouth: -0.125, end: -0.165 },
};
L.tee = { y: L.sock.y - 0.03 * (L.riser.x - L.sock.x - 0.05) };
export const SEAL = L.trap.weir - L.trap.dip;   // (≈ 0,070 — the caption's «70 mm»; test 2rz)
// the water in the U: its volume (inner Ø36, from the bottom to the weir) ≈ 0,21 l; the basin's mixer 0,1 l/s → ~2,1 s to fill
export const VOL = Math.PI * ri * ri * (2 * (L.trap.weir - YU) + Math.PI * UR);

// the camera: frame 0 — into the bowl at the drain (the gas coming out); out to the whole cut; the tap with its stream, down to the trap
// (from the front-right, square to the U's plane); back up over the rim to the drain
const SHOTS = {
  drain: { pos: [0.02, 1.36, 0.7], at: [0, 0.6, -0.02], fov: 30 },
  cut: { pos: [0.16, 1.1, 3.1], at: [0.16, 0.63, -0.1], fov: 36 },
  tap: { pos: [0.75, 0.98, 0.85], at: [0.0, 0.72, -0.08], fov: 32 },
  trap: { pos: [0.72, 0.6, 0.72], at: [0.07, 0.43, -0.07], fov: 27 },
  mid: { pos: [0.1, 1.42, 1.5], at: [0.03, 0.66, -0.02], fov: 32 },
};
export const T = { xray: [2.0, 3.4], noseal: [3.4, 5.4], hoseOut: [5.4, 5.6], hoseDown: [5.6, 5.8], hoseAway: [5.8, 6.3], ghost: [6.3, 7.2],
  seatIn: [7.2, 7.4], seatUp: [7.4, 7.6], tapOn: 8.8, fill0: 9.2, win: 12.7 };
T.fill1 = T.fill0 + VOL * 1000 / 0.1;                      // (0,1 l/s)
T.tapOff = T.fill1 + 0.8;
// (the level passes the dip + 3 mm: the seal is made — the level rises evenly in time, levelAt below)
T.seal = T.fill0 + (L.trap.dip + 0.003 - L.trap.bottom) / (L.trap.weir - L.trap.bottom) * (T.fill1 - T.fill0);
const CAM = [[0, 'drain'], [2.0, 'drain'], [3.5, 'cut'], [7.6, 'cut'], [8.6, 'tap'], [9.4, 'tap'], [10.1, 'trap'], [13.5, 'trap'], [14.4, 'mid'], [15.2, 'drain'], [DUR, 'drain']];
function camAt(t) {
  for (let i = 1; i < CAM.length; i++) if (t <= CAM[i][0] || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = ease((t - ta) / (tb - ta)), A = SHOTS[a], B = SHOTS[b];
    const drift = a === b ? 0.025 * (t - ta) / (tb - ta) : 0;   // (a hold creeps in a little — never dead still)
    const pos = A.pos.map((v, j) => v + (B.pos[j] - v) * k), at = A.at.map((v, j) => v + (B.at[j] - v) * k);
    // (out of the bowl the camera first rises and backs off — it never passes close to the mixer)
    if (a === 'drain' && b === 'cut') { pos[1] += 0.25 * Math.sin(Math.PI * k); pos[2] += 0.2 * Math.sin(Math.PI * k); }
    return { pos: pos.map((v, j) => v + (at[j] - v) * drift), at, fov: A.fov * Math.pow(B.fov / A.fov, k) };
  }
}

// the water level in the U (m, y): from the U's inner bottom to the weir — volume ∝ height near enough (its legs straight above the bend)
const levelAt = (t) => L.trap.bottom + (L.trap.weir - L.trap.bottom) * cl((t - T.fill0) / (T.fill1 - T.fill0));
export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const win = (a, b, d = 0.3) => cl((t - a) / d) * (1 - cl((t - b) / d));
  const level = levelAt(t), sealed = t >= T.seal;
  return { day: 1, t, cam: camAt(t),
    xray: seg(t, ...T.xray) * (1 - seg(t, 14.4, 15.1)),              // (the pedestal cut open, the pipes clear — closed again for the last shot)
    // the hose off (the realist): its lower end out of the cuff along +z, down, then forward and away
    hose: t < T.hoseAway[1] ? 1 - seg(t, T.hoseAway[0] + 0.2, T.hoseAway[1]) : 0,
    hoseOff: [seg(t, ...T.hoseOut) * 0.05, -seg(t, ...T.hoseDown) * 0.06, seg(t, ...T.hoseAway) * 0.4],
    ghost: cl((t - T.ghost[0]) / 0.3) * (1 - cl((t - T.seatUp[1]) / 0.2)), trap: t >= T.seatIn[0] ? 1 : 0,
    // the trap on, the reverse: its outlet into the cuff along −z (from +0,04), then up onto the tail (from −0,02) and the nut
    trapOff: [0, -0.02 * (1 - seg(t, ...T.seatUp)), 0.04 * (1 - seg(t, ...T.seatIn))],
    tap: t > T.tapOn && t < T.tapOff ? 1 : 0, level, full: t >= T.fill1 && t < T.tapOff ? 1 : 0, sealed, sealT: T.seal,
    hoseOn: t < T.hoseOut[0], trapOn: t >= T.seatUp[1],
    labels: { cap: 1 - cl((t - 1.7) / 0.4), q: 1 - cl((t - 1.7) / 0.4), noseal: win(...T.noseal), seal: win(T.seal, 13.6), win: cl((t - T.win) / 0.4) * (1 - cl((t - 15.6) / 0.5)), blink: t } };
}
