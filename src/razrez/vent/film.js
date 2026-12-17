// Series 2 «Не тянет вытяжка» — the film's clock (docs/ideas/razrez.md «Серия 2 — план»; the realist's round 2026-12-17). One take:
//   far     — the whole cut: the pot boils, its steam rises and spreads under the kitchen's ceiling and stays; the windows fogged;
//   → kitchen — the stove, the grille and the paper strip: the paper just hangs; NO DRAFT;
//   → window  — the room's window: cold threads through its seals — the only way in; AIR OUT = AIR IN; the supply valve slides onto its
//               sleeve by the radiator's end, the second one high beside the window; SUPPLY VALVE; the air goes from the valve across the
//               room — and stops at the shut door;
//   → door    — the leaf trimmed: the gap 3 → 20 mm; DOOR GAP; only now (≥ 15 mm) the air goes on under it, the channel draws;
//   → kitchen — the clock runs fast (half an hour), the steam drawn along the ceiling into the grille, the paper pulled onto it;
//   → end     — the kitchen and the door wider: the glass dries, the air going round.
// The camera stays high and turns and narrows its lens (≤ 6 cm a frame — test 2rz); the light is day throughout.
export const DUR = 25;

const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));

// the camera's places (m): far — both rooms from up and the left (from the right the partition hides the radiator's corner: to see over
// it there the camera would stand 19 m up), the cut seen whole; the others — about the same place, a longer lens on each
export const SHOTS = {
  far: { pos: [-1.3, 7.6, 7.8], at: [1.55, 0.9, 0.8], fov: 47 },
  kitchen: { pos: [-0.4, 6.9, 7.0], at: [3.45, 2.0, 0.3], fov: 24 },
  window: { pos: [-1.0, 6.3, 6.7], at: [-0.25, 1.3, 0.0], fov: 30 },
  // (the owner 2026-12-17: «нет акцента на приточной вентиляции» — the low valve close: the same place, the lens on it)
  valve: { pos: [-0.95, 6.25, 6.65], at: [0.62, 0.52, -0.08], fov: 9 },
  door: { pos: [-0.9, 6.5, 6.9], at: [1.5, 1.15, 1.48], fov: 30 },
  end: { pos: [-0.8, 7.0, 7.2], at: [2.3, 1.45, 0.75], fov: 40 },
};
const CAM = [[0, 'far'], [2.0, 'far'], [5.6, 'kitchen'], [7.2, 'kitchen'], [11.3, 'window'], [12.0, 'window'], [13.3, 'valve'], [15.2, 'valve'], [16.4, 'window'], [19.0, 'door'], [19.85, 'door'], [22.6, 'kitchen'], [23.3, 'kitchen'], [25, 'end']];
export function cameraAt(t) {
  for (let i = 1; i < CAM.length; i++) if (t <= CAM[i][0] || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = cl((t - ta) / (tb - ta));
    if (a === b) { const S = SHOTS[a], d = 0.02 * k; return { pos: S.pos.map((v, j) => v + (S.at[j] - v) * d), at: S.at, fov: S.fov }; }
    // (a move starts where the hold before it drifted to; straight after another move — from the shot itself)
    const A = SHOTS[a], B = SHOTS[b], e = ease(k), held = i >= 2 && CAM[i - 2][1] === a, pa = A.pos.map((v, j) => v + (A.at[j] - v) * (held ? 0.02 : 0));
    // (the lens narrows / widens on a log scale — an even zoom; between two close shots far apart it widens on the way, «breathes», so the
    // move doesn't sweep a long lens across a bare wall)
    const far = Math.hypot(...A.at.map((v, j) => v - B.at[j])) > 2.5, breathe = A.fov < 35 && B.fov < 35 && far ? 1 + 0.75 * Math.sin(Math.PI * e) : 1;
    return { pos: pa.map((v, j) => v + (B.pos[j] - v) * e), at: A.at.map((v, j) => v + (B.at[j] - v) * e), fov: A.fov * Math.pow(B.fov / A.fov, e) * breathe };
  }
}

export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const win = (a, b, d = 0.4) => cl((t - a) / d) * (1 - cl((t - b) / d));
  const S = { day: 1, cam: cameraAt(t) };
  // the valves slide 40 mm onto their sleeves in 0,25 s (a click as each seats); the air goes from the first across the room to the door
  S.valves = [seg(t, 13.6, 13.85), seg(t, 16.1, 16.35)];
  // (before each: its green phantom on its place ~1 s, as the game shows a thing about to be placed; gone as the valve seats)
  S.ghost = [cl((t - 12.4) / 0.3) * (1 - cl((t - 13.6) / 0.3)), cl((t - 15.2) / 0.3) * (1 - cl((t - 16.1) / 0.3))];
  S.flow = cl((t - 13.9) / 2.4);
  S.high = cl((t - 16.4) / 1.6);
  // the door: its leaf trimmed — the gap under it 3 → 20 mm; the air goes on only once it is ≥ 15 mm (the narrowest link holds the chain)
  S.doorGap = 0.003 + 0.017 * seg(t, 19.1, 19.7);
  const open = S.doorGap >= 0.015;
  S.kflow = open ? cl((t - 19.65) / 1.4) : 0;
  S.draft = open ? seg(t, 19.65, 23.2) : 0;           // (the channel draws: the steam along the ceiling into the grille, the strong arrows in)
  // the cold threads through the seals: from the window shot on; ~2,5 times less once the valves are in (not none)
  // (dimmed while the lens is on the valve — the valve is the point there)
  S.leak = cl((t - 7.6) / 0.8) * (1 - 0.62 * cl((t - 14.2) / 1.5)) * (1 - 0.75 * cl((t - 12.2) / 0.8) * (1 - cl((t - 15.2) / 0.8)));
  S.boil = 1;
  // the paper: hangs straight (no draft); drawn onto the louvres once the channel draws — seen close in the kitchen shot
  S.paper = seg(t, 22.7, 23.3);
  // the clock: from the gap on the film runs fast — half an hour (minutes past 18:40)
  S.clock = 30 * cl((t - 19.65) / (DUR - 19.65));
  // the dew: on both windows from the start; drying once the air moves (the room's over its radiator first, the kitchen's 1,3 s later)
  S.dew = { wetness: 1, age: 0.75, dry: cl((t - 20.6) / 3.0), ice: 0, runs: [1.0, 9.0] };
  S.kdew = { ...S.dew, dry: cl((t - 21.9) / 3.0) };
  S.labels = { nodraft: win(5.7, 7.1), outin: win(10.8, 12.2), valve: win(13.95, 15.4), gap: win(19.15, 20.0) };
  return S;
}
