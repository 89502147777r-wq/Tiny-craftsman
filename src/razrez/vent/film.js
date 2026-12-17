// Series 2 «Не тянет вытяжка» — the film's clock (docs/ideas/razrez.md «Серия 2 — план»). One film, DUR seconds, one take:
//   far      — the whole cut: the pot boils, its steam rises and spreads under the kitchen's ceiling and stays; the windows fog;
//   → kitchen — closer on the stove, the grille and the paper strip: the paper just hangs; NO DRAFT;
//   → window  — the room's window: cold threads through its seals — the only way in; AIR OUT = AIR IN; the supply valve comes in by the
//               radiator's end (its cold air rises at once in the radiator's warm jet), the second one high beside the window; SUPPLY VALVE;
//   → far     — the air goes: valve → radiator → room → under the door → over the stove → the grille → up the channel; the door's gap;
//               the steam drawn into the grille, the paper pulled flat, the windows dry; DOOR GAP.
// The camera stays high and mostly turns and narrows its lens (≤ 6 cm a frame — test 2rz); the light is day throughout.
export const DUR = 24;

const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));

// the camera's places (m): far — both rooms from up and the left (from the right the partition hides the radiator's corner: to see over
// it there the camera would stand 19 m up), the cut seen whole; kitchen, window — the same height, a long lens on each
export const SHOTS = {
  far: { pos: [-1.3, 7.6, 7.8], at: [1.55, 0.9, 0.8], fov: 47 },
  kitchen: { pos: [-0.4, 6.9, 7.0], at: [3.4, 2.0, 0.3], fov: 26 },
  window: { pos: [-1.0, 6.3, 6.7], at: [-0.25, 1.3, 0.0], fov: 30 },
};
const CAM = [[0, 'far'], [3.0, 'far'], [7.0, 'kitchen'], [9.2, 'kitchen'], [13.3, 'window'], [17.2, 'window'], [21.0, 'far'], [DUR, 'far']];
export function cameraAt(t) {
  for (let i = 1; i < CAM.length; i++) if (t <= CAM[i][0] || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = cl((t - ta) / (tb - ta));
    if (a === b) { const S = SHOTS[a], d = 0.02 * k; return { pos: S.pos.map((v, j) => v + (S.at[j] - v) * d), at: S.at, fov: S.fov }; }
    const A = SHOTS[a], B = SHOTS[b], e = ease(k), pa = A.pos.map((v, j) => v + (A.at[j] - v) * 0.02);
    // (the lens narrows / widens on a log scale — an even zoom; between two close shots it widens on the way, «breathes», so the move
    // doesn't sweep a long lens across a bare wall)
    const breathe = A.fov < 35 && B.fov < 35 ? 1 + 0.75 * Math.sin(Math.PI * e) : 1;
    return { pos: pa.map((v, j) => v + (B.pos[j] - v) * e), at: A.at.map((v, j) => v + (B.at[j] - v) * e), fov: A.fov * Math.pow(B.fov / A.fov, e) * breathe };
  }
}

export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const win = (a, b, d = 0.4) => cl((t - a) / d) * (1 - cl((t - b) / d));
  const S = { day: 1, cam: cameraAt(t) };
  // the valves come out of the wall (a quick 0,25 s, a click as each seats); the air goes once the first is in, the door's gap after
  S.valves = [seg(t, 14.6, 14.85), seg(t, 15.4, 15.65)];
  S.flow = cl((t - 15.0) / 2.6);                 // (its arrows grow from the valve along the whole way)
  S.high = cl((t - 15.8) / 1.6);
  S.doorGap = 0.003 + 0.017 * seg(t, 17.6, 18.4);
  S.draft = seg(t, 17.4, 19.6);                  // (the channel draws: the steam to the grille, the strong arrows in)
  S.leak = win(9.0, 16.6, 0.8);                  // (the cold threads through the seals: shown at the window, gone once the valves are in)
  S.airA = 1;
  S.boil = 1; S.boilFrom = -6;                   // (the pot has boiled a while when the film starts — the steam already under the ceiling)
  // the paper: off the wall 0,3 rad, swaying a little (no draft); pulled flat onto the grille, fluttering at its foot (the draft)
  const d = seg(t, 18.6, 19.4);
  S.paper = (0.3 + 0.03 * Math.sin(t * 1.3)) * (1 - d) + (0.015 + 0.012 * Math.sin(t * 17)) * d;
  // the dew: on both windows from the start (the steam has been there a while), drying once the air moves
  S.dew = { wetness: 1, age: 0.75, dry: cl((t - 19.2) / 3.2), ice: 0, runs: [1.0, 9.0] };
  S.labels = { nodraft: win(7.1, 9.1), outin: win(12.6, 14.4), valve: win(15.2, 17.1), gap: win(21.0, 23.4) };
  return S;
}
