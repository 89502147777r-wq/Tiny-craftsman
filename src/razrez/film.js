// The film's clock — one film, DUR seconds, recorded by its button (the owner 2026-12-16 after build 412; 2026-12-17: «сразу после
// надписи конденсат — надпись плесень, и покажи её камерой»; docs/ideas/razrez.md):
//   far    — the whole scene; the warm air goes round the sill;
//   → mid  — a slow move to the whole window (the frame and its glazing); outside a timelapse (the day, the dusk, the night with the
//            street lamp, the morning — gently), the glass fogs fast: the haze, the drops, the water, the ice; CONDENSATION;
//   → mould — closer, down to the bottom corner (the reveal, the frame, the sill): the mould; MOLD;
//   → high — far again, from up and the side: the grille going into the sill seen (the glass still fogged);
//   → far  — as at the start: the air now through the grille, the dew and the mould go gradually.
// No day/night flicker: every change of the light takes ≥ 1,2 s (build 412 had the room flash 4 times in 2,5 s).
export const DUR = 24;

const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));
// (a piecewise curve through [t, v] points, eased between them)
const curve = (pts) => (t) => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + (vb - va) * ease((t - a) / (b - a)); } return pts[pts.length - 1][1]; };

// the camera's places (m): far — the whole room's corner from three-quarters right; mid — the window frontal, the frame whole;
// mould — the left bottom corner close (the reveal, the frame's corner, the sill's joint, the bead); high — far, up and to the side,
// looking down onto the sill (the grille's slot seen)
export const SHOTS = {
  far: { pos: [2.1, 1.55, 4.6], at: [-0.1, 1.3, -0.1], fov: 48 },
  mid: { pos: [0.32, 1.56, 2.2], at: [0.0, 1.5, -0.3], fov: 58 },
  mould: { pos: [-0.28, 1.17, 0.6], at: [-0.65, 0.97, -0.2], fov: 42 },
  high: { pos: [1.7, 2.45, 3.7], at: [-0.05, 1.05, -0.05], fov: 46 },
};
// [time, shot]: between two of the same the camera drifts a little (a slow push — never frozen); between different ones it moves
// (the moves 2–3 s: slow — the owner; ≤ 6 cm a frame, test 2rz)
const CAM = [[0, 'far'], [3.0, 'far'], [6.2, 'mid'], [9.1, 'mid'], [11.5, 'mould'], [12.3, 'mould'], [16.3, 'high'], [17.6, 'high'], [20.0, 'far'], [DUR, 'far']];
export function cameraAt(t) {
  for (let i = 1; i < CAM.length; i++) if (t <= CAM[i][0] || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = cl((t - ta) / (tb - ta));
    if (a === b) { const S = SHOTS[a], d = 0.035 * k; // (the drift: a few cm toward what it looks at)
      const p = S.pos.map((v, j) => v + (S.at[j] - v) * d); return { pos: p, at: S.at, fov: S.fov }; }
    const A = SHOTS[a], B = SHOTS[b], e = ease(k), pa = A.pos.map((v, j) => v + (A.at[j] - v) * 0.035);
    // (an eased move; the path bows a little up between — a crane's arc, not a straight slide)
    const pos = pa.map((v, j) => v + (B.pos[j] - v) * e + (j === 1 ? 0.12 * Math.sin(Math.PI * e) : 0));
    return { pos, at: A.at.map((v, j) => v + (B.at[j] - v) * e), fov: A.fov + (B.fov - A.fov) * e };
  }
}

// the light: day 1 … night 0 (the lamp in the room the other way)
const DAY = curve([[0, 1], [5.9, 1], [7.1, 0], [8.0, 0], [9.2, 1], [18.8, 1], [20.0, 0], [21.0, 0], [22.2, 1], [DUR, 1]]);

export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const S = { day: DAY(t), cam: cameraAt(t), labels: {} };
  S.lamp = 1 - S.day;
  // ---- the arrows: in the far shots (out as the camera leaves for the window, back once the grille is in)
  S.airA = t < 3.4 ? 1 : t < 4.4 ? 1 - seg(t, 3.4, 4.4) : t < 17.3 ? 0 : seg(t, 17.3, 18.0);
  // ---- the grille: the slot first, then the grille comes down 140 mm, the last mm into the groove, the click at 17,2
  S.slot = t >= 16.3 ? 1 : 0; S.grille = t >= 16.5 ? 1 : 0;
  S.grilleDrop = t >= 17.2 ? 0 : t >= 17.1 ? 0.02 : 0.02 + 0.98 * (1 - Math.pow(cl((t - 16.5) / 0.6), 2));
  const fixed = t >= 17.2; S.mix = fixed ? seg(t, 17.25, 17.8) : 0;
  // ---- the dew: it comes with the night (the realist's stages: the haze, the drops, the runs, the water on the bead, the puddles, the
  // ice in the corners, the mould from below — exaggerated); after the grille it goes in the order the jet reaches, the ice last, the
  // mould greying and shrinking over the next day
  const wet = seg(t, 5.8, 7.8), age = cl((t - 6.2) / 4.2);
  const dry = fixed ? cl((t - 19.0) / 1.6) : 0;
  S.dew = { wetness: wet, age, dry, ice: seg(t, 7.0, 8.6) * (1 - seg(t, 20.4, 21.0)), runs: [6.6, 10.6] };
  S.stain = { mould: seg(t, 8.0, 10.6) * (1 - seg(t, 21.8, 23.4)), grey: seg(t, 21.4, 23.0), roll: seg(t, 7.4, 9.4) * (1 - seg(t, 20.8, 21.5)), puddle: seg(t, 8.0, 10.2) * (1 - seg(t, 21.2, 22.2)) };
  // ---- two captions: CONDENSATION in the window shot, then MOLD as the camera comes to it
  const win = (a, b, d = 0.4) => cl((t - a) / d) * (1 - cl((t - b) / d));
  S.labels = { dew: win(7.9, 9.1), mold: win(11.0, 12.4) };
  return S;
}
